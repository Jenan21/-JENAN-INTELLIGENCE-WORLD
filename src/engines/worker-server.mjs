/**
 * JENAN CORE ENGINES — Standalone Isolated Operational Engines Worker Server
 * with Per-Engine-Type Bulkhead Isolation, Concurrency Backpressure & Live Telemetry.
 *
 * World-Class Production Safeguards:
 * - Bulkhead Pools (`software:4321`, `design:4322`, `marketing:4323`, or `all:4319`):
 *   Each engine type runs in its OWN OS process / container, scratch SQLite DB,
 *   and temp artifact storage. A crash or CPU spike in one pool NEVER affects others.
 * - Concurrency Limiter & Backpressure (`maxConcurrentJobs`): prevents memory
 *   exhaustion under burst traffic by returning `503` + `Retry-After` cleanly.
 * - Per-Job Execution Timeout (`jobTimeoutMs`): prevents runaway jobs from
 *   holding worker slots indefinitely.
 * - Real Live Telemetry (zero fabricated numbers): in-flight count, peak in-flight,
 *   p50/p95 latency ring buffer, backpressure rejections, real process RSS/heap MB,
 *   uptime seconds, and Prometheus-compatible `/api/owner/engines/metrics`.
 * - ZERO access to Owner Password Vault, Robot Academy, 682 Genes, or paid LLM keys.
 */
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { accessSync, constants as fsConstants, existsSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { DomainError } from '../core.mjs';
import { ensureCreativeStudioSchema } from '../creative/studio-service.mjs';
import { ensurePilotTrioSchema } from '../factory/pilot-trio.mjs';
import {
  CENTRAL_ENGINE_CATALOG,
  MAX_ENGINE_HTTP_BODY_BYTES,
  deleteEngineArtifact,
  ensureEngineGatewaySchema,
  executeEngineJob,
  getCentralEngineCatalog,
  getEngineGatewayMetrics,
  listEngineJobs,
  purgeExpiredEngineArtifacts,
  readEngineArtifact,
} from './engine-gateway.mjs';
import { createWorldImmunity, ensureWorldImmunitySchema } from '../security/world-immunity.mjs';
import { createControlAuthority } from '../security/control-authority.mjs';
import { createWorldGatewayAdmission } from '../security/gateway-admission.mjs';
import { openImmunityStore } from '../security/immunity-store.mjs';
import { EnvelopeError } from '../security/crypto-envelope.mjs';
import { BUSINESS_ANALYSIS_CATALOG } from './business-analysis/index.mjs';
import { SPATIAL_MAPS_CATALOG } from './spatial-maps/index.mjs';

export const ENGINE_WORKER_PROFILES = Object.freeze({
  software: Object.freeze({
    pool: 'software',
    nameAr: 'بيئة محركات عالم البرمجيات المعزولة (PDF / Excel / Word / Files / Clean)',
    nameEn: 'Isolated Software Engines Pool',
    defaultPort: 4321,
    defaultMaxConcurrency: 6,
    engines: Object.freeze(['pdf', 'sheets', 'docs', 'files', 'clean']),
  }),
  design: Object.freeze({
    pool: 'design',
    nameAr: 'بيئة محركات التصميم والهوية والمطبوعات المعزولة (شعارات / بروشورات / خطابات / سيرة ذاتية / 300 DPI)',
    nameEn: 'Isolated Design, Brand & Documents Pool',
    defaultPort: 4322,
    defaultMaxConcurrency: 4,
    engines: Object.freeze(['creative', 'brand', 'brochure', 'documents']),
  }),
  marketing: Object.freeze({
    pool: 'marketing',
    nameAr: 'بيئة محركات التسويق والمواقع المعزولة (سوشيال / إعلانات وUTM / صفحات هبوط وSEO)',
    nameEn: 'Isolated Marketing, Social & Web Pool',
    defaultPort: 4323,
    defaultMaxConcurrency: 8,
    engines: Object.freeze(['social', 'ads', 'web']),
  }),
  'business-analysis': Object.freeze({
    pool: 'business-analysis',
    nameAr: 'بيئة محركات تحليلات وتشخيص عالم الأعمال المعزولة (7 تحليلية + 6 تشخيصية بـ decimal.js)',
    nameEn: 'Isolated Business Analysis & Diagnostics Pool',
    defaultPort: 4324,
    defaultMaxConcurrency: 12,
    engines: Object.freeze(Object.keys(BUSINESS_ANALYSIS_CATALOG)),
  }),
  'spatial-maps': Object.freeze({
    pool: 'spatial-maps',
    nameAr: 'بيئة محركات الخرائط والذكاء المكاني المعزولة (ملاءمة المواقع / المسارات / السياج / الطبقات)',
    nameEn: 'Isolated Spatial Intelligence & Maps Pool',
    defaultPort: 4325,
    defaultMaxConcurrency: 10,
    engines: Object.freeze(Object.keys(SPATIAL_MAPS_CATALOG)),
  }),
  all: Object.freeze({
    pool: 'all',
    nameAr: 'ورشة المحركات الشاملة (كافة المحركات الـ 29 عبر 5 أحواض — وضع موحد)',
    nameEn: 'Unified Isolated Engines Worker',
    defaultPort: 4319,
    defaultMaxConcurrency: 8,
    engines: Object.freeze(Object.keys(CENTRAL_ENGINE_CATALOG)),
  }),
});

function resolvePoolProfile(poolInput, explicitEngines = null) {
  const key = String(poolInput || 'all').trim().toLowerCase();
  const base = ENGINE_WORKER_PROFILES[key];
  if (!base) {
    throw new Error(`Unknown engine worker pool: ${key}. Expected one of: ${Object.keys(ENGINE_WORKER_PROFILES).join(', ')}`);
  }
  const mounted = Array.isArray(explicitEngines) && explicitEngines.length
    ? explicitEngines.filter((e) => Boolean(CENTRAL_ENGINE_CATALOG[e]))
    : [...base.engines];
  if (!mounted.length) {
    throw new Error('At least one valid engine must be mounted in worker pool');
  }
  return Object.freeze({
    ...base,
    engines: Object.freeze(mounted),
    engineSet: new Set(mounted),
  });
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function envSecret(x, label) {
  if (!x || typeof x !== 'string' || x.length < 32 || /replace-with|example/i.test(x)) {
    throw new Error(`${label} must be a real random secret of 32+ characters`);
  }
  return x;
}

function firstNonEmpty(...values) {
  for (const v of values) {
    if (typeof v === 'string' && v.trim() !== '') return v;
  }
  return undefined;
}

function isExistingReadOnlyFile(path) {
  if (!path || path === ':memory:' || !existsSync(path)) return false;
  try {
    accessSync(path, fsConstants.W_OK);
    return false;
  } catch {
    return true;
  }
}

function openReadOnlyImmunityStore(rawPath, { production = false } = {}) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new Error('Private immunity database path required');
  }
  const path = rawPath.trim();
  if (production && (path === ':memory:' || !isAbsolute(path))) {
    throw new Error('Production immunity database must have a dedicated absolute path');
  }
  if (path === ':memory:') {
    throw new Error('Read-only immunity store requires an existing database file or handle');
  }
  const resolved = resolve(path);
  if (resolved.split(sep).includes('public') || resolved.split(sep).includes('.next')) {
    throw new Error('Immunity database cannot be in a public/build directory');
  }
  const realParent = realpathSync(dirname(resolved));
  if (realParent.split(sep).includes('public') || realParent.split(sep).includes('.next')) {
    throw new Error('Immunity database directory resolves into a public/build directory');
  }
  const st = lstatSync(resolved);
  if (!st.isFile() || st.isSymbolicLink()) {
    throw new Error('Immunity storage must be a non-symlink regular file');
  }
  if (process.platform !== 'win32' && production && (st.mode & 0o007) !== 0) {
    throw new Error('Production immunity database must not be world-accessible');
  }
  const db = new DatabaseSync(resolved, { readOnly: true });
  try {
    db.exec('PRAGMA query_only = ON; PRAGMA busy_timeout = 5000;');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/**
 * Least-privilege read-only immunity verifier for isolated engine worker pools.
 * - Authenticates callers strictly against THIS pool's scoped world tokens.
 * - Enforces world quarantine / circuit state read-only from immunity.sqlite (:ro).
 * - Holds ZERO control authority secrets and rejects all immunity mutations cleanly.
 */
function createReadOnlyImmunityVerifier(securityDb, worlds, { now = () => Date.now() } = {}) {
  const rejectMutation = () => {
    throw new DomainError('Read-only immunity mode: worker pool holds zero control authority secrets', 403);
  };

  function lookupPoolWorld(token) {
    if (typeof token !== 'string' || token.length < 32 || token.length > 512 || !/^[\x21-\x7e]+$/.test(token)) {
      throw new DomainError('Unauthorized world', 401);
    }
    const matches = worlds.filter(([, secret]) => safeEqual(secret, token));
    if (matches.length !== 1) {
      throw new DomainError('Unauthorized world', 401);
    }
    return matches[0][0];
  }

  function readWorldState(world) {
    let worldRow;
    let credRow;
    try {
      worldRow = securityDb
        .prepare('SELECT world, mode, epoch, blocked_until_ms, reason FROM immunity_worlds WHERE world = ?')
        .get(world);
      credRow = securityDb
        .prepare('SELECT world, revoked, epoch FROM immunity_credentials WHERE world = ?')
        .get(world);
    } catch {
      throw new DomainError('World immunity state unavailable', 503);
    }
    if (!worldRow) {
      throw new DomainError('World unavailable', 503);
    }
    return { worldRow, credRow };
  }

  function authorize(token) {
    const world = lookupPoolWorld(token);
    const { worldRow, credRow } = readWorldState(world);
    if (worldRow.mode === 'QUARANTINED' || worldRow.mode === 'VERIFYING') {
      throw new DomainError('World quarantined', 403);
    }
    if (credRow && (credRow.revoked || credRow.epoch !== worldRow.epoch)) {
      throw new DomainError('World credential revoked', 403);
    }
    const t = now();
    if (worldRow.mode === 'CIRCUIT_OPEN') {
      // Read-only worker cannot transition CIRCUIT_OPEN -> PROBING; fail closed.
      throw new DomainError('World temporarily unavailable', 503);
    }
    if (worldRow.mode === 'PROBING') {
      if (worldRow.blocked_until_ms < t) {
        throw new DomainError('World probe expired', 503);
      }
    } else if (worldRow.mode !== 'ACTIVE') {
      throw new DomainError('World unavailable', 503);
    }
    return { world, epoch: worldRow.epoch, mode: worldRow.mode };
  }

  function assertWorldEpoch(world, epoch) {
    if (typeof world !== 'string' || !/^[a-z][a-z0-9_-]{1,69}$/.test(world)) {
      throw new DomainError('Invalid world', 400);
    }
    if (!Number.isSafeInteger(epoch) || epoch < 1) {
      throw new DomainError('World permission revoked', 403);
    }
    const { worldRow, credRow } = readWorldState(world);
    if (
      worldRow.epoch !== epoch ||
      (credRow && (credRow.revoked || credRow.epoch !== epoch)) ||
      (worldRow.mode !== 'ACTIVE' && worldRow.mode !== 'PROBING')
    ) {
      throw new DomainError('World permission revoked', 403);
    }
    if (worldRow.mode === 'PROBING' && worldRow.blocked_until_ms < now()) {
      throw new DomainError('World probe expired', 503);
    }
    return true;
  }

  return Object.freeze({
    readOnly: true,
    authorize,
    assertWorldEpoch,
    enrollWorld: rejectMutation,
    quarantine: rejectMutation,
    recordOutcome: rejectMutation,
    stageRecovery: rejectMutation,
    recordRecoveryProbe: rejectMutation,
    attestRecovery: rejectMutation,
    approveRecovery: rejectMutation,
    inspect: rejectMutation,
  });
}

function tokensFromConfig(value, label = 'JENAN_WORLD_TOKENS_JSON') {
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`${label} must be valid JSON`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Object.keys(parsed).length) {
    throw new Error('At least one world credential required for engines worker');
  }
  const values = Object.entries(parsed);
  for (const [world, token] of values) {
    if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new Error(`Invalid world id: ${world}`);
    envSecret(token, `World ${world} secret`);
  }
  if (new Set(values.map(([, token]) => token)).size !== values.length) {
    throw new Error('World credentials must be unique');
  }
  return values;
}

function openWorkerStore(path = ':memory:') {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  ensureEngineGatewaySchema(db);
  ensurePilotTrioSchema(db);
  ensureCreativeStudioSchema(db);
  return db;
}

function send(res, status, data, extra = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY',
    ...extra,
  });
  res.end(payload);
}

