/**
 * Comprehensive verification suite for all 4 deterministic Spatial & Maps engines
 * in JENAN SECRET INTELLIGENCE WORLD (`spatial-maps` isolated pool).
 *
 * Verifies:
 *   - Site Suitability Haversine catchment, competitor density, exclusion constraints & min-max ranking
 *   - Spatial Routing exact Haversine route & distance matrix + honest `unavailable`/`Awaiting Provider` when routing API unset
 *   - Geofence Catchment point-in-polygon, radius & DBSCAN-style density clustering
 *   - Map Layers governance catalog & GeoJSON FeatureCollection normalization + PII blocking
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DomainError } from '../src/core.mjs';
import { SPATIAL_MAPS_CATALOG, executeSpatialMapsEngine } from '../src/engines/spatial-maps/index.mjs';
import { JENAN_GLOBAL_MICROGEO_LAYERS } from '../src/engines/spatial-maps/map-layers-engine.mjs';
import { CENTRAL_ENGINE_CATALOG } from '../src/engines/engine-gateway.mjs';

test('Spatial Maps Pool: site-suitability ranks feasible sites, enforces exclusion clearance & handles equal normalization', () => {
  const res = executeSpatialMapsEngine('site-suitability', 'evaluate', {
    catchmentRadiusMeters: 2000,
    candidateSites: [
      { siteRef: 'SITE-PRIME', lat: 24.7136, lng: 46.6753 },
      { siteRef: 'SITE-BLOCKED', lat: 24.7500, lng: 46.7000 },
    ],
    demandAnchors: [
      { ref: 'MALL-1', lat: 24.7150, lng: 46.6760, weight: 5 },
      { ref: 'OFFICE-1', lat: 24.7120, lng: 46.6740, weight: 3 },
    ],
    competitors: [
      { ref: 'COMP-1', lat: 24.7510, lng: 46.7010 },
      { ref: 'COMP-2', lat: 24.7520, lng: 46.7020 },
    ],
    exclusionZones: [
      { ref: 'HAZARD-1', lat: 24.7502, lng: 46.7002, minClearanceMeters: 300 },
    ],
  }).output;

  assert.equal(res.summary.candidateSitesCount, 2);
  assert.equal(res.summary.blockedSitesCount, 1);
  assert.equal(res.summary.topRankedSiteRef, 'SITE-PRIME');
  const blocked = res.sites.find((s) => s.siteRef === 'SITE-BLOCKED');
  assert.equal(blocked.constraintBlocked, true);
  assert.equal(blocked.normalizedSuitabilityIndex, '0.00');
});

test('Spatial Maps Pool: spatial-routing calculates exact Haversine legs/matrix and reports unavailable when external routing env unset', () => {
  const route = executeSpatialMapsEngine('spatial-routing', 'haversineRoute', {
    waypoints: [
      { ref: 'RIYADH-HQ', lat: 24.7136, lng: 46.6753 },
      { ref: 'OLAYA-BR', lat: 24.6970, lng: 46.6850 },
    ],
  }).output;
  assert.equal(route.distanceMethod, 'EXACT_HAVERSINE_GREAT_CIRCLE');
  assert.equal(route.legs.length, 1);
  assert.ok(route.totalDistanceKm > 1.8 && route.totalDistanceKm < 2.5);

  const mat = executeSpatialMapsEngine('spatial-routing', 'distanceMatrix', {
    origins: [{ ref: 'O1', lat: 24.7136, lng: 46.6753 }],
    destinations: [{ ref: 'D1', lat: 24.7136, lng: 46.6753 }, { ref: 'D2', lat: 24.7300, lng: 46.6753 }],
  }).output;
  assert.equal(mat.matrix[0].distances[0].distanceMeters, 0);
  assert.ok(mat.matrix[0].distances[1].distanceMeters > 1500);

  // When routing provider env is unconfigured, engine must NEVER fabricate road driving times or polygons!
  const unconf = executeSpatialMapsEngine('spatial-routing', 'roadTravelRoute', {
    waypoints: [{ lat: 24.7136, lng: 46.6753 }, { lat: 24.6970, lng: 46.6850 }],
  }).output;
  assert.equal(unconf.status, 'unavailable');
  assert.equal(unconf.state, 'Awaiting Provider');
  assert.equal(unconf.roadDurationSeconds, null);
});

test('Spatial Maps Pool: geofence-catchment & map-layers evaluate polygons, clusters & reject PII properties', () => {
  const poly = executeSpatialMapsEngine('geofence-catchment', 'pointInPolygon', {
    polygon: [
      [24.70, 46.65],
      [24.70, 46.70],
      [24.75, 46.70],
      [24.75, 46.65],
    ],
    points: [
      { ref: 'IN-1', lat: 24.72, lng: 46.67 },
      { ref: 'OUT-1', lat: 24.80, lng: 46.67 },
    ],
  }).output;
  assert.equal(poly.summary.insideCount, 1);
  assert.equal(poly.summary.outsideCount, 1);

  const clusters = executeSpatialMapsEngine('geofence-catchment', 'clusterDensity', {
    epsMeters: 400,
    minPoints: 2,
    points: [
      { ref: 'P1', lat: 24.7100, lng: 46.6700 },
      { ref: 'P2', lat: 24.7110, lng: 46.6710 },
      { ref: 'P3', lat: 24.8500, lng: 46.8500 },
    ],
  }).output;
  assert.equal(clusters.clusterCount, 1);
  assert.equal(clusters.isolatedPointsCount, 1);

  const layers = executeSpatialMapsEngine('map-layers', 'catalogLayers', {}).output;
  assert.ok(layers.totalLayers >= 5);

  const norm = executeSpatialMapsEngine('map-layers', 'normalizeFeatures', {
    features: [{ featureRef: 'F1', layerKey: 'demand_anchors', lat: 24.7136, lng: 46.6753, weight: 4 }],
  }).output;
  assert.equal(norm.featureCount, 1);
  assert.equal(norm.featureCollection.type, 'FeatureCollection');

  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'normalizeFeatures', {
      features: [{ featureRef: 'F-PII', phoneNumber: '0551234567', lat: 24.71, lng: 46.67 }],
    }),
    /Sovereignty violation/,
  );
});

test('Spatial Maps Pool: site-suitability#scoreCatchmentProfile scores Riyadh urban commercial, Al-Qassim agricultural hub, zero-population, and rejects PII', () => {
  assert.ok(SPATIAL_MAPS_CATALOG['site-suitability'].operations.includes('scoreCatchmentProfile'));
  assert.ok(CENTRAL_ENGINE_CATALOG['site-suitability'].operations.includes('scoreCatchmentProfile'));

  // 1. Riyadh GCC-6 urban commercial catchment
  const riyadh = executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
    siteRef: 'RYD-GCC6-CENTER',
    sector: 'retail',
    countryCode: 'SA',
    lat: 24.7136,
    lng: 46.6753,
    radiusMeters: 3000,
    modeledPopulation: 263921,
    populationHexagons: 112,
    competitorsInRadius: 160,
    poisInRadius: 340,
    alleysCount: 80,
    farmsCount: 4,
    buildingsCount: 1269,
  }).output;

  assert.equal(riyadh.operation, 'scoreCatchmentProfile');
  assert.equal(riyadh.siteRef, 'RYD-GCC6-CENTER');
  assert.equal(riyadh.countryCode, 'SA');
  assert.equal(riyadh.landProfile, 'urban_commercial');
  assert.equal(riyadh.catchmentAreaKm2, 28.2743);
  assert.equal(riyadh.populationDensityPerKm2, 9334.3);
  assert.equal(riyadh.residentsPerCompetitor, 1649.51);
  assert.equal(riyadh.populationDemandScore, 77.79);
  assert.equal(riyadh.competitionHeadroomScore, 65.98);
  assert.ok(riyadh.urbanAccessScore > 49 && riyadh.urbanAccessScore < 50.5);
  assert.ok(riyadh.catchmentSuitabilityScore > 65 && riyadh.catchmentSuitabilityScore < 70);
  assert.equal(typeof riyadh.catchmentSuitabilityScoreFormatted, 'string');
  assert.match(riyadh.catchmentSuitabilityScoreFormatted, /^\d+\.\d{2}$/);
  assert.equal(Number(riyadh.catchmentSuitabilityScoreFormatted), riyadh.catchmentSuitabilityScore);
  assert.ok(riyadh.messages.ar.includes('263921'));
  assert.ok(riyadh.messages.en.includes('urban_commercial'));
  assert.equal(riyadh.provenance.statelessSanitized, true);
  assert.equal(riyadh.provenance.customerPiiStored, false);
  assert.equal(riyadh.provenance.engineKey, 'site-suitability');
  assert.ok(riyadh.provenance.sources.includes('KONTUR_H3_POPULATION_AGGREGATE'));

  // 2. Al-Qassim agricultural hub
  const qassim = executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
    siteRef: 'QASSIM-AGRI-01',
    sector: 'agriculture',
    countryCode: 'SA',
    lat: 26.3260,
    lng: 43.9750,
    radiusMeters: 3000,
    modeledPopulation: 42211,
    competitorsInRadius: 5,
    poisInRadius: 18,
    alleysCount: 14,
    farmsCount: 44,
    buildingsCount: 12,
  }).output;

  assert.equal(qassim.landProfile, 'agricultural_rural');
  assert.equal(qassim.countryCode, 'SA');
  assert.equal(qassim.subScores.agriculturalSignalScore, 100);
  assert.equal(qassim.urbanAccessScore, 100);
  assert.equal(qassim.competitionHeadroomScore, 100);
  assert.ok(qassim.catchmentSuitabilityScore >= 60);
  assert.ok(qassim.messages.ar.includes('زراعي / ريفي'));
  assert.ok(qassim.messages.en.includes('agricultural_rural'));

  // 3. Zero-population truthful handling (no fabricated density, no Kontur H3 source claimed)
  const empty = executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
    lat: 21.5,
    lng: 41.0,
    radiusMeters: 3000,
    modeledPopulation: 0,
    populationHexagons: 0,
    competitorsInRadius: 0,
    poisInRadius: 0,
    alleysCount: 0,
    farmsCount: 0,
    buildingsCount: 0,
  }).output;

  assert.equal(empty.siteRef, 'SITE-1');
  assert.equal(empty.countryCode, null);
  assert.equal(empty.landProfile, 'low_density');
  assert.equal(empty.residentsPerCompetitor, null);
  assert.equal(empty.populationDemandScore, 0);
  assert.equal(empty.competitionHeadroomScore, 50);
  assert.equal(empty.urbanAccessScore, 0);
  assert.equal(empty.catchmentSuitabilityScore, 17.5);
  assert.equal(empty.catchmentSuitabilityScoreFormatted, '17.50');
  assert.ok(empty.messages.en.includes('zero fabricated'));
  assert.deepEqual(empty.provenance.sources, ['JENAN_PRO_MAP_MICROGEO_CATCHMENT']);

  // 4. Positive population with zero competitors -> competitionHeadroomScore === 95 & suburban_mixed profile
  const uncontested = executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
    lat: 24.82,
    lng: 46.62,
    radiusMeters: 3000,
    modeledPopulation: 18000,
    competitorsInRadius: 0,
    buildingsCount: 40,
  }).output;
  assert.equal(uncontested.landProfile, 'suburban_mixed');
  assert.equal(uncontested.residentsPerCompetitor, 18000);
  assert.equal(uncontested.competitionHeadroomScore, 95);

  // 5. Validation, Zero-PII & adversarial bounds rejection
  const isDomain400 = (err) => err instanceof DomainError && err.status === 400;
  const isDomain422 = (err) => err instanceof DomainError && err.status === 422 && /Sovereignty violation/.test(err.message);

  assert.throws(
    () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
      lat: 24.7136,
      lng: 46.6753,
      email: 'owner@example.com',
    }),
    isDomain422,
  );
  assert.throws(
    () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
      lat: 24.7136,
      lng: 46.6753,
      phone: '0551234567',
    }),
    isDomain422,
  );
  assert.throws(
    () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
      lat: 95,
      lng: 46.6753,
    }),
    isDomain400,
  );
  // Radius bounds: reject sub-meter (1e-10, 0, 0.5) and >50000
  for (const badRadius of [1e-10, 0, 0.5, 60000, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
        lat: 24.7136,
        lng: 46.6753,
        radiusMeters: badRadius,
      }),
      isDomain400,
    );
  }
  // Strict uppercase ISO2 countryCode (rejects 'sa', 'SAU', '12')
  for (const badCode of ['sa', 'SAU', '12', ' SA ']) {
    assert.throws(
      () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
        lat: 24.7136,
        lng: 46.6753,
        countryCode: badCode,
      }),
      isDomain400,
    );
  }
  // Oversized strings (>128 siteRef, >64 sector, 200k ReDoS probe)
  assert.throws(
    () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
      lat: 24.7136,
      lng: 46.6753,
      siteRef: 'S'.repeat(129),
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
      lat: 24.7136,
      lng: 46.6753,
      sector: 'a'.repeat(65),
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
      lat: 24.7136,
      lng: 46.6753,
      siteRef: '0'.repeat(200_000),
    }),
    isDomain400,
  );
  // Scientific-notation overflow, fractional discrete counts, NaN, Infinity
  for (const badCount of ['1e500', 1e500, Number.MAX_SAFE_INTEGER + 1, 0.4, 0.1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
        lat: 24.7136,
        lng: 46.6753,
        modeledPopulation: badCount,
      }),
      isDomain400,
    );
    assert.throws(
      () => executeSpatialMapsEngine('site-suitability', 'scoreCatchmentProfile', {
        lat: 24.7136,
        lng: 46.6753,
        buildingsCount: badCount,
      }),
      isDomain400,
    );
  }
});

test('Spatial Maps Pool: map-layers global 13-layer micro-geo catalog & assessCoverageReadiness verify GCC-6 full, partial v1, buildings requirement, and adversarial security guards', () => {
  assert.ok(SPATIAL_MAPS_CATALOG['map-layers'].operations.includes('assessCoverageReadiness'));
  assert.ok(CENTRAL_ENGINE_CATALOG['map-layers'].operations.includes('assessCoverageReadiness'));
  assert.equal(JENAN_GLOBAL_MICROGEO_LAYERS.length, 13);
  assert.equal(Object.isFrozen(JENAN_GLOBAL_MICROGEO_LAYERS), true);

  const expected13Keys = [
    'base', 'countries', 'regions', 'governorates', 'districts', 'places',
    'roads', 'alleys', 'farms', 'buildings', 'pois', 'water_natural', 'population',
  ];
  assert.deepEqual(JENAN_GLOBAL_MICROGEO_LAYERS.map((l) => l.key), expected13Keys);

  // Backward compatibility: default catalogLayers still returns exact 5 legacy layers without globalMicroGeoLayers
  const legacyCatalog = executeSpatialMapsEngine('map-layers', 'catalogLayers', {}).output;
  assert.equal(legacyCatalog.totalLayers, 5);
  assert.equal(legacyCatalog.layers.length, 5);
  assert.equal('globalMicroGeoLayers' in legacyCatalog, false);

  // Opt-in includeGlobalMicroGeo: true preserves totalLayers === 5 and attaches 13 global micro-geo layers
  const extendedCatalog = executeSpatialMapsEngine('map-layers', 'catalogLayers', {
    includeGlobalMicroGeo: true,
  }).output;
  assert.equal(extendedCatalog.totalLayers, 5);
  assert.equal(extendedCatalog.layers.length, 5);
  assert.equal(extendedCatalog.globalMicroGeoLayers.length, 13);
  assert.deepEqual(extendedCatalog.globalMicroGeoLayers, JENAN_GLOBAL_MICROGEO_LAYERS);

  // 1. Full 13-layer GCC-6 readiness
  const fullGcc6 = executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
    scope: 'regional-pack',
    regionPack: 'gcc-6-v2',
    countryCodes: ['sa', 'AE', 'KW', 'BH', 'OM', 'QA'],
    readyLayers: expected13Keys,
    featureCounts: {
      districts: 2450,
      alleys: 145000,
      farms: 18400,
      buildings: 4200000,
      pois: 310000,
    },
    totalModeledPopulation: 58400000,
  }).output;

  assert.equal(fullGcc6.operation, 'assessCoverageReadiness');
  assert.equal(fullGcc6.totalExpectedLayers, 13);
  assert.equal(fullGcc6.readyKnownLayers.length, 13);
  assert.deepEqual(fullGcc6.missingLayers, []);
  assert.equal(fullGcc6.readinessPercent, 100);
  assert.equal(fullGcc6.microGeoComplete, true);
  assert.deepEqual(fullGcc6.missingMicroGeoLayers, []);
  assert.equal(fullGcc6.totalFeatures, 4675850);
  assert.equal(Object.getPrototypeOf(fullGcc6.featureCounts), null);
  assert.equal(fullGcc6.totalModeledPopulation, 58400000);
  assert.deepEqual(fullGcc6.countryCodes, ['SA', 'AE', 'KW', 'BH', 'OM', 'QA']);
  assert.ok(fullGcc6.messages.ar.includes('100%'));
  assert.ok(fullGcc6.messages.en.includes('100%'));
  assert.equal(fullGcc6.provenance.statelessSanitized, true);
  assert.equal(fullGcc6.provenance.customerPiiStored, false);

  // 2. Partial v1 release missing alleys, farms, population
  const partialV1 = executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
    scope: 'global-v1',
    regionPack: null,
    readyLayers: [
      'base', 'countries', 'regions', 'governorates', 'districts',
      'places', 'roads', 'buildings', 'pois', 'water_natural',
    ],
    featureCounts: {
      districts: 1200,
      buildings: 850000,
      pois: 95000,
    },
    totalModeledPopulation: 0,
  }).output;

  assert.equal(partialV1.totalExpectedLayers, 13);
  assert.equal(partialV1.readyKnownLayers.length, 10);
  assert.deepEqual(partialV1.missingLayers, ['alleys', 'farms', 'population']);
  assert.equal(partialV1.readinessPercent, 76.92);
  assert.equal(partialV1.microGeoComplete, false);
  assert.equal(partialV1.totalFeatures, 946200);
  assert.equal(partialV1.totalModeledPopulation, 0);
  assert.ok(partialV1.messages.en.includes('alleys'));
  assert.ok(partialV1.messages.en.includes('farms'));
  assert.ok(partialV1.messages.en.includes('population'));
  assert.ok(partialV1.messages.ar.includes('alleys'));

  // 3. Missing buildings alone MUST mark microGeoComplete: false (reconciled with microGeo: true)
  const missingBuildings = executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
    scope: 'gcc-check',
    readyLayers: expected13Keys.filter((k) => k !== 'buildings'),
  }).output;
  assert.equal(missingBuildings.microGeoComplete, false);
  assert.deepEqual(missingBuildings.missingLayers, ['buildings']);
  assert.deepEqual(missingBuildings.missingMicroGeoLayers, ['buildings']);

  // 4. Validation, Zero-PII & adversarial security rejection
  const isDomain400 = (err) => err instanceof DomainError && err.status === 400;
  const isDomain422 = (err) => err instanceof DomainError && err.status === 422 && /Sovereignty violation/.test(err.message);
  const isDomain400Or422 = (err) => err instanceof DomainError && (err.status === 400 || err.status === 422);

  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      email: 'user@example.com',
    }),
    isDomain422,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      phone: '+966551234567',
    }),
    isDomain422,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: 'base',
    }),
    isDomain400,
  );
  // Prototype-pollution & forbidden keys in featureCounts (__proto__, constructor, prototype)
  const protoPayload = JSON.parse('{"readyLayers":["base"],"featureCounts":{"__proto__":10}}');
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', protoPayload),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      featureCounts: { constructor: 5 },
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      featureCounts: { prototype: 5 },
    }),
    isDomain400,
  );
  // Duplicate normalized keys & blank keys in featureCounts
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      featureCounts: { Districts: 10, districts: 20 },
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      featureCounts: { '   ': 10 },
    }),
    isDomain400,
  );
  // PII smuggled into featureCounts keys (email, phone, IBAN)
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      featureCounts: { 'victim@example.com': 1 },
    }),
    isDomain400Or422,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      featureCounts: { '0551234567': 1 },
    }),
    isDomain400Or422,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      featureCounts: { SA0380000000608010167519: 1 },
    }),
    isDomain400Or422,
  );
  // Oversized strings / arrays (>128 scope/regionPack, >64 readyLayers/keys, >300 countryCodes, 200k ReDoS probe)
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      scope: 's'.repeat(129),
      readyLayers: ['base'],
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      regionPack: 'r'.repeat(129),
      readyLayers: ['base'],
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: Array.from({ length: 65 }, (_, i) => `layer_${i}`),
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['a'.repeat(65)],
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      scope: '0'.repeat(200_000),
      readyLayers: ['base'],
    }),
    isDomain400,
  );
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      countryCodes: Array.from({ length: 301 }, () => 'SA'),
    }),
    isDomain400,
  );
  const tooManyFc = Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`layer_${i}`, 1]));
  assert.throws(
    () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
      readyLayers: ['base'],
      featureCounts: tooManyFc,
    }),
    isDomain400,
  );
  // Negative, fractional, overflow (1e500), NaN, Infinity counts
  for (const badVal of [-5, 0.4, 0.1, '1e500', 1e500, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(
      () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
        readyLayers: ['base'],
        featureCounts: { base: badVal },
      }),
      isDomain400,
    );
    assert.throws(
      () => executeSpatialMapsEngine('map-layers', 'assessCoverageReadiness', {
        readyLayers: ['base'],
        totalModeledPopulation: badVal,
      }),
      isDomain400,
    );
  }
});


