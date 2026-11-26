/**
 * JENAN SECRET INTELLIGENCE WORLD — Sales & Commercial Growth Department Service (`src/sales/`).
 *
 * Capabilities:
 *   - Commercial Campaigns management (`sales_campaigns`)
 *   - Package Pricing & Deterministic `decimal.js` Margin/Quote Calculator (`sales_packages`)
 *   - Funnel Conversion Analytics (`sales_funnel_events`: IMPRESSION -> QUALIFIED_LEAD -> PROPOSAL -> CLOSED_WON)
 *   - Commercial Opportunity Scoring & Automated Task Delegation (`sales_opportunities`)
 *
 * Constitutional Data Sovereignty & Zero-Fabrication Guarantees:
 *   - Strictly rejects customer PII (National ID, IBAN, Email, Phone, Customer Full Name).
 *     Accepts ONLY opaque `tenantRef` / `campaignRef` / `opportunityRef` keys.
 *   - Computes ALL prices, margins, CAC & funnel ratios via `PreciseDecimal`.
 *   - NEVER fabricates conversion metrics when funnel count is 0 -> explicit `null` / `'Awaiting Data'`.
 *   - `ensureSalesDepartmentSchema(db)` ONLY creates tables/indexes (zero seed rows).
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import {
  D,
  ONE,
  ZERO,
  divOrNull,
  nonNegativeD,
  positiveD,
  roundNum,
  roundStr,
} from '../engines/business-analysis/decimal-math.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { createTaskAssignment } from '../orchestration/task-assignment-service.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

const FUNNEL_STAGES = Object.freeze(['IMPRESSION', 'QUALIFIED_LEAD', 'PROPOSAL', 'CLOSED_WON', 'CLOSED_LOST']);

function requireSalesActor(actor) {
  if (!actor || !['SUPER_ADMIN', 'SALES_DIRECTOR'].includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Sales Department authorization required (SUPER_ADMIN or SALES_DIRECTOR)', 403);
  }
}

export function ensureSalesDepartmentSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sales_packages (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      world TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      billing_cycle TEXT NOT NULL CHECK(billing_cycle IN ('MONTHLY','ANNUAL','ONE_TIME')),
      list_price_str TEXT NOT NULL,
      direct_cost_str TEXT NOT NULL,
      platform_fee_pct_str TEXT NOT NULL,
      max_discount_pct_str TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sales_campaigns (
      id TEXT PRIMARY KEY,
      campaign_code TEXT NOT NULL UNIQUE,
      world TEXT NOT NULL,
      channel TEXT NOT NULL,
      title TEXT NOT NULL,
      allocated_budget_str TEXT NOT NULL,
      target_conversions INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('DRAFT','ACTIVE','PAUSED','COMPLETED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sales_funnel_events (
      id TEXT PRIMARY KEY,
      campaign_id TEXT REFERENCES sales_campaigns(id),
      world TEXT NOT NULL,
      anonymous_lead_ref TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('IMPRESSION','QUALIFIED_LEAD','PROPOSAL','CLOSED_WON','CLOSED_LOST')),
      deal_value_str TEXT NOT NULL DEFAULT '0.00',
      spend_attributed_str TEXT NOT NULL DEFAULT '0.00',
      recorded_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sales_funnel_campaign_stage ON sales_funnel_events(campaign_id, stage);
    CREATE INDEX IF NOT EXISTS idx_sales_funnel_world ON sales_funnel_events(world, stage);

    CREATE TABLE IF NOT EXISTS sales_opportunities (
      id TEXT PRIMARY KEY,
      opportunity_ref TEXT NOT NULL UNIQUE,
      world TEXT NOT NULL,
      tenant_ref TEXT NOT NULL,
      package_code TEXT,
      estimated_value_str TEXT NOT NULL,
      win_probability_pct_str TEXT NOT NULL,
      weighted_value_str TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('DISCOVERY','QUALIFIED','PROPOSAL_SENT','NEGOTIATION','WON','LOST')),
      assigned_task_id TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sales_opportunities_world_stage ON sales_opportunities(world, stage);
  `);
}

export function createSalesPackage(db, input, actor) {
  ensureSalesDepartmentSchema(db);
  requireSalesActor(actor);
  assertSovereignSanitizedPayload(input, { context: 'sales.createPackage' });

  const code = typeof input?.code === 'string' && /^[A-Z0-9_-]{2,40}$/.test(input.code.trim().toUpperCase())
    ? input.code.trim().toUpperCase()
    : null;
  if (!code) throw new DomainError('Invalid package code', 400);

  const world = typeof input?.world === 'string' && /^[a-z][a-z0-9_-]{1,69}$/.test(input.world.trim())
    ? input.world.trim()
    : 'business';
  const titleAr = String(input?.titleAr || '').trim();
  const titleEn = String(input?.titleEn || '').trim();
  if (!titleAr || !titleEn) throw new DomainError('titleAr and titleEn are required', 400);

  const billingCycle = ['MONTHLY', 'ANNUAL', 'ONE_TIME'].includes(String(input?.billingCycle || 'MONTHLY').toUpperCase())
    ? String(input?.billingCycle || 'MONTHLY').toUpperCase()
    : 'MONTHLY';

  const listPrice = positiveD(input?.listPrice, 'listPrice');
  const directCost = nonNegativeD(input?.directCost ?? 0, 'directCost');
  const platformFeePct = nonNegativeD(input?.platformFeePct ?? 0, 'platformFeePct');
  const maxDiscountPct = nonNegativeD(input?.maxDiscountPct ?? 20, 'maxDiscountPct');
  if (platformFeePct.gte(100)) throw new DomainError('platformFeePct must be < 100', 400);
  if (maxDiscountPct.gt(90)) throw new DomainError('maxDiscountPct must be <= 90', 400);

  const id = randomUUID();
  run(
    db,
    `INSERT INTO sales_packages (id, code, world, title_ar, title_en, billing_cycle, list_price_str, direct_cost_str, platform_fee_pct_str, max_discount_pct_str, active, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?)`,
    id,
    code,
    world,
    titleAr.slice(0, 200),
    titleEn.slice(0, 200),
    billingCycle,
    roundStr(listPrice, 2),
    roundStr(directCost, 2),
    roundStr(platformFeePct, 2),
    roundStr(maxDiscountPct, 2),
    actor.id,
    nowIso(),
  );

  return calculatePackageQuote(db, { packageCode: code, quantity: 1, discountPct: 0 });
}

export function calculatePackageQuote(db, { packageCode, quantity = 1, discountPct = 0 } = {}) {
  ensureSalesDepartmentSchema(db);
  const pkg = get(db, 'SELECT * FROM sales_packages WHERE code=?', String(packageCode || '').trim().toUpperCase());
  if (!pkg) throw new DomainError('Sales package not found', 404);

  const qty = positiveD(quantity, 'quantity');
  const discPct = nonNegativeD(discountPct, 'discountPct');
  const maxDiscPct = D(pkg.max_discount_pct_str, 'maxDiscountPct');
  if (discPct.gt(maxDiscPct)) {
    throw new DomainError(`Requested discount (${roundStr(discPct, 2)}%) exceeds package ceiling (${roundStr(maxDiscPct, 2)}%)`, 400);
  }

  const listUnitPrice = D(pkg.list_price_str);
  const directUnitCost = D(pkg.direct_cost_str);
  const feeFrac = D(pkg.platform_fee_pct_str).div(100);

  const discountedUnitPrice = listUnitPrice.times(ONE.minus(discPct.div(100)));
  const platformFeePerUnit = discountedUnitPrice.times(feeFrac);
  const netContributionPerUnit = discountedUnitPrice.minus(directUnitCost).minus(platformFeePerUnit);
  const grossMarginPct = discountedUnitPrice.gt(0)
    ? netContributionPerUnit.div(discountedUnitPrice).times(100)
    : ZERO;

  const minFloorPrice = directUnitCost.div(ONE.minus(feeFrac));

  return Object.freeze({
    packageCode: pkg.code,
    world: pkg.world,
    titleAr: pkg.title_ar,
    titleEn: pkg.title_en,
    billingCycle: pkg.billing_cycle,
    quantity: roundNum(qty, 0),
    listUnitPrice: roundStr(listUnitPrice, 2),
    appliedDiscountPct: roundStr(discPct, 2),
    effectiveUnitPrice: roundStr(discountedUnitPrice, 2),
    totalQuoteAmount: roundStr(discountedUnitPrice.times(qty), 2),
    totalDirectCost: roundStr(directUnitCost.times(qty), 2),
    totalPlatformFee: roundStr(platformFeePerUnit.times(qty), 2),
    totalNetMargin: roundStr(netContributionPerUnit.times(qty), 2),
    grossMarginPct: roundStr(grossMarginPct, 2),
    breakEvenFloorUnitPrice: roundStr(minFloorPrice, 2),
    profitableQuote: netContributionPerUnit.gt(0),
  });
}

export function createSalesCampaign(db, input, actor) {
  ensureSalesDepartmentSchema(db);
  requireSalesActor(actor);
  assertSovereignSanitizedPayload(input, { context: 'sales.createCampaign' });

  const code = typeof input?.campaignCode === 'string' && /^[A-Z0-9_-]{3,50}$/.test(input.campaignCode.trim().toUpperCase())
    ? input.campaignCode.trim().toUpperCase()
    : null;
  if (!code) throw new DomainError('Invalid campaignCode', 400);

  const world = typeof input?.world === 'string' && /^[a-z][a-z0-9_-]{1,69}$/.test(input.world.trim())
    ? input.world.trim()
    : 'business';
  const channel = String(input?.channel || 'MULTI_CHANNEL').trim().slice(0, 80);
  const title = String(input?.title || '').trim().slice(0, 200);
  if (!title) throw new DomainError('Campaign title is required', 400);
  const budget = nonNegativeD(input?.allocatedBudget ?? 0, 'allocatedBudget');
  const targetConversions = Math.max(0, Number(input?.targetConversions ?? 0));

  const id = randomUUID();
  const createdAt = nowIso();
  run(
    db,
    `INSERT INTO sales_campaigns (id, campaign_code, world, channel, title, allocated_budget_str, target_conversions, status, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    id,
    code,
    world,
    channel,
    title,
    roundStr(budget, 2),
    targetConversions,
    'ACTIVE',
    actor.id,
    createdAt,
  );
  return Object.freeze({ id, campaignCode: code, world, channel, title, allocatedBudget: roundStr(budget, 2), targetConversions, status: 'ACTIVE', createdAt });
}

export function recordFunnelEvent(db, input, actor) {
  ensureSalesDepartmentSchema(db);
  requireSalesActor(actor);
  assertSovereignSanitizedPayload(input, { context: 'sales.recordFunnelEvent' });

  const stage = String(input?.stage || '').toUpperCase();
  if (!FUNNEL_STAGES.includes(stage)) throw new DomainError(`Invalid funnel stage '${stage}'`, 400);

  const leadRef = typeof input?.anonymousLeadRef === 'string' && input.anonymousLeadRef.trim()
    ? input.anonymousLeadRef.trim().slice(0, 120)
    : null;
  if (!leadRef) throw new DomainError('anonymousLeadRef is required (never supply customer PII)', 400);

  const world = typeof input?.world === 'string' && input.world.trim() ? input.world.trim() : 'business';
  const dealValue = nonNegativeD(input?.dealValue ?? 0, 'dealValue');
  const spend = nonNegativeD(input?.spendAttributed ?? 0, 'spendAttributed');

  const id = randomUUID();
  run(
    db,
    `INSERT INTO sales_funnel_events (id, campaign_id, world, anonymous_lead_ref, stage, deal_value_str, spend_attributed_str, recorded_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    id,
    input?.campaignId || null,
    world,
    leadRef,
    stage,
    roundStr(dealValue, 2),
    roundStr(spend, 2),
    nowIso(),
  );
  return Object.freeze({ id, world, anonymousLeadRef: leadRef, stage, dealValue: roundStr(dealValue, 2) });
}

export function getFunnelConversionReport(db, { world = null, campaignId = null } = {}) {
  ensureSalesDepartmentSchema(db);
  const clauses = [];
  const params = [];
  if (world) { clauses.push('world=?'); params.push(world); }
  if (campaignId) { clauses.push('campaign_id=?'); params.push(campaignId); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';

  const rows = all(db, `SELECT stage, deal_value_str, spend_attributed_str FROM sales_funnel_events ${where}`, ...params);
  const counts = Object.fromEntries(FUNNEL_STAGES.map((s) => [s, 0]));
  let totalWonRevenue = ZERO;
  let totalSpend = ZERO;

  for (const r of rows) {
    counts[r.stage] = (counts[r.stage] || 0) + 1;
    totalSpend = totalSpend.plus(D(r.spend_attributed_str));
    if (r.stage === 'CLOSED_WON') totalWonRevenue = totalWonRevenue.plus(D(r.deal_value_str));
  }

  const imp = counts.IMPRESSION;
  const leads = counts.QUALIFIED_LEAD;
  const props = counts.PROPOSAL;
  const wins = counts.CLOSED_WON;

  const pct = (n, d) => {
    const ratio = divOrNull(D(n), D(d));
    return ratio ? roundStr(ratio.times(100), 2) : null;
  };
  const cac = wins > 0 ? roundStr(totalSpend.div(wins), 2) : null;

  return Object.freeze({
    status: rows.length === 0 ? 'Awaiting Data' : 'COMPUTED',
    totalEvents: rows.length,
    stageCounts: counts,
    conversionRatesPct: Object.freeze({
      impressionToLeadPct: pct(leads, imp),
      leadToProposalPct: pct(props, leads),
      proposalToWinPct: pct(wins, props),
      leadToWinPct: pct(wins, leads),
    }),
    financials: Object.freeze({
      totalWonRevenue: roundStr(totalWonRevenue, 2),
      totalAttributedSpend: roundStr(totalSpend, 2),
      realizedCacPerWin: cac,
    }),
  });
}

export function createSalesOpportunityAndRoute(db, input, actor) {
  ensureSalesDepartmentSchema(db);
  requireSalesActor(actor);
  assertSovereignSanitizedPayload(input, { context: 'sales.opportunity' });

  const opportunityRef = typeof input?.opportunityRef === 'string' && input.opportunityRef.trim()
    ? input.opportunityRef.trim().slice(0, 120)
    : null;
  const tenantRef = typeof input?.tenantRef === 'string' && input.tenantRef.trim()
    ? input.tenantRef.trim().slice(0, 120)
    : null;
  if (!opportunityRef || !tenantRef) {
    throw new DomainError('Anonymized opportunityRef and tenantRef are required (zero customer PII)', 400);
  }

  const world = typeof input?.world === 'string' && input.world.trim() ? input.world.trim() : 'business';
  const estVal = nonNegativeD(input?.estimatedValue ?? 0, 'estimatedValue');
  const winProbPct = nonNegativeD(input?.winProbabilityPct ?? 0, 'winProbabilityPct');
  if (winProbPct.gt(100)) throw new DomainError('winProbabilityPct must be <= 100', 400);
  const weightedVal = estVal.times(winProbPct.div(100));

  const stage = ['DISCOVERY', 'QUALIFIED', 'PROPOSAL_SENT', 'NEGOTIATION', 'WON', 'LOST'].includes(String(input?.stage || 'QUALIFIED').toUpperCase())
    ? String(input?.stage || 'QUALIFIED').toUpperCase()
    : 'QUALIFIED';

  let assignedTaskId = null;
  if (input?.assignFollowupTask === true) {
    const taskRes = createTaskAssignment(
      db,
      {
        world,
        department: 'sales',
        targetKind: input.taskTargetKind || 'ENGINE_POOL',
        targetRef: input.taskTargetRef || 'business-analysis',
        blueprintId: input.taskBlueprintId,
        poolName: input.taskPoolName || 'business-analysis',
        engineKey: input.taskEngineKey || 'opportunity-gap',
        operation: input.taskOperation || 'analyze',
        title: `Commercial Opportunity Follow-Up: ${opportunityRef}`,
        priority: input.priority || 'NORMAL',
        payload: { opportunityRef, tenantRef, estimatedValue: roundStr(estVal, 2), stage },
      },
      actor,
    );
    assignedTaskId = taskRes.assignment.id;
  }

  const id = randomUUID();
  const ts = nowIso();
  run(
    db,
    `INSERT INTO sales_opportunities
     (id, opportunity_ref, world, tenant_ref, package_code, estimated_value_str, win_probability_pct_str, weighted_value_str, stage, assigned_task_id, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    opportunityRef,
    world,
    tenantRef,
    input?.packageCode ? String(input.packageCode).trim().toUpperCase() : null,
    roundStr(estVal, 2),
    roundStr(winProbPct, 2),
    roundStr(weightedVal, 2),
    stage,
    assignedTaskId,
    actor.id,
    ts,
    ts,
  );

  return Object.freeze({
    id,
    opportunityRef,
    world,
    tenantRef,
    estimatedValue: roundStr(estVal, 2),
    winProbabilityPct: roundStr(winProbPct, 2),
    weightedPipelineValue: roundStr(weightedVal, 2),
    stage,
    assignedTaskId,
  });
}

export function getSalesDepartmentSummary(db) {
  ensureSalesDepartmentSchema(db);
  const packagesCount = get(db, 'SELECT COUNT(*) AS n FROM sales_packages WHERE active=1').n;
  const campaignsCount = get(db, 'SELECT COUNT(*) AS n FROM sales_campaigns').n;
  const opportunities = all(db, 'SELECT estimated_value_str, weighted_value_str, stage FROM sales_opportunities');

  let totalPipeline = ZERO;
  let totalWeighted = ZERO;
  for (const opp of opportunities) {
    if (opp.stage !== 'LOST') {
      totalPipeline = totalPipeline.plus(D(opp.estimated_value_str));
      totalWeighted = totalWeighted.plus(D(opp.weighted_value_str));
    }
  }

  return Object.freeze({
    department: 'sales',
    status: packagesCount === 0 && campaignsCount === 0 && opportunities.length === 0 ? 'Awaiting Data' : 'OPERATIONAL',
    activePackagesCount: packagesCount,
    campaignsCount,
    openOpportunitiesCount: opportunities.filter((o) => !['WON', 'LOST'].includes(o.stage)).length,
    totalPipelineValue: roundStr(totalPipeline, 2),
    weightedPipelineValue: roundStr(totalWeighted, 2),
    funnel: getFunnelConversionReport(db),
  });
}
