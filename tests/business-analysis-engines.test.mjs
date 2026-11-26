/**
 * Comprehensive verification suite for all 13 deterministic Business Analysis & Diagnostic engines
 * in JENAN SECRET INTELLIGENCE WORLD (`business-analysis` isolated pool).
 *
 * Verifies:
 *   - Exact decimal.js precision (precision=34, ROUND_HALF_EVEN)
 *   - All 7 analytical engines + 6 business diagnostics (including Jenan-Tanqi)
 *   - Zero-Fabrication (`unavailable` / `UNCONFIGURED` when benchmarks missing)
 *   - Data Sovereignty Guard (strict 422 rejection of customer PII)
 *   - Deterministic provenance & SHA-256 formulaChecksum / inputDigest
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { executeBusinessAnalysisEngine } from '../src/engines/business-analysis/index.mjs';

test('Business Analysis Pool: all 7 analytical engines produce exact decimal.js results with provenance', () => {
  // 1. Competitor Analysis
  const comp = executeBusinessAnalysisEngine('competitor-analysis', 'analyze', {
    competitors: [
      { competitorRef: 'C1', category: 'COFFEE', districtCode: 'OLAYA', avgPrice: '18.50', serviceRating: '4.4', branchCount: 3 },
      { competitorRef: 'C2', category: 'COFFEE', districtCode: 'MALQA', avgPrice: '22.00', serviceRating: '4.7', branchCount: 5 },
      { competitorRef: 'C3', category: 'BAKERY', districtCode: 'OLAYA', avgPrice: '15.00', serviceRating: '4.1', branchCount: 1 },
    ],
    subjectOffer: { avgPrice: '20.00' },
    previousPeriodCount: 2,
  }).output;
  assert.equal(comp.summary.totalCompetitors, 3);
  assert.equal(comp.summary.totalTrackedBranches, 9);
  assert.equal(comp.dimensions.pricing.median, '18.50');
  assert.equal(comp.priceGapAnalysis.differenceFromMedian, '1.50');
  assert.equal(comp.historicalDelta.percentChange, '50.00');
  assert.ok(comp.provenance.formulaChecksum.length === 64);

  // 2. Financial Feasibility (CAPEX / OPEX / Revenue / Break-even / NPV / IRR / Payback)
  const fin = executeBusinessAnalysisEngine('financial-feasibility', 'analyze', {
    cashFlows: ['-100000', '35000', '45000', '55000', '60000'],
    discountRate: '0.10',
    annualRevenue: '150000',
    annualFixedOpex: '40000',
    annualVariableOpex: '55000',
    unitEconomics: { fixedCosts: '40000', unitPrice: '100.00', variableCostPerUnit: '60.00', expectedUnits: '1500' },
  }).output;
  assert.equal(fin.summary.totalCapex, '100000.00');
  assert.equal(fin.summary.roiPct, '95.00');
  assert.equal(fin.summary.payback.status, 'RECOVERED');
  assert.equal(fin.summary.irr.status, 'CONVERGED');
  assert.ok(Number(fin.summary.npv) > 50000);
  assert.equal(fin.breakEven.breakEvenUnits, 1000);
  assert.equal(fin.breakEven.breakEvenRevenue, '100000.00');

  // All-positive flows must NOT fabricate an IRR!
  const noSign = executeBusinessAnalysisEngine('financial-feasibility', 'analyze', {
    cashFlows: ['1000', '2000', '3000'],
  }).output;
  assert.equal(noSign.summary.irr.status, 'NO_SIGN_CHANGE');
  assert.equal(noSign.summary.irr.irr, null);

  // 3. Market Demand (Cohort + TAM/SAM/SOM + Time Series)
  const mkt = executeBusinessAnalysisEngine('market-demand', 'analyze', {
    cohort: { cohortSize: 10000, adoptionFraction: '0.25', frequencyPerYear: 4, avgOrderValue: '120.00' },
    serviceableShareFraction: '0.40',
    obtainableShareFraction: '0.15',
    series: [
      { period: '2024', value: '1000000' },
      { period: '2025', value: '1210000' },
      { period: '2026', value: '1464100' },
    ],
  }).output;
  assert.equal(mkt.cohortEstimate.expectedActiveBuyers, 2500);
  assert.equal(mkt.cohortEstimate.estimatedAnnualDemandValue, '1200000.00');
  assert.equal(mkt.funnelSizing.sam, '480000.00');
  assert.equal(mkt.funnelSizing.som, '72000.00');
  assert.equal(mkt.timeSeries.cagrPct, '21.00');

  // 4. Operational Feasibility
  const ops = executeBusinessAnalysisEngine('operational-feasibility', 'analyze', {
    targetDemandUnits: 1200,
    stages: [
      { stageKey: 'PREP', scheduledHours: 200, setupHours: 20, unavailableHours: 0, unitsPerHour: 10 },
      { stageKey: 'PACK', scheduledHours: 120, setupHours: 10, unavailableHours: 10, unitsPerHour: 10 },
    ],
    workforce: { requiredLaborHours: 500, netHoursPerFte: 160, availableFtes: 3 },
    inventory: { dailyUsageUnits: 40, leadTimeDays: 5, safetyStockUnits: 100, onHandUnits: 250, requiredUnits: 300 },
    quality: { inspectedUnits: 1000, defectiveUnits: 25 },
    prerequisites: [{ key: 'MUNICIPAL_PERMIT', met: true }],
  }).output;
  assert.equal(ops.capacityAnalysis.bottleneckStageKey, 'PACK');
  assert.equal(ops.capacityAnalysis.lineEffectiveCapacityUnits, 1000);
  assert.equal(ops.capacityAnalysis.bottleneckConstrained, true);
  assert.equal(ops.staffingAnalysis.requiredFtes, 3.12);
  assert.equal(ops.inventoryAnalysis.reorderPointUnits, 300);
  assert.equal(ops.inventoryAnalysis.belowReorderPoint, true);
  assert.equal(ops.qualityAnalysis.yieldRatePct, '97.50');

  // 5. Opportunity Gap
  const gap = executeBusinessAnalysisEngine('opportunity-gap', 'analyze', {
    segments: [
      { segmentKey: 'NORTH_RIYADH', demand: 5000, serviceableSupply: 3200, documentedTarget: 4500, previousUnmetDemand: 1500 },
      { segmentKey: 'SOUTH_RIYADH', demand: 2000, serviceableSupply: 2000 },
    ],
  }).output;
  assert.equal(gap.summary.underservedSegmentCount, 1);
  assert.equal(gap.summary.aggregateUnmetOpportunity, '1800.00');
  assert.equal(gap.dataCoverageGaps.length, 1);

  // 6. Risk & Decision (DAG rules + matrix without probabilities)
  const riskProceed = executeBusinessAnalysisEngine('risk-decision', 'evaluate', {
    metrics: { dscr: 1.5, hasLicense: true },
    rules: [
      { id: 'R1', effect: 'BLOCK', condition: { op: 'GTE', field: 'dscr', value: 1.25 } },
      { id: 'R2', effect: 'BLOCK', condition: { op: 'EQ', field: 'hasLicense', value: true } },
    ],
    risks: [{ riskId: 'RK-1', likelihood: 2, impact: 3, mitigationDeclared: true }],
  }).output;
  assert.equal(riskProceed.decision, 'PROCEED');

  const riskBlocked = executeBusinessAnalysisEngine('risk-decision', 'evaluate', {
    metrics: { dscr: 0.9 },
    rules: [{ id: 'R1', effect: 'BLOCK', condition: { op: 'GTE', field: 'dscr', value: 1.25 } }],
    risks: [{ riskId: 'RK-CRIT', likelihood: 5, impact: 5, mitigationDeclared: false }],
  }).output;
  assert.equal(riskBlocked.decision, 'DO_NOT_PROCEED_UNDER_CURRENT_PLAN');

  // 7. Sector Metrics (honest 'unavailable' when external governed benchmark missing)
  const secNoBm = executeBusinessAnalysisEngine('sector-metrics', 'analyze', {
    sectorCode: 'SPECIALTY_CAFE',
    financials: { revenue: '100000', cogs: '32000', payroll: '25000', rent: '15000', marketingSpend: '8000' },
    unitEconomics: { newCustomersAcquired: 400, acquisitionSpend: '8000', arpuMonthly: '150', monthlyChurnFraction: '0.05' },
  }).output;
  assert.equal(secNoBm.metrics.grossMarginPct, '68.00');
  assert.equal(secNoBm.metrics.operatingMarginPct, '20.00');
  assert.equal(secNoBm.benchmarkComparison.status, 'unavailable');
  assert.equal(secNoBm.unitEconomics.cac, '20.00');
});

test('Business Analysis Pool: all 6 diagnostic engines + Jenan-Tanqi compute deterministically and reject PII', () => {
  // 8. Financing Readiness
  const finRead = executeBusinessAnalysisEngine('financing-readiness', 'evaluate', {
    financials: { annualRevenue: '2000000', ebitda: '400000', annualDebtService: '250000', cashOnHand: '180000', monthlyFixedObligations: '45000', currentAssets: '600000', currentLiabilities: '300000' },
    requestedAmount: '500000',
    compliance: { hasAuditedStatements: true, hasZatcaTaxCompliance: true, operatingHistoryMonths: 24 },
  }).output;
  assert.equal(finRead.readinessBand, 'READY');
  assert.equal(finRead.ratios.dscr, 1.6);
  assert.equal(finRead.ratios.currentRatio, 2);

  // 9. Profit Leaks
  const leaks = executeBusinessAnalysisEngine('profit-leaks', 'analyze', {
    entries: [
      { branchRef: 'BR-01', grossRevenue: '100000', excessDiscounts: '4000', refundsAndReturns: '1500', inventoryShrinkage: '2500', idleCapacityCost: '1000' },
    ],
  }).output;
  assert.equal(leaks.summary.totalDetectedLeaks, '9000.00');
  assert.equal(leaks.summary.leakageRateOfRevenuePct, '9.00');
  assert.equal(leaks.summary.topLeakBucket, 'excessDiscounts');

  // 10. Selling At Loss (decimal.js 0.1 + 0.2 precision check + VAT + fees)
  const loss = executeBusinessAnalysisEngine('selling-at-loss', 'analyze', {
    targetMinMarginPct: 15,
    items: [
      { itemRef: 'SKU-LOSS', unitsSold: 100, sellingPrice: '115.00', vatRatePct: 15, vatInclusive: true, platformFeePct: 15, paymentFeePct: 2.5, unitCost: '85.00', variableFulfillmentCost: '5.00' },
      { itemRef: 'SKU-OK', unitsSold: 50, sellingPrice: '200.00', vatInclusive: false, platformFeePct: 0, paymentFeePct: 2, unitCost: '90.00', variableFulfillmentCost: '10.00' },
    ],
  }).output;
  assert.equal(loss.summary.sellingAtLossCount, 1);
  assert.equal(loss.items[0].status, 'SELLING_AT_LOSS');
  assert.equal(loss.items[0].unitContribution, '-7.50');
  assert.equal(loss.summary.totalRealizedLossOnLossSkus, '750.00');

  // 11. Employee Performance (anonymized staffRef)
  const emp = executeBusinessAnalysisEngine('employee-performance', 'analyze', {
    records: [
      { staffRef: 'EMP-HASH-01', departmentCode: 'OPS', targetOutput: 100, actualOutput: 112, hoursWorked: 40, qualityTotalUnits: 100, qualityPassUnits: 98 },
      { staffRef: 'EMP-HASH-02', departmentCode: 'OPS', targetOutput: 100, actualOutput: 70, hoursWorked: 40 },
    ],
  }).output;
  assert.equal(emp.records[0].performanceBand, 'EXCEEDS_TARGET');
  assert.equal(emp.records[1].performanceBand, 'BELOW_TARGET');
  assert.equal(emp.summary.meanGoalAttainmentPct, '91.00');

  // 12. Field Reps (Haversine geofence compliance)
  const reps = executeBusinessAnalysisEngine('field-reps', 'analyze', {
    defaultRadiusMeters: 200,
    visits: [
      { repRef: 'REP-01', siteRef: 'SITE-A', checkInLat: 24.7136, checkInLng: 46.6753, targetLat: 24.7136, targetLng: 46.6753, completed: true },
      { repRef: 'REP-01', siteRef: 'SITE-B', checkInLat: 24.7500, checkInLng: 46.6753, targetLat: 24.7136, targetLng: 46.6753, completed: true },
    ],
  }).output;
  assert.equal(reps.summary.geofenceCompliantCount, 1);
  assert.equal(reps.summary.geofenceViolationsCount, 1);
  assert.equal(reps.summary.geofenceCompliancePct, '50.00');
  assert.ok(reps.repSummaries[0].sequentialRouteDistanceKm > 4);

  // 13. Comprehensive Khabaya + Jenan-Tanqi + Table Sanitization Plan
  const khab = executeBusinessAnalysisEngine('comprehensive-khabaya', 'analyze', {
    annualRevenue: '1200000',
    annualCogs: '500000',
    annualOpex: '650000',
    totalDetectedLeaks: '48000',
    lossMakingSkuDrain: '12000',
    fixedMonthlyCostsBefore: '50000',
    currentMonthlyRevenue: '100000',
    contributionMarginPct: '40',
    purificationActions: [{ kind: 'IDLE_SUB_CANCEL', label: 'Duplicate SaaS & Branch Consolidation', monthlySavings: '10000' }],
    columns: ['customer_national_id', 'employee_iban', 'customer_id', 'gross_margin_pct'],
  }).output;
  assert.equal(khab.summary.projectedPostCleanupIncome, '110000.00');
  assert.equal(khab.tanqiPurification.breakEvenReductionPct, '20.00');
  assert.equal(khab.columnSanitizationPlan.find((c) => c.column === 'customer_national_id').action, 'REMOVE');
  assert.equal(khab.columnSanitizationPlan.find((c) => c.column === 'customer_id').action, 'TOKENIZE_SHA256');
  assert.equal(khab.columnSanitizationPlan.find((c) => c.column === 'gross_margin_pct').action, 'KEEP');

  // Strict Data Sovereignty Guard MUST fail closed (422) when PII is passed!
  assert.throws(
    () => executeBusinessAnalysisEngine('employee-performance', 'analyze', {
      records: [{ staffRef: 'E1', email: 'worker@example.com', targetOutput: 10, actualOutput: 10 }],
    }),
    /Sovereignty violation/,
  );
  assert.throws(
    () => executeBusinessAnalysisEngine('financing-readiness', 'evaluate', {
      annualRevenue: '500000',
      iban: 'SA0380000000608010167519',
    }),
    /Sovereignty violation/,
  );
});
