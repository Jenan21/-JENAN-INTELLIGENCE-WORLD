/**
 * Digital Workforce Demand, Gap Analysis, and Coverage Planning for Intelligence World Factory.
 * Ported from jenanbiz1-git/{lib/admin/robot-intelligence.ts, lib/admin/robot-coverage.ts, services/academy/workforce-service.ts}.
 *
 * Planning & analytics only: compares workforce demand against independently certified
 * unexpired academy profiles. Never creates executable robots or invokes external models.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';

export const COVERAGE_ROLES = Object.freeze([
  Object.freeze({ key: 'OPERATIONS', ar: 'تشغيل', en: 'Operations' }),
  Object.freeze({ key: 'MAINTENANCE', ar: 'صيانة', en: 'Maintenance' }),
  Object.freeze({ key: 'DEVELOPMENT', ar: 'تطوير', en: 'Development' }),
  Object.freeze({ key: 'INNOVATION', ar: 'ابتكار', en: 'Innovation' }),
]);

const q = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const exec = (db, sql, ...args) => db.prepare(sql).run(...args);
const iso = () => new Date().toISOString();
const tx = (db, fn) => {
  db.exec('BEGIN IMMEDIATE');
  try { const res = fn(); db.exec('COMMIT'); return res; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
};

function owner(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Owner authorization required', 403);
  }
}

function txt(value, name, max = 180) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new DomainError(`Invalid ${name}`);
  }
  return value.trim();
}

export function ensureWorkforceDemandSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS workforce_demands(
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      specialization TEXT NOT NULL,
      coverage_role TEXT NOT NULL CHECK(coverage_role IN ('OPERATIONS','MAINTENANCE','DEVELOPMENT','INNOVATION')),
      required_count INTEGER NOT NULL CHECK(required_count >= 1 AND required_count <= 500),
      priority TEXT NOT NULL CHECK(priority IN ('LOW','NORMAL','HIGH','CRITICAL')),
      rationale TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_workforce_demands_world ON workforce_demands(world, specialization);
  `);
}

export function createWorkforceDemand(db, input, actor) {
  owner(actor);
  const world = txt(input?.world, 'world', 70);
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid world');
  const specialization = txt(input?.specialization, 'specialization', 140);
  const coverageRole = input?.coverageRole ?? 'OPERATIONS';
  if (!COVERAGE_ROLES.some((r) => r.key === coverageRole)) throw new DomainError('Invalid coverageRole');
  const requiredCount = input?.requiredCount;
  if (!Number.isInteger(requiredCount) || requiredCount < 1 || requiredCount > 500) {
    throw new DomainError('requiredCount must be an integer between 1 and 500');
  }
  const priority = input?.priority ?? 'NORMAL';
  if (!['LOW', 'NORMAL', 'HIGH', 'CRITICAL'].includes(priority)) throw new DomainError('Invalid priority');
  const rationale = txt(input?.rationale, 'rationale', 500);

  return tx(db, () => {
    const id = randomUUID();
    const createdAt = iso();
    exec(
      db,
      `INSERT INTO workforce_demands(id,world,specialization,coverage_role,required_count,priority,rationale,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?)`,
      id, world, specialization, coverageRole, requiredCount, priority, rationale, actor.id, createdAt,
    );
    return { id, world, specialization, coverageRole, requiredCount, priority, createdAt, robotsActivated: 0 };
  });
}

export function computeWorkforceGap(db, demandId, now = new Date()) {
  const demand = q(db, 'SELECT * FROM workforce_demands WHERE id=?', txt(demandId, 'demandId'));
  if (!demand) throw new DomainError('Workforce demand not found', 404);
  const certifiedCount = q(
    db,
    `SELECT COUNT(DISTINCT p.id) AS n
     FROM academy_profiles p
     JOIN academy_certifications c ON c.profile_id = p.id
     WHERE p.world=? AND p.specialization=? AND p.status='CERTIFIED' AND c.status='CERTIFIED' AND c.expires_at>?`,
    demand.world, demand.specialization, now.toISOString(),
  ).n;
  const deficit = Math.max(0, demand.required_count - certifiedCount);
  const coveragePercent = Math.min(100, Math.round((certifiedCount / demand.required_count) * 100));
  return Object.freeze({
    demandId: demand.id,
    world: demand.world,
    specialization: demand.specialization,
    coverageRole: demand.coverage_role,
    requiredCount: demand.required_count,
    certifiedAvailable: certifiedCount,
    deficit,
    coveragePercent,
    status: deficit === 0 ? 'COVERED_BY_CERTIFIED_POOL' : 'TRAINING_OR_PRODUCTION_NEEDED',
    executableRobotsActivated: 0,
  });
}

export function listWorkforceGaps(db, world = null, now = new Date()) {
  const demands = world
    ? all(db, 'SELECT id FROM workforce_demands WHERE world=? ORDER BY created_at DESC LIMIT 200', txt(world, 'world', 70))
    : all(db, 'SELECT id FROM workforce_demands ORDER BY created_at DESC LIMIT 200');
  return demands.map((row) => computeWorkforceGap(db, row.id, now));
}

export function buildRobotMissionDistribution(robots, missions) {
  const list = Array.isArray(robots) ? robots : [];
  const specs = Array.isArray(missions) ? missions : [];
  const activeRobots = list
    .filter((robot) => robot && robot.status !== 'HIDDEN')
    .sort((a, b) => (b.intelligence ?? 0) - (a.intelligence ?? 0));

  const missionAssignments = specs.map((mission) => {
    const qualified = activeRobots
      .filter((robot) => (robot.intelligence ?? 0) >= (mission.requiredScore ?? 0))
      .slice(0, 3);
    return {
      name: mission.name,
      requiredScore: mission.requiredScore,
      assignedRobots: qualified.map((robot) => robot.name),
      totalSkillGain: qualified.reduce((sum, robot) => sum + (robot.skill ?? 0), 0),
    };
  });

  const totalSkillGain = missionAssignments.reduce((sum, item) => sum + item.totalSkillGain, 0);
  const readyRobots = activeRobots.filter((robot) => (robot.intelligence ?? 0) >= 85).length;
  return { missions: missionAssignments, totalSkillGain, readyRobots };
}

export function summarizeRobotMetrics(robots, nowMs = Date.now()) {
  const list = Array.isArray(robots) ? robots : [];
  const visibleRobots = list
    .filter((r) => r && r.status === 'ACTIVE')
    .sort((a, b) => (b.intelligence ?? 0) - (a.intelligence ?? 0));
  const reviewRobots = list.filter((r) => r && r.status === 'REVIEW');
  const hiddenRobots = list.filter((r) => r && r.status === 'HIDDEN').length;
  const candidatePool = [...visibleRobots, ...reviewRobots];
  const averageIntelligence = candidatePool.length
    ? Math.round(candidatePool.reduce((sum, r) => sum + (r.intelligence ?? 0), 0) / candidatePool.length)
    : 0;
  const approvalRate = candidatePool.length
    ? Math.round((visibleRobots.length / candidatePool.length) * 100)
    : 0;
  const dayAgo = nowMs - 86_400_000;
  const dailyGeneration = list.filter((r) => {
    if (!r?.createdAt) return false;
    const t = r.createdAt instanceof Date ? r.createdAt.getTime() : Date.parse(r.createdAt);
    return Number.isFinite(t) && t >= dayAgo;
  }).length;
  return { totalRobots: list.length, visibleRobots, hiddenRobots, averageIntelligence, dailyGeneration, approvalRate };
}
