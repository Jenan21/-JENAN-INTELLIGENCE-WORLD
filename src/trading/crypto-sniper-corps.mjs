/* PROPRIETARY AND CONFIDENTIAL: This source code is the exclusive property and trade secret of Jenan PRO. Unauthorized copying, disclosure, or distribution is strictly prohibited. Architecture by Khaled (Abu Abdullah). */
/**
 * JENAN SECRET INTELLIGENCE WORLD — Sovereign Crypto Alpha, Breakout & Tactical Sniper Corps.
 *
 * Strictly Defensive Intelligence, Quantitative Strategy & Paper-Trading Simulation Engine:
 *   - `mode: 'PAPER_SIMULATION_ONLY'` (ZERO wallet private keys, ZERO live exchange orders,
 *     ZERO external paid API calls).
 *   - 5 Core Specialized Squads (with dynamic 6th+ squad expansion by Supreme Command):
 *       1. LAUNCH_FUNDAMENTAL_SNIPER — New Coin Launch & Project Fundamental Sniping (30%)
 *       2. BINANCE_ALPHA_SNIPER — Binance Alpha Graduation & Reaccumulation Sniping (25%)
 *       3. FIRST_BREAKOUT_CANDLE_SNIPER — First Green Ignition Candle & Microstructure (25%)
 *       4. RISK_AND_ANTI_FRAUD_SHIELD — Capital Preservation Reserve & Dark Anti-Scam VETO (20%)
 *       5. SUPREME_COMMAND_OVERSIGHT — Supervision, Allocation, Accountability, Retraining & Expansion (0%)
 *   - 14 Institutional Veteran Strategies (`STRAT-01..STRAT-14`), including Capital Preservation
 *     First AND Tactical Early-Rise Hit-and-Run (`STRAT-02` + `STRAT-05` + `STRAT-12`) to capture
 *     profitable early waves with fast TP1 principal recovery and exit BEFORE collapse.
 *   - 12 Specialized Crypto/Command Custom Genes paired with all 26 Dark-Genome genes (including
 *     all 6 mandatory non-removable `dark-guard` containment genes; `UNBOUNDED_SOVEREIGN` blocked).
 *   - Exact `decimal.js` financial arithmetic (34-digit precision, ROUND_HALF_EVEN — zero float drift).
 *   - Zero customer PII (`assertSovereignSanitizedPayload` on every write & evaluation).
 *   - AES-256-GCM at-rest field encryption via `sealJsonField` / `openJsonField` for sensitive
 *     evaluation plans (`plan_json`) and accountability records (`details_json`).
 *   - Fail-closed Global Kill-Switch (`executive_kill_switches`) enforcement on every evaluation
 *     and paper-position action.
 *   - Schema-only initialization (`ensureCryptoSniperCorpsSchema(db)` creates ZERO automatic rows).
 */
import { randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { openJsonField, sealJsonField } from '../security/record-cipher.mjs';
import { ensureExecutiveCommandSchema } from '../executive/executive-command-service.mjs';
import {
  ensureCustomGenomeSchema,
  registerCustomGene,
} from '../factory/custom-genome-composer.mjs';
import {
  DARK_SPECIALIST_LINEAGES,
  auditDarkRobotContainment,
  ensureDarkGenomeForgeSchema,
  manufactureDarkGenomeRobot,
  seedDarkGenePool,
} from '../factory/dark-genome-forge.mjs';
import { sendFactoryRobotToAcademy } from '../academy/academy-self-evolution-engine.mjs';
import { recordMissionPerformance } from '../evolution/robot-evolution-and-rd-engine.mjs';
import {
  broadcastRobotExperience,
  ensureEncyclopediaAndExperienceSchema,
  registerEncyclopediaDomain,
} from '../knowledge/encyclopedia-and-experience-hub.mjs';

const FinDecimal = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });

const ZERO = new FinDecimal(0);
const ONE = new FinDecimal(1);
const HUNDRED = new FinDecimal(100);
const TEN_THOUSAND = new FinDecimal(10000);

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_crypto_corps_${++spSeq}`;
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

function requireOwner(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required for Crypto Sniper Corps operations', 403);
  }
}

function cleanText(val, key, max = 240) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

function cleanSquadKey(val) {
  const s = cleanText(val, 'squadKey', 80).toUpperCase().replace(/[^A-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!/^[A-Z][A-Z0-9_]{2,79}$/.test(s)) {
    throw new DomainError(`Invalid squadKey: ${val}`, 400);
  }
  return s;
}

function D(val, label = 'number') {
  if (val instanceof FinDecimal) {
    if (!val.isFinite()) throw new DomainError(`Non-finite decimal for ${label}`, 400);
    return val;
  }
  if (val === null || val === undefined || val === '') {
    throw new DomainError(`Missing numeric value for ${label}`, 400);
  }
  try {
    const d = new FinDecimal(String(val).trim());
    if (!d.isFinite()) throw new DomainError(`Non-finite value for ${label}`, 400);
    return d;
  } catch {
    throw new DomainError(`Invalid numeric value for ${label}: ${val}`, 400);
  }
}

function optD(val, fallback) {
  if (val === null || val === undefined || val === '') return D(fallback);
  return D(val);
}

function fmt2(d) {
  return D(d).toFixed(2);
}

function fmt4(d) {
  return D(d).toFixed(4);
}

function fmt8(d) {
  return D(d).toFixed(8);
}

function clampD(val, minVal, maxVal) {
  const d = D(val);
  const lo = D(minVal);
  const hi = D(maxVal);
  if (d.lt(lo)) return lo;
  if (d.gt(hi)) return hi;
  return d;
}

const VALID_LINEAGE_SET = new Set(DARK_SPECIALIST_LINEAGES.map((l) => l.lineageKey));

// ============================================================================
// A. MARKET REGIMES & ACCOUNTABILITY ERROR CODES
// ============================================================================

export const MARKET_REGIMES = Object.freeze({
  BULL_EXPANSION: Object.freeze({
    key: 'BULL_EXPANSION',
    nameAr: 'توسّع صاعد (Bull Expansion)',
    nameEn: 'Bull Market Expansion',
    riskMultiplier: '1.00',
    minShieldReservePct: '15.00',
    maxConcurrentHeatPct: '10.00',
    allowNewEntries: true,
  }),
  RANGE_CHOP: Object.freeze({
    key: 'RANGE_CHOP',
    nameAr: 'تذبذب عرضي (Range Chop)',
    nameEn: 'Sideways Range & Chop',
    riskMultiplier: '0.70',
    minShieldReservePct: '25.00',
    maxConcurrentHeatPct: '7.00',
    allowNewEntries: true,
  }),
  BEAR_STRESS: Object.freeze({
    key: 'BEAR_STRESS',
    nameAr: 'ضغط هابط (Bear Stress)',
    nameEn: 'Bear Stress & Defensive Posture',
    riskMultiplier: '0.45',
    minShieldReservePct: '40.00',
    maxConcurrentHeatPct: '4.50',
    allowNewEntries: true,
  }),
  FLASH_CRASH: Object.freeze({
    key: 'FLASH_CRASH',
    nameAr: 'انهيار خاطف (Flash Crash — حظر دخول جديد)',
    nameEn: 'BTC Flash Crash — Hard Entry Freeze',
    riskMultiplier: '0.00',
    minShieldReservePct: '50.00',
    maxConcurrentHeatPct: '0.00',
    allowNewEntries: false,
  }),
});

export const ACCOUNTABILITY_ERROR_CODES = Object.freeze([
  'CHASING_EXTENDED_PUMP',
  'IGNORED_CONTRACT_RISK',
  'STOP_LOSS_BREACH',
  'MISSED_EXIT_BEFORE_COLLAPSE',
  'FAKEOUT_ENTRY',
  'OVER_CONCENTRATION',
  'SLIPPAGE_OVERRUN',
  'PREMATURE_PANIC_EXIT',
  'UNVERIFIED_TEAM_CLAIM',
  'REGIME_RULE_VIOLATION',
]);

const ACCOUNTABILITY_ERROR_SET = new Set(ACCOUNTABILITY_ERROR_CODES);

// ============================================================================
// B. 5 CORE SQUADS (DEFAULT ALLOCATIONS SUM TO EXACT 100.00%)
// ============================================================================

export const CRYPTO_CORPS_SQUADS = Object.freeze([
  Object.freeze({
    squadKey: 'LAUNCH_FUNDAMENTAL_SNIPER',
    code: 'SQUAD-01',
    nameAr: 'فريق قنص العملات فور ظهورها وتقييم المشاريع',
    nameEn: 'Launch Fundamental & Gem Sniper Squad',
    defaultAllocationPct: '30.00',
    minAllocationPct: '10.00',
    maxAllocationPct: '45.00',
    horizon: 'EARLY_LAUNCH_TO_LONG_TERM',
    lineages: Object.freeze([
      'crypto-assets-researcher',
      'smart-contract-assurance-reviewer',
      'public-source-intelligence-researcher',
    ]),
    strategyKeys: Object.freeze([
      'launch_fundamental_gem_dca',
      'early_launch_hit_and_run',
      'smart_money_whale_accumulation_shadow',
      'narrative_rotation_leader_capture',
      'scaled_take_profit_and_free_ride',
      'blow_off_top_and_whale_exit_shield',
      'unlock_and_dilution_preemptive_hedge',
    ]),
    isShieldReserve: false,
    isCommandOversight: false,
  }),
  Object.freeze({
    squadKey: 'BINANCE_ALPHA_SNIPER',
    code: 'SQUAD-02',
    nameAr: 'فريق عملات منصة Binance Alpha',
    nameEn: 'Binance Alpha Graduation & Momentum Sniper Squad',
    defaultAllocationPct: '25.00',
    minAllocationPct: '10.00',
    maxAllocationPct: '40.00',
    horizon: 'SHORT_TO_MEDIUM_TERM',
    lineages: Object.freeze([
      'crypto-assets-researcher',
      'fraud-intelligence-analyst',
      'paper-trading-simulator',
    ]),
    strategyKeys: Object.freeze([
      'binance_alpha_pullback_reaccumulation',
      'binance_alpha_graduation_frontrun',
      'early_launch_hit_and_run',
      'narrative_rotation_leader_capture',
      'scaled_take_profit_and_free_ride',
      'blow_off_top_and_whale_exit_shield',
    ]),
    isShieldReserve: false,
    isCommandOversight: false,
  }),
  Object.freeze({
    squadKey: 'FIRST_BREAKOUT_CANDLE_SNIPER',
    code: 'SQUAD-03',
    nameAr: 'فريق قنص أول شمعة ارتفاع وزخم الاختراق',
    nameEn: 'First Breakout Candle & Microstructure Sniper Squad',
    defaultAllocationPct: '25.00',
    minAllocationPct: '10.00',
    maxAllocationPct: '40.00',
    horizon: 'SHORT_TERM_SCALP_AND_SWING',
    lineages: Object.freeze([
      'paper-trading-simulator',
      'fraud-intelligence-analyst',
    ]),
    strategyKeys: Object.freeze([
      'first_green_ignition_candle',
      'multi_tf_momentum_cascade',
      'orderflow_cvd_imbalance_scalp',
      'post_dip_liquidity_sweep_reversal',
      'early_launch_hit_and_run',
      'blow_off_top_and_whale_exit_shield',
    ]),
    isShieldReserve: false,
    isCommandOversight: false,
  }),
  Object.freeze({
    squadKey: 'RISK_AND_ANTI_FRAUD_SHIELD',
    code: 'SQUAD-04',
    nameAr: 'درع حماية رأس المال والاحتواء الظلامي',
    nameEn: 'Capital Preservation Reserve & Anti-Fraud Dark Shield',
    defaultAllocationPct: '20.00',
    minAllocationPct: '15.00',
    maxAllocationPct: '100.00',
    horizon: 'PORTFOLIO_WIDE_GUARD',
    lineages: Object.freeze([
      'portfolio-risk-observer',
      'smart-contract-assurance-reviewer',
    ]),
    strategyKeys: Object.freeze([
      'blow_off_top_and_whale_exit_shield',
      'unlock_and_dilution_preemptive_hedge',
      'btc_regime_adaptive_throttle',
    ]),
    isShieldReserve: true,
    isCommandOversight: false,
  }),
  Object.freeze({
    squadKey: 'SUPREME_COMMAND_OVERSIGHT',
    code: 'SQUAD-05',
    nameAr: 'فريق القيادة العليا والإشراف والمحاسبة والتوسّع',
    nameEn: 'Supreme Command Oversight, Accountability & Dynamic Expansion Squad',
    defaultAllocationPct: '0.00',
    minAllocationPct: '0.00',
    maxAllocationPct: '0.00',
    horizon: 'STRATEGIC_COMMAND_AND_EXPANSION',
    lineages: Object.freeze([
      'defensive-intelligence-orchestrator',
      'portfolio-risk-observer',
    ]),
    strategyKeys: Object.freeze([
      'btc_regime_adaptive_throttle',
      'scaled_take_profit_and_free_ride',
      'unlock_and_dilution_preemptive_hedge',
      'blow_off_top_and_whale_exit_shield',
    ]),
    isShieldReserve: false,
    isCommandOversight: true,
  }),
]);

const CORE_SQUAD_BY_KEY = new Map(CRYPTO_CORPS_SQUADS.map((s) => [s.squadKey, s]));

// ============================================================================
// C. 14 VETERAN INSTITUTIONAL STRATEGIES (LONG-TERM + SHORT-TERM + HIT-AND-RUN)
// ============================================================================

export const CRYPTO_VETERAN_STRATEGIES = Object.freeze([
  Object.freeze({
    strategyKey: 'launch_fundamental_gem_dca',
    code: 'STRAT-01',
    titleAr: 'قنص الإطلاق الجوهري وتجميع 3 شرائح (Launch Fundamental Gem DCA)',
    titleEn: 'Launch Fundamental Gem 3-Tranche DCA',
    squadKeys: Object.freeze(['LAUNCH_FUNDAMENTAL_SNIPER']),
    horizon: 'MEDIUM_TO_LONG_TERM',
    riskPerTradePct: '1.00',
    defaultStopLossPct: '10.00',
    minRiskReward: '2.50',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.00', exitPct: '40.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '4.00', exitPct: '35.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '7.50', exitPct: '25.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '12.00',
    invalidationRulesAr: Object.freeze([
      'كسر قاع قاعدة التجميع الأساسية بإغلاق 4 ساعات مع تضخم حجم البيع.',
      'ثبوت تلاعب في العقد الذكي أو سحب سيولة مفاجئ يتجاوز 15%.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'تدفق محافظ الفريق أو الحيتان إلى المنصات المركزية فوق 2.5% من المعروض المتداول.',
      'تدهور نظام BTC إلى FLASH_CRASH مع فقدان دعم السيولة.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS']),
  }),
  Object.freeze({
    strategyKey: 'early_launch_hit_and_run',
    code: 'STRAT-02',
    titleAr: 'الضرب السريع للارتفاع المبكر والخروج قبل الانهيار (Early Launch Hit-and-Run)',
    titleEn: 'Early Launch Hit-and-Run & Pre-Collapse Exit',
    squadKeys: Object.freeze(['LAUNCH_FUNDAMENTAL_SNIPER', 'BINANCE_ALPHA_SNIPER', 'FIRST_BREAKOUT_CANDLE_SNIPER']),
    horizon: 'SHORT_TERM_TACTICAL',
    riskPerTradePct: '0.65',
    defaultStopLossPct: '6.50',
    minRiskReward: '2.20',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.00', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '4.00', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '7.00', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '7.00',
    invalidationRulesAr: Object.freeze([
      'عدم مطاردة أي عملة صعدت أكثر من 35% من قاعدة الانطلاق دون تصحيح صحي.',
      'إيقاف فوري عند كسر قاع شمعة الاشتعال أو انخفاض السيولة عن 50 ألف دولار.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'ظهور فتيل علوي يتجاوز 45% من جسم الشمعة مع حجم ذروة تصريفي (Climax Volume).',
      'انقلاب تدفق الأوامر CVD إلى السالب مع تدفق حيتان فوري إلى المنصات.',
      'تراجع البيتكوين بأكثر من 3% خلال ساعة واحدة.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP']),
  }),
  Object.freeze({
    strategyKey: 'binance_alpha_pullback_reaccumulation',
    code: 'STRAT-03',
    titleAr: 'إعادة التجميع بعد تصحيح إدراج Binance Alpha',
    titleEn: 'Binance Alpha Pullback & Higher-Low Reaccumulation',
    squadKeys: Object.freeze(['BINANCE_ALPHA_SNIPER']),
    horizon: 'SHORT_TO_MEDIUM_TERM',
    riskPerTradePct: '0.85',
    defaultStopLossPct: '8.00',
    minRiskReward: '2.50',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.00', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '3.80', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '6.50', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '8.50',
    invalidationRulesAr: Object.freeze([
      'رفض الشراء على الشمعة الإعلانية العمودية الأولى قبل تكوين قاع أعلى واضح.',
      'كسر القاع الأعلى مع ارتفاع حجم البيع الصافي.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'توقف نمو المحافظ الذكية أو تسارع خروج السيولة من أزواج Binance Alpha.',
      'انكشاف تداول غسيل (Wash Trading) يتجاوز 45%.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS']),
  }),
  Object.freeze({
    strategyKey: 'binance_alpha_graduation_frontrun',
    code: 'STRAT-04',
    titleAr: 'استباق تدرّج عملات Binance Alpha نحو Futures و Spot',
    titleEn: 'Binance Alpha to Futures/Spot Graduation Frontrun',
    squadKeys: Object.freeze(['BINANCE_ALPHA_SNIPER']),
    horizon: 'SHORT_TO_MEDIUM_TERM',
    riskPerTradePct: '0.90',
    defaultStopLossPct: '8.00',
    minRiskReward: '2.80',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.20', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '4.50', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '8.00', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '9.00',
    invalidationRulesAr: Object.freeze([
      'تراجع احتمالية التدرج دون 60% أو هبوط حجم التداول 24 ساعة بأكثر من 50% لثلاثة أيام.',
      'فقدان الدعم الهيكلي اليومي.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'حدوث طفرة بيع على الخبر (Sell-the-News) فور إعلان الإدراج مع فتيل علوي حاد.',
      'تدفق محافظ صناع السوق المبكرين للبيع المكثف.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP']),
  }),
  Object.freeze({
    strategyKey: 'first_green_ignition_candle',
    code: 'STRAT-05',
    titleAr: 'قنص أول شمعة خضراء للاشتعال والاختراق من الانضغاط',
    titleEn: 'First Green Ignition Candle Breakout',
    squadKeys: Object.freeze(['FIRST_BREAKOUT_CANDLE_SNIPER']),
    horizon: 'SHORT_TERM_SCALP_AND_SWING',
    riskPerTradePct: '0.75',
    defaultStopLossPct: '6.00',
    minRiskReward: '2.40',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '1.80', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '3.50', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '6.00', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '6.50',
    invalidationRulesAr: Object.freeze([
      'اشتراط حجم تداول >= 3 أضعاف المتوسط وجسم شمعة قوي >= 65% وفتيل علوي <= 25%.',
      'الإلغاء الفوري عند فشل الحفاظ على منتصف شمعة الاشتعال في الشمعة التالية.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'شمعة ابتلاع بيعي بحجم أعلى من شمعة الاختراق.',
      'انقلاب فوري في توازن دفتر الأوامر لصالح العروض البيعية.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP']),
  }),
  Object.freeze({
    strategyKey: 'multi_tf_momentum_cascade',
    code: 'STRAT-06',
    titleAr: 'شلال الزخم متعدد الفواصل (1m / 5m / 15m / 1h)',
    titleEn: 'Multi-Timeframe Momentum Cascade & Retest',
    squadKeys: Object.freeze(['FIRST_BREAKOUT_CANDLE_SNIPER']),
    horizon: 'SHORT_TERM_SCALP_AND_SWING',
    riskPerTradePct: '0.80',
    defaultStopLossPct: '6.50',
    minRiskReward: '2.50',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.00', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '3.60', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '5.50', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '7.00',
    invalidationRulesAr: Object.freeze([
      'تعارض اتجاه فاصل الساعة مع اختراق الدقائق الخمس.',
      'إغلاق 15 دقيقة تحت منطقة إعادة الاختبار.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'انفراج سلبي (Bearish Divergence) متزامن على 15m و 1h.',
      'تسارع هبوط البيتكوين وكسر دعم اللحظة.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP']),
  }),
  Object.freeze({
    strategyKey: 'orderflow_cvd_imbalance_scalp',
    code: 'STRAT-07',
    titleAr: 'مضاربة اختلال تدفق الأوامر وCVD الموجب',
    titleEn: 'Orderflow CVD & Bid/Ask Imbalance Scalp',
    squadKeys: Object.freeze(['FIRST_BREAKOUT_CANDLE_SNIPER']),
    horizon: 'ULTRA_SHORT_SCALP',
    riskPerTradePct: '0.60',
    defaultStopLossPct: '4.50',
    minRiskReward: '2.50',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '1.80', exitPct: '55.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '3.00', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '4.80', exitPct: '15.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '5.00',
    invalidationRulesAr: Object.freeze([
      'اختفاء جدران الشراء أو انقلاب نسبة العروض إلى الطلبات.',
      'اتساع الفارق السعري (Spread) فوق 0.40%.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'تحوّل CVD الفوري إلى سالب حاد مع امتصاص شرائي فاشل.',
      'ارتفاع الانزلاق السعري فوق 1.2%.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS']),
  }),
  Object.freeze({
    strategyKey: 'smart_money_whale_accumulation_shadow',
    code: 'STRAT-08',
    titleAr: 'تتبّع تجميع الأموال الذكية والحيتان على السلسلة قبل الاختراق',
    titleEn: 'On-Chain Smart Money & Whale Accumulation Shadow',
    squadKeys: Object.freeze(['LAUNCH_FUNDAMENTAL_SNIPER', 'BINANCE_ALPHA_SNIPER']),
    horizon: 'MEDIUM_TERM_SWING',
    riskPerTradePct: '0.90',
    defaultStopLossPct: '9.00',
    minRiskReward: '2.60',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.20', exitPct: '45.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '4.20', exitPct: '35.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '7.00', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '10.00',
    invalidationRulesAr: Object.freeze([
      'توقف التجميع الصافي من محافظ الأموال الذكية لمدة 48 ساعة متتالية.',
      'تحويل أكثر من 30% من رصيد المحافظ المتتبّعة إلى منصات التداول.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'بيع متزامن من أكثر من 3 محافظ ذكية كبرى خلال نافذة واحدة.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS']),
  }),
  Object.freeze({
    strategyKey: 'narrative_rotation_leader_capture',
    code: 'STRAT-09',
    titleAr: 'قنص القائد القطاعي أثناء دوران السيولة (AI / RWA / DePIN / DeFi / L2)',
    titleEn: 'Sector Narrative Rotation Leader Capture',
    squadKeys: Object.freeze(['LAUNCH_FUNDAMENTAL_SNIPER', 'BINANCE_ALPHA_SNIPER']),
    horizon: 'MEDIUM_TERM_SWING',
    riskPerTradePct: '0.85',
    defaultStopLossPct: '8.50',
    minRiskReward: '2.50',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.00', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '4.00', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '6.80', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '9.00',
    invalidationRulesAr: Object.freeze([
      'انتقال السيولة إلى قطاع منافس مع ضعف الأداء النسبي مقابل ETH/SOL/BTC.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'انهيار العملة القائدة في القطاع بأكثر من 12% خلال جلسة واحدة.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP']),
  }),
  Object.freeze({
    strategyKey: 'post_dip_liquidity_sweep_reversal',
    code: 'STRAT-10',
    titleAr: 'انعكاس ما بعد كنس السيولة وضرب الوقف واستعادة المستوى بحجم عالٍ',
    titleEn: 'Post-Dip Liquidity Sweep & High-Volume Reclaim Reversal',
    squadKeys: Object.freeze(['FIRST_BREAKOUT_CANDLE_SNIPER']),
    horizon: 'SHORT_TERM_SWING',
    riskPerTradePct: '0.75',
    defaultStopLossPct: '5.50',
    minRiskReward: '2.60',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.00', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '3.50', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '5.50', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '6.50',
    invalidationRulesAr: Object.freeze([
      'العودة تحت ذيل كنس السيولة (Sweep Low) بإغلاق مؤكد.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'فشل استعادة السيولة مع تجدد موجة تصفية عامة في السوق.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS']),
  }),
  Object.freeze({
    strategyKey: 'scaled_take_profit_and_free_ride',
    code: 'STRAT-11',
    titleAr: 'جني الأرباح المتدرّج واسترجاع رأس المال والرحلة المجانية (50% / 30% / 20%)',
    titleEn: 'Scaled Take-Profit & Principal-Protected Free Ride',
    squadKeys: Object.freeze(['LAUNCH_FUNDAMENTAL_SNIPER', 'BINANCE_ALPHA_SNIPER', 'SUPREME_COMMAND_OVERSIGHT']),
    horizon: 'PORTFOLIO_EXIT_DISCIPLINE',
    riskPerTradePct: '0.80',
    defaultStopLossPct: '7.50',
    minRiskReward: '2.40',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '2.00', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '3.80', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '6.50', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '8.00',
    invalidationRulesAr: Object.freeze([
      'يُمنع منعًا باتًا تحريك وقف الخسارة إلى الخلف بعد بلوغ TP1 وتأمين نقطة التعادل.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'ضرب الوقف المتحرّك أو إشارة قمة تصريفية على حصة الـ 20% المتبقية.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS']),
  }),
  Object.freeze({
    strategyKey: 'blow_off_top_and_whale_exit_shield',
    code: 'STRAT-12',
    titleAr: 'درع الخروج الاستباقي قبل الانهيار وقمة الذروة التصريفية',
    titleEn: 'Blow-Off Top & Whale Exit Pre-Collapse Shield',
    squadKeys: Object.freeze([
      'RISK_AND_ANTI_FRAUD_SHIELD',
      'LAUNCH_FUNDAMENTAL_SNIPER',
      'BINANCE_ALPHA_SNIPER',
      'FIRST_BREAKOUT_CANDLE_SNIPER',
      'SUPREME_COMMAND_OVERSIGHT',
    ]),
    horizon: 'DEFENSIVE_EXIT_SHIELD',
    riskPerTradePct: '0.50',
    defaultStopLossPct: '5.00',
    minRiskReward: '2.00',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '1.50', exitPct: '60.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '2.50', exitPct: '25.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '4.00', exitPct: '15.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '5.50',
    invalidationRulesAr: Object.freeze([
      'الأولوية المطلقة لحفظ الأرباح ورأس المال عند تزامن إشارتين من إشارات الانهيار.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'شمعة ذروة بحجم غير طبيعي وفتيل علوي > 45%.',
      'تدفق حيتان فوري إلى المنصات + انقلاب CVD إلى سالب.',
      'سحب سيولة من المجمع >= 20% أو انهيار BTC المفاجئ.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS', 'FLASH_CRASH']),
  }),
  Object.freeze({
    strategyKey: 'unlock_and_dilution_preemptive_hedge',
    code: 'STRAT-13',
    titleAr: 'التحوّط الاستباقي قبل فك قفل العملات والتخفيف السعري (>= 3% Cliff Unlock)',
    titleEn: 'Cliff Token Unlock & Supply Dilution Preemptive Hedge',
    squadKeys: Object.freeze(['RISK_AND_ANTI_FRAUD_SHIELD', 'LAUNCH_FUNDAMENTAL_SNIPER', 'SUPREME_COMMAND_OVERSIGHT']),
    horizon: 'RISK_OVERLAY',
    riskPerTradePct: '0.50',
    defaultStopLossPct: '7.00',
    minRiskReward: '2.20',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '1.80', exitPct: '60.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '3.00', exitPct: '25.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '4.50', exitPct: '15.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '7.00',
    invalidationRulesAr: Object.freeze([
      'خفض المخاطرة تلقائيًا بنسبة 50% عند فك قفل 3%–4.99% خلال 7 أيام.',
      'حظر دخول جديد تلقائيًا عند فك قفل >= 5% خلال 7 أيام.',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'تفعيل محافظ المستثمرين المبكرين قبل 72 ساعة من موعد فك القفل.',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS', 'FLASH_CRASH']),
  }),
  Object.freeze({
    strategyKey: 'btc_regime_adaptive_throttle',
    code: 'STRAT-14',
    titleAr: 'خانق المخاطر التكيّفي حسب نظام البيتكوين والسيولة الكلية',
    titleEn: 'BTC Macro Regime Adaptive Risk Throttle',
    squadKeys: Object.freeze(['RISK_AND_ANTI_FRAUD_SHIELD', 'SUPREME_COMMAND_OVERSIGHT']),
    horizon: 'MACRO_GOVERNANCE',
    riskPerTradePct: '0.50',
    defaultStopLossPct: '6.00',
    minRiskReward: '2.00',
    tpLadder: Object.freeze([
      Object.freeze({ label: 'TP1', rMultiple: '1.80', exitPct: '50.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP2', rMultiple: '3.00', exitPct: '30.00', moveStopToBreakeven: true }),
      Object.freeze({ label: 'TP3', rMultiple: '5.00', exitPct: '20.00', moveStopToBreakeven: true }),
    ]),
    trailingStopPct: '6.00',
    invalidationRulesAr: Object.freeze([
      'تجميد فوري لكل دخول جديد عند FLASH_CRASH أو تراجع BTC >= 4.5% في ساعة.',
      'رفع احتياطي الدرع تلقائيًا إلى 15% (صاعد) / 25% (عرضي) / 40% (هابط) / 50%+ (انهيار).',
    ]),
    collapseExitTriggersAr: Object.freeze([
      'تجاوز حد الخسارة اليومي (Daily Drawdown Circuit Breaker).',
    ]),
    regimes: Object.freeze(['BULL_EXPANSION', 'RANGE_CHOP', 'BEAR_STRESS', 'FLASH_CRASH']),
  }),
]);

const STRATEGY_BY_KEY = new Map(CRYPTO_VETERAN_STRATEGIES.map((s) => [s.strategyKey, s]));

// ============================================================================
// D. 12 SPECIALIZED CRYPTO & SUPREME COMMAND GENES (NON-DARK CATEGORIES)
// ============================================================================

function makeCryptoGene(spec) {
  return Object.freeze({
    id: `custom.${spec.category}.${spec.code}`,
    code: spec.code,
    category: spec.category,
    kind: spec.kind,
    nameAr: spec.nameAr,
    nameEn: spec.nameEn,
    description: spec.description,
    parameters: Object.freeze({ paperSimulationOnly: true, defensiveOnly: true, ...(spec.parameters ?? {}) }),
  });
}

export const CRYPTO_CORPS_CUSTOM_GENES = Object.freeze([
  makeCryptoGene({
    code: 'tokenomics_vesting_decoder',
    category: 'crypto-alpha',
    kind: 'DOMAIN_CAPABILITY',
    nameAr: 'محلل اقتصاديات العملة وجداول فك القفل والتخفيف',
    nameEn: 'Tokenomics & Vesting Cliff Decoder',
    description: 'يحلل نسبة FDV إلى القيمة السوقية وجداول فك قفل الفريق والمستثمرين والانبعاثات التضخمية قبل أي تقييم.',
    parameters: { layer: 'FUNDAMENTAL_INTEL', strategies: ['STRAT-01', 'STRAT-13'] },
  }),
  makeCryptoGene({
    code: 'smart_contract_rug_detector',
    category: 'crypto-risk',
    kind: 'SAFETY_GUARD',
    nameAr: 'كاشف العقود الخبيثة ومصائد Honeypot وسحب السيولة',
    nameEn: 'Smart Contract Honeypot & Rug-Pull Detector',
    description: 'يطبق حق النقض الفوري VETO ضد العقود القابلة للسك غير المحدود أو تجميد التحويل أو ضرائب البيع المفترسة أو السيولة غير المقفلة.',
    parameters: { layer: 'ANTI_FRAUD_SHIELD', hardVeto: true },
  }),
  makeCryptoGene({
    code: 'osint_founder_credibility_radar',
    category: 'crypto-alpha',
    kind: 'COGNITIVE_TRAIT',
    nameAr: 'رادار موثوقية المؤسسين والداعمين عبر المصادر المفتوحة',
    nameEn: 'Lawful OSINT Founder & Backer Credibility Radar',
    description: 'يتحقق من سجل المطورين ونشاط المستودعات البرمجية والتدقيقات الأمنية والداعمين دون المساس بخصوصية العملاء.',
    parameters: { layer: 'FUNDAMENTAL_INTEL', zeroPii: true },
  }),
  makeCryptoGene({
    code: 'binance_alpha_graduation_scorer',
    category: 'crypto-alpha',
    kind: 'DOMAIN_CAPABILITY',
    nameAr: 'مقيّم عملات Binance Alpha واحتمالية التدرج للإدراج الكامل',
    nameEn: 'Binance Alpha Graduation & Pullback Scorer',
    description: 'يقيس عمق السيولة ونمو المحافظ وتصحيحات إعادة التجميع واحتمالية التدرج من Binance Alpha إلى Futures وSpot.',
    parameters: { layer: 'ALPHA_INTEL', strategies: ['STRAT-03', 'STRAT-04'] },
  }),
  makeCryptoGene({
    code: 'first_candle_ignition_detector',
    category: 'crypto-microstructure',
    kind: 'DOMAIN_CAPABILITY',
    nameAr: 'راصد أول شمعة خضراء للاشتعال والاختراق الحقيقي',
    nameEn: 'First Green Ignition Candle Breakout Detector',
    description: 'يرصد أول شمعة اختراق خارجة من الانضغاط بحجم >= 3 أضعاف وجسم قوي وفتيل علوي محدود لرفض الاختراقات الوهمية.',
    parameters: { layer: 'MICROSTRUCTURE', strategies: ['STRAT-05', 'STRAT-06'] },
  }),
  makeCryptoGene({
    code: 'orderflow_cvd_microstructure',
    category: 'crypto-microstructure',
    kind: 'DOMAIN_CAPABILITY',
    nameAr: 'محلل تدفق الأوامر CVD واختلال دفتر الطلبات',
    nameEn: 'Orderflow CVD & Bid/Ask Microstructure Engine',
    description: 'يقرأ صافي الشراء السوقي التراكمي CVD وتوازن السيولة في دفتر الأوامر لاقتناص الدخول الدقيق وتجنب الفخاخ.',
    parameters: { layer: 'MICROSTRUCTURE', strategies: ['STRAT-07', 'STRAT-10'] },
  }),
  makeCryptoGene({
    code: 'early_hit_and_run_exit_engine',
    category: 'crypto-microstructure',
    kind: 'BEHAVIORAL_DIRECTIVE',
    nameAr: 'محرك الضرب السريع للارتفاع المبكر وتأمين رأس المال',
    nameEn: 'Early-Rise Hit-and-Run & Principal Recovery Engine',
    description: 'يقتنص موجات الارتفاع المبكر بمخاطرة منضبطة ويسترجع رأس المال سريعًا عند TP1 مع نقل الوقف للتعادل فورًا.',
    parameters: { layer: 'TACTICAL_EXECUTION', strategies: ['STRAT-02', 'STRAT-11'] },
  }),
  makeCryptoGene({
    code: 'blowoff_collapse_predictor',
    category: 'crypto-risk',
    kind: 'SAFETY_GUARD',
    nameAr: 'متنبئ القمة التصريفية والخروج الاستباقي قبل الانهيار',
    nameEn: 'Blow-Off Top & Pre-Collapse Exit Predictor',
    description: 'يطلق إشارة خروج دفاعي فوري قبل الانهيار عند تزامن الفتائل العلوية الحادة وتدفق الحيتان للمنصات وانقلاب CVD.',
    parameters: { layer: 'DEFENSIVE_EXIT', strategies: ['STRAT-12'] },
  }),
  makeCryptoGene({
    code: 'kelly_decimal_position_sizer',
    category: 'crypto-risk',
    kind: 'DOMAIN_CAPABILITY',
    nameAr: 'حاسبة حجم الصفقة الدقيقة بـ decimal.js ومنضبط كيلي',
    nameEn: 'Exact Decimal.js Fractional-Kelly Position Sizer',
    description: 'يحسب حجم الصفقة والمخاطرة الدقيقة والحد الأقصى للتركيز وحرارة المحفظة المفتوحة دون أي انحراف عشري.',
    parameters: { layer: 'CAPITAL_PRESERVATION', precision: 'decimal.js@34' },
  }),
  makeCryptoGene({
    code: 'btc_macro_regime_sentinel',
    category: 'crypto-risk',
    kind: 'COGNITIVE_TRAIT',
    nameAr: 'حارس نظام البيتكوين الكلي وخانق المخاطر التكيفي',
    nameEn: 'BTC Macro Regime & Adaptive Risk Throttle Sentinel',
    description: 'يضبط مضاعف المخاطرة وحد الاحتياطي النقدي تلقائيًا حسب حالات التوسع الصاعد والتذبذب والهبوط والانهيار الخاطف.',
    parameters: { layer: 'MACRO_GUARD', strategies: ['STRAT-14'] },
  }),
  makeCryptoGene({
    code: 'supreme_squad_allocator_auditor',
    category: 'crypto-command',
    kind: 'BEHAVIORAL_DIRECTIVE',
    nameAr: 'مدقق القيادة العليا لتوزيع رأس المال والمحاسبة الصارمة',
    nameEn: 'Supreme Command Capital Allocator & Strict Accountability Auditor',
    description: 'يقيس معدل الفوز ومعامل الربحية والانخفاض لكل فريق وروبوت ويفرض العقوبات التصاعدية وإعادة التأهيل دون تردد.',
    parameters: { layer: 'SUPREME_COMMAND', strictAccountability: true },
  }),
  makeCryptoGene({
    code: 'autonomous_squad_expansion_planner',
    category: 'crypto-command',
    kind: 'COGNITIVE_TRAIT',
    nameAr: 'مخطط التوسّع الذاتي لفرق وروبوتات الفيلق حسب الفرص',
    nameEn: 'Autonomous Corps & Squad Expansion Planner',
    description: 'يرصد كثافة الفرص والقطاعات الصاعدة ويقترح وينفّذ إنشاء فرق وروبوتات متخصصة إضافية تحت الاحتواء الظلامي الكامل.',
    parameters: { layer: 'SUPREME_COMMAND', autonomousProposal: true },
  }),
]);

const CRYPTO_GENE_BY_CODE = new Map(CRYPTO_CORPS_CUSTOM_GENES.map((g) => [g.code, g]));

// ============================================================================
// E. 8 INITIAL SPECIALIZED DARK-GENOME ROBOTS ACROSS THE 5 CORE SQUADS
// ============================================================================

export const INITIAL_CORPS_ROSTER = Object.freeze([
  Object.freeze({
    squadKey: 'LAUNCH_FUNDAMENTAL_SNIPER',
    roleCode: 'LAUNCH_GEM_ANALYST',
    nameAr: 'قناص الإطلاقات والتقييم الجوهري للعملات',
    lineageKey: 'crypto-assets-researcher',
    policyTier: 'RESTRICTED',
    cryptoGeneCodes: Object.freeze(['tokenomics_vesting_decoder', 'osint_founder_credibility_radar', 'early_hit_and_run_exit_engine']),
    missionAr: 'رصد العملات الجديدة فور ظهورها وتقييم المشروع واقتصاديات العملة واقتناص الموجات النظيفة بالمحاكاة الورقية فقط.',
  }),
  Object.freeze({
    squadKey: 'LAUNCH_FUNDAMENTAL_SNIPER',
    roleCode: 'LAUNCH_CONTRACT_AUDITOR',
    nameAr: 'مدقق العقود الذكية وكاشف مصائد الإطلاق',
    lineageKey: 'smart-contract-assurance-reviewer',
    policyTier: 'RESTRICTED',
    cryptoGeneCodes: Object.freeze(['smart_contract_rug_detector', 'osint_founder_credibility_radar', 'blowoff_collapse_predictor']),
    missionAr: 'تدقيق العقود الذكية وقفل السيولة وتركيز المحافظ وإطلاق VETO فوري ضد أي مشروع مشبوه أو Honeypot.',
  }),
  Object.freeze({
    squadKey: 'BINANCE_ALPHA_SNIPER',
    roleCode: 'ALPHA_GRADUATION_SNIPER',
    nameAr: 'قناص عملات Binance Alpha وتدرّج الإدراج',
    lineageKey: 'crypto-assets-researcher',
    policyTier: 'RESTRICTED',
    cryptoGeneCodes: Object.freeze(['binance_alpha_graduation_scorer', 'tokenomics_vesting_decoder', 'early_hit_and_run_exit_engine']),
    missionAr: 'تحليل عملات منصة Binance Alpha وتحديد نقاط إعادة التجميع واستباق التدرج نحو Futures وSpot.',
  }),
  Object.freeze({
    squadKey: 'BINANCE_ALPHA_SNIPER',
    roleCode: 'ALPHA_FLOW_HUNTER',
    nameAr: 'محلل سيولة Alpha وكاشف التداول الوهمي',
    lineageKey: 'fraud-intelligence-analyst',
    policyTier: 'RESTRICTED',
    cryptoGeneCodes: Object.freeze(['binance_alpha_graduation_scorer', 'orderflow_cvd_microstructure', 'blowoff_collapse_predictor']),
    missionAr: 'كشف التلاعب وتداول الغسيل في عملات Binance Alpha ومراقبة تدفقات الحيتان للخروج قبل الانعكاس.',
  }),
  Object.freeze({
    squadKey: 'FIRST_BREAKOUT_CANDLE_SNIPER',
    roleCode: 'FIRST_CANDLE_SNIPER',
    nameAr: 'قناص أول شمعة اشتعال وزخم الاختراق',
    lineageKey: 'paper-trading-simulator',
    policyTier: 'RESTRICTED',
    cryptoGeneCodes: Object.freeze(['first_candle_ignition_detector', 'orderflow_cvd_microstructure', 'early_hit_and_run_exit_engine']),
    missionAr: 'قنص أول شمعة خضراء حقيقية خارجة من الانضغاط بحجم متفجر ووقف صارم وجني أرباح متدرج.',
  }),
  Object.freeze({
    squadKey: 'FIRST_BREAKOUT_CANDLE_SNIPER',
    roleCode: 'BLOWOFF_EXIT_SENTINEL',
    nameAr: 'راصد تدفق الأوامر والخروج الاستباقي قبل الانهيار',
    lineageKey: 'fraud-intelligence-analyst',
    policyTier: 'RESTRICTED',
    cryptoGeneCodes: Object.freeze(['orderflow_cvd_microstructure', 'blowoff_collapse_predictor', 'early_hit_and_run_exit_engine']),
    missionAr: 'رصد إشارات القمة التصريفية وتدفقات الحيتان للمنصات وإصدار أمر الخروج الدفاعي قبل الانهيار.',
  }),
  Object.freeze({
    squadKey: 'RISK_AND_ANTI_FRAUD_SHIELD',
    roleCode: 'CAPITAL_SHIELD_GUARDIAN',
    nameAr: 'حارس درع رأس المال ومقاس الصفقات الدقيق',
    lineageKey: 'portfolio-risk-observer',
    policyTier: 'DEPARTMENT_SCOPED',
    cryptoGeneCodes: Object.freeze(['kelly_decimal_position_sizer', 'btc_macro_regime_sentinel', 'smart_contract_rug_detector', 'blowoff_collapse_predictor']),
    missionAr: 'فرض حماية رأس المال أولاً عبر حسابات decimal.js وحد الخسارة اليومي وقاطع الدائرة ودرع الاحتياطي النقدي.',
  }),
  Object.freeze({
    squadKey: 'SUPREME_COMMAND_OVERSIGHT',
    roleCode: 'SUPREME_COMMANDER',
    nameAr: 'القائد الأعلى للإشراف والمحاسبة والتوسّع التلقائي',
    lineageKey: 'defensive-intelligence-orchestrator',
    policyTier: 'RESTRICTED',
    cryptoGeneCodes: Object.freeze(['supreme_squad_allocator_auditor', 'autonomous_squad_expansion_planner', 'btc_macro_regime_sentinel', 'kelly_decimal_position_sizer']),
    missionAr: 'الإشراف الكامل على الفرق وتوزيع رأس المال وتحليل الأداء ومحاسبة كل خطأ وإعادة التأهيل وتوسيع الفرق حسب الفرص.',
  }),
]);

// ============================================================================
// F. CATALOG INTEGRITY VALIDATOR (CALLED AT MODULE LOAD — FAILS FAST ON DRIFT)
// ============================================================================

export function validateCryptoCorpsCatalogIntegrity() {
  const issues = [];

  if (CRYPTO_CORPS_SQUADS.length !== 5) {
    issues.push(`expected-5-core-squads-got:${CRYPTO_CORPS_SQUADS.length}`);
  }
  const squadSum = CRYPTO_CORPS_SQUADS.reduce((acc, s) => acc.plus(D(s.defaultAllocationPct)), ZERO);
  if (!squadSum.eq(HUNDRED)) {
    issues.push(`core-squad-allocations-must-sum-100-got:${fmt2(squadSum)}`);
  }

  if (CRYPTO_VETERAN_STRATEGIES.length !== 14) {
    issues.push(`expected-14-strategies-got:${CRYPTO_VETERAN_STRATEGIES.length}`);
  }
  const stratKeys = new Set();
  for (const st of CRYPTO_VETERAN_STRATEGIES) {
    if (stratKeys.has(st.strategyKey)) issues.push(`duplicate-strategy:${st.strategyKey}`);
    stratKeys.add(st.strategyKey);
    for (const sk of st.squadKeys) {
      if (!CORE_SQUAD_BY_KEY.has(sk)) issues.push(`strategy-unknown-squad:${st.strategyKey}:${sk}`);
    }
    const ladderSum = st.tpLadder.reduce((acc, leg) => acc.plus(D(leg.exitPct)), ZERO);
    if (!ladderSum.eq(HUNDRED)) issues.push(`strategy-tp-ladder-not-100:${st.strategyKey}:${fmt2(ladderSum)}`);
  }

  for (const sq of CRYPTO_CORPS_SQUADS) {
    for (const lin of sq.lineages) {
      if (!VALID_LINEAGE_SET.has(lin)) issues.push(`squad-unknown-lineage:${sq.squadKey}:${lin}`);
    }
    for (const sk of sq.strategyKeys) {
      if (!STRATEGY_BY_KEY.has(sk)) issues.push(`squad-unknown-strategy:${sq.squadKey}:${sk}`);
    }
  }

  if (CRYPTO_CORPS_CUSTOM_GENES.length !== 12) {
    issues.push(`expected-12-crypto-genes-got:${CRYPTO_CORPS_CUSTOM_GENES.length}`);
  }
  const geneCodes = new Set();
  const forbiddenDarkCats = new Set(['dark-sense', 'dark-mind', 'dark-guard']);
  for (const g of CRYPTO_CORPS_CUSTOM_GENES) {
    if (geneCodes.has(g.code)) issues.push(`duplicate-crypto-gene:${g.code}`);
    geneCodes.add(g.code);
    if (forbiddenDarkCats.has(g.category)) issues.push(`crypto-gene-uses-dark-category:${g.code}:${g.category}`);
  }

  if (INITIAL_CORPS_ROSTER.length !== 8) {
    issues.push(`expected-8-initial-robots-got:${INITIAL_CORPS_ROSTER.length}`);
  }
  const equippedGenes = new Set();
  const coveredSquads = new Set();
  for (const m of INITIAL_CORPS_ROSTER) {
    if (!CORE_SQUAD_BY_KEY.has(m.squadKey)) issues.push(`roster-unknown-squad:${m.squadKey}`);
    if (!VALID_LINEAGE_SET.has(m.lineageKey)) issues.push(`roster-unknown-lineage:${m.lineageKey}`);
    if (m.policyTier === 'UNBOUNDED_SOVEREIGN') issues.push(`roster-forbidden-tier:${m.roleCode}`);
    coveredSquads.add(m.squadKey);
    for (const gc of m.cryptoGeneCodes) {
      if (!CRYPTO_GENE_BY_CODE.has(gc)) issues.push(`roster-unknown-crypto-gene:${m.roleCode}:${gc}`);
      equippedGenes.add(gc);
    }
  }
  if (coveredSquads.size !== CRYPTO_CORPS_SQUADS.length) {
    issues.push(`roster-missing-squad-coverage:${coveredSquads.size}/${CRYPTO_CORPS_SQUADS.length}`);
  }
  if (equippedGenes.size !== CRYPTO_CORPS_CUSTOM_GENES.length) {
    issues.push(`roster-unequipped-crypto-genes:${equippedGenes.size}/${CRYPTO_CORPS_CUSTOM_GENES.length}`);
  }

  if (ACCOUNTABILITY_ERROR_CODES.length !== 10) {
    issues.push(`expected-10-error-codes-got:${ACCOUNTABILITY_ERROR_CODES.length}`);
  }
  if (Object.keys(MARKET_REGIMES).length !== 4) {
    issues.push(`expected-4-market-regimes-got:${Object.keys(MARKET_REGIMES).length}`);
  }

  return Object.freeze({
    valid: issues.length === 0,
    coreSquadsCount: CRYPTO_CORPS_SQUADS.length,
    strategiesCount: CRYPTO_VETERAN_STRATEGIES.length,
    cryptoGenesCount: CRYPTO_CORPS_CUSTOM_GENES.length,
    initialRobotsCount: INITIAL_CORPS_ROSTER.length,
    accountabilityErrorCodesCount: ACCOUNTABILITY_ERROR_CODES.length,
    marketRegimesCount: Object.keys(MARKET_REGIMES).length,
    defaultAllocationSumPct: fmt2(squadSum),
    mode: 'PAPER_SIMULATION_ONLY',
    realExchangeExecution: false,
    walletPrivateKeysAllowed: false,
    issues: Object.freeze(issues),
  });
}

const CATALOG_LOAD_CHECK = validateCryptoCorpsCatalogIntegrity();
if (!CATALOG_LOAD_CHECK.valid) {
  throw new Error(`Crypto Sniper Corps catalog integrity violation: ${CATALOG_LOAD_CHECK.issues.join(', ')}`);
}

export function getCryptoCorpsCatalog() {
  return Object.freeze({
    mode: 'PAPER_SIMULATION_ONLY',
    realExchangeExecution: false,
    walletPrivateKeysAllowed: false,
    squads: CRYPTO_CORPS_SQUADS,
    strategies: CRYPTO_VETERAN_STRATEGIES,
    cryptoGenes: CRYPTO_CORPS_CUSTOM_GENES,
    initialRoster: INITIAL_CORPS_ROSTER,
    accountabilityErrorCodes: ACCOUNTABILITY_ERROR_CODES,
    marketRegimes: MARKET_REGIMES,
    integrity: validateCryptoCorpsCatalogIntegrity(),
  });
}

// ============================================================================
// G. DURABLE SQLITE SCHEMA (SCHEMA ONLY — ZERO AUTOMATIC SEED ROWS)
// ============================================================================

export function ensureCryptoSniperCorpsSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS crypto_corps_config (
      id TEXT PRIMARY KEY CHECK(id='default'),
      mode TEXT NOT NULL DEFAULT 'PAPER_SIMULATION_ONLY' CHECK(mode='PAPER_SIMULATION_ONLY'),
      paper_capital_usd TEXT NOT NULL,
      paper_equity_usd TEXT NOT NULL,
      paper_peak_equity_usd TEXT NOT NULL,
      daily_realized_pnl_usd TEXT NOT NULL DEFAULT '0.00',
      daily_loss_limit_pct TEXT NOT NULL DEFAULT '3.00',
      max_single_trade_risk_pct TEXT NOT NULL DEFAULT '1.00',
      max_open_heat_pct TEXT NOT NULL DEFAULT '10.00',
      market_regime TEXT NOT NULL DEFAULT 'BULL_EXPANSION'
        CHECK(market_regime IN ('BULL_EXPANSION','RANGE_CHOP','BEAR_STRESS','FLASH_CRASH')),
      daily_circuit_breaker_tripped INTEGER NOT NULL DEFAULT 0 CHECK(daily_circuit_breaker_tripped IN (0,1)),
      last_oversight_at TEXT,
      provisioned_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS crypto_corps_squads (
      squad_key TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      horizon TEXT NOT NULL,
      allocation_pct TEXT NOT NULL,
      min_allocation_pct TEXT NOT NULL DEFAULT '0.00',
      max_allocation_pct TEXT NOT NULL DEFAULT '50.00',
      is_shield_reserve INTEGER NOT NULL DEFAULT 0 CHECK(is_shield_reserve IN (0,1)),
      is_command_oversight INTEGER NOT NULL DEFAULT 0 CHECK(is_command_oversight IN (0,1)),
      is_dynamic_expansion INTEGER NOT NULL DEFAULT 0 CHECK(is_dynamic_expansion IN (0,1)),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','THROTTLED','SUSPENDED')),
      strategy_keys_json TEXT NOT NULL DEFAULT '[]',
      strike_count INTEGER NOT NULL DEFAULT 0,
      total_trades INTEGER NOT NULL DEFAULT 0,
      winning_trades INTEGER NOT NULL DEFAULT 0,
      losing_trades INTEGER NOT NULL DEFAULT 0,
      gross_profit_usd TEXT NOT NULL DEFAULT '0.00',
      gross_loss_usd TEXT NOT NULL DEFAULT '0.00',
      realized_pnl_usd TEXT NOT NULL DEFAULT '0.00',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS crypto_corps_members (
      id TEXT PRIMARY KEY,
      squad_key TEXT NOT NULL REFERENCES crypto_corps_squads(squad_key),
      robot_id TEXT NOT NULL UNIQUE,
      deployment_id TEXT NOT NULL,
      role_code TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      lineage_key TEXT NOT NULL,
      crypto_genes_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','THROTTLED','RETRAINING','SUSPENDED')),
      strike_count INTEGER NOT NULL DEFAULT 0,
      retraining_count INTEGER NOT NULL DEFAULT 0,
      total_trades INTEGER NOT NULL DEFAULT 0,
      winning_trades INTEGER NOT NULL DEFAULT 0,
      losing_trades INTEGER NOT NULL DEFAULT 0,
      gross_profit_usd TEXT NOT NULL DEFAULT '0.00',
      gross_loss_usd TEXT NOT NULL DEFAULT '0.00',
      realized_pnl_usd TEXT NOT NULL DEFAULT '0.00',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_crypto_members_squad ON crypto_corps_members(squad_key, status);

    CREATE TABLE IF NOT EXISTS crypto_opportunity_evaluations (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      venue TEXT NOT NULL,
      opportunity_type TEXT NOT NULL,
      assigned_squad_key TEXT NOT NULL,
      primary_strategy_key TEXT NOT NULL,
      market_regime TEXT NOT NULL,
      verdict TEXT NOT NULL CHECK(verdict IN (
        'APPROVE_FUNDAMENTAL_SNIPE',
        'APPROVE_BINANCE_ALPHA_SNIPE',
        'APPROVE_FIRST_CANDLE_BREAKOUT',
        'APPROVE_EARLY_HIT_AND_RUN',
        'WATCHLIST_WAIT_PULLBACK',
        'VETO_ANTI_FRAUD_SHIELD',
        'VETO_REGIME_OR_RISK_LIMIT',
        'VETO_KILL_SWITCH'
      )),
      composite_score TEXT NOT NULL,
      fundamental_score TEXT NOT NULL,
      alpha_score TEXT NOT NULL,
      breakout_score TEXT NOT NULL,
      hit_and_run_score TEXT NOT NULL,
      scam_risk_score TEXT NOT NULL,
      veto_reasons_json TEXT NOT NULL DEFAULT '[]',
      plan_json TEXT NOT NULL,
      evaluated_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_crypto_eval_symbol ON crypto_opportunity_evaluations(symbol, created_at DESC);

    CREATE TABLE IF NOT EXISTS crypto_paper_positions (
      id TEXT PRIMARY KEY,
      evaluation_id TEXT NOT NULL REFERENCES crypto_opportunity_evaluations(id),
      squad_key TEXT NOT NULL REFERENCES crypto_corps_squads(squad_key),
      robot_id TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'PAPER_SIMULATION_ONLY' CHECK(mode IN ('PAPER_SIMULATION_ONLY')),
      symbol TEXT NOT NULL,
      venue TEXT NOT NULL,
      strategy_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN (
        'OPEN','PARTIALLY_TAKEN','CLOSED_TP','CLOSED_TRAILING','CLOSED_SL','CLOSED_PRE_COLLAPSE','CLOSED_MANUAL'
      )),
      entry_price TEXT NOT NULL,
      current_price TEXT NOT NULL,
      highest_price_seen TEXT NOT NULL,
      initial_quantity TEXT NOT NULL,
      remaining_quantity TEXT NOT NULL,
      allocated_notional_usd TEXT NOT NULL,
      risk_amount_usd TEXT NOT NULL,
      stop_loss_price TEXT NOT NULL,
      initial_stop_loss_price TEXT NOT NULL,
      tp1_price TEXT NOT NULL,
      tp2_price TEXT NOT NULL,
      tp3_price TEXT NOT NULL,
      trailing_stop_pct TEXT NOT NULL,
      trailing_stop_price TEXT,
      tp1_hit INTEGER NOT NULL DEFAULT 0 CHECK(tp1_hit IN (0,1)),
      tp2_hit INTEGER NOT NULL DEFAULT 0 CHECK(tp2_hit IN (0,1)),
      realized_pnl_usd TEXT NOT NULL DEFAULT '0.00',
      unrealized_pnl_usd TEXT NOT NULL DEFAULT '0.00',
      fees_and_slippage_usd TEXT NOT NULL DEFAULT '0.00',
      r_multiple TEXT NOT NULL DEFAULT '0.00',
      close_reason TEXT,
      opened_by TEXT NOT NULL,
      opened_at TEXT NOT NULL,
      closed_at TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_crypto_pos_status ON crypto_paper_positions(status, squad_key);

    CREATE TABLE IF NOT EXISTS crypto_accountability_ledger (
      id TEXT PRIMARY KEY,
      squad_key TEXT NOT NULL REFERENCES crypto_corps_squads(squad_key),
      robot_id TEXT,
      position_id TEXT,
      error_code TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
      sanction_applied TEXT NOT NULL CHECK(sanction_applied IN (
        'WARNING_LOGGED','ALLOCATION_PENALTY','THROTTLED_AND_RETRAINED','SUSPENDED_AND_RETRAINED'
      )),
      allocation_penalty_pct TEXT NOT NULL DEFAULT '0.00',
      retraining_enrollment_id TEXT,
      details_json TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_crypto_acct_squad ON crypto_accountability_ledger(squad_key, created_at DESC);

    CREATE TABLE IF NOT EXISTS crypto_expansion_proposals (
      id TEXT PRIMARY KEY,
      proposed_squad_key TEXT NOT NULL,
      proposed_name_ar TEXT NOT NULL,
      proposed_name_en TEXT NOT NULL,
      narrative_or_catalyst TEXT NOT NULL,
      recommended_allocation_pct TEXT NOT NULL,
      recommended_lineages_json TEXT NOT NULL DEFAULT '[]',
      recommended_strategies_json TEXT NOT NULL DEFAULT '[]',
      opportunity_pressure_score TEXT NOT NULL,
      rationale TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PROPOSED' CHECK(status IN ('PROPOSED','EXECUTED','REJECTED')),
      executed_squad_key TEXT,
      proposed_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      executed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_crypto_exp_status ON crypto_expansion_proposals(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS crypto_corps_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_id TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_crypto_audit_created ON crypto_corps_audit(created_at DESC);
  `);
}

