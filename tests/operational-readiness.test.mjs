import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import { summarizeFactoryRobots } from '../src/factory/robot-production-engine.mjs';
import { bootstrapIntelligenceCenter, autoProvisionEnabled, AUTO_PROVISION_ACTOR_ID } from '../src/bootstrap/auto-provision.mjs';
import { evaluateOperationalReadiness, OPERATIONAL_PHASE } from '../src/readiness/operational-readiness.mjs';
import { REQUIRED_READINESS_CHECKS } from '../src/readiness/prelaunch.mjs';
import { createServer } from '../src/server.mjs';

const ON = { JENAN_AUTO_PROVISION: '1' };

test('auto-provisioning is opt-in and does nothing by default', () => {
  const db = openStore(':memory:');
  assert.equal(autoProvisionEnabled({}), false);
  assert.equal(bootstrapIntelligenceCenter(db, { env: {} }).ran, false);
  assert.equal(summarizeFactoryRobots(db).totalRobots, 0);
});

test('auto-provisioning builds the 0.00 SAR swarm + hierarchy base, is idempotent and activates nothing', () => {
  const db = openStore(':memory:');
  const first = bootstrapIntelligenceCenter(db, { env: ON });
  assert.equal(first.ran, true);
  assert.ok(first.robotsAfter >= 56, `expected the 56 swarm robots at minimum, got ${first.robotsAfter}`);
  assert.equal(Number(first.productionCostSar), 0);
  const second = bootstrapIntelligenceCenter(db, { env: ON });
  assert.equal(second.newlyManufactured, 0, 'a second run must not create robots');
  assert.equal(second.robotsAfter, first.robotsAfter);
  const active = db.prepare("SELECT COUNT(*) AS n FROM factory_robots WHERE status='ACTIVE'").get().n;
  assert.equal(active, 0, 'provisioning must never activate a robot without Academy certification');
  assert.equal(AUTO_PROVISION_ACTOR_ID, 'system-auto-provision');
});

test('readiness is measured from evidence and never over-claims', () => {
  const db = openStore(':memory:');
  const fresh = evaluateOperationalReadiness(db, { env: {}, immunityEnforced: true, portalBridgeConfigured: true });
  assert.equal(fresh.totalChecks, REQUIRED_READINESS_CHECKS.length);
  assert.equal(fresh.readinessChecks.length, 14);
  assert.notEqual(fresh.phase, OPERATIONAL_PHASE);
  assert.equal(fresh.operatingRobots, false);
  assert.equal(fresh.paidModelsPermitted, false);
  const byId = Object.fromEntries(fresh.readinessChecks.map((c) => [c.id, c]));
  assert.equal(byId.genetics.status, 'VERIFIED', 'the 682/475 catalog is objectively intact');
  assert.equal(byId.integration.status, 'VERIFIED');
  assert.equal(byId.private_bridge.status, 'VERIFIED');
  for (const pending of ['robot_inventory', 'academy', 'knowledge', 'robot_identity', 'models', 'backups', 'monitoring', 'owner_release', 'tasks']) {
    assert.equal(byId[pending].status, 'PENDING_EVIDENCE', `${pending} has no evidence on a fresh database`);
  }

  bootstrapIntelligenceCenter(db, { env: ON });
  const provisioned = evaluateOperationalReadiness(db, { env: {}, immunityEnforced: true, portalBridgeConfigured: true });
  const after = Object.fromEntries(provisioned.readinessChecks.map((c) => [c.id, c]));
  assert.equal(after.robot_inventory.status, 'VERIFIED');
  assert.equal(provisioned.phase, 'PARTIALLY_OPERATIONAL');
  assert.equal(after.academy.status, 'PENDING_EVIDENCE', 'provisioning never fabricates an Academy certification');
  assert.equal(after.owner_release.status, 'PENDING_EVIDENCE', 'only the owner can issue the launch order');
  assert.equal(provisioned.activation.state, 'AWAITING_OWNER_LAUNCH_ORDER');
  assert.equal(provisioned.activation.buttonEnabled, true);
  assert.equal(provisioned.robotProductionPermitted, false);
  assert.equal(provisioned.operatingRobots, false);
  assert.ok(provisioned.verifiedChecks > fresh.verifiedChecks);
  assert.ok(provisioned.pendingChecks.includes('owner_release'));
});

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

