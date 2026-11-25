import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openStore, CATALOG } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import {
  PILOT_TRIO_SPEC,
  provisionPilotTrio,
  executePilotRobotMission,
  setPilotRobotStatus,
  updatePilotBudgetControls,
  recordIntelligenceCenterEntry,
  authorizePilotLaunch,
  revokePilotLaunch,
} from '../src/factory/pilot-trio.mjs';
import {
  APPROVED_LOWEST_COST_PROVIDER,
  calculateCostMicroUsd,
  getPilotBudgetStatus,
  reservePilotBudget,
  settlePilotBudget,
  releasePilotBudget,
} from '../src/models/cost-guard.mjs';
import { invokeModelProvider, ProviderAdapterError } from '../src/models/provider-adapter.mjs';
import { createGeneticPilotFactory } from '../src/factory/genetic-runtime.mjs';
import { createServer } from '../src/server.mjs';
import { createOwnerPortalClient, createPilotTrioPortalClient } from '../src/bridge-client.mjs';

const OWNER = { id: 'usr_owner_super_admin_001', role: 'SUPER_ADMIN' };
const ADMIN = { id: 'usr_regular_admin', role: 'ADMIN' };
const FAKE_GEMINI_KEY = 'AIzaSyTestOnlyDoNotUseRealKey1234567890';
const secret = () => randomBytes(32).toString('hex');

function makeMockGeminiFetch(captured = [], responseOverride = null) {
  return async (url, init) => {
    captured.push({ url, init });
    if (responseOverride) return responseOverride(url, init);
    return new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary_ar: 'تحليل محكوم ناجح عبر Google Gemini بأقل تكلفة.',
                    findings: ['انضباط البوابات الأمنية والشهادات سارٍ [1].'],
                    recommendations: ['اعتماد المراجعة البشرية قبل أي إجراء تنفيذي.'],
                    risk_level: 'LOW',
                    confidence: 0.94,
                    citations: ['[1]'],
                    limitations: ['التحليل استشاري محكوم بمدخلات المهمة فقط.'],
                    campaign_blueprint: {
                      positioning_ar: 'منصة ذكاء أعمال سعودية تعيد بناء هوامش الربح بدقة تشغيلية مثبتة.',
                      target_audiences: [
                        {
                          segment_ar: 'ملاك منشآت التجزئة والمطاعم في السعودية',
                          pain_point_ar: 'تسرّب المبيعات والمخزون دون رؤية يومية واضحة',
                          desire_ar: 'قرارات سريعة ترفع الربحية الصافية بثقة',
                          objection_handler_ar: 'تقارير حقيقية من بيانات منشأتك دون أرقام مفترضة',
                        },
                      ],
                      ad_variants: [
                        {
                          platform: 'Snapchat',
                          angle_ar: 'PAS — كشف التسرب الخفي',
                          hook_3s_ar: 'هل تعرف كم يخسرك فرعك الأضعف أسبوعيًا دون أن تشعر؟',
                          headline_ar: 'اكشف خبايا مبيعاتك ومخزونك خلال دقائق',
                          primary_text_ar: 'ارفع بيانات مبيعاتك ومشترياتك في جنان برو واحصل على تشخيص فوري للفروع والهوامش بتوصيات عملية جاهزة للتنفيذ.',
                          cta_ar: 'ابدأ التشخيص الآن',
                          visual_direction_ar: 'لقطة سريعة للوحة أرقام متباينة باللون الياقوتي ثم تحولها لخطة إنقاذ واضحة',
                        },
                      ],
                      channel_plan: [
                        { channel: 'Snapchat', budget_share_pct: 40, funnel_stage: 'TOFU', objective_ar: 'انتشار وجذب ملاك المنشآت' },
                        { channel: 'Google Search', budget_share_pct: 35, funnel_stage: 'BOFU', objective_ar: 'اصطياد نية البحث المباشر' },
                        { channel: 'Instagram', budget_share_pct: 25, funnel_stage: 'MOFU', objective_ar: 'إعادة استهداف وإثبات القيمة' },
                      ],
                      content_calendar_7d: ['اليوم 1: إطلاق فيديو خطاف التسرب المالي على سناب شات وتيك توك'],
                      tracking_and_kpis: ['ربط UTM موحد + Pixel + CAPI لقياس CPA وجودة العملاء المحتملين'],
                      ab_tests: ['اختبار خطاف الخسارة الصامتة مقابل خطاف مضاعفة الهامش'],
                    },
                  }),
                },
              ],
            },
          },
        ],
        usageMetadata: {
          promptTokenCount: 420,
          candidatesTokenCount: 180,
          totalTokenCount: 600,
        },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
}

