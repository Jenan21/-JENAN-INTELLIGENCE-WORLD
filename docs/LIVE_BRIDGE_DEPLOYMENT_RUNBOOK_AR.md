# دليل تشغيل الجسر الحي السيادي — عالم الذكاء إلى عالم الأعمال (Production Live Bridge Runbook)

> **الضمانات الدستورية الحاكمة قبل وأثناء وبعد التفعيل:**
> - **صفر أسرار في Git:** جميع الأسرار وقواعد البيانات وملفات `.env.sovereign.local` و`cloudflared-config.yml` محجوبة تماماً عن المستودع.
> - **قفل ما قبل الإطلاق نشط افتراضياً:** `JENAN_PRELAUNCH_LOCK=1`، `JENAN_PILOT_TRIO_ENABLED=0`، `JENAN_WORLD_IMMUNITY_ENFORCE=1`، ومفاتيح مزوّدي الذكاء الاصطناعي (`JENAN_GEMINI_API_KEY` وغيرها) **فارغة** حتى صدور أمر الإطلاق الصريح من المالك.
> - **عزل الحزم الصارم (Bulkhead + Least Privilege):** النواة السيادية (`:4317`) فقط تمتلك صلاحية الكتابة على قاعدة بيانات المصنع وقاعدة المناعة؛ بينما تحصل الأحواض الخمسة (`:4321` إلى `:4325`) على مفاتيح مستقلة لكل حوض ولكل عالم مصرح به فقط، وقراءة فقط (`:ro`) من سجل المناعة، وصفر وصول لخزنة الذكاء أو مفاتيح النماذج.
> - **صفر منافذ واردة مفتوحة (Zero Open Inbound Ports):** جميع الخدمات الست تستمع محلياً على `127.0.0.1` فقط خلف نفق Cloudflare Zero-Trust محمي بسياسة **Cloudflare Access Service Token**.

---

## طوبولوجيا الجسر الإنتاجي (6 خدمات محلية + نفق Zero-Trust)

| الخدمة | المنفذ المحلي | نطاق Cloudflare الخاص | الدور والصلاحية |
| --- | --- | --- | --- |
| `sovereign-core` | `127.0.0.1:4317` | `intel-core.<PRIVATE_DOMAIN>` | النواة السيادية + المصنع + سجل المناعة (`RW`) |
| `engines-software` | `127.0.0.1:4321` | `pool-software.<PRIVATE_DOMAIN>` | 5 محركات برمجية — عوالم: `software, business, stores` (`:ro`) |
| `engines-design` | `127.0.0.1:4322` | `pool-design.<PRIVATE_DOMAIN>` | 4 محركات تصميم وطباعة — عوالم: `business, marketing, stores, academy, programs` (`:ro`) |
| `engines-marketing` | `127.0.0.1:4323` | `pool-marketing.<PRIVATE_DOMAIN>` | 3 محركات تسويق ومواقع — عوالم: `marketing, business, stores` (`:ro`) |
| `engines-business-analysis` | `127.0.0.1:4324` | `pool-analysis.<PRIVATE_DOMAIN>` | 13 محرك تحليل وتشخيص — عوالم: `business, market, programs` (`:ro`) |
| `engines-spatial-maps` | `127.0.0.1:4325` | `pool-spatial.<PRIVATE_DOMAIN>` | 4 محركات خرائط ومكانية — عوالم: `business, market, jobs, stores` (`:ro`) |

---

## الخطوات التنفيذية الخمس لرفع الجسر الحي على الإنتاج

### الخطوة 1: تجهيز الخادم الخاص (VPS / Dedicated Host) وتوليد أسرار الحزم الخمس
على خادم Linux مخصص (مع إغلاق جميع المنافذ الواردة في جدار الحماية عدا SSH الإداري الخاص)، داخل مستودع `-JENAN-INTELLIGENCE-WORLD`:

```bash
npm ci --omit=dev
npm run prepare:sovereign
npm run verify:sovereign:live
```

