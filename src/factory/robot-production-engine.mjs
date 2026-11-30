/**
 * JENAN SECRET INTELLIGENCE WORLD — Robot Production, Fleet Coverage, Runtime Lease & Procurement Engine.
 *
 * Ported directly from verified Business World Cold Standby sources:
 *   - `lib/admin/robot-intelligence.ts` (candidate creation, mission distribution, dashboard metrics)
 *   - `lib/admin/robot-coverage.ts` (9 platform sections × 4 roles = 36 core platform coverage matrix)
 *   - `services/admin/robot-profile-service.ts` (optimistic-concurrency profile updates + audit)
 *   - `lib/admin/console/robot-transfer.ts` (governed batch import/export of candidate records)
 *   - `app/api/admin/robots/actions/route.ts` & `services/academy/workforce-service.ts`
 *     (durable Robot identity separated from AgentRuntimeAllocation leases; hide/archive/restore/allocate/release)
 *   - `lib/admin/business-solutions/robot-procurement-model.ts`
 *     (5-stage PURCHASE/RENTAL procurement pipeline mapped cleanly onto Factory production)
 *
 * Constitutional Invariants:
 *   - `ensureRobotProductionEngineSchema(db)` creates ONLY tables/indexes — ZERO automatic rows,
 *     ZERO activated robots, ZERO paid model calls.
 *   - Durable robot identities (`factory_robots`) are strictly decoupled from runtime leases
 *     (`factory_runtime_allocations`), and runtime allocation requires valid active Academy certification.
 *   - Zero customer PII allowed (`assertSovereignSanitizedPayload` enforced on writes).
 */
import { randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { assertDarkRobotReadyForActivation } from './dark-containment-constants.mjs';

const VALID_BLUEPRINTS = new Set(CATALOG.robots.map((r) => r.id));
const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_fp_${++spSeq}`;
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

function requireOwner(actor) {
  if (!actor || !['SUPER_ADMIN', 'FACTORY_DIRECTOR'].includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Factory production authorization required (SUPER_ADMIN or FACTORY_DIRECTOR)', 403);
  }
}

function cleanText(val, field, min = 1, max = 240) {
  if (typeof val !== 'string') throw new DomainError(`Invalid ${field}`, 400);
  const trimmed = val.trim().replace(/\s+/g, ' ');
  if (trimmed.length < min || trimmed.length > max) {
    throw new DomainError(`${field} must be between ${min} and ${max} characters`, 400);
  }
  return trimmed;
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'robot';
}

export const PLATFORM_ROBOT_SECTIONS = Object.freeze([
  Object.freeze({ key: 'projects', ar: 'المشاريع', en: 'Projects' }),
  Object.freeze({ key: 'academy', ar: 'الأكاديمية', en: 'Academy' }),
  Object.freeze({ key: 'market', ar: 'سوق جنان', en: 'Market' }),
  Object.freeze({ key: 'talent', ar: 'الوظائف والمواهب', en: 'Talent' }),
  Object.freeze({ key: 'marketing', ar: 'التسويق والنمو', en: 'Marketing' }),
  Object.freeze({ key: 'software', ar: 'البرمجيات', en: 'Software' }),
  Object.freeze({ key: 'programs', ar: 'برامج جنان', en: 'Programs' }),
  Object.freeze({ key: 'account', ar: 'حساب المستخدم', en: 'Account' }),
  Object.freeze({ key: 'admin', ar: 'لوحة الأدمن', en: 'Admin' }),
]);

export const ROBOT_COVERAGE_ROLES = Object.freeze([
  Object.freeze({ key: 'OPERATIONS', ar: 'تشغيل', en: 'Operations' }),
  Object.freeze({ key: 'MAINTENANCE', ar: 'صيانة', en: 'Maintenance' }),
  Object.freeze({ key: 'DEVELOPMENT', ar: 'تطوير', en: 'Development' }),
  Object.freeze({ key: 'INNOVATION', ar: 'ابتكار', en: 'Innovation' }),
]);

export const PROCUREMENT_PIPELINE_STEPS = Object.freeze([
  Object.freeze({ step: 1, key: 'PENDING_DISPATCH', titleAr: 'طلب شراء / إيجار', subtitleAr: 'تعبئة المواصفات والعدد والتخصص' }),
  Object.freeze({ step: 2, key: 'SALES_REVIEW', titleAr: 'مراجعة التوريد', subtitleAr: 'استلام الطلبية ومراجعة المواصفات' }),
  Object.freeze({ step: 3, key: 'IN_PRODUCTION', titleAr: 'التجهيز والتأهيل', subtitleAr: 'إعداد وتأهيل الروبوتات المطلوبة' }),
  Object.freeze({ step: 4, key: 'DELIVERED', titleAr: 'الاستلام في العالم المستفيد', subtitleAr: 'استلام الروبوتات بعد اكتمال التجهيز' }),
  Object.freeze({ step: 5, key: 'ASSIGNED_ACTIVE', titleAr: 'التوزيع وبدء العمل', subtitleAr: 'تعيين القسم والمهمة التشغيلية' }),
]);

export function ensureRobotProductionEngineSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS factory_robots (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      world TEXT NOT NULL DEFAULT 'business',
      team TEXT,
      blueprint_id TEXT,
      specialization TEXT,
      academy_profile_id TEXT,
      intelligence INTEGER NOT NULL DEFAULT 0 CHECK(intelligence BETWEEN 0 AND 100),
      skill INTEGER NOT NULL DEFAULT 0 CHECK(skill BETWEEN 0 AND 100),
      experience INTEGER NOT NULL DEFAULT 0 CHECK(experience >= 0),
      status TEXT NOT NULL CHECK(status IN ('PENDING','REVIEW','ACTIVE','HIDDEN','SUSPENDED','ARCHIVED')),
      is_visible INTEGER NOT NULL DEFAULT 0 CHECK(is_visible IN (0,1)),
      notes TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_factory_robots_world_status ON factory_robots(world, status);
    CREATE INDEX IF NOT EXISTS idx_factory_robots_team ON factory_robots(team);

    CREATE TABLE IF NOT EXISTS factory_robot_tasks (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL REFERENCES factory_robots(id),
      mission_id TEXT,
      title TEXT NOT NULL,
      description TEXT,
      priority TEXT NOT NULL CHECK(priority IN ('LOW','MEDIUM','NORMAL','HIGH','CRITICAL')),
      status TEXT NOT NULL CHECK(status IN ('DRAFT','ACTIVE','IN_PROGRESS','PENDING_APPROVAL','COMPLETED','FAILED','CANCELLED')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_factory_robot_tasks_robot_status ON factory_robot_tasks(robot_id, status);

    CREATE TABLE IF NOT EXISTS factory_runtime_allocations (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL REFERENCES factory_robots(id),
      mission_id TEXT,
      robot_task_id TEXT,
      runtime_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK(status IN ('ALLOCATED','RELEASED')),
      allocated_by TEXT NOT NULL,
      allocated_at TEXT NOT NULL,
      released_by TEXT,
      released_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_factory_runtime_robot_status ON factory_runtime_allocations(robot_id, status);

    CREATE TABLE IF NOT EXISTS factory_candidate_batches (
      id TEXT PRIMARY KEY,
      demand_id TEXT,
      name TEXT NOT NULL,
      world TEXT NOT NULL,
      specialization TEXT NOT NULL,
      requested_count INTEGER NOT NULL CHECK(requested_count >= 0),
      priority INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL CHECK(status IN ('QUEUED','IN_PROGRESS','COMPLETED','CANCELLED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS factory_candidate_batch_members (
      batch_id TEXT NOT NULL REFERENCES factory_candidate_batches(id),
      robot_id TEXT NOT NULL REFERENCES factory_robots(id),
      academy_profile_id TEXT,
      PRIMARY KEY(batch_id, robot_id)
    );

    CREATE TABLE IF NOT EXISTS factory_procurement_orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      world TEXT NOT NULL,
      contract_type TEXT NOT NULL CHECK(contract_type IN ('PURCHASE','RENTAL')),
      title TEXT NOT NULL,
      specialization TEXT NOT NULL,
      specifications TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100),
      rental_duration_days INTEGER,
      priority TEXT NOT NULL CHECK(priority IN ('LOW','NORMAL','HIGH')),
      target_department TEXT NOT NULL,
      target_mission TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('PENDING_DISPATCH','SALES_REVIEW','IN_PRODUCTION','DELIVERED','ASSIGNED_ACTIVE')),
      received_quantity INTEGER,
      receipt_notes TEXT,
      received_at TEXT,
      received_by TEXT,
      assigned_department TEXT,
      assigned_mission TEXT,
      assigned_at TEXT,
      assigned_by TEXT,
      requested_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_factory_procurement_world_stage ON factory_procurement_orders(world, stage);

    CREATE TABLE IF NOT EXISTS factory_production_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_factory_prod_audit_entity ON factory_production_audit(entity_type, entity_id);
  `);
}

