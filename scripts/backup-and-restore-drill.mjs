/**
 * Atomic SQLite online backup (VACUUM INTO) with MANDATORY AES-256-GCM encryption
 * of BOTH SQLite artifacts (factory.sqlite.enc & immunity.sqlite.enc) AND manifest.json,
 * followed by isolated decryption & restore-drill verification.
 *
 * Security guarantees:
 * - Fail-closed: refuses to write backups without a valid KeyRing (never stores plaintext .sqlite in backupDir).
 * - Staging hygiene: VACUUM INTO runs in an ephemeral 0700 staging directory, then files are encrypted
 *   with chunked AES-256-GCM (unique DEK + per-chunk nonce + index/finality AAD), DEKs are wrapped via
 *   src/security/crypto-envelope.mjs KeyRing, and temporary plaintext staging files are zero-wiped & unlinked.
 * - Zero secret leakage: no master keys, DEKs, or plaintext SQLite data are ever logged.
 *
 * Usage:
 *   node scripts/backup-and-restore-drill.mjs --drill
 *   JENAN_ENCRYPTION=on JENAN_ENCRYPTION_KEYS='...' JENAN_ENCRYPTION_ACTIVE_KEY='...' \
 *     node scripts/backup-and-restore-drill.mjs --factory-db=/abs/factory.sqlite --immunity-db=/abs/immunity.sqlite --backup-dir=/abs/backups
 */
