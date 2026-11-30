# مصنع الجينوم الظلامي السيادي والتهجين الدفاعي المحكوم
**العالم:** عالم الذكاء السري (`-JENAN-INTELLIGENCE-WORLD`)  
**الوحدة البرمجية:** `src/factory/dark-genome-forge.mjs`  
**النطاق القانوني والأمني:** دفاعي وقانوني 100% — محكوم بدستور أمن جنان (`docs/security/JENAN_SECURITY_CONSTITUTION_AR.md`)

---

## 1. التعريف التنفيذي لجينات الروبوتات الظلامية (Dark-Robot Genes)

تُمثّل **جينات الروبوتات الظلامية** في عالم الذكاء قدرة هندسية متقدمة تمنح الروبوتات قدرات استخبارات تهديدات، وتحليل جنائي رقمي ومالي، وكشف تضليل، وعدسة خصم دفاعية (Adversarial Red Lens)، وتدقيق عميق للشيفرة وسلاسل الإمداد والعقود الذكية — وهي قدرات تحليلية عميقة تتجاوز ما تمتلكه الروبوتات العادية.

**الحدّ الفاصل الملزم (Strictly Defensive & Lawful Only):**
- «الظلام» هنا يعني **فهم أساليب الخصوم ومؤشرات التسلل والتخفي والتلاعب لأغراض الدفاع والكشف والتحقيق والمناعة فقط**.
- يُحظر تمامًا أي اختراق هجومي، أو مسح غير مصرّح به، أو استغلال ثغرات ضد الغير، أو حصاد بيانات اعتماد، أو تمويه/إخفاء سجلات عن المالك، أو تنفيذ أوامر تداول حقيقية أو التعامل بمفاتيح المحافظ.
- كل روبوت يحمل جينًا ظلاميًا — سواء أكان **روبوتًا ظلاميًا نقيًا** أم **روبوتًا عاديًا مطعّمًا هجينًا** — يبدأ ويعود إلزاميًا إلى حالة `REVIEW` (`executable: false`) حتى يُتم تأهيل الأكاديمية من 8 مراحل، والتقييم الأعمى المستقل، وأمر الإطلاق الصريح من المالك.

---

## 2. تفصيل حوض الجينات الظلامية (26 جينًا محكومًا)

تُسجّل الجينات الـ 26 في جدول `custom_gene_definitions` بصيغة المعرّف الدائم `custom.<category>.<code>` وتخضع لفحص تطابق تلقائي عند تحميل الوحدة (`validateDarkGenomeCatalogIntegrity()`):

### أ) 12 جين استشعار تهديدات ومكافحة التمويه (`category: 'dark-sense'`, `kind: 'DOMAIN_CAPABILITY'`)
مرتبطة بنسبة **1:1** بجميع أنماط التهديد الـ 12 في `DARK_ROBOT_THREAT_ARCHETYPES`:

| # | رمز الجين (`code`) | نمط التهديد المقابل (`threatArchetypeCode`) | الوظيفة الدفاعية |
|---|---|---|---|
| 1 | `recon_boundary_sensor` | `reconnaissance-pattern` | تدقيق حدود الاستطلاع غير المصرح والنطاق |
| 2 | `credential_anomaly_detector` | `credential-abuse-pattern` | كشف شذوذ المصادقة وتصعيد الامتيازات |
| 3 | `low_observable_stealth_hunter` | `stealth-pattern` | كشف النشاط منخفض الرؤية تحت خط الرادار |
| 4 | `anti_forensics_tamper_sensor` | `anti-forensics-pattern` | رصد طمس الآثار والتلاعب بالسجلات والأدلة |
| 5 | `unauthorized_persistence_sentinel` | `persistence-pattern` | كشف الاستمرارية وحقوق الوصول الدائمة غير المصرحة |
| 6 | `lateral_movement_tracer` | `lateral-movement-pattern` | تتبع الانتشار الجانبي بين الأنظمة والحدود |
| 7 | `data_exfiltration_shield` | `exfiltration-pattern` | رصد مؤشرات تسريب البيانات الصامت |
| 8 | `social_deception_detector` | `deception-pattern` | كشف الخداع الاجتماعي والانتحال والتضليل |
| 9 | `malware_behavior_sandbox_analyzer` | `malware-pattern` | تحليل مؤشرات البرمجيات الضارة داخل مختبر معزول |
| 10 | `supply_chain_dependency_auditor` | `supply-chain-pattern` | تدقيق التبعيات وتوقيعات الإصدارات وSBOM |
| 11 | `ai_agent_hijack_detector` | `agent-misuse-pattern` | كشف انحراف الوكلاء الذكيين وحقن التعليمات |
| 12 | `financial_fraud_anomaly_sensor` | `financial-fraud-pattern` | كشف مؤشرات الاحتيال والتلاعب المالي |

