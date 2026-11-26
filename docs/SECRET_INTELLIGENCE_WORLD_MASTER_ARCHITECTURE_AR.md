# المخطط المعماري والقيادي الشامل — عالم الذكاء السري (`JENAN SECRET INTELLIGENCE WORLD`)

> **الإصدار السيادي المكتمل:** `3.0.0-complete-intelligence-world` (متوافق مع `2.1.0-secret-world-production-and-evolution`)  
> **المستودع الحصري:** `Jenan21/-JENAN-INTELLIGENCE-WORLD`  
> **الحالة الدستورية:** عزل تام عن بيانات العملاء (`Stateless / Zero-PII Payload`) + دقة عشرية `decimal.js` + صفر تلفيق + قفل تفعيل المالك (`Owner Launch Lock`).  
> **مرجع نقل المصنع والأكاديمية والتطوير:** انظر [`docs/ROBOT_PRODUCTION_ACADEMY_EVOLUTION_MIGRATION_AR.md`](ROBOT_PRODUCTION_ACADEMY_EVOLUTION_MIGRATION_AR.md).

---

## 1. مبدأ السيادة واكتمال المنظومة (100% Ready Except External Wiring)

وفق التوجيه الاستراتيجي لمالك منصة جنان برو، يمتلك **عالم الذكاء السري (`-JENAN-INTELLIGENCE-WORLD`)** الآن **100%** من جميع المقومات والمحركات والأقسام دون أي نقص برمجي قبل الربط الإنتاجي:
1. **منظومة المحركات المركزية الـ 29 عبر 5 أحواض عزل (5 Bulkhead Pools):**
   - `software` (`4321` — **5 محركات**): `pdf`, `sheets`, `docs`, `files` (شاملاً `fileIntegrity`/`fileCompare`/`dataFormat`/`zipExtract`), و`clean` (`clean-hygiene-engine.mjs`).
   - `design` (`4322` — **4 محركات**): `creative`, `brand`, `brochure`, `documents`.
   - `marketing` (`4323` — **3 محركات**): `social`, `ads`, `web`.
   - `business-analysis` (`4324` — **13 محركاً حتمياً بـ `decimal.js`**): 7 تحليلية + 6 تشخيصية.
   - `spatial-maps` (`4325` — **4 محركات مكانية**): `site-suitability`, `spatial-routing`, `geofence-catchment`, `map-layers`.
2. **مصنع الروبوتات الحر + مُركّب الجينات والصفات بلا قيود برمجية (`src/factory/custom-genome-composer.mjs`):**
   - تسجيل أي جين أو سمة أو قدرة مخصّصة ديناميكياً فوق الـ **682 مواصفة جينية** والـ **475 مخططاً** بلا قيد مخطط ثابت.
   - تركيب روبوت مخصّص بالكامل (`manufactureCustomRobot`)، وتهجين جينوم من والدَين أو أكثر (`composeHybridGenome`)، وترقية الأجيال (`upgradeRobotGenome`).
3. **محرك دستور وسياسات الروبوتات الديناميكية عند بدء الإنتاج (`src/factory/robot-constitution-engine.mjs`):**
   - إصدار دستور مستقل مُرقَّم لكل روبوت لحظة إنتاجه يختلف حسب دوره: مقيّد (`RESTRICTED`)، مختص بقسم/عالم (`DEPARTMENT_SCOPED`)، بحدود وسقوف مالية ومهامية دقيقة بـ `decimal.js` (`CAPPED_AUTONOMY`)، بلا حدود تشغيلية داخل السياج السيادي (`UNBOUNDED_SOVEREIGN`)، أو بنود دستورية مخصصة بالكامل (`CUSTOM`).
   - محرك فرض حتمي فوري (`evaluateConstitutionAction`) يغلق بأمان (`Fail-Closed`) دون دستور نشط ويخضع دوماً لزر الإيقاف العام `Kill-Switch`.
4. **الأكاديمية والتطوير الذاتي للمناهج (`src/academy/academy-self-evolution-engine.mjs` + `src/academy/*`):**
   - إنشاء كليات وتخصصات وبرامج جديدة ديناميكياً في قاعدة البيانات (`registerDynamicAcademyDomain`).
   - إغلاق حلقة التطوير الذاتي للأكاديمية (`reviewAndApplyCurriculumProposal`) باعتماد مقترحات التطوير وإصدار نسخ مناهج ودروس ومهارات جديدة آلياً.
   - جسر تلقائي (`sendFactoryRobotToAcademy`) يرسل كل روبوت منتَج من المصنع مباشرة إلى مساره الدراسي مزوّداً بحزمة الموسوعة التخصصية وخبرات الروبوتات السابقة.
