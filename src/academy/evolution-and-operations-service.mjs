/**
 * JENAN SECRET INTELLIGENCE WORLD — Academy Operations, Cohorts, Question Bank,
 * Sandbox Labs, Geography Freshness, Genome Capabilities & Curriculum Evolution Engine.
 *
 * Ported directly from Business World Cold Standby sources:
 *   - `services/academy/admin-academy-service.ts` (exam question bank, multiple-choice runner, lab pass gate)
 *   - `services/academy/workforce-service.ts` (cohorts with capacity caps, skill relations, agent languages,
 *     geography hierarchy + freshness decay, genome capabilities, certification expiry refresh,
 *     eligible certified agent selector, curriculum versions & change proposals)
 *
 * Constitutional Invariants:
 *   - `ensureAcademyOperationsSchema(db)` creates ONLY tables/indexes — ZERO automatic rows.
 *   - Multiple-choice robot exam runner NEVER fakes a model answer: fails closed with `EXAM_NO_MODEL`
 *     when no live authorized model gateway is supplied.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { recordAcademyExam } from './registry.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

const LEVEL_RANK = Object.freeze({ TRAINEE: 0, JUNIOR: 1, QUALIFIED: 2, ADVANCED: 3, EXPERT: 4, ELITE: 5 });
const SKILL_RELATION_TYPES = new Set(['RELATED', 'REQUIRED_TOOL', 'REQUIRED_KNOWLEDGE', 'REQUIRED_CERTIFICATION']);
const GEO_NODE_TYPES = new Set(['WORLD', 'COUNTRY', 'STATE', 'REGION', 'CITY', 'DISTRICT', 'TOWN', 'VILLAGE', 'LOCAL_ZONE', 'CUSTOM']);
const GEO_VERIFICATION_STATES = new Set(['VERIFIED', 'HIGH_CONFIDENCE', 'ESTIMATED', 'OUTDATED', 'UNKNOWN']);
const GENOME_CAP_TYPES = new Set(['SKILL', 'TOOL', 'KNOWLEDGE_PACK', 'GUARDRAIL', 'LANGUAGE', 'GEOGRAPHY']);

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_ac_${++spSeq}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const out = fn();
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return out;
  } catch (err) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw err;
  }
}

function requireAcademyActor(actor, roles = ['SUPER_ADMIN', 'ACADEMY_EVALUATOR', 'ACADEMY_REVIEWER']) {
  if (!actor || !roles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Academy operations authorization required', 403);
  }
}

function cleanText(val, key, max = 300) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

export function ensureAcademyOperationsSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_cohorts (
      id TEXT PRIMARY KEY,
      program_id TEXT NOT NULL REFERENCES academy_programs(id),
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      capacity INTEGER CHECK(capacity IS NULL OR capacity >= 1),
      status TEXT NOT NULL CHECK(status IN ('PLANNED','OPEN','IN_PROGRESS','COMPLETED','CLOSED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academy_cohort_enrollments (
      cohort_id TEXT NOT NULL REFERENCES academy_cohorts(id),
      profile_id TEXT NOT NULL REFERENCES academy_profiles(id),
      enrolled_by TEXT NOT NULL,
      enrolled_at TEXT NOT NULL,
      PRIMARY KEY(cohort_id, profile_id)
    );

    CREATE TABLE IF NOT EXISTS academy_exam_questions (
      id TEXT PRIMARY KEY,
      program_id TEXT NOT NULL REFERENCES academy_programs(id),
      assessment_type TEXT NOT NULL CHECK(assessment_type IN ('THEORY','PRACTICAL','BLIND','REAL_WORLD')),
      sequence INTEGER NOT NULL,
      prompt TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 1 CHECK(points BETWEEN 1 AND 100),
      options_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_academy_exam_q ON academy_exam_questions(program_id, assessment_type, is_active);

    CREATE TABLE IF NOT EXISTS academy_sandbox_lab_runs (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES academy_profiles(id),
      lab_id TEXT NOT NULL REFERENCES academy_labs(id),
      status TEXT NOT NULL CHECK(status IN ('PASSED','FAILED','ABORTED')),
      score INTEGER CHECK(score IS NULL OR score BETWEEN 0 AND 100),
      evidence_json TEXT NOT NULL,
      evaluator_id TEXT NOT NULL,
      completed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_academy_lab_runs ON academy_sandbox_lab_runs(profile_id, lab_id, status);

    CREATE TABLE IF NOT EXISTS academy_skill_relations (
      source_skill_id TEXT NOT NULL REFERENCES academy_skills(id),
      target_skill_id TEXT NOT NULL REFERENCES academy_skills(id),
      relation_type TEXT NOT NULL CHECK(relation_type IN ('RELATED','REQUIRED_TOOL','REQUIRED_KNOWLEDGE','REQUIRED_CERTIFICATION')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY(source_skill_id, target_skill_id, relation_type),
      CHECK(source_skill_id != target_skill_id)
    );

    CREATE TABLE IF NOT EXISTS academy_agent_languages (
      profile_id TEXT NOT NULL REFERENCES academy_profiles(id),
      language_code TEXT NOT NULL,
      proficiency TEXT NOT NULL CHECK(proficiency IN ('TRAINEE','JUNIOR','QUALIFIED','ADVANCED','EXPERT','ELITE')),
      business_language INTEGER NOT NULL DEFAULT 0 CHECK(business_language IN (0,1)),
      local_terminology INTEGER NOT NULL DEFAULT 0 CHECK(local_terminology IN (0,1)),
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(profile_id, language_code)
    );

    CREATE TABLE IF NOT EXISTS academy_geography_nodes (
      id TEXT PRIMARY KEY,
      parent_id TEXT REFERENCES academy_geography_nodes(id),
      type TEXT NOT NULL CHECK(type IN ('WORLD','COUNTRY','STATE','REGION','CITY','DISTRICT','TOWN','VILLAGE','LOCAL_ZONE','CUSTOM')),
      name TEXT NOT NULL,
      code TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academy_geographic_knowledge (
      id TEXT PRIMARY KEY,
      geography_node_id TEXT NOT NULL REFERENCES academy_geography_nodes(id),
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT NOT NULL,
      source_type TEXT NOT NULL,
      industry TEXT,
      observed_at TEXT NOT NULL,
      valid_until TEXT,
      confidence INTEGER NOT NULL CHECK(confidence BETWEEN 0 AND 100),
      verification_state TEXT NOT NULL CHECK(verification_state IN ('VERIFIED','HIGH_CONFIDENCE','ESTIMATED','OUTDATED','UNKNOWN')),
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_academy_geo_knowledge_state ON academy_geographic_knowledge(verification_state, valid_until);

    CREATE TABLE IF NOT EXISTS academy_genome_capabilities (
      id TEXT PRIMARY KEY,
      genome_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('SKILL','TOOL','KNOWLEDGE_PACK','GUARDRAIL','LANGUAGE','GEOGRAPHY')),
      capability_key TEXT NOT NULL,
      version TEXT NOT NULL DEFAULT '1.0.0',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(genome_id, type, capability_key)
    );

    CREATE TABLE IF NOT EXISTS academy_curriculum_versions (
      id TEXT PRIMARY KEY,
      program_id TEXT NOT NULL REFERENCES academy_programs(id),
      version INTEGER NOT NULL,
      change_summary TEXT NOT NULL,
      source TEXT,
      status TEXT NOT NULL CHECK(status IN ('DRAFT','APPROVED','ARCHIVED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(program_id, version)
    );

    CREATE TABLE IF NOT EXISTS academy_curriculum_proposals (
      id TEXT PRIMARY KEY,
      program_id TEXT NOT NULL REFERENCES academy_programs(id),
      curriculum_version_id TEXT REFERENCES academy_curriculum_versions(id),
      source_experience_id TEXT,
      title TEXT NOT NULL,
      rationale TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED')),
      proposed_by TEXT NOT NULL,
      reviewed_by TEXT,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
  `);
}

function opsAudit(db, actorId, event, entityId, metadata = {}) {
  run(
    db,
    'INSERT INTO academy_audit(id,actor_id,event,entity_id,metadata,at) VALUES(?,?,?,?,?,?)',
    randomUUID(),
    actorId,
    event,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

export function createAcademyCohort(db, input, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN']);
  const programId = cleanText(input?.programId, 'programId', 120);
  if (!get(db, 'SELECT id FROM academy_programs WHERE id=?', programId)) {
    throw new DomainError('Academy program not found', 404);
  }
  const code = cleanText(input?.code, 'code', 60).toUpperCase();
  const title = cleanText(input?.title, 'title', 200);
  const capacity = input?.capacity == null ? null : Number(input.capacity);
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 10_000)) {
    throw new DomainError('Cohort capacity must be integer 1..10000 or null', 400);
  }
  const id = randomUUID();
  const ts = nowIso();
  run(
    db,
    `INSERT INTO academy_cohorts (id, program_id, code, title, capacity, status, created_by, created_at)
     VALUES (?,?,?,?,?,'OPEN',?,?)`,
    id,
    programId,
    code,
    title,
    capacity,
    actor.id,
    ts,
  );
  opsAudit(db, actor.id, 'cohort.created', id, { code, capacity });
  return Object.freeze({ id, programId, code, title, capacity, status: 'OPEN', createdAt: ts });
}

/** Ported from `workforce-service.ts` (`enrollProfileInCohort`) with atomic capacity enforcement. */
export function enrollProfileInCohort(db, { profileId, cohortId }, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN']);

  return transact(db, () => {
    const cohort = get(db, 'SELECT * FROM academy_cohorts WHERE id=?', cohortId);
    if (!cohort) throw new DomainError('Academy cohort not found', 404);
    const profile = get(db, 'SELECT * FROM academy_profiles WHERE id=?', profileId);
    if (!profile) throw new DomainError('Academy candidate not found', 404);

    const existing = get(
      db,
      'SELECT * FROM academy_cohort_enrollments WHERE cohort_id=? AND profile_id=?',
      cohortId,
      profileId,
    );
    if (existing) return Object.freeze({ cohortId, profileId, enrolled: true, alreadyEnrolled: true });

    if (cohort.capacity !== null) {
      const count = get(db, 'SELECT COUNT(*) AS n FROM academy_cohort_enrollments WHERE cohort_id=?', cohortId).n;
      if (count >= cohort.capacity) {
        throw new DomainError('Academy cohort capacity reached', 409);
      }
    }
    const ts = nowIso();
    run(
      db,
      'INSERT INTO academy_cohort_enrollments (cohort_id, profile_id, enrolled_by, enrolled_at) VALUES (?,?,?,?)',
      cohortId,
      profileId,
      actor.id,
      ts,
    );
    if (profile.status === 'CANDIDATE') {
      run(db, `UPDATE academy_profiles SET status='ENROLLED', updated_at=? WHERE id=?`, ts, profileId);
    }
    opsAudit(db, actor.id, 'cohort.enrollment.created', `${cohortId}:${profileId}`, { cohortId, profileId });
    return Object.freeze({ cohortId, profileId, enrolled: true, alreadyEnrolled: false, enrolledAt: ts });
  });
}

