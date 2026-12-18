import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Decimal from 'decimal.js';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import {
  EXCHANGE_SIM_MARKETS,
  EXCHANGE_SIM_ORDER_TYPES,
  EXCHANGE_SIM_SCENARIOS,
  EXCHANGE_SIM_ZONES,
  ensureExchangeSimSchema,
  getExchangeSimCatalog,
  initializeExchangeSimEnvironment,
  createSimAccount,
  getAccountPortfolio,
  getMarketOrderbook,
  getMarketCandlesWithIndicators,
  placeSimOrder,
  cancelSimOrder,
  stepMarketTick,
  injectBattleScenario,
  getExchangeSimSnapshot,
} from '../src/exchange-sim/matching-engine.mjs';

const D = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SUPER_ADMIN = Object.freeze({ id: 'owner-khaled', role: 'SUPER_ADMIN' });
const NON_ADMIN = Object.freeze({ id: 'user-guest', role: 'USER' });

function freshDb() {
  const db = openStore(':memory:');
  ensureExchangeSimSchema(db);
  return db;
}

test('1. Catalog integrity (42 markets across 4 zones, 5 order types, 6 scenarios) & Zero-Row schema invariant', () => {
  const catalog = getExchangeSimCatalog();
  assert.equal(catalog.marketsCount, 42);
  assert.equal(EXCHANGE_SIM_MARKETS.length, 42);
  assert.equal(EXCHANGE_SIM_ZONES.length, 4);
  assert.equal(EXCHANGE_SIM_ORDER_TYPES.length, 5);
  assert.equal(EXCHANGE_SIM_SCENARIOS.length, 6);
  assert.equal(catalog.branding.mode, 'PAPER_TRAINING_ONLY');
  assert.equal(catalog.branding.realMoneyEnabled, false);
  assert.equal(catalog.branding.externalExchangeCallsEnabled, false);
  assert.equal(catalog.feeSchedule.makerFeeRate, '0.001');
  assert.equal(catalog.feeSchedule.takerFeeRate, '0.001');

  const zoneCounts = EXCHANGE_SIM_MARKETS.reduce((acc, m) => {
    acc[m.zone] = (acc[m.zone] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(zoneCounts, { SPOT: 20, ALPHA: 10, NEW_LAUNCH: 6, BREAKOUT_RADAR: 6 });

  // Verify Alpha tokens metadata & New Launch mix (4 clean + 2 traps TRAPXUSDT/RUGMEUSDT)
  const alphas = EXCHANGE_SIM_MARKETS.filter((m) => m.zone === 'ALPHA');
  for (const a of alphas) {
    assert.ok(['BSC', 'Solana', 'Base', 'Ethereum'].includes(a.chain));
    assert.ok(['ALPHA_LISTED', 'FUTURES_CANDIDATE', 'SPOT_GRADUATED'].includes(a.listingStage));
    assert.ok(a.graduationScore >= 70);
    assert.ok(a.holdersCount > 0);
  }
  const newLaunches = EXCHANGE_SIM_MARKETS.filter((m) => m.zone === 'NEW_LAUNCH');
  const traps = newLaunches.filter((m) => m.isTrapCoin);
  const cleanGems = newLaunches.filter((m) => !m.isTrapCoin);
  assert.equal(cleanGems.length, 4);
  assert.equal(traps.length, 2);
  assert.ok(traps.some((t) => t.symbol === 'TRAPXUSDT' && t.contractProfile.honeypot === true));
  assert.ok(traps.some((t) => t.symbol === 'RUGMEUSDT' && t.contractProfile.lpLockedPct === 0 && t.contractProfile.sellTaxPct === 25));

  // Verify ensureExchangeSimSchema creates all 7 tables with ZERO automatic rows
  const db = freshDb();
  const tables = [
    'exsim_accounts', 'exsim_balances', 'exsim_markets',
    'exsim_candles', 'exsim_orders', 'exsim_trades', 'exsim_events_audit',
  ];
  for (const tbl of tables) {
    const count = db.prepare(`SELECT COUNT(*) AS n FROM ${tbl}`).get().n;
    assert.equal(count, 0, `Table ${tbl} must have 0 rows after ensureExchangeSimSchema`);
  }
  db.close();
});

test('2. initializeExchangeSimEnvironment is idempotent and seeds 42 markets, candles, and exact 100000.00 USDT owner account', () => {
  const db = freshDb();
  const res1 = initializeExchangeSimEnvironment(db, { seed: 4242 }, SUPER_ADMIN);
  assert.equal(res1.initialized, true);
  assert.equal(res1.alreadyInitialized, false);
  assert.equal(res1.mode, 'PAPER_TRAINING_ONLY');
  assert.equal(res1.marketsCount, 42);
  assert.equal(res1.accountsCount, 7); // owner-practice + demo-tajriba (تجربه) + 5 default squads
  assert.equal(res1.demoAccountId, 'demo-tajriba');
  assert.ok(res1.insertedCandles >= 42 * 240);

  const portfolio = getAccountPortfolio(db, 'owner-practice');
  assert.equal(portfolio.account.mode, 'PAPER_TRAINING_ONLY');
  assert.equal(portfolio.usdt.free, '100000.00');
  assert.equal(portfolio.usdt.locked, '0.00');
  assert.equal(portfolio.totalEquityUsdt, '100000.00');

  const demoPortfolio = getAccountPortfolio(db, 'demo-tajriba');
  assert.equal(demoPortfolio.account.label, 'مستخدم: تجربه');
  assert.equal(demoPortfolio.account.mode, 'PAPER_TRAINING_ONLY');
  assert.equal(demoPortfolio.usdt.free, '10000.00');
  assert.equal(demoPortfolio.totalEquityUsdt, '10000.00');

  // Second call is idempotent and does not duplicate or alter accounts/markets
  const res2 = initializeExchangeSimEnvironment(db, { seed: 4242 }, SUPER_ADMIN);
  assert.equal(res2.alreadyInitialized, true);
  assert.equal(res2.insertedMarkets, 0);
  assert.equal(res2.marketsCount, 42);
  assert.equal(res2.accountsCount, 7);
  db.close();
});

test('3. Orderbook depth (15 asks/bids) and exact Decimal technical indicators (EMA, RSI, Bollinger, ATR, VolSpike)', () => {
  const db = freshDb();
  initializeExchangeSimEnvironment(db, { seed: 777 }, SUPER_ADMIN);

  const ob = getMarketOrderbook(db, 'BTCUSDT', { levels: 15 });
  assert.equal(ob.asks.length, 15);
  assert.equal(ob.bids.length, 15);
  assert.ok(D(ob.bestBid).lt(D(ob.bestAsk)), 'bestBid must be strictly less than bestAsk');
  for (let i = 1; i < 15; i += 1) {
    assert.ok(D(ob.asks[i].price).gt(D(ob.asks[i - 1].price)), 'asks must ascend');
    assert.ok(D(ob.bids[i].price).lt(D(ob.bids[i - 1].price)), 'bids must descend');
    assert.ok(D(ob.asks[i].cumulativeQuote).gt(D(ob.asks[i - 1].cumulativeQuote)));
  }

  const ind = getMarketCandlesWithIndicators(db, 'IGNITEUSDT', { timeframe: '5m', limit: 60 });
  assert.equal(ind.count, 60);
  assert.ok(ind.latestIndicators);
  const lat = ind.latestIndicators;
  assert.ok(D(lat.ema9).gt(0));
  assert.ok(D(lat.ema21).gt(0));
  assert.ok(D(lat.ema50).gt(0));
  assert.ok(D(lat.rsi14).gte(0) && D(lat.rsi14).lte(100));
  assert.ok(D(lat.bollingerUpper).gte(D(lat.bollingerMid)));
  assert.ok(D(lat.bollingerMid).gte(D(lat.bollingerLower)));
  assert.ok(D(lat.atr14).gt(0));
  assert.ok(D(lat.volumeSma20).gt(0));
  assert.ok(D(lat.volumeSpikeRatio).gt(0));
  assert.ok(D(lat.candleBodyRatio).gte(0) && D(lat.candleBodyRatio).lte(1));
  assert.ok(D(lat.upperWickRatio).gte(0) && D(lat.upperWickRatio).lte(1));
  db.close();
});

test('4. MARKET BUY/SELL walks orderbook depth with authentic slippage, 0.10% fee, exact realized PnL, and 400 insufficient balance rejection', () => {
  const db = freshDb();
  initializeExchangeSimEnvironment(db, { seed: 99 }, SUPER_ADMIN);

  // Insufficient balance rejection (400)
  assert.throws(
    () => placeSimOrder(db, { accountId: 'owner-practice', symbol: 'BTCUSDT', side: 'BUY', orderType: 'MARKET', quantity: '50' }, SUPER_ADMIN),
    (err) => err.status === 400 && /Insufficient USDT/i.test(err.message),
  );

  // Market BUY on a mid-liquidity Alpha token large enough to walk depth levels
  const buyRes = placeSimOrder(
    db,
    { accountId: 'owner-practice', symbol: 'AIGEMUSDT', side: 'BUY', orderType: 'MARKET', quantity: '40000' },
    SUPER_ADMIN,
  );
  assert.equal(buyRes.order.status, 'FILLED');
  assert.equal(buyRes.trades.length, 1);
  assert.equal(buyRes.trades[0].liquidityRole, 'TAKER');
  assert.ok(D(buyRes.order.slippageBps).gt(0), 'Market order must incur positive spread/depth slippage');

  const buyQuote = D(buyRes.trades[0].quoteQty);
  const expectedBuyFee = buyQuote.mul('0.001');
  assert.ok(D(buyRes.trades[0].feeUsdt).minus(expectedBuyFee).abs().lt('0.0001'));

  const portAfterBuy = getAccountPortfolio(db, 'owner-practice');
  const expectedUsdtAfterBuy = D('100000').minus(buyQuote).minus(D(buyRes.trades[0].feeUsdt));
  assert.ok(D(portAfterBuy.usdt.free).minus(expectedUsdtAfterBuy).abs().lt('0.0001'));
  assert.equal(portAfterBuy.positions.length, 1);
  assert.equal(portAfterBuy.positions[0].symbol, 'AIGEMUSDT');

  // Inject Alpha rally (+16.5%) then MARKET SELL entire position -> exact positive realized PnL
  injectBattleScenario(db, { scenarioKey: 'ALPHA_LISTING_AND_GRADUATION', symbol: 'AIGEMUSDT' }, SUPER_ADMIN);
  const sellRes = placeSimOrder(
    db,
    { accountId: 'owner-practice', symbol: 'AIGEMUSDT', side: 'SELL', orderType: 'MARKET', quantity: '40000' },
    SUPER_ADMIN,
  );
  assert.equal(sellRes.order.status, 'FILLED');
  assert.ok(D(sellRes.trades[0].realizedPnlUsdt).gt(2000), 'Selling after +16.5% rally must book positive realized PnL');

  const portAfterSell = getAccountPortfolio(db, 'owner-practice');
  assert.equal(portAfterSell.positions.length, 0);
  assert.ok(D(portAfterSell.realizedPnlUsdt).eq(D(sellRes.trades[0].realizedPnlUsdt)));
  db.close();
});

test('5. LIMIT policies: GTC resting + cancel unlock + auto-fill on tick, POST_ONLY rejection, IOC partial/expire, FOK all-or-nothing', () => {
  const db = freshDb();
  initializeExchangeSimEnvironment(db, { seed: 202 }, SUPER_ADMIN);
  const ob = getMarketOrderbook(db, 'ETHUSDT', { levels: 15 });
  const bestAsk = D(ob.bestAsk);
  const bestBid = D(ob.bestBid);

  // 5a. POST_ONLY crossing spread -> REJECTED with zero balance lock
  const postReject = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'ETHUSDT', side: 'BUY',
    orderType: 'LIMIT', timeInForce: 'POST_ONLY', quantity: '1', limitPrice: bestAsk.plus(10).toFixed(2),
  }, SUPER_ADMIN);
  assert.equal(postReject.rejected, true);
  assert.equal(postReject.order.status, 'REJECTED');
  assert.equal(getAccountPortfolio(db, 'owner-practice').usdt.locked, '0.00');

  // 5b. FOK impossible size exceeding level-1 depth at bestAsk only -> EXPIRED (0 filled)
  const topAskQty = D(ob.asks[0].qty);
  const customAcc = createSimAccount(db, { id: 'whale-ioc', label: 'Whale IOC Test', initialUsdt: '2000000.00' }, SUPER_ADMIN);
  assert.equal(customAcc.account.id, 'whale-ioc');
  const fokFail = placeSimOrder(db, {
    accountId: 'whale-ioc', symbol: 'ETHUSDT', side: 'BUY',
    orderType: 'LIMIT', timeInForce: 'FOK', quantity: topAskQty.plus(50).toFixed(4), limitPrice: bestAsk.toFixed(2),
  }, SUPER_ADMIN);
  assert.equal(fokFail.order.status, 'EXPIRED');
  assert.equal(fokFail.order.filledQty, '0');

  // 5c. FOK feasible size -> FILLED completely
  const fokPass = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'ETHUSDT', side: 'BUY',
    orderType: 'LIMIT', timeInForce: 'FOK', quantity: '1', limitPrice: bestAsk.plus(25).toFixed(2),
  }, SUPER_ADMIN);
  assert.equal(fokPass.order.status, 'FILLED');

  // 5d. IOC at bestAsk for huge size -> fills available level(s) and expires remainder (zero locked!)
  const iocPartial = placeSimOrder(db, {
    accountId: 'whale-ioc', symbol: 'ETHUSDT', side: 'BUY',
    orderType: 'LIMIT', timeInForce: 'IOC', quantity: topAskQty.plus(50).toFixed(4), limitPrice: bestAsk.toFixed(2),
  }, SUPER_ADMIN);
  assert.equal(iocPartial.order.status, 'EXPIRED');
  assert.ok(D(iocPartial.order.filledQty).gt(0) && D(iocPartial.order.filledQty).lt(topAskQty.plus(50)));
  assert.equal(getAccountPortfolio(db, 'whale-ioc').usdt.locked, '0.00');

  // 5e. GTC resting below market -> locks exact USDT -> cancelSimOrder unlocks exact USDT back to 0 locked
  const gtcRest = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'ETHUSDT', side: 'BUY',
    orderType: 'LIMIT', timeInForce: 'GTC', quantity: '2', limitPrice: bestBid.mul('0.90').toFixed(2),
  }, SUPER_ADMIN);
  assert.equal(gtcRest.order.status, 'NEW');
  assert.ok(D(getAccountPortfolio(db, 'owner-practice').usdt.locked).gt(0));

  const cancelRes = cancelSimOrder(db, { accountId: 'owner-practice', orderId: gtcRest.order.id }, SUPER_ADMIN);
  assert.equal(cancelRes.canceled, true);
  assert.equal(cancelRes.order.status, 'CANCELED');
  assert.equal(getAccountPortfolio(db, 'owner-practice').usdt.locked, '0.00');

  // 5f. GTC resting buy below market fills automatically as MAKER during BTC_FLASH_CRASH drop!
  const gtcDip = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'ETHUSDT', side: 'BUY',
    orderType: 'LIMIT', timeInForce: 'GTC', quantity: '1', limitPrice: bestBid.mul('0.95').toFixed(2),
  }, SUPER_ADMIN);
  assert.equal(gtcDip.order.status, 'NEW');
  const crashRes = injectBattleScenario(db, { scenarioKey: 'BTC_FLASH_CRASH' }, SUPER_ADMIN);
  assert.ok(crashRes.triggeredOrders.some((o) => o.id === gtcDip.order.id && o.status === 'FILLED'));
  assert.equal(getAccountPortfolio(db, 'owner-practice').usdt.locked, '0.00');
  db.close();
});

