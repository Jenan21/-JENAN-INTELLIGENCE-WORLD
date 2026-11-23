/**
 * Read-only migration reconciliation gate. This compares metadata manifests,
 * NEVER connects to databases, imports records, writes data or starts robots.
 *
 * A matching manifest is necessary but NOT sufficient for production cutover:
 * restore drills, relationship checks, security and bridge health are separate gates.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIGRATION_DATASETS = Object.freeze([
  'robots',
  'robot_tasks',
  'robot_academic_profiles',
  'academy_programs',
  'academy_certifications',
  'knowledge_sources',
  'knowledge_versions',
  'knowledge_grants',
]);

const ORIGINS = new Set(['BUSINESS_POSTGRES', 'INTELLIGENCE_PRIVATE']);
const HEX_SHA256 = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9_-]{8,128}$/;

export function validateMigrationManifest(value, expectedOrigin) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Migration manifest must be an object');
  }
  if (value.schemaVersion !== 1 || !ORIGINS.has(value.origin)) {
    throw new Error('Unknown migration schema version or origin');
  }
  if (expectedOrigin && value.origin !== expectedOrigin) {
    throw new Error('Unexpected migration manifest origin');
  }
  if (typeof value.snapshotId !== 'string' || !ID.test(value.snapshotId)) {
    throw new Error('Invalid migration snapshot identifier');
  }
  if (!Array.isArray(value.datasets)) throw new Error('Missing datasets array');

  const datasets = new Map();
  for (const entry of value.datasets) {
    if (!entry || typeof entry !== 'object' || !MIGRATION_DATASETS.includes(entry.kind)) {
      throw new Error('Unknown migration dataset');
    }
    if (datasets.has(entry.kind)) throw new Error('Duplicate migration dataset: ' + entry.kind);
    if (!Number.isSafeInteger(entry.count) || entry.count < 0) {
      throw new Error('Invalid migration dataset count: ' + entry.kind);
    }
    if (typeof entry.digestSha256 !== 'string' || !HEX_SHA256.test(entry.digestSha256)) {
      throw new Error('Missing or invalid migration digest: ' + entry.kind);
    }
    datasets.set(entry.kind, { count: entry.count, digestSha256: entry.digestSha256 });
  }
  for (const kind of MIGRATION_DATASETS) {
    if (!datasets.has(kind)) throw new Error('Missing migration dataset: ' + kind);
  }
  return { origin: value.origin, snapshotId: value.snapshotId, datasets };
}

export function reconcileMigrationManifests(sourceRaw, targetRaw) {
  const source = validateMigrationManifest(sourceRaw, 'BUSINESS_POSTGRES');
  const target = validateMigrationManifest(targetRaw, 'INTELLIGENCE_PRIVATE');
  const failures = [];
  if (source.snapshotId !== target.snapshotId) failures.push('snapshotId mismatch');
  for (const kind of MIGRATION_DATASETS) {
    const before = source.datasets.get(kind);
    const after = target.datasets.get(kind);
    if (before.count !== after.count) failures.push(kind + ': record count mismatch');
    if (before.digestSha256 !== after.digestSha256) failures.push(kind + ': digest mismatch');
  }
  return { passed: failures.length === 0, datasetsChecked: MIGRATION_DATASETS.length, failures };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  if (args.length !== 4 || args[0] !== '--source' || args[2] !== '--target') {
    console.error('Usage: node scripts/check-migration-reconciliation.mjs --source <manifest.json> --target <manifest.json>');
    process.exitCode = 2;
  } else {
    try {
      const source = JSON.parse(readFileSync(args[1], 'utf8'));
      const target = JSON.parse(readFileSync(args[3], 'utf8'));
      const result = reconcileMigrationManifests(source, target);
      console.log(JSON.stringify(result));
      if (!result.passed) process.exitCode = 1;
    } catch (error) {
      // Never echo raw manifest content or database credentials to logs.
      console.error('Migration reconciliation blocked: ' + String(error?.message ?? 'validation failed'));
      process.exitCode = 1;
    }
  }
}
