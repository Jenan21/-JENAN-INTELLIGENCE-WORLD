/**
 * JENAN SECRET INTELLIGENCE WORLD — Executive High Command & Multi-World Engine Registry (`src/executive/`).
 *
 * Provides the Supreme Owner & Executive Board with:
 *   1. Multi-World Engine Registry tracking every authorized world (`business`, `software`,
 *      `stores`, `marketing`, `market`, `jobs`, `academy`, `programs`) alongside their
 *      allowed engines, daily execution counters, Pool Health, Circuit Breaker state & Quarantine state.
 *   2. Immediate Kill-Switch & Quarantine toggles (global, per-pool, or per-world) wired directly
 *      into both `world-immunity.mjs` and central `engine-gateway.mjs`.
 *   3. Executive Directives & Approvals workflow (cost ceilings, launch policies, emergency lockdowns)
 *      stored in a tamper-evident SHA-256 hash-chained audit ledger (`executive_command_audit`).
 *   4. Consolidated High Command Executive Report bridging to `/admin/intelligence`.
 */
import { createHash, randomUUID } from 'node:crypto';
import { DomainError, getOverview } from '../core.mjs';
import { CENTRAL_ENGINE_CATALOG, WORLD_ENGINE_POLICIES, getEngineGatewayMetrics } from '../engines/engine-gateway.mjs';
import { createWorldImmunity } from '../security/world-immunity.mjs';
import { ensurePilotCostGuardSchema, getPilotBudgetStatus, updatePilotBudgetControls } from '../models/cost-guard.mjs';
import { getAcademyTaxonomySummary } from '../academy/taxonomy-catalog.mjs';
import { WORLD_ROBOT_PROFILES } from '../factory/world-robot-profiles.mjs';
import { getOrchestrationCommandSummary } from '../orchestration/task-assignment-service.mjs';
import { getSalesDepartmentSummary } from '../sales/sales-department-service.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

function requireExecutiveOwner(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Executive Supreme Owner (SUPER_ADMIN) authorization required', 403);
  }
}

