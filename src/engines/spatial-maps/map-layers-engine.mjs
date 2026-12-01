/**
 * Engine 4/4 (Spatial Maps Pool): Map Layers Governance & Spatial Cataloging Engine.
 * Organizes Jenan Pro Map layers (legacy operational overlays + 13 Global Planet
 * micro-geography layers), validates spatial GeoJSON bounds/features, assesses global
 * coverage readiness deterministically, and rejects customer PII in feature properties.
 */
import { DomainError } from '../../core.mjs';
import { D, ZERO, nonNegativeD, roundNum, validateLatLng } from '../business-analysis/decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';
import { detectSensitiveIdentifiers } from '../../knowledge/reference-classifier.mjs';

export const ENGINE_KEY = 'map-layers';
export const ENGINE_VERSION = '2.0.0-secret-world';

const MAX_SAFE_INT_D = D(Number.MAX_SAFE_INTEGER);
const MAX_READY_LAYERS = 64;
const MAX_FEATURE_COUNT_KEYS = 64;
const MAX_COUNTRY_CODES = 300;
const MAX_KEY_LEN = 64;
const MAX_META_LEN = 128;
const SAFE_READY_LAYER_RE = /^[a-z][a-z0-9_-]{0,63}$/i;
const SAFE_FEATURE_COUNT_KEY_RE = /^[a-z][a-z0-9_]{0,63}$/;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

function assertPreScanBoundedPayload(node, { maxStringLen = 256, maxNodes = 1000, maxDepth = 8 } = {}) {
  if (node === undefined || node === null) return;
  let visited = 0;
  const stack = [{ value: node, depth: 0 }];
  while (stack.length > 0) {
    const { value, depth } = stack.pop();
    visited += 1;
    if (visited > maxNodes) {
      throw new DomainError('Payload exceeds bounded node limit', 400);
    }
    if (depth > maxDepth) {
      throw new DomainError('Payload exceeds bounded nesting depth', 400);
    }
    if (typeof value === 'string') {
      if (value.length > maxStringLen) {
        throw new DomainError(`String value exceeds maximum allowed length (${maxStringLen})`, 400);
      }
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length > MAX_COUNTRY_CODES) {
        throw new DomainError(`Array value exceeds maximum allowed length (${MAX_COUNTRY_CODES})`, 400);
      }
      for (let i = 0; i < value.length; i += 1) {
        stack.push({ value: value[i], depth: depth + 1 });
      }
      continue;
    }
    if (value && typeof value === 'object') {
      const keys = Object.keys(value);
      if (keys.length > MAX_FEATURE_COUNT_KEYS) {
        throw new DomainError(`Object exceeds maximum allowed key count (${MAX_FEATURE_COUNT_KEYS})`, 400);
      }
      for (const k of keys) {
        if (k.length > MAX_KEY_LEN) {
          throw new DomainError(`Object key exceeds maximum allowed length (${MAX_KEY_LEN})`, 400);
        }
        stack.push({ value: value[k], depth: depth + 1 });
      }
    }
  }
}

function assertCoverageReadinessPreScanBounds(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new DomainError('payload object is required', 400);
  }
  if (!Array.isArray(payload.readyLayers)) {
    throw new DomainError('readyLayers array of strings is required', 400);
  }
  if (payload.readyLayers.length > MAX_READY_LAYERS) {
    throw new DomainError(`readyLayers exceeds maximum length (${MAX_READY_LAYERS})`, 400);
  }
  for (let i = 0; i < payload.readyLayers.length; i += 1) {
    const rawKey = payload.readyLayers[i];
    if (typeof rawKey !== 'string' || rawKey.length === 0 || rawKey.length > MAX_KEY_LEN) {
      throw new DomainError(`readyLayers[${i}] must be a non-empty string of length <= ${MAX_KEY_LEN}`, 400);
    }
  }
  if (payload.scope !== undefined && payload.scope !== null) {
    if (typeof payload.scope !== 'string' || payload.scope.length > MAX_META_LEN) {
      throw new DomainError(`scope must be a string of length <= ${MAX_META_LEN}`, 400);
    }
  }
  if (payload.regionPack !== undefined && payload.regionPack !== null) {
    if (typeof payload.regionPack !== 'string' || payload.regionPack.length > MAX_META_LEN) {
      throw new DomainError(`regionPack must be a string of length <= ${MAX_META_LEN} or null`, 400);
    }
  }
  if (payload.countryCodes !== undefined && payload.countryCodes !== null) {
    if (!Array.isArray(payload.countryCodes)) {
      throw new DomainError('countryCodes must be an array of ISO country codes', 400);
    }
    if (payload.countryCodes.length > MAX_COUNTRY_CODES) {
      throw new DomainError(`countryCodes exceeds maximum length (${MAX_COUNTRY_CODES})`, 400);
    }
    for (let i = 0; i < payload.countryCodes.length; i += 1) {
      const code = payload.countryCodes[i];
      if (typeof code !== 'string' || code.length === 0 || code.length > 16) {
        throw new DomainError(`countryCodes[${i}] must be a 2- or 3-letter ISO country code`, 400);
      }
    }
  }
  if (payload.featureCounts !== undefined && payload.featureCounts !== null) {
    if (typeof payload.featureCounts !== 'object' || Array.isArray(payload.featureCounts)) {
      throw new DomainError('featureCounts must be an object mapping layer keys to non-negative integers', 400);
    }
    const keys = Object.keys(payload.featureCounts);
    if (keys.length > MAX_FEATURE_COUNT_KEYS) {
      throw new DomainError(`featureCounts exceeds maximum entry count (${MAX_FEATURE_COUNT_KEYS})`, 400);
    }
    for (const k of keys) {
      if (k.length === 0 || k.length > MAX_KEY_LEN) {
        throw new DomainError(`featureCounts key length must be between 1 and ${MAX_KEY_LEN}`, 400);
      }
    }
  }
  assertPreScanBoundedPayload(payload);
}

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

