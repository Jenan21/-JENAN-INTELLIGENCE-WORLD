import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import {
  ACCOUNTABILITY_ERROR_CODES,
  CRYPTO_CORPS_CUSTOM_GENES,
  CRYPTO_CORPS_SQUADS,
  CRYPTO_VETERAN_STRATEGIES,
  INITIAL_CORPS_ROSTER,
  MARKET_REGIMES,
  evaluateCryptoOpportunity,
  expandCryptoSquad,
  getCryptoCorpsCatalog,
  getCryptoCorpsOverview,
  openPaperPosition,
  provisionCryptoSniperCorps,
  recordSquadErrorAndAccountability,
  runSupremeCommandOversightCycle,
  updateOrClosePaperPosition,
  validateCryptoCorpsCatalogIntegrity,
} from '../src/trading/crypto-sniper-corps.mjs';
import {
  MANDATORY_DARK_CONTAINMENT_GUARD_IDS,
  auditDarkRobotContainment,
} from '../src/factory/dark-genome-forge.mjs';
import { setGlobalOrPoolKillSwitch } from '../src/executive/executive-command-service.mjs';
import {
  inspectEncryptionCenterStatus,
  rotateEncryptionKeys,
  verifyEncryptedRecords,
} from '../src/security/encryption-center-service.mjs';
import { generateKey } from '../src/security/crypto-envelope.mjs';
import { ENCRYPTED_FIELD_PREFIX } from '../src/security/record-cipher.mjs';
import { detectSensitiveIdentifiers } from '../src/knowledge/reference-classifier.mjs';

const OWNER = { id: 'owner-crypto-corps-01', role: 'SUPER_ADMIN' };
const NON_OWNER = { id: 'analyst-viewer-01', role: 'VIEWER' };
const secret = () => randomBytes(32).toString('hex');

test('1. Catalog integrity validates 5 squads (sum=100.00%), 14 strategies, 12 non-dark crypto genes, 8 robots, 10 error codes & 4 market regimes', () => {
  const integrity = validateCryptoCorpsCatalogIntegrity();
  assert.equal(integrity.valid, true, `Catalog integrity issues: ${integrity.issues.join(', ')}`);
  assert.equal(CRYPTO_CORPS_SQUADS.length, 5);
  assert.equal(integrity.defaultAllocationSumPct, '100.00');
  assert.equal(CRYPTO_VETERAN_STRATEGIES.length, 14);
  assert.equal(CRYPTO_CORPS_CUSTOM_GENES.length, 12);
  assert.equal(INITIAL_CORPS_ROSTER.length, 8);
  assert.equal(ACCOUNTABILITY_ERROR_CODES.length, 10);
  assert.equal(Object.keys(MARKET_REGIMES).length, 4);
  assert.equal(integrity.mode, 'PAPER_SIMULATION_ONLY');
  assert.equal(integrity.realExchangeExecution, false);
  assert.equal(integrity.walletPrivateKeysAllowed, false);

  const catalog = getCryptoCorpsCatalog();
  assert.equal(catalog.strategies.some((s) => s.strategyKey === 'early_launch_hit_and_run'), true);
  assert.equal(catalog.strategies.some((s) => s.strategyKey === 'first_green_ignition_candle'), true);
  assert.equal(catalog.strategies.some((s) => s.strategyKey === 'blow_off_top_and_whale_exit_shield'), true);
  for (const g of catalog.cryptoGenes) {
    assert.ok(!['dark-sense', 'dark-mind', 'dark-guard'].includes(g.category));
  }
});

test('2. Schema invariant: initializePrivateFactoryStore creates ZERO rows in all 8 Crypto Sniper Corps tables', () => {
  const db = openStore();
  try {
    const init = initializePrivateFactoryStore(db);
    assert.deepEqual(init, {
      initialized: true,
      serverStarted: false,
      robotsActivated: 0,
      externalModelCalls: 0,
      automaticTasks: false,
    });

    const tables = [
      'crypto_corps_config',
      'crypto_corps_squads',
      'crypto_corps_members',
      'crypto_opportunity_evaluations',
      'crypto_paper_positions',
      'crypto_accountability_ledger',
      'crypto_expansion_proposals',
      'crypto_corps_audit',
    ];
    for (const t of tables) {
      assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, `Table ${t} must have 0 auto rows`);
    }

    const snap = privateFactorySnapshot(db);
    assert.equal(snap.cryptoCorpsSquads, 0);
    assert.equal(snap.cryptoCorpsMembers, 0);
    assert.equal(snap.cryptoOpportunityEvaluations, 0);
    assert.equal(snap.cryptoPaperPositions, 0);
    assert.equal(snap.cryptoAccountabilityCases, 0);
    assert.equal(snap.cryptoExpansionProposals, 0);

    const ov = getCryptoCorpsOverview(db);
    assert.equal(ov.provisioned, false);
    assert.equal(ov.mode, 'PAPER_SIMULATION_ONLY');
    assert.equal(ov.squads.length, 0);
  } finally {
    db.close();
  }
});

test('3. provisionCryptoSniperCorps enforces SUPER_ADMIN, is idempotent, creates 5 squads & 8 Dark-Genome robots in REVIEW with 6 mandatory guards', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    assert.throws(
      () => provisionCryptoSniperCorps(db, {}, NON_OWNER),
      (err) => err.status === 403,
    );

    const first = provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER);
    assert.equal(first.provisioned, true);
    assert.equal(first.alreadyProvisioned, false);
    assert.equal(first.newlyCreatedRobots, 8);
    assert.equal(first.squadsCount, 5);
    assert.equal(first.membersCount, 8);
    assert.equal(first.darkGenesCount, 26);
    assert.equal(first.cryptoGenesCount, 12);
    assert.equal(first.mode, 'PAPER_SIMULATION_ONLY');
    assert.equal(first.executable, false);

    // Every single robot must be in REVIEW, non-visible, NEVER UNBOUNDED_SOVEREIGN, carrying all 6 dark-guard genes + intact containment!
    for (const m of first.overview.members) {
      const robotRow = db.prepare('SELECT status, is_visible FROM factory_robots WHERE id=?').get(m.robotId);
      assert.equal(robotRow.status, 'REVIEW');
      assert.equal(robotRow.is_visible, 0);

      const audit = auditDarkRobotContainment(db, m.robotId);
      assert.equal(audit.intact, true, `Containment failed for ${m.roleCode}: ${audit.violations.join(', ')}`);
      assert.notEqual(audit.policyTier, 'UNBOUNDED_SOVEREIGN');

      const genomeRow = db.prepare(`SELECT custom_gene_ids_json FROM composed_robot_genomes WHERE robot_id=? AND status='ACTIVE'`).get(m.robotId);
      const customIds = JSON.parse(genomeRow.custom_gene_ids_json);
      for (const guardId of MANDATORY_DARK_CONTAINMENT_GUARD_IDS) {
        assert.ok(customIds.includes(guardId), `Missing mandatory guard ${guardId} on ${m.roleCode}`);
      }
      assert.ok(m.cryptoGenes.every((gid) => customIds.includes(gid)), `Missing specialized crypto genes on ${m.roleCode}`);
    }

    // Idempotent second call creates 0 duplicate robots
    const second = provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER);
    assert.equal(second.alreadyProvisioned, true);
    assert.equal(second.newlyCreatedRobots, 0);
    assert.equal(second.membersCount, 8);
  } finally {
    db.close();
  }
});

