/**
 * JENAN INTELLIGENCE WORLD — Central Software World File, Compression, Image & QR Utilities Engine.
 *
 * - zipCreate / zipInspect / zipExtract (guarded against Zip-Bomb & Path-Traversal)
 * - imageConvert (PNG / JPEG / WebP / AVIF / TIFF, resize, quality, EXIF/metadata scrub)
 * - imageBatch (batch convert/resize up to 20 images)
 * - qrGenerate (PNG + SVG vector QR code with custom colors)
 * - textDiff (deterministic line diff)
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import JSZip from 'jszip';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { DomainError } from '../../core.mjs';
import { assertSafeRelativePath, assertSafeZipArchive } from '../zip-guard.mjs';

const ALLOWED_IMAGE_FORMATS = new Set(['png', 'jpeg', 'webp', 'avif', 'tiff']);
const RLO_SPOOF_RE = /[\u202A-\u202E\u2066-\u2069]/g;
const EXECUTABLE_EXTS = new Set(['.exe', '.bat', '.cmd', '.ps1', '.vbs', '.msi', '.scr', '.com', '.apk', '.sh']);
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const sha512 = (buf) => createHash('sha512').update(buf).digest('hex');

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) return Buffer.from(input);
  if (typeof input === 'string') return Buffer.from(input, 'base64');
  throw new DomainError('Invalid binary input', 400);
}

export async function createZipArchive(files, { compressionLevel = 6 } = {}) {
  if (!Array.isArray(files) || !files.length || files.length > 200) {
    throw new DomainError('createZipArchive requires 1 to 200 files', 400);
  }
  const lvl = Math.max(1, Math.min(9, Number(compressionLevel) || 6));
  const zip = new JSZip();
  const manifest = [];
  let totalRawBytes = 0;

  for (const item of files) {
    const name = assertSafeRelativePath(item?.name);
    const buf =
      item?.bytes !== undefined
        ? toBuffer(item.bytes)
        : item?.base64 !== undefined
          ? toBuffer(item.base64)
          : Buffer.isBuffer(item?.content)
            ? item.content
            : Buffer.from(String(item?.text ?? item?.content ?? ''), 'utf8');
    totalRawBytes += buf.length;
    if (totalRawBytes > 100 * 1024 * 1024) {
      throw new DomainError('Total archive payload exceeds 100 MB ceiling', 413);
    }
    zip.file(name, buf);
    manifest.push({ name, bytes: buf.length, sha256: sha256(buf) });
  }

  const bytes = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: lvl },
  });
  return {
    bytes,
    fileCount: manifest.length,
    originalBytes: totalRawBytes,
    compressedBytes: bytes.length,
    savedPercent: totalRawBytes > 0 ? Number((((totalRawBytes - bytes.length) / totalRawBytes) * 100).toFixed(2)) : 0,
    manifest,
    mimeType: 'application/zip',
  };
}

export async function inspectZipArchive(input) {
  const safe = await assertSafeZipArchive(toBuffer(input));
  return {
    entryCount: safe.entryCount,
    compressedBytes: safe.compressedBytes,
    uncompressedBytes: safe.uncompressedBytes,
    entries: safe.entries,
  };
}

export async function extractZipArchive(input) {
  const safe = await assertSafeZipArchive(toBuffer(input));
  const extracted = [];
  for (const entry of safe.entries) {
    const buf = await safe.zip.files[entry.name].async('nodebuffer');
    extracted.push({ name: entry.name, bytes: buf, sizeBytes: buf.length, sha256: sha256(buf) });
  }
  return { entryCount: extracted.length, files: extracted };
}

/**
 * Converts, resizes, and compresses an image while stripping EXIF/GPS metadata by default.
 */
