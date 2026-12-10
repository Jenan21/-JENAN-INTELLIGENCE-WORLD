/**
 * JENAN SOVEREIGN INTELLIGENCE WORLD — Sovereign Swarm Commander & Internal Admin Agent.
 *
 * Unified multi-robot swarm orchestrator operating internally across all 5 Jenan Worlds
 * (business, software, map, programs, stores) and externally (clients, partner worlds, APIs)
 * at $0 cost by default via `sovereign_deterministic` (with optional `sovereign_local` Ollama/vLLM).
 *
 * Capabilities:
 *   1. Parallel Swarm Dispatch: decomposes a single Owner/Ops objective into specialized
 *      parallel robot workers (commercial, technical_security, operational, marketing_advertising,
 *      internal_admin, external_liaison).
 *   2. Automatic Failover: if any worker fails, retries via the resilient internal_admin fallback
 *      and flags the escalation cleanly.
 *   3. Post-Swarm Follow-Up Task Chaining: executes a designated follow-up task (e.g., internal
 *      admin sweep, executive directive, or multi-world handoff) immediately after the swarm finishes.
 *   4. Internal Administrative Sweeps: audits robot readiness, Academy certificate expiry,
 *      budget/kill-switch health, and orchestration queues at $0 cost.
 *   5. Constitutional Controls: Zero-PII enforcement (`assertSovereignSanitizedPayload`),
 *      fail-closed Kill-Switch checks, and SHA-256 forensic evidence digests.
 */
import { createHash, randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import {
  calculateCostMicroUsd,
  ensurePilotCostGuardSchema,
  getPilotBudgetStatus,
} from '../models/cost-guard.mjs';
import { invokeModelProvider, isProviderConfigured } from '../models/provider-adapter.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const sha256Json = (v) => createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex');

const RISK_WEIGHT = Object.freeze({ LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 });
const VALID_SCOPES = new Set(['INTERNAL', 'EXTERNAL', 'HYBRID']);
const VALID_WORLDS = new Set(['business', 'software', 'map', 'programs', 'stores', 'intelligence', 'external']);

export const SWARM_ROLE_CATALOG = Object.freeze({
  commercial: Object.freeze({
    workerKey: 'commercial',
    roleAr: 'الروبوت التجاري وتحليل السوق',
    defaultWorld: 'business',
    scope: 'HYBRID',
    systemInstruction:
      'أنت الروبوت التجاري ضمن سرب جنان السيادي. حلل الإيرادات والهوامش والتسعير والمخزون وفرص النمو لأسواق وعوالم جنان بدون اختلاق أرقام.',
  }),
  technical_security: Object.freeze({
    workerKey: 'technical_security',
    roleAr: 'الروبوت التقني والأمني السيادي',
    defaultWorld: 'software',
    scope: 'HYBRID',
    systemInstruction:
      'أنت الروبوت التقني والأمني ضمن سرب جنان السيادي. افحص الأمان والعزل وخصوصية البيانات Zero-PII واستقرار البنية التحتية والأداء.',
  }),
  operational: Object.freeze({
    workerKey: 'operational',
    roleAr: 'الروبوت التشغيلي واللوجستي',
    defaultWorld: 'programs',
    scope: 'INTERNAL',
    systemInstruction:
      'أنت الروبوت التشغيلي ضمن سرب جنان السيادي. نسّق التشغيل اليومي والخرائط والبرامج وسلاسل التوريد وكفاءة الموارد.',
  }),
  marketing_advertising: Object.freeze({
    workerKey: 'marketing_advertising',
    roleAr: 'روبوت التسويق والإعلان (نخبة ELITE)',
    defaultWorld: 'stores',
    scope: 'HYBRID',
    systemInstruction:
      'أنت روبوت التسويق والإعلان ضمن سرب جنان السيادي. ابنِ خطة الانتشار والحملات والمتاجر الإلكترونية ومحركات البحث SEO بتكلفة صفرية أو مثلى.',
  }),
  internal_admin: Object.freeze({
    workerKey: 'internal_admin',
    roleAr: 'وكيل الإدارة الداخلية والحوكمة',
    defaultWorld: 'intelligence',
    scope: 'INTERNAL',
    systemInstruction:
      'أنت وكيل الإدارة الداخلية والحوكمة في جنان برو. راقب جاهزية العوالم والشهادات الأكاديمية والتقارير الإدارية والتنسيق الداخلي للأسراب.',
  }),
  external_liaison: Object.freeze({
    workerKey: 'external_liaison',
    roleAr: 'وكيل التنسيق والتوريد الخارجي',
    defaultWorld: 'external',
    scope: 'EXTERNAL',
    systemInstruction:
      'أنت وكيل التنسيق الخارجي في جنان برو. أدر التواصل مع العملاء والمنصات والمتاجر الخارجية وفق عقود التوقيع الرقمي Ed25519 وعزل Zero-PII.',
  }),
});

