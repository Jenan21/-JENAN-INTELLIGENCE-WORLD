# المخطط المعماري والقيادي الشامل — عالم الذكاء السري (`JENAN SECRET INTELLIGENCE WORLD`)

> **الإصدار المعماري:** `2.0.0-secret-world-command`  
> **المستودع الحصري:** `Jenan21/-JENAN-INTELLIGENCE-WORLD`  
> **الحالة الدستورية:** عزل تام عن بيانات العملاء (`Stateless / Zero-PII Payload`) + دقة عشرية `decimal.js@34` + صفر تلفيق.

---

## 1. مبدأ السيادة وعزل البيانات (Data Sovereignty Architecture)

وفق التوجيه الاستراتيجي لمالك منصة جنان برو:
1. **عالم الذكاء السري (`-JENAN-INTELLIGENCE-WORLD`)** يدير **100%** من:
   - جميع المحركات التشغيلية والتحليلية والمكانية المركزية (**28 محركاً** موزعة على **5 أحواض عزل Bulkhead Pools**).
   - **مصنع إنتاج الروبوتات (`src/factory/`)** ومختبر الجينات والاعتماد المرجعي.
   - **الأكاديمية والتأهيل (`src/academy/`)** بما فيها التصنيف المهني ووعي الدفاع ضد روبوتات الظلام.
   - **مركز إسناد المهام والعمليات (`src/orchestration/`)** وسجل التدقيق المتسلسل المشفر بـ SHA-256.
   - **قسم المبيعات والنمو التجاري (`src/sales/`)** (باقات، تسعير وهامش دقيق، قمع تحويل، وفرص بمُعرّفات مجهّلة `tenantRef`).
   - **الإدارة العليا والحوكمة (`src/executive/`)** وسجل العوالم وزر الإيقاف الفوري (`Kill-Switch`) وعزل العوالم (`Quarantine`).
2. **بيانات العملاء الحساسة (PII):** تبقى حصرًا في قاعدة بيانات كل عالم مستقل (`biz.jenanpro.sa`, `stores.jenanpro.sa`, `tools.jenanpro.sa`) ولا تدخل عالم الذكاء السري مطلقًا. يقوم `src/security/data-sovereignty-guard.mjs` برفض أي طلب يحوي هوية وطنية/إقامة، آيبان (IBAN)، بطاقات دفع، بريد إلكتروني، هاتف، أو أسماء عملاء صريحة (`HTTP 422`).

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
   - `world-robot-profiles.mjs`: ربط الروبوتات المتخصصة بالعوالم والأقسام عبر مخططات معتمدة داخل `CATALOG.robots` مع بقائها غير قابلة للتنفيذ التلقائي (`executableByDefault: false`).
   - `production-service.mjs`, `workforce-planning.mjs`, `genetic-runtime.mjs`, `pilot-trio.mjs`, `governance.mjs`.
2. **الأكاديمية (`src/academy/`):**
   - `taxonomy-catalog.mjs`: دمج المرجع المهني الكامل (**63 مجالاً مهنياً وأمنياً ومالياً وروبوتياً** + 20 قسماً للتسويق الإعلاني + تصنيف «روبوتات الظلام» `DARK` ومبادئ الدفاع العشرة للقراءة والتأهيل فقط).
   - `classifications.mjs`, `curriculum.mjs`, `registry.mjs`, `queue.mjs`.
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
