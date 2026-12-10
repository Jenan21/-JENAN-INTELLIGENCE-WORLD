/**
 * JENAN SECRET INTELLIGENCE WORLD — Operational Encryption & Cryptographic Identity Center.
 *
 * Completes the Encryption Center beyond the v1 envelope core (`crypto-envelope.mjs`):
 *   1. Multi-Table Encryption Maintenance & Key Rotation (ported from
 *      `jenanbiz1-git/lib/security/analysis-encryption-maintenance.ts` for SQLite):
 *        - `inspectEncryptionCenterStatus`: counts plaintext, encrypted, malformed, byKey, unknownKey
 *        - `verifyEncryptedRecords`: decrypts & authenticates every sealed envelope with exact AAD
 *        - `encryptPlaintextRecords`: seals legacy plaintext rows under active key (dry-run or apply)
 *        - `rotateEncryptionKeys`: supports fast `rewrap` (new KEK) AND full `reencrypt` (fresh DEK)
 *      ZERO key material, ciphertext, or plaintext ever appears in maintenance reports or audits!
 *   2. Per-Robot Cryptographic Identity Center (`crypto_robot_identities`):
 *        - Issues authentic Ed25519 keypairs per robot, computes SHA-256 fingerprints,
 *          seals private keys at rest via AES-256-GCM when encryption is active,
 *          supports key rotation and instant revocation!
 *   3. Sovereign Ed25519 Attestation Engine (`crypto_signed_attestations`):
 *        - Cryptographically signs & verifies Robot Constitutions, Genomes,
 *          Academy Certifications, and World Delivery Packages!
 *
 * Constitutional Invariants:
 *   - `ensureEncryptionCenterSchema(db)` creates ONLY tables/indexes — ZERO automatic rows.
 *   - Fail-closed whenever `JENAN_ENCRYPTION=on` has an invalid/missing keyring.
 */
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'node:crypto';
import { DomainError } from '../core.mjs';
import {
  EnvelopeError,
  claimsEnvelope,
  isEnvelope,
  openEnvelope,
  reencryptEnvelope,
  rewrapEnvelope,
  sealEnvelope,
} from './crypto-envelope.mjs';
import {
  factoryRecordAad,
  readFactoryEncryptionConfig,
} from './encryption-policy.mjs';
import {
  ENCRYPTED_FIELD_PREFIX,
  isEncryptedField,
  openTextField,
  sealTextField,
} from './record-cipher.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_crypt_${++spSeq}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const out = fn();
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return out;
  } catch (err) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw err;
  }
}

