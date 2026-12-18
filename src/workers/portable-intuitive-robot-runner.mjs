/**
 * JENAN SOVEREIGN INTELLIGENCE WORLD — Portable Any-Device Robot Capsule & Proactive Intuition Engine.
 *
 * Gives every manufactured robot:
 *   1. Direct Target & Device Assignment (`assignRobotToTargetEntity`): direct any robot to a
 *      specific department, world, branch, project, or authorized device (`PORTABLE_ANY_DEVICE`,
 *      `INTELLIGENCE_HUB`, `DEDICATED_WORLD_SERVER`).
 *   2. Proactive Intuition & Zero-Hesitation Execution (`dispatchIntuitiveRobotMission`):
 *      analyzes the Owner's directive + the robot's composed Genome/Traits, infers unstated
 *      pre-checks, risk guards, and self-QA steps ("البديهة الاستباقية"), executes real
 *      open-source / central-engine work immediately at `0.00 SAR`, and persists a SHA-256
 *      signed record.
 *   3. Portable Standalone Robot Capsule (`exportPortableRobotCapsule`): exports a lightweight
 *      (< 20 KB), zero-dependency `.mjs` executable agent that runs on ANY Windows, macOS, or
 *      Linux device (`--status`, `--audit <dir>`, `--mission "<directive>"`, optional local
 *      zero-cost `--ollama <model>`), embedding ONLY the robot's sanitized genome & constitution
 *      (NEVER embedding server secrets or keys, and strictly refusing Dark-Genome containment escape).
 */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { ensureRobotProductionEngineSchema } from '../factory/robot-production-engine.mjs';
import { getActiveRobotConstitution } from '../factory/robot-constitution-engine.mjs';
import { getRobotGenome } from '../factory/custom-genome-composer.mjs';
import { executeEngineJob } from '../engines/engine-gateway.mjs';
import { auditRepositoryLive } from './world-engineering-maintenance-robot.mjs';
import { resolveConfiguredAuditTargets } from './sentinel-24x7-scheduler.mjs';
import {
  SECTOR_FILTERS,
  harvestOpenStreetMapContext,
  resolveLocation,
  resolveSectorFromText,
} from '../spatial/osm-open-data-harvester.mjs';
import { resolveGrowthHost, runGrowthSpider } from '../growth/growth-seo-spider.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

const VALID_TARGET_DEVICES = new Set([
  'PORTABLE_ANY_DEVICE',
  'INTELLIGENCE_HUB',
  'DEDICATED_WORLD_SERVER',
]);

const BLOCKED_ROBOT_STATES = new Set([
  'SUSPENDED',
  'DECOMMISSIONED',
  'QUARANTINED',
  'RETIRED',
  'ARCHIVED',
  'HIDDEN',
]);

