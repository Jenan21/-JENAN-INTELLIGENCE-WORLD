import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, CATALOG } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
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
import { createAcademyCourse, createAcademyLab, createAcademySkill } from '../src/academy/curriculum.mjs';
import {
  ACADEMY_SPECIALIST_ROBOT_PROFILES,
  DARK_ROBOT_IDENTITIES,
  DARK_ROBOT_SOFTWARE_CATEGORIES,
  DARK_ROBOT_LEARNING_PHASES,
  ACADEMY_SPECIALIST_INTEGRATIONS,
  ACADEMY_SPECIALIST_DEVELOPMENT_CYCLE,
  darkRobotIdentityCards,
  validateSpecialistCatalogIntegrity,
} from '../src/academy/specialist-profiles-catalog.mjs';
import {
  createAcademyCohort,
  enrollProfileInCohort,
  addExamQuestion,
  parseChosenOption,
  runRobotMultipleChoiceExam,
  recordSandboxLabRun,
  refreshCertificationExpiry,
  addSkillRelation,
  setAgentLanguageProficiency,
  createGeographyNode,
  recordGeographicKnowledge,
  refreshGeographicKnowledgeFreshness,
  addGenomeCapability,
  createCurriculumVersion,
  proposeCurriculumChange,
  selectEligibleCertifiedProfiles,
} from '../src/academy/evolution-and-operations-service.mjs';
import {
  createRobotCandidate,
  linkAndActivateCertifiedRobot,
  createFactoryRobotTask,
} from '../src/factory/robot-production-engine.mjs';
import {
  WorkflowEngine,
  recordMissionPerformance,
  promoteValidatedExperienceToKnowledge,
  executeOrchestratedRobotTask,
  getRobotEvolutionSummary,
} from '../src/evolution/robot-evolution-and-rd-engine.mjs';

const OWNER = { id: 'owner-1', role: 'SUPER_ADMIN' };
const EVALUATOR = { id: 'eval-1', role: 'ACADEMY_EVALUATOR' };
const REVIEWER = { id: 'rev-1', role: 'ACADEMY_REVIEWER' };
const OPS = { id: 'ops-1', role: 'OPS_COMMANDER' };
const BLUEPRINT_ID = CATALOG.robots[0].id;

test('Specialist Profiles Catalog: integrity check verifies 17 profiles, 17 dark identities, 20 categories & 8 phases', () => {
  const integrity = validateSpecialistCatalogIntegrity();
  assert.equal(integrity.valid, true);
  assert.equal(integrity.totalProfiles, 17);
  assert.equal(integrity.totalIdentityCards, 17);
  assert.equal(integrity.totalSoftwareCategories, 20);
  assert.equal(integrity.totalLearningPhases, 8);
  assert.equal(integrity.issues.length, 0);
  assert.equal(ACADEMY_SPECIALIST_ROBOT_PROFILES.length, 17);
  assert.equal(DARK_ROBOT_IDENTITIES.length, 17);
  assert.equal(DARK_ROBOT_SOFTWARE_CATEGORIES.length, 20);
  assert.equal(DARK_ROBOT_LEARNING_PHASES.length, 8);
  assert.equal(ACADEMY_SPECIALIST_INTEGRATIONS.length, 6);
  assert.equal(ACADEMY_SPECIALIST_DEVELOPMENT_CYCLE.length, 10);
  assert.equal(darkRobotIdentityCards().length, 17);
});

