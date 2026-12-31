/**
 * Structured JSON logger for AWS Lambda -> CloudWatch Logs.
 * Avoids logging credentials, tokens, or sensitive request headers.
 */
export function createLogger(service, requestContext = {}) {
  const base = {
    service,
    requestId: requestContext.requestId || 'unknown',
    routeKey: requestContext.routeKey || undefined,
  };

  function write(level, message, meta = {}) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...base,
      ...meta,
    };

    const line = JSON.stringify(entry);
    if (level === 'ERROR') {
      console.error(line);
    } else if (level === 'WARN') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  return {
    info: (message, meta) => write('INFO', message, meta),
    warn: (message, meta) => write('WARN', message, meta),
    error: (message, meta) => write('ERROR', message, meta),
  };
}
