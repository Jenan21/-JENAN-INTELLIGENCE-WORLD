/**
 * JENAN INTELLIGENCE WORLD — durable state vault.
 *
 * Why this exists: the Intelligence World runs on a host whose local disk is ephemeral (a free Render web service
 * loses its filesystem on every restart, deploy and idle spin-down). Without this module every provisioned swarm, robot,
 * certification, knowledge entry and revocation would vanish with the container.
 *
 * Design (no new credential is introduced):
 *   - A consistent SQLite snapshot (`VACUUM INTO`) is gzip-compressed and sealed with AES-256-GCM using a key derived
 *     (HKDF-SHA256) from `JENAN_VAULT_MASTER_KEY`, which never leaves this host. The portal therefore only ever stores
 *     opaque ciphertext and can neither read nor forge a snapshot.
 *   - Ciphertext is uploaded in chunks to the JENAN PRO portal (`/api/intelligence-state`), authenticated with the
 *     existing private bridge bearer (`JENAN_PORTAL_BRIDGE_SECRET`), and committed atomically by a final manifest call.
 *   - On boot, `restoreMissingDatabases` pulls the latest committed snapshot, verifies SHA-256 + AES-GCM tag + SQLite
 *     `integrity_check`, and only then moves it into place. Any failure leaves the host starting clean — never half-restored.
 *
 * Nothing here logs a secret, a key or a snapshot byte.
 */
import {
  createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID,
} from 'node:crypto';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';

const MAGIC = Buffer.from('JSV1');
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Binary chunk size sent per request (kept well below the 4.5 MB serverless request limit). */
export const STATE_CHUNK_BYTES = 1_500_000;
export const STATE_NAMES = Object.freeze(['factory', 'immunity']);
const NAME = /^[a-z][a-z0-9-]{1,30}$/;

export class StateVaultError extends Error {
  constructor(code, message) {
    super(message ?? code);
    this.name = 'StateVaultError';
    this.code = code;
  }
}

const sha256Hex = (buffer) => createHash('sha256').update(buffer).digest('hex');

function vaultKey(masterKey) {
  const material = typeof masterKey === 'string' ? masterKey.trim() : '';
  if (material.length < 32) throw new StateVaultError('MASTER_KEY_INVALID', 'JENAN_VAULT_MASTER_KEY must be at least 32 characters');
  return Buffer.from(hkdfSync('sha256', Buffer.from(material, 'utf8'), Buffer.from('jenan-state-vault-v1', 'utf8'), Buffer.from('sqlite-snapshot', 'utf8'), 32));
}

