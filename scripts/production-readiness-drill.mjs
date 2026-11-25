/**
 * Production-mode operational drill (local isolated staging simulation) for
 * JENAN Intelligence World Factory.
 *
 * Exercises REAL NODE_ENV=production behavior with:
 * - Separate 0700/0600 persistent SQLite volumes (factory DB + immunity DB)
 * - Distinct 3-actor control-plane authority (owner / monitor / reviewer)
 * - JENAN_PRELAUNCH_LOCK=1 (HTTP 423 on frozen actions, buttonEnabled=false)
 * - Prototype login/SSO/admin routes disabled (HTTP 404)
 * - Exact Business World BFF isOverview() contract check
 * - Outage fail-closed check + quarantine persistence across server restart
 * - Dual-probe + independent security reviewer + owner recovery with new secret
 * - Atomic backup + isolated restore drill + Ed25519 signed audit checkpoint
 *
 * ZERO public exposure, ZERO paid services, ZERO autonomous robots.
 */
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../src/server.mjs';
import { createOwnerPortalClient, createWorldBridgeClient, BridgeClientError } from '../src/bridge-client.mjs';
import { createControlAuthority } from '../src/security/control-authority.mjs';
import { createWorldImmunity } from '../src/security/world-immunity.mjs';
import { openImmunityStore } from '../src/security/immunity-store.mjs';
import { createAuditCheckpoint, verifyAuditCheckpoint } from '../src/security/audit-checkpoint.mjs';
import { generateKey, parseKeyRing } from '../src/security/crypto-envelope.mjs';
import { auditProductionEnvironment } from './verify-secret-injection.mjs';
import { performBackupAndRestoreDrill } from './backup-and-restore-drill.mjs';

const randSecret = () => randomBytes(32).toString('hex');