export const JENAN_GLOBAL_MICROGEO_LAYERS = Object.freeze([
  Object.freeze({
    key: 'base',
    titleAr: 'خريطة الأساس العالمية (التضاريس والسواحل)',
    titleEn: 'Global Planet Base Map (Landmass & Coastlines)',
    category: 'foundation',
    geometryType: 'Polygon',
    minZoomHint: 0,
    microGeo: false,
  }),
  Object.freeze({
    key: 'countries',
    titleAr: 'الدول والحدود الدولية (222 دولة وإقليم)',
    titleEn: 'Countries & International Borders (222 Countries)',
    category: 'administrative',
    geometryType: 'Polygon',
    minZoomHint: 1,
    microGeo: false,
  }),
  Object.freeze({
    key: 'regions',
    titleAr: 'المناطق الإدارية والأقاليم',
    titleEn: 'Administrative Regions & Provinces',
    category: 'administrative',
    geometryType: 'Polygon',
    minZoomHint: 4,
    microGeo: false,
  }),
  Object.freeze({
    key: 'governorates',
    titleAr: 'المحافظات والمقاطعات',
    titleEn: 'Governorates & Counties',
    category: 'administrative',
    geometryType: 'Polygon',
    minZoomHint: 7,
    microGeo: false,
  }),
  Object.freeze({
    key: 'districts',
    titleAr: 'الأحياء والمربعات الحضرية',
    titleEn: 'Urban Districts & Neighborhoods',
    category: 'micro_geography',
    geometryType: 'Polygon',
    minZoomHint: 10,
    microGeo: true,
  }),
  Object.freeze({
    key: 'places',
    titleAr: 'المدن والقرى والتجمعات السكانية',
    titleEn: 'Cities, Towns, Villages & Localities',
    category: 'settlements',
    geometryType: 'Point',
    minZoomHint: 5,
    microGeo: false,
  }),
  Object.freeze({
    key: 'roads',
    titleAr: 'شبكة الطرق السريعة والشوارع الرئيسية',
    titleEn: 'Highways, Arterials & Primary Roads',
    category: 'transport',
    geometryType: 'LineString',
    minZoomHint: 8,
    microGeo: false,
  }),
  Object.freeze({
    key: 'alleys',
    titleAr: 'الحارات والأزقة والشوارع الفرعية الدقيقة',
    titleEn: 'Alleys, Lanes & Micro-Street Network',
    category: 'micro_geography',
    geometryType: 'LineString',
    minZoomHint: 13,
    microGeo: true,
  }),
  Object.freeze({
    key: 'farms',
    titleAr: 'المزارع والأراضي الزراعية والبساتين',
    titleEn: 'Farms, Agricultural Parcels & Orchards',
    category: 'micro_geography',
    geometryType: 'Polygon',
    minZoomHint: 11,
    microGeo: true,
  }),
  Object.freeze({
    key: 'buildings',
    titleAr: 'بصمات المباني والكتل العمرانية',
    titleEn: 'Building Footprints & Structures',
    category: 'micro_geography',
    geometryType: 'Polygon',
    minZoomHint: 14,
    microGeo: true,
  }),
  Object.freeze({
    key: 'pois',
    titleAr: 'نقاط الاهتمام والمنشآت التجارية والخدمية',
    titleEn: 'Points of Interest (Commercial & Civic POIs)',
    category: 'micro_geography',
    geometryType: 'Point',
    minZoomHint: 12,
    microGeo: true,
  }),
  Object.freeze({
    key: 'water_natural',
    titleAr: 'المسطحات المائية والأودية والمعالم الطبيعية',
    titleEn: 'Water Bodies, Wadis & Natural Features',
    category: 'environment',
    geometryType: 'Polygon',
    minZoomHint: 6,
    microGeo: false,
  }),
  Object.freeze({
    key: 'population',
    titleAr: 'توزيع السكان الشبكي السداسي (Kontur H3)',
    titleEn: 'Kontur H3 Modeled Population Grid',
    category: 'demographics',
    geometryType: 'Polygon',
    minZoomHint: 7,
    microGeo: true,
  }),
]);

