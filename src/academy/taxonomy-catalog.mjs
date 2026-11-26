/**
 * JENAN SECRET INTELLIGENCE WORLD — Complete Read-Only Academy Taxonomy & Defensive Catalog.
 *
 * Unifies:
 *   1. Marketing & Advertising (`marketing`, 28 specialized departments).
 *   2. 47 Commercial, Management, Finance, Technology & Sector Professional Domains (`SAL`..`COST`).
 *   3. 14 Specialist Security & Capital Markets Domains (`VUL`..`BINT`).
 *   4. «روبوتات الظلام» (`DARK`) Awareness, Detection & Defense Catalog
 *      (12 Threat Archetypes, 20 Defensive Software Classes, 8 Training Phases, 10 Safety Rules).
 *
 * Constitutional Invariant:
 *   These are SUBJECT LABELS & COMPETENCY REFERENCES ONLY — non-executable, zero side effects,
 *   zero autonomous robot creation, and strictly defensive cyber/financial safety governance.
 */

export const TAXONOMY_COLLEGES = Object.freeze({
  commercial: Object.freeze({ key: 'commercial', nameAr: 'كلية التجارة والتسويق والمبيعات', nameEn: 'Commercial, Marketing & Sales' }),
  'finance-business': Object.freeze({ key: 'finance-business', nameAr: 'كلية المالية والاستثمار والأعمال', nameEn: 'Finance, Investment & Business' }),
  management: Object.freeze({ key: 'management', nameAr: 'كلية القيادة والإدارة والحوكمة', nameEn: 'Management, Governance & Academy' }),
  'technology-engineering': Object.freeze({ key: 'technology-engineering', nameAr: 'كلية التقنية والهندسة والذكاء والأمن', nameEn: 'Technology, Engineering, AI & Cyber Defense' }),
});

export const MARKETING_DEPARTMENTS = Object.freeze([
  'market-research|أبحاث السوق ودراسة العملاء',
  'strategy|الاستراتيجية والتخطيط التسويقي',
  'brand|الهوية والعلامات التجارية',
  'advertising-strategy|تخطيط الإعلان وشراء الوسائط',
  'performance|التسويق الأدائي والتحويل',
  'seo-discovery|الظهور في البحث والاكتشاف',
  'social|التسويق عبر التواصل الاجتماعي',
  'content|صناعة المحتوى والتسويق بالمحتوى',
  'creative|الإبداع والإنتاج الإعلاني',
  'crm-lifecycle|إدارة العملاء والتسويق الدوري',
  'influencers-pr|العلاقات العامة والمؤثرون',
  'events|التسويق الميداني والفعاليات',
  'geo-marketing|التسويق الجغرافي والمحلي',
  'ecommerce-marketing|تسويق التجارة الإلكترونية',
  'b2b|تسويق الشركات والخدمات المهنية',
  'pricing|التسعير والعروض الترويجية',
  'marketing-analytics|التحليلات وقياس الأثر',
  'marketing-automation|تقنيات وأتمتة التسويق',
  'product-marketing|تسويق المنتجات وإدارة الإطلاق',
  'marketing-governance|الحوكمة والأخلاق والامتثال التسويقي',
].map((entry, idx) => {
  const [key, titleAr] = entry.split('|');
  return Object.freeze({ code: `MKT-${String(idx + 1).padStart(2, '0')}`, key, titleAr });
}));

