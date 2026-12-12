import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { setGlobalOrPoolKillSwitch } from '../src/executive/executive-command-service.mjs';
import {
  createSentinel24x7Controller,
  listSentinelPatrols,
  runSingleSentinelPatrol,
} from '../src/workers/sentinel-24x7-scheduler.mjs';

const OWNER = { id: 'owner:sentinel-test', role: 'SUPER_ADMIN' };

test('24/7 Sentinel executes live patrol, uploads signed report into Intelligence Center DB, toggles 24/7 schedule, and halts fail-closed on Kill-Switch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jenan-sentinel-'));
  const repoDir = join(dir, 'mini-world');
  mkdirSync(join(repoDir, 'src'), { recursive: true });
  writeFileSync(join(repoDir, 'package.json'), JSON.stringify({ name: 'mini-world' }));
  writeFileSync(join(repoDir, 'package-lock.json'), '{}');
  writeFileSync(join(repoDir, 'src', 'ok.ts'), 'export const healthy = true;\n');

  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);

    const ctrl = createSentinel24x7Controller(db, {
      env: { JENAN_AUDIT_REPOS: `mini=${repoDir}` },
    });

    assert.equal(ctrl.status().enabled, false);

    // 1. Run immediate patrol -> appears in Intelligence Center overview
    const patrol = await ctrl.runNow(OWNER);
    assert.equal(patrol.status, 'COMPLETED');
    assert.equal(patrol.costSar, '0.00');
    assert.equal(patrol.worldsChecked, 1);
    assert.equal(patrol.totals.CRITICAL, 0);
    assert.equal(patrol.reportSha256.length, 64);

    const overview = ctrl.overview(10);
    assert.equal(overview.patrols.length, 1);
    assert.equal(overview.audits.length, 1);
    assert.equal(overview.patrols[0].id, patrol.patrolId);

    // 2. Toggle 24/7 continuous schedule on & off cleanly
    const started = ctrl.start({ intervalMinutes: 30 });
    assert.equal(started.enabled, true);
    assert.equal(started.intervalMinutes, 30);
    const stopped = ctrl.stop();
    assert.equal(stopped.enabled, false);

    // 3. Engage GLOBAL Kill-Switch -> patrol MUST halt fail-closed
    setGlobalOrPoolKillSwitch(db, { scopeKey: 'GLOBAL', engaged: true, reason: 'Emergency drill' }, OWNER);
    const halted = await runSingleSentinelPatrol(
      db,
      { triggerType: 'SCHEDULED_24X7', targets: [{ worldKey: 'mini', labelAr: 'Mini', repoPath: repoDir }] },
      OWNER,
    );
    assert.equal(halted.status, 'HALTED_KILL_SWITCH');
    assert.equal(listSentinelPatrols(db, { limit: 10 }).length, 2);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