export async function convertImage({
  image,
  targetFormat = 'webp',
  quality = 82,
  width = null,
  height = null,
  fit = 'inside',
  stripMetadata = true,
}) {
  const fmt = String(targetFormat || 'webp').toLowerCase() === 'jpg' ? 'jpeg' : String(targetFormat || 'webp').toLowerCase();
  if (!ALLOWED_IMAGE_FORMATS.has(fmt)) {
    throw new DomainError(`Unsupported image target format: ${targetFormat}`, 400);
  }
  const srcBuf = toBuffer(image);
  let srcMeta;
  try {
    srcMeta = await sharp(srcBuf).metadata();
  } catch {
    throw new DomainError('Invalid or unsupported image binary', 400);
  }
  if (!srcMeta.width || !srcMeta.height || srcMeta.width * srcMeta.height > 50_000_000) {
    throw new DomainError('Invalid or oversized image input', 400);
  }
  const q = Math.max(10, Math.min(100, Number(quality) || 82));

  let pipeline = sharp(srcBuf).rotate();
  if (width || height) {
    const w = width ? Math.max(1, Math.min(8192, Math.round(Number(width)))) : null;
    const h = height ? Math.max(1, Math.min(8192, Math.round(Number(height)))) : null;
    pipeline = pipeline.resize(w, h, { fit: ['cover', 'contain', 'fill', 'inside', 'outside'].includes(fit) ? fit : 'inside', withoutEnlargement: true });
  }
  if (!stripMetadata) {
    pipeline = pipeline.keepMetadata();
  }

  if (fmt === 'jpeg') pipeline = pipeline.flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true });
  else if (fmt === 'png') pipeline = pipeline.png({ compressionLevel: 9, quality: q });
  else if (fmt === 'webp') pipeline = pipeline.webp({ quality: q });
  else if (fmt === 'avif') pipeline = pipeline.avif({ quality: Math.min(q, 85) });
  else if (fmt === 'tiff') pipeline = pipeline.tiff({ quality: q });

  let outBuf;
  let outMeta;
  try {
    outBuf = await pipeline.toBuffer();
    outMeta = await sharp(outBuf).metadata();
  } catch (err) {
    if (err instanceof DomainError) throw err;
    throw new DomainError('Invalid or unsupported image binary', 400);
  }
  const savedBytes = Math.max(0, srcBuf.length - outBuf.length);
  return {
    bytes: outBuf,
    format: fmt,
    mimeType: `image/${fmt}`,
    width: outMeta.width ?? srcMeta.width,
    height: outMeta.height ?? srcMeta.height,
    originalBytes: srcBuf.length,
    outputBytes: outBuf.length,
    savedBytes,
    savedPercent: srcBuf.length > 0 ? Number(((savedBytes / srcBuf.length) * 100).toFixed(2)) : 0,
    metadataStripped: Boolean(stripMetadata),
  };
}

export async function generateQrAsset({
  data,
  sizePx = 512,
  darkColor = '#0b1c33',
  lightColor = '#ffffff',
  errorCorrectionLevel = 'H',
}) {
  if (typeof data !== 'string' || !data.trim() || data.length > 2000) {
    throw new DomainError('QR data (1-2000 chars) is required', 400);
  }
  const size = Math.max(128, Math.min(2048, Math.round(Number(sizePx) || 512)));
  const ecl = ['L', 'M', 'Q', 'H'].includes(errorCorrectionLevel) ? errorCorrectionLevel : 'H';
  const [pngBuffer, svgString] = await Promise.all([
    QRCode.toBuffer(data.trim(), {
      type: 'png',
      width: size,
      margin: 2,
      errorCorrectionLevel: ecl,
      color: { dark: darkColor, light: lightColor },
    }),
    QRCode.toString(data.trim(), {
      type: 'svg',
      width: size,
      margin: 2,
      errorCorrectionLevel: ecl,
      color: { dark: darkColor, light: lightColor },
    }),
  ]);
  return {
    pngBuffer,
    svg: svgString,
    svgBytes: Buffer.byteLength(svgString, 'utf8'),
    pngBytes: pngBuffer.length,
    sizePx: size,
  };
}

export function diffText(leftText, rightText) {
  const a = String(leftText ?? '').replace(/\r/g, '').split('\n');
  const b = String(rightText ?? '').replace(/\r/g, '').split('\n');
  const max = Math.max(a.length, b.length);
  const changes = [];
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  for (let i = 0; i < max; i += 1) {
    const la = a[i];
    const lb = b[i];
    if (la === lb) {
      unchanged += 1;
      changes.push({ line: i + 1, type: 'unchanged', text: la ?? '' });
    } else {
      if (la !== undefined) {
        removed += 1;
        changes.push({ line: i + 1, type: 'removed', text: la });
      }
      if (lb !== undefined) {
        added += 1;
        changes.push({ line: i + 1, type: 'added', text: lb });
      }
    }
  }
  return { added, removed, unchanged, identical: added === 0 && removed === 0, changes };
}

/**
 * Inspects file cryptographic integrity (SHA-256 / SHA-512) and binary Magic-Bytes
 * to detect disguised executables (MZ/ELF/script), double extensions, and Unicode RLO spoofing.
 */
