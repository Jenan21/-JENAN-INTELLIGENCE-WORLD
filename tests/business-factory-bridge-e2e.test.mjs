import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../src/server.mjs';
import { createOwnerPortalClient, createWorldBridgeClient, BridgeClientError } from '../src/bridge-client.mjs';
import { createWorldImmunity } from '../src/security/world-immunity.mjs';
import { openImmunityStore } from '../src/security/immunity-store.mjs';
import { readBridgeFactoryIntake } from '../src/factory/bridge-intake.mjs';
import { routeSales, submitTaskResult, approveDelivery } from '../src/core.mjs';

/**
 * Mirrors Business World's lib/admin/intelligence/bridge.ts `isOverview()` contract validator
 * to prove exact wire-level compatibility without importing anything from jenanbiz1-git.
 */
function matchesBusinessWorldOverviewContract(value) {
  if (!value || typeof value !== 'object') return false;
  if (value.name !== 'JENAN INTELLIGENCE WORLD' || typeof value.version !== 'string' || typeof value.observedAt !== 'string') return false;
  if (!value.overview || typeof value.overview !== 'object' || !Array.isArray(value.recentOrders) || !Array.isArray(value.recentExperiments) || !Array.isArray(value.components)) return false;
  const metrics = value.overview;
  return ['stock', 'knowledge', 'pendingKnowledge', 'experiments', 'geneSpecifications', 'robotBlueprints', 'executableGenes']
    .every((key) => typeof metrics[key] === 'number');
}

