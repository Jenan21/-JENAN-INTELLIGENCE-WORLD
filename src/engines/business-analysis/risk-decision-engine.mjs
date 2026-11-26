/**
 * Engine 6/7 (Business Analysis Pool): Risk & Decision Engine.
 * Deterministic rule DAG & condition-truth-table decision engine + risk severity matrix.
 * Never fabricates probabilities or weighted scores when evidence is missing.
 */
import { DomainError } from '../../core.mjs';
import { D } from './decimal-math.mjs';
import {
  assertSovereignSanitizedPayload,
  buildDeterministicProvenance,
} from '../../security/data-sovereignty-guard.mjs';

export const ENGINE_KEY = 'risk-decision';
export const ENGINE_VERSION = '2.0.0-secret-world';

const SEVERITY_MATRIX = Object.freeze({
  1: ['LOW', 'LOW', 'LOW', 'MEDIUM', 'MEDIUM'],
  2: ['LOW', 'LOW', 'MEDIUM', 'MEDIUM', 'HIGH'],
  3: ['LOW', 'MEDIUM', 'MEDIUM', 'HIGH', 'HIGH'],
  4: ['MEDIUM', 'MEDIUM', 'HIGH', 'HIGH', 'CRITICAL'],
  5: ['MEDIUM', 'HIGH', 'HIGH', 'CRITICAL', 'CRITICAL'],
});