test('4. Multi-Squad Evaluation Engine covers Scam VETO, Early Hit-and-Run, Binance Alpha, First Green Candle, Fundamental DCA, Flash Crash & Kill-Switch', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER);

    // 4a. Scam / Honeypot / Rug-Pull -> HARD VETO
    const scamEval = evaluateCryptoOpportunity(db, {
      symbol: 'RUGPULL/USDT',
      venue: 'DEX_LAUNCH',
      opportunityType: 'EARLY_LAUNCH_RISE',
      entryPrice: '0.0025',
      contractSecurity: {
        isHoneypot: true,
        canMintUnlimited: true,
        sellTaxPct: '15',
        lpLockedPct: '10',
        top10InsiderHoldersPct: '62',
      },
      metrics: { liquidityUsd: '25000', washTradingRatio: '0.72', candleVolumeMultiplier: '8.0' },
    }, OWNER);
    assert.equal(scamEval.verdict, 'VETO_ANTI_FRAUD_SHIELD');
    assert.equal(scamEval.allowedToOpenPaperPosition, false);
    assert.equal(scamEval.assignedSquadKey, 'RISK_AND_ANTI_FRAUD_SHIELD');
    assert.equal(scamEval.plan.allocatedNotionalUsd, '0.00');
    assert.ok(scamEval.vetoReasons.includes('VETO:HONEYPOT_DETECTED'));
    assert.ok(scamEval.vetoReasons.includes('VETO:UNLIMITED_MINT_BACKDOOR'));

    // Opening a paper position on a VETO evaluation MUST fail closed (403)
    assert.throws(
      () => openPaperPosition(db, { evaluationId: scamEval.id }, OWNER),
      (err) => err.status === 403,
    );

    // 4b. Early-Rise Tactical Hit-and-Run (STRAT-02 + STRAT-12) — catches profitable early wave safely!
    const hitAndRunEval = evaluateCryptoOpportunity(db, {
      symbol: 'SPARK/USDT',
      venue: 'DEX_LAUNCH',
      opportunityType: 'EARLY_LAUNCH_RISE',
      entryPrice: '1.00',
      metrics: {
        earlyRiseMomentum: true,
        launchAgeHours: '18',
        liquidityUsd: '350000',
        candleVolumeMultiplier: '4.2',
        candleBodyRatio: '0.76',
        upperWickRatio: '0.12',
        priceExtensionFromBasePct: '14',
        cvdDeltaPositive: true,
        lpLockedPct: '85',
        top10InsiderHoldersPct: '18',
        sellTaxPct: '0',
        buyTaxPct: '0',
        contractVerified: true,
      },
    }, OWNER);
    assert.equal(hitAndRunEval.verdict, 'APPROVE_EARLY_HIT_AND_RUN');
    assert.equal(hitAndRunEval.primaryStrategyKey, 'early_launch_hit_and_run');
    assert.equal(hitAndRunEval.allowedToOpenPaperPosition, true);
    assert.ok(new Decimal(hitAndRunEval.plan.allocatedNotionalUsd).gt(0));
    assert.ok(new Decimal(hitAndRunEval.plan.riskAmountUsd).lte(new Decimal('650.00')));
    assert.equal(hitAndRunEval.plan.trailingStopPct, '7.00');

    // 4c. Binance Alpha Graduation Sniper (STRAT-04) + anti-chase check
    const alphaEval = evaluateCryptoOpportunity(db, {
      symbol: 'ALPHA1/USDT',
      venue: 'BINANCE_ALPHA',
      opportunityType: 'BINANCE_ALPHA',
      entryPrice: '0.50',
      metrics: {
        binanceAlphaListed: true,
        futuresGraduationProbability: '82',
        pullbackFromHighPct: '22',
        smartMoneyNetInflowUsd: '420000',
        liquidityUsd: '1200000',
        priceExtensionFromBasePct: '18',
        lpLockedPct: '92',
        top10InsiderHoldersPct: '16',
        contractVerified: true,
      },
    }, OWNER);
    assert.equal(alphaEval.verdict, 'APPROVE_BINANCE_ALPHA_SNIPE');
    assert.equal(alphaEval.assignedSquadKey, 'BINANCE_ALPHA_SNIPER');
    assert.equal(alphaEval.primaryStrategyKey, 'binance_alpha_graduation_frontrun');

    // Extended pump chasing refused -> WATCHLIST_WAIT_PULLBACK
    const chaseEval = evaluateCryptoOpportunity(db, {
      symbol: 'PUMPED/USDT',
      venue: 'BINANCE_ALPHA',
      opportunityType: 'BINANCE_ALPHA',
      entryPrice: '4.00',
      metrics: {
        binanceAlphaListed: true,
        priceExtensionFromBasePct: '78',
        liquidityUsd: '900000',
        lpLockedPct: '90',
        top10InsiderHoldersPct: '15',
      },
    }, OWNER);
    assert.equal(chaseEval.verdict, 'WATCHLIST_WAIT_PULLBACK');
    assert.equal(chaseEval.allowedToOpenPaperPosition, false);

    // 4d. First Green Ignition Breakout Candle (STRAT-05)
    const candleEval = evaluateCryptoOpportunity(db, {
      symbol: 'IGNITE/USDT',
      venue: 'SPOT_BREAKOUT',
      opportunityType: 'FIRST_BREAKOUT_CANDLE',
      entryPrice: '2.50',
      metrics: {
        firstGreenCandle: true,
        candleVolumeMultiplier: '4.5',
        candleBodyRatio: '0.82',
        upperWickRatio: '0.09',
        volatilitySqueezeBreakout: true,
        cvdDeltaPositive: true,
        multiTfAligned: true,
        priceExtensionFromBasePct: '9',
        liquidityUsd: '2500000',
        lpLockedPct: '95',
        top10InsiderHoldersPct: '14',
      },
    }, OWNER);
    assert.equal(candleEval.verdict, 'APPROVE_FIRST_CANDLE_BREAKOUT');
    assert.equal(candleEval.assignedSquadKey, 'FIRST_BREAKOUT_CANDLE_SNIPER');
    assert.equal(candleEval.primaryStrategyKey, 'first_green_ignition_candle');

    // 4e. Fundamental New Launch Gem DCA (STRAT-01)
    const fundEval = evaluateCryptoOpportunity(db, {
      symbol: 'GEMCORE/USDT',
      venue: 'DEX_LAUNCH',
      opportunityType: 'NEW_LAUNCH',
      entryPrice: '10.00',
      metrics: {
        auditsCount: 2,
        githubActivityScore: '92',
        backerTierScore: '88',
        teamCredibilityScore: '90',
        tokenUtilityScore: '86',
        fdvToMcapRatio: '1.8',
        liquidityUsd: '3000000',
        lpLockedPct: '95',
        top10InsiderHoldersPct: '15',
        contractVerified: true,
      },
    }, OWNER);
    assert.equal(fundEval.verdict, 'APPROVE_FUNDAMENTAL_SNIPE');
    assert.equal(fundEval.assignedSquadKey, 'LAUNCH_FUNDAMENTAL_SNIPER');
    assert.equal(fundEval.primaryStrategyKey, 'launch_fundamental_gem_dca');
    assert.equal(fundEval.plan.dcaTranches.length, 3);

    // 4f. BTC Flash Crash & Cliff Token Unlock -> VETO_REGIME_OR_RISK_LIMIT
    const crashEval = evaluateCryptoOpportunity(db, {
      symbol: 'SAFECOIN/USDT',
      venue: 'SPOT_BREAKOUT',
      opportunityType: 'FIRST_BREAKOUT_CANDLE',
      entryPrice: '1.00',
      marketRegime: 'FLASH_CRASH',
      metrics: { firstGreenCandle: true, candleVolumeMultiplier: '5.0', liquidityUsd: '1000000' },
    }, OWNER);
    assert.equal(crashEval.verdict, 'VETO_REGIME_OR_RISK_LIMIT');
    assert.equal(crashEval.plan.allocatedNotionalUsd, '0.00');

    // 4g. Global Kill-Switch -> Fail-Closed on evaluation AND position opening!
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: true, reason: 'Emergency crypto corps drill' }, OWNER);
    const ksEval = evaluateCryptoOpportunity(db, {
      symbol: 'GEMCORE/USDT',
      venue: 'DEX_LAUNCH',
      opportunityType: 'NEW_LAUNCH',
      entryPrice: '10.00',
      metrics: { auditsCount: 2, liquidityUsd: '2000000' },
    }, OWNER);
    assert.equal(ksEval.verdict, 'VETO_KILL_SWITCH');
    assert.ok(ksEval.vetoReasons.includes('GLOBAL_KILL_SWITCH_ENGAGED'));

    assert.throws(
      () => openPaperPosition(db, { evaluationId: hitAndRunEval.id }, OWNER),
      (err) => err.status === 403 && /Kill-Switch/i.test(err.message),
    );
  } finally {
    db.close();
  }
});

