/**
 * JENAN INTELLIGENCE WORLD — Bilingual Arabic & English Typography Registry.
 *
 * Registers real Open Font License (OFL) Arabic & English TTF fonts bundled in
 * `assets/fonts/` (plus any custom brand fonts in `assets/fonts/custom/` and
 * OS Arabic/English fallbacks) into `@napi-rs/canvas` (Skia + HarfBuzz).
 *
 * Covers every major advertising typography category: Modern Executive Sans,
 * Bold Display, Classical Naskh, Ruqaa Calligraphy, Geometric Kufi, Poster
 * Display, Luxury Serif, and Corporate English Sans.
 */
import { existsSync, readdirSync } from 'node:fs';
import { extname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlobalFonts } from '@napi-rs/canvas';

const FONTS_ROOT = fileURLToPath(new URL('../../assets/fonts', import.meta.url));
const CUSTOM_FONTS_DIR = join(FONTS_ROOT, 'custom');

const BUNDLED_FONT_DEFS = Object.freeze([
  {
    id: 'cairo',
    family: 'JenanCairo',
    nameAr: 'القاهرة الحديث (Cairo — عصري إعلاني قوي)',
    nameEn: 'Cairo Modern Sans',
    script: 'bilingual',
    style: 'modern_sans',
    recommendedFor: ['tech', 'retail', 'corporate', 'social'],
    files: ['Cairo-Bold.ttf'],
    systemFallback: ['C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/tahomabd.ttf'],
  },
  {
    id: 'ibm_plex_arabic',
    family: 'JenanIBMPlexArabic',
    nameAr: 'IBM Plex العربي (تنفيذي فائق الوضوح)',
    nameEn: 'IBM Plex Sans Arabic',
    script: 'bilingual',
    style: 'editorial_sans',
    recommendedFor: ['corporate', 'b2b', 'fintech', 'reports'],
    files: ['IBMPlexSansArabic-Bold.ttf', 'IBMPlexSansArabic-Regular.ttf'],
    systemFallback: ['C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/tahoma.ttf'],
  },
  {
    id: 'alexandria',
    family: 'JenanAlexandria',
    nameAr: 'الإسكندرية الهندسي (Alexandria — فاخر عصري)',
    nameEn: 'Alexandria Geometric',
    script: 'bilingual',
    style: 'bold_display',
    recommendedFor: ['luxury', 'branding', 'real_estate', 'social'],
    files: ['Alexandria-Variable.ttf'],
    systemFallback: ['C:/Windows/Fonts/segoeuib.ttf'],
  },
  {
    id: 'tajawal',
    family: 'JenanTajawal',
    nameAr: 'تجوال (Tajawal — أنيق وسلس للعرض والطباعة)',
    nameEn: 'Tajawal Clean Sans',
    script: 'bilingual',
    style: 'modern_sans',
    recommendedFor: ['ecommerce', 'flyer', 'menu', 'social'],
    files: ['Tajawal-Bold.ttf', 'Tajawal-Regular.ttf'],
    systemFallback: ['C:/Windows/Fonts/tahoma.ttf'],
  },
  {
    id: 'amiri_naskh',
    family: 'JenanAmiri',
    nameAr: 'أميري نسخ (Amiri — نسخ كلاسيكي فاخر للمطبوعات)',
    nameEn: 'Amiri Classic Naskh',
    script: 'bilingual',
    style: 'luxury_naskh',
    recommendedFor: ['luxury', 'heritage', 'print', 'editorial'],
    files: ['Amiri-Bold.ttf', 'Amiri-Regular.ttf'],
    systemFallback: ['C:/Windows/Fonts/tradbdo.ttf', 'C:/Windows/Fonts/trado.ttf', 'C:/Windows/Fonts/arabtype.ttf'],
  },
  {
    id: 'aref_ruqaa',
    family: 'JenanArefRuqaa',
    nameAr: 'عارف رقعة (Aref Ruqaa — خط الرقعة الإعلاني الأصيل)',
    nameEn: 'Aref Ruqaa Calligraphy',
    script: 'ar',
    style: 'ruqaa_calligraphy',
    recommendedFor: ['ramadan', 'heritage', 'restaurant', 'gifts', 'poster'],
    files: ['ArefRuqaa-Bold.ttf', 'ArefRuqaa-Regular.ttf'],
    systemFallback: ['C:/Windows/Fonts/majallab.ttf', 'C:/Windows/Fonts/majalla.ttf'],
  },
  {
    id: 'reem_kufi',
    family: 'JenanReemKufi',
    nameAr: 'ريم كوفي (Reem Kufi — خط كوفي هندسي معماري)',
    nameEn: 'Reem Kufi Geometric',
    script: 'ar',
    style: 'kufi_geometric',
    recommendedFor: ['real_estate', 'architecture', 'luxury', 'logo', 'rollup'],
    files: ['ReemKufi-Variable.ttf'],
    systemFallback: ['C:/Windows/Fonts/DTNASKH0.TTF', 'C:/Windows/Fonts/majallab.ttf'],
  },
  {
    id: 'lalezar_poster',
    family: 'JenanLalezar',
    nameAr: 'لاله زار (Lalezar — خط بوسترات وعروض ضخمة جريء)',
    nameEn: 'Lalezar Bold Poster',
    script: 'ar',
    style: 'artistic_poster',
    recommendedFor: ['offers', 'retail', 'discounts', 'snapchat', 'tiktok'],
    files: ['Lalezar-Regular.ttf'],
    systemFallback: ['C:/Windows/Fonts/tahomabd.ttf'],
  },
  {
    id: 'sakkal_majalla',
    family: 'JenanSakkalMajalla',
    nameAr: 'مجلة صقال (Sakkal Majalla — عربي تحريري راقٍ)',
    nameEn: 'Sakkal Majalla',
    script: 'bilingual',
    style: 'luxury_naskh',
    recommendedFor: ['brochure', 'menu', 'editorial', 'formal'],
    files: [],
    systemFallback: [
      'C:/Windows/Fonts/majallab.ttf',
      'C:/Windows/Fonts/majalla.ttf',
      'C:/Windows/Fonts/tradbdo.ttf',
      '/usr/share/fonts/truetype/noto/NotoNaskhArabic-Bold.ttf',
      '/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf',
    ],
    bundledFallback: ['Amiri-Bold.ttf', 'Amiri-Regular.ttf'],
  },
  {
    id: 'playfair_en',
    family: 'JenanPlayfair',
    nameAr: 'Playfair Display (إنجليزي فاخر للماركات الراقية)',
    nameEn: 'Playfair Display Luxury Serif',
    script: 'en',
    style: 'luxury_serif',
    recommendedFor: ['luxury', 'fashion', 'hospitality', 'perfume'],
    files: ['PlayfairDisplay-Variable.ttf'],
    systemFallback: ['C:/Windows/Fonts/georgiab.ttf', 'C:/Windows/Fonts/timesbd.ttf'],
  },
  {
    id: 'montserrat_en',
    family: 'JenanMontserrat',
    nameAr: 'Montserrat (إنجليزي إعلاني عصري جريء)',
    nameEn: 'Montserrat Modern Display',
    script: 'en',
    style: 'bold_display',
    recommendedFor: ['tech', 'retail', 'corporate', 'startup'],
    files: ['Montserrat-Variable.ttf'],
    systemFallback: ['C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf'],
  },
  {
    id: 'inter_en',
    family: 'JenanInter',
    nameAr: 'Inter (إنجليزي تنفيذي دقيق للـB2B والتقنية)',
    nameEn: 'Inter Clean UI/Editorial',
    script: 'en',
    style: 'editorial_sans',
    recommendedFor: ['b2b', 'saas', 'corporate', 'linkedin'],
    files: ['Inter-Variable.ttf'],
    systemFallback: ['C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf'],
  },
  {
    id: 'bebas_en',
    family: 'JenanBebasNeue',
    nameAr: 'Bebas Neue (إنجليزي بوسترات وعناوين ضخمة)',
    nameEn: 'Bebas Neue Poster Display',
    script: 'en',
    style: 'artistic_poster',
    recommendedFor: ['offers', 'sports', 'events', 'poster'],
    files: ['BebasNeue-Regular.ttf'],
    systemFallback: ['C:/Windows/Fonts/impact.ttf', 'C:/Windows/Fonts/ARIALNB.TTF'],
  },
]);