export function addExamQuestion(db, input, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(input, { context: 'academy.addExamQuestion' });

  const programId = cleanText(input?.programId, 'programId', 120);
  if (!get(db, 'SELECT id FROM academy_programs WHERE id=?', programId)) {
    throw new DomainError('Academy program not found', 404);
  }
  const assessmentType = String(input?.assessmentType || '').toUpperCase();
  if (!['THEORY', 'PRACTICAL', 'BLIND', 'REAL_WORLD'].includes(assessmentType)) {
    throw new DomainError('Invalid assessmentType', 400);
  }
  const prompt = cleanText(input?.prompt, 'prompt', 4000);
  const points = Number(input?.points ?? 1);
  if (!Number.isInteger(points) || points < 1 || points > 100) {
    throw new DomainError('Question points must be 1..100', 400);
  }
  const options = Array.isArray(input?.options) ? input.options : [];
  if (options.length < 2 || options.length > 8) {
    throw new DomainError('Question requires 2..8 options', 400);
  }
  const cleanOptions = options.map((opt, i) => ({
    label: cleanText(opt?.label, `options[${i}].label`, 400),
    isCorrect: Boolean(opt?.isCorrect),
  }));
  const correctCount = cleanOptions.filter((o) => o.isCorrect).length;
  if (correctCount !== 1) {
    throw new DomainError('Each multiple-choice question must have exactly one correct option', 400);
  }

  return transact(db, () => {
    const seqRow = get(
      db,
      'SELECT COALESCE(MAX(sequence), 0) AS maxSeq FROM academy_exam_questions WHERE program_id=? AND assessment_type=?',
      programId,
      assessmentType,
    );
    const id = randomUUID();
    const ts = nowIso();
    run(
      db,
      `INSERT INTO academy_exam_questions (id, program_id, assessment_type, sequence, prompt, points, options_json, is_active, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,1,?,?)`,
      id,
      programId,
      assessmentType,
      seqRow.maxSeq + 1,
      prompt,
      points,
      JSON.stringify(cleanOptions),
      actor.id,
      ts,
    );
    opsAudit(db, actor.id, 'exam.question.created', id, { programId, assessmentType });
    return Object.freeze({ id, programId, assessmentType, sequence: seqRow.maxSeq + 1, points, optionCount: cleanOptions.length });
  });
}

