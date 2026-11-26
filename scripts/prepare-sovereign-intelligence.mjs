#!/usr/bin/env node
/**
 * JENAN SECRET INTELLIGENCE WORLD — Complete Pre-AI Sovereign Preparation & Bootstrap Engine.
 *
 * Prepares EVERY infrastructure, cryptographic, database, encyclopedia, academy, factory,
 * and multi-world immunity component up to the EXACT threshold of entering AI provider keys —
 * and STOPS strictly before configuring or invoking any external AI model provider!
 *
 * Security & Constitutional Guarantees:
 *   - NEVER prints, logs, or commits secret values (writes only to gitignored `.env.sovereign.local`).
 *   - Leaves `JENAN_GEMINI_API_KEY`, `JENAN_OPENAI_API_KEY`, `JENAN_ANTHROPIC_API_KEY` EMPTY.
 *   - Enforces `JENAN_PRELAUNCH_LOCK=1`, `JENAN_PILOT_TRIO_ENABLED=0`, `JENAN_WORLD_IMMUNITY_ENFORCE=1`,
 *     and `JENAN_ENCRYPTION=on` (AES-256-GCM active KeyRing with k1 + standby rotation key k2).
 *   - Enforces physically separate Factory DB and World Immunity Security DB paths.
 *   - Idempotent: safe to re-run without duplicating rows or overwriting existing keys.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import { generateKey } from '../src/security/crypto-envelope.mjs';
import { openImmunityStore } from '../src/security/immunity-store.mjs';
import { createControlAuthority } from '../src/security/control-authority.mjs';
import { createWorldImmunity } from '../src/security/world-immunity.mjs';
import {
  MASTER_ENCYCLOPEDIA_DOMAINS,
  seedMasterEncyclopediaDomains,
} from '../src/knowledge/encyclopedia-and-experience-hub.mjs';
import { registerDynamicAcademyDomain } from '../src/academy/academy-self-evolution-engine.mjs';
import { stageBusinessKnowledgeDrafts } from '../src/knowledge/business-service-intake.mjs';
import { stagePlatformRobotCoverage } from '../src/factory/robot-production-engine.mjs';
import { provisionPilotTrio } from '../src/factory/pilot-trio.mjs';
import {
  encryptPlaintextRecords,
  inspectEncryptionCenterStatus,
  signSovereignAttestation,
  verifyEncryptedRecords,
  verifySovereignAttestation,
} from '../src/security/encryption-center-service.mjs';
import { auditProductionEnvironment } from './verify-secret-injection.mjs';

const DEFAULT_REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const FULL_WORLD_PERMISSIONS = Object.freeze({
  business: Object.freeze({
    operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
  }),
  software: Object.freeze({
    operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
  }),
  marketing: Object.freeze({
    operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
  }),
  stores: Object.freeze({
    operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
  }),
  market: Object.freeze({
    operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
  }),
  jobs: Object.freeze({
    operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
  }),
  academy: Object.freeze({
    operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
  }),
  programs: Object.freeze({
    operations: ['orders:create', 'orders:read', 'results:read', 'engines:catalog', 'engines:execute', 'engines:read'],
  }),
});

const randHex = (bytes = 32) => randomBytes(bytes).toString('hex');

export function parseEnvFile(content) {
  const env = {};
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

export function generateSovereignLocalEnv({
  repoRoot = DEFAULT_REPO_ROOT,
  envPath = resolve(repoRoot, '.env.sovereign.local'),
  forceRotate = false,
} = {}) {
  const absRoot = resolve(repoRoot);
  const absEnv = resolve(envPath);
  if (existsSync(absEnv) && !forceRotate) {
    const parsed = parseEnvFile(readFileSync(absEnv, 'utf8'));
    return { envPath: absEnv, env: parsed, created: false };
  }

  const factoryDbPath = resolve(absRoot, 'data', 'factory', 'jenan-intelligence.sqlite');
  const immunityDbPath = resolve(absRoot, 'data', 'security', 'world-immunity.sqlite');
  const backupStageDir = resolve(absRoot, 'data', 'backup-stage');
  mkdirSync(dirname(factoryDbPath), { recursive: true });
  mkdirSync(dirname(immunityDbPath), { recursive: true });
  mkdirSync(backupStageDir, { recursive: true });

  const worldTokens = {};
  for (const world of Object.keys(FULL_WORLD_PERMISSIONS)) {
    worldTokens[world] = randHex(32); // 64 printable ASCII hex chars (distinct per world)
  }

  const encryptionKeys = {
    k1: generateKey(),
    k2: generateKey(),
  };

  const envMap = {
    NODE_ENV: 'production',
    JENAN_REQUIRE_HTTPS: '1',
    JENAN_BIND_HOST: '127.0.0.1',
    JENAN_PORT: '4317',
    JENAN_DB_PATH: factoryDbPath,
    JENAN_IMMUNITY_DB_PATH: immunityDbPath,
    JENAN_BACKUP_STAGE_DIR: backupStageDir,
    JENAN_WORLD_IMMUNITY_ENFORCE: '1',
    JENAN_PRELAUNCH_LOCK: '1',
    JENAN_PILOT_TRIO_ENABLED: '0',
    JENAN_INTELLIGENCE_OWNER_USER_ID: 'owner-sovereign',
    JENAN_IMMUNITY_MONITOR_ID: 'monitor-sovereign',
    JENAN_IMMUNITY_REVIEWER_ID: 'reviewer-sovereign',
    JENAN_OWNER_SECRET: randHex(32),
    JENAN_REVIEWER_SECRET: randHex(32),
    JENAN_PORTAL_BRIDGE_SECRET: randHex(32),
    JENAN_ENGINES_OWNER_SECRET: randHex(32),
    JENAN_IMMUNITY_OWNER_CONTROL_SECRET: randHex(32),
    JENAN_IMMUNITY_MONITOR_CONTROL_SECRET: randHex(32),
    JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET: randHex(32),
    JENAN_WORLD_TOKENS_JSON: JSON.stringify(worldTokens),
    JENAN_WORLD_PERMISSIONS_JSON: JSON.stringify(FULL_WORLD_PERMISSIONS),
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify(encryptionKeys),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k1',
    JENAN_ENGINES_BIND_HOST: '127.0.0.1',
    JENAN_ENGINES_SOFTWARE_PORT: '4321',
    JENAN_ENGINES_DESIGN_PORT: '4322',
    JENAN_ENGINES_MARKETING_PORT: '4323',
    JENAN_ENGINES_BUSINESS_ANALYSIS_PORT: '4324',
    JENAN_ENGINES_SPATIAL_MAPS_PORT: '4325',
    // === STOP LINE: AI MODEL PROVIDER KEYS (LEFT EMPTY UNTIL OWNER INPUT) ===
    JENAN_GEMINI_API_KEY: '',
    JENAN_OPENAI_API_KEY: '',
    JENAN_ANTHROPIC_API_KEY: '',
  };

  const lines = [
    '# ==============================================================================',
    '# JENAN SECRET INTELLIGENCE WORLD — Sovereign Local Runtime Configuration',
    '# GITIGNORED (.env.*) — NEVER COMMIT THIS FILE OR COPY ITS KEYS TO OTHER REPOS.',
    '# ==============================================================================',
    '',
    '# 1. Runtime & Loopback Hardening',
    `NODE_ENV=${envMap.NODE_ENV}`,
    `JENAN_REQUIRE_HTTPS=${envMap.JENAN_REQUIRE_HTTPS}`,
    `JENAN_BIND_HOST=${envMap.JENAN_BIND_HOST}`,
    `JENAN_PORT=${envMap.JENAN_PORT}`,
    `JENAN_PRELAUNCH_LOCK=${envMap.JENAN_PRELAUNCH_LOCK}`,
    `JENAN_PILOT_TRIO_ENABLED=${envMap.JENAN_PILOT_TRIO_ENABLED}`,
    '',
    '# 2. Physically Separate Private Databases (Factory vs. World Immunity Security)',
    `JENAN_DB_PATH=${envMap.JENAN_DB_PATH}`,
    `JENAN_IMMUNITY_DB_PATH=${envMap.JENAN_IMMUNITY_DB_PATH}`,
    `JENAN_BACKUP_STAGE_DIR=${envMap.JENAN_BACKUP_STAGE_DIR}`,
    '',
    '# 3. Sovereign Control Plane Identities & Cryptographic Credentials',
    `JENAN_WORLD_IMMUNITY_ENFORCE=${envMap.JENAN_WORLD_IMMUNITY_ENFORCE}`,
    `JENAN_INTELLIGENCE_OWNER_USER_ID=${envMap.JENAN_INTELLIGENCE_OWNER_USER_ID}`,
    `JENAN_IMMUNITY_MONITOR_ID=${envMap.JENAN_IMMUNITY_MONITOR_ID}`,
    `JENAN_IMMUNITY_REVIEWER_ID=${envMap.JENAN_IMMUNITY_REVIEWER_ID}`,
    `JENAN_OWNER_SECRET=${envMap.JENAN_OWNER_SECRET}`,
    `JENAN_REVIEWER_SECRET=${envMap.JENAN_REVIEWER_SECRET}`,
    `JENAN_PORTAL_BRIDGE_SECRET=${envMap.JENAN_PORTAL_BRIDGE_SECRET}`,
    `JENAN_ENGINES_OWNER_SECRET=${envMap.JENAN_ENGINES_OWNER_SECRET}`,
    `JENAN_IMMUNITY_OWNER_CONTROL_SECRET=${envMap.JENAN_IMMUNITY_OWNER_CONTROL_SECRET}`,
    `JENAN_IMMUNITY_MONITOR_CONTROL_SECRET=${envMap.JENAN_IMMUNITY_MONITOR_CONTROL_SECRET}`,
    `JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET=${envMap.JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET}`,
    '',
    '# 4. Multi-World Authenticated Bridge Credentials & Least-Privilege Permissions (8 Worlds)',
    `JENAN_WORLD_TOKENS_JSON=${envMap.JENAN_WORLD_TOKENS_JSON}`,
    `JENAN_WORLD_PERMISSIONS_JSON=${envMap.JENAN_WORLD_PERMISSIONS_JSON}`,
    '',
    '# 5. AES-256-GCM Envelope Encryption Center (Active KeyRing: k1 active, k2 standby rotation)',
    `JENAN_ENCRYPTION=${envMap.JENAN_ENCRYPTION}`,
    `JENAN_ENCRYPTION_KEYS=${envMap.JENAN_ENCRYPTION_KEYS}`,
    `JENAN_ENCRYPTION_ACTIVE_KEY=${envMap.JENAN_ENCRYPTION_ACTIVE_KEY}`,
    '',
    '# 6. Five Isolated Bulkhead Engine Pools (software / design / marketing / business-analysis / spatial-maps)',
    `JENAN_ENGINES_BIND_HOST=${envMap.JENAN_ENGINES_BIND_HOST}`,
    `JENAN_ENGINES_SOFTWARE_PORT=${envMap.JENAN_ENGINES_SOFTWARE_PORT}`,
    `JENAN_ENGINES_DESIGN_PORT=${envMap.JENAN_ENGINES_DESIGN_PORT}`,
    `JENAN_ENGINES_MARKETING_PORT=${envMap.JENAN_ENGINES_MARKETING_PORT}`,
    `JENAN_ENGINES_BUSINESS_ANALYSIS_PORT=${envMap.JENAN_ENGINES_BUSINESS_ANALYSIS_PORT}`,
    `JENAN_ENGINES_SPATIAL_MAPS_PORT=${envMap.JENAN_ENGINES_SPATIAL_MAPS_PORT}`,
    '',
    '# ==============================================================================',
    '# 7. STOP LINE — ENTER YOUR AI PROVIDER KEYS BELOW ONLY WHEN READY TO GO LIVE',
    '# ==============================================================================',
    `JENAN_GEMINI_API_KEY=${envMap.JENAN_GEMINI_API_KEY}`,
    `JENAN_OPENAI_API_KEY=${envMap.JENAN_OPENAI_API_KEY}`,
    `JENAN_ANTHROPIC_API_KEY=${envMap.JENAN_ANTHROPIC_API_KEY}`,
    '',
  ];

  mkdirSync(dirname(absEnv), { recursive: true });
  writeFileSync(absEnv, lines.join('\n'), { encoding: 'utf8', mode: 0o600 });
  return { envPath: absEnv, env: envMap, created: true };
}

export function prepareSovereignIntelligence({
  repoRoot = DEFAULT_REPO_ROOT,
  envPath = resolve(repoRoot, '.env.sovereign.local'),
  forceRotate = false,
} = {}) {
  const { envPath: finalEnvPath, env, created: envCreated } = generateSovereignLocalEnv({
    repoRoot,
    envPath,
    forceRotate,
  });

  // 1. Run strict 16-point secret & production environment audit (never logs secrets!)
  const envAudit = auditProductionEnvironment(env);
  if (!envAudit.ok) {
    const failedChecks = envAudit.checks.filter((c) => !c.ok);
    throw new Error(`Pre-AI production environment audit failed: ${JSON.stringify(failedChecks)}`);
  }

  // 2. Inject encryption env strictly for this bootstrap process without printing keys
  const prevEnv = {
    JENAN_ENCRYPTION: process.env.JENAN_ENCRYPTION,
    JENAN_ENCRYPTION_KEYS: process.env.JENAN_ENCRYPTION_KEYS,
    JENAN_ENCRYPTION_ACTIVE_KEY: process.env.JENAN_ENCRYPTION_ACTIVE_KEY,
  };
  process.env.JENAN_ENCRYPTION = env.JENAN_ENCRYPTION;
  process.env.JENAN_ENCRYPTION_KEYS = env.JENAN_ENCRYPTION_KEYS;
  process.env.JENAN_ENCRYPTION_ACTIVE_KEY = env.JENAN_ENCRYPTION_ACTIVE_KEY;

  const db = openStore(env.JENAN_DB_PATH);
  const securityDb = openImmunityStore(env.JENAN_IMMUNITY_DB_PATH, { production: true });

  try {
    initializePrivateFactoryStore(db, { securityDb });

    const owner = { id: env.JENAN_INTELLIGENCE_OWNER_USER_ID, role: 'SUPER_ADMIN' };

    // 3. Enroll all 8 worlds into the dedicated World Immunity Security DB
    const authority = createControlAuthority({
      ownerUserId: env.JENAN_INTELLIGENCE_OWNER_USER_ID,
      monitorId: env.JENAN_IMMUNITY_MONITOR_ID,
      reviewerId: env.JENAN_IMMUNITY_REVIEWER_ID,
      ownerSecret: env.JENAN_IMMUNITY_OWNER_CONTROL_SECRET,
      monitorSecret: env.JENAN_IMMUNITY_MONITOR_CONTROL_SECRET,
      reviewerSecret: env.JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET,
    });
    const immunity = createWorldImmunity(securityDb, {
      ownerUserId: env.JENAN_INTELLIGENCE_OWNER_USER_ID,
      authority,
      requireVerifiedActors: true,
    });
    const worldTokens = JSON.parse(env.JENAN_WORLD_TOKENS_JSON);
    let worldsEnrolled = 0;
    for (const [world, token] of Object.entries(worldTokens)) {
      if (!securityDb.prepare('SELECT world FROM immunity_worlds WHERE world=?').get(world)) {
        immunity.enrollWorld(world, token, {
          id: env.JENAN_INTELLIGENCE_OWNER_USER_ID,
          role: 'SUPER_ADMIN',
          proof: env.JENAN_IMMUNITY_OWNER_CONTROL_SECRET,
        });
        worldsEnrolled += 1;
      }
    }

    // 4. Seed all 12 Master Scientific Encyclopedias + 12 Dynamic Academy Colleges/Domains
    const encyclopediaSeed = seedMasterEncyclopediaDomains(db, owner);
    let academyDomainsCreated = 0;
    for (const dom of MASTER_ENCYCLOPEDIA_DOMAINS) {
      const res = registerDynamicAcademyDomain(
        db,
        {
          domainKey: dom.domainKey,
          collegeKey: dom.category.toLowerCase(),
          titleAr: dom.titleAr,
          titleEn: dom.titleEn,
          specialization: dom.domainKey,
          encyclopediaDomainKey: dom.domainKey,
          descriptionAr: dom.descriptionAr,
          subdisciplines: dom.subdisciplines,
        },
        owner,
      );
      if (res.created) academyDomainsCreated += 1;
    }

    // 5. Provision Pilot Trio+1 certified sovereign robots (locked awaiting Owner Launch Order & AI key)
    //    — also idempotently seeds & syncs the deep Advertising & Marketing Academy Classification!
    const pilotProvision = provisionPilotTrio(db, { validityDays: 365, env }, { owner });
    const advertisingSeed = pilotProvision.advertisingAcademy;

    // 6. Stage 9 Business World Service Knowledge drafts (DRAFT only — zero auto-publication)
    const knowledgeDrafts = stageBusinessKnowledgeDrafts(db, owner);

    // 7. Stage 36-slot (9×4) Platform Robot Coverage Matrix (REVIEW only — zero auto-activation)
    const coverage = stagePlatformRobotCoverage(db, { world: 'business' }, owner);

    // 9. Seal any remaining plaintext fields under active AES-256-GCM KeyRing + verify 100% integrity
    const sealReport = encryptPlaintextRecords(
      db,
      { apply: true, operator: 'sovereign-bootstrap' },
      owner,
      { env },
    );
    const verifyEnc = verifyEncryptedRecords(db, { env });
    if (!verifyEnc.allValid) {
      throw new Error(`Encryption center verification failed: ${JSON.stringify(verifyEnc)}`);
    }

    // 10. Initialize Sovereign Ed25519 Authority Key & sign Pre-AI Readiness Attestation
    const readinessPayload = {
      sovereignRelease: '3.0.0-complete-intelligence-world',
      preparedAt: new Date().toISOString(),
      encyclopediaDomains: encyclopediaSeed.totalDomains,
      protectedWorlds: Object.keys(worldTokens).length,
      encryptionActiveKey: env.JENAN_ENCRYPTION_ACTIVE_KEY,
      aiKeysEntered: false,
      prelaunchLock: env.JENAN_PRELAUNCH_LOCK === '1',
    };
    const attestation = signSovereignAttestation(
      db,
      {
        subjectType: 'CUSTOM',
        subjectId: 'sovereign-pre-ai-readiness-v3',
        payload: readinessPayload,
      },
      owner,
      { env },
    );
    const attestationCheck = verifySovereignAttestation(db, {
      attestationId: attestation.attestationId,
      payload: readinessPayload,
    });
    if (!attestationCheck.valid) {
      throw new Error('Sovereign Ed25519 readiness attestation verification failed');
    }

    const encStatus = inspectEncryptionCenterStatus(db, { env });
    const snapshot = privateFactorySnapshot(db, { securityDb });

    return Object.freeze({
      status: 'READY_AWAITING_AI_KEYS_ONLY',
      envFile: finalEnvPath,
      envFileCreated: envCreated,
      secretInjectionAudit: { passed: envAudit.passed, total: envAudit.total, ok: envAudit.ok },
      databases: {
        factoryDbPath: env.JENAN_DB_PATH,
        immunityDbPath: env.JENAN_IMMUNITY_DB_PATH,
        separated: true,
      },
      worldImmunity: {
        totalEnrolledWorlds: snapshot.protectedWorlds,
        newlyEnrolledThisRun: worldsEnrolled,
        worlds: Object.keys(worldTokens),
      },
      encyclopedia: {
        totalDomains: encyclopediaSeed.totalDomains,
        stagedBusinessKnowledgeDrafts: knowledgeDrafts.stagedCount ?? knowledgeDrafts.created ?? 0,
      },
      academy: {
        dynamicCollegesAndDomains: snapshot.academyDynamicDomains,
        newlyCreatedDomainsThisRun: academyDomainsCreated,
        advertisingClassificationReady: Boolean(advertisingSeed?.classificationKey),
        programs: snapshot.academyPrograms,
        courses: snapshot.academyCourses,
        lessons: snapshot.academyLessons,
        labs: snapshot.academyLabs,
        skills: snapshot.academySkills,
      },
      factory: {
        coverageSlotsStaged: coverage.totalSlots ?? 36,
        factoryRobots: snapshot.factoryRobots,
        pilotTrioProvisioned: snapshot.pilotTrioProvisioned,
        pilotLaunchAuthorized: pilotProvision.overview?.controls?.launchAuthorized ?? false,
      },
      encryptionCenter: {
        mode: encStatus.mode,
        writes: encStatus.writes,
        activeKeyId: encStatus.activeKeyId,
        configuredKeyIds: encStatus.configuredKeyIds,
        plaintextFieldsRemaining: verifyEnc.plaintext,
        encryptedFieldsVerified: verifyEnc.readable,
        allEncryptedFieldsValid: verifyEnc.allValid,
        newlySealedThisRun: sealReport.changed,
        sovereignEd25519Fingerprint: attestation.signerFingerprint,
        attestationVerified: attestationCheck.valid,
      },
      aiProviderStopLine: {
        geminiKeyConfigured: Boolean(env.JENAN_GEMINI_API_KEY?.trim()),
        openaiKeyConfigured: Boolean(env.JENAN_OPENAI_API_KEY?.trim()),
        anthropicKeyConfigured: Boolean(env.JENAN_ANTHROPIC_API_KEY?.trim()),
        prelaunchLock: env.JENAN_PRELAUNCH_LOCK === '1',
        pilotTrioLiveEnabled: env.JENAN_PILOT_TRIO_ENABLED === '1',
        externalModelCalls: snapshot.externalModelCalls,
        automaticTasksStarted: snapshot.automaticTasksStarted,
      },
    });
  } finally {
    db.close();
    securityDb.close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const forceRotate = process.argv.includes('--rotate-local');
  const report = prepareSovereignIntelligence({ forceRotate });
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
