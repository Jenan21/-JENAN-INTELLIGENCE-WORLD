/**
 * Pre-start secret-manager & environment audit for JENAN Intelligence World Factory.
 * Reads ONLY process.env, NEVER prints secret values, and NEVER loads .env from Git.
 * Exit code 0 = all checks passed; exit code 1 = fail-closed configuration error.
 */
import { createHash } from 'node:crypto';
import { isAbsolute, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFactoryEncryptionConfig } from '../src/security/encryption-policy.mjs';

const PLACEHOLDER = /replace-with|example|changeme|dummy|test-secret/i;
const VALID_WORLD = /^[a-z][a-z0-9_-]{1,69}$/;
const VALID_BEARER = /^[!-~]{48,512}$/;
const VALID_OP = /^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$/;

const digest = (value) => createHash('sha256').update(value, 'utf8').digest('hex');

export function auditProductionEnvironment(env = process.env) {
  const checks = [];
  const secretFingerprints = new Map();
  const add = (id, ok, detail) => checks.push({ id, ok: Boolean(ok), detail });

  const checkSecret = (name, minLen, { asciiBearer = false } = {}) => {
    const val = env[name];
    if (typeof val !== 'string' || val.length < minLen || PLACEHOLDER.test(val)) {
      add(`secret:${name}`, false, `Missing, placeholder, or shorter than ${minLen} chars`);
      return;
    }
    if (asciiBearer && !VALID_BEARER.test(val)) {
      add(`secret:${name}`, false, 'Must be 48-512 printable ASCII characters');
      return;
    }
    const fp = digest(val);
    if (secretFingerprints.has(fp)) {
      add(`secret:${name}`, false, `Duplicates another secret (${secretFingerprints.get(fp)})`);
      return;
    }
    secretFingerprints.set(fp, name);
    add(`secret:${name}`, true, 'Present, valid length, and distinct');
  };

  add('mode:NODE_ENV', env.NODE_ENV === 'production', env.NODE_ENV === 'production' ? 'production' : 'Must be production');
  add('lock:JENAN_PRELAUNCH_LOCK', env.JENAN_PRELAUNCH_LOCK === '1', env.JENAN_PRELAUNCH_LOCK === '1' ? 'PREPARATION_LOCKED active' : 'Must remain 1 until all 14 gates pass and owner approves');
  add('https:JENAN_REQUIRE_HTTPS', env.JENAN_REQUIRE_HTTPS === '1', env.JENAN_REQUIRE_HTTPS === '1' ? 'Secure cookies/HTTPS enforced' : 'Must be 1 behind TLS reverse proxy');

  const bindHost = env.JENAN_BIND_HOST ?? '127.0.0.1';
  add('network:JENAN_BIND_HOST', ['127.0.0.1', '::1'].includes(bindHost), ['127.0.0.1', '::1'].includes(bindHost) ? `Loopback only (${bindHost})` : 'Refused: must be 127.0.0.1 or ::1');

  const port = Number(env.JENAN_PORT ?? 4317);
  add('network:JENAN_PORT', Number.isInteger(port) && port >= 1024 && port <= 65535, Number.isInteger(port) ? `Valid port ${port}` : 'Invalid port');

  const factoryPath = env.JENAN_DB_PATH?.trim() ?? '';
  const immunityPath = env.JENAN_IMMUNITY_DB_PATH?.trim() ?? '';
  const pathSafe = (p) => Boolean(p && p !== ':memory:' && isAbsolute(p) && !resolve(p).split(sep).includes('public') && !resolve(p).split(sep).includes('.next'));
  add('storage:JENAN_DB_PATH', pathSafe(factoryPath), pathSafe(factoryPath) ? 'Absolute private path' : 'Must be absolute private non-public path');
  add('storage:JENAN_IMMUNITY_DB_PATH', pathSafe(immunityPath), pathSafe(immunityPath) ? 'Absolute private path' : 'Must be absolute private non-public path');
  add('storage:separate_volumes', pathSafe(factoryPath) && pathSafe(immunityPath) && resolve(factoryPath) !== resolve(immunityPath),
    resolve(factoryPath || 'a') !== resolve(immunityPath || 'b') ? 'Factory and immunity paths are separate' : 'Factory and immunity DB paths must not overlap');

  checkSecret('JENAN_OWNER_SECRET', 32);
  checkSecret('JENAN_REVIEWER_SECRET', 32);
  checkSecret('JENAN_PORTAL_BRIDGE_SECRET', 48, { asciiBearer: true });
  checkSecret('JENAN_IMMUNITY_OWNER_CONTROL_SECRET', 48);
  checkSecret('JENAN_IMMUNITY_MONITOR_CONTROL_SECRET', 48);
  checkSecret('JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET', 48);

  const ids = [
    ['JENAN_INTELLIGENCE_OWNER_USER_ID', env.JENAN_INTELLIGENCE_OWNER_USER_ID?.trim() ?? ''],
    ['JENAN_IMMUNITY_MONITOR_ID', env.JENAN_IMMUNITY_MONITOR_ID?.trim() ?? ''],
    ['JENAN_IMMUNITY_REVIEWER_ID', env.JENAN_IMMUNITY_REVIEWER_ID?.trim() ?? ''],
  ];
  const validIds = ids.every(([, v]) => v.length >= 3 && !PLACEHOLDER.test(v));
  const distinctIds = new Set(ids.map(([, v]) => v)).size === ids.length;
  add('authority:distinct_control_ids', validIds && distinctIds, validIds && distinctIds ? 'All 3 control-plane identities present and distinct' : 'All 3 control-plane IDs must be set, non-placeholder, and distinct');

  let worldNames = [];
  try {
    const parsed = JSON.parse(env.JENAN_WORLD_TOKENS_JSON ?? '');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Object.keys(parsed).length) throw new Error('Empty');
    for (const [w, tok] of Object.entries(parsed)) {
      if (!VALID_WORLD.test(w)) throw new Error(`Invalid world id: ${w}`);
      if (typeof tok !== 'string' || !VALID_BEARER.test(tok) || PLACEHOLDER.test(tok)) throw new Error(`Invalid token for world: ${w}`);
      const fp = digest(tok);
      if (secretFingerprints.has(fp)) throw new Error(`World token for ${w} duplicates ${secretFingerprints.get(fp)}`);
      secretFingerprints.set(fp, `world:${w}`);
      worldNames.push(w);
    }
    add('worlds:JENAN_WORLD_TOKENS_JSON', true, `${worldNames.length} distinct world credential(s) validated`);
  } catch (e) {
    add('worlds:JENAN_WORLD_TOKENS_JSON', false, e.message || 'Invalid JSON');
  }

  try {
    const perms = JSON.parse(env.JENAN_WORLD_PERMISSIONS_JSON ?? '');
    if (!perms || typeof perms !== 'object' || Array.isArray(perms) || !Object.keys(perms).length) throw new Error('Empty');
    for (const [w, cfg] of Object.entries(perms)) {
      if (!VALID_WORLD.test(w) || !cfg || !Array.isArray(cfg.operations) || cfg.operations.some((o) => typeof o !== 'string' || !VALID_OP.test(o))) {
        throw new Error(`Invalid permissions entry for ${w}`);
      }
    }
    const missing = worldNames.filter((w) => !(w in perms));
    if (missing.length) throw new Error(`Missing permissions for worlds: ${missing.join(', ')}`);
    add('worlds:JENAN_WORLD_PERMISSIONS_JSON', true, `Permissions validated for ${Object.keys(perms).length} world(s)`);
  } catch (e) {
    add('worlds:JENAN_WORLD_PERMISSIONS_JSON', false, e.message || 'Invalid JSON');
  }

  const enc = readFactoryEncryptionConfig(env);
  add('encryption:JENAN_ENCRYPTION', enc.writes !== 'blocked', `mode=${enc.mode}, writes=${enc.writes}, problem=${enc.problem ?? 'none'}`);

  const passed = checks.filter((c) => c.ok).length;
  return {
    ok: passed === checks.length,
    passed,
    total: checks.length,
    checks,
    note: 'Secret values are never printed or logged.',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = auditProductionEnvironment(process.env);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
