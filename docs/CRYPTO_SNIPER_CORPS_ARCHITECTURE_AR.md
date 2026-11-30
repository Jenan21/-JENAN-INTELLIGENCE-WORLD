# معمارية فيلق القنص والاستخبارات الرقمية والقيادة العليا (Sovereign Crypto Alpha, Breakout & Tactical Sniper Corps)

**العالم:** عالم الذكاء السيادي (`-JENAN-INTELLIGENCE-WORLD`)  
**الوضع التشغيلي الملزم:** `PAPER_SIMULATION_ONLY` (استخبارات كمية وتخطيط ومحاكاة ورقية فقط)  
**الوحدة الخلفية:** `src/trading/crypto-sniper-corps.mjs`

---

## 1. الحدود الدستورية والأمنية غير القابلة للتفاوض

1. **وضع المحاكاة الورقية والاستخبارات فقط (`PAPER_SIMULATION_ONLY`):**
   - صفر مفاتيح محافظ رقمية (`walletPrivateKeysAllowed: false`).
   - صفر أوامر تداول حقيقية على المنصات (`realExchangeExecution: false`).
   - صفر استدعاءات نماذج مدفوعة خارجية أو مهام خلفية تلقائية.
2. **الاحتواء الظلامي الإلزامي (`Dark-Genome Forge`):**
   - يُصنّع كل روبوت داخل الفيلق حصريًا عبر `manufactureDarkGenomeRobot`.
   - يبدأ كل روبوت في حالة `REVIEW` وبقيمة `executable: false` بانتظار تأهيل الأكاديمية الظلامية (8 مراحل) والتقييم الأعمى المستقل وإطلاق المالك الصريح.
   - يحمل كل روبوت إلزاميًا جميع **حراس الأمان الستة غير القابلين للإزالة (`dark-guard`)** مع حظر قاطع لفئة `UNBOUNDED_SOVEREIGN`.
   - يتم التحقق الحي ضد العبث (`auditDarkRobotContainment`) قبل فتح أي صفقة ورقية (Fail-Closed).
3. **قاعدة صفر بيانات عملاء شخصية (`Zero-PII`):**
   - فحص `assertSovereignSanitizedPayload` على كل عملية كتابة أو تقييم أو محاسبة أو إشراف أو توسّع (رفض فوري `HTTP 422`).
4. **التشفير أثناء الحفظ (`AES-256-GCM`):**
   - تشفير `crypto_opportunity_evaluations.plan_json` و`crypto_accountability_ledger.details_json` عبر `sealJsonField` / `openJsonField` تحت النطاق `crypto-sniper-corps` وتسجيل الجدولين في `MANAGED_ENCRYPTED_TARGETS` لدعم الفحص وتدوير المفاتيح الكامل.
5. **قاطع الإيقاف الطارئ العالمي (`Global Kill-Switch`):**
   - التزام صارم بـ `executive_kill_switches` بنمط Fail-Closed: عند تفعيله تُعاد نتيجة `VETO_KILL_SWITCH` لكل تقييم، ويُحظر فتح أو تعديل أي صفقة ورقية (`HTTP 403`).
6. **دقة حسابية مالية مطلقة (`decimal.js`):**
   - جميع حسابات الأسعار، الكميات، المخاطرة، الأرباح والخسائر، الرسوم والانزلاق، وتوزيع نسب رأس المال (`100.00%`) تُحسب بـ `decimal.js` بدقة 34 رقمًا وتقريب `ROUND_HALF_EVEN`.
7. **قاعدة تهيئة المخطط دون صفوف تلقائية:**
   - `ensureCryptoSniperCorpsSchema(db)` تنشئ الجداول والفهارس فقط (**صفر صفوف تلقائية** حتى يستدعي المالك `provisionCryptoSniperCorps` صراحةً).

---

## 2. الفرق الخمسة الأساسية والروبوتات الثمانية التأسيسية