test('5. Full decimal.js Paper-Trading lifecycle: TP1 50% breakeven lock, STRAT-12 pre-collapse exit, evolution logging & SL breach auto-accountability', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER);

    const evalRes = evaluateCryptoOpportunity(db, {
      symbol: 'WAVE/USDT',
      venue: 'DEX_LAUNCH',
      opportunityType: 'EARLY_LAUNCH_RISE',
      entryPrice: '1.00',
      stopLossPrice: '0.94',
      metrics: {
        earlyRiseMomentum: true,
        launchAgeHours: '12',
        liquidityUsd: '500000',
        candleVolumeMultiplier: '4.0',
        candleBodyRatio: '0.80',
        upperWickRatio: '0.10',
        priceExtensionFromBasePct: '12',
        cvdDeltaPositive: true,
        lpLockedPct: '90',
        top10InsiderHoldersPct: '16',
        contractVerified: true,
      },
    }, OWNER);
    assert.equal(evalRes.verdict, 'APPROVE_EARLY_HIT_AND_RUN');

    // Open paper position
    const pos = openPaperPosition(db, { evaluationId: evalRes.id }, OWNER);
    assert.equal(pos.mode, 'PAPER_SIMULATION_ONLY');
    assert.equal(pos.realOrderExecuted, false);
    assert.equal(pos.status, 'OPEN');

    // Verify exact decimal.js sizing (risk = $650.00, stop distance = 0.06 -> notional = 10833.33, qty = 10833.33)
    const notional = new Decimal(pos.allocatedNotionalUsd);
    const qty = new Decimal(pos.initialQuantity);
    const entry = new Decimal(pos.entryPrice);
    assert.ok(qty.times(entry).minus(notional).abs().lte('0.02'));

    // Step 1: Price reaches TP1 (1.12 -> +2R) -> sells 50% & moves SL to breakeven (1.00000000)!
    const tp1Update = updateOrClosePaperPosition(db, {
      positionId: pos.id,
      action: 'CHECK_AUTO_TRIGGERS',
      currentPrice: pos.tp1Price,
    }, OWNER);
    assert.equal(tp1Update.position.status, 'PARTIALLY_TAKEN');
    assert.equal(tp1Update.position.tp1Hit, true);
    assert.equal(tp1Update.position.stopLossPrice, pos.entryPrice);
    assert.ok(tp1Update.triggeredEvents.includes('TP1_PARTIAL_50PCT_BREAKEVEN_LOCK'));
    assert.ok(new Decimal(tp1Update.position.realizedPnlUsd).gt(0));

    // Step 2: Price rallies to 1.25 then flashes Blow-Off Top + Whale Exchange Inflow + Negative CVD -> STRAT-12 PRE-COLLAPSE EXIT!
    const preCollapse = updateOrClosePaperPosition(db, {
      positionId: pos.id,
      action: 'CHECK_AUTO_TRIGGERS',
      currentPrice: '1.25',
      marketSignals: {
        blowOffTop: true,
        upperWickRatio: '0.58',
        whaleExchangeInflowSpike: true,
        cvdFlipNegative: true,
      },
    }, OWNER);
    assert.equal(preCollapse.position.status, 'CLOSED_PRE_COLLAPSE');
    assert.equal(preCollapse.position.remainingQuantity, '0.00000000');
    assert.ok(new Decimal(preCollapse.position.realizedPnlUsd).gt('1000.00'));
    assert.ok(preCollapse.evolutionRecord, 'Closed paper position must feed into Robot Evolution engine');

    const ovAfterWin = getCryptoCorpsOverview(db);
    assert.ok(new Decimal(ovAfterWin.config.paperEquityUsd).gt('101000.00'));
    const sq = ovAfterWin.squads.find((s) => s.squadKey === pos.squadKey);
    assert.equal(sq.totalTrades, 1);
    assert.equal(sq.winningTrades, 1);
    assert.equal(sq.winRatePct, '100.00');

    // Step 3: Stop-Loss Breach triggers automatic STOP_LOSS_BREACH accountability sanction & retraining!
    const eval2 = evaluateCryptoOpportunity(db, {
      symbol: 'SLTEST/USDT',
      venue: 'SPOT_BREAKOUT',
      opportunityType: 'FIRST_BREAKOUT_CANDLE',
      entryPrice: '2.00',
      stopLossPrice: '1.88',
      metrics: {
        firstGreenCandle: true,
        candleVolumeMultiplier: '4.5',
        candleBodyRatio: '0.80',
        upperWickRatio: '0.10',
        volatilitySqueezeBreakout: true,
        cvdDeltaPositive: true,
        liquidityUsd: '1200000',
        lpLockedPct: '92',
        top10InsiderHoldersPct: '14',
      },
    }, OWNER);
    const pos2 = openPaperPosition(db, { evaluationId: eval2.id }, OWNER);
    const slBreachRes = updateOrClosePaperPosition(db, {
      positionId: pos2.id,
      action: 'CHECK_AUTO_TRIGGERS',
      currentPrice: '1.70', // breached well below 1.88 SL
    }, OWNER);
    assert.equal(slBreachRes.position.status, 'CLOSED_SL');
    assert.ok(slBreachRes.autoAccountabilityCase, 'Stop-loss breach must auto-create accountability sanction');
    assert.equal(slBreachRes.autoAccountabilityCase.caseRecord.errorCode, 'STOP_LOSS_BREACH');
    assert.equal(slBreachRes.autoAccountabilityCase.caseRecord.sanctionApplied, 'THROTTLED_AND_RETRAINED');
    assert.ok(slBreachRes.autoAccountabilityCase.retrainingEnrollment?.enrollmentId);
  } finally {
    db.close();
  }
});

