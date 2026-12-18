/**
 * JENAN INTELLIGENCE WORLD — Map data update proposals (robot -> owner review -> map world).
 *
 * Map robots never write into the Map World database directly. When a mission harvested REAL open data
 * (OpenStreetMap, ODbL), the result becomes a PENDING_REVIEW proposal carrying the counts, location, sector,
 * suitability score, attribution and source timestamp. The owner approves or rejects it; approved proposals are the only
 * records the Map World may import. Modeled/default-input missions never create proposals.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';

export function ensureMapProposalSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS map_data_proposals (
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL,
      robot_id TEXT NOT NULL,
      robot_name TEXT NOT NULL,
      city TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      radius_meters INTEGER NOT NULL,
      sector TEXT NOT NULL,
      counts_json TEXT NOT NULL,
      suitability_score REAL,
      source TEXT NOT NULL,
      attribution TEXT NOT NULL,
      source_fetched_at TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PENDING_REVIEW','APPROVED','REJECTED')),
      reviewer_id TEXT,
      review_notes TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_map_proposals_status ON map_data_proposals(status, created_at DESC);
  `);
}

function extractScore(suitabilityOutput) {
  if (!suitabilityOutput || typeof suitabilityOutput !== 'object') return null;
  const raw = suitabilityOutput.catchmentSuitabilityScore ?? suitabilityOutput.suitabilityScore ?? suitabilityOutput.score;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

const formatRow = (r) => Object.freeze({
  id: r.id,
  missionId: r.mission_id,
  robotId: r.robot_id,
  robotName: r.robot_name,
  city: r.city,
  lat: r.lat,
  lng: r.lng,
  radiusMeters: r.radius_meters,
  sector: r.sector,
  counts: JSON.parse(r.counts_json),
  suitabilityScore: r.suitability_score,
  source: r.source,
  attribution: r.attribution,
  sourceFetchedAt: r.source_fetched_at,
  status: r.status,
  reviewerId: r.reviewer_id,
  reviewNotes: r.review_notes,
  reviewedAt: r.reviewed_at,
  createdAt: r.created_at,
});

/** Creates a proposal only for missions backed by live open data. Returns null otherwise. Never throws. */
export function createMapProposalFromMission(db, mission) {
  try {
    const out = mission?.executionOutput;
    if (mission?.status !== 'COMPLETED' || out?.dataProvenance !== 'OPENSTREETMAP_ODBL_LIVE' || !out?.location || !out?.openData?.counts) {
      return null;
    }
    ensureMapProposalSchema(db);
    const id = randomUUID();
    const ts = new Date().toISOString();
    db.prepare(
      `INSERT INTO map_data_proposals (
        id, mission_id, robot_id, robot_name, city, lat, lng, radius_meters, sector, counts_json, suitability_score,
        source, attribution, source_fetched_at, status, created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PENDING_REVIEW',?)`,
    ).run(
      id,
      mission.missionId,
      mission.robot.id,
      String(mission.robot.name).slice(0, 120),
      out.location.city ?? null,
      out.location.lat,
      out.location.lng,
      out.location.radiusMeters,
      out.location.sector,
      JSON.stringify(out.openData.counts),
      extractScore(out.suitabilityOutput),
      out.openData.source,
      out.openData.attribution,
      out.openData.fetchedAt,
      ts,
    );
    return formatRow(db.prepare('SELECT * FROM map_data_proposals WHERE id=?').get(id));
  } catch {
    return null;
  }
}

export function listMapProposals(db, { status = null, limit = 10 } = {}) {
  ensureMapProposalSchema(db);
  const max = Math.max(1, Math.min(50, Number(limit) || 10));
  const rows = status && ['PENDING_REVIEW', 'APPROVED', 'REJECTED'].includes(status)
    ? db.prepare('SELECT * FROM map_data_proposals WHERE status=? ORDER BY created_at DESC LIMIT ?').all(status, max)
    : db.prepare('SELECT * FROM map_data_proposals ORDER BY created_at DESC LIMIT ?').all(max);
  const count = (s) => Number(db.prepare('SELECT COUNT(*) AS n FROM map_data_proposals WHERE status=?').get(s).n);
  return Object.freeze({
    pending: count('PENDING_REVIEW'),
    approved: count('APPROVED'),
    rejected: count('REJECTED'),
    items: rows.map(formatRow),
  });
}

export function reviewMapProposal(db, { proposalId, decision, notes = null }, actor) {
  ensureMapProposalSchema(db);
  if (!actor || actor.role !== 'SUPER_ADMIN') throw new DomainError('SUPER_ADMIN owner review required', 403);
  if (!['APPROVED', 'REJECTED'].includes(decision)) throw new DomainError("decision must be 'APPROVED' or 'REJECTED'", 400);
  const row = db.prepare('SELECT * FROM map_data_proposals WHERE id=?').get(String(proposalId ?? '').slice(0, 80));
  if (!row) throw new DomainError('Map proposal not found', 404);
  if (row.status !== 'PENDING_REVIEW') throw new DomainError('Map proposal already reviewed', 409);
  const ts = new Date().toISOString();
  db.prepare('UPDATE map_data_proposals SET status=?, reviewer_id=?, review_notes=?, reviewed_at=? WHERE id=?')
    .run(decision, actor.id, notes ? String(notes).slice(0, 500) : null, ts, row.id);
  return formatRow(db.prepare('SELECT * FROM map_data_proposals WHERE id=?').get(row.id));
}
