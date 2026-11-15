/**
 * Portable certification gates adapted from
 * jenanbiz1-git/lib/academy/academy-engine.ts :: reviewAcademicCertification.
 *
 * Pure evaluation only. Passing is NOT an issued certificate or robot activation.
 * Inputs must come from trusted, reviewed Academy records.
 */
import { levelRank, requireScore } from './assessment-policy.mjs';

const accepted = new Set(['TRAINEE', 'JUNIOR', 'QUALIFIED', 'ADVANCED', 'EXPERT', 'ELITE']);
export function evaluateCertificationRequirements({ requirements, skills = [], latestAttempts = [] }) {
  if (!Array.isArray(requirements) || requirements.length < 1) throw new Error('Certification must define at least one requirement');
  if (!Array.isArray(skills) || !Array.isArray(latestAttempts)) throw new Error('Invalid certification evidence');
  const reasons = [];
  for (const requirement of requirements) {
    if (!requirement || typeof requirement !== 'object') throw new Error('Invalid certification requirement');
    if (requirement.skillId) {
      const skill = skills.find(item => item.skillId === requirement.skillId);
      const threshold = requirement.minimumLevel;
      if (!accepted.has(threshold)) throw new Error('Unknown certification level');
      const passing = skill && accepted.has(skill.level) && levelRank[skill.level] >= levelRank[threshold]
        && ['theoryScore','practicalScore','blindScore','realWorldScore'].every((field) => {
          const required = requirement['minimum' + field[0].toUpperCase() + field.slice(1)];
          requireScore(required);
          return Number.isInteger(skill[field]) && skill[field] >= required;
        });
      if (!passing) reasons.push('Skill passport does not meet certification requirements');
    }
    if (requirement.examId) {
      const attempt = latestAttempts.find(item => item.examId === requirement.examId);
      if (!attempt || attempt.outcome !== 'PASSED') {
        reasons.push(requirement.hardFailureGate ? 'Critical exam gate has not been passed' : 'Exam requirement has not been passed');
      }
    }
  }
  return Object.freeze({ eligibleForReview: reasons.length === 0, reasons: [...new Set(reasons)], certificationIssued: false });
}
