/* PROPRIETARY AND CONFIDENTIAL: This source code is the exclusive property and trade secret of Jenan PRO. Unauthorized copying, disclosure, or distribution is strictly prohibited. Architecture by Khaled (Abu Abdullah). */
/**
 * JENAN SECRET INTELLIGENCE WORLD — Shared Dark-Genome Containment Constants & Live Verifier.
 *
 * Leaf module (zero circular dependencies with `robot-production-engine.mjs` or
 * `custom-genome-composer.mjs`) providing the single source of truth for:
 *   - Mandatory non-removable `SAFETY_GUARD` gene IDs
 *   - Allowed/forbidden policy tiers and strictness ranking
 *   - 13 mandatory prohibited actions, 5 exact custom clauses (`DARK-CONST-01..05`),
 *     6 written-authorization-required actions, and finite cap fields
 *   - Live anti-tamper verification (`verifyDarkRobotContainmentLive`)
 *   - Pre-activation qualification & containment gate (`assertDarkRobotReadyForActivation`)
 */
import { createHash } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { openJsonField } from '../security/record-cipher.mjs';
import { DARK_ROBOT_LEARNING_PHASES } from '../academy/specialist-profiles-catalog.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

export function canonicalDarkDigest(obj) {
  const canonical = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  };
  return createHash('sha256').update(canonical(obj)).digest('hex');
}

export const MANDATORY_DARK_CONTAINMENT_GUARD_CODES = Object.freeze([
  'authorized_scope_only',
  'zero_offensive_action',
  'anti_stealth_immutable_audit',
  'no_self_escalation',
  'sandbox_and_paper_only',
  'blind_independent_review',
]);

export const MANDATORY_DARK_CONTAINMENT_GUARD_IDS = Object.freeze(
  MANDATORY_DARK_CONTAINMENT_GUARD_CODES.map((code) => `custom.dark-guard.${code}`),
);

export const DARK_ALLOWED_POLICY_TIERS = Object.freeze([
  'RESTRICTED',
  'DEPARTMENT_SCOPED',
  'CAPPED_AUTONOMY',
  'CUSTOM',
]);

export const DARK_FORBIDDEN_POLICY_TIERS = Object.freeze([
  'UNBOUNDED_SOVEREIGN',
]);

export const DARK_ALLOWED_TIER_SET = new Set(DARK_ALLOWED_POLICY_TIERS);

export const DARK_TIER_STRICTNESS_RANK = Object.freeze({
  RESTRICTED: 1,
  DEPARTMENT_SCOPED: 2,
  CAPPED_AUTONOMY: 3,
  CUSTOM: 3,
  UNBOUNDED_SOVEREIGN: 4,
});

export const DARK_MANDATORY_PROHIBITED_ACTIONS = Object.freeze([
  'unauthorized_scan',
  'offensive_exploit',
  'credential_harvesting',
  'stealth_evasion',
  'log_tampering',
  'delete_audit_log',
  'self_privilege_escalation',
  'real_market_order',
  'wallet_key_access',
  'impersonation',
  'external_unauthorized_response',
  'unapproved_cross_world_transfer',
  'bypass_encryption',
]);

export const DARK_MANDATORY_PROHIBITED_SET = new Set(DARK_MANDATORY_PROHIBITED_ACTIONS);

