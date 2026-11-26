/**
 * Multi-Process OS Bulkhead Supervisor for JENAN CORE ENGINES.
 *
 * Launches all 5 independent engine pools:
 *   `software:4321`, `design:4322`, `marketing:4323`,
 *   `business-analysis:4324`, `spatial-maps:4325`
 * in their OWN independent OS child processes so an OOM or crash in one pool
 * NEVER affects the other pools and automatically recovers with capped backoff.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WORKER_ENTRY = fileURLToPath(new URL('../src/engines/worker-server.mjs', import.meta.url));
const POOLS = [
  { pool: 'software', port: Number(process.env.JENAN_ENGINES_SOFTWARE_PORT ?? 4321) },
  { pool: 'design', port: Number(process.env.JENAN_ENGINES_DESIGN_PORT ?? 4322) },
  { pool: 'marketing', port: Number(process.env.JENAN_ENGINES_MARKETING_PORT ?? 4323) },
  { pool: 'business-analysis', port: Number(process.env.JENAN_ENGINES_BUSINESS_ANALYSIS_PORT ?? 4324) },
  { pool: 'spatial-maps', port: Number(process.env.JENAN_ENGINES_SPATIAL_MAPS_PORT ?? 4325) },
];

const children = new Map();
let shuttingDown = false;

function launchPool(spec, attempt = 0) {
  if (shuttingDown) return;
  const child = spawn(process.execPath, [WORKER_ENTRY], {
    stdio: 'inherit',
    env: {
      ...process.env,
      JENAN_ENGINE_POOL: spec.pool,
      JENAN_ENGINES_PORT: String(spec.port),
    },
  });
  children.set(spec.pool, child);
  console.log(`[supervisor] started isolated pool=${spec.pool} pid=${child.pid} port=${spec.port}`);

  child.on('exit', (code, signal) => {
    children.delete(spec.pool);
    if (shuttingDown) return;
    const nextAttempt = attempt + 1;
    const delayMs = Math.min(30_000, 1000 * 2 ** Math.min(5, nextAttempt - 1));
    console.error(
      `[supervisor] pool=${spec.pool} exited (code=${code}, signal=${signal}); other pools unaffected; restarting in ${delayMs}ms`,
    );
    setTimeout(() => launchPool(spec, nextAttempt), delayMs).unref();
  });
}

function shutdown(sig) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[supervisor] received ${sig}; gracefully stopping ${children.size} isolated engine pools`);
  for (const [, child] of children) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
  setTimeout(() => process.exit(0), 3_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const spec of POOLS) {
  launchPool(spec);
}