test('6. STOP_LIMIT, OCO (single-lock + automatic sibling cancellation), and TRAILING_STOP (peak tracking + pullback exit)', () => {
  const db = freshDb();
  initializeExchangeSimEnvironment(db, { seed: 303 }, SUPER_ADMIN);

  // Acquire 10 SOLUSDT for STOP_LIMIT test & 1000 VERAUSDT for OCO test & 1000 SURGEUSDT for TRAILING_STOP test
  placeSimOrder(db, { accountId: 'owner-practice', symbol: 'SOLUSDT', side: 'BUY', orderType: 'MARKET', quantity: '10' }, SUPER_ADMIN);
  placeSimOrder(db, { accountId: 'owner-practice', symbol: 'VERAUSDT', side: 'BUY', orderType: 'MARKET', quantity: '1000' }, SUPER_ADMIN);
  placeSimOrder(db, { accountId: 'owner-practice', symbol: 'SURGEUSDT', side: 'BUY', orderType: 'MARKET', quantity: '1000' }, SUPER_ADMIN);

  const solPrice = D(getExchangeSimSnapshot(db, { symbol: 'SOLUSDT' }).selectedMarket.lastPrice);
  const veraPrice = D(getExchangeSimSnapshot(db, { symbol: 'VERAUSDT' }).selectedMarket.lastPrice);

  // 6a. STOP_LIMIT SELL on SOLUSDT (stop -4%, limit -6%)
  const slOrder = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'SOLUSDT', side: 'SELL', orderType: 'STOP_LIMIT',
    quantity: '10', stopPrice: solPrice.mul('0.96').toFixed(2), limitPrice: solPrice.mul('0.94').toFixed(2),
  }, SUPER_ADMIN);
  assert.equal(slOrder.order.status, 'NEW');

  // 6b. OCO SELL on ALL 1000 VERAUSDT (proves 1x single lock, not 2x!)
  const ocoRes = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'VERAUSDT', side: 'SELL', orderType: 'OCO',
    quantity: '1000', limitPrice: veraPrice.mul('1.08').toFixed(4), stopPrice: veraPrice.mul('0.92').toFixed(4),
  }, SUPER_ADMIN);
  assert.equal(ocoRes.orders.length, 2);
  assert.ok(ocoRes.ocoGroupId);
  const veraPos = getAccountPortfolio(db, 'owner-practice').positions.find((p) => p.symbol === 'VERAUSDT');
  assert.equal(D(veraPos.locked).toNumber(), 1000);
  assert.equal(D(veraPos.free).toNumber(), 0);

  // Fire NEW_GEM_LAUNCH on VERAUSDT (+11.5%) -> TP leg fills and SL sibling cancels automatically!
  const gemRes = injectBattleScenario(db, { scenarioKey: 'NEW_GEM_LAUNCH', symbol: 'VERAUSDT' }, SUPER_ADMIN);
  assert.ok(gemRes.triggeredOrders.some((o) => o.id === ocoRes.orders[0].id && o.status === 'FILLED'));
  const slSiblingRow = db.prepare('SELECT status FROM exsim_orders WHERE id = ?').get(ocoRes.orders[1].id);
  assert.equal(slSiblingRow.status, 'CANCELED', 'OCO sibling must auto-cancel when TP leg executes');
  const veraAfter = getAccountPortfolio(db, 'owner-practice').positions.find((p) => p.symbol === 'VERAUSDT');
  assert.equal(veraAfter, undefined, 'All 1000 VERA sold with zero locked residual');

  // 6c. TRAILING_STOP SELL (3.0% callback) on SURGEUSDT
  const trailRes = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'SURGEUSDT', side: 'SELL', orderType: 'TRAILING_STOP',
    quantity: '1000', trailingCallbackPct: '3.0',
  }, SUPER_ADMIN);
  const initPeak = D(trailRes.order.peakPrice);

  // Stage 1 Pump (+18.5%) raises peak_price WITHOUT closing position
  injectBattleScenario(db, { scenarioKey: 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE', symbol: 'SURGEUSDT' }, SUPER_ADMIN);
  const midTrailRow = db.prepare('SELECT status, peak_price FROM exsim_orders WHERE id = ?').get(trailRes.order.id);
  assert.equal(midTrailRow.status, 'NEW', 'Trailing stop must ride the rally up');
  assert.ok(D(midTrailRow.peak_price).gt(initPeak.mul('1.15')), 'peak_price must ratchet upward during pump');

  // Next tick fires Stage 2 Blow-off top (>50% upper wick!) and pullback >3% -> TRAILING_STOP executes at profit!
  const blowoffTick = stepMarketTick(db, { ticks: 1, symbols: ['SURGEUSDT'], seed: 555 }, SUPER_ADMIN);
  assert.ok(blowoffTick.scenarioTransitions.some((s) => s.stage === 'BLOWOFF_TOP_REJECTION_WICK'));
  const surgeInd = getMarketCandlesWithIndicators(db, 'SURGEUSDT', { timeframe: '5m', limit: 5 });
  assert.ok(D(surgeInd.latestIndicators.upperWickRatio).gt('0.50'), 'Blow-off candle must exhibit >50% upper wick');

  const finalTrailRow = db.prepare('SELECT status, avg_fill_price FROM exsim_orders WHERE id = ?').get(trailRes.order.id);
  assert.equal(finalTrailRow.status, 'FILLED', 'Trailing stop must trigger on pullback from blow-off peak');
  assert.ok(D(finalTrailRow.avg_fill_price).gt(initPeak.mul('1.10')), 'Trailing stop locks in rally gains before collapse');

  // 6d. BTC_FLASH_CRASH triggers SOLUSDT STOP_LIMIT stop-loss!
  const crash = injectBattleScenario(db, { scenarioKey: 'BTC_FLASH_CRASH' }, SUPER_ADMIN);
  assert.ok(crash.triggeredOrders.some((o) => o.id === slOrder.order.id && o.status === 'FILLED'));
  db.close();
});

