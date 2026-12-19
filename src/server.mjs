import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {resolve,isAbsolute} from 'node:path';
import {
  DomainError, openStore, createOrder, routeSales, manufacturingReady,
  addInventory, submitTaskResult, approveDelivery, listOrders, listResults,
  getOverview, createKnowledge, reviewKnowledge, listKnowledge, knowledgeForRobot,
  proposeExperiment, listExperiments, listAudit, recordAudit,
  issueSsoTicket, consumeSsoTicket, createSession, validateSession, revokeSession,
} from './core.mjs';
import {initializePrivateFactoryStore, privateFactorySnapshot} from './factory/index.mjs';
import {stageAuthenticatedRobotOrder} from './factory/bridge-intake.mjs';
import {
  provisionPilotTrio,
  getPilotTrioOverview,
  executePilotRobotMission,
  setPilotRobotStatus,
  updatePilotBudgetControls,
  recordIntelligenceCenterEntry,
  authorizePilotLaunch,
  revokePilotLaunch,
} from './factory/pilot-trio.mjs';
import {
  getCreativeStudioCatalog,
  generateCreativeAssetPack,
  readCreativeAssetFile,
} from './creative/studio-service.mjs';
import {
  MAX_ENGINE_HTTP_BODY_BYTES,
  deleteEngineArtifact,
  executeEngineJob,
  getCentralEngineCatalog,
  getEngineGatewayMetrics,
  listEngineJobs,
  purgeExpiredEngineArtifacts,
  readEngineArtifact,
} from './engines/engine-gateway.mjs';
import {
  ENGINE_POOL_PROFILES,
  createPoolTelemetry,
  filterCatalogForPool,
} from './engines/pool-telemetry.mjs';
import { isProviderConfigured } from './models/provider-adapter.mjs';
import {
  listAcademyClassifications,
  getAcademyClassificationDetail,
  seedAdvertisingMarketingClassification,
  matchAcademyClassification,
  enrollRobotInClassification,
} from './academy/classifications.mjs';
import {
  getAcademyTaxonomySummary,
  searchAcademyTaxonomy,
  DARK_ROBOT_THREAT_ARCHETYPES,
  DARK_ROBOT_DEFENSIVE_SAFETY_RULES,
} from './academy/taxonomy-catalog.mjs';
import {
  listWorldRobotProfiles,
  prepareSpecializedWorldBatch,
} from './factory/world-robot-profiles.mjs';
import {
  createRobotCandidate,
  importRobotCandidates,
  exportRobotTransferRecord,
  updateRobotProfile,
  linkAndActivateCertifiedRobot,
  allocateAgentRuntime,
  releaseAgentRuntime,
  applyRobotLifecycleAction,
  stagePlatformRobotCoverage,
  getPlatformRobotCoverage,
  generateCandidatesForWorkforceDemand,
  createProcurementOrder,
  advanceProcurementOrderStage,
  createFactoryRobotTask,
  summarizeFactoryRobots,
  listFactoryRobots,
  PROCUREMENT_PIPELINE_STEPS,
} from './factory/robot-production-engine.mjs';
import {
  ACADEMY_SPECIALIST_ROBOT_PROFILES,
  DARK_ROBOT_IDENTITIES,
  DARK_ROBOT_SOFTWARE_CATEGORIES,
  DARK_ROBOT_LEARNING_PHASES,
  ACADEMY_SPECIALIST_INTEGRATIONS,
  ACADEMY_SPECIALIST_DEVELOPMENT_CYCLE,
  validateSpecialistCatalogIntegrity,
} from './academy/specialist-profiles-catalog.mjs';
import {
  createAcademyCohort,
  enrollProfileInCohort,
  addExamQuestion,
  recordSandboxLabRun,
  refreshCertificationExpiry,
  addSkillRelation,
  setAgentLanguageProficiency,
  createGeographyNode,
  recordGeographicKnowledge,
  refreshGeographicKnowledgeFreshness,
  addGenomeCapability,
  createCurriculumVersion,
  proposeCurriculumChange,
  selectEligibleCertifiedProfiles,
} from './academy/evolution-and-operations-service.mjs';
import {
  recordMissionPerformance,
  promoteValidatedExperienceToKnowledge,
  getRobotEvolutionSummary,
} from './evolution/robot-evolution-and-rd-engine.mjs';
import {
  listTopSecretVaultEntries,
  upsertTopSecretVaultEntry,
  revealTopSecretVaultEntry,
  deleteTopSecretVaultEntry,
} from './security/top-secret-vault.mjs';
import {
  createVersionedKnowledge,
  createKnowledgeVersion,
  reviewKnowledgeVersion,
  rollbackKnowledge,
  compareKnowledgeVersions,
  grantRobotKnowledgeAccess,
  revokeRobotKnowledgeAccess,
  retrieveGrantedRobotKnowledge,
  requestAcademyKnowledgeRelease,
  approveAcademyKnowledgeRelease,
  intakeReferenceDocument,
} from './knowledge/versioned-knowledge-and-intake.mjs';
import {
  createTaskAssignment,
  transitionTaskAssignment,
  listTaskAssignments,
  verifyTaskAssignmentAuditChain,
  getOrchestrationCommandSummary,
} from './orchestration/task-assignment-service.mjs';
import {
  createSalesPackage,
  calculatePackageQuote,
  createSalesCampaign,
  recordFunnelEvent,
  getFunnelConversionReport,
  createSalesOpportunityAndRoute,
  getSalesDepartmentSummary,
} from './sales/sales-department-service.mjs';
import {
  getMultiWorldEngineRegistry,
  setGlobalOrPoolKillSwitch,
  setWorldEngineHoldOrQuarantine,
  issueExecutiveDirective,
  executeExecutiveDirective,
  buildExecutiveCommandReport,
} from './executive/executive-command-service.mjs';
import {
  CONSTITUTION_POLICY_TIERS,
  CONSTITUTION_TIER_TEMPLATES,
  issueRobotConstitution,
  amendRobotConstitution,
  revokeRobotConstitution,
  getActiveRobotConstitution,
  listRobotConstitutionHistory,
  evaluateConstitutionAction,
  getConstitutionCenterSummary,
} from './factory/robot-constitution-engine.mjs';
import {
  registerCustomGene,
  listAvailableGenes,
  composeRobotGenome,
  composeHybridGenome,
  upgradeRobotGenome,
  manufactureCustomRobot,
  manufactureHybridRobot,
  listComposedRobots,
  getRobotGenome,
  getCustomGenomeSummary,
} from './factory/custom-genome-composer.mjs';
import {
  getDarkGenomeCatalog,
  getDarkGenomeForgeSummary,
  seedDarkGenePool,
  manufactureDarkGenomeRobot,
  infuseDarkGenesIntoRobot,
  recordDarkAcademyPhaseOutcome,
  auditDarkRobotContainment,
  evaluateDarkRobotAction,
  getDarkGenomeDeployment,
  listDarkGenomeDeployments,
} from './factory/dark-genome-forge.mjs';
import {
  getCryptoCorpsCatalog,
  getCryptoCorpsOverview,
  provisionCryptoSniperCorps,
  evaluateCryptoOpportunity,
  openPaperPosition,
  updateOrClosePaperPosition,
  recordSquadErrorAndAccountability,
  runSupremeCommandOversightCycle,
  expandCryptoSquad,
} from './trading/crypto-sniper-corps.mjs';
import {
  getExchangeSimCatalog,
  initializeExchangeSimEnvironment,
  createSimAccount,
  getAccountPortfolio,
  getMarketOrderbook,
  getMarketCandlesWithIndicators,
  placeSimOrder,
  cancelSimOrder,
  stepMarketTick,
  injectBattleScenario,
  getExchangeSimSnapshot,
} from './exchange-sim/matching-engine.mjs';
import {
  registerEncyclopediaDomain,
  seedMasterEncyclopediaDomains,
  seedFoundationalEncyclopediaArticles,
  listEncyclopediaDomains,
  publishEncyclopediaArticle,
  reviewEncyclopediaArticle,
  discoverKnowledgeResources,
  broadcastRobotExperience,
  reviewExperienceBroadcast,
  queryPublishedDomainExperiences,
  inheritDomainExperiencesForRobot,
  packageEncyclopediaBundleForAcademy,
  getEncyclopediaAndExperienceSummary,
} from './knowledge/encyclopedia-and-experience-hub.mjs';
import {
  registerDynamicAcademyDomain,
  reviewAndApplyCurriculumProposal,
  sendFactoryRobotToAcademy,
  completeRetrainingAndPromoteRobotGeneration,
  getAcademySelfEvolutionSummary,
} from './academy/academy-self-evolution-engine.mjs';
import {
  inspectEncryptionCenterStatus,
  verifyEncryptedRecords,
  encryptPlaintextRecords,
  rotateEncryptionKeys,
  rotateSovereignAuthorityKey,
  issueRobotCryptographicIdentity,
  revokeRobotCryptographicIdentity,
  getRobotCryptographicIdentity,
  signSovereignAttestation,
  verifySovereignAttestation,
} from './security/encryption-center-service.mjs';
import {
  submitWorldFulfillmentOrder,
  approveSalesFulfillmentOrder,
  executeFactoryAndAcademyFulfillment,
  sealAndDispatchFulfillmentToWorld,
  listWorldDeliveries,
  acknowledgeWorldDelivery,
  listFulfillmentOrders,
  getFulfillmentPipelineSummary,
} from './sales/world-fulfillment-pipeline.mjs';
import {
  buildAgentToolCatalog,
  executeAgentToolSession,
  listAgentToolSessions,
} from './orchestration/agent-tool-runtime.mjs';
import {
  dispatchSovereignSwarm,
  ensureSwarmCommanderSchema,
  getSwarmCommanderOverview,
  getSwarmMissionDetail,
  listSwarmMissions,
  runInternalAdminSweep,
} from './orchestration/swarm-commander.mjs';
import {
  ensureOperationsMonitorSchema,
  getOperationsMonitorSnapshot,
  markStaleWorkersOffline,
  openOperationalAlert,
  openOperationalIncident,
  recordBackup,
  recordEvaluationFeedback,
  recordRestoreDrill,
  recordWorkerHeartbeat,
  updateOperationalAlert,
  updateOperationalIncident,
} from './monitoring/operations-monitor.mjs';
import {GeneticRuntimeError} from './factory/genetic-runtime.mjs';
import {createWorldImmunity} from './security/world-immunity.mjs';
import {
  getSovereignSwarmsCatalog,
  getSovereignSwarmsOverview,
  provisionSovereignSwarms,
  createCustomSwarm,
  assignCustomSpecialistToSwarm,
  executeSovereignSwarmMission,
} from './swarms/sovereign-swarms-corps.mjs';
import {
  getCommandHierarchyCatalog,
  getCommandHierarchyOverview,
  listAdminExecutiveInbox,
  provisionCommandHierarchy,
  expandChiefDirectorCouncil,
  runHierarchicalMissionToAdmin,
  decideAdminRecommendation,
} from './swarms/robot-command-hierarchy.mjs';
import { createSentinel24x7Controller } from './workers/sentinel-24x7-scheduler.mjs';
import {
  assignRobotToTargetEntity,
  dispatchIntuitiveRobotMission,
  listIntuitiveRobotMissions,
  exportPortableRobotCapsule,
  exportPortableRobotScreenCapsule,
  setRobotScreenMode,
  listRobotScreenModes,
} from './workers/portable-intuitive-robot-runner.mjs';
import {createControlAuthority} from './security/control-authority.mjs';
import {openImmunityStore} from './security/immunity-store.mjs';
import {createWorldGatewayAdmission} from './security/gateway-admission.mjs';
import {createOwnerPasswordVault} from './security/owner-password-vault.mjs';
import {EnvelopeError} from './security/crypto-envelope.mjs';
import {assertApiPreparationLock, prelaunchReadiness, PrelaunchLockedError} from './readiness/prelaunch.mjs';
import {evaluateOperationalReadiness} from './readiness/operational-readiness.mjs';
import {bootstrapIntelligenceCenter, autoProvisionEnabled} from './bootstrap/auto-provision.mjs';
import {feedMissionIntoKnowledgeCenter, getKnowledgeCenterFeedSummary} from './knowledge/mission-knowledge-feed.mjs';
import {manufactureRobotBatch} from './factory/batch-manufacturing.mjs';
import {createMapProposalFromMission, listMapProposals, reviewMapProposal} from './spatial/map-data-proposals.mjs';
import {getScheduledSwarmCycleHistory, runScheduledSwarmCycle} from './swarms/scheduled-swarm-cycle.mjs';
import {attachDurableState} from './persistence/durable-state.mjs';

