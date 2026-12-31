export const VALID_STATUSES = ['PENDING', 'COMPLETED'];
export const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function parseJsonBody(rawBody) {
  if (!rawBody) {
    return { error: 'Request body is required.' };
  }
  try {
    const parsed = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'Request body must be a JSON object.' };
    }
    return { value: parsed };
  } catch {
    return { error: 'Request body must be valid JSON.' };
  }
}

export function validateCreateTaskInput(input) {
  const errors = [];

  if (typeof input.title !== 'string' || !input.title.trim()) {
    errors.push('title is required and must be a non-empty string.');
  } else if (input.title.trim().length > 120) {
    errors.push('title must be 120 characters or fewer.');
  }

  if (input.description !== undefined && typeof input.description !== 'string') {
    errors.push('description must be a string.');
  } else if (typeof input.description === 'string' && input.description.length > 500) {
    errors.push('description must be 500 characters or fewer.');
  }

  const priority = input.priority ?? 'MEDIUM';
  if (!VALID_PRIORITIES.includes(priority)) {
    errors.push(`priority must be one of: ${VALID_PRIORITIES.join(', ')}.`);
  }

  const status = input.status ?? 'PENDING';
  if (!VALID_STATUSES.includes(status)) {
    errors.push(`status must be one of: ${VALID_STATUSES.join(', ')}.`);
  }

  if (input.dueDate !== undefined && input.dueDate !== '') {
    if (typeof input.dueDate !== 'string' || !DATE_PATTERN.test(input.dueDate)) {
      errors.push('dueDate must be formatted as YYYY-MM-DD.');
    }
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    value: {
      title: input.title.trim(),
      description: (input.description || '').trim(),
      priority,
      status,
      dueDate: input.dueDate || '',
    },
  };
}

export function validateUpdateTaskInput(input) {
  const errors = [];
  const updates = {};

  if (input.title !== undefined) {
    if (typeof input.title !== 'string' || !input.title.trim()) {
      errors.push('title must be a non-empty string.');
    } else if (input.title.trim().length > 120) {
      errors.push('title must be 120 characters or fewer.');
    } else {
      updates.title = input.title.trim();
    }
  }

  if (input.description !== undefined) {
    if (typeof input.description !== 'string') {
      errors.push('description must be a string.');
    } else if (input.description.length > 500) {
      errors.push('description must be 500 characters or fewer.');
    } else {
      updates.description = input.description.trim();
    }
  }

  if (input.status !== undefined) {
    if (!VALID_STATUSES.includes(input.status)) {
      errors.push(`status must be one of: ${VALID_STATUSES.join(', ')}.`);
    } else {
      updates.status = input.status;
    }
  }

  if (input.priority !== undefined) {
    if (!VALID_PRIORITIES.includes(input.priority)) {
      errors.push(`priority must be one of: ${VALID_PRIORITIES.join(', ')}.`);
    } else {
      updates.priority = input.priority;
    }
  }

  if (input.dueDate !== undefined) {
    if (input.dueDate !== '' && (typeof input.dueDate !== 'string' || !DATE_PATTERN.test(input.dueDate))) {
      errors.push('dueDate must be formatted as YYYY-MM-DD or empty.');
    } else {
      updates.dueDate = input.dueDate;
    }
  }

  if (input.attachmentKey !== undefined) {
    if (typeof input.attachmentKey !== 'string' || input.attachmentKey.length > 300) {
      errors.push('attachmentKey must be a string (max 300 chars).');
    } else {
      updates.attachmentKey = input.attachmentKey;
    }
  }

  if (input.attachmentName !== undefined) {
    if (typeof input.attachmentName !== 'string' || input.attachmentName.length > 150) {
      errors.push('attachmentName must be a string (max 150 chars).');
    } else {
      updates.attachmentName = input.attachmentName;
    }
  }

  if (Object.keys(updates).length === 0 && errors.length === 0) {
    errors.push('At least one updatable field (title, description, status, priority, dueDate) is required.');
  }

  if (errors.length > 0) {
    return { errors };
  }

  return { value: updates };
}
