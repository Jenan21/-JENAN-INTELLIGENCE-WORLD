import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  STATE_CHUNK_BYTES, StateVaultError, changeCounter, createStateVaultClient, openSnapshot,
  restoreMissingDatabases, sealSnapshot, snapshotDatabase, startDurableSnapshots, verifySqliteBytes,
} from '../src/persistence/state-vault.mjs';
import { resolveDurableStateConfig, restoreDurableState, attachDurableState } from '../src/persistence/durable-state.mjs';

const MASTER = 'm'.repeat(48);
const BRIDGE = 'b'.repeat(48);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

/** In-memory stand-in for the portal's `/api/intelligence-state` route (same wire protocol). */
function fakePortal({ secret = BRIDGE } = {}) {
  const chunks = new Map();
  const pointers = new Map();
  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(input);
    calls.push(`${init.method ?? 'GET'} ${url.search}`);
    if ((init.headers?.authorization ?? '') !== `Bearer ${secret}`) return new Response('no', { status: 401 });
    const q = url.searchParams;
    const name = q.get('name');
    const method = init.method ?? 'GET';
    if (method === 'PUT') {
      chunks.set(`${name}:${q.get('snapshot')}:${q.get('index')}`, Buffer.from(init.body));
      return new Response(null, { status: 204 });
    }
    if (method === 'POST' && q.get('commit') === '1') {
      const manifest = JSON.parse(init.body);
      const parts = [];
      for (let i = 0; i < manifest.total; i += 1) {
        const part = chunks.get(`${name}:${q.get('snapshot')}:${i}`);
        if (!part) return new Response('missing', { status: 409 });
        parts.push(part);
      }
      const all = Buffer.concat(parts);
      if (all.length !== manifest.bytes || sha(all) !== manifest.sha256) return new Response('bad', { status: 422 });
      pointers.set(name, { snapshot: q.get('snapshot'), ...manifest });
      return new Response(null, { status: 204 });
    }
    if (method === 'GET' && q.get('meta') === '1') {
      const pointer = pointers.get(name);
      return pointer ? Response.json(pointer) : new Response('none', { status: 404 });
    }
    if (method === 'GET') {
      const part = chunks.get(`${name}:${q.get('snapshot')}:${q.get('index')}`);
      return part ? new Response(part) : new Response('none', { status: 404 });
    }
    return new Response('?', { status: 400 });
  };
  return { fetchImpl, chunks, pointers, calls };
}

const sandbox = () => mkdtempSync(join(tmpdir(), 'jenan-vault-test-'));
const liveDb = (rows = 3) => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE t(id INTEGER PRIMARY KEY, v TEXT)');
  for (let i = 0; i < rows; i += 1) db.prepare('INSERT INTO t(v) VALUES (?)').run(`row-${i}`);
  return db;
};

test('sealed snapshots round-trip and bind key, name and integrity', () => {
  const plain = randomBytes(5000);
  const sealed = sealSnapshot(plain, MASTER, 'factory');
  assert.ok(!sealed.includes(plain.subarray(0, 64)), 'ciphertext must not contain plaintext');
  assert.deepEqual(openSnapshot(sealed, MASTER, 'factory'), plain);
  assert.throws(() => openSnapshot(sealed, 'x'.repeat(48), 'factory'), (e) => e.code === 'SNAPSHOT_AUTH_FAILED');
  assert.throws(() => openSnapshot(sealed, MASTER, 'immunity'), (e) => e.code === 'SNAPSHOT_AUTH_FAILED');
  const tampered = Buffer.from(sealed); tampered[tampered.length - 3] ^= 0xff;
  assert.throws(() => openSnapshot(tampered, MASTER, 'factory'), (e) => e.code === 'SNAPSHOT_AUTH_FAILED');
  assert.throws(() => openSnapshot(Buffer.from('nope'), MASTER, 'factory'), (e) => e.code === 'SNAPSHOT_FORMAT_INVALID');
  assert.throws(() => sealSnapshot(plain, 'short', 'factory'), (e) => e.code === 'MASTER_KEY_INVALID');
});

test('a live database yields a consistent, integrity-checked snapshot', () => {
  const db = liveDb(25);
  const bytes = snapshotDatabase(db);
  assert.equal(verifySqliteBytes(bytes), true);
  assert.equal(verifySqliteBytes(Buffer.from('not a database at all')), false);
  db.close();
});

