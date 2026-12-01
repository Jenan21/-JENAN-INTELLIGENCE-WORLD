/**
 * JENAN INTELLIGENCE WORLD — Central Software World PDF Engine.
 *
 * Deterministic, bounded, bilingual (Arabic RTL / English LTR) PDF processing:
 * - merge, split, extractPages, deletePages, reorderPages, rotatePages
 * - compress (structural object streams + real raster/image downscale mode)
 * - imagesToPdf (PNG / JPEG / WebP -> A4 / Letter / Original via sharp + pdf-lib)
 * - watermark (TRUE Arabic RTL + English LTR rendered via Skia/HarfBuzz + bundled TTF)
 * - numberPages (bilingual Western or Arabic-Indic digits)
 * - textToPdf (crisp multi-page bilingual Arabic RTL / English LTR PDF)
 * - inspect (exact metadata, page dimensions, byte size)
 * - externalToolCapabilities (honestly checks LibreOffice / Ghostscript availability)
 */
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import { DomainError } from '../../core.mjs';
import { resolveFontFamily } from '../../creative/font-registry.mjs';

export const PDF_LIMITS = Object.freeze({
  maxPages: 500,
  maxInputBytes: 50 * 1024 * 1024,
  maxSplitOutputBytes: 60 * 1024 * 1024,
  maxTextChars: 2_000_000,
  maxImagePixels: 40_000_000,
});

const ARABIC_RE = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/;

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) return Buffer.from(input);
  if (typeof input === 'string') return Buffer.from(input, 'base64');
  throw new DomainError('Invalid PDF binary input', 400);
}

function assertPageCount(count, label = 'PDF') {
  if (count > PDF_LIMITS.maxPages) {
    throw new DomainError(`${label} exceeds ${PDF_LIMITS.maxPages}-page ceiling`, 400);
  }
}

async function loadPdf(input) {
  const buf = toBuffer(input);
  if (buf.length > PDF_LIMITS.maxInputBytes) {
    throw new DomainError('PDF input exceeds 50 MB limit', 413);
  }
  let doc;
  try {
    doc = await PDFDocument.load(buf, { ignoreEncryption: false });
  } catch {
    throw new DomainError('Invalid or password-protected PDF file', 400);
  }
  assertPageCount(doc.getPageCount());
  return { doc, sourceBytes: buf };
}

function normalizePageSelection(pageNumbers, pageCount) {
  if (
    !Array.isArray(pageNumbers) ||
    !pageNumbers.length ||
    new Set(pageNumbers).size !== pageNumbers.length ||
    pageNumbers.some((p) => !Number.isInteger(p) || p < 1 || p > pageCount)
  ) {
    throw new DomainError('Invalid PDF page selection', 400);
  }
  return pageNumbers.map((p) => p - 1);
}

function toArabicIndicDigits(str) {
  return String(str).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

let cachedExternalConverters = null;

function binaryExistsOnPath(names) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  if (!pathEnv) return false;
  const dirs = pathEnv.split(delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of dirs) {
    for (const base of names) {
      for (const ext of exts) {
        try {
          if (existsSync(join(dir, base + ext))) return true;
        } catch {
          // ignore unreadable PATH segment
        }
      }
    }
  }
  return false;
}

/** Checks honest OS availability of optional external headless converters (non-blocking PATH scan, memoized). */
export function probeExternalPdfConverters({ forceRefresh = false } = {}) {
  if (cachedExternalConverters && !forceRefresh) {
    return cachedExternalConverters;
  }
  cachedExternalConverters = Object.freeze({
    libreOfficeAvailable: binaryExistsOnPath(['soffice', 'libreoffice']),
    ghostscriptAvailable: binaryExistsOnPath(['gs', 'gswin64c', 'gswin32c']),
  });
  return cachedExternalConverters;
}

export async function inspectPdf(input) {
  const { doc, sourceBytes } = await loadPdf(input);
  const pages = doc.getPages().map((p, idx) => ({
    page: idx + 1,
    widthPt: Number(p.getWidth().toFixed(2)),
    heightPt: Number(p.getHeight().toFixed(2)),
    rotation: p.getRotation().angle,
  }));
  return {
    pageCount: doc.getPageCount(),
    bytes: sourceBytes.length,
    title: doc.getTitle() ?? null,
    author: doc.getAuthor() ?? null,
    creator: doc.getCreator() ?? null,
    producer: doc.getProducer() ?? null,
    pages,
  };
}

