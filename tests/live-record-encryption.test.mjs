import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  approveDelivery,
  createKnowledge,
  createOrder,
  knowledgeForRobot,
  listOrders,
  openStore,
  reviewKnowledge,
  routeSales,
  submitTaskResult,
} from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import {
  executePilotRobotMission,
  getPilotTrioOverview,
  provisionPilotTrio,
} from '../src/factory/pilot-trio.mjs';
import {
  createCentralKnowledgeSource,
  reviewCentralKnowledgeVersion,
  submitCentralKnowledgeVersion,
} from '../src/knowledge/registry.mjs';
import { EnvelopeError, generateKey } from '../src/security/crypto-envelope.mjs';

const OWNER = { id: 'owner-enc-live-01', role: 'SUPER_ADMIN' };
const REVIEWER = { id: 'reviewer-enc-live-01', role: 'KNOWLEDGE_REVIEWER' };

test('live SQLite encryption seals sensitive orders, knowledge, central knowledge, and pilot runs with AES-256-GCM', async () => {
  const prevMode = process.env.JENAN_ENCRYPTION;
  const prevKeys = process.env.JENAN_ENCRYPTION_KEYS;
  const prevActive = process.env.JENAN_ENCRYPTION_ACTIVE_KEY;

  const dir = mkdtempSync(join(tmpdir(), 'jenan-live-enc-'));
  const dbPath = join(dir, 'live-encrypted.sqlite');
  const key1 = generateKey();

  process.env.JENAN_ENCRYPTION = 'on';
  process.env.JENAN_ENCRYPTION_KEYS = JSON.stringify({ 'live-k1': key1 });
  process.env.JENAN_ENCRYPTION_ACTIVE_KEY = 'live-k1';

  const ORDER_SENTINEL = 'TOP_SECRET_ORDER_PAYLOAD_9911';
  const RESULT_SENTINEL = 'TOP_SECRET_TASK_SUMMARY_8822';
  const KNOW_SENTINEL = 'TOP_SECRET_KNOWLEDGE_BODY_7733';
  const CENTRAL_SENTINEL = 'TOP_SECRET_CENTRAL_DOC_6644';

  const db = openStore(dbPath);
  try {
    initializePrivateFactoryStore(db);

    // 1. Orders + task result + drafted experience
    const created = createOrder(db, 'business', {
      idempotencyKey: 'enc-ord-1',
      kind: 'TASK',
      title: 'Confidential Financial Audit',
      description: ORDER_SENTINEL,
      specialization: 'finance',
      priority: 'HIGH',
    });
    // Idempotent retry works seamlessly even though description is encrypted at rest
    const dup = createOrder(db, 'business', {
      idempotencyKey: 'enc-ord-1',
      kind: 'TASK',
      title: 'Confidential Financial Audit',
      description: ORDER_SENTINEL,
      specialization: 'finance',
      priority: 'HIGH',
    });
    assert.equal(dup.created, false);

    routeSales(db, created.order.id);
    submitTaskResult(db, created.order.id, {
      summary: RESULT_SENTINEL,
      evidence: ['ev://enc-audit-1'],
    });
    approveDelivery(db, created.order.id);

    const listed = listOrders(db, 'business');
    assert.equal(listed[0].description, ORDER_SENTINEL);
    assert.equal(listed[0].result.summary, RESULT_SENTINEL);

    // 2. Core knowledge
    const k = createKnowledge(db, {
      title: 'Sealed Core Reference',
      content: KNOW_SENTINEL,
      specialization: 'finance',
      scope: 'WORLD',
      ownerWorld: 'business',
      source: 'internal://enc-ref',
      evidence: ['ev://ref-1'],
    }, 'owner');
    reviewKnowledge(db, k.id, 'independent-reviewer', 'APPROVED');
    const fetchedK = knowledgeForRobot(db, { world: 'business', specialization: 'finance' });
    assert.equal(fetchedK[0].content, KNOW_SENTINEL);

    // 3. Central versioned knowledge (checksum verified against decrypted plaintext)
    const src = createCentralKnowledgeSource(db, {
      title: 'Sealed Central Source',
      specialty: 'finance',
      scope: 'WORLD',
      world: 'business',
      licenseClass: 'JENAN_OWNED',
    }, OWNER);
    const ver = submitCentralKnowledgeVersion(db, {
      sourceId: src.id,
      title: 'Sealed Version 1',
      content: CENTRAL_SENTINEL,
      evidenceStatus: 'VERIFIED',
      origin: 'JENAN_TEST',
      provenance: [{ label: 'Internal', reference: 'internal://doc-1', kind: 'INTERNAL_STANDARD' }],
    }, OWNER);
    const reviewed = reviewCentralKnowledgeVersion(db, ver.id, 'APPROVED', REVIEWER);
    assert.equal(reviewed.state, 'APPROVED');

    // 4. Pilot Trio dry-run output sealed at rest
    provisionPilotTrio(db, { validityDays: 30 }, { owner: OWNER });
    const dry = await executePilotRobotMission(
      db,
      { slotKey: 'commercial', title: 'Encrypted Dry Run', brief: 'فحص المبيعات والهوامش بتشفير حي', mode: 'DRY_RUN' },
      OWNER,
    );
    assert.equal(dry.status, 'COMPLETED');
    const ptOverview = getPilotTrioOverview(db);
    assert.ok(ptOverview.recentRuns[0].summaryAr.includes('فحص جاهزية مجاني'));

    // 5. Verify raw DB columns hold JENAN_ENC_V1 envelopes and zero plaintext sentinels
    const rawOrderDesc = db.prepare('SELECT description FROM orders WHERE id=?').get(created.order.id).description;
    assert.ok(rawOrderDesc.startsWith('JENAN_ENC_V1:'));
    const rawPilotSummary = db.prepare('SELECT summary_ar FROM pilot_trio_runs WHERE id=?').get(dry.id).summary_ar;
    assert.ok(rawPilotSummary.startsWith('JENAN_ENC_V1:'));

    // 6. Fail-closed when key ring is removed
    delete process.env.JENAN_ENCRYPTION_KEYS;
    delete process.env.JENAN_ENCRYPTION_ACTIVE_KEY;
    assert.throws(() => listOrders(db, 'business'), (e) => e instanceof EnvelopeError && e.code === 'KEY_UNAVAILABLE');
    assert.throws(
      () => createOrder(db, 'business', { idempotencyKey: 'enc-ord-blocked', kind: 'TASK', title: 'Blocked', description: 'Must not store plaintext' }),
      (e) => e instanceof EnvelopeError && e.code === 'KEY_UNAVAILABLE',
    );

    db.close();
    const rawSqlite = readFileSync(dbPath);
    assert.equal(rawSqlite.includes(ORDER_SENTINEL), false);
    assert.equal(rawSqlite.includes(RESULT_SENTINEL), false);
    assert.equal(rawSqlite.includes(KNOW_SENTINEL), false);
    assert.equal(rawSqlite.includes(CENTRAL_SENTINEL), false);
  } finally {
    try { db.close(); } catch { /* closed */ }
    if (prevMode === undefined) delete process.env.JENAN_ENCRYPTION;
    else process.env.JENAN_ENCRYPTION = prevMode;
    if (prevKeys === undefined) delete process.env.JENAN_ENCRYPTION_KEYS;
    else process.env.JENAN_ENCRYPTION_KEYS = prevKeys;
    if (prevActive === undefined) delete process.env.JENAN_ENCRYPTION_ACTIVE_KEY;
    else process.env.JENAN_ENCRYPTION_ACTIVE_KEY = prevActive;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
