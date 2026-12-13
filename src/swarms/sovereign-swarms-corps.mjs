/**
 * JENAN SECRET INTELLIGENCE WORLD — Sovereign Multi-World & External Zero-Cost Robot Swarms Corps.
 *
 * Implements the Owner's Sovereign Swarms Architecture at ZERO production & runtime cost (`0.00 SAR`):
 *   1. Wing A (`INTERNAL`): Specialized Robot Swarms inside ALL Worlds, Sections & Individual Services
 *      covering 12 professional disciplines (`إشراف، مراقبة، صيانة، إرشاد، تحليل، دراسة، برمجة، تصميم،
 *      إنشاء، تسويق، إعلان`). Every section and every service has dedicated domain-master specialists.
 *   2. Wing B (`EXTERNAL`): Specialized External Open-Source & Growth Swarms:
 *      - `EXT_GEO_RENTAL_HARVESTER`: Open-source regional inch-by-inch harvesting (`Kontur H3`,
 *        `OpenStreetMap`, official open-data indicators & spatial vitality rental bands) feeding
 *        `خريطة جنان` & `مركز البيانات` for export across all worlds.
 *      - `EXT_MARKET_OSINT_SCOUTS`: Lawful public/open statistical & sector intelligence scouts.
 *      - `EXT_ADS_USER_ACQUISITION`: Multi-channel ad campaigns, SEO landing pages, UTM attribution,
 *        and user acquisition funnels.
 *      - `EXT_SOCIAL_MEDIA_COMMAND`: 8-platform social media management (`Instagram, TikTok, Snapchat,
 *        X, LinkedIn, YouTube, Facebook, Google Business`) & compliant organic follower growth.
 *
 * Constitutional Invariants:
 *   - `ensureSovereignSwarmsSchema(db)` creates ONLY tables/indexes — ZERO automatic rows on import/startup.
 *   - 100% Zero-Cost Open-Source Deterministic execution (`LOCAL_DETERMINISTIC_PLAN`, `0.00 SAR`,
 *     `paidLlmTokensUsed: 0`, Constitution `maxDailyBudgetSar: '0.00'`).
 *   - Zero customer PII (`assertSovereignSanitizedPayload` enforced on every write & mission).
 *   - AES-256-GCM at-rest field encryption via `sealJsonField` / `openJsonField` when `JENAN_ENCRYPTION=on`.
 *   - Fail-closed Global & Pool Kill-Switch (`executive_kill_switches`) enforcement.
 *   - Preserves Owner Launch Lock (`status: 'REVIEW'` on manufactured robots until explicit Owner launch).
 */
import { createHash, randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { CATALOG, DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { openJsonField, sealJsonField } from '../security/record-cipher.mjs';
import {
  CENTRAL_ENGINE_CATALOG,
  executeEngineJob,
} from '../engines/engine-gateway.mjs';
import { validatePostForPlatform, SOCIAL_PLATFORM_SPECS } from '../engines/marketing/social-hub-engine.mjs';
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

const SwarmDecimal = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });
const VALID_BLUEPRINTS = new Set(CATALOG.robots.map((r) => r.id));
const VALID_ENGINES = new Set(Object.keys(CENTRAL_ENGINE_CATALOG));

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const sha256Canonical = (value) => {
  const canonical = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  };
  return createHash('sha256').update(canonical(value)).digest('hex');
};

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_swarm_${++spSeq}`;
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

function requireAuthorizedSwarmActor(actor, allowedRoles = ['SUPER_ADMIN', 'OPS_COMMANDER', 'WORLD_SERVICE']) {
  if (
    !actor ||
    !allowedRoles.includes(actor.role) ||
    typeof actor.id !== 'string' ||
    !actor.id.trim()
  ) {
    throw new DomainError('Authorized sovereign swarm actor required', 403);
  }
}

function cleanText(val, key, max = 240) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

function assertSwarmsNotHalted(db, world = null) {
  try {
    const globalKs = get(db, `SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'`);
    if (globalKs?.engaged === 1) {
      throw new DomainError(`Global Kill-Switch engaged: ${globalKs.reason || 'Swarms halted'}`, 503);
    }
    if (world && world !== 'owner' && world !== 'intelligence') {
      const hold = get(db, `SELECT engine_hold, reason FROM executive_world_overrides WHERE world=?`, world);
      if (hold?.engine_hold === 1) {
        throw new DomainError(`World '${world}' is held by Executive Command: ${hold.reason || 'restricted'}`, 403);
      }
    }
  } catch (err) {
    if (err instanceof DomainError) throw err;
    if (!String(err?.message || '').includes('no such table')) throw err;
  }
}

export const SWARM_FUNCTIONAL_ROLES = Object.freeze({
  SUPERVISION: Object.freeze({ key: 'SUPERVISION', labelAr: 'إشراف وقيادة القسم', labelEn: 'Section Supervision & Command' }),
  MONITORING: Object.freeze({ key: 'MONITORING', labelAr: 'مراقبة ورصد الجودة والأداء', labelEn: 'Live Quality & Performance Monitoring' }),
  MAINTENANCE: Object.freeze({ key: 'MAINTENANCE', labelAr: 'صيانة واستقرار وفحص الأعطال', labelEn: 'Proactive Maintenance & Self-Checks' }),
  GUIDANCE: Object.freeze({ key: 'GUIDANCE', labelAr: 'إرشاد وتوجيه ذكي للمستخدمين', labelEn: 'User & Workflow Guidance' }),
  ANALYSIS: Object.freeze({ key: 'ANALYSIS', labelAr: 'تحليل دقيق للبيانات والمؤشرات', labelEn: 'Deterministic Data & KPI Analysis' }),
  STUDY_RESEARCH: Object.freeze({ key: 'STUDY_RESEARCH', labelAr: 'دراسة معمّقة وبحوث تخصصية', labelEn: 'Deep Feasibility & Domain Study' }),
  ENGINEERING_BUILD: Object.freeze({ key: 'ENGINEERING_BUILD', labelAr: 'برمجة وتطوير وإنشاء الأدوات', labelEn: 'Software Engineering & Tool Building' }),
  CREATIVE_DESIGN: Object.freeze({ key: 'CREATIVE_DESIGN', labelAr: 'تصميم وإنشاء بصري ومطبوعات', labelEn: 'Visual Design, Branding & Creation' }),
  MARKETING_ADS: Object.freeze({ key: 'MARKETING_ADS', labelAr: 'تسويق وإعلان وترويج تخصصي', labelEn: 'Specialized Marketing & Advertising' }),
  EXTERNAL_DATA_HARVEST: Object.freeze({ key: 'EXTERNAL_DATA_HARVEST', labelAr: 'جلب بيانات ومعلومات مفتوحة المصدر لكل شبر', labelEn: 'Open-Source Geo & Market Data Harvesting' }),
  FOLLOWER_USER_ACQUISITION: Object.freeze({ key: 'FOLLOWER_USER_ACQUISITION', labelAr: 'جذب متابعين ومستخدمين ونمو الجمهور', labelEn: 'Organic Follower & User Acquisition' }),
  SOCIAL_MEDIA_MANAGEMENT: Object.freeze({ key: 'SOCIAL_MEDIA_MANAGEMENT', labelAr: 'إدارة وجدولة منصات التواصل الاجتماعي', labelEn: 'Multi-Platform Social Media Command' }),
});

export const ZERO_COST_SWARM_GENES = Object.freeze([
  Object.freeze({
    code: 'custom.swarm.zero-cost-open-source-core',
    nameAr: 'نواة التشغيل المجاني المفتوح بصفر تكلفة',
    nameEn: 'Zero-Cost Open-Source Deterministic Core',
    category: 'sovereign-swarms',
    kind: 'BEHAVIORAL_DIRECTIVE',
    description: 'يشغّل الروبوت عبر المحركات الحتمية المحلية والمصادر المفتوحة بصفر تكلفة ودون استدعاء نماذج مدفوعة.',
  }),
  Object.freeze({
    code: 'custom.swarm.service-domain-mastery',
    nameAr: 'احتراف التخصص الدقيق للقسم والخدمة',
    nameEn: 'Per-Section & Per-Service Domain Mastery',
    category: 'sovereign-swarms',
    kind: 'DOMAIN_CAPABILITY',
    description: 'يربط الروبوت حصريًا بمعايير ومحركات الخدمة المكلّف بها داخل القسم لمنع التشتت وضمان أعلى دقة.',
  }),
  Object.freeze({
    code: 'custom.swarm.geo-microcell-harvester',
    nameAr: 'مسح وجلب بيانات الأحياء والخلايا الجغرافية والإيجارية',
    nameEn: 'Micro-Cell Geo, Population, Competitor & Rental Harvester',
    category: 'sovereign-swarms',
    kind: 'TOOL_ADAPTER',
    description: 'يجمع ويطابق بيانات السكان والمنافسين والأنشطة والنطاقات الإيجارية من المصادر المفتوحة لتغذية خريطة جنان.',
  }),
  Object.freeze({
    code: 'custom.swarm.multi-platform-social-growth',
    nameAr: 'إدارة منصات التواصل وجذب المتابعين والمستخدمين النظامي',
    nameEn: 'Compliant 8-Platform Social Command & Organic Follower Growth',
    category: 'sovereign-swarms',
    kind: 'DOMAIN_CAPABILITY',
    description: 'يدير جدولة المحتوى وخطافات الجذب وروابط الإحالة عبر 8 منصات تواصل التزامًا كاملًا بسياسات المنصات دون سبام.',
  }),
  Object.freeze({
    code: 'custom.swarm.section-supervision-maintenance',
    nameAr: 'الإشراف والمراقبة والصيانة والإرشاد داخل الأقسام',
    nameEn: 'Section Supervision, Monitoring, Maintenance & Guidance',
    category: 'sovereign-swarms',
    kind: 'SAFETY_GUARD',
    description: 'يراقب دقة المخرجات، يرشد مسار الخدمة، ويجري فحوص الصيانة الاستباقية مع عزل كامل لبيانات العملاء.',
  }),
]);

