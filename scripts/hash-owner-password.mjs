#!/usr/bin/env node
/**
 * Secure local helper to generate an irreversible `jenan-scrypt-v1` bootstrap hash
 * for `JENAN_INTELLIGENCE_OWNER_PASSWORD_HASH`.
 *
 * Security rules:
 * - Refuses plaintext passwords passed via CLI arguments (prevents shell history / `ps` leaks).
 * - Reads password from stdin (pipe or interactive hidden input), enforces full strength policy,
 *   hashes immediately with `jenan-scrypt-v1`, and prints ONLY the hash to stdout.
 */
import { pathToFileURL } from 'node:url';
import {
  hashOwnerPassword,
  validateOwnerPasswordStrength,
} from '../src/security/owner-password-vault.mjs';

export function generateBootstrapOwnerHashFromInput(rawInput) {
  const password = String(rawInput ?? '').replace(/\r?\n$/, '');
  if (!validateOwnerPasswordStrength(password)) {
    throw new Error(
      'Password must be 10-256 characters with uppercase, lowercase, digit, special character, and no placeholders.',
    );
  }
  return hashOwnerPassword(password);
}

async function readStdin(stream) {
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 1024) throw new Error('Input exceeds maximum allowed password length.');
    chunks.push(buf);
  }
  const combined = Buffer.concat(chunks);
  try {
    return combined.toString('utf8');
  } finally {
    combined.fill(0);
    for (const c of chunks) c.fill(0);
  }
}

async function main() {
  if (process.argv.length > 2) {
    console.error('Refused: do not pass passwords as CLI arguments. Pipe via stdin instead.');
    process.exitCode = 2;
    return;
  }
  if (process.stdin.isTTY) {
    console.error('Pipe the owner password via stdin (e.g. printf "%s" "$PW" | npm run owner:hash-password).');
    process.exitCode = 2;
    return;
  }
  try {
    const input = await readStdin(process.stdin);
    const hash = generateBootstrapOwnerHashFromInput(input);
    process.stdout.write(`${hash}\n`);
  } catch (err) {
    console.error(`Failed to hash owner password: ${err instanceof Error ? err.message : 'Invalid input'}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