function writeProdAudit(db, actorId, action, entityType, entityId, metadata = {}) {
  run(
    db,
    `INSERT INTO factory_production_audit (id, actor_id, action, entity_type, entity_id, metadata_json, at)
     VALUES (?,?,?,?,?,?,?)`,
    randomUUID(),
    actorId,
    action,
    entityType,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

/** Pure candidate blueprint builder ported from `lib/admin/robot-intelligence.ts`. */
export function buildRobotCandidateSpec({ name, team = 'General Operations', mission = 'Academy evaluation mission' }) {
  const normalizedName = cleanText(name, 'name', 2, 80);
  const normalizedTeam = cleanText(team, 'team', 2, 80);
  const normalizedMission = cleanText(mission, 'mission', 4, 160);
  return Object.freeze({
    name: normalizedName,
    team: normalizedTeam,
    slugBase: slugify(normalizedName),
    intelligence: 0,
    skill: 0,
    experience: 0,
    status: 'REVIEW',
    isVisible: false,
    notes: `Mission: ${normalizedMission}`,
    taskTitle: normalizedMission,
  });
}

/** Creates a durable non-executing robot candidate identity + initial DRAFT evaluation task. */
export function createRobotCandidate(db, input, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.createRobotCandidate' });

  const spec = buildRobotCandidateSpec({
    name: input?.name,
    team: input?.team,
    mission: input?.mission,
  });
  const world = typeof input?.world === 'string' && /^[a-z][a-z0-9_-]{1,69}$/.test(input.world.trim())
    ? input.world.trim()
    : 'business';
  const blueprintId = input?.blueprintId ? String(input.blueprintId).trim() : null;
  if (blueprintId && !VALID_BLUEPRINTS.has(blueprintId)) {
    throw new DomainError(`Unknown catalog blueprint '${blueprintId}'`, 404);
  }
  const specialization = input?.specialization ? cleanText(input.specialization, 'specialization', 2, 140) : null;

  return transact(db, () => {
    const id = randomUUID();
    const slug = `${spec.slugBase}-${id.slice(0, 8)}`;
    const ts = nowIso();
    run(
      db,
      `INSERT INTO factory_robots
       (id, slug, name, world, team, blueprint_id, specialization, academy_profile_id, intelligence, skill, experience, status, is_visible, notes, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,0,0,0,'REVIEW',0,?,?,?,?)`,
      id,
      slug,
      spec.name,
      world,
      spec.team,
      blueprintId,
      specialization,
      input?.academyProfileId || null,
      spec.notes,
      actor.id,
      ts,
      ts,
    );
    const taskId = randomUUID();
    run(
      db,
      `INSERT INTO factory_robot_tasks (id, robot_id, title, description, priority, status, created_at, updated_at)
       VALUES (?,?,?,?,?,'DRAFT',?,?)`,
      taskId,
      id,
      spec.taskTitle,
      'Initial academy evaluation mission.',
      'HIGH',
      ts,
      ts,
    );
    writeProdAudit(db, actor.id, 'ROBOT_CANDIDATE_CREATED', 'Robot', id, { lifecycle: 'CANDIDATE', world, blueprintId });
    return Object.freeze({
      robot: formatRobotRow(get(db, 'SELECT * FROM factory_robots WHERE id=?', id)),
      initialTaskId: taskId,
      lifecycle: 'CANDIDATE',
      executable: false,
    });
  });
}

/** Ported from `lib/admin/console/robot-transfer.ts` — validates and imports 1..100 candidate records. */
export function importRobotCandidates(db, input, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.importRobotCandidates' });

  if (input?.version !== 1 || !Array.isArray(input?.robots) || input.robots.length < 1 || input.robots.length > 100) {
    throw new DomainError('Import requires version: 1 and 1..100 robot candidate entries', 400);
  }
  const created = [];
  for (const item of input.robots) {
    created.push(createRobotCandidate(db, { ...item, world: input.world || item.world || 'business' }, actor));
  }
  return Object.freeze({ importedCount: created.length, items: created });
}

export function exportRobotTransferRecord(db, robotId) {
  ensureRobotProductionEngineSchema(db);
  const robot = get(db, 'SELECT * FROM factory_robots WHERE id=?', robotId);
  if (!robot) throw new DomainError('Robot not found', 404);
  return Object.freeze({
    version: 1,
    robot: Object.freeze({
      name: robot.name,
      team: robot.team || 'مجموعة مستوردة',
      mission: 'تقييم مرشح مستورد في الأكاديمية',
      world: robot.world,
      blueprintId: robot.blueprint_id,
      specialization: robot.specialization,
    }),
  });
}

/** Ported from `services/admin/robot-profile-service.ts` — optimistic concurrency profile update. */
export function updateRobotProfile(db, robotId, input, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.updateRobotProfile' });

  const name = cleanText(input?.name, 'name', 2, 80);
  const team = input?.team == null ? null : cleanText(input.team, 'team', 1, 80);
  const notes = input?.notes == null ? null : cleanText(input.notes, 'notes', 1, 2000);
  const expectedUpdatedAt = cleanText(input?.expectedUpdatedAt, 'expectedUpdatedAt', 10, 64);

  return transact(db, () => {
    const nextUpdatedAt = nowIso();
    const res = run(
      db,
      `UPDATE factory_robots SET name=?, team=?, notes=?, updated_at=? WHERE id=? AND updated_at=?`,
      name,
      team,
      notes,
      nextUpdatedAt,
      robotId,
      expectedUpdatedAt,
    );
    if (res.changes === 0) {
      const exists = get(db, 'SELECT id FROM factory_robots WHERE id=?', robotId);
      return Object.freeze({ kind: exists ? 'conflict' : 'not-found' });
    }
    writeProdAudit(db, actor.id, 'ROBOT_PROFILE_UPDATED', 'Robot', robotId, { fields: ['name', 'team', 'notes'] });
    return Object.freeze({ kind: 'updated', updatedAt: nextUpdatedAt });
  });
}

/** Links a durable robot identity to its certified Academy profile & marks ACTIVE (still requires Owner Launch Lock for live AI). */
export function linkAndActivateCertifiedRobot(db, { robotId, academyProfileId, intelligence = 85, skill = 85 }, actor, { env = process.env } = {}) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);

  return transact(db, () => {
    const robot = get(db, 'SELECT * FROM factory_robots WHERE id=?', robotId);
    if (!robot) throw new DomainError('Robot not found', 404);
    const cert = get(
      db,
      `SELECT c.id, c.expires_at, p.status FROM academy_certifications c
       JOIN academy_profiles p ON p.id=c.profile_id
       WHERE c.profile_id=? AND c.status='CERTIFIED' AND c.expires_at>?`,
      academyProfileId,
      nowIso(),
    );
    if (!cert || cert.status !== 'CERTIFIED') {
      throw new DomainError('Valid non-expired Academy certification is mandatory before robot activation', 403);
    }
    assertDarkRobotReadyForActivation(db, robotId, { env });
    const ts = nowIso();
    run(
      db,
      `UPDATE factory_robots SET academy_profile_id=?, status='ACTIVE', is_visible=1, intelligence=?, skill=?, updated_at=? WHERE id=?`,
      academyProfileId,
      Math.max(0, Math.min(100, Number(intelligence) || 0)),
      Math.max(0, Math.min(100, Number(skill) || 0)),
      ts,
      robotId,
    );
    writeProdAudit(db, actor.id, 'ROBOT_CERTIFIED_ACTIVATED', 'Robot', robotId, { academyProfileId, certificateId: cert.id });
    return formatRobotRow(get(db, 'SELECT * FROM factory_robots WHERE id=?', robotId));
  });
}

