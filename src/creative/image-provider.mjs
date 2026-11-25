/**
 * JENAN INTELLIGENCE WORLD — AI Visual Generation & Procedural Studio Backdrop Engine.
 *
 * - Live AI Image Mode (`AI_IMAGE_LIVE`): Calls Google Imagen 3 (`imagen-3.0-generate-002`)
 *   or Gemini Native Image Generation (`gemini-2.5-flash-image`) over HTTPS using the
 *   `x-goog-api-key` header (NEVER in URLs), with strict no-garbled-text art direction so
 *   deterministic Skia/HarfBuzz typography overlays cleanly on top.
 * - Local Zero-Cost Mode (`STUDIO_LOCAL`): Renders luxury multi-layer executive studio
 *   backdrops with volumetric radial lighting, architectural framing, and subtle geometric
 *   accents at $0.00 cost.
 */
import { createCanvas } from '@napi-rs/canvas';
import { DomainError } from '../core.mjs';
import { resolveProviderApiKey } from '../models/provider-adapter.mjs';

export const IMAGE_MODELS = Object.freeze({
  IMAGEN_3: Object.freeze({
    provider: 'gemini',
    modelKey: 'imagen-3.0-generate-002',
    displayName: 'Google Imagen 3 (تصوير إعلاني استوديو فائق الجودة)',
    costPerImageMicroUsd: 30_000, // $0.03 / image
  }),
  GEMINI_FLASH_IMAGE: Object.freeze({
    provider: 'gemini',
    modelKey: 'gemini-2.5-flash-image',
    displayName: 'Google Gemini 2.5 Flash Image (توليد إبداعي سريع)',
    costPerImageMicroUsd: 39_000, // ~$0.039 / image
  }),
});

const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '3:4', '4:3', '9:16', '16:9']);

function mapAspectRatio(raw) {
  if (ALLOWED_ASPECT_RATIOS.has(raw)) return raw;
  if (raw === '4:5') return '3:4';
  return '1:1';
}

function buildTextFreeArtPrompt(userPrompt, theme) {
  const mood = theme?.isLight
    ? 'bright luxury editorial daylight photography, clean ivory studio atmosphere'
    : 'cinematic dark luxury commercial studio photography, dramatic rim lighting, rich depth of field';
  const clean = String(userPrompt || '').trim().slice(0, 1200);
  return (
    `${clean}. ${mood}. Commercial advertising key visual, ultra-sharp product photography, ` +
    'generous clean negative space for typography layout, zero text, zero letters, zero Arabic or English words, no logos, no watermarks.'
  );
}

function assertHttpsBase(rawBase, fallback) {
  const target = (rawBase || fallback).trim().replace(/\/+$/, '');
  const parsed = new URL(target);
  const loopback = parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
    throw new DomainError('IMAGE_PROVIDER_HTTPS_REQUIRED', 500);
  }
  return target;
}

/**
 * Generates an AI photographic background via Google Imagen 3 (default) or Gemini Flash Image.
 * Returns a raw PNG/JPEG Buffer + exact micro-USD cost. Never leaks API keys.
 */