test('Gemini lowest-cost adapter sends API key strictly via x-goog-api-key header, never URL, and sanitizes errors', async () => {
  const captured = [];
  const res = await invokeModelProvider({
    provider: 'gemini',
    modelKey: 'gemini-2.5-flash-lite',
    systemInstruction: 'System prompt',
    userPrompt: 'Analyze operational readiness',
    maxOutputTokens: 512,
    fetchImpl: makeMockGeminiFetch(captured),
    env: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY },
  });

  assert.equal(captured.length, 1);
  assert.equal(
    captured[0].url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent',
  );
  assert.ok(!captured[0].url.includes(FAKE_GEMINI_KEY), 'API key must NEVER appear in URL');
  assert.equal(captured[0].init.headers['x-goog-api-key'], FAKE_GEMINI_KEY);
  assert.equal(captured[0].init.redirect, 'error');
  assert.equal(res.inputTokens, 420);
  assert.equal(res.outputTokens, 180);
  assert.equal(res.structured.structuredValid, true);
  assert.equal(res.structured.risk_level, 'LOW');

  await assert.rejects(
    () =>
      invokeModelProvider({
        provider: 'gemini',
        modelKey: 'gemini-2.5-flash-lite',
        systemInstruction: 'Sys',
        userPrompt: 'Test',
        fetchImpl: makeMockGeminiFetch([]),
        env: {},
      }),
    (err) => err instanceof ProviderAdapterError && err.status === 503 && err.message === 'PROVIDER_KEY_NOT_CONFIGURED:GEMINI',
  );

  await assert.rejects(
    () =>
      invokeModelProvider({
        provider: 'gemini',
        modelKey: 'gemini-2.5-flash-lite',
        systemInstruction: 'Sys',
        userPrompt: 'Test',
        fetchImpl: async () => new Response(`Unauthorized key ${FAKE_GEMINI_KEY}`, { status: 401 }),
        env: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY },
      }),
    (err) => err instanceof ProviderAdapterError && !err.message.includes(FAKE_GEMINI_KEY),
  );
});

