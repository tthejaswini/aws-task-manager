import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { docClient as defaultDocClient, getTableName } from '../lib/dynamodb.mjs';
import { createLogger } from '../lib/logger.mjs';
import { errorResponse, jsonResponse } from '../lib/response.mjs';
import { VALID_PRIORITIES, VALID_STATUSES } from '../lib/validation.mjs';

export function createHandler(deps = {}) {
  const client = deps.docClient || defaultDocClient;
  const resolveTableName = deps.getTableName || getTableName;

  return async function handler(event) {
    const startTime = Date.now();
    const logger = createLogger('GetTasks', event?.requestContext);
    logger.info('Request received');

    const status = event?.queryStringParameters?.status;
    const priority = event?.queryStringParameters?.priority;

    if (status && !VALID_STATUSES.includes(status)) {
      logger.warn('Invalid status filter', { status });
      return errorResponse(400, `status must be one of: ${VALID_STATUSES.join(', ')}.`);
    }

    if (priority && !VALID_PRIORITIES.includes(priority)) {
      logger.warn('Invalid priority filter', { priority });
      return errorResponse(400, `priority must be one of: ${VALID_PRIORITIES.join(', ')}.`);
    }

    try {
      const tableName = resolveTableName();
      const filterParts = [];
      const expressionNames = {};
      const expressionValues = {};

      if (status) {
        filterParts.push('#status = :status');
        expressionNames['#status'] = 'status';
        expressionValues[':status'] = status;
      }

      if (priority) {
        filterParts.push('#priority = :priority');
        expressionNames['#priority'] = 'priority';
        expressionValues[':priority'] = priority;
      }

      const scanInput = {
        TableName: tableName,
      };

      if (filterParts.length > 0) {
        scanInput.FilterExpression = filterParts.join(' AND ');
        scanInput.ExpressionAttributeNames = expressionNames;
        scanInput.ExpressionAttributeValues = expressionValues;
      }

      logger.info('Executing DynamoDB ScanCommand', {
        tableName,
        hasFilters: filterParts.length > 0,
      });

      const result = await client.send(new ScanCommand(scanInput));
      const tasks = (result.Items || []).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || ''),
      );

      logger.info('Operation completed', {
        count: tasks.length,
        durationMs: Date.now() - startTime,
      });

      return jsonResponse(200, { tasks });
    } catch (error) {
      logger.error('Failed to fetch tasks', {
        errorName: error.name,
        errorMessage: error.message,
        durationMs: Date.now() - startTime,
      });
      return errorResponse(500, 'Failed to fetch tasks.');
    }
  };
}

export const handler = createHandler();
