/**
 * Engine 10/13 (Business Analysis Pool): Selling At Loss Engine.
 * Audits anonymized SKU/service pricing vs unit cost, VAT, fees & fulfillment costs via decimal.js.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ONE,
  ZERO,
  nonNegativeD,
  roundNum,
  roundStr,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'selling-at-loss';
export const ENGINE_VERSION = '2.0.0-secret-world';

export function runSellingAtLoss(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'selling-at-loss' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'analyze' || op === 'auditSkuPricing') {
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw new DomainError('items non-empty array is required', 400);
    }
    const targetMinMarginPct = nonNegativeD(payload.targetMinMarginPct ?? 10, 'targetMinMarginPct');
    const defaultVatPct = nonNegativeD(payload.defaultVatPct ?? 0, 'defaultVatPct');

    let totalRevenueExVat = ZERO;
    let totalNetProfit = ZERO;
    let totalAbsoluteLoss = ZERO;
    let lossMakingCount = 0;
    let compressedCount = 0;

    const evaluated = payload.items.map((item, idx) => {
      if (!item || typeof item !== 'object') throw new DomainError(`items[${idx}] must be an object`, 400);
      const itemRef = typeof item.itemRef === 'string' && item.itemRef.trim() ? item.itemRef.trim() : `SKU-${idx + 1}`;
      const unitsSold = nonNegativeD(item.unitsSold ?? 1, `items[${idx}].unitsSold`);
      const grossSellingPrice = nonNegativeD(item.sellingPrice, `items[${idx}].sellingPrice`);
      const discountPerUnit = nonNegativeD(item.discountPerUnit ?? 0, `items[${idx}].discountPerUnit`);
      const vatPct = item.vatRatePct !== undefined ? nonNegativeD(item.vatRatePct, `items[${idx}].vatRatePct`) : defaultVatPct;
      const vatInclusive = Boolean(item.vatInclusive);

      const priceAfterDiscount = grossSellingPrice.minus(discountPerUnit);
      if (priceAfterDiscount.lt(0)) throw new DomainError(`items[${idx}] discount exceeds sellingPrice`, 400);

      const netSellingExVat = vatInclusive && vatPct.gt(0)
        ? priceAfterDiscount.div(ONE.plus(vatPct.div(100)))
        : priceAfterDiscount;

      const platformFeePct = nonNegativeD(item.platformFeePct ?? 0, `items[${idx}].platformFeePct`);
      const paymentFeePct = nonNegativeD(item.paymentFeePct ?? 0, `items[${idx}].paymentFeePct`);
      const feeFrac = platformFeePct.plus(paymentFeePct).div(100);
      if (feeFrac.gte(1)) throw new DomainError(`items[${idx}] combined feePct must be < 100%`, 400);

      const feePerUnit = netSellingExVat.times(feeFrac);
      const unitCogs = nonNegativeD(item.unitCost, `items[${idx}].unitCost`);
      const fulfillmentPerUnit = nonNegativeD(item.variableFulfillmentCost ?? 0, `items[${idx}].variableFulfillmentCost`);
      const totalUnitDirectCost = unitCogs.plus(fulfillmentPerUnit).plus(feePerUnit);

      const unitMargin = netSellingExVat.minus(totalUnitDirectCost);
      const unitMarginPct = netSellingExVat.gt(0) ? unitMargin.div(netSellingExVat).times(100) : null;
      const lineRevenueExVat = netSellingExVat.times(unitsSold);
      const lineProfit = unitMargin.times(unitsSold);

      const trueFixedDirect = unitCogs.plus(fulfillmentPerUnit);
      const breakEvenExVatPrice = ONE.minus(feeFrac).gt(0)
        ? trueFixedDirect.div(ONE.minus(feeFrac))
        : null;

      let status = 'HEALTHY';
      if (unitMargin.lt(0)) {
        status = 'SELLING_AT_LOSS';
        lossMakingCount += 1;
        totalAbsoluteLoss = totalAbsoluteLoss.plus(lineProfit.abs());
      } else if (unitMarginPct === null || unitMarginPct.lt(targetMinMarginPct)) {
        status = 'BELOW_TARGET_MARGIN';
        compressedCount += 1;
      }

      totalRevenueExVat = totalRevenueExVat.plus(lineRevenueExVat);
      totalNetProfit = totalNetProfit.plus(lineProfit);

      return Object.freeze({
        itemRef,
        unitsSold: roundNum(unitsSold, 2),
        netSellingExVat: roundStr(netSellingExVat, 2),
        totalUnitCostInclFees: roundStr(totalUnitDirectCost, 2),
        unitContribution: roundStr(unitMargin, 2),
        unitMarginPct: unitMarginPct ? roundStr(unitMarginPct, 2) : null,
        lineNetContribution: roundStr(lineProfit, 2),
        minimumBreakEvenPriceExVat: breakEvenExVatPrice ? roundStr(breakEvenExVatPrice, 2) : null,
        status,
      });
    });

    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        itemsAudited: evaluated.length,
        sellingAtLossCount: lossMakingCount,
        belowTargetMarginCount: compressedCount,
        totalNetRevenueExVat: roundStr(totalRevenueExVat, 2),
        totalDirectContribution: roundStr(totalNetProfit, 2),
        totalRealizedLossOnLossSkus: roundStr(totalAbsoluteLoss, 2),
        targetMinMarginPct: roundStr(targetMinMarginPct, 2),
      }),
      items: evaluated,
      messages: Object.freeze({
        ar: `تم فحص ${evaluated.length} أصناف: ${lossMakingCount} أصناف تُباع بالخسارة المباشرة بإجمالي نزيف ${roundStr(totalAbsoluteLoss, 2)}.`,
        en: `Audited ${evaluated.length} items: ${lossMakingCount} SKUs selling at direct loss totaling ${roundStr(totalAbsoluteLoss, 2)}.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported selling-at-loss operation: ${op}`, 400);
}
