/**
 * Engine 3/7 (Business Analysis Pool): Market Demand Engine.
 * Exact decimal.js demand sizing (TAM / SAM / SOM from explicitly supplied shares),
 * segment summation, CAGR / period deltas, indexation (base 100), and cohort consumption model.
 * Zero-Fabrication: never synthesizes missing market shares or CAGR multipliers.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ONE,
  ZERO,
  maybeD,
  nonNegativeD,
  pctChangeD,
  roundNum,
  roundStr,
  sumD,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'market-demand';
export const ENGINE_VERSION = '2.0.0-secret-world';

export function runMarketDemand(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'market-demand' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'explicitCohortEstimate' || op === 'tamSamSom' || op === 'timeSeriesGrowth' || op === 'analyze') {
    let cohortEstimate = { status: 'UNAVAILABLE', reason: 'Cohort demand parameters not supplied' };
    if (payload.cohort && typeof payload.cohort === 'object') {
      const c = payload.cohort;
      const cohortSize = nonNegativeD(c.cohortSize, 'cohort.cohortSize');
      const adoptionFraction = nonNegativeD(c.adoptionFraction, 'cohort.adoptionFraction');
      if (adoptionFraction.gt(1)) throw new DomainError('cohort.adoptionFraction must be <= 1', 400);
      const frequencyPerYear = nonNegativeD(c.frequencyPerYear ?? 1, 'cohort.frequencyPerYear');
      const avgOrderValue = maybeD(c.avgOrderValue, 'cohort.avgOrderValue');

      const expectedActiveBuyers = cohortSize.times(adoptionFraction);
      const totalAnnualTransactions = expectedActiveBuyers.times(frequencyPerYear);
      const estimatedAnnualDemandValue = avgOrderValue !== null
        ? totalAnnualTransactions.times(avgOrderValue)
        : null;

      cohortEstimate = Object.freeze({
        status: 'COMPUTED',
        cohortSize: roundNum(cohortSize, 0),
        adoptionFraction: roundNum(adoptionFraction, 6),
        expectedActiveBuyers: roundNum(expectedActiveBuyers, 2),
        frequencyPerYear: roundStr(frequencyPerYear, 2),
        totalAnnualTransactions: roundNum(totalAnnualTransactions, 2),
        estimatedAnnualDemandValue: estimatedAnnualDemandValue ? roundStr(estimatedAnnualDemandValue, 2) : null,
      });
    }

    let segmentSummation = null;
    if (Array.isArray(payload.disjointSegments) && payload.disjointSegments.length > 0) {
      const parsed = payload.disjointSegments.map((seg, idx) => {
        if (!seg || typeof seg !== 'object') throw new DomainError(`disjointSegments[${idx}] must be an object`, 400);
        const key = typeof seg.segmentKey === 'string' && seg.segmentKey.trim() ? seg.segmentKey.trim() : `SEG-${idx + 1}`;
        const value = nonNegativeD(seg.demandValue, `disjointSegments[${idx}].demandValue`);
        const unitCount = maybeD(seg.unitCount, `disjointSegments[${idx}].unitCount`);
        return { key, value, unitCount };
      });
      const totalValue = sumD(parsed.map((p) => p.value), 'segmentDemandValues');
      const segments = parsed.map((p) =>
        Object.freeze({
          segmentKey: p.key,
          demandValue: roundStr(p.value, 2),
          unitCount: p.unitCount ? roundNum(p.unitCount, 2) : null,
          sharePct: totalValue.gt(0) ? roundStr(p.value.div(totalValue).times(100), 2) : '0.00',
        }),
      );
      segmentSummation = Object.freeze({
        totalDisjointDemandValue: roundStr(totalValue, 2),
        segmentCount: segments.length,
        segments,
      });
    }

    let funnelSizing = { status: 'UNAVAILABLE', reason: 'Explicit TAM base & serviceable/obtainable fractions required' };
    const explicitTam = payload.tam !== undefined
      ? nonNegativeD(payload.tam, 'tam')
      : segmentSummation
        ? D(segmentSummation.totalDisjointDemandValue)
        : cohortEstimate.estimatedAnnualDemandValue !== null
          ? D(cohortEstimate.estimatedAnnualDemandValue)
          : null;

    if (explicitTam !== null) {
      const serviceableShare = maybeD(payload.serviceableShareFraction, 'serviceableShareFraction');
      const obtainableShare = maybeD(payload.obtainableShareFraction, 'obtainableShareFraction');
      if (serviceableShare && serviceableShare.gt(1)) throw new DomainError('serviceableShareFraction must be <= 1', 400);
      if (obtainableShare && obtainableShare.gt(1)) throw new DomainError('obtainableShareFraction must be <= 1', 400);

      const sam = serviceableShare !== null ? explicitTam.times(serviceableShare) : null;
      const som = sam !== null && obtainableShare !== null ? sam.times(obtainableShare) : null;

      funnelSizing = Object.freeze({
        status: sam !== null ? 'COMPUTED' : 'PARTIAL_TAM_ONLY',
        tam: roundStr(explicitTam, 2),
        serviceableShareFraction: serviceableShare ? roundNum(serviceableShare, 6) : null,
        sam: sam ? roundStr(sam, 2) : null,
        obtainableShareFraction: obtainableShare ? roundNum(obtainableShare, 6) : null,
        som: som ? roundStr(som, 2) : null,
      });
    }

    let timeSeries = { status: 'UNAVAILABLE', reason: 'At least 2 historical periods required for time series growth' };
    if (Array.isArray(payload.series) && payload.series.length >= 2) {
      const series = payload.series.map((pt, idx) => {
        if (!pt || typeof pt !== 'object') throw new DomainError(`series[${idx}] must be an object`, 400);
        const label = typeof pt.period === 'string' && pt.period.trim() ? pt.period.trim() : `P${idx + 1}`;
        const value = nonNegativeD(pt.value, `series[${idx}].value`);
        return { label, value };
      });
      const baseValue = series[0].value;
      const endValue = series[series.length - 1].value;
      const periods = series.length - 1;
      const points = series.map((pt, idx) => {
        const index100 = baseValue.gt(0) ? roundStr(pt.value.div(baseValue).times(100), 2) : null;
        const deltaPrev = idx > 0 ? pctChangeD(pt.value, series[idx - 1].value) : null;
        return Object.freeze({
          period: pt.label,
          value: roundStr(pt.value, 2),
          indexBase100: index100,
          periodOverPeriodChangePct: deltaPrev ? roundStr(deltaPrev, 2) : null,
        });
      });
      const overallChangePct = pctChangeD(endValue, baseValue);
      let cagrPct = null;
      if (baseValue.gt(0) && endValue.gt(0) && periods >= 1) {
        const ratio = endValue.div(baseValue);
        const exponent = ONE.div(D(periods));
        cagrPct = roundStr(ratio.pow(exponent).minus(ONE).times(100), 2);
      }
      timeSeries = Object.freeze({
        status: 'COMPUTED',
        periodCount: series.length,
        overallChangePct: overallChangePct ? roundStr(overallChangePct, 2) : null,
        cagrPct,
        points,
      });
    }

    return Object.freeze({
      operation: op,
      funnelSizing,
      cohortEstimate,
      segmentSummation,
      timeSeries,
      messages: Object.freeze({
        ar: 'تم حساب الطلب السوقي عبر مقادير عشرية حتمية بناءً على المشاهدات والفرضيات المصرّح بها فقط.',
        en: 'Market demand computed deterministically from explicitly supplied cohorts, segments, and historical periods.',
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported market-demand operation: ${op}`, 400);
}
