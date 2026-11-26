import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareSovereignIntelligence } from '../scripts/prepare-sovereign-intelligence.mjs';

test('Sovereign Pre-AI Bootstrap prepares encrypted DBs, 12 encyclopedias, 12 academy domains, 8 worlds immunity, 36 coverage slots & stops strictly before AI keys', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'jenan-sovereign-prep-'));
  try {
    const first = prepareSovereignIntelligence({ repoRoot: tempRoot });
    assert.equal(first.status, 'READY_AWAITING_AI_KEYS_ONLY');
    assert.equal(first.envFileCreated, true);
    assert.equal(first.secretInjectionAudit.ok, true);
    assert.equal(first.secretInjectionAudit.passed, first.secretInjectionAudit.total);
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

    // Verify .env.sovereign.local contains the explicit empty AI stop line
    const envRaw = readFileSync(first.envFile, 'utf8');
    assert.ok(envRaw.includes('JENAN_GEMINI_API_KEY=\n'));
    assert.ok(envRaw.includes('JENAN_OPENAI_API_KEY=\n'));
    assert.ok(envRaw.includes('JENAN_ANTHROPIC_API_KEY=\n'));

    // Re-running is 100% idempotent (preserves existing keys and never duplicates rows!)
    const second = prepareSovereignIntelligence({ repoRoot: tempRoot });
    assert.equal(second.envFileCreated, false);
    assert.equal(second.worldImmunity.newlyEnrolledThisRun, 0);
    assert.equal(second.academy.newlyCreatedDomainsThisRun, 0);
    assert.equal(second.encryptionCenter.plaintextFieldsRemaining, 0);
    assert.equal(second.encryptionCenter.allEncryptedFieldsValid, true);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
