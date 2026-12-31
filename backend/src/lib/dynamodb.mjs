import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const client = new DynamoDBClient({});

export const docClient = DynamoDBDocumentClient.from(client, {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});

export function getTableName() {
  const tableName = process.env.TASKS_TABLE_NAME;
  if (!tableName) {
    throw new Error('TASKS_TABLE_NAME environment variable is not configured.');
  }
  return tableName;
}