let initialized = false;
let catalogScanned = false;
let registeredCatalog = [];
let catalogById = new Map();

function hasAnyExistingFile(paths) {
  for (const filePath of paths) {
    try {
      if (existsSync(filePath)) return true;
    } catch {
      // ignore unreadable fallback path
    }
  }
  return false;
}

function registerFontFiles(alias, paths) {
  let count = 0;
  for (const filePath of paths) {
    if (!existsSync(filePath)) continue;
    try {
      const ok = GlobalFonts.registerFromPath(filePath, alias);
      if (ok) count++;
    } catch {
      // Skip corrupt/incompatible font file safely and try next fallback.
    }
  }
  return count;
}

function buildFontEntries({ registerNative = true } = {}) {
  const entries = [];

  for (const def of BUNDLED_FONT_DEFS) {
    const bundledPaths = def.files.map((f) => join(FONTS_ROOT, f));
    let availableCount = registerNative
      ? registerFontFiles(def.family, bundledPaths)
      : (hasAnyExistingFile(bundledPaths) ? 1 : 0);
    let source = 'bundled';
    if (availableCount === 0) {
      availableCount = registerNative
        ? registerFontFiles(def.family, def.systemFallback)
        : (hasAnyExistingFile(def.systemFallback) ? 1 : 0);
      source = availableCount > 0 ? 'system' : 'fallback';
    }
    if (availableCount === 0 && Array.isArray(def.bundledFallback) && def.bundledFallback.length > 0) {
      const fallbackBundledPaths = def.bundledFallback.map((f) => join(FONTS_ROOT, f));
      availableCount = registerNative
        ? registerFontFiles(def.family, fallbackBundledPaths)
        : (hasAnyExistingFile(fallbackBundledPaths) ? 1 : 0);
      source = availableCount > 0 ? 'bundled_fallback' : 'fallback';
    }
    entries.push(
      Object.freeze({
        id: def.id,
        family: def.family,
        nameAr: def.nameAr,
        nameEn: def.nameEn,
        script: def.script,
        style: def.style,
        recommendedFor: Object.freeze([...def.recommendedFor]),
        available: availableCount > 0,
        source,
      }),
    );
  }

  // Also load any custom brand fonts dropped into assets/fonts/custom/*.{ttf,otf}
  if (existsSync(CUSTOM_FONTS_DIR)) {
    const files = readdirSync(CUSTOM_FONTS_DIR).filter((f) =>
      ['.ttf', '.otf'].includes(extname(f).toLowerCase()),
    );
    for (const file of files) {
      const stem = basename(file, extname(file)).replace(/[^a-zA-Z0-9_-]/g, '_');
      const id = `custom_${stem.toLowerCase()}`;
      const family = `JenanCustom_${stem}`;
      const fontPath = join(CUSTOM_FONTS_DIR, file);
      const loaded = registerNative ? registerFontFiles(family, [fontPath]) : (existsSync(fontPath) ? 1 : 0);
      if (loaded > 0) {
        entries.push(
          Object.freeze({
            id,
            family,
            nameAr: `خط مخصص: ${stem}`,
            nameEn: `Custom Font: ${stem}`,
            script: 'bilingual',
            style: 'custom',
            recommendedFor: Object.freeze(['brand', 'custom']),
            available: true,
            source: 'custom',
          }),
        );
      }
    }
  }

  return entries;
}

