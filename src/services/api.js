import { INITIAL_MOCK_TASKS } from './mockTasks';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const STORAGE_KEY = 'aws_task_manager_mock_tasks';
const AUDIT_STORAGE_KEY = 'aws_task_manager_mock_audit';

const telemetryEvents = [];
const telemetryListeners = new Set();

export const isAwsApiConfigured = () => Boolean(API_BASE_URL);

export function getTelemetryEvents() {
  return [...telemetryEvents];
}

export function clearTelemetryEvents() {
  telemetryEvents.length = 0;
  telemetryListeners.forEach((fn) => fn(getTelemetryEvents()));
}

export function subscribeTelemetry(listener) {
  telemetryListeners.add(listener);
  return () => telemetryListeners.delete(listener);
}

function recordTelemetry({ method, endpoint, targetService, status, durationMs, ok }) {
  const entry = {
    id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    method,
    endpoint,
    targetService,
    status,
    durationMs: Math.max(1, Math.round(durationMs)),
    mode: isAwsApiConfigured() ? 'AWS' : 'MOCK',
    ok,
    timestamp: new Date().toISOString(),
  };
  telemetryEvents.unshift(entry);
  if (telemetryEvents.length > 30) {
    telemetryEvents.length = 30;
  }
  telemetryListeners.forEach((fn) => fn(getTelemetryEvents()));
}

function loadMockTasks() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch {
    // Fall back to initial seed data if localStorage is unavailable
  }
  return [...INITIAL_MOCK_TASKS];
}

function saveMockTasks(tasks) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function appendMockAudit(task, action) {
  try {
    const existing = JSON.parse(localStorage.getItem(AUDIT_STORAGE_KEY) || '[]');
    const entry = {
      auditId: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      taskId: task.taskId,
      title: task.title,
      action,
      status: task.status,
      priority: task.priority,
      timestamp: new Date().toISOString(),
    };
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify([entry, ...existing].slice(0, 50)));
  } catch {
    // Ignore storage errors
  }
}

async function request(path, options = {}, targetService = 'API Gateway -> Lambda') {
  const method = options.method || 'GET';
  const start = performance.now();
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      ...options,
    });

    const data = await response.json().catch(() => null);
    const durationMs = performance.now() - start;

    recordTelemetry({
      method,
      endpoint: path.split('?')[0],
      targetService,
      status: response.status,
      durationMs,
      ok: response.ok,
    });

    if (!response.ok) {
      const message = data?.error || data?.message || `Request failed with status ${response.status}`;
      throw new Error(message);
    }

    return data;
  } catch (err) {
    if (err.name === 'TypeError') {
      recordTelemetry({
        method,
        endpoint: path.split('?')[0],
        targetService,
        status: 0,
        durationMs: performance.now() - start,
        ok: false,
      });
    }
    throw err;
  }
}

export async function getTasks() {
  const start = performance.now();
  if (!isAwsApiConfigured()) {
    const tasks = loadMockTasks();
    recordTelemetry({
      method: 'GET',
      endpoint: '/tasks',
      targetService: 'GetTasks Lambda -> DynamoDB (Scan)',
      status: 200,
      durationMs: performance.now() - start,
      ok: true,
    });
    return tasks;
  }
  const data = await request('/tasks', {}, 'GetTasks Lambda -> DynamoDB (Scan)');
  return data.tasks || [];
}

export async function createTask(taskInput) {
  const start = performance.now();
  if (!isAwsApiConfigured()) {
    const now = new Date().toISOString();
    const newTask = {
      taskId: `mock-${crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now()}`,
      title: taskInput.title.trim(),
      description: (taskInput.description || '').trim(),
      status: taskInput.status || 'PENDING',
      priority: taskInput.priority || 'MEDIUM',
      dueDate: taskInput.dueDate || '',
      createdAt: now,
      updatedAt: now,
    };
    const next = [newTask, ...loadMockTasks()];
    saveMockTasks(next);
    appendMockAudit(newTask, 'CREATED');
    recordTelemetry({
      method: 'POST',
      endpoint: '/tasks',
      targetService: 'CreateTask Lambda -> DynamoDB (PutItem) -> Streams',
      status: 201,
      durationMs: performance.now() - start,
      ok: true,
    });
    return newTask;
  }

  const data = await request(
    '/tasks',
    {
      method: 'POST',
      body: JSON.stringify(taskInput),
    },
    'CreateTask Lambda -> DynamoDB (PutItem) -> Streams',
  );
  return data.task;
}

