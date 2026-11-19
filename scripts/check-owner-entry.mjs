#!/usr/bin/env node
/**
 * Owner dashboard loopback smoke check.
 * Read-only except login/logout of this diagnostic session.
 * Does not start any robot, model, manufacture, or paid operation.
 */
import { pathToFileURL } from 'node:url';

export function localUrl(input) {
  const url = new URL(input);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('Diagnostic URL must be a loopback-only HTTP origin');
  }
  return url;
}

export async function checkOwnerEntry({ baseUrl = 'http://127.0.0.1:4317/', ownerSecret, fetchFn = fetch }) {
  const base = localUrl(baseUrl);
  if (!ownerSecret || ownerSecret.length < 32) throw new Error('Set JENAN_OWNER_SECRET in the process environment');
  const call = (path, extra = {}) => fetchFn(new URL(path, base), { redirect: 'manual', ...extra });
  const landing = await call('/');
  if (landing.status !== 200) throw new Error('Local owner page unavailable');
  const anonymous = await call('/api/admin/overview');
  if (anonymous.status !== 401) throw new Error('Anonymous owner API was not denied');
  const portal = await call('/api/bridge/owner/overview');
  if (![401, 503].includes(portal.status)) throw new Error('Anonymous portal bridge was not denied');
  const auth = await call('/api/login', {
    method: 'POST', headers: { origin: base.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ secret: ownerSecret }),
  });
  if (auth.status !== 200) throw new Error('Owner login failed');
  const setCookie = auth.headers.get('set-cookie') || '';
  const cookie = setCookie.split(';')[0];
  if (!/^jenan_owner=[a-f0-9]{64}$/.test(cookie) || !/HttpOnly/i.test(setCookie) ||
      !/SameSite=Strict/i.test(setCookie)) throw new Error('Owner session cookie is invalid');
  try {
    const overview = await call('/api/admin/overview', { headers: { cookie } });
    if (overview.status !== 200) throw new Error('Owner overview denied after login');
    const data = await overview.json();
    if (!data || typeof data.robotBlueprints !== 'number') throw new Error('Unexpected overview payload');
    return { localDashboard: 'PASS', anonymousAccessBlocked: 'PASS',
      ownerLogin: 'PASS', ownerOverview: 'PASS', anonymousPortalBlocked: 'PASS',
      remotePortal: 'NOT_TESTED', executableFactory: 'NOT_TESTED' };
  } finally {
    await call('/api/logout', { method: 'POST', headers: { cookie, origin: base.origin, 'content-type': 'application/json' }, body: '{}' });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkOwnerEntry({ baseUrl: process.env.JENAN_LOCAL_URL || 'http://127.0.0.1:4317/', ownerSecret: process.env.JENAN_OWNER_SECRET })
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(error => { console.error('Owner entry check failed:', error.message); process.exitCode = 1; });
}