| الرمز | مفتاح الفريق | الدور والمهمة | التوزيع الافتراضي | الأفق الزمني |
| :--- | :--- | :--- | :---: | :--- |
| `SQUAD-01` | `LAUNCH_FUNDAMENTAL_SNIPER` | فريق قنص العملات فور ظهورها وتقييم المشاريع والعقود | `30.00%` | `EARLY_LAUNCH_TO_LONG_TERM` |
| `SQUAD-02` | `BINANCE_ALPHA_SNIPER` | فريق عملات منصة Binance Alpha وتدرّج الإدراج | `25.00%` | `SHORT_TO_MEDIUM_TERM` |
| `SQUAD-03` | `FIRST_BREAKOUT_CANDLE_SNIPER` | فريق قنص أول شمعة ارتفاع وزخم الاختراق وتدفق الأوامر | `25.00%` | `SHORT_TERM_SCALP_AND_SWING` |
| `SQUAD-04` | `RISK_AND_ANTI_FRAUD_SHIELD` | درع حماية رأس المال والاحتياطي النقدي ونقض الاحتيال الظلامي | `20.00%` | `PORTFOLIO_WIDE_GUARD` |
| `SQUAD-05` | `SUPREME_COMMAND_OVERSIGHT` | فريق القيادة العليا والإشراف والمحاسبة وإعادة التأهيل والتوسّع | `0.00%` | `STRATEGIC_COMMAND_AND_EXPANSION` |

**إجمالي التوزيع الافتراضي:** `30.00 + 25.00 + 25.00 + 20.00 + 0.00 = 100.00%` بدقة تامة.

**الروبوتات الثمانية التأسيسية (`INITIAL_CORPS_ROSTER`):**
1. قناص الإطلاقات والتقييم الجوهري للعملات (`crypto-assets-researcher`) — `SQUAD-01`
2. مدقق العقود الذكية وكاشف مصائد الإطلاق (`smart-contract-assurance-reviewer`) — `SQUAD-01`
3. قناص عملات Binance Alpha وتدرّج الإدراج (`crypto-assets-researcher`) — `SQUAD-02`
4. محلل سيولة Alpha وكاشف التداول الوهمي (`fraud-intelligence-analyst`) — `SQUAD-02`
5. قناص أول شمعة اشتعال وزخم الاختراق (`paper-trading-simulator`) — `SQUAD-03`
6. راصد تدفق الأوامر والخروج الاستباقي قبل الانهيار (`fraud-intelligence-analyst`) — `SQUAD-03`
7. حارس درع رأس المال ومقاس الصفقات الدقيق (`portfolio-risk-observer`) — `SQUAD-04`
8. القائد الأعلى للإشراف والمحاسبة والتوسّع التلقائي (`defensive-intelligence-orchestrator`) — `SQUAD-05`

---

## 3. الاستراتيجيات المخضرمة الـ 14 (`CRYPTO_VETERAN_STRATEGIES`)