const RAW_SOVEREIGN_SWARMS = [
  // =========================================================================
  // WING A — INTERNAL WORLD, SECTION & PER-SERVICE SPECIALIST SWARMS (8 Swarms / 38 Robots)
  // =========================================================================
  {
    swarmKey: 'INT_BIZ_MARKET_SECRETS',
    wing: 'INTERNAL',
    world: 'business',
    sectionKey: 'market-secrets',
    sectionAr: 'قسم أسرار السوق والخريطة (عالم حلول الأعمال)',
    nameAr: 'سرب أسرار السوق ودراسات الجدوى والمواقع',
    nameEn: 'Market Secrets, Feasibility & Site Suitability Swarm',
    missionAr: 'تخصيص روبوت محترف لكل خدمة في قسم أسرار السوق مع مشرف قسم يضمن دقة قراءات الخريطة والجدوى والمنافسين.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'market-secrets-supervisor',
        nameAr: 'مشرف ومراقب قسم أسرار السوق',
        roleKey: 'SUPERVISION',
        serviceKey: 'section-command',
        serviceAr: 'إشراف ومراقبة قسم أسرار السوق',
        blueprintId: 'platform.feasibility.coordinator',
        specialization: 'market-secrets-supervision',
        domainKeys: ['business', 'finance'],
        boundEngines: ['risk-decision', 'sector-metrics'],
      },
      {
        slotKey: 'site-suitability-specialist',
        nameAr: 'متخصص خدمة ملاءمة الموقع الجغرافي',
        roleKey: 'ANALYSIS',
        serviceKey: 'site-suitability',
        serviceAr: 'خدمة ملاءمة الموقع',
        blueprintId: 'platform.spatial-maps.analyst',
        specialization: 'site-suitability-mastery',
        domainKeys: ['business', 'science-engineering'],
        boundEngines: ['site-suitability', 'geofence-catchment', 'spatial-routing'],
      },
      {
        slotKey: 'feasibility-study-specialist',
        nameAr: 'متخصص خدمة دراسة الجدوى المالية والتشغيلية',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'feasibility-study',
        serviceAr: 'خدمة دراسة الجدوى الشاملة',
        blueprintId: 'platform.feasibility.analyst',
        specialization: 'feasibility-study-mastery',
        domainKeys: ['finance', 'business'],
        boundEngines: ['financial-feasibility', 'operational-feasibility', 'risk-decision'],
      },
      {
        slotKey: 'market-analysis-specialist',
        nameAr: 'متخصص خدمة تحليل السوق والطلب والفجوات',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'market-analysis',
        serviceAr: 'خدمة تحليل السوق والطلب',
        blueprintId: 'platform.market-intelligence.analyst',
        specialization: 'market-demand-and-gap-mastery',
        domainKeys: ['business', 'marketing'],
        boundEngines: ['market-demand', 'opportunity-gap', 'sector-metrics'],
      },
      {
        slotKey: 'competitor-analysis-specialist',
        nameAr: 'متخصص خدمة تحليل المنافسين والتموضع',
        roleKey: 'ANALYSIS',
        serviceKey: 'competitor-analysis',
        serviceAr: 'خدمة تحليل المنافسين',
        blueprintId: 'platform.market-intelligence.explorer',
        specialization: 'competitor-intelligence-mastery',
        domainKeys: ['business', 'sales'],
        boundEngines: ['competitor-analysis', 'site-suitability'],
      },
    ],
  },
  {
    swarmKey: 'INT_BIZ_HIDDEN_KHABAYA',
    wing: 'INTERNAL',
    world: 'business',
    sectionKey: 'hidden-insights',
    sectionAr: 'قسم جنان تكشف خبايا منشأتك (عالم حلول الأعمال)',
    nameAr: 'سرب تشخيص خبايا المنشأة وتسربات الأرباح والجاهزية التمويلية',
    nameEn: 'Enterprise Khabaya, Profit Leaks & Financing Readiness Swarm',
    missionAr: 'روبوتات تدقيق وتحليل متخصصة لكل خدمة من خدمات كشف الخبايا مع صيانة وفحص دقة الحسابات العشرية.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'khabaya-supervisor-maintenance',
        nameAr: 'مشرف ومراقب صيانة محركات خبايا المنشأة',
        roleKey: 'MAINTENANCE',
        serviceKey: 'khabaya-command',
        serviceAr: 'إشراف وصيانة قسم خبايا المنشأة',
        blueprintId: 'platform.payments-finance.auditor',
        specialization: 'khabaya-diagnostics-supervision',
        domainKeys: ['finance', 'business'],
        boundEngines: ['comprehensive-khabaya', 'sector-metrics'],
      },
      {
        slotKey: 'financing-readiness-specialist',
        nameAr: 'متخصص خدمة قبل أن تطلب تمويلًا (الجاهزية التمويلية)',
        roleKey: 'ANALYSIS',
        serviceKey: 'financing-readiness',
        serviceAr: 'خدمة الجاهزية للتمويل (DSCR & السيولة)',
        blueprintId: 'platform.payments-finance.analyst',
        specialization: 'financing-readiness-dscr',
        domainKeys: ['finance', 'business'],
        boundEngines: ['financing-readiness', 'risk-decision'],
      },
      {
        slotKey: 'profit-leaks-specialist',
        nameAr: 'متخصص خدمة كشف تسربات الأرباح والهدر',
        roleKey: 'ANALYSIS',
        serviceKey: 'profit-leaks',
        serviceAr: 'خدمة كشف تسرب الأرباح',
        blueprintId: 'platform.payments-finance.auditor',
        specialization: 'profit-leaks-forensics',
        domainKeys: ['finance', 'business'],
        boundEngines: ['profit-leaks', 'sector-metrics'],
      },
      {
        slotKey: 'selling-at-loss-specialist',
        nameAr: 'متخصص خدمة هل كل ما تشتريه يباع (البيع بخسارة والمخزون)',
        roleKey: 'ANALYSIS',
        serviceKey: 'selling-at-loss',
        serviceAr: 'خدمة كشف البيع بخسارة والفرع المريض',
        blueprintId: 'platform.feasibility.analyst',
        specialization: 'sku-margin-and-inventory-health',
        domainKeys: ['finance', 'sales'],
        boundEngines: ['selling-at-loss', 'profit-leaks'],
      },
      {
        slotKey: 'comprehensive-khabaya-specialist',
        nameAr: 'متخصص خدمة التحليل الشامل للمنشأة والفروع',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'comprehensive-analysis',
        serviceAr: 'خدمة التحليل الشامل للمنشأة',
        blueprintId: 'platform.platform-operations.analyst',
        specialization: 'enterprise-comprehensive-diagnostics',
        domainKeys: ['business', 'finance'],
        boundEngines: ['comprehensive-khabaya', 'financing-readiness', 'profit-leaks'],
      },
      {
        slotKey: 'workforce-field-reps-specialist',
        nameAr: 'متخصص خدمتي أداء الموظفين وكفاءة المندوبين الميدانيين',
        roleKey: 'MONITORING',
        serviceKey: 'employee-and-field-reps',
        serviceAr: 'خدمة كفاءة الموظفين والمندوبين الميدانيين',
        blueprintId: 'platform.platform-operations.coordinator',
        specialization: 'workforce-and-field-reps-efficiency',
        domainKeys: ['business', 'sales'],
        boundEngines: ['employee-performance', 'field-reps', 'spatial-routing'],
      },
    ],
  },
  {
    swarmKey: 'INT_BIZ_ELEVATE_GROWTH',
    wing: 'INTERNAL',
    world: 'business',
    sectionKey: 'elevate',
    sectionAr: 'قسم جنان ترتقي بمنشأتك (عالم حلول الأعمال)',
    nameAr: 'سرب إدارة الأموال الذكية والنمو والامتياز التجاري',
    nameEn: 'Smart Money, Business Growth & Franchise Elevation Swarm',
    missionAr: 'تخصيص محترفين لخدمات التدفقات النقدية، خطط التوسع، معالجة التعثر، والامتياز التجاري والمستثمرين.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'elevate-supervisor-guide',
        nameAr: 'مشرف ومرشد قسم الارتقاء بالمنشأة',
        roleKey: 'GUIDANCE',
        serviceKey: 'elevate-command',
        serviceAr: 'إشراف وإرشاد قسم الارتقاء',
        blueprintId: 'platform.user-experience.coordinator',
        specialization: 'enterprise-elevation-guidance',
        domainKeys: ['business', 'finance'],
        boundEngines: ['risk-decision', 'opportunity-gap'],
      },
      {
        slotKey: 'smart-money-specialist',
        nameAr: 'متخصص خدمة جنان تدير أموالك (التدفق النقدي والالتزامات)',
        roleKey: 'ANALYSIS',
        serviceKey: 'smart-money',
        serviceAr: 'خدمة إدارة الأموال الذكية وعدم إنهاك المنشأة',
        blueprintId: 'platform.payments-finance.analyst',
        specialization: 'cashflow-and-obligation-shield',
        domainKeys: ['finance', 'business'],
        boundEngines: ['financing-readiness', 'financial-feasibility', 'risk-decision'],
      },
      {
        slotKey: 'business-growth-specialist',
        nameAr: 'متخصص خدمة جنان تنمّي أعمالك (التوسع والفروع الجديدة)',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'business-growth',
        serviceAr: 'خدمة نمو الأعمال والتوسع المدروس',
        blueprintId: 'platform.geo-expansion.analyst',
        specialization: 'branch-expansion-and-growth',
        domainKeys: ['business', 'marketing'],
        boundEngines: ['opportunity-gap', 'market-demand', 'site-suitability'],
      },
      {
        slotKey: 'business-remediation-specialist',
        nameAr: 'متخصص خدمة جنان تعالج مشكلات منشأتك',
        roleKey: 'MAINTENANCE',
        serviceKey: 'business-problems',
        serviceAr: 'خدمة الخطط العلاجية وإيقاف النزيف التشغيلي',
        blueprintId: 'platform.platform-operations.auditor',
        specialization: 'operational-turnaround-remediation',
        domainKeys: ['business', 'finance'],
        boundEngines: ['profit-leaks', 'operational-feasibility', 'comprehensive-khabaya'],
      },
      {
        slotKey: 'franchise-investors-specialist',
        nameAr: 'متخصص خدمة الامتياز التجاري وجاهزية المستثمرين',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'franchise-investors',
        serviceAr: 'خدمة الامتياز التجاري والملف الاستثماري',
        blueprintId: 'platform.feasibility.analyst',
        specialization: 'franchise-and-investor-readiness',
        domainKeys: ['business', 'finance', 'law'],
        boundEngines: ['financial-feasibility', 'sector-metrics', 'documents'],
      },
    ],
  },
  {
    swarmKey: 'INT_MAP_SPATIAL_CORE',
    wing: 'INTERNAL',
    world: 'business',
    sectionKey: 'jenan-map-core',
    sectionAr: 'قسم خريطة جنان المركزية (المصدر المصدِّر للعوالم)',
    nameAr: 'سرب خريطة جنان المركزية وتصدير الذكاء المكاني والإيجاري',
    nameEn: 'Jenan Map Core & Cross-World Spatial/Rental Exporter Swarm',
    missionAr: 'إدارة طبقات الخريطة الـ 14، صيانة دقة الإحداثيات، وتصدير بطاقة الموقع الموحدة (السكان، المنافسين، الأنشطة، الإيجارات) لكل العوالم.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'map-core-supervisor',
        nameAr: 'مشرف ومراقب خريطة جنان المركزية',
        roleKey: 'SUPERVISION',
        serviceKey: 'map-supervision',
        serviceAr: 'إشراف ومراقبة إصدارات الخريطة',
        blueprintId: 'platform.spatial-maps.coordinator',
        specialization: 'map-release-and-export-governance',
        domainKeys: ['science-engineering', 'business'],
        boundEngines: ['map-layers', 'site-suitability'],
      },
      {
        slotKey: 'map-layers-maintenance-engineer',
        nameAr: 'مهندس صيانة وحوكمة طبقات الخريطة والتغطية الدولية',
        roleKey: 'MAINTENANCE',
        serviceKey: 'map-layers-governance',
        serviceAr: 'فحص وصيانة طبقات المباني والطرق والسكان والأنشطة',
        blueprintId: 'platform.infrastructure.auditor',
        specialization: 'gis-layers-and-coverage-maintenance',
        domainKeys: ['science-engineering', 'programming-ai'],
        boundEngines: ['map-layers', 'geofence-catchment'],
      },
      {
        slotKey: 'map-routing-isochrone-engineer',
        nameAr: 'مهندس المسارات المكانية ونطاقات زمن الوصول',
        roleKey: 'ENGINEERING_BUILD',
        serviceKey: 'spatial-routing-isochrone',
        serviceAr: 'حساب المسافات وزمن الوصول الفعلي ونطاقات الجذب',
        blueprintId: 'platform.spatial-maps.analyst',
        specialization: 'routing-and-isochrone-engineering',
        domainKeys: ['science-engineering', 'programming-ai'],
        boundEngines: ['spatial-routing', 'geofence-catchment'],
      },
      {
        slotKey: 'map-rental-world-exporter',
        nameAr: 'محلل المؤشرات الإيجارية ومصدّر بطاقة الخريطة للعوالم',
        roleKey: 'ANALYSIS',
        serviceKey: 'map-intelligence-exporter',
        serviceAr: 'تصدير السكان والمنافسين والنطاقات الإيجارية لعالم الأعمال والبرمجيات',
        blueprintId: 'platform.geo-expansion.analyst',
        specialization: 'spatial-rental-synthesis-and-export',
        domainKeys: ['business', 'finance'],
        boundEngines: ['site-suitability', 'map-layers'],
      },
    ],
  },
  {
    swarmKey: 'INT_SOFTWARE_TOOLS_ENGINES',
    wing: 'INTERNAL',
    world: 'software',
    sectionKey: 'software-world-tools',
    sectionAr: 'عالم البرمجيات والأدوات (tools.jenanpro.sa)',
    nameAr: 'سرب البرمجة ومحركات المستندات وجنان تنظيف وحماية الأسرة',
    nameEn: 'Software Engineering, Document Engines & Jenan Clean Swarm',
    missionAr: 'برمجة وصيانة وتشغيل أدوات عالم البرمجيات ومختبرات PDF وWord وExcel والأرشفة وجنان تنظيف بصفر تكلفة.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'software-builder-architect',
        nameAr: 'مبرمج ومنشئ أدوات ومحركات عالم البرمجيات',
        roleKey: 'ENGINEERING_BUILD',
        serviceKey: 'software-engineering-foundry',
        serviceAr: 'برمجة وتطوير وإنشاء الأدوات البرمجية',
        blueprintId: 'platform.software-engineering.inventor',
        specialization: 'zero-cost-software-tools-engineering',
        domainKeys: ['programming-ai', 'science-engineering'],
        boundEngines: ['files', 'pdf', 'sheets', 'docs'],
      },
      {
        slotKey: 'pdf-docs-engine-specialist',
        nameAr: 'متخصص خدمات مختبر PDF ومستندات Word الرسمية',
        roleKey: 'ENGINEERING_BUILD',
        serviceKey: 'jenan-pdf-and-doc',
        serviceAr: 'دمج وتقسيم وضغط PDF وتحويل وإنشاء DOCX ثنائي اللغة',
        blueprintId: 'platform.software-engineering.inventor',
        specialization: 'bilingual-pdf-and-docx-processing',
        domainKeys: ['programming-ai', 'languages'],
        boundEngines: ['pdf', 'docs', 'documents'],
      },
      {
        slotKey: 'sheets-archive-qr-specialist',
        nameAr: 'متخصص خدمات الجداول الدقيقة والأرشفة والصور ورموز QR',
        roleKey: 'ANALYSIS',
        serviceKey: 'jenan-xls-img-zip',
        serviceAr: 'تنظيف وتحويل Excel/CSV وفحص ZIP الآمن وتحويل الصور',
        blueprintId: 'platform.data-sourcing.analyst',
        specialization: 'precision-sheets-and-archive-guard',
        domainKeys: ['programming-ai', 'finance'],
        boundEngines: ['sheets', 'files'],
      },
      {
        slotKey: 'jenan-clean-family-specialist',
        nameAr: 'متخصص خدمة جنان برو تنظيف ورادار الخصوصية وحماية الأسرة',
        roleKey: 'MONITORING',
        serviceKey: 'jenan-clean-guard',
        serviceAr: 'تنظيف جهات الاتصال بلا دمج خاطئ ورادار الخصوصية وحماية الأسرة',
        blueprintId: 'platform.defensive-security.auditor',
        specialization: 'zero-false-merge-clean-and-privacy',
        domainKeys: ['cybersecurity', 'programming-ai'],
        boundEngines: ['clean', 'files'],
      },
      {
        slotKey: 'software-world-qa-maintenance',
        nameAr: 'مشرف صيانة ومراقبة وإرشاد عالم البرمجيات',
        roleKey: 'MAINTENANCE',
        serviceKey: 'software-maintenance-guidance',
        serviceAr: 'صيانة استقرار الأدوات وإرشاد المستخدمين في عالم البرمجيات',
        blueprintId: 'platform.quality-testing.auditor',
        specialization: 'software-world-qa-and-maintenance',
        domainKeys: ['programming-ai', 'cybersecurity'],
        boundEngines: ['files', 'clean'],
      },
    ],
  },
  {
    swarmKey: 'INT_DESIGN_CREATIVE_STUDIO',
    wing: 'INTERNAL',
    world: 'software',
    sectionKey: 'design-and-creation-studio',
    sectionAr: 'قسم التصميم والإنشاء والهوية البصرية والطباعة (300 DPI)',
    nameAr: 'سرب التصميم الجرافيكي والهوية البصرية والوثائق التنفيذية',
    nameEn: 'Brand Identity, 300-DPI Print, Brochures & Official Documents Swarm',
    missionAr: 'تصميم وإنشاء الشعارات المتجهة، الهويات البصرية، البروشورات، الملفات التعريفية، الكاروسيل، والسير الذاتية ATS.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'brand-logo-designer',
        nameAr: 'مصمم الشعارات المتجهة SVG والهوية البصرية المتكاملة',
        roleKey: 'CREATIVE_DESIGN',
        serviceKey: 'brand-logo-kit',
        serviceAr: 'تصميم الشعارات ودليل الهوية والألوان والخطوط',
        blueprintId: 'frontier.creative-industries.inventor',
        specialization: 'vector-brand-identity-design',
        domainKeys: ['design', 'marketing'],
        boundEngines: ['brand', 'creative'],
      },
      {
        slotKey: 'brochure-profile-creator',
        nameAr: 'منشئ البروشورات المطوية والملف التعريفي والكاروسيل',
        roleKey: 'CREATIVE_DESIGN',
        serviceKey: 'brochure-company-profile',
        serviceAr: 'إنشاء البروشورات وملفات الشركات وسلاسل الكاروسيل',
        blueprintId: 'frontier.creative-industries.inventor',
        specialization: 'editorial-brochure-and-carousel-design',
        domainKeys: ['design', 'business'],
        boundEngines: ['brochure', 'creative'],
      },
      {
        slotKey: 'official-letters-cv-designer',
        nameAr: 'مصمم الخطابات التنفيذية الرسمية والسير الذاتية ATS',
        roleKey: 'CREATIVE_DESIGN',
        serviceKey: 'official-letters-ats-cv',
        serviceAr: 'إنشاء الخطابات الرسمية المروّسة وفحص وتصميم السيرة الذاتية ATS',
        blueprintId: 'platform.user-experience.inventor',
        specialization: 'executive-documents-and-ats-cv',
        domainKeys: ['design', 'languages', 'business'],
        boundEngines: ['documents', 'pdf'],
      },
      {
        slotKey: 'creative-studio-supervisor',
        nameAr: 'مشرف ومراقب جودة الطباعة 300 DPI وتناسق التصاميم',
        roleKey: 'SUPERVISION',
        serviceKey: 'creative-print-qa',
        serviceAr: 'مراجعة الدقة الطباعية وتناسق الخطوط العربية والإنجليزية',
        blueprintId: 'frontier.creative-industries.coordinator',
        specialization: 'print-300dpi-and-typography-supervision',
        domainKeys: ['design'],
        boundEngines: ['creative', 'brand', 'brochure'],
      },
    ],
  },
  {
    swarmKey: 'INT_WORLD_GUIDANCE_PROMO',
    wing: 'INTERNAL',
    world: 'marketing',
    sectionKey: 'internal-guidance-and-marketing',
    sectionAr: 'قسم الإرشاد والتسويق والإعلان الداخلي عبر الأقسام',
    nameAr: 'سرب إرشاد المستخدمين والتسويق والإعلان الداخلي للخدمات',
    nameEn: 'In-Platform User Guidance, Service Promotion & Funnel Analysis Swarm',
    missionAr: 'إرشاد الزوار والعملاء داخل كل قسم وخدمة، صياغة الإعلانات والعروض الداخلية للأقسام، وتحليل رحلة التحويل.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'in-world-user-guide',
        nameAr: 'مرشد المستخدمين الذكي لشرح الخدمات واختيار الأداة المناسبة',
        roleKey: 'GUIDANCE',
        serviceKey: 'smart-service-concierge',
        serviceAr: 'إرشاد العميل خطوة بخطوة داخل حلول الأعمال والبرمجيات',
        blueprintId: 'platform.user-experience.coordinator',
        specialization: 'bilingual-service-onboarding-guidance',
        domainKeys: ['business', 'languages'],
        boundEngines: ['documents', 'brochure'],
      },
      {
        slotKey: 'section-marketing-copywriter',
        nameAr: 'متخصص التسويق والإعلان الداخلي لخدمات وأقسام المنصة',
        roleKey: 'MARKETING_ADS',
        serviceKey: 'internal-service-promotions',
        serviceAr: 'صناعة الرسائل الإعلانية والبطاقات الترويجية لكل خدمة',
        blueprintId: 'frontier.creative-industries.analyst',
        specialization: 'service-value-proposition-marketing',
        domainKeys: ['marketing', 'sales', 'design'],
        boundEngines: ['creative', 'brochure', 'web'],
      },
      {
        slotKey: 'funnel-referral-analyst',
        nameAr: 'محلل ودراسة رحلة العميل وبرنامج الإحالات والتحويل',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'conversion-and-referral-study',
        serviceAr: 'تحليل نقاط التوقف في رحلة الزائر ورفع كفاءة الإحالات',
        blueprintId: 'platform.market-intelligence.coordinator',
        specialization: 'funnel-conversion-and-referral-analytics',
        domainKeys: ['sales', 'marketing'],
        boundEngines: ['ads', 'web'],
      },
      {
        slotKey: 'ux-clarity-monitor',
        nameAr: 'مراقب وضوح الواجهات وسهولة الوصول في جميع الأقسام',
        roleKey: 'MONITORING',
        serviceKey: 'ux-accessibility-monitor',
        serviceAr: 'مراقبة سلاسة التجربة وثبات الثيمات العربية والإنجليزية',
        blueprintId: 'platform.quality-testing.auditor',
        specialization: 'rtl-ltr-ux-quality-monitoring',
        domainKeys: ['design', 'programming-ai'],
        boundEngines: ['web'],
      },
    ],
  },
  {
    swarmKey: 'INT_ISOLATED_SECTIONS_GUARD',
    wing: 'INTERNAL',
    world: 'stores',
    sectionKey: 'isolated-worlds-and-immunity',
    sectionAr: 'الأقسام والعوالم المعزولة ومراقبة وصيانة السيادة',
    nameAr: 'سرب الأقسام المعزولة (المتاجر، السوق، الوظائف، الأكاديمية) والصيانة السيادية',
    nameEn: 'Isolated Worlds, Immunity Watchdog & Zero-Cost Governance Swarm',
    missionAr: 'تغطية الأقسام المعزولة بروبورات متخصصة مع مراقبة مستمرة لعزل البيانات ومناعة العوالم وسقف الصفر تكلفة.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'stores-world-specialist',
        nameAr: 'متخصص قسم وعالم المتاجر واقتصاديات الوحدات',
        roleKey: 'ANALYSIS',
        serviceKey: 'stores-unit-economics',
        serviceAr: 'تحليل هوامش المتاجر ومواقع المستودعات وهوية المتجر',
        blueprintId: 'platform.geo-expansion.analyst',
        specialization: 'stores-economics-and-fulfillment',
        domainKeys: ['business', 'sales', 'design'],
        boundEngines: ['selling-at-loss', 'profit-leaks', 'brand', 'web'],
      },
      {
        slotKey: 'market-world-specialist',
        nameAr: 'متخصص قسم سوق جنان والفرص التجارية',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'jenan-market-opportunities',
        serviceAr: 'دراسة الفرص والعرض والطلب في سوق جنان',
        blueprintId: 'platform.market-intelligence.analyst',
        specialization: 'marketplace-supply-demand-matching',
        domainKeys: ['business', 'sales'],
        boundEngines: ['competitor-analysis', 'market-demand', 'opportunity-gap'],
      },
      {
        slotKey: 'talent-academy-programs-specialist',
        nameAr: 'متخصص أقسام الوظائف والمواهب والأكاديمية وبرامج جنان',
        roleKey: 'GUIDANCE',
        serviceKey: 'talent-academy-programs',
        serviceAr: 'إرشاد وتقييم المسارات المهنية والشهادات وبرامج التأهيل',
        blueprintId: 'platform.academy.coordinator',
        specialization: 'talent-matching-and-academy-tracks',
        domainKeys: ['business', 'languages'],
        boundEngines: ['documents', 'pdf'],
      },
      {
        slotKey: 'world-immunity-maintenance-watchdog',
        nameAr: 'مراقب وصيانة مناعة العوالم ومنع تداخل بيانات العملاء',
        roleKey: 'MAINTENANCE',
        serviceKey: 'zero-bleed-immunity-maintenance',
        serviceAr: 'مراقبة العزل التام بين العوالم والزوار وفحص الجسر المشفر',
        blueprintId: 'platform.defensive-security.auditor',
        specialization: 'multi-world-isolation-and-zero-bleed',
        domainKeys: ['cybersecurity', 'programming-ai'],
        boundEngines: ['files', 'profit-leaks'],
      },
      {
        slotKey: 'zero-cost-governance-supervisor',
        nameAr: 'مشرف الانضباط المالي وضمان التشغيل بصفر تكلفة',
        roleKey: 'SUPERVISION',
        serviceKey: 'zero-cost-budget-supervisor',
        serviceAr: 'إشراف صارم على عدم استهلاك أي واجهات مدفوعة وضبط الأداء',
        blueprintId: 'platform.robot-governance.auditor',
        specialization: 'zero-cost-constitutional-governance',
        domainKeys: ['finance', 'cybersecurity'],
        boundEngines: ['profit-leaks'],
      },
    ],
  },

  // =========================================================================
  // WING B — EXTERNAL HARVESTING, ADS, FOLLOWER GROWTH & SOCIAL SWARMS (4 Swarms / 14 Robots)
  // =========================================================================
  {
    swarmKey: 'EXT_GEO_RENTAL_HARVESTER',
    wing: 'EXTERNAL',
    world: 'business',
    sectionKey: 'external-geo-and-rental-harvesting',
    sectionAr: 'السرب الخارجي الأول: المسح الجغرافي والإيجاري المفتوح لكل شبر بالمنطقة',
    nameAr: 'سرب جلب البيانات المكانية والسكان والمنافسين والمؤشرات الإيجارية (بصفر تكلفة)',
    nameEn: 'Zero-Cost Regional Geo, Population, Competitor & Rental Harvester Swarm',
    missionAr: 'الانطلاق على أي منطقة أو مدينة أو حي لجلب بيانات السكان (Kontur H3)، الأنشطة والمنافسين (OpenStreetMap)، والمؤشرات والنطاقات الإيجارية المفتوحة لتغذية خريطة جنان وتصديرها لكل العوالم.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'ext-population-h3-scout',
        nameAr: 'مستكشف الخلايا السكانية الدقيقة (شبكة Kontur H3 كل 400 متر)',
        roleKey: 'EXTERNAL_DATA_HARVEST',
        serviceKey: 'h3-population-harvester',
        serviceAr: 'جلب الكثافة السكانية وتوزيع التجمعات لكل مربع بالمنطقة',
        blueprintId: 'platform.data-sourcing.explorer',
        specialization: 'open-population-grid-harvesting',
        domainKeys: ['science-engineering', 'business'],
        boundEngines: ['site-suitability', 'geofence-catchment'],
      },
      {
        slotKey: 'ext-pois-competitors-road-scout',
        nameAr: 'مستكشف الأنشطة التجارية والمنافسين وتصنيف الشوارع المفتوح',
        roleKey: 'EXTERNAL_DATA_HARVEST',
        serviceKey: 'osm-venues-and-arterials-harvester',
        serviceAr: 'مسح المحلات والمنافسين والشوارع التجارية الرئيسية والفرعية',
        blueprintId: 'platform.spatial-maps.explorer',
        specialization: 'open-venues-competitors-and-roads-harvesting',
        domainKeys: ['business', 'science-engineering'],
        boundEngines: ['site-suitability', 'map-layers', 'competitor-analysis'],
      },
      {
        slotKey: 'ext-rental-purchasing-power-scout',
        nameAr: 'راصد المؤشرات الإيجارية العقارية والقوة الشرائية المفتوحة',
        roleKey: 'EXTERNAL_DATA_HARVEST',
        serviceKey: 'open-rental-and-ppp-harvester',
        serviceAr: 'جلب ومطابقة متوسط ونطاق إيجار المتر التجاري والمكتبي والسكني حسب الحي والمدينة',
        blueprintId: 'platform.geo-expansion.explorer',
        specialization: 'multi-country-rental-and-ppp-indexing',
        domainKeys: ['finance', 'business'],
        boundEngines: ['site-suitability', 'financial-feasibility', 'sector-metrics'],
      },
      {
        slotKey: 'ext-map-packet-verifier',
        nameAr: 'مدقق ومصدّر حزمة بيانات المنطقة الموثقة إلى خريطة جنان',
        roleKey: 'SUPERVISION',
        serviceKey: 'map-harvest-attestation',
        serviceAr: 'فحص جودة البيانات وتوقيع بطاقة المنطقة الجاهزة للتصدير للعوالم',
        blueprintId: 'platform.data-sourcing.coordinator',
        specialization: 'open-data-provenance-and-map-feed',
        domainKeys: ['science-engineering', 'cybersecurity'],
        boundEngines: ['map-layers', 'site-suitability'],
      },
    ],
  },
  {
    swarmKey: 'EXT_MARKET_OSINT_SCOUTS',
    wing: 'EXTERNAL',
    world: 'business',
    sectionKey: 'external-open-market-intelligence',
    sectionAr: 'السرب الخارجي الثاني: رصد البيانات الاقتصادية والقطاعية المفتوحة',
    nameAr: 'سرب جلب المؤشرات الاقتصادية والقطاعية ونقاط البيع المفتوحة',
    nameEn: 'Open Statistical, POS & Sector Benchmarks Harvester Swarm',
    missionAr: 'جلب البيانات الإحصائية الرسمية المفتوحة (GASTAT، SAMA POS via KAPSARC، بوابات الخليج، World Bank) لتحديث المعايير المرجعية في مركز البيانات بصفر تكلفة.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'ext-official-portals-harvester',
        nameAr: 'جامع البيانات الإحصائية والاقتصادية من البوابات الرسمية المفتوحة',
        roleKey: 'EXTERNAL_DATA_HARVEST',
        serviceKey: 'open-statistical-portals-sync',
        serviceAr: 'سحب مؤشرات السكان والدخل والسجلات التجارية ونقاط البيع المفتوحة',
        blueprintId: 'platform.data-sourcing.explorer',
        specialization: 'official-open-portals-harvesting',
        domainKeys: ['finance', 'business'],
        boundEngines: ['market-demand', 'sector-metrics'],
      },
      {
        slotKey: 'ext-sector-ratios-synthesizer',
        nameAr: 'محلل النسب المرجعية للقطاعات (نسب الإيجار والرواتب والربحية %)',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'sector-benchmark-ratios-builder',
        serviceAr: 'بناء نسب المقارنة القطاعية لكل دولة ونشاط',
        blueprintId: 'platform.market-intelligence.analyst',
        specialization: 'cross-country-sector-benchmark-synthesis',
        domainKeys: ['finance', 'business'],
        boundEngines: ['sector-metrics', 'opportunity-gap'],
      },
      {
        slotKey: 'ext-open-license-auditor',
        nameAr: 'مراقب التراخيص المفتوحة ومنع أي سحب مخالف أو بيانات شخصية',
        roleKey: 'MONITORING',
        serviceKey: 'open-data-compliance-guard',
        serviceAr: 'التحقق من قانونية المصادر المفتوحة وخلوّها التام من أي بيانات شخصية',
        blueprintId: 'platform.defensive-security.auditor',
        specialization: 'lawful-open-data-and-zero-pii-audit',
        domainKeys: ['law', 'cybersecurity'],
        boundEngines: ['risk-decision'],
      },
    ],
  },
  {
    swarmKey: 'EXT_ADS_USER_ACQUISITION',
    wing: 'EXTERNAL',
    world: 'marketing',
    sectionKey: 'external-ads-and-user-acquisition',
    sectionAr: 'السرب الخارجي الثالث: الإعلانات والتسويق الخارجي وجذب المستخدمين',
    nameAr: 'سرب الحملات الإعلانية وصفحات الهبوط وجذب المستخدمين والعملاء',
    nameEn: 'External Multi-Network Advertising, SEO Landing & User Acquisition Swarm',
    missionAr: 'تجهيز وإدارة الحملات الإعلانية عبر 6 شبكات إعلانية، إنشاء صفحات الهبوط المتوافقة مع محركات البحث SEO، وبناء مسارات جذب المستخدمين وروابط UTM.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'ext-paid-organic-ads-architect',
        nameAr: 'مهندس الحملات الإعلانية وحوكمة الميزانية عبر الشبكات الإعلانية',
        roleKey: 'MARKETING_ADS',
        serviceKey: 'multi-network-ad-campaigns',
        serviceAr: 'تصميم الحملات وضبط سقوف الإنفاق وتكلفة الاكتساب المستهدفة',
        blueprintId: 'platform.market-intelligence.coordinator',
        specialization: 'multi-network-ads-and-cpa-governance',
        domainKeys: ['marketing', 'sales'],
        boundEngines: ['ads', 'creative', 'brochure'],
      },
      {
        slotKey: 'ext-seo-landing-utm-builder',
        nameAr: 'مبرمج ومنشئ صفحات الهبوط السريعة وSEO وحزم التتبع UTM',
        roleKey: 'ENGINEERING_BUILD',
        serviceKey: 'seo-landing-and-utm-attribution',
        serviceAr: 'إنشاء صفحات هبوط ثنائية اللغة عالية التحويل مع فحص SEO وروابط UTM',
        blueprintId: 'platform.user-experience.inventor',
        specialization: 'high-conversion-landing-and-seo',
        domainKeys: ['marketing', 'programming-ai', 'design'],
        boundEngines: ['web', 'ads'],
      },
      {
        slotKey: 'ext-user-acquisition-strategist',
        nameAr: 'متخصص جذب المستخدمين الجدد وتنمية الإحالات العضوية',
        roleKey: 'FOLLOWER_USER_ACQUISITION',
        serviceKey: 'user-growth-and-referral-loops',
        serviceAr: 'تصميم مسارات استقطاب أصحاب المنشآت والمستخدمين وتحويل الزوار',
        blueprintId: 'frontier.creative-industries.coordinator',
        specialization: 'organic-user-acquisition-and-virality',
        domainKeys: ['marketing', 'sales'],
        boundEngines: ['ads', 'web', 'brochure'],
      },
    ],
  },
  {
    swarmKey: 'EXT_SOCIAL_MEDIA_COMMAND',
    wing: 'EXTERNAL',
    world: 'marketing',
    sectionKey: 'external-social-media-and-followers',
    sectionAr: 'السرب الخارجي الرابع: إدارة مواقع التواصل الـ 8 وجذب المتابعين',
    nameAr: 'سرب إدارة مواقع التواصل الاجتماعي وجذب المتابعين والتفاعل الحقيقي',
    nameEn: '8-Platform Social Media Command & Compliant Organic Follower Growth Swarm',
    missionAr: 'إدارة حسابات المنصة وجدولة المنشورات وصناعة المحتوى الجاذب للمتابعين عبر (إنستغرام، تيك توك، سناب شات، إكس، لينكدإن، يوتيوب، فيسبوك، جوجل للأعمال) بنمو حقيقي متوافق 100% مع سياسات المنصات.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'ext-social-accounts-scheduler',
        nameAr: 'مدير حسابات وجدولة النشر عبر منصات التواصل الـ 8',
        roleKey: 'SOCIAL_MEDIA_MANAGEMENT',
        serviceKey: 'social-8platform-publishing',
        serviceAr: 'ضبط مقاسات وشروط كل منصة وجدولة التقويم التحريري المعتمد',
        blueprintId: 'frontier.creative-industries.coordinator',
        specialization: 'multi-platform-social-publishing-command',
        domainKeys: ['marketing', 'languages'],
        boundEngines: ['social', 'creative'],
      },
      {
        slotKey: 'ext-follower-magnet-creator',
        nameAr: 'صانع المحتوى التفاعلي وسلاسل الكاروسيل والخطافات لجذب المتابعين',
        roleKey: 'FOLLOWER_USER_ACQUISITION',
        serviceKey: 'organic-follower-magnet-content',
        serviceAr: 'ابتكار سلاسل محتوى عالي القيمة يجذب متابعين حقيقيين ويحوّلهم لمستخدمين',
        blueprintId: 'frontier.creative-industries.inventor',
        specialization: 'viral-educational-content-and-follower-growth',
        domainKeys: ['marketing', 'design'],
        boundEngines: ['social', 'brochure', 'creative'],
      },
      {
        slotKey: 'ext-social-growth-conversion-analyst',
        nameAr: 'محلل نمو المتابعين والتفاعل وتحويل الجمهور إلى المنصة',
        roleKey: 'ANALYSIS',
        serviceKey: 'social-engagement-to-signup-analytics',
        serviceAr: 'قياس أداء المحتوى وربط نمو المتابعين بزيارات وتسجيلات المنصة',
        blueprintId: 'platform.market-intelligence.analyst',
        specialization: 'social-audience-growth-and-attribution',
        domainKeys: ['marketing', 'sales'],
        boundEngines: ['social', 'ads'],
      },
      {
        slotKey: 'ext-social-policy-reputation-guard',
        nameAr: 'مراقب السمعة والالتزام الصارم بسياسات منصات التواصل (صفر سبام)',
        roleKey: 'MONITORING',
        serviceKey: 'social-compliance-and-brand-safety',
        serviceAr: 'منع أي ممارسات سبام أو متابعين وهميين وحماية سمعة وحسابات جنان الرسمية',
        blueprintId: 'platform.robot-governance.coordinator',
        specialization: 'social-platform-compliance-and-brand-safety',
        domainKeys: ['marketing', 'law'],
        boundEngines: ['social'],
      },
    ],
  },
  {
    swarmKey: 'EXT_WORLD_EXCELLENCE_RD',
    wing: 'EXTERNAL',
    world: 'business',
    sectionKey: 'world-excellence-and-prestige-rd',
    sectionAr: 'السرب الخامس: البحث والتطوير ورفع كفاءة واحترافية العوالم وتعزيز مكانتها',
    nameAr: 'سرب البحث والابتكار لرفع كفاءة واحترافية العوالم وتعزيز ريادتها',
    nameEn: 'World Efficiency, Professionalism & Prestige Advancement R&D Swarm',
    missionAr: 'البحث المستمر في المصادر والمعايير المفتوحة عن كل ما يرفع سرعة ودقة واحترافية العوالم ويعزز مكانة جنان برو التنافسية ويرفع التوصيات المدققة للمشرف والمدير الرئيسي ثم للأدمن.',
    costModel: 'ZERO_COST_OPEN_SOURCE',
    specialists: [
      {
        slotKey: 'excellence-rd-supervisor',
        nameAr: 'مشرف سرب البحث والارتقاء بكفاءة واحترافية العوالم',
        roleKey: 'SUPERVISION',
        serviceKey: 'world-excellence-supervision',
        serviceAr: 'مراجعة أبحاث تطوير العوالم وتوحيد التوصيات قبل رفعها للمدير الرئيسي',
        blueprintId: 'platform.knowledge-center.analyst',
        specialization: 'world-excellence-rd-supervision',
        domainKeys: ['business', 'programming-ai'],
        boundEngines: ['sector-metrics', 'opportunity-gap'],
      },
      {
        slotKey: 'world-efficiency-benchmark-scout',
        nameAr: 'باحث رفع الكفاءة التقنية والسرعة وتقليص التكلفة التشغيلية للعوالم',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'technical-efficiency-benchmarking',
        serviceAr: 'رصد الممارسات الهندسية التي تزيد سرعة واستقرار العوالم بصفر تكلفة',
        blueprintId: 'platform.software-engineering.auditor',
        specialization: 'zero-cost-performance-and-efficiency-rd',
        domainKeys: ['programming-ai', 'science-engineering'],
        boundEngines: ['files', 'web'],
      },
      {
        slotKey: 'service-professionalism-upgrader',
        nameAr: 'محلل رفع احترافية المخرجات والتقارير وتجربة العميل عبر العوالم',
        roleKey: 'ANALYSIS',
        serviceKey: 'output-professionalism-elevation',
        serviceAr: 'تقييم جودة التقارير والواجهات واقتراح تحسينات ترفع القيمة المدركة للعميل',
        blueprintId: 'platform.user-experience.inventor',
        specialization: 'executive-ux-and-report-professionalism',
        domainKeys: ['design', 'business'],
        boundEngines: ['documents', 'brochure', 'web'],
      },
      {
        slotKey: 'market-prestige-positioning-scout',
        nameAr: 'باحث تعزيز المكانة التنافسية والريادة السوقية لمنظومة جنان برو',
        roleKey: 'STUDY_RESEARCH',
        serviceKey: 'competitive-prestige-and-leadership',
        serviceAr: 'دراسة الفجوات التنافسية في السوق واقتراح مزايا حصرية ترفع مكانة العوالم',
        blueprintId: 'platform.market-intelligence.analyst',
        specialization: 'ecosystem-prestige-and-moat-strategy',
        domainKeys: ['business', 'marketing', 'sales'],
        boundEngines: ['competitor-analysis', 'opportunity-gap', 'sector-metrics'],
      },
    ],
  },
];

