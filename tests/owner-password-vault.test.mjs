import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { generateKey, EnvelopeError } from '../src/security/crypto-envelope.mjs';
import {
  OWNER_PASSWORD_ALGORITHM,
  ensureOwnerPasswordSchema,
  getOwnerPasswordStatus,
  hashOwnerPassword,
  setOwnerPassword,
  verifyOwnerPassword,
  verifyOwnerPasswordHash,
} from '../src/security/owner-password.mjs';

const secret = () => randomBytes(32).toString('hex');
const OWNER = { id: 'owner-vault-001', role: 'SUPER_ADMIN' };
const SAMPLE_PASS = 'JenanVault#2026!';
const SAMPLE_PASS_2 = 'RotatedVault#2027$';

test('owner password vault hashes irreversibly on entry, never writes plaintext to SQLite, and enforces 5-attempt lockout', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jenan-owner-vault-'));
  const dbPath = join(dir, 'vault.sqlite');
  const db = openStore(dbPath);
  try {
    ensureOwnerPasswordSchema(db);
    // Weak passwords are rejected
    assert.throws(() => setOwnerPassword(db, { ownerId: OWNER.id, password: 'short', actor: OWNER }));
    assert.throws(() => setOwnerPassword(db, { ownerId: OWNER.id, password: 'alllowercase1234', actor: OWNER }));
    assert.throws(() => setOwnerPassword(db, { ownerId: OWNER.id, password: SAMPLE_PASS, actor: { id: 'x', role: 'ADMIN' } }));

    const reg = setOwnerPassword(db, { ownerId: OWNER.id, password: SAMPLE_PASS, actor: OWNER });
    assert.equal(reg.ok, true);
    assert.equal(reg.algorithm, OWNER_PASSWORD_ALGORITHM);
    assert.equal(reg.irreversible, true);
    assert.equal(reg.version, 1);
    assert.equal(JSON.stringify(reg).includes(SAMPLE_PASS), false);

    // Status exposes metadata only, never password or hash
    const status = getOwnerPasswordStatus(db, OWNER.id);
    assert.equal(status.configured, true);
    assert.equal(status.source, 'vault_db');
    assert.equal(status.irreversible, true);
    assert.equal(JSON.stringify(status).includes(SAMPLE_PASS), false);
    assert.equal(JSON.stringify(status).includes('jenan-scrypt-v1$'), false);

    // Verify valid password succeeds
    const ok = verifyOwnerPassword(db, { ownerId: OWNER.id, password: SAMPLE_PASS });
    assert.equal(ok.verified, true);
    assert.equal(ok.source, 'vault_db');

    // Enforce brute-force lockout after 5 wrong attempts
    const t0 = Date.now();
    for (let i = 1; i <= 4; i += 1) {
      const bad = verifyOwnerPassword(db, { ownerId: OWNER.id, password: `WrongPass!${i}` }, { nowMs: t0 });
      assert.equal(bad.verified, false);
      assert.equal(bad.locked, false);
      assert.equal(bad.remainingAttempts, 5 - i);
    }
    const fifth = verifyOwnerPassword(db, { ownerId: OWNER.id, password: 'WrongPass!5' }, { nowMs: t0 });
    assert.equal(fifth.verified, false);
    assert.equal(fifth.locked, true);
    assert.ok(fifth.retryAfterSeconds > 0);

    // Even the correct password is blocked while locked
    const duringLock = verifyOwnerPassword(db, { ownerId: OWNER.id, password: SAMPLE_PASS }, { nowMs: t0 + 1000 });
    assert.equal(duringLock.verified, false);
    assert.equal(duringLock.locked, true);

    db.close();
    // Raw SQLite file MUST NOT contain plaintext password anywhere
    const rawBytes = readFileSync(dbPath);
    assert.equal(rawBytes.includes(SAMPLE_PASS), false);
  } finally {
    try { db.close(); } catch { /* closed */ }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('owner password vault double-seals scrypt hash with AES-256-GCM when JENAN_ENCRYPTION=on and fails closed without key', () => {
  const db = openStore(':memory:');
  const k1 = generateKey();
  const encEnv = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ 'vault-k1': k1 }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'vault-k1',
  };
  try {
    ensureOwnerPasswordSchema(db);
    const res = setOwnerPassword(db, { ownerId: OWNER.id, password: SAMPLE_PASS, actor: OWNER }, { env: encEnv });
    assert.equal(res.encryptedAtRest, true);

    const stored = db.prepare('SELECT password_hash, encrypted_at_rest FROM owner_credentials WHERE owner_id=?').get(OWNER.id);
    assert.equal(stored.encrypted_at_rest, 1);
    assert.ok(stored.password_hash.startsWith('JENAN_ENC_V1:'));
    assert.equal(stored.password_hash.includes(SAMPLE_PASS), false);
    assert.equal(stored.password_hash.includes('jenan-scrypt-v1$'), false);

    // Fails closed if key ring is missing
    assert.throws(
      () => verifyOwnerPassword(db, { ownerId: OWNER.id, password: SAMPLE_PASS }, { env: {} }),
      (err) => err instanceof EnvelopeError && err.code === 'KEY_UNAVAILABLE',
    );

    // Succeeds with valid key ring
    const verified = verifyOwnerPassword(db, { ownerId: OWNER.id, password: SAMPLE_PASS }, { env: encEnv });
    assert.equal(verified.verified, true);
  } finally {
    db.close();
  }
});

