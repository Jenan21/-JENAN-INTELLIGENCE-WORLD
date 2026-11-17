#!/usr/bin/env node
/** Read-only, no-Actions bridge smoke test. Never sends task/manufacturing requests. */
import { pathToFileURL } from 'node:url';

export function verifiedBridgeOrigin(input, expectedHost = '') {
  const url = new URL(input);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('A clean private bridge origin is required');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!(url.protocol === 'http:' && loopback) &&
      !(url.protocol === 'https:' && expectedHost && url.hostname === expectedHost)) {
    throw new Error('Only loopback HTTP or explicitly pinned HTTPS hosts are accepted');
  }
  return url;
}

export async function verifyPrivateBridge({
  baseUrl = 'http://127.0.0.1:4317/',
  expectedHost = '',
  portalSecret,
  fetchFn = fetch,
}) {
  const origin = verifiedBridgeOrigin(baseUrl, expectedHost);
  if (typeof portalSecret !== 'string' || portalSecret.length < 32) {
    throw new Error('JENAN_PORTAL_BRIDGE_SECRET must be configured securely (32+ characters)');
  }
  const endpoint = new URL('/api/bridge/owner/overview', origin);
  const request = headers => fetchFn(endpoint, {
    method: 'GET', headers, redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  const anonymous = await request({ accept: 'application/json' });
  if (anonymous.status !== 401) throw new Error('SECURITY FAILURE: anonymous portal request not rejected');
  const response = await request({ accept: 'application/json', authorization: `Bearer ${portalSecret}` });
  if (response.status !== 200) throw new Error(`Portal bridge response was HTTP ${response.status}`);
  const data = await response.json();
  if (data?.name !== 'JENAN INTELLIGENCE WORLD' ||
      !Array.isArray(data.components) || !data.overview ||
      !Number.isFinite(Date.parse(data.observedAt))) {
    throw new Error('Unexpected owner overview contract');
  }
  return Object.freeze({ anonymousDenied: true, authorizedRead: true,
    backendVersion: String(data.version ?? 'unknown'),
    componentsReported: data.components.length,
    factoryOperational: data.components.some(x => x.key === 'fleet' && x.status === 'OPERATIONAL'),
    note: 'Read-only diagnostic; does not verify frontend login or manufacture',
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  verifyPrivateBridge({
    baseUrl: process.env.JENAN_PRIVATE_BRIDGE_URL,
    expectedHost: process.env.JENAN_PRIVATE_BRIDGE_EXPECTED_HOST,
    portalSecret: process.env.JENAN_PORTAL_BRIDGE_SECRET,
  }).then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(error => { console.error('Private bridge check failed:', error.message); process.exitCode = 1; });
}
