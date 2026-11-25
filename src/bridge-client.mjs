/**
 * Server-to-server bridge clients for JENAN PRO worlds.
 *
 * Never import these clients into browser bundles, Client Components or NEXT_PUBLIC
 * configuration. These factories do not authenticate a human owner; the calling
 * BFF must perform its own owner/session authorization first.
 */
export class BridgeClientError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = 'BridgeClientError';
    this.code = code;
    this.status = status;
  }
}

function validateEndpoint(value) {
  if (typeof value !== 'string' || !value.trim()) throw new BridgeClientError('INVALID_BASE_URL');
  let url;
  try { url = new URL(value); } catch { throw new BridgeClientError('INVALID_BASE_URL'); }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new BridgeClientError('INVALID_BASE_URL');
  }
  // Plain HTTP is allowed solely for literal loopback development, never remote hosts.
  const loopback = url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new BridgeClientError('HTTPS_REQUIRED');
  }
  return url.origin;
}

function validateSecret(value) {
  if (typeof value !== 'string' || value.length < 32 ||
      /replace-with|example/i.test(value) || /[\r\n]/.test(value)) {
    throw new BridgeClientError('INVALID_CREDENTIAL');
  }
  return value;
}

function makeTransport({ baseUrl, token, fetchImpl = globalThis.fetch, timeoutMs = 5000 }) {
  const origin = validateEndpoint(baseUrl);
  const credential = validateSecret(token);
  if (typeof fetchImpl !== 'function') throw new BridgeClientError('FETCH_UNAVAILABLE');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000) {
    throw new BridgeClientError('INVALID_TIMEOUT');
  }
  return async function request(method, path, payload) {
    const headers = { accept: 'application/json', authorization: 'Bearer ' + credential };
    let body;
    if (payload !== undefined) {
      if (method !== 'POST' || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new BridgeClientError('INVALID_PAYLOAD');
      }
      body = JSON.stringify(payload);
      if (Buffer.byteLength(body) > 100_000) throw new BridgeClientError('PAYLOAD_TOO_LARGE');
      headers['content-type'] = 'application/json';
    }
    let response;
    try {
      response = await fetchImpl(origin + path, {
        method, headers, body, redirect: 'error', cache: 'no-store',
        credentials: 'omit', signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      // Do not leak URLs, credentials, request bodies, or internal network details.
      throw new BridgeClientError('BRIDGE_UNAVAILABLE');
    }
    if (!response?.ok) throw new BridgeClientError('BRIDGE_HTTP_ERROR', response?.status || 0);
    if (!/^application\/json(?:\s*;|$)/i.test(response.headers?.get('content-type') || '')) {
      throw new BridgeClientError('UNEXPECTED_RESPONSE');
    }
    let raw;
    try { raw = await response.text(); } catch { throw new BridgeClientError('UNEXPECTED_RESPONSE'); }
    if (Buffer.byteLength(raw) > 512_000) throw new BridgeClientError('RESPONSE_TOO_LARGE');
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new BridgeClientError('UNEXPECTED_RESPONSE'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BridgeClientError('UNEXPECTED_RESPONSE');
    }
    return parsed;
  };
}

/** Requires a server-only, separate portal credential. Read-only by design, plus single-use owner SSO ticket issuance. */
export function createOwnerPortalClient({ baseUrl, portalToken, fetchImpl, timeoutMs } = {}) {
  const request = makeTransport({ baseUrl, token: portalToken, fetchImpl, timeoutMs });
  return Object.freeze({
    getOverview: () => request('GET', '/api/bridge/owner/overview'),
    createSsoTicket: (payload) => request('POST', '/api/bridge/owner/sso-ticket', payload),
  });
}

/** Owner-only server-to-server client for irreversible owner password vault operations. */
export function createOwnerPasswordVaultClient({ baseUrl, portalToken, fetchImpl, timeoutMs } = {}) {
  const request = makeTransport({ baseUrl, token: portalToken, fetchImpl, timeoutMs });
  return Object.freeze({
    getStatus: () => request('GET', '/api/bridge/owner/password/status'),
    setPassword: (payload) => request('POST', '/api/bridge/owner/password/set', payload),
    verifyPassword: (payload) => request('POST', '/api/bridge/owner/password/verify', payload),
  });
}

/** Owner-only server-to-server client for governed Pilot Trio production, budget controls, and mission runs. */
export function createPilotTrioPortalClient({ baseUrl, portalToken, fetchImpl, timeoutMs = 28_000 } = {}) {
  const request = makeTransport({ baseUrl, token: portalToken, fetchImpl, timeoutMs });
  return Object.freeze({
    getStatus: () => request('GET', '/api/bridge/owner/pilot-trio'),
    provision: (payload) => request('POST', '/api/bridge/owner/pilot-trio/provision', payload),
    enterCenter: (payload) => request('POST', '/api/bridge/owner/pilot-trio/enter-center', payload),
    authorizeLaunch: (payload) => request('POST', '/api/bridge/owner/pilot-trio/launch', payload),
    revokeLaunch: (payload) => request('POST', '/api/bridge/owner/pilot-trio/revoke-launch', payload),
    updateControls: (payload) => request('POST', '/api/bridge/owner/pilot-trio/controls', payload),
    setRobotState: (payload) => request('POST', '/api/bridge/owner/pilot-trio/robot-state', payload),
    executeMission: (payload) => request('POST', '/api/bridge/owner/pilot-trio/execute', payload),
    getCreativeCatalog: () => request('GET', '/api/bridge/owner/creative/catalog'),
    generateCreativePack: (payload) => request('POST', '/api/bridge/owner/creative/generate', payload),
    getAcademyClassifications: () => request('GET', '/api/bridge/owner/academy/classifications'),
    getAcademyClassificationDetail: (key) => request('GET', `/api/bridge/owner/academy/classifications/${encodeURIComponent(key)}`),
    matchAcademyClassification: (payload) => request('POST', '/api/bridge/owner/academy/classifications/match', payload),
    seedAdvertisingAcademy: (payload) => request('POST', '/api/bridge/owner/academy/classifications/advertising_marketing/seed', payload),
    enrollAdvertisingRobot: (payload) => request('POST', '/api/bridge/owner/academy/classifications/advertising_marketing/enroll', payload),
  });
}

/** Requires the unique credential of one world. It cannot read other worlds. */
export function createWorldBridgeClient({ baseUrl, worldToken, fetchImpl, timeoutMs } = {}) {
  const request = makeTransport({ baseUrl, token: worldToken, fetchImpl, timeoutMs });
  return Object.freeze({
    createOrder: order => request('POST', '/api/bridge/orders', order),
    getOrders: () => request('GET', '/api/bridge/orders'),
    getResults: () => request('GET', '/api/bridge/results'),
  });
}
