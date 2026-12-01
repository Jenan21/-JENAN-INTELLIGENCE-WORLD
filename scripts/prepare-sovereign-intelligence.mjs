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
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

export const POOL_LEAST_PRIVILEGE_SPECS = Object.freeze([
  Object.freeze({
    pool: 'software',
    portEnv: 'JENAN_ENGINES_SOFTWARE_PORT',
    defaultPort: 4321,
    ownerSecretEnv: 'JENAN_SOFTWARE_POOL_OWNER_SECRET',
    worldTokensEnv: 'JENAN_SOFTWARE_POOL_WORLD_TOKENS_JSON',
    worldPermissionsEnv: 'JENAN_SOFTWARE_POOL_WORLD_PERMISSIONS_JSON',
    authorizedWorlds: Object.freeze(['software', 'business', 'stores']),
  }),
  Object.freeze({
    pool: 'design',
    portEnv: 'JENAN_ENGINES_DESIGN_PORT',
    defaultPort: 4322,
    ownerSecretEnv: 'JENAN_DESIGN_POOL_OWNER_SECRET',
    worldTokensEnv: 'JENAN_DESIGN_POOL_WORLD_TOKENS_JSON',
    worldPermissionsEnv: 'JENAN_DESIGN_POOL_WORLD_PERMISSIONS_JSON',
    authorizedWorlds: Object.freeze(['business', 'marketing', 'stores', 'academy', 'programs']),
  }),
  Object.freeze({
    pool: 'marketing',
    portEnv: 'JENAN_ENGINES_MARKETING_PORT',
    defaultPort: 4323,
    ownerSecretEnv: 'JENAN_MARKETING_POOL_OWNER_SECRET',
    worldTokensEnv: 'JENAN_MARKETING_POOL_WORLD_TOKENS_JSON',
    worldPermissionsEnv: 'JENAN_MARKETING_POOL_WORLD_PERMISSIONS_JSON',
    authorizedWorlds: Object.freeze(['marketing', 'business', 'stores']),
  }),
  Object.freeze({
    pool: 'business-analysis',
    portEnv: 'JENAN_ENGINES_BUSINESS_ANALYSIS_PORT',
    defaultPort: 4324,
    ownerSecretEnv: 'JENAN_BUSINESS_ANALYSIS_POOL_OWNER_SECRET',
    worldTokensEnv: 'JENAN_BUSINESS_ANALYSIS_POOL_WORLD_TOKENS_JSON',
    worldPermissionsEnv: 'JENAN_BUSINESS_ANALYSIS_POOL_WORLD_PERMISSIONS_JSON',
    authorizedWorlds: Object.freeze(['business', 'market', 'programs']),
  }),
  Object.freeze({
    pool: 'spatial-maps',
    portEnv: 'JENAN_ENGINES_SPATIAL_MAPS_PORT',
    defaultPort: 4325,
    ownerSecretEnv: 'JENAN_SPATIAL_MAPS_POOL_OWNER_SECRET',
    worldTokensEnv: 'JENAN_SPATIAL_MAPS_POOL_WORLD_TOKENS_JSON',
    worldPermissionsEnv: 'JENAN_SPATIAL_MAPS_POOL_WORLD_PERMISSIONS_JSON',
    authorizedWorlds: Object.freeze(['business', 'market', 'jobs', 'stores']),
  }),
]);

const CORE_SECRET_KEYS = Object.freeze([
  'JENAN_OWNER_SECRET',
  'JENAN_REVIEWER_SECRET',
  'JENAN_PORTAL_BRIDGE_SECRET',
  'JENAN_ENGINES_OWNER_SECRET',
  'JENAN_IMMUNITY_OWNER_CONTROL_SECRET',
  'JENAN_IMMUNITY_MONITOR_CONTROL_SECRET',
  'JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET',
]);

const randHex = (bytes = 32) => randomBytes(bytes).toString('hex');

function uniqueRandHex(usedSecrets, bytes = 32) {
  let candidate = randHex(bytes);
  while (usedSecrets.has(candidate)) {
    candidate = randHex(bytes);
  }
  usedSecrets.add(candidate);
  return candidate;
}

