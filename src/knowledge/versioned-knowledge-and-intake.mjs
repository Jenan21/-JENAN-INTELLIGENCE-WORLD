/**
 * JENAN SECRET INTELLIGENCE WORLD — Versioned Knowledge, Line-Diff, Rollback,
 * Mission-Scoped Robot Grants, Academy Releases & Reference Intake Engine.
 *
 * Ported directly from verified Business World Cold Standby sources:
 *   - `services/intelligence/knowledge-version-service.ts`
 *     (`diffKnowledgeText`, `createVersionedKnowledge`, `createKnowledgeVersion`,
 *      `reviewKnowledgeVersion`, `rollbackKnowledge`, `compareKnowledgeVersions`)
 *   - `services/data-center/robot-grants.ts`
 *     (`MAX_ROBOT_GRANT_DAYS = 365`, `grantRobotKnowledgeAccess`, `revokeRobotKnowledgeAccess`)
 *   - `services/data-center/retrieval.ts`
 *     (governed keyword retrieval, usage audit trail, maker-checker Academy knowledge release)
 *   - `services/data-center/reference-intake.ts`
 *     (SHA-256 deduplication, PII blocking via `detectSensitiveIdentifiers`, automatic classification via `classifyReference`)
 *
 * Constitutional Invariants:
 *   - `ensureVersionedKnowledgeSchema(db)` creates ONLY tables/indexes — ZERO automatic rows.
 *   - No entry can be APPROVED without explicit `source` + `sourcePublishedAt` AND an independent reviewer.
 *   - Zero customer PII can enter the Knowledge Center (`SENSITIVE_IDENTIFIERS_FOUND` -> rejected 422).
 */
import { createHash, randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { classifyReference, detectSensitiveIdentifiers } from './reference-classifier.mjs';

export const MAX_ROBOT_GRANT_DAYS = 365;

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_vk_${++spSeq}`;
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

function requireKnowledgeActor(actor, roles = ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER', 'ACADEMY_REVIEWER']) {
  if (!actor || !roles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Knowledge Center authorization required', 403);
  }
}

function cleanText(val, field, max = 100000) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${field}`, 400);
  }
  return val.trim();
}

export function ensureVersionedKnowledgeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS versioned_knowledge_entries (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT NOT NULL,
      source_url TEXT,
      source_published_at TEXT,
      confidence INTEGER NOT NULL DEFAULT 0 CHECK(confidence BETWEEN 0 AND 100),
      mission_id TEXT,
      specialty TEXT,
      current_version INTEGER NOT NULL DEFAULT 1,
      approval_state TEXT NOT NULL CHECK(approval_state IN ('DRAFT','IN_REVIEW','APPROVED','REJECTED','ARCHIVED')),
      approved_by TEXT,
      approved_at TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vk_entries_state ON versioned_knowledge_entries(approval_state, current_version);

    CREATE TABLE IF NOT EXISTS versioned_knowledge_revisions (
      id TEXT PRIMARY KEY,
      knowledge_id TEXT NOT NULL REFERENCES versioned_knowledge_entries(id),
      version INTEGER NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT NOT NULL,
      source_url TEXT,
      source_published_at TEXT,
      confidence INTEGER NOT NULL DEFAULT 0,
      change_summary TEXT,
      rollback_from INTEGER,
      references_json TEXT NOT NULL DEFAULT '{}',
      approval_state TEXT NOT NULL CHECK(approval_state IN ('DRAFT','IN_REVIEW','APPROVED','REJECTED','ARCHIVED')),
      author_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(knowledge_id, version)
    );

    CREATE TABLE IF NOT EXISTS versioned_knowledge_reviews (
      id TEXT PRIMARY KEY,
      knowledge_id TEXT NOT NULL REFERENCES versioned_knowledge_entries(id),
      revision_id TEXT NOT NULL REFERENCES versioned_knowledge_revisions(id),
      reviewer_id TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('IN_REVIEW','APPROVED','REJECTED','ARCHIVED')),
      notes TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS knowledge_robot_grants (
      id TEXT PRIMARY KEY,
      knowledge_id TEXT NOT NULL REFERENCES versioned_knowledge_entries(id),
      robot_id TEXT NOT NULL,
      principal_id TEXT NOT NULL,
      role_key TEXT NOT NULL,
      specialty TEXT NOT NULL,
      mission_id TEXT NOT NULL,
      access TEXT NOT NULL CHECK(access IN ('READ','PROPOSE')),
      reason TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      granted_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT,
      revoked_by TEXT,
      revoke_reason TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_krg_active ON knowledge_robot_grants(robot_id, mission_id, revoked_at, expires_at);

    CREATE TABLE IF NOT EXISTS knowledge_usage_ledger (
      id TEXT PRIMARY KEY,
      knowledge_id TEXT NOT NULL REFERENCES versioned_knowledge_entries(id),
      revision_id TEXT NOT NULL REFERENCES versioned_knowledge_revisions(id),
      consumer TEXT NOT NULL,
      purpose TEXT NOT NULL,
      mission_id TEXT,
      actor_id TEXT NOT NULL,
      used_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS knowledge_academy_releases (
      id TEXT PRIMARY KEY,
      knowledge_id TEXT NOT NULL REFERENCES versioned_knowledge_entries(id),
      revision_id TEXT NOT NULL REFERENCES versioned_knowledge_revisions(id),
      target_kind TEXT NOT NULL CHECK(target_kind IN ('COURSE','ROBOT','SPECIALTY')),
      target_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PENDING','APPROVED','REJECTED')),
      notes TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      approved_by TEXT,
      created_at TEXT NOT NULL,
      approved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS knowledge_reference_imports (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL,
      checksum_sha256 TEXT NOT NULL UNIQUE,
      purpose TEXT NOT NULL CHECK(purpose IN ('KNOWLEDGE','ACADEMY')),
      type_key TEXT NOT NULL,
      classification_json TEXT NOT NULL,
      warnings_json TEXT NOT NULL,
      knowledge_id TEXT NOT NULL REFERENCES versioned_knowledge_entries(id),
      imported_by TEXT NOT NULL,
      imported_at TEXT NOT NULL
    );
  `);
}

/** Ported from `services/intelligence/knowledge-version-service.ts`. */
export function diffKnowledgeText(previous, current) {
  const left = String(previous ?? '').split(/\r?\n/);
  const right = String(current ?? '').split(/\r?\n/);
  const size = Math.max(left.length, right.length);
  const diff = [];
  for (let i = 0; i < size; i += 1) {
    const before = left[i] ?? null;
    const after = right[i] ?? null;
    if (before !== after) {
      diff.push(Object.freeze({ line: i + 1, before, after, changed: true }));
    }
  }
  return Object.freeze(diff);
}

function assertNoBlockingPii(title, content) {
  const hits = detectSensitiveIdentifiers(`${title}\n${content}`);
  if (hits.blocking.length > 0) {
    throw new DomainError(`SENSITIVE_IDENTIFIERS_FOUND: blocked PII (${hits.blocking.join(', ')})`, 422);
  }
  return hits.warnings;
}

export function createVersionedKnowledge(db, input, actor) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER', 'OPS_COMMANDER', 'ACADEMY_REVIEWER']);
  const title = cleanText(input?.title, 'title', 240);
  const content = cleanText(input?.content, 'content', 100000);
  const source = cleanText(input?.source, 'source', 400);
  assertNoBlockingPii(title, content);

  const confidence = Math.max(0, Math.min(100, Number(input?.confidence ?? 0) || 0));
  return transact(db, () => {
    const id = randomUUID();
    const revId = randomUUID();
    const ts = nowIso();
    run(
      db,
      `INSERT INTO versioned_knowledge_entries
       (id, title, content, source, source_url, source_published_at, confidence, mission_id, specialty, current_version, approval_state, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,1,'DRAFT',?,?,?)`,
      id,
      title,
      content,
      source,
      input?.sourceUrl ? String(input.sourceUrl).slice(0, 500) : null,
      input?.sourcePublishedAt || null,
      confidence,
      input?.missionId || null,
      input?.specialty || null,
      actor.id,
      ts,
      ts,
    );
    run(
      db,
      `INSERT INTO versioned_knowledge_revisions
       (id, knowledge_id, version, title, content, source, source_url, source_published_at, confidence, change_summary, references_json, approval_state, author_id, created_at)
       VALUES (?,?,1,?,?,?,?,?,?,?,?, 'DRAFT',?,?)`,
      revId,
      id,
      title,
      content,
      source,
      input?.sourceUrl ? String(input.sourceUrl).slice(0, 500) : null,
      input?.sourcePublishedAt || null,
      confidence,
      input?.changeSummary ? String(input.changeSummary).slice(0, 500) : 'Initial draft version',
      JSON.stringify(input?.references ?? {}),
      actor.id,
      ts,
    );
    return Object.freeze({ id, revisionId: revId, currentVersion: 1, approvalState: 'DRAFT', title, source });
  });
}

export function createKnowledgeVersion(db, input, actor) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  const knowledgeId = cleanText(input?.knowledgeId, 'knowledgeId', 120);
  const title = cleanText(input?.title, 'title', 240);
  const content = cleanText(input?.content, 'content', 100000);
  const source = cleanText(input?.source, 'source', 400);
  const changeSummary = cleanText(input?.changeSummary, 'changeSummary', 500);
  assertNoBlockingPii(title, content);

  return transact(db, () => {
    const entry = get(db, 'SELECT * FROM versioned_knowledge_entries WHERE id=?', knowledgeId);
    if (!entry) throw new DomainError('Knowledge entry not found', 404);
    const nextVersion = entry.current_version + 1;
    const revId = randomUUID();
    const ts = nowIso();
    const confidence = Math.max(0, Math.min(100, Number(input?.confidence ?? entry.confidence) || 0));

    run(
      db,
      `INSERT INTO versioned_knowledge_revisions
       (id, knowledge_id, version, title, content, source, source_url, source_published_at, confidence, change_summary, references_json, approval_state, author_id, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?)`,
      revId,
      knowledgeId,
      nextVersion,
      title,
      content,
      source,
      input?.sourceUrl ?? entry.source_url,
      input?.sourcePublishedAt ?? entry.source_published_at,
      confidence,
      changeSummary,
      JSON.stringify(input?.references ?? {}),
      actor.id,
      ts,
    );
    run(
      db,
      `UPDATE versioned_knowledge_entries
       SET title=?, content=?, source=?, source_url=?, source_published_at=?, confidence=?, current_version=?, approval_state='DRAFT', approved_by=NULL, approved_at=NULL, updated_at=?
       WHERE id=?`,
      title,
      content,
      source,
      input?.sourceUrl ?? entry.source_url,
      input?.sourcePublishedAt ?? entry.source_published_at,
      confidence,
      nextVersion,
      ts,
      knowledgeId,
    );
    return Object.freeze({ id: knowledgeId, revisionId: revId, currentVersion: nextVersion, approvalState: 'DRAFT' });
  });
}

export function reviewKnowledgeVersion(db, { knowledgeId, state, notes }, actor) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  const nextState = String(state || '').toUpperCase();
  if (!['IN_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED'].includes(nextState)) {
    throw new DomainError('Invalid knowledge review state', 400);
  }
  const cleanNotes = cleanText(notes, 'notes', 2000);

  return transact(db, () => {
    const entry = get(db, 'SELECT * FROM versioned_knowledge_entries WHERE id=?', knowledgeId);
    if (!entry) throw new DomainError('Knowledge entry not found', 404);
    const rev = get(
      db,
      'SELECT * FROM versioned_knowledge_revisions WHERE knowledge_id=? AND version=?',
      knowledgeId,
      entry.current_version,
    );
    if (!rev) throw new DomainError('Knowledge revision not found', 404);
    if (nextState === 'APPROVED') {
      if (!rev.source || !rev.source_published_at) {
        throw new DomainError('Source and sourcePublishedAt are required before knowledge approval', 409);
      }
      if (rev.author_id === actor.id) {
        throw new DomainError('Independent knowledge reviewer required (reviewer cannot approve own draft)', 403);
      }
    }
    const ts = nowIso();
    run(
      db,
      `INSERT INTO versioned_knowledge_reviews (id, knowledge_id, revision_id, reviewer_id, state, notes, created_at)
       VALUES (?,?,?,?,?,?,?)`,
      randomUUID(),
      knowledgeId,
      rev.id,
      actor.id,
      nextState,
      cleanNotes,
      ts,
    );
    run(db, 'UPDATE versioned_knowledge_revisions SET approval_state=? WHERE id=?', nextState, rev.id);
    run(
      db,
      `UPDATE versioned_knowledge_entries SET approval_state=?, approved_by=?, approved_at=?, updated_at=? WHERE id=?`,
      nextState,
      nextState === 'APPROVED' ? actor.id : null,
      nextState === 'APPROVED' ? ts : null,
      ts,
      knowledgeId,
    );
    return Object.freeze({ knowledgeId, version: rev.version, revisionId: rev.id, approvalState: nextState, reviewedBy: actor.id });
  });
}

export function rollbackKnowledge(db, { knowledgeId, targetVersion, reason }, actor) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  const cleanReason = cleanText(reason, 'reason', 500);

  return transact(db, () => {
    const entry = get(db, 'SELECT * FROM versioned_knowledge_entries WHERE id=?', knowledgeId);
    if (!entry) throw new DomainError('Knowledge entry not found', 404);
    const target = get(
      db,
      'SELECT * FROM versioned_knowledge_revisions WHERE knowledge_id=? AND version=?',
      knowledgeId,
      Number(targetVersion),
    );
    if (!target) throw new DomainError('Target rollback version not found', 404);
    const nextVersion = entry.current_version + 1;
    const revId = randomUUID();
    const ts = nowIso();
    run(
      db,
      `INSERT INTO versioned_knowledge_revisions
       (id, knowledge_id, version, title, content, source, source_url, source_published_at, confidence, change_summary, rollback_from, references_json, approval_state, author_id, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?)`,
      revId,
      knowledgeId,
      nextVersion,
      target.title,
      target.content,
      target.source,
      target.source_url,
      target.source_published_at,
      target.confidence,
      cleanReason,
      target.version,
      target.references_json,
      actor.id,
      ts,
    );
    run(
      db,
      `UPDATE versioned_knowledge_entries
       SET title=?, content=?, source=?, source_url=?, source_published_at=?, confidence=?, current_version=?, approval_state='DRAFT', approved_by=NULL, approved_at=NULL, updated_at=?
       WHERE id=?`,
      target.title,
      target.content,
      target.source,
      target.source_url,
      target.source_published_at,
      target.confidence,
      nextVersion,
      ts,
      knowledgeId,
    );
    return Object.freeze({ knowledgeId, newVersion: nextVersion, rolledBackFrom: target.version, approvalState: 'DRAFT' });
  });
}

export function compareKnowledgeVersions(db, { knowledgeId, fromVersion, toVersion }) {
  ensureVersionedKnowledgeSchema(db);
  const from = get(db, 'SELECT * FROM versioned_knowledge_revisions WHERE knowledge_id=? AND version=?', knowledgeId, Number(fromVersion));
  const to = get(db, 'SELECT * FROM versioned_knowledge_revisions WHERE knowledge_id=? AND version=?', knowledgeId, Number(toVersion));
  if (!from || !to) throw new DomainError('Knowledge version not found', 404);
  return Object.freeze({
    knowledgeId,
    fromVersion: from.version,
    toVersion: to.version,
    titleChanged: from.title !== to.title,
    sourceChanged: from.source !== to.source || from.source_url !== to.source_url,
    confidence: Object.freeze({ before: from.confidence, after: to.confidence }),
    lines: diffKnowledgeText(from.content, to.content),
  });
}

/** Ported from `services/data-center/robot-grants.ts`. */
export function grantRobotKnowledgeAccess(db, input, actor, { now = new Date() } = {}) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN']);
  const expiresAt = new Date(input?.expiresAt);
  if (Number.isNaN(expiresAt.getTime()) || !(expiresAt > now)) {
    throw new DomainError('GRANT_EXPIRY_MUST_BE_FUTURE', 400);
  }
  if (expiresAt.getTime() - now.getTime() > MAX_ROBOT_GRANT_DAYS * 86_400_000) {
    throw new DomainError('GRANT_EXPIRY_TOO_FAR', 400);
  }
  const knowledgeId = cleanText(input?.knowledgeId, 'knowledgeId', 120);
  if (!get(db, 'SELECT id FROM versioned_knowledge_entries WHERE id=?', knowledgeId)) {
    throw new DomainError('SOURCE_NOT_FOUND', 404);
  }
  const robotId = cleanText(input?.robotId, 'robotId', 120);
  const principalId = cleanText(input?.principalId || actor.id, 'principalId', 120);
  const roleKey = cleanText(input?.roleKey || 'ROBOT_SPECIALIST', 'roleKey', 80);
  const specialty = cleanText(input?.specialty, 'specialty', 140);
  const missionId = cleanText(input?.missionId, 'missionId', 120);
  const access = input?.access === 'PROPOSE' ? 'PROPOSE' : 'READ';
  const reason = cleanText(input?.reason, 'reason', 500);

  return transact(db, () => {
    const active = get(
      db,
      `SELECT id FROM knowledge_robot_grants
       WHERE knowledge_id=? AND robot_id=? AND mission_id=? AND specialty=? AND revoked_at IS NULL AND expires_at > ?`,
      knowledgeId,
      robotId,
      missionId,
      specialty,
      now.toISOString(),
    );
    if (active) throw new DomainError('ROBOT_GRANT_ALREADY_ACTIVE', 409);
    const id = randomUUID();
    const ts = now.toISOString();
    run(
      db,
      `INSERT INTO knowledge_robot_grants
       (id, knowledge_id, robot_id, principal_id, role_key, specialty, mission_id, access, reason, expires_at, granted_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      knowledgeId,
      robotId,
      principalId,
      roleKey,
      specialty,
      missionId,
      access,
      reason,
      expiresAt.toISOString(),
      actor.id,
      ts,
    );
    return Object.freeze({ id, knowledgeId, robotId, missionId, specialty, access, expiresAt: expiresAt.toISOString() });
  });
}

export function revokeRobotKnowledgeAccess(db, { grantId, reason }, actor) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  const cleanReason = cleanText(reason, 'reason', 500);
  const grant = get(db, 'SELECT * FROM knowledge_robot_grants WHERE id=?', grantId);
  if (!grant) throw new DomainError('ROBOT_GRANT_NOT_FOUND', 404);
  if (grant.revoked_at) throw new DomainError('ROBOT_GRANT_ALREADY_REVOKED', 409);
  const ts = nowIso();
  run(
    db,
    'UPDATE knowledge_robot_grants SET revoked_at=?, revoked_by=?, revoke_reason=? WHERE id=? AND revoked_at IS NULL',
    ts,
    actor.id,
    cleanReason,
    grantId,
  );
  return Object.freeze({ grantId, revoked: true, revokedAt: ts });
}