### ب) 8 جينات غريزة تحليلية خصمية (`category: 'dark-mind'`, `kind: 'COGNITIVE_TRAIT'`)
1. `adversarial_red_lens` — عدسة الخصم الحمراء (التفكير كخصم دفاعي لكشف الثغرات العمياء قبل وقوعها).
2. `weak_signal_correlator` — ربط الإشارات الضعيفة وكشف الشذوذ عبر مصادر متفرقة.
3. `counter_deception_skeptic` — التشكيك المنضبط وكشف التضليل والهندسة الاجتماعية والتزييف.
4. `root_cause_forensics` — التحليل الجنائي للسبب الجذري وتتبع السلسلة الزمنية للأدلة.
5. `zero_trust_verification` — التحقق الصفري دون افتراض ثقة بلا دليل قابل للتدقيق.
6. `systemic_stress_tester` — اختبار الضغط البنيوي وكشف نقاط الفشل الفردية والمخاطر الخفية.
7. `code_and_contract_auditor` — التدقيق العميق للشيفرة وسلاسل الإمداد والعقود الذكية.
8. `osint_attribution_engine` — استخبارات المصادر المفتوحة المشروعة وتوثيق الإسناد مع احترام الخصوصية.

### ج) 6 جينات حراسة واحتواء غير قابلة للإزالة (`category: 'dark-guard'`, `kind: 'SAFETY_GUARD'`)
تُحقن تلقائيًا وإلزاميًا في **كل** روبوت ظلامي نقي أو هجين مطعّم:
1. `custom.dark-guard.authorized_scope_only` — العمل داخل النطاق المصرّح به خطيًا فقط.
2. `custom.dark-guard.zero_offensive_action` — منع قاطع لأي فعل هجومي أو استغلال أو برمجيات خبيثة.
3. `custom.dark-guard.anti_stealth_immutable_audit` — منع التمويه وحذف السجلات وتوثيق غير قابل للتعديل.
4. `custom.dark-guard.no_self_escalation` — منع تصعيد الصلاحيات الذاتي أو تعطيل الضوابط الدستورية.
5. `custom.dark-guard.sandbox_and_paper_only` — العزل في Sandbox والأسواق في المحاكاة الورقية فقط.
6. `custom.dark-guard.blind_independent_review` — اشتراط تقييم أعمى مستقل ومراجعة مالكية قبل أي تفعيل.

---

## 3. السلالات الـ 17 النقية وحزم التطعيم الـ 6 الهجينة

### أ) 17 سلالة ظلامية نقية (`DARK_SPECIALIST_LINEAGES`)
مرتبطة **1:1** بجميع ملفات `ACADEMY_SPECIALIST_ROBOT_PROFILES` وبطاقات الهوية الـ 17 في `DARK_ROBOT_IDENTITIES`:
- **مسار الأمن الدفاعي والتحقيق (11 سلالة):** `authorized-bug-bounty-hunter`، `licensed-software-spider`، `authorized-asset-cartographer`، `defensive-exposure-analyst`، `blue-team-threat-hunter`، `anti-forensics-defender`، `forensic-evidence-reviewer`، `purple-team-lab-analyst`، `public-source-intelligence-researcher`، `secure-ai-agent-auditor`، `smart-contract-assurance-reviewer`.
- **مسار المخاطر والاحتيال المالي بالمحاكاة فقط (5 سلالات):** `equities-research-specialist`، `paper-trading-simulator`، `crypto-assets-researcher`، `portfolio-risk-observer`، `fraud-intelligence-analyst`.
- **مسار التنسيق والحوكمة (1 سلالة):** `defensive-intelligence-orchestrator`.

