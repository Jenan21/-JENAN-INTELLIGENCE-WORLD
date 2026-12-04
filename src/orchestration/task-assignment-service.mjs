/**
 * JENAN SECRET INTELLIGENCE WORLD — Task Assignment & Operations Orchestration Center.
 *
 * Assigns bounded, privacy-sanitized tasks either to:
 *   1. A qualified/certified Robot Blueprint profile, OR
 *   2. One of the 5 Isolated Engine Bulkhead Pools (`software`, `design`, `marketing`, `business-analysis`, `spatial-maps`).
 *
 * Lifecycle State Machine:
 *   QUEUED -> ASSIGNED -> RUNNING -> AUDITED -> COMPLETED | FAILED | BLOCKED
 *
 * Security & Integrity Guarantees:
 *   - Enforces Customer PII Sovereignty Guard (rejects PII in payloads).
 *   - Enforces Cost-Guard per-run USD ceiling & Kill-Switch gate prior to scheduling.
 *   - Writes an append-only tamper-evident SHA-256 hash chain in `task_assignment_audit`.
 *   - Zero auto-creation of rows in `ensureTaskAssignmentSchema(db)`.
 */
import { createHash, randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload, canonicalJson, computeSha256Hex } from '../security/data-sovereignty-guard.mjs';
import { ensurePilotCostGuardSchema, getPilotBudgetStatus } from '../models/cost-guard.mjs';

const VALID_POOLS = new Set(['software', 'design', 'marketing', 'business-analysis', 'spatial-maps']);
const VALID_BLUEPRINTS = new Set(CATALOG.robots.map((r) => r.id));
const VALID_STATUSES = new Set(['QUEUED', 'ASSIGNED', 'RUNNING', 'AUDITED', 'COMPLETED', 'FAILED', 'BLOCKED']);
const ALLOWED_TRANSITIONS = Object.freeze({
  QUEUED: new Set(['ASSIGNED', 'BLOCKED']),
  ASSIGNED: new Set(['RUNNING', 'BLOCKED', 'FAILED']),
  RUNNING: new Set(['AUDITED', 'FAILED', 'BLOCKED']),
  AUDITED: new Set(['COMPLETED', 'FAILED', 'BLOCKED']),
  COMPLETED: new Set(),
  FAILED: new Set(),
  BLOCKED: new Set(),
});

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

function requireActor(actor, allowedRoles = ['SUPER_ADMIN', 'OPS_COMMANDER', 'WORLD_SERVICE']) {
  if (!actor || typeof actor !== 'object' || !allowedRoles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Task orchestration authorization required', 403);
  }
}