export function inspectFileIntegrity({ declaredName, dataBase64, headBase64, bytes }) {
  if (typeof declaredName !== 'string' || !declaredName.trim()) {
    throw new DomainError('declaredName is required for fileIntegrity', 400);
  }
  const hasFullPayload = bytes !== undefined || (typeof dataBase64 === 'string' && dataBase64.length > 0);
  const fullBuf = hasFullPayload ? toBuffer(bytes ?? dataBase64) : null;
  const headBuf = fullBuf ? fullBuf.subarray(0, 16) : (typeof headBase64 === 'string' && headBase64.length > 0 ? toBuffer(headBase64) : Buffer.alloc(0));

  const cleanName = declaredName.replace(RLO_SPOOF_RE, '');
  const hasRlo = cleanName !== declaredName;
  const declaredExtension = path.extname(cleanName).toLowerCase();

  let detectedRealType = 'unknown';
  if (headBuf.length >= 2 && headBuf[0] === 0x4d && headBuf[1] === 0x5a) {
    detectedRealType = 'windows-executable';
  } else if (headBuf.length >= 4 && headBuf[0] === 0x7f && headBuf[1] === 0x45 && headBuf[2] === 0x4c && headBuf[3] === 0x46) {
    detectedRealType = 'elf-binary';
  } else if (headBuf.length >= 4 && headBuf[0] === 0x25 && headBuf[1] === 0x50 && headBuf[2] === 0x44 && headBuf[3] === 0x46) {
    detectedRealType = 'pdf';
  } else if (headBuf.length >= 4 && headBuf[0] === 0x89 && headBuf[1] === 0x50 && headBuf[2] === 0x4e && headBuf[3] === 0x47) {
    detectedRealType = 'png';
  } else if (headBuf.length >= 3 && headBuf[0] === 0xff && headBuf[1] === 0xd8 && headBuf[2] === 0xff) {
    detectedRealType = 'jpeg';
  } else if (headBuf.length >= 12 && headBuf.subarray(0, 4).toString('ascii') === 'RIFF' && headBuf.subarray(8, 12).toString('ascii') === 'WEBP') {
    detectedRealType = 'webp';
  } else if (headBuf.length >= 2 && headBuf[0] === 0x50 && headBuf[1] === 0x4b) {
    detectedRealType = 'zip';
  } else if (headBuf.length >= 2 && headBuf[0] === 0x23 && headBuf[1] === 0x21) {
    detectedRealType = 'script';
  }

  const isBinaryExecutable =
    detectedRealType === 'windows-executable' || detectedRealType === 'elf-binary' || detectedRealType === 'script';
  const claimsDocumentOrImage = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.docx', '.xlsx', '.txt'].includes(declaredExtension);
  const doubleExtDanger = /\.(pdf|jpg|png|docx|xlsx)\.(exe|bat|cmd|scr|vbs|ps1)$/i.test(cleanName);
  const isSpoofedOrDangerous =
    hasRlo || doubleExtDanger || (isBinaryExecutable && claimsDocumentOrImage) || EXECUTABLE_EXTS.has(declaredExtension);

  const verdictAr = hasRlo
    ? 'خطر شديد: اسم الملف يحتوي على رمز عكس اتجاه مخفي (RLO) لإخفاء امتداده التنفيذي الحقيقي!'
    : isBinaryExecutable && claimsDocumentOrImage
      ? `خطر انتحال صيغة: الملف يدّعي أنه (${declaredExtension}) لكن محتواه الحقيقي ملف تنفيذي (${detectedRealType})!`
      : doubleExtDanger
        ? 'خطر امتداد مزدوج خادع — يُنصح بعدم فتح الملف.'
        : isSpoofedOrDangerous
          ? 'ملف تنفيذي — تأكد من موثوقية المصدر قبل التشغيل.'
          : 'صيغة الملف متطابقة مع محتواه الثنائي دون مؤشرات انتحال.';

  const verdictEn = isSpoofedOrDangerous
    ? `Suspicious or executable file detected (real=${detectedRealType}, ext=${declaredExtension}, rlo=${hasRlo}).`
    : `File signature matches safely (real=${detectedRealType}).`;

  return {
    declaredName,
    declaredExtension,
    detectedRealType,
    hasRightToLeftOverrideAttack: hasRlo,
    isSpoofedOrDangerous,
    verdictAr,
    verdictEn,
    byteSize: fullBuf ? fullBuf.length : null,
    sha256: fullBuf ? sha256(fullBuf) : null,
    sha512: fullBuf ? sha512(fullBuf) : null,
  };
}

