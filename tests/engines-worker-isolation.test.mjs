import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createEnginesWorkerServer } from '../src/engines/worker-server.mjs';
import { purgeExpiredEngineArtifacts } from '../src/engines/engine-gateway.mjs';
import { createWorldImmunity, ensureWorldImmunitySchema } from '../src/security/world-immunity.mjs';

const OWNER_BRIDGE_SECRET = 'e'.repeat(64);
const SW_TOKEN = 's'.repeat(64);
const MKT_TOKEN = 'm'.repeat(64);

test('Isolated Engines Worker strictly blocks ALL Intelligence World sovereign routes (404) while serving multi-world engines', async () => {
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-isolated-worker-'));
  const immunityDb = new DatabaseSync(':memory:');
  ensureWorldImmunitySchema(immunityDb);

  const { server, db } = createEnginesWorkerServer({
    dbPath: ':memory:',
    immunityDb,
    storageRoot,
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: true,
    artifactTtlMs: 60_000,
    sweepIntervalMs: 0,
    worldTokensJSON: JSON.stringify({ software: SW_TOKEN, marketing: MKT_TOKEN }),
    worldPermissions: {
      software: { operations: ['engines:catalog', 'engines:execute', 'engines:read'] },
      marketing: { operations: ['engines:catalog', 'engines:execute', 'engines:read'] },
    },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Health endpoint confirms hard vault isolation & zero AI keys
    const health = await (await fetch(`${base}/healthz`)).json();
    assert.equal(health.status, 'ok');
    assert.equal(health.isolatedFromIntelligenceVault, true);
    assert.equal(health.vaultRoutesExposed, false);
    assert.equal(health.aiKeysPresent, false);

    // 2. Sovereign Intelligence World routes MUST ALL return 404!
    for (const sovereignPath of [
      '/api/login',
      '/api/admin/overview',
      '/api/bridge/owner/overview',
      '/api/bridge/owner/password/status',
      '/api/bridge/owner/pilot-trio',
      '/api/bridge/owner/academy/classifications',
      '/api/bridge/orders',
      '/api/bridge/results',
    ]) {
      const res = await fetch(`${base}${sovereignPath}`, {
        headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}` },
      });
      assert.equal(res.status, 404, `Expected 404 for sovereign path ${sovereignPath}`);
    }

    // 3. Owner overview on isolated worker returns full 28-engine catalog & metrics
    const ovRes = await fetch(`${base}/api/owner/engines/overview`, {
      headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}` },
    });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.isolatedFromIntelligenceVault, true);
    assert.equal(ov.catalog.totalEngines, 29);

    // 4. Software World executes PDF textToPdf and downloads with ?consume=1 (stateless wipe-on-download!)
    const swExec = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'pdf',
        operation: 'textToPdf',
        payload: { title: 'ملف مؤقت معزول', text: 'معالجة معزولة في ورشة المحركات بدون بيانات عملاء.' },
      }),
    });
    assert.equal(swExec.status, 201);
    const swBody = await swExec.json();
    assert.equal(swBody.artifacts.length, 1);
    const { artifactId, fileName } = swBody.artifacts[0];

    // Marketing world CANNOT steal Software world's artifact (403)
    const steal = await fetch(`${base}/api/engines/artifacts/${artifactId}/${fileName}`, {
      headers: { authorization: `Bearer ${MKT_TOKEN}` },
    });
    assert.equal(steal.status, 403);

    // Software world downloads with ?consume=1 -> succeeds AND wipes scratch file immediately!
    const consumed = await fetch(`${base}/api/engines/artifacts/${artifactId}/${fileName}?consume=1`, {
      headers: { authorization: `Bearer ${SW_TOKEN}` },
    });
    assert.equal(consumed.status, 200);
    assert.equal(consumed.headers.get('x-jenan-consumed'), 'true');
    const pdfBuf = Buffer.from(await consumed.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString(), '%PDF-');

    // Second download of consumed artifact MUST return 404 (wiped!)
    const afterConsume = await fetch(`${base}/api/engines/artifacts/${artifactId}/${fileName}`, {
      headers: { authorization: `Bearer ${SW_TOKEN}` },
    });
    assert.equal(afterConsume.status, 404);

    // 5. Quarantine of Software world immediately cuts off worker access while Marketing world continues!
    const immunity = createWorldImmunity(immunityDb, { ownerUserId: 'owner-uid' });
    immunity.quarantine('software', 'SUSPECTED_COMPROMISE', 'worker-quarantine-test', {
      id: 'trusted-monitor',
      role: 'SECURITY_MONITOR',
    });

    const swBlocked = await fetch(`${base}/api/engines/catalog`, {
      headers: { authorization: `Bearer ${SW_TOKEN}` },
    });
    assert.equal(swBlocked.status, 401);

    const mktHealthy = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${MKT_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'web',
        operation: 'generateLandingPage',
        payload: {
          language: 'ar',
          brandName: 'جنان للتسويق',
          title: 'صفحة هبوط معزولة لعالم التسويق الإعلاني',
          metaDescription: 'توليد صفحات هبوط عربية متجاوبة متوافقة مع CSP من ورشة المحركات المعزولة.',
        },
      }),
    });
    assert.equal(mktHealthy.status, 201);
    const mktBody = await mktHealthy.json();
    assert.equal(mktBody.artifacts.length, 4);

    // 6. TTL purge wipes expired artifacts cleanly from disk & SQLite
    const purged = purgeExpiredEngineArtifacts(db, {
      maxAgeMs: 0,
      storageRoot,
      nowMs: Date.now() + 10_000,
    });
    assert.equal(purged.purgedCount, 4);
    assert.ok(purged.purgedBytes > 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    immunityDb.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});

