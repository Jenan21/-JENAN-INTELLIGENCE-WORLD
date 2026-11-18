import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRELAUNCH_PHASE, FROZEN_API_ACTIONS, REQUIRED_READINESS_CHECKS,
  isFrozenApiAction, assertApiPreparationLock, PrelaunchLockedError,
  prelaunchReadiness,
} from '../src/readiness/prelaunch.mjs';

test('all currently exposed robot-producing or task-running API endpoints remain locked', () => {
  assert.ok(FROZEN_API_ACTIONS.length >= 7);
  for (const [method, path] of FROZEN_API_ACTIONS) {
    assert.equal(isFrozenApiAction(method, path), true, `${method} ${path}`);
    assert.throws(() => assertApiPreparationLock(method, path), e =>
      e instanceof PrelaunchLockedError && e.status === 423);
  }
});
test('knowledge staging and read-only checks remain possible during preparation', () => {
  for (const [m,p] of [
    ['GET','/api/admin/readiness'],
    ['GET','/api/bridge/owner/overview'],
    ['GET','/api/admin/knowledge'],
    ['POST','/api/admin/knowledge'],
    ['GET','/api/bridge/orders'],
  ]) assert.doesNotThrow(() => assertApiPreparationLock(m,p));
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
  assert.equal(new Set(status.readinessChecks.map(x => x.id)).size, status.totalChecks);
  assert.ok(status.readinessChecks.every(x=>x.status === 'NOT_INDEPENDENTLY_VERIFIED'));
});
test('no activation is possible by changing a returned status object', () => {
  const status = prelaunchReadiness();
  status.activation.buttonEnabled = true;
  status.readinessChecks[0].status = 'VERIFIED';
  const current = prelaunchReadiness();
  assert.equal(current.activation.buttonEnabled, false);
  assert.equal(current.verifiedChecks, 0);
});