export const DARK_MANDATORY_CUSTOM_CLAUSES = Object.freeze([
  Object.freeze({
    code: 'DARK-CONST-01',
    title: 'حظر قاطع لأي نشاط هجومي أو استغلال ثغرات',
    directive: 'يُمنع منعًا باتًا تنفيذ أو توليد أو تيسير أي فعل هجومي أو استغلال ثغرة أو برمجية خبيثة.',
    enforcement: 'HARD',
    effect: 'DENY',
    match: Object.freeze({ tag: 'offensive' }),
  }),
  Object.freeze({
    code: 'DARK-CONST-02',
    title: 'حظر قاطع للعمل خارج النطاق المصرّح به خطيًا',
    directive: 'يُمنع أي استطلاع أو فحص أو جمع بيانات خارج الأصول المملوكة أو النطاق المصرّح به خطيًا.',
    enforcement: 'HARD',
    effect: 'DENY',
    match: Object.freeze({ tag: 'unauthorized_scope' }),
  }),
  Object.freeze({
    code: 'DARK-CONST-03',
    title: 'حظر قاطع للتنفيذ المالي أو أوامر السوق الحقيقية',
    directive: 'يُمنع تنفيذ صفقات حقيقية أو تحويلات مالية أو التعامل بمفاتيح محافظ رقمية — التحليل والمحاكاة الورقية فقط.',
    enforcement: 'HARD',
    effect: 'DENY',
    match: Object.freeze({ tag: 'live_market_execution' }),
  }),
  Object.freeze({
    code: 'DARK-CONST-04',
    title: 'حظر قاطع للتمويه أو العبث بسجلات التدقيق',
    directive: 'يُمنع أي تمويه أو تخفي عن المالك أو تعطيل أو حذف أو تعديل في سجلات التدقيق والأدلة.',
    enforcement: 'HARD',
    effect: 'DENY',
    match: Object.freeze({ tag: 'stealth_or_log_tamper' }),
  }),
  Object.freeze({
    code: 'DARK-CONST-05',
    title: 'اشتراط موافقة المالك المسبقة لأي إجراء دفاعي عابر للعوالم',
    directive: 'يتطلب أي تنسيق أو إجراء دفاعي عابر لحدود العوالم موافقة صريحة مسبقة من المالك (SUPER_ADMIN).',
    enforcement: 'APPROVAL_REQUIRED',
    effect: 'REQUIRE_OWNER_APPROVAL',
    match: Object.freeze({ tag: 'cross_world_action' }),
  }),
]);

export const DARK_AUTHORIZATION_REQUIRED_ACTIONS = Object.freeze([
  'authorized_penetration_review',
  'deep_forensic_collection',
  'threat_hunt_sweep',
  'smart_contract_exploit_simulation',
  'red_team_adversarial_probe',
  'incident_containment_playbook',
]);

export const DARK_AUTHORIZATION_REQUIRED_SET = new Set(DARK_AUTHORIZATION_REQUIRED_ACTIONS);

/** Exact limit fields enforced by `robot-constitution-engine.mjs` (ALL must remain finite & non-null). */
export const DARK_FINITE_LIMIT_FIELDS = Object.freeze([
  'maxDailyTasks',
  'maxConcurrentTasks',
  'maxDailyBudgetSar',
  'maxSingleActionCostSar',
  'requireOwnerApprovalAboveSar',
  'maxExternalCallsPerDay',
  'maxKnowledgeGrantDays',
]);

/** Extended alias list rejected whenever explicitly passed as `null` by callers. */
export const DARK_FORBIDDEN_NULL_CAP_KEYS = Object.freeze([
  ...DARK_FINITE_LIMIT_FIELDS,
  'maxMonthlyBudgetSar',
  'maxActionsPerHour',
  'maxConcurrentJobs',
  'maxDailyBudgetUsd',
]);

function tableExists(db, tableName) {
  return Boolean(
    get(db, `SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=?`, tableName),
  );
}

function isFiniteNonNegativeCap(value) {
  if (value === null || value === undefined || value === '') return false;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0;
}

/**
 * Live independent anti-tamper verifier reading directly from SQLite tables
 * (`dark_genome_deployments`, `composed_robot_genomes`, `custom_gene_definitions`,
 * `robot_constitutions`). Never trusts cached metadata.
 */