export function ensureExecutiveCommandSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS executive_world_overrides (
      world TEXT PRIMARY KEY,
      engine_hold INTEGER NOT NULL DEFAULT 0 CHECK(engine_hold IN (0,1)),
      reason TEXT,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS executive_kill_switches (
      scope_key TEXT PRIMARY KEY,
      engaged INTEGER NOT NULL DEFAULT 0 CHECK(engaged IN (0,1)),
      reason TEXT,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS executive_directives (
      id TEXT PRIMARY KEY,
      directive_type TEXT NOT NULL CHECK(directive_type IN ('COST_CEILING','ENGINE_KILL_SWITCH','WORLD_QUARANTINE','POOL_THROTTLE','POLICY_DECREE')),
      target_scope TEXT NOT NULL,
      title TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('PROPOSED','APPROVED','EXECUTED','REVOKED')),
      issued_by TEXT NOT NULL,
      approved_by TEXT,
      issued_at TEXT NOT NULL,
      approved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS executive_command_audit (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      actor_id TEXT NOT NULL,
      event TEXT NOT NULL,
      target_scope TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      entry_hash TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      at TEXT NOT NULL
    );
  `);
}

function appendExecutiveAudit(db, actorId, event, targetScope, metadata = {}) {
  const prevRow = get(db, 'SELECT entry_hash FROM executive_command_audit ORDER BY seq DESC LIMIT 1');
  const prevHash = prevRow ? prevRow.entry_hash : 'GENESIS_EXECUTIVE_AUDIT_V1';
  const id = randomUUID();
  const at = nowIso();
  const metadataJson = JSON.stringify(metadata);
  const entryHash = createHash('sha256')
    .update(`${prevHash}|${id}|${actorId}|${event}|${targetScope}|${metadataJson}|${at}`)
    .digest('hex');
  run(
    db,
    `INSERT INTO executive_command_audit (id, actor_id, event, target_scope, prev_hash, entry_hash, metadata_json, at)
     VALUES (?,?,?,?,?,?,?,?)`,
    id,
    actorId,
    event,
    targetScope,
    prevHash,
    entryHash,
    metadataJson,
    at,
  );
  return { id, entryHash, at };
}

export function getMultiWorldEngineRegistry(db, { securityDb = db } = {}) {
  ensureExecutiveCommandSchema(db);
  const immunityRows = new Map();
  try {
    const rows = all(
      securityDb,
      'SELECT world, mode, failures, blocked_until_ms, reason, updated_at FROM immunity_worlds',
    );
    for (const r of rows) immunityRows.set(r.world, r);
  } catch (err) {
    // Immunity table is optional only in isolated unit contexts without immunity schema.
    if (!String(err?.message || '').includes('no such table')) {
      throw err;
    }
  }

  const overrideRows = new Map();
  for (const ov of all(db, 'SELECT * FROM executive_world_overrides')) {
    overrideRows.set(ov.world, ov);
  }

  const killSwitches = new Map();
  for (const ks of all(db, 'SELECT * FROM executive_kill_switches')) {
    killSwitches.set(ks.scope_key, ks);
  }
  const globalKillEngaged = killSwitches.get('GLOBAL')?.engaged === 1;

  const jobCountsByWorld = new Map();
  try {
    const today = new Date().toISOString().slice(0, 10);
    for (const r of all(db, 'SELECT world, COUNT(*) AS n FROM engine_jobs WHERE created_at >= ? GROUP BY world', today)) {
      jobCountsByWorld.set(r.world, r.n);
    }
  } catch {
    // engine_jobs optional before gateway init
  }

  const worlds = Object.entries(WORLD_ENGINE_POLICIES).map(([worldKey, policy]) => {
    const imm = immunityRows.get(worldKey) || null;
    const ov = overrideRows.get(worldKey) || null;
    const immunityMode = imm ? imm.mode : 'UNENROLLED';
    const engineHold = ov?.engine_hold === 1;
    const quarantined = immunityMode === 'QUARANTINED' || immunityMode === 'VERIFYING';
    const circuitOpen = immunityMode === 'CIRCUIT_OPEN' || immunityMode === 'PROBING';
    const status = globalKillEngaged
      ? 'GLOBAL_KILL_SWITCH_ENGAGED'
      : quarantined
        ? 'QUARANTINED'
        : engineHold
          ? 'EXECUTIVE_HOLD'
          : circuitOpen
            ? 'CIRCUIT_OPEN'
            : imm
              ? 'ACTIVE'
              : 'POLICY_REGISTERED';

    return Object.freeze({
      world: worldKey,
      status,
      immunityMode,
      circuitBreakerState: circuitOpen ? 'OPEN' : quarantined ? 'QUARANTINED_LOCKED' : 'CLOSED',
      circuitUntilMs: imm?.blocked_until_ms || 0,
      immunityFailures: imm?.failures || 0,
      executiveEngineHold: engineHold,
      holdReason: ov?.reason || imm?.reason || null,
      dailyQuota: policy.dailyQuota,
      todayJobsExecuted: jobCountsByWorld.get(worldKey) || 0,
      allowedEnginesCount: policy.allowedEngines.length,
      allowedEngines: policy.allowedEngines,
    });
  });

  const poolSpecs = [
    { pool: 'software', pillar: 'SOFTWARE_WORLD', nameAr: 'بيئة محركات عالم البرمجيات المعزولة (PDF / Excel / Word / Files)', nameEn: 'Isolated Software Engines Pool', defaultPort: 4321, defaultMaxConcurrency: 6 },
    { pool: 'design', pillar: 'DESIGN_BRAND_DOCS', nameAr: 'بيئة محركات التصميم والهوية والمطبوعات المعزولة', nameEn: 'Isolated Design, Brand & Documents Pool', defaultPort: 4322, defaultMaxConcurrency: 4 },
    { pool: 'marketing', pillar: 'MARKETING_SOCIAL_WEB', nameAr: 'بيئة محركات التسويق والمواقع المعزولة', nameEn: 'Isolated Marketing, Social & Web Pool', defaultPort: 4323, defaultMaxConcurrency: 8 },
    { pool: 'business-analysis', pillar: 'BUSINESS_ANALYSIS', nameAr: 'بيئة محركات تحليلات وتشخيص عالم الأعمال المعزولة', nameEn: 'Isolated Business Analysis & Diagnostics Pool', defaultPort: 4324, defaultMaxConcurrency: 12 },
    { pool: 'spatial-maps', pillar: 'SPATIAL_MAPS', nameAr: 'بيئة محركات الخرائط والذكاء المكاني المعزولة', nameEn: 'Isolated Spatial Intelligence & Maps Pool', defaultPort: 4325, defaultMaxConcurrency: 10 },
  ];

  const pools = poolSpecs.map((p) => {
    const engines = Object.values(CENTRAL_ENGINE_CATALOG).filter((e) => e.pillar === p.pillar).map((e) => e.key);
    const poolKill = killSwitches.get(`POOL:${p.pool.toUpperCase()}`)?.engaged === 1;
    return Object.freeze({
      pool: p.pool,
      nameAr: p.nameAr,
      nameEn: p.nameEn,
      defaultPort: p.defaultPort,
      defaultMaxConcurrency: p.defaultMaxConcurrency,
      engineCount: engines.length,
      engines,
      killSwitchEngaged: globalKillEngaged || poolKill,
      poolHealth: globalKillEngaged || poolKill ? 'KILL_SWITCH_PAUSED' : 'READY',
    });
  });

  return Object.freeze({
    globalKillSwitchEngaged: globalKillEngaged,
    totalCentralEngines: Object.keys(CENTRAL_ENGINE_CATALOG).length,
    totalIsolatedPools: pools.length,
    pools,
    worlds,
  });
}

export function setGlobalOrPoolKillSwitch(db, { scope = 'GLOBAL', engaged, reason }, actor) {
  ensureExecutiveCommandSchema(db);
  requireExecutiveOwner(actor);
  const scopeKey = String(scope || 'GLOBAL').toUpperCase();
  if (scopeKey !== 'GLOBAL' && !scopeKey.startsWith('POOL:')) {
    throw new DomainError("Kill-switch scope must be 'GLOBAL' or 'POOL:<poolName>'", 400);
  }
  const flag = engaged === true ? 1 : 0;
  const cleanReason = String(reason || (flag ? 'Executive emergency kill-switch' : 'Executive kill-switch cleared')).slice(0, 300);

  run(
    db,
    `INSERT INTO executive_kill_switches (scope_key, engaged, reason, updated_by, updated_at)
     VALUES (?,?,?,?,?)
     ON CONFLICT(scope_key) DO UPDATE SET engaged=excluded.engaged, reason=excluded.reason, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    scopeKey,
    flag,
    cleanReason,
    actor.id,
    nowIso(),
  );
  appendExecutiveAudit(db, actor.id, flag ? 'executive.kill_switch.engaged' : 'executive.kill_switch.released', scopeKey, { reason: cleanReason });
  return Object.freeze({ scopeKey, engaged: Boolean(flag), reason: cleanReason });
}

