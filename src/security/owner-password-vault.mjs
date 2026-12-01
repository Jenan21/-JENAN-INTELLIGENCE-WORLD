/**
 * Irreversible Owner Password Vault for JENAN INTELLIGENCE WORLD.
 *
 * Security invariants:
 * - Zero plaintext storage: passwords are hashed immediately with memory-hard
 *   `scrypt` (`jenan-scrypt-v1`, N=32768, r=8, p=1, 32-byte salt, 64-byte key).
 * - Sensitive buffers are explicitly zeroed (`fill(0)`) in `finally` blocks.
 * - Optional AES-256-GCM envelope encryption at rest (`JENAN_ENCRYPTION=on`)
 *   using contextual AAD bound to `(intelligence, owner_password_vault, ownerId)`.
 *   Fails closed (503) if `JENAN_ENCRYPTION=on` with missing/invalid keyring.
 * - Persistent SQLite brute-force lockout (5 consecutive failures -> 15 min lock).
 * - Once rotated into `vault_db`, any bootstrap `env_hash` is permanently superseded.
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DomainError, recordAudit } from '../core.mjs';
import {
  factoryRecordAad,
  openRecordPayload,
  readFactoryEncryptionConfig,
  sealRecordPayload,
} from './encryption-policy.mjs';

export const OWNER_PASSWORD_ALGORITHM = 'jenan-scrypt-v1';
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const SALT_BYTES = 32;
const MAX_PASSWORD_LENGTH = 256;
const MIN_PASSWORD_LENGTH = 10;
const PLACEHOLDER_RE = /replace-with|changeme|example|password123/i;
const DEFAULT_MAX_FAILED_ATTEMPTS = 5;
const DEFAULT_LOCKOUT_MS = 15 * 60 * 1000;
const OWNER_ID_RE = /^[A-Za-z0-9._:@-]{1,128}$/;

function nowIso(nowMs) {
  return new Date(nowMs).toISOString();
}

function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore rollback errors */ }
    throw err;
  }
}

export function validateOwnerPasswordStrength(password) {
  if (typeof password !== 'string') return false;
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) return false;
  if (!/[A-Z]/.test(password)) return false;
  if (!/[a-z]/.test(password)) return false;
  if (!/[0-9]/.test(password)) return false;
  if (!/[^A-Za-z0-9\s]/.test(password)) return false;
  if (PLACEHOLDER_RE.test(password)) return false;
  return true;
}

