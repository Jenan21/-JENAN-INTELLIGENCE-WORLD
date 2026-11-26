/**
 * Shared arbitrary-precision decimal arithmetic for JENAN Secret Intelligence World
 * Business Analysis & Spatial Maps engines.
 *
 * Uses Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN }) to eliminate
 * IEEE-754 floating-point drift in financial, accounting, margin, NPV/IRR, and Haversine math.
 */
import Decimal from 'decimal.js';
import { DomainError } from '../../core.mjs';

export const PreciseDecimal = Decimal.clone({
  precision: 34,
  rounding: Decimal.ROUND_HALF_EVEN,
});

export const ZERO = new PreciseDecimal(0);
export const ONE = new PreciseDecimal(1);
export const HUNDRED = new PreciseDecimal(100);
const PI = PreciseDecimal.acos(-1);
const DEG_TO_RAD = PI.div(180);
const EARTH_RADIUS_METERS = new PreciseDecimal(6371000);

export function D(value, fieldName = 'numeric value') {
  if (value instanceof PreciseDecimal || Decimal.isDecimal(value)) {
    const out = new PreciseDecimal(value);
    if (!out.isFinite()) throw new DomainError(`Invalid non-finite ${fieldName}`, 400);
    return out;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new DomainError(`Invalid non-finite ${fieldName}`, 400);
    return new PreciseDecimal(String(value));
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) throw new DomainError(`Empty ${fieldName}`, 400);
    try {
      const out = new PreciseDecimal(trimmed);
      if (!out.isFinite()) throw new DomainError(`Invalid non-finite ${fieldName}`, 400);
      return out;
    } catch {
      throw new DomainError(`Invalid numeric string for ${fieldName}`, 400);
    }
  }
  throw new DomainError(`Expected number or numeric string for ${fieldName}`, 400);
}

export function maybeD(value, fieldName = 'numeric value') {
  if (value === undefined || value === null || value === '') return null;
  return D(value, fieldName);
}

export function nonNegativeD(value, fieldName = 'numeric value') {
  const d = D(value, fieldName);
  if (d.lt(0)) throw new DomainError(`${fieldName} must be >= 0`, 400);
  return d;
}

export function positiveD(value, fieldName = 'numeric value') {
  const d = D(value, fieldName);
  if (d.lte(0)) throw new DomainError(`${fieldName} must be > 0`, 400);
  return d;
}

export function divOrNull(numerator, denominator, fieldName = 'denominator') {
  const num = D(numerator, 'numerator');
  const den = D(denominator, fieldName);
  if (den.isZero()) return null;
  return num.div(den);
}

export function roundStr(value, dp = 2, mode = PreciseDecimal.ROUND_HALF_UP) {
  if (value === null || value === undefined) return null;
  return D(value).toDecimalPlaces(dp, mode).toFixed(dp);
}

export function roundNum(value, dp = 4, mode = PreciseDecimal.ROUND_HALF_EVEN) {
  if (value === null || value === undefined) return null;
  return Number(D(value).toDecimalPlaces(dp, mode).toString());
}

export function sumD(values, fieldName = 'series') {
  let acc = ZERO;
  for (let i = 0; i < values.length; i += 1) {
    acc = acc.plus(D(values[i], `${fieldName}[${i}]`));
  }
  return acc;
}

export function medianD(values, fieldName = 'series') {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = values.map((v, i) => D(v, `${fieldName}[${i}]`)).sort((a, b) => a.cmp(b));
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return sorted[mid - 1].plus(sorted[mid]).div(2);
}

export function pctChangeD(current, baseline) {
  const cur = D(current, 'current');
  const base = D(baseline, 'baseline');
  if (base.isZero()) return null;
  return cur.minus(base).div(base).times(100);
}

export function clampD(value, minVal, maxVal) {
  const d = D(value);
  const lo = D(minVal);
  const hi = D(maxVal);
  if (d.lt(lo)) return lo;
  if (d.gt(hi)) return hi;
  return d;
}

/**
 * Computes exact NPV using PreciseDecimal: sum_{t=0..n} CF_t / (1 + r)^t
 */
export function calculateNpvD(cashFlows, discountRateDecimal) {
  const r = D(discountRateDecimal, 'discountRate');
  if (r.lte(-1)) throw new DomainError('discountRate must be > -1', 400);
  const base = ONE.plus(r);
  let npv = ZERO;
  for (let t = 0; t < cashFlows.length; t += 1) {
    const cf = D(cashFlows[t], `cashFlows[${t}]`);
    if (t === 0) {
      npv = npv.plus(cf);
    } else {
      npv = npv.plus(cf.div(base.pow(t)));
    }
  }
  return npv;
}