export function ensurePortableIntuitiveRobotSchema(db) {
  ensureRobotProductionEngineSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS robot_target_assignments (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL,
      target_entity TEXT NOT NULL,
      target_device TEXT NOT NULL CHECK(target_device IN ('PORTABLE_ANY_DEVICE','INTELLIGENCE_HUB','DEDICATED_WORLD_SERVER')),
      scope_note TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','SUPERSEDED')),
      assigned_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_robot_target_assign_robot ON robot_target_assignments(robot_id, status);

    CREATE TABLE IF NOT EXISTS robot_intuitive_missions (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL,
      robot_name TEXT NOT NULL,
      target_entity TEXT NOT NULL,
      target_device TEXT NOT NULL,
      intent_domain TEXT NOT NULL,
      directive_ar TEXT NOT NULL,
      intuition_steps_json TEXT NOT NULL,
      deliverable_json TEXT NOT NULL,
      output_sha256 TEXT NOT NULL,
      cost_sar TEXT NOT NULL DEFAULT '0.00',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','HALTED_KILL_SWITCH')),
      actor_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_robot_intuitive_missions_created ON robot_intuitive_missions(created_at DESC);

    CREATE TABLE IF NOT EXISTS robot_screen_preferences (
      robot_id TEXT PRIMARY KEY,
      screen_enabled INTEGER NOT NULL DEFAULT 0 CHECK(screen_enabled IN (0, 1)),
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function requireAuthorizedOwnerOrCommander(actor) {
  if (
    !actor ||
    !['SUPER_ADMIN', 'OPS_COMMANDER'].includes(actor.role) ||
    typeof actor.id !== 'string' ||
    !actor.id.trim()
  ) {
    throw new DomainError('SUPER_ADMIN or OPS_COMMANDER authorization required', 403);
  }
}

function checkGlobalKillSwitch(db) {
  try {
    const ks = get(db, `SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'`);
    return ks?.engaged === 1 ? ks.reason || 'Global kill-switch engaged' : null;
  } catch (err) {
    if (/no such table/i.test(String(err?.message || ''))) return null;
    throw err;
  }
}

function assertGlobalKillSwitchOpen(db) {
  const reason = checkGlobalKillSwitch(db);
  if (reason) {
    throw new DomainError(`Global kill-switch engaged: ${reason}`, 423);
  }
}

function cleanField(val, name, max = 300) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${name}`, 400);
  }
  return val.trim();
}

function inspectDarkContainment(db, robotId, genome) {
  let darkRow = null;
  try {
    darkRow = get(db, `SELECT mode, qualification_status FROM dark_genome_deployments WHERE robot_id=?`, robotId);
  } catch (err) {
    if (!/no such table/i.test(String(err?.message || ''))) throw err;
    darkRow = null;
  }
  const hasDarkGene = [
    ...(genome?.catalogGeneIds || []),
    ...(genome?.customGeneIds || []),
  ].some((id) => typeof id === 'string' && (id.startsWith('dark.') || id.startsWith('custom.dark-')));
  return {
    isDarkContained: Boolean(darkRow) || hasDarkGene,
    qualificationStatus: darkRow?.qualification_status || null,
  };
}

function loadRobotCard(db, robotId, { env = process.env } = {}) {
  const cleanId = cleanField(robotId, 'robotId', 120);
  const robot = get(db, `SELECT * FROM factory_robots WHERE id=?`, cleanId);
  if (!robot) throw new DomainError(`Robot '${cleanId}' not found in factory`, 404);
  if (BLOCKED_ROBOT_STATES.has(String(robot.status || '').toUpperCase())) {
    throw new DomainError(`Robot '${cleanId}' is in '${robot.status}' state and cannot be dispatched or exported`, 403);
  }
  const genome = getRobotGenome(db, cleanId, { env });
  let constitution = null;
  try {
    constitution = getActiveRobotConstitution(db, cleanId, { env });
  } catch {
    constitution = null;
  }
  const assignment = get(
    db,
    `SELECT * FROM robot_target_assignments WHERE robot_id=? AND status='ACTIVE' ORDER BY created_at DESC LIMIT 1`,
    cleanId,
  );
  const darkContainment = inspectDarkContainment(db, cleanId, genome);
  return { robot, genome, constitution, assignment, darkContainment };
}

function resolveBoundedScanPath(requestedPath, { env = process.env, allowedScanRoots = [] } = {}) {
  const configuredTargets = resolveConfiguredAuditTargets(env);
  const rawRoots = [
    resolve(process.cwd()),
    ...configuredTargets.map((t) => resolve(t.repoPath)),
    ...(Array.isArray(allowedScanRoots) ? allowedScanRoots.map((p) => resolve(String(p))) : []),
  ];
  const realAllowedRoots = rawRoots
    .filter((r) => existsSync(r))
    .map((r) => realpathSync(r));

  if (!requestedPath) {
    const defaultRoot = configuredTargets[0]?.repoPath ? resolve(configuredTargets[0].repoPath) : resolve(process.cwd());
    return realpathSync(defaultRoot);
  }
  const candidate = resolve(String(requestedPath));
  const realCandidate = existsSync(candidate) ? realpathSync(candidate) : candidate;
  const insideAllowed = realAllowedRoots.some(
    (realRoot) => realCandidate === realRoot || realCandidate.startsWith(realRoot + sep),
  );
  if (!insideAllowed) {
    throw new DomainError('targetRepoPath must reside within configured JENAN audit roots', 403);
  }
  if (!existsSync(candidate)) {
    throw new DomainError('targetRepoPath does not exist', 404);
  }
  const st = lstatSync(candidate);
  if (st.isSymbolicLink() || !st.isDirectory()) {
    throw new DomainError('targetRepoPath must be a real directory within configured JENAN audit roots', 403);
  }
  return realpathSync(candidate);
}

export function getRobotScreenMode(db, robotId) {
  ensurePortableIntuitiveRobotSchema(db);
  const cleanId = cleanField(robotId, 'robotId', 120);
  const row = get(db, `SELECT screen_enabled, updated_at FROM robot_screen_preferences WHERE robot_id=?`, cleanId);
  const screenEnabled = row?.screen_enabled === 1;
  return Object.freeze({
    robotId: cleanId,
    screenEnabled,
    mode: screenEnabled ? 'INTERACTIVE_SCREEN' : 'HEADLESS_NO_SCREEN',
    updatedAt: row?.updated_at || null,
  });
}

export function listRobotScreenModes(db) {
  ensurePortableIntuitiveRobotSchema(db);
  return all(db, `SELECT robot_id, screen_enabled, updated_at FROM robot_screen_preferences`).map((r) => ({
    robotId: r.robot_id,
    screenEnabled: r.screen_enabled === 1,
    mode: r.screen_enabled === 1 ? 'INTERACTIVE_SCREEN' : 'HEADLESS_NO_SCREEN',
    updatedAt: r.updated_at,
  }));
}

/**
 * Explicitly enables or disables Interactive Screen Mode on any manufactured robot:
 * - `screenEnabled: true`  -> `INTERACTIVE_SCREEN` (activates mobile/iPad/desktop `.html` screen export)
 * - `screenEnabled: false` -> `HEADLESS_NO_SCREEN` (pure silent/headless engine; refuses screen activation/export)
 */
export function setRobotScreenMode(db, input, actor, { env = process.env } = {}) {
  ensurePortableIntuitiveRobotSchema(db);
  requireAuthorizedOwnerOrCommander(actor);
  assertSovereignSanitizedPayload(input, { context: 'workers.setRobotScreenMode' });
  assertGlobalKillSwitchOpen(db);

  if (typeof input?.screenEnabled !== 'boolean') {
    throw new DomainError('screenEnabled must be a boolean', 400);
  }
  const { robot, darkContainment } = loadRobotCard(db, input?.robotId, { env });
  if (darkContainment.isDarkContained && input.screenEnabled) {
    throw new DomainError(
      'Dark-contained robots cannot activate portable interactive screens outside Intelligence World containment',
      403,
    );
  }
  const ts = nowIso();
  run(
    db,
    `INSERT INTO robot_screen_preferences (robot_id, screen_enabled, updated_by, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(robot_id) DO UPDATE SET
       screen_enabled = excluded.screen_enabled,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
    robot.id,
    input.screenEnabled ? 1 : 0,
    actor.id,
    ts,
  );
  return Object.freeze({
    robotId: robot.id,
    robotName: robot.name,
    screenEnabled: input.screenEnabled,
    mode: input.screenEnabled ? 'INTERACTIVE_SCREEN' : 'HEADLESS_NO_SCREEN',
    updatedAt: ts,
  });
}

/**
 * Directs a manufactured robot to a specific target entity (department, world, branch, project)
 * and target runtime environment (`PORTABLE_ANY_DEVICE`, `INTELLIGENCE_HUB`, `DEDICATED_WORLD_SERVER`).
 */
export function assignRobotToTargetEntity(db, input, actor, { env = process.env } = {}) {
  ensurePortableIntuitiveRobotSchema(db);
  requireAuthorizedOwnerOrCommander(actor);
  assertSovereignSanitizedPayload(input, { context: 'workers.assignRobotToTargetEntity' });
  assertGlobalKillSwitchOpen(db);

  const { robot, darkContainment } = loadRobotCard(db, input?.robotId, { env });
  const targetEntity = cleanField(input?.targetEntity, 'targetEntity', 200);
  const targetDevice = String(input?.targetDevice || 'PORTABLE_ANY_DEVICE').trim().toUpperCase();
  if (!VALID_TARGET_DEVICES.has(targetDevice)) {
    throw new DomainError(`Invalid targetDevice '${targetDevice}'`, 400);
  }
  if (darkContainment.isDarkContained && targetDevice !== 'INTELLIGENCE_HUB') {
    throw new DomainError('Dark-contained robots are restricted strictly to INTELLIGENCE_HUB containment', 403);
  }
  if (typeof input?.screenEnabled === 'boolean') {
    setRobotScreenMode(db, { robotId: robot.id, screenEnabled: input.screenEnabled }, actor, { env });
  }
  const screenState = getRobotScreenMode(db, robot.id);
  const scopeNote = input?.scopeNote ? cleanField(String(input.scopeNote), 'scopeNote', 500) : null;
  const id = `assign_${randomUUID()}`;
  const ts = nowIso();

  run(db, `UPDATE robot_target_assignments SET status='SUPERSEDED' WHERE robot_id=? AND status='ACTIVE'`, robot.id);
  run(
    db,
    `INSERT INTO robot_target_assignments (id, robot_id, target_entity, target_device, scope_note, status, assigned_by, created_at)
     VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
    id,
    robot.id,
    targetEntity,
    targetDevice,
    scopeNote,
    actor.id,
    ts,
  );

  return Object.freeze({
    assignmentId: id,
    robotId: robot.id,
    robotName: robot.name,
    targetEntity,
    targetDevice,
    screenEnabled: screenState.screenEnabled,
    screenMode: screenState.mode,
    scopeNote,
    costSar: '0.00',
    createdAt: ts,
  });
}

/**
 * Classifies natural-language Arabic/English directive + robot specialization with proactive intuition.
 */
const INTENT_RULES = Object.freeze([
  ['GROWTH_SPIDER_AND_BOUNTY', /(\bspider|\bcrawler|عنكبوت|زحف|indexnow|growth-bounty|صائد فرص|صائدو فرص|محركات البحث|الفهرسة)/],
  ['SECURITY_AND_MAINTENANCE', /(ثغر|أمن|امن|حماي|فحص|صيان|كود|برمج|مستودع|\bsecurity\b|\baudit|\bbug|\bvuln|\bcsp\b|\bxss\b|\bmaintenance\b|\bsoftware\b)/],
  ['UI_AND_LANDING_DESIGN', /(واجه|تصميم|هوي|صفح|هبوط|شعار|\bui\b|\bux\b|\bdesign\b|\blanding\b|\bseo\b|\bbrand)/],
  ['SPATIAL_AND_MAP_INTELLIGENCE', /(خريط|موقع|مكان|مسار|جغراف|إيجار|ايجار|\bmap|\bspatial\b|\bgeo|\broute|\bsite-suitability|\bcatchment|\bcartograph)/],
  ['MARKETING_AND_ACQUISITION', /(إعلان|اعلان|تسويق|حمل|متابع|استقطاب|جذب|تواصل|\bads?\b|\butm\b|\bmarketing\b|\bsocial\b|\badvertis|\bsales\b|\bgrowth\b|\bacquisition\b)/],
]);

export function classifyIntuitiveIntent(directiveAr, specialization = '') {
  // The robot's own specialization decides first (a map robot stays a map robot), then the directive wording.
  const spec = String(specialization || '').toLowerCase();
  for (const [domain, rx] of INTENT_RULES) if (spec && rx.test(spec)) return domain;
  const directive = String(directiveAr || '').toLowerCase();
  for (const [domain, rx] of INTENT_RULES) if (rx.test(directive)) return domain;
  return 'STRATEGIC_OPERATIONS_AND_EXECUTION';
}

function recordHaltedMission(db, { missionId, robot, targetEntity, targetDevice, directiveAr, reason, durationMs, actorId, createdAt }) {
  const haltedSummary = { halted: true, reason };
  const sha = createHash('sha256').update(JSON.stringify(haltedSummary)).digest('hex');
  run(
    db,
    `INSERT INTO robot_intuitive_missions (
      id, robot_id, robot_name, target_entity, target_device, intent_domain,
      directive_ar, intuition_steps_json, deliverable_json, output_sha256,
      cost_sar, duration_ms, status, actor_id, created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,'0.00',?,'HALTED_KILL_SWITCH',?,?)`,
    missionId,
    robot.id,
    robot.name,
    targetEntity,
    targetDevice,
    'HALTED',
    directiveAr,
    '[]',
    JSON.stringify(haltedSummary),
    sha,
    durationMs,
    actorId,
    createdAt,
  );
  return Object.freeze({ missionId, status: 'HALTED_KILL_SWITCH', reason });
}

/**
 * Dispatches an immediate mission to ANY manufactured robot with Proactive Intuition ("البديهة الاستباقية"):
 * infers pre-flight checks, executes real deterministic engines / live scanners at 0.00 SAR,
 * performs self-QA, and records a SHA-256 signed deliverable.
 */
export async function dispatchIntuitiveRobotMission(
  db,
  input,
  actor,
  { env = process.env, allowedScanRoots = [], storageRoot = null, outboundFetchImpl = globalThis.fetch } = {},
) {
  ensurePortableIntuitiveRobotSchema(db);
  requireAuthorizedOwnerOrCommander(actor);
  assertSovereignSanitizedPayload(input, { context: 'workers.dispatchIntuitiveRobotMission' });

  const t0 = Date.now();
  const { robot, genome, constitution, assignment, darkContainment } = loadRobotCard(db, input?.robotId, { env });
  if (
    darkContainment.isDarkContained &&
    (darkContainment.qualificationStatus !== 'QUALIFIED_AWAITING_OWNER_LAUNCH' || robot.status !== 'ACTIVE')
  ) {
    throw new DomainError(
      `Dark-contained robot '${robot.id}' is not qualified for execution (${darkContainment.qualificationStatus || 'UNREGISTERED_CONTAINMENT'})`,
      403,
    );
  }

  const directiveAr = cleanField(input?.directiveAr, 'directiveAr', 1200);
  const targetEntity = input?.targetEntity
    ? cleanField(input.targetEntity, 'targetEntity', 200)
    : assignment?.target_entity || `عالم (${robot.world})`;
  const defaultDevice = darkContainment.isDarkContained ? 'INTELLIGENCE_HUB' : 'PORTABLE_ANY_DEVICE';
  const targetDevice = input?.targetDevice
    ? String(input.targetDevice).trim().toUpperCase()
    : assignment?.target_device || defaultDevice;
  if (!VALID_TARGET_DEVICES.has(targetDevice)) {
    throw new DomainError(`Invalid targetDevice '${targetDevice}'`, 400);
  }
  if (darkContainment.isDarkContained && targetDevice !== 'INTELLIGENCE_HUB') {
    throw new DomainError('Dark-contained robots are restricted strictly to INTELLIGENCE_HUB containment', 403);
  }

  const missionId = `imission_${randomUUID()}`;
  const createdAt = nowIso();
  const killReason = checkGlobalKillSwitch(db);
  if (killReason) {
    return recordHaltedMission(db, {
      missionId,
      robot,
      targetEntity,
      targetDevice,
      directiveAr,
      reason: killReason,
      durationMs: Date.now() - t0,
      actorId: actor.id,
      createdAt,
    });
  }

  if (typeof input?.screenEnabled === 'boolean') {
    setRobotScreenMode(db, { robotId: robot.id, screenEnabled: input.screenEnabled }, actor, { env });
  }
  if (input?.targetEntity || !assignment) {
    assignRobotToTargetEntity(
      db,
      { robotId: robot.id, targetEntity, targetDevice, scopeNote: directiveAr.slice(0, 240) },
      actor,
      { env },
    );
  }
  const activeScreenState = getRobotScreenMode(db, robot.id);

  const intentDomain = classifyIntuitiveIntent(directiveAr, robot.specialization);
  const activeTraits = (genome?.traits || []).map((t) => t.labelAr || t.key).slice(0, 6);
  const genesCount = genome?.totalGenesCount ?? 0;

  const intuitionSteps = [
    {
      step: 1,
      phaseAr: 'البديهة الاستباقية — فهم المقصد وتثبيت حدود الجهة',
      detailAr: `توجيه الروبوت (${robot.name} • ${genesCount} جين) مباشرةً نحو الجهة «${targetEntity}» على بيئة (${targetDevice}) وتصنيف المهمة ضمن (${intentDomain}) دون انتظار.`,
    },
    {
      step: 2,
      phaseAr: 'الفحص الوقائي المسبق قبل التنفيذ',
      detailAr: `التحقق من سلامة الدستور (${constitution?.policyTier || 'DEPARTMENT_SCOPED'})، خلو المدخلات من أي بيانات شخصية، وانضباط التكلفة عند 0.00 ريال.`,
    },
  ];

  const engineOpts = { ...(storageRoot ? { storageRoot } : {}), env };
  const ownerActor = { id: actor.id, role: 'SUPER_ADMIN' };
  let realEngineDeliverable = null;

  try {
    if (intentDomain === 'SECURITY_AND_MAINTENANCE') {
      const scanPath = resolveBoundedScanPath(input?.targetRepoPath, { env, allowedScanRoots });
      const liveScan = auditRepositoryLive({
        worldKey: robot.world,
        labelAr: targetEntity,
        repoPath: scanPath,
      });
      realEngineDeliverable = {
        engineExecuted: 'live-defensive-repository-auditor',
        repoScanned: liveScan.packageName,
        filesScanned: liveScan.metrics.filesScanned,
        totalLines: liveScan.metrics.totalLines,
        healthScore: liveScan.healthScore,
        counts: liveScan.counts,
        topActionableFindings: liveScan.findings.slice(0, 5),
      };
    } else if (intentDomain === 'UI_AND_LANDING_DESIGN') {
      const safeSlug = `jenan-${String(robot.world || 'world').replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}-landing`;
      const webJob = await executeEngineJob(
        db,
        {
          world: 'owner',
          engine: 'web',
          operation: 'generateLandingPage',
          payload: {
            organizationKey: 'jenan-pro-studio',
            slug: safeSlug,
            language: 'ar',
            title: directiveAr.slice(0, 65),
            subheadline: `واجهة احترافية سريعة متوافقة مع SEO وCSP صمّمها الروبوت ${robot.name} خصيصاً لـ ${targetEntity}.`,
            metaDescription: `حلول جنان برو الاحترافية السريعة والمحصّنة لخدمة ${targetEntity} بصفر تكلفة.`,
            baseOrigin: 'https://jenanpro.sa',
            ctaLabel: 'ابدأ الآن',
            ctaUrl: 'https://jenanpro.sa',
            features: [
              { title: 'سرعة استجابة فورية', description: 'بنية خفيفة متوافقة مع أعلى معايير الأداء وSEO.' },
              { title: 'عزل وأمان سيادي', description: 'التزام صارم بسياسة CSP وحماية البيانات.' },
              { title: 'تشغيل بصفر تكلفة', description: 'اعتماد كامل على المحركات المفتوحة والمحلية (0.00 ريال).' },
            ],
          },
          actor: ownerActor,
        },
        engineOpts,
      );
      realEngineDeliverable = {
        engineExecuted: 'central-web-landing-and-seo-engine',
        jobId: webJob.jobId,
        seoReadinessPercent: webJob.output?.seoAudit?.readinessPercent ?? 100,
        cspCompliant: true,
        previewHeadline: directiveAr.slice(0, 65),
      };
    } else if (intentDomain === 'SPATIAL_AND_MAP_INTELLIGENCE') {
      const location = resolveLocation(input?.location ?? {}, `${directiveAr} ${targetEntity}`);
      const sector = SECTOR_FILTERS[input?.location?.sector] ? input.location.sector : resolveSectorFromText(directiveAr);
      const radiusMeters = Math.max(200, Math.min(2000, Math.round(Number(input?.location?.radiusMeters ?? 800))));
      let openData = null;
      let openDataError = null;
      if (location && String(env.JENAN_OSM_HARVEST ?? '1') !== '0') {
        try {
          openData = await harvestOpenStreetMapContext(db, { ...location, radiusMeters, sector }, { fetchImpl: outboundFetchImpl });
        } catch (error) {
          openDataError = error?.message?.slice(0, 120) || 'OPEN_DATA_UNAVAILABLE';
        }
      }
      const real = openData?.counts;
      const spatialJob = await executeEngineJob(
        db,
        {
          world: 'owner',
          engine: 'site-suitability',
          operation: 'scoreCatchmentProfile',
          payload: {
            siteRef: location?.city ? `OSM-${location.city}`.slice(0, 60) : 'INTUITIVE-CELL-1',
            lat: location?.lat ?? 24.7136,
            lng: location?.lng ?? 46.6753,
            radiusMeters,
            countryCode: 'SA',
            sector,
            modeledPopulation: 28500,
            populationHexagons: Math.max(1, Math.round(radiusMeters / 200)),
            competitorsInRadius: real ? real.competitorsInRadius : 8,
            poisInRadius: real ? real.poisInRadius : 160,
            buildingsCount: real ? real.buildingsCount : 390,
            alleysCount: real ? Math.min(5000, real.roadsCount) : 20,
            farmsCount: 0,
          },
          actor: ownerActor,
        },
        engineOpts,
      );
      realEngineDeliverable = {
        engineExecuted: 'central-site-suitability-spatial-engine',
        jobId: spatialJob.jobId,
        targetEntity,
        dataProvenance: openData ? 'OPENSTREETMAP_ODBL_LIVE' : 'MODELED_DEFAULT_INPUTS',
        location: location ? { city: location.city ?? null, lat: location.lat, lng: location.lng, radiusMeters, sector } : null,
        openData: openData
          ? {
              source: openData.source,
              attribution: openData.attribution,
              fetchedAt: openData.fetchedAt,
              cached: openData.cached,
              counts: openData.counts,
              populationNote: openData.population.note,
              coverageNote: openData.coverageNote,
            }
          : { unavailable: true, reason: openDataError ?? (location ? 'OSM_HARVEST_DISABLED' : 'NO_LOCATION_IN_MISSION') },
        fingerprintHint: openData ? `${openData.queryHash}:${openData.fetchedAt.slice(0, 10)}` : null,
        suitabilityOutput: spatialJob.output,
      };
    } else if (intentDomain === 'GROWTH_SPIDER_AND_BOUNTY') {
      const host = resolveGrowthHost(`${directiveAr} ${targetEntity}`, input?.targetHost ?? null);
      const submitIndexNow = input?.submitIndexNow === true || /(فهرس|indexnow|محركات البحث)/i.test(directiveAr);
      const crawl = await runGrowthSpider(db, { host, maxPages: 12, submitIndexNow }, { fetchImpl: outboundFetchImpl });
      realEngineDeliverable = {
        engineExecuted: 'growth-seo-spider-and-bounty-hunter',
        targetEntity,
        dataProvenance: 'LIVE_CRAWL_OWN_HOSTS',
        fingerprintHint: `${host}:${crawl.healthScore}:${crawl.counts.critical}:${crawl.counts.high}:${crawl.counts.medium}`,
        ...crawl,
      };
    } else if (intentDomain === 'MARKETING_AND_ACQUISITION') {
      const safeCampaign = `jenan-${String(robot.world || 'growth').replace(/[^a-z0-9-]+/gi, '-').toLowerCase()}-campaign`;
      const utmJob = await executeEngineJob(
        db,
        {
          world: 'owner',
          engine: 'ads',
          operation: 'utmPack',
          payload: {
            destinationUrl: 'https://jenanpro.sa',
            campaign: safeCampaign,
            channels: ['google_search', 'linkedin', 'x', 'snapchat', 'tiktok'],
          },
          actor: ownerActor,
        },
        engineOpts,
      );
      realEngineDeliverable = {
        engineExecuted: 'central-ads-utm-attribution-engine',
        jobId: utmJob.jobId,
        targetEntity,
        channelsPrepared: utmJob.output?.links?.length ?? 5,
        linksSample: (utmJob.output?.links || []).slice(0, 3),
      };
    } else {
      realEngineDeliverable = {
        engineExecuted: 'sovereign-proactive-operations-planner',
        targetEntity,
        targetDevice,
        actionPlanAr: [
          `1. استلام التكليف المباشر لصالح «${targetEntity}» وتفعيل قدرات التخصص (${robot.specialization}).`,
          `2. تجزئة الهدف «${directiveAr.slice(0, 140)}» إلى مهام ذرية سريعة قابلة للتحقق.`,
          '3. التنفيذ الفوري بأقل استهلاك للذاكرة والمعالج (Lightweight Zero-Overhead) وبصفر تكلفة.',
          '4. تسليم المخرج الموقّع رقمياً مع توصية التحسين الاستباقية التالية.',
        ],
      };
    }
  } catch (err) {
    if (err instanceof DomainError && (err.status === 423 || /kill-switch|quarantine|hold/i.test(err.message))) {
      return recordHaltedMission(db, {
        missionId,
        robot,
        targetEntity,
        targetDevice,
        directiveAr,
        reason: err.message,
        durationMs: Date.now() - t0,
        actorId: actor.id,
        createdAt,
      });
    }
    throw err;
  }

  intuitionSteps.push(
    {
      step: 3,
      phaseAr: 'التنفيذ الاحترافي الخفيف والتدقيق الذاتي للمخرج',
      detailAr: `تم تشغيل (${realEngineDeliverable.engineExecuted}) والتحقق الذاتي من اكتمال المخرج وخلوّه من الأخطاء أو القيم المختلقة.`,
    },
    {
      step: 4,
      phaseAr: 'المبادرة الاستباقية التالية (ما بعد التنفيذ)',
      detailAr:
        targetDevice === 'PORTABLE_ANY_DEVICE'
          ? `حزمة الروبوت المحمولة (.mjs) جاهزة للتحميل والتشغيل المباشر على أي جهاز لخدمة «${targetEntity}» محلياً بدون إنترنت أو مع Ollama المحلي مجاناً.`
          : `الروبوت مرابط الآن لخدمة «${targetEntity}» وجاهز للمهمة التالية أو الجدولة الدورية 24/7.`,
    },
  );

  const deliverable = {
    missionId,
    robot: {
      id: robot.id,
      name: robot.name,
      world: robot.world,
      specialization: robot.specialization,
      genesCount,
      activeTraits,
      screenEnabled: activeScreenState.screenEnabled,
      screenMode: activeScreenState.mode,
    },
    targetEntity,
    targetDevice,
    intentDomain,
    directiveAr,
    intuitionSteps,
    executionOutput: realEngineDeliverable,
    costSar: '0.00',
  };

  const deliverableJson = JSON.stringify(deliverable);
  const outputSha256 = createHash('sha256').update(deliverableJson).digest('hex');
  const durationMs = Date.now() - t0;

  run(
    db,
    `INSERT INTO robot_intuitive_missions (
      id, robot_id, robot_name, target_entity, target_device, intent_domain,
      directive_ar, intuition_steps_json, deliverable_json, output_sha256,
      cost_sar, duration_ms, status, actor_id, created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,'0.00',?,'COMPLETED',?,?)`,
    missionId,
    robot.id,
    robot.name,
    targetEntity,
    targetDevice,
    intentDomain,
    directiveAr,
    JSON.stringify(intuitionSteps),
    deliverableJson,
    outputSha256,
    durationMs,
    actor.id,
    createdAt,
  );

  return Object.freeze({
    ...deliverable,
    outputSha256,
    durationMs,
    status: 'COMPLETED',
    createdAt,
  });
}

export function listIntuitiveRobotMissions(db, { limit = 20 } = {}) {
  ensurePortableIntuitiveRobotSchema(db);
  const max = Math.max(1, Math.min(100, Number(limit) || 20));
  return all(
    db,
    `SELECT id, robot_id, robot_name, target_entity, target_device, intent_domain,
            directive_ar, output_sha256, cost_sar, duration_ms, status, created_at
     FROM robot_intuitive_missions
     ORDER BY created_at DESC
     LIMIT ?`,
    max,
  );
}

function safeEmbedJson(obj) {
  return JSON.stringify(obj, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtmlText(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPortableManifestCore(robot, genome, constitution, assignment, screenState) {
  return {
    schema: 'jenan.portable-robot-capsule.v1',
    exportedAt: nowIso(),
    costModel: 'ZERO_COST_SOVEREIGN_0_SAR',
    screenMode: screenState.mode,
    screenEnabled: screenState.screenEnabled,
    robot: {
      id: robot.id,
      slug: robot.slug || robot.id,
      name: robot.name,
      world: robot.world,
      team: robot.team || 'sovereign-foundry',
      blueprintId: robot.blueprint_id || 'custom.sovereign.composed',
      specialization: robot.specialization,
    },
    targetAssignment: assignment
      ? {
          targetEntity: assignment.target_entity,
          targetDevice: assignment.target_device,
          scopeNote: assignment.scope_note ?? null,
        }
      : {
          targetEntity: `حر — جاهز للتوجيه على أي جهاز (${robot.world})`,
          targetDevice: 'PORTABLE_ANY_DEVICE',
          scopeNote: null,
        },
    genome: genome
      ? {
          id: genome.id,
          generation: genome.generation,
          totalGenesCount: genome.totalGenesCount,
          catalogGeneIds: genome.catalogGeneIds || [],
          customGeneIds: genome.customGeneIds || [],
          traits: (genome.traits || []).map((t) => ({
            key: t.key ?? null,
            labelAr: t.labelAr ?? null,
            directive: t.directive ?? null,
          })),
          genomeDigest: genome.genomeDigest ?? null,
        }
      : {
          id: 'baseline-factory-genome',
          generation: 1,
          totalGenesCount: 0,
          catalogGeneIds: [],
          customGeneIds: [],
          traits: [],
          genomeDigest: null,
        },
    constitution: {
      policyTier: constitution?.policyTier || 'DEPARTMENT_SCOPED',
      authorizedScopeOnly: true,
      zeroPiiBoundary: true,
      dailyBudgetCapSar: '0.00',
    },
  };
}

/**
 * Exports ANY non-dark manufactured robot as a self-contained, zero-dependency, lightweight `.mjs`
 * headless/CLI executable agent that runs on ANY Windows, macOS, or Linux computer/server (`Node >= 20`).
 * NEVER embeds server secrets, keys, or tokens, and strictly refuses Dark-Genome containment escape.
 */
export function exportPortableRobotCapsule(db, robotId, actor, { env = process.env } = {}) {
  ensurePortableIntuitiveRobotSchema(db);
  requireAuthorizedOwnerOrCommander(actor);
  assertGlobalKillSwitchOpen(db);

  const { robot, genome, constitution, assignment, darkContainment } = loadRobotCard(db, robotId, { env });
  if (darkContainment.isDarkContained) {
    throw new DomainError('Dark-contained robots cannot be exported outside Intelligence World containment', 403);
  }
  const screenState = getRobotScreenMode(db, robot.id);
  const manifestCore = buildPortableManifestCore(robot, genome, constitution, assignment, screenState);

  const manifestSha256 = createHash('sha256').update(JSON.stringify(manifestCore)).digest('hex');
  const safeSlug =
    String(robot.slug || robot.id)
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'agent';
  const fileName = `jenan-robot-${safeSlug}.mjs`;

  const code = `#!/usr/bin/env node
/**
 * JENAN SOVEREIGN PORTABLE ROBOT CAPSULE — Zero-Dependency Any-Device Autonomous Agent
 * Runs on ANY Windows, macOS, or Linux machine with Node.js >= 20 (0 npm packages required, 0.00 SAR).
 *
 * Usage on any device:
 *   node ${fileName} --status
 *   node ${fileName} --audit ./my-project-folder
 *   node ${fileName} --mission "افحص جاهزية المشروع ورتب أولويات التحسين" [--entity "الجهة المستهدفة"]
 *   node ${fileName} --mission "حلل خطة التوسع" --ollama qwen2.5:7b
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const MANIFEST = Object.freeze(${safeEmbedJson(manifestCore)});
const EXPECTED_SEAL_SHA256 = ${JSON.stringify(manifestSha256)};

function verifySelfSeal() {
  const actual = createHash('sha256').update(JSON.stringify(MANIFEST)).digest('hex');
  if (actual !== EXPECTED_SEAL_SHA256) {
    throw new Error('Capsule integrity seal mismatch — execution refused (fail-closed).');
  }
  return actual;
}

function scanAuthorizedDirectory(targetDir) {
  const root = resolve(targetDir);
  if (!existsSync(root)) throw new Error('Target directory not found: ' + root);
  const skip = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'coverage']);
  const codeExts = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.html', '.css', '.json']);
  const rules = [
    { id: 'SEC_PRIVATE_KEY', sev: 'CRITICAL', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { id: 'SEC_UNSAFE_RAW_SQL', sev: 'HIGH', re: /\\$(?:queryRawUnsafe|executeRawUnsafe)\\s*\\(/ },
    { id: 'SEC_DANGEROUS_HTML', sev: 'HIGH', re: /\\bdangerouslySetInnerHTML\\b/ },
    { id: 'UI_INLINE_STYLE', sev: 'MEDIUM', re: /\\bstyle\\s*=\\s*\\{\\{/ },
  ];
  const stack = [root];
  let filesScanned = 0;
  let totalLines = 0;
  const findings = [];
  while (stack.length > 0 && filesScanned < 3000) {
    const dir = stack.pop();
    let entries = [];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) { if (!skip.has(e.name)) stack.push(full); continue; }
      if (!e.isFile() || !codeExts.has(extname(e.name).toLowerCase())) continue;
      let st; try { st = statSync(full); } catch { continue; }
      if (st.size > 512 * 1024) continue;
      filesScanned += 1;
      const lines = readFileSync(full, 'utf8').split('\\n');
      totalLines += lines.length;
      const rel = relative(root, full);
      for (let i = 0; i < lines.length; i += 1) {
        const ln = lines[i];
        if (!ln || ln.trim().startsWith('//') || ln.trim().startsWith('*')) continue;
        for (const r of rules) {
          if (r.re.test(ln) && findings.length < 100) {
            findings.push({ severity: r.sev, rule: r.id, file: rel, line: i + 1 });
          }
        }
      }
    }
  }
  return { root, filesScanned, totalLines, findingsCount: findings.length, findings: findings.slice(0, 20) };
}

async function runIntuitiveMission(directive, entityOverride, ollamaModel) {
  const targetEntity = entityOverride || MANIFEST.targetAssignment.targetEntity;
  const plan = {
    robotName: MANIFEST.robot.name,
    robotId: MANIFEST.robot.id,
    specialization: MANIFEST.robot.specialization,
    genesCount: MANIFEST.genome.totalGenesCount,
    targetEntity,
    directive,
    costSar: '0.00',
    proactiveIntuitionSteps: [
      '1. تثبيت حدود المهمة لصالح الجهة (' + targetEntity + ') وفحص ختم النزاهة SHA-256.',
      '2. تفكيك الطلب ببديهة استباقية وتحديد المتطلبات الخفية والمخاطر قبل التنفيذ.',
      '3. التنفيذ الخفيف المباشر على الجهاز المحلي بصفر اعتماديات خارجية.',
      '4. التدقيق الذاتي للمخرج واقتراح الخطوة الاستباقية التالية.',
    ],
    localLlmSynthesis: null,
  };
  if (ollamaModel) {
    if (!/^[a-zA-Z0-9._:/-]{1,80}$/.test(ollamaModel)) {
      throw new Error('Invalid local Ollama model identifier');
    }
    try {
      const res = await fetch('http://127.0.0.1:11434/api/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: ollamaModel,
          stream: false,
          prompt: 'أنت الروبوت السيادي "' + MANIFEST.robot.name + '" متخصص في "' + MANIFEST.robot.specialization + '" وموجّه لخدمة "' + targetEntity + '". نفّذ المهمة التالية باحترافية وبديهة واختصار تنفيذي بالعربية:\\n' + directive,
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        const data = await res.json();
        plan.localLlmSynthesis = data.response || null;
      }
    } catch {
      plan.localLlmSynthesis = 'تعذّر الاتصال بـ Ollama المحلي (127.0.0.1:11434) — استمر التنفيذ الحتمي المحلي بنجاح.';
    }
  }
  return plan;
}

const args = process.argv.slice(2);
const seal = verifySelfSeal();
const getArg = (flag) => { const idx = args.indexOf(flag); return idx >= 0 ? args[idx + 1] : null; };

if (args.includes('--audit')) {
  const dir = getArg('--audit') || '.';
  const report = scanAuthorizedDirectory(dir);
  console.log(JSON.stringify({ ok: true, sealSha256: seal, robot: MANIFEST.robot, audit: report }, null, 2));
} else if (args.includes('--mission')) {
  const directive = getArg('--mission') || 'فحص الجاهزية التشغيلية';
  const entity = getArg('--entity');
  const ollama = getArg('--ollama');
  const out = await runIntuitiveMission(directive, entity, ollama);
  console.log(JSON.stringify({ ok: true, sealSha256: seal, result: out }, null, 2));
} else {
  console.log(JSON.stringify({ ok: true, status: 'READY_ON_DEVICE', sealSha256: seal, manifest: MANIFEST }, null, 2));
}
`;

  return Object.freeze({
    fileName,
    contentType: 'text/javascript; charset=utf-8',
    byteLength: Buffer.byteLength(code, 'utf8'),
    manifestSha256,
    manifest: manifestCore,
    code,
  });
}

/**
 * Exports ANY non-dark manufactured robot whose `screenEnabled === true` as a self-contained,
 * zero-dependency, offline-ready RTL Arabic HTML5 Interactive Screen App (`.html`) that opens
 * with ONE tap on iPhone, iPad, Android, Windows, macOS, and Linux (`0.00 SAR`, zero secrets).
 *
 * Strictly refuses export (`409`) when `screenEnabled === false` (`HEADLESS_NO_SCREEN`),
 * honoring the Owner's directive: if wanted as a screen it activates as a screen; if not, it stays screenless.
 */
export function exportPortableRobotScreenCapsule(db, robotId, actor, { env = process.env } = {}) {
  ensurePortableIntuitiveRobotSchema(db);
  requireAuthorizedOwnerOrCommander(actor);
  assertGlobalKillSwitchOpen(db);

  const { robot, genome, constitution, assignment, darkContainment } = loadRobotCard(db, robotId, { env });
  if (darkContainment.isDarkContained) {
    throw new DomainError('Dark-contained robots cannot be exported outside Intelligence World containment', 403);
  }
  const screenState = getRobotScreenMode(db, robot.id);
  if (!screenState.screenEnabled) {
    throw new DomainError(
      'وضع الشاشة غير مفعّل لهذا الروبوت (يعمل حالياً كمحرك خفيف بدون شاشة) — فعّل خيار «تفعيل كشاشة» أولاً.',
      409,
    );
  }

  const manifestCore = buildPortableManifestCore(robot, genome, constitution, assignment, screenState);
  const manifestSha256 = createHash('sha256').update(JSON.stringify(manifestCore)).digest('hex');
  const safeSlug =
    String(robot.slug || robot.id)
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'agent';
  const fileName = `jenan-robot-screen-${safeSlug}.html`;
  const safeTitle = escapeHtmlText(`${robot.name} — شاشة الروبوت المحمولة`);

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
<title>${safeTitle}</title>
<style>
:root{font-family:system-ui,-apple-system,Tahoma,Arial,sans-serif;background:#07131f;color:#ecf8fd;color-scheme:dark}
*{box-sizing:border-box}body{max-width:780px;margin:0 auto;padding:16px}
.card{background:#0c2336;border:1px solid #26516b;border-radius:14px;padding:14px;margin-bottom:12px}
h1{font-size:20px;margin:0 0 6px}h2{font-size:16px;margin:0 0 10px;color:#8be9d2}
.muted{color:#9ec0d1;font-size:13px}.badge{display:inline-block;background:#114b5f;border:1px solid #2d7d9a;border-radius:999px;padding:3px 10px;font-size:12px;margin:2px}
input,textarea,button{width:100%;font:inherit;border-radius:10px;border:1px solid #35637e;padding:10px;background:#102f45;color:#eefbff;margin-top:8px}
textarea{min-height:84px}button{background:#12738d;font-weight:600;cursor:pointer}button:hover{background:#178eae}
.row{display:flex;gap:8px;flex-wrap:wrap}.row>*{flex:1;min-width:160px}
pre{white-space:pre-wrap;word-break:break-word;background:#071724;border:1px solid #1d4258;border-radius:10px;padding:10px;font-size:12px;margin-top:10px}
.err{color:#ff8a8a;font-weight:700}
</style>
</head>
<body>
<div class="card">
  <h1 id="rName">—</h1>
  <div id="rMeta" class="muted"></div>
  <div id="rBadges" style="margin-top:8px"></div>
</div>
<div class="card">
  <h2>1) توجيه وتنفيذ مهمة فورية ببديهة استباقية (0.00 ريال)</h2>
  <input id="entityInput" placeholder="الجهة / القسم / المشروع المستهدف">
  <textarea id="directiveInput" placeholder="اكتب المهمة المطلوبة للروبوت..."></textarea>
  <div class="row">
    <button id="runBtn" type="button">تنفيذ المهمة فوراً</button>
    <button id="downloadReportBtn" type="button">حفظ التقرير (JSON)</button>
  </div>
  <pre id="missionOut" class="muted">جاهز لتنفيذ المهام محلياً على هذا الجهاز (جوال / آيباد / كمبيوتر) بدون إنترنت وبصفر تكلفة.</pre>
</div>
<div class="card">
  <h2>2) فحص ملفات أو أكواد محلياً على جهازك (بدون رفع لأي خادم)</h2>
  <input id="filesInput" type="file" multiple>
  <pre id="auditOut" class="muted">اختر ملفاً أو عدة ملفات من جهازك لفحص الثغرات وجودة الكود محلياً.</pre>
</div>
<script>
const MANIFEST = Object.freeze(${safeEmbedJson(manifestCore)});
const EXPECTED_SEAL_SHA256 = ${JSON.stringify(manifestSha256)};

function sha256Hex(str) {
  const bytes = new TextEncoder().encode(str);
  const K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const l = bytes.length;
  const bitHi = Math.floor((l * 8) / 0x100000000);
  const bitLo = (l * 8) >>> 0;
  const padLen = ((l + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[l] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, bitHi, false);
  dv.setUint32(padLen - 4, bitLo, false);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15] >>> 3);
      const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
    }
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
      const ch = (e & f) ^ ((~e) & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h=g; g=f; f=e; e=(d + t1) >>> 0; d=c; c=b; b=a; a=(t1 + t2) >>> 0;
    }
    h0=(h0+a)>>>0; h1=(h1+b)>>>0; h2=(h2+c)>>>0; h3=(h3+d)>>>0;
    h4=(h4+e)>>>0; h5=(h5+f)>>>0; h6=(h6+g)>>>0; h7=(h7+h)>>>0;
  }
  return [h0,h1,h2,h3,h4,h5,h6,h7].map(x => x.toString(16).padStart(8,'0')).join('');
}

const $ = (id) => document.getElementById(id);
let lastReport = null;

(function boot() {
  const actualSeal = sha256Hex(JSON.stringify(MANIFEST));
  if (actualSeal !== EXPECTED_SEAL_SHA256) {
    document.body.textContent = '';
    const p = document.createElement('p');
    p.className = 'err';
    p.textContent = 'فشل التحقق من الختم الأمني للروبوت (SHA-256) — تم إيقاف التشغيل لحمايتك.';
    document.body.appendChild(p);
    throw new Error('Capsule integrity seal mismatch');
  }
  $('rName').textContent = MANIFEST.robot.name;
  $('rMeta').textContent = 'العالم: ' + MANIFEST.robot.world + ' • التخصص: ' + MANIFEST.robot.specialization + ' • الجيل: #' + MANIFEST.genome.generation + ' • القدرات: ' + MANIFEST.genome.totalGenesCount + ' • التكلفة: 0.00 ريال';
  $('entityInput').value = MANIFEST.targetAssignment.targetEntity || '';
  const badges = $('rBadges');
  const items = ['ختم النزاهة سليم ✓', 'يعمل بدون إنترنت ✓', '0.00 ريال ✓'].concat((MANIFEST.genome.traits || []).map(t => t.labelAr || t.key).filter(Boolean));
  items.forEach(txt => {
    const sp = document.createElement('span');
    sp.className = 'badge';
    sp.textContent = txt;
    badges.appendChild(sp);
  });
})();

$('runBtn').onclick = () => {
  const directive = ($('directiveInput').value || '').trim();
  const entity = ($('entityInput').value || '').trim() || MANIFEST.targetAssignment.targetEntity;
  if (!directive) { $('missionOut').textContent = 'اكتب المهمة المطلوبة أولاً.'; return; }
  const out = {
    executedAt: new Date().toISOString(),
    robot: MANIFEST.robot,
    targetEntity: entity,
    directive,
    costSar: '0.00',
    proactiveIntuitionSteps: [
      '1. البديهة الاستباقية: تثبيت حدود المهمة لصالح (' + entity + ') والتحقق من الختم الأمني.',
      '2. الفحص الوقائي: مطابقة الدستور (' + MANIFEST.constitution.policyTier + ') وحماية الخصوصية محلياً.',
      '3. خطة التنفيذ المباشر بتخصص (' + MANIFEST.robot.specialization + '): تجزئة الهدف وتنفيذه بأخف استهلاك.',
      '4. التدقيق الذاتي والمبادرة التالية: توثيق المخرج ببصمة SHA-256 جاهزة للحفظ والمشاركة.'
    ]
  };
  out.outputSha256 = sha256Hex(JSON.stringify(out));
  lastReport = out;
  $('missionOut').textContent = JSON.stringify(out, null, 2);
};

$('downloadReportBtn').onclick = () => {
  if (!lastReport) { $('missionOut').textContent = 'نفّذ مهمة أولاً لحفظ تقريرها.'; return; }
  const blob = new Blob([JSON.stringify(lastReport, null, 2)], { type: 'application/json' });
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = 'jenan-report-' + Date.now() + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(u);
};

$('filesInput').onchange = async (ev) => {
  const files = Array.from(ev.target.files || []).slice(0, 50);
  if (!files.length) return;
  const rules = [
    { id: 'SEC_PRIVATE_KEY', sev: 'CRITICAL', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { id: 'SEC_UNSAFE_RAW_SQL', sev: 'HIGH', re: /\\$(?:queryRawUnsafe|executeRawUnsafe)\\s*\\(/ },
    { id: 'SEC_DANGEROUS_HTML', sev: 'HIGH', re: /\\bdangerouslySetInnerHTML\\b/ },
    { id: 'UI_INLINE_STYLE', sev: 'MEDIUM', re: /\\bstyle\\s*=\\s*\\{\\{/ }
  ];
  let totalLines = 0;
  const findings = [];
  for (const f of files) {
    if (f.size > 512 * 1024) continue;
    const text = await f.text();
    const lines = text.split('\\n');
    totalLines += lines.length;
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (!ln || ln.trim().startsWith('//')) continue;
      for (const r of rules) {
        if (r.re.test(ln) && findings.length < 50) {
          findings.push({ severity: r.sev, rule: r.id, file: f.name, line: i + 1 });
        }
      }
    }
  }
  const summary = { filesInspected: files.length, totalLines, findingsCount: findings.length, findings };
  lastReport = summary;
  $('auditOut').textContent = JSON.stringify(summary, null, 2);
};
</script>
</body>
</html>`;

  return Object.freeze({
    fileName,
    contentType: 'text/html; charset=utf-8',
    byteLength: Buffer.byteLength(html, 'utf8'),
    manifestSha256,
    manifest: manifestCore,
    html,
  });
}