export function hashOwnerPassword(password) {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    throw new DomainError('Invalid password input', 400);
  }
  const salt = randomBytes(SALT_BYTES);
  const passwordBuffer = Buffer.from(password, 'utf8');
  let derived = null;
  try {
    derived = scryptSync(passwordBuffer, salt, SCRYPT_KEYLEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM,
    });
    return `${OWNER_PASSWORD_ALGORITHM}$N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
  } finally {
    passwordBuffer.fill(0);
    if (derived) derived.fill(0);
  }
}

export function parseOwnerPasswordHash(encoded) {
  if (typeof encoded !== 'string') return null;
  const parts = encoded.trim().split('$');
  let N;
  let r;
  let p;
  let saltB64;
  let hashB64;
  if (parts.length === 4 && parts[0] === OWNER_PASSWORD_ALGORITHM) {
    const match = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(parts[1]);
    if (!match) return null;
    N = Number(match[1]);
    r = Number(match[2]);
    p = Number(match[3]);
    saltB64 = parts[2];
    hashB64 = parts[3];
  } else if (parts.length === 6 && parts[0] === OWNER_PASSWORD_ALGORITHM) {
    N = Number(parts[1]);
    r = Number(parts[2]);
    p = Number(parts[3]);
    saltB64 = parts[4];
    hashB64 = parts[5];
  } else {
    return null;
  }
  if (!Number.isInteger(N) || N < 16384 || N > 131072 || (N & (N - 1)) !== 0) return null;
  if (!Number.isInteger(r) || r < 1 || r > 32) return null;
  if (!Number.isInteger(p) || p < 1 || p > 16) return null;
  const salt = Buffer.from(saltB64, 'base64');
  const hash = Buffer.from(hashB64, 'base64');
  if (salt.length < 16 || salt.length > 64 || hash.length !== SCRYPT_KEYLEN) return null;
  if (salt.toString('base64') !== saltB64 || hash.toString('base64') !== hashB64) return null;
  return { N, r, p, salt, hash };
}

export function verifyOwnerPasswordHash(encoded, candidate) {
  if (typeof candidate !== 'string' || candidate.length === 0 || candidate.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  const parsed = parseOwnerPasswordHash(encoded);
  if (!parsed) return false;
  const candidateBuffer = Buffer.from(candidate, 'utf8');
  let derived = null;
  try {
    derived = scryptSync(candidateBuffer, parsed.salt, parsed.hash.length, {
      N: parsed.N,
      r: parsed.r,
      p: parsed.p,
      maxmem: Math.max(SCRYPT_MAXMEM, 256 * parsed.N * parsed.r),
    });
    return derived.length === parsed.hash.length && timingSafeEqual(derived, parsed.hash);
  } catch {
    return false;
  } finally {
    candidateBuffer.fill(0);
    parsed.hash.fill(0);
    parsed.salt.fill(0);
    if (derived) derived.fill(0);
  }
}

export function ensureOwnerPasswordVaultSchema(securityDb) {
  securityDb.exec(`
    CREATE TABLE IF NOT EXISTS owner_password_vault (
      owner_id TEXT PRIMARY KEY,
      algorithm TEXT NOT NULL,
      stored_payload TEXT NOT NULL,
      encrypted_at_rest INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS owner_password_attempts (
      owner_id TEXT PRIMARY KEY,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);
}

function normalizeOwnerId(raw, fallback = 'owner') {
  const id = typeof raw === 'string' && raw.trim() ? raw.trim() : fallback;
  if (!OWNER_ID_RE.test(id)) throw new DomainError('Invalid owner identifier', 403);
  return id;
}

