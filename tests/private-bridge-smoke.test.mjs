import test from 'node:test';
import assert from 'node:assert/strict';
import { verifiedBridgeOrigin, verifyPrivateBridge } from '../scripts/check-private-bridge.mjs';

test('rejects arbitrary network targets and credential-bearing URLs', () => {
  for (const u of [
    'http://example.com/', 'https://example.com/', 'http://user:pass@localhost/',
    'http://localhost:4317/private', 'http://127.0.0.1:4317/?secret=abc',
  ]) assert.throws(() => verifiedBridgeOrigin(u));
  assert.equal(verifiedBridgeOrigin('https://factory.example.com/', 'factory.example.com').origin,
    'https://factory.example.com');
});

test('rejects missing portal credentials before making any requests', async () => {
  let called = false;
  await assert.rejects(verifyPrivateBridge({ portalSecret: '', fetchFn: async () => {
    called = true;
    throw new Error('Network should not be called');
  } }), /JENAN_PORTAL_BRIDGE_SECRET/);
  assert.equal(called, false);
});

test('validates private read-only owner bridge contract and rejects anonymous access', async () => {
  const calls = [];
  const result = await verifyPrivateBridge({
    portalSecret: 'p'.repeat(40),
    fetchFn: async (url, options) => {
      calls.push({ path: new URL(url).pathname, method: options.method, auth: !!options.headers.authorization });
      if (!options.headers.authorization) return { status: 401 };
      return { status: 200, json: async () => ({
        name: 'JENAN INTELLIGENCE WORLD', version: '0.2.0-bridge',
        observedAt: '2026-11-17T03:00:00.000Z', overview: { orders: {} },
        components: [{ key: 'fleet', status: 'NOT_BUILT' }, { key: 'bridge', status: 'PROTOTYPE' }],
      }) };
    },
  });
  assert.equal(result.authorizedRead, true);
  assert.equal(result.factoryOperational, false);
  assert.deepEqual(calls, [
    { path: '/api/bridge/owner/overview', method: 'GET', auth: false },
    { path: '/api/bridge/owner/overview', method: 'GET', auth: true },
  ]);
});

test('fails closed when anonymous request is accepted', async () => {
  await assert.rejects(verifyPrivateBridge({
    portalSecret: 'p'.repeat(40), fetchFn: async () => ({ status: 200 }),
  }), /SECURITY FAILURE/);
});
