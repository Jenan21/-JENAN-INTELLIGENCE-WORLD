/**
 * Portable extraction from jenanbiz1-git/lib/academy/academy-engine.ts (main).
 * Exact score thresholds and remediation transitions retained; no database / UI dependencies.
 * This pure policy does NOT issue certificates or create active robots.
 */
export const levelRank = Object.freeze({ TRAINEE: 0, JUNIOR: 1, QUALIFIED: 2, ADVANCED: 3, EXPERT: 4, ELITE: 5 });

export function requireScore(score) {
  if (!Number.isInteger(score) || score < 0 || score > 100) {
    throw new Error("Academic scores must be integers from 0 to 100");
  }
}

export function deriveLevel(scores) {
  if (!scores || typeof scores !== "object") throw new Error("Academic scores required");
  for (const key of ["theoryScore", "practicalScore", "blindScore", "realWorldScore"]) requireScore(scores[key]);
  if (scores.theoryScore >= 95 && scores.practicalScore >= 95 && scores.blindScore >= 95 && scores.realWorldScore >= 90) return "ELITE";
  if (scores.theoryScore >= 85 && scores.practicalScore >= 85 && scores.blindScore >= 85 && scores.realWorldScore >= 75) return "EXPERT";
  if (scores.theoryScore >= 85 && scores.practicalScore >= 85 && scores.blindScore >= 85) return "ADVANCED";
  if (scores.theoryScore >= 70 && scores.practicalScore >= 70 && scores.blindScore >= 70) return "QUALIFIED";
  if (scores.theoryScore >= 50 && scores.practicalScore >= 50) return "JUNIOR";
  return "TRAINEE";
}

export function statusAfterRemedial(assessmentType) {
  if (assessmentType === "THEORY") return "THEORY_EXAM";
  if (assessmentType === "PRACTICAL") return "PRACTICAL_EXAM";
  if (assessmentType === "BLIND") return "BLIND_CHALLENGE";
  if (assessmentType === "REAL_WORLD") return "CERTIFICATION_REVIEW";
  throw new Error("Invalid assessment type");
}

export function isAcademicallyQualified(scores) {
  return levelRank[deriveLevel(scores)] >= levelRank.QUALIFIED;
}