test('Bulkhead Per-Engine-Type Isolation: killing Software pool NEVER interrupts Design or Marketing pools, and cross-pool calls are rejected (403)', async () => {
  const rootSw = mkdtempSync(join(tmpdir(), 'jenan-pool-sw-'));
  const rootDes = mkdtempSync(join(tmpdir(), 'jenan-pool-des-'));
  const rootMkt = mkdtempSync(join(tmpdir(), 'jenan-pool-mkt-'));
  const worldTokensJSON = JSON.stringify({ software: SW_TOKEN, marketing: MKT_TOKEN });

  const swPool = createEnginesWorkerServer({
    pool: 'software',
    dbPath: ':memory:',
    storageRoot: rootSw,
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    worldTokensJSON,
  });
  const designPool = createEnginesWorkerServer({
    pool: 'design',
    dbPath: ':memory:',
    storageRoot: rootDes,
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    worldTokensJSON,
  });
  const mktPool = createEnginesWorkerServer({
    pool: 'marketing',
    dbPath: ':memory:',
    storageRoot: rootMkt,
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    worldTokensJSON,
  });

  await Promise.all([
    new Promise((r) => swPool.server.listen(0, '127.0.0.1', r)),
    new Promise((r) => designPool.server.listen(0, '127.0.0.1', r)),
    new Promise((r) => mktPool.server.listen(0, '127.0.0.1', r)),
  ]);
  const swUrl = `http://127.0.0.1:${swPool.server.address().port}`;
  const desUrl = `http://127.0.0.1:${designPool.server.address().port}`;
  const mktUrl = `http://127.0.0.1:${mktPool.server.address().port}`;

  let swClosed = false;
  try {
    // Each pool advertises ONLY its own mounted engine types
    const swHealth = await (await fetch(`${swUrl}/healthz`)).json();
    const desHealth = await (await fetch(`${desUrl}/healthz`)).json();
    const mktHealth = await (await fetch(`${mktUrl}/healthz`)).json();
    assert.deepEqual(swHealth.mountedEngines, ['pdf', 'sheets', 'docs', 'files', 'clean']);
    assert.deepEqual(desHealth.mountedEngines, ['creative', 'brand', 'brochure', 'documents']);
    assert.deepEqual(mktHealth.mountedEngines, ['social', 'ads', 'web']);

    // Cross-pool execution MUST fail closed (403): sending 'brand' to Software pool is rejected!
    const crossPool = await fetch(`${swUrl}/api/owner/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: { id: 'owner-uid', role: 'SUPER_ADMIN' },
        engine: 'brand',
        operation: 'generate',
        payload: { brandNameAr: 'اختبار' },
      }),
    });
    assert.equal(crossPool.status, 403);

    // SIMULATE TOTAL OUTAGE OF SOFTWARE POOL (shut it down completely!)
    await new Promise((r) => swPool.server.close(r));
    swClosed = true;
    await assert.rejects(() => fetch(`${swUrl}/healthz`));

    // Design Pool AND Marketing Pool remain 100% healthy and operational despite Software Pool outage!
    const desExec = await fetch(`${desUrl}/api/owner/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: { id: 'owner-uid', role: 'SUPER_ADMIN' },
        engine: 'brand',
        operation: 'generate',
        payload: { brandNameAr: 'شركة النخبة', brandNameEn: 'ELITE CO', emblem: 'hex_crown' },
      }),
    });
    assert.equal(desExec.status, 201);
    const desBody = await desExec.json();
    assert.equal(desBody.pool, 'design');
    assert.ok(desBody.artifacts.some((a) => a.fileName === 'logo-primary.svg'));

    const mktExec = await fetch(`${mktUrl}/api/owner/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: { id: 'owner-uid', role: 'SUPER_ADMIN' },
        engine: 'ads',
        operation: 'utmPack',
        payload: { destinationUrl: 'https://marketing.jenanpro.sa/launch', campaign: 'isolated_pool_check' },
      }),
    });
    assert.equal(mktExec.status, 201);
    const mktBody = await mktExec.json();
    assert.equal(mktBody.pool, 'marketing');
    assert.ok(mktBody.output.links.length > 0);
  } finally {
    if (!swClosed) await new Promise((r) => swPool.server.close(r));
    await new Promise((r) => designPool.server.close(r));
    await new Promise((r) => mktPool.server.close(r));
    swPool.db.close();
    designPool.db.close();
    mktPool.db.close();
    rmSync(rootSw, { recursive: true, force: true });
    rmSync(rootDes, { recursive: true, force: true });
    rmSync(rootMkt, { recursive: true, force: true });
  }
});

test('Concurrency Backpressure Guard & Real Prometheus/JSON Live Telemetry protect isolated pools from overload', async () => {
  const root = mkdtempSync(join(tmpdir(), 'jenan-pool-bp-'));
  let releaseFirst;
  const firstEntered = new Promise((r) => {
    releaseFirst = r;
  });
  let finishFirst;
  const holdFirst = new Promise((r) => {
    finishFirst = r;
  });

  let callIndex = 0;
  const slowExec = async (_db, args) => {
    callIndex += 1;
    if (callIndex === 1) {
      releaseFirst();
      await holdFirst;
    }
    return {
      jobId: 'bp-job-1',
      world: args.world,
      engine: args.engine,
      operation: args.operation,
      status: 'COMPLETED',
      replayed: false,
      durationMs: 15,
      output: { ok: true },
      artifacts: [],
      createdAt: new Date().toISOString(),
    };
  };

  const worker = createEnginesWorkerServer({
    pool: 'software',
    dbPath: ':memory:',
    storageRoot: root,
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    maxConcurrentJobs: 1,
    executeEngineJobImpl: slowExec,
    worldTokensJSON: JSON.stringify({ software: SW_TOKEN }),
  });
  await new Promise((r) => worker.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${worker.server.address().port}`;

  try {
    // Launch job #1 which holds the single concurrency slot
    const req1 = fetch(`${base}/api/owner/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: { id: 'owner-uid', role: 'SUPER_ADMIN' },
        engine: 'pdf',
        operation: 'capabilities',
      }),
    });
    await firstEntered;

    // Launch job #2 while slot 1/1 is occupied -> MUST receive 503 Backpressure + Retry-After!
    const res2 = await fetch(`${base}/api/owner/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: { id: 'owner-uid', role: 'SUPER_ADMIN' },
        engine: 'pdf',
        operation: 'capabilities',
      }),
    });
    assert.equal(res2.status, 503);
    assert.equal(res2.headers.get('retry-after'), '3');

    // Release job #1 -> completes cleanly
    finishFirst();
    const res1 = await req1;
    assert.equal(res1.status, 201);

    // Check real Prometheus + JSON telemetry endpoints
    const promRes = await fetch(`${base}/api/owner/engines/metrics`, {
      headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}` },
    });
    assert.equal(promRes.status, 200);
    const promText = await promRes.text();
    assert.ok(promText.includes('jenan_engine_pool_jobs_total{pool="software",outcome="completed"} 1'));
    assert.ok(promText.includes('jenan_engine_pool_jobs_total{pool="software",outcome="backpressure_rejected"} 1'));

    const health = await (await fetch(`${base}/healthz`)).json();
    assert.equal(health.telemetry.completedCount, 1);
    assert.equal(health.telemetry.backpressureRejectedCount, 1);
    assert.equal(health.telemetry.peakInFlightJobs, 1);
    assert.ok(health.telemetry.memoryRssMb > 0);
  } finally {
    await new Promise((r) => worker.server.close(r));
    worker.db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
