/**
 * Engine 13/13 (Business Analysis Pool): Comprehensive Khabaya & Jenan-Tanqi Unified Engine.
 * Combines:
 *   1. Comprehensive Khabaya cross-diagnostic synthesis (revenue, cost, margin, leakage, solvency).
 *   2. Jenan-Tanqi expense purification, turnaround savings & break-even before/after delta.
 *   3. Privacy-sanitization verification plan (`REMOVE` / `TOKENIZE` / `KEEP`) + SHA-256 receipt.
 */
import { createHash } from 'node:crypto';
import { DomainError } from '../../core.mjs';
import {
  D,
  ONE,
  ZERO,
  divOrNull,
  nonNegativeD,
  roundNum,
  roundStr,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'comprehensive-khabaya';
export const ENGINE_VERSION = '2.0.0-secret-world';

const REMOVE_PATTERNS = [/national.?id/i, /iqama/i, /passport/i, /iban/i, /card/i, /password/i, /secret/i, /email/i, /phone/i, /mobile/i, /full.?name/i];
const TOKENIZE_PATTERNS = [/customer/i, /client/i, /employee/i, /staff/i, /user.?id/i, /rep/i, /account/i];

function classifyColumns(columns = []) {
  return columns.map((colName) => {
    const col = String(colName || '').trim();
    let action = 'KEEP';
    if (REMOVE_PATTERNS.some((rx) => rx.test(col))) action = 'REMOVE';
    else if (TOKENIZE_PATTERNS.some((rx) => rx.test(col))) action = 'TOKENIZE_SHA256';
    return Object.freeze({ column: col, action });
  });
}

function runTanqiCore(payload) {
  const fixedMonthlyBefore = nonNegativeD(payload.fixedMonthlyCostsBefore ?? 0, 'fixedMonthlyCostsBefore');
  const currentMonthlyRevenue = nonNegativeD(payload.currentMonthlyRevenue ?? 0, 'currentMonthlyRevenue');
  const contributionMarginPct = nonNegativeD(payload.contributionMarginPct ?? 30, 'contributionMarginPct');
  if (contributionMarginPct.lte(0) || contributionMarginPct.gt(100)) {
    throw new DomainError('contributionMarginPct must be in (0, 100]', 400);
  }
  const marginRatio = contributionMarginPct.div(100);

  const rawActions = Array.isArray(payload.purificationActions) ? payload.purificationActions : [];
  let totalMonthlySavings = ZERO;
  const actions = rawActions.map((act, idx) => {
    if (!act || typeof act !== 'object') throw new DomainError(`purificationActions[${idx}] must be an object`, 400);
    const kind = String(act.kind || 'EXPENSE_REDUCTION').toUpperCase();
    const label = typeof act.label === 'string' && act.label.trim() ? act.label.trim() : `ACT-${idx + 1}`;
    const monthlySavings = nonNegativeD(act.monthlySavings ?? 0, `purificationActions[${idx}].monthlySavings`);
    totalMonthlySavings = totalMonthlySavings.plus(monthlySavings);
    return Object.freeze({ kind, label, monthlySavings: roundStr(monthlySavings, 2) });
  });

  const fixedMonthlyAfter = fixedMonthlyBefore.minus(totalMonthlySavings).lt(0)
    ? ZERO
    : fixedMonthlyBefore.minus(totalMonthlySavings);
  const breakEvenRevBefore = fixedMonthlyBefore.div(marginRatio);
  const breakEvenRevAfter = fixedMonthlyAfter.div(marginRatio);
  const breakEvenReductionPct = breakEvenRevBefore.gt(0)
    ? breakEvenRevBefore.minus(breakEvenRevAfter).div(breakEvenRevBefore).times(100)
    : ZERO;

  const estimatedMonthlyProfitBefore = currentMonthlyRevenue.times(marginRatio).minus(fixedMonthlyBefore);
  const estimatedMonthlyProfitAfter = currentMonthlyRevenue.times(marginRatio).minus(fixedMonthlyAfter);

  return Object.freeze({
    fixedMonthlyBefore: roundStr(fixedMonthlyBefore, 2),
    fixedMonthlyAfter: roundStr(fixedMonthlyAfter, 2),
    totalMonthlyPurificationSavings: roundStr(totalMonthlySavings, 2),
    annualizedTurnaroundImpact: roundStr(totalMonthlySavings.times(12), 2),
    breakEvenRevenueBefore: roundStr(breakEvenRevBefore, 2),
    breakEvenRevenueAfter: roundStr(breakEvenRevAfter, 2),
    breakEvenReductionPct: roundStr(breakEvenReductionPct, 2),
    monthlyOperatingProfitBefore: roundStr(estimatedMonthlyProfitBefore, 2),
    monthlyOperatingProfitAfter: roundStr(estimatedMonthlyProfitAfter, 2),
    actionsCount: actions.length,
    actions,
  });
}

export function runComprehensiveKhabaya(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'comprehensive-khabaya' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'sanitizeTable') {
    const columns = Array.isArray(payload.columns) ? payload.columns : [];
    const plan = classifyColumns(columns);
    const receiptDigest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
    return Object.freeze({
      operation: op,
      sanitizationPlan: plan,
      removedCount: plan.filter((c) => c.action === 'REMOVE').length,
      tokenizedCount: plan.filter((c) => c.action === 'TOKENIZE_SHA256').length,
      keptCount: plan.filter((c) => c.action === 'KEEP').length,
      receiptSha256: receiptDigest,
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  if (op === 'tanqiPurify') {
    const tanqi = runTanqiCore(payload);
    return Object.freeze({
      operation: op,
      tanqiPurification: tanqi,
      messages: Object.freeze({
        ar: `تنقية جنان: وفر شهري محقق قدره ${tanqi.totalMonthlyPurificationSavings} وخفض نقطة التعادل بنسبة ${tanqi.breakEvenReductionPct}%.`,
        en: `Jenan Tanqi purification: monthly savings of ${tanqi.totalMonthlyPurificationSavings} and ${tanqi.breakEvenReductionPct}% break-even reduction.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  if (op === 'analyze') {
    const revenue = nonNegativeD(payload.annualRevenue ?? 0, 'annualRevenue');
    const directCost = nonNegativeD(payload.annualCogs ?? 0, 'annualCogs');
    const opex = nonNegativeD(payload.annualOpex ?? 0, 'annualOpex');
    const detectedLeaks = nonNegativeD(payload.totalDetectedLeaks ?? 0, 'totalDetectedLeaks');
    const lossSkuDrain = nonNegativeD(payload.lossMakingSkuDrain ?? 0, 'lossMakingSkuDrain');

    const netOperatingIncome = revenue.minus(directCost).minus(opex);
    const operatingMarginPct = revenue.gt(0) ? netOperatingIncome.div(revenue).times(100) : null;
    const totalRecoverableDrain = detectedLeaks.plus(lossSkuDrain);
    const adjustedOperatingIncome = netOperatingIncome.plus(totalRecoverableDrain);

    const tanqi = payload.fixedMonthlyCostsBefore !== undefined
      ? runTanqiCore(payload)
      : null;

    const columnSanitizationPlan = Array.isArray(payload.columns)
      ? classifyColumns(payload.columns)
      : null;

    const anomalies = [];
    if (netOperatingIncome.lt(0)) anomalies.push('NEGATIVE_OPERATING_INCOME');
    if (totalRecoverableDrain.gt(0) && revenue.gt(0) && totalRecoverableDrain.div(revenue).gte('0.03')) {
      anomalies.push('MATERIAL_RECOVERABLE_LEAK_EXCEEDS_3_PCT_OF_REVENUE');
    }
    if (lossSkuDrain.gt(0)) anomalies.push('ACTIVE_SELLING_AT_LOSS_SKU_DRAIN');

    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        annualRevenue: roundStr(revenue, 2),
        annualCogs: roundStr(directCost, 2),
        annualOpex: roundStr(opex, 2),
        netOperatingIncome: roundStr(netOperatingIncome, 2),
        operatingMarginPct: operatingMarginPct ? roundStr(operatingMarginPct, 2) : null,
        totalRecoverableDrain: roundStr(totalRecoverableDrain, 2),
        projectedPostCleanupIncome: roundStr(adjustedOperatingIncome, 2),
        anomalyFlags: anomalies,
      }),
      tanqiPurification: tanqi,
      columnSanitizationPlan,
      messages: Object.freeze({
        ar: `تحليل خبايا المنشأة الموحد: صافي التشغيل ${roundStr(netOperatingIncome, 2)} مع فرص استرداد قابلة للقياس بقيمة ${roundStr(totalRecoverableDrain, 2)}.`,
        en: `Unified Khabaya diagnostic: net operating income ${roundStr(netOperatingIncome, 2)} with ${roundStr(totalRecoverableDrain, 2)} in quantifiable recoverable drain.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported comprehensive-khabaya operation: ${op}`, 400);
}
