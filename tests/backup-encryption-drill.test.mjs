import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { openImmunityStore } from '../src/security/immunity-store.mjs';
import { createWorldImmunity } from '../src/security/world-immunity.mjs';
import { documentWork } from '../src/documents/center.mjs';
import { generateKey, parseKeyRing, openEnvelope } from '../src/security/crypto-envelope.mjs';
import {
  performBackupAndRestoreDrill,
  encryptBackupFile,
  decryptBackupFile,
} from '../scripts/backup-and-restore-drill.mjs';
import { auditProductionEnvironment } from '../scripts/verify-secret-injection.mjs';

test('backup-and-restore refuses missing KeyRing (fail closed, no unencrypted SQLite storage)', () => {
  const base = mkdtempSync(join(tmpdir(), 'jenan-enc-failclosed-'));
  try {
    const fPath = join(base, 'factory.sqlite');
    const iPath = join(base, 'immunity.sqlite');
    const bDir = join(base, 'backups');
    mkdirSync(bDir, { mode: 0o700 });
    assert.throws(
      () => performBackupAndRestoreDrill({
        factoryDbPath: fPath,
        immunityDbPath: iPath,
        backupDir: bDir,
        actor: { id: 'owner-1', role: 'SUPER_ADMIN' },
        encryptionRing: null,
      }),
      /MANDATORY_BACKUP_ENCRYPTION_KEYRING_REQUIRED/,
    );
    assert.deepEqual(readdirSync(bDir), []);
  } finally {
    try {
      chmodSync(base, 0o700);
    } catch { /* ignore on platforms without POSIX chmod */ }
    rmSync(base, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
});

test('SQLite backup encrypts both DB files + manifest, leaves zero plaintext .sqlite files, preserves quarantine, and rejects tampering/wrong key/AAD swap', () => {
  const base = mkdtempSync(join(tmpdir(), 'jenan-enc-backup-test-'));
  chmodSync(base, 0o700);
  const fDir = join(base, 'factory');
  const sDir = join(base, 'security');
  const bDir = join(base, 'backups');
  mkdirSync(fDir, { mode: 0o700 });
  mkdirSync(sDir, { mode: 0o700 });
  mkdirSync(bDir, { mode: 0o700 });

  const factoryDbPath = join(fDir, 'jenan-intelligence.sqlite');
  const immunityDbPath = join(sDir, 'world-immunity.sqlite');
  const owner = { id: 'owner-enc-test', role: 'SUPER_ADMIN' };
  const monitor = { id: 'monitor-enc-test', role: 'SECURITY_MONITOR' };

  const fdb = openStore(factoryDbPath);
  const idb = openImmunityStore(immunityDbPath, { production: true });
  try {
    initializePrivateFactoryStore(fdb, { securityDb: idb });
    documentWork(fdb, {
      idempotencyKey: 'enc-doc-001',
      kind: 'TEST_REPORT',
      world: 'business',
      title: 'Confidential Backup Verification Record',
      specialty: 'security',
      authorId: owner.id,
      rightsBasis: 'JENAN_ORIGINAL_CLAIM',
      rightsClaimant: 'JENAN PRO',
      sourceReference: 'tests/backup-encryption-drill.test.mjs',
      evidenceReference: 'enc://drill-01',
      summary: 'CONFIDENTIAL_SENTINEL_STRING_MUST_NOT_APPEAR_IN_PLAINTEXT_BACKUP',
      aiContribution: 'HUMAN_ONLY',
    }, owner);
    const imm = createWorldImmunity(idb, { ownerUserId: owner.id });
    imm.enrollWorld('business', 'b'.repeat(64), owner);
    imm.enrollWorld('commerce', 'c'.repeat(64), owner);
    imm.quarantine('commerce', 'SUSPECTED_COMPROMISE', 'enc-incident-01', monitor);
  } finally {
    fdb.close();
    idb.close();
  }

  const ring = parseKeyRing(JSON.stringify({ 'bak-k1': generateKey() }), 'bak-k1');
  const wrongRing = parseKeyRing(JSON.stringify({ 'bak-k1': generateKey() }), 'bak-k1');
  const stageDir = join(base, 'protected-stage');
  mkdirSync(stageDir, { mode: 0o700 });

  try {
    // Production default MUST reject missing stagingRoot or unprotected system /tmp
    assert.throws(
      () => performBackupAndRestoreDrill({
        factoryDbPath,
        immunityDbPath,
        backupDir: bDir,
        actor: owner,
        encryptionRing: ring,
      }),
      /ENCRYPTED_STAGING_DIR_REQUIRED/,
    );
    assert.throws(
      () => performBackupAndRestoreDrill({
        factoryDbPath,
        immunityDbPath,
        backupDir: bDir,
        stagingRoot: stageDir,
        actor: owner,
        encryptionRing: ring,
        allowTmpStaging: false,
      }),
      /UNPROTECTED_SYSTEM_TMP_FORBIDDEN/,
    );

    const result = performBackupAndRestoreDrill({
      factoryDbPath,
      immunityDbPath,
      backupDir: bDir,
      stagingRoot: stageDir,
      actor: owner,
      encryptionRing: ring,
      allowTmpStaging: true,
    });

    assert.equal(result.ok, true);
    assert.equal(result.artifactsEncrypted, true);
    assert.equal(result.manifestEncrypted, true);
    assert.equal(result.plaintextLeftovers, 0);
    assert.deepEqual(result.storedArtifacts, ['factory.sqlite.enc', 'immunity.sqlite.enc', 'manifest.json']);
    assert.equal(result.factoryIntegrity, true);
    assert.equal(result.immunityIntegrity, true);
    assert.equal(result.documentChainValid, true);
    assert.equal(result.factoryCountsMatch, true);
    assert.equal(result.immunityCountsMatch, true);
    assert.equal(result.worldsPreserved, true);
    assert.equal(result.checkpointValid, true);

    // Ensure SQLite magic header ("SQLite format 3") and sentinel text do NOT appear in encrypted artifacts or manifest
    const encFactoryRaw = readFileSync(join(result.backupDir, 'factory.sqlite.enc'));
    const encImmunityRaw = readFileSync(join(result.backupDir, 'immunity.sqlite.enc'));
    const manifestRaw = readFileSync(join(result.backupDir, 'manifest.json'), 'utf8');
    assert.equal(encFactoryRaw.includes('SQLite format 3'), false);
    assert.equal(encImmunityRaw.includes('SQLite format 3'), false);
    assert.equal(encFactoryRaw.includes('CONFIDENTIAL_SENTINEL_STRING_MUST_NOT_APPEAR_IN_PLAINTEXT_BACKUP'), false);
    assert.equal(manifestRaw.includes('factory.sqlite.enc'), false); // manifest itself is sealed

    // Ensure report JSON contains no key material
    const serialized = JSON.stringify(result);
    assert.equal(serialized.includes('dek'), false);
    assert.equal(serialized.includes('noncePrefix'), false);

    // Open manifest and verify tamper detection, wrong key, and AAD swap all fail closed
    const stamp = basename(result.backupDir).replace(/^backup-/, '');
    const manifest = openEnvelope(JSON.parse(manifestRaw), `factory|backup|${stamp}|manifest`, ring);
    const scratchOut = join(base, 'scratch.sqlite');

    // Wrong key ring fails
    assert.throws(
      () => decryptBackupFile(join(result.backupDir, 'factory.sqlite.enc'), scratchOut, manifest.factory.headerEnvelope, manifest.factory.aad, wrongRing),
      /AUTHENTICATION_FAILED/,
    );

    // Wrong AAD (swapping immunity AAD onto factory artifact) fails
    assert.throws(
      () => decryptBackupFile(join(result.backupDir, 'factory.sqlite.enc'), scratchOut, manifest.factory.headerEnvelope, manifest.immunity.aad, ring),
      /AUTHENTICATION_FAILED/,
    );

    // 1-byte tamper in ciphertext fails
    const tamperedPath = join(base, 'tampered.sqlite.enc');
    const tampered = Buffer.from(encFactoryRaw);
    tampered[tampered.length - 1] ^= 0x01;
    writeFileSync(tamperedPath, tampered, { mode: 0o600 });
    assert.throws(
      () => decryptBackupFile(tamperedPath, scratchOut, manifest.factory.headerEnvelope, manifest.factory.aad, ring),
      /BACKUP_CIPHERTEXT_TAMPERED/,
    );

    // Multi-chunk streaming encryption works on payloads > 64 KiB
    const multiChunkSrc = join(base, 'large.bin');
    const multiChunkEnc = join(base, 'large.bin.enc');
    const multiChunkOut = join(base, 'large.restored.bin');
    const largeData = Buffer.alloc(150_000, 0x5a);
    writeFileSync(multiChunkSrc, largeData, { mode: 0o600 });
    const meta = encryptBackupFile(multiChunkSrc, multiChunkEnc, 'multi-chunk-test', ring);
    const dec = decryptBackupFile(multiChunkEnc, multiChunkOut, meta.headerEnvelope, 'multi-chunk-test', ring);
    assert.equal(dec.plaintextBytes, 150_000);
    assert.deepEqual(readFileSync(multiChunkOut), largeData);
  } finally {
    try {
      chmodSync(base, 0o700);
    } catch { /* ignore on platforms without POSIX chmod */ }
    rmSync(base, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
  }
});

test('secret injection auditor never exposes secret values in output even on failure', () => {
  const secretLeakCanary = 'CANARY_SECRET_VALUE_MUST_NEVER_APPEAR_IN_LOGS_1234567890ABCDEF';
  const res = auditProductionEnvironment({
    NODE_ENV: 'production',
    JENAN_PRELAUNCH_LOCK: '1',
    JENAN_OWNER_SECRET: secretLeakCanary,
    JENAN_REVIEWER_SECRET: secretLeakCanary, // intentional duplicate failure
  });
  assert.equal(res.ok, false);
  const text = JSON.stringify(res);
  assert.equal(text.includes(secretLeakCanary), false);
});
