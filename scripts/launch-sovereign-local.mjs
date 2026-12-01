#!/usr/bin/env node
/**
 * JENAN SECRET INTELLIGENCE WORLD — Sovereign Local Multi-Process Launcher & Live Verifier.
 *
 * Loads gitignored `.env.sovereign.local` (NEVER prints secret values!) and launches:
 *   - Sovereign Command Core (`src/server.mjs` on `127.0.0.1:4317`)
 *   - 5 Isolated Bulkhead Engine Pools (`software:4321`, `design:4322`, `marketing:4323`,
 *     `business-analysis:4324`, `spatial-maps:4325`), each receiving ONLY its own
 *     sanitized least-privilege `JENAN_POOL_OWNER_SECRET`, `JENAN_POOL_WORLD_TOKENS_JSON`,
 *     scoped engine permissions, and read-only immunity ledger path (ZERO Vault/AI/other-pool secrets).
 *
 * Modes:
 *   - `node scripts/launch-sovereign-local.mjs --verify-only`:
 *       Boots all 6 processes, verifies live `/healthz`, all 29 mounted engines across 5 pools,
 *       per-pool least-privilege execution on `business-analysis:4324`, cross-pool 401 token
 *       rejection on `software:4321`, vault route 404 isolation on workers, and Control Plane
 *       `:4317` `/api/bridge/owner/overview` (`200`, `PREPARATION_LOCKED`, `immunity.enforcement === "ON"`,
 *       anonymous `401` denial) — then shuts down cleanly!
 *   - `node scripts/launch-sovereign-local.mjs`:
 *       Boots all 6 processes, verifies live health, and stays running until SIGINT/SIGTERM.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { POOL_LEAST_PRIVILEGE_SPECS, parseEnvFile } from './prepare-sovereign-intelligence.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ENV_PATH = resolve(REPO_ROOT, '.env.sovereign.local');
const SERVER_ENTRY = resolve(REPO_ROOT, 'src', 'server.mjs');
const WORKER_ENTRY = resolve(REPO_ROOT, 'src', 'engines', 'worker-server.mjs');

const SAFE_RUNTIME_ENV_KEYS = Object.freeze([
  'PATH',
  'HOME',
  'TMPDIR',
  'TEMP',
  'TMP',
  'LANG',
  'LC_ALL',
  'TZ',
  'NODE_OPTIONS',
  'SYSTEMROOT',
]);

const ENGINE_ONLY_OPERATIONS = Object.freeze(['engines:catalog', 'engines:execute', 'engines:read']);

const FORBIDDEN_WORKER_ENV_KEYS = Object.freeze([
  'JENAN_OWNER_SECRET',
  'JENAN_REVIEWER_SECRET',
  'JENAN_PORTAL_BRIDGE_SECRET',
  'JENAN_ENGINES_OWNER_SECRET',
  'JENAN_WORLD_TOKENS_JSON',
  'JENAN_WORLD_PERMISSIONS_JSON',
  'JENAN_DB_PATH',
  'JENAN_BACKUP_STAGE_DIR',
  'JENAN_ENCRYPTION_KEYS',
  'JENAN_IMMUNITY_OWNER_CONTROL_SECRET',
  'JENAN_IMMUNITY_MONITOR_CONTROL_SECRET',
  'JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET',
  'JENAN_IMMUNITY_MONITOR_ID',
  'JENAN_IMMUNITY_REVIEWER_ID',
  'JENAN_GEMINI_API_KEY',
  'JENAN_OPENAI_API_KEY',
  'JENAN_ANTHROPIC_API_KEY',
  ...POOL_LEAST_PRIVILEGE_SPECS.flatMap((s) => [s.ownerSecretEnv, s.worldTokensEnv, s.worldPermissionsEnv]),
]);

/**
 * Builds a minimal, allowlisted child environment for a single Bulkhead Engine Pool worker.
 * Explicitly strips all Sovereign Vault secrets, control-authority secrets, AI provider keys,
 * global world tokens, and all other pools' credentials.
 */