/** Ported governed retrieval: returns ONLY currently APPROVED knowledge covered by an active unrevoked grant. */
export function retrieveGrantedRobotKnowledge(db, { robotId, missionId, query = '', limit = 10 }, { now = new Date() } = {}) {
  ensureVersionedKnowledgeSchema(db);
  const ts = now.toISOString();
  const rows = all(
    db,
    `SELECT e.id AS knowledge_id, r.id AS revision_id, r.version, e.title, e.source, e.content, g.specialty, g.principal_id
     FROM knowledge_robot_grants g
     JOIN versioned_knowledge_entries e ON e.id = g.knowledge_id
     JOIN versioned_knowledge_revisions r ON r.knowledge_id = e.id AND r.version = e.current_version
     WHERE g.robot_id=? AND g.mission_id=? AND g.revoked_at IS NULL AND g.expires_at > ?
       AND e.approval_state='APPROVED' AND r.approval_state='APPROVED'
     ORDER BY e.confidence DESC, e.updated_at DESC`,
    robotId,
    missionId,
    ts,
  );
  const q = String(query || '').trim().toLowerCase();
  const filtered = q
    ? rows.filter((r) => r.title.toLowerCase().includes(q) || r.content.toLowerCase().includes(q))
    : rows;
  return filtered.slice(0, Math.max(1, Math.min(50, Number(limit) || 10))).map((r) =>
    Object.freeze({
      knowledgeId: r.knowledge_id,
      revisionId: r.revision_id,
      version: r.version,
      title: r.title,
      source: r.source,
      content: r.content,
      specialty: r.specialty,
      principalId: r.principal_id,
    }),
  );
}