test('HTTP server supports immediate encryption on entry, vault login, bridge verify, and hides GET / in production', async () => {
  const db = openStore(':memory:');
  const ownerSecret = secret();
  const reviewerSecret = secret();
  const portalSecret = secret();
  const bizSecret = secret();
  const envHash = hashOwnerPassword(SAMPLE_PASS);
  assert.equal(verifyOwnerPasswordHash(envHash, SAMPLE_PASS), true);

  const { server } = createServer({
    db,
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId: OWNER.id,
    worldTokensJSON: JSON.stringify({ business: bizSecret }),
    secureCookie: false,
    env: { JENAN_OWNER_PASSWORD_HASH: envHash },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // 1. Login directly with vaulted env password
    const loginRes = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ secret: SAMPLE_PASS }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

    // 2. Rotate password from inside Intelligence World -> immediately hashed irreversibly
    const rotateRes = await fetch(`${base}/api/admin/owner-password`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json', cookie },
      body: JSON.stringify({ password: SAMPLE_PASS_2 }),
    });
    assert.equal(rotateRes.status, 200);
    const rotatedBody = await rotateRes.json();
    assert.equal(rotatedBody.ok, true);
    assert.equal(rotatedBody.irreversible, true);
    assert.equal(JSON.stringify(rotatedBody).includes(SAMPLE_PASS_2), false);

    // 3. Server-to-server BFF verification over bridge accepts new password and rejects old one
    const verifyGood = await fetch(`${base}/api/bridge/owner/password/verify`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: OWNER, password: SAMPLE_PASS_2 }),
    });
    assert.equal(verifyGood.status, 200);
    assert.equal((await verifyGood.json()).verified, true);

    const verifyOld = await fetch(`${base}/api/bridge/owner/password/verify`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: OWNER, password: SAMPLE_PASS }),
    });
    assert.equal(verifyOld.status, 401);

    // 4. Bridge rotation with requireCurrentPassword rejects wrong currentPassword (401) and accepts valid currentPassword (200)
    const SAMPLE_PASS_3 = 'RotatedAgain#2028%';
    const badRotate = await fetch(`${base}/api/bridge/owner/password/set`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: OWNER,
        currentPassword: 'Wrong-Current-Password!9',
        password: SAMPLE_PASS_3,
        requireCurrentPassword: true,
      }),
    });
    assert.equal(badRotate.status, 401);

    const goodRotate = await fetch(`${base}/api/bridge/owner/password/set`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: OWNER,
        currentPassword: SAMPLE_PASS_2,
        password: SAMPLE_PASS_3,
        requireCurrentPassword: true,
      }),
    });
    assert.equal(goodRotate.status, 200);
    const goodRotateBody = await goodRotate.json();
    assert.equal(goodRotateBody.ok, true);
    assert.equal(goodRotateBody.irreversible, true);
    assert.equal(JSON.stringify(goodRotateBody).includes(SAMPLE_PASS_3), false);

    // Verify new rotated password succeeds and previous password is immediately invalidated
    const verifyThird = await fetch(`${base}/api/bridge/owner/password/verify`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: OWNER, password: SAMPLE_PASS_3 }),
    });
    assert.equal(verifyThird.status, 200);

    const verifySecond = await fetch(`${base}/api/bridge/owner/password/verify`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: OWNER, password: SAMPLE_PASS_2 }),
    });
    assert.equal(verifySecond.status, 401);

    // 5. Non-owner / mismatched actor is rejected (403)
    const badActor = await fetch(`${base}/api/bridge/owner/password/verify`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: { id: 'someone-else', role: 'SUPER_ADMIN' }, password: SAMPLE_PASS_3 }),
    });
    assert.equal(badActor.status, 403);
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }

  // 5. Production mode disables GET / HTML dashboard completely (404)
  const prodDb = openStore(':memory:');
  const { server: prodServer } = createServer({
    db: prodDb,
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId: OWNER.id,
    worldTokensJSON: JSON.stringify({ business: bizSecret }),
    disableLegacyOwnerAuth: true,
  });
  await new Promise((r) => prodServer.listen(0, '127.0.0.1', r));
  try {
    const rootRes = await fetch(`http://127.0.0.1:${prodServer.address().port}/`);
    assert.equal(rootRes.status, 404);
  } finally {
    await new Promise((r) => prodServer.close(r));
    prodDb.close();
  }
});
