import { DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { docClient as defaultDocClient, getTableName } from '../lib/dynamodb.mjs';
import { createLogger } from '../lib/logger.mjs';
import { errorResponse, jsonResponse } from '../lib/response.mjs';

export function createHandler(deps = {}) {
  const client = deps.docClient || defaultDocClient;
  const resolveTableName = deps.getTableName || getTableName;

  return async function handler(event) {
    const startTime = Date.now();
    const logger = createLogger('DeleteTask', event?.requestContext);
    const taskId = event?.pathParameters?.taskId?.trim();

    logger.info('Request received', { taskId });

    if (!taskId) {
      logger.warn('Missing taskId path parameter');
      return errorResponse(400, 'taskId path parameter is required.');
    }

    try {
      const tableName = resolveTableName();
      logger.info('Executing DynamoDB DeleteCommand', { taskId, tableName });

      await client.send(
        new DeleteCommand({
          TableName: tableName,
          Key: { taskId },
          ConditionExpression: 'attribute_exists(taskId)',
        }),
      );

      logger.info('Operation completed', {
        taskId,
        durationMs: Date.now() - startTime,
      });

      return jsonResponse(200, { message: 'Task deleted.', taskId });
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException') {
        logger.warn('Task not found', { taskId, durationMs: Date.now() - startTime });
        return errorResponse(404, `Task not found: ${taskId}`);
      }

      logger.error('Failed to delete task', {
        taskId,
        errorName: error.name,
        errorMessage: error.message,
        durationMs: Date.now() - startTime,
      });
      return errorResponse(500, 'Failed to delete task.');
    }
  };
}

export const handler = createHandler();
