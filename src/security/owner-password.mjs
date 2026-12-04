/**
 * JENAN INTELLIGENCE WORLD — Irreversible Owner Password Vault.
 *
 * Security invariants:
 * - Zero plaintext persistence: the moment an owner password is entered or
 *   rotated, it is hashed irreversibly with memory-hard scrypt (N=32768, r=8,
 *   p=1, 64-byte key, 32-byte CSPRNG salt). Input buffers are zero-wiped
 *   immediately in a finally block.
 * - Double encryption at rest: when JENAN_ENCRYPTION=on, the irreversible
 *   scrypt hash is ALSO sealed inside an AES-256-GCM envelope bound to the
 *   owner's identity via contextual AAD.
 * - Constant-time verification (`timingSafeEqual`) and atomic SQLite
 *   brute-force lockout (max 5 failed attempts -> 15-minute lockout).
 * - Zero leakage: neither plaintext passwords nor password hashes are ever
 *   returned in HTTP responses, error messages, or audit logs.
 */
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { readFactoryEncryptionConfig } from './encryption-policy.mjs';
import { isEncryptedField, openTextField, sealTextField } from './record-cipher.mjs';

export const OWNER_PASSWORD_ALGORITHM = 'jenan-scrypt-v1';
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const SALT_BYTES = 32;

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const PLACEHOLDER_RE = /replace-with|changeme|example|password123/i;

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const ownerDigest = (ownerId) => createHash('sha256').update(ownerId, 'utf8').digest('hex');

function transact(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const res = fn();
    db.exec('COMMIT');
    return res;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function normalizeOwnerId(ownerId) {
  const clean = typeof ownerId === 'string' && ownerId.trim() ? ownerId.trim() : 'owner';
  if (clean.length > 160 || clean.includes('|')) {
    throw new DomainError('Invalid owner identity', 400);
  }
  return clean;
}

/** Validates strong password complexity before hashing (never echoes the password). */
export function assertOwnerPasswordPolicy(password) {
  if (typeof password !== 'string') {
    throw new DomainError('Password is required', 400);
  }
  if (password.length < 10 || password.length > 256) {
    throw new DomainError('Password must be between 10 and 256 characters', 400);
  }
  if (!password.trim() || PLACEHOLDER_RE.test(password)) {
    throw new DomainError('Password does not satisfy security policy', 400);
  }
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9\s]/.test(password);
  if (!hasUpper || !hasLower || !hasDigit || !hasSymbol) {
    throw new DomainError('Password must include uppercase, lowercase, number, and symbol', 400);
  }
}

/**
 * Irreversibly hashes a password with RFC 7914 scrypt and wipes input memory.
 * Format: jenan-scrypt-v1$<N>$<r>$<p>$<salt_b64>$<derived_b64>
 */