function fail(res, error) {
  if (error instanceof EnvelopeError) {
    return send(res, 503, { error: 'Encryption policy unavailable' });
  }
  const status = error instanceof DomainError ? error.status : 500;
  if (status === 500) console.error('Isolated engines worker error:', error);
  send(res, status, { error: status === 500 ? 'Internal engine error' : error.message });
}

function readJsonBody(req, maxBytes = MAX_ENGINE_HTTP_BODY_BYTES) {
  if ((req.headers['content-type'] || '').split(';')[0] !== 'application/json') {
    throw new DomainError('JSON content-type required', 415);
  }
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new DomainError('Payload too large', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const obj = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Invalid JSON object');
        resolveBody(obj);
      } catch {
        reject(new DomainError('Invalid JSON payload', 400));
      }
    });
    req.on('error', reject);
  });
}

function normalizeBridgeAliasPath(path) {
  if (path.startsWith('/api/v1/engines/')) {
    return '/api/bridge/engines/' + path.slice('/api/v1/engines/'.length);
  }
  if (path.startsWith('/api/engines/')) {
    return '/api/bridge' + path.slice('/api'.length);
  }
  return path;
}

function filterCatalogForPool(catalog, profile) {
  const mountedEngines = catalog.engines.filter((e) => profile.engineSet.has(e.key));
  return {
    ...catalog,
    pool: profile.pool,
    poolNameAr: profile.nameAr,
    poolNameEn: profile.nameEn,
    mountedEngines: [...profile.engines],
    totalEngines: mountedEngines.length,
    authorizedEnginesCount: mountedEngines.filter((e) => e.authorizedForWorld).length,
    engines: mountedEngines,
  };
}