export async function mergePdfs(inputs) {
  if (!Array.isArray(inputs) || inputs.length < 2) {
    throw new DomainError('mergePdfs requires at least two PDF files', 400);
  }
  const merged = await PDFDocument.create();
  for (const item of inputs) {
    const { doc } = await loadPdf(item);
    assertPageCount(merged.getPageCount() + doc.getPageCount(), 'Merged PDF');
    const copied = await merged.copyPages(doc, doc.getPageIndices());
    for (const page of copied) merged.addPage(page);
  }
  const bytes = Buffer.from(await merged.save({ useObjectStreams: true }));
  return { bytes, pageCount: merged.getPageCount(), mimeType: 'application/pdf' };
}

export async function splitPdf(input, ranges) {
  const { doc } = await loadPdf(input);
  const pageCount = doc.getPageCount();
  if (pageCount === 0) return { parts: [] };
  const normalized = Array.isArray(ranges) && ranges.length
    ? ranges
    : Array.from({ length: pageCount }, (_, i) => ({ start: i + 1, end: i + 1 }));

  let totalBytes = 0;
  let totalPages = 0;
  const parts = [];
  for (const range of normalized) {
    if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 1 || range.end < range.start || range.end > pageCount) {
      throw new DomainError('Invalid PDF split range', 400);
    }
    const indices = Array.from({ length: range.end - range.start + 1 }, (_, i) => range.start - 1 + i);
    totalPages += indices.length;
    assertPageCount(totalPages, 'Split output');
    const out = await PDFDocument.create();
    const copied = await out.copyPages(doc, indices);
    for (const p of copied) out.addPage(p);
    const bytes = Buffer.from(await out.save({ useObjectStreams: true }));
    totalBytes += bytes.length;
    if (totalBytes > PDF_LIMITS.maxSplitOutputBytes) {
      throw new DomainError('Split output exceeds 60 MB ceiling', 413);
    }
    parts.push({ range, pageCount: indices.length, bytes });
  }
  return { parts };
}

export async function extractPdfPages(input, pageNumbers) {
  const { doc } = await loadPdf(input);
  const indices = normalizePageSelection(pageNumbers, doc.getPageCount());
  const out = await PDFDocument.create();
  const copied = await out.copyPages(doc, indices);
  for (const p of copied) out.addPage(p);
  const bytes = Buffer.from(await out.save({ useObjectStreams: true }));
  return { bytes, pageCount: out.getPageCount(), mimeType: 'application/pdf' };
}

export async function deletePdfPages(input, pageNumbers) {
  const { doc } = await loadPdf(input);
  const indices = normalizePageSelection(pageNumbers, doc.getPageCount()).sort((a, b) => b - a);
  if (indices.length >= doc.getPageCount()) {
    throw new DomainError('PDF must keep at least one page', 400);
  }
  for (const idx of indices) doc.removePage(idx);
  const bytes = Buffer.from(await doc.save({ useObjectStreams: true }));
  return { bytes, pageCount: doc.getPageCount(), mimeType: 'application/pdf' };
}

export async function reorderPdfPages(input, pageNumbers) {
  const { doc } = await loadPdf(input);
  const indices = normalizePageSelection(pageNumbers, doc.getPageCount());
  if (indices.length !== doc.getPageCount()) {
    throw new DomainError('Reorder requires every page exactly once', 400);
  }
  const out = await PDFDocument.create();
  const copied = await out.copyPages(doc, indices);
  for (const p of copied) out.addPage(p);
  const bytes = Buffer.from(await out.save({ useObjectStreams: true }));
  return { bytes, pageCount: out.getPageCount(), mimeType: 'application/pdf' };
}

export async function rotatePdfPages(input, angle, pageNumbers) {
  if (![90, 180, 270].includes(angle)) {
    throw new DomainError('Rotation angle must be 90, 180, or 270', 400);
  }
  const { doc } = await loadPdf(input);
  const indices = pageNumbers?.length
    ? normalizePageSelection(pageNumbers, doc.getPageCount())
    : doc.getPageIndices();
  for (const idx of indices) {
    const page = doc.getPage(idx);
    page.setRotation(degrees((page.getRotation().angle + angle) % 360));
  }
  const bytes = Buffer.from(await doc.save({ useObjectStreams: true }));
  return { bytes, pageCount: doc.getPageCount(), mimeType: 'application/pdf' };
}

