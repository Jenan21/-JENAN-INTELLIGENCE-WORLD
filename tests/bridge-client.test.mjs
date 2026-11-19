import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.mjs';
import { openStore } from '../src/core.mjs';
import {
  BridgeClientError, createOwnerPortalClient, createWorldBridgeClient,
} from '../src/bridge-client.mjs';

const token = label => label.repeat(64);
const okJson = data => new Response(JSON.stringify(data), {
  status: 200, headers: { 'content-type': 'application/json; charset=utf-8' },
});

test('portal client is read-only and uses only the distinct portal credential', async () => {
  const calls = [];
  const client = createOwnerPortalClient({
    baseUrl: 'http://127.0.0.1:4317/',
    portalToken: token('p'),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return okJson({ components: [], overview: {} });
    },
  });
  assert.deepEqual(Object.keys(client), ['getOverview', 'createSsoTicket']);
  assert.deepEqual(await client.getOverview(), { components: [], overview: {} });
  assert.equal(calls[0].url, 'http://127.0.0.1:4317/api/bridge/owner/overview');
  assert.equal(calls[0].options.headers.authorization, 'Bearer ' + token('p'));
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.body, undefined);

  await client.createSsoTicket({ userId: 'usr-1', role: 'SUPER_ADMIN', email: 'owner@jenanpro.sa' });
  assert.equal(calls[1].url, 'http://127.0.0.1:4317/api/bridge/owner/sso-ticket');
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(calls[1].options.headers.authorization, 'Bearer ' + token('p'));
  assert.equal(JSON.parse(calls[1].options.body).userId, 'usr-1');
});

test('world client uses only fixed orders/results endpoints', async () => {
  const calls = [];
  const client = createWorldBridgeClient({
    baseUrl: 'https://intelligence.internal.example/',
    worldToken: token('w'),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return okJson({});
    },
  });
  assert.deepEqual(Object.keys(client), ['createOrder', 'getOrders', 'getResults']);
  await client.createOrder({ idempotencyKey: 'test-1', kind: 'TASK' });
  await client.getOrders();
  await client.getResults();
  assert.deepEqual(calls.map(c => new URL(c.url).pathname), [
    '/api/bridge/orders', '/api/bridge/orders', '/api/bridge/results',
  ]);
  assert.deepEqual(calls.map(c => c.options.method), ['POST', 'GET', 'GET']);
  assert.ok(calls.every(c => c.options.headers.authorization === 'Bearer ' + token('w')));
  assert.equal(JSON.parse(calls[0].options.body).idempotencyKey, 'test-1');
});

test('forbid non-TLS remote hosts, URL credentials, paths and weak tokens', () => {
  for (const baseUrl of [
    'http://external.example/', 'http://localhost:4317/', 'ftp://127.0.0.1/',
    'https://name:secret@internal.example/', 'https://internal.example/base/',
    'https://internal.example/?secret=1', 'https://internal.example/#fragment',
  ]) {
    assert.throws(() => createOwnerPortalClient({ baseUrl, portalToken: token('p') }), BridgeClientError);
  }
  assert.throws(() => createWorldBridgeClient({
    baseUrl: 'https://internal.example/', worldToken: 'short',
  }), /INVALID_CREDENTIAL/);
  assert.throws(() => createOwnerPortalClient({
    baseUrl: 'https://internal.example/', portalToken: token('p'), timeoutMs: 31_000,
  }), /INVALID_TIMEOUT/);
});

test('errors do not disclose URLs, tokens or server response bodies', async () => {
  const client = createOwnerPortalClient({
    baseUrl: 'https://private.internal.example/',
    portalToken: token('p'),
    fetchImpl: async () => new Response('internal-sensitive-data', { status: 403 }),
  });
  await assert.rejects(client.getOverview(), error => {
    assert.equal(error.code, 'BRIDGE_HTTP_ERROR');
    assert.equal(error.status, 403);
    assert.doesNotMatch(error.message, /internal-sensitive-data|private.internal|pppp/);
    return true;
  });
  const failed = createOwnerPortalClient({
    baseUrl: 'https://private.internal.example/',
    portalToken: token('p'),
    fetchImpl: async () => { throw Error('secret host and network'); },
  });
  await assert.rejects(failed.getOverview(), /BRIDGE_UNAVAILABLE/);
});

