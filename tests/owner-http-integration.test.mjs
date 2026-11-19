import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from '../src/server.mjs';
import { openStore } from '../src/core.mjs';

const secret = () => randomBytes(32).toString('hex');

/** Runs actual HTTP handlers + in-memory SQLite. No GitHub Actions, deployment or payment. */
test('real loopback owner entry and server-only bridge isolation', { timeout: 15000 }, async () => {
  const db = openStore(':memory:');
  const ownerSecret = secret(), reviewerSecret = secret(), portalSecret = secret();
  const businessKey = secret(), marketKey = secret();
  const { server } = createServer({
    db, ownerSecret, reviewerSecret, portalSecret,
    worldTokensJSON: JSON.stringify({ business: businessKey, market: marketKey }),
    secureCookie: false,
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const base = 'http://127.0.0.1:' + address.port;
    const get = (path, headers = {}) => fetch(base + path, { method: 'GET', headers, redirect: 'error' });
    const send = (path, cookie, body) => fetch(base + path, {
      method: 'POST', redirect: 'error',
      headers: { origin: base, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });

    assert.equal((await get('/api/admin/overview')).status, 401);
    assert.equal((await get('/api/bridge/owner/overview')).status, 401);
    assert.equal((await get('/api/bridge/owner/overview', { authorization: 'Bearer ' + businessKey })).status, 401);
    assert.equal((await get('/api/admin/overview', { authorization: 'Bearer ' + portalSecret })).status, 401);

    const bridge = await get('/api/bridge/owner/overview', { authorization: 'Bearer ' + portalSecret });
    assert.equal(bridge.status, 200);
    const overview = await bridge.json();
    assert.equal(overview.name, 'JENAN INTELLIGENCE WORLD');
    assert.equal(overview.source, 'private-local-engine');
    assert.ok(Array.isArray(overview.components));
    assert.equal(overview.components.find(part => part.key === 'fleet')?.status, 'NOT_BUILT');

    const login = await send('/api/login', null, { secret: ownerSecret });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    const cookie = setCookie.split(';')[0];
    assert.match(cookie, /^jenan_owner=[a-f0-9]{64}$/);
    assert.equal((await get('/api/admin/overview', { cookie })).status, 200);

    assert.equal((await get('/api/bridge/orders', { authorization: 'Bearer ' + businessKey })).status, 200);
    assert.equal((await get('/api/bridge/orders', { authorization: 'Bearer ' + marketKey })).status, 200);
    assert.equal((await get('/api/bridge/orders')).status, 401);

    const logout = await send('/api/logout', cookie, {});
    assert.equal(logout.status, 200);
    assert.equal((await get('/api/admin/overview', { cookie })).status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});
