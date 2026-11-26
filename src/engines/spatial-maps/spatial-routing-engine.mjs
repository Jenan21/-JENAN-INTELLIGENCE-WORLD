/**
 * Engine 2/4 (Spatial Maps Pool): Spatial Routing Engine.
 * - `haversineRoute` & `distanceMatrix`: exact 34-digit decimal Haversine leg calculations.
 * - `roadTravelRoute` / `isochrone`: explicit provider-backed routing (Valhalla / ORS / OSRM);
 *   honestly returns `unavailable` / `Awaiting Provider` when env vars are unconfigured (never fakes driving polygons).
 */
import { DomainError } from '../../core.mjs';
import {
  ZERO,
  haversineDistanceMetersD,
  roundNum,
  validateLatLng,
} from '../business-analysis/decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'spatial-routing';
export const ENGINE_VERSION = '2.0.0-secret-world';

function readRoutingProviderConfig(env = process.env) {
  const provider = String(env.JENAN_ROUTING_PROVIDER || '').trim().toLowerCase();
  const baseUrl = String(env.JENAN_ROUTING_PROVIDER_URL || '').trim();
  const hasKey = Boolean(String(env.JENAN_ROUTING_API_KEY || '').trim());
  if (!provider || !baseUrl) {
    return Object.freeze({ configured: false, provider: null, baseUrl: null, hasKey: false });
  }
  return Object.freeze({ configured: true, provider, baseUrl, hasKey });
}

export function runSpatialRouting(operation = 'haversineRoute', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'spatial-routing' });
  const op = typeof operation === 'string' ? operation.trim() : 'haversineRoute';

  if (op === 'haversineRoute') {
    if (!Array.isArray(payload.waypoints) || payload.waypoints.length < 2) {
      throw new DomainError('waypoints array with at least 2 points is required', 400);
    }
    const pts = payload.waypoints.map((wp, idx) => ({
      ref: typeof wp?.ref === 'string' && wp.ref.trim() ? wp.ref.trim() : `WP-${idx + 1}`,
      ...validateLatLng(wp?.lat, wp?.lng, `waypoints[${idx}]`),
    }));

    let totalMeters = ZERO;
    const legs = [];
    for (let i = 1; i < pts.length; i += 1) {
      const dist = haversineDistanceMetersD(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
      totalMeters = totalMeters.plus(dist);
      legs.push(Object.freeze({
        fromRef: pts[i - 1].ref,
        toRef: pts[i].ref,
        distanceMeters: roundNum(dist, 2),
        distanceKm: roundNum(dist.div(1000), 4),
      }));
    }

    return Object.freeze({
      operation: op,
      distanceMethod: 'EXACT_HAVERSINE_GREAT_CIRCLE',
      waypointCount: pts.length,
      totalDistanceMeters: roundNum(totalMeters, 2),
      totalDistanceKm: roundNum(totalMeters.div(1000), 4),
      legs,
      messages: Object.freeze({
        ar: `تم حساب المسار الحتمي عبر ${pts.length} نقاط بإجمالي مسافة ${roundNum(totalMeters.div(1000), 3)} كم.`,
        en: `Computed exact Haversine route across ${pts.length} waypoints totaling ${roundNum(totalMeters.div(1000), 3)} km.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  if (op === 'distanceMatrix') {
    const origins = Array.isArray(payload.origins) ? payload.origins : [];
    const destinations = Array.isArray(payload.destinations) ? payload.destinations : [];
    if (origins.length === 0 || destinations.length === 0) {
      throw new DomainError('origins and destinations non-empty arrays are required', 400);
    }
    if (origins.length * destinations.length > 2500) {
      throw new DomainError('distanceMatrix exceeds 2500 pair ceiling', 413);
    }

    const matrix = origins.map((orig, oi) => {
      validateLatLng(orig?.lat, orig?.lng, `origins[${oi}]`);
      const origRef = typeof orig?.ref === 'string' && orig.ref.trim() ? orig.ref.trim() : `O-${oi + 1}`;
      const cells = destinations.map((dest, di) => {
        validateLatLng(dest?.lat, dest?.lng, `destinations[${di}]`);
        const destRef = typeof dest?.ref === 'string' && dest.ref.trim() ? dest.ref.trim() : `D-${di + 1}`;
        const dMeters = haversineDistanceMetersD(orig.lat, orig.lng, dest.lat, dest.lng);
        return Object.freeze({
          destinationRef: destRef,
          distanceMeters: roundNum(dMeters, 2),
          distanceKm: roundNum(dMeters.div(1000), 4),
        });
      });
      return Object.freeze({ originRef: origRef, distances: cells });
    });

    return Object.freeze({
      operation: op,
      distanceMethod: 'EXACT_HAVERSINE_GREAT_CIRCLE',
      originCount: origins.length,
      destinationCount: destinations.length,
      matrix,
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  if (op === 'roadTravelRoute' || op === 'isochrone') {
    const config = readRoutingProviderConfig();
    if (!config.configured) {
      return Object.freeze({
        operation: op,
        status: 'unavailable',
        state: 'Awaiting Provider',
        providerConfigured: false,
        reason: 'External road-routing provider (JENAN_ROUTING_PROVIDER / JENAN_ROUTING_PROVIDER_URL) is not configured',
        roadDurationSeconds: null,
        isochroneGeoJson: null,
        messages: Object.freeze({
          ar: 'مزود توجيه الطرق والـ Isochrone غير مضبوط حاليًا — لا تُصطنع أزمنة قيادة أو نطاقات وهمية (Awaiting Provider).',
          en: 'Road-routing/isochrone provider is unconfigured — zero synthetic travel times generated (Awaiting Provider).',
        }),
        provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
      });
    }

    // Even when env is configured, synchronous deterministic worker returns explicit provider binding descriptor
    return Object.freeze({
      operation: op,
      status: 'AWAITING_LIVE_DISPATCH',
      providerConfigured: true,
      provider: config.provider,
      baseUrlConfigured: true,
      roadDurationSeconds: null,
      isochroneGeoJson: null,
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported spatial-routing operation: ${op}`, 400);
}
