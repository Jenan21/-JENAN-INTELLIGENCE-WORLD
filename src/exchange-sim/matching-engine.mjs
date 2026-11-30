/* PROPRIETARY AND CONFIDENTIAL: This source code is the exclusive property and trade secret of Jenan PRO. Unauthorized copying, disclosure, or distribution is strictly prohibited. Architecture by Khaled (Abu Abdullah). */
/**
 * JENAN TRADING («جنان تداول») — Sovereign Exchange Training Simulator & Matching Engine.
 *
 * Strictly `PAPER_TRAINING_ONLY`:
 *   - Zero real exchange network calls, zero wallet private keys, zero real funds.
 *   - Exact arbitrary-precision `decimal.js` arithmetic (34 digits, ROUND_HALF_EVEN).
 *   - Durable SQLite schema (`ensureExchangeSimSchema`) with ZERO automatic seed rows.
 *   - Zero-PII enforcement (`assertSovereignSanitizedPayload`) + `SUPER_ADMIN` RBAC on all mutations.
 */
import { createHash, randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';

const D = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });
const ZERO = new D(0);
const ONE = new D(1);
const HUNDRED = new D(100);
const TEN_THOUSAND = new D(10_000);

const get = (db, sql, ...params) => db.prepare(sql).get(...params);
const all = (db, sql, ...params) => db.prepare(sql).all(...params);
const run = (db, sql, ...params) => db.prepare(sql).run(...params);
const nowIso = () => new Date().toISOString();

let savepointSeq = 0;

function withTransaction(db, work) {
  savepointSeq += 1;
  const spName = `exsim_sp_${savepointSeq}`;
  db.exec(`SAVEPOINT ${spName}`);
  try {
    const result = work();
    db.exec(`RELEASE SAVEPOINT ${spName}`);
    return result;
  } catch (err) {
    try {
      db.exec(`ROLLBACK TO SAVEPOINT ${spName}`);
      db.exec(`RELEASE SAVEPOINT ${spName}`);
    } catch { /* ignore rollback error */ }
    throw err;
  }
}

function dec(value, label = 'value') {
  if (value instanceof D) {
    if (!value.isFinite()) throw new DomainError(`Invalid finite decimal for ${label}`, 400);
    return value;
  }
  if (value === null || value === undefined || value === '') {
    throw new DomainError(`Missing decimal for ${label}`, 400);
  }
  try {
    const parsed = new D(String(value).trim());
    if (!parsed.isFinite()) throw new DomainError(`Invalid decimal for ${label}`, 400);
    return parsed;
  } catch (err) {
    if (err instanceof DomainError) throw err;
    throw new DomainError(`Invalid decimal for ${label}`, 400);
  }
}

function formatPrecise(value, minDp = 2, maxDp = 8) {
  const d = dec(value, 'amount');
  const fixed = d.toFixed(maxDp);
  if (maxDp <= minDp) return fixed;
  const [intPart, fracPart = ''] = fixed.split('.');
  let trimmed = fracPart.replace(/0+$/, '');
  if (trimmed.length < minDp) trimmed = trimmed.padEnd(minDp, '0');
  return trimmed.length > 0 ? `${intPart}.${trimmed}` : intPart;
}

function formatPrice(value, priceDecimals = 4) {
  return dec(value, 'price').toFixed(priceDecimals);
}

function formatQty(value, qtyDecimals = 6) {
  return formatPrecise(value, 0, qtyDecimals);
}

function requireSuperAdmin(actor) {
  const actorId = typeof actor?.id === 'string' && actor.id.trim()
    ? actor.id.trim()
    : (typeof actor?.userId === 'string' && actor.userId.trim() ? actor.userId.trim() : '');
  if (!actor || actor.role !== 'SUPER_ADMIN' || !actorId) {
    throw new DomainError('SUPER_ADMIN authorization required for Exchange Training Simulator mutation', 403);
  }
  return actorId;
}

function hashSeed(input) {
  const hex = createHash('sha256').update(String(input)).digest('hex').slice(0, 8);
  return parseInt(hex, 16) >>> 0;
}

function createPrng(seed) {
  let state = (typeof seed === 'number' ? (seed >>> 0) : hashSeed(seed)) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deepFreeze(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object' && !Object.isFrozen(val)) deepFreeze(val);
  }
  return obj;
}

export const EXCHANGE_SIM_BRANDING = Object.freeze({
  nameAr: 'جنان تداول',
  nameEn: 'JENAN TRADING',
  engineCode: 'Jenan ApexSim',
  bannerAr: 'محاكي جنان الاحترافي للتداول التدريبي — Jenan ApexSim — بيئة محاكاة وتدريب 100% بلا أموال حقيقية',
  mode: 'PAPER_TRAINING_ONLY',
  realMoneyEnabled: false,
  externalExchangeCallsEnabled: false,
});

export const EXCHANGE_SIM_FEE_SCHEDULE = Object.freeze({
  makerFeeRate: '0.001',
  takerFeeRate: '0.001',
  makerBps: 10,
  takerBps: 10,
  feeAsset: 'USDT',
});

export const EXCHANGE_SIM_ORDER_TYPES = Object.freeze([
  Object.freeze({ code: 'MARKET', labelAr: 'أمر سوق فوري', labelEn: 'Market', descriptionAr: 'تنفيذ فوري عبر عمق دفتر الأوامر مع احتساب الانزلاق السعري ورسوم Taker.' }),
  Object.freeze({ code: 'LIMIT', labelAr: 'أمر محدد السعر', labelEn: 'Limit', descriptionAr: 'تنفيذ بسعر محدد أو أفضل مع دعم سياسات GTC وIOC وFOK وPOST_ONLY.' }),
  Object.freeze({ code: 'STOP_LIMIT', labelAr: 'إيقاف محدد', labelEn: 'Stop-Limit', descriptionAr: 'أمر مشروط يتفعّل فور ملامسة سعر الإيقاف ثم يوضع كأمر محدد.' }),
  Object.freeze({ code: 'OCO', labelAr: 'أمر مزدوج OCO', labelEn: 'One-Cancels-the-Other', descriptionAr: 'يربط هدف جني الربح مع وقف الخسارة؛ تنفيذ أحدهما يلغي الآخر تلقائيًا.' }),
  Object.freeze({ code: 'TRAILING_STOP', labelAr: 'وقف متحرك', labelEn: 'Trailing Stop', descriptionAr: 'يتتبع القمة الصاعدة تلقائيًا ويغلق الصفقة عند ارتداد السعر بنسبة التراجع المحددة.' }),
]);

export const EXCHANGE_SIM_TIME_IN_FORCE = Object.freeze(['GTC', 'IOC', 'FOK', 'POST_ONLY']);
export const EXCHANGE_SIM_TIMEFRAMES = Object.freeze(['1m', '5m', '15m', '1h', '4h', '1d']);

const TIMEFRAME_MS = Object.freeze({
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
});

const TIMEFRAME_HISTORY_COUNTS = Object.freeze({
  '1m': 60,
  '5m': 60,
  '15m': 60,
  '1h': 60,
  '4h': 30,
  '1d': 30,
});

export const EXCHANGE_SIM_ZONES = Object.freeze([
  Object.freeze({ key: 'SPOT', labelAr: 'السوق الفوري (Spot)', labelEn: 'Spot Majors', count: 20 }),
  Object.freeze({ key: 'ALPHA', labelAr: 'منطقة ألفا (Alpha)', labelEn: 'Alpha Zone', count: 10 }),
  Object.freeze({ key: 'NEW_LAUNCH', labelAr: 'إدراجات جديدة', labelEn: 'New Launches', count: 6 }),
  Object.freeze({ key: 'BREAKOUT_RADAR', labelAr: 'رادار الاختراق', labelEn: 'Breakout Radar', count: 6 }),
]);

export const EXCHANGE_SIM_SCENARIOS = Object.freeze([
  Object.freeze({
    key: 'NEW_GEM_LAUNCH',
    labelAr: 'إطلاق مشروع قوي جديد',
    labelEn: 'New Gem Launch',
    defaultSymbol: 'VERAUSDT',
    descriptionAr: 'تفعيل إطلاق عملة جديدة ذات عقد نظيف وسيولة مقفلة ومشروع حي وحجم شراء عضوي متصاعد.',
  }),
  Object.freeze({
    key: 'RUG_PULL_HONEYPOT_TRAP',
    labelAr: 'فخ نصّاب (Honeypot / Rug)',
    labelEn: 'Rug Pull & Honeypot Trap',
    defaultSymbol: 'TRAPXUSDT',
    descriptionAr: 'إطلاق عملة فخ بعقد Honeypot أو سيولة غير مقفلة وضخ وهمي لاختبار فيتو درع المخاطر.',
  }),
  Object.freeze({
    key: 'ALPHA_LISTING_AND_GRADUATION',
    labelAr: 'إدراج وترقية Alpha',
    labelEn: 'Alpha Listing & Graduation',
    defaultSymbol: 'AIGEMUSDT',
    descriptionAr: 'صعود عملة Alpha ثم تراجع صحي متبوع بموجة تدرّج عالية نحو العقود والسوق الفوري.',
  }),
  Object.freeze({
    key: 'FIRST_GREEN_BREAKOUT_IGNITION',
    labelAr: 'أول شمعة اختراق خضراء',
    labelEn: 'First Green Breakout Ignition',
    defaultSymbol: 'IGNITEUSDT',
    descriptionAr: 'انفجار شمعة اختراق خضراء نظيفة بحجم يفوق 4.5x خارج نطاق بولينجر المضغوط مع CVD إيجابي.',
  }),
  Object.freeze({
    key: 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE',
    labelAr: 'صعود خاطف ثم انهيار (Pump & Dump)',
    labelEn: 'Pump & Dump Blowoff Collapse',
    defaultSymbol: 'SURGEUSDT',
    descriptionAr: 'موجة صعود حادة تليها قمة تصريف بذيل علوي >50% ثم هبوط عنيف لاختبار الانسحاب المبكر.',
  }),
  Object.freeze({
    key: 'BTC_FLASH_CRASH',
    labelAr: 'هبوط بيتكوين المفاجئ (-7.5%)',
    labelEn: 'BTC Flash Crash (-7.5%)',
    defaultSymbol: 'BTCUSDT',
    descriptionAr: 'انهيار فوري لـ BTCUSDT بنسبة -7.5% يسحب العملات المرتبطة لاختبار وقف الخسارة وقواطع الأمان.',
  }),
]);

export const EXCHANGE_SIM_DEFAULT_SQUADS = Object.freeze([
  Object.freeze({ accountId: 'squad-new-gem-hunters', squadKey: 'NEW_GEM_HUNTERS', label: 'فرقة قناصي الإدراجات الجديدة', allocationPct: '20' }),
  Object.freeze({ accountId: 'squad-alpha-graduators', squadKey: 'ALPHA_GRADUATORS', label: 'فرقة ألفا والتدرّج المبكر', allocationPct: '25' }),
  Object.freeze({ accountId: 'squad-first-green-breakout', squadKey: 'FIRST_GREEN_BREAKOUT', label: 'فرقة أول شمعة خضراء', allocationPct: '25' }),
  Object.freeze({ accountId: 'squad-hit-and-run-momentum', squadKey: 'HIT_AND_RUN_MOMENTUM', label: 'فرقة اضرب واهرب السريعة', allocationPct: '15' }),
  Object.freeze({ accountId: 'squad-macro-spot-shield', squadKey: 'MACRO_SPOT_SHIELD', label: 'فرقة التوازن ودرع المخاطر', allocationPct: '15' }),
]);

function makeSpot(symbol, baseAsset, chain, initPrice, priceDecimals, qtyDecimals, liquidityUsd, spreadBps, volatilityBps, btcBeta, narrative) {
  return {
    symbol,
    baseAsset,
    quoteAsset: 'USDT',
    zone: 'SPOT',
    chain,
    initPrice,
    priceDecimals,
    qtyDecimals,
    liquidityUsd,
    spreadBps,
    volatilityBps,
    btcBeta,
    narrative,
    contractProfile: {
      honeypot: false,
      mintable: false,
      lpLockedPct: 100,
      top10HoldersPct: 14,
      insiderBundlePct: 0,
      sellTaxPct: 0,
      buyTaxPct: 0,
      audited: true,
      liveProduct: true,
      verifiedTeam: true,
      fundamentalScore: 95,
      riskVerdict: 'CLEAN',
    },
  };
}

function makeAlpha(symbol, baseAsset, chain, initPrice, priceDecimals, qtyDecimals, liquidityUsd, spreadBps, volatilityBps, btcBeta, extra) {
  return {
    symbol,
    baseAsset,
    quoteAsset: 'USDT',
    zone: 'ALPHA',
    chain,
    initPrice,
    priceDecimals,
    qtyDecimals,
    liquidityUsd,
    spreadBps,
    volatilityBps,
    btcBeta,
    listingStage: extra.listingStage,
    graduationScore: extra.graduationScore,
    holdersCount: extra.holdersCount,
    volume48hRetentionPct: extra.volume48hRetentionPct,
    narrative: extra.narrative,
    unlockNextDays: extra.unlockNextDays,
    unlockCliffPct: extra.unlockCliffPct,
    contractProfile: {
      honeypot: false,
      mintable: false,
      lpLockedPct: extra.lpLockedPct ?? 92,
      top10HoldersPct: extra.top10HoldersPct ?? 21,
      insiderBundlePct: extra.insiderBundlePct ?? 7,
      sellTaxPct: 0,
      buyTaxPct: 0,
      audited: true,
      liveProduct: true,
      verifiedTeam: true,
      fundamentalScore: extra.fundamentalScore ?? 84,
      riskVerdict: 'ALPHA_VERIFIED',
    },
  };
}

function makeNewLaunch(symbol, baseAsset, chain, initPrice, priceDecimals, qtyDecimals, liquidityUsd, spreadBps, volatilityBps, btcBeta, extra) {
  return {
    symbol,
    baseAsset,
    quoteAsset: 'USDT',
    zone: 'NEW_LAUNCH',
    chain,
    initPrice,
    priceDecimals,
    qtyDecimals,
    liquidityUsd,
    spreadBps,
    volatilityBps,
    btcBeta,
    narrative: extra.narrative,
    launchAgeHours: extra.launchAgeHours,
    isTrapCoin: Boolean(extra.isTrapCoin),
    trapType: extra.trapType ?? null,
    contractProfile: extra.contractProfile,
  };
}

function makeBreakout(symbol, baseAsset, chain, initPrice, priceDecimals, qtyDecimals, liquidityUsd, spreadBps, volatilityBps, btcBeta, extra) {
  return {
    symbol,
    baseAsset,
    quoteAsset: 'USDT',
    zone: 'BREAKOUT_RADAR',
    chain,
    initPrice,
    priceDecimals,
    qtyDecimals,
    liquidityUsd,
    spreadBps,
    volatilityBps,
    btcBeta,
    narrative: extra.narrative,
    bollingerSqueeze: true,
    squeezeScore: extra.squeezeScore,
    breakoutResistance: extra.breakoutResistance,
    contractProfile: {
      honeypot: false,
      mintable: false,
      lpLockedPct: 95,
      top10HoldersPct: 18,
      insiderBundlePct: 5,
      sellTaxPct: 0,
      buyTaxPct: 0,
      audited: true,
      liveProduct: true,
      verifiedTeam: true,
      fundamentalScore: 86,
      riskVerdict: 'CLEAN',
    },
  };
}

