/**
 * JENAN INTELLIGENCE WORLD — Zero-Dependency Model Provider Adapter.
 *
 * Primary approved lowest-cost provider: Google Gemini (`gemini-2.5-flash-lite`
 * and `gemini-2.5-flash`) via official HTTPS Generative Language API using the
 * `x-goog-api-key` header (NEVER in URL query strings).
 *
 * Standby contracts for OpenAI and Anthropic are kept strictly disabled unless
 * explicitly selected and configured by SUPER_ADMIN. API keys are ONLY read
 * from server environment variables and are NEVER stored in SQLite, logged, or
 * exposed to clients.
 */
import { DomainError } from '../core.mjs';

const MAX_RESPONSE_BYTES = 262_144;
const DEFAULT_TIMEOUT_MS = 25_000;

export class ProviderAdapterError extends DomainError {
  constructor(code, status = 502) {
    super(code, status);
    this.name = 'ProviderAdapterError';
    this.code = code;
  }
}

export function resolveProviderApiKey(provider, env = process.env) {
  if (provider === 'gemini') {
    const raw = (env.JENAN_GEMINI_API_KEY || env.GEMINI_API_KEY || '').trim();
    return raw.length >= 16 ? raw : null;
  }
  if (provider === 'openai') {
    const raw = (env.JENAN_OPENAI_API_KEY || env.OPENAI_API_KEY || '').trim();
    return raw.length >= 16 ? raw : null;
  }
  if (provider === 'anthropic') {
    const raw = (env.JENAN_ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY || '').trim();
    return raw.length >= 16 ? raw : null;
  }
  return null;
}

export function isProviderConfigured(provider, env = process.env) {
  return resolveProviderApiKey(provider, env) !== null;
}

/** Conservative token estimator (Arabic + Latin mixed text: ~3 chars/token). */
export function estimateTokens(text) {
  if (typeof text !== 'string' || !text.length) return 0;
  return Math.max(1, Math.ceil([...text].length / 3));
}

function stripCodeFences(raw) {
  const trimmed = String(raw || '').trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function normalizeStructuredOutput(rawText) {
  const cleaned = stripCodeFences(rawText);
  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      summary_ar: cleaned.slice(0, 1500) || 'تم استلام مخرجات غير مهيكلة من النموذج.',
      findings: [],
      recommendations: [],
      risk_level: 'MEDIUM',
      confidence: 0.5,
      citations: [],
      limitations: ['المخرجات لم تتبع صيغة JSON بالكامل وتم تحويلها بأمان للمراجعة البشرية.'],
      structuredValid: false,
    };
  }
  const strList = (v, limit = 12) =>
    Array.isArray(v)
      ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 500)).slice(0, limit)
      : [];
  const rawRisk = typeof parsed.risk_level === 'string' ? parsed.risk_level.trim().toUpperCase() : 'MEDIUM';
  const risk_level = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(rawRisk) ? rawRisk : 'MEDIUM';
  const rawConf = typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
    ? Math.max(0, Math.min(1, parsed.confidence))
    : 0.7;
  return {
    summary_ar:
      typeof parsed.summary_ar === 'string' && parsed.summary_ar.trim()
        ? parsed.summary_ar.trim().slice(0, 2000)
        : 'تم تنفيذ التحليل المحكوم وإنتاج التقرير للمراجعة.',
    findings: strList(parsed.findings, 10),
    recommendations: strList(parsed.recommendations, 10),
    risk_level,
    confidence: Number(rawConf.toFixed(2)),
    citations: strList(parsed.citations, 12),
    limitations: strList(parsed.limitations, 8),
    structuredValid: true,
  };
}

function assertHttpsBase(rawBase, fallback) {
  const target = (rawBase || fallback).trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    throw new ProviderAdapterError('INVALID_PROVIDER_ENDPOINT', 500);
  }
  const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new ProviderAdapterError('PROVIDER_HTTPS_REQUIRED', 500);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new ProviderAdapterError('INVALID_PROVIDER_ENDPOINT', 500);
  }
  return target;
}

async function readBoundedJson(response) {
  const raw = await response.text();
  if (Buffer.byteLength(raw, 'utf8') > MAX_RESPONSE_BYTES) {
    throw new ProviderAdapterError('PROVIDER_RESPONSE_TOO_LARGE', 502);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ProviderAdapterError('PROVIDER_INVALID_JSON', 502);
  }
}

async function invokeGemini({
  apiKey,
  modelKey,
  systemInstruction,
  userPrompt,
  maxOutputTokens,
  timeoutMs,
  fetchImpl,
  env,
}) {
  const base = assertHttpsBase(
    env.JENAN_GEMINI_API_BASE_URL,
    'https://generativelanguage.googleapis.com/v1beta',
  );
  const url = `${base}/models/${encodeURIComponent(modelKey)}:generateContent`;
  const payload = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens,
      responseMimeType: 'application/json',
    },
  };
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ProviderAdapterError('PROVIDER_NETWORK_ERROR', 502);
  }
  if (!response?.ok) {
    const status = response?.status || 502;
    if (status === 401 || status === 403) {
      throw new ProviderAdapterError('PROVIDER_AUTH_REJECTED', 502);
    }
    if (status === 429) {
      throw new ProviderAdapterError('PROVIDER_RATE_LIMITED', 429);
    }
    throw new ProviderAdapterError(`PROVIDER_HTTP_${status}`, 502);
  }
  const data = await readBoundedJson(response);
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('\n').trim()
    : '';
  if (!text) {
    throw new ProviderAdapterError('PROVIDER_EMPTY_RESPONSE', 502);
  }
  const usage = data?.usageMetadata || {};
  const inputTokens = Number.isInteger(usage.promptTokenCount) && usage.promptTokenCount >= 0
    ? usage.promptTokenCount
    : estimateTokens(`${systemInstruction}\n${userPrompt}`);
  const outputTokens = Number.isInteger(usage.candidatesTokenCount) && usage.candidatesTokenCount >= 0
    ? usage.candidatesTokenCount
    : estimateTokens(text);
  return {
    text,
    structured: normalizeStructuredOutput(text),
    inputTokens,
    outputTokens,
    finishReason: data?.candidates?.[0]?.finishReason || 'STOP',
  };
}

