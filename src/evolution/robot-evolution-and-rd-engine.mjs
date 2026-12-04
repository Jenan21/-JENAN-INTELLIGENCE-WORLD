/**
 * JENAN SECRET INTELLIGENCE WORLD — Robot Evolution, Performance Feedback,
 * Experience-to-Knowledge Promotion & Governed Task Workflow Execution Engine.
 *
 * Ported directly from verified Business World Cold Standby sources:
 *   - `services/academy/workforce-service.ts` (`recordMissionPerformance`, `promoteValidatedExperienceToKnowledge`)
 *   - `services/orchestration/workflow-engine.ts` (`WorkflowEngine`)
 *   - `services/orchestration/task-execution.ts` (`executeRobotTask`, atomic `STALE_RUN_MS` task claim,
 *     certification check, governed knowledge + deterministic spatial context composition,
 *     `Evidence` + `LearningLog` + `RobotEvolution` generation counter + draft shared knowledge creation)
 *
 * Constitutional Invariants:
 *   - `ensureRobotEvolutionSchema(db)` creates ONLY tables/indexes — ZERO automatic rows.
 *   - Repeated critical failures (3+) automatically suspend the robot & queue retraining.
 *   - Raw experience can NEVER be promoted to knowledge without independent validation (`validated === true`).
 *   - Task execution fails closed with `NO_MODEL_CONFIGURED` if no real authorized model provider is supplied.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { composeTaskPrompt, knowledgeTerms } from '../orchestration/prompt-context.mjs';
import { createVersionedKnowledge } from '../knowledge/versioned-knowledge-and-intake.mjs';

export const STALE_RUN_MS = 10 * 60 * 1000;

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_evo_${++spSeq}`;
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

function requireEvolutionActor(actor, roles = ['SUPER_ADMIN', 'ACADEMY_EVALUATOR', 'OPS_COMMANDER']) {
  if (!actor || !roles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Robot evolution & R&D authorization required', 403);
  }
}

/** Ported from `services/orchestration/workflow-engine.ts`. */
export class WorkflowEngine {
  constructor() {
    this.executions = new Map();
  }

  schedule(mission) {
    if (this.executions.has(mission.id)) {
      throw new DomainError(`Mission already scheduled: ${mission.id}`, 409);
    }
    const execution = { ...mission, state: 'QUEUED' };
    this.executions.set(mission.id, execution);
    return execution;
  }

  trackState(id) {
    return this.executions.get(id);
  }

  list() {
    return [...this.executions.values()].sort((a, b) => (b.priority || 0) - (a.priority || 0));
  }

  async execute(id, handler) {
    const execution = this.executions.get(id);
    if (!execution) throw new DomainError(`Mission not found: ${id}`, 404);
    execution.state = 'RUNNING';
    execution.startedAt = nowIso();
    try {
      await handler(execution);
      execution.state = 'COMPLETED';
      execution.completedAt = nowIso();
    } catch (error) {
      execution.state = 'FAILED';
      execution.error = error instanceof Error ? error.message : 'Unknown workflow failure';
      throw error;
    }
    return execution;
  }
}