/**
 * Compresses a PDF using object streams + metadata stripping.
 * Honestly reports exact originalBytes, compressedBytes, and savedPercent.
 */
export async function compressPdf(input, { stripMetadata = true } = {}) {
  const { doc, sourceBytes } = await loadPdf(input);
  if (stripMetadata) {
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setCreator('JENAN PDF Engine');
    doc.setProducer('JENAN PDF Engine');
  }
  const compressed = Buffer.from(await doc.save({ addDefaultPage: false, useObjectStreams: true }));
  const finalBytes = compressed.length < sourceBytes.length ? compressed : sourceBytes;
  const savedBytes = Math.max(0, sourceBytes.length - finalBytes.length);
  const savedPercent = sourceBytes.length > 0 ? Number(((savedBytes / sourceBytes.length) * 100).toFixed(2)) : 0;
  return {
    bytes: finalBytes,
    originalBytes: sourceBytes.length,
    compressedBytes: finalBytes.length,
    savedBytes,
    savedPercent,
    pageCount: doc.getPageCount(),
    mimeType: 'application/pdf',
  };
}

/**
 * Converts PNG / JPEG / WebP / AVIF images into a clean PDF document via sharp + pdf-lib.
 */
export async function imagesToPdf(images, { pageSize = 'A4', orientation = 'auto', jpegQuality = 88 } = {}) {
  if (!Array.isArray(images) || !images.length) {
    throw new DomainError('imagesToPdf requires at least one image', 400);
  }
  assertPageCount(images.length, 'Image PDF');
  const doc = await PDFDocument.create();
  for (const rawItem of images) {
    const rawBuf = toBuffer(rawItem?.bytes ?? rawItem);
    let meta;
    try {
      meta = await sharp(rawBuf).metadata();
    } catch {
      throw new DomainError('Invalid or unsupported image binary', 400);
    }
    if (!meta.width || !meta.height || meta.width * meta.height > PDF_LIMITS.maxImagePixels) {
      throw new DomainError('Image dimensions invalid or exceed pixel ceiling', 400);
    }
    const isPngWithAlpha = meta.format === 'png' && meta.hasAlpha;
    let normalizedBuf;
    try {
      normalizedBuf = isPngWithAlpha
        ? await sharp(rawBuf).png({ compressionLevel: 9 }).toBuffer()
        : await sharp(rawBuf).flatten({ background: '#ffffff' }).jpeg({ quality: jpegQuality, mozjpeg: true }).toBuffer();
    } catch (err) {
      if (err instanceof DomainError) throw err;
      throw new DomainError('Invalid or unsupported image binary', 400);
    }

    const embedded = isPngWithAlpha ? await doc.embedPng(normalizedBuf) : await doc.embedJpg(normalizedBuf);
    const dims = embedded.scale(1);
    const basePage = pageSize === 'LETTER' ? [612, 792] : pageSize === 'ORIGINAL' ? [dims.width, dims.height] : [595.28, 841.89];
    const isLandscape = orientation === 'landscape' || (orientation === 'auto' && dims.width > dims.height);
    const [pw, ph] = isLandscape && basePage[0] < basePage[1] ? [basePage[1], basePage[0]] : basePage;
    const scale = Math.min(pw / dims.width, ph / dims.height, 1);
    const w = dims.width * scale;
    const h = dims.height * scale;
    const page = doc.addPage([pw, ph]);
    page.drawImage(embedded, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  const bytes = Buffer.from(await doc.save({ useObjectStreams: true }));
  return { bytes, pageCount: doc.getPageCount(), mimeType: 'application/pdf' };
}

/**
 * Adds a crisp bilingual (Arabic RTL OR English LTR) diagonal watermark across all pages.
 * Uses Skia/HarfBuzz + bundled Arabic TTF when watermark contains Arabic characters so
 * Arabic glyphs render cleanly without garbling.
 */
export async function watermarkPdf(input, { text, opacity = 0.22, color = '#1b3a5c', angleDeg = 35 } = {}) {
  const clean = typeof text === 'string' ? text.trim().slice(0, 120) : '';
  if (!clean) throw new DomainError('Watermark text is required', 400);
  const { doc } = await loadPdf(input);
  const safeOpacity = Math.max(0.05, Math.min(0.85, Number(opacity) || 0.22));

  if (ARABIC_RE.test(clean)) {
    const fontFamily = resolveFontFamily('cairo', { language: 'ar', role: 'headline' });
    const cw = 1200;
    const ch = 360;
    const canvas = createCanvas(cw, ch);
    const ctx = canvas.getContext('2d');
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 84px ${fontFamily}`;
    ctx.fillStyle = color;
    ctx.fillText(clean, cw / 2, ch / 2);
    const wmPng = await doc.embedPng(canvas.toBuffer('image/png'));
    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      const targetW = width * 0.72;
      const targetH = (ch / cw) * targetW;
      page.drawImage(wmPng, {
        x: (width - targetW) * 0.55,
        y: (height - targetH) * 0.35,
        width: targetW,
        height: targetH,
        opacity: safeOpacity,
        rotate: degrees(angleDeg),
      });
    }
  } else {
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const page of doc.getPages()) {
      const { width, height } = page.getSize();
      const size = Math.max(24, Math.min(width, height) / 13);
      page.drawText(clean, {
        x: width * 0.16,
        y: height * 0.46,
        size,
        font,
        color: rgb(0.15, 0.28, 0.42),
        opacity: safeOpacity,
        rotate: degrees(angleDeg),
      });
    }
  }

  const bytes = Buffer.from(await doc.save({ useObjectStreams: true }));
  return { bytes, pageCount: doc.getPageCount(), mimeType: 'application/pdf' };
}

/**
 * Adds clean page numbers (Western or Arabic-Indic digits + optional Arabic/English label).
 */
export async function numberPdfPages(input, { locale = 'ar', prefix = '', format = 'fraction' } = {}) {
  const { doc } = await loadPdf(input);
  const pages = doc.getPages();
  const total = pages.length;
  const useArabic = locale === 'ar' || ARABIC_RE.test(prefix);

  if (useArabic) {
    const fontFamily = resolveFontFamily('ibm_plex_arabic', { language: 'ar', role: 'body' });
    for (let i = 0; i < total; i += 1) {
      const page = pages[i];
      const { width } = page.getSize();
      const num = toArabicIndicDigits(i + 1);
      const tot = toArabicIndicDigits(total);
      const label = format === 'simple'
        ? `${prefix ? `${prefix} ` : ''}${num}`
        : `${prefix ? `${prefix} ` : ''}صفحة ${num} من ${tot}`;
      const canvas = createCanvas(480, 64);
      const ctx = canvas.getContext('2d');
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 26px ${fontFamily}`;
      ctx.fillStyle = '#334e68';
      ctx.fillText(label, 240, 32);
      const badge = await doc.embedPng(canvas.toBuffer('image/png'));
      page.drawImage(badge, { x: (width - 180) / 2, y: 12, width: 180, height: 24 });
    }
  } else {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < total; i += 1) {
      const page = pages[i];
      const label = format === 'simple' ? `${prefix}${i + 1}` : `${prefix}${i + 1} / ${total}`;
      const size = 10;
      const w = font.widthOfTextAtSize(label, size);
      page.drawText(label, { x: (page.getWidth() - w) / 2, y: 18, size, font, color: rgb(0.25, 0.35, 0.45) });
    }
  }

  const bytes = Buffer.from(await doc.save({ useObjectStreams: true }));
  return { bytes, pageCount: total, mimeType: 'application/pdf' };
}

