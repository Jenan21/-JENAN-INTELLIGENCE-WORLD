import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer } from '../src/server.mjs';
import { listAudit, openStore } from '../src/core.mjs';
import { generateKey } from '../src/security/crypto-envelope.mjs';
import {
  OWNER_PASSWORD_ALGORITHM,
  hashOwnerPassword,
  verifyOwnerPasswordHash,
} from '../src/security/owner-password-vault.mjs';

const secret = () => randomBytes(32).toString('hex');

async function startTestServer(opts = {}) {
  const db = openStore(':memory:');
  const ownerSecret = secret();
  const reviewerSecret = secret();
  const portalSecret = secret();
  const businessKey = secret();
  const { server, securityDb } = createServer({
    db,
    ownerSecret,
    reviewerSecret,
    portalSecret,
    worldTokensJSON: JSON.stringify({ business: businessKey }),
    secureCookie: false,
    ...opts,
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    base: `http://127.0.0.1:${address.port}`,
    portalSecret,
    businessKey,
    db,
    securityDb,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}

test('owner password vault hashes irreversibly with scrypt and verifies cleanly', () => {
  const pwd = 'VaultBootstrap#2026!';
  const hash = hashOwnerPassword(pwd);
  assert.ok(hash.startsWith(`${OWNER_PASSWORD_ALGORITHM}$`));
  assert.ok(!hash.includes(pwd));
  assert.equal(verifyOwnerPasswordHash(hash, pwd), true);
  assert.equal(verifyOwnerPasswordHash(hash, 'WrongPassword#2026!'), false);
});

test('owner password bridge enforces portal auth, actor checks, AES-256-GCM at rest, rotation and lockout', { timeout: 20000 }, async () => {
  let now = Date.parse('2026-11-25T10:00:00.000Z');
  const ownerUserId = 'usr_owner_super_admin_001';
  const initialPassword = 'InitialOwnerPass#2026!';
  const rotatedPassword = 'RotatedOwnerPass#2027$';
  const secondRotation = 'SecondOwnerPass#2028%';
  const encryptionEnv = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ 'vault-k1': generateKey() }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'vault-k1',
  };

  const ctx = await startTestServer({
    ownerUserId,
    ownerPasswordHash: hashOwnerPassword(initialPassword),
    encryptionEnv,
    ownerPasswordLockoutMs: 60_000,
    ownerPasswordClock: () => now,
  });

  try {
    const authHeader = { authorization: `Bearer ${ctx.portalSecret}` };
    const post = (path, body, headers = authHeader) =>
      fetch(ctx.base + path, {
        method: 'POST',
        redirect: 'error',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });

    // 1. World token or missing token must never reach owner password routes
    assert.equal((await fetch(ctx.base + '/api/bridge/owner/password/status')).status, 401);
    assert.equal(
      (await fetch(ctx.base + '/api/bridge/owner/password/status', {
        headers: { authorization: `Bearer ${ctx.businessKey}` },
      })).status,
      401,
    );
    assert.equal(
      (await fetch(ctx.base + '/api/bridge/owner/password/status', {
        method: 'POST',
        headers: authHeader,
      })).status,
      405,
    );

    // 2. Initial status reports env_hash bootstrap truthfully
    const initialStatusRes = await fetch(ctx.base + '/api/bridge/owner/password/status', { headers: authHeader });
    assert.equal(initialStatusRes.status, 200);
    const initialStatus = await initialStatusRes.json();
    assert.deepEqual(initialStatus, {
      ownerId: ownerUserId,
      configured: true,
      source: 'env_hash',
      algorithm: OWNER_PASSWORD_ALGORITHM,
      irreversible: true,
      encryptedAtRest: false,
      version: 0,
      updatedAt: null,
      locked: false,
      failedAttempts: 0,
    });

    // 3. Mismatched owner or non-SUPER_ADMIN actor rejected with 403
    assert.equal(
      (await post('/api/bridge/owner/password/verify', {
        actor: { id: 'other_super_admin', role: 'SUPER_ADMIN' },
        password: initialPassword,
      })).status,
      403,
    );
    assert.equal(
      (await post('/api/bridge/owner/password/verify', {
        actor: { id: ownerUserId, role: 'ADMIN' },
        password: initialPassword,
      })).status,
      403,
    );

    // 4. Verify initial bootstrap password succeeds
    const verifyBoot = await post('/api/bridge/owner/password/verify', {
      actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
      password: initialPassword,
    });
    assert.equal(verifyBoot.status, 200);
    assert.equal((await verifyBoot.json()).verified, true);

    // 5. Reject weak or unchanged password on rotation (400)
    assert.equal(
      (await post('/api/bridge/owner/password/set', {
        actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
        currentPassword: initialPassword,
        password: 'weak',
        requireCurrentPassword: true,
      })).status,
      400,
    );
    assert.equal(
      (await post('/api/bridge/owner/password/set', {
        actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
        currentPassword: initialPassword,
        password: initialPassword,
        requireCurrentPassword: true,
      })).status,
      400,
    );

    // 6. Rotate password into encrypted SQLite vault (v1)
    const rotate1 = await post('/api/bridge/owner/password/set', {
      actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
      currentPassword: initialPassword,
      password: rotatedPassword,
      requireCurrentPassword: true,
    });
    assert.equal(rotate1.status, 200);
    const rotate1Text = await rotate1.text();
    assert.ok(!rotate1Text.includes(initialPassword));
    assert.ok(!rotate1Text.includes(rotatedPassword));
    const rotate1Json = JSON.parse(rotate1Text);
    assert.deepEqual(rotate1Json, {
      ok: true,
      ownerId: ownerUserId,
      algorithm: OWNER_PASSWORD_ALGORITHM,
      version: 1,
      irreversible: true,
      encryptedAtRest: true,
      updatedAt: '2026-11-25T10:00:00.000Z',
    });

    // Verify SQLite row is AES-256-GCM sealed and contains zero plaintext
    const row = ctx.securityDb.prepare('SELECT stored_payload, encrypted_at_rest, version FROM owner_password_vault WHERE owner_id=?').get(ownerUserId);
    assert.equal(row.encrypted_at_rest, 1);
    assert.equal(row.version, 1);
    assert.ok(!row.stored_payload.includes(rotatedPassword));
    assert.ok(!row.stored_payload.includes(OWNER_PASSWORD_ALGORITHM));
    const parsedEnvelope = JSON.parse(row.stored_payload);
    assert.equal(parsedEnvelope.alg, 'A256GCM');
    assert.equal(parsedEnvelope.kid, 'vault-k1');

    // 7. Old bootstrap password is permanently invalidated; new password verifies
    assert.equal(
      (await post('/api/bridge/owner/password/verify', {
        actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
        password: initialPassword,
      })).status,
      401,
    );
    const verifyRotated = await post('/api/bridge/owner/password/verify', {
      actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
      password: rotatedPassword,
    });
    assert.equal(verifyRotated.status, 200);
    assert.equal((await verifyRotated.json()).verified, true);

    // 8. Second rotation increments version to v2
    now += 5_000;
    const rotate2 = await post('/api/bridge/owner/password/set', {
      actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
      currentPassword: rotatedPassword,
      password: secondRotation,
      requireCurrentPassword: true,
    });
    assert.equal(rotate2.status, 200);
    assert.equal((await rotate2.json()).version, 2);

    // 9. Five consecutive failures lock the vault (429), even if valid password is tried during lock
    for (let i = 1; i <= 4; i += 1) {
      const res = await post('/api/bridge/owner/password/verify', {
        actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
        password: `BadAttempt#${i}2026!`,
      });
      assert.equal(res.status, 401);
    }
    const fifth = await post('/api/bridge/owner/password/verify', {
      actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
      password: 'BadAttempt#52026!',
    });
    assert.equal(fifth.status, 429);

    const lockedValid = await post('/api/bridge/owner/password/verify', {
      actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
      password: secondRotation,
    });
    assert.equal(lockedValid.status, 429);

    const lockedStatus = await (await fetch(ctx.base + '/api/bridge/owner/password/status', { headers: authHeader })).json();
    assert.equal(lockedStatus.locked, true);
    assert.equal(lockedStatus.failedAttempts, 5);
    assert.equal(lockedStatus.source, 'vault_db');

    // 10. After lockout window expires, valid password succeeds and resets counter
    now += 61_000;
    const recovered = await post('/api/bridge/owner/password/verify', {
      actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
      password: secondRotation,
    });
    assert.equal(recovered.status, 200);
    const unlockedStatus = await (await fetch(ctx.base + '/api/bridge/owner/password/status', { headers: authHeader })).json();
    assert.equal(unlockedStatus.locked, false);
    assert.equal(unlockedStatus.failedAttempts, 0);

    // 11. Audit records contain zero password plaintext or hashes
    const auditJson = JSON.stringify(listAudit(ctx.db));
    assert.ok(auditJson.includes('owner.password_rotated'));
    assert.ok(!auditJson.includes(initialPassword));
    assert.ok(!auditJson.includes(rotatedPassword));
    assert.ok(!auditJson.includes(secondRotation));
  } finally {
    await ctx.close();
  }
});

