#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { TaskManagerStack } from '../lib/task-manager-stack';

const app = new cdk.App();

new TaskManagerStack(app, 'AwsTaskManagerStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
  description: 'Serverless Task Management System (API Gateway, Lambda, DynamoDB, CloudWatch)',
});
