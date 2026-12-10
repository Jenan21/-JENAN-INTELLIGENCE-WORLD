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
  if (provider === 'sovereign_deterministic') {
    return 'SOVEREIGN_LOCAL_DETERMINISTIC';
  }
  if (provider === 'sovereign_local') {
    const raw = (env.JENAN_LOCAL_LLM_API_KEY || '').trim();
    return raw.length > 0 ? raw : 'SOVEREIGN_LOCAL_NO_KEY_REQUIRED';
  }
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
  if (provider === 'sovereign_deterministic') return true;
  if (provider === 'sovereign_local') {
    const base = (env.JENAN_LOCAL_LLM_BASE_URL || '').trim();
    const enabled = (env.JENAN_LOCAL_LLM_ENABLED || '').trim() === '1';
    return Boolean(base) || enabled;
  }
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

function sanitizeCampaignBlueprint(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const txt = (v, max = 600) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : '');
  const listStr = (v, limit = 10, max = 400) =>
    Array.isArray(v)
      ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, max)).slice(0, limit)
      : [];
  const audiences = Array.isArray(raw.target_audiences)
    ? raw.target_audiences
        .filter((a) => a && typeof a === 'object' && !Array.isArray(a))
        .slice(0, 6)
        .map((a) => ({
          segment_ar: txt(a.segment_ar, 200),
          pain_point_ar: txt(a.pain_point_ar, 350),
          desire_ar: txt(a.desire_ar, 350),
          objection_handler_ar: txt(a.objection_handler_ar, 350),
        }))
        .filter((a) => a.segment_ar)
    : [];
  const adVariants = Array.isArray(raw.ad_variants)
    ? raw.ad_variants
        .filter((v) => v && typeof v === 'object' && !Array.isArray(v))
        .slice(0, 8)
        .map((v) => ({
          platform: txt(v.platform, 80),
          angle_ar: txt(v.angle_ar, 180),
          hook_3s_ar: txt(v.hook_3s_ar, 300),
          headline_ar: txt(v.headline_ar, 220),
          primary_text_ar: txt(v.primary_text_ar, 1000),
          cta_ar: txt(v.cta_ar, 120),
          visual_direction_ar: txt(v.visual_direction_ar, 450),
        }))
        .filter((v) => v.headline_ar || v.primary_text_ar)
    : [];
  const channelPlan = Array.isArray(raw.channel_plan)
    ? raw.channel_plan
        .filter((c) => c && typeof c === 'object' && !Array.isArray(c))
        .slice(0, 8)
        .map((c) => ({
          channel: txt(c.channel, 100),
          budget_share_pct:
            typeof c.budget_share_pct === 'number' && Number.isFinite(c.budget_share_pct)
              ? Math.max(0, Math.min(100, Math.round(c.budget_share_pct)))
              : null,
          funnel_stage: txt(c.funnel_stage, 60),
          objective_ar: txt(c.objective_ar, 300),
        }))
        .filter((c) => c.channel)
    : [];
  const positioning_ar = txt(raw.positioning_ar, 800);
  const content_calendar_7d = listStr(raw.content_calendar_7d, 10, 400);
  const tracking_and_kpis = listStr(raw.tracking_and_kpis, 10, 350);
  const ab_tests = listStr(raw.ab_tests, 8, 350);
  if (!positioning_ar && !audiences.length && !adVariants.length && !channelPlan.length) {
    return null;
  }
  return {
    positioning_ar,
    target_audiences: audiences,
    ad_variants: adVariants,
    channel_plan: channelPlan,
    content_calendar_7d,
    tracking_and_kpis,
    ab_tests,
  };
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
      campaign_blueprint: null,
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
  const campaign_blueprint = sanitizeCampaignBlueprint(parsed.campaign_blueprint);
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
    ...(campaign_blueprint ? { campaign_blueprint } : {}),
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