5. **مركز المعلومات والموسوعات الشاملة + مخزن بث وتوريث خبرات الروبوتات (`src/knowledge/encyclopedia-and-experience-hub.mjs`):**
   - 12 موسوعة علمية تأسيسية (البرمجة والذكاء الاصطناعي، الفلسفة والمنطق، اللغات، التصميم، التسويق، إدارة الأعمال، المال والمحاسبة، التداول والأسواق، المبيعات، القانون، الأمن السيبراني، العلوم والهندسة) مع قابلية إضافة موسوعات لا نهائية بلا قيود.
   - محرك الاكتشاف المحوكم (`discoverKnowledgeResources`) وواجهات فحص الملفات ClamAV وOCR بوضع Fail-Closed.
   - **مركز بث وتوريث الخبرات:** يبث كل روبوت خبراته ومهاراته الميدانية الموثَّقة (`broadcastRobotExperience`) وبعد المراجعة المستقلة يرثها تلقائياً كل روبوت جديد في نفس المجال (`inheritDomainExperiencesForRobot`).
6. **مركز التشفير وتدوير المفاتيح والهوية التشفيرية (`src/security/encryption-center-service.mjs`):**
   - تشفير السجلات النصية القديمة (`encryptPlaintextRecords`)، التحقق الشامل (`verifyEncryptedRecords`)، وتدوير مفاتيح `AES-256-GCM` بوضعي `rewrap` و`reencrypt` (`rotateEncryptionKeys`) عبر كافة الجداول الحساسة.
   - إصدار هوية تشفيرية `Ed25519` مستقلة لكل روبوت (`issueRobotCryptographicIdentity`) وتوقيع الدساتير والجينومات والشهادات ووثائق التسليم والتحقق منها (`signSovereignAttestation` / `verifySovereignAttestation`).
7. **مركز التطوير والتأهيل للروبوتات (`src/evolution/robot-evolution-and-rd-engine.mjs` + `completeRetrainingAndPromoteRobotGeneration`):**
   - مراقبة الأداء والتعليق التلقائي وإعادة التأهيل ثم ترقية الجينوم والجيل (`generation + 1`) وفك التعليق وإعادة بث دروس التأهيل لمركز الخبرات.
8. **قسم المبيعات وخط أنابيب طلبيات وتسليم العوالم الموحّد (`src/sales/world-fulfillment-pipeline.mjs`):**
   - استقبال طلبيات المهام والروبوتات من أي عالم مخوّل عبر `/api/bridge/fulfillment/orders` ← تسعير `decimal.js` واعتماد المبيعات ← الإنتاج المخصّص والدستور ← الدراسة الأكاديمية والموسوعات وتوريث الخبرات ← الشهادة المستقلة ← التوقيع التشفيري `Ed25519` ← التسليم المعزول للعالم الطالب حصراً عبر `/api/bridge/deliveries` و`/api/bridge/deliveries/ack`.
9. **الإدارة العليا والحوكمة (`src/executive/`):** سجل العوالم وزر الإيقاف الفوري (`Kill-Switch`) وعزل العوالم (`Quarantine`).
10. **بيانات العملاء الحساسة (PII):** تبقى حصرًا في قاعدة بيانات كل عالم مستقل ولا تدخل عالم الذكاء السري مطلقًا (`data-sovereignty-guard.mjs` → `HTTP 422`).

---

## 2. منظومة المحركات المركزية الـ 28 والأحواض الخمسة المعزولة (5 Bulkhead Pools)