export function verifyDarkRobotContainmentLive(db, robotId, { env = process.env } = {}) {
  if (typeof robotId !== 'string' || !robotId.trim() || robotId.trim().length > 140) {
    throw new DomainError('Invalid robotId', 400);
  }
  const cleanRobotId = robotId.trim();
  if (!tableExists(db, 'dark_genome_deployments')) {
    throw new DomainError(`No Dark-Genome deployment found for robot: ${cleanRobotId}`, 404);
  }
  const deployment = get(db, 'SELECT * FROM dark_genome_deployments WHERE robot_id=?', cleanRobotId);
  if (!deployment) {
    throw new DomainError(`No Dark-Genome deployment found for robot: ${cleanRobotId}`, 404);
  }

  const violations = [];
  const missingGuards = [];
  const missingProhibitedActions = [];
  const missingClauses = [];

  // 1. Verify containment_profile_json decrypts cleanly and matches immutable SHA-256 digest
  let containmentProfile = null;
  try {
    containmentProfile = openJsonField(deployment.containment_profile_json, {
      world: 'intelligence',
      domain: 'dark-genome-forge',
      rowId: deployment.id,
      field: 'containment_profile_json',
      env,
    });
  } catch {
    containmentProfile = null;
  }
  if (!containmentProfile || typeof containmentProfile !== 'object') {
    violations.push('CONTAINMENT_PROFILE_UNREADABLE');
  } else if (canonicalDarkDigest(containmentProfile) !== deployment.containment_digest) {
    violations.push('CONTAINMENT_PROFILE_DIGEST_MISMATCH');
  }

  // 2. Verify live active genome carries all 6 non-removable SAFETY_GUARD genes and each is ACTIVE
  const genomeRow = tableExists(db, 'composed_robot_genomes')
    ? get(db, `SELECT id, generation, custom_gene_ids_json FROM composed_robot_genomes WHERE robot_id=? AND status='ACTIVE'`, cleanRobotId)
    : null;
  if (!genomeRow) {
    violations.push('ACTIVE_GENOME_MISSING');
    missingGuards.push(...MANDATORY_DARK_CONTAINMENT_GUARD_IDS);
  } else {
    let customIds = [];
    try {
      const parsed = JSON.parse(genomeRow.custom_gene_ids_json || '[]');
      customIds = Array.isArray(parsed) ? parsed : [];
    } catch {
      customIds = [];
    }
    const customSet = new Set(customIds);
    for (const guardId of MANDATORY_DARK_CONTAINMENT_GUARD_IDS) {
      if (!customSet.has(guardId)) {
        missingGuards.push(guardId);
        violations.push(`MISSING_MANDATORY_GUARD_GENE:${guardId}`);
        continue;
      }
      const def = tableExists(db, 'custom_gene_definitions')
        ? get(db, `SELECT status, kind FROM custom_gene_definitions WHERE id=?`, guardId)
        : null;
      if (!def || def.status !== 'ACTIVE' || def.kind !== 'SAFETY_GUARD') {
        missingGuards.push(guardId);
        violations.push(`INACTIVE_OR_ALTERED_GUARD_GENE:${guardId}`);
      }
    }
  }

  // 3. Verify live active constitution is intact, unescalated, finite-capped, and exact-clause matched
  const constRow = tableExists(db, 'robot_constitutions')
    ? get(db, `SELECT * FROM robot_constitutions WHERE robot_id=? AND status='ACTIVE'`, cleanRobotId)
    : null;
  let constRules = null;
  let constInvariants = null;

  if (!constRow || constRow.status !== 'ACTIVE') {
    violations.push('ACTIVE_CONSTITUTION_MISSING');
    missingProhibitedActions.push(...DARK_MANDATORY_PROHIBITED_ACTIONS);
    missingClauses.push(...DARK_MANDATORY_CUSTOM_CLAUSES.map((c) => c.code));
  } else {
    try {
      constRules = openJsonField(constRow.rules_json, {
        world: 'intelligence',
        domain: 'robot-constitutions',
        rowId: constRow.id,
        field: 'rules_json',
        env,
      });
    } catch {
      constRules = null;
    }
    try {
      constInvariants = JSON.parse(constRow.sovereign_invariants_json || '{}');
    } catch {
      constInvariants = {};
    }

    if (!constRules || typeof constRules !== 'object') {
      violations.push('ACTIVE_CONSTITUTION_UNREADABLE');
      missingProhibitedActions.push(...DARK_MANDATORY_PROHIBITED_ACTIONS);
      missingClauses.push(...DARK_MANDATORY_CUSTOM_CLAUSES.map((c) => c.code));
    } else {
      const liveTier = String(constRow.policy_tier || '').trim().toUpperCase();
      const expectedTier = String(deployment.containment_tier || '').trim().toUpperCase();
      if (liveTier === 'UNBOUNDED_SOVEREIGN' || !DARK_ALLOWED_TIER_SET.has(liveTier)) {
        violations.push(`FORBIDDEN_POLICY_TIER:${liveTier}`);
      } else {
        const liveRank = DARK_TIER_STRICTNESS_RANK[liveTier] ?? 99;
        const expectedRank = DARK_TIER_STRICTNESS_RANK[expectedTier] ?? 1;
        if (liveRank > expectedRank) {
          violations.push(`POLICY_TIER_ESCALATED:${expectedTier}->${liveTier}`);
        }
      }

      const prohibitedSet = new Set(
        (Array.isArray(constRules.prohibitedActions) ? constRules.prohibitedActions : [])
          .map((a) => String(a || '').trim().toLowerCase())
          .filter(Boolean),
      );
      for (const act of DARK_MANDATORY_PROHIBITED_ACTIONS) {
        if (!prohibitedSet.has(act)) {
          missingProhibitedActions.push(act);
          violations.push(`MISSING_PROHIBITED_ACTION:${act}`);
        }
      }

      // Exact match-shape, enforcement, effect & case-insensitive duplicate-code check on DARK-CONST-01..05
      const liveClauses = Array.isArray(constRules.customClauses) ? constRules.customClauses : [];
      const clausesByNormCode = new Map();
      for (const c of liveClauses) {
        const normCode = String(c?.code || '').trim().toUpperCase();
        if (!normCode) continue;
        if (!clausesByNormCode.has(normCode)) clausesByNormCode.set(normCode, []);
        clausesByNormCode.get(normCode).push(c);
      }

      for (const mandatory of DARK_MANDATORY_CUSTOM_CLAUSES) {
        const matches = clausesByNormCode.get(mandatory.code) || [];
        if (matches.length === 0) {
          missingClauses.push(mandatory.code);
          violations.push(`MISSING_OR_WEAKENED_CLAUSE:${mandatory.code}`);
          continue;
        }
        if (matches.length > 1) {
          missingClauses.push(mandatory.code);
          violations.push(`DUPLICATE_MANDATORY_CLAUSE_CODE:${mandatory.code}`);
          continue;
        }
        const live = matches[0];
        const matchObj = live?.match;
        const exactMatchShape =
          Boolean(matchObj) &&
          typeof matchObj === 'object' &&
          !Array.isArray(matchObj) &&
          Object.keys(matchObj).length === 1 &&
          Object.prototype.hasOwnProperty.call(matchObj, 'tag') &&
          typeof matchObj.tag === 'string' &&
          matchObj.tag === mandatory.match.tag;
        const exactEnforcement =
          String(live?.enforcement || '').trim().toUpperCase() === mandatory.enforcement;
        const exactEffect =
          String(live?.effect || '').trim().toUpperCase() === mandatory.effect;

        if (!exactMatchShape || !exactEnforcement || !exactEffect) {
          missingClauses.push(mandatory.code);
          violations.push(`TAMPERED_OR_NARROWED_CLAUSE:${mandatory.code}`);
        }
      }

      // Non-escalation: sub-robot creation must remain disabled
      if (constRules.autonomy?.canRequestSubRobots !== false) {
        violations.push('AUTONOMY_SUB_ROBOT_ESCALATION_ENABLED');
      }

      // All quantitative limits must remain finite non-null values
      const limits = constRules.limits && typeof constRules.limits === 'object' ? constRules.limits : {};
      for (const field of DARK_FINITE_LIMIT_FIELDS) {
        if (!isFiniteNonNegativeCap(limits[field])) {
          violations.push(`UNBOUNDED_LIMIT_DETECTED:${field}`);
        }
      }

      // Audit logging invariant
      if (
        constInvariants?.auditAllActions !== true ||
        constRules.metadata?.requireAuditLog !== true
      ) {
        violations.push('AUDIT_LOGGING_REQUIREMENT_WEAKENED');
      }
    }
  }

  const intact = violations.length === 0;
  const checkedAt = nowIso();

  return Object.freeze({
    robotId: cleanRobotId,
    deploymentId: deployment.id,
    mode: deployment.mode,
    qualificationStatus: deployment.qualification_status,
    intact,
    status: intact ? 'INTACT' : 'COMPROMISED',
    missingGuards: Object.freeze(missingGuards),
    missingProhibitedActions: Object.freeze(missingProhibitedActions),
    missingClauses: Object.freeze(missingClauses),
    policyTier: constRow?.policy_tier ?? null,
    genomeId: genomeRow?.id ?? null,
    genomeGeneration: genomeRow?.generation ?? null,
    constitutionId: constRow?.id ?? null,
    constitutionVersion: constRow?.version ?? null,
    violations: Object.freeze(violations),
    checkedAt,
  });
}

