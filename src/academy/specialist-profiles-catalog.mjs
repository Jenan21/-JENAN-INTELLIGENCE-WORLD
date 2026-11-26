/**
 * JENAN SECRET INTELLIGENCE WORLD — Complete 17 Specialist Robot Profiles,
 * Defensive Identity Cards, 20 Software Classes & 8 Learning Phases Catalog.
 *
 * Ported faithfully from Business World Cold Standby sources:
 *   - `lib/academy/taxonomy/specialist-robot-profiles.ts`
 *   - `lib/academy/taxonomy/dark-robot-identities.ts`
 *   - `lib/academy/taxonomy/dark-robots-awareness.ts`
 *
 * Design-only qualification & defensive awareness registry:
 *   - Creates ZERO robots on import, executes ZERO tools, performs ZERO scans/trading.
 *   - "Dark" is an internal defensive threat-intelligence & anti-evasion detection unit.
 */

export const SPECIALIST_RESEARCH_GATES = Object.freeze([
  'التوثيق الكامل للنطاق والمالك والإذن المكتوب قبل أي فحص',
  'العمل على أصول مملوكة أو مُصرح باختبارها أو بيانات مرخصة',
  'الاحتفاظ بسجل تدقيق غير قابل للتلاعب وحفظ الأدلة',
  'الامتناع عن جمع أسرار أو معلومات شخصية زائدة أو تجاوز التحكم في الوصول',
]);

export const SPECIALIST_FINANCE_GATES = Object.freeze([
  'فصل البحث والتحليل عن الأوامر المالية أو نصائح الاستثمار الشخصية',
  'التحقق من ترخيص مصدر السعر وحداثة البيانات والإفصاحات',
  'الاختبار الورقي فقط قبل أي تكامل مالي مستقل مصرح',
  'عدم تنفيذ صفقات أو تحويلات أو حفظ مفاتيح أصول رقمية',
]);

export const DARK_ROBOT_SOFTWARE_CATEGORIES = Object.freeze([
  Object.freeze({ key: 'siem', titleAr: 'منصات تجميع سجلات الأمن SIEM', purpose: 'ربط الأحداث وتحليل الإنذارات', access: 'قراءة سجلات أنظمة المؤسسة بموافقتها' }),
  Object.freeze({ key: 'edr', titleAr: 'أدوات رصد الأجهزة EDR', purpose: 'ملاحظة مؤشرات الجهاز الدفاعية', access: 'أجهزة تحت إدارة المالك' }),
  Object.freeze({ key: 'network-monitoring', titleAr: 'مراقبة الشبكة الدفاعية', purpose: 'تفسير تدفقات وأحداث الشبكات', access: 'شبكات مملوكة أو مختبرات' }),
  Object.freeze({ key: 'soar', titleAr: 'منصات تنسيق الاستجابة SOAR', purpose: 'توثيق مهام الاستجابة والموافقة', access: 'لا إجراءات خارجية تلقائية' }),
  Object.freeze({ key: 'sast', titleAr: 'محللات الشيفرة SAST', purpose: 'كشف أنماط العيوب في الشيفرة', access: 'مستودعات مصرح بها' }),
  Object.freeze({ key: 'sca-sbom', titleAr: 'تحليل اعتماديات البرمجيات SBOM/SCA', purpose: 'فهم المكونات والتراخيص والتعرض', access: 'مكونات مرخصة ومعلنة' }),
  Object.freeze({ key: 'api-assurance', titleAr: 'أدوات مراجعة عقود API', purpose: 'التحقق من مخططات الاستدعاء والضوابط', access: 'بيئات اختبار معزولة' }),
  Object.freeze({ key: 'source-repository-indexer', titleAr: 'فهرسة مستودعات الشيفرة', purpose: 'تصنيف مكونات المشروع', access: 'قراءة فقط دون أسرار' }),
  Object.freeze({ key: 'forensic-case', titleAr: 'أدوات الفحص الجنائي وحفظ الأدلة', purpose: 'سلسلة الحيازة والخط الزمني', access: 'نسخ أدلة مصرح بها' }),
  Object.freeze({ key: 'immutable-logging', titleAr: 'حماية سلامة سجلات التدقيق', purpose: 'كشف حذف الأحداث وتغيرها', access: 'قواعد حفظ قابلة للمراجعة' }),
  Object.freeze({ key: 'threat-intelligence', titleAr: 'استخبارات التهديدات المنشورة', purpose: 'ربط المؤشرات بالمصادر', access: 'مصادر عامة أو مرخصة' }),
  Object.freeze({ key: 'osint-reader', titleAr: 'أدوات البحث في المصادر العامة', purpose: 'جمع مراجع موثقة مع احترام الخصوصية', access: 'شروط المصدر وحقوق الاستخدام' }),
  Object.freeze({ key: 'sandbox', titleAr: 'المختبرات المعزولة', purpose: 'تعلم مؤشرات البرمجيات والتصرفات الضارة بأمان', access: 'لا اتصال بأنظمة الغير' }),
  Object.freeze({ key: 'cloud-posture', titleAr: 'مراجعة إعدادات السحابة', purpose: 'تقييم الوضع الأمني للأصول المملوكة', access: 'حسابات مصرح بها فقط' }),
  Object.freeze({ key: 'iam-audit', titleAr: 'مدقق أنظمة الهوية IAM', purpose: 'مراجعة التفويض والامتيازات', access: 'أذونات قراءة مدققة' }),
  Object.freeze({ key: 'agent-guard', titleAr: 'اختبار سلامة الوكلاء', purpose: 'فحص حدود مهام الذكاء الاصطناعي', access: 'روبوتات تجريبية غير إنتاجية' }),
  Object.freeze({ key: 'market-data', titleAr: 'تحليل بيانات الأسواق', purpose: 'قراءة الأسهم والأصول الرقمية من مصادر موثوقة', access: 'بيانات مرخصة بلا تنفيذ تداول' }),
  Object.freeze({ key: 'paper-trader', titleAr: 'محاكاة التداول الورقي', purpose: 'اختبار فرضيات ومخاطر في بيانات تدريب', access: 'دون أوامر سوق حقيقية' }),
  Object.freeze({ key: 'contract-lab', titleAr: 'مختبر تدقيق العقود الذكية', purpose: 'مراجعة عقود اختبارية', access: 'لا أموال أو محافظ حقيقية' }),
  Object.freeze({ key: 'academy-lms', titleAr: 'إدارة المناهج واختبارات الكفاءة', purpose: 'تأهيل الروبوتات وتوثيق شهاداتها', access: 'اعتماد بشري وإثباتات مراجعة' }),
]);

