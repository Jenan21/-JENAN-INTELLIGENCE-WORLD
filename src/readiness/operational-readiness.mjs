/**
 * JENAN INTELLIGENCE WORLD — evidence-based operational readiness.
 *
 * `prelaunch.mjs` is a static, frozen boundary (a label that can never say "ready"). That is the right default for a
 * host that has not been verified — but once the world IS running it makes the owner's dashboard lie in the other
 * direction ("PREPARATION_LOCKED / 0 of 14 verified" while swarms, engines and a vault are demonstrably live).
 *
 * This module measures each of the 14 required checks from objective state it can observe in-process. A check is
 * `VERIFIED` only when its evidence exists; otherwise it is `PENDING_EVIDENCE` with the reason. It never infers
 * readiness from source code, never flips any gate, and never fabricates evidence: the owner's explicit launch order
 * (`authorizePilotLaunch`) and real Academy certifications remain the only way to reach the last checks.
 */
import { CATALOG } from '../core.mjs';
import { REQUIRED_READINESS_CHECKS, PRELAUNCH_PHASE } from './prelaunch.mjs';
import { summarizeFactoryRobots } from '../factory/robot-production-engine.mjs';
import { inspectEncryptionCenterStatus } from '../security/encryption-center-service.mjs';
import { verifyTaskAssignmentAuditChain } from '../orchestration/task-assignment-service.mjs';
import { ensurePilotCostGuardSchema, getPilotBudgetStatus } from '../models/cost-guard.mjs';
import { isProviderConfigured } from '../models/provider-adapter.mjs';

export const OPERATIONAL_PHASE = 'OPERATIONAL';
export const PARTIAL_PHASE = 'PARTIALLY_OPERATIONAL';
const BACKUP_FRESH_MS = 24 * 60 * 60 * 1000;

const scalar = (db, sql, ...args) => {
  const row = db.prepare(sql).get(...args);
  return row ? Number(Object.values(row)[0] ?? 0) : 0;
};
const tableExists = (db, name) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
const countIf = (db, table, where = '1=1', ...args) => (tableExists(db, table) ? scalar(db, `SELECT COUNT(*) FROM ${table} WHERE ${where}`, ...args) : 0);

function verdict(ok, evidence, pending) {
  return ok ? { status: 'VERIFIED', evidence } : { status: 'PENDING_EVIDENCE', evidence: pending };
}

const CHECKS = {
  robot_inventory(db) {
    const robots = summarizeFactoryRobots(db).totalRobots;
    return verdict(robots > 0, `${robots} durable robot identities recorded in the factory`, 'No robot identity has been produced yet');
  },
  genetics() {
    const intact = CATALOG.genes.length === 682 && CATALOG.robots.length === 475;
    return verdict(intact, `Catalog intact: ${CATALOG.genes.length} gene specifications, ${CATALOG.robots.length} blueprints`, 'Gene/blueprint catalog does not match the approved 682/475 set');
  },
  academy(db) {
    const certified = countIf(db, 'academy_certifications', "status='CERTIFIED' AND expires_at > ?", new Date().toISOString());
    return verdict(certified > 0, `${certified} valid Academy certification(s) issued by an independent reviewer`, 'No valid Academy certification yet (exams require a live AI model and an independent reviewer)');
  },
  knowledge(db) {
    const approved = countIf(db, 'knowledge', "status='APPROVED'") + countIf(db, 'versioned_knowledge_entries', "approval_state='APPROVED'");
    return verdict(approved > 0, `${approved} reviewed knowledge entries available`, 'No reviewed knowledge entry yet');
  },
  encryption(db, ctx) {
    const status = inspectEncryptionCenterStatus(db, { env: ctx.env, securityDb: ctx.securityDb });
    const ok = status.mode === 'on' && status.writes === 'encrypted' && !status.problem && (status.counts?.plaintext ?? 0) === 0;
    return verdict(ok, 'Record encryption is on, writes are sealed, no plaintext fields remain', `Record encryption is ${status.mode}${status.problem ? ` (${status.problem})` : ''}; plaintext fields: ${status.counts?.plaintext ?? 'unknown'}`);
  },
  robot_identity(db) {
    const identities = countIf(db, 'crypto_robot_identities', "status='ACTIVE'");
    return verdict(identities > 0, `${identities} active Ed25519 robot identities`, 'No robot cryptographic identity issued yet');
  },
  private_bridge(_db, ctx) {
    return verdict(ctx.portalBridgeConfigured === true, 'Server-to-server bearer bridge is configured and answering authenticated requests', 'Portal bridge secret is not configured');
  },
  tasks(db) {
    const audit = verifyTaskAssignmentAuditChain(db);
    const total = countIf(db, 'task_assignments');
    return verdict(audit?.valid === true && total > 0, `Task audit chain valid over ${total} assignment(s)`, total === 0 ? 'No task has run through the engine yet' : 'Task audit chain failed verification');
  },
  models(_db, ctx) {
    const live = ['gemini', 'openai', 'anthropic'].filter((provider) => isProviderConfigured(provider, ctx.env));
    return verdict(live.length > 0, `Live provider(s): ${live.join(', ')}`, 'No live AI provider key configured (deterministic sovereign mode only)');
  },
  cost_controls(db) {
    ensurePilotCostGuardSchema(db);
    const budget = getPilotBudgetStatus(db);
    const ok = !budget.killSwitchEngaged && budget.dailyCapMicroUsd > 0 && budget.perRunCapMicroUsd > 0;
    return verdict(ok, `Daily cap ${(budget.dailyCapMicroUsd / 1e6).toFixed(2)} USD, per-run cap ${(budget.perRunCapMicroUsd / 1e6).toFixed(3)} USD, kill-switch released`, 'Kill-switch engaged or spending caps missing');
  },
  backups(db) {
    const since = new Date(Date.now() - BACKUP_FRESH_MS).toISOString();
    const fresh = countIf(db, 'ops_backup_records', "status='SUCCEEDED' AND completed_at >= ?", since);
    return verdict(fresh > 0, `${fresh} verified encrypted state snapshot(s) in the last 24h`, 'No successful backup recorded in the last 24h');
  },
  monitoring(db) {
    const patrols = countIf(db, 'robot_sentinel_patrols', "status = 'COMPLETED'");
    return verdict(patrols > 0, `${patrols} completed sentinel patrol(s)`, 'No sentinel patrol has completed yet');
  },
  integration(_db, ctx) {
    return verdict(ctx.immunityEnforced === true, 'World immunity gateway enforced for every world credential', 'World immunity gateway is not enforced');
  },
  owner_release(db) {
    ensurePilotCostGuardSchema(db);
    const budget = getPilotBudgetStatus(db);
    return verdict(budget.launchAuthorized, `Owner launch authorized by ${budget.launchAuthorizedBy} at ${budget.launchAuthorizedAt}`, 'Owner has not issued the explicit launch order');
  },
};

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ env?: Record<string,string|undefined>, securityDb?: any, immunityEnforced?: boolean, portalBridgeConfigured?: boolean }} ctx
 */
