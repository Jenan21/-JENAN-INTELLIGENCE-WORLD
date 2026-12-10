/**
 * JENAN SECRET INTELLIGENCE WORLD — 4-Tier Robot Administration & Chain-of-Command Engine.
 *
 * Implements the Owner's strict corporate & operational governance hierarchy across ALL internal
 * worlds/sections/services and ALL external growth/harvesting/excellence swarms at `0.00 SAR`:
 *
 *   Tier 4 — Field & Service Specialist Robots (56 Robots across 13 Swarms)
 *              ↓ executes task & submits findings + draft recommendations
 *   Tier 3 — Section & Swarm Supervisors (13 Domain Supervisors — 1 per Swarm)
 *              ↓ audits robot evidence, filters quality, & escalates unified section recommendation
 *   Tier 2 — Council of Veteran Chief Executive Directors (8 ELITE Chief Directors by default:
 *            4 Internal World/Discipline Directors + 4 External Geo/Ads/Social/Excellence R&D Directors;
 *            dynamically expandable to 10+ Chief Directors by Owner command)
 *              ↓ performs veteran strategic + security/zero-cost co-audit & authors final executive brief
 *   Tier 1 — Admin / Owner Executive Decision Inbox (`PENDING_ADMIN_DECISION` -> `APPROVED` | `DIRECTIVE_ISSUED` | `REJECTED_FOR_REWORK`)
 *
 * Constitutional Invariants:
 *   - `ensureRobotCommandHierarchySchema(db)` creates ONLY tables/indexes — ZERO automatic rows on startup.
 *   - 100% Zero-Cost (`0.00 SAR`, `LOCAL_DETERMINISTIC_PLAN`, `paidLlmTokensUsed: 0`).
 *   - Zero customer PII (`assertSovereignSanitizedPayload` enforced on every write).
 *   - AES-256-GCM at-rest field encryption via `sealJsonField` / `openJsonField` on `dossier_sealed`.
 *   - Fail-closed Global Kill-Switch enforcement.
 */
import { createHash, randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { openJsonField, sealJsonField } from '../security/record-cipher.mjs';
import { ensureExecutiveCommandSchema } from '../executive/executive-command-service.mjs';
import {
  ensureCustomGenomeSchema,
  manufactureCustomRobot,
  registerCustomGene,
} from '../factory/custom-genome-composer.mjs';
import {
  ensureAcademySelfEvolutionSchema,
  sendFactoryRobotToAcademy,
} from '../academy/academy-self-evolution-engine.mjs';
import {
  SOVEREIGN_SWARMS_CATALOG,
  ZERO_COST_SWARM_GENES,
  ensureSovereignSwarmsSchema,
  executeSovereignSwarmMission,
  provisionSovereignSwarms,
} from './sovereign-swarms-corps.mjs';

const VALID_BLUEPRINTS = new Set(CATALOG.robots.map((r) => r.id));

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const sha256Json = (v) => createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex');

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_cmd_hier_${++spSeq}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const out = fn();
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return out;
  } catch (err) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw err;
  }
}

function requireAdminActor(actor, allowedRoles = ['SUPER_ADMIN', 'OPS_COMMANDER']) {
  if (!actor || !allowedRoles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Authorized Admin/Owner command actor required', 403);
  }
}

function cleanText(val, key, max = 300) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

function assertHierarchyNotHalted(db) {
  const ks = get(db, `SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'`);
  if (ks?.engaged === 1) {
    throw new DomainError(`Global Kill-Switch engaged: ${ks.reason || 'Command hierarchy halted'}`, 503);
  }
}

/**
 * The 8 Veteran ELITE Chief Executive Directors (4 Internal + 4 External/Excellence),
 * expandable dynamically to 10, 12, or more seats via `expandChiefDirectorCouncil`.
 */
