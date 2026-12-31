import { randomUUID } from 'node:crypto';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { docClient as defaultDocClient } from '../lib/dynamodb.mjs';
import { createLogger } from '../lib/logger.mjs';

export function createHandler(deps = {}) {
  const client = deps.docClient || defaultDocClient;
  const getAuditTableName = deps.getAuditTableName || (() => process.env.AUDIT_TABLE_NAME);
  const generateId = deps.generateId || randomUUID;

  return async function handler(event) {
    const logger = createLogger('AuditTrail', { requestId: 'dynamodb-stream' });
    const tableName = getAuditTableName();

    if (!tableName) {
      throw new Error('AUDIT_TABLE_NAME environment variable is not configured.');
    }

    const records = event?.Records || [];
    logger.info('Processing DynamoDB Stream batch', { recordCount: records.length });

    let processed = 0;

    for (const record of records) {
      const eventName = record.eventName; // INSERT | MODIFY | REMOVE
      const newImage = record.dynamodb?.NewImage
        ? unmarshall(record.dynamodb.NewImage)
        : null;
      const oldImage = record.dynamodb?.OldImage
        ? unmarshall(record.dynamodb.OldImage)
        : null;

      const task = newImage || oldImage;
      if (!task?.taskId) {
        continue;
      }

      let action = eventName;
      if (eventName === 'INSERT') action = 'CREATED';
      else if (eventName === 'REMOVE') action = 'DELETED';
      else if (eventName === 'MODIFY') {
        if (oldImage?.status !== newImage?.status) {
          action = newImage?.status === 'COMPLETED' ? 'COMPLETED' : 'REOPENED';
        } else {
          action = 'UPDATED';
        }
      }

      const timestamp = new Date().toISOString();
      const auditEntry = {
        auditId: generateId(),
        taskId: task.taskId,
        title: task.title || 'Untitled Task',
        action,
        status: task.status || '',
        priority: task.priority || '',
        timestamp,
      };

      await client.send(
        new PutCommand({
          TableName: tableName,
          Item: auditEntry,
        }),
      );
      processed += 1;
    }

    logger.info('DynamoDB Stream batch processed', { processed });
    return { processed };
  };
}

export const handler = createHandler();