export async function generateAiBackdrop({
  artPrompt,
  aspectRatio = '1:1',
  theme,
  modelChoice = 'IMAGEN_3',
  fetchImpl = globalThis.fetch,
  env = process.env,
  timeoutMs = 35_000,
}) {
  const apiKey = resolveProviderApiKey('gemini', env);
  if (!apiKey) {
    throw new DomainError('PROVIDER_KEY_NOT_CONFIGURED:GEMINI', 503);
  }
  const spec = IMAGE_MODELS[modelChoice] ?? IMAGE_MODELS.IMAGEN_3;
  const base = assertHttpsBase(
    env.JENAN_GEMINI_API_BASE_URL,
    'https://generativelanguage.googleapis.com/v1beta',
  );
  const prompt = buildTextFreeArtPrompt(artPrompt, theme);
  const ratio = mapAspectRatio(aspectRatio);
  const startedAt = Date.now();

  if (spec.modelKey.startsWith('imagen-')) {
    const url = `${base}/models/${encodeURIComponent(spec.modelKey)}:predict`;
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: {
            sampleCount: 1,
            aspectRatio: ratio,
            personGeneration: 'allow_adult',
            outputOptions: { mimeType: 'image/png' },
          },
        }),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new DomainError('IMAGE_PROVIDER_NETWORK_ERROR', 502);
    }
    if (!res?.ok) {
      throw new DomainError(`IMAGE_PROVIDER_HTTP_${res?.status || 502}`, 502);
    }
    const data = await res.json();
    const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
    if (typeof b64 !== 'string' || b64.length < 100) {
      throw new DomainError('IMAGE_PROVIDER_EMPTY_IMAGE', 502);
    }
    return {
      buffer: Buffer.from(b64, 'base64'),
      mimeType: data?.predictions?.[0]?.mimeType || 'image/png',
      provider: spec.provider,
      modelKey: spec.modelKey,
      costMicroUsd: spec.costPerImageMicroUsd,
      latencyMs: Math.max(1, Date.now() - startedAt),
      promptUsed: prompt,
    };
  }

  // Gemini native image generation fallback
  const url = `${base}/models/${encodeURIComponent(spec.modelKey)}:generateContent`;
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['IMAGE'] },
      }),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new DomainError('IMAGE_PROVIDER_NETWORK_ERROR', 502);
  }
  if (!res?.ok) {
    throw new DomainError(`IMAGE_PROVIDER_HTTP_${res?.status || 502}`, 502);
  }
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts ?? [];
  const imagePart = parts.find((p) => p?.inlineData?.data);
  if (!imagePart?.inlineData?.data) {
    throw new DomainError('IMAGE_PROVIDER_EMPTY_IMAGE', 502);
  }
  return {
    buffer: Buffer.from(imagePart.inlineData.data, 'base64'),
    mimeType: imagePart.inlineData.mimeType || 'image/png',
    provider: spec.provider,
    modelKey: spec.modelKey,
    costMicroUsd: spec.costPerImageMicroUsd,
    latencyMs: Math.max(1, Date.now() - startedAt),
    promptUsed: prompt,
  };
}

/**
 * Generates an ultra-crisp, zero-cost procedural luxury studio backdrop
 * with multi-stop depth gradients, volumetric radial spotlights, subtle
 * architectural geometric patterns, and depth rings.
 */
export function renderProceduralStudioBackdrop({ width, height, theme }) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 1. Rich diagonal base gradient
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, theme.bgStart);
  baseGrad.addColorStop(0.52, theme.bgMid);
  baseGrad.addColorStop(1, theme.bgEnd);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Volumetric primary spotlight
  const r1 = Math.max(width, height) * 0.65;
  const g1 = ctx.createRadialGradient(width * 0.22, height * 0.18, 0, width * 0.22, height * 0.18, r1);
  g1.addColorStop(0, theme.glowPrimary);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, width, height);

  // 3. Secondary warm/brand rim spotlight
  const r2 = Math.max(width, height) * 0.55;
  const g2 = ctx.createRadialGradient(width * 0.84, height * 0.82, 0, width * 0.84, height * 0.82, r2);
  g2.addColorStop(0, theme.glowSecondary);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, width, height);

  // 4. Subtle architectural orbital rings & luxury grid lines
  ctx.save();
  ctx.strokeStyle = theme.isLight ? 'rgba(11, 45, 91, 0.06)' : 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = Math.max(1, Math.round(Math.min(width, height) * 0.0014));
  const cx = width * 0.82;
  const cy = height * 0.24;
  for (let i = 1; i <= 4; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(width, height) * (0.14 * i), 0, Math.PI * 2);
    ctx.stroke();
  }
  const step = Math.max(48, Math.round(Math.min(width, height) / 14));
  ctx.strokeStyle = theme.isLight ? 'rgba(11, 45, 91, 0.035)' : 'rgba(255, 255, 255, 0.025)';
  for (let x = 0; x <= width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  // 5. Fine geometric corner accents
  ctx.save();
  ctx.strokeStyle = theme.accent;
  ctx.globalAlpha = 0.26;
  ctx.lineWidth = Math.max(2, Math.round(Math.min(width, height) * 0.0025));
  const m = Math.round(Math.min(width, height) * 0.045);
  const arm = Math.round(Math.min(width, height) * 0.065);
  // Top-left
  ctx.beginPath();
  ctx.moveTo(m, m + arm);
  ctx.lineTo(m, m);
  ctx.lineTo(m + arm, m);
  ctx.stroke();
  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(width - m, height - m - arm);
  ctx.lineTo(width - m, height - m);
  ctx.lineTo(width - m - arm, height - m);
  ctx.stroke();
  ctx.restore();

  return canvas.toBuffer('image/png');
}
