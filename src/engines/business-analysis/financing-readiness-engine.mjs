/**
 * Engine 8/13 (Business Analysis Pool): Financing Readiness Engine.
 * Deterministic creditworthiness, liquidity, DSCR, runway & compliance gate evaluator.
 * Pure stateless math using decimal.js; stores ZERO entity PII.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  divOrNull,
  maybeD,
  nonNegativeD,
  roundNum,
  roundStr,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'financing-readiness';
export const ENGINE_VERSION = '2.0.0-secret-world';

export function runFinancingReadiness(operation = 'evaluate', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'financing-readiness' });
  const op = typeof operation === 'string' ? operation.trim() : 'evaluate';

  if (op === 'evaluate' || op === 'analyze' || op === 'cashBalance') {
    const fin = payload.financials && typeof payload.financials === 'object' ? payload.financials : payload;
    const annualRevenue = maybeD(fin.annualRevenue, 'annualRevenue');
    const ebitda = maybeD(fin.ebitda, 'ebitda');
    const totalDebt = maybeD(fin.totalDebt, 'totalDebt');
    const annualDebtService = maybeD(fin.annualDebtService, 'annualDebtService');
    const cashOnHand = maybeD(fin.cashOnHand, 'cashOnHand');
    const monthlyFixedObligations = maybeD(fin.monthlyFixedObligations, 'monthlyFixedObligations');
    const currentAssets = maybeD(fin.currentAssets, 'currentAssets');
    const currentLiabilities = maybeD(fin.currentLiabilities, 'currentLiabilities');
    const requestedAmount = maybeD(payload.requestedAmount ?? fin.requestedAmount, 'requestedAmount');
    const minDscrTarget = maybeD(payload.minDscrTarget, 'minDscrTarget') ?? D('1.25');

    const dscr = ebitda !== null && annualDebtService !== null
      ? divOrNull(ebitda, annualDebtService, 'annualDebtService')
      : null;
    const currentRatio = currentAssets !== null && currentLiabilities !== null
      ? divOrNull(currentAssets, currentLiabilities, 'currentLiabilities')
      : null;
    const cashRunwayMonths = cashOnHand !== null && monthlyFixedObligations !== null
      ? divOrNull(cashOnHand, monthlyFixedObligations, 'monthlyFixedObligations')
      : null;
    const debtToRevenuePct = totalDebt !== null && annualRevenue !== null && annualRevenue.gt(0)
      ? totalDebt.div(annualRevenue).times(100)
      : null;
    const requestedToRevenuePct = requestedAmount !== null && annualRevenue !== null && annualRevenue.gt(0)
      ? requestedAmount.div(annualRevenue).times(100)
      : null;
    const ebitdaMarginPct = ebitda !== null && annualRevenue !== null && annualRevenue.gt(0)
      ? ebitda.div(annualRevenue).times(100)
      : null;

    const comp = payload.compliance && typeof payload.compliance === 'object' ? payload.compliance : {};
    const operatingMonths = comp.operatingHistoryMonths !== undefined && comp.operatingHistoryMonths !== null
      ? nonNegativeD(comp.operatingHistoryMonths, 'compliance.operatingHistoryMonths')
      : null;

    const gates = [
      Object.freeze({
        gateKey: 'AUDITED_FINANCIAL_STATEMENTS',
        status: comp.hasAuditedStatements === true ? 'PASS' : comp.hasAuditedStatements === false ? 'FAIL' : 'UNAVAILABLE',
      }),
      Object.freeze({
        gateKey: 'TAX_AND_ZATCA_COMPLIANCE',
        status: comp.hasZatcaTaxCompliance === true ? 'PASS' : comp.hasZatcaTaxCompliance === false ? 'FAIL' : 'UNAVAILABLE',
      }),
      Object.freeze({
        gateKey: 'OPERATING_HISTORY_MIN_12_MONTHS',
        status: operatingMonths === null ? 'UNAVAILABLE' : operatingMonths.gte(12) ? 'PASS' : 'FAIL',
      }),
      Object.freeze({
        gateKey: 'DSCR_COVERAGE_THRESHOLD',
        status: dscr === null ? 'UNAVAILABLE' : dscr.gte(minDscrTarget) ? 'PASS' : 'FAIL',
      }),
      Object.freeze({
        gateKey: 'LIQUIDITY_CURRENT_RATIO_MIN_1',
        status: currentRatio === null ? 'UNAVAILABLE' : currentRatio.gte(1) ? 'PASS' : 'FAIL',
      }),
    ];

    const passedGates = gates.filter((g) => g.status === 'PASS').length;
    const failedGates = gates.filter((g) => g.status === 'FAIL').map((g) => g.gateKey);
    const unavailableGates = gates.filter((g) => g.status === 'UNAVAILABLE').map((g) => g.gateKey);

    let readinessBand = 'READY';
    if (failedGates.length > 0) {
      readinessBand = 'NOT_READY';
    } else if (unavailableGates.length > 0) {
      readinessBand = passedGates === 0 ? 'UNAVAILABLE' : 'INCOMPLETE_EVIDENCE';
    }

    return Object.freeze({
      operation: op,
      readinessBand,
      ratios: Object.freeze({
        dscr: dscr ? roundNum(dscr, 4) : null,
        currentRatio: currentRatio ? roundNum(currentRatio, 4) : null,
        cashRunwayMonths: cashRunwayMonths ? roundNum(cashRunwayMonths, 2) : null,
        debtToRevenuePct: debtToRevenuePct ? roundStr(debtToRevenuePct, 2) : null,
        ebitdaMarginPct: ebitdaMarginPct ? roundStr(ebitdaMarginPct, 2) : null,
        requestedToRevenuePct: requestedToRevenuePct ? roundStr(requestedToRevenuePct, 2) : null,
      }),
      gatesSummary: Object.freeze({
        totalGates: gates.length,
        passedCount: passedGates,
        failedCount: failedGates.length,
        unavailableCount: unavailableGates.length,
        failedGateKeys: failedGates,
        unavailableGateKeys: unavailableGates,
      }),
      gates,
      messages: Object.freeze({
        ar: `تقييم الجاهزية التمويلية: ${readinessBand} (نجح ${passedGates} من ${gates.length} ضوابط، فشل ${failedGates.length}، غير متوفر ${unavailableGates.length}).`,
        en: `Financing readiness status: ${readinessBand} (${passedGates}/${gates.length} gates passed, ${failedGates.length} failed, ${unavailableGates.length} unavailable).`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported financing-readiness operation: ${op}`, 400);
}