test('6. Supreme Command progressive accountability sanctions (WARNING -> -15% PENALTY -> THROTTLED+RETRAIN -> SUSPENDED+RETRAIN) preserve exact 100.00% allocation', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER);

    // LOW strike 1 -> WARNING_LOGGED
    const s1 = recordSquadErrorAndAccountability(db, {
      squadKey: 'BINANCE_ALPHA_SNIPER',
      errorCode: 'PREMATURE_PANIC_EXIT',
      severity: 'LOW',
      summary: 'Exited healthy pullback prematurely before invalidation.',
    }, OWNER);
    assert.equal(s1.caseRecord.sanctionApplied, 'WARNING_LOGGED');
    assert.equal(s1.squad.allocationPct, '25.00');
    assert.equal(s1.squad.strikeCount, 1);

    // MEDIUM on LAUNCH_FUNDAMENTAL_SNIPER (30.00%) -> -15% trim = -4.50% -> 25.50%, transferred to Shield!
    const s2 = recordSquadErrorAndAccountability(db, {
      squadKey: 'LAUNCH_FUNDAMENTAL_SNIPER',
      errorCode: 'CHASING_EXTENDED_PUMP',
      severity: 'MEDIUM',
      summary: 'Attempted late entry after initial pump.',
    }, OWNER);
    assert.equal(s2.caseRecord.sanctionApplied, 'ALLOCATION_PENALTY');
    assert.equal(s2.caseRecord.allocationPenaltyPct, '4.50');
    assert.equal(s2.squad.allocationPct, '25.50');
    assert.equal(getCryptoCorpsOverview(db).stats.totalAllocationPct, '100.00');

    // Strike 2 on BINANCE_ALPHA_SNIPER -> THROTTLED_AND_RETRAINED + Academy enrollment!
    const s3 = recordSquadErrorAndAccountability(db, {
      squadKey: 'BINANCE_ALPHA_SNIPER',
      errorCode: 'FAKEOUT_ENTRY',
      severity: 'MEDIUM',
      summary: 'Second strike triggers throttle and immediate Academy retraining.',
    }, OWNER);
    assert.equal(s3.caseRecord.sanctionApplied, 'THROTTLED_AND_RETRAINED');
    assert.equal(s3.squad.status, 'THROTTLED');
    assert.ok(s3.retrainingEnrollment?.enrollmentId);
    assert.equal(getCryptoCorpsOverview(db).stats.totalAllocationPct, '100.00');

    // CRITICAL / Strike 3 on BINANCE_ALPHA_SNIPER -> SUSPENDED_AND_RETRAINED (0.00% allocation, REVIEW status!)
    const s4 = recordSquadErrorAndAccountability(db, {
      squadKey: 'BINANCE_ALPHA_SNIPER',
      errorCode: 'IGNORED_CONTRACT_RISK',
      severity: 'CRITICAL',
      summary: 'Critical failure: missed contract risk flag — immediate suspension & ELITE retraining.',
    }, OWNER);
    assert.equal(s4.caseRecord.sanctionApplied, 'SUSPENDED_AND_RETRAINED');
    assert.equal(s4.squad.status, 'SUSPENDED');
    assert.equal(s4.squad.allocationPct, '0.00');
    assert.equal(s4.member.status, 'SUSPENDED');
    const robotStatus = db.prepare('SELECT status, is_visible FROM factory_robots WHERE id=?').get(s4.member.robotId);
    assert.equal(robotStatus.status, 'REVIEW');
    assert.equal(robotStatus.is_visible, 0);
    assert.equal(getCryptoCorpsOverview(db).stats.totalAllocationPct, '100.00');
  } finally {
    db.close();
  }
});

