import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIGRATION_DATASETS, reconcileMigrationManifests, validateMigrationManifest,
} from '../scripts/check-migration-reconciliation.mjs';

const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const full = (origin, overrides = {}) => ({
  schemaVersion: 1, origin, snapshotId: 'snapshot-test-20261123',
  datasets: MIGRATION_DATASETS.map((kind) => ({ kind, count: 0, digestSha256: EMPTY })),
  ...overrides,
});
const source = () => full('BUSINESS_POSTGRES');
const target = () => full('INTELLIGENCE_PRIVATE');

test('matching complete manifests pass only the metadata reconciliation gate', () => {
  assert.deepEqual(reconcileMigrationManifests(source(), target()), {
    passed: true, datasetsChecked: 8, failures: [],
  });
});
test('count mismatch always blocks cutover', () => {
  const x = target(); x.datasets[0].count = 1;
  const result = reconcileMigrationManifests(source(), x);
  assert.equal(result.passed, false);
  assert.match(result.failures.join(' '), /record count mismatch/);
});
test('same count but different checksums blocks cutover', () => {
  const x = target(); x.datasets[0].digestSha256 = '0'.repeat(64);
  assert.equal(reconcileMigrationManifests(source(), x).passed, false);
});
test('different snapshot identifiers block cutover', () => {
  const x = target(); x.snapshotId = 'snapshot-other-20261123';
  assert.equal(reconcileMigrationManifests(source(), x).passed, false);
});
test('missing or duplicate datasets fail closed', () => {
  const missing = source(); missing.datasets.pop();
  assert.throws(() => validateMigrationManifest(missing), /Missing migration dataset/);
  const duplicate = source(); duplicate.datasets.push(duplicate.datasets[0]);
  assert.throws(() => validateMigrationManifest(duplicate), /Duplicate migration dataset/);
});
test('unknown origin, unsafe counts or malformed hashes fail closed', () => {
  assert.throws(() => validateMigrationManifest(full('UNTRUSTED')), /origin/);
  const unsafe = target(); unsafe.datasets[0].count = -1;
  assert.throws(() => validateMigrationManifest(unsafe), /count/);
  const missingHash = target(); missingHash.datasets[0].digestSha256 = '';
  assert.throws(() => validateMigrationManifest(missingHash), /digest/);
});
test('rejects a target manifest masquerading as a source', () => {
  assert.throws(() => reconcileMigrationManifests(target(), source()), /origin/);
});
