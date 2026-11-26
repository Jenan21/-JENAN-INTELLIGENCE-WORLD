# تقرير نقل منظومة إنتاج الروبوتات والأكاديمية والتطوير المستمر ومركز المعرفة المُرقَّم

> **الإصدار المعماري:** `2.1.0-secret-world-production-and-evolution`  
> **المستودع الهدف (الحصري للتعديل):** `Jenan21/-JENAN-INTELLIGENCE-WORLD`  
> **المستودع المرجعي (قراءة فقط — Cold Standby محفوظ 100%):** `jenanbiz1-git` (`C:\jenanpro-ag`)

---

## 1. ملخص قرار النقل (Porting vs. Rebuilding)

تنفيذاً لتوجيه المالك («لا تبنِ من جديد، ابحث عن سيناريوهات البناء الموجودة بالفعل في المستودع وعالم حلول الأعمال وقم بنقلها إلى عالم الذكاء السري»)، أُجري جرد شامل للمستودعين وتبيّن وجود منظومة ناضجة موثقة في أصول **Cold Standby** داخل `jenanbiz1-git` لم تكن قد نُقلت بعد بالكامل إلى `-JENAN-INTELLIGENCE-WORLD`.  
تم **نقل (Porting)** كامل المنظومة إلى بنية Node ESM + SQLite السيادية مع الالتزام الحرفي بدستور العزل (`Zero-PII` + `Zero-Fabrication` + `Owner Launch Lock` + صفر تشغيل تلقائي عند التهيئة).

---

## 2. خريطة النقل الدقيقة من Cold Standby إلى عالم الذكاء السري

