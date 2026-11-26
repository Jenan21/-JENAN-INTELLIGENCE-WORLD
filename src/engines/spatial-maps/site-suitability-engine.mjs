/**
 * Engine 1/4 (Spatial Maps Pool): Site Suitability Engine.
 * Evaluates spatial coordinates against demand anchors, negative blockers, catchment radii,
 * spatial density per km2, and min-max normalized site comparison via decimal.js.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ONE,
  ZERO,
  clampD,
  haversineDistanceMetersD,
  nonNegativeD,
  roundNum,
  roundStr,
} from '../business-analysis/decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'site-suitability';
export const ENGINE_VERSION = '2.0.0-secret-world';
const PI_D = D('3.1415926535897932384626433832795029');

function normalizeFeaturePoints(list, label) {
  if (!list) return [];
  if (!Array.isArray(list)) throw new DomainError(`${label} must be an array`, 400);
  return list.map((p, idx) => {
    if (!p || typeof p !== 'object') throw new DomainError(`${label}[${idx}] must be an object`, 400);
    return {
      ref: typeof p.ref === 'string' && p.ref.trim() ? p.ref.trim() : `${label}-${idx + 1}`,
      lat: D(p.lat, `${label}[${idx}].lat`),
      lng: D(p.lng, `${label}[${idx}].lng`),
      weight: p.weight !== undefined ? nonNegativeD(p.weight, `${label}[${idx}].weight`) : ONE,
      minClearanceMeters: p.minClearanceMeters !== undefined ? nonNegativeD(p.minClearanceMeters, `${label}[${idx}].minClearanceMeters`) : ZERO,
    };
  });
}

function evaluateSingleSite(site, idx, { radiusMeters, demandAnchors, competitors, exclusionZones }) {
  if (!site || typeof site !== 'object') throw new DomainError(`candidateSites[${idx}] must be an object`, 400);
  const siteRef = typeof site.siteRef === 'string' && site.siteRef.trim()
    ? site.siteRef.trim()
    : `SITE-${idx + 1}`;
  const radiusKm = radiusMeters.div(1000);
  const catchmentAreaKm2 = PI_D.times(radiusKm.pow(2));

  let demandWeightInCatchment = ZERO;
  let nearestDemandMeters = null;
  let demandCountInCatchment = 0;

  for (const anchor of demandAnchors) {
    const dist = haversineDistanceMetersD(site.lat, site.lng, anchor.lat, anchor.lng);
    if (nearestDemandMeters === null || dist.lt(nearestDemandMeters)) nearestDemandMeters = dist;
    if (dist.lte(radiusMeters)) {
      demandCountInCatchment += 1;
      demandWeightInCatchment = demandWeightInCatchment.plus(anchor.weight);
    }
  }

  let competitorsInCatchment = 0;
  let nearestCompetitorMeters = null;
  for (const comp of competitors) {
    const dist = haversineDistanceMetersD(site.lat, site.lng, comp.lat, comp.lng);
    if (nearestCompetitorMeters === null || dist.lt(nearestCompetitorMeters)) nearestCompetitorMeters = dist;
    if (dist.lte(radiusMeters)) competitorsInCatchment += 1;
  }

  const constraintViolations = [];
  for (const ex of exclusionZones) {
    const dist = haversineDistanceMetersD(site.lat, site.lng, ex.lat, ex.lng);
    if (dist.lt(ex.minClearanceMeters)) {
      constraintViolations.push({
        exclusionRef: ex.ref,
        distanceMeters: roundNum(dist, 2),
        requiredClearanceMeters: roundNum(ex.minClearanceMeters, 2),
      });
    }
  }

  const competitorDensityPerKm2 = catchmentAreaKm2.gt(0)
    ? D(competitorsInCatchment).div(catchmentAreaKm2)
    : ZERO;
  const demandDensityPerKm2 = catchmentAreaKm2.gt(0)
    ? D(demandCountInCatchment).div(catchmentAreaKm2)
    : ZERO;

  return Object.freeze({
    siteRef,
    catchmentRadiusMeters: roundNum(radiusMeters, 0),
    catchmentAreaKm2: roundNum(catchmentAreaKm2, 4),
    demandAnchorsInCatchment: demandCountInCatchment,
    demandWeightSum: roundNum(demandWeightInCatchment, 4),
    nearestDemandAnchorMeters: nearestDemandMeters ? roundNum(nearestDemandMeters, 2) : null,
    competitorsInCatchment,
    nearestCompetitorMeters: nearestCompetitorMeters ? roundNum(nearestCompetitorMeters, 2) : null,
    competitorDensityPerKm2: roundNum(competitorDensityPerKm2, 4),
    demandDensityPerKm2: roundNum(demandDensityPerKm2, 4),
    constraintBlocked: constraintViolations.length > 0,
    constraintViolations,
  });
}

function minMaxNormalize(values, higherIsBetter = true) {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a.cmp(b));
  const minVal = sorted[0];
  const maxVal = sorted[sorted.length - 1];
  const span = maxVal.minus(minVal);
  return values.map((v) => {
    if (span.isZero()) return D('0.5');
    const raw = v.minus(minVal).div(span);
    return higherIsBetter ? raw : ONE.minus(raw);
  });
}

export function runSiteSuitability(operation = 'evaluate', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'site-suitability' });
  const op = typeof operation === 'string' ? operation.trim() : 'evaluate';

  if (op === 'evaluate' || op === 'compareSites' || op === 'screenConstraints') {
    if (!Array.isArray(payload.candidateSites) || payload.candidateSites.length === 0) {
      throw new DomainError('candidateSites non-empty array is required', 400);
    }
    const radiusMeters = nonNegativeD(payload.catchmentRadiusMeters ?? 1500, 'catchmentRadiusMeters');
    if (radiusMeters.lte(0)) throw new DomainError('catchmentRadiusMeters must be > 0', 400);

    const demandAnchors = normalizeFeaturePoints(payload.demandAnchors, 'demandAnchors');
    const competitors = normalizeFeaturePoints(payload.competitors, 'competitors');
    const exclusionZones = normalizeFeaturePoints(payload.exclusionZones, 'exclusionZones');

    const rawSites = payload.candidateSites.map((s, idx) =>
      evaluateSingleSite(s, idx, { radiusMeters, demandAnchors, competitors, exclusionZones }),
    );

    const demandScores = minMaxNormalize(rawSites.map((s) => D(s.demandWeightSum)), true);
    const lowCompScores = minMaxNormalize(rawSites.map((s) => D(s.competitorsInCatchment)), false);

    const wDemand = D(payload.weights?.demand ?? '0.6');
    const wLowComp = D(payload.weights?.lowCompetition ?? '0.4');
    const wSum = wDemand.plus(wLowComp);
    if (wSum.lte(0)) throw new DomainError('Suitability weights sum must be > 0', 400);

    const rankedSites = rawSites
      .map((s, idx) => {
        const composite = s.constraintBlocked
          ? ZERO
          : clampD(demandScores[idx].times(wDemand).plus(lowCompScores[idx].times(wLowComp)).div(wSum).times(100), 0, 100);
        return {
          ...s,
          normalizedSuitabilityIndex: roundStr(composite, 2),
          _score: composite,
        };
      })
      .sort((a, b) => b._score.cmp(a._score))
      .map(({ _score, ...rest }, rankIdx) => Object.freeze({ rank: rankIdx + 1, ...rest }));

    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        candidateSitesCount: rankedSites.length,
        feasibleSitesCount: rankedSites.filter((s) => !s.constraintBlocked).length,
        blockedSitesCount: rankedSites.filter((s) => s.constraintBlocked).length,
        topRankedSiteRef: rankedSites[0]?.siteRef || null,
        topRankedScore: rankedSites[0]?.normalizedSuitabilityIndex || null,
      }),
      sites: rankedSites,
      messages: Object.freeze({
        ar: `تم تقييم ومقارنة ${rankedSites.length} مواقع مرشحة بنطاق جذب ${roundNum(radiusMeters, 0)} متر ومعادلات مكانية حتمية.`,
        en: `Evaluated and ranked ${rankedSites.length} candidate sites within ${roundNum(radiusMeters, 0)}m catchment deterministically.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported site-suitability operation: ${op}`, 400);
}