const GLOBAL_MICROGEO_LAYER_KEYS = Object.freeze(JENAN_GLOBAL_MICROGEO_LAYERS.map((l) => l.key));
const GLOBAL_MICROGEO_LAYER_KEY_SET = new Set(GLOBAL_MICROGEO_LAYER_KEYS);
const REQUIRED_MICROGEO_LAYER_KEYS = Object.freeze(
  JENAN_GLOBAL_MICROGEO_LAYERS.filter((l) => l.microGeo).map((l) => l.key),
);

export function runMapLayers(operation = 'catalogLayers', payload = {}) {
  const op = typeof operation === 'string' ? operation.trim() : 'catalogLayers';
  if (op === 'assessCoverageReadiness') {
    assertCoverageReadinessPreScanBounds(payload);
  }
  assertSovereignSanitizedPayload(payload, { context: 'map-layers' });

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
      ...(payload.includeGlobalMicroGeo === true
        ? { globalMicroGeoLayers: JENAN_GLOBAL_MICROGEO_LAYERS }
        : {}),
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

  if (op === 'assessCoverageReadiness') {
    const readySet = new Set();
    for (let i = 0; i < payload.readyLayers.length; i += 1) {
      const trimmed = payload.readyLayers[i].trim();
      const normalized = trimmed.toLowerCase();
      if (!trimmed || FORBIDDEN_OBJECT_KEYS.has(normalized) || !SAFE_READY_LAYER_RE.test(trimmed)) {
        throw new DomainError(`readyLayers[${i}] must be a valid layer token matching /^[a-z][a-z0-9_-]{0,63}$/i`, 400);
      }
      readySet.add(normalized);
    }

    const scope = typeof payload.scope === 'string' && payload.scope.trim()
      ? payload.scope.trim()
      : 'global';

    const regionPack = typeof payload.regionPack === 'string' && payload.regionPack.trim()
      ? payload.regionPack.trim()
      : null;

    let countryCodes = [];
    if (payload.countryCodes !== undefined && payload.countryCodes !== null) {
      const seenCodes = new Set();
      countryCodes = payload.countryCodes.map((code, idx) => {
        if (!/^[A-Za-z]{2,3}$/.test(code.trim())) {
          throw new DomainError(`countryCodes[${idx}] must be a 2- or 3-letter ISO country code`, 400);
        }
        return code.trim().toUpperCase();
      }).filter((code) => {
        if (seenCodes.has(code)) return false;
        seenCodes.add(code);
        return true;
      });
    }

    let totalFeaturesD = ZERO;
    const normalizedFeatureCounts = Object.create(null);
    if (payload.featureCounts !== undefined && payload.featureCounts !== null) {
      const seenFeatureKeys = new Set();
      for (const [rawKey, rawCount] of Object.entries(payload.featureCounts)) {
        const keyPii = detectSensitiveIdentifiers(rawKey);
        if (keyPii.blocking.length > 0 || keyPii.warnings.length > 0) {
          throw new DomainError(
            `Sovereignty violation in map-layers: sensitive PII identifier in featureCounts key (${[...keyPii.blocking, ...keyPii.warnings].join(', ')})`,
            422,
          );
        }
        const trimmedKey = rawKey.trim();
        const normalizedKey = trimmedKey.toLowerCase();
        if (
          !trimmedKey
          || FORBIDDEN_OBJECT_KEYS.has(normalizedKey)
          || !SAFE_FEATURE_COUNT_KEY_RE.test(normalizedKey)
        ) {
          throw new DomainError(`Invalid featureCounts key: '${rawKey}'`, 400);
        }
        if (seenFeatureKeys.has(normalizedKey)) {
          throw new DomainError(`Duplicate normalized featureCounts key: '${normalizedKey}'`, 400);
        }
        seenFeatureKeys.add(normalizedKey);
        const countD = nonNegativeSafeIntegerD(rawCount, `featureCounts.${normalizedKey}`);
        totalFeaturesD = totalFeaturesD.plus(countD);
        if (totalFeaturesD.gt(MAX_SAFE_INT_D)) {
          throw new DomainError(`totalFeatures exceeds maximum safe integer (${Number.MAX_SAFE_INTEGER})`, 400);
        }
        normalizedFeatureCounts[normalizedKey] = roundNum(countD, 0);
      }
    }

    const totalModeledPopulationD = nonNegativeSafeIntegerD(
      payload.totalModeledPopulation ?? 0,
      'totalModeledPopulation',
    );

    const totalExpectedLayers = JENAN_GLOBAL_MICROGEO_LAYERS.length;
    const readyKnownLayers = Object.freeze(GLOBAL_MICROGEO_LAYER_KEYS.filter((k) => readySet.has(k)));
    const missingLayers = Object.freeze(GLOBAL_MICROGEO_LAYER_KEYS.filter((k) => !readySet.has(k)));
    const unknownLayers = Object.freeze([...readySet].filter((k) => !GLOBAL_MICROGEO_LAYER_KEY_SET.has(k)));
    const readinessPercent = roundNum(D(readyKnownLayers.length).div(totalExpectedLayers).times(100), 2);
    const missingMicroGeoLayers = Object.freeze(REQUIRED_MICROGEO_LAYER_KEYS.filter((k) => !readySet.has(k)));
    const microGeoComplete = missingMicroGeoLayers.length === 0;
    const totalFeatures = roundNum(totalFeaturesD, 0);
    const totalModeledPopulation = roundNum(totalModeledPopulationD, 0);

    const scopeLabel = regionPack ? `${scope} / ${regionPack}` : scope;
    const messages = missingLayers.length === 0
      ? Object.freeze({
          ar: `جاهزية طبقات خريطة جنان برو العالمية (${scopeLabel}) مكتملة بنسبة ${readinessPercent}% (${readyKnownLayers.length}/${totalExpectedLayers} طبقة) مع اكتمال التغطية الجغرافية الدقيقة وإجمالي ${totalFeatures} معلم و${totalModeledPopulation} نسمة منمذجة.`,
          en: `JENAN PRO MAP global coverage readiness (${scopeLabel}) is complete at ${readinessPercent}% (${readyKnownLayers.length}/${totalExpectedLayers} layers) with full micro-geography coverage, ${totalFeatures} features, and ${totalModeledPopulation} modeled residents.`,
        })
      : Object.freeze({
          ar: `جاهزية طبقات خريطة جنان برو (${scopeLabel}) تبلغ ${readinessPercent}% (${readyKnownLayers.length}/${totalExpectedLayers} طبقة)؛ الطبقات المفقودة: ${missingLayers.join(', ')}. اكتمال الجغرافيا الدقيقة: ${microGeoComplete ? 'مكتمل' : 'غير مكتمل'}.`,
          en: `JENAN PRO MAP coverage readiness (${scopeLabel}) is ${readinessPercent}% (${readyKnownLayers.length}/${totalExpectedLayers} layers); missing layers: ${missingLayers.join(', ')}. Micro-geography completeness: ${microGeoComplete ? 'complete' : 'incomplete'}.`,
        });

    return Object.freeze({
      operation: op,
      scope,
      regionPack,
      countryCodes: Object.freeze(countryCodes),
      totalExpectedLayers,
      readyKnownLayers,
      missingLayers,
      unknownLayers,
      readinessPercent,
      microGeoComplete,
      missingMicroGeoLayers,
      totalFeatures,
      featureCounts: Object.freeze(normalizedFeatureCounts),
      totalModeledPopulation,
      messages,
      provenance: buildDeterministicProvenance({
        engineKey: ENGINE_KEY,
        engineVersion: ENGINE_VERSION,
        operation: op,
        inputs: payload,
        sources: ['JENAN_GLOBAL_MICROGEO_LAYERS@13'],
        assumptions: [
          `microGeoComplete requires all ${REQUIRED_MICROGEO_LAYER_KEYS.length} microGeo layers: ${REQUIRED_MICROGEO_LAYER_KEYS.join(', ')}`,
        ],
      }),
    });
  }

  throw new DomainError(`Unsupported map-layers operation: ${op}`, 400);
}