const OPERATOR_LABEL = /^[A-Za-z0-9][A-Za-z0-9._@ #-]{1,63}$/;
const MAX_REPORTED_IDS = 20;

/**
 * Managed SQLite tables & field AAD descriptors matching `core.mjs`, `knowledge/registry.mjs`,
 * `robot-constitution-engine.mjs`, `custom-genome-composer.mjs`, `encyclopedia-and-experience-hub.mjs`,
 * and `world-fulfillment-pipeline.mjs`.
 */
export const MANAGED_ENCRYPTED_TARGETS = Object.freeze([
  Object.freeze({
    key: 'orders',
    table: 'orders',
    idColumn: 'id',
    worldColumn: 'world',
    defaultWorld: 'shared',
    domain: 'orders',
    fields: Object.freeze(['description', 'result', 'result_evidence']),
  }),
  Object.freeze({
    key: 'knowledge',
    table: 'knowledge',
    idColumn: 'id',
    worldColumn: 'owner_world',
    defaultWorld: 'shared',
    domain: 'knowledge',
    fields: Object.freeze(['content']),
  }),
  Object.freeze({
    key: 'experiences',
    table: 'experiences',
    idColumn: 'id',
    worldColumn: 'world',
    defaultWorld: 'shared',
    domain: 'experiences',
    fields: Object.freeze(['content', 'evidence']),
  }),
  Object.freeze({
    key: 'robot_constitutions',
    table: 'robot_constitutions',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'robot-constitutions',
    fields: Object.freeze(['rules_json']),
  }),
  Object.freeze({
    key: 'composed_robot_genomes',
    table: 'composed_robot_genomes',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'robot-genomes',
    fields: Object.freeze(['specifications_json']),
  }),
  Object.freeze({
    key: 'encyclopedia_articles',
    table: 'encyclopedia_articles',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'shared',
    domain: 'encyclopedia-articles',
    fields: Object.freeze(['content']),
  }),
  Object.freeze({
    key: 'robot_experience_broadcasts',
    table: 'robot_experience_broadcasts',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'shared',
    domain: 'experience-broadcasts',
    fields: Object.freeze(['experience_summary', 'lessons_learned_json']),
  }),
  Object.freeze({
    key: 'world_fulfillment_deliveries',
    table: 'world_fulfillment_deliveries',
    idColumn: 'id',
    worldColumn: 'target_world',
    defaultWorld: 'intelligence',
    domain: 'world-deliveries',
    fields: Object.freeze(['manifest_json']),
  }),
  Object.freeze({
    key: 'dark_genome_deployments',
    table: 'dark_genome_deployments',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'dark-genome-forge',
    fields: Object.freeze(['containment_profile_json']),
  }),
  Object.freeze({
    key: 'crypto_opportunity_evaluations',
    table: 'crypto_opportunity_evaluations',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'crypto-sniper-corps',
    fields: Object.freeze(['plan_json']),
  }),
  Object.freeze({
    key: 'crypto_accountability_ledger',
    table: 'crypto_accountability_ledger',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'crypto-sniper-corps',
    fields: Object.freeze(['details_json']),
  }),
  Object.freeze({
    key: 'sovereign_swarm_missions',
    table: 'sovereign_swarm_missions',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'sovereign-swarm-missions',
    fields: Object.freeze(['payload_sealed', 'result_sealed']),
  }),
  Object.freeze({
    key: 'command_admin_inbox',
    table: 'command_admin_inbox',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'command-admin-inbox',
    fields: Object.freeze(['dossier_sealed']),
  }),
  Object.freeze({
    key: 'crypto_authority_keys',
    table: 'crypto_authority_keys',
    idColumn: 'id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'crypto-authority-keys',
    fields: Object.freeze(['private_key_pem_sealed']),
  }),
  Object.freeze({
    key: 'crypto_robot_identities',
    table: 'crypto_robot_identities',
    idColumn: 'id',
    worldColumn: 'world',
    defaultWorld: 'intelligence',
    domain: 'crypto-robot-identities',
    fields: Object.freeze(['private_key_pem_sealed']),
  }),
  Object.freeze({
    key: 'owner_credentials',
    table: 'owner_credentials',
    idColumn: 'owner_id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'owner-credentials',
    fields: Object.freeze(['password_hash']),
  }),
  Object.freeze({
    key: 'owner_password_vault',
    table: 'owner_password_vault',
    store: 'security',
    encoding: 'json_envelope',
    idColumn: 'owner_id',
    worldColumn: null,
    defaultWorld: 'intelligence',
    domain: 'owner_password_vault',
    aadField: 'hash_record',
    encryptedFlagColumn: 'encrypted_at_rest',
    fields: Object.freeze(['stored_payload']),
  }),
]);

function requireOwner(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required for Encryption Center operations', 403);
  }
}

function cleanText(val, key, max = 200) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalStringify).join(',') + ']';
  return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonicalStringify(value[k])).join(',') + '}';
}

function sha256Hex(value) {
  return createHash('sha256').update(typeof value === 'string' ? value : canonicalStringify(value)).digest('hex');
}

function tableExists(db, tableName) {
  return Boolean(get(db, `SELECT name FROM sqlite_master WHERE type='table' AND name=?`, tableName));
}

