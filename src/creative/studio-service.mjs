/**
 * JENAN INTELLIGENCE WORLD — Creative, Typography & Print Studio Service.
 *
 * Powers the ELITE Marketing & Advertising robot (`marketing_advertising`) with
 * real visual asset production: AI studio photography (Imagen 3 / Gemini Image)
 * OR zero-cost luxury procedural studio backdrops + pixel-perfect bilingual
 * Arabic RTL / English LTR typography + scannable QR codes + multi-format
 * social exports (PNG/WebP) + press-ready 300-DPI Print PDFs with bleed and
 * crop marks.
 *
 * Security & Governance:
 * - Strictly requires SUPER_ADMIN owner actor.
 * - Live AI image generation strictly enforces the 2-step Owner Launch Lock,
 *   Kill-Switch, and atomic micro-USD spend caps in `cost-guard.mjs`.
 * - Files are persisted strictly under private gitignored `./data/creative-studio/<uuid>/`
 *   with strict UUID and filename allowlist checks (zero path traversal).
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError } from '../core.mjs';
import {
  CREATIVE_FORMATS,
  CREATIVE_LAYOUTS,
  CREATIVE_THEMES,
  FORMAT_BY_ID,
  LAYOUT_BY_ID,
  THEME_BY_ID,
} from './format-presets.mjs';
import { listRegisteredFonts } from './font-registry.mjs';
import {
  IMAGE_MODELS,
  generateAiBackdrop,
  renderProceduralStudioBackdrop,
} from './image-provider.mjs';
import { compositeCreativeArtwork } from './layout-compositor.mjs';
import { generatePrintReadyPdf } from './print-engine.mjs';
import {
  getPilotBudgetStatus,
  releasePilotBudget,
  reserveFixedMicroUsdBudget,
  settleFixedMicroUsdBudget,
} from '../models/cost-guard.mjs';
import { isProviderConfigured } from '../models/provider-adapter.mjs';

const DEFAULT_STORAGE_ROOT = fileURLToPath(new URL('../../data/creative-studio', import.meta.url));
const ALLOWED_ASSET_FILES = Object.freeze({
  'artwork.png': 'image/png',
  'artwork.webp': 'image/webp',
  'print-ready.pdf': 'application/pdf',
});
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const sha256Buffer = (buf) => createHash('sha256').update(buf).digest('hex');

function requireSuperAdmin(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required', 403);
  }
}

function cleanText(value, field, max = 300, required = false) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new DomainError(`Missing required field: ${field}`);
    return '';
  }
  if (typeof value !== 'string' || value.trim().length > max) {
    throw new DomainError(`Invalid ${field}`);
  }
  return value.trim();
}

export function ensureCreativeStudioSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS creative_studio_assets (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL DEFAULT 'owner',
      pack_id TEXT,
      slot_key TEXT NOT NULL,
      format_id TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('DIGITAL','PRINT')),
      theme_id TEXT NOT NULL,
      layout_id TEXT NOT NULL,
      language TEXT NOT NULL CHECK(language IN ('ar','en','bilingual')),
      headline_font_id TEXT NOT NULL,
      body_font_id TEXT NOT NULL,
      background_mode TEXT NOT NULL CHECK(background_mode IN ('STUDIO_LOCAL','AI_IMAGE_LIVE')),
      image_model TEXT,
      headline TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      has_pdf INTEGER NOT NULL DEFAULT 0,
      png_bytes INTEGER NOT NULL,
      webp_bytes INTEGER NOT NULL,
      pdf_bytes INTEGER NOT NULL DEFAULT 0,
      png_sha256 TEXT NOT NULL,
      pdf_sha256 TEXT,
      cost_micro_usd INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_creative_assets_created ON creative_studio_assets(created_at DESC);
    CREATE TABLE IF NOT EXISTS creative_studio_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      event TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      metadata TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  const cols = all(db, 'PRAGMA table_info(creative_studio_assets)');
  if (!cols.some((c) => c.name === 'world')) {
    db.exec("ALTER TABLE creative_studio_assets ADD COLUMN world TEXT NOT NULL DEFAULT 'owner'");
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_creative_assets_world_created ON creative_studio_assets(world, created_at DESC)');
}

function mapAssetRow(r) {
  return {
    id: r.id,
    world: r.world || 'owner',
    packId: r.pack_id,
    slotKey: r.slot_key,
    formatId: r.format_id,
    formatNameAr: FORMAT_BY_ID.get(r.format_id)?.nameAr ?? r.format_id,
    category: r.category,
    themeId: r.theme_id,
    layoutId: r.layout_id,
    language: r.language,
    headlineFontId: r.headline_font_id,
    bodyFontId: r.body_font_id,
    backgroundMode: r.background_mode,
    imageModel: r.image_model,
    headline: r.headline,
    width: r.width,
    height: r.height,
    hasPdf: Boolean(r.has_pdf),
    pngBytes: r.png_bytes,
    webpBytes: r.webp_bytes,
    pdfBytes: r.pdf_bytes,
    pngSha256: r.png_sha256,
    pdfSha256: r.pdf_sha256,
    costMicroUsd: r.cost_micro_usd,
    createdBy: r.created_by,
    createdAt: r.created_at,
    files: {
      png: 'artwork.png',
      webp: 'artwork.webp',
      ...(r.has_pdf ? { pdf: 'print-ready.pdf' } : {}),
    },
  };
}

export function listCreativeAssets(db, limit = 20, world = null) {
  ensureCreativeStudioSchema(db);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const normalizedWorld = typeof world === 'string' && world.trim() ? world.trim() : null;
  if (normalizedWorld && normalizedWorld !== 'owner') {
    return all(
      db,
      'SELECT * FROM creative_studio_assets WHERE world=? ORDER BY created_at DESC LIMIT ?',
      normalizedWorld,
      safeLimit,
    ).map(mapAssetRow);
  }
  return all(
    db,
    'SELECT * FROM creative_studio_assets ORDER BY created_at DESC LIMIT ?',
    safeLimit,
  ).map(mapAssetRow);
}

export function getCreativeStudioCatalog(db, { env = process.env, world = null } = {}) {
  const fonts = listRegisteredFonts();
  const budget = getPilotBudgetStatus(db);
  return {
    fonts,
    formats: CREATIVE_FORMATS,
    themes: CREATIVE_THEMES.map(({ id, nameAr, accent, bgStart, isLight }) => ({
      id,
      nameAr,
      accent,
      bgStart,
      isLight,
    })),
    layouts: CREATIVE_LAYOUTS,
    imageModels: Object.entries(IMAGE_MODELS).map(([key, spec]) => ({
      id: key,
      provider: spec.provider,
      modelKey: spec.modelKey,
      displayName: spec.displayName,
      costPerImageUsd: spec.costPerImageMicroUsd / 1_000_000,
    })),
    aiImageReady: Boolean(
      isProviderConfigured('gemini', env) &&
        budget.intelligenceCenterEntered &&
        budget.launchAuthorized &&
        budget.liveExecutionEnabled &&
        !budget.killSwitchEngaged,
    ),
    providerConfigured: isProviderConfigured('gemini', env),
    launchAuthorized: budget.launchAuthorized,
    recentAssets: listCreativeAssets(db, 16, world),
  };
}

/**
 * Produces one or more real creative & print deliverables (PNG + WebP + optional
 * 300-DPI press-ready PDF with Bleed & Crop Marks) persisted cleanly on disk
 * and audited in SQLite.
 */