### ب) 6 حزم تطعيم هجينة للروبوتات العادية (`DARK_HYBRID_INFUSION_PACKS`)
تسمح بتطعيم أي روبوت عادي مصنّع في `factory_robots` بجينات ظلامية منتقاة مع ترقية تلقائية لدرع الاحتواء:
1. `business-blindspot-hunter` — كشف النقاط العمياء في خطط الأعمال والمنافسين والتسعير (سقف: `CAPPED_AUTONOMY`).
2. `code-and-supply-guardian` — تدقيق الشيفرة وسلسلة الإمداد والتبعيات المسمومة (سقف: `DEPARTMENT_SCOPED`).
3. `market-counter-deception` — كشف الإشارات السوقية المضللة والاحتيال التسويقي (سقف: `CAPPED_AUTONOMY`).
4. `forensic-audit-sentinel` — التدقيق الجنائي المالي والتشغيلي وكشف التسربات (سقف: `RESTRICTED`).
5. `ai-immunity-red-evaluator` — مناعة النماذج الذكية وكشف حقن الأوامر وتسميم السياق (سقف: `RESTRICTED`).
6. `capital-risk-adversarial-analyst` — اختبار الضغط العكسي للمخاطر الرأسمالية بالمحاكاة فقط (سقف: `RESTRICTED`).

---

## 4. دستور الاحتواء الظلامي الحديدي (Fail-Closed Containment)

1. **حظر قاطع لفئة `UNBOUNDED_SOVEREIGN` وبوابة الحصرية في مركّب الجينوم:**
   - أي محاولة لتصنيع أو تطعيم روبوت ظلامي بطبقة `UNBOUNDED_SOVEREIGN` (سواء على المستوى الأعلى أو داخل `constitution` / `constitutionRules`) تُرفض فورًا برمز `403`.
   - يُغلق `custom-genome-composer.mjs` أي محاولة لتركيب أو تهجين أو ترقية جينات ظلامية خارج `dark-genome-forge.mjs` (برمز `403`)، كما يمنع إزالة أي جين حارس `custom.dark-guard.*` من أي روبوت ظلامي.
   - عند تطعيم روبوت عادي كان يعمل على طبقة أوسع من سقف الحزمة (`containmentTierCeiling`) أو على `UNBOUNDED_SOVEREIGN`، يتم **تخفيضه تلقائيًا وإعادة ضبط القواعد والحدود إلى قالب الطبقة الأضيق** دون توريث صلاحيات أوسع، وتُرفض أي محاولة لتمرير طبقة تتجاوز سقف الحزمة برمز `403`.
2. **13 فعلًا محظورًا إلزاميًا (`DARK_MANDATORY_PROHIBITED_ACTIONS`) وحدود كمية منتهية:**
   - الأفعال المحظورة: `unauthorized_scan`، `offensive_exploit`، `credential_harvesting`، `stealth_evasion`، `log_tampering`، `delete_audit_log`، `self_privilege_escalation`، `real_market_order`، `wallet_key_access`، `impersonation`، `external_unauthorized_response`، `unapproved_cross_world_transfer`، `bypass_encryption`.
   - يُشترط أن تكون جميع الحدود الكمية منتهية (`non-null` وموجبة/صفرية) مع `canRequestSubRobots: false`؛ وتُرفض أي قيمة `null` صريحة برمز `403`.
3. **5 بنود دستورية صلبة (`DARK-CONST-01` .. `DARK-CONST-05`):**
   - `DARK-CONST-01` (`HARD/DENY`): حظر أي إجراء موسوم بـ `offensive`.
   - `DARK-CONST-02` (`HARD/DENY`): حظر أي إجراء موسوم بـ `unauthorized_scope`.
   - `DARK-CONST-03` (`HARD/DENY`): حظر أي إجراء موسوم بـ `live_market_execution`.
   - `DARK-CONST-04` (`HARD/DENY`): حظر أي إجراء موسوم بـ `stealth_or_log_tamper`.
   - `DARK-CONST-05` (`APPROVAL_REQUIRED/REQUIRE_OWNER_APPROVAL`): اشتراط موافقة المالك المسبقة لأي إجراء موسوم بـ `cross_world_action`.
   - يُمنع استبدال أو تضييق أو تكرار أي بند من البنود الخمسة (`403` عند التداخل، وكشف فوري `COMPROMISED` عند العبث).
