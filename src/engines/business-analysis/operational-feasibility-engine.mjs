/**
 * Engine 4/7 (Business Analysis Pool): Operational Feasibility Engine.
 * Exact capacity utilization, serial bottleneck detection, FTE staffing gaps,
 * inventory reorder thresholds, yield quality rates & operational prerequisite gates.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
  ZERO,
  divOrNull,
  nonNegativeD,
  positiveD,
  roundNum,
  roundStr,
} from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'operational-feasibility';
export const ENGINE_VERSION = '2.0.0-secret-world';

export function runOperationalFeasibility(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'operational-feasibility' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'analyze' || op === 'capacityPlan' || op === 'staffingPlan' || op === 'inventorySafety') {
    let capacityAnalysis = { status: 'UNAVAILABLE', reason: 'stages array not supplied' };
    if (Array.isArray(payload.stages) && payload.stages.length > 0) {
      const targetDemandUnits = nonNegativeD(payload.targetDemandUnits ?? 0, 'targetDemandUnits');
      const evaluatedStages = payload.stages.map((st, idx) => {
        if (!st || typeof st !== 'object') throw new DomainError(`stages[${idx}] must be an object`, 400);
        const stageKey = typeof st.stageKey === 'string' && st.stageKey.trim() ? st.stageKey.trim() : `STAGE-${idx + 1}`;
        const scheduledHours = nonNegativeD(st.scheduledHours, `stages[${idx}].scheduledHours`);
        const setupHours = nonNegativeD(st.setupHours ?? 0, `stages[${idx}].setupHours`);
        const unavailableHours = nonNegativeD(st.unavailableHours ?? 0, `stages[${idx}].unavailableHours`);
        const netHours = scheduledHours.minus(setupHours).minus(unavailableHours);
        if (netHours.lt(0)) throw new DomainError(`stages[${idx}] setup+unavailable exceeds scheduledHours`, 400);

        const unitsPerHour = positiveD(st.unitsPerHour, `stages[${idx}].unitsPerHour`);
        const stageCapacity = netHours.times(unitsPerHour);
        const loadRatio = stageCapacity.gt(0)
          ? targetDemandUnits.div(stageCapacity).times(100)
          : (targetDemandUnits.gt(0) ? D(999999) : ZERO);
        const capacityDelta = stageCapacity.minus(targetDemandUnits);

        return Object.freeze({
          stageKey,
          scheduledHours: roundNum(scheduledHours, 2),
          netAvailableHours: roundNum(netHours, 2),
          effectiveCapacityUnits: roundNum(stageCapacity, 2),
          targetDemandUnits: roundNum(targetDemandUnits, 2),
          loadRatioPct: roundStr(loadRatio, 2),
          capacityGapUnits: capacityDelta.lt(0) ? roundNum(capacityDelta.abs(), 2) : 0,
          spareCapacityUnits: capacityDelta.gt(0) ? roundNum(capacityDelta, 2) : 0,
          overloaded: targetDemandUnits.gt(stageCapacity),
        });
      });

      const minCap = evaluatedStages.reduce(
        (min, s) => (D(s.effectiveCapacityUnits).lt(D(min.effectiveCapacityUnits)) ? s : min),
        evaluatedStages[0],
      );
      const anyOverloaded = evaluatedStages.some((s) => s.overloaded);
      capacityAnalysis = Object.freeze({
        status: 'COMPUTED',
        stageCount: evaluatedStages.length,
        lineEffectiveCapacityUnits: minCap.effectiveCapacityUnits,
        bottleneckStageKey: minCap.stageKey,
        bottleneckLoadRatioPct: minCap.loadRatioPct,
        bottleneckConstrained: anyOverloaded,
        stages: evaluatedStages,
      });
    }

    let staffingAnalysis = { status: 'UNAVAILABLE', reason: 'workforce object not supplied' };
    if (payload.workforce && typeof payload.workforce === 'object') {
      const wf = payload.workforce;
      const requiredLaborHours = nonNegativeD(wf.requiredLaborHours, 'workforce.requiredLaborHours');
      const netHoursPerFte = positiveD(wf.netHoursPerFte, 'workforce.netHoursPerFte');
      const availableFtes = nonNegativeD(wf.availableFtes ?? 0, 'workforce.availableFtes');

      const requiredFtes = requiredLaborHours.div(netHoursPerFte);
      const staffingGap = requiredFtes.minus(availableFtes);
      const utilizationPct = availableFtes.gt(0)
        ? requiredFtes.div(availableFtes).times(100)
        : null;

      staffingAnalysis = Object.freeze({
        status: 'COMPUTED',
        requiredLaborHours: roundNum(requiredLaborHours, 2),
        netHoursPerFte: roundNum(netHoursPerFte, 2),
        requiredFtes: roundNum(requiredFtes, 2),
        availableFtes: roundNum(availableFtes, 2),
        staffingShortfallFtes: staffingGap.gt(0) ? roundNum(staffingGap, 2) : 0,
        surplusFtes: staffingGap.lt(0) ? roundNum(staffingGap.abs(), 2) : 0,
        utilizationPct: utilizationPct ? roundStr(utilizationPct, 2) : null,
      });
    }

    let inventoryAnalysis = { status: 'UNAVAILABLE', reason: 'inventory object not supplied' };
    if (payload.inventory && typeof payload.inventory === 'object') {
      const inv = payload.inventory;
      const dailyUsage = nonNegativeD(inv.dailyUsageUnits, 'inventory.dailyUsageUnits');
      const leadTimeDays = nonNegativeD(inv.leadTimeDays, 'inventory.leadTimeDays');
      const safetyStock = nonNegativeD(inv.safetyStockUnits ?? 0, 'inventory.safetyStockUnits');
      const onHand = nonNegativeD(inv.onHandUnits, 'inventory.onHandUnits');
      const requiredStock = inv.requiredUnits !== undefined ? nonNegativeD(inv.requiredUnits, 'inventory.requiredUnits') : onHand;

      const reorderPoint = dailyUsage.times(leadTimeDays).plus(safetyStock);
      const daysOfCover = divOrNull(onHand, dailyUsage, 'dailyUsageUnits');
      const shortageUnits = requiredStock.gt(onHand) ? requiredStock.minus(onHand) : ZERO;

      inventoryAnalysis = Object.freeze({
        status: 'COMPUTED',
        reorderPointUnits: roundNum(reorderPoint, 2),
        onHandUnits: roundNum(onHand, 2),
        belowReorderPoint: onHand.lte(reorderPoint),
        daysOfCover: daysOfCover ? roundNum(daysOfCover, 2) : null,
        immediateShortageUnits: roundNum(shortageUnits, 2),
      });
    }

    let qualityAnalysis = { status: 'UNAVAILABLE', reason: 'quality sample counts not supplied' };
    if (payload.quality && typeof payload.quality === 'object') {
      const q = payload.quality;
      const inspected = positiveD(q.inspectedUnits, 'quality.inspectedUnits');
      const defective = nonNegativeD(q.defectiveUnits ?? 0, 'quality.defectiveUnits');
      if (defective.gt(inspected)) throw new DomainError('defectiveUnits cannot exceed inspectedUnits', 400);
      const good = inspected.minus(defective);
      const yieldPct = good.div(inspected).times(100);
      const rejectionPct = defective.div(inspected).times(100);
      qualityAnalysis = Object.freeze({
        status: 'COMPUTED',
        inspectedUnits: roundNum(inspected, 0),
        defectiveUnits: roundNum(defective, 0),
        yieldRatePct: roundStr(yieldPct, 2),
        rejectionRatePct: roundStr(rejectionPct, 2),
      });
    }

    const prerequisites = Array.isArray(payload.prerequisites)
      ? payload.prerequisites.map((pr, i) => ({
        key: String(pr?.key || `REQ-${i + 1}`),
        met: Boolean(pr?.met),
      }))
      : [];
    const unmetPrerequisites = prerequisites.filter((p) => !p.met).map((p) => p.key);

    const operationallyFeasible =
      (capacityAnalysis.status !== 'COMPUTED' || !capacityAnalysis.bottleneckConstrained) &&
      (staffingAnalysis.status !== 'COMPUTED' || staffingAnalysis.staffingShortfallFtes === 0) &&
      unmetPrerequisites.length === 0;

    return Object.freeze({
      operation: op,
      operationallyFeasible,
      capacityAnalysis,
      staffingAnalysis,
      inventoryAnalysis,
      qualityAnalysis,
      prerequisites: Object.freeze({
        total: prerequisites.length,
        unmetCount: unmetPrerequisites.length,
        unmetKeys: unmetPrerequisites,
      }),
      messages: Object.freeze({
        ar: operationallyFeasible
          ? 'الجدوى التشغيلية متحققة ضمن السعات والموارد والمتطلبات المصرّح بها.'
          : 'توجد اختناقات تشغيلية أو عجز في الطاقة/الكوادر أو متطلبات مسبقة غير مستوفاة.',
        en: operationallyFeasible
          ? 'Operational feasibility confirmed across supplied stages, workforce, and prerequisites.'
          : 'Operational constraints detected in bottleneck capacity, staffing gap, or unmet prerequisites.',
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported operational-feasibility operation: ${op}`, 400);
}