test('Academy Operations: cohort capacity cap, question bank, fail-closed exam runner, labs, cert expiry & geo freshness', async () => {
  const db = openStore(':memory:');
  initializePrivateFactoryStore(db);

  const prog = createAcademyProgram(db, { title: 'Financial Audits Track', specialization: 'financial-audits' }, OWNER);
  const course = createAcademyCourse(db, { programId: prog.id, code: 'FIN101', title: 'Accounting Controls' }, OWNER);
  const labWait = createAcademyLab(db, {
    courseId: course.id,
    title: 'AI Sim Lab',
    instructions: 'Run model simulation',
    rubric: 'Score >= 80',
    sourceReference: 'ref-1',
    providerReadiness: 'AWAITING_AI_PROVIDER',
  }, OWNER);
  const labLocal = createAcademyLab(db, {
    courseId: course.id,
    title: 'Manual Audit Lab',
    instructions: 'Audit deterministic ledger',
    rubric: 'Zero balance diff',
    sourceReference: 'ref-2',
    providerReadiness: 'LOCAL_REVIEW',
  }, OWNER);

  const c1 = registerAcademicCandidate(db, { blueprintId: BLUEPRINT_ID, world: 'business', specialization: 'financial-audits', programId: prog.id }, OWNER);
  const c2 = registerAcademicCandidate(db, { blueprintId: BLUEPRINT_ID, world: 'business', specialization: 'financial-audits', programId: prog.id }, OWNER);

  // Cohort with capacity = 1 rejects second enrollment with 409
  const cohort = createAcademyCohort(db, { programId: prog.id, code: 'FIN-Q1', title: 'Q1 Cohort', capacity: 1 }, OWNER);
  const en1 = enrollProfileInCohort(db, { profileId: c1.id, cohortId: cohort.id }, OWNER);
  assert.equal(en1.enrolled, true);
  assert.throws(() => enrollProfileInCohort(db, { profileId: c2.id, cohortId: cohort.id }, OWNER), /capacity reached/i);

  // Move c1 to THEORY_EXAM
  startAcademicCourse(db, c1.id, OWNER);
  completeAcademicCourse(db, c1.id, OWNER);

  // Question bank enforces exactly one correct option
  assert.throws(
    () => addExamQuestion(db, {
      programId: prog.id,
      assessmentType: 'THEORY',
      prompt: 'Bad question',
      options: [
        { label: 'Opt 1', isCorrect: true },
        { label: 'Opt 2', isCorrect: true },
      ],
    }, OWNER),
    /exactly one correct option/i,
  );

  addExamQuestion(db, {
    programId: prog.id,
    assessmentType: 'THEORY',
    prompt: 'Which library must be used for currency calculations?',
    points: 2,
    options: [
      { label: 'JS float', isCorrect: false },
      { label: 'decimal.js', isCorrect: true },
      { label: 'Math.random', isCorrect: false },
    ],
  }, OWNER);

  assert.equal(parseChosenOption('Answer: 2', 3), 2);
  assert.equal(parseChosenOption('99', 3), null);

  // Exam runner fails closed when no gateway configured (zero fabrication!)
  await assert.rejects(
    () => runRobotMultipleChoiceExam(db, { profileId: c1.id, assessmentType: 'THEORY' }, EVALUATOR),
    /EXAM_NO_MODEL/,
  );

  // Exam runner succeeds with a real/injected non-fallback gateway
  const examRes = await runRobotMultipleChoiceExam(
    db,
    { profileId: c1.id, assessmentType: 'THEORY' },
    EVALUATOR,
    { gateway: { complete: async () => ({ provider: 'test-verified', model: 'm-1', text: '2' }) } },
  );
  assert.equal(examRes.outcome, 'PASSED');
  assert.equal(examRes.earnedPoints, 2);
  assert.equal(examRes.status, 'LAB');

  // Sandbox lab blocks AWAITING_AI_PROVIDER, allows LOCAL_REVIEW
  assert.throws(
    () => recordSandboxLabRun(db, { profileId: c1.id, labId: labWait.id, status: 'PASSED', score: 90 }, EVALUATOR),
    /awaits AI provider/i,
  );
  const labRun = recordSandboxLabRun(db, { profileId: c1.id, labId: labLocal.id, status: 'PASSED', score: 96 }, EVALUATOR);
  assert.equal(labRun.status, 'PASSED');

  // Finish remaining exams & certify
  completeAcademicLab(db, c1.id, OWNER);
  recordAcademyExam(db, { profileId: c1.id, assessmentType: 'PRACTICAL', score: 90, evidence: 'ok' }, EVALUATOR);
  recordAcademyExam(db, { profileId: c1.id, assessmentType: 'BLIND', score: 88, evidence: 'ok' }, EVALUATOR);
  const cert = reviewAcademyCertification(db, c1.id, REVIEWER, { validityDays: 10 });
  assert.equal(cert.certified, true);

  // Skill relations, languages, geography freshness, genome, curriculum version & proposals
  const s1 = createAcademySkill(db, { programId: prog.id, code: 'DECIMAL', title: 'Decimal Precision' }, OWNER);
  const s2 = createAcademySkill(db, { programId: prog.id, code: 'VAT', title: 'VAT Audit' }, OWNER);
  const rel = addSkillRelation(db, { sourceSkillId: s1.id, targetSkillId: s2.id, relationType: 'RELATED' }, OWNER);
  assert.equal(rel.relationType, 'RELATED');

  const lang = setAgentLanguageProficiency(db, { profileId: c1.id, languageCode: 'ar-SA', proficiency: 'EXPERT', businessLanguage: true, localTerminology: true }, EVALUATOR);
  assert.equal(lang.languageCode, 'ar-sa');

  const country = createGeographyNode(db, { type: 'COUNTRY', name: 'Saudi Arabia', code: 'SA' }, OWNER);
  const city = createGeographyNode(db, { parentId: country.id, type: 'CITY', name: 'Riyadh', code: 'RUH' }, OWNER);
  recordGeographicKnowledge(db, {
    geographyNodeId: city.id,
    title: 'Riyadh Commercial Zones 2024',
    content: 'Expired zoning table',
    source: 'Municipality Open Data',
    observedAt: '2024-01-01T00:00:00.000Z',
    validUntil: '2025-01-01T00:00:00.000Z',
    confidence: 80,
    verificationState: 'VERIFIED',
  }, REVIEWER);
  recordGeographicKnowledge(db, {
    geographyNodeId: city.id,
    title: 'Riyadh Footfall Estimate',
    content: 'Old observation without validUntil',
    source: 'Field Survey',
    observedAt: '2025-01-01T00:00:00.000Z',
    confidence: 75,
    verificationState: 'HIGH_CONFIDENCE',
  }, REVIEWER);
  const fresh = refreshGeographicKnowledgeFreshness(db, REVIEWER, { now: new Date('2026-06-01T00:00:00.000Z') });
  assert.equal(fresh.expired, 1);
  assert.equal(fresh.stale, 1);

  const gCap = addGenomeCapability(db, { genomeId: 'genome-fin-1', type: 'SKILL', key: 'decimal-audit', version: '2.0.0' }, OWNER);
  assert.equal(gCap.version, '2.0.0');
  const cv = createCurriculumVersion(db, { programId: prog.id, changeSummary: 'Initial v1 curriculum', source: 'Board' }, OWNER);
  assert.equal(cv.version, 1);
  const prop = proposeCurriculumChange(db, { programId: prog.id, curriculumVersionId: cv.id, title: 'Add ZATCA phase 2', rationale: 'Regulatory update' }, REVIEWER);
  assert.equal(prop.status, 'PROPOSED');

  // Eligible agent selection returns c1 while unexpired
  const eligible = selectEligibleCertifiedProfiles(db, { specialization: 'financial-audits', world: 'business' });
  assert.equal(eligible.length, 1);
  assert.equal(eligible[0].profileId, c1.id);

  // Refresh expiry in the future transitions certificate to RECERTIFICATION_REQUIRED
  const future = new Date(Date.now() + 30 * 86_400_000);
  const expRes = refreshCertificationExpiry(db, REVIEWER, { now: future });
  assert.equal(expRes.expiredCount, 1);
  db.close();
});