// Fail-fast module evaluation integrity verification against CATALOG.robots & CENTRAL_ENGINE_CATALOG
for (const swarm of RAW_SOVEREIGN_SWARMS) {
  if (!['INTERNAL', 'EXTERNAL'].includes(swarm.wing)) {
    throw new Error(`Invalid swarm wing in ${swarm.swarmKey}`);
  }
  for (const member of swarm.specialists) {
    if (!SWARM_FUNCTIONAL_ROLES[member.roleKey]) {
      throw new Error(`Invalid roleKey ${member.roleKey} in ${swarm.swarmKey}/${member.slotKey}`);
    }
    if (!VALID_BLUEPRINTS.has(member.blueprintId)) {
      throw new Error(`Invalid blueprintId ${member.blueprintId} in ${swarm.swarmKey}/${member.slotKey}`);
    }
    for (const eng of member.boundEngines) {
      if (!VALID_ENGINES.has(eng)) {
        throw new Error(`Invalid boundEngine ${eng} in ${swarm.swarmKey}/${member.slotKey}`);
      }
    }
  }
}

export const SOVEREIGN_SWARMS_CATALOG = Object.freeze(
  RAW_SOVEREIGN_SWARMS.map((s) =>
    Object.freeze({
      ...s,
      specialistsCount: s.specialists.length,
      productionCostSar: '0.00',
      runtimeCostPerMissionSar: '0.00',
      executionMode: 'LOCAL_DETERMINISTIC_PLAN',
      specialists: Object.freeze(
        s.specialists.map((m) =>
          Object.freeze({
            ...m,
            roleLabelAr: SWARM_FUNCTIONAL_ROLES[m.roleKey].labelAr,
            domainKeys: Object.freeze([...m.domainKeys]),
            boundEngines: Object.freeze([...m.boundEngines]),
            productionCostSar: '0.00',
            dailyBudgetCapSar: '0.00',
            executableByDefault: false,
          }),
        ),
      ),
    }),
  ),
);