| الوحدة الجديدة في `-JENAN-INTELLIGENCE-WORLD` | الأصول المنقول منها في `jenanbiz1-git` (قراءة فقط) | القدرات والضوابط المنقولة |
|---|---|---|
| [`src/factory/robot-production-engine.mjs`](file:///C:/jenan-secret-intelligence-world-wt/src/factory/robot-production-engine.mjs) | `lib/admin/robot-intelligence.ts`<br>`lib/admin/robot-coverage.ts`<br>`services/admin/robot-profile-service.ts`<br>`lib/admin/console/robot-transfer.ts`<br>`app/api/admin/robots/actions/route.ts`<br>`lib/admin/business-solutions/robot-procurement-model.ts`<br>`services/academy/workforce-service.ts` | - إنشاء مرشحي الروبوتات (`REVIEW` افتراضياً)<br>- الاستيراد/التصدير الجماعي المعتمد (1..100 سجل)<br>- تحديث الملفات بتحقق التزامن المتفائل (`expectedUpdatedAt`)<br>- مصفوفة تغطية المنصة **9 أقسام × 4 أدوار = 36 مقعداً** (`REVIEW` بدون تفعيل تلقائي)<br>- الفصل الصارم بين الهوية الدائمة (`factory_robots`) وعقد التشغيل المؤقت (`factory_runtime_allocations`)<br>- حظر الأرشفة مع وجود مهام نشطة أو عقد تشغيل فعّال<br>- توليد مرشحي فجوة الطلب تلقائياً بدفعات متتبَّعة<br>- خط أنابيب توريد الروبوتات ذو الـ 5 مراحل (`PURCHASE` و`RENTAL`) |
| [`src/academy/specialist-profiles-catalog.mjs`](file:///C:/jenan-secret-intelligence-world-wt/src/academy/specialist-profiles-catalog.mjs) | `lib/academy/taxonomy/specialist-robot-profiles.ts`<br>`lib/academy/taxonomy/dark-robot-identities.ts`<br>`lib/academy/taxonomy/dark-robots-awareness.ts` | - **17 ملف روبوت تخصصي كامل** (أكاديمي، بحثي، مالي، هندسي، أمني، تسويقي، قانوني، إلخ)<br>- **17 بطاقة هوية دفاعية لروبوتات الظلام** (`DARK_ROBOT_IDENTITIES` — للقراءة والوعي الدفاعي فقط)<br>- **20 فئة برمجية دفاعية** + **8 مراحل تعلّم وتأهيل**<br>- **6 مسارات تكامل ومراجعة** + **دورة التطوير ذات الـ 10 خطوات**<br>- دالة تحقق حتمي من سلامة الكتالوج (`validateSpecialistCatalogIntegrity`) |
| [`src/academy/evolution-and-operations-service.mjs`](file:///C:/jenan-secret-intelligence-world-wt/src/academy/evolution-and-operations-service.mjs) | `services/academy/admin-academy-service.ts`<br>`services/academy/workforce-service.ts` | - دفعات التدريب (`Cohorts`) بفرض السعة الذرية (`409` عند الامتلاء)<br>- بنك أسئلة الاختبارات متعددة الخيارات (2..8 خيارات وإجابة صحيحة واحدة)<br>- محرك الاختبار الذكي (`runRobotMultipleChoiceExam`) الذي يفشل بأمان (`EXAM_NO_MODEL`) بلا محاكاة عند غياب مزوّد AI فعلي<br>- تشغيل المختبرات المعزولة (`Sandbox Labs`) + تجديد صلاحية الشهادات المنتهية (`RECERTIFICATION_REQUIRED`)<br>- شجرة الجغرافيا وحداثة المعرفة الجغرافية (تحويل تلقائي إلى `OUTDATED` و`ESTIMATED` بعد 180 يوماً)<br>- علاقات المهارات، إتقان اللغات BCP-47، قدرات الجينوم، إصدارات المناهج ومقترحات التطوير، واختيار الوكلاء المؤهّلين |
| [`src/evolution/robot-evolution-and-rd-engine.mjs`](file:///C:/jenan-secret-intelligence-world-wt/src/evolution/robot-evolution-and-rd-engine.mjs) | `services/academy/workforce-service.ts`<br>`services/orchestration/workflow-engine.ts`<br>`services/orchestration/task-execution.ts` | - محرك سير العمل (`WorkflowEngine`)<br>- تسجيل أداء المهام الحقيقي وتحديث درجات الجودة والموثوقية والثقة + التعليق التلقائي وجدولة إعادة التدريب بعد 3 إخفاقات حرجة (`CRITICAL`)<br>- ترقية الخبرة المُتحقَّق منها فقط (`validated === true`) إلى مسودة معرفة مُرقَّمة<br>- التنفيذ المُحوكم للمهام (`executeOrchestratedRobotTask`): حجز ذري يحترم `STALE_RUN_MS`، تحقق الشهادة السارية، تركيب سياق المعرفة والحقائق المكانية، الفشل الآمن (`NO_MODEL_CONFIGURED`) مع إعادة المهمة إلى `ACTIVE`، وتسجيل الأدلة (`Evidence`) + سجل التعلم (`LearningLog`) + التطور الجيلي (`RobotEvolution: generation + 1`) + رفع الخبرة + إنشاء مسودة معرفة |
| [`src/knowledge/versioned-knowledge-and-intake.mjs`](file:///C:/jenan-secret-intelligence-world-wt/src/knowledge/versioned-knowledge-and-intake.mjs) | `services/intelligence/knowledge-version-service.ts`<br>`services/data-center/robot-grants.ts`<br>`services/data-center/retrieval.ts`<br>`services/data-center/reference-intake.ts` | - إنشاء وإصدار المعرفة المُرقَّمة + الفروقات السطرية (`diffKnowledgeText`) + التراجع (`rollbackKnowledge`)<br>- بوابة الاعتماد المستقل (منع اعتماد المسوّدة من مؤلفها، وإلزام `source` و`sourcePublishedAt`)<br>- منح وصول الروبوتات المقيدة بمهمة وتخصص ومدة قصوى (`MAX_ROBOT_GRANT_DAYS = 365`) مع الإلغاء الفوري والاسترجاع المعتمد فقط<br>- بوابة اعتماد مزدوجة (`Maker-Checker`) لنشر المعرفة للأكاديمية<br>- استيراد المراجع (`intakeReferenceDocument`): حجب PII الصارم (`IBAN`، هوية وطنية، بطاقات دفع → `422 REJECTED`) + منع التكرار عبر `SHA-256` + التصنيف الحتمي التلقائي وإدخالها كـ `DRAFT` |

---

## 3. ما بقي محفوظاً بلا مساس في Cold Standby (`jenanbiz1-git`)

وفق سياسة `BUSINESS_INTELLIGENCE_COLD_STANDBY_POLICY_AR.md`:
- لم يتم تعديل أو حذف أي ملف واحد داخل `C:\jenanpro-ag`.
- تبقى جميع أصول Cold Standby داخل `jenanbiz1-git` محفوظة بالكامل إلى حين صدور قرار صريح من المالك ببدء مرحلة إيقاف التشغيل بعد التحقق الإنتاجي الكامل.

---

## 4. واجهات البرمجة المربوطة في `src/server.mjs`

جميع المسارات التالية محمية بمفتاح البوابة السيادي `Bearer ${JENAN_PORTAL_BRIDGE_SECRET}` + فحص هوية المالك (`SUPER_ADMIN`) ومتاحة تحت `/api/v1/*` و`/api/bridge/owner/*`:

- **إنتاج الروبوتات والتغطية والتوريد (`/api/v1/factory/*`):**
  - `GET /api/v1/factory/robots`, `GET /api/v1/factory/coverage`, `GET /api/v1/factory/robots/export`
  - `POST /api/v1/factory/robots/candidate`, `POST /api/v1/factory/robots/import`, `POST /api/v1/factory/robots/profile`, `POST /api/v1/factory/robots/activate`, `POST /api/v1/factory/robots/tasks`, `POST /api/v1/factory/robots/actions`
  - `POST /api/v1/factory/coverage/stage`, `POST /api/v1/factory/demand/generate-candidates`
  - `POST /api/v1/factory/procurement/orders`, `POST /api/v1/factory/procurement/advance`
- **الأكاديمية وكتالوج التخصصات الـ 17 (`/api/v1/academy/*`):**
  - `GET /api/v1/academy/specialist-profiles`, `GET /api/v1/academy/eligible-agents`
  - `POST /api/v1/academy/cohorts`, `POST /api/v1/academy/cohorts/enroll`, `POST /api/v1/academy/exams/questions`, `POST /api/v1/academy/labs/runs`, `POST /api/v1/academy/certifications/refresh-expiry`, `POST /api/v1/academy/skills/relations`, `POST /api/v1/academy/languages`, `POST /api/v1/academy/geography/nodes`, `POST /api/v1/academy/geography/knowledge`, `POST /api/v1/academy/geography/refresh-freshness`, `POST /api/v1/academy/genome/capabilities`, `POST /api/v1/academy/curriculum/versions`, `POST /api/v1/academy/curriculum/proposals`
- **التطوير المستمر والخبرة (`/api/v1/evolution/*`):**
  - `GET /api/v1/evolution/summary`, `POST /api/v1/evolution/performance`, `POST /api/v1/evolution/promote-experience`
- **المعرفة المُرقَّمة والمنح والاستيراد الآمن (`/api/v1/knowledge/*`):**
  - `GET /api/v1/knowledge/compare`
  - `POST /api/v1/knowledge/entries`, `POST /api/v1/knowledge/versions`, `POST /api/v1/knowledge/review`, `POST /api/v1/knowledge/rollback`, `POST /api/v1/knowledge/grants`, `POST /api/v1/knowledge/grants/revoke`, `POST /api/v1/knowledge/retrieve`, `POST /api/v1/knowledge/academy-releases`, `POST /api/v1/knowledge/academy-releases/approve`, `POST /api/v1/knowledge/reference-intake`
