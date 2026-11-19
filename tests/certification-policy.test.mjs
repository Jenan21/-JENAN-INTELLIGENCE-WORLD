import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCertificationRequirements } from '../src/academy/certification-policy.mjs';

const requirement = {
  skillId: 'skill-sales', minimumLevel: 'QUALIFIED',
  minimumTheoryScore: 70, minimumPracticalScore: 70,
  minimumBlindScore: 70, minimumRealWorldScore: 70,
  examId: 'exam-sales', hardFailureGate: true,
};
const skill = {
  skillId: 'skill-sales', level: 'ADVANCED',
  theoryScore: 90, practicalScore: 90, blindScore: 90, realWorldScore: 80,
};

test('ported academy certification eligibility requires a qualified skill and passed critical exam', () => {
  const ok = evaluateCertificationRequirements({
    requirements: [requirement], skills: [skill], latestAttempts: [{ examId: 'exam-sales', outcome: 'PASSED' }],
  });
  assert.equal(ok.eligibleForReview, true);
  assert.deepEqual(ok.reasons, []);
  assert.equal(ok.certificationIssued, false);
});
test('ported academy certification evaluation fails closed on missing or failed exam', () => {
  const result = evaluateCertificationRequirements({
    requirements: [requirement], skills: [skill], latestAttempts: [{ examId: 'exam-sales', outcome: 'FAILED' }],
  });
  assert.equal(result.eligibleForReview, false);
  assert.deepEqual(result.reasons, ['Critical exam gate has not been passed']);
});
test('ported academy certification evaluation refuses weak skills and undefined requirements', () => {
  const weak = evaluateCertificationRequirements({
    requirements: [requirement], skills: [{ ...skill, level: 'JUNIOR', realWorldScore: 30 }],
    latestAttempts: [{ examId: 'exam-sales', outcome: 'PASSED' }],
  });
  assert.deepEqual(weak.reasons, ['Skill passport does not meet certification requirements']);
  assert.throws(() => evaluateCertificationRequirements({ requirements: [] }), /at least one requirement/);
});