- ينشئ الأمر `npm run prepare:sovereign` ملف `.env.sovereign.local` (بصلاحية `0600` غير متتبَّع في Git) متضمناً:
  - مفاتيح التشفير النشطة `AES-256-GCM`، وتسجيل العوالم الثمانية في سجل المناعة، و12 موسوعة و12 نطاق أكاديمية.
  - 5 مفاتيح مالك مستقلة للأحواض (`JENAN_<POOL>_POOL_OWNER_SECRET`) و5 خرائط توكنات عوالم محصورة (`JENAN_<POOL>_POOL_WORLD_TOKENS_JSON`) فريدة 100% ومختلفة عن `JENAN_WORLD_TOKENS_JSON`.
  - إبقاء `JENAN_PRELAUNCH_LOCK=1` و`JENAN_PILOT_TRIO_ENABLED=0` و`JENAN_WORLD_IMMUNITY_ENFORCE=1` ومفاتيح الذكاء الاصطناعي فارغة.
- يثبت الأمر `npm run verify:sovereign:live` حياً عبر العمليات الست (29 محركاً) قبول التوكن المحصور (`201`)، ورفض التوكن العابر للأحواض (`401`)، وحجب مسارات الخزنة على العمال (`404`)، واستجابة النواة بحالة `PREPARATION_LOCKED` و`immunity.enforcement === "ON"`.

---

### الخطوة 2: إعداد نفق Cloudflare Zero-Trust وسياسة Access Service Token
1. من لوحة **Cloudflare Zero Trust → Networks → Tunnels**، أنشئ نفقاً مخصصاً للخادم وصدّر ملف الاعتماد إلى:
   `deploy/cloudflare/tunnel-credentials.json` (بصلاحية `chmod 600` — محجوب في `.gitignore`).
2. انسخ القالب وأدخل معرّف النفق والنطاق الخاص:
   ```bash
   cp deploy/cloudflare/cloudflared-config.template.yml deploy/cloudflare/cloudflared-config.yml
   chmod 600 deploy/cloudflare/cloudflared-config.yml
   ```
   واربط سجلات DNS الـ CNAME للنطاقات الستة (`intel-core`, `pool-software`, `pool-design`, `pool-marketing`, `pool-analysis`, `pool-spatial`) بمعرّف النفق.
3. من **Zero Trust → Access → Applications**، أنشئ تطبيق Access يغطي **جميع النطاقات الستة** بسياسة **Service Auth** مقيدة حصراً بـ **Service Token** (`CF-Access-Client-Id` / `CF-Access-Client-Secret`) — مع منع أي وصول عام عبر المتصفح.

---

### الخطوة 3: تشغيل المنظومة الكاملة (6 حاويات معزولة + نفق Zero-Trust)
من جذر مستودع `-JENAN-INTELLIGENCE-WORLD` على الخادم الخاص:

```bash
docker compose --env-file .env.sovereign.local \
  -f deploy/docker-compose.sovereign-live.yml \
  --profile tunnel up -d --build
```

تحقق من صحة جميع الحاويات السبع وعزلها المحلي:

```bash
docker compose -f deploy/docker-compose.sovereign-live.yml --profile tunnel ps
curl -fsS http://127.0.0.1:4317/healthz
curl -fsS http://127.0.0.1:4321/healthz
curl -fsS http://127.0.0.1:4324/healthz
```

> **ملاحظة تشغيلية:** عند أول تشغيل، تنشئ حاوية `sovereign-core` قواعد البيانات في الحجمين `jenan_factory_data` و`jenan_immunity_data`، ولا تقلع أحواض المحركات الخمسة إلا بعد اجتياز فحص `/healthz` للنواة، ثم تفتح سجل المناعة بوضع القراءة فقط (`:ro`).

---

### الخطوة 4: حقن مفاتيح الجسر في بيئة Vercel الإنتاجية لعالم الأعمال
من محطة المشغّل المصرح له داخل مستودع عالم الأعمال (`jenanbiz1-git`)، نفّذ سكربت الربط التشغيلي لتوليد حزمة ملفات الجسر وعناوين النفق الستة و`JENAN_PORTAL_BRIDGE_SECRET` وتوكنات الأحواض المحصورة كمتغيرات **Server-Side فقط** في بيئة Vercel Production (دون أي `NEXT_PUBLIC_*` إطلاقاً):