/**
 * Ported from `app/api/admin/robots/actions/route.ts` & `services/academy/workforce-service.ts`.
 * Strictly separates durable Robot identity from transient runtime lease (`factory_runtime_allocations`).
 */
export function allocateAgentRuntime(db, { robotId, missionId = null, robotTaskId = null, runtimeKey = null }, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);

  return transact(db, () => {
    const robot = get(db, 'SELECT * FROM factory_robots WHERE id=?', robotId);
    if (!robot) throw new DomainError('Robot not found', 404);
    if (robot.status !== 'ACTIVE') {
      throw new DomainError('Only an ACTIVE certified robot is eligible for runtime allocation', 409);
    }
    if (!robot.academy_profile_id) {
      throw new DomainError('Robot has no linked Academy profile; runtime allocation denied', 403);
    }
    const validCert = get(
      db,
      `SELECT id FROM academy_certifications WHERE profile_id=? AND status='CERTIFIED' AND expires_at>?`,
      robot.academy_profile_id,
      nowIso(),
    );
    if (!validCert) {
      throw new DomainError('Agent identity certification expired or missing; recertification required before runtime allocation', 403);
    }
    const id = randomUUID();
    const key = runtimeKey || `rt-${randomUUID()}`;
    const ts = nowIso();
    run(
      db,
      `INSERT INTO factory_runtime_allocations (id, robot_id, mission_id, robot_task_id, runtime_key, status, allocated_by, allocated_at)
       VALUES (?,?,?,?,?,'ALLOCATED',?,?)`,
      id,
      robotId,
      missionId,
      robotTaskId,
      key,
      actor.id,
      ts,
    );
    writeProdAudit(db, actor.id, 'AGENT_RUNTIME_ALLOCATED', 'AgentRuntimeAllocation', id, { robotId, missionId });
    return Object.freeze({
      id,
      robotId,
      runtimeKey: key,
      status: 'ALLOCATED',
      allocatedAt: ts,
      engineStarted: false,
      note: 'Runtime allocation lease recorded; does not start an external AI engine automatically',
    });
  });
}

export function releaseAgentRuntime(db, { robotId, allocationId }, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);

  return transact(db, () => {
    const alloc = get(
      db,
      `SELECT * FROM factory_runtime_allocations WHERE id=? AND robot_id=? AND status='ALLOCATED'`,
      allocationId,
      robotId,
    );
    if (!alloc) throw new DomainError('Active runtime allocation not found', 404);
    const activeTasks = get(
      db,
      `SELECT COUNT(*) AS n FROM factory_robot_tasks WHERE robot_id=? AND status IN ('ACTIVE','IN_PROGRESS','PENDING_APPROVAL')`,
      robotId,
    ).n;
    if (activeTasks > 0) {
      throw new DomainError('Active tasks must finish before releasing runtime allocation', 409);
    }
    const ts = nowIso();
    run(
      db,
      `UPDATE factory_runtime_allocations SET status='RELEASED', released_by=?, released_at=? WHERE id=?`,
      actor.id,
      ts,
      allocationId,
    );
    writeProdAudit(db, actor.id, 'AGENT_RUNTIME_RELEASED', 'AgentRuntimeAllocation', allocationId, { robotId });
    return Object.freeze({ id: allocationId, robotId, status: 'RELEASED', releasedAt: ts });
  });
}

