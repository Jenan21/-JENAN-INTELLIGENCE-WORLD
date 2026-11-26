import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import { createServer } from '../src/server.mjs';
import {
  MAX_ROBOT_GRANT_DAYS,
  diffKnowledgeText,
  createVersionedKnowledge,
  createKnowledgeVersion,
  reviewKnowledgeVersion,
  rollbackKnowledge,
  compareKnowledgeVersions,
  grantRobotKnowledgeAccess,
  revokeRobotKnowledgeAccess,
  retrieveGrantedRobotKnowledge,
  requestAcademyKnowledgeRelease,
  approveAcademyKnowledgeRelease,
  intakeReferenceDocument,
} from '../src/knowledge/versioned-knowledge-and-intake.mjs';

const AUTHOR = { id: 'author-1', role: 'SUPER_ADMIN' };
const REVIEWER = { id: 'reviewer-2', role: 'KNOWLEDGE_REVIEWER' };
const ACADEMY_REV = { id: 'academy-rev-3', role: 'ACADEMY_REVIEWER' };

test('Versioned Knowledge: create, new version, line diff, independent review, source gate & rollback', () => {
  const db = openStore(':memory:');
  initializePrivateFactoryStore(db);

  // Diff utility check
  const diff = diffKnowledgeText('line A\nline B\nline C', 'line A\nline B updated\nline C');
  assert.equal(diff.length, 1);
  assert.equal(diff[0].line, 2);

  // Entry without sourcePublishedAt cannot be approved
  const incomplete = createVersionedKnowledge(db, {
    title: 'Missing Publication Date Policy',
    content: 'Draft policy text without publication date.',
    source: 'Internal Drafting Board',
  }, AUTHOR);
  assert.equal(incomplete.approvalState, 'DRAFT');
  assert.throws(
    () => reviewKnowledgeVersion(db, { knowledgeId: incomplete.id, state: 'APPROVED', notes: 'Try approve' }, REVIEWER),
    /sourcePublishedAt/i,
  );

  // Full versioned entry with sourcePublishedAt
  const v1 = createVersionedKnowledge(db, {
    title: 'VAT Compliance Margin Formula',
    content: 'Standard VAT rate is 15%.\nNet price equals gross divided by 1.15.',
    source: 'ZATCA Public Guideline',
    sourcePublishedAt: '2026-01-15T00:00:00.000Z',
    confidence: 95,
    specialty: 'الزكاة والضرائب',
  }, AUTHOR);

  // Author cannot approve own draft (maker-checker)
  assert.throws(
    () => reviewKnowledgeVersion(db, { knowledgeId: v1.id, state: 'APPROVED', notes: 'Self approve' }, AUTHOR),
    /Independent knowledge reviewer required/i,
  );

  // Independent reviewer approves v1
  const approvedV1 = reviewKnowledgeVersion(db, { knowledgeId: v1.id, state: 'APPROVED', notes: 'Verified against official source' }, REVIEWER);
  assert.equal(approvedV1.approvalState, 'APPROVED');

  // Create v2 (resets state to DRAFT)
  const v2 = createKnowledgeVersion(db, {
    knowledgeId: v1.id,
    title: 'VAT Compliance Margin Formula v2',
    content: 'Standard VAT rate is 15%.\nNet price equals gross divided by 1.15.\nUse decimal.js ROUND_HALF_EVEN.',
    source: 'ZATCA Public Guideline',
    changeSummary: 'Added decimal.js rounding rule',
    confidence: 98,
  }, AUTHOR);
  assert.equal(v2.currentVersion, 2);
  assert.equal(v2.approvalState, 'DRAFT');

  // Compare v1 vs v2
  const cmp = compareKnowledgeVersions(db, { knowledgeId: v1.id, fromVersion: 1, toVersion: 2 });
  assert.equal(cmp.titleChanged, true);
  assert.equal(cmp.lines.length, 1);
  assert.equal(cmp.lines[0].line, 3);

  // Rollback to v1 creates v3 in DRAFT
  const rb = rollbackKnowledge(db, { knowledgeId: v1.id, targetVersion: 1, reason: 'Revert pending verification' }, REVIEWER);
  assert.equal(rb.newVersion, 3);
  assert.equal(rb.rolledBackFrom, 1);
  assert.equal(rb.approvalState, 'DRAFT');
  db.close();
});