const SWARM_BY_KEY = new Map(SOVEREIGN_SWARMS_CATALOG.map((s) => [s.swarmKey, s]));

/**
 * Multi-Country Open-Data & Spatial Baseline Index for Zero-Cost Regional Rental & Purchasing Power Synthesis.
 * Combines verified Saudi/GCC city & district commercial rental indicators (open-data reference bands per m²/year)
 * with multi-country World Bank PPP macro multipliers so ANY coordinate in ANY country produces a transparent,
 * bounded range (`OFFICIAL_OPEN_DATA_INDEX` for indexed districts/cities, `SPATIAL_VITALITY_ESTIMATE` otherwise).
 */
const COUNTRY_MACRO_RENTAL_BASELINES = Object.freeze({
  SA: Object.freeze({ currency: 'SAR', fxToSar: '1.00', pppFactor: '1.00', baseCommercialSqmAnnualLocal: '1150', baseOfficeSqmAnnualLocal: '850', baseResidentialSqmAnnualLocal: '520', healthyRentToRevPct: { food: '10.0', retail: '9.0', 'health-beauty': '11.0', personal: '11.5', education: '12.0', professional: '8.0', hospitality: '14.0', tech: '6.0', manufacturing: '7.5', general: '10.0' } }),
  AE: Object.freeze({ currency: 'AED', fxToSar: '1.02', pppFactor: '1.32', baseCommercialSqmAnnualLocal: '1650', baseOfficeSqmAnnualLocal: '1250', baseResidentialSqmAnnualLocal: '820', healthyRentToRevPct: { general: '11.5', food: '11.5', retail: '10.5' } }),
  QA: Object.freeze({ currency: 'QAR', fxToSar: '1.03', pppFactor: '1.22', baseCommercialSqmAnnualLocal: '1450', baseOfficeSqmAnnualLocal: '1050', baseResidentialSqmAnnualLocal: '720', healthyRentToRevPct: { general: '11.0', food: '11.0', retail: '10.0' } }),
  KW: Object.freeze({ currency: 'KWD', fxToSar: '12.20', pppFactor: '1.18', baseCommercialSqmAnnualLocal: '120', baseOfficeSqmAnnualLocal: '88', baseResidentialSqmAnnualLocal: '56', healthyRentToRevPct: { general: '11.0', food: '11.0', retail: '10.0' } }),
  BH: Object.freeze({ currency: 'BHD', fxToSar: '9.95', pppFactor: '0.88', baseCommercialSqmAnnualLocal: '96', baseOfficeSqmAnnualLocal: '72', baseResidentialSqmAnnualLocal: '46', healthyRentToRevPct: { general: '9.5', food: '10.0', retail: '9.0' } }),
  OM: Object.freeze({ currency: 'OMR', fxToSar: '9.74', pppFactor: '0.84', baseCommercialSqmAnnualLocal: '92', baseOfficeSqmAnnualLocal: '68', baseResidentialSqmAnnualLocal: '42', healthyRentToRevPct: { general: '9.5', food: '9.5', retail: '8.5' } }),
  EG: Object.freeze({ currency: 'EGP', fxToSar: '0.077', pppFactor: '0.45', baseCommercialSqmAnnualLocal: '7800', baseOfficeSqmAnnualLocal: '5200', baseResidentialSqmAnnualLocal: '2900', healthyRentToRevPct: { general: '10.0' } }),
  JO: Object.freeze({ currency: 'JOD', fxToSar: '5.29', pppFactor: '0.68', baseCommercialSqmAnnualLocal: '145', baseOfficeSqmAnnualLocal: '98', baseResidentialSqmAnnualLocal: '58', healthyRentToRevPct: { general: '10.0' } }),
  TR: Object.freeze({ currency: 'TRY', fxToSar: '0.11', pppFactor: '0.62', baseCommercialSqmAnnualLocal: '6800', baseOfficeSqmAnnualLocal: '4600', baseResidentialSqmAnnualLocal: '2800', healthyRentToRevPct: { general: '10.0' } }),
  GB: Object.freeze({ currency: 'GBP', fxToSar: '4.75', pppFactor: '1.45', baseCommercialSqmAnnualLocal: '420', baseOfficeSqmAnnualLocal: '360', baseResidentialSqmAnnualLocal: '260', healthyRentToRevPct: { general: '12.0' } }),
  DEFAULT: Object.freeze({ currency: 'USD', fxToSar: '3.75', pppFactor: '0.85', baseCommercialSqmAnnualLocal: '280', baseOfficeSqmAnnualLocal: '210', baseResidentialSqmAnnualLocal: '140', healthyRentToRevPct: { general: '10.0' } }),
});