test('real loopback Business<->Factory HTTP bridge contract, multi-world isolation, failure/outage handling, quarantine persistence, and recovery', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jenan-bridge-e2e-'));
  const factoryDbPath = join(dir, 'factory.sqlite');
  const immunityDbPath = join(dir, 'immunity.sqlite');

  const ownerSecret = 'o'.repeat(64);
  const reviewerSecret = 'r'.repeat(64);
  const portalSecret = 'p'.repeat(64);
  const businessSecret = 'b'.repeat(64);
  const commerceSecret = 'c'.repeat(64);
  const worldPermissions = {
    business: { operations: ['orders:create', 'orders:read', 'results:read'] },
    commerce: { operations: ['orders:create', 'orders:read', 'results:read'] },
  };
  const ownerActor = { id: 'owner-bridge-e2e', role: 'SUPER_ADMIN' };
  const reviewerActor = { id: 'reviewer-bridge-e2e', role: 'SECURITY_REVIEWER' };
  const monitorActor = { id: 'monitor-bridge-e2e', role: 'SECURITY_MONITOR' };

  const startInstance = async () => {
    const inst = createServer({
      dbPath: factoryDbPath,
      immunityDbPath,
      ownerSecret,
      reviewerSecret,
      portalSecret,
      ownerUserId: ownerActor.id,
      worldTokensJSON: JSON.stringify({ business: businessSecret, commerce: commerceSecret }),
      enforceImmunity: true,
      worldPermissions,
    });
    await new Promise((resolve) => inst.server.listen(0, '127.0.0.1', resolve));
    const { port } = inst.server.address();
    return { ...inst, baseUrl: `http://127.0.0.1:${port}` };
  };

  let instance = await startInstance();
  try {
    const ownerClient = createOwnerPortalClient({ baseUrl: instance.baseUrl, portalToken: portalSecret });
    const businessClient = createWorldBridgeClient({ baseUrl: instance.baseUrl, worldToken: businessSecret });
    const commerceClient = createWorldBridgeClient({ baseUrl: instance.baseUrl, worldToken: commerceSecret });

    // 1. Exact Business World Overview Contract check
    const overview = await ownerClient.getOverview();
    assert.equal(matchesBusinessWorldOverviewContract(overview), true);
    assert.equal(overview.immunity.enforcement, 'ON');
    assert.equal(overview.immunity.active, 2);
    assert.equal(overview.readiness.activation.buttonEnabled, false);
    assert.equal(overview.factory.executableRobotsProducedByThisFactory, 0);

    // 2. Unauthorized access scenarios MUST fail closed
    assert.equal((await fetch(`${instance.baseUrl}/api/bridge/owner/overview`)).status, 401);
    assert.equal((await fetch(`${instance.baseUrl}/api/bridge/owner/overview`, {
      headers: { authorization: `Bearer ${businessSecret}` },
    })).status, 401);
    assert.equal((await fetch(`${instance.baseUrl}/api/bridge/orders`, {
      headers: { authorization: `Bearer ${portalSecret}` },
    })).status, 401);
    assert.equal((await fetch(`${instance.baseUrl}/api/bridge/orders`, {
      method: 'POST',
      headers: { authorization: `Bearer ${businessSecret}`, 'content-type': 'text/plain' },
      body: 'not-json',
    })).status, 415);
    assert.equal((await fetch(`${instance.baseUrl}/api/bridge/orders`, {
      method: 'POST',
      headers: { authorization: `Bearer ${businessSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ idempotencyKey: 'huge', kind: 'TASK', title: 'x'.repeat(130_000), description: 'big' }),
    })).status, 413);

    // 3. Business submits TASK and ROBOT orders via exact bridge payload contract
    const taskRes = await businessClient.createOrder({
      idempotencyKey: 'biz-task-e2e-01',
      kind: 'TASK',
      title: 'تحليل المنافسين لفرع الرياض',
      description: 'طلب تحليل تشغيلي من عالم حلول الأعمال',
      specialization: 'spatial_market',
      priority: 'HIGH',
    });
    assert.equal(taskRes.created, true);
    assert.equal(taskRes.order.world, 'business');

    const robotRes = await businessClient.createOrder({
      idempotencyKey: 'biz-robot-e2e-01',
      kind: 'ROBOT',
      title: 'روبوت تحليل الأسواق',
      description: 'طلب تصنيع روبوت متخصص في تحليل السوق',
      specialization: 'spatial_market',
      quantity: 2,
      priority: 'NORMAL',
    });
    assert.equal(robotRes.created, true);
    assert.equal(robotRes.order.kind, 'ROBOT');

    // Verify ROBOT order was automatically staged into factory_bridge_intake
    const staged = readBridgeFactoryIntake(instance.db, robotRes.order.id, ownerActor);
    assert.equal(staged.world, 'business');
    assert.equal(staged.intakeState, 'AWAITING_OWNER_MAPPING');

    // Complete task delivery on factory side and verify ONLY business sees its result
    routeSales(instance.db, taskRes.order.id);
    submitTaskResult(instance.db, taskRes.order.id, {
      summary: 'تقرير تحليل المنافسين جاهز للمراجعة',
      evidence: ['competitor-report-digest-v1'],
    });
    approveDelivery(instance.db, taskRes.order.id);

    const bizOrders = await businessClient.getOrders();
    const bizResults = await businessClient.getResults();
    assert.equal(bizOrders.orders.length, 2);
    assert.equal(bizResults.results.length, 1);

    // 4. Cross-world isolation: commerce sees ZERO business orders or results
    const commerceOrders = await commerceClient.getOrders();
    const commerceResults = await commerceClient.getResults();
    assert.equal(commerceOrders.orders.length, 0);
    assert.equal(commerceResults.results.length, 0);

    // 5. Quarantine & Restart Persistence + Healthy World Continuity + Dual-Probe Recovery
    const immunity = createWorldImmunity(instance.securityDb, { ownerUserId: ownerActor.id });
    immunity.quarantine('business', 'SUSPECTED_COMPROMISE', 'incident-e2e-001', monitorActor);

    // Quarantined business world credential is immediately revoked (401) while commerce keeps working
    const blockedRes = await fetch(`${instance.baseUrl}/api/bridge/orders`, {
      headers: { authorization: `Bearer ${businessSecret}` },
    });
    assert.equal(blockedRes.status, 401);
    const healthyCommerce = await commerceClient.createOrder({
      idempotencyKey: 'commerce-healthy-01',
      kind: 'TASK',
      title: 'Commerce Independent Order',
      description: 'Must succeed while business is quarantined',
    });
    assert.equal(healthyCommerce.created, true);

    // Restart server: quarantine MUST survive restart in dedicated immunity SQLite DB
    await new Promise((resolve) => instance.server.close(resolve));
    instance.db.close();
    instance.securityDb.close();

    // Outage test while server is down: client fails closed cleanly with BridgeClientError
    await assert.rejects(
      () => businessClient.getOrders(),
      (err) => err instanceof BridgeClientError,
    );

    // Reopen server and verify quarantine/revocation persisted across restart
    instance = await startInstance();
    const stillBlocked = await fetch(`${instance.baseUrl}/api/bridge/orders`, {
      headers: { authorization: `Bearer ${businessSecret}` },
    });
    assert.equal(stillBlocked.status, 401);

    // Dual-probe + independent reviewer + owner recovery with brand new credential; old secret stays permanently dead
    const secDb = openImmunityStore(immunityDbPath);
    try {
      const recoveryImmunity = createWorldImmunity(secDb, { ownerUserId: ownerActor.id });
      const newBusinessSecret = 'n'.repeat(64);
      recoveryImmunity.stageRecovery(
        'business',
        newBusinessSecret,
        { cleanWorkload: true, securityScan: true, storageIntegrity: true, credentialsRotated: true },
        'recovery-evidence-e2e-01',
        ownerActor,
      );
      recoveryImmunity.recordRecoveryProbe('business', true, 'probe-1-clean', monitorActor);
      recoveryImmunity.recordRecoveryProbe('business', true, 'probe-2-clean', monitorActor);
      recoveryImmunity.attestRecovery('business', 'independent-security-signoff', reviewerActor);
      recoveryImmunity.approveRecovery('business', ownerActor);

      // Old compromised credential NEVER revives
      const oldCredRes = await fetch(`${instance.baseUrl}/api/bridge/orders`, {
        headers: { authorization: `Bearer ${businessSecret}` },
      });
      assert.equal(oldCredRes.status, 401);

      // New rotated credential works cleanly
      const recoveredClient = createWorldBridgeClient({ baseUrl: instance.baseUrl, worldToken: newBusinessSecret });
      const recoveredOrders = await recoveredClient.getOrders();
      assert.equal(recoveredOrders.orders.length, 2);
    } finally {
      secDb.close();
    }
  } finally {
    await new Promise((resolve) => instance.server.close(resolve));
    instance.db.close();
    instance.securityDb.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