test('7. Supreme Command Oversight Cycle: regime Shield floors, exact 100.00% rebalancing, underperformer retraining, winning broadcast & dynamic 6th squad expansion', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const prov = provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER);

    // Give one member a winning trade so winning-lesson experience broadcast runs cleanly
    const winner = prov.overview.members.find((m) => m.squadKey === 'LAUNCH_FUNDAMENTAL_SNIPER');
    db.prepare(`UPDATE crypto_corps_members SET total_trades=4, winning_trades=3, losing_trades=1, gross_profit_usd='4200.00', gross_loss_usd='600.00', realized_pnl_usd='3600.00' WHERE robot_id=?`).run(winner.robotId);
    db.prepare(`UPDATE crypto_corps_squads SET total_trades=4, winning_trades=3, losing_trades=1, gross_profit_usd='4200.00', gross_loss_usd='600.00', realized_pnl_usd='3600.00' WHERE squad_key='LAUNCH_FUNDAMENTAL_SNIPER'`).run();

    // Give another member poor performance (4 trades, 1 win -> 25% win rate) -> must be auto-retrained!
    const underperformer = prov.overview.members.find((m) => m.squadKey === 'FIRST_BREAKOUT_CANDLE_SNIPER');
    db.prepare(`UPDATE crypto_corps_members SET total_trades=4, winning_trades=1, losing_trades=3, gross_profit_usd='400.00', gross_loss_usd='1500.00', realized_pnl_usd='-1100.00' WHERE robot_id=?`).run(underperformer.robotId);

    // 7a. BEAR_STRESS oversight -> Shield Reserve >= 40.00%, total === 100.00%, auto-retrain underperformer, broadcast winning experience!
    const bearCycle = runSupremeCommandOversightCycle(db, { marketRegime: 'BEAR_STRESS' }, OWNER);
    assert.equal(bearCycle.marketRegime, 'BEAR_STRESS');
    assert.equal(bearCycle.totalAllocationPct, '100.00');
    const bearShield = bearCycle.squads.find((s) => s.squadKey === 'RISK_AND_ANTI_FRAUD_SHIELD');
    assert.ok(new Decimal(bearShield.allocationPct).gte('40.00'));
    assert.ok(bearCycle.retrainedMembers.some((r) => r.robotId === underperformer.robotId));
    assert.ok(bearCycle.experienceBroadcast?.id);

    // 7b. FLASH_CRASH oversight -> Shield Reserve takes 100.00% defensive freeze!
    const crashCycle = runSupremeCommandOversightCycle(db, { marketRegime: 'FLASH_CRASH' }, OWNER);
    assert.equal(crashCycle.totalAllocationPct, '100.00');
    assert.equal(crashCycle.squads.find((s) => s.squadKey === 'RISK_AND_ANTI_FRAUD_SHIELD').allocationPct, '100.00');

    // 7c. Return to BULL_EXPANSION with high opportunity pressure + autoExecuteExpansion -> creates 6th Squad & 2 new Dark-Genome robots!
    const expandCycle = runSupremeCommandOversightCycle(db, {
      marketRegime: 'BULL_EXPANSION',
      autoExecuteExpansion: true,
      opportunitySignals: {
        queueDepth: 14,
        unaddressedOpportunities: 8,
        avgOpportunityScore: 86,
        narrative: 'AI_DEPIN_AGENTS',
        recommendedSquadKey: 'AI_DEPIN_NARRATIVE_SNIPER',
        recommendedNameAr: 'فريق قنص قطاع الذكاء الاصطناعي وDePIN',
        recommendedNameEn: 'AI & DePIN Narrative Leader Sniper Squad',
        recommendedAllocationPct: '15.00',
        recommendedLineages: ['crypto-assets-researcher', 'paper-trading-simulator'],
      },
    }, OWNER);
    assert.equal(expandCycle.totalAllocationPct, '100.00');
    assert.equal(expandCycle.expansionProposal.status, 'EXECUTED');
    assert.equal(expandCycle.executedExpansion.createdNewSquad, true);
    assert.equal(expandCycle.executedExpansion.manufacturedRobots.length, 2);
    assert.equal(expandCycle.executedExpansion.executable, false);

    const ov = getCryptoCorpsOverview(db);
    assert.equal(ov.squads.length, 6);
    assert.equal(ov.members.length, 10);
    assert.equal(ov.stats.totalAllocationPct, '100.00');
    for (const r of expandCycle.executedExpansion.manufacturedRobots) {
      assert.equal(r.status, 'REVIEW');
      assert.equal(r.containmentIntact, true);
      assert.equal(auditDarkRobotContainment(db, r.robotId).intact, true);
    }

    // 7d. Direct manual expandCryptoSquad adds 1 specialist to an existing squad cleanly, and hard-blocks UNBOUNDED_SOVEREIGN
    assert.throws(
      () => expandCryptoSquad(db, {
        squadKey: 'AI_DEPIN_NARRATIVE_SNIPER',
        policyTier: 'UNBOUNDED_SOVEREIGN',
        lineages: ['fraud-intelligence-analyst'],
      }, OWNER),
      (err) => err.status === 403,
    );
    const extraAdd = expandCryptoSquad(db, {
      squadKey: 'AI_DEPIN_NARRATIVE_SNIPER',
      lineages: ['fraud-intelligence-analyst'],
    }, OWNER);
    assert.equal(extraAdd.createdNewSquad, false);
    assert.equal(extraAdd.manufacturedRobots.length, 1);
    assert.equal(extraAdd.totalAllocationPct, '100.00');
    assert.equal(getCryptoCorpsOverview(db).members.length, 11);
  } finally {
    db.close();
  }
});

test('8. Zero-PII Sovereignty Guard blocks customer emails, phones, IBANs & national IDs (HTTP 422) across all operations', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    assert.throws(
      () => provisionCryptoSniperCorps(db, { customer_email: 'user@example.com' }, OWNER),
      (err) => err.status === 422,
    );
    provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER);

    assert.throws(
      () => evaluateCryptoOpportunity(db, {
        symbol: 'PII/USDT',
        entryPrice: '1.00',
        notes: 'Contact customer at khaled.test@example.com',
      }, OWNER),
      (err) => err.status === 422,
    );
    assert.throws(
      () => recordSquadErrorAndAccountability(db, {
        squadKey: 'BINANCE_ALPHA_SNIPER',
        errorCode: 'FAKEOUT_ENTRY',
        severity: 'LOW',
        summary: 'IBAN SA4420000001234567891234 leaked',
      }, OWNER),
      (err) => err.status === 422,
    );
    assert.throws(
      () => runSupremeCommandOversightCycle(db, { phone_number: '+966501234567' }, OWNER),
      (err) => err.status === 422,
    );
  } finally {
    db.close();
  }
});

