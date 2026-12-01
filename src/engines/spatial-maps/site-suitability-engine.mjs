/**
 * Engine 1/4 (Spatial Maps Pool): Site Suitability Engine.
 * Evaluates spatial coordinates against demand anchors, negative blockers, catchment radii,
 * spatial density per km2, and min-max normalized site comparison via decimal.js.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  HUNDRED,
  ONE,
  PreciseDecimal,
  ZERO,
  clampD,
  haversineDistanceMetersD,
  nonNegativeD,
  roundNum,
  roundStr,
  validateLatLng,
} from '../business-analysis/decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'site-suitability';
export const ENGINE_VERSION = '2.0.0-secret-world';
const PI_D = D('3.1415926535897932384626433832795029');
const MAX_SAFE_INT_D = D(Number.MAX_SAFE_INTEGER);
const MAX_SITE_REF_LEN = 128;
const MAX_SECTOR_LEN = 64;
const STRICT_ISO2_RE = /^[A-Z]{2}$/;

function nonNegativeSafeIntegerD(value, fieldName) {
  const d = nonNegativeD(value, fieldName);
  if (!d.isInteger()) {
    throw new DomainError(`${fieldName} must be a non-negative integer`, 400);
  }
  if (d.gt(MAX_SAFE_INT_D)) {
    throw new DomainError(`${fieldName} exceeds maximum safe integer (${Number.MAX_SAFE_INTEGER})`, 400);
  }
  return d;
}

function assertPreScanBoundedCatchmentPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new DomainError('payload object is required', 400);
  }
  if (payload.siteRef !== undefined && payload.siteRef !== null) {
    if (typeof payload.siteRef !== 'string' || payload.siteRef.length > MAX_SITE_REF_LEN) {
      throw new DomainError(`siteRef must be a string of length <= ${MAX_SITE_REF_LEN}`, 400);
    }
  }
  if (payload.sector !== undefined && payload.sector !== null) {
    if (typeof payload.sector !== 'string' || payload.sector.length > MAX_SECTOR_LEN) {
      throw new DomainError(`sector must be a string of length <= ${MAX_SECTOR_LEN}`, 400);
    }
  }
  if (payload.countryCode !== undefined && payload.countryCode !== null && payload.countryCode !== '') {
    if (typeof payload.countryCode !== 'string' || !STRICT_ISO2_RE.test(payload.countryCode)) {
      throw new DomainError('countryCode must be an exact 2-letter uppercase ISO2 code or null', 400);
    }
  }

  let visited = 0;
  const stack = [{ value: payload, depth: 0 }];
  while (stack.length > 0) {
    const { value, depth } = stack.pop();
    visited += 1;
    if (visited > 500) {
      throw new DomainError('Payload exceeds bounded node limit', 400);
    }
    if (depth > 6) {
      throw new DomainError('Payload exceeds bounded nesting depth', 400);
    }
    if (typeof value === 'string') {
      if (value.length > 256) {
        throw new DomainError('String value exceeds maximum allowed length (256)', 400);
      }
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length > 64) {
        throw new DomainError('Array value exceeds maximum allowed length (64)', 400);
      }
      for (let i = 0; i < value.length; i += 1) {
        stack.push({ value: value[i], depth: depth + 1 });
      }
      continue;
    }
    if (value && typeof value === 'object') {
      const keys = Object.keys(value);
      if (keys.length > 64) {
        throw new DomainError('Object exceeds maximum allowed key count (64)', 400);
      }
      for (const k of keys) {
        if (k.length > 64) {
          throw new DomainError('Object key exceeds maximum allowed length (64)', 400);
        }
        stack.push({ value: value[k], depth: depth + 1 });
      }
    }
  }
}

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
  const op = typeof operation === 'string' ? operation.trim() : 'evaluate';
  if (op === 'scoreCatchmentProfile') {
    assertPreScanBoundedCatchmentPayload(payload);
  }
  assertSovereignSanitizedPayload(payload, { context: 'site-suitability' });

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

  if (op === 'scoreCatchmentProfile') {
    const coord = validateLatLng(payload.lat, payload.lng, 'site');

    const radiusMeters = nonNegativeD(payload.radiusMeters ?? 3000, 'radiusMeters');
    if (radiusMeters.lt(1) || radiusMeters.gt(50000)) {
      throw new DomainError('radiusMeters must be between 1 and 50000', 400);
    }

    const modeledPopulation = nonNegativeSafeIntegerD(payload.modeledPopulation ?? 0, 'modeledPopulation');
    const populationHexagons = nonNegativeSafeIntegerD(payload.populationHexagons ?? 0, 'populationHexagons');
    const competitorsInRadius = nonNegativeSafeIntegerD(payload.competitorsInRadius ?? 0, 'competitorsInRadius');
    const poisInRadius = nonNegativeSafeIntegerD(payload.poisInRadius ?? 0, 'poisInRadius');
    const alleysCount = nonNegativeSafeIntegerD(payload.alleysCount ?? 0, 'alleysCount');
    const farmsCount = nonNegativeSafeIntegerD(payload.farmsCount ?? 0, 'farmsCount');
    const buildingsCount = nonNegativeSafeIntegerD(payload.buildingsCount ?? 0, 'buildingsCount');

    const siteRef = typeof payload.siteRef === 'string' && payload.siteRef.trim()
      ? payload.siteRef.trim()
      : 'SITE-1';

    const sector = typeof payload.sector === 'string' && payload.sector.trim()
      ? payload.sector.trim().toLowerCase()
      : 'general';

    const countryCode = typeof payload.countryCode === 'string' && STRICT_ISO2_RE.test(payload.countryCode)
      ? payload.countryCode
      : null;

    const radiusKm = radiusMeters.div(1000);
    const catchmentAreaKm2D = PI_D.times(radiusKm.pow(2));
    const populationDensityPerKm2D = modeledPopulation.div(catchmentAreaKm2D);
    const competitorDensityPerKm2D = competitorsInRadius.div(catchmentAreaKm2D);
    const residentsPerCompetitorD = modeledPopulation.isZero()
      ? null
      : competitorsInRadius.gt(0)
        ? modeledPopulation.div(competitorsInRadius)
        : modeledPopulation;
    const urbanMicroGeoDensityPerKm2D = alleysCount.plus(buildingsCount).plus(poisInRadius).div(catchmentAreaKm2D);

    const populationDemandScoreD = clampD(
      populationDensityPerKm2D.div(12000).times(100),
      ZERO,
      HUNDRED,
    );
    const competitionHeadroomScoreD = modeledPopulation.isZero()
      ? D(50)
      : competitorsInRadius.isZero()
        ? D(95)
        : clampD(residentsPerCompetitorD.div(2500).times(100), D(10), HUNDRED);
    const baseUrbanAccessScoreD = clampD(
      urbanMicroGeoDensityPerKm2D.div(120).times(100),
      ZERO,
      HUNDRED,
    );
    const agriculturalSignalScoreD = sector === 'agriculture' && farmsCount.gt(0)
      ? clampD(farmsCount.div(30).times(100), ZERO, HUNDRED)
      : ZERO;
    const urbanAccessScoreD = sector === 'agriculture' && farmsCount.gt(0)
      ? clampD(baseUrbanAccessScoreD.plus(agriculturalSignalScoreD), ZERO, HUNDRED)
      : baseUrbanAccessScoreD;

    const catchmentSuitabilityScoreD = clampD(
      populationDemandScoreD.times(D('0.45'))
        .plus(competitionHeadroomScoreD.times(D('0.35')))
        .plus(urbanAccessScoreD.times(D('0.20'))),
      ZERO,
      HUNDRED,
    );

    let landProfile;
    if (farmsCount.gte(20) && farmsCount.times(3).gte(buildingsCount)) {
      landProfile = 'agricultural_rural';
    } else if (populationDensityPerKm2D.gte(3000) || poisInRadius.gte(150)) {
      landProfile = 'urban_commercial';
    } else if (populationDensityPerKm2D.gte(500) || buildingsCount.gte(20)) {
      landProfile = 'suburban_mixed';
    } else {
      landProfile = 'low_density';
    }

    const landProfileAr = {
      agricultural_rural: 'زراعي / ريفي',
      urban_commercial: 'حضري / تجاري',
      suburban_mixed: 'ضواحي / متعدد الاستخدام',
      low_density: 'منخفض الكثافة',
    }[landProfile];

    const catchmentAreaKm2 = roundNum(catchmentAreaKm2D, 4);
    const populationDensityPerKm2 = roundNum(populationDensityPerKm2D, 2);
    const competitorDensityPerKm2 = roundNum(competitorDensityPerKm2D, 4);
    const residentsPerCompetitor = residentsPerCompetitorD !== null ? roundNum(residentsPerCompetitorD, 2) : null;
    const urbanMicroGeoDensityPerKm2 = roundNum(urbanMicroGeoDensityPerKm2D, 2);
    const populationDemandScore = roundNum(populationDemandScoreD, 2);
    const competitionHeadroomScore = roundNum(competitionHeadroomScoreD, 2);
    const urbanAccessScore = roundNum(urbanAccessScoreD, 2);
    const catchmentSuitabilityScore = roundNum(catchmentSuitabilityScoreD, 2);
    const catchmentSuitabilityScoreFormatted = roundStr(
      catchmentSuitabilityScoreD,
      2,
      PreciseDecimal.ROUND_HALF_EVEN,
    );

    const compSummaryAr = competitorsInRadius.isZero()
      ? '0 منافس (نطاق بلا منافسين مسجلين)'
      : `${roundNum(competitorsInRadius, 0)} منافس (${roundNum(residentsPerCompetitorD, 1)} نسمة/منافس)`;
    const compSummaryEn = competitorsInRadius.isZero()
      ? '0 competitors (uncontested catchment)'
      : `${roundNum(competitorsInRadius, 0)} competitors (${roundNum(residentsPerCompetitorD, 1)} residents/competitor)`;

    const messages = modeledPopulation.isZero()
      ? Object.freeze({
          ar: `موقع ${siteRef} (نطاق ${roundNum(radiusMeters, 0)}م، مساحة ${roundNum(catchmentAreaKm2D, 2)} كم²، تصنيف: ${landProfileAr}): لا توجد بيانات سكانية منمذجة (0 نسمة) — درجة ملاءمة النطاق ${catchmentSuitabilityScoreFormatted}/100 بدرجة تنافس محايدة (${competitionHeadroomScore}/100) دون افتراض بيانات غير متاحة.`,
          en: `Site ${siteRef} (${roundNum(radiusMeters, 0)}m radius, ${roundNum(catchmentAreaKm2D, 2)} km², profile: ${landProfile}): 0 modeled residents reported — catchment suitability score ${catchmentSuitabilityScoreFormatted}/100 with neutral competition headroom (${competitionHeadroomScore}/100) and zero fabricated demographic figures.`,
        })
      : Object.freeze({
          ar: `موقع ${siteRef} (نطاق ${roundNum(radiusMeters, 0)}م، مساحة ${roundNum(catchmentAreaKm2D, 2)} كم²، تصنيف: ${landProfileAr}): ${roundNum(modeledPopulation, 0)} نسمة (${populationDensityPerKm2} نسمة/كم²)، ${compSummaryAr}، ${roundNum(buildingsCount, 0)} مبنى، ${roundNum(alleysCount, 0)} حارة، ${roundNum(farmsCount, 0)} مزرعة — درجة ملاءمة النطاق ${catchmentSuitabilityScoreFormatted}/100.`,
          en: `Site ${siteRef} (${roundNum(radiusMeters, 0)}m radius, ${roundNum(catchmentAreaKm2D, 2)} km², profile: ${landProfile}): ${roundNum(modeledPopulation, 0)} modeled residents (${populationDensityPerKm2}/km²), ${compSummaryEn}, ${roundNum(buildingsCount, 0)} buildings, ${roundNum(alleysCount, 0)} alleys, ${roundNum(farmsCount, 0)} farms — catchment suitability score ${catchmentSuitabilityScoreFormatted}/100.`,
        });

    return Object.freeze({
      operation: op,
      siteRef,
      sector,
      countryCode,
      coordinates: Object.freeze({
        lat: roundNum(coord.lat, 6),
        lng: roundNum(coord.lng, 6),
      }),
      radiusMeters: roundNum(radiusMeters, 0),
      catchmentAreaKm2,
      landProfile,
      catchmentSuitabilityScore,
      catchmentSuitabilityScoreFormatted,
      populationDensityPerKm2,
      competitorDensityPerKm2,
      residentsPerCompetitor,
      urbanMicroGeoDensityPerKm2,
      populationDemandScore,
      competitionHeadroomScore,
      urbanAccessScore,
      subScores: Object.freeze({
        populationDemandScore,
        competitionHeadroomScore,
        urbanAccessScore,
        ...(sector === 'agriculture' ? { agriculturalSignalScore: roundNum(agriculturalSignalScoreD, 2) } : {}),
      }),
      metrics: Object.freeze({
        modeledPopulation: roundNum(modeledPopulation, 0),
        populationHexagons: roundNum(populationHexagons, 0),
        competitorsInRadius: roundNum(competitorsInRadius, 0),
        poisInRadius: roundNum(poisInRadius, 0),
        alleysCount: roundNum(alleysCount, 0),
        farmsCount: roundNum(farmsCount, 0),
        buildingsCount: roundNum(buildingsCount, 0),
        populationDensityPerKm2,
        competitorDensityPerKm2,
        residentsPerCompetitor,
        urbanMicroGeoDensityPerKm2,
      }),
      messages,
      provenance: buildDeterministicProvenance({
        engineKey: ENGINE_KEY,
        engineVersion: ENGINE_VERSION,
        operation: op,
        inputs: payload,
        sources: modeledPopulation.gt(0) || populationHexagons.gt(0)
          ? ['JENAN_PRO_MAP_MICROGEO_CATCHMENT', 'KONTUR_H3_POPULATION_AGGREGATE']
          : ['JENAN_PRO_MAP_MICROGEO_CATCHMENT'],
        assumptions: [
          'Composite weights: populationDemand=0.45, competitionHeadroom=0.35, urbanAccess=0.20',
          'populationDemand saturates at 12000/km2; competitionHeadroom saturates at 2500 residents/competitor (50 neutral at 0 population, 95 at 0 competitors); urbanAccess saturates at 120 micro-geo features/km2',
        ],
      }),
    });
  }

  throw new DomainError(`Unsupported site-suitability operation: ${op}`, 400);
}
