/**
 * Shared engine pool profiles, catalog filtering, and real in-process telemetry
 * reused by both `src/engines/worker-server.mjs` and `src/server.mjs`.
 */
import { CENTRAL_ENGINE_CATALOG } from './engine-gateway.mjs';
import { BUSINESS_ANALYSIS_CATALOG } from './business-analysis/index.mjs';
import { SPATIAL_MAPS_CATALOG } from './spatial-maps/index.mjs';

const ALL_ENGINE_KEYS = Object.keys(CENTRAL_ENGINE_CATALOG);

export const ENGINE_POOL_PROFILES = Object.freeze({
  software: Object.freeze({
    pool: 'software',
    nameAr: 'بيئة محركات عالم البرمجيات المعزولة (PDF / Excel / Word / Files / Clean)',
    nameEn: 'Isolated Software Engines Pool',
    defaultPort: 4321,
    defaultMaxConcurrency: 6,
    engines: Object.freeze(['pdf', 'sheets', 'docs', 'files', 'clean']),
    engineSet: new Set(['pdf', 'sheets', 'docs', 'files', 'clean']),
  }),
  design: Object.freeze({
    pool: 'design',
    nameAr: 'بيئة محركات التصميم والهوية والمطبوعات المعزولة (شعارات / بروشورات / خطابات / سيرة ذاتية / 300 DPI)',
    nameEn: 'Isolated Design, Brand & Documents Pool',
    defaultPort: 4322,
    defaultMaxConcurrency: 4,
    engines: Object.freeze(['creative', 'brand', 'brochure', 'documents']),
    engineSet: new Set(['creative', 'brand', 'brochure', 'documents']),
  }),
  marketing: Object.freeze({
    pool: 'marketing',
    nameAr: 'بيئة محركات التسويق والمواقع المعزولة (سوشيال / إعلانات وUTM / صفحات هبوط وSEO)',
    nameEn: 'Isolated Marketing, Social & Web Pool',
    defaultPort: 4323,
    defaultMaxConcurrency: 8,
    engines: Object.freeze(['social', 'ads', 'web']),
    engineSet: new Set(['social', 'ads', 'web']),
  }),
  'business-analysis': Object.freeze({
    pool: 'business-analysis',
    nameAr: 'بيئة محركات تحليلات وتشخيص عالم الأعمال المعزولة (7 تحليلية + 6 تشخيصية بـ decimal.js)',
    nameEn: 'Isolated Business Analysis & Diagnostics Pool',
    defaultPort: 4324,
    defaultMaxConcurrency: 12,
    engines: Object.freeze(Object.keys(BUSINESS_ANALYSIS_CATALOG)),
    engineSet: new Set(Object.keys(BUSINESS_ANALYSIS_CATALOG)),
  }),
  'spatial-maps': Object.freeze({
    pool: 'spatial-maps',
    nameAr: 'بيئة محركات الخرائط والذكاء المكاني المعزولة (ملاءمة المواقع / المسارات / السياج / الطبقات)',
    nameEn: 'Isolated Spatial Intelligence & Maps Pool',
    defaultPort: 4325,
    defaultMaxConcurrency: 10,
    engines: Object.freeze(Object.keys(SPATIAL_MAPS_CATALOG)),
    engineSet: new Set(Object.keys(SPATIAL_MAPS_CATALOG)),
  }),
  all: Object.freeze({
    pool: 'all',
    nameAr: 'ورشة المحركات الشاملة (كافة المحركات الـ 29 عبر 5 أحواض — وضع موحد)',
    nameEn: 'Unified Isolated Engines Worker',
    defaultPort: 4319,
    defaultMaxConcurrency: 8,
    engines: Object.freeze(ALL_ENGINE_KEYS),
    engineSet: new Set(ALL_ENGINE_KEYS),
  }),
});

export function resolvePoolProfile(poolInput, explicitEngines = null) {
  const key = String(poolInput || 'all').trim().toLowerCase();
  const base = ENGINE_POOL_PROFILES[key];
  if (!base) {
    throw new Error(`Unknown engine worker pool: ${key}. Expected one of: ${Object.keys(ENGINE_POOL_PROFILES).join(', ')}`);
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

export function filterCatalogForPool(catalog, profile) {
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

export function createPoolTelemetry(poolName, maxConcurrentJobs) {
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