function requireSwarmActor(actor) {
  if (
    !actor ||
    typeof actor.id !== 'string' ||
    !actor.id.trim() ||
    !['SUPER_ADMIN', 'OPS_COMMANDER', 'WORLD_SERVICE'].includes(actor.role)
  ) {
    throw new DomainError('Swarm Commander authorization required', 403);
  }
}

function assertSwarmNotKilled(db) {
  ensurePilotCostGuardSchema(db);
  const budget = getPilotBudgetStatus(db);
  if (budget.killSwitchEngaged) {
    throw new DomainError('SWARM_BLOCKED_BY_KILL_SWITCH', 423);
  }
  const hasExecKs = get(
    db,
    "SELECT name FROM sqlite_master WHERE type='table' AND name='executive_kill_switches'",
  );
  if (hasExecKs) {
    const activeGlobal = get(
      db,
      "SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'",
    );
    if (activeGlobal?.engaged === 1) {
      throw new DomainError('SWARM_BLOCKED_BY_EXECUTIVE_KILL_SWITCH', 423);
    }
  }
  return budget;
}

export function ensureSwarmCommanderSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS swarm_missions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      objective TEXT NOT NULL,
      scope TEXT NOT NULL CHECK(scope IN ('INTERNAL','EXTERNAL','HYBRID')),
      target_worlds_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('QUEUED','RUNNING','COMPLETED','PARTIAL','BLOCKED','FAILED')),
      provider TEXT NOT NULL,
      model_key TEXT NOT NULL,
      worker_count INTEGER NOT NULL DEFAULT 0,
      completed_workers INTEGER NOT NULL DEFAULT 0,
      failed_workers INTEGER NOT NULL DEFAULT 0,
      total_cost_micro_usd INTEGER NOT NULL DEFAULT 0,
      highest_risk_level TEXT NOT NULL DEFAULT 'LOW',
      executive_summary_ar TEXT NOT NULL,
      merged_findings_json TEXT NOT NULL,
      merged_recommendations_json TEXT NOT NULL,
      citations_json TEXT NOT NULL,
      follow_up_task_json TEXT,
      follow_up_result_json TEXT,
      evidence_digest TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS swarm_worker_runs (
      id TEXT PRIMARY KEY,
      swarm_id TEXT NOT NULL,
      worker_key TEXT NOT NULL,
      role_ar TEXT NOT NULL,
      world TEXT NOT NULL,
      scope TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','FAILED')),
      fallback_used INTEGER NOT NULL DEFAULT 0,
      provider TEXT NOT NULL,
      model_key TEXT NOT NULL,
      cost_micro_usd INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      risk_level TEXT NOT NULL DEFAULT 'LOW',
      summary_ar TEXT NOT NULL,
      findings_json TEXT NOT NULL,
      recommendations_json TEXT NOT NULL,
      citations_json TEXT NOT NULL,
      error_code TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (swarm_id) REFERENCES swarm_missions(id)
    );

    CREATE TABLE IF NOT EXISTS swarm_admin_sweeps (
      id TEXT PRIMARY KEY,
      sweep_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('HEALTHY','ATTENTION_REQUIRED')),
      worlds_checked INTEGER NOT NULL DEFAULT 0,
      robots_checked INTEGER NOT NULL DEFAULT 0,
      expiring_certs_count INTEGER NOT NULL DEFAULT 0,
      active_swarms_count INTEGER NOT NULL DEFAULT 0,
      report_json TEXT NOT NULL,
      executed_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_swarm_missions_created ON swarm_missions(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_swarm_workers_swarm ON swarm_worker_runs(swarm_id);
    CREATE INDEX IF NOT EXISTS idx_swarm_sweeps_created ON swarm_admin_sweeps(created_at DESC);
  `);
}

function selectSwarmRoles({ scope, targetWorlds, requestedRoles }) {
  if (Array.isArray(requestedRoles) && requestedRoles.length > 0) {
    const valid = requestedRoles
      .map((r) => String(r || '').trim())
      .filter((r) => Boolean(SWARM_ROLE_CATALOG[r]));
    if (valid.length === 0) {
      throw new DomainError('No valid swarm roles specified', 400);
    }
    return [...new Set(valid)];
  }
  const picked = new Set(['internal_admin']);
  if (scope === 'EXTERNAL' || scope === 'HYBRID' || targetWorlds.includes('external')) {
    picked.add('external_liaison');
  }
  if (targetWorlds.includes('business') || targetWorlds.includes('stores') || scope === 'HYBRID') {
    picked.add('commercial');
  }
  if (targetWorlds.includes('software') || targetWorlds.includes('intelligence') || scope === 'HYBRID') {
    picked.add('technical_security');
  }
  if (targetWorlds.includes('programs') || targetWorlds.includes('map')) {
    picked.add('operational');
  }
  if (targetWorlds.includes('stores') || scope === 'EXTERNAL' || scope === 'HYBRID') {
    picked.add('marketing_advertising');
  }
  if (picked.size < 2) {
    picked.add('commercial');
    picked.add('operational');
  }
  return [...picked];
}

function resolveSwarmProvider(budget, env, requestedProvider) {
  const candidate = String(requestedProvider || budget.approvedProvider || 'sovereign_deterministic').trim();
  if (candidate === 'sovereign_local' && isProviderConfigured('sovereign_local', env)) {
    return {
      provider: 'sovereign_local',
      modelKey: String(env.JENAN_LOCAL_LLM_MODEL || '').trim() || 'qwen2.5:7b-instruct',
    };
  }
  // Zero-cost sovereign_deterministic default: works anywhere with 0 API keys & 0 network calls.
  return {
    provider: 'sovereign_deterministic',
    modelKey: 'jenan-deterministic-v1',
  };
}

/**
 * Runs an internal administrative health & governance sweep across robots, certificates,
 * budget/kill-switch controls, and swarm history at $0 cost.
 */
export function runInternalAdminSweep(db, input = {}, actor) {
  requireSwarmActor(actor);
  ensureSwarmCommanderSchema(db);
  ensurePilotCostGuardSchema(db);

  const sweepType = String(input?.sweepType || 'FULL_INTERNAL_ADMIN_AUDIT').trim().slice(0, 80);
  const budget = getPilotBudgetStatus(db);
  const now = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  let robotsChecked = 0;
  let certifiedCount = 0;
  let expiringCertsCount = 0;
  const robotAlerts = [];

  const hasPilotTable = get(
    db,
    "SELECT name FROM sqlite_master WHERE type='table' AND name='pilot_trio_robots'",
  );
  if (hasPilotTable) {
    const robots = all(db, 'SELECT * FROM pilot_trio_robots');
    robotsChecked = robots.length;
    for (const r of robots) {
      if (r.state === 'CERTIFIED_READY' || r.state === 'ACTIVE_PILOT') {
        certifiedCount += 1;
      }
      const expRaw = r.academy_expires_at || r.certified_until || null;
      if (expRaw) {
        const expMs = Date.parse(expRaw);
        if (Number.isFinite(expMs) && expMs - now <= thirtyDaysMs) {
          expiringCertsCount += 1;
          robotAlerts.push(`شهادة الأكاديمية للروبوت (${r.slot_key}) تقترب من الانتهاء.`);
        }
      }
    }
  }

  const swarmStats = get(
    db,
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status='COMPLETED' THEN 1 ELSE 0 END) AS completed,
            SUM(CASE WHEN status IN ('FAILED','PARTIAL') THEN 1 ELSE 0 END) AS issues
     FROM swarm_missions`,
  );

  const attentionReasons = [...robotAlerts];
  if (budget.killSwitchEngaged) {
    attentionReasons.push('مفتاح الإيقاف الطارئ (Kill-Switch) مفعّل حالياً.');
  }
  const status = attentionReasons.length > 0 ? 'ATTENTION_REQUIRED' : 'HEALTHY';

  const report = {
    sweepType,
    status,
    summaryAr:
      status === 'HEALTHY'
        ? `الفحص الإداري الداخلي سليم 100%: ${robotsChecked} روبوتات أساسية (${certifiedCount} معتمد)، المزود النشط ${budget.approvedProvider}، والتكلفة اليومية $0.`
        : `الفحص الإداري الداخلي رصد ${attentionReasons.length} تنبيهات تستدعي انتباه المالك.`,
    activeWorlds: ['business', 'software', 'map', 'programs', 'stores'],
    approvedProvider: budget.approvedProvider,
    killSwitchEngaged: budget.killSwitchEngaged,
    robotsChecked,
    certifiedCount,
    expiringCertsCount,
    totalSwarmMissions: Number(swarmStats?.total || 0),
    completedSwarmMissions: Number(swarmStats?.completed || 0),
    issueSwarmMissions: Number(swarmStats?.issues || 0),
    attentionReasons,
    costMicroUsd: 0,
  };

  const id = `sweep_${randomUUID()}`;
  const createdAt = nowIso();
  run(
    db,
    `INSERT INTO swarm_admin_sweeps (
      id, sweep_type, status, worlds_checked, robots_checked,
      expiring_certs_count, active_swarms_count, report_json, executed_by, created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    id,
    sweepType,
    status,
    report.activeWorlds.length,
    robotsChecked,
    expiringCertsCount,
    report.totalSwarmMissions,
    JSON.stringify(report),
    actor.id,
    createdAt,
  );

  return { id, createdAt, ...report };
}

/**
 * Dispatches a multi-robot sovereign swarm in parallel across internal & external worlds,
 * consolidates outputs into an Executive Report, and executes an optional post-swarm follow-up task.
 */
export async function dispatchSovereignSwarm(
  db,
  input,
  actor,
  { env = process.env, fetchImpl } = {},
) {
  requireSwarmActor(actor);
  ensureSwarmCommanderSchema(db);
  const budget = assertSwarmNotKilled(db);

  const title = String(input?.title || '').trim();
  const objective = String(input?.objective || '').trim();
  if (!title || title.length < 3 || !objective || objective.length < 5) {
    throw new DomainError('Swarm title and objective are required', 400);
  }

  const scope = String(input?.scope || 'HYBRID').trim().toUpperCase();
  if (!VALID_SCOPES.has(scope)) {
    throw new DomainError(`Invalid swarm scope: ${scope}`, 400);
  }

  const rawWorlds = Array.isArray(input?.targetWorlds) && input.targetWorlds.length > 0
    ? input.targetWorlds
    : scope === 'EXTERNAL'
      ? ['external']
      : scope === 'INTERNAL'
        ? ['business', 'software', 'map', 'programs', 'stores']
        : ['business', 'software', 'map', 'programs', 'stores', 'external'];

  const targetWorlds = [...new Set(rawWorlds.map((w) => String(w || '').trim().toLowerCase()))];
  for (const w of targetWorlds) {
    if (!VALID_WORLDS.has(w)) {
      throw new DomainError(`Unsupported swarm target world: ${w}`, 400);
    }
  }

  // Zero-PII constitutional boundary before dispatching any worker
  assertSovereignSanitizedPayload(
    { title, objective, scope, targetWorlds, followUpTask: input?.followUpTask ?? null },
    { context: 'orchestration.swarmCommander' },
  );

  const roles = selectSwarmRoles({
    scope,
    targetWorlds,
    requestedRoles: input?.roles,
  });
  const { provider, modelKey } = resolveSwarmProvider(budget, env, input?.provider);

  const swarmId = `swarm_${randomUUID()}`;
  const startedAt = nowIso();

  // Execute all swarm workers in parallel
  const workerPromises = roles.map(async (roleKey) => {
    const spec = SWARM_ROLE_CATALOG[roleKey];
    const workerRunId = `swr_${randomUUID()}`;
    const assignedWorld =
      targetWorlds.includes(spec.defaultWorld) ? spec.defaultWorld : targetWorlds[0];
    const workerPrompt =
      `معرف السرب: ${swarmId}\nالنطاق: ${scope}\nالعوالم المستهدفة: ${targetWorlds.join(', ')}\n` +
      `دور الروبوت: ${spec.roleAr} (${spec.workerKey})\nالعنوان: ${title}\nالهدف:\n${objective}`;

    const runSingle = async (useFallback = false) => {
      const effectiveSpec = useFallback ? SWARM_ROLE_CATALOG.internal_admin : spec;
      const t0 = Date.now();
      const res = await invokeModelProvider({
        provider,
        modelKey,
        systemInstruction: effectiveSpec.systemInstruction,
        userPrompt: workerPrompt,
        maxOutputTokens: 1024,
        fetchImpl,
        env,
      });
      const costMicroUsd = calculateCostMicroUsd(
        provider,
        modelKey,
        res.inputTokens,
        res.outputTokens,
      );
      return {
        id: workerRunId,
        workerKey: spec.workerKey,
        roleAr: spec.roleAr,
        world: assignedWorld,
        scope,
        status: 'COMPLETED',
        fallbackUsed: useFallback,
        provider,
        modelKey,
        costMicroUsd,
        latencyMs: Math.max(1, Date.now() - t0),
        riskLevel: res.structured?.risk_level || 'LOW',
        summaryAr: res.structured?.summary_ar || '',
        findings: Array.isArray(res.structured?.findings) ? res.structured.findings : [],
        recommendations: Array.isArray(res.structured?.recommendations)
          ? res.structured.recommendations
          : [],
        citations: Array.isArray(res.structured?.citations) ? res.structured.citations : [],
        errorCode: null,
        createdAt: nowIso(),
      };
    };

    try {
      return await runSingle(false);
    } catch (firstErr) {
      try {
        return await runSingle(true);
      } catch (fallbackErr) {
        return {
          id: workerRunId,
          workerKey: spec.workerKey,
          roleAr: spec.roleAr,
          world: assignedWorld,
          scope,
          status: 'FAILED',
          fallbackUsed: true,
          provider,
          modelKey,
          costMicroUsd: 0,
          latencyMs: 1,
          riskLevel: 'HIGH',
          summaryAr: `تعذر إكمال مهمة ${spec.roleAr} وتم تصعيدها لوكيل القيادة.`,
          findings: [],
          recommendations: ['مراجعة سبب تعثر الروبوت وإعادة الإسناد عند الحاجة.'],
          citations: [],
          errorCode: String(fallbackErr?.code || firstErr?.code || 'WORKER_EXECUTION_FAILED'),
          createdAt: nowIso(),
        };
      }
    }
  });

  const workers = await Promise.all(workerPromises);
  const completedWorkers = workers.filter((w) => w.status === 'COMPLETED').length;
  const failedWorkers = workers.length - completedWorkers;
  const totalCostMicroUsd = workers.reduce((acc, w) => acc + Number(w.costMicroUsd || 0), 0);

  let highestRiskLevel = 'LOW';
  for (const w of workers) {
    if ((RISK_WEIGHT[w.riskLevel] || 1) > (RISK_WEIGHT[highestRiskLevel] || 1)) {
      highestRiskLevel = w.riskLevel;
    }
  }

  const mergedFindings = [...new Set(workers.flatMap((w) => w.findings))].slice(0, 15);
  const mergedRecommendations = [...new Set(workers.flatMap((w) => w.recommendations))].slice(0, 12);
  const mergedCitations = [...new Set(workers.flatMap((w) => w.citations))].slice(0, 20);

  const swarmStatus =
    completedWorkers === workers.length
      ? 'COMPLETED'
      : completedWorkers > 0
        ? 'PARTIAL'
        : 'FAILED';

  const executiveSummaryAr =
    `أتم وكيل قيادة الأسراب تنفيذ المهمة «${title}» بنطاق ${scope} عبر ${targetWorlds.length} عوالم ` +
    `بمشاركة ${workers.length} روبوتات متوازية (${completedWorkers} مكتمل، ${failedWorkers} متعثر) ` +
    `على المزود السيادي ${provider} بتكلفة إجمالية $${(totalCostMicroUsd / 1_000_000).toFixed(4)} ` +
    `ومستوى مخاطر عام ${highestRiskLevel}.`;

  // Execute optional Post-Swarm Follow-Up Task immediately after the swarm completes
  let followUpResult = null;
  const followUpTask = input?.followUpTask && typeof input.followUpTask === 'object'
    ? input.followUpTask
    : null;

  if (followUpTask) {
    const taskType = String(followUpTask.type || 'CUSTOM_DIRECTIVE').trim().toUpperCase();
    if (taskType === 'INTERNAL_ADMIN_SWEEP') {
      followUpResult = {
        type: 'INTERNAL_ADMIN_SWEEP',
        status: 'COMPLETED',
        executedAfterSwarm: true,
        sweep: runInternalAdminSweep(db, { sweepType: followUpTask.sweepType || 'POST_SWARM_ADMIN_AUDIT' }, actor),
      };
    } else {
      const followTitle = String(followUpTask.title || 'مهمة المتابعة التنفيذية بعد السرب').trim();
      const followPrompt =
        `المهمة اللاحقة بعد اكتمال السرب (${swarmId}): ${followTitle}\n` +
        `التعليمات: ${String(followUpTask.instructions || objective).trim()}\n` +
        `خلاصة السرب: ${executiveSummaryAr}\n` +
        `أبرز المخرجات: ${mergedFindings.slice(0, 5).join(' | ')}`;
      const followRes = await invokeModelProvider({
        provider,
        modelKey,
        systemInstruction: SWARM_ROLE_CATALOG.internal_admin.systemInstruction,
        userPrompt: followPrompt,
        maxOutputTokens: 1024,
        fetchImpl,
        env,
      });
      followUpResult = {
        type: taskType,
        title: followTitle,
        status: 'COMPLETED',
        executedAfterSwarm: true,
        provider,
        modelKey,
        costMicroUsd: calculateCostMicroUsd(provider, modelKey, followRes.inputTokens, followRes.outputTokens),
        output: followRes.structured,
      };
    }
  }

  const completedAt = nowIso();
  const evidenceDigest = sha256Json({
    swarmId,
    title,
    scope,
    targetWorlds,
    provider,
    modelKey,
    workers: workers.map((w) => ({ key: w.workerKey, status: w.status, risk: w.riskLevel })),
    followUpResult,
  });

  run(
    db,
    `INSERT INTO swarm_missions (
      id, title, objective, scope, target_worlds_json, status, provider, model_key,
      worker_count, completed_workers, failed_workers, total_cost_micro_usd,
      highest_risk_level, executive_summary_ar, merged_findings_json,
      merged_recommendations_json, citations_json, follow_up_task_json,
      follow_up_result_json, evidence_digest, created_by, created_at, completed_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    swarmId,
    title,
    objective,
    scope,
    JSON.stringify(targetWorlds),
    swarmStatus,
    provider,
    modelKey,
    workers.length,
    completedWorkers,
    failedWorkers,
    totalCostMicroUsd,
    highestRiskLevel,
    executiveSummaryAr,
    JSON.stringify(mergedFindings),
    JSON.stringify(mergedRecommendations),
    JSON.stringify(mergedCitations),
    followUpTask ? JSON.stringify(followUpTask) : null,
    followUpResult ? JSON.stringify(followUpResult) : null,
    evidenceDigest,
    actor.id,
    startedAt,
    completedAt,
  );

  for (const w of workers) {
    run(
      db,
      `INSERT INTO swarm_worker_runs (
        id, swarm_id, worker_key, role_ar, world, scope, status, fallback_used,
        provider, model_key, cost_micro_usd, latency_ms, risk_level, summary_ar,
        findings_json, recommendations_json, citations_json, error_code, created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      w.id,
      swarmId,
      w.workerKey,
      w.roleAr,
      w.world,
      w.scope,
      w.status,
      w.fallbackUsed ? 1 : 0,
      w.provider,
      w.modelKey,
      w.costMicroUsd,
      w.latencyMs,
      w.riskLevel,
      w.summaryAr,
      JSON.stringify(w.findings),
      JSON.stringify(w.recommendations),
      JSON.stringify(w.citations),
      w.errorCode,
      w.createdAt,
    );
  }

  return {
    id: swarmId,
    title,
    scope,
    targetWorlds,
    status: swarmStatus,
    provider,
    modelKey,
    workerCount: workers.length,
    completedWorkers,
    failedWorkers,
    totalCostMicroUsd,
    highestRiskLevel,
    executiveSummaryAr,
    mergedFindings,
    mergedRecommendations,
    citations: mergedCitations,
    workers,
    followUpResult,
    evidenceDigest,
    createdAt: startedAt,
    completedAt,
  };
}

export function listSwarmMissions(db, { limit = 25 } = {}) {
  ensureSwarmCommanderSchema(db);
  const safeLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 25)));
  return all(
    db,
    `SELECT id, title, scope, target_worlds_json, status, provider, model_key,
            worker_count, completed_workers, failed_workers, total_cost_micro_usd,
            highest_risk_level, executive_summary_ar, follow_up_result_json,
            evidence_digest, created_by, created_at, completed_at
     FROM swarm_missions
     ORDER BY created_at DESC
     LIMIT ?`,
    safeLimit,
  ).map((r) => ({
    id: r.id,
    title: r.title,
    scope: r.scope,
    targetWorlds: JSON.parse(r.target_worlds_json || '[]'),
    status: r.status,
    provider: r.provider,
    modelKey: r.model_key,
    workerCount: r.worker_count,
    completedWorkers: r.completed_workers,
    failedWorkers: r.failed_workers,
    totalCostMicroUsd: r.total_cost_micro_usd,
    highestRiskLevel: r.highest_risk_level,
    executiveSummaryAr: r.executive_summary_ar,
    hasFollowUpResult: Boolean(r.follow_up_result_json),
    evidenceDigest: r.evidence_digest,
    createdBy: r.created_by,
    createdAt: r.created_at,
    completedAt: r.completed_at,
  }));
}

export function getSwarmMissionDetail(db, swarmId) {
  ensureSwarmCommanderSchema(db);
  const row = get(db, 'SELECT * FROM swarm_missions WHERE id=?', swarmId);
  if (!row) {
    throw new DomainError('Swarm mission not found', 404);
  }
  const workers = all(
    db,
    'SELECT * FROM swarm_worker_runs WHERE swarm_id=? ORDER BY created_at ASC',
    swarmId,
  ).map((w) => ({
    id: w.id,
    workerKey: w.worker_key,
    roleAr: w.role_ar,
    world: w.world,
    scope: w.scope,
    status: w.status,
    fallbackUsed: Boolean(w.fallback_used),
    provider: w.provider,
    modelKey: w.model_key,
    costMicroUsd: w.cost_micro_usd,
    latencyMs: w.latency_ms,
    riskLevel: w.risk_level,
    summaryAr: w.summary_ar,
    findings: JSON.parse(w.findings_json || '[]'),
    recommendations: JSON.parse(w.recommendations_json || '[]'),
    citations: JSON.parse(w.citations_json || '[]'),
    errorCode: w.error_code,
    createdAt: w.created_at,
  }));

  return {
    id: row.id,
    title: row.title,
    objective: row.objective,
    scope: row.scope,
    targetWorlds: JSON.parse(row.target_worlds_json || '[]'),
    status: row.status,
    provider: row.provider,
    modelKey: row.model_key,
    workerCount: row.worker_count,
    completedWorkers: row.completed_workers,
    failedWorkers: row.failed_workers,
    totalCostMicroUsd: row.total_cost_micro_usd,
    highestRiskLevel: row.highest_risk_level,
    executiveSummaryAr: row.executive_summary_ar,
    mergedFindings: JSON.parse(row.merged_findings_json || '[]'),
    mergedRecommendations: JSON.parse(row.merged_recommendations_json || '[]'),
    citations: JSON.parse(row.citations_json || '[]'),
    followUpTask: row.follow_up_task_json ? JSON.parse(row.follow_up_task_json) : null,
    followUpResult: row.follow_up_result_json ? JSON.parse(row.follow_up_result_json) : null,
    evidenceDigest: row.evidence_digest,
    workers,
    createdBy: row.created_by,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

export function getSwarmCommanderOverview(db) {
  ensureSwarmCommanderSchema(db);
  const stats = get(
    db,
    `SELECT COUNT(*) AS totalMissions,
            COALESCE(SUM(worker_count), 0) AS totalWorkerRuns,
            COALESCE(SUM(total_cost_micro_usd), 0) AS totalCostMicroUsd
     FROM swarm_missions`,
  );
  const lastSweep = get(
    db,
    'SELECT id, sweep_type, status, created_at FROM swarm_admin_sweeps ORDER BY created_at DESC LIMIT 1',
  );
  return {
    commanderStatus: 'OPERATIONAL',
    availableRoles: Object.values(SWARM_ROLE_CATALOG).map((r) => ({
      workerKey: r.workerKey,
      roleAr: r.roleAr,
      defaultWorld: r.defaultWorld,
      scope: r.scope,
    })),
    supportedWorlds: ['business', 'software', 'map', 'programs', 'stores', 'intelligence', 'external'],
    totalMissions: Number(stats?.totalMissions || 0),
    totalWorkerRuns: Number(stats?.totalWorkerRuns || 0),
    totalCostMicroUsd: Number(stats?.totalCostMicroUsd || 0),
    lastAdminSweep: lastSweep
      ? {
          id: lastSweep.id,
          sweepType: lastSweep.sweep_type,
          status: lastSweep.status,
          createdAt: lastSweep.created_at,
        }
      : null,
  };
}