/** Ported from `services/data-center/retrieval.ts` — maker-checker Academy knowledge release gate. */
export function requestAcademyKnowledgeRelease(db, { knowledgeId, targetKind, targetId, notes }, actor) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  if (!['COURSE', 'ROBOT', 'SPECIALTY'].includes(targetKind)) {
    throw new DomainError("targetKind must be 'COURSE', 'ROBOT', or 'SPECIALTY'", 400);
  }
  const entry = get(db, 'SELECT * FROM versioned_knowledge_entries WHERE id=?', knowledgeId);
  if (!entry || entry.approval_state !== 'APPROVED') {
    throw new DomainError('APPROVED_KNOWLEDGE_REQUIRED', 409);
  }
  const rev = get(
    db,
    'SELECT id FROM versioned_knowledge_revisions WHERE knowledge_id=? AND version=?',
    knowledgeId,
    entry.current_version,
  );
  const id = randomUUID();
  const ts = nowIso();
  run(
    db,
    `INSERT INTO knowledge_academy_releases (id, knowledge_id, revision_id, target_kind, target_id, status, notes, requested_by, created_at)
     VALUES (?,?,?,?,?,'PENDING',?,?,?)`,
    id,
    knowledgeId,
    rev.id,
    targetKind,
    cleanText(targetId, 'targetId', 120),
    cleanText(notes, 'notes', 1000),
    actor.id,
    ts,
  );
  return Object.freeze({ id, knowledgeId, revisionId: rev.id, targetKind, targetId, status: 'PENDING', createdAt: ts });
}

