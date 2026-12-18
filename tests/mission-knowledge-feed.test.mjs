import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../src/server.mjs';
import { classifyIntuitiveIntent } from '../src/workers/portable-intuitive-robot-runner.mjs';

const PORTAL = 'p'.repeat(64);
const ACTOR = { id: 'owner-sovereign', role: 'SUPER_ADMIN' };

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

async function call(base, path, body) {
  const res = await fetch(`${base}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${PORTAL}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, json: await res.json() };
}

test('intent classification follows the robot specialization first and no longer mis-reads latin substrings', () => {
  assert.equal(classifyIntuitiveIntent('تنفيذ مهمة تخصصية فورية', 'site-suitability-and-catchment'), 'SPATIAL_AND_MAP_INTELLIGENCE');
  assert.equal(classifyIntuitiveIntent('أي مهمة', 'advertising-marketing'), 'MARKETING_AND_ACQUISITION');
  assert.equal(classifyIntuitiveIntent('حملة جذب متابعين على منصات التواصل', ''), 'MARKETING_AND_ACQUISITION');
  assert.equal(classifyIntuitiveIntent('فحص أمني وصيانة الكود', ''), 'SECURITY_AND_MAINTENANCE');
  assert.equal(classifyIntuitiveIntent('خطة تشغيلية عامة', ''), 'STRATEGIC_OPERATIONS_AND_EXECUTION');
});

test('batch manufacturing + missions feed the Knowledge Center through an independent curator gate', async () => {
  const storage = mkdtempSync(join(tmpdir(), 'jenan-feed-'));
  const app = createServer({
    ownerSecret: 'o'.repeat(48),
    reviewerSecret: 'r'.repeat(48),
    portalSecret: PORTAL,
    worldTokensJSON: JSON.stringify({ business: 'w'.repeat(48) }),
    dbPath: ':memory:',
    ownerUserId: ACTOR.id,
    engineStorageRoot: storage,
  });
  const base = await listen(app.server);
  try {
    const batch = await call(base, '/api/v1/factory/robots/batch-manufacture', {
      actor: ACTOR, count: 5, world: 'marketing', specialization: 'advertising-marketing',
      team: 'marketing', namePrefix: 'روبوت جذب المستخدمين', mission: 'جذب المستخدمين للعوالم عبر منصات التواصل',
      enrollInAcademy: true,
    });
    assert.equal(batch.status, 201, JSON.stringify(batch.json));
    assert.equal(batch.json.produced, 5);
    assert.equal(batch.json.enrolledInAcademy, 5);
    assert.equal(batch.json.costSar, '0.00');

    const tooMany = await call(base, '/api/v1/factory/robots/batch-manufacture', {
      actor: ACTOR, count: 101, world: 'marketing', specialization: 'advertising-marketing',
    });
    assert.equal(tooMany.status, 400);

    const directive = 'إعداد حملة جذب مستخدمين لعالم حلول الأعمال على منصات التواصل';
    const first = await call(base, '/api/v1/factory/robots/dispatch-intuitive', {
      actor: ACTOR, robotId: batch.json.firstRobotId, directiveAr: directive, targetEntity: 'عالم حلول الأعمال',
    });
    assert.equal(first.status, 201, JSON.stringify(first.json));
    assert.equal(first.json.status, 'COMPLETED');
    assert.equal(first.json.intentDomain, 'MARKETING_AND_ACQUISITION');
    assert.equal(first.json.knowledgeFeed.ok, true, JSON.stringify(first.json.knowledgeFeed));
    assert.equal(first.json.knowledgeFeed.status, 'PUBLISHED');
    assert.equal(first.json.knowledgeFeed.domainKey, 'field-marketing-acquisition');
    assert.ok(first.json.knowledgeFeed.reputation, 'enrolled robots get reputation updates');

    const duplicate = await call(base, '/api/v1/factory/robots/dispatch-intuitive', {
      actor: ACTOR, robotId: batch.json.firstRobotId, directiveAr: directive, targetEntity: 'عالم حلول الأعمال',
    });
    assert.equal(duplicate.json.knowledgeFeed.status, 'REJECTED');
    assert.equal(duplicate.json.knowledgeFeed.curatorReason, 'DUPLICATE_LESSON_ALREADY_PUBLISHED');

    const mapBatch = await call(base, '/api/v1/factory/robots/batch-manufacture', {
      actor: ACTOR, count: 1, world: 'map', specialization: 'site-suitability-and-catchment', team: 'spatial-maps',
      namePrefix: 'روبوت تطوير الخرائط',
    });
    const mapMission = await call(base, '/api/v1/factory/robots/dispatch-intuitive', {
      actor: ACTOR, robotId: mapBatch.json.firstRobotId, directiveAr: 'تقييم ملاءمة موقع تجاري', targetEntity: 'خريطة جنان برو',
    });
    assert.equal(mapMission.json.intentDomain, 'SPATIAL_AND_MAP_INTELLIGENCE');
    assert.equal(mapMission.json.knowledgeFeed.provenance, 'MODELED_DEFAULT_INPUTS', 'modeled inputs are never labelled as field data');

    const summary = await call(base, '/api/v1/knowledge/feed-summary');
    assert.equal(summary.status, 200);
    assert.ok(summary.json.published >= 2);
    assert.ok(summary.json.rejected >= 1);
    assert.equal(summary.json.pending, 0, 'the curator leaves nothing silently pending');
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
    rmSync(storage, { recursive: true, force: true });
  }
});
