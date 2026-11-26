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
  executeEngineJob,
  getCentralEngineCatalog,
  listEngineJobs,
  readEngineArtifact,
} from './engines/engine-gateway.mjs';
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
import {GeneticRuntimeError} from './factory/genetic-runtime.mjs';
import {createWorldImmunity} from './security/world-immunity.mjs';
import {createControlAuthority} from './security/control-authority.mjs';
import {openImmunityStore} from './security/immunity-store.mjs';
import {createWorldGatewayAdmission} from './security/gateway-admission.mjs';
import {createOwnerPasswordVault} from './security/owner-password-vault.mjs';
import {EnvelopeError} from './security/crypto-envelope.mjs';
import {
  getOwnerPasswordStatus,
  hasOwnerPasswordConfigured,
  setOwnerPassword,
  verifyOwnerPassword,
} from './security/owner-password.mjs';
import {assertApiPreparationLock, prelaunchReadiness, PrelaunchLockedError} from './readiness/prelaunch.mjs';

const MAX_BODY = 120_000;
const BASE = new URL('../public/index.html', import.meta.url);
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
  const resolveVaultOwnerId = () => {
    if (expectedOwnerUserId && hasOwnerPasswordConfigured(db, expectedOwnerUserId, { env: ownerPasswordEnv })) {
      return expectedOwnerUserId;
    }
    return hasOwnerPasswordConfigured(db, 'owner', { env: ownerPasswordEnv }) ? 'owner' : (expectedOwnerUserId || 'owner');
  };
  const modelFetchImpl = options.modelFetchImpl ?? globalThis.fetch;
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
    const authority=authorityConfig?createControlAuthority(authorityConfig):null;
    immunity = createWorldImmunity(securityDb, {
      ownerUserId,authority,requireVerifiedActors:production,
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
    bootstrapEnvHash: options.ownerPasswordHash ?? process.env.JENAN_INTELLIGENCE_OWNER_PASSWORD_HASH,
    encryptionEnv: options.encryptionEnv ?? process.env,
    maxFailedAttempts: options.ownerPasswordMaxFailedAttempts,
    lockoutMs: options.ownerPasswordLockoutMs,
    clock: options.ownerPasswordClock,
  });
  const html = readFileSync(BASE);
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      if (req.method === 'GET' && path === '/') {
        if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8', 'content-length': html.length,
          'cache-control': 'no-store', 'x-frame-options': 'DENY',
          'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        }); res.end(html); return;
      }
      if (req.method === 'POST' && path === '/api/login') {
        if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
        if (!originAllowed(req)) return send(res, 403, { error: 'Same-origin request required' });
        const body = await requestBody(req);
        const candidate = typeof body.secret === 'string' ? body.secret : '';
        const vaultId = resolveVaultOwnerId();
        let authenticatedOwner = false;
        if (hasOwnerPasswordConfigured(db, vaultId, { env: ownerPasswordEnv })) {
          const check = verifyOwnerPassword(db, { ownerId: vaultId, password: candidate }, { env: ownerPasswordEnv });
          if (check.locked) {
            return send(res, 429, { error: 'Too many failed attempts. Portal temporarily locked.', retryAfter: check.retryAfterSeconds });
          }
          authenticatedOwner = check.verified || safeEqual(candidate, ownerSecret);
        } else {
          authenticatedOwner = safeEqual(candidate, ownerSecret);
        }
        if (!authenticatedOwner) return send(res, 401, { error: 'Invalid credentials' });
        const session = createSession(db, { userId: expectedOwnerUserId || 'owner', role: 'SUPER_ADMIN', email: 'owner@jenanpro.sa' });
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
        return send(res, 200, {
          name: 'JENAN INTELLIGENCE WORLD', version: '0.6.0-central-engines',
          architectureVersion: '2.0.0-secret-world-command',
          source: 'private-local-engine', observedAt: new Date().toISOString(),
          overview: getOverview(db), recentOrders, recentExperiments,
          immunity: immuneSummary,
          factory: privateFactorySnapshot(db, { securityDb }),
          readiness: prelaunchReadiness(),
          pilotTrio,
          creativeStudio,
          academyClassifications,
          academyTaxonomy,
          centralEngines,
          sales: salesSummary,
          orchestration: orchestrationSummary,
          executiveCommand: executiveSummary,
          components: [
            { key: 'bridge', label: 'جسر الطلبات والعوالم', status: 'PROTOTYPE' },
            { key: 'sales', label: 'المبيعات والنمو التجاري والأسعار (zero-PII)', status: 'READY' },
            { key: 'knowledge', label: 'مركز المعلومات الموحد', status: 'LOCAL_ENGINE' },
            { key: 'academy', label: 'الأكاديمية والتدريب والتأهيل', status: 'LOCAL_ENGINE' },
            { key: 'advertising_academy', label: 'مصنّف الأكاديمية التخصصي: التسويق الإعلاني (مناهج + محركات + طباعة)', status: academyClassifications.advertisingMarketingReady ? 'READY' : 'NOT_PROVISIONED' },
            { key: 'factory', label: 'مصنع الروبوتات وإدارة القوى الرقمية', status: 'LOCAL_ENGINE' },
            { key: 'genetics', label: 'المختبر الجيني وتطوير الروبوتات', status: 'LOCAL_PILOT' },
            { key: 'orchestration', label: 'مركز إسناد المهام وإدارة العمليات', status: 'OPERATIONAL' },
            { key: 'documents', label: 'إدارة المعرفة والوثائق والسجلات', status: 'LOCAL_ENGINE' },
            { key: 'immunity', label: 'منظومة المناعة والتشفير والصلاحيات', status: worldGateway ? 'ENFORCED' : 'LOCAL_ENGINE' },
            { key: 'monitoring', label: 'التقييم والمراقبة والتحسين المستمر', status: 'LOCAL_ENGINE' },
            { key: 'creative_studio', label: 'استوديو التصميم والصور والخطوط والطباعة (Creative & Print Studio)', status: 'READY' },
            { key: 'software_engines', label: 'محركات عالم البرمجيات (PDF + Excel/decimal.js + Word + Files/QR)', status: 'READY' },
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
      if (path.startsWith('/api/bridge/owner/engines') || path.startsWith('/api/v1/owner/engines')) {
        const engPath = path.startsWith('/api/v1/owner/engines')
          ? '/api/bridge/owner/engines' + path.slice('/api/v1/owner/engines'.length)
          : path;
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        if (req.method === 'GET' && engPath === '/api/bridge/owner/engines/catalog') {
          return send(res, 200, getCentralEngineCatalog(db, { world: 'owner' }));
        }
        if (req.method === 'GET' && engPath === '/api/bridge/owner/engines/jobs') {
          const eng = url.searchParams.get('engine') || null;
          const lim = Number(url.searchParams.get('limit') || 30);
          return send(res, 200, { jobs: listEngineJobs(db, { world: 'owner', engine: eng, limit: lim }) });
        }
        if (req.method === 'POST' && engPath === '/api/bridge/owner/engines/execute') {
          const b = await requestBody(req, MAX_ENGINE_HTTP_BODY_BYTES);
          const actor = resolvePortalActor(b);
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
          return send(res, result.replayed ? 200 : 201, result);
        }
        const ownerArtifactMatch = engPath.match(/^\/api\/bridge\/owner\/engines\/artifacts\/([^/]+)\/([^/]+)$/);
        if (req.method === 'GET' && ownerArtifactMatch) {
          const fileObj = readEngineArtifact(
            db,
            { world: 'owner', artifactId: ownerArtifactMatch[1], fileName: ownerArtifactMatch[2] },
            { ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}) },
          );
          res.writeHead(200, {
            'content-type': fileObj.mimeType,
            'content-length': fileObj.buffer.length,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
            'x-jenan-sha256': fileObj.sha256,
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
        path.startsWith('/api/bridge/owner/executive/') ||
        path.startsWith('/api/bridge/owner/sales/') ||
        path.startsWith('/api/bridge/owner/orchestration/') ||
        path.startsWith('/api/bridge/owner/factory/')
      ) {
        if (!portalKey) return send(res, 503, { error: 'Owner portal bridge not configured' });
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, portalKey)) return send(res, 401, { error: 'Unauthorized portal' });
        const sub = path.startsWith('/api/bridge/owner/')
          ? '/api/v1/' + path.slice('/api/bridge/owner/'.length)
          : path;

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
          return send(res, 200, setWorldEngineHoldOrQuarantine(db, securityDb, { world: b.world, action: b.action, reason: b.reason }, actor));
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

        // Task Assignment & Orchestration Center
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

        // Academy Full Taxonomy & Dark-Robot Defensive Catalog (Read-Only)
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

        // Factory Multi-World Profiles & Batch Planning
        if (req.method === 'GET' && sub === '/api/v1/factory/profiles') {
          const worldFilter = url.searchParams.get('world') || null;
          const deptFilter = url.searchParams.get('department') || null;
          return send(res, 200, { profiles: listWorldRobotProfiles({ world: worldFilter, department: deptFilter }) });
        }
        if (req.method === 'POST' && sub === '/api/v1/factory/batches/specialized') {
          const b = await requestBody(req);
          const actor = resolvePortalActor(b);
          return send(res, 201, prepareSpecializedWorldBatch(db, b, actor));
        }
        return send(res, 404, { error: 'Route unavailable' });
      }
      if (path.startsWith('/api/bridge/') || path.startsWith('/api/v1/engines/')) {
        const effectivePath = path.startsWith('/api/v1/engines/')
          ? '/api/bridge/engines/' + path.slice('/api/v1/engines/'.length)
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
        if (req.method === 'GET' && effectivePath === '/api/bridge/engines/catalog') {
          const catalog = getCentralEngineCatalog(db, { world });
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
          const result = await executeEngineJob(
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
          if (admitted) worldGateway.assertActive(admitted);
          return send(res, result.replayed ? 200 : 201, result);
        }
        const worldArtifactMatch = effectivePath.match(/^\/api\/bridge\/engines\/artifacts\/([^/]+)\/([^/]+)$/);
        if (req.method === 'GET' && worldArtifactMatch) {
          const fileObj = readEngineArtifact(
            db,
            { world, artifactId: worldArtifactMatch[1], fileName: worldArtifactMatch[2] },
            { ...(engineStorageRoot ? { storageRoot: engineStorageRoot } : {}) },
          );
          if (admitted) worldGateway.assertActive(admitted);
          res.writeHead(200, {
            'content-type': fileObj.mimeType,
            'content-length': fileObj.buffer.length,
            'cache-control': 'private, no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
            'x-jenan-sha256': fileObj.sha256,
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
      if (!path.startsWith('/api/admin/')) return send(res, 404, { error: 'Route unavailable' });
      if (disableLegacyOwnerAuth) return send(res, 404, { error: 'Route unavailable' });
      if (!ownerRoute(req, res, db)) return;
      if (req.method === 'GET' && path === '/api/admin/navigation') return send(res, 200, { businessAdminUrl });
      if (req.method === 'GET' && path === '/api/admin/readiness') return send(res, 200, prelaunchReadiness());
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
        return send(res, 200, getOwnerPasswordStatus(db, resolveVaultOwnerId(), { env: ownerPasswordEnv }));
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
          const resVault = setOwnerPassword(
            db,
            {
              ownerId: resolveVaultOwnerId(),
              password: b.password,
              currentPassword: b.currentPassword,
              requireCurrentPassword: b.requireCurrentPassword === true,
              actor: localOwner,
            },
            { env: ownerPasswordEnv },
          );
          return send(res, 200, resVault);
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
        if (path === '/api/admin/experiments') return send(res, 201, proposeExperiment(db, b));
      }
      return send(res, 404, { error: 'Route unavailable' });
    } catch (err) { if (!res.headersSent) fail(res, err); }
  });
  return { server, db, securityDb };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const host = process.env.JENAN_BIND_HOST ?? '127.0.0.1';
  if (!['127.0.0.1','::1'].includes(host)) throw Error('This prototype only permits loopback binding');
  const port = Number(process.env.JENAN_PORT ?? 4317);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local port');
  const { server } = createServer();
  server.listen(port, host, () => console.log(`JENAN INTELLIGENCE WORLD — private local dashboard at http://${host}:${port}`));
}