function percentile(sortedAsc, p) {
  if (!sortedAsc.length) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1));
  return sortedAsc[idx];
}

function createPoolTelemetry(poolName, maxConcurrentJobs) {
  const startedAtMs = Date.now();
  const latencies = [];
  const MAX_SAMPLES = 200;
  let inFlightJobs = 0;
  let peakInFlightJobs = 0;
  let completedCount = 0;
  let failedCount = 0;
  let timedOutCount = 0;
  let backpressureRejectedCount = 0;

  return {
    tryAcquire() {
      if (inFlightJobs >= maxConcurrentJobs) {
        backpressureRejectedCount += 1;
        return false;
      }
      inFlightJobs += 1;
      if (inFlightJobs > peakInFlightJobs) peakInFlightJobs = inFlightJobs;
      return true;
    },
    release(durationMs, ok, timedOut = false) {
      inFlightJobs = Math.max(0, inFlightJobs - 1);
      if (ok) completedCount += 1;
      else failedCount += 1;
      if (timedOut) timedOutCount += 1;
      if (Number.isFinite(durationMs) && durationMs >= 0) {
        latencies.push(Math.round(durationMs));
        if (latencies.length > MAX_SAMPLES) latencies.shift();
      }
    },
    snapshot() {
      const sorted = [...latencies].sort((a, b) => a - b);
      const mem = process.memoryUsage();
      return {
        pool: poolName,
        uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
        maxConcurrentJobs,
        inFlightJobs,
        peakInFlightJobs,
        completedCount,
        failedCount,
        timedOutCount,
        backpressureRejectedCount,
        latencySamples: sorted.length,
        p50Ms: percentile(sorted, 50),
        p95Ms: percentile(sorted, 95),
        maxMs: sorted.length ? sorted[sorted.length - 1] : 0,
        memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      };
    },
    toPrometheus() {
      const s = this.snapshot();
      const lbl = `pool="${poolName}"`;
      return [
        '# HELP jenan_engine_pool_jobs_total Total engine executions by outcome',
        '# TYPE jenan_engine_pool_jobs_total counter',
        `jenan_engine_pool_jobs_total{${lbl},outcome="completed"} ${s.completedCount}`,
        `jenan_engine_pool_jobs_total{${lbl},outcome="failed"} ${s.failedCount}`,
        `jenan_engine_pool_jobs_total{${lbl},outcome="timed_out"} ${s.timedOutCount}`,
        `jenan_engine_pool_jobs_total{${lbl},outcome="backpressure_rejected"} ${s.backpressureRejectedCount}`,
        '# HELP jenan_engine_pool_in_flight Current concurrent in-flight engine jobs',
        '# TYPE jenan_engine_pool_in_flight gauge',
        `jenan_engine_pool_in_flight{${lbl}} ${s.inFlightJobs}`,
        `jenan_engine_pool_max_concurrency{${lbl}} ${s.maxConcurrentJobs}`,
        '# HELP jenan_engine_pool_latency_ms Observed latency percentiles in milliseconds',
        '# TYPE jenan_engine_pool_latency_ms gauge',
        `jenan_engine_pool_latency_ms{${lbl},quantile="0.5"} ${s.p50Ms}`,
        `jenan_engine_pool_latency_ms{${lbl},quantile="0.95"} ${s.p95Ms}`,
        `jenan_engine_pool_latency_ms{${lbl},quantile="1.0"} ${s.maxMs}`,
        '# HELP jenan_engine_pool_memory_rss_mb Process resident set size in megabytes',
        '# TYPE jenan_engine_pool_memory_rss_mb gauge',
        `jenan_engine_pool_memory_rss_mb{${lbl}} ${s.memoryRssMb}`,
        `jenan_engine_pool_uptime_seconds{${lbl}} ${s.uptimeSeconds}`,
      ].join('\n') + '\n';
    },
  };
}