test('client uploads multi-chunk ciphertext, commits atomically and downloads it back verified', async () => {
  const portal = fakePortal();
  const client = createStateVaultClient({ baseUrl: 'https://portal.example', bridgeSecret: BRIDGE, fetchImpl: portal.fetchImpl });
  const sealed = randomBytes(STATE_CHUNK_BYTES * 2 + 12345);
  const uploaded = await client.upload('factory', sealed);
  assert.equal(uploaded.chunks, 3);
  assert.deepEqual(await client.download('factory'), sealed);
  assert.equal(await client.download('immunity'), null);
});

test('an upload that never commits is invisible; the previous snapshot stays authoritative', async () => {
  const portal = fakePortal();
  const client = createStateVaultClient({ baseUrl: 'https://portal.example', bridgeSecret: BRIDGE, fetchImpl: portal.fetchImpl });
  const first = randomBytes(2000);
  await client.upload('factory', first);
  const broken = createStateVaultClient({
    baseUrl: 'https://portal.example', bridgeSecret: BRIDGE,
    fetchImpl: async (url, init) => (init?.method === 'POST' ? new Response('fail', { status: 500 }) : portal.fetchImpl(url, init)),
  });
  await assert.rejects(() => broken.upload('factory', randomBytes(2000)), (e) => e.code === 'UPLOAD_COMMIT_FAILED');
  assert.deepEqual(await client.download('factory'), first);
});

test('the client refuses insecure URLs and weak or wrong credentials', async () => {
  assert.throws(() => createStateVaultClient({ baseUrl: 'http://portal.example', bridgeSecret: BRIDGE }), (e) => e.code === 'VAULT_URL_INSECURE');
  assert.throws(() => createStateVaultClient({ baseUrl: 'https://u:p@portal.example', bridgeSecret: BRIDGE }), (e) => e.code === 'VAULT_URL_INVALID');
  assert.throws(() => createStateVaultClient({ baseUrl: 'https://portal.example', bridgeSecret: 'short' }), (e) => e.code === 'BRIDGE_SECRET_INVALID');
  const portal = fakePortal();
  const wrong = createStateVaultClient({ baseUrl: 'https://portal.example', bridgeSecret: 'w'.repeat(48), fetchImpl: portal.fetchImpl });
  await assert.rejects(() => wrong.upload('factory', randomBytes(10)), StateVaultError);
});

test('restore recovers a missing database, skips a present one, and never installs a bad snapshot', async () => {
  const portal = fakePortal();
  const client = createStateVaultClient({ baseUrl: 'https://portal.example', bridgeSecret: BRIDGE, fetchImpl: portal.fetchImpl });
  const source = liveDb(7);
  await client.upload('factory', sealSnapshot(snapshotDatabase(source), MASTER, 'factory'));
  const dir = sandbox();
  try {
    const factory = join(dir, 'nested', 'factory.sqlite');
    const immunity = join(dir, 'immunity.sqlite');
    const report = await restoreMissingDatabases({ targets: { factory, immunity }, client, masterKey: MASTER });
    assert.equal(report.find((r) => r.name === 'factory').outcome, 'RESTORED');
    assert.equal(report.find((r) => r.name === 'immunity').outcome, 'NO_SNAPSHOT');
    const restored = new DatabaseSync(factory);
    assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM t').get().n, 7);
    restored.close();
    assert.equal((await restoreMissingDatabases({ targets: { factory }, client, masterKey: MASTER }))[0].outcome, 'PRESENT_LOCALLY');

    const other = join(dir, 'other.sqlite');
    const wrongKey = await restoreMissingDatabases({ targets: { factory: other }, client, masterKey: 'z'.repeat(48) });
    assert.equal(wrongKey[0].outcome, 'RESTORE_FAILED');
    assert.equal(existsSync(other), false, 'nothing may be installed when authentication fails');

    await client.upload('immunity', sealSnapshot(Buffer.from('this is not sqlite but is sealed'), MASTER, 'immunity'));
    const corrupt = join(dir, 'immunity-restored.sqlite');
    const bad = await restoreMissingDatabases({ targets: { immunity: corrupt }, client, masterKey: MASTER });
    assert.equal(bad[0].outcome, 'RESTORE_FAILED');
    assert.equal(existsSync(corrupt), false, 'a snapshot that fails SQLite integrity must never be installed');
  } finally { rmSync(dir, { recursive: true, force: true }); source.close(); }
});