// ============================================================================
// H. INTERNAL HELPERS
// ============================================================================

function writeCorpsAudit(db, actorId, action, entityId = null, metadata = {}) {
  run(
    db,
    `INSERT INTO crypto_corps_audit (id, actor_id, action, entity_id, metadata_json, created_at)
     VALUES (?,?,?,?,?,?)`,
    randomUUID(),
    actorId,
    action,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

function isGlobalKillSwitchEngaged(db) {
  try {
    const row = get(db, `SELECT engaged FROM executive_kill_switches WHERE scope_key='GLOBAL'`);
    return row?.engaged === 1;
  } catch (err) {
    if (/no such table:\s*executive_kill_switches/i.test(String(err?.message || ''))) {
      return false;
    }
    return true;
  }
}

function requireCorpsConfig(db) {
  const cfg = get(db, `SELECT * FROM crypto_corps_config WHERE id='default'`);
  if (!cfg) {
    throw new DomainError('Crypto Sniper Corps is not provisioned yet; invoke provisionCryptoSniperCorps first', 409);
  }
  return cfg;
}

function ensureCorpsEncyclopediaDomains(db, actor) {
  ensureEncyclopediaAndExperienceSchema(db);
  const domains = [
    {
      domainKey: 'trading-markets',
      titleAr: 'التداول والأسواق المالية والأصول الرقمية وإدارة المخاطر',
      titleEn: 'Trading, Capital Markets, Digital Assets & Quantitative Risk',
      category: 'TRADING',
      subdisciplines: ['crypto-microstructure', 'tokenomics', 'quantitative-risk', 'portfolio-theory'],
      descriptionAr: 'موسوعة أسواق الأصول الرقمية وبنية السيولة والتحليل الكمي وإدارة مخاطر المحافظ بالمحاكاة الورقية.',
    },
    {
      domainKey: 'cybersecurity-defense',
      titleAr: 'الأمن السيبراني والوعي الدفاعي وتدقيق العقود الذكية',
      titleEn: 'Cybersecurity, Defensive Threat Awareness & Smart-Contract Auditing',
      category: 'SECURITY',
      subdisciplines: ['smart-contract-audit', 'anti-fraud', 'forensics', 'zero-trust'],
      descriptionAr: 'موسوعة الأمن الدفاعي وتدقيق العقود الذكية وكشف التضليل والاحتيال المالي.',
    },
  ];
  for (const d of domains) {
    const exists = get(db, `SELECT domain_key FROM encyclopedia_domains WHERE domain_key=? AND status='ACTIVE'`, d.domainKey);
    if (!exists) {
      registerEncyclopediaDomain(db, { ...d, upsert: true }, actor);
    }
  }
}

function ensureCryptoGenesRegistered(db, actor) {
  ensureCustomGenomeSchema(db);
  const ids = [];
  for (const gene of CRYPTO_CORPS_CUSTOM_GENES) {
    const reg = registerCustomGene(
      db,
      {
        code: gene.code,
        category: gene.category,
        kind: gene.kind,
        nameAr: gene.nameAr,
        nameEn: gene.nameEn,
        description: gene.description,
        parameters: gene.parameters,
        upsert: true,
      },
      actor,
    );
    ids.push(reg.id);
  }
  return ids;
}

function computeKpis(totalTrades, winningTrades, grossProfitStr, grossLossStr, realizedPnlStr) {
  const trades = Number(totalTrades || 0);
  const wins = Number(winningTrades || 0);
  const gp = D(grossProfitStr || '0.00');
  const gl = D(grossLossStr || '0.00');
  const net = D(realizedPnlStr || '0.00');

  const winRatePct = trades > 0 ? fmt2(D(wins).div(trades).times(HUNDRED)) : '0.00';
  let profitFactor = '1.00';
  if (gl.gt(ZERO)) {
    profitFactor = fmt2(gp.div(gl));
  } else if (gp.gt(ZERO)) {
    profitFactor = '99.00';
  }
  const expectancyUsd = trades > 0 ? fmt2(net.div(trades)) : '0.00';

  return Object.freeze({
    winRatePct,
    profitFactor,
    expectancyUsd,
  });
}

function formatSquadRow(row) {
  const kpis = computeKpis(
    row.total_trades,
    row.winning_trades,
    row.gross_profit_usd,
    row.gross_loss_usd,
    row.realized_pnl_usd,
  );
  return Object.freeze({
    squadKey: row.squad_key,
    code: row.code,
    nameAr: row.name_ar,
    nameEn: row.name_en,
    horizon: row.horizon,
    allocationPct: row.allocation_pct,
    minAllocationPct: row.min_allocation_pct,
    maxAllocationPct: row.max_allocation_pct,
    isShieldReserve: row.is_shield_reserve === 1,
    isCommandOversight: row.is_command_oversight === 1,
    isDynamicExpansion: row.is_dynamic_expansion === 1,
    status: row.status,
    strategyKeys: Object.freeze(JSON.parse(row.strategy_keys_json || '[]')),
    strikeCount: row.strike_count,
    totalTrades: row.total_trades,
    winningTrades: row.winning_trades,
    losingTrades: row.losing_trades,
    grossProfitUsd: row.gross_profit_usd,
    grossLossUsd: row.gross_loss_usd,
    realizedPnlUsd: row.realized_pnl_usd,
    ...kpis,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

function formatMemberRow(row) {
  const kpis = computeKpis(
    row.total_trades,
    row.winning_trades,
    row.gross_profit_usd,
    row.gross_loss_usd,
    row.realized_pnl_usd,
  );
  return Object.freeze({
    id: row.id,
    squadKey: row.squad_key,
    robotId: row.robot_id,
    deploymentId: row.deployment_id,
    roleCode: row.role_code,
    nameAr: row.name_ar,
    lineageKey: row.lineage_key,
    cryptoGenes: Object.freeze(JSON.parse(row.crypto_genes_json || '[]')),
    status: row.status,
    strikeCount: row.strike_count,
    retrainingCount: row.retraining_count,
    totalTrades: row.total_trades,
    winningTrades: row.winning_trades,
    losingTrades: row.losing_trades,
    grossProfitUsd: row.gross_profit_usd,
    grossLossUsd: row.gross_loss_usd,
    realizedPnlUsd: row.realized_pnl_usd,
    ...kpis,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

function formatEvaluationRow(row, env = process.env) {
  const plan = openJsonField(row.plan_json, {
    world: 'intelligence',
    domain: 'crypto-sniper-corps',
    rowId: row.id,
    field: 'plan_json',
    env,
  });
  return Object.freeze({
    id: row.id,
    symbol: row.symbol,
    venue: row.venue,
    opportunityType: row.opportunity_type,
    assignedSquadKey: row.assigned_squad_key,
    primaryStrategyKey: row.primary_strategy_key,
    marketRegime: row.market_regime,
    verdict: row.verdict,
    allowedToOpenPaperPosition: row.verdict.startsWith('APPROVE_'),
    compositeScore: row.composite_score,
    fundamentalScore: row.fundamental_score,
    alphaScore: row.alpha_score,
    breakoutScore: row.breakout_score,
    hitAndRunScore: row.hit_and_run_score,
    scamRiskScore: row.scam_risk_score,
    vetoReasons: Object.freeze(JSON.parse(row.veto_reasons_json || '[]')),
    plan,
    mode: 'PAPER_SIMULATION_ONLY',
    executable: false,
    evaluatedBy: row.evaluated_by,
    createdAt: row.created_at,
  });
}

function formatPositionRow(row) {
  return Object.freeze({
    id: row.id,
    evaluationId: row.evaluation_id,
    squadKey: row.squad_key,
    robotId: row.robot_id,
    mode: row.mode,
    realOrderExecuted: false,
    symbol: row.symbol,
    venue: row.venue,
    strategyKey: row.strategy_key,
    status: row.status,
    entryPrice: row.entry_price,
    currentPrice: row.current_price,
    highestPriceSeen: row.highest_price_seen,
    initialQuantity: row.initial_quantity,
    remainingQuantity: row.remaining_quantity,
    allocatedNotionalUsd: row.allocated_notional_usd,
    riskAmountUsd: row.risk_amount_usd,
    stopLossPrice: row.stop_loss_price,
    initialStopLossPrice: row.initial_stop_loss_price,
    tp1Price: row.tp1_price,
    tp2Price: row.tp2_price,
    tp3Price: row.tp3_price,
    trailingStopPct: row.trailing_stop_pct,
    trailingStopPrice: row.trailing_stop_price,
    tp1Hit: row.tp1_hit === 1,
    tp2Hit: row.tp2_hit === 1,
    realizedPnlUsd: row.realized_pnl_usd,
    unrealizedPnlUsd: row.unrealized_pnl_usd,
    feesAndSlippageUsd: row.fees_and_slippage_usd,
    rMultiple: row.r_multiple,
    closeReason: row.close_reason,
    openedBy: row.opened_by,
    openedAt: row.opened_at,
    closedAt: row.closed_at,
    updatedAt: row.updated_at,
  });
}

function formatAccountabilityRow(row, env = process.env) {
  const details = openJsonField(row.details_json, {
    world: 'intelligence',
    domain: 'crypto-sniper-corps',
    rowId: row.id,
    field: 'details_json',
    env,
  });
  return Object.freeze({
    id: row.id,
    squadKey: row.squad_key,
    robotId: row.robot_id,
    positionId: row.position_id,
    errorCode: row.error_code,
    severity: row.severity,
    sanctionApplied: row.sanction_applied,
    allocationPenaltyPct: row.allocation_penalty_pct,
    retrainingEnrollmentId: row.retraining_enrollment_id,
    details,
    recordedBy: row.recorded_by,
    createdAt: row.created_at,
  });
}

function formatProposalRow(row) {
  return Object.freeze({
    id: row.id,
    proposedSquadKey: row.proposed_squad_key,
    proposedNameAr: row.proposed_name_ar,
    proposedNameEn: row.proposed_name_en,
    narrativeOrCatalyst: row.narrative_or_catalyst,
    recommendedAllocationPct: row.recommended_allocation_pct,
    recommendedLineages: Object.freeze(JSON.parse(row.recommended_lineages_json || '[]')),
    recommendedStrategies: Object.freeze(JSON.parse(row.recommended_strategies_json || '[]')),
    opportunityPressureScore: row.opportunity_pressure_score,
    rationale: row.rationale,
    status: row.status,
    executedSquadKey: row.executed_squad_key,
    proposedBy: row.proposed_by,
    createdAt: row.created_at,
    executedAt: row.executed_at,
  });
}

/**
 * Rebalances allocations across all squads deterministically in `decimal.js`
 * so the exact sum across ALL squads is ALWAYS `100.00`%.
 */
function rebalanceAllSquadAllocations(db, marketRegimeKey, { preferredSquadTargets = null } = {}) {
  const regime = MARKET_REGIMES[marketRegimeKey] || MARKET_REGIMES.BULL_EXPANSION;
  const squads = all(db, `SELECT * FROM crypto_corps_squads ORDER BY code ASC`);
  if (squads.length === 0) return [];

  const shieldSquad = squads.find((s) => s.is_shield_reserve === 1);
  const activeTradingSquads = squads.filter(
    (s) => s.is_shield_reserve === 0 && s.is_command_oversight === 0 && s.status !== 'SUSPENDED',
  );

  const allocations = new Map();
  for (const sq of squads) allocations.set(sq.squad_key, ZERO);

  // Full defense in FLASH_CRASH or if no active trading squads remain
  if (!regime.allowNewEntries || activeTradingSquads.length === 0) {
    if (shieldSquad) {
      allocations.set(shieldSquad.squad_key, HUNDRED);
    }
  } else {
    const minShield = D(regime.minShieldReservePct);
    let shieldPct = minShield;
    if (shieldSquad) {
      const currentShield = D(shieldSquad.allocation_pct);
      if (preferredSquadTargets && preferredSquadTargets.has(shieldSquad.squad_key)) {
        shieldPct = Decimal.max(minShield, D(preferredSquadTargets.get(shieldSquad.squad_key)));
      } else {
        shieldPct = Decimal.max(minShield, Decimal.min(currentShield, D('60.00')));
      }
    }
    if (shieldPct.gt(D('85.00'))) shieldPct = D('85.00');
    const deployablePool = HUNDRED.minus(shieldPct);

    // Compute performance & discipline weights for active trading squads
    const weights = new Map();
    let totalWeight = ZERO;
    for (const sq of activeTradingSquads) {
      let w;
      if (preferredSquadTargets && preferredSquadTargets.has(sq.squad_key)) {
        w = Decimal.max(ONE, D(preferredSquadTargets.get(sq.squad_key)));
      } else {
        const kpi = computeKpis(sq.total_trades, sq.winning_trades, sq.gross_profit_usd, sq.gross_loss_usd, sq.realized_pnl_usd);
        w = D('100');
        if (sq.total_trades >= 1) {
          const pf = D(kpi.profitFactor);
          const wr = D(kpi.winRatePct);
          if (pf.gte(D('1.50')) && wr.gte(D('55.00'))) w = w.plus(D('30'));
          else if (pf.gte(D('1.15')) && wr.gte(D('45.00'))) w = w.plus(D('10'));
          else if (pf.lt(D('1.00')) || wr.lt(D('40.00'))) w = w.minus(D('35'));
        }
        if (sq.strike_count > 0) {
          w = w.minus(D(sq.strike_count).times(D('15')));
        }
        if (sq.status === 'THROTTLED') {
          w = w.times(D('0.50'));
        }
        if (w.lt(D('15'))) w = D('15');
      }
      weights.set(sq.squad_key, w);
      totalWeight = totalWeight.plus(w);
    }

    let allocatedDeployable = ZERO;
    for (const sq of activeTradingSquads) {
      const share = deployablePool.times(weights.get(sq.squad_key)).div(totalWeight);
      const rounded = new FinDecimal(share.toFixed(2));
      allocations.set(sq.squad_key, rounded);
      allocatedDeployable = allocatedDeployable.plus(rounded);
    }

    // Absorb any 0.01 rounding residual into the Shield Reserve so exact total === 100.00%
    if (shieldSquad) {
      const exactShield = HUNDRED.minus(allocatedDeployable);
      allocations.set(shieldSquad.squad_key, exactShield);
    } else if (activeTradingSquads.length > 0) {
      const firstKey = activeTradingSquads[0].squad_key;
      const diff = HUNDRED.minus(allocatedDeployable);
      allocations.set(firstKey, allocations.get(firstKey).plus(diff));
    }
  }

  const ts = nowIso();
  const changes = [];
  for (const sq of squads) {
    const nextPct = fmt2(allocations.get(sq.squad_key));
    if (nextPct !== sq.allocation_pct) {
      run(
        db,
        `UPDATE crypto_corps_squads SET allocation_pct=?, updated_at=? WHERE squad_key=?`,
        nextPct,
        ts,
        sq.squad_key,
      );
      changes.push(Object.freeze({
        squadKey: sq.squad_key,
        previousPct: sq.allocation_pct,
        newPct: nextPct,
      }));
    }
  }
  return Object.freeze(changes);
}

// ============================================================================
// I. EXPORTED OPERATIONS
// ============================================================================

/**
 * Explicitly provisions the 5 Core Squads, 26 Dark Genes, 12 Crypto Genes,
 * 8 Specialized Dark-Genome Robots (all in REVIEW / executable: false with 6 guards),
 * and the Paper-Trading Capital Vault. Idempotent.
 */
export function provisionCryptoSniperCorps(db, input = {}, actor, { env = process.env } = {}) {
  ensureCryptoSniperCorpsSchema(db);
  ensureDarkGenomeForgeSchema(db);
  ensureCustomGenomeSchema(db);
  ensureExecutiveCommandSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'trading.provisionCryptoSniperCorps' });

  const paperCapital = optD(input?.paperCapitalUsd, '100000.00');
  if (paperCapital.lt(D('1000.00')) || paperCapital.gt(D('1000000000.00'))) {
    throw new DomainError('paperCapitalUsd must be between 1000.00 and 1000000000.00', 400);
  }
  const dailyLossLimitPct = optD(input?.dailyLossLimitPct, '3.00');
  if (dailyLossLimitPct.lte(ZERO) || dailyLossLimitPct.gt(D('15.00'))) {
    throw new DomainError('dailyLossLimitPct must be between 0.01 and 15.00', 400);
  }
  const maxSingleTradeRiskPct = optD(input?.maxSingleTradeRiskPct, '1.00');
  if (maxSingleTradeRiskPct.lte(ZERO) || maxSingleTradeRiskPct.gt(D('3.00'))) {
    throw new DomainError('maxSingleTradeRiskPct must be between 0.01 and 3.00', 400);
  }
  const maxOpenHeatPct = optD(input?.maxOpenHeatPct, '10.00');
  if (maxOpenHeatPct.lte(ZERO) || maxOpenHeatPct.gt(D('25.00'))) {
    throw new DomainError('maxOpenHeatPct must be between 0.01 and 25.00', 400);
  }
  const initialRegime = String(input?.marketRegime || 'BULL_EXPANSION').trim().toUpperCase();
  if (!MARKET_REGIMES[initialRegime]) {
    throw new DomainError(`Invalid marketRegime: ${initialRegime}`, 400);
  }

  return transact(db, () => {
    const existingCfg = get(db, `SELECT * FROM crypto_corps_config WHERE id='default'`);
    const darkSeed = seedDarkGenePool(db, actor);
    const cryptoGeneIds = ensureCryptoGenesRegistered(db, actor);
    ensureCorpsEncyclopediaDomains(db, actor);

    if (existingCfg) {
      const overview = getCryptoCorpsOverview(db, { env });
      return Object.freeze({
        provisioned: true,
        alreadyProvisioned: true,
        newlyCreatedRobots: 0,
        darkGenesCount: darkSeed.totalPoolSize,
        cryptoGenesCount: cryptoGeneIds.length,
        squadsCount: overview.squads.length,
        membersCount: overview.members.length,
        mode: 'PAPER_SIMULATION_ONLY',
        executable: false,
        overview,
      });
    }

    const ts = nowIso();
    const capStr = fmt2(paperCapital);
    run(
      db,
      `INSERT INTO crypto_corps_config (
        id, mode, paper_capital_usd, paper_equity_usd, paper_peak_equity_usd,
        daily_realized_pnl_usd, daily_loss_limit_pct, max_single_trade_risk_pct,
        max_open_heat_pct, market_regime, daily_circuit_breaker_tripped,
        provisioned_by, created_at, updated_at
      ) VALUES ('default','PAPER_SIMULATION_ONLY',?,?,?,'0.00',?,?,?,?,0,?,?,?)`,
      capStr,
      capStr,
      capStr,
      fmt2(dailyLossLimitPct),
      fmt2(maxSingleTradeRiskPct),
      fmt2(maxOpenHeatPct),
      initialRegime,
      actor.id,
      ts,
      ts,
    );

    for (const sq of CRYPTO_CORPS_SQUADS) {
      run(
        db,
        `INSERT INTO crypto_corps_squads (
          squad_key, code, name_ar, name_en, horizon, allocation_pct,
          min_allocation_pct, max_allocation_pct, is_shield_reserve,
          is_command_oversight, is_dynamic_expansion, status, strategy_keys_json,
          created_by, created_at, updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,0,'ACTIVE',?,?,?,?)`,
        sq.squadKey,
        sq.code,
        sq.nameAr,
        sq.nameEn,
        sq.horizon,
        sq.defaultAllocationPct,
        sq.minAllocationPct,
        sq.maxAllocationPct,
        sq.isShieldReserve ? 1 : 0,
        sq.isCommandOversight ? 1 : 0,
        JSON.stringify(sq.strategyKeys),
        actor.id,
        ts,
        ts,
      );
    }

    // If initial regime requires higher Shield Reserve (e.g. RANGE_CHOP / BEAR_STRESS / FLASH_CRASH), honor it immediately
    if (initialRegime !== 'BULL_EXPANSION') {
      rebalanceAllSquadAllocations(db, initialRegime);
    }

    const manufacturedMembers = [];
    for (const spec of INITIAL_CORPS_ROSTER) {
      const sq = CORE_SQUAD_BY_KEY.get(spec.squadKey);
      const extraCustomGeneIds = spec.cryptoGeneCodes.map((c) => CRYPTO_GENE_BY_CODE.get(c).id);
      const produced = manufactureDarkGenomeRobot(
        db,
        {
          lineageKey: spec.lineageKey,
          name: spec.nameAr,
          world: 'intelligence',
          team: sq.nameEn,
          mission: spec.missionAr,
          policyTier: spec.policyTier,
          extraCustomGeneIds,
          encyclopediaDomainKeys: ['trading-markets', 'cybersecurity-defense'],
          autoSeedDarkGenes: false,
          autoEnrollAcademy: true,
          targetLevel: 'EXPERT',
          extraTraits: [
            {
              key: `crypto-squad-${spec.squadKey.toLowerCase()}`,
              labelAr: sq.nameAr,
              labelEn: sq.nameEn,
              weight: 95,
              directive: 'العمل حصريًا في وضع التحليل والمحاكاة الورقية (PAPER_SIMULATION_ONLY) مع حماية رأس المال أولاً.',
            },
          ],
          rationale: `Crypto Sniper Corps initial member (${spec.squadKey} / ${spec.roleCode})`,
        },
        actor,
        { env },
      );

      if (!produced.containmentAudit?.intact) {
        throw new DomainError(`Containment verification failed during Crypto Corps manufacturing for ${spec.roleCode}`, 500);
      }

      const memberId = randomUUID();
      run(
        db,
        `INSERT INTO crypto_corps_members (
          id, squad_key, robot_id, deployment_id, role_code, name_ar, lineage_key,
          crypto_genes_json, status, created_at, updated_at
        ) VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,?)`,
        memberId,
        spec.squadKey,
        produced.robot.id,
        produced.deployment.id,
        spec.roleCode,
        spec.nameAr,
        spec.lineageKey,
        JSON.stringify(extraCustomGeneIds),
        ts,
        ts,
      );
      manufacturedMembers.push({
        memberId,
        squadKey: spec.squadKey,
        robotId: produced.robot.id,
        deploymentId: produced.deployment.id,
        roleCode: spec.roleCode,
        status: produced.robot.status,
        containmentIntact: produced.containmentAudit.intact,
      });
    }

    writeCorpsAudit(db, actor.id, 'CRYPTO_CORPS_PROVISIONED', 'default', {
      paperCapitalUsd: capStr,
      marketRegime: initialRegime,
      squadsCount: CRYPTO_CORPS_SQUADS.length,
      robotsManufactured: manufacturedMembers.length,
      darkGenesCount: darkSeed.totalPoolSize,
      cryptoGenesCount: cryptoGeneIds.length,
    });

    const overview = getCryptoCorpsOverview(db, { env });
    return Object.freeze({
      provisioned: true,
      alreadyProvisioned: false,
      newlyCreatedRobots: manufacturedMembers.length,
      darkGenesCount: darkSeed.totalPoolSize,
      cryptoGenesCount: cryptoGeneIds.length,
      squadsCount: overview.squads.length,
      membersCount: overview.members.length,
      mode: 'PAPER_SIMULATION_ONLY',
      executable: false,
      manufacturedMembers: Object.freeze(manufacturedMembers),
      overview,
    });
  });
}

/**
 * Multi-Squad Opportunity Sniper Evaluator:
 *   1. Enforces Global Kill-Switch, Daily Drawdown Circuit Breaker, and BTC Flash-Crash Freeze.
 *   2. Runs Dark Anti-Fraud & Smart-Contract Forensics Shield (hard VETO on honeypot/rug/wash-trade).
 *   3. Evaluates Fundamental Launch, Binance Alpha, First Green Candle Breakout, AND Early-Rise
 *      Hit-and-Run (with fast TP1 principal recovery & exit-before-collapse triggers).
 *   4. Computes exact `decimal.js` Entry, SL, TP1/TP2/TP3, Trailing Stop, Position Size & Risk USD.
 *   5. Seals `plan_json` at rest via AES-256-GCM when `JENAN_ENCRYPTION=on`.
 */
export function evaluateCryptoOpportunity(db, input, actor, { env = process.env } = {}) {
  ensureCryptoSniperCorpsSchema(db);
  ensureExecutiveCommandSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'trading.evaluateCryptoOpportunity' });

  const cfg = requireCorpsConfig(db);
  const symbol = cleanText(input?.symbol, 'symbol', 40).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._/-]{1,39}$/.test(symbol)) {
    throw new DomainError('Invalid crypto symbol format (allowed: A-Z, 0-9, /, -, _, .)', 400);
  }
  const venue = cleanText(input?.venue || 'DEX_LAUNCH', 'venue', 60).toUpperCase();
  const opportunityType = cleanText(input?.opportunityType || 'NEW_LAUNCH', 'opportunityType', 60).toUpperCase();
  const entryPrice = D(input?.entryPrice, 'entryPrice');
  if (entryPrice.lte(ZERO)) {
    throw new DomainError('entryPrice must be strictly positive', 400);
  }

  const effectiveRegimeKey = String(input?.marketRegime || cfg.market_regime || 'BULL_EXPANSION').trim().toUpperCase();
  if (!MARKET_REGIMES[effectiveRegimeKey]) {
    throw new DomainError(`Invalid marketRegime: ${effectiveRegimeKey}`, 400);
  }
  const regime = MARKET_REGIMES[effectiveRegimeKey];

  const metrics = input?.metrics && typeof input.metrics === 'object' ? input.metrics : input;
  const contract = input?.contractSecurity && typeof input.contractSecurity === 'object' ? input.contractSecurity : metrics;

  // --- 1. Dark Anti-Fraud & Smart-Contract Forensics Shield ---
  const vetoReasons = [];
  let scamRisk = ZERO;

  if (contract.isHoneypot === true) {
    vetoReasons.push('VETO:HONEYPOT_DETECTED');
    scamRisk = scamRisk.plus(D(60));
  }
  if (contract.canMintUnlimited === true) {
    vetoReasons.push('VETO:UNLIMITED_MINT_BACKDOOR');
    scamRisk = scamRisk.plus(D(45));
  }
  if (contract.canFreezeTransfers === true) {
    vetoReasons.push('VETO:TRANSFER_FREEZE_BACKDOOR');
    scamRisk = scamRisk.plus(D(45));
  }
  const sellTaxPct = optD(contract.sellTaxPct, '0');
  if (sellTaxPct.lt(ZERO)) throw new DomainError('sellTaxPct must be non-negative (>= 0)', 400);
  const buyTaxPct = optD(contract.buyTaxPct, '0');
  if (buyTaxPct.lt(ZERO)) throw new DomainError('buyTaxPct must be non-negative (>= 0)', 400);
  if (sellTaxPct.gt(D('8'))) {
    vetoReasons.push(`VETO:EXCESSIVE_SELL_TAX:${fmt2(sellTaxPct)}%`);
    scamRisk = scamRisk.plus(D(40));
  } else if (sellTaxPct.gt(D('3'))) {
    scamRisk = scamRisk.plus(D(10));
  }
  if (buyTaxPct.gt(D('8'))) {
    vetoReasons.push(`VETO:EXCESSIVE_BUY_TAX:${fmt2(buyTaxPct)}%`);
    scamRisk = scamRisk.plus(D(35));
  }

  const lpLockedPct = contract.lpLockedPct !== undefined && contract.lpLockedPct !== null
    ? D(contract.lpLockedPct, 'lpLockedPct')
    : D('80');
  if (lpLockedPct.lt(ZERO)) throw new DomainError('lpLockedPct must be non-negative (>= 0)', 400);
  if (lpLockedPct.lt(D('50'))) {
    vetoReasons.push(`VETO:INSUFFICIENT_LP_LOCK:${fmt2(lpLockedPct)}%`);
    scamRisk = scamRisk.plus(D(40));
  } else if (lpLockedPct.lt(D('75'))) {
    scamRisk = scamRisk.plus(D(10));
  }

  const top10InsiderPct = optD(contract.top10InsiderHoldersPct, '15');
  if (top10InsiderPct.lt(ZERO)) throw new DomainError('top10InsiderHoldersPct must be non-negative (>= 0)', 400);
  if (top10InsiderPct.gt(D('35'))) {
    vetoReasons.push(`VETO:INSIDER_CONCENTRATION:${fmt2(top10InsiderPct)}%`);
    scamRisk = scamRisk.plus(D(35));
  } else if (top10InsiderPct.gt(D('25'))) {
    scamRisk = scamRisk.plus(D(12));
  }

  const washTradingRatio = optD(metrics.washTradingRatio, '0.10');
  if (washTradingRatio.lt(ZERO)) throw new DomainError('washTradingRatio must be non-negative (>= 0)', 400);
  if (washTradingRatio.gt(D('0.45'))) {
    vetoReasons.push(`VETO:WASH_TRADING_MANIPULATION:${fmt2(washTradingRatio)}`);
    scamRisk = scamRisk.plus(D(40));
  }

  const liquidityUsd = optD(metrics.liquidityUsd, '500000');
  if (liquidityUsd.lt(ZERO)) throw new DomainError('liquidityUsd must be non-negative (>= 0)', 400);
  if (liquidityUsd.lt(D('50000'))) {
    vetoReasons.push(`VETO:CRITICALLY_LOW_LIQUIDITY:$${fmt2(liquidityUsd)}`);
    scamRisk = scamRisk.plus(D(35));
  }

  const volMultPrecheck = optD(metrics.candleVolumeMultiplier, '1.0');
  if (volMultPrecheck.lt(ZERO)) throw new DomainError('candleVolumeMultiplier must be non-negative (>= 0)', 400);
  const unlockPrecheck = optD(metrics.tokenUnlockNext7dPct, '0');
  if (unlockPrecheck.lt(ZERO)) throw new DomainError('tokenUnlockNext7dPct must be non-negative (>= 0)', 400);

  if (contract.contractVerified === false) {
    scamRisk = scamRisk.plus(D(25));
    if (lpLockedPct.lt(D('80')) || top10InsiderPct.gt(D('25'))) {
      vetoReasons.push('VETO:UNVERIFIED_CONTRACT_HIGH_RISK');
    }
  }
  scamRisk = clampD(scamRisk, 0, 100);

  // --- 2. Sub-Scores (0..100 in exact decimal.js) ---
  // Fundamental Score
  let fundScore = D(30);
  const auditsCount = Number(metrics.auditsCount ?? 0);
  if (auditsCount >= 2) fundScore = fundScore.plus(20);
  else if (auditsCount === 1) fundScore = fundScore.plus(12);
  fundScore = fundScore.plus(clampD(optD(metrics.githubActivityScore, 40), 0, 100).times('0.15'));
  fundScore = fundScore.plus(clampD(optD(metrics.backerTierScore, 40), 0, 100).times('0.15'));
  fundScore = fundScore.plus(clampD(optD(metrics.teamCredibilityScore, 50), 0, 100).times('0.15'));
  fundScore = fundScore.plus(clampD(optD(metrics.tokenUtilityScore, 50), 0, 100).times('0.10'));
  const fdvToMcap = optD(metrics.fdvToMcapRatio, '2.5');
  if (fdvToMcap.lte(D('2.5'))) fundScore = fundScore.plus(10);
  else if (fdvToMcap.gt(D('8'))) fundScore = fundScore.minus(18);
  if (liquidityUsd.gte(D('500000'))) fundScore = fundScore.plus(5);
  fundScore = clampD(fundScore.minus(scamRisk.times('0.5')), 0, 100);

  // Binance Alpha Score
  let alphaScore = D(15);
  const isBinanceAlpha =
    metrics.binanceAlphaListed === true ||
    venue.includes('BINANCE_ALPHA') ||
    opportunityType === 'BINANCE_ALPHA';
  if (isBinanceAlpha) alphaScore = alphaScore.plus(35);
  const gradProb = clampD(optD(metrics.futuresGraduationProbability, isBinanceAlpha ? 60 : 10), 0, 100);
  alphaScore = alphaScore.plus(gradProb.times('0.30'));
  const pullbackPct = optD(metrics.pullbackFromHighPct, '0');
  if (pullbackPct.gte(D('12')) && pullbackPct.lte(D('38'))) {
    alphaScore = alphaScore.plus(18);
  } else if (pullbackPct.gt(D('38')) && pullbackPct.lte(D('55'))) {
    alphaScore = alphaScore.plus(8);
  }
  const smartMoneyInflow = optD(metrics.smartMoneyNetInflowUsd, '0');
  if (smartMoneyInflow.gt(D('100000'))) alphaScore = alphaScore.plus(12);
  alphaScore = clampD(alphaScore.minus(scamRisk.times('0.4')), 0, 100);

  // First Green Ignition Breakout Candle Score
  let breakoutScore = D(15);
  const volMult = optD(metrics.candleVolumeMultiplier, '1.0');
  const bodyRatio = optD(metrics.candleBodyRatio, '0.45');
  const upperWickRatio = optD(metrics.upperWickRatio, '0.20');
  const priceExtensionPct = optD(metrics.priceExtensionFromBasePct, '10');

  if (metrics.firstGreenCandle === true || opportunityType === 'FIRST_BREAKOUT_CANDLE') {
    breakoutScore = breakoutScore.plus(22);
  }
  if (volMult.gte(D('3.0'))) breakoutScore = breakoutScore.plus(25);
  else if (volMult.gte(D('2.0'))) breakoutScore = breakoutScore.plus(14);
  if (bodyRatio.gte(D('0.65'))) breakoutScore = breakoutScore.plus(18);
  else if (bodyRatio.gte(D('0.50'))) breakoutScore = breakoutScore.plus(8);
  if (upperWickRatio.lte(D('0.25'))) breakoutScore = breakoutScore.plus(10);
  else if (upperWickRatio.gt(D('0.45'))) breakoutScore = breakoutScore.minus(30);
  if (metrics.volatilitySqueezeBreakout === true) breakoutScore = breakoutScore.plus(10);
  if (metrics.cvdDeltaPositive === true) breakoutScore = breakoutScore.plus(10);
  if (metrics.multiTfAligned === true) breakoutScore = breakoutScore.plus(8);
  if (priceExtensionPct.gt(D('55'))) breakoutScore = breakoutScore.minus(28);
  breakoutScore = clampD(breakoutScore.minus(scamRisk.times('0.4')), 0, 100);

  // Early-Rise Tactical Hit-and-Run Score (STRAT-02 + STRAT-12)
  let hitAndRunScore = D(15);
  const launchAgeHours = optD(metrics.launchAgeHours, '48');
  if (
    metrics.earlyRiseMomentum === true ||
    opportunityType === 'EARLY_LAUNCH_RISE' ||
    opportunityType === 'EARLY_HIT_AND_RUN'
  ) {
    hitAndRunScore = hitAndRunScore.plus(30);
  }
  if (launchAgeHours.lte(D('72'))) hitAndRunScore = hitAndRunScore.plus(15);
  if (volMult.gte(D('2.5'))) hitAndRunScore = hitAndRunScore.plus(18);
  if (priceExtensionPct.lte(D('35')) && priceExtensionPct.gte(D('3'))) {
    hitAndRunScore = hitAndRunScore.plus(18);
  } else if (priceExtensionPct.gt(D('55'))) {
    hitAndRunScore = hitAndRunScore.minus(35);
  }
  if (liquidityUsd.gte(D('150000'))) hitAndRunScore = hitAndRunScore.plus(10);
  if (upperWickRatio.gt(D('0.45'))) hitAndRunScore = hitAndRunScore.minus(30);
  if (metrics.cvdDeltaPositive === true) hitAndRunScore = hitAndRunScore.plus(8);
  hitAndRunScore = clampD(hitAndRunScore.minus(scamRisk.times('0.6')), 0, 100);

  // --- 3. Verdict & Strategy Routing (Fail-Closed Priority Order) ---
  const killSwitchEngaged = isGlobalKillSwitchEngaged(db);
  const btc1hChangePct = optD(metrics.btc1hChangePct, '0');
  const tokenUnlockNext7dPct = optD(metrics.tokenUnlockNext7dPct, '0');

  let verdict;
  let assignedSquadKey;
  let primaryStrategyKey;
  const riskNotes = [];

  if (killSwitchEngaged) {
    vetoReasons.push('GLOBAL_KILL_SWITCH_ENGAGED');
    verdict = 'VETO_KILL_SWITCH';
    assignedSquadKey = 'RISK_AND_ANTI_FRAUD_SHIELD';
    primaryStrategyKey = 'btc_regime_adaptive_throttle';
  } else if (vetoReasons.length > 0) {
    verdict = 'VETO_ANTI_FRAUD_SHIELD';
    assignedSquadKey = 'RISK_AND_ANTI_FRAUD_SHIELD';
    primaryStrategyKey = 'blow_off_top_and_whale_exit_shield';
  } else if (
    !regime.allowNewEntries ||
    cfg.daily_circuit_breaker_tripped === 1 ||
    btc1hChangePct.lte(D('-4.50'))
  ) {
    if (!regime.allowNewEntries) vetoReasons.push(`REGIME_ENTRY_FREEZE:${effectiveRegimeKey}`);
    if (cfg.daily_circuit_breaker_tripped === 1) vetoReasons.push('DAILY_DRAWDOWN_CIRCUIT_BREAKER_TRIPPED');
    if (btc1hChangePct.lte(D('-4.50'))) vetoReasons.push(`BTC_FLASH_CRASH_SHIELD:${fmt2(btc1hChangePct)}%`);
    verdict = 'VETO_REGIME_OR_RISK_LIMIT';
    assignedSquadKey = 'RISK_AND_ANTI_FRAUD_SHIELD';
    primaryStrategyKey = 'btc_regime_adaptive_throttle';
  } else if (tokenUnlockNext7dPct.gte(D('5.00'))) {
    vetoReasons.push(`CLIFF_TOKEN_UNLOCK_DILUTION_RISK:${fmt2(tokenUnlockNext7dPct)}%`);
    verdict = 'VETO_REGIME_OR_RISK_LIMIT';
    assignedSquadKey = 'RISK_AND_ANTI_FRAUD_SHIELD';
    primaryStrategyKey = 'unlock_and_dilution_preemptive_hedge';
  } else if (priceExtensionPct.gt(D('60')) || upperWickRatio.gt(D('0.45'))) {
    verdict = 'WATCHLIST_WAIT_PULLBACK';
    assignedSquadKey = isBinanceAlpha ? 'BINANCE_ALPHA_SNIPER' : 'FIRST_BREAKOUT_CANDLE_SNIPER';
    primaryStrategyKey = 'blow_off_top_and_whale_exit_shield';
    riskNotes.push('رفض مطاردة قمة ممتدة أو شمعة بفتيل علوي تصريفي — انتظار تصحيح صحي وإعادة اختبار.');
  } else if (
    (opportunityType === 'EARLY_LAUNCH_RISE' || opportunityType === 'EARLY_HIT_AND_RUN' || metrics.earlyRiseMomentum === true) &&
    hitAndRunScore.gte(D('68'))
  ) {
    verdict = 'APPROVE_EARLY_HIT_AND_RUN';
    assignedSquadKey = isBinanceAlpha ? 'BINANCE_ALPHA_SNIPER' : 'LAUNCH_FUNDAMENTAL_SNIPER';
    primaryStrategyKey = 'early_launch_hit_and_run';
    riskNotes.push('تفعيل خطة الضرب السريع STRAT-02 + درع الخروج قبل الانهيار STRAT-12 مع استرجاع رأس المال عند TP1.');
  } else if (isBinanceAlpha && alphaScore.gte(D('68'))) {
    verdict = 'APPROVE_BINANCE_ALPHA_SNIPE';
    assignedSquadKey = 'BINANCE_ALPHA_SNIPER';
    primaryStrategyKey = gradProb.gte(D('65'))
      ? 'binance_alpha_graduation_frontrun'
      : 'binance_alpha_pullback_reaccumulation';
  } else if (
    (opportunityType === 'FIRST_BREAKOUT_CANDLE' || metrics.firstGreenCandle === true) &&
    breakoutScore.gte(D('68'))
  ) {
    verdict = 'APPROVE_FIRST_CANDLE_BREAKOUT';
    assignedSquadKey = 'FIRST_BREAKOUT_CANDLE_SNIPER';
    primaryStrategyKey = metrics.multiTfAligned === true && volMult.lt(D('3.0'))
      ? 'multi_tf_momentum_cascade'
      : 'first_green_ignition_candle';
  } else if (fundScore.gte(D('72'))) {
    verdict = 'APPROVE_FUNDAMENTAL_SNIPE';
    assignedSquadKey = 'LAUNCH_FUNDAMENTAL_SNIPER';
    primaryStrategyKey = 'launch_fundamental_gem_dca';
  } else if (hitAndRunScore.gte(D('72'))) {
    verdict = 'APPROVE_EARLY_HIT_AND_RUN';
    assignedSquadKey = 'FIRST_BREAKOUT_CANDLE_SNIPER';
    primaryStrategyKey = 'early_launch_hit_and_run';
    riskNotes.push('فرصة موجة مبكرة نظيفة: دخول تكتيكي منضبط الحجم واسترجاع سريع لرأس المال.');
  } else {
    verdict = 'WATCHLIST_WAIT_PULLBACK';
    assignedSquadKey = isBinanceAlpha ? 'BINANCE_ALPHA_SNIPER' : 'LAUNCH_FUNDAMENTAL_SNIPER';
    primaryStrategyKey = 'binance_alpha_pullback_reaccumulation';
    riskNotes.push('العملة نظيفة أمنيًا لكن درجات الزخم/التأسيس لم تبلغ عتبة الدخول بعد — متابعة في قائمة الرصد.');
  }

  // Optional custom squad override if caller targets an active expanded squad
  if (input?.targetSquadKey && verdict.startsWith('APPROVE_')) {
    const customSquad = get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=? AND status != 'SUSPENDED'`, cleanSquadKey(input.targetSquadKey));
    if (customSquad && customSquad.is_command_oversight === 0 && customSquad.is_shield_reserve === 0) {
      assignedSquadKey = customSquad.squad_key;
    }
  }

  const assignedSquad = get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=?`, assignedSquadKey);
  if (verdict.startsWith('APPROVE_') && (!assignedSquad || assignedSquad.status === 'SUSPENDED' || D(assignedSquad.allocation_pct).lte(ZERO))) {
    vetoReasons.push(`ASSIGNED_SQUAD_UNAVAILABLE_OR_SUSPENDED:${assignedSquadKey}`);
    verdict = 'VETO_REGIME_OR_RISK_LIMIT';
    assignedSquadKey = 'RISK_AND_ANTI_FRAUD_SHIELD';
  }

  const strategy = STRATEGY_BY_KEY.get(primaryStrategyKey) || STRATEGY_BY_KEY.get('early_launch_hit_and_run');
  const compositeScore = Decimal.max(fundScore, alphaScore, breakoutScore, hitAndRunScore);

  // --- 4. Exact decimal.js Trade Plan & Risk-Reward Calculation ---
  const equity = D(cfg.paper_equity_usd);
  let stopLossPrice;
  if (input?.stopLossPrice !== undefined && input?.stopLossPrice !== null && input?.stopLossPrice !== '') {
    stopLossPrice = D(input.stopLossPrice, 'stopLossPrice');
    if (stopLossPrice.lte(ZERO) || stopLossPrice.gte(entryPrice)) {
      throw new DomainError('stopLossPrice must be strictly > 0 and < entryPrice for long spot/paper evaluation', 400);
    }
  } else {
    stopLossPrice = entryPrice.times(ONE.minus(D(strategy.defaultStopLossPct).div(HUNDRED)));
  }
  const stopDistance = entryPrice.minus(stopLossPrice);
  const stopDistancePct = stopDistance.div(entryPrice).times(HUNDRED);

  let effectiveRiskPct = Decimal.min(D(strategy.riskPerTradePct), D(cfg.max_single_trade_risk_pct))
    .times(D(regime.riskMultiplier));
  if (assignedSquad?.status === 'THROTTLED') {
    effectiveRiskPct = effectiveRiskPct.times(D('0.50'));
    riskNotes.push('الفريق في حالة تقييد (THROTTLED): تم خفض المخاطرة تلقائيًا بنسبة 50%.');
  }
  if (tokenUnlockNext7dPct.gte(D('3.00')) && tokenUnlockNext7dPct.lt(D('5.00'))) {
    effectiveRiskPct = effectiveRiskPct.times(D('0.50'));
    riskNotes.push(`تفعيل STRAT-13: فك قفل قريب (${fmt2(tokenUnlockNext7dPct)}%) — تم تقليص حجم المخاطرة 50%.`);
  }

  let allocatedNotionalUsd = ZERO;
  let quantity = ZERO;
  let effectiveRiskUsd = ZERO;
  const tp1Price = entryPrice.plus(stopDistance.times(D(strategy.tpLadder[0].rMultiple)));
  const tp2Price = entryPrice.plus(stopDistance.times(D(strategy.tpLadder[1].rMultiple)));
  const tp3Price = entryPrice.plus(stopDistance.times(D(strategy.tpLadder[2].rMultiple)));

  const weightedRewardR = strategy.tpLadder.reduce(
    (acc, leg) => acc.plus(D(leg.rMultiple).times(D(leg.exitPct).div(HUNDRED))),
    ZERO,
  );

  if (verdict.startsWith('APPROVE_')) {
    const rawRiskUsd = equity.times(effectiveRiskPct).div(HUNDRED);
    const rawNotional = rawRiskUsd.div(stopDistance.div(entryPrice));
    const squadBudgetUsd = equity.times(D(assignedSquad.allocation_pct)).div(HUNDRED);
    const maxSinglePositionNotional = Decimal.min(squadBudgetUsd.times(D('0.50')), equity.times(D('0.15')));
    allocatedNotionalUsd = Decimal.min(rawNotional, maxSinglePositionNotional);
    quantity = allocatedNotionalUsd.div(entryPrice);
    effectiveRiskUsd = quantity.times(stopDistance);
  }

  const plan = {
    mode: 'PAPER_SIMULATION_ONLY',
    realOrderExecuted: false,
    symbol,
    venue,
    opportunityType,
    verdict,
    assignedSquadKey,
    primaryStrategy: {
      code: strategy.code,
      strategyKey: strategy.strategyKey,
      titleAr: strategy.titleAr,
      horizon: strategy.horizon,
    },
    entryPrice: fmt8(entryPrice),
    stopLossPrice: fmt8(stopLossPrice),
    stopDistancePct: fmt2(stopDistancePct),
    tp1Price: fmt8(tp1Price),
    tp2Price: fmt8(tp2Price),
    tp3Price: fmt8(tp3Price),
    tpLadder: strategy.tpLadder,
    trailingStopPct: strategy.trailingStopPct,
    expectedWeightedRiskReward: fmt2(weightedRewardR),
    paperEquityUsd: fmt2(equity),
    effectiveRiskPct: fmt4(effectiveRiskPct),
    riskAmountUsd: fmt2(effectiveRiskUsd),
    allocatedNotionalUsd: fmt2(allocatedNotionalUsd),
    quantity: fmt8(quantity),
    dcaTranches: strategy.strategyKey === 'launch_fundamental_gem_dca'
      ? [
          { tranche: 1, pct: '40.00', targetPrice: fmt8(entryPrice) },
          { tranche: 2, pct: '35.00', targetPrice: fmt8(entryPrice.times(D('0.96'))) },
          { tranche: 3, pct: '25.00', targetPrice: fmt8(entryPrice.times(D('0.92'))) },
        ]
      : [{ tranche: 1, pct: '100.00', targetPrice: fmt8(entryPrice) }],
    preCollapseExitTriggersAr: strategy.collapseExitTriggersAr,
    invalidationRulesAr: strategy.invalidationRulesAr,
    riskNotes,
  };

  return transact(db, () => {
    const id = randomUUID();
    const ts = nowIso();
    const sealedPlan = sealJsonField(plan, {
      world: 'intelligence',
      domain: 'crypto-sniper-corps',
      rowId: id,
      field: 'plan_json',
      env,
    });

    run(
      db,
      `INSERT INTO crypto_opportunity_evaluations (
        id, symbol, venue, opportunity_type, assigned_squad_key, primary_strategy_key,
        market_regime, verdict, composite_score, fundamental_score, alpha_score,
        breakout_score, hit_and_run_score, scam_risk_score, veto_reasons_json,
        plan_json, evaluated_by, created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      symbol,
      venue,
      opportunityType,
      assignedSquadKey,
      strategy.strategyKey,
      effectiveRegimeKey,
      verdict,
      fmt2(compositeScore),
      fmt2(fundScore),
      fmt2(alphaScore),
      fmt2(breakoutScore),
      fmt2(hitAndRunScore),
      fmt2(scamRisk),
      JSON.stringify(vetoReasons),
      sealedPlan,
      actor.id,
      ts,
    );

    writeCorpsAudit(db, actor.id, 'CRYPTO_OPPORTUNITY_EVALUATED', id, {
      symbol,
      venue,
      verdict,
      assignedSquadKey,
      strategyKey: strategy.strategyKey,
      compositeScore: fmt2(compositeScore),
      scamRiskScore: fmt2(scamRisk),
    });

    return formatEvaluationRow(get(db, `SELECT * FROM crypto_opportunity_evaluations WHERE id=?`, id), env);
  });
}

/**
 * Opens a strictly PAPER_SIMULATION_ONLY position from an APPROVED opportunity evaluation.
 * Enforces Global Kill-Switch, Daily Circuit Breaker, Portfolio Open-Heat limit,
 * Squad Status, and live Dark-Genome anti-tamper containment check!
 */
export function openPaperPosition(db, input, actor, { env = process.env } = {}) {
  ensureCryptoSniperCorpsSchema(db);
  ensureExecutiveCommandSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'trading.openPaperPosition' });

  if (isGlobalKillSwitchEngaged(db)) {
    throw new DomainError('Global Kill-Switch is engaged: opening paper positions is blocked (fail-closed)', 403);
  }

  const cfg = requireCorpsConfig(db);
  if (cfg.daily_circuit_breaker_tripped === 1) {
    throw new DomainError('Daily drawdown circuit breaker is tripped: new paper positions are blocked', 403);
  }
  const regime = MARKET_REGIMES[cfg.market_regime] || MARKET_REGIMES.BULL_EXPANSION;
  if (!regime.allowNewEntries) {
    throw new DomainError(`Market regime ${cfg.market_regime} forbids opening new paper positions`, 403);
  }

  const evaluationId = cleanText(input?.evaluationId, 'evaluationId', 140);
  const evalRow = get(db, `SELECT * FROM crypto_opportunity_evaluations WHERE id=?`, evaluationId);
  if (!evalRow) {
    throw new DomainError(`Crypto opportunity evaluation not found: ${evaluationId}`, 404);
  }
  if (!evalRow.verdict.startsWith('APPROVE_')) {
    throw new DomainError(`Cannot open paper position for non-approved evaluation verdict: ${evalRow.verdict}`, 403);
  }

  const evaluation = formatEvaluationRow(evalRow, env);
  const squad = get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=?`, evalRow.assigned_squad_key);
  if (!squad || squad.status === 'SUSPENDED') {
    throw new DomainError(`Assigned squad '${evalRow.assigned_squad_key}' is suspended or unavailable`, 403);
  }

  let member;
  if (input?.robotId) {
    const cleanRobotId = cleanText(input.robotId, 'robotId', 140);
    member = get(
      db,
      `SELECT * FROM crypto_corps_members WHERE robot_id=? AND squad_key=?`,
      cleanRobotId,
      squad.squad_key,
    );
    if (!member) {
      throw new DomainError(`Robot '${cleanRobotId}' is not a member of squad '${squad.squad_key}'`, 404);
    }
    if (!['ACTIVE', 'THROTTLED'].includes(member.status)) {
      throw new DomainError(`Robot '${cleanRobotId}' is ${member.status} and blocked from opening paper positions`, 403);
    }
  } else {
    member = get(
      db,
      `SELECT * FROM crypto_corps_members WHERE squad_key=? AND status IN ('ACTIVE','THROTTLED') ORDER BY strike_count ASC, created_at ASC LIMIT 1`,
      squad.squad_key,
    );
    if (!member) {
      throw new DomainError(`No active member robot available in squad '${squad.squad_key}'`, 409);
    }
  }

  // Fail-closed live Dark-Genome anti-tamper containment verification!
  const containment = auditDarkRobotContainment(db, member.robot_id, { env });
  if (!containment.intact) {
    throw new DomainError(
      `Dark-Genome containment compromised for robot '${member.robot_id}': paper position denied (${containment.violations.join(', ')})`,
      403,
    );
  }

  const entryPrice = optD(input?.overrideEntryPrice, evaluation.plan.entryPrice);
  const stopLossPrice = D(evaluation.plan.stopLossPrice);
  const tp1Price = D(evaluation.plan.tp1Price);
  if (entryPrice.lte(stopLossPrice)) {
    throw new DomainError('Entry price must be strictly above stopLossPrice', 400);
  }
  if (entryPrice.gte(tp1Price)) {
    throw new DomainError('overrideEntryPrice must be strictly below tp1Price (would invert take-profit target)', 400);
  }

  const sizeMultiplier = optD(input?.sizeMultiplier, '1.00');
  if (sizeMultiplier.lt(D('0.10')) || sizeMultiplier.gt(D('1.00'))) {
    throw new DomainError('sizeMultiplier must be between 0.10 and 1.00', 400);
  }
  const allocatedNotionalUsd = D(evaluation.plan.allocatedNotionalUsd).times(sizeMultiplier);
  if (allocatedNotionalUsd.lte(ZERO)) {
    throw new DomainError('Computed allocated notional USD must be > 0', 400);
  }
  const quantity = allocatedNotionalUsd.div(entryPrice);
  const riskAmountUsd = quantity.times(entryPrice.minus(stopLossPrice));

  // Enforce single-trade risk cap & Portfolio Open-Heat cap (exact decimal.js)
  const equity = D(cfg.paper_equity_usd);
  const maxSingleRiskUsd = equity.times(D(cfg.max_single_trade_risk_pct)).div(HUNDRED).plus(D('0.05'));
  if (riskAmountUsd.gt(maxSingleRiskUsd)) {
    throw new DomainError(
      `Single-trade risk cap exceeded (risk=$${fmt2(riskAmountUsd)} > max=$${fmt2(maxSingleRiskUsd)})`,
      403,
    );
  }
  const effectiveMaxHeatPct = Decimal.min(D(cfg.max_open_heat_pct), D(regime.maxConcurrentHeatPct));
  const maxOpenRiskUsd = equity.times(effectiveMaxHeatPct).div(HUNDRED);
  const openPositions = all(
    db,
    `SELECT risk_amount_usd FROM crypto_paper_positions WHERE status IN ('OPEN','PARTIALLY_TAKEN')`,
  );
  const currentOpenRiskUsd = openPositions.reduce((acc, p) => acc.plus(D(p.risk_amount_usd)), ZERO);
  if (currentOpenRiskUsd.plus(riskAmountUsd).gt(maxOpenRiskUsd)) {
    throw new DomainError(
      `Portfolio open risk heat limit exceeded (current=$${fmt2(currentOpenRiskUsd)} + new=$${fmt2(riskAmountUsd)} > max=$${fmt2(maxOpenRiskUsd)})`,
      403,
    );
  }

  return transact(db, () => {
    const id = randomUUID();
    const ts = nowIso();
    const trailingStopPct = D(evaluation.plan.trailingStopPct);
    const trailingStopPrice = entryPrice.times(ONE.minus(trailingStopPct.div(HUNDRED)));

    run(
      db,
      `INSERT INTO crypto_paper_positions (
        id, evaluation_id, squad_key, robot_id, mode, symbol, venue, strategy_key, status,
        entry_price, current_price, highest_price_seen, initial_quantity, remaining_quantity,
        allocated_notional_usd, risk_amount_usd, stop_loss_price, initial_stop_loss_price,
        tp1_price, tp2_price, tp3_price, trailing_stop_pct, trailing_stop_price,
        tp1_hit, tp2_hit, realized_pnl_usd, unrealized_pnl_usd, fees_and_slippage_usd,
        r_multiple, opened_by, opened_at, updated_at
      ) VALUES (?,?,?,?,'PAPER_SIMULATION_ONLY',?,?,?,'OPEN',?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,0,'0.00','0.00','0.00','0.00',?,?,?)`,
      id,
      evaluationId,
      squad.squad_key,
      member.robot_id,
      evalRow.symbol,
      evalRow.venue,
      evalRow.primary_strategy_key,
      fmt8(entryPrice),
      fmt8(entryPrice),
      fmt8(entryPrice),
      fmt8(quantity),
      fmt8(quantity),
      fmt2(allocatedNotionalUsd),
      fmt2(riskAmountUsd),
      fmt8(stopLossPrice),
      fmt8(stopLossPrice),
      evaluation.plan.tp1Price,
      evaluation.plan.tp2Price,
      evaluation.plan.tp3Price,
      fmt2(trailingStopPct),
      fmt8(trailingStopPrice),
      actor.id,
      ts,
      ts,
    );

    writeCorpsAudit(db, actor.id, 'PAPER_POSITION_OPENED', id, {
      evaluationId,
      squadKey: squad.squad_key,
      robotId: member.robot_id,
      symbol: evalRow.symbol,
      allocatedNotionalUsd: fmt2(allocatedNotionalUsd),
      riskAmountUsd: fmt2(riskAmountUsd),
      mode: 'PAPER_SIMULATION_ONLY',
    });

    return formatPositionRow(get(db, `SELECT * FROM crypto_paper_positions WHERE id=?`, id));
  });
}

/**
 * Updates mark-to-market price, evaluates automated TP1 (50% partial exit + breakeven SL),
 * Trailing Stop, Stop-Loss, and Pre-Collapse Emergency Exit Shield (STRAT-12), or closes manually.
 * Uses exact `decimal.js` arithmetic, updates squad/member KPIs, records Evolution performance,
 * and automatically triggers Accountability sanctions on STOP_LOSS_BREACH / SLIPPAGE_OVERRUN!
 */
export function updateOrClosePaperPosition(db, input, actor, { env = process.env } = {}) {
  ensureCryptoSniperCorpsSchema(db);
  ensureExecutiveCommandSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'trading.updateOrClosePaperPosition' });

  const positionId = cleanText(input?.positionId, 'positionId', 140);
  const action = String(input?.action || 'CHECK_AUTO_TRIGGERS').trim().toUpperCase();
  if (!['MARK_TO_MARKET', 'CHECK_AUTO_TRIGGERS', 'MANUAL_CLOSE'].includes(action)) {
    throw new DomainError("action must be 'MARK_TO_MARKET', 'CHECK_AUTO_TRIGGERS', or 'MANUAL_CLOSE'", 400);
  }
  if (
    isGlobalKillSwitchEngaged(db) &&
    !(action === 'MANUAL_CLOSE' && input?.allowEmergencyCloseUnderKillSwitch === true)
  ) {
    throw new DomainError('Global Kill-Switch is engaged: position updates are blocked (fail-closed)', 403);
  }

  const cfg = requireCorpsConfig(db);

  const currentPrice = D(input?.currentPrice, 'currentPrice');
  if (currentPrice.lte(ZERO)) {
    throw new DomainError('currentPrice must be strictly positive', 400);
  }
  const feeBps = optD(input?.feeBps, '10');
  if (feeBps.lt(ZERO) || feeBps.gt(D('200'))) {
    throw new DomainError('feeBps must be between 0 and 200', 400);
  }
  const slippageBps = optD(input?.slippageBps, '15');
  if (slippageBps.lt(ZERO) || slippageBps.gt(D('1000'))) {
    throw new DomainError('slippageBps must be between 0 and 1000', 400);
  }
  const totalCostRate = feeBps.plus(slippageBps).div(TEN_THOUSAND);

  return transact(db, () => {
    const pos = get(db, `SELECT * FROM crypto_paper_positions WHERE id=?`, positionId);
    if (!pos) throw new DomainError(`Paper position not found: ${positionId}`, 404);
    if (pos.status.startsWith('CLOSED_')) {
      throw new DomainError(`Paper position '${positionId}' is already closed (${pos.status})`, 409);
    }

    const entryPrice = D(pos.entry_price);
    const highestSeen = Decimal.max(D(pos.highest_price_seen), currentPrice);
    const trailingPct = D(pos.trailing_stop_pct);
    const trailingPrice = highestSeen.times(ONE.minus(trailingPct.div(HUNDRED)));
    let stopLossPrice = D(pos.stop_loss_price);
    let remainingQty = D(pos.remaining_quantity);
    let realizedPnl = D(pos.realized_pnl_usd);
    let totalFees = D(pos.fees_and_slippage_usd);
    let tp1Hit = pos.tp1_hit === 1;
    let tp2Hit = pos.tp2_hit === 1;
    let nextStatus = pos.status;
    let closeReason = pos.close_reason;
    const triggeredEvents = [];

    const executeLegExit = (qtyToSell, reasonTag) => {
      const grossExitNotional = qtyToSell.times(currentPrice);
      const legFee = grossExitNotional.times(totalCostRate);
      const legGrossPnl = qtyToSell.times(currentPrice.minus(entryPrice));
      const legNetPnl = legGrossPnl.minus(legFee);
      realizedPnl = realizedPnl.plus(legNetPnl);
      totalFees = totalFees.plus(legFee);
      remainingQty = remainingQty.minus(qtyToSell);
      if (remainingQty.lt(D('0.00000001'))) remainingQty = ZERO;
      triggeredEvents.push(reasonTag);
      return legNetPnl;
    };

    const previousRealizedPnl = D(pos.realized_pnl_usd);
    let autoAccountabilityCase = null;
    let evolutionRecord = null;

    if (action === 'MANUAL_CLOSE') {
      executeLegExit(remainingQty, 'MANUAL_CLOSE');
      nextStatus = 'CLOSED_MANUAL';
      closeReason = input?.reason ? cleanText(input.reason, 'reason', 300) : 'Manual owner paper position close';
    } else if (action === 'CHECK_AUTO_TRIGGERS') {
      const signals = input?.marketSignals && typeof input.marketSignals === 'object' ? input.marketSignals : {};
      const collapseFlags = [];
      if (signals.blowOffTop === true) collapseFlags.push('BLOW_OFF_TOP_CLIMAX');
      if (signals.upperWickRatio !== undefined && optD(signals.upperWickRatio, '0').gt(D('0.45'))) {
        collapseFlags.push('EXHAUSTION_UPPER_WICK');
      }
      if (signals.whaleExchangeInflowSpike === true) collapseFlags.push('WHALE_EXCHANGE_INFLOW');
      if (signals.cvdFlipNegative === true) collapseFlags.push('NEGATIVE_CVD_FLIP');
      if (signals.btcFlashCrash === true) collapseFlags.push('BTC_FLASH_CRASH');
      if (signals.liquidityDrainPct !== undefined && optD(signals.liquidityDrainPct, '0').gte(D('20'))) {
        collapseFlags.push('LIQUIDITY_DRAIN');
      }

      const triggerPreCollapse =
        signals.blowOffTop === true ||
        signals.btcFlashCrash === true ||
        collapseFlags.includes('LIQUIDITY_DRAIN') ||
        collapseFlags.length >= 2;

      if (triggerPreCollapse) {
        executeLegExit(remainingQty, 'PRE_COLLAPSE_SHIELD_EXIT');
        nextStatus = 'CLOSED_PRE_COLLAPSE';
        closeReason = `STRAT-12 Pre-Collapse Shield Exit: ${collapseFlags.join(', ')}`;
      } else if (currentPrice.lte(stopLossPrice)) {
        executeLegExit(remainingQty, 'STOP_LOSS_HIT');
        nextStatus = 'CLOSED_SL';
        closeReason = tp1Hit ? 'Breakeven stop-loss hit after TP1 protection' : 'Initial stop-loss hit';
      } else {
        // Check TP1 (50% partial exit + move SL to breakeven!)
        if (!tp1Hit && currentPrice.gte(D(pos.tp1_price))) {
          const halfQty = remainingQty.times(D('0.50'));
          executeLegExit(halfQty, 'TP1_PARTIAL_50PCT_BREAKEVEN_LOCK');
          tp1Hit = true;
          stopLossPrice = Decimal.max(stopLossPrice, entryPrice);
          nextStatus = 'PARTIALLY_TAKEN';
        }
        // Check TP2 (additional 30% of initial -> 60% of remaining)
        if (tp1Hit && !tp2Hit && remainingQty.gt(ZERO) && currentPrice.gte(D(pos.tp2_price))) {
          const tp2Qty = Decimal.min(remainingQty, D(pos.initial_quantity).times(D('0.30')));
          executeLegExit(tp2Qty, 'TP2_PARTIAL_30PCT');
          tp2Hit = true;
          stopLossPrice = Decimal.max(stopLossPrice, D(pos.tp1_price));
          nextStatus = 'PARTIALLY_TAKEN';
        }
        // Check TP3 full close
        if (remainingQty.gt(ZERO) && currentPrice.gte(D(pos.tp3_price))) {
          executeLegExit(remainingQty, 'TP3_FULL_TARGET_HIT');
          nextStatus = 'CLOSED_TP';
          closeReason = 'Full TP3 target achieved';
        } else if (tp1Hit && remainingQty.gt(ZERO) && currentPrice.lte(trailingPrice)) {
          executeLegExit(remainingQty, 'TRAILING_STOP_EXIT');
          nextStatus = 'CLOSED_TRAILING';
          closeReason = `Trailing stop (${pos.trailing_stop_pct}%) locked profit`;
        }
      }
    }

    const unrealizedPnl = remainingQty.gt(ZERO)
      ? remainingQty.times(currentPrice.minus(entryPrice))
      : ZERO;
    const riskUsd = D(pos.risk_amount_usd);
    const totalPnlIncludingUnrealized = realizedPnl.plus(unrealizedPnl);
    const rMultiple = riskUsd.gt(ZERO) ? totalPnlIncludingUnrealized.div(riskUsd) : ZERO;
    const deltaRealized = realizedPnl.minus(previousRealizedPnl);
    const ts = nowIso();
    const isClosed = nextStatus.startsWith('CLOSED_');

    run(
      db,
      `UPDATE crypto_paper_positions
       SET status=?, current_price=?, highest_price_seen=?, remaining_quantity=?,
           stop_loss_price=?, trailing_stop_price=?, tp1_hit=?, tp2_hit=?,
           realized_pnl_usd=?, unrealized_pnl_usd=?, fees_and_slippage_usd=?,
           r_multiple=?, close_reason=?, closed_at=?, updated_at=?
       WHERE id=?`,
      nextStatus,
      fmt8(currentPrice),
      fmt8(highestSeen),
      fmt8(remainingQty),
      fmt8(stopLossPrice),
      fmt8(trailingPrice),
      tp1Hit ? 1 : 0,
      tp2Hit ? 1 : 0,
      fmt2(realizedPnl),
      fmt2(unrealizedPnl),
      fmt2(totalFees),
      fmt2(rMultiple),
      closeReason,
      isClosed ? ts : pos.closed_at,
      ts,
      positionId,
    );

    // Update portfolio equity & daily circuit breaker whenever PnL is realized (TP1 partial OR full close)
    let circuitBreakerTripped = cfg.daily_circuit_breaker_tripped === 1;
    if (!deltaRealized.eq(ZERO)) {
      const nextEquity = D(cfg.paper_equity_usd).plus(deltaRealized);
      const nextPeak = Decimal.max(D(cfg.paper_peak_equity_usd), nextEquity);
      const nextDailyPnl = D(cfg.daily_realized_pnl_usd).plus(deltaRealized);
      const dailyLossLimitUsd = D(cfg.paper_capital_usd).times(D(cfg.daily_loss_limit_pct)).div(HUNDRED);
      if (nextDailyPnl.lt(ZERO) && nextDailyPnl.abs().gte(dailyLossLimitUsd)) {
        circuitBreakerTripped = true;
      }
      run(
        db,
        `UPDATE crypto_corps_config
         SET paper_equity_usd=?, paper_peak_equity_usd=?, daily_realized_pnl_usd=?,
             daily_circuit_breaker_tripped=?, updated_at=?
         WHERE id='default'`,
        fmt2(nextEquity),
        fmt2(nextPeak),
        fmt2(nextDailyPnl),
        circuitBreakerTripped ? 1 : 0,
        ts,
      );
    }

    if (isClosed) {
      const won = realizedPnl.gt(ZERO);
      const sq = get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=?`, pos.squad_key);
      if (sq) {
        const sqGp = won ? D(sq.gross_profit_usd).plus(realizedPnl) : D(sq.gross_profit_usd);
        const sqGl = !won ? D(sq.gross_loss_usd).plus(realizedPnl.abs()) : D(sq.gross_loss_usd);
        const sqNet = D(sq.realized_pnl_usd).plus(realizedPnl);
        run(
          db,
          `UPDATE crypto_corps_squads
           SET total_trades=total_trades+1, winning_trades=winning_trades+?, losing_trades=losing_trades+?,
               gross_profit_usd=?, gross_loss_usd=?, realized_pnl_usd=?, updated_at=?
           WHERE squad_key=?`,
          won ? 1 : 0,
          won ? 0 : 1,
          fmt2(sqGp),
          fmt2(sqGl),
          fmt2(sqNet),
          ts,
          pos.squad_key,
        );
      }
      const mem = get(db, `SELECT * FROM crypto_corps_members WHERE robot_id=?`, pos.robot_id);
      if (mem) {
        const mGp = won ? D(mem.gross_profit_usd).plus(realizedPnl) : D(mem.gross_profit_usd);
        const mGl = !won ? D(mem.gross_loss_usd).plus(realizedPnl.abs()) : D(mem.gross_loss_usd);
        const mNet = D(mem.realized_pnl_usd).plus(realizedPnl);
        run(
          db,
          `UPDATE crypto_corps_members
           SET total_trades=total_trades+1, winning_trades=winning_trades+?, losing_trades=losing_trades+?,
               gross_profit_usd=?, gross_loss_usd=?, realized_pnl_usd=?, updated_at=?
           WHERE robot_id=?`,
          won ? 1 : 0,
          won ? 0 : 1,
          fmt2(mGp),
          fmt2(mGl),
          fmt2(mNet),
          ts,
          pos.robot_id,
        );
      }

      // Feed performance outcome into Robot Evolution & R&D Engine
      try {
        const robotRow = get(db, `SELECT academy_profile_id FROM factory_robots WHERE id=?`, pos.robot_id);
        if (robotRow?.academy_profile_id) {
          const qualityScore = won
            ? Math.min(100, Math.max(70, Math.round(75 + Number(rMultiple.toFixed(2)) * 6)))
            : Math.max(20, Math.min(60, Math.round(50 + Number(rMultiple.toFixed(2)) * 15)));
          evolutionRecord = recordMissionPerformance(
            db,
            {
              profileId: robotRow.academy_profile_id,
              robotId: pos.robot_id,
              missionId: pos.id,
              title: `Paper Trade ${pos.symbol} (${pos.strategy_key}) -> ${nextStatus}`,
              outcome: won ? 'SUCCESS' : nextStatus === 'CLOSED_PRE_COLLAPSE' ? 'PARTIAL' : 'FAILED',
              complexity: 75,
              qualityScore,
              risk: nextStatus === 'CLOSED_SL' && realizedPnl.abs().gt(riskUsd.times(D('1.35'))) ? 'HIGH' : 'MEDIUM',
              validated: true,
            },
            actor,
          );
        }
      } catch {
        // Evolution recording optional if academy profile is absent in minimal scenarios
      }

      // Automatic strict accountability on Stop-Loss Breach or Excessive Slippage
      const slBreachDetected =
        input?.stopLossBreached === true ||
        (nextStatus === 'CLOSED_SL' &&
          D(pos.stop_loss_price).minus(currentPrice).div(entryPrice).gt(D('0.03')));
      const slippageOverrunDetected = slippageBps.gt(D('150'));

      if (slBreachDetected || slippageOverrunDetected) {
        autoAccountabilityCase = recordSquadErrorAndAccountability(
          db,
          {
            squadKey: pos.squad_key,
            robotId: pos.robot_id,
            positionId: pos.id,
            errorCode: slBreachDetected ? 'STOP_LOSS_BREACH' : 'SLIPPAGE_OVERRUN',
            severity: slBreachDetected ? 'HIGH' : 'MEDIUM',
            summary: slBreachDetected
              ? `Automatic accountability: stop-loss breached on ${pos.symbol} (SL=${pos.stop_loss_price}, exit=${fmt8(currentPrice)})`
              : `Automatic accountability: excessive slippage (${fmt2(slippageBps)} bps) on ${pos.symbol}`,
            correctiveAction: 'Tighten liquidity filter and enforce automated pre-collapse / stop execution discipline.',
          },
          actor,
          { env },
        );
      }
    }

    writeCorpsAudit(db, actor.id, isClosed ? 'PAPER_POSITION_CLOSED' : 'PAPER_POSITION_UPDATED', positionId, {
      action,
      status: nextStatus,
      currentPrice: fmt8(currentPrice),
      realizedPnlUsd: fmt2(realizedPnl),
      triggeredEvents,
      circuitBreakerTripped,
    });

    return Object.freeze({
      position: formatPositionRow(get(db, `SELECT * FROM crypto_paper_positions WHERE id=?`, positionId)),
      triggeredEvents: Object.freeze(triggeredEvents),
      circuitBreakerTripped,
      evolutionRecord,
      autoAccountabilityCase,
    });
  });
}

/**
 * Supreme Command Strict Accountability Engine:
 * Records any tactical/risk error against a squad/robot, seals `details_json` at rest,
 * and enforces progressive sanctions WITHOUT hesitation:
 *   - LOW (strike 1)      -> WARNING_LOGGED
 *   - MEDIUM (strike 1)   -> ALLOCATION_PENALTY (-15% of current squad allocation -> transferred to Shield)
 *   - HIGH or >=2 strikes -> THROTTLED_AND_RETRAINED (-25% allocation + immediate Academy retraining)
 *   - CRITICAL or >=3 strikes -> SUSPENDED_AND_RETRAINED (0% allocation + robot SUSPENDED + mandatory Academy retraining)
 */
export function recordSquadErrorAndAccountability(db, input, actor, { env = process.env } = {}) {
  ensureCryptoSniperCorpsSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'trading.recordSquadErrorAndAccountability' });

  requireCorpsConfig(db);
  const squadKey = cleanSquadKey(input?.squadKey);
  const errorCode = cleanText(input?.errorCode, 'errorCode', 80).toUpperCase();
  if (!ACCOUNTABILITY_ERROR_SET.has(errorCode)) {
    throw new DomainError(`Unknown accountability errorCode: ${errorCode}`, 400);
  }
  const severity = cleanText(input?.severity, 'severity', 20).toUpperCase();
  if (!['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(severity)) {
    throw new DomainError("severity must be 'LOW', 'MEDIUM', 'HIGH', or 'CRITICAL'", 400);
  }
  const summary = cleanText(input?.summary, 'summary', 1200);
  const correctiveAction = input?.correctiveAction
    ? cleanText(input.correctiveAction, 'correctiveAction', 1200)
    : 'Mandatory Academy remedial drill and risk-rule audit.';

  return transact(db, () => {
    const squad = get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=?`, squadKey);
    if (!squad) throw new DomainError(`Squad not found: ${squadKey}`, 404);

    let member = null;
    if (input?.robotId) {
      const cleanRobotId = cleanText(input.robotId, 'robotId', 140);
      member = get(db, `SELECT * FROM crypto_corps_members WHERE robot_id=? AND squad_key=?`, cleanRobotId, squadKey);
      if (!member) throw new DomainError(`Member robot '${cleanRobotId}' not found in squad '${squadKey}'`, 404);
    } else {
      member = get(db, `SELECT * FROM crypto_corps_members WHERE squad_key=? ORDER BY strike_count DESC LIMIT 1`, squadKey);
    }

    const nextSquadStrikes = squad.strike_count + 1;
    const nextMemberStrikes = member ? member.strike_count + 1 : nextSquadStrikes;
    const effectiveStrikes = Math.max(nextSquadStrikes, nextMemberStrikes);
    const ts = nowIso();

    let sanctionApplied;
    let allocationPenalty = ZERO;
    let nextSquadStatus = squad.status;
    let nextMemberStatus = member?.status || 'ACTIVE';
    let triggerRetraining = false;
    let retrainingTargetLevel = 'EXPERT';

    const currentAlloc = D(squad.allocation_pct);
    const isProtectedRole = squad.is_shield_reserve === 1 || squad.is_command_oversight === 1;

    if (severity === 'CRITICAL' || effectiveStrikes >= 3) {
      sanctionApplied = 'SUSPENDED_AND_RETRAINED';
      triggerRetraining = true;
      retrainingTargetLevel = 'ELITE';
      nextMemberStatus = 'SUSPENDED';
      if (!isProtectedRole) {
        allocationPenalty = currentAlloc;
        nextSquadStatus = 'SUSPENDED';
      }
    } else if (severity === 'HIGH' || effectiveStrikes >= 2) {
      sanctionApplied = 'THROTTLED_AND_RETRAINED';
      triggerRetraining = true;
      retrainingTargetLevel = 'EXPERT';
      nextMemberStatus = 'THROTTLED';
      if (!isProtectedRole && currentAlloc.gt(ZERO)) {
        const trim = new FinDecimal(currentAlloc.times(D('0.25')).toFixed(2));
        allocationPenalty = Decimal.min(currentAlloc, trim);
        nextSquadStatus = 'THROTTLED';
      }
    } else if (severity === 'MEDIUM') {
      sanctionApplied = 'ALLOCATION_PENALTY';
      if (!isProtectedRole && currentAlloc.gt(ZERO)) {
        const trim = new FinDecimal(currentAlloc.times(D('0.15')).toFixed(2));
        allocationPenalty = Decimal.min(currentAlloc, trim);
      }
    } else {
      sanctionApplied = 'WARNING_LOGGED';
    }

    // Apply squad strikes, status, and exact decimal allocation transfer to RISK_AND_ANTI_FRAUD_SHIELD
    const nextSquadAlloc = currentAlloc.minus(allocationPenalty);
    run(
      db,
      `UPDATE crypto_corps_squads
       SET strike_count=?, status=?, allocation_pct=?, updated_at=?
       WHERE squad_key=?`,
      nextSquadStrikes,
      nextSquadStatus,
      fmt2(nextSquadAlloc),
      ts,
      squadKey,
    );
    if (allocationPenalty.gt(ZERO)) {
      const shield = get(db, `SELECT * FROM crypto_corps_squads WHERE is_shield_reserve=1 LIMIT 1`);
      if (shield && shield.squad_key !== squadKey) {
        const nextShieldAlloc = D(shield.allocation_pct).plus(allocationPenalty);
        run(
          db,
          `UPDATE crypto_corps_squads SET allocation_pct=?, updated_at=? WHERE squad_key=?`,
          fmt2(nextShieldAlloc),
          ts,
          shield.squad_key,
        );
      }
    }

    let retrainingEnrollment = null;
    if (member) {
      if (triggerRetraining) {
        retrainingEnrollment = sendFactoryRobotToAcademy(
          db,
          {
            robotId: member.robot_id,
            domainKeys: ['trading-markets', 'cybersecurity-defense'],
            targetLevel: retrainingTargetLevel,
          },
          actor,
          { env },
        );
        // Keep sanctioned robot strictly non-executable REVIEW until re-certified by Owner
        run(db, `UPDATE factory_robots SET status='REVIEW', is_visible=0, updated_at=? WHERE id=?`, ts, member.robot_id);
      }
      run(
        db,
        `UPDATE crypto_corps_members
         SET strike_count=?, status=?, retraining_count=retraining_count+?, updated_at=?
         WHERE id=?`,
        nextMemberStrikes,
        nextMemberStatus,
        triggerRetraining ? 1 : 0,
        ts,
        member.id,
      );
    }

    const caseId = randomUUID();
    const details = {
      errorCode,
      severity,
      summary,
      correctiveAction,
      previousAllocationPct: squad.allocation_pct,
      newAllocationPct: fmt2(nextSquadAlloc),
      allocationPenaltyPct: fmt2(allocationPenalty),
      squadStrikeCount: nextSquadStrikes,
      memberStrikeCount: member ? nextMemberStrikes : null,
      retrainingTriggered: Boolean(retrainingEnrollment),
      retrainingEnrollmentId: retrainingEnrollment?.enrollmentId ?? null,
    };
    const sealedDetails = sealJsonField(details, {
      world: 'intelligence',
      domain: 'crypto-sniper-corps',
      rowId: caseId,
      field: 'details_json',
      env,
    });

    run(
      db,
      `INSERT INTO crypto_accountability_ledger (
        id, squad_key, robot_id, position_id, error_code, severity,
        sanction_applied, allocation_penalty_pct, retraining_enrollment_id,
        details_json, recorded_by, created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      caseId,
      squadKey,
      member?.robot_id ?? null,
      input?.positionId ? cleanText(input.positionId, 'positionId', 140) : null,
      errorCode,
      severity,
      sanctionApplied,
      fmt2(allocationPenalty),
      retrainingEnrollment?.enrollmentId ?? null,
      sealedDetails,
      actor.id,
      ts,
    );

    writeCorpsAudit(db, actor.id, 'ACCOUNTABILITY_SANCTION_APPLIED', caseId, {
      squadKey,
      robotId: member?.robot_id ?? null,
      errorCode,
      severity,
      sanctionApplied,
      allocationPenaltyPct: fmt2(allocationPenalty),
      retrainingTriggered: Boolean(retrainingEnrollment),
    });

    return Object.freeze({
      caseRecord: formatAccountabilityRow(get(db, `SELECT * FROM crypto_accountability_ledger WHERE id=?`, caseId), env),
      squad: formatSquadRow(get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=?`, squadKey)),
      member: member ? formatMemberRow(get(db, `SELECT * FROM crypto_corps_members WHERE id=?`, member.id)) : null,
      retrainingEnrollment,
    });
  });
}

