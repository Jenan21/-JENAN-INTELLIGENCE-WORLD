/**
 * Engine 11/13 (Business Analysis Pool): Employee Performance Engine.
 * Evaluates anonymized workforce KPIs via decimal.js. Strictly forbids worker PII.
 */
import { DomainError } from '../../core.mjs';
import {
  D,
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

export const ENGINE_KEY = 'employee-performance';
export const ENGINE_VERSION = '2.0.0-secret-world';

export function runEmployeePerformance(operation = 'analyze', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'employee-performance' });
  const op = typeof operation === 'string' ? operation.trim() : 'analyze';

  if (op === 'analyze' || op === 'evaluateTeam') {
    if (!Array.isArray(payload.records) || payload.records.length === 0) {
      throw new DomainError('records non-empty array of anonymized staffRef metrics is required', 400);
    }

    const minAttainmentThreshold = nonNegativeD(payload.minAttainmentPct ?? 85, 'minAttainmentPct');
    const excellenceThreshold = nonNegativeD(payload.excellenceAttainmentPct ?? 100, 'excellenceAttainmentPct');

    const evaluated = payload.records.map((rec, idx) => {
      if (!rec || typeof rec !== 'object') throw new DomainError(`records[${idx}] must be an object`, 400);
      const staffRef = typeof rec.staffRef === 'string' && rec.staffRef.trim()
        ? rec.staffRef.trim()
        : `EMP-ANON-${idx + 1}`;
      const departmentCode = typeof rec.departmentCode === 'string' && rec.departmentCode.trim()
        ? rec.departmentCode.trim()
        : 'GENERAL';

      const targetOutput = nonNegativeD(rec.targetOutput, `records[${idx}].targetOutput`);
      const actualOutput = nonNegativeD(rec.actualOutput, `records[${idx}].actualOutput`);
      const hoursWorked = maybeD(rec.hoursWorked, `records[${idx}].hoursWorked`);
      const qualityTotal = maybeD(rec.qualityTotalUnits, `records[${idx}].qualityTotalUnits`);
      const qualityPass = maybeD(rec.qualityPassUnits, `records[${idx}].qualityPassUnits`);

      const attainment = divOrNull(actualOutput, targetOutput);
      const attainmentPct = attainment ? attainment.times(100) : null;
      const productivityPerHour = hoursWorked && hoursWorked.gt(0) ? actualOutput.div(hoursWorked) : null;

      let qualityRatePct = null;
      if (qualityTotal && qualityTotal.gt(0) && qualityPass !== null) {
        if (qualityPass.gt(qualityTotal)) throw new DomainError(`records[${idx}] qualityPassUnits > qualityTotalUnits`, 400);
        qualityRatePct = qualityPass.div(qualityTotal).times(100);
      }

      let performanceBand = 'INCOMPLETE_DATA';
      if (attainmentPct !== null) {
        if (attainmentPct.gte(excellenceThreshold)) performanceBand = 'EXCEEDS_TARGET';
        else if (attainmentPct.gte(minAttainmentThreshold)) performanceBand = 'ON_TARGET';
        else performanceBand = 'BELOW_TARGET';
      }

      return Object.freeze({
        staffRef,
        departmentCode,
        targetOutput: roundNum(targetOutput, 2),
        actualOutput: roundNum(actualOutput, 2),
        goalAttainmentPct: attainmentPct ? roundStr(attainmentPct, 2) : null,
        outputPerHour: productivityPerHour ? roundNum(productivityPerHour, 4) : null,
        qualityRatePct: qualityRatePct ? roundStr(qualityRatePct, 2) : null,
        performanceBand,
      });
    });

    const validAttainments = evaluated.map((e) => e.goalAttainmentPct).filter(Boolean).map((v) => D(v));
    const avgAttainmentPct = validAttainments.length
      ? roundStr(sumD(validAttainments).div(validAttainments.length), 2)
      : null;

    const counts = {
      EXCEEDS_TARGET: evaluated.filter((e) => e.performanceBand === 'EXCEEDS_TARGET').length,
      ON_TARGET: evaluated.filter((e) => e.performanceBand === 'ON_TARGET').length,
      BELOW_TARGET: evaluated.filter((e) => e.performanceBand === 'BELOW_TARGET').length,
      INCOMPLETE_DATA: evaluated.filter((e) => e.performanceBand === 'INCOMPLETE_DATA').length,
    };

    return Object.freeze({
      operation: op,
      summary: Object.freeze({
        evaluatedCount: evaluated.length,
        meanGoalAttainmentPct: avgAttainmentPct,
        bandCounts: counts,
      }),
      records: evaluated,
      messages: Object.freeze({
        ar: `تم تقييم ${evaluated.length} سجلات كفاءة مجهّلة الهوية بدقة عشرية (متوسط الإنجاز: ${avgAttainmentPct ?? 'N/A'}%).`,
        en: `Evaluated ${evaluated.length} anonymized staff KPI records deterministically (mean attainment: ${avgAttainmentPct ?? 'N/A'}%).`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported employee-performance operation: ${op}`, 400);
}