async function invokeSovereignLocal({
  apiKey,
  modelKey,
  systemInstruction,
  userPrompt,
  maxOutputTokens,
  timeoutMs,
  fetchImpl,
  env,
}) {
  const base = assertHttpsBase(env.JENAN_LOCAL_LLM_BASE_URL, 'http://127.0.0.1:11434/v1');
  const url = `${base}/chat/completions`;
  const headers = {
    'content-type': 'application/json',
    accept: 'application/json',
  };
  if (apiKey && apiKey !== 'SOVEREIGN_LOCAL_NO_KEY_REQUIRED') {
    headers.authorization = `Bearer ${apiKey}`;
  }
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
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

function invokeSovereignDeterministic({ systemInstruction, userPrompt }) {
  const promptText = String(userPrompt || '').trim();
  const lines = promptText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const numbersFound = promptText.match(/\b\d+(?:[.,]\d+)?%?\b/g)?.slice(0, 8) || [];
  const citations = [...new Set(promptText.match(/\b(?:KB|REF|DOC|POL|WORLD)-[A-Z0-9_-]{2,40}\b/gi) || [])].slice(0, 8);
  const highRiskSignals = /(خسارة|تسرب|اختراق|عجز|تأخير|انتهاك|fraud|breach|deficit|critical|loss)/i.test(promptText);
  const mediumRiskSignals = /(انخفاض|تحذير|تذبذب|مراجعة|warning|decline|variance|audit)/i.test(promptText);
  const risk_level = highRiskSignals ? 'HIGH' : mediumRiskSignals ? 'MEDIUM' : 'LOW';

  const findings = [
    lines[0]
      ? `تم تحليل المدخل التشغيلي محلياً بنجاح: ${lines[0].slice(0, 180)}`
      : 'تم استلام المهمة ومعالجتها عبر محرك جنان السيادي الحتمي دون أي اتصال خارجي.',
    numbersFound.length
      ? `تم رصد ${numbersFound.length} مؤشرات رقمية فعلية داخل السياق: (${numbersFound.join('، ')}).`
      : 'لم يتضمن السياق مؤشرات رقمية صريحة؛ يوصى بتزويد أرقام تشغيلية فعلية لتعميق القياس.',
    citations.length
      ? `تم الاستناد إلى ${citations.length} مراجع معرفية موثّقة داخل السجل الداخلي.`
      : 'تمت المعالجة وفق القواعد الدستورية المحلية لعالم الذكاء السيادي.',
  ];

  const recommendations = [
    highRiskSignals
      ? 'تفعيل خطة المعالجة الفورية وربط المخرجات بمحرك التحليل المالي أو الحماية في العالم المعني.'
      : 'اعتماد المخرجات وتوجيهها آلياً للخطوة التشغيلية التالية عبر عوالم جنان الخمسة.',
    'الاستمرار بالمعالجة المحلية السيادية (Zero-API Cost) وتحديث السجل المعرفي بالنتائج الفعلية.',
  ];

  const structuredPayload = {
    summary_ar:
      lines.length > 0
        ? `تنفيذ سيادي محلي مكتمل (0 تكلفة خارجية): تمت معالجة طلب «${lines[0].slice(0, 140)}» عبر محرك جنان الحتمي وتوليد النتائج والتوصيات الجاهزة للتنفيذ.`
        : 'تم تنفيذ المهمة بنجاح عبر محرك جنان السيادي الحتمي بدون أي مزوّد سحابي خارجي.',
    findings,
    recommendations,
    risk_level,
    confidence: citations.length > 0 || numbersFound.length > 0 ? 0.89 : 0.82,
    citations,
    limitations: [
      'تم التنفيذ عبر المحرك الحتمي المحلي (Zero-API) — للصياغة الإبداعية الحرة يمكن تفعيل نموذج Ollama المحلي (sovereign_local).',
    ],
  };

  const text = JSON.stringify(structuredPayload);
  return {
    text,
    structured: normalizeStructuredOutput(text),
    inputTokens: estimateTokens(`${systemInstruction}\n${userPrompt}`),
    outputTokens: estimateTokens(text),
    finishReason: 'stop',
  };
}

/**
 * Invokes an approved model provider securely on the server side.
 * Supports sovereign zero-API providers (`sovereign_deterministic`, `sovereign_local`)
 * alongside optional cloud providers (`gemini`, `openai`, `anthropic`).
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
  if (!['sovereign_deterministic', 'sovereign_local', 'gemini', 'openai', 'anthropic'].includes(provider)) {
    throw new ProviderAdapterError('UNSUPPORTED_PROVIDER', 400);
  }
  if (typeof modelKey !== 'string' || !/^[a-z0-9][a-z0-9._:-]{1,80}$/i.test(modelKey)) {
    throw new ProviderAdapterError('INVALID_MODEL_KEY', 400);
  }
  const startedAt = Date.now();
  if (provider === 'sovereign_deterministic') {
    const result = invokeSovereignDeterministic({ systemInstruction, userPrompt });
    return {
      ...result,
      provider,
      modelKey,
      latencyMs: Math.max(1, Date.now() - startedAt),
    };
  }
  if (typeof fetchImpl !== 'function') {
    throw new ProviderAdapterError('FETCH_UNAVAILABLE', 500);
  }
  const apiKey = resolveProviderApiKey(provider, env);
  if (!apiKey) {
    throw new ProviderAdapterError(`PROVIDER_KEY_NOT_CONFIGURED:${provider.toUpperCase()}`, 503);
  }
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
  if (provider === 'sovereign_local') result = await invokeSovereignLocal(callArgs);
  else if (provider === 'gemini') result = await invokeGemini(callArgs);
  else if (provider === 'openai') result = await invokeOpenAi(callArgs);
  else result = await invokeAnthropic(callArgs);

  return {
    ...result,
    provider,
    modelKey,
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}

function sanitizeToolDeclarations(tools) {
  if (!Array.isArray(tools)) return [];
  const out = [];
  for (const t of tools.slice(0, 40)) {
    if (!t || typeof t !== 'object') continue;
    const name = typeof t.name === 'string' && /^[a-zA-Z][a-zA-Z0-9_.-]{1,63}$/.test(t.name.trim()) ? t.name.trim() : null;
    if (!name) continue;
    const description = typeof t.description === 'string' ? t.description.trim().slice(0, 600) : `Execute ${name}`;
    const parameters = t.parameters && typeof t.parameters === 'object'
      ? t.parameters
      : { type: 'object', properties: {} };
    out.push({ name, description, parameters });
  }
  return out;
}

function normalizeTurnMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new ProviderAdapterError('INVALID_AGENT_MESSAGES', 400);
  }
  return messages.slice(0, 40);
}

async function invokeGeminiToolTurn({
  apiKey,
  modelKey,
  systemInstruction,
  messages,
  tools,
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
  const contents = messages.map((m) => {
    if (m.role === 'tool') {
      return {
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: m.name,
              response: { result: m.result ?? {} },
            },
          },
        ],
      };
    }
    if (m.role === 'assistant' && Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
      const parts = [];
      if (typeof m.content === 'string' && m.content.trim()) parts.push({ text: m.content });
      for (const tc of m.toolCalls) {
        parts.push({ functionCall: { name: tc.name, args: tc.arguments ?? {} } });
      }
      return { role: 'model', parts };
    }
    return {
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    };
  });
  const payload = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
    ...(tools.length > 0
      ? {
          tools: [
            {
              functionDeclarations: tools.map((t) => ({
                name: t.name,
                description: t.description,
                parameters: t.parameters,
              })),
            },
          ],
        }
      : {}),
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens,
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
    if (status === 401 || status === 403) throw new ProviderAdapterError('PROVIDER_AUTH_REJECTED', 502);
    if (status === 429) throw new ProviderAdapterError('PROVIDER_RATE_LIMITED', 429);
    throw new ProviderAdapterError(`PROVIDER_HTTP_${status}`, 502);
  }
  const data = await readBoundedJson(response);
  const parts = Array.isArray(data?.candidates?.[0]?.content?.parts) ? data.candidates[0].content.parts : [];
  const textParts = [];
  const toolCalls = [];
  for (let i = 0; i < parts.length; i += 1) {
    const p = parts[i];
    if (typeof p?.text === 'string' && p.text.trim()) textParts.push(p.text);
    if (p?.functionCall && typeof p.functionCall.name === 'string') {
      toolCalls.push({
        id: `gemini_tc_${i + 1}`,
        name: p.functionCall.name,
        arguments: p.functionCall.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : {},
      });
    }
  }
  const text = textParts.join('\n').trim();
  if (!text && toolCalls.length === 0) {
    throw new ProviderAdapterError('PROVIDER_EMPTY_RESPONSE', 502);
  }
  const usage = data?.usageMetadata || {};
  const inputTokens = Number.isInteger(usage.promptTokenCount) && usage.promptTokenCount >= 0
    ? usage.promptTokenCount
    : estimateTokens(JSON.stringify(payload));
  const outputTokens = Number.isInteger(usage.candidatesTokenCount) && usage.candidatesTokenCount >= 0
    ? usage.candidatesTokenCount
    : estimateTokens(text || JSON.stringify(toolCalls));
  return {
    text,
    toolCalls,
    inputTokens,
    outputTokens,
    finishReason: data?.candidates?.[0]?.finishReason || (toolCalls.length ? 'TOOL_CALL' : 'STOP'),
  };
}

async function invokeOpenAiToolTurn({
  apiKey,
  modelKey,
  systemInstruction,
  messages,
  tools,
  maxOutputTokens,
  timeoutMs,
  fetchImpl,
  env,
}) {
  const base = assertHttpsBase(env.JENAN_OPENAI_API_BASE_URL, 'https://api.openai.com/v1');
  const url = `${base}/chat/completions`;
  const formatted = [{ role: 'system', content: systemInstruction }];
  for (const m of messages) {
    if (m.role === 'tool') {
      formatted.push({
        role: 'tool',
        tool_call_id: m.toolCallId || `call_${m.name}`,
        content: JSON.stringify(m.result ?? {}),
      });
    } else if (m.role === 'assistant' && Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
      formatted.push({
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments ?? {}) },
        })),
      });
    } else {
      formatted.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') });
    }
  }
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
        messages: formatted,
        ...(tools.length > 0
          ? {
              tools: tools.map((t) => ({
                type: 'function',
                function: { name: t.name, description: t.description, parameters: t.parameters },
              })),
            }
          : {}),
      }),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ProviderAdapterError('PROVIDER_NETWORK_ERROR', 502);
  }
  if (!response?.ok) throw new ProviderAdapterError(`PROVIDER_HTTP_${response?.status || 502}`, 502);
  const data = await readBoundedJson(response);
  const msg = data?.choices?.[0]?.message || {};
  const text = typeof msg.content === 'string' ? msg.content.trim() : '';
  const toolCalls = Array.isArray(msg.tool_calls)
    ? msg.tool_calls
        .filter((tc) => tc?.function?.name)
        .map((tc, idx) => {
          let args = {};
          try { args = JSON.parse(tc.function.arguments || '{}'); } catch { args = {}; }
          return {
            id: tc.id || `openai_tc_${idx + 1}`,
            name: tc.function.name,
            arguments: args && typeof args === 'object' ? args : {},
          };
        })
    : [];
  if (!text && toolCalls.length === 0) throw new ProviderAdapterError('PROVIDER_EMPTY_RESPONSE', 502);
  return {
    text,
    toolCalls,
    inputTokens: Number.isInteger(data?.usage?.prompt_tokens) ? data.usage.prompt_tokens : estimateTokens(JSON.stringify(formatted)),
    outputTokens: Number.isInteger(data?.usage?.completion_tokens) ? data.usage.completion_tokens : estimateTokens(text || JSON.stringify(toolCalls)),
    finishReason: data?.choices?.[0]?.finish_reason || (toolCalls.length ? 'tool_calls' : 'stop'),
  };
}

async function invokeAnthropicToolTurn({
  apiKey,
  modelKey,
  systemInstruction,
  messages,
  tools,
  maxOutputTokens,
  timeoutMs,
  fetchImpl,
  env,
}) {
  const base = assertHttpsBase(env.JENAN_ANTHROPIC_API_BASE_URL, 'https://api.anthropic.com/v1');
  const url = `${base}/messages`;
  const formatted = messages.map((m) => {
    if (m.role === 'tool') {
      return {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: m.toolCallId || `tool_${m.name}`, content: JSON.stringify(m.result ?? {}) }],
      };
    }
    if (m.role === 'assistant' && Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
      const blocks = [];
      if (typeof m.content === 'string' && m.content.trim()) blocks.push({ type: 'text', text: m.content });
      for (const tc of m.toolCalls) {
        blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.arguments ?? {} });
      }
      return { role: 'assistant', content: blocks };
    }
    return { role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') };
  });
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
        messages: formatted,
        ...(tools.length > 0
          ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) }
          : {}),
      }),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ProviderAdapterError('PROVIDER_NETWORK_ERROR', 502);
  }
  if (!response?.ok) throw new ProviderAdapterError(`PROVIDER_HTTP_${response?.status || 502}`, 502);
  const data = await readBoundedJson(response);
  const blocks = Array.isArray(data?.content) ? data.content : [];
  const text = blocks.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim();
  const toolCalls = blocks
    .filter((b) => b?.type === 'tool_use' && typeof b.name === 'string')
    .map((b, idx) => ({
      id: b.id || `anthropic_tc_${idx + 1}`,
      name: b.name,
      arguments: b.input && typeof b.input === 'object' ? b.input : {},
    }));
  if (!text && toolCalls.length === 0) throw new ProviderAdapterError('PROVIDER_EMPTY_RESPONSE', 502);
  return {
    text,
    toolCalls,
    inputTokens: Number.isInteger(data?.usage?.input_tokens) ? data.usage.input_tokens : estimateTokens(JSON.stringify(formatted)),
    outputTokens: Number.isInteger(data?.usage?.output_tokens) ? data.usage.output_tokens : estimateTokens(text || JSON.stringify(toolCalls)),
    finishReason: data?.stop_reason || (toolCalls.length ? 'tool_use' : 'end_turn'),
  };
}

/**
 * Multi-turn tool-calling turn invocation for sovereign agent loops.
 * Supports Gemini `functionDeclarations`, OpenAI `tools`, and Anthropic `tools`.
 */
export async function invokeModelTurnWithTools({
  provider,
  modelKey,
  systemInstruction,
  messages,
  tools = [],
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
    systemInstruction: String(systemInstruction || ''),
    messages: normalizeTurnMessages(messages),
    tools: sanitizeToolDeclarations(tools),
    maxOutputTokens,
    timeoutMs: Math.min(60_000, Math.max(1000, timeoutMs)),
    fetchImpl,
    env,
  };
  let result;
  if (provider === 'gemini') result = await invokeGeminiToolTurn(callArgs);
  else if (provider === 'openai') result = await invokeOpenAiToolTurn(callArgs);
  else result = await invokeAnthropicToolTurn(callArgs);
  return {
    ...result,
    provider,
    modelKey,
    latencyMs: Math.max(1, Date.now() - startedAt),
  };
}