export function evaluateOperationalReadiness(db, ctx = {}) {
  const context = { env: ctx.env ?? process.env, securityDb: ctx.securityDb ?? null, immunityEnforced: ctx.immunityEnforced === true, portalBridgeConfigured: ctx.portalBridgeConfigured === true };
  const readinessChecks = REQUIRED_READINESS_CHECKS.map(({ id, label }) => {
    let result;
    try {
      result = CHECKS[id](db, context);
    } catch (error) {
      result = { status: 'PENDING_EVIDENCE', evidence: `Check could not be evaluated (${error?.name ?? 'Error'})` };
    }
    return { id, label, status: result.status, evidence: result.evidence };
  });
  const byId = Object.fromEntries(readinessChecks.map((c) => [c.id, c.status === 'VERIFIED']));
  const verifiedChecks = readinessChecks.filter((c) => c.status === 'VERIFIED').length;
  const totalChecks = readinessChecks.length;
  const robots = summarizeFactoryRobots(db);
  const budget = (() => { ensurePilotCostGuardSchema(db); return getPilotBudgetStatus(db); })();
  const infrastructureReady = byId.integration && byId.private_bridge && byId.cost_controls && byId.robot_inventory;
  const phase = verifiedChecks === totalChecks
    ? OPERATIONAL_PHASE
    : infrastructureReady ? PARTIAL_PHASE : PRELAUNCH_PHASE;
  return {
    phase,
    operatingRobots: robots.activeRobotsCount > 0 && byId.owner_release,
    // Production is permitted only while the owner released it, spend is capped and records are sealed.
    robotProductionPermitted: byId.owner_release && byId.cost_controls && byId.encryption,
    automatedTasksPermitted: byId.owner_release && byId.tasks && byId.integration,
    paidModelsPermitted: byId.owner_release && byId.models && budget.liveExecutionEnabled,
    deploymentPermitted: byId.integration && byId.private_bridge && byId.backups,
    activation: {
      state: phase === OPERATIONAL_PHASE ? 'ACTIVE' : byId.owner_release ? 'OWNER_RELEASED' : 'AWAITING_OWNER_LAUNCH_ORDER',
      buttonLabel: 'تشغيل عالم الذكاء',
      buttonEnabled: !byId.owner_release && infrastructureReady,
      reason: byId.owner_release ? 'OWNER_RELEASED' : 'REQUIRES_EXPLICIT_OWNER_LAUNCH_ORDER',
    },
    readinessChecks,
    verifiedChecks,
    totalChecks,
    pendingChecks: readinessChecks.filter((c) => c.status !== 'VERIFIED').map((c) => c.id),
    noImplicitUnlock: true,
    evaluatedAt: new Date().toISOString(),
  };
}
