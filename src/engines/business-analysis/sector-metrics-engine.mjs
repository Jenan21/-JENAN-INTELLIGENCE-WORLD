/**
 * Engine 7/7 (Business Analysis Pool): Sector Metrics Engine.
 * Exact decimal.js sector financial & unit-economics KPI calculation and governed benchmark diffing.
 * Zero-Fabrication: if a governed external benchmark dataset is omitted, benchmark comparison is marked 'unavailable'.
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

export const ENGINE_KEY = 'sector-metrics';
export const ENGINE_VERSION = '2.0.0-secret-world';

function pctRatio(num, den) {
  if (num === null || den === null) return null;
  const r = divOrNull(num, den);
  return r ? r.times(100) : null;
}

export function runSectorMetrics(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'sector-metrics' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'analyze' || op === 'compareToGovernedBenchmark' || op === 'unitEconomics') {
    const sectorCode = typeof payload.sectorCode === 'string' && payload.sectorCode.trim()
      ? payload.sectorCode.trim().toUpperCase()
      : 'UNSPECIFIED';
    const financials = payload.financials && typeof payload.financials === 'object' ? payload.financials : {};

    const revenue = maybeD(financials.revenue, 'financials.revenue');
    const cogs = maybeD(financials.cogs, 'financials.cogs');
    const payroll = maybeD(financials.payroll, 'financials.payroll');
    const rent = maybeD(financials.rent, 'financials.rent');
    const marketingSpend = maybeD(financials.marketingSpend, 'financials.marketingSpend');
    const otherOpex = maybeD(financials.otherOpex, 'financials.otherOpex') ?? D(0);
    const ebitdaDirect = maybeD(financials.ebitda, 'financials.ebitda');

    const grossProfit = revenue !== null && cogs !== null ? revenue.minus(cogs) : null;
    const totalOpexKnown = (payroll ?? D(0)).plus(rent ?? D(0)).plus(marketingSpend ?? D(0)).plus(otherOpex);
    const operatingIncome = grossProfit !== null ? grossProfit.minus(totalOpexKnown) : null;
    const ebitda = ebitdaDirect ?? operatingIncome;

    const metrics = Object.freeze({
      grossMarginPct: roundStr(pctRatio(grossProfit, revenue), 2),
      operatingMarginPct: roundStr(pctRatio(operatingIncome, revenue), 2),
      ebitdaMarginPct: roundStr(pctRatio(ebitda, revenue), 2),
      cogsToRevenuePct: roundStr(pctRatio(cogs, revenue), 2),
      payrollToRevenuePct: roundStr(pctRatio(payroll, revenue), 2),
      rentToRevenuePct: roundStr(pctRatio(rent, revenue), 2),
      marketingToRevenuePct: roundStr(pctRatio(marketingSpend, revenue), 2),
    });

    let unitEconomics = { status: 'UNAVAILABLE', reason: 'customer/cohort unit metrics not supplied' };
    if (payload.unitEconomics && typeof payload.unitEconomics === 'object') {
      const ue = payload.unitEconomics;
      const newCustomers = maybeD(ue.newCustomersAcquired, 'unitEconomics.newCustomersAcquired');
      const acquisitionSpend = maybeD(ue.acquisitionSpend ?? marketingSpend, 'unitEconomics.acquisitionSpend');
      const arpuMonthly = maybeD(ue.arpuMonthly, 'unitEconomics.arpuMonthly');
      const grossMarginFrac = maybeD(ue.grossMarginFraction, 'unitEconomics.grossMarginFraction')
        ?? (grossProfit && revenue && revenue.gt(0) ? grossProfit.div(revenue) : null);
      const monthlyChurnFrac = maybeD(ue.monthlyChurnFraction, 'unitEconomics.monthlyChurnFraction');

      const cac = newCustomers && newCustomers.gt(0) && acquisitionSpend !== null
        ? acquisitionSpend.div(newCustomers)
        : maybeD(ue.cac, 'unitEconomics.cac');

      let ltv = null;
      if (arpuMonthly && grossMarginFrac && monthlyChurnFrac && monthlyChurnFrac.gt(0)) {
        ltv = arpuMonthly.times(grossMarginFrac).div(monthlyChurnFrac);
      } else if (ue.ltv !== undefined && ue.ltv !== null) {
        ltv = nonNegativeD(ue.ltv, 'unitEconomics.ltv');
      }

      const ltvCacRatio = ltv !== null && cac !== null && cac.gt(0) ? ltv.div(cac) : null;
      const monthlyContribution = arpuMonthly && grossMarginFrac ? arpuMonthly.times(grossMarginFrac) : null;
      const cacPaybackMonths = cac !== null && monthlyContribution && monthlyContribution.gt(0)
        ? cac.div(monthlyContribution)
        : null;

      unitEconomics = Object.freeze({
        status: 'COMPUTED',
        cac: cac ? roundStr(cac, 2) : null,
        ltv: ltv ? roundStr(ltv, 2) : null,
        ltvToCacRatio: ltvCacRatio ? roundNum(ltvCacRatio, 2) : null,
        cacPaybackMonths: cacPaybackMonths ? roundNum(cacPaybackMonths, 2) : null,
      });
    }

    let benchmarkComparison = {
      status: 'unavailable',
      reason: 'Awaiting Provider / Governed Sector Dataset',
      sectorCode,
    };

    if (payload.governedBenchmark && typeof payload.governedBenchmark === 'object') {
      const bm = payload.governedBenchmark;
      if (typeof bm.sourceCitation !== 'string' || !bm.sourceCitation.trim()) {
        throw new DomainError('governedBenchmark requires explicit sourceCitation provenance', 400);
      }
      const comparisons = [];
      for (const fieldKey of ['grossMarginPct', 'operatingMarginPct', 'payrollToRevenuePct', 'rentToRevenuePct']) {
        if (bm[fieldKey] !== undefined && bm[fieldKey] !== null && metrics[fieldKey] !== null) {
          const target = D(bm[fieldKey], `governedBenchmark.${fieldKey}`);
          const actual = D(metrics[fieldKey]);
          const diff = actual.minus(target);
          comparisons.push(Object.freeze({
            metric: fieldKey,
            observed: metrics[fieldKey],
            governedBenchmark: roundStr(target, 2),
            variance: roundStr(diff, 2),
          }));
        }
      }
      benchmarkComparison = Object.freeze({
        status: 'COMPUTED',
        sectorCode,
        sourceCitation: bm.sourceCitation.trim(),
        datasetVersion: bm.datasetVersion ? String(bm.datasetVersion) : 'UNSPECIFIED',
        comparisons,
      });
    }

    return Object.freeze({
      operation: op,
      sectorCode,
      metrics,
      unitEconomics,
      benchmarkComparison,
      messages: Object.freeze({
        ar: benchmarkComparison.status === 'COMPUTED'
          ? `تم حساب مؤشرات القطاع (${sectorCode}) ومقارنتها بمرجع قطاعي موثق.`
          : `تم حساب مؤشرات القطاع (${sectorCode}) بدقة عشرية؛ المقارنة المرجعية بانتظار مصدر قطاعي موثق (unavailable).`,
        en: benchmarkComparison.status === 'COMPUTED'
          ? `Computed sector (${sectorCode}) metrics and compared against governed benchmark.`
          : `Computed sector (${sectorCode}) metrics deterministically; benchmark comparison unavailable without governed sector dataset.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported sector-metrics operation: ${op}`, 400);
}