export function ensureEncryptionCenterSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS crypto_authority_keys (
      id TEXT PRIMARY KEY,
      key_role TEXT NOT NULL CHECK(key_role IN ('SOVEREIGN_AUTHORITY')),
      algorithm TEXT NOT NULL DEFAULT 'Ed25519',
      public_key_pem TEXT NOT NULL,
      private_key_pem_sealed TEXT NOT NULL,
      fingerprint_sha256 TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','ROTATED','REVOKED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS crypto_robot_identities (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL,
      world TEXT NOT NULL,
      key_version INTEGER NOT NULL DEFAULT 1,
      algorithm TEXT NOT NULL DEFAULT 'Ed25519',
      public_key_pem TEXT NOT NULL,
      private_key_pem_sealed TEXT NOT NULL,
      fingerprint_sha256 TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','ROTATED','REVOKED')),
      revoked_reason TEXT,
      issued_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT,
      UNIQUE(robot_id, key_version)
    );
    CREATE INDEX IF NOT EXISTS idx_crypto_robot_id_active ON crypto_robot_identities(robot_id, status);

    CREATE TABLE IF NOT EXISTS crypto_signed_attestations (
      id TEXT PRIMARY KEY,
      subject_type TEXT NOT NULL CHECK(subject_type IN ('CONSTITUTION','GENOME','ACADEMY_CERTIFICATE','DELIVERY_MANIFEST','KNOWLEDGE_BUNDLE','CUSTOM')),
      subject_id TEXT NOT NULL,
      signer_kind TEXT NOT NULL CHECK(signer_kind IN ('SOVEREIGN_AUTHORITY','ROBOT_IDENTITY')),
      signer_key_id TEXT NOT NULL,
      signer_fingerprint TEXT NOT NULL,
      algorithm TEXT NOT NULL DEFAULT 'Ed25519',
      payload_digest_sha256 TEXT NOT NULL,
      signature_base64 TEXT NOT NULL,
      issued_by TEXT NOT NULL,
      issued_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_crypto_attest_subject ON crypto_signed_attestations(subject_type, subject_id);

    CREATE TABLE IF NOT EXISTS crypto_maintenance_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      operator_label TEXT,
      summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function writeCryptoAudit(db, actorId, operation, summary, operatorLabel = null) {
  run(
    db,
    `INSERT INTO crypto_maintenance_audit (id, actor_id, operation, operator_label, summary_json, created_at)
     VALUES (?,?,?,?,?,?)`,
    randomUUID(),
    actorId,
    operation,
    operatorLabel,
    JSON.stringify(summary),
    nowIso(),
  );
}

function selectTargets(tablesFilter = null) {
  if (!Array.isArray(tablesFilter) || tablesFilter.length === 0) return MANAGED_ENCRYPTED_TARGETS;
  const set = new Set(tablesFilter.map(String));
  return MANAGED_ENCRYPTED_TARGETS.filter((t) => set.has(t.key) || set.has(t.table));
}

function resolveTargetDb(target, db, securityDb = null) {
  if (target.store === 'security') return securityDb || db;
  return db;
}

function parseFieldEnvelope(raw, encoding = 'prefixed_text') {
  if (typeof raw !== 'string') return { kind: 'null' };
  if (encoding === 'json_envelope') {
    try {
      const parsed = JSON.parse(raw);
      if (isEnvelope(parsed)) return { kind: 'envelope', envelope: parsed };
      if (claimsEnvelope(parsed)) return { kind: 'malformed' };
      return { kind: 'plaintext', value: parsed };
    } catch {
      return { kind: 'malformed' };
    }
  }
  if (!isEncryptedField(raw)) return { kind: 'plaintext', value: raw };
  try {
    const parsed = JSON.parse(raw.slice(ENCRYPTED_FIELD_PREFIX.length));
    if (isEnvelope(parsed)) return { kind: 'envelope', envelope: parsed };
    if (claimsEnvelope(parsed)) return { kind: 'malformed' };
    return { kind: 'malformed' };
  } catch {
    return { kind: 'malformed' };
  }
}

/**
 * Inspects encryption posture across ALL managed Intelligence World tables (including
 * Ed25519 private keys & owner password vault) without exposing plaintext or key bytes.
 */
export function inspectEncryptionCenterStatus(db, { env = process.env, tables = null, securityDb = null } = {}) {
  ensureEncryptionCenterSchema(db);
  const cfg = readFactoryEncryptionConfig(env);
  const targets = selectTargets(tables);
  const byKeyMap = new Map();
  let totalFields = 0;
  let plaintextFields = 0;
  let encryptedFields = 0;
  let malformedFields = 0;
  let unknownKeyFields = 0;
  const perTable = [];

  for (const t of targets) {
    const targetDb = resolveTargetDb(t, db, securityDb);
    if (!targetDb || !tableExists(targetDb, t.table)) continue;
    const cols = [t.idColumn, ...(t.worldColumn ? [t.worldColumn] : []), ...t.fields];
    const rows = all(targetDb, `SELECT ${cols.join(', ')} FROM ${t.table}`);
    let tPlain = 0;
    let tEnc = 0;
    let tMal = 0;

    for (const row of rows) {
      for (const f of t.fields) {
        const val = row[f];
        if (val === null || val === undefined) continue;
        totalFields += 1;
        const parsed = parseFieldEnvelope(val, t.encoding);
        if (parsed.kind === 'plaintext') {
          plaintextFields += 1;
          tPlain += 1;
        } else if (parsed.kind === 'envelope') {
          encryptedFields += 1;
          tEnc += 1;
          const kid = parsed.envelope.kid;
          byKeyMap.set(kid, (byKeyMap.get(kid) ?? 0) + 1);
          if (!cfg.ring || !cfg.ring.has(kid)) unknownKeyFields += 1;
        } else {
          malformedFields += 1;
          tMal += 1;
        }
      }
    }
    perTable.push(Object.freeze({ table: t.table, rows: rows.length, plaintext: tPlain, encrypted: tEnc, malformed: tMal }));
  }

  return Object.freeze({
    mode: cfg.mode,
    writes: cfg.writes,
    problem: cfg.problem,
    activeKeyId: cfg.ring?.activeKeyId ?? null,
    configuredKeyIds: cfg.ring ? cfg.ring.keyIds() : [],
    counts: Object.freeze({
      totalFields,
      plaintextFields,
      encryptedFields,
      malformedFields,
      unknownKeyFields,
      byKey: [...byKeyMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([keyId, fields]) => Object.freeze({ keyId, fields })),
    }),
    identities: Object.freeze({
      activeAuthorityKeys: get(db, `SELECT COUNT(*) AS n FROM crypto_authority_keys WHERE status='ACTIVE'`).n,
      rotatedAuthorityKeys: get(db, `SELECT COUNT(*) AS n FROM crypto_authority_keys WHERE status='ROTATED'`).n,
      activeRobotIdentities: get(db, `SELECT COUNT(*) AS n FROM crypto_robot_identities WHERE status='ACTIVE'`).n,
      revokedRobotIdentities: get(db, `SELECT COUNT(*) AS n FROM crypto_robot_identities WHERE status='REVOKED'`).n,
      signedAttestations: get(db, `SELECT COUNT(*) AS n FROM crypto_signed_attestations`).n,
    }),
    perTable,
  });
}

/**
 * Authenticates & decrypts every sealed field across all managed tables using its exact contextual AAD,
 * proving the active KeyRing can open all encrypted records cleanly.
 */
export function verifyEncryptedRecords(db, { env = process.env, tables = null, securityDb = null } = {}) {
  ensureEncryptionCenterSchema(db);
  const cfg = readFactoryEncryptionConfig(env);
  const targets = selectTargets(tables);
  let examined = 0;
  let plaintext = 0;
  let readable = 0;
  const failed = {};
  const failedIds = [];

  for (const t of targets) {
    const targetDb = resolveTargetDb(t, db, securityDb);
    if (!targetDb || !tableExists(targetDb, t.table)) continue;
    const cols = [t.idColumn, ...(t.worldColumn ? [t.worldColumn] : []), ...t.fields];
    const rows = all(targetDb, `SELECT ${cols.join(', ')} FROM ${t.table}`);
    for (const row of rows) {
      const world = (t.worldColumn && row[t.worldColumn]) || t.defaultWorld;
      const rowId = String(row[t.idColumn]);
      for (const f of t.fields) {
        const val = row[f];
        if (val === null || val === undefined) continue;
        examined += 1;
        const parsed = parseFieldEnvelope(val, t.encoding);
        if (parsed.kind === 'plaintext') {
          plaintext += 1;
          continue;
        }
        if (parsed.kind === 'malformed') {
          failed.ENVELOPE_MALFORMED = (failed.ENVELOPE_MALFORMED ?? 0) + 1;
          if (failedIds.length < MAX_REPORTED_IDS) failedIds.push(`${t.table}:${rowId}:${f}`);
          continue;
        }
        try {
          if (!cfg.ring) throw new EnvelopeError('KEY_UNAVAILABLE');
          const aad = factoryRecordAad(world, t.domain, rowId, t.aadField || f);
          const opened = openEnvelope(parsed.envelope, aad, cfg.ring);
          if (t.encoding === 'json_envelope') {
            if (!opened || typeof opened !== 'object') throw new EnvelopeError('ENVELOPE_MALFORMED');
          } else if (typeof opened !== 'string') {
            throw new EnvelopeError('ENVELOPE_MALFORMED');
          }
          readable += 1;
        } catch (err) {
          const code = err instanceof EnvelopeError ? err.code : 'VERIFY_ERROR';
          failed[code] = (failed[code] ?? 0) + 1;
          if (failedIds.length < MAX_REPORTED_IDS) failedIds.push(`${t.table}:${rowId}:${f}`);
        }
      }
    }
  }

  return Object.freeze({
    examined,
    plaintext,
    readable,
    allValid: Object.keys(failed).length === 0,
    failed: Object.freeze(failed),
    failedIds: Object.freeze(failedIds),
  });
}

/**
 * Encrypts pre-existing plaintext rows under the active KeyRing (supports dry-run `apply: false`).
 */
export function encryptPlaintextRecords(
  db,
  { tables = null, apply = false, operator = null } = {},
  actor,
  { env = process.env, securityDb = null } = {},
) {
  ensureEncryptionCenterSchema(db);
  requireOwner(actor);
  const cfg = readFactoryEncryptionConfig(env);
  if (!cfg.ring || cfg.writes !== 'encrypted') {
    throw new DomainError('Active valid JENAN_ENCRYPTION=on KeyRing required to encrypt plaintext records', 503);
  }
  if (apply && (!operator || !OPERATOR_LABEL.test(operator))) {
    throw new DomainError('Valid operator label required when apply=true', 400);
  }
  const targets = selectTargets(tables);
  let examined = 0;
  let changed = 0;
  let skipped = 0;

  return transact(db, () => {
    for (const t of targets) {
      const targetDb = resolveTargetDb(t, db, securityDb);
      if (!targetDb || !tableExists(targetDb, t.table)) continue;
      const cols = [t.idColumn, ...(t.worldColumn ? [t.worldColumn] : []), ...t.fields];
      const rows = all(targetDb, `SELECT ${cols.join(', ')} FROM ${t.table}`);
      for (const row of rows) {
        const world = (t.worldColumn && row[t.worldColumn]) || t.defaultWorld;
        const rowId = String(row[t.idColumn]);
        for (const f of t.fields) {
          const val = row[f];
          if (typeof val !== 'string') continue;
          const parsed = parseFieldEnvelope(val, t.encoding);
          if (parsed.kind !== 'plaintext') continue;
          examined += 1;
          if (!apply) {
            changed += 1;
            continue;
          }
          const aad = factoryRecordAad(world, t.domain, rowId, t.aadField || f);
          const sealed =
            t.encoding === 'json_envelope'
              ? JSON.stringify(sealEnvelope(parsed.value, aad, cfg.ring))
              : ENCRYPTED_FIELD_PREFIX + JSON.stringify(sealEnvelope(val, aad, cfg.ring));
          const sql = t.encryptedFlagColumn
            ? `UPDATE ${t.table} SET ${f}=?, ${t.encryptedFlagColumn}=1 WHERE ${t.idColumn}=? AND ${f}=?`
            : `UPDATE ${t.table} SET ${f}=? WHERE ${t.idColumn}=? AND ${f}=?`;
          const res = run(targetDb, sql, sealed, rowId, val);
          if (res.changes === 1) changed += 1;
          else skipped += 1;
        }
      }
    }
    const report = Object.freeze({
      operation: 'encrypt',
      apply: Boolean(apply),
      keyId: cfg.ring.activeKeyId,
      examined,
      changed,
      skipped,
    });
    if (apply && changed > 0) writeCryptoAudit(db, actor.id, 'ENCRYPTION_BATCH_ENCRYPT', report, operator);
    return report;
  });
}

/**
 * Rotates sealed records to a target key in the KeyRing (`rewrap` = fast DEK rewrap; `reencrypt` = fresh random DEK)
 * across ALL managed tables, including Ed25519 private keys & owner password vault (`securityDb`).
 */
export function rotateEncryptionKeys(
  db,
  { toKeyId = null, reencrypt = false, tables = null, apply = false, operator = null } = {},
  actor,
  { env = process.env, securityDb = null } = {},
) {
  ensureEncryptionCenterSchema(db);
  requireOwner(actor);
  const cfg = readFactoryEncryptionConfig(env);
  if (!cfg.ring) throw new DomainError('Valid KeyRing required for key rotation', 503);
  const targetKey = toKeyId || cfg.ring.activeKeyId;
  if (!cfg.ring.has(targetKey)) throw new DomainError(`Target key '${targetKey}' not present in KeyRing`, 400);
  if (apply && (!operator || !OPERATOR_LABEL.test(operator))) {
    throw new DomainError('Valid operator label required when apply=true', 400);
  }

  const targets = selectTargets(tables);
  let examined = 0;
  let changed = 0;
  let skipped = 0;
  let failed = 0;
  const failedIds = [];

  return transact(db, () => {
    for (const t of targets) {
      const targetDb = resolveTargetDb(t, db, securityDb);
      if (!targetDb || !tableExists(targetDb, t.table)) continue;
      const cols = [t.idColumn, ...(t.worldColumn ? [t.worldColumn] : []), ...t.fields];
      const rows = all(targetDb, `SELECT ${cols.join(', ')} FROM ${t.table}`);
      for (const row of rows) {
        const world = (t.worldColumn && row[t.worldColumn]) || t.defaultWorld;
        const rowId = String(row[t.idColumn]);
        for (const f of t.fields) {
          const val = row[f];
          if (typeof val !== 'string') continue;
          const parsed = parseFieldEnvelope(val, t.encoding);
          if (parsed.kind === 'plaintext') continue;
          if (parsed.kind !== 'envelope') {
            failed += 1;
            if (failedIds.length < MAX_REPORTED_IDS) failedIds.push(`${t.table}:${rowId}:${f}`);
            continue;
          }
          if (!reencrypt && parsed.envelope.kid === targetKey) continue;
          examined += 1;
          try {
            const aad = factoryRecordAad(world, t.domain, rowId, t.aadField || f);
            const nextEnv = reencrypt
              ? reencryptEnvelope(parsed.envelope, aad, cfg.ring, targetKey)
              : rewrapEnvelope(parsed.envelope, aad, cfg.ring, targetKey);
            if (!apply) {
              changed += 1;
              continue;
            }
            const nextVal =
              t.encoding === 'json_envelope'
                ? JSON.stringify(nextEnv)
                : ENCRYPTED_FIELD_PREFIX + JSON.stringify(nextEnv);
            const res = run(targetDb, `UPDATE ${t.table} SET ${f}=? WHERE ${t.idColumn}=? AND ${f}=?`, nextVal, rowId, val);
            if (res.changes === 1) changed += 1;
            else skipped += 1;
          } catch {
            failed += 1;
            if (failedIds.length < MAX_REPORTED_IDS) failedIds.push(`${t.table}:${rowId}:${f}`);
          }
        }
      }
    }
    const report = Object.freeze({
      operation: 'rotate',
      mode: reencrypt ? 'reencrypt' : 'rewrap',
      toKeyId: targetKey,
      apply: Boolean(apply),
      examined,
      changed,
      skipped,
      failed,
      failedIds: Object.freeze(failedIds),
    });
    if (apply && changed > 0) writeCryptoAudit(db, actor.id, 'ENCRYPTION_KEY_ROTATION', report, operator);
    return report;
  });
}

function ensureSovereignAuthorityKey(db, actor, env = process.env) {
  ensureEncryptionCenterSchema(db);
  const active = get(db, `SELECT * FROM crypto_authority_keys WHERE key_role='SOVEREIGN_AUTHORITY' AND status='ACTIVE'`);
  if (active) return active;

  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const id = randomUUID();
  const fingerprint = sha256Hex(publicKey);
  const sealedPriv = sealTextField(privateKey, {
    world: 'intelligence',
    domain: 'crypto-authority-keys',
    rowId: id,
    field: 'private_key_pem_sealed',
    env,
  });
  run(
    db,
    `INSERT INTO crypto_authority_keys (id, key_role, algorithm, public_key_pem, private_key_pem_sealed, fingerprint_sha256, status, created_by, created_at)
     VALUES (?,'SOVEREIGN_AUTHORITY','Ed25519',?,?,?,'ACTIVE',?,?)`,
    id,
    publicKey,
    sealedPriv,
    fingerprint,
    actor.id,
    nowIso(),
  );
  writeCryptoAudit(db, actor.id, 'SOVEREIGN_AUTHORITY_KEY_INITIALIZED', { keyId: id, fingerprint });
  return get(db, 'SELECT * FROM crypto_authority_keys WHERE id=?', id);
}

/**
 * Cleanly rotates the active Ed25519 Sovereign Authority signing keypair.
 * Previous authority keys are marked `ROTATED` (never deleted) so all historical
 * signed attestations remain cryptographically verifiable forever.
 */
export function rotateSovereignAuthorityKey(
  db,
  actor,
  { env = process.env, reason = 'Scheduled Ed25519 authority key rotation' } = {},
) {
  ensureEncryptionCenterSchema(db);
  requireOwner(actor);
  return transact(db, () => {
    const previous = get(db, `SELECT id, fingerprint_sha256 FROM crypto_authority_keys WHERE key_role='SOVEREIGN_AUTHORITY' AND status='ACTIVE'`);
    if (previous) {
      run(db, `UPDATE crypto_authority_keys SET status='ROTATED' WHERE id=?`, previous.id);
    }
    const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const id = randomUUID();
    const fingerprint = sha256Hex(publicKey);
    const ts = nowIso();
    const sealedPriv = sealTextField(privateKey, {
      world: 'intelligence',
      domain: 'crypto-authority-keys',
      rowId: id,
      field: 'private_key_pem_sealed',
      env,
    });
    run(
      db,
      `INSERT INTO crypto_authority_keys (id, key_role, algorithm, public_key_pem, private_key_pem_sealed, fingerprint_sha256, status, created_by, created_at)
       VALUES (?,'SOVEREIGN_AUTHORITY','Ed25519',?,?,?,'ACTIVE',?,?)`,
      id,
      publicKey,
      sealedPriv,
      fingerprint,
      actor.id,
      ts,
    );
    const summary = {
      previousKeyId: previous?.id ?? null,
      previousFingerprint: previous?.fingerprint_sha256 ?? null,
      newKeyId: id,
      newFingerprint: fingerprint,
      reason: String(reason || '').slice(0, 240),
    };
    writeCryptoAudit(db, actor.id, 'SOVEREIGN_AUTHORITY_KEY_ROTATED', summary);
    return Object.freeze({
      keyId: id,
      algorithm: 'Ed25519',
      fingerprintSha256: fingerprint,
      publicKeyPem: publicKey,
      previousKeyId: previous?.id ?? null,
      status: 'ACTIVE',
      createdAt: ts,
    });
  });
}

/**
 * Issues an authentic Ed25519 cryptographic identity keypair for a robot (or rotates it cleanly).
 */
export function issueRobotCryptographicIdentity(db, { robotId, world = 'intelligence', rotate = false }, actor, { env = process.env } = {}) {
  ensureEncryptionCenterSchema(db);
  requireOwner(actor);
  const cleanRobotId = cleanText(robotId, 'robotId', 140);
  const cleanWorld = cleanText(world, 'world', 70).toLowerCase();

  return transact(db, () => {
    const existing = get(db, `SELECT * FROM crypto_robot_identities WHERE robot_id=? AND status='ACTIVE'`, cleanRobotId);
    if (existing && !rotate) {
      return formatRobotIdentity(existing);
    }
    const maxVer = get(db, 'SELECT COALESCE(MAX(key_version), 0) AS v FROM crypto_robot_identities WHERE robot_id=?', cleanRobotId).v;
    const keyVersion = maxVer + 1;
    const ts = nowIso();
    if (existing) {
      run(db, `UPDATE crypto_robot_identities SET status='ROTATED' WHERE id=?`, existing.id);
    }

    const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const id = randomUUID();
    const fingerprint = sha256Hex(publicKey);
    const sealedPriv = sealTextField(privateKey, {
      world: cleanWorld,
      domain: 'crypto-robot-identities',
      rowId: id,
      field: 'private_key_pem_sealed',
      env,
    });
    run(
      db,
      `INSERT INTO crypto_robot_identities (
        id, robot_id, world, key_version, algorithm, public_key_pem,
        private_key_pem_sealed, fingerprint_sha256, status, issued_by, created_at
      ) VALUES (?,?,?,?,'Ed25519',?,?,?,'ACTIVE',?,?)`,
      id,
      cleanRobotId,
      cleanWorld,
      keyVersion,
      publicKey,
      sealedPriv,
      fingerprint,
      actor.id,
      ts,
    );
    writeCryptoAudit(db, actor.id, rotate ? 'ROBOT_IDENTITY_ROTATED' : 'ROBOT_IDENTITY_ISSUED', {
      robotId: cleanRobotId,
      world: cleanWorld,
      identityId: id,
      keyVersion,
      fingerprint,
    });
    return formatRobotIdentity(get(db, 'SELECT * FROM crypto_robot_identities WHERE id=?', id));
  });
}

export function revokeRobotCryptographicIdentity(db, { robotId, reason }, actor) {
  ensureEncryptionCenterSchema(db);
  requireOwner(actor);
  const cleanRobotId = cleanText(robotId, 'robotId', 140);
  const cleanReason = cleanText(reason, 'reason', 500);
  return transact(db, () => {
    const active = get(db, `SELECT * FROM crypto_robot_identities WHERE robot_id=? AND status='ACTIVE'`, cleanRobotId);
    if (!active) throw new DomainError('Active robot cryptographic identity not found', 404);
    const ts = nowIso();
    run(
      db,
      `UPDATE crypto_robot_identities SET status='REVOKED', revoked_reason=?, revoked_at=? WHERE id=?`,
      cleanReason,
      ts,
      active.id,
    );
    writeCryptoAudit(db, actor.id, 'ROBOT_IDENTITY_REVOKED', {
      robotId: cleanRobotId,
      identityId: active.id,
      reason: cleanReason,
    });
    return Object.freeze({ robotId: cleanRobotId, identityId: active.id, status: 'REVOKED', revokedAt: ts });
  });
}

export function getRobotCryptographicIdentity(db, robotId) {
  ensureEncryptionCenterSchema(db);
  const row = get(db, `SELECT * FROM crypto_robot_identities WHERE robot_id=? AND status='ACTIVE'`, robotId);
  return row ? formatRobotIdentity(row) : null;
}

function formatRobotIdentity(r) {
  return Object.freeze({
    id: r.id,
    robotId: r.robot_id,
    world: r.world,
    keyVersion: r.key_version,
    algorithm: r.algorithm,
    publicKeyPem: r.public_key_pem,
    fingerprintSha256: r.fingerprint_sha256,
    privateKeyStoredSealed: isEncryptedField(r.private_key_pem_sealed),
    status: r.status,
    issuedBy: r.issued_by,
    createdAt: r.created_at,
  });
}

/**
 * Cryptographically signs any sovereign artifact (Constitution, Genome, Academy Certificate,
 * Knowledge Bundle, or World Delivery Manifest) using Ed25519!
 */
export function signSovereignAttestation(
  db,
  { subjectType, subjectId, payload, signerKind = 'SOVEREIGN_AUTHORITY', robotId = null },
  actor,
  { env = process.env } = {},
) {
  ensureEncryptionCenterSchema(db);
  requireOwner(actor);
  const validTypes = new Set(['CONSTITUTION', 'GENOME', 'ACADEMY_CERTIFICATE', 'DELIVERY_MANIFEST', 'KNOWLEDGE_BUNDLE', 'CUSTOM']);
  const sType = String(subjectType || 'CUSTOM').toUpperCase();
  if (!validTypes.has(sType)) throw new DomainError(`Invalid subjectType: ${sType}`, 400);
  const sId = cleanText(subjectId, 'subjectId', 160);
  if (payload === undefined || payload === null) throw new DomainError('Attestation payload required', 400);

  return transact(db, () => {
    let keyRow;
    let privatePem;
    if (signerKind === 'ROBOT_IDENTITY') {
      const rId = cleanText(robotId, 'robotId', 140);
      keyRow = get(db, `SELECT * FROM crypto_robot_identities WHERE robot_id=? AND status='ACTIVE'`, rId);
      if (!keyRow) throw new DomainError('Active robot identity key required for ROBOT_IDENTITY signing', 404);
      privatePem = openTextField(keyRow.private_key_pem_sealed, {
        world: keyRow.world,
        domain: 'crypto-robot-identities',
        rowId: keyRow.id,
        field: 'private_key_pem_sealed',
        env,
      });
    } else {
      keyRow = ensureSovereignAuthorityKey(db, actor, env);
      privatePem = openTextField(keyRow.private_key_pem_sealed, {
        world: 'intelligence',
        domain: 'crypto-authority-keys',
        rowId: keyRow.id,
        field: 'private_key_pem_sealed',
        env,
      });
    }

    const payloadDigest = sha256Hex(payload);
    const signingData = Buffer.from(`${sType}|${sId}|${payloadDigest}`, 'utf8');
    const signature = cryptoSign(null, signingData, createPrivateKey(privatePem)).toString('base64');
    const id = randomUUID();
    const ts = nowIso();

    run(
      db,
      `INSERT INTO crypto_signed_attestations (
        id, subject_type, subject_id, signer_kind, signer_key_id, signer_fingerprint,
        algorithm, payload_digest_sha256, signature_base64, issued_by, issued_at
      ) VALUES (?,?,?,?,?,?,'Ed25519',?,?,?,?)`,
      id,
      sType,
      sId,
      signerKind,
      keyRow.id,
      keyRow.fingerprint_sha256,
      payloadDigest,
      signature,
      actor.id,
      ts,
    );

    writeCryptoAudit(db, actor.id, 'ATTESTATION_SIGNED', {
      attestationId: id,
      subjectType: sType,
      subjectId: sId,
      signerKind,
      fingerprint: keyRow.fingerprint_sha256,
    });

    return Object.freeze({
      attestationId: id,
      subjectType: sType,
      subjectId: sId,
      signerKind,
      signerKeyId: keyRow.id,
      signerFingerprint: keyRow.fingerprint_sha256,
      algorithm: 'Ed25519',
      payloadDigestSha256: payloadDigest,
      signatureBase64: signature,
      publicKeyPem: keyRow.public_key_pem,
      issuedAt: ts,
    });
  });
}

/**
 * Verifies an Ed25519 signed attestation against its stored public key AND optional live payload
 * (detects ANY payload mutation or revoked signer key!).
 */
export function verifySovereignAttestation(db, { attestationId, payload = undefined }) {
  ensureEncryptionCenterSchema(db);
  const att = get(db, 'SELECT * FROM crypto_signed_attestations WHERE id=?', cleanText(attestationId, 'attestationId', 140));
  if (!att) throw new DomainError('Signed attestation not found', 404);

  const keyRow =
    att.signer_kind === 'ROBOT_IDENTITY'
      ? get(db, 'SELECT public_key_pem, status FROM crypto_robot_identities WHERE id=?', att.signer_key_id)
      : get(db, 'SELECT public_key_pem, status FROM crypto_authority_keys WHERE id=?', att.signer_key_id);
  if (!keyRow) {
    return Object.freeze({ attestationId: att.id, valid: false, reason: 'SIGNER_KEY_MISSING' });
  }
  if (keyRow.status === 'REVOKED') {
    return Object.freeze({ attestationId: att.id, valid: false, reason: 'SIGNER_KEY_REVOKED' });
  }

  const expectedDigest = payload !== undefined ? sha256Hex(payload) : att.payload_digest_sha256;
  if (expectedDigest !== att.payload_digest_sha256) {
    return Object.freeze({
      attestationId: att.id,
      valid: false,
      reason: 'PAYLOAD_DIGEST_MISMATCH',
      expectedDigest: att.payload_digest_sha256,
      actualDigest: expectedDigest,
    });
  }

  const signingData = Buffer.from(`${att.subject_type}|${att.subject_id}|${expectedDigest}`, 'utf8');
  const sigOk = cryptoVerify(
    null,
    signingData,
    createPublicKey(keyRow.public_key_pem),
    Buffer.from(att.signature_base64, 'base64'),
  );

  return Object.freeze({
    attestationId: att.id,
    subjectType: att.subject_type,
    subjectId: att.subject_id,
    signerKind: att.signer_kind,
    signerFingerprint: att.signer_fingerprint,
    signerKeyStatus: keyRow.status,
    valid: Boolean(sigOk),
    reason: sigOk ? 'VERIFIED' : 'SIGNATURE_INVALID',
    issuedAt: att.issued_at,
  });
}
