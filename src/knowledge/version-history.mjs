/**
 * Knowledge version diffing, rollback-to-DRAFT, and evidence linking for
 * Intelligence World central knowledge sources.
 * Ported from jenanbiz1-git/services/intelligence/knowledge-version-service.ts.
 *
 * Rollback NEVER auto-publishes: it creates a new immutable DRAFT version from a
 * historical target version so an independent reviewer must still verify and approve it.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { computeDataCenterVersionChecksum } from './version-checksum.mjs';

const q = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const exec = (db, sql, ...args) => db.prepare(sql).run(...args);
const iso = () => new Date().toISOString();
const tx = (db, fn) => {
  db.exec('BEGIN IMMEDIATE');
  try { const res = fn(); db.exec('COMMIT'); return res; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};

function txt(value, name, max = 300) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new DomainError(`Invalid ${name}`);
  }
  return value.trim();
}

function owner(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Owner permission required', 403);
  }
}

export function diffKnowledgeText(previous, current) {
  const left = String(previous ?? '').split(/\r?\n/);
  const right = String(current ?? '').split(/\r?\n/);
  const size = Math.max(left.length, right.length);
  const diff = [];
  for (let index = 0; index < size; index += 1) {
    const before = left[index] ?? null;
    const after = right[index] ?? null;
    if (before !== after) diff.push({ line: index + 1, before, after, changed: true });
  }
  return diff;
}

export function ensureKnowledgeEvidenceLinksSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS central_knowledge_evidence_links(
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      version_id TEXT NOT NULL,
      version_no INTEGER NOT NULL,
      evidence_ref TEXT NOT NULL,
      note TEXT,
      linked_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(source_id) REFERENCES central_knowledge_sources(id),
      FOREIGN KEY(version_id) REFERENCES central_knowledge_versions(id)
    );
    CREATE INDEX IF NOT EXISTS idx_knowledge_evidence_links
      ON central_knowledge_evidence_links(source_id, version_no);
  `);
}

export function compareCentralKnowledgeVersions(db, sourceId, fromVersionNo, toVersionNo) {
  const id = txt(sourceId, 'sourceId');
  if (!Number.isInteger(fromVersionNo) || fromVersionNo < 1 || !Number.isInteger(toVersionNo) || toVersionNo < 1) {
    throw new DomainError('Valid positive integer version numbers required');
  }
  const from = q(db, 'SELECT * FROM central_knowledge_versions WHERE source_id=? AND version_no=?', id, fromVersionNo);
  const to = q(db, 'SELECT * FROM central_knowledge_versions WHERE source_id=? AND version_no=?', id, toVersionNo);
  if (!from || !to) throw new DomainError('Knowledge version not found', 404);
  return {
    sourceId: id,
    fromVersion: fromVersionNo,
    toVersion: toVersionNo,
    titleChanged: from.title !== to.title,
    evidenceStatusChanged: from.evidence_status !== to.evidence_status,
    provenanceChanged: from.provenance !== to.provenance,
    lines: diffKnowledgeText(from.content, to.content),
  };
}

export function rollbackCentralKnowledgeVersion(db, input, actor) {
  owner(actor);
  const sourceId = txt(input?.sourceId, 'sourceId');
  const targetVersionNo = input?.targetVersionNo;
  const reason = txt(input?.reason, 'rollback reason', 2000);
  if (!Number.isInteger(targetVersionNo) || targetVersionNo < 1) {
    throw new DomainError('Valid targetVersionNo required');
  }

  return tx(db, () => {
    const source = q(db, 'SELECT * FROM central_knowledge_sources WHERE id=?', sourceId);
    if (!source) throw new DomainError('Knowledge source not found', 404);
    const target = q(db, 'SELECT * FROM central_knowledge_versions WHERE source_id=? AND version_no=?', sourceId, targetVersionNo);
    if (!target) throw new DomainError('Target knowledge version not found', 404);

    const maxNo = q(db, 'SELECT COALESCE(MAX(version_no),0) AS n FROM central_knowledge_versions WHERE source_id=?', sourceId).n;
    const nextNo = maxNo + 1;
    const id = randomUUID();
    const now = iso();
    const provenance = JSON.parse(target.provenance);
    const missionContexts = target.mission ? [target.mission] : [];
    const checksum = computeDataCenterVersionChecksum({
      title: target.title,
      content: target.content,
      evidenceStatus: target.evidence_status,
      origin: target.origin,
      provenance,
      specialties: [source.specialty],
      missionContexts,
      requiredPermission: null,
      sourcePublishedAt: target.source_published_at ? new Date(target.source_published_at) : null,
      expiresAt: target.expires_at ? new Date(target.expires_at) : null,
      effectiveFrom: null,
      effectiveTo: null,
      attribution: null,
      coverageCountries: [],
      coverageRegions: [],
      bboxWest: null,
      bboxSouth: null,
      bboxEast: null,
      bboxNorth: null,
      upstreamVersionIds: [],
    });

    exec(
      db,
      `INSERT INTO central_knowledge_versions
       (id,source_id,version_no,title,content,evidence_status,origin,provenance,mission,checksum,state,author_id,created_at,source_published_at,expires_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, sourceId, nextNo, target.title, target.content, target.evidence_status, target.origin,
      target.provenance, target.mission, checksum, 'DRAFT', actor.id, now,
      target.source_published_at, target.expires_at,
    );
    exec(
      db,
      'INSERT INTO central_knowledge_audit VALUES(?,?,?,?,?,?)',
      randomUUID(), actor.id, 'version.rolled_back', id,
      JSON.stringify({ sourceId, newVersion: nextNo, targetVersion: targetVersionNo, reason }), now,
    );
    return { id, sourceId, version: nextNo, rolledBackFrom: targetVersionNo, state: 'DRAFT', checksum };
  });
}

export function linkCentralKnowledgeEvidence(db, input, actor) {
  if (!actor || !['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER'].includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Authorized reviewer or owner required', 403);
  }
  const sourceId = txt(input?.sourceId, 'sourceId');
  const evidenceRef = txt(input?.evidenceRef, 'evidenceRef', 500);
  const note = input?.note == null ? null : txt(input.note, 'note', 2000);
  const versionNo = input?.versionNo;

  return tx(db, () => {
    const source = q(db, 'SELECT * FROM central_knowledge_sources WHERE id=?', sourceId);
    if (!source) throw new DomainError('Knowledge source not found', 404);
    const resolvedVersionNo = versionNo ?? source.current_version;
    if (!Number.isInteger(resolvedVersionNo) || resolvedVersionNo < 1) {
      throw new DomainError('No target version specified or published', 409);
    }
    const version = q(db, 'SELECT id, version_no FROM central_knowledge_versions WHERE source_id=? AND version_no=?', sourceId, resolvedVersionNo);
    if (!version) throw new DomainError('Knowledge version not found', 404);

    const id = randomUUID();
    const now = iso();
    exec(
      db,
      `INSERT INTO central_knowledge_evidence_links
       (id,source_id,version_id,version_no,evidence_ref,note,linked_by,created_at)
       VALUES(?,?,?,?,?,?,?,?)`,
      id, sourceId, version.id, version.version_no, evidenceRef, note, actor.id, now,
    );
    exec(
      db,
      'INSERT INTO central_knowledge_audit VALUES(?,?,?,?,?,?)',
      randomUUID(), actor.id, 'evidence.linked', id,
      JSON.stringify({ sourceId, versionId: version.id, versionNo: version.version_no, evidenceRef }), now,
    );
    return { id, sourceId, versionId: version.id, versionNo: version.version_no, evidenceRef, note, linkedBy: actor.id, createdAt: now };
  });
}

export function listCentralKnowledgeEvidence(db, sourceId, versionNo = null) {
  const id = txt(sourceId, 'sourceId');
  const rows = versionNo == null
    ? all(db, 'SELECT * FROM central_knowledge_evidence_links WHERE source_id=? ORDER BY created_at DESC LIMIT 100', id)
    : all(db, 'SELECT * FROM central_knowledge_evidence_links WHERE source_id=? AND version_no=? ORDER BY created_at DESC LIMIT 100', id, versionNo);
  return rows.map((row) => ({
    id: row.id,
    sourceId: row.source_id,
    versionId: row.version_id,
    versionNo: row.version_no,
    evidenceRef: row.evidence_ref,
    note: row.note,
    linkedBy: row.linked_by,
    createdAt: row.created_at,
  }));
}