/** Ported from `services/academy/admin-academy-service.ts`. */
export function parseChosenOption(text, optionCount) {
  const match = /\d+/.exec(String(text || ''));
  if (!match) return null;
  const chosen = Number(match[0]);
  return chosen >= 1 && chosen <= optionCount ? chosen : null;
}

/**
 * Ported from `services/academy/admin-academy-service.ts` (`runRobotExam`):
 * Puts active multiple-choice questions to an authorized model gateway and grades deterministically.
 * Fails closed with `EXAM_NO_MODEL` when no real model provider is configured (zero fabrication!).
 */
export async function runRobotMultipleChoiceExam(db, { profileId, assessmentType }, actor, { gateway = null } = {}) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN', 'ACADEMY_EVALUATOR']);

  const profile = get(db, 'SELECT * FROM academy_profiles WHERE id=?', profileId);
  if (!profile) throw new DomainError('Academic profile not found', 404);
  const questions = all(
    db,
    'SELECT * FROM academy_exam_questions WHERE program_id=? AND assessment_type=? AND is_active=1 ORDER BY sequence ASC',
    profile.program_id,
    assessmentType,
  );
  if (questions.length === 0) {
    throw new DomainError('EXAM_HAS_NO_QUESTIONS: Add questions before running exam', 409);
  }
  if (!gateway || typeof gateway.complete !== 'function') {
    throw new DomainError('EXAM_NO_MODEL: Awaiting configured AI provider; exam was not simulated', 503);
  }

  const answers = [];
  let modelInfo = null;
  for (const q of questions) {
    const opts = JSON.parse(q.options_json);
    const promptText = [
      `You are a candidate robot in training (${profile.specialization}).`,
      'Answer by replying with the number of the single correct option only.',
      `Question: ${q.prompt}`,
      ...opts.map((o, idx) => `${idx + 1}. ${o.label}`),
    ].join('\n');
    const resp = await gateway.complete({ taskType: 'analysis', prompt: promptText });
    if (!resp || resp.provider === 'fallback') {
      throw new DomainError('EXAM_NO_MODEL: No live AI model configured; exam was not recorded', 503);
    }
    modelInfo = { provider: resp.provider, model: resp.model };
    const chosen = parseChosenOption(resp.text, opts.length);
    const correct = chosen !== null && Boolean(opts[chosen - 1]?.isCorrect);
    answers.push({ questionId: q.id, chosen, correct, points: q.points });
  }

  const totalPoints = answers.reduce((s, a) => s + a.points, 0);
  const earnedPoints = answers.reduce((s, a) => s + (a.correct ? a.points : 0), 0);
  const score = Math.round((earnedPoints / totalPoints) * 100);

  const recorded = recordAcademyExam(
    db,
    {
      profileId,
      assessmentType,
      score,
      evidence: JSON.stringify({ method: 'model-multiple-choice', model: modelInfo, earnedPoints, totalPoints, answers }),
    },
    actor,
  );
  return Object.freeze({ ...recorded, earnedPoints, totalPoints, model: modelInfo, questionCount: answers.length });
}

