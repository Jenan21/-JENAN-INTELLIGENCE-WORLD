/**
 * Central Registry & Dispatcher for JENAN SECRET INTELLIGENCE WORLD
 * Business Analysis Pool (`business-analysis`) — 13 Deterministic Engines:
 *   7 Core Analytical Engines + 6 Business Solutions Diagnostic Engines.
 */
import { DomainError } from '../../core.mjs';
import { runCompetitorAnalysis, ENGINE_VERSION as COMP_V } from './competitor-analysis-engine.mjs';
import { runFinancialFeasibility, ENGINE_VERSION as FIN_V } from './financial-feasibility-engine.mjs';
import { runMarketDemand, ENGINE_VERSION as MKT_V } from './market-demand-engine.mjs';
import { runOperationalFeasibility, ENGINE_VERSION as OPS_V } from './operational-feasibility-engine.mjs';
import { runOpportunityGap, ENGINE_VERSION as GAP_V } from './opportunity-gap-engine.mjs';
import { runRiskDecision, ENGINE_VERSION as RISK_V } from './risk-decision-engine.mjs';
import { runSectorMetrics, ENGINE_VERSION as SEC_V } from './sector-metrics-engine.mjs';
import { runFinancingReadiness, ENGINE_VERSION as FIN_READ_V } from './financing-readiness-engine.mjs';
import { runProfitLeaks, ENGINE_VERSION as LEAKS_V } from './profit-leaks-engine.mjs';
import { runSellingAtLoss, ENGINE_VERSION as LOSS_V } from './selling-at-loss-engine.mjs';
import { runEmployeePerformance, ENGINE_VERSION as EMP_V } from './employee-performance-engine.mjs';
import { runFieldReps, ENGINE_VERSION as REPS_V } from './field-reps-engine.mjs';
import { runComprehensiveKhabaya, ENGINE_VERSION as KHAB_V } from './comprehensive-khabaya-engine.mjs';