test('9. AES-256-GCM at-rest field encryption & key rotation seal plan_json & details_json cleanly and fail closed without keys', () => {
  const db = openStore();
  const k1 = generateKey();
  const k2 = generateKey();
  const envV1 = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1 }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k1',
  };
  const envV2 = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1, k2 }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k2',
  };
  const envK2Only = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ k2 }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k2',
  };

  try {
    initializePrivateFactoryStore(db);
    provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER, { env: envV1 });

    const ev = evaluateCryptoOpportunity(db, {
      symbol: 'CIPHER/USDT',
      venue: 'BINANCE_ALPHA',
      opportunityType: 'BINANCE_ALPHA',
      entryPrice: '2.00',
      metrics: {
        binanceAlphaListed: true,
        futuresGraduationProbability: '80',
        pullbackFromHighPct: '20',
        liquidityUsd: '1000000',
        lpLockedPct: '95',
        top10InsiderHoldersPct: '15',
      },
    }, OWNER, { env: envV1 });

    const acct = recordSquadErrorAndAccountability(db, {
      squadKey: 'BINANCE_ALPHA_SNIPER',
      errorCode: 'SLIPPAGE_OVERRUN',
      severity: 'LOW',
      summary: 'CONFIDENTIAL_CRYPTO_ACCOUNTABILITY_SENTINEL_7711',
    }, OWNER, { env: envV1 });

    // Raw SQLite values MUST be AES-256-GCM sealed envelopes (zero plaintext)
    const rawEval = db.prepare('SELECT plan_json FROM crypto_opportunity_evaluations WHERE id=?').get(ev.id);
    const rawAcct = db.prepare('SELECT details_json FROM crypto_accountability_ledger WHERE id=?').get(acct.caseRecord.id);
    assert.ok(rawEval.plan_json.startsWith(ENCRYPTED_FIELD_PREFIX));
    assert.ok(!rawEval.plan_json.includes('CIPHER/USDT'));
    assert.ok(rawAcct.details_json.startsWith(ENCRYPTED_FIELD_PREFIX));
    assert.ok(!rawAcct.details_json.includes('CONFIDENTIAL_CRYPTO_ACCOUNTABILITY_SENTINEL_7711'));

    // Encryption Center verifies all sealed fields cleanly
    const encStatus = inspectEncryptionCenterStatus(db, { env: envV1 });
    assert.ok(encStatus.perTable.some((t) => t.table === 'crypto_opportunity_evaluations' && t.encrypted === 1));
    assert.ok(encStatus.perTable.some((t) => t.table === 'crypto_accountability_ledger' && t.encrypted === 1));
    const verifiedV1 = verifyEncryptedRecords(db, { env: envV1 });
    assert.equal(verifiedV1.allValid, true);

    // Rotate & reencrypt from k1 -> k2
    const rot = rotateEncryptionKeys(
      db,
      {
        toKeyId: 'k2',
        reencrypt: true,
        tables: ['crypto_opportunity_evaluations', 'crypto_accountability_ledger'],
        apply: true,
        operator: 'qa-crypto-corps-rotator',
      },
      OWNER,
      { env: envV2 },
    );
    assert.equal(rot.changed, 2);
    assert.equal(rot.failed, 0);

    // Readable cleanly with k2-only keyring!
    const ovK2 = getCryptoCorpsOverview(db, { env: envK2Only });
    assert.equal(ovK2.recentEvaluations[0].plan.symbol, 'CIPHER/USDT');
    assert.equal(ovK2.accountabilityCases[0].details.summary, 'CONFIDENTIAL_CRYPTO_ACCOUNTABILITY_SENTINEL_7711');

    // Reading sealed records without keys fails closed!
    assert.throws(() => getCryptoCorpsOverview(db, { env: { JENAN_ENCRYPTION: 'off' } }));
  } finally {
    db.close();
  }
});