/** Ported bulk lifecycle actions (`hide`, `archive`, `restore`) with strict active-task/allocation guards. */
export function applyRobotLifecycleAction(db, { action, ids }, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);
  if (!['hide', 'archive', 'restore'].includes(action)) {
    throw new DomainError("action must be 'hide', 'archive', or 'restore'", 400);
  }
  const uniqueIds = [...new Set(Array.isArray(ids) ? ids : [])];
  if (uniqueIds.length < 1 || uniqueIds.length > 100) {
    throw new DomainError('Provide 1..100 robot IDs', 400);
  }

  return transact(db, () => {
    const rows = uniqueIds.map((id) => get(db, 'SELECT * FROM factory_robots WHERE id=?', id));
    if (rows.some((r) => !r)) throw new DomainError('Selected robot not found', 404);

    if (action === 'archive') {
      for (const row of rows) {
        const running = get(
          db,
          `SELECT COUNT(*) AS n FROM factory_robot_tasks WHERE robot_id=? AND status IN ('ACTIVE','IN_PROGRESS','PENDING_APPROVAL')`,
          row.id,
        ).n;
        const allocated = get(
          db,
          `SELECT COUNT(*) AS n FROM factory_runtime_allocations WHERE robot_id=? AND status='ALLOCATED'`,
          row.id,
        ).n;
        if (running > 0 || allocated > 0) {
          throw new DomainError('Release active tasks and runtime allocations before archiving', 409);
        }
      }
    }
    if (action === 'restore' && rows.some((r) => r.status !== 'ARCHIVED')) {
      throw new DomainError('Only archived robots can return to review', 409);
    }

    const ts = nowIso();
    for (const row of rows) {
      const nextStatus = action === 'archive' ? 'ARCHIVED' : action === 'restore' ? 'REVIEW' : row.status;
      run(
        db,
        `UPDATE factory_robots SET is_visible=0, status=?, updated_at=? WHERE id=?`,
        nextStatus,
        ts,
        row.id,
      );
      writeProdAudit(db, actor.id, `ROBOT_${action.toUpperCase()}`, 'Robot', row.id, { previousStatus: row.status, nextStatus });
    }
    return Object.freeze({ ok: true, action, count: uniqueIds.length });
  });
}

/**
 * Ported from `lib/admin/robot-coverage.ts` — evaluates & plans the 9-section × 4-role (36 slots) platform coverage matrix.
 * Staged candidates enter REVIEW status (never auto-activated without Academy certification).
 */
export function stagePlatformRobotCoverage(db, { world = 'business' } = {}, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);

  return transact(db, () => {
    const created = [];
    const existing = [];
    const ts = nowIso();
    for (const section of PLATFORM_ROBOT_SECTIONS) {
      for (const role of ROBOT_COVERAGE_ROLES) {
        const team = `platform:${section.key}:${role.key}`;
        const found = get(db, 'SELECT id FROM factory_robots WHERE team=? AND world=?', team, world);
        if (found) {
          existing.push(found.id);
          continue;
        }
        const id = randomUUID();
        const name = `Jenan Pro ${section.en} ${role.en} Robot`;
        run(
          db,
          `INSERT INTO factory_robots
           (id, slug, name, world, team, specialization, intelligence, skill, experience, status, is_visible, notes, created_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,0,0,0,'REVIEW',0,?,?,?,?)`,
          id,
          `${slugify(name)}-${id.slice(0, 8)}`,
          name,
          world,
          team,
          `${section.key}-${role.key.toLowerCase()}`,
          JSON.stringify({ role: role.key, section: section.key, type: 'platform-coverage', requiresCertification: true }),
          actor.id,
          ts,
          ts,
        );
        run(
          db,
          `INSERT INTO factory_robot_tasks (id, robot_id, title, description, priority, status, created_at, updated_at)
           VALUES (?,?,?,?,?,'DRAFT',?,?)`,
          randomUUID(),
          id,
          `${section.en} ${role.en} coverage`,
          `${role.key} coverage for ${section.en}: monitor, improve, report, and escalate recommendations.`,
          role.key === 'MAINTENANCE' ? 'HIGH' : 'MEDIUM',
          ts,
          ts,
        );
        writeProdAudit(db, actor.id, 'robot.coverage.staged', 'Robot', id, { world, section: section.key, role: role.key });
        created.push(id);
      }
    }
    return Object.freeze({
      world,
      createdCount: created.length,
      existingCount: existing.length,
      requiredTotal: PLATFORM_ROBOT_SECTIONS.length * ROBOT_COVERAGE_ROLES.length,
      autoActivated: 0,
    });
  });
}

export function getPlatformRobotCoverage(db, { world = 'business' } = {}) {
  ensureRobotProductionEngineSchema(db);
  const robots = all(db, `SELECT * FROM factory_robots WHERE world=? AND team LIKE 'platform:%' ORDER BY team ASC`, world);
  const byTeam = new Map(robots.map((r) => [r.team, r]));
  const coverage = PLATFORM_ROBOT_SECTIONS.map((section) => {
    const roles = ROBOT_COVERAGE_ROLES.map((role) => {
      const r = byTeam.get(`platform:${section.key}:${role.key}`) || null;
      return Object.freeze({
        role: role.key,
        roleLabelAr: role.ar,
        robot: r ? Object.freeze({ id: r.id, name: r.name, status: r.status, certified: r.status === 'ACTIVE' }) : null,
      });
    });
    return Object.freeze({
      section: section.key,
      sectionLabelAr: section.ar,
      stagedComplete: roles.every((item) => Boolean(item.robot)),
      certifiedComplete: roles.every((item) => Boolean(item.robot?.certified)),
      roles,
    });
  });

  return Object.freeze({
    world,
    requiredSections: PLATFORM_ROBOT_SECTIONS.length,
    rolesPerSection: ROBOT_COVERAGE_ROLES.length,
    requiredTotalSlots: PLATFORM_ROBOT_SECTIONS.length * ROBOT_COVERAGE_ROLES.length,
    stagedSectionsComplete: coverage.filter((c) => c.stagedComplete).length,
    certifiedSectionsComplete: coverage.filter((c) => c.certifiedComplete).length,
    totalStagedRobots: robots.length,
    coverage,
  });
}

