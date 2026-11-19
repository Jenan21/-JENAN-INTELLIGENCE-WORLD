import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { classifyReference, detectSensitiveIdentifiers } from '../src/knowledge/reference-classifier.mjs';
import {
  deterministicConfidence,
  versionConfidence,
  assertEvidence,
  recordKnowledgeQualityAssessment,
  latestKnowledgeQuality,
} from '../src/knowledge/confidence-quality.mjs';
import {
  diffKnowledgeText,
  compareCentralKnowledgeVersions,
  rollbackCentralKnowledgeVersion,
  linkCentralKnowledgeEvidence,
  listCentralKnowledgeEvidence,
} from '../src/knowledge/version-history.mjs';
import {
  createCentralKnowledgeSource,
  submitCentralKnowledgeVersion,
  reviewCentralKnowledgeVersion,
} from '../src/knowledge/registry.mjs';

const OWNER = { id: 'owner-1', role: 'SUPER_ADMIN' };
const REVIEWER = { id: 'reviewer-1', role: 'KNOWLEDGE_REVIEWER' };

test('reference classifier identifies Arabic curriculum, datasets, and sensitive PII identifiers', () => {
  const curriculum = classifyReference({
    fileName: 'syllabus-marketing-module.txt',
    extension: 'txt',
    text: 'منهج مقرر التسويق الرقمي: أهداف التعلم ومخرجات التعلم والوحدات التدريبية للحملات والعلامة التجارية.',
  });
  assert.equal(curriculum.kind, 'CURRICULUM');
  assert.equal(curriculum.layer, 'KNOWLEDGE');
  assert.equal(curriculum.language, 'ar');
  assert.ok(curriculum.specialties.includes('التسويق'));

  const dataset = classifyReference({
    fileName: 'saudi-markets.csv',
    extension: 'csv',
    text: 'city,sector,count\nriyadh,retail,120',
  });
  assert.equal(dataset.kind, 'DATASET');
  assert.equal(dataset.layer, 'DATA');
  assert.equal(dataset.confidence, 95);

  const pii = detectSensitiveIdentifiers(
    'IBAN SA0380000000608010167519 and email test@example.com and phone 0551234567',
  );
  assert.ok(pii.blocking.includes('IBAN'));
  assert.ok(pii.warnings.includes('EMAIL'));
  assert.ok(pii.warnings.includes('PHONE'));
});

test('central knowledge registry blocks versions containing sensitive identifiers (IBAN / payment card)', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const source = createCentralKnowledgeSource(db, {
      title: 'Financial Policy Reference',
      specialty: 'finance',
      scope: 'WORLD',
      world: 'business',
      licenseClass: 'JENAN_OWNED',
    }, OWNER);

    assert.throws(() => submitCentralKnowledgeVersion(db, {
      sourceId: source.id,
      title: 'Leaked IBAN Draft',
      content: 'Transfer funds to SA0380000000608010167519 immediately.',
      evidenceStatus: 'VERIFIED',
      origin: 'OFFICIAL',
      provenance: [{ kind: 'DOC', label: 'Internal', reference: 'doc://1' }],
    }, OWNER), /Sensitive identifier blocked: IBAN/);
  } finally {
    db.close();
  }
});