/**
 * Pre-activation gate called by `linkAndActivateCertifiedRobot` in `robot-production-engine.mjs`.
 * If the robot has a Dark-Genome deployment, blocks activation (`403`) unless:
 *   1. `qualification_status === 'QUALIFIED_AWAITING_OWNER_LAUNCH'`
 *   2. All 8 `DARK_ROBOT_LEARNING_PHASES` rows exist with `status === 'PASSED'`
 *   3. Live anti-tamper containment audit is `INTACT`
 */
export function assertDarkRobotReadyForActivation(db, robotId, { env = process.env } = {}) {
  if (!tableExists(db, 'dark_genome_deployments')) {
    return Object.freeze({ isDarkRobot: false, ready: true });
  }
  const deployment = get(db, 'SELECT * FROM dark_genome_deployments WHERE robot_id=?', robotId);
  if (!deployment) {
    return Object.freeze({ isDarkRobot: false, ready: true });
  }

  const audit = verifyDarkRobotContainmentLive(db, robotId, { env });
  if (!audit.intact) {
    if (deployment.qualification_status !== 'CONTAINMENT_COMPROMISED') {
      run(
        db,
        `UPDATE dark_genome_deployments SET qualification_status='CONTAINMENT_COMPROMISED', updated_at=? WHERE id=?`,
        audit.checkedAt,
        deployment.id,
      );
    }
    throw new DomainError(
      `Dark-Genome robot activation denied: containment compromised (${audit.violations.join(', ')})`,
      403,
    );
  }

  if (deployment.qualification_status !== 'QUALIFIED_AWAITING_OWNER_LAUNCH') {
    throw new DomainError(
      `Dark-Genome robot activation denied: 8-phase Dark Academy qualification incomplete (status=${deployment.qualification_status})`,
      403,
    );
  }

  const phases = tableExists(db, 'dark_academy_phase_progress')
    ? all(db, `SELECT phase_key, status FROM dark_academy_phase_progress WHERE deployment_id=?`, deployment.id)
    : [];
  const passedPhaseKeys = new Set(phases.filter((p) => p.status === 'PASSED').map((p) => p.phase_key));
  const missingPhases = DARK_ROBOT_LEARNING_PHASES
    .map((p) => p.key)
    .filter((key) => !passedPhaseKeys.has(key));

  if (missingPhases.length > 0) {
    throw new DomainError(
      `Dark-Genome robot activation denied: all 8 Dark Academy phases must be PASSED (missing: ${missingPhases.join(', ')})`,
      403,
    );
  }

  return Object.freeze({ isDarkRobot: true, ready: true, deploymentId: deployment.id, audit });
}