test('cost guard enforces Intelligence Center entry, explicit launch order, kill-switch, per-run cap, daily cap, and atomic settlement', () => {
  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);
    assert.equal(calculateCostMicroUsd('gemini', 'gemini-2.5-flash-lite', 1_000_000, 1_000_000), 500_000);
    assert.equal(calculateCostMicroUsd('gemini', 'gemini-2.5-flash', 1_000_000, 1_000_000), 2_800_000);

    // 1. Blocked before owner enters Intelligence Center
    assert.throws(
      () =>
        reservePilotBudget(
          db,
          {
            runId: 'run-before-entry',
            slotKey: 'operational',
            provider: 'gemini',
            modelKey: 'gemini-2.5-flash-lite',
            estimatedInputTokens: 500,
            maxOutputTokens: 500,
          },
          OWNER,
        ),
      /OWNER_MUST_ENTER_INTELLIGENCE_CENTER_FIRST/,
    );

    // 2. Launch cannot be authorized before owner enters Intelligence Center
    assert.throws(
      () => authorizePilotLaunch(db, { explicitLaunchOrder: true, commandPhrase: 'أمر انطلاق صريح' }, OWNER),
      /OWNER_MUST_ENTER_INTELLIGENCE_CENTER_FIRST/,
    );

    // 3. Provision 3 robots first (production ends locked in CERTIFIED_READY)
    provisionPilotTrio(db, {}, { owner: OWNER });

    // 4. Owner enters Intelligence Center -> STILL not launched!
    const afterEntry = recordIntelligenceCenterEntry(db, OWNER, { source: '/admin/intelligence' });
    assert.equal(afterEntry.intelligenceCenterEntered, true);
    assert.equal(afterEntry.launchAuthorized, false);
    assert.equal(afterEntry.launchStatus, 'OWNER_ENTERED_AWAITING_EXPLICIT_COMMAND');

    assert.throws(
      () =>
        reservePilotBudget(
          db,
          {
            runId: 'run-before-launch',
            slotKey: 'operational',
            provider: 'gemini',
            modelKey: 'gemini-2.5-flash-lite',
            estimatedInputTokens: 500,
            maxOutputTokens: 500,
          },
          OWNER,
        ),
      /PILOT_LAUNCH_NOT_AUTHORIZED/,
    );

    // 5. Wrong/missing launch phrase rejected
    assert.throws(
      () => authorizePilotLaunch(db, { explicitLaunchOrder: true, commandPhrase: 'start' }, OWNER),
      /EXPLICIT_LAUNCH_COMMAND_REQUIRED/,
    );

    // 6. Explicit launch command authorizes launch, but live mode still requires explicit enable
    const afterLaunch = authorizePilotLaunch(
      db,
      { explicitLaunchOrder: true, commandPhrase: 'أمر انطلاق صريح' },
      OWNER,
    );
    assert.equal(afterLaunch.launchAuthorized, true);
    assert.equal(afterLaunch.launchStatus, 'LAUNCHED_BY_OWNER');

    assert.throws(
      () =>
        reservePilotBudget(
          db,
          {
            runId: 'run-live-off',
            slotKey: 'operational',
            provider: 'gemini',
            modelKey: 'gemini-2.5-flash-lite',
            estimatedInputTokens: 500,
            maxOutputTokens: 500,
          },
          OWNER,
        ),
      /PILOT_LIVE_EXECUTION_DISABLED/,
    );

    // Non-owner cannot change controls
    assert.throws(() => updatePilotBudgetControls(db, { liveExecutionEnabled: true }, ADMIN), /SUPER_ADMIN/);

    // Enable live execution with tight cap ($0.02 daily, $0.01 per run)
    updatePilotBudgetControls(
      db,
      { liveExecutionEnabled: true, dailyCapMicroUsd: 20_000, perRunCapMicroUsd: 10_000 },
      OWNER,
    );

    // Unapproved provider rejected
    assert.throws(
      () =>
        reservePilotBudget(
          db,
          {
            runId: 'run-openai',
            slotKey: 'commercial',
            provider: 'openai',
            modelKey: 'gpt-4.1-mini',
            estimatedInputTokens: 100,
            maxOutputTokens: 100,
          },
          OWNER,
        ),
      /PROVIDER_NOT_APPROVED/,
    );

    // Per-run cap exceeded rejected
    assert.throws(
      () =>
        reservePilotBudget(
          db,
          {
            runId: 'run-huge',
            slotKey: 'commercial',
            provider: 'gemini',
            modelKey: 'gemini-2.5-flash',
            estimatedInputTokens: 50_000,
            maxOutputTokens: 4000,
          },
          OWNER,
        ),
      /PER_RUN_SPEND_CAP_EXCEEDED/,
    );

    // Reserve, settle, and verify ledger accounting
    const r1 = reservePilotBudget(
      db,
      {
        runId: 'run-ok-1',
        slotKey: 'operational',
        provider: 'gemini',
        modelKey: 'gemini-2.5-flash-lite',
        estimatedInputTokens: 1000,
        maxOutputTokens: 1000,
      },
      OWNER,
    );
    const settled = settlePilotBudget(db, {
      reservationId: r1.reservationId,
      provider: 'gemini',
      modelKey: 'gemini-2.5-flash-lite',
      inputTokens: 500,
      outputTokens: 500,
    });
    assert.equal(settled.actualMicroUsd, 250);
    assert.equal(getPilotBudgetStatus(db).todaySettledMicroUsd, 250);

    // Reserve & release returns full capacity
    const r2 = reservePilotBudget(
      db,
      {
        runId: 'run-release',
        slotKey: 'operational',
        provider: 'gemini',
        modelKey: 'gemini-2.5-flash-lite',
        estimatedInputTokens: 1000,
        maxOutputTokens: 1000,
      },
      OWNER,
    );
    releasePilotBudget(db, r2.reservationId);
    assert.equal(getPilotBudgetStatus(db).todayReservedMicroUsd, 0);

    // Kill-switch revokes launch immediately and blocks execution
    const killed = updatePilotBudgetControls(db, { killSwitchEngaged: true, killSwitchReason: 'Safety drill' }, OWNER);
    assert.equal(killed.killSwitchEngaged, true);
    assert.equal(killed.launchAuthorized, false);
    assert.equal(killed.liveExecutionEnabled, false);
  } finally {
    db.close();
  }
});