export function ensureTaskAssignmentSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS task_assignments (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      department TEXT NOT NULL,
      target_kind TEXT NOT NULL CHECK(target_kind IN ('ROBOT','ENGINE_POOL')),
      target_ref TEXT NOT NULL,
      blueprint_id TEXT,
      pool_name TEXT,
      engine_key TEXT,
      operation TEXT,
      title TEXT NOT NULL,
      priority TEXT NOT NULL CHECK(priority IN ('LOW','NORMAL','HIGH','CRITICAL')),
      sanitized_payload_json TEXT NOT NULL,
      payload_sha256 TEXT NOT NULL,
      estimated_cost_usd_micros INTEGER NOT NULL DEFAULT 0 CHECK(estimated_cost_usd_micros >= 0),
      actual_cost_usd_micros INTEGER NOT NULL DEFAULT 0 CHECK(actual_cost_usd_micros >= 0),
      status TEXT NOT NULL CHECK(status IN ('QUEUED','ASSIGNED','RUNNING','AUDITED','COMPLETED','FAILED','BLOCKED')),
      idempotency_key TEXT UNIQUE,
      assigned_by TEXT NOT NULL,
      reviewer_id TEXT,
      result_digest TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_task_assignments_world_status ON task_assignments(world, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_task_assignments_dept ON task_assignments(department, status);

    CREATE TABLE IF NOT EXISTS task_assignment_audit (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      assignment_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      event TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      entry_hash TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_task_assignment_audit_id ON task_assignment_audit(assignment_id, seq);
  `);
}

function appendAudit(db, assignmentId, actor, event, metadata = {}) {
  const prevRow = get(db, 'SELECT entry_hash FROM task_assignment_audit ORDER BY seq DESC LIMIT 1');
  const prevHash = prevRow ? prevRow.entry_hash : 'GENESIS_TASK_AUDIT_V1';
  const id = randomUUID();
  const createdAt = nowIso();
  const metadataJson = canonicalJson(metadata);
  const entryHash = createHash('sha256')
    .update(`${prevHash}|${id}|${assignmentId}|${actor.id}|${actor.role}|${event}|${metadataJson}|${createdAt}`)
    .digest('hex');
  run(
    db,
    `INSERT INTO task_assignment_audit (id, assignment_id, actor_id, actor_role, event, prev_hash, entry_hash, metadata_json, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    id,
    assignmentId,
    actor.id,
    actor.role,
    event,
    prevHash,
    entryHash,
    metadataJson,
    createdAt,
  );
  return { id, entryHash, prevHash, createdAt };
}

export function createTaskAssignment(db, input, actor) {
  ensureTaskAssignmentSchema(db);
  requireActor(actor, ['SUPER_ADMIN', 'OPS_COMMANDER', 'SALES_DIRECTOR', 'WORLD_SERVICE']);

  const world = typeof input?.world === 'string' && /^[a-z][a-z0-9_-]{1,69}$/.test(input.world.trim())
    ? input.world.trim()
    : null;
  if (!world) throw new DomainError('Invalid world identifier for task assignment', 400);

  const department = typeof input?.department === 'string' && input.department.trim()
    ? input.department.trim().slice(0, 80)
    : 'orchestration';
  const targetKind = input?.targetKind === 'ROBOT' || input?.targetKind === 'ENGINE_POOL'
    ? input.targetKind
    : null;
  if (!targetKind) throw new DomainError("targetKind must be 'ROBOT' or 'ENGINE_POOL'", 400);

  const targetRef = typeof input?.targetRef === 'string' && input.targetRef.trim() ? input.targetRef.trim().slice(0, 140) : null;
  if (!targetRef) throw new DomainError('targetRef is required', 400);

  const title = typeof input?.title === 'string' && input.title.trim() ? input.title.trim().slice(0, 240) : null;
  if (!title) throw new DomainError('title is required', 400);

  const priority = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'].includes(String(input?.priority || 'NORMAL').toUpperCase())
    ? String(input?.priority || 'NORMAL').toUpperCase()
    : 'NORMAL';

  let blueprintId = null;
  let poolName = null;
  if (targetKind === 'ROBOT') {
    blueprintId = typeof input?.blueprintId === 'string' ? input.blueprintId.trim() : targetRef;
    if (!VALID_BLUEPRINTS.has(blueprintId)) {
      throw new DomainError(`Unknown robot blueprint '${blueprintId}'`, 404);
    }
  } else {
    poolName = typeof input?.poolName === 'string' ? input.poolName.trim() : targetRef;
    if (!VALID_POOLS.has(poolName)) {
      throw new DomainError(`Unknown isolated engine pool '${poolName}'`, 404);
    }
  }

  // Enforce zero PII in task payload
  const payload = input?.payload && typeof input.payload === 'object' ? input.payload : {};
  assertSovereignSanitizedPayload(payload, { context: 'orchestration.taskAssignment' });
  const sanitizedPayloadJson = canonicalJson(payload);
  const payloadSha256 = computeSha256Hex(sanitizedPayloadJson);

  // Enforce cost-guard kill-switch and per-run ceiling (fail-closed if kill switch engaged or budget exceeded)
  const estimatedCostMicros = Math.max(0, Math.round(Number(input?.estimatedCostUsdMicros ?? 0)));
  if (!Number.isSafeInteger(estimatedCostMicros)) throw new DomainError('Invalid estimatedCostUsdMicros', 400);

  ensurePilotCostGuardSchema(db);
  const budgetStatus = getPilotBudgetStatus(db);
  if (budgetStatus?.killSwitchEngaged && estimatedCostMicros > 0) {
    throw new DomainError(`Budget kill-switch engaged: ${budgetStatus.killSwitchReason || 'spend halted'}`, 403);
  }
  const maxPerRunMicros = budgetStatus?.perRunCapMicroUsd ?? null;
  if (maxPerRunMicros !== null && estimatedCostMicros > maxPerRunMicros) {
    throw new DomainError(`Estimated task cost (${estimatedCostMicros} uUSD) exceeds Cost-Guard per-run ceiling (${maxPerRunMicros} uUSD)`, 402);
  }

  const idem = typeof input?.idempotencyKey === 'string' && input.idempotencyKey.trim()
    ? input.idempotencyKey.trim().slice(0, 120)
    : null;
  if (idem) {
    const existing = get(db, 'SELECT * FROM task_assignments WHERE idempotency_key=?', idem);
    if (existing) {
      return Object.freeze({ created: false, assignment: formatAssignment(existing) });
    }
  }

  const id = randomUUID();
  const ts = nowIso();
  const initialStatus = input?.autoAssign === true ? 'ASSIGNED' : 'QUEUED';

  const sp = `sp_task_${id.replace(/-/g, '').slice(0, 12)}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    run(
      db,
      `INSERT INTO task_assignments
       (id, world, department, target_kind, target_ref, blueprint_id, pool_name, engine_key, operation, title, priority,
        sanitized_payload_json, payload_sha256, estimated_cost_usd_micros, actual_cost_usd_micros, status, idempotency_key,
        assigned_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?)`,
      id,
      world,
      department,
      targetKind,
      targetRef,
      blueprintId,
      poolName,
      input?.engineKey ? String(input.engineKey).trim().slice(0, 80) : null,
      input?.operation ? String(input.operation).trim().slice(0, 80) : null,
      title,
      priority,
      sanitizedPayloadJson,
      payloadSha256,
      estimatedCostMicros,
      initialStatus,
      idem,
      actor.id,
      ts,
      ts,
    );
    appendAudit(db, id, actor, 'task.created', { world, department, targetKind, targetRef, initialStatus, payloadSha256 });
    db.exec(`RELEASE SAVEPOINT ${sp}`);
  } catch (err) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw err;
  }

  return Object.freeze({
    created: true,
    assignment: formatAssignment(get(db, 'SELECT * FROM task_assignments WHERE id=?', id)),
  });
}

export function transitionTaskAssignment(db, assignmentId, nextStatus, details = {}, actor) {
  ensureTaskAssignmentSchema(db);
  requireActor(actor, ['SUPER_ADMIN', 'OPS_COMMANDER', 'QA_AUDITOR', 'WORLD_SERVICE']);
  if (!VALID_STATUSES.has(nextStatus)) {
    throw new DomainError(`Invalid task status '${nextStatus}'`, 400);
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = get(db, 'SELECT * FROM task_assignments WHERE id=?', assignmentId);
    if (!row) throw new DomainError('Task assignment not found', 404);
    const allowed = ALLOWED_TRANSITIONS[row.status];
    if (!allowed || !allowed.has(nextStatus)) {
      throw new DomainError(`Invalid task lifecycle transition: ${row.status} -> ${nextStatus}`, 409);
    }
    if (nextStatus === 'AUDITED' && row.assigned_by === actor.id && actor.role !== 'SUPER_ADMIN') {
      throw new DomainError('Independent auditor required for non-owner audit step', 403);
    }

    const ts = nowIso();
    const actualMicros = details.actualCostUsdMicros !== undefined
      ? Math.max(0, Math.round(Number(details.actualCostUsdMicros)))
      : row.actual_cost_usd_micros;
    const resultDigest = details.result !== undefined ? computeSha256Hex(details.result) : row.result_digest;
    const errorMessage = details.errorMessage ? String(details.errorMessage).slice(0, 500) : row.error_message;
    const reviewerId = nextStatus === 'AUDITED' ? actor.id : row.reviewer_id;
    const completedAt = ['COMPLETED', 'FAILED', 'BLOCKED'].includes(nextStatus) ? ts : row.completed_at;

    run(
      db,
      `UPDATE task_assignments
       SET status=?, actual_cost_usd_micros=?, result_digest=?, error_message=?, reviewer_id=?, updated_at=?, completed_at=?
       WHERE id=?`,
      nextStatus,
      actualMicros,
      resultDigest,
      errorMessage,
      reviewerId,
      ts,
      completedAt,
      assignmentId,
    );
    appendAudit(db, assignmentId, actor, `task.${nextStatus.toLowerCase()}`, {
      from: row.status,
      to: nextStatus,
      resultDigest,
      actualCostUsdMicros: actualMicros,
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return formatAssignment(get(db, 'SELECT * FROM task_assignments WHERE id=?', assignmentId));
}

function formatAssignment(row) {
  return Object.freeze({
    id: row.id,
    world: row.world,
    department: row.department,
    targetKind: row.target_kind,
    targetRef: row.target_ref,
    blueprintId: row.blueprint_id,
    poolName: row.pool_name,
    engineKey: row.engine_key,
    operation: row.operation,
    title: row.title,
    priority: row.priority,
    payloadSha256: row.payload_sha256,
    estimatedCostUsdMicros: row.estimated_cost_usd_micros,
    actualCostUsdMicros: row.actual_cost_usd_micros,
    status: row.status,
    assignedBy: row.assigned_by,
    reviewerId: row.reviewer_id,
    resultDigest: row.result_digest,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  });
}

export function listTaskAssignments(db, { world = null, status = null, department = null, limit = 100 } = {}) {
  ensureTaskAssignmentSchema(db);
  const lim = Math.min(250, Math.max(1, Number(limit) || 100));
  const clauses = [];
  const params = [];
  if (world) { clauses.push('world=?'); params.push(world); }
  if (status) { clauses.push('status=?'); params.push(status); }
  if (department) { clauses.push('department=?'); params.push(department); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  return all(db, `SELECT * FROM task_assignments ${where} ORDER BY created_at DESC LIMIT ?`, ...params, lim)
    .map(formatAssignment);
}

export function verifyTaskAssignmentAuditChain(db) {
  ensureTaskAssignmentSchema(db);
  const rows = all(db, 'SELECT * FROM task_assignment_audit ORDER BY seq ASC');
  let expectedPrev = 'GENESIS_TASK_AUDIT_V1';
  for (const r of rows) {
    if (r.prev_hash !== expectedPrev) {
      return Object.freeze({ valid: false, brokenAtSeq: r.seq, reason: 'PREV_HASH_MISMATCH', totalEntries: rows.length });
    }
    const expectedEntry = createHash('sha256')
      .update(`${r.prev_hash}|${r.id}|${r.assignment_id}|${r.actor_id}|${r.actor_role}|${r.event}|${r.metadata_json}|${r.created_at}`)
      .digest('hex');
    if (r.entry_hash !== expectedEntry) {
      return Object.freeze({ valid: false, brokenAtSeq: r.seq, reason: 'ENTRY_HASH_TAMPERED', totalEntries: rows.length });
    }
    expectedPrev = r.entry_hash;
  }
  return Object.freeze({ valid: true, totalEntries: rows.length, tipHash: expectedPrev });
}

export function getOrchestrationCommandSummary(db) {
  ensureTaskAssignmentSchema(db);
  const byStatus = Object.fromEntries(
    all(db, 'SELECT status, COUNT(*) AS n FROM task_assignments GROUP BY status').map((r) => [r.status, r.n]),
  );
  const total = Object.values(byStatus).reduce((s, n) => s + n, 0);
  const chain = verifyTaskAssignmentAuditChain(db);
  return Object.freeze({
    totalAssignments: total,
    byStatus,
    auditChainValid: chain.valid,
    auditEntries: chain.totalEntries,
  });
}
