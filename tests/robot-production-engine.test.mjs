import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, CATALOG } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import { createServer } from '../src/server.mjs';
import {
  createAcademyProgram,
  registerAcademicCandidate,
  enrollAcademicCandidate,
  startAcademicCourse,
  completeAcademicCourse,
  completeAcademicLab,
  recordAcademyExam,
  reviewAcademyCertification,
} from '../src/academy/registry.mjs';
import {
  PLATFORM_ROBOT_SECTIONS,
  ROBOT_COVERAGE_ROLES,
  PROCUREMENT_PIPELINE_STEPS,
  buildRobotCandidateSpec,
  createRobotCandidate,
  importRobotCandidates,
  exportRobotTransferRecord,
  updateRobotProfile,
  linkAndActivateCertifiedRobot,
  allocateAgentRuntime,
  releaseAgentRuntime,
  applyRobotLifecycleAction,
  stagePlatformRobotCoverage,
  getPlatformRobotCoverage,
  generateCandidatesForWorkforceDemand,
  buildFactoryProcurementDescription,
  createProcurementOrder,
  advanceProcurementOrderStage,
  createFactoryRobotTask,
  summarizeFactoryRobots,
  listFactoryRobots,
} from '../src/factory/robot-production-engine.mjs';

const OWNER = { id: 'owner-1', role: 'SUPER_ADMIN' };
const EVALUATOR = { id: 'eval-1', role: 'ACADEMY_EVALUATOR' };
const REVIEWER = { id: 'rev-1', role: 'ACADEMY_REVIEWER' };
const BLUEPRINT_ID = CATALOG.robots[0].id;

function certifyCandidate(db, specialization = 'business-operations') {
  const prog = createAcademyProgram(db, { title: 'Business Ops Track', specialization }, OWNER);
  const cand = registerAcademicCandidate(db, {
    blueprintId: BLUEPRINT_ID,
    world: 'business',
    specialization,
    programId: prog.id,
  }, OWNER);
  enrollAcademicCandidate(db, cand.id, OWNER);
  startAcademicCourse(db, cand.id, OWNER);
  completeAcademicCourse(db, cand.id, OWNER);
  recordAcademyExam(db, { profileId: cand.id, assessmentType: 'THEORY', score: 92, evidence: 'Theory passed' }, EVALUATOR);
  completeAcademicLab(db, cand.id, OWNER);
  recordAcademyExam(db, { profileId: cand.id, assessmentType: 'PRACTICAL', score: 90, evidence: 'Practical passed' }, EVALUATOR);
  recordAcademyExam(db, { profileId: cand.id, assessmentType: 'BLIND', score: 91, evidence: 'Blind passed' }, EVALUATOR);
  const cert = reviewAcademyCertification(db, cand.id, REVIEWER, { validityDays: 180 });
  assert.equal(cert.certified, true);
  return { programId: prog.id, profileId: cand.id, certificateId: cert.certificateId };
}

test('Robot Production Engine: candidate creation, batch import/export, optimistic concurrency & PII guard', () => {
  const db = openStore(':memory:');
  const init = initializePrivateFactoryStore(db);
  assert.equal(init.robotsActivated, 0);
  assert.equal(privateFactorySnapshot(db).factoryRobots, 0);

  const spec = buildRobotCandidateSpec({ name: 'Business Financial Analyst Bot', team: 'Finance Team', mission: 'Audit margin leaks' });
  assert.equal(spec.slugBase, 'business-financial-analyst-bot');

  const created = createRobotCandidate(db, {
    name: 'Business Financial Analyst Bot',
    team: 'Finance Team',
    mission: 'Audit margin leaks',
    world: 'business',
    blueprintId: BLUEPRINT_ID,
    specialization: 'business-operations',
  }, OWNER);
  assert.equal(created.robot.status, 'REVIEW');
  assert.equal(created.robot.isVisible, false);
  assert.equal(created.executable, false);

  // Optimistic concurrency: stale timestamp returns conflict
  const conflict = updateRobotProfile(db, created.robot.id, {
    name: 'Renamed Analyst Bot',
    expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
  }, OWNER);
  assert.equal(conflict.kind, 'conflict');

  const updated = updateRobotProfile(db, created.robot.id, {
    name: 'Renamed Analyst Bot',
    team: 'Finance Audit Core',
    notes: 'Prepared for academy exam track',
    expectedUpdatedAt: created.robot.updatedAt,
  }, OWNER);
  assert.equal(updated.kind, 'updated');

  const exported = exportRobotTransferRecord(db, created.robot.id);
  assert.equal(exported.version, 1);
  assert.equal(exported.robot.name, 'Renamed Analyst Bot');

  const batch = importRobotCandidates(db, {
    version: 1,
    world: 'business',
    robots: [
      { name: 'Imported Bot One', team: 'Ops', mission: 'Review ops' },
      { name: 'Imported Bot Two', team: 'Ops', mission: 'Monitor SLA' },
    ],
  }, OWNER);
  assert.equal(batch.importedCount, 2);

  // Zero-PII enforcement rejects customer email / IBAN
  assert.throws(
    () => createRobotCandidate(db, { name: 'Bad Bot', notes: 'Customer email test@example.com' }, OWNER),
    /sovereignty|PII|rejected/i,
  );
  db.close();
});

