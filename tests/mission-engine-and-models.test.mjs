import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import {
  retryDelaySeconds,
  createMissionRun,
  addMissionSubtask,
  addMissionDependency,
  configureMissionRetryPolicy,
  addMissionFallbackPolicy,
  queueMissionRun,
  startMissionRun,
  requestMissionApproval,
  decideMissionApproval,
  escalateMissionRun,
  failMissionAttempt,
  completeMissionRun,
  recordMissionRunEvidence,
  recordMissionRunCost,
  getMissionRunSnapshot,
} from '../src/orchestration/mission-engine.mjs';
import {
  registerAvailableModel,
  configureModelRule,
  setModelReadiness,
  setRoutingRuleReadiness,
  configureModelFallback,
  previewModelRouting,
  recordModelExecutionMetric,
  getModelPerformanceSummary,
} from '../src/models/routing.mjs';

const OWNER = { id: 'owner-1', role: 'SUPER_ADMIN' };
const REVIEWER = { id: 'reviewer-1', role: 'KNOWLEDGE_REVIEWER' };

test('mission engine enforces DAG cycle prevention, retry/fallback transitions, maker-checker approvals, evidence, and costs', () => {
  assert.equal(retryDelaySeconds({ attempt: 1, backoff: 'FIXED', baseDelaySeconds: 10, maximumDelaySeconds: 60 }), 10);
  assert.equal(retryDelaySeconds({ attempt: 3, backoff: 'LINEAR', baseDelaySeconds: 10, maximumDelaySeconds: 60 }), 30);
  assert.equal(retryDelaySeconds({ attempt: 4, backoff: 'EXPONENTIAL', baseDelaySeconds: 10, maximumDelaySeconds: 60 }), 60);

  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    configureMissionRetryPolicy(db, {
      missionId: 'mission-market-audit',
      backoff: 'EXPONENTIAL',
      baseDelaySeconds: 15,
      maximumDelaySeconds: 120,
      maxAttempts: 2,
    }, OWNER);
    addMissionFallbackPolicy(db, {
      missionId: 'mission-market-audit',
      priority: 1,
      name: 'Local Deterministic Fallback',
      provider: 'local-sandbox',
      model: 'deterministic-v1',
    }, OWNER);

    const run = createMissionRun(db, {
      missionId: 'mission-market-audit',
      world: 'business',
      title: 'Quarterly Market Audit',
    }, OWNER);
    assert.equal(run.status, 'CREATED');

    const s1 = addMissionSubtask(db, { runId: run.id, key: 'collect', title: 'Collect approved data', sequence: 1 }, OWNER);
    const s2 = addMissionSubtask(db, { runId: run.id, key: 'analyze', title: 'Analyze indicators', sequence: 2 }, OWNER);
    const s3 = addMissionSubtask(db, { runId: run.id, key: 'report', title: 'Draft report', sequence: 3 }, OWNER);

    addMissionDependency(db, { runId: run.id, predecessorId: s1.id, successorId: s2.id }, OWNER);
    addMissionDependency(db, { runId: run.id, predecessorId: s2.id, successorId: s3.id }, OWNER);
    // Cycle s3 -> s1 must be rejected
    assert.throws(() => addMissionDependency(db, { runId: run.id, predecessorId: s3.id, successorId: s1.id }, OWNER), /cycle/);

    queueMissionRun(db, run.id, OWNER);
    startMissionRun(db, run.id, OWNER);
    // Attempt 1 fails -> RETRY (maxAttempts=2)
    const retryState = failMissionAttempt(db, run.id, 'Transient timeout', OWNER);
    assert.equal(retryState.status, 'RETRY');

    // Attempt 2 starts & fails -> FALLBACK
    startMissionRun(db, run.id, OWNER);
    const fallbackState = failMissionAttempt(db, run.id, 'Primary provider unavailable', OWNER);
    assert.equal(fallbackState.status, 'FALLBACK');

    // Attempt 3 uses fallback policy
    const runningFallback = startMissionRun(db, run.id, OWNER);
    assert.equal(runningFallback.status, 'RUNNING');
    assert.equal(runningFallback.attempts[2].provider, 'local-sandbox');

    // Request approval & test maker-checker enforcement
    const waiting = requestMissionApproval(db, run.id, 'DELIVERY_SIGN_OFF', OWNER);
    assert.equal(waiting.status, 'WAITING_APPROVAL');
    const approvalId = waiting.approvals[0].id;
    escalateMissionRun(db, { runId: run.id, approvalId, level: 2, reason: 'Executive review required' }, OWNER);

    assert.throws(() => decideMissionApproval(db, {
      approvalId,
      approve: true,
      rationale: 'Self-approval attempt',
    }, OWNER), /Independent reviewer required/);

    const resumed = decideMissionApproval(db, {
      approvalId,
      approve: true,
      rationale: 'Verified evidence and scope',
    }, REVIEWER);
    assert.equal(resumed.status, 'RUNNING');

    recordMissionRunEvidence(db, {
      runId: run.id,
      robotId: 'robot-pilot-1',
      type: 'SANDBOX_CHECK',
      description: 'Deterministic check passed',
      verified: true,
    }, REVIEWER);
    recordMissionRunCost(db, {
      runId: run.id,
      provider: 'local-sandbox',
      model: 'deterministic-v1',
      computeCostMinor: 0,
      inputTokens: 120,
      outputTokens: 80,
    }, OWNER);

    const completed = completeMissionRun(db, run.id, { ok: true }, OWNER);
    assert.equal(completed.status, 'COMPLETED');
    assert.equal(completed.evidence.length, 1);
    assert.equal(completed.costs.length, 1);
    assert.ok(completed.history.length >= 10);
    assert.equal(getMissionRunSnapshot(db, run.id).status, 'COMPLETED');
  } finally {
    db.close();
  }
});