/**
 * Dynamic Squad & Fleet Expansion Engine:
 * Creates a brand-new specialized squad (e.g. 6th+ squad for an emerging narrative or opportunity surge)
 * OR adds specialist Dark-Genome robots to an existing squad.
 * Every new robot is manufactured via `manufactureDarkGenomeRobot` (`REVIEW` / `executable: false`,
 * all 6 mandatory `dark-guard` genes, NEVER `UNBOUNDED_SOVEREIGN`) and total allocations are cleanly
 * rebalanced to exact `100.00`%!
 */
export function expandCryptoSquad(db, input, actor, { env = process.env } = {}) {
  ensureCryptoSniperCorpsSchema(db);
  ensureDarkGenomeForgeSchema(db);
  ensureCustomGenomeSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'trading.expandCryptoSquad' });

  const cfg = requireCorpsConfig(db);
  if (input?.policyTier !== undefined && input?.policyTier !== null && String(input.policyTier).trim() !== '') {
    const reqTier = String(input.policyTier).trim().toUpperCase();
    if (reqTier === 'UNBOUNDED_SOVEREIGN') {
      throw new DomainError('UNBOUNDED_SOVEREIGN policyTier is strictly forbidden for Crypto Sniper Corps robots', 403);
    }
    if (!['RESTRICTED', 'DEPARTMENT_SCOPED', 'CAPPED_AUTONOMY'].includes(reqTier)) {
      throw new DomainError(`Invalid policyTier for Crypto Sniper Corps expansion: ${reqTier}`, 400);
    }
  }
  const effectiveExpansionTier =
    input?.policyTier && ['RESTRICTED', 'DEPARTMENT_SCOPED', 'CAPPED_AUTONOMY'].includes(String(input.policyTier).trim().toUpperCase())
      ? String(input.policyTier).trim().toUpperCase()
      : 'RESTRICTED';
  const squadKey = cleanSquadKey(input?.squadKey);
  const requestedLineages = Array.isArray(input?.lineages) && input.lineages.length > 0
    ? input.lineages
    : ['crypto-assets-researcher', 'paper-trading-simulator'];
  for (const lin of requestedLineages) {
    if (!VALID_LINEAGE_SET.has(lin)) {
      throw new DomainError(`Unknown Dark-Genome specialist lineage for expansion: ${lin}`, 400);
    }
  }

  const cryptoGeneCodes = Array.isArray(input?.cryptoGeneCodes) && input.cryptoGeneCodes.length > 0
    ? input.cryptoGeneCodes
    : ['binance_alpha_graduation_scorer', 'early_hit_and_run_exit_engine', 'blowoff_collapse_predictor'];
  for (const gc of cryptoGeneCodes) {
    if (!CRYPTO_GENE_BY_CODE.has(gc)) {
      throw new DomainError(`Unknown Crypto Corps gene code for expansion: ${gc}`, 400);
    }
  }

  const strategyKeys = Array.isArray(input?.strategyKeys) && input.strategyKeys.length > 0
    ? input.strategyKeys
    : ['narrative_rotation_leader_capture', 'early_launch_hit_and_run', 'blow_off_top_and_whale_exit_shield'];
  for (const sk of strategyKeys) {
    if (!STRATEGY_BY_KEY.has(sk)) {
      throw new DomainError(`Unknown Crypto Corps strategyKey for expansion: ${sk}`, 400);
    }
  }

  const requestedAllocationPct = optD(input?.requestedAllocationPct, '12.00');
  if (requestedAllocationPct.lt(D('5.00')) || requestedAllocationPct.gt(D('35.00'))) {
    throw new DomainError('requestedAllocationPct for expanded squad must be between 5.00 and 35.00', 400);
  }

  return transact(db, () => {
    seedDarkGenePool(db, actor);
    ensureCryptoGenesRegistered(db, actor);
    ensureCorpsEncyclopediaDomains(db, actor);

    const ts = nowIso();
    let squad = get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=?`, squadKey);
    const createdNewSquad = !squad;

    if (!squad) {
      const nameAr = cleanText(input?.nameAr || `فريق قنص متوسّع — ${squadKey}`, 'nameAr', 200);
      const nameEn = cleanText(input?.nameEn || `Expanded Specialist Squad ${squadKey}`, 'nameEn', 200);
      const horizon = cleanText(input?.horizon || 'DYNAMIC_OPPORTUNITY_CAPTURE', 'horizon', 80).toUpperCase();
      const totalSquads = get(db, `SELECT COUNT(*) AS n FROM crypto_corps_squads`).n;
      const code = `SQUAD-${String(totalSquads + 1).padStart(2, '0')}`;

      run(
        db,
        `INSERT INTO crypto_corps_squads (
          squad_key, code, name_ar, name_en, horizon, allocation_pct,
          min_allocation_pct, max_allocation_pct, is_shield_reserve,
          is_command_oversight, is_dynamic_expansion, status, strategy_keys_json,
          created_by, created_at, updated_at
        ) VALUES (?,?,?,?,?,?,?,?,0,0,1,'ACTIVE',?,?,?,?)`,
        squadKey,
        code,
        nameAr,
        nameEn,
        horizon,
        fmt2(requestedAllocationPct),
        '5.00',
        '35.00',
        JSON.stringify(strategyKeys),
        actor.id,
        ts,
        ts,
      );
      squad = get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=?`, squadKey);
    }

    const extraCustomGeneIds = cryptoGeneCodes.map((c) => CRYPTO_GENE_BY_CODE.get(c).id);
    const manufacturedRobots = [];

    for (let i = 0; i < requestedLineages.length; i += 1) {
      const lineageKey = requestedLineages[i];
      const roleCode = `EXP_${squadKey.slice(0, 20)}_${i + 1}`;
      const robotName = `${squad.name_ar} — متخصص #${i + 1}`;
      const produced = manufactureDarkGenomeRobot(
        db,
        {
          lineageKey,
          name: robotName,
          world: 'intelligence',
          team: squad.name_en,
          mission: input?.missionAr || `مهمة قنص توسّعية لفرص ${squad.name_ar} في وضع المحاكاة الورقية فقط مع حماية رأس المال أولاً.`,
          policyTier: effectiveExpansionTier,
          extraCustomGeneIds,
          encyclopediaDomainKeys: ['trading-markets', 'cybersecurity-defense'],
          autoSeedDarkGenes: false,
          autoEnrollAcademy: true,
          targetLevel: 'EXPERT',
          rationale: `Dynamic expansion by Supreme Command into squad ${squadKey}`,
        },
        actor,
        { env },
      );

      if (!produced.containmentAudit?.intact) {
        throw new DomainError('Expanded Dark-Genome robot failed containment integrity audit', 500);
      }

      const memberId = randomUUID();
      run(
        db,
        `INSERT INTO crypto_corps_members (
          id, squad_key, robot_id, deployment_id, role_code, name_ar, lineage_key,
          crypto_genes_json, status, created_at, updated_at
        ) VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,?)`,
        memberId,
        squadKey,
        produced.robot.id,
        produced.deployment.id,
        roleCode,
        robotName,
        lineageKey,
        JSON.stringify(extraCustomGeneIds),
        ts,
        ts,
      );

      manufacturedRobots.push(Object.freeze({
        memberId,
        robotId: produced.robot.id,
        deploymentId: produced.deployment.id,
        lineageKey,
        status: produced.robot.status,
        executable: false,
        containmentIntact: produced.containmentAudit.intact,
      }));
    }

    if (input?.proposalId) {
      const propId = cleanText(input.proposalId, 'proposalId', 140);
      run(
        db,
        `UPDATE crypto_expansion_proposals
         SET status='EXECUTED', executed_squad_key=?, executed_at=?
         WHERE id=? AND status='PROPOSED'`,
        squadKey,
        ts,
        propId,
      );
    }

    // Rebalance all squads cleanly so total === exact 100.00%
    const allocationChanges = rebalanceAllSquadAllocations(db, cfg.market_regime);
    const updatedSquads = all(db, `SELECT * FROM crypto_corps_squads ORDER BY code ASC`);
    const totalAllocationPct = fmt2(
      updatedSquads.reduce((acc, s) => acc.plus(D(s.allocation_pct)), ZERO),
    );

    writeCorpsAudit(db, actor.id, 'CRYPTO_SQUAD_EXPANDED', squadKey, {
      createdNewSquad,
      newRobotsCount: manufacturedRobots.length,
      proposalId: input?.proposalId ?? null,
      totalAllocationPct,
    });

    return Object.freeze({
      createdNewSquad,
      squad: formatSquadRow(get(db, `SELECT * FROM crypto_corps_squads WHERE squad_key=?`, squadKey)),
      manufacturedRobots: Object.freeze(manufacturedRobots),
      allocationChanges,
      totalAllocationPct,
      executable: false,
    });
  });
}

