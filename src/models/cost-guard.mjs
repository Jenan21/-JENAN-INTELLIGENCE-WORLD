/**
 * JENAN INTELLIGENCE WORLD — Atomic Cost Guard, Spend Ledger & Kill-Switch.
 *
 * Enforces hard per-run and UTC-daily micro-USD spend caps in SQLite BEFORE
 * any outbound LLM provider request is dispatched, preventing concurrent cap
 * bypasses and runaway costs. Defaults to the lowest-cost approved provider
 * (Google Gemini) with live execution disabled until explicitly enabled by
 * SUPER_ADMIN.
 */
import { createHash, randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';

export const APPROVED_LOWEST_COST_PROVIDER = 'gemini';
export const EXPLICIT_LAUNCH_PHRASES = Object.freeze([
  'أمر انطلاق صريح',
  'EXPLICIT_OWNER_LAUNCH_ORDER',
]);

export const DEFAULT_BUDGET_CONFIG = Object.freeze({
  approvedProvider: APPROVED_LOWEST_COST_PROVIDER,
  dailyCapMicroUsd: 5_000_000,   // $5.00 / UTC day
  perRunCapMicroUsd: 250_000,    // $0.25 / run
  maxOutputTokens: 4096,
  killSwitchEngaged: false,
  liveExecutionEnabled: false,
  launchAuthorized: false,
});

export const PROVIDER_PRICING_CATALOG = Object.freeze([
  Object.freeze({
    provider: 'gemini',
    modelKey: 'gemini-2.5-flash-lite',
    displayName: 'Google Gemini 2.5 Flash-Lite (الأقل تكلفة)',
    tier: 'ULTRA_LOW_COST',
    inputCostPerMillionMicroUsd: 100_000,    // $0.10 / 1M tokens
    outputCostPerMillionMicroUsd: 400_000,   // $0.40 / 1M tokens
    qualityScore: 86,
    averageLatencyMs: 650,
    capabilities: Object.freeze(['arabic', 'json', 'operations', 'triage', 'audit', 'analysis']),
    approvedAsPrimary: true,
  }),
  Object.freeze({
    provider: 'gemini',
    modelKey: 'gemini-2.5-flash',
    displayName: 'Google Gemini 2.5 Flash (متوازن منخفض التكلفة)',
    tier: 'LOW_COST_REASONING',
    inputCostPerMillionMicroUsd: 300_000,    // $0.30 / 1M tokens
    outputCostPerMillionMicroUsd: 2_500_000, // $2.50 / 1M tokens
    qualityScore: 93,
    averageLatencyMs: 1100,
    capabilities: Object.freeze(['arabic', 'json', 'commercial', 'security', 'operations', 'audit', 'analysis']),
    approvedAsPrimary: true,
  }),
  Object.freeze({
    provider: 'gemini',
    modelKey: 'gemini-2.5-pro',
    displayName: 'Google Gemini 2.5 Pro (أعلى خبرة وكفاءة — نخبة التسويق والإعلان)',
    tier: 'ELITE_REASONING',
    inputCostPerMillionMicroUsd: 1_250_000,  // $1.25 / 1M tokens
    outputCostPerMillionMicroUsd: 10_000_000,// $10.00 / 1M tokens
    qualityScore: 98,
    averageLatencyMs: 2200,
    capabilities: Object.freeze([
      'arabic', 'json', 'marketing', 'advertising', 'creative',
      'copywriting', 'growth', 'commercial', 'security', 'analysis',
    ]),
    approvedAsPrimary: true,
  }),
  Object.freeze({
    provider: 'openai',
    modelKey: 'gpt-4.1-mini',
    displayName: 'OpenAI GPT-4.1 Mini (احتياطي معطّل)',
    tier: 'STANDBY_DISABLED',
    inputCostPerMillionMicroUsd: 400_000,    // $0.40 / 1M tokens
    outputCostPerMillionMicroUsd: 1_600_000, // $1.60 / 1M tokens
    qualityScore: 91,
    averageLatencyMs: 1200,
    capabilities: Object.freeze(['arabic', 'json', 'commercial', 'security', 'operations']),
    approvedAsPrimary: false,
  }),
  Object.freeze({
    provider: 'sovereign_deterministic',
    modelKey: 'jenan-deterministic-v1',
    displayName: 'محرك جنان السيادي الحتمي (0 تكلفة • بدون API خارجي • يعمل فوراً)',
    tier: 'SOVEREIGN_ZERO_COST',
    inputCostPerMillionMicroUsd: 0,
    outputCostPerMillionMicroUsd: 0,
    qualityScore: 88,
    averageLatencyMs: 5,
    capabilities: Object.freeze([
      'arabic', 'english', 'json', 'commercial', 'security', 'operations',
      'triage', 'audit', 'analysis', 'stores', 'programs', 'software', 'maps',
    ]),
    approvedAsPrimary: true,
  }),
  Object.freeze({
    provider: 'sovereign_local',
    modelKey: 'qwen2.5:7b-instruct',
    displayName: 'نموذج جنان السيادي المحلي — Qwen 2.5 7B (Ollama/vLLM • 0 تكلفة)',
    tier: 'SOVEREIGN_LOCAL_LLM',
    inputCostPerMillionMicroUsd: 0,
    outputCostPerMillionMicroUsd: 0,
    qualityScore: 92,
    averageLatencyMs: 900,
    capabilities: Object.freeze([
      'arabic', 'english', 'json', 'commercial', 'security', 'operations',
      'marketing', 'creative', 'audit', 'analysis', 'stores', 'programs', 'software', 'maps',
    ]),
    approvedAsPrimary: true,
  }),
  Object.freeze({
    provider: 'sovereign_local',
    modelKey: 'qwen2.5:14b-instruct',
    displayName: 'نموذج جنان السيادي المحلي — Qwen 2.5 14B (Ollama/vLLM • 0 تكلفة)',
    tier: 'SOVEREIGN_LOCAL_LLM',
    inputCostPerMillionMicroUsd: 0,
    outputCostPerMillionMicroUsd: 0,
    qualityScore: 95,
    averageLatencyMs: 1400,
    capabilities: Object.freeze([
      'arabic', 'english', 'json', 'commercial', 'security', 'operations',
      'marketing', 'advertising', 'creative', 'copywriting', 'audit', 'analysis',
      'stores', 'programs', 'software', 'maps',
    ]),
    approvedAsPrimary: true,
  }),
  Object.freeze({
    provider: 'anthropic',
    modelKey: 'claude-haiku-4-5',
    displayName: 'Anthropic Claude Haiku 4.5 (احتياطي معطّل)',
    tier: 'STANDBY_DISABLED',
    inputCostPerMillionMicroUsd: 1_000_000,  // $1.00 / 1M tokens
    outputCostPerMillionMicroUsd: 5_000_000, // $5.00 / 1M tokens
    qualityScore: 93,
    averageLatencyMs: 1300,
    capabilities: Object.freeze(['arabic', 'json', 'commercial', 'security', 'operations']),
    approvedAsPrimary: false,
  }),
]);

const PRICING_BY_KEY = new Map(
  PROVIDER_PRICING_CATALOG.map((item) => [`${item.provider}:${item.modelKey}`, item]),
);

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

function transact(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function requireSuperAdmin(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required', 403);
  }
}

export function lookupModelPricing(provider, modelKey) {
  return PRICING_BY_KEY.get(`${provider}:${modelKey}`) ?? null;
}

/** Exact integer micro-USD cost calculation (ceiling to never under-reserve). */
export function calculateCostMicroUsd(provider, modelKey, inputTokens, outputTokens) {
  if (!Number.isSafeInteger(inputTokens) || inputTokens < 0) {
    throw new DomainError('Invalid inputTokens');
  }
  if (!Number.isSafeInteger(outputTokens) || outputTokens < 0) {
    throw new DomainError('Invalid outputTokens');
  }
  const pricing = lookupModelPricing(provider, modelKey);
  if (!pricing) throw new DomainError(`Unregistered model pricing: ${provider}/${modelKey}`, 404);
  const numerator =
    inputTokens * pricing.inputCostPerMillionMicroUsd +
    outputTokens * pricing.outputCostPerMillionMicroUsd;
  const microUsd = Math.ceil(numerator / 1_000_000);
  if (!Number.isSafeInteger(microUsd) || microUsd < 0) {
    throw new DomainError('Cost calculation overflow');
  }
  return microUsd;
}

export function ensurePilotCostGuardSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_budget_config (
      id TEXT PRIMARY KEY CHECK(id = 'default'),
      approved_provider TEXT NOT NULL CHECK(approved_provider IN ('sovereign_deterministic','sovereign_local','gemini','openai','anthropic')),
      daily_cap_micro_usd INTEGER NOT NULL CHECK(daily_cap_micro_usd BETWEEN 10000 AND 500000000),
      per_run_cap_micro_usd INTEGER NOT NULL CHECK(per_run_cap_micro_usd BETWEEN 1000 AND 50000000),
      max_output_tokens INTEGER NOT NULL CHECK(max_output_tokens BETWEEN 128 AND 8192),
      kill_switch_engaged INTEGER NOT NULL DEFAULT 0 CHECK(kill_switch_engaged IN (0,1)),
      kill_switch_reason TEXT,
      live_execution_enabled INTEGER NOT NULL DEFAULT 0 CHECK(live_execution_enabled IN (0,1)),
      intelligence_center_entered_at TEXT,
      intelligence_center_entered_by TEXT,
      launch_authorized INTEGER NOT NULL DEFAULT 0 CHECK(launch_authorized IN (0,1)),
      launch_authorized_by TEXT,
      launch_authorized_at TEXT,
      launch_command_digest TEXT,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const tableDef = get(
    db,
    "SELECT sql FROM sqlite_master WHERE type='table' AND name='pilot_budget_config'",
  );
  if (tableDef?.sql && !tableDef.sql.includes('sovereign_deterministic')) {
    transact(db, () => {
      db.exec(`
        ALTER TABLE pilot_budget_config RENAME TO pilot_budget_config_legacy;
        CREATE TABLE pilot_budget_config (
          id TEXT PRIMARY KEY CHECK(id = 'default'),
          approved_provider TEXT NOT NULL CHECK(approved_provider IN ('sovereign_deterministic','sovereign_local','gemini','openai','anthropic')),
          daily_cap_micro_usd INTEGER NOT NULL CHECK(daily_cap_micro_usd BETWEEN 10000 AND 500000000),
          per_run_cap_micro_usd INTEGER NOT NULL CHECK(per_run_cap_micro_usd BETWEEN 1000 AND 50000000),
          max_output_tokens INTEGER NOT NULL CHECK(max_output_tokens BETWEEN 128 AND 8192),
          kill_switch_engaged INTEGER NOT NULL DEFAULT 0 CHECK(kill_switch_engaged IN (0,1)),
          kill_switch_reason TEXT,
          live_execution_enabled INTEGER NOT NULL DEFAULT 0 CHECK(live_execution_enabled IN (0,1)),
          intelligence_center_entered_at TEXT,
          intelligence_center_entered_by TEXT,
          launch_authorized INTEGER NOT NULL DEFAULT 0 CHECK(launch_authorized IN (0,1)),
          launch_authorized_by TEXT,
          launch_authorized_at TEXT,
          launch_command_digest TEXT,
          updated_by TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO pilot_budget_config SELECT * FROM pilot_budget_config_legacy;
        DROP TABLE pilot_budget_config_legacy;
      `);
    });
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_spend_ledger (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL UNIQUE,
      utc_day TEXT NOT NULL,
      slot_key TEXT NOT NULL,
      provider TEXT NOT NULL,
      model_key TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('RESERVED','SETTLED','RELEASED')),
      reserved_micro_usd INTEGER NOT NULL CHECK(reserved_micro_usd >= 0),
      settled_micro_usd INTEGER NOT NULL DEFAULT 0 CHECK(settled_micro_usd >= 0),
      input_tokens INTEGER NOT NULL DEFAULT 0 CHECK(input_tokens >= 0),
      output_tokens INTEGER NOT NULL DEFAULT 0 CHECK(output_tokens >= 0),
      created_at TEXT NOT NULL,
      settled_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pilot_spend_day ON pilot_spend_ledger(utc_day, status);
    CREATE TABLE IF NOT EXISTS pilot_budget_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      event TEXT NOT NULL,
      metadata TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  // Non-destructive column upgrade for pre-existing local SQLite databases.
  const existingCols = new Set(db.prepare('PRAGMA table_info(pilot_budget_config)').all().map((c) => c.name));
  const upgrades = [
    ['intelligence_center_entered_at', 'TEXT'],
    ['intelligence_center_entered_by', 'TEXT'],
    ['launch_authorized', 'INTEGER NOT NULL DEFAULT 0'],
    ['launch_authorized_by', 'TEXT'],
    ['launch_authorized_at', 'TEXT'],
    ['launch_command_digest', 'TEXT'],
  ];
  for (const [col, def] of upgrades) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE pilot_budget_config ADD COLUMN ${col} ${def}`);
    }
  }
}

function readRawConfig(db) {
  const row = get(db, "SELECT * FROM pilot_budget_config WHERE id='default'");
  if (row) return row;
  return {
    id: 'default',
    approved_provider: DEFAULT_BUDGET_CONFIG.approvedProvider,
    daily_cap_micro_usd: DEFAULT_BUDGET_CONFIG.dailyCapMicroUsd,
    per_run_cap_micro_usd: DEFAULT_BUDGET_CONFIG.perRunCapMicroUsd,
    max_output_tokens: DEFAULT_BUDGET_CONFIG.maxOutputTokens,
    kill_switch_engaged: DEFAULT_BUDGET_CONFIG.killSwitchEngaged ? 1 : 0,
    kill_switch_reason: null,
    live_execution_enabled: DEFAULT_BUDGET_CONFIG.liveExecutionEnabled ? 1 : 0,
    intelligence_center_entered_at: null,
    intelligence_center_entered_by: null,
    launch_authorized: 0,
    launch_authorized_by: null,
    launch_authorized_at: null,
    launch_command_digest: null,
    updated_by: 'system:default',
    updated_at: null,
  };
}

function ensureConfigRow(db, actorId = 'system:default') {
  const existing = get(db, "SELECT * FROM pilot_budget_config WHERE id='default'");
  if (existing) return existing;
  const at = nowIso();
  run(
    db,
    `INSERT INTO pilot_budget_config
      (id,approved_provider,daily_cap_micro_usd,per_run_cap_micro_usd,max_output_tokens,
       kill_switch_engaged,kill_switch_reason,live_execution_enabled,
       intelligence_center_entered_at,intelligence_center_entered_by,
       launch_authorized,launch_authorized_by,launch_authorized_at,launch_command_digest,
       updated_by,updated_at)
     VALUES('default',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    DEFAULT_BUDGET_CONFIG.approvedProvider,
    DEFAULT_BUDGET_CONFIG.dailyCapMicroUsd,
    DEFAULT_BUDGET_CONFIG.perRunCapMicroUsd,
    DEFAULT_BUDGET_CONFIG.maxOutputTokens,
    0,
    null,
    0,
    null,
    null,
    0,
    null,
    null,
    null,
    actorId,
    at,
  );
  return get(db, "SELECT * FROM pilot_budget_config WHERE id='default'");
}

export function getPilotBudgetStatus(db, day = utcDay()) {
  const cfg = readRawConfig(db);
  const spendRow = get(
    db,
    `SELECT
       COALESCE(SUM(CASE WHEN status='SETTLED' THEN settled_micro_usd ELSE 0 END), 0) AS settled,
       COALESCE(SUM(CASE WHEN status='RESERVED' THEN reserved_micro_usd ELSE 0 END), 0) AS reserved,
       COUNT(CASE WHEN status='SETTLED' THEN 1 END) AS settled_count
     FROM pilot_spend_ledger WHERE utc_day=?`,
    day,
  );
  const allTimeRow = get(
    db,
    `SELECT
       COALESCE(SUM(CASE WHEN status='SETTLED' THEN settled_micro_usd ELSE 0 END), 0) AS total_spent,
       COUNT(CASE WHEN status='SETTLED' THEN 1 END) AS total_settled_runs
     FROM pilot_spend_ledger`,
  );
  const todaySpentMicroUsd = spendRow.settled + spendRow.reserved;
  const remainingDailyMicroUsd = Math.max(0, cfg.daily_cap_micro_usd - todaySpentMicroUsd);
  const intelligenceCenterEntered = Boolean(cfg.intelligence_center_entered_at);
  const launchAuthorized = Boolean(cfg.launch_authorized);
  const launchStatus = launchAuthorized
    ? 'LAUNCHED_BY_OWNER'
    : intelligenceCenterEntered
      ? 'OWNER_ENTERED_AWAITING_EXPLICIT_COMMAND'
      : 'LOCKED_AWAITING_OWNER_ENTRY';
  return {
    approvedProvider: cfg.approved_provider,
    dailyCapMicroUsd: cfg.daily_cap_micro_usd,
    perRunCapMicroUsd: cfg.per_run_cap_micro_usd,
    maxOutputTokens: cfg.max_output_tokens,
    killSwitchEngaged: Boolean(cfg.kill_switch_engaged),
    killSwitchReason: cfg.kill_switch_reason ?? null,
    liveExecutionEnabled: Boolean(cfg.live_execution_enabled),
    intelligenceCenterEntered,
    intelligenceCenterEnteredAt: cfg.intelligence_center_entered_at ?? null,
    intelligenceCenterEnteredBy: cfg.intelligence_center_entered_by ?? null,
    launchAuthorized,
    launchAuthorizedBy: cfg.launch_authorized_by ?? null,
    launchAuthorizedAt: cfg.launch_authorized_at ?? null,
    launchStatus,
    utcDay: day,
    todaySettledMicroUsd: spendRow.settled,
    todayReservedMicroUsd: spendRow.reserved,
    todaySpentMicroUsd,
    remainingDailyMicroUsd,
    todaySettledRuns: spendRow.settled_count,
    allTimeSpentMicroUsd: allTimeRow.total_spent,
    allTimeSettledRuns: allTimeRow.total_settled_runs,
    updatedBy: cfg.updated_by,
    updatedAt: cfg.updated_at,
  };
}

export function updatePilotBudgetControls(db, input, actor) {
  requireSuperAdmin(actor);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new DomainError('Invalid controls payload');
  }
  return transact(db, () => {
    const current = ensureConfigRow(db, actor.id);
    const nextProvider = input.approvedProvider ?? current.approved_provider;
    if (
      !['sovereign_deterministic', 'sovereign_local', 'gemini', 'openai', 'anthropic'].includes(
        nextProvider,
      )
    ) {
      throw new DomainError('Unsupported model provider');
    }
    const nextDailyCap =
      input.dailyCapMicroUsd !== undefined ? input.dailyCapMicroUsd : current.daily_cap_micro_usd;
    const nextPerRunCap =
      input.perRunCapMicroUsd !== undefined ? input.perRunCapMicroUsd : current.per_run_cap_micro_usd;
    const nextMaxOutput =
      input.maxOutputTokens !== undefined ? input.maxOutputTokens : current.max_output_tokens;
    if (!Number.isSafeInteger(nextDailyCap) || nextDailyCap < 10_000 || nextDailyCap > 500_000_000) {
      throw new DomainError('dailyCapMicroUsd must be between $0.01 and $500.00');
    }
    if (!Number.isSafeInteger(nextPerRunCap) || nextPerRunCap < 1_000 || nextPerRunCap > 50_000_000) {
      throw new DomainError('perRunCapMicroUsd must be between $0.001 and $50.00');
    }
    if (nextPerRunCap > nextDailyCap) {
      throw new DomainError('perRunCapMicroUsd cannot exceed dailyCapMicroUsd');
    }
    if (!Number.isSafeInteger(nextMaxOutput) || nextMaxOutput < 128 || nextMaxOutput > 8192) {
      throw new DomainError('maxOutputTokens must be between 128 and 8192');
    }

    const nextKillSwitch =
      input.killSwitchEngaged !== undefined
        ? (input.killSwitchEngaged ? 1 : 0)
        : current.kill_switch_engaged;
    if (input.killSwitchEngaged !== undefined && typeof input.killSwitchEngaged !== 'boolean') {
      throw new DomainError('killSwitchEngaged must be boolean');
    }
    let nextKillReason = current.kill_switch_reason;
    if (nextKillSwitch === 1) {
      const provided = typeof input.killSwitchReason === 'string' ? input.killSwitchReason.trim() : '';
      nextKillReason = (provided || current.kill_switch_reason || 'Owner emergency stop').slice(0, 300);
    } else if (input.killSwitchEngaged === false) {
      nextKillReason = null;
    }

    const nextLive =
      nextKillSwitch === 1
        ? 0
        : input.liveExecutionEnabled !== undefined
          ? (input.liveExecutionEnabled ? 1 : 0)
          : current.live_execution_enabled;
    if (input.liveExecutionEnabled !== undefined && typeof input.liveExecutionEnabled !== 'boolean') {
      throw new DomainError('liveExecutionEnabled must be boolean');
    }

    const nextLaunchAuth = nextKillSwitch === 1 ? 0 : current.launch_authorized;

    const at = nowIso();
    run(
      db,
      `UPDATE pilot_budget_config
       SET approved_provider=?, daily_cap_micro_usd=?, per_run_cap_micro_usd=?,
           max_output_tokens=?, kill_switch_engaged=?, kill_switch_reason=?,
           live_execution_enabled=?, launch_authorized=?, updated_by=?, updated_at=?
       WHERE id='default'`,
      nextProvider,
      nextDailyCap,
      nextPerRunCap,
      nextMaxOutput,
      nextKillSwitch,
      nextKillReason,
      nextLive,
      nextLaunchAuth,
      actor.id,
      at,
    );
    if (nextKillSwitch === 1) {
      const hasRobots = get(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='pilot_trio_robots'");
      if (hasRobots) {
        run(db, "UPDATE pilot_trio_robots SET state='CERTIFIED_READY', updated_at=? WHERE state='ACTIVE_PILOT'", at);
      }
    }
    run(
      db,
      'INSERT INTO pilot_budget_audit VALUES(?,?,?,?,?)',
      randomUUID(),
      actor.id,
      'pilot.budget.controls_updated',
      JSON.stringify({
        approvedProvider: nextProvider,
        dailyCapMicroUsd: nextDailyCap,
        perRunCapMicroUsd: nextPerRunCap,
        maxOutputTokens: nextMaxOutput,
        killSwitchEngaged: Boolean(nextKillSwitch),
        liveExecutionEnabled: Boolean(nextLive),
        launchAuthorized: Boolean(nextLaunchAuth),
      }),
      at,
    );
    return getPilotBudgetStatus(db);
  });
}

/**
 * Step 1 of the Owner Launch Protocol: records that the authenticated SUPER_ADMIN
 * owner has explicitly entered the Intelligence Center. Never authorizes launch on its own.
 */
export function recordIntelligenceCenterEntry(db, actor, { source = 'admin-intelligence-portal' } = {}) {
  requireSuperAdmin(actor);
  const entrySource = typeof source === 'string' && source.trim() ? source.trim().slice(0, 120) : 'admin-intelligence-portal';
  return transact(db, () => {
    ensureConfigRow(db, actor.id);
    const at = nowIso();
    run(
      db,
      `UPDATE pilot_budget_config
       SET intelligence_center_entered_at=?, intelligence_center_entered_by=?, updated_by=?, updated_at=?
       WHERE id='default'`,
      at,
      actor.id,
      actor.id,
      at,
    );
    run(
      db,
      'INSERT INTO pilot_budget_audit VALUES(?,?,?,?,?)',
      randomUUID(),
      actor.id,
      'pilot.owner.entered_intelligence_center',
      JSON.stringify({ source: entrySource }),
      at,
    );
    return getPilotBudgetStatus(db);
  });
}

/**
 * Step 2 of the Owner Launch Protocol: authorizes Pilot Trio launch ONLY after
 * (1) owner explicitly entered Intelligence Center, (2) all 3 robots are produced
 * and certified, (3) kill-switch is not engaged, and (4) owner submits the exact
 * explicit launch order phrase.
 */
export function authorizePilotLaunch(db, input, actor) {
  requireSuperAdmin(actor);
  const explicitLaunchOrder = input?.explicitLaunchOrder === true;
  const commandPhrase = typeof input?.commandPhrase === 'string' ? input.commandPhrase.trim() : '';
  if (!explicitLaunchOrder || !EXPLICIT_LAUNCH_PHRASES.includes(commandPhrase)) {
    throw new DomainError('EXPLICIT_LAUNCH_COMMAND_REQUIRED', 400);
  }
  return transact(db, () => {
    const cfg = ensureConfigRow(db, actor.id);
    if (!cfg.intelligence_center_entered_at || cfg.intelligence_center_entered_by !== actor.id) {
      throw new DomainError('OWNER_MUST_ENTER_INTELLIGENCE_CENTER_FIRST', 403);
    }
    if (cfg.kill_switch_engaged) {
      throw new DomainError('PILOT_KILL_SWITCH_ENGAGED', 423);
    }
    const hasRobots = get(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='pilot_trio_robots'");
    if (hasRobots) {
      const produced = get(
        db,
        "SELECT COUNT(*) AS n FROM pilot_trio_robots WHERE state IN ('CERTIFIED_READY','ACTIVE_PILOT')",
      ).n;
      if (produced < 4) {
        throw new DomainError('PILOT_TRIO_PRODUCTION_INCOMPLETE', 409);
      }
    }
    const at = nowIso();
    const digest = createHash('sha256').update(`${actor.id}:${commandPhrase}:${at}`).digest('hex');
    run(
      db,
      `UPDATE pilot_budget_config
       SET launch_authorized=1, launch_authorized_by=?, launch_authorized_at=?, launch_command_digest=?,
           updated_by=?, updated_at=?
       WHERE id='default'`,
      actor.id,
      at,
      digest,
      actor.id,
      at,
    );
    if (hasRobots) {
      run(db, "UPDATE pilot_trio_robots SET state='ACTIVE_PILOT', updated_at=? WHERE state='CERTIFIED_READY'", at);
    }
    run(
      db,
      'INSERT INTO pilot_budget_audit VALUES(?,?,?,?,?)',
      randomUUID(),
      actor.id,
      'pilot.owner.launch_authorized',
      JSON.stringify({ commandDigest: digest }),
      at,
    );
    return getPilotBudgetStatus(db);
  });
}

/** Immediately revokes launch authorization and returns Pilot Trio to locked CERTIFIED_READY state. */
export function revokePilotLaunch(db, reason, actor) {
  requireSuperAdmin(actor);
  const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 300) : 'Owner launch hold';
  return transact(db, () => {
    ensureConfigRow(db, actor.id);
    const at = nowIso();
    run(
      db,
      `UPDATE pilot_budget_config
       SET launch_authorized=0, live_execution_enabled=0,
           intelligence_center_entered_at=NULL, intelligence_center_entered_by=NULL,
           updated_by=?, updated_at=?
       WHERE id='default'`,
      actor.id,
      at,
    );
    const hasRobots = get(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='pilot_trio_robots'");
    if (hasRobots) {
      run(db, "UPDATE pilot_trio_robots SET state='CERTIFIED_READY', updated_at=? WHERE state='ACTIVE_PILOT'", at);
    }
    run(
      db,
      'INSERT INTO pilot_budget_audit VALUES(?,?,?,?,?)',
      randomUUID(),
      actor.id,
      'pilot.owner.launch_revoked',
      JSON.stringify({ reason: cleanReason }),
      at,
    );
    return getPilotBudgetStatus(db);
  });
}

/**
 * Atomically verifies owner Intelligence Center entry, explicit launch authorization,
 * kill-switch, live execution flag, provider approval, per-run cap, and daily cap
 * BEFORE reserving spend for a live LLM call.
 */
export function reservePilotBudget(
  db,
  { runId, slotKey, provider, modelKey, estimatedInputTokens, maxOutputTokens },
  actor,
) {
  requireSuperAdmin(actor);
  return transact(db, () => {
    const cfg = ensureConfigRow(db, actor.id);
    if (!cfg.intelligence_center_entered_at) {
      throw new DomainError('OWNER_MUST_ENTER_INTELLIGENCE_CENTER_FIRST', 423);
    }
    if (!cfg.launch_authorized) {
      throw new DomainError('PILOT_LAUNCH_NOT_AUTHORIZED', 423);
    }
    if (cfg.kill_switch_engaged) {
      throw new DomainError('PILOT_KILL_SWITCH_ENGAGED', 423);
    }
    if (!cfg.live_execution_enabled) {
      throw new DomainError('PILOT_LIVE_EXECUTION_DISABLED', 403);
    }
    if (provider !== cfg.approved_provider) {
      throw new DomainError(`PROVIDER_NOT_APPROVED:${provider}`, 403);
    }
    const cappedOutput = Math.min(maxOutputTokens ?? cfg.max_output_tokens, cfg.max_output_tokens);
    const reservedMicroUsd = calculateCostMicroUsd(provider, modelKey, estimatedInputTokens, cappedOutput);
    if (reservedMicroUsd > cfg.per_run_cap_micro_usd) {
      throw new DomainError('PER_RUN_SPEND_CAP_EXCEEDED', 402);
    }
    const day = utcDay();
    const spent = get(
      db,
      `SELECT COALESCE(SUM(CASE WHEN status='SETTLED' THEN settled_micro_usd WHEN status='RESERVED' THEN reserved_micro_usd ELSE 0 END), 0) AS total
       FROM pilot_spend_ledger WHERE utc_day=?`,
      day,
    ).total;
    if (spent + reservedMicroUsd > cfg.daily_cap_micro_usd) {
      throw new DomainError('DAILY_SPEND_CAP_EXCEEDED', 402);
    }
    const id = randomUUID();
    const at = nowIso();
    run(
      db,
      `INSERT INTO pilot_spend_ledger
        (id,run_id,utc_day,slot_key,provider,model_key,status,reserved_micro_usd,settled_micro_usd,input_tokens,output_tokens,created_at,settled_at)
       VALUES(?,?,?,?,?,?,'RESERVED',?,0,0,0,?,NULL)`,
      id,
      runId,
      day,
      slotKey,
      provider,
      modelKey,
      reservedMicroUsd,
      at,
    );
    return {
      reservationId: id,
      runId,
      utcDay: day,
      reservedMicroUsd,
      cappedOutputTokens: cappedOutput,
    };
  });
}

export function settlePilotBudget(db, { reservationId, provider, modelKey, inputTokens, outputTokens }) {
  return transact(db, () => {
    const row = get(db, 'SELECT * FROM pilot_spend_ledger WHERE id=?', reservationId);
    if (!row || row.status !== 'RESERVED') {
      throw new DomainError('Invalid budget reservation state', 409);
    }
    const actualMicroUsd = calculateCostMicroUsd(provider, modelKey, inputTokens, outputTokens);
    const at = nowIso();
    run(
      db,
      `UPDATE pilot_spend_ledger
       SET status='SETTLED', settled_micro_usd=?, input_tokens=?, output_tokens=?, settled_at=?
       WHERE id=? AND status='RESERVED'`,
      actualMicroUsd,
      inputTokens,
      outputTokens,
      at,
      reservationId,
    );
    return { reservationId, actualMicroUsd, inputTokens, outputTokens, settledAt: at };
  });
}

export function releasePilotBudget(db, reservationId) {
  return transact(db, () => {
    run(
      db,
      `UPDATE pilot_spend_ledger SET status='RELEASED', settled_micro_usd=0, settled_at=?
       WHERE id=? AND status='RESERVED'`,
      nowIso(),
      reservationId,
    );
    return { reservationId, released: true };
  });
}

/**
 * Atomic fixed-cost micro-USD reservation for non-token media calls (e.g., Imagen / Gemini Image).
 * Enforces the EXACT same 2-step Owner Launch Lock, Kill-Switch, per-run cap, and daily UTC cap.
 */
export function reserveFixedMicroUsdBudget(
  db,
  { runId, slotKey, provider, modelKey, costMicroUsd },
  actor,
) {
  requireSuperAdmin(actor);
  if (!Number.isSafeInteger(costMicroUsd) || costMicroUsd < 0) {
    throw new DomainError('Invalid costMicroUsd');
  }
  return transact(db, () => {
    const cfg = ensureConfigRow(db, actor.id);
    if (!cfg.intelligence_center_entered_at) {
      throw new DomainError('OWNER_MUST_ENTER_INTELLIGENCE_CENTER_FIRST', 423);
    }
    if (!cfg.launch_authorized) {
      throw new DomainError('PILOT_LAUNCH_NOT_AUTHORIZED', 423);
    }
    if (cfg.kill_switch_engaged) {
      throw new DomainError('PILOT_KILL_SWITCH_ENGAGED', 423);
    }
    if (!cfg.live_execution_enabled) {
      throw new DomainError('PILOT_LIVE_EXECUTION_DISABLED', 403);
    }
    if (provider !== cfg.approved_provider) {
      throw new DomainError(`PROVIDER_NOT_APPROVED:${provider}`, 403);
    }
    if (costMicroUsd > cfg.per_run_cap_micro_usd) {
      throw new DomainError('PER_RUN_SPEND_CAP_EXCEEDED', 402);
    }
    const day = utcDay();
    const spent = get(
      db,
      `SELECT COALESCE(SUM(CASE WHEN status='SETTLED' THEN settled_micro_usd WHEN status='RESERVED' THEN reserved_micro_usd ELSE 0 END), 0) AS total
       FROM pilot_spend_ledger WHERE utc_day=?`,
      day,
    ).total;
    if (spent + costMicroUsd > cfg.daily_cap_micro_usd) {
      throw new DomainError('DAILY_SPEND_CAP_EXCEEDED', 402);
    }
    const id = randomUUID();
    const at = nowIso();
    run(
      db,
      `INSERT INTO pilot_spend_ledger
        (id,run_id,utc_day,slot_key,provider,model_key,status,reserved_micro_usd,settled_micro_usd,input_tokens,output_tokens,created_at,settled_at)
       VALUES(?,?,?,?,?,?,'RESERVED',?,0,0,0,?,NULL)`,
      id,
      runId,
      day,
      slotKey,
      provider,
      modelKey,
      costMicroUsd,
      at,
    );
    return { reservationId: id, runId, utcDay: day, reservedMicroUsd: costMicroUsd };
  });
}

export function settleFixedMicroUsdBudget(db, { reservationId, actualMicroUsd }) {
  if (!Number.isSafeInteger(actualMicroUsd) || actualMicroUsd < 0) {
    throw new DomainError('Invalid actualMicroUsd');
  }
  return transact(db, () => {
    const row = get(db, 'SELECT * FROM pilot_spend_ledger WHERE id=?', reservationId);
    if (!row || row.status !== 'RESERVED') {
      throw new DomainError('Invalid budget reservation state', 409);
    }
    const at = nowIso();
    run(
      db,
      `UPDATE pilot_spend_ledger
       SET status='SETTLED', settled_micro_usd=?, settled_at=?
       WHERE id=? AND status='RESERVED'`,
      actualMicroUsd,
      at,
      reservationId,
    );
    return { reservationId, actualMicroUsd, settledAt: at };
  });
}