function safeEqualText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createOwnerPasswordVault(securityDb, {
  auditDb = null,
  configuredOwnerId = null,
  bootstrapEnvHash = null,
  encryptionEnv = process.env,
  maxFailedAttempts = DEFAULT_MAX_FAILED_ATTEMPTS,
  lockoutMs = DEFAULT_LOCKOUT_MS,
  clock = () => Date.now(),
} = {}) {
  ensureOwnerPasswordVaultSchema(securityDb);
  const pinnedOwnerId = typeof configuredOwnerId === 'string' && configuredOwnerId.trim()
    ? normalizeOwnerId(configuredOwnerId)
    : null;
  const validEnvHash = parseOwnerPasswordHash(bootstrapEnvHash) ? bootstrapEnvHash.trim() : null;

  function resolveEffectiveOwnerId(actor) {
    if (!actor || typeof actor !== 'object' || Array.isArray(actor)) {
      throw new DomainError('Unauthorized owner actor', 403);
    }
    const role = typeof actor.role === 'string' ? actor.role.trim().toUpperCase() : '';
    if (role !== 'SUPER_ADMIN') {
      throw new DomainError('Only SUPER_ADMIN is authorized for owner password vault', 403);
    }
    const actorId = normalizeOwnerId(actor.id, '');
    if (pinnedOwnerId && !safeEqualText(actorId, pinnedOwnerId)) {
      throw new DomainError('Owner actor does not match configured owner identity', 403);
    }
    return pinnedOwnerId ?? actorId;
  }

  function resolveStatusOwnerId() {
    if (pinnedOwnerId) return pinnedOwnerId;
    const row = securityDb.prepare(
      'SELECT owner_id FROM owner_password_vault ORDER BY updated_at DESC LIMIT 1',
    ).get();
    return row?.owner_id ?? 'owner';
  }

  function readAttemptState(ownerId, nowMs) {
    const row = securityDb.prepare(
      'SELECT failed_attempts, locked_until FROM owner_password_attempts WHERE owner_id=?',
    ).get(ownerId);
    if (!row) return { failedAttempts: 0, lockedUntil: 0, locked: false };
    if (row.locked_until > 0 && row.locked_until <= nowMs) {
      securityDb.prepare(
        'UPDATE owner_password_attempts SET failed_attempts=0, locked_until=0, updated_at=? WHERE owner_id=?',
      ).run(nowIso(nowMs), ownerId);
      return { failedAttempts: 0, lockedUntil: 0, locked: false };
    }
    return {
      failedAttempts: row.failed_attempts,
      lockedUntil: row.locked_until,
      locked: row.locked_until > nowMs,
    };
  }

  function recordFailure(ownerId, nowMs) {
    return transaction(securityDb, () => {
      const current = readAttemptState(ownerId, nowMs);
      const nextCount = current.failedAttempts + 1;
      const nextLockedUntil = nextCount >= maxFailedAttempts ? nowMs + lockoutMs : 0;
      securityDb.prepare(`
        INSERT INTO owner_password_attempts (owner_id, failed_attempts, locked_until, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(owner_id) DO UPDATE SET
          failed_attempts=excluded.failed_attempts,
          locked_until=excluded.locked_until,
          updated_at=excluded.updated_at
      `).run(ownerId, nextCount, nextLockedUntil, nowIso(nowMs));
      return {
        failedAttempts: nextCount,
        lockedUntil: nextLockedUntil,
        locked: nextLockedUntil > nowMs,
      };
    });
  }

  function clearAttempts(ownerId, nowMs) {
    securityDb.prepare(`
      INSERT INTO owner_password_attempts (owner_id, failed_attempts, locked_until, updated_at)
      VALUES (?, 0, 0, ?)
      ON CONFLICT(owner_id) DO UPDATE SET
        failed_attempts=0,
        locked_until=0,
        updated_at=excluded.updated_at
    `).run(ownerId, nowIso(nowMs));
  }

  function writeAudit(event, actorId, metadata) {
    if (!auditDb) return;
    try {
      recordAudit(auditDb, event, actorId, 'owner_password_vault', metadata);
    } catch {
      // Never fail closed auth responses solely on non-critical audit formatting
    }
  }

  function readStoredRecord(ownerId) {
    const row = securityDb.prepare(
      'SELECT owner_id, algorithm, stored_payload, encrypted_at_rest, version, updated_at FROM owner_password_vault WHERE owner_id=?',
    ).get(ownerId);
    if (!row) return null;
    let parsedPayload;
    try {
      parsedPayload = JSON.parse(row.stored_payload);
    } catch {
      throw new DomainError('Corrupted owner password vault entry', 500);
    }
    const enc = readFactoryEncryptionConfig(encryptionEnv);
    const aad = factoryRecordAad('intelligence', 'owner_password_vault', ownerId, 'hash_record');
    let opened;
    try {
      opened = openRecordPayload(parsedPayload, aad, enc.ring);
    } catch {
      throw new DomainError('Unable to decrypt owner password vault record', 503);
    }
    if (!opened || typeof opened.hash !== 'string' || !parseOwnerPasswordHash(opened.hash)) {
      throw new DomainError('Invalid owner password vault record', 500);
    }
    return {
      ownerId: row.owner_id,
      algorithm: row.algorithm,
      hash: opened.hash,
      encryptedAtRest: Boolean(row.encrypted_at_rest),
      version: row.version,
      updatedAt: row.updated_at,
    };
  }

  function getStatus(requestedOwnerId = null) {
    const ownerId = requestedOwnerId ? normalizeOwnerId(requestedOwnerId) : resolveStatusOwnerId();
    const nowMs = clock();
    const row = securityDb.prepare(
      'SELECT owner_id, algorithm, encrypted_at_rest, version, updated_at FROM owner_password_vault WHERE owner_id=?',
    ).get(ownerId);
    const attempts = readAttemptState(ownerId, nowMs);
    if (row) {
      return {
        ownerId: row.owner_id,
        configured: true,
        source: 'vault_db',
        algorithm: row.algorithm,
        irreversible: true,
        encryptedAtRest: Boolean(row.encrypted_at_rest),
        version: row.version,
        updatedAt: row.updated_at,
        locked: attempts.locked,
        failedAttempts: attempts.failedAttempts,
      };
    }
    if (validEnvHash) {
      return {
        ownerId,
        configured: true,
        source: 'env_hash',
        algorithm: OWNER_PASSWORD_ALGORITHM,
        irreversible: true,
        encryptedAtRest: false,
        version: 0,
        updatedAt: null,
        locked: attempts.locked,
        failedAttempts: attempts.failedAttempts,
      };
    }
    return {
      ownerId,
      configured: false,
      source: 'none',
      algorithm: null,
      irreversible: true,
      encryptedAtRest: false,
      version: 0,
      updatedAt: null,
      locked: attempts.locked,
      failedAttempts: attempts.failedAttempts,
    };
  }

  function verify({ actor, password }) {
    const ownerId = resolveEffectiveOwnerId(actor);
    const nowMs = clock();
    const attempts = readAttemptState(ownerId, nowMs);
    if (attempts.locked) {
      writeAudit('owner.password_verify_locked', ownerId, { failedAttempts: attempts.failedAttempts });
      return { status: 429, body: { verified: false, locked: true, error: 'Owner password vault temporarily locked' } };
    }
    if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
      const next = recordFailure(ownerId, nowMs);
      writeAudit('owner.password_verify_failed', ownerId, { failedAttempts: next.failedAttempts, locked: next.locked });
      return next.locked
        ? { status: 429, body: { verified: false, locked: true, error: 'Owner password vault temporarily locked' } }
        : { status: 401, body: { verified: false, error: 'Invalid owner password' } };
    }

    const stored = readStoredRecord(ownerId);
    const activeHash = stored ? stored.hash : validEnvHash;
    if (!activeHash) {
      return { status: 404, body: { verified: false, configured: false, error: 'Owner password vault not configured' } };
    }

    const matched = verifyOwnerPasswordHash(activeHash, password);
    if (!matched) {
      const next = recordFailure(ownerId, nowMs);
      writeAudit('owner.password_verify_failed', ownerId, { failedAttempts: next.failedAttempts, locked: next.locked });
      return next.locked
        ? { status: 429, body: { verified: false, locked: true, error: 'Owner password vault temporarily locked' } }
        : { status: 401, body: { verified: false, error: 'Invalid owner password' } };
    }

    clearAttempts(ownerId, nowMs);
    writeAudit('owner.password_verified', ownerId, { source: stored ? 'vault_db' : 'env_hash', version: stored?.version ?? 0 });
    return {
      status: 200,
      body: {
        verified: true,
        ownerId,
        algorithm: stored?.algorithm ?? OWNER_PASSWORD_ALGORITHM,
        version: stored?.version ?? 0,
      },
    };
  }

  function setPassword({ actor, currentPassword, password, requireCurrentPassword = true }) {
    const ownerId = resolveEffectiveOwnerId(actor);
    const nowMs = clock();
    const attempts = readAttemptState(ownerId, nowMs);
    if (attempts.locked) {
      writeAudit('owner.password_rotate_locked', ownerId, { failedAttempts: attempts.failedAttempts });
      return { status: 429, body: { ok: false, locked: true, error: 'Owner password vault temporarily locked' } };
    }

    const stored = readStoredRecord(ownerId);
    const activeHash = stored ? stored.hash : validEnvHash;
    const mustVerifyCurrent = requireCurrentPassword !== false || activeHash !== null;
    if (mustVerifyCurrent) {
      if (!activeHash || typeof currentPassword !== 'string' || !currentPassword.length) {
        const next = recordFailure(ownerId, nowMs);
        writeAudit('owner.password_rotate_failed', ownerId, { failedAttempts: next.failedAttempts, locked: next.locked });
        return next.locked
          ? { status: 429, body: { ok: false, locked: true, error: 'Owner password vault temporarily locked' } }
          : { status: 401, body: { ok: false, error: 'Invalid current password' } };
      }
      if (!verifyOwnerPasswordHash(activeHash, currentPassword)) {
        const next = recordFailure(ownerId, nowMs);
        writeAudit('owner.password_rotate_failed', ownerId, { failedAttempts: next.failedAttempts, locked: next.locked });
        return next.locked
          ? { status: 429, body: { ok: false, locked: true, error: 'Owner password vault temporarily locked' } }
          : { status: 401, body: { ok: false, error: 'Invalid current password' } };
      }
    }

    if (!validateOwnerPasswordStrength(password)) {
      return { status: 400, body: { ok: false, error: 'New password does not meet security policy' } };
    }
    if (typeof currentPassword === 'string' && currentPassword.length > 0 && safeEqualText(currentPassword, password)) {
      return { status: 400, body: { ok: false, error: 'New password must differ from current password' } };
    }
    if (activeHash && verifyOwnerPasswordHash(activeHash, password)) {
      return { status: 400, body: { ok: false, error: 'New password must differ from current password' } };
    }

    const enc = readFactoryEncryptionConfig(encryptionEnv);
    if (enc.writes === 'blocked') {
      throw new DomainError('Vault encryption configuration invalid or missing key ring', 503);
    }

    const newHash = hashOwnerPassword(password);
    const aad = factoryRecordAad('intelligence', 'owner_password_vault', ownerId, 'hash_record');
    const sealed = sealRecordPayload({ hash: newHash }, aad, enc);
    const encryptedAtRest = enc.writes === 'encrypted';
    const updatedAt = nowIso(nowMs);

    const version = transaction(securityDb, () => {
      const existing = securityDb.prepare(
        'SELECT version FROM owner_password_vault WHERE owner_id=?',
      ).get(ownerId);
      const nextVersion = existing ? existing.version + 1 : 1;
      securityDb.prepare(`
        INSERT INTO owner_password_vault (owner_id, algorithm, stored_payload, encrypted_at_rest, version, updated_at, updated_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(owner_id) DO UPDATE SET
          algorithm=excluded.algorithm,
          stored_payload=excluded.stored_payload,
          encrypted_at_rest=excluded.encrypted_at_rest,
          version=excluded.version,
          updated_at=excluded.updated_at,
          updated_by=excluded.updated_by
      `).run(
        ownerId,
        OWNER_PASSWORD_ALGORITHM,
        JSON.stringify(sealed),
        encryptedAtRest ? 1 : 0,
        nextVersion,
        updatedAt,
        ownerId,
      );
      securityDb.prepare(`
        INSERT INTO owner_password_attempts (owner_id, failed_attempts, locked_until, updated_at)
        VALUES (?, 0, 0, ?)
        ON CONFLICT(owner_id) DO UPDATE SET
          failed_attempts=0,
          locked_until=0,
          updated_at=excluded.updated_at
      `).run(ownerId, updatedAt);
      return nextVersion;
    });

    writeAudit('owner.password_rotated', ownerId, {
      algorithm: OWNER_PASSWORD_ALGORITHM,
      version,
      encryptedAtRest,
    });

    return {
      status: 200,
      body: {
        ok: true,
        ownerId,
        algorithm: OWNER_PASSWORD_ALGORITHM,
        version,
        irreversible: true,
        encryptedAtRest,
        updatedAt,
      },
    };
  }

  return Object.freeze({ getStatus, verify, setPassword });
}
