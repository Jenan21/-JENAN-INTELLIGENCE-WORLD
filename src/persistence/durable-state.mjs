/**
 * JENAN INTELLIGENCE WORLD — durable-state wiring for the real server process.
 * Kept out of `createServer` so unit tests and local development never open a network connection by accident.
 */
import { createStateVaultClient, restoreMissingDatabases, startDurableSnapshots, StateVaultError } from './state-vault.mjs';
import { ensureOperationsMonitorSchema, recordBackup } from '../monitoring/operations-monitor.mjs';

const DEFAULT_VAULT_ORIGIN = 'https://jenanpro.sa';
const ACTOR = Object.freeze({ id: 'system-state-vault', role: 'SUPER_ADMIN' });
/** One success record per database every 30 minutes keeps the backup ledger readable; failures are recorded at most every 10 minutes. */
const SUCCESS_RECORD_INTERVAL_MS = 30 * 60 * 1000;
const FAILURE_RECORD_INTERVAL_MS = 10 * 60 * 1000;

export function resolveDurableStateConfig(env = process.env) {
  const flag = String(env.JENAN_STATE_VAULT ?? '').trim();
  const production = env.NODE_ENV === 'production';
  if (flag === '0' || (!production && flag !== '1')) return null;
  const masterKey = (env.JENAN_VAULT_MASTER_KEY ?? '').trim();
  const bridgeSecret = (env.JENAN_PORTAL_BRIDGE_SECRET ?? '').trim();
  if (masterKey.length < 32 || bridgeSecret.length < 32) return null;
  return {
    baseUrl: (env.JENAN_STATE_VAULT_URL ?? '').trim() || DEFAULT_VAULT_ORIGIN,
    masterKey,
    bridgeSecret,
    targets: {
      factory: env.JENAN_DB_PATH,
      immunity: env.JENAN_IMMUNITY_DB_PATH,
    },
  };
}

function clientFor(config, fetchImpl, timeoutMs) {
  return createStateVaultClient({
    baseUrl: config.baseUrl,
    bridgeSecret: config.bridgeSecret,
    ...(fetchImpl ? { fetchImpl } : {}),
    ...(typeof timeoutMs === 'number' ? { timeoutMs } : {}),
  });
}

/** Called by the launcher BEFORE the server opens its databases. Never throws. */
export async function restoreDurableState({ env = process.env, log = () => {}, fetchImpl, timeoutMs = 12_000 } = {}) {
  const config = resolveDurableStateConfig(env);
  if (!config) { log([{ outcome: 'STATE_VAULT_DISABLED' }]); return []; }
  const targets = Object.fromEntries(Object.entries(config.targets).filter(([, file]) => typeof file === 'string' && file));
  try {
    return await restoreMissingDatabases({ targets, client: clientFor(config, fetchImpl, timeoutMs), masterKey: config.masterKey, log });
  } catch (error) {
    const report = [{ outcome: 'RESTORE_FAILED', code: error instanceof StateVaultError ? error.code : 'ERROR' }];
    log(report);
    return report;
  }
}

/** Called by the server process once its databases are open. Returns a controller (or null when disabled). */
export function attachDurableState({ db, securityDb, env = process.env, log = () => {}, fetchImpl, intervalMs } = {}) {
  const config = resolveDurableStateConfig(env);
  if (!config) return null;
  ensureOperationsMonitorSchema(db);
  const databases = { factory: db, ...(securityDb && securityDb !== db ? { immunity: securityDb } : {}) };
  const lastRecorded = new Map();
  const lastFailure = new Map();
  const controller = startDurableSnapshots({
    databases,
    client: clientFor(config, fetchImpl),
    masterKey: config.masterKey,
    ...(intervalMs ? { intervalMs } : {}),
    onResult: (result) => {
      const now = Date.now();
      if (result.ok && now - (lastRecorded.get(result.name) ?? 0) < SUCCESS_RECORD_INTERVAL_MS) return;
      if (!result.ok && now - (lastFailure.get(result.name) ?? 0) < FAILURE_RECORD_INTERVAL_MS) return;
      try {
        recordBackup(db, {
          provider: 'portal-state-vault',
          status: result.ok ? 'SUCCEEDED' : 'FAILED',
          storageKey: result.ok ? `${result.name}/${result.snapshot}` : null,
          checksum: result.ok ? result.sha256 : null,
          sizeBytes: result.ok ? result.bytes : null,
          error: result.ok ? null : `UPLOAD_${result.code}`,
        }, ACTOR);
        if (result.ok) lastRecorded.set(result.name, now);
        else lastFailure.set(result.name, now);
      } catch (error) {
        log({ stage: 'record-backup', code: error?.code ?? error?.name });
      }
    },
  });
  return controller;
}