export function recordSandboxLabRun(db, { profileId, labId, status, score = null, evidence = {} }, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN', 'ACADEMY_EVALUATOR']);
  assertSovereignSanitizedPayload(evidence, { context: 'academy.sandboxLabRun' });

  if (!['PASSED', 'FAILED', 'ABORTED'].includes(status)) {
    throw new DomainError("Lab run status must be 'PASSED', 'FAILED', or 'ABORTED'", 400);
  }
  const profile = get(db, 'SELECT * FROM academy_profiles WHERE id=?', profileId);
  if (!profile) throw new DomainError('Academic profile not found', 404);
  const lab = get(db, 'SELECT * FROM academy_labs WHERE id=?', labId);
  if (!lab) throw new DomainError('Academy lab not found', 404);
  if (lab.provider_readiness === 'AWAITING_AI_PROVIDER') {
    throw new DomainError('Lab awaits AI provider; cannot record local run', 409);
  }
  const id = randomUUID();
  const ts = nowIso();
  run(
    db,
    `INSERT INTO academy_sandbox_lab_runs (id, profile_id, lab_id, status, score, evidence_json, evaluator_id, completed_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    id,
    profileId,
    labId,
    status,
    score,
    JSON.stringify(evidence),
    actor.id,
    ts,
  );
  opsAudit(db, actor.id, 'sandbox.lab.run_recorded', id, { profileId, labId, status, score });
  return Object.freeze({ id, profileId, labId, status, score, completedAt: ts });
}

/** Ported from `workforce-service.ts` (`refreshCertificationExpiry`): expires stale certificates cleanly. */
export function refreshCertificationExpiry(db, actor, { now = new Date() } = {}) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN', 'ACADEMY_REVIEWER']);
  const iso = now.toISOString();
  const res = run(
    db,
    `UPDATE academy_certifications SET status='RECERTIFICATION_REQUIRED' WHERE status='CERTIFIED' AND expires_at <= ?`,
    iso,
  );
  if (res.changes > 0) {
    opsAudit(db, actor.id, 'certification.expiry.refreshed', 'batch', { expiredCount: res.changes, at: iso });
  }
  return Object.freeze({ expiredCount: res.changes, checkedAt: iso });
}

export function addSkillRelation(db, { sourceSkillId, targetSkillId, relationType }, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN']);
  if (!SKILL_RELATION_TYPES.has(relationType)) throw new DomainError('Invalid skill relationType', 400);
  if (sourceSkillId === targetSkillId) throw new DomainError('A skill cannot relate to itself', 400);
  run(
    db,
    `INSERT OR IGNORE INTO academy_skill_relations (source_skill_id, target_skill_id, relation_type, created_by, created_at)
     VALUES (?,?,?,?,?)`,
    sourceSkillId,
    targetSkillId,
    relationType,
    actor.id,
    nowIso(),
  );
  opsAudit(db, actor.id, 'skill.relation.added', `${sourceSkillId}:${targetSkillId}`, { relationType });
  return Object.freeze({ sourceSkillId, targetSkillId, relationType });
}

export function setAgentLanguageProficiency(db, { profileId, languageCode, proficiency, businessLanguage = false, localTerminology = false }, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN', 'ACADEMY_EVALUATOR']);
  const code = String(languageCode || '').trim().toLowerCase();
  if (!/^[a-z]{2,3}(?:-[a-z]{2,4})?$/.test(code)) throw new DomainError('Invalid BCP-47 languageCode', 400);
  if (!(proficiency in LEVEL_RANK)) throw new DomainError('Invalid proficiency level', 400);
  if (!get(db, 'SELECT id FROM academy_profiles WHERE id=?', profileId)) throw new DomainError('Academic profile not found', 404);

  const ts = nowIso();
  run(
    db,
    `INSERT INTO academy_agent_languages (profile_id, language_code, proficiency, business_language, local_terminology, updated_by, updated_at)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(profile_id, language_code) DO UPDATE SET proficiency=excluded.proficiency, business_language=excluded.business_language, local_terminology=excluded.local_terminology, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    profileId,
    code,
    proficiency,
    businessLanguage ? 1 : 0,
    localTerminology ? 1 : 0,
    actor.id,
    ts,
  );
  opsAudit(db, actor.id, 'agent.language.updated', `${profileId}:${code}`, { proficiency });
  return Object.freeze({ profileId, languageCode: code, proficiency, businessLanguage: Boolean(businessLanguage), localTerminology: Boolean(localTerminology) });
}

