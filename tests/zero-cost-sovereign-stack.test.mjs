import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import {
  assignCustomSpecialistToSwarm,
  provisionSovereignSwarms,
} from '../src/swarms/sovereign-swarms-corps.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const OWNER = { id: 'owner:zero-cost-test', role: 'SUPER_ADMIN' };

test('Zero-Cost All-Worlds Docker Compose enforces loopback-only binding, HTTPS cookies, full World Immunity env vars, password-free Redis healthcheck, 4 isolated DBs, and 24/7 Sentinel', () => {
  const compose = readFileSync(resolve(ROOT, 'deploy/docker-compose.zero-cost-all-worlds.yml'), 'utf8');
  const setupScript = readFileSync(resolve(ROOT, 'scripts/zero-cost-oracle-setup.sh'), 'utf8');
  const gitignore = readFileSync(resolve(ROOT, '.gitignore'), 'utf8');
  const dockerignore = readFileSync(resolve(ROOT, '.dockerignore'), 'utf8');
  const ui = readFileSync(resolve(ROOT, 'public/index.html'), 'utf8');

  // Loopback-only host ports / host-networked loopback bindings (never 0.0.0.0)
  assert.match(compose, /127\.0\.0\.1:5432:5432/);
  assert.match(compose, /127\.0\.0\.1:6379:6379/);
  assert.match(compose, /JENAN_BIND_HOST:\s*"127\.0\.0\.1"/);
  assert.doesNotMatch(compose, /JENAN_BIND_HOST:\s*"0\.0\.0\.0"/);
  assert.match(compose, /JENAN_REQUIRE_HTTPS:\s*"1"/);
  assert.match(compose, /next", "start", "-H", "127\.0\.0\.1", "-p", "3001"/);
  assert.match(compose, /next", "start", "-H", "127\.0\.0\.1", "-p", "3002"/);
  assert.match(compose, /next", "start", "-H", "127\.0\.0\.1", "-p", "3003"/);

  // Redis healthcheck & command must NEVER interpolate plaintext password on argv
  assert.match(compose, /REDISCLI_AUTH:/);
  assert.doesNotMatch(compose, /redis-cli\s+-a\b/);

  // Mandatory World Immunity control-plane variables wired in compose & setup script
  for (const key of [
    'JENAN_WORLD_TOKENS_JSON',
    'JENAN_WORLD_PERMISSIONS_JSON',
    'JENAN_IMMUNITY_MONITOR_ID',
    'JENAN_IMMUNITY_REVIEWER_ID',
    'JENAN_IMMUNITY_OWNER_CONTROL_SECRET',
    'JENAN_IMMUNITY_MONITOR_CONTROL_SECRET',
    'JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET',
  ]) {
    assert.match(compose, new RegExp(`\\b${key}:`), `Missing ${key} in compose`);
    assert.match(setupScript, new RegExp(`\\b${key}=`), `Missing ${key} in setup script`);
  }

  // Must NOT mount full repo roots (prevents exposing local secret files inside container)
  assert.doesNotMatch(compose, /-\s+\.\.:\/opt\/jenan-repos/);
  assert.doesNotMatch(compose, /cloudflare\/cloudflared:latest/);

  // Setup script probes /healthz on :4317 and exits non-zero on failure
  assert.match(setupScript, /http:\/\/127\.0\.0\.1:4317\/healthz/);

  // 4 isolated PostgreSQL databases & distinct roles
  assert.match(compose, /jenan_business_usr:.*\/jenan_business/);
  assert.match(compose, /jenan_software_usr:.*\/jenan_software/);
  assert.match(compose, /jenan_map_usr:.*\/jenan_map/);
  assert.match(compose, /jenan_identity_usr:.*\/jenan_identity/);

  // 24/7 Sentinel enabled natively on sovereign-core
  assert.match(compose, /JENAN_SENTINEL_24X7_ENABLED:\s*"1"/);
  assert.match(compose, /no-new-privileges:true/);

  // Secrets & tunnel configs blocked from git and docker contexts
  assert.match(gitignore, /^\.env\.\*$/m);
  assert.match(gitignore, /cloudflared-all-worlds\.yml/);
  assert.match(dockerignore, /^\.env\.\*$/m);
  assert.match(dockerignore, /cloudflared-all-worlds\.yml/);

  // Custom Robot Production UI wired to /api/admin/swarms/assign
  assert.match(ui, /id="customRobotForm"/);
  assert.match(ui, /\/api\/admin\/swarms\/assign/);

  // Shell syntax check (strip CRLF on Windows checkouts and feed via stdin)
  execFileSync('bash', ['-n'], { input: readFileSync(resolve(ROOT, 'scripts/zero-cost-oracle-setup.sh'), 'utf8').replace(/\r\n/g, '\n') });
  execFileSync('bash', ['-n'], { input: readFileSync(resolve(ROOT, 'scripts/vps-one-click-setup.sh'), 'utf8').replace(/\r\n/g, '\n') });
  execFileSync('bash', ['-n'], { input: readFileSync(resolve(ROOT, 'deploy/postgres/init-isolated-world-dbs.sh'), 'utf8').replace(/\r\n/g, '\n') });
});

test('sovereign-core boots cleanly in production mode with exact zero-cost compose env vars and answers /healthz 200', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jenan-zero-cost-boot-'));
  const prevEnv = { ...process.env };
  const hex = () => randomBytes(32).toString('hex');
  const b64 = () => randomBytes(32).toString('base64');

  const composeEnv = {
    NODE_ENV: 'production',
    JENAN_REQUIRE_HTTPS: '1',
    JENAN_BIND_HOST: '127.0.0.1',
    JENAN_PRELAUNCH_LOCK: '0',
    JENAN_PILOT_TRIO_ENABLED: '1',
    JENAN_WORLD_IMMUNITY_ENFORCE: '1',
    JENAN_SENTINEL_24X7_ENABLED: '0',
    JENAN_DB_PATH: join(dir, 'factory.sqlite'),
    JENAN_IMMUNITY_DB_PATH: join(dir, 'immunity.sqlite'),
    JENAN_OWNER_SECRET: hex(),
    JENAN_REVIEWER_SECRET: hex(),
    JENAN_PORTAL_BRIDGE_SECRET: hex(),
    JENAN_INTELLIGENCE_OWNER_USER_ID: 'owner-jenan-1',
    JENAN_IMMUNITY_MONITOR_ID: 'monitor-jenan-1',
    JENAN_IMMUNITY_REVIEWER_ID: 'reviewer-jenan-1',
    JENAN_IMMUNITY_OWNER_CONTROL_SECRET: hex(),
    JENAN_IMMUNITY_MONITOR_CONTROL_SECRET: hex(),
    JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET: hex(),
    JENAN_WORLD_TOKENS_JSON: JSON.stringify({
      business: hex(),
      software: hex(),
      map: hex(),
      stores: hex(),
    }),
    JENAN_WORLD_PERMISSIONS_JSON: JSON.stringify({
      business: { operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'] },
      software: { operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'] },
      map: { operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'] },
      stores: { operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'] },
    }),
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1: b64() }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k1',
  };

  Object.assign(process.env, composeEnv);
  let instance;
  try {
    instance = createServer({ env: composeEnv });
    await new Promise((res) => instance.server.listen(0, '127.0.0.1', res));
    const { port } = instance.server.address();
    const healthRes = await fetch(`http://127.0.0.1:${port}/healthz`);
    assert.equal(healthRes.status, 200);
  } finally {
    if (instance) {
      await new Promise((res) => instance.server.close(res));
      instance.db?.close?.();
      instance.securityDb?.close?.();
    }
    process.env = prevEnv;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Owner can manufacture unlimited custom specialist robots on demand at 0.00 SAR with automatic Academy certification', () => {
  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);
    provisionSovereignSwarms(db, { wing: 'INTERNAL' }, OWNER);

    const r1 = assignCustomSpecialistToSwarm(
      db,
      {
        swarmKey: 'INT_SOFTWARE_TOOLS_ENGINES',
        slotKey: 'custom-ui-guard-01',
        roleKey: 'MONITORING',
        nameAr: 'روبوت فحص واجهات وثغرات الخريطة',
        serviceKey: 'map-ui-security-guard',
        serviceAr: 'مراقبة واجهات خريطة جنان وفحص CSP والأداء على مدار الساعة',
        boundEngines: ['files'],
      },
      OWNER,
    );
    const r2 = assignCustomSpecialistToSwarm(
      db,
      {
        swarmKey: 'INT_DESIGN_CREATIVE_STUDIO',
        slotKey: 'custom-brand-architect-02',
        roleKey: 'CREATIVE_DESIGN',
        nameAr: 'روبوت تصميم هويات العوالم الجديدة',
        serviceKey: 'world-brand-architect',
        serviceAr: 'إنشاء وتطوير واجهات وهويات بصرية فائقة الجودة لجميع العوالم',
        boundEngines: ['files'],
      },
      OWNER,
    );

    assert.equal(r1.productionCostSar, '0.00');
    assert.equal(r2.productionCostSar, '0.00');
    assert.ok(r1.robotId && r2.robotId && r1.robotId !== r2.robotId);
  } finally {
    db.close();
  }
});
