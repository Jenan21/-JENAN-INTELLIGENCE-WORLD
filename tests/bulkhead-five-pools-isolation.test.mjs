/**
 * Five-Pool Concurrent Bulkhead Isolation Verification:
 *   Pool 1: software (4 engines)
 *   Pool 2: design (4 engines)
 *   Pool 3: marketing (3 engines)
 *   Pool 4: business-analysis (13 deterministic analytical + diagnostic engines)
 *   Pool 5: spatial-maps (4 spatial intelligence & routing engines)
 *
 * Proves complete isolation across all 5 independent workers (28 total engines):
 * shutting down software, design, and marketing leaves business-analysis and spatial-maps
 * 100% healthy and responsive with zero sovereign Vault route leakage (404).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEnginesWorkerServer } from '../src/engines/worker-server.mjs';

const OWNER_BRIDGE_SECRET = 'e'.repeat(64);
const BIZ_TOKEN = 'b'.repeat(64);

test('All 5 isolated Bulkhead Engine Pools operate independently with 28 total engines and survive partial outage', async () => {
  const roots = ['software', 'design', 'marketing', 'business-analysis', 'spatial-maps'].map((p) =>
    mkdtempSync(join(tmpdir(), `jenan-5pool-${p}-`)),
  );
  const worldTokensJSON = JSON.stringify({ business: BIZ_TOKEN });

  const workers = ['software', 'design', 'marketing', 'business-analysis', 'spatial-maps'].map((pool, i) =>
    createEnginesWorkerServer({
      pool,
      dbPath: ':memory:',
      storageRoot: roots[i],
      ownerBridgeSecret: OWNER_BRIDGE_SECRET,
      ownerUserId: 'owner-uid',
      enforceImmunity: false,
      sweepIntervalMs: 0,
      worldTokensJSON,
    }),
  );

  await Promise.all(workers.map((w) => new Promise((r) => w.server.listen(0, '127.0.0.1', r))));
  const urls = workers.map((w) => `http://127.0.0.1:${w.server.address().port}`);
  const closed = workers.map(() => false);

  try {
    const healths = await Promise.all(urls.map((u) => fetch(`${u}/healthz`).then((r) => r.json())));
    assert.deepEqual(healths.map((h) => h.pool), ['software', 'design', 'marketing', 'business-analysis', 'spatial-maps']);
    assert.equal(healths[3].mountedEngines.length, 13);
    assert.equal(healths[4].mountedEngines.length, 4);
    const totalMounted = healths.reduce((sum, h) => sum + h.mountedEngines.length, 0);
    assert.equal(totalMounted, 28);

    // Cross-pool rejection check: sending spatial 'site-suitability' to business-analysis pool -> 403!
    const cross = await fetch(`${urls[3]}/api/v1/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${BIZ_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'site-suitability',
        operation: 'evaluate',
        payload: { candidateSites: [{ lat: 24.71, lng: 46.67 }] },
      }),
    });
    assert.equal(cross.status, 403);

    // Simulate catastrophic crash of Pools 0, 1, and 2 simultaneously (software, design, marketing)
    await Promise.all([0, 1, 2].map((idx) => new Promise((r) => workers[idx].server.close(r)).then(() => { closed[idx] = true; })));

    // Pools 3 (business-analysis) & 4 (spatial-maps) remain 100% operational via /api/v1/engines/execute!
    const baExec = await fetch(`${urls[3]}/api/v1/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${BIZ_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'profit-leaks',
        operation: 'analyze',
        payload: { entries: [{ branchRef: 'RYD-01', grossRevenue: '50000', excessDiscounts: '2500' }] },
      }),
    });
    assert.equal(baExec.status, 201);
    const baData = await baExec.json();
    assert.equal(baData.pool, 'business-analysis');
    assert.equal(baData.output.summary.totalDetectedLeaks, '2500.00');

    const spExec = await fetch(`${urls[4]}/api/v1/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${BIZ_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'spatial-routing',
        operation: 'haversineRoute',
        payload: {
          waypoints: [
            { ref: 'A', lat: 24.7136, lng: 46.6753 },
            { ref: 'B', lat: 24.7742, lng: 46.7385 },
          ],
        },
      }),
    });
    assert.equal(spExec.status, 201);
    const spData = await spExec.json();
    assert.equal(spData.pool, 'spatial-maps');
    assert.ok(spData.output.totalDistanceKm > 8);

    // Sovereign vault routes must return 404 on business-analysis & spatial-maps workers
    for (const u of [urls[3], urls[4]]) {
      const sov = await fetch(`${u}/api/v1/executive/overview`, {
        headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}` },
      });
      assert.equal(sov.status, 404);
    }
  } finally {
    await Promise.all(
      workers.map((w, i) => (closed[i] ? Promise.resolve() : new Promise((r) => w.server.close(r)))),
    );
    workers.forEach((w) => w.db.close());
    roots.forEach((r) => rmSync(r, { recursive: true, force: true }));
  }
});
