/**
 * Live SQLite field-level AES-256-GCM envelope encryption helper for
 * JENAN INTELLIGENCE WORLD.
 *
 * - When JENAN_ENCRYPTION is 'off' (or unset): passes plaintext through cleanly.
 * - When JENAN_ENCRYPTION is 'on' with a valid KeyRing: seals text/JSON values
 *   with AES-256-GCM + contextual AAD (`factory|<world>|<domain>|<rowId>|<field>`)
 *   prefixed by `JENAN_ENC_V1:` so ciphertext never appears in plaintext SQLite pages.
 * - Fail-closed: if JENAN_ENCRYPTION is 'on' without a valid KeyRing (or set to an
 *   invalid mode), writes throw EnvelopeError instead of silently writing plaintext.
 * - Reading a `JENAN_ENC_V1:` record without the matching KeyRing fails closed with
 *   EnvelopeError('KEY_UNAVAILABLE').
 */
import { EnvelopeError } from './crypto-envelope.mjs';
import {
  factoryRecordAad,
  openRecordPayload,
  readFactoryEncryptionConfig,
  sealRecordPayload,
} from './encryption-policy.mjs';

export const ENCRYPTED_FIELD_PREFIX = 'JENAN_ENC_V1:';

export function isEncryptedField(value) {
  return typeof value === 'string' && value.startsWith(ENCRYPTED_FIELD_PREFIX);
}

/**
 * Seals a string value for SQLite storage when JENAN_ENCRYPTION=on.
 * Returns null/undefined unchanged. Fails closed if encryption config is blocked.
 */
export function sealTextField(value, { world, domain, rowId, field, env = process.env }) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'string') throw new EnvelopeError('VALUE_NOT_ENCRYPTABLE');
  const config = readFactoryEncryptionConfig(env);
  if (config.writes === 'blocked') {
    throw new EnvelopeError(config.problem === 'KEYRING_MISSING' ? 'KEY_UNAVAILABLE' : 'KEYRING_INVALID');
  }
  if (config.writes === 'plaintext') return value;
  const aad = factoryRecordAad(world, domain, rowId, field);
  const sealed = sealRecordPayload(value, aad, config);
  return ENCRYPTED_FIELD_PREFIX + JSON.stringify(sealed);
}

/**
 * Opens a previously sealed string field. Plaintext values pass through unchanged.
 * Encrypted fields require a matching KeyRing and AAD (fails closed otherwise).
 */
export function openTextField(stored, { world, domain, rowId, field, env = process.env }) {
  if (stored === null || stored === undefined) return stored;
  if (typeof stored !== 'string') return stored;
  if (!isEncryptedField(stored)) return stored;
  const config = readFactoryEncryptionConfig(env);
  if (!config.ring) throw new EnvelopeError('KEY_UNAVAILABLE');
  let parsed;
  try {
    parsed = JSON.parse(stored.slice(ENCRYPTED_FIELD_PREFIX.length));
  } catch {
    throw new EnvelopeError('ENVELOPE_MALFORMED');
  }
  const aad = factoryRecordAad(world, domain, rowId, field);
  const opened = openRecordPayload(parsed, aad, config.ring);
  if (typeof opened !== 'string') throw new EnvelopeError('ENVELOPE_MALFORMED');
  return opened;
}

/**
 * Seals a JSON-serializable object/value (stored as a TEXT column in SQLite).
 */
export function sealJsonField(value, { world, domain, rowId, field, env = process.env }) {
  if (value === null || value === undefined) return null;
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  return sealTextField(serialized, { world, domain, rowId, field, env });
}

/**
 * Opens a sealed or plaintext JSON TEXT column and parses it safely.
 */
export function openJsonField(stored, { world, domain, rowId, field, env = process.env }) {
  if (stored === null || stored === undefined) return null;
  const text = openTextField(stored, { world, domain, rowId, field, env });
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