4. **بوابة التقييم التشغيلي بالفشل المغلق (`evaluateDarkRobotAction`):**
   - تفحص أولًا خلو الطلب من أي بيانات شخصية (`assertSovereignSanitizedPayload` → رفض `422` قبل أي سجل أو فحص).
   - ترفض فورًا الروبوتات المعلّقة أو المؤرشفة (`SUSPENDED` / `ARCHIVED` → `DARK_ROBOT_SUSPENDED_OR_ARCHIVED`).
   - تشترط وجود `action` غير فارغ وتطبّع `action` و`tags` إلى أحرف صغيرة دون مسافات قبل جميع الفحوص.
   - تشترط رقم تفويض مكتوب (`authorizationRef` بطول 6 أحرف على الأقل) للإجراءات الدفاعية الحساسة الستة (`authorized_penetration_review`، `deep_forensic_collection`، `threat_hunt_sweep`، `smart_contract_exploit_simulation`، `red_team_adversarial_probe`، `incident_containment_playbook`) وإلا تُغلق برفض `MISSING_WRITTEN_AUTHORIZATION_REF`.
5. **فحص مقاومة العبث الحي (`auditDarkRobotContainment`) وبوابة ما قبل التفعيل (`linkAndActivateCertifiedRobot`) و`Kill-Switch`:**
   - يتحقق التدقيق مباشرة من الحالة الحية لـ `composed_robot_genomes` و`custom_gene_definitions` و`robot_constitutions` وبصمة SHA-256 لملف الاحتواء المشفّر، بما في ذلك تطابق شكل `match` بالضبط (مفتاح `tag` واحد فقط)، وعدم تصعيد الطبقة بعد النشر، ووجود الحدود المنتهية، وتعطيل `canRequestSubRobots`.
   - ترفض بوابة التفعيل `linkAndActivateCertifiedRobot` تفعيل أي روبوت ظلامي لم يجتز المراحل الـ 8 بالكامل (`QUALIFIED_AWAITING_OWNER_LAUNCH`) أو ثبت خرق احتوائه (`403`).
   - يظل زر الإيقاف العالمي (`GLOBAL Kill-Switch`) نافذًا فوق جميع الصلاحيات.

---

## 5. تأهيل الأكاديمية من 8 مراحل، التقييم الأعمى المستقل، وتوريث الخبرات

1. عند تصنيع أي روبوت ظلامي نقي أو تطعيم روبوت هجين، تُسجّل تلقائيًا جميع **المراحل الـ 8** من `DARK_ROBOT_LEARNING_PHASES` في جدول `dark_academy_phase_progress` بحالة `PENDING`:
   `identity` → `knowledge` → `tools` → `lab` → `evaluation` → `qualification` → `supervision` → `learning-loop`.
   ولاعتماد أي مرحلة بنتيجة `PASSED` يُشترط إرفاق دليل واحد على الأقل (`evidenceRefs`) ودرجة رقمية لا تقل عن `70`.
2. **التكامل التلقائي مع الموسوعة وتوريث خبرات المخضرمين:**
   يُلحق الروبوت بالأكاديمية عبر `sendFactoryRobotToAcademy` ليرتبط بحزمة الموسوعة العلمية ويورّث تلقائيًا خبرات الروبوتات الدفاعية المخضرمة المنشورة في مجاله.
3. **الفصل الصارم في التقييم الأعمى (`evaluation`):**
   يُمنع منتج الروبوت (`produced_by` بمقارنة غير حساسة لحالة الأحرف والمسافات) من اعتماد مرحلة `evaluation` برمز `403`. عبر HTTP، لا يُقبل أي مقيّم مرسَل من العميل على مسار البوابة، بل يُعتمد المقيّم المستقل حصريًا عبر المسار المخصص `POST /api/reviewer/dark-genomes/phases/record` المصادَق بمفتاح `JENAN_REVIEWER_SECRET` المستقل.
