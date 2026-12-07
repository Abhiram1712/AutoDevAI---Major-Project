import crypto from 'crypto';
import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import LLMUsage from '../models/LLMUsage.js';

/**
 * Single source of truth for Gemini model priority & fallback tiers.
 */
export const MODEL_FALLBACK_TIER = [
  'gemini-3.5-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
];

export const MODEL_FALLBACK_TIERS = {
  primary: MODEL_FALLBACK_TIER[0],
  secondary: MODEL_FALLBACK_TIER[1],
  tertiary: MODEL_FALLBACK_TIER[2],
};

/**
 * Centralized Gemini & Google Generative AI configuration.
 */
export const GEMINI_CONFIG = {
  get apiKey() {
    return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  },
  get model() {
    return process.env.GEMINI_MODEL || MODEL_FALLBACK_TIER[0];
  },
  get embeddingModel() {
    return process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
  },
  get modelFallbackChain() {
    const custom = process.env.GEMINI_FALLBACK_MODELS
      ? process.env.GEMINI_FALLBACK_MODELS.split(',').map((m) => m.trim()).filter(Boolean)
      : MODEL_FALLBACK_TIER;
    return [...new Set([this.model, ...custom])];
  },
};

// ─── Bounded In-Memory Response Cache ────────────────────────────────────────

const MAX_CACHE_ENTRIES = 200;
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
const responseCache = new Map();

export const clearLLMCache = () => responseCache.clear();

const computeCacheKey = ({ cacheKey, messages, schemaName }) => {
  if (cacheKey) return String(cacheKey);
  const serialized = JSON.stringify({
    schemaName: schemaName || null,
    messages: (messages || []).map((m) => ({
      role: typeof m?._getType === 'function' ? m._getType() : m?.role || 'unknown',
      content: typeof m?.content === 'string' ? m.content : JSON.stringify(m?.content || m),
    })),
  });
  return crypto.createHash('sha256').update(serialized).digest('hex');
};

const getCachedResponse = (key) => {
  const entry = responseCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return undefined;
  }
  return entry.value;
};

const setCachedResponse = (key, value, ttlMs = DEFAULT_CACHE_TTL_MS) => {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
};

// ─── Error Classification ────────────────────────────────────────────────────

const getErrorStatus = (error) =>
  error?.status ?? error?.statusCode ?? error?.response?.status ?? null;

/**
 * Non-retryable errors (authentication 401/403, invalid payload 400, schema errors)
 * must fail immediately without retrying or falling back to other models.
 */
export const isNonRetryableGeminiError = (error) => {
  if (!error) return false;
  const status = getErrorStatus(error);
  if ([400, 401, 403].includes(status)) return true;

  const msg = String(error.message || error);
  const nonRetryablePatterns = [
    '400',
    '401',
    '403',
    'API_KEY_INVALID',
    'INVALID_ARGUMENT',
    'PERMISSION_DENIED',
    'UNAUTHENTICATED',
    'invalid request',
    'bad request',
  ];
  return nonRetryablePatterns.some((p) => msg.toLowerCase().includes(p.toLowerCase()));
};

/**
 * Model/endpoint errors (404 Not Found, unsupported model) should skip retries
 * on the current model and trigger fallback to the next tier immediately.
 */
export const isModelEndpointError = (error) => {
  if (!error) return false;
  const status = getErrorStatus(error);
  if (status === 404) return true;
  const msg = String(error.message || error).toLowerCase();
  return (
    msg.includes('404') ||
    msg.includes('not_found') ||
    msg.includes('is not found') ||
    msg.includes('not supported for generatecontent')
  );
};

/**
 * Transient errors eligible for exponential backoff retry and model fallback.
 */
export const isRetryableGeminiError = (error) => {
  if (!error || isNonRetryableGeminiError(error) || isModelEndpointError(error)) return false;
  const status = getErrorStatus(error);
  if ([429, 500, 502, 503, 504].includes(status)) return true;

  const msg = String(error.message || error);
  const retryableCodes = [
    '429',
    '500',
    '502',
    '503',
    '504',
    'RESOURCE_EXHAUSTED',
    'UNAVAILABLE',
    'high demand',
    'ETIMEDOUT',
    'ECONNRESET',
    'ENOTFOUND',
    'UND_ERR_CONNECT_TIMEOUT',
    'timeout',
    'fetch failed',
  ];
  return retryableCodes.some((code) => msg.toLowerCase().includes(code.toLowerCase()));
};

const sanitizeGeminiErrorMessage = (error, operationName) => {
  let safeMsg = error?.message || 'Unknown Gemini API error';
  if (safeMsg.includes('429') || safeMsg.includes('RESOURCE_EXHAUSTED')) {
    safeMsg = 'Gemini API quota/rate limit exceeded across fallback models. Please wait a moment.';
  } else if (safeMsg.includes('503') || safeMsg.includes('UNAVAILABLE')) {
    safeMsg = 'Gemini service is temporarily experiencing high demand across fallback models.';
  } else if (safeMsg.includes('500') || safeMsg.includes('502') || safeMsg.includes('504')) {
    safeMsg = 'Gemini service encountered a temporary upstream error.';
  }
  const cleanError = new Error(`[${operationName}] ${safeMsg}`);
  cleanError.originalError = error;
  cleanError.status = getErrorStatus(error);
  return cleanError;
};

/**
 * Executes a single async LLM function with exponential backoff + jitter.
 */
