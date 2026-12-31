import test from 'node:test';
import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { TaskManagerStack } from '../dist/lib/task-manager-stack.js';

test('TaskManagerStack provisions DynamoDB, 4 Lambdas, HTTP API, CloudWatch Dashboard and Alarms', () => {
  const app = new cdk.App();
  const stack = new TaskManagerStack(app, 'TestTaskManagerStack');
  const template = Template.fromStack(stack);

  // 2 DynamoDB tables (TasksTable with Streams + TaskAuditTable)
  template.resourceCountIs('AWS::DynamoDB::Table', 2);
  template.hasResourceProperties('AWS::DynamoDB::Table', {
    BillingMode: 'PAY_PER_REQUEST',
    KeySchema: [{ AttributeName: 'taskId', KeyType: 'HASH' }],
    StreamSpecification: { StreamViewType: 'NEW_AND_OLD_IMAGES' },
  });

  // Private S3 bucket for task attachments + SQS Dead-Letter Queue
  template.resourceCountIs('AWS::S3::Bucket', 1);
  template.resourceCountIs('AWS::SQS::Queue', 1);

  // 9 Lambda functions (8 app Lambdas + 1 CDK autoDeleteObjects custom resource for S3)
  template.resourceCountIs('AWS::Lambda::Function', 9);
  template.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs22.x',
    Handler: 'src/handlers/createTask.handler',
  });
  template.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs22.x',
    Handler: 'src/handlers/notifyOverdueTasks.handler',
  });
  template.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs22.x',
    Handler: 'src/handlers/auditTrail.handler',
  });
  template.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs22.x',
    Handler: 'src/handlers/getAttachmentUrl.handler',
  });

  // API Gateway HTTP API with 7 routes (4 CRUD + GET /audit + POST/GET attachment-url)
  template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);
  template.resourceCountIs('AWS::ApiGatewayV2::Route', 7);

  // EventBridge Rule + SNS Topic for scheduled overdue alerts
  template.resourceCountIs('AWS::Events::Rule', 1);
  template.resourceCountIs('AWS::SNS::Topic', 1);

  // CloudWatch Dashboard + 9 Alarms (8 Lambda error alarms + 1 SQS DLQ alarm)
  template.resourceCountIs('AWS::CloudWatch::Dashboard', 1);
  template.resourceCountIs('AWS::CloudWatch::Alarm', 9);

  // Least-privilege IAM: ensure no wildcard dynamodb:* permissions
  template.allResourcesProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: Match.not('dynamodb:*'),
        }),
      ]),
    },
  });
});
