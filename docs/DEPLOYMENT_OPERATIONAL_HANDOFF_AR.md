# وثيقة التسليم التشغيلي لوكيل النشر — مصنع عالم الذكاء (`Jenan21/-JENAN-INTELLIGENCE-WORLD`)

**التاريخ:** 2026-11-19  
**المرجع البرمجي المعتمد:** `main` بعد دمج PR #13 (`207b98c` — إقفال البناء والتشفير وتشفير النسخ الاحتياطية)  
**الحالة التشغيلية المُلزمة:** `PREPARATION_LOCKED` (`JENAN_PRELAUNCH_LOCK=1`، `buttonEnabled=false`، `executableRobotsProducedByThisFactory=0`، `paidModelsPermitted=false`)  
**نطاق التسليم:** تشغيل خاص ومغلق دون نشر عام، دون خدمات مدفوعة جديدة، ودون تعديل مستودع حلول الأعمال (`Jenan21/jenanbiz1-git`).

---

## 1. تشغيل خادم المصنع الخاص، التخزين الدائم، والشبكة المغلقة

### أ. متطلبات التشغيل والأمر الرسمي
- **البيئة:** Node.js `>=22.13.0` (لا توجد تبعيات npm خارجية؛ لا حاجة إلى `npm install`).
- **نقطة الدخول:** `npm start` (ينفذ `node src/server.mjs`).
- **الربط الشبكي داخل الخادم:** يفرض [src/server.mjs](file:///home/antigravity/Jenan21/-JENAN-INTELLIGENCE-WORLD/src/server.mjs) الربط على عنوان loopback فقط (`127.0.0.1` أو `::1`) عبر `JENAN_BIND_HOST` ومنفذ خاص (`1024..65535`، الافتراضي `4317`). أي محاولة للربط المباشر على `0.0.0.0` أو واجهة عامة مرفوضة برمجيًا.
- **في وضع `NODE_ENV=production` يتم تفعيل الآتي تلقائيًا:**
  1. فرض منظومة المناعة (`enforceImmunity = true`) وبوابة قبول العوالم قبل قراءة جسم الطلب وبعده.
  2. تعطيل مسارات تسجيل الدخول التجريبية في المتصفح (`/api/login`، `/api/owner/sso`، `/api/bridge/owner/sso-ticket`، ومسارات `/api/admin/*`) وإرجاع `404`، مع إبقاء قناة BFF للمالك `GET /api/bridge/owner/overview` للقراءة فقط.
  3. إلزامية التحقق من الهويات الثلاث المنفصلة لطبقة التحكم الأمني (`owner`, `monitor`, `reviewer`).
- **قفل ما قبل الإطلاق المُلزم:** يجب إبقاء `JENAN_PRELAUNCH_LOCK=1` طوال مرحلة الإعداد والتحقق وحتى اجتياز الشروط الأربعة عشر وموافقة المالك الصريحة؛ يعيد الخادم `423 PREPARATION_ONLY_OPERATION_LOCKED` على أي محاولة إنشاء طلب أو تعديل تشغيلي بينما تبقى قراءة اللوحات والجسر متاحة.

### ب. متطلبات التخزين الدائم (قرصان/مجلدان مشفّران منفصلان)
يفرض [src/security/immunity-store.mjs](file:///home/antigravity/Jenan21/-JENAN-INTELLIGENCE-WORLD/src/security/immunity-store.mjs) و[src/server.mjs](file:///home/antigravity/Jenan21/-JENAN-INTELLIGENCE-WORLD/src/server.mjs) فصلًا صارمًا في الإنتاج:
1. **مجلد قاعدة بيانات المصنع (`JENAN_DB_PATH`):**
   - مسار مطلق على وحدة تخزين دائمة ومشفّرة (مثل `/var/lib/jenan-factory/jenan-intelligence.sqlite`).
   - وضع SQLite `WAL` مع نسخ احتياطي دوري مشفّر (انظر القسم 4).
2. **مجلد قاعدة بيانات المناعة والعزل (`JENAN_IMMUNITY_DB_PATH`):**
   - **يجب أن يكون مسارًا مطلقًا مستقلًا تمامًا** ولا يتطابق مع `JENAN_DB_PATH` (يُرفض التشغيل إن تطابقا أو كان `:memory:` أو نسبيًا).
   - **يُمنع وجوده** داخل أي مسار يحوي `public` أو `.next` (بما في ذلك بعد فك الروابط الرمزية `realpath`).
   - **يُمنع أن يكون رابطًا رمزيًا (symlink)**؛ يجب أن يكون ملفًا منتظمًا داخل مجلد بصلاحيات `0700` وملف بصلاحيات المالك فقط `0600` (يُرفض التشغيل عند أي صلاحيات لمجموعة أو آخرين).
   - يُفضَّل وضعه على Volume مستقل مشفّر مع حفظ نقاط تحقق التدقيق الموقّعة بـ Ed25519 في مخزن خارجي غير قابل للتعديل (Immutable/WORM).

### ج. متطلبات الشبكة المغلقة (لا نطاق عام)
- يُنشر المصنع داخل شبكة خاصة مغلقة (VPC/Private Subnet أو WireGuard/Tailscale Mesh) **دون عنوان IP عام ودون DNS عام**.
- يوضع وكيل عكسي محلي (Reverse Proxy / Envoy / Nginx / Caddy) على نفس المضيف أو الشبكة الداخلية ينهي TLS 1.3 (ويُوصى بـ mTLS) ويمرّر الطلبات فقط إلى `http://127.0.0.1:<JENAN_PORT>`.
- قواعد الجدار الناري (Allowlist فقط):
  - **المسموح به واردًا:** خادم BFF الخاص بحلول الأعمال (`Jenan21/jenanbiz1-git`) ومضيف المراقبة المستقل (`monitor-worlds`) فقط.
  - **الممنوع واردًا:** الإنترنت العام، متصفحات المستخدمين، وأي خدمة غير مصرح لها.
  - **الممنوع صادرًا من المصنع:** أي اتصال عشوائي بالإنترنت العام أو مزودي نماذج الذكاء الخارجيين (لا يوجد استدعاء خارجي في الكود، ويُعزَّز ذلك بحظر Egress على مستوى الشبكة باستثناء نقاط الفحص الخاصة الموثقة في `JENAN_HEALTH_ENDPOINTS_JSON` من مضيف المراقبة فقط).

---

## 2. قائمة جميع متغيرات البيئة وأسرار الربط المطلوبة (الأسماء فقط — دون أي قيم)

> **قاعدة أمنية إلزامية:** جميع الأسرار تُحقن عبر مدير أسرار خارجي (Secret Manager / KMS) في بيئة الخادم فقط. يُمنع وضع أي سر أو عنوان داخلي في مستودعات Git أو في متغيرات `NEXT_PUBLIC_*`. كما يرفض الخادم أي تشابه بين المفاتيح المستقلة. جميع الأسماء أدناه مطابقة حرفيًا للشيفرة الفعلية في `src/` و`scripts/`.

### أ. متغيرات خادم مصنع عالم الذكاء (`Jenan21/-JENAN-INTELLIGENCE-WORLD`)

| المجموعة | اسم المتغير | إلزامي في الإنتاج | ملاحظات التمييز والصيغة |
|---|---|---|---|
| **التشغيل والقفل** | `NODE_ENV` | نعم | يُضبط إلى وضع الإنتاج لتفعيل المناعة وتعطيل الدخول التجريبي |
| | `JENAN_PRELAUNCH_LOCK` | نعم (خلال الإعداد) | يُبقَى مُفعَّلًا (`PREPARATION_LOCKED`) حتى اجتياز الـ14 شرطًا وموافقة المالك |
| | `JENAN_WORLD_IMMUNITY_ENFORCE` | نعم (تلقائي في الإنتاج) | تفعيل بوابة المناعة |
| | `JENAN_REQUIRE_HTTPS` | نعم | فرض خاصية `Secure` وبيئة HTTPS خلف الوكيل العكسي |
| | `JENAN_BIND_HOST` | نعم | حصريًا عنوان loopback محلي (`127.0.0.1` أو `::1`) |
| | `JENAN_PORT` | نعم | منفذ محلي بين `1024` و`65535` |
| **التخزين الدائم والمرحلي** | `JENAN_DB_PATH` | نعم | مسار مطلق لقاعدة المصنع الدائمة (يُقرأ في `src/server.mjs` و`scripts/backup-and-restore-drill.mjs`) |
| | `JENAN_IMMUNITY_DB_PATH` | نعم | مسار مطلق منفصل لقاعدة المناعة (صلاحيات `0600` ومجلد `0700`) |
| | `JENAN_BACKUP_STAGE_DIR` | نعم (للنسخ والاستعادة) | مسار مطلق مخصّص لملفات `VACUUM INTO` والاستعادة المؤقتة على `tmpfs` آمن مع تعطيل `swap` أو على Volume مشفّر بصلاحيات `0700` (يُرفض `/tmp` برمجيًا) |
| **أسرار البوابة والعوالم** | `JENAN_OWNER_SECRET` | نعم | عشوائي مستقل (≥ 32 حرفًا، يُوصى 64+) — مختلف عن كل الأسرار الأخرى |
| | `JENAN_REVIEWER_SECRET` | نعم | عشوائي مستقل (≥ 32 حرفًا) لمراجع المعرفة المستقل |
| | `JENAN_PORTAL_BRIDGE_SECRET` | نعم | عشوائي مستقل (≥ 64 حرفًا) — يتطابق فقط مع سر بوابة المالك في BFF حلول الأعمال |
| | `JENAN_WORLD_TOKENS_JSON` | نعم | كائن JSON يربط كل عالم برمزه المستقل (48–512 حرف ASCII لكل عالم)؛ رمز العالم `business` يتطابق مع `JENAN_BUSINESS_WORLD_SECRET` في حلول الأعمال |
| | `JENAN_WORLD_PERMISSIONS_JSON` | نعم | كائن JSON يحدد العمليات المسموحة لكل عالم صراحةً (`orders:create`, `orders:read`, `results:read`) |
| | `JENAN_BUSINESS_ADMIN_URL` | اختياري | عنوان HTTPS ثابت لمسار `/admin` فقط في عالم الأعمال دون معاملات |
| **طبقة التحكم الأمني (3 هويات مستقلة)** | `JENAN_INTELLIGENCE_OWNER_USER_ID` | نعم | معرّف المالك الحصري المطابق لحلول الأعمال |
| | `JENAN_IMMUNITY_MONITOR_ID` | نعم | معرّف مستقل لوكيل/خدمة المراقبة الأمنية (مختلف عن المالك والمراجع) |
| | `JENAN_IMMUNITY_REVIEWER_ID` | نعم | معرّف مستقل للمراجع الأمني (مختلف عن المالك والمراقب) |
| | `JENAN_IMMUNITY_OWNER_CONTROL_SECRET` | نعم | مفتاح تحكم مستقل للمالك (48+ حرفًا) |
| | `JENAN_IMMUNITY_MONITOR_CONTROL_SECRET` | نعم | مفتاح تحكم مستقل للمراقب (48+ حرفًا) |
| | `JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET` | نعم | مفتاح تحكم مستقل للمراجع (48+ حرفًا) |
| **تشفير البيانات الساكنة (KMS/Envelope)** | `JENAN_ENCRYPTION` | نعم للنسخ الاحتياطي وموصى به (`on`) | سياسة التشفير (`off` أو `on`؛ أي قيمة أخرى تغلق الكتابة فورًا، وتلزم `on` للنسخ الاحتياطي) |
| | `JENAN_ENCRYPTION_KEYS` | نعم عند التفعيل | كائن JSON يربط معرّفات المفاتيح بمفاتيح AES-256 بترميز Base64 (مفاتيح خاصة بالمصنع ولا تُنسخ من حلول الأعمال) |
| | `JENAN_ENCRYPTION_ACTIVE_KEY` | نعم عند التفعيل | معرّف المفتاح النشط داخل `JENAN_ENCRYPTION_KEYS` (الاسم الفعلي في `src/security/encryption-policy.mjs`) |
| **المراقبة والفحص التشخيصي** | `JENAN_HEALTH_ENDPOINTS_JSON` | لمضيف المراقبة | كائن JSON لعناوين HTTPS الداخلية الثابتة لكل عالم لتشغيل `npm run security:monitor-once` |
| | `JENAN_PRIVATE_BRIDGE_URL` | لفحص الجسر فقط | عنوان HTTPS الخاص للمصنع لتشغيل `scripts/check-private-bridge.mjs` |
| | `JENAN_PRIVATE_BRIDGE_EXPECTED_HOST` | لفحص الجسر فقط | اسم المضيف المتوقع الموثوق لمنع SSRF أثناء الفحص |
| | `JENAN_LOCAL_URL` | للفحص المحلي فقط | عنوان loopback محلي لتشغيل `scripts/check-owner-entry.mjs` (خارج الإنتاج) |

### ب. متغيرات الربط المقابلة على خادم حلول الأعمال (`Jenan21/jenanbiz1-git` — للمطابقة مع وكيل النشر دون تعديل المستودع)

| اسم المتغير | الغرض والربط |
|---|---|
| `JENAN_INTELLIGENCE_BRIDGE_URL` (البديل: `JENAN_INTELLIGENCE_WORLD_URL`) | عنوان HTTPS الداخلي الثابت لخادم المصنع (أصل فقط دون مسار أو استعلام) |
| `JENAN_INTELLIGENCE_PORTAL_BRIDGE_SECRET` (البديل: `JENAN_PORTAL_BRIDGE_SECRET`) | يطابق `JENAN_PORTAL_BRIDGE_SECRET` في المصنع لقراءة لوحة المالك |
| `JENAN_BUSINESS_WORLD_SECRET` | يطابق قيمة العالم `business` في `JENAN_WORLD_TOKENS_JSON` بالمصنع (48+ حرفًا) |
| `JENAN_INTELLIGENCE_OWNER_USER_ID` | يطابق `JENAN_INTELLIGENCE_OWNER_USER_ID` في المصنع |
| `JENAN_STEPUP_REDIS_URL` (البديل: `REDIS_URL`) | عنوان `rediss://` مشفّر لإقفال محاولات Step-Up والإبطال المشترك في الإنتاج |
| `JENAN_INTELLIGENCE_STEPUP_SIGNING_SECRET` | مفتاح توقيع جلسات التحقق الإضافي للمالك في حلول الأعمال |
| `JENAN_INTELLIGENCE_OWNER_STEP_UP_HASH` | بصمة التحقق الإضافي للمالك في حلول الأعمال |

---

## 3. عقود API للجسر الخاص بين المصنع وحلول الأعمال

تخضع جميع المسارات لترويسات أمان ثابتة (`cache-control: no-store`, `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`)، وحد أقصى لحجم الجسم `120,000` بايت، ونوع محتوى `application/json` لطلبات `POST`، وحظر إعادة التوجيه (`redirect: error`).

### أ. قناة بوابة المالك (Server-to-Server BFF فقط — قراءة فقط)
- **المسار:** `GET /api/bridge/owner/overview`
- **المصادقة:** `Authorization: Bearer <JENAN_PORTAL_BRIDGE_SECRET>` (تُرفض مفاتيح العوالم أو الكوكيز بـ `401`).
- **الاستجابة `200 OK` (متوافقة 100% مع `isOverview()` في `jenanbiz1-git/lib/admin/intelligence/bridge.ts`):**
  - `name`: `"JENAN INTELLIGENCE WORLD"`
  - `version`: `"0.2.0-bridge"`
  - `source`: `"private-local-engine"`
  - `observedAt`: طابع ISO-8601
  - `overview`: `{ orders, stock, knowledge, pendingKnowledge, experiments, geneSpecifications, robotBlueprints, executableGenes }`
  - `recentOrders` (حد أقصى 20) و`recentExperiments` (حد أقصى 12)
  - `immunity`: `{ enforcement, active, circuitOpen, quarantined, verifying }` (أعداد معقّمة دون أسرار)
  - `factory`: لقطة [`privateFactorySnapshot`](file:///home/antigravity/Jenan21/-JENAN-INTELLIGENCE-WORLD/src/factory/index.mjs#L43-L81) (تتضمن دائمًا `executableRobotsProducedByThisFactory: 0`, `automaticTasksStarted: 0`, `externalModelCalls: 0`)
  - `readiness`: حالة [`prelaunchReadiness()`](file:///home/antigravity/Jenan21/-JENAN-INTELLIGENCE-WORLD/src/readiness/prelaunch.mjs#L53-L73) (تتضمن `phase: "PREPARATION_LOCKED"`, `activation.buttonEnabled: false`, و14 شرطًا)
  - `components`: مصفوفة المكونات الـ11 وحالتها الفعلية.

### ب. قناة العوالم المعزولة (تُستخلص هوية العالم حصريًا من التوكن الموثّق)
تُطبّق بوابة المناعة (`gateway-admission`) فحص التوكن والصلاحية وحد الحجم **قبل** قراءة جسم الطلب، ثم فحص `epoch` **بعد** القراءة وقبل الإرسال.

| المسار | الطريقة | الصلاحية المطلوبة في `JENAN_WORLD_PERMISSIONS_JSON` | السلوك وحالة الاستجابة |
|---|---|---|---|
| `/api/bridge/orders` | `POST` | `orders:create` | ينشئ طلب `TASK` أو `ROBOT` بالاعتماد على `idempotencyKey` (`201` للجديد، `200` لإعادة الإرسال المطابقة، `409` للتعارض). لطلبات `ROBOT` يُرحّل الطلب تلقائيًا إلى `factory_bridge_intake` بحالة `AWAITING_OWNER_MAPPING` دون بدء تصنيع. **يعيد `423` عند تفعيل `JENAN_PRELAUNCH_LOCK=1`.** |
| `/api/bridge/orders` | `GET` | `orders:read` | يعيد `{ orders }` الخاصة بالعالم المصادَق عليه فقط (حد 200، عزل تام عن العوالم الأخرى). |
| `/api/bridge/results` | `GET` | `results:read` | يعيد `{ results }` الخاصة بالطلبات بحالة `DELIVERED` للعالم المصادَق عليه فقط (حد 100). |

- **حمولات `POST /api/bridge/orders` المعتمدة من `jenanbiz1-git/services/bridge/intelligence-bridge.ts`:**
  - لطلب مهمة (`TASK`): `{ idempotencyKey, kind: "TASK", title, description, specialization?, priority? }`
  - لطلب روبوت (`ROBOT`): `{ idempotencyKey, kind: "ROBOT", title, description, specialization, quantity?, priority? }`

### ج. قناة المراجع المستقل للمعرفة
- **المسار:** `POST /api/reviewer/knowledge/review`
- **المصادقة:** `Authorization: Bearer <JENAN_REVIEWER_SECRET>`
- **الحمولة:** `{ knowledgeId, decision: "APPROVED" | "REJECTED" }` (فصل إلزامي بين المؤلف والمراجع).

### د. مسارات معطّلة تلقائيًا في `NODE_ENV=production`
تعيد المسارات التالية `404 Route unavailable` في الإنتاج لمنع أي جلسة متصفح تجريبية أو تعديل إداري غير محمي بـ BFF:
- `POST /api/login`
- `POST /api/owner/sso`
- `POST /api/bridge/owner/sso-ticket`
- جميع مسارات `/api/admin/*` (بما فيها `GET /api/admin/readiness`, `GET /api/admin/factory`, وعمليات `POST /api/admin/*`).

### هـ. جدول رموز أخطاء العقد القياسية
- `400`: حمولة JSON أو حقول غير صالحة
- `401`: توكن مفقود أو غير صالح أو مُبطل بسبب الحجر
- `403`: صلاحية العملية غير ممنوحة لهذا العالم أو انتهاك عزل/دور
- `405`: طريقة HTTP غير مسموحة
- `409`: تعارض مفتاح التكرار `idempotencyKey` أو انتقال حالة غير صالح
- `413`: تجاوز حجم الطلب `120,000` بايت
- `415`: نوع محتوى غير `application/json`
- `423`: `PREPARATION_ONLY_OPERATION_LOCKED` (قفل ما قبل الإطلاق مفعّل)
- `503`: البوابة غير مهيأة أو انتهاء مهلة الفحص النصفي للدائرة.

---

## 4. خطة نقل البيانات الحية مع النسخ الاحتياطي والتحقق والاستعادة

> لا يجوز نقل أي سجل حي أو بيانات عملاء قبل اعتماد عقد الجداول وتوثيق الملكية وتنفيذ تجربة استعادة ناجحة في بيئة معزولة.

### المرحلة 4.1 — الجرد وتثبيت المصدر (قراءة فقط)
1. أخذ لقطة قراءة فقط (Snapshot) من قاعدة PostgreSQL الأصلية لبيانات:
   - جرد الروبوتات والأدوار والمهارات (التأكد من العدد الفعلي بدل افتراض رقم 37).
   - مناهج الأكاديمية وسجلات الاختبارات والشهادات السارية.
   - مراجع مركز المعلومات المعتمدة ومصادرها وتراخيصها (مع استبعاد أي بيانات عملاء خام أو PII).
2. توثيق عدد السجلات وبصمة `SHA-256` لكل جدول/مجموعة مُصدَّرة قبل النقل.

### المرحلة 4.2 — النسخ الاحتياطي المشفّر الإلزامي قبل النقل (Pre-Migration Backup)
1. إنشاء نسخة احتياطية مشفّرة غير قابلة للتعديل (Immutable Backup) لقاعدة PostgreSQL الأصلية، وكذلك لملفي `JENAN_DB_PATH` و`JENAN_IMMUNITY_DB_PATH` عبر [scripts/backup-and-restore-drill.mjs](file:///home/antigravity/Jenan21/-JENAN-INTELLIGENCE-WORLD/scripts/backup-and-restore-drill.mjs):
   - **قاعدة التخزين المرحلي المحمي (إلزامية):** حذف أو تصفير الملفات المؤقتة على أقراص SSD/NVMe أو أنظمة الملفات ذات النسخ عند الكتابة (CoW/Journaling) **لا يُعد ضمانًا لمحوها نهائيًا من القرص الفيزيائي**. لذلك تفرض الأداة في وضع الإنتاج تمرير `JENAN_BACKUP_STAGE_DIR` (أو `--stage-dir=<abs-path>`) وترفض تلقائيًا استخدام `/tmp` غير المحمي (`UNPROTECTED_SYSTEM_TMP_FORBIDDEN`). يجب ربط هذا المسار حصرًا على **قرص مشفّر مخصّص** أو **`tmpfs` في الذاكرة (RAM-only مع تعطيل `swap` بالكامل)** بصلاحيات `0700` ومنع الروابط الرمزية.
   - يُنفّذ `VACUUM INTO` داخل مجلد فرعي مؤقت (`0700`) ضمن `JENAN_BACKUP_STAGE_DIR` فقط (لا يُنسخ ملف SQLite بـ `cp` مباشرة، ولا يُحفظ أي ملف `.sqlite` غير مشفّر داخل مجلد النسخ الاحتياطية).
   - **تشفير إلزامي قبل التخزين أو النقل:** يُشفَّر كلا ملفي قاعدة البيانات بتشفير AES-256-GCM مجزّأ ومصادَق عليه لكل جزء (`jenan-sqlite-enc-v1`: مفتاح بيانات DEK عشوائي 256-bit لكل ملف وNonce فريد لكل جزء وAAD يربط الرتبة والنهاية ونوع القاعدة) وتُلف مفاتيح DEK بحلقة `JENAN_ENCRYPTION_KEYS`، لتنتج داخل مجلد النسخ الاحتياطية حصريًا الملفات:
     - `factory.sqlite.enc` (`0600`)
     - `immunity.sqlite.enc` (`0600`)
     - `manifest.json` (مشفّر بالكامل بغلاف AES-256-GCM، `0600`)
   - تُمسح ملفات المرحلة المؤقتة في `finally` كطبقة دفاع إضافية فقط، وتفشل الأداة بأمان (Fail-Closed) إذا لم يكن `JENAN_ENCRYPTION=on` أو غابت حلقة المفاتيح أو غاب `JENAN_BACKUP_STAGE_DIR`.
2. **متطلبات وكيل النشر لتشغيل النسخ والاستعادة (أسماء متغيرات مطابقة للشيفرة الفعلية — دون أي مفاتيح أو أسرار):**
   - تهيئة المتغيرات التالية عبر مدير الأسرار/المضيف فقط:
     - `JENAN_DB_PATH`
     - `JENAN_IMMUNITY_DB_PATH`
     - `JENAN_BACKUP_STAGE_DIR`
     - `JENAN_ENCRYPTION=on`
     - `JENAN_ENCRYPTION_KEYS`
     - `JENAN_ENCRYPTION_ACTIVE_KEY`
     - `JENAN_INTELLIGENCE_OWNER_USER_ID`
   - أمر التشغيل الإنتاجي المعتمد (بعد حقن المتغيرات في بيئة الخدمة):
     ```bash
     node scripts/backup-and-restore-drill.mjs \
       --factory-db="$JENAN_DB_PATH" \
       --immunity-db="$JENAN_IMMUNITY_DB_PATH" \
       --backup-dir=/var/backups/jenan \
       --stage-dir="$JENAN_BACKUP_STAGE_DIR"
     ```
   - حفظ المخرجات الثلاثة المشفّرة فقط (`factory.sqlite.enc`، `immunity.sqlite.enc`، `manifest.json`) في مخزن خارجي غير قابل للتعديل (WORM / Object Lock).
3. **متطلبات التحقق الفعلي من تشفير التخزين المرحلي أو تركيبه على `tmpfs` آمن (وتعطيل `swap`) — مسؤولية وكيل النشر قبل أول تشغيل حي:**
   - **فحوص مشتركة إلزامية على `JENAN_BACKUP_STAGE_DIR`:**
     - إثبات أنه مسار مطلق منتظم وليس رابطًا رمزيًا: `test -d "$JENAN_BACKUP_STAGE_DIR" && test ! -L "$JENAN_BACKUP_STAGE_DIR"`.
     - إثبات الصلاحيات والملكية الحصرية لمستخدم الخدمة (`0700`): `stat -c '%a %U:%G' "$JENAN_BACKUP_STAGE_DIR"` يجب أن يعيد `700 jenan-factory:jenan-factory`.
     - إثبات الفشل الآمن عند تمرير `/tmp`: تشغيل `--stage-dir=/tmp` يجب أن يُرفض برمز خروج غير صفري (`UNPROTECTED_SYSTEM_TMP_FORBIDDEN`).
   - **في حال اختيار `tmpfs` آمن في الذاكرة (الموصى به لـ `JENAN_BACKUP_STAGE_DIR` وكذلك لمجلد حقن الأسرار `/run/jenan-secrets`):**
     - التركيب بخيارات مقيدة فقط: `tmpfs /run/jenan-backup-stage tmpfs mode=0700,uid=jenan-factory,gid=jenan-factory,noexec,nosuid,nodev,size=512M 0 0` (مع ضبط `size` بما يكفي لضعف حجم القاعدتين على الأقل).
     - التحقق الفعلي من نوع التركيب والخيارات: `findmnt -no FSTYPE,OPTIONS "$JENAN_BACKUP_STAGE_DIR"` يجب أن يؤكد `tmpfs` ووجود `noexec,nosuid,nodev` وصلاحية `mode=700`.
     - **شرط تعطيل `swap` إلزاميًا لمنع تسرب صفحات الذاكرة المؤقتة أو الأسرار إلى قرص غير مشفّر:**
       - التحقق من عدم وجود أي مساحة `swap` نشطة: `swapon --show` يجب أن يعيد مخرجًا فارغًا تمامًا، وأن يظهر `/proc/swaps` بدون أي أجهزة أو ملفات نشطة.
       - تعطيل `swap` دائمًا عبر إزالة/تعليق أي أسطر `swap` في `/etc/fstab` وتعطيل وحدات `systemd` الخاصة بـ `swap` (مثل `swapoff -a` و`systemctl mask` لأي وحدة `*.swap`) وإعادة التحقق بعد إعادة تشغيل الخادم.
   - **في حال اختيار وحدة تخزين مشفّرة مخصّصة (بدل `tmpfs`):**
     - إثبات التشفير الفعلي للقرص/الوحدة قبل الاستخدام: عبر `cryptsetup status <mapper>` و`lsblk -f` (لإثبات `crypto_LUKS` بتشفير `aes-xts-plain64` ومفتاح 256-bit على الأقل) أو إثبات تشفير Volume سحابي بمفتاح KMS مستقل، مع تقييد وصول الوحدة على مستخدم الخدمة فقط (`0700`) وعزلها عن مسار النسخ النهائي وعن `/tmp`.

### المرحلة 4.3 — التحويل وإعادة التشفير والفحص
1. **عدم نسخ مفاتيح التشفير من عالم الأعمال:** أي بيانات مشفّرة من عالم الأعمال تُفك في قناة خاصة مصرح بها وتُعاد تعبئتها بـ `sealEnvelope` باستخدام `JENAN_ENCRYPTION_KEYS` المستقلة للمصنع مع سياق AAD خاص بالمصنع (`factoryRecordAad(world, domain, rowId, field)`).
2. **فحص PII والتراخيص:** تمرير كل مرجع معرفي عبر `detectSensitiveIdentifiers` (حظر `IBAN` والهويات والبطاقات) وإدخاله بحالة `DRAFT` مع إسناد مصدر موثق، وعدم ترقيته إلى `APPROVED/VERIFIED` إلا بمراجع مستقل.
3. **حزمة خدمات عالم الأعمال (9 خدمات):** تشغيل `npm run knowledge:plan` للتحقق من البصمة (`42cb3a9949ed427f443c11c1f433a62eee8a3e6e6ee132d357d7866123e6f961`)، ثم التهيئة المحلية الصريحة عبر `npm run knowledge:stage -- --db=<JENAN_DB_PATH>` كمسودات `DRAFT` للمراجعة المستقلة.

### المرحلة 4.4 — التحقق وتجربة الاستعادة وفك التشفير (Restore Drill)
1. **فك التشفير والمطابقة العددية والبصمات:** فك تشفير `manifest.json` ثم `factory.sqlite.enc` و`immunity.sqlite.enc` داخل مجلد استعادة معزول (`0700`) ضمن `JENAN_BACKUP_STAGE_DIR` المشفّر/الذاكري فقط، والتحقق من رفض أي عبث ببايت واحد أو تبديل AAD أو مفتاح خاطئ، ثم مطابقة `PRAGMA integrity_check` وعدد الصفوف لكل جدول وسلاسل التجزئة (`verifyDocumentChain`, `verifyWorldImmunityAudit`, `verifyAuditCheckpoint`) وبقاء أي عالم محجور في حالة `QUARANTINED`.
2. **التنظيف وتسجيل الدليل:** مسح مجلد الاستعادة المؤقت بعد التحقق وتسجيل النتيجة عبر `recordRestoreDrill` (`SUCCEEDED`).

### المرحلة 4.5 — الفارق الجوهري بين اختبار حقن أسرار تجريبية وحقن أسرار الإنتاج الحقيقية

| وجه المقارنة | اختبار حقن أسرار تجريبية (`verify-secret-injection.mjs` / `--drill`) | حقن الأسرار الحقيقية من مدير أسرار الإنتاج (Secret Manager / KMS) |
|---|---|---|
| **مصدر المفاتيح والأسرار** | تُولَّد عشوائيًا ومؤقتًا في الذاكرة (`randomBytes` / `generateKey`) أثناء التمرين فقط وتُتلف فور انتهائه | تُنشأ وتُحفظ داخل مدير أسرار/KMS خارجي مستقل عن المضيف وعن Git (مثل AWS Secrets Manager/KMS أو HashiCorp Vault أو GCP Secret Manager) |
| **طريقة التمرير للخادم** | تمرير متغيرات بيئة مؤقتة لعملية الاختبار المحلية فقط | إسقاط آمن في ذاكرة مؤقتة `tmpfs` مع تعطيل `swap` (مثل `/run/jenan-secrets/factory.env` بصلاحيات `0600` ومالك `jenan-factory`) قبل تشغيل `ExecStartPre` في `systemd` |
| **التدوير والإبطال والتدقيق** | لا يوجد تدوير أو سجل وصول حقيقي (اختبار منطق التحقق فقط) | سياسة تدوير دورية (`rewrapEnvelope`/`reencryptEnvelope`)، صلاحيات IAM بأقل امتياز، وسجل تدقيق خارجي لكل قراءة سر |
| **ما يثبته الاختبار** | يثبت أن شيفرة التدقيق والإغلاق الآمن (`18/18`) ومنع التكرار ومنع تسريب القيم في السجلات تعمل صحيحًا | يُثبَت **فقط** في بيئة الإنتاج الفعلية عند قيام وكيل النشر بربط KMS والتحقق من فشل التشغيل عند سحب صلاحية السر |

---

## 5. فحوص الجاهزية الأربعة عشر وطريقة إثبات اجتياز كل شرط

تتطابق هذه القائمة مع [`REQUIRED_READINESS_CHECKS`](file:///home/antigravity/Jenan21/-JENAN-INTELLIGENCE-WORLD/src/readiness/prelaunch.mjs#L21-L36) داخل الكود، ولا يُعد وجود الكود وحده إثباتًا لأي شرط:

| # | المعرّف (`id`) | الشرط | طريقة الإثبات المطلوبة لاجتيازه |
|---|---|---|---|
| 1 | `robot_inventory` | جرد الروبوتات الحقيقي وترحيل الصلاحيات | تقرير مطابقة عددي وبصمات من قاعدة المصدر الحية + التحقق من الصلاحيات الهرمية في `robot_governance_roster` |
| 2 | `genetics` | مترجم الجينات والمصنع واختبارات سلامة الإنتاج | نجاح `npm run verify:catalog` و`npm run test:genetic` + مصادقة مستقلة على ربط الجينات للمهارات المطلوبة |
| 3 | `academy` | الأكاديمية والتقييم المستقل والشهادات | تسجيل البرامج والاختبارات الحية وصدور شهادات `CERTIFIED` غير منتهية عبر مقيم ومراجع مستقلين |
| 4 | `knowledge` | مركز المعلومات ومنح المعرفة حسب العالم والتخصص والمهمة | مراجعة واعتماد النسخ المستوردة (`VERIFIED/APPROVED`)، صفر تسريب PII، وإثبات فشل القراءة لأي عالم/مهمة غير مخوّلة |
| 5 | `encryption` | التشفير وإدارة المفاتيح واستعادة البيانات | تفعيل `JENAN_ENCRYPTION=on` بمفاتيح KMS مستقلة (`JENAN_ENCRYPTION_KEYS` / `JENAN_ENCRYPTION_ACTIVE_KEY`)، نجاح `encryption-policy-interop.test.mjs` و`backup-encryption-drill.test.mjs`، وتجربة تدوير مفتاح (`rewrapEnvelope`) واستعادة بيانات مشفّرة |
| 6 | `robot_identity` | هوية الروبوتات الموثوقة والمصادقة الخادمية | تنفيذ `verifyRobotPrincipal` خادميًا عبر البوابة الموثوقة دون الاعتماد على JSON المرسل من العميل واختبار رفض الهويات المزورة |
| 7 | `private_bridge` | الجسر الآمن بين عالم الذكاء وحلول الأعمال | نجاح اتصال HTTPS/mTLS خاص بين الخادمين الحقيقيين + نجاح `scripts/check-private-bridge.mjs` واختبارات القسم 6 أدناه |
| 8 | `tasks` | محرك المهام وموافقات التنفيذ وسجلات المخرجات | إتمام دورة مهمة تجريبية واحدة بموافقة Maker-Checker مستقلة والتحقق من حفظ بصمات المدخلات والمخرجات دون تسريب بيانات خام |
| 9 | `models` | موصلات النماذج والقدرات والأدوات | تسجيل النماذج المسموحة مع سياسات البديل والاختبار المحلي، وبقاؤها معطّلة حتى موافقة المالك |
| 10 | `cost_controls` | حدود الإنفاق والإيقاف الطارئ | ضبط سقوف التكلفة (`maximumCostMinor`)، التحقق من سجل `model_execution_metrics` و`mission_costs`، واختبار الإلغاء الفوري للجينات/العوالم |
| 11 | `backups` | النسخ الاحتياطية واستعادة الخدمة | نسخ احتياطي مشفّر غير قابل للتعديل لقاعدتي `JENAN_DB_PATH` و`JENAN_IMMUNITY_DB_PATH` عبر `JENAN_BACKUP_STAGE_DIR` المحمي (`tmpfs` بدون `swap` أو Volume مشفّر) + نجاح تجربة استعادة كاملة موثّقة (`ops_restore_drills`) |
| 12 | `monitoring` | التدقيق والمراقبة والإنذارات | تشغيل `npm run security:monitor-once` بنجاح على مضيف مراقبة مستقل، حفظ نقطة تحقق موقّعة Ed25519 خارج القاعدة، والتحقق من التنبيهات |
| 13 | `integration` | اختبارات التكامل والأمان والطرفين في بيئة خاصة | نجاح `npm test` (166/166)، `npm run security:verify` (41/41)، واختبار طرف-إلى-طرف بين خادم حلول الأعمال وخادم المصنع في الشبكة الخاصة |
| 14 | `owner_release` | إذن المالك النهائي بعد عرض الأدلة | تسليم ملف الأدلة الموقّع للمالك واستلام قرار مكتوب وصريح بفك قفل `PREPARATION_LOCKED` في مهمة تفعيل منفصلة |

---

## 6. خطوات اختبار الاتصال الإنتاجي وفشل الاتصال واستعادته

### أ. اختبار الاتصال السليم (بين خادم حلول الأعمال وخادم المصنع الخاص)
1. على مضيف المصنع الخاص: تشغيل `npm test && npm run security:verify && npm run verify:catalog` للتأكد من سلامة النسخة المنشورة.
2. من خادم BFF لحلول الأعمال (عبر الشبكة الخاصة):
   - تشغيل `node scripts/check-private-bridge.mjs` بضبط `JENAN_PRIVATE_BRIDGE_URL`, `JENAN_PRIVATE_BRIDGE_EXPECTED_HOST`, `JENAN_PORTAL_BRIDGE_SECRET`.
   - التحقق من النتيجة: `anonymousDenied: true` و`authorizedRead: true` و`componentsReported: 11` و`factoryOperational: false`.
3. التحقق من لوحة المالك في حلول الأعمال (`GET /api/admin/intelligence-bridge` بعد التحقق الإضافي Step-Up): التأكد من ظهور `readiness.phase === "PREPARATION_LOCKED"` و`immunity.enforcement === "ON"`.
4. التحقق من رفض الوصول غير المصرح:
   - طلب `GET /api/bridge/owner/overview` دون توكن أو بتوكن عالم → يجب أن يرجع `401`.
   - طلب `GET /api/bridge/orders` بتوكن بوابة المالك → يجب أن يرجع `401`.
   - طلب `POST /api/login` أو `/api/owner/sso` في `NODE_ENV=production` → يجب أن يرجع `404`.
   - طلب `POST /api/bridge/orders` مع `JENAN_PRELAUNCH_LOCK=1` → يجب أن يرجع `423 PREPARATION_ONLY_OPERATION_LOCKED`.

### ب. اختبار سيناريوهات الفشل والانقطاع
1. **انقطاع الشبكة / إيقاف خادم المصنع:** إيقاف خدمة المصنع مؤقتًا والتحقق من أن BFF حلول الأعمال يرجع رسالة معقّمة (`502` / `unavailable`) دون تسريب عناوين داخلية أو مفاتيح أو Stack Traces، وأن عالم الأعمال نفسه يستمر في العمل الطبيعي دون تعطل.
2. **المهلة الزمنية والحمولات غير الصالحة:** إرسال حمولة > `120KB` (`413`) ونوع محتوى غير JSON (`415`) والتأكد من الرفض الفوري قبل الوصول إلى طبقة الأعمال.
3. **الفحص الصحي المستقل:** تشغيل `npm run security:monitor-once` والتحقق من عزله لمراقبة كل عالم بشكل مستقل (فشل عالم لا يؤثر على العوالم السليمة).

### ج. اختبار الحجر الأمني وبقاء الإبطال والاستعادة الكاملة
1. تنفيذ حجر على عالم اختباري (أو تجاوز حد المعدل): التحقق من الإبطال الفوري لتوكن العالم (`401`) مع استمرار عمل أي عالم سليم آخر دون تأثر.
2. **إعادة تشغيل خادم المصنع:** التحقق من بقاء العالم محجورًا ومُبطَل التوكن بعد إعادة التشغيل (لأن الحالة محفوظة في `JENAN_IMMUNITY_DB_PATH` المنفصلة).
3. **بروتوكول الاستعادة المعتمد:**
   - المالك ينفذ `stageRecovery` بمفتاح جديد كليًا مع أدلة التنظيف والفحص وسلامة التخزين وتدوير المفاتيح.
   - المراقب الأمني (`JENAN_IMMUNITY_MONITOR_ID`) يسجّل فحصين ناجحين مستقلين بدليلين مختلفين (`recordRecoveryProbe` × 2).
   - المراجع الأمني المستقل (`JENAN_IMMUNITY_REVIEWER_ID`) يعتمد المراجعة (`attestRecovery`).
   - المالك يمنح الموافقة النهائية (`approveRecovery`).
   - التحقق: المفتاح القديم يظل مرفوضًا إلى الأبد (`401`)، والمفتاح الجديد يعمل بنجاح (`200`).
4. إصدار نقطة تحقق تدقيق موقّعة بـ Ed25519 (`createAuditCheckpoint`) والتحقق منها خارجيًا (`verifyAuditCheckpoint`).

---

## 7. خطة التشغيل التجريبي المحدود للروبوتات (بعد جاهزية البنية — دون تشغيل مدفوع أو إنتاج تلقائي)

> **شرط مسبق:** لا تبدأ هذه الخطة إلا بعد جاهزية البنية الخاصة واجتياز الفحوص 1–13، وتظل **محلية وحتمية ومقيدة** (`externalModelCalls = 0`، `paidModelsPermitted = false`، `executableRobotsProducedByThisFactory = 0`) ولا تتضمن أي فك لقفل الإنتاج أو استدعاء نماذج مدفوعة.

1. **نطاق التجربة المحدودة:** اختيار مخطط روبوت واحد فقط من الكتالوج + جين واحد مرتبط بقدرة حتمية محلية (`TEXT_METRICS` أو `KEYWORD_MATCH` أو `STRUCTURED_FIELD_CHECK`) + مصدر معرفي واحد معتمد ومفحوص خالٍ من PII داخل عالم `business` فقط.
2. **التأهيل الأكاديمي المستقل:** إتمام مسار المرشح الكامل في الأكاديمية (`THEORY` + `LAB` + `PRACTICAL` + `BLIND`) بوجود مقيّم مستقل ومراجع شهادة مستقل لإصدار شهادة `CERTIFIED` محددة المدة والتخصص والمهمة.
3. **تأهيل المختبر الجيني:** ربط الجين بقدرة محلية بمراجعة مستقلة، وتجميع مرشح `COMPILED_SANDBOX_ONLY`، واجتياز حزمة الشهادة الثابتة (`runCertificationSuite`) عبر `ACADEMY_EVALUATOR`، ثم الترقية إلى `PILOT_ELIGIBLE_NOT_ACTIVATED` فقط.
4. **مهمة تجريبية يدوية واحدة:**
   - المالك يدرج مهمة يدوية عبر `pilot-task-workflow` (`queue`) مع `sourceMode: "GRANTED_KNOWLEDGE"` ومفتاح تكرار.
   - مراجع مستقل يعتمد المهمة (`review`).
   - المالك ينفذ المهمة يدويًا (`execute`) عبر قارئ معرفة مخوّل (`createVerifiedPilotKnowledgeReader`) لإثبات:
     - وصول المرشح فقط للمصدر الممنوح لمهمته وتخصصه وعالمه.
     - حفظ البصمات وعدد المصادر فقط دون تخزين النص الخام.
     - توقف التنفيذ فورًا عند انتهاء الشهادة أو إلغاء ربط الجين (`revokeGeneSkill`).
5. **التقييم والتوثيق:** تسجيل النتيجة في `recordEvaluationFeedback` وتوثيقها في مركز الوثائق (`documentWork`) وتحديث لقطة الاستعداد.
6. **بوابة القرار النهائي (الشرط 14):** عرض تقرير الأدلة الكامل على المالك؛ **يستمر قفل `PREPARATION_LOCKED` مفعلًا ولا يُزال ولا تُفعّل أي خدمة مدفوعة أو روبوت تشغيلي إلا بموافقة المالك الصريحة في مهمة مستقلة لاحقة.**
