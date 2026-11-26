/**
 * JENAN SECRET INTELLIGENCE WORLD — Dynamic Per-Robot Constitution & Policy Engine.
 *
 * Allows the Owner / Factory to author and attach an individualized, versioned
 * Constitution to EVERY robot at production time (without hardcoded code limits):
 *   - RESTRICTED          : tightly allowlisted tools/worlds, manual approval gate
 *   - DEPARTMENT_SCOPED   : bound to specific department(s) / world(s) / specialty
 *   - CAPPED_AUTONOMY     : autonomous within explicit decimal.js budget & task caps
 *   - UNBOUNDED_SOVEREIGN : unrestricted operational scope across worlds/tools/tasks
 *                           inside sovereign Zero-PII & Global Kill-Switch bounds
 *   - CUSTOM              : fully free-form rules & arbitrary owner-authored clauses
 *
 * Constitutional Invariants:
 *   - `ensureRobotConstitutionSchema(db)` creates ONLY tables/indexes — ZERO seed rows.
 *   - Fail-closed evaluation: a robot without an ACTIVE constitution is DENIED.
 *   - Financial caps use `decimal.js` (zero JS floating-point drift).
 *   - Sensitive rule payloads honor `JENAN_ENCRYPTION=on` via `sealJsonField`/`openJsonField`.
 *   - Zero customer PII permitted (`assertSovereignSanitizedPayload`).
 */