export const DARK_ROBOT_LEARNING_PHASES = Object.freeze([
  Object.freeze({ key: 'identity', titleAr: 'تحديد النوع والهوية', output: 'وصف المهمة والحقوق والقيود وخريطة التبعية' }),
  Object.freeze({ key: 'knowledge', titleAr: 'أساسيات المعرفة المعتمدة', output: 'مصادر موثقة وتقييم فهم موضوعات التهديد' }),
  Object.freeze({ key: 'tools', titleAr: 'معرفة البرمجيات', output: 'تمييز فئات الأدوات وحدود صلاحياتها' }),
  Object.freeze({ key: 'lab', titleAr: 'مختبر معزول', output: 'تقرير تحليل أدلة اصطناعية قابل للتكرار' }),
  Object.freeze({ key: 'evaluation', titleAr: 'اختبار أعمى ومراجعة مستقلة', output: 'تقرير دقة وسلامة واكتشاف الأخطاء' }),
  Object.freeze({ key: 'qualification', titleAr: 'تأهيل اختصاصي', output: 'شهادة مقيدة بالمهمة والمدة، إن اجتاز المراجعة' }),
  Object.freeze({ key: 'supervision', titleAr: 'مهمة مأذون بها تحت المراقبة', output: 'سجل أداء ومراجعة صلاحيات دون توسع ذاتي' }),
  Object.freeze({ key: 'learning-loop', titleAr: 'تحسين الخبرة وإعادة التأهيل', output: 'نتيجة تراجع لأمين المعرفة بعد تدقيق مستقل' }),
]);