export const BUSINESS_ANALYSIS_CATALOG = Object.freeze({
  'competitor-analysis': Object.freeze({
    key: 'competitor-analysis',
    pillar: 'business-analysis',
    version: COMP_V,
    titleAr: 'محرك تحليل المنافسين والفجوات التنافسية',
    titleEn: 'Competitor Analysis Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'benchmarkDistribution', 'priceGapAnalysis']),
    runner: runCompetitorAnalysis,
  }),
  'financial-feasibility': Object.freeze({
    key: 'financial-feasibility',
    pillar: 'business-analysis',
    version: FIN_V,
    titleAr: 'محرك الجدوى المالية والتدفقات والعائد',
    titleEn: 'Financial Feasibility & NPV/IRR Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'breakEven', 'cashFlowProjection', 'sensitivityAnalysis']),
    runner: runFinancialFeasibility,
  }),
  'market-demand': Object.freeze({
    key: 'market-demand',
    pillar: 'business-analysis',
    version: MKT_V,
    titleAr: 'محرك الطلب السوقي وTAM/SAM/SOM',
    titleEn: 'Market Demand Sizing Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'tamSamSom', 'timeSeriesGrowth', 'explicitCohortEstimate']),
    runner: runMarketDemand,
  }),
  'operational-feasibility': Object.freeze({
    key: 'operational-feasibility',
    pillar: 'business-analysis',
    version: OPS_V,
    titleAr: 'محرك الجدوى التشغيلية والطاقة الاستيعابية',
    titleEn: 'Operational Feasibility & Bottleneck Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'capacityPlan', 'staffingPlan', 'inventorySafety']),
    runner: runOperationalFeasibility,
  }),
  'opportunity-gap': Object.freeze({
    key: 'opportunity-gap',
    pillar: 'business-analysis',
    version: GAP_V,
    titleAr: 'محرك كشف فجوات الفرص السوقية',
    titleEn: 'Opportunity Gap Detection Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'demandSupplyGap', 'benchmarkGap']),
    runner: runOpportunityGap,
  }),
  'risk-decision': Object.freeze({
    key: 'risk-decision',
    pillar: 'business-analysis',
    version: RISK_V,
    titleAr: 'محرك مصفوفة المخاطر والقرار الحتمي',
    titleEn: 'Risk Matrix & Deterministic Decision Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['evaluate', 'validateRules', 'severityMatrix']),
    runner: runRiskDecision,
  }),
  'sector-metrics': Object.freeze({
    key: 'sector-metrics',
    pillar: 'business-analysis',
    version: SEC_V,
    titleAr: 'محرك مؤشرات القطاعات والمعايير التشغيلية',
    titleEn: 'Sector Metrics & Unit Economics Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'compareToGovernedBenchmark', 'unitEconomics']),
    runner: runSectorMetrics,
  }),
  'financing-readiness': Object.freeze({
    key: 'financing-readiness',
    pillar: 'business-analysis',
    version: FIN_READ_V,
    titleAr: 'محرك الجاهزية التمويلية والسيولة وDSCR',
    titleEn: 'Financing Readiness & Solvency Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['evaluate', 'analyze', 'cashBalance']),
    runner: runFinancingReadiness,
  }),
  'profit-leaks': Object.freeze({
    key: 'profit-leaks',
    pillar: 'business-analysis',
    version: LEAKS_V,
    titleAr: 'محرك كشف تسربات الأرباح والهدر الخفي',
    titleEn: 'Profit Leaks Detection Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'auditExpenses', 'detectHiddenWaste']),
    runner: runProfitLeaks,
  }),
  'selling-at-loss': Object.freeze({
    key: 'selling-at-loss',
    pillar: 'business-analysis',
    version: LOSS_V,
    titleAr: 'محرك كشف البيع بالخسارة وهوامش التسعير',
    titleEn: 'Selling-At-Loss SKU Audit Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'auditSkuPricing']),
    runner: runSellingAtLoss,
  }),
  'employee-performance': Object.freeze({
    key: 'employee-performance',
    pillar: 'business-analysis',
    version: EMP_V,
    titleAr: 'محرك تقييم كفاءة وأداء القوى العاملة المجهّل',
    titleEn: 'Anonymized Employee Performance Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'evaluateTeam']),
    runner: runEmployeePerformance,
  }),
  'field-reps': Object.freeze({
    key: 'field-reps',
    pillar: 'business-analysis',
    version: REPS_V,
    titleAr: 'محرك متابعة المندوبين والسياج الجغرافي Haversine',
    titleEn: 'Field Reps Geofence & Route Audit Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'verifyGeofenceCompliance', 'routeAudit']),
    runner: runFieldReps,
  }),
  'comprehensive-khabaya': Object.freeze({
    key: 'comprehensive-khabaya',
    pillar: 'business-analysis',
    version: KHAB_V,
    titleAr: 'محرك تحليل خبايا المنشأة وتنقية جنان الموحد',
    titleEn: 'Comprehensive Khabaya & Jenan-Tanqi Unified Engine',
    deterministic: true,
    producesArtifacts: false,
    operations: Object.freeze(['analyze', 'tanqiPurify', 'sanitizeTable']),
    runner: runComprehensiveKhabaya,
  }),
});

export function executeBusinessAnalysisEngine(engineKey, operation, payload = {}) {
  const entry = BUSINESS_ANALYSIS_CATALOG[engineKey];
  if (!entry) {
    throw new DomainError(`Unknown business-analysis engine '${engineKey}'`, 404);
  }
  const op = operation || entry.operations[0];
  if (!entry.operations.includes(op)) {
    throw new DomainError(`Operation '${op}' not supported by engine '${engineKey}'`, 400);
  }
  const output = entry.runner(op, payload);
  return {
    output,
    artifacts: [],
  };
}