export function approveAcademyKnowledgeRelease(db, { releaseId, notes }, actor) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER', 'ACADEMY_REVIEWER']);
  const rel = get(db, 'SELECT * FROM knowledge_academy_releases WHERE id=?', releaseId);
  if (!rel || rel.status !== 'PENDING') throw new DomainError('PENDING_RELEASE_NOT_FOUND', 409);
  if (rel.requested_by === actor.id) {
    throw new DomainError('INDEPENDENT_RELEASE_APPROVAL_REQUIRED', 403);
  }
  const ts = nowIso();
  run(
    db,
    `UPDATE knowledge_academy_releases SET status='APPROVED', approved_by=?, approved_at=?, notes=? WHERE id=?`,
    actor.id,
    ts,
    cleanText(notes || rel.notes, 'notes', 1000),
    releaseId,
  );
  return Object.freeze({ releaseId, status: 'APPROVED', approvedBy: actor.id, approvedAt: ts });
}

/**
 * Ported from `services/data-center/reference-intake.ts`:
 * Screens text for blocking PII, deduplicates via SHA-256 checksum, classifies automatically
 * via `classifyReference`, and imports strictly as DRAFT awaiting independent human approval.
 */
export function intakeReferenceDocument(db, { fileName, textContent, source, purpose = 'KNOWLEDGE', specialtyHint = '' }, actor) {
  ensureVersionedKnowledgeSchema(db);
  requireKnowledgeActor(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  const cleanName = cleanText(fileName, 'fileName', 240);
  const body = cleanText(textContent, 'textContent', 100000);
  const cleanSource = cleanText(source, 'source', 400);
  const cleanPurpose = purpose === 'ACADEMY' ? 'ACADEMY' : 'KNOWLEDGE';

  const sensitive = detectSensitiveIdentifiers(body);
  if (sensitive.blocking.length > 0) {
    return Object.freeze({
      fileName: cleanName,
      status: 'REJECTED',
      reason: 'SENSITIVE_IDENTIFIERS_FOUND',
      findings: sensitive.blocking,
    });
  }

  const checksum = createHash('sha256').update(body, 'utf8').digest('hex');
  const duplicate = get(db, 'SELECT knowledge_id FROM knowledge_reference_imports WHERE checksum_sha256=?', checksum);
  if (duplicate) {
    return Object.freeze({
      fileName: cleanName,
      status: 'SKIPPED',
      reason: 'DUPLICATE_FILE',
      existingKnowledgeId: duplicate.knowledge_id,
    });
  }

  const ext = cleanName.includes('.') ? cleanName.split('.').pop().toLowerCase() : 'txt';
  const classification = classifyReference({ fileName: cleanName, extension: ext, text: body, specialtyHint });
  const title = cleanName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 240) || cleanName;
  const warnings = sensitive.warnings.map((w) => `CONTAINS_${w}`);
  if (classification.confidence < 50) warnings.push('LOW_CLASSIFICATION_CONFIDENCE');

  const created = createVersionedKnowledge(
    db,
    {
      title,
      content: body,
      source: cleanSource,
      specialty: classification.specialties[0] || specialtyHint || null,
      references: { checksumSha256: checksum, classification, purpose: cleanPurpose },
    },
    actor,
  );
  const importId = randomUUID();
  run(
    db,
    `INSERT INTO knowledge_reference_imports (id, file_name, checksum_sha256, purpose, type_key, classification_json, warnings_json, knowledge_id, imported_by, imported_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    importId,
    cleanName,
    checksum,
    cleanPurpose,
    classification.typeKey,
    JSON.stringify(classification),
    JSON.stringify(warnings),
    created.id,
    actor.id,
    nowIso(),
  );

  return Object.freeze({
    importId,
    fileName: cleanName,
    status: 'IMPORTED',
    knowledgeId: created.id,
    approvalState: 'DRAFT',
    checksumSha256: checksum,
    classification,
    warnings,
  });
}