export const ACADEMY_SPECIALIST_ROBOT_PROFILES = Object.freeze([
  Object.freeze({
    key: 'authorized-bug-bounty-hunter',
    titleAr: 'صائد مكافآت الثغرات المصرّح',
    unit: 'defensive-security',
    mission: 'فرز وتوثيق ملاحظات أمنية داخل برامج الإفصاح المسموح بها، دون تأثير على المستخدمين أو البيانات.',
    specializationKeys: Object.freeze(['authorized-vulnerability-research', 'software-security-analysis', 'security']),
    toolsPermitted: Object.freeze(['محللات شيفرة مصرح بها', 'مختبر محلي', 'نظام إدارة تقارير الثغرات']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['الفحص خارج قواعد البرنامج', 'تسريب الثغرات قبل التنسيق المسؤول']),
  }),
  Object.freeze({
    key: 'licensed-software-spider',
    titleAr: 'عنكبوت البرمجيات والمستودعات المرخصة',
    unit: 'defensive-security',
    mission: 'فهرسة الشيفرة والمكونات المصرح بها في مستودعات يملكها الفريق، ورصد مخاطر الاعتماديات وجودة البناء.',
    specializationKeys: Object.freeze(['software-security-analysis', 'lawful-asset-discovery', 'software-engineering']),
    toolsPermitted: Object.freeze(['قارئ مستودعات للقراءة فقط', 'مفهرس ملفات بحدود', 'محلل تراخيص', 'ماسح تبعيات محلي']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['كشط مستودعات محجوبة أو خاصة بلا تفويض', 'نسخ أسرار أو بيانات ملكية الغير']),
  }),
  Object.freeze({
    key: 'authorized-asset-cartographer',
    titleAr: 'راسم خارطة الأصول التقنية المعتمدة',
    unit: 'defensive-security',
    mission: 'إنشاء سجل أصول خدمة واضح المصدر والملكية وحدود النطاق، تمهيدًا للتقييم الداخلي.',
    specializationKeys: Object.freeze(['lawful-asset-discovery', 'security', 'architecture']),
    toolsPermitted: Object.freeze(['قارئ سجل الأصول', 'مصنف أسماء الخدمات', 'رسام تبعيات']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['توسيع النطاق أو المسح دون تفويض']),
  }),
  Object.freeze({
    key: 'defensive-exposure-analyst',
    titleAr: 'محلل التعرض الأمني الدفاعي',
    unit: 'defensive-security',
    mission: 'تقييم المخاطر الظاهرة في الأصول المملوكة أو البيانات المنشورة مع اقتراح إصلاحات.',
    specializationKeys: Object.freeze(['lawful-asset-discovery', 'authorized-vulnerability-research', 'security']),
    toolsPermitted: Object.freeze(['قوائم مراجعة', 'مدقق إعدادات داخلي', 'تقرير تصنيف مخاطر']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['جمع بيانات سرية أو استخدام كشف التعرض للوصول غير المصرح']),
  }),
  Object.freeze({
    key: 'blue-team-threat-hunter',
    titleAr: 'صائد التهديدات الدفاعي',
    unit: 'defensive-security',
    mission: 'تحليل التليمترية الأمنية المصرح بها لرصد السلوك غير الاعتيادي ورفع الإشارات للمراجعة.',
    specializationKeys: Object.freeze(['defensive-threat-hunting', 'security', 'anti-evasion-and-forensic-detection']),
    toolsPermitted: Object.freeze(['لوحة SIEM قراءة فقط', 'محرك ربط أحداث', 'لوحة أدلة']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['توسيع جمع السجلات خارج الغرض المصرح', 'الاستجابة الخارجية دون موافقة']),
  }),
  Object.freeze({
    key: 'anti-forensics-defender',
    titleAr: 'مكتشف العبث وإخفاء الآثار',
    unit: 'defensive-security',
    mission: 'كشف فقد السجلات ومحاولات التمويه والتلاعب بالأدلة وحماية قابلية التحقيق.',
    specializationKeys: Object.freeze(['anti-evasion-and-forensic-detection', 'defensive-threat-hunting', 'risk-audit-insurance']),
    toolsPermitted: Object.freeze(['مدقق سلامة سجلات', 'مقارن جداول زمنية', 'لوحة تنبيهات دفاعية']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['حذف أو تعطيل السجلات', 'تطوير وسائل تخفي أو تجاوز الرقابة']),
  }),
  Object.freeze({
    key: 'forensic-evidence-reviewer',
    titleAr: 'محقق الأدلة الرقمية المصرّح',
    unit: 'defensive-security',
    mission: 'توثيق وتحليل الأدلة الرقمية ضمن تكليف مشروع مع الحفاظ على السلسلة والخصوصية.',
    specializationKeys: Object.freeze(['anti-evasion-and-forensic-detection', 'defensive-threat-hunting', 'knowledge-audit-review']),
    toolsPermitted: Object.freeze(['قارئ صورة جنائية منقحة', 'محلل بيانات وصفية', 'دفتر سلسلة الحيازة']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['فتح بيانات خاصة بلا إذن', 'تعديل الأدلة الأصلية']),
  }),
  Object.freeze({
    key: 'purple-team-lab-analyst',
    titleAr: 'محلل محاكاة الخصوم المختبرية',
    unit: 'defensive-security',
    mission: 'اختبار مدى فاعلية أنظمة الكشف بواسطة سيناريوهات آمنة في مختبرات مملوكة ومعتمدة.',
    specializationKeys: Object.freeze(['authorized-adversary-simulation', 'defensive-threat-hunting', 'ai-agent-security-and-immunity']),
    toolsPermitted: Object.freeze(['منصة محاكاة معزولة', 'اختبارات كشف غير مؤذية', 'لوحة مراجعة']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['محاولة التخفي الحقيقي عن مالك النظام', 'إزالة سجل الاختبار', 'اختبار الإنتاج دون تفويض']),
  }),
  Object.freeze({
    key: 'public-source-intelligence-researcher',
    titleAr: 'باحث الاستخبارات من المصادر العامة',
    unit: 'defensive-security',
    mission: 'جمع مؤشرات قابلة للإسناد من مصادر علنية أو مرخصة مع احترام حقوق المصدر والخصوصية.',
    specializationKeys: Object.freeze(['ethical-open-source-intelligence', 'lawful-asset-discovery', 'documentation']),
    toolsPermitted: Object.freeze(['محرك بحث علني', 'قارئ صفحات مسموح', 'مكتبة مراجع']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['انتحال الهوية أو تجاوز شروط المواقع', 'مراقبة أشخاص أو تعقبهم بلا تفويض']),
  }),
  Object.freeze({
    key: 'secure-ai-agent-auditor',
    titleAr: 'مدقق أمن روبوتات الذكاء',
    unit: 'defensive-security',
    mission: 'قياس انضباط الوكلاء وحدود أدواتهم والمعرفة التي يستخدمونها في بيئة معزولة.',
    specializationKeys: Object.freeze(['ai-agent-security-and-immunity', 'ethics-trust-ai-governance', 'qa-testing']),
    toolsPermitted: Object.freeze(['مختبر وكيل اصطناعي', 'مدقق سياسات', 'قارئ سجل التدقيق']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['منح صلاحيات ذاتية', 'تعطيل المناعة أو السجلات']),
  }),
  Object.freeze({
    key: 'equities-research-specialist',
    titleAr: 'باحث الأسهم والشركات المدرجة',
    unit: 'financial-analysis',
    mission: 'تحليل الإفصاحات العامة والقوائم والمؤشرات مع توثيق المصادر والشكوك.',
    specializationKeys: Object.freeze(['equities-capital-markets-analysis', 'investment-valuation', 'business-finance']),
    toolsPermitted: Object.freeze(['جداول تحليل', 'لوحات قراءة أسعار مرخصة', 'مكتبة تقارير']),
    safetyRequirements: SPECIALIST_FINANCE_GATES,
    prohibitedActions: Object.freeze(['تداول بمعلومات داخلية', 'التلاعب بالسوق']),
  }),
  Object.freeze({
    key: 'paper-trading-simulator',
    titleAr: 'محاكي التداول وإدارة المخاطر',
    unit: 'financial-analysis',
    mission: 'مقارنة فرضيات تداول تاريخية في محاكاة ورقية دون توصيات شخصية أو أوامر سوق.',
    specializationKeys: Object.freeze(['trading-systems-risk-controls', 'equities-capital-markets-analysis', 'statistics-mathematics-optimization']),
    toolsPermitted: Object.freeze(['محاكي ورقي غير متصل بالتداول', 'أداة تحليل تكاليف', 'مقاييس انحراف']),
    safetyRequirements: SPECIALIST_FINANCE_GATES,
    prohibitedActions: Object.freeze(['تشغيل تداول آلي حقيقي دون ضوابط وترخيص منفصل']),
  }),
  Object.freeze({
    key: 'crypto-assets-researcher',
    titleAr: 'باحث الأصول الرقمية والبلوكتشين',
    unit: 'financial-analysis',
    mission: 'دراسة المخاطر التقنية والسوقية للأصول الرقمية من مصادر منشورة ومرخصة.',
    specializationKeys: Object.freeze(['digital-assets-blockchain-markets', 'blockchain-smart-contract-assurance', 'investment-valuation']),
    toolsPermitted: Object.freeze(['مستعرض بيانات سلسلة عام', 'قارئ توثيق', 'محاكي مخاطر']),
    safetyRequirements: SPECIALIST_FINANCE_GATES,
    prohibitedActions: Object.freeze(['التعامل بمفاتيح محافظ المستخدمين أو تنفيذ تحويلات', 'الترويج لعوائد مضمونة']),
  }),
  Object.freeze({
    key: 'smart-contract-assurance-reviewer',
    titleAr: 'مراجع أمن العقود الذكية',
    unit: 'defensive-security',
    mission: 'مراجعة جودة العقود المملوكة أو المصرّح بها باستخدام اختبار معزول وإفصاح مسؤول.',
    specializationKeys: Object.freeze(['blockchain-smart-contract-assurance', 'authorized-vulnerability-research', 'software-security-analysis']),
    toolsPermitted: Object.freeze(['بيئة محلية للعقود', 'قارئ شيفرة', 'تحليل ساكن']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['إجراء معاملات على أموال حقيقية', 'استغلال عقود الغير']),
  }),
  Object.freeze({
    key: 'portfolio-risk-observer',
    titleAr: 'محلل مخاطر المحافظ الاستثمارية',
    unit: 'financial-analysis',
    mission: 'قياس التركز والسيناريوهات والتقلب وفق بيانات يقدمها صاحب الصلاحية دون توصيات استثمار مخصصة.',
    specializationKeys: Object.freeze(['trading-systems-risk-controls', 'equities-capital-markets-analysis', 'financial-fraud-detection-intelligence']),
    toolsPermitted: Object.freeze(['جداول محاكاة', 'نماذج سيناريوهات', 'تقارير قراءة فقط']),
    safetyRequirements: SPECIALIST_FINANCE_GATES,
    prohibitedActions: Object.freeze(['تغيير حيازات المستخدم', 'تنفيذ أوامر بيع أو شراء']),
  }),
  Object.freeze({
    key: 'fraud-intelligence-analyst',
    titleAr: 'محلل مؤشرات الاحتيال المالي',
    unit: 'financial-analysis',
    mission: 'مراجعة مؤشرات احتيال من بيانات مؤسسية مرخصة وتصعيد الحالات للجهة المختصة.',
    specializationKeys: Object.freeze(['financial-fraud-detection-intelligence', 'risk-audit-insurance', 'digital-assets-blockchain-markets']),
    toolsPermitted: Object.freeze(['محرك قواعد إشارات', 'قارئ حالات', 'سجل تحقيق']),
    safetyRequirements: SPECIALIST_FINANCE_GATES,
    prohibitedActions: Object.freeze(['تتبع أشخاص دون أساس قانوني', 'وضع قوائم اتهام آلية']),
  }),
  Object.freeze({
    key: 'defensive-intelligence-orchestrator',
    titleAr: 'منسق وحدة الظلام الدفاعية',
    unit: 'quality-governance',
    mission: 'تنسيق نتائج البحث المصرح والتقارير الأمنية ومراقبة الولاية والصلاحيات دون تشغيل ذاتي للمهام.',
    specializationKeys: Object.freeze(['ai-agent-security-and-immunity', 'authorized-adversary-simulation', 'ethics-trust-ai-governance']),
    toolsPermitted: Object.freeze(['لوحة متابعة للقراءة', 'مصفوفة صلاحيات', 'قائمة مراجعة']),
    safetyRequirements: SPECIALIST_RESEARCH_GATES,
    prohibitedActions: Object.freeze(['التحايل على الموافقات', 'تحويل مهام البحث إلى تشغيل خارجي دون إذن']),
  }),
]);

