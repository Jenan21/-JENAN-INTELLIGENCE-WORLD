import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import {
  buildOverpassQuery,
  harvestOpenStreetMapContext,
  resolveLocation,
  resolveSectorFromText,
} from '../src/spatial/osm-open-data-harvester.mjs';
import { auditHtml, resolveGrowthHost, runGrowthSpider } from '../src/growth/growth-seo-spider.mjs';

const PORTAL = 'p'.repeat(64);
const ACTOR = { id: 'owner-sovereign', role: 'SUPER_ADMIN' };

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
function htmlResponse(body, status = 200, type = 'text/html') {
  return new Response(body, { status, headers: { 'content-type': type } });
}
const overpassCounts = (pois, comp, buildings, roads) => ({
  elements: [pois, comp, buildings, roads].map((total, i) => ({ type: 'count', id: i, tags: { total: String(total) } })),
});

const GOOD_PAGE = '<html lang="ar" dir="rtl"><head><title>أدوات PDF مجانية — جنان برو</title>'
  + '<meta name="description" content="حوّل وادمج ملفات PDF مجانًا وبسرعة عبر أدوات جنان برو الآمنة.">'
  + '<link rel="canonical" href="https://tools.jenanpro.sa/pdf"><meta property="og:image" content="https://x/y.png">'
  + '</head><body><h1>أدوات PDF</h1></body></html>';
const BAD_PAGE = '<html><head><meta name="robots" content="noindex"></head><body>no title</body></html>';

function fakeWeb({ overpass = 'ok', indexNowStatus = 202 } = {}) {
  const calls = [];
  const impl = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, method: init.method ?? 'GET' });
    if (u.includes('/api/interpreter')) {
      if (overpass === 'down') return htmlResponse('<?xml version="1.0"?><html>busy</html>', 200, 'text/html');
      return jsonResponse(overpassCounts(240, 31, 1850, 420));
    }
    if (u === 'https://tools.jenanpro.sa/robots.txt') return htmlResponse('User-agent: *\nDisallow: /admin\n', 200, 'text/plain');
    if (u === 'https://tools.jenanpro.sa/sitemap.xml') {
      return htmlResponse('<urlset><url><loc>https://tools.jenanpro.sa/pdf</loc></url><url><loc>https://tools.jenanpro.sa/old</loc></url><url><loc>https://tools.jenanpro.sa/hidden</loc></url><url><loc>https://tools.jenanpro.sa/admin/x</loc></url></urlset>', 200, 'application/xml');
    }
    if (u === 'https://tools.jenanpro.sa/' || u === 'https://tools.jenanpro.sa/pdf') return htmlResponse(GOOD_PAGE);
    if (u === 'https://tools.jenanpro.sa/hidden') return htmlResponse(BAD_PAGE);
    if (u === 'https://tools.jenanpro.sa/old') return htmlResponse('', 404);
    if (u === 'https://tools.jenanpro.sa/indexnow-key.txt') return htmlResponse('abcd1234efgh5678', 200, 'text/plain');
    if (u === 'https://api.indexnow.org/indexnow') return new Response(null, { status: indexNowStatus });
    return htmlResponse('', 404);
  };
  return { impl, calls };
}

test('location, sector and host resolution are deterministic and never invent coordinates', () => {
  assert.equal(resolveLocation({}, 'تقييم موقع تجاري في الرياض').city, 'الرياض');
  assert.equal(resolveLocation({ lat: 21.5, lng: 39.2 }).lat, 21.5);
  assert.equal(resolveLocation({}, 'مهمة بلا مدينة'), null);
  assert.equal(resolveSectorFromText('افتتاح مطعم'), 'food');
  assert.equal(resolveSectorFromText('صيدلية'), 'health');
  assert.equal(resolveGrowthHost('عنكبوت عالم البرمجيات'), 'tools.jenanpro.sa');
  assert.equal(resolveGrowthHost('حلول الأعمال'), 'biz.jenanpro.sa');
  assert.match(buildOverpassQuery({ lat: 24.7, lng: 46.6, radiusMeters: 800, sector: 'food' }), /out count;/);
});

test('OSM harvester returns attributed live counts, caches them, and fails closed when every mirror is down', async () => {
  const db = openStore(':memory:');
  const web = fakeWeb();
  const first = await harvestOpenStreetMapContext(db, { lat: 24.7136, lng: 46.6753, radiusMeters: 800, sector: 'food' }, { fetchImpl: web.impl });
  assert.deepEqual(first.counts, { poisInRadius: 240, competitorsInRadius: 31, buildingsCount: 1850, roadsCount: 420 });
  assert.match(first.attribution, /OpenStreetMap/);
  assert.equal(first.population.available, false, 'population is never fabricated');
  assert.equal(first.cached, false);
  const second = await harvestOpenStreetMapContext(db, { lat: 24.7136, lng: 46.6753, radiusMeters: 800, sector: 'food' }, { fetchImpl: web.impl });
  assert.equal(second.cached, true);
  assert.equal(web.calls.filter((c) => c.url.includes('/api/interpreter')).length, 1, 'cache prevents a second Overpass call');

  const down = fakeWeb({ overpass: 'down' });
  await assert.rejects(
    () => harvestOpenStreetMapContext(openStore(':memory:'), { lat: 21.5, lng: 39.1, radiusMeters: 500, sector: 'retail' }, { fetchImpl: down.impl }),
    /OPEN_DATA_UNAVAILABLE/,
  );
});

