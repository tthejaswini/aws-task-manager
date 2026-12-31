import * as fs from 'node:fs';
import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import * as apigatewayv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import { Construct } from 'constructs';

export class TaskManagerStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const allowedOrigin = this.node.tryGetContext('allowedOrigin') || '*';
    const alertEmail = this.node.tryGetContext('alertEmail');
    const twoUp = path.resolve(__dirname, '../../backend');
    const backendPath = fs.existsSync(twoUp)
      ? twoUp
      : path.resolve(__dirname, '../../../backend');

    // 1. DynamoDB Table (with Streams enabled for automatic Audit Trail)
    const tasksTable = new dynamodb.Table(this, 'TasksTable', {
      partitionKey: { name: 'taskId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      stream: dynamodb.StreamViewType.NEW_AND_OLD_IMAGES,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // 1b. DynamoDB Audit Trail Table
    const auditTable = new dynamodb.Table(this, 'TaskAuditTable', {
      partitionKey: { name: 'auditId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // 1c. Private S3 Bucket for Task Attachments (accessed only via Pre-Signed URLs)
    const attachmentsBucket = new s3.Bucket(this, 'AttachmentsBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT],
          allowedOrigins: [allowedOrigin],
          allowedHeaders: ['*'],
          maxAge: 3000,
        },
      ],
    });

    // Helper to create each Lambda function with its own CloudWatch LogGroup
    const createTaskLambda = (
      constructId: string,
      handlerPath: string,
      description: string,
      dynamoAction: string,
    ): lambda.Function => {
      const logGroup = new logs.LogGroup(this, `${constructId}Logs`, {
        retention: logs.RetentionDays.TWO_WEEKS,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      });

      const fn = new lambda.Function(this, constructId, {
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: handlerPath,
        code: lambda.Code.fromAsset(backendPath),
        description,
        timeout: cdk.Duration.seconds(10),
        memorySize: 256,
        logGroup,
        environment: {
          TASKS_TABLE_NAME: tasksTable.tableName,
          ALLOWED_ORIGIN: allowedOrigin,
        },
      });

      // Least-privilege IAM: grant only the specific DynamoDB action needed
      tasksTable.grant(fn, dynamoAction);
      return fn;
    };

    // 2. Lambda Functions
    const createTaskFn = createTaskLambda(
      'CreateTaskFn',
      'src/handlers/createTask.handler',
      'Creates a new task in DynamoDB',
      'dynamodb:PutItem',
    );

    const getTasksFn = createTaskLambda(
      'GetTasksFn',
      'src/handlers/getTasks.handler',
      'Lists tasks from DynamoDB with optional filters',
      'dynamodb:Scan',
    );

    const updateTaskFn = createTaskLambda(
      'UpdateTaskFn',
      'src/handlers/updateTask.handler',
      'Updates an existing task in DynamoDB',
      'dynamodb:UpdateItem',
    );

    const deleteTaskFn = createTaskLambda(
      'DeleteTaskFn',
      'src/handlers/deleteTask.handler',
      'Deletes a task from DynamoDB',
      'dynamodb:DeleteItem',
    );

    // 2b. Scheduled Overdue Alerts: SQS DLQ + SNS Topic + Lambda + EventBridge Rule
    const overdueAlertsDlq = new sqs.Queue(this, 'OverdueAlertsDlq', {
      retentionPeriod: cdk.Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
    });

    const overdueTopic = new sns.Topic(this, 'OverdueTasksTopic', {
      displayName: 'CloudTask Overdue Deadline Alerts',
    });

    if (alertEmail) {
      overdueTopic.addSubscription(new subscriptions.EmailSubscription(alertEmail));
    }

    const notifyOverdueLogGroup = new logs.LogGroup(this, 'NotifyOverdueTasksFnLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const notifyOverdueTasksFn = new lambda.Function(this, 'NotifyOverdueTasksFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'src/handlers/notifyOverdueTasks.handler',
      code: lambda.Code.fromAsset(backendPath),
      description: 'Daily scheduled check for overdue or due-today tasks via SNS',
      timeout: cdk.Duration.seconds(15),
      memorySize: 256,
      logGroup: notifyOverdueLogGroup,
      deadLetterQueue: overdueAlertsDlq,
      retryAttempts: 2,
      environment: {
        TASKS_TABLE_NAME: tasksTable.tableName,
        OVERDUE_TOPIC_ARN: overdueTopic.topicArn,
      },
    });

    tasksTable.grant(notifyOverdueTasksFn, 'dynamodb:Scan');
    overdueTopic.grantPublish(notifyOverdueTasksFn);

    new events.Rule(this, 'OverdueTasksDailyRule', {
      description: 'Triggers NotifyOverdueTasksFn daily at 09:00 UTC',
      schedule: events.Schedule.cron({ minute: '0', hour: '9' }),
      targets: [
        new targets.LambdaFunction(notifyOverdueTasksFn, {
          deadLetterQueue: overdueAlertsDlq,
        }),
      ],
    });

    // 2c. DynamoDB Streams Audit Trail Lambda + Read Endpoint
    const auditTrailLogGroup = new logs.LogGroup(this, 'AuditTrailFnLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const auditTrailFn = new lambda.Function(this, 'AuditTrailFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'src/handlers/auditTrail.handler',
      code: lambda.Code.fromAsset(backendPath),
      description: 'Captures DynamoDB Stream events into TaskAuditTable',
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
      logGroup: auditTrailLogGroup,
      environment: {
        AUDIT_TABLE_NAME: auditTable.tableName,
      },
    });

    auditTable.grant(auditTrailFn, 'dynamodb:PutItem');
    auditTrailFn.addEventSource(
      new lambdaEventSources.DynamoEventSource(tasksTable, {
        startingPosition: lambda.StartingPosition.LATEST,
        batchSize: 10,
        retryAttempts: 2,
      }),
    );

    const getAuditLogsGroup = new logs.LogGroup(this, 'GetAuditLogsFnLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const getAuditLogsFn = new lambda.Function(this, 'GetAuditLogsFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'src/handlers/getAuditLogs.handler',
      code: lambda.Code.fromAsset(backendPath),
      description: 'Reads recent task activity from TaskAuditTable',
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
      logGroup: getAuditLogsGroup,
      environment: {
        AUDIT_TABLE_NAME: auditTable.tableName,
        ALLOWED_ORIGIN: allowedOrigin,
      },
    });

    auditTable.grant(getAuditLogsFn, 'dynamodb:Scan');

    // 2d. S3 Pre-Signed URL Generator Lambda for Task Attachments
    const attachmentLogGroup = new logs.LogGroup(this, 'GetAttachmentUrlFnLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const getAttachmentUrlFn = new lambda.Function(this, 'GetAttachmentUrlFn', {
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'src/handlers/getAttachmentUrl.handler',
      code: lambda.Code.fromAsset(backendPath),
      description: 'Generates short-lived S3 pre-signed upload/download URLs',
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
      logGroup: attachmentLogGroup,
      environment: {
        ATTACHMENTS_BUCKET_NAME: attachmentsBucket.bucketName,
        ALLOWED_ORIGIN: allowedOrigin,
      },
    });

    attachmentsBucket.grantPut(getAttachmentUrlFn);
    attachmentsBucket.grantRead(getAttachmentUrlFn);

    // 3. Amazon API Gateway (HTTP API)
    const api = new apigatewayv2.HttpApi(this, 'TasksHttpApi', {
      apiName: 'aws-task-manager-api',
      description: 'HTTP API for the Serverless Task Management System',
      corsPreflight: {
        allowOrigins: [allowedOrigin],
        allowMethods: [
          apigatewayv2.CorsHttpMethod.GET,
          apigatewayv2.CorsHttpMethod.POST,
          apigatewayv2.CorsHttpMethod.PUT,
          apigatewayv2.CorsHttpMethod.DELETE,
          apigatewayv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['Content-Type'],
      },
    });

    // Enable structured access logs on the default stage
    const apiLogGroup = new logs.LogGroup(this, 'TasksApiAccessLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const defaultStage = api.defaultStage?.node.defaultChild as apigatewayv2.CfnStage;
    if (defaultStage) {
      defaultStage.accessLogSettings = {
        destinationArn: apiLogGroup.logGroupArn,
        format: JSON.stringify({
          requestId: '$context.requestId',
          httpMethod: '$context.httpMethod',
          routeKey: '$context.routeKey',
          status: '$context.status',
          responseLatency: '$context.responseLatency',
          integrationError: '$context.integrationErrorMessage',
        }),
      };
    }

    // API Routes
    api.addRoutes({
      path: '/tasks',
      methods: [apigatewayv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration('CreateTaskIntegration', createTaskFn),
    });

    api.addRoutes({
      path: '/tasks',
      methods: [apigatewayv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration('GetTasksIntegration', getTasksFn),
    });

    api.addRoutes({
      path: '/tasks/{taskId}',
      methods: [apigatewayv2.HttpMethod.PUT],
      integration: new HttpLambdaIntegration('UpdateTaskIntegration', updateTaskFn),
    });

    api.addRoutes({
      path: '/tasks/{taskId}',
      methods: [apigatewayv2.HttpMethod.DELETE],
      integration: new HttpLambdaIntegration('DeleteTaskIntegration', deleteTaskFn),
    });

    api.addRoutes({
      path: '/audit',
      methods: [apigatewayv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration('GetAuditLogsIntegration', getAuditLogsFn),
    });

    api.addRoutes({
      path: '/tasks/{taskId}/attachment-url',
      methods: [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration('GetAttachmentUrlIntegration', getAttachmentUrlFn),
    });

    // 4. CloudWatch Observability: Dashboard & Alarms
    const allLambdas = [
      { label: 'CreateTask', fn: createTaskFn },
      { label: 'GetTasks', fn: getTasksFn },
      { label: 'UpdateTask', fn: updateTaskFn },
      { label: 'DeleteTask', fn: deleteTaskFn },
      { label: 'NotifyOverdue', fn: notifyOverdueTasksFn },
      { label: 'AuditTrail', fn: auditTrailFn },
      { label: 'GetAuditLogs', fn: getAuditLogsFn },
      { label: 'GetAttachmentUrl', fn: getAttachmentUrlFn },
    ];

    const dashboard = new cloudwatch.Dashboard(this, 'TaskManagerDashboard', {
      dashboardName: `${this.stackName}-Observability`,
    });

    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'Lambda Invocations',
        width: 12,
        left: allLambdas.map(({ label, fn }) =>
          fn.metricInvocations({ label, period: cdk.Duration.minutes(5) }),
        ),
      }),
      new cloudwatch.GraphWidget({
        title: 'Lambda Errors',
        width: 12,
        left: allLambdas.map(({ label, fn }) =>
          fn.metricErrors({ label, period: cdk.Duration.minutes(5) }),
        ),
      }),
    );

    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'Lambda Duration (Average ms)',
        width: 12,
        left: allLambdas.map(({ label, fn }) =>
          fn.metricDuration({
            label,
            statistic: 'Average',
            period: cdk.Duration.minutes(5),
          }),
        ),
      }),
      new cloudwatch.GraphWidget({
        title: 'API Gateway Requests & Errors',
        width: 12,
        left: [
          api.metricCount({ label: 'Requests', period: cdk.Duration.minutes(5) }),
          api.metricClientError({ label: '4xx Errors', period: cdk.Duration.minutes(5) }),
          api.metricServerError({ label: '5xx Errors', period: cdk.Duration.minutes(5) }),
        ],
      }),
    );

    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: 'DynamoDB Consumed Capacity Units',
        width: 12,
        left: [
          tasksTable.metricConsumedReadCapacityUnits({
            label: 'TasksTable Reads',
            period: cdk.Duration.minutes(5),
          }),
          tasksTable.metricConsumedWriteCapacityUnits({
            label: 'TasksTable Writes',
            period: cdk.Duration.minutes(5),
          }),
          auditTable.metricConsumedWriteCapacityUnits({
            label: 'AuditTable Writes',
            period: cdk.Duration.minutes(5),
          }),
        ],
      }),
      new cloudwatch.GraphWidget({
        title: 'SQS Dead-Letter Queue (Overdue Alerts)',
        width: 12,
        left: [
          overdueAlertsDlq.metricApproximateNumberOfMessagesVisible({
            label: 'Visible DLQ Messages',
            period: cdk.Duration.minutes(5),
          }),
          overdueAlertsDlq.metricNumberOfMessagesSent({
            label: 'Messages Sent to DLQ',
            period: cdk.Duration.minutes(5),
          }),
        ],
      }),
    );

    // CloudWatch Alarm for each Lambda function's errors
    for (const { label, fn } of allLambdas) {
      new cloudwatch.Alarm(this, `${label}ErrorAlarm`, {
        alarmDescription: `Triggers when ${label} Lambda records 1 or more errors in 5 minutes`,
        metric: fn.metricErrors({
          period: cdk.Duration.minutes(5),
          statistic: 'Sum',
        }),
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      });
    }

    // CloudWatch Alarm for SQS Dead-Letter Queue messages
    new cloudwatch.Alarm(this, 'OverdueAlertsDlqAlarm', {
      alarmDescription: 'Triggers when failed overdue-alert events land in the SQS DLQ',
      metric: overdueAlertsDlq.metricApproximateNumberOfMessagesVisible({
        period: cdk.Duration.minutes(5),
        statistic: 'Maximum',
      }),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });

    // 5. Stack Outputs
    new cdk.CfnOutput(this, 'ApiUrl', {
      value: api.apiEndpoint,
      description: 'API Gateway HTTP API base URL (set as VITE_API_BASE_URL)',
    });

    new cdk.CfnOutput(this, 'TasksTableName', {
      value: tasksTable.tableName,
      description: 'DynamoDB Tasks table name',
    });

    new cdk.CfnOutput(this, 'DashboardName', {
      value: dashboard.dashboardName,
      description: 'CloudWatch Observability Dashboard name',
    });

    new cdk.CfnOutput(this, 'OverdueAlertsTopicArn', {
      value: overdueTopic.topicArn,
      description: 'SNS Topic ARN for daily overdue task email notifications',
    });

    new cdk.CfnOutput(this, 'AttachmentsBucketName', {
      value: attachmentsBucket.bucketName,
      description: 'Private S3 bucket for task file attachments',
    });

    new cdk.CfnOutput(this, 'OverdueAlertsDlqUrl', {
      value: overdueAlertsDlq.queueUrl,
      description: 'SQS Dead-Letter Queue URL for failed overdue alert invocations',
    });
  }
}