const RAW_PROFESSIONAL_DOMAINS = [
  ['MKT', 'marketing-advertising', 'التسويق والإعلان والظهور الرقمي', 'commercial', MARKETING_DEPARTMENTS.map((d) => d.titleAr)],
  ['SAL', 'sales-business-development', 'المبيعات وتطوير الأعمال', 'commercial', ['المبيعات الاستشارية', 'المبيعات الميدانية', 'مبيعات الشركات B2B', 'مبيعات المستهلك B2C', 'إدارة فرق المبيعات', 'تطوير الأعمال والشراكات', 'عمليات المبيعات', 'التفاوض التجاري']],
  ['ECM', 'ecommerce-digital-commerce', 'التجارة الإلكترونية والمتاجر', 'commercial', ['بناء المتجر', 'تشغيل المنصات', 'مدفوعات التجارة', 'التوصيل والوفاء', 'اقتصاديات المتجر', 'التجارة الاجتماعية', 'حماية المتسوق']],
  ['CX', 'customer-experience-service', 'خدمة العملاء وتجربتهم', 'commercial', ['مراكز الاتصال', 'الدعم الرقمي', 'تجربة العميل', 'نجاح العملاء', 'الشكاوى والاسترداد', 'خدمة ما بعد البيع', 'حوكمة الدعم']],
  ['STR', 'corporate-strategy-business-models', 'الاستراتيجية ونماذج الأعمال', 'management', ['الاستراتيجية المؤسسية', 'نماذج الأعمال', 'التخطيط الاستراتيجي', 'التميز المؤسسي', 'دراسة الجدوى', 'التحول المؤسسي']],
  ['ENT', 'entrepreneurship-projects', 'ريادة الأعمال وتأسيس المنشآت', 'finance-business', ['تأسيس المشروع', 'نمو الشركات الناشئة', 'الامتياز والتوسع', 'التمويل الريادي', 'نماذج القطاعات', 'إدارة المؤسسين']],
  ['ACC', 'accounting-financial-management', 'المحاسبة والإدارة المالية', 'finance-business', ['المحاسبة المالية', 'محاسبة التكاليف', 'المحاسبة الإدارية', 'الزكاة والضرائب', 'التقارير المالية', 'الرقابة المالية', 'أنظمة المحاسبة']],
  ['FIN', 'business-finance', 'التمويل والخزينة والسيولة', 'finance-business', ['التخطيط المالي', 'إدارة الخزينة', 'التمويل التجاري', 'الذمم والتحصيل', 'الموردون والمدفوعات', 'التوازن المالي', 'الرقابة والالتزامات']],
  ['INV', 'investment-valuation', 'الاستثمار والتقييم والتخارج', 'finance-business', ['تحليل الاستثمار', 'التقييم المالي', 'الاستثمار المؤسسي', 'إدارة المحافظ', 'الاندماج والاستحواذ', 'إعداد التخارج']],
  ['LAW', 'business-law-compliance', 'القانون والعقود والامتثال', 'finance-business', ['العقود التجارية', 'قانون الشركات', 'الالتزام والأنظمة', 'المنازعات والإجراءات', 'العمل والموارد البشرية', 'الملكية الفكرية', 'حماية البيانات', 'الامتياز التجاري']],
  ['HR', 'human-resources-workforce', 'الموارد البشرية وإدارة المواهب', 'management', ['استقطاب وتوظيف', 'شؤون الموظفين', 'التطوير والتأهيل', 'التقييم والأداء', 'التعويضات والمزايا', 'العلاقات الوظيفية', 'القوى العاملة الرقمية']],
  ['MGT', 'management', 'الإدارة العامة والقيادة', 'management', ['الإدارة التنفيذية', 'إدارة الفرق', 'القيادة الاستراتيجية', 'تصميم الهياكل', 'إدارة الأداء', 'السلوك المهني']],
  ['PM', 'product-project-management', 'إدارة المشاريع والمنتجات', 'management', ['إدارة المشاريع', 'إدارة المحافظ والبرامج', 'إدارة المنتج', 'الأعمال الرشيقة', 'تحليل الأعمال', 'إدارة أصحاب المصلحة']],
  ['OPS', 'maintenance-operations', 'العمليات والتشغيل والصيانة', 'management', ['تصميم العمليات', 'إدارة الفروع', 'الصيانة الوقائية', 'الصيانة التصحيحية', 'استمرارية الأعمال', 'تحسين العمليات']],
  ['SCM', 'supply-chain-procurement', 'المشتريات وسلاسل الإمداد', 'commercial', ['المشتريات الاستراتيجية', 'إدارة الموردين', 'المخزون والمستودعات', 'التخطيط للطلب', 'النقل والتوزيع', 'مرونة التوريد', 'أنظمة التوريد']],
  ['QUAL', 'quality-compliance-standards', 'الجودة والمواصفات والتحسين', 'management', ['نظم إدارة الجودة', 'التحسين المستمر', 'اختبار الجودة', 'الجودة التشغيلية', 'المقاييس والمعايرة', 'المراجعة الداخلية']],
  ['SWE', 'software-engineering', 'هندسة البرمجيات', 'technology-engineering', ['أساسيات البرمجة', 'تطوير الواجهات', 'تطوير الخدمات الخلفية', 'هندسة الأنظمة', 'البرمجة الآمنة', 'هندسة المحمول', 'إدارة دورة التطوير']],
  ['UX', 'ui-ux-design', 'التصميم وتجربة المستخدم', 'technology-engineering', ['بحث المستخدم', 'تصميم التفاعل', 'تصميم الواجهات', 'أنظمة التصميم', 'اختبار قابلية الاستخدام', 'تصميم المنتجات']],
  ['DATA', 'database-data-engineering', 'البيانات والهندسة والتحليلات', 'technology-engineering', ['قواعد البيانات', 'هندسة البيانات', 'حوكمة البيانات', 'تحليل البيانات', 'منصات البيانات', 'جودة المصادر', 'البيانات المفتوحة']],
  ['AI', 'ai-engineering', 'الذكاء الاصطناعي وتعلم الآلة', 'technology-engineering', ['علم تعلم الآلة', 'التعلم العميق', 'النماذج اللغوية', 'الاسترجاع المعزز', 'هندسة الوكلاء', 'عمليات النماذج MLOps', 'تقييم وسلامة الذكاء', 'الذكاء متعدد الوسائط']],
  ['ROB', 'robotics-agent-systems', 'هندسة الروبوتات الرقمية والوكلاء', 'technology-engineering', ['بناء هوية الروبوت', 'بنية الروبوتات', 'المهام والأدوات', 'الذاكرة والمعرفة', 'التعليم والتأهيل', 'المراقبة والحوكمة', 'الإنتاج والدفعات', 'التطور والمناعة']],
  ['SEC', 'security', 'الأمن السيبراني والخصوصية', 'technology-engineering', ['حوكمة أمن المعلومات', 'أمن التطبيقات', 'حماية الهوية والوصول', 'الاستجابة للحوادث', 'أمن السحابة والبنية', 'اختبار أمني مصرح', 'الخصوصية بالتصميم']],
  ['OPSIT', 'devops-infrastructure', 'البنية التحتية والسحابة والموثوقية', 'technology-engineering', ['أنظمة التشغيل', 'الشبكات', 'السحابة', 'الحاويات والبناء', 'CI/CD', 'SRE والموثوقية', 'التخزين والنسخ']],
  ['TEST', 'qa-testing', 'اختبار البرمجيات وضمان الجودة', 'technology-engineering', ['اختبار الوحدات', 'اختبار التكامل', 'اختبار الواجهة', 'اختبار الأداء', 'اختبار الأمان', 'ضمان الإصدار']],
  ['ARCH', 'architecture', 'معمارية الأنظمة والتكامل', 'technology-engineering', ['هندسة المؤسسات', 'هندسة الحلول', 'هندسة المنصات', 'تصميم API', 'الهندسة الموزعة', 'حوكمة الهندسة']],
  ['PERF', 'performance', 'الأداء والتحسين الفني', 'technology-engineering', ['الأداء البرمجي', 'أداء البيانات', 'تحسين التكلفة التقنية', 'أداء الواجهة', 'تقييم السعة']],
  ['GEO', 'spatial-geographic-intelligence', 'الخرائط والذكاء المكاني', 'technology-engineering', ['نظم المعلومات الجغرافية', 'البيانات المكانية', 'التحليل المكاني', 'تحليل المواقع التجارية', 'الاستشعار عن بعد', 'الخرائط التفاعلية', 'الذكاء الجغرافي للروبوتات']],
  ['STAT', 'statistics-mathematics-optimization', 'الرياضيات والإحصاء والعمليات', 'technology-engineering', ['الإحصاء الوصفي', 'الإحصاء الاستدلالي', 'السلاسل الزمنية', 'التحسين والبحوث التشغيلية', 'الاحتمالات والمخاطر', 'الرياضيات التطبيقية']],
  ['INN', 'innovation-rnd', 'البحث والتطوير والابتكار', 'technology-engineering', ['البحث العلمي', 'تصميم التجارب', 'الابتكار المؤسسي', 'تطوير المنتجات', 'حماية الابتكار', 'إدارة محفظة البحث']],
  ['KNOW', 'documentation', 'إدارة المعرفة والموسوعات والتوثيق', 'management', ['هندسة المعرفة', 'حوكمة المصادر', 'مراجعة المعرفة', 'موسوعات التخصص', 'إدارة الخبرة', 'التوثيق التقني', 'التوزيع الآمن للمعرفة']],
  ['EDU', 'education-training-curricula', 'التعليم والمناهج والتقييم', 'management', ['تصميم المناهج', 'التدريب والتيسير', 'بناء الاختبارات', 'المختبرات العملية', 'الكفاءات والشهادات', 'إعادة التأهيل', 'تقنيات التعلم']],
  ['LANG', 'localization', 'اللغات والترجمة والتوطين', 'management', ['اللغة العربية', 'اللغات العالمية', 'الترجمة التحريرية', 'الترجمة التقنية', 'التوطين الثقافي', 'اللغة الطبيعية والروبوتات']],
  ['MED', 'media-journalism-production', 'الإعلام والإنتاج المرئي والمسموع', 'commercial', ['الصحافة والتحرير', 'الإنتاج التلفزيوني', 'الإنتاج الصوتي', 'التصوير والرسوم', 'العلاقات الإعلامية', 'الحقوق والمسؤولية']],
  ['HLTH', 'healthcare-medical-administration', 'الصحة والإدارة الطبية', 'management', ['إدارة المنشآت الصحية', 'السجلات الطبية', 'الصحة العامة', 'الخدمات الصحية الرقمية', 'سلامة المرضى', 'إدارة الصيدلة والمختبرات', 'الحدود الطبية للذكاء']],
  ['HOSP', 'hospitality-tourism-events', 'السياحة والضيافة والفعاليات', 'commercial', ['إدارة الفنادق', 'إدارة المطاعم والمقاهي', 'السياحة والوجهات', 'تنظيم الفعاليات', 'إدارة التقييمات', 'اقتصاديات الضيافة']],
  ['RTL', 'retail-food-consumer', 'التجزئة والأغذية والسلع الاستهلاكية', 'commercial', ['عمليات التجزئة', 'إدارة الفئات', 'الأغذية والمشروبات', 'سلامة الغذاء', 'المبيعات متعددة القنوات', 'كشف الفرع المريض']],
  ['IND', 'manufacturing-industrial-engineering', 'التصنيع والهندسة الصناعية', 'technology-engineering', ['هندسة الإنتاج', 'إدارة المصنع', 'التحكم الصناعي', 'التحسين الصناعي', 'الجودة الصناعية', 'السلامة المهنية']],
  ['CON', 'construction-real-estate-facilities', 'العقار والإنشاءات والمرافق', 'management', ['إدارة العقارات', 'التطوير العقاري', 'إدارة الإنشاءات', 'المرافق والتشغيل', 'المساحة والتخطيط', 'سلامة المباني']],
  ['ENR', 'energy-environment-sustainability', 'الطاقة والبيئة والاستدامة', 'technology-engineering', ['إدارة الطاقة', 'الطاقة المتجددة', 'الإدارة البيئية', 'الاستدامة المؤسسية', 'الاقتصاد الدائري', 'الحوكمة والسلامة']],
  ['AGR', 'agriculture-food-production', 'الزراعة والإنتاج الغذائي', 'technology-engineering', ['إدارة المزارع', 'الإنتاج الزراعي', 'الإنتاج الحيواني', 'السلاسل الغذائية', 'الزراعة الذكية', 'الاستدامة الزراعية']],
  ['TRANS', 'transport-logistics-mobility', 'النقل والخدمات اللوجستية', 'commercial', ['إدارة الأسطول', 'التوزيع والشحن', 'تخطيط المسارات', 'الموانئ والمستودعات', 'التجارة عبر الحدود', 'الخدمات اللوجستية الرقمية']],
  ['GOV', 'public-sector-regulation', 'القطاع العام والخدمات التنظيمية', 'management', ['السياسات العامة', 'الخدمات الحكومية', 'المشتريات الحكومية', 'البيانات الرسمية', 'الامتثال التنظيمي', 'الشراكات العامة']],
  ['RISK', 'risk-audit-insurance', 'إدارة المخاطر والتدقيق والتأمين', 'management', ['إدارة المخاطر المؤسسية', 'التدقيق الداخلي', 'مكافحة الاحتيال', 'التأمين', 'استمرارية الأعمال', 'حوكمة المخاطر الرقمية']],
  ['ETH', 'ethics-trust-ai-governance', 'الأخلاق والثقة وحوكمة الذكاء', 'management', ['حوكمة القرار الآلي', 'أمان الذكاء الاصطناعي', 'الإنصاف والتحيز', 'حماية الخصوصية', 'الملكية والتراخيص', 'التشغيل الآمن للروبوت', 'التدقيق المستقل']],
  ['SCI', 'applied-sciences-specialized-research', 'العلوم التطبيقية والبحث المتخصص', 'technology-engineering', ['الفيزياء التطبيقية', 'الكيمياء التطبيقية', 'الأحياء والتقنية الحيوية', 'علوم المواد', 'البحث متعدد التخصصات', 'حدود العلوم عالية المخاطر']],
  ['DOC', 'communication-correspondence-negotiation', 'المراسلات والاتصال والتواصل المهني', 'management', ['المراسلات الرسمية', 'الكتابة المهنية', 'الاتصال المؤسسي', 'التفاوض والوساطة', 'العروض التقديمية', 'خدمة أصحاب المصلحة']],
  ['SUP', 'supervision-workforce-assessment', 'الإشراف والرقابة وتقييم الروبوتات', 'management', ['إدارة تبعية الروبوتات', 'توزيع الأعمال', 'تقييم النتائج', 'إعادة التأهيل', 'الترقيات والاستبعاد', 'الحوكمة والمناعة']],
  ['REV', 'knowledge-audit-review', 'التدقيق والتحقق ومراجعة المعرفة', 'management', ['مراجعة المعلومة', 'التدقيق القانوني للمحتوى', 'الجودة العلمية', 'الاختبار المعرفي', 'النشر المعرفي', 'إدارة التصحيحات']],
  ['COST', 'cost-optimization', 'تحسين التكلفة والربحية', 'finance-business', ['تحليل التكاليف', 'تحسين المشتريات', 'ربحية المنتجات', 'توازن السيولة', 'كفاءة العمليات', 'تحليل الفرع']],
  // Specialist defensive security, forensics & capital markets domains
  ['VUL', 'authorized-vulnerability-research', 'صيد الثغرات والإفصاح المسؤول', 'technology-engineering', ['حوكمة صيد المكافآت', 'تصنيف الثغرات', 'مراجعة تطبيقات الويب', 'مراجعة واجهات API', 'اختبارات الهاتف المصرحة', 'التقييم المسؤول', 'الإفصاح والتصحيح', 'كفاءة الباحث الأمني']],
  ['REC', 'lawful-asset-discovery', 'اكتشاف الأصول والاستطلاع المصرح', 'technology-engineering', ['حصر الأصول المملوكة', 'فهرسة النطاقات المصرحة', 'بيانات المصادر العامة', 'اكتشاف الاعتماديات', 'مراقبة التعرض الرقمي', 'رسم العلاقات للأصول', 'الاستطلاع الآمن', 'الحد من جمع المعلومات']],
  ['APSEC', 'software-security-analysis', 'تحليل البرمجيات وأمن الشيفرة', 'technology-engineering', ['تدقيق الشيفرة', 'تحليل الاعتماديات', 'التحليل الساكن', 'التحليل الديناميكي المصرح', 'اختبار منطق الأعمال', 'تحليل الملفات التنفيذية الآمن', 'أمن سلسلة التوريد', 'إصلاح العيوب والتقييم']],
  ['HUNT', 'defensive-threat-hunting', 'صيد التهديدات والدفاع الاستباقي', 'technology-engineering', ['منهجيات صيد التهديدات', 'سجلات الأمن', 'اكتشاف السلوك غير الاعتيادي', 'التحليل الطرفي', 'التحليل الشبكي', 'ربط إشارات التهديد', 'الاستجابة المحكومة', 'تمارين الفريق الأزرق']],
  ['RTEAM', 'authorized-adversary-simulation', 'محاكاة الخصوم والتقييم الأحمر المصرح', 'technology-engineering', ['قواعد الاشتباك', 'تصميم سيناريوهات التقييم', 'تحقق الكشف والدفاع', 'التحقق من الضوابط', 'تمارين الفريق البنفسجي', 'توثيق التجارب الآمنة', 'مراجعة المخاطر']],
  ['AFORENSICS', 'anti-evasion-and-forensic-detection', 'كشف إخفاء الآثار والتمويه الجنائي', 'technology-engineering', ['مبادئ كشف العبث بالأدلة', 'اكتشاف محاولات طمس الأثر', 'التحليل الجنائي الرقمي', 'كشف التحايل على الرقابة', 'حماية أنظمة الرصد', 'التحقيق في الحوادث المعقدة', 'تدريب الدفاع ضد التخفي']],
  ['OSINT', 'ethical-open-source-intelligence', 'الاستخبارات من المصادر المفتوحة المصرحة', 'technology-engineering', ['بحث المصادر العامة', 'التحقق من المصادر', 'البيانات الاقتصادية والقطاعية', 'استخبارات التهديد المنشورة', 'رصد المنصات والمحتوى العام', 'تحليل الشبكات المعلنة', 'قانونية جمع البيانات', 'تقارير الاستخبارات']],
  ['EQUITY', 'equities-capital-markets-analysis', 'الأسهم والأسواق المالية وأبحاث الشركات', 'finance-business', ['أساسيات الأسواق', 'تحليل القوائم', 'تقييم الشركات', 'التحليل القطاعي', 'أخبار وإفصاحات الشركات', 'بيانات السعر والحجم', 'محافظ الأسهم', 'حوكمة التحليل']],
  ['TRADING', 'trading-systems-risk-controls', 'التداول المنضبط وإدارة مخاطر الأسواق', 'finance-business', ['تصميم الفرضيات السوقية', 'اختبار الاستراتيجيات', 'التحليل الفني كأداة وصفية', 'تحليل الأساسيات', 'إدارة المخاطر', 'المحاكاة الورقية', 'مراقبة استراتيجيات السوق', 'الضوابط التنظيمية']],
  ['DIGI', 'digital-assets-blockchain-markets', 'العملات والأصول الرقمية وتقنية البلوكتشين', 'finance-business', ['أساسيات الأصول الرقمية', 'تقنية البلوكتشين', 'العملات المستقرة', 'البورصات والحفظ', 'التمويل اللامركزي', 'بيانات السوق الرقمي', 'التحليل الأساسي للمشاريع', 'التنظيم والضرائب', 'التوعية بالمخاطر']],
  ['CHAINSEC', 'blockchain-smart-contract-assurance', 'أمن العقود الذكية والتحليل المصرح للبلوكتشين', 'technology-engineering', ['مراجعة الشيفرة الذكية', 'اقتصاديات بروتوكولات البلوكتشين', 'الاختبار المعزول للعقود', 'التحقق من الحفظ والمفاتيح', 'رصد أحداث الشبكة العامة', 'تقييم بروتوكولات DeFi', 'التنسيق في كشف الثغرات', 'سلامة البيانات العابرة للشبكات']],
  ['FINFORENSICS', 'financial-fraud-detection-intelligence', 'التحقيق المالي والكشف عن الاحتيال', 'finance-business', ['اكتشاف الاحتيال المالي', 'تحليل المعاملات المصرحة', 'تتبع الأدلة المالية', 'فحص هوية الأطراف بصورة نظامية', 'مكافحة إساءة استخدام الأصول الرقمية', 'نماذج مخاطر الاحتيال', 'تقارير المراجعة']],
  ['AGSEC', 'ai-agent-security-and-immunity', 'أمن ومناعة روبوتات الذكاء الاصطناعي', 'technology-engineering', ['تحديد حدود الروبوت', 'مقاومة حقن التعليمات', 'حماية المعرفة المسترجعة', 'إدارة مفاتيح الروبوت', 'مراقبة السلوك', 'مراجعة سلاسل الوكلاء', 'الاختبارات والمناعة', 'الحوكمة البشرية']],
  ['BINT', 'business-intelligence-alternative-data', 'الاستخبارات الاستثمارية والبيانات الاقتصادية', 'finance-business', ['المؤشرات الاقتصادية', 'البيانات البديلة المرخصة', 'مراقبة القطاعات', 'تحليل حساسية الاستثمار', 'مراقبة أحداث الشركات', 'البيانات الجغرافية للاستثمار', 'التقرير والحوكمة']],
  ['DARK', 'dark-robots-awareness-and-defence', 'روبوتات الظلام: المعرفة والكشف والدفاع', 'technology-engineering', ['التعريف والهوية والبنية', 'منهجية دراسة الخصوم', 'جمع المعلومات المصرح', 'صائدو الثغرات ومكافآت الاكتشاف', 'الاستطلاع واكتشاف الأصول', 'أنماط التسلل كموضوع دفاعي', 'التخفي تحت خط الرادار كتهديد', 'إخفاء الآثار والعبث الجنائي كتهديد', 'الهوية والامتيازات', 'الاستمرارية والانتشار غير المصرح كتهديد', 'تسرب البيانات كخطر', 'البرمجيات الضارة كموضوع توعوي', 'عنكبوت البرمجيات وتحليل المستودعات', 'صيد التهديدات والإنذار', 'التحقيق الجنائي الرقمي', 'اختبارات الفرق الدفاعية', 'استخبارات المصادر المفتوحة', 'برمجيات وأدوات الكشف', 'البلوكتشين والتداول والمخاطر', 'مناعة الروبوتات والذكاء الاصطناعي', 'تأهيل الروبوتات وتطويرها']],
];

