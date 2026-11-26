/**
 * Engine 5/7 (Business Analysis Pool): Opportunity Gap Engine.
 * Computes demand-supply gaps, benchmark provision shortfalls, comparison indices,
 * and missing-evidence coverage gaps using exact decimal.js math.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ZERO,
  divOrNull,
  nonNegativeD,
  pctChangeD,
  roundNum,
  roundStr,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'opportunity-gap';
export const ENGINE_VERSION = '2.0.0-secret-world';

export function runOpportunityGap(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'opportunity-gap' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'analyze' || op === 'demandSupplyGap' || op === 'benchmarkGap') {
    if (!Array.isArray(payload.segments) || payload.segments.length === 0) {
      throw new DomainError('segments non-empty array is required', 400);
    }

    let totalNeed = ZERO;
    let totalSupply = ZERO;
    const coverageGaps = [];

    const evaluatedSegments = payload.segments.map((seg, idx) => {
      if (!seg || typeof seg !== 'object') {
        throw new DomainError(`segments[${idx}] must be an object`, 400);
      }
      const segmentKey = typeof seg.segmentKey === 'string' && seg.segmentKey.trim()
        ? seg.segmentKey.trim()
        : `GAP-SEG-${idx + 1}`;
      const demand = nonNegativeD(seg.demand, `segments[${idx}].demand`);
      const serviceableSupply = nonNegativeD(seg.serviceableSupply ?? 0, `segments[${idx}].serviceableSupply`);
      totalNeed = totalNeed.plus(demand);
      totalSupply = totalSupply.plus(serviceableSupply);

      const gap = demand.minus(serviceableSupply);
      const unmetDemand = gap.gt(0) ? gap : ZERO;
      const excessSupply = gap.lt(0) ? gap.abs() : ZERO;
      const coveragePct = divOrNull(serviceableSupply, demand, 'demand');
      const supplyToDemandIndex = coveragePct ? coveragePct.times(100) : null;

      let benchmarkResult = null;
      if (seg.documentedTarget !== undefined && seg.documentedTarget !== null) {
        const target = nonNegativeD(seg.documentedTarget, `segments[${idx}].documentedTarget`);
        const measured = nonNegativeD(seg.measuredProvision ?? serviceableSupply, `segments[${idx}].measuredProvision`);
        const shortfall = target.gt(measured) ? target.minus(measured) : ZERO;
        benchmarkResult = Object.freeze({
          documentedTarget: roundStr(target, 2),
          measuredProvision: roundStr(measured, 2),
          variance: roundStr(measured.minus(target), 2),
          shortfall: roundStr(shortfall, 2),
          attainmentPct: target.gt(0) ? roundStr(measured.div(target).times(100), 2) : null,
        });
      } else {
        coverageGaps.push({ segmentKey, missingField: 'documentedTarget' });
      }

      const previousGap = seg.previousUnmetDemand !== undefined && seg.previousUnmetDemand !== null
        ? nonNegativeD(seg.previousUnmetDemand, `segments[${idx}].previousUnmetDemand`)
        : null;
      const gapExpansionPct = previousGap !== null ? pctChangeD(unmetDemand, previousGap) : null;

      const signal = gap.gt(0)
        ? 'OPPORTUNITY_UNDERSERVED_DEMAND'
        : gap.lt(0)
          ? 'SATURATED_OVERSUPPLIED'
          : 'EQUILIBRIUM';

      return Object.freeze({
        segmentKey,
        demand: roundStr(demand, 2),
        serviceableSupply: roundStr(serviceableSupply, 2),
        netGap: roundStr(gap, 2),
        unmetDemand: roundStr(unmetDemand, 2),
        excessSupply: roundStr(excessSupply, 2),
        coverageRatioPct: supplyToDemandIndex ? roundStr(supplyToDemandIndex, 2) : null,
        signal,
        benchmarkResult,
        gapExpansionPct: gapExpansionPct ? roundStr(gapExpansionPct, 2) : null,
      });
    });

    const aggregateNetGap = totalNeed.minus(totalSupply);
    const aggregateCoveragePct = totalNeed.gt(0) ? totalSupply.div(totalNeed).times(100) : null;
    const underservedSegments = evaluatedSegments.filter((s) => s.signal === 'OPPORTUNITY_UNDERSERVED_DEMAND');

    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        segmentCount: evaluatedSegments.length,
        underservedSegmentCount: underservedSegments.length,
        totalNeed: roundStr(totalNeed, 2),
        totalServiceableSupply: roundStr(totalSupply, 2),
        aggregateUnmetOpportunity: roundStr(aggregateNetGap.gt(0) ? aggregateNetGap : ZERO, 2),
        aggregateCoveragePct: aggregateCoveragePct ? roundStr(aggregateCoveragePct, 2) : null,
      }),
      segments: evaluatedSegments,
      dataCoverageGaps: coverageGaps,
      messages: Object.freeze({
        ar: `تم رصد ${underservedSegments.length} شرائح ذات فجوة فرص غير مخدومة بإجمالي طلب غير مغطى قدره ${roundStr(aggregateNetGap.gt(0) ? aggregateNetGap : ZERO, 2)}.`,
        en: `Identified ${underservedSegments.length} underserved segments with total unmet opportunity gap of ${roundStr(aggregateNetGap.gt(0) ? aggregateNetGap : ZERO, 2)}.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported opportunity-gap operation: ${op}`, 400);
}
