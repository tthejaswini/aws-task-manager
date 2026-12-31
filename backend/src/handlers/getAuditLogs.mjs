import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { docClient as defaultDocClient } from '../lib/dynamodb.mjs';
import { createLogger } from '../lib/logger.mjs';
import { errorResponse, jsonResponse } from '../lib/response.mjs';

export function createHandler(deps = {}) {
  const client = deps.docClient || defaultDocClient;
  const getAuditTableName = deps.getAuditTableName || (() => process.env.AUDIT_TABLE_NAME);

  return async function handler(event) {
    const startTime = Date.now();
    const logger = createLogger('GetAuditLogs', event?.requestContext);
    logger.info('Request received');

    try {
      const tableName = getAuditTableName();
      if (!tableName) {
        throw new Error('AUDIT_TABLE_NAME environment variable is not configured.');
      }

      const result = await client.send(new ScanCommand({ TableName: tableName }));
      const logs = (result.Items || [])
        .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
        .slice(0, 50);

      logger.info('Operation completed', {
        count: logs.length,
        durationMs: Date.now() - startTime,
      });

      return jsonResponse(200, { logs });
    } catch (error) {
      logger.error('Failed to fetch audit logs', {
        errorName: error.name,
        errorMessage: error.message,
        durationMs: Date.now() - startTime,
      });
      return errorResponse(500, 'Failed to fetch audit logs.');
    }
  };
}

export const handler = createHandler();
