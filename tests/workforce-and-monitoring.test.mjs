import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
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
  createWorkforceDemand,
  computeWorkforceGap,
  listWorkforceGaps,
  buildRobotMissionDistribution,
  summarizeRobotMetrics,
} from '../src/factory/workforce-planning.mjs';
import {
  recordWorkerHeartbeat,
  markStaleWorkersOffline,
  openOperationalIncident,
  updateOperationalIncident,
  openOperationalAlert,
  updateOperationalAlert,
  recordBackup,
  recordRestoreDrill,
  recordEvaluationFeedback,
  getOperationsMonitorSnapshot,
} from '../src/monitoring/operations-monitor.mjs';

const OWNER = { id: 'owner-1', role: 'SUPER_ADMIN' };
const ACADEMY_REVIEWER = { id: 'academy-reviewer-1', role: 'ACADEMY_REVIEWER' };
const EVALUATOR = { id: 'evaluator-1', role: 'ACADEMY_EVALUATOR' };
const MONITOR = { id: 'monitor-1', role: 'SECURITY_MONITOR' };

test('workforce demand computes live certified academy gap and robot distribution metrics', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const demand = createWorkforceDemand(db, {
      world: 'business',
      specialization: 'financial_diagnostics',
      coverageRole: 'OPERATIONS',
      requiredCount: 2,
      priority: 'HIGH',
      rationale: 'Cover financial diagnostics workload',
    }, OWNER);

    const before = computeWorkforceGap(db, demand.id);
    assert.equal(before.certifiedAvailable, 0);
    assert.equal(before.deficit, 2);
    assert.equal(before.status, 'TRAINING_OR_PRODUCTION_NEEDED');

    // Certify one academy candidate in the same world and specialization using a real catalog blueprint
    const program = createAcademyProgram(db, {
      code: 'FIN-DIAG-101',
      title: 'Financial Diagnostics Track',
      specialization: 'financial_diagnostics',
      world: 'business',
    }, OWNER);
    const candidate = registerAcademicCandidate(db, {
      programId: program.id,
      world: 'business',
      specialization: 'financial_diagnostics',
      blueprintId: CATALOG.robots[0].id,
      mission: 'financial-review',
    }, OWNER);
    enrollAcademicCandidate(db, candidate.id, OWNER);
    startAcademicCourse(db, candidate.id, OWNER);
    completeAcademicCourse(db, candidate.id, OWNER);
    recordAcademyExam(db, { profileId: candidate.id, assessmentType: 'THEORY', score: 90, evidence: 'theory-sheet' }, EVALUATOR);
    completeAcademicLab(db, candidate.id, OWNER);
    recordAcademyExam(db, { profileId: candidate.id, assessmentType: 'PRACTICAL', score: 92, evidence: 'lab-sheet' }, EVALUATOR);
    recordAcademyExam(db, { profileId: candidate.id, assessmentType: 'BLIND', score: 95, evidence: 'blind-sheet' }, EVALUATOR);
    reviewAcademyCertification(db, candidate.id, ACADEMY_REVIEWER);

    const after = computeWorkforceGap(db, demand.id);
    assert.equal(after.certifiedAvailable, 1);
    assert.equal(after.deficit, 1);
    assert.equal(after.coveragePercent, 50);
    assert.equal(after.executableRobotsActivated, 0);
    assert.equal(listWorkforceGaps(db, 'business').length, 1);

    const robots = [
      { id: 'r1', name: 'Alpha', intelligence: 92, skill: 88, experience: 85, status: 'ACTIVE', createdAt: new Date() },
      { id: 'r2', name: 'Beta', intelligence: 86, skill: 80, experience: 75, status: 'REVIEW', createdAt: new Date() },
      { id: 'r3', name: 'Hidden', intelligence: 99, skill: 99, experience: 99, status: 'HIDDEN' },
    ];
    const dist = buildRobotMissionDistribution(robots, [{ name: 'Audit', requiredScore: 85 }]);
    assert.deepEqual(dist.missions[0].assignedRobots, ['Alpha', 'Beta']);
    assert.equal(dist.readyRobots, 2);
    const summary = summarizeRobotMetrics(robots);
    assert.equal(summary.totalRobots, 3);
    assert.equal(summary.hiddenRobots, 1);
    assert.equal(summary.approvalRate, 50);
  } finally {
    db.close();
  }
});

test('operations monitor tracks worker heartbeats, stale offline transitions, incidents, alerts, backups, drills, and evaluations', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const t0 = new Date('2026-11-19T10:00:00.000Z');
    const tLate = new Date('2026-11-19T10:05:00.000Z');

    recordWorkerHeartbeat(db, {
      key: 'factory-node-1',
      name: 'Factory Node 1',
      status: 'ONLINE',
      activeJobs: 0,
      loadPercent: 12,
      capabilities: ['sandbox-verify'],
    }, MONITOR, t0);

    const stale = markStaleWorkersOffline(db, 90, tLate);
    assert.equal(stale.markedOffline, 1);

    const incident = openOperationalIncident(db, {
      title: 'Bridge latency elevated',
      summary: 'Loopback response exceeded 1000ms',
      severity: 'WARNING',
    }, MONITOR);
    const alert = openOperationalAlert(db, {
      incidentId: incident.id,
      source: 'health-monitor',
      title: 'Latency alert',
      details: 'p95 > 1000ms',
      severity: 'WARNING',
    }, MONITOR);
    updateOperationalAlert(db, alert.id, 'ACKNOWLEDGED', MONITOR);
    updateOperationalAlert(db, alert.id, 'RESOLVED', OWNER);
    updateOperationalIncident(db, incident.id, 'RESOLVED', OWNER);

    const backup = recordBackup(db, {
      provider: 'local-encrypted-snapshot',
      storageKey: 'snapshots/2026-11-19.sqlite.enc',
      checksum: 'sha256:abc123',
      sizeBytes: 4096,
      status: 'SUCCEEDED',
    }, OWNER);
    const drill = recordRestoreDrill(db, {
      backupId: backup.id,
      target: 'staging-isolated-sqlite',
      status: 'SUCCEEDED',
      evidence: { rowsVerified: 147 },
    }, OWNER);
    assert.equal(drill.status, 'SUCCEEDED');

    recordEvaluationFeedback(db, {
      subjectType: 'ACADEMY',
      subjectId: 'cand-1',
      world: 'business',
      score: 94,
      passed: true,
      recommendation: 'Ready for pilot qualification review',
    }, EVALUATOR);

    const snap = getOperationsMonitorSnapshot(db, OWNER, tLate);
    assert.equal(snap.workers[0].status, 'OFFLINE');
    assert.equal(snap.alerts.length, 1);
    assert.equal(snap.incidents.length, 1);
    assert.equal(snap.backups.length, 1);
    assert.equal(snap.drills.length, 1);
    assert.equal(snap.evaluations.total, 1);
    assert.equal(snap.evaluations.averageScore, 94);
    assert.equal(snap.evaluations.passRate, 100);
    assert.ok(Array.isArray(snap.observations));
  } finally {
    db.close();
  }
});
