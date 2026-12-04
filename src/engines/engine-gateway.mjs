/**
 * JENAN INTELLIGENCE WORLD — Central Multi-World Engine Gateway & Dispatcher.
 *
 * Single governed entry point through which authorized worlds (`software`,
 * `marketing`, `business`, `stores`, `jobs`, `academy`, `market`, `programs`)
 * and the Owner Portal (`owner`) invoke Intelligence World's central engines:
 *
 *   Pillar A (Software World):        pdf, sheets, docs, files
 *   Pillar B (Design/Brand/Docs):     creative, brand, brochure, documents
 *   Pillar C (Marketing/Social/Web):  social, ads, web
 *
 * Security & Isolation Guarantees:
 * - Fail-closed per-world engine allowlist (`WORLD_ENGINE_POLICIES`).
 * - Per-world daily execution quota + payload size bounds.
 * - Per-world idempotency (`UNIQUE(world, idempotency_key)`).
 * - Strictly isolated binary artifact storage under
 *   `<storageRoot>/<world>/<artifactId>/<fileName>` with SHA-256 digests and
 *   strict cross-world ownership enforcement (`403` on cross-world read).
 * - Complete SQLite audit trail (`engine_jobs`, `engine_artifacts`, `engine_audit`).
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError } from '../core.mjs';
import { probeExternalPdfConverters, runPdfOperation } from './software/pdf-engine.mjs';
import { runSheetsOperation } from './software/sheets-engine.mjs';
import { runDocsOperation } from './software/docs-engine.mjs';
import { runFilesOperation } from './software/files-engine.mjs';
import { runCleanHygieneOperation } from './software/clean-hygiene-engine.mjs';
import {
  ensureBrandKitSchema,
  generateBrandLogoKit,
  getBrandKit,
  listBrandKits,
} from './design/brand-logo-engine.mjs';
import {
  generateCarouselPack,
  generateCompanyProfile,
  generateFoldedBrochure,
} from './design/brochure-engine.mjs';
import {
  auditCvAtsReadiness,
  generateAtsCv,
  generateOfficialLetter,
} from './design/official-docs-engine.mjs';
import {
  generateCreativeAssetPack,
  getCreativeStudioCatalog, readCreativeAssetFile,
} from '../creative/studio-service.mjs';
import { ensureSocialHubSchema, runSocialOperation } from './marketing/social-hub-engine.mjs';
import {
  ensureAdsAndWebSchema,
  runAdsOperation,
  runWebOperation,
} from './marketing/ads-and-web-engine.mjs';
import {
  BUSINESS_ANALYSIS_CATALOG,
  executeBusinessAnalysisEngine,
} from './business-analysis/index.mjs';
import {
  SPATIAL_MAPS_CATALOG,
  executeSpatialMapsEngineAsync,
} from './spatial-maps/index.mjs';

const DEFAULT_ENGINE_STORAGE_ROOT = fileURLToPath(new URL('../../data/world-engines', import.meta.url));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_FILE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const sha256Buf = (buf) => createHash('sha256').update(buf).digest('hex');

export const MAX_ENGINE_HTTP_BODY_BYTES = 15 * 1024 * 1024; // 15 MiB bounded upload envelope

export const CENTRAL_ENGINE_CATALOG = Object.freeze({
  pdf: Object.freeze({
    key: 'pdf',
    pillar: 'SOFTWARE_WORLD',
    nameAr: 'محرك PDF الشامل (دمج، تقسيم، ضغط، ترقيم، علامة مائية عربية)',
    nameEn: 'Bilingual PDF Engine',
    operations: [
      'inspect', 'merge', 'split', 'extractPages', 'deletePages',
      'reorderPages', 'rotatePages', 'compress', 'imagesToPdf',
      'watermark', 'numberPages', 'textToPdf', 'capabilities',
    ],
  }),
  sheets: Object.freeze({
    key: 'sheets',
    pillar: 'SOFTWARE_WORLD',
    nameAr: 'محرك جداول Excel و CSV الدقيق (decimal.js)',
    nameEn: 'Excel & Sheets Precision Engine',
    operations: ['parse', 'inspect', 'create', 'merge', 'split', 'toCsv', 'fromCsv', 'toJson', 'fromJson', 'clean', 'toPdf'],
  }),
  docs: Object.freeze({
    key: 'docs',
    pillar: 'SOFTWARE_WORLD',
    nameAr: 'محرك مستندات Word (DOCX ثنائي اللغة والتحويل)',
    nameEn: 'Word & DOCX Engine',
    operations: ['parse', 'create', 'fromMarkdown', 'merge', 'toHtml', 'toMarkdown', 'toText', 'toPdf'],
  }),
  files: Object.freeze({
    key: 'files',
    pillar: 'SOFTWARE_WORLD',
    nameAr: 'محرك الملفات والصور والأرشفة والباركود QR وفحص السلامة',
    nameEn: 'Files, Zip Guard, Image, QR, Integrity & Formatter Engine',
    operations: [
      'zipCreate', 'zipInspect', 'zipExtract', 'imageConvert', 'imageBatch',
      'qrGenerate', 'textDiff', 'fileIntegrity', 'fileCompare', 'dataFormat',
    ],
  }),
  clean: Object.freeze({
    key: 'clean',
    pillar: 'SOFTWARE_WORLD',
    nameAr: 'محرك جنان برو تنظيف (جهات الاتصال بلا دمج خاطئ، رادار الخصوصية، ورقابة الأسرة)',
    nameEn: 'Jenan PRO Clean — Zero-False-Merge Contacts, Privacy Radar & Family Guard Engine',
    operations: [
      'contactsAudit', 'contactsApply', 'privacyAuditApp',
      'familyLockEvaluate', 'familySafeSearch', 'familyGeofenceEvaluate',
      'familyUnknownContacts', 'platformCapabilities',
    ],
  }),
  creative: Object.freeze({
    key: 'creative',
    pillar: 'DESIGN_BRAND_DOCS',
    nameAr: 'استوديو التصميم الإعلاني والطباعة بدقة 300 DPI',
    nameEn: 'Creative & 300-DPI Print Studio',
    operations: ['catalog', 'generate'],
  }),
  brand: Object.freeze({
    key: 'brand',
    pillar: 'DESIGN_BRAND_DOCS',
    nameAr: 'محرك الشعارات المتجهة SVG والهوية البصرية (Brand Kit)',
    nameEn: 'Vector Logo & Brand Kit Engine',
    operations: ['generate', 'list', 'get'],
  }),
  brochure: Object.freeze({
    key: 'brochure',
    pillar: 'DESIGN_BRAND_DOCS',
    nameAr: 'محرك البروشورات المطوية والملف التعريفي والكاروسيل',
    nameEn: 'Brochure, Company Profile & Carousel Engine',
    operations: ['foldedBrochure', 'companyProfile', 'carouselPack'],
  }),
  documents: Object.freeze({
    key: 'documents',
    pillar: 'DESIGN_BRAND_DOCS',
    nameAr: 'محرك الخطابات الرسمية والسيرة الذاتية ATS (PDF + DOCX)',
    nameEn: 'Official Executive Letters & ATS CV Engine',
    operations: ['officialLetter', 'atsCv', 'auditCvAts'],
  }),
  social: Object.freeze({
    key: 'social',
    pillar: 'MARKETING_SOCIAL_WEB',
    nameAr: 'محرك إدارة حسابات ومنشورات التواصل الاجتماعي والجدولة',
    nameEn: 'Social Media Hub & Governed Publishing Engine',
    operations: ['platformSpecs', 'validatePost', 'registerAccount', 'revokeAccount', 'listAccounts', 'createPost', 'approvePost', 'dispatchPost', 'calendar'],
  }),
  ads: Object.freeze({
    key: 'ads',
    pillar: 'MARKETING_SOCIAL_WEB',
    nameAr: 'محرك الحملات الإعلانية الممولة وحوكمة الميزانية وروابط UTM',
    nameEn: 'Paid Ads Governance & UTM Attribution Engine',
    operations: ['networks', 'utmPack', 'registerAccount', 'createCampaign', 'approveCampaign', 'listCampaigns'],
  }),
  web: Object.freeze({
    key: 'web',
    pillar: 'MARKETING_SOCIAL_WEB',
    nameAr: 'محرك صفحات الهبوط المتجاوبة (RTL/LTR) وفحص SEO و CSP',
    nameEn: 'Bilingual Landing Page & SEO Engine',
    operations: ['generateLandingPage', 'auditSeo'],
  }),
  ...Object.fromEntries(
    Object.values(BUSINESS_ANALYSIS_CATALOG).map((spec) => [
      spec.key,
      Object.freeze({
        key: spec.key,
        pillar: 'BUSINESS_ANALYSIS',
        nameAr: spec.titleAr,
        nameEn: spec.titleEn,
        operations: [...spec.operations],
      }),
    ]),
  ),
  ...Object.fromEntries(
    Object.values(SPATIAL_MAPS_CATALOG).map((spec) => [
      spec.key,
      Object.freeze({
        key: spec.key,
        pillar: 'SPATIAL_MAPS',
        nameAr: spec.titleAr,
        nameEn: spec.titleEn,
        operations: [...spec.operations],
      }),
    ]),
  ),
});

export const WORLD_ENGINE_POLICIES = Object.freeze({
  owner: Object.freeze({
    allowedEngines: Object.freeze(Object.keys(CENTRAL_ENGINE_CATALOG)),
    dailyQuota: 5000,
    maxPayloadBytes: MAX_ENGINE_HTTP_BODY_BYTES,
  }),
  software: Object.freeze({
    allowedEngines: Object.freeze([
      'pdf', 'sheets', 'docs', 'files', 'clean',
      'creative', 'brand', 'brochure', 'documents',
    ]),
    dailyQuota: 1000,
    maxPayloadBytes: MAX_ENGINE_HTTP_BODY_BYTES,
  }),
  marketing: Object.freeze({
    allowedEngines: Object.freeze(['creative', 'brand', 'brochure', 'documents', 'social', 'ads', 'web', 'files']),
    dailyQuota: 1000,
    maxPayloadBytes: MAX_ENGINE_HTTP_BODY_BYTES,
  }),
  business: Object.freeze({
    allowedEngines: Object.freeze([
      'pdf',
      'sheets',
      'docs',
      'documents',
      'brand',
      'brochure',
      ...Object.keys(BUSINESS_ANALYSIS_CATALOG),
      ...Object.keys(SPATIAL_MAPS_CATALOG),
    ]),
    dailyQuota: 2000,
    maxPayloadBytes: 12 * 1024 * 1024,
  }),
  stores: Object.freeze({
    allowedEngines: Object.freeze([
      'creative',
      'brand',
      'brochure',
      'files',
      'web',
      'profit-leaks',
      'selling-at-loss',
      'site-suitability',
      'geofence-catchment',
    ]),
    dailyQuota: 600,
    maxPayloadBytes: 12 * 1024 * 1024,
  }),
  jobs: Object.freeze({
    allowedEngines: Object.freeze(['documents', 'pdf']),
    dailyQuota: 500,
    maxPayloadBytes: 10 * 1024 * 1024,
  }),
  academy: Object.freeze({
    allowedEngines: Object.freeze(['pdf', 'docs', 'documents']),
    dailyQuota: 500,
    maxPayloadBytes: 10 * 1024 * 1024,
  }),
  market: Object.freeze({
    allowedEngines: Object.freeze([
      'creative',
      'files',
      'competitor-analysis',
      'market-demand',
      'opportunity-gap',
      'site-suitability',
      'map-layers',
    ]),
    dailyQuota: 800,
    maxPayloadBytes: 10 * 1024 * 1024,
  }),
  programs: Object.freeze({
    allowedEngines: Object.freeze(['pdf', 'documents', 'web']),
    dailyQuota: 500,
    maxPayloadBytes: 10 * 1024 * 1024,
  }),
});

export function ensureEngineGatewaySchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS engine_jobs (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      engine TEXT NOT NULL,
      operation TEXT NOT NULL,
      idempotency_key TEXT,
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','FAILED')),
      actor_id TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      result_json TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_engine_jobs_world_idem
      ON engine_jobs(world, idempotency_key) WHERE idempotency_key IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_engine_jobs_world_day ON engine_jobs(world, created_at DESC);

    CREATE TABLE IF NOT EXISTS engine_artifacts (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL REFERENCES engine_jobs(id),
      world TEXT NOT NULL,
      engine TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_engine_artifacts_job ON engine_artifacts(job_id);
    CREATE INDEX IF NOT EXISTS idx_engine_artifacts_world ON engine_artifacts(world, created_at DESC);

    CREATE TABLE IF NOT EXISTS engine_audit (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      job_id TEXT,
      engine TEXT NOT NULL,
      operation TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      status TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  ensureBrandKitSchema(db);
  ensureSocialHubSchema(db);
  ensureAdsAndWebSchema(db);
}

function getWorldPolicy(world) {
  const policy = WORLD_ENGINE_POLICIES[world];
  if (!policy) {
    throw new DomainError(`World '${world}' is not authorized to access central engines`, 403);
  }
  return policy;
}

function persistArtifact(db, { jobId, world, engine, fileName, mimeType, buffer, storageRoot }) {
  if (!SAFE_FILE_RE.test(fileName)) {
    throw new DomainError(`Unsafe artifact file name: ${fileName}`, 400);
  }
  const artifactId = randomUUID();
  const root = resolve(storageRoot);
  const targetDir = resolve(root, world, artifactId);
  if (!targetDir.startsWith(root + sep)) {
    throw new DomainError('Artifact storage path violation', 400);
  }
  mkdirSync(targetDir, { recursive: true });
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  writeFileSync(join(targetDir, fileName), buf);
  const digest = sha256Buf(buf);
  const at = nowIso();

  run(
    db,
    `INSERT INTO engine_artifacts (id,job_id,world,engine,file_name,mime_type,byte_size,sha256,created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    artifactId,
    jobId,
    world,
    engine,
    fileName,
    mimeType || 'application/octet-stream',
    buf.length,
    digest,
    at,
  );
  return {
    artifactId,
    fileName,
    mimeType: mimeType || 'application/octet-stream',
    byteSize: buf.length,
    sha256: digest,
    downloadPath: world === 'owner'
      ? `/api/bridge/owner/engines/artifacts/${artifactId}/${fileName}`
      : `/api/bridge/engines/artifacts/${artifactId}/${fileName}`,
  };
}

function sanitizeFilenameBase(raw, fallback) {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return cleaned || fallback;
}

function extFromMime(mime) {
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (mime === 'application/zip') return 'zip';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/avif') return 'avif';
  if (mime === 'image/tiff') return 'tiff';
  if (mime === 'image/svg+xml') return 'svg';
  if (mime?.startsWith('text/csv')) return 'csv';
  if (mime?.startsWith('text/markdown')) return 'md';
  if (mime?.startsWith('text/html')) return 'html';
  if (mime?.startsWith('text/css')) return 'css';
  if (mime?.startsWith('application/xml')) return 'xml';
  if (mime?.startsWith('text/plain')) return 'txt';
  return 'bin';
}

/**
 * Extracts raw Buffers out of an engine result into isolated per-world artifacts
 * so SQLite job records stay compact and all binaries are checksummed & world-fenced.
 */