export function compareFiles({ leftBase64, rightBase64, leftBytes, rightBytes, leftName = 'left', rightName = 'right' }) {
  const leftBuf = toBuffer(leftBytes ?? leftBase64);
  const rightBuf = toBuffer(rightBytes ?? rightBase64);
  const leftSha256 = sha256(leftBuf);
  const rightSha256 = sha256(rightBuf);
  const leftSha512 = sha512(leftBuf);
  const rightSha512 = sha512(rightBuf);
  return {
    leftName,
    rightName,
    leftBytes: leftBuf.length,
    rightBytes: rightBuf.length,
    leftSha256,
    rightSha256,
    leftSha512,
    rightSha512,
    identical: leftSha256 === rightSha256 && leftSha512 === rightSha512,
  };
}

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function parseCsvRows(csvText) {
  const text = String(csvText ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

export function formatData({
  mode = 'jsonPretty',
  text = '',
  spaces = 2,
  utf8Bom = true,
  trim = true,
  removeEmpty = true,
  deduplicate = true,
  sortOrder = 'none',
}) {
  const raw = String(text ?? '');
  if (mode === 'jsonPretty') {
    try {
      const parsed = JSON.parse(raw);
      return { mode, output: JSON.stringify(parsed, null, Math.max(0, Math.min(8, Number(spaces) || 2))) };
    } catch (err) {
      throw new DomainError(`Invalid JSON: ${err.message}`, 400);
    }
  }
  if (mode === 'jsonMinify') {
    try {
      return { mode, output: JSON.stringify(JSON.parse(raw)) };
    } catch (err) {
      throw new DomainError(`Invalid JSON: ${err.message}`, 400);
    }
  }
  if (mode === 'jsonToCsv') {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new DomainError(`Invalid JSON: ${err.message}`, 400);
    }
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    if (!rows.length) throw new DomainError('JSON array is empty', 400);
    const headersSet = new Set();
    for (const r of rows) {
      if (r && typeof r === 'object' && !Array.isArray(r)) {
        for (const k of Object.keys(r)) headersSet.add(k);
      }
    }
    const headers = Array.from(headersSet);
    if (!headers.length) throw new DomainError('Provide a JSON array of objects to convert to CSV', 400);
    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const r of rows) {
      const obj = r && typeof r === 'object' ? r : {};
      lines.push(headers.map((h) => escapeCsvCell(obj[h])).join(','));
    }
    const body = lines.join('\r\n');
    return { mode, rowCount: rows.length, headers, output: utf8Bom !== false ? `\uFEFF${body}` : body };
  }
  if (mode === 'csvToJson') {
    const rows = parseCsvRows(raw);
    if (rows.length < 2) throw new DomainError('CSV must include a header row and at least one data row', 400);
    const headers = rows[0].map((h, i) => h.trim() || `column_${i + 1}`);
    const objects = rows.slice(1).map((r) => {
      const obj = {};
      for (let i = 0; i < headers.length; i += 1) obj[headers[i]] = r[i] ?? '';
      return obj;
    });
    return { mode, rowCount: objects.length, output: JSON.stringify(objects, null, 2) };
  }
  if (mode === 'cleanLines') {
    const lines = raw.split(/\r?\n/);
    const seen = new Set();
    const kept = [];
    let duplicatesRemoved = 0;
    for (const original of lines) {
      const line = trim !== false ? original.trim() : original;
      if (removeEmpty !== false && !line) continue;
      if (deduplicate !== false) {
        if (seen.has(line)) {
          duplicatesRemoved += 1;
          continue;
        }
        seen.add(line);
      }
      kept.push(line);
    }
    if (sortOrder === 'asc') kept.sort((a, b) => a.localeCompare(b));
    else if (sortOrder === 'desc') kept.sort((a, b) => b.localeCompare(a));
    return { mode, output: kept.join('\n'), inputLines: lines.length, outputLines: kept.length, duplicatesRemoved };
  }
  throw new DomainError(`Unsupported dataFormat mode: ${mode}`, 400);
}

export async function runFilesOperation(operation, payload = {}) {
  switch (operation) {
    case 'zipCreate':
      return createZipArchive(payload.files, payload);
    case 'zipInspect':
      return inspectZipArchive(payload.zip);
    case 'zipExtract':
      return extractZipArchive(payload.zip);
    case 'imageConvert':
      return convertImage(payload);
    case 'imageBatch': {
      if (!Array.isArray(payload.images) || !payload.images.length || payload.images.length > 20) {
        throw new DomainError('imageBatch requires 1 to 20 images', 400);
      }
      const results = [];
      for (const item of payload.images) {
        results.push(await convertImage({ ...payload, ...item }));
      }
      return { count: results.length, images: results };
    }
    case 'qrGenerate':
      return generateQrAsset(payload);
    case 'textDiff':
      return diffText(payload.left, payload.right);
    case 'fileIntegrity':
      return inspectFileIntegrity(payload);
    case 'fileCompare':
      return compareFiles(payload);
    case 'dataFormat':
      return formatData(payload);
    default:
      throw new DomainError(`Unsupported Files operation: ${operation}`, 400);
  }
}
