import { getTool } from './tool.registry.js';
import { liveExecutionEvents } from '../socket.js';
import ToolExecution from '../models/ToolExecution.js';
import { redactMeta } from '../utils/logger.js';
import { authorizeTool } from './tool.policy.js';

// ─── Configuration ──────────────────────────────────────────────────────────

const DEFAULT_TIMEOUT_MS = 30_000; // 30 seconds per tool call
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 1_000; // 1 second initial backoff

// ─── Logger ─────────────────────────────────────────────────────────────────

// In a real app, threadId would be passed down via AsyncLocalStorage.
// For now, we'll extract it from options.threadId if provided.
const emitLog = (level, msg, meta = {}) => {
  const payload = { level, ts: new Date().toISOString(), msg, ...meta };
  console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](JSON.stringify(payload));
  if (meta.threadId) {
    liveExecutionEvents.emit('log_entry', { threadId: meta.threadId, level, msg, meta });
  }
};

const log = {
  info: (msg, meta = {}) => emitLog('info', msg, meta),
  warn: (msg, meta = {}) => emitLog('warn', msg, meta),
  error: (msg, meta = {}) => emitLog('error', msg, meta),
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Wraps a promise with a timeout. Rejects if the promise doesn't resolve in time.
 */
const withTimeout = (promise, ms, toolName) => {
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error(`Tool "${toolName}" timed out after ${ms}ms`)), ms)
  );
  return Promise.race([promise, timeout]);
};

/**
 * Delays execution for a given number of milliseconds. Used for retry backoff.
 */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ─── Core Executor ───────────────────────────────────────────────────────────

/**
 * Executes a single MCP tool by name with retry, timeout, and error recovery.
 * @param {string} toolName - The registered tool name
 * @param {object} args - The tool arguments
 * @param {object} options - Execution options
 * @param {number} options.timeout - Timeout in ms (default: 30s)
 * @param {number} options.maxRetries - Max retry attempts (default: 2)
 * @param {number} options.retryDelay - Initial retry delay in ms (default: 1s)
 * @returns {Promise<object>} The MCP tool result object
 */
export const executeTool = async (toolName, args = {}, options = {}) => {
  const authorization = authorizeTool(toolName, options);
  if (!authorization.allowed) {
    return { toolName, success: false, result: { content: [{ type: 'text', text: `Authorization denied: ${authorization.message}` }], isError: true }, error: authorization.message };
  }
  const {
    timeout = DEFAULT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    retryDelay = DEFAULT_RETRY_DELAY_MS,
  } = options;

  const handler = getTool(toolName); // throws if not registered
  let attempt = 0;
  let lastError;

  while (attempt <= maxRetries) {
    const isRetry = attempt > 0;
    if (isRetry) {
      const delay = retryDelay * Math.pow(2, attempt - 1); // exponential backoff
      log.warn(`Retrying tool "${toolName}"`, { attempt, delay });
      await sleep(delay);
    }

    try {
      log.info(`Executing tool "${toolName}"`, { attempt, args: JSON.stringify(args), threadId: options.threadId });
      
      if (options.threadId) {
        ToolExecution.create({
          executionId: options.threadId,
          toolName,
          status: 'running',
          attempt,
          argumentSummary: redactMeta(args),
        }).catch(() => {});
        liveExecutionEvents.emit('tool_start', { threadId: options.threadId, toolName, args });
      }

      const startTime = Date.now();
      const result = await withTimeout(handler(args, { repositoryRoot: options.repositoryRoot }), timeout, toolName);
      const durationMs = Date.now() - startTime;
      
      log.info(`Tool "${toolName}" succeeded`, { attempt, durationMs, isError: result.isError ?? false, threadId: options.threadId });

      if (options.threadId) {
        ToolExecution.findOneAndUpdate(
          { executionId: options.threadId, toolName, status: 'running' },
          { $set: { status: result.isError ? 'failed' : 'completed', success: !result.isError, durationMs, attempt } },
          { sort: { createdAt: -1 } }
        ).catch(() => {});
        liveExecutionEvents.emit('tool_end', { threadId: options.threadId, toolName, success: !result.isError, durationMs });
      }

      if (result.isError) {
        // MCP error responses are recoverable — treat as a soft failure (not retried)
        log.warn(`Tool "${toolName}" returned a soft error`, { content: result.content });
      }

      return {
        toolName,
        success: !result.isError,
        result,
        attempt,
        durationMs,
      };
    } catch (error) {
      lastError = error;
      log.error(`Tool "${toolName}" failed`, { attempt, error: error.message, threadId: options.threadId });
      if (options.threadId) {
        ToolExecution.findOneAndUpdate(
          { executionId: options.threadId, toolName, status: 'running' },
          { $set: { status: 'failed', success: false, error: error.message, durationMs: 0, attempt } },
          { sort: { createdAt: -1 } }
        ).catch(() => {});
        liveExecutionEvents.emit('tool_end', { threadId: options.threadId, toolName, success: false, durationMs: 0 });
      }
      attempt++;
    }
  }

  // All retries exhausted — return a structured error object (never throw)
  log.error(`Tool "${toolName}" permanently failed after ${maxRetries + 1} attempts`, { error: lastError.message, threadId: options.threadId });
  return {
    toolName,
    success: false,
    result: {
      content: [{ type: 'text', text: `Tool "${toolName}" failed: ${lastError.message}` }],
      isError: true,
    },
    attempt: maxRetries + 1,
    error: lastError.message,
  };
};

// ─── Parallel Executor ────────────────────────────────────────────────────────

/**
 * Executes multiple MCP tools in parallel with individual timeout + retry support.
 * @param {Array<{name: string, args: object, options?: object}>} calls - Array of tool call descriptors
 * @returns {Promise<Array<object>>} Array of results in the same order as `calls`
 */
export const executeToolsParallel = async (calls) => {
  log.info(`Executing ${calls.length} tools in parallel`, { tools: calls.map(c => c.name) });

  const promises = calls.map(({ name, args = {}, options = {} }) =>
    executeTool(name, args, options)
  );

  // Use allSettled so one tool failure doesn't abort the rest
  const settled = await Promise.allSettled(promises);

  return settled.map((result, idx) => {
    if (result.status === 'fulfilled') return result.value;

    // Safety net — executeTool should never reject, but handle it just in case
    const name = calls[idx]?.name ?? 'unknown';
    log.error(`Unexpected rejection for tool "${name}"`, { error: result.reason?.message });
    return {
      toolName: name,
      success: false,
      result: {
        content: [{ type: 'text', text: `Unexpected failure in "${name}": ${result.reason?.message}` }],
        isError: true,
      },
      error: result.reason?.message,
    };
  });
};

// ─── Sequential Executor ──────────────────────────────────────────────────────

/**
 * Executes multiple MCP tools sequentially. Useful when tools depend on each other.
 * @param {Array<{name: string, args: object, options?: object}>} calls
 * @returns {Promise<Array<object>>} Array of results in order
 */
export const executeToolsSequential = async (calls) => {
  log.info(`Executing ${calls.length} tools sequentially`, { tools: calls.map(c => c.name) });
  const results = [];
  for (const { name, args = {}, options = {} } of calls) {
    const result = await executeTool(name, args, options);
    results.push(result);
  }
  return results;
};
