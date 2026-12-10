import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import {
  authorizePilotLaunch,
  calculateCostMicroUsd,
  ensurePilotCostGuardSchema,
  EXPLICIT_LAUNCH_PHRASES,
  getPilotBudgetStatus,
  recordIntelligenceCenterEntry,
  updatePilotBudgetControls,
} from '../src/models/cost-guard.mjs';
import {
  invokeModelProvider,
  isProviderConfigured,
  ProviderAdapterError,
} from '../src/models/provider-adapter.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import {
  executePilotRobotMission,
  getPilotTrioOverview,
  provisionPilotTrio,
  setPilotRobotStatus,
} from '../src/factory/pilot-trio.mjs';

const OWNER = { id: 'owner:jenan-sovereign-test', role: 'SUPER_ADMIN' };

test('sovereign_deterministic runs real interactive multi-world robot tasks with 0 API keys, 0 network calls, and $0 cost', async () => {
  assert.equal(isProviderConfigured('sovereign_deterministic', {}), true);

  const result = await invokeModelProvider({
    provider: 'sovereign_deterministic',
    modelKey: 'jenan-deterministic-v1',
    systemInstruction: 'أنت روبوت تحليلي سيادي يعمل عبر عوالم جنان الخمسة.',
    userPrompt:
      'تحليل متجر إلكتروني: رصدنا تسرب أرباح بنسبة 14.5% وخسارة في 3 منتجات وفق المرجع KB-STORES-2026.',
    fetchImpl: () => {
      throw new Error('sovereign_deterministic must NEVER perform outbound network calls');
    },
    env: {},
  });

  assert.equal(result.provider, 'sovereign_deterministic');
  assert.equal(result.modelKey, 'jenan-deterministic-v1');
  assert.equal(result.structured.structuredValid, true);
  assert.equal(result.structured.risk_level, 'HIGH');
  assert.ok(result.structured.citations.includes('KB-STORES-2026'));
  assert.ok(result.structured.findings.length >= 3);
  assert.ok(result.structured.recommendations.length >= 2);

  const cost = calculateCostMicroUsd(
    'sovereign_deterministic',
    'jenan-deterministic-v1',
    result.inputTokens,
    result.outputTokens,
  );
  assert.equal(cost, 0);
});

test('sovereign_local connects cleanly to self-hosted Ollama/vLLM (loopback) with $0 cost and blocks insecure remote HTTP', async () => {
  assert.equal(isProviderConfigured('sovereign_local', {}), false);
  assert.equal(
    isProviderConfigured('sovereign_local', { JENAN_LOCAL_LLM_BASE_URL: 'http://127.0.0.1:11434/v1' }),
    true,
  );

  let calledUrl = '';
  let calledBody = null;
  const mockFetch = async (url, init) => {
    calledUrl = url;
    calledBody = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  summary_ar: 'تم تحليل طلب المتجر محلياً عبر Qwen 2.5 دون مغادرة الخادم.',
                  findings: ['المخزون مطابق لطلبات المتجر'],
                  recommendations: ['تحديث تسعير الصنف الأعلى طلباً'],
                  risk_level: 'LOW',
                  confidence: 0.94,
                  citations: ['WORLD-STORES-01'],
                  limitations: [],
                }),
              },
            },
          ],
          usage: { prompt_tokens: 180, completion_tokens: 95 },
        }),
    };
  };

  const res = await invokeModelProvider({
    provider: 'sovereign_local',
    modelKey: 'qwen2.5:7b-instruct',
    systemInstruction: 'Sovereign Jenan Assistant',
    userPrompt: 'افحص أداء المتجر الإلكتروني ومخزونه.',
    fetchImpl: mockFetch,
    env: { JENAN_LOCAL_LLM_BASE_URL: 'http://127.0.0.1:11434/v1' },
  });

  assert.equal(calledUrl, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(calledBody.model, 'qwen2.5:7b-instruct');
  assert.equal(res.structured.structuredValid, true);
  assert.equal(res.structured.risk_level, 'LOW');
  assert.equal(
    calculateCostMicroUsd('sovereign_local', 'qwen2.5:7b-instruct', res.inputTokens, res.outputTokens),
    0,
  );

  // Security: non-loopback plain HTTP must fail closed
  await assert.rejects(
    () =>
      invokeModelProvider({
        provider: 'sovereign_local',
        modelKey: 'qwen2.5:7b-instruct',
        systemInstruction: 'Test',
        userPrompt: 'Test',
        fetchImpl: mockFetch,
        env: { JENAN_LOCAL_LLM_BASE_URL: 'http://example.com/v1' },
      }),
    (err) => err instanceof ProviderAdapterError && err.code === 'PROVIDER_HTTPS_REQUIRED',
  );
});