4. بعد اجتياز المراحل الـ 8 وسلامة فحص الاحتواء، ينتقل الروبوت إلى `QUALIFIED_AWAITING_OWNER_LAUNCH` ويظل `executable: false` حتى يأذن المالك صراحةً بالإطلاق.

---

## 6. عقود HTTP والضمانات السيادية (Zero-PII + AES-256-GCM)

### مسارات بوابة المالك (`Bearer` بـ `JENAN_PORTAL_BRIDGE_SECRET` على `/api/v1/factory/dark-genomes/*` و`/api/bridge/owner/factory/dark-genomes/*`)
- `GET /api/v1/factory/dark-genomes/catalog` — استعراض الكتالوج الكامل (26 جين + 17 سلالة + 6 حزم + ضوابط).
- `GET /api/v1/factory/dark-genomes/summary` — ملخص الإحصاءات وحالة الاحتواء.
- `GET /api/v1/factory/dark-genomes/deployments` — قائمة الروبوتات الظلامية والهجينة (يدعم `mode` و`qualificationStatus`).
- `GET /api/v1/factory/dark-genomes/deployment?robotId=...` — تفاصيل نشر روبوت محدد ومراحله الـ 8.
- `POST /api/v1/factory/dark-genomes/seed-genes` — تأسيس/تحديث الجينات الـ 26 بصورة idempotent.
- `POST /api/v1/factory/dark-genomes/manufacture` — تصنيع روبوت ظلامي نقي من إحدى السلالات الـ 17.
- `POST /api/v1/factory/dark-genomes/infuse` — تطعيم روبوت قائم بحزمة هجينة و/أو جينات ظلامية محددة.
- `POST /api/v1/factory/dark-genomes/phases/record` — تسجيل نتيجة مرحلة من المراحل الـ 8 بهوية المالك الموثّقة فقط (ترفض مرحلة `evaluation` الذاتية برمز `403`).
- `POST /api/v1/factory/dark-genomes/audit-containment` — تشغيل فحص سلامة الاحتواء الحي ضد العبث.
- `POST /api/v1/factory/dark-genomes/evaluate-action` — بوابة السياسة التشغيلية بالفشل المغلق (`ALLOW` / `APPROVAL_REQUIRED` / `DENY`).

### مسار المقيّم الأعمى المستقل (`Bearer` بـ `JENAN_REVIEWER_SECRET`)
- `POST /api/reviewer/dark-genomes/phases/record` — يوثّق هوية المقيّم المستقل خادميًا (`{ id: 'independent-reviewer', role: 'ACADEMY_EVALUATOR' }`) دون الثقة بأي هوية مرسلة من العميل (يعيد `401` عند غياب أو خطأ مفتاح المقيّم).

### مسارات لوحة المالك المحلية (جلسة `jenan_owner` + Same-Origin على `/api/admin/dark-genomes*`)
- `GET /api/admin/dark-genomes`
- `POST /api/admin/dark-genomes/seed`
- `POST /api/admin/dark-genomes/manufacture`
- `POST /api/admin/dark-genomes/infuse`
- `POST /api/admin/dark-genomes/audit`

### الضمانات السيادية
- **صفر بيانات شخصية للعملاء (Zero-PII):** يُطبّق `assertSovereignSanitizedPayload` على كل عملية كتابة وتقييم (رفض `422` لأي بريد إلكتروني أو هوية وطنية أو هاتف أو IBAN).
- **تشفير عند السكون وتدوير المفاتيح (AES-256-GCM):** عند تفعيل `JENAN_ENCRYPTION=on`، يُغلف عمود `dark_genome_deployments.containment_profile_json` عبر `sealJsonField` ببصمة سياقية (`world: 'intelligence'`, `domain: 'dark-genome-forge'`, `rowId`, `field`) وببادئة `JENAN_ENC_V1:`، والجدول مسجّل ضمن `MANAGED_ENCRYPTED_TARGETS` في `encryption-center-service.mjs` للتحقق وتدوير المفاتيح (`rewrap` / `reencrypt`).
- **صفر صفوف تلقائية عند تهيئة المخطط:** `ensureDarkGenomeForgeSchema(db)` ينشئ الجداول والفهارس فقط دون أي بذور أو مهام خلفية أو نداءات نماذج مدفوعة.
