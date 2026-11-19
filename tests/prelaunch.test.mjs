import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRELAUNCH_PHASE, FROZEN_API_ACTIONS, REQUIRED_READINESS_CHECKS,
  isFrozenApiAction, assertApiPreparationLock, PrelaunchLockedError,
  prelaunchReadiness,
} from '../src/readiness/prelaunch.mjs';
import { createServer } from '../src/server.mjs';

test('all currently exposed robot-producing or task-running API endpoints remain locked', () => {
  assert.ok(FROZEN_API_ACTIONS.length >= 7);
  for (const [method, path] of FROZEN_API_ACTIONS) {
    assert.equal(isFrozenApiAction(method, path), true, `${method} ${path}`);
    assert.throws(() => assertApiPreparationLock(method, path), (e) =>
      e instanceof PrelaunchLockedError && e.status === 423);
  }
});

test('knowledge staging and read-only checks remain possible during preparation', () => {
  for (const [m, p] of [
    ['GET', '/api/admin/readiness'],
    ['GET', '/api/bridge/owner/overview'],
    ['GET', '/api/admin/knowledge'],
    ['POST', '/api/admin/knowledge'],
    ['GET', '/api/bridge/orders'],
  ]) {
    assert.doesNotThrow(() => assertApiPreparationLock(m, p));
  }
});

test('readiness status never unlocks activation or infers verified operations from code', () => {
  const status = prelaunchReadiness();
  assert.equal(status.phase, PRELAUNCH_PHASE);
  assert.equal(status.activation.buttonEnabled, false);
  assert.equal(status.activation.state, 'DISABLED');
  assert.equal(status.operatingRobots, false);
  assert.equal(status.robotProductionPermitted, false);
  assert.equal(status.automatedTasksPermitted, false);
  assert.equal(status.paidModelsPermitted, false);
  assert.equal(status.deploymentPermitted, false);
  assert.equal(status.verifiedChecks, 0);
  assert.equal(status.totalChecks, REQUIRED_READINESS_CHECKS.length);
  assert.equal(new Set(status.readinessChecks.map((x) => x.id)).size, status.totalChecks);
  assert.ok(status.readinessChecks.every((x) => x.status === 'NOT_INDEPENDENTLY_VERIFIED'));
});

test('no activation is possible by changing a returned status object', () => {
  const status = prelaunchReadiness();
  status.activation.buttonEnabled = true;
  status.readinessChecks[0].status = 'VERIFIED';
  const current = prelaunchReadiness();
  assert.equal(current.activation.buttonEnabled, false);
  assert.equal(current.verifiedChecks, 0);
});

test('HTTP server with prelaunchLock returns 423 on frozen actions while keeping overview and readiness readable', async () => {
  const ownerSecret = 'o'.repeat(64);
  const reviewerSecret = 'r'.repeat(64);
  const portalSecret = 'p'.repeat(64);
  const businessSecret = 'b'.repeat(64);
  const { server, db } = createServer({
    dbPath: ':memory:',
    ownerSecret,
    reviewerSecret,
    portalSecret,
    worldTokensJSON: JSON.stringify({ business: businessSecret }),
    prelaunchLock: true,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const overviewRes = await fetch(`${base}/api/bridge/owner/overview`, {
      headers: { authorization: `Bearer ${portalSecret}` },
    });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.equal(overview.readiness.phase, PRELAUNCH_PHASE);
    assert.equal(overview.readiness.activation.buttonEnabled, false);

    const lockedOrder = await fetch(`${base}/api/bridge/orders`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${businessSecret}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        idempotencyKey: 'locked-001',
        kind: 'ROBOT',
        title: 'Locked Robot Order',
        description: 'Should be blocked under prelaunchLock',
        specialization: 'marketing',
      }),
    });
    assert.equal(lockedOrder.status, 423);
    const err = await lockedOrder.json();
    assert.equal(err.error, 'PREPARATION_ONLY_OPERATION_LOCKED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
