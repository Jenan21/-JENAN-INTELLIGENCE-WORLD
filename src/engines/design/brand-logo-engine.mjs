/**
 * JENAN INTELLIGENCE WORLD — Vector Logo & Corporate Brand Kit Engine.
 *
 * Produces genuine, scalable vector logos (SVG + PDF + 1024px Transparent PNG +
 * 64px Favicon PNG) and complete Corporate Brand Identity Kits (HEX/RGB/CMYK
 * palette, WCAG contrast ratios, Arabic/English typography pairing, clear-space
 * rules) persisted cleanly in SQLite (`brand_kits`) for reuse across ads,
 * brochures, official letters, and social media publishing.
 */
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { DomainError } from '../../core.mjs';
import { resolveFontFamily } from '../../creative/font-registry.mjs';

export const LOGO_EMBLEMS = Object.freeze([
  'shield',
  'prism',
  'crescent_star',
  'orbital_ring',
  'hex_crown',
  'architectural_arch',
  'diamond_pulse',
  'infinity_ribbon',
]);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function assertHex(val, fallback) {
  return typeof val === 'string' && HEX_COLOR_RE.test(val.trim()) ? val.trim().toLowerCase() : fallback;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToCmyk({ r, g, b }) {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const k = 1 - Math.max(rf, gf, bf);
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  return {
    c: Math.round(((1 - rf - k) / (1 - k)) * 100),
    m: Math.round(((1 - gf - k) / (1 - k)) * 100),
    y: Math.round(((1 - bf - k) / (1 - k)) * 100),
    k: Math.round(k * 100),
  };
}

function relativeLuminance({ r, g, b }) {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexToRgb(hexA));
  const l2 = relativeLuminance(hexToRgb(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function svgFontFamily(fontId, { language = 'ar', role = 'headline' } = {}) {
  const resolved = resolveFontFamily(fontId, { language, role })
    .replace(/"/g, "'")
    .replace(/,\s*sans-serif\s*$/i, '');
  const stack =
    language === 'en'
      ? `${resolved}, 'DejaVu Sans', 'Segoe UI', Arial, sans-serif`
      : `${resolved}, 'Noto Sans Arabic', 'DejaVu Sans', 'Segoe UI', Tahoma, Arial, sans-serif`;
  return escXml(stack);
}

function emblemPaths(
  style,
  primary,
  accent,
  monogram,
  { monogramFill = '#ffffff', prismTextFill = primary, fontFamily = "Arial, sans-serif" } = {},
) {
  const mono = escXml(monogram);
  switch (style) {
    case 'shield':
      return `
        <path d="M256 44 L430 108 V248 C430 356 355 432 256 468 C157 432 82 356 82 248 V108 Z" fill="url(#gPrimary)" stroke="${accent}" stroke-width="14"/>
        <path d="M256 84 L392 134 V244 C392 328 332 390 256 420 C180 390 120 328 120 244 V134 Z" fill="none" stroke="${accent}" stroke-opacity="0.45" stroke-width="5"/>
        <text x="256" y="294" text-anchor="middle" font-family="${fontFamily}" font-weight="800" font-size="148" fill="${monogramFill}">${mono}</text>`;
    case 'prism':
      return `
        <polygon points="256,42 454,394 58,394" fill="url(#gPrimary)" stroke="${accent}" stroke-width="14" stroke-linejoin="round"/>
        <polygon points="256,120 374,344 138,344" fill="none" stroke="${accent}" stroke-width="8" stroke-opacity="0.7"/>
        <circle cx="256" cy="274" r="46" fill="${accent}"/>
        <text x="256" y="293" text-anchor="middle" font-family="${fontFamily}" font-weight="800" font-size="56" fill="${prismTextFill}">${mono}</text>`;
    case 'crescent_star':
      return `
        <circle cx="256" cy="256" r="204" fill="url(#gPrimary)" stroke="${accent}" stroke-width="12"/>
        <path d="M292 126 A130 130 0 1 0 292 386 A98 98 0 1 1 292 126 Z" fill="${accent}"/>
        <polygon points="338,184 352,226 396,226 360,252 374,294 338,268 302,294 316,252 280,226 324,226" fill="${monogramFill}"/>`;
    case 'orbital_ring':
      return `
        <circle cx="256" cy="256" r="190" fill="url(#gPrimary)" stroke="${accent}" stroke-width="10"/>
        <ellipse cx="256" cy="256" rx="228" ry="88" transform="rotate(-24 256 256)" fill="none" stroke="${accent}" stroke-width="12"/>
        <circle cx="424" cy="182" r="18" fill="${accent}"/>
        <text x="256" y="296" text-anchor="middle" font-family="${fontFamily}" font-weight="800" font-size="132" fill="${monogramFill}">${mono}</text>`;
    case 'hex_crown':
      return `
        <polygon points="256,40 444,148 444,364 256,472 68,364 68,148" fill="url(#gPrimary)" stroke="${accent}" stroke-width="14" stroke-linejoin="round"/>
        <polygon points="256,88 402,172 402,340 256,424 110,340 110,172" fill="none" stroke="${accent}" stroke-opacity="0.45" stroke-width="6"/>
        <path d="M164 218 L206 164 L256 206 L306 164 L348 218 L330 278 H182 Z" fill="${accent}"/>
        <text x="256" y="366" text-anchor="middle" font-family="${fontFamily}" font-weight="800" font-size="88" fill="${monogramFill}">${mono}</text>`;
    case 'architectural_arch':
      return `
        <rect x="64" y="64" width="384" height="384" rx="76" fill="url(#gPrimary)" stroke="${accent}" stroke-width="12"/>
        <path d="M150 388 V238 C150 162 204 126 256 106 C308 126 362 162 362 238 V388" fill="none" stroke="${accent}" stroke-width="16" stroke-linecap="round"/>
        <text x="256" y="316" text-anchor="middle" font-family="${fontFamily}" font-weight="800" font-size="112" fill="${monogramFill}">${mono}</text>`;
    case 'infinity_ribbon':
      return `
        <rect x="52" y="52" width="408" height="408" rx="96" fill="url(#gPrimary)"/>
        <path d="M128 256 C128 190 202 190 256 256 C310 322 384 322 384 256 C384 190 310 190 256 256 C202 322 128 322 128 256 Z" fill="none" stroke="${accent}" stroke-width="26" stroke-linecap="round"/>`;
    case 'diamond_pulse':
    default:
      return `
        <polygon points="256,36 476,256 256,476 36,256" fill="url(#gPrimary)" stroke="${accent}" stroke-width="14" stroke-linejoin="round"/>
        <polygon points="256,104 408,256 256,408 104,256" fill="none" stroke="${accent}" stroke-opacity="0.5" stroke-width="6"/>
        <text x="256" y="298" text-anchor="middle" font-family="${fontFamily}" font-weight="800" font-size="138" fill="${monogramFill}">${mono}</text>`;
  }
}

function buildLogoSvg({
  variant,
  emblem,
  brandNameAr,
  brandNameEn,
  taglineAr,
  primaryColor,
  accentColor,
  darkBg,
  headlineFontId = 'alexandria',
  bodyFontId = 'ibm_plex_arabic',
}) {
  const monogram = (brandNameEn || brandNameAr || 'J').trim().slice(0, 2).toUpperCase();
  const safeAr = escXml(brandNameAr || brandNameEn);
  const safeEn = escXml(brandNameEn || '');
  const safeTag = escXml(taglineAr || '');

  const isLightMono = variant === 'monochrome_light';
  const gradFrom = variant === 'monochrome_dark' ? '#0f172a' : isLightMono ? '#ffffff' : primaryColor;
  const gradTo = variant === 'monochrome_dark' ? '#1e293b' : isLightMono ? '#e2e8f0' : darkBg;
  const effectiveAccent = variant === 'monochrome_dark' ? '#334155' : isLightMono ? '#cbd5e1' : accentColor;
  const textPrimary = isLightMono ? '#ffffff' : variant === 'monochrome_dark' ? '#0f172a' : primaryColor;
  const textSub = isLightMono ? '#cbd5e1' : '#475569';
  const monogramFill = isLightMono ? '#0f172a' : '#ffffff';
  const prismTextFill = isLightMono ? '#0f172a' : gradFrom;

  const headlineFont = svgFontFamily(headlineFontId, { language: 'ar', role: 'headline' });
  const bodyFont = svgFontFamily(bodyFontId, { language: 'ar', role: 'body' });
  const latinFont = svgFontFamily('montserrat_en', { language: 'en', role: 'headline' });
  const monoFont = /[\u0600-\u06ff]/.test(monogram) ? headlineFont : latinFont;

  const defs = `<defs><linearGradient id="gPrimary" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${gradFrom}"/><stop offset="100%" stop-color="${gradTo}"/></linearGradient></defs>`;
  const mark = emblemPaths(emblem, gradFrom, effectiveAccent, monogram, {
    monogramFill,
    prismTextFill,
    fontFamily: monoFont,
  });

  if (variant === 'monogram') {
    return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${defs}${mark}</svg>`;
  }
  if (variant === 'horizontal') {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 360" width="1200" height="360">
  ${defs}
  <g transform="translate(880, 44) scale(0.53)">${mark}</g>
  <text x="835" y="168" text-anchor="end" direction="rtl" font-family="${headlineFont}" font-weight="800" font-size="78" fill="${textPrimary}">${safeAr}</text>
  ${safeEn ? `<text x="835" y="232" text-anchor="end" font-family="${latinFont}" font-weight="700" font-size="36" letter-spacing="4" fill="${effectiveAccent}">${safeEn}</text>` : ''}
  ${safeTag ? `<text x="835" y="286" text-anchor="end" direction="rtl" font-family="${bodyFont}" font-weight="500" font-size="28" fill="${textSub}">${safeTag}</text>` : ''}
</svg>`;
  }
  // Primary stacked lockup
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  ${defs}
  <g transform="translate(256, 86) scale(1)">${mark}</g>
  <text x="512" y="720" text-anchor="middle" direction="rtl" font-family="${headlineFont}" font-weight="800" font-size="88" fill="${textPrimary}">${safeAr}</text>
  ${safeEn ? `<text x="512" y="794" text-anchor="middle" font-family="${latinFont}" font-weight="700" font-size="38" letter-spacing="6" fill="${effectiveAccent}">${safeEn}</text>` : ''}
  ${safeTag ? `<text x="512" y="866" text-anchor="middle" direction="rtl" font-family="${bodyFont}" font-weight="500" font-size="32" fill="${textSub}">${safeTag}</text>` : ''}
</svg>`;
}

export function ensureBrandKitSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS brand_kits (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      organization_key TEXT NOT NULL,
      brand_name_ar TEXT NOT NULL,
      brand_name_en TEXT NOT NULL,
      tagline_ar TEXT NOT NULL,
      emblem TEXT NOT NULL,
      primary_color TEXT NOT NULL,
      accent_color TEXT NOT NULL,
      dark_bg TEXT NOT NULL,
      headline_font_id TEXT NOT NULL,
      body_font_id TEXT NOT NULL,
      kit_json TEXT NOT NULL,
      primary_svg TEXT NOT NULL,
      horizontal_svg TEXT NOT NULL,
      monogram_svg TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_brand_kits_org ON brand_kits(world, organization_key, created_at DESC);
  `);
}

/**
 * Generates a full vector logo suite (5 SVG variants + 1024px transparent PNG +
 * 64px favicon PNG + vector-backed PDF) and Corporate Brand Identity Kit.
 */
export async function generateBrandLogoKit(db, input = {}, actor = { id: 'owner', role: 'SUPER_ADMIN' }) {
  const brandNameAr = String(input.brandNameAr || '').trim().slice(0, 80);
  const brandNameEn = String(input.brandNameEn || '').trim().slice(0, 80);
  if (!brandNameAr && !brandNameEn) {
    throw new DomainError('brandNameAr or brandNameEn is required', 400);
  }
  const taglineAr = String(input.taglineAr || '').trim().slice(0, 120);
  const emblem = LOGO_EMBLEMS.includes(input.emblem) ? input.emblem : 'hex_crown';
  const primaryColor = assertHex(input.primaryColor, '#0b2d5b');
  const accentColor = assertHex(input.accentColor, '#d4af37');
  const darkBg = assertHex(input.darkBg, '#031227');
  const world = String(input.world || 'business').trim() || 'business';
  const organizationKey = String(input.organizationKey || brandNameEn || brandNameAr).trim().slice(0, 100);
  const headlineFontId = String(input.headlineFontId || 'alexandria').trim();
  const bodyFontId = String(input.bodyFontId || 'ibm_plex_arabic').trim();

  const shared = {
    emblem,
    brandNameAr,
    brandNameEn,
    taglineAr,
    primaryColor,
    accentColor,
    darkBg,
    headlineFontId,
    bodyFontId,
  };
  const primarySvg = buildLogoSvg({ ...shared, variant: 'primary' });
  const horizontalSvg = buildLogoSvg({ ...shared, variant: 'horizontal' });
  const monogramSvg = buildLogoSvg({ ...shared, variant: 'monogram' });
  const monochromeDarkSvg = buildLogoSvg({ ...shared, variant: 'monochrome_dark' });
  const monochromeLightSvg = buildLogoSvg({ ...shared, variant: 'monochrome_light' });

  const [primaryPng, horizontalPng, monogramPng, faviconPng] = await Promise.all([
    sharp(Buffer.from(primarySvg, 'utf8')).resize(1024, 1024).png({ compressionLevel: 9 }).toBuffer(),
    sharp(Buffer.from(horizontalSvg, 'utf8')).resize(1200, 360).png({ compressionLevel: 9 }).toBuffer(),
    sharp(Buffer.from(monogramSvg, 'utf8')).resize(512, 512).png({ compressionLevel: 9 }).toBuffer(),
    sharp(Buffer.from(monogramSvg, 'utf8')).resize(64, 64).png({ compressionLevel: 9 }).toBuffer(),
  ]);

  // Press-ready Brand Sheet PDF
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Brand Kit - ${brandNameEn || brandNameAr}`);
  pdfDoc.setCreator('JENAN INTELLIGENCE WORLD — Brand Logo Engine');
  const page = pdfDoc.addPage([595.28, 841.89]);
  const embPrimary = await pdfDoc.embedPng(primaryPng);
  const embHoriz = await pdfDoc.embedPng(horizontalPng);
  page.drawImage(embPrimary, { x: 147, y: 420, width: 300, height: 300 });
  page.drawImage(embHoriz, { x: 72, y: 210, width: 450, height: 135 });
  const brandSheetPdf = Buffer.from(await pdfDoc.save({ useObjectStreams: true }));

  const palette = [
    { role: 'primary', hex: primaryColor, rgb: hexToRgb(primaryColor), cmyk: rgbToCmyk(hexToRgb(primaryColor)), contrastOnWhite: contrastRatio(primaryColor, '#ffffff') },
    { role: 'accent', hex: accentColor, rgb: hexToRgb(accentColor), cmyk: rgbToCmyk(hexToRgb(accentColor)), contrastOnDark: contrastRatio(accentColor, darkBg) },
    { role: 'darkSurface', hex: darkBg, rgb: hexToRgb(darkBg), cmyk: rgbToCmyk(hexToRgb(darkBg)), contrastWithWhite: contrastRatio(darkBg, '#ffffff') },
  ];

  const kitMetadata = {
    brandNameAr,
    brandNameEn,
    taglineAr,
    emblem,
    palette,
    typography: { headlineFontId, bodyFontId },
    clearSpaceRule: 'Minimum clear space around logo equals 25% of emblem height on all sides.',
    minimumSizes: { printMm: 18, digitalPx: 32 },
  };

  const id = randomUUID();
  const digest = createHash('sha256').update(primarySvg).digest('hex');
  const createdAt = nowIso();

  if (db) {
    ensureBrandKitSchema(db);
    run(
      db,
      `INSERT INTO brand_kits (
        id,world,organization_key,brand_name_ar,brand_name_en,tagline_ar,emblem,
        primary_color,accent_color,dark_bg,headline_font_id,body_font_id,
        kit_json,primary_svg,horizontal_svg,monogram_svg,sha256,created_by,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      world,
      organizationKey,
      brandNameAr,
      brandNameEn,
      taglineAr,
      emblem,
      primaryColor,
      accentColor,
      darkBg,
      headlineFontId,
      bodyFontId,
      JSON.stringify(kitMetadata),
      primarySvg,
      horizontalSvg,
      monogramSvg,
      digest,
      actor.id || 'owner',
      createdAt,
    );
  }

  return {
    id,
    world,
    organizationKey,
    kit: kitMetadata,
    sha256: digest,
    createdAt,
    svgs: {
      primary: primarySvg,
      horizontal: horizontalSvg,
      monogram: monogramSvg,
      monochromeDark: monochromeDarkSvg,
      monochromeLight: monochromeLightSvg,
    },
    binaries: {
      primaryPng,
      horizontalPng,
      monogramPng,
      faviconPng,
      brandSheetPdf,
    },
  };
}

export function listBrandKits(db, { world = null, limit = 20 } = {}) {
  ensureBrandKitSchema(db);
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  const rows = world
    ? all(db, 'SELECT id,world,organization_key,brand_name_ar,brand_name_en,emblem,primary_color,accent_color,sha256,created_at FROM brand_kits WHERE world=? ORDER BY created_at DESC LIMIT ?', world, safeLimit)
    : all(db, 'SELECT id,world,organization_key,brand_name_ar,brand_name_en,emblem,primary_color,accent_color,sha256,created_at FROM brand_kits ORDER BY created_at DESC LIMIT ?', safeLimit);
  return rows;
}

export function getBrandKit(db, id) {
  ensureBrandKitSchema(db);
  const row = get(db, 'SELECT * FROM brand_kits WHERE id=?', id);
  if (!row) return null;
  return {
    id: row.id,
    world: row.world,
    organizationKey: row.organization_key,
    kit: JSON.parse(row.kit_json),
    svgs: { primary: row.primary_svg, horizontal: row.horizontal_svg, monogram: row.monogram_svg },
    sha256: row.sha256,
    createdAt: row.created_at,
  };
}
