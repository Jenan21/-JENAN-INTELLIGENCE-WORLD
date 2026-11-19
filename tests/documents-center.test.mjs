import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import {
  ensureDocumentCenterSchema,
  documentWork,
  reviewInformationIntake,
  documentCenterSnapshot,
  listDocumentationRecords,
  verifyDocumentChain,
} from '../src/documents/center.mjs';

const owner = { id: 'owner-migration-test', role: 'SUPER_ADMIN' };
const reviewer = { id: 'independent-knowledge-reviewer', role: 'KNOWLEDGE_REVIEWER' };
const untrusted = { id: 'anonymous', role: 'GUEST' };

function record(id, rightsBasis = 'UNDETERMINED') {
  return {
    idempotencyKey: 'migration-test:' + id,
    kind: 'CODE_CHANGE',
    world: 'intelligence',
    title: 'Reviewed migration test artifact ' + id,
    specialty: 'QUALITY_ASSURANCE',
    authorId: 'source-contributor',
    contributors: ['source-contributor'],
    rightsBasis,
    rightsClaimant: 'JENAN PRO — unverified ownership claim',
    aiContribution: 'UNKNOWN',
    sourceReference: 'source repository, migration test ' + id,
    evidenceReference: 'local test evidence ' + id,
    summary: 'An evidence record; this is not published knowledge or legal ownership verification',
  };
}
function setup() {
  const db = openStore();
  ensureDocumentCenterSchema(db);
  return db;
}

test('documents are idempotent and atomically deposited for review, never distributed automatically', () => {
  const db = setup();
  try {
    const input = record('idempotency');
    assert.throws(() => documentWork(db, input, untrusted), /authorization required/);
    const first = documentWork(db, input, owner);
    assert.equal(first.created, true);
    assert.equal(first.knowledgeState, 'PENDING_REVIEW');
    assert.equal(first.ownershipVerified, false);
    const repeated = documentWork(db, input, owner);
    assert.equal(repeated.created, false);
    assert.throws(() => documentWork(db, {...input, summary: 'Tampered value'}, owner),
      /idempotency conflict/);
    assert.equal(documentCenterSnapshot(db, owner).totalDocuments, 1);
    const listed = listDocumentationRecords(db, owner);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].knowledgeState, 'PENDING_REVIEW');
    assert.equal(db.prepare('SELECT distribution_allowed FROM central_information_intake').get().distribution_allowed, 0);
    assert.equal(verifyDocumentChain(db).valid, true);
  } finally { db.close(); }
});

test('independent review cannot approve knowledge with unresolved rights', () => {
  const db = setup();
  try {
    const written = documentWork(db, record('unknown-rights'), owner);
    assert.throws(() => reviewInformationIntake(db, written.id, 'VERIFIED_FOR_KNOWLEDGE', 'review evidence', owner),
      /Independent knowledge review required/);
    assert.throws(() => reviewInformationIntake(db, written.id, 'VERIFIED_FOR_KNOWLEDGE', 'review evidence', reviewer),
      /Unresolved rights prevent knowledge approval/);
    const approved = reviewInformationIntake(db, written.id, 'REJECTED', 'rights unresolved', reviewer);
    assert.equal(approved.state, 'REJECTED');
    assert.equal(approved.distributedToRobots, false);
    assert.equal(db.prepare('SELECT distribution_allowed FROM central_information_intake').get().distribution_allowed, 0);
  } finally { db.close(); }
});

test('even independently reviewed records remain non-distributable and checksum tampering is detectable', () => {
  const db = setup();
  try {
    const written = documentWork(db, record('reviewed-claim', 'JENAN_ORIGINAL_CLAIM'), owner);
    const review = reviewInformationIntake(db, written.id, 'VERIFIED_FOR_KNOWLEDGE', 'independent review reference', reviewer);
    assert.equal(review.legalOwnershipDetermined, false);
    assert.equal(review.distributedToRobots, false);
    assert.equal(db.prepare('SELECT distribution_allowed FROM central_information_intake').get().distribution_allowed, 0);
    assert.equal(verifyDocumentChain(db).valid, true);
    db.prepare('UPDATE doc_center_records SET record_json=? WHERE id=?').run('{"tampered":true}', written.id);
    assert.equal(verifyDocumentChain(db).valid, false);
  } finally { db.close(); }
});