```bash
npm run ops:provision-intelligence-link -- \
  --out-dir /root/jenan-bridge-secrets \
  --private-domain <PRIVATE_DOMAIN> \
  --tunnel-id <CLOUDFLARE_TUNNEL_UUID>
```

> **ملاحظة أمان هامة:** يُترك المتغيران `JENAN_INTELLIGENCE_CF_ACCESS_CLIENT_ID` و`JENAN_INTELLIGENCE_CF_ACCESS_CLIENT_SECRET` **فارغين عمداً** داخل ملف `business-world-vercel.env` الناتج ليلصق المشغّل قيم **Cloudflare Zero Trust Service Token** الفعلية فيهما يدوياً قبل رفع المتغيرات إلى بيئة Vercel Production.

بعد إكمال القيمتين ورفع المتغيرات والتأكد من عدم تسرب أي مفتاح للعميل، أعد نشر بيئة الإنتاج (`Vercel Production Redeploy`) لتفعيل المتغيرات الجديدة في طبقة BFF.

---

### الخطوة 5: التحقق الحي الشامل من الجسر وفحص لوحة جاهزية الإطلاق
1. شغّل فحص الجسر الحي من الطرف إلى الطرف عبر مستودع عالم الأعمال (`jenanbiz1-git`):
   ```bash
   npm run verify:intelligence-bridge-live
   ```
   للتأكد من الوصول عبر نفق Cloudflare + Service Token إلى النواة (`:4317`) والأحواض الخمسة (`:4321..:4325`)، وتأكيد رفض التوكنات العابرة للأحواض (`401`) والطلبات المجهولة (`401`).
2. سجّل الدخول بحساب المالك الحصري (`SUPER_ADMIN`) وافتح صفحة:
   **`/admin/launch-readiness`**
   وشغّل **الفحص الحي (Live Probe)** للتحقق من المؤشرات التالية مباشرة من بيئة الإنتاج:
   - النواة السيادية متصلة في وضع `PREPARATION_LOCKED` مع `immunity.enforcement = "ON"`.
   - الأحواض الخمسة سليمة (`29/29` محركاً جاهزاً) وعزل الخزنة مفعل (`isolatedFromIntelligenceVault = true` و`immunityMode = "read-only-verification"`).
   - خط توقف الذكاء الاصطناعي سليم (`0` استدعاءات خارجية، مفاتيح النماذج فارغة حتى قرار المالك).

---

## قائمة التدقيق الأمني السريعة قبل تسليم التشغيل

| الضابط الدستوري | القيمة المطلوبة | آلية التحقق |
| --- | --- | --- |
| حالة القفل التشغيلي | `JENAN_PRELAUNCH_LOCK=1` | `/api/bridge/owner/overview` → `readiness.phase === "PREPARATION_LOCKED"` |
| تشغيل روبوتات الطيار | `JENAN_PILOT_TRIO_ENABLED=0` | `overview.factory.externalModelCalls === 0` |
| فرض منظومة المناعة | `JENAN_WORLD_IMMUNITY_ENFORCE=1` | `overview.immunity.enforcement === "ON"` |
| وصول العمال لسجل المناعة | `:ro` + صفر أسرار تحكم | `/healthz` → `isolation.immunityMode === "read-only-verification"` |
| منع التوكن العابر للأحواض | HTTP `401` حتمي | توكن `business-analysis` يُرفض على `software:4321` |
| عزل مسارات الخزنة على العمال | HTTP `404` حتمي | `/api/v1/owner/overview` على أي حوض يعيد `404` |
| أسرار Git والنسخ المحلية | صفر ملفات حساسة متتبَّعة | `git status --short` خالٍ من `.env.sovereign.local` و`data/` و`cloudflared-config.yml` |