export function createGeographyNode(db, { parentId = null, type, name, code = null, metadata = {} }, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(metadata, { context: 'academy.createGeographyNode' });
  if (!GEO_NODE_TYPES.has(type)) throw new DomainError('Invalid geography node type', 400);
  if (parentId && !get(db, 'SELECT id FROM academy_geography_nodes WHERE id=?', parentId)) {
    throw new DomainError('Geography parent not found', 404);
  }
  const id = randomUUID();
  const ts = nowIso();
  run(
    db,
    `INSERT INTO academy_geography_nodes (id, parent_id, type, name, code, metadata_json, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    id,
    parentId,
    type,
    cleanText(name, 'name', 160),
    code ? cleanText(code, 'code', 40) : null,
    JSON.stringify(metadata),
    actor.id,
    ts,
  );
  opsAudit(db, actor.id, 'geography.node.created', id, { type });
  return Object.freeze({ id, parentId, type, name: cleanText(name, 'name', 160), code });
}

export function recordGeographicKnowledge(db, input, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN', 'ACADEMY_REVIEWER']);
  assertSovereignSanitizedPayload(input, { context: 'academy.recordGeographicKnowledge' });
  const nodeId = cleanText(input?.geographyNodeId, 'geographyNodeId', 120);
  if (!get(db, 'SELECT id FROM academy_geography_nodes WHERE id=?', nodeId)) {
    throw new DomainError('Geography node not found', 404);
  }
  const confidence = Number(input?.confidence ?? 0);
  if (!Number.isInteger(confidence) || confidence < 0 || confidence > 100) {
    throw new DomainError('Geographic confidence must be integer 0..100', 400);
  }
  const state = String(input?.verificationState || 'UNKNOWN').toUpperCase();
  if (!GEO_VERIFICATION_STATES.has(state)) throw new DomainError('Invalid verificationState', 400);

  const id = randomUUID();
  const ts = nowIso();
  run(
    db,
    `INSERT INTO academy_geographic_knowledge
     (id, geography_node_id, title, content, source, source_type, industry, observed_at, valid_until, confidence, verification_state, recorded_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    nodeId,
    cleanText(input?.title, 'title', 240),
    cleanText(input?.content, 'content', 20000),
    cleanText(input?.source, 'source', 300),
    cleanText(input?.sourceType || 'OFFICIAL_REGISTRY', 'sourceType', 80),
    input?.industry ? cleanText(input.industry, 'industry', 120) : null,
    input?.observedAt || ts,
    input?.validUntil || null,
    confidence,
    state,
    actor.id,
    ts,
  );
  opsAudit(db, actor.id, 'geography.knowledge.recorded', id, { nodeId, state });
  return Object.freeze({ id, geographyNodeId: nodeId, verificationState: state, confidence });
}

/** Ported from `workforce-service.ts` (`refreshGeographicKnowledgeFreshness`). */
export function refreshGeographicKnowledgeFreshness(db, actor, { now = new Date() } = {}) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN', 'ACADEMY_REVIEWER']);
  const isoNow = now.toISOString();
  const staleCutoff = new Date(now.getTime() - 180 * 86_400_000).toISOString();

  const expired = run(
    db,
    `UPDATE academy_geographic_knowledge SET verification_state='OUTDATED' WHERE valid_until IS NOT NULL AND valid_until <= ? AND verification_state != 'OUTDATED'`,
    isoNow,
  ).changes;
  const stale = run(
    db,
    `UPDATE academy_geographic_knowledge SET verification_state='ESTIMATED' WHERE valid_until IS NULL AND observed_at <= ? AND verification_state IN ('VERIFIED','HIGH_CONFIDENCE')`,
    staleCutoff,
  ).changes;
  if (expired > 0 || stale > 0) {
    opsAudit(db, actor.id, 'geography.freshness.refreshed', 'batch', { expired, stale });
  }
  return Object.freeze({ expired, stale });
}