| الكود | المفتاح | الغرض التكتيكي والاستراتيجي |
| :--- | :--- | :--- |
| `STRAT-01` | `launch_fundamental_gem_dca` | تجميع 3 شرائح (40% / 35% / 25%) على المشاريع التأسيسية الموثّقة |
| `STRAT-02` | `early_launch_hit_and_run` | **الضرب السريع للارتفاع المبكر:** مخاطرة مضبوطة (`0.65%`)، استرجاع رأس المال عند `TP1` (50% + وقف تعادل)، وقف متحرك `7%`، وخروج قبل الانهيار |
| `STRAT-03` | `binance_alpha_pullback_reaccumulation` | الشراء على تصحيح إعادة التجميع وقاع أعلى بعد الإعلان الأولي لعملات Binance Alpha |
| `STRAT-04` | `binance_alpha_graduation_frontrun` | استباق التدرّج من Binance Alpha نحو Futures وSpot مع خروج متدرج قبل البيع على الخبر |
| `STRAT-05` | `first_green_ignition_candle` | قنص أول شمعة خضراء خارجة من الانضغاط بحجم `>= 3x` وجسم `>= 65%` وفتيل علوي `<= 25%` |
| `STRAT-06` | `multi_tf_momentum_cascade` | توافق شلال الزخم وإعادة الاختبار عبر فواصل `1m / 5m / 15m / 1h` |
| `STRAT-07` | `orderflow_cvd_imbalance_scalp` | مضاربة قصيرة على اختلال دفتر الطلبات وCVD الموجب بعائد/مخاطرة `>= 2.5` |
| `STRAT-08` | `smart_money_whale_accumulation_shadow` | تتبّع التجميع الصافي للأموال الذكية على السلسلة قبل الاختراق |
| `STRAT-09` | `narrative_rotation_leader_capture` | قنص العملة القائدة عند دوران السيولة بين القطاعات (`AI / RWA / DePIN / DeFi / L2`) |
| `STRAT-10` | `post_dip_liquidity_sweep_reversal` | دخول الانعكاس بعد كنس السيولة واستعادة المستوى بحجم عالٍ |
| `STRAT-11` | `scaled_take_profit_and_free_ride` | جني الأرباح المتدرّج (50% `TP1` + تعادل -> 30% `TP2` -> 20% `TP3` رحلة مجانية) |
| `STRAT-12` | `blow_off_top_and_whale_exit_shield` | **درع الخروج قبل الانهيار:** إغلاق استباقي عند قمة ذروة تصريفية وفتيل علوي `> 45%` وتدفق حيتان للمنصات وانقلاب `CVD` |
| `STRAT-13` | `unlock_and_dilution_preemptive_hedge` | خفض المخاطرة 50% عند فك قفل `3%–4.99%` خلال 7 أيام وحظر الدخول عند `>= 5%` |
| `STRAT-14` | `btc_regime_adaptive_throttle` | ضبط المخاطرة واحتياطي الدرع تلقائيًا وفق الأنظمة الأربعة (`BULL_EXPANSION` / `RANGE_CHOP` / `BEAR_STRESS` / `FLASH_CRASH`) |

---

## 4. حزمة الجينات (12 جينًا تخصصيًا + 26 جينًا ظلاميًا)

تُسجّل الجينات الـ 12 في `custom_gene_definitions` ضمن تصنيفات غير ظلامية (`crypto-alpha`, `crypto-microstructure`, `crypto-risk`, `crypto-command`) لتتكامل داخل جينوم الروبوت مع الجينات الظلامية الـ 26:
- `tokenomics_vesting_decoder`
- `smart_contract_rug_detector`
- `osint_founder_credibility_radar`
- `binance_alpha_graduation_scorer`
- `first_candle_ignition_detector`
- `orderflow_cvd_microstructure`
- `early_hit_and_run_exit_engine`
- `blowoff_collapse_predictor`
- `kelly_decimal_position_sizer`
- `btc_macro_regime_sentinel`
- `supreme_squad_allocator_auditor`
- `autonomous_squad_expansion_planner`

---

## 5. قواعد النقض الصارم لدرع مكافحة الاحتيال (`RISK_AND_ANTI_FRAUD_SHIELD`)

يُصدر النظام قرار `VETO_ANTI_FRAUD_SHIELD` فوريًا وبحجم صفقة `0.00` عند رصد أي مما يلي:
- عقد مصيدة (`isHoneypot === true`) أو صلاحية سك غير محدود (`canMintUnlimited === true`) أو تجميد التحويلات (`canFreezeTransfers === true`).
- ضريبة بيع أو شراء تتجاوز `8%`.
- قفل سيولة أقل من `50%` (`lpLockedPct < 50`).
- تركّز أكبر 10 محافظ داخلية فوق `35%` (`top10InsiderHoldersPct > 35`).
- نسبة تداول غسيل وهمي فوق `45%` (`washTradingRatio > 0.45`).
- سيولة أقل من `$50,000` أو عقد غير موثّق مع سيولة/تركّز عالي المخاطر.

---

## 6. منظومة القيادة العليا والمحاسبة وإعادة التأهيل والتوسّع الذاتي