/**
 * Ported from `services/academy/workforce-service.ts` (`generateCandidatesForDemand`):
 * Computes current certified workforce gap for a demand and spawns candidate identities into a tracked batch.
 */
export function generateCandidatesForWorkforceDemand(db, { demandId, title, world = 'business', specialization, requiredCount, priority = 1 }, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);
  if (!Number.isInteger(requiredCount) || requiredCount < 1 || requiredCount > 100) {
    throw new DomainError('requiredCount must be an integer between 1 and 100', 400);
  }
  const cleanTitle = cleanText(title, 'title', 2, 160);
  const cleanSpec = cleanText(specialization, 'specialization', 2, 140);

  return transact(db, () => {
    const availableCount = get(
      db,
      `SELECT COUNT(*) AS n FROM factory_robots WHERE world=? AND specialization=? AND status='ACTIVE'`,
      world,
      cleanSpec,
    ).n;
    const gapToGenerate = Math.max(0, requiredCount - availableCount);
    if (gapToGenerate === 0) {
      return Object.freeze({ generated: 0, availableCount, requiredCount, batchId: null, robotIds: [] });
    }
    const batchId = randomUUID();
    const ts = nowIso();
    run(
      db,
      `INSERT INTO factory_candidate_batches (id, demand_id, name, world, specialization, requested_count, priority, status, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,'COMPLETED',?,?)`,
      batchId,
      demandId || null,
      `Candidates for ${cleanTitle}`,
      world,
      cleanSpec,
      gapToGenerate,
      priority,
      actor.id,
      ts,
    );
    const robotIds = [];
    for (let i = 0; i < gapToGenerate; i += 1) {
      const robotId = randomUUID();
      const name = `Candidate ${cleanTitle} ${i + 1}`;
      run(
        db,
        `INSERT INTO factory_robots
         (id, slug, name, world, team, specialization, intelligence, skill, experience, status, is_visible, notes, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,0,0,0,'PENDING',0,?,?,?,?)`,
        robotId,
        `candidate-${slugify(cleanSpec)}-${i + 1}-${robotId.slice(0, 6)}`,
        name,
        world,
        `demand:${cleanSpec}`,
        cleanSpec,
        `Generated for workforce demand: ${cleanTitle}`,
        actor.id,
        ts,
        ts,
      );
      run(
        db,
        `INSERT INTO factory_candidate_batch_members (batch_id, robot_id, academy_profile_id) VALUES (?,?,NULL)`,
        batchId,
        robotId,
      );
      robotIds.push(robotId);
    }
    writeProdAudit(db, actor.id, 'DEMAND_CANDIDATES_GENERATED', 'WorkforceDemand', demandId || batchId, {
      batchId,
      generated: gapToGenerate,
      world,
      specialization: cleanSpec,
    });
    return Object.freeze({ generated: gapToGenerate, availableCount, requiredCount, batchId, robotIds });
  });
}

/** Ported from `lib/admin/business-solutions/robot-procurement-model.ts` — 5-stage PURCHASE/RENTAL factory pipeline. */
export function buildFactoryProcurementDescription({ contractType, quantity, rentalDurationDays = null, targetDepartment, targetMission, specifications }) {
  const modeLine = contractType === 'RENTAL'
    ? `نوع التعاقد: إيجار لمهمة / خدمة (${rentalDurationDays ?? 30} يومًا) — العدد المطلوب: ${quantity}`
    : `نوع التعاقد: شراء وتملّك — العدد المطلوب: ${quantity}`;
  return [
    modeLine,
    `القسم المستهدف: ${targetDepartment}`,
    `المهمة التشغيلية المطلوبة: ${targetMission}`,
    `المواصفات الفنية المطلوبة:\n${specifications}`,
  ].join('\n');
}

