/**
 * Engine 9/13 (Business Analysis Pool): Profit Leaks Engine.
 * Detects and quantifies margin leakage across discounts, refunds, shrinkage,
 * idle capacity, excess overtime & platform commissions via decimal.js.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ZERO,
  nonNegativeD,
  roundStr,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'profit-leaks';
export const ENGINE_VERSION = '2.0.0-secret-world';

export function runProfitLeaks(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'profit-leaks' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'analyze' || op === 'auditExpenses' || op === 'detectHiddenWaste') {
    const entries = Array.isArray(payload.entries) ? payload.entries : [payload];
    if (entries.length === 0) throw new DomainError('entries array cannot be empty', 400);

    let totalRevenue = ZERO;
    const buckets = {
      excessDiscounts: ZERO,
      refundsAndReturns: ZERO,
      inventoryShrinkage: ZERO,
      idleCapacityCost: ZERO,
      excessOvertimeCost: ZERO,
      unplannedWasteOrFees: ZERO,
    };

    const branchBreakdown = entries.map((entry, idx) => {
      if (!entry || typeof entry !== 'object') throw new DomainError(`entries[${idx}] must be an object`, 400);
      const ref = typeof entry.branchRef === 'string' && entry.branchRef.trim()
        ? entry.branchRef.trim()
        : typeof entry.periodRef === 'string' && entry.periodRef.trim()
          ? entry.periodRef.trim()
          : `UNIT-${idx + 1}`;

      const rev = nonNegativeD(entry.grossRevenue ?? 0, `entries[${idx}].grossRevenue`);
      const disc = nonNegativeD(entry.excessDiscounts ?? 0, `entries[${idx}].excessDiscounts`);
      const refunds = nonNegativeD(entry.refundsAndReturns ?? 0, `entries[${idx}].refundsAndReturns`);
      const shrink = nonNegativeD(entry.inventoryShrinkage ?? 0, `entries[${idx}].inventoryShrinkage`);
      const idle = nonNegativeD(entry.idleCapacityCost ?? 0, `entries[${idx}].idleCapacityCost`);
      const overtime = nonNegativeD(entry.excessOvertimeCost ?? 0, `entries[${idx}].excessOvertimeCost`);
      const other = nonNegativeD(entry.unplannedWasteOrFees ?? 0, `entries[${idx}].unplannedWasteOrFees`);

      const unitTotalLeak = disc.plus(refunds).plus(shrink).plus(idle).plus(overtime).plus(other);
      totalRevenue = totalRevenue.plus(rev);
      buckets.excessDiscounts = buckets.excessDiscounts.plus(disc);
      buckets.refundsAndReturns = buckets.refundsAndReturns.plus(refunds);
      buckets.inventoryShrinkage = buckets.inventoryShrinkage.plus(shrink);
      buckets.idleCapacityCost = buckets.idleCapacityCost.plus(idle);
      buckets.excessOvertimeCost = buckets.excessOvertimeCost.plus(overtime);
      buckets.unplannedWasteOrFees = buckets.unplannedWasteOrFees.plus(other);

      const unitLeakPct = rev.gt(0) ? roundStr(unitTotalLeak.div(rev).times(100), 2) : null;
      return Object.freeze({
        unitRef: ref,
        grossRevenue: roundStr(rev, 2),
        totalLeakAmount: roundStr(unitTotalLeak, 2),
        leakRatioPct: unitLeakPct,
      });
    });

    const totalLeaks = Object.values(buckets).reduce((acc, v) => acc.plus(v), ZERO);
    const totalLeakPct = totalRevenue.gt(0) ? roundStr(totalLeaks.div(totalRevenue).times(100), 2) : null;

    const rankedBuckets = Object.entries(buckets)
      .map(([bucketKey, amount]) => ({
        bucketKey,
        amount: roundStr(amount, 2),
        shareOfLeaksPct: totalLeaks.gt(0) ? roundStr(amount.div(totalLeaks).times(100), 2) : '0.00',
        _raw: amount,
      }))
      .sort((a, b) => b._raw.cmp(a._raw))
      .map(({ bucketKey, amount, shareOfLeaksPct }) => Object.freeze({ bucketKey, amount, shareOfLeaksPct }));

    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        unitsAudited: branchBreakdown.length,
        totalGrossRevenue: roundStr(totalRevenue, 2),
        totalDetectedLeaks: roundStr(totalLeaks, 2),
        leakageRateOfRevenuePct: totalLeakPct,
        topLeakBucket: rankedBuckets[0]?.bucketKey || null,
      }),
      rankedBuckets,
      unitBreakdown: branchBreakdown,
      messages: Object.freeze({
        ar: `تم تدقيق ${branchBreakdown.length} وحدات ورصد تسربات أرباح إجمالية بقيمة ${roundStr(totalLeaks, 2)} (${totalLeakPct ?? 'N/A'}% من الإيرادات).`,
        en: `Audited ${branchBreakdown.length} units and detected ${roundStr(totalLeaks, 2)} in total profit leaks (${totalLeakPct ?? 'N/A'}% of revenue).`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported profit-leaks operation: ${op}`, 400);
}