test('Robot Production Engine: 36-slot (9x4) platform coverage staging never auto-activates', () => {
  const db = openStore(':memory:');
  initializePrivateFactoryStore(db);

  assert.equal(PLATFORM_ROBOT_SECTIONS.length, 9);
  assert.equal(ROBOT_COVERAGE_ROLES.length, 4);

  const staged = stagePlatformRobotCoverage(db, { world: 'business' }, OWNER);
  assert.equal(staged.createdCount, 36);
  assert.equal(staged.requiredTotal, 36);
  assert.equal(staged.autoActivated, 0);

  // Idempotent on second call
  const rerun = stagePlatformRobotCoverage(db, { world: 'business' }, OWNER);
  assert.equal(rerun.createdCount, 0);
  assert.equal(rerun.existingCount, 36);

  const report = getPlatformRobotCoverage(db, { world: 'business' });
  assert.equal(report.requiredTotalSlots, 36);
  assert.equal(report.stagedSectionsComplete, 9);
  assert.equal(report.certifiedSectionsComplete, 0);
  assert.equal(report.totalStagedRobots, 36);
  db.close();
});

test('Robot Production Engine: certification gate, runtime lease isolation, archive lock & demand gap generation', () => {
  const db = openStore(':memory:');
  initializePrivateFactoryStore(db);

  const created = createRobotCandidate(db, {
    name: 'Certified Ops Robot',
    world: 'business',
    blueprintId: BLUEPRINT_ID,
    specialization: 'business-operations',
  }, OWNER);

  // Cannot allocate runtime before certification/activation
  assert.throws(
    () => allocateAgentRuntime(db, { robotId: created.robot.id, missionId: 'm-1' }, OWNER),
    /ACTIVE/i,
  );

  // Certify in Academy then activate
  const { profileId } = certifyCandidate(db, 'business-operations');
  const active = linkAndActivateCertifiedRobot(db, {
    robotId: created.robot.id,
    academyProfileId: profileId,
    intelligence: 91,
    skill: 89,
  }, OWNER);
  assert.equal(active.status, 'ACTIVE');
  assert.equal(active.academyProfileId, profileId);

  // Allocate runtime lease
  const lease = allocateAgentRuntime(db, { robotId: active.id, missionId: 'mission-100' }, OWNER);
  assert.equal(lease.status, 'ALLOCATED');
  assert.equal(lease.engineStarted, false);

  // Archiving is blocked while runtime lease is ALLOCATED
  assert.throws(
    () => applyRobotLifecycleAction(db, { action: 'archive', ids: [active.id] }, OWNER),
    /Release active tasks and runtime allocations/i,
  );

  // Active task also blocks releasing runtime
  const task = createFactoryRobotTask(db, { robotId: active.id, title: 'Daily audit run', activate: true }, OWNER);
  assert.equal(task.status, 'ACTIVE');
  assert.throws(
    () => releaseAgentRuntime(db, { robotId: active.id, allocationId: lease.id }, OWNER),
    /Active tasks must finish/i,
  );

  // Complete task, release runtime, then archive & restore
  db.prepare(`UPDATE factory_robot_tasks SET status='COMPLETED' WHERE id=?`).run(task.id);
  const released = releaseAgentRuntime(db, { robotId: active.id, allocationId: lease.id }, OWNER);
  assert.equal(released.status, 'RELEASED');

  const archived = applyRobotLifecycleAction(db, { action: 'archive', ids: [active.id] }, OWNER);
  assert.equal(archived.count, 1);
  const restored = applyRobotLifecycleAction(db, { action: 'restore', ids: [active.id] }, OWNER);
  assert.equal(restored.count, 1);

  // Demand gap generation
  const gap = generateCandidatesForWorkforceDemand(db, {
    demandId: 'dem-1',
    title: 'Logistics Analysts',
    world: 'business',
    specialization: 'logistics-intelligence',
    requiredCount: 3,
  }, OWNER);
  assert.equal(gap.generated, 3);
  assert.equal(gap.robotIds.length, 3);
  db.close();
});