import { createHash, randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { openJsonField, sealJsonField } from '../security/record-cipher.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_const_${++spSeq}`;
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

export const CONSTITUTION_POLICY_TIERS = Object.freeze([
  'RESTRICTED',
  'DEPARTMENT_SCOPED',
  'CAPPED_AUTONOMY',
  'UNBOUNDED_SOVEREIGN',
  'CUSTOM',
]);

const VALID_TIERS = new Set(CONSTITUTION_POLICY_TIERS);
const VALID_ENFORCEMENTS = new Set(['HARD', 'APPROVAL_REQUIRED', 'ADVISORY']);
const VALID_ESCALATIONS = new Set(['BLOCK_AND_AUDIT', 'REQUIRE_OWNER_APPROVAL', 'SUSPEND_ROBOT']);

/**
 * Default policy blueprints per tier — EVERY field can be freely overridden at production time.
 */
export const CONSTITUTION_TIER_TEMPLATES = Object.freeze({
  RESTRICTED: Object.freeze({
    allowedWorlds: [],
    deniedWorlds: [],
    allowedDepartments: [],
    deniedDepartments: [],
    allowedEngines: [],
    deniedEngines: [],
    allowedTools: [],
    deniedTools: [],
    allowedActions: ['read', 'analyze', 'draft'],
    prohibitedActions: ['external_publish', 'financial_commit', 'delete_record', 'cross_world_transfer'],
    limits: {
      maxDailyTasks: 25,
      maxConcurrentTasks: 2,
      maxDailyBudgetSar: '50.00',
      maxSingleActionCostSar: '10.00',
      requireOwnerApprovalAboveSar: '5.00',
      maxExternalCallsPerDay: 0,
      maxKnowledgeGrantDays: 30,
    },
    autonomy: {
      canExecuteAutonomously: false,
      canBroadcastExperience: true,
      canCollaborateCrossWorld: false,
      canProposeCurriculumUpdates: false,
      canRequestSubRobots: false,
      requiresHumanApprovalFor: ['*'],
    },
    escalationPolicy: { onViolation: 'BLOCK_AND_AUDIT', notifyRole: 'SUPER_ADMIN' },
    customClauses: [],
  }),
  DEPARTMENT_SCOPED: Object.freeze({
    allowedWorlds: [],
    deniedWorlds: [],
    allowedDepartments: [],
    deniedDepartments: [],
    allowedEngines: ['*'],
    deniedEngines: [],
    allowedTools: ['*'],
    deniedTools: [],
    allowedActions: ['*'],
    prohibitedActions: ['cross_department_override', 'delete_audit_log'],
    limits: {
      maxDailyTasks: 250,
      maxConcurrentTasks: 10,
      maxDailyBudgetSar: '500.00',
      maxSingleActionCostSar: '100.00',
      requireOwnerApprovalAboveSar: '50.00',
      maxExternalCallsPerDay: 100,
      maxKnowledgeGrantDays: 180,
    },
    autonomy: {
      canExecuteAutonomously: true,
      canBroadcastExperience: true,
      canCollaborateCrossWorld: false,
      canProposeCurriculumUpdates: true,
      canRequestSubRobots: false,
      requiresHumanApprovalFor: ['financial_commit', 'external_publish'],
    },
    escalationPolicy: { onViolation: 'REQUIRE_OWNER_APPROVAL', notifyRole: 'SUPER_ADMIN' },
    customClauses: [],
  }),
  CAPPED_AUTONOMY: Object.freeze({
    allowedWorlds: ['*'],
    deniedWorlds: [],
    allowedDepartments: ['*'],
    deniedDepartments: [],
    allowedEngines: ['*'],
    deniedEngines: [],
    allowedTools: ['*'],
    deniedTools: [],
    allowedActions: ['*'],
    prohibitedActions: ['delete_audit_log', 'bypass_encryption'],
    limits: {
      maxDailyTasks: 500,
      maxConcurrentTasks: 20,
      maxDailyBudgetSar: '1000.00',
      maxSingleActionCostSar: '250.00',
      requireOwnerApprovalAboveSar: '200.00',
      maxExternalCallsPerDay: 500,
      maxKnowledgeGrantDays: 365,
    },
    autonomy: {
      canExecuteAutonomously: true,
      canBroadcastExperience: true,
      canCollaborateCrossWorld: true,
      canProposeCurriculumUpdates: true,
      canRequestSubRobots: true,
      requiresHumanApprovalFor: ['budget_override'],
    },
    escalationPolicy: { onViolation: 'REQUIRE_OWNER_APPROVAL', notifyRole: 'SUPER_ADMIN' },
    customClauses: [],
  }),
  UNBOUNDED_SOVEREIGN: Object.freeze({
    allowedWorlds: ['*'],
    deniedWorlds: [],
    allowedDepartments: ['*'],
    deniedDepartments: [],
    allowedEngines: ['*'],
    deniedEngines: [],
    allowedTools: ['*'],
    deniedTools: [],
    allowedActions: ['*'],
    prohibitedActions: [],
    limits: {
      maxDailyTasks: null,
      maxConcurrentTasks: null,
      maxDailyBudgetSar: null,
      maxSingleActionCostSar: null,
      requireOwnerApprovalAboveSar: null,
      maxExternalCallsPerDay: null,
      maxKnowledgeGrantDays: 365,
    },
    autonomy: {
      canExecuteAutonomously: true,
      canBroadcastExperience: true,
      canCollaborateCrossWorld: true,
      canProposeCurriculumUpdates: true,
      canRequestSubRobots: true,
      requiresHumanApprovalFor: [],
    },
    escalationPolicy: { onViolation: 'BLOCK_AND_AUDIT', notifyRole: 'SUPER_ADMIN' },
    customClauses: [],
  }),
  CUSTOM: Object.freeze({
    allowedWorlds: ['*'],
    deniedWorlds: [],
    allowedDepartments: ['*'],
    deniedDepartments: [],
    allowedEngines: ['*'],
    deniedEngines: [],
    allowedTools: ['*'],
    deniedTools: [],
    allowedActions: ['*'],
    prohibitedActions: [],
    limits: {
      maxDailyTasks: null,
      maxConcurrentTasks: null,
      maxDailyBudgetSar: null,
      maxSingleActionCostSar: null,
      requireOwnerApprovalAboveSar: null,
      maxExternalCallsPerDay: null,
      maxKnowledgeGrantDays: 365,
    },
    autonomy: {
      canExecuteAutonomously: true,
      canBroadcastExperience: true,
      canCollaborateCrossWorld: true,
      canProposeCurriculumUpdates: true,
      canRequestSubRobots: false,
      requiresHumanApprovalFor: [],
    },
    escalationPolicy: { onViolation: 'BLOCK_AND_AUDIT', notifyRole: 'SUPER_ADMIN' },
    customClauses: [],
  }),
});

function requireOwner(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required for robot constitution management', 403);
  }
}

function cleanText(val, key, max = 240) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

function cleanStringList(input, key, maxItems = 200, maxLen = 140) {
  if (input === undefined) return undefined;
  if (!Array.isArray(input) || input.length > maxItems) {
    throw new DomainError(`Invalid ${key} list`, 400);
  }
  const out = [];
  for (const item of input) {
    if (typeof item !== 'string' || !item.trim() || item.trim().length > maxLen) {
      throw new DomainError(`Invalid entry in ${key}`, 400);
    }
    const clean = item.trim();
    if (!out.includes(clean)) out.push(clean);
  }
  return out;
}

