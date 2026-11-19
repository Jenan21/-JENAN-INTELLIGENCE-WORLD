/**
 * Fail-closed encryption configuration policy and record sealing helpers for
 * Intelligence World storage (knowledge drafts, document evidence, pilot payloads).
 * Ported from jenanbiz1-git/lib/security/analysis-encryption.ts.
 *
 * Environment variables (never stored in SQLite or committed to source control):
 *   JENAN_ENCRYPTION            `off` (default) or `on`
 *   JENAN_ENCRYPTION_KEYS       JSON object: key id -> base64 of a 256-bit key
 *   JENAN_ENCRYPTION_ACTIVE_KEY Active wrapping key id in the keyring
 *
 * Fail closed: when mode is `on` and no valid ring exists (or mode is invalid),
 * writes are `blocked` so sensitive data is never silently written in plaintext.
 */
import {
  EnvelopeError,
  claimsEnvelope,
  isEnvelope,
  openEnvelope,
  parseKeyRing,
  sealEnvelope,
} from './crypto-envelope.mjs';

export const FACTORY_ENCRYPTION_ENV = Object.freeze({
  mode: 'JENAN_ENCRYPTION',
  keys: 'JENAN_ENCRYPTION_KEYS',
  activeKey: 'JENAN_ENCRYPTION_ACTIVE_KEY',
});

export function readFactoryEncryptionConfig(env = process.env) {
  const rawMode = String(env?.[FACTORY_ENCRYPTION_ENV.mode] ?? '').trim().toLowerCase();
  const mode = rawMode === '' || rawMode === 'off' ? 'off' : rawMode === 'on' ? 'on' : 'invalid';
  const rawKeys = env?.[FACTORY_ENCRYPTION_ENV.keys];
  const rawActive = env?.[FACTORY_ENCRYPTION_ENV.activeKey];
  const configured = (rawKeys ?? '') !== '' || (rawActive ?? '') !== '';
  let ring = null;
  let problem = mode === 'invalid' ? 'MODE_INVALID' : null;
  if (configured) {
    try {
      ring = parseKeyRing(rawKeys, typeof rawActive === 'string' ? rawActive.trim() : undefined);
    } catch {
      problem ??= 'KEYRING_INVALID';
    }
  } else if (mode === 'on') {
    problem ??= 'KEYRING_MISSING';
  }
  const writes = mode === 'off' ? 'plaintext' : mode === 'on' && ring !== null ? 'encrypted' : 'blocked';
  return Object.freeze({ mode, ring, problem, writes });
}

/**
 * Contextual AAD binding a sealed record to its world, domain, row id, and field name.
 * Copying an envelope across worlds, tables, rows, or fields fails authentication.
 */
export function factoryRecordAad(world, domain, rowId, field) {
  for (const [label, val] of [['world', world], ['domain', domain], ['rowId', rowId], ['field', field]]) {
    if (typeof val !== 'string' || !val.trim() || val.includes('|') || val.length > 200) {
      throw new EnvelopeError('ENVELOPE_MALFORMED');
    }
  }
  return `factory|${world.trim()}|${domain.trim()}|${rowId.trim()}|${field.trim()}`;
}

export function sealRecordPayload(value, aad, config, clearMetadata = {}) {
  if (!config || config.writes === 'blocked') {
    throw new EnvelopeError(config?.problem === 'KEYRING_MISSING' ? 'KEY_UNAVAILABLE' : 'KEYRING_INVALID');
  }
  if (config.writes === 'plaintext') return value;
  const envelope = sealEnvelope(value, aad, config.ring);
  for (const key of Object.keys(clearMetadata)) {
    if (key in envelope) throw new EnvelopeError('VALUE_NOT_ENCRYPTABLE');
  }
  return { ...envelope, ...clearMetadata };
}

export function openRecordPayload(stored, aad, ring) {
  if (isEnvelope(stored)) {
    if (!ring) throw new EnvelopeError('KEY_UNAVAILABLE');
    return openEnvelope(stored, aad, ring);
  }
  if (claimsEnvelope(stored)) {
    throw new EnvelopeError('ENVELOPE_MALFORMED');
  }
  return stored;
}
