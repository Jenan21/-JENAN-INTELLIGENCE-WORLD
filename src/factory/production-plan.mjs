/**
 * Read-only robot manufacturing planning engine built on the existing local
 * catalog, inventory, knowledge approval and Business World academy rules.
 * NO models are called, NO robots are activated, NO orders are created.
 */
import { CATALOG, DomainError, knowledgeForRobot } from '../core.mjs';

const blueprintIndex = new Map(CATALOG.robots.map(blueprint => [blueprint.id, blueprint]));

export function planRobotManufacturing(db, input) {
  const blueprintId = input?.blueprintId;
  const blueprint = blueprintIndex.get(blueprintId);
  if (!blueprint) throw new DomainError('Unknown robot blueprint', 404);
  const world = input?.world;
  const specialization = input?.specialization;
  if (typeof world !== 'string' || !/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid world');
  if (typeof specialization !== 'string' || !specialization.trim() || specialization.length > 140) throw new DomainError('Invalid specialization');
  const quantity = input?.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new DomainError('Quantity must be 1 to 100');
  const mission = input?.mission ?? null;
  if (mission !== null && (typeof mission !== 'string' || !mission.trim() || mission.length > 140)) throw new DomainError('Invalid mission');

  const stock = db.prepare("SELECT COUNT(*) AS count FROM inventory WHERE specialization=? AND certification='CERTIFIED' AND state='AVAILABLE'").get(specialization.trim()).count;
  const approvedKnowledge = knowledgeForRobot(db, { world, specialization: specialization.trim(), mission });
  const geneIds = [...new Set(Array.isArray(blueprint.genes) ? blueprint.genes : [])];
  const knownGeneIds = new Set(CATALOG.genes.map(g => g.id));
  if (geneIds.some(id => !knownGeneIds.has(id))) throw new DomainError('Blueprint references missing gene specification', 409);

  return Object.freeze({
    mode: 'DRY_RUN',
    operation: 'ROBOT_MANUFACTURING_PLAN',
    executableRobotsCreated: 0,
    blueprintId,
    world,
    specialization: specialization.trim(),
    mission,
    requested: quantity,
    alreadyCertifiedAvailable: stock,
    candidatesNeeded: Math.max(0, quantity - stock),
    approvedKnowledgeReferences: approvedKnowledge.map(({ id, title, source }) => ({ id, title, source })),
    geneSpecificationCount: geneIds.length,
    prerequisites: Object.freeze([
      'GENE_RUNTIME_IMPLEMENTED_AND_REVIEWED',
      'ROBOT_ACADEMY_COURSE_AND_ASSESSMENTS_COMPLETED',
      'INDEPENDENT_CERTIFICATION_APPROVED',
      'OWNER_AUTHORIZES_ANY_ACTIVATION',
    ]),
    readiness: 'PLAN_ONLY_NOT_EXECUTABLE',
  });
}