/** gzip + AES-256-GCM. Layout: MAGIC(4) | iv(12) | tag(16) | ciphertext. The snapshot name is bound as AAD. */
export function sealSnapshot(plain, masterKey, name) {
  if (!NAME.test(name)) throw new StateVaultError('NAME_INVALID');
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', vaultKey(masterKey), iv);
  cipher.setAAD(Buffer.from(`jenan-state:${name}`, 'utf8'));
  const body = Buffer.concat([cipher.update(gzipSync(plain, { level: 9 })), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

export function openSnapshot(sealed, masterKey, name) {
  if (!NAME.test(name)) throw new StateVaultError('NAME_INVALID');
  if (!Buffer.isBuffer(sealed) || sealed.length < MAGIC.length + IV_BYTES + TAG_BYTES + 1 || !sealed.subarray(0, 4).equals(MAGIC)) {
    throw new StateVaultError('SNAPSHOT_FORMAT_INVALID');
  }
  try {
    const iv = sealed.subarray(4, 4 + IV_BYTES);
    const tag = sealed.subarray(4 + IV_BYTES, 4 + IV_BYTES + TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', vaultKey(masterKey), iv);
    decipher.setAAD(Buffer.from(`jenan-state:${name}`, 'utf8'));
    decipher.setAuthTag(tag);
    return gunzipSync(Buffer.concat([decipher.update(sealed.subarray(4 + IV_BYTES + TAG_BYTES)), decipher.final()]));
  } catch (error) {
    if (error instanceof StateVaultError) throw error;
    throw new StateVaultError('SNAPSHOT_AUTH_FAILED', 'Snapshot failed authentication (wrong key or tampered data)');
  }
}

/** A transactionally consistent copy of a live database (works in WAL mode and while the server keeps writing). */
export function snapshotDatabase(db) {
  const dir = mkdtempSync(join(tmpdir(), 'jenan-snap-'));
  const file = join(dir, 'snapshot.sqlite');
  try {
    db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
    return readFileSync(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** True when `bytes` is a structurally sound SQLite database. */
export function verifySqliteBytes(bytes) {
  const dir = mkdtempSync(join(tmpdir(), 'jenan-verify-'));
  const file = join(dir, 'candidate.sqlite');
  try {
    writeFileSync(file, bytes);
    const candidate = new DatabaseSync(file);
    try {
      const rows = candidate.prepare('PRAGMA integrity_check').all();
      return rows.length === 1 && Object.values(rows[0])[0] === 'ok';
    } finally {
      candidate.close();
    }
  } catch {
    return false;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function endpoint(baseUrl) {
  let url;
  try { url = new URL(baseUrl); } catch { throw new StateVaultError('VAULT_URL_INVALID'); }
  const local = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new StateVaultError('VAULT_URL_INSECURE', 'State vault URL must be HTTPS');
  if (url.username || url.password || url.search || url.hash) throw new StateVaultError('VAULT_URL_INVALID');
  return `${url.origin}/api/intelligence-state`;
}

/** HTTP client for the portal-side ciphertext store. `fetchImpl` is injectable for tests. */
export function createStateVaultClient({ baseUrl, bridgeSecret, fetchImpl = globalThis.fetch, timeoutMs = 45_000 }) {
  const secret = typeof bridgeSecret === 'string' ? bridgeSecret.trim() : '';
  if (secret.length < 32) throw new StateVaultError('BRIDGE_SECRET_INVALID');
  const url = endpoint(baseUrl);
  const auth = { authorization: `Bearer ${secret}` };
  const call = async (query, init = {}) => {
    const response = await fetchImpl(`${url}?${new URLSearchParams(query)}`, {
      ...init,
      headers: { ...auth, ...(init.headers ?? {}) },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response;
  };

  return {
    /** Uploads a sealed snapshot in chunks, then commits it atomically. Throws on any non-2xx answer. */
    async upload(name, sealed) {
      if (!NAME.test(name)) throw new StateVaultError('NAME_INVALID');
      const snapshot = randomUUID();
      const total = Math.max(1, Math.ceil(sealed.length / STATE_CHUNK_BYTES));
      for (let index = 0; index < total; index += 1) {
        const chunk = sealed.subarray(index * STATE_CHUNK_BYTES, (index + 1) * STATE_CHUNK_BYTES);
        const response = await call({ name, snapshot, index: String(index), total: String(total) }, {
          method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: chunk,
        });
        if (!response.ok) throw new StateVaultError('UPLOAD_CHUNK_FAILED', `chunk ${index + 1}/${total} rejected (${response.status})`);
      }
      const commit = await call({ name, snapshot, commit: '1' }, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ total, bytes: sealed.length, sha256: sha256Hex(sealed) }),
      });
      if (!commit.ok) throw new StateVaultError('UPLOAD_COMMIT_FAILED', `commit rejected (${commit.status})`);
      return { snapshot, chunks: total, bytes: sealed.length, sha256: sha256Hex(sealed) };
    },

    /** Returns the sealed bytes of the latest committed snapshot, or null when none exists. */
    async download(name) {
      if (!NAME.test(name)) throw new StateVaultError('NAME_INVALID');
      const metaResponse = await call({ name, meta: '1' });
      if (metaResponse.status === 404) return null;
      if (!metaResponse.ok) throw new StateVaultError('DOWNLOAD_META_FAILED', `meta rejected (${metaResponse.status})`);
      const meta = await metaResponse.json();
      if (!meta?.snapshot || !Number.isInteger(meta.total) || meta.total < 1 || meta.total > 4096 || !/^[a-f0-9]{64}$/.test(String(meta.sha256))) {
        throw new StateVaultError('DOWNLOAD_META_INVALID');
      }
      const parts = [];
      for (let index = 0; index < meta.total; index += 1) {
        const response = await call({ name, snapshot: meta.snapshot, index: String(index) });
        if (!response.ok) throw new StateVaultError('DOWNLOAD_CHUNK_FAILED', `chunk ${index + 1}/${meta.total} rejected (${response.status})`);
        parts.push(Buffer.from(await response.arrayBuffer()));
      }
      const sealed = Buffer.concat(parts);
      if (sealed.length !== meta.bytes || sha256Hex(sealed) !== meta.sha256) throw new StateVaultError('DOWNLOAD_CHECKSUM_MISMATCH');
      return sealed;
    },
  };
}

/**
 * Restores every named database whose file is missing. Never throws: a failed restore is reported and the host starts
 * clean (the auto-provisioning step then rebuilds the deterministic base).
 */
export async function restoreMissingDatabases({ targets, client, masterKey, log = () => {} }) {
  const report = [];
  for (const [name, file] of Object.entries(targets)) {
    if (existsSync(file)) { report.push({ name, outcome: 'PRESENT_LOCALLY' }); continue; }
    try {
      const sealed = await client.download(name);
      if (!sealed) { report.push({ name, outcome: 'NO_SNAPSHOT' }); continue; }
      const plain = openSnapshot(sealed, masterKey, name);
      if (!verifySqliteBytes(plain)) throw new StateVaultError('SNAPSHOT_INTEGRITY_FAILED');
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
      const staging = `${file}.restoring`;
      writeFileSync(staging, plain, { mode: 0o600 });
      try { chmodSync(staging, 0o600); } catch { /* non-POSIX */ }
      for (const suffix of ['-wal', '-shm']) rmSync(`${file}${suffix}`, { force: true });
      renameSync(staging, file);
      try { chmodSync(file, 0o600); } catch { /* non-POSIX */ }
      report.push({ name, outcome: 'RESTORED', bytes: plain.length });
    } catch (error) {
      report.push({ name, outcome: 'RESTORE_FAILED', code: error?.code ?? error?.name ?? 'ERROR' });
    }
  }
  log(report);
  return report;
}

/** Number of rows this connection has changed so far; cheap "has anything been written?" signal. */
export const changeCounter = (db) => Number(db.prepare('SELECT total_changes() AS n').get().n);

/**
 * Periodically (and on shutdown) seals + uploads each database that changed since its last successful upload.
 * `onResult({ name, ok, ... })` lets the caller write audit/ops records without this module knowing about them.
 */
export function startDurableSnapshots({
  databases, client, masterKey, intervalMs = 120_000, onResult = () => {}, now = () => Date.now(),
}) {
  const lastUploaded = new Map();
  let running = null;
  let stopped = false;

  async function runOnce({ force = false } = {}) {
    if (running) return running;
    running = (async () => {
      const outcomes = [];
      for (const [name, db] of Object.entries(databases)) {
        let counter;
        try { counter = changeCounter(db); } catch { continue; }
        if (!force && lastUploaded.get(name) === counter) continue;
        const startedAt = now();
        try {
          const sealed = sealSnapshot(snapshotDatabase(db), masterKey, name);
          const uploaded = await client.upload(name, sealed);
          lastUploaded.set(name, counter);
          const result = { name, ok: true, ...uploaded, durationMs: now() - startedAt };
          outcomes.push(result); onResult(result);
        } catch (error) {
          const result = { name, ok: false, code: error?.code ?? error?.name ?? 'ERROR', durationMs: now() - startedAt };
          outcomes.push(result); onResult(result);
        }
      }
      return outcomes;
    })().finally(() => { running = null; });
    return running;
  }

  const timer = setInterval(() => { if (!stopped) void runOnce(); }, intervalMs);
  timer.unref?.();
  return {
    runOnce,
    async flush() { return runOnce({ force: true }); },
    stop() { stopped = true; clearInterval(timer); },
  };
}
