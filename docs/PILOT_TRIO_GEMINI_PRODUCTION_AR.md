# مسار إنتاج وتشغيل ثلاثي Pilot Trio الحقيقي (Gemini الأقل تكلفة)

## 1. مزود النموذج المعتمد (الأقل تكلفة)
بناءً على توجيه المالك باعتماد **الأقل تكلفة**، تم اعتماد **Google Gemini** كمزود أساسي عبر محوّل خادمي خالٍ من التبعيات الخارجية (`src/models/provider-adapter.mjs`) مع إبقاء عقود OpenAI وAnthropic في وضع احتياطي معطّل افتراضيًا للمقارنة الشفافة:

| المزود | النموذج | الدور | تكلفة الإدخال / 1M | تكلفة الإخراج / 1M | الحالة |
|---|---|---|---:|---:|---|
| **Google Gemini** | `gemini-2.5-flash-lite` | الروبوت التشغيلي (ترياج ومراقبة) | \$0.10 | \$0.40 | **أساسي مفعّل** |
| **Google Gemini** | `gemini-2.5-flash` | التجاري + التقني الأمني (تحليل وتدقيق) | \$0.30 | \$2.50 | **أساسي مفعّل** |
| **Google Gemini** | `gemini-2.5-pro` | **روبوت التسويق والإعلان (نخبة ELITE)** | \$1.25 | \$10.00 | **نخبة مفعّل** |
| OpenAI | `gpt-4.1-mini` | احتياطي | \$0.40 | \$1.60 | معطّل افتراضيًا |
| Anthropic | `claude-haiku-4-5` | احتياطي | \$1.00 | \$5.00 | معطّل افتراضيًا |

## 2. الروبوتات الحقيقية المنتَجة (الثلاثي + نخبة التسويق والإعلان)
1. **روبوت التسويق والإعلان — نخبة (`marketing_advertising` — مستوى `ELITE`)**:
   - المخطط المعتمد: `frontier.creative-industries.inventor`
   - النموذج: **`gemini-2.5-pro`** (أعلى طبقة خبرة وإبداع وتحويل ضمن مزود Gemini، حتى `4096` توكن مخرجات).
   - التأهيل الأكاديمي: **أعلى درجة في الأكاديمية (`ELITE`)** باجتياز 4 اختبارات حرجة (`THEORY` + `PRACTICAL` + `BLIND` + `REAL_WORLD`).
   - المعرفة المعتمدة: **3 مراجع معرفية موثّقة وممنوحة حصريًا للمهمة** (استراتيجية النمو والقمع البيعي السعودي والخليجي + هندسة الإعلانات المدفوعة وكتابة النصوص البيعية وتحسين التحويل عبر Snapchat/TikTok/Instagram/X/Google/LinkedIn + القياس والامتثال الإعلاني السعودي).
   - الجينات الموثقة: `core.hypothesis-generation`, `core.experiment-design`, `core.novelty-search`
   - المخرجات: مخطط حملة تنفيذي كامل (`campaign_blueprint`: التموضع، شرائح الجمهور، نسخ إعلانية جاهزة بالخطاف والنص والـCTA وتوجيه التصميم، توزيع القنوات، تقويم 7 أيام، التتبع وتجارب A/B) بوضع مسودات خاضعة لاعتماد المالك دون نشر أو صرف تلقائي.
2. **الروبوت التجاري (`commercial`)**:
   - المخطط المعتمد: `platform.market-intelligence.analyst`
   - النموذج: `gemini-2.5-flash`
   - الجينات الموثقة: `core.statistical-analysis`, `core.causal-reasoning`, `core.uncertainty-estimation`
   - النطاق: تحليل المبيعات والمخزون والهوامش والفروع بصيغة استشارية مقيدة دون أي أوامر مالية.
2. **الروبوت التقني الأمني (`technical_security`)**:
   - المخطط المعتمد: `platform.defensive-security.auditor`
   - النموذج: `gemini-2.5-flash`
   - الجينات الموثقة: `core.verification`, `core.data-quality`, `core.audit-trail`
   - النطاق: تدقيق RBAC وعزل العوالم وحماية الأسرار بدفاع استشاري بحت دون أي أوامر هجومية أو نظامية.
3. **الروبوت التشغيلي (`operational`)**:
   - المخطط المعتمد: `platform.platform-operations.coordinator`
   - النموذج: `gemini-2.5-flash-lite` (الأقل تكلفة)
   - الجينات الموثقة: `core.multi-agent-planning`, `core.task-decomposition`, `core.human-review`
   - النطاق: تنسيق التشغيل وفرز الأعطال والنسخ الاحتياطي والاستعادة دون نشر أو تعديل تلقائي.

## 3. بوابات الأمان وقفل الانطلاق الصريح للمالك
- **الإنتاج ينتهي بحالة مقفولة (`CERTIFIED_READY` / `PRODUCED_LOCKED`)**: اكتمال إنتاج وتأهيل الروبوتات الثلاثة لا يُطلقها تلقائيًا ولا يجري أي نداء خارجي.
- **بروتوكول الانطلاق المزدوج (Fail-Closed)**:
  1. **الخطوة الأولى**: دخول المالك المصادق (`SUPER_ADMIN` + `Step-Up`) إلى **مركز الذكاء (`/admin/intelligence`)** وتسجيل دخوله الصريح (`POST /api/bridge/owner/pilot-trio/enter-center`).
  2. **الخطوة الثانية**: إصدار **أمر انطلاق صريح وواضح** من داخل المركز بعبارة التأكيد المعتمدة (`أمر انطلاق صريح`) عبر `POST /api/bridge/owner/pilot-trio/launch`.
  3. بدون إتمام الخطوتين معًا يُرفض أي تشغيل حي برمز `423` حتى لو كان مفتاح Gemini مضبوطًا.
  4. تفعيل **الإيقاف الطارئ (Kill-Switch)** أو **إلغاء أمر الانطلاق** يُعيد فورًا قفل الانطلاق ويوقف التشغيل الحي ويعيد الروبوتات إلى `CERTIFIED_READY`.
- **حارس الإنفاق الذري (`src/models/cost-guard.mjs`)**: حجز ذري بالميكرو دولار (`RESERVED -> SETTLED | RELEASED`) داخل SQLite قبل أي نداء خارجي.
- السقف الافتراضي: **\$5.00 يوميًا** و**\$0.25 للمهمة** مع حد أقصى `2048` توكن إخراج.
- **مفتاح المزود**: يُحقن عبر `JENAN_GEMINI_API_KEY` على الخادم فقط، ويُرسل في ترويسة `x-goog-api-key` (لا يظهر أبدًا في الرابط أو المتصفح أو قاعدة البيانات أو رسائل الخطأ).
- **إعادة التحقق الحي عند كل تشغيل**: شهادة الأكاديمية غير منتهية + ربط الجينات لم يُلغَ + منحة المعرفة سارية + هوية روبوت موثقة خادميًا.

## 4. نقاط ربط بوابة المالك (`/admin/intelligence`)
- `GET /api/bridge/owner/overview` (يتضمن حقل `pilotTrio` الكامل للقراءة)
- `GET /api/bridge/owner/pilot-trio`
- `POST /api/bridge/owner/pilot-trio/provision`
- `POST /api/bridge/owner/pilot-trio/enter-center`
- `POST /api/bridge/owner/pilot-trio/launch`
- `POST /api/bridge/owner/pilot-trio/revoke-launch`
- `POST /api/bridge/owner/pilot-trio/controls`
- `POST /api/bridge/owner/pilot-trio/robot-state`
- `POST /api/bridge/owner/pilot-trio/execute`