export async function updateTask(taskId, updates) {
  const start = performance.now();
  if (!isAwsApiConfigured()) {
    const tasks = loadMockTasks();
    const index = tasks.findIndex((t) => t.taskId === taskId);
    if (index === -1) {
      recordTelemetry({
        method: 'PUT',
        endpoint: `/tasks/${taskId}`,
        targetService: 'UpdateTask Lambda -> DynamoDB (UpdateItem)',
        status: 404,
        durationMs: performance.now() - start,
        ok: false,
      });
      throw new Error(`Task not found: ${taskId}`);
    }
    const previous = tasks[index];
    const updated = {
      ...previous,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    tasks[index] = updated;
    saveMockTasks(tasks);

    let action = 'UPDATED';
    if (previous.status !== updated.status) {
      action = updated.status === 'COMPLETED' ? 'COMPLETED' : 'REOPENED';
    }
    appendMockAudit(updated, action);
    recordTelemetry({
      method: 'PUT',
      endpoint: `/tasks/${taskId}`,
      targetService: 'UpdateTask Lambda -> DynamoDB (UpdateItem) -> Streams',
      status: 200,
      durationMs: performance.now() - start,
      ok: true,
    });
    return updated;
  }

  const data = await request(
    `/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    },
    'UpdateTask Lambda -> DynamoDB (UpdateItem) -> Streams',
  );
  return data.task;
}

export async function deleteTask(taskId) {
  const start = performance.now();
  if (!isAwsApiConfigured()) {
    const tasks = loadMockTasks();
    const target = tasks.find((t) => t.taskId === taskId);
    if (!target) {
      recordTelemetry({
        method: 'DELETE',
        endpoint: `/tasks/${taskId}`,
        targetService: 'DeleteTask Lambda -> DynamoDB (DeleteItem)',
        status: 404,
        durationMs: performance.now() - start,
        ok: false,
      });
      throw new Error(`Task not found: ${taskId}`);
    }
    saveMockTasks(tasks.filter((t) => t.taskId !== taskId));
    appendMockAudit(target, 'DELETED');
    recordTelemetry({
      method: 'DELETE',
      endpoint: `/tasks/${taskId}`,
      targetService: 'DeleteTask Lambda -> DynamoDB (DeleteItem) -> Streams',
      status: 200,
      durationMs: performance.now() - start,
      ok: true,
    });
    return { taskId };
  }

  return request(
    `/tasks/${encodeURIComponent(taskId)}`,
    { method: 'DELETE' },
    'DeleteTask Lambda -> DynamoDB (DeleteItem) -> Streams',
  );
}

export async function getAuditLogs() {
  const start = performance.now();
  if (!isAwsApiConfigured()) {
    let logs;
    try {
      logs = JSON.parse(localStorage.getItem(AUDIT_STORAGE_KEY) || '[]');
    } catch {
      logs = [];
    }
    recordTelemetry({
      method: 'GET',
      endpoint: '/audit',
      targetService: 'GetAuditLogs Lambda -> TaskAuditTable',
      status: 200,
      durationMs: performance.now() - start,
      ok: true,
    });
    return logs;
  }
  const data = await request('/audit', {}, 'GetAuditLogs Lambda -> TaskAuditTable');
  return data.logs || [];
}

export async function uploadTaskAttachment(taskId, file) {
  const start = performance.now();
  if (!isAwsApiConfigured()) {
    const updated = await updateTask(taskId, {
      attachmentKey: `mock-s3/tasks/${taskId}/${file.name}`,
      attachmentName: file.name,
    });
    recordTelemetry({
      method: 'POST',
      endpoint: `/tasks/${taskId}/attachment-url`,
      targetService: 'GetAttachmentUrl Lambda -> S3 Pre-Signed PUT',
      status: 200,
      durationMs: performance.now() - start,
      ok: true,
    });
    return updated;
  }

  const { uploadUrl, attachmentKey, fileName } = await request(
    `/tasks/${encodeURIComponent(taskId)}/attachment-url`,
    {
      method: 'POST',
      body: JSON.stringify({
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
      }),
    },
    'GetAttachmentUrl Lambda -> S3 Pre-Signed PUT',
  );

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
    },
    body: file,
  });

  if (!uploadRes.ok) {
    throw new Error(`S3 upload failed with status ${uploadRes.status}`);
  }

  return updateTask(taskId, {
    attachmentKey,
    attachmentName: fileName,
  });
}

export async function getAttachmentDownloadUrl(taskId, attachmentKey) {
  if (!isAwsApiConfigured()) {
    throw new Error('File downloads require a live AWS S3 bucket (configure VITE_API_BASE_URL).');
  }
  const data = await request(
    `/tasks/${encodeURIComponent(taskId)}/attachment-url?key=${encodeURIComponent(attachmentKey)}`,
    {},
    'GetAttachmentUrl Lambda -> S3 Pre-Signed GET',
  );
  return data.downloadUrl;
}
