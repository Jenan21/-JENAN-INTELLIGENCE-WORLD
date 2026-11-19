/**
 * Deterministic seven-factor confidence scoring and human-entered quality assessment
 * ledger for Intelligence World central knowledge versions.
 * Ported from jenanbiz1-git/services/data-center/{policy,quality}.ts.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';

export const DC_CONFIDENCE_POLICY_VERSION = 'dc-confidence-v2-seven-factors';

const q = (db, sql, ...args) => db.prepare(sql).get(...args);
const exec = (db, sql, ...args) => db.prepare(sql).run(...args);
const iso = () => new Date().toISOString();
const tx = (db, fn) => {
  db.exec('BEGIN IMMEDIATE');
  try { const res = fn(); db.exec('COMMIT'); return res; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};

function requireReviewerOrOwner(actor) {
  if (!actor || !['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER'].includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Authorized knowledge assessor required', 403);
  }
}

function txt(value, name, max = 300) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new DomainError(`Invalid ${name}`);
  }
  return value.trim();
}

export function deterministicConfidence(input) {
  const now = input?.now instanceof Date ? input.now : new Date();
  const evidenceScores = { VERIFIED: 35, ESTIMATED: 18, DERIVED: 25, UNVERIFIED: 4, CONFLICTED: 0 };
  const evidence = evidenceScores[input?.evidenceStatus] ?? 0;
  const provenanceCount = Math.max(0, Math.floor(Number(input?.provenanceCount ?? 0)));
  const provenance = Math.min(15, provenanceCount * 3);
  const freshnessDays = Math.max(1, Number(input?.freshnessDays ?? 365));
  const published = input?.sourcePublishedAt ? new Date(input.sourcePublishedAt) : null;
  const expires = input?.expiresAt ? new Date(input.expiresAt) : null;
  const ageDays = published && Number.isFinite(published.getTime())
    ? Math.max(0, (now.getTime() - published.getTime()) / 86_400_000)
    : null;
  const expired = Boolean(expires && Number.isFinite(expires.getTime()) && expires <= now);
  const freshness = expired || ageDays === null ? 0 : Math.max(0, Math.round(15 * (1 - ageDays / freshnessDays)));
  const origin = input?.origin === 'AI' ? 0 : 5;
  const reliabilityScores = { OFFICIAL: 10, ACADEMY: 8, API: 5, FILE: 3, MANUAL: 2, GENERATED: 0 };
  const sourceReliability = reliabilityScores[input?.sourceKind ?? ''] ?? 0;
  const completeness = Math.max(0, Math.min(10, Math.floor(Number(input?.completeness ?? 0))));
  const consistency = input?.evidenceStatus === 'CONFLICTED' ? 0 : Math.max(0, Math.min(10, Math.floor(Number(input?.consistency ?? 0))));
  const score = input?.evidenceStatus === 'CONFLICTED'
    ? 0
    : evidence + provenance + freshness + origin + sourceReliability + completeness + consistency;
  return Object.freeze({
    score,
    factors: Object.freeze({ evidence, provenance, freshness, origin, sourceReliability, completeness, consistency }),
    evaluatedAt: now.toISOString(),
    ageDays,
    policyVersion: DC_CONFIDENCE_POLICY_VERSION,
    expired,
    explanation: 'Heuristic, not a probability or verification: evidence 0-35; provenance 0-15; dated freshness 0-15; non-AI origin 0-5; declared source class 0-10; metadata completeness 0-10; independently assessed consistency 0-10.',
  });
}

export function versionConfidence(version, source = {}, now = new Date()) {
  const provenanceList = Array.isArray(version?.provenance)
    ? version.provenance
    : typeof version?.provenance === 'string'
      ? JSON.parse(version.provenance)
      : [];
  const provenanceCount = Array.isArray(provenanceList) ? provenanceList.length : 0;
  const sourcePublishedAt = version?.sourcePublishedAt ?? version?.source_published_at ?? null;
  const expiresAt = version?.expiresAt ?? version?.expires_at ?? null;
  const effectiveFrom = version?.effectiveFrom ?? version?.effective_from ?? null;
  const effectiveTo = version?.effectiveTo ?? version?.effective_to ?? null;
  return deterministicConfidence({
    evidenceStatus: version?.evidenceStatus ?? version?.evidence_status,
    origin: version?.origin,
    provenanceCount,
    sourcePublishedAt,
    freshnessDays: source?.freshnessDays ?? 365,
    expiresAt,
    sourceKind: source?.kind ?? source?.sourceKind ?? 'OFFICIAL',
    now,
    completeness: 4 + (provenanceCount ? 2 : 0) + (sourcePublishedAt ? 2 : 0) + (effectiveFrom || effectiveTo ? 2 : 0),
    consistency: 0,
  });
}

export function assertEvidence(input, actor) {
  const provenance = Array.isArray(input?.provenance) ? input.provenance : [];
  if (input?.evidenceStatus === 'VERIFIED' && (
    actor?.kind === 'AI' || input?.origin === 'AI' ||
    !['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER'].includes(actor?.role) ||
    !provenance.length
  )) {
    throw new DomainError('VERIFICATION_REQUIRES_HUMAN_ADMIN_AND_EVIDENCE', 403);
  }
  if (input?.evidenceStatus === 'DERIVED' && !provenance.length) {
    throw new DomainError('DERIVATION_PROVENANCE_REQUIRED', 400);
  }
}

export function ensureKnowledgeQualitySchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS central_knowledge_quality_assessments(
      id TEXT PRIMARY KEY,
      version_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('MEASURED','INSUFFICIENT_DATA')),
      score INTEGER,
      method TEXT NOT NULL,
      method_version TEXT NOT NULL,
      measured_at TEXT NOT NULL,
      explanation TEXT NOT NULL,
      metrics TEXT NOT NULL,
      assessed_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(version_id) REFERENCES central_knowledge_versions(id)
    );
    CREATE INDEX IF NOT EXISTS idx_knowledge_quality_version
      ON central_knowledge_quality_assessments(version_id, measured_at DESC, created_at DESC);
  `);
}

export function recordKnowledgeQualityAssessment(db, input, actor) {
  requireReviewerOrOwner(actor);
  const versionId = txt(input?.versionId, 'versionId');
  const status = input?.status;
  if (!['MEASURED', 'INSUFFICIENT_DATA'].includes(status)) {
    throw new DomainError('Invalid quality assessment status');
  }
  let score = null;
  if (status === 'MEASURED') {
    if (!Number.isInteger(input?.score) || input.score < 0 || input.score > 100) {
      throw new DomainError('Measured quality score must be an integer between 0 and 100');
    }
    score = input.score;
  }
  const method = txt(input?.method, 'method', 120);
  const methodVersion = txt(input?.methodVersion, 'methodVersion', 60);
  const explanation = txt(input?.explanation, 'explanation', 1000);
  const measuredAt = new Date(input?.measuredAt ?? Date.now());
  if (!Number.isFinite(measuredAt.getTime())) throw new DomainError('Invalid measuredAt date');
  if (measuredAt.getTime() > Date.now() + 1000) throw new DomainError('FUTURE_MEASUREMENT_DATE', 400);
  const metrics = input?.metrics && typeof input.metrics === 'object' && !Array.isArray(input.metrics) ? input.metrics : {};

  return tx(db, () => {
    const version = q(db, 'SELECT id, source_id, author_id FROM central_knowledge_versions WHERE id=?', versionId);
    if (!version) throw new DomainError('VERSION_NOT_FOUND', 404);
    const id = randomUUID();
    const createdAt = iso();
    exec(
      db,
      `INSERT INTO central_knowledge_quality_assessments
       (id,version_id,status,score,method,method_version,measured_at,explanation,metrics,assessed_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      id, versionId, status, score, method, methodVersion, measuredAt.toISOString(), explanation, JSON.stringify(metrics), actor.id, createdAt,
    );
    exec(
      db,
      'INSERT INTO central_knowledge_audit VALUES(?,?,?,?,?,?)',
      randomUUID(), actor.id, 'quality.recorded', id,
      JSON.stringify({ versionId, sourceId: version.source_id, status, score, method, methodVersion }), createdAt,
    );
    return { id, versionId, status, score, method, methodVersion, measuredAt: measuredAt.toISOString(), assessedBy: actor.id };
  });
}

export function latestKnowledgeQuality(db, versionId) {
  const row = q(
    db,
    `SELECT * FROM central_knowledge_quality_assessments
     WHERE version_id=? ORDER BY measured_at DESC, created_at DESC, id DESC LIMIT 1`,
    txt(versionId, 'versionId'),
  );
  if (!row) return null;
  return {
    id: row.id,
    versionId: row.version_id,
    status: row.status,
    score: row.score,
    method: row.method,
    methodVersion: row.method_version,
    measuredAt: row.measured_at,
    explanation: row.explanation,
    metrics: JSON.parse(row.metrics),
    assessedBy: row.assessed_by,
    createdAt: row.created_at,
  };
}