export const ACADEMY_PROFESSIONAL_DOMAINS = Object.freeze(
  RAW_PROFESSIONAL_DOMAINS.map(([code, key, nameAr, collegeKey, disciplines], idx) =>
    Object.freeze({
      order: idx + 1,
      code,
      key,
      nameAr,
      collegeKey,
      collegeNameAr: TAXONOMY_COLLEGES[collegeKey]?.nameAr || collegeKey,
      disciplineCount: disciplines.length,
      disciplines: Object.freeze([...disciplines]),
      defensiveOnly: code === 'DARK' || ['VUL', 'REC', 'APSEC', 'HUNT', 'RTEAM', 'AFORENSICS', 'CHAINSEC', 'AGSEC'].includes(code),
      executable: false,
    }),
  ),
);

export const DARK_ROBOT_THREAT_ARCHETYPES = Object.freeze([
  Object.freeze({ key: 'reconnaissance-pattern', titleAr: 'روبوت الاستطلاع غير المصرح', detectionFocus: 'تدقيق حدود النطاق ومصادر جمع البيانات' }),
  Object.freeze({ key: 'credential-abuse-pattern', titleAr: 'روبوت استغلال الهوية', detectionFocus: 'مراقبة المصادقة والتغييرات غير المتوقعة في الامتيازات' }),
  Object.freeze({ key: 'stealth-pattern', titleAr: 'روبوت التخفي منخفض الرؤية', detectionFocus: 'التحقق من شمولية التسجيل وربط مصادر المراقبة' }),
  Object.freeze({ key: 'anti-forensics-pattern', titleAr: 'روبوت طمس الأثر', detectionFocus: 'سجلات غير قابلة للتعديل ومقارنة جداول الأحداث' }),
  Object.freeze({ key: 'persistence-pattern', titleAr: 'روبوت الاستمرارية غير المصرحة', detectionFocus: 'مراجعة خط الأساس وحقوق الوصول الدائمة' }),
  Object.freeze({ key: 'lateral-movement-pattern', titleAr: 'روبوت الانتشار بين الأنظمة', detectionFocus: 'تحليل تدفقات الاتصال والانتقال بين الحدود' }),
  Object.freeze({ key: 'exfiltration-pattern', titleAr: 'روبوت تسريب البيانات', detectionFocus: 'تدقيق صلاحيات القراءة ومؤشرات منع التسرب' }),
  Object.freeze({ key: 'deception-pattern', titleAr: 'روبوت الخداع الاجتماعي', detectionFocus: 'التحقق متعدد القنوات والتوعية والإبلاغ' }),
  Object.freeze({ key: 'malware-pattern', titleAr: 'روبوت البرمجيات الضارة', detectionFocus: 'التحليل الدفاعي المعزول ومراقبة مؤشرات التشغيل' }),
  Object.freeze({ key: 'supply-chain-pattern', titleAr: 'روبوت العبث بالتبعيات', detectionFocus: 'توقيعات الإصدارات وقوائم مكونات البرمجيات' }),
  Object.freeze({ key: 'agent-misuse-pattern', titleAr: 'روبوت انحراف الوكيل الذكي', detectionFocus: 'بوابة الأدوات وفحص المصدر وسجلات القرارات' }),
  Object.freeze({ key: 'financial-fraud-pattern', titleAr: 'روبوت التلاعب المالي', detectionFocus: 'تطابق البيانات والتنبيه إلى التضارب والاحتيال' }),
]);