export async function generateCreativeAssetPack(
  db,
  input,
  actor,
  { storageRoot = DEFAULT_STORAGE_ROOT, fetchImpl = globalThis.fetch, env = process.env, world = null } = {},
) {
  requireSuperAdmin(actor);
  ensureCreativeStudioSchema(db);
  const resolvedWorld =
    typeof world === 'string' && world.trim()
      ? world.trim()
      : typeof input?.world === 'string' && input.world.trim()
        ? input.world.trim()
        : 'owner';
  const formatIdsRaw = Array.isArray(input?.formatIds) && input.formatIds.length
    ? input.formatIds
    : [input?.formatId || 'instagram_square'];
  const uniqueFormats = [...new Set(formatIdsRaw)].slice(0, 6);
  const formats = uniqueFormats.map((id) => {
    const f = FORMAT_BY_ID.get(id);
    if (!f) throw new DomainError(`Unknown creative format: ${id}`, 400);
    return f;
  });

  const theme = THEME_BY_ID.get(input?.themeId || 'executive_sapphire');
  if (!theme) throw new DomainError('Unknown creative theme', 400);
  const layout = LAYOUT_BY_ID.get(input?.layoutId || 'editorial_hero');
  if (!layout) throw new DomainError('Unknown creative layout', 400);

  const language = ['ar', 'en', 'bilingual'].includes(input?.language) ? input.language : 'ar';
  const headlineFontId = cleanText(input?.headlineFontId || (language === 'en' ? 'montserrat_en' : 'alexandria'), 'headlineFontId', 80);
  const bodyFontId = cleanText(input?.bodyFontId || (language === 'en' ? 'inter_en' : 'ibm_plex_arabic'), 'bodyFontId', 80);

  const headline = cleanText(input?.headline, 'headline', 180, true);
  const subheadline = cleanText(input?.subheadline, 'subheadline', 420);
  const brandName = cleanText(input?.brandName || 'JENAN PRO', 'brandName', 80);
  const brandTagAr = cleanText(input?.brandTagAr || 'جنان برو للأعمال', 'brandTagAr', 80);
  const eyebrow = cleanText(input?.eyebrow, 'eyebrow', 80);
  const offerBadge = cleanText(input?.offerBadge, 'offerBadge', 50);
  const ctaText = cleanText(input?.ctaText, 'ctaText', 50);
  const contactLine = cleanText(input?.contactLine, 'contactLine', 120);
  const qrUrl = cleanText(input?.qrUrl, 'qrUrl', 500);
  const artPrompt = cleanText(input?.artPrompt, 'artPrompt', 1200);
  const decodeOptionalImage = (raw) => {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const cleaned = raw.trim().replace(/^data:image\/[a-z+]+;base64,/i, '');
    if (cleaned.length > 4_000_000) throw new DomainError('Optional embedded image exceeds size limit', 413);
    return Buffer.from(cleaned, 'base64');
  };
  const brandLogoBuffer = decodeOptionalImage(input?.brandLogoBase64);
  const productImageBuffer = decodeOptionalImage(input?.productImageBase64);
  const bullets = Array.isArray(input?.bullets)
    ? input.bullets.filter((b) => typeof b === 'string' && b.trim()).map((b) => b.trim().slice(0, 100)).slice(0, 3)
    : [];

  const backgroundMode = input?.backgroundMode === 'AI_IMAGE_LIVE' ? 'AI_IMAGE_LIVE' : 'STUDIO_LOCAL';
  const imageModelChoice = input?.imageModel === 'GEMINI_FLASH_IMAGE' ? 'GEMINI_FLASH_IMAGE' : 'IMAGEN_3';
  const includePdfAlways = Boolean(input?.includePdf);

  const packId = randomUUID();
  const createdAssets = [];
  const rootResolved = resolve(storageRoot);
  mkdirSync(rootResolved, { recursive: true });

  // Cache one AI backdrop per unique aspectRatio in a multi-format pack to minimize owner cost!
  const aiBackdropCache = new Map();

  for (const format of formats) {
    const assetId = randomUUID();
    let backdropBuffer;
    let imageModel = null;
    let costMicroUsd = 0;

    if (backgroundMode === 'AI_IMAGE_LIVE') {
      const ratioKey = format.aspectRatio;
      if (aiBackdropCache.has(ratioKey)) {
        const cached = aiBackdropCache.get(ratioKey);
        backdropBuffer = cached.buffer;
        imageModel = cached.modelKey;
        costMicroUsd = 0; // Reused within same pack at $0 extra cost
      } else {
        const spec = IMAGE_MODELS[imageModelChoice] ?? IMAGE_MODELS.IMAGEN_3;
        const reservation = reserveFixedMicroUsdBudget(
          db,
          {
            runId: `creative:${assetId}`,
            slotKey: 'marketing_advertising',
            provider: spec.provider,
            modelKey: spec.modelKey,
            costMicroUsd: spec.costPerImageMicroUsd,
          },
          actor,
        );
        try {
          const generated = await generateAiBackdrop({
            artPrompt: artPrompt || `${headline} — luxury Saudi commercial advertising studio visual`,
            aspectRatio: ratioKey,
            theme,
            modelChoice: imageModelChoice,
            fetchImpl,
            env,
          });
          settleFixedMicroUsdBudget(db, {
            reservationId: reservation.reservationId,
            actualMicroUsd: generated.costMicroUsd,
          });
          backdropBuffer = generated.buffer;
          imageModel = generated.modelKey;
          costMicroUsd = generated.costMicroUsd;
          aiBackdropCache.set(ratioKey, generated);
        } catch (err) {
          releasePilotBudget(db, reservation.reservationId);
          throw err;
        }
      }
    } else {
      backdropBuffer = renderProceduralStudioBackdrop({
        width: format.width,
        height: format.height,
        theme,
      });
    }

    const rendered = await compositeCreativeArtwork({
      format,
      theme,
      layoutId: layout.id,
      backdropBuffer,
      language,
      headlineFontId,
      bodyFontId,
      brandName,
      brandTagAr,
      eyebrow,
      offerBadge,
      headline,
      subheadline,
      bullets,
      ctaText,
      contactLine,
      qrUrl,
      brandLogoBuffer,
      productImageBuffer,
    });

    const producePdf = format.isPrint || includePdfAlways;
    const pdfResult = producePdf
      ? await generatePrintReadyPdf({
          pngBuffer: rendered.pngBuffer,
          format,
          title: `${brandName} - ${format.id}`,
          fontSummary: `${headlineFontId}/${bodyFontId}`,
        })
      : null;

    const assetDir = join(rootResolved, assetId);
    mkdirSync(assetDir, { recursive: true });
    writeFileSync(join(assetDir, 'artwork.png'), rendered.pngBuffer);
    writeFileSync(join(assetDir, 'artwork.webp'), rendered.webpBuffer);
    if (pdfResult) {
      writeFileSync(join(assetDir, 'print-ready.pdf'), pdfResult.pdfBuffer);
    }

    const pngSha = sha256Buffer(rendered.pngBuffer);
    const pdfSha = pdfResult ? sha256Buffer(pdfResult.pdfBuffer) : null;
    const at = nowIso();

    run(
      db,
      `INSERT INTO creative_studio_assets (
        id,world,pack_id,slot_key,format_id,category,theme_id,layout_id,language,
        headline_font_id,body_font_id,background_mode,image_model,headline,
        width,height,has_pdf,png_bytes,webp_bytes,pdf_bytes,png_sha256,pdf_sha256,
        cost_micro_usd,created_by,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      assetId,
      resolvedWorld,
      packId,
      'marketing_advertising',
      format.id,
      format.category,
      theme.id,
      layout.id,
      language,
      headlineFontId,
      bodyFontId,
      backgroundMode,
      imageModel,
      headline,
      rendered.width,
      rendered.height,
      pdfResult ? 1 : 0,
      rendered.pngBytes,
      rendered.webpBytes,
      pdfResult ? pdfResult.pdfBytes : 0,
      pngSha,
      pdfSha,
      costMicroUsd,
      actor.id,
      at,
    );
    run(
      db,
      'INSERT INTO creative_studio_audit(id,actor_id,event,asset_id,metadata,created_at) VALUES(?,?,?,?,?,?)',
      randomUUID(),
      actor.id,
      'creative.asset.generated',
      assetId,
      JSON.stringify({
        world: resolvedWorld,
        packId,
        formatId: format.id,
        backgroundMode,
        imageModel,
        hasPdf: Boolean(pdfResult),
        costMicroUsd,
        pngSha256: pngSha,
      }),
      at,
    );
    const saved = get(db, 'SELECT * FROM creative_studio_assets WHERE id=?', assetId);
    createdAssets.push(mapAssetRow(saved));
  }

  return {
    packId,
    world: resolvedWorld,
    assets: createdAssets,
    totalCostMicroUsd: createdAssets.reduce((sum, a) => sum + a.costMicroUsd, 0),
    catalog: getCreativeStudioCatalog(db, { env, world: resolvedWorld }),
  };
}

/** Securely reads a generated asset binary from disk using strict UUID + allowlisted filename. */
export function readCreativeAssetFile(
  db,
  assetId,
  fileName,
  { storageRoot = DEFAULT_STORAGE_ROOT, world = null } = {},
) {
  if (typeof assetId !== 'string' || !UUID_RE.test(assetId)) {
    throw new DomainError('Invalid asset ID', 400);
  }
  const contentType = ALLOWED_ASSET_FILES[fileName];
  if (!contentType) {
    throw new DomainError('Invalid asset file requested', 400);
  }
  ensureCreativeStudioSchema(db);
  const row = get(db, 'SELECT * FROM creative_studio_assets WHERE id=?', assetId);
  if (!row) {
    throw new DomainError('Creative asset not found', 404);
  }
  const normalizedWorld = typeof world === 'string' && world.trim() ? world.trim() : null;
  if (normalizedWorld && normalizedWorld !== 'owner' && (row.world || 'owner') !== normalizedWorld) {
    throw new DomainError('Cross-world creative asset access denied', 403);
  }
  const fullPath = join(resolve(storageRoot), assetId, fileName);
  if (!existsSync(fullPath)) {
    throw new DomainError('Creative asset binary missing', 404);
  }
  return {
    buffer: readFileSync(fullPath),
    contentType,
    fileName: `jenan-${row.format_id}-${assetId.slice(0, 8)}-${fileName}`,
  };
}
