/**
 * JENAN INTELLIGENCE WORLD — Strict Zip-Bomb & Path-Traversal Guard.
 *
 * Inspects any ZIP-container binary (ZIP, DOCX, XLSX, PPTX) BEFORE extraction
 * or parsing, enforcing hard ceilings on entry count, total uncompressed size,
 * per-entry size, compression ratio, and safe relative paths.
 */
import JSZip from 'jszip';
import { DomainError } from '../core.mjs';

export const DEFAULT_ZIP_LIMITS = Object.freeze({
  maxArchiveBytes: 50 * 1024 * 1024,
  maxEntries: 500,
  maxEntryBytes: 25 * 1024 * 1024,
  maxTotalUncompressedBytes: 120 * 1024 * 1024,
  maxCompressionRatio: 120,
});

export class ArchiveLimitError extends DomainError {
  constructor(message, status = 400) {
    super(message, status);
    this.name = 'ArchiveLimitError';
  }
}

export function assertSafeRelativePath(entryName) {
  if (typeof entryName !== 'string' || !entryName || entryName.length > 512) {
    throw new ArchiveLimitError('Invalid archive entry path');
  }
  if (entryName.includes('\0') || entryName.includes('\\') || entryName.startsWith('/')) {
    throw new ArchiveLimitError(`Unsafe archive entry path: ${entryName}`);
  }
  const segments = entryName.split('/');
  if (segments.some((seg) => seg === '..' || /^[a-zA-Z]:$/.test(seg))) {
    throw new ArchiveLimitError(`Path traversal rejected in archive entry: ${entryName}`);
  }
  return entryName;
}

/**
 * Loads and validates a ZIP buffer against Zip-Bomb and Path-Traversal attacks.
 * Returns `{ zip, entryCount, compressedBytes, uncompressedBytes, entries }`.
 */
export async function assertSafeZipArchive(input, customLimits = {}) {
  const limits = { ...DEFAULT_ZIP_LIMITS, ...customLimits };
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new ArchiveLimitError('Input is not a valid ZIP archive');
  }
  if (buf.length > limits.maxArchiveBytes) {
    throw new ArchiveLimitError(`Archive exceeds ${Math.round(limits.maxArchiveBytes / (1024 * 1024))} MB limit`, 413);
  }

  let zip;
  try {
    zip = await JSZip.loadAsync(buf, { checkCRC32: true });
  } catch {
    throw new ArchiveLimitError('Corrupted or unreadable ZIP archive');
  }

  const names = Object.keys(zip.files);
  if (names.length > limits.maxEntries) {
    throw new ArchiveLimitError(`Archive contains more than ${limits.maxEntries} entries`);
  }

  let totalUncompressed = 0;
  const entries = [];

  for (const name of names) {
    assertSafeRelativePath(name);
    const file = zip.files[name];
    if (file.dir) continue;
    const rawData = file._data;
    const declaredSize = typeof rawData?.uncompressedSize === 'number' && rawData.uncompressedSize >= 0
      ? rawData.uncompressedSize
      : null;
    const compressedSize = typeof rawData?.compressedSize === 'number' && rawData.compressedSize > 0
      ? rawData.compressedSize
      : null;

    if (declaredSize !== null) {
      if (declaredSize > limits.maxEntryBytes) {
        throw new ArchiveLimitError(`Archive entry exceeds size limit: ${name}`);
      }
      if (compressedSize !== null && declaredSize / compressedSize > limits.maxCompressionRatio && declaredSize > 1024 * 1024) {
        throw new ArchiveLimitError(`Suspicious compression ratio rejected: ${name}`);
      }
      totalUncompressed += declaredSize;
      if (totalUncompressed > limits.maxTotalUncompressedBytes) {
        throw new ArchiveLimitError('Archive total uncompressed size exceeds security ceiling');
      }
      entries.push({ name, uncompressedBytes: declaredSize, compressedBytes: compressedSize ?? 0 });
    } else {
      const content = await file.async('nodebuffer');
      if (content.length > limits.maxEntryBytes) {
        throw new ArchiveLimitError(`Archive entry exceeds size limit: ${name}`);
      }
      totalUncompressed += content.length;
      if (totalUncompressed > limits.maxTotalUncompressedBytes) {
        throw new ArchiveLimitError('Archive total uncompressed size exceeds security ceiling');
      }
      entries.push({ name, uncompressedBytes: content.length, compressedBytes: compressedSize ?? 0 });
    }
  }

  return {
    zip,
    entryCount: entries.length,
    compressedBytes: buf.length,
    uncompressedBytes: totalUncompressed,
    entries,
  };
}