function lookupPath(obj, path) {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = String(path).split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function evaluateCondition(cond, metrics, priorStates) {
  if (!cond || typeof cond !== 'object') {
    throw new DomainError('Rule condition must be an object', 400);
  }
  const op = String(cond.op || '').toUpperCase();
  if (op === 'ALL') {
    const subs = (cond.conditions || []).map((c) => evaluateCondition(c, metrics, priorStates));
    if (subs.some((s) => s === 'INDETERMINATE')) return 'INDETERMINATE';
    return subs.every((s) => s === 'TRUE') ? 'TRUE' : 'FALSE';
  }
  if (op === 'ANY') {
    const subs = (cond.conditions || []).map((c) => evaluateCondition(c, metrics, priorStates));
    if (subs.some((s) => s === 'TRUE')) return 'TRUE';
    if (subs.some((s) => s === 'INDETERMINATE')) return 'INDETERMINATE';
    return 'FALSE';
  }
  if (op === 'STATE') {
    const targetState = priorStates.get(cond.ruleId);
    if (targetState === undefined) return 'INDETERMINATE';
    return targetState === cond.expected ? 'TRUE' : 'FALSE';
  }
  const actual = lookupPath(metrics, cond.field);
  if (op === 'PRESENT') {
    return actual !== undefined && actual !== null && actual !== '' ? 'TRUE' : 'FALSE';
  }
  if (actual === undefined || actual === null) return 'INDETERMINATE';
  if (op === 'EQ') return String(actual) === String(cond.value) ? 'TRUE' : 'FALSE';
  if (op === 'NE') return String(actual) !== String(cond.value) ? 'TRUE' : 'FALSE';
  if (op === 'IN') {
    const allowed = Array.isArray(cond.value) ? cond.value.map(String) : [];
    return allowed.includes(String(actual)) ? 'TRUE' : 'FALSE';
  }
  if (['GT', 'GTE', 'LT', 'LTE'].includes(op)) {
    const a = D(actual, cond.field);
    const b = D(cond.value, 'condition.value');
    if (op === 'GT') return a.gt(b) ? 'TRUE' : 'FALSE';
    if (op === 'GTE') return a.gte(b) ? 'TRUE' : 'FALSE';
    if (op === 'LT') return a.lt(b) ? 'TRUE' : 'FALSE';
    if (op === 'LTE') return a.lte(b) ? 'TRUE' : 'FALSE';
  }
  throw new DomainError(`Unsupported risk rule operator: ${op}`, 400);
}

function evaluateRiskRegister(risks = []) {
  if (!Array.isArray(risks)) throw new DomainError('risks must be an array', 400);
  const distribution = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
  const evaluated = risks.map((r, idx) => {
    const riskId = typeof r?.riskId === 'string' && r.riskId.trim() ? r.riskId.trim() : `RSK-${idx + 1}`;
    const likelihood = Number(r?.likelihood);
    const impact = Number(r?.impact);
    if (!Number.isInteger(likelihood) || likelihood < 1 || likelihood > 5) {
      throw new DomainError(`risks[${idx}].likelihood must be integer 1..5`, 400);
    }
    if (!Number.isInteger(impact) || impact < 1 || impact > 5) {
      throw new DomainError(`risks[${idx}].impact must be integer 1..5`, 400);
    }
    const severity = SEVERITY_MATRIX[likelihood][impact - 1];
    distribution[severity] += 1;
    return Object.freeze({
      riskId,
      category: String(r?.category || 'OPERATIONAL'),
      likelihood,
      impact,
      severity,
      mitigationDeclared: Boolean(r?.mitigationDeclared),
    });
  });
  return Object.freeze({ totalRisks: evaluated.length, distribution, items: evaluated });
}

export function runRiskDecision(operation = 'evaluate', payload = {}) {
  assertSovereignSanitizedPayload(payload, { context: 'risk-decision' });
  const op = typeof operation === 'string' ? operation.trim() : 'evaluate';

  if (op === 'severityMatrix') {
    const matrix = evaluateRiskRegister(payload.risks || []);
    return Object.freeze({
      operation: op,
      riskMatrix: matrix,
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  if (op === 'evaluate' || op === 'validateRules') {
    const metrics = payload.metrics && typeof payload.metrics === 'object' ? payload.metrics : {};
    const rules = Array.isArray(payload.rules) ? payload.rules : [];
    const riskMatrix = evaluateRiskRegister(payload.risks || []);

    const ruleStates = new Map();
    const blockers = [];
    const indeterminateRules = [];
    const conditions = [];
    const ruleResults = [];

    for (const rule of rules) {
      if (!rule || typeof rule !== 'object' || !rule.id) {
        throw new DomainError('Each rule must have a valid id', 400);
      }
      const outcome = evaluateCondition(rule.condition, metrics, ruleStates);
      ruleStates.set(rule.id, outcome);

      const effect = String(rule.effect || 'REQUIRE_CONDITION').toUpperCase();
      if (outcome === 'INDETERMINATE') {
        indeterminateRules.push(rule.id);
      } else if (outcome === 'FALSE' && effect === 'BLOCK') {
        blockers.push(rule.id);
      } else if (outcome === 'TRUE' && effect === 'TRIGGER_BLOCK') {
        blockers.push(rule.id);
      } else if (outcome === 'TRUE' && effect === 'DECLARE_CONDITION') {
        conditions.push(String(rule.conditionText || rule.id));
      } else if (outcome === 'FALSE' && effect === 'REQUIRE_CONDITION') {
        conditions.push(String(rule.conditionText || `Satisfy ${rule.id}`));
      }

      ruleResults.push(Object.freeze({ id: rule.id, outcome, effect }));
    }

    const unmitigatedCritical = riskMatrix.items.filter(
      (r) => r.severity === 'CRITICAL' && !r.mitigationDeclared,
    );

    let decision = 'PROCEED_UNDER_DECLARED_CONDITIONS';
    if (rules.length === 0 && riskMatrix.totalRisks === 0) {
      decision = 'NOT_SUPPORTED';
    } else if (blockers.length > 0 || unmitigatedCritical.length > 0) {
      decision = 'DO_NOT_PROCEED_UNDER_CURRENT_PLAN';
    } else if (indeterminateRules.length > 0) {
      decision = 'DEFER_PENDING_EVIDENCE';
    } else if (riskMatrix.distribution.HIGH > 0 && conditions.length > 0) {
      decision = 'REVISE_PLAN';
    } else if (conditions.length === 0) {
      decision = 'PROCEED';
    }

    return Object.freeze({
      operation: op,
      decision,
      blockers,
      unmitigatedCriticalRiskIds: unmitigatedCritical.map((r) => r.riskId),
      indeterminateRules,
      declaredConditions: conditions,
      ruleResults,
      riskMatrix,
      messages: Object.freeze({
        ar: `قرار حتمي غير احتمالي: ${decision} (عوائق: ${blockers.length}، أدلة ناقصة: ${indeterminateRules.length}، مخاطر حرجة غير مخففة: ${unmitigatedCritical.length}).`,
        en: `Deterministic non-probabilistic decision: ${decision} (blockers: ${blockers.length}, missing evidence: ${indeterminateRules.length}, unmitigated critical risks: ${unmitigatedCritical.length}).`,
      }),
      provenance: buildDeterministicProvenance({ engineKey: ENGINE_KEY, engineVersion: ENGINE_VERSION, operation: op, inputs: payload }),
    });
  }

  throw new DomainError(`Unsupported risk-decision operation: ${op}`, 400);
}