function materializeEngineOutput(db, { jobId, world, engine, operation, raw, storageRoot, creativeStorageRoot = null }) {
  const artifacts = [];
  const save = (fileName, mimeType, buffer) => {
    const a = persistArtifact(db, { jobId, world, engine, fileName, mimeType, buffer, storageRoot });
    artifacts.push(a);
    return a;
  };

  if (!raw || typeof raw !== 'object') {
    return { output: raw, artifacts };
  }

  // Case 1: Single binary { bytes: Buffer, mimeType, ... } (PDF, Sheets, Docs, Files zip/imageConvert)
  if (Buffer.isBuffer(raw.bytes)) {
    const ext = extFromMime(raw.mimeType);
    const { bytes, ...rest } = raw;
    save(`${engine}-${operation}.${ext}`, raw.mimeType || 'application/octet-stream', bytes);
    return { output: { ...rest, byteSize: bytes.length }, artifacts };
  }

  // Case 2: PDF split { parts: [{ range, label, pageCount, bytes }] }
  if (engine === 'pdf' && operation === 'split' && Array.isArray(raw.parts)) {
    const partsMeta = raw.parts.map((p, idx) => {
      const a = save(`part-${idx + 1}.pdf`, 'application/pdf', p.bytes);
      return {
        range: p.range,
        label: p.label ?? p.range,
        pageCount: p.pageCount,
        artifactId: a.artifactId,
        fileName: a.fileName,
        sha256: a.sha256,
      };
    });
    return { output: { partCount: partsMeta.length, parts: partsMeta }, artifacts };
  }

  // Case 3: Sheets split { parts: [{ sheetName, rowCount, bytes }] }
  if (engine === 'sheets' && operation === 'split' && Array.isArray(raw.parts)) {
    const sheetsMeta = raw.parts.map((s, idx) => {
      const base = sanitizeFilenameBase(s.sheetName, `sheet-${idx + 1}`);
      const a = save(`${idx + 1}-${base}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', s.bytes);
      return { sheetName: s.sheetName, rowCount: s.rowCount, artifactId: a.artifactId, fileName: a.fileName, sha256: a.sha256 };
    });
    return { output: { sheetCount: sheetsMeta.length, parts: sheetsMeta }, artifacts };
  }

  // Case 4: Files imageBatch / qrGenerate
  if (engine === 'files' && operation === 'imageBatch' && Array.isArray(raw.images)) {
    const items = raw.images.map((img, idx) => {
      const ext = extFromMime(img.mimeType);
      const { bytes, ...rest } = img;
      const a = save(`image-${idx + 1}.${ext}`, img.mimeType, bytes);
      return { ...rest, artifactId: a.artifactId, fileName: a.fileName };
    });
    return { output: { count: items.length, images: items }, artifacts };
  }
  if (engine === 'files' && operation === 'qrGenerate' && Buffer.isBuffer(raw.pngBuffer)) {
    save('qr-code.png', 'image/png', raw.pngBuffer);
    save('qr-code.svg', 'image/svg+xml', Buffer.from(raw.svg, 'utf8'));
    return { output: { sizePx: raw.sizePx, pngBytes: raw.pngBytes, svgBytes: raw.svgBytes }, artifacts };
  }
  if (engine === 'files' && operation === 'zipExtract' && Array.isArray(raw.files)) {
    const extracted = raw.files.map((item, idx) => {
      const safeName = sanitizeFilenameBase(String(item.name || '').replace(/[/\\]+/g, '_'), `extracted-${idx + 1}.bin`);
      const a = save(`${idx + 1}-${safeName}`, 'application/octet-stream', item.bytes);
      return {
        originalPath: item.name,
        sizeBytes: item.sizeBytes,
        sha256: item.sha256,
        artifactId: a.artifactId,
        fileName: a.fileName,
        downloadPath: a.downloadPath,
      };
    });
    return { output: { entryCount: extracted.length, files: extracted }, artifacts };
  }

  // Case 4b: Clean contactsApply emits downloadable cleaned VCF/CSV + Time-Machine Undo VCF artifacts
  if (engine === 'clean' && operation === 'contactsApply' && typeof raw.vcardExport === 'string') {
    save('cleaned-contacts.vcf', 'text/vcard; charset=utf-8', Buffer.from(raw.vcardExport, 'utf8'));
    if (typeof raw.csvExport === 'string') {
      save('cleaned-contacts.csv', 'text/csv; charset=utf-8', Buffer.from(raw.csvExport, 'utf8'));
    }
    if (typeof raw.backupSnapshot?.vcardBackup === 'string') {
      save('undo-backup-contacts.vcf', 'text/vcard; charset=utf-8', Buffer.from(raw.backupSnapshot.vcardBackup, 'utf8'));
    }
    return { output: raw, artifacts };
  }

  // Case 5: Brand logo kit { svgs, binaries }
  if (engine === 'brand' && operation === 'generate' && raw.binaries) {
    save('logo-primary.svg', 'image/svg+xml', Buffer.from(raw.svgs.primary, 'utf8'));
    save('logo-horizontal.svg', 'image/svg+xml', Buffer.from(raw.svgs.horizontal, 'utf8'));
    save('logo-monogram.svg', 'image/svg+xml', Buffer.from(raw.svgs.monogram, 'utf8'));
    save('logo-monochrome-dark.svg', 'image/svg+xml', Buffer.from(raw.svgs.monochromeDark, 'utf8'));
    save('logo-monochrome-light.svg', 'image/svg+xml', Buffer.from(raw.svgs.monochromeLight, 'utf8'));
    save('logo-primary-1024.png', 'image/png', raw.binaries.primaryPng);
    save('logo-horizontal.png', 'image/png', raw.binaries.horizontalPng);
    save('logo-monogram.png', 'image/png', raw.binaries.monogramPng);
    save('favicon-64.png', 'image/png', raw.binaries.faviconPng);
    save('brand-sheet.pdf', 'application/pdf', raw.binaries.brandSheetPdf);
    return {
      output: {
        id: raw.id,
        world: raw.world,
        organizationKey: raw.organizationKey,
        kit: raw.kit,
        sha256: raw.sha256,
        createdAt: raw.createdAt,
      },
      artifacts,
    };
  }

  // Case 6: Brochure / Company Profile / Carousel
  if (engine === 'brochure') {
    if (operation === 'foldedBrochure' && Buffer.isBuffer(raw.pdfBytes)) {
      save(`brochure-${raw.foldType}-print.pdf`, 'application/pdf', raw.pdfBytes);
      (raw.sidePngs || []).forEach((png, i) => save(`brochure-side-${i + 1}.png`, 'image/png', png));
      return { output: { foldType: raw.foldType, panelCount: raw.panelCount, pageCount: raw.pageCount }, artifacts };
    }
    if (operation === 'companyProfile' && Buffer.isBuffer(raw.pdfBytes)) {
      save('company-profile.pdf', 'application/pdf', raw.pdfBytes);
      return { output: { pageCount: raw.pageCount, mimeType: raw.mimeType }, artifacts };
    }
    if (operation === 'carouselPack' && Array.isArray(raw.slides)) {
      save('carousel-deck.pdf', 'application/pdf', raw.pdfBytes);
      const slideMeta = raw.slides.map((s) => {
        const pngA = save(`slide-${s.slideIndex}.png`, 'image/png', s.pngBuffer);
        const webpA = save(`slide-${s.slideIndex}.webp`, 'image/webp', s.webpBuffer);
        return { slideIndex: s.slideIndex, width: s.width, height: s.height, pngArtifactId: pngA.artifactId, webpArtifactId: webpA.artifactId };
      });
      return { output: { slideCount: raw.slideCount, slides: slideMeta }, artifacts };
    }
  }

  // Case 7: Official Letter / ATS CV (PDF + DOCX)
  if (engine === 'documents' && Buffer.isBuffer(raw.pdfBytes) && Buffer.isBuffer(raw.docxBytes)) {
    const prefix = operation === 'officialLetter' ? 'official-letter' : 'ats-cv';
    save(`${prefix}.pdf`, 'application/pdf', raw.pdfBytes);
    save(`${prefix}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', raw.docxBytes);
    const { pdfBytes, docxBytes, ...rest } = raw;
    return { output: { ...rest, pdfByteSize: pdfBytes.length, docxByteSize: docxBytes.length }, artifacts };
  }

  // Case 8: Web Landing Page Bundle ({ files: { 'index.html': Buffer, ... } })
  if (engine === 'web' && operation === 'generateLandingPage' && raw.files) {
    const mimeByFile = {
      'index.html': 'text/html; charset=utf-8',
      'styles.css': 'text/css; charset=utf-8',
      'sitemap.xml': 'application/xml; charset=utf-8',
      'robots.txt': 'text/plain; charset=utf-8',
    };
    for (const [name, buf] of Object.entries(raw.files)) {
      save(name, mimeByFile[name] || 'application/octet-stream', buf);
    }
    const { files, ...rest } = raw;
    return { output: rest, artifacts };
  }

  // Case 9: Creative Studio Pack ({ packId, assets: [...] }) -> materialize real files into engine_artifacts
  if (engine === 'creative' && operation === 'generate' && Array.isArray(raw.assets)) {
    const readOpts = {
      ...(creativeStorageRoot ? { storageRoot: creativeStorageRoot } : {}),
      world,
    };
    const materializedAssets = raw.assets.map((asset, idx) => {
      const safeFmt = sanitizeFilenameBase(asset.formatId || `asset-${idx + 1}`, `asset-${idx + 1}`);
      const shortId = sanitizeFilenameBase(String(asset.id || '').slice(0, 8), String(idx + 1));
      const prefix = `${idx + 1}-${safeFmt}-${shortId}`;
      const assetArtifacts = {};

      const pngFile = readCreativeAssetFile(db, asset.id, 'artwork.png', readOpts);
      assetArtifacts.png = save(`${prefix}-artwork.png`, pngFile.contentType, pngFile.buffer);

      const webpFile = readCreativeAssetFile(db, asset.id, 'artwork.webp', readOpts);
      assetArtifacts.webp = save(`${prefix}-artwork.webp`, webpFile.contentType, webpFile.buffer);

      if (asset.hasPdf) {
        const pdfFile = readCreativeAssetFile(db, asset.id, 'print-ready.pdf', readOpts);
        assetArtifacts.pdf = save(`${prefix}-print-ready.pdf`, pdfFile.contentType, pdfFile.buffer);
      }
      return { ...asset, artifacts: assetArtifacts };
    });
    return {
      output: {
        ...raw,
        assets: materializedAssets,
      },
      artifacts,
    };
  }

  return { output: raw, artifacts };
}

/**
 * Zero-PII SQLite persistence guard for the stateless `clean` engine.
 * Strips all raw contacts, phone numbers, names, emails, vCard/CSV exports,
 * backup snapshots, search queries, and unknown contact lists before persisting
 * `engine_jobs.result_json` — keeping ONLY counts, metrics, hashes, and status.
 */
function redactCleanOutputForPersistence(operation, output) {
  if (!output || typeof output !== 'object') {
    return { redactedForZeroPii: true, operation };
  }
  switch (operation) {
    case 'contactsAudit':
      return {
        redactedForZeroPii: true,
        operation,
        contactsCount: Array.isArray(output.contacts) ? output.contacts.length : 0,
        summary: output.report?.summary ?? null,
        issuesCount: Array.isArray(output.report?.issues) ? output.report.issues.length : 0,
      };
    case 'contactsApply':
      return {
        redactedForZeroPii: true,
        operation,
        backupSnapshot: output.backupSnapshot
          ? {
              snapshotId: output.backupSnapshot.snapshotId ?? null,
              createdAt: output.backupSnapshot.createdAt ?? null,
              checksumSha256: output.backupSnapshot.checksumSha256 ?? null,
              originalCount: Number(output.backupSnapshot.originalCount) || 0,
            }
          : null,
        contactsCount: Array.isArray(output.contacts) ? output.contacts.length : 0,
        vcardByteLength: typeof output.vcardExport === 'string' ? Buffer.byteLength(output.vcardExport, 'utf8') : 0,
        csvByteLength: typeof output.csvExport === 'string' ? Buffer.byteLength(output.csvExport, 'utf8') : 0,
        stats: output.stats ?? null,
      };
    case 'familyUnknownContacts':
      return {
        redactedForZeroPii: true,
        operation,
        totalChecked: Number(output.totalChecked) || 0,
        unknownContactsCount: Array.isArray(output.unknownContacts) ? output.unknownContacts.length : 0,
      };
    case 'familySafeSearch':
      return {
        redactedForZeroPii: true,
        operation,
        decision: output.decision ?? null,
        matchedRule: output.matchedRule ?? null,
        querySha256: typeof output.queryOrUrl === 'string'
          ? sha256Buf(Buffer.from(output.queryOrUrl, 'utf8'))
          : null,
      };
    case 'familyGeofenceEvaluate':
      return {
        redactedForZeroPii: true,
        operation,
        insideSafeZone: Boolean(output.insideSafeZoneId),
        batteryPercent: output.batteryPercent ?? null,
        lowBatteryAwayAlert: Boolean(output.lowBatteryAwayAlert),
      };
    case 'familyLockEvaluate':
      return {
        redactedForZeroPii: true,
        operation,
        isLocked: Boolean(output.isLocked),
        reasonCode: output.reasonCode ?? null,
        minutesRemainingToday: output.minutesRemainingToday ?? null,
        nextUnlockHint: output.nextUnlockHint ?? null,
        emergencyAllowlistCount: Array.isArray(output.emergencyAllowed) ? output.emergencyAllowed.length : 0,
      };
    case 'privacyAuditApp':
      return {
        redactedForZeroPii: true,
        operation,
        category: output.category ?? null,
        riskScore: output.riskScore ?? null,
        riskLevel: output.riskLevel ?? null,
        findingsCount: Array.isArray(output.unjustifiedFindings) ? output.unjustifiedFindings.length : 0,
      };
    case 'platformCapabilities':
      return {
        redactedForZeroPii: true,
        operation,
        platformCount: Array.isArray(output.platforms) ? output.platforms.length : 0,
      };
    default:
      return { redactedForZeroPii: true, operation };
  }
}

/**
 * Returns the live catalog of central engines filtered/annotated for a given world
 * along with honest external binary converter availability (zero fabrication).
 */
export function getCentralEngineCatalog(db, { world = 'owner' } = {}) {
  ensureEngineGatewaySchema(db);
  const policy = getWorldPolicy(world);
  const allowedSet = new Set(policy.allowedEngines);
  const engines = Object.values(CENTRAL_ENGINE_CATALOG).map((entry) => ({
    ...entry,
    authorizedForWorld: allowedSet.has(entry.key),
  }));
  const startOfDay = `${nowIso().slice(0, 10)}T00:00:00.000Z`;
  const usedToday = get(
    db,
    'SELECT COUNT(*) AS n FROM engine_jobs WHERE world=? AND created_at>=?',
    world,
    startOfDay,
  ).n;

  return {
    world,
    totalEngines: engines.length,
    authorizedEnginesCount: engines.filter((e) => e.authorizedForWorld).length,
    dailyQuota: policy.dailyQuota,
    usedToday,
    remainingToday: Math.max(0, policy.dailyQuota - usedToday),
    maxPayloadBytes: policy.maxPayloadBytes,
    externalConverters: probeExternalPdfConverters(),
    engines: world === 'owner' ? engines : engines.filter((e) => e.authorizedForWorld),
  };
}

const PILLAR_TO_POOL = Object.freeze({
  SOFTWARE_WORLD: 'software',
  DESIGN_BRAND_DOCS: 'design',
  MARKETING_SOCIAL_WEB: 'marketing',
  BUSINESS_ANALYSIS: 'business-analysis',
  SPATIAL_MAPS: 'spatial-maps',
});

function assertExecutiveControlsOpen(db, { world, pillar }) {
  try {
    const hasKs = get(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='executive_kill_switches'");
    if (hasKs) {
      const globalKs = get(db, "SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'");
      if (globalKs?.engaged === 1) {
        throw new DomainError(`Execution halted by Executive Global Kill-Switch: ${globalKs.reason || 'disabled'}`, 503);
      }
      const pool = PILLAR_TO_POOL[pillar];
      if (pool) {
        const poolKs = get(
          db,
          'SELECT engaged, reason FROM executive_kill_switches WHERE UPPER(scope_key)=?',
          `POOL:${pool.toUpperCase()}`,
        );
        if (poolKs?.engaged === 1) {
          throw new DomainError(`Pool '${pool}' halted by Executive Kill-Switch: ${poolKs.reason || 'disabled'}`, 503);
        }
      }
    }
    const hasOv = get(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='executive_world_overrides'");
    if (hasOv && world) {
      const ov = get(db, 'SELECT engine_hold, reason FROM executive_world_overrides WHERE world=?', world);
      if (ov?.engine_hold === 1) {
        throw new DomainError(`World '${world}' engines held by Executive Command: ${ov.reason || 'hold'}`, 403);
      }
    }
  } catch (err) {
    if (err instanceof DomainError) throw err;
  }
}

/**
 * Governed execution entry point for all 28 central engines across 5 isolated pools.
 */
export async function executeEngineJob(
  db,
  { world, engine, operation, payload = {}, actor = null, idempotencyKey = null } = {},
  options = {},
) {
  ensureEngineGatewaySchema(db);
  if (typeof world !== 'string' || !world.trim()) throw new DomainError('world is required', 400);
  if (typeof engine !== 'string' || !CENTRAL_ENGINE_CATALOG[engine]) {
    throw new DomainError(`Unknown central engine: ${engine}`, 404);
  }
  const catalogEntry = CENTRAL_ENGINE_CATALOG[engine];
  if (typeof operation !== 'string' || !catalogEntry.operations.includes(operation)) {
    throw new DomainError(`Unsupported operation '${operation}' for engine '${engine}'`, 400);
  }

  assertExecutiveControlsOpen(db, { world, pillar: catalogEntry.pillar });

  const policy = getWorldPolicy(world);
  if (!policy.allowedEngines.includes(engine)) {
    throw new DomainError(`World '${world}' is not authorized to invoke engine '${engine}'`, 403);
  }

  const cleanIdem = typeof idempotencyKey === 'string' && idempotencyKey.trim()
    ? idempotencyKey.trim().slice(0, 120)
    : null;
  if (cleanIdem) {
    const existing = get(
      db,
      'SELECT * FROM engine_jobs WHERE world=? AND idempotency_key=?',
      world,
      cleanIdem,
    );
    if (existing) {
      const existingArtifacts = all(
        db,
        'SELECT id AS artifactId, file_name AS fileName, mime_type AS mimeType, byte_size AS byteSize, sha256 FROM engine_artifacts WHERE job_id=?',
        existing.id,
      ).map((a) => ({
        ...a,
        downloadPath: world === 'owner'
          ? `/api/bridge/owner/engines/artifacts/${a.artifactId}/${a.fileName}`
          : `/api/bridge/engines/artifacts/${a.artifactId}/${a.fileName}`,
      }));
      return {
        jobId: existing.id,
        world: existing.world,
        engine: existing.engine,
        operation: existing.operation,
        status: existing.status,
        replayed: true,
        durationMs: existing.duration_ms,
        output: existing.result_json ? JSON.parse(existing.result_json) : null,
        artifacts: existingArtifacts,
        createdAt: existing.created_at,
      };
    }
  }

  const quotaLimit = Number.isInteger(options.dailyQuotaOverride) ? options.dailyQuotaOverride : policy.dailyQuota;
  const startOfDay = `${nowIso().slice(0, 10)}T00:00:00.000Z`;
  const usedToday = get(
    db,
    'SELECT COUNT(*) AS n FROM engine_jobs WHERE world=? AND created_at>=?',
    world,
    startOfDay,
  ).n;
  if (usedToday >= quotaLimit) {
    throw new DomainError(`Daily engine quota exceeded for world '${world}' (${usedToday}/${quotaLimit})`, 429);
  }

  const storageRoot = options.storageRoot ?? DEFAULT_ENGINE_STORAGE_ROOT;
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const effectiveActor = actor && typeof actor === 'object'
    ? actor
    : { id: `${world}-service`, role: world === 'owner' ? 'SUPER_ADMIN' : 'WORLD_SERVICE' };

  const scopedPayload = payload && typeof payload === 'object' && !Array.isArray(payload)
    ? { ...payload, world }
    : { world };

  const jobId = randomUUID();
  const started = Date.now();
  try {
    let raw;
    switch (engine) {
      case 'pdf':
        raw = await runPdfOperation(operation, scopedPayload);
        break;
      case 'sheets':
        raw = await runSheetsOperation(operation, scopedPayload);
        break;
      case 'docs':
        raw = await runDocsOperation(operation, scopedPayload);
        break;
      case 'files':
        raw = await runFilesOperation(operation, scopedPayload);
        break;
      case 'clean':
        raw = await runCleanHygieneOperation(operation, scopedPayload);
        break;
      case 'creative': {
        const effectiveCreativeStorageRoot =
          options.creativeStorageRoot ?? (options.storageRoot ? resolve(options.storageRoot, '_creative') : undefined);
        if (operation === 'catalog') {
          raw = getCreativeStudioCatalog(db, { env, world });
        } else {
          // Creative studio enforces SUPER_ADMIN actor internally; for authorized worlds
          // (marketing/stores/market) we allow STUDIO_LOCAL generation with audited world actor
          // while AI_IMAGE_LIVE remains strictly SUPER_ADMIN-only.
          if (scopedPayload.backgroundMode === 'AI_IMAGE_LIVE' && effectiveActor.role !== 'SUPER_ADMIN') {
            throw new DomainError('AI_IMAGE_LIVE requires explicit SUPER_ADMIN owner authorization', 403);
          }
          const studioActor = effectiveActor.role === 'SUPER_ADMIN'
            ? effectiveActor
            : { id: `world:${world}:${effectiveActor.id}`, role: 'SUPER_ADMIN' };
          raw = await generateCreativeAssetPack(db, scopedPayload, studioActor, {
            ...(effectiveCreativeStorageRoot ? { storageRoot: effectiveCreativeStorageRoot } : {}),
            fetchImpl,
            env,
            world,
          });
        }
        break;
      }
      case 'brand':
        if (operation === 'generate') {
          raw = await generateBrandLogoKit(db, scopedPayload, effectiveActor);
        } else if (operation === 'list') {
          raw = { kits: listBrandKits(db, { world: world === 'owner' ? (payload.world || null) : world, limit: payload.limit }) };
        } else {
          const kit = getBrandKit(db, payload.id);
          if (!kit) throw new DomainError('Brand kit not found', 404);
          if (world !== 'owner' && kit.world !== world) throw new DomainError('Cross-world brand kit access denied', 403);
          raw = kit;
        }
        break;
      case 'brochure':
        if (operation === 'foldedBrochure') raw = await generateFoldedBrochure(scopedPayload);
        else if (operation === 'companyProfile') raw = await generateCompanyProfile(scopedPayload);
        else raw = await generateCarouselPack(scopedPayload);
        break;
      case 'documents':
        if (operation === 'officialLetter') raw = await generateOfficialLetter(scopedPayload);
        else if (operation === 'atsCv') raw = await generateAtsCv(scopedPayload.cv ?? scopedPayload, scopedPayload);
        else raw = auditCvAtsReadiness(scopedPayload.cv ?? scopedPayload, scopedPayload.targetJobKeywords);
        break;
      case 'social':
        raw = await runSocialOperation(db, operation, scopedPayload, effectiveActor, { env, fetchImpl });
        break;
      case 'ads':
        raw = await runAdsOperation(db, operation, scopedPayload, effectiveActor, { env });
        break;
      case 'web':
        raw = await runWebOperation(db, operation, scopedPayload, effectiveActor);
        break;
      default:
        if (BUSINESS_ANALYSIS_CATALOG[engine]) {
          raw = executeBusinessAnalysisEngine(engine, operation, scopedPayload).output;
        } else if (SPATIAL_MAPS_CATALOG[engine]) {
          raw = (await executeSpatialMapsEngineAsync(engine, operation, scopedPayload, { env, fetchImpl })).output;
        } else {
          throw new DomainError(`Unhandled engine: ${engine}`, 500);
        }
        break;
    }

    const durationMs = Date.now() - started;
    const at = nowIso();
    // Insert job record FIRST so foreign key on engine_artifacts succeeds cleanly
    run(
      db,
      `INSERT INTO engine_jobs (id,world,engine,operation,idempotency_key,status,actor_id,duration_ms,result_json,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      jobId,
      world,
      engine,
      operation,
      cleanIdem,
      'COMPLETED',
      effectiveActor.id,
      durationMs,
      null,
      at,
    );

    const effectiveCreativeStorageRoot =
      options.creativeStorageRoot ?? (options.storageRoot ? resolve(options.storageRoot, '_creative') : null);
    const { output, artifacts } = materializeEngineOutput(db, {
      jobId,
      world,
      engine,
      operation,
      raw,
      storageRoot,
      creativeStorageRoot: effectiveCreativeStorageRoot,
    });

    const persistedOutput =
      engine === 'clean' ? redactCleanOutputForPersistence(operation, output) : (output ?? null);
    const serializedOutput = JSON.stringify(persistedOutput);
    run(db, 'UPDATE engine_jobs SET result_json=? WHERE id=?', serializedOutput, jobId);
    run(
      db,
      'INSERT INTO engine_audit(id,world,job_id,engine,operation,actor_id,status,metadata_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      randomUUID(),
      world,
      jobId,
      engine,
      operation,
      effectiveActor.id,
      'COMPLETED',
      JSON.stringify({ durationMs, artifactCount: artifacts.length }),
      at,
    );

    return {
      jobId,
      world,
      engine,
      operation,
      status: 'COMPLETED',
      replayed: false,
      durationMs,
      output,
      artifacts,
      createdAt: at,
    };
  } catch (err) {
    const durationMs = Date.now() - started;
    const at = nowIso();
    run(
      db,
      'INSERT INTO engine_audit(id,world,job_id,engine,operation,actor_id,status,metadata_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
      randomUUID(),
      world,
      null,
      engine,
      operation,
      effectiveActor.id,
      'FAILED',
      JSON.stringify({ durationMs, error: String(err?.message || 'engine_error').slice(0, 200) }),
      at,
    );
    throw err;
  }
}

export function listEngineJobs(db, { world = 'owner', engine = null, limit = 30 } = {}) {
  ensureEngineGatewaySchema(db);
  const clauses = [];
  const params = [];
  if (world && world !== 'owner') {
    clauses.push('world=?');
    params.push(world);
  }
  if (engine) {
    clauses.push('engine=?');
    params.push(engine);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  const rows = all(
    db,
    `SELECT id,world,engine,operation,status,actor_id,duration_ms,created_at
       FROM engine_jobs ${where} ORDER BY created_at DESC LIMIT ?`,
    ...params,
    safeLimit,
  );
  return rows.map((r) => ({
    jobId: r.id,
    world: r.world,
    engine: r.engine,
    operation: r.operation,
    status: r.status,
    actorId: r.actor_id,
    durationMs: r.duration_ms,
    createdAt: r.created_at,
  }));
}

/**
 * Strictly world-isolated binary artifact reader.
 * Blocks path traversal and rejects any cross-world artifact access with `403`.
 */
export function readEngineArtifact(
  db,
  { world, artifactId, fileName } = {},
  { storageRoot = DEFAULT_ENGINE_STORAGE_ROOT } = {},
) {
  ensureEngineGatewaySchema(db);
  if (typeof artifactId !== 'string' || !UUID_RE.test(artifactId)) {
    throw new DomainError('Invalid artifactId', 400);
  }
  if (typeof fileName !== 'string' || !SAFE_FILE_RE.test(fileName)) {
    throw new DomainError('Invalid artifact fileName', 400);
  }
  const row = get(
    db,
    'SELECT * FROM engine_artifacts WHERE id=? AND file_name=?',
    artifactId,
    fileName,
  );
  if (!row) {
    throw new DomainError('Engine artifact not found', 404);
  }
  if (world !== 'owner' && row.world !== world) {
    throw new DomainError('Cross-world artifact access denied', 403);
  }
  const root = resolve(storageRoot);
  const fullPath = resolve(root, row.world, row.id, row.file_name);
  if (!fullPath.startsWith(root + sep)) {
    throw new DomainError('Artifact path traversal rejected', 400);
  }
  if (!existsSync(fullPath)) {
    throw new DomainError('Engine artifact binary missing on disk', 404);
  }
  return {
    artifactId: row.id,
    world: row.world,
    engine: row.engine,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sha256: row.sha256,
    buffer: readFileSync(fullPath),
  };
}

/**
 * Deletes a single world-scoped artifact from disk and SQLite (used for stateless `?consume=1` delivery).
 */
export function deleteEngineArtifact(
  db,
  { world, artifactId, fileName } = {},
  { storageRoot = DEFAULT_ENGINE_STORAGE_ROOT } = {},
) {
  ensureEngineGatewaySchema(db);
  if (typeof artifactId !== 'string' || !UUID_RE.test(artifactId)) return false;
  if (typeof fileName !== 'string' || !SAFE_FILE_RE.test(fileName)) return false;
  const row = get(
    db,
    'SELECT * FROM engine_artifacts WHERE id=? AND file_name=?',
    artifactId,
    fileName,
  );
  if (!row) return false;
  if (world !== 'owner' && row.world !== world) {
    throw new DomainError('Cross-world artifact deletion denied', 403);
  }
  const root = resolve(storageRoot);
  const artifactDir = resolve(root, row.world, row.id);
  if (artifactDir.startsWith(root + sep) && existsSync(artifactDir)) {
    rmSync(artifactDir, { recursive: true, force: true });
  }
  run(db, 'DELETE FROM engine_artifacts WHERE id=?', row.id);
  return true;
}

/**
 * Purges temporary scratch artifacts older than `maxAgeMs` from both disk and SQLite.
 * Keeps the isolated engines worker clean and stateless.
 */
export function purgeExpiredEngineArtifacts(
  db,
  { maxAgeMs = 30 * 60_000, storageRoot = DEFAULT_ENGINE_STORAGE_ROOT, nowMs = Date.now() } = {},
) {
  ensureEngineGatewaySchema(db);
  const safeMaxAge = Math.max(0, Number(maxAgeMs) || 0);
  const cutoffIso = new Date(nowMs - safeMaxAge).toISOString();
  const expired = all(
    db,
    'SELECT id, world, file_name, byte_size FROM engine_artifacts WHERE created_at <= ?',
    cutoffIso,
  );
  const root = resolve(storageRoot);
  let purgedCount = 0;
  let purgedBytes = 0;
  for (const row of expired) {
    const artifactDir = resolve(root, row.world, row.id);
    if (artifactDir.startsWith(root + sep) && existsSync(artifactDir)) {
      rmSync(artifactDir, { recursive: true, force: true });
    }
    run(db, 'DELETE FROM engine_artifacts WHERE id=?', row.id);
    purgedCount += 1;
    purgedBytes += Number(row.byte_size) || 0;
  }
  return { purgedCount, purgedBytes, cutoffIso };
}

/**
 * Safe sanitized operational summary for the Isolated Engines Department overview.
 */
export function getEngineGatewayMetrics(db) {
  ensureEngineGatewaySchema(db);
  const totalJobs = get(db, 'SELECT COUNT(*) AS n FROM engine_jobs').n;
  const activeArtifacts = get(db, 'SELECT COUNT(*) AS n FROM engine_artifacts').n;
  const totalArtifactBytes = get(db, 'SELECT COALESCE(SUM(byte_size), 0) AS s FROM engine_artifacts').s;
  const byWorldRows = all(db, 'SELECT world, COUNT(*) AS n FROM engine_jobs GROUP BY world');
  const byEngineRows = all(db, 'SELECT engine, COUNT(*) AS n FROM engine_jobs GROUP BY engine');
  return {
    totalJobs,
    activeArtifacts,
    totalArtifactBytes,
    jobsByWorld: Object.fromEntries(byWorldRows.map((r) => [r.world, r.n])),
    jobsByEngine: Object.fromEntries(byEngineRows.map((r) => [r.engine, r.n])),
    worldPolicies: Object.fromEntries(
      Object.entries(WORLD_ENGINE_POLICIES).map(([w, p]) => [
        w,
        {
          allowedEngines: [...p.allowedEngines],
          dailyQuota: p.dailyQuota,
          maxPayloadBytes: p.maxPayloadBytes,
        },
      ]),
    ),
    externalConverters: probeExternalPdfConverters(),
  };
}

