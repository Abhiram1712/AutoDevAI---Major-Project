const SENSITIVE_KEYS = new Set([
  'password',
  'token',
  'accesstoken',
  'refreshtoken',
  'githubaccesstoken',
  'authorization',
  'secret',
  'apikey',
  'client_secret',
  'prompt',
  'content',
  'newcontent',
  'oldcontent',
]);

export const redactMeta = (value, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (depth > 4) return '[TRUNCATED]';

  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 500)}...[truncated]` : value;
  }

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactMeta(item, depth + 1));
  }

  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactMeta(v, depth + 1);
      }
    }
    return out;
  }

  return value;
};

const emit = (level, msg, meta) => {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    msg,
    ...(meta !== undefined ? { meta: redactMeta(meta) } : {}),
  };

  if (process.env.NODE_ENV === 'production') {
    const line = JSON.stringify(entry);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  } else {
    const prefix = `[${entry.timestamp}] [${level.toUpperCase()}]`;
    if (level === 'error') console.error(prefix, msg, meta ? redactMeta(meta) : '');
    else if (level === 'warn') console.warn(prefix, msg, meta ? redactMeta(meta) : '');
    else console.log(prefix, msg, meta ? redactMeta(meta) : '');
  }
};

export const logger = {
  info: (msg, meta) => emit('info', msg, meta),
  warn: (msg, meta) => emit('warn', msg, meta),
  error: (msg, meta) => emit('error', msg, meta),
};

export default logger;
