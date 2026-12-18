/**
 * JENAN INTELLIGENCE WORLD — Batch robot manufacturing (0.00 SAR).
 *
 * Produces 1..100 robot candidates per call for a given world / department / specialization, reusing the governed
 * single-candidate path (`createRobotCandidate`) so every robot gets the same audit trail and DRAFT evaluation task.
 * Larger fleets (e.g. 10,000) are produced by the owner portal in successive 100-robot batches, which keeps every call
 * short on a small host and lets the owner stop at any point. Optionally enrolls each robot in the Academy so it gets a
 * profile (needed for reputation tracking) and inherits published experience from the Knowledge Center.
 */
import { DomainError } from '../core.mjs';
import { createRobotCandidate } from './robot-production-engine.mjs';
import { sendFactoryRobotToAcademy } from '../academy/academy-self-evolution-engine.mjs';

export const MAX_BATCH_SIZE = 100;

function text(value, field, min, max) {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < min || s.length > max) throw new DomainError(`${field} must be ${min}..${max} characters`, 400);
  return s;
}

export function manufactureRobotBatch(db, input, actor, { env = process.env } = {}) {
  if (!actor || actor.role !== 'SUPER_ADMIN') throw new DomainError('SUPER_ADMIN owner actor is required', 403);
  const count = Number(input?.count);
  if (!Number.isInteger(count) || count < 1 || count > MAX_BATCH_SIZE) {
    throw new DomainError(`count must be an integer 1..${MAX_BATCH_SIZE}`, 400);
  }
  const world = /^[a-z][a-z0-9_-]{1,69}$/.test(String(input?.world ?? '').trim()) ? String(input.world).trim() : 'business';
  const specialization = text(input?.specialization, 'specialization', 2, 140);
  const team = text(input?.team || specialization, 'team', 2, 80);
  const namePrefix = text(input?.namePrefix || 'روبوت', 'namePrefix', 2, 60);
  const mission = text(input?.mission || `تنفيذ مهام ${specialization}`, 'mission', 4, 160);
  const blueprintId = input?.blueprintId ? String(input.blueprintId).trim() : undefined;
  const enrollInAcademy = input?.enrollInAcademy === true;
  const startIndex = Number.isInteger(Number(input?.startIndex)) && Number(input.startIndex) > 0 ? Number(input.startIndex) : 1;

  const t0 = Date.now();
  const robotIds = [];
  let enrolled = 0;
  let enrollmentFailures = 0;
  for (let i = 0; i < count; i += 1) {
    const serial = String(startIndex + i).padStart(5, '0');
    const created = createRobotCandidate(
      db,
      {
        name: `${namePrefix} #${serial}`.slice(0, 80),
        team,
        mission,
        world,
        specialization,
        ...(blueprintId ? { blueprintId } : {}),
      },
      actor,
    );
    const robotId = created.robot.id;
    robotIds.push(robotId);
    if (enrollInAcademy) {
      try {
        sendFactoryRobotToAcademy(db, { robotId, targetLevel: 'QUALIFIED' }, actor, { env });
        enrolled += 1;
      } catch {
        enrollmentFailures += 1;
      }
    }
  }
  const totalRobots = Number(db.prepare('SELECT COUNT(*) AS n FROM factory_robots').get().n);
  return Object.freeze({
    produced: robotIds.length,
    enrolledInAcademy: enrolled,
    enrollmentFailures,
    world,
    specialization,
    firstRobotId: robotIds[0] ?? null,
    lastRobotId: robotIds[robotIds.length - 1] ?? null,
    totalRobots,
    durationMs: Date.now() - t0,
    costSar: '0.00',
  });
}
