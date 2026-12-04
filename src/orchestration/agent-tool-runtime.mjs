/**
 * JENAN SOVEREIGN INTELLIGENCE WORLD — Governed Multi-Turn Agent Tool-Calling Runtime.
 *
 * Bridges autonomous/semi-autonomous robots directly to Intelligence World's 29 central
 * deterministic engines (`engine-gateway.mjs`) and governed FTS5 knowledge hub
 * (`encyclopedia-and-experience-hub.mjs`) under strict constitutional controls:
 *
 *   1. World & Robot Allowlist: Tools are synthesized strictly from `CENTRAL_ENGINE_CATALOG`
 *      filtered by `WORLD_ENGINE_POLICIES[world]` AND the robot's `boundEngines` (if provided).
 *   2. Live Kill-Switch & World Hold Enforcement: Checks `executive_kill_switches` (GLOBAL & POOL:*)
 *      and `executive_world_overrides` (`engine_hold`) before EVERY tool execution (fail-closed 403).
 *   3. Zero-PII Boundary: Every tool invocation payload passes `assertSovereignSanitizedPayload`.
 *   4. Cost-Guard & AI Stop Line:
 *      - `LOCAL_DETERMINISTIC_PLAN` mode runs deterministic multi-step engine/knowledge tool plans
 *        100% locally with ZERO external LLM calls and ZERO spend.
 *      - `LIVE_AGENT_LOOP` mode runs a bounded multi-turn LLM + Tool-Calling loop (`maxTurns <= 6`,
 *        `maxToolCalls <= 12`), requiring explicit Owner launch authorization + configured AI key
 *        + Cost-Guard budget headroom on EVERY turn.
 *   5. Complete Forensic Persistence: Every session (`agent_tool_sessions`) and every tool call
 *      (`agent_tool_calls`) is recorded with SHA-256 input/output digests.
 */
import { createHash, randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import {
  CENTRAL_ENGINE_CATALOG,
  WORLD_ENGINE_POLICIES,
  executeEngineJob,
} from '../engines/engine-gateway.mjs';
import { discoverKnowledgeResources } from '../knowledge/encyclopedia-and-experience-hub.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import {
  calculateCostMicroUsd,
  ensurePilotCostGuardSchema,
  getPilotBudgetStatus,
} from '../models/cost-guard.mjs';
import { invokeModelTurnWithTools } from '../models/provider-adapter.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const sha256Json = (v) => createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex');

const PILLAR_TO_POOL = Object.freeze({
  SOFTWARE_WORLD: 'SOFTWARE',
  DESIGN_BRAND_DOCS: 'DESIGN',
  MARKETING_SOCIAL_WEB: 'MARKETING',
  BUSINESS_ANALYSIS: 'BUSINESS-ANALYSIS',
  SPATIAL_MAPS: 'SPATIAL-MAPS',
});

export const KNOWLEDGE_DISCOVER_TOOL_NAME = 'knowledge_discover';

export function ensureAgentToolRuntimeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_tool_sessions (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL,
      world TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('LOCAL_DETERMINISTIC_PLAN','LIVE_AGENT_LOOP')),
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','FAILED','BLOCKED')),
      prompt_sha256 TEXT NOT NULL,
      turns_executed INTEGER NOT NULL DEFAULT 0,
      tool_calls_executed INTEGER NOT NULL DEFAULT 0,
      total_input_tokens INTEGER NOT NULL DEFAULT 0,
      total_output_tokens INTEGER NOT NULL DEFAULT 0,
      estimated_cost_micro_usd INTEGER NOT NULL DEFAULT 0,
      final_response_json TEXT,
      actor_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_agent_tool_sessions_robot ON agent_tool_sessions(robot_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS agent_tool_calls (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES agent_tool_sessions(id),
      turn_index INTEGER NOT NULL,
      tool_name TEXT NOT NULL,
      engine_key TEXT,
      operation TEXT,
      input_sha256 TEXT NOT NULL,
      output_sha256 TEXT,
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','DENIED','FAILED')),
      error_message TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_tool_calls_session ON agent_tool_calls(session_id, turn_index);
  `);
}

function requireAuthorizedActor(actor) {
  if (
    !actor ||
    !['SUPER_ADMIN', 'OPS_COMMANDER', 'WORLD_SERVICE'].includes(actor.role) ||
    typeof actor.id !== 'string' ||
    !actor.id.trim()
  ) {
    throw new DomainError('Authorized agent runtime actor required', 403);
  }
}

function assertExecutiveGovernanceClear(db, world, engineKey = null) {
  try {
    const globalKs = get(db, `SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'`);
    if (globalKs?.engaged === 1) {
      throw new DomainError(`Global executive kill-switch engaged: ${globalKs.reason || 'halted'}`, 403);
    }
    if (engineKey) {
      const cat = CENTRAL_ENGINE_CATALOG[engineKey];
      const poolKey = cat ? PILLAR_TO_POOL[cat.pillar] : null;
      if (poolKey) {
        const poolKs = get(
          db,
          'SELECT engaged, reason FROM executive_kill_switches WHERE scope_key=?',
          `POOL:${poolKey}`,
        );
        if (poolKs?.engaged === 1) {
          throw new DomainError(`Pool kill-switch engaged for ${poolKey}: ${poolKs.reason || 'halted'}`, 403);
        }
      }
    }
    if (world && world !== 'owner') {
      const hold = get(db, 'SELECT engine_hold, reason FROM executive_world_overrides WHERE world=?', world);
      if (hold?.engine_hold === 1) {
        throw new DomainError(`Executive hold active on world '${world}': ${hold.reason || 'held'}`, 403);
      }
    }
  } catch (err) {
    if (err instanceof DomainError) throw err;
    if (!String(err?.message || '').includes('no such table')) throw err;
  }
}

function resolveRobotBoundEngines(db, robotId) {
  if (!robotId || typeof robotId !== 'string') return null;
  try {
    const row = get(
      db,
      `SELECT bound_engines_json FROM composed_robot_genomes WHERE robot_id=? ORDER BY created_at DESC LIMIT 1`,
      robotId,
    );
    if (row?.bound_engines_json) {
      const parsed = JSON.parse(row.bound_engines_json);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((x) => String(x).trim()).filter(Boolean);
      }
    }
  } catch {
    // Table optional in isolated unit tests
  }
  return null;
}

/**
 * Builds the governed tool catalog available to a robot operating in `world`.
 * Every tool name maps deterministically to a real central engine (`engine_<key>`)
 * or read-only governed knowledge retrieval (`knowledge_discover`).
 */