/**
 * Bracketed bisection IRR with exact PreciseDecimal arithmetic.
 * Returns { status, irrDecimal, irrPercent } without guessing if cash flows never change sign.
 */
export function calculateIrrD(cashFlows, { minRate = -0.95, maxRate = 10, iterations = 120, tolerance = '1e-12' } = {}) {
  if (!Array.isArray(cashFlows) || cashFlows.length < 2) {
    return Object.freeze({ status: 'INSUFFICIENT_CASH_FLOWS', irr: null, irrPercent: null });
  }
  const flows = cashFlows.map((v, idx) => D(v, `cashFlows[${idx}]`));
  const hasPos = flows.some((v) => v.gt(0));
  const hasNeg = flows.some((v) => v.lt(0));
  if (!hasPos || !hasNeg) {
    return Object.freeze({ status: 'NO_SIGN_CHANGE', irr: null, irrPercent: null });
  }

  let lo = D(minRate);
  let hi = D(maxRate);
  let npvLo = calculateNpvD(flows, lo);
  let npvHi = calculateNpvD(flows, hi);

  if (npvLo.isZero()) {
    return Object.freeze({ status: 'CONVERGED', irr: roundNum(lo, 8), irrPercent: roundStr(lo.times(100), 4) });
  }
  if (npvHi.isZero()) {
    return Object.freeze({ status: 'CONVERGED', irr: roundNum(hi, 8), irrPercent: roundStr(hi.times(100), 4) });
  }
  if (npvLo.gt(0) === npvHi.gt(0)) {
    return Object.freeze({ status: 'NOT_BRACKETED', irr: null, irrPercent: null });
  }

  const tol = new PreciseDecimal(tolerance);
  for (let i = 0; i < iterations; i += 1) {
    const mid = lo.plus(hi).div(2);
    const npvMid = calculateNpvD(flows, mid);
    if (npvMid.abs().lte(tol) || hi.minus(lo).abs().lte(tol)) {
      return Object.freeze({
        status: 'CONVERGED',
        irr: roundNum(mid, 8),
        irrPercent: roundStr(mid.times(100), 4),
      });
    }
    if ((npvLo.gt(0) && npvMid.gt(0)) || (npvLo.lt(0) && npvMid.lt(0))) {
      lo = mid;
      npvLo = npvMid;
    } else {
      hi = mid;
      npvHi = npvMid;
    }
  }
  const mid = lo.plus(hi).div(2);
  return Object.freeze({
    status: 'CONVERGED',
    irr: roundNum(mid, 8),
    irrPercent: roundStr(mid.times(100), 4),
  });
}

export function validateLatLng(lat, lng, label = 'coordinate') {
  const latD = D(lat, `${label}.lat`);
  const lngD = D(lng, `${label}.lng`);
  if (latD.lt(-90) || latD.gt(90)) throw new DomainError(`${label}.lat must be within [-90, 90]`, 400);
  if (lngD.lt(-180) || lngD.gt(180)) throw new DomainError(`${label}.lng must be within [-180, 180]`, 400);
  return { lat: latD, lng: lngD };
}

/**
 * Exact great-circle distance in meters using 34-digit PreciseDecimal trig.
 */
export function haversineDistanceMetersD(lat1, lng1, lat2, lng2) {
  const p1 = validateLatLng(lat1, lng1, 'origin');
  const p2 = validateLatLng(lat2, lng2, 'destination');
  const dLat = p2.lat.minus(p1.lat).times(DEG_TO_RAD);
  const dLng = p2.lng.minus(p1.lng).times(DEG_TO_RAD);
  const rLat1 = p1.lat.times(DEG_TO_RAD);
  const rLat2 = p2.lat.times(DEG_TO_RAD);

  const sinHalfLat = PreciseDecimal.sin(dLat.div(2));
  const sinHalfLng = PreciseDecimal.sin(dLng.div(2));
  const a = sinHalfLat.pow(2).plus(
    PreciseDecimal.cos(rLat1).times(PreciseDecimal.cos(rLat2)).times(sinHalfLng.pow(2)),
  );
  const clampedA = a.gt(ONE) ? ONE : a.lt(ZERO) ? ZERO : a;
  const c = new PreciseDecimal(2).times(PreciseDecimal.atan2(PreciseDecimal.sqrt(clampedA), PreciseDecimal.sqrt(ONE.minus(clampedA))));
  return EARTH_RADIUS_METERS.times(c);
}