/**
 * Curated Open-Data District/City Commercial Multipliers for major Saudi & GCC hubs
 * (aligned with public rental indicator tiers across prime, central, and growing districts).
 */
const OPEN_DISTRICT_RENTAL_TIERS = Object.freeze([
  { countryCode: 'SA', matchTokens: ['العليا', 'olaya', 'الملقا', 'malqa', 'حطين', 'hittin', 'الياسمين', 'yasmin', 'النخيل', 'nakheel', 'الصحافة', 'sahafa', 'العقيق', 'aqiq'], cityAr: 'الرياض', tier: 'PRIME_COMMERCIAL', multiplier: '1.85', sourceRef: 'مؤشرات السوق الإيجاري المفتوحة — شمال ووسط الرياض التجاري' },
  { countryCode: 'SA', matchTokens: ['النرجس', 'narjis', 'العارض', 'arid', 'الربيع', 'rabi', 'الروضة', 'rawdah', 'السليمانية', 'sulimaniyah', 'الورود', 'wurud'], cityAr: 'الرياض', tier: 'HIGH_DEMAND_URBAN', multiplier: '1.45', sourceRef: 'مؤشرات السوق الإيجاري المفتوحة — أحياء النمو المرتفع بالرياض' },
  { countryCode: 'SA', matchTokens: ['الرياض', 'riyadh'], cityAr: 'الرياض', tier: 'CITY_BASELINE', multiplier: '1.25', sourceRef: 'المتوسط المرجعي المفتوح لمدينة الرياض' },
  { countryCode: 'SA', matchTokens: ['الشاطئ', 'shati', 'الروضة جدة', 'التحلية', 'tahlia', 'السلامة', 'salamah', 'الحمراء', 'hamra', 'أبحر', 'obhur'], cityAr: 'جدة', tier: 'PRIME_COMMERCIAL', multiplier: '1.60', sourceRef: 'مؤشرات السوق الإيجاري المفتوحة — المحاور التجارية بجدة' },
  { countryCode: 'SA', matchTokens: ['جدة', 'jeddah'], cityAr: 'جدة', tier: 'CITY_BASELINE', multiplier: '1.15', sourceRef: 'المتوسط المرجعي المفتوح لمدينة جدة' },
  { countryCode: 'SA', matchTokens: ['الخبر', 'khobar', 'العقربية', 'الحزام الذهبي', 'الكورنيش', 'الظهران', 'dhahran'], cityAr: 'الخبر / الظهران', tier: 'HIGH_DEMAND_URBAN', multiplier: '1.22', sourceRef: 'مؤشرات السوق الإيجاري المفتوحة — حاضرة الدمام والخبر' },
  { countryCode: 'SA', matchTokens: ['الدمام', 'dammam'], cityAr: 'الدمام', tier: 'CITY_BASELINE', multiplier: '1.08', sourceRef: 'المتوسط المرجعي المفتوح لمدينة الدمام' },
  { countryCode: 'SA', matchTokens: ['مكة', 'makkah', 'العزيزية', 'الشوقية'], cityAr: 'مكة المكرمة', tier: 'HIGH_DEMAND_URBAN', multiplier: '1.30', sourceRef: 'المتوسط المرجعي المفتوح لمكة المكرمة' },
  { countryCode: 'SA', matchTokens: ['المدينة', 'madinah', 'سلطانة', 'قباء'], cityAr: 'المدينة المنورة', tier: 'CITY_BASELINE', multiplier: '1.05', sourceRef: 'المتوسط المرجعي المفتوح للمدينة المنورة' },
  { countryCode: 'AE', matchTokens: ['دبي', 'dubai', 'downtown', 'business bay', 'marina', 'جميرا', 'jumeirah'], cityAr: 'دبي', tier: 'PRIME_COMMERCIAL', multiplier: '1.55', sourceRef: 'GCC Open Rental Index — Dubai Commercial Corridors' },
  { countryCode: 'AE', matchTokens: ['أبوظبي', 'abu dhabi'], cityAr: 'أبوظبي', tier: 'HIGH_DEMAND_URBAN', multiplier: '1.30', sourceRef: 'GCC Open Rental Index — Abu Dhabi' },
  { countryCode: 'QA', matchTokens: ['الدوحة', 'doha', 'لوسيل', 'lusail', 'الخليج الغربي', 'west bay'], cityAr: 'الدوحة / لوسيل', tier: 'HIGH_DEMAND_URBAN', multiplier: '1.32', sourceRef: 'Qatar Open Data Rental Reference — Doha & Lusail' },
]);

