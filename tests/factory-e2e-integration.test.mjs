import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { CATALOG, openStore, createOrder, routeSales } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import {
  createCentralKnowledgeSource,
  submitCentralKnowledgeVersion,
  reviewCentralKnowledgeVersion,
  assignCertifiedRobotMission,
  grantCertifiedRobotKnowledge,
  retrieveCertifiedRobotKnowledge,
} from '../src/knowledge/registry.mjs';
import { classifyReference } from '../src/knowledge/reference-classifier.mjs';
import { recordKnowledgeQualityAssessment } from '../src/knowledge/confidence-quality.mjs';
import { linkCentralKnowledgeEvidence } from '../src/knowledge/version-history.mjs';
import { createVerifiedPilotKnowledgeReader } from '../src/knowledge/pilot-reader.mjs';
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
import { createGeneticPilotFactory } from '../src/factory/genetic-runtime.mjs';
import { createPilotTaskWorkflow } from '../src/orchestration/pilot-task-workflow.mjs';
import { stageAuthenticatedRobotOrder, mapBridgeOrderToDraftBatch } from '../src/factory/bridge-intake.mjs';
import { attachCertifiedCandidate, submitFactoryBatchForReview, approveFactoryBatchPlan } from '../src/factory/production-service.mjs';
import { proposeHierarchyAssignment, decideHierarchyPlan, setRobotToolPermission } from '../src/factory/governance.mjs';
import { createWorkforceDemand, computeWorkforceGap } from '../src/factory/workforce-planning.mjs';
import { documentWork, verifyDocumentChain } from '../src/documents/center.mjs';
import { createWorldImmunity } from '../src/security/world-immunity.mjs';
import { createAuditCheckpoint, verifyAuditCheckpoint } from '../src/security/audit-checkpoint.mjs';
import { recordWorkerHeartbeat, recordBackup, recordRestoreDrill, recordEvaluationFeedback, getOperationsMonitorSnapshot } from '../src/monitoring/operations-monitor.mjs';
import { createMissionRun, addMissionSubtask, queueMissionRun, startMissionRun, completeMissionRun } from '../src/orchestration/mission-engine.mjs';
import { registerAvailableModel, setModelReadiness, configureModelRule, setRoutingRuleReadiness, previewModelRouting } from '../src/models/routing.mjs';

const OWNER = { id: 'owner-e2e', role: 'SUPER_ADMIN' };
const REVIEWER = { id: 'reviewer-e2e', role: 'KNOWLEDGE_REVIEWER' };
const ACADEMY_REVIEWER = { id: 'academy-reviewer-e2e', role: 'ACADEMY_REVIEWER' };
const EVALUATOR = { id: 'evaluator-e2e', role: 'ACADEMY_EVALUATOR' };
const MONITOR = { id: 'monitor-e2e', role: 'SECURITY_MONITOR' };