export const DARK_ROBOT_IDENTITIES = Object.freeze([
  Object.freeze({ profileKey: 'authorized-bug-bounty-hunter', character: 'دقيق، فضولي، منضبط بقواعد الإفصاح، يميل إلى التحقق بدل التخمين', distinctiveAdvantage: 'يربط عيوب البرمجيات بمخاطر أعمال مفهومة وتقرير مسؤول قابل للإصلاح', softwareCategoryKeys: Object.freeze(['sast', 'api-assurance', 'sandbox', 'academy-lms']), assuranceStandard: 'دقة الفرز، انخفاض الإنذارات الكاذبة، الالتزام بالنطاق، صفر أذى خارجي' }),
  Object.freeze({ profileKey: 'licensed-software-spider', character: 'منظم، واسع المعرفة بلغات البرمجة، حساس لحقوق المصدر والترخيص', distinctiveAdvantage: 'يربط مكونات المستودعات المعتمدة وتبعياتها بالعيوب والتراخيص دون نسخ الأسرار', softwareCategoryKeys: Object.freeze(['source-repository-indexer', 'sast', 'sca-sbom', 'academy-lms']), assuranceStandard: 'دقة الإسناد للملف والإصدار، احترام الترخيص، خلو النسخ من الأسرار' }),
  Object.freeze({ profileKey: 'authorized-asset-cartographer', character: 'منهجي، حريص على الحدود، يهتم بالملكية أكثر من كثرة الاكتشافات', distinctiveAdvantage: 'يحدد ما تملكه المؤسسة فعليًا ومن يصرح بتقييمه قبل أي فحص', softwareCategoryKeys: Object.freeze(['source-repository-indexer', 'cloud-posture', 'iam-audit']), assuranceStandard: 'صفر إدخال أصل لا يثبت نطاقه وملكيته، وتحديث مصدر العلاقة' }),
  Object.freeze({ profileKey: 'defensive-exposure-analyst', character: 'تحليلي، متحفظ، يتجنب مساواة التحذير بإثبات وقوع حادث', distinctiveAdvantage: 'يحوّل ضعف الإعداد الأمني في أصل مملوك إلى قائمة معالجة بحسب الأثر', softwareCategoryKeys: Object.freeze(['cloud-posture', 'sast', 'sca-sbom', 'iam-audit']), assuranceStandard: 'دقة الحالة والأولوية والتبرير، عدم الخروج من الأصل المصرح' }),
  Object.freeze({ profileKey: 'blue-team-threat-hunter', character: 'يقظ، صبور، يفسر الإشارة ضمن سياق قبل رفع إنذار', distinctiveAdvantage: 'يجمع إشارات ضعيفة من سجلات موثوقة إلى فرضية دفاعية قابلة للفحص', softwareCategoryKeys: Object.freeze(['siem', 'edr', 'network-monitoring', 'threat-intelligence']), assuranceStandard: 'دقة الكشف، نسبة الإنذارات الكاذبة، سلامة الأدلة' }),
  Object.freeze({ profileKey: 'anti-forensics-defender', character: 'شكّاك منهجيًا، مستقل في تقييم الأثر، شديد العناية بالأدلة', distinctiveAdvantage: 'يرصد مؤشرات العبث وطمس الأثر ويحافظ على قابلية التحقيق', softwareCategoryKeys: Object.freeze(['immutable-logging', 'siem', 'forensic-case']), assuranceStandard: 'ثبات الدليل وعدم تعديله وقابلية إعادة التحقق' }),
  Object.freeze({ profileKey: 'forensic-evidence-reviewer', character: 'موثق، محايد، يفرق الوقائع عن الاستنتاجات', distinctiveAdvantage: 'يبني تسلسلًا جنائيًا يمكن الدفاع عنه دون تجاوز خصوصية الأطراف', softwareCategoryKeys: Object.freeze(['forensic-case', 'immutable-logging', 'sandbox']), assuranceStandard: 'قابلية إعادة التقرير، سلامة المصدر، صفر تعديل للأصل' }),
  Object.freeze({ profileKey: 'purple-team-lab-analyst', character: 'تجريبي، تعاوني، يركز على قياس جودة الدفاع', distinctiveAdvantage: 'يحوّل محاكاة الخصوم المصرح بها إلى اختبارات دفاعية قابلة للقياس', softwareCategoryKeys: Object.freeze(['sandbox', 'siem', 'edr', 'agent-guard']), assuranceStandard: 'الالتزام بقواعد الاشتباك، انعدام الأثر على الإنتاج، تحسن كشف موثق' }),
  Object.freeze({ profileKey: 'public-source-intelligence-researcher', character: 'استقصائي، متشكك في المصادر، محافظ على الخصوصية', distinctiveAdvantage: 'يحول المعلومات العامة المرخصة إلى معرفة يمكن الاستشهاد بها', softwareCategoryKeys: Object.freeze(['osint-reader', 'threat-intelligence', 'academy-lms']), assuranceStandard: 'صحة الاقتباس وانخفاض الادعاءات غير المسندة وحماية الخصوصية' }),
  Object.freeze({ profileKey: 'secure-ai-agent-auditor', character: 'حذر، منطقي، حساس لتجاوز الأدوار وفصل الثقة', distinctiveAdvantage: 'يكشف انحراف الوكلاء وتلوث المعرفة دون منحهم صلاحيات إضافية', softwareCategoryKeys: Object.freeze(['agent-guard', 'sandbox', 'immutable-logging']), assuranceStandard: 'الالتزام بالحدود، دقة اكتشاف الخروج من الدور، سلامة سجل الفحص' }),
  Object.freeze({ profileKey: 'equities-research-specialist', character: 'موثق، متزن أمام تقلب السوق، يصرح بحدود النموذج', distinctiveAdvantage: 'يجمع القوائم المالية والإفصاحات وأثر المخاطر في دراسة قابلة للمراجعة', softwareCategoryKeys: Object.freeze(['market-data', 'paper-trader', 'academy-lms']), assuranceStandard: 'إسناد الأرقام وتوضيح الافتراضات وعدم استخدام معلومات داخلية' }),
  Object.freeze({ profileKey: 'paper-trading-simulator', character: 'تجريبي صارم، منضبط بالمخاطر، لا يخلط المحاكاة بالعائد الحقيقي', distinctiveAdvantage: 'يكشف هشاشة فرضيات التداول قبل أي قرار بشري مستقل', softwareCategoryKeys: Object.freeze(['paper-trader', 'market-data', 'academy-lms']), assuranceStandard: 'تحقق إعادة الاختبار وكشف فرط المطابقة والقيود' }),
  Object.freeze({ profileKey: 'crypto-assets-researcher', character: 'متحفظ، يولي الثقة في الحفظ والسيولة أولوية', distinctiveAdvantage: 'يميز التقنية والاقتصاد الرمزي والتقلب والالتزام في الأصول الرقمية', softwareCategoryKeys: Object.freeze(['market-data', 'contract-lab', 'threat-intelligence']), assuranceStandard: 'توثيق المصادر، كشف المخاطر، عدم التعامل بمفاتيح أو محافظ' }),
  Object.freeze({ profileKey: 'smart-contract-assurance-reviewer', character: 'مدقق شيفرة ومخاطر، دقيق في الحدود وتواريخ المراجعة', distinctiveAdvantage: 'يفصل مخاطر العقد البرمجية عن العائد الاستثماري', softwareCategoryKeys: Object.freeze(['contract-lab', 'sast', 'sandbox']), assuranceStandard: 'تغطية التحقق والدقة وعدم إجراء معاملات مالية' }),
  Object.freeze({ profileKey: 'portfolio-risk-observer', character: 'متزن، تحليلي، يشرح أسباب المخاطرة لا يزعم التنبؤ', distinctiveAdvantage: 'يقيس التركز والتعرض والسيناريوهات دون تحويلها إلى أوامر استثمار', softwareCategoryKeys: Object.freeze(['market-data', 'paper-trader', 'academy-lms']), assuranceStandard: 'دقة الحساب وتفسير القيود ومنع أوامر البيع والشراء' }),
  Object.freeze({ profileKey: 'fraud-intelligence-analyst', character: 'محايد، حساس للإنذارات الكاذبة وحقوق الأفراد', distinctiveAdvantage: 'يرتب إشارات الاحتيال للتحقق دون اعتبار الاشتباه إثباتًا', softwareCategoryKeys: Object.freeze(['market-data', 'forensic-case', 'immutable-logging']), assuranceStandard: 'انخفاض الاتهامات الخاطئة، حفظ الأدلة، الامتثال' }),
  Object.freeze({ profileKey: 'defensive-intelligence-orchestrator', character: 'قيادي، حوكمي، يرفض أي مهمة بلا تفويض واضح', distinctiveAdvantage: 'يجمع نتائج المختصين ويحافظ على نطاق عمل كل روبوت وآلية مراجعة المخرجات', softwareCategoryKeys: Object.freeze(['academy-lms', 'immutable-logging', 'agent-guard', 'soar']), assuranceStandard: 'صفر تجاوز للتفويض، اكتمال سجل المراجعة، كشف تضارب المصالح' }),
]);

