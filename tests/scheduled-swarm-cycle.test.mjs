import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  getScheduledSwarmCycleHistory,
  resolveCycleRotation,
  runScheduledSwarmCycle,
} from '../src/swarms/scheduled-swarm-cycle.mjs';
import { listMapProposals } from '../src/spatial/map-data-proposals.mjs';
import { getKnowledgeCenterFeedSummary } from '../src/knowledge/mission-knowledge-feed.mjs';

const OWNER = Object.freeze({ id: 'owner-sovereign', role: 'SUPER_ADMIN' });

function makeMockFetch({ failHost = null, failOverpass = false } = {}) {
  return async (url) => {
    const s = String(url);
    if (s.includes('overpass') || s.includes('osm')) {
      if (failOverpass) throw new Error('Overpass timeout');
      return new Response(
        JSON.stringify({
          elements: [
            { type: 'count', tags: { total: '142' } },
            { type: 'count', tags: { total: '28' } },
            { type: 'count', tags: { total: '910' } },
            { type: 'count', tags: { total: '84' } },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (s.includes('api.indexnow.org')) {
      return new Response('', { status: 200 });
    }
    if (failHost && s.includes(failHost)) {
      return new Response('Internal Server Error', { status: 500 });
    }
    if (s.endsWith('/robots.txt')) {
      return new Response('User-agent: *\nAllow: /\n', { status: 200 });
    }
    if (s.endsWith('/sitemap.xml')) {
      const origin = new URL(s).origin;
      return new Response(
        `<?xml version="1.0"?><urlset><url><loc>${origin}/</loc></url></urlset>`,
        { status: 200, headers: { 'content-type': 'application/xml' } },
      );
    }
    if (s.endsWith('/indexnow-key.txt')) {
      return new Response('jenanpro-public-indexnow-key-2026', { status: 200 });
    }
    return new Response(
      `<html lang="ar" dir="rtl"><head><title>جنان برو — منصة ذكية</title><meta name="description" content="منصة جنان برو لحلول الأعمال والبرمجيات والخرائط الذكية في المملكة العربية السعودية."/><link rel="canonical" href="${s}"/><meta property="og:title" content="جنان برو"/><meta property="og:image" content="https://jenanpro.sa/og.png"/></head><body><h1>جنان برو</h1></body></html>`,
      { status: 200, headers: { 'content-type': 'text/html' } },
    );
  };
}

test('runScheduledSwarmCycle executes external + internal missions at 0.00 SAR, rotates cities, feeds knowledge and map proposals', async () => {
  const db = new DatabaseSync(':memory:');
  const fetchImpl = makeMockFetch();

  const cycle1 = await runScheduledSwarmCycle(
    db,
    {
      triggerSource: 'GITHUB_ACTIONS_CRON',
      hosts: ['tools.jenanpro.sa', 'biz.jenanpro.sa'],
      maxPagesPerHost: 4,
      submitIndexNow: true,
    },
    OWNER,
    { outboundFetchImpl: fetchImpl },
  );

  assert.equal(cycle1.cycleNumber, 1);
  assert.equal(cycle1.triggerSource, 'GITHUB_ACTIONS_CRON');
  assert.equal(cycle1.status, 'COMPLETED');
  assert.equal(cycle1.costSar, '0.00');
  // 2 external growth hosts + 1 OSM harvester + 1 acquisition brief + 1 maintenance + 1 supervision = 6 missions
  assert.equal(cycle1.missionsTotal, 6);
  assert.equal(cycle1.missionsSucceeded, 6);
  assert.equal(cycle1.missionsFailed, 0);
  assert.equal(cycle1.indexNowSubmitted, 2);
  assert.equal(cycle1.mapProposalsCreated, 1);
  assert.ok(cycle1.knowledgePublished >= 4);

  const proposals = listMapProposals(db, { limit: 10 });
  assert.equal(proposals.items.length, 1);
  assert.equal(proposals.items[0].status, 'PENDING_REVIEW');

  const kc = getKnowledgeCenterFeedSummary(db, { limit: 10 });
  assert.ok(kc.published >= 4);

  // Cycle 2 rotates cleanly to a different Saudi city, sector, and marketing target
  const r1 = resolveCycleRotation(1);
  const r2 = resolveCycleRotation(2);
  assert.notEqual(r1.city, r2.city);
  assert.notEqual(r1.sector, r2.sector);
  assert.notEqual(r1.marketingTarget.world, r2.marketingTarget.world);

  const cycle2 = await runScheduledSwarmCycle(
    db,
    {
      triggerSource: 'OWNER_MANUAL',
      hosts: ['jenanpro.sa'],
      maxPagesPerHost: 3,
      submitIndexNow: false,
    },
    OWNER,
    { outboundFetchImpl: fetchImpl },
  );
  assert.equal(cycle2.cycleNumber, 2);
  assert.equal(cycle2.rotation.city, r2.city);

  const history = getScheduledSwarmCycleHistory(db, { limit: 10 });
  assert.equal(history.totalCycles, 2);
  assert.equal(history.cycles.length, 2);
  assert.equal(history.cycles[0].cycleNumber, 2);
  assert.equal(history.nextCycleNumber, 3);
});

test('runScheduledSwarmCycle isolates external errors and rejects non-owner actors', async () => {
  const db = new DatabaseSync(':memory:');
  await assert.rejects(
    () => runScheduledSwarmCycle(db, {}, { id: 'viewer', role: 'VIEWER' }),
    /SUPER_ADMIN/,
  );

  // Even if Overpass times out, the rest of the cycle still completes cleanly without fabricating map proposals
  const cycle = await runScheduledSwarmCycle(
    db,
    {
      triggerSource: 'GITHUB_ACTIONS_CRON',
      hosts: ['tools.jenanpro.sa'],
      maxPagesPerHost: 2,
      submitIndexNow: false,
    },
    OWNER,
    { outboundFetchImpl: makeMockFetch({ failOverpass: true }) },
  );
  assert.equal(cycle.costSar, '0.00');
  assert.equal(cycle.mapProposalsCreated, 0);
  assert.ok(cycle.missionsSucceeded >= 4);
});