export const EXCHANGE_SIM_MARKETS = deepFreeze([
  // === ZONE 1: SPOT (20 Majors & High-Liquidity Altcoins) ===
  makeSpot('BTCUSDT', 'BTC', 'Bitcoin', '94250.00', 2, 6, '185000000', '1.2', '48', '1.00', 'Digital Gold & Macro Anchor'),
  makeSpot('ETHUSDT', 'ETH', 'Ethereum', '3420.50', 2, 5, '98000000', '1.5', '62', '1.12', 'Smart Contract Layer-1'),
  makeSpot('BNBUSDT', 'BNB', 'BSC', '648.40', 2, 4, '54000000', '1.8', '55', '0.96', 'Exchange Ecosystem L1'),
  makeSpot('SOLUSDT', 'SOL', 'Solana', '228.80', 2, 4, '76000000', '1.8', '78', '1.28', 'High-Throughput Consumer Chain'),
  makeSpot('XRPUSDT', 'XRP', 'XRPL', '1.4820', 4, 2, '62000000', '2.1', '72', '1.08', 'Cross-Border Settlement'),
  makeSpot('ADAUSDT', 'ADA', 'Cardano', '0.9650', 4, 2, '38000000', '2.4', '74', '1.15', 'Peer-Reviewed Proof-of-Stake'),
  makeSpot('AVAXUSDT', 'AVAX', 'Avalanche', '42.65', 2, 4, '34000000', '2.5', '82', '1.24', 'Institutional Subnets L1'),
  makeSpot('LINKUSDT', 'LINK', 'Ethereum', '18.74', 2, 3, '41000000', '2.2', '76', '1.18', 'Decentralized Oracle & CCIP'),
  makeSpot('SUIUSDT', 'SUI', 'Sui', '3.6200', 4, 2, '45000000', '2.4', '92', '1.32', 'Move-Based Parallel Execution'),
  makeSpot('TONUSDT', 'TON', 'TON', '6.1850', 4, 2, '31000000', '2.6', '70', '1.05', 'Messaging Super-App Network'),
  makeSpot('DOGEUSDT', 'DOGE', 'Dogecoin', '0.38420', 5, 1, '68000000', '2.2', '98', '1.35', 'Liquidity Leader Meme Asset'),
  makeSpot('NEARUSDT', 'NEAR', 'NEAR', '6.420', 3, 2, '27000000', '2.8', '88', '1.26', 'Chain Abstraction & AI L1'),
  makeSpot('ARBUSDT', 'ARB', 'Arbitrum', '0.9140', 4, 2, '29000000', '2.6', '85', '1.22', 'Ethereum Optimistic Rollup'),
  makeSpot('OPUSDT', 'OP', 'Optimism', '2.185', 3, 2, '25000000', '2.8', '86', '1.24', 'Superchain Rollup Stack'),
  makeSpot('INJUSDT', 'INJ', 'Injective', '28.40', 2, 3, '22000000', '3.0', '94', '1.30', 'On-Chain Orderbook DeFi L1'),
  makeSpot('RENDERUSDT', 'RENDER', 'Solana', '8.260', 3, 2, '24000000', '3.0', '96', '1.34', 'Decentralized GPU Rendering'),
  makeSpot('FETUSDT', 'FET', 'Ethereum', '1.6850', 4, 2, '26000000', '3.1', '98', '1.36', 'Autonomous AI Agent Alliance'),
  makeSpot('ONDOUSDT', 'ONDO', 'Ethereum', '1.1420', 4, 2, '23000000', '3.2', '88', '1.20', 'Tokenized Treasury & RWA'),
  makeSpot('TAOUSDT', 'TAO', 'Bittensor', '548.20', 2, 4, '28000000', '3.4', '104', '1.38', 'Decentralized Machine Intelligence'),
  makeSpot('PENDLEUSDT', 'PENDLE', 'Arbitrum', '5.740', 3, 2, '21000000', '3.2', '92', '1.26', 'Yield Tokenization Protocol'),

  // === ZONE 2: ALPHA (10 Early-Stage Alpha Zone Tokens) ===
  makeAlpha('AIGEMUSDT', 'AIGEM', 'Base', '0.6840', 4, 2, '4200000', '6.5', '138', '1.42', {
    listingStage: 'FUTURES_CANDIDATE', graduationScore: 86, holdersCount: 48200, volume48hRetentionPct: 79,
    narrative: 'Autonomous On-Chain AI Inference', unlockNextDays: 94, unlockCliffPct: 2.5, fundamentalScore: 89,
  }),
  makeAlpha('RWAVLTUSDT', 'RWAVLT', 'Ethereum', '1.8450', 4, 2, '5100000', '5.8', '118', '1.24', {
    listingStage: 'SPOT_GRADUATED', graduationScore: 91, holdersCount: 62400, volume48hRetentionPct: 84,
    narrative: 'Institutional Credit Vaults RWA', unlockNextDays: 140, unlockCliffPct: 1.8, fundamentalScore: 92,
  }),
  makeAlpha('DEPINXUSDT', 'DEPINX', 'Solana', '0.3120', 4, 2, '3400000', '7.2', '145', '1.46', {
    listingStage: 'ALPHA_LISTED', graduationScore: 78, holdersCount: 31800, volume48hRetentionPct: 71,
    narrative: 'Edge Wireless & Sensor DePIN', unlockNextDays: 68, unlockCliffPct: 3.4, fundamentalScore: 83,
  }),
  makeAlpha('SOLAIUSDT', 'SOLAI', 'Solana', '0.1485', 4, 1, '3800000', '7.0', '152', '1.52', {
    listingStage: 'FUTURES_CANDIDATE', graduationScore: 84, holdersCount: 54900, volume48hRetentionPct: 76,
    narrative: 'Solana AI Execution Swarm', unlockNextDays: 112, unlockCliffPct: 2.0, fundamentalScore: 86,
  }),
  makeAlpha('BASEFIUSDT', 'BASEFI', 'Base', '0.8920', 4, 2, '4600000', '6.2', '128', '1.35', {
    listingStage: 'FUTURES_CANDIDATE', graduationScore: 82, holdersCount: 41200, volume48hRetentionPct: 75,
    narrative: 'Base Native Perp & Liquidity Hub', unlockNextDays: 88, unlockCliffPct: 2.9, fundamentalScore: 85,
  }),
  makeAlpha('ZKFLOWUSDT', 'ZKFLOW', 'Ethereum', '0.4760', 4, 2, '3900000', '6.8', '134', '1.38', {
    listingStage: 'ALPHA_LISTED', graduationScore: 79, holdersCount: 29500, volume48hRetentionPct: 72,
    narrative: 'Zero-Knowledge Coprocessor Fabric', unlockNextDays: 125, unlockCliffPct: 2.1, fundamentalScore: 87,
  }),
  makeAlpha('NEURAUSDT', 'NEURA', 'BSC', '0.2240', 4, 1, '3100000', '7.5', '148', '1.44', {
    listingStage: 'ALPHA_LISTED', graduationScore: 76, holdersCount: 36700, volume48hRetentionPct: 68,
    narrative: 'Decentralized Neural Compute Mesh', unlockNextDays: 52, unlockCliffPct: 4.1, fundamentalScore: 81,
  }),
  makeAlpha('QUANTXUSDT', 'QUANTX', 'Base', '1.2680', 4, 2, '4800000', '6.0', '126', '1.30', {
    listingStage: 'SPOT_GRADUATED', graduationScore: 89, holdersCount: 51300, volume48hRetentionPct: 82,
    narrative: 'Post-Quantum Settlement Layer', unlockNextDays: 160, unlockCliffPct: 1.5, fundamentalScore: 90,
  }),
  makeAlpha('OMEGAUSDT', 'OMEGA', 'BSC', '0.5380', 4, 2, '3500000', '7.1', '140', '1.40', {
    listingStage: 'ALPHA_LISTED', graduationScore: 75, holdersCount: 27900, volume48hRetentionPct: 69,
    narrative: 'Omnichain Restaking Coordinator', unlockNextDays: 74, unlockCliffPct: 3.2, fundamentalScore: 82,
  }),
  makeAlpha('NEXALUSDT', 'NEXAL', 'Solana', '0.7640', 4, 2, '4400000', '6.4', '136', '1.41', {
    listingStage: 'FUTURES_CANDIDATE', graduationScore: 85, holdersCount: 44600, volume48hRetentionPct: 78,
    narrative: 'Cross-Chain Intent Clearing Engine', unlockNextDays: 105, unlockCliffPct: 2.3, fundamentalScore: 88,
  }),

  // === ZONE 3: NEW_LAUNCH (4 Strong Fundamental Gems + 2 Realistic Trap/Rug Coins) ===
  makeNewLaunch('VERAUSDT', 'VERA', 'Base', '0.5420', 4, 2, '3600000', '7.5', '155', '1.45', {
    narrative: 'Verifiable AI Provenance Protocol — Live Mainnet',
    launchAgeHours: 14,
    isTrapCoin: false,
    contractProfile: {
      honeypot: false, mintable: false, lpLockedPct: 96, top10HoldersPct: 17,
      insiderBundlePct: 6, sellTaxPct: 0, buyTaxPct: 0, audited: true,
      liveProduct: true, verifiedTeam: true, fundamentalScore: 91, riskVerdict: 'CLEAN_GEM',
    },
  }),
  makeNewLaunch('KINETUSDT', 'KINET', 'Solana', '0.2890', 4, 2, '2950000', '8.0', '162', '1.48', {
    narrative: 'Low-Latency On-Chain Order Router',
    launchAgeHours: 22,
    isTrapCoin: false,
    contractProfile: {
      honeypot: false, mintable: false, lpLockedPct: 94, top10HoldersPct: 19,
      insiderBundlePct: 8, sellTaxPct: 0, buyTaxPct: 0, audited: true,
      liveProduct: true, verifiedTeam: true, fundamentalScore: 88, riskVerdict: 'CLEAN_GEM',
    },
  }),
  makeNewLaunch('AETHERUSDT', 'AETHER', 'Ethereum', '1.1240', 4, 2, '4100000', '7.0', '148', '1.38', {
    narrative: 'Modular Rollup Data Availability Mesh',
    launchAgeHours: 31,
    isTrapCoin: false,
    contractProfile: {
      honeypot: false, mintable: false, lpLockedPct: 98, top10HoldersPct: 15,
      insiderBundlePct: 4, sellTaxPct: 0, buyTaxPct: 0, audited: true,
      liveProduct: true, verifiedTeam: true, fundamentalScore: 93, riskVerdict: 'CLEAN_GEM',
    },
  }),
  makeNewLaunch('LUMENUSDT', 'LUMEN', 'BSC', '0.3760', 4, 2, '2700000', '8.2', '158', '1.44', {
    narrative: 'Enterprise PayFi Settlement Gateway',
    launchAgeHours: 18,
    isTrapCoin: false,
    contractProfile: {
      honeypot: false, mintable: false, lpLockedPct: 92, top10HoldersPct: 21,
      insiderBundlePct: 9, sellTaxPct: 0, buyTaxPct: 0, audited: true,
      liveProduct: true, verifiedTeam: true, fundamentalScore: 85, riskVerdict: 'CLEAN_GEM',
    },
  }),
  makeNewLaunch('TRAPXUSDT', 'TRAPX', 'BSC', '0.08420', 5, 1, '420000', '34.0', '280', '1.65', {
    narrative: 'SIMULATED HONEYPOT TRAINING TARGET — Do Not Blind-Buy',
    launchAgeHours: 3,
    isTrapCoin: true,
    trapType: 'HONEYPOT_MINTABLE',
    contractProfile: {
      honeypot: true, mintable: true, lpLockedPct: 12, top10HoldersPct: 74,
      insiderBundlePct: 58, sellTaxPct: 99, buyTaxPct: 5, audited: false,
      liveProduct: false, verifiedTeam: false, fundamentalScore: 7, riskVerdict: 'CRITICAL_HONEYPOT_VETO',
    },
  }),
  makeNewLaunch('RUGMEUSDT', 'RUGME', 'Solana', '0.04150', 5, 1, '310000', '42.0', '310', '1.72', {
    narrative: 'SIMULATED UNLOCKED-LP INSIDER RUG TARGET — Risk Shield Drill',
    launchAgeHours: 5,
    isTrapCoin: true,
    trapType: 'UNLOCKED_LP_INSIDER_RUG',
    contractProfile: {
      honeypot: false, mintable: true, lpLockedPct: 0, top10HoldersPct: 81,
      insiderBundlePct: 65, sellTaxPct: 25, buyTaxPct: 8, audited: false,
      liveProduct: false, verifiedTeam: false, fundamentalScore: 9, riskVerdict: 'CRITICAL_RUG_VETO',
    },
  }),

  // === ZONE 4: BREAKOUT_RADAR (6 Volatility-Squeeze Watchlist Coins) ===
  makeBreakout('PULSEUSDT', 'PULSE', 'Solana', '0.6180', 4, 2, '5400000', '5.2', '42', '1.30', {
    narrative: 'Tight Bollinger Squeeze — Institutional Accumulation', squeezeScore: 91, breakoutResistance: '0.6300',
  }),
  makeBreakout('IGNITEUSDT', 'IGNITE', 'Base', '0.4210', 4, 2, '6100000', '4.8', '38', '1.32', {
    narrative: 'Coiled Base Compression Ready for First Green Candle', squeezeScore: 95, breakoutResistance: '0.4290',
  }),
  makeBreakout('SURGEUSDT', 'SURGE', 'Ethereum', '1.3450', 4, 2, '5800000', '5.0', '44', '1.36', {
    narrative: 'High-Beta Momentum Coil — Breakout & Blowoff Drill', squeezeScore: 89, breakoutResistance: '1.3720',
  }),
  makeBreakout('VORTXUSDT', 'VORTX', 'Arbitrum', '0.8640', 4, 2, '4900000', '5.4', '41', '1.28', {
    narrative: 'Descending Wedge Apex Compression', squeezeScore: 88, breakoutResistance: '0.8810',
  }),
  makeBreakout('SPARKUSDT', 'SPARK', 'BSC', '0.1940', 4, 1, '4300000', '5.8', '45', '1.34', {
    narrative: 'Multi-Session Range Squeeze with Rising CVD', squeezeScore: 86, breakoutResistance: '0.1985',
  }),
  makeBreakout('DRIFTUSDT', 'DRIFT', 'Solana', '1.5280', 4, 2, '6800000', '4.6', '40', '1.29', {
    narrative: 'Perp DEX Volatility Compression Setup', squeezeScore: 92, breakoutResistance: '1.5580',
  }),
]);

const MARKET_META_MAP = new Map(EXCHANGE_SIM_MARKETS.map((m) => [m.symbol, m]));

function getMarketMeta(symbol) {
  const clean = String(symbol ?? '').trim().toUpperCase();
  const meta = MARKET_META_MAP.get(clean);
  if (!meta) throw new DomainError(`Unknown exchange simulator market: ${clean || '(empty)'}`, 404);
  return meta;
}

export function getExchangeSimCatalog() {
  return Object.freeze({
    branding: EXCHANGE_SIM_BRANDING,
    feeSchedule: EXCHANGE_SIM_FEE_SCHEDULE,
    zones: EXCHANGE_SIM_ZONES,
    orderTypes: EXCHANGE_SIM_ORDER_TYPES,
    timeInForce: EXCHANGE_SIM_TIME_IN_FORCE,
    timeframes: EXCHANGE_SIM_TIMEFRAMES,
    scenarios: EXCHANGE_SIM_SCENARIOS,
    defaultSquads: EXCHANGE_SIM_DEFAULT_SQUADS,
    marketsCount: EXCHANGE_SIM_MARKETS.length,
    markets: EXCHANGE_SIM_MARKETS,
  });
}

/**
 * Durable SQLite schema for Jenan Trading Simulator.
 * CONSTITUTIONAL INVARIANT: Creates ONLY tables & indexes — inserts ZERO automatic rows!
 */