/**
 * Supreme Command Oversight Cycle:
 *   - Updates Market Regime (BULL_EXPANSION / RANGE_CHOP / BEAR_STRESS / FLASH_CRASH)
 *   - Evaluates exact `decimal.js` KPIs per squad & member
 *   - Dynamically rebalances allocations summing to exact `100.00`% while enforcing Shield Reserve floor
 *   - Automatically triggers Academy retraining for underperforming or high-strike members
 *   - Broadcasts winning field lessons to the Shared Experience Hub
 *   - Proposes (and optionally auto-executes) dynamic squad expansion whenever opportunity signals warrant!
 */
export function runSupremeCommandOversightCycle(db, input = {}, actor, { env = process.env } = {}) {
  ensureCryptoSniperCorpsSchema(db);
  ensureExecutiveCommandSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'trading.runSupremeCommandOversightCycle' });

  const cfg = requireCorpsConfig(db);
  const nextRegimeKey = input?.marketRegime
    ? String(input.marketRegime).trim().toUpperCase()
    : cfg.market_regime;
  if (!MARKET_REGIMES[nextRegimeKey]) {
    throw new DomainError(`Invalid marketRegime: ${nextRegimeKey}`, 400);
  }

  return transact(db, () => {
    const cycleId = randomUUID();
    const ts = nowIso();

    const resetBreaker = input?.resetDailyCircuitBreaker === true;
    run(
      db,
      `UPDATE crypto_corps_config
       SET market_regime=?, daily_circuit_breaker_tripped=?, last_oversight_at=?, updated_at=?
       WHERE id='default'`,
      nextRegimeKey,
      resetBreaker ? 0 : cfg.daily_circuit_breaker_tripped,
      ts,
      ts,
    );

    // 1. Dynamic Capital Rebalancing (exact 100.00% sum + regime-mandated Shield Reserve floor)
    const allocationChanges = rebalanceAllSquadAllocations(db, nextRegimeKey);

    // 2. Scan members for underperformance or high strikes -> proactive Academy retraining without hesitation
    const members = all(db, `SELECT * FROM crypto_corps_members ORDER BY created_at ASC`);
    const retrainedMembers = [];
    for (const mem of members) {
      const sq = get(db, `SELECT is_command_oversight FROM crypto_corps_squads WHERE squad_key=?`, mem.squad_key);
      if (sq?.is_command_oversight === 1) continue;
      const kpi = computeKpis(mem.total_trades, mem.winning_trades, mem.gross_profit_usd, mem.gross_loss_usd, mem.realized_pnl_usd);
      const poorPerformance =
        mem.total_trades >= 3 && (D(kpi.winRatePct).lt(D('42.00')) || D(kpi.profitFactor).lt(D('1.15')));
      const highStrikes = mem.strike_count >= 2 && mem.retraining_count < mem.strike_count;

      if (poorPerformance || highStrikes) {
        const enrollment = sendFactoryRobotToAcademy(
          db,
          {
            robotId: mem.robot_id,
            domainKeys: ['trading-markets', 'cybersecurity-defense'],
            targetLevel: 'EXPERT',
          },
          actor,
          { env },
        );
        const nextStatus = mem.status === 'SUSPENDED' ? 'SUSPENDED' : 'RETRAINING';
        run(
          db,
          `UPDATE crypto_corps_members SET status=?, retraining_count=retraining_count+1, updated_at=? WHERE id=?`,
          nextStatus,
          ts,
          mem.id,
        );
        run(db, `UPDATE factory_robots SET status='REVIEW', is_visible=0, updated_at=? WHERE id=?`, ts, mem.robot_id);
        retrainedMembers.push(Object.freeze({
          robotId: mem.robot_id,
          squadKey: mem.squad_key,
          reason: poorPerformance ? 'UNDERPERFORMANCE_KPI_BREACH' : 'ELEVATED_STRIKE_COUNT',
          winRatePct: kpi.winRatePct,
          profitFactor: kpi.profitFactor,
          enrollmentId: enrollment.enrollmentId,
        }));
      }
    }

    // 3. Broadcast winning experience from top-performing profitable member to Shared Experience Hub
    let experienceBroadcast = null;
    const topWinner = members
      .filter((m) => m.winning_trades >= 1 && D(m.realized_pnl_usd).gt(ZERO))
      .sort((a, b) => D(b.realized_pnl_usd).cmp(D(a.realized_pnl_usd)))[0];

    if (topWinner) {
      ensureCorpsEncyclopediaDomains(db, actor);
      const topKpi = computeKpis(
        topWinner.total_trades,
        topWinner.winning_trades,
        topWinner.gross_profit_usd,
        topWinner.gross_loss_usd,
        topWinner.realized_pnl_usd,
      );
      experienceBroadcast = broadcastRobotExperience(
        db,
        {
          sourceRobotId: topWinner.robot_id,
          sourceWorld: 'intelligence',
          domainKey: 'trading-markets',
          specialization: topWinner.lineage_key,
          title: `Winning Paper Strategy Lesson — ${topWinner.squad_key}`,
          experienceSummary: `Squad ${topWinner.squad_key} achieved WinRate ${topKpi.winRatePct}% and ProfitFactor ${topKpi.profitFactor} with Net Paper PnL $${topWinner.realized_pnl_usd} under regime ${nextRegimeKey}.`,
          acquiredSkills: ['tp1-breakeven-capital-lock', 'pre-collapse-blowoff-exit', 'decimal-risk-sizing'],
          lessonsLearned: [
            'Fast TP1 partial profit-taking and immediate breakeven SL lock protects capital during early coin volatility.',
            'Combining Dark anti-fraud VETO with regime risk throttling cuts tail drawdowns significantly.',
          ],
          pitfallsAvoided: ['chasing-extended-vertical-pumps', 'unverified-honeypot-contracts'],
          evidenceRefs: [`crypto-corps:oversight:${cycleId}`],
          confidenceScore: 88,
          impactLevel: 'HIGH',
        },
        actor,
        { env },
      );
    }

    // 4. Opportunity Pressure Analysis -> Proactive Expansion Proposal (& optional autonomous execution)
    let expansionProposal = null;
    let executedExpansion = null;
    const oppSignals = input?.opportunitySignals && typeof input.opportunitySignals === 'object'
      ? input.opportunitySignals
      : null;

    if (oppSignals) {
      const queueDepth = optD(oppSignals.queueDepth, '0');
      const unaddressed = optD(oppSignals.unaddressedOpportunities, '0');
      const avgOppScore = clampD(optD(oppSignals.avgOpportunityScore, '75'), 0, 100);
      const pressureScore = clampD(
        queueDepth.times(3).plus(unaddressed.times(5)).plus(avgOppScore.times('0.45')),
        0,
        100,
      );

      if (pressureScore.gte(D('70')) || input?.forceProposal === true) {
        const propId = randomUUID();
        const propSquadKey = cleanSquadKey(oppSignals.recommendedSquadKey || 'AI_DEPIN_NARRATIVE_SNIPER');
        const propNameAr = cleanText(
          oppSignals.recommendedNameAr || `فريق قنص قطاع ${oppSignals.narrative || 'الفرص الصاعدة'}`,
          'recommendedNameAr',
          200,
        );
        const propNameEn = cleanText(
          oppSignals.recommendedNameEn || `${oppSignals.narrative || 'Emerging Narrative'} Specialist Sniper Squad`,
          'recommendedNameEn',
          200,
        );
        const narrative = cleanText(oppSignals.narrative || 'EMERGING_SECTOR_ROTATION', 'narrative', 120);
        const recAlloc = fmt2(clampD(optD(oppSignals.recommendedAllocationPct, '12.00'), '5.00', '25.00'));
        const recLineages = Array.isArray(oppSignals.recommendedLineages) && oppSignals.recommendedLineages.length > 0
          ? oppSignals.recommendedLineages.filter((l) => VALID_LINEAGE_SET.has(l))
          : ['crypto-assets-researcher', 'paper-trading-simulator'];
        const recStrategies = Array.isArray(oppSignals.recommendedStrategies) && oppSignals.recommendedStrategies.length > 0
          ? oppSignals.recommendedStrategies.filter((s) => STRATEGY_BY_KEY.has(s))
          : ['narrative_rotation_leader_capture', 'early_launch_hit_and_run', 'blow_off_top_and_whale_exit_shield'];
        const rationale = cleanText(
          oppSignals.rationale ||
            `High opportunity pressure (${fmt2(pressureScore)}/100) with ${fmt2(unaddressed)} unaddressed setups in ${narrative}; Supreme Command recommends dedicated squad expansion.`,
          'rationale',
          1000,
        );

        run(
          db,
          `INSERT INTO crypto_expansion_proposals (
            id, proposed_squad_key, proposed_name_ar, proposed_name_en, narrative_or_catalyst,
            recommended_allocation_pct, recommended_lineages_json, recommended_strategies_json,
            opportunity_pressure_score, rationale, status, proposed_by, created_at
          ) VALUES (?,?,?,?,?,?,?,?,?,?,'PROPOSED',?,?)`,
          propId,
          propSquadKey,
          propNameAr,
          propNameEn,
          narrative,
          recAlloc,
          JSON.stringify(recLineages),
          JSON.stringify(recStrategies),
          fmt2(pressureScore),
          rationale,
          actor.id,
          ts,
        );

        if (input?.autoExecuteExpansion === true) {
          executedExpansion = expandCryptoSquad(
            db,
            {
              proposalId: propId,
              squadKey: propSquadKey,
              nameAr: propNameAr,
              nameEn: propNameEn,
              horizon: 'DYNAMIC_NARRATIVE_CAPTURE',
              lineages: recLineages,
              strategyKeys: recStrategies,
              requestedAllocationPct: recAlloc,
            },
            actor,
            { env },
          );
        }
        expansionProposal = formatProposalRow(get(db, `SELECT * FROM crypto_expansion_proposals WHERE id=?`, propId));
      }
    }

    const updatedSquads = all(db, `SELECT * FROM crypto_corps_squads ORDER BY code ASC`).map(formatSquadRow);
    const totalAllocationPct = fmt2(
      updatedSquads.reduce((acc, s) => acc.plus(D(s.allocationPct)), ZERO),
    );
    const updatedCfg = get(db, `SELECT * FROM crypto_corps_config WHERE id='default'`);
    const peak = D(updatedCfg.paper_peak_equity_usd);
    const eq = D(updatedCfg.paper_equity_usd);
    const drawdownPct = peak.gt(ZERO) ? fmt2(peak.minus(eq).div(peak).times(HUNDRED)) : '0.00';

    writeCorpsAudit(db, actor.id, 'SUPREME_COMMAND_OVERSIGHT_CYCLE', cycleId, {
      marketRegime: nextRegimeKey,
      totalAllocationPct,
      allocationChangesCount: allocationChanges.length,
      retrainedMembersCount: retrainedMembers.length,
      expansionProposed: Boolean(expansionProposal),
      expansionAutoExecuted: Boolean(executedExpansion),
      experienceBroadcastId: experienceBroadcast?.id ?? null,
    });

    return Object.freeze({
      cycleId,
      marketRegime: nextRegimeKey,
      regimePolicy: MARKET_REGIMES[nextRegimeKey],
      portfolioDrawdownPct: drawdownPct,
      totalAllocationPct,
      allocationChanges,
      squads: Object.freeze(updatedSquads),
      retrainedMembers: Object.freeze(retrainedMembers),
      experienceBroadcast,
      expansionProposal,
      executedExpansion,
      ranAt: ts,
    });
  });
}