| الحوض المعزول | المنفذ الافتراضي | الحد الأقصى للتوازي | المحركات المُركَّبة | المسار المرجعي |
|---|---:|---:|---|---|
| `software` | `4321` | 6 | `pdf`, `sheets`, `docs`, `files` (4 محركات) | `src/engines/software/` |
| `design` | `4322` | 4 | `creative`, `brand`, `brochure`, `documents` (4 محركات) | `src/engines/design/` |
| `marketing` | `4323` | 8 | `social`, `ads`, `web` (3 محركات) | `src/engines/marketing/` |
| `business-analysis` | `4324` | 12 | **7 تحليلية:** `competitor-analysis`, `financial-feasibility`, `market-demand`, `operational-feasibility`, `opportunity-gap`, `risk-decision`, `sector-metrics`<br>**6 تشخيصية:** `financing-readiness`, `profit-leaks`, `selling-at-loss`, `employee-performance`, `field-reps`, `comprehensive-khabaya` (**13 محركاً**) | `src/engines/business-analysis/` |
| `spatial-maps` | `4325` | 10 | `site-suitability`, `spatial-routing`, `geofence-catchment`, `map-layers` (**4 محركات**) | `src/engines/spatial-maps/` |

---

## 3. الأقسام القيادية والتشغيلية الستة

1. **المصنع (`src/factory/`):**
   - `robot-production-engine.mjs`: محرك إنتاج الروبوتات الكامل المنقول من Cold Standby (إدارة المرشحين، الاستيراد/التصدير الجماعي، التزامن المتفائل، مصفوفة التغطية 9×4 = 36 مقعداً، فصل الهوية عن عقد التشغيل، توليد مرشحي فجوة الطلب، وخط أنابيب التوريد شراء/إيجار من 5 مراحل).
   - `world-robot-profiles.mjs`: ربط الروبوتات المتخصصة بالعوالم والأقسام عبر مخططات معتمدة داخل `CATALOG.robots` مع بقائها غير قابلة للتنفيذ التلقائي (`executableByDefault: false`).
   - `production-service.mjs`, `workforce-planning.mjs`, `genetic-runtime.mjs`, `pilot-trio.mjs`, `governance.mjs`.
2. **الأكاديمية والتطوير المستمر والمعرفة (`src/academy/`, `src/evolution/`, `src/knowledge/`):**
   - `specialist-profiles-catalog.mjs`: كتالوج الـ **17 ملف روبوت تخصصي** + **17 بطاقة هوية دفاعية لروبوتات الظلام** + **20 فئة برمجية دفاعية** + **8 مراحل تأهيل** + دورة التطوير ذات الـ 10 خطوات.
   - `evolution-and-operations-service.mjs`: الدفعات `Cohorts`، بنك أسئلة الاختبارات، المختبرات المعزولة، الجغرافيا وحداثتها، اللغات، قدرات الجينوم، إصدارات ومقترحات المناهج، واختيار الوكلاء المؤهلين.
   - `robot-evolution-and-rd-engine.mjs`: `WorkflowEngine`، تقييم الأداء والتعليق التلقائي وإعادة التدريب بعد 3 إخفاقات حرجة، ترقية الخبرات المتحققة فقط إلى المعرفة، والتنفيذ المحوكم للمهام بالترقية الجيلية (`generation + 1`).
   - `versioned-knowledge-and-intake.mjs`: المعرفة المرقّمة والفروقات السطرية والتراجع، المنح المقيدة بمهمة (حد أقصى 365 يوماً)، الاعتماد المزدوج للأكاديمية، واستيراد المراجع الآمن بحجب PII وSHA-256.
   - `taxonomy-catalog.mjs`, `classifications.mjs`, `curriculum.mjs`, `registry.mjs`, `queue.mjs`.
3. **مركز إسناد المهام والعمليات (`src/orchestration/task-assignment-service.mjs`):**
   - إسناد المهام إما لمخطط روبوت معتمد (`ROBOT`) أو لأحد الأحواض الخمسة (`ENGINE_POOL`).
   - دورة حياة إلزامية: `QUEUED → ASSIGNED → RUNNING → AUDITED → COMPLETED | FAILED | BLOCKED`.
   - فحص سقف التكلفة وزر Kill-Switch عبر `cost-guard.mjs` + سلسلة تدقيق مشفرة غير قابلة للتلاعب (`task_assignment_audit`).
4. **قسم المبيعات والنمو التجاري (`src/sales/sales-department-service.mjs`):**
   - إدارة الباقات وحساب الأسعار والهوامش بدقة `decimal.js` ومنع خصم يتجاوز السقف المعتمد.
   - قياس قمع التحويل (`IMPRESSION → QUALIFIED_LEAD → PROPOSAL → CLOSED_WON`) وإرجاع حالة صريحة `'Awaiting Data'` عند غياب البيانات الفعلية.