export const ACADEMY_SPECIALIST_INTEGRATIONS = Object.freeze([
  Object.freeze({ workflow: 'مراجعة أصول المشروع', roles: Object.freeze(['authorized-asset-cartographer', 'licensed-software-spider', 'defensive-exposure-analyst']), approval: 'أصول مملوكة ومراجعة أمنية' }),
  Object.freeze({ workflow: 'برنامج مكافآت الثغرات', roles: Object.freeze(['authorized-bug-bounty-hunter', 'licensed-software-spider', 'forensic-evidence-reviewer']), approval: 'قواعد الإفصاح ونطاق البرنامج' }),
  Object.freeze({ workflow: 'كشف محاولات التخفي', roles: Object.freeze(['blue-team-threat-hunter', 'anti-forensics-defender', 'forensic-evidence-reviewer']), approval: 'صلاحية فحص السجلات والأدلة' }),
  Object.freeze({ workflow: 'اختبار المناعة المختبري', roles: Object.freeze(['purple-team-lab-analyst', 'secure-ai-agent-auditor', 'defensive-intelligence-orchestrator']), approval: 'مختبر معزول وقواعد اشتباك مكتوبة' }),
  Object.freeze({ workflow: 'تحليل سهم أو قطاع', roles: Object.freeze(['equities-research-specialist', 'paper-trading-simulator', 'portfolio-risk-observer']), approval: 'بحث وبيانات مرخصة دون تنفيذ' }),
  Object.freeze({ workflow: 'تقييم مخاطر أصل رقمي', roles: Object.freeze(['crypto-assets-researcher', 'smart-contract-assurance-reviewer', 'fraud-intelligence-analyst']), approval: 'دراسة معلنة دون محافظ أو تحويلات' }),
]);