test('full end-to-end Intelligence World factory pipeline across all 9 subsystems with strict data isolation', () => {
  const db = openStore();
  const securityDb = openStore();
  try {
    const init = initializePrivateFactoryStore(db, { securityDb });
    assert.equal(init.initialized, true);
    assert.equal(init.robotsActivated, 0);
    assert.equal(init.externalModelCalls, 0);

    // Pick a real blueprint and gene from the 682-gene / 475-blueprint catalog
    const blueprint = CATALOG.robots.find((b) => Array.isArray(b.genes) && b.genes.length > 0 &&
      CATALOG.genes.some((g) => b.genes.includes(g.id) && g.status === 'SPEC_ONLY' && g.execution_permissions_granted === false));
    assert.ok(blueprint);
    const gene = CATALOG.genes.find((g) => blueprint.genes.includes(g.id) && g.status === 'SPEC_ONLY' && g.execution_permissions_granted === false);
    assert.ok(gene);

    const world = 'business';
    const specialization = 'spatial_market';
    const mission = 'competitor-scan-2026';

    // 1. Academy: Program -> Candidate -> Course -> Theory -> Lab -> Practical -> Blind -> Independent Certification
    const program = createAcademyProgram(db, {
      code: 'SPATIAL-MKT-101',
      title: 'Spatial Market Analysis Academy Program',
      specialization,
      world,
    }, OWNER);
    const candidate = registerAcademicCandidate(db, {
      programId: program.id,
      world,
      specialization,
      blueprintId: blueprint.id,
      mission,
    }, OWNER);
    enrollAcademicCandidate(db, candidate.id, OWNER);
    startAcademicCourse(db, candidate.id, OWNER);
    completeAcademicCourse(db, candidate.id, OWNER);
    recordAcademyExam(db, { profileId: candidate.id, assessmentType: 'THEORY', score: 92, evidence: 'theory-exam-sheet-01' }, EVALUATOR);
    completeAcademicLab(db, candidate.id, OWNER);
    recordAcademyExam(db, { profileId: candidate.id, assessmentType: 'PRACTICAL', score: 94, evidence: 'practical-lab-evidence-01' }, EVALUATOR);
    recordAcademyExam(db, { profileId: candidate.id, assessmentType: 'BLIND', score: 96, evidence: 'blind-challenge-evidence-01' }, EVALUATOR);
    const cert = reviewAcademyCertification(db, candidate.id, ACADEMY_REVIEWER);
    assert.equal(cert.certified, true);

    // 2. Information & Knowledge Center: Classify -> Create Source -> Submit -> Review -> Quality -> Evidence -> Scoped Grant
    const classified = classifyReference({
      fileName: 'market-competitors-guide.txt',
      extension: 'txt',
      text: 'دليل وإجراءات تحليل السوق والمنافسين وتحديد فرص النمو في القطاع التجاري.',
    });
    assert.equal(classified.kind, 'GUIDE');

    const source = createCentralKnowledgeSource(db, {
      title: 'Business World Competitor Analysis Guide',
      specialty: specialization,
      scope: 'WORLD',
      world,
      licenseClass: 'JENAN_OWNED',
    }, OWNER);
    const version = submitCentralKnowledgeVersion(db, {
      sourceId: source.id,
      title: 'Competitor Guide v1',
      content: 'تقييم المنافسين في السوق السعودي يعتمد على الكثافة التجارية وجودة الخدمة والأسعار.',
      evidenceStatus: 'VERIFIED',
      origin: 'OFFICIAL',
      mission,
      provenance: [{ kind: 'OFFICIAL', label: 'Jenan Research', reference: 'doc://competitor-v1' }],
      sourcePublishedAt: new Date().toISOString(),
    }, OWNER);
    reviewCentralKnowledgeVersion(db, version.id, 'APPROVED', REVIEWER);
    recordKnowledgeQualityAssessment(db, {
      versionId: version.id,
      status: 'MEASURED',
      score: 95,
      method: 'peer-review',
      methodVersion: '1.0',
      explanation: 'Validated methodology',
    }, REVIEWER);
    linkCentralKnowledgeEvidence(db, {
      sourceId: source.id,
      versionNo: 1,
      evidenceRef: 'evidence://market-review-01',
    }, REVIEWER);

    // Other-world source must remain strictly isolated from business robot
    const otherWorldSource = createCentralKnowledgeSource(db, {
      title: 'Other World Confidential Knowledge',
      specialty: specialization,
      scope: 'WORLD',
      world: 'commerce',
      licenseClass: 'JENAN_OWNED',
    }, OWNER);
    const otherV = submitCentralKnowledgeVersion(db, {
      sourceId: otherWorldSource.id,
      title: 'Commerce Secret v1',
      content: 'بيانات سرية خاصة بعالم آخر لا يجوز تسريبها.',
      evidenceStatus: 'VERIFIED',
      origin: 'OFFICIAL',
      mission,
      provenance: [{ kind: 'OFFICIAL', label: 'Commerce', reference: 'doc://commerce-1' }],
    }, OWNER);
    reviewCentralKnowledgeVersion(db, otherV.id, 'APPROVED', REVIEWER);

    assignCertifiedRobotMission(db, { profileId: candidate.id, mission }, OWNER);
    grantCertifiedRobotKnowledge(db, {
      sourceId: source.id,
      profileId: candidate.id,
      mission,
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    }, OWNER);

    // Cross-world grant must fail closed
    assert.throws(() => grantCertifiedRobotKnowledge(db, {
      sourceId: otherWorldSource.id,
      profileId: candidate.id,
      mission,
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    }, OWNER), /Knowledge world mismatch/);

    // 3. Genetic Lab: Bind real catalog gene -> Independent Review -> Compile Sandbox -> Hard-coded Certification Suite -> Academy Qualification
    const geneticFactory = createGeneticPilotFactory(CATALOG);
    geneticFactory.proposeGeneSkill(db, {
      geneId: gene.id,
      skill: 'KEYWORD_MATCH',
      evidenceReference: 'e2e verified mapping',
    }, OWNER);
    geneticFactory.reviewGeneSkill(db, gene.id, { approve: true, evidenceReference: 'independent e2e review' }, REVIEWER);
    const pilot = geneticFactory.compilePilotCandidate(db, {
      blueprintId: blueprint.id,
      geneIds: [gene.id],
      world,
      specialization,
    }, OWNER);
    const suiteResult = geneticFactory.runCertificationSuite(db, pilot.id, 'KEYWORD_MATCH', EVALUATOR);
    assert.equal(suiteResult.allPassed, true);
    const qualified = geneticFactory.qualifyCandidateWithAcademy(db, pilot.id, { academyProfileId: candidate.id }, OWNER);
    assert.equal(qualified.state, 'PILOT_ELIGIBLE_NOT_ACTIVATED');

    // 4. Pilot Task Workflow + Scoped Knowledge Isolation
    const authorizedReader = createVerifiedPilotKnowledgeReader({
      resolveAuthenticatedRobot: ({ profileId, world: w, mission: m }) => ({
        kind: 'ROBOT',
        profileId,
        world: w,
        mission: m,
      }),
      retrieveCertifiedRobotKnowledge,
    });
    const workflow = createPilotTaskWorkflow(geneticFactory, { readAuthorizedKnowledge: authorizedReader });
    const queuedTask = workflow.queue(db, {
      candidateId: pilot.id,
      idempotencyKey: 'e2e-task-001',
      mission,
      skill: 'KEYWORD_MATCH',
      sourceMode: 'GRANTED_KNOWLEDGE',
      payload: { keywords: ['السوق', 'المنافسين'] },
    }, OWNER);
    workflow.review(db, queuedTask.id, { approve: true, evidenceReference: 'Verified scope and mission' }, REVIEWER);
    const executed = workflow.execute(db, queuedTask.id, { keywords: ['السوق', 'المنافسين'] }, OWNER);
    assert.equal(executed.state, 'COMPLETED_SANDBOX_ONLY');
    assert.equal(executed.sourceReferences.length, 1);

    // Wrong mission retrieval must fail closed
    assert.throws(() => retrieveCertifiedRobotKnowledge(db, {
      profileId: candidate.id,
      mission: 'unauthorized-mission',
      principal: { kind: 'ROBOT', profileId: candidate.id, world, mission: 'unauthorized-mission' },
    }), /Candidate mission differs|Mission assignment missing/);

    // 5. Robot Factory Bridge Staging, Production Batch, Workforce Gap & Governance
    const bridgeOrder = createOrder(db, world, {
      idempotencyKey: 'e2e-robot-order-01',
      kind: 'ROBOT',
      title: 'Spatial Market Analyst Robot',
      description: 'Order from Business World bridge',
      specialization,
      quantity: 1,
    });
    stageAuthenticatedRobotOrder(db, bridgeOrder.order.id, world);
    routeSales(db, bridgeOrder.order.id);
    const mapped = mapBridgeOrderToDraftBatch(db, bridgeOrder.order.id, {
      blueprintId: blueprint.id,
      mission,
    }, OWNER);
    attachCertifiedCandidate(db, mapped.batch.id, candidate.id, OWNER);
    submitFactoryBatchForReview(db, mapped.batch.id, OWNER);
    const approvedBatch = approveFactoryBatchPlan(db, mapped.batch.id, OWNER);
    assert.equal(approvedBatch.status, 'PLAN_APPROVED_NOT_EXECUTABLE');

    const demand = createWorkforceDemand(db, {
      world,
      specialization,
      coverageRole: 'OPERATIONS',
      requiredCount: 1,
      priority: 'HIGH',
      rationale: 'Verify zero gap after certification',
    }, OWNER);
    assert.equal(computeWorkforceGap(db, demand.id).deficit, 0);

    const committee = proposeHierarchyAssignment(db, {
      profileId: candidate.id,
      role: 'COMMITTEE',
      name: 'Market Oversight Committee',
    }, OWNER);
    decideHierarchyPlan(db, committee.id, true, OWNER);
    setRobotToolPermission(db, committee.id, 'knowledge.read', { allowed: true, requiresApproval: true }, OWNER);

    // 6. AI Engines & Mission Engine
    const m = registerAvailableModel(db, {
      provider: 'local',
      modelKey: 'e2e-reasoner',
      displayName: 'E2E Reasoner',
      capabilities: ['arabic'],
      qualityScore: 90,
      averageLatencyMs: 200,
    }, OWNER);
    setModelReadiness(db, m.id, true, OWNER);
    const rule = configureModelRule(db, {
      modelId: m.id,
      taskType: 'competitor_scan',
      priority: 10,
      requiredCapabilities: ['arabic'],
      minimumQuality: 85,
    }, OWNER);
    setRoutingRuleReadiness(db, rule.id, true, OWNER);
    assert.equal(previewModelRouting(db, { taskType: 'competitor_scan', requiredCapabilities: ['arabic'] }).state, 'ELIGIBLE_FOR_MANUAL_APPROVAL');

    const missionRun = createMissionRun(db, { missionId: mission, world, title: 'E2E Mission' }, OWNER);
    addMissionSubtask(db, { runId: missionRun.id, key: 'step1', title: 'Scan' }, OWNER);
    queueMissionRun(db, missionRun.id, OWNER);
    startMissionRun(db, missionRun.id, OWNER);
    assert.equal(completeMissionRun(db, missionRun.id, { ok: true }, OWNER).status, 'COMPLETED');

    // 7. Document Center & World Immunity + Ed25519 Signed Audit Checkpoint
    documentWork(db, {
      idempotencyKey: 'doc-e2e-2026-11-19',
      kind: 'TEST_REPORT',
      world,
      title: 'Factory Migration E2E Verification',
      specialty: specialization,
      authorId: OWNER.id,
      rightsBasis: 'JENAN_ORIGINAL_CLAIM',
      rightsClaimant: 'JENAN PRO',
      sourceReference: 'tests/factory-e2e-integration.test.mjs',
      evidenceReference: 'e2e://run-1',
      summary: 'Verified all 9 subsystems in local SQLite integration run',
      aiContribution: 'AI_ASSISTED',
    }, OWNER);
    assert.equal(verifyDocumentChain(db).valid, true);

    const immunity = createWorldImmunity(securityDb, { ownerUserId: OWNER.id });
    immunity.enrollWorld(world, 'w'.repeat(64), OWNER);
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const checkpoint = createAuditCheckpoint(securityDb, world, privateKey);
    assert.equal(verifyAuditCheckpoint(securityDb, checkpoint, publicKey), true);

    // 8. Monitoring, Backup/Restore Drills & Continuous Improvement
    recordWorkerHeartbeat(db, { key: 'node-e2e', name: 'E2E Node', status: 'ONLINE' }, MONITOR);
    const backup = recordBackup(db, { provider: 'local', status: 'SUCCEEDED', checksum: 'sha256:e2e' }, OWNER);
    recordRestoreDrill(db, { backupId: backup.id, target: 'e2e-sandbox', status: 'SUCCEEDED' }, OWNER);
    recordEvaluationFeedback(db, {
      subjectType: 'ROBOT',
      subjectId: pilot.id,
      world,
      score: 96,
      passed: true,
      recommendation: 'Passed full 9-subsystem integration verification',
    }, EVALUATOR);
    const monitorSnap = getOperationsMonitorSnapshot(db, OWNER);
    assert.equal(monitorSnap.evaluations.passRate, 100);

    // Final unified snapshot confirms all 9 subsystems are populated & zero autonomous production occurred
    const snap = privateFactorySnapshot(db, { securityDb });
    assert.equal(snap.academyCandidates, 1);
    assert.equal(snap.certifiedCandidates, 1);
    assert.equal(snap.knowledgeSources, 2);
    assert.equal(snap.knowledgeQualityAssessments, 1);
    assert.equal(snap.knowledgeEvidenceLinks, 1);
    assert.equal(snap.stagedBridgeRobotOrders, 1);
    assert.equal(snap.productionBatches, 1);
    assert.equal(snap.geneticPilotCandidates, 1);
    assert.equal(snap.pilotTaskRequests, 1);
    assert.equal(snap.missionRuns, 1);
    assert.equal(snap.workforceDemands, 1);
    assert.equal(snap.documentCenterRecords, 1);
    assert.equal(snap.protectedWorlds, 1);
    assert.equal(snap.backupRecords, 1);
    assert.equal(snap.restoreDrills, 1);
    assert.equal(snap.evaluationFeedback, 1);
    assert.equal(snap.executableRobotsProducedByThisFactory, 0);
    assert.equal(snap.automaticTasksStarted, 0);
    assert.equal(snap.externalModelCalls, 0);
  } finally {
    db.close();
    securityDb.close();
  }
});