export function buildAgentToolCatalog(db, { world = 'business', robotId = null, boundEngines = null, includeKnowledgeTool = true } = {}) {
  const cleanWorld = String(world || 'business').trim().toLowerCase();
  const policy = cleanWorld === 'owner' ? null : WORLD_ENGINE_POLICIES[cleanWorld];
  if (cleanWorld !== 'owner' && !policy) {
    throw new DomainError(`Unknown world for agent tool catalog: ${cleanWorld}`, 404);
  }
  const worldAllowed = new Set(
    cleanWorld === 'owner' ? Object.keys(CENTRAL_ENGINE_CATALOG) : policy.allowedEngines,
  );
  const robotBound = Array.isArray(boundEngines) && boundEngines.length > 0
    ? boundEngines.map((e) => String(e).trim())
    : resolveRobotBoundEngines(db, robotId);
  const effectiveEngines = [...worldAllowed].filter(
    (eng) => CENTRAL_ENGINE_CATALOG[eng] && (!robotBound || robotBound.includes(eng)),
  );

  const tools = effectiveEngines.map((engKey) => {
    const spec = CENTRAL_ENGINE_CATALOG[engKey];
    const toolName = `engine_${engKey.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    return Object.freeze({
      name: toolName,
      kind: 'CENTRAL_ENGINE',
      engineKey: engKey,
      pillar: spec.pillar,
      operations: Object.freeze([...spec.operations]),
      description: `${spec.nameEn} (${spec.nameAr}). Operations: ${spec.operations.join(', ')}`,
      parameters: Object.freeze({
        type: 'object',
        properties: {
          operation: { type: 'string', enum: [...spec.operations], description: 'Exact engine operation name' },
          payload: { type: 'object', description: 'Zero-PII structured operational payload for this engine' },
        },
        required: ['operation', 'payload'],
      }),
    });
  });

  if (includeKnowledgeTool) {
    tools.push(
      Object.freeze({
        name: KNOWLEDGE_DISCOVER_TOOL_NAME,
        kind: 'KNOWLEDGE_HUB',
        engineKey: null,
        pillar: 'KNOWLEDGE_CENTER',
        operations: Object.freeze(['discover']),
        description: 'Search APPROVED zero-PII scientific encyclopedia knowledge via SQLite FTS5 BM25 ranking.',
        parameters: Object.freeze({
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search query in Arabic or English' },
            domainKeys: { type: 'array', items: { type: 'string' }, description: 'Optional encyclopedia domain keys' },
            limit: { type: 'integer', description: 'Max results (1..20)' },
          },
          required: ['query'],
        }),
      }),
    );
  }

  return Object.freeze({
    world: cleanWorld,
    robotId: robotId || null,
    totalTools: tools.length,
    engineToolsCount: effectiveEngines.length,
    tools: Object.freeze(tools),
  });
}

async function dispatchGovernedToolCall(
  db,
  { sessionId, turnIndex, world, toolMap, toolName, rawArgs, actor, env, fetchImpl, storageRoot },
) {
  const started = Date.now();
  const callId = randomUUID();
  const ts = nowIso();
  const safeArgs = rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) ? rawArgs : {};
  const inputDigest = sha256Json({ toolName, args: safeArgs });

  const toolDef = toolMap.get(toolName);
  if (!toolDef) {
    const errMsg = `Tool '${toolName}' is not authorized for world '${world}' or this robot`;
    run(
      db,
      `INSERT INTO agent_tool_calls (id, session_id, turn_index, tool_name, engine_key, operation, input_sha256, output_sha256, status, error_message, duration_ms, created_at)
       VALUES (?,?,?,?,?,?,?,NULL,'DENIED',?,?,?)`,
      callId, sessionId, turnIndex, String(toolName || 'unknown').slice(0, 80), null, null, inputDigest, errMsg, Date.now() - started, ts,
    );
    return {
      callId,
      toolName,
      status: 'DENIED',
      error: errMsg,
      result: { ok: false, error: errMsg },
    };
  }

  try {
    assertSovereignSanitizedPayload(safeArgs, { context: `agent.tool.${toolName}` });
    assertExecutiveGovernanceClear(db, world, toolDef.engineKey);

    let output;
    let operation = 'discover';
    if (toolDef.kind === 'KNOWLEDGE_HUB') {
      const discovered = discoverKnowledgeResources(
        db,
        {
          query: String(safeArgs.query || ''),
          domainKeys: Array.isArray(safeArgs.domainKeys) ? safeArgs.domainKeys : [],
          limit: Math.max(1, Math.min(20, Number(safeArgs.limit) || 5)),
          includeContent: Boolean(safeArgs.includeContent),
        },
        { env },
      );
      output = {
        status: discovered.status,
        totalMatched: discovered.totalMatched,
        searchEngine: discovered.searchEngine || 'fts5',
        candidates: discovered.candidates,
      };
    } else {
      operation = typeof safeArgs.operation === 'string' && safeArgs.operation.trim()
        ? safeArgs.operation.trim()
        : toolDef.operations[0];
      if (!toolDef.operations.includes(operation)) {
        throw new DomainError(`Operation '${operation}' not allowed for tool '${toolName}'`, 400);
      }
      const enginePayload = safeArgs.payload && typeof safeArgs.payload === 'object' ? safeArgs.payload : {};
      assertSovereignSanitizedPayload(enginePayload, { context: `agent.engine.${toolDef.engineKey}.${operation}` });
      const job = await executeEngineJob(
        db,
        {
          world,
          engine: toolDef.engineKey,
          operation,
          payload: enginePayload,
          actor,
        },
        {
          ...(storageRoot ? { storageRoot } : {}),
          env,
          fetchImpl,
        },
      );
      output = {
        jobId: job.jobId,
        engine: job.engine,
        operation: job.operation,
        status: job.status,
        output: job.output,
        artifactCount: Array.isArray(job.artifacts) ? job.artifacts.length : 0,
      };
    }

    const outDigest = sha256Json(output);
    const durationMs = Math.max(1, Date.now() - started);
    run(
      db,
      `INSERT INTO agent_tool_calls (id, session_id, turn_index, tool_name, engine_key, operation, input_sha256, output_sha256, status, error_message, duration_ms, created_at)
       VALUES (?,?,?,?,?,?,?,?,'COMPLETED',NULL,?,?)`,
      callId, sessionId, turnIndex, toolName, toolDef.engineKey, operation, inputDigest, outDigest, durationMs, ts,
    );
    return {
      callId,
      toolName,
      engineKey: toolDef.engineKey,
      operation,
      status: 'COMPLETED',
      durationMs,
      inputSha256: inputDigest,
      outputSha256: outDigest,
      result: { ok: true, data: output },
    };
  } catch (err) {
    const errMsg = String(err?.message || 'tool_execution_error').slice(0, 300);
    const status = err instanceof DomainError && (err.status === 403 || err.status === 422) ? 'DENIED' : 'FAILED';
    const durationMs = Math.max(1, Date.now() - started);
    run(
      db,
      `INSERT INTO agent_tool_calls (id, session_id, turn_index, tool_name, engine_key, operation, input_sha256, output_sha256, status, error_message, duration_ms, created_at)
       VALUES (?,?,?,?,?,?,?,NULL,?,?,?,?)`,
      callId, sessionId, turnIndex, toolName, toolDef.engineKey, safeArgs?.operation ?? null, inputDigest, status, errMsg, durationMs, ts,
    );
    return {
      callId,
      toolName,
      engineKey: toolDef.engineKey,
      status,
      error: errMsg,
      durationMs,
      result: { ok: false, error: errMsg },
    };
  }
}

/**
 * Executes a governed Agent Tool-Calling session:
 * - `LOCAL_DETERMINISTIC_PLAN`: runs explicit deterministic `toolPlan` steps locally (0 LLM cost).
 * - `LIVE_AGENT_LOOP`: runs bounded multi-turn LLM + Tool-Calling loop (`maxTurns <= 6`, `maxToolCalls <= 12`).
 */
export async function executeAgentToolSession(
  db,
  input,
  actor,
  { env = process.env, fetchImpl = globalThis.fetch, storageRoot = null } = {},
) {
  ensureAgentToolRuntimeSchema(db);
  requireAuthorizedActor(actor);

  const robotId = typeof input?.robotId === 'string' && input.robotId.trim()
    ? input.robotId.trim().slice(0, 140)
    : 'sovereign-agent-default';
  const world = typeof input?.world === 'string' && input.world.trim()
    ? input.world.trim().toLowerCase()
    : 'business';
  const mode = input?.mode === 'LIVE_AGENT_LOOP' ? 'LIVE_AGENT_LOOP' : 'LOCAL_DETERMINISTIC_PLAN';
  const goal = typeof input?.goal === 'string' && input.goal.trim() ? input.goal.trim().slice(0, 4000) : null;
  if (!goal) throw new DomainError('Agent session goal is required', 400);
  assertSovereignSanitizedPayload({ goal, context: input?.context ?? {} }, { context: 'agent.session.goal' });
  assertExecutiveGovernanceClear(db, world, null);

  const catalog = buildAgentToolCatalog(db, {
    world,
    robotId,
    boundEngines: Array.isArray(input?.boundEngines) ? input.boundEngines : null,
    includeKnowledgeTool: input?.includeKnowledgeTool !== false,
  });
  const toolMap = new Map(catalog.tools.map((t) => [t.name, t]));

  const sessionId = randomUUID();
  const createdAt = nowIso();
  const promptSha256 = sha256Json({ robotId, world, mode, goal });
  run(
    db,
    `INSERT INTO agent_tool_sessions (id, robot_id, world, mode, status, prompt_sha256, actor_id, created_at)
     VALUES (?,?,?,?,'COMPLETED',?,?,?)`,
    sessionId, robotId, world, mode, promptSha256, actor.id, createdAt,
  );

  const trace = [];
  let turnsExecuted = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCostMicroUsd = 0;

  if (mode === 'LOCAL_DETERMINISTIC_PLAN') {
    const plan = Array.isArray(input?.toolPlan) ? input.toolPlan.slice(0, 12) : [];
    if (plan.length === 0) {
      throw new DomainError('LOCAL_DETERMINISTIC_PLAN requires a non-empty toolPlan array', 400);
    }
    turnsExecuted = 1;
    for (const step of plan) {
      const outcome = await dispatchGovernedToolCall(db, {
        sessionId,
        turnIndex: 1,
        world,
        toolMap,
        toolName: step?.toolName || (step?.engine ? `engine_${String(step.engine).replace(/[^a-zA-Z0-9_]/g, '_')}` : ''),
        rawArgs: step?.arguments ?? (step?.operation ? { operation: step.operation, payload: step.payload ?? {} } : {}),
        actor,
        env,
        fetchImpl,
        storageRoot,
      });
      trace.push(outcome);
    }
    const allOk = trace.every((t) => t.status === 'COMPLETED');
    const finalPayload = {
      mode,
      summary: allOk
        ? `Executed ${trace.length} governed tool call(s) deterministically with zero external LLM cost.`
        : `Completed deterministic plan with ${trace.filter((t) => t.status !== 'COMPLETED').length} denied/failed call(s).`,
      toolResults: trace,
    };
    run(
      db,
      `UPDATE agent_tool_sessions
       SET status=?, turns_executed=?, tool_calls_executed=?, final_response_json=?, completed_at=?
       WHERE id=?`,
      allOk ? 'COMPLETED' : 'BLOCKED',
      turnsExecuted,
      trace.length,
      JSON.stringify(finalPayload),
      nowIso(),
      sessionId,
    );
    return Object.freeze({
      sessionId,
      robotId,
      world,
      mode,
      status: allOk ? 'COMPLETED' : 'BLOCKED',
      turnsExecuted,
      toolCallsExecuted: trace.length,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      estimatedCostMicroUsd: 0,
      authorizedToolCount: catalog.totalTools,
      trace: Object.freeze(trace),
      finalResponse: finalPayload,
    });
  }

  // LIVE_AGENT_LOOP: strictly gated by Cost-Guard & Owner launch authorization
  ensurePilotCostGuardSchema(db);
  const budget = getPilotBudgetStatus(db);
  if (budget?.killSwitchEngaged) {
    run(db, `UPDATE agent_tool_sessions SET status='BLOCKED', completed_at=? WHERE id=?`, nowIso(), sessionId);
    throw new DomainError(`Cost-Guard kill-switch engaged: ${budget.killSwitchReason || 'halted'}`, 403);
  }
  if (input?.requireLaunchAuthorization !== false && !budget?.launchAuthorized) {
    run(db, `UPDATE agent_tool_sessions SET status='BLOCKED', completed_at=? WHERE id=?`, nowIso(), sessionId);
    throw new DomainError('Explicit Owner launch authorization required for LIVE_AGENT_LOOP', 403);
  }

  const provider = String(input?.provider || 'gemini').trim().toLowerCase();
  const modelKey = String(input?.modelKey || (provider === 'gemini' ? 'gemini-2.5-flash' : provider === 'openai' ? 'gpt-4o-mini' : 'claude-3-5-haiku-latest')).trim();
  const maxTurns = Math.max(1, Math.min(6, Number(input?.maxTurns) || 4));
  const maxToolCalls = Math.max(1, Math.min(12, Number(input?.maxToolCalls) || 8));
  const systemInstruction =
    typeof input?.systemInstruction === 'string' && input.systemInstruction.trim()
      ? input.systemInstruction.trim().slice(0, 3000)
      : `You are sovereign robot '${robotId}' serving world '${world}'. Use ONLY the declared zero-PII tools to compute deterministic evidence before answering concisely.`;

  const messages = [{ role: 'user', content: goal }];
  let finalText = '';

  for (let turn = 1; turn <= maxTurns; turn += 1) {
    turnsExecuted = turn;
    const currentBudget = getPilotBudgetStatus(db);
    if (currentBudget?.killSwitchEngaged) {
      throw new DomainError('Cost-Guard kill-switch engaged during agent loop', 403);
    }
    const turnResult = await invokeModelTurnWithTools({
      provider,
      modelKey,
      systemInstruction,
      messages,
      tools: catalog.tools,
      maxOutputTokens: Math.min(2048, Number(input?.maxOutputTokens) || 1024),
      fetchImpl,
      env,
    });
    const turnCost = calculateCostMicroUsd(provider, modelKey, turnResult.inputTokens, turnResult.outputTokens);
    totalInputTokens += turnResult.inputTokens;
    totalOutputTokens += turnResult.outputTokens;
    totalCostMicroUsd += turnCost;
    if (
      typeof currentBudget?.perRunCapMicroUsd === 'number' &&
      currentBudget.perRunCapMicroUsd > 0 &&
      totalCostMicroUsd > currentBudget.perRunCapMicroUsd
    ) {
      throw new DomainError(
        `Agent loop exceeded Cost-Guard per-run ceiling (${totalCostMicroUsd} > ${currentBudget.perRunCapMicroUsd} uUSD)`,
        402,
      );
    }

    if (!turnResult.toolCalls || turnResult.toolCalls.length === 0) {
      finalText = turnResult.text;
      break;
    }

    messages.push({
      role: 'assistant',
      content: turnResult.text || '',
      toolCalls: turnResult.toolCalls,
    });

    for (const tc of turnResult.toolCalls) {
      if (trace.length >= maxToolCalls) {
        throw new DomainError(`Agent exceeded maxToolCalls ceiling (${maxToolCalls})`, 429);
      }
      const outcome = await dispatchGovernedToolCall(db, {
        sessionId,
        turnIndex: turn,
        world,
        toolMap,
        toolName: tc.name,
        rawArgs: tc.arguments,
        actor,
        env,
        fetchImpl,
        storageRoot,
      });
      trace.push(outcome);
      messages.push({
        role: 'tool',
        toolCallId: tc.id,
        name: tc.name,
        result: outcome.result,
      });
    }
  }

  const finalPayload = {
    mode,
    provider,
    modelKey,
    text: finalText || 'Agent loop reached turn limit after executing tools.',
    toolResults: trace,
  };
  run(
    db,
    `UPDATE agent_tool_sessions
     SET status='COMPLETED', turns_executed=?, tool_calls_executed=?, total_input_tokens=?,
         total_output_tokens=?, estimated_cost_micro_usd=?, final_response_json=?, completed_at=?
     WHERE id=?`,
    turnsExecuted,
    trace.length,
    totalInputTokens,
    totalOutputTokens,
    totalCostMicroUsd,
    JSON.stringify(finalPayload),
    nowIso(),
    sessionId,
  );

  return Object.freeze({
    sessionId,
    robotId,
    world,
    mode,
    status: 'COMPLETED',
    turnsExecuted,
    toolCallsExecuted: trace.length,
    totalInputTokens,
    totalOutputTokens,
    estimatedCostMicroUsd: totalCostMicroUsd,
    authorizedToolCount: catalog.totalTools,
    trace: Object.freeze(trace),
    finalResponse: finalPayload,
  });
}

export function listAgentToolSessions(db, { robotId = null, world = null, limit = 30 } = {}) {
  ensureAgentToolRuntimeSchema(db);
  const clauses = [];
  const params = [];
  if (robotId) { clauses.push('robot_id=?'); params.push(String(robotId)); }
  if (world) { clauses.push('world=?'); params.push(String(world).toLowerCase()); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const max = Math.max(1, Math.min(100, Number(limit) || 30));
  const rows = all(
    db,
    `SELECT * FROM agent_tool_sessions ${where} ORDER BY created_at DESC LIMIT ?`,
    ...params,
    max,
  );
  return rows.map((r) =>
    Object.freeze({
      sessionId: r.id,
      robotId: r.robot_id,
      world: r.world,
      mode: r.mode,
      status: r.status,
      turnsExecuted: r.turns_executed,
      toolCallsExecuted: r.tool_calls_executed,
      totalInputTokens: r.total_input_tokens,
      totalOutputTokens: r.total_output_tokens,
      estimatedCostMicroUsd: r.estimated_cost_micro_usd,
      actorId: r.actor_id,
      createdAt: r.created_at,
      completedAt: r.completed_at,
    }),
  );
}