1. **العقوبات التصاعدية الصارمة (`recordSquadErrorAndAccountability`):**
   - `LOW` (المخالفة الأولى): `WARNING_LOGGED`.
   - `MEDIUM`: `ALLOCATION_PENALTY` (خصم `15%` من حصة الفريق وتحويلها فورًا لدرع الحماية مع بقاء المجموع `100.00%`).
   - `HIGH` أو المخالفة الثانية: `THROTTLED_AND_RETRAINED` (تقييد `-25%` + إرسال فوري للأكاديمية عبر `sendFactoryRobotToAcademy`).
   - `CRITICAL` أو المخالفة الثالثة فأكثر: `SUSPENDED_AND_RETRAINED` (تعليق `0.00%` + إعادة `factory_robots.status = 'REVIEW'` + إعادة تأهيل إلزامية بمستوى `ELITE`).
2. **دورة القيادة العليا (`runSupremeCommandOversightCycle`):**
   - تحديث النظام السوقي وإعادة التوازن التلقائي بحفظ حد أدنى لدرع الحماية (`15%` صاعد، `25%` عرضي، `40%` هابط، `100%` دفاع كامل عند `FLASH_CRASH`) وبمجموع دقيق `100.00%`.
   - إعادة تأهيل تلقائية لأي عضو منخفض الأداء (`totalTrades >= 3` و`WinRate < 42%` أو `ProfitFactor < 1.15`).
   - بث الدروس الناجحة إلى مركز الخبرات المشترك عبر `broadcastRobotExperience`.
   - رصد ضغط الفرص (`opportunitySignals`) وإنشاء مقترح توسّع (`crypto_expansion_proposals`) وتنفيذه تلقائيًا عند طلب `autoExecuteExpansion: true` لإنشاء فرق إضافية (`SQUAD-06+`) بروبوتات ظلامية محكومة في حالة `REVIEW`.

---

## 7. عقد واجهات HTTP API

### أ. جسر بوابة المالك (`Authorization: Bearer <JENAN_PORTAL_BRIDGE_SECRET>`)
يدعم المسارين `/api/v1/trading/crypto-corps/*` و`/api/bridge/owner/trading/crypto-corps/*`:
- `GET /catalog` (`200`) — الكتالوج الكامل (5 فرق + 14 استراتيجية + 12 جينًا + الأنظمة السوقية)
- `GET /overview` (`200`) — اللوحة التشغيلية الحية
- `POST /provision` (`201`) — تأسيس الفيلق والفرق الخمسة والروبوتات الثمانية
- `POST /evaluate` (`201`) — تقييم فرصة عملة وإصدار خطة `decimal.js` مشفّرة
- `POST /positions/open` (`201`) — فتح صفقة محاكاة ورقية فقط
- `POST /positions/update` (`200`) — تحديث سعر السوق أو تشغيل TP1/التعادل/الوقف المتحرك/درع ما قبل الانهيار
- `POST /accountability/record` (`201`) — تسجيل مخالفة وتطبيق العقوبة التصاعدية وإعادة التأهيل
- `POST /oversight/run` (`200`) — تشغيل دورة القيادة العليا وإعادة التوزيع والتوسّع
- `POST /squads/expand` (`201`) — إنشاء فريق إضافي أو تعزيز فريق قائم بروبوتات ظلامية محكومة

### ب. لوحة المالك المحلية (كوكي جلسة `jenan_owner` + `Same-Origin`)
- `GET /api/admin/crypto-corps` (`200`)
- `POST /api/admin/crypto-corps/provision` (`201`)
- `POST /api/admin/crypto-corps/evaluate` (`201`)
- `POST /api/admin/crypto-corps/positions/open` (`201`)
- `POST /api/admin/crypto-corps/positions/update` (`200`)
- `POST /api/admin/crypto-corps/accountability` (`201`)
- `POST /api/admin/crypto-corps/oversight` (`200`)
- `POST /api/admin/crypto-corps/expand` (`201`)
