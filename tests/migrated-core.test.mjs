import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CATALOG, openStore, createKnowledge, reviewKnowledge, getOverview } from '../src/core.mjs';
import { rankVersions, selectionExclusionReason, DC_VERSION_SELECTION_POLICY } from '../src/knowledge/version-selection.mjs';
import { computeDataCenterVersionChecksum, dataCenterVersionChecksumMatches } from '../src/knowledge/version-checksum.mjs';
import { deriveLevel, statusAfterRemedial, isAcademicallyQualified } from '../src/academy/assessment-policy.mjs';
import { planRobotManufacturing } from '../src/factory/production-plan.mjs';

const d = s => new Date(s);
const facts = (id, source, published, extras = {}) => ({
  versionId: id, sourcePublishedAt: source ? d(source) : null,
  publishedAt: published ? d(published) : null,
  effectiveFrom: null, effectiveTo: null, expiresAt: null, ...extras,
});

test('ported Data Center policy chooses canonical preferred version independently of input order', () => {
  assert.equal(DC_VERSION_SELECTION_POLICY, 'dc-version-selection-v1');
  const earlier = facts('v-a', '2026-01-01', '2026-02-01');
  const newest = facts('v-z', '2026-04-01', '2026-05-01');
  const tied = facts('v-b', '2026-04-01', '2026-05-01');
  const x = rankVersions([earlier, newest, tied], d('2026-06-01'), false);
  const y = rankVersions([tied, earlier, newest], d('2026-06-01'), false);
  assert.deepEqual(x.ranked.map(v => v.versionId), ['v-b', 'v-z', 'v-a']);
  assert.deepEqual(y.ranked.map(v => v.versionId), x.ranked.map(v => v.versionId));
});
test('ported Data Center policy excludes unknown, future and expired published data when asOf is explicit', () => {
  const asOf = d('2026-05-10');
  const unknown = facts('unknown', null, null);
  const future = facts('future', null, '2026-06-01');
  const expired = facts('expired', null, '2026-02-01', { expiresAt: d('2026-05-09') });
  const current = facts('good', '2026-03-01', '2026-04-01');
  const selection = rankVersions([unknown, future, expired, current], asOf, true);
  assert.deepEqual(selection.ranked.map(x => x.versionId), ['good']);
  assert.deepEqual(selection.excluded.map(x => x.reason), [
    'EXPIRED_AT_AS_OF', 'NOT_PUBLISHED_AT_AS_OF', 'PUBLICATION_DATE_UNKNOWN',
  ]);
  assert.equal(selectionExclusionReason(unknown, asOf, false), null);
});

const sample = () => ({
  title: 'معرفة', content: 'مرجع مدقق', evidenceStatus: 'VERIFIED', origin: 'DOCUMENT',
  provenance: [{ kind: 'DOC', reference: 'a', label: 'source' }],
  specialties: ['sales'], missionContexts: ['mission-01'], requiredPermission: null,
  sourcePublishedAt: null, expiresAt: null, effectiveFrom: null, effectiveTo: null,
  attribution: null, coverageCountries: [], coverageRegions: [],
  bboxWest: null, bboxSouth: null, bboxEast: null, bboxNorth: null,
  upstreamVersionIds: [],
});
test('ported Data Center checksum is deterministic, tamper-evident and provenance-order independent', () => {
  const first = sample();
  const sum = computeDataCenterVersionChecksum(first);
  assert.match(sum, /^[0-9a-f]{64}$/);
  assert.equal(dataCenterVersionChecksumMatches(first, sum), true);
  assert.equal(computeDataCenterVersionChecksum({ ...first, provenance: [{ reference: 'a', kind: 'DOC', label: 'source' }] }), sum);
  assert.equal(dataCenterVersionChecksumMatches({ ...first, content: 'tampered' }, sum), false);
  assert.equal(computeDataCenterVersionChecksum({ ...first, upstreamVersionIds: ['c', 'b', 'b'] }),
    computeDataCenterVersionChecksum({ ...first, upstreamVersionIds: ['b', 'c'] }));
  assert.notEqual(createHash('sha256').update('arbitrary').digest('hex'), sum);
});

