#!/usr/bin/env node
/**
 * JENAN INTELLIGENCE WORLD — Secure Owner Password Registration CLI.
 *
 * Reads the password strictly from JENAN_NEW_OWNER_PASSWORD (never CLI args so
 * it never leaks into process listings), immediately derives an irreversible
 * scrypt hash (+ AES-256-GCM envelope when JENAN_ENCRYPTION=on), writes ONLY
 * the hashed digest into SQLite `owner_credentials`, and NEVER echoes plaintext.
 */
import { pathToFileURL } from 'node:url';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { hashOwnerPassword, setOwnerPassword } from '../src/security/owner-password.mjs';

export function runSetOwnerPasswordCli({ env = process.env, argv = process.argv.slice(2) } = {}) {
  const getArg = (prefix) => argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? '';
  const dbPath = getArg('--db=') || env.JENAN_DB_PATH || './data/jenan-intelligence.sqlite';
  const ownerId = getArg('--owner-id=') || env.JENAN_INTELLIGENCE_OWNER_USER_ID?.trim() || 'owner';
  const password = env.JENAN_NEW_OWNER_PASSWORD;
  if (!password) {
    throw new Error('Set JENAN_NEW_OWNER_PASSWORD in the environment (never pass secrets as CLI arguments)');
  }
  if (argv.includes('--hash-only')) {
    return { ok: true, hash: hashOwnerPassword(password) };
  }
  const db = openStore(dbPath);
  try {
    initializePrivateFactoryStore(db);
    const res = setOwnerPassword(
      db,
      { ownerId, password, actor: { id: ownerId, role: 'SUPER_ADMIN' } },
      { env },
    );
    return { ...res, dbPath };
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = runSetOwnerPasswordCli();
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error('Failed:', err.message);
    process.exitCode = 1;
  }
}