export function buildSanitizedPoolEnv(spec, baseEnv, processEnv = process.env) {
  const poolOwnerSecret = baseEnv[spec.ownerSecretEnv];
  const poolWorldTokensJson = baseEnv[spec.worldTokensEnv];
  if (!poolOwnerSecret || !poolWorldTokensJson) {
    throw new Error(
      `Missing per-pool credentials (${spec.ownerSecretEnv} / ${spec.worldTokensEnv}) — run \`npm run prepare:sovereign\` first.`,
    );
  }

  let parsedPoolTokens;
  try {
    parsedPoolTokens = JSON.parse(poolWorldTokensJson);
  } catch {
    throw new Error(`Invalid JSON in ${spec.worldTokensEnv}`);
  }

  let poolPermissionsJson = baseEnv[spec.worldPermissionsEnv];
  if (!poolPermissionsJson) {
    const globalPerms = baseEnv.JENAN_WORLD_PERMISSIONS_JSON
      ? JSON.parse(baseEnv.JENAN_WORLD_PERMISSIONS_JSON)
      : {};
    const scopedPerms = {};
    for (const world of Object.keys(parsedPoolTokens)) {
      const configuredOps = Array.isArray(globalPerms[world]?.operations)
        ? globalPerms[world].operations.filter((op) => ENGINE_ONLY_OPERATIONS.includes(op))
        : [];
      scopedPerms[world] = {
        operations: configuredOps.length ? configuredOps : [...ENGINE_ONLY_OPERATIONS],
      };
    }
    poolPermissionsJson = JSON.stringify(scopedPerms);
  }

  const sanitized = {};
  for (const key of SAFE_RUNTIME_ENV_KEYS) {
    if (processEnv[key] !== undefined) sanitized[key] = processEnv[key];
  }

  const port = Number(baseEnv[spec.portEnv] || spec.defaultPort);
  sanitized.NODE_ENV = baseEnv.NODE_ENV || 'production';
  sanitized.JENAN_ENGINE_POOL = spec.pool;
  sanitized.JENAN_ENGINES_BIND_HOST = baseEnv.JENAN_ENGINES_BIND_HOST || '127.0.0.1';
  sanitized.JENAN_ENGINES_PORT = String(port);
  sanitized.JENAN_IMMUNITY_DB_PATH = baseEnv.JENAN_IMMUNITY_DB_PATH;
  sanitized.JENAN_WORLD_IMMUNITY_ENFORCE = baseEnv.JENAN_WORLD_IMMUNITY_ENFORCE || '1';
  if (baseEnv.JENAN_INTELLIGENCE_OWNER_USER_ID) {
    sanitized.JENAN_INTELLIGENCE_OWNER_USER_ID = baseEnv.JENAN_INTELLIGENCE_OWNER_USER_ID;
  }
  sanitized.JENAN_POOL_OWNER_SECRET = poolOwnerSecret;
  sanitized.JENAN_POOL_WORLD_TOKENS_JSON = poolWorldTokensJson;
  sanitized.JENAN_POOL_WORLD_PERMISSIONS_JSON = poolPermissionsJson;

  // Defensive bulkhead assertion: guarantee ZERO forbidden secrets leaked into child env
  for (const forbiddenKey of FORBIDDEN_WORKER_ENV_KEYS) {
    delete sanitized[forbiddenKey];
  }

  return sanitized;
}

function buildCoreEnv(baseEnv, processEnv = process.env) {
  const coreEnv = { ...processEnv, ...baseEnv };
  for (const spec of POOL_LEAST_PRIVILEGE_SPECS) {
    delete coreEnv[spec.ownerSecretEnv];
    delete coreEnv[spec.worldTokensEnv];
    delete coreEnv[spec.worldPermissionsEnv];
  }
  return coreEnv;
}