function cleanOptionalInt(val, key, { min = 0, max = 10_000_000 } = {}) {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const num = Number(val);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new DomainError(`Invalid integer for ${key} (${min}..${max} or null)`, 400);
  }
  return num;
}

function cleanOptionalDecimal(val, key) {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  try {
    const d = new Decimal(String(val));
    if (!d.isFinite() || d.isNegative()) throw new Error('neg');
    return d.toFixed(2);
  } catch {
    throw new DomainError(`Invalid non-negative decimal for ${key}`, 400);
  }
}

function normalizeCustomClauses(input) {
  if (input === undefined) return undefined;
  if (!Array.isArray(input) || input.length > 200) {
    throw new DomainError('customClauses must be an array of up to 200 constitutional clauses', 400);
  }
  return input.map((c, idx) => {
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      throw new DomainError(`Invalid customClauses[${idx}]`, 400);
    }
    const enforcement = String(c.enforcement || 'HARD').toUpperCase();
    if (!VALID_ENFORCEMENTS.has(enforcement)) {
      throw new DomainError(`Invalid enforcement on customClauses[${idx}]: ${enforcement}`, 400);
    }
    const match = c.match && typeof c.match === 'object' && !Array.isArray(c.match) ? { ...c.match } : {};
    return {
      code: cleanText(c.code || `CLAUSE-${idx + 1}`, `customClauses[${idx}].code`, 80),
      title: cleanText(c.title, `customClauses[${idx}].title`, 240),
      directive: cleanText(c.directive, `customClauses[${idx}].directive`, 4000),
      enforcement,
      effect: ['ALLOW', 'DENY', 'REQUIRE_OWNER_APPROVAL'].includes(String(c.effect || 'DENY').toUpperCase())
        ? String(c.effect || 'DENY').toUpperCase()
        : 'DENY',
      match,
    };
  });
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify(value[k])).join(',') + '}';
}

function digestObject(value) {
  return createHash('sha256').update(canonicalStringify(value)).digest('hex');
}