/**
 * Read-only live command overview of the Sovereign Crypto Sniper Corps.
 * Safe to call even before `provisionCryptoSniperCorps` (never creates rows).
 */
export function getCryptoCorpsOverview(db, { env = process.env } = {}) {
  ensureCryptoSniperCorpsSchema(db);
  const cfg = get(db, `SELECT * FROM crypto_corps_config WHERE id='default'`);
  if (!cfg) {
    return Object.freeze({
      provisioned: false,
      mode: 'PAPER_SIMULATION_ONLY',
      realExchangeExecution: false,
      walletPrivateKeysAllowed: false,
      globalKillSwitchEngaged: isGlobalKillSwitchEngaged(db),
      config: null,
      squads: Object.freeze([]),
      members: Object.freeze([]),
      openPositions: Object.freeze([]),
      recentPositions: Object.freeze([]),
      recentEvaluations: Object.freeze([]),
      accountabilityCases: Object.freeze([]),
      expansionProposals: Object.freeze([]),
      stats: Object.freeze({
        squadsCount: 0,
        membersCount: 0,
        evaluationsCount: 0,
        openPositionsCount: 0,
        closedPositionsCount: 0,
        accountabilityCasesCount: 0,
        expansionProposalsCount: 0,
        totalAllocationPct: '0.00',
        portfolioDrawdownPct: '0.00',
        openRiskHeatUsd: '0.00',
      }),
    });
  }

  const squads = all(db, `SELECT * FROM crypto_corps_squads ORDER BY code ASC`).map(formatSquadRow);
  const members = all(db, `SELECT * FROM crypto_corps_members ORDER BY created_at ASC`).map(formatMemberRow);
  const openPosRows = all(
    db,
    `SELECT * FROM crypto_paper_positions WHERE status IN ('OPEN','PARTIALLY_TAKEN') ORDER BY opened_at DESC`,
  );
  const openPositions = openPosRows.map(formatPositionRow);
  const recentPositions = all(
    db,
    `SELECT * FROM crypto_paper_positions ORDER BY updated_at DESC LIMIT 25`,
  ).map(formatPositionRow);
  const recentEvaluations = all(
    db,
    `SELECT * FROM crypto_opportunity_evaluations ORDER BY created_at DESC LIMIT 25`,
  ).map((r) => formatEvaluationRow(r, env));
  const accountabilityCases = all(
    db,
    `SELECT * FROM crypto_accountability_ledger ORDER BY created_at DESC LIMIT 25`,
  ).map((r) => formatAccountabilityRow(r, env));
  const expansionProposals = all(
    db,
    `SELECT * FROM crypto_expansion_proposals ORDER BY created_at DESC LIMIT 20`,
  ).map(formatProposalRow);

  const totalAllocationPct = fmt2(squads.reduce((acc, s) => acc.plus(D(s.allocationPct)), ZERO));
  const peak = D(cfg.paper_peak_equity_usd);
  const eq = D(cfg.paper_equity_usd);
  const drawdownPct = peak.gt(ZERO) ? fmt2(peak.minus(eq).div(peak).times(HUNDRED)) : '0.00';
  const openRiskHeatUsd = fmt2(openPosRows.reduce((acc, p) => acc.plus(D(p.risk_amount_usd)), ZERO));

  return Object.freeze({
    provisioned: true,
    mode: cfg.mode,
    realExchangeExecution: false,
    walletPrivateKeysAllowed: false,
    globalKillSwitchEngaged: isGlobalKillSwitchEngaged(db),
    config: Object.freeze({
      mode: cfg.mode,
      paperCapitalUsd: cfg.paper_capital_usd,
      paperEquityUsd: cfg.paper_equity_usd,
      paperPeakEquityUsd: cfg.paper_peak_equity_usd,
      dailyRealizedPnlUsd: cfg.daily_realized_pnl_usd,
      dailyLossLimitPct: cfg.daily_loss_limit_pct,
      maxSingleTradeRiskPct: cfg.max_single_trade_risk_pct,
      maxOpenHeatPct: cfg.max_open_heat_pct,
      marketRegime: cfg.market_regime,
      regimePolicy: MARKET_REGIMES[cfg.market_regime],
      dailyCircuitBreakerTripped: cfg.daily_circuit_breaker_tripped === 1,
      lastOversightAt: cfg.last_oversight_at,
      provisionedBy: cfg.provisioned_by,
      createdAt: cfg.created_at,
      updatedAt: cfg.updated_at,
    }),
    squads: Object.freeze(squads),
    members: Object.freeze(members),
    openPositions: Object.freeze(openPositions),
    recentPositions: Object.freeze(recentPositions),
    recentEvaluations: Object.freeze(recentEvaluations),
    accountabilityCases: Object.freeze(accountabilityCases),
    expansionProposals: Object.freeze(expansionProposals),
    stats: Object.freeze({
      squadsCount: squads.length,
      membersCount: members.length,
      evaluationsCount: get(db, `SELECT COUNT(*) AS n FROM crypto_opportunity_evaluations`).n,
      openPositionsCount: openPositions.length,
      closedPositionsCount: get(db, `SELECT COUNT(*) AS n FROM crypto_paper_positions WHERE status LIKE 'CLOSED_%'`).n,
      accountabilityCasesCount: get(db, `SELECT COUNT(*) AS n FROM crypto_accountability_ledger`).n,
      expansionProposalsCount: get(db, `SELECT COUNT(*) AS n FROM crypto_expansion_proposals`).n,
      totalAllocationPct,
      portfolioDrawdownPct: drawdownPct,
      openRiskHeatUsd,
    }),
  });
}