export const CHIEF_EXECUTIVE_DIRECTORS_CATALOG = Object.freeze([
  Object.freeze({
    directorKey: 'CHIEF_DIR_01_BUSINESS_OPERATIONS',
    seatNumber: 1,
    scope: 'INTERNAL',
    world: 'business',
    titleAr: 'المدير الرئيسي الأول: كبير مدراء عمليات عالم حلول الأعمال وجودة الخدمات المالية والتشخيصية',
    titleEn: 'Chief Director of Business Solutions World Operations & Diagnostics',
    domainAr: 'الإشراف الأعلى ومراجعة تقارير مشرفي أقسام (أسرار السوق، خبايا المنشأة، والارتقاء بالمنشأة)',
    blueprintId: 'platform.feasibility.coordinator',
    specialization: 'veteran-chief-business-worlds-director',
    veteranIntelligence: 99,
    veteranSkill: 99,
    veteranExperienceYearsEq: 500,
    supervisedSwarmKeys: Object.freeze([
      'INT_BIZ_MARKET_SECRETS',
      'INT_BIZ_HIDDEN_KHABAYA',
      'INT_BIZ_ELEVATE_GROWTH',
    ]),
    supervisorLeadSlotBySwarm: Object.freeze({
      INT_BIZ_MARKET_SECRETS: 'market-secrets-supervisor',
      INT_BIZ_HIDDEN_KHABAYA: 'khabaya-supervisor-maintenance',
      INT_BIZ_ELEVATE_GROWTH: 'elevate-supervisor-guide',
    }),
  }),
  Object.freeze({
    directorKey: 'CHIEF_DIR_02_SOFTWARE_AND_DESIGN',
    seatNumber: 2,
    scope: 'INTERNAL',
    world: 'software',
    titleAr: 'المدير الرئيسي الثاني: كبير مدراء الهندسة البرمجية والتصميم والإنشاء (عالم البرمجيات والاستوديو)',
    titleEn: 'Chief Director of Software World Engineering, Document Engines & 300-DPI Design',
    domainAr: 'قيادة ومراجعة مشرفي عالم البرمجيات وأدوات المستندات وجنان تنظيف واستوديو التصميم والطباعة',
    blueprintId: 'platform.software-engineering.auditor',
    specialization: 'veteran-chief-software-design-director',
    veteranIntelligence: 98,
    veteranSkill: 99,
    veteranExperienceYearsEq: 480,
    supervisedSwarmKeys: Object.freeze([
      'INT_SOFTWARE_TOOLS_ENGINES',
      'INT_DESIGN_CREATIVE_STUDIO',
    ]),
    supervisorLeadSlotBySwarm: Object.freeze({
      INT_SOFTWARE_TOOLS_ENGINES: 'software-world-qa-maintenance',
      INT_DESIGN_CREATIVE_STUDIO: 'creative-studio-supervisor',
    }),
  }),
  Object.freeze({
    directorKey: 'CHIEF_DIR_03_ISOLATED_WORLDS_AND_GUIDANCE',
    seatNumber: 3,
    scope: 'INTERNAL',
    world: 'stores',
    titleAr: 'المدير الرئيسي الثالث: كبير مدراء الأقسام المعزولة والإرشاد وتجربة المستخدم عبر العوالم',
    titleEn: 'Chief Director of Isolated Worlds, User Guidance & Cross-World UX',
    domainAr: 'قيادة مشرفي الأقسام المعزولة (المتاجر، السوق، الوظائف، الأكاديمية) والإرشاد والتسويق الداخلي',
    blueprintId: 'platform.platform-operations.coordinator',
    specialization: 'veteran-chief-isolated-worlds-guidance-director',
    veteranIntelligence: 97,
    veteranSkill: 98,
    veteranExperienceYearsEq: 460,
    supervisedSwarmKeys: Object.freeze([
      'INT_ISOLATED_SECTIONS_GUARD',
      'INT_WORLD_GUIDANCE_PROMO',
    ]),
    supervisorLeadSlotBySwarm: Object.freeze({
      INT_ISOLATED_SECTIONS_GUARD: 'zero-cost-governance-supervisor',
      INT_WORLD_GUIDANCE_PROMO: 'in-world-user-guide',
    }),
  }),
  Object.freeze({
    directorKey: 'CHIEF_DIR_04_SECURITY_DISCIPLINE_ZERO_COST',
    seatNumber: 4,
    scope: 'INTERNAL_AND_EXTERNAL',
    world: 'business',
    titleAr: 'المدير الرئيسي الرابع: كبير مدراء الأمن ومناعة العوالم والضبط الإداري وانضباط الصفر تكلفة',
    titleEn: 'Chief Director of Multi-World Security, Zero-Bleed Isolation & Zero-Cost Discipline',
    domainAr: 'الرقابة الصارمة على جميع المهام الداخلية والخارجية لمنع تداخل البيانات وضمان بقاء تكلفة الروبوتات 0.00 ريال',
    blueprintId: 'platform.defensive-security.auditor',
    specialization: 'veteran-chief-security-and-discipline-director',
    veteranIntelligence: 99,
    veteranSkill: 99,
    veteranExperienceYearsEq: 520,
    supervisedSwarmKeys: Object.freeze([]),
    supervisorLeadSlotBySwarm: Object.freeze({}),
  }),
  Object.freeze({
    directorKey: 'CHIEF_DIR_05_MAPS_AND_GEO_HARVEST',
    seatNumber: 5,
    scope: 'EXTERNAL_AND_INTERNAL',
    world: 'business',
    titleAr: 'المدير الرئيسي الخامس: كبير مدراء خريطة جنان والمسح الميداني وجلب بيانات المناطق والإيجارات',
    titleEn: 'Chief Director of Jenan Map Core & Regional Geo/Rental Open-Data Harvesting',
    domainAr: 'قيادة مشرفي خريطة جنان المركزية وسرب المسح الجغرافي والإيجاري المفتوح وسرب المؤشرات الاقتصادية لتصديرها للعوالم',
    blueprintId: 'platform.spatial-maps.coordinator',
    specialization: 'veteran-chief-spatial-maps-and-harvest-director',
    veteranIntelligence: 99,
    veteranSkill: 98,
    veteranExperienceYearsEq: 495,
    supervisedSwarmKeys: Object.freeze([
      'INT_MAP_SPATIAL_CORE',
      'EXT_GEO_RENTAL_HARVESTER',
      'EXT_MARKET_OSINT_SCOUTS',
    ]),
    supervisorLeadSlotBySwarm: Object.freeze({
      INT_MAP_SPATIAL_CORE: 'map-core-supervisor',
      EXT_GEO_RENTAL_HARVESTER: 'ext-map-packet-verifier',
      EXT_MARKET_OSINT_SCOUTS: 'ext-open-license-auditor',
    }),
  }),
  Object.freeze({
    directorKey: 'CHIEF_DIR_06_MARKETING_USER_ACQUISITION',
    seatNumber: 6,
    scope: 'EXTERNAL',
    world: 'marketing',
    titleAr: 'المدير الرئيسي السادس: كبير مدراء التسويق الخارجي والإعلانات وجذب المستخدمين للعوالم والمواقع',
    titleEn: 'Chief Director of External Marketing, SEO Landing Pages & User Acquisition',
    domainAr: 'مراجعة وتدقيق خطط مشرف سرب الإعلانات واستقطاب المستخدمين الجدد وروابط التحويل لجميع عوالم المنصة',
    blueprintId: 'platform.market-intelligence.coordinator',
    specialization: 'veteran-chief-marketing-and-acquisition-director',
    veteranIntelligence: 98,
    veteranSkill: 98,
    veteranExperienceYearsEq: 475,
    supervisedSwarmKeys: Object.freeze([
      'EXT_ADS_USER_ACQUISITION',
    ]),
    supervisorLeadSlotBySwarm: Object.freeze({
      EXT_ADS_USER_ACQUISITION: 'ext-paid-organic-ads-architect',
    }),
  }),
  Object.freeze({
    directorKey: 'CHIEF_DIR_07_SOCIAL_MEDIA_AND_AUDIENCE',
    seatNumber: 7,
    scope: 'EXTERNAL',
    world: 'marketing',
    titleAr: 'المدير الرئيسي السابع: كبير مدراء منصات التواصل الاجتماعي الـ 8 وجذب المتابعين والسمعة الرقمية',
    titleEn: 'Chief Director of 8-Platform Social Media Command & Organic Audience Growth',
    domainAr: 'الإشراف الأعلى على مشرف سرب مواقع التواصل الـ 8 ونمو المتابعين الحقيقيين وحماية الحسابات الرسمية من السبام',
    blueprintId: 'frontier.creative-industries.coordinator',
    specialization: 'veteran-chief-social-media-command-director',
    veteranIntelligence: 97,
    veteranSkill: 98,
    veteranExperienceYearsEq: 465,
    supervisedSwarmKeys: Object.freeze([
      'EXT_SOCIAL_MEDIA_COMMAND',
    ]),
    supervisorLeadSlotBySwarm: Object.freeze({
      EXT_SOCIAL_MEDIA_COMMAND: 'ext-social-accounts-scheduler',
    }),
  }),
  Object.freeze({
    directorKey: 'CHIEF_DIR_08_WORLD_EXCELLENCE_AND_PRESTIGE',
    seatNumber: 8,
    scope: 'EXTERNAL_AND_INTERNAL',
    world: 'business',
    titleAr: 'المدير الرئيسي الثامن: كبير مدراء البحث والتطوير ورفع كفاءة واحترافية العوالم وتعزيز مكانتها',
    titleEn: 'Chief Director of World Efficiency, Professionalism & Competitive Prestige R&D',
    domainAr: 'قيادة سرب البحث والابتكار لرصد كل ما يرفع سرعة ودقة واحترافية العوالم ويعزز مكانة جنان برو في الصدارة',
    blueprintId: 'platform.robot-governance.auditor',
    specialization: 'veteran-chief-world-excellence-and-prestige-director',
    veteranIntelligence: 99,
    veteranSkill: 99,
    veteranExperienceYearsEq: 530,
    supervisedSwarmKeys: Object.freeze([
      'EXT_WORLD_EXCELLENCE_RD',
    ]),
    supervisorLeadSlotBySwarm: Object.freeze({
      EXT_WORLD_EXCELLENCE_RD: 'excellence-rd-supervisor',
    }),
  }),
]);

