/**
 * Engine 3/4 (Spatial Maps Pool): Geofence & Catchment Engine.
 * Supports circular radius checks, ray-casting point-in-polygon tests,
 * and Haversine spatial clustering of commercial density.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ZERO,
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

export const ENGINE_KEY = 'geofence-catchment';
export const ENGINE_VERSION = '2.0.0-secret-world';

function pointInPolygon(latNum, lngNum, polygonVertices) {
  let inside = false;
  for (let i = 0, j = polygonVertices.length - 1; i < polygonVertices.length; j = i++) {
    const xi = polygonVertices[i][0];
    const yi = polygonVertices[i][1];
    const xj = polygonVertices[j][0];
    const yj = polygonVertices[j][1];
    const intersect = (yi > lngNum) !== (yj > lngNum)
      && (latNum < ((xj - xi) * (lngNum - yi)) / ((yj - yi) || 1e-18) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function runGeofenceCatchment(operation = 'evaluate', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'geofence-catchment' });
  const op = typeof operation === 'string' ? operation.trim() : 'evaluate';

  if (op === 'evaluate' || op === 'pointInPolygon') {
    if (!Array.isArray(payload.points) || payload.points.length === 0) {
      throw new DomainError('points non-empty array is required', 400);
    }

    const polygon = Array.isArray(payload.polygon) && payload.polygon.length >= 3
      ? payload.polygon.map((v, i) => {
        const pt = validateLatLng(v?.lat ?? v?.[0], v?.lng ?? v?.[1], `polygon[${i}]`);
        return [Number(pt.lat.toString()), Number(pt.lng.toString())];
      })
      : null;

    const circleCenter = payload.center && typeof payload.center === 'object'
      ? validateLatLng(payload.center.lat, payload.center.lng, 'center')
      : null;
    const radiusMeters = circleCenter
      ? nonNegativeD(payload.radiusMeters ?? 1000, 'radiusMeters')
      : null;

    if (!polygon && !circleCenter) {
      throw new DomainError('Either center+radiusMeters or polygon (>= 3 vertices) is required', 400);
    }

    let insideCount = 0;
    const evaluated = payload.points.map((pt, idx) => {
      const coord = validateLatLng(pt?.lat, pt?.lng, `points[${idx}]`);
      const pointRef = typeof pt?.ref === 'string' && pt.ref.trim() ? pt.ref.trim() : `PT-${idx + 1}`;
      const inCircle = circleCenter
        ? haversineDistanceMetersD(coord.lat, coord.lng, circleCenter.lat, circleCenter.lng).lte(radiusMeters)
        : null;
      const inPoly = polygon
        ? pointInPolygon(Number(coord.lat.toString()), Number(coord.lng.toString()), polygon)
        : null;
      const inside = (inCircle === null || inCircle) && (inPoly === null || inPoly);
      if (inside) insideCount += 1;

      return Object.freeze({
        pointRef,
        inside,
        insideCircle: inCircle,
        insidePolygon: inPoly,
      });
    });

    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        totalPoints: evaluated.length,
        insideCount,
        outsideCount: evaluated.length - insideCount,
        containmentRatePct: roundStr(D(insideCount).div(evaluated.length).times(100), 2),
      }),
      points: evaluated,
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  if (op === 'clusterDensity') {
    if (!Array.isArray(payload.points) || payload.points.length === 0) {
      throw new DomainError('points non-empty array is required', 400);
    }
    const epsMeters = nonNegativeD(payload.epsMeters ?? 500, 'epsMeters');
    if (epsMeters.lte(0)) throw new DomainError('epsMeters must be > 0', 400);
    const minPoints = Math.max(1, Number(payload.minPoints ?? 2));

    const pts = payload.points.map((p, i) => ({
      ref: typeof p?.ref === 'string' && p.ref.trim() ? p.ref.trim() : `PT-${i + 1}`,
      ...validateLatLng(p?.lat, p?.lng, `points[${i}]`),
    }));

    const visited = new Set();
    const clusters = [];
    let noiseCount = 0;

    for (let i = 0; i < pts.length; i += 1) {
      if (visited.has(i)) continue;
      const neighbors = [];
      for (let j = 0; j < pts.length; j += 1) {
        if (haversineDistanceMetersD(pts[i].lat, pts[i].lng, pts[j].lat, pts[j].lng).lte(epsMeters)) {
          neighbors.push(j);
        }
      }
      if (neighbors.length < minPoints) {
        visited.add(i);
        noiseCount += 1;
        continue;
      }
      const clusterMembers = new Set(neighbors);
      const queue = [...neighbors];
      while (queue.length > 0) {
        const cur = queue.shift();
        if (visited.has(cur)) continue;
        visited.add(cur);
        const curNeighbors = [];
        for (let k = 0; k < pts.length; k += 1) {
          if (haversineDistanceMetersD(pts[cur].lat, pts[cur].lng, pts[k].lat, pts[k].lng).lte(epsMeters)) {
            curNeighbors.push(k);
          }
        }
        if (curNeighbors.length >= minPoints) {
          for (const nb of curNeighbors) {
            if (!clusterMembers.has(nb)) {
              clusterMembers.add(nb);
              queue.push(nb);
            }
          }
        }
      }
      const members = [...clusterMembers].map((idx) => pts[idx].ref);
      clusters.push(Object.freeze({
        clusterId: `CL-${clusters.length + 1}`,
        size: members.length,
        memberRefs: members,
      }));
    }

    return Object.freeze({
      operation: op,
      epsMeters: roundNum(epsMeters, 0),
      minPoints,
      clusterCount: clusters.length,
      isolatedPointsCount: noiseCount,
      clusters,
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported geofence-catchment operation: ${op}`, 400);
}