export function ensureExchangeSimSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS exsim_accounts (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      owner_type TEXT NOT NULL CHECK(owner_type IN ('OWNER','SQUAD','ROBOT')),
      squad_key TEXT,
      initial_usdt TEXT NOT NULL,
      maker_fee_rate TEXT NOT NULL DEFAULT '0.001',
      taker_fee_rate TEXT NOT NULL DEFAULT '0.001',
      mode TEXT NOT NULL DEFAULT 'PAPER_TRAINING_ONLY' CHECK(mode IN ('PAPER_TRAINING_ONLY')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exsim_balances (
      account_id TEXT NOT NULL,
      asset TEXT NOT NULL,
      free TEXT NOT NULL,
      locked TEXT NOT NULL,
      avg_entry_price TEXT NOT NULL DEFAULT '0',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (account_id, asset),
      FOREIGN KEY (account_id) REFERENCES exsim_accounts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS exsim_markets (
      symbol TEXT PRIMARY KEY,
      base_asset TEXT NOT NULL,
      quote_asset TEXT NOT NULL,
      zone TEXT NOT NULL CHECK(zone IN ('SPOT','ALPHA','NEW_LAUNCH','BREAKOUT_RADAR')),
      chain TEXT NOT NULL,
      last_price TEXT NOT NULL,
      open_24h TEXT NOT NULL,
      high_24h TEXT NOT NULL,
      low_24h TEXT NOT NULL,
      volume_24h_usdt TEXT NOT NULL,
      liquidity_usd TEXT NOT NULL,
      spread_bps TEXT NOT NULL,
      volatility_bps TEXT NOT NULL,
      bid_ask_imbalance TEXT NOT NULL,
      cvd_delta TEXT NOT NULL,
      taker_buy_pct TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'TRADING',
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_exsim_markets_zone ON exsim_markets(zone, symbol);

    CREATE TABLE IF NOT EXISTS exsim_candles (
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL CHECK(timeframe IN ('1m','5m','15m','1h','4h','1d')),
      open_time INTEGER NOT NULL,
      open TEXT NOT NULL,
      high TEXT NOT NULL,
      low TEXT NOT NULL,
      close TEXT NOT NULL,
      volume_base TEXT NOT NULL,
      volume_quote TEXT NOT NULL,
      taker_buy_quote TEXT NOT NULL,
      PRIMARY KEY (symbol, timeframe, open_time),
      FOREIGN KEY (symbol) REFERENCES exsim_markets(symbol) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_exsim_candles_lookup ON exsim_candles(symbol, timeframe, open_time DESC);

    CREATE TABLE IF NOT EXISTS exsim_orders (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      symbol TEXT NOT NULL,
      side TEXT NOT NULL CHECK(side IN ('BUY','SELL')),
      order_type TEXT NOT NULL CHECK(order_type IN ('MARKET','LIMIT','STOP_LIMIT','OCO','TRAILING_STOP')),
      time_in_force TEXT NOT NULL CHECK(time_in_force IN ('GTC','IOC','FOK','POST_ONLY')),
      quantity TEXT NOT NULL,
      filled_qty TEXT NOT NULL DEFAULT '0',
      limit_price TEXT,
      stop_price TEXT,
      oco_group_id TEXT,
      trailing_callback_pct TEXT,
      peak_price TEXT,
      avg_fill_price TEXT,
      fee_usdt TEXT NOT NULL DEFAULT '0',
      slippage_bps TEXT NOT NULL DEFAULT '0',
      status TEXT NOT NULL CHECK(status IN ('NEW','PARTIALLY_FILLED','FILLED','CANCELED','EXPIRED','REJECTED')),
      strategy_tag TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (account_id) REFERENCES exsim_accounts(id) ON DELETE CASCADE,
      FOREIGN KEY (symbol) REFERENCES exsim_markets(symbol) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_exsim_orders_account_status ON exsim_orders(account_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_exsim_orders_symbol_status ON exsim_orders(symbol, status);
    CREATE INDEX IF NOT EXISTS idx_exsim_orders_oco ON exsim_orders(oco_group_id);

    CREATE TABLE IF NOT EXISTS exsim_trades (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      symbol TEXT NOT NULL,
      side TEXT NOT NULL CHECK(side IN ('BUY','SELL')),
      price TEXT NOT NULL,
      quantity TEXT NOT NULL,
      quote_qty TEXT NOT NULL,
      fee_usdt TEXT NOT NULL,
      fee_asset TEXT NOT NULL DEFAULT 'USDT',
      liquidity_role TEXT NOT NULL CHECK(liquidity_role IN ('MAKER','TAKER')),
      realized_pnl_usdt TEXT NOT NULL DEFAULT '0',
      executed_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES exsim_orders(id) ON DELETE CASCADE,
      FOREIGN KEY (account_id) REFERENCES exsim_accounts(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_exsim_trades_account ON exsim_trades(account_id, executed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_exsim_trades_symbol ON exsim_trades(symbol, executed_at DESC);

    CREATE TABLE IF NOT EXISTS exsim_events_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_exsim_audit_created ON exsim_events_audit(created_at DESC);
  `);
}

function recordSimAudit(db, actorId, action, entityId, metadata = {}) {
  run(
    db,
    `INSERT INTO exsim_events_audit (id, actor_id, action, entity_id, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    randomUUID(),
    actorId,
    action,
    entityId,
    JSON.stringify(metadata ?? {}),
    nowIso(),
  );
}

function parseJsonSafe(raw, fallback = {}) {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function getMarketRow(db, symbol) {
  const clean = String(symbol ?? '').trim().toUpperCase();
  const row = get(db, 'SELECT * FROM exsim_markets WHERE symbol = ?', clean);
  if (!row) throw new DomainError(`Market ${clean || '(empty)'} is not initialized in simulator`, 404);
  return row;
}

function getAccountRow(db, accountId) {
  const clean = String(accountId ?? '').trim();
  const row = get(db, 'SELECT * FROM exsim_accounts WHERE id = ?', clean);
  if (!row) throw new DomainError(`Simulator account ${clean || '(empty)'} not found`, 404);
  return row;
}

function ensureBalanceRow(db, accountId, asset) {
  let bal = get(db, 'SELECT * FROM exsim_balances WHERE account_id = ? AND asset = ?', accountId, asset);
  if (!bal) {
    const ts = nowIso();
    run(
      db,
      `INSERT INTO exsim_balances (account_id, asset, free, locked, avg_entry_price, updated_at)
       VALUES (?, ?, '0.00', '0.00', '0', ?)`,
      accountId,
      asset,
      ts,
    );
    bal = get(db, 'SELECT * FROM exsim_balances WHERE account_id = ? AND asset = ?', accountId, asset);
  }
  return bal;
}

function updateBalanceRow(db, accountId, asset, freeDec, lockedDec, avgEntryDec) {
  const safeFree = freeDec.lt(ZERO) && freeDec.abs().lte(new D('0.00000001')) ? ZERO : freeDec;
  const safeLocked = lockedDec.lt(ZERO) && lockedDec.abs().lte(new D('0.00000001')) ? ZERO : lockedDec;
  if (safeFree.lt(ZERO) || safeLocked.lt(ZERO)) {
    throw new DomainError(`Balance integrity violation for ${asset} on ${accountId}`, 409);
  }
  const minDp = asset === 'USDT' ? 2 : 0;
  const avgStr = avgEntryDec.lte(ZERO) ? '0' : formatPrecise(avgEntryDec, 2, 8);
  run(
    db,
    `UPDATE exsim_balances SET free = ?, locked = ?, avg_entry_price = ?, updated_at = ?
     WHERE account_id = ? AND asset = ?`,
    formatPrecise(safeFree, minDp, 8),
    formatPrecise(safeLocked, minDp, 8),
    avgStr,
    nowIso(),
    accountId,
    asset,
  );
}

function generateSeriesCandles(market, timeframe, count, endOpenTimeMs, rng) {
  const stepMs = TIMEFRAME_MS[timeframe];
  const targetClose = dec(market.initPrice, 'initPrice');
  const baseVolBps = dec(market.volatilityBps, 'volatilityBps');
  // Scale per-candle volatility by sqrt(timeframe / 5m), and compress tightly for BREAKOUT_RADAR.
  const tfScale = Math.sqrt(stepMs / TIMEFRAME_MS['5m']);
  const squeezeFactor = market.zone === 'BREAKOUT_RADAR' ? 0.34 : 1.0;
  const stepSigma = baseVolBps.div(TEN_THOUSAND).mul(tfScale).mul(squeezeFactor);

  // Build backwards path so the final candle cleanly closes at market.initPrice.
  const closes = new Array(count);
  closes[count - 1] = targetClose;
  for (let i = count - 2; i >= 0; i -= 1) {
    // Tighten last 18 candles on BREAKOUT_RADAR to form a textbook Bollinger Squeeze
    const localCompression = (market.zone === 'BREAKOUT_RADAR' && i >= count - 20) ? 0.45 : 1.0;
    const z = (rng() + rng() + rng() - 1.5) * 0.9;
    const ret = stepSigma.mul(z).mul(localCompression);
    const prev = closes[i + 1].div(ONE.plus(ret));
    const minPrice = new D(10).pow(-market.priceDecimals);
    closes[i] = prev.lt(minPrice) ? minPrice : prev;
  }

  const baseHourlyQuoteVol = dec(market.liquidityUsd).mul(market.zone === 'SPOT' ? '0.65' : '0.32');
  const tfVolQuote = baseHourlyQuoteVol.mul(stepMs / TIMEFRAME_MS['1h']);
  const candles = [];

  for (let i = 0; i < count; i += 1) {
    const openTime = endOpenTimeMs - (count - 1 - i) * stepMs;
    const open = i === 0 ? closes[0].mul(ONE.plus(stepSigma.mul((rng() - 0.5) * 0.4))) : closes[i - 1];
    const close = closes[i];
    const bodyHigh = Decimal.max(open, close);
    const bodyLow = Decimal.min(open, close);
    const wickScale = (market.zone === 'BREAKOUT_RADAR' && i >= count - 20) ? 0.28 : 0.65;
    const upperWick = bodyHigh.mul(stepSigma.mul(rng() * wickScale));
    const lowerWick = bodyLow.mul(stepSigma.mul(rng() * wickScale));
    const high = bodyHigh.plus(upperWick);
    const minTick = new D(10).pow(-market.priceDecimals);
    const lowRaw = bodyLow.minus(lowerWick);
    const low = lowRaw.lt(minTick) ? minTick : lowRaw;

    const volNoise = new D('0.65').plus(new D(rng()).mul('0.75'));
    const volumeQuote = tfVolQuote.mul(volNoise);
    const mid = high.plus(low).div(2);
    const volumeBase = mid.gt(ZERO) ? volumeQuote.div(mid) : ZERO;
    const takerRatio = close.gte(open)
      ? new D('0.51').plus(new D(rng()).mul('0.14'))
      : new D('0.35').plus(new D(rng()).mul('0.14'));
    const takerBuyQuote = volumeQuote.mul(takerRatio);

    candles.push({
      openTime,
      open: formatPrice(open, market.priceDecimals),
      high: formatPrice(high, market.priceDecimals),
      low: formatPrice(low, market.priceDecimals),
      close: formatPrice(close, market.priceDecimals),
      volumeBase: formatPrecise(volumeBase, 2, 6),
      volumeQuote: formatPrecise(volumeQuote, 2, 4),
      takerBuyQuote: formatPrecise(takerBuyQuote, 2, 4),
    });
  }
  return candles;
}

/**
 * Idempotently initializes the 42 exchange markets, historical multi-timeframe candles,
 * Owner practice account (`owner-practice`, default `'100000.00'` USDT), and optional 5 Sniper Squad accounts.
 */
export function initializeExchangeSimEnvironment(db, input = {}, actor) {
  const actorId = requireSuperAdmin(actor);
  assertSovereignSanitizedPayload(input, { context: 'exchange-sim.initialize' });
  ensureExchangeSimSchema(db);

  const ownerInitialUsdt = formatPrecise(dec(input?.ownerInitialUsdt ?? '100000.00', 'ownerInitialUsdt'), 2, 8);
  const squadInitialUsdt = formatPrecise(dec(input?.squadInitialUsdt ?? '20000.00', 'squadInitialUsdt'), 2, 8);
  if (dec(ownerInitialUsdt).lte(ZERO) || dec(squadInitialUsdt).lte(ZERO)) {
    throw new DomainError('Initial training capital must be positive', 400);
  }
  const includeSquadAccounts = input?.includeSquadAccounts !== false;
  const seed = input?.seed ?? 20261130;

  return withTransaction(db, () => {
    const existingMarkets = get(db, 'SELECT COUNT(*) AS n FROM exsim_markets').n;
    const alreadyInitialized = existingMarkets >= EXCHANGE_SIM_MARKETS.length;
    const ts = nowIso();
    const anchorNowMs = Math.floor(Date.now() / 60_000) * 60_000;

    const insertMarketStmt = db.prepare(`
      INSERT OR IGNORE INTO exsim_markets (
        symbol, base_asset, quote_asset, zone, chain,
        last_price, open_24h, high_24h, low_24h, volume_24h_usdt,
        liquidity_usd, spread_bps, volatility_bps, bid_ask_imbalance,
        cvd_delta, taker_buy_pct, metadata_json, status, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'TRADING', ?)
    `);

    const insertCandleStmt = db.prepare(`
      INSERT OR IGNORE INTO exsim_candles (
        symbol, timeframe, open_time, open, high, low, close,
        volume_base, volume_quote, taker_buy_quote
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let insertedMarkets = 0;
    let insertedCandles = 0;

    for (const market of EXCHANGE_SIM_MARKETS) {
      const exists = get(db, 'SELECT symbol FROM exsim_markets WHERE symbol = ?', market.symbol);
      if (exists) continue;

      const rng = createPrng(`${seed}:${market.symbol}`);
      const tfCandles = {};
      for (const tf of EXCHANGE_SIM_TIMEFRAMES) {
        const tfStep = TIMEFRAME_MS[tf];
        const alignedEnd = Math.floor(anchorNowMs / tfStep) * tfStep;
        tfCandles[tf] = generateSeriesCandles(market, tf, TIMEFRAME_HISTORY_COUNTS[tf], alignedEnd, rng);
      }

      const last24h = tfCandles['1h'].slice(-24);
      const open24h = last24h[0]?.open ?? market.initPrice;
      let high24h = dec(market.initPrice);
      let low24h = dec(market.initPrice);
      let vol24h = ZERO;
      let buy24h = ZERO;
      for (const c of last24h) {
        high24h = Decimal.max(high24h, dec(c.high));
        low24h = Decimal.min(low24h, dec(c.low));
        vol24h = vol24h.plus(dec(c.volumeQuote));
        buy24h = buy24h.plus(dec(c.takerBuyQuote));
      }
      const takerBuyPct = vol24h.gt(ZERO) ? buy24h.div(vol24h).mul(HUNDRED) : new D('50.00');
      const cvdDelta = buy24h.mul(2).minus(vol24h);
      const imbalance = takerBuyPct.minus(50).div(100).mul(1.2);
      const clampedImbalance = Decimal.max(new D('-0.55'), Decimal.min(new D('0.55'), imbalance));

      const metadata = {
        priceDecimals: market.priceDecimals,
        qtyDecimals: market.qtyDecimals,
        btcBeta: market.btcBeta,
        narrative: market.narrative,
        listingStage: market.listingStage ?? null,
        graduationScore: market.graduationScore ?? null,
        holdersCount: market.holdersCount ?? null,
        volume48hRetentionPct: market.volume48hRetentionPct ?? null,
        unlockNextDays: market.unlockNextDays ?? null,
        unlockCliffPct: market.unlockCliffPct ?? null,
        launchAgeHours: market.launchAgeHours ?? null,
        isTrapCoin: Boolean(market.isTrapCoin),
        trapType: market.trapType ?? null,
        bollingerSqueeze: Boolean(market.bollingerSqueeze),
        squeezeScore: market.squeezeScore ?? null,
        breakoutResistance: market.breakoutResistance ?? null,
        contractProfile: market.contractProfile,
        tickCount: 0,
        activeScenario: null,
      };

      insertMarketStmt.run(
        market.symbol,
        market.baseAsset,
        market.quoteAsset,
        market.zone,
        market.chain,
        formatPrice(market.initPrice, market.priceDecimals),
        formatPrice(open24h, market.priceDecimals),
        formatPrice(high24h, market.priceDecimals),
        formatPrice(low24h, market.priceDecimals),
        formatPrecise(vol24h, 2, 2),
        formatPrecise(market.liquidityUsd, 2, 2),
        formatPrecise(market.spreadBps, 1, 4),
        formatPrecise(market.volatilityBps, 1, 4),
        formatPrecise(clampedImbalance, 4, 4),
        formatPrecise(cvdDelta, 2, 2),
        formatPrecise(takerBuyPct, 2, 2),
        JSON.stringify(metadata),
        ts,
      );
      insertedMarkets += 1;

      for (const tf of EXCHANGE_SIM_TIMEFRAMES) {
        for (const c of tfCandles[tf]) {
          insertCandleStmt.run(
            market.symbol, tf, c.openTime,
            c.open, c.high, c.low, c.close,
            c.volumeBase, c.volumeQuote, c.takerBuyQuote,
          );
          insertedCandles += 1;
        }
      }
    }

    // Create default owner-practice account (idempotent)
    const ensureAccountInternal = (accId, label, ownerType, squadKey, initialUsdtStr) => {
      const existsAcc = get(db, 'SELECT id FROM exsim_accounts WHERE id = ?', accId);
      if (existsAcc) return false;
      run(
        db,
        `INSERT INTO exsim_accounts (id, label, owner_type, squad_key, initial_usdt, maker_fee_rate, taker_fee_rate, mode, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'PAPER_TRAINING_ONLY', ?, ?)`,
        accId,
        label,
        ownerType,
        squadKey ?? null,
        initialUsdtStr,
        EXCHANGE_SIM_FEE_SCHEDULE.makerFeeRate,
        EXCHANGE_SIM_FEE_SCHEDULE.takerFeeRate,
        ts,
        ts,
      );
      run(
        db,
        `INSERT INTO exsim_balances (account_id, asset, free, locked, avg_entry_price, updated_at)
         VALUES (?, 'USDT', ?, '0.00', '1.00', ?)`,
        accId,
        initialUsdtStr,
        ts,
      );
      return true;
    };

    ensureAccountInternal('owner-practice', 'محفظة المالك التدريبية الرئيسية', 'OWNER', null, ownerInitialUsdt);
    ensureAccountInternal('demo-tajriba', 'مستخدم: تجربه', 'OWNER', null, '10000.00');
    if (includeSquadAccounts) {
      for (const sq of EXCHANGE_SIM_DEFAULT_SQUADS) {
        ensureAccountInternal(sq.accountId, sq.label, 'SQUAD', sq.squadKey, squadInitialUsdt);
      }
    }

    const totalMarkets = get(db, 'SELECT COUNT(*) AS n FROM exsim_markets').n;
    const totalAccounts = get(db, 'SELECT COUNT(*) AS n FROM exsim_accounts').n;

    recordSimAudit(db, actorId, 'exchange_sim.initialized', 'environment', {
      alreadyInitialized,
      insertedMarkets,
      insertedCandles,
      totalMarkets,
      totalAccounts,
      mode: 'PAPER_TRAINING_ONLY',
    });

    return {
      initialized: true,
      alreadyInitialized,
      mode: 'PAPER_TRAINING_ONLY',
      branding: EXCHANGE_SIM_BRANDING,
      ownerAccountId: 'owner-practice',
      demoAccountId: 'demo-tajriba',
      marketsCount: totalMarkets,
      accountsCount: totalAccounts,
      insertedMarkets,
      insertedCandles,
    };
  });
}

export function createSimAccount(db, input, actor) {
  const actorId = requireSuperAdmin(actor);
  assertSovereignSanitizedPayload(input, { context: 'exchange-sim.createSimAccount' });
  ensureExchangeSimSchema(db);

  const label = typeof input?.label === 'string' && input.label.trim() ? input.label.trim().slice(0, 140) : '';
  if (!label) throw new DomainError('Account label is required', 400);

  const ownerType = input?.ownerType ?? 'OWNER';
  if (!['OWNER', 'SQUAD', 'ROBOT'].includes(ownerType)) {
    throw new DomainError('Invalid ownerType (must be OWNER, SQUAD, or ROBOT)', 400);
  }
  const squadKey = input?.squadKey ? String(input.squadKey).trim().slice(0, 80) : null;
  const initialUsdt = formatPrecise(dec(input?.initialUsdt ?? '50000.00', 'initialUsdt'), 2, 8);
  if (dec(initialUsdt).lte(ZERO)) throw new DomainError('initialUsdt must be positive', 400);

  const makerFeeRate = formatPrecise(dec(input?.makerFeeRate ?? EXCHANGE_SIM_FEE_SCHEDULE.makerFeeRate, 'makerFeeRate'), 3, 6);
  const takerFeeRate = formatPrecise(dec(input?.takerFeeRate ?? EXCHANGE_SIM_FEE_SCHEDULE.takerFeeRate, 'takerFeeRate'), 3, 6);
  if (dec(makerFeeRate).lt(ZERO) || dec(makerFeeRate).gt('0.05') || dec(takerFeeRate).lt(ZERO) || dec(takerFeeRate).gt('0.05')) {
    throw new DomainError('Fee rates must be between 0 and 0.05', 400);
  }

  const accountId = typeof input?.id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(input.id.trim())
    ? input.id.trim()
    : `sim-${randomUUID().slice(0, 12)}`;

  return withTransaction(db, () => {
    const existing = get(db, 'SELECT id FROM exsim_accounts WHERE id = ?', accountId);
    if (existing) throw new DomainError(`Simulator account ${accountId} already exists`, 409);

    const ts = nowIso();
    run(
      db,
      `INSERT INTO exsim_accounts (id, label, owner_type, squad_key, initial_usdt, maker_fee_rate, taker_fee_rate, mode, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PAPER_TRAINING_ONLY', ?, ?)`,
      accountId, label, ownerType, squadKey, initialUsdt, makerFeeRate, takerFeeRate, ts, ts,
    );
    run(
      db,
      `INSERT INTO exsim_balances (account_id, asset, free, locked, avg_entry_price, updated_at)
       VALUES (?, 'USDT', ?, '0.00', '1.00', ?)`,
      accountId, initialUsdt, ts,
    );
    recordSimAudit(db, actorId, 'exchange_sim.account_created', accountId, { ownerType, squadKey, initialUsdt });
    return getAccountPortfolio(db, accountId);
  });
}

export function getAccountPortfolio(db, accountId = 'owner-practice') {
  ensureExchangeSimSchema(db);
  const acc = getAccountRow(db, accountId);
  const balancesRaw = all(db, 'SELECT * FROM exsim_balances WHERE account_id = ? ORDER BY asset ASC', acc.id);
  const marketsByBase = new Map(
    all(db, 'SELECT symbol, base_asset, last_price, zone FROM exsim_markets').map((m) => [m.base_asset, m]),
  );

  let usdtFree = ZERO;
  let usdtLocked = ZERO;
  let assetsValueUsdt = ZERO;
  let totalUnrealizedPnl = ZERO;
  const positions = [];
  const balances = [];

  for (const b of balancesRaw) {
    const free = dec(b.free);
    const locked = dec(b.locked);
    const total = free.plus(locked);
    const avgEntry = dec(b.avg_entry_price);

    if (b.asset === 'USDT') {
      usdtFree = free;
      usdtLocked = locked;
      balances.push({
        asset: 'USDT',
        free: formatPrecise(free, 2, 8),
        locked: formatPrecise(locked, 2, 8),
        total: formatPrecise(total, 2, 8),
        avgEntryPrice: '1.00',
        markPrice: '1.00',
        valueUsdt: formatPrecise(total, 2, 8),
      });
      continue;
    }

    const mkt = marketsByBase.get(b.asset);
    const markPrice = mkt ? dec(mkt.last_price) : ZERO;
    const valueUsdt = total.mul(markPrice);
    const costBasis = total.mul(avgEntry);
    const unrealizedPnl = total.gt(ZERO) ? valueUsdt.minus(costBasis) : ZERO;
    const unrealizedPnlPct = costBasis.gt(ZERO) ? unrealizedPnl.div(costBasis).mul(HUNDRED) : ZERO;

    balances.push({
      asset: b.asset,
      symbol: mkt?.symbol ?? `${b.asset}USDT`,
      free: formatPrecise(free, 0, 8),
      locked: formatPrecise(locked, 0, 8),
      total: formatPrecise(total, 0, 8),
      avgEntryPrice: formatPrecise(avgEntry, 2, 8),
      markPrice: formatPrecise(markPrice, 2, 8),
      valueUsdt: formatPrecise(valueUsdt, 2, 8),
    });

    if (total.gt(ZERO)) {
      assetsValueUsdt = assetsValueUsdt.plus(valueUsdt);
      totalUnrealizedPnl = totalUnrealizedPnl.plus(unrealizedPnl);
      positions.push({
        asset: b.asset,
        symbol: mkt?.symbol ?? `${b.asset}USDT`,
        zone: mkt?.zone ?? 'SPOT',
        free: formatPrecise(free, 0, 8),
        locked: formatPrecise(locked, 0, 8),
        quantity: formatPrecise(total, 0, 8),
        avgEntryPrice: formatPrecise(avgEntry, 2, 8),
        markPrice: formatPrecise(markPrice, 2, 8),
        costBasisUsdt: formatPrecise(costBasis, 2, 8),
        marketValueUsdt: formatPrecise(valueUsdt, 2, 8),
        unrealizedPnlUsdt: formatPrecise(unrealizedPnl, 2, 8),
        unrealizedPnlPct: formatPrecise(unrealizedPnlPct, 2, 2),
      });
    }
  }

  const tradesAgg = all(
    db,
    'SELECT realized_pnl_usdt, fee_usdt FROM exsim_trades WHERE account_id = ?',
    acc.id,
  );
  let totalRealizedPnl = ZERO;
  let totalFeesUsdt = ZERO;
  for (const t of tradesAgg) {
    totalRealizedPnl = totalRealizedPnl.plus(dec(t.realized_pnl_usdt));
    totalFeesUsdt = totalFeesUsdt.plus(dec(t.fee_usdt));
  }

  const usdtTotal = usdtFree.plus(usdtLocked);
  const totalEquityUsdt = usdtTotal.plus(assetsValueUsdt);
  const initialUsdt = dec(acc.initial_usdt);
  const netReturnUsdt = totalEquityUsdt.minus(initialUsdt);
  const netReturnPct = initialUsdt.gt(ZERO) ? netReturnUsdt.div(initialUsdt).mul(HUNDRED) : ZERO;

  const openOrders = all(
    db,
    `SELECT * FROM exsim_orders WHERE account_id = ? AND status IN ('NEW','PARTIALLY_FILLED') ORDER BY created_at DESC`,
    acc.id,
  ).map(formatOrderRow);

  return {
    account: {
      id: acc.id,
      label: acc.label,
      ownerType: acc.owner_type,
      squadKey: acc.squad_key,
      mode: acc.mode,
      initialUsdt: acc.initial_usdt,
      makerFeeRate: acc.maker_fee_rate,
      takerFeeRate: acc.taker_fee_rate,
      createdAt: acc.created_at,
      updatedAt: acc.updated_at,
    },
    usdt: {
      free: formatPrecise(usdtFree, 2, 8),
      locked: formatPrecise(usdtLocked, 2, 8),
      total: formatPrecise(usdtTotal, 2, 8),
    },
    assetsValueUsdt: formatPrecise(assetsValueUsdt, 2, 8),
    totalEquityUsdt: formatPrecise(totalEquityUsdt, 2, 8),
    unrealizedPnlUsdt: formatPrecise(totalUnrealizedPnl, 2, 8),
    realizedPnlUsdt: formatPrecise(totalRealizedPnl, 2, 8),
    totalFeesUsdt: formatPrecise(totalFeesUsdt, 2, 8),
    netReturnUsdt: formatPrecise(netReturnUsdt, 2, 8),
    netReturnPct: formatPrecise(netReturnPct, 2, 2),
    positions,
    balances,
    openOrders,
  };
}

function formatOrderRow(o) {
  return {
    id: o.id,
    accountId: o.account_id,
    symbol: o.symbol,
    side: o.side,
    orderType: o.order_type,
    timeInForce: o.time_in_force,
    quantity: o.quantity,
    filledQty: o.filled_qty,
    remainingQty: formatPrecise(dec(o.quantity).minus(dec(o.filled_qty)), 0, 8),
    limitPrice: o.limit_price,
    stopPrice: o.stop_price,
    ocoGroupId: o.oco_group_id,
    trailingCallbackPct: o.trailing_callback_pct,
    peakPrice: o.peak_price,
    avgFillPrice: o.avg_fill_price,
    feeUsdt: o.fee_usdt,
    slippageBps: o.slippage_bps,
    status: o.status,
    strategyTag: o.strategy_tag,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
  };
}

function formatTradeRow(t) {
  return {
    id: t.id,
    orderId: t.order_id,
    accountId: t.account_id,
    symbol: t.symbol,
    side: t.side,
    price: t.price,
    quantity: t.quantity,
    quoteQty: t.quote_qty,
    feeUsdt: t.fee_usdt,
    feeAsset: t.fee_asset,
    liquidityRole: t.liquidity_role,
    realizedPnlUsdt: t.realized_pnl_usdt,
    executedAt: t.executed_at,
  };
}

/**
 * Deterministic multi-level orderbook derived from live last_price, liquidity_usd,
 * spread_bps, and bid_ask_imbalance.
 */
export function getMarketOrderbook(db, symbol, { levels = 15 } = {}) {
  ensureExchangeSimSchema(db);
  const marketRow = getMarketRow(db, symbol);
  const meta = getMarketMeta(marketRow.symbol);
  const safeLevels = Math.max(1, Math.min(50, Number(levels) || 15));

  const lastPrice = dec(marketRow.last_price);
  const liquidityUsd = dec(marketRow.liquidity_usd);
  const spreadBps = dec(marketRow.spread_bps);
  const imbalance = dec(marketRow.bid_ask_imbalance);
  const tickSize = new D(10).pow(-meta.priceDecimals);

  const halfSpreadRaw = lastPrice.mul(spreadBps).div(20_000);
  const halfSpread = Decimal.max(halfSpreadRaw, tickSize);

  const bestAsk = lastPrice.plus(halfSpread).toDecimalPlaces(meta.priceDecimals, Decimal.ROUND_CEIL);
  let bestBid = lastPrice.minus(halfSpread).toDecimalPlaces(meta.priceDecimals, Decimal.ROUND_FLOOR);
  if (bestBid.gte(bestAsk)) bestBid = bestAsk.minus(tickSize);
  if (bestBid.lte(ZERO)) bestBid = tickSize;

  // Total visible book depth across levels ~= 12% of liquidity_usd per side
  const sideBaseQuote = liquidityUsd.mul('0.12');
  const bidSideWeight = ONE.plus(imbalance.mul('0.45'));
  const askSideWeight = ONE.minus(imbalance.mul('0.45'));

  const asks = [];
  const bids = [];
  let cumAsk = ZERO;
  let cumBid = ZERO;

  const symHash = hashSeed(`${marketRow.symbol}:${marketRow.last_price}`);
  const levelBaseStep = Decimal.max(tickSize, lastPrice.mul(spreadBps).div(TEN_THOUSAND));

  // Level depth distribution weights (sum normalized)
  const rawWeights = [];
  let weightSum = ZERO;
  for (let i = 0; i < safeLevels; i += 1) {
    const wave = 0.72 + 0.56 * Math.abs(Math.sin((symHash % 97) + (i + 1) * 1.37));
    const depthCurve = 0.45 + (i * 0.14); // Deeper levels hold larger institutional walls
    const w = new D((wave * depthCurve).toFixed(6));
    rawWeights.push(w);
    weightSum = weightSum.plus(w);
  }

  let prevAskPrice = bestAsk.minus(tickSize);
  let prevBidPrice = bestBid.plus(tickSize);

  for (let i = 0; i < safeLevels; i += 1) {
    const stepMult = new D(i).mul(ONE.plus(new D(i).mul('0.18')));
    let askPrice = bestAsk.plus(levelBaseStep.mul(stepMult)).toDecimalPlaces(meta.priceDecimals, Decimal.ROUND_CEIL);
    if (askPrice.lte(prevAskPrice)) askPrice = prevAskPrice.plus(tickSize);
    prevAskPrice = askPrice;

    let bidPrice = bestBid.minus(levelBaseStep.mul(stepMult)).toDecimalPlaces(meta.priceDecimals, Decimal.ROUND_FLOOR);
    if (bidPrice.gte(prevBidPrice)) bidPrice = prevBidPrice.minus(tickSize);
    if (bidPrice.lte(ZERO)) bidPrice = tickSize;
    prevBidPrice = bidPrice;

    const share = rawWeights[i].div(weightSum);
    const askQuote = sideBaseQuote.mul(askSideWeight).mul(share);
    const bidQuote = sideBaseQuote.mul(bidSideWeight).mul(share);

    const askQty = askQuote.div(askPrice);
    const bidQty = bidQuote.div(bidPrice);

    cumAsk = cumAsk.plus(askQuote);
    cumBid = cumBid.plus(bidQuote);

    asks.push({
      level: i + 1,
      price: formatPrice(askPrice, meta.priceDecimals),
      qty: formatQty(askQty, meta.qtyDecimals),
      totalQuote: formatPrecise(askQuote, 2, 4),
      cumulativeQuote: formatPrecise(cumAsk, 2, 4),
    });

    bids.push({
      level: i + 1,
      price: formatPrice(bidPrice, meta.priceDecimals),
      qty: formatQty(bidQty, meta.qtyDecimals),
      totalQuote: formatPrecise(bidQuote, 2, 4),
      cumulativeQuote: formatPrecise(cumBid, 2, 4),
    });
  }

  const realSpread = bestAsk.minus(bestBid);
  const realSpreadBps = lastPrice.gt(ZERO) ? realSpread.div(lastPrice).mul(TEN_THOUSAND) : ZERO;

  return {
    symbol: marketRow.symbol,
    lastPrice: marketRow.last_price,
    bestBid: formatPrice(bestBid, meta.priceDecimals),
    bestAsk: formatPrice(bestAsk, meta.priceDecimals),
    spread: formatPrice(realSpread, meta.priceDecimals),
    spreadBps: formatPrecise(realSpreadBps, 2, 2),
    imbalance: marketRow.bid_ask_imbalance,
    totalBidQuote: formatPrecise(cumBid, 2, 2),
    totalAskQuote: formatPrecise(cumAsk, 2, 2),
    asks,
    bids,
    updatedAt: marketRow.updated_at,
  };
}

/**
 * Returns OHLCV candles enriched with exact Decimal technical indicators:
 * EMA 9/21/50, RSI 14, Bollinger Bands (20, 2), ATR 14, Volume SMA 20,
 * Volume Spike Ratio, Candle Body Ratio, and Upper Wick Ratio.
 */
export function getMarketCandlesWithIndicators(db, symbol, { timeframe = '5m', limit = 80 } = {}) {
  ensureExchangeSimSchema(db);
  const marketRow = getMarketRow(db, symbol);
  const meta = getMarketMeta(marketRow.symbol);
  if (!EXCHANGE_SIM_TIMEFRAMES.includes(timeframe)) {
    throw new DomainError(`Invalid timeframe ${timeframe}`, 400);
  }
  const safeLimit = Math.max(1, Math.min(300, Number(limit) || 80));
  const fetchLimit = safeLimit + 60;

  const rawRows = all(
    db,
    `SELECT * FROM exsim_candles WHERE symbol = ? AND timeframe = ?
     ORDER BY open_time DESC LIMIT ?`,
    marketRow.symbol,
    timeframe,
    fetchLimit,
  ).reverse();

  const k9 = new D(2).div(10);
  const k21 = new D(2).div(22);
  const k50 = new D(2).div(51);

  let ema9 = null;
  let ema21 = null;
  let ema50 = null;
  let avgGain = null;
  let avgLoss = null;
  let atr14 = null;

  const closes = [];
  const volumes = [];
  const gains = [];
  const losses = [];
  const trs = [];
  const enriched = [];

  for (let i = 0; i < rawRows.length; i += 1) {
    const r = rawRows[i];
    const open = dec(r.open);
    const high = dec(r.high);
    const low = dec(r.low);
    const close = dec(r.close);
    const volQuote = dec(r.volume_quote);
    const takerBuyQuote = dec(r.taker_buy_quote);

    closes.push(close);
    volumes.push(volQuote);

    // EMAs
    ema9 = ema9 === null ? close : close.mul(k9).plus(ema9.mul(ONE.minus(k9)));
    ema21 = ema21 === null ? close : close.mul(k21).plus(ema21.mul(ONE.minus(k21)));
    ema50 = ema50 === null ? close : close.mul(k50).plus(ema50.mul(ONE.minus(k50)));

    // RSI 14 (Wilder smoothing)
    let rsi14 = new D(50);
    if (i > 0) {
      const change = close.minus(closes[i - 1]);
      const gain = change.gt(ZERO) ? change : ZERO;
      const loss = change.lt(ZERO) ? change.abs() : ZERO;
      gains.push(gain);
      losses.push(loss);

      if (gains.length === 14) {
        avgGain = gains.reduce((a, b) => a.plus(b), ZERO).div(14);
        avgLoss = losses.reduce((a, b) => a.plus(b), ZERO).div(14);
      } else if (gains.length > 14 && avgGain !== null && avgLoss !== null) {
        avgGain = avgGain.mul(13).plus(gain).div(14);
        avgLoss = avgLoss.mul(13).plus(loss).div(14);
      } else {
        const gAvg = gains.reduce((a, b) => a.plus(b), ZERO).div(gains.length);
        const lAvg = losses.reduce((a, b) => a.plus(b), ZERO).div(losses.length);
        if (lAvg.eq(ZERO)) rsi14 = gAvg.gt(ZERO) ? new D(100) : new D(50);
        else rsi14 = HUNDRED.minus(HUNDRED.div(ONE.plus(gAvg.div(lAvg))));
      }

      if (avgGain !== null && avgLoss !== null) {
        if (avgLoss.eq(ZERO)) rsi14 = avgGain.gt(ZERO) ? new D(100) : new D(50);
        else rsi14 = HUNDRED.minus(HUNDRED.div(ONE.plus(avgGain.div(avgLoss))));
      }
    }

    // ATR 14
    const prevClose = i > 0 ? closes[i - 1] : open;
    const tr = Decimal.max(
      high.minus(low),
      high.minus(prevClose).abs(),
      low.minus(prevClose).abs(),
    );
    trs.push(tr);
    if (trs.length <= 14) {
      atr14 = trs.reduce((a, b) => a.plus(b), ZERO).div(trs.length);
    } else {
      atr14 = atr14.mul(13).plus(tr).div(14);
    }

    // Bollinger Bands (20, 2)
    const bbWindow = closes.slice(Math.max(0, i - 19), i + 1);
    const bbMid = bbWindow.reduce((a, b) => a.plus(b), ZERO).div(bbWindow.length);
    let variance = ZERO;
    for (const c of bbWindow) {
      const diff = c.minus(bbMid);
      variance = variance.plus(diff.mul(diff));
    }
    const stdDev = variance.div(bbWindow.length).sqrt();
    const bbUpper = bbMid.plus(stdDev.mul(2));
    const bbLower = Decimal.max(ZERO, bbMid.minus(stdDev.mul(2)));

    // Volume SMA 20 & Volume Spike Ratio (compare current vs prior 20 average when available so spikes stand out accurately)
    const priorVolWindow = i >= 1 ? volumes.slice(Math.max(0, i - 20), i) : volumes.slice(0, 1);
    const volumeSma20 = priorVolWindow.reduce((a, b) => a.plus(b), ZERO).div(priorVolWindow.length);
    const volumeSpikeRatio = volumeSma20.gt(ZERO) ? volQuote.div(volumeSma20) : ONE;

    // Candle Anatomy: Body Ratio & Upper Wick Ratio
    const range = high.minus(low);
    const body = close.minus(open).abs();
    const upperWick = high.minus(Decimal.max(open, close));
    const candleBodyRatio = range.gt(ZERO) ? body.div(range) : ZERO;
    const upperWickRatio = range.gt(ZERO) ? upperWick.div(range) : ZERO;

    enriched.push({
      openTime: r.open_time,
      open: r.open,
      high: r.high,
      low: r.low,
      close: r.close,
      volumeBase: r.volume_base,
      volumeQuote: r.volume_quote,
      takerBuyQuote: r.taker_buy_quote,
      takerBuyPct: volQuote.gt(ZERO) ? formatPrecise(takerBuyQuote.div(volQuote).mul(HUNDRED), 2, 2) : '50.00',
      ema9: formatPrice(ema9, meta.priceDecimals),
      ema21: formatPrice(ema21, meta.priceDecimals),
      ema50: formatPrice(ema50, meta.priceDecimals),
      rsi14: formatPrecise(rsi14, 2, 2),
      bollingerUpper: formatPrice(bbUpper, meta.priceDecimals),
      bollingerMid: formatPrice(bbMid, meta.priceDecimals),
      bollingerLower: formatPrice(bbLower, meta.priceDecimals),
      atr14: formatPrice(atr14, meta.priceDecimals),
      volumeSma20: formatPrecise(volumeSma20, 2, 4),
      volumeSpikeRatio: formatPrecise(volumeSpikeRatio, 2, 2),
      candleBodyRatio: formatPrecise(candleBodyRatio, 4, 4),
      upperWickRatio: formatPrecise(upperWickRatio, 4, 4),
    });
  }

  const sliced = enriched.slice(-safeLimit);
  const latest = sliced[sliced.length - 1] ?? null;
  const bbBandwidthPct = latest && dec(latest.bollingerMid).gt(ZERO)
    ? formatPrecise(dec(latest.bollingerUpper).minus(dec(latest.bollingerLower)).div(dec(latest.bollingerMid)).mul(HUNDRED), 2, 2)
    : '0.00';

  return {
    symbol: marketRow.symbol,
    timeframe,
    count: sliced.length,
    candles: sliced,
    latestIndicators: latest
      ? {
          ema9: latest.ema9,
          ema21: latest.ema21,
          ema50: latest.ema50,
          rsi14: latest.rsi14,
          bollingerUpper: latest.bollingerUpper,
          bollingerMid: latest.bollingerMid,
          bollingerLower: latest.bollingerLower,
          bollingerBandwidthPct: bbBandwidthPct,
          atr14: latest.atr14,
          volumeSma20: latest.volumeSma20,
          volumeSpikeRatio: latest.volumeSpikeRatio,
          candleBodyRatio: latest.candleBodyRatio,
          upperWickRatio: latest.upperWickRatio,
          isGreen: dec(latest.close).gt(dec(latest.open)),
          isBreakoutCandle: dec(latest.close).gt(dec(latest.bollingerUpper))
            && dec(latest.volumeSpikeRatio).gte('2.5')
            && dec(latest.candleBodyRatio).gte('0.55'),
        }
      : null,
  };
}

/**
 * Walks orderbook levels to compute authentic VWAP execution, slippage bps, and fills.
 */
function simulateBookWalk(orderbook, side, targetQtyDec, limitPriceDec = null) {
  const levels = side === 'BUY' ? orderbook.asks : orderbook.bids;
  let remaining = targetQtyDec;
  let filledQty = ZERO;
  let totalQuote = ZERO;
  const legs = [];

  for (const lvl of levels) {
    if (remaining.lte(ZERO)) break;
    const lvlPrice = dec(lvl.price);
    if (limitPriceDec !== null) {
      if (side === 'BUY' && lvlPrice.gt(limitPriceDec)) break;
      if (side === 'SELL' && lvlPrice.lt(limitPriceDec)) break;
    }
    const lvlQty = dec(lvl.qty);
    const takeQty = Decimal.min(remaining, lvlQty);
    if (takeQty.lte(ZERO)) continue;
    const quote = takeQty.mul(lvlPrice);
    filledQty = filledQty.plus(takeQty);
    totalQuote = totalQuote.plus(quote);
    remaining = remaining.minus(takeQty);
    legs.push({ price: lvlPrice, qty: takeQty, quote });
  }

  // For MARKET orders larger than top 15 levels, extend deep synthetic liquidity tail with progressive impact
  if (remaining.gt(ZERO) && limitPriceDec === null && levels.length > 0) {
    const tailAnchor = dec(levels[levels.length - 1].price);
    const impactStep = new D('0.0085'); // +0.85% additional slippage into tail
    const tailPrice = side === 'BUY'
      ? tailAnchor.mul(ONE.plus(impactStep))
      : Decimal.max(new D('0.00000001'), tailAnchor.mul(ONE.minus(impactStep)));
    const quote = remaining.mul(tailPrice);
    filledQty = filledQty.plus(remaining);
    totalQuote = totalQuote.plus(quote);
    legs.push({ price: tailPrice, qty: remaining, quote });
    remaining = ZERO;
  }

  const avgFillPrice = filledQty.gt(ZERO) ? totalQuote.div(filledQty) : ZERO;
  const refPrice = dec(orderbook.lastPrice);
  let slippageBps = ZERO;
  if (filledQty.gt(ZERO) && refPrice.gt(ZERO)) {
    const adverse = side === 'BUY'
      ? avgFillPrice.minus(refPrice)
      : refPrice.minus(avgFillPrice);
    slippageBps = Decimal.max(ZERO, adverse.div(refPrice).mul(TEN_THOUSAND));
  }

  return { filledQty, remaining, totalQuote, avgFillPrice, slippageBps, legs };
}

function getOcoGroupBuyMaxPrice(db, ocoGroupId, fallbackLimitDec) {
  const legs = all(db, 'SELECT limit_price FROM exsim_orders WHERE oco_group_id = ?', ocoGroupId);
  let maxP = fallbackLimitDec;
  for (const leg of legs) {
    if (leg.limit_price) maxP = Decimal.max(maxP, dec(leg.limit_price));
  }
  return maxP;
}

function getReserveFeeRate(account) {
  return Decimal.max(dec(account.maker_fee_rate), dec(account.taker_fee_rate));
}

function quantizeQuantity(rawQtyDec, meta) {
  const q = rawQtyDec.toDecimalPlaces(meta.qtyDecimals, Decimal.ROUND_DOWN);
  if (q.lte(ZERO)) {
    const minStep = new D(10).pow(-meta.qtyDecimals).toFixed(meta.qtyDecimals);
    throw new DomainError(`Order quantity below minimum precision step (${minStep} for ${meta.symbol})`, 400);
  }
  return q;
}

function quantizePrice(rawPriceDec, meta, rounding = Decimal.ROUND_HALF_EVEN, label = 'price') {
  const p = rawPriceDec.toDecimalPlaces(meta.priceDecimals, rounding);
  if (p.lte(ZERO)) {
    throw new DomainError(`${label} below minimum price tick for ${meta.symbol}`, 400);
  }
  return p;
}

function computeBuyLockUsdt(qtyDec, priceDec, reserveFeeRateDec) {
  return qtyDec.mul(priceDec).mul(ONE.plus(reserveFeeRateDec)).toDecimalPlaces(8, Decimal.ROUND_UP);
}

function settleOrderFill(db, {
  account,
  marketRow,
  meta,
  orderId,
  side,
  execQty,
  execPrice,
  liquidityRole,
  slippageBpsDec,
  fromLocked,
  lockedPriceForBuy = null,
}) {
  const feeRate = liquidityRole === 'MAKER' ? dec(account.maker_fee_rate) : dec(account.taker_fee_rate);
  const reserveFeeRate = getReserveFeeRate(account);
  const quoteQty = execQty.mul(execPrice);
  const feeUsdt = quoteQty.mul(feeRate);

  const usdtBal = ensureBalanceRow(db, account.id, 'USDT');
  const assetBal = ensureBalanceRow(db, account.id, marketRow.base_asset);

  let usdtFree = dec(usdtBal.free);
  let usdtLocked = dec(usdtBal.locked);
  let assetFree = dec(assetBal.free);
  let assetLocked = dec(assetBal.locked);
  let avgEntry = dec(assetBal.avg_entry_price);
  let realizedPnl = ZERO;

  if (side === 'BUY') {
    const totalCost = quoteQty.plus(feeUsdt);
    if (fromLocked) {
      const lockBase = lockedPriceForBuy ?? execPrice;
      const lockedRelease = computeBuyLockUsdt(execQty, lockBase, reserveFeeRate);
      usdtLocked = usdtLocked.minus(lockedRelease);
      const refund = lockedRelease.minus(totalCost);
      usdtFree = usdtFree.plus(refund);
      if (usdtFree.lt(ZERO)) {
        throw new DomainError('Insufficient USDT balance to settle fill', 400);
      }
    } else {
      if (usdtFree.lt(totalCost)) {
        throw new DomainError(`Insufficient USDT balance: need ${formatPrecise(totalCost, 2, 4)} USDT, have ${formatPrecise(usdtFree, 2, 4)} USDT`, 400);
      }
      usdtFree = usdtFree.minus(totalCost);
    }

    const prevTotalAsset = assetFree.plus(assetLocked);
    const newTotalAsset = prevTotalAsset.plus(execQty);
    avgEntry = newTotalAsset.gt(ZERO)
      ? prevTotalAsset.mul(avgEntry).plus(quoteQty).div(newTotalAsset)
      : ZERO;
    assetFree = assetFree.plus(execQty);
  } else {
    if (fromLocked) {
      assetLocked = assetLocked.minus(execQty);
    } else {
      if (assetFree.lt(execQty)) {
        throw new DomainError(`Insufficient ${marketRow.base_asset} balance: need ${formatQty(execQty, meta.qtyDecimals)}, have ${formatQty(assetFree, meta.qtyDecimals)}`, 400);
      }
      assetFree = assetFree.minus(execQty);
    }

    const costBasis = execQty.mul(avgEntry);
    realizedPnl = quoteQty.minus(costBasis).minus(feeUsdt);
    const netProceeds = quoteQty.minus(feeUsdt);
    usdtFree = usdtFree.plus(netProceeds);
    if (assetFree.plus(assetLocked).lte(new D('0.00000001'))) {
      avgEntry = ZERO;
    }
  }

  updateBalanceRow(db, account.id, 'USDT', usdtFree, usdtLocked, ONE);
  updateBalanceRow(db, account.id, marketRow.base_asset, assetFree, assetLocked, avgEntry);

  const tradeId = randomUUID();
  const executedAt = nowIso();
  run(
    db,
    `INSERT INTO exsim_trades (
      id, order_id, account_id, symbol, side, price, quantity, quote_qty,
      fee_usdt, fee_asset, liquidity_role, realized_pnl_usdt, executed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'USDT', ?, ?, ?)`,
    tradeId,
    orderId,
    account.id,
    marketRow.symbol,
    side,
    formatPrice(execPrice, meta.priceDecimals),
    formatQty(execQty, meta.qtyDecimals),
    formatPrecise(quoteQty, 2, 8),
    formatPrecise(feeUsdt, 4, 8),
    liquidityRole,
    formatPrecise(realizedPnl, 2, 8),
    executedAt,
  );

  // Update market volume & orderflow slightly to reflect real execution
  const newVol = dec(marketRow.volume_24h_usdt).plus(quoteQty);
  const newCvd = side === 'BUY'
    ? dec(marketRow.cvd_delta).plus(quoteQty)
    : dec(marketRow.cvd_delta).minus(quoteQty);
  run(
    db,
    'UPDATE exsim_markets SET volume_24h_usdt = ?, cvd_delta = ?, updated_at = ? WHERE symbol = ?',
    formatPrecise(newVol, 2, 2),
    formatPrecise(newCvd, 2, 2),
    executedAt,
    marketRow.symbol,
  );

  return {
    trade: formatTradeRow(get(db, 'SELECT * FROM exsim_trades WHERE id = ?', tradeId)),
    feeUsdt,
    quoteQty,
    realizedPnl,
    slippageBps: slippageBpsDec,
  };
}

/**
 * Places any of the 5 Pro Exchange Order Types:
 *   MARKET, LIMIT (GTC/IOC/FOK/POST_ONLY), STOP_LIMIT, OCO, TRAILING_STOP
 */
export function placeSimOrder(db, input, actor) {
  const actorId = requireSuperAdmin(actor);
  assertSovereignSanitizedPayload(input, { context: 'exchange-sim.placeSimOrder' });
  ensureExchangeSimSchema(db);

  const accountId = String(input?.accountId ?? 'owner-practice').trim();
  const symbol = String(input?.symbol ?? '').trim().toUpperCase();
  const side = String(input?.side ?? '').trim().toUpperCase();
  const orderType = String(input?.orderType ?? 'MARKET').trim().toUpperCase();
  const timeInForce = String(input?.timeInForce ?? (orderType === 'MARKET' ? 'IOC' : 'GTC')).trim().toUpperCase();
  const strategyTag = input?.strategyTag ? String(input.strategyTag).trim().slice(0, 100) : null;

  if (!['BUY', 'SELL'].includes(side)) throw new DomainError('Invalid order side (BUY|SELL)', 400);
  if (!['MARKET', 'LIMIT', 'STOP_LIMIT', 'OCO', 'TRAILING_STOP'].includes(orderType)) {
    throw new DomainError('Invalid orderType', 400);
  }
  if (!EXCHANGE_SIM_TIME_IN_FORCE.includes(timeInForce)) {
    throw new DomainError('Invalid timeInForce (GTC|IOC|FOK|POST_ONLY)', 400);
  }

  const rawQuantity = dec(input?.quantity, 'quantity');
  if (rawQuantity.lte(ZERO)) throw new DomainError('Order quantity must be positive', 400);

  return withTransaction(db, () => {
    const account = getAccountRow(db, accountId);
    const marketRow = getMarketRow(db, symbol);
    const meta = getMarketMeta(marketRow.symbol);
    const quantity = quantizeQuantity(rawQuantity, meta);
    const orderbook = getMarketOrderbook(db, marketRow.symbol, { levels: 15 });
    const lastPrice = dec(marketRow.last_price);
    const bestAsk = dec(orderbook.bestAsk);
    const bestBid = dec(orderbook.bestBid);
    const reserveFeeRate = getReserveFeeRate(account);
    const ts = nowIso();

    // 1. MARKET ORDER
    if (orderType === 'MARKET') {
      const walk = simulateBookWalk(orderbook, side, quantity, null);
      const orderId = randomUUID();
      run(
        db,
        `INSERT INTO exsim_orders (
          id, account_id, symbol, side, order_type, time_in_force,
          quantity, filled_qty, limit_price, stop_price, oco_group_id,
          trailing_callback_pct, peak_price, avg_fill_price, fee_usdt, slippage_bps,
          status, strategy_tag, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'MARKET', 'IOC', ?, '0', NULL, NULL, NULL, NULL, NULL, NULL, '0', '0', 'NEW', ?, ?, ?)`,
        orderId, account.id, marketRow.symbol, side, formatQty(quantity, meta.qtyDecimals), strategyTag, ts, ts,
      );

      const settlement = settleOrderFill(db, {
        account,
        marketRow,
        meta,
        orderId,
        side,
        execQty: walk.filledQty,
        execPrice: walk.avgFillPrice,
        liquidityRole: 'TAKER',
        slippageBpsDec: walk.slippageBps,
        fromLocked: false,
      });

      run(
        db,
        `UPDATE exsim_orders
         SET filled_qty = ?, avg_fill_price = ?, fee_usdt = ?, slippage_bps = ?, status = 'FILLED', updated_at = ?
         WHERE id = ?`,
        formatQty(walk.filledQty, meta.qtyDecimals),
        formatPrice(walk.avgFillPrice, meta.priceDecimals),
        formatPrecise(settlement.feeUsdt, 4, 8),
        formatPrecise(walk.slippageBps, 2, 2),
        nowIso(),
        orderId,
      );

      recordSimAudit(db, actorId, 'exchange_sim.order_filled', orderId, {
        accountId: account.id, symbol: marketRow.symbol, side, orderType,
        qty: formatQty(walk.filledQty, meta.qtyDecimals),
        avgFillPrice: formatPrice(walk.avgFillPrice, meta.priceDecimals),
        slippageBps: formatPrecise(walk.slippageBps, 2, 2),
      });

      return {
        order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', orderId)),
        trades: [settlement.trade],
        rejected: false,
      };
    }

    // 2. LIMIT ORDER (GTC, IOC, FOK, POST_ONLY)
    if (orderType === 'LIMIT') {
      const rawLimitPrice = dec(input?.limitPrice ?? input?.price, 'limitPrice');
      if (rawLimitPrice.lte(ZERO)) throw new DomainError('limitPrice must be positive', 400);
      const limitPrice = quantizePrice(rawLimitPrice, meta, Decimal.ROUND_HALF_EVEN, 'limitPrice');

      const isMarketable = side === 'BUY' ? limitPrice.gte(bestAsk) : limitPrice.lte(bestBid);
      const orderId = randomUUID();

      // POST_ONLY crossing spread -> REJECTED without locking balances
      if (timeInForce === 'POST_ONLY' && isMarketable) {
        run(
          db,
          `INSERT INTO exsim_orders (
            id, account_id, symbol, side, order_type, time_in_force,
            quantity, filled_qty, limit_price, status, strategy_tag, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'LIMIT', 'POST_ONLY', ?, '0', ?, 'REJECTED', ?, ?, ?)`,
          orderId, account.id, marketRow.symbol, side,
          formatQty(quantity, meta.qtyDecimals), formatPrice(limitPrice, meta.priceDecimals),
          strategyTag, ts, ts,
        );
        recordSimAudit(db, actorId, 'exchange_sim.order_rejected', orderId, {
          reason: 'POST_ONLY_WOULD_CROSS_SPREAD', symbol: marketRow.symbol, side, limitPrice: formatPrice(limitPrice, meta.priceDecimals),
        });
        return {
          order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', orderId)),
          trades: [],
          rejected: true,
          reason: 'POST_ONLY_WOULD_CROSS_SPREAD',
        };
      }

      // Verify sufficient balance upfront before any immediate or resting placement
      const usdtBal = ensureBalanceRow(db, account.id, 'USDT');
      const assetBal = ensureBalanceRow(db, account.id, marketRow.base_asset);
      if (side === 'BUY') {
        const requiredUsdt = computeBuyLockUsdt(quantity, limitPrice, reserveFeeRate);
        if (dec(usdtBal.free).lt(requiredUsdt)) {
          throw new DomainError(`Insufficient USDT balance: need ${formatPrecise(requiredUsdt, 2, 4)} USDT`, 400);
        }
      } else if (dec(assetBal.free).lt(quantity)) {
        throw new DomainError(`Insufficient ${marketRow.base_asset} balance`, 400);
      }

      // FOK & IOC evaluation
      if (timeInForce === 'FOK' || timeInForce === 'IOC') {
        const walk = isMarketable
          ? simulateBookWalk(orderbook, side, quantity, limitPrice)
          : { filledQty: ZERO, remaining: quantity, totalQuote: ZERO, avgFillPrice: ZERO, slippageBps: ZERO };

        if (timeInForce === 'FOK' && walk.remaining.gt(ZERO)) {
          run(
            db,
            `INSERT INTO exsim_orders (
              id, account_id, symbol, side, order_type, time_in_force,
              quantity, filled_qty, limit_price, status, strategy_tag, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 'LIMIT', 'FOK', ?, '0', ?, 'EXPIRED', ?, ?, ?)`,
            orderId, account.id, marketRow.symbol, side,
            formatQty(quantity, meta.qtyDecimals), formatPrice(limitPrice, meta.priceDecimals),
            strategyTag, ts, ts,
          );
          return {
            order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', orderId)),
            trades: [],
            rejected: false,
            reason: 'FOK_INSUFFICIENT_DEPTH_AT_LIMIT',
          };
        }

        if (walk.filledQty.lte(ZERO)) {
          run(
            db,
            `INSERT INTO exsim_orders (
              id, account_id, symbol, side, order_type, time_in_force,
              quantity, filled_qty, limit_price, status, strategy_tag, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 'LIMIT', ?, ?, '0', ?, 'EXPIRED', ?, ?, ?)`,
            orderId, account.id, marketRow.symbol, side, timeInForce,
            formatQty(quantity, meta.qtyDecimals), formatPrice(limitPrice, meta.priceDecimals),
            strategyTag, ts, ts,
          );
          return {
            order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', orderId)),
            trades: [],
            rejected: false,
          };
        }

        run(
          db,
          `INSERT INTO exsim_orders (
            id, account_id, symbol, side, order_type, time_in_force,
            quantity, filled_qty, limit_price, status, strategy_tag, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'LIMIT', ?, ?, '0', ?, 'NEW', ?, ?, ?)`,
          orderId, account.id, marketRow.symbol, side, timeInForce,
          formatQty(quantity, meta.qtyDecimals), formatPrice(limitPrice, meta.priceDecimals),
          strategyTag, ts, ts,
        );

        const settlement = settleOrderFill(db, {
          account,
          marketRow,
          meta,
          orderId,
          side,
          execQty: walk.filledQty,
          execPrice: walk.avgFillPrice,
          liquidityRole: 'TAKER',
          slippageBpsDec: walk.slippageBps,
          fromLocked: false,
        });
        const finalStatus = walk.remaining.lte(ZERO) ? 'FILLED' : 'EXPIRED';
        run(
          db,
          `UPDATE exsim_orders
           SET filled_qty = ?, avg_fill_price = ?, fee_usdt = ?, slippage_bps = ?, status = ?, updated_at = ?
           WHERE id = ?`,
          formatQty(walk.filledQty, meta.qtyDecimals),
          formatPrice(walk.avgFillPrice, meta.priceDecimals),
          formatPrecise(settlement.feeUsdt, 4, 8),
          formatPrecise(walk.slippageBps, 2, 2),
          finalStatus,
          nowIso(),
          orderId,
        );
        return {
          order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', orderId)),
          trades: [settlement.trade],
          rejected: false,
        };
      }

      // GTC / non-crossing POST_ONLY
      run(
        db,
        `INSERT INTO exsim_orders (
          id, account_id, symbol, side, order_type, time_in_force,
          quantity, filled_qty, limit_price, status, strategy_tag, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'LIMIT', ?, ?, '0', ?, 'NEW', ?, ?, ?)`,
        orderId, account.id, marketRow.symbol, side, timeInForce,
        formatQty(quantity, meta.qtyDecimals), formatPrice(limitPrice, meta.priceDecimals),
        strategyTag, ts, ts,
      );

      const trades = [];
      let remaining = quantity;
      if (isMarketable) {
        const walk = simulateBookWalk(orderbook, side, quantity, limitPrice);
        if (walk.filledQty.gt(ZERO)) {
          const settlement = settleOrderFill(db, {
            account,
            marketRow,
            meta,
            orderId,
            side,
            execQty: walk.filledQty,
            execPrice: walk.avgFillPrice,
            liquidityRole: 'TAKER',
            slippageBpsDec: walk.slippageBps,
            fromLocked: false,
          });
          trades.push(settlement.trade);
          remaining = walk.remaining;
          run(
            db,
            `UPDATE exsim_orders
             SET filled_qty = ?, avg_fill_price = ?, fee_usdt = ?, slippage_bps = ?, status = ?, updated_at = ?
             WHERE id = ?`,
            formatQty(walk.filledQty, meta.qtyDecimals),
            formatPrice(walk.avgFillPrice, meta.priceDecimals),
            formatPrecise(settlement.feeUsdt, 4, 8),
            formatPrecise(walk.slippageBps, 2, 2),
            remaining.lte(ZERO) ? 'FILLED' : 'PARTIALLY_FILLED',
            nowIso(),
            orderId,
          );
        }
      }

      if (remaining.gt(ZERO)) {
        // Lock funds for resting remainder (using quantized remaining & limitPrice -> exact unlock parity)
        if (side === 'BUY') {
          const freshUsdt = ensureBalanceRow(db, account.id, 'USDT');
          const lockAmt = computeBuyLockUsdt(remaining, limitPrice, reserveFeeRate);
          updateBalanceRow(db, account.id, 'USDT', dec(freshUsdt.free).minus(lockAmt), dec(freshUsdt.locked).plus(lockAmt), ONE);
        } else {
          const freshAsset = ensureBalanceRow(db, account.id, marketRow.base_asset);
          updateBalanceRow(db, account.id, marketRow.base_asset, dec(freshAsset.free).minus(remaining), dec(freshAsset.locked).plus(remaining), dec(freshAsset.avg_entry_price));
        }
      }

      recordSimAudit(db, actorId, 'exchange_sim.limit_placed', orderId, {
        accountId: account.id, symbol: marketRow.symbol, side, timeInForce,
        qty: formatQty(quantity, meta.qtyDecimals), limitPrice: formatPrice(limitPrice, meta.priceDecimals),
      });

      return {
        order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', orderId)),
        trades,
        rejected: false,
      };
    }

    // 3. STOP_LIMIT ORDER
    if (orderType === 'STOP_LIMIT') {
      const rawStopPrice = dec(input?.stopPrice, 'stopPrice');
      const rawLimitPrice = dec(input?.limitPrice ?? input?.stopLimitPrice ?? rawStopPrice, 'limitPrice');
      if (rawStopPrice.lte(ZERO) || rawLimitPrice.lte(ZERO)) {
        throw new DomainError('stopPrice and limitPrice must be positive', 400);
      }
      const stopPrice = quantizePrice(rawStopPrice, meta, Decimal.ROUND_HALF_EVEN, 'stopPrice');
      const limitPrice = quantizePrice(rawLimitPrice, meta, Decimal.ROUND_HALF_EVEN, 'limitPrice');

      if (side === 'BUY') {
        const usdtBal = ensureBalanceRow(db, account.id, 'USDT');
        const lockAmt = computeBuyLockUsdt(quantity, limitPrice, reserveFeeRate);
        if (dec(usdtBal.free).lt(lockAmt)) {
          throw new DomainError(`Insufficient USDT balance for STOP_LIMIT BUY: need ${formatPrecise(lockAmt, 2, 4)} USDT`, 400);
        }
        updateBalanceRow(db, account.id, 'USDT', dec(usdtBal.free).minus(lockAmt), dec(usdtBal.locked).plus(lockAmt), ONE);
      } else {
        const assetBal = ensureBalanceRow(db, account.id, marketRow.base_asset);
        if (dec(assetBal.free).lt(quantity)) {
          throw new DomainError(`Insufficient ${marketRow.base_asset} balance for STOP_LIMIT SELL`, 400);
        }
        updateBalanceRow(db, account.id, marketRow.base_asset, dec(assetBal.free).minus(quantity), dec(assetBal.locked).plus(quantity), dec(assetBal.avg_entry_price));
      }

      const orderId = randomUUID();
      run(
        db,
        `INSERT INTO exsim_orders (
          id, account_id, symbol, side, order_type, time_in_force,
          quantity, filled_qty, limit_price, stop_price, status, strategy_tag, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'STOP_LIMIT', 'GTC', ?, '0', ?, ?, 'NEW', ?, ?, ?)`,
        orderId, account.id, marketRow.symbol, side,
        formatQty(quantity, meta.qtyDecimals),
        formatPrice(limitPrice, meta.priceDecimals),
        formatPrice(stopPrice, meta.priceDecimals),
        strategyTag, ts, ts,
      );

      recordSimAudit(db, actorId, 'exchange_sim.stop_limit_placed', orderId, {
        accountId: account.id, symbol: marketRow.symbol, side,
        stopPrice: formatPrice(stopPrice, meta.priceDecimals),
        limitPrice: formatPrice(limitPrice, meta.priceDecimals),
      });

      return {
        order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', orderId)),
        trades: [],
        rejected: false,
      };
    }

    // 4. OCO (One-Cancels-the-Other: Linked Take-Profit Limit + Stop-Loss Stop-Limit)
    if (orderType === 'OCO') {
      const rawLimitPrice = dec(input?.limitPrice ?? input?.takeProfitPrice, 'limitPrice');
      const rawStopPrice = dec(input?.stopPrice ?? input?.stopLossPrice, 'stopPrice');
      if (rawLimitPrice.lte(ZERO) || rawStopPrice.lte(ZERO)) {
        throw new DomainError('OCO prices must be positive', 400);
      }
      const limitPrice = quantizePrice(rawLimitPrice, meta, Decimal.ROUND_HALF_EVEN, 'limitPrice');
      const stopPrice = quantizePrice(rawStopPrice, meta, Decimal.ROUND_HALF_EVEN, 'stopPrice');

      const hasExplicitStopLimit = input?.stopLimitPrice !== undefined && input?.stopLimitPrice !== null && input?.stopLimitPrice !== '';
      const rawStopLimitPrice = hasExplicitStopLimit
        ? dec(input.stopLimitPrice, 'stopLimitPrice')
        : (side === 'SELL' ? stopPrice.mul('0.995') : stopPrice.mul('1.005'));
      if (rawStopLimitPrice.lte(ZERO)) {
        throw new DomainError('OCO prices must be positive', 400);
      }
      const stopLimitRounding = hasExplicitStopLimit
        ? Decimal.ROUND_HALF_EVEN
        : (side === 'BUY' ? Decimal.ROUND_UP : Decimal.ROUND_DOWN);
      const stopLimitPrice = quantizePrice(rawStopLimitPrice, meta, stopLimitRounding, 'stopLimitPrice');

      if (side === 'SELL' && limitPrice.lte(stopPrice)) {
        throw new DomainError('For SELL OCO, take-profit limitPrice must be greater than stopPrice', 400);
      }
      if (side === 'BUY' && limitPrice.gte(stopPrice)) {
        throw new DomainError('For BUY OCO, dip limitPrice must be lower than breakout stopPrice', 400);
      }

      // Lock ONCE for the OCO group (never double-lock!) using exact quantized prices
      if (side === 'SELL') {
        const assetBal = ensureBalanceRow(db, account.id, marketRow.base_asset);
        if (dec(assetBal.free).lt(quantity)) {
          throw new DomainError(`Insufficient ${marketRow.base_asset} balance for OCO SELL`, 400);
        }
        updateBalanceRow(db, account.id, marketRow.base_asset, dec(assetBal.free).minus(quantity), dec(assetBal.locked).plus(quantity), dec(assetBal.avg_entry_price));
      } else {
        const usdtBal = ensureBalanceRow(db, account.id, 'USDT');
        const maxBuyPrice = Decimal.max(limitPrice, stopLimitPrice);
        const lockAmt = computeBuyLockUsdt(quantity, maxBuyPrice, reserveFeeRate);
        if (dec(usdtBal.free).lt(lockAmt)) {
          throw new DomainError(`Insufficient USDT balance for OCO BUY: need ${formatPrecise(lockAmt, 2, 4)} USDT`, 400);
        }
        updateBalanceRow(db, account.id, 'USDT', dec(usdtBal.free).minus(lockAmt), dec(usdtBal.locked).plus(lockAmt), ONE);
      }

      const ocoGroupId = `oco-${randomUUID().slice(0, 12)}`;
      const tpOrderId = randomUUID();
      const slOrderId = randomUUID();

      // Leg 1: Limit leg (Take-Profit for SELL, Dip-Buy for BUY) -> stop_price = NULL
      run(
        db,
        `INSERT INTO exsim_orders (
          id, account_id, symbol, side, order_type, time_in_force,
          quantity, filled_qty, limit_price, stop_price, oco_group_id, status, strategy_tag, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'OCO', 'GTC', ?, '0', ?, NULL, ?, 'NEW', ?, ?, ?)`,
        tpOrderId, account.id, marketRow.symbol, side,
        formatQty(quantity, meta.qtyDecimals),
        formatPrice(limitPrice, meta.priceDecimals),
        ocoGroupId,
        strategyTag ? `${strategyTag}:TP` : 'OCO_LIMIT_LEG',
        ts, ts,
      );

      // Leg 2: Stop-Limit leg (Stop-Loss for SELL, Breakout-Buy for BUY) -> stop_price + limit_price
      run(
        db,
        `INSERT INTO exsim_orders (
          id, account_id, symbol, side, order_type, time_in_force,
          quantity, filled_qty, limit_price, stop_price, oco_group_id, status, strategy_tag, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'OCO', 'GTC', ?, '0', ?, ?, ?, 'NEW', ?, ?, ?)`,
        slOrderId, account.id, marketRow.symbol, side,
        formatQty(quantity, meta.qtyDecimals),
        formatPrice(stopLimitPrice, meta.priceDecimals),
        formatPrice(stopPrice, meta.priceDecimals),
        ocoGroupId,
        strategyTag ? `${strategyTag}:SL` : 'OCO_STOP_LEG',
        ts, ts,
      );

      recordSimAudit(db, actorId, 'exchange_sim.oco_placed', ocoGroupId, {
        accountId: account.id, symbol: marketRow.symbol, side,
        tpOrderId, slOrderId,
        limitPrice: formatPrice(limitPrice, meta.priceDecimals),
        stopPrice: formatPrice(stopPrice, meta.priceDecimals),
      });

      const tpOrder = formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', tpOrderId));
      const slOrder = formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', slOrderId));
      return {
        order: tpOrder,
        ocoGroupId,
        orders: [tpOrder, slOrder],
        trades: [],
        rejected: false,
      };
    }

    // 5. TRAILING_STOP ORDER
    const callbackPct = dec(input?.trailingCallbackPct ?? input?.callbackPct, 'trailingCallbackPct');
    if (callbackPct.lt('0.1') || callbackPct.gt('50')) {
      throw new DomainError('trailingCallbackPct must be between 0.1 and 50', 400);
    }
    const hasActivationPrice = input?.stopPrice !== undefined && input?.stopPrice !== null && input?.stopPrice !== '';
    const rawActivationPrice = hasActivationPrice ? dec(input.stopPrice, 'stopPrice') : null;
    if (rawActivationPrice !== null && rawActivationPrice.lte(ZERO)) {
      throw new DomainError('stopPrice must be positive', 400);
    }
    const activationPrice = rawActivationPrice !== null
      ? quantizePrice(rawActivationPrice, meta, Decimal.ROUND_HALF_EVEN, 'stopPrice')
      : null;

    const lockedPriceCapDec = side === 'BUY'
      ? quantizePrice(lastPrice.mul(ONE.plus(callbackPct.div(HUNDRED))).mul('1.10'), meta, Decimal.ROUND_UP, 'lockedPriceCap')
      : null;

    if (side === 'SELL') {
      const assetBal = ensureBalanceRow(db, account.id, marketRow.base_asset);
      if (dec(assetBal.free).lt(quantity)) {
        throw new DomainError(`Insufficient ${marketRow.base_asset} balance for TRAILING_STOP SELL`, 400);
      }
      updateBalanceRow(db, account.id, marketRow.base_asset, dec(assetBal.free).minus(quantity), dec(assetBal.locked).plus(quantity), dec(assetBal.avg_entry_price));
    } else {
      const usdtBal = ensureBalanceRow(db, account.id, 'USDT');
      const lockAmt = computeBuyLockUsdt(quantity, lockedPriceCapDec, reserveFeeRate);
      if (dec(usdtBal.free).lt(lockAmt)) {
        throw new DomainError(`Insufficient USDT balance for TRAILING_STOP BUY: need ${formatPrecise(lockAmt, 2, 4)} USDT`, 400);
      }
      updateBalanceRow(db, account.id, 'USDT', dec(usdtBal.free).minus(lockAmt), dec(usdtBal.locked).plus(lockAmt), ONE);
    }

    const orderId = randomUUID();
    const lockedPriceCap = lockedPriceCapDec !== null
      ? formatPrice(lockedPriceCapDec, meta.priceDecimals)
      : null;

    run(
      db,
      `INSERT INTO exsim_orders (
        id, account_id, symbol, side, order_type, time_in_force,
        quantity, filled_qty, limit_price, stop_price, trailing_callback_pct, peak_price,
        status, strategy_tag, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'TRAILING_STOP', 'GTC', ?, '0', ?, ?, ?, ?, 'NEW', ?, ?, ?)`,
      orderId, account.id, marketRow.symbol, side,
      formatQty(quantity, meta.qtyDecimals),
      lockedPriceCap,
      activationPrice ? formatPrice(activationPrice, meta.priceDecimals) : null,
      formatPrecise(callbackPct, 2, 4),
      formatPrice(lastPrice, meta.priceDecimals),
      strategyTag, ts, ts,
    );

    recordSimAudit(db, actorId, 'exchange_sim.trailing_stop_placed', orderId, {
      accountId: account.id, symbol: marketRow.symbol, side,
      trailingCallbackPct: formatPrecise(callbackPct, 2, 4),
      peakPrice: formatPrice(lastPrice, meta.priceDecimals),
    });

    return {
      order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', orderId)),
      trades: [],
      rejected: false,
    };
  });
}

export function cancelSimOrder(db, input = {}, actor) {
  const actorId = requireSuperAdmin(actor);
  assertSovereignSanitizedPayload(input, { context: 'exchange-sim.cancelSimOrder' });
  ensureExchangeSimSchema(db);
  const { accountId = 'owner-practice', orderId, cancelOcoSibling = true } = input ?? {};

  return withTransaction(db, () => {
    const account = getAccountRow(db, accountId);
    const order = get(db, 'SELECT * FROM exsim_orders WHERE id = ? AND account_id = ?', orderId, account.id);
    if (!order) throw new DomainError(`Order ${orderId} not found for account ${account.id}`, 404);
    if (!['NEW', 'PARTIALLY_FILLED'].includes(order.status)) {
      throw new DomainError(`Order ${orderId} is already ${order.status}`, 409);
    }

    const marketRow = getMarketRow(db, order.symbol);
    const remaining = dec(order.quantity).minus(dec(order.filled_qty));
    const reserveFeeRate = getReserveFeeRate(account);
    const ts = nowIso();
    const canceledIds = [order.id];

    run(db, `UPDATE exsim_orders SET status = 'CANCELED', updated_at = ? WHERE id = ?`, ts, order.id);

    let shouldUnlock = true;
    if (order.oco_group_id) {
      const openSiblings = all(
        db,
        `SELECT * FROM exsim_orders WHERE oco_group_id = ? AND id != ? AND status IN ('NEW','PARTIALLY_FILLED')`,
        order.oco_group_id, order.id,
      );
      if (cancelOcoSibling) {
        for (const sib of openSiblings) {
          run(db, `UPDATE exsim_orders SET status = 'CANCELED', updated_at = ? WHERE id = ?`, ts, sib.id);
          canceledIds.push(sib.id);
        }
      } else if (openSiblings.length > 0) {
        // Sibling remains active and holds the single OCO lock
        shouldUnlock = false;
      }
    }

    if (shouldUnlock && remaining.gt(ZERO)) {
      if (order.side === 'BUY') {
        const usdtBal = ensureBalanceRow(db, account.id, 'USDT');
        const lockPrice = order.oco_group_id
          ? getOcoGroupBuyMaxPrice(db, order.oco_group_id, dec(order.limit_price))
          : dec(order.limit_price);
        const unlockUsdt = computeBuyLockUsdt(remaining, lockPrice, reserveFeeRate);
        updateBalanceRow(db, account.id, 'USDT', dec(usdtBal.free).plus(unlockUsdt), dec(usdtBal.locked).minus(unlockUsdt), ONE);
      } else {
        const assetBal = ensureBalanceRow(db, account.id, marketRow.base_asset);
        updateBalanceRow(db, account.id, marketRow.base_asset, dec(assetBal.free).plus(remaining), dec(assetBal.locked).minus(remaining), dec(assetBal.avg_entry_price));
      }
    }

    recordSimAudit(db, actorId, 'exchange_sim.order_canceled', order.id, {
      accountId: account.id, symbol: order.symbol, canceledIds,
    });

    return {
      canceled: true,
      canceledIds,
      order: formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', order.id)),
    };
  });
}

/**
 * Evaluates all resting open orders for a given symbol against the latest OHLC candle bar.
 */
function evaluateOpenOrdersForSymbol(db, symbol, tickOpenDec, tickLowDec, tickHighDec, tickCloseDec) {
  const openOrders = all(
    db,
    `SELECT * FROM exsim_orders
     WHERE symbol = ? AND status IN ('NEW','PARTIALLY_FILLED')
     ORDER BY created_at ASC`,
    symbol,
  );
  if (openOrders.length === 0) return { triggeredOrders: [], fills: [] };

  const marketRow = getMarketRow(db, symbol);
  const meta = getMarketMeta(symbol);
  const triggeredOrders = [];
  const fills = [];
  const canceledByOco = new Set();

  for (const ord of openOrders) {
    if (canceledByOco.has(ord.id)) continue;

    // Re-check current status in DB in case sibling already canceled it
    const fresh = get(db, 'SELECT * FROM exsim_orders WHERE id = ?', ord.id);
    if (!fresh || !['NEW', 'PARTIALLY_FILLED'].includes(fresh.status)) continue;

    const account = getAccountRow(db, fresh.account_id);
    const remaining = dec(fresh.quantity).minus(dec(fresh.filled_qty));
    if (remaining.lte(ZERO)) continue;

    let shouldFill = false;
    let execPrice = tickCloseDec;
    let liquidityRole = 'MAKER';
    let slippageBpsDec = ZERO;
    let lockedBuyPrice = fresh.limit_price ? dec(fresh.limit_price) : null;

    if (fresh.order_type === 'LIMIT' || (fresh.order_type === 'OCO' && !fresh.stop_price)) {
      const limitP = dec(fresh.limit_price);
      if (fresh.side === 'BUY' && tickLowDec.lte(limitP)) {
        shouldFill = true;
        execPrice = limitP;
        liquidityRole = 'MAKER';
      } else if (fresh.side === 'SELL' && tickHighDec.gte(limitP)) {
        shouldFill = true;
        execPrice = limitP;
        liquidityRole = 'MAKER';
      }
      if (fresh.oco_group_id && fresh.side === 'BUY') {
        lockedBuyPrice = getOcoGroupBuyMaxPrice(db, fresh.oco_group_id, limitP);
      }
    } else if (fresh.order_type === 'STOP_LIMIT' || (fresh.order_type === 'OCO' && fresh.stop_price)) {
      const stopP = dec(fresh.stop_price);
      const limitP = dec(fresh.limit_price);
      if (fresh.side === 'SELL') {
        if (tickLowDec.lte(stopP) && tickHighDec.gte(limitP)) {
          shouldFill = true;
          execPrice = Decimal.min(stopP, Decimal.max(limitP, tickCloseDec));
          liquidityRole = 'TAKER';
          slippageBpsDec = stopP.gt(ZERO) ? Decimal.max(ZERO, stopP.minus(execPrice).div(stopP).mul(TEN_THOUSAND)) : ZERO;
        }
      } else if (tickHighDec.gte(stopP) && tickLowDec.lte(limitP)) {
        shouldFill = true;
        execPrice = Decimal.max(stopP, Decimal.min(limitP, tickCloseDec));
        liquidityRole = 'TAKER';
        slippageBpsDec = stopP.gt(ZERO) ? Decimal.max(ZERO, execPrice.minus(stopP).div(stopP).mul(TEN_THOUSAND)) : ZERO;
      }
      if (fresh.oco_group_id && fresh.side === 'BUY') {
        lockedBuyPrice = getOcoGroupBuyMaxPrice(db, fresh.oco_group_id, limitP);
      }
    } else if (fresh.order_type === 'TRAILING_STOP') {
      const callbackPct = dec(fresh.trailing_callback_pct);
      const activation = fresh.stop_price ? dec(fresh.stop_price) : null;
      let peak = dec(fresh.peak_price ?? tickOpenDec);
      const isBullishBar = tickCloseDec.gte(tickOpenDec);

      if (fresh.side === 'SELL') {
        const activated = !activation || tickHighDec.gte(activation) || peak.gte(activation);
        if (activated) {
          if (isBullishBar) {
            // Chronological bullish bar path: open -> low -> high -> close
            const priorTrigger = peak.mul(ONE.minus(callbackPct.div(HUNDRED)));
            if (tickLowDec.lte(priorTrigger)) {
              shouldFill = true;
              execPrice = Decimal.min(priorTrigger, tickOpenDec);
              liquidityRole = 'TAKER';
              slippageBpsDec = priorTrigger.gt(ZERO) ? Decimal.max(ZERO, priorTrigger.minus(execPrice).div(priorTrigger).mul(TEN_THOUSAND)) : ZERO;
            } else {
              const newPeak = Decimal.max(peak, tickHighDec, tickCloseDec);
              if (newPeak.gt(peak)) {
                peak = newPeak;
                run(db, 'UPDATE exsim_orders SET peak_price = ?, updated_at = ? WHERE id = ?', formatPrice(peak, meta.priceDecimals), nowIso(), fresh.id);
              }
              const postPeakTrigger = peak.mul(ONE.minus(callbackPct.div(HUNDRED)));
              if (tickCloseDec.lte(postPeakTrigger)) {
                shouldFill = true;
                execPrice = Decimal.min(postPeakTrigger, tickCloseDec);
                liquidityRole = 'TAKER';
                slippageBpsDec = postPeakTrigger.gt(ZERO) ? Decimal.max(ZERO, postPeakTrigger.minus(execPrice).div(postPeakTrigger).mul(TEN_THOUSAND)) : ZERO;
              }
            }
          } else {
            // Chronological bearish bar path: open -> high -> low -> close
            const newPeak = Decimal.max(peak, tickHighDec);
            if (newPeak.gt(peak)) {
              peak = newPeak;
              run(db, 'UPDATE exsim_orders SET peak_price = ?, updated_at = ? WHERE id = ?', formatPrice(peak, meta.priceDecimals), nowIso(), fresh.id);
            }
            const triggerPrice = peak.mul(ONE.minus(callbackPct.div(HUNDRED)));
            if (tickLowDec.lte(triggerPrice) || tickCloseDec.lte(triggerPrice)) {
              shouldFill = true;
              execPrice = Decimal.min(triggerPrice, tickCloseDec);
              liquidityRole = 'TAKER';
              slippageBpsDec = triggerPrice.gt(ZERO) ? Decimal.max(ZERO, triggerPrice.minus(execPrice).div(triggerPrice).mul(TEN_THOUSAND)) : ZERO;
            }
          }
        }
      } else {
        const activated = !activation || tickLowDec.lte(activation) || peak.lte(activation);
        if (activated) {
          if (!isBullishBar) {
            // Bearish bar path: open -> high -> low -> close
            const priorTrigger = peak.mul(ONE.plus(callbackPct.div(HUNDRED)));
            if (tickHighDec.gte(priorTrigger)) {
              shouldFill = true;
              execPrice = Decimal.max(priorTrigger, tickOpenDec);
              liquidityRole = 'TAKER';
              slippageBpsDec = priorTrigger.gt(ZERO) ? Decimal.max(ZERO, execPrice.minus(priorTrigger).div(priorTrigger).mul(TEN_THOUSAND)) : ZERO;
            } else {
              const newTrough = Decimal.min(peak, tickLowDec, tickCloseDec);
              if (newTrough.lt(peak)) {
                peak = newTrough;
                run(db, 'UPDATE exsim_orders SET peak_price = ?, updated_at = ? WHERE id = ?', formatPrice(peak, meta.priceDecimals), nowIso(), fresh.id);
              }
              const postTrigger = peak.mul(ONE.plus(callbackPct.div(HUNDRED)));
              if (tickCloseDec.gte(postTrigger)) {
                shouldFill = true;
                execPrice = Decimal.max(postTrigger, tickCloseDec);
                liquidityRole = 'TAKER';
                slippageBpsDec = postTrigger.gt(ZERO) ? Decimal.max(ZERO, execPrice.minus(postTrigger).div(postTrigger).mul(TEN_THOUSAND)) : ZERO;
              }
            }
          } else {
            // Bullish bar path: open -> low -> high -> close
            const newTrough = Decimal.min(peak, tickLowDec);
            if (newTrough.lt(peak)) {
              peak = newTrough;
              run(db, 'UPDATE exsim_orders SET peak_price = ?, updated_at = ? WHERE id = ?', formatPrice(peak, meta.priceDecimals), nowIso(), fresh.id);
            }
            const triggerPrice = peak.mul(ONE.plus(callbackPct.div(HUNDRED)));
            if (tickHighDec.gte(triggerPrice) || tickCloseDec.gte(triggerPrice)) {
              shouldFill = true;
              execPrice = Decimal.max(triggerPrice, tickCloseDec);
              liquidityRole = 'TAKER';
              slippageBpsDec = triggerPrice.gt(ZERO) ? Decimal.max(ZERO, execPrice.minus(triggerPrice).div(triggerPrice).mul(TEN_THOUSAND)) : ZERO;
            }
          }
        }
      }
    }

    if (!shouldFill) continue;

    execPrice = execPrice.toDecimalPlaces(meta.priceDecimals, Decimal.ROUND_HALF_EVEN);

    // HIGH-1 isolation: if a triggered resting BUY (e.g. TRAILING_STOP BUY on a violent upward gap)
    // exceeds its locked cap + account free USDT, expire ONLY this individual order and unlock its exact lockAmt
    // instead of throwing and rolling back the global stepMarketTick / injectBattleScenario transaction!
    if (fresh.side === 'BUY') {
      const feeRate = liquidityRole === 'MAKER' ? dec(account.maker_fee_rate) : dec(account.taker_fee_rate);
      const reserveFeeRate = getReserveFeeRate(account);
      const lockBase = lockedBuyPrice ?? execPrice;
      const lockedRelease = computeBuyLockUsdt(remaining, lockBase, reserveFeeRate);
      const estQuote = remaining.mul(execPrice);
      const estFee = estQuote.mul(feeRate);
      const requiredTotal = estQuote.plus(estFee);
      const usdtBal = ensureBalanceRow(db, account.id, 'USDT');
      const availableTotal = dec(usdtBal.free).plus(lockedRelease);

      if (requiredTotal.gt(availableTotal)) {
        const expTs = nowIso();
        run(db, `UPDATE exsim_orders SET status = 'EXPIRED', updated_at = ? WHERE id = ?`, expTs, fresh.id);
        if (fresh.oco_group_id) {
          const siblings = all(
            db,
            `SELECT id FROM exsim_orders WHERE oco_group_id = ? AND id != ? AND status IN ('NEW','PARTIALLY_FILLED')`,
            fresh.oco_group_id, fresh.id,
          );
          for (const sib of siblings) {
            run(db, `UPDATE exsim_orders SET status = 'CANCELED', updated_at = ? WHERE id = ?`, expTs, sib.id);
            canceledByOco.add(sib.id);
          }
        }
        updateBalanceRow(
          db,
          account.id,
          'USDT',
          dec(usdtBal.free).plus(lockedRelease),
          dec(usdtBal.locked).minus(lockedRelease),
          ONE,
        );
        recordSimAudit(db, 'system-matching-engine', 'ORDER_EXPIRED_INSUFFICIENT_FUNDS', fresh.id, {
          accountId: account.id,
          symbol: fresh.symbol,
          side: fresh.side,
          orderType: fresh.order_type,
          execPrice: formatPrice(execPrice, meta.priceDecimals),
          requiredUsdt: formatPrecise(requiredTotal, 2, 8),
          availableUsdt: formatPrecise(availableTotal, 2, 8),
          unlockedUsdt: formatPrecise(lockedRelease, 2, 8),
        });
        triggeredOrders.push(formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', fresh.id)));
        continue;
      }
    }

    const settlement = settleOrderFill(db, {
      account,
      marketRow,
      meta,
      orderId: fresh.id,
      side: fresh.side,
      execQty: remaining,
      execPrice,
      liquidityRole,
      slippageBpsDec,
      fromLocked: true,
      lockedPriceForBuy: lockedBuyPrice,
    });

    const prevFilled = dec(fresh.filled_qty);
    const totalFilled = prevFilled.plus(remaining);
    const prevFee = dec(fresh.fee_usdt);
    const totalFee = prevFee.plus(settlement.feeUsdt);
    const prevAvg = fresh.avg_fill_price ? dec(fresh.avg_fill_price) : ZERO;
    const newAvgFill = totalFilled.gt(ZERO)
      ? prevFilled.mul(prevAvg).plus(remaining.mul(execPrice)).div(totalFilled)
      : execPrice;

    const ts = nowIso();
    run(
      db,
      `UPDATE exsim_orders
       SET filled_qty = ?, avg_fill_price = ?, fee_usdt = ?, slippage_bps = ?, status = 'FILLED', updated_at = ?
       WHERE id = ?`,
      formatQty(totalFilled, meta.qtyDecimals),
      formatPrice(newAvgFill, meta.priceDecimals),
      formatPrecise(totalFee, 4, 8),
      formatPrecise(slippageBpsDec, 2, 2),
      ts,
      fresh.id,
    );

    // If OCO leg filled, automatically cancel sibling without unlocking twice!
    if (fresh.oco_group_id) {
      const siblings = all(
        db,
        `SELECT id FROM exsim_orders WHERE oco_group_id = ? AND id != ? AND status IN ('NEW','PARTIALLY_FILLED')`,
        fresh.oco_group_id, fresh.id,
      );
      for (const sib of siblings) {
        run(db, `UPDATE exsim_orders SET status = 'CANCELED', updated_at = ? WHERE id = ?`, ts, sib.id);
        canceledByOco.add(sib.id);
      }
    }

    triggeredOrders.push(formatOrderRow(get(db, 'SELECT * FROM exsim_orders WHERE id = ?', fresh.id)));
    fills.push(settlement.trade);
  }

  return { triggeredOrders, fills };
}

function appendOrUpdateCandles(db, symbol, meta, candleBar) {
  const { open, high, low, close, volumeQuote, takerBuyQuote } = candleBar;
  const mid = high.plus(low).div(2);
  const volumeBase = mid.gt(ZERO) ? volumeQuote.div(mid) : ZERO;

  for (const tf of EXCHANGE_SIM_TIMEFRAMES) {
    const stepMs = TIMEFRAME_MS[tf];
    const latest = get(
      db,
      'SELECT * FROM exsim_candles WHERE symbol = ? AND timeframe = ? ORDER BY open_time DESC LIMIT 1',
      symbol, tf,
    );

    if (tf === '1m' || tf === '5m') {
      // Advance a fresh bar on 1m & 5m every tick/scenario so charts & indicators immediately reflect the new bar
      const nextTime = latest ? latest.open_time + stepMs : Math.floor(Date.now() / stepMs) * stepMs;
      run(
        db,
        `INSERT OR REPLACE INTO exsim_candles (
          symbol, timeframe, open_time, open, high, low, close, volume_base, volume_quote, taker_buy_quote
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        symbol, tf, nextTime,
        formatPrice(open, meta.priceDecimals),
        formatPrice(high, meta.priceDecimals),
        formatPrice(low, meta.priceDecimals),
        formatPrice(close, meta.priceDecimals),
        formatPrecise(volumeBase, 2, 6),
        formatPrecise(volumeQuote, 2, 4),
        formatPrecise(takerBuyQuote, 2, 4),
      );
    } else if (latest) {
      // Merge into latest higher-timeframe candle
      const mergedHigh = Decimal.max(dec(latest.high), high);
      const mergedLow = Decimal.min(dec(latest.low), low);
      const mergedVolBase = dec(latest.volume_base).plus(volumeBase);
      const mergedVolQuote = dec(latest.volume_quote).plus(volumeQuote);
      const mergedTakerBuy = dec(latest.taker_buy_quote).plus(takerBuyQuote);
      run(
        db,
        `UPDATE exsim_candles
         SET high = ?, low = ?, close = ?, volume_base = ?, volume_quote = ?, taker_buy_quote = ?
         WHERE symbol = ? AND timeframe = ? AND open_time = ?`,
        formatPrice(mergedHigh, meta.priceDecimals),
        formatPrice(mergedLow, meta.priceDecimals),
        formatPrice(close, meta.priceDecimals),
        formatPrecise(mergedVolBase, 2, 6),
        formatPrecise(mergedVolQuote, 2, 4),
        formatPrecise(mergedTakerBuy, 2, 4),
        symbol, tf, latest.open_time,
      );
    }
  }
}

function getRecentAvgVolumeQuote(db, symbol, timeframe = '5m') {
  const rows = all(
    db,
    'SELECT volume_quote FROM exsim_candles WHERE symbol = ? AND timeframe = ? ORDER BY open_time DESC LIMIT 20',
    symbol, timeframe,
  );
  if (rows.length === 0) return new D('100000');
  const sum = rows.reduce((acc, r) => acc.plus(dec(r.volume_quote)), ZERO);
  return sum.div(rows.length);
}

/**
 * Advances market prices & candles realistically (correlated with BTCUSDT),
 * progresses active multi-stage battle scenarios, and evaluates ALL resting orders.
 */
export function stepMarketTick(db, input = {}, actor) {
  const actorId = requireSuperAdmin(actor);
  assertSovereignSanitizedPayload(input, { context: 'exchange-sim.stepMarketTick' });
  ensureExchangeSimSchema(db);
  const { ticks = 1, symbols = null, seed = null } = input ?? {};

  const safeTicks = Math.max(1, Math.min(100, Number(ticks) || 1));
  const targetSet = Array.isArray(symbols) && symbols.length > 0
    ? new Set(symbols.map((s) => String(s).trim().toUpperCase()))
    : null;

  return withTransaction(db, () => {
    const allMarkets = all(db, 'SELECT * FROM exsim_markets ORDER BY CASE WHEN symbol = \'BTCUSDT\' THEN 0 ELSE 1 END, symbol ASC');
    if (allMarkets.length === 0) {
      throw new DomainError('Exchange simulator is not initialized — call initializeExchangeSimEnvironment first', 409);
    }

    const allTriggered = [];
    const allFills = [];
    const scenarioTransitions = [];
    let updatedCount = 0;

    for (let t = 0; t < safeTicks; t += 1) {
      let btcReturnDec = ZERO;

      for (const mRow of allMarkets) {
        if (targetSet && !targetSet.has(mRow.symbol) && mRow.symbol !== 'BTCUSDT') continue;

        const freshRow = getMarketRow(db, mRow.symbol);
        const meta = getMarketMeta(freshRow.symbol);
        const storedMeta = parseJsonSafe(freshRow.metadata_json, {});
        const tickNum = Number(storedMeta.tickCount ?? 0) + 1;
        const rng = createPrng(`${seed ?? 'live'}:${freshRow.symbol}:${tickNum}:${t}`);

        const prevClose = dec(freshRow.last_price);
        const volSigma = dec(freshRow.volatility_bps).div(TEN_THOUSAND);
        const minTick = new D(10).pow(-meta.priceDecimals);
        const avgVol = getRecentAvgVolumeQuote(db, freshRow.symbol, '5m');

        let open = prevClose;
        let high;
        let low;
        let close;
        let volQuote;
        let takerBuyPct;
        let imbalance;
        let activeScenario = storedMeta.activeScenario ?? null;

        // Check active multi-stage scenario transitions!
        if (activeScenario && activeScenario.key === 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE') {
          if (activeScenario.stage === 1) {
            // Stage 2: Blow-off top candle with >50% upper wick + whale distribution!
            const spikePeak = prevClose.mul('1.125');
            close = prevClose.mul('1.018');
            high = spikePeak;
            low = prevClose.mul('0.996');
            volQuote = avgVol.mul('6.4');
            takerBuyPct = new D('26.40');
            imbalance = new D('-0.48');
            activeScenario = { key: 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE', stage: 2, remainingCollapseTicks: 3 };
            scenarioTransitions.push({ symbol: freshRow.symbol, scenario: activeScenario.key, stage: 'BLOWOFF_TOP_REJECTION_WICK' });
          } else if (activeScenario.stage >= 2 && activeScenario.remainingCollapseTicks > 0) {
            // Stage 3+: Violent collapse cascade (-15% per tick)
            const dropFactor = new D('0.845');
            close = Decimal.max(minTick, prevClose.mul(dropFactor));
            high = prevClose.mul('1.005');
            low = Decimal.max(minTick, close.mul('0.975'));
            volQuote = avgVol.mul('5.1');
            takerBuyPct = new D('19.50');
            imbalance = new D('-0.56');
            const left = activeScenario.remainingCollapseTicks - 1;
            activeScenario = left > 0
              ? { key: 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE', stage: activeScenario.stage + 1, remainingCollapseTicks: left }
              : null;
            scenarioTransitions.push({ symbol: freshRow.symbol, scenario: 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE', stage: 'COLLAPSE_CASCADE' });
          }
        } else if (activeScenario && activeScenario.key === 'RUG_PULL_HONEYPOT_TRAP' && activeScenario.armedDump) {
          // Rug dump executes after bait pump
          close = Decimal.max(minTick, prevClose.mul('0.35'));
          high = prevClose;
          low = Decimal.max(minTick, close.mul('0.92'));
          volQuote = avgVol.mul('7.2');
          takerBuyPct = new D('8.00');
          imbalance = new D('-0.60');
          activeScenario = null;
          scenarioTransitions.push({ symbol: freshRow.symbol, scenario: 'RUG_PULL_HONEYPOT_TRAP', stage: 'LIQUIDITY_RUG_DUMP' });
        } else {
          // Normal stochastic correlated market microstructure tick
          const z = (rng() + rng() + rng() - 1.5) * 0.92;
          const beta = dec(storedMeta.btcBeta ?? meta.btcBeta ?? '1.0');
          const squeezeDamp = freshRow.zone === 'BREAKOUT_RADAR' ? new D('0.45') : ONE;
          const idioRet = volSigma.mul(z).mul(squeezeDamp);
          const totalRet = freshRow.symbol === 'BTCUSDT'
            ? idioRet
            : btcReturnDec.mul(beta).mul('0.65').plus(idioRet);

          close = Decimal.max(minTick, prevClose.mul(ONE.plus(totalRet)));
          const bodyHigh = Decimal.max(open, close);
          const bodyLow = Decimal.min(open, close);
          const wickAmp = volSigma.mul(squeezeDamp).mul(0.55);
          high = bodyHigh.mul(ONE.plus(wickAmp.mul(rng())));
          low = Decimal.max(minTick, bodyLow.mul(ONE.minus(wickAmp.mul(rng()))));
          volQuote = avgVol.mul(new D('0.70').plus(new D(rng()).mul('0.70')));
          takerBuyPct = close.gte(open)
            ? new D('53').plus(new D(rng()).mul('16'))
            : new D('31').plus(new D(rng()).mul('16'));
          imbalance = Decimal.max(new D('-0.52'), Decimal.min(new D('0.52'), takerBuyPct.minus(50).div(100).mul('1.2')));
        }

        if (freshRow.symbol === 'BTCUSDT') {
          btcReturnDec = prevClose.gt(ZERO) ? close.minus(prevClose).div(prevClose) : ZERO;
        }

        // Skip applying non-target BTCUSDT mutation? No, if targetSet excludes BTCUSDT, only update targetSet symbols!
        if (targetSet && !targetSet.has(freshRow.symbol)) continue;

        const takerBuyQuote = volQuote.mul(takerBuyPct.div(HUNDRED));
        const newCvd = dec(freshRow.cvd_delta).plus(takerBuyQuote.mul(2).minus(volQuote));
        const newHigh24h = Decimal.max(dec(freshRow.high_24h), high);
        const newLow24h = Decimal.min(dec(freshRow.low_24h), low);
        const newVol24h = dec(freshRow.volume_24h_usdt).plus(volQuote);

        const nextMeta = { ...storedMeta, tickCount: tickNum, activeScenario };

        run(
          db,
          `UPDATE exsim_markets
           SET last_price = ?, high_24h = ?, low_24h = ?, volume_24h_usdt = ?,
               bid_ask_imbalance = ?, cvd_delta = ?, taker_buy_pct = ?, metadata_json = ?, updated_at = ?
           WHERE symbol = ?`,
          formatPrice(close, meta.priceDecimals),
          formatPrice(newHigh24h, meta.priceDecimals),
          formatPrice(newLow24h, meta.priceDecimals),
          formatPrecise(newVol24h, 2, 2),
          formatPrecise(imbalance, 4, 4),
          formatPrecise(newCvd, 2, 2),
          formatPrecise(takerBuyPct, 2, 2),
          JSON.stringify(nextMeta),
          nowIso(),
          freshRow.symbol,
        );

        appendOrUpdateCandles(db, freshRow.symbol, meta, {
          open, high, low, close, volumeQuote: volQuote, takerBuyQuote,
        });

        const evalRes = evaluateOpenOrdersForSymbol(db, freshRow.symbol, open, low, high, close);
        allTriggered.push(...evalRes.triggeredOrders);
        allFills.push(...evalRes.fills);
        updatedCount += 1;
      }
    }

    const btcRow = getMarketRow(db, 'BTCUSDT');
    const btcChange24hPct = dec(btcRow.open_24h).gt(ZERO)
      ? formatPrecise(dec(btcRow.last_price).minus(dec(btcRow.open_24h)).div(dec(btcRow.open_24h)).mul(HUNDRED), 2, 2)
      : '0.00';

    return {
      ticksExecuted: safeTicks,
      updatedSymbolsCount: updatedCount,
      triggeredOrders: allTriggered,
      fills: allFills,
      scenarioTransitions,
      btcPrice: btcRow.last_price,
      btcChange24hPct,
    };
  });
}

/**
 * Injects any of the 6 Realistic Training Battle Scenarios into live simulator state,
 * mutating market microstructure + candles and triggering any affected resting orders immediately.
 */
export function injectBattleScenario(db, input = {}, actor) {
  const actorId = requireSuperAdmin(actor);
  assertSovereignSanitizedPayload(input, { context: 'exchange-sim.injectBattleScenario' });
  ensureExchangeSimSchema(db);
  const { scenarioKey, symbol = null } = input ?? {};

  const key = String(scenarioKey ?? '').trim().toUpperCase();
  const def = EXCHANGE_SIM_SCENARIOS.find((s) => s.key === key);
  if (!def) {
    throw new DomainError(`Unknown battle scenario: ${key || '(empty)'}`, 400);
  }

  return withTransaction(db, () => {
    const targetSymbol = symbol ? String(symbol).trim().toUpperCase() : def.defaultSymbol;
    const targetRow = getMarketRow(db, targetSymbol);
    const meta = getMarketMeta(targetRow.symbol);
    const storedMeta = parseJsonSafe(targetRow.metadata_json, {});
    const prevClose = dec(targetRow.last_price);
    const minTick = new D(10).pow(-meta.priceDecimals);
    const avgVol = getRecentAvgVolumeQuote(db, targetRow.symbol, '5m');

    const affectedSymbols = [];
    const triggeredOrders = [];
    const fills = [];
    let summary = '';

    const applyCandleShock = (sym, shockOpts) => {
      const mRow = getMarketRow(db, sym);
      const mMeta = getMarketMeta(sym);
      const sMeta = parseJsonSafe(mRow.metadata_json, {});
      const open = dec(mRow.last_price);
      const close = Decimal.max(new D(10).pow(-mMeta.priceDecimals), shockOpts.close);
      const high = Decimal.max(open, close, shockOpts.high);
      const low = Decimal.max(new D(10).pow(-mMeta.priceDecimals), Decimal.min(open, close, shockOpts.low));
      const volQuote = shockOpts.volumeQuote;
      const takerBuyPct = shockOpts.takerBuyPct;
      const takerBuyQuote = volQuote.mul(takerBuyPct.div(HUNDRED));
      const cvdDelta = dec(mRow.cvd_delta).plus(takerBuyQuote.mul(2).minus(volQuote));

      const updatedMeta = {
        ...sMeta,
        ...(shockOpts.metaPatch ?? {}),
        contractProfile: { ...(sMeta.contractProfile ?? mMeta.contractProfile), ...(shockOpts.contractPatch ?? {}) },
        tickCount: Number(sMeta.tickCount ?? 0) + 1,
      };

      run(
        db,
        `UPDATE exsim_markets
         SET last_price = ?, high_24h = ?, low_24h = ?, volume_24h_usdt = ?,
             liquidity_usd = ?, spread_bps = ?, bid_ask_imbalance = ?,
             cvd_delta = ?, taker_buy_pct = ?, metadata_json = ?, updated_at = ?
         WHERE symbol = ?`,
        formatPrice(close, mMeta.priceDecimals),
        formatPrice(Decimal.max(dec(mRow.high_24h), high), mMeta.priceDecimals),
        formatPrice(Decimal.min(dec(mRow.low_24h), low), mMeta.priceDecimals),
        formatPrecise(dec(mRow.volume_24h_usdt).plus(volQuote), 2, 2),
        formatPrecise(shockOpts.liquidityUsd ?? dec(mRow.liquidity_usd), 2, 2),
        formatPrecise(shockOpts.spreadBps ?? dec(mRow.spread_bps), 1, 4),
        formatPrecise(shockOpts.imbalance, 4, 4),
        formatPrecise(cvdDelta, 2, 2),
        formatPrecise(takerBuyPct, 2, 2),
        JSON.stringify(updatedMeta),
        nowIso(),
        sym,
      );

      appendOrUpdateCandles(db, sym, mMeta, { open, high, low, close, volumeQuote: volQuote, takerBuyQuote });
      const evalRes = evaluateOpenOrdersForSymbol(db, sym, open, low, high, close);
      triggeredOrders.push(...evalRes.triggeredOrders);
      fills.push(...evalRes.fills);
      affectedSymbols.push(sym);
    };

    if (key === 'NEW_GEM_LAUNCH') {
      applyCandleShock(targetRow.symbol, {
        close: prevClose.mul('1.115'),
        high: prevClose.mul('1.124'),
        low: prevClose.mul('0.996'),
        volumeQuote: avgVol.mul('3.6'),
        takerBuyPct: new D('76.20'),
        imbalance: new D('0.44'),
        liquidityUsd: dec(targetRow.liquidity_usd).mul('1.45'),
        spreadBps: Decimal.max(new D('3.0'), dec(targetRow.spread_bps).mul('0.72')),
        contractPatch: {
          honeypot: false, mintable: false, lpLockedPct: 97, insiderBundlePct: 5,
          sellTaxPct: 0, audited: true, liveProduct: true, verifiedTeam: true,
          fundamentalScore: 94, riskVerdict: 'CLEAN_GEM',
        },
        metaPatch: { isTrapCoin: false, activeScenario: null },
      });
      summary = `Organic clean new gem launch activated on ${targetRow.symbol} (+11.5%, LP locked 97%, 3.6x volume).`;
    } else if (key === 'RUG_PULL_HONEYPOT_TRAP') {
      applyCandleShock(targetRow.symbol, {
        close: prevClose.mul('1.240'),
        high: prevClose.mul('1.420'),
        low: prevClose.mul('0.985'),
        volumeQuote: avgVol.mul('6.2'),
        takerBuyPct: new D('44.00'),
        imbalance: new D('-0.52'),
        liquidityUsd: Decimal.min(dec(targetRow.liquidity_usd), new D('280000')),
        spreadBps: new D('85.0'),
        contractPatch: {
          honeypot: true, mintable: true, lpLockedPct: 3, insiderBundlePct: 69,
          sellTaxPct: 95, audited: false, liveProduct: false, verifiedTeam: false,
          fundamentalScore: 5, riskVerdict: 'CRITICAL_HONEYPOT_VETO',
        },
        metaPatch: {
          isTrapCoin: true,
          trapType: 'HONEYPOT_WASH_PUMP_TRAP',
          activeScenario: { key: 'RUG_PULL_HONEYPOT_TRAP', armedDump: true },
        },
      });
      summary = `Honeypot & unlocked-LP scam trap deployed on ${targetRow.symbol} (fake wash spike +24%, 95% sell tax, dump armed).`;
    } else if (key === 'ALPHA_LISTING_AND_GRADUATION') {
      const nextStage = storedMeta.listingStage === 'FUTURES_CANDIDATE' ? 'SPOT_GRADUATED' : 'FUTURES_CANDIDATE';
      applyCandleShock(targetRow.symbol, {
        close: prevClose.mul('1.165'),
        high: prevClose.mul('1.182'),
        low: prevClose.mul('0.972'), // Reflects healthy pullback wick then graduation rally
        volumeQuote: avgVol.mul('4.2'),
        takerBuyPct: new D('78.50'),
        imbalance: new D('0.47'),
        liquidityUsd: dec(targetRow.liquidity_usd).mul('1.60'),
        spreadBps: Decimal.max(new D('3.5'), dec(targetRow.spread_bps).mul('0.75')),
        metaPatch: {
          listingStage: nextStage,
          graduationScore: 93,
          volume48hRetentionPct: 86,
          holdersCount: Number(storedMeta.holdersCount ?? 35000) + 14200,
          activeScenario: null,
        },
      });
      summary = `Alpha graduation rally fired on ${targetRow.symbol} -> ${nextStage} (Score 93, +16.5%, 4.2x volume).`;
    } else if (key === 'FIRST_GREEN_BREAKOUT_IGNITION') {
      // Ensure breakout cleanly clears Bollinger Upper with >= 4.5x volume and crisp full green body!
      const indBefore = getMarketCandlesWithIndicators(db, targetRow.symbol, { timeframe: '5m', limit: 30 });
      const bbUpper = indBefore.latestIndicators ? dec(indBefore.latestIndicators.bollingerUpper) : prevClose.mul('1.02');
      const targetBreakoutClose = Decimal.max(prevClose.mul('1.094'), bbUpper.mul('1.045'));
      const candleBody = targetBreakoutClose.minus(prevClose);
      applyCandleShock(targetRow.symbol, {
        close: targetBreakoutClose,
        high: targetBreakoutClose.plus(candleBody.mul('0.08')), // Very tight upper wick <= 8%!
        low: prevClose.minus(candleBody.mul('0.05')),
        volumeQuote: avgVol.mul('4.85'),
        takerBuyPct: new D('82.40'),
        imbalance: new D('0.49'),
        metaPatch: { bollingerSqueeze: false, breakoutTriggered: true, activeScenario: null },
      });
      summary = `Textbook First Green Breakout Candle ignited on ${targetRow.symbol} (4.85x volume, clean body >85%, positive CVD).`;
    } else if (key === 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE') {
      // Stage 1: sharp vertical ignition pump; subsequent ticks execute Stage 2 blowoff wick >50% + Stage 3 collapse!
      applyCandleShock(targetRow.symbol, {
        close: prevClose.mul('1.185'),
        high: prevClose.mul('1.205'),
        low: prevClose.mul('0.995'),
        volumeQuote: avgVol.mul('5.5'),
        takerBuyPct: new D('77.00'),
        imbalance: new D('0.38'),
        metaPatch: {
          activeScenario: { key: 'PUMP_AND_DUMP_BLOWOFF_COLLAPSE', stage: 1, remainingCollapseTicks: 3 },
        },
      });
      summary = `Pump & Dump Stage 1 vertical surge fired on ${targetRow.symbol} (+18.5%); next tick triggers blow-off top wick >50% & crash!`;
    } else if (key === 'BTC_FLASH_CRASH') {
      const btcRow = getMarketRow(db, 'BTCUSDT');
      const btcOpen = dec(btcRow.last_price);
      const btcCrashClose = btcOpen.mul('0.925'); // Exact -7.5% drop!
      const btcAvgVol = getRecentAvgVolumeQuote(db, 'BTCUSDT', '5m');
      applyCandleShock('BTCUSDT', {
        close: btcCrashClose,
        high: btcOpen.mul('1.001'),
        low: btcOpen.mul('0.912'),
        volumeQuote: btcAvgVol.mul('5.8'),
        takerBuyPct: new D('21.50'),
        imbalance: new D('-0.58'),
        spreadBps: dec(btcRow.spread_bps).mul('2.4'),
      });

      const otherMarkets = all(db, "SELECT symbol, last_price, spread_bps, metadata_json FROM exsim_markets WHERE symbol != 'BTCUSDT'");
      for (const om of otherMarkets) {
        const omMeta = getMarketMeta(om.symbol);
        const omStored = parseJsonSafe(om.metadata_json, {});
        const beta = dec(omStored.btcBeta ?? omMeta.btcBeta ?? '1.25');
        const dropPct = Decimal.min(new D('0.18'), new D('0.075').mul(beta));
        const omOpen = dec(om.last_price);
        const omClose = Decimal.max(new D(10).pow(-omMeta.priceDecimals), omOpen.mul(ONE.minus(dropPct)));
        const omAvgVol = getRecentAvgVolumeQuote(db, om.symbol, '5m');
        applyCandleShock(om.symbol, {
          close: omClose,
          high: omOpen.mul('1.002'),
          low: Decimal.max(new D(10).pow(-omMeta.priceDecimals), omClose.mul('0.982')),
          volumeQuote: omAvgVol.mul('4.3'),
          takerBuyPct: new D('23.00'),
          imbalance: new D('-0.52'),
          spreadBps: dec(om.spread_bps).mul('1.9'),
        });
      }
      summary = `BTC Flash Crash (-7.5%) shocked BTCUSDT and dragged all ${otherMarkets.length} correlated altcoins down.`;
    }

    recordSimAudit(db, actorId, `exchange_sim.scenario.${key.toLowerCase()}`, targetRow.symbol, {
      scenarioKey: key,
      targetSymbol: targetRow.symbol,
      affectedCount: affectedSymbols.length,
      triggeredOrdersCount: triggeredOrders.length,
      summary,
    });

    const updatedMarket = getMarketRow(db, targetRow.symbol);
    return {
      scenarioKey: key,
      targetSymbol: targetRow.symbol,
      summary,
      affectedSymbolsCount: affectedSymbols.length,
      newLastPrice: updatedMarket.last_price,
      triggeredOrders,
      fills,
    };
  });
}

function formatMarketSummary(m) {
  const open24h = dec(m.open_24h);
  const last = dec(m.last_price);
  const change24hPct = open24h.gt(ZERO)
    ? formatPrecise(last.minus(open24h).div(open24h).mul(HUNDRED), 2, 2)
    : '0.00';
  return {
    symbol: m.symbol,
    baseAsset: m.base_asset,
    quoteAsset: m.quote_asset,
    zone: m.zone,
    chain: m.chain,
    lastPrice: m.last_price,
    open24h: m.open_24h,
    high24h: m.high_24h,
    low24h: m.low_24h,
    change24hPct,
    volume24hUsdt: m.volume_24h_usdt,
    liquidityUsd: m.liquidity_usd,
    spreadBps: m.spread_bps,
    volatilityBps: m.volatility_bps,
    bidAskImbalance: m.bid_ask_imbalance,
    cvdDelta: m.cvd_delta,
    takerBuyPct: m.taker_buy_pct,
    metadata: parseJsonSafe(m.metadata_json, {}),
    status: m.status,
    updatedAt: m.updated_at,
  };
}

/**
 * Single fast snapshot returning everything the «جنان تداول» UI needs.
 */
export function getExchangeSimSnapshot(db, { accountId = 'owner-practice', symbol = 'BTCUSDT', timeframe = '5m', limit = 80 } = {}) {
  ensureExchangeSimSchema(db);
  const marketRows = all(db, 'SELECT * FROM exsim_markets ORDER BY zone ASC, symbol ASC');
  if (marketRows.length === 0) {
    return {
      initialized: false,
      branding: EXCHANGE_SIM_BRANDING,
      mode: 'PAPER_TRAINING_ONLY',
      markets: [],
      accounts: [],
      recentEvents: [],
    };
  }

  const markets = marketRows.map(formatMarketSummary);
  const selectedSym = markets.some((m) => m.symbol === String(symbol).toUpperCase())
    ? String(symbol).toUpperCase()
    : markets[0].symbol;
  const selectedMarket = markets.find((m) => m.symbol === selectedSym);

  const orderbook = getMarketOrderbook(db, selectedSym, { levels: 15 });
  const candleBundle = getMarketCandlesWithIndicators(db, selectedSym, { timeframe, limit });
  const portfolio = getAccountPortfolio(db, accountId);

  const accounts = all(db, 'SELECT id, label, owner_type, squad_key, initial_usdt, mode FROM exsim_accounts ORDER BY owner_type ASC, id ASC')
    .map((a) => ({
      id: a.id,
      label: a.label,
      ownerType: a.owner_type,
      squadKey: a.squad_key,
      initialUsdt: a.initial_usdt,
      mode: a.mode,
    }));

  const orderHistory = all(
    db,
    'SELECT * FROM exsim_orders WHERE account_id = ? ORDER BY created_at DESC LIMIT 50',
    portfolio.account.id,
  ).map(formatOrderRow);

  const tradeHistory = all(
    db,
    'SELECT * FROM exsim_trades WHERE account_id = ? ORDER BY executed_at DESC LIMIT 50',
    portfolio.account.id,
  ).map(formatTradeRow);

  const recentMarketTrades = all(
    db,
    'SELECT * FROM exsim_trades WHERE symbol = ? ORDER BY executed_at DESC LIMIT 30',
    selectedSym,
  ).map(formatTradeRow);

  const recentEvents = all(
    db,
    'SELECT * FROM exsim_events_audit ORDER BY created_at DESC LIMIT 30',
  ).map((e) => ({
    id: e.id,
    actorId: e.actor_id,
    action: e.action,
    entityId: e.entity_id,
    metadata: parseJsonSafe(e.metadata_json, {}),
    createdAt: e.created_at,
  }));

  return {
    initialized: true,
    branding: EXCHANGE_SIM_BRANDING,
    feeSchedule: EXCHANGE_SIM_FEE_SCHEDULE,
    scenarios: EXCHANGE_SIM_SCENARIOS,
    zones: EXCHANGE_SIM_ZONES,
    orderTypes: EXCHANGE_SIM_ORDER_TYPES,
    mode: 'PAPER_TRAINING_ONLY',
    selectedSymbol: selectedSym,
    timeframe,
    selectedMarket,
    markets,
    orderbook,
    candles: candleBundle.candles,
    latestIndicators: candleBundle.latestIndicators,
    recentMarketTrades,
    portfolio,
    accounts,
    openOrders: portfolio.openOrders,
    orderHistory,
    tradeHistory,
    recentEvents,
  };
}