export function setWorldEngineHoldOrQuarantine(
  db,
  securityDb,
  { world, action, reason },
  actor,
  { immunity = null, authority = null, ownerControlProof = null, requireVerifiedActors = false } = {},
) {
  ensureExecutiveCommandSchema(db);
  requireExecutiveOwner(actor);
  const w = String(world || '').trim();
  if (!WORLD_ENGINE_POLICIES[w]) throw new DomainError(`Unknown registered world '${w}'`, 404);
  const act = String(action || '').toUpperCase();
  if (!['ENGAGE_HOLD', 'RELEASE_HOLD', 'QUARANTINE'].includes(act)) {
    throw new DomainError("action must be 'ENGAGE_HOLD', 'RELEASE_HOLD', or 'QUARANTINE'", 400);
  }
  const cleanReason = String(reason || 'Executive world governance directive').slice(0, 300);

  let immunityQuarantined = false;
  let immunityEnrolled = false;
  if (act === 'QUARANTINE') {
    let enrolled = null;
    try {
      enrolled = get(securityDb, 'SELECT world FROM immunity_worlds WHERE world=?', w);
    } catch (err) {
      if (!String(err?.message || '').includes('no such table')) {
        throw err;
      }
    }
    if (enrolled) {
      immunityEnrolled = true;
      const effectiveImmunity = immunity || createWorldImmunity(securityDb, {
        ownerUserId: actor.id,
        authority,
        requireVerifiedActors,
      });
      const quarantineActor = ownerControlProof
        ? { id: actor.id, role: 'SUPER_ADMIN', proof: ownerControlProof }
        : { id: actor.id, role: 'SUPER_ADMIN' };
      const qRes = effectiveImmunity.quarantine(w, 'OWNER_ISOLATION', cleanReason, quarantineActor);
      immunityQuarantined = qRes?.mode === 'QUARANTINED' || qRes?.mode === 'VERIFYING';
    }
  }

  const holdFlag = act === 'RELEASE_HOLD' ? 0 : 1;
  run(
    db,
    `INSERT INTO executive_world_overrides (world, engine_hold, reason, updated_by, updated_at)
     VALUES (?,?,?,?,?)
     ON CONFLICT(world) DO UPDATE SET engine_hold=excluded.engine_hold, reason=excluded.reason, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    w,
    holdFlag,
    cleanReason,
    actor.id,
    nowIso(),
  );
  appendExecutiveAudit(db, actor.id, `executive.world.${act.toLowerCase()}`, w, {
    reason: cleanReason,
    immunityEnrolled,
    immunityQuarantined,
  });
  return Object.freeze({
    world: w,
    action: act,
    executiveEngineHold: Boolean(holdFlag),
    immunityEnrolled,
    immunityQuarantined,
    reason: cleanReason,
  });
}

export function issueExecutiveDirective(db, input, actor) {
  ensureExecutiveCommandSchema(db);
  requireExecutiveOwner(actor);

  const directiveType = String(input?.directiveType || 'POLICY_DECREE').toUpperCase();
  const targetScope = String(input?.targetScope || 'GLOBAL').trim().slice(0, 120);
  const title = String(input?.title || '').trim().slice(0, 240);
  if (!title) throw new DomainError('Directive title is required', 400);
  const payload = input?.payload && typeof input.payload === 'object' ? input.payload : {};
  const id = randomUUID();
  const ts = nowIso();

  run(
    db,
    `INSERT INTO executive_directives (id, directive_type, target_scope, title, payload_json, status, issued_by, issued_at)
     VALUES (?,?,?,?,?,'PROPOSED',?,?)`,
    id,
    directiveType,
    targetScope,
    title,
    JSON.stringify(payload),
    actor.id,
    ts,
  );
  appendExecutiveAudit(db, actor.id, 'executive.directive.issued', targetScope, { id, directiveType, title });

  if (input?.autoApprove === true) {
    return executeExecutiveDirective(db, id, actor);
  }
  return Object.freeze({ id, directiveType, targetScope, title, status: 'PROPOSED', issuedAt: ts });
}

export function executeExecutiveDirective(db, directiveId, actor) {
  ensureExecutiveCommandSchema(db);
  requireExecutiveOwner(actor);

  const row = get(db, 'SELECT * FROM executive_directives WHERE id=?', directiveId);
  if (!row) throw new DomainError('Executive directive not found', 404);
  if (row.status !== 'PROPOSED') throw new DomainError(`Directive already ${row.status}`, 409);

  const payload = JSON.parse(row.payload_json || '{}');
  if (row.directive_type === 'COST_CEILING') {
    ensurePilotCostGuardSchema(db);
    updatePilotBudgetControls(db, payload, actor);
  } else if (row.directive_type === 'ENGINE_KILL_SWITCH') {
    setGlobalOrPoolKillSwitch(db, { scope: row.target_scope, engaged: payload.engaged !== false, reason: row.title }, actor);
  }

  const at = nowIso();
  run(
    db,
    `UPDATE executive_directives SET status='EXECUTED', approved_by=?, approved_at=? WHERE id=?`,
    actor.id,
    at,
    directiveId,
  );
  appendExecutiveAudit(db, actor.id, 'executive.directive.executed', row.target_scope, { id: directiveId, directiveType: row.directive_type });
  return Object.freeze({ id: directiveId, status: 'EXECUTED', approvedBy: actor.id, approvedAt: at });
}

export function assertExecutiveExecutionAllowed(db, { world, pool = null }) {
  try {
    const tableCheck = get(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='executive_kill_switches'");
    if (!tableCheck) return;
    const globalKs = get(db, "SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'");
    if (globalKs?.engaged === 1) {
      throw new DomainError(`Execution halted by Executive Global Kill-Switch: ${globalKs.reason || 'disabled'}`, 503);
    }
    if (pool) {
      const poolKs = get(db, 'SELECT engaged, reason FROM executive_kill_switches WHERE scope_key=?', `POOL:${pool}`);
      if (poolKs?.engaged === 1) {
        throw new DomainError(`Pool '${pool}' halted by Executive Kill-Switch: ${poolKs.reason || 'disabled'}`, 503);
      }
    }
    if (world) {
      const wOv = get(db, 'SELECT engine_hold, reason FROM executive_world_overrides WHERE world=?', world);
      if (wOv?.engine_hold === 1) {
        throw new DomainError(`World '${world}' engines held by Executive Command: ${wOv.reason || 'hold'}`, 403);
      }
    }
  } catch (err) {
    if (err instanceof DomainError) throw err;
  }
}

export function buildExecutiveCommandReport(db, { securityDb = db } = {}) {
  ensureExecutiveCommandSchema(db);
  ensurePilotCostGuardSchema(db);
  const registry = getMultiWorldEngineRegistry(db, { securityDb });
  const budget = getPilotBudgetStatus(db);
  const orchestration = getOrchestrationCommandSummary(db);
  const sales = getSalesDepartmentSummary(db);
  const academyTaxonomy = getAcademyTaxonomySummary();
  const directives = all(db, 'SELECT id, directive_type, target_scope, title, status, issued_at, approved_at FROM executive_directives ORDER BY issued_at DESC LIMIT 25');
  const recentAudit = all(db, 'SELECT seq, actor_id, event, target_scope, entry_hash, at FROM executive_command_audit ORDER BY seq DESC LIMIT 20');
  let engineGatewayMetrics = null;
  try {
    engineGatewayMetrics = getEngineGatewayMetrics(db);
  } catch {
    engineGatewayMetrics = null;
  }

  return Object.freeze({
    commandCenter: 'JENAN SECRET INTELLIGENCE WORLD — EXECUTIVE HIGH COMMAND',
    observedAt: nowIso(),
    sovereigntyPolicy: Object.freeze({
      customerPiiStored: false,
      statelessSanitizedEngineExecution: true,
      zeroFabricationEnforced: true,
    }),
    overview: getOverview(db),
    multiWorldRegistry: registry,
    departments: Object.freeze({
      factory: Object.freeze({ mappedWorldProfilesCount: WORLD_ROBOT_PROFILES.length, executableByDefault: false }),
      academy: academyTaxonomy,
      orchestration,
      sales,
      budgetGuard: Object.freeze({
        killSwitchEngaged: Boolean(budget?.killSwitchEngaged),
        perRunCapMicroUsd: budget?.perRunCapMicroUsd ?? null,
        dailyCapMicroUsd: budget?.dailyCapMicroUsd ?? null,
      }),
      enginesGateway: engineGatewayMetrics,
    }),
    directives,
    recentAudit,
  });
}