async function runDrill() {
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';

  const stagingRoot = mkdtempSync(join(tmpdir(), 'jenan-prod-drill-'));
  chmodSync(stagingRoot, 0o700);
  const factoryDir = join(stagingRoot, 'var-lib-jenan-factory');
  const securityDir = join(stagingRoot, 'var-lib-jenan-security');
  const backupDir = join(stagingRoot, 'var-backups-jenan');
  mkdirSync(factoryDir, { mode: 0o700 });
  mkdirSync(securityDir, { mode: 0o700 });
  mkdirSync(backupDir, { mode: 0o700 });

  const factoryDbPath = join(factoryDir, 'jenan-intelligence.sqlite');
  const immunityDbPath = join(securityDir, 'world-immunity.sqlite');

  const ownerSecret = randSecret();
  const reviewerSecret = randSecret();
  const portalSecret = randSecret();
  const businessSecret = randSecret();
  const commerceSecret = randSecret();
  const ownerControlSecret = randSecret();
  const monitorControlSecret = randSecret();
  const reviewerControlSecret = randSecret();
  const encKey1 = generateKey();

  const ownerUserId = 'owner-prod-drill-01';
  const monitorId = 'monitor-prod-drill-01';
  const reviewerId = 'reviewer-prod-drill-01';

  const worldPermissions = {
    business: { operations: ['orders:create', 'orders:read', 'results:read'] },
    commerce: { operations: ['orders:create', 'orders:read', 'results:read'] },
  };

  const drillEnv = {
    NODE_ENV: 'production',
    JENAN_PRELAUNCH_LOCK: '1',
    JENAN_WORLD_IMMUNITY_ENFORCE: '1',
    JENAN_REQUIRE_HTTPS: '1',
    JENAN_BIND_HOST: '127.0.0.1',
    JENAN_PORT: '4317',
    JENAN_DB_PATH: factoryDbPath,
    JENAN_IMMUNITY_DB_PATH: immunityDbPath,
    JENAN_OWNER_SECRET: ownerSecret,
    JENAN_REVIEWER_SECRET: reviewerSecret,
    JENAN_PORTAL_BRIDGE_SECRET: portalSecret,
    JENAN_WORLD_TOKENS_JSON: JSON.stringify({ business: businessSecret, commerce: commerceSecret }),
    JENAN_WORLD_PERMISSIONS_JSON: JSON.stringify(worldPermissions),
    JENAN_INTELLIGENCE_OWNER_USER_ID: ownerUserId,
    JENAN_IMMUNITY_MONITOR_ID: monitorId,
    JENAN_IMMUNITY_REVIEWER_ID: reviewerId,
    JENAN_IMMUNITY_OWNER_CONTROL_SECRET: ownerControlSecret,
    JENAN_IMMUNITY_MONITOR_CONTROL_SECRET: monitorControlSecret,
    JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET: reviewerControlSecret,
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ 'k-2026': encKey1 }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k-2026',
  };

  const envAudit = auditProductionEnvironment(drillEnv);
  if (!envAudit.ok) throw new Error(`Secret audit failed: ${JSON.stringify(envAudit)}`);

  const authorityConfig = {
    ownerUserId,
    monitorId,
    reviewerId,
    ownerSecret: ownerControlSecret,
    monitorSecret: monitorControlSecret,
    reviewerSecret: reviewerControlSecret,
  };

  const startServer = async () => {
    const inst = createServer({
      dbPath: factoryDbPath,
      immunityDbPath,
      ownerSecret,
      reviewerSecret,
      portalSecret,
      ownerUserId,
      securityAuthorityConfig: authorityConfig,
      worldTokensJSON: drillEnv.JENAN_WORLD_TOKENS_JSON,
      worldPermissions,
      enforceImmunity: true,
      disableLegacyOwnerAuth: true,
      prelaunchLock: true,
    });
    await new Promise((r) => inst.server.listen(0, '127.0.0.1', r));
    return { ...inst, baseUrl: `http://127.0.0.1:${inst.server.address().port}` };
  };

  let instance = await startServer();
  const evidence = {};

  try {
    const ownerClient = createOwnerPortalClient({ baseUrl: instance.baseUrl, portalToken: portalSecret });
    const businessClient = createWorldBridgeClient({ baseUrl: instance.baseUrl, worldToken: businessSecret });
    const commerceClient = createWorldBridgeClient({ baseUrl: instance.baseUrl, worldToken: commerceSecret });

    // 1. Prototype routes disabled in production
    const loginRes = await fetch(`${instance.baseUrl}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const ssoRes = await fetch(`${instance.baseUrl}/api/owner/sso`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const adminRes = await fetch(`${instance.baseUrl}/api/admin/overview`);
    evidence.prototypeRoutesDisabled = loginRes.status === 404 && ssoRes.status === 404 && adminRes.status === 404;

    // 2. Owner overview contract + PREPARATION_LOCKED + immunity ON
    const overview = await ownerClient.getOverview();
    evidence.ownerOverviewOk = overview.name === 'JENAN INTELLIGENCE WORLD' &&
      overview.readiness.phase === 'PREPARATION_LOCKED' &&
      overview.readiness.activation.buttonEnabled === false &&
      overview.immunity.enforcement === 'ON' &&
      overview.immunity.active === 2 &&
      overview.factory.executableRobotsProducedByThisFactory === 0;

    // 3. Frozen order creation returns HTTP 423 while PREPARATION_LOCKED is enabled
    const lockedRes = await fetch(`${instance.baseUrl}/api/bridge/orders`, {
      method: 'POST',
      headers: { authorization: `Bearer ${businessSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ idempotencyKey: 'prod-lock-check', kind: 'ROBOT', title: 'Locked', description: 'Must return 423', specialization: 'market' }),
    });
    evidence.prelaunchLock423 = lockedRes.status === 423;

    // 4. Read-only world orders works while active, unauthorized fails closed
    const bizRead = await businessClient.getOrders();
    const anonOverview = await fetch(`${instance.baseUrl}/api/bridge/owner/overview`);
    evidence.authorizedReadAndAnonDenied = Array.isArray(bizRead.orders) && anonOverview.status === 401;

    // 5. Verified 3-actor quarantine + commerce continuity + server outage + restart persistence
    const authority = createControlAuthority(authorityConfig);
    const imm = createWorldImmunity(instance.securityDb, { ownerUserId, authority, requireVerifiedActors: true });
    imm.quarantine('business', 'SUSPECTED_COMPROMISE', 'prod-drill-incident-01', { id: monitorId, role: 'SECURITY_MONITOR', proof: monitorControlSecret });

    const quarantinedStatus = (await fetch(`${instance.baseUrl}/api/bridge/orders`, {
      headers: { authorization: `Bearer ${businessSecret}` },
    })).status;
    const commerceHealthy = Array.isArray((await commerceClient.getOrders()).orders);
    evidence.quarantineIsolatedBusinessOnly = quarantinedStatus === 401 && commerceHealthy;

    // Outage simulation
    await new Promise((r) => instance.server.close(r));
    instance.db.close();
    instance.securityDb.close();

    let outageFailedClosed = false;
    try { await commerceClient.getOrders(); } catch (e) { outageFailedClosed = e instanceof BridgeClientError; }
    evidence.outageFailClosed = outageFailedClosed;

    // Backup & Restore drill while business is quarantined (proves quarantine survives backup+restore!)
    const ring = parseKeyRing(drillEnv.JENAN_ENCRYPTION_KEYS, 'k-2026');
    const stageRoot = join(stagingRoot, 'run-jenan-backup-stage');
    mkdirSync(stageRoot, { mode: 0o700 });
    const backupDrill = performBackupAndRestoreDrill({
      factoryDbPath,
      immunityDbPath,
      backupDir,
      stagingRoot: stageRoot,
      actor: { id: ownerUserId, role: 'SUPER_ADMIN' },
      encryptionRing: ring,
      allowTmpStaging: true,
    });
    evidence.backupAndRestoreDrill = {
      ok: backupDrill.ok && backupDrill.artifactsEncrypted && backupDrill.plaintextLeftovers === 0,
      artifactsEncrypted: backupDrill.artifactsEncrypted,
      manifestEncrypted: backupDrill.manifestEncrypted,
      storedArtifacts: backupDrill.storedArtifacts,
      plaintextLeftovers: backupDrill.plaintextLeftovers,
      factoryIntegrity: backupDrill.factoryIntegrity,
      immunityIntegrity: backupDrill.immunityIntegrity,
      worldsPreserved: backupDrill.worldsPreserved,
      checkpointValid: backupDrill.checkpointValid,
    };

    // Restart server: verify quarantine persisted on disk
    instance = await startServer();
    const afterRestartStatus = (await fetch(`${instance.baseUrl}/api/bridge/orders`, {
      headers: { authorization: `Bearer ${businessSecret}` },
    })).status;
    evidence.quarantinePersistedAcrossRestart = afterRestartStatus === 401;

    // 6. Verified 3-actor recovery (owner stages new secret -> monitor 2 probes -> reviewer attests -> owner approves)
    const secDb = openImmunityStore(immunityDbPath, { production: true });
    try {
      const recImm = createWorldImmunity(secDb, { ownerUserId, authority, requireVerifiedActors: true });
      const rotatedSecret = randSecret();
      recImm.stageRecovery(
        'business',
        rotatedSecret,
        { cleanWorkload: true, securityScan: true, storageIntegrity: true, credentialsRotated: true },
        'prod-drill-recovery-dossier-01',
        { id: ownerUserId, role: 'SUPER_ADMIN', proof: ownerControlSecret },
      );
      recImm.recordRecoveryProbe('business', true, 'probe-1-clean', { id: monitorId, role: 'SECURITY_MONITOR', proof: monitorControlSecret });
      recImm.recordRecoveryProbe('business', true, 'probe-2-clean', { id: monitorId, role: 'SECURITY_MONITOR', proof: monitorControlSecret });
      recImm.attestRecovery('business', 'independent-security-attestation-01', { id: reviewerId, role: 'SECURITY_REVIEWER', proof: reviewerControlSecret });
      recImm.approveRecovery('business', { id: ownerUserId, role: 'SUPER_ADMIN', proof: ownerControlSecret });

      const oldDead = (await fetch(`${instance.baseUrl}/api/bridge/orders`, {
        headers: { authorization: `Bearer ${businessSecret}` },
      })).status === 401;
      const rotatedClient = createWorldBridgeClient({ baseUrl: instance.baseUrl, worldToken: rotatedSecret });
      const newWorks = Array.isArray((await rotatedClient.getOrders()).orders);

      const { privateKey, publicKey } = generateKeyPairSync('ed25519');
      const cp = createAuditCheckpoint(secDb, 'business', privateKey);
      const cpValid = verifyAuditCheckpoint(secDb, cp, publicKey);

      evidence.recoveryVerified = oldDead && newWorks && cpValid;
    } finally {
      secDb.close();
    }

    const allPassed = Object.values(evidence).every((v) => (typeof v === 'object' ? v.ok === true : v === true));
    console.log(JSON.stringify({
      ok: allPassed,
      mode: 'LOCAL_PRODUCTION_SIMULATION_DRILL',
      secretAudit: { ok: envAudit.ok, passed: envAudit.passed, total: envAudit.total },
      evidence,
      prelaunchPhase: 'PREPARATION_LOCKED',
      publicInternetExposed: false,
      paidServicesActivated: false,
      executableRobotsProduced: 0,
    }, null, 2));
    if (!allPassed) process.exitCode = 1;
  } finally {
    await new Promise((r) => instance.server.close(r)).catch(() => {});
    try { instance.db.close(); } catch { /* already closed */ }
    try { instance.securityDb.close(); } catch { /* already closed */ }
    rmSync(stagingRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
}

runDrill().catch((err) => {
  console.error('Production readiness drill failed:', err.message);
  process.exitCode = 1;
});