test('real localhost bridge enforces world isolation and portal separation', async () => {
  const db = openStore();
  const { server } = createServer({
    db, ownerSecret: token('o'), reviewerSecret: token('r'),
    worldTokensJSON: JSON.stringify({ business: token('b'), market: token('m') }),
    portalSecret: token('p'),
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  try {
    const business = createWorldBridgeClient({ baseUrl, worldToken: token('b') });
    const market = createWorldBridgeClient({ baseUrl, worldToken: token('m') });
    const owner = createOwnerPortalClient({ baseUrl, portalToken: token('p') });
    const created = await business.createOrder({
      idempotencyKey: 'business-task-001', kind: 'TASK',
      title: 'مهمة مبيعات تجريبية', description: 'اختبار ربط آمن', specialization: 'sales',
    });
    assert.equal(created.created, true);
    assert.equal((await business.createOrder({
      idempotencyKey: 'business-task-001', kind: 'TASK',
      title: 'مهمة مبيعات تجريبية', description: 'اختبار ربط آمن', specialization: 'sales',
    })).created, false);
    assert.equal((await business.getOrders()).orders.length, 1);
    assert.equal((await market.getOrders()).orders.length, 0);
    assert.equal((await business.getResults()).results.length, 0);
    const overview = await owner.getOverview();
    assert.equal(overview.overview.orders.SALES_REVIEW, 1);
    assert.equal(overview.components.find(c => c.key === 'bridge').status, 'PROTOTYPE');
    await assert.rejects(createOwnerPortalClient({
      baseUrl, portalToken: token('b'),
    }).getOverview(), e => e.code === 'BRIDGE_HTTP_ERROR' && e.status === 401);
    await assert.rejects(createWorldBridgeClient({
      baseUrl, worldToken: token('p'),
    }).getOrders(), e => e.code === 'BRIDGE_HTTP_ERROR' && e.status === 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});

test('owner portal single-use SSO and two-way navigation lifecycle', async () => {
  const db = openStore();
  const businessAdminUrl = 'https://jenanpro.sa/admin';
  const { server } = createServer({
    db, ownerSecret: token('o'), reviewerSecret: token('r'),
    worldTokensJSON: JSON.stringify({ business: token('b') }),
    portalSecret: token('p'),
    businessAdminUrl,
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  try {
    const portal = createOwnerPortalClient({ baseUrl, portalToken: token('p') });

    // 1. Issuing SSO ticket with SUPER_ADMIN role succeeds
    const ticketRes = await portal.createSsoTicket({
      userId: 'usr-admin-123',
      role: 'SUPER_ADMIN',
      email: 'owner@jenanpro.sa',
    });
    assert.equal(ticketRes.ok, true);
    assert.ok(ticketRes.ticket && ticketRes.ticket.length >= 64);
    assert.equal(ticketRes.expiresInSeconds, 60);
    assert.equal(ticketRes.exchangePath, '/api/owner/sso');

    // 2. Issuing SSO ticket with ordinary ADMIN role is strictly rejected (403)
    await assert.rejects(portal.createSsoTicket({
      userId: 'usr-admin-456',
      role: 'ADMIN',
      email: 'admin@jenanpro.sa',
    }), e => e.code === 'BRIDGE_HTTP_ERROR' && e.status === 403);

    // 3. Issuing SSO ticket with MEMBER role is strictly rejected (403)
    await assert.rejects(portal.createSsoTicket({
      userId: 'usr-member-789',
      role: 'MEMBER',
      email: 'user@example.com',
    }), e => e.code === 'BRIDGE_HTTP_ERROR' && e.status === 403);

    // 4. Issuing SSO ticket with wrong portal secret is rejected (401)
    const badPortal = createOwnerPortalClient({ baseUrl, portalToken: token('b') });
    await assert.rejects(badPortal.createSsoTicket({
      userId: 'usr-admin-123',
      role: 'SUPER_ADMIN',
    }), e => e.code === 'BRIDGE_HTTP_ERROR' && e.status === 401);

    // 5. GET request with ticket in query string is strictly rejected (405) - never allow tickets in URLs!
    const badGetUrl = new URL(`/api/owner/sso?ticket=${ticketRes.ticket}`, baseUrl);
    const getRes = await fetch(badGetUrl);
    assert.equal(getRes.status, 405);

    // 6. Redeeming ticket via POST /api/owner/sso with ticket in body succeeds
    const ssoUrl = new URL('/api/owner/sso', baseUrl);
    const redeemRes = await fetch(ssoUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket: ticketRes.ticket }),
    });
    assert.equal(redeemRes.status, 200);
    const redeemData = await redeemRes.json();
    assert.equal(redeemData.ok, true);
    assert.equal(redeemData.redirect, '/');

    const setCookie = redeemRes.headers.get('set-cookie');
    assert.ok(setCookie && setCookie.includes('jenan_owner='));
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('SameSite=Strict'));

    const cookiePair = setCookie.split(';')[0]; // "jenan_owner=<token>"

    // 7. Replaying the same ticket fails (atomic single-use consumption in SQLite)
    const replayRes = await fetch(ssoUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket: ticketRes.ticket }),
    });
    assert.equal(replayRes.status, 401);

    // 8. Accessing owner admin endpoints with the redeemed persistent session cookie succeeds
    const overviewRes = await fetch(new URL('/api/admin/overview', baseUrl), {
      headers: { cookie: cookiePair },
    });
    assert.equal(overviewRes.status, 200);
    const overviewData = await overviewRes.json();
    assert.ok(overviewData.orders);

    // 9. Reverse navigation back to Business Admin is available and matches configured destination
    const navRes = await fetch(new URL('/api/admin/navigation', baseUrl), {
      headers: { cookie: cookiePair },
    });
    assert.equal(navRes.status, 200);
    const navData = await navRes.json();
    assert.equal(navData.businessAdminUrl, 'https://jenanpro.sa/admin');

    // 10. Logout revokes the session immediately from the database
    const logoutRes = await fetch(new URL('/api/logout', baseUrl), {
      method: 'POST',
      headers: { cookie: cookiePair, origin: baseUrl.replace(/\/$/, '') },
    });
    assert.equal(logoutRes.status, 200);

    // 11. Subsequent access with revoked session is rejected (401)
    const afterLogoutNav = await fetch(new URL('/api/admin/navigation', baseUrl), {
      headers: { cookie: cookiePair },
    });
    assert.equal(afterLogoutNav.status, 401);

    // 12. Contract verification: overview matches expected schema
    const portalOverview = await portal.getOverview();
    assert.equal(portalOverview.name, 'JENAN INTELLIGENCE WORLD');
    assert.ok(portalOverview.overview);
    assert.ok(Array.isArray(portalOverview.components));
    assert.ok(Array.isArray(portalOverview.recentOrders));
    assert.ok(Array.isArray(portalOverview.recentExperiments));
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});