function collectKnownSecrets(env) {
  const used = new Set();
  const record = (val) => {
    if (typeof val === 'string' && val.trim() !== '') used.add(val.trim());
  };
  for (const key of CORE_SECRET_KEYS) record(env[key]);
  const recordJsonValues = (raw) => {
    if (typeof raw !== 'string' || !raw.trim()) return;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const v of Object.values(parsed)) record(v);
      }
    } catch {
      // ignore malformed JSON during collection; strict validation runs afterwards
    }
  };
  recordJsonValues(env.JENAN_WORLD_TOKENS_JSON);
  for (const spec of POOL_LEAST_PRIVILEGE_SPECS) {
    record(env[spec.ownerSecretEnv]);
    recordJsonValues(env[spec.worldTokensEnv]);
  }
  return used;
}

function generatePoolWorldTokens(authorizedWorlds, usedSecrets) {
  const tokens = {};
  for (const world of authorizedWorlds) {
    tokens[world] = uniqueRandHex(usedSecrets, 32);
  }
  return tokens;
}

export function validatePoolLeastPrivilegeEnv(env) {
  const seen = new Map();
  const register = (label, value) => {
    if (typeof value !== 'string' || value.length < 48 || !/^[!-~]+$/.test(value) || /replace-with|example/i.test(value)) {
      throw new Error(`Invalid least-privilege pool credential for ${label}`);
    }
    if (seen.has(value)) {
      throw new Error(`Duplicate credential detected: ${label} collides with ${seen.get(value)}`);
    }
    seen.set(value, label);
  };

  for (const key of CORE_SECRET_KEYS) {
    if (typeof env[key] === 'string' && env[key].trim() !== '') {
      seen.set(env[key].trim(), key);
    }
  }
  if (typeof env.JENAN_WORLD_TOKENS_JSON === 'string' && env.JENAN_WORLD_TOKENS_JSON.trim() !== '') {
    const coreWorldTokens = JSON.parse(env.JENAN_WORLD_TOKENS_JSON);
    for (const [world, token] of Object.entries(coreWorldTokens)) {
      seen.set(token, `JENAN_WORLD_TOKENS_JSON:${world}`);
    }
  }

  let totalPoolWorldTokens = 0;
  for (const spec of POOL_LEAST_PRIVILEGE_SPECS) {
    register(spec.ownerSecretEnv, env[spec.ownerSecretEnv]);
    let parsedTokens;
    try {
      parsedTokens = JSON.parse(env[spec.worldTokensEnv] ?? '');
    } catch {
      throw new Error(`${spec.worldTokensEnv} must be valid JSON`);
    }
    if (!parsedTokens || typeof parsedTokens !== 'object' || Array.isArray(parsedTokens)) {
      throw new Error(`${spec.worldTokensEnv} must be a JSON object`);
    }
    const keys = Object.keys(parsedTokens);
    const allowedSet = new Set(spec.authorizedWorlds);
    for (const world of keys) {
      if (!allowedSet.has(world)) {
        throw new Error(`${spec.worldTokensEnv} grants unauthorized world '${world}' for pool '${spec.pool}'`);
      }
      register(`${spec.worldTokensEnv}:${world}`, parsedTokens[world]);
      totalPoolWorldTokens += 1;
    }
    for (const reqWorld of spec.authorizedWorlds) {
      if (!(reqWorld in parsedTokens)) {
        throw new Error(`${spec.worldTokensEnv} is missing authorized world '${reqWorld}' for pool '${spec.pool}'`);
      }
    }
  }

  return Object.freeze({
    poolsConfigured: POOL_LEAST_PRIVILEGE_SPECS.length,
    totalPoolOwnerSecrets: POOL_LEAST_PRIVILEGE_SPECS.length,
    totalPoolWorldTokens,
    distinctCredentialsVerified: true,
  });
}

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
    const rawContent = readFileSync(absEnv, 'utf8');
    const parsed = parseEnvFile(rawContent);
    const usedSecrets = collectKnownSecrets(parsed);
    const missingEntries = [];

    for (const spec of POOL_LEAST_PRIVILEGE_SPECS) {
      if (!parsed[spec.ownerSecretEnv]) {
        const secret = uniqueRandHex(usedSecrets, 32);
        parsed[spec.ownerSecretEnv] = secret;
        missingEntries.push([spec.ownerSecretEnv, secret]);
      }
      if (!parsed[spec.worldTokensEnv]) {
        const poolTokensJson = JSON.stringify(generatePoolWorldTokens(spec.authorizedWorlds, usedSecrets));
        parsed[spec.worldTokensEnv] = poolTokensJson;
        missingEntries.push([spec.worldTokensEnv, poolTokensJson]);
      }
    }

    if (missingEntries.length > 0) {
      const prefix = rawContent.length > 0 && !rawContent.endsWith('\n') ? '\n' : '';
      const backfillBlock = [
        '',
        '# 6b. Per-Pool Least-Privilege Credentials (backfilled cleanly without rotating existing secrets)',
        ...missingEntries.map(([k, v]) => `${k}=${v}`),
        '',
      ].join('\n');
      writeFileSync(absEnv, rawContent + prefix + backfillBlock, { encoding: 'utf8', mode: 0o600 });
      chmodSync(absEnv, 0o600);
    }

    return {
      envPath: absEnv,
      env: parsed,
      created: false,
      backfilledKeys: missingEntries.map(([k]) => k),
    };
  }

  const factoryDbPath = resolve(absRoot, 'data', 'factory', 'jenan-intelligence.sqlite');
  const immunityDbPath = resolve(absRoot, 'data', 'security', 'world-immunity.sqlite');
  const backupStageDir = resolve(absRoot, 'data', 'backup-stage');
  mkdirSync(dirname(factoryDbPath), { recursive: true });
  mkdirSync(dirname(immunityDbPath), { recursive: true });
  mkdirSync(backupStageDir, { recursive: true });

  const usedSecrets = new Set();
  const worldTokens = {};
  for (const world of Object.keys(FULL_WORLD_PERMISSIONS)) {
    worldTokens[world] = uniqueRandHex(usedSecrets, 32); // 64 printable ASCII hex chars (distinct per world)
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
    JENAN_OWNER_SECRET: uniqueRandHex(usedSecrets, 32),
    JENAN_REVIEWER_SECRET: uniqueRandHex(usedSecrets, 32),
    JENAN_PORTAL_BRIDGE_SECRET: uniqueRandHex(usedSecrets, 32),
    JENAN_ENGINES_OWNER_SECRET: uniqueRandHex(usedSecrets, 32),
    JENAN_IMMUNITY_OWNER_CONTROL_SECRET: uniqueRandHex(usedSecrets, 32),
    JENAN_IMMUNITY_MONITOR_CONTROL_SECRET: uniqueRandHex(usedSecrets, 32),
    JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET: uniqueRandHex(usedSecrets, 32),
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
    // === Per-Pool Least-Privilege Isolation Credentials (5 Bulkhead Pools) ===
    ...Object.fromEntries(
      POOL_LEAST_PRIVILEGE_SPECS.flatMap((spec) => [
        [spec.ownerSecretEnv, uniqueRandHex(usedSecrets, 32)],
        [spec.worldTokensEnv, JSON.stringify(generatePoolWorldTokens(spec.authorizedWorlds, usedSecrets))],
      ]),
    ),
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
    '# 6b. Per-Pool Least-Privilege Credentials (distinct owner secret & authorized-world tokens per pool)',
    ...POOL_LEAST_PRIVILEGE_SPECS.flatMap((spec) => [
      `${spec.ownerSecretEnv}=${envMap[spec.ownerSecretEnv]}`,
      `${spec.worldTokensEnv}=${envMap[spec.worldTokensEnv]}`,
    ]),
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
  return { envPath: absEnv, env: envMap, created: true, backfilledKeys: [] };
}

export function prepareSovereignIntelligence({
  repoRoot = DEFAULT_REPO_ROOT,
  envPath = resolve(repoRoot, '.env.sovereign.local'),
  forceRotate = false,
} = {}) {
  const { envPath: finalEnvPath, env, created: envCreated, backfilledKeys } = generateSovereignLocalEnv({
    repoRoot,
    envPath,
    forceRotate,
  });

  // 1. Run strict 16-point secret & production environment audit + per-pool least-privilege validation (never logs secrets!)
  const envAudit = auditProductionEnvironment(env);
  if (!envAudit.ok) {
    const failedChecks = envAudit.checks.filter((c) => !c.ok);
    throw new Error(`Pre-AI production environment audit failed: ${JSON.stringify(failedChecks)}`);
  }
  const poolCredentialAudit = validatePoolLeastPrivilegeEnv(env);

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
      poolLeastPrivilege: {
        ...poolCredentialAudit,
        backfilledKeysCount: backfilledKeys.length,
        authorizedWorldsByPool: Object.fromEntries(
          POOL_LEAST_PRIVILEGE_SPECS.map((s) => [s.pool, [...s.authorizedWorlds]]),
        ),
      },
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
