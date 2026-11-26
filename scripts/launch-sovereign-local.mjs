#!/usr/bin/env node
/**
 * JENAN SECRET INTELLIGENCE WORLD — Sovereign Local Multi-Process Launcher & Live Verifier.
 *
 * Loads gitignored `.env.sovereign.local` (NEVER prints secret values!) and launches:
 *   - Sovereign Command Core (`src/server.mjs` on `127.0.0.1:4317`)
 *   - 5 Isolated Bulkhead Engine Pools (`software:4321`, `design:4322`, `marketing:4323`,
 *     `business-analysis:4324`, `spatial-maps:4325`)
 *
 * Modes:
 *   - `node scripts/launch-sovereign-local.mjs --verify-only`:
 *       Boots all 6 processes, verifies live `/healthz`, all 29 mounted engines, authenticated
 *       Owner Command Overview, live multi-world deterministic engine execution, anonymous 401
 *       denial, and vault route 404 isolation on workers — then shuts down cleanly!
 *   - `node scripts/launch-sovereign-local.mjs`:
 *       Boots all 6 processes, verifies live health, and stays running until SIGINT/SIGTERM.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnvFile } from './prepare-sovereign-intelligence.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const ENV_PATH = resolve(REPO_ROOT, '.env.sovereign.local');
const SERVER_ENTRY = resolve(REPO_ROOT, 'src', 'server.mjs');
const WORKER_ENTRY = resolve(REPO_ROOT, 'src', 'engines', 'worker-server.mjs');
const VERIFY_ONLY = process.argv.includes('--verify-only');

if (!existsSync(ENV_PATH)) {
  console.error('Missing .env.sovereign.local — run `npm run prepare:sovereign` first.');
  process.exit(1);
}

const fileEnv = parseEnvFile(readFileSync(ENV_PATH, 'utf8'));
const baseEnv = { ...process.env, ...fileEnv };

const CORE_PORT = Number(baseEnv.JENAN_PORT || 4317);
const POOLS = [
  { pool: 'software', port: Number(baseEnv.JENAN_ENGINES_SOFTWARE_PORT || 4321) },
  { pool: 'design', port: Number(baseEnv.JENAN_ENGINES_DESIGN_PORT || 4322) },
  { pool: 'marketing', port: Number(baseEnv.JENAN_ENGINES_MARKETING_PORT || 4323) },
  { pool: 'business-analysis', port: Number(baseEnv.JENAN_ENGINES_BUSINESS_ANALYSIS_PORT || 4324) },
  { pool: 'spatial-maps', port: Number(baseEnv.JENAN_ENGINES_SPATIAL_MAPS_PORT || 4325) },
];

const children = [];
let fatalChildExit = null;

function spawnChild(label, scriptPath, extraEnv = {}) {
  const child = spawn(process.execPath, [scriptPath], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...baseEnv, ...extraEnv },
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

async function main() {
  process.on('SIGINT', () => {
    stopAll();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    stopAll();
    process.exit(0);
  });

  // 1. Launch Sovereign Command Core (:4317)
  spawnChild('core:4317', SERVER_ENTRY);
  await new Promise((r) => setTimeout(r, 300));

  // 2. Launch all 5 Isolated Bulkhead Engine Pools (:4321..:4325) with gentle stagger
  for (const spec of POOLS) {
    spawnChild(`pool:${spec.pool}:${spec.port}`, WORKER_ENTRY, {
      JENAN_ENGINE_POOL: spec.pool,
      JENAN_ENGINES_PORT: String(spec.port),
    });
    await new Promise((r) => setTimeout(r, 300));
  }

  // 3. Verify ALL 5 Bulkhead Pools live health & mounted engines
  const poolHealths = [];
  for (const spec of POOLS) {
    const res = await waitForUrl(`http://127.0.0.1:${spec.port}/healthz`);
    if (res.status !== 200) throw new Error(`Pool ${spec.pool} healthz returned ${res.status}`);
    const body = await res.json();
    poolHealths.push({
      pool: body.pool,
      port: spec.port,
      mountedEnginesCount: body.mountedEngines.length,
      mountedEngines: body.mountedEngines,
      isolatedFromIntelligenceVault: body.isolatedFromIntelligenceVault,
      aiKeysPresent: body.aiKeysPresent,
    });
  }

  // Confirm hard vault isolation on worker pool (404)
  const vaultLeakCheck = await fetch(`http://127.0.0.1:${POOLS[0].port}/api/v1/owner/overview`, {
    headers: { authorization: `Bearer ${baseEnv.JENAN_PORTAL_BRIDGE_SECRET}` },
  });
  if (vaultLeakCheck.status !== 404) {
    throw new Error(`Worker pool isolation breach: expected 404, got ${vaultLeakCheck.status}`);
  }

  // Confirm live authenticated Business World deterministic execution on isolated business-analysis pool!
  const worldTokens = JSON.parse(baseEnv.JENAN_WORLD_TOKENS_JSON);
  const baRes = await fetch(`http://127.0.0.1:${POOLS[3].port}/api/v1/engines/execute`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${worldTokens.business}`,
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

  // 4. Verify Sovereign Command Core (:4317) — anonymous MUST get 401, owner portal gets 200!
  const anonRes = await waitForUrl(`http://127.0.0.1:${CORE_PORT}/api/v1/owner/overview`);
  if (anonRes.status !== 401) {
    throw new Error(`Core anonymous guard failed: expected 401, got ${anonRes.status}`);
  }
  const ovRes = await fetch(`http://127.0.0.1:${CORE_PORT}/api/v1/owner/overview`, {
    headers: { authorization: `Bearer ${baseEnv.JENAN_PORTAL_BRIDGE_SECRET}` },
  });
  if (ovRes.status !== 200) {
    throw new Error(`Core owner overview returned HTTP ${ovRes.status}`);
  }
  const ov = await ovRes.json();

  const totalMountedEngines = poolHealths.reduce((s, p) => s + p.mountedEnginesCount, 0);
  const summary = {
    verifiedLive: true,
    mode: VERIFY_ONLY ? 'VERIFY_AND_STOP' : 'LIVE_SUPERVISED',
    sovereignRelease: ov.sovereignRelease,
    corePort: CORE_PORT,
    anonymousOwnerDenied401: true,
    workerVaultRouteBlocked404: true,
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

  if (VERIFY_ONLY) {
    stopAll();
    await new Promise((r) => setTimeout(r, 400));
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Sovereign local launch/verify error:', err.message || err);
  stopAll();
  process.exit(1);
});
