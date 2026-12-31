import { randomUUID } from 'node:crypto';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { docClient as defaultDocClient, getTableName } from '../lib/dynamodb.mjs';
import { createLogger } from '../lib/logger.mjs';
import { errorResponse, jsonResponse } from '../lib/response.mjs';
import { parseJsonBody, validateCreateTaskInput } from '../lib/validation.mjs';

export function createHandler(deps = {}) {
  const client = deps.docClient || defaultDocClient;
  const resolveTableName = deps.getTableName || getTableName;
  const generateId = deps.generateId || randomUUID;

  return async function handler(event) {
    const startTime = Date.now();
    const logger = createLogger('CreateTask', event?.requestContext);
    logger.info('Request received');

    const parsed = parseJsonBody(event?.body);
    if (parsed.error) {
      logger.warn('Invalid request body', { reason: parsed.error });
      return errorResponse(400, parsed.error);
    }

    const validation = validateCreateTaskInput(parsed.value);
    if (validation.errors) {
      logger.warn('Validation failed', { errors: validation.errors });
      return errorResponse(400, 'Validation failed.', validation.errors);
    }

    const now = new Date().toISOString();
    const task = {
      taskId: generateId(),
      ...validation.value,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const tableName = resolveTableName();
      logger.info('Executing DynamoDB PutCommand', { taskId: task.taskId, tableName });

      await client.send(
        new PutCommand({
          TableName: tableName,
          Item: task,
          ConditionExpression: 'attribute_not_exists(taskId)',
        }),
      );

      logger.info('Operation completed', {
        taskId: task.taskId,
        durationMs: Date.now() - startTime,
      });

      return jsonResponse(201, { task });
    } catch (error) {
      logger.error('Failed to create task', {
        taskId: task.taskId,
        errorName: error.name,
        errorMessage: error.message,
        durationMs: Date.now() - startTime,
      });
      return errorResponse(500, 'Failed to create task.');
    }
  };
}

export const handler = createHandler();