test('Robot Production Engine: 5-stage PURCHASE & RENTAL procurement pipeline + HTTP /api/v1/factory/*', async () => {
  assert.equal(PROCUREMENT_PIPELINE_STEPS.length, 5);
  const desc = buildFactoryProcurementDescription({
    contractType: 'RENTAL',
    quantity: 2,
    rentalDurationDays: 45,
    targetDepartment: 'المالية',
    targetMission: 'مراجعة الفجوات المالية',
    specifications: 'دقة decimal.js وتقارير يومية',
  });
  assert.match(desc, /45/);

  const portalSecret = 'p'.repeat(48);
  const { server, db } = createServer({
    db: openStore(':memory:'),
    ownerSecret: 'o'.repeat(48),
    reviewerSecret: 'r'.repeat(48),
    portalSecret,
    worldTokensJSON: JSON.stringify({ business: 'b'.repeat(48) }),
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const headers = { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' };

  try {
    // Create RENTAL order via HTTP
    const orderRes = await fetch(`${base}/api/v1/factory/procurement/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        actor: OWNER,
        world: 'business',
        contractType: 'RENTAL',
        title: 'Rental Risk Analyst Squad',
        specialization: 'risk-decision',
        specifications: 'Deterministic margin & risk scoring squad',
        quantity: 2,
        rentalDurationDays: 60,
        targetDepartment: 'العمليات التجارية',
        targetMission: 'مراقبة المخاطر التشغيلية',
      }),
    });
    assert.equal(orderRes.status, 201);
    const order = await orderRes.json();
    assert.equal(order.stage, 'PENDING_DISPATCH');
    assert.equal(order.contractType, 'RENTAL');

    // Invalid jump PENDING_DISPATCH -> DELIVERED fails 422
    const badJump = await fetch(`${base}/api/v1/factory/procurement/advance`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ actor: OWNER, orderId: order.id, nextStage: 'DELIVERED' }),
    });
    assert.equal(badJump.status, 422);

    // Walk full 5-stage pipeline cleanly
    for (const step of [
      { nextStage: 'SALES_REVIEW' },
      { nextStage: 'IN_PRODUCTION' },
      { nextStage: 'DELIVERED', receivedQuantity: 2, receiptNotes: 'Verified at delivery' },
      { nextStage: 'ASSIGNED_ACTIVE', assignedDepartment: 'إدارة المخاطر', assignedMission: 'تشغيل فحص يومي' },
    ]) {
      const r = await fetch(`${base}/api/v1/factory/procurement/advance`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ actor: OWNER, orderId: order.id, ...step }),
      });
      assert.equal(r.status, 200);
    }

    // List factory robots + coverage + overview
    const listRes = await fetch(`${base}/api/v1/factory/robots`, { headers: { authorization: `Bearer ${portalSecret}` } });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.summary.procurementSummary.assignedActiveCount, 1);
    assert.equal(listBody.summary.procurementSummary.rentalCount, 1);

    const overviewRes = await fetch(`${base}/api/v1/owner/overview`, { headers: { authorization: `Bearer ${portalSecret}` } });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.equal(overview.architectureVersion, '2.1.0-secret-world-production-and-evolution');
    assert.equal(overview.specialistProfiles.totalProfiles, 17);
    assert.equal(overview.robotProduction.procurementSummary.total, 1);
    assert.ok(listFactoryRobots(db).length >= 0);
    assert.equal(summarizeFactoryRobots(db).procurementSummary.total, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
