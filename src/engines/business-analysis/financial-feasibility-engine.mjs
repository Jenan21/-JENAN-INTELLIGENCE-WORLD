/**
 * Engine 2/7 (Business Analysis Pool): Financial Feasibility Engine.
 * Exact decimal.js computation for CAPEX, OPEX, Revenue, Break-Even, Payback, ROI,
 * Discounted NPV, Bracketed IRR, Cash Reserve Shortfall & One-at-a-Time Sensitivity.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ONE,
  ZERO,
  calculateIrrD,
  calculateNpvD,
  divOrNull,
  maybeD,
  nonNegativeD,
  roundNum,
  roundStr,
  sumD,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'financial-feasibility';
export const ENGINE_VERSION = '2.0.0-secret-world';

function sumCostEntries(list, field) {
  if (!list) return ZERO;
  if (!Array.isArray(list)) throw new DomainError(`${field} must be an array`, 400);
  let total = ZERO;
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (typeof entry === 'number' || typeof entry === 'string') {
      total = total.plus(nonNegativeD(entry, `${field}[${i}]`));
    } else if (entry && typeof entry === 'object') {
      const qty = entry.quantity !== undefined ? nonNegativeD(entry.quantity, `${field}[${i}].quantity`) : ONE;
      const amt = nonNegativeD(entry.amount ?? entry.unitCost ?? entry.value, `${field}[${i}].amount`);
      total = total.plus(qty.times(amt));
    } else {
      throw new DomainError(`Invalid ${field}[${i}] entry`, 400);
    }
  }
  return total;
}

function computePayback(initialOutflow, operatingFlows) {
  if (initialOutflow.lte(0)) {
    return Object.freeze({ status: 'NO_INITIAL_OUTFLOW', exactYears: '0.00', periodEndYears: 0 });
  }
  let cumulative = initialOutflow.negated();
  for (let i = 0; i < operatingFlows.length; i += 1) {
    const prevCum = cumulative;
    cumulative = cumulative.plus(operatingFlows[i]);
    if (cumulative.gte(0) && operatingFlows[i].gt(0)) {
      const fractional = prevCum.abs().div(operatingFlows[i]);
      const exactYears = D(i).plus(fractional);
      return Object.freeze({
        status: 'RECOVERED',
        exactYears: roundStr(exactYears, 2),
        periodEndYears: i + 1,
      });
    }
  }
  return Object.freeze({ status: 'UNRECOVERED_IN_HORIZON', exactYears: null, periodEndYears: null });
}

function computeBreakEven(fixedCosts, unitPrice, variableCostPerUnit, unitsPerPeriod = null) {
  const contributionMargin = unitPrice.minus(variableCostPerUnit);
  if (contributionMargin.lte(0)) {
    return Object.freeze({
      status: 'UNACHIEVABLE_NON_POSITIVE_MARGIN',
      contributionMarginPerUnit: roundStr(contributionMargin, 2),
      contributionMarginRatioPct: unitPrice.gt(0) ? roundStr(contributionMargin.div(unitPrice).times(100), 2) : null,
      breakEvenUnits: null,
      breakEvenRevenue: null,
    });
  }
  const marginRatio = contributionMargin.div(unitPrice);
  const breakEvenUnits = fixedCosts.div(contributionMargin);
  const breakEvenRevenue = fixedCosts.div(marginRatio);
  const marginOfSafetyPct =
    unitsPerPeriod !== null && unitsPerPeriod.gt(0)
      ? roundStr(unitsPerPeriod.minus(breakEvenUnits).div(unitsPerPeriod).times(100), 2)
      : null;

  return Object.freeze({
    status: 'COMPUTED',
    contributionMarginPerUnit: roundStr(contributionMargin, 2),
    contributionMarginRatioPct: roundStr(marginRatio.times(100), 2),
    breakEvenUnits: roundNum(breakEvenUnits, 2),
    breakEvenRevenue: roundStr(breakEvenRevenue, 2),
    marginOfSafetyPct,
  });
}

export function runFinancialFeasibility(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'financial-feasibility' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'breakEven') {
    const fixedCosts = nonNegativeD(payload.fixedCosts, 'fixedCosts');
    const unitPrice = nonNegativeD(payload.unitPrice, 'unitPrice');
    const variableCost = nonNegativeD(payload.variableCostPerUnit ?? 0, 'variableCostPerUnit');
    const expectedUnits = maybeD(payload.expectedUnits, 'expectedUnits');
    const be = computeBreakEven(fixedCosts, unitPrice, variableCost, expectedUnits);
    return Object.freeze({
      operation: op,
      breakEven: be,
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  if (op === 'analyze' || op === 'cashFlowProjection' || op === 'sensitivityAnalysis') {
    const horizonYears = payload.horizonYears !== undefined ? Number(payload.horizonYears) : undefined;
    const discountRate = payload.discountRate !== undefined ? nonNegativeD(payload.discountRate, 'discountRate') : D('0.10');

    let fullCashFlows;
    let totalCapex = ZERO;
    let annualFixedOpex = ZERO;
    let annualVariableOpex = ZERO;
    let annualRevenue = ZERO;

    if (Array.isArray(payload.cashFlows) && payload.cashFlows.length >= 2) {
      fullCashFlows = payload.cashFlows.map((v, idx) => D(v, `cashFlows[${idx}]`));
      totalCapex = fullCashFlows[0].lt(0) ? fullCashFlows[0].abs() : ZERO;
      annualRevenue = maybeD(payload.annualRevenue, 'annualRevenue') ?? ZERO;
      annualFixedOpex = maybeD(payload.annualFixedOpex, 'annualFixedOpex') ?? ZERO;
      annualVariableOpex = maybeD(payload.annualVariableOpex, 'annualVariableOpex') ?? ZERO;
    } else {
      const years = horizonYears || 5;
      if (!Number.isInteger(years) || years < 1 || years > 30) {
        throw new DomainError('horizonYears must be an integer between 1 and 30', 400);
      }
      totalCapex = payload.capex !== undefined
        ? nonNegativeD(payload.capex, 'capex')
        : sumCostEntries(payload.capexItems, 'capexItems');
      annualFixedOpex = payload.annualFixedOpex !== undefined
        ? nonNegativeD(payload.annualFixedOpex, 'annualFixedOpex')
        : sumCostEntries(payload.opexFixedItems, 'opexFixedItems');
      annualVariableOpex = payload.annualVariableOpex !== undefined
        ? nonNegativeD(payload.annualVariableOpex, 'annualVariableOpex')
        : sumCostEntries(payload.opexVariableItems, 'opexVariableItems');
      annualRevenue = payload.annualRevenue !== undefined
        ? nonNegativeD(payload.annualRevenue, 'annualRevenue')
        : sumCostEntries(payload.revenueItems, 'revenueItems');

      const growthRate = payload.annualRevenueGrowthRate !== undefined
        ? D(payload.annualRevenueGrowthRate, 'annualRevenueGrowthRate')
        : ZERO;

      fullCashFlows = [totalCapex.negated()];
      for (let t = 1; t <= years; t += 1) {
        const revT = annualRevenue.times(ONE.plus(growthRate).pow(t - 1));
        const varOpexT = annualVariableOpex.times(ONE.plus(growthRate).pow(t - 1));
        const netT = revT.minus(annualFixedOpex).minus(varOpexT);
        fullCashFlows.push(netT);
      }
    }

    const operatingFlows = fullCashFlows.slice(1);
    const totalOperatingNet = sumD(operatingFlows, 'operatingCashFlows');
    const netProfitOverHorizon = sumD(fullCashFlows, 'cashFlows');
    const npv = calculateNpvD(fullCashFlows, discountRate);
    const irrResult = calculateIrrD(fullCashFlows);
    const payback = computePayback(totalCapex, operatingFlows);
    const roiRatio = divOrNull(netProfitOverHorizon, totalCapex, 'totalCapex');
    const roiPct = roiRatio ? roiRatio.times(100) : null;

    let cum = ZERO;
    let lowestCumulative = ZERO;
    const periodLedger = fullCashFlows.map((cf, period) => {
      cum = cum.plus(cf);
      if (cum.lt(lowestCumulative)) lowestCumulative = cum;
      return Object.freeze({
        period,
        netCashFlow: roundStr(cf, 2),
        cumulativeCashFlow: roundStr(cum, 2),
      });
    });

    const totalAnnualOpex = annualFixedOpex.plus(annualVariableOpex);
    const operatingMarginPct = annualRevenue.gt(0)
      ? roundStr(annualRevenue.minus(totalAnnualOpex).div(annualRevenue).times(100), 2)
      : null;

    let breakEven = null;
    if (payload.unitEconomics && typeof payload.unitEconomics === 'object') {
      const ue = payload.unitEconomics;
      const fixedC = ue.fixedCosts !== undefined ? nonNegativeD(ue.fixedCosts, 'unitEconomics.fixedCosts') : annualFixedOpex;
      const price = nonNegativeD(ue.unitPrice, 'unitEconomics.unitPrice');
      const vCost = nonNegativeD(ue.variableCostPerUnit ?? 0, 'unitEconomics.variableCostPerUnit');
      const expectedU = maybeD(ue.expectedUnits, 'unitEconomics.expectedUnits');
      breakEven = computeBreakEven(fixedC, price, vCost, expectedU);
    }

    // Deterministic one-at-a-time sensitivity (-10% revenue, +10% opex, +15% capex)
    const sensitivityDeltas = [-0.2, -0.1, 0, 0.1, 0.2];
    const sensitivity = sensitivityDeltas.map((delta) => {
      const stressed = fullCashFlows.map((cf, idx) =>
        idx === 0 ? cf : cf.times(ONE.plus(D(delta))),
      );
      return Object.freeze({
        operatingFlowDeltaPct: `${delta >= 0 ? '+' : ''}${Math.round(delta * 100)}%`,
        npv: roundStr(calculateNpvD(stressed, discountRate), 2),
        irrStatus: calculateIrrD(stressed).status,
        irrPercent: calculateIrrD(stressed).irrPercent,
      });
    });

    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        totalCapex: roundStr(totalCapex, 2),
        baseAnnualRevenue: roundStr(annualRevenue, 2),
        baseAnnualFixedOpex: roundStr(annualFixedOpex, 2),
        baseAnnualVariableOpex: roundStr(annualVariableOpex, 2),
        operatingMarginPct,
        totalOperatingCashInflow: roundStr(totalOperatingNet, 2),
        cumulativeNetCashFlow: roundStr(netProfitOverHorizon, 2),
        peakCashReserveNeeded: roundStr(lowestCumulative.abs(), 2),
        discountRatePct: roundStr(discountRate.times(100), 2),
        npv: roundStr(npv, 2),
        roiPct: roiPct ? roundStr(roiPct, 2) : null,
        irr: irrResult,
        payback,
      }),
      breakEven,
      periodLedger,
      sensitivity,
      decisionSignal: npv.gt(0) && (roiPct === null || roiPct.gt(0))
        ? 'FINANCIALLY_VIABLE_AT_SUPPLIED_ASSUMPTIONS'
        : 'NEGATIVE_OR_MARGINAL_NPV_REVIEW_REQUIRED',
      messages: Object.freeze({
        ar: `تم حساب الجدوى المالية بدقة 34 خانة عشرية: NPV = ${roundStr(npv, 2)}، العائد ROI = ${roiPct ? roundStr(roiPct, 2) + '%' : 'غير محدد'}.`,
        en: `Financial feasibility computed at 34-digit decimal precision: NPV = ${roundStr(npv, 2)}, ROI = ${roiPct ? roundStr(roiPct, 2) + '%' : 'N/A'}.`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported financial-feasibility operation: ${op}`, 400);
}