export function ensureRobotEvolutionSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS robot_reputation_scores (
      profile_id TEXT PRIMARY KEY REFERENCES academy_profiles(id),
      quality_score INTEGER NOT NULL DEFAULT 70 CHECK(quality_score BETWEEN 0 AND 100),
      reliability_score INTEGER NOT NULL DEFAULT 70 CHECK(reliability_score BETWEEN 0 AND 100),
      trust_score INTEGER NOT NULL DEFAULT 70 CHECK(trust_score BETWEEN 0 AND 100),
      last_verified_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS robot_academic_experiences (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES academy_profiles(id),
      robot_id TEXT,
      mission_id TEXT,
      evidence_id TEXT,
      title TEXT NOT NULL,
      outcome TEXT NOT NULL CHECK(outcome IN ('SUCCESS','PARTIAL','FAILED')),
      complexity INTEGER NOT NULL CHECK(complexity BETWEEN 0 AND 100),
      quality_score INTEGER NOT NULL CHECK(quality_score BETWEEN 0 AND 100),
      risk TEXT NOT NULL CHECK(risk IN ('LOW','MEDIUM','HIGH','CRITICAL')),
      validated INTEGER NOT NULL DEFAULT 0 CHECK(validated IN (0,1)),
      knowledge_entry_id TEXT,
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_robot_exp_profile ON robot_academic_experiences(profile_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS robot_retraining_events (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES academy_profiles(id),
      reason TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ASSIGNED','IN_PROGRESS','COMPLETED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_robot_retrain_profile ON robot_retraining_events(profile_id, status);

    CREATE TABLE IF NOT EXISTS robot_evolutions (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL REFERENCES factory_robots(id),
      generation INTEGER NOT NULL,
      experience_delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_robot_evolutions_robot ON robot_evolutions(robot_id, generation DESC);

    CREATE TABLE IF NOT EXISTS robot_learning_logs (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL REFERENCES factory_robots(id),
      robot_task_id TEXT,
      mission_id TEXT,
      signal TEXT NOT NULL,
      score_before INTEGER NOT NULL,
      score_after INTEGER NOT NULL,
      feedback TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS robot_task_evidences (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL REFERENCES factory_robots(id),
      robot_task_id TEXT,
      mission_id TEXT,
      type TEXT NOT NULL,
      description TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0 CHECK(verified IN (0,1)),
      metadata_json TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
  `);
}

/**
 * Ported from `services/academy/workforce-service.ts` (`recordMissionPerformance`):
 * Records real mission outcome, updates quality/reliability/trust scores, and
 * auto-suspends + queues retraining on 3 repeated CRITICAL failures.
 */
export function recordMissionPerformance(db, input, actor) {
  ensureRobotEvolutionSchema(db);
  requireEvolutionActor(actor, ['SUPER_ADMIN', 'ACADEMY_EVALUATOR', 'OPS_COMMANDER']);
  assertSovereignSanitizedPayload(input, { context: 'evolution.recordMissionPerformance' });

  const profileId = String(input?.profileId || '').trim();
  const title = String(input?.title || '').trim();
  const outcome = String(input?.outcome || '').toUpperCase();
  const risk = String(input?.risk || 'LOW').toUpperCase();
  const complexity = Number(input?.complexity);
  const qualityScore = Number(input?.qualityScore);
  const validated = Boolean(input?.validated);

  if (!profileId || !title) throw new DomainError('profileId and title are required', 400);
  if (!['SUCCESS', 'PARTIAL', 'FAILED'].includes(outcome)) throw new DomainError('Invalid outcome', 400);
  if (!['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(risk)) throw new DomainError('Invalid risk level', 400);
  if (!Number.isInteger(complexity) || complexity < 0 || complexity > 100) {
    throw new DomainError('complexity must be integer 0..100', 400);
  }
  if (!Number.isInteger(qualityScore) || qualityScore < 0 || qualityScore > 100) {
    throw new DomainError('qualityScore must be integer 0..100', 400);
  }

  return transact(db, () => {
    const profile = get(db, 'SELECT * FROM academy_profiles WHERE id=?', profileId);
    if (!profile) throw new DomainError('Academic profile not found', 404);

    const expId = randomUUID();
    const ts = nowIso();
    run(
      db,
      `INSERT INTO robot_academic_experiences
       (id, profile_id, robot_id, mission_id, evidence_id, title, outcome, complexity, quality_score, risk, validated, recorded_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      expId,
      profileId,
      input?.robotId || null,
      input?.missionId || null,
      input?.evidenceId || null,
      title.slice(0, 240),
      outcome,
      complexity,
      qualityScore,
      risk,
      validated ? 1 : 0,
      actor.id,
      ts,
    );

    const rep = get(db, 'SELECT * FROM robot_reputation_scores WHERE profile_id=?', profileId) || {
      quality_score: 70,
      reliability_score: 70,
      trust_score: 70,
      last_verified_at: null,
    };

    const isSuccess = outcome === 'SUCCESS';
    const recentNonSuccess = isSuccess
      ? 0
      : all(
        db,
        `SELECT outcome FROM robot_academic_experiences WHERE profile_id=? ORDER BY created_at DESC, rowid DESC LIMIT 3`,
        profileId,
      ).filter((r) => r.outcome !== 'SUCCESS').length;

    const shouldSuspend = !isSuccess && risk === 'CRITICAL' && recentNonSuccess >= 3;
    const nextRealWorld = Math.round((profile.real_world_score + qualityScore) / 2);
    const nextQuality = Math.round((rep.quality_score + qualityScore) / 2);
    const nextReliability = Math.max(0, Math.min(100, rep.reliability_score + (isSuccess ? 5 : -10)));
    const nextTrust = Math.max(0, Math.min(100, rep.trust_score + (isSuccess && validated ? 5 : -10)));

    run(
      db,
      `INSERT INTO robot_reputation_scores (profile_id, quality_score, reliability_score, trust_score, last_verified_at, updated_at)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(profile_id) DO UPDATE SET quality_score=excluded.quality_score, reliability_score=excluded.reliability_score, trust_score=excluded.trust_score, last_verified_at=excluded.last_verified_at, updated_at=excluded.updated_at`,
      profileId,
      nextQuality,
      nextReliability,
      nextTrust,
      validated ? ts : rep.last_verified_at,
      ts,
    );

    run(
      db,
      `UPDATE academy_profiles SET real_world_score=?, status=?, updated_at=? WHERE id=?`,
      nextRealWorld,
      shouldSuspend ? 'SUSPENDED' : profile.status,
      ts,
      profileId,
    );

    let retrainingEventId = null;
    if (shouldSuspend) {
      retrainingEventId = randomUUID();
      run(
        db,
        `INSERT INTO robot_retraining_events (id, profile_id, reason, status, created_by, created_at)
         VALUES (?,?,'Repeated critical mission failures','ASSIGNED',?,?)`,
        retrainingEventId,
        profileId,
        actor.id,
        ts,
      );
      if (input?.robotId) {
        run(db, `UPDATE factory_robots SET status='SUSPENDED', updated_at=? WHERE id=?`, ts, input.robotId);
      }
    }

    return Object.freeze({
      experienceId: expId,
      profileId,
      outcome,
      suspended: shouldSuspend,
      retrainingEventId,
      scores: Object.freeze({
        realWorldScore: nextRealWorld,
        qualityScore: nextQuality,
        reliabilityScore: nextReliability,
        trustScore: nextTrust,
      }),
    });
  });
}

/**
 * Ported from `services/academy/workforce-service.ts` (`promoteValidatedExperienceToKnowledge`):
 * Converts ONLY independently validated mission experience into a DRAFT versioned knowledge record.
 */
export function promoteValidatedExperienceToKnowledge(db, experienceId, actor) {
  ensureRobotEvolutionSchema(db);
  requireEvolutionActor(actor, ['SUPER_ADMIN', 'ACADEMY_REVIEWER']);

  const exp = get(db, 'SELECT * FROM robot_academic_experiences WHERE id=?', experienceId);
  if (!exp) throw new DomainError('Academic experience not found', 404);
  if (exp.validated !== 1) {
    throw new DomainError('Raw experience requires validation before knowledge promotion', 409);
  }
  if (exp.knowledge_entry_id) {
    return Object.freeze({ promoted: false, alreadyPromoted: true, knowledgeId: exp.knowledge_entry_id });
  }

  const created = createVersionedKnowledge(
    db,
    {
      title: exp.title,
      content: `Outcome: ${exp.outcome}. Complexity: ${exp.complexity}. Quality: ${exp.quality_score}. Risk: ${exp.risk}.`,
      source: 'academic-experience:validated',
      sourcePublishedAt: exp.created_at,
      confidence: Math.min(100, Math.max(0, exp.quality_score)),
      missionId: exp.mission_id,
      references: { experienceId: exp.id, profileId: exp.profile_id },
    },
    actor,
  );

  run(db, 'UPDATE robot_academic_experiences SET knowledge_entry_id=? WHERE id=?', created.id, experienceId);
  return Object.freeze({ promoted: true, alreadyPromoted: false, knowledgeId: created.id, version: created.currentVersion, approvalState: created.approvalState });
}

/**
 * Ported from `services/orchestration/task-execution.ts`:
 * Claims an ACTIVE factory robot task atomically (respecting STALE_RUN_MS), validates
 * robot ACTIVE status & unexpired Academy certification, composes reference-only prompt
 * with granted knowledge + deterministic spatial/analytical facts, invokes a configured model
 * gateway (failing closed `NO_MODEL_CONFIGURED` if unconfigured), and records Evidence,
 * LearningLog, RobotEvolution (generation+1), experience increment, and DRAFT shared learning.
 */
export async function executeOrchestratedRobotTask(
  db,
  { taskId, taskType = 'analysis', spatialFacts = null, grantedKnowledge = [] },
  actor,
  { gateway = null, now = () => new Date() } = {},
) {
  ensureRobotEvolutionSchema(db);
  requireEvolutionActor(actor, ['SUPER_ADMIN', 'OPS_COMMANDER']);

  const task = get(db, 'SELECT * FROM factory_robot_tasks WHERE id=?', taskId);
  if (!task) throw new DomainError('Robot task not found', 404);
  const robot = get(db, 'SELECT * FROM factory_robots WHERE id=?', task.robot_id);
  if (!robot || robot.status !== 'ACTIVE') {
    throw new DomainError('The robot is not in ACTIVE operation', 409);
  }
  if (robot.academy_profile_id) {
    const profile = get(db, 'SELECT status FROM academy_profiles WHERE id=?', robot.academy_profile_id);
    if (profile && ['SUSPENDED', 'REJECTED'].includes(profile.status)) {
      throw new DomainError('The robot academic profile is suspended or rejected', 403);
    }
    const validCert = get(
      db,
      `SELECT id FROM academy_certifications WHERE profile_id=? AND status='CERTIFIED' AND expires_at > ?`,
      robot.academy_profile_id,
      now().toISOString(),
    );
    if (!validCert) {
      throw new DomainError('Robot requires a valid unexpired Academy certification to execute tasks', 403);
    }
  }

  const currentTs = now().toISOString();
  const staleCutoff = new Date(now().getTime() - STALE_RUN_MS).toISOString();
  const claimed = run(
    db,
    `UPDATE factory_robot_tasks SET status='IN_PROGRESS', updated_at=?
     WHERE id=? AND (status='ACTIVE' OR (status='IN_PROGRESS' AND updated_at < ?))`,
    currentTs,
    taskId,
    staleCutoff,
  );
  if (claimed.changes === 0) {
    throw new DomainError('Robot task is not claimable/executable', 409);
  }

  const wf = new WorkflowEngine();
  wf.schedule({ id: taskId, robotId: robot.id, title: task.title, priority: task.priority === 'HIGH' ? 3 : 2 });

  const terms = knowledgeTerms(task.title, task.description || '');
  const brief = `${task.title}${task.description ? `\n${task.description}` : ''}`;
  const promptText = composeTaskPrompt(brief, grantedKnowledge, spatialFacts);

  try {
    let response;
    await wf.execute(taskId, async () => {
      if (!gateway || typeof gateway.complete !== 'function') {
        throw new DomainError('NO_MODEL_CONFIGURED: No AI model provider configured; task returned to ACTIVE for retry', 503);
      }
      response = await gateway.complete({ taskType, prompt: promptText });
      if (!response || response.provider === 'fallback') {
        throw new DomainError('NO_MODEL_CONFIGURED: Fallback model rejected; task returned to ACTIVE for retry', 503);
      }
    });

    return transact(db, () => {
      const doneTs = now().toISOString();
      const priorGen = get(db, 'SELECT COUNT(*) AS n FROM robot_evolutions WHERE robot_id=?', robot.id).n;
      const evidenceId = randomUUID();
      run(db, `UPDATE factory_robot_tasks SET status='COMPLETED', updated_at=? WHERE id=?`, doneTs, taskId);
      run(
        db,
        `INSERT INTO robot_task_evidences (id, robot_id, robot_task_id, mission_id, type, description, verified, metadata_json, recorded_at)
         VALUES (?,?,?,?,'MODEL_OUTPUT',?,0,?,?)`,
        evidenceId,
        robot.id,
        taskId,
        task.mission_id,
        response.text,
        JSON.stringify({ provider: response.provider, model: response.model, terms, grantedCount: grantedKnowledge.length }),
        doneTs,
      );
      run(
        db,
        `INSERT INTO robot_learning_logs (id, robot_id, robot_task_id, mission_id, signal, score_before, score_after, feedback, recorded_at)
         VALUES (?,?,?,?,'TASK_COMPLETED',?,?,'Execution evidence recorded for shared learning.',?)`,
        randomUUID(),
        robot.id,
        taskId,
        task.mission_id,
        robot.experience,
        robot.experience + 1,
        doneTs,
      );
      const generation = priorGen + 1;
      run(
        db,
        `INSERT INTO robot_evolutions (id, robot_id, generation, experience_delta, reason, recorded_at)
         VALUES (?,?,?,1,'Completed an orchestrated robot task.',?)`,
        randomUUID(),
        robot.id,
        generation,
        doneTs,
      );
      run(db, 'UPDATE factory_robots SET experience = experience + 1, updated_at=? WHERE id=?', doneTs, robot.id);

      const draftKnowledge = createVersionedKnowledge(
        db,
        {
          title: `Task learning: ${task.title}`,
          content: response.text,
          source: `${response.provider}:${response.model}`,
          sourcePublishedAt: doneTs,
          confidence: robot.intelligence,
          missionId: task.mission_id,
          references: { robotTaskId: taskId, evidenceId },
        },
        actor,
      );

      return Object.freeze({
        taskId,
        robotId: robot.id,
        workflowState: 'COMPLETED',
        generation,
        newExperience: robot.experience + 1,
        evidenceId,
        draftKnowledgeId: draftKnowledge.id,
        knowledgeUsed: grantedKnowledge.length,
      });
    });
  } catch (err) {
    // Return task cleanly to ACTIVE so it can be retried once a real provider is available
    const failTs = now().toISOString();
    run(db, `UPDATE factory_robot_tasks SET status='ACTIVE', updated_at=? WHERE id=? AND status='IN_PROGRESS'`, failTs, taskId);
    run(
      db,
      `INSERT INTO robot_task_evidences (id, robot_id, robot_task_id, mission_id, type, description, verified, metadata_json, recorded_at)
       VALUES (?,?,?,?,'EXECUTION_FAILED',?,0,?,?)`,
      randomUUID(),
      robot.id,
      taskId,
      task.mission_id,
      String(err?.message || 'Execution failed').slice(0, 300),
      JSON.stringify({ workflowState: 'FAILED' }),
      failTs,
    );
    throw err;
  }
}

export function getRobotEvolutionSummary(db, robotId = null) {
  ensureRobotEvolutionSchema(db);
  if (robotId) {
    return Object.freeze({
      robotId,
      evolutions: all(db, 'SELECT * FROM robot_evolutions WHERE robot_id=? ORDER BY generation DESC LIMIT 50', robotId),
      learningLogs: all(db, 'SELECT * FROM robot_learning_logs WHERE robot_id=? ORDER BY recorded_at DESC LIMIT 50', robotId),
      evidences: all(db, 'SELECT id, type, verified, recorded_at FROM robot_task_evidences WHERE robot_id=? ORDER BY recorded_at DESC LIMIT 50', robotId),
    });
  }
  return Object.freeze({
    totalExperiences: get(db, 'SELECT COUNT(*) AS n FROM robot_academic_experiences').n,
    validatedExperiences: get(db, 'SELECT COUNT(*) AS n FROM robot_academic_experiences WHERE validated=1').n,
    retrainingEventsOpen: get(db, `SELECT COUNT(*) AS n FROM robot_retraining_events WHERE status != 'COMPLETED'`).n,
    totalEvolutions: get(db, 'SELECT COUNT(*) AS n FROM robot_evolutions').n,
    totalLearningLogs: get(db, 'SELECT COUNT(*) AS n FROM robot_learning_logs').n,
    totalTaskEvidences: get(db, 'SELECT COUNT(*) AS n FROM robot_task_evidences').n,
  });
}
