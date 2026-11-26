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
import { executeSpatialMapsEngine } from '../src/engines/spatial-maps/index.mjs';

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
