/**
 * Central Registry & Dispatcher for JENAN SECRET INTELLIGENCE WORLD
 * Spatial & Maps Pool (`spatial-maps`) — 4 Deterministic Spatial Engines.
 */
import { DomainError } from '../../core.mjs';
import { runSiteSuitability, ENGINE_VERSION as SITE_V } from './site-suitability-engine.mjs';
import { runSpatialRouting, runSpatialRoutingLive, ENGINE_VERSION as ROUTE_V } from './spatial-routing-engine.mjs';
import { runGeofenceCatchment, ENGINE_VERSION as GEO_V } from './geofence-catchment-engine.mjs';
import { runMapLayers, ENGINE_VERSION as LAYERS_V } from './map-layers-engine.mjs';

export const SPATIAL_MAPS_CATALOG = Object.freeze({
  'site-suitability': Object.freeze({
    key: 'site-suitability',
    pillar: 'spatial-maps',
    version: SITE_V,
    titleAr: 'محرك ملاءمة المواقع الجغرافية للمنشآت والفروع',
    titleEn: 'Spatial Site Suitability & Ranking Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['evaluate', 'compareSites', 'screenConstraints', 'scoreCatchmentProfile']),
    runner: runSiteSuitability,
  }),
  'spatial-routing': Object.freeze({
    key: 'spatial-routing',
    pillar: 'spatial-maps',
    version: ROUTE_V,
    titleAr: 'محرك المسارات المكانية والمسافات الحتمية',
    titleEn: 'Spatial Routing & Distance Matrix Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['haversineRoute', 'distanceMatrix', 'roadTravelRoute', 'isochrone']),
    runner: runSpatialRouting,
  }),
  'geofence-catchment': Object.freeze({
    key: 'geofence-catchment',
    pillar: 'spatial-maps',
    version: GEO_V,
    titleAr: 'محرك نطاقات الجذب والسياج الجغرافي والعناقيد',
    titleEn: 'Geofence, Catchment & Clustering Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['evaluate', 'pointInPolygon', 'clusterDensity']),
    runner: runGeofenceCatchment,
  }),
  'map-layers': Object.freeze({
    key: 'map-layers',
    pillar: 'spatial-maps',
    version: LAYERS_V,
    titleAr: 'محرك حوكمة وتنظيم طبقات خريطة جنان برو',
    titleEn: 'Jenan Map Layers Governance Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['catalogLayers', 'normalizeFeatures', 'assessCoverageReadiness']),
    runner: runMapLayers,
  }),
});

export function executeSpatialMapsEngine(engineKey, operation, payload = {}) {
  const entry = SPATIAL_MAPS_CATALOG[engineKey];
  if (!entry) {
    throw new DomainError(`Unknown spatial-maps engine '${engineKey}'`, 404);
  }
  const op = operation || entry.operations[0];
  if (!entry.operations.includes(op)) {
    throw new DomainError(`Operation '${op}' not supported by engine '${engineKey}'`, 400);
  }
  const output = entry.runner(op, payload);
  return {
    output,
    artifacts: [],
  };
}

export async function executeSpatialMapsEngineAsync(
  engineKey,
  operation,
  payload = {},
  { env = process.env, fetchImpl = globalThis.fetch } = {},
) {
  const entry = SPATIAL_MAPS_CATALOG[engineKey];
  if (!entry) {
    throw new DomainError(`Unknown spatial-maps engine '${engineKey}'`, 404);
  }
  const op = operation || entry.operations[0];
  if (!entry.operations.includes(op)) {
    throw new DomainError(`Operation '${op}' not supported by engine '${engineKey}'`, 400);
  }
  if (engineKey === 'spatial-routing' && (op === 'roadTravelRoute' || op === 'isochrone')) {
    const output = await runSpatialRoutingLive(op, payload, { env, fetchImpl });
    return { output, artifacts: [] };
  }
  return executeSpatialMapsEngine(engineKey, op, payload);
}