function buildNormalizedRules(policyTier, rawRules = {}, baseRules = null) {
  const seed = baseRules ?? CONSTITUTION_TIER_TEMPLATES[policyTier];
  const r = rawRules && typeof rawRules === 'object' && !Array.isArray(rawRules) ? rawRules : {};
  const rawLimits = r.limits && typeof r.limits === 'object' ? r.limits : {};
  const rawAuto = r.autonomy && typeof r.autonomy === 'object' ? r.autonomy : {};
  const rawEsc = r.escalationPolicy && typeof r.escalationPolicy === 'object' ? r.escalationPolicy : {};

  const onViolation = String(rawEsc.onViolation ?? seed.escalationPolicy.onViolation).toUpperCase();
  if (!VALID_ESCALATIONS.has(onViolation)) {
    throw new DomainError(`Invalid escalationPolicy.onViolation: ${onViolation}`, 400);
  }

  return {
    allowedWorlds: cleanStringList(r.allowedWorlds, 'allowedWorlds') ?? [...seed.allowedWorlds],
    deniedWorlds: cleanStringList(r.deniedWorlds, 'deniedWorlds') ?? [...seed.deniedWorlds],
    allowedDepartments: cleanStringList(r.allowedDepartments, 'allowedDepartments') ?? [...seed.allowedDepartments],
    deniedDepartments: cleanStringList(r.deniedDepartments, 'deniedDepartments') ?? [...seed.deniedDepartments],
    allowedEngines: cleanStringList(r.allowedEngines, 'allowedEngines') ?? [...seed.allowedEngines],
    deniedEngines: cleanStringList(r.deniedEngines, 'deniedEngines') ?? [...seed.deniedEngines],
    allowedTools: cleanStringList(r.allowedTools, 'allowedTools') ?? [...seed.allowedTools],
    deniedTools: cleanStringList(r.deniedTools, 'deniedTools') ?? [...seed.deniedTools],
    allowedActions: cleanStringList(r.allowedActions, 'allowedActions') ?? [...seed.allowedActions],
    prohibitedActions: cleanStringList(r.prohibitedActions, 'prohibitedActions') ?? [...seed.prohibitedActions],
    limits: {
      maxDailyTasks: cleanOptionalInt(rawLimits.maxDailyTasks, 'maxDailyTasks') ?? seed.limits.maxDailyTasks,
      maxConcurrentTasks: cleanOptionalInt(rawLimits.maxConcurrentTasks, 'maxConcurrentTasks') ?? seed.limits.maxConcurrentTasks,
      maxDailyBudgetSar:
        rawLimits.maxDailyBudgetSar !== undefined
          ? cleanOptionalDecimal(rawLimits.maxDailyBudgetSar, 'maxDailyBudgetSar')
          : seed.limits.maxDailyBudgetSar,
      maxSingleActionCostSar:
        rawLimits.maxSingleActionCostSar !== undefined
          ? cleanOptionalDecimal(rawLimits.maxSingleActionCostSar, 'maxSingleActionCostSar')
          : seed.limits.maxSingleActionCostSar,
      requireOwnerApprovalAboveSar:
        rawLimits.requireOwnerApprovalAboveSar !== undefined
          ? cleanOptionalDecimal(rawLimits.requireOwnerApprovalAboveSar, 'requireOwnerApprovalAboveSar')
          : seed.limits.requireOwnerApprovalAboveSar,
      maxExternalCallsPerDay:
        cleanOptionalInt(rawLimits.maxExternalCallsPerDay, 'maxExternalCallsPerDay') ?? seed.limits.maxExternalCallsPerDay,
      maxKnowledgeGrantDays:
        cleanOptionalInt(rawLimits.maxKnowledgeGrantDays, 'maxKnowledgeGrantDays', { min: 1, max: 365 }) ??
        seed.limits.maxKnowledgeGrantDays,
    },
    autonomy: {
      canExecuteAutonomously:
        typeof rawAuto.canExecuteAutonomously === 'boolean'
          ? rawAuto.canExecuteAutonomously
          : seed.autonomy.canExecuteAutonomously,
      canBroadcastExperience:
        typeof rawAuto.canBroadcastExperience === 'boolean'
          ? rawAuto.canBroadcastExperience
          : seed.autonomy.canBroadcastExperience,
      canCollaborateCrossWorld:
        typeof rawAuto.canCollaborateCrossWorld === 'boolean'
          ? rawAuto.canCollaborateCrossWorld
          : seed.autonomy.canCollaborateCrossWorld,
      canProposeCurriculumUpdates:
        typeof rawAuto.canProposeCurriculumUpdates === 'boolean'
          ? rawAuto.canProposeCurriculumUpdates
          : seed.autonomy.canProposeCurriculumUpdates,
      canRequestSubRobots:
        typeof rawAuto.canRequestSubRobots === 'boolean'
          ? rawAuto.canRequestSubRobots
          : seed.autonomy.canRequestSubRobots,
      requiresHumanApprovalFor:
        cleanStringList(rawAuto.requiresHumanApprovalFor, 'requiresHumanApprovalFor') ??
        [...seed.autonomy.requiresHumanApprovalFor],
    },
    escalationPolicy: {
      onViolation,
      notifyRole: cleanText(rawEsc.notifyRole ?? seed.escalationPolicy.notifyRole ?? 'SUPER_ADMIN', 'notifyRole', 60),
    },
    customClauses: normalizeCustomClauses(r.customClauses) ?? [...(seed.customClauses ?? [])],
    metadata:
      r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata)
        ? { ...r.metadata }
        : { ...(seed.metadata ?? {}) },
  };
}