test('health and the owner portal report measured readiness; the explicit lock keeps the frozen label', async () => {
  const portal = 'p'.repeat(64);
  const common = {
    ownerSecret: 'o'.repeat(48), reviewerSecret: 'r'.repeat(48), portalSecret: portal,
    worldTokensJSON: JSON.stringify({ business: 'w'.repeat(48) }),
    dbPath: ':memory:',
  };
  const open = createServer({ ...common });
  const locked = createServer({ ...common, prelaunchLock: true });
  const openUrl = await listen(open.server);
  const lockedUrl = await listen(locked.server);
  try {
    const health = await (await fetch(`${openUrl}/healthz`)).json();
    assert.equal(health.prelaunchLock, false);
    assert.equal(typeof health.phase, 'string');
    assert.equal('verifiedChecks' in health, false, 'the public probe must not leak check counts');
    const overview = await (await fetch(`${openUrl}/api/bridge/owner/overview`, { headers: { authorization: `Bearer ${portal}` } })).json();
    assert.equal(overview.readiness.totalChecks, 14);
    assert.ok(overview.readiness.readinessChecks.every((c) => ['VERIFIED', 'PENDING_EVIDENCE'].includes(c.status)));
    assert.equal(overview.readiness.activation.buttonEnabled, false, 'no robots yet, so infrastructure is not ready');

    const lockedHealth = await (await fetch(`${lockedUrl}/healthz`)).json();
    assert.equal(lockedHealth.phase, 'PREPARATION_LOCKED');
    assert.equal(lockedHealth.prelaunchLock, true);
    const lockedOverview = await (await fetch(`${lockedUrl}/api/bridge/owner/overview`, { headers: { authorization: `Bearer ${portal}` } })).json();
    assert.equal(lockedOverview.readiness.verifiedChecks, 0);
    assert.equal(lockedOverview.readiness.activation.state, 'DISABLED');
  } finally {
    await Promise.all([new Promise((r) => open.server.close(r)), new Promise((r) => locked.server.close(r))]);
  }
});

test('owner engines overview/telemetry, /pools/<pool> isolation, /api/engines/*, ?consume=1, and factory bootstrap work end-to-end', async () => {
  const ownerId = 'owner-khaled';
  const portal = 'p'.repeat(64);
  const bizToken = 'b'.repeat(64);
  const { server } = createServer({
    ownerSecret: 'o'.repeat(48),
    reviewerSecret: 'r'.repeat(48),
    portalSecret: portal,
    ownerUserId: ownerId,
    enforceImmunity: true,
    immunityDbPath: ':memory:',
    worldTokensJSON: JSON.stringify({ business: bizToken }),
    worldPermissions: {
      business: {
        operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
      },
    },
    dbPath: ':memory:',
  });
  const baseUrl = await listen(server);
  try {
    // 1. Pool-scoped /pools/software/healthz & /pools/business-analysis/healthz
    const swHealth = await (await fetch(`${baseUrl}/pools/software/healthz`)).json();
    assert.equal(swHealth.status, 'ok');
    assert.equal(swHealth.pool, 'software');
    assert.deepEqual(swHealth.mountedEngines, ['pdf', 'sheets', 'docs', 'files', 'clean']);

    const baHealth = await (await fetch(`${baseUrl}/pools/business-analysis/healthz`)).json();
    assert.equal(baHealth.status, 'ok');
    assert.equal(baHealth.pool, 'business-analysis');
    assert.equal(baHealth.mountedEngines.length, 13);

    // 2. Owner engines overview includes telemetry + gateway metrics
    const ov = await (
      await fetch(`${baseUrl}/api/bridge/owner/engines/overview`, {
        headers: { authorization: `Bearer ${portal}` },
      })
    ).json();
    assert.equal(ov.totalEngines, 29);
    assert.equal(typeof ov.telemetry.memoryRssMb, 'number');
    assert.equal(typeof ov.metrics.totalJobs, 'number');

    // 3. Enforce pool boundary on /pools/software execute
    const crossPool = await fetch(`${baseUrl}/pools/software/api/owner/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portal}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: { id: ownerId, role: 'SUPER_ADMIN' },
        engine: 'financial-feasibility',
        operation: 'analyze',
        payload: {},
      }),
    });
    assert.equal(crossPool.status, 403);

    // 4. Direct /api/engines/execute compatible with JenanCoreEnginesClient
    const worldExec = await fetch(`${baseUrl}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bizToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'financial-feasibility',
        operation: 'analyze',
        payload: { cashFlows: [-100000, 40000, 45000, 50000] },
      }),
    });
    assert.equal(worldExec.status, 201);
    const execBody = await worldExec.json();
    assert.equal(execBody.engine, 'financial-feasibility');

    // 5. Idempotent zero-cost Factory Bootstrap (swarms + 56 robots + Pilot Trio + identities)
    const bootRes = await fetch(`${baseUrl}/api/bridge/owner/factory/bootstrap`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portal}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: { id: ownerId, role: 'SUPER_ADMIN' } }),
    });
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    assert.equal(boot.ok, true);
    assert.equal(boot.costSar, '0.00');
    assert.ok(boot.factory.factoryRobots >= 56);
    assert.equal(boot.factory.pilotTrioProvisioned, 4);
    assert.ok(boot.factory.cryptoRobotIdentities >= 4);
    assert.ok(boot.readiness.verifiedChecks >= 7);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