export function ensureSovereignSwarmsSchema(db) {
  ensureExecutiveCommandSchema(db);
  ensureCustomGenomeSchema(db);
  ensureAcademySelfEvolutionSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS sovereign_swarms (
      swarm_key TEXT PRIMARY KEY,
      wing TEXT NOT NULL CHECK(wing IN ('INTERNAL','EXTERNAL')),
      world TEXT NOT NULL,
      section_key TEXT NOT NULL,
      section_ar TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      mission_ar TEXT NOT NULL,
      cost_model TEXT NOT NULL DEFAULT 'ZERO_COST_OPEN_SOURCE',
      status TEXT NOT NULL CHECK(status IN ('PROVISIONED_REVIEW','ACTIVE_DETERMINISTIC','PAUSED')),
      specialists_count INTEGER NOT NULL DEFAULT 0,
      missions_executed INTEGER NOT NULL DEFAULT 0,
      total_cost_sar TEXT NOT NULL DEFAULT '0.00',
      provisioned_by TEXT NOT NULL,
      provisioned_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sovereign_swarms_wing_world ON sovereign_swarms(wing, world);

    CREATE TABLE IF NOT EXISTS sovereign_swarm_members (
      id TEXT PRIMARY KEY,
      swarm_key TEXT NOT NULL REFERENCES sovereign_swarms(swarm_key),
      slot_key TEXT NOT NULL,
      robot_id TEXT NOT NULL,
      academy_profile_id TEXT,
      name_ar TEXT NOT NULL,
      role_key TEXT NOT NULL,
      service_key TEXT NOT NULL,
      service_ar TEXT NOT NULL,
      world TEXT NOT NULL,
      blueprint_id TEXT NOT NULL,
      specialization TEXT NOT NULL,
      bound_engines_json TEXT NOT NULL DEFAULT '[]',
      daily_budget_cap_sar TEXT NOT NULL DEFAULT '0.00',
      status TEXT NOT NULL CHECK(status IN ('REVIEW','ACTIVE_DETERMINISTIC','PAUSED')),
      missions_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(swarm_key, slot_key)
    );
    CREATE INDEX IF NOT EXISTS idx_sovereign_swarm_members_service ON sovereign_swarm_members(world, service_key);

    CREATE TABLE IF NOT EXISTS sovereign_swarm_missions (
      id TEXT PRIMARY KEY,
      swarm_key TEXT NOT NULL,
      wing TEXT NOT NULL,
      world TEXT NOT NULL,
      mission_type TEXT NOT NULL CHECK(mission_type IN (
        'GEO_RENTAL_HARVEST',
        'SOCIAL_FOLLOWER_CAMPAIGN',
        'ADS_USER_ACQUISITION_PACK',
        'WORLD_EXCELLENCE_RD_STUDY',
        'INTERNAL_SERVICE_SPECIALIST'
      )),
      target_service_key TEXT,
      assigned_slot_key TEXT NOT NULL,
      assigned_robot_id TEXT,
      execution_mode TEXT NOT NULL DEFAULT 'LOCAL_DETERMINISTIC_PLAN',
      paid_llm_tokens_used INTEGER NOT NULL DEFAULT 0 CHECK(paid_llm_tokens_used = 0),
      cost_sar TEXT NOT NULL DEFAULT '0.00',
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','BLOCKED','FAILED')),
      output_sha256 TEXT NOT NULL,
      payload_sealed TEXT NOT NULL,
      result_sealed TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sovereign_swarm_missions_swarm ON sovereign_swarm_missions(swarm_key, created_at DESC);
  `);
}

export function getSovereignSwarmsCatalog({ wing = null, world = null } = {}) {
  const swarms = SOVEREIGN_SWARMS_CATALOG.filter((s) => {
    if (wing && s.wing !== String(wing).toUpperCase()) return false;
    if (world && s.world !== String(world).toLowerCase()) return false;
    return true;
  });
  const totalSpecialists = swarms.reduce((acc, s) => acc + s.specialistsCount, 0);
  const internalSwarms = swarms.filter((s) => s.wing === 'INTERNAL');
  const externalSwarms = swarms.filter((s) => s.wing === 'EXTERNAL');
  return Object.freeze({
    totalSwarms: swarms.length,
    internalSwarmsCount: internalSwarms.length,
    externalSwarmsCount: externalSwarms.length,
    totalSpecialists,
    internalSpecialistsCount: internalSwarms.reduce((a, s) => a + s.specialistsCount, 0),
    externalSpecialistsCount: externalSwarms.reduce((a, s) => a + s.specialistsCount, 0),
    productionCostSar: '0.00',
    runtimeCostPerMissionSar: '0.00',
    executionMode: 'LOCAL_DETERMINISTIC_PLAN',
    supportedSocialPlatforms: Object.keys(SOCIAL_PLATFORM_SPECS),
    functionalRoles: Object.values(SWARM_FUNCTIONAL_ROLES),
    zeroCostGenes: ZERO_COST_SWARM_GENES,
    swarms,
  });
}

export function getSovereignSwarmsOverview(db, { env = process.env } = {}) {
  ensureSovereignSwarmsSchema(db);
  const catalog = getSovereignSwarmsCatalog();
  const swarmRows = all(db, `SELECT * FROM sovereign_swarms ORDER BY wing ASC, swarm_key ASC`);
  const memberRows = all(db, `SELECT * FROM sovereign_swarm_members ORDER BY swarm_key ASC, created_at ASC`);
  const recentMissionsRaw = all(
    db,
    `SELECT * FROM sovereign_swarm_missions ORDER BY created_at DESC LIMIT 20`,
  );

  const membersBySwarm = new Map();
  for (const m of memberRows) {
    if (!membersBySwarm.has(m.swarm_key)) membersBySwarm.set(m.swarm_key, []);
    membersBySwarm.get(m.swarm_key).push({
      id: m.id,
      slotKey: m.slot_key,
      robotId: m.robot_id,
      academyProfileId: m.academy_profile_id,
      nameAr: m.name_ar,
      roleKey: m.role_key,
      roleLabelAr: SWARM_FUNCTIONAL_ROLES[m.role_key]?.labelAr || m.role_key,
      serviceKey: m.service_key,
      serviceAr: m.service_ar,
      world: m.world,
      blueprintId: m.blueprint_id,
      specialization: m.specialization,
      boundEngines: JSON.parse(m.bound_engines_json || '[]'),
      dailyBudgetCapSar: m.daily_budget_cap_sar,
      status: m.status,
      missionsCount: m.missions_count,
    });
  }

  const recentMissions = recentMissionsRaw.map((row) => ({
    id: row.id,
    swarmKey: row.swarm_key,
    wing: row.wing,
    world: row.world,
    missionType: row.mission_type,
    targetServiceKey: row.target_service_key,
    assignedSlotKey: row.assigned_slot_key,
    assignedRobotId: row.assigned_robot_id,
    executionMode: row.execution_mode,
    paidLlmTokensUsed: row.paid_llm_tokens_used,
    costSar: row.cost_sar,
    status: row.status,
    outputSha256: row.output_sha256,
    createdAt: row.created_at,
    summary: openJsonField(row.result_sealed, {
      world: 'intelligence',
      domain: 'sovereign-swarm-missions',
      rowId: row.id,
      field: 'result_sealed',
      env,
    })?.summaryAr ?? null,
  }));

  return Object.freeze({
    provisioned: swarmRows.length > 0,
    fullyProvisioned: swarmRows.length >= catalog.totalSwarms && memberRows.length >= catalog.totalSpecialists,
    costGuarantee: Object.freeze({
      productionCostSar: '0.00',
      totalRuntimeSpentSar: '0.00',
      paidLlmTokensUsed: 0,
      mode: 'LOCAL_DETERMINISTIC_PLAN',
    }),
    stats: Object.freeze({
      catalogSwarmsTotal: catalog.totalSwarms,
      catalogSpecialistsTotal: catalog.totalSpecialists,
      provisionedSwarmsCount: swarmRows.length,
      internalSwarmsProvisioned: swarmRows.filter((s) => s.wing === 'INTERNAL').length,
      externalSwarmsProvisioned: swarmRows.filter((s) => s.wing === 'EXTERNAL').length,
      provisionedSpecialistsCount: memberRows.length,
      totalMissionsExecuted: recentMissionsRaw.length
        ? get(db, `SELECT COUNT(*) AS n FROM sovereign_swarm_missions`).n
        : 0,
    }),
    swarms: swarmRows.map((s) => ({
      swarmKey: s.swarm_key,
      wing: s.wing,
      world: s.world,
      sectionKey: s.section_key,
      sectionAr: s.section_ar,
      nameAr: s.name_ar,
      nameEn: s.name_en,
      missionAr: s.mission_ar,
      status: s.status,
      specialistsCount: s.specialists_count,
      missionsExecuted: s.missions_executed,
      totalCostSar: s.total_cost_sar,
      provisionedAt: s.provisioned_at,
      members: membersBySwarm.get(s.swarm_key) || [],
    })),
    recentMissions,
  });
}

/**
 * Manufactures & enrolls Zero-Cost (`0.00 SAR`) Specialist Robot Swarms across all selected
 * Internal Worlds/Sections/Services and External Open-Source/Marketing/Social Swarms.
 * Idempotent: already-provisioned slots are preserved without duplicate robot manufacturing.
 */
export function provisionSovereignSwarms(db, input = {}, actor, { env = process.env } = {}) {
  ensureSovereignSwarmsSchema(db);
  requireAuthorizedSwarmActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(input, { context: 'swarms.provisionSovereignSwarms' });
  assertSwarmsNotHalted(db);

  const requestedKey = input?.swarmKey ? cleanText(input.swarmKey, 'swarmKey', 80).toUpperCase() : null;
  const requestedWing = input?.wing ? cleanText(input.wing, 'wing', 20).toUpperCase() : null;
  const requestedWorld = input?.world ? cleanText(input.world, 'world', 40).toLowerCase() : null;

  if (requestedKey && !SWARM_BY_KEY.has(requestedKey)) {
    throw new DomainError(`Unknown sovereign swarmKey: ${requestedKey}`, 404);
  }
  if (requestedWing && !['INTERNAL', 'EXTERNAL'].includes(requestedWing)) {
    throw new DomainError(`Invalid wing filter: ${requestedWing}`, 400);
  }

  const targets = SOVEREIGN_SWARMS_CATALOG.filter((s) => {
    if (requestedKey && s.swarmKey !== requestedKey) return false;
    if (requestedWing && s.wing !== requestedWing) return false;
    if (requestedWorld && s.world !== requestedWorld) return false;
    return true;
  });
  if (targets.length === 0) {
    throw new DomainError('No sovereign swarms matched the provisioning filter', 404);
  }

  return transact(db, () => {
    // 1. Register shared Zero-Cost Open-Source Swarm genes idempotently
    const registeredGenes = ZERO_COST_SWARM_GENES.map((g) =>
      registerCustomGene(db, { ...g, upsert: true }, actor),
    );
    const geneCodes = registeredGenes.map((g) => g.code);

    let newlyProvisionedSwarms = 0;
    let newlyManufacturedRobots = 0;
    let reusedRobots = 0;
    const provisionedSwarmKeys = [];

    for (const swarm of targets) {
      const ts = nowIso();
      const existingSwarm = get(db, `SELECT * FROM sovereign_swarms WHERE swarm_key=?`, swarm.swarmKey);
      if (!existingSwarm) {
        run(
          db,
          `INSERT INTO sovereign_swarms (
            swarm_key, wing, world, section_key, section_ar, name_ar, name_en, mission_ar,
            cost_model, status, specialists_count, missions_executed, total_cost_sar,
            provisioned_by, provisioned_at, updated_at
          ) VALUES (?,?,?,?,?,?,?,?,'ZERO_COST_OPEN_SOURCE','PROVISIONED_REVIEW',?,0,'0.00',?,?,?)`,
          swarm.swarmKey,
          swarm.wing,
          swarm.world,
          swarm.sectionKey,
          swarm.sectionAr,
          swarm.nameAr,
          swarm.nameEn,
          swarm.missionAr,
          swarm.specialists.length,
          actor.id,
          ts,
          ts,
        );
        newlyProvisionedSwarms += 1;
      }

      for (const spec of swarm.specialists) {
        const existingMember = get(
          db,
          `SELECT * FROM sovereign_swarm_members WHERE swarm_key=? AND slot_key=?`,
          swarm.swarmKey,
          spec.slotKey,
        );
        if (existingMember) {
          reusedRobots += 1;
          continue;
        }

        const manufactured = manufactureCustomRobot(
          db,
          {
            name: `${spec.nameAr} [${swarm.swarmKey}]`,
            world: swarm.world,
            team: swarm.nameAr.slice(0, 110),
            baseBlueprintId: spec.blueprintId,
            specialization: spec.specialization,
            mission: `${spec.serviceAr} — ${swarm.missionAr}`.slice(0, 900),
            customGeneIds: geneCodes,
            domainKeys: [...spec.domainKeys],
            boundEngines: [...spec.boundEngines],
            traits: [
              { key: 'zero-cost-deterministic', label: 'تشغيل حتمي مجاني 100% من المصادر المفتوحة', weight: 1 },
              { key: `role-${spec.roleKey.toLowerCase()}`, label: SWARM_FUNCTIONAL_ROLES[spec.roleKey].labelAr, weight: 0.95 },
              { key: `service-${spec.serviceKey}`, label: spec.serviceAr, weight: 0.95 },
            ],
            constitution: {
              policyTier: 'DEPARTMENT_SCOPED',
              title: `دستور التخصص الصفري التكلفة — ${spec.nameAr}`,
              allowedWorlds: [swarm.world],
              allowedDepartments: [swarm.sectionKey],
              allowedEngines: [...spec.boundEngines],
              limits: {
                maxDailyTasks: 1000,
                maxConcurrentTasks: 12,
                maxDailyBudgetSar: '0.00',
                maxSingleActionCostSar: '0.00',
                requireOwnerApprovalAboveSar: '0.00',
                maxExternalCallsPerDay: swarm.wing === 'EXTERNAL' ? 500 : 0,
                maxKnowledgeGrantDays: 365,
              },
            },
          },
          actor,
          { env },
        );

        const academyEnrollment = sendFactoryRobotToAcademy(
          db,
          {
            robotId: manufactured.robot.id,
            targetLevel: 'EXPERT',
            domainKeys: [...spec.domainKeys],
          },
          actor,
          { env },
        );

        run(
          db,
          `INSERT INTO sovereign_swarm_members (
            id, swarm_key, slot_key, robot_id, academy_profile_id, name_ar, role_key,
            service_key, service_ar, world, blueprint_id, specialization,
            bound_engines_json, daily_budget_cap_sar, status, missions_count, created_at, updated_at
          ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'0.00','REVIEW',0,?,?)`,
          randomUUID(),
          swarm.swarmKey,
          spec.slotKey,
          manufactured.robot.id,
          academyEnrollment.academyProfileId,
          spec.nameAr,
          spec.roleKey,
          spec.serviceKey,
          spec.serviceAr,
          swarm.world,
          spec.blueprintId,
          spec.specialization,
          JSON.stringify(spec.boundEngines),
          ts,
          ts,
        );
        newlyManufacturedRobots += 1;
      }

      const memberCount = get(
        db,
        `SELECT COUNT(*) AS n FROM sovereign_swarm_members WHERE swarm_key=?`,
        swarm.swarmKey,
      ).n;
      run(
        db,
        `UPDATE sovereign_swarms SET specialists_count=?, updated_at=? WHERE swarm_key=?`,
        memberCount,
        nowIso(),
        swarm.swarmKey,
      );
      provisionedSwarmKeys.push(swarm.swarmKey);
    }

    return Object.freeze({
      provisionedSwarmKeys,
      newlyProvisionedSwarms,
      newlyManufacturedRobots,
      reusedRobots,
      productionCostSar: '0.00',
      activationState: 'PROVISIONED_ZERO_COST_AWAITING_OWNER_LAUNCH',
      overview: getSovereignSwarmsOverview(db, { env }),
    });
  });
}

/**
 * Creates a brand-new custom swarm in ANY world (`INTERNAL` or `EXTERNAL` wing) at `0.00 SAR`
 * — no ceiling on the number or specialty of swarms.
 */
export function createCustomSwarm(db, input, actor) {
  ensureSovereignSwarmsSchema(db);
  requireAuthorizedSwarmActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(input, { context: 'swarms.createCustomSwarm' });
  assertSwarmsNotHalted(db);

  const rawKey = cleanText(input?.swarmKey || input?.nameEn || input?.nameAr, 'swarmKey', 80)
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const swarmKey = rawKey || `CUSTOM_SWARM_${randomUUID().slice(0, 8).toUpperCase()}`;
  const wing = String(input?.wing || 'INTERNAL').trim().toUpperCase();
  if (wing !== 'INTERNAL' && wing !== 'EXTERNAL') {
    throw new DomainError(`Invalid wing '${wing}' (expected INTERNAL or EXTERNAL)`, 400);
  }
  const world = cleanText(input?.world || 'intelligence', 'world', 70).toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) {
    throw new DomainError('Invalid world identifier', 400);
  }
  const nameAr = cleanText(input?.nameAr, 'nameAr', 160);
  const nameEn = cleanText(input?.nameEn || nameAr, 'nameEn', 160);
  const sectionAr = cleanText(input?.sectionAr || nameAr, 'sectionAr', 160);
  const sectionKey = cleanText(input?.sectionKey || swarmKey.toLowerCase(), 'sectionKey', 80)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-');
  const missionAr = cleanText(input?.missionAr || nameAr, 'missionAr', 600);

  return transact(db, () => {
    const existing = get(db, `SELECT * FROM sovereign_swarms WHERE swarm_key=?`, swarmKey);
    if (existing) {
      if (input?.upsert === true) {
        return Object.freeze({
          swarmKey: existing.swarm_key,
          wing: existing.wing,
          world: existing.world,
          nameAr: existing.name_ar,
          created: false,
          productionCostSar: '0.00',
        });
      }
      throw new DomainError(`Swarm '${swarmKey}' already exists`, 409);
    }
    const ts = nowIso();
    run(
      db,
      `INSERT INTO sovereign_swarms (
        swarm_key, wing, world, section_key, section_ar, name_ar, name_en, mission_ar,
        cost_model, status, specialists_count, missions_executed, total_cost_sar,
        provisioned_by, provisioned_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,'ZERO_COST_OPEN_SOURCE','ACTIVE_DETERMINISTIC',0,0,'0.00',?,?,?)`,
      swarmKey,
      wing,
      world,
      sectionKey,
      sectionAr,
      nameAr,
      nameEn,
      missionAr,
      actor.id,
      ts,
      ts,
    );
    return Object.freeze({
      swarmKey,
      wing,
      world,
      sectionKey,
      sectionAr,
      nameAr,
      nameEn,
      missionAr,
      created: true,
      productionCostSar: '0.00',
    });
  });
}

/**
 * Dynamically adds a new custom specialist robot to ANY world/section swarm at `0.00 SAR`
 * with ZERO artificial restrictions on robot role/type, blueprint cage, or custom/inline/catalog genes & traits.
 */
export function assignCustomSpecialistToSwarm(db, input, actor, { env = process.env } = {}) {
  ensureSovereignSwarmsSchema(db);
  requireAuthorizedSwarmActor(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(input, { context: 'swarms.assignCustomSpecialistToSwarm' });
  assertSwarmsNotHalted(db);

  const swarmKey = cleanText(input?.swarmKey, 'swarmKey', 80)
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_');
  let swarm = get(db, `SELECT * FROM sovereign_swarms WHERE swarm_key=?`, swarmKey);
  if (!swarm && input?.autoCreateSwarm === true) {
    createCustomSwarm(
      db,
      {
        swarmKey,
        wing: input?.wing || 'INTERNAL',
        world: input?.world || 'intelligence',
        nameAr: input?.swarmNameAr || `سرب مخصّص (${swarmKey})`,
        missionAr: input?.serviceAr || `سرب متخصص مفتوح (${swarmKey})`,
        upsert: true,
      },
      actor,
    );
    swarm = get(db, `SELECT * FROM sovereign_swarms WHERE swarm_key=?`, swarmKey);
  }
  if (!swarm) {
    throw new DomainError(`Swarm '${swarmKey}' must be provisioned before adding custom specialists`, 404);
  }

  const rawSlot = input?.slotKey || `custom-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
  const slotKey = cleanText(String(rawSlot), 'slotKey', 80).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');

  // Allow ANY preset functional role OR ANY custom free-form role/type identifier!
  const roleKey = cleanText(input?.roleKey || 'CUSTOM_SPECIALIST', 'roleKey', 60)
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_');
  if (!/^[A-Z][A-Z0-9_-]{1,59}$/.test(roleKey)) {
    throw new DomainError(`Invalid roleKey identifier: ${roleKey}`, 400);
  }

  const nameAr = cleanText(input?.nameAr, 'nameAr', 160);
  const serviceAr = cleanText(input?.serviceAr || nameAr, 'serviceAr', 160);
  const serviceKey = cleanText(input?.serviceKey || slotKey, 'serviceKey', 80);

  // Blueprint is completely optional — zero blueprint cage (`null` or `'custom.sovereign.composed'` allowed)!
  const rawBlueprint = typeof input?.blueprintId === 'string' ? input.blueprintId.trim() : '';
  const isComposedFree = !rawBlueprint || rawBlueprint === 'custom.sovereign.composed';
  if (!isComposedFree && !VALID_BLUEPRINTS.has(rawBlueprint)) {
    throw new DomainError(`Unknown blueprintId: ${rawBlueprint}`, 404);
  }
  const baseBlueprintForGenome = isComposedFree ? null : rawBlueprint;
  const storedBlueprintId = isComposedFree ? 'custom.sovereign.composed' : rawBlueprint;

  const boundEngines = Array.isArray(input?.boundEngines) && input.boundEngines.length > 0
    ? [...new Set(input.boundEngines.map((e) => cleanText(e, 'boundEngine', 80)))]
    : ['files'];
  for (const e of boundEngines) {
    if (!VALID_ENGINES.has(e)) throw new DomainError(`Unknown boundEngine: ${e}`, 400);
  }

  const extraCustomGeneIds = Array.isArray(input?.customGeneIds)
    ? input.customGeneIds.filter((g) => typeof g === 'string' && g.trim()).map((g) => g.trim())
    : [];
  const catalogGeneIds = Array.isArray(input?.catalogGeneIds)
    ? input.catalogGeneIds.filter((g) => typeof g === 'string' && g.trim()).map((g) => g.trim())
    : [];
  const inlineCustomGenes = Array.isArray(input?.inlineCustomGenes) ? input.inlineCustomGenes : [];
  const traits = Array.isArray(input?.traits) ? input.traits : [];
  const policyTier = input?.policyTier || 'DEPARTMENT_SCOPED';

  return transact(db, () => {
    const existing = get(db, `SELECT id FROM sovereign_swarm_members WHERE swarm_key=? AND slot_key=?`, swarmKey, slotKey);
    if (existing) throw new DomainError(`Slot '${slotKey}' already exists in swarm '${swarmKey}'`, 409);

    const registeredGenes = ZERO_COST_SWARM_GENES.map((g) =>
      registerCustomGene(db, { ...g, upsert: true }, actor),
    );
    const mergedCustomGeneIds = [
      ...new Set([...registeredGenes.map((g) => g.code), ...extraCustomGeneIds]),
    ];

    const manufactured = manufactureCustomRobot(
      db,
      {
        name: `${nameAr} [${swarmKey}]`,
        world: swarm.world,
        team: swarm.name_ar.slice(0, 110),
        baseBlueprintId: baseBlueprintForGenome,
        specialization: `${serviceKey}-${roleKey.toLowerCase()}`,
        mission: `${serviceAr} — ${swarm.mission_ar}`.slice(0, 900),
        catalogGeneIds,
        customGeneIds: mergedCustomGeneIds,
        inlineCustomGenes,
        traits,
        boundEngines,
        constitution: {
          policyTier,
          rules: {
            ...(policyTier === 'DEPARTMENT_SCOPED'
              ? {
                  allowedWorlds: [swarm.world],
                  allowedDepartments: [swarm.section_key],
                  allowedEngines: boundEngines,
                }
              : {}),
            limits: {
              maxDailyTasks: 1000,
              maxConcurrentTasks: 10,
              maxDailyBudgetSar: '0.00',
              maxSingleActionCostSar: '0.00',
              requireOwnerApprovalAboveSar: '0.00',
            },
          },
        },
      },
      actor,
      { env },
    );

    const academy = sendFactoryRobotToAcademy(
      db,
      { robotId: manufactured.robot.id, targetLevel: 'EXPERT' },
      actor,
      { env },
    );

    const ts = nowIso();
    const memberId = randomUUID();
    run(
      db,
      `INSERT INTO sovereign_swarm_members (
        id, swarm_key, slot_key, robot_id, academy_profile_id, name_ar, role_key,
        service_key, service_ar, world, blueprint_id, specialization,
        bound_engines_json, daily_budget_cap_sar, status, missions_count, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'0.00','REVIEW',0,?,?)`,
      memberId,
      swarmKey,
      slotKey,
      manufactured.robot.id,
      academy.academyProfileId,
      nameAr,
      roleKey,
      serviceKey,
      serviceAr,
      swarm.world,
      storedBlueprintId,
      `${serviceKey}-${roleKey.toLowerCase()}`,
      JSON.stringify(boundEngines),
      ts,
      ts,
    );
    const total = get(db, `SELECT COUNT(*) AS n FROM sovereign_swarm_members WHERE swarm_key=?`, swarmKey).n;
    run(db, `UPDATE sovereign_swarms SET specialists_count=?, updated_at=? WHERE swarm_key=?`, total, ts, swarmKey);

    return Object.freeze({
      memberId,
      swarmKey,
      slotKey,
      roleKey,
      blueprintId: storedBlueprintId,
      robotId: manufactured.robot.id,
      genomeId: manufactured.genome.id,
      totalGenesCount: manufactured.genome.totalGenesCount,
      academyProfileId: academy.academyProfileId,
      productionCostSar: '0.00',
    });
  });
}

function synthesizeRegionalRentalAndMapPacket({
  countryCode = 'SA',
  city = 'الرياض',
  district = '',
  sector = 'food',
  streetTier = 'arterial_commercial',
  areaSqm = 120,
  radiusMeters = 1000,
  lat = 24.7136,
  lng = 46.6753,
  catchmentOutput,
  officialSqmRentOverride = null,
}) {
  const iso = String(countryCode || 'SA').toUpperCase();
  const macro = COUNTRY_MACRO_RENTAL_BASELINES[iso] || COUNTRY_MACRO_RENTAL_BASELINES.DEFAULT;
  const searchBlob = `${city || ''} ${district || ''}`.toLowerCase();

  const matchedDistrictTier = OPEN_DISTRICT_RENTAL_TIERS.find(
    (entry) =>
      entry.countryCode === iso &&
      entry.matchTokens.some((tok) => searchBlob.includes(tok.toLowerCase())),
  );

  const streetMultipliers = {
    arterial_commercial: new SwarmDecimal('1.25'),
    secondary_commercial: new SwarmDecimal('1.00'),
    neighborhood_internal: new SwarmDecimal('0.76'),
    mall_prime: new SwarmDecimal('1.65'),
  };
  const streetMult = streetMultipliers[streetTier] || streetMultipliers.secondary_commercial;

  // Spatial vitality factor derived deterministically from population + POI + suitability score
  const suitabilityScoreD = new SwarmDecimal(String(catchmentOutput?.metrics?.catchmentSuitabilityScore ?? 65));
  const vitalityFactorD = new SwarmDecimal('0.80').plus(suitabilityScoreD.div(100).mul('0.45'));
  const districtMultD = matchedDistrictTier
    ? new SwarmDecimal(matchedDistrictTier.multiplier)
    : vitalityFactorD;

  const baseCommD = new SwarmDecimal(macro.baseCommercialSqmAnnualLocal);
  const baseOfficeD = new SwarmDecimal(macro.baseOfficeSqmAnnualLocal);
  const baseResD = new SwarmDecimal(macro.baseResidentialSqmAnnualLocal);

  const avgCommercialSqmAnnualD = officialSqmRentOverride && Number(officialSqmRentOverride) > 0
    ? new SwarmDecimal(String(officialSqmRentOverride))
    : baseCommD.mul(districtMultD).mul(streetMult);

  const minCommercialSqmAnnualD = avgCommercialSqmAnnualD.mul('0.84');
  const maxCommercialSqmAnnualD = avgCommercialSqmAnnualD.mul('1.18');
  const avgOfficeSqmAnnualD = baseOfficeD.mul(districtMultD);
  const avgResidentialSqmAnnualD = baseResD.mul(districtMultD);

  const safeAreaD = new SwarmDecimal(Math.max(15, Math.min(50000, Number(areaSqm) || 120)));
  const fxToSarD = new SwarmDecimal(macro.fxToSar);
  const estAnnualRentLocalD = avgCommercialSqmAnnualD.mul(safeAreaD);
  const estMonthlyRentLocalD = estAnnualRentLocalD.div(12);
  const estMonthlyRentSarD = estMonthlyRentLocalD.mul(fxToSarD);

  const healthyPctStr =
    macro.healthyRentToRevPct[sector] ||
    macro.healthyRentToRevPct.general ||
    '10.0';
  const healthyRentToRevD = new SwarmDecimal(healthyPctStr);
  const recommendedMinMonthlyRevenueLocalD = estMonthlyRentLocalD.div(healthyRentToRevD.div(100));

  const rentalSourceTier = officialSqmRentOverride && Number(officialSqmRentOverride) > 0
    ? 'OFFICIAL_DIRECT_INDICATOR'
    : matchedDistrictTier
      ? 'OPEN_DATA_DISTRICT_INDEX'
      : 'SPATIAL_VITALITY_MODEL_BAND';

  const packetBody = {
    schemaVersion: 'jenan-map-export-v1',
    exporter: 'JENAN_MAP_CENTRAL_HUB_VIA_ZERO_COST_SWARM',
    exportedToWorlds: ['business', 'software', 'stores', 'market'],
    location: {
      countryCode: iso,
      city: city || null,
      district: district || null,
      coordinates: { lat: Number(lat), lng: Number(lng) },
      radiusMeters: Number(radiusMeters),
      streetTier,
    },
    populationAndCatchment: {
      modeledPopulation: catchmentOutput?.inputs?.modeledPopulation ?? 0,
      populationDensityPerKm2: catchmentOutput?.metrics?.populationDensityPerKm2 ?? 0,
      landProfile: catchmentOutput?.classification?.landProfile ?? 'urban_commercial',
      landProfileAr: catchmentOutput?.classification?.landProfileAr ?? 'حضري / تجاري',
      catchmentSuitabilityScore: catchmentOutput?.metrics?.catchmentSuitabilityScore ?? 0,
      purchasingPowerTier: Number(macro.pppFactor) >= 1.15 ? 'HIGH' : Number(macro.pppFactor) >= 0.8 ? 'MEDIUM_HIGH' : 'MODERATE',
    },
    activitiesAndCompetitors: {
      sector,
      competitorsInRadius: catchmentOutput?.inputs?.competitorsInRadius ?? 0,
      surroundingPoisInRadius: catchmentOutput?.inputs?.poisInRadius ?? 0,
      residentsPerCompetitor: catchmentOutput?.metrics?.residentsPerCompetitor ?? null,
      competitionHeadroomScore: catchmentOutput?.metrics?.competitionHeadroomScore ?? 0,
    },
    rentalIntelligence: {
      sourceTier: rentalSourceTier,
      sourceReferenceAr:
        matchedDistrictTier?.sourceRef ||
        `نطاق تقديري مكاني محسوب من كثافة السكان والأنشطة وحيوية الشارع ومؤشر القوة الشرائية (${iso})`,
      currency: macro.currency,
      commercialSqmAnnualBand: {
        min: minCommercialSqmAnnualD.toFixed(0),
        avg: avgCommercialSqmAnnualD.toFixed(0),
        max: maxCommercialSqmAnnualD.toFixed(0),
      },
      officeSqmAnnualAvg: avgOfficeSqmAnnualD.toFixed(0),
      residentialSqmAnnualAvg: avgResidentialSqmAnnualD.toFixed(0),
      targetUnitAreaSqm: Number(safeAreaD.toFixed(0)),
      estimatedUnitAnnualRentLocal: estAnnualRentLocalD.toFixed(0),
      estimatedUnitMonthlyRentLocal: estMonthlyRentLocalD.toFixed(0),
      estimatedUnitMonthlyRentSar: estMonthlyRentSarD.toFixed(0),
      healthySectorRentToRevenuePct: healthyRentToRevD.toFixed(1),
      recommendedMinMonthlyRevenueForRentLocal: recommendedMinMonthlyRevenueLocalD.toFixed(0),
      customerEditableNoteAr: 'نطاق مرجعي لتغذية الخريطة والعوالم تلقائيًا؛ يظل قابلًا للتعديل إن توفرت تسعيرة عقد فعلية لدى العميل.',
    },
  };

  return Object.freeze({
    ...packetBody,
    packetSha256: sha256Canonical(packetBody),
  });
}

/**
 * Executes a real Zero-Cost (`0.00 SAR`) Deterministic Mission using the specialized robots
 * of an Internal or External Swarm (ZERO paid LLM calls, ZERO customer PII).
 */
export async function executeSovereignSwarmMission(
  db,
  input,
  actor,
  { env = process.env, fetchImpl = globalThis.fetch, storageRoot } = {},
) {
  ensureSovereignSwarmsSchema(db);
  requireAuthorizedSwarmActor(actor, ['SUPER_ADMIN', 'OPS_COMMANDER', 'WORLD_SERVICE']);
  assertSovereignSanitizedPayload(input, { context: 'swarms.executeSovereignSwarmMission' });

  const swarmKey = cleanText(input?.swarmKey, 'swarmKey', 80).toUpperCase();
  const catalogSwarm = SWARM_BY_KEY.get(swarmKey);
  if (!catalogSwarm) throw new DomainError(`Unknown sovereign swarmKey: ${swarmKey}`, 404);

  assertSwarmsNotHalted(db, catalogSwarm.world);

  const swarmRow = get(db, `SELECT * FROM sovereign_swarms WHERE swarm_key=?`, swarmKey);
  if (!swarmRow) {
    throw new DomainError(`Swarm '${swarmKey}' must be provisioned before executing missions`, 409);
  }

  const missionType = cleanText(
    input?.missionType ||
      (swarmKey === 'EXT_GEO_RENTAL_HARVESTER' || swarmKey === 'INT_MAP_SPATIAL_CORE'
        ? 'GEO_RENTAL_HARVEST'
        : swarmKey === 'EXT_SOCIAL_MEDIA_COMMAND'
          ? 'SOCIAL_FOLLOWER_CAMPAIGN'
          : swarmKey === 'EXT_ADS_USER_ACQUISITION'
            ? 'ADS_USER_ACQUISITION_PACK'
            : swarmKey === 'EXT_WORLD_EXCELLENCE_RD'
              ? 'WORLD_EXCELLENCE_RD_STUDY'
              : 'INTERNAL_SERVICE_SPECIALIST'),
    'missionType',
    60,
  ).toUpperCase();

  const members = all(
    db,
    `SELECT * FROM sovereign_swarm_members WHERE swarm_key=? ORDER BY created_at ASC`,
    swarmKey,
  );
  if (members.length === 0) {
    throw new DomainError(`Swarm '${swarmKey}' has no specialist members`, 409);
  }

  const requestedServiceKey = input?.serviceKey ? String(input.serviceKey).trim() : null;
  const assignedMember =
    (requestedServiceKey && members.find((m) => m.service_key === requestedServiceKey)) ||
    (input?.slotKey && members.find((m) => m.slot_key === String(input.slotKey).trim())) ||
    members[0];

  const payload = input?.payload && typeof input.payload === 'object' && !Array.isArray(input.payload)
    ? input.payload
    : {};

  let missionOutput;

  if (missionType === 'GEO_RENTAL_HARVEST') {
    const lat = Number(payload.lat ?? 24.7136);
    const lng = Number(payload.lng ?? 46.6753);
    const radiusMeters = Math.max(250, Math.min(25000, Math.round(Number(payload.radiusMeters ?? 1000))));
    const countryCode = String(payload.countryCode || 'SA').trim().toUpperCase().slice(0, 2);
    const sector = String(payload.sector || 'food').trim().toLowerCase().slice(0, 40);
    const modeledPopulation = Math.max(0, Math.round(Number(payload.modeledPopulation ?? 28500)));
    const competitorsInRadius = Math.max(0, Math.round(Number(payload.competitorsInRadius ?? 9)));
    const poisInRadius = Math.max(0, Math.round(Number(payload.poisInRadius ?? 185)));
    const buildingsCount = Math.max(0, Math.round(Number(payload.buildingsCount ?? 420)));

    const catchmentJob = await executeEngineJob(
      db,
      {
        world: 'owner',
        engine: 'site-suitability',
        operation: 'scoreCatchmentProfile',
        payload: {
          siteRef: String(payload.siteRef || 'MAP-CELL-1').slice(0, 80),
          lat,
          lng,
          radiusMeters,
          countryCode: /^[A-Z]{2}$/.test(countryCode) ? countryCode : 'SA',
          sector,
          modeledPopulation,
          populationHexagons: Math.max(1, Math.round(radiusMeters / 200)),
          competitorsInRadius,
          poisInRadius,
          buildingsCount,
          alleysCount: Math.max(0, Math.round(Number(payload.alleysCount ?? 25))),
          farmsCount: Math.max(0, Math.round(Number(payload.farmsCount ?? 0))),
        },
        actor: { id: actor.id, role: 'SUPER_ADMIN' },
      },
      { ...(storageRoot ? { storageRoot } : {}), fetchImpl, env },
    );

    const mapIntelligencePacket = synthesizeRegionalRentalAndMapPacket({
      countryCode,
      city: String(payload.city || 'الرياض').slice(0, 80),
      district: String(payload.district || 'العليا').slice(0, 80),
      sector,
      streetTier: String(payload.streetTier || 'arterial_commercial'),
      areaSqm: Number(payload.areaSqm ?? 120),
      radiusMeters,
      lat,
      lng,
      catchmentOutput: catchmentJob.output,
      officialSqmRentOverride: payload.officialSqmRentOverride ?? null,
    });

    missionOutput = {
      missionType,
      summaryAr: `تم مسح المربع الجغرافي (${mapIntelligencePacket.location.city || ''}${mapIntelligencePacket.location.district ? ' — ' + mapIntelligencePacket.location.district : ''}) وتجهيز بطاقة تصدير الخريطة الموحدة: السكان ${modeledPopulation}، المنافسون ${competitorsInRadius}، ومتوسط إيجار المتر التجاري ${mapIntelligencePacket.rentalIntelligence.commercialSqmAnnualBand.avg} ${mapIntelligencePacket.rentalIntelligence.currency}/سنويًا (بتكلفة تشغيل 0.00 ريال).`,
      mapIntelligencePacket,
    };
  } else if (missionType === 'SOCIAL_FOLLOWER_CAMPAIGN') {
    const platforms = Array.isArray(payload.platforms) && payload.platforms.length > 0
      ? payload.platforms.filter((p) => Boolean(SOCIAL_PLATFORM_SPECS[p]))
      : ['x', 'linkedin', 'instagram', 'tiktok', 'snapchat', 'facebook', 'youtube', 'google_business'];
    const topicAr = String(payload.topicAr || 'كشف تسربات الأرباح ودراسة الجدوى الدقيقة قبل استئجار موقعك القادم').slice(0, 180);
    const landingUrl = String(payload.landingUrl || 'https://biz.jenanpro.sa').trim();

    const utmJob = await executeEngineJob(
      db,
      {
        world: 'owner',
        engine: 'ads',
        operation: 'utmPack',
        payload: {
          destinationUrl: landingUrl.startsWith('https://') ? landingUrl : 'https://biz.jenanpro.sa',
          campaign: String(payload.campaignSlug || 'jenan_organic_followers_wave1').slice(0, 60),
          channels: ['x', 'linkedin', 'instagram', 'tiktok', 'snapchat'],
        },
        actor: { id: actor.id, role: 'SUPER_ADMIN' },
      },
      { ...(storageRoot ? { storageRoot } : {}), fetchImpl, env },
    );

    const validatedPosts = platforms.map((platformId) => {
      const spec = SOCIAL_PLATFORM_SPECS[platformId];
      const hookAr = `قبل توقيع عقد إيجار مشروعك أو توسعك: ${topicAr} عبر محركات جنان برو الدقيقة.`;
      const caption = hookAr.slice(0, Math.min(Math.max(40, spec.captionMaxChars - 80), 170));
      const hashtags = ['جنان_برو', 'حلول_الأعمال', 'دراسة_جدوى', 'ريادة_الأعمال'].slice(0, spec.hashtagLimit);
      const mediaRefs = spec.mediaRequired
        ? [{ mimeType: spec.allowedMediaTypes[0], aspectRatio: spec.supportedAspectRatios[0], assetRef: `jenan-${platformId}-cover` }]
        : [];
      const check = validatePostForPlatform(platformId, {
        caption,
        hashtags,
        mediaRefs,
        linkUrl: 'https://biz.jenanpro.sa',
      });
      return {
        platform: platformId,
        platformNameAr: spec.nameAr,
        valid: check.valid,
        errors: check.errors,
        warnings: check.warnings,
        hook3sAr: 'هل تعلم كم يخسر مشروعك شهريًا دون أن تشعر؟',
        caption,
        hashtags,
        recommendedFormat: spec.supportedAspectRatios[0],
        compliancePolicy: 'ORGANIC_VALUE_DRIVEN_ZERO_SPAM',
      };
    });

    missionOutput = {
      missionType,
      summaryAr: `تم إعداد وفحص خطة إدارة منصات التواصل وجذب المتابعين عبر ${validatedPosts.length} منصات متوافقة 100% مع القيود الرسمية وروابط تتبع التحويل (بتكلفة 0.00 ريال).`,
      platformsCovered: validatedPosts.length,
      validatedPosts,
      attributionLinks: utmJob.output?.links ?? [],
    };
  } else if (missionType === 'ADS_USER_ACQUISITION_PACK') {
    const campaignName = String(payload.campaignName || 'منصة جنان برو — فحص جدوى منشأتك وموقعك بدقة').slice(0, 65);
    const totalBudgetD = new SwarmDecimal(String(payload.plannedAdMediaBudgetSar || '3000'));
    const utmSlug = String(payload.campaignSlug || 'jenan-user-acquisition-q1').slice(0, 60);

    const [utmJob, landingJob] = await Promise.all([
      executeEngineJob(
        db,
        {
          world: 'owner',
          engine: 'ads',
          operation: 'utmPack',
          payload: {
            destinationUrl: 'https://biz.jenanpro.sa',
            campaign: utmSlug,
            channels: ['google_search', 'linkedin', 'x', 'snapchat', 'tiktok', 'instagram'],
          },
          actor: { id: actor.id, role: 'SUPER_ADMIN' },
        },
        { ...(storageRoot ? { storageRoot } : {}), fetchImpl, env },
      ),
      executeEngineJob(
        db,
        {
          world: 'owner',
          engine: 'web',
          operation: 'generateLandingPage',
          payload: {
            organizationKey: 'jenan-pro-growth',
            slug: utmSlug,
            language: 'ar',
            title: campaignName,
            subheadline: 'محركات مالية ومكانية وتشغيلية دقيقة تكشف خبايا منشأتك وتقيّم موقعك قبل الإيجار',
            metaDescription: 'اكتشف تسربات الأرباح وافحص ملاءمة موقعك ودراسة الجدوى عبر محركات جنان برو الدقيقة بعزل أمني تام.',
            baseOrigin: 'https://biz.jenanpro.sa',
            ctaLabel: 'ابدأ فحص منشأتك الآن',
            ctaUrl: 'https://biz.jenanpro.sa',
            features: [
              { title: 'خريطة جنان الذكية', description: 'تحليل السكان والمنافسين والنطاقات الإيجارية قبل التوقيع.' },
              { title: 'كشف تسربات الأرباح والبيع بخسارة', description: 'محركات حسابية حتمية تفحص كل منتج وفرع بدقة.' },
              { title: 'عزل تام وأمان سيادي', description: 'خصوصية مطلقة لبيانات كل منشأة دون أي تداخل.' },
            ],
          },
          actor: { id: actor.id, role: 'SUPER_ADMIN' },
        },
        { ...(storageRoot ? { storageRoot } : {}), fetchImpl, env },
      ),
    ]);

    const channelSplits = [
      { network: 'google_ads', sharePct: '30', objective: 'HIGH_INTENT_SEARCH_SIGNUPS' },
      { network: 'linkedin_ads', sharePct: '20', objective: 'B2B_DECISION_MAKERS' },
      { network: 'x_ads', sharePct: '20', objective: 'SAUDI_GCC_FOUNDERS_ENGAGEMENT' },
      { network: 'snapchat_ads', sharePct: '15', objective: 'LOCAL_RETAIL_CAFE_OWNERS' },
      { network: 'tiktok_ads', sharePct: '15', objective: 'VIRAL_TOOL_DEMOS' },
    ].map((ch) => ({
      ...ch,
      allocatedMediaBudgetSar: totalBudgetD.mul(ch.sharePct).div(100).toFixed(2),
    }));

    missionOutput = {
      missionType,
      summaryAr: `تم بناء حزمة الإعلانات واستقطاب المستخدمين: صفحة هبوط عربية متوافقة مع SEO (جاهزية ${landingJob.output?.seoAudit?.readinessPercent ?? 100}%)، توزيع ميزانية الشبكات الخمس، وحزمة روابط UTM (تكلفة إنتاج الحزمة 0.00 ريال).`,
      channelAllocations: channelSplits,
      landingPageSeoAudit: landingJob.output?.seoAudit ?? null,
      utmLinks: utmJob.output?.links ?? [],
    };
  } else if (missionType === 'INTERNAL_SERVICE_SPECIALIST') {
    const memberEngines = JSON.parse(assignedMember.bound_engines_json || '[]');
    const requestedEngine = payload.engine ? String(payload.engine).trim() : memberEngines[0];
    if (!requestedEngine || !VALID_ENGINES.has(requestedEngine)) {
      throw new DomainError(`Invalid or missing engine for specialist '${assignedMember.slot_key}'`, 400);
    }
    if (!memberEngines.includes(requestedEngine)) {
      throw new DomainError(
        `Engine '${requestedEngine}' is outside specialist '${assignedMember.slot_key}' bound engines (${memberEngines.join(', ')})`,
        403,
      );
    }
    const defaultOp = CENTRAL_ENGINE_CATALOG[requestedEngine].operations[0];
    const operation = payload.operation ? String(payload.operation).trim() : defaultOp;
    const enginePayload =
      payload.enginePayload && typeof payload.enginePayload === 'object'
        ? payload.enginePayload
        : {};

    const engineJob = await executeEngineJob(
      db,
      {
        world: 'owner',
        engine: requestedEngine,
        operation,
        payload: enginePayload,
        actor: { id: actor.id, role: 'SUPER_ADMIN' },
      },
      { ...(storageRoot ? { storageRoot } : {}), fetchImpl, env },
    );

    missionOutput = {
      missionType,
      specialistNameAr: assignedMember.name_ar,
      serviceKey: assignedMember.service_key,
      serviceAr: assignedMember.service_ar,
      engineExecuted: requestedEngine,
      operationExecuted: operation,
      summaryAr: `نفّذ المتخصص «${assignedMember.name_ar}» مهمة خدمة «${assignedMember.service_ar}» عبر المحرك (${requestedEngine}#${operation}) بدقة حتمية وبتكلفة 0.00 ريال.`,
      engineOutput: engineJob.output,
    };
  } else if (missionType === 'WORLD_EXCELLENCE_RD_STUDY') {
    const targetWorld = String(payload.targetWorld || 'business').trim().toLowerCase().slice(0, 40);
    const focusAxis = String(payload.focusAxis || 'efficiency-professionalism-and-prestige').trim().slice(0, 80);
    const currentResponseMs = Math.max(10, Number(payload.currentAvgResponseMs ?? 140));
    const currentCacheHitPct = Math.max(0, Math.min(100, Number(payload.currentCacheHitPct ?? 94)));

    const improvementHeadroomD = new SwarmDecimal(100).minus(currentCacheHitPct);
    const projectedLatencyTargetMsD = new SwarmDecimal(currentResponseMs).mul('0.72');

    const recommendationsAr = [
      `رفع الاحترافية التنفيذية في عالم (${targetWorld}): توحيد ملخص القرار التنفيذي في الصفحة الأولى لكل تقرير مع مؤشر ثقة المصدر والخطوة العملية التالية.`,
      `تعزيز الكفاءة والسرعة بصفر تكلفة: رفع إصابة الكاش العام للمؤشرات المرجعية بنسبة +${improvementHeadroomD.toFixed(1)}% للوصول بزمن الاستجابة المستهدف إلى ${projectedLatencyTargetMsD.toFixed(0)} مللي ثانية.`,
      `تعزيز المكانة التنافسية للمنصة: إبراز بطاقة الذكاء المكاني والإيجاري المصدّرة من خريطة جنان كمعيار حصري يسبق قرار التوقيع أو التوسع.`,
    ];

    missionOutput = {
      missionType,
      targetWorld,
      focusAxis,
      summaryAr: `أنجز سرب التميز والابتكار دراسة رفع كفاءة واحترافية ومكانة عالم (${targetWorld}) بصفر تكلفة (0.00 ريال) وصاغ ${recommendationsAr.length} توصيات تطويرية قابلة للتنفيذ الفوري.`,
      quantitativeTargets: {
        currentAvgResponseMs: currentResponseMs,
        projectedLatencyTargetMs: Number(projectedLatencyTargetMsD.toFixed(0)),
        currentCacheHitPct,
        additionalCacheHeadroomPct: improvementHeadroomD.toFixed(1),
      },
      recommendationsAr,
    };
  } else {
    throw new DomainError(`Unsupported swarm missionType: ${missionType}`, 400);
  }

  const missionId = randomUUID();
  const ts = nowIso();
  const outputSha256 = sha256Canonical(missionOutput);

  transact(db, () => {
    const sealedPayload = sealJsonField(payload, {
      world: 'intelligence',
      domain: 'sovereign-swarm-missions',
      rowId: missionId,
      field: 'payload_sealed',
      env,
    });
    const sealedResult = sealJsonField(missionOutput, {
      world: 'intelligence',
      domain: 'sovereign-swarm-missions',
      rowId: missionId,
      field: 'result_sealed',
      env,
    });

    run(
      db,
      `INSERT INTO sovereign_swarm_missions (
        id, swarm_key, wing, world, mission_type, target_service_key,
        assigned_slot_key, assigned_robot_id, execution_mode,
        paid_llm_tokens_used, cost_sar, status, output_sha256,
        payload_sealed, result_sealed, actor_id, created_at
      ) VALUES (?,?,?,?,?,?,?,?,'LOCAL_DETERMINISTIC_PLAN',0,'0.00','COMPLETED',?,?,?,?,?)`,
      missionId,
      swarmKey,
      catalogSwarm.wing,
      catalogSwarm.world,
      missionType,
      assignedMember.service_key,
      assignedMember.slot_key,
      assignedMember.robot_id,
      outputSha256,
      sealedPayload,
      sealedResult,
      actor.id,
      ts,
    );

    run(
      db,
      `UPDATE sovereign_swarm_members SET missions_count = missions_count + 1, updated_at = ? WHERE id = ?`,
      ts,
      assignedMember.id,
    );
    run(
      db,
      `UPDATE sovereign_swarms SET missions_executed = missions_executed + 1, updated_at = ? WHERE swarm_key = ?`,
      ts,
      swarmKey,
    );
  });

  return Object.freeze({
    missionId,
    swarmKey,
    wing: catalogSwarm.wing,
    world: catalogSwarm.world,
    assignedSpecialist: Object.freeze({
      slotKey: assignedMember.slot_key,
      robotId: assignedMember.robot_id,
      nameAr: assignedMember.name_ar,
      roleKey: assignedMember.role_key,
      serviceKey: assignedMember.service_key,
      serviceAr: assignedMember.service_ar,
    }),
    executionMode: 'LOCAL_DETERMINISTIC_PLAN',
    paidLlmTokensUsed: 0,
    costSar: '0.00',
    outputSha256,
    createdAt: ts,
    output: missionOutput,
  });
}