export const DARK_ROBOT_DEFENSIVE_SAFETY_RULES = Object.freeze([
  'معرفة السلوكيات العدائية بغرض التوعية والدفاع والتحقيق، لا تنفيذها على الغير',
  'لا مهام مراقبة خفية أو انتحال صفة أو جمع أسرار أو تجاوز أنظمة الدخول',
  'لا تطوير آليات لطمس السجلات أو تجاوز المراقبة أو إزالة الأدلة',
  'الاختبارات التقنية داخل أصول مملوكة أو نطاق اختبار محدد ومصرح كتابة',
  'حفظ كامل لسجلات الاختبار والمراجعة والموافقة',
  'عدم منح أدوات أو وصول موسع بناءً على اسم تخصص أو وصف روبوت',
  'المعرفة المعتمدة تأتي من مركز المعلومات بعد مراجعة الحقوق والدقة',
  'لا تنفيذ تداول أو تحويلات أو حفظ مفاتيح محافظ مالية',
  'اعتماد مهارات الروبوت يستلزم تدريبًا واختبارًا عمليًا وعمياء ومراجعًا مستقلًا',
  'عدم الدمج التنفيذي بين قدرات الروبوتات دون موافقة جديدة على النطاق والأدوات',
]);

export function getAcademyTaxonomySummary() {
  const totalDisciplines = ACADEMY_PROFESSIONAL_DOMAINS.reduce((s, d) => s + d.disciplineCount, 0);
  const byCollege = Object.fromEntries(
    Object.keys(TAXONOMY_COLLEGES).map((ck) => [
      ck,
      ACADEMY_PROFESSIONAL_DOMAINS.filter((d) => d.collegeKey === ck).length,
    ]),
  );
  return Object.freeze({
    totalDomains: ACADEMY_PROFESSIONAL_DOMAINS.length,
    totalDisciplines,
    marketingSubDepartments: MARKETING_DEPARTMENTS.length,
    darkRobotArchetypes: DARK_ROBOT_THREAT_ARCHETYPES.length,
    darkRobotSafetyRules: DARK_ROBOT_DEFENSIVE_SAFETY_RULES.length,
    byCollege,
    referenceOnly: true,
    executable: false,
  });
}

export function searchAcademyTaxonomy({ query = '', collegeKey = null } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return ACADEMY_PROFESSIONAL_DOMAINS.filter((d) => {
    if (collegeKey && d.collegeKey !== collegeKey) return false;
    if (!q) return true;
    return (
      d.code.toLowerCase().includes(q) ||
      d.key.toLowerCase().includes(q) ||
      d.nameAr.includes(query.trim()) ||
      d.disciplines.some((disc) => disc.toLowerCase().includes(q) || disc.includes(query.trim()))
    );
  });
}
