const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

const DEFAULT_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
};

export function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: DEFAULT_HEADERS,
    body: JSON.stringify(body),
  };
}

export function errorResponse(statusCode, message, details) {
  const payload = { error: message };
  if (details) {
    payload.details = details;
  }
  return jsonResponse(statusCode, payload);
}