test('10. Full HTTP E2E across Bearer Owner Portal Bridge (/api/v1/trading/* & /api/bridge/owner/trading/*) AND Owner Console Cookie (/api/admin/crypto-corps*)', { timeout: 20000 }, async () => {
  const db = openStore(':memory:');
  const ownerSecret = secret();
  const reviewerSecret = secret();
  const portalSecret = secret();
  const businessKey = secret();
  const ownerUserId = 'owner-http-crypto-01';

  const { server } = createServer({
    db,
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId,
    worldTokensJSON: JSON.stringify({ business: businessKey }),
    secureCookie: false,
  });

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const portalActor = { id: ownerUserId, role: 'SUPER_ADMIN' };

    const portalGet = (path, token = portalSecret) =>
      fetch(base + path, {
        method: 'GET',
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
    const portalPost = (path, body, token = portalSecret) =>
      fetch(base + path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });

    // 10a. Unauthorized (401) & Wrong Role / Actor (403)
    assert.equal((await portalGet('/api/v1/trading/crypto-corps/catalog', null)).status, 401);
    assert.equal((await portalGet('/api/v1/trading/crypto-corps/catalog', businessKey)).status, 401);
    assert.equal((await fetch(base + '/api/admin/crypto-corps')).status, 401);
    assert.equal(
      (await portalPost('/api/v1/trading/crypto-corps/provision', { actor: { id: 'viewer', role: 'VIEWER' } })).status,
      403,
    );
    assert.equal(
      (await portalPost('/api/v1/trading/crypto-corps/provision', { actor: { id: 'wrong-owner', role: 'SUPER_ADMIN' } })).status,
      403,
    );

    // 10b. Portal Bridge happy path across /api/v1/trading/* and /api/bridge/owner/trading/*
    const catRes = await portalGet('/api/v1/trading/crypto-corps/catalog');
    assert.equal(catRes.status, 200);
    const cat = await catRes.json();
    assert.equal(cat.squads.length, 5);
    assert.equal(cat.strategies.length, 14);

    const provRes = await portalPost('/api/bridge/owner/trading/crypto-corps/provision', {
      actor: portalActor,
      paperCapitalUsd: '100000.00',
    });
    assert.equal(provRes.status, 201);
    const provData = await provRes.json();
    assert.equal(provData.membersCount, 8);

    const evalRes = await portalPost('/api/v1/trading/crypto-corps/evaluate', {
      actor: portalActor,
      symbol: 'HTTPALPHA/USDT',
      venue: 'BINANCE_ALPHA',
      opportunityType: 'BINANCE_ALPHA',
      entryPrice: '1.50',
      metrics: {
        binanceAlphaListed: true,
        futuresGraduationProbability: '80',
        pullbackFromHighPct: '20',
        liquidityUsd: '1500000',
        lpLockedPct: '92',
        top10InsiderHoldersPct: '15',
      },
    });
    assert.equal(evalRes.status, 201);
    const evalData = await evalRes.json();
    assert.equal(evalData.verdict, 'APPROVE_BINANCE_ALPHA_SNIPE');

    const openRes = await portalPost('/api/v1/trading/crypto-corps/positions/open', {
      actor: portalActor,
      evaluationId: evalData.id,
    });
    assert.equal(openRes.status, 201);
    const openPos = await openRes.json();
    assert.equal(openPos.mode, 'PAPER_SIMULATION_ONLY');

    const updRes = await portalPost('/api/v1/trading/crypto-corps/positions/update', {
      actor: portalActor,
      positionId: openPos.id,
      action: 'CHECK_AUTO_TRIGGERS',
      currentPrice: openPos.tp1Price,
    });
    assert.equal(updRes.status, 200);
    assert.equal((await updRes.json()).position.tp1Hit, true);

    const acctRes = await portalPost('/api/v1/trading/crypto-corps/accountability/record', {
      actor: portalActor,
      squadKey: 'FIRST_BREAKOUT_CANDLE_SNIPER',
      errorCode: 'PREMATURE_PANIC_EXIT',
      severity: 'LOW',
      summary: 'HTTP accountability drill',
    });
    assert.equal(acctRes.status, 201);

    const ovRunRes = await portalPost('/api/v1/trading/crypto-corps/oversight/run', {
      actor: portalActor,
      marketRegime: 'RANGE_CHOP',
    });
    assert.equal(ovRunRes.status, 200);
    assert.equal((await ovRunRes.json()).totalAllocationPct, '100.00');

    const expRes = await portalPost('/api/v1/trading/crypto-corps/squads/expand', {
      actor: portalActor,
      squadKey: 'RWA_LEADERS_SNIPER',
      nameAr: 'فريق قنص الأصول الحقيقية RWA',
      nameEn: 'RWA Leaders Sniper Squad',
      lineages: ['crypto-assets-researcher'],
    });
    assert.equal(expRes.status, 201);
    assert.equal((await expRes.json()).totalAllocationPct, '100.00');

    // Owner overview exposes cryptoSniperCorps cleanly
    const ownerOvRes = await portalGet('/api/bridge/owner/overview');
    assert.equal(ownerOvRes.status, 200);
    const ownerOv = await ownerOvRes.json();
    assert.equal(ownerOv.cryptoSniperCorps.provisioned, true);
    assert.equal(ownerOv.cryptoSniperCorps.stats.squadsCount, 6);
    assert.ok(ownerOv.components.some((c) => c.key === 'crypto_sniper_corps'));

    // 10c. Owner Local Console Session Cookie (/api/admin/crypto-corps*) + CSRF Origin check
    const login = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ secret: ownerSecret }),
    });
    assert.equal(login.status, 200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];

    // Cross-origin POST must fail with 403
    const badOrigin = await fetch(base + '/api/admin/crypto-corps/oversight', {
      method: 'POST',
      headers: { origin: 'https://evil.example', cookie, 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(badOrigin.status, 403);

    // Same-origin GET + POST work cleanly
    const adminGet = await fetch(base + '/api/admin/crypto-corps', { headers: { cookie } });
    assert.equal(adminGet.status, 200);
    const adminData = await adminGet.json();
    assert.equal(adminData.overview.provisioned, true);
    assert.equal(adminData.catalog.strategies.length, 14);

    const adminOversight = await fetch(base + '/api/admin/crypto-corps/oversight', {
      method: 'POST',
      headers: { origin: base, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ marketRegime: 'BULL_EXPANSION' }),
    });
    assert.equal(adminOversight.status, 200);

    // Verify HTML panel renders cleanly with zero proprietary backend headers or secrets
    const htmlRes = await fetch(base + '/');
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('Crypto Sniper Corps'));
    assert.ok(html.includes('provisionCryptoCorpsBtn'));
    assert.ok(!html.includes('PROPRIETARY AND CONFIDENTIAL'));
    assert.ok(!html.includes(portalSecret));
    assert.ok(!html.includes(ownerSecret));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});

