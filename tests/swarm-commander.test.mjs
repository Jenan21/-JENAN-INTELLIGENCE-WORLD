import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { provisionPilotTrio } from '../src/factory/pilot-trio.mjs';
import { updatePilotBudgetControls } from '../src/models/cost-guard.mjs';
import {
  dispatchSovereignSwarm,
  getSwarmCommanderOverview,
  getSwarmMissionDetail,
  listSwarmMissions,
  runInternalAdminSweep,
} from '../src/orchestration/swarm-commander.mjs';

const OWNER = { id: 'owner:jenan-swarm-test', role: 'SUPER_ADMIN' };

test('Sovereign Swarm Commander dispatches parallel HYBRID (internal + external) robot swarm at $0 cost and executes post-swarm follow-up task', async () => {
  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);
    provisionPilotTrio(db, { validityDays: 90 }, { owner: OWNER });
    updatePilotBudgetControls(db, { approvedProvider: 'sovereign_deterministic' }, OWNER);

    const swarm = await dispatchSovereignSwarm(
      db,
      {
        title: 'إطلاق تنسيقي شامل عبر العوالم الخمسة والقنوات الخارجية',
        objective:
          'تنسيق إطلاق عالم حلول الأعمال وعالم البرمجيات بـ 12 لغة وتجهيز المتاجر الإلكترونية والربط الخارجي وفق المرجع KB-SWARM-2026 بتكلفة 0.',
        scope: 'HYBRID',
        targetWorlds: ['business', 'software', 'map', 'programs', 'stores', 'external'],
        followUpTask: {
          type: 'INTERNAL_ADMIN_SWEEP',
          sweepType: 'POST_SWARM_READINESS_AUDIT',
        },
      },
      OWNER,
      {
        env: {},
        fetchImpl: () => {
          throw new Error('Zero-cost sovereign_deterministic swarm must never make external network calls');
        },
      },
    );

    assert.equal(swarm.status, 'COMPLETED');
    assert.equal(swarm.provider, 'sovereign_deterministic');
    assert.equal(swarm.totalCostMicroUsd, 0);
    assert.equal(swarm.workerCount, 6);
    assert.equal(swarm.completedWorkers, 6);
    assert.equal(swarm.failedWorkers, 0);
    assert.ok(swarm.citations.includes('KB-SWARM-2026'));
    assert.equal(swarm.followUpResult.executedAfterSwarm, true);
    assert.equal(swarm.followUpResult.type, 'INTERNAL_ADMIN_SWEEP');
    assert.equal(swarm.followUpResult.sweep.status, 'HEALTHY');
    assert.equal(swarm.followUpResult.sweep.robotsChecked, 4);

    const missions = listSwarmMissions(db);
    assert.equal(missions.length, 1);
    assert.equal(missions[0].hasFollowUpResult, true);

    const detail = getSwarmMissionDetail(db, swarm.id);
    assert.equal(detail.workers.length, 6);

    const overview = getSwarmCommanderOverview(db);
    assert.equal(overview.commanderStatus, 'OPERATIONAL');
    assert.equal(overview.totalMissions, 1);
    assert.equal(overview.totalCostMicroUsd, 0);
  } finally {
    db.close();
  }
});

test('Sovereign Swarm Commander blocks execution when Kill-Switch is engaged and rejects raw PII', async () => {
  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);

    // Zero-PII check
    await assert.rejects(
      () =>
        dispatchSovereignSwarm(
          db,
          {
            title: 'فحص عميل',
            objective: 'تواصل مع العميل عبر البريد test@example.com وهاتفه +966501234567',
            scope: 'EXTERNAL',
          },
          OWNER,
        ),
      (err) => err?.status === 400 || /PII|sovereign|sanitiz/i.test(String(err?.message || '')),
    );

    // Kill-Switch fail-closed check
    updatePilotBudgetControls(db, { killSwitchEngaged: true, killSwitchReason: 'Owner emergency stop' }, OWNER);
    await assert.rejects(
      () =>
        dispatchSovereignSwarm(
          db,
          {
            title: 'مهمة محظورة',
            objective: 'تشغيل سرب أثناء الإيقاف الطارئ',
            scope: 'INTERNAL',
          },
          OWNER,
        ),
      (err) => err?.status === 423,
    );

    // Internal Admin Sweep detects Kill-Switch and reports ATTENTION_REQUIRED
    const sweep = runInternalAdminSweep(db, { sweepType: 'KILL_SWITCH_CHECK' }, OWNER);
    assert.equal(sweep.status, 'ATTENTION_REQUIRED');
    assert.equal(sweep.killSwitchEngaged, true);
  } finally {
    db.close();
  }
});
