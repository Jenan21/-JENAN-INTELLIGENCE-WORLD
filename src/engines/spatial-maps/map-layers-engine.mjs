/**
 * Engine 4/4 (Spatial Maps Pool): Map Layers Governance & Spatial Cataloging Engine.
 * Organizes Jenan Pro Map layers, validates spatial GeoJSON bounds/features,
 * computes bbox & feature statistics, and rejects customer PII in feature properties.
 */
import { DomainError } from '../../core.mjs';
import { D, roundNum, validateLatLng } from '../business-analysis/decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'map-layers';
export const ENGINE_VERSION = '2.0.0-secret-world';

export const JENAN_MAP_LAYER_CATALOG = Object.freeze([
  Object.freeze({
    key: 'commercial_zones',
    titleAr: 'النطاقات التجارية والأحياء المستهدفة',
    titleEn: 'Commercial Districts & Trade Zones',
    category: 'market',
    defaultVisible: true,
    exportable: true,
    geometryType: 'Polygon',
  }),
  Object.freeze({
    key: 'competitor_clusters',
    titleAr: 'تجمعات المنافسين الكثيفة (مجهّلة)',
    titleEn: 'Anonymized Competitor Clusters',
    category: 'competition',
    defaultVisible: true,
    exportable: true,
    geometryType: 'Point',
  }),
  Object.freeze({
    key: 'demand_anchors',
    titleAr: 'نقاط الجذب والطلب السكاني',
    titleEn: 'Demand & Footfall Anchors',
    category: 'demand',
    defaultVisible: true,
    exportable: true,
    geometryType: 'Point',
  }),
  Object.freeze({
    key: 'constraint_exclusion_zones',
    titleAr: 'المحددات البلدية والتنظيمية',
    titleEn: 'Zoning & Regulatory Exclusion Constraints',
    category: 'governance',
    defaultVisible: false,
    exportable: false,
    geometryType: 'Polygon',
  }),
  Object.freeze({
    key: 'field_coverage_geofences',
    titleAr: 'نطاقات التغطية والسياج الميداني',
    titleEn: 'Field Coverage Geofences',
    category: 'operations',
    defaultVisible: false,
    exportable: false,
    geometryType: 'Polygon',
  }),
]);

export function runMapLayers(operation = 'catalogLayers', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'map-layers' });
  const op = typeof operation === 'string' ? operation.trim() : 'catalogLayers';

  if (op === 'catalogLayers') {
    const categoryFilter = typeof payload.category === 'string' && payload.category.trim()
      ? payload.category.trim().toLowerCase()
      : null;
    const layers = categoryFilter
      ? JENAN_MAP_LAYER_CATALOG.filter((l) => l.category === categoryFilter)
      : JENAN_MAP_LAYER_CATALOG;

    return Object.freeze({
      operation: op,
      totalLayers: layers.length,
      layers,
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  if (op === 'normalizeFeatures') {
    if (!Array.isArray(payload.features) || payload.features.length === 0) {
      throw new DomainError('features non-empty array is required', 400);
    }
    const categoryCounts = {};
    let minLat = 90;
    let maxLat = -90;
    let minLng = 180;
    let maxLng = -180;

    const normalized = payload.features.map((f, idx) => {
      if (!f || typeof f !== 'object') throw new DomainError(`features[${idx}] must be an object`, 400);
      const coord = validateLatLng(f.lat, f.lng, `features[${idx}]`);
      const latN = Number(coord.lat.toString());
      const lngN = Number(coord.lng.toString());
      if (latN < minLat) minLat = latN;
      if (latN > maxLat) maxLat = latN;
      if (lngN < minLng) minLng = lngN;
      if (lngN > maxLng) maxLng = lngN;

      const layerKey = typeof f.layerKey === 'string' && f.layerKey.trim() ? f.layerKey.trim() : 'commercial_zones';
      categoryCounts[layerKey] = (categoryCounts[layerKey] || 0) + 1;
      const featureRef = typeof f.featureRef === 'string' && f.featureRef.trim() ? f.featureRef.trim() : `FEAT-${idx + 1}`;

      return Object.freeze({
        type: 'Feature',
        id: featureRef,
        geometry: Object.freeze({ type: 'Point', coordinates: [lngN, latN] }),
        properties: Object.freeze({
          featureRef,
          layerKey,
          label: typeof f.label === 'string' ? f.label.slice(0, 120) : featureRef,
          weight: f.weight !== undefined ? roundNum(D(f.weight, `features[${idx}].weight`), 2) : 1,
        }),
      });
    });

    return Object.freeze({
      operation: op,
      featureCount: normalized.length,
      bbox: [minLng, minLat, maxLng, maxLat],
      layerCounts: categoryCounts,
      featureCollection: Object.freeze({
        type: 'FeatureCollection',
        features: normalized,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported map-layers operation: ${op}`, 400);
}
