import crypto from 'node:crypto';

function isGlobalKillSwitchActive(db) {
  try {
    const row = db
      .prepare(`SELECT engaged FROM executive_kill_switches WHERE scope_key = 'GLOBAL'`)
      .get();
    return Boolean(row && Number(row.engaged) === 1);
  } catch (err) {
    if (String(err?.message || '').toLowerCase().includes('no such table')) {
      return false;
    }
    throw err;
  }
}

const MASTER_KEY_ENV = 'JENAN_VAULT_MASTER_KEY';
const MIN_MASTER_KEY_LENGTH = 32;
const KEY_DERIVATION_SALT = 'jenan-intelligence-world:top-secret-vault:v1';

function ensureTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS top_secret_vault_entries (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      world_id TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      ciphertext_b64 TEXT NOT NULL,
      iv_b64 TEXT NOT NULL,
      auth_tag_b64 TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
}

function deriveAesKey(env = process.env) {
  const raw = typeof env?.[MASTER_KEY_ENV] === 'string' ? env[MASTER_KEY_ENV].trim() : '';
  if (raw.length < MIN_MASTER_KEY_LENGTH) {
    const err = new Error(
      `Top-Secret Vault is locked: ${MASTER_KEY_ENV} must be configured with at least ${MIN_MASTER_KEY_LENGTH} characters.`,
    );
    err.statusCode = 503;
    throw err;
  }
  return crypto.scryptSync(raw, KEY_DERIVATION_SALT, 32, { N: 16384, r: 8, p: 1 });
}

function encryptSecret(plaintext, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertextB64: encrypted.toString('base64'),
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
  };
}

function decryptSecret({ ciphertext_b64, iv_b64, auth_tag_b64 }, key) {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(iv_b64, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(auth_tag_b64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertext_b64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function assertOwner(actor) {
  if (!actor || typeof actor !== 'string' || !actor.trim()) {
    const err = new Error('Owner authentication required for Top-Secret Vault');
    err.statusCode = 403;
    throw err;
  }
}

function assertNotKilled(db) {
  if (isGlobalKillSwitchActive(db)) {
    const err = new Error('Global Kill-Switch is active: Top-Secret Vault mutations are suspended');
    err.statusCode = 423;
    throw err;
  }
}

export function getTopSecretVaultStatus(db, options = {}) {
  ensureTable(db);
  const env = options.env || process.env;
  const raw = typeof env?.[MASTER_KEY_ENV] === 'string' ? env[MASTER_KEY_ENV].trim() : '';
  const configured = raw.length >= MIN_MASTER_KEY_LENGTH;
  const row = db.prepare('SELECT COUNT(*) AS total FROM top_secret_vault_entries').get();
  return {
    configured,
    algorithm: 'AES-256-GCM',
    totalEntries: Number(row?.total || 0),
    killSwitchActive: isGlobalKillSwitchActive(db),
  };
}

export function listTopSecretVaultEntries(db, actor, options = {}) {
  assertOwner(actor);
  ensureTable(db);
  const status = getTopSecretVaultStatus(db, options);
  const rows = db
    .prepare(
      `SELECT id, label, world_id, url, notes, created_at, updated_at
       FROM top_secret_vault_entries
       ORDER BY updated_at DESC, id ASC`,
    )
    .all();
  return {
    ...status,
    entries: rows.map((r) => ({
      id: r.id,
      label: r.label,
      worldId: r.world_id,
      url: r.url,
      notes: r.notes,
      maskedSecret: '••••••••••••••••',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  };
}

export function upsertTopSecretVaultEntry(db, payload, actor, options = {}) {
  assertOwner(actor);
  ensureTable(db);
  assertNotKilled(db);

  const key = deriveAesKey(options.env || process.env);
  const label = String(payload?.label ?? '').trim();
  const worldId = String(payload?.worldId ?? payload?.world ?? 'general').trim().slice(0, 64);
  const url = String(payload?.url ?? '').trim().slice(0, 256);
  const notes = String(payload?.notes ?? '').trim().slice(0, 512);
  const secret = String(payload?.secret ?? '').trim();

  if (!label || label.length > 160) {
    const err = new Error('label is required (1..160 chars)');
    err.statusCode = 400;
    throw err;
  }
  if (!secret || secret.length > 4096) {
    const err = new Error('secret is required (1..4096 chars)');
    err.statusCode = 400;
    throw err;
  }

  const now = new Date().toISOString();
  const id =
    typeof payload?.id === 'string' && /^[a-z0-9_-]{3,64}$/i.test(payload.id.trim())
      ? payload.id.trim()
      : `vault_${crypto.randomBytes(8).toString('hex')}`;

  const { ciphertextB64, ivB64, authTagB64 } = encryptSecret(secret, key);

  const existing = db.prepare('SELECT id FROM top_secret_vault_entries WHERE id = ?').get(id);
  if (existing) {
    db.prepare(
      `UPDATE top_secret_vault_entries
       SET label = ?, world_id = ?, url = ?, notes = ?, ciphertext_b64 = ?, iv_b64 = ?, auth_tag_b64 = ?, updated_at = ?
       WHERE id = ?`,
    ).run(label, worldId, url, notes, ciphertextB64, ivB64, authTagB64, now, id);
  } else {
    db.prepare(
      `INSERT INTO top_secret_vault_entries
       (id, label, world_id, url, notes, ciphertext_b64, iv_b64, auth_tag_b64, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, label, worldId, url, notes, ciphertextB64, ivB64, authTagB64, actor, now, now);
  }

  return {
    saved: true,
    id,
    label,
    worldId,
    url,
    updatedAt: now,
  };
}

export function revealTopSecretVaultEntry(db, id, actor, options = {}) {
  assertOwner(actor);
  ensureTable(db);
  const key = deriveAesKey(options.env || process.env);
  const cleanId = String(id ?? '').trim();
  if (!cleanId) {
    const err = new Error('id is required');
    err.statusCode = 400;
    throw err;
  }
  const row = db.prepare('SELECT * FROM top_secret_vault_entries WHERE id = ?').get(cleanId);
  if (!row) {
    const err = new Error('Vault entry not found');
    err.statusCode = 404;
    throw err;
  }
  let secret;
  try {
    secret = decryptSecret(row, key);
  } catch {
    const err = new Error('Unable to decrypt vault entry with the current master key');
    err.statusCode = 403;
    throw err;
  }
  return {
    id: row.id,
    label: row.label,
    worldId: row.world_id,
    url: row.url,
    notes: row.notes,
    secret,
    updatedAt: row.updated_at,
  };
}

export function deleteTopSecretVaultEntry(db, id, actor) {
  assertOwner(actor);
  ensureTable(db);
  assertNotKilled(db);
  const cleanId = String(id ?? '').trim();
  if (!cleanId) {
    const err = new Error('id is required');
    err.statusCode = 400;
    throw err;
  }
  const res = db.prepare('DELETE FROM top_secret_vault_entries WHERE id = ?').run(cleanId);
  if (!res.changes) {
    const err = new Error('Vault entry not found');
    err.statusCode = 404;
    throw err;
  }
  return { deleted: true, id: cleanId };
}
