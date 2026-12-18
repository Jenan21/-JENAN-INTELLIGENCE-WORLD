/**
 * JENAN INTELLIGENCE WORLD — idempotent, zero-cost auto-provisioning.
 *
 * A host with an ephemeral disk can come back empty after any restart. Instead of leaving the Intelligence Center
 * "READY_TO_PROVISION" until someone clicks, this step re-establishes the deterministic base at boot:
 * the 13 sovereign swarms (56 robots) and the 4-tier command hierarchy (8 chief directors, 13 supervisors).
 *
 * It only calls the same governed services the owner's buttons call, produces candidates at 0.00 SAR, never certifies or
 * activates anything (Academy exams and the owner's launch order stay the only path to an ACTIVE robot), and never
 * touches a model provider. Running it twice changes nothing.
 */
import { provisionCommandHierarchy } from '../swarms/robot-command-hierarchy.mjs';
import { summarizeFactoryRobots } from '../factory/robot-production-engine.mjs';

export const AUTO_PROVISION_ACTOR_ID = 'system-auto-provision';

export function autoProvisionEnabled(env = process.env) {
  return String(env.JENAN_AUTO_PROVISION ?? '').trim() === '1';
}

export function bootstrapIntelligenceCenter(db, { env = process.env } = {}) {
  if (!autoProvisionEnabled(env)) return { ran: false, reason: 'JENAN_AUTO_PROVISION is not 1' };
  // A dedicated system actor keeps the audit trail honest: automation is never recorded as the owner.
  const actor = { id: AUTO_PROVISION_ACTOR_ID, role: 'SUPER_ADMIN' };
  const before = summarizeFactoryRobots(db).totalRobots;
  const result = provisionCommandHierarchy(db, {}, actor, { env });
  const after = summarizeFactoryRobots(db).totalRobots;
  return {
    ran: true,
    actorId: actor.id,
    robotsBefore: before,
    robotsAfter: after,
    newlyManufactured: after - before,
    newlyCreatedDirectors: result.newlyCreatedDirectors?.length ?? result.newlyCreatedDirectors ?? 0,
    productionCostSar: result.productionCostSar ?? 0,
  };
}