import { createCipheriv, createDecipheriv, createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import {
  chmodSync, closeSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync,
  readFileSync, readSync, realpathSync, rmSync, statSync, unlinkSync, writeFileSync, writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { openImmunityStore } from '../src/security/immunity-store.mjs';
import { createWorldImmunity, verifyWorldImmunityAudit } from '../src/security/world-immunity.mjs';
import { createAuditCheckpoint, verifyAuditCheckpoint } from '../src/security/audit-checkpoint.mjs';
import { verifyDocumentChain, documentWork } from '../src/documents/center.mjs';
import { recordBackup, recordRestoreDrill } from '../src/monitoring/operations-monitor.mjs';
import { KeyRing, generateKey, parseKeyRing, sealEnvelope, openEnvelope } from '../src/security/crypto-envelope.mjs';
import { readFactoryEncryptionConfig } from '../src/security/encryption-policy.mjs';

const CHUNK_BYTES = 65_536;
const TAG_BYTES = 16;
const BACKUP_FORMAT_VERSION = 'jenan-sqlite-enc-v1';

const sha256File = (filePath) => createHash('sha256').update(readFileSync(filePath)).digest('hex');

function secureDeleteFile(filePath) {
  if (!filePath || !existsSync(filePath)) return;
  try {
    const size = statSync(filePath).size;
    if (size > 0) {
      const fd = openSync(filePath, 'r+');
      try {
        const zeros = Buffer.alloc(Math.min(size, CHUNK_BYTES));
        let offset = 0;
        while (offset < size) {
          const toWrite = Math.min(zeros.length, size - offset);
          writeSync(fd, zeros, 0, toWrite, offset);
          offset += toWrite;
        }
      } finally {
        closeSync(fd);
      }
    }
  } finally {
    try { unlinkSync(filePath); } catch { /* ignore if already removed */ }
  }
}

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

function chunkIv(noncePrefix, index) {
  const iv = Buffer.alloc(12);
  noncePrefix.copy(iv, 0, 0, 8);
  iv.writeUInt32BE(index, 8);
  return iv;
}

function chunkAad(aad, index, isFinal) {
  return Buffer.from(`jenan-backup/1/chunk|${aad}|${index}|${isFinal ? 1 : 0}`, 'utf8');
}

/**
 * Encrypts a binary SQLite file into an authenticated chunked AES-256-GCM artifact (.enc)
 * with a fresh 256-bit DEK wrapped inside a KeyRing envelope.
 */
export function encryptBackupFile(plainPath, encPath, aad, ring) {
  if (!(ring instanceof KeyRing)) {
    throw new Error('BACKUP_ENCRYPTION_KEYRING_REQUIRED');
  }
  const stat = statSync(plainPath);
  const totalBytes = stat.size;
  const totalChunks = Math.max(1, Math.ceil(totalBytes / CHUNK_BYTES));
  const dek = randomBytes(32);
  const noncePrefix = randomBytes(8);
  const plainHash = createHash('sha256');
  const encHash = createHash('sha256');

  const inFd = openSync(plainPath, 'r');
  const outFd = openSync(encPath, 'w', 0o600);
  try {
    const readBuf = Buffer.alloc(CHUNK_BYTES);
    let remaining = totalBytes;
    for (let i = 0; i < totalChunks; i += 1) {
      const toRead = remaining > 0 ? Math.min(CHUNK_BYTES, remaining) : 0;
      let bytesRead = 0;
      while (bytesRead < toRead) {
        const n = readSync(inFd, readBuf, bytesRead, toRead - bytesRead, null);
        if (n <= 0) break;
        bytesRead += n;
      }
      remaining -= bytesRead;
      const slice = readBuf.subarray(0, bytesRead);
      plainHash.update(slice);

      const isFinal = i === totalChunks - 1;
      const cipher = createCipheriv('aes-256-gcm', dek, chunkIv(noncePrefix, i), { authTagLength: TAG_BYTES });
      cipher.setAAD(chunkAad(aad, i, isFinal));
      const ct = Buffer.concat([cipher.update(slice), cipher.final()]);
      const tag = cipher.getAuthTag();

      const lenBuf = Buffer.alloc(4);
      lenBuf.writeUInt32BE(ct.length, 0);
      const frame = Buffer.concat([lenBuf, ct, tag]);
      writeSync(outFd, frame);
      encHash.update(frame);
    }
    const plaintextSha256 = plainHash.digest('hex');
    const ciphertextSha256 = encHash.digest('hex');
    const headerEnvelope = sealEnvelope(
      {
        format: BACKUP_FORMAT_VERSION,
        dek: dek.toString('base64'),
        noncePrefix: noncePrefix.toString('base64'),
        totalChunks,
        plaintextBytes: totalBytes,
        plaintextSha256,
        ciphertextSha256,
      },
      `jenan-backup/1/header|${aad}`,
      ring,
    );
    return {
      format: BACKUP_FORMAT_VERSION,
      plaintextBytes: totalBytes,
      ciphertextBytes: statSync(encPath).size,
      plaintextSha256,
      ciphertextSha256,
      headerEnvelope,
    };
  } finally {
    dek.fill(0);
    noncePrefix.fill(0);
    closeSync(inFd);
    closeSync(outFd);
    if (existsSync(encPath)) chmodSync(encPath, 0o600);
  }
}

/**
 * Authenticates and decrypts a chunked AES-256-GCM backup artifact (.enc) into a target file.
 * Fails closed on any wrong key, wrong AAD, modified byte, truncation, or trailing bytes.
 */
export function decryptBackupFile(encPath, outPlainPath, headerEnvelope, aad, ring) {
  if (!(ring instanceof KeyRing)) {
    throw new Error('BACKUP_ENCRYPTION_KEYRING_REQUIRED');
  }
  const header = openEnvelope(headerEnvelope, `jenan-backup/1/header|${aad}`, ring);
  if (!header || header.format !== BACKUP_FORMAT_VERSION || !Number.isInteger(header.totalChunks) || header.totalChunks < 1) {
    throw new Error('BACKUP_HEADER_INVALID');
  }
  const actualCipherSha = sha256File(encPath);
  if (actualCipherSha !== header.ciphertextSha256) {
    throw new Error('BACKUP_CIPHERTEXT_TAMPERED');
  }

  const dek = Buffer.from(header.dek, 'base64');
  const noncePrefix = Buffer.from(header.noncePrefix, 'base64');
  if (dek.length !== 32 || noncePrefix.length !== 8) {
    dek.fill(0);
    noncePrefix.fill(0);
    throw new Error('BACKUP_KEY_MATERIAL_INVALID');
  }

  const encBytes = readFileSync(encPath);
  const outFd = openSync(outPlainPath, 'w', 0o600);
  let fdClosed = false;
  const closeOut = () => {
    if (!fdClosed) {
      closeSync(outFd);
      fdClosed = true;
    }
  };
  const plainHash = createHash('sha256');
  let cursor = 0;
  let totalPlainBytes = 0;

  try {
    for (let i = 0; i < header.totalChunks; i += 1) {
      if (cursor + 4 > encBytes.length) throw new Error('BACKUP_TRUNCATED');
      const ctLen = encBytes.readUInt32BE(cursor);
      cursor += 4;
      if (ctLen > CHUNK_BYTES || cursor + ctLen + TAG_BYTES > encBytes.length) {
        throw new Error('BACKUP_FRAME_CORRUPT');
      }
      const ct = encBytes.subarray(cursor, cursor + ctLen);
      cursor += ctLen;
      const tag = encBytes.subarray(cursor, cursor + TAG_BYTES);
      cursor += TAG_BYTES;

      const isFinal = i === header.totalChunks - 1;
      const decipher = createDecipheriv('aes-256-gcm', dek, chunkIv(noncePrefix, i), { authTagLength: TAG_BYTES });
      decipher.setAAD(chunkAad(aad, i, isFinal));
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
      plainHash.update(plain);
      totalPlainBytes += plain.length;
      if (plain.length > 0) writeSync(outFd, plain);
    }
    if (cursor !== encBytes.length) throw new Error('BACKUP_TRAILING_DATA');
    const actualPlainSha = plainHash.digest('hex');
    if (totalPlainBytes !== header.plaintextBytes || actualPlainSha !== header.plaintextSha256) {
      throw new Error('BACKUP_PLAINTEXT_CHECKSUM_MISMATCH');
    }
    return { plaintextBytes: totalPlainBytes, plaintextSha256: actualPlainSha };
  } catch (err) {
    closeOut();
    secureDeleteFile(outPlainPath);
    throw err;
  } finally {
    dek.fill(0);
    noncePrefix.fill(0);
    closeOut();
    if (existsSync(outPlainPath)) chmodSync(outPlainPath, 0o600);
  }
}

function assertProtectedStagingRoot(stagingRoot, { allowTmp = false } = {}) {
  if (!stagingRoot || typeof stagingRoot !== 'string' || !isAbsolute(stagingRoot.trim())) {
    throw new Error('ENCRYPTED_STAGING_DIR_REQUIRED: stagingRoot must be an absolute path on encrypted storage or tmpfs');
  }
  const resolved = resolve(stagingRoot.trim());
  const parts = resolved.split(sep);
  if (parts.includes('public') || parts.includes('.next')) {
    throw new Error('STAGING_DIR_IN_PUBLIC_PATH_FORBIDDEN');
  }
  const sysTmp = resolve(tmpdir());
  if (!allowTmp && (resolved === sysTmp || resolved.startsWith(sysTmp + sep))) {
    throw new Error('UNPROTECTED_SYSTEM_TMP_FORBIDDEN: mount JENAN_BACKUP_STAGE_DIR on tmpfs or a dedicated encrypted volume');
  }
  mkdirSync(resolved, { recursive: true, mode: 0o700 });
  const st = lstatSync(resolved);
  if (st.isSymbolicLink() || !st.isDirectory()) {
    throw new Error('STAGING_DIR_MUST_BE_NON_SYMLINK_DIRECTORY');
  }
  const real = realpathSync(resolved);
  if (real.split(sep).includes('public') || real.split(sep).includes('.next')) {
    throw new Error('STAGING_DIR_RESOLVES_INTO_PUBLIC_PATH');
  }
  chmodSync(resolved, 0o700);
  return resolved;
}

/**
 * NOTE ON ERASURE: Overwriting/unlinking temporary files is defense-in-depth ONLY and does NOT
 * guarantee physical erasure on SSD/NVMe/CoW/journaling filesystems. Therefore `stagingRoot`
 * MUST reside on a dedicated encrypted volume or RAM-backed tmpfs (with swap disabled).
 */
export function performBackupAndRestoreDrill({
  factoryDbPath,
  immunityDbPath,
  backupDir,
  stagingRoot,
  actor,
  encryptionRing,
  allowTmpStaging = false,
}) {
  for (const [label, p] of [['factoryDbPath', factoryDbPath], ['immunityDbPath', immunityDbPath], ['backupDir', backupDir]]) {
    if (!p || !isAbsolute(p)) throw new Error(`${label} must be an absolute path`);
  }
  if (resolve(factoryDbPath) === resolve(immunityDbPath)) {
    throw new Error('Factory DB and Immunity DB must be separate files');
  }
  if (!(encryptionRing instanceof KeyRing)) {
    throw new Error('MANDATORY_BACKUP_ENCRYPTION_KEYRING_REQUIRED: refusing to store unencrypted SQLite backups');
  }
  const safeStagingRoot = assertProtectedStagingRoot(stagingRoot, { allowTmp: allowTmpStaging });
  if (resolve(safeStagingRoot) === resolve(backupDir)) {
    throw new Error('STAGING_DIR_MUST_DIFFER_FROM_BACKUP_DIR');
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runBackupDir = join(backupDir, `backup-${stamp}`);
  mkdirSync(runBackupDir, { recursive: true, mode: 0o700 });
  chmodSync(runBackupDir, 0o700);

  // Ephemeral 0700 staging directory inside the caller-provided encrypted/tmpfs staging root
  const stageDir = mkdtempSync(join(safeStagingRoot, 'jenan-vacuum-stage-'));
  chmodSync(stageDir, 0o700);
  const stagedFactoryPlain = join(stageDir, 'factory.sqlite');
  const stagedImmunityPlain = join(stageDir, 'immunity.sqlite');

  const factoryEncFile = join(runBackupDir, 'factory.sqlite.enc');
  const immunityEncFile = join(runBackupDir, 'immunity.sqlite.enc');
  const manifestPath = join(runBackupDir, 'manifest.json');

  const factoryAad = `factory|backup|${stamp}|factory-db`;
  const immunityAad = `factory|backup|${stamp}|immunity-db`;
  const manifestAad = `factory|backup|${stamp}|manifest`;

  let sourceFactoryDb = null;
  let sourceImmunityDb = null;

  let sourceFactoryCounts;
  let sourceImmunityCounts;
  let sourceWorlds;
  let checkpoint;
  let publicKey;

  try {
    sourceFactoryDb = openStore(factoryDbPath);
    sourceImmunityDb = openImmunityStore(immunityDbPath, { production: true });
    sourceFactoryCounts = tableRowCounts(sourceFactoryDb);
    sourceImmunityCounts = tableRowCounts(sourceImmunityDb);
    sourceWorlds = sourceImmunityDb.prepare('SELECT world, mode, epoch FROM immunity_worlds ORDER BY world ASC').all();

    if (sourceWorlds.length) {
      const pair = generateKeyPairSync('ed25519');
      publicKey = pair.publicKey;
      checkpoint = createAuditCheckpoint(sourceImmunityDb, sourceWorlds[0].world, pair.privateKey);
    }

    let factoryEncMeta;
    let immunityEncMeta;
    try {
      // 1. Atomic online SQLite backup into ephemeral 0700 staging dir
      sourceFactoryDb.exec(`VACUUM INTO '${escapeSqlString(stagedFactoryPlain)}'`);
      sourceImmunityDb.exec(`VACUUM INTO '${escapeSqlString(stagedImmunityPlain)}'`);
      chmodSync(stagedFactoryPlain, 0o600);
      chmodSync(stagedImmunityPlain, 0o600);

      // 2. Mandatory AES-256-GCM encryption into backupDir (.sqlite.enc) BEFORE any storage/transfer
      factoryEncMeta = encryptBackupFile(stagedFactoryPlain, factoryEncFile, factoryAad, encryptionRing);
      immunityEncMeta = encryptBackupFile(stagedImmunityPlain, immunityEncFile, immunityAad, encryptionRing);
    } finally {
      // 3. Guaranteed zero-wipe and removal of plaintext staging files even if an error occurs
      secureDeleteFile(stagedFactoryPlain);
      secureDeleteFile(stagedImmunityPlain);
      rmSync(stageDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
    }

    // Verify zero plaintext .sqlite leftovers in backupDir
    const backupEntries = readdirSync(runBackupDir).sort();
    const plaintextLeftovers = backupEntries.filter((name) => name.endsWith('.sqlite') || name.endsWith('-wal') || name.endsWith('-shm'));
    if (plaintextLeftovers.length > 0) {
      throw new Error(`Plaintext backup files detected in backupDir: ${plaintextLeftovers.join(', ')}`);
    }

    const manifest = {
      format: BACKUP_FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      stamp,
      factory: {
        artifact: 'factory.sqlite.enc',
        aad: factoryAad,
        plaintextSha256: factoryEncMeta.plaintextSha256,
        ciphertextSha256: factoryEncMeta.ciphertextSha256,
        plaintextBytes: factoryEncMeta.plaintextBytes,
        ciphertextBytes: factoryEncMeta.ciphertextBytes,
        tables: Object.keys(sourceFactoryCounts).length,
        rowCounts: sourceFactoryCounts,
        headerEnvelope: factoryEncMeta.headerEnvelope,
      },
      immunity: {
        artifact: 'immunity.sqlite.enc',
        aad: immunityAad,
        plaintextSha256: immunityEncMeta.plaintextSha256,
        ciphertextSha256: immunityEncMeta.ciphertextSha256,
        plaintextBytes: immunityEncMeta.plaintextBytes,
        ciphertextBytes: immunityEncMeta.ciphertextBytes,
        tables: Object.keys(sourceImmunityCounts).length,
        rowCounts: sourceImmunityCounts,
        worlds: sourceWorlds,
        headerEnvelope: immunityEncMeta.headerEnvelope,
      },
    };

    const sealedManifest = sealEnvelope(manifest, manifestAad, encryptionRing);
    writeFileSync(manifestPath, JSON.stringify(sealedManifest, null, 2), { mode: 0o600 });
    chmodSync(manifestPath, 0o600);

    const backupRec = recordBackup(sourceFactoryDb, {
      provider: 'local-sqlite-vacuum-into-aes256gcm',
      storageKey: runBackupDir,
      checksum: `enc-sha256:${factoryEncMeta.ciphertextSha256}:${immunityEncMeta.ciphertextSha256}`,
      sizeBytes: factoryEncMeta.ciphertextBytes + immunityEncMeta.ciphertextBytes,
      status: 'SUCCEEDED',
    }, actor);

    // 4. Isolated Decryption & Restore Drill inside the protected encrypted/tmpfs staging root
    const restoreDir = mkdtempSync(join(safeStagingRoot, 'jenan-restore-drill-'));
    chmodSync(restoreDir, 0o700);
    const restoredFactoryPath = join(restoreDir, 'restored-factory.sqlite');
    const restoredImmunityPath = join(restoreDir, 'restored-immunity.sqlite');

    try {
      const sealedManifestRaw = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const verifiedManifest = openEnvelope(sealedManifestRaw, manifestAad, encryptionRing);

      decryptBackupFile(factoryEncFile, restoredFactoryPath, verifiedManifest.factory.headerEnvelope, verifiedManifest.factory.aad, encryptionRing);
      decryptBackupFile(immunityEncFile, restoredImmunityPath, verifiedManifest.immunity.headerEnvelope, verifiedManifest.immunity.aad, encryptionRing);

      let restoredFactoryDb = null;
      let restoredImmunityDb = null;
      try {
        restoredFactoryDb = new DatabaseSync(restoredFactoryPath);
        restoredImmunityDb = openImmunityStore(restoredImmunityPath, { production: true });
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
          (checkpointValid === null || checkpointValid === true) &&
          plaintextLeftovers.length === 0,
        );

        const drillRec = recordRestoreDrill(sourceFactoryDb, {
          backupId: backupRec.id,
          target: restoreDir,
          status: allOk ? 'SUCCEEDED' : 'FAILED',
          evidence: {
            format: BACKUP_FORMAT_VERSION,
            artifactsEncrypted: true,
            manifestEncrypted: true,
            stagingProtected: !allowTmpStaging,
            plaintextLeftovers: plaintextLeftovers.length,
            factoryIntegrity,
            immunityIntegrity,
            documentChainValid: docChain.valid,
            factoryCountsMatch,
            immunityCountsMatch,
            worldsPreserved,
            checkpointValid,
          },
        }, actor);

        return {
          ok: allOk,
          format: BACKUP_FORMAT_VERSION,
          backupId: backupRec.id,
          drillId: drillRec.id,
          backupDir: runBackupDir,
          storedArtifacts: readdirSync(runBackupDir).sort(),
          plaintextLeftovers: plaintextLeftovers.length,
          artifactsEncrypted: true,
          manifestEncrypted: true,
          factoryCiphertextSha256: factoryEncMeta.ciphertextSha256,
          immunityCiphertextSha256: immunityEncMeta.ciphertextSha256,
          factoryTables: Object.keys(sourceFactoryCounts).length,
          immunityTables: Object.keys(sourceImmunityCounts).length,
          factoryIntegrity,
          immunityIntegrity,
          documentChainValid: docChain.valid,
          factoryCountsMatch,
          immunityCountsMatch,
          worldsPreserved,
          checkpointValid,
        };
      } finally {
        try { restoredFactoryDb?.close(); } catch { /* ignore */ }
        try { restoredImmunityDb?.close(); } catch { /* ignore */ }
      }
    } finally {
      secureDeleteFile(restoredFactoryPath);
      secureDeleteFile(restoredImmunityPath);
      rmSync(restoreDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
    }
  } finally {
    try { sourceFactoryDb?.close(); } catch { /* ignore */ }
    try { sourceImmunityDb?.close(); } catch { /* ignore */ }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes('--drill')) {
    const base = mkdtempSync(join(tmpdir(), 'jenan-backup-drill-staging-'));
    chmodSync(base, 0o700);
    const factoryDir = join(base, 'var-lib-jenan-factory');
    const securityDir = join(base, 'var-lib-jenan-security');
    const backupDir = join(base, 'var-backups-jenan');
    const stageRoot = join(base, 'run-jenan-backup-stage');
    mkdirSync(factoryDir, { mode: 0o700 });
    mkdirSync(securityDir, { mode: 0o700 });
    mkdirSync(backupDir, { mode: 0o700 });
    mkdirSync(stageRoot, { mode: 0o700 });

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
        title: 'Encrypted SQLite Backup and Restore Drill Evidence',
        specialty: 'operations',
        authorId: owner.id,
        rightsBasis: 'JENAN_ORIGINAL_CLAIM',
        rightsClaimant: 'JENAN PRO',
        sourceReference: 'scripts/backup-and-restore-drill.mjs',
        evidenceReference: 'drill://encrypted-backup-restore-01',
        summary: 'Proves atomic SQLite VACUUM INTO + mandatory AES-256-GCM encryption + zero plaintext leftovers.',
        aiContribution: 'AI_ASSISTED',
      }, owner);
      const imm = createWorldImmunity(idb, { ownerUserId: owner.id });
      imm.enrollWorld('business', 'b'.repeat(64), owner);
      imm.enrollWorld('commerce', 'c'.repeat(64), owner);
      // Quarantine commerce to verify quarantine state survives encrypted backup -> decrypt -> restore
      imm.quarantine('commerce', 'SUSPECTED_COMPROMISE', 'drill-quarantine-01', monitor);
    } finally {
      fdb.close();
      idb.close();
    }

    // Ephemeral synthetic drill key ONLY for --drill; production must inject KMS keys via env
    const ring = parseKeyRing(JSON.stringify({ 'drill-k1': generateKey() }), 'drill-k1');
    try {
      const report = performBackupAndRestoreDrill({
        factoryDbPath,
        immunityDbPath,
        backupDir,
        stagingRoot: stageRoot,
        actor: owner,
        encryptionRing: ring,
        allowTmpStaging: true,
      });
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exitCode = 1;
    } finally {
      rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  } else {
    const enc = readFactoryEncryptionConfig(process.env);
    const getArg = (prefix) => args.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';
    const stagingRoot = getArg('--stage-dir=') || process.env.JENAN_BACKUP_STAGE_DIR;
    if (enc.writes !== 'encrypted' || !enc.ring) {
      console.error('Refused: JENAN_ENCRYPTION=on and valid KMS-injected JENAN_ENCRYPTION_KEYS/JENAN_ENCRYPTION_ACTIVE_KEY are mandatory for backup storage');
      process.exitCode = 1;
    } else if (!stagingRoot) {
      console.error('Refused: JENAN_BACKUP_STAGE_DIR (or --stage-dir=<abs-path>) on tmpfs or encrypted volume is mandatory; unprotected /tmp is forbidden');
      process.exitCode = 1;
    } else {
      const factoryDbPath = getArg('--factory-db=') || process.env.JENAN_DB_PATH;
      const immunityDbPath = getArg('--immunity-db=') || process.env.JENAN_IMMUNITY_DB_PATH;
      const backupDir = getArg('--backup-dir=');
      const ownerId = process.env.JENAN_INTELLIGENCE_OWNER_USER_ID || 'ops-owner';
      const report = performBackupAndRestoreDrill({
        factoryDbPath,
        immunityDbPath,
        backupDir,
        stagingRoot,
        actor: { id: ownerId, role: 'SUPER_ADMIN' },
        encryptionRing: enc.ring,
        allowTmpStaging: false,
      });
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exitCode = 1;
    }
  }
}