test('Versioned Knowledge: mission-scoped grants (MAX 365d), revocation, governed retrieval & maker-checker Academy release', () => {
  const db = openStore(':memory:');
  initializePrivateFactoryStore(db);
  assert.equal(MAX_ROBOT_GRANT_DAYS, 365);

  const entry = createVersionedKnowledge(db, {
    title: 'Saudi Retail Break-Even Standards',
    content: 'Contribution margin must cover fixed monthly rent and staff payroll before expansion.',
    source: 'Jenan Sector Reference Book',
    sourcePublishedAt: '2026-02-01T00:00:00.000Z',
    confidence: 90,
  }, AUTHOR);

  const now = new Date('2026-06-01T00:00:00.000Z');
  const tooFar = new Date(now.getTime() + 400 * 86_400_000).toISOString();
  const validExp = new Date(now.getTime() + 30 * 86_400_000).toISOString();

  // Rejects expiry > 365 days
  assert.throws(
    () => grantRobotKnowledgeAccess(db, {
      knowledgeId: entry.id,
      robotId: 'robot-1',
      specialty: 'business-analysis',
      missionId: 'mission-50',
      reason: 'Need break-even formula',
      expiresAt: tooFar,
    }, AUTHOR, { now }),
    /GRANT_EXPIRY_TOO_FAR/,
  );

  // Grant access while DRAFT: retrieval must NOT return unapproved DRAFT knowledge
  const grant = grantRobotKnowledgeAccess(db, {
    knowledgeId: entry.id,
    robotId: 'robot-1',
    specialty: 'business-analysis',
    missionId: 'mission-50',
    reason: 'Need break-even formula',
    expiresAt: validExp,
  }, AUTHOR, { now });
  assert.equal(retrieveGrantedRobotKnowledge(db, { robotId: 'robot-1', missionId: 'mission-50' }, { now }).length, 0);

  // Duplicate active grant conflicts
  assert.throws(
    () => grantRobotKnowledgeAccess(db, {
      knowledgeId: entry.id,
      robotId: 'robot-1',
      specialty: 'business-analysis',
      missionId: 'mission-50',
      reason: 'Duplicate',
      expiresAt: validExp,
    }, AUTHOR, { now }),
    /ROBOT_GRANT_ALREADY_ACTIVE/,
  );

  // Approve knowledge -> now retrievable for the exact granted robot+mission
  reviewKnowledgeVersion(db, { knowledgeId: entry.id, state: 'APPROVED', notes: 'Approved' }, REVIEWER);
  const docs = retrieveGrantedRobotKnowledge(db, { robotId: 'robot-1', missionId: 'mission-50', query: 'break-even' }, { now });
  assert.equal(docs.length, 1);
  assert.equal(docs[0].version, 1);

  // Wrong mission sees nothing
  assert.equal(retrieveGrantedRobotKnowledge(db, { robotId: 'robot-1', missionId: 'other-mission' }, { now }).length, 0);

  // Revoke grant -> immediately blocked from retrieval
  const revoked = revokeRobotKnowledgeAccess(db, { grantId: grant.id, reason: 'Mission closed' }, REVIEWER);
  assert.equal(revoked.revoked, true);
  assert.equal(retrieveGrantedRobotKnowledge(db, { robotId: 'robot-1', missionId: 'mission-50' }, { now }).length, 0);

  // Maker-checker Academy Knowledge Release
  const rel = requestAcademyKnowledgeRelease(db, {
    knowledgeId: entry.id,
    targetKind: 'COURSE',
    targetId: 'course-fin-101',
    notes: 'Publish for financial curriculum',
  }, AUTHOR);
  assert.equal(rel.status, 'PENDING');

  // Same requester cannot approve own release
  assert.throws(
    () => approveAcademyKnowledgeRelease(db, { releaseId: rel.id, notes: 'Self' }, AUTHOR),
    /INDEPENDENT_RELEASE_APPROVAL_REQUIRED/,
  );

  const approvedRel = approveAcademyKnowledgeRelease(db, { releaseId: rel.id, notes: 'Academy approved' }, ACADEMY_REV);
  assert.equal(approvedRel.status, 'APPROVED');
  db.close();
});