test('Pilot Trio production ends locked in CERTIFIED_READY; LIVE runs only after owner enters center & issues explicit launch command', async () => {
  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);
    assert.equal(privateFactorySnapshot(db).executableRobotsProducedByThisFactory, 0);

    // Non-owner rejected
    assert.throws(() => provisionPilotTrio(db, {}, { owner: ADMIN }), /SUPER_ADMIN/);

    // Provision all 4 robots (Trio + ELITE Marketing & Advertising): MUST end in CERTIFIED_READY with launch locked
    const first = provisionPilotTrio(db, { env: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY } }, { owner: OWNER });
    assert.equal(first.provisioned.length, 4);
    assert.ok(first.provisioned.every((r) => r.created === true && r.state === 'CERTIFIED_READY'));
    assert.equal(first.overview.status, 'PRODUCED_LOCKED');
    assert.equal(first.overview.approvedProvider, APPROVED_LOWEST_COST_PROVIDER);
    assert.equal(first.overview.providerConfigured, true);
    assert.equal(first.overview.activeReadyCount, 4);
    const marketingRobot = first.overview.robots.find((r) => r.slotKey === 'marketing_advertising');
    assert.ok(marketingRobot);
    assert.equal(marketingRobot.modelKey, 'gemini-2.5-pro');
    assert.equal(marketingRobot.academyLevel, 'ELITE');
    // 3 core ELITE playbooks + 4 Advertising Academy Studio/Font/Print/Image playbooks synced automatically
    assert.equal(marketingRobot.pipeline.grantCount, 7);
    assert.equal(first.overview.controls.intelligenceCenterEntered, false);
    assert.equal(first.overview.controls.launchAuthorized, false);
    assert.equal(first.overview.controls.liveExecutionEnabled, false);
    for (const robot of first.overview.robots) {
      assert.equal(robot.state, 'CERTIFIED_READY');
      assert.equal(robot.pipeline.geneticBound, true);
      assert.equal(robot.pipeline.certificationSuitePassed, true);
      assert.equal(robot.pipeline.academyCertified, true);
      assert.equal(robot.pipeline.knowledgeGranted, true);
      assert.equal(robot.pipeline.factoryBatchApproved, true);
      assert.equal(robot.pipeline.readinessVerified, true);
    }

    // Idempotent second provisioning call creates zero duplicates
    const second = provisionPilotTrio(db, {}, { owner: OWNER });
    assert.ok(second.provisioned.every((r) => r.created === false));

    const snapAfterProvision = privateFactorySnapshot(db);
    assert.equal(snapAfterProvision.executableRobotsProducedByThisFactory, 4);
    assert.equal(snapAfterProvision.pilotTrioProvisioned, 4);
    assert.equal(snapAfterProvision.certifiedCandidates, 4);
    assert.equal(snapAfterProvision.externalModelCalls, 0);

    // 1. DRY_RUN works safely with 0 spend before launch
    const dryRun = await executePilotRobotMission(
      db,
      {
        slotKey: 'commercial',
        title: 'فحص تراجع مبيعات فرع الرياض',
        brief: 'تحليل انخفاض مبيعات فرع الرياض بنسبة 14% خلال الربع الأخير مع ارتفاع المخزون الراكد.',
        mode: 'DRY_RUN',
      },
      OWNER,
    );
    assert.equal(dryRun.mode, 'DRY_RUN');
    assert.equal(dryRun.status, 'COMPLETED');
    assert.equal(dryRun.actualCostMicroUsd, 0);
    assert.equal(dryRun.provider, 'gemini');
    assert.equal(dryRun.modelKey, 'gemini-2.5-flash');

    // 2. LIVE mode strictly blocked even if liveExecutionEnabled is toggled BEFORE center entry & launch order
    updatePilotBudgetControls(db, { liveExecutionEnabled: true }, OWNER);
    await assert.rejects(
      () =>
        executePilotRobotMission(
          db,
          {
            slotKey: 'operational',
            title: 'محاولة انطلاق قبل دخول المالك',
            brief: 'يجب رفض التشغيل الحي قبل دخول المالك لمركز الذكاء وإصدار الأمر الصريح.',
            mode: 'LIVE',
          },
          OWNER,
          { fetchImpl: makeMockGeminiFetch([]), env: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY } },
        ),
      /OWNER_MUST_ENTER_INTELLIGENCE_CENTER_FIRST/,
    );

    // 3. Owner enters Intelligence Center, then issues explicit Arabic launch order
    recordIntelligenceCenterEntry(db, OWNER, { source: '/admin/intelligence' });
    await assert.rejects(
      () =>
        executePilotRobotMission(
          db,
          {
            slotKey: 'operational',
            title: 'محاولة انطلاق قبل الأمر الصريح',
            brief: 'يجب رفض التشغيل قبل إصدار أمر الانطلاق الصريح.',
            mode: 'LIVE',
          },
          OWNER,
          { fetchImpl: makeMockGeminiFetch([]), env: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY } },
        ),
      /PILOT_LAUNCH_NOT_AUTHORIZED/,
    );

    authorizePilotLaunch(db, { explicitLaunchOrder: true, commandPhrase: 'أمر انطلاق صريح' }, OWNER);

    // 4. Execute all 3 Pilot Trio robots via mocked Gemini API
    const captured = [];
    for (const spec of PILOT_TRIO_SPEC) {
      const liveRun = await executePilotRobotMission(
        db,
        {
          slotKey: spec.slotKey,
          title: `مهمة تشغيلية حية — ${spec.titleAr}`,
          brief: `تقرير تشخيصي محكوم ضمن نطاق ${spec.domainAr} مع التحقق من الصلاحيات والعزل والمخاطر.`,
          mode: 'LIVE',
        },
        OWNER,
        { fetchImpl: makeMockGeminiFetch(captured), env: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY } },
      );
      assert.equal(liveRun.mode, 'LIVE_MODEL');
      assert.equal(liveRun.status, 'COMPLETED');
      assert.equal(liveRun.provider, 'gemini');
      assert.equal(liveRun.modelKey, spec.preferredModelKey);
      assert.ok(liveRun.actualCostMicroUsd > 0);
      assert.ok(liveRun.missionRunId);
      assert.equal(liveRun.output.structuredValid, true);
      if (spec.slotKey === 'marketing_advertising') {
        assert.ok(liveRun.output.campaign_blueprint?.ad_variants?.length >= 1);
        // 3 core ELITE playbooks + 4 Advertising Academy Creative/Font/Print/Studio playbooks
        assert.equal(liveRun.knowledgeRefs.length, 7);
      }
    }
    assert.equal(captured.length, 4);
    assert.equal(privateFactorySnapshot(db).externalModelCalls, 4);

    // 5. Failed upstream call releases reserved budget cleanly
    const beforeFailSpent = getPilotBudgetStatus(db).todaySpentMicroUsd;
    await assert.rejects(
      () =>
        executePilotRobotMission(
          db,
          {
            slotKey: 'operational',
            title: 'اختبار فشل الشبكة',
            brief: 'اختبار استرداد الميزانية عند فشل المزود.',
            mode: 'LIVE',
          },
          OWNER,
          {
            fetchImpl: async () => new Response('Server error', { status: 503 }),
            env: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY },
          },
        ),
      /PROVIDER_HTTP_503/,
    );
    assert.equal(getPilotBudgetStatus(db).todayReservedMicroUsd, 0);
    assert.equal(getPilotBudgetStatus(db).todaySpentMicroUsd, beforeFailSpent);

    // 6. Revoking launch re-locks everything (requires fresh center entry + explicit launch order)
    const revoked = revokePilotLaunch(db, 'Owner returning to standby', OWNER);
    assert.equal(revoked.launchAuthorized, false);
    assert.equal(revoked.intelligenceCenterEntered, false);
    assert.equal(revoked.liveExecutionEnabled, false);

    // 7. Suspending an individual robot blocks execution
    setPilotRobotStatus(db, 'technical_security', 'SUSPENDED', OWNER);
    await assert.rejects(
      () =>
        executePilotRobotMission(
          db,
          { slotKey: 'technical_security', title: 'تدقيق معلق', brief: 'محاولة تشغيل روبوت معلق', mode: 'DRY_RUN' },
          OWNER,
        ),
      /PILOT_ROBOT_SUSPENDED/,
    );

    // 8. Revoking a gene immediately fails readiness on execution (fail-closed)
    const geneticFactory = createGeneticPilotFactory(CATALOG);
    geneticFactory.revokeGeneSkill(db, 'core.statistical-analysis', 'Emergency security revocation', OWNER);
    await assert.rejects(
      () =>
        executePilotRobotMission(
          db,
          { slotKey: 'commercial', title: 'بعد الإلغاء', brief: 'يجب الرفض فوراً', mode: 'DRY_RUN' },
          OWNER,
        ),
      /GENE_CAPABILITY_REVOKED/,
    );
  } finally {
    db.close();
  }
});

