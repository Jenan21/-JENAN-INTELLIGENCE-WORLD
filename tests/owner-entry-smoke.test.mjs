import test from 'node:test';
import assert from 'node:assert/strict';
import { localUrl, checkOwnerEntry } from '../scripts/check-owner-entry.mjs';

test('restricts the diagnostic to loopback', () => {
  assert.equal(localUrl('http://127.0.0.1:4317/').hostname, '127.0.0.1');
  for (const value of ['https://example.com/', 'http://10.0.0.1/', 'http://localhost:4317/a', 'http://guest:pwd@localhost/']) {
    assert.throws(() => localUrl(value));
  }
});

test('checks anonymous denial and authenticated owner overview without triggering factory', async () => {
  const calls = [];
  const fetchFn = async (url, options = {}) => {
    const path = new URL(url).pathname;
    calls.push([path, options.method || 'GET']);
    if (path === '/') return { status: 200 };
    if (path === '/api/bridge/owner/overview') return { status: 503 };
    if (path === '/api/login') return {
      status: 200, headers: new Headers({ 'set-cookie': 'jenan_owner=' + 'a'.repeat(64) + '; HttpOnly; SameSite=Strict' }),
    };
    if (path === '/api/logout') return { status: 200 };
    if (path === '/api/admin/overview') return options.headers?.cookie
      ? { status: 200, json: async () => ({ robotBlueprints: 475 }) } : { status: 401 };
    throw new Error('Unexpected request: ' + path);
  };
  const result = await checkOwnerEntry({ baseUrl: 'http://localhost:4317/', ownerSecret: 'x'.repeat(40), fetchFn });
  assert.equal(result.ownerOverview, 'PASS');
  assert.equal(result.remotePortal, 'NOT_TESTED');
  assert.deepEqual(calls, [
    ['/', 'GET'], ['/api/admin/overview', 'GET'], ['/api/bridge/owner/overview', 'GET'],
    ['/api/login', 'POST'], ['/api/admin/overview', 'GET'], ['/api/logout', 'POST'],
  ]);
});


test('uses the local default address when no URL is configured', async () => {
  const visited = [];
  const stub = async (url) => {
    visited.push(String(url));
    return { status: 503 };
  };
  await assert.rejects(
    checkOwnerEntry({ ownerSecret: 'x'.repeat(40), fetchFn: stub }),
    /Local owner page unavailable/,
  );
  assert.deepEqual(visited, ['http://127.0.0.1:4317/']);
});
