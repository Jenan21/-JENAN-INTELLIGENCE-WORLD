import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  listTopSecretVaultEntries,
  upsertTopSecretVaultEntry,
  revealTopSecretVaultEntry,
  deleteTopSecretVaultEntry,
} from '../src/security/top-secret-vault.mjs';

const MASTER_ENV = {
  JENAN_VAULT_MASTER_KEY: 'test-sovereign-vault-master-key-at-least-32-chars!!',
};

test('Top-Secret Vault encrypts at rest (AES-256-GCM), masks listings, reveals on demand, and fails closed without key', () => {
  const db = new DatabaseSync(':memory:');

  // 1. Fail-closed without master key
  assert.throws(
    () =>
      upsertTopSecretVaultEntry(
        db,
        { label: 'Admin Biz', worldId: 'business', secret: 'SuperSecret-123' },
        'owner-1',
        { env: {} },
      ),
    (err) => err.statusCode === 503,
  );

  // 2. Save encrypted entry
  const saved = upsertTopSecretVaultEntry(
    db,
    {
      id: 'biz-admin',
      label: 'إدارة حلول الأعمال',
      worldId: 'business',
      url: 'https://biz.jenanpro.sa/admin',
      secret: 'FakePassword-NotInGit-999',
    },
    'owner-1',
    { env: MASTER_ENV },
  );
  assert.equal(saved.saved, true);
  assert.equal(saved.id, 'biz-admin');

  // 3. Raw DB row must NOT contain plaintext secret
  const rawRow = db
    .prepare('SELECT * FROM top_secret_vault_entries WHERE id = ?')
    .get('biz-admin');
  assert.ok(rawRow.ciphertext_b64);
  assert.equal(JSON.stringify(rawRow).includes('FakePassword-NotInGit-999'), false);

  // 4. Listing masks secret and never leaks plaintext
  const listed = listTopSecretVaultEntries(db, 'owner-1', { env: MASTER_ENV });
  assert.equal(listed.configured, true);
  assert.equal(listed.entries.length, 1);
  assert.equal(listed.entries[0].maskedSecret, '••••••••••••••••');
  assert.equal(JSON.stringify(listed).includes('FakePassword-NotInGit-999'), false);

  // 5. Reveal decrypts with right master key and fails with wrong key
  const revealed = revealTopSecretVaultEntry(db, 'biz-admin', 'owner-1', { env: MASTER_ENV });
  assert.equal(revealed.secret, 'FakePassword-NotInGit-999');

  assert.throws(
    () =>
      revealTopSecretVaultEntry(db, 'biz-admin', 'owner-1', {
        env: { JENAN_VAULT_MASTER_KEY: 'different-master-key-that-is-also-32-chars-long!!' },
      }),
    (err) => err.statusCode === 403,
  );

  // 6. Kill-Switch blocks mutations
  db.exec(`
    CREATE TABLE executive_kill_switches (scope_key TEXT PRIMARY KEY, engaged INTEGER NOT NULL);
    INSERT INTO executive_kill_switches (scope_key, engaged) VALUES ('GLOBAL', 1);
  `);
  assert.throws(
    () => deleteTopSecretVaultEntry(db, 'biz-admin', 'owner-1'),
    (err) => err.statusCode === 423,
  );

  // 7. Disengaging Kill-Switch allows delete
  db.exec(`UPDATE executive_kill_switches SET engaged = 0 WHERE scope_key = 'GLOBAL'`);
  const del = deleteTopSecretVaultEntry(db, 'biz-admin', 'owner-1');
  assert.equal(del.deleted, true);
  assert.equal(listTopSecretVaultEntries(db, 'owner-1', { env: MASTER_ENV }).entries.length, 0);
});
