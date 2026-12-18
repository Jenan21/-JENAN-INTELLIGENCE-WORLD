import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { restoreDurableState } from '../src/persistence/durable-state.mjs';

fs.mkdirSync('/tmp/jenan-data', { recursive: true, mode: 0o700 });
try { fs.chmodSync('/tmp/jenan-data', 0o700); } catch { /* non-POSIX */ }

const derive64 = (seed, label) =>
  crypto.createHash('sha256').update(`${label}:${seed}`).digest('hex');

const ownerSeed = process.env.JENAN_OWNER_SECRET || '';
const reviewerSeed = process.env.JENAN_REVIEWER_SECRET || '';
const vaultSeed = process.env.JENAN_VAULT_MASTER_KEY || ownerSeed;
const bizToken = process.env.JENAN_WORLD_TOKEN_BUSINESS || '';
const swToken = process.env.JENAN_WORLD_TOKEN_SOFTWARE || '';
const mapToken = process.env.JENAN_WORLD_TOKEN_MAP || '';

const deriveEncryptionKeysJson = () => {
  if (process.env.JENAN_ENCRYPTION_KEYS) return process.env.JENAN_ENCRYPTION_KEYS;
  if (!vaultSeed) return undefined;
  const keyB64 = crypto.createHash('sha256').update(`jenan-record-enc-k1:${vaultSeed}`).digest('base64');
  return JSON.stringify({ k1: keyB64 });
};

const deriveWorldTokens = () => {
  if (process.env.JENAN_WORLD_TOKENS_JSON) return process.env.JENAN_WORLD_TOKENS_JSON;
  const tokens = { business: derive64(bizToken, 'world-business') };
  if (swToken) tokens.software = derive64(swToken, 'world-software');
  if (mapToken) tokens.map = derive64(mapToken, 'world-map');
  return JSON.stringify(tokens);
};

const WORLD_DEFAULT_OPS = Object.freeze([
  'orders:create',
  'orders:read',
  'results:read',
  'engines:catalog',
  'engines:execute',
  'engines:read',
]);

const encryptionKeysJson = deriveEncryptionKeysJson();

const env = {
  ...process.env,
  NODE_ENV: 'production',
  JENAN_ALLOW_CLOUD_BIND: '1',
  JENAN_BIND_HOST: '0.0.0.0',
  JENAN_DB_PATH: '/tmp/jenan-data/jenan-intelligence.sqlite',
  JENAN_IMMUNITY_DB_PATH: '/tmp/jenan-data/jenan-immunity.sqlite',
  JENAN_INTELLIGENCE_OWNER_USER_ID: process.env.JENAN_INTELLIGENCE_OWNER_USER_ID || 'owner-sovereign',
  JENAN_IMMUNITY_MONITOR_ID: process.env.JENAN_IMMUNITY_MONITOR_ID || 'monitor-sovereign',
  JENAN_IMMUNITY_REVIEWER_ID: process.env.JENAN_IMMUNITY_REVIEWER_ID || 'reviewer-sovereign',
  JENAN_IMMUNITY_OWNER_CONTROL_SECRET:
    process.env.JENAN_IMMUNITY_OWNER_CONTROL_SECRET || derive64(ownerSeed, 'immunity-owner'),
  JENAN_IMMUNITY_MONITOR_CONTROL_SECRET:
    process.env.JENAN_IMMUNITY_MONITOR_CONTROL_SECRET || derive64(ownerSeed + reviewerSeed, 'immunity-monitor'),
  JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET:
    process.env.JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET || derive64(reviewerSeed, 'immunity-reviewer'),
  ...(encryptionKeysJson
    ? {
        JENAN_ENCRYPTION: process.env.JENAN_ENCRYPTION ?? 'on',
        JENAN_ENCRYPTION_KEYS: encryptionKeysJson,
        JENAN_ENCRYPTION_ACTIVE_KEY: process.env.JENAN_ENCRYPTION_ACTIVE_KEY ?? 'k1',
      }
    : {}),
  JENAN_WORLD_TOKENS_JSON: deriveWorldTokens(),
  JENAN_WORLD_PERMISSIONS_JSON:
    process.env.JENAN_WORLD_PERMISSIONS_JSON ||
    JSON.stringify({
      business: { operations: WORLD_DEFAULT_OPS },
      ...(swToken ? { software: { operations: WORLD_DEFAULT_OPS } } : {}),
      ...(mapToken ? { map: { operations: WORLD_DEFAULT_OPS } } : {}),
    }),
  // This host's disk is ephemeral: re-establish the zero-cost base on every boot and keep the 24/7 patrol on.
  JENAN_AUTO_PROVISION: process.env.JENAN_AUTO_PROVISION ?? '1',
  JENAN_SENTINEL_24X7_ENABLED: process.env.JENAN_SENTINEL_24X7_ENABLED ?? '1',
};

// Bring back the last committed encrypted snapshot (if any) BEFORE the server opens its databases.
// Bounded to 12s per request so the HTTP server always binds $PORT promptly on Render wake-up.
// Never fatal: a failed restore leaves the host to start clean and auto-provision the deterministic base.
const restoreReport = await restoreDurableState({
  env,
  timeoutMs: 12_000,
  log: (report) => console.log('JENAN state restore:', JSON.stringify(report)),
});
if (restoreReport.some((item) => item.outcome === 'RESTORED')) {
  console.log('JENAN state restore: previous encrypted state recovered');
}
for (const dbFile of [env.JENAN_DB_PATH, env.JENAN_IMMUNITY_DB_PATH]) {
  if (dbFile && fs.existsSync(dbFile)) {
    try { fs.chmodSync(dbFile, 0o600); } catch { /* non-POSIX */ }
  }
}

let shuttingDown = false;
const child = spawn(process.execPath, ['src/server.mjs'], { stdio: 'inherit', env });
for (const signal of ['SIGTERM', 'SIGINT']) {
  // Forward so the server can flush its final snapshot before the container stops cleanly.
  process.on(signal, () => {
    shuttingDown = true;
    child.kill(signal);
  });
}
child.on('exit', (code) => process.exit(shuttingDown ? 0 : (code ?? 1)));