test('Robot Evolution & R&D Engine: WorkflowEngine, auto-suspend on 3 critical failures, experience promotion & orchestrated task execution', async () => {
  const db = openStore(':memory:');
  initializePrivateFactoryStore(db);

  // WorkflowEngine direct check
  const wf = new WorkflowEngine();
  wf.schedule({ id: 'wf-1', priority: 5 });
  await wf.execute('wf-1', async () => {});
  assert.equal(wf.trackState('wf-1').state, 'COMPLETED');

  // Certify a candidate and activate a factory robot
  const prog = createAcademyProgram(db, { title: 'Ops Evolution Track', specialization: 'ops-evo' }, OWNER);
  const cand = registerAcademicCandidate(db, { blueprintId: BLUEPRINT_ID, world: 'business', specialization: 'ops-evo', programId: prog.id }, OWNER);
  enrollAcademicCandidate(db, cand.id, OWNER);
  startAcademicCourse(db, cand.id, OWNER);
  completeAcademicCourse(db, cand.id, OWNER);
  recordAcademyExam(db, { profileId: cand.id, assessmentType: 'THEORY', score: 90, evidence: 'ok' }, EVALUATOR);
  completeAcademicLab(db, cand.id, OWNER);
  recordAcademyExam(db, { profileId: cand.id, assessmentType: 'PRACTICAL', score: 90, evidence: 'ok' }, EVALUATOR);
  recordAcademyExam(db, { profileId: cand.id, assessmentType: 'BLIND', score: 90, evidence: 'ok' }, EVALUATOR);
  reviewAcademyCertification(db, cand.id, REVIEWER, { validityDays: 180 });

  const created = createRobotCandidate(db, { name: 'Evo Ops Robot', world: 'business', specialization: 'ops-evo' }, OWNER);
  const active = linkAndActivateCertifiedRobot(db, { robotId: created.robot.id, academyProfileId: cand.id, intelligence: 90, skill: 88 }, OWNER);
  const task = createFactoryRobotTask(db, {
    robotId: active.id,
    missionId: 'mission-evo-1',
    title: 'Analyze weekly margin leaks',
    description: 'Check cost variance across active warehouses',
    priority: 'HIGH',
    activate: true,
  }, OWNER);

  // 1. Orchestrated execution fails closed NO_MODEL_CONFIGURED & returns task to ACTIVE
  await assert.rejects(
    () => executeOrchestratedRobotTask(db, { taskId: task.id }, OPS),
    /NO_MODEL_CONFIGURED/,
  );
  const taskAfterFail = db.prepare('SELECT status FROM factory_robot_tasks WHERE id=?').get(task.id);
  assert.equal(taskAfterFail.status, 'ACTIVE');

  // 2. Orchestrated execution with real gateway records Evidence + LearningLog + RobotEvolution (gen=1) + draft knowledge
  const execRes = await executeOrchestratedRobotTask(
    db,
    {
      taskId: task.id,
      spatialFacts: 'Warehouse distance = 12.4 km (Haversine).',
      grantedKnowledge: [{ title: 'Margin Rule', source: 'Internal Standard', version: 1, content: 'Target net margin >= 18%.' }],
    },
    OPS,
    { gateway: { complete: async () => ({ provider: 'verified-llm', model: 'jenan-pro-1', text: 'Margin leak isolated to cold-chain freight (+4.2%). [1]' }) } },
  );
  assert.equal(execRes.workflowState, 'COMPLETED');
  assert.equal(execRes.generation, 1);
  assert.equal(execRes.newExperience, 1);
  assert.ok(execRes.draftKnowledgeId);

  // 3. Experience promotion: unvalidated refused (409), validated promoted to DRAFT
  const unval = recordMissionPerformance(db, {
    profileId: cand.id,
    robotId: active.id,
    title: 'Unverified observation',
    outcome: 'SUCCESS',
    complexity: 60,
    qualityScore: 85,
    risk: 'LOW',
    validated: false,
  }, EVALUATOR);
  assert.throws(() => promoteValidatedExperienceToKnowledge(db, unval.experienceId, REVIEWER), /requires validation/i);

  const val = recordMissionPerformance(db, {
    profileId: cand.id,
    robotId: active.id,
    title: 'Validated cold-chain audit methodology',
    outcome: 'SUCCESS',
    complexity: 80,
    qualityScore: 95,
    risk: 'LOW',
    validated: true,
  }, EVALUATOR);
  const promoted = promoteValidatedExperienceToKnowledge(db, val.experienceId, REVIEWER);
  assert.equal(promoted.promoted, true);
  assert.equal(promoted.approvalState, 'DRAFT');

  // 4. Three repeated CRITICAL failures auto-suspend profile + robot & create retraining event
  for (let i = 1; i <= 3; i += 1) {
    const perf = recordMissionPerformance(db, {
      profileId: cand.id,
      robotId: active.id,
      title: `Critical failure #${i}`,
      outcome: 'FAILED',
      complexity: 90,
      qualityScore: 20,
      risk: 'CRITICAL',
      validated: true,
    }, EVALUATOR);
    if (i < 3) {
      assert.equal(perf.suspended, false);
    } else {
      assert.equal(perf.suspended, true);
      assert.ok(perf.retrainingEventId);
    }
  }
  const robotAfterSuspend = db.prepare('SELECT status FROM factory_robots WHERE id=?').get(active.id);
  assert.equal(robotAfterSuspend.status, 'SUSPENDED');

  const summary = getRobotEvolutionSummary(db);
  assert.equal(summary.totalEvolutions, 1);
  assert.equal(summary.retrainingEventsOpen, 1);
  assert.equal(summary.totalExperiences, 5);
  db.close();
});

test('HTTP /api/v1/academy/specialist-profiles & /api/v1/evolution/summary', async () => {
  const portalSecret = 'a'.repeat(48);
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
  const headers = { authorization: `Bearer ${portalSecret}` };

  try {
    const specRes = await fetch(`${base}/api/v1/academy/specialist-profiles`, { headers });
    assert.equal(specRes.status, 200);
    const specBody = await specRes.json();
    assert.equal(specBody.integrity.valid, true);
    assert.equal(specBody.profiles.length, 17);
    assert.equal(specBody.darkRobotIdentities.length, 17);
    assert.equal(specBody.darkRobotSoftwareCategories.length, 20);
    assert.equal(specBody.learningPhases.length, 8);

    const evoRes = await fetch(`${base}/api/v1/evolution/summary`, { headers });
    assert.equal(evoRes.status, 200);
    const evoBody = await evoRes.json();
    assert.equal(evoBody.totalEvolutions, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