5. **الإدارة العليا والحوكمة (`src/executive/executive-command-service.mjs`):**
   - سجل العوالم المتصل (`Multi-World Engine Registry`) بمراقبة حالة المناعة، Circuit Breaker، العزل `Quarantine`، وحصة التشغيل اليومية.
   - تفعيل/فك زر الإيقاف الفوري (`GLOBAL` أو `POOL:*`)، وعزل أي عالم فورياً، وإصدار واعتماد التوجيهات التنفيذية وسقوف الصرف.
6. **الجسر المشفّر والواجهات البرمجية (`src/server.mjs` + `src/security/gateway-admission.mjs`):**
   - نقاط الملكية السيادية (`Bearer ${JENAN_PORTAL_BRIDGE_SECRET}`):
     - `GET /api/bridge/owner/overview` و `GET /api/v1/owner/overview`
     - `GET /api/v1/executive/overview`, `GET /api/v1/executive/registry`, `POST /api/v1/executive/kill-switch`, `POST /api/v1/executive/world-quarantine`, `POST /api/v1/executive/directives`, `POST /api/v1/executive/directives/execute`
     - `GET /api/v1/sales/overview`, `GET /api/v1/sales/funnel`, `POST /api/v1/sales/packages`, `POST /api/v1/sales/quote`, `POST /api/v1/sales/campaigns`, `POST /api/v1/sales/funnel/events`, `POST /api/v1/sales/opportunities`
     - `GET /api/v1/orchestration/tasks`, `GET /api/v1/orchestration/audit/verify`, `POST /api/v1/orchestration/tasks`, `POST /api/v1/orchestration/tasks/transition`
     - `GET /api/v1/academy/taxonomy`
     - `GET /api/v1/factory/profiles`, `POST /api/v1/factory/batches/specialized`
   - نقاط العوالم المخولة (`Bearer <worldToken>` عبر `worldGateway`):
     - `GET /api/v1/engines/catalog` و `GET /api/bridge/engines/catalog`
     - `POST /api/v1/engines/execute` و `POST /api/bridge/engines/execute`
     - `GET /api/v1/engines/jobs` و `GET /api/bridge/engines/jobs`
     - `GET /api/v1/engines/artifacts/:id/:file`

---

## 4. خطوات التوصيل الإنتاجي مع عالم حلول الأعمال (`jenanbiz1-git` / `biz.jenanpro.sa`)

1. تشغيل أحواض المحركات المعزولة الخمسة أو نشرها عبر `deploy/docker-compose.isolated-pools.yml` و`deploy/nginx/jenan-engines-worker.conf`:
   ```bash
   npm run start:pools:all
   ```
2. ضبط متغيرات البيئة الآمنة في عالم الذكاء السري (`-JENAN-INTELLIGENCE-WORLD`):
   - `JENAN_PORTAL_BRIDGE_SECRET`: سر 64+ محرف يطابق الجسر الخلفي لبوابة المالك `/admin/intelligence` في `jenanbiz1-git`.
   - `JENAN_WORLD_TOKENS_JSON`: مفاتيح Bearer مستقلة ومشفرة لكل عالم (`business`, `software`, `marketing`, `stores`, ...).
   - `JENAN_WORLD_PERMISSIONS_JSON`: منح عالم الأعمال (`business`) العمليات `["orders:create","orders:read","results:read","engines:catalog","engines:execute","engines:read"]`.
   - `JENAN_IMMUNITY_DB_PATH` و`JENAN_FACTORY_DB_PATH`: مساران مطلقان منفصلان غير متداخلين في الإنتاج.
   - `JENAN_ROUTING_PROVIDER` و`JENAN_ROUTING_PROVIDER_URL`: (اختياري) عند تفعيل محرك توجيه طرق فعلي مثل Valhalla/OSRM؛ وعند غيابهما يعيد المحرك حالة `unavailable / Awaiting Provider` بصدق تام.
3. التحقق التشغيلي من بوابة المالك:
   - لا توجد أي أرقام مصطنعة أو PII عملاء مخزّنة؛ وجميع الحسابات تمر عبر `decimal.js` وبسجل تدقيق موثق.