test('Reference Intake: blocks IBAN PII (422), deduplicates SHA-256, classifies DRAFT & works via HTTP /api/v1/knowledge/*', async () => {
  const portalSecret = 'k'.repeat(48);
  const { server, db } = createServer({
    db: openStore(':memory:'),
    ownerSecret: 'o'.repeat(48),
    reviewerSecret: 'r'.repeat(48),
    portalSecret,
    worldTokensJSON: JSON.stringify({ business: 'b'.repeat(48) }),
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const headers = { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' };

  try {
    // 1. Valid Saudi IBAN MUST be blocked (HTTP 422 REJECTED)
    const piiRes = await fetch(`${base}/api/v1/knowledge/reference-intake`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        actor: AUTHOR,
        fileName: 'leaked_bank.txt',
        source: 'External upload',
        textContent: 'Account transfer IBAN SA0380000000608010167519 for client settlement.',
      }),
    });
    assert.equal(piiRes.status, 422);
    const piiBody = await piiRes.json();
    assert.equal(piiBody.status, 'REJECTED');
    assert.equal(piiBody.reason, 'SENSITIVE_IDENTIFIERS_FOUND');
    assert.ok(piiBody.findings.includes('IBAN'));

    // 2. Clean curriculum reference imports as DRAFT with auto-classification
    const cleanText = 'منهج ومقرر المحاسبة والميزانية والتدفقات النقدية. أهداف التعلم ومخرجات التعلم والخطة الدراسية للوحدة الأولى في المحاسبة.';
    const okRes = await fetch(`${base}/api/v1/knowledge/reference-intake`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        actor: AUTHOR,
        fileName: 'curriculum_finance_101.txt',
        source: 'Jenan Academy Library',
        purpose: 'ACADEMY',
        textContent: cleanText,
      }),
    });
    assert.equal(okRes.status, 201);
    const okBody = await okRes.json();
    assert.equal(okBody.status, 'IMPORTED');
    assert.equal(okBody.approvalState, 'DRAFT');
    assert.equal(okBody.classification.kind, 'CURRICULUM');

    // 3. Re-uploading identical content is deduplicated (SKIPPED)
    const dupRes = await fetch(`${base}/api/v1/knowledge/reference-intake`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        actor: AUTHOR,
        fileName: 'duplicate_copy.txt',
        source: 'Jenan Academy Library',
        textContent: cleanText,
      }),
    });
    assert.equal(dupRes.status, 200);
    const dupBody = await dupRes.json();
    assert.equal(dupBody.status, 'SKIPPED');
    assert.equal(dupBody.reason, 'DUPLICATE_FILE');
    assert.equal(dupBody.existingKnowledgeId, okBody.knowledgeId);

    // 4. Create v2 and compare over HTTP
    const v2Res = await fetch(`${base}/api/v1/knowledge/versions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        actor: AUTHOR,
        knowledgeId: okBody.knowledgeId,
        title: 'curriculum finance 101 v2',
        content: `${cleanText}\nالوحدة الثانية: تحليل هامش الربح.`,
        source: 'Jenan Academy Library',
        changeSummary: 'Added module 2',
      }),
    });
    assert.equal(v2Res.status, 201);

    const cmpRes = await fetch(
      `${base}/api/v1/knowledge/compare?knowledgeId=${encodeURIComponent(okBody.knowledgeId)}&fromVersion=1&toVersion=2`,
      { headers: { authorization: `Bearer ${portalSecret}` } },
    );
    assert.equal(cmpRes.status, 200);
    const cmpBody = await cmpRes.json();
    assert.equal(cmpBody.fromVersion, 1);
    assert.equal(cmpBody.toVersion, 2);
    assert.equal(cmpBody.lines.length, 1);

    const snap = privateFactorySnapshot(db);
    assert.equal(snap.versionedKnowledgeEntries, 1);
    assert.equal(snap.knowledgeReferenceImports, 1);
    assert.ok(intakeReferenceDocument);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