async function withTimeout(promise, timeoutMs) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new DomainError(`Engine execution timed out after ${timeoutMs}ms`, 504);
          err.isTimeout = true;
          reject(err);
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Creates a standalone Isolated Operational Engines Worker server bound strictly
 * to one engine pool (`software`, `design`, `marketing`, or `all`).
 */
export function createEnginesWorkerServer(options = {}) {
  const runtimeEnv = options.env ?? process.env;
  const profile = resolvePoolProfile(
    options.pool ?? runtimeEnv.JENAN_ENGINE_POOL ?? 'all',
    options.enabledEngines ?? null,
  );

  const ownerBridgeSecretInput =
    options.poolOwnerSecret ??
    options.ownerBridgeSecret ??
    firstNonEmpty(
      runtimeEnv.JENAN_POOL_OWNER_SECRET,
      runtimeEnv.JENAN_ENGINES_OWNER_SECRET,
      runtimeEnv.JENAN_PORTAL_BRIDGE_SECRET,
    );
  const ownerBridgeSecret = ownerBridgeSecretInput
    ? envSecret(ownerBridgeSecretInput, 'Engines owner bridge secret')
    : null;

  const hasPoolTokensOption = typeof options.poolWorldTokensJSON === 'string' && options.poolWorldTokensJSON.trim() !== '';
  const hasLegacyTokensOption = typeof options.worldTokensJSON === 'string' && options.worldTokensJSON.trim() !== '';
  const hasPoolTokensEnv =
    !hasPoolTokensOption &&
    !hasLegacyTokensOption &&
    typeof runtimeEnv.JENAN_POOL_WORLD_TOKENS_JSON === 'string' &&
    runtimeEnv.JENAN_POOL_WORLD_TOKENS_JSON.trim() !== '';
  const poolScopedTokens = Boolean(options.poolScopedTokens ?? (hasPoolTokensOption || hasPoolTokensEnv));
  const rawWorldTokensJSON =
    firstNonEmpty(
      options.poolWorldTokensJSON,
      options.worldTokensJSON,
      runtimeEnv.JENAN_POOL_WORLD_TOKENS_JSON,
      runtimeEnv.JENAN_WORLD_TOKENS_JSON,
    ) ?? '{}';

  const worlds = tokensFromConfig(
    rawWorldTokensJSON,
    poolScopedTokens ? 'JENAN_POOL_WORLD_TOKENS_JSON' : 'JENAN_WORLD_TOKENS_JSON',
  );
  if (ownerBridgeSecret && worlds.some(([, token]) => safeEqual(token, ownerBridgeSecret))) {
    throw new Error('Engines owner secret must be distinct from all world credentials');
  }

  const defaultDbPath = fileURLToPath(new URL(`../../data/engines-worker-${profile.pool}.sqlite`, import.meta.url));
  const defaultStorageRoot = fileURLToPath(new URL(`../../data/engines-worker-artifacts-${profile.pool}`, import.meta.url));

  const dbPath = options.dbPath ?? runtimeEnv.JENAN_ENGINES_DB_PATH ?? defaultDbPath;
  const db = options.db ?? openWorkerStore(dbPath);
  ensureEngineGatewaySchema(db);
  ensurePilotTrioSchema(db);
  ensureCreativeStudioSchema(db);

  const storageRoot = options.storageRoot ?? runtimeEnv.JENAN_ENGINES_STORAGE_ROOT ?? defaultStorageRoot;
  const creativeStorageRoot = options.creativeStorageRoot ?? resolve(storageRoot, '_creative');
  const expectedOwnerUserId = (options.ownerUserId ?? runtimeEnv.JENAN_INTELLIGENCE_OWNER_USER_ID ?? '').trim() || null;
  const artifactTtlMs = Number.isFinite(options.artifactTtlMs) ? options.artifactTtlMs : 30 * 60_000;
  const dailyQuotaOverride = options.dailyQuotaOverride;
  const maxConcurrentJobs = Math.max(
    1,
    Math.min(
      64,
      Number(options.maxConcurrentJobs ?? runtimeEnv.JENAN_ENGINES_MAX_CONCURRENCY ?? profile.defaultMaxConcurrency) ||
        profile.defaultMaxConcurrency,
    ),
  );
  const jobTimeoutMs = Math.max(
    1_000,
    Math.min(120_000, Number(options.jobTimeoutMs ?? runtimeEnv.JENAN_ENGINES_JOB_TIMEOUT_MS ?? 45_000) || 45_000),
  );
  const telemetry = createPoolTelemetry(profile.pool, maxConcurrentJobs);
  const executeImpl = options.executeEngineJobImpl ?? executeEngineJob;

  // Strip paid AI keys from worker env so isolated workers NEVER hold LLM credentials.
  // Pool-scoped encryption keys (JENAN_POOL_ENCRYPTION*) take precedence over legacy env so
  // isolated pools like `marketing` encrypt pool-local tokens without holding core Vault keys.
  const workerEnv = Object.freeze({
    NODE_ENV: runtimeEnv.NODE_ENV,
    JENAN_ENCRYPTION: firstNonEmpty(runtimeEnv.JENAN_POOL_ENCRYPTION, runtimeEnv.JENAN_ENCRYPTION),
    JENAN_ENCRYPTION_KEYS: firstNonEmpty(runtimeEnv.JENAN_POOL_ENCRYPTION_KEYS, runtimeEnv.JENAN_ENCRYPTION_KEYS),
    JENAN_ENCRYPTION_ACTIVE_KEY: firstNonEmpty(runtimeEnv.JENAN_POOL_ENCRYPTION_ACTIVE_KEY, runtimeEnv.JENAN_ENCRYPTION_ACTIVE_KEY),
    JENAN_SOCIAL_LIVE_PUBLISH: runtimeEnv.JENAN_SOCIAL_LIVE_PUBLISH,
    JENAN_ROUTING_PROVIDER: runtimeEnv.JENAN_ROUTING_PROVIDER,
    JENAN_ROUTING_PROVIDER_URL: runtimeEnv.JENAN_ROUTING_PROVIDER_URL,
    JENAN_ROUTING_API_KEY: runtimeEnv.JENAN_ROUTING_API_KEY,
  });

  const production = runtimeEnv.NODE_ENV === 'production';
  const enforceImmunity =
    options.enforceImmunity === true ||
    runtimeEnv.JENAN_WORLD_IMMUNITY_ENFORCE === '1' ||
    production;

  const ownerControlSecret = firstNonEmpty(
    options.securityAuthorityConfig?.ownerSecret,
    runtimeEnv.JENAN_IMMUNITY_OWNER_CONTROL_SECRET,
  );
  const monitorControlSecret = firstNonEmpty(
    options.securityAuthorityConfig?.monitorSecret,
    runtimeEnv.JENAN_IMMUNITY_MONITOR_CONTROL_SECRET,
  );
  const reviewerControlSecret = firstNonEmpty(
    options.securityAuthorityConfig?.reviewerSecret,
    runtimeEnv.JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET,
  );
  const hasAnyControlSecrets = Boolean(
    options.securityAuthorityConfig ||
    ownerControlSecret ||
    monitorControlSecret ||
    reviewerControlSecret,
  );

  let worldGateway = null;
  let securityDb = null;
  let immunity = null;
  let holdsOwnerControlSecrets = Boolean(ownerControlSecret || options.securityAuthorityConfig);
  let useReadOnlyImmunity = false;

  if (enforceImmunity) {
    const separatePath = options.immunityDbPath ?? runtimeEnv.JENAN_IMMUNITY_DB_PATH;
    if (production && !options.immunityDb && (!separatePath || !isAbsolute(separatePath) || separatePath === ':memory:')) {
      throw new Error('Production engines worker requires dedicated absolute JENAN_IMMUNITY_DB_PATH');
    }
    useReadOnlyImmunity =
      !hasAnyControlSecrets &&
      (production || poolScopedTokens || options.readOnlyImmunity === true || isExistingReadOnlyFile(separatePath));

    if (useReadOnlyImmunity) {
      securityDb = options.immunityDb
        ? options.immunityDb
        : separatePath
          ? openReadOnlyImmunityStore(separatePath, { production })
          : db;
      immunity = createReadOnlyImmunityVerifier(securityDb, worlds);
      holdsOwnerControlSecrets = false;
    } else {
      securityDb = options.immunityDb
        ? options.immunityDb
        : separatePath
          ? openImmunityStore(separatePath, { production })
          : db;
      ensureWorldImmunitySchema(securityDb);
      const ownerUserId = expectedOwnerUserId || 'owner';
      const authorityConfig =
        options.securityAuthorityConfig ??
        (hasAnyControlSecrets
          ? {
              ownerUserId,
              monitorId: runtimeEnv.JENAN_IMMUNITY_MONITOR_ID,
              reviewerId: runtimeEnv.JENAN_IMMUNITY_REVIEWER_ID,
              ownerSecret: ownerControlSecret,
              monitorSecret: monitorControlSecret,
              reviewerSecret: reviewerControlSecret,
            }
          : null);
      const authority = authorityConfig ? createControlAuthority(authorityConfig) : null;
      holdsOwnerControlSecrets = Boolean(authority);
      immunity = createWorldImmunity(securityDb, {
        ownerUserId,
        authority,
        requireVerifiedActors: production,
      });
      for (const [world, token] of worlds) {
        if (!securityDb.prepare('SELECT world FROM immunity_worlds WHERE world=?').get(world)) {
          immunity.enrollWorld(world, token, {
            id: ownerUserId,
            role: 'SUPER_ADMIN',
            ...(authorityConfig ? { proof: authorityConfig.ownerSecret } : {}),
          });
        }
      }
    }

    let configuredPermissions;
    try {
      configuredPermissions =
        options.poolWorldPermissions ??
        options.worldPermissions ??
        JSON.parse(
          firstNonEmpty(
            options.poolWorldPermissionsJSON,
            options.worldPermissionsJSON,
            runtimeEnv.JENAN_POOL_WORLD_PERMISSIONS_JSON,
            runtimeEnv.JENAN_WORLD_PERMISSIONS_JSON,
          ) ?? '',
        );
    } catch {
      throw new Error('Trusted per-world permissions configuration is required for engines worker');
    }
    worldGateway = createWorldGatewayAdmission(immunity, {
      worldPermissions: configuredPermissions,
      maxBodyBytes: 120_000,
      maxEngineBodyBytes: MAX_ENGINE_HTTP_BODY_BYTES,
    });
  }

  const isolation = Object.freeze({
    mode: 'least-privilege-pool',
    pool: profile.pool,
    engines: [...profile.engines],
    holdsOwnerControlSecrets,
    holdsAiKeys: false,
    poolScopedTokens,
    immunityMode: !enforceImmunity
      ? 'disabled'
      : useReadOnlyImmunity
        ? 'read-only-verification'
        : 'control-authority',
  });

  const assertMountedOnPool = (engine) => {
    if (typeof engine !== 'string' || !profile.engineSet.has(engine)) {
      throw new DomainError(
        `Engine '${engine}' is not mounted on isolated worker pool '${profile.pool}' (mounted: ${profile.engines.join(', ')})`,
        403,
      );
    }
  };

  const resolveOwnerActor = (body) => {
    const actor = body?.actor;
    if (!actor || typeof actor !== 'object' || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
      throw new DomainError('SUPER_ADMIN owner actor is required', 403);
    }
    const actorId = actor.id.trim();
    if (production && !expectedOwnerUserId) {
      throw new DomainError('Owner identity is not configured on production engines worker', 503);
    }
    if (expectedOwnerUserId && !safeEqual(actorId, expectedOwnerUserId)) {
      throw new DomainError('Owner actor identity mismatch', 403);
    }
    return { id: actorId, role: 'SUPER_ADMIN' };
  };

  async function runGuardedExecution(jobArgs) {
    assertMountedOnPool(jobArgs.engine);
    if (!telemetry.tryAcquire()) {
      const err = new DomainError(
        `Isolated pool '${profile.pool}' at concurrency capacity (${maxConcurrentJobs}); retry shortly`,
        503,
      );
      err.retryAfter = '3';
      throw err;
    }
    const t0 = Date.now();
    try {
      const result = await withTimeout(
        executeImpl(db, jobArgs, {
          storageRoot,
          creativeStorageRoot,
          ...(dailyQuotaOverride !== undefined ? { dailyQuotaOverride } : {}),
          env: workerEnv,
        }),
        jobTimeoutMs,
      );
      telemetry.release(Date.now() - t0, true, false);
      return result;
    } catch (err) {
      telemetry.release(Date.now() - t0, false, Boolean(err?.isTimeout));
      throw err;
    }
  }

  const sweepIntervalMs = Number.isFinite(options.sweepIntervalMs) ? options.sweepIntervalMs : 5 * 60_000;
  let sweepTimer = null;
  if (artifactTtlMs > 0 && sweepIntervalMs > 0) {
    sweepTimer = setInterval(() => {
      try {
        purgeExpiredEngineArtifacts(db, { maxAgeMs: artifactTtlMs, storageRoot });
      } catch {
        // Non-fatal background sweep
      }
    }, sweepIntervalMs);
    sweepTimer.unref();
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;

      if (req.method === 'GET' && path === '/healthz') {
        return send(res, 200, {
          status: 'ok',
          service: 'jenan-core-engines-worker',
          version: '1.2.0-world-class-bulkhead',
          pool: profile.pool,
          poolNameAr: profile.nameAr,
          mountedEngines: [...profile.engines],
          isolatedFromIntelligenceVault: true,
          vaultRoutesExposed: false,
          aiKeysPresent: false,
          isolation,
          artifactTtlMinutes: Math.round(artifactTtlMs / 60_000),
          telemetry: telemetry.snapshot(),
          observedAt: new Date().toISOString(),
        });
      }

      // Owner-authenticated Engines Department inspection & execution routes
      if (
        path.startsWith('/api/owner/engines/') ||
        path.startsWith('/api/bridge/owner/engines/') ||
        path.startsWith('/api/v1/owner/engines/')
      ) {
        if (!ownerBridgeSecret) return send(res, 503, { error: 'Owner engines bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, ownerBridgeSecret)) return send(res, 401, { error: 'Unauthorized owner bridge' });

        const subPath = path.startsWith('/api/bridge/owner/engines/')
          ? path.slice('/api/bridge/owner/engines'.length)
          : path.startsWith('/api/v1/owner/engines/')
            ? path.slice('/api/v1/owner/engines'.length)
            : path.slice('/api/owner/engines'.length);

        if (req.method === 'GET' && subPath === '/metrics') {
          if (url.searchParams.get('format') === 'json') {
            return send(res, 200, { pool: profile.pool, isolation, telemetry: telemetry.snapshot(), storage: getEngineGatewayMetrics(db) });
          }
          const body = telemetry.toPrometheus();
          res.writeHead(200, {
            'content-type': 'text/plain; version=0.0.4; charset=utf-8',
            'content-length': Buffer.byteLength(body),
            'cache-control': 'no-store',
          });
          res.end(body);
          return;
        }
        if (req.method === 'GET' && (subPath === '/overview' || subPath === '/catalog')) {
          return send(res, 200, {
            service: 'JENAN CORE ENGINES WORKER',
            version: '1.2.0-world-class-bulkhead',
            pool: profile.pool,
            poolNameAr: profile.nameAr,
            mountedEngines: [...profile.engines],
            isolatedFromIntelligenceVault: true,
            vaultRoutesExposed: false,
            aiKeysPresent: false,
            isolation,
            artifactTtlMinutes: Math.round(artifactTtlMs / 60_000),
            observedAt: new Date().toISOString(),
            telemetry: telemetry.snapshot(),
            catalog: filterCatalogForPool(getCentralEngineCatalog(db, { world: 'owner' }), profile),
            metrics: getEngineGatewayMetrics(db),
            recentJobs: listEngineJobs(db, { world: 'owner', limit: 25 }),
          });
        }
        if (req.method === 'GET' && subPath === '/jobs') {
          const eng = url.searchParams.get('engine') || null;
          const lim = Number(url.searchParams.get('limit') || 30);
          return send(res, 200, { pool: profile.pool, jobs: listEngineJobs(db, { world: 'owner', engine: eng, limit: lim }) });
        }
        if (req.method === 'POST' && subPath === '/execute') {
          const b = await readJsonBody(req, MAX_ENGINE_HTTP_BODY_BYTES);
          const actor = resolveOwnerActor(b);
          const result = await runGuardedExecution({
            world: 'owner',
            engine: b.engine,
            operation: b.operation,
            payload: b.payload ?? {},
            actor,
            idempotencyKey: b.idempotencyKey ?? null,
          });
          return send(res, result.replayed ? 200 : 201, { ...result, pool: profile.pool });
        }
        if (req.method === 'POST' && subPath === '/purge-expired') {
          const b = await readJsonBody(req, 16_384);
          resolveOwnerActor(b);
          const maxAgeMs = Number.isFinite(Number(b.maxAgeMinutes))
            ? Math.max(0, Number(b.maxAgeMinutes)) * 60_000
            : artifactTtlMs;
          const purged = purgeExpiredEngineArtifacts(db, { maxAgeMs, storageRoot });
          return send(res, 200, { ok: true, pool: profile.pool, ...purged });
        }
        const ownerArtifactMatch = subPath.match(/^\/artifacts\/([^/]+)\/([^/]+)$/);
        if (req.method === 'GET' && ownerArtifactMatch) {
          const fileObj = readEngineArtifact(
            db,
            { world: 'owner', artifactId: ownerArtifactMatch[1], fileName: ownerArtifactMatch[2] },
            { storageRoot },
          );
          res.writeHead(200, {
            'content-type': fileObj.mimeType,
            'content-length': fileObj.buffer.length,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
            'x-jenan-sha256': fileObj.sha256,
            'x-jenan-pool': profile.pool,
            'content-disposition': `inline; filename="${fileObj.fileName}"`,
          });
          res.end(fileObj.buffer);
          return;
        }
        return send(res, 404, { error: 'Route unavailable' });
      }

      // World-authenticated operational engine routes (/api/engines/*, /api/v1/engines/* or /api/bridge/engines/*)
      if (path.startsWith('/api/engines/') || path.startsWith('/api/v1/engines/') || path.startsWith('/api/bridge/engines/')) {
        const auth = req.headers.authorization || '';
        const canonicalPath = normalizeBridgeAliasPath(path);
        let world;
        let admitted = null;
        if (worldGateway) {
          const declaredLength = req.headers['content-length'];
          const length = declaredLength === undefined ? null : Number(declaredLength);
          admitted = worldGateway.authorizeOperation({
            authorization: auth,
            method: req.method,
            path: canonicalPath,
            contentLength: length,
          });
          world = admitted.world;
        } else {
          const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
          const matches = worlds.filter(([, key]) => safeEqual(key, token));
          if (matches.length !== 1) return send(res, 401, { error: 'Unauthorized world' });
          world = matches[0][0];
        }

        const subPath = canonicalPath.slice('/api/bridge/engines'.length);
        if (req.method === 'GET' && subPath === '/catalog') {
          const catalog = filterCatalogForPool(getCentralEngineCatalog(db, { world }), profile);
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, catalog);
        }
        if (req.method === 'GET' && subPath === '/jobs') {
          const eng = url.searchParams.get('engine') || null;
          const lim = Number(url.searchParams.get('limit') || 30);
          const jobs = listEngineJobs(db, { world, engine: eng, limit: lim });
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, { pool: profile.pool, jobs });
        }
        if (req.method === 'POST' && subPath === '/execute') {
          const input = await readJsonBody(req, MAX_ENGINE_HTTP_BODY_BYTES);
          if (admitted) worldGateway.assertActive(admitted);
          const result = await runGuardedExecution({
            world,
            engine: input.engine,
            operation: input.operation,
            payload: input.payload ?? {},
            actor: { id: `world:${world}`, role: 'WORLD_SERVICE' },
            idempotencyKey: input.idempotencyKey ?? null,
          });
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, result.replayed ? 200 : 201, { ...result, pool: profile.pool });
        }
        const artMatch = subPath.match(/^\/artifacts\/([^/]+)\/([^/]+)$/);
        if (req.method === 'GET' && artMatch) {
          const fileObj = readEngineArtifact(
            db,
            { world, artifactId: artMatch[1], fileName: artMatch[2] },
            { storageRoot },
          );
          if (admitted) worldGateway.assertActive(admitted);
          const consume = url.searchParams.get('consume') === '1';
          if (consume) {
            deleteEngineArtifact(db, { world, artifactId: artMatch[1], fileName: artMatch[2] }, { storageRoot });
          }
          res.writeHead(200, {
            'content-type': fileObj.mimeType,
            'content-length': fileObj.buffer.length,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
            'x-jenan-sha256': fileObj.sha256,
            'x-jenan-pool': profile.pool,
            'x-jenan-consumed': consume ? 'true' : 'false',
            'content-disposition': `inline; filename="${fileObj.fileName}"`,
          });
          res.end(fileObj.buffer);
          return;
        }
        return send(res, 404, { error: 'Route unavailable' });
      }

      // Hard isolation: EVERY sovereign Intelligence World route returns 404!
      return send(res, 404, { error: 'Route unavailable' });
    } catch (err) {
      if (!res.headersSent) {
        if (err?.retryAfter) {
          return send(res, err.status || 503, { error: err.message }, { 'retry-after': err.retryAfter });
        }
        fail(res, err);
      }
    }
  });

  server.on('close', () => {
    if (sweepTimer) clearInterval(sweepTimer);
  });

  return { server, db, securityDb, immunity, isolation, storageRoot, profile, telemetry };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const host = process.env.JENAN_ENGINES_BIND_HOST ?? '127.0.0.1';
  if (!['127.0.0.1', '::1'].includes(host)) {
    throw new Error('Isolated engines worker only permits loopback binding (place behind TLS/mTLS proxy)');
  }
  const poolKey = (process.env.JENAN_ENGINE_POOL ?? 'all').trim().toLowerCase();
  const profile = ENGINE_WORKER_PROFILES[poolKey];
  if (!profile) throw new Error(`Invalid JENAN_ENGINE_POOL: ${poolKey}`);
  const port = Number(process.env.JENAN_ENGINES_PORT ?? profile.defaultPort);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('Invalid JENAN_ENGINES_PORT');
  }
  const { server, db, securityDb } = createEnginesWorkerServer({ pool: poolKey });
  const shutdown = () => {
    server.close(() => {
      try {
        db.close();
      } catch {
        // ignore
      }
      if (securityDb && securityDb !== db) {
        try {
          securityDb.close();
        } catch {
          // ignore
        }
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  server.listen(port, host, () => {
    console.log(`JENAN CORE ENGINES WORKER [pool=${poolKey}] listening on http://${host}:${port}`);
  });
}