export function addGenomeCapability(db, { genomeId, type, key, version = '1.0.0', metadata = {} }, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(metadata, { context: 'academy.addGenomeCapability' });
  if (!GENOME_CAP_TYPES.has(type)) throw new DomainError('Invalid genome capability type', 400);
  const id = randomUUID();
  const ts = nowIso();
  run(
    db,
    `INSERT INTO academy_genome_capabilities (id, genome_id, type, capability_key, version, metadata_json, updated_by, updated_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(genome_id, type, capability_key) DO UPDATE SET version=excluded.version, metadata_json=excluded.metadata_json, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    id,
    cleanText(genomeId, 'genomeId', 120),
    type,
    cleanText(key, 'key', 120),
    cleanText(version, 'version', 40),
    JSON.stringify(metadata),
    actor.id,
    ts,
  );
  opsAudit(db, actor.id, 'genome.capability.added', `${genomeId}:${type}:${key}`, { version });
  return Object.freeze({ genomeId, type, key, version });
}

export function createCurriculumVersion(db, { programId, changeSummary, source = null }, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN']);
  if (!get(db, 'SELECT id FROM academy_programs WHERE id=?', programId)) {
    throw new DomainError('Academy program not found', 404);
  }
  return transact(db, () => {
    const latest = get(db, 'SELECT COALESCE(MAX(version), 0) AS v FROM academy_curriculum_versions WHERE program_id=?', programId).v;
    const version = latest + 1;
    const id = randomUUID();
    const ts = nowIso();
    run(
      db,
      `INSERT INTO academy_curriculum_versions (id, program_id, version, change_summary, source, status, created_by, created_at)
       VALUES (?,?,?,?,?,'DRAFT',?,?)`,
      id,
      programId,
      version,
      cleanText(changeSummary, 'changeSummary', 2000),
      source ? cleanText(source, 'source', 300) : null,
      actor.id,
      ts,
    );
    opsAudit(db, actor.id, 'curriculum.version.created', id, { programId, version });
    return Object.freeze({ id, programId, version, status: 'DRAFT', createdAt: ts });
  });
}

export function proposeCurriculumChange(db, { programId, curriculumVersionId = null, sourceExperienceId = null, title, rationale }, actor) {
  ensureAcademyOperationsSchema(db);
  requireAcademyActor(actor, ['SUPER_ADMIN', 'ACADEMY_REVIEWER', 'ACADEMY_EVALUATOR']);
  if (!get(db, 'SELECT id FROM academy_programs WHERE id=?', programId)) {
    throw new DomainError('Academy program not found', 404);
  }
  const id = randomUUID();
  const ts = nowIso();
  run(
    db,
    `INSERT INTO academy_curriculum_proposals (id, program_id, curriculum_version_id, source_experience_id, title, rationale, status, proposed_by, created_at)
     VALUES (?,?,?,?,?,?,'PROPOSED',?,?)`,
    id,
    programId,
    curriculumVersionId,
    sourceExperienceId,
    cleanText(title, 'title', 240),
    cleanText(rationale, 'rationale', 4000),
    actor.id,
    ts,
  );
  opsAudit(db, actor.id, 'curriculum.change.proposed', id, { programId, sourceExperienceId });
  return Object.freeze({ id, programId, status: 'PROPOSED', createdAt: ts });
}

/** Ported from `workforce-service.ts` (`selectEligibleAgents`) over SQLite Academy records. */
export function selectEligibleCertifiedProfiles(db, { specialization = null, world = null, requiredSkillIds = [], minimumLevel = 'QUALIFIED', limit = 10 } = {}) {
  ensureAcademyOperationsSchema(db);
  const minRank = LEVEL_RANK[minimumLevel] ?? LEVEL_RANK.QUALIFIED;
  const clauses = ["p.status='CERTIFIED'", "c.status='CERTIFIED'", 'c.expires_at > ?'];
  const params = [nowIso()];
  if (specialization) { clauses.push('p.specialization=?'); params.push(specialization); }
  if (world) { clauses.push('p.world=?'); params.push(world); }

  const rows = all(
    db,
    `SELECT p.*, c.id AS cert_id, c.expires_at AS cert_expires_at
     FROM academy_profiles p
     JOIN academy_certifications c ON c.profile_id = p.id
     WHERE ${clauses.join(' AND ')}`,
    ...params,
  );

  const reqSkills = [...new Set(requiredSkillIds)];
  const matched = [];
  for (const r of rows) {
    if (reqSkills.length > 0) {
      const passports = all(db, 'SELECT skill_id, level FROM academy_skill_passports WHERE profile_id=?', r.id);
      const ok = reqSkills.every((sid) =>
        passports.some((ps) => ps.skill_id === sid && (LEVEL_RANK[ps.level] ?? -1) >= minRank),
      );
      if (!ok) continue;
    }
    const composite = r.theory_score + r.practical_score + r.blind_score + r.real_world_score;
    matched.push({
      profileId: r.id,
      blueprintId: r.blueprint_id,
      world: r.world,
      specialization: r.specialization,
      certificateId: r.cert_id,
      expiresAt: r.cert_expires_at,
      totalExamScore: composite,
    });
  }
  return matched
    .sort((a, b) => b.totalExamScore - a.totalExamScore)
    .slice(0, Math.max(1, Math.min(100, Number(limit) || 10)))
    .map((m) => Object.freeze(m));
}