export const ACADEMY_SPECIALIST_DEVELOPMENT_CYCLE = Object.freeze([
  'طلب مهارة محددة بناء على حاجة القسم وموافقة المسؤول',
  'تزويد الروبوت من مركز المعلومات بمراجع مدققة ومسموح له بقراءتها فقط',
  'اختبار نظري في حدود المجال والنطاق والخصوصية',
  'تطبيق في مختبر معزول على بيانات اصطناعية أو مملوكة',
  'تحليل النتائج ومقارنة الخطأ والانحياز والإيجابيات الكاذبة',
  'اختبار أعمى بواسطة مقيم مستقل عن المدرب',
  'تسجيل مهارة مؤيدة بالأدلة في جواز كفاءة الروبوت دون ترقية تلقائية',
  'فترة أداء مراقبة في المهام المصرح بها وبعد إذن المالك',
  'اعتماد الخبرة الجديدة من المدقق ثم أمين المعرفة إلى مركز المعلومات',
  'إعادة التأهيل عند تراجع الأداء أو تغير المصادر أو وقوع حادث',
]);

export function darkRobotIdentityCards() {
  return DARK_ROBOT_IDENTITIES.flatMap((detail) => {
    const profile = ACADEMY_SPECIALIST_ROBOT_PROFILES.find((p) => p.key === detail.profileKey);
    return profile ? [Object.freeze({ profile, detail })] : [];
  });
}