test('model routing supports fallback chains, execution metric tracking, and degradation detection without external calls', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const primary = registerAvailableModel(db, {
      provider: 'jenan-local',
      modelKey: 'reasoner-v1',
      displayName: 'Local Reasoner v1',
      capabilities: ['arabic', 'analysis'],
      qualityScore: 90,
      averageLatencyMs: 400,
      inputCostPerMillionMinor: 1000,
      outputCostPerMillionMinor: 2000,
    }, OWNER);
    const backup = registerAvailableModel(db, {
      provider: 'jenan-local',
      modelKey: 'reasoner-fallback-v1',
      displayName: 'Local Fallback v1',
      capabilities: ['arabic', 'analysis'],
      qualityScore: 82,
      averageLatencyMs: 250,
      inputCostPerMillionMinor: 500,
      outputCostPerMillionMinor: 1000,
    }, OWNER);

    setModelReadiness(db, primary.id, true, OWNER);
    setModelReadiness(db, backup.id, true, OWNER);
    const rule = configureModelRule(db, {
      modelId: primary.id,
      taskType: 'market_brief',
      priority: 10,
      requiredCapabilities: ['arabic'],
      minimumQuality: 85,
    }, OWNER);
    setRoutingRuleReadiness(db, rule.id, true, OWNER);
    configureModelFallback(db, { primaryModelId: primary.id, fallbackModelId: backup.id, priority: 1 }, OWNER);

    const preview = previewModelRouting(db, {
      taskType: 'market_brief',
      requiredCapabilities: ['analysis'],
      estimatedInputTokens: 1000,
      estimatedOutputTokens: 500,
    });
    assert.equal(preview.state, 'ELIGIBLE_FOR_MANUAL_APPROVAL');
    assert.equal(preview.modelKey, 'reasoner-v1');
    assert.equal(preview.fallbacks.length, 1);
    assert.equal(preview.fallbacks[0].modelKey, 'reasoner-fallback-v1');
    assert.equal(preview.externalCalls, 0);

    const okMetric = recordModelExecutionMetric(db, {
      modelId: primary.id,
      routingRuleId: rule.id,
      taskType: 'market_brief',
      inputTokens: 1000,
      outputTokens: 500,
      latencyMs: 600,
      qualityScore: 91,
      success: true,
    }, OWNER);
    assert.equal(okMetric.nextAverageLatencyMs, 500);
    assert.equal(okMetric.status, 'ACTIVE');

    const failMetric = recordModelExecutionMetric(db, {
      modelId: primary.id,
      routingRuleId: rule.id,
      taskType: 'market_brief',
      latencyMs: 900,
      success: false,
      error: 'Timeout',
    }, OWNER);
    assert.equal(failMetric.status, 'DEGRADED');

    const summary = getModelPerformanceSummary(db);
    const primarySummary = summary.find((m) => m.id === primary.id);
    assert.equal(primarySummary.totalRuns, 2);
    assert.equal(primarySummary.successfulRuns, 1);
    assert.equal(primarySummary.successRate, 50);
    assert.equal(primarySummary.status, 'DEGRADED');
  } finally {
    db.close();
  }
});
