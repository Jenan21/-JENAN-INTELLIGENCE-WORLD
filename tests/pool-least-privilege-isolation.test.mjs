/**
 * Per-Pool Least-Privilege Isolation Verification for JENAN CORE ENGINES.
 *
 * Proves that compromising any single isolated engine worker pool (especially `software:4321`)
 * yields ZERO credentials for any other pool, ZERO Owner Control Authority secrets,
 * ZERO write capability to the immunity ledger, and ZERO AI provider keys — while still
 * enforcing live read-only world quarantine from `immunity.sqlite` (:ro).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEnginesWorkerServer } from '../src/engines/worker-server.mjs';
import { openImmunityStore } from '../src/security/immunity-store.mjs';
import { createWorldImmunity } from '../src/security/world-immunity.mjs';
import { createControlAuthority } from '../src/security/control-authority.mjs';

const OWNER_ID = 'owner-uid';
const MONITOR_ID = 'monitor-uid';
const REVIEWER_ID = 'reviewer-uid';

// Sovereign control-plane secrets (held ONLY by the Sovereign Control Plane, NEVER given to worker pools!)
const CONTROL_OWNER_SECRET = 'c'.repeat(64);
const CONTROL_MONITOR_SECRET = 'm'.repeat(64);
const CONTROL_REVIEWER_SECRET = 'r'.repeat(64);

// Sovereign world tokens used to enroll worlds in immunity.sqlite by the control plane
const SOV_SW_TOKEN = '1'.repeat(64);
const SOV_BIZ_TOKEN = '2'.repeat(64);

// Distinct per-pool world tokens (each pool ONLY knows its own!)
const SW_POOL_TOKEN = 'a'.repeat(64);
const DESIGN_POOL_TOKEN = 'd'.repeat(64);
const BA_POOL_TOKEN = 'b'.repeat(64);
const SPATIAL_POOL_TOKEN = 'p'.repeat(64);

// Distinct per-pool owner bridge secrets
const SW_OWNER_SECRET = 'A'.repeat(64);
const DESIGN_OWNER_SECRET = 'D'.repeat(64);
const BA_OWNER_SECRET = 'B'.repeat(64);
const SPATIAL_OWNER_SECRET = 'P'.repeat(64);

const ENGINE_PERMS = {
  operations: ['engines:catalog', 'engines:execute', 'engines:read'],
};

test('Isolated pools run in production with ZERO control secrets, distinct per-pool tokens/owner secrets, and enforce live read-only quarantine', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'jenan-lp-isolation-'));
  const immunityPath = join(workDir, 'immunity.sqlite');

  // 1. Sovereign Control Plane initializes immunity.sqlite and enrolls worlds with full authority
  const controlDb = openImmunityStore(immunityPath, { production: true });
  const controlAuthority = createControlAuthority({
    ownerUserId: OWNER_ID,
    monitorId: MONITOR_ID,
    reviewerId: REVIEWER_ID,
    ownerSecret: CONTROL_OWNER_SECRET,
    monitorSecret: CONTROL_MONITOR_SECRET,
    reviewerSecret: CONTROL_REVIEWER_SECRET,
  });
  const controlImmunity = createWorldImmunity(controlDb, {
    ownerUserId: OWNER_ID,
    authority: controlAuthority,
    requireVerifiedActors: true,
  });
  controlImmunity.enrollWorld('software', SOV_SW_TOKEN, {
    id: OWNER_ID,
    role: 'SUPER_ADMIN',
    proof: CONTROL_OWNER_SECRET,
  });
  controlImmunity.enrollWorld('business', SOV_BIZ_TOKEN, {
    id: OWNER_ID,
    role: 'SUPER_ADMIN',
    proof: CONTROL_OWNER_SECRET,
  });

  // 2. Launch 4 isolated worker pools in NODE_ENV=production with ZERO immunity control secrets
  //    and distinct per-pool tokens & owner secrets via JENAN_POOL_* env vars!
  const poolSpecs = [
    {
      pool: 'software',
      ownerSecret: SW_OWNER_SECRET,
      tokens: { software: SW_POOL_TOKEN },
      perms: { software: ENGINE_PERMS },
    },
    {
      pool: 'design',
      ownerSecret: DESIGN_OWNER_SECRET,
      tokens: { software: DESIGN_POOL_TOKEN },
      perms: { software: ENGINE_PERMS },
    },
    {
      pool: 'business-analysis',
      ownerSecret: BA_OWNER_SECRET,
      tokens: { business: BA_POOL_TOKEN },
      perms: { business: ENGINE_PERMS },
    },
    {
      pool: 'spatial-maps',
      ownerSecret: SPATIAL_OWNER_SECRET,
      tokens: { business: SPATIAL_POOL_TOKEN },
      perms: { business: ENGINE_PERMS },
    },
  ];

  const workers = poolSpecs.map((spec) =>
    createEnginesWorkerServer({
      dbPath: ':memory:',
      storageRoot: join(workDir, `artifacts-${spec.pool}`),
      sweepIntervalMs: 0,
      env: {
        NODE_ENV: 'production',
        JENAN_ENGINE_POOL: spec.pool,
        JENAN_IMMUNITY_DB_PATH: immunityPath,
        JENAN_WORLD_IMMUNITY_ENFORCE: '1',
        JENAN_INTELLIGENCE_OWNER_USER_ID: OWNER_ID,
        JENAN_POOL_OWNER_SECRET: spec.ownerSecret,
        JENAN_POOL_WORLD_TOKENS_JSON: JSON.stringify(spec.tokens),
        JENAN_POOL_WORLD_PERMISSIONS_JSON: JSON.stringify(spec.perms),
        // Intentionally ZERO JENAN_IMMUNITY_*_CONTROL_SECRET and ZERO AI provider keys!
      },
    }),
  );

  await Promise.all(workers.map((w) => new Promise((r) => w.server.listen(0, '127.0.0.1', r))));
  const urls = Object.fromEntries(
    poolSpecs.map((spec, i) => [spec.pool, `http://127.0.0.1:${workers[i].server.address().port}`]),
  );

  try {
    // 3. Verify honest least-privilege isolation telemetry on /healthz for every pool
    for (let i = 0; i < poolSpecs.length; i += 1) {
      const spec = poolSpecs[i];
      const res = await fetch(`${urls[spec.pool]}/healthz`);
      assert.equal(res.status, 200);
      const health = await res.json();
      assert.equal(health.status, 'ok');
      assert.equal(health.aiKeysPresent, false);
      assert.ok(health.isolation, `Pool ${spec.pool} must report isolation telemetry`);
      assert.equal(health.isolation.mode, 'least-privilege-pool');
      assert.equal(health.isolation.pool, spec.pool);
      assert.deepEqual(health.isolation.engines, workers[i].profile.engines);
      assert.equal(health.isolation.holdsOwnerControlSecrets, false);
      assert.equal(health.isolation.holdsAiKeys, false);
      assert.equal(health.isolation.poolScopedTokens, true);
      assert.equal(health.isolation.immunityMode, 'read-only-verification');
    }

    // 4. Token issued ONLY for software pool is ACCEPTED (200/201) on software and REJECTED (401) on all other pools!
    const swCatalog = await fetch(`${urls.software}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${SW_POOL_TOKEN}` },
    });
    assert.equal(swCatalog.status, 200);
    const swCatalogJson = await swCatalog.json();
    assert.equal(swCatalogJson.pool, 'software');

    const swExec = await fetch(`${urls.software}/api/v1/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_POOL_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'files',
        operation: 'dataFormat',
        payload: { mode: 'cleanLines', text: 'alpha\nalpha\nbeta' },
      }),
    });
    assert.equal(swExec.status, 201);
    const swExecJson = await swExec.json();
    assert.equal(swExecJson.pool, 'software');
    assert.equal(swExecJson.output.output, 'alpha\nbeta');

    for (const otherPool of ['design', 'business-analysis', 'spatial-maps']) {
      const rejected = await fetch(`${urls[otherPool]}/api/v1/engines/catalog`, {
        headers: { authorization: `Bearer ${SW_POOL_TOKEN}` },
      });
      assert.equal(rejected.status, 401, `Software pool token must be rejected (401) on ${otherPool}`);
    }

    // Also verify sovereign token (never given to software pool) is rejected (401) on software pool!
    const sovRejected = await fetch(`${urls.software}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${SOV_SW_TOKEN}` },
    });
    assert.equal(sovRejected.status, 401);

    // Per-pool owner secret isolation: SW_OWNER_SECRET works ONLY on software pool!
    const swOwnerOk = await fetch(`${urls.software}/api/owner/engines/overview`, {
      headers: { authorization: `Bearer ${SW_OWNER_SECRET}` },
    });
    assert.equal(swOwnerOk.status, 200);
    const swOwnerJson = await swOwnerOk.json();
    assert.equal(swOwnerJson.isolation.holdsOwnerControlSecrets, false);
    assert.equal(swOwnerJson.isolation.poolScopedTokens, true);

    for (const otherPool of ['design', 'business-analysis', 'spatial-maps']) {
      const ownerRejected = await fetch(`${urls[otherPool]}/api/owner/engines/overview`, {
        headers: { authorization: `Bearer ${SW_OWNER_SECRET}` },
      });
      assert.equal(ownerRejected.status, 401, `Software owner secret must be rejected (401) on ${otherPool}`);
    }

    // 5. Worker pools reject ALL immunity mutation attempts cleanly (both JS API and raw SQLite write)!
    assert.throws(
      () =>
        workers[0].immunity.quarantine('business', 'SUSPECTED_COMPROMISE', 'tamper-attempt', {
          id: OWNER_ID,
          role: 'SUPER_ADMIN',
        }),
      /Read-only immunity mode/,
    );
    assert.throws(
      () =>
        workers[0].immunity.enrollWorld('rogue', 'z'.repeat(64), {
          id: OWNER_ID,
          role: 'SUPER_ADMIN',
        }),
      /Read-only immunity mode/,
    );
    assert.throws(
      () => workers[0].securityDb.exec("UPDATE immunity_worlds SET mode='ACTIVE' WHERE world='software'"),
      /readonly|read-only/i,
    );

    // 6. Live read-only quarantine enforcement: Sovereign Control Plane quarantines `software` world!
    controlImmunity.quarantine('software', 'SUSPECTED_COMPROMISE', 'lp-quarantine-incident', {
      id: MONITOR_ID,
      role: 'SECURITY_MONITOR',
      proof: CONTROL_MONITOR_SECRET,
    });

    // Software pool & Design pool (both using world `software`) IMMEDIATELY block with 403 even with zero control secrets!
    const swAfterQuarantine = await fetch(`${urls.software}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${SW_POOL_TOKEN}` },
    });
    assert.equal(swAfterQuarantine.status, 403);

    const designAfterQuarantine = await fetch(`${urls.design}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${DESIGN_POOL_TOKEN}` },
    });
    assert.equal(designAfterQuarantine.status, 403);

    // Healthy `business` world continues unaffected on business-analysis & spatial-maps pools!
    const baHealthy = await fetch(`${urls['business-analysis']}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${BA_POOL_TOKEN}` },
    });
    assert.equal(baHealthy.status, 200);

    const spHealthy = await fetch(`${urls['spatial-maps']}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${SPATIAL_POOL_TOKEN}` },
    });
    assert.equal(spHealthy.status, 200);

    // 7. Circuit-open state on `business` fails closed (503) in read-only mode without mutating DB!
    for (let f = 0; f < 4; f += 1) {
      controlImmunity.recordOutcome('business', false, {
        id: MONITOR_ID,
        role: 'SECURITY_MONITOR',
        proof: CONTROL_MONITOR_SECRET,
      });
    }
    const baCircuitOpen = await fetch(`${urls['business-analysis']}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${BA_POOL_TOKEN}` },
    });
    assert.equal(baCircuitOpen.status, 503);
  } finally {
    await Promise.all(workers.map((w) => new Promise((r) => w.server.close(r))));
    workers.forEach((w) => {
      w.db.close();
      if (w.securityDb && w.securityDb !== w.db) w.securityDb.close();
    });
    controlDb.close();
    rmSync(workDir, { recursive: true, force: true });
  }
});

test('Worker pool boots cleanly against a chmod 0400/0500 read-only immunity volume in production and enforces quarantine', async () => {
  const roDir = mkdtempSync(join(tmpdir(), 'jenan-lp-ro-mount-'));
  const immunityPath = join(roDir, 'immunity.sqlite');

  // Seed immunity DB in DELETE journal mode, quarantine `software`, keep `business` active, then lock dir & file read-only!
  const seedDb = openImmunityStore(immunityPath, { production: true });
  const seedAuthority = createControlAuthority({
    ownerUserId: OWNER_ID,
    monitorId: MONITOR_ID,
    reviewerId: REVIEWER_ID,
    ownerSecret: CONTROL_OWNER_SECRET,
    monitorSecret: CONTROL_MONITOR_SECRET,
    reviewerSecret: CONTROL_REVIEWER_SECRET,
  });
  const seedImmunity = createWorldImmunity(seedDb, {
    ownerUserId: OWNER_ID,
    authority: seedAuthority,
    requireVerifiedActors: true,
  });
  seedImmunity.enrollWorld('software', SOV_SW_TOKEN, {
    id: OWNER_ID,
    role: 'SUPER_ADMIN',
    proof: CONTROL_OWNER_SECRET,
  });
  seedImmunity.enrollWorld('business', SOV_BIZ_TOKEN, {
    id: OWNER_ID,
    role: 'SUPER_ADMIN',
    proof: CONTROL_OWNER_SECRET,
  });
  seedImmunity.quarantine('software', 'OWNER_ISOLATION', 'ro-mount-test', {
    id: OWNER_ID,
    role: 'SUPER_ADMIN',
    proof: CONTROL_OWNER_SECRET,
  });
  seedDb.exec('PRAGMA journal_mode = DELETE;');
  seedDb.close();

  chmodSync(immunityPath, 0o400);
  chmodSync(roDir, 0o500);

  const worker = createEnginesWorkerServer({
    dbPath: ':memory:',
    storageRoot: mkdtempSync(join(tmpdir(), 'jenan-lp-ro-art-')),
    sweepIntervalMs: 0,
    env: {
      NODE_ENV: 'production',
      JENAN_ENGINE_POOL: 'business-analysis',
      JENAN_IMMUNITY_DB_PATH: immunityPath,
      JENAN_WORLD_IMMUNITY_ENFORCE: '1',
      JENAN_INTELLIGENCE_OWNER_USER_ID: OWNER_ID,
      JENAN_POOL_OWNER_SECRET: BA_OWNER_SECRET,
      JENAN_POOL_WORLD_TOKENS_JSON: JSON.stringify({ software: SW_POOL_TOKEN, business: BA_POOL_TOKEN }),
      JENAN_POOL_WORLD_PERMISSIONS_JSON: JSON.stringify({ software: ENGINE_PERMS, business: ENGINE_PERMS }),
    },
  });

  await new Promise((r) => worker.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${worker.server.address().port}`;

  try {
    const quarantinedRes = await fetch(`${base}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${SW_POOL_TOKEN}` },
    });
    assert.equal(quarantinedRes.status, 403);

    const activeRes = await fetch(`${base}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${BA_POOL_TOKEN}` },
    });
    assert.equal(activeRes.status, 200);
  } finally {
    await new Promise((r) => worker.server.close(r));
    worker.db.close();
    if (worker.securityDb && worker.securityDb !== worker.db) worker.securityDb.close();
    rmSync(worker.storageRoot, { recursive: true, force: true });
    chmodSync(roDir, 0o700);
    chmodSync(immunityPath, 0o600);
    rmSync(roDir, { recursive: true, force: true });
  }
});

test('Static audit: deploy/docker-compose.isolated-pools.yml has ZERO immunity control secrets and distinct per-pool credentials for all 5 pools', () => {
  const composePath = fileURLToPath(new URL('../deploy/docker-compose.isolated-pools.yml', import.meta.url));
  const composeText = readFileSync(composePath, 'utf8');

  // ZERO references to Owner / Monitor / Reviewer control authority secrets
  for (const forbidden of [
    'JENAN_IMMUNITY_OWNER_CONTROL_SECRET',
    'JENAN_IMMUNITY_MONITOR_CONTROL_SECRET',
    'JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET',
    'JENAN_ENGINES_OWNER_SECRET',
    'JENAN_WORLD_TOKENS_JSON',
    'JENAN_GEMINI_API_KEY',
    'JENAN_OPENAI_API_KEY',
    'JENAN_ANTHROPIC_API_KEY',
  ]) {
    assert.equal(
      composeText.includes(forbidden),
      false,
      `docker-compose.isolated-pools.yml MUST NOT contain ${forbidden}`,
    );
  }

  // Distinct per-pool tokens & owner secrets for ALL 5 isolated pools
  const expectedPools = [
    { service: 'engines-software', prefix: 'JENAN_SOFTWARE_POOL' },
    { service: 'engines-design', prefix: 'JENAN_DESIGN_POOL' },
    { service: 'engines-marketing', prefix: 'JENAN_MARKETING_POOL' },
    { service: 'engines-business-analysis', prefix: 'JENAN_BUSINESS_ANALYSIS_POOL' },
    { service: 'engines-spatial-maps', prefix: 'JENAN_SPATIAL_MAPS_POOL' },
  ];

  for (const { service, prefix } of expectedPools) {
    assert.ok(composeText.includes(`${service}:`), `Missing service ${service}`);
    assert.ok(
      composeText.includes(`JENAN_POOL_WORLD_TOKENS_JSON: "\${${prefix}_WORLD_TOKENS_JSON}"`),
      `${service} must inject distinct ${prefix}_WORLD_TOKENS_JSON`,
    );
    assert.ok(
      composeText.includes(`JENAN_POOL_OWNER_SECRET: "\${${prefix}_OWNER_SECRET}"`),
      `${service} must inject distinct ${prefix}_OWNER_SECRET`,
    );
  }

  // All 5 containers mount immunity ledger read-only (:ro)
  const roMountMatches = composeText.match(/jenan_immunity_ro:\/run\/jenan-immunity:ro/g) ?? [];
  assert.equal(roMountMatches.length, 5, 'All 5 worker pools must mount immunity volume :ro');
});

test('Backwards compatibility: legacy JENAN_WORLD_TOKENS_JSON and explicit control authority report honest isolation telemetry', async () => {
  const workDir = mkdtempSync(join(tmpdir(), 'jenan-lp-legacy-'));
  const immunityPath = join(workDir, 'immunity.sqlite');

  const worker = createEnginesWorkerServer({
    dbPath: ':memory:',
    storageRoot: join(workDir, 'artifacts'),
    sweepIntervalMs: 0,
    env: {
      NODE_ENV: 'production',
      JENAN_ENGINE_POOL: 'software',
      JENAN_IMMUNITY_DB_PATH: immunityPath,
      JENAN_WORLD_IMMUNITY_ENFORCE: '1',
      JENAN_INTELLIGENCE_OWNER_USER_ID: OWNER_ID,
      JENAN_IMMUNITY_MONITOR_ID: MONITOR_ID,
      JENAN_IMMUNITY_REVIEWER_ID: REVIEWER_ID,
      JENAN_IMMUNITY_OWNER_CONTROL_SECRET: CONTROL_OWNER_SECRET,
      JENAN_IMMUNITY_MONITOR_CONTROL_SECRET: CONTROL_MONITOR_SECRET,
      JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET: CONTROL_REVIEWER_SECRET,
      JENAN_ENGINES_OWNER_SECRET: SW_OWNER_SECRET,
      JENAN_WORLD_TOKENS_JSON: JSON.stringify({ software: SW_POOL_TOKEN }),
      JENAN_WORLD_PERMISSIONS_JSON: JSON.stringify({ software: ENGINE_PERMS }),
    },
  });

  await new Promise((r) => worker.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${worker.server.address().port}`;

  try {
    const health = await (await fetch(`${base}/healthz`)).json();
    assert.equal(health.isolation.mode, 'least-privilege-pool');
    assert.equal(health.isolation.pool, 'software');
    assert.equal(health.isolation.holdsOwnerControlSecrets, true);
    assert.equal(health.isolation.holdsAiKeys, false);
    assert.equal(health.isolation.poolScopedTokens, false);
    assert.equal(health.isolation.immunityMode, 'control-authority');

    const ok = await fetch(`${base}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${SW_POOL_TOKEN}` },
    });
    assert.equal(ok.status, 200);
  } finally {
    await new Promise((r) => worker.server.close(r));
    worker.db.close();
    if (worker.securityDb && worker.securityDb !== worker.db) worker.securityDb.close();
    rmSync(workDir, { recursive: true, force: true });
  }
});
