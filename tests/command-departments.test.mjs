/**
 * Comprehensive verification suite for all 6 Command & Operational Departments:
 *   1. Factory Multi-World Profiles & Batch Planning
 *   2. Academy Full Professional Taxonomy & Dark-Robot Defensive Catalog
 *   3. Task Assignment & Orchestration Center (lifecycle, Cost-Guard, SHA-256 hash-chain audit)
 *   4. Sales & Commercial Growth Department (decimal.js pricing/quotes, funnel analytics, zero-PII)
 *   5. Executive High Command (Multi-World Registry, Kill-Switch, World Hold/Quarantine, Directives)
 *   6. Sovereign HTTP Bridge End-to-End (`/api/v1/*` & `/api/bridge/owner/*`)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { getAcademyTaxonomySummary, searchAcademyTaxonomy } from '../src/academy/taxonomy-catalog.mjs';
import { listWorldRobotProfiles } from '../src/factory/world-robot-profiles.mjs';
import {
  createTaskAssignment,
  transitionTaskAssignment,
  verifyTaskAssignmentAuditChain,
} from '../src/orchestration/task-assignment-service.mjs';
import {
  createSalesPackage,
  calculatePackageQuote,
  recordFunnelEvent,
  getSalesDepartmentSummary,
} from '../src/sales/sales-department-service.mjs';
import {
  setGlobalOrPoolKillSwitch,
  setWorldEngineHoldOrQuarantine,
  issueExecutiveDirective,
  buildExecutiveCommandReport,
} from '../src/executive/executive-command-service.mjs';
import { executeEngineJob } from '../src/engines/engine-gateway.mjs';

const OWNER = { id: 'owner-uid', role: 'SUPER_ADMIN' };
const PORTAL_SECRET = 'p'.repeat(64);
const OWNER_SECRET = 'o'.repeat(64);
const REVIEWER_SECRET = 'r'.repeat(64);
const BIZ_TOKEN = 'b'.repeat(64);

test('Departments integration: Factory profiles, Academy taxonomy, Orchestration hash-chain, Sales pricing & Executive Kill-Switch', async () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    // 1. Academy Taxonomy & Factory World Robot Profiles (read-only/validated against CATALOG.robots)
    const taxSummary = getAcademyTaxonomySummary();
    assert.ok(taxSummary.totalDomains >= 63);
    assert.equal(taxSummary.executable, false);
    const darkHits = searchAcademyTaxonomy({ query: 'DARK' });
    assert.equal(darkHits.length, 1);
    assert.equal(darkHits[0].defensiveOnly, true);

    const bizProfiles = listWorldRobotProfiles({ world: 'business' });
    assert.ok(bizProfiles.length >= 2);
    assert.equal(listWorldRobotProfiles().every((p) => p.executableByDefault === false), true);

    // 2. Sales Department (decimal.js pricing & funnel without PII + Awaiting Data initially)
    const emptySales = getSalesDepartmentSummary(db);
    assert.equal(emptySales.status, 'Awaiting Data');

    createSalesPackage(db, {
      code: 'BIZ_PRO_ANNUAL',
      world: 'business',
      titleAr: 'باقة أعمال برو السنوية',
      titleEn: 'Business Pro Annual',
      billingCycle: 'ANNUAL',
      listPrice: '10000.00',
      directCost: '1500.00',
      platformFeePct: '5.00',
      maxDiscountPct: '20.00',
    }, OWNER);

    const quote = calculatePackageQuote(db, { packageCode: 'BIZ_PRO_ANNUAL', quantity: 2, discountPct: 10 });
    // 10000 * 0.9 = 9000/unit * 2 = 18000; fees = 900; cost = 3000 => net margin = 14100
    assert.equal(quote.effectiveUnitPrice, '9000.00');
    assert.equal(quote.totalQuoteAmount, '18000.00');
    assert.equal(quote.totalNetMargin, '14100.00');
    assert.throws(() => calculatePackageQuote(db, { packageCode: 'BIZ_PRO_ANNUAL', quantity: 1, discountPct: 25 }), /exceeds package ceiling/);

    recordFunnelEvent(db, { world: 'business', anonymousLeadRef: 'LEAD-HASH-001', stage: 'IMPRESSION', spendAttributed: '100.00' }, OWNER);
    recordFunnelEvent(db, { world: 'business', anonymousLeadRef: 'LEAD-HASH-001', stage: 'QUALIFIED_LEAD', spendAttributed: '50.00' }, OWNER);
    recordFunnelEvent(db, { world: 'business', anonymousLeadRef: 'LEAD-HASH-001', stage: 'PROPOSAL' }, OWNER);
    recordFunnelEvent(db, { world: 'business', anonymousLeadRef: 'LEAD-HASH-001', stage: 'CLOSED_WON', dealValue: '9000.00' }, OWNER);

    const activeSales = getSalesDepartmentSummary(db);
    assert.equal(activeSales.status, 'OPERATIONAL');
    assert.equal(activeSales.funnel.conversionRatesPct.leadToWinPct, '100.00');
    assert.equal(activeSales.funnel.financials.realizedCacPerWin, '150.00');

    // 3. Orchestration Task Assignment + Strict State Machine + Tamper-Evident SHA-256 Chain
    const taskRes = createTaskAssignment(db, {
      world: 'business',
      department: 'business-analysis',
      targetKind: 'ENGINE_POOL',
      targetRef: 'business-analysis',
      engineKey: 'profit-leaks',
      operation: 'analyze',
      title: 'Run profit leaks batch for anonymous tenant',
      priority: 'HIGH',
      estimatedCostUsdMicros: 5000,
      payload: { tenantRef: 'TENANT-ANON-777', entries: [{ branchRef: 'B1', grossRevenue: '10000' }] },
    }, OWNER);
    const tid = taskRes.assignment.id;
    assert.equal(taskRes.assignment.status, 'QUEUED');

    // Illegal skip (QUEUED -> COMPLETED) must fail 409
    assert.throws(() => transitionTaskAssignment(db, tid, 'COMPLETED', {}, OWNER), /Invalid task lifecycle transition/);

    transitionTaskAssignment(db, tid, 'ASSIGNED', {}, OWNER);
    transitionTaskAssignment(db, tid, 'RUNNING', {}, OWNER);
    transitionTaskAssignment(db, tid, 'AUDITED', { result: { leak: '0.00' } }, OWNER);
    const done = transitionTaskAssignment(db, tid, 'COMPLETED', { actualCostUsdMicros: 1200 }, OWNER);
    assert.equal(done.status, 'COMPLETED');
    assert.equal(verifyTaskAssignmentAuditChain(db).valid, true);

    // 4. Executive Kill-Switch & Directives halt engine execution immediately
    setGlobalOrPoolKillSwitch(db, { scope: 'POOL:business-analysis', engaged: true, reason: 'Planned maintenance audit' }, OWNER);
    await assert.rejects(
      () => executeEngineJob(db, { world: 'business', engine: 'profit-leaks', operation: 'analyze', payload: { entries: [{ grossRevenue: 100 }] } }),
      /Executive Kill-Switch/,
    );
    setGlobalOrPoolKillSwitch(db, { scope: 'POOL:business-analysis', engaged: false, reason: 'Clear' }, OWNER);

    const dir = issueExecutiveDirective(db, {
      directiveType: 'POLICY_DECREE',
      targetScope: 'GLOBAL',
      title: 'Verify Executive Zero-PII Mandate',
      autoApprove: true,
    }, OWNER);
    assert.equal(dir.status, 'EXECUTED');

    const report = buildExecutiveCommandReport(db);
    assert.equal(report.multiWorldRegistry.totalCentralEngines, 29);
    assert.equal(report.multiWorldRegistry.totalIsolatedPools, 5);
  } finally {
    db.close();
  }
});

test('HTTP Sovereign Endpoints (/api/v1/* & Business World Bridge) enforce auth, PII guard, and world isolation', async () => {
  const db = openStore();
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-cmd-http-'));
  const { server } = createServer({
    db,
    ownerSecret: OWNER_SECRET,
    reviewerSecret: REVIEWER_SECRET,
    portalSecret: PORTAL_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: true,
    engineStorageRoot: storageRoot,
    worldTokensJSON: JSON.stringify({ business: BIZ_TOKEN }),
    worldPermissions: {
      business: { operations: ['engines:catalog', 'engines:execute', 'engines:read'] },
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Anonymous call to /api/v1/executive/overview fails closed (401)
    assert.equal((await fetch(`${base}/api/v1/executive/overview`)).status, 401);

    // 2. Business world invokes /api/v1/engines/execute on business-analysis engine
    const bizRes = await fetch(`${base}/api/v1/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${BIZ_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'financial-feasibility',
        operation: 'breakEven',
        payload: { fixedCosts: '20000', unitPrice: '50', variableCostPerUnit: '30', expectedUnits: '1500' },
      }),
    });
    assert.equal(bizRes.status, 201);
    const bizData = await bizRes.json();
    assert.equal(bizData.output.breakEven.breakEvenUnits, 1000);

    // 3. PII inside Business world engine payload is blocked with 422!
    const piiBlocked = await fetch(`${base}/api/v1/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${BIZ_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'profit-leaks',
        operation: 'analyze',
        payload: { entries: [{ branchRef: 'BR-1', customerFullName: 'Ahmed Ali', grossRevenue: '1000' }] },
      }),
    });
    assert.equal(piiBlocked.status, 422);

    // 4. Executive Quarantine on 'business' immediately blocks Business world on /api/v1/engines/*!
    const qRes = await fetch(`${base}/api/v1/executive/world-quarantine`, {
      method: 'POST',
      headers: { authorization: `Bearer ${PORTAL_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({ actor: OWNER, world: 'business', action: 'QUARANTINE', reason: 'HTTP test quarantine' }),
    });
    assert.equal(qRes.status, 200);

    const blockedAfterQ = await fetch(`${base}/api/v1/engines/catalog`, {
      headers: { authorization: `Bearer ${BIZ_TOKEN}` },
    });
    assert.equal(blockedAfterQ.status, 401);

    // 5. Portal Owner overview & Academy taxonomy return live reports
    const execOv = await fetch(`${base}/api/v1/executive/overview`, {
      headers: { authorization: `Bearer ${PORTAL_SECRET}` },
    });
    assert.equal(execOv.status, 200);
    const execJson = await execOv.json();
    assert.equal(execJson.sovereigntyPolicy.customerPiiStored, false);
    assert.equal(execJson.multiWorldRegistry.totalCentralEngines, 29);

    const taxRes = await fetch(`${base}/api/v1/academy/taxonomy?q=SAFE`, {
      headers: { authorization: `Bearer ${PORTAL_SECRET}` },
    });
    assert.equal(taxRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});