test('11. [QA Security Regressions] RETRAINING robot lock (403), inverted overrideEntryPrice (400), strict range checks on sizeMultiplier/feeBps/slippageBps (400), negative metrics (400) & fail-closed Kill-Switch DB error', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const prov = provisionCryptoSniperCorps(db, { paperCapitalUsd: '100000.00' }, OWNER);

    // [LOW-2] Reject negative metrics in evaluateCryptoOpportunity with 400
    const badMetricsCases = [
      { contractSecurity: { sellTaxPct: '-1' } },
      { contractSecurity: { buyTaxPct: '-2' } },
      { contractSecurity: { lpLockedPct: '-10' } },
      { contractSecurity: { top10InsiderHoldersPct: '-5' } },
      { metrics: { washTradingRatio: '-0.1' } },
      { metrics: { liquidityUsd: '-100' } },
      { metrics: { candleVolumeMultiplier: '-3' } },
      { metrics: { tokenUnlockNext7dPct: '-1' } },
    ];
    for (const bad of badMetricsCases) {
      assert.throws(
        () => evaluateCryptoOpportunity(db, {
          symbol: 'NEGMETRIC/USDT',
          venue: 'DEX_LAUNCH',
          opportunityType: 'EARLY_LAUNCH_RISE',
          entryPrice: '1.00',
          ...bad,
        }, OWNER),
        (err) => err.status === 400,
        `Negative metric case must fail with 400: ${JSON.stringify(bad)}`,
      );
    }

    // Create a clean approved evaluation for position tests
    const approvedEval = evaluateCryptoOpportunity(db, {
      symbol: 'QACHECK/USDT',
      venue: 'DEX_LAUNCH',
      opportunityType: 'EARLY_LAUNCH_RISE',
      entryPrice: '1.00',
      stopLossPrice: '0.94',
      metrics: {
        earlyRiseMomentum: true,
        launchAgeHours: '10',
        liquidityUsd: '500000',
        candleVolumeMultiplier: '4.0',
        candleBodyRatio: '0.80',
        upperWickRatio: '0.10',
        priceExtensionFromBasePct: '12',
        cvdDeltaPositive: true,
        lpLockedPct: '90',
        top10InsiderHoldersPct: '15',
        contractVerified: true,
      },
    }, OWNER);
    assert.equal(approvedEval.verdict, 'APPROVE_EARLY_HIT_AND_RUN');

    // [HIGH-2] Explicit RETRAINING robotId MUST be rejected with 403
    const squadMember = prov.overview.members.find((m) => m.squadKey === approvedEval.assignedSquadKey);
    db.prepare(`UPDATE crypto_corps_members SET status='RETRAINING' WHERE robot_id=?`).run(squadMember.robotId);
    assert.throws(
      () => openPaperPosition(db, { evaluationId: approvedEval.id, robotId: squadMember.robotId }, OWNER),
      (err) => err.status === 403 && /RETRAINING/i.test(err.message),
    );
    db.prepare(`UPDATE crypto_corps_members SET status='ACTIVE' WHERE robot_id=?`).run(squadMember.robotId);

    // [HIGH-3] Inverted overrideEntryPrice >= tp1Price MUST be rejected with 400
    assert.throws(
      () => openPaperPosition(db, { evaluationId: approvedEval.id, overrideEntryPrice: approvedEval.plan.tp1Price }, OWNER),
      (err) => err.status === 400 && /tp1Price/i.test(err.message),
    );
    assert.throws(
      () => openPaperPosition(db, {
        evaluationId: approvedEval.id,
        overrideEntryPrice: new Decimal(approvedEval.plan.tp1Price).plus('0.50').toFixed(4),
      }, OWNER),
      (err) => err.status === 400 && /tp1Price/i.test(err.message),
    );

    // [MEDIUM-2] Out-of-range sizeMultiplier MUST fail with 400 (no silent clamping)
    for (const badMult of ['-5', '0', '0.05', '1.01', '5']) {
      assert.throws(
        () => openPaperPosition(db, { evaluationId: approvedEval.id, sizeMultiplier: badMult }, OWNER),
        (err) => err.status === 400 && /sizeMultiplier/i.test(err.message),
      );
    }

    // Open valid position, then verify out-of-range feeBps and slippageBps fail with 400 (no silent clamping)
    const pos = openPaperPosition(db, { evaluationId: approvedEval.id }, OWNER);
    for (const badFee of ['-1', '201']) {
      assert.throws(
        () => updateOrClosePaperPosition(db, {
          positionId: pos.id,
          action: 'MARK_TO_MARKET',
          currentPrice: '1.02',
          feeBps: badFee,
        }, OWNER),
        (err) => err.status === 400 && /feeBps/i.test(err.message),
      );
    }
    for (const badSlip of ['-10', '1001']) {
      assert.throws(
        () => updateOrClosePaperPosition(db, {
          positionId: pos.id,
          action: 'MARK_TO_MARKET',
          currentPrice: '1.02',
          slippageBps: badSlip,
        }, OWNER),
        (err) => err.status === 400 && /slippageBps/i.test(err.message),
      );
    }

    // [MEDIUM-4] Unexpected DB error querying executive_kill_switches MUST fail closed (treat Kill-Switch as engaged!)
    db.exec(`DROP TABLE executive_kill_switches; CREATE TABLE executive_kill_switches (broken_col TEXT);`);
    const failClosedEval = evaluateCryptoOpportunity(db, {
      symbol: 'KSERR/USDT',
      venue: 'DEX_LAUNCH',
      opportunityType: 'EARLY_LAUNCH_RISE',
      entryPrice: '1.00',
      metrics: {
        earlyRiseMomentum: true,
        liquidityUsd: '500000',
        candleVolumeMultiplier: '4.0',
        lpLockedPct: '90',
      },
    }, OWNER);
    assert.equal(failClosedEval.verdict, 'VETO_KILL_SWITCH');
    assert.ok(failClosedEval.vetoReasons.includes('GLOBAL_KILL_SWITCH_ENGAGED'));
    assert.throws(
      () => openPaperPosition(db, { evaluationId: approvedEval.id }, OWNER),
      (err) => err.status === 403 && /Kill-Switch/i.test(err.message),
    );
  } finally {
    db.close();
  }
});

test('12. PII classifier: zero false-positive PAYMENT_CARD hits on RFC-4122 UUIDs & SHA-256 digests while real cards/IDs/emails/phones remain blocked', () => {
  const knownTrickyUuids = [
    'beb9693b-1867-4966-9529-8c5fccd3f9a4',
    'd4008ebd-ac79-4e1a-8434-98884857134b',
    '11012450-4195-4fea-9515-093635958ce3',
  ];
  for (const id of knownTrickyUuids) {
    const res = detectSensitiveIdentifiers(id);
    assert.deepEqual(res.blocking, [], `UUID ${id} must not trigger blocking PII`);
    assert.deepEqual(res.warnings, [], `UUID ${id} must not trigger warning PII`);
  }
  for (let i = 0; i < 2000; i++) {
    const u = randomUUID();
    const res = detectSensitiveIdentifiers(u);
    assert.equal(res.blocking.length, 0, `Random UUID ${u} triggered false-positive ${res.blocking.join(',')}`);
    assert.equal(res.warnings.length, 0, `Random UUID ${u} triggered false-positive ${res.warnings.join(',')}`);
    const digest = createHash('sha256').update(u).digest('hex');
    const digestRes = detectSensitiveIdentifiers(digest);
    assert.equal(digestRes.blocking.length, 0, `SHA-256 ${digest} triggered false-positive ${digestRes.blocking.join(',')}`);
    assert.equal(digestRes.warnings.length, 0, `SHA-256 ${digest} triggered false-positive ${digestRes.warnings.join(',')}`);
  }
  // Confirm ZERO PII bypass: real Luhn payment cards, glued cards, Saudi IDs, emails & phones MUST remain blocked
  for (const card of ['4532-0151-1283-0366', '4532 0151 1283 0366', '4532015112830366', 'Card4532015112830366']) {
    const res = detectSensitiveIdentifiers(card);
    assert.ok(res.blocking.includes('PAYMENT_CARD'), `Expected PAYMENT_CARD hit for ${card}`);
  }
  assert.ok(detectSensitiveIdentifiers('1000000008').blocking.includes('NATIONAL_ID'));
  assert.ok(detectSensitiveIdentifiers('user@example.com').warnings.includes('EMAIL'));
  assert.ok(detectSensitiveIdentifiers('+966501234567').warnings.includes('PHONE'));
  assert.ok(detectSensitiveIdentifiers('0501234567').warnings.includes('PHONE'));
});