export function initializeFontRegistry(forceReload = false) {
  if (initialized && !forceReload) return registeredCatalog;
  const entries = buildFontEntries({ registerNative: true });
  registeredCatalog = Object.freeze(entries);
  catalogById = new Map(entries.map((e) => [e.id, e]));
  initialized = true;
  catalogScanned = true;
  return registeredCatalog;
}

export function listRegisteredFonts() {
  if (initialized || catalogScanned) return registeredCatalog;
  const entries = buildFontEntries({ registerNative: false });
  registeredCatalog = Object.freeze(entries);
  catalogById = new Map(entries.map((e) => [e.id, e]));
  catalogScanned = true;
  return registeredCatalog;
}

export function resolveFontFamily(fontId, { language = 'ar', role = 'headline' } = {}) {
  initializeFontRegistry();
  const chosen = fontId ? catalogById.get(fontId) : null;
  if (chosen && chosen.available) {
    // Always pair with a strong Arabic & Latin fallback stack so mixed bilingual text never shows tofu boxes.
    const fallbackAr = catalogById.get('ibm_plex_arabic')?.available
      ? 'JenanIBMPlexArabic'
      : catalogById.get('cairo')?.available
        ? 'JenanCairo'
        : 'Tahoma';
    const fallbackEn = catalogById.get('inter_en')?.available ? 'JenanInter' : 'Segoe UI';
    return `"${chosen.family}", "${fallbackAr}", "${fallbackEn}", sans-serif`;
  }
  if (language === 'en') {
    const primary = role === 'headline' ? catalogById.get('montserrat_en') : catalogById.get('inter_en');
    if (primary?.available) return `"${primary.family}", "Segoe UI", Arial, sans-serif`;
    return '"Segoe UI", Arial, sans-serif';
  }
  const primary = role === 'headline' ? catalogById.get('alexandria') ?? catalogById.get('cairo') : catalogById.get('ibm_plex_arabic') ?? catalogById.get('tajawal');
  if (primary?.available) return `"${primary.family}", "JenanIBMPlexArabic", "Segoe UI", Tahoma, sans-serif`;
  return '"Segoe UI", Tahoma, Arial, sans-serif';
}