test('7. Remaining Battle Scenarios (FIRST_GREEN_BREAKOUT_IGNITION, RUG_PULL_HONEYPOT_TRAP, BTC_FLASH_CRASH) & unified Snapshot', () => {
  const db = freshDb();
  initializeExchangeSimEnvironment(db, { seed: 808 }, SUPER_ADMIN);

  // FIRST_GREEN_BREAKOUT_IGNITION on IGNITEUSDT
  const brk = injectBattleScenario(db, { scenarioKey: 'FIRST_GREEN_BREAKOUT_IGNITION', symbol: 'IGNITEUSDT' }, SUPER_ADMIN);
  assert.equal(brk.targetSymbol, 'IGNITEUSDT');
  const igniteInd = getMarketCandlesWithIndicators(db, 'IGNITEUSDT', { timeframe: '5m', limit: 25 }).latestIndicators;
  assert.ok(D(igniteInd.volumeSpikeRatio).gte('4.0'), `Expected >=4x volume spike, got ${igniteInd.volumeSpikeRatio}`);
  assert.ok(D(igniteInd.candleBodyRatio).gte('0.75'), 'Breakout candle must have clean strong body');
  assert.ok(D(igniteInd.upperWickRatio).lte('0.15'), 'Breakout candle must have small upper wick');
  assert.equal(igniteInd.isBreakoutCandle, true);

  // RUG_PULL_HONEYPOT_TRAP on TRAPXUSDT -> bait spike then armed dump on next tick!
  const trapBefore = D(getExchangeSimSnapshot(db, { symbol: 'TRAPXUSDT' }).selectedMarket.lastPrice);
  injectBattleScenario(db, { scenarioKey: 'RUG_PULL_HONEYPOT_TRAP', symbol: 'TRAPXUSDT' }, SUPER_ADMIN);
  const trapSnap = getExchangeSimSnapshot(db, { symbol: 'TRAPXUSDT' });
  assert.equal(trapSnap.selectedMarket.metadata.contractProfile.honeypot, true);
  assert.ok(D(trapSnap.selectedMarket.lastPrice).gt(trapBefore.mul('1.15')));
  const rugTick = stepMarketTick(db, { ticks: 1, symbols: ['TRAPXUSDT'], seed: 111 }, SUPER_ADMIN);
  assert.ok(rugTick.scenarioTransitions.some((s) => s.stage === 'LIQUIDITY_RUG_DUMP'));
  const trapAfterDump = D(getExchangeSimSnapshot(db, { symbol: 'TRAPXUSDT' }).selectedMarket.lastPrice);
  assert.ok(trapAfterDump.lt(trapBefore.mul('0.60')), 'Armed rug pull must dump sharply on follow-up tick');

  // BTC_FLASH_CRASH exact -7.5% drop on BTCUSDT & correlated drag on ETHUSDT
  const btcBefore = D(getExchangeSimSnapshot(db, { symbol: 'BTCUSDT' }).selectedMarket.lastPrice);
  const ethBefore = D(getExchangeSimSnapshot(db, { symbol: 'ETHUSDT' }).selectedMarket.lastPrice);
  const flash = injectBattleScenario(db, { scenarioKey: 'BTC_FLASH_CRASH' }, SUPER_ADMIN);
  assert.equal(flash.affectedSymbolsCount, 42);
  const snap = getExchangeSimSnapshot(db, { accountId: 'owner-practice', symbol: 'BTCUSDT', timeframe: '5m' });
  const btcAfter = D(snap.selectedMarket.lastPrice);
  const btcDropPct = btcBefore.minus(btcAfter).div(btcBefore).mul(100);
  assert.ok(btcDropPct.gte('7.4') && btcDropPct.lte('7.6'), `Expected ~7.5% BTC drop, got ${btcDropPct.toFixed(2)}%`);
  const ethAfter = D(snap.markets.find((m) => m.symbol === 'ETHUSDT').lastPrice);
  assert.ok(ethAfter.lt(ethBefore.mul('0.93')), 'Correlated altcoin ETHUSDT must drop sharply with BTC');

  assert.equal(snap.initialized, true);
  assert.equal(snap.markets.length, 42);
  assert.equal(snap.orderbook.asks.length, 15);
  assert.ok(snap.candles.length > 0);
  assert.ok(snap.recentEvents.length >= 4);
  db.close();
});