test('seven-factor confidence scoring, quality assessments, version diff, rollback-to-DRAFT, and evidence links', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const source = createCentralKnowledgeSource(db, {
      title: 'Saudi Market Governance',
      specialty: 'market_analysis',
      scope: 'WORLD',
      world: 'business',
      licenseClass: 'JENAN_OWNED',
    }, OWNER);

    const v1 = submitCentralKnowledgeVersion(db, {
      sourceId: source.id,
      title: 'Market Rules v1',
      content: 'Line 1: Market rules\nLine 2: Baseline KPI',
      evidenceStatus: 'VERIFIED',
      origin: 'OFFICIAL',
      provenance: [{ kind: 'OFFICIAL', label: 'MOCI', reference: 'https://example.sa/rule1' }],
      sourcePublishedAt: new Date(Date.now() - 86_400_000).toISOString(),
    }, OWNER);
    reviewCentralKnowledgeVersion(db, v1.id, 'APPROVED', REVIEWER);

    const v2 = submitCentralKnowledgeVersion(db, {
      sourceId: source.id,
      title: 'Market Rules v2',
      content: 'Line 1: Market rules\nLine 2: Updated KPI\nLine 3: Additional compliance clause',
      evidenceStatus: 'VERIFIED',
      origin: 'OFFICIAL',
      provenance: [{ kind: 'OFFICIAL', label: 'MOCI', reference: 'https://example.sa/rule2' }],
      sourcePublishedAt: new Date().toISOString(),
    }, OWNER);
    reviewCentralKnowledgeVersion(db, v2.id, 'APPROVED', REVIEWER);

    const diff = compareCentralKnowledgeVersions(db, source.id, 1, 2);
    assert.equal(diff.titleChanged, true);
    assert.equal(diff.lines.length, 2);
    assert.equal(diff.lines[0].line, 2);
    assert.equal(diffKnowledgeText('a\nb', 'a\nc').length, 1);

    // Rollback creates v3 in DRAFT; it NEVER auto-publishes without independent review.
    const rollback = rollbackCentralKnowledgeVersion(db, {
      sourceId: source.id,
      targetVersionNo: 1,
      reason: 'Revert unverified clause pending legal sign-off',
    }, OWNER);
    assert.equal(rollback.version, 3);
    assert.equal(rollback.rolledBackFrom, 1);
    assert.equal(rollback.state, 'DRAFT');

    const approvedRollback = reviewCentralKnowledgeVersion(db, rollback.id, 'APPROVED', REVIEWER);
    assert.equal(approvedRollback.state, 'APPROVED');
    assert.equal(approvedRollback.version, 3);

    // Confidence & quality assessment
    const conf = deterministicConfidence({
      evidenceStatus: 'VERIFIED',
      provenanceCount: 2,
      sourcePublishedAt: new Date(),
      freshnessDays: 365,
      origin: 'OFFICIAL',
      sourceKind: 'OFFICIAL',
      completeness: 8,
      consistency: 8,
    });
    assert.ok(conf.score >= 80);
    const vRow = db.prepare('SELECT * FROM central_knowledge_versions WHERE id=?').get(rollback.id);
    const vConf = versionConfidence(vRow, { freshnessDays: 365, kind: 'OFFICIAL' });
    assert.ok(vConf.score > 50);

    assert.throws(() => assertEvidence({ evidenceStatus: 'VERIFIED', origin: 'AI', provenance: [] }, { kind: 'AI', role: 'ROBOT' }), /VERIFICATION_REQUIRES_HUMAN_ADMIN_AND_EVIDENCE/);

    const qa = recordKnowledgeQualityAssessment(db, {
      versionId: rollback.id,
      status: 'MEASURED',
      score: 92,
      method: 'human-rubric',
      methodVersion: 'v1.0',
      explanation: 'Verified against official circular',
      metrics: { accuracy: 95, clarity: 89 },
    }, REVIEWER);
    assert.equal(qa.score, 92);
    assert.equal(latestKnowledgeQuality(db, rollback.id).score, 92);

    // Reject future measurement dates
    assert.throws(() => recordKnowledgeQualityAssessment(db, {
      versionId: rollback.id,
      status: 'MEASURED',
      score: 90,
      method: 'human-rubric',
      methodVersion: 'v1.0',
      measuredAt: new Date(Date.now() + 86_400_000).toISOString(),
      explanation: 'Invalid future date',
    }, REVIEWER), /FUTURE_MEASUREMENT_DATE/);

    // Evidence links
    const link = linkCentralKnowledgeEvidence(db, {
      sourceId: source.id,
      versionNo: 3,
      evidenceRef: 'audit://circular-2026-11',
      note: 'Signed legal verification',
    }, REVIEWER);
    assert.equal(link.versionNo, 3);
    assert.equal(listCentralKnowledgeEvidence(db, source.id, 3).length, 1);
  } finally {
    db.close();
  }
});
