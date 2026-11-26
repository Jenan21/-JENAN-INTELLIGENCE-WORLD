/**
 * JENAN SECRET INTELLIGENCE WORLD — Specialized World & Department Robot Blueprint Mapping.
 *
 * Maps each target world (`business`, `spatial-maps`, `software`, `design`, `marketing`, `stores`)
 * and each Secret Command Department (`sales`, `executive`, `factory`, `academy`) to verified
 * blueprint IDs inside `CATALOG.robots`, with deterministic validation and zero auto-activation.
 */
import { randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import { attachCertifiedCandidate, createFactoryBatch } from './production-service.mjs';

const VALID_BLUEPRINTS = new Set(CATALOG.robots.map((r) => r.id));

const RAW_WORLD_ROBOT_PROFILES = [
  {
    profileKey: 'business-feasibility-director',
    world: 'business',
    department: 'business-analysis',
    blueprintId: 'platform.feasibility.analyst',
    specialization: 'financial-and-operational-feasibility',
    boundPool: 'business-analysis',
    titleAr: 'محلل الجدوى المالية والتشغيلية والمخاطر الحتمية (عالم الأعمال)',
    titleEn: 'Deterministic Financial & Operational Feasibility Analyst',
    mandatoryEngineKeys: ['financial-feasibility', 'operational-feasibility', 'risk-decision'],
  },
  {
    profileKey: 'business-diagnostics-auditor',
    world: 'business',
    department: 'business-analysis',
    blueprintId: 'platform.payments-finance.auditor',
    specialization: 'profit-leaks-and-financing-readiness',
    boundPool: 'business-analysis',
    titleAr: 'مدقق خبايا المنشأة وتسربات الأرباح والجاهزية التمويلية (عالم الأعمال)',
    titleEn: 'Profit Leaks, Financing Readiness & Khabaya Auditor',
    mandatoryEngineKeys: ['financing-readiness', 'profit-leaks', 'selling-at-loss', 'comprehensive-khabaya'],
  },
  {
    profileKey: 'spatial-intelligence-cartographer',
    world: 'business',
    department: 'spatial-maps',
    blueprintId: 'platform.spatial-maps.analyst',
    specialization: 'site-suitability-and-catchment',
    boundPool: 'spatial-maps',
    titleAr: 'محلل ملاءمة المواقع والمسارات والسياج الجغرافي (خريطة جنان برو)',
    titleEn: 'Spatial Site Suitability & Catchments Analyst',
    mandatoryEngineKeys: ['site-suitability', 'spatial-routing', 'geofence-catchment', 'map-layers'],
  },
  {
    profileKey: 'sales-growth-coordinator',
    world: 'marketing',
    department: 'sales',
    blueprintId: 'platform.market-intelligence.coordinator',
    specialization: 'commercial-funnel-and-sales-enablement',
    boundPool: 'business-analysis',
    titleAr: 'منسق المبيعات والنمو التجاري وتحويل الفرص (قسم المبيعات)',
    titleEn: 'Sales Funnel, Pricing & Commercial Growth Coordinator',
    mandatoryEngineKeys: ['competitor-analysis', 'market-demand', 'opportunity-gap', 'ads'],
  },
  {
    profileKey: 'marketing-elite-creative',
    world: 'marketing',
    department: 'marketing',
    blueprintId: 'frontier.creative-industries.inventor',
    specialization: 'advertising-marketing',
    boundPool: 'marketing',
    titleAr: 'الروبوت الإعلاني والإبداعي متعدد الصيغ (عالم التسويق)',
    titleEn: 'Creative Advertising & Multi-Channel Marketing Specialist',
    mandatoryEngineKeys: ['social', 'ads', 'web', 'creative', 'brand', 'brochure'],
  },
  {
    profileKey: 'software-architecture-builder',
    world: 'software',
    department: 'software',
    blueprintId: 'platform.software-engineering.inventor',
    specialization: 'software-and-document-engines',
    boundPool: 'software',
    titleAr: 'مهندس البرمجيات ومحركات المستندات والملفات (عالم البرمجيات)',
    titleEn: 'Software & Document Engines Architect',
    mandatoryEngineKeys: ['pdf', 'sheets', 'docs', 'files'],
  },
  {
    profileKey: 'executive-governance-auditor',
    world: 'owner',
    department: 'executive',
    blueprintId: 'platform.robot-governance.auditor',
    specialization: 'executive-governance-and-immunity',
    boundPool: 'business-analysis',
    titleAr: 'مدقق الحوكمة التنفيذية ومناعة العوالم وسقوف التكلفة (الإدارة العليا)',
    titleEn: 'Executive Governance, Multi-World Immunity & Cost Auditor',
    mandatoryEngineKeys: ['risk-decision', 'sector-metrics'],
  },
  {
    profileKey: 'stores-commerce-optimizer',
    world: 'stores',
    department: 'stores',
    blueprintId: 'platform.geo-expansion.analyst',
    specialization: 'ecommerce-unit-economics-and-sites',
    boundPool: 'design',
    titleAr: 'محلل كفاءة المتاجر والهوية التجارية والتوسع (عالم المتاجر)',
    titleEn: 'Stores Unit Economics, Branding & Expansion Analyst',
    mandatoryEngineKeys: ['creative', 'brand', 'web', 'selling-at-loss', 'site-suitability'],
  },
];

// Verify all mapped blueprint IDs exist inside CATALOG.robots at module evaluation (truthfulness check)
for (const profile of RAW_WORLD_ROBOT_PROFILES) {
  if (!VALID_BLUEPRINTS.has(profile.blueprintId)) {
    throw new Error(`Invalid blueprint mapping in WORLD_ROBOT_PROFILES: ${profile.blueprintId}`);
  }
}

export const WORLD_ROBOT_PROFILES = Object.freeze(
  RAW_WORLD_ROBOT_PROFILES.map((p) =>
    Object.freeze({
      ...p,
      mandatoryEngineKeys: Object.freeze([...p.mandatoryEngineKeys]),
      executableByDefault: false,
    }),
  ),
);

export function listWorldRobotProfiles({ world = null, department = null } = {}) {
  return WORLD_ROBOT_PROFILES.filter((p) => {
    if (world && p.world !== world) return false;
    if (department && p.department !== department) return false;
    return true;
  });
}

export function getWorldRobotProfile(profileKey) {
  const found = WORLD_ROBOT_PROFILES.find((p) => p.profileKey === profileKey);
  if (!found) throw new DomainError(`Unknown world robot profile: ${profileKey}`, 404);
  return found;
}

/**
 * Stages a governed non-executable production batch for any specialist world robot profile.
 */
export function prepareSpecializedWorldBatch(db, input, actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || !actor.id) {
    throw new DomainError('SUPER_ADMIN owner authorization required for specialized batch planning', 403);
  }
  const profile = getWorldRobotProfile(input?.profileKey);
  const candidateIds = Array.isArray(input?.candidateIds) ? input.candidateIds : [];
  if (candidateIds.length === 0) {
    throw new DomainError('candidateIds array of certified Academy profile IDs is required', 400);
  }
  let batch = createFactoryBatch(
    db,
    {
      world: profile.world,
      specialization: profile.specialization,
      blueprintId: profile.blueprintId,
      mission: profile.department,
      quantity: Math.max(candidateIds.length, Number(input?.quantity ?? candidateIds.length)),
      idempotencyKey: input?.idempotencyKey || `batch-${profile.profileKey}-${randomUUID()}`,
    },
    actor,
  );
  for (const profileId of candidateIds) {
    batch = attachCertifiedCandidate(db, batch.id, profileId, actor);
  }
  return Object.freeze({
    ...batch,
    profileKey: profile.profileKey,
    department: profile.department,
    boundPool: profile.boundPool,
    executableByDefault: false,
  });
}
