import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { docClient as defaultDocClient, getTableName } from '../lib/dynamodb.mjs';
import { createLogger } from '../lib/logger.mjs';

const defaultSnsClient = new SNSClient({});

function formatReminderMessage(overdueTasks, dueTodayTasks, today) {
  const lines = [`CloudTask Daily Deadline Digest (${today})`, ''];

  if (overdueTasks.length > 0) {
    lines.push(`OVERDUE (${overdueTasks.length}):`);
    for (const task of overdueTasks) {
      lines.push(`- [${task.priority}] ${task.title} (Due: ${task.dueDate})`);
    }
    lines.push('');
  }

  if (dueTodayTasks.length > 0) {
    lines.push(`DUE TODAY (${dueTodayTasks.length}):`);
    for (const task of dueTodayTasks) {
      lines.push(`- [${task.priority}] ${task.title} (Due: ${task.dueDate})`);
    }
    lines.push('');
  }

  lines.push('Open your CloudTask dashboard to update or complete these tasks.');
  return lines.join('\n');
}

export function createHandler(deps = {}) {
  const dbClient = deps.docClient || defaultDocClient;
  const snsClient = deps.snsClient || defaultSnsClient;
  const resolveTableName = deps.getTableName || getTableName;
  const getTopicArn = deps.getTopicArn || (() => process.env.OVERDUE_TOPIC_ARN);
  const getToday = deps.getToday || (() => new Date().toISOString().slice(0, 10));

  return async function handler(event) {
    const startTime = Date.now();
    const logger = createLogger('NotifyOverdueTasks', {
      requestId: event?.id || 'scheduled-event',
    });

    logger.info('Scheduled check started');

    try {
      const tableName = resolveTableName();
      const topicArn = getTopicArn();
      if (!topicArn) {
        throw new Error('OVERDUE_TOPIC_ARN environment variable is not configured.');
      }

      const today = getToday();

      // Scan for pending tasks that have a dueDate on or before today
      const result = await dbClient.send(
        new ScanCommand({
          TableName: tableName,
          FilterExpression: '#status = :pending AND attribute_exists(dueDate) AND dueDate <> :empty AND dueDate <= :today',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':pending': 'PENDING',
            ':empty': '',
            ':today': today,
          },
        }),
      );

      const matchingTasks = result.Items || [];
      const overdueTasks = matchingTasks.filter((t) => t.dueDate < today);
      const dueTodayTasks = matchingTasks.filter((t) => t.dueDate === today);

      if (matchingTasks.length === 0) {
        logger.info('No overdue or due-today tasks found', {
          today,
          durationMs: Date.now() - startTime,
        });
        return { notified: false, overdueCount: 0, dueTodayCount: 0 };
      }

      const subject = `CloudTask Alert: ${overdueTasks.length} overdue, ${dueTodayTasks.length} due today`;
      const message = formatReminderMessage(overdueTasks, dueTodayTasks, today);

      logger.info('Publishing SNS reminder', {
        overdueCount: overdueTasks.length,
        dueTodayCount: dueTodayTasks.length,
      });

      await snsClient.send(
        new PublishCommand({
          TopicArn: topicArn,
          Subject: subject.slice(0, 100),
          Message: message,
        }),
      );

      logger.info('Scheduled check completed', {
        overdueCount: overdueTasks.length,
        dueTodayCount: dueTodayTasks.length,
        durationMs: Date.now() - startTime,
      });

      return {
        notified: true,
        overdueCount: overdueTasks.length,
        dueTodayCount: dueTodayTasks.length,
      };
    } catch (error) {
      logger.error('Failed to process overdue task reminders', {
        errorName: error.name,
        errorMessage: error.message,
        durationMs: Date.now() - startTime,
      });
      throw error;
    }
  };
}

export const handler = createHandler();