test('growth spider audits only Jenan hosts, respects robots.txt, ranks bounties and throttles IndexNow', async () => {
  const db = openStore(':memory:');
  await assert.rejects(() => runGrowthSpider(db, { host: 'example.com' }, { fetchImpl: fakeWeb().impl }), /only crawls Jenan PRO hosts/);
  const web = fakeWeb();
  const crawl = await runGrowthSpider(db, { host: 'tools.jenanpro.sa', submitIndexNow: true }, { fetchImpl: web.impl });
  assert.ok(!web.calls.some((c) => c.url.includes('/admin/')), 'robots.txt Disallow is respected');
  assert.equal(crawl.pagesCrawled, 4);
  assert.ok(crawl.bountyBoard.some((b) => b.code === 'NOINDEX_ON_PUBLIC_PAGE' && b.severity === 'CRITICAL'));
  assert.ok(crawl.bountyBoard.some((b) => b.code === 'NOT_FOUND'));
  assert.equal(crawl.bountyBoard[0].severity, 'CRITICAL', 'highest bounty first');
  assert.equal(crawl.indexNow.submitted, true);
  assert.equal(crawl.indexNow.urlCount, 1, 'only healthy, indexable sitemap URLs are submitted');
  const again = await runGrowthSpider(db, { host: 'tools.jenanpro.sa', submitIndexNow: true }, { fetchImpl: web.impl });
  assert.equal(again.indexNow.reason, 'THROTTLED_24H');
  assert.equal(auditHtml(GOOD_PAGE).h1Count, 1);
});

test('map and growth robot missions use live sources, create reviewable map proposals and feed the Knowledge Center', async () => {
  const storage = mkdtempSync(join(tmpdir(), 'jenan-open-data-'));
  const web = fakeWeb();
  const app = createServer({
    ownerSecret: 'o'.repeat(48), reviewerSecret: 'r'.repeat(48), portalSecret: PORTAL,
    worldTokensJSON: JSON.stringify({ business: 'w'.repeat(48) }), dbPath: ':memory:', ownerUserId: ACTOR.id,
    engineStorageRoot: storage, outboundFetchImpl: web.impl,
  });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const call = async (path, body) => {
    const res = await fetch(`${base}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${PORTAL}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, json: await res.json() };
  };
  try {
    const mapBatch = await call('/api/v1/factory/robots/batch-manufacture', {
      actor: ACTOR, count: 1, world: 'map', specialization: 'map-data-curation-spatial', namePrefix: 'روبوت تطوير الخرائط', enrollInAcademy: true,
    });
    const mapMission = await call('/api/v1/factory/robots/dispatch-intuitive', {
      actor: ACTOR, robotId: mapBatch.json.firstRobotId, directiveAr: 'تقييم ملاءمة افتتاح مطعم في الرياض', targetEntity: 'خريطة جنان برو',
    });
    assert.equal(mapMission.status, 201, JSON.stringify(mapMission.json));
    assert.equal(mapMission.json.executionOutput.dataProvenance, 'OPENSTREETMAP_ODBL_LIVE');
    assert.equal(mapMission.json.executionOutput.openData.counts.competitorsInRadius, 31);
    assert.equal(mapMission.json.executionOutput.location.sector, 'food');
    assert.equal(mapMission.json.knowledgeFeed.provenance, 'OPENSTREETMAP_ODBL_LIVE');
    assert.equal(mapMission.json.knowledgeFeed.status, 'PUBLISHED');
    assert.ok(mapMission.json.mapProposal?.id, 'live open data creates a proposal');
    assert.equal(mapMission.json.mapProposal.status, 'PENDING_REVIEW');

    const proposals = await call('/api/v1/knowledge/map-proposals');
    assert.equal(proposals.json.pending, 1);
    const reviewed = await call('/api/v1/knowledge/map-proposals/review', { actor: ACTOR, proposalId: mapMission.json.mapProposal.id, decision: 'APPROVED' });
    assert.equal(reviewed.json.status, 'APPROVED');
    const twice = await call('/api/v1/knowledge/map-proposals/review', { actor: ACTOR, proposalId: mapMission.json.mapProposal.id, decision: 'REJECTED' });
    assert.equal(twice.status, 409);

    const spiderBatch = await call('/api/v1/factory/robots/batch-manufacture', {
      actor: ACTOR, count: 1, world: 'marketing', specialization: 'growth-seo-spider', namePrefix: 'عنكبوت النمو',
    });
    const spiderMission = await call('/api/v1/factory/robots/dispatch-intuitive', {
      actor: ACTOR, robotId: spiderBatch.json.firstRobotId, directiveAr: 'افحص ظهور عالم البرمجيات في محركات البحث', targetEntity: 'عالم البرمجيات',
    });
    assert.equal(spiderMission.json.intentDomain, 'GROWTH_SPIDER_AND_BOUNTY');
    assert.equal(spiderMission.json.executionOutput.engineExecuted, 'growth-seo-spider-and-bounty-hunter');
    assert.equal(spiderMission.json.executionOutput.host, 'tools.jenanpro.sa');
    assert.equal(spiderMission.json.knowledgeFeed.status, 'PUBLISHED');
    assert.equal(spiderMission.json.knowledgeFeed.domainKey, 'field-growth-search-acquisition');
    assert.equal(spiderMission.json.mapProposal, null, 'growth missions never create map proposals');
  } finally {
    await new Promise((resolve) => app.server.close(resolve));
    rmSync(storage, { recursive: true, force: true });
  }
});
