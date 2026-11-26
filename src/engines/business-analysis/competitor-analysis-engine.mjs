/**
 * Engine 1/7 (Business Analysis Pool): Competitor Analysis Engine.
 * Deterministic market/competitor distribution, pricing dispersion & gap engine.
 * Pure stateless calculation — stores ZERO customer PII.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ZERO,
  maybeD,
  medianD,
  pctChangeD,
  roundNum,
  roundStr,
  sumD,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'competitor-analysis';
export const ENGINE_VERSION = '2.0.0-secret-world';

function computeStats(values, dp = 2) {
  if (!values.length) {
    return Object.freeze({ count: 0, min: null, max: null, mean: null, median: null, spread: null });
  }
  const sorted = [...values].sort((a, b) => a.cmp(b));
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const mean = sumD(sorted).div(sorted.length);
  const median = medianD(sorted);
  return Object.freeze({
    count: sorted.length,
    min: roundStr(min, dp),
    max: roundStr(max, dp),
    mean: roundStr(mean, dp),
    median: roundStr(median, dp),
    spread: roundStr(max.minus(min), dp),
  });
}

function normalizeCompetitors(competitors) {
  if (!Array.isArray(competitors) || competitors.length === 0) {
    throw new DomainError('competitors non-empty array is required', 400);
  }
  return competitors.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new DomainError(`competitors[${idx}] must be an object`, 400);
    }
    const competitorRef = typeof item.competitorRef === 'string' && item.competitorRef.trim()
      ? item.competitorRef.trim()
      : `COMP-${idx + 1}`;
    const category = typeof item.category === 'string' && item.category.trim()
      ? item.category.trim()
      : 'UNCATEGORIZED';
    const districtCode = typeof item.districtCode === 'string' && item.districtCode.trim()
      ? item.districtCode.trim()
      : 'UNSPECIFIED';
    return {
      competitorRef,
      category,
      districtCode,
      avgPrice: maybeD(item.avgPrice, `competitors[${idx}].avgPrice`),
      serviceRating: maybeD(item.serviceRating, `competitors[${idx}].serviceRating`),
      branchCount: maybeD(item.branchCount, `competitors[${idx}].branchCount`),
      observedRevenue: maybeD(item.observedRevenue, `competitors[${idx}].observedRevenue`),
    };
  });
}

export function runCompetitorAnalysis(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'competitor-analysis' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'analyze' || op === 'benchmarkDistribution' || op === 'priceGapAnalysis') {
    const items = normalizeCompetitors(payload.competitors);
    const totalEntities = items.length;

    const categoryMap = new Map();
    const districtMap = new Map();
    for (const row of items) {
      categoryMap.set(row.category, (categoryMap.get(row.category) || 0) + 1);
      districtMap.set(row.districtCode, (districtMap.get(row.districtCode) || 0) + 1);
    }

    const byCategory = [...categoryMap.entries()].map(([category, count]) =>
      Object.freeze({
        category,
        count,
        sharePct: roundStr(D(count).div(totalEntities).times(100), 2),
      }),
    );

    const byDistrict = [...districtMap.entries()].map(([districtCode, count]) =>
      Object.freeze({
        districtCode,
        count,
        sharePct: roundStr(D(count).div(totalEntities).times(100), 2),
      }),
    );

    const prices = items.map((r) => r.avgPrice).filter((v) => v !== null);
    const ratings = items.map((r) => r.serviceRating).filter((v) => v !== null);
    const branches = items.map((r) => r.branchCount).filter((v) => v !== null);
    const revenues = items.map((r) => r.observedRevenue).filter((v) => v !== null);

    const priceStats = computeStats(prices, 2);
    const ratingStats = computeStats(ratings, 2);
    const branchStats = computeStats(branches, 2);

    const totalBranches = branches.length ? sumD(branches) : ZERO;
    const totalObservedRevenue = revenues.length ? sumD(revenues) : null;

    let priceGap = { status: 'UNAVAILABLE', reason: 'Subject avgPrice or competitor pricing absent' };
    const subjectAvgPrice = maybeD(payload.subjectOffer?.avgPrice, 'subjectOffer.avgPrice');
    if (subjectAvgPrice !== null && prices.length > 0) {
      const marketMedian = medianD(prices);
      const marketMean = sumD(prices).div(prices.length);
      const diffFromMedian = subjectAvgPrice.minus(marketMedian);
      const pctVsMedian = pctChangeD(subjectAvgPrice, marketMedian);
      const priceIndex = marketMedian.isZero()
        ? null
        : roundStr(subjectAvgPrice.div(marketMedian).times(100), 2);
      priceGap = Object.freeze({
        status: 'COMPUTED',
        subjectAvgPrice: roundStr(subjectAvgPrice, 2),
        marketMedianPrice: roundStr(marketMedian, 2),
        marketMeanPrice: roundStr(marketMean, 2),
        differenceFromMedian: roundStr(diffFromMedian, 2),
        variancePctVsMedian: pctVsMedian ? roundStr(pctVsMedian, 2) : null,
        priceIndexBase100: priceIndex,
        positioning: diffFromMedian.gt(0)
          ? 'PREMIUM_ABOVE_MEDIAN'
          : diffFromMedian.lt(0)
            ? 'DISCOUNT_BELOW_MEDIAN'
            : 'AT_MARKET_MEDIAN',
      });
    }

    let historicalDelta = { status: 'UNAVAILABLE', reason: 'No historical competitor baseline supplied' };
    if (payload.previousPeriodCount !== undefined && payload.previousPeriodCount !== null) {
      const prev = D(payload.previousPeriodCount, 'previousPeriodCount');
      const absDiff = D(totalEntities).minus(prev);
      const pct = pctChangeD(totalEntities, prev);
      historicalDelta = Object.freeze({
        status: 'COMPUTED',
        previousCount: roundNum(prev, 0),
        currentCount: totalEntities,
        absoluteChange: roundNum(absDiff, 0),
        percentChange: pct ? roundStr(pct, 2) : null,
      });
    }

    const result = Object.freeze({
      operation: op,
      summary: Object.freeze({
        totalCompetitors: totalEntities,
        uniqueCategories: byCategory.length,
        uniqueDistricts: byDistrict.length,
        totalTrackedBranches: roundNum(totalBranches, 0),
        totalObservedRevenue: totalObservedRevenue ? roundStr(totalObservedRevenue, 2) : null,
      }),
      distributions: Object.freeze({ byCategory, byDistrict }),
      dimensions: Object.freeze({
        pricing: priceStats,
        serviceRating: ratingStats,
        branchFootprint: branchStats,
      }),
      priceGapAnalysis: priceGap,
      historicalDelta,
      messages: Object.freeze({
        ar: `تم تحليل ${totalEntities} منافساً عبر ${byCategory.length} فئات و${byDistrict.length} نطاقات مكانية بحسابات عشرية حتمية.`,
        en: `Analyzed ${totalEntities} anonymized competitors across ${byCategory.length} categories and ${byDistrict.length} districts deterministically.`,
      }),
      provenance: buildDeterministicProvenance({
        engineKey: ENGINE_KEY,
        engineVersion: ENGINE_VERSION,
        operation: op,
        inputs: payload,
      }),
    });

    return result;
  }

  throw new DomainError(`Unsupported competitor-analysis operation: ${op}`, 400);
}