test('snapshots upload only when data changed, and flush forces one', async () => {
  const portal = fakePortal();
  const client = createStateVaultClient({ baseUrl: 'https://portal.example', bridgeSecret: BRIDGE, fetchImpl: portal.fetchImpl });
  const db = liveDb(2);
  const results = [];
  const controller = startDurableSnapshots({ databases: { factory: db }, client, masterKey: MASTER, intervalMs: 3_600_000, onResult: (r) => results.push(r) });
  try {
    assert.equal((await controller.runOnce()).length, 1, 'first pass uploads');
    assert.equal((await controller.runOnce()).length, 0, 'unchanged data is not re-uploaded');
    db.prepare('INSERT INTO t(v) VALUES (?)').run('new');
    assert.equal((await controller.runOnce()).length, 1, 'a change triggers an upload');
    assert.equal((await controller.flush()).length, 1, 'flush always uploads');
    assert.ok(results.every((r) => r.ok));
    assert.ok(changeCounter(db) > 0);
  } finally { controller.stop(); db.close(); }
});

test('durable state is opt-in outside production and fails safe without credentials', async () => {
  assert.equal(resolveDurableStateConfig({ NODE_ENV: 'development', JENAN_VAULT_MASTER_KEY: MASTER, JENAN_PORTAL_BRIDGE_SECRET: BRIDGE }), null);
  assert.equal(resolveDurableStateConfig({ NODE_ENV: 'production', JENAN_STATE_VAULT: '0', JENAN_VAULT_MASTER_KEY: MASTER, JENAN_PORTAL_BRIDGE_SECRET: BRIDGE }), null);
  assert.equal(resolveDurableStateConfig({ NODE_ENV: 'production', JENAN_PORTAL_BRIDGE_SECRET: BRIDGE }), null);
  const config = resolveDurableStateConfig({ NODE_ENV: 'production', JENAN_VAULT_MASTER_KEY: MASTER, JENAN_PORTAL_BRIDGE_SECRET: BRIDGE, JENAN_DB_PATH: '/x/f.sqlite', JENAN_IMMUNITY_DB_PATH: '/x/i.sqlite' });
  assert.equal(config.baseUrl, 'https://jenanpro.sa');
  assert.deepEqual(await restoreDurableState({ env: { NODE_ENV: 'development' } }), []);
  assert.equal(attachDurableState({ db: liveDb(), env: { NODE_ENV: 'development' } }), null);
});

test('a portal outage during restore never blocks the host from starting', async () => {
  const dir = sandbox();
  try {
    const report = await restoreDurableState({
      env: { NODE_ENV: 'production', JENAN_VAULT_MASTER_KEY: MASTER, JENAN_PORTAL_BRIDGE_SECRET: BRIDGE, JENAN_DB_PATH: join(dir, 'f.sqlite'), JENAN_IMMUNITY_DB_PATH: join(dir, 'i.sqlite') },
      fetchImpl: async () => { throw new Error('network down'); },
    });
    assert.ok(report.every((r) => r.outcome === 'RESTORE_FAILED'));
    assert.equal(existsSync(join(dir, 'f.sqlite')), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('attached durable state records encrypted backups in the operations ledger', async () => {
  const portal = fakePortal();
  const db = liveDb(1);
  const controller = attachDurableState({
    db, env: { NODE_ENV: 'production', JENAN_VAULT_MASTER_KEY: MASTER, JENAN_PORTAL_BRIDGE_SECRET: BRIDGE },
    fetchImpl: portal.fetchImpl, intervalMs: 3_600_000,
  });
  try {
    await controller.flush();
    const rows = db.prepare("SELECT provider,status,checksum FROM ops_backup_records").all();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].provider, 'portal-state-vault');
    assert.equal(rows[0].status, 'SUCCEEDED');
    assert.match(rows[0].checksum, /^[a-f0-9]{64}$/);
    const stored = [...portal.chunks.values()][0];
    assert.notEqual(stored.subarray(0, 6).toString(), 'SQLite', 'the portal holds ciphertext, never a readable SQLite header');
  } finally { controller.stop(); db.close(); }
});
