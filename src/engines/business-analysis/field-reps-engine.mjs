/**
 * Engine 12/13 (Business Analysis Pool): Field Reps Engine.
 * Verifies geofence compliance via 34-digit decimal Haversine math & computes sequential route distance.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ZERO,
  haversineDistanceMetersD,
  nonNegativeD,
  roundNum,
  roundStr,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'field-reps';
export const ENGINE_VERSION = '2.0.0-secret-world';

export function runFieldReps(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'field-reps' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'analyze' || op === 'verifyGeofenceCompliance' || op === 'routeAudit') {
    if (!Array.isArray(payload.visits) || payload.visits.length === 0) {
      throw new DomainError('visits non-empty array is required', 400);
    }
    const defaultRadiusMeters = nonNegativeD(payload.defaultRadiusMeters ?? 250, 'defaultRadiusMeters');

    let inGeofenceCount = 0;
    let outOfGeofenceCount = 0;
    let completedCount = 0;
    const byRep = new Map();

    const evaluatedVisits = payload.visits.map((v, idx) => {
      if (!v || typeof v !== 'object') throw new DomainError(`visits[${idx}] must be an object`, 400);
      const visitRef = typeof v.visitRef === 'string' && v.visitRef.trim() ? v.visitRef.trim() : `VIS-${idx + 1}`;
      const repRef = typeof v.repRef === 'string' && v.repRef.trim() ? v.repRef.trim() : 'REP-ANON';
      const siteRef = typeof v.siteRef === 'string' && v.siteRef.trim() ? v.siteRef.trim() : `SITE-${idx + 1}`;
      const radiusMeters = v.radiusMeters !== undefined
        ? nonNegativeD(v.radiusMeters, `visits[${idx}].radiusMeters`)
        : defaultRadiusMeters;

      const distMeters = haversineDistanceMetersD(v.checkInLat, v.checkInLng, v.targetLat, v.targetLng);
      const compliant = distMeters.lte(radiusMeters);
      if (compliant) inGeofenceCount += 1;
      else outOfGeofenceCount += 1;

      const completed = v.completed !== false;
      if (completed) completedCount += 1;

      if (!byRep.has(repRef)) byRep.set(repRef, []);
      byRep.get(repRef).push({ lat: v.checkInLat, lng: v.checkInLng, compliant });

      return Object.freeze({
        visitRef,
        repRef,
        siteRef,
        distanceFromTargetMeters: roundNum(distMeters, 2),
        allowedRadiusMeters: roundNum(radiusMeters, 2),
        geofenceCompliant: compliant,
        completed,
      });
    });

    const repRoutes = [];
    for (const [repRef, pts] of byRep.entries()) {
      let routeMeters = ZERO;
      for (let i = 1; i < pts.length; i += 1) {
        routeMeters = routeMeters.plus(
          haversineDistanceMetersD(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng),
        );
      }
      const repCompliant = pts.filter((p) => p.compliant).length;
      repRoutes.push(Object.freeze({
        repRef,
        visitCount: pts.length,
        compliantVisitCount: repCompliant,
        geofenceCompliancePct: roundStr(D(repCompliant).div(pts.length).times(100), 2),
        sequentialRouteDistanceKm: roundNum(routeMeters.div(1000), 3),
      }));
    }

    const total = evaluatedVisits.length;
    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        totalVisits: total,
        completedVisits: completedCount,
        completionRatePct: roundStr(D(completedCount).div(total).times(100), 2),
        geofenceCompliantCount: inGeofenceCount,
        geofenceViolationsCount: outOfGeofenceCount,
        geofenceCompliancePct: roundStr(D(inGeofenceCount).div(total).times(100), 2),
        trackedRepCount: repRoutes.length,
      }),
      repSummaries: repRoutes,
      visits: evaluatedVisits,
      messages: Object.freeze({
        ar: `تم تدقيق ${total} زيارة ميدانية بسياج Haversine الدقيق: نسبة الالتزام الجغرافي ${roundStr(D(inGeofenceCount).div(total).times(100), 2)}%.`,
        en: `Audited ${total} field visits via exact Haversine geofencing: ${roundStr(D(inGeofenceCount).div(total).times(100), 2)}% compliant.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported field-reps operation: ${op}`, 400);
}
