/**
 * Atomic SQLite online backup (VACUUM INTO) and isolated restore-drill verifier
 * for JENAN Intelligence World Factory (factory DB + separate immunity DB).
 *
 * Usage:
 *   node scripts/backup-and-restore-drill.mjs --drill
 *   node scripts/backup-and-restore-drill.mjs --factory-db=/abs/factory.sqlite --immunity-db=/abs/immunity.sqlite --backup-dir=/abs/backups
 */
import { createHash, generateKeyPairSync } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { openImmunityStore } from '../src/security/immunity-store.mjs';
import { createWorldImmunity, verifyWorldImmunityAudit } from '../src/security/world-immunity.mjs';
import { createAuditCheckpoint, verifyAuditCheckpoint } from '../src/security/audit-checkpoint.mjs';
import { verifyDocumentChain, documentWork } from '../src/documents/center.mjs';
import { recordBackup, recordRestoreDrill } from '../src/monitoring/operations-monitor.mjs';
import { generateKey, parseKeyRing, sealEnvelope, openEnvelope } from '../src/security/crypto-envelope.mjs';

const sha256File = (filePath) => createHash('sha256').update(readFileSync(filePath)).digest('hex');

function tableRowCounts(db) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC").all();
  const counts = {};
  for (const { name } of tables) {
    if (!/^[A-Za-z0-9_]+$/.test(name)) continue;
    counts[name] = db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n;
  }
  return counts;
}

function integrityOk(db) {
  const row = db.prepare('PRAGMA integrity_check').get();
  return row && Object.values(row)[0] === 'ok';
}