export function hashOwnerPassword(plainPassword) {
  assertOwnerPasswordPolicy(plainPassword);
  const inputBuf = Buffer.from(plainPassword, 'utf8');
  const salt = randomBytes(SALT_BYTES);
  let derived = null;
  try {
    derived = scryptSync(inputBuf, salt, SCRYPT_KEYLEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM,
    });
    return `${OWNER_PASSWORD_ALGORITHM}$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
  } finally {
    inputBuf.fill(0);
    salt.fill(0);
    if (derived) derived.fill(0);
  }
}

function parseAnyOwnerScryptHash(storedHash) {
  if (typeof storedHash !== 'string') return null;
  const parts = storedHash.trim().split('$');
  let N;
  let r;
  let p;
  let saltB64;
  let keyB64;
  if (parts.length === 6 && parts[0] === OWNER_PASSWORD_ALGORITHM) {
    N = Number(parts[1]);
    r = Number(parts[2]);
    p = Number(parts[3]);
    saltB64 = parts[4];
    keyB64 = parts[5];
  } else if (parts.length === 4 && parts[0] === OWNER_PASSWORD_ALGORITHM) {
    const match = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(parts[1]);
    if (!match) return null;
    N = Number(match[1]);
    r = Number(match[2]);
    p = Number(match[3]);
    saltB64 = parts[2];
    keyB64 = parts[3];
  } else {
    return null;
  }
  if (!Number.isSafeInteger(N) || N < 16384 || N > 131072 || !Number.isSafeInteger(r) || r < 4 || r > 32 || !Number.isSafeInteger(p) || p < 1 || p > 8) {
    return null;
  }
  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(keyB64, 'base64');
  if (salt.length !== SALT_BYTES || expected.length !== SCRYPT_KEYLEN) {
    salt.fill(0);
    expected.fill(0);
    return null;
  }
  return { N, r, p, salt, expected };
}

/**
 * Constant-time verification of a candidate password against a stored
 * `jenan-scrypt-v1` hash (supports both canonical 4-part and legacy 6-part formats).
 * Wipes all sensitive buffers immediately.
 */
export function verifyOwnerPasswordHash(storedHash, candidatePassword) {
  if (typeof storedHash !== 'string' || typeof candidatePassword !== 'string' || !candidatePassword.length || candidatePassword.length > 256) {
    return false;
  }
  const parsed = parseAnyOwnerScryptHash(storedHash);
  if (!parsed) return false;
  const { N, r, p, salt, expected } = parsed;
  const candidateBuf = Buffer.from(candidatePassword, 'utf8');
  let derived = null;
  try {
    derived = scryptSync(candidateBuf, salt, expected.length, {
      N,
      r,
      p,
      maxmem: SCRYPT_MAXMEM,
    });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  } finally {
    candidateBuf.fill(0);
    salt.fill(0);
    expected.fill(0);
    if (derived) derived.fill(0);
  }
}

export function isValidOwnerPasswordHash(value) {
  const parsed = parseAnyOwnerScryptHash(value);
  if (!parsed) return false;
  parsed.salt.fill(0);
  parsed.expected.fill(0);
  return true;
}

export function ensureOwnerPasswordSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS owner_credentials (
      owner_id TEXT PRIMARY KEY,
      algorithm TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      encrypted_at_rest INTEGER NOT NULL DEFAULT 0 CHECK(encrypted_at_rest IN (0,1)),
      version INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS owner_credential_attempts (
      owner_key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      window_started_ms INTEGER NOT NULL DEFAULT 0,
      locked_until_ms INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS owner_credential_audit (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      event TEXT NOT NULL,
      metadata TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function logCredAudit(db, ownerId, actorId, event, metadata = {}) {
  run(
    db,
    'INSERT INTO owner_credential_audit(id,owner_id,actor_id,event,metadata,created_at) VALUES(?,?,?,?,?,?)',
    randomUUID(),
    ownerId,
    actorId,
    event,
    JSON.stringify(metadata),
    nowIso(),
  );
}

/**
 * Registers or rotates the owner password inside the Intelligence World vault.
 * Immediately converts plaintext -> irreversible scrypt hash (+ AES-256-GCM
 * envelope when JENAN_ENCRYPTION=on). Never persists or returns plaintext.
 * When `requireCurrentPassword` is true and a password is already configured,
 * verifies `currentPassword` (with brute-force lockout) before rotating.
 */
export function setOwnerPassword(
  db,
  { ownerId = 'owner', password, currentPassword, requireCurrentPassword = false, actor },
  { env = process.env, nowMs = Date.now() } = {},
) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required', 403);
  }
  const cleanOwnerId = normalizeOwnerId(ownerId);
  ensureOwnerPasswordSchema(db);

  if (requireCurrentPassword && hasOwnerPasswordConfigured(db, cleanOwnerId, { env })) {
    if (typeof currentPassword !== 'string' || !currentPassword) {
      throw new DomainError('Current owner password is required', 401);
    }
    const currentCheck = verifyOwnerPassword(
      db,
      { ownerId: cleanOwnerId, password: currentPassword },
      { env, nowMs },
    );
    if (currentCheck.locked) {
      throw new DomainError('Too many failed attempts. Portal temporarily locked.', 429);
    }
    if (!currentCheck.verified) {
      throw new DomainError('Current owner password is invalid', 401);
    }
  }

  // Immediately hash irreversibly (also enforces policy and wipes input buffer).
  const scryptHash = hashOwnerPassword(password);
  const encConfig = readFactoryEncryptionConfig(env);
  const storedHash = sealTextField(scryptHash, {
    world: 'intelligence',
    domain: 'owner-credentials',
    rowId: cleanOwnerId,
    field: 'password_hash',
    env,
  });
  const encryptedAtRest = encConfig.writes === 'encrypted' && isEncryptedField(storedHash) ? 1 : 0;

  return transact(db, () => {
    const existing = get(db, 'SELECT version, created_at FROM owner_credentials WHERE owner_id=?', cleanOwnerId);
    const nextVersion = existing ? existing.version + 1 : 1;
    const at = nowIso();
    run(
      db,
      `INSERT INTO owner_credentials(owner_id,algorithm,password_hash,encrypted_at_rest,version,updated_by,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT(owner_id) DO UPDATE SET
         algorithm=excluded.algorithm,
         password_hash=excluded.password_hash,
         encrypted_at_rest=excluded.encrypted_at_rest,
         version=excluded.version,
         updated_by=excluded.updated_by,
         updated_at=excluded.updated_at`,
      cleanOwnerId,
      OWNER_PASSWORD_ALGORITHM,
      storedHash,
      encryptedAtRest,
      nextVersion,
      actor.id.trim(),
      existing?.created_at ?? at,
      at,
    );
    // Reset failed attempt counters upon explicit authorized password rotation.
    run(db, 'DELETE FROM owner_credential_attempts WHERE owner_key=?', ownerDigest(cleanOwnerId));
    logCredAudit(db, cleanOwnerId, actor.id.trim(), existing ? 'owner_password.rotated' : 'owner_password.registered', {
      algorithm: OWNER_PASSWORD_ALGORITHM,
      version: nextVersion,
      encryptedAtRest: Boolean(encryptedAtRest),
      irreversible: true,
    });
    return {
      ok: true,
      ownerId: cleanOwnerId,
      algorithm: OWNER_PASSWORD_ALGORITHM,
      version: nextVersion,
      irreversible: true,
      encryptedAtRest: Boolean(encryptedAtRest),
      updatedAt: at,
    };
  });
}

export function hasOwnerPasswordConfigured(db, ownerId = 'owner', { env = process.env } = {}) {
  const cleanOwnerId = normalizeOwnerId(ownerId);
  ensureOwnerPasswordSchema(db);
  const row = get(db, 'SELECT owner_id FROM owner_credentials WHERE owner_id=?', cleanOwnerId);
  if (row) return true;
  const envHash = env?.JENAN_OWNER_PASSWORD_HASH?.trim();
  return Boolean(envHash && isValidOwnerPasswordHash(envHash));
}

/**
 * Verifies the owner's password against the irreversible vault hash (or
 * JENAN_OWNER_PASSWORD_HASH env hash) with atomic SQLite brute-force lockout
 * (5 failures -> 15 minutes locked).
 */
export function verifyOwnerPassword(db, { ownerId = 'owner', password }, { env = process.env, nowMs = Date.now() } = {}) {
  const cleanOwnerId = normalizeOwnerId(ownerId);
  ensureOwnerPasswordSchema(db);
  const key = ownerDigest(cleanOwnerId);

  // 1. Atomic pre-check of lockout window BEFORE expensive scrypt computation.
  const preCheck = transact(db, () => {
    const attempt = get(db, 'SELECT * FROM owner_credential_attempts WHERE owner_key=?', key);
    if (attempt && attempt.locked_until_ms > nowMs) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((attempt.locked_until_ms - nowMs) / 1000)),
      };
    }
    return { locked: false };
  });
  if (preCheck.locked) {
    return {
      verified: false,
      locked: true,
      remainingAttempts: 0,
      retryAfterSeconds: preCheck.retryAfterSeconds,
    };
  }

  // 2. Load irreversible hash (vault DB preferred, then env hash).
  let storedHash = null;
  let source = null;
  const dbRow = get(db, 'SELECT password_hash FROM owner_credentials WHERE owner_id=?', cleanOwnerId);
  if (dbRow) {
    storedHash = openTextField(dbRow.password_hash, {
      world: 'intelligence',
      domain: 'owner-credentials',
      rowId: cleanOwnerId,
      field: 'password_hash',
      env,
    });
    source = 'vault_db';
  } else {
    const envHash = env?.JENAN_OWNER_PASSWORD_HASH?.trim();
    if (envHash && isValidOwnerPasswordHash(envHash)) {
      storedHash = envHash;
      source = 'env_hash';
    }
  }

  if (!storedHash) {
    return { verified: false, configured: false, locked: false, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }

  const matched = verifyOwnerPasswordHash(storedHash, password);

  return transact(db, () => {
    if (matched) {
      run(db, 'DELETE FROM owner_credential_attempts WHERE owner_key=?', key);
      logCredAudit(db, cleanOwnerId, cleanOwnerId, 'owner_password.verified', { source });
      return { verified: true, configured: true, locked: false, source, ownerId: cleanOwnerId };
    }

    const existing = get(db, 'SELECT * FROM owner_credential_attempts WHERE owner_key=?', key);
    const windowExpired = !existing || nowMs - existing.window_started_ms >= LOCKOUT_WINDOW_MS;
    const nextAttempts = windowExpired ? 1 : existing.attempts + 1;
    const windowStart = windowExpired ? nowMs : existing.window_started_ms;
    const locked = nextAttempts >= MAX_FAILED_ATTEMPTS;
    const lockedUntil = locked ? nowMs + LOCKOUT_WINDOW_MS : 0;

    run(
      db,
      `INSERT INTO owner_credential_attempts(owner_key,attempts,window_started_ms,locked_until_ms,updated_at)
       VALUES(?,?,?,?,?)
       ON CONFLICT(owner_key) DO UPDATE SET
         attempts=excluded.attempts,
         window_started_ms=excluded.window_started_ms,
         locked_until_ms=excluded.locked_until_ms,
         updated_at=excluded.updated_at`,
      key,
      nextAttempts,
      windowStart,
      lockedUntil,
      nowIso(),
    );
    logCredAudit(db, cleanOwnerId, cleanOwnerId, locked ? 'owner_password.locked' : 'owner_password.failed', {
      attempts: nextAttempts,
      locked,
    });
    return {
      verified: false,
      configured: true,
      locked,
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - nextAttempts),
      retryAfterSeconds: locked ? Math.ceil(LOCKOUT_WINDOW_MS / 1000) : 0,
    };
  });
}

/** Safe, read-only status metadata (NEVER exposes password or hash). */
export function getOwnerPasswordStatus(db, ownerId = 'owner', { env = process.env, nowMs = Date.now() } = {}) {
  const cleanOwnerId = normalizeOwnerId(ownerId);
  ensureOwnerPasswordSchema(db);
  const row = get(
    db,
    'SELECT algorithm, encrypted_at_rest, version, updated_by, updated_at FROM owner_credentials WHERE owner_id=?',
    cleanOwnerId,
  );
  const attempt = get(db, 'SELECT attempts, locked_until_ms FROM owner_credential_attempts WHERE owner_key=?', ownerDigest(cleanOwnerId));
  const envHash = env?.JENAN_OWNER_PASSWORD_HASH?.trim();
  const hasEnvHash = Boolean(envHash && isValidOwnerPasswordHash(envHash));
  const locked = Boolean(attempt && attempt.locked_until_ms > nowMs);
  return {
    ownerId: cleanOwnerId,
    configured: Boolean(row || hasEnvHash),
    source: row ? 'vault_db' : hasEnvHash ? 'env_hash' : 'none',
    algorithm: row?.algorithm ?? (hasEnvHash ? OWNER_PASSWORD_ALGORITHM : null),
    irreversible: true,
    encryptedAtRest: row ? Boolean(row.encrypted_at_rest) : false,
    version: row?.version ?? 0,
    updatedAt: row?.updated_at ?? null,
    locked,
    failedAttempts: attempt?.attempts ?? 0,
  };
}