test('Loopback HTTP owner bridge enforces portal auth, owner ID match, center-entry + explicit launch lock, and prelaunch lock', async () => {
  const db = openStore(':memory:');
  const ownerSecret = secret();
  const reviewerSecret = secret();
  const portalSecret = secret();
  const businessSecret = secret();
  const captured = [];

  const { server } = createServer({
    db,
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId: OWNER.id,
    worldTokensJSON: JSON.stringify({ business: businessSecret }),
    prelaunchLock: true,
    allowPilotTrioLive: false,
    modelFetchImpl: makeMockGeminiFetch(captured),
    modelEnv: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/`;

  try {
    const overviewClient = createOwnerPortalClient({ baseUrl, portalToken: portalSecret });
    const pilotClient = createPilotTrioPortalClient({ baseUrl, portalToken: portalSecret });

    // Initial state: NOT_PROVISIONED, fleet NOT_BUILT
    const initial = await overviewClient.getOverview();
    assert.equal(initial.pilotTrio.status, 'NOT_PROVISIONED');
    assert.equal(initial.pilotTrio.approvedProvider, 'gemini');
    assert.equal(initial.pilotTrio.providerConfigured, true);
    assert.equal(initial.components.find((c) => c.key === 'fleet')?.status, 'NOT_BUILT');

    // Business world credential cannot access owner pilot-trio endpoints
    const unauthorizedRes = await fetch(`${baseUrl}api/bridge/owner/pilot-trio`, {
      headers: { authorization: `Bearer ${businessSecret}` },
    });
    assert.equal(unauthorizedRes.status, 401);

    // Wrong SUPER_ADMIN actor ID rejected (403)
    const wrongOwnerRes = await fetch(`${baseUrl}api/bridge/owner/pilot-trio/provision`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: { id: 'usr_imposter', role: 'SUPER_ADMIN' } }),
    });
    assert.equal(wrongOwnerRes.status, 403);

    // Provision Pilot Trio + ELITE Marketing via authorized owner bridge client -> PRODUCED_LOCKED
    const provisioned = await pilotClient.provision({ actor: OWNER });
    assert.equal(provisioned.overview.status, 'PRODUCED_LOCKED');
    assert.equal(provisioned.overview.activeReadyCount, 4);
    assert.equal(provisioned.overview.controls.launchAuthorized, false);

    // Overview honestly shows PRODUCED_AWAITING_OWNER_LAUNCH (NOT launched!)
    const afterProvision = await overviewClient.getOverview();
    assert.equal(afterProvision.factory.executableRobotsProducedByThisFactory, 4);
    assert.equal(afterProvision.components.find((c) => c.key === 'fleet')?.status, 'PRODUCED_AWAITING_OWNER_LAUNCH');
    assert.equal(afterProvision.components.find((c) => c.key === 'pilot_trio')?.status, 'PRODUCED_LOCKED');

    // Attempting launch before entering Intelligence Center fails (403)
    const prematureLaunch = await fetch(`${baseUrl}api/bridge/owner/pilot-trio/launch`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: OWNER, explicitLaunchOrder: true, commandPhrase: 'أمر انطلاق صريح' }),
    });
    assert.equal(prematureLaunch.status, 403);

    // Step 1: Owner enters Intelligence Center
    const entered = await pilotClient.enterCenter({ actor: OWNER, source: '/admin/intelligence' });
    assert.equal(entered.controls.intelligenceCenterEntered, true);
    assert.equal(entered.controls.launchAuthorized, false);

    // Step 2: Owner issues explicit launch order
    const launched = await pilotClient.authorizeLaunch({
      actor: OWNER,
      explicitLaunchOrder: true,
      commandPhrase: 'أمر انطلاق صريح',
    });
    assert.equal(launched.controls.launchAuthorized, true);
    assert.equal(launched.overview.status, 'LAUNCHED');

    const afterLaunch = await overviewClient.getOverview();
    assert.equal(afterLaunch.components.find((c) => c.key === 'fleet')?.status, 'PILOT_ACTIVE');

    // DRY_RUN works even under prelaunchLock
    const dryRes = await pilotClient.executeMission({
      actor: OWNER,
      slotKey: 'technical_security',
      title: 'مراجعة أمنية عبر الجسر',
      brief: 'فحص ضوابط RBAC وStep-Up وعزل العوالم.',
      mode: 'DRY_RUN',
    });
    assert.equal(dryRes.run.mode, 'DRY_RUN');
    assert.equal(dryRes.run.status, 'COMPLETED');

    // LIVE mode blocked with 423 while prelaunchLock=true and allowPilotTrioLive=false
    await pilotClient.updateControls({ actor: OWNER, liveExecutionEnabled: true });
    const blockedLive = await fetch(`${baseUrl}api/bridge/owner/pilot-trio/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: OWNER,
        slotKey: 'operational',
        title: 'محاولة حي أثناء قفل الإطلاق',
        brief: 'يجب رفض التشغيل الحي عند تفعيل قفل الإطلاق دون إذن صريح.',
        mode: 'LIVE',
      }),
    });
    assert.equal(blockedLive.status, 423);
    assert.equal(captured.length, 0);

    // Revoke launch returns state to PRODUCED_LOCKED
    const revoked = await pilotClient.revokeLaunch({ actor: OWNER, reason: 'Standby hold' });
    assert.equal(revoked.overview.status, 'PRODUCED_LOCKED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