test('ported academy assessment thresholds and remediation transitions remain stable', () => {
  const scores = (a, b=a, c=a, e=a) => ({ theoryScore:a, practicalScore:b, blindScore:c, realWorldScore:e });
  assert.equal(deriveLevel(scores(49)), 'TRAINEE');
  assert.equal(deriveLevel(scores(50,50,0,0)), 'JUNIOR');
  assert.equal(deriveLevel(scores(70)), 'QUALIFIED');
  assert.equal(deriveLevel(scores(85,85,85,70)), 'ADVANCED');
  assert.equal(deriveLevel(scores(85,85,85,75)), 'EXPERT');
  assert.equal(deriveLevel(scores(95,95,95,90)), 'ELITE');
  assert.equal(isAcademicallyQualified(scores(70)), true);
  assert.equal(isAcademicallyQualified(scores(50)), false);
  assert.equal(statusAfterRemedial('BLIND'), 'BLIND_CHALLENGE');
  assert.throws(() => deriveLevel(scores(101)), /integers from 0 to 100/);
  assert.throws(() => statusAfterRemedial('OTHER'), /Invalid assessment/);
});

test('factory planner uses real catalog and certified stock without creating robots or tasks', () => {
  const db = openStore();
  try {
    const blueprintId = CATALOG.robots[0].id;
    const before = getOverview(db);
    const result = planRobotManufacturing(db, {
      blueprintId, world: 'business', specialization: 'sales', quantity: 3,
    });
    assert.equal(result.mode, 'DRY_RUN');
    assert.equal(result.readiness, 'PLAN_ONLY_NOT_EXECUTABLE');
    assert.equal(result.requested, 3);
    assert.equal(result.candidatesNeeded, 3);
    assert.equal(result.executableRobotsCreated, 0);
    assert.deepEqual(result.approvedKnowledgeReferences, []);
    assert.equal(result.geneSpecificationCount, new Set(CATALOG.robots[0].genes || []).size);
    assert.deepEqual(getOverview(db), before);
    assert.throws(() => planRobotManufacturing(db, { blueprintId: 'missing', world: 'business', specialization: 'sales' }), /Unknown robot blueprint/);
    assert.throws(() => planRobotManufacturing(db, { blueprintId, world: 'business', specialization: 'sales', quantity: 101 }), /Quantity/);
  } finally {
    db.close();
  }
});

test('factory knowledge projection preserves reviewer approval, specialty, mission and world isolation', () => {
  const db = openStore();
  try {
    const blueprintId = CATALOG.robots[0].id;
    const source = {
      title: 'وثيقة المبيعات', content: 'مادة مبيعات للاختبار', specialization: 'sales', source: 'manual-review',
      scope: 'WORLD', ownerWorld: 'business', mission: 'mission-1', evidence: ['approved reference'],
    };
    const draft = createKnowledge(db, source, 'author-1');
    const target = { blueprintId, world: 'business', specialization: 'sales', mission: 'mission-1' };
    assert.equal(planRobotManufacturing(db, target).approvedKnowledgeReferences.length, 0);
    reviewKnowledge(db, draft.id, 'reviewer-2', 'APPROVED');
    assert.equal(planRobotManufacturing(db, target).approvedKnowledgeReferences.length, 1);
    assert.equal(planRobotManufacturing(db, { ...target, world: 'market' }).approvedKnowledgeReferences.length, 0);
    assert.equal(planRobotManufacturing(db, { ...target, mission: 'mission-2' }).approvedKnowledgeReferences.length, 0);
    assert.equal(planRobotManufacturing(db, { ...target, specialization: 'programming' }).approvedKnowledgeReferences.length, 0);
  } finally {
    db.close();
  }
});