async function runLauncher({ verifyOnly = process.argv.includes('--verify-only') } = {}) {
  if (!existsSync(ENV_PATH)) {
    console.error('Missing .env.sovereign.local — run `npm run prepare:sovereign` first.');
    process.exit(1);
  }

  const fileEnv = parseEnvFile(readFileSync(ENV_PATH, 'utf8'));
  const baseEnv = { ...process.env, ...fileEnv };
  const CORE_PORT = Number(baseEnv.JENAN_PORT || 4317);
  const POOLS = POOL_LEAST_PRIVILEGE_SPECS.map((spec) => ({
    ...spec,
    port: Number(baseEnv[spec.portEnv] || spec.defaultPort),
  }));

  const children = [];
  let fatalChildExit = null;

  function spawnChild(label, scriptPath, childEnv) {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: childEnv,
    });
    child.stderr.on('data', (chunk) => {
      const msg = chunk.toString('utf8').trim();
      if (msg) console.error(`[${label} stderr] ${msg}`);
    });
    child.on('exit', (code, signal) => {
      if (code !== 0 && code !== null) {
        fatalChildExit = `${label} exited with code=${code} signal=${signal}`;
        console.error(`[${label}] exited unexpectedly with code=${code} signal=${signal}`);
      }
    });
    children.push({ label, child });
    return child;
  }

  function stopAll() {
    for (const { child } of children) {
      try {
        if (!child.killed) child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
  }

  async function waitForUrl(url, headers = {}, timeoutMs = 90_000) {
    const deadline = Date.now() + timeoutMs;
    let lastErr = null;
    while (Date.now() < deadline) {
      if (fatalChildExit) throw new Error(`Child process failed during startup: ${fatalChildExit}`);
      try {
        const res = await fetch(url, { headers });
        if (res.status < 500) return res;
        lastErr = new Error(`HTTP ${res.status}`);
      } catch (err) {
        lastErr = err;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`Timed out waiting for ${url}: ${lastErr?.message || 'unreachable'}`);
  }

  process.on('SIGINT', () => {
    stopAll();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    stopAll();
    process.exit(0);
  });

  try {
    // 1. Launch Sovereign Command Core (:4317) and wait for readiness so world-immunity.sqlite is initialized
    spawnChild('core:4317', SERVER_ENTRY, buildCoreEnv(baseEnv));
    const coreHealthRes = await waitForUrl(`http://127.0.0.1:${CORE_PORT}/healthz`);
    if (coreHealthRes.status !== 200) {
      throw new Error(`Core /healthz returned HTTP ${coreHealthRes.status}`);
    }

    // 2. Launch all 5 Isolated Bulkhead Engine Pools (:4321..:4325) with strictly sanitized per-pool env
    for (const spec of POOLS) {
      const poolEnv = buildSanitizedPoolEnv(spec, baseEnv);
      spawnChild(`pool:${spec.pool}:${spec.port}`, WORKER_ENTRY, poolEnv);
      await new Promise((r) => setTimeout(r, 200));
    }

    // 3. Verify ALL 5 Bulkhead Pools live /healthz, isolation telemetry & 29 mounted engines
    const poolHealths = [];
    for (const spec of POOLS) {
      const res = await waitForUrl(`http://127.0.0.1:${spec.port}/healthz`);
      if (res.status !== 200) throw new Error(`Pool ${spec.pool} healthz returned ${res.status}`);
      const body = await res.json();
      if (body.isolatedFromIntelligenceVault !== true) {
        throw new Error(`Pool ${spec.pool} failed vault isolation health assertion`);
      }
      if (body.vaultRoutesExposed !== false || body.aiKeysPresent !== false) {
        throw new Error(`Pool ${spec.pool} exposed unexpected vault routes or AI keys`);
      }
      if (
        body.isolation?.poolScopedTokens !== true ||
        body.isolation?.holdsOwnerControlSecrets !== false ||
        body.isolation?.holdsAiKeys !== false ||
        body.isolation?.immunityMode !== 'read-only-verification'
      ) {
        throw new Error(`Pool ${spec.pool} failed least-privilege isolation telemetry: ${JSON.stringify(body.isolation)}`);
      }
      poolHealths.push({
        pool: body.pool,
        port: spec.port,
        mountedEnginesCount: body.mountedEngines.length,
        mountedEngines: body.mountedEngines,
        isolatedFromIntelligenceVault: body.isolatedFromIntelligenceVault,
        aiKeysPresent: body.aiKeysPresent,
        isolation: body.isolation,
      });
    }

    const totalMountedEngines = poolHealths.reduce((s, p) => s + p.mountedEnginesCount, 0);
    if (totalMountedEngines !== 29) {
      throw new Error(`Expected 29 mounted engines across 5 pools, got ${totalMountedEngines}`);
    }

    const softwarePool = POOLS.find((p) => p.pool === 'software');
    const baPool = POOLS.find((p) => p.pool === 'business-analysis');
    const baPoolTokens = JSON.parse(baseEnv[baPool.worldTokensEnv]);
    const coreWorldTokens = JSON.parse(baseEnv.JENAN_WORLD_TOKENS_JSON);

    // 4. Verify live execution on business-analysis (:4324) using business's scoped business-analysis pool token -> 201
    const baRes = await fetch(`http://127.0.0.1:${baPool.port}/api/v1/engines/execute`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${baPoolTokens.business}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        engine: 'financial-feasibility',
        operation: 'breakEven',
        payload: { fixedCosts: '20000', unitPrice: '50', variableCostPerUnit: '30', expectedUnits: '1500' },
      }),
    });
    if (baRes.status !== 201) {
      throw new Error(`Live business-analysis pool execution failed: HTTP ${baRes.status}`);
    }
    const baData = await baRes.json();
    if (baData.output?.breakEven?.breakEvenUnits !== 1000) {
      throw new Error('Unexpected deterministic breakEven result from live business-analysis pool');
    }

    // 5. Verify cross-pool least-privilege rejection: business's business-analysis token on software (:4321) MUST return 401!
    const crossPoolRes = await fetch(`http://127.0.0.1:${softwarePool.port}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${baPoolTokens.business}` },
    });
    if (crossPoolRes.status !== 401) {
      throw new Error(`Cross-pool least-privilege breach: expected 401 on software pool, got ${crossPoolRes.status}`);
    }

    // Also verify sovereign core world token is rejected (401) on isolated business-analysis pool
    const coreTokenOnPoolRes = await fetch(`http://127.0.0.1:${baPool.port}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${coreWorldTokens.business}` },
    });
    if (coreTokenOnPoolRes.status !== 401) {
      throw new Error(
        `Sovereign token isolation breach: expected 401 on business-analysis pool, got ${coreTokenOnPoolRes.status}`,
      );
    }

    // 6. Confirm hard vault isolation on worker pool (404 on /api/v1/owner/overview)
    const vaultLeakCheck = await fetch(`http://127.0.0.1:${softwarePool.port}/api/v1/owner/overview`, {
      headers: { authorization: `Bearer ${baseEnv.JENAN_PORTAL_BRIDGE_SECRET}` },
    });
    if (vaultLeakCheck.status !== 404) {
      throw new Error(`Worker pool isolation breach: expected 404, got ${vaultLeakCheck.status}`);
    }

    // 7. Verify Sovereign Command Core (:4317) /api/bridge/owner/overview — anonymous MUST get 401, owner bridge gets 200!
    const anonRes = await fetch(`http://127.0.0.1:${CORE_PORT}/api/bridge/owner/overview`);
    if (anonRes.status !== 401) {
      throw new Error(`Core anonymous guard failed: expected 401, got ${anonRes.status}`);
    }
    const ovRes = await fetch(`http://127.0.0.1:${CORE_PORT}/api/bridge/owner/overview`, {
      headers: { authorization: `Bearer ${baseEnv.JENAN_PORTAL_BRIDGE_SECRET}` },
    });
    if (ovRes.status !== 200) {
      throw new Error(`Core owner overview returned HTTP ${ovRes.status}`);
    }
    const ov = await ovRes.json();
    if (ov.readiness?.phase !== 'PREPARATION_LOCKED') {
      throw new Error(`Expected readiness.phase === 'PREPARATION_LOCKED', got ${ov.readiness?.phase}`);
    }
    if (ov.immunity?.enforcement !== 'ON') {
      throw new Error(`Expected immunity.enforcement === 'ON', got ${ov.immunity?.enforcement}`);
    }

    const summary = {
      verifiedLive: true,
      mode: verifyOnly ? 'VERIFY_AND_STOP' : 'LIVE_SUPERVISED',
      sovereignRelease: ov.sovereignRelease,
      corePort: CORE_PORT,
      controlPlanePhase: ov.readiness.phase,
      controlPlaneImmunityEnforcement: ov.immunity.enforcement,
      anonymousOwnerDenied401: true,
      workerVaultRouteBlocked404: true,
      crossPoolTokenRejected401: true,
      sovereignTokenRejectedOnPool401: true,
      liveDeterministicEngineCheck: {
        pool: 'business-analysis',
        engine: 'financial-feasibility',
        breakEvenUnits: baData.output.breakEven.breakEvenUnits,
      },
      totalBulkheadPools: poolHealths.length,
      totalMountedEngines,
      pools: poolHealths,
      overviewLiveCounts: {
        protectedWorlds: ov.factory.protectedWorlds,
        encyclopediaDomains: ov.encyclopediaAndExperience.activeDomains,
        academyDynamicDomains: ov.academySelfEvolution.dynamicDomains,
        advertisingAcademyReady: ov.academyClassifications.advertisingMarketingReady,
        factoryRobots: ov.factory.factoryRobots,
        pilotTrioProvisioned: ov.factory.pilotTrioProvisioned,
        encryptionMode: ov.encryptionCenter.mode,
        encryptionActiveKey: ov.encryptionCenter.activeKeyId,
        encryptionPlaintextFields: ov.encryptionCenter.counts.plaintextFields,
        externalModelCalls: ov.factory.externalModelCalls,
        aiKeysConfigured: {
          gemini: Boolean(baseEnv.JENAN_GEMINI_API_KEY?.trim()),
          openai: Boolean(baseEnv.JENAN_OPENAI_API_KEY?.trim()),
          anthropic: Boolean(baseEnv.JENAN_ANTHROPIC_API_KEY?.trim()),
        },
      },
    };

    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');

    if (verifyOnly) {
      stopAll();
      await new Promise((r) => setTimeout(r, 400));
      process.exit(0);
    }
  } catch (err) {
    console.error('Sovereign local launch/verify error:', err.message || err);
    stopAll();
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runLauncher();
}