test('cost-guard migrates legacy SQLite schema seamlessly and allows switching approvedProvider to sovereign_deterministic and sovereign_local', () => {
  const db = openStore(':memory:');
  try {
    // Simulate legacy SQLite table with old CHECK constraint
    db.exec(`
      CREATE TABLE pilot_budget_config (
        id TEXT PRIMARY KEY CHECK(id = 'default'),
        approved_provider TEXT NOT NULL CHECK(approved_provider IN ('gemini','openai','anthropic')),
        daily_cap_micro_usd INTEGER NOT NULL,
        per_run_cap_micro_usd INTEGER NOT NULL,
        max_output_tokens INTEGER NOT NULL,
        kill_switch_engaged INTEGER NOT NULL DEFAULT 0,
        kill_switch_reason TEXT,
        live_execution_enabled INTEGER NOT NULL DEFAULT 0,
        intelligence_center_entered_at TEXT,
        intelligence_center_entered_by TEXT,
        launch_authorized INTEGER NOT NULL DEFAULT 0,
        launch_authorized_by TEXT,
        launch_authorized_at TEXT,
        launch_command_digest TEXT,
        updated_by TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO pilot_budget_config VALUES (
        'default','gemini',5000000,250000,4096,0,NULL,0,NULL,NULL,0,NULL,NULL,NULL,'owner','2026-01-01T00:00:00.000Z'
      );
    `);

    // Auto-migrate schema
    ensurePilotCostGuardSchema(db);

    const detSnap = updatePilotBudgetControls(
      db,
      { approvedProvider: 'sovereign_deterministic' },
      OWNER,
    );
    assert.equal(detSnap.approvedProvider, 'sovereign_deterministic');

    const localSnap = updatePilotBudgetControls(
      db,
      { approvedProvider: 'sovereign_local' },
      OWNER,
    );
    assert.equal(localSnap.approvedProvider, 'sovereign_local');
    assert.equal(getPilotBudgetStatus(db).approvedProvider, 'sovereign_local');
  } finally {
    db.close();
  }
});

test('Pilot Trio provisions, qualifies in Academy, authorizes launch, and executes LIVE_MODEL end-to-end with sovereign_deterministic ($0, 0 keys, 0 network)', async () => {
  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);
    provisionPilotTrio(db, { validityDays: 90 }, { owner: OWNER });

    // Owner switches approvedProvider to $0 sovereign_deterministic, enters center, and authorizes launch
    updatePilotBudgetControls(db, { approvedProvider: 'sovereign_deterministic' }, OWNER);
    recordIntelligenceCenterEntry(db, OWNER);
    authorizePilotLaunch(
      db,
      {
        explicitLaunchOrder: true,
        commandPhrase: EXPLICIT_LAUNCH_PHRASES[0],
      },
      OWNER,
    );
    updatePilotBudgetControls(db, { liveExecutionEnabled: true }, OWNER);
    setPilotRobotStatus(db, 'commercial', 'ACTIVE_PILOT', OWNER);

    const overview = getPilotTrioOverview(db, { env: {} });
    assert.equal(overview.approvedProvider, 'sovereign_deterministic');
    assert.equal(overview.providerConfigured, true);
    assert.equal(overview.status, 'LAUNCHED');
    assert.equal(overview.provisionedCount, overview.totalSlots);

    const run = await executePilotRobotMission(
      db,
      {
        slotKey: 'commercial',
        title: 'فحص مبيعات المتجر وهامش الربح',
        brief: 'نرصد انخفاضاً في هامش الربح بنسبة 12.5% في فرع الرياض حسب المرجع KB-BIZ-01.',
        mode: 'LIVE',
      },
      OWNER,
      {
        env: {},
        fetchImpl: () => {
          throw new Error('Must NOT perform any external network call under sovereign_deterministic');
        },
      },
    );

    assert.equal(run.mode, 'LIVE_MODEL');
    assert.equal(run.status, 'COMPLETED');
    assert.equal(run.provider, 'sovereign_deterministic');
    assert.equal(run.modelKey, 'jenan-deterministic-v1');
    assert.equal(run.actualCostMicroUsd, 0);
    assert.equal(run.output.structuredValid, true);
    assert.ok(run.output.citations.includes('KB-BIZ-01'));
  } finally {
    db.close();
  }
});