function escapeSqlString(value) {
  return value.replace(/'/g, "''");
}

export function performBackupAndRestoreDrill({ factoryDbPath, immunityDbPath, backupDir, actor, encryptionRing = null }) {
  for (const [label, p] of [['factoryDbPath', factoryDbPath], ['immunityDbPath', immunityDbPath], ['backupDir', backupDir]]) {
    if (!p || !isAbsolute(p)) throw new Error(`${label} must be an absolute path`);
  }
  if (resolve(factoryDbPath) === resolve(immunityDbPath)) {
    throw new Error('Factory DB and Immunity DB must be separate files');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runBackupDir = join(backupDir, `backup-${stamp}`);
  mkdirSync(runBackupDir, { recursive: true, mode: 0o700 });
  chmodSync(runBackupDir, 0o700);

  const factoryBackupFile = join(runBackupDir, 'factory.sqlite');
  const immunityBackupFile = join(runBackupDir, 'immunity.sqlite');

  const sourceFactoryDb = openStore(factoryDbPath);
  const sourceImmunityDb = openImmunityStore(immunityDbPath, { production: true });

  let sourceFactoryCounts;
  let sourceImmunityCounts;
  let sourceWorlds;
  let checkpoint;
  let publicKey;

  try {
    sourceFactoryCounts = tableRowCounts(sourceFactoryDb);
    sourceImmunityCounts = tableRowCounts(sourceImmunityDb);
    sourceWorlds = sourceImmunityDb.prepare('SELECT world, mode, epoch FROM immunity_worlds ORDER BY world ASC').all();

    if (sourceWorlds.length) {
      const pair = generateKeyPairSync('ed25519');
      publicKey = pair.publicKey;
      checkpoint = createAuditCheckpoint(sourceImmunityDb, sourceWorlds[0].world, pair.privateKey);
    }

    // Atomic online SQLite backup via VACUUM INTO (WAL-safe, never raw cp)
    sourceFactoryDb.exec(`VACUUM INTO '${escapeSqlString(factoryBackupFile)}'`);
    sourceImmunityDb.exec(`VACUUM INTO '${escapeSqlString(immunityBackupFile)}'`);
    chmodSync(factoryBackupFile, 0o600);
    chmodSync(immunityBackupFile, 0o600);

    const factorySha = sha256File(factoryBackupFile);
    const immunitySha = sha256File(immunityBackupFile);
    const factorySize = statSync(factoryBackupFile).size;
    const immunitySize = statSync(immunityBackupFile).size;

    const manifest = {
      createdAt: new Date().toISOString(),
      factory: { sha256: factorySha, sizeBytes: factorySize, tables: Object.keys(sourceFactoryCounts).length, rowCounts: sourceFactoryCounts },
      immunity: { sha256: immunitySha, sizeBytes: immunitySize, tables: Object.keys(sourceImmunityCounts).length, rowCounts: sourceImmunityCounts, worlds: sourceWorlds },
    };

    const manifestPath = join(runBackupDir, 'manifest.json');
    const aad = `factory|system|backup|${stamp}|manifest`;
    const manifestPayload = encryptionRing ? sealEnvelope(manifest, aad, encryptionRing) : manifest;
    writeFileSync(manifestPath, JSON.stringify(manifestPayload, null, 2), { mode: 0o600 });

    // Record backups in operational ledger
    const backupRec = recordBackup(sourceFactoryDb, {
      provider: 'local-sqlite-vacuum-into',
      storageKey: runBackupDir,
      checksum: `sha256:${factorySha}:${immunitySha}`,
      sizeBytes: factorySize + immunitySize,
      status: 'SUCCEEDED',
    }, actor);

    // Isolated Restore Drill into brand-new owner-only directory
    const restoreDir = mkdtempSync(join(tmpdir(), 'jenan-restore-drill-'));
    chmodSync(restoreDir, 0o700);
    const restoredFactoryPath = join(restoreDir, 'restored-factory.sqlite');
    const restoredImmunityPath = join(restoreDir, 'restored-immunity.sqlite');

    try {
      const parsedManifestRaw = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const verifiedManifest = encryptionRing ? openEnvelope(parsedManifestRaw, aad, encryptionRing) : parsedManifestRaw;

      const copyAndVerify = (src, dest, expectedSha) => {
        const bytes = readFileSync(src);
        const actualSha = createHash('sha256').update(bytes).digest('hex');
        if (actualSha !== expectedSha) throw new Error(`Backup checksum mismatch for ${src}`);
        writeFileSync(dest, bytes, { mode: 0o600 });
        chmodSync(dest, 0o600);
      };

      copyAndVerify(factoryBackupFile, restoredFactoryPath, verifiedManifest.factory.sha256);
      copyAndVerify(immunityBackupFile, restoredImmunityPath, verifiedManifest.immunity.sha256);

      const restoredFactoryDb = new DatabaseSync(restoredFactoryPath);
      const restoredImmunityDb = openImmunityStore(restoredImmunityPath, { production: true });
      try {
        const factoryIntegrity = integrityOk(restoredFactoryDb);
        const immunityIntegrity = integrityOk(restoredImmunityDb);
        const docChain = verifyDocumentChain(restoredFactoryDb);
        const restoredFactoryCounts = tableRowCounts(restoredFactoryDb);
        const restoredImmunityCounts = tableRowCounts(restoredImmunityDb);
        const restoredWorlds = restoredImmunityDb.prepare('SELECT world, mode, epoch FROM immunity_worlds ORDER BY world ASC').all();

        const factoryCountsMatch = JSON.stringify(restoredFactoryCounts) === JSON.stringify(sourceFactoryCounts);
        const immunityCountsMatch = JSON.stringify(restoredImmunityCounts) === JSON.stringify(sourceImmunityCounts);
        const worldsPreserved = JSON.stringify(restoredWorlds) === JSON.stringify(sourceWorlds);
        const auditChecks = restoredWorlds.map((w) => ({ world: w.world, ...verifyWorldImmunityAudit(restoredImmunityDb, w.world) }));
        const checkpointValid = checkpoint && publicKey ? verifyAuditCheckpoint(restoredImmunityDb, checkpoint, publicKey) : null;

        const allOk = Boolean(
          factoryIntegrity &&
          immunityIntegrity &&
          docChain.valid &&
          factoryCountsMatch &&
          immunityCountsMatch &&
          worldsPreserved &&
          auditChecks.every((a) => a.valid) &&
          (checkpointValid === null || checkpointValid === true),
        );

        const drillRec = recordRestoreDrill(sourceFactoryDb, {
          backupId: backupRec.id,
          target: restoreDir,
          status: allOk ? 'SUCCEEDED' : 'FAILED',
          evidence: {
            factoryIntegrity,
            immunityIntegrity,
            documentChainValid: docChain.valid,
            factoryCountsMatch,
            immunityCountsMatch,
            worldsPreserved,
            checkpointValid,
            manifestEncrypted: Boolean(encryptionRing),
          },
        }, actor);

        return {
          ok: allOk,
          backupId: backupRec.id,
          drillId: drillRec.id,
          backupDir: runBackupDir,
          factorySha256: factorySha,
          immunitySha256: immunitySha,
          factoryTables: Object.keys(sourceFactoryCounts).length,
          immunityTables: Object.keys(sourceImmunityCounts).length,
          factoryIntegrity,
          immunityIntegrity,
          documentChainValid: docChain.valid,
          factoryCountsMatch,
          immunityCountsMatch,
          worldsPreserved,
          checkpointValid,
          manifestEncrypted: Boolean(encryptionRing),
        };
      } finally {
        restoredFactoryDb.close();
        restoredImmunityDb.close();
      }
    } finally {
      rmSync(restoreDir, { recursive: true, force: true });
    }
  } finally {
    sourceFactoryDb.close();
    sourceImmunityDb.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args.includes('--drill')) {
    const base = mkdtempSync(join(tmpdir(), 'jenan-backup-drill-staging-'));
    chmodSync(base, 0o700);
    const factoryDir = join(base, 'var-lib-jenan-factory');
    const securityDir = join(base, 'var-lib-jenan-security');
    const backupDir = join(base, 'var-backups-jenan');
    mkdirSync(factoryDir, { mode: 0o700 });
    mkdirSync(securityDir, { mode: 0o700 });
    mkdirSync(backupDir, { mode: 0o700 });

    const factoryDbPath = join(factoryDir, 'jenan-intelligence.sqlite');
    const immunityDbPath = join(securityDir, 'world-immunity.sqlite');
    const owner = { id: 'drill-owner', role: 'SUPER_ADMIN' };
    const monitor = { id: 'drill-monitor', role: 'SECURITY_MONITOR' };

    const fdb = openStore(factoryDbPath);
    const idb = openImmunityStore(immunityDbPath, { production: true });
    try {
      initializePrivateFactoryStore(fdb, { securityDb: idb });
      documentWork(fdb, {
        idempotencyKey: 'drill-doc-001',
        kind: 'TEST_REPORT',
        world: 'business',
        title: 'Staging Backup and Restore Drill Evidence',
        specialty: 'operations',
        authorId: owner.id,
        rightsBasis: 'JENAN_ORIGINAL_CLAIM',
        rightsClaimant: 'JENAN PRO',
        sourceReference: 'scripts/backup-and-restore-drill.mjs',
        evidenceReference: 'drill://backup-restore-01',
        summary: 'Proves atomic SQLite VACUUM INTO backup and isolated restore integrity.',
        aiContribution: 'AI_ASSISTED',
      }, owner);
      const imm = createWorldImmunity(idb, { ownerUserId: owner.id });
      imm.enrollWorld('business', 'b'.repeat(64), owner);
      imm.enrollWorld('commerce', 'c'.repeat(64), owner);
      // Quarantine one world to verify quarantine persists cleanly through backup & restore
      imm.quarantine('commerce', 'SUSPECTED_COMPROMISE', 'drill-quarantine-01', monitor);
    } finally {
      fdb.close();
      idb.close();
    }

    const ring = parseKeyRing(JSON.stringify({ 'drill-k1': generateKey() }), 'drill-k1');
    try {
      const report = performBackupAndRestoreDrill({
        factoryDbPath,
        immunityDbPath,
        backupDir,
        actor: owner,
        encryptionRing: ring,
      });
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exitCode = 1;
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  } else {
    const getArg = (prefix) => args.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';
    const factoryDbPath = getArg('--factory-db=') || process.env.JENAN_DB_PATH;
    const immunityDbPath = getArg('--immunity-db=') || process.env.JENAN_IMMUNITY_DB_PATH;
    const backupDir = getArg('--backup-dir=');
    const ownerId = process.env.JENAN_INTELLIGENCE_OWNER_USER_ID || 'ops-owner';
    const report = performBackupAndRestoreDrill({
      factoryDbPath,
      immunityDbPath,
      backupDir,
      actor: { id: ownerId, role: 'SUPER_ADMIN' },
    });
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  }
}