const MAX_BODY = 120_000;
const BASE = new URL('../public/index.html', import.meta.url);
const EXCHANGE_SIM_HTML_PATH = new URL('../public/exchange-sim.html', import.meta.url);
const randomToken = () => randomBytes(32).toString('hex');

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
function envSecret(x, label) {
  if (!x || typeof x !== 'string' || x.length < 32 || /replace-with|example/i.test(x)) {
    throw new Error(`${label} must be a real random secret of 32+ characters`);
  }
  return x;
}
function businessAdminLink(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const loopback = url.hostname === '127.0.0.1' || url.hostname === '[::1]' || url.hostname === 'localhost';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
      throw new Error('Business admin URL must use HTTPS');
    }
    if (url.username || url.password || url.search || url.hash || !['/admin', '/admin/'].includes(url.pathname)) {
      throw new Error('Business admin URL must be the fixed /admin path');
    }
    return url.origin + '/admin';
  } catch {
    throw new Error('JENAN_BUSINESS_ADMIN_URL must be a valid private configured admin destination');
  }
}
function tokensFromConfig(value) {
  let parsed;
  try { parsed = JSON.parse(value); } catch { throw new Error('JENAN_WORLD_TOKENS_JSON must be valid JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Object.keys(parsed).length) throw new Error('At least one world credential required');
  const values = Object.entries(parsed);
  for (const [world, token] of values) {
    if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new Error(`Invalid world id: ${world}`);
    envSecret(token, `World ${world} secret`);
  }
  if (new Set(values.map(([, token]) => token)).size !== values.length) throw new Error('World credentials must be unique');
  return values;
}
function send(res, status, data, extra = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY',
    ...extra,
  });
  res.end(payload);
}
function fail(res, error) {
  if (error instanceof EnvelopeError) {
    return send(res, 503, { error: 'Encryption policy unavailable' });
  }
  const status = (error instanceof DomainError || error instanceof PrelaunchLockedError || error instanceof GeneticRuntimeError)
    ? error.status
    : 500;
  if (status === 500) console.error('Private server error:', error);
  send(res, status, { error: status === 500 ? 'Internal error' : error.message });
}
function requestBody(req, maxBytes = MAX_BODY) {
  if ((req.headers['content-type'] || '').split(';')[0] !== 'application/json') throw new DomainError('JSON content-type required', 415);
  return new Promise((resolve, reject) => {
    let size = 0;
    const buffers = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) { reject(new DomainError('Payload too large', 413)); req.destroy(); return; }
      buffers.push(chunk);
    });
    req.on('end', () => {
      try {
        const obj = JSON.parse(Buffer.concat(buffers).toString('utf8'));
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('Invalid JSON object');
        resolve(obj);
      } catch { reject(new DomainError('Invalid JSON payload')); }
    });
    req.on('error', reject);
  });
}
function cookieValue(req, name) {
  const pair = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  return pair?.slice(name.length + 1) || null;
}
function authenticated(req, db) {
  const token = cookieValue(req, 'jenan_owner');
  if (!token) return false;
  const session = validateSession(db, token);
  return Boolean(session);
}
function originAllowed(req) {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!origin || !host || /[/\\\s]/.test(host)) return false;
  try { return new URL(origin).host === host && ['http:', 'https:'].includes(new URL(origin).protocol); }
  catch { return false; }
}
function ownerRoute(req, res, db) {
  if (!authenticated(req, db)) { send(res, 401, { error: 'Owner login required' }); return false; }
  if (req.method !== 'GET' && !originAllowed(req)) { send(res, 403, { error: 'Same-origin request required' }); return false; }
  return true;
}
export function createServer(options = {}) {
  const ownerSecret = envSecret(options.ownerSecret ?? process.env.JENAN_OWNER_SECRET, 'Owner secret');
  const reviewerSecret = envSecret(options.reviewerSecret ?? process.env.JENAN_REVIEWER_SECRET, 'Independent reviewer secret');
  if (safeEqual(ownerSecret, reviewerSecret)) throw Error('Reviewer and owner credentials must differ');
  const worlds = tokensFromConfig(options.worldTokensJSON ?? process.env.JENAN_WORLD_TOKENS_JSON ?? '{}');
  const portalKeyInput = options.portalSecret ?? process.env.JENAN_PORTAL_BRIDGE_SECRET;
  const portalKey = portalKeyInput ? envSecret(portalKeyInput, 'Portal bridge secret') : null;
  if (portalKey && [ownerSecret, reviewerSecret, ...worlds.map(([, key]) => key)].some((key) => safeEqual(key, portalKey))) {
    throw new Error('Portal credential must be distinct from all other credentials');
  }
  const businessAdminUrl = businessAdminLink(options.businessAdminUrl ?? process.env.JENAN_BUSINESS_ADMIN_URL);
  const factoryPath = options.dbPath ?? process.env.JENAN_DB_PATH ?? './data/jenan-intelligence.sqlite';
  const db = options.db ?? openStore(factoryPath);
  // Production must not silently bypass the persisted world immunity gateway.
  // Local legacy tests remain isolated until they explicitly enable it.
  const enforceImmunity = options.enforceImmunity === true ||
    process.env.JENAN_WORLD_IMMUNITY_ENFORCE === '1' || process.env.NODE_ENV === 'production';
  // Owner browser login and legacy SSO ticket issuance were prototype-only.
  // In production, the authenticated Business BFF may read the owner overview
  // but cannot mint a separate owner browser session with the portal bearer.
  const disableLegacyOwnerAuth = options.disableLegacyOwnerAuth === true || process.env.NODE_ENV === 'production';
  const enforcePrelaunchLock = options.prelaunchLock === true || process.env.JENAN_PRELAUNCH_LOCK === '1';
  const pilotTrioLivePermitted = options.allowPilotTrioLive === true || process.env.JENAN_PILOT_TRIO_ENABLED === '1';
  const expectedOwnerUserId = (options.ownerUserId ?? process.env.JENAN_INTELLIGENCE_OWNER_USER_ID ?? '').trim() || null;
  const ownerPasswordEnv = options.env ?? process.env;
  const modelFetchImpl = options.modelFetchImpl ?? globalThis.fetch;
  const outboundFetchImpl = options.outboundFetchImpl ?? globalThis.fetch;
  const sentinel24x7 = createSentinel24x7Controller(db, { env: ownerPasswordEnv, fetchImpl: modelFetchImpl });
  if (ownerPasswordEnv.JENAN_SENTINEL_24X7_ENABLED === '1') {
    sentinel24x7.start();
  }
  const modelEnv = options.modelEnv ?? process.env;
  const creativeStorageRoot = options.creativeStorageRoot;
  const engineStorageRoot = options.engineStorageRoot;
  const engineDailyQuotaOverride = options.engineDailyQuotaOverride;
  const resolvePortalActor = (body) => {
    const actor = body?.actor;
    if (!actor || typeof actor !== 'object' || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
      throw new DomainError('SUPER_ADMIN owner actor is required', 403);
    }
    const actorId = actor.id.trim();
    if (process.env.NODE_ENV === 'production' && !expectedOwnerUserId) {
      throw new DomainError('Owner identity is not configured on production server', 503);
    }
    if (expectedOwnerUserId && !safeEqual(actorId, expectedOwnerUserId)) {
      throw new DomainError('Owner actor identity mismatch', 403);
    }
    return { id: actorId, role: 'SUPER_ADMIN' };
  };
  let worldGateway = null;
  let immunity = null;
  let immunityAuthority = null;
  let ownerControlProof = null;
  let securityDb = db;
  if (enforceImmunity) {
    const production = process.env.NODE_ENV === 'production';
    const separatePath = options.immunityDbPath ?? process.env.JENAN_IMMUNITY_DB_PATH;
    if (production && (!separatePath || !isAbsolute(separatePath) || separatePath === ':memory:' ||
        resolve(separatePath) === resolve(factoryPath)))
      throw new Error('Production requires a separate, non-overlapping immunity database path');
    if (options.immunityDb) securityDb = options.immunityDb;
    else if (separatePath) securityDb = openImmunityStore(separatePath, {production});
    else if (production) throw new Error('Dedicated JENAN_IMMUNITY_DB_PATH required in production');
    // Fail closed if production would put all revocation state in the factory DB.
    if (production && securityDb === db)
      throw new Error('Production immunity datastore must be independent from factory database');
    initializePrivateFactoryStore(db,{securityDb});
    const ownerUserId = options.ownerUserId ?? process.env.JENAN_INTELLIGENCE_OWNER_USER_ID;
    const authorityConfig=options.securityAuthorityConfig??(production?{
      ownerUserId,
      monitorId:process.env.JENAN_IMMUNITY_MONITOR_ID,
      reviewerId:process.env.JENAN_IMMUNITY_REVIEWER_ID,
      ownerSecret:process.env.JENAN_IMMUNITY_OWNER_CONTROL_SECRET,
      monitorSecret:process.env.JENAN_IMMUNITY_MONITOR_CONTROL_SECRET,
      reviewerSecret:process.env.JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET,
    }:null);
    immunityAuthority = authorityConfig ? createControlAuthority(authorityConfig) : null;
    ownerControlProof = authorityConfig?.ownerSecret ?? null;
    immunity = createWorldImmunity(securityDb, {
      ownerUserId, authority: immunityAuthority, requireVerifiedActors: production,
    });
    let configuredPermissions;
    try {
      configuredPermissions = options.worldPermissions ??
        JSON.parse(process.env.JENAN_WORLD_PERMISSIONS_JSON ?? '');
    } catch {
      throw new Error('Trusted per-world permissions configuration is required');
    }
    worldGateway = createWorldGatewayAdmission(immunity, {
      worldPermissions: configuredPermissions,
      maxBodyBytes: MAX_BODY,
    });
    // Bootstrap only genuinely new identities. Restarting never clears
    // an isolated, revoked or verifying world.
    for (const [world,token] of worlds) {
      if (!securityDb.prepare('SELECT world FROM immunity_worlds WHERE world=?').get(world)) {
        immunity.enrollWorld(world,token,{
          id:ownerUserId,role:'SUPER_ADMIN',
          ...(authorityConfig?{proof:authorityConfig.ownerSecret}:{}),
        });
      }
    }
  } else {
    // Initialize factory schemas without launching any workers, models, or production actions.
    initializePrivateFactoryStore(db, { securityDb });
  }
  const ownerPasswordVault = createOwnerPasswordVault(securityDb, {
    auditDb: db,
    configuredOwnerId: options.ownerUserId ?? process.env.JENAN_INTELLIGENCE_OWNER_USER_ID,
    bootstrapEnvHash:
      options.ownerPasswordHash ??
      ownerPasswordEnv.JENAN_INTELLIGENCE_OWNER_PASSWORD_HASH ??
      ownerPasswordEnv.JENAN_OWNER_PASSWORD_HASH,
    encryptionEnv: options.encryptionEnv ?? ownerPasswordEnv,
    maxFailedAttempts: options.ownerPasswordMaxFailedAttempts,
    lockoutMs: options.ownerPasswordLockoutMs,
    clock: options.ownerPasswordClock,
  });
  const html = readFileSync(BASE);
  const exchangeSimHtml = readFileSync(EXCHANGE_SIM_HTML_PATH);
  const readExchangeSimSnapshotSafe = (searchParams) => {
    const marketCount = db.prepare('SELECT COUNT(*) AS n FROM exsim_markets').get().n;
    if (marketCount === 0) {
      return { initialized: false, catalog: getExchangeSimCatalog() };
    }
    const accountId = searchParams.get('accountId') || 'owner-practice';
    const symbol = searchParams.get('symbol') || 'BTCUSDT';
    const timeframe = searchParams.get('timeframe') || '5m';
    return getExchangeSimSnapshot(db, { accountId, symbol, timeframe });
  };
  // While the explicit preparation lock is on, the frozen label stands. Otherwise readiness is measured from evidence
  // (see readiness/operational-readiness.mjs); it is cached briefly so health probes stay cheap.
  let readinessCache = null;
  const currentReadiness = () => {
    if (enforcePrelaunchLock) return prelaunchReadiness();
    if (readinessCache && Date.now() - readinessCache.at < 20_000) return readinessCache.value;
    const value = evaluateOperationalReadiness(db, {
      env: ownerPasswordEnv,
      securityDb,
      immunityEnforced: Boolean(worldGateway),
      portalBridgeConfigured: Boolean(portalKey),
    });
    readinessCache = { at: Date.now(), value };
    return value;
  };
  const coreEngineTelemetry = createPoolTelemetry('unified-bridge', 16);
  const buildOwnerEnginesOverviewPayload = (poolProfile = null) => {
    const rawCatalog = getCentralEngineCatalog(db, { world: 'owner' });
    const catalog = poolProfile ? filterCatalogForPool(rawCatalog, poolProfile) : rawCatalog;
    const aiKeysPresent = ['gemini', 'openai', 'anthropic'].some((p) => isProviderConfigured(p, modelEnv));
    return {
      ...catalog,
      service: 'JENAN CORE ENGINES BRIDGE',
      pool: poolProfile ? poolProfile.pool : 'all',
      poolNameAr: poolProfile ? poolProfile.nameAr : ENGINE_POOL_PROFILES.all.nameAr,
      mountedEngines: poolProfile ? [...poolProfile.engines] : [...ENGINE_POOL_PROFILES.all.engines],
      isolatedFromIntelligenceVault: false,
      aiKeysPresent,
      artifactTtlMinutes: 15,
      observedAt: new Date().toISOString(),
      telemetry: coreEngineTelemetry.snapshot(),
      catalog,
      metrics: getEngineGatewayMetrics(db),
      recentJobs: listEngineJobs(db, { world: 'owner', limit: 25 }),
    };
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let path = url.pathname;
      let activePoolProfile = null;
      const poolPrefixMatch = path.match(/^\/pools\/([a-z0-9-]+)(\/.*)?$/);
      if (poolPrefixMatch) {
        const candidateProfile = ENGINE_POOL_PROFILES[poolPrefixMatch[1]];
        if (!candidateProfile || candidateProfile.pool === 'all') {
          return send(res, 404, { error: 'Unknown engine pool' });
        }
        activePoolProfile = candidateProfile;
        path = poolPrefixMatch[2] || '/';
      }
      if (req.method === 'GET' && path === '/healthz') {
        if (activePoolProfile) {
          return send(res, 200, {
            status: 'ok',
            service: 'jenan-core-engines-worker',
            version: '1.2.0-unified-pool',
            pool: activePoolProfile.pool,
            poolNameAr: activePoolProfile.nameAr,
            mountedEngines: [...activePoolProfile.engines],
            isolatedFromIntelligenceVault: false,
            observedAt: new Date().toISOString(),
          });
        }
        const readiness = currentReadiness();
        return send(res, 200, {
          status: 'ok',
          service: 'jenan-sovereign-intelligence-core',
          sovereignRelease: '3.0.0-complete-intelligence-world',
          phase: readiness.phase,
          prelaunchLock: enforcePrelaunchLock,
          immunityEnforced: Boolean(worldGateway),
          observedAt: new Date().toISOString(),
        });
      }
      if (req.method === 'GET' && path === '/') {
        if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8', 'content-length': html.length,
          'cache-control': 'no-store', 'x-frame-options': 'DENY',
          'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        }); res.end(html); return;
      }
      if (req.method === 'GET' && (path === '/exchange-sim' || path === '/exchange-sim/')) {
        if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8', 'content-length': exchangeSimHtml.length,
          'cache-control': 'no-store', 'x-frame-options': 'DENY',
          'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
          'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        }); res.end(exchangeSimHtml); return;
      }
      if (req.method === 'POST' && path === '/api/login') {
        if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
        if (!originAllowed(req)) return send(res, 403, { error: 'Same-origin request required' });
        const body = await requestBody(req);
        const candidate = typeof body.secret === 'string' ? body.secret : '';
        const localActor = { id: expectedOwnerUserId || 'owner', role: 'SUPER_ADMIN' };
        let authenticatedOwner = false;
        const vaultStatus = ownerPasswordVault.getStatus(localActor.id);
        if (vaultStatus.configured) {
          if (safeEqual(candidate, ownerSecret)) {
            authenticatedOwner = true;
          } else {
            const outcome = ownerPasswordVault.verify({ actor: localActor, password: candidate });
            if (outcome.status === 429) {
              return send(res, 429, { error: 'Too many failed attempts. Portal temporarily locked.' });
            }
            authenticatedOwner = outcome.status === 200 && outcome.body?.verified === true;
          }
        } else {
          authenticatedOwner = safeEqual(candidate, ownerSecret);
        }
        if (!authenticatedOwner) return send(res, 401, { error: 'Invalid credentials' });
        const session = createSession(db, { userId: localActor.id, role: 'SUPER_ADMIN', email: 'owner@jenanpro.sa' });
        const secure = (options.secureCookie ?? process.env.JENAN_REQUIRE_HTTPS === '1') ? '; Secure' : '';
        return send(res, 200, { ok: true }, { 'set-cookie': `jenan_owner=${session.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secure}` });
      }
      if (req.method === 'POST' && path === '/api/logout') {
        if (!ownerRoute(req, res, db)) return;
        const token = cookieValue(req, 'jenan_owner');
        if (token) revokeSession(db, token);
        return send(res, 200, { ok: true }, { 'set-cookie': 'jenan_owner=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
      }
      // Secure SSO Exchange (POST ONLY - tickets NEVER appear in URLs or browser history)
      if (path === '/api/owner/sso') {
        if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
        if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed. Use POST to exchange SSO tickets.' });
        const body = await requestBody(req);
        const ticket = body?.ticket;
        if (!ticket || typeof ticket !== 'string') return send(res, 400, { error: 'Missing or invalid ticket' });
        const record = consumeSsoTicket(db, ticket);
        if (!record) return send(res, 401, { error: 'Invalid or expired SSO ticket' });
        if (record.role !== 'SUPER_ADMIN') return send(res, 403, { error: 'Only SUPER_ADMIN is authorized for owner portal' });
        const session = createSession(db, { userId: record.user_id, role: record.role, email: record.email });
        recordAudit(db, 'owner.sso_redeemed', record.user_id, 'session', { role: record.role, email: record.email });
        const secure = (options.secureCookie ?? process.env.JENAN_REQUIRE_HTTPS === '1') ? '; Secure' : '';
        return send(res, 200, { ok: true, redirect: '/' }, {
          'set-cookie': `jenan_owner=${session.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600${secure}`,
        });
      }
      if (path === '/api/bridge/owner/sso-ticket') {
        if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
        if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        const body = await requestBody(req);
        const role = typeof body.role === 'string' ? body.role.trim().toUpperCase() : '';
        if (role !== 'SUPER_ADMIN') {
          return send(res, 403, { error: 'Only SUPER_ADMIN is authorized for owner portal SSO' });
        }
        const userId = typeof body.userId === 'string' && body.userId.trim() ? body.userId.trim() : 'owner';
        const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim() : 'owner@jenanpro.sa';
        const ticketRes = issueSsoTicket(db, { userId, role, email, ttlMs: 60_000 });
        return send(res, 201, {
          ok: true,
          ticket: ticketRes.ticket,
          exchangePath: '/api/owner/sso',
          expiresInSeconds: ticketRes.expiresInSeconds,
        });
      }
      // Dedicated read-only owner portal. This endpoint is never authenticated by a browser
      // cookie or by a world credential. The caller must be the server-side JENAN PRO BFF.
      if (path === '/api/bridge/owner/overview' || path === '/api/v1/owner/overview') {
        if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        const recentOrders = listOrders(db).slice(0, 20).map(({ id, world, kind, title, state, createdAt }) =>
          ({ id, world, kind, title, state, createdAt }));
        const recentExperiments = listExperiments(db).slice(0, 12).map(({ id, state, goal, created_at: createdAt }) =>
          ({ id, state, goal, createdAt }));
        const immuneSummary = worldGateway ? {
          enforcement:'ON',
          active: securityDb.prepare("SELECT COUNT(*) AS n FROM immunity_worlds WHERE mode='ACTIVE'").get().n,
          circuitOpen: securityDb.prepare("SELECT COUNT(*) AS n FROM immunity_worlds WHERE mode IN ('CIRCUIT_OPEN','PROBING')").get().n,
          quarantined: securityDb.prepare("SELECT COUNT(*) AS n FROM immunity_worlds WHERE mode='QUARANTINED'").get().n,
          verifying: securityDb.prepare("SELECT COUNT(*) AS n FROM immunity_worlds WHERE mode='VERIFYING'").get().n,
        } : { enforcement:'OFF' };
        const pilotTrio = getPilotTrioOverview(db, { env: modelEnv });
        const creativeStudio = getCreativeStudioCatalog(db, { env: modelEnv });
        const academyClassifications = listAcademyClassifications(db);
        const centralEngines = getCentralEngineCatalog(db, { world: 'owner' });
        const academyTaxonomy = getAcademyTaxonomySummary();
        const salesSummary = getSalesDepartmentSummary(db);
        const orchestrationSummary = getOrchestrationCommandSummary(db);
        const executiveSummary = getMultiWorldEngineRegistry(db, { securityDb });
        const robotProduction = summarizeFactoryRobots(db);
        const specialistProfiles = validateSpecialistCatalogIntegrity();
        const robotEvolution = getRobotEvolutionSummary(db);
        const constitutions = getConstitutionCenterSummary(db);
        const customGenomes = getCustomGenomeSummary(db);
        const encyclopediaAndExperience = getEncyclopediaAndExperienceSummary(db);
        const academySelfEvolution = getAcademySelfEvolutionSummary(db);
        const encryptionCenter = inspectEncryptionCenterStatus(db, { env: ownerPasswordEnv, securityDb });
        const worldFulfillment = getFulfillmentPipelineSummary(db);
        const darkGenomeForge = getDarkGenomeForgeSummary(db);
        const cryptoSniperCorps = getCryptoCorpsOverview(db, { env: ownerPasswordEnv });
        const sovereignSwarmsCorps = getSovereignSwarmsOverview(db, { env: ownerPasswordEnv });
        const commandHierarchy = getCommandHierarchyOverview(db, { env: ownerPasswordEnv });
        return send(res, 200, {
          name: 'JENAN INTELLIGENCE WORLD', version: '0.6.0-central-engines',
          architectureVersion: '2.1.0-secret-world-production-and-evolution',
          sovereignRelease: '3.0.0-complete-intelligence-world',
          source: 'private-local-engine', observedAt: new Date().toISOString(),
          overview: getOverview(db), recentOrders, recentExperiments,
          immunity: immuneSummary,
          factory: privateFactorySnapshot(db, { securityDb }),
          readiness: currentReadiness(),
          sentinel: {
            status: sentinel24x7.status(),
            recentPatrols: sentinel24x7.overview(10).recentPatrols,
          },
          pilotTrio,
          creativeStudio,
          academyClassifications,
          academyTaxonomy,
          specialistProfiles,
          robotProduction,
          robotEvolution,
          constitutions,
          customGenomes,
          encyclopediaAndExperience,
          academySelfEvolution,
          encryptionCenter,
          worldFulfillment,
          darkGenomeForge,
          cryptoSniperCorps,
          sovereignSwarmsCorps,
          commandHierarchy,
          centralEngines,
          sales: salesSummary,
          orchestration: orchestrationSummary,
          executiveCommand: executiveSummary,
          components: [
            { key: 'bridge', label: 'جسر الطلبات والعوالم', status: 'PROTOTYPE' },
            { key: 'sales', label: 'المبيعات والنمو التجاري والأسعار (zero-PII)', status: 'READY' },
            { key: 'world_fulfillment_pipeline', label: 'خط أنابيب طلبيات العوالم الموحّد (مبيعات → مصنع → أكاديمية → تشفير → تسليم موقّع)', status: 'READY' },
            { key: 'knowledge', label: 'مركز المعلومات الموحد', status: 'LOCAL_ENGINE' },
            { key: 'versioned_knowledge_center', label: 'إدارة المعرفة المُرقَّمة والمنح والاستيراد الآمن', status: 'OPERATIONAL' },
            { key: 'encyclopedia_and_experience_hub', label: 'الموسوعات العلمية الشاملة + مخزن بث وتوريث خبرات الروبوتات', status: 'READY' },
            { key: 'academy', label: 'الأكاديمية والتدريب والتأهيل', status: 'LOCAL_ENGINE' },
            { key: 'academy_self_evolution', label: 'التطوير الذاتي للأكاديمية + الإرسال التلقائي من المصنع وإعادة التأهيل', status: 'READY' },
            { key: 'specialist_profiles_catalog', label: 'كتالوج التخصصات 17 وهويات الروبوتات الدفاعية (17+20+8)', status: specialistProfiles.valid ? 'READY' : 'DEGRADED' },
            { key: 'advertising_academy', label: 'مصنّف الأكاديمية التخصصي: التسويق الإعلاني (مناهج + محركات + طباعة)', status: academyClassifications.advertisingMarketingReady ? 'READY' : 'NOT_PROVISIONED' },
            { key: 'factory', label: 'مصنع الروبوتات وإدارة القوى الرقمية', status: 'LOCAL_ENGINE' },
            { key: 'freeform_genome_composer', label: 'مُركّب الجينات والصفات الحر بلا قيود برمجية (682+ جين مخصص وتهجين أجيال)', status: 'READY' },
            { key: 'dark_genome_forge', label: 'مصنع الجينوم الظلامي الدفاعي المحكوم (26 جين + 17 سلالة نقية + 6 حزم هجينة + احتواء دستوري)', status: 'READY' },
            { key: 'crypto_sniper_corps', label: 'فيلق القنص والاستخبارات الرقمية والقيادة العليا (5 فرق + 14 استراتيجية + محاكاة ورقية)', status: cryptoSniperCorps.provisioned ? 'OPERATIONAL_PAPER_ONLY' : 'READY_TO_PROVISION' },
            { key: 'sovereign_swarms_corps', label: 'منظومة الأسراب السيادية الداخلية والخارجية بصفر تكلفة (13 سرباً + 56 روبوتاً متخصصاً للعوالم والأقسام والجلب والتواصل والارتقاء)', status: sovereignSwarmsCorps.provisioned ? 'PROVISIONED_ZERO_COST' : 'READY_TO_PROVISION' },
            { key: 'robot_command_hierarchy', label: 'مجلس المدراء الرئيسيين الكبار والإشراف الهرمي (8 مدراء نخبة ← 13 مشرفاً ← 56 روبوتاً ← صندوق قرار الأدمن)', status: commandHierarchy.provisioned ? 'PROVISIONED_ZERO_COST' : 'READY_TO_PROVISION' },
            { key: 'robot_constitutions', label: 'محرك دستور وسياسات الروبوتات الديناميكية عند الإنتاج (مقيّد / قسم / سقف / بلا حدود / مخصص)', status: 'READY' },
            { key: 'robot_production_engine', label: 'محرك إنتاج الروبوتات والتغطية 9×4 والتوريد (شراء/إيجار)', status: 'READY' },
            { key: 'robot_evolution_rd', label: 'محرك التطوير المستمر والخبرة والترقية الجيلية (R&D)', status: 'OPERATIONAL' },
            { key: 'genetics', label: 'المختبر الجيني وتطوير الروبوتات', status: 'LOCAL_PILOT' },
            { key: 'orchestration', label: 'مركز إسناد المهام وإدارة العمليات', status: 'OPERATIONAL' },
            { key: 'documents', label: 'إدارة المعرفة والوثائق والسجلات', status: 'LOCAL_ENGINE' },
            { key: 'encryption_identity_center', label: 'مركز التشفير وتدوير المفاتيح والهوية التشفيرية Ed25519 للروبوتات والدساتير', status: 'READY' },
            { key: 'immunity', label: 'منظومة المناعة والتشفير والصلاحيات', status: worldGateway ? 'ENFORCED' : 'LOCAL_ENGINE' },
            { key: 'monitoring', label: 'التقييم والمراقبة والتحسين المستمر', status: 'LOCAL_ENGINE' },
            { key: 'creative_studio', label: 'استوديو التصميم والصور والخطوط والطباعة (Creative & Print Studio)', status: 'READY' },
            { key: 'software_engines', label: 'محركات عالم البرمجيات (PDF + Excel/decimal.js + Word + Files/QR + Clean Hygiene)', status: 'READY' },
            { key: 'design_brand_docs_engines', label: 'محركات الشعارات والبروشورات والخطابات الرسمية والسيرة الذاتية ATS', status: 'READY' },
            { key: 'marketing_social_web_engines', label: 'محركات التسويق والتواصل الاجتماعي والإعلانات وصفحات الهبوط', status: 'READY' },
            { key: 'business_analysis_engines', label: 'محركات تحليلات وتشخيص عالم الأعمال (13 محركاً حتمياً بـ decimal.js)', status: 'READY' },
            { key: 'spatial_maps_engines', label: 'محركات الخرائط والذكاء المكاني (4 محركات حتمية)', status: 'READY' },
            { key: 'executive_high_command', label: 'الإدارة العليا وسجل العوالم وKill-Switch', status: executiveSummary.globalKillSwitchEngaged ? 'KILL_SWITCH_ENGAGED' : 'OPERATIONAL' },
            { key: 'pilot_trio', label: 'الروبوتات الحقيقية (التسويق ELITE + التجاري + التقني الأمني + التشغيلي)', status: pilotTrio.status },
            { key: 'fleet', label: 'تصنيع وتشغيل روبوتات حقيقية', status: pilotTrio.activeReadyCount === 0 ? 'NOT_BUILT' : pilotTrio.controls.launchAuthorized ? 'PILOT_ACTIVE' : 'PRODUCED_AWAITING_OWNER_LAUNCH' },
          ],
        });
      }
      // Dedicated server-to-server owner password vault bridge routes.
      // Authenticated strictly via the portal bearer credential, never browser cookies or world keys.
      if (path === '/api/bridge/owner/password/status') {
        if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        return send(res, 200, ownerPasswordVault.getStatus());
      }
      if (path === '/api/bridge/owner/password/verify') {
        if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        const body = await requestBody(req);
        const outcome = ownerPasswordVault.verify({ actor: body.actor, password: body.password });
        return send(res, outcome.status, outcome.body);
      }
      if (path === '/api/bridge/owner/password/set') {
        if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        const body = await requestBody(req);
        const outcome = ownerPasswordVault.setPassword({
          actor: body.actor,
          currentPassword: body.currentPassword,
          password: body.password,
          requireCurrentPassword: body.requireCurrentPassword !== false,
        });
        return send(res, outcome.status, outcome.body);
      }
      if (path === '/api/bridge/owner/factory/bootstrap' || path === '/api/v1/factory/bootstrap') {
        if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        const b = await requestBody(req);
        const actor = resolvePortalActor(b);
        const pilotRes = provisionPilotTrio(db, { validityDays: 365 }, { owner: actor });
        const hierarchyRes = provisionCommandHierarchy(db, {}, actor, { env: ownerPasswordEnv });
        const existingCov = getPlatformRobotCoverage(db, { world: 'business' });
        const coverageRes = (existingCov.totalStagedRobots ?? 0) < (existingCov.requiredTotalSlots ?? 36)
          ? stagePlatformRobotCoverage(db, { world: 'business' }, actor)
          : { totalStagedRobots: existingCov.totalStagedRobots, newlyCreated: 0 };
        const pilotRows = db.prepare('SELECT slot_key, world FROM pilot_trio_robots').all();
        let identitiesIssued = 0;
        for (const pRow of pilotRows) {
          const rid = `pilot:${pRow.slot_key}`;
          if (!getRobotCryptographicIdentity(db, rid)) {
            issueRobotCryptographicIdentity(db, { robotId: rid, world: pRow.world || 'intelligence' }, actor, { env: ownerPasswordEnv });
            identitiesIssued += 1;
          }
        }
        readinessCache = null;
        return send(res, 200, {
          ok: true,
          costSar: '0.00',
          provisioned: {
            hierarchy: {
              newlyCreatedDirectors: hierarchyRes.newlyCreatedDirectors?.length ?? hierarchyRes.newlyCreatedDirectors ?? 0,
              newlyManufacturedSwarmRobots: hierarchyRes.newlyManufacturedSwarmRobots ?? 0,
            },
            advertisingAcademy: Boolean(pilotRes.advertisingAcademy),
            coverageStaged: coverageRes.totalStagedRobots ?? 36,
            pilotTrio: pilotRes,
            identitiesIssued,
          },
          readiness: currentReadiness(),
          factory: privateFactorySnapshot(db, { securityDb }),
        });
      }
      if (
        path.startsWith('/api/bridge/owner/engines') ||
        path.startsWith('/api/v1/owner/engines') ||
        (activePoolProfile && path.startsWith('/api/owner/engines'))
      ) {
        const engPath = path.startsWith('/api/v1/owner/engines')
          ? '/api/bridge/owner/engines' + path.slice('/api/v1/owner/engines'.length)
          : path.startsWith('/api/owner/engines')
            ? '/api/bridge/owner/engines' + path.slice('/api/owner/engines'.length)
            : path;
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        if (req.method === 'GET' && (engPath === '/api/bridge/owner/engines/catalog' || engPath === '/api/bridge/owner/engines/overview')) {
          return send(res, 200, buildOwnerEnginesOverviewPayload(activePoolProfile));
        }
        if (req.method === 'GET' && engPath === '/api/bridge/owner/engines/metrics') {
          if (url.searchParams.get('format') === 'json') {
            return send(res, 200, {
              pool: activePoolProfile ? activePoolProfile.pool : 'unified-bridge',
              telemetry: coreEngineTelemetry.snapshot(),
              storage: getEngineGatewayMetrics(db),
            });
          }
          const body = coreEngineTelemetry.toPrometheus();
          res.writeHead(200, {
            'content-type': 'text/plain; version=0.0.4; charset=utf-8',
            'content-length': Buffer.byteLength(body),
            'cache-control': 'no-store',
          });
          res.end(body);
          return;
        }
        if (req.method === 'GET' && engPath === '/api/bridge/owner/engines/jobs') {
          const eng = url.searchParams.get('engine') || null;
          const lim = Number(url.searchParams.get('limit') || 30);
          return send(res, 200, { jobs: listEngineJobs(db, { world: 'owner', engine: eng, limit: lim }) });
        }
        if (req.method === 'POST' && engPath === '/api/bridge/owner/engines/purge-expired') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          const maxAgeMinutes = Number.isFinite(Number(b?.maxAgeMinutes)) ? Math.max(0, Number(b.maxAgeMinutes)) : 15;
          const purged = purgeExpiredEngineArtifacts(db, {
            maxAgeMs: maxAgeMinutes * 60_000,
            ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
          });
          return send(res, 200, { ok: true, pool: activePoolProfile ? activePoolProfile.pool : 'all', ...purged });
        }
        if (req.method === 'POST' && engPath === '/api/bridge/owner/engines/execute') {
          const b = await requestBody(req, MAX_ENGINE_HTTP_BODY_BYTES);
          const actor = resolvePortalActor(b);
          if (activePoolProfile && !activePoolProfile.engineSet.has(b.engine)) {
            return send(res, 403, { error: `Engine '${b.engine}' is outside pool '${activePoolProfile.pool}'` });
          }
          if (!coreEngineTelemetry.tryAcquire()) {
            return send(res, 503, { error: 'Engine concurrency limit reached' }, { 'retry-after': '2' });
          }
          const t0 = Date.now();
          let ok = false;
          try {
            const result = await executeEngineJob(
              db,
              {
                world: 'owner',
                engine: b.engine,
                operation: b.operation,
                payload: b.payload ?? {},
                actor,
                idempotencyKey: b.idempotencyKey ?? null,
              },
              {
                ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
                ...(creativeStorageRoot ? { creativeStorageRoot } : {}),
                ...(engineDailyQuotaOverride !== undefined ? { dailyQuotaOverride: engineDailyQuotaOverride } : {}),
                fetchImpl: modelFetchImpl,
                env: modelEnv,
              },
            );
            ok = true;
            return send(res, result.replayed ? 200 : 201, result);
          } finally {
            coreEngineTelemetry.release(Date.now() - t0, ok, false);
          }
        }
        const ownerArtifactMatch = engPath.match(/^\/api\/bridge\/owner\/engines\/artifacts\/([^/]+)\/([^/]+)$/);
        if (req.method === 'GET' && ownerArtifactMatch) {
          const consume = url.searchParams.get('consume') === '1';
          const storageOpts = engineStorageRoot ? { storageRoot: engineStorageRoot } : {};
          const fileObj = readEngineArtifact(
            db,
            { world: 'owner', artifactId: ownerArtifactMatch[1], fileName: ownerArtifactMatch[2] },
            storageOpts,
          );
          if (consume) {
            try {
              deleteEngineArtifact(db, { world: 'owner', artifactId: ownerArtifactMatch[1] }, storageOpts);
            } catch { /* best-effort atomic consume */ }
          }
          res.writeHead(200, {
            'content-type': fileObj.mimeType,
            'content-length': fileObj.buffer.length,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
            'x-jenan-sha256': fileObj.sha256,
            ...(consume ? { 'x-jenan-consumed': 'true' } : {}),
            'content-disposition': `inline; filename="${fileObj.fileName}"`,
          });
          res.end(fileObj.buffer);
          return;
        }
        return send(res, 404, { error: 'Route unavailable' });
      }
      if (path.startsWith('/api/bridge/owner/academy')) {
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        if (req.method === 'GET' && path === '/api/bridge/owner/academy/classifications') {
          return send(res, 200, listAcademyClassifications(db));
        }
        const classMatch = path.match(/^\/api\/bridge\/owner\/academy\/classifications\/([a-z0-9_-]{2,80})$/);
        if (req.method === 'GET' && classMatch) {
          const detail = getAcademyClassificationDetail(db, classMatch[1]);
          if (!detail) return send(res, 404, { error: 'Academy classification not found' });
          return send(res, 200, detail);
        }
        if (req.method === 'POST') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          if (path === '/api/bridge/owner/academy/classifications/match') {
            return send(res, 200, matchAcademyClassification(db, b));
          }
          if (path === '/api/bridge/owner/academy/classifications/advertising_marketing/seed') {
            return send(res, 201, seedAdvertisingMarketingClassification(db, { owner: actor }));
          }
          if (path === '/api/bridge/owner/academy/classifications/advertising_marketing/enroll') {
            const enrolled = enrollRobotInClassification(
              db,
              { ...b, classificationKey: 'advertising_marketing' },
              actor,
            );
            return send(res, 201, {
              enrollment: enrolled,
              classifications: listAcademyClassifications(db),
            });
          }
        }
        return send(res, 404, { error: 'Route unavailable' });
      }
      if (path.startsWith('/api/bridge/owner/creative')) {
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        if (req.method === 'GET' && path === '/api/bridge/owner/creative/catalog') {
          return send(res, 200, getCreativeStudioCatalog(db, { env: modelEnv }));
        }
        if (req.method === 'POST' && path === '/api/bridge/owner/creative/generate') {
          const b = await requestBody(req, MAX_ENGINE_HTTP_BODY_BYTES);
          const actor = resolvePortalActor(b);
          if (b.backgroundMode === 'AI_IMAGE_LIVE' && enforcePrelaunchLock && !pilotTrioLivePermitted) {
            throw new PrelaunchLockedError();
          }
          const pack = await generateCreativeAssetPack(db, b, actor, {
            ...(creativeStorageRoot ? { storageRoot: creativeStorageRoot } : {}),
            fetchImpl: modelFetchImpl,
            env: modelEnv,
          });
          return send(res, 201, pack);
        }
        const assetMatch = path.match(/^\/api\/bridge\/owner\/creative\/assets\/([^/]+)\/([^/]+)$/);
        if (req.method === 'GET' && assetMatch) {
          const fileObj = readCreativeAssetFile(db, assetMatch[1], assetMatch[2], {
            ...(creativeStorageRoot ? { storageRoot: creativeStorageRoot } : {}),
          });
          res.writeHead(200, {
            'content-type': fileObj.contentType,
            'content-length': fileObj.buffer.length,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
            'content-disposition': `inline; filename="${fileObj.fileName}"`,
          });
          res.end(fileObj.buffer);
          return;
        }
        return send(res, 404, { error: 'Route unavailable' });
      }
      if (path.startsWith('/api/bridge/owner/pilot-trio')) {
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        if (req.method === 'GET' && path === '/api/bridge/owner/pilot-trio') {
          return send(res, 200, getPilotTrioOverview(db, { env: modelEnv }));
        }
        if (req.method === 'POST') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          if (path === '/api/bridge/owner/pilot-trio/provision') {
            const provisioned = provisionPilotTrio(
              db,
              { validityDays: b.validityDays, env: modelEnv },
              { owner: actor },
            );
            return send(res, 201, provisioned);
          }
          if (path === '/api/bridge/owner/pilot-trio/enter-center') {
            const controls = recordIntelligenceCenterEntry(db, actor, { source: b.source });
            return send(res, 200, { controls, overview: getPilotTrioOverview(db, { env: modelEnv }) });
          }
          if (path === '/api/bridge/owner/pilot-trio/launch') {
            const controls = authorizePilotLaunch(
              db,
              { explicitLaunchOrder: b.explicitLaunchOrder, commandPhrase: b.commandPhrase },
              actor,
            );
            return send(res, 200, { controls, overview: getPilotTrioOverview(db, { env: modelEnv }) });
          }
          if (path === '/api/bridge/owner/pilot-trio/revoke-launch') {
            const controls = revokePilotLaunch(db, b.reason, actor);
            return send(res, 200, { controls, overview: getPilotTrioOverview(db, { env: modelEnv }) });
          }
          if (path === '/api/bridge/owner/pilot-trio/controls') {
            const controls = updatePilotBudgetControls(db, b, actor);
            return send(res, 200, { controls, overview: getPilotTrioOverview(db, { env: modelEnv }) });
          }
          if (path === '/api/bridge/owner/pilot-trio/robot-state') {
            const robot = setPilotRobotStatus(db, b.slotKey, b.state, actor);
            return send(res, 200, { robot, overview: getPilotTrioOverview(db, { env: modelEnv }) });
          }
          if (path === '/api/bridge/owner/pilot-trio/execute') {
            if (b.mode === 'LIVE' && enforcePrelaunchLock && !pilotTrioLivePermitted) {
              throw new PrelaunchLockedError();
            }
            const runResult = await executePilotRobotMission(db, b, actor, {
              fetchImpl: modelFetchImpl,
              env: modelEnv,
            });
            return send(res, 200, { run: runResult, overview: getPilotTrioOverview(db, { env: modelEnv }) });
          }
        }
        return send(res, 404, { error: 'Route unavailable' });
      }
      if (
        path.startsWith('/api/v1/executive/') ||
        path.startsWith('/api/v1/sales/') ||
        path.startsWith('/api/v1/orchestration/') ||
        path.startsWith('/api/v1/academy/') ||
        path.startsWith('/api/v1/factory/') ||
        path.startsWith('/api/v1/evolution/') ||
        path.startsWith('/api/v1/knowledge/') ||
        path.startsWith('/api/v1/encyclopedia/') ||
        path.startsWith('/api/v1/experiences/') ||
        path.startsWith('/api/v1/encryption/') ||
        path.startsWith('/api/v1/fulfillment/') ||
        path.startsWith('/api/v1/trading/') ||
        path.startsWith('/api/v1/operations/') ||
        path.startsWith('/api/v1/swarms/') ||
        path.startsWith('/api/v1/hierarchy/') ||
        path.startsWith('/api/v1/sentinel/') ||
        path.startsWith('/api/bridge/owner/executive/') ||
        path.startsWith('/api/bridge/owner/sales/') ||
        path.startsWith('/api/bridge/owner/orchestration/') ||
        path.startsWith('/api/bridge/owner/factory/') ||
        path.startsWith('/api/bridge/owner/evolution/') ||
        path.startsWith('/api/bridge/owner/knowledge/') ||
        path.startsWith('/api/bridge/owner/encyclopedia/') ||
        path.startsWith('/api/bridge/owner/experiences/') ||
        path.startsWith('/api/bridge/owner/encryption/') ||
        path.startsWith('/api/bridge/owner/fulfillment/') ||
        path.startsWith('/api/bridge/owner/trading/') ||
        path.startsWith('/api/bridge/owner/operations/') ||
        path.startsWith('/api/bridge/owner/swarms/') ||
        path.startsWith('/api/bridge/owner/hierarchy/') ||
        path.startsWith('/api/bridge/owner/sentinel/')
      ) {
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        const sub = path.startsWith('/api/bridge/owner/')
          ? '/api/v1/' + path.slice('/api/bridge/owner/'.length)
          : path;
        if (req.method === 'GET' && sub === '/api/v1/sentinel/overview') {
          return send(res, 200, sentinel24x7.overview(25));
        }
        if (req.method === 'POST' && sub === '/api/v1/sentinel/run') {
          const b = await requestBody(req, MAX_BODY);
          const actor = resolvePortalActor(b);
          const patrol = await sentinel24x7.runNow(actor, {
            targets: Array.isArray(b?.targets) ? b.targets : undefined,
          });
          return send(res, 201, patrol);
        }
        if (req.method === 'POST' && sub === '/api/v1/sentinel/toggle') {
          const b = await requestBody(req, MAX_BODY);
          resolvePortalActor(b);
          const status = b?.enabled === true
            ? sentinel24x7.start({ intervalMinutes: b?.intervalMinutes })
            : sentinel24x7.stop();
          return send(res, 200, { sentinel: status });
        }

        // Executive High Command
        if (req.method === 'GET' && sub === '/api/v1/executive/overview') {
          return send(res, 200, buildExecutiveCommandReport(db, { securityDb }));
        }
        if (req.method === 'GET' && sub === '/api/v1/executive/registry') {
          return send(res, 200, getMultiWorldEngineRegistry(db, { securityDb }));
        }
        if (req.method === 'POST' && sub === '/api/v1/executive/kill-switch') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, setGlobalOrPoolKillSwitch(db, { scope: b.scope, engaged: b.engaged, reason: b.reason }, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/executive/world-quarantine') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(
            res,
            200,
            setWorldEngineHoldOrQuarantine(
              db,
              securityDb,
              { world: b.world, action: b.action, reason: b.reason },
              actor,
              {
                immunity,
                authority: immunityAuthority,
                ownerControlProof,
                requireVerifiedActors: process.env.NODE_ENV === 'production',
              },
            ),
          );
        }
        if (req.method === 'POST' && sub === '/api/v1/executive/directives') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, issueExecutiveDirective(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/executive/directives/execute') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, executeExecutiveDirective(db, b.directiveId, actor));
        }

        // Sales & Commercial Growth Department (zero PII)
        if (req.method === 'GET' && sub === '/api/v1/sales/overview') {
          return send(res, 200, getSalesDepartmentSummary(db));
        }
        if (req.method === 'GET' && sub === '/api/v1/sales/funnel') {
          const worldFilter = url.searchParams.get('world') || null;
          const campaignId = url.searchParams.get('campaignId') || null;
          return send(res, 200, getFunnelConversionReport(db, { world: worldFilter, campaignId }));
        }
        if (req.method === 'POST' && sub === '/api/v1/sales/packages') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createSalesPackage(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/sales/quote') {
          const b = await requestBody(req);
          return send(res, 200, calculatePackageQuote(db, b));
        }
        if (req.method === 'POST' && sub === '/api/v1/sales/campaigns') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createSalesCampaign(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/sales/funnel/events') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, recordFunnelEvent(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/sales/opportunities') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createSalesOpportunityAndRoute(db, b, actor));
        }

        // Task Assignment, Orchestration Center & Sovereign Agent Tool-Calling Runtime
        if (req.method === 'GET' && sub === '/api/v1/orchestration/tasks') {
          const worldFilter = url.searchParams.get('world') || null;
          const statusFilter = url.searchParams.get('status') || null;
          const deptFilter = url.searchParams.get('department') || null;
          return send(res, 200, {
            summary: getOrchestrationCommandSummary(db),
            tasks: listTaskAssignments(db, { world: worldFilter, status: statusFilter, department: deptFilter }),
          });
        }
        if (req.method === 'GET' && sub === '/api/v1/orchestration/audit/verify') {
          return send(res, 200, verifyTaskAssignmentAuditChain(db));
        }
        if (req.method === 'POST' && sub === '/api/v1/orchestration/tasks') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const resTask = createTaskAssignment(db, b, actor);
          return send(res, resTask.created ? 201 : 200, resTask);
        }
        if (req.method === 'POST' && sub === '/api/v1/orchestration/tasks/transition') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, transitionTaskAssignment(db, b.assignmentId, b.nextStatus, b, actor));
        }
        if (req.method === 'GET' && sub === '/api/v1/orchestration/agent-tools/catalog') {
          const worldFilter = url.searchParams.get('world') || 'business';
          const robotId = url.searchParams.get('robotId') || null;
          return send(res, 200, buildAgentToolCatalog(db, { world: worldFilter, robotId }));
        }
        if (req.method === 'GET' && sub === '/api/v1/orchestration/agent-tools/sessions') {
          const robotId = url.searchParams.get('robotId') || null;
          const worldFilter = url.searchParams.get('world') || null;
          const limit = Number(url.searchParams.get('limit') || 30);
          return send(res, 200, { sessions: listAgentToolSessions(db, { robotId, world: worldFilter, limit }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/orchestration/agent-tools/execute') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          if (b.mode === 'LIVE_AGENT_LOOP' && enforcePrelaunchLock && !pilotTrioLivePermitted) {
            throw new PrelaunchLockedError();
          }
          const runRes = await executeAgentToolSession(db, b, actor, {
            env: modelEnv,
            fetchImpl: modelFetchImpl,
            storageRoot: engineStorageRoot ?? null,
          });
          return send(res, 200, runRes);
        }
        if (req.method === 'GET' && sub === '/api/v1/orchestration/swarm/overview') {
          return send(res, 200, getSwarmCommanderOverview(db));
        }
        if (req.method === 'GET' && sub === '/api/v1/orchestration/swarm/missions') {
          const swarmId = url.searchParams.get('swarmId');
          if (swarmId) {
            return send(res, 200, getSwarmMissionDetail(db, swarmId));
          }
          const limit = Number(url.searchParams.get('limit') || 25);
          return send(res, 200, { missions: listSwarmMissions(db, { limit }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/orchestration/swarm/dispatch') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const swarmRes = await dispatchSovereignSwarm(db, b, actor, {
            env: modelEnv,
            fetchImpl: modelFetchImpl,
          });
          return send(res, 200, swarmRes);
        }
        if (req.method === 'POST' && sub === '/api/v1/orchestration/swarm/admin-sweep') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, runInternalAdminSweep(db, b, actor));
        }

        // Academy Full Taxonomy, 17 Specialist Profiles & Operations
        if (req.method === 'GET' && sub === '/api/v1/academy/taxonomy') {
          const query = url.searchParams.get('q') || '';
          const collegeKey = url.searchParams.get('college') || null;
          return send(res, 200, {
            summary: getAcademyTaxonomySummary(),
            domains: searchAcademyTaxonomy({ query, collegeKey }),
            darkRobotsAwareness: {
              archetypes: DARK_ROBOT_THREAT_ARCHETYPES,
              defensiveSafetyRules: DARK_ROBOT_DEFENSIVE_SAFETY_RULES,
              executable: false,
            },
          });
        }
        if (req.method === 'GET' && sub === '/api/v1/academy/specialist-profiles') {
          return send(res, 200, {
            integrity: validateSpecialistCatalogIntegrity(),
            profiles: ACADEMY_SPECIALIST_ROBOT_PROFILES,
            darkRobotIdentities: DARK_ROBOT_IDENTITIES,
            darkRobotSoftwareCategories: DARK_ROBOT_SOFTWARE_CATEGORIES,
            learningPhases: DARK_ROBOT_LEARNING_PHASES,
            integrations: ACADEMY_SPECIALIST_INTEGRATIONS,
            developmentCycle: ACADEMY_SPECIALIST_DEVELOPMENT_CYCLE,
          });
        }
        if (req.method === 'GET' && sub === '/api/v1/academy/eligible-agents') {
          const specialization = url.searchParams.get('specialization') || null;
          const world = url.searchParams.get('world') || null;
          const minimumLevel = url.searchParams.get('minimumLevel') || 'QUALIFIED';
          const limit = Number(url.searchParams.get('limit') || 10);
          return send(res, 200, {
            agents: selectEligibleCertifiedProfiles(db, { specialization, world, minimumLevel, limit }),
          });
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/cohorts') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createAcademyCohort(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/cohorts/enroll') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, enrollProfileInCohort(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/exams/questions') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, addExamQuestion(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/labs/runs') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, recordSandboxLabRun(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/certifications/refresh-expiry') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, refreshCertificationExpiry(db, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/skills/relations') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, addSkillRelation(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/languages') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, setAgentLanguageProficiency(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/geography/nodes') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createGeographyNode(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/geography/knowledge') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, recordGeographicKnowledge(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/geography/refresh-freshness') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, refreshGeographicKnowledgeFreshness(db, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/genome/capabilities') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, addGenomeCapability(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/curriculum/versions') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createCurriculumVersion(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/curriculum/proposals') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, proposeCurriculumChange(db, b, actor));
        }

        // Factory Multi-World Profiles, Production Engine, 9×4 Coverage & Procurement
        if (req.method === 'GET' && sub === '/api/v1/factory/profiles') {
          const worldFilter = url.searchParams.get('world') || null;
          const deptFilter = url.searchParams.get('department') || null;
          return send(res, 200, { profiles: listWorldRobotProfiles({ world: worldFilter, department: deptFilter }) });
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/robots') {
          const worldFilter = url.searchParams.get('world') || null;
          const statusFilter = url.searchParams.get('status') || null;
          const limit = Number(url.searchParams.get('limit') || 100);
          return send(res, 200, {
            summary: summarizeFactoryRobots(db, { world: worldFilter }),
            robots: listFactoryRobots(db, { world: worldFilter, status: statusFilter, limit }),
            procurementPipelineSteps: PROCUREMENT_PIPELINE_STEPS,
          });
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/coverage') {
          const worldFilter = url.searchParams.get('world') || 'business';
          return send(res, 200, getPlatformRobotCoverage(db, { world: worldFilter }));
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/robots/export') {
          const robotId = url.searchParams.get('robotId') || '';
          return send(res, 200, exportRobotTransferRecord(db, robotId));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/batches/specialized') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, prepareSpecializedWorldBatch(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/candidate') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createRobotCandidate(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/import') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, importRobotCandidates(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/profile') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const resUp = updateRobotProfile(db, b.robotId, b, actor);
          const status = resUp.kind === 'updated' ? 200 : resUp.kind === 'conflict' ? 409 : 404;
          return send(res, status, resUp);
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/activate') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, linkAndActivateCertifiedRobot(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/tasks') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createFactoryRobotTask(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/actions') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          if (b.action === 'allocate') return send(res, 201, allocateAgentRuntime(db, b, actor));
          if (b.action === 'release') return send(res, 200, releaseAgentRuntime(db, b, actor));
          return send(res, 200, applyRobotLifecycleAction(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/coverage/stage') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, stagePlatformRobotCoverage(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/demand/generate-candidates') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, generateCandidatesForWorkforceDemand(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/procurement/orders') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createProcurementOrder(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/procurement/advance') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, advanceProcurementOrderStage(db, b.orderId, b, actor));
        }

        // Robot Evolution, Performance Feedback & R&D Engine
        if (req.method === 'GET' && sub === '/api/v1/evolution/summary') {
          const robotId = url.searchParams.get('robotId') || null;
          return send(res, 200, getRobotEvolutionSummary(db, robotId));
        }
        if (req.method === 'POST' && sub === '/api/v1/evolution/performance') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, recordMissionPerformance(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/evolution/promote-experience') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, promoteValidatedExperienceToKnowledge(db, b.experienceId, actor));
        }

        // Versioned Knowledge Center, Mission-Scoped Robot Grants & Reference Intake
        if (req.method === 'GET' && sub === '/api/v1/knowledge/compare') {
          const knowledgeId = url.searchParams.get('knowledgeId') || '';
          const fromVersion = Number(url.searchParams.get('fromVersion'));
          const toVersion = Number(url.searchParams.get('toVersion'));
          return send(res, 200, compareKnowledgeVersions(db, { knowledgeId, fromVersion, toVersion }));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/entries') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createVersionedKnowledge(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/versions') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createKnowledgeVersion(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/review') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, reviewKnowledgeVersion(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/rollback') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, rollbackKnowledge(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/grants') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, grantRobotKnowledgeAccess(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/grants/revoke') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, revokeRobotKnowledgeAccess(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/retrieve') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, { entries: retrieveGrantedRobotKnowledge(db, { ...b, actorId: actor.id }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/academy-releases') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, requestAcademyKnowledgeRelease(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/academy-releases/approve') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, approveAcademyKnowledgeRelease(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/reference-intake') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const resIntake = intakeReferenceDocument(db, b, actor);
          const status = resIntake.status === 'REJECTED' ? 422 : resIntake.status === 'SKIPPED' ? 200 : 201;
          return send(res, status, resIntake);
        }

        // Dynamic Robot Constitutions & Free-Form Genome Composer
        if (req.method === 'GET' && sub === '/api/v1/factory/constitutions/summary') {
          return send(res, 200, {
            summary: getConstitutionCenterSummary(db),
            tiers: CONSTITUTION_POLICY_TIERS,
            templates: CONSTITUTION_TIER_TEMPLATES,
          });
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/constitutions/active') {
          const robotId = url.searchParams.get('robotId') || '';
          const found = getActiveRobotConstitution(db, robotId, { env: ownerPasswordEnv });
          if (!found) return send(res, 404, { error: 'Active constitution not found' });
          return send(res, 200, found);
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/constitutions/history') {
          const robotId = url.searchParams.get('robotId') || '';
          return send(res, 200, { versions: listRobotConstitutionHistory(db, robotId, { env: ownerPasswordEnv }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/constitutions/issue') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, issueRobotConstitution(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/constitutions/amend') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, amendRobotConstitution(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/constitutions/revoke') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, revokeRobotConstitution(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/constitutions/evaluate') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          return send(res, 200, evaluateConstitutionAction(db, b, { env: ownerPasswordEnv }));
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/genomes/genes') {
          const category = url.searchParams.get('category') || null;
          const query = url.searchParams.get('q') || '';
          const limit = Number(url.searchParams.get('limit') || 100);
          return send(res, 200, listAvailableGenes(db, { category, query, limit }));
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/genomes/active') {
          const robotId = url.searchParams.get('robotId') || '';
          const found = getRobotGenome(db, robotId, { env: ownerPasswordEnv });
          if (!found) return send(res, 404, { error: 'Active composed genome not found' });
          return send(res, 200, found);
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/genomes/genes/register') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, registerCustomGene(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/genomes/compose') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, composeRobotGenome(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/genomes/hybrid') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, composeHybridGenome(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/genomes/upgrade') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, upgradeRobotGenome(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/genomes/robots') {
          const limit = Number(url.searchParams.get('limit') || 100);
          return send(res, 200, { items: listComposedRobots(db, { limit }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/manufacture-custom') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, manufactureCustomRobot(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/manufacture-hybrid') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, manufactureHybridRobot(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/robots/intuitive-missions') {
          const limit = Number(url.searchParams.get('limit') || 25);
          return send(res, 200, { items: listIntuitiveRobotMissions(db, { limit }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/assign-target') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, assignRobotToTargetEntity(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/dispatch-intuitive') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const out = await dispatchIntuitiveRobotMission(db, b, actor, {
            env: ownerPasswordEnv,
            outboundFetchImpl,
            ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
          });
          const knowledgeFeed = feedMissionIntoKnowledgeCenter(db, { mission: out, input: b, actor, env: ownerPasswordEnv });
          const mapProposal = createMapProposalFromMission(db, out);
          return send(res, 201, { ...out, knowledgeFeed, mapProposal });
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/batch-manufacture') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, manufactureRobotBatch(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'GET' && sub === '/api/v1/knowledge/feed-summary') {
          const limit = Number(url.searchParams.get('limit') || 8);
          return send(res, 200, getKnowledgeCenterFeedSummary(db, { limit }));
        }
        if (req.method === 'GET' && sub === '/api/v1/knowledge/map-proposals') {
          const limit = Number(url.searchParams.get('limit') || 10);
          const status = url.searchParams.get('status') || null;
          return send(res, 200, listMapProposals(db, { status, limit }));
        }
        if (req.method === 'POST' && sub === '/api/v1/knowledge/map-proposals/review') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, reviewMapProposal(db, { proposalId: b.proposalId, decision: b.decision, notes: b.notes }, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/portable-capsule') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, exportPortableRobotCapsule(db, b?.robotId, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/screen-mode') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, setRobotScreenMode(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/robots/portable-screen') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, exportPortableRobotScreenCapsule(db, b?.robotId, actor, { env: ownerPasswordEnv }));
        }

        // Sovereign Dark-Genome Production & Hybridization Forge (Defensive + Fail-Closed Containment)
        if (req.method === 'GET' && sub === '/api/v1/factory/dark-genomes/catalog') {
          return send(res, 200, getDarkGenomeCatalog());
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/dark-genomes/summary') {
          return send(res, 200, getDarkGenomeForgeSummary(db));
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/dark-genomes/deployments') {
          const modeFilter = url.searchParams.get('mode') || null;
          const statusFilter = url.searchParams.get('qualificationStatus') || null;
          return send(res, 200, {
            summary: getDarkGenomeForgeSummary(db),
            deployments: listDarkGenomeDeployments(
              db,
              { mode: modeFilter, qualificationStatus: statusFilter },
              { env: ownerPasswordEnv },
            ),
          });
        }
        if (req.method === 'GET' && sub === '/api/v1/factory/dark-genomes/deployment') {
          const robotId = url.searchParams.get('robotId') || '';
          const found = getDarkGenomeDeployment(db, robotId, { env: ownerPasswordEnv });
          if (!found) return send(res, 404, { error: 'Dark-Genome deployment not found' });
          return send(res, 200, found);
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/dark-genomes/seed-genes') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, seedDarkGenePool(db, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/dark-genomes/manufacture') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, manufactureDarkGenomeRobot(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/dark-genomes/infuse') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, infuseDarkGenesIntoRobot(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/dark-genomes/phases/record') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, recordDarkAcademyPhaseOutcome(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/dark-genomes/audit-containment') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          return send(res, 200, auditDarkRobotContainment(db, b.robotId, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/dark-genomes/evaluate-action') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          return send(res, 200, evaluateDarkRobotAction(db, b, { env: ownerPasswordEnv }));
        }

        // Encyclopedia Domains, Articles, Governed Discovery & Experience Broadcast Hub
        if (req.method === 'GET' && sub === '/api/v1/encyclopedia/summary') {
          return send(res, 200, getEncyclopediaAndExperienceSummary(db));
        }
        if (req.method === 'GET' && sub === '/api/v1/encyclopedia/domains') {
          const category = url.searchParams.get('category') || null;
          const query = url.searchParams.get('q') || '';
          return send(res, 200, { domains: listEncyclopediaDomains(db, { category, query }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/encyclopedia/domains/seed-master') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, seedMasterEncyclopediaDomains(db, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/encyclopedia/domains') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, registerEncyclopediaDomain(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/encyclopedia/articles') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, publishEncyclopediaArticle(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encyclopedia/articles/review') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          const reviewer = b.reviewer ?? { id: 'knowledge-reviewer:independent', role: 'KNOWLEDGE_REVIEWER' };
          return send(res, 200, reviewEncyclopediaArticle(db, b, reviewer));
        }
        if (req.method === 'POST' && sub === '/api/v1/encyclopedia/discover') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          return send(res, 200, discoverKnowledgeResources(db, b, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encyclopedia/bundles') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, packageEncyclopediaBundleForAcademy(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encyclopedia/seed-foundations') {
          const b = await requestBody(req);
          const owner = resolvePortalActor(b);
          const reviewer = b.reviewer ?? { id: 'knowledge-reviewer:independent', role: 'KNOWLEDGE_REVIEWER' };
          return send(res, 201, seedFoundationalEncyclopediaArticles(db, { owner, reviewer }, { env: ownerPasswordEnv }));
        }
        if (req.method === 'GET' && sub === '/api/v1/experiences/published') {
          const domainKey = url.searchParams.get('domainKey');
          const specialization = url.searchParams.get('specialization') || null;
          const limit = Number(url.searchParams.get('limit') || 50);
          return send(res, 200, {
            experiences: queryPublishedDomainExperiences(
              db,
              { domainKeys: domainKey ? [domainKey] : [], specialization, limit },
              { env: ownerPasswordEnv },
            ),
          });
        }
        if (req.method === 'POST' && sub === '/api/v1/experiences/broadcast') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, broadcastRobotExperience(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/experiences/review') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          const reviewer = b.reviewer ?? { id: 'knowledge-reviewer:independent', role: 'KNOWLEDGE_REVIEWER' };
          return send(res, 200, reviewExperienceBroadcast(db, b, reviewer));
        }
        if (req.method === 'POST' && sub === '/api/v1/experiences/inherit') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, inheritDomainExperiencesForRobot(db, b, actor, { env: ownerPasswordEnv }));
        }

        // Academy Self-Evolution, Factory->Academy Enrollment & R&D Rehabilitation Promotion
        if (req.method === 'GET' && sub === '/api/v1/academy/evolution/summary') {
          return send(res, 200, getAcademySelfEvolutionSummary(db));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/evolution/domains') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, registerDynamicAcademyDomain(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/evolution/proposals/review') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          const reviewer = b.reviewer ?? { id: 'academy-reviewer:independent', role: 'ACADEMY_REVIEWER' };
          return send(res, 200, reviewAndApplyCurriculumProposal(db, b, reviewer));
        }
        if (req.method === 'POST' && sub === '/api/v1/academy/evolution/send-robot') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, sendFactoryRobotToAcademy(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/evolution/retrain-and-promote') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const evaluator = b.evaluator ?? actor;
          const reviewer = b.reviewer ?? { id: 'academy-reviewer:independent', role: 'ACADEMY_REVIEWER' };
          return send(res, 200, completeRetrainingAndPromoteRobotGeneration(db, b, { evaluator, reviewer }, { env: ownerPasswordEnv }));
        }

        // Operational Encryption & Cryptographic Identity Center
        if (req.method === 'GET' && sub === '/api/v1/encryption/status') {
          return send(res, 200, inspectEncryptionCenterStatus(db, { env: ownerPasswordEnv, securityDb }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encryption/verify') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          return send(res, 200, verifyEncryptedRecords(db, { env: ownerPasswordEnv, tables: b.tables ?? null, securityDb }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encryption/encrypt-plaintext') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, encryptPlaintextRecords(db, b, actor, { env: ownerPasswordEnv, securityDb }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encryption/rotate-keys') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, rotateEncryptionKeys(db, b, actor, { env: ownerPasswordEnv, securityDb }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encryption/authority/rotate') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, rotateSovereignAuthorityKey(db, actor, { env: ownerPasswordEnv, reason: b.reason }));
        }
        if (req.method === 'GET' && sub === '/api/v1/encryption/identities') {
          const robotId = url.searchParams.get('robotId') || '';
          const ident = getRobotCryptographicIdentity(db, robotId);
          if (!ident) return send(res, 404, { error: 'Robot cryptographic identity not found' });
          return send(res, 200, ident);
        }
        if (req.method === 'POST' && sub === '/api/v1/encryption/identities/issue') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, issueRobotCryptographicIdentity(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encryption/identities/revoke') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, revokeRobotCryptographicIdentity(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/encryption/attestations/sign') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, signSovereignAttestation(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/encryption/attestations/verify') {
          const b = await requestBody(req);
          resolvePortalActor(b);
          return send(res, 200, verifySovereignAttestation(db, b));
        }

        // Operations Observability, Worker Heartbeats, Incidents, Backups & Evaluation Feedback
        if (sub.startsWith('/api/v1/operations/')) {
          ensureOperationsMonitorSchema(db);
          if (req.method === 'GET' && sub === '/api/v1/operations/overview') {
            const monitorActor = { id: expectedOwnerUserId || 'owner', role: 'SUPER_ADMIN' };
            return send(res, 200, getOperationsMonitorSnapshot(db, monitorActor));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/heartbeats') {
            const b = await requestBody(req);
            const actor = resolvePortalActor(b);
            return send(res, 201, recordWorkerHeartbeat(db, b, actor));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/stale-sweep') {
            const b = await requestBody(req);
            resolvePortalActor(b);
            return send(res, 200, markStaleWorkersOffline(db, Number(b.staleAfterSeconds || 90)));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/incidents') {
            const b = await requestBody(req);
            const actor = resolvePortalActor(b);
            return send(res, 201, openOperationalIncident(db, b, actor));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/incidents/status') {
            const b = await requestBody(req);
            const actor = resolvePortalActor(b);
            return send(res, 200, updateOperationalIncident(db, b.incidentId, b.status, actor));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/alerts') {
            const b = await requestBody(req);
            const actor = resolvePortalActor(b);
            return send(res, 201, openOperationalAlert(db, b, actor));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/alerts/status') {
            const b = await requestBody(req);
            const actor = resolvePortalActor(b);
            return send(res, 200, updateOperationalAlert(db, b.alertId, b.status, actor));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/backups') {
            const b = await requestBody(req);
            const actor = resolvePortalActor(b);
            return send(res, 201, recordBackup(db, b, actor));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/restore-drills') {
            const b = await requestBody(req);
            const actor = resolvePortalActor(b);
            return send(res, 201, recordRestoreDrill(db, b, actor));
          }
          if (req.method === 'POST' && sub === '/api/v1/operations/feedback') {
            const b = await requestBody(req);
            const actor = resolvePortalActor(b);
            return send(res, 201, recordEvaluationFeedback(db, b, actor));
          }
        }

        // End-to-End World Fulfillment Pipeline (Owner Command Side)
        if (req.method === 'GET' && sub === '/api/v1/fulfillment/orders') {
          const worldFilter = url.searchParams.get('world') || null;
          const stageFilter = url.searchParams.get('stage') || null;
          return send(res, 200, {
            summary: getFulfillmentPipelineSummary(db),
            orders: listFulfillmentOrders(db, { world: worldFilter, stage: stageFilter }),
          });
        }
        if (req.method === 'GET' && sub === '/api/v1/fulfillment/deliveries') {
          const worldFilter = url.searchParams.get('world') || null;
          const statusFilter = url.searchParams.get('status') || null;
          return send(res, 200, {
            deliveries: listWorldDeliveries(db, { world: worldFilter, status: statusFilter }, { env: ownerPasswordEnv }),
          });
        }
        if (req.method === 'POST' && sub === '/api/v1/fulfillment/orders') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const resOrd = submitWorldFulfillmentOrder(db, b, actor);
          return send(res, resOrd.created ? 201 : 200, resOrd);
        }
        if (req.method === 'POST' && sub === '/api/v1/fulfillment/orders/approve-sales') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, approveSalesFulfillmentOrder(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/fulfillment/orders/execute') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, executeFactoryAndAcademyFulfillment(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/fulfillment/orders/dispatch') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, sealAndDispatchFulfillmentToWorld(db, b, actor, { env: ownerPasswordEnv }));
        }

        // Sovereign Crypto Alpha, Breakout & Tactical Sniper Corps (Paper Simulation & Intelligence Only)
        if (req.method === 'GET' && sub === '/api/v1/trading/crypto-corps/catalog') {
          return send(res, 200, getCryptoCorpsCatalog());
        }
        if (req.method === 'GET' && sub === '/api/v1/trading/crypto-corps/overview') {
          return send(res, 200, getCryptoCorpsOverview(db, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/crypto-corps/provision') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, provisionCryptoSniperCorps(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/crypto-corps/evaluate') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, evaluateCryptoOpportunity(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/crypto-corps/positions/open') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, openPaperPosition(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/crypto-corps/positions/update') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, updateOrClosePaperPosition(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/crypto-corps/accountability/record') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, recordSquadErrorAndAccountability(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/crypto-corps/oversight/run') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, runSupremeCommandOversightCycle(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/crypto-corps/squads/expand') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, expandCryptoSquad(db, b, actor, { env: ownerPasswordEnv }));
        }

        // «جنان تداول» Sovereign Exchange Training Simulator (PAPER_TRAINING_ONLY)
        if (req.method === 'GET' && sub === '/api/v1/trading/exchange-sim/catalog') {
          return send(res, 200, getExchangeSimCatalog());
        }
        if (req.method === 'GET' && sub === '/api/v1/trading/exchange-sim/snapshot') {
          return send(res, 200, readExchangeSimSnapshotSafe(url.searchParams));
        }
        if (req.method === 'GET' && sub === '/api/v1/trading/exchange-sim/orderbook') {
          const symbol = url.searchParams.get('symbol') || 'BTCUSDT';
          const levels = Number(url.searchParams.get('levels') || 15);
          return send(res, 200, getMarketOrderbook(db, symbol, { levels }));
        }
        if (req.method === 'GET' && sub === '/api/v1/trading/exchange-sim/candles') {
          const symbol = url.searchParams.get('symbol') || 'BTCUSDT';
          const timeframe = url.searchParams.get('timeframe') || '5m';
          const limit = Number(url.searchParams.get('limit') || 80);
          return send(res, 200, getMarketCandlesWithIndicators(db, symbol, { timeframe, limit }));
        }
        if (req.method === 'GET' && sub === '/api/v1/trading/exchange-sim/portfolio') {
          const accountId = url.searchParams.get('accountId') || 'owner-practice';
          return send(res, 200, getAccountPortfolio(db, accountId));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/exchange-sim/initialize') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, initializeExchangeSimEnvironment(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/exchange-sim/accounts') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createSimAccount(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/exchange-sim/orders') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, placeSimOrder(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/exchange-sim/orders/cancel') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, cancelSimOrder(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/exchange-sim/tick') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, stepMarketTick(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/trading/exchange-sim/scenarios') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, injectBattleScenario(db, b, actor));
        }

        // Sovereign Internal & External Zero-Cost Robot Swarms Corps
        if (req.method === 'GET' && sub === '/api/v1/swarms/catalog') {
          const wing = url.searchParams.get('wing') || null;
          const worldFilter = url.searchParams.get('world') || null;
          return send(res, 200, getSovereignSwarmsCatalog({ wing, world: worldFilter }));
        }
        if (req.method === 'GET' && sub === '/api/v1/swarms/overview') {
          return send(res, 200, getSovereignSwarmsOverview(db, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/swarms/provision') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, provisionSovereignSwarms(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/swarms/create') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, createCustomSwarm(db, b, actor));
        }
        if (req.method === 'POST' && sub === '/api/v1/swarms/specialists/assign') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, assignCustomSpecialistToSwarm(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/swarms/missions/execute') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const missionRes = await executeSovereignSwarmMission(db, b, actor, {
            env: ownerPasswordEnv,
            fetchImpl: modelFetchImpl,
            ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
          });
          return send(res, 201, missionRes);
        }
        if (req.method === 'GET' && sub === '/api/v1/swarms/scheduled-cycle/history') {
          const limit = Number(url.searchParams.get('limit') || 15);
          return send(res, 200, getScheduledSwarmCycleHistory(db, { limit }));
        }
        if (req.method === 'POST' && sub === '/api/v1/swarms/scheduled-cycle') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const cycleRes = await runScheduledSwarmCycle(db, b, actor, {
            env: ownerPasswordEnv,
            outboundFetchImpl,
            ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
          });
          return send(res, 201, cycleRes);
        }

        // 4-Tier Robot Administration & Chain-of-Command (Robots -> Supervisors -> 8 Chief Directors -> Admin Inbox)
        if (req.method === 'GET' && sub === '/api/v1/hierarchy/catalog') {
          return send(res, 200, getCommandHierarchyCatalog());
        }
        if (req.method === 'GET' && sub === '/api/v1/hierarchy/overview') {
          return send(res, 200, getCommandHierarchyOverview(db, { env: ownerPasswordEnv }));
        }
        if (req.method === 'GET' && sub === '/api/v1/hierarchy/inbox') {
          const stage = url.searchParams.get('stage') || null;
          const limit = Number(url.searchParams.get('limit') || 30);
          return send(res, 200, { items: listAdminExecutiveInbox(db, { stage, limit, env: ownerPasswordEnv }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/hierarchy/provision') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, provisionCommandHierarchy(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/hierarchy/directors/expand') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, expandChiefDirectorCouncil(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (req.method === 'POST' && sub === '/api/v1/hierarchy/missions/escalate') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          const escalated = await runHierarchicalMissionToAdmin(db, b, actor, {
            env: ownerPasswordEnv,
            fetchImpl: modelFetchImpl,
            ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
          });
          return send(res, 201, escalated);
        }
        if (req.method === 'POST' && sub === '/api/v1/hierarchy/inbox/decide') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 200, decideAdminRecommendation(db, b, actor, { env: ownerPasswordEnv }));
        }
        return send(res, 404, { error: 'Route unavailable' });
      }
      if (path.startsWith('/api/bridge/') || path.startsWith('/api/v1/engines/') || path.startsWith('/api/engines/')) {
        const effectivePath = path.startsWith('/api/v1/engines/')
          ? '/api/bridge/engines/' + path.slice('/api/v1/engines/'.length)
          : path.startsWith('/api/engines/')
            ? '/api/bridge/engines/' + path.slice('/api/engines/'.length)
            : path;
        const auth = req.headers.authorization || '';
        let world;
        let admitted = null;
        if (worldGateway) {
          const declaredLength = req.headers['content-length'];
          const length = declaredLength === undefined ? null : Number(declaredLength);
          // Authorization is performed BEFORE request body parsing. A second
          // epoch fence after asynchronous parsing rejects a newly isolated world.
          admitted = worldGateway.authorizeOperation({
            authorization: auth, method: req.method, path: effectivePath, contentLength: length,
          });
          world = admitted.world;
        } else {
          // Legacy local-test behavior only: never used in production.
          const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
          const matches = worlds.filter(([, key]) => safeEqual(key, token));
          if (matches.length !== 1) return send(res, 401, { error: 'Unauthorized world' });
          world = matches[0][0];
        }
        if (req.method === 'POST' && effectivePath === '/api/bridge/orders') {
          if (enforcePrelaunchLock) assertApiPreparationLock(req.method, effectivePath);
          const input = await requestBody(req);
          if (admitted) worldGateway.assertActive(admitted);
          const result = createOrder(db, world, input);
          // A verified world may STAGE a draft intake only; this starts
          // no manufacturing, model, robot, paid service or worker.
          if (result.order.kind === 'ROBOT') {
            stageAuthenticatedRobotOrder(db, result.order.id, world);
          }
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, result.created ? 201 : 200, result);
        }
        if (req.method === 'GET' && effectivePath === '/api/bridge/results') {
          const results = listResults(db, world);
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, { results });
        }
        if (req.method === 'GET' && effectivePath === '/api/bridge/orders') {
          const orders = listOrders(db, world);
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, { orders });
        }
        if (req.method === 'POST' && effectivePath === '/api/bridge/fulfillment/orders') {
          if (enforcePrelaunchLock) assertApiPreparationLock(req.method, effectivePath);
          const input = await requestBody(req);
          if (admitted) worldGateway.assertActive(admitted);
          const resOrd = submitWorldFulfillmentOrder(
            db,
            { ...input, world, requestingWorld: world },
            { id: `world:${world}`, role: 'WORLD_SERVICE' },
          );
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, resOrd.created ? 201 : 200, resOrd);
        }
        if (req.method === 'GET' && effectivePath === '/api/bridge/fulfillment/orders') {
          const orders = listFulfillmentOrders(db, { world });
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, { orders });
        }
        if (req.method === 'GET' && effectivePath === '/api/bridge/deliveries') {
          const deliveries = listWorldDeliveries(db, { world }, { env: ownerPasswordEnv });
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, { deliveries });
        }
        if (req.method === 'POST' && effectivePath === '/api/bridge/deliveries/ack') {
          const input = await requestBody(req);
          if (admitted) worldGateway.assertActive(admitted);
          const ack = acknowledgeWorldDelivery(
            db,
            { deliveryId: input.deliveryId, world, receiptNotes: input.receiptNotes ?? null },
            { id: `world:${world}`, role: 'WORLD_SERVICE' },
          );
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, ack);
        }
        if (req.method === 'GET' && effectivePath === '/api/bridge/engines/catalog') {
          const rawCat = getCentralEngineCatalog(db, { world });
          const catalog = activePoolProfile ? filterCatalogForPool(rawCat, activePoolProfile) : rawCat;
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, catalog);
        }
        if (req.method === 'GET' && effectivePath === '/api/bridge/engines/jobs') {
          const eng = url.searchParams.get('engine') || null;
          const lim = Number(url.searchParams.get('limit') || 30);
          const jobs = listEngineJobs(db, { world, engine: eng, limit: lim });
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, 200, { jobs });
        }
        if (req.method === 'POST' && effectivePath === '/api/bridge/engines/execute') {
          const input = await requestBody(req, MAX_ENGINE_HTTP_BODY_BYTES);
          if (admitted) worldGateway.assertActive(admitted);
          if (activePoolProfile && !activePoolProfile.engineSet.has(input.engine)) {
            return send(res, 403, { error: `Engine '${input.engine}' is outside pool '${activePoolProfile.pool}'` });
          }
          if (!coreEngineTelemetry.tryAcquire()) {
            return send(res, 503, { error: 'Engine concurrency limit reached' }, { 'retry-after': '2' });
          }
          const t0 = Date.now();
          let ok = false;
          let result;
          try {
            result = await executeEngineJob(
              db,
              {
                world,
                engine: input.engine,
                operation: input.operation,
                payload: input.payload ?? {},
                actor: { id: `world:${world}`, role: 'WORLD_SERVICE' },
                idempotencyKey: input.idempotencyKey ?? null,
              },
              {
                ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
                ...(creativeStorageRoot ? { creativeStorageRoot } : {}),
                ...(engineDailyQuotaOverride !== undefined ? { dailyQuotaOverride: engineDailyQuotaOverride } : {}),
                fetchImpl: modelFetchImpl,
                env: modelEnv,
              },
            );
            ok = true;
          } finally {
            coreEngineTelemetry.release(Date.now() - t0, ok, false);
          }
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, result.replayed ? 200 : 201, result);
        }
        const worldArtifactMatch = effectivePath.match(/^\/api\/bridge\/engines\/artifacts\/([^/]+)\/([^/]+)$/);
        if (req.method === 'GET' && worldArtifactMatch) {
          const consume = url.searchParams.get('consume') === '1';
          const storageOpts = engineStorageRoot ? { storageRoot: engineStorageRoot } : {};
          const fileObj = readEngineArtifact(
            db,
            { world, artifactId: worldArtifactMatch[1], fileName: worldArtifactMatch[2] },
            storageOpts,
          );
          if (admitted) worldGateway.assertActive(admitted);
          if (consume) {
            try {
              deleteEngineArtifact(db, { world, artifactId: worldArtifactMatch[1] }, storageOpts);
            } catch { /* best-effort atomic consume */ }
          }
          res.writeHead(200, {
            'content-type': fileObj.mimeType,
            'content-length': fileObj.buffer.length,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
            'x-jenan-sha256': fileObj.sha256,
            ...(consume ? { 'x-jenan-consumed': 'true' } : {}),
            'content-disposition': `inline; filename="${fileObj.fileName}"`,
          });
          res.end(fileObj.buffer);
          return;
        }
        return send(res, 404, { error: 'Route unavailable' });
      }
      if (path === '/api/reviewer/knowledge/review' && req.method === 'POST') {
        const auth = req.headers.authorization || '';
        if (!safeEqual(auth.startsWith('Bearer ') ? auth.slice(7) : '', reviewerSecret)) return send(res, 401, { error: 'Independent reviewer required' });
        const b = await requestBody(req);
        return send(res, 200, reviewKnowledge(db, b.knowledgeId, 'independent-reviewer', b.decision));
      }
      if (path === '/api/reviewer/dark-genomes/phases/record' && req.method === 'POST') {
        const auth = req.headers.authorization || '';
        if (!safeEqual(auth.startsWith('Bearer ') ? auth.slice(7) : '', reviewerSecret)) return send(res, 401, { error: 'Independent reviewer required' });
        const b = await requestBody(req);
        const independentReviewer = { id: 'independent-reviewer', role: 'ACADEMY_EVALUATOR' };
        return send(res, 200, recordDarkAcademyPhaseOutcome(db, b, independentReviewer, { env: ownerPasswordEnv }));
      }
      if (!path.startsWith('/api/admin/')) return send(res, 404, { error: 'Route unavailable' });
      if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
      if (!ownerRoute(req, res, db)) return;
      if (req.method === 'GET' && path === '/api/admin/navigation') return send(res, 200, { businessAdminUrl });
      if (req.method === 'GET' && path === '/api/admin/readiness') return send(res, 200, currentReadiness());
      if (req.method === 'GET' && path === '/api/admin/factory') return send(res, 200, privateFactorySnapshot(db, { securityDb }));
      if (req.method === 'GET' && path === '/api/admin/pilot-trio') return send(res, 200, getPilotTrioOverview(db, { env: modelEnv }));
      if (req.method === 'GET' && path === '/api/admin/academy/classifications') return send(res, 200, listAcademyClassifications(db));
      if (req.method === 'GET' && path === '/api/admin/creative/catalog') return send(res, 200, getCreativeStudioCatalog(db, { env: modelEnv }));
      if (req.method === 'GET' && path === '/api/admin/engines/catalog') return send(res, 200, getCentralEngineCatalog(db, { world: 'owner' }));
      if (req.method === 'GET' && path === '/api/admin/engines/jobs') return send(res, 200, { jobs: listEngineJobs(db, { world: 'owner' }) });
      const localEngineArtifactMatch = path.match(/^\/api\/admin\/engines\/artifacts\/([^/]+)\/([^/]+)$/);
      if (req.method === 'GET' && localEngineArtifactMatch) {
        const fileObj = readEngineArtifact(
          db,
          { world: 'owner', artifactId: localEngineArtifactMatch[1], fileName: localEngineArtifactMatch[2] },
          { ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}) },
        );
        res.writeHead(200, {
          'content-type': fileObj.mimeType,
          'content-length': fileObj.buffer.length,
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
          'x-jenan-sha256': fileObj.sha256,
          'content-disposition': `inline; filename="${fileObj.fileName}"`,
        });
        res.end(fileObj.buffer);
        return;
      }
      const localAssetMatch = path.match(/^\/api\/admin\/creative\/assets\/([^/]+)\/([^/]+)$/);
      if (req.method === 'GET' && localAssetMatch) {
        const fileObj = readCreativeAssetFile(db, localAssetMatch[1], localAssetMatch[2], {
          ...(creativeStorageRoot ? { storageRoot: creativeStorageRoot } : {}),
        });
        res.writeHead(200, {
          'content-type': fileObj.contentType,
          'content-length': fileObj.buffer.length,
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
          'content-disposition': `inline; filename="${fileObj.fileName}"`,
        });
        res.end(fileObj.buffer);
        return;
      }
      if (req.method === 'GET' && path === '/api/admin/overview') return send(res, 200, getOverview(db));
      if (req.method === 'GET' && path === '/api/admin/orders') return send(res, 200, listOrders(db));
      if (req.method === 'GET' && path === '/api/admin/knowledge') return send(res, 200, listKnowledge(db));
      if (req.method === 'GET' && path === '/api/admin/experiments') return send(res, 200, listExperiments(db));
      if (req.method === 'GET' && path === '/api/admin/audit') return send(res, 200, listAudit(db));
      if (req.method === 'GET' && path === '/api/admin/owner-password') {
        return send(res, 200, ownerPasswordVault.getStatus(expectedOwnerUserId || undefined));
      }
      if (req.method === 'GET' && path === '/api/admin/dark-genomes') {
        return send(res, 200, {
          summary: getDarkGenomeForgeSummary(db),
          catalog: getDarkGenomeCatalog(),
          deployments: listDarkGenomeDeployments(db, {}, { env: ownerPasswordEnv }),
          factoryRobots: listFactoryRobots(db, { limit: 100 }),
        });
      }
      if (req.method === 'GET' && path === '/api/admin/genomes') {
        return send(res, 200, {
          summary: getCustomGenomeSummary(db),
          customGenes: listAvailableGenes(db, { includeCatalog: false, includeCustom: true, limit: 200 }).items,
          catalogGenesSample: listAvailableGenes(db, { includeCatalog: true, includeCustom: false, limit: 100 }).items,
          composedRobots: listComposedRobots(db, { limit: 100 }),
          allFactoryRobots: listFactoryRobots(db, { limit: 150 }),
          intuitiveMissions: listIntuitiveRobotMissions(db, { limit: 25 }),
          screenModes: listRobotScreenModes(db),
        });
      }
      if (req.method === 'GET' && path === '/api/admin/top-secret-vault') {
        const actor = expectedOwnerUserId || 'owner';
        return send(res, 200, listTopSecretVaultEntries(db, actor, { env: ownerPasswordEnv }));
      }
      if (req.method === 'GET' && path === '/api/admin/robots/portable-capsule') {
        const localOwner = { id: expectedOwnerUserId || 'owner', role: 'SUPER_ADMIN' };
        const robotId = url.searchParams.get('robotId') || '';
        const cap = exportPortableRobotCapsule(db, robotId, localOwner, { env: ownerPasswordEnv });
        res.writeHead(200, {
          'content-type': cap.contentType,
          'content-length': cap.byteLength,
          'content-disposition': `attachment; filename="${cap.fileName}"`,
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
          'x-frame-options': 'DENY',
        });
        res.end(cap.code);
        return;
      }
      if (req.method === 'GET' && path === '/api/admin/robots/portable-screen') {
        const localOwner = { id: expectedOwnerUserId || 'owner', role: 'SUPER_ADMIN' };
        const robotId = url.searchParams.get('robotId') || '';
        const cap = exportPortableRobotScreenCapsule(db, robotId, localOwner, { env: ownerPasswordEnv });
        res.writeHead(200, {
          'content-type': cap.contentType,
          'content-length': cap.byteLength,
          'content-disposition': `attachment; filename="${cap.fileName}"`,
          'content-security-policy': "default-src 'none'; sandbox",
          'cache-control': 'private, no-store',
          'x-content-type-options': 'nosniff',
          'referrer-policy': 'no-referrer',
          'x-frame-options': 'DENY',
        });
        res.end(cap.html);
        return;
      }
      if (req.method === 'GET' && path === '/api/admin/crypto-corps') {
        return send(res, 200, {
          overview: getCryptoCorpsOverview(db, { env: ownerPasswordEnv }),
          catalog: getCryptoCorpsCatalog(),
        });
      }
      if (req.method === 'GET' && path === '/api/admin/swarms') {
        return send(res, 200, {
          overview: getSovereignSwarmsOverview(db, { env: ownerPasswordEnv }),
          catalog: getSovereignSwarmsCatalog(),
        });
      }
      if (req.method === 'GET' && path === '/api/admin/hierarchy') {
        return send(res, 200, {
          overview: getCommandHierarchyOverview(db, { env: ownerPasswordEnv }),
          catalog: getCommandHierarchyCatalog(),
        });
      }
      if (req.method === 'GET' && path === '/api/admin/engineering-audits') {
        return send(res, 200, sentinel24x7.overview(25));
      }
      if (req.method === 'GET' && path === '/api/admin/exchange-sim/snapshot') {
        return send(res, 200, readExchangeSimSnapshotSafe(url.searchParams));
      }
      if (req.method === 'POST') {
        if (enforcePrelaunchLock) assertApiPreparationLock(req.method, path);
        const bodyLimit = path === '/api/admin/engines/execute' ? MAX_ENGINE_HTTP_BODY_BYTES : MAX_BODY;
        const b = await requestBody(req, bodyLimit);
        const localOwner = { id: expectedOwnerUserId || 'owner', role: 'SUPER_ADMIN' };
        if (path === '/api/admin/engines/execute') {
          const result = await executeEngineJob(
            db,
            {
              world: 'owner',
              engine: b.engine,
              operation: b.operation,
              payload: b.payload ?? {},
              actor: localOwner,
              idempotencyKey: b.idempotencyKey ?? null,
            },
            {
              ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
              ...(creativeStorageRoot ? { creativeStorageRoot } : {}),
              ...(engineDailyQuotaOverride !== undefined ? { dailyQuotaOverride: engineDailyQuotaOverride } : {}),
              fetchImpl: modelFetchImpl,
              env: modelEnv,
            },
          );
          return send(res, result.replayed ? 200 : 201, result);
        }
        if (path === '/api/admin/owner-password') {
          const outcome = ownerPasswordVault.setPassword({
            actor: localOwner,
            currentPassword: b.currentPassword,
            password: b.password,
            requireCurrentPassword: b.requireCurrentPassword === true,
          });
          return send(res, outcome.status, outcome.body);
        }
        if (path === '/api/admin/pilot-trio/provision') {
          return send(res, 201, provisionPilotTrio(db, { validityDays: b.validityDays, env: modelEnv }, { owner: localOwner }));
        }
        if (path === '/api/admin/pilot-trio/enter-center') {
          const controls = recordIntelligenceCenterEntry(db, localOwner, { source: 'local-intelligence-dashboard' });
          return send(res, 200, { controls, overview: getPilotTrioOverview(db, { env: modelEnv }) });
        }
        if (path === '/api/admin/pilot-trio/launch') {
          const controls = authorizePilotLaunch(db, { explicitLaunchOrder: b.explicitLaunchOrder, commandPhrase: b.commandPhrase }, localOwner);
          return send(res, 200, { controls, overview: getPilotTrioOverview(db, { env: modelEnv }) });
        }
        if (path === '/api/admin/pilot-trio/revoke-launch') {
          const controls = revokePilotLaunch(db, b.reason, localOwner);
          return send(res, 200, { controls, overview: getPilotTrioOverview(db, { env: modelEnv }) });
        }
        if (path === '/api/admin/pilot-trio/controls') {
          const controls = updatePilotBudgetControls(db, b, localOwner);
          return send(res, 200, { controls, overview: getPilotTrioOverview(db, { env: modelEnv }) });
        }
        if (path === '/api/admin/pilot-trio/robot-state') {
          const robot = setPilotRobotStatus(db, b.slotKey, b.state, localOwner);
          return send(res, 200, { robot, overview: getPilotTrioOverview(db, { env: modelEnv }) });
        }
        if (path === '/api/admin/pilot-trio/execute') {
          if (b.mode === 'LIVE' && enforcePrelaunchLock && !pilotTrioLivePermitted) {
            throw new PrelaunchLockedError();
          }
          const runResult = await executePilotRobotMission(db, b, localOwner, { fetchImpl: modelFetchImpl, env: modelEnv });
          return send(res, 200, { run: runResult, overview: getPilotTrioOverview(db, { env: modelEnv }) });
        }
        if (path === '/api/admin/creative/generate') {
          if (b.backgroundMode === 'AI_IMAGE_LIVE' && enforcePrelaunchLock && !pilotTrioLivePermitted) {
            throw new PrelaunchLockedError();
          }
          const pack = await generateCreativeAssetPack(db, b, localOwner, {
            ...(creativeStorageRoot ? { storageRoot: creativeStorageRoot } : {}),
            fetchImpl: modelFetchImpl,
            env: modelEnv,
          });
          return send(res, 201, pack);
        }
        if (path === '/api/admin/academy/classifications/advertising_marketing/seed') {
          return send(res, 201, seedAdvertisingMarketingClassification(db, { owner: localOwner }));
        }
        if (path === '/api/admin/academy/classifications/advertising_marketing/enroll') {
          return send(
            res,
            201,
            enrollRobotInClassification(db, { ...b, classificationKey: 'advertising_marketing' }, localOwner),
          );
        }
        if (path === '/api/admin/sales/route') return send(res, 200, routeSales(db, b.orderId));
        if (path === '/api/admin/manufacturing/ready') return send(res, 200, manufacturingReady(db, b.orderId));
        if (path === '/api/admin/inventory') return send(res, 201, addInventory(db, b));
        if (path === '/api/admin/tasks/result') return send(res, 200, submitTaskResult(db, b.orderId, b));
        if (path === '/api/admin/delivery/approve') return send(res, 200, approveDelivery(db, b.orderId));
        if (path === '/api/admin/knowledge') return send(res, 201, createKnowledge(db, b, 'owner'));
        if (path === '/api/admin/dark-genomes/seed') {
          return send(res, 201, seedDarkGenePool(db, localOwner));
        }
        if (path === '/api/admin/dark-genomes/manufacture') {
          return send(res, 201, manufactureDarkGenomeRobot(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/dark-genomes/infuse') {
          return send(res, 200, infuseDarkGenesIntoRobot(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/dark-genomes/audit') {
          return send(res, 200, auditDarkRobotContainment(db, b.robotId, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/crypto-corps/provision') {
          return send(res, 201, provisionCryptoSniperCorps(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/crypto-corps/evaluate') {
          return send(res, 201, evaluateCryptoOpportunity(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/crypto-corps/positions/open') {
          return send(res, 201, openPaperPosition(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/crypto-corps/positions/update') {
          return send(res, 200, updateOrClosePaperPosition(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/crypto-corps/accountability') {
          return send(res, 201, recordSquadErrorAndAccountability(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/crypto-corps/oversight') {
          return send(res, 200, runSupremeCommandOversightCycle(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/crypto-corps/expand') {
          return send(res, 201, expandCryptoSquad(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/exchange-sim/initialize') {
          return send(res, 201, initializeExchangeSimEnvironment(db, b, localOwner));
        }
        if (path === '/api/admin/exchange-sim/orders') {
          return send(res, 201, placeSimOrder(db, b, localOwner));
        }
        if (path === '/api/admin/exchange-sim/orders/cancel') {
          return send(res, 200, cancelSimOrder(db, b, localOwner));
        }
        if (path === '/api/admin/exchange-sim/scenarios') {
          return send(res, 200, injectBattleScenario(db, b, localOwner));
        }
        if (path === '/api/admin/exchange-sim/tick') {
          return send(res, 200, stepMarketTick(db, b, localOwner));
        }
        if (path === '/api/admin/swarms/provision') {
          return send(res, 201, provisionSovereignSwarms(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/swarms/create') {
          return send(res, 201, createCustomSwarm(db, b, localOwner));
        }
        if (path === '/api/admin/swarms/assign') {
          return send(res, 201, assignCustomSpecialistToSwarm(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/genomes/genes') {
          return send(res, 201, registerCustomGene(db, b, localOwner));
        }
        if (path === '/api/admin/genomes/manufacture') {
          const out = manufactureCustomRobot(db, b, localOwner, { env: ownerPasswordEnv });
          if (typeof b?.screenEnabled === 'boolean') {
            const screen = setRobotScreenMode(
              db,
              { robotId: out.robot.id, screenEnabled: b.screenEnabled },
              localOwner,
              { env: ownerPasswordEnv },
            );
            return send(res, 201, { ...out, screen });
          }
          return send(res, 201, out);
        }
        if (path === '/api/admin/genomes/hybrid-robot') {
          return send(res, 201, manufactureHybridRobot(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/genomes/upgrade') {
          return send(res, 200, upgradeRobotGenome(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/robots/assign-target') {
          return send(res, 201, assignRobotToTargetEntity(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/robots/screen-mode') {
          return send(res, 200, setRobotScreenMode(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/top-secret-vault') {
          const actor = expectedOwnerUserId || 'owner';
          return send(res, 201, upsertTopSecretVaultEntry(db, b, actor, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/top-secret-vault/reveal') {
          const actor = expectedOwnerUserId || 'owner';
          return send(res, 200, revealTopSecretVaultEntry(db, b?.id, actor, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/top-secret-vault/delete') {
          const actor = expectedOwnerUserId || 'owner';
          return send(res, 200, deleteTopSecretVaultEntry(db, b?.id, actor));
        }
        if (path === '/api/admin/robots/dispatch-intuitive') {
          const out = await dispatchIntuitiveRobotMission(db, b, localOwner, {
            env: ownerPasswordEnv,
            outboundFetchImpl,
            ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
          });
          const knowledgeFeed = feedMissionIntoKnowledgeCenter(db, { mission: out, input: b, actor: localOwner, env: ownerPasswordEnv });
          const mapProposal = createMapProposalFromMission(db, out);
          return send(res, 201, { ...out, knowledgeFeed, mapProposal });
        }
        if (path === '/api/admin/swarms/mission') {
          const missionRes = await executeSovereignSwarmMission(db, b, localOwner, {
            env: ownerPasswordEnv,
            fetchImpl: modelFetchImpl,
            ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
          });
          return send(res, 201, missionRes);
        }
        if (path === '/api/admin/hierarchy/provision') {
          return send(res, 201, provisionCommandHierarchy(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/hierarchy/expand') {
          return send(res, 201, expandChiefDirectorCouncil(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/hierarchy/escalate') {
          const escalated = await runHierarchicalMissionToAdmin(db, b, localOwner, {
            env: ownerPasswordEnv,
            fetchImpl: modelFetchImpl,
            ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}),
          });
          return send(res, 201, escalated);
        }
        if (path === '/api/admin/hierarchy/decide') {
          return send(res, 200, decideAdminRecommendation(db, b, localOwner, { env: ownerPasswordEnv }));
        }
        if (path === '/api/admin/engineering-audits/run') {
          const patrol = await sentinel24x7.runNow(localOwner, {
            targets: Array.isArray(b?.targets) ? b.targets : undefined,
          });
          return send(res, 201, patrol);
        }
        if (path === '/api/admin/engineering-audits/sentinel') {
          const status = b?.enabled === true
            ? sentinel24x7.start({ intervalMinutes: b?.intervalMinutes })
            : sentinel24x7.stop();
          return send(res, 200, { sentinel: status });
        }
        if (path === '/api/admin/experiments') return send(res, 201, proposeExperiment(db, b));
      }
      return send(res, 404, { error: 'Route unavailable' });
    } catch (err) { if (!res.headersSent) fail(res, err); }
  });
  server.on('close', () => sentinel24x7.stop());
  return { server, db, securityDb, sentinel24x7 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.on('unhandledRejection', (reason) => {
    console.error('JENAN unhandled rejection (non-fatal):', reason instanceof Error ? reason.message : String(reason));
  });
  const allowCloudBind = process.env.JENAN_ALLOW_CLOUD_BIND === '1';
  const host = process.env.JENAN_BIND_HOST ?? (allowCloudBind ? '0.0.0.0' : '127.0.0.1');
  const allowedHosts = allowCloudBind ? ['127.0.0.1', '::1', '0.0.0.0'] : ['127.0.0.1', '::1'];
  if (!allowedHosts.includes(host)) throw Error('This prototype only permits loopback binding');
  const port = Number(process.env.PORT ?? process.env.JENAN_PORT ?? 4317);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local port');
  const { server, db, securityDb, sentinel24x7 } = createServer();
  if (autoProvisionEnabled(process.env)) {
    try {
      const boot = bootstrapIntelligenceCenter(db, { env: process.env });
      console.log(`JENAN auto-provision: ${boot.newlyManufactured} robot candidate(s) created, ${boot.robotsAfter} total, cost ${boot.productionCostSar} SAR`);
    } catch (error) {
      console.error(`JENAN auto-provision failed (${error?.status ?? error?.name ?? 'error'}); the server continues unprovisioned`);
    }
  }
  const durable = attachDurableState({
    db, securityDb, env: process.env,
    log: (entry) => console.warn('JENAN durable-state:', JSON.stringify(entry)),
  });
  if (durable) {
    console.log('JENAN durable state: encrypted snapshots enabled');
    // The first snapshot is taken right away so a brand-new host is protected before its first idle spin-down.
    void durable.flush();
    let closing = false;
    for (const signal of ['SIGTERM', 'SIGINT']) {
      process.once(signal, async () => {
        if (closing) return;
        closing = true;
        try { await durable.flush(); } catch { /* the previous committed snapshot remains valid */ }
        durable.stop();
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 3000).unref();
      });
    }
  }
  server.listen(port, host, () => {
    console.log(`JENAN INTELLIGENCE WORLD — listening at http://${host}:${port}`);
    if (autoProvisionEnabled(process.env) && process.env.JENAN_SENTINEL_24X7_ENABLED === '1') {
      setTimeout(() => {
        try {
          if (sentinel24x7.overview(1).recentPatrols.length === 0) {
            const patrolActor = {
              id: (process.env.JENAN_INTELLIGENCE_OWNER_USER_ID || 'owner-sovereign').trim(),
              role: 'SUPER_ADMIN',
            };
            void sentinel24x7.runNow(patrolActor).then(() => durable?.flush()).catch(() => {});
          }
        } catch { /* non-fatal */ }
      }, 1500).unref();
    }
  });
}