async function invokeOpenAi({
  apiKey,
  modelKey,
  systemInstruction,
  userPrompt,
  maxOutputTokens,
  timeoutMs,
  fetchImpl,
  env,
}) {
  const base = assertHttpsBase(env.JENAN_OPENAI_API_BASE_URL, 'https://api.openai.com/v1');
  const url = `${base}/chat/completions`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: modelKey,
        temperature: 0.2,
        max_tokens: maxOutputTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: userPrompt },
        ],
      }),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ProviderAdapterError('PROVIDER_NETWORK_ERROR', 502);
  }
  if (!response?.ok) {
    throw new ProviderAdapterError(`PROVIDER_HTTP_${response?.status || 502}`, 502);
  }
  const data = await readBoundedJson(response);
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) {
    throw new ProviderAdapterError('PROVIDER_EMPTY_RESPONSE', 502);
  }
  const inputTokens = Number.isInteger(data?.usage?.prompt_tokens)
    ? data.usage.prompt_tokens
    : estimateTokens(`${systemInstruction}\n${userPrompt}`);
  const outputTokens = Number.isInteger(data?.usage?.completion_tokens)
    ? data.usage.completion_tokens
    : estimateTokens(text);
  return {
    text,
    structured: normalizeStructuredOutput(text),
    inputTokens,
    outputTokens,
    finishReason: data?.choices?.[0]?.finish_reason || 'stop',
  };
}

async function invokeAnthropic({
  apiKey,
  modelKey,
  systemInstruction,
  userPrompt,
  maxOutputTokens,
  timeoutMs,
  fetchImpl,
  env,
}) {
  const base = assertHttpsBase(env.JENAN_ANTHROPIC_API_BASE_URL, 'https://api.anthropic.com/v1');
  const url = `${base}/messages`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: modelKey,
        max_tokens: maxOutputTokens,
        temperature: 0.2,
        system: systemInstruction,
        messages: [{ role: 'user', content: userPrompt }],
      }),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ProviderAdapterError('PROVIDER_NETWORK_ERROR', 502);
  }
  if (!response?.ok) {
    throw new ProviderAdapterError(`PROVIDER_HTTP_${response?.status || 502}`, 502);
  }
  const data = await readBoundedJson(response);
  const blocks = Array.isArray(data?.content) ? data.content : [];
  const text = blocks.map((b) => (b?.type === 'text' ? b.text : '')).join('\n').trim();
  if (!text) {
    throw new ProviderAdapterError('PROVIDER_EMPTY_RESPONSE', 502);
  }
  const inputTokens = Number.isInteger(data?.usage?.input_tokens)
    ? data.usage.input_tokens
    : estimateTokens(`${systemInstruction}\n${userPrompt}`);
  const outputTokens = Number.isInteger(data?.usage?.output_tokens)
    ? data.usage.output_tokens
    : estimateTokens(text);
  return {
    text,
    structured: normalizeStructuredOutput(text),
    inputTokens,
    outputTokens,
    finishReason: data?.stop_reason || 'end_turn',
  };
}

/**
 * Invokes an approved model provider securely on the server side.
 * Never logs or leaks API credentials. Supports injected fetchImpl for tests.
 */
export async function invokeModelProvider({
  provider,
  modelKey,
  systemInstruction,
  userPrompt,
  maxOutputTokens = 1024,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
  env = process.env,
}) {
  if (!['gemini', 'openai', 'anthropic'].includes(provider)) {
    throw new ProviderAdapterError('UNSUPPORTED_PROVIDER', 400);
  }
  if (typeof modelKey !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,80}$/i.test(modelKey)) {
    throw new ProviderAdapterError('INVALID_MODEL_KEY', 400);
  }
  if (typeof fetchImpl !== 'function') {
    throw new ProviderAdapterError('FETCH_UNAVAILABLE', 500);
  }
  const apiKey = resolveProviderApiKey(provider, env);
  if (!apiKey) {
    throw new ProviderAdapterError(`PROVIDER_KEY_NOT_CONFIGURED:${provider.toUpperCase()}`, 503);
  }
  const startedAt = Date.now();
  const callArgs = {
    apiKey,
    modelKey,
    systemInstruction,
    userPrompt,
    maxOutputTokens,
    timeoutMs: Math.min(60_000, Math.max(1000, timeoutMs)),
    fetchImpl,
    env,
  };
  let result;
  if (provider === 'gemini') result = await invokeGemini(callArgs);
  else if (provider === 'openai') result = await invokeOpenAi(callArgs);
  else result = await invokeAnthropic(callArgs);

  return {
    ...result,
    provider,
    modelKey,
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}