export function ensureRobotConstitutionSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS robot_constitutions (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      title TEXT NOT NULL,
      policy_tier TEXT NOT NULL CHECK(policy_tier IN ('RESTRICTED','DEPARTMENT_SCOPED','CAPPED_AUTONOMY','UNBOUNDED_SOVEREIGN','CUSTOM')),
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','SUPERSEDED','REVOKED')),
      rules_json TEXT NOT NULL,
      rules_digest TEXT NOT NULL,
      sovereign_invariants_json TEXT NOT NULL,
      rationale TEXT,
      issued_by TEXT NOT NULL,
      approved_by TEXT,
      superseded_by TEXT,
      revoked_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(robot_id, version)
    );
    CREATE INDEX IF NOT EXISTS idx_robot_constitutions_active ON robot_constitutions(robot_id, status);

    CREATE TABLE IF NOT EXISTS robot_constitution_evaluations (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL,
      constitution_id TEXT,
      constitution_version INTEGER,
      action_context_digest TEXT NOT NULL,
      decision TEXT NOT NULL CHECK(decision IN ('ALLOW','DENY','REQUIRE_OWNER_APPROVAL')),
      violations_json TEXT NOT NULL,
      evaluated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_robot_const_evals ON robot_constitution_evaluations(robot_id, evaluated_at DESC);

    CREATE TABLE IF NOT EXISTS robot_constitution_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      robot_id TEXT NOT NULL,
      constitution_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function writeConstAudit(db, actorId, action, robotId, constitutionId, metadata = {}) {
  run(
    db,
    `INSERT INTO robot_constitution_audit (id, actor_id, action, robot_id, constitution_id, metadata_json, created_at)
     VALUES (?,?,?,?,?,?,?)`,
    randomUUID(),
    actorId,
    action,
    robotId,
    constitutionId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

function decodeConstitutionRow(row, env = process.env) {
  if (!row) return null;
  const rules = openJsonField(row.rules_json, {
    world: 'intelligence',
    domain: 'robot-constitutions',
    rowId: row.id,
    field: 'rules_json',
    env,
  });
  return Object.freeze({
    id: row.id,
    robotId: row.robot_id,
    version: row.version,
    title: row.title,
    policyTier: row.policy_tier,
    status: row.status,
    rules,
    rulesDigest: row.rules_digest,
    sovereignInvariants: JSON.parse(row.sovereign_invariants_json),
    rationale: row.rationale,
    issuedBy: row.issued_by,
    approvedBy: row.approved_by,
    supersededBy: row.superseded_by,
    revokedReason: row.revoked_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

/**
 * Issues a dynamic, individualized Constitution for a robot at production time.
 */
export function issueRobotConstitution(db, input, actor, { env = process.env } = {}) {
  ensureRobotConstitutionSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.issueRobotConstitution' });

  const robotId = cleanText(input?.robotId, 'robotId', 140);
  const policyTier = String(input?.policyTier || 'DEPARTMENT_SCOPED').toUpperCase();
  if (!VALID_TIERS.has(policyTier)) {
    throw new DomainError(`Invalid policyTier: ${policyTier}`, 400);
  }
  const title = cleanText(input?.title || `دستور الروبوت (${policyTier})`, 'title', 240);
  const rationale = input?.rationale ? cleanText(input.rationale, 'rationale', 1500) : null;
  const rules = buildNormalizedRules(policyTier, input?.rules ?? {});
  const rulesDigest = digestObject({ policyTier, rules });
  const sovereignInvariants = Object.freeze({
    zeroPiiExfiltration: true,
    respectGlobalKillSwitch: true,
    auditAllActions: true,
    failClosedWithoutActiveConstitution: true,
  });

  return transact(db, () => {
    const active = get(db, `SELECT id, version FROM robot_constitutions WHERE robot_id=? AND status='ACTIVE'`, robotId);
    if (active && input?.replaceActive !== true) {
      throw new DomainError('Robot already has an ACTIVE constitution; use amendRobotConstitution or replaceActive=true', 409);
    }
    const maxVer = get(db, 'SELECT COALESCE(MAX(version), 0) AS v FROM robot_constitutions WHERE robot_id=?', robotId).v;
    const version = maxVer + 1;
    const id = randomUUID();
    const ts = nowIso();

    if (active) {
      run(
        db,
        `UPDATE robot_constitutions SET status='SUPERSEDED', superseded_by=?, updated_at=? WHERE id=?`,
        id,
        ts,
        active.id,
      );
    }

    const sealedRules = sealJsonField(rules, {
      world: 'intelligence',
      domain: 'robot-constitutions',
      rowId: id,
      field: 'rules_json',
      env,
    });

    run(
      db,
      `INSERT INTO robot_constitutions (
        id, robot_id, version, title, policy_tier, status, rules_json, rules_digest,
        sovereign_invariants_json, rationale, issued_by, approved_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,'ACTIVE',?,?,?,?,?,?,?,?)`,
      id,
      robotId,
      version,
      title,
      policyTier,
      sealedRules,
      rulesDigest,
      JSON.stringify(sovereignInvariants),
      rationale,
      actor.id,
      actor.id,
      ts,
      ts,
    );

    writeConstAudit(db, actor.id, version === 1 ? 'CONSTITUTION_ISSUED' : 'CONSTITUTION_AMENDED', robotId, id, {
      version,
      policyTier,
      rulesDigest,
      clauseCount: rules.customClauses.length,
    });

    return decodeConstitutionRow(get(db, 'SELECT * FROM robot_constitutions WHERE id=?', id), env);
  });
}

/**
 * Amends an existing robot's constitution cleanly, preserving immutable version lineage.
 */
export function amendRobotConstitution(db, { robotId, policyTier = null, title = null, patch = {}, rationale }, actor, { env = process.env } = {}) {
  ensureRobotConstitutionSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload({ patch, title, rationale }, { context: 'factory.amendRobotConstitution' });

  const current = getActiveRobotConstitution(db, robotId, { env });
  if (!current) {
    throw new DomainError('No active constitution found for robot to amend', 404);
  }
  const nextTier = policyTier ? String(policyTier).toUpperCase() : current.policyTier;
  if (!VALID_TIERS.has(nextTier)) {
    throw new DomainError(`Invalid policyTier: ${nextTier}`, 400);
  }
  const mergedRules = buildNormalizedRules(nextTier, patch, current.rules);
  return issueRobotConstitution(
    db,
    {
      robotId,
      policyTier: nextTier,
      title: title || current.title,
      rules: mergedRules,
      rationale: cleanText(rationale || 'Constitutional amendment', 'rationale', 1500),
      replaceActive: true,
    },
    actor,
    { env },
  );
}

export function revokeRobotConstitution(db, { robotId, reason }, actor) {
  ensureRobotConstitutionSchema(db);
  requireOwner(actor);
  const cleanId = cleanText(robotId, 'robotId', 140);
  const cleanReason = cleanText(reason, 'reason', 1000);

  return transact(db, () => {
    const active = get(db, `SELECT id, version FROM robot_constitutions WHERE robot_id=? AND status='ACTIVE'`, cleanId);
    if (!active) throw new DomainError('No active constitution found for robot', 404);
    const ts = nowIso();
    run(
      db,
      `UPDATE robot_constitutions SET status='REVOKED', revoked_reason=?, updated_at=? WHERE id=?`,
      cleanReason,
      ts,
      active.id,
    );
    writeConstAudit(db, actor.id, 'CONSTITUTION_REVOKED', cleanId, active.id, { reason: cleanReason, version: active.version });
    return Object.freeze({ robotId: cleanId, constitutionId: active.id, version: active.version, status: 'REVOKED', reason: cleanReason });
  });
}

export function getActiveRobotConstitution(db, robotId, { env = process.env } = {}) {
  ensureRobotConstitutionSchema(db);
  const row = get(db, `SELECT * FROM robot_constitutions WHERE robot_id=? AND status='ACTIVE'`, robotId);
  return decodeConstitutionRow(row, env);
}

export function listRobotConstitutionHistory(db, robotId, { env = process.env } = {}) {
  ensureRobotConstitutionSchema(db);
  return all(db, 'SELECT * FROM robot_constitutions WHERE robot_id=? ORDER BY version DESC', robotId).map((r) =>
    decodeConstitutionRow(r, env),
  );
}

function listPermits(list, value) {
  if (!value) return true;
  if (list.includes('*')) return true;
  return list.includes(value);
}

function listDenies(list, value) {
  if (!value) return false;
  return list.includes('*') || list.includes(value);
}

function clauseMatches(clause, ctx) {
  const m = clause.match || {};
  const keys = Object.keys(m);
  if (keys.length === 0) return false;
  if (m.world && m.world !== '*' && m.world !== ctx.world) return false;
  if (m.department && m.department !== '*' && m.department !== ctx.department) return false;
  if (m.engine && m.engine !== '*' && m.engine !== ctx.engine) return false;
  if (m.tool && m.tool !== '*' && m.tool !== ctx.tool) return false;
  if (m.action && m.action !== '*' && m.action !== ctx.action) return false;
  if (m.tag && !(Array.isArray(ctx.tags) && ctx.tags.includes(m.tag))) return false;
  return true;
}

/**
 * Deterministic runtime policy evaluator against a robot's ACTIVE signed Constitution.
 * Fails closed if the robot has no active constitution or if the Global Kill-Switch is engaged.
 */
export function evaluateConstitutionAction(db, ctx, { env = process.env } = {}) {
  ensureRobotConstitutionSchema(db);
  const robotId = cleanText(ctx?.robotId, 'robotId', 140);
  const world = ctx?.world ? String(ctx.world).trim() : null;
  const department = ctx?.department ? String(ctx.department).trim() : null;
  const engine = ctx?.engine ? String(ctx.engine).trim() : null;
  const tool = ctx?.tool ? String(ctx.tool).trim() : null;
  const action = ctx?.action ? String(ctx.action).trim() : null;
  const tags = Array.isArray(ctx?.tags) ? ctx.tags.map(String) : [];

  const violations = [];
  const approvalsRequired = [];

  // 1. Sovereign invariant: respect Global Kill-Switch if present
  try {
    const ks = get(db, `SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'`);
    if (ks && ks.engaged === 1) {
      violations.push(`GLOBAL_KILL_SWITCH_ENGAGED: ${ks.reason || 'Emergency halt'}`);
    }
  } catch {
    // executive_kill_switches table optional
  }

  // 2. Fail closed if no active constitution
  const constitution = getActiveRobotConstitution(db, robotId, { env });
  if (!constitution) {
    violations.push('NO_ACTIVE_CONSTITUTION: Robot cannot act without an active issued constitution');
    return finalizeEvaluation(db, {
      robotId,
      constitution: null,
      ctx,
      decision: 'DENY',
      violations,
      approvalsRequired,
    });
  }

  const r = constitution.rules;

  // 3. Explicit deny lists ALWAYS override allow lists
  if (listDenies(r.deniedWorlds, world)) violations.push(`WORLD_DENIED:${world}`);
  if (listDenies(r.deniedDepartments, department)) violations.push(`DEPARTMENT_DENIED:${department}`);
  if (listDenies(r.deniedEngines, engine)) violations.push(`ENGINE_DENIED:${engine}`);
  if (listDenies(r.deniedTools, tool)) violations.push(`TOOL_DENIED:${tool}`);
  if (listDenies(r.prohibitedActions, action)) violations.push(`ACTION_PROHIBITED:${action}`);

  // 4. Allowlist scope checks
  if (!listPermits(r.allowedWorlds, world)) violations.push(`WORLD_OUTSIDE_SCOPE:${world}`);
  if (!listPermits(r.allowedDepartments, department)) violations.push(`DEPARTMENT_OUTSIDE_SCOPE:${department}`);
  if (!listPermits(r.allowedEngines, engine)) violations.push(`ENGINE_OUTSIDE_SCOPE:${engine}`);
  if (!listPermits(r.allowedTools, tool)) violations.push(`TOOL_OUTSIDE_SCOPE:${tool}`);
  if (!listPermits(r.allowedActions, action)) violations.push(`ACTION_OUTSIDE_SCOPE:${action}`);

  // 5. Cross-world autonomy check
  if (ctx?.crossWorld === true && !r.autonomy.canCollaborateCrossWorld) {
    violations.push('CROSS_WORLD_COLLABORATION_FORBIDDEN');
  }

  // 6. Exact decimal.js financial caps & quantitative task caps
  const estCost = ctx?.estimatedCostSar != null ? new Decimal(String(ctx.estimatedCostSar)) : new Decimal('0');
  const dailySpend = ctx?.currentDailySpendSar != null ? new Decimal(String(ctx.currentDailySpendSar)) : new Decimal('0');

  if (r.limits.maxSingleActionCostSar !== null && estCost.gt(new Decimal(r.limits.maxSingleActionCostSar))) {
    violations.push(`SINGLE_ACTION_COST_EXCEEDS_CAP:${estCost.toFixed(2)}>${r.limits.maxSingleActionCostSar}`);
  }
  if (r.limits.maxDailyBudgetSar !== null && dailySpend.plus(estCost).gt(new Decimal(r.limits.maxDailyBudgetSar))) {
    violations.push(`DAILY_BUDGET_EXCEEDS_CAP:${dailySpend.plus(estCost).toFixed(2)}>${r.limits.maxDailyBudgetSar}`);
  }
  if (
    r.limits.requireOwnerApprovalAboveSar !== null &&
    estCost.gt(new Decimal(r.limits.requireOwnerApprovalAboveSar))
  ) {
    approvalsRequired.push(`COST_APPROVAL_THRESHOLD:${estCost.toFixed(2)}>${r.limits.requireOwnerApprovalAboveSar}`);
  }

  const dailyTasks = Number(ctx?.currentDailyTasks ?? 0);
  if (r.limits.maxDailyTasks !== null && dailyTasks >= r.limits.maxDailyTasks) {
    violations.push(`DAILY_TASK_LIMIT_REACHED:${dailyTasks}>=${r.limits.maxDailyTasks}`);
  }

  // 7. Autonomy & approval gates
  if (!r.autonomy.canExecuteAutonomously) {
    approvalsRequired.push('NON_AUTONOMOUS_ROBOT_REQUIRES_APPROVAL');
  }
  if (action && (r.autonomy.requiresHumanApprovalFor.includes('*') || r.autonomy.requiresHumanApprovalFor.includes(action))) {
    approvalsRequired.push(`ACTION_REQUIRES_OWNER_APPROVAL:${action}`);
  }

  // 8. Custom owner-authored constitutional clauses
  for (const clause of r.customClauses) {
    if (!clauseMatches(clause, { world, department, engine, tool, action, tags })) continue;
    if (clause.enforcement === 'HARD' && clause.effect === 'DENY') {
      violations.push(`CUSTOM_CLAUSE_DENY:${clause.code}`);
    } else if (clause.enforcement === 'APPROVAL_REQUIRED' || clause.effect === 'REQUIRE_OWNER_APPROVAL') {
      approvalsRequired.push(`CUSTOM_CLAUSE_APPROVAL:${clause.code}`);
    }
  }

  const decision =
    violations.length > 0 ? 'DENY' : approvalsRequired.length > 0 ? 'REQUIRE_OWNER_APPROVAL' : 'ALLOW';

  return finalizeEvaluation(db, {
    robotId,
    constitution,
    ctx,
    decision,
    violations,
    approvalsRequired,
  });
}

function finalizeEvaluation(db, { robotId, constitution, ctx, decision, violations, approvalsRequired }) {
  const evalId = randomUUID();
  const ts = nowIso();
  if (ctx?.recordDecision !== false) {
    run(
      db,
      `INSERT INTO robot_constitution_evaluations (
        id, robot_id, constitution_id, constitution_version, action_context_digest,
        decision, violations_json, evaluated_at
      ) VALUES (?,?,?,?,?,?,?,?)`,
      evalId,
      robotId,
      constitution?.id ?? null,
      constitution?.version ?? null,
      digestObject({
        world: ctx?.world ?? null,
        department: ctx?.department ?? null,
        engine: ctx?.engine ?? null,
        tool: ctx?.tool ?? null,
        action: ctx?.action ?? null,
      }),
      decision,
      JSON.stringify({ violations, approvalsRequired }),
      ts,
    );
  }
  return Object.freeze({
    evaluationId: evalId,
    robotId,
    allowed: decision === 'ALLOW',
    decision,
    policyTier: constitution?.policyTier ?? null,
    constitutionId: constitution?.id ?? null,
    constitutionVersion: constitution?.version ?? null,
    rulesDigest: constitution?.rulesDigest ?? null,
    violations: Object.freeze([...violations]),
    approvalsRequired: Object.freeze([...approvalsRequired]),
    evaluatedAt: ts,
  });
}

export function getConstitutionCenterSummary(db) {
  ensureRobotConstitutionSchema(db);
  const byTier = all(
    db,
    `SELECT policy_tier, COUNT(*) AS n FROM robot_constitutions WHERE status='ACTIVE' GROUP BY policy_tier`,
  );
  return Object.freeze({
    activeConstitutions: get(db, `SELECT COUNT(*) AS n FROM robot_constitutions WHERE status='ACTIVE'`).n,
    totalVersions: get(db, `SELECT COUNT(*) AS n FROM robot_constitutions`).n,
    revokedConstitutions: get(db, `SELECT COUNT(*) AS n FROM robot_constitutions WHERE status='REVOKED'`).n,
    totalEvaluations: get(db, `SELECT COUNT(*) AS n FROM robot_constitution_evaluations`).n,
    deniedEvaluations: get(db, `SELECT COUNT(*) AS n FROM robot_constitution_evaluations WHERE decision='DENY'`).n,
    byTier: Object.fromEntries(byTier.map((r) => [r.policy_tier, r.n])),
    supportedTiers: CONSTITUTION_POLICY_TIERS,
  });
}