export function createProcurementOrder(db, input, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.createProcurementOrder' });

  const contractType = input?.contractType === 'RENTAL' ? 'RENTAL' : 'PURCHASE';
  const world = typeof input?.world === 'string' && /^[a-z][a-z0-9_-]{1,69}$/.test(input.world.trim())
    ? input.world.trim()
    : 'business';
  const title = cleanText(input?.title, 'title', 3, 180);
  const specialization = cleanText(input?.specialization, 'specialization', 2, 140);
  const specifications = cleanText(input?.specifications, 'specifications', 8, 4000);
  const quantity = Number(input?.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    throw new DomainError('quantity must be an integer 1..100', 400);
  }
  const rentalDays = contractType === 'RENTAL' ? Math.max(1, Math.min(365, Number(input?.rentalDurationDays ?? 30))) : null;
  const priority = ['LOW', 'NORMAL', 'HIGH'].includes(String(input?.priority || 'NORMAL').toUpperCase())
    ? String(input?.priority || 'NORMAL').toUpperCase()
    : 'NORMAL';
  const targetDepartment = cleanText(input?.targetDepartment, 'targetDepartment', 2, 140);
  const targetMission = cleanText(input?.targetMission, 'targetMission', 4, 1000);

  return transact(db, () => {
    const existingCount = get(db, 'SELECT COUNT(*) AS n FROM factory_procurement_orders').n;
    const now = new Date();
    const orderNumber = `PO-RB-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(existingCount + 1).padStart(3, '0')}`;
    const id = randomUUID();
    const ts = now.toISOString();
    const initialStage = input?.autoDispatchToSales === true ? 'SALES_REVIEW' : 'PENDING_DISPATCH';
    run(
      db,
      `INSERT INTO factory_procurement_orders
       (id, order_number, world, contract_type, title, specialization, specifications, quantity, rental_duration_days, priority, target_department, target_mission, stage, requested_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      orderNumber,
      world,
      contractType,
      title,
      specialization,
      specifications,
      quantity,
      rentalDays,
      priority,
      targetDepartment,
      targetMission,
      initialStage,
      actor.id,
      ts,
      ts,
    );
    writeProdAudit(db, actor.id, 'PROCUREMENT_ORDER_CREATED', 'RobotProcurementOrder', id, { orderNumber, contractType, quantity, world, stage: initialStage });
    return formatProcurementOrder(get(db, 'SELECT * FROM factory_procurement_orders WHERE id=?', id));
  });
}

const VALID_PROC_TRANSITIONS = Object.freeze({
  PENDING_DISPATCH: new Set(['SALES_REVIEW']),
  SALES_REVIEW: new Set(['IN_PRODUCTION']),
  IN_PRODUCTION: new Set(['DELIVERED']),
  DELIVERED: new Set(['ASSIGNED_ACTIVE']),
  ASSIGNED_ACTIVE: new Set(['ASSIGNED_ACTIVE']),
});

export function advanceProcurementOrderStage(db, orderId, { nextStage, receivedQuantity = null, receiptNotes = null, assignedDepartment = null, assignedMission = null }, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);

  return transact(db, () => {
    const order = get(db, 'SELECT * FROM factory_procurement_orders WHERE id=?', orderId);
    if (!order) throw new DomainError('Procurement order not found', 404);
    if (!VALID_PROC_TRANSITIONS[order.stage]?.has(nextStage)) {
      throw new DomainError(`Invalid procurement pipeline transition: ${order.stage} -> ${nextStage}`, 422);
    }
    const ts = nowIso();
    if (nextStage === 'DELIVERED') {
      const qty = Number(receivedQuantity ?? order.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > order.quantity) {
        throw new DomainError('receivedQuantity must be between 1 and ordered quantity', 422);
      }
      run(
        db,
        `UPDATE factory_procurement_orders SET stage='DELIVERED', received_quantity=?, receipt_notes=?, received_at=?, received_by=?, updated_at=? WHERE id=?`,
        qty,
        receiptNotes ? String(receiptNotes).slice(0, 1000) : null,
        ts,
        actor.id,
        ts,
        orderId,
      );
    } else if (nextStage === 'ASSIGNED_ACTIVE') {
      const dept = cleanText(assignedDepartment || order.target_department, 'assignedDepartment', 2, 140);
      const miss = cleanText(assignedMission || order.target_mission, 'assignedMission', 4, 1000);
      run(
        db,
        `UPDATE factory_procurement_orders SET stage='ASSIGNED_ACTIVE', assigned_department=?, assigned_mission=?, assigned_at=?, assigned_by=?, updated_at=? WHERE id=?`,
        dept,
        miss,
        ts,
        actor.id,
        ts,
        orderId,
      );
    } else {
      run(db, `UPDATE factory_procurement_orders SET stage=?, updated_at=? WHERE id=?`, nextStage, ts, orderId);
    }
    writeProdAudit(db, actor.id, `PROCUREMENT_STAGE_${nextStage}`, 'RobotProcurementOrder', orderId, { from: order.stage, to: nextStage });
    return formatProcurementOrder(get(db, 'SELECT * FROM factory_procurement_orders WHERE id=?', orderId));
  });
}

/** Ported from `lib/admin/robot-intelligence.ts` — metrics & mission matching over real DB records only. */
export function summarizeFactoryRobots(db, { world = null } = {}) {
  ensureRobotProductionEngineSchema(db);
  const rows = world
    ? all(db, 'SELECT * FROM factory_robots WHERE world=? ORDER BY intelligence DESC, created_at DESC', world)
    : all(db, 'SELECT * FROM factory_robots ORDER BY intelligence DESC, created_at DESC');
  const active = rows.filter((r) => r.status === 'ACTIVE');
  const review = rows.filter((r) => r.status === 'REVIEW' || r.status === 'PENDING');
  const hidden = rows.filter((r) => r.status === 'HIDDEN' || r.status === 'ARCHIVED').length;
  const pool = [...active, ...review];
  const avgIntel = pool.length ? Math.round(pool.reduce((s, r) => s + r.intelligence, 0) / pool.length) : 0;
  const approvalRatePct = pool.length ? Math.round((active.length / pool.length) * 100) : 0;
  const activeAllocations = get(db, `SELECT COUNT(*) AS n FROM factory_runtime_allocations WHERE status='ALLOCATED'`).n;
  const procurementOrders = all(db, 'SELECT contract_type, stage, quantity FROM factory_procurement_orders');

  return Object.freeze({
    totalRobots: rows.length,
    activeRobotsCount: active.length,
    reviewOrPendingCount: review.length,
    hiddenOrArchivedCount: hidden,
    averageIntelligence: avgIntel,
    approvalRatePct,
    activeRuntimeAllocations: activeAllocations,
    procurementSummary: Object.freeze({
      total: procurementOrders.length,
      purchaseCount: procurementOrders.filter((o) => o.contract_type === 'PURCHASE').length,
      rentalCount: procurementOrders.filter((o) => o.contract_type === 'RENTAL').length,
      inFactoryCount: procurementOrders.filter((o) => ['SALES_REVIEW', 'IN_PRODUCTION'].includes(o.stage)).length,
      deliveredCount: procurementOrders.filter((o) => o.stage === 'DELIVERED').length,
      assignedActiveCount: procurementOrders.filter((o) => o.stage === 'ASSIGNED_ACTIVE').length,
      totalRobotsRequested: procurementOrders.reduce((s, o) => s + o.quantity, 0),
    }),
  });
}

export function createFactoryRobotTask(db, { robotId, missionId = null, title, description = '', priority = 'MEDIUM', activate = false }, actor) {
  ensureRobotProductionEngineSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload({ title, description }, { context: 'factory.createFactoryRobotTask' });
  const cleanTitle = cleanText(title, 'title', 2, 200);
  const cleanDesc = description ? String(description).trim().slice(0, 4000) : '';
  const prio = ['LOW', 'MEDIUM', 'HIGH'].includes(String(priority || 'MEDIUM').toUpperCase())
    ? String(priority || 'MEDIUM').toUpperCase()
    : 'MEDIUM';

  return transact(db, () => {
    const robot = get(db, 'SELECT * FROM factory_robots WHERE id=?', robotId);
    if (!robot) throw new DomainError('Robot not found', 404);
    if (activate && robot.status !== 'ACTIVE') {
      throw new DomainError('Cannot activate task for a non-ACTIVE robot', 409);
    }
    const id = randomUUID();
    const ts = nowIso();
    const status = activate ? 'ACTIVE' : 'DRAFT';
    run(
      db,
      `INSERT INTO factory_robot_tasks (id, robot_id, mission_id, title, description, priority, status, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      id,
      robotId,
      missionId,
      cleanTitle,
      cleanDesc,
      prio,
      status,
      ts,
      ts,
    );
    writeProdAudit(db, actor.id, 'ROBOT_TASK_CREATED', 'RobotTask', id, { robotId, status, priority: prio });
    return Object.freeze({ id, robotId, missionId, title: cleanTitle, priority: prio, status, createdAt: ts });
  });
}

export function listFactoryRobots(db, { world = null, status = null, limit = 100 } = {}) {
  ensureRobotProductionEngineSchema(db);
  const clauses = [];
  const params = [];
  if (world) { clauses.push('world=?'); params.push(world); }
  if (status) { clauses.push('status=?'); params.push(status); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const lim = Math.min(250, Math.max(1, Number(limit) || 100));
  return all(db, `SELECT * FROM factory_robots ${where} ORDER BY updated_at DESC LIMIT ?`, ...params, lim).map(formatRobotRow);
}

function formatRobotRow(r) {
  return Object.freeze({
    id: r.id,
    slug: r.slug,
    name: r.name,
    world: r.world,
    team: r.team,
    blueprintId: r.blueprint_id,
    specialization: r.specialization,
    academyProfileId: r.academy_profile_id,
    intelligence: r.intelligence,
    skill: r.skill,
    experience: r.experience,
    status: r.status,
    isVisible: Boolean(r.is_visible),
    notes: r.notes,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });
}

function formatProcurementOrder(o) {
  return Object.freeze({
    id: o.id,
    orderNumber: o.order_number,
    world: o.world,
    contractType: o.contract_type,
    title: o.title,
    specialization: o.specialization,
    specifications: o.specifications,
    quantity: o.quantity,
    rentalDurationDays: o.rental_duration_days,
    priority: o.priority,
    targetDepartment: o.target_department,
    targetMission: o.target_mission,
    stage: o.stage,
    receivedQuantity: o.received_quantity,
    receiptNotes: o.receipt_notes,
    receivedAt: o.received_at,
    assignedDepartment: o.assigned_department,
    assignedMission: o.assigned_mission,
    assignedAt: o.assigned_at,
    requestedBy: o.requested_by,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
  });
}