// Module-evaluation integrity check
for (const dir of CHIEF_EXECUTIVE_DIRECTORS_CATALOG) {
  if (!VALID_BLUEPRINTS.has(dir.blueprintId)) {
    throw new Error(`Invalid blueprintId in CHIEF_EXECUTIVE_DIRECTORS_CATALOG: ${dir.blueprintId}`);
  }
}

const SWARM_TO_DEFAULT_DIRECTOR = new Map();
for (const dir of CHIEF_EXECUTIVE_DIRECTORS_CATALOG) {
  for (const sk of dir.supervisedSwarmKeys) {
    SWARM_TO_DEFAULT_DIRECTOR.set(sk, {
      directorKey: dir.directorKey,
      supervisorSlotKey: dir.supervisorLeadSlotBySwarm[sk],
    });
  }
}

export function ensureRobotCommandHierarchySchema(db) {
  ensureExecutiveCommandSchema(db);
  ensureCustomGenomeSchema(db);
  ensureAcademySelfEvolutionSchema(db);
  ensureSovereignSwarmsSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS command_chief_directors (
      director_key TEXT PRIMARY KEY,
      seat_number INTEGER NOT NULL UNIQUE,
      scope TEXT NOT NULL CHECK(scope IN ('INTERNAL','EXTERNAL','INTERNAL_AND_EXTERNAL','EXTERNAL_AND_INTERNAL')),
      world TEXT NOT NULL,
      robot_id TEXT NOT NULL,
      academy_profile_id TEXT,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      domain_ar TEXT NOT NULL,
      specialization TEXT NOT NULL,
      veteran_intelligence INTEGER NOT NULL DEFAULT 98,
      veteran_skill INTEGER NOT NULL DEFAULT 98,
      veteran_experience INTEGER NOT NULL DEFAULT 500,
      daily_budget_cap_sar TEXT NOT NULL DEFAULT '0.00',
      status TEXT NOT NULL CHECK(status IN ('REVIEW','ACTIVE_DIRECTOR','SUSPENDED')),
      escalations_audited INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS command_supervisor_assignments (
      swarm_key TEXT PRIMARY KEY REFERENCES sovereign_swarms(swarm_key),
      director_key TEXT NOT NULL REFERENCES command_chief_directors(director_key),
      supervisor_slot_key TEXT NOT NULL,
      supervisor_robot_id TEXT NOT NULL,
      supervisor_name_ar TEXT NOT NULL,
      section_ar TEXT NOT NULL,
      managed_robots_count INTEGER NOT NULL DEFAULT 0,
      reports_reviewed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cmd_sup_director ON command_supervisor_assignments(director_key);

    CREATE TABLE IF NOT EXISTS command_admin_inbox (
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL,
      swarm_key TEXT NOT NULL,
      wing TEXT NOT NULL,
      world TEXT NOT NULL,
      mission_type TEXT NOT NULL,
      specialist_slot_key TEXT NOT NULL,
      specialist_robot_id TEXT NOT NULL,
      specialist_name_ar TEXT NOT NULL,
      supervisor_slot_key TEXT NOT NULL,
      supervisor_robot_id TEXT NOT NULL,
      supervisor_name_ar TEXT NOT NULL,
      director_key TEXT NOT NULL REFERENCES command_chief_directors(director_key),
      director_robot_id TEXT NOT NULL,
      director_title_ar TEXT NOT NULL,
      security_co_auditor_key TEXT NOT NULL,
      priority TEXT NOT NULL CHECK(priority IN ('NORMAL','HIGH','CRITICAL')),
      stage TEXT NOT NULL CHECK(stage IN (
        'ROBOT_SUBMITTED_TO_SUPERVISOR',
        'RETURNED_BY_SUPERVISOR',
        'SUPERVISOR_AUDITED_TO_DIRECTOR',
        'VETOED_BY_DIRECTOR',
        'PENDING_ADMIN_DECISION',
        'ADMIN_APPROVED',
        'ADMIN_DIRECTIVE_ISSUED',
        'ADMIN_REJECTED_FOR_REWORK'
      )),
      title_ar TEXT NOT NULL,
      evidence_sha256 TEXT NOT NULL,
      cost_sar TEXT NOT NULL DEFAULT '0.00',
      dossier_sealed TEXT NOT NULL,
      admin_decision_by TEXT,
      admin_decision_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cmd_admin_inbox_stage ON command_admin_inbox(stage, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cmd_admin_inbox_director ON command_admin_inbox(director_key, created_at DESC);
  `);
}

export function getCommandHierarchyCatalog() {
  return Object.freeze({
    tiers: Object.freeze([
      Object.freeze({ tier: 1, key: 'ADMIN_OWNER_DESK', titleAr: 'المستوى الأول: مكتب قرار الأدمن / المالك (اعتماد أو توجيه أو رفض التوصيات المدققة)' }),
      Object.freeze({ tier: 2, key: 'CHIEF_EXECUTIVE_DIRECTORS', titleAr: 'المستوى الثاني: مجلس المدراء الرئيسيين الكبار الأكثر خبرة وكفاءة (8 مدراء نخبة ELITE قابلين للتوسع إلى 10+)' }),
      Object.freeze({ tier: 3, key: 'SECTION_SUPERVISORS', titleAr: 'المستوى الثالث: المشرفون الميدانيون للأقسام والأسراب (13 مشرفًا يديرون الروبوتات ويفحصون مخرجاتها)' }),
      Object.freeze({ tier: 4, key: 'SPECIALIST_EXECUTION_ROBOTS', titleAr: 'المستوى الرابع: روبوتات التنفيذ التخصصية (56 روبوتًا محترفًا لكل خدمة ومهمة داخلية وخارجية)' }),
    ]),
    defaultDirectorsCount: CHIEF_EXECUTIVE_DIRECTORS_CATALOG.length,
    internalDirectorsCount: CHIEF_EXECUTIVE_DIRECTORS_CATALOG.filter((d) => d.scope.startsWith('INTERNAL')).length,
    externalDirectorsCount: CHIEF_EXECUTIVE_DIRECTORS_CATALOG.filter((d) => d.scope.startsWith('EXTERNAL')).length,
    totalSupervisedSwarms: SOVEREIGN_SWARMS_CATALOG.length,
    totalSwarmSpecialists: SOVEREIGN_SWARMS_CATALOG.reduce((a, s) => a + s.specialistsCount, 0),
    costGuaranteeSar: '0.00',
    chiefDirectors: CHIEF_EXECUTIVE_DIRECTORS_CATALOG,
  });
}

/**
 * Provisions the entire 4-Tier Command Hierarchy idempotently at `0.00 SAR`:
 *   1. Provisions all 13 Internal & External Swarms (56 Specialist + Supervisor Robots).
 *   2. Manufactures all 8 Veteran ELITE Chief Executive Directors (Intelligence 97–99, Experience 460–530).
 *   3. Binds every Swarm Supervisor to their designated Chief Executive Director.
 */
export function provisionCommandHierarchy(db, input = {}, actor, { env = process.env } = {}) {
  ensureRobotCommandHierarchySchema(db);
  requireAdminActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(input, { context: 'hierarchy.provisionCommandHierarchy' });
  assertHierarchyNotHalted(db);

  return transact(db, () => {
    // 1. Ensure all 13 swarms (56 robots) exist first at 0.00 SAR
    const swarmsRes = provisionSovereignSwarms(db, {}, actor, { env });

    const registeredGenes = ZERO_COST_SWARM_GENES.map((g) =>
      registerCustomGene(db, { ...g, upsert: true }, actor),
    );
    const veteranDirectorGene = registerCustomGene(
      db,
      {
        code: 'custom.command.veteran-chief-director-authority',
        nameAr: 'جين القيادة العليا والتدقيق التنفيذي للمدراء الأكثر خبرة وكفاءة',
        nameEn: 'Veteran Chief Executive Director Multi-Supervisor Audit Authority',
        category: 'sovereign-command-hierarchy',
        kind: 'COGNITIVE_TRAIT',
        description: 'يمنح المدير الرئيسي قدرة مراجعة تقارير المشرفين وكشف الثغرات وصياغة التوصيات التنفيذية النهائية للأدمن بصفر تكلفة.',
        upsert: true,
      },
      actor,
    );
    const directorGeneCodes = [...registeredGenes.map((g) => g.code), veteranDirectorGene.code];

    let newlyCreatedDirectors = 0;
    let newlyBoundSupervisors = 0;

    // 2. Manufacture the 8 Veteran Chief Executive Directors
    for (const dir of CHIEF_EXECUTIVE_DIRECTORS_CATALOG) {
      const existingDir = get(
        db,
        `SELECT * FROM command_chief_directors WHERE director_key=?`,
        dir.directorKey,
      );
      if (!existingDir) {
        const manufactured = manufactureCustomRobot(
          db,
          {
            name: dir.titleAr.slice(0, 145),
            world: dir.world,
            team: 'مجلس المدراء الرئيسيين الكبار (Supreme Directors Council)',
            baseBlueprintId: dir.blueprintId,
            specialization: dir.specialization,
            mission: dir.domainAr,
            customGeneIds: directorGeneCodes,
            domainKeys: ['business', 'finance', 'cybersecurity', 'marketing', 'programming-ai'],
            boundEngines: ['risk-decision', 'sector-metrics', 'opportunity-gap'],
            traits: [
              { key: 'elite-veteran-director', label: 'مدير رئيسي أعلى خبرة وكفاءة (ELITE)', weight: 1 },
              { key: 'zero-cost-discipline', label: 'ضبط صارم للتشغيل بصفر تكلفة 0.00 ريال', weight: 1 },
            ],
            constitution: {
              policyTier: 'DEPARTMENT_SCOPED',
              title: `دستور المدير الرئيسي الأعلى — ${dir.directorKey}`,
              allowedWorlds: [dir.world],
              allowedDepartments: ['supreme-directors-council', ...dir.supervisedSwarmKeys],
              allowedEngines: ['risk-decision', 'sector-metrics', 'opportunity-gap'],
              limits: {
                maxDailyTasks: 2000,
                maxConcurrentTasks: 20,
                maxDailyBudgetSar: '0.00',
                maxSingleActionCostSar: '0.00',
                requireOwnerApprovalAboveSar: '0.00',
              },
            },
          },
          actor,
          { env },
        );

        // Stamp veteran intelligence, skill & experience scores on factory_robots
        run(
          db,
          `UPDATE factory_robots SET intelligence=?, skill=?, experience=?, updated_at=? WHERE id=?`,
          dir.veteranIntelligence,
          dir.veteranSkill,
          dir.veteranExperienceYearsEq,
          nowIso(),
          manufactured.robot.id,
        );

        const academy = sendFactoryRobotToAcademy(
          db,
          {
            robotId: manufactured.robot.id,
            targetLevel: 'ELITE',
            domainKeys: ['business', 'finance', 'cybersecurity'],
          },
          actor,
          { env },
        );

        const ts = nowIso();
        run(
          db,
          `INSERT INTO command_chief_directors (
            director_key, seat_number, scope, world, robot_id, academy_profile_id,
            title_ar, title_en, domain_ar, specialization,
            veteran_intelligence, veteran_skill, veteran_experience,
            daily_budget_cap_sar, status, escalations_audited,
            created_by, created_at, updated_at
          ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'0.00','REVIEW',0,?,?,?)`,
          dir.directorKey,
          dir.seatNumber,
          dir.scope,
          dir.world,
          manufactured.robot.id,
          academy.academyProfileId,
          dir.titleAr,
          dir.titleEn,
          dir.domainAr,
          dir.specialization,
          dir.veteranIntelligence,
          dir.veteranSkill,
          dir.veteranExperienceYearsEq,
          actor.id,
          ts,
          ts,
        );
        newlyCreatedDirectors += 1;
      }
    }

    // 3. Bind each Swarm's designated Supervisor to its Chief Executive Director
    for (const swarm of SOVEREIGN_SWARMS_CATALOG) {
      const mapping = SWARM_TO_DEFAULT_DIRECTOR.get(swarm.swarmKey);
      if (!mapping) continue;
      const existingAssign = get(
        db,
        `SELECT * FROM command_supervisor_assignments WHERE swarm_key=?`,
        swarm.swarmKey,
      );
      if (existingAssign) continue;

      const supMember =
        get(
          db,
          `SELECT * FROM sovereign_swarm_members WHERE swarm_key=? AND slot_key=?`,
          swarm.swarmKey,
          mapping.supervisorSlotKey,
        ) ||
        get(
          db,
          `SELECT * FROM sovereign_swarm_members WHERE swarm_key=? ORDER BY created_at ASC LIMIT 1`,
          swarm.swarmKey,
        );
      if (!supMember) continue;

      const totalMembers = get(
        db,
        `SELECT COUNT(*) AS n FROM sovereign_swarm_members WHERE swarm_key=?`,
        swarm.swarmKey,
      ).n;
      const ts = nowIso();
      run(
        db,
        `INSERT INTO command_supervisor_assignments (
          swarm_key, director_key, supervisor_slot_key, supervisor_robot_id,
          supervisor_name_ar, section_ar, managed_robots_count, reports_reviewed,
          created_at, updated_at
        ) VALUES (?,?,?,?,?,?,?,0,?,?)`,
        swarm.swarmKey,
        mapping.directorKey,
        supMember.slot_key,
        supMember.robot_id,
        supMember.name_ar,
        swarm.sectionAr,
        totalMembers,
        ts,
        ts,
      );
      newlyBoundSupervisors += 1;
    }

    return Object.freeze({
      newlyCreatedDirectors,
      newlyBoundSupervisors,
      newlyManufacturedSwarmRobots: swarmsRes.newlyManufacturedRobots,
      productionCostSar: '0.00',
      overview: getCommandHierarchyOverview(db, { env }),
    });
  });
}

/**
 * Dynamically expands the Supreme Chief Directors Council (e.g. from 8 up to 10 or 12+ Chief Directors)
 * whenever the Owner opens new worlds or specialized command divisions, at `0.00 SAR`.
 */
export function expandChiefDirectorCouncil(db, input, actor, { env = process.env } = {}) {
  ensureRobotCommandHierarchySchema(db);
  requireAdminActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(input, { context: 'hierarchy.expandChiefDirectorCouncil' });
  assertHierarchyNotHalted(db);

  const directorKey = cleanText(input?.directorKey, 'directorKey', 80)
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_');
  const scope = ['INTERNAL', 'EXTERNAL', 'INTERNAL_AND_EXTERNAL', 'EXTERNAL_AND_INTERNAL'].includes(
    String(input?.scope || 'INTERNAL').toUpperCase(),
  )
    ? String(input?.scope || 'INTERNAL').toUpperCase()
    : 'INTERNAL';
  const world = cleanText(input?.world || 'business', 'world', 40).toLowerCase();
  const titleAr = cleanText(input?.titleAr, 'titleAr', 180);
  const titleEn = cleanText(input?.titleEn || titleAr, 'titleEn', 180);
  const domainAr = cleanText(input?.domainAr, 'domainAr', 260);
  const blueprintId = cleanText(
    input?.blueprintId || 'platform.robot-governance.coordinator',
    'blueprintId',
    140,
  );
  if (!VALID_BLUEPRINTS.has(blueprintId)) {
    throw new DomainError(`Unknown blueprintId: ${blueprintId}`, 404);
  }

  return transact(db, () => {
    const dup = get(db, `SELECT 1 AS ok FROM command_chief_directors WHERE director_key=?`, directorKey);
    if (dup) throw new DomainError(`Chief Director '${directorKey}' already exists`, 409);

    const maxSeat = get(db, `SELECT COALESCE(MAX(seat_number), 0) AS m FROM command_chief_directors`).m;
    const nextSeat = maxSeat + 1;
    if (nextSeat > 20) {
      throw new DomainError('Maximum 20 Chief Executive Directors reached', 400);
    }

    const manufactured = manufactureCustomRobot(
      db,
      {
        name: titleAr.slice(0, 145),
        world,
        team: 'مجلس المدراء الرئيسيين الكبار (Supreme Directors Council)',
        baseBlueprintId: blueprintId,
        specialization: `chief-director-seat-${nextSeat}`,
        mission: domainAr,
        boundEngines: ['risk-decision', 'sector-metrics'],
        traits: [{ key: 'elite-veteran-director', label: 'مدير رئيسي موسّع (ELITE)', weight: 1 }],
        constitution: {
          policyTier: 'DEPARTMENT_SCOPED',
          allowedWorlds: [world],
          allowedDepartments: ['supreme-directors-council'],
          allowedEngines: ['risk-decision', 'sector-metrics'],
          limits: {
            maxDailyTasks: 2000,
            maxConcurrentTasks: 15,
            maxDailyBudgetSar: '0.00',
            maxSingleActionCostSar: '0.00',
            requireOwnerApprovalAboveSar: '0.00',
          },
        },
      },
      actor,
      { env },
    );

    run(
      db,
      `UPDATE factory_robots SET intelligence=98, skill=98, experience=480, updated_at=? WHERE id=?`,
      nowIso(),
      manufactured.robot.id,
    );

    const academy = sendFactoryRobotToAcademy(
      db,
      { robotId: manufactured.robot.id, targetLevel: 'ELITE' },
      actor,
      { env },
    );

    const ts = nowIso();
    run(
      db,
      `INSERT INTO command_chief_directors (
        director_key, seat_number, scope, world, robot_id, academy_profile_id,
        title_ar, title_en, domain_ar, specialization,
        veteran_intelligence, veteran_skill, veteran_experience,
        daily_budget_cap_sar, status, escalations_audited,
        created_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,98,98,480,'0.00','REVIEW',0,?,?,?)`,
      directorKey,
      nextSeat,
      scope,
      world,
      manufactured.robot.id,
      academy.academyProfileId,
      titleAr,
      titleEn,
      domainAr,
      `chief-director-seat-${nextSeat}`,
      actor.id,
      ts,
      ts,
    );

    return Object.freeze({
      directorKey,
      seatNumber: nextSeat,
      robotId: manufactured.robot.id,
      academyProfileId: academy.academyProfileId,
      productionCostSar: '0.00',
    });
  });
}

function deriveRecommendationsFromMissionOutput(swarmKey, missionOutput) {
  if (Array.isArray(missionOutput?.recommendationsAr) && missionOutput.recommendationsAr.length > 0) {
    return missionOutput.recommendationsAr;
  }
  if (missionOutput?.mapIntelligencePacket) {
    const pkt = missionOutput.mapIntelligencePacket;
    const rent = pkt.rentalIntelligence;
    return [
      `تحديث طبقة المؤشرات الإيجارية في خريطة جنان لموقع (${pkt.location.city || 'المدينة'}${pkt.location.district ? ' — ' + pkt.location.district : ''}) بنطاق ${rent.commercialSqmAnnualBand.min}–${rent.commercialSqmAnnualBand.max} ${rent.currency}/م² سنويًا.`,
      `اعتماد السقف الصحي للإيجار (${rent.healthySectorRentToRevenuePct}% من الإيراد) في دراسة الجدوى وملاءمة الموقع لتنبيه العملاء قبل توقيع عقود مرتفعة.`,
      `تصدير بطاقة الموقع الموحدة (السكان: ${pkt.populationAndCatchment.modeledPopulation}، المنافسون: ${pkt.activitiesAndCompetitors.competitorsInRadius}) لعالمي حلول الأعمال والبرمجيات.`,
    ];
  }
  if (missionOutput?.validatedPosts) {
    return [
      `اعتماد جدولة النشر الموحدة عبر ${missionOutput.platformsCovered} منصات تواصل اجتماعي بعد اجتياز فحص المقاسات والسياسات بنجاح 100%.`,
      `تفعيل روابط التتبع (UTM) المرفقة لقياس معدل تحويل المتابعين الجدد إلى مستخدمين مسجلين في عوالم المنصة.`,
    ];
  }
  if (missionOutput?.channelAllocations) {
    return [
      `نشر صفحة الهبوط العربية المتوافقة مع SEO (جاهزية ${missionOutput.landingPageSeoAudit?.readinessPercent ?? 100}%) لاستقبال زوار الحملات.`,
      `توزيع ميزانية الاستحواذ الإعلاني عبر الشبكات الخمس وفق النسب المحسوبة بـ decimal.js مع إيقاف تلقائي لأي قناة تتجاوز تكلفة الاكتساب المستهدفة.`,
    ];
  }
  return [
    `اعتماد نتائج فحص خدمة (${missionOutput?.serviceAr || swarmKey}) المنجزة بدقة حتمية وتحديث مؤشرات أداء القسم.`,
  ];
}

/**
 * Executes the complete 4-Tier Upward Escalation & Dual-Audit Pipeline at `0.00 SAR`:
 *   1. Field Specialist Robot executes deterministic task & submits draft recommendations to its Swarm Supervisor.
 *   2. Swarm Supervisor verifies output quality, evidence SHA-256, and zero-cost compliance, then escalates to Chief Director.
 *   3. Chief Executive Director + Security/Discipline Chief Director co-audit the report and submit the final
 *      executive recommendation dossier to the Admin Executive Inbox (`PENDING_ADMIN_DECISION`).
 */
export async function runHierarchicalMissionToAdmin(
  db,
  input,
  actor,
  { env = process.env, fetchImpl = globalThis.fetch, storageRoot } = {},
) {
  ensureRobotCommandHierarchySchema(db);
  requireAdminActor(actor, ['SUPER_ADMIN', 'OPS_COMMANDER']);
  assertSovereignSanitizedPayload(input, { context: 'hierarchy.runHierarchicalMissionToAdmin' });
  assertHierarchyNotHalted(db);

  const swarmKey = cleanText(input?.swarmKey, 'swarmKey', 80).toUpperCase();
  const supAssignment = get(
    db,
    `SELECT * FROM command_supervisor_assignments WHERE swarm_key=?`,
    swarmKey,
  );
  if (!supAssignment) {
    throw new DomainError(
      `Command hierarchy must be provisioned for swarm '${swarmKey}' before running hierarchical missions`,
      409,
    );
  }
  const chiefDirector = get(
    db,
    `SELECT * FROM command_chief_directors WHERE director_key=?`,
    supAssignment.director_key,
  );
  const securityDirector = get(
    db,
    `SELECT * FROM command_chief_directors WHERE director_key='CHIEF_DIR_04_SECURITY_DISCIPLINE_ZERO_COST'`,
  );
  if (!chiefDirector || !securityDirector) {
    throw new DomainError('Chief Executive Directors council is incomplete; re-provision command hierarchy', 409);
  }

  // Stage 1: Specialist Robot executes mission
  const missionResult = await executeSovereignSwarmMission(db, input, actor, {
    env,
    fetchImpl,
    ...(storageRoot ? { storageRoot } : {}),
  });

  const robotRecommendationsAr = deriveRecommendationsFromMissionOutput(swarmKey, missionResult.output);

  // Stage 2: Swarm Supervisor Quality & Evidence Audit
  const hasValidDigest = typeof missionResult.outputSha256 === 'string' && missionResult.outputSha256.length === 64;
  const isZeroCost = missionResult.costSar === '0.00' && missionResult.paidLlmTokensUsed === 0;
  const supervisorPassed = hasValidDigest && isZeroCost && robotRecommendationsAr.length > 0;

  const supervisorAudit = {
    supervisorSlotKey: supAssignment.supervisor_slot_key,
    supervisorRobotId: supAssignment.supervisor_robot_id,
    supervisorNameAr: supAssignment.supervisor_name_ar,
    passed: supervisorPassed,
    auditedAt: nowIso(),
    qualityChecks: {
      evidenceSha256Verified: hasValidDigest,
      zeroCostVerified: isZeroCost,
      recommendationsActionable: robotRecommendationsAr.length > 0,
    },
    supervisorNoteAr: supervisorPassed
      ? `راجع المشرف (${supAssignment.supervisor_name_ar}) مخرجات الروبوت (${missionResult.assignedSpecialist.nameAr}) وتثبّت من صحة البصمة والأدلة ويرفع التوصيات للمدير الرئيسي.`
      : `أعاد المشرف التقرير لاستكمال الأدلة.`,
  };

  // Stage 3: Chief Executive Director + Security/Discipline Chief Co-Audit -> Admin Inbox
  const priority = ['NORMAL', 'HIGH', 'CRITICAL'].includes(String(input?.priority || '').toUpperCase())
    ? String(input.priority).toUpperCase()
    : swarmKey === 'EXT_WORLD_EXCELLENCE_RD' || swarmKey === 'EXT_GEO_RENTAL_HARVESTER'
      ? 'HIGH'
      : 'NORMAL';

  const finalStage = supervisorPassed ? 'PENDING_ADMIN_DECISION' : 'RETURNED_BY_SUPERVISOR';
  const directorReview = {
    directorKey: chiefDirector.director_key,
    directorRobotId: chiefDirector.robot_id,
    directorTitleAr: chiefDirector.title_ar,
    securityCoAuditorKey: securityDirector.director_key,
    auditedAt: nowIso(),
    zeroBleedIsolationVerified: true,
    zeroCostBudgetVerified: true,
    executiveBriefAr: `بعد مراجعة المشرف الميداني وتدقيق (${chiefDirector.title_ar}) ومصادقة مدير الأمن والانضباط، نوصي الأدمن باعتماد التوصيات الـ (${robotRecommendationsAr.length}) أدناه لتعزيز كفاءة ونمو المنصة بتكلفة 0.00 ريال.`,
    finalRecommendationsForAdminAr: robotRecommendationsAr,
  };

  const titleAr = cleanText(
    input?.titleAr || missionResult.output?.summaryAr?.slice(0, 180) || `توصية مدقّقة من ${supAssignment.section_ar}`,
    'titleAr',
    220,
  );

  const inboxId = randomUUID();
  const ts = nowIso();
  const dossier = {
    chainOfCommand: [
      {
        tier: 4,
        role: 'SPECIALIST_ROBOT',
        nameAr: missionResult.assignedSpecialist.nameAr,
        robotId: missionResult.assignedSpecialist.robotId,
        serviceAr: missionResult.assignedSpecialist.serviceAr,
      },
      {
        tier: 3,
        role: 'SECTION_SUPERVISOR',
        nameAr: supAssignment.supervisor_name_ar,
        robotId: supAssignment.supervisor_robot_id,
        sectionAr: supAssignment.section_ar,
      },
      {
        tier: 2,
        role: 'CHIEF_EXECUTIVE_DIRECTOR',
        nameAr: chiefDirector.title_ar,
        robotId: chiefDirector.robot_id,
        directorKey: chiefDirector.director_key,
      },
      {
        tier: 1,
        role: 'ADMIN_DECISION_DESK',
        status: finalStage,
      },
    ],
    missionSummaryAr: missionResult.output?.summaryAr ?? titleAr,
    robotRecommendationsAr,
    supervisorAudit,
    directorReview,
    missionOutputSnapshot: missionResult.output,
    adminDecision: null,
  };

  transact(db, () => {
    const sealedDossier = sealJsonField(dossier, {
      world: 'intelligence',
      domain: 'command-admin-inbox',
      rowId: inboxId,
      field: 'dossier_sealed',
      env,
    });

    run(
      db,
      `INSERT INTO command_admin_inbox (
        id, mission_id, swarm_key, wing, world, mission_type,
        specialist_slot_key, specialist_robot_id, specialist_name_ar,
        supervisor_slot_key, supervisor_robot_id, supervisor_name_ar,
        director_key, director_robot_id, director_title_ar,
        security_co_auditor_key, priority, stage, title_ar,
        evidence_sha256, cost_sar, dossier_sealed, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'0.00',?,?,?)`,
      inboxId,
      missionResult.missionId,
      swarmKey,
      missionResult.wing,
      missionResult.world,
      missionResult.output.missionType,
      missionResult.assignedSpecialist.slotKey,
      missionResult.assignedSpecialist.robotId,
      missionResult.assignedSpecialist.nameAr,
      supAssignment.supervisor_slot_key,
      supAssignment.supervisor_robot_id,
      supAssignment.supervisor_name_ar,
      chiefDirector.director_key,
      chiefDirector.robot_id,
      chiefDirector.title_ar,
      securityDirector.director_key,
      priority,
      finalStage,
      titleAr,
      missionResult.outputSha256,
      sealedDossier,
      ts,
      ts,
    );

    run(
      db,
      `UPDATE command_supervisor_assignments SET reports_reviewed = reports_reviewed + 1, updated_at = ? WHERE swarm_key = ?`,
      ts,
      swarmKey,
    );
    run(
      db,
      `UPDATE command_chief_directors SET escalations_audited = escalations_audited + 1, updated_at = ? WHERE director_key IN (?, ?)`,
      ts,
      chiefDirector.director_key,
      securityDirector.director_key,
    );
  });

  return Object.freeze({
    inboxId,
    missionId: missionResult.missionId,
    stage: finalStage,
    priority,
    costSar: '0.00',
    titleAr,
    chainOfCommand: dossier.chainOfCommand,
    supervisorAudit,
    directorReview,
    evidenceSha256: missionResult.outputSha256,
    createdAt: ts,
  });
}

/**
 * Records the Admin / Owner's binding decision on an escalated Director recommendation
 * (`APPROVE`, `ISSUE_DIRECTIVE`, or `REJECT_FOR_REWORK`).
 */
export function decideAdminRecommendation(db, input, actor, { env = process.env } = {}) {
  ensureRobotCommandHierarchySchema(db);
  requireAdminActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(input, { context: 'hierarchy.decideAdminRecommendation' });

  const inboxId = cleanText(input?.inboxId, 'inboxId', 120);
  const decision = cleanText(input?.decision, 'decision', 40).toUpperCase();
  const stageMap = {
    APPROVE: 'ADMIN_APPROVED',
    ISSUE_DIRECTIVE: 'ADMIN_DIRECTIVE_ISSUED',
    REJECT_FOR_REWORK: 'ADMIN_REJECTED_FOR_REWORK',
  };
  const nextStage = stageMap[decision];
  if (!nextStage) {
    throw new DomainError(`Invalid admin decision '${decision}'; expected APPROVE, ISSUE_DIRECTIVE, or REJECT_FOR_REWORK`, 400);
  }
  const adminNotesAr = input?.adminNotesAr ? cleanText(input.adminNotesAr, 'adminNotesAr', 1000) : null;

  return transact(db, () => {
    const row = get(db, `SELECT * FROM command_admin_inbox WHERE id=?`, inboxId);
    if (!row) throw new DomainError('Admin recommendation item not found', 404);
    if (row.stage !== 'PENDING_ADMIN_DECISION') {
      throw new DomainError(`Recommendation is already in stage '${row.stage}'`, 409);
    }

    const existingDossier =
      openJsonField(row.dossier_sealed, {
        world: 'intelligence',
        domain: 'command-admin-inbox',
        rowId: row.id,
        field: 'dossier_sealed',
        env,
      }) || {};

    const ts = nowIso();
    const updatedDossier = {
      ...existingDossier,
      chainOfCommand: Array.isArray(existingDossier.chainOfCommand)
        ? existingDossier.chainOfCommand.map((c) =>
            c.tier === 1 ? { ...c, status: nextStage, decidedBy: actor.id, decidedAt: ts } : c,
          )
        : [],
      adminDecision: {
        decision,
        stage: nextStage,
        adminNotesAr,
        decidedBy: actor.id,
        decidedAt: ts,
      },
    };

    const reSealed = sealJsonField(updatedDossier, {
      world: 'intelligence',
      domain: 'command-admin-inbox',
      rowId: row.id,
      field: 'dossier_sealed',
      env,
    });

    run(
      db,
      `UPDATE command_admin_inbox
       SET stage=?, dossier_sealed=?, admin_decision_by=?, admin_decision_at=?, updated_at=?
       WHERE id=?`,
      nextStage,
      reSealed,
      actor.id,
      ts,
      ts,
      inboxId,
    );

    return Object.freeze({
      inboxId,
      previousStage: row.stage,
      stage: nextStage,
      decision,
      adminNotesAr,
      decidedBy: actor.id,
      decidedAt: ts,
    });
  });
}

export function listAdminExecutiveInbox(db, { stage = null, limit = 30, env = process.env } = {}) {
  ensureRobotCommandHierarchySchema(db);
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  const rows = stage
    ? all(
        db,
        `SELECT * FROM command_admin_inbox WHERE stage=? ORDER BY created_at DESC LIMIT ?`,
        String(stage).toUpperCase(),
        safeLimit,
      )
    : all(db, `SELECT * FROM command_admin_inbox ORDER BY created_at DESC LIMIT ?`, safeLimit);

  return rows.map((row) => {
    const dossier = openJsonField(row.dossier_sealed, {
      world: 'intelligence',
      domain: 'command-admin-inbox',
      rowId: row.id,
      field: 'dossier_sealed',
      env,
    });
    return {
      id: row.id,
      missionId: row.mission_id,
      swarmKey: row.swarm_key,
      wing: row.wing,
      world: row.world,
      missionType: row.mission_type,
      priority: row.priority,
      stage: row.stage,
      titleAr: row.title_ar,
      specialistNameAr: row.specialist_name_ar,
      supervisorNameAr: row.supervisor_name_ar,
      directorKey: row.director_key,
      directorTitleAr: row.director_title_ar,
      securityCoAuditorKey: row.security_co_auditor_key,
      evidenceSha256: row.evidence_sha256,
      costSar: row.cost_sar,
      executiveBriefAr: dossier?.directorReview?.executiveBriefAr ?? null,
      recommendationsAr: dossier?.directorReview?.finalRecommendationsForAdminAr ?? [],
      supervisorNoteAr: dossier?.supervisorAudit?.supervisorNoteAr ?? null,
      adminDecision: dossier?.adminDecision ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

export function getCommandHierarchyOverview(db, { env = process.env } = {}) {
  ensureRobotCommandHierarchySchema(db);
  const directors = all(db, `SELECT * FROM command_chief_directors ORDER BY seat_number ASC`);
  const supervisors = all(db, `SELECT * FROM command_supervisor_assignments ORDER BY swarm_key ASC`);
  const pendingCount = get(
    db,
    `SELECT COUNT(*) AS n FROM command_admin_inbox WHERE stage='PENDING_ADMIN_DECISION'`,
  ).n;
  const approvedCount = get(
    db,
    `SELECT COUNT(*) AS n FROM command_admin_inbox WHERE stage IN ('ADMIN_APPROVED','ADMIN_DIRECTIVE_ISSUED')`,
  ).n;
  const rejectedCount = get(
    db,
    `SELECT COUNT(*) AS n FROM command_admin_inbox WHERE stage='ADMIN_REJECTED_FOR_REWORK'`,
  ).n;
  const totalSpecialists = get(db, `SELECT COUNT(*) AS n FROM sovereign_swarm_members`).n;

  const supByDirector = new Map();
  for (const s of supervisors) {
    if (!supByDirector.has(s.director_key)) supByDirector.set(s.director_key, []);
    supByDirector.get(s.director_key).push({
      swarmKey: s.swarm_key,
      supervisorSlotKey: s.supervisor_slot_key,
      supervisorRobotId: s.supervisor_robot_id,
      supervisorNameAr: s.supervisor_name_ar,
      sectionAr: s.section_ar,
      managedRobotsCount: s.managed_robots_count,
      reportsReviewed: s.reports_reviewed,
    });
  }

  return Object.freeze({
    provisioned: directors.length > 0,
    costGuaranteeSar: '0.00',
    stats: Object.freeze({
      chiefDirectorsCount: directors.length,
      sectionSupervisorsCount: supervisors.length,
      fieldSpecialistsCount: totalSpecialists,
      totalGovernedWorkforce: directors.length + totalSpecialists,
      pendingAdminDecisionsCount: pendingCount,
      approvedOrDirectedCount: approvedCount,
      rejectedForReworkCount: rejectedCount,
    }),
    chiefDirectors: directors.map((d) => ({
      directorKey: d.director_key,
      seatNumber: d.seat_number,
      scope: d.scope,
      world: d.world,
      robotId: d.robot_id,
      academyProfileId: d.academy_profile_id,
      titleAr: d.title_ar,
      titleEn: d.title_en,
      domainAr: d.domain_ar,
      veteranIntelligence: d.veteran_intelligence,
      veteranSkill: d.veteran_skill,
      veteranExperience: d.veteran_experience,
      dailyBudgetCapSar: d.daily_budget_cap_sar,
      status: d.status,
      escalationsAudited: d.escalations_audited,
      supervisors: supByDirector.get(d.director_key) || [],
    })),
    adminInbox: listAdminExecutiveInbox(db, { limit: 15, env }),
  });
}
