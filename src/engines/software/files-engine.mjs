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
import JSZip from 'jszip';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { DomainError } from '../../core.mjs';
import { assertSafeRelativePath, assertSafeZipArchive } from '../zip-guard.mjs';

const ALLOWED_IMAGE_FORMATS = new Set(['png', 'jpeg', 'webp', 'avif', 'tiff']);
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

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
  const srcMeta = await sharp(srcBuf).metadata();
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

  const outBuf = await pipeline.toBuffer();
  const outMeta = await sharp(outBuf).metadata();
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
    default:
      throw new DomainError(`Unsupported Files operation: ${operation}`, 400);
  }
}