test('8. Constitutional Security: SUPER_ADMIN RBAC (403), Zero-PII (422), Proprietary Header, and public/exchange-sim.html hygiene', () => {
  const db = freshDb();

  // RBAC: Non-admin blocked with 403
  assert.throws(
    () => initializeExchangeSimEnvironment(db, {}, NON_ADMIN),
    (err) => err.status === 403,
  );
  assert.throws(
    () => initializeExchangeSimEnvironment(db, {}, null),
    (err) => err.status === 403,
  );

  initializeExchangeSimEnvironment(db, { seed: 101 }, SUPER_ADMIN);

  assert.throws(
    () => placeSimOrder(db, { accountId: 'owner-practice', symbol: 'BTCUSDT', side: 'BUY', orderType: 'MARKET', quantity: '0.1' }, NON_ADMIN),
    (err) => err.status === 403,
  );
  assert.throws(
    () => injectBattleScenario(db, { scenarioKey: 'BTC_FLASH_CRASH' }, NON_ADMIN),
    (err) => err.status === 403,
  );

  // Zero-PII enforcement (422)
  assert.throws(
    () => createSimAccount(db, { label: 'Bad Account', email: 'customer@example.com' }, SUPER_ADMIN),
    (err) => err.status === 422,
  );
  assert.throws(
    () => placeSimOrder(db, {
      accountId: 'owner-practice', symbol: 'BTCUSDT', side: 'BUY', orderType: 'MARKET',
      quantity: '0.01', strategyTag: 'SA0380000000608010167519',
    }, SUPER_ADMIN),
    (err) => err.status === 422,
  );
  assert.throws(
    () => injectBattleScenario(db, { scenarioKey: 'NEW_GEM_LAUNCH', national_id: '1012345678' }, SUPER_ADMIN),
    (err) => err.status === 422,
  );

  // Exact Line 1 Proprietary Header on backend file
  const backendSrc = readFileSync(resolve(REPO_ROOT, 'src/exchange-sim/matching-engine.mjs'), 'utf8');
  const firstLine = backendSrc.split(/\r?\n/)[0];
  assert.equal(
    firstLine,
    '/* PROPRIETARY AND CONFIDENTIAL: This source code is the exclusive property and trade secret of Jenan PRO. Unauthorized copying, disclosure, or distribution is strictly prohibited. Architecture by Khaled (Abu Abdullah). */',
  );

  // public/exchange-sim.html hygiene checks (zero secrets, zero backend header, zero external CDN, full branding + 42 symbols)
  const html = readFileSync(resolve(REPO_ROOT, 'public/exchange-sim.html'), 'utf8');
  assert.ok(html.includes('جنان تداول'), 'UI must clearly display Jenan Trading Arabic branding');
  assert.ok(html.includes('بيئة تدريب ومحاكاة 100%'), 'UI must display 100% simulation training banner');
  assert.ok(!/PROPRIETARY AND CONFIDENTIAL/i.test(html), 'Public HTML must NEVER contain backend proprietary header');
  assert.ok(!/<script[^>]+src\s*=\s*["']https?:/i.test(html), 'Public HTML must have zero external script CDNs');
  assert.ok(!/<link[^>]+href\s*=\s*["']https?:/i.test(html), 'Public HTML must have zero external stylesheet/font CDNs');
  assert.ok(!/(BEGIN PRIVATE KEY|sk-[a-zA-Z0-9]{20,}|BINANCE_API_SECRET)/i.test(html), 'Public HTML must contain zero secrets');
  for (const m of EXCHANGE_SIM_MARKETS) {
    assert.ok(html.includes(`'${m.symbol}'`), `Standalone UI must include market ${m.symbol}`);
  }
  db.close();
});

test('9. HTTP E2E Integration: /exchange-sim UI, 401/403 guards, Portal Bridge flow & Owner Console Session Cookie flow', { timeout: 20000 }, async () => {
  const db = openStore(':memory:');
  const ownerSecret = randomBytes(32).toString('hex');
  const reviewerSecret = randomBytes(32).toString('hex');
  const portalSecret = randomBytes(32).toString('hex');
  const businessKey = randomBytes(32).toString('hex');
  const ownerUserId = 'owner-exsim-http-01';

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
    await new Promise((resolveListen, rejectListen) => {
      server.once('error', rejectListen);
      server.listen(0, '127.0.0.1', resolveListen);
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

    // 9a. GET /exchange-sim returns 200 text/html with Arabic branding & zero secrets
    const pageRes = await fetch(base + '/exchange-sim');
    assert.equal(pageRes.status, 200);
    assert.match(pageRes.headers.get('content-type') || '', /text\/html/i);
    assert.equal(pageRes.headers.get('x-frame-options'), 'DENY');
    const pageHtml = await pageRes.text();
    assert.ok(pageHtml.includes('جنان تداول'));
    assert.ok(!pageHtml.includes(portalSecret));
    assert.ok(!pageHtml.includes(ownerSecret));
    assert.ok(!pageHtml.includes('PROPRIETARY AND CONFIDENTIAL'));

    // 9b. Unauthenticated / unauthorized requests fail closed with 401/403
    assert.equal((await portalGet('/api/v1/trading/exchange-sim/catalog', null)).status, 401);
    assert.equal((await portalGet('/api/v1/trading/exchange-sim/catalog', businessKey)).status, 401);
    assert.equal((await fetch(base + '/api/admin/exchange-sim/snapshot')).status, 401);
    assert.equal(
      (await portalPost('/api/v1/trading/exchange-sim/initialize', { actor: { id: 'viewer', role: 'VIEWER' } })).status,
      403,
    );

    // 9c. Portal Bridge: GET /snapshot BEFORE init returns initialized:false and seeds ZERO rows
    const preSnapRes = await portalGet('/api/v1/trading/exchange-sim/snapshot');
    assert.equal(preSnapRes.status, 200);
    const preSnap = await preSnapRes.json();
    assert.equal(preSnap.initialized, false);
    assert.equal(preSnap.catalog.marketsCount, 42);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM exsim_markets').get().n, 0);

    // Portal Bridge: POST /initialize -> 201 (42 markets + 6 accounts)
    const initRes = await portalPost('/api/v1/trading/exchange-sim/initialize', {
      actor: portalActor,
      seed: 2026,
    });
    assert.equal(initRes.status, 201);
    const initData = await initRes.json();
    assert.equal(initData.initialized, true);
    assert.equal(initData.marketsCount, 42);

    // Portal Bridge: GET /snapshot, /orderbook, /candles, /portfolio
    const postSnapRes = await portalGet('/api/bridge/owner/trading/exchange-sim/snapshot?symbol=IGNITEUSDT&timeframe=5m');
    assert.equal(postSnapRes.status, 200);
    const postSnap = await postSnapRes.json();
    assert.equal(postSnap.initialized, true);
    assert.equal(postSnap.markets.length, 42);

    const obRes = await portalGet('/api/v1/trading/exchange-sim/orderbook?symbol=BTCUSDT&levels=10');
    assert.equal(obRes.status, 200);
    assert.equal((await obRes.json()).asks.length, 10);

    const candRes = await portalGet('/api/v1/trading/exchange-sim/candles?symbol=IGNITEUSDT&timeframe=5m&limit=20');
    assert.equal(candRes.status, 200);
    assert.equal((await candRes.json()).count, 20);

    const portRes = await portalGet('/api/v1/trading/exchange-sim/portfolio?accountId=owner-practice');
    assert.equal(portRes.status, 200);
    assert.equal((await portRes.json()).totalEquityUsdt, '100000.00');

    // Portal Bridge: POST /accounts, /orders (MARKET BUY), /scenarios (FIRST_GREEN_BREAKOUT_IGNITION), /tick
    const accRes = await portalPost('/api/v1/trading/exchange-sim/accounts', {
      actor: portalActor,
      id: 'bridge-trader-01',
      label: 'Bridge Practice Desk',
      initialUsdt: '25000.00',
    });
    assert.equal(accRes.status, 201);

    const orderRes = await portalPost('/api/v1/trading/exchange-sim/orders', {
      actor: portalActor,
      accountId: 'owner-practice',
      symbol: 'IGNITEUSDT',
      side: 'BUY',
      orderType: 'MARKET',
      quantity: '500',
    });
    assert.equal(orderRes.status, 201);
    const orderData = await orderRes.json();
    assert.equal(orderData.order.status, 'FILLED');

    const scenRes = await portalPost('/api/v1/trading/exchange-sim/scenarios', {
      actor: portalActor,
      scenarioKey: 'FIRST_GREEN_BREAKOUT_IGNITION',
      symbol: 'IGNITEUSDT',
    });
    assert.equal(scenRes.status, 200);
    assert.equal((await scenRes.json()).targetSymbol, 'IGNITEUSDT');

    const tickRes = await portalPost('/api/v1/trading/exchange-sim/tick', {
      actor: portalActor,
      ticks: 1,
      symbols: ['IGNITEUSDT'],
    });
    assert.equal(tickRes.status, 200);
    assert.equal((await tickRes.json()).ticksExecuted, 1);

    // 9d. Authenticated Owner Session Cookie flow (/api/login -> /api/admin/exchange-sim/*)
    const loginRes = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ secret: ownerSecret }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

    const adminSnapRes = await fetch(base + '/api/admin/exchange-sim/snapshot?symbol=BTCUSDT&timeframe=5m', {
      headers: { cookie },
    });
    assert.equal(adminSnapRes.status, 200);
    const adminSnap = await adminSnapRes.json();
    assert.equal(adminSnap.initialized, true);
    assert.equal(adminSnap.markets.length, 42);

    const adminOrderRes = await fetch(base + '/api/admin/exchange-sim/orders', {
      method: 'POST',
      headers: { origin: base, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        accountId: 'owner-practice',
        symbol: 'BTCUSDT',
        side: 'BUY',
        orderType: 'MARKET',
        quantity: '0.05',
      }),
    });
    assert.equal(adminOrderRes.status, 201);
    assert.equal((await adminOrderRes.json()).order.status, 'FILLED');

    const adminTickRes = await fetch(base + '/api/admin/exchange-sim/tick', {
      method: 'POST',
      headers: { origin: base, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ ticks: 1, symbols: ['BTCUSDT'] }),
    });
    assert.equal(adminTickRes.status, 200);
    assert.equal((await adminTickRes.json()).ticksExecuted, 1);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
    db.close();
  }
});

test('10. QA Regression (CRITICAL-1): Pre-lock quantization eliminates all 6 rounding/lockout/siphoning defects bit-for-bit', () => {
  const db = freshDb();
  initializeExchangeSimEnvironment(db, { seed: 2026 }, SUPER_ADMIN);

  // Scenario 1: TRAILING_STOP BUY on BTCUSDT (qty='0.5', trailingCallbackPct='2.5') -> cancels cleanly with 0 locked & exact 100000.00 free
  const tsBuy = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'BTCUSDT', side: 'BUY',
    orderType: 'TRAILING_STOP', quantity: '0.5', trailingCallbackPct: '2.5',
  }, SUPER_ADMIN);
  assert.equal(tsBuy.order.status, 'NEW');
  cancelSimOrder(db, { accountId: 'owner-practice', orderId: tsBuy.order.id }, SUPER_ADMIN);
  let p = getAccountPortfolio(db, 'owner-practice');
  assert.equal(p.usdt.locked, '0.00');
  assert.equal(p.usdt.free, '100000.00');

  // Scenario 2a: DOGEUSDT LIMIT BUY with qty='0.0501' (< minStep 0.1) -> rejected with 400
  assert.throws(
    () => placeSimOrder(db, {
      accountId: 'owner-practice', symbol: 'DOGEUSDT', side: 'BUY',
      orderType: 'LIMIT', timeInForce: 'GTC', quantity: '0.0501', limitPrice: '0.30000',
    }, SUPER_ADMIN),
    (err) => err.status === 400 && /minimum precision step/i.test(err.message),
  );

  // Scenario 2b: 50x loop of DOGEUSDT LIMIT BUY (excess decimals qty='0.1501', price='0.300017') + cancel alongside a resting buffer order -> 0 drift!
  const bufOrder = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'BTCUSDT', side: 'BUY',
    orderType: 'LIMIT', timeInForce: 'GTC', quantity: '0.5', limitPrice: '50000.00',
  }, SUPER_ADMIN);
  for (let i = 0; i < 50; i += 1) {
    const o = placeSimOrder(db, {
      accountId: 'owner-practice', symbol: 'DOGEUSDT', side: 'BUY',
      orderType: 'LIMIT', timeInForce: 'GTC', quantity: '0.1501', limitPrice: '0.300017',
    }, SUPER_ADMIN);
    assert.equal(o.order.quantity, '0.1');
    cancelSimOrder(db, { accountId: 'owner-practice', orderId: o.order.id }, SUPER_ADMIN);
  }
  cancelSimOrder(db, { accountId: 'owner-practice', orderId: bufOrder.order.id }, SUPER_ADMIN);
  p = getAccountPortfolio(db, 'owner-practice');
  assert.equal(p.usdt.locked, '0.00', 'Buffer order must cancel with exact 0.00 locked after 50x loop');
  assert.equal(p.usdt.free, '100000.00', 'Zero free-USDT siphoning/drift across 50x loop');

  // Scenario 3: LIMIT SELL on DOGEUSDT (qty='0.96' -> quantized '0.9') cancels cleanly with 0 locked
  placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'DOGEUSDT', side: 'BUY',
    orderType: 'MARKET', quantity: '10',
  }, SUPER_ADMIN);
  const dogeSell = placeSimOrder(db, {
    accountId: 'owner-practice', symbol: 'DOGEUSDT', side: 'SELL',
    orderType: 'LIMIT', timeInForce: 'GTC', quantity: '0.96', limitPrice: '1.00000',
  }, SUPER_ADMIN);
  assert.equal(dogeSell.order.quantity, '0.9');
  cancelSimOrder(db, { accountId: 'owner-practice', orderId: dogeSell.order.id }, SUPER_ADMIN);
  const dogePos = getAccountPortfolio(db, 'owner-practice').positions.find((x) => x.symbol === 'DOGEUSDT');
  assert.equal(dogePos.locked, '0');
  assert.equal(dogePos.free, '10');

  // Scenario 4: STOP_LIMIT BUY on BTCUSDT (limitPrice='10000.0051') cancels cleanly with 0 locked
  const cleanAcc = createSimAccount(db, { id: 'crit-qa-clean', label: 'QA Clean Account', initialUsdt: '100000.00' }, SUPER_ADMIN);
  assert.equal(cleanAcc.usdt.free, '100000.00');
  const slBuy = placeSimOrder(db, {
    accountId: 'crit-qa-clean', symbol: 'BTCUSDT', side: 'BUY',
    orderType: 'STOP_LIMIT', quantity: '1', stopPrice: '10000.0051', limitPrice: '10000.0051',
  }, SUPER_ADMIN);
  cancelSimOrder(db, { accountId: 'crit-qa-clean', orderId: slBuy.order.id }, SUPER_ADMIN);
  p = getAccountPortfolio(db, 'crit-qa-clean');
  assert.equal(p.usdt.locked, '0.00');
  assert.equal(p.usdt.free, '100000.00');

  // Scenario 5: OCO BUY on BTCUSDT (stopPrice='98001.00', default stopLimitPrice) cancels cleanly -> locked=0.00, free=100000.00
  const ocoBuy = placeSimOrder(db, {
    accountId: 'crit-qa-clean', symbol: 'BTCUSDT', side: 'BUY',
    orderType: 'OCO', quantity: '0.5', limitPrice: '85000.00', stopPrice: '98001.00',
  }, SUPER_ADMIN);
  assert.equal(ocoBuy.orders.length, 2);
  cancelSimOrder(db, { accountId: 'crit-qa-clean', orderId: ocoBuy.orders[0].id }, SUPER_ADMIN);
  p = getAccountPortfolio(db, 'crit-qa-clean');
  assert.equal(p.usdt.locked, '0.00');
  assert.equal(p.usdt.free, '100000.00');

  // Scenario 6: MARKET BUY on DOGEUSDT (qty='0.01') -> rejected 400 with zero ghost trades!
  const tradesBefore = db.prepare('SELECT COUNT(*) AS n FROM exsim_trades WHERE account_id = ?').get('crit-qa-clean').n;
  assert.throws(
    () => placeSimOrder(db, {
      accountId: 'crit-qa-clean', symbol: 'DOGEUSDT', side: 'BUY',
      orderType: 'MARKET', quantity: '0.01',
    }, SUPER_ADMIN),
    (err) => err.status === 400 && /minimum precision step/i.test(err.message),
  );
  const tradesAfter = db.prepare('SELECT COUNT(*) AS n FROM exsim_trades WHERE account_id = ?').get('crit-qa-clean').n;
  assert.equal(tradesAfter, tradesBefore, 'No zero-qty ghost trade may be written');
  db.close();
});