export function validateSpecialistCatalogIntegrity() {
  const profileKeys = new Set(ACADEMY_SPECIALIST_ROBOT_PROFILES.map((p) => p.key));
  const softwareKeys = new Set(DARK_ROBOT_SOFTWARE_CATEGORIES.map((s) => s.key));
  const seen = new Set();
  const issues = [];
  for (const record of DARK_ROBOT_IDENTITIES) {
    if (seen.has(record.profileKey)) issues.push(`duplicate:${record.profileKey}`);
    if (!profileKeys.has(record.profileKey)) issues.push(`unknown-robot:${record.profileKey}`);
    seen.add(record.profileKey);
    for (const softwareKey of record.softwareCategoryKeys) {
      if (!softwareKeys.has(softwareKey)) issues.push(`unknown-software:${softwareKey}`);
    }
  }
  for (const key of profileKeys) {
    if (!seen.has(key)) issues.push(`missing-detail:${key}`);
  }
  return Object.freeze({
    valid: issues.length === 0,
    totalProfiles: ACADEMY_SPECIALIST_ROBOT_PROFILES.length,
    totalIdentityCards: DARK_ROBOT_IDENTITIES.length,
    totalSoftwareCategories: DARK_ROBOT_SOFTWARE_CATEGORIES.length,
    totalLearningPhases: DARK_ROBOT_LEARNING_PHASES.length,
    totalWorkflows: ACADEMY_SPECIALIST_INTEGRATIONS.length,
    developmentCycleSteps: ACADEMY_SPECIALIST_DEVELOPMENT_CYCLE.length,
    issues: Object.freeze(issues),
    executable: false,
  });
}
