/**
 * Governed DAG Mission Orchestration Engine for Intelligence World.
 * Ported from jenanbiz1-git/services/orchestration/mission-engine.ts.
 *
 * Manages mission runs, subtasks, cycle-free DAG dependencies, retry backoff
 * policies, fallback progression, maker-checker approval gates, escalations,
 * evidence records, and cost ledgers in local SQLite.
 * NEVER triggers autonomous external model calls, payments, or background workers.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';

const q = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const exec = (db, sql, ...args) => db.prepare(sql).run(...args);
const iso = () => new Date().toISOString();
const tx = (db, fn) => {
  db.exec('BEGIN IMMEDIATE');
  try { const res = fn(); db.exec('COMMIT'); return res; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};

function txt(value, name, max = 240) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new DomainError(`Invalid ${name}`);
  }
  return value.trim();
}

function requireActor(actor, allowedRoles = ['SUPER_ADMIN', 'ACADEMY_EVALUATOR', 'KNOWLEDGE_REVIEWER']) {
  if (!actor || !allowedRoles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Authorized mission operator required', 403);
  }
}

function requireStatus(current, allowed) {
  if (!allowed.includes(current)) {
    throw new DomainError(`Mission run cannot transition from ${current}`, 409);
  }
}

function addHistory(db, { missionId, runId, actorId, event, fromStatus = null, toStatus = null, metadata = {}, traceId }) {
  exec(
    db,
    `INSERT INTO mission_history(id,mission_id,run_id,actor_id,event,from_status,to_status,metadata,trace_id,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
    randomUUID(), missionId, runId, actorId, event, fromStatus, toStatus, JSON.stringify(metadata), traceId, iso(),
  );
}

export function retryDelaySeconds({ attempt, backoff, baseDelaySeconds, maximumDelaySeconds }) {
  if (!Number.isInteger(attempt) || attempt < 1) throw new DomainError('Invalid attempt number');
  if (!['FIXED', 'LINEAR', 'EXPONENTIAL'].includes(backoff)) throw new DomainError('Invalid retry backoff strategy');
  if (!Number.isInteger(baseDelaySeconds) || baseDelaySeconds < 0) throw new DomainError('Invalid baseDelaySeconds');
  if (!Number.isInteger(maximumDelaySeconds) || maximumDelaySeconds < baseDelaySeconds) {
    throw new DomainError('Invalid maximumDelaySeconds');
  }
  const multiplier = backoff === 'FIXED' ? 1 : backoff === 'LINEAR' ? attempt : 2 ** Math.max(0, attempt - 1);
  return Math.min(maximumDelaySeconds, baseDelaySeconds * multiplier);
}

export function ensureMissionEngineSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mission_runs(
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL,
      world TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('CREATED','QUEUED','RUNNING','WAITING_APPROVAL','RETRY','FALLBACK','COMPLETED','FAILED')),
      current_attempt INTEGER NOT NULL DEFAULT 0,
      trace_id TEXT NOT NULL,
      last_error TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      queued_at TEXT,
      started_at TEXT,
      completed_at TEXT,
      failed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_mission_runs_world ON mission_runs(world, status, created_at DESC);
    CREATE TABLE IF NOT EXISTS mission_subtasks(
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      parent_id TEXT,
      subtask_key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      sequence INTEGER NOT NULL DEFAULT 0,
      priority INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      status TEXT NOT NULL CHECK(status IN ('PENDING','READY','RUNNING','COMPLETED','FAILED')),
      created_at TEXT NOT NULL,
      UNIQUE(run_id, subtask_key),
      FOREIGN KEY(run_id) REFERENCES mission_runs(id)
    );
    CREATE TABLE IF NOT EXISTS mission_dependencies(
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      predecessor_id TEXT NOT NULL,
      successor_id TEXT NOT NULL,
      dep_type TEXT NOT NULL DEFAULT 'REQUIRES',
      condition_json TEXT,
      UNIQUE(run_id, predecessor_id, successor_id),
      FOREIGN KEY(run_id) REFERENCES mission_runs(id)
    );
    CREATE TABLE IF NOT EXISTS mission_retry_policies(
      mission_id TEXT PRIMARY KEY,
      backoff TEXT NOT NULL CHECK(backoff IN ('FIXED','LINEAR','EXPONENTIAL')),
      base_delay_seconds INTEGER NOT NULL,
      maximum_delay_seconds INTEGER NOT NULL,
      max_attempts INTEGER NOT NULL,
      retryable_errors TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mission_fallback_policies(
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL,
      priority INTEGER NOT NULL,
      name TEXT NOT NULL,
      provider TEXT,
      model TEXT,
      tool_id TEXT,
      condition_json TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      UNIQUE(mission_id, priority)
    );
    CREATE TABLE IF NOT EXISTS mission_attempts(
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      attempt_key TEXT NOT NULL UNIQUE,
      fallback_policy_id TEXT,
      provider TEXT,
      model TEXT,
      status TEXT NOT NULL CHECK(status IN ('RUNNING','SUCCEEDED','FAILED')),
      output_json TEXT,
      error TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      FOREIGN KEY(run_id) REFERENCES mission_runs(id)
    );
    CREATE TABLE IF NOT EXISTS mission_approvals(
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      gate TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PENDING','ESCALATED','APPROVED','REJECTED')),
      requested_by TEXT NOT NULL,
      decided_by TEXT,
      rationale TEXT,
      requested_at TEXT NOT NULL,
      decided_at TEXT,
      FOREIGN KEY(run_id) REFERENCES mission_runs(id)
    );
    CREATE TABLE IF NOT EXISTS mission_escalations(
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL,
      approval_id TEXT,
      level INTEGER NOT NULL DEFAULT 1,
      assigned_role TEXT,
      reason TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(run_id) REFERENCES mission_runs(id)
    );
    CREATE TABLE IF NOT EXISTS mission_evidence(
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      attempt_id TEXT,
      robot_id TEXT NOT NULL,
      evidence_type TEXT NOT NULL,
      description TEXT NOT NULL,
      metadata TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY(run_id) REFERENCES mission_runs(id)
    );
    CREATE TABLE IF NOT EXISTS mission_costs(
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      attempt_id TEXT,
      robot_id TEXT,
      provider TEXT NOT NULL,
      model TEXT,
      compute_cost_minor INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      actual_duration_ms INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY(run_id) REFERENCES mission_runs(id)
    );
    CREATE TABLE IF NOT EXISTS mission_history(
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL,
      run_id TEXT,
      actor_id TEXT NOT NULL,
      event TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      metadata TEXT NOT NULL,
      trace_id TEXT,
      created_at TEXT NOT NULL
    );
  `);
}

export function getMissionRunSnapshot(db, runId) {
  const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', txt(runId, 'runId'));
  if (!run) return null;
  return {
    id: run.id,
    missionId: run.mission_id,
    world: run.world,
    title: run.title,
    status: run.status,
    currentAttempt: run.current_attempt,
    traceId: run.trace_id,
    lastError: run.last_error,
    createdBy: run.created_by,
    createdAt: run.created_at,
    queuedAt: run.queued_at,
    startedAt: run.started_at,
    completedAt: run.completed_at,
    failedAt: run.failed_at,
    subtasks: all(db, 'SELECT * FROM mission_subtasks WHERE run_id=? ORDER BY sequence ASC, created_at ASC', run.id),
    dependencies: all(db, 'SELECT * FROM mission_dependencies WHERE run_id=?', run.id),
    attempts: all(db, 'SELECT * FROM mission_attempts WHERE run_id=? ORDER BY attempt ASC', run.id),
    approvals: all(db, 'SELECT * FROM mission_approvals WHERE run_id=? ORDER BY requested_at DESC', run.id),
    escalations: all(db, 'SELECT * FROM mission_escalations WHERE run_id=? ORDER BY created_at DESC', run.id),
    evidence: all(db, 'SELECT * FROM mission_evidence WHERE run_id=? ORDER BY created_at ASC', run.id),
    costs: all(db, 'SELECT * FROM mission_costs WHERE run_id=? ORDER BY created_at ASC', run.id),
    history: all(db, 'SELECT * FROM mission_history WHERE run_id=? ORDER BY created_at ASC', run.id),
  };
}

export function createMissionRun(db, input, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  const missionId = txt(input?.missionId, 'missionId', 140);
  const world = txt(input?.world, 'world', 70);
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid world');
  const title = txt(input?.title, 'title', 200);
  return tx(db, () => {
    const id = randomUUID();
    const traceId = randomUUID();
    exec(
      db,
      `INSERT INTO mission_runs(id,mission_id,world,title,status,current_attempt,trace_id,created_by,created_at)
       VALUES(?,?,?,?, 'CREATED', 0, ?, ?, ?)`,
      id, missionId, world, title, traceId, actor.id, iso(),
    );
    addHistory(db, { missionId, runId: id, actorId: actor.id, event: 'RUN_CREATED', toStatus: 'CREATED', traceId });
    return getMissionRunSnapshot(db, id);
  });
}

export function addMissionSubtask(db, input, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  const runId = txt(input?.runId, 'runId');
  const key = txt(input?.key, 'subtask key', 100);
  const title = txt(input?.title, 'subtask title', 200);
  const description = input?.description == null ? null : txt(input.description, 'description', 2000);
  const maxAttempts = input?.maxAttempts ?? 3;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw new DomainError('Invalid maxAttempts');
  const sequence = input?.sequence ?? 0;
  const priority = input?.priority ?? 0;
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', runId);
    if (!run) throw new DomainError('Mission run not found', 404);
    requireStatus(run.status, ['CREATED']);
    if (input?.parentId) {
      const parent = q(db, 'SELECT id, run_id FROM mission_subtasks WHERE id=?', txt(input.parentId, 'parentId'));
      if (!parent || parent.run_id !== run.id) throw new DomainError('Parent subtask does not belong to this run', 400);
    }
    const id = randomUUID();
    exec(
      db,
      `INSERT INTO mission_subtasks(id,run_id,parent_id,subtask_key,title,description,sequence,priority,max_attempts,status,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,'PENDING',?)`,
      id, run.id, input?.parentId ?? null, key, title, description, sequence, priority, maxAttempts, iso(),
    );
    addHistory(db, { missionId: run.mission_id, runId: run.id, actorId: actor.id, event: 'SUBTASK_ADDED', metadata: { key, subtaskId: id }, traceId: run.trace_id });
    return q(db, 'SELECT * FROM mission_subtasks WHERE id=?', id);
  });
}

export function addMissionDependency(db, input, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  const runId = txt(input?.runId, 'runId');
  const predecessorId = txt(input?.predecessorId, 'predecessorId');
  const successorId = txt(input?.successorId, 'successorId');
  if (predecessorId === successorId) throw new DomainError('A subtask cannot depend on itself', 400);
  const depType = input?.type ?? 'REQUIRES';
  if (!['REQUIRES', 'SOFT'].includes(depType)) throw new DomainError('Invalid dependency type');

  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', runId);
    if (!run) throw new DomainError('Mission run not found', 404);
    requireStatus(run.status, ['CREATED']);
    const subtasks = all(db, 'SELECT id FROM mission_subtasks WHERE run_id=?', run.id);
    const ids = new Set(subtasks.map((s) => s.id));
    if (!ids.has(predecessorId) || !ids.has(successorId)) {
      throw new DomainError('Dependency subtasks must belong to the same run', 400);
    }
    const deps = all(db, 'SELECT predecessor_id, successor_id FROM mission_dependencies WHERE run_id=?', run.id);
    const adjacency = new Map();
    for (const d of deps) {
      adjacency.set(d.predecessor_id, [...(adjacency.get(d.predecessor_id) ?? []), d.successor_id]);
    }
    const stack = [successorId];
    const visited = new Set();
    while (stack.length) {
      const current = stack.pop();
      if (current === predecessorId) throw new DomainError('Mission dependency would create a cycle', 409);
      if (visited.has(current)) continue;
      visited.add(current);
      stack.push(...(adjacency.get(current) ?? []));
    }
    const id = randomUUID();
    exec(
      db,
      `INSERT INTO mission_dependencies(id,run_id,predecessor_id,successor_id,dep_type,condition_json)
       VALUES(?,?,?,?,?,?)`,
      id, run.id, predecessorId, successorId, depType, input?.condition ? JSON.stringify(input.condition) : null,
    );
    addHistory(db, { missionId: run.mission_id, runId: run.id, actorId: actor.id, event: 'DEPENDENCY_ADDED', metadata: { predecessorId, successorId }, traceId: run.trace_id });
    return { id, runId: run.id, predecessorId, successorId, type: depType };
  });
}

export function configureMissionRetryPolicy(db, input, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  const missionId = txt(input?.missionId, 'missionId', 140);
  const backoff = input?.backoff;
  if (!['FIXED', 'LINEAR', 'EXPONENTIAL'].includes(backoff)) throw new DomainError('Invalid backoff');
  const baseDelaySeconds = input?.baseDelaySeconds;
  const maximumDelaySeconds = input?.maximumDelaySeconds;
  const maxAttempts = input?.maxAttempts;
  if (!Number.isInteger(baseDelaySeconds) || baseDelaySeconds < 0) throw new DomainError('Invalid baseDelaySeconds');
  if (!Number.isInteger(maximumDelaySeconds) || maximumDelaySeconds < baseDelaySeconds) throw new DomainError('Invalid maximumDelaySeconds');
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw new DomainError('Invalid maxAttempts');
  const retryableErrors = Array.isArray(input?.retryableErrors) ? input.retryableErrors : [];
  return tx(db, () => {
    exec(
      db,
      `INSERT INTO mission_retry_policies(mission_id,backoff,base_delay_seconds,maximum_delay_seconds,max_attempts,retryable_errors,active,updated_at)
       VALUES(?,?,?,?,?,?,1,?)
       ON CONFLICT(mission_id) DO UPDATE SET backoff=excluded.backoff,base_delay_seconds=excluded.base_delay_seconds,
         maximum_delay_seconds=excluded.maximum_delay_seconds,max_attempts=excluded.max_attempts,
         retryable_errors=excluded.retryable_errors,active=1,updated_at=excluded.updated_at`,
      missionId, backoff, baseDelaySeconds, maximumDelaySeconds, maxAttempts, JSON.stringify(retryableErrors), iso(),
    );
    addHistory(db, { missionId, runId: null, actorId: actor.id, event: 'RETRY_POLICY_CONFIGURED', metadata: { maxAttempts, backoff }, traceId: null });
    return { missionId, backoff, baseDelaySeconds, maximumDelaySeconds, maxAttempts, active: true };
  });
}

export function addMissionFallbackPolicy(db, input, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  const missionId = txt(input?.missionId, 'missionId', 140);
  const name = txt(input?.name, 'fallback name', 140);
  const priority = input?.priority;
  if (!Number.isInteger(priority) || priority < 1 || priority > 100) throw new DomainError('Invalid fallback priority');
  return tx(db, () => {
    const existing = q(db, 'SELECT id FROM mission_fallback_policies WHERE mission_id=? AND priority=?', missionId, priority);
    const id = existing?.id ?? randomUUID();
    exec(
      db,
      `INSERT INTO mission_fallback_policies(id,mission_id,priority,name,provider,model,tool_id,condition_json,active)
       VALUES(?,?,?,?,?,?,?,?,1)
       ON CONFLICT(mission_id,priority) DO UPDATE SET name=excluded.name,provider=excluded.provider,
         model=excluded.model,tool_id=excluded.tool_id,condition_json=excluded.condition_json,active=1`,
      id, missionId, priority, name, input?.provider ?? null, input?.model ?? null,
      input?.toolId ?? null, input?.condition ? JSON.stringify(input.condition) : null,
    );
    addHistory(db, { missionId, runId: null, actorId: actor.id, event: 'FALLBACK_POLICY_CONFIGURED', metadata: { fallbackPolicyId: id, priority }, traceId: null });
    return { id, missionId, priority, name, provider: input?.provider ?? null, model: input?.model ?? null, active: true };
  });
}

export function queueMissionRun(db, runId, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', txt(runId, 'runId'));
    if (!run) throw new DomainError('Mission run not found', 404);
    requireStatus(run.status, ['CREATED']);
    exec(db, "UPDATE mission_runs SET status='QUEUED', queued_at=? WHERE id=?", iso(), run.id);
    addHistory(db, { missionId: run.mission_id, runId: run.id, actorId: actor.id, event: 'RUN_QUEUED', fromStatus: run.status, toStatus: 'QUEUED', traceId: run.trace_id });
    return getMissionRunSnapshot(db, run.id);
  });
}

export function startMissionRun(db, runId, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', txt(runId, 'runId'));
    if (!run) throw new DomainError('Mission run not found', 404);
    requireStatus(run.status, ['QUEUED', 'RETRY', 'FALLBACK']);
    const attempts = all(db, 'SELECT * FROM mission_attempts WHERE run_id=?', run.id);
    const fallbacks = all(db, 'SELECT * FROM mission_fallback_policies WHERE mission_id=? AND active=1 ORDER BY priority ASC', run.mission_id);
    const fallbackPolicy = run.status === 'FALLBACK'
      ? fallbacks.find((policy) => !attempts.some((a) => a.fallback_policy_id === policy.id))
      : null;
    if (run.status === 'FALLBACK' && !fallbackPolicy) {
      throw new DomainError('No unused fallback policy is available', 409);
    }
    const attemptNumber = run.current_attempt + 1;
    const now = iso();
    exec(
      db,
      `INSERT INTO mission_attempts(id,run_id,attempt,attempt_key,fallback_policy_id,provider,model,status,started_at)
       VALUES(?,?,?,?,?,?,?,'RUNNING',?)`,
      randomUUID(), run.id, attemptNumber, `${run.id}:${attemptNumber}`,
      fallbackPolicy?.id ?? null, fallbackPolicy?.provider ?? null, fallbackPolicy?.model ?? null, now,
    );
    exec(
      db,
      "UPDATE mission_runs SET current_attempt=?, last_error=NULL, started_at=COALESCE(started_at, ?), status='RUNNING' WHERE id=?",
      attemptNumber, now, run.id,
    );
    exec(db, "UPDATE mission_subtasks SET status='READY' WHERE run_id=? AND status='PENDING'", run.id);
    addHistory(db, {
      missionId: run.mission_id, runId: run.id, actorId: actor.id,
      event: fallbackPolicy ? 'FALLBACK_STARTED' : attemptNumber > 1 ? 'RETRY_STARTED' : 'RUN_STARTED',
      fromStatus: run.status, toStatus: 'RUNNING',
      metadata: fallbackPolicy ? { fallbackPolicyId: fallbackPolicy.id } : { attempt: attemptNumber },
      traceId: run.trace_id,
    });
    return getMissionRunSnapshot(db, run.id);
  });
}

export function requestMissionApproval(db, runId, gate, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  const gateName = txt(gate, 'gate', 120);
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', txt(runId, 'runId'));
    if (!run) throw new DomainError('Mission run not found', 404);
    requireStatus(run.status, ['RUNNING']);
    const approvalId = randomUUID();
    exec(
      db,
      `INSERT INTO mission_approvals(id,run_id,gate,status,requested_by,requested_at)
       VALUES(?,?,?,'PENDING',?,?)`,
      approvalId, run.id, gateName, actor.id, iso(),
    );
    exec(db, "UPDATE mission_runs SET status='WAITING_APPROVAL' WHERE id=?", run.id);
    addHistory(db, {
      missionId: run.mission_id, runId: run.id, actorId: actor.id,
      event: 'APPROVAL_REQUESTED', fromStatus: run.status, toStatus: 'WAITING_APPROVAL',
      metadata: { approvalId, gate: gateName }, traceId: run.trace_id,
    });
    return getMissionRunSnapshot(db, run.id);
  });
}

export function decideMissionApproval(db, input, actor) {
  requireActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER', 'ACADEMY_EVALUATOR']);
  const approvalId = txt(input?.approvalId, 'approvalId');
  const rationale = txt(input?.rationale, 'rationale', 2000);
  if (typeof input?.approve !== 'boolean') throw new DomainError('Invalid approval decision');

  return tx(db, () => {
    const approval = q(db, 'SELECT * FROM mission_approvals WHERE id=?', approvalId);
    if (!approval) throw new DomainError('Mission approval not found', 404);
    if (!['PENDING', 'ESCALATED'].includes(approval.status)) throw new DomainError('Mission approval is already decided', 409);
    // Maker-checker enforcement: requester cannot approve their own mission gate.
    if (approval.requested_by === actor.id) {
      throw new DomainError('Independent reviewer required for mission approval', 403);
    }
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', approval.run_id);
    requireStatus(run.status, ['WAITING_APPROVAL']);
    const nextStatus = input.approve ? 'RUNNING' : 'FAILED';
    const now = iso();
    exec(
      db,
      'UPDATE mission_approvals SET status=?, decided_by=?, rationale=?, decided_at=? WHERE id=?',
      input.approve ? 'APPROVED' : 'REJECTED', actor.id, rationale, now, approval.id,
    );
    exec(
      db,
      'UPDATE mission_runs SET status=?, failed_at=?, last_error=? WHERE id=?',
      nextStatus, input.approve ? null : now, input.approve ? null : rationale, run.id,
    );
    addHistory(db, {
      missionId: run.mission_id, runId: run.id, actorId: actor.id,
      event: input.approve ? 'APPROVAL_GRANTED' : 'APPROVAL_REJECTED',
      fromStatus: run.status, toStatus: nextStatus,
      metadata: { approvalId: approval.id, rationale }, traceId: run.trace_id,
    });
    return getMissionRunSnapshot(db, run.id);
  });
}

export function escalateMissionRun(db, input, actor) {
  requireActor(actor);
  const runId = txt(input?.runId, 'runId');
  const reason = txt(input?.reason, 'escalation reason', 1000);
  const level = input?.level ?? 1;
  if (!Number.isInteger(level) || level < 1 || level > 5) throw new DomainError('Invalid escalation level');
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', runId);
    if (!run) throw new DomainError('Mission run not found', 404);
    requireStatus(run.status, ['RUNNING', 'WAITING_APPROVAL', 'RETRY', 'FALLBACK']);
    if (input?.approvalId) {
      exec(db, "UPDATE mission_approvals SET status='ESCALATED' WHERE id=? AND run_id=?", txt(input.approvalId, 'approvalId'), run.id);
    }
    const id = randomUUID();
    exec(
      db,
      `INSERT INTO mission_escalations(id,run_id,approval_id,level,assigned_role,reason,actor_id,created_at)
       VALUES(?,?,?,?,?,?,?,?)`,
      id, run.id, input?.approvalId ?? null, level, input?.assignedRole ?? 'SUPER_ADMIN', reason, actor.id, iso(),
    );
    addHistory(db, {
      missionId: run.mission_id, runId: run.id, actorId: actor.id,
      event: 'RUN_ESCALATED', metadata: { escalationId: id, level, reason }, traceId: run.trace_id,
    });
    return { id, runId: run.id, level, reason };
  });
}

export function failMissionAttempt(db, runId, error, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  const errorText = txt(error, 'error', 1000);
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', txt(runId, 'runId'));
    if (!run) throw new DomainError('Mission run not found', 404);
    requireStatus(run.status, ['RUNNING']);
    const attempt = q(db, "SELECT * FROM mission_attempts WHERE run_id=? AND status='RUNNING' ORDER BY attempt DESC LIMIT 1", run.id);
    if (!attempt) throw new DomainError('No running mission attempt found', 409);
    const now = iso();
    exec(db, "UPDATE mission_attempts SET status='FAILED', error=?, completed_at=? WHERE id=?", errorText, now, attempt.id);
    const policy = q(db, 'SELECT * FROM mission_retry_policies WHERE mission_id=? AND active=1', run.mission_id);
    const retryable = Boolean(policy && run.current_attempt < policy.max_attempts);
    const usedFallbacks = new Set(all(db, 'SELECT fallback_policy_id FROM mission_attempts WHERE run_id=? AND fallback_policy_id IS NOT NULL', run.id).map((r) => r.fallback_policy_id));
    const fallbacks = all(db, 'SELECT * FROM mission_fallback_policies WHERE mission_id=? AND active=1 ORDER BY priority ASC', run.mission_id);
    const unusedFallback = fallbacks.find((fb) => !usedFallbacks.has(fb.id)) ?? null;
    const nextStatus = retryable ? 'RETRY' : unusedFallback ? 'FALLBACK' : 'FAILED';
    const delaySeconds = retryable
      ? retryDelaySeconds({
          attempt: run.current_attempt,
          backoff: policy.backoff,
          baseDelaySeconds: policy.base_delay_seconds,
          maximumDelaySeconds: policy.maximum_delay_seconds,
        })
      : null;
    exec(
      db,
      'UPDATE mission_runs SET status=?, last_error=?, failed_at=? WHERE id=?',
      nextStatus, errorText, nextStatus === 'FAILED' ? now : null, run.id,
    );
    addHistory(db, {
      missionId: run.mission_id, runId: run.id, actorId: actor.id,
      event: retryable ? 'RETRY_SCHEDULED' : unusedFallback ? 'FALLBACK_SELECTED' : 'RUN_FAILED',
      fromStatus: run.status, toStatus: nextStatus,
      metadata: { attemptId: attempt.id, delaySeconds, error: errorText, fallbackPolicyId: unusedFallback?.id ?? null },
      traceId: run.trace_id,
    });
    return getMissionRunSnapshot(db, run.id);
  });
}

export function completeMissionRun(db, runId, output, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', txt(runId, 'runId'));
    if (!run) throw new DomainError('Mission run not found', 404);
    requireStatus(run.status, ['RUNNING']);
    const attempt = q(db, "SELECT * FROM mission_attempts WHERE run_id=? AND status='RUNNING' ORDER BY attempt DESC LIMIT 1", run.id);
    if (!attempt) throw new DomainError('No running mission attempt found', 409);
    const now = iso();
    exec(db, "UPDATE mission_attempts SET status='SUCCEEDED', output_json=?, completed_at=? WHERE id=?", output === undefined ? null : JSON.stringify(output), now, attempt.id);
    exec(db, "UPDATE mission_subtasks SET status='COMPLETED' WHERE run_id=? AND status IN ('READY','RUNNING')", run.id);
    exec(db, "UPDATE mission_runs SET status='COMPLETED', last_error=NULL, completed_at=? WHERE id=?", now, run.id);
    addHistory(db, {
      missionId: run.mission_id, runId: run.id, actorId: actor.id,
      event: 'RUN_COMPLETED', fromStatus: run.status, toStatus: 'COMPLETED',
      metadata: { attemptId: attempt.id }, traceId: run.trace_id,
    });
    return getMissionRunSnapshot(db, run.id);
  });
}

export function recordMissionRunEvidence(db, input, actor) {
  requireActor(actor);
  const runId = txt(input?.runId, 'runId');
  const robotId = txt(input?.robotId, 'robotId');
  const type = txt(input?.type, 'evidence type', 80);
  const description = txt(input?.description, 'description', 2000);
  const verified = Boolean(input?.verified);
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', runId);
    if (!run) throw new DomainError('Mission run not found', 404);
    const id = randomUUID();
    exec(
      db,
      `INSERT INTO mission_evidence(id,mission_id,run_id,attempt_id,robot_id,evidence_type,description,metadata,verified,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      id, run.mission_id, run.id, input?.attemptId ?? null, robotId, type, description,
      JSON.stringify(input?.metadata ?? {}), verified ? 1 : 0, iso(),
    );
    addHistory(db, {
      missionId: run.mission_id, runId: run.id, actorId: actor.id,
      event: 'EVIDENCE_RECORDED', metadata: { evidenceId: id, verified }, traceId: run.trace_id,
    });
    return { id, runId: run.id, robotId, type, verified };
  });
}

export function recordMissionRunCost(db, input, actor) {
  requireActor(actor, ['SUPER_ADMIN']);
  const runId = txt(input?.runId, 'runId');
  const provider = txt(input?.provider, 'provider', 120);
  const computeCostMinor = input?.computeCostMinor;
  if (!Number.isSafeInteger(computeCostMinor) || computeCostMinor < 0) throw new DomainError('Invalid computeCostMinor');
  const inputTokens = input?.inputTokens ?? 0;
  const outputTokens = input?.outputTokens ?? 0;
  if (!Number.isSafeInteger(inputTokens) || inputTokens < 0 || !Number.isSafeInteger(outputTokens) || outputTokens < 0) {
    throw new DomainError('Invalid token counts');
  }
  const currency = txt(input?.currency ?? 'USD', 'currency', 10);
  return tx(db, () => {
    const run = q(db, 'SELECT * FROM mission_runs WHERE id=?', runId);
    if (!run) throw new DomainError('Mission run not found', 404);
    const id = randomUUID();
    exec(
      db,
      `INSERT INTO mission_costs(id,mission_id,run_id,attempt_id,robot_id,provider,model,compute_cost_minor,currency,input_tokens,output_tokens,actual_duration_ms,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, run.mission_id, run.id, input?.attemptId ?? null, input?.robotId ?? null,
      provider, input?.model ?? null, computeCostMinor, currency, inputTokens, outputTokens,
      input?.actualDurationMs ?? null, iso(),
    );
    addHistory(db, {
      missionId: run.mission_id, runId: run.id, actorId: actor.id,
      event: 'COST_RECORDED', metadata: { costId: id, amountMinor: computeCostMinor, currency }, traceId: run.trace_id,
    });
    return { id, runId: run.id, provider, computeCostMinor, currency };
  });
}