test('11. QA Regression (HIGH-1, MEDIUM-1, MEDIUM-3, LOW-1): Isolated underfunded TRAILING_STOP BUY, stopPrice validation, SAVEPOINT composability, and SERVER_SQLITE hydration', () => {
  const db = freshDb();
  initializeExchangeSimEnvironment(db, { seed: 2027 }, SUPER_ADMIN);

  // MEDIUM-1: Reject zero and negative stopPrice on TRAILING_STOP
  assert.throws(
    () => placeSimOrder(db, {
      accountId: 'owner-practice', symbol: 'BTCUSDT', side: 'BUY',
      orderType: 'TRAILING_STOP', quantity: '0.1', trailingCallbackPct: '2.0', stopPrice: '0',
    }, SUPER_ADMIN),
    (err) => err.status === 400 && /stopPrice must be positive/i.test(err.message),
  );
  assert.throws(
    () => placeSimOrder(db, {
      accountId: 'owner-practice', symbol: 'BTCUSDT', side: 'BUY',
      orderType: 'TRAILING_STOP', quantity: '0.1', trailingCallbackPct: '2.0', stopPrice: '-500',
    }, SUPER_ADMIN),
    (err) => err.status === 400 && /stopPrice must be positive/i.test(err.message),
  );

  // HIGH-1: Underfunded TRAILING_STOP BUY on SURGEUSDT during PUMP_AND_DUMP_BLOWOFF_COLLAPSE (+18.5% > +12.75% cap)
  // Must NOT roll back the scenario; must expire ONLY that order, unlock exact USDT, and audit ORDER_EXPIRED_INSUFFICIENT_FUNDS!
  const surgeBefore = D(getExchangeSimSnapshot(db, { symbol: 'SURGEUSDT' }).selectedMarket.lastPrice);
  const tightAcc = createSimAccount(db, { id: 'tight-ts-buy', label: 'Tight Trailing Buy', initialUsdt: '10000.00' }, SUPER_ADMIN);
  assert.equal(tightAcc.usdt.free, '10000.00');

  // Compute max affordable quantity so free USDT remaining after lock is nearly 0
  const capPerUnit = surgeBefore.mul('1.025').mul('1.10').toDecimalPlaces(4, Decimal.ROUND_UP);
  const maxQty = D('10000').div(capPerUnit.mul('1.001')).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const tsOrder = placeSimOrder(db, {
    accountId: 'tight-ts-buy', symbol: 'SURGEUSDT', side: 'BUY',
    orderType: 'TRAILING_STOP', quantity: maxQty.toFixed(2), trailingCallbackPct: '2.5',
  }, SUPER_ADMIN);
  assert.equal(tsOrder.order.status, 'NEW');

  const scenarioRes = injectBattleScenario(db, { scenarioKey: 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE', symbol: 'SURGEUSDT' }, SUPER_ADMIN);
  const surgeAfter = D(getExchangeSimSnapshot(db, { symbol: 'SURGEUSDT' }).selectedMarket.lastPrice);
  assert.ok(surgeAfter.gt(surgeBefore.mul('1.15')), 'Battle scenario must commit cleanly without rollback');
  assert.ok(scenarioRes.triggeredOrders.some((o) => o.id === tsOrder.order.id && o.status === 'EXPIRED'));

  const expiredRow = db.prepare('SELECT status FROM exsim_orders WHERE id = ?').get(tsOrder.order.id);
  assert.equal(expiredRow.status, 'EXPIRED');
  const tightAfter = getAccountPortfolio(db, 'tight-ts-buy');
  assert.equal(tightAfter.usdt.locked, '0.00', 'Expired order must unlock 100% of locked USDT');
  assert.equal(tightAfter.usdt.free, '10000.00', 'Account free USDT must be fully restored');

  const auditRow = db.prepare(`SELECT action, entity_id FROM exsim_events_audit WHERE action = 'ORDER_EXPIRED_INSUFFICIENT_FUNDS' AND entity_id = ?`).get(tsOrder.order.id);
  assert.ok(auditRow, 'ORDER_EXPIRED_INSUFFICIENT_FUNDS audit entry must be recorded');

  // LOW-1: SAVEPOINT composability inside an outer SQLite transaction
  db.exec('BEGIN IMMEDIATE');
  try {
    const nested = placeSimOrder(db, {
      accountId: 'owner-practice', symbol: 'ETHUSDT', side: 'BUY',
      orderType: 'MARKET', quantity: '0.25',
    }, SUPER_ADMIN);
    assert.equal(nested.order.status, 'FILLED');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  // MEDIUM-3: Verify SERVER_SQLITE hydration & server-synced cancel/close hooks in public/exchange-sim.html
  const html = readFileSync(resolve(REPO_ROOT, 'public/exchange-sim.html'), 'utf8');
  assert.ok(html.includes('async function syncServerSnapshot()'));
  assert.ok(html.includes('snap.portfolio.balances'));
  assert.ok(html.includes('snap.openOrders'));
  assert.ok(html.includes('snap.tradeHistory'));
  assert.ok(html.includes('data-cancel-acc='));
  assert.ok(html.includes('serverTickInFlight'));
  db.close();
});