test('owner password vault fails closed when JENAN_ENCRYPTION=on has no keyring', { timeout: 15000 }, async () => {
  const ownerUserId = 'usr_owner_super_admin_002';
  const initialPassword = 'FailClosedInit#2026!';
  const ctx = await startTestServer({
    ownerUserId,
    ownerPasswordHash: hashOwnerPassword(initialPassword),
    encryptionEnv: { JENAN_ENCRYPTION: 'on' },
  });
  try {
    const res = await fetch(ctx.base + '/api/bridge/owner/password/set', {
      method: 'POST',
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ctx.portalSecret}`,
      },
      body: JSON.stringify({
        actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
        currentPassword: initialPassword,
        password: 'NewEncryptedPass#2027!',
        requireCurrentPassword: true,
      }),
    });
    assert.equal(res.status, 503);
  } finally {
    await ctx.close();
  }
});

test('owner:hash-password CLI refuses argv secrets, rejects weak input, and emits verifiable scrypt hash via stdin', { timeout: 15000 }, () => {
  const scriptPath = fileURLToPath(new URL('../scripts/hash-owner-password.mjs', import.meta.url));
  assert.throws(
    () => execFileSync(process.execPath, [scriptPath, 'ArgSecret#2026!'], { encoding: 'utf8', stdio: 'pipe' }),
    (err) => err?.status === 2 && /Refused: do not pass passwords/.test(String(err?.stderr ?? err?.message)),
  );
  assert.throws(
    () => execFileSync(process.execPath, [scriptPath], { input: 'weak\n', encoding: 'utf8', stdio: 'pipe' }),
    (err) => err?.status === 1 && !String(err?.stderr ?? '').includes('weak'),
  );
  const strong = 'CliBootstrapPass#2026!';
  const out = execFileSync(process.execPath, [scriptPath], {
    input: `${strong}\n`,
    encoding: 'utf8',
    stdio: 'pipe',
  }).trim();
  assert.ok(out.startsWith(`${OWNER_PASSWORD_ALGORITHM}$`));
  assert.ok(!out.includes(strong));
  assert.equal(verifyOwnerPasswordHash(out, strong), true);
});

test('first-time unconfigured vault returns 404 on verify, accepts one-time setup with requireCurrentPassword:false, then blocks repeat setup', { timeout: 15000 }, async () => {
  const ownerUserId = 'usr_owner_first_time_001';
  const firstPassword = 'FirstPortalPassword#2027!';
  const secondPassword = 'SecondPortalPassword#2028$';
  const ctx = await startTestServer({ ownerUserId });
  try {
    const authHeader = { authorization: `Bearer ${ctx.portalSecret}`, 'content-type': 'application/json' };
    const statusBefore = await (await fetch(ctx.base + '/api/bridge/owner/password/status', {
      headers: { authorization: `Bearer ${ctx.portalSecret}` },
    })).json();
    assert.equal(statusBefore.configured, false);
    assert.equal(statusBefore.source, 'none');

    // Unconfigured verify returns 404 (not 401) so Business World falls through cleanly without lockout
    const unconfiguredVerify = await fetch(ctx.base + '/api/bridge/owner/password/verify', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ actor: { id: ownerUserId, role: 'SUPER_ADMIN' }, password: firstPassword }),
    });
    assert.equal(unconfiguredVerify.status, 404);
    assert.equal((await unconfiguredVerify.json()).configured, false);

    // One-time setup from Business World first-time entry succeeds
    const setupRes = await fetch(ctx.base + '/api/bridge/owner/password/set', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
        password: firstPassword,
        requireCurrentPassword: false,
      }),
    });
    assert.equal(setupRes.status, 200);
    assert.equal((await setupRes.json()).version, 1);

    // Repeat setup without currentPassword MUST be rejected once configured (401)
    const repeatSetup = await fetch(ctx.base + '/api/bridge/owner/password/set', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
        password: secondPassword,
        requireCurrentPassword: false,
      }),
    });
    assert.equal(repeatSetup.status, 401);

    // Verify now succeeds with firstPassword
    const verifyOk = await fetch(ctx.base + '/api/bridge/owner/password/verify', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({ actor: { id: ownerUserId, role: 'SUPER_ADMIN' }, password: firstPassword }),
    });
    assert.equal(verifyOk.status, 200);
    assert.equal((await verifyOk.json()).verified, true);
  } finally {
    await ctx.close();
  }
});

