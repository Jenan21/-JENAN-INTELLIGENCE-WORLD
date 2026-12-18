import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  POOL_LEAST_PRIVILEGE_SPECS,
  parseEnvFile,
  prepareSovereignIntelligence,
} from '../scripts/prepare-sovereign-intelligence.mjs';
import { buildSanitizedPoolEnv } from '../scripts/launch-sovereign-local.mjs';

test('Sovereign Pre-AI Bootstrap prepares encrypted DBs, 12 encyclopedias, 12 academy domains, 8 worlds immunity, 36 coverage slots & stops strictly before AI keys', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'jenan-sovereign-prep-'));
  try {
    const first = prepareSovereignIntelligence({ repoRoot: tempRoot });
    assert.equal(first.status, 'READY_AWAITING_AI_KEYS_ONLY');
    assert.equal(first.envFileCreated, true);
    assert.equal(first.secretInjectionAudit.ok, true);
    assert.equal(first.secretInjectionAudit.passed, first.secretInjectionAudit.total);
    assert.equal(first.poolLeastPrivilege.poolsConfigured, 5);
    assert.equal(first.poolLeastPrivilege.totalPoolOwnerSecrets, 5);
    assert.equal(first.poolLeastPrivilege.totalPoolWorldTokens, 18);
    assert.equal(first.poolLeastPrivilege.distinctCredentialsVerified, true);
    assert.equal(first.databases.separated, true);
    assert.equal(first.worldImmunity.totalEnrolledWorlds, 8);
    assert.equal(first.encyclopedia.totalDomains, 12);
    assert.equal(first.academy.dynamicCollegesAndDomains, 12);
    assert.equal(first.academy.advertisingClassificationReady, true);
    assert.equal(first.factory.coverageSlotsStaged, 36);
    assert.equal(first.factory.pilotLaunchAuthorized, false);
    assert.equal(first.encryptionCenter.mode, 'on');
    assert.equal(first.encryptionCenter.writes, 'encrypted');
    assert.equal(first.encryptionCenter.plaintextFieldsRemaining, 0);
    assert.equal(first.encryptionCenter.allEncryptedFieldsValid, true);
    assert.equal(first.encryptionCenter.attestationVerified, true);

    // Strictly stopped before AI keys!
    assert.equal(first.aiProviderStopLine.geminiKeyConfigured, false);
    assert.equal(first.aiProviderStopLine.openaiKeyConfigured, false);
    assert.equal(first.aiProviderStopLine.anthropicKeyConfigured, false);
    assert.equal(first.aiProviderStopLine.prelaunchLock, true);
    assert.equal(first.aiProviderStopLine.pilotTrioLiveEnabled, false);
    assert.equal(first.aiProviderStopLine.externalModelCalls, 0);
    assert.equal(first.aiProviderStopLine.automaticTasksStarted, 0);

    // Verify .env.sovereign.local contains the explicit empty AI stop line + 100% unique 64-hex per-pool credentials
    const envRaw = readFileSync(first.envFile, 'utf8');
    assert.ok(envRaw.includes('JENAN_GEMINI_API_KEY=\n'));
    assert.ok(envRaw.includes('JENAN_OPENAI_API_KEY=\n'));
    assert.ok(envRaw.includes('JENAN_ANTHROPIC_API_KEY=\n'));

    const parsed = parseEnvFile(envRaw);
    const coreWorldTokens = JSON.parse(parsed.JENAN_WORLD_TOKENS_JSON);
    const allUniqueSecrets = new Set([
      parsed.JENAN_OWNER_SECRET,
      parsed.JENAN_REVIEWER_SECRET,
      parsed.JENAN_PORTAL_BRIDGE_SECRET,
      parsed.JENAN_ENGINES_OWNER_SECRET,
      parsed.JENAN_IMMUNITY_OWNER_CONTROL_SECRET,
      parsed.JENAN_IMMUNITY_MONITOR_CONTROL_SECRET,
      parsed.JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET,
      ...Object.values(coreWorldTokens),
    ]);
    const initialCount = allUniqueSecrets.size;
    let addedPoolSecrets = 0;

    for (const spec of POOL_LEAST_PRIVILEGE_SPECS) {
      assert.match(parsed[spec.ownerSecretEnv], /^[0-9a-f]{64}$/);
      assert.equal(allUniqueSecrets.has(parsed[spec.ownerSecretEnv]), false);
      allUniqueSecrets.add(parsed[spec.ownerSecretEnv]);
      addedPoolSecrets += 1;

      const poolTokens = JSON.parse(parsed[spec.worldTokensEnv]);
      assert.deepEqual(Object.keys(poolTokens).sort(), [...spec.authorizedWorlds].sort());
      for (const [world, tok] of Object.entries(poolTokens)) {
        assert.match(tok, /^[0-9a-f]{64}$/, `Expected 64-hex token for ${spec.pool}:${world}`);
        assert.equal(allUniqueSecrets.has(tok), false, `Token collision for ${spec.pool}:${world}`);
        assert.notEqual(tok, coreWorldTokens[world], `Pool token must differ from core JENAN_WORLD_TOKENS_JSON:${world}`);
        allUniqueSecrets.add(tok);
        addedPoolSecrets += 1;
      }
    }
    assert.equal(allUniqueSecrets.size, initialCount + addedPoolSecrets);

    // Re-running is 100% idempotent (preserves existing keys and never duplicates rows!)
    const second = prepareSovereignIntelligence({ repoRoot: tempRoot });
    assert.equal(second.envFileCreated, false);
    assert.equal(second.poolLeastPrivilege.backfilledKeysCount, 0);
    assert.equal(second.worldImmunity.newlyEnrolledThisRun, 0);
    assert.equal(second.academy.newlyCreatedDomainsThisRun, 0);
    assert.equal(second.encryptionCenter.plaintextFieldsRemaining, 0);
    assert.equal(second.encryptionCenter.allEncryptedFieldsValid, true);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Sovereign bootstrap cleanly backfills missing per-pool credentials in legacy .env.sovereign.local without rotating existing secrets', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'jenan-sovereign-backfill-'));
  try {
    const first = prepareSovereignIntelligence({ repoRoot: tempRoot });
    const originalEnv = parseEnvFile(readFileSync(first.envFile, 'utf8'));

    // Strip all per-pool keys to simulate an older pre-PR#17 .env.sovereign.local
    const legacyLines = readFileSync(first.envFile, 'utf8')
      .split(/\r?\n/)
      .filter((line) => !/^JENAN_(SOFTWARE|DESIGN|MARKETING|BUSINESS_ANALYSIS|SPATIAL_MAPS)_POOL_/.test(line));
    writeFileSync(first.envFile, legacyLines.join('\n'), { encoding: 'utf8', mode: 0o600 });

    const backfilled = prepareSovereignIntelligence({ repoRoot: tempRoot });
    assert.equal(backfilled.envFileCreated, false);
    assert.equal(backfilled.poolLeastPrivilege.backfilledKeysCount, 10);
    assert.equal(backfilled.poolLeastPrivilege.distinctCredentialsVerified, true);

    const updatedEnv = parseEnvFile(readFileSync(first.envFile, 'utf8'));
    // Existing core secrets MUST NOT be rotated
    assert.equal(updatedEnv.JENAN_OWNER_SECRET, originalEnv.JENAN_OWNER_SECRET);
    assert.equal(updatedEnv.JENAN_REVIEWER_SECRET, originalEnv.JENAN_REVIEWER_SECRET);
    assert.equal(updatedEnv.JENAN_PORTAL_BRIDGE_SECRET, originalEnv.JENAN_PORTAL_BRIDGE_SECRET);
    assert.equal(updatedEnv.JENAN_ENGINES_OWNER_SECRET, originalEnv.JENAN_ENGINES_OWNER_SECRET);
    assert.equal(updatedEnv.JENAN_WORLD_TOKENS_JSON, originalEnv.JENAN_WORLD_TOKENS_JSON);
    assert.equal(updatedEnv.JENAN_ENCRYPTION_KEYS, originalEnv.JENAN_ENCRYPTION_KEYS);
    assert.equal(updatedEnv.JENAN_GEMINI_API_KEY, '');

    // Sanitized per-pool env strips ALL Vault, Control Authority, AI, and cross-pool secrets
    for (const spec of POOL_LEAST_PRIVILEGE_SPECS) {
      const childEnv = buildSanitizedPoolEnv(spec, updatedEnv, { PATH: process.env.PATH });
      assert.equal(childEnv.JENAN_ENGINE_POOL, spec.pool);
      assert.equal(childEnv.JENAN_POOL_OWNER_SECRET, updatedEnv[spec.ownerSecretEnv]);
      assert.equal(childEnv.JENAN_POOL_WORLD_TOKENS_JSON, updatedEnv[spec.worldTokensEnv]);
      assert.equal(childEnv.JENAN_IMMUNITY_DB_PATH, updatedEnv.JENAN_IMMUNITY_DB_PATH);
      assert.equal(childEnv.JENAN_WORLD_IMMUNITY_ENFORCE, '1');
      for (const forbidden of [
        'JENAN_OWNER_SECRET',
        'JENAN_REVIEWER_SECRET',
        'JENAN_PORTAL_BRIDGE_SECRET',
        'JENAN_ENGINES_OWNER_SECRET',
        'JENAN_WORLD_TOKENS_JSON',
        'JENAN_DB_PATH',
        'JENAN_ENCRYPTION_KEYS',
        'JENAN_IMMUNITY_OWNER_CONTROL_SECRET',
        'JENAN_IMMUNITY_MONITOR_CONTROL_SECRET',
        'JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET',
        'JENAN_GEMINI_API_KEY',
        'JENAN_OPENAI_API_KEY',
        'JENAN_ANTHROPIC_API_KEY',
        ...POOL_LEAST_PRIVILEGE_SPECS.flatMap((s) => [s.ownerSecretEnv, s.worldTokensEnv]),
      ]) {
        assert.equal(forbidden in childEnv, false, `Worker ${spec.pool} env must strip ${forbidden}`);
      }
    }
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Static security audit: Sovereign Live Bridge Deployment Pack enforces bulkhead isolation, :ro immunity mounts, non-root core, and 6-hostname tunnel catch-all 404', () => {
  const coreDockerfile = readFileSync(
    fileURLToPath(new URL('../deploy/Dockerfile.sovereign-core', import.meta.url)),
    'utf8',
  );
  assert.ok(coreDockerfile.includes('FROM node:22-slim AS deps'));
  assert.ok(coreDockerfile.includes('npm ci --omit=dev'));
  assert.ok(coreDockerfile.includes('USER node'));
  assert.ok(coreDockerfile.includes('EXPOSE 4317'));
  assert.ok(coreDockerfile.includes('/healthz'));

  const liveCompose = readFileSync(
    fileURLToPath(new URL('../deploy/docker-compose.sovereign-live.yml', import.meta.url)),
    'utf8',
  ).replace(/\r\n/g, '\n');
  assert.ok(liveCompose.includes('jenan_factory_data:/var/lib/jenan-factory'));
  assert.ok(liveCompose.includes('jenan_immunity_data:/var/lib/jenan-security'));
  assert.equal((liveCompose.match(/jenan_immunity_data:\/run\/jenan-immunity:ro/g) ?? []).length, 5);
  assert.ok(liveCompose.includes('profiles:\n      - tunnel'));
  assert.ok(liveCompose.includes('./cloudflare/cloudflared-config.yml:/etc/cloudflared/config.yml:ro'));

  // Extract worker services section (everything after `engines-software:` and before `cloudflared:`)
  const workersSection = liveCompose.slice(
    liveCompose.indexOf('  engines-software:'),
    liveCompose.indexOf('  cloudflared:'),
  );
  for (const forbidden of [
    'JENAN_OWNER_SECRET',
    'JENAN_REVIEWER_SECRET',
    'JENAN_PORTAL_BRIDGE_SECRET',
    'JENAN_ENGINES_OWNER_SECRET',
    'JENAN_WORLD_TOKENS_JSON',
    'JENAN_IMMUNITY_OWNER_CONTROL_SECRET',
    'JENAN_IMMUNITY_MONITOR_CONTROL_SECRET',
    'JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET',
    'JENAN_ENCRYPTION_KEYS',
    'JENAN_GEMINI_API_KEY',
    'JENAN_OPENAI_API_KEY',
    'JENAN_ANTHROPIC_API_KEY',
  ]) {
    assert.equal(
      workersSection.includes(forbidden),
      false,
      `Worker services in docker-compose.sovereign-live.yml MUST NOT contain ${forbidden}`,
    );
  }

  const tunnelTemplate = readFileSync(
    fileURLToPath(new URL('../deploy/cloudflare/cloudflared-config.template.yml', import.meta.url)),
    'utf8',
  );
  for (const mapping of [
    'intel-core.<PRIVATE_DOMAIN>',
    'http://127.0.0.1:4317',
    'pool-software.<PRIVATE_DOMAIN>',
    'http://127.0.0.1:4321',
    'pool-design.<PRIVATE_DOMAIN>',
    'http://127.0.0.1:4322',
    'pool-marketing.<PRIVATE_DOMAIN>',
    'http://127.0.0.1:4323',
    'pool-analysis.<PRIVATE_DOMAIN>',
    'http://127.0.0.1:4324',
    'pool-spatial.<PRIVATE_DOMAIN>',
    'http://127.0.0.1:4325',
    'service: http_status:404',
  ]) {
    assert.ok(tunnelTemplate.includes(mapping), `cloudflared-config.template.yml missing ${mapping}`);
  }
});

