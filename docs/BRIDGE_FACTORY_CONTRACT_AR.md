# التوافق بين جسر حلول الأعمال ومصنع عالم الذكاء — مراجعة 2026-11-16

**حالة التكامل:** موصل داخلي جديد موجود في فرع المصنع، ولا يوجد نشر أو ربط HTTP تشغيلي بعد.

## ما أثبته الجسر

- `services/bridge/intelligence-bridge.ts` في فرع `feature/intelligence-owner-bridge-sync` يرسل الطلب إلى `POST /api/bridge/orders` باستخدام `kind: 'ROBOT'`، ويشمل `idempotencyKey`, `title`, `description`, `specialization`, `quantity`, `priority`.
- `src/server.mjs` في فرع `feature/private-bridge-client-v03` يستدعي `createOrder(db, world, body)` بعد التحقق من رمز العالم.
- `src/core.mjs` يُدخل الطلب إلى جدول `orders` بحالة `SALES_REVIEW`؛ هذا **لا يستدعي** `src/factory/production-service.mjs` ولا يحدد `blueprintId` أو `mission`.
- `knowledgeForRobot` القديمة في `src/core.mjs` تقرأ جدول `knowledge` القديم؛ وليست القراءة المعتمدة من `central_knowledge_sources` وشهادات الأكاديمية والمنح المحددة بالمهمة.

## ما أضفناه على فرع المصنع

- `src/factory/bridge-intake.mjs`:
  - `ensureFactoryBridgeIntakeSchema(db)`: سجل استقبال داخلي للطلب، مع مفتاح فريد لكل عالم وللطلب ومنع ازدواجية الاستيراد.
  - `stageAuthenticatedRobotOrder(db, orderId, authenticatedWorld)`: يستقبل **طلب ROBOT موجودًا بالفعل** في قاعدة بيانات العالم، ولا يقبل عالمًا آخر. يجب أن يأتي `authenticatedWorld` فقط من مسار خادم تحقق من رمز العالم؛ **لا تمرره مباشرة من مدخلات المستخدم**.
  - `readBridgeFactoryIntake(db, orderId, owner)`: يعرض الطلب ومرحلة انتظاره لصاحب الصلاحية `SUPER_ADMIN`.
  - `mapBridgeOrderToDraftBatch(db, orderId, { blueprintId, mission }, owner)`: يربط الطلب بدفعة المصنع بعد انتقال الطلب إلى `MANUFACTURING_REQUESTED` واختيار المالك للمخطط والمهمة. يستعمل `createFactoryBatch` الموجود، ويحافظ على حالة `DRAFT` دون تشغيل أو إنتاج.
- `src/factory/index.mjs`: يهيئ جدول استقبال الجسر ضمن التهيئة الخاصة فقط.
- `tests/bridge-factory-intake.test.mjs`: اختبارات رفض اختلاف العالم، ومنع تحويل TASK، والتكرار، وموافقة المالك، ومنع التصنيع التلقائي.

## خطة إقفال الدمج لاحقًا

1. **لا تعديل متبادل على الفروع الآن.** تُراجع الفروع الثلاثة ثم تُجمع في فرع تكامل واحد داخل عالم الذكاء بعد الموافقة.
2. في نسخة الخادم الموحدة فقط: **بعد نجاح** `createOrder` داخل المسار الخلفي الموثوق، استدعِ `stageAuthenticatedRobotOrder(db, order.id, world)` للطلبات من النوع `ROBOT`؛ مصدر `world` هو الرمز الموثوق فقط وليس `body.world`.
3. عند ظهور الطلب للمالك، يُحدد `blueprintId` و`mission` صراحةً. لا تسمح بالربط إلى دفعة قبل انتقال حالة الطلب وفق مسار المراجعة إلى `MANUFACTURING_REQUESTED`.
4. لا تعتمد أي دفعة بمجرد الاستقبال. ينتقل المرشح إلى الأكاديمية والشهادات ثم مراجعة الدفعة `AWAITING_OWNER_REVIEW`، ثم `PLAN_APPROVED_NOT_EXECUTABLE` عند الموافقة. لا توجد أي وظيفة لتشغيل الروبوت في هذا الموصل.
5. لا تستخدم `knowledgeForRobot` القديمة بوصفها محرك المركز الجديد. تحتاج القراءة إلى مسار خادم موثوق وهوية روبوت مثبتة وشهادة سارية ومنحة موقّتة حسب العالم والتخصص والمهمة؛ تستدعى `retrieveCertifiedRobotKnowledge` عبر حدود هوية صريحة.
6. يجب إجراء اختبارات محلية **بعد جمع الفرعين** على قاعدة بيانات فحص واحدة، مع إدخال ROBOT من حلول الأعمال ومطابقة وصوله إلى جدول `factory_bridge_intake` ثم دفعة المصنع بعد مراجعة المالك.
7. قبل ترحيل بيانات PostgreSQL يجب وضع عقد ترحيل معتمد، نسخ احتياطية، مطابقة عددية وبصمات المصدر، ثم التحقق من إمكانية الرجوع دون فقد البيانات.

## حدود الإنجاز

- **تمت إضافة موصل برمجي داخلي واختباراته** إلى فرع المصنع، ولم يصبح موصولًا بخادم الجسر الفعلي قبل جمع الفروع.
- **لم تُشغّل اختبارات SQLite للمكوّن الجديد**، ولا توجد أدلة اتصال سحابي أو إنتاج روبوتات تشغيلية.
- لا حذف لبيانات حلول الأعمال، ولا تعديل في فرعي المبرمج، ولا دمج، ولا نشر، ولا تشغيل خدمات مدفوعة.
- روابط `pull/new/branch` التي عُرضت هي صفحات *إنشاء PR*؛ ليست دليلًا على وجود PR مفتوح.