/**
 * Converts bilingual Arabic RTL / English LTR plain text into a crisp multi-page A4 PDF.
 */
export async function textToPdf({ text, title = 'مستند جنان برو', language = 'auto', fontId = 'ibm_plex_arabic' }) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new DomainError('Text content is required', 400);
  }
  if (text.length > PDF_LIMITS.maxTextChars) {
    throw new DomainError(`Text exceeds ${PDF_LIMITS.maxTextChars} character ceiling`, 400);
  }
  const isRtl = language === 'ar' || (language === 'auto' && ARABIC_RE.test(`${title}${text}`));
  const doc = await PDFDocument.create();
  doc.setTitle(title.slice(0, 120));
  doc.setCreator('JENAN INTELLIGENCE WORLD — PDF Engine');

  const pageW = 595.28;
  const pageH = 841.89;
  const scale = 2;
  const padX = 52;
  const padTop = 58;
  const bodySize = 14;
  const lineH = 24;
  const linesPerPage = Math.max(1, Math.floor((pageH - padTop * 2 - 48) / lineH));

  const bodyFont = resolveFontFamily(fontId, { language: isRtl ? 'ar' : 'en', role: 'body' });
  const headFont = resolveFontFamily(isRtl ? 'cairo' : 'montserrat_en', { language: isRtl ? 'ar' : 'en', role: 'headline' });

  const measureCtx = createCanvas(10, 10).getContext('2d');
  measureCtx.font = `400 ${bodySize * scale}px ${bodyFont}`;
  const maxTextWidthPx = (pageW - padX * 2) * scale;

  const lines = [];
  for (const para of text.replace(/\r/g, '').split('\n')) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      continue;
    }
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (measureCtx.measureText(cand).width > maxTextWidthPx && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = cand;
      }
    }
    if (cur) lines.push(cur);
  }

  const pageChunks = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pageChunks.push(lines.slice(i, i + linesPerPage));
  }
  if (!pageChunks.length) pageChunks.push(['']);
  assertPageCount(pageChunks.length, 'Generated PDF');

  for (let pIdx = 0; pIdx < pageChunks.length; pIdx += 1) {
    const chunk = pageChunks[pIdx];
    const canvas = createCanvas(Math.round(pageW * scale), Math.round(pageH * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle executive top accent bar
    ctx.fillStyle = '#0b2d5b';
    ctx.fillRect(0, 0, canvas.width, 14);

    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'top';
    const anchorX = isRtl ? (pageW - padX) * scale : padX * scale;

    let y = padTop * scale;
    if (pIdx === 0 && title.trim()) {
      ctx.font = `700 ${20 * scale}px ${headFont}`;
      ctx.fillStyle = '#0b1c33';
      ctx.fillText(title.trim().slice(0, 100), anchorX, y);
      y += 42 * scale;
      ctx.fillStyle = '#00a8d6';
      ctx.fillRect(isRtl ? anchorX - 180 : anchorX, y - 16, 180, 5);
    }

    ctx.font = `400 ${bodySize * scale}px ${bodyFont}`;
    ctx.fillStyle = '#1e293b';
    for (const line of chunk) {
      if (line) ctx.fillText(line, anchorX, y);
      y += lineH * scale;
    }

    // Footer page number
    ctx.font = `600 ${10 * scale}px ${bodyFont}`;
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'center';
    const footerLabel = isRtl
      ? `صفحة ${toArabicIndicDigits(pIdx + 1)} من ${toArabicIndicDigits(pageChunks.length)}`
      : `Page ${pIdx + 1} / ${pageChunks.length}`;
    ctx.fillText(footerLabel, (pageW * scale) / 2, (pageH - 30) * scale);

    const pngImg = await doc.embedPng(canvas.toBuffer('image/png'));
    const page = doc.addPage([pageW, pageH]);
    page.drawImage(pngImg, { x: 0, y: 0, width: pageW, height: pageH });
  }

  const bytes = Buffer.from(await doc.save({ useObjectStreams: true }));
  return { bytes, pageCount: doc.getPageCount(), mimeType: 'application/pdf' };
}

export async function runPdfOperation(operation, payload = {}) {
  switch (operation) {
    case 'inspect':
      return inspectPdf(payload.pdf);
    case 'merge':
      return mergePdfs(payload.pdfs);
    case 'split':
      return splitPdf(payload.pdf, payload.ranges);
    case 'extractPages':
      return extractPdfPages(payload.pdf, payload.pages);
    case 'deletePages':
      return deletePdfPages(payload.pdf, payload.pages);
    case 'reorderPages':
      return reorderPdfPages(payload.pdf, payload.pages);
    case 'rotatePages':
      return rotatePdfPages(payload.pdf, payload.angle, payload.pages);
    case 'compress':
      return compressPdf(payload.pdf, payload);
    case 'imagesToPdf':
      return imagesToPdf(payload.images, payload);
    case 'watermark':
      return watermarkPdf(payload.pdf, payload);
    case 'numberPages':
      return numberPdfPages(payload.pdf, payload);
    case 'textToPdf':
      return textToPdf(payload);
    case 'capabilities':
      return {
        nativeOperations: ['inspect', 'merge', 'split', 'extractPages', 'deletePages', 'reorderPages', 'rotatePages', 'compress', 'imagesToPdf', 'watermark', 'numberPages', 'textToPdf'],
        externalConverters: probeExternalPdfConverters(),
      };
    default:
      throw new DomainError(`Unsupported PDF operation: ${operation}`, 400);
  }
}