export const withGeminiRetry = async (fn, options = {}) => {
  const {
    maxRetries = 3,
    initialDelayMs = 2000,
    operationName = 'Gemini LLM Call',
    executionId = null,
    agentName = null,
    modelName = GEMINI_CONFIG.model,
    sleepFn = (ms) => new Promise((res) => setTimeout(res, ms)),
  } = options;

  const startedAt = Date.now();
  let attempt = 0;

  while (attempt <= maxRetries) {
    try {
      const result = await fn();
      if (executionId && agentName) {
        const usage = result?.usage_metadata || result?.response_metadata?.tokenUsage || {};
        LLMUsage.create({
          executionId,
          agentName,
          provider: 'google-gemini',
          model: modelName,
          promptTokens: usage.input_tokens || usage.promptTokens || 0,
          completionTokens: usage.output_tokens || usage.completionTokens || 0,
          totalTokens: usage.total_tokens || usage.totalTokens || 0,
          latencyMs: Date.now() - startedAt,
          status: 'success',
          retryCount: attempt,
        }).catch(() => {});
      }
      return result;
    } catch (error) {
      if (isNonRetryableGeminiError(error)) {
        throw sanitizeGeminiErrorMessage(error, operationName);
      }

      attempt++;
      const isRetryable = isRetryableGeminiError(error);

      if (!isRetryable || attempt > maxRetries) {
        if (executionId && agentName) {
          LLMUsage.create({
            executionId,
            agentName,
            provider: 'google-gemini',
            model: modelName,
            latencyMs: Date.now() - startedAt,
            status: 'failed',
            retryCount: attempt - 1,
            error: error.message?.slice(0, 300),
          }).catch(() => {});
        }
        throw sanitizeGeminiErrorMessage(error, operationName);
      }

      const jitter = Math.random() * 500;
      const delay = initialDelayMs * Math.pow(2, attempt - 1) + jitter;
      console.warn(
        `[Gemini Retry] ${operationName} (${modelName}) transient error. Retrying in ${Math.round(delay)}ms (attempt ${attempt}/${maxRetries})...`
      );
      await sleepFn(delay);
    }
  }
};

/**
 * Creates a configured ChatGoogleGenerativeAI instance.
 */
export const createChatModel = (options = {}) => {
  return new ChatGoogleGenerativeAI({
    apiKey: GEMINI_CONFIG.apiKey,
    model: options.model || GEMINI_CONFIG.model,
    temperature: options.temperature ?? 0.2,
    maxRetries: options.maxRetries ?? 0, // Retries managed centrally by executeLLMCallWithFallback
    ...options,
  });
};

/**
 * Executes an LLM call with exponential backoff, dynamic model fallback chain,
 * non-retryable fast-fail, and optional deterministic response caching.
 */
export const executeLLMCallWithFallback = async (options = {}) => {
  const {
    messages,
    schema = null,
    schemaOptions = undefined,
    invoke = null,
    temperature = 0.2,
    model = null,
    models = null,
    maxRetries = 3,
    initialDelayMs = 2000,
    operationName = 'LLM Call',
    useCache = false,
    cacheKey = null,
    cacheTtlMs = DEFAULT_CACHE_TTL_MS,
    executionId = null,
    agentName = null,
    createModel = createChatModel,
    sleepFn = (ms) => new Promise((res) => setTimeout(res, ms)),
  } = options;

  const effectiveCacheKey =
    useCache || cacheKey
      ? computeCacheKey({
          cacheKey,
          messages,
          schemaName: schema?.description || operationName,
        })
      : null;

  if (effectiveCacheKey) {
    const cached = getCachedResponse(effectiveCacheKey);
    if (cached !== undefined) {
      console.log(`[LLM Cache Hit] ${operationName}`);
      return cached;
    }
  }

  const fallbackChain = models?.length
    ? [...new Set(models)]
    : model
      ? [...new Set([model, ...GEMINI_CONFIG.modelFallbackChain])]
      : GEMINI_CONFIG.modelFallbackChain;

  let lastError;

  for (let i = 0; i < fallbackChain.length; i++) {
    const modelName = fallbackChain[i];
    const llm = createModel({ model: modelName, temperature, maxRetries: 0 });
    const runnable = schema ? llm.withStructuredOutput(schema, schemaOptions) : llm;

    try {
      const result = await withGeminiRetry(
        () => (invoke ? invoke(runnable, llm, modelName) : runnable.invoke(messages)),
        {
          maxRetries,
          initialDelayMs,
          operationName: `${operationName} [${modelName}]`,
          executionId,
          agentName,
          modelName,
          sleepFn,
        }
      );

      if (effectiveCacheKey) {
        setCachedResponse(effectiveCacheKey, result, cacheTtlMs);
      }
      return result;
    } catch (error) {
      const rawError = error.originalError || error;
      lastError = error;

      if (isNonRetryableGeminiError(rawError)) {
        throw error;
      }

      const hasNextModel = i < fallbackChain.length - 1;
      if (hasNextModel && (isRetryableGeminiError(rawError) || isModelEndpointError(rawError))) {
        console.warn(
          `[LLM Fallback] ${operationName}: "${modelName}" failed (${rawError.message?.slice(0, 80)}). Falling back to "${fallbackChain[i + 1]}".`
        );
        continue;
      }

      throw error;
    }
  }

  throw lastError || new Error(`[${operationName}] All fallback models failed`);
};

/**
 * Creates a configured GoogleGenerativeAIEmbeddings instance.
 */
export const createEmbeddings = (options = {}) => {
  return new GoogleGenerativeAIEmbeddings({
    apiKey: GEMINI_CONFIG.apiKey,
    model: options.model || GEMINI_CONFIG.embeddingModel,
    maxRetries: options.maxRetries ?? 2,
    ...options,
  });
};
