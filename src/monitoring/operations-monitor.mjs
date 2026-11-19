/**
 * Operations Observability, Evaluation, and Continuous Improvement Engine
 * for Intelligence World Factory.
 * Ported from jenanbiz1-git/services/observability/operations-observability-service.ts
 * and integrated with src/models/platform-observations.mjs.
 *
 * Tracks worker heartbeats, stale worker detection, operational alerts & incidents,
 * backup & restore drill evidence, and quality evaluation feedback loops in SQLite.
 * Pure local persistence — no background daemons, no external network calls.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { buildPlatformObservations } from '../models/platform-observations.mjs';

const q = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const exec = (db, sql, ...args) => db.prepare(sql).run(...args);
const iso = (d = new Date()) => (d instanceof Date ? d : new Date(d)).toISOString();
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

function requireOperator(actor, allowed = ['SUPER_ADMIN', 'SECURITY_MONITOR', 'ACADEMY_EVALUATOR', 'KNOWLEDGE_REVIEWER']) {
  if (!actor || !allowed.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Authorized monitor or owner required', 403);
  }
}

export function ensureOperationsMonitorSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ops_worker_nodes(
      id TEXT PRIMARY KEY,
      worker_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ONLINE','DEGRADED','OFFLINE')),
      version TEXT,
      capabilities TEXT NOT NULL,
      last_heartbeat_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ops_worker_heartbeats(
      id TEXT PRIMARY KEY,
      worker_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ONLINE','DEGRADED','OFFLINE')),
      active_jobs INTEGER NOT NULL DEFAULT 0,
      load_percent INTEGER NOT NULL DEFAULT 0,
      trace_id TEXT,
      metadata TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      FOREIGN KEY(worker_id) REFERENCES ops_worker_nodes(id)
    );
    CREATE TABLE IF NOT EXISTS ops_incidents(
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('INFO','WARNING','ERROR','CRITICAL')),
      status TEXT NOT NULL CHECK(status IN ('OPEN','INVESTIGATING','MITIGATED','RESOLVED')),
      trace_id TEXT,
      opened_by TEXT NOT NULL,
      opened_at TEXT NOT NULL,
      resolved_at TEXT
    );
    CREATE TABLE IF NOT EXISTS ops_alerts(
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      source TEXT NOT NULL,
      title TEXT NOT NULL,
      details TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('INFO','WARNING','ERROR','CRITICAL')),
      status TEXT NOT NULL CHECK(status IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
      entity_type TEXT,
      entity_id TEXT,
      trace_id TEXT,
      created_at TEXT NOT NULL,
      acknowledged_at TEXT,
      resolved_at TEXT,
      FOREIGN KEY(incident_id) REFERENCES ops_incidents(id)
    );
    CREATE TABLE IF NOT EXISTS ops_backup_records(
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      storage_key TEXT,
      checksum TEXT,
      size_bytes INTEGER,
      status TEXT NOT NULL CHECK(status IN ('RUNNING','SUCCEEDED','FAILED')),
      error TEXT,
      recorded_by TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS ops_restore_drills(
      id TEXT PRIMARY KEY,
      backup_id TEXT NOT NULL,
      target TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PLANNED','RUNNING','SUCCEEDED','FAILED')),
      evidence TEXT NOT NULL,
      error TEXT,
      recorded_by TEXT NOT NULL,
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(backup_id) REFERENCES ops_backup_records(id)
    );
    CREATE TABLE IF NOT EXISTS ops_evaluation_feedback(
      id TEXT PRIMARY KEY,
      subject_type TEXT NOT NULL CHECK(subject_type IN ('ROBOT','TASK','KNOWLEDGE','MODEL','ACADEMY','BRIDGE')),
      subject_id TEXT NOT NULL,
      world TEXT NOT NULL,
      score INTEGER NOT NULL CHECK(score >= 0 AND score <= 100),
      passed INTEGER NOT NULL CHECK(passed IN (0,1)),
      recommendation TEXT NOT NULL,
      evaluator_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ops_eval_subject ON ops_evaluation_feedback(subject_type, subject_id, created_at DESC);
  `);
}

export function recordWorkerHeartbeat(db, input, actor, now = new Date()) {
  requireOperator(actor, ['SUPER_ADMIN', 'SECURITY_MONITOR']);
  const key = txt(input?.key, 'worker key', 120);
  const name = txt(input?.name, 'worker name', 160);
  const status = input?.status;
  if (!['ONLINE', 'DEGRADED', 'OFFLINE'].includes(status)) throw new DomainError('Invalid worker status');
  const activeJobs = input?.activeJobs ?? 0;
  const loadPercent = input?.loadPercent ?? 0;
  if (!Number.isInteger(activeJobs) || activeJobs < 0) throw new DomainError('Invalid activeJobs');
  if (!Number.isInteger(loadPercent) || loadPercent < 0 || loadPercent > 100) throw new DomainError('Invalid loadPercent');
  const capabilities = Array.isArray(input?.capabilities) ? input.capabilities : [];
  const when = iso(now);

  return tx(db, () => {
    const existing = q(db, 'SELECT id FROM ops_worker_nodes WHERE worker_key=?', key);
    const workerId = existing?.id ?? randomUUID();
    exec(
      db,
      `INSERT INTO ops_worker_nodes(id,worker_key,name,status,version,capabilities,last_heartbeat_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?)
       ON CONFLICT(worker_key) DO UPDATE SET name=excluded.name,status=excluded.status,version=excluded.version,
         capabilities=excluded.capabilities,last_heartbeat_at=excluded.last_heartbeat_at,updated_at=excluded.updated_at`,
      workerId, key, name, status, input?.version ?? null, JSON.stringify(capabilities), when, when,
    );
    exec(
      db,
      `INSERT INTO ops_worker_heartbeats(id,worker_id,status,active_jobs,load_percent,trace_id,metadata,recorded_at)
       VALUES(?,?,?,?,?,?,?,?)`,
      randomUUID(), workerId, status, activeJobs, loadPercent, input?.traceId ?? null, JSON.stringify(input?.metadata ?? {}), when,
    );
    return { id: workerId, key, name, status, lastHeartbeatAt: when };
  });
}

export function markStaleWorkersOffline(db, staleAfterSeconds = 90, now = new Date()) {
  if (!Number.isInteger(staleAfterSeconds) || staleAfterSeconds < 1) throw new DomainError('Invalid staleAfterSeconds');
  const threshold = new Date((now instanceof Date ? now : new Date(now)).getTime() - staleAfterSeconds * 1000).toISOString();
  const result = exec(
    db,
    `UPDATE ops_worker_nodes SET status='OFFLINE', updated_at=?
     WHERE last_heartbeat_at < ? AND status IN ('ONLINE','DEGRADED')`,
    iso(now), threshold,
  );
  return { markedOffline: result.changes };
}

export function openOperationalIncident(db, input, actor) {
  requireOperator(actor, ['SUPER_ADMIN', 'SECURITY_MONITOR']);
  const title = txt(input?.title, 'incident title', 200);
  const summary = txt(input?.summary, 'incident summary', 2000);
  const severity = input?.severity ?? 'ERROR';
  if (!['INFO', 'WARNING', 'ERROR', 'CRITICAL'].includes(severity)) throw new DomainError('Invalid severity');
  return tx(db, () => {
    const id = randomUUID();
    const openedAt = iso();
    exec(
      db,
      `INSERT INTO ops_incidents(id,title,summary,severity,status,trace_id,opened_by,opened_at)
       VALUES(?,?,?,?, 'OPEN', ?, ?, ?)`,
      id, title, summary, severity, input?.traceId ?? randomUUID(), actor.id, openedAt,
    );
    return { id, title, severity, status: 'OPEN', openedAt };
  });
}

export function updateOperationalIncident(db, incidentId, status, actor) {
  requireOperator(actor, ['SUPER_ADMIN', 'SECURITY_MONITOR']);
  if (!['OPEN', 'INVESTIGATING', 'MITIGATED', 'RESOLVED'].includes(status)) throw new DomainError('Invalid incident status');
  return tx(db, () => {
    const row = q(db, 'SELECT id FROM ops_incidents WHERE id=?', txt(incidentId, 'incidentId'));
    if (!row) throw new DomainError('Operational incident not found', 404);
    const resolvedAt = status === 'RESOLVED' ? iso() : null;
    exec(db, 'UPDATE ops_incidents SET status=?, resolved_at=COALESCE(?, resolved_at) WHERE id=?', status, resolvedAt, row.id);
    return { id: row.id, status, resolvedAt };
  });
}

export function openOperationalAlert(db, input, actor) {
  requireOperator(actor, ['SUPER_ADMIN', 'SECURITY_MONITOR']);
  const source = txt(input?.source, 'alert source', 120);
  const title = txt(input?.title, 'alert title', 200);
  const details = txt(input?.details, 'alert details', 2000);
  const severity = input?.severity ?? 'WARNING';
  if (!['INFO', 'WARNING', 'ERROR', 'CRITICAL'].includes(severity)) throw new DomainError('Invalid severity');
  return tx(db, () => {
    const id = randomUUID();
    const createdAt = iso();
    exec(
      db,
      `INSERT INTO ops_alerts(id,incident_id,source,title,details,severity,status,entity_type,entity_id,trace_id,created_at)
       VALUES(?,?,?,?,?,?,'OPEN',?,?,?,?)`,
      id, input?.incidentId ?? null, source, title, details, severity,
      input?.entityType ?? null, input?.entityId ?? null, input?.traceId ?? randomUUID(), createdAt,
    );
    return { id, source, title, severity, status: 'OPEN', createdAt };
  });
}

export function updateOperationalAlert(db, alertId, status, actor) {
  requireOperator(actor, ['SUPER_ADMIN', 'SECURITY_MONITOR']);
  if (!['ACKNOWLEDGED', 'RESOLVED'].includes(status)) throw new DomainError('Invalid alert status');
  return tx(db, () => {
    const row = q(db, 'SELECT id FROM ops_alerts WHERE id=?', txt(alertId, 'alertId'));
    if (!row) throw new DomainError('Operational alert not found', 404);
    const now = iso();
    exec(
      db,
      `UPDATE ops_alerts SET status=?,
        acknowledged_at=CASE WHEN ?='ACKNOWLEDGED' THEN ? ELSE acknowledged_at END,
        resolved_at=CASE WHEN ?='RESOLVED' THEN ? ELSE resolved_at END
       WHERE id=?`,
      status, status, now, status, now, row.id,
    );
    return { id: row.id, status };
  });
}

export function recordBackup(db, input, actor) {
  requireOperator(actor, ['SUPER_ADMIN', 'SECURITY_MONITOR']);
  const provider = txt(input?.provider, 'backup provider', 120);
  const status = input?.status;
  if (!['RUNNING', 'SUCCEEDED', 'FAILED'].includes(status)) throw new DomainError('Invalid backup status');
  const sizeBytes = input?.sizeBytes == null ? null : Number(input.sizeBytes);
  if (sizeBytes !== null && (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0)) throw new DomainError('Invalid sizeBytes');
  return tx(db, () => {
    const id = randomUUID();
    const startedAt = iso();
    const completedAt = status === 'RUNNING' ? null : startedAt;
    exec(
      db,
      `INSERT INTO ops_backup_records(id,provider,storage_key,checksum,size_bytes,status,error,recorded_by,started_at,completed_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      id, provider, input?.storageKey ?? null, input?.checksum ?? null, sizeBytes,
      status, input?.error ?? null, actor.id, startedAt, completedAt,
    );
    return { id, provider, status, checksum: input?.checksum ?? null, startedAt, completedAt };
  });
}

export function recordRestoreDrill(db, input, actor) {
  requireOperator(actor, ['SUPER_ADMIN', 'SECURITY_MONITOR']);
  const backupId = txt(input?.backupId, 'backupId');
  const target = txt(input?.target, 'target', 200);
  const status = input?.status;
  if (!['PLANNED', 'RUNNING', 'SUCCEEDED', 'FAILED'].includes(status)) throw new DomainError('Invalid restore drill status');
  return tx(db, () => {
    const backup = q(db, 'SELECT id FROM ops_backup_records WHERE id=?', backupId);
    if (!backup) throw new DomainError('Backup record not found', 404);
    const id = randomUUID();
    const now = iso();
    const startedAt = status === 'PLANNED' ? null : now;
    const completedAt = ['SUCCEEDED', 'FAILED'].includes(status) ? now : null;
    exec(
      db,
      `INSERT INTO ops_restore_drills(id,backup_id,target,status,evidence,error,recorded_by,started_at,completed_at,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      id, backupId, target, status, JSON.stringify(input?.evidence ?? {}), input?.error ?? null,
      actor.id, startedAt, completedAt, now,
    );
    return { id, backupId, target, status, startedAt, completedAt };
  });
}

export function recordEvaluationFeedback(db, input, actor) {
  requireOperator(actor, ['SUPER_ADMIN', 'ACADEMY_EVALUATOR', 'KNOWLEDGE_REVIEWER']);
  const subjectType = input?.subjectType;
  if (!['ROBOT', 'TASK', 'KNOWLEDGE', 'MODEL', 'ACADEMY', 'BRIDGE'].includes(subjectType)) {
    throw new DomainError('Invalid subjectType');
  }
  const subjectId = txt(input?.subjectId, 'subjectId', 160);
  const world = txt(input?.world, 'world', 70);
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid world');
  const score = input?.score;
  if (!Number.isInteger(score) || score < 0 || score > 100) throw new DomainError('Evaluation score must be 0..100');
  const passed = Boolean(input?.passed);
  const recommendation = txt(input?.recommendation, 'recommendation', 1000);

  return tx(db, () => {
    const id = randomUUID();
    const createdAt = iso();
    exec(
      db,
      `INSERT INTO ops_evaluation_feedback(id,subject_type,subject_id,world,score,passed,recommendation,evaluator_id,created_at)
       VALUES(?,?,?,?,?,?,?,?,?)`,
      id, subjectType, subjectId, world, score, passed ? 1 : 0, recommendation, actor.id, createdAt,
    );
    return { id, subjectType, subjectId, world, score, passed, recommendation, evaluatorId: actor.id, createdAt };
  });
}

export function getOperationsMonitorSnapshot(db, actor, now = new Date()) {
  requireOperator(actor);
  markStaleWorkersOffline(db, 90, now);
  const workers = all(db, 'SELECT * FROM ops_worker_nodes ORDER BY updated_at DESC LIMIT 100');
  const alerts = all(db, 'SELECT * FROM ops_alerts ORDER BY created_at DESC LIMIT 100');
  const incidents = all(db, 'SELECT * FROM ops_incidents ORDER BY opened_at DESC LIMIT 100');
  const backups = all(db, 'SELECT * FROM ops_backup_records ORDER BY started_at DESC LIMIT 50');
  const drills = all(db, 'SELECT * FROM ops_restore_drills ORDER BY created_at DESC LIMIT 50');
  const evaluations = all(db, 'SELECT * FROM ops_evaluation_feedback ORDER BY created_at DESC LIMIT 100');
  const avgEvalScore = evaluations.length
    ? Math.round(evaluations.reduce((sum, e) => sum + e.score, 0) / evaluations.length)
    : null;
  const passRate = evaluations.length
    ? Math.round((evaluations.filter((e) => e.passed === 1).length / evaluations.length) * 100)
    : null;

  const pendingKnowledge = q(db, "SELECT COUNT(*) AS n FROM central_knowledge_versions WHERE state='DRAFT'")?.n ?? 0;
  const openTasks = q(db, "SELECT COUNT(*) AS n FROM pilot_tasks WHERE state IN ('QUEUED','APPROVED_FOR_SANDBOX')")?.n ?? 0;
  const observations = buildPlatformObservations({
    pendingKnowledge,
    openTasks,
    activeAlerts: alerts.filter((a) => a.status === 'OPEN').length,
    openIncidents: incidents.filter((i) => i.status !== 'RESOLVED').length,
  });

  return {
    workers,
    alerts,
    incidents,
    backups,
    drills,
    evaluations: {
      total: evaluations.length,
      averageScore: avgEvalScore,
      passRate,
      recent: evaluations.slice(0, 20),
    },
    observations,
  };
}
