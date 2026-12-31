import assert from 'node:assert/strict';
import test from 'node:test';
import { createHandler as createAuditHandler } from '../src/handlers/auditTrail.mjs';
import { createHandler as createCreateHandler } from '../src/handlers/createTask.mjs';
import { createHandler as createDeleteHandler } from '../src/handlers/deleteTask.mjs';
import { createHandler as createGetAttachmentUrlHandler } from '../src/handlers/getAttachmentUrl.mjs';
import { createHandler as createGetAuditLogsHandler } from '../src/handlers/getAuditLogs.mjs';
import { createHandler as createGetHandler } from '../src/handlers/getTasks.mjs';
import { createHandler as createNotifyHandler } from '../src/handlers/notifyOverdueTasks.mjs';
import { createHandler as createUpdateHandler } from '../src/handlers/updateTask.mjs';

function createInMemoryDynamoMock(seed = []) {
  const store = new Map(seed.map((item) => [item.taskId, { ...item }]));
  let failNext = false;

  return {
    setFailNext(value) {
      failNext = value;
    },
    async send(command) {
      if (failNext) {
        failNext = false;
        throw new Error('Simulated DynamoDB service failure');
      }

      const name = command.constructor.name;
      const input = command.input;

      if (name === 'PutCommand') {
        if (store.has(input.Item.taskId)) {
          const err = new Error('Duplicate key');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        store.set(input.Item.taskId, { ...input.Item });
        return {};
      }

      if (name === 'ScanCommand') {
        let items = Array.from(store.values());
        const values = input.ExpressionAttributeValues || {};
        if (values[':status']) {
          items = items.filter((item) => item.status === values[':status']);
        }
        if (values[':priority']) {
          items = items.filter((item) => item.priority === values[':priority']);
        }
        return { Items: items };
      }

      if (name === 'UpdateCommand') {
        const key = input.Key.taskId;
        if (!store.has(key)) {
          const err = new Error('Item does not exist');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        const existing = store.get(key);
        const updated = { ...existing };
        for (const [attrKey, attrValue] of Object.entries(input.ExpressionAttributeValues || {})) {
          const fieldName = attrKey.replace(/^:/, '');
          updated[fieldName] = attrValue;
        }
        store.set(key, updated);
        return { Attributes: updated };
      }

      if (name === 'DeleteCommand') {
        const key = input.Key.taskId;
        if (!store.has(key)) {
          const err = new Error('Item does not exist');
          err.name = 'ConditionalCheckFailedException';
          throw err;
        }
        store.delete(key);
        return {};
      }

      throw new Error(`Unsupported command: ${name}`);
    },
  };
}

test('CRUD lifecycle: Create, Get, Update, Delete task', async () => {
  const mockDb = createInMemoryDynamoMock();
  const getTableName = () => 'TestTasksTable';

  const createTask = createCreateHandler({
    docClient: mockDb,
    getTableName,
    generateId: () => 'task-1',
  });
  const getTasks = createGetHandler({ docClient: mockDb, getTableName });
  const updateTask = createUpdateHandler({ docClient: mockDb, getTableName });
  const deleteTask = createDeleteHandler({ docClient: mockDb, getTableName });

  // 1. Create
  const createRes = await createTask({
    body: JSON.stringify({
      title: 'Learn AWS CDK',
      description: 'Define DynamoDB and Lambda in TypeScript',
      priority: 'HIGH',
      dueDate: '2027-02-01',
    }),
  });
  assert.equal(createRes.statusCode, 201);
  const createdBody = JSON.parse(createRes.body);
  assert.equal(createdBody.task.taskId, 'task-1');
  assert.equal(createdBody.task.status, 'PENDING');
  assert.equal(createdBody.task.priority, 'HIGH');

  // 2. Get all
  const getRes = await getTasks({});
  assert.equal(getRes.statusCode, 200);
  const getBody = JSON.parse(getRes.body);
  assert.equal(getBody.tasks.length, 1);

  // 3. Update status
  const updateRes = await updateTask({
    pathParameters: { taskId: 'task-1' },
    body: JSON.stringify({ status: 'COMPLETED' }),
  });
  assert.equal(updateRes.statusCode, 200);
  assert.equal(JSON.parse(updateRes.body).task.status, 'COMPLETED');

  // 4. Filter by status
  const filteredRes = await getTasks({
    queryStringParameters: { status: 'COMPLETED' },
  });
  assert.equal(filteredRes.statusCode, 200);
  assert.equal(JSON.parse(filteredRes.body).tasks.length, 1);

  // 5. Delete
  const deleteRes = await deleteTask({
    pathParameters: { taskId: 'task-1' },
  });
  assert.equal(deleteRes.statusCode, 200);

  const afterDelete = await getTasks({});
  assert.equal(JSON.parse(afterDelete.body).tasks.length, 0);
});

test('Error handling: validation errors, missing taskId, not found, and DynamoDB failures', async () => {
  const mockDb = createInMemoryDynamoMock();
  const getTableName = () => 'TestTasksTable';

  const createTask = createCreateHandler({ docClient: mockDb, getTableName });
  const getTasks = createGetHandler({ docClient: mockDb, getTableName });
  const updateTask = createUpdateHandler({ docClient: mockDb, getTableName });
  const deleteTask = createDeleteHandler({ docClient: mockDb, getTableName });

  // Invalid JSON
  const badJson = await createTask({ body: '{invalid' });
  assert.equal(badJson.statusCode, 400);

  // Missing title
  const missingTitle = await createTask({ body: JSON.stringify({ priority: 'HIGH' }) });
  assert.equal(missingTitle.statusCode, 400);

  // Invalid priority
  const badPriority = await createTask({
    body: JSON.stringify({ title: 'Test', priority: 'URGENT' }),
  });
  assert.equal(badPriority.statusCode, 400);

  // Missing taskId on update & delete
  const missingIdUpdate = await updateTask({ pathParameters: {}, body: JSON.stringify({ status: 'COMPLETED' }) });
  assert.equal(missingIdUpdate.statusCode, 400);

  const missingIdDelete = await deleteTask({ pathParameters: {} });
  assert.equal(missingIdDelete.statusCode, 400);

  // Task not found on update & delete
  const notFoundUpdate = await updateTask({
    pathParameters: { taskId: 'does-not-exist' },
    body: JSON.stringify({ status: 'COMPLETED' }),
  });
  assert.equal(notFoundUpdate.statusCode, 404);

  const notFoundDelete = await deleteTask({
    pathParameters: { taskId: 'does-not-exist' },
  });
  assert.equal(notFoundDelete.statusCode, 404);

  // Simulated DynamoDB failure -> 500
  mockDb.setFailNext(true);
  const dbError = await getTasks({});
  assert.equal(dbError.statusCode, 500);
});

test('NotifyOverdueTasks publishes SNS digest only when pending tasks are overdue or due today', async () => {
  const published = [];
  const mockSns = {
    async send(command) {
      published.push(command.input);
      return { MessageId: 'msg-123' };
    },
  };

  const seed = [
    { taskId: 't1', title: 'Overdue Task', status: 'PENDING', priority: 'HIGH', dueDate: '2026-12-30' },
    { taskId: 't2', title: 'Due Today Task', status: 'PENDING', priority: 'MEDIUM', dueDate: '2026-12-31' },
    { taskId: 't3', title: 'Future Task', status: 'PENDING', priority: 'LOW', dueDate: '2027-01-15' },
    { taskId: 't4', title: 'Done Task', status: 'COMPLETED', priority: 'HIGH', dueDate: '2026-12-20' },
  ];

  // Note: mockDb ScanCommand filters by status/priority; notifyOverdueTasks filters dueDate in DynamoDB FilterExpression,
  // so we provide a dedicated mock returning the matching pending <= today items.
  const matchingDb = {
    async send() {
      return { Items: seed.filter((t) => t.status === 'PENDING' && t.dueDate <= '2026-12-31') };
    },
  };

  const notify = createNotifyHandler({
    docClient: matchingDb,
    snsClient: mockSns,
    getTableName: () => 'TestTasksTable',
    getTopicArn: () => 'arn:aws:sns:us-east-1:123456789012:OverdueTasksTopic',
    getToday: () => '2026-12-31',
  });

  const res = await notify({ id: 'evt-1' });
  assert.deepEqual(res, { notified: true, overdueCount: 1, dueTodayCount: 1 });
  assert.equal(published.length, 1);
  assert.match(published[0].Subject, /1 overdue, 1 due today/);
  assert.match(published[0].Message, /Overdue Task/);
  assert.match(published[0].Message, /Due Today Task/);

  // Empty result should not publish
  const emptyNotify = createNotifyHandler({
    docClient: { async send() { return { Items: [] }; } },
    snsClient: mockSns,
    getTableName: () => 'TestTasksTable',
    getTopicArn: () => 'arn:aws:sns:us-east-1:123456789012:OverdueTasksTopic',
    getToday: () => '2026-12-31',
  });

  const emptyRes = await emptyNotify({ id: 'evt-2' });
  assert.deepEqual(emptyRes, { notified: false, overdueCount: 0, dueTodayCount: 0 });
  assert.equal(published.length, 1);
});

test('AuditTrail captures DynamoDB Stream events and GetAuditLogs returns them', async () => {
  const auditItems = [];
  const mockAuditDb = {
    async send(command) {
      if (command.constructor.name === 'PutCommand') {
        auditItems.push(command.input.Item);
        return {};
      }
      if (command.constructor.name === 'ScanCommand') {
        return { Items: auditItems };
      }
      return {};
    },
  };

  let seq = 0;
  const auditTrail = createAuditHandler({
    docClient: mockAuditDb,
    getAuditTableName: () => 'TestAuditTable',
    generateId: () => `audit-${++seq}`,
  });

  const streamRes = await auditTrail({
    Records: [
      {
        eventName: 'INSERT',
        dynamodb: {
          NewImage: {
            taskId: { S: 't-1' },
            title: { S: 'Stream Task' },
            status: { S: 'PENDING' },
            priority: { S: 'HIGH' },
          },
        },
      },
      {
        eventName: 'MODIFY',
        dynamodb: {
          OldImage: { taskId: { S: 't-1' }, title: { S: 'Stream Task' }, status: { S: 'PENDING' } },
          NewImage: { taskId: { S: 't-1' }, title: { S: 'Stream Task' }, status: { S: 'COMPLETED' } },
        },
      },
    ],
  });

  assert.deepEqual(streamRes, { processed: 2 });
  assert.equal(auditItems[0].action, 'CREATED');
  assert.equal(auditItems[1].action, 'COMPLETED');

  const getAuditLogs = createGetAuditLogsHandler({
    docClient: mockAuditDb,
    getAuditTableName: () => 'TestAuditTable',
  });
  const logsRes = await getAuditLogs({});
  assert.equal(logsRes.statusCode, 200);
  assert.equal(JSON.parse(logsRes.body).logs.length, 2);
});

test('GetAttachmentUrl generates upload and download pre-signed URLs and validates key ownership', async () => {
  const getAttachmentUrl = createGetAttachmentUrlHandler({
    s3Client: {},
    getBucketName: () => 'test-attachments-bucket',
    getSignedUrl: async (_client, command) => `https://s3.example.com/${command.input.Key}`,
  });

  const uploadRes = await getAttachmentUrl({
    requestContext: { http: { method: 'POST' } },
    pathParameters: { taskId: 'task-99' },
    body: JSON.stringify({ fileName: 'design spec.pdf', contentType: 'application/pdf' }),
  });

  assert.equal(uploadRes.statusCode, 200);
  const uploadBody = JSON.parse(uploadRes.body);
  assert.match(uploadBody.attachmentKey, /^tasks\/task-99\/\d+-design_spec\.pdf$/);
  assert.match(uploadBody.uploadUrl, /^https:\/\/s3\.example\.com\/tasks\/task-99\//);

  const downloadRes = await getAttachmentUrl({
    requestContext: { http: { method: 'GET' } },
    pathParameters: { taskId: 'task-99' },
    queryStringParameters: { key: uploadBody.attachmentKey },
  });
  assert.equal(downloadRes.statusCode, 200);
  assert.ok(JSON.parse(downloadRes.body).downloadUrl);

  // Reject cross-task key access
  const badKeyRes = await getAttachmentUrl({
    requestContext: { http: { method: 'GET' } },
    pathParameters: { taskId: 'task-99' },
    queryStringParameters: { key: 'tasks/other-task/secret.pdf' },
  });
  assert.equal(badKeyRes.statusCode, 400);
});
