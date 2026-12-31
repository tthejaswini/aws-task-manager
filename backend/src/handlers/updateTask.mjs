import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { docClient as defaultDocClient, getTableName } from '../lib/dynamodb.mjs';
import { createLogger } from '../lib/logger.mjs';
import { errorResponse, jsonResponse } from '../lib/response.mjs';
import { parseJsonBody, validateUpdateTaskInput } from '../lib/validation.mjs';

export function createHandler(deps = {}) {
  const client = deps.docClient || defaultDocClient;
  const resolveTableName = deps.getTableName || getTableName;

  return async function handler(event) {
    const startTime = Date.now();
    const logger = createLogger('UpdateTask', event?.requestContext);
    const taskId = event?.pathParameters?.taskId?.trim();

    logger.info('Request received', { taskId });

    if (!taskId) {
      logger.warn('Missing taskId path parameter');
      return errorResponse(400, 'taskId path parameter is required.');
    }

    const parsed = parseJsonBody(event?.body);
    if (parsed.error) {
      logger.warn('Invalid request body', { taskId, reason: parsed.error });
      return errorResponse(400, parsed.error);
    }

    const validation = validateUpdateTaskInput(parsed.value);
    if (validation.errors) {
      logger.warn('Validation failed', { taskId, errors: validation.errors });
      return errorResponse(400, 'Validation failed.', validation.errors);
    }

    const updates = {
      ...validation.value,
      updatedAt: new Date().toISOString(),
    };

    const setExpressions = [];
    const expressionNames = {};
    const expressionValues = {};

    for (const [key, value] of Object.entries(updates)) {
      const nameKey = `#${key}`;
      const valueKey = `:${key}`;
      setExpressions.push(`${nameKey} = ${valueKey}`);
      expressionNames[nameKey] = key;
      expressionValues[valueKey] = value;
    }

    try {
      const tableName = resolveTableName();
      logger.info('Executing DynamoDB UpdateCommand', { taskId, tableName });

      const result = await client.send(
        new UpdateCommand({
          TableName: tableName,
          Key: { taskId },
          UpdateExpression: `SET ${setExpressions.join(', ')}`,
          ConditionExpression: 'attribute_exists(taskId)',
          ExpressionAttributeNames: expressionNames,
          ExpressionAttributeValues: expressionValues,
          ReturnValues: 'ALL_NEW',
        }),
      );

      logger.info('Operation completed', {
        taskId,
        durationMs: Date.now() - startTime,
      });

      return jsonResponse(200, { task: result.Attributes });
    } catch (error) {
      if (error.name === 'ConditionalCheckFailedException') {
        logger.warn('Task not found', { taskId, durationMs: Date.now() - startTime });
        return errorResponse(404, `Task not found: ${taskId}`);
      }

      logger.error('Failed to update task', {
        taskId,
        errorName: error.name,
        errorMessage: error.message,
        durationMs: Date.now() - startTime,
      });
      return errorResponse(500, 'Failed to update task.');
    }
  };
}

export const handler = createHandler();
