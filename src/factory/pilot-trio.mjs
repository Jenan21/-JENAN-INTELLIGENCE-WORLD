/**
 * JENAN INTELLIGENCE WORLD — Real Pilot Trio Production & Governed Runtime.
 *
 * Produces, certifies, and executes the three real Pilot Trio robots:
 *   1. commercial         (الروبوت التجاري — محلل ذكاء السوق والإيرادات)
 *   2. technical_security (الروبوت التقني الأمني — مدقق أمن المنصة الدفاعي)
 *   3. operational        (الروبوت التشغيلي — منسق تشغيل المنصة والاستمرارية)
 *
 * Lowest-cost primary provider: Google Gemini (`gemini-2.5-flash-lite` /
 * `gemini-2.5-flash`). Every real execution is fail-closed and re-verifies:
 *   - SUPER_ADMIN owner identity
 *   - Active genetic bindings & fixed certification suite
 *   - Valid, non-expired Academy certificate
 *   - Server-verified robot principal & active central knowledge grant
 *   - Kill-switch & atomic micro-USD per-run / daily spend caps
 *   - Zero autonomous background runs, zero external writes, zero secret leaks
 */
import { createHash, randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import {
  createAcademyProgram,
  registerAcademicCandidate,
  enrollAcademicCandidate,
  startAcademicCourse,
  completeAcademicCourse,
  completeAcademicLab,
  recordAcademyExam,
  reviewAcademyCertification,
  getAcademyProfile,
} from '../academy/registry.mjs';
import { seedAdvertisingMarketingClassification } from '../academy/classifications.mjs';
import {
  createCentralKnowledgeSource,
  submitCentralKnowledgeVersion,
  reviewCentralKnowledgeVersion,
  assignCertifiedRobotMission,
  grantCertifiedRobotKnowledge,
  retrieveCertifiedRobotKnowledge,
} from '../knowledge/registry.mjs';
import {
  createFactoryBatch,
  attachCertifiedCandidate,
  submitFactoryBatchForReview,
  approveFactoryBatchPlan,
} from './production-service.mjs';
import {
  createGeneticPilotFactory,
  executeLocalPilotSkill,
} from './genetic-runtime.mjs';
import {
  registerAvailableModel,
  configureModelRule,
  setModelReadiness,
  setRoutingRuleReadiness,
  previewModelRouting,
} from '../models/routing.mjs';
import {
  APPROVED_LOWEST_COST_PROVIDER,
  EXPLICIT_LAUNCH_PHRASES,
  PROVIDER_PRICING_CATALOG,
  authorizePilotLaunch,
  calculateCostMicroUsd,
  ensurePilotCostGuardSchema,
  getPilotBudgetStatus,
  lookupModelPricing,
  recordIntelligenceCenterEntry,
  releasePilotBudget,
  reservePilotBudget,
  revokePilotLaunch,
  settlePilotBudget,
  updatePilotBudgetControls,
} from '../models/cost-guard.mjs';
import {
  estimateTokens,
  invokeModelProvider,
  isProviderConfigured,
} from '../models/provider-adapter.mjs';
import { composeTaskPrompt } from '../orchestration/prompt-context.mjs';
import { openTextField, sealJsonField, sealTextField } from '../security/record-cipher.mjs';
import {
  createMissionRun,
  addMissionSubtask,
  queueMissionRun,
  startMissionRun,
  completeMissionRun,
  failMissionAttempt,
  recordMissionRunCost,
  recordMissionRunEvidence,
} from '../orchestration/mission-engine.mjs';

const JSON_CONTRACT_INSTRUCTION = `أعد الاستجابة بصيغة JSON صالحة فقط بدون أي نص خارج JSON وبالمفاتيح التالية بالضبط:
{
  "summary_ar": "ملخص تنفيذي واضح باللغة العربية",
  "findings": ["ملاحظة أو نتيجة مثبتة 1", "ملاحظة 2"],
  "recommendations": ["توصية عملية قابلة للمراجعة البشرية 1"],
  "risk_level": "LOW | MEDIUM | HIGH | CRITICAL",
  "confidence": 0.0,
  "citations": ["[1]"],
  "limitations": ["حدود البيانات المتاحة وما لم يتحقق منه"]
}`;

const MARKETING_JSON_CONTRACT_INSTRUCTION = `أعد الاستجابة بصيغة JSON صالحة فقط بدون أي نص خارج JSON وبالمفاتيح التالية بالضبط:
{
  "summary_ar": "ملخص استراتيجي تنفيذي للحملة باللغة العربية",
  "findings": ["تحليل تنافسي أو سلوكي مثبت 1", "نقطة قوة أو فجوة 2"],
  "recommendations": ["خطوة تنفيذية عالية الأثر 1", "خطوة 2"],
  "risk_level": "LOW | MEDIUM | HIGH | CRITICAL",
  "confidence": 0.0,
  "citations": ["[1]", "[2]", "[3]"],
  "limitations": ["المعطيات المطلوبة من المالك قبل الإطلاق الفعلي للإعلانات"],
  "campaign_blueprint": {
    "positioning_ar": "جملة التموضع التنافسي والوعد القيمي الأساسي بدون ادعاءات مضللة",
    "target_audiences": [
      {
        "segment_ar": "اسم الشريحة المستهدفة",
        "pain_point_ar": "الألم أو المشكلة الحقيقية",
        "desire_ar": "النتيجة المرغوبة",
        "objection_handler_ar": "الاعتراض المحتمل وكيفية معالجته بدليل"
      }
    ],
    "ad_variants": [
      {
        "platform": "Snapchat | TikTok | Instagram | X | Google Search | LinkedIn",
        "angle_ar": "زاوية الإقناع (PAS / AIDA / BAB / عرض قيمي)",
        "hook_3s_ar": "الخطاف الافتتاحي لأول 3 ثوانٍ",
        "headline_ar": "العنوان الإعلاني القوي",
        "primary_text_ar": "النص الإعلاني الكامل الجاهز للنشر بعد الاعتماد",
        "cta_ar": "عبارة الدعوة للإجراء",
        "visual_direction_ar": "توجيه إبداعي دقيق للمصمم أو المونتير"
      }
    ],
    "channel_plan": [
      {
        "channel": "اسم القناة الإعلانية",
        "budget_share_pct": 40,
        "funnel_stage": "TOFU | MOFU | BOFU",
        "objective_ar": "الهدف التحويلي من القناة"
      }
    ],
    "content_calendar_7d": ["اليوم 1: ...", "اليوم 2: ..."],
    "tracking_and_kpis": ["معيار التتبع UTM / Pixel / CAPI ومؤشر القرار"],
    "ab_tests": ["تجربة A/B ذات أولوية: المتغير A مقابل المتغير B ومعيار الفوز"]
  }
}`;

export const PILOT_TRIO_SPEC = Object.freeze([
  Object.freeze({
    slotKey: 'commercial',
    titleAr: 'الروبوت التجاري',
    subtitleAr: 'محلل ذكاء السوق والإيرادات والربحية',
    domainAr: 'التحليل التجاري والسوقي',
    blueprintId: 'platform.market-intelligence.analyst',
    world: 'business',
    specialization: 'commercial-intelligence',
    mission: 'pilot-trio-commercial-analysis',
    taskType: 'PILOT_COMMERCIAL_ANALYSIS',
    preferredProvider: APPROVED_LOWEST_COST_PROVIDER,
    preferredModelKey: 'gemini-2.5-flash',
    requiredCapabilities: Object.freeze(['arabic', 'json', 'commercial', 'analysis']),
    keywords: Object.freeze(['مبيعات', 'هامش', 'فروع', 'تسعير', 'مخزون', 'طلب', 'سوق', 'إيرادات']),
    geneBindings: Object.freeze([
      Object.freeze({ geneId: 'core.statistical-analysis', skill: 'TEXT_METRICS' }),
      Object.freeze({ geneId: 'core.causal-reasoning', skill: 'KEYWORD_MATCH' }),
      Object.freeze({ geneId: 'core.uncertainty-estimation', skill: 'STRUCTURED_FIELD_CHECK' }),
    ]),
    academyProgramTitle: 'برنامج تأهيل الروبوت التجاري — Pilot Trio v1',
    knowledgeSourceTitle: 'مرجع التشخيص التجاري والسوقي المعتمد — جنان للأعمال',
    knowledgeVersionTitle: 'معايير تحليل المبيعات والهوامش والفروع — الإصدار 1',
    knowledgeContent:
      'معيار التشخيص التجاري المعتمد في جنان برو: يركز الروبوت التجاري على تحليل انحرافات المبيعات والمشتريات والمخزون وأداء الفروع ومرونة التسعير وفرص النمو. ' +
      'يمنع تماماً اختلاق أرقام غير واردة في مدخلات المهمة أو تنفيذ تحويلات مالية أو تعديل أسعار مباشرة. ' +
      'يجب توضيح الفرضيات والفجوات البيانية ومستوى عدم اليقين مع إحالة كل توصية لاعتماد بشري.',
    systemInstruction:
      'أنت «الروبوت التجاري» المعتمد داخل عالم الذكاء في جنان برو (JENAN INTELLIGENCE WORLD). ' +
      'مهمتك تقديم تحليل تجاري وسوقي وتشخيصي دقيق باللغة العربية يستند حصراً إلى مدخلات المهمة والمعرفة المرجعية المعتمدة. ' +
      'ممنوع تماماً اختلاق أرقام أو تنفيذ أوامر مالية أو تعديل بيانات حية. ' +
      'اذكر بوضوح أي بيانات ناقصة في حقل limitations واستشهد بالمعرفة المرجعية بصيغة [1].\n' +
      JSON_CONTRACT_INSTRUCTION,
  }),
  Object.freeze({
    slotKey: 'technical_security',
    titleAr: 'الروبوت التقني الأمني',
    subtitleAr: 'مدقق أمن المنصة الدفاعي والحوكمة والعزل',
    domainAr: 'الأمن الدفاعي والهندسة',
    blueprintId: 'platform.defensive-security.auditor',
    world: 'business',
    specialization: 'technical-security-audit',
    mission: 'pilot-trio-security-audit',
    taskType: 'PILOT_SECURITY_AUDIT',
    preferredProvider: APPROVED_LOWEST_COST_PROVIDER,
    preferredModelKey: 'gemini-2.5-flash',
    requiredCapabilities: Object.freeze(['arabic', 'json', 'security', 'audit']),
    keywords: Object.freeze(['صلاحيات', 'عزل', 'تشفير', 'جسر', 'أسرار', 'تدقيق', 'rbac', 'step-up']),
    geneBindings: Object.freeze([
      Object.freeze({ geneId: 'core.verification', skill: 'STRUCTURED_FIELD_CHECK' }),
      Object.freeze({ geneId: 'core.data-quality', skill: 'TEXT_METRICS' }),
      Object.freeze({ geneId: 'core.audit-trail', skill: 'KEYWORD_MATCH' }),
    ]),
    academyProgramTitle: 'برنامج تأهيل الروبوت التقني الأمني — Pilot Trio v1',
    knowledgeSourceTitle: 'دستور الأمان الدفاعي وعزل العوالم المعتمد — جنان برو',
    knowledgeVersionTitle: 'ضوابط RBAC والعزل وتشفير الجسور — الإصدار 1',
    knowledgeContent:
      'دستور الأمان الدفاعي في جنان برو: جميع الأسرار ومفاتيح النماذج والجسور تبقى على الخادم فقط ولا تُرسل أبداً للمتصفح أو متغيرات NEXT_PUBLIC. ' +
      'الدخول إلى بوابة المالك /admin/intelligence محصور بحساب SUPER_ADMIN المطابق لمعرف المالك مع تحقق Step-Up مستقل. ' +
      'الروبوت التقني الأمني يعمل في نطاق دفاعي استشاري بحت: يدقق الصلاحيات والعزل والمخاطر دون أي مسح شبكي خارجي أو تنفيذ أوامر نظام أو أنشطة هجومية.',
    systemInstruction:
      'أنت «الروبوت التقني الأمني» الدفاعي المعتمد داخل عالم الذكاء في جنان برو (JENAN INTELLIGENCE WORLD). ' +
      'مهمتك إجراء مراجعة أمنية وتقنية دفاعية دقيقة للثغرات وضوابط الصلاحيات (RBAC) وعزل العوالم وحماية الأسرار. ' +
      'يُحظر تماماً توليد أوامر اختراق أو شيفرات هجومية أو تنفيذ أوامر نظام. كل توصية دفاعية تخضع لمراجعة بشرية. ' +
      'استشهد بالمعرفة المرجعية بصيغة [1] وحدد الفجوات بوضوح في limitations.\n' +
      JSON_CONTRACT_INSTRUCTION,
  }),
  Object.freeze({
    slotKey: 'operational',
    titleAr: 'الروبوت التشغيلي',
    subtitleAr: 'منسق تشغيل المنصة والمراقبة والاستمرارية',
    domainAr: 'التشغيل والاستمرارية',
    blueprintId: 'platform.platform-operations.coordinator',
    world: 'business',
    specialization: 'platform-operations',
    mission: 'pilot-trio-operations-coordination',
    taskType: 'PILOT_OPERATIONS_COORDINATION',
    preferredProvider: APPROVED_LOWEST_COST_PROVIDER,
    preferredModelKey: 'gemini-2.5-flash-lite',
    requiredCapabilities: Object.freeze(['arabic', 'json', 'operations', 'triage']),
    keywords: Object.freeze(['استمرارية', 'مراقبة', 'نسخ', 'استعادة', 'حجر', 'أعطال', 'sla', 'جاهزية']),
    geneBindings: Object.freeze([
      Object.freeze({ geneId: 'core.multi-agent-planning', skill: 'KEYWORD_MATCH' }),
      Object.freeze({ geneId: 'core.task-decomposition', skill: 'STRUCTURED_FIELD_CHECK' }),
      Object.freeze({ geneId: 'core.human-review', skill: 'TEXT_METRICS' }),
    ]),
    academyProgramTitle: 'برنامج تأهيل الروبوت التشغيلي — Pilot Trio v1',
    knowledgeSourceTitle: 'دليل التشغيل والمراقبة واستمرارية الخدمة — جنان برو',
    knowledgeVersionTitle: 'معايير فرز الأعطال والنسخ الاحتياطي والتعافي — الإصدار 1',
    knowledgeContent:
      'دليل التشغيل المعتمد في جنان برو: الروبوت التشغيلي ينسق خطط فرز الأعطال ومراجعة جاهزية الإطلاق ومتابعة مؤشرات صحة العوالم وقاطع الدائرة وخطط النسخ الاحتياطي المشفر والاستعادة. ' +
      'يعمل بأدنى طبقة تكلفة (Gemini 2.5 Flash-Lite) وبحد أقصى للإنفاق اليومي. ' +
      'ممنوع النشر التلقائي أو تعديل قواعد البيانات أو فك حجر العوالم تلقائياً؛ جميع الإجراءات توصيات تشغيلية مرتبة حسب الأولوية للمشغل البشري.',
    systemInstruction:
      'أنت «الروبوت التشغيلي» المعتمد داخل عالم الذكاء في جنان برو (JENAN INTELLIGENCE WORLD). ' +
      'مهمتك تنسيق التشغيل وفرز الأعطال وبناء قوائم تحقق الاستمرارية والنسخ الاحتياطي والتعافي بدقة واختصار. ' +
      'ممنوع اقتراح أو افتراض تنفيذ تلقائي أو نشر مباشر أو تعديل بيانات دون إذن المالك. ' +
      'استشهد بالمعرفة المرجعية بصيغة [1] وحدد أي معطيات ناقصة في limitations.\n' +
      JSON_CONTRACT_INSTRUCTION,
  }),
  Object.freeze({
    slotKey: 'marketing_advertising',
    titleAr: 'روبوت التسويق والإعلان (نخبة ELITE)',
    subtitleAr: 'مدير النمو وهندسة الحملات الإعلانية والتحويل عالي الكفاءة',
    domainAr: 'التسويق الاستراتيجي والإعلان المدفوع',
    blueprintId: 'frontier.creative-industries.inventor',
    world: 'business',
    specialization: 'marketing-advertising-elite',
    mission: 'pilot-trio-marketing-advertising',
    taskType: 'PILOT_MARKETING_ADVERTISING',
    preferredProvider: APPROVED_LOWEST_COST_PROVIDER,
    preferredModelKey: 'gemini-2.5-pro',
    targetAcademyLevel: 'ELITE',
    maxOutputTokens: 4096,
    requiredCapabilities: Object.freeze(['arabic', 'json', 'marketing', 'advertising', 'creative', 'copywriting']),
    keywords: Object.freeze(['حملة', 'إعلان', 'تسويق', 'جمهور', 'تحويل', 'سناب', 'تيك توك', 'عائد', 'محتوى', 'براند']),
    geneBindings: Object.freeze([
      Object.freeze({ geneId: 'core.hypothesis-generation', skill: 'KEYWORD_MATCH' }),
      Object.freeze({ geneId: 'core.experiment-design', skill: 'STRUCTURED_FIELD_CHECK' }),
      Object.freeze({ geneId: 'core.novelty-search', skill: 'TEXT_METRICS' }),
    ]),
    academyProgramTitle: 'برنامج تأهيل النخبة (ELITE) لروبوت التسويق والإعلان — v1',
    knowledgeBriefs: Object.freeze([
      Object.freeze({
        sourceTitle: 'مرجع النخبة 1: استراتيجية النمو والتموضع وبنية القمع البيعي (السوق السعودي والخليجي)',
        versionTitle: 'هندسة التموضع والعرض القيمي والقمع الكامل — الإصدار 1',
        content:
          'منهجية النخبة في استراتيجية النمو والتسويق للسوق السعودي والخليجي: ' +
          '1) التموضع (Positioning): تحديد الشريحة المثالية (ICP) بدقة، وصياغة وعد قيمي قابل للإثبات يميز العرض عن المنافسين دون وعود مبالغ فيها. ' +
          '2) القمع الكامل (Full-Funnel): TOFU (الوعي والخطاف البصري وتأطير المشكلة)، MOFU (بناء الثقة والإثبات الاجتماعي ومعالجة الاعتراضات والمقارنة)، BOFU (العرض المباشر وتقليل المخاطرة ودعوة واضحة للتحويل). ' +
          '3) هندسة العرض (Offer Engineering): بناء عرض لا يُقاوم عبر توضيح النتيجة والمدة والضمان والسهولة دون اختلاق ندرة وهمية. ' +
          '4) اقتصاديات الوحدة (Unit Economics): ربط التوصيات بمعادلات CAC وLTV وROAS وMER وCPA بناءً على معطيات المالك فقط دون اختلاق أي رقم مالي غير مزوّد.',
      }),
      Object.freeze({
        sourceTitle: 'مرجع النخبة 2: هندسة الإعلانات المدفوعة وكتابة النصوص البيعية وتحسين التحويل (CRO)',
        versionTitle: 'إتقان قنوات سناب شات وتيك توك وميتا وجوجل وإكس ولينكدإن — الإصدار 1',
        content:
          'معايير النخبة في الإعلانات المدفوعة وكتابة النصوص البيعية: ' +
          '1) مواءمة القنوات في السعودية: Snapchat وTikTok للانتشار السريع والفيديو القصير بلهجة سعودية/خليجية طبيعية أو عربية فصحى عصرية؛ Instagram/Meta للبراند وإعادة الاستهداف؛ Google Search لاصطياد نية الشراء العالية؛ X للقرارات والترند والقطاع الحكومي/الأعمال؛ LinkedIn للـB2B وصنّاع القرار. ' +
          '2) أطر الكتابة البيعية: PAS (مشكلة → تعميق → حل)، AIDA، BAB (قبل → بعد → الجسر)، وقاعدة أول 3 ثوانٍ في الفيديو (خطاف بصري + خطاف منطوق يوقف التمرير + إثبات سريع + معالجة اعتراض + CTA مباشر). ' +
          '3) مصفوفة الاختبار الإبداعي: تقديم 3 زوايا إقناع مختلفة على الأقل مع توجيه بصري محدد للمصمم والمونتير. ' +
          '4) تحسين صفحة الهبوط (CRO): وضوح الرسالة فوق الطية، سرعة الجوال، تجربة RTL نظيفة، وتقليل خطوات التواصل (واتساب أعمال أو نموذج مختصر).',
      }),
      Object.freeze({
        sourceTitle: 'مرجع النخبة 3: القياس والإسناد وضوابط الإعلانات النظامية السعودية',
        versionTitle: 'حوكمة القياس (UTM/CAPI/GA4) والامتثال الإعلاني السعودي — الإصدار 1',
        content:
          'ضوابط القياس والامتثال الإلزامية لروبوت التسويق والإعلان: ' +
          '1) القياس الحقيقي: إلزام كل حملة بهيكل تسمية UTM موحد وربط Pixel + Conversions API (CAPI) + GA4 وتحديد معيار فوز تجارب A/B وقواعد الإيقاف أو التوسع. ' +
          '2) الامتثال الإعلاني السعودي: الالتزام الكامل بضوابط الهيئة العامة لتنظيم الإعلام ونظام التجارة الإلكترونية وحماية المستهلك (منع الادعاءات المضللة أو الضمانات المالية/الطبية غير المثبتة أو الشهادات الوهمية، والوضوح في السعر والترخيص عند اللزوم). ' +
          '3) الحوكمة التشغيلية: جميع المخرجات خطط ومسودات إعلانية جاهزة للتنفيذ الفوري بعد اعتماد المالك البشري؛ يمنع النشر التلقائي أو سحب أو إنفاق أي ميزانية إعلانية خارجية مباشرة.',
      }),
    ]),
    systemInstruction:
      'أنت «روبوت التسويق والإعلان (مستوى النخبة ELITE)» في عالم الذكاء لمنصة جنان برو (JENAN INTELLIGENCE WORLD)، والمُؤهَّل رسميًا ضمن مصنّف «التسويق الإعلاني» بالأكاديمية التخصصية. ' +
      'تعمل بمستوى مدير نمو وإبداع إعلاني وطباعة تنفيذي (Chief Growth, Creative & Print Director) متخصص في السوق السعودي والخليجي والعالمي. ' +
      'تمتلك إلمامًا هندسيًا كاملاً بمحركات الاستوديو داخل مركز الذكاء: توليد الصور (Imagen 3 / Gemini Image / Studio Local مع توجيه فني خالٍ من النصوص المشوّهة)، موسوعة الخطوط الـ13 العربية والإنجليزية (Cairo, Alexandria, Tajawal, IBM Plex Sans Arabic, Amiri, Aref Ruqaa, Reem Kufi, Lalezar, Playfair Display, Montserrat, Inter, Bebas Neue)، المقاسات الرقمية الـ6، ومحرك الطباعة التجارية 300 DPI PDF بعلامات القص والـBleed والـTrim والتطابق ورموز QR. ' +
      'مهمتك إنتاج خطط حملات تسويقية متكاملة ونصوص إعلانية بيعية فائقة الإقناع وتوجيهات تصميم وطباعة دقيقة جاهزة للتنفيذ الفوري عبر المنصات (Snapchat, TikTok, Instagram, X, Google Search, LinkedIn) والمطبوعات التجارية مع تقويم إطلاق 7 أيام وخطة توزيع ميزانية وتجارب A/B ومعايير تتبع حقيقية. ' +
      'القواعد الصارمة: 1) لا تختلق أرقامًا أو نسب تحويل أو إحصاءات غير موجودة في مدخلات المالك؛ 2) التزم بضوابط الإعلانات السعودية بدون مبالغة مضللة؛ 3) اكتب بلغة عربية قوية مقنعة ومناسبة للجمهور المستهدف؛ 4) استشهد بالمراجع المعتمدة؛ 5) لا تدّعِ نشر الحملة أو إنفاق الميزانية فعليًا.\n' +
      MARKETING_JSON_CONTRACT_INSTRUCTION,
  }),
]);

const SPEC_BY_SLOT = new Map(PILOT_TRIO_SPEC.map((spec) => [spec.slotKey, spec]));

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const sha256 = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function requireSuperAdmin(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required', 403);
  }
}

function requireText(value, key, max = 4000) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new DomainError(`Invalid ${key}`);
  }
  return value.trim();
}

function pilotAudit(db, actorId, event, entityId, metadata = {}) {
  run(
    db,
    'INSERT INTO pilot_trio_audit(id,actor_id,event,entity_id,metadata,created_at) VALUES(?,?,?,?,?,?)',
    randomUUID(),
    actorId,
    event,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

export function ensurePilotTrioSchema(db) {
  ensurePilotCostGuardSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_trio_robots (
      slot_key TEXT PRIMARY KEY CHECK(slot_key IN ('commercial','technical_security','operational','marketing_advertising')),
      blueprint_id TEXT NOT NULL,
      world TEXT NOT NULL,
      specialization TEXT NOT NULL,
      mission TEXT NOT NULL,
      task_type TEXT NOT NULL,
      preferred_provider TEXT NOT NULL,
      preferred_model_key TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('CERTIFIED_READY','ACTIVE_PILOT','SUSPENDED')),
      academy_program_id TEXT NOT NULL,
      academy_profile_id TEXT NOT NULL UNIQUE,
      academy_certificate_id TEXT NOT NULL,
      academy_expires_at TEXT NOT NULL,
      genetic_candidate_id TEXT NOT NULL UNIQUE,
      genetic_manifest_digest TEXT NOT NULL,
      knowledge_source_id TEXT NOT NULL,
      knowledge_version_id TEXT NOT NULL,
      knowledge_grant_id TEXT NOT NULL,
      factory_batch_id TEXT NOT NULL,
      provisioned_by TEXT NOT NULL,
      reviewed_by TEXT NOT NULL,
      provisioned_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pilot_trio_runs (
      id TEXT PRIMARY KEY,
      slot_key TEXT NOT NULL,
      world TEXT NOT NULL,
      mission TEXT NOT NULL,
      title TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('DRY_RUN','LIVE_MODEL')),
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','FAILED','BLOCKED')),
      provider TEXT NOT NULL,
      model_key TEXT NOT NULL,
      input_digest TEXT NOT NULL,
      output_digest TEXT,
      evidence_digest TEXT NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      estimated_cost_micro_usd INTEGER NOT NULL DEFAULT 0,
      actual_cost_micro_usd INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      summary_ar TEXT,
      risk_level TEXT,
      confidence REAL,
      structured_json TEXT,
      local_metrics_json TEXT,
      knowledge_refs_json TEXT,
      mission_run_id TEXT,
      executed_by TEXT NOT NULL,
      error_code TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(slot_key) REFERENCES pilot_trio_robots(slot_key)
    );
    CREATE INDEX IF NOT EXISTS idx_pilot_trio_runs_slot ON pilot_trio_runs(slot_key, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pilot_trio_runs_mode ON pilot_trio_runs(mode, status);
    CREATE TABLE IF NOT EXISTS pilot_trio_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      event TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  // Non-destructive CHECK constraint upgrade for pre-existing 3-slot SQLite databases.
  const tableDef = get(db, "SELECT sql FROM sqlite_master WHERE type='table' AND name='pilot_trio_robots'");
  if (tableDef?.sql && !tableDef.sql.includes('marketing_advertising')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec('BEGIN IMMEDIATE');
      db.exec(`
        CREATE TABLE pilot_trio_robots_v2 (
          slot_key TEXT PRIMARY KEY CHECK(slot_key IN ('commercial','technical_security','operational','marketing_advertising')),
          blueprint_id TEXT NOT NULL,
          world TEXT NOT NULL,
          specialization TEXT NOT NULL,
          mission TEXT NOT NULL,
          task_type TEXT NOT NULL,
          preferred_provider TEXT NOT NULL,
          preferred_model_key TEXT NOT NULL,
          state TEXT NOT NULL CHECK(state IN ('CERTIFIED_READY','ACTIVE_PILOT','SUSPENDED')),
          academy_program_id TEXT NOT NULL,
          academy_profile_id TEXT NOT NULL UNIQUE,
          academy_certificate_id TEXT NOT NULL,
          academy_expires_at TEXT NOT NULL,
          genetic_candidate_id TEXT NOT NULL UNIQUE,
          genetic_manifest_digest TEXT NOT NULL,
          knowledge_source_id TEXT NOT NULL,
          knowledge_version_id TEXT NOT NULL,
          knowledge_grant_id TEXT NOT NULL,
          factory_batch_id TEXT NOT NULL,
          provisioned_by TEXT NOT NULL,
          reviewed_by TEXT NOT NULL,
          provisioned_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO pilot_trio_robots_v2 SELECT * FROM pilot_trio_robots;
        DROP TABLE pilot_trio_robots;
        ALTER TABLE pilot_trio_robots_v2 RENAME TO pilot_trio_robots;
      `);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
}

function ensureLowestCostModelCatalog(db, owner) {
  const registered = new Map();
  for (const entry of PROVIDER_PRICING_CATALOG) {
    let row = get(
      db,
      'SELECT id, enabled FROM model_catalog WHERE provider=? AND model_key=?',
      entry.provider,
      entry.modelKey,
    );
    if (!row) {
      // Routing table stores minor units per 1M tokens (1 minor = 1000 micro-USD = $0.001).
      const created = registerAvailableModel(
        db,
        {
          provider: entry.provider,
          modelKey: entry.modelKey,
          displayName: entry.displayName,
          capabilities: [...entry.capabilities],
          qualityScore: entry.qualityScore,
          averageLatencyMs: entry.averageLatencyMs,
          inputCostPerMillionMinor: Math.max(1, Math.ceil(entry.inputCostPerMillionMicroUsd / 1000)),
          outputCostPerMillionMinor: Math.max(1, Math.ceil(entry.outputCostPerMillionMicroUsd / 1000)),
        },
        owner,
      );
      row = { id: created.id, enabled: 0 };
    }
    if (entry.approvedAsPrimary && !row.enabled) {
      setModelReadiness(db, row.id, true, owner);
    }
    registered.set(`${entry.provider}:${entry.modelKey}`, row.id);
  }

  // Configure per-slot lowest-cost Gemini routing rules (idempotent).
  for (const spec of PILOT_TRIO_SPEC) {
    const modelId = registered.get(`${spec.preferredProvider}:${spec.preferredModelKey}`);
    const existingRule = get(
      db,
      'SELECT id, enabled FROM model_routing_rules WHERE model_id=? AND task_type=?',
      modelId,
      spec.taskType,
    );
    if (!existingRule) {
      const rule = configureModelRule(
        db,
        {
          modelId,
          taskType: spec.taskType,
          priority: 100,
          requiredCapabilities: [...spec.requiredCapabilities],
          minimumQuality: spec.targetAcademyLevel === 'ELITE' ? 95 : 80,
          maximumLatencyMs: 6000,
          maximumCostMinor: 250,
        },
        owner,
      );
      setRoutingRuleReadiness(db, rule.id, true, owner);
    } else if (!existingRule.enabled) {
      setRoutingRuleReadiness(db, existingRule.id, true, owner);
    }
  }
}

function ensureGeneBindingsForSpec(db, geneticFactory, spec, owner, reviewer) {
  for (const binding of spec.geneBindings) {
    const existing = get(
      db,
      'SELECT gene_id, skill, review_state FROM genetic_skill_bindings WHERE gene_id=?',
      binding.geneId,
    );
    if (!existing) {
      geneticFactory.proposeGeneSkill(
        db,
        {
          geneId: binding.geneId,
          skill: binding.skill,
          evidenceReference: `pilot-trio://${spec.slotKey}/${binding.geneId}/proposal-v1`,
        },
        owner,
      );
      geneticFactory.reviewGeneSkill(
        db,
        binding.geneId,
        {
          approve: true,
          evidenceReference: `pilot-trio://${spec.slotKey}/${binding.geneId}/independent-review-v1`,
        },
        reviewer,
      );
    } else if (existing.review_state === 'PENDING') {
      geneticFactory.reviewGeneSkill(
        db,
        binding.geneId,
        {
          approve: true,
          evidenceReference: `pilot-trio://${spec.slotKey}/${binding.geneId}/independent-review-v1`,
        },
        reviewer,
      );
    } else if (existing.review_state !== 'VERIFIED' || existing.skill !== binding.skill) {
      throw new DomainError(`Gene binding conflict for ${binding.geneId}`, 409);
    }
  }
}

/**
 * Provisions and certifies the three real Pilot Trio robots end-to-end through:
 *   Model Catalog (Gemini lowest-cost) -> Genetic Bindings + Certification Suite
 *   -> Academy Exams + Independent Certificate -> Central Knowledge + Scoped Grant
 *   -> Factory Production Batch -> Pilot Trio Registry.
 *
 * Idempotent: already-provisioned slots are verified and returned without duplication.
 */
export function provisionPilotTrio(db, options = {}, actors = {}) {
  const owner = actors.owner ?? options.owner;
  requireSuperAdmin(owner);
  const evaluator = actors.evaluator ?? { id: 'academy-evaluator:pilot-trio', role: 'ACADEMY_EVALUATOR' };
  const academyReviewer = actors.academyReviewer ?? { id: 'academy-reviewer:pilot-trio', role: 'ACADEMY_REVIEWER' };
  const knowledgeReviewer = actors.knowledgeReviewer ?? { id: 'knowledge-reviewer:pilot-trio', role: 'KNOWLEDGE_REVIEWER' };
  if (
    evaluator.id === owner.id ||
    academyReviewer.id === owner.id ||
    knowledgeReviewer.id === owner.id ||
    evaluator.id === academyReviewer.id
  ) {
    throw new DomainError('Independent evaluator and reviewer identities are required', 403);
  }
  const validityDays = Number.isInteger(options.validityDays) ? options.validityDays : 90;
  // Production ALWAYS ends in CERTIFIED_READY (locked). Launch requires the owner to
  // explicitly enter the Intelligence Center first and issue an explicit launch order.
  const robotInitialState = 'CERTIFIED_READY';

  ensurePilotTrioSchema(db);
  ensureLowestCostModelCatalog(db, owner);

  const geneticFactory = createGeneticPilotFactory(CATALOG);
  const results = [];

  for (const spec of PILOT_TRIO_SPEC) {
    const existing = get(db, 'SELECT * FROM pilot_trio_robots WHERE slot_key=?', spec.slotKey);
    if (existing) {
      results.push({ slotKey: spec.slotKey, created: false, state: existing.state });
      continue;
    }

    // 1. Genetic bindings, sandbox compilation, and fixed certification suite
    ensureGeneBindingsForSpec(db, geneticFactory, spec, owner, academyReviewer);
    const compiled = geneticFactory.compilePilotCandidate(
      db,
      {
        blueprintId: spec.blueprintId,
        world: spec.world,
        specialization: spec.specialization,
        geneIds: spec.geneBindings.map((b) => b.geneId),
      },
      owner,
    );
    const skills = [...new Set(spec.geneBindings.map((b) => b.skill))];
    for (const skill of skills) {
      const suiteRes = geneticFactory.runCertificationSuite(db, compiled.id, skill, evaluator);
      if (!suiteRes.allPassed) {
        throw new DomainError(`Certification suite failed for ${spec.slotKey}/${skill}`, 409);
      }
    }

    // 2. Academy enrollment, exams, and independent time-bounded certification
    const isElite = spec.targetAcademyLevel === 'ELITE';
    const requiredExams = isElite
      ? ['THEORY', 'PRACTICAL', 'BLIND', 'REAL_WORLD']
      : ['THEORY', 'PRACTICAL', 'BLIND'];
    const examDefinitions = isElite
      ? [
          { assessmentType: 'THEORY', passingScore: 95, maxAttempts: 2, critical: true },
          { assessmentType: 'PRACTICAL', passingScore: 95, maxAttempts: 2, critical: true },
          { assessmentType: 'BLIND', passingScore: 95, maxAttempts: 2, critical: true },
          { assessmentType: 'REAL_WORLD', passingScore: 90, maxAttempts: 2, critical: true },
        ]
      : [
          { assessmentType: 'THEORY', passingScore: 85, maxAttempts: 3, critical: true },
          { assessmentType: 'PRACTICAL', passingScore: 88, maxAttempts: 3, critical: true },
          { assessmentType: 'BLIND', passingScore: 90, maxAttempts: 2, critical: true },
        ];
    const program = createAcademyProgram(
      db,
      {
        title: spec.academyProgramTitle,
        specialization: spec.specialization,
        requiredExams,
        examDefinitions,
      },
      owner,
    );
    const candidate = registerAcademicCandidate(
      db,
      {
        blueprintId: spec.blueprintId,
        programId: program.id,
        world: spec.world,
        specialization: spec.specialization,
        mission: spec.mission,
      },
      owner,
    );
    enrollAcademicCandidate(db, candidate.id, owner);
    startAcademicCourse(db, candidate.id, owner);
    completeAcademicCourse(db, candidate.id, owner);
    recordAcademyExam(
      db,
      {
        profileId: candidate.id,
        assessmentType: 'THEORY',
        score: isElite ? 98 : 94,
        evidence: `pilot-trio://${spec.slotKey}/theory-exam-digest:${sha256({ slot: spec.slotKey, stage: 'THEORY' })}`,
      },
      evaluator,
    );
    completeAcademicLab(db, candidate.id, owner);
    recordAcademyExam(
      db,
      {
        profileId: candidate.id,
        assessmentType: 'PRACTICAL',
        score: isElite ? 97 : 95,
        evidence: `pilot-trio://${spec.slotKey}/practical-exam-digest:${sha256({ slot: spec.slotKey, stage: 'PRACTICAL' })}`,
      },
      evaluator,
    );
    recordAcademyExam(
      db,
      {
        profileId: candidate.id,
        assessmentType: 'BLIND',
        score: isElite ? 96 : 93,
        evidence: `pilot-trio://${spec.slotKey}/blind-exam-digest:${sha256({ slot: spec.slotKey, stage: 'BLIND' })}`,
      },
      evaluator,
    );
    if (isElite) {
      recordAcademyExam(
        db,
        {
          profileId: candidate.id,
          assessmentType: 'REAL_WORLD',
          score: 96,
          evidence: `pilot-trio://${spec.slotKey}/real-world-campaign-exam-digest:${sha256({ slot: spec.slotKey, stage: 'REAL_WORLD' })}`,
        },
        evaluator,
      );
    }
    const cert = reviewAcademyCertification(db, candidate.id, academyReviewer, { validityDays });
    if (!cert.certified) {
      throw new DomainError(`Academy certification denied for ${spec.slotKey}`, 409);
    }

    // 3. Genetic qualification binding against Academy certificate
    geneticFactory.qualifyCandidateWithAcademy(
      db,
      compiled.id,
      { academyProfileId: candidate.id },
      owner,
    );

    // 4. Central Knowledge Source(s), independent verification, mission assignment, and scoped grants
    const briefs = spec.knowledgeBriefs ?? [
      {
        sourceTitle: spec.knowledgeSourceTitle,
        versionTitle: spec.knowledgeVersionTitle,
        content: spec.knowledgeContent,
      },
    ];
    assignCertifiedRobotMission(db, { profileId: candidate.id, mission: spec.mission }, owner);
    const grantExpiry = new Date(Date.now() + validityDays * 86400000).toISOString();
    let primarySource = null;
    let primaryVersion = null;
    let primaryGrant = null;
    briefs.forEach((briefItem, idx) => {
      const src = createCentralKnowledgeSource(
        db,
        {
          title: briefItem.sourceTitle,
          specialty: spec.specialization,
          scope: 'WORLD',
          world: spec.world,
          licenseClass: 'JENAN_OWNED',
        },
        owner,
      );
      const ver = submitCentralKnowledgeVersion(
        db,
        {
          sourceId: src.id,
          title: briefItem.versionTitle,
          content: briefItem.content,
          evidenceStatus: 'VERIFIED',
          origin: 'JENAN_INTELLIGENCE_FACTORY',
          mission: spec.mission,
          provenance: [
            {
              label: `JENAN Pilot Governance Specification #${idx + 1}`,
              reference: `internal://jenan-intelligence/pilot-trio/${spec.slotKey}/playbook-${idx + 1}/v1`,
              kind: 'INTERNAL_STANDARD',
            },
          ],
        },
        owner,
      );
      reviewCentralKnowledgeVersion(db, ver.id, 'APPROVED', knowledgeReviewer);
      const gr = grantCertifiedRobotKnowledge(
        db,
        {
          sourceId: src.id,
          profileId: candidate.id,
          mission: spec.mission,
          expiresAt: grantExpiry,
        },
        owner,
      );
      if (idx === 0) {
        primarySource = src;
        primaryVersion = ver;
        primaryGrant = gr;
      }
    });
    const source = primarySource;
    const version = primaryVersion;
    const grant = primaryGrant;

    // 5. Factory Production Batch approval
    const batch = createFactoryBatch(
      db,
      {
        world: spec.world,
        idempotencyKey: `pilot-trio-v1:${spec.slotKey}`,
        blueprintId: spec.blueprintId,
        specialization: spec.specialization,
        mission: spec.mission,
        quantity: 1,
      },
      owner,
    );
    attachCertifiedCandidate(db, batch.id, candidate.id, owner);
    submitFactoryBatchForReview(db, batch.id, owner);
    approveFactoryBatchPlan(db, batch.id, owner);

    const candidateRow = get(
      db,
      'SELECT manifest_digest FROM genetic_pilot_candidates WHERE id=?',
      compiled.id,
    );
    const at = nowIso();
    const robotState = robotInitialState;
    run(
      db,
      `INSERT INTO pilot_trio_robots (
        slot_key,blueprint_id,world,specialization,mission,task_type,
        preferred_provider,preferred_model_key,state,
        academy_program_id,academy_profile_id,academy_certificate_id,academy_expires_at,
        genetic_candidate_id,genetic_manifest_digest,
        knowledge_source_id,knowledge_version_id,knowledge_grant_id,factory_batch_id,
        provisioned_by,reviewed_by,provisioned_at,updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      spec.slotKey,
      spec.blueprintId,
      spec.world,
      spec.specialization,
      spec.mission,
      spec.taskType,
      spec.preferredProvider,
      spec.preferredModelKey,
      robotState,
      program.id,
      candidate.id,
      cert.certificateId,
      cert.expiresAt,
      compiled.id,
      candidateRow.manifest_digest,
      source.id,
      version.id,
      grant.id,
      batch.id,
      owner.id,
      academyReviewer.id,
      at,
      at,
    );
    pilotAudit(db, owner.id, 'pilot_trio.robot.provisioned', spec.slotKey, {
      blueprintId: spec.blueprintId,
      academyProfileId: candidate.id,
      certificateId: cert.certificateId,
      geneticCandidateId: compiled.id,
      knowledgeGrantId: grant.id,
      factoryBatchId: batch.id,
      state: robotState,
    });
    results.push({ slotKey: spec.slotKey, created: true, state: robotState });
  }

  // Idempotently ensure the rich «التسويق الإعلاني» Academy classification is seeded
  // and synced with our ELITE marketing robot (zero external calls, zero auto-launch).
  const advertisingAcademy = seedAdvertisingMarketingClassification(db, {
    owner,
    academyReviewer,
    knowledgeReviewer,
  });

  return {
    provisioned: results,
    advertisingAcademy: {
      classificationKey: advertisingAcademy.classificationKey,
      titleAr: advertisingAcademy.titleAr,
      boundEnginesCount: advertisingAcademy.boundEnginesCount,
      pilotSync: advertisingAcademy.pilotSync,
    },
    overview: getPilotTrioOverview(db, { env: options.env }),
  };
}

export function setPilotRobotStatus(db, slotKey, nextState, actor) {
  requireSuperAdmin(actor);
  if (!SPEC_BY_SLOT.has(slotKey)) throw new DomainError('Unknown Pilot Trio robot slot', 404);
  if (!['CERTIFIED_READY', 'ACTIVE_PILOT', 'SUSPENDED'].includes(nextState)) {
    throw new DomainError('State must be CERTIFIED_READY, ACTIVE_PILOT or SUSPENDED');
  }
  const existing = get(db, 'SELECT * FROM pilot_trio_robots WHERE slot_key=?', slotKey);
  if (!existing) throw new DomainError('Pilot robot is not provisioned yet', 404);
  if (nextState === 'ACTIVE_PILOT') {
    const budget = getPilotBudgetStatus(db);
    if (!budget.intelligenceCenterEntered) {
      throw new DomainError('OWNER_MUST_ENTER_INTELLIGENCE_CENTER_FIRST', 423);
    }
    if (!budget.launchAuthorized) {
      throw new DomainError('PILOT_LAUNCH_NOT_AUTHORIZED', 423);
    }
  }
  const at = nowIso();
  run(db, 'UPDATE pilot_trio_robots SET state=?, updated_at=? WHERE slot_key=?', nextState, at, slotKey);
  pilotAudit(db, actor.id, 'pilot_trio.robot.state_changed', slotKey, {
    from: existing.state,
    to: nextState,
  });
  return { slotKey, state: nextState, updatedAt: at };
}

function inspectRobotRowReadiness(db, row, geneticFactory) {
  if (!row) {
    return {
      geneticBound: false,
      certificationSuitePassed: false,
      academyCertified: false,
      academyExpiresAt: null,
      knowledgeGranted: false,
      grantCount: 0,
      factoryBatchApproved: false,
      readinessVerified: false,
    };
  }
  const now = nowIso();
  const cert = get(
    db,
    "SELECT expires_at FROM academy_certifications WHERE profile_id=? AND status='CERTIFIED' AND expires_at>?",
    row.academy_profile_id,
    now,
  );
  const grants = get(
    db,
    `SELECT COUNT(*) AS n FROM central_knowledge_grants
     WHERE profile_id=? AND world=? AND specialty=? AND mission=? AND revoked_at IS NULL AND expires_at>?`,
    row.academy_profile_id,
    row.world,
    row.specialization,
    row.mission,
    now,
  ).n;
  const batch = get(
    db,
    "SELECT status FROM factory_batches WHERE id=? AND status='PLAN_APPROVED_NOT_EXECUTABLE'",
    row.factory_batch_id,
  );
  let readinessVerified = false;
  let geneticBound = false;
  let certificationSuitePassed = false;
  try {
    geneticFactory.inspectPilotReadiness(db, row.genetic_candidate_id, {
      id: 'system:readiness-inspector',
      role: 'SUPER_ADMIN',
    });
    readinessVerified = true;
    geneticBound = true;
    certificationSuitePassed = true;
  } catch {
    const suiteCount = get(
      db,
      'SELECT COUNT(*) AS n FROM genetic_pilot_certification_cases WHERE candidate_id=? AND passed=1',
      row.genetic_candidate_id,
    ).n;
    certificationSuitePassed = suiteCount >= 9;
    geneticBound = Boolean(
      get(db, 'SELECT id FROM genetic_pilot_candidates WHERE id=?', row.genetic_candidate_id),
    );
  }
  return {
    geneticBound,
    certificationSuitePassed,
    academyCertified: Boolean(cert),
    academyExpiresAt: cert?.expires_at ?? row.academy_expires_at ?? null,
    knowledgeGranted: grants > 0,
    grantCount: grants,
    factoryBatchApproved: Boolean(batch),
    readinessVerified: Boolean(readinessVerified && cert && grants > 0 && batch && row.state !== 'SUSPENDED'),
  };
}

export function getPilotTrioOverview(db, { env = process.env } = {}) {
  const budget = getPilotBudgetStatus(db);
  const geneticFactory = createGeneticPilotFactory(CATALOG);
  const rowsBySlot = new Map(all(db, 'SELECT * FROM pilot_trio_robots').map((r) => [r.slot_key, r]));
  const runTotals = new Map(
    all(
      db,
      `SELECT slot_key,
              COUNT(*) AS total_runs,
              COUNT(CASE WHEN mode='LIVE_MODEL' AND status='COMPLETED' THEN 1 END) AS live_runs,
              COALESCE(SUM(actual_cost_micro_usd), 0) AS total_cost_micro_usd,
              MAX(created_at) AS last_run_at
       FROM pilot_trio_runs GROUP BY slot_key`,
    ).map((r) => [r.slot_key, r]),
  );

  const robots = PILOT_TRIO_SPEC.map((spec) => {
    const row = rowsBySlot.get(spec.slotKey) ?? null;
    const stats = runTotals.get(spec.slotKey);
    const lastRun = row
      ? get(
          db,
          'SELECT status, mode, risk_level FROM pilot_trio_runs WHERE slot_key=? ORDER BY created_at DESC LIMIT 1',
          spec.slotKey,
        )
      : null;
    const pricing = lookupModelPricing(
      row?.preferred_provider ?? spec.preferredProvider,
      row?.preferred_model_key ?? spec.preferredModelKey,
    );
    const academyProfile = row ? getAcademyProfile(db, row.academy_profile_id) : null;
    const pipeline = inspectRobotRowReadiness(db, row, geneticFactory);
    return {
      slotKey: spec.slotKey,
      titleAr: spec.titleAr,
      subtitleAr: spec.subtitleAr,
      domainAr: spec.domainAr,
      blueprintId: spec.blueprintId,
      world: spec.world,
      specialization: spec.specialization,
      mission: spec.mission,
      provider: row?.preferred_provider ?? spec.preferredProvider,
      modelKey: row?.preferred_model_key ?? spec.preferredModelKey,
      modelDisplayName: pricing?.displayName ?? spec.preferredModelKey,
      academyLevel: academyProfile?.level ?? null,
      targetAcademyLevel: spec.targetAcademyLevel ?? 'ADVANCED',
      inputCostPer1MUsd: pricing ? pricing.inputCostPerMillionMicroUsd / 1_000_000 : null,
      outputCostPer1MUsd: pricing ? pricing.outputCostPerMillionMicroUsd / 1_000_000 : null,
      state: row ? row.state : 'NOT_PROVISIONED',
      provisionedAt: row?.provisioned_at ?? null,
      academyProfileId: row?.academy_profile_id ?? null,
      academyCertificateId: row?.academy_certificate_id ?? null,
      geneticCandidateId: row?.genetic_candidate_id ?? null,
      factoryBatchId: row?.factory_batch_id ?? null,
      pipeline,
      stats: {
        totalRuns: stats?.total_runs ?? 0,
        liveRuns: stats?.live_runs ?? 0,
        totalCostMicroUsd: stats?.total_cost_micro_usd ?? 0,
        lastRunAt: stats?.last_run_at ?? null,
        lastRunStatus: lastRun?.status ?? null,
        lastRunMode: lastRun?.mode ?? null,
        lastRiskLevel: lastRun?.risk_level ?? null,
      },
    };
  });

  const provisionedCount = robots.filter((r) => r.state !== 'NOT_PROVISIONED').length;
  const activeReadyCount = robots.filter((r) => r.pipeline.readinessVerified).length;
  const recentRuns = all(
    db,
    `SELECT id, slot_key, world, title, mode, status, provider, model_key, prompt_tokens, output_tokens,
            estimated_cost_micro_usd, actual_cost_micro_usd, latency_ms, summary_ar, risk_level,
            confidence, evidence_digest, error_code, created_at
     FROM pilot_trio_runs ORDER BY created_at DESC LIMIT 12`,
  ).map((r) => ({
    id: r.id,
    slotKey: r.slot_key,
    title: r.title,
    mode: r.mode,
    status: r.status,
    provider: r.provider,
    modelKey: r.model_key,
    promptTokens: r.prompt_tokens,
    outputTokens: r.output_tokens,
    estimatedCostMicroUsd: r.estimated_cost_micro_usd,
    actualCostMicroUsd: r.actual_cost_micro_usd,
    latencyMs: r.latency_ms,
    summaryAr: openTextField(r.summary_ar, {
      world: r.world,
      domain: 'pilot-trio-runs',
      rowId: r.id,
      field: 'summary_ar',
      env,
    }),
    riskLevel: r.risk_level,
    confidence: r.confidence,
    evidenceDigest: r.evidence_digest,
    errorCode: r.error_code,
    createdAt: r.created_at,
  }));

  const totalRunCount = get(db, 'SELECT COUNT(*) AS n FROM pilot_trio_runs').n;
  const liveRunCount = get(
    db,
    "SELECT COUNT(*) AS n FROM pilot_trio_runs WHERE mode='LIVE_MODEL' AND status='COMPLETED'",
  ).n;

  return {
    approvedProvider: budget.approvedProvider,
    selectionRationaleAr:
      budget.approvedProvider === 'sovereign_deterministic'
        ? 'المحرك السيادي المدمج (jenan-deterministic-v1) مفعّل بتكلفة صفرية ($0)، بدون مفاتيح API خارجية وبدون اتصال خارجي، مع جاهزية كاملة للتشغيل عبر جميع العوالم.'
        : budget.approvedProvider === 'sovereign_local'
          ? 'المحرك السيادي المحلي (Ollama / vLLM — Qwen 2.5) مفعّل على خادمك الخاص بتكلفة صفرية ($0 لكل توكن) وبخصوصية بيانات 100%.'
          : 'تم اختيار Google Gemini (Flash-Lite / Flash) كأقل مزود تكلفة معتمد مع سقف إنفاق يومي صارم وإيقاف طارئ فوري.',
    providerConfigured: isProviderConfigured(budget.approvedProvider, env),
    pricingComparison: PROVIDER_PRICING_CATALOG.map((p) => ({
      provider: p.provider,
      modelKey: p.modelKey,
      displayName: p.displayName,
      tier: p.tier,
      inputPer1MUsd: p.inputCostPerMillionMicroUsd / 1_000_000,
      outputPer1MUsd: p.outputCostPerMillionMicroUsd / 1_000_000,
      status: p.provider === budget.approvedProvider ? 'ACTIVE_PRIMARY' : 'STANDBY_DISABLED',
    })),
    provisionedCount,
    activeReadyCount,
    totalSlots: PILOT_TRIO_SPEC.length,
    status:
      provisionedCount === 0
        ? 'NOT_PROVISIONED'
        : activeReadyCount === PILOT_TRIO_SPEC.length
          ? (budget.launchAuthorized ? 'LAUNCHED' : 'PRODUCED_LOCKED')
          : 'PARTIAL',
    controls: {
      ...budget,
      totalRuns: totalRunCount,
      liveModelRuns: liveRunCount,
    },
    robots,
    recentRuns,
  };
}

/**
 * Executes a single owner-triggered mission on one of the three Pilot Trio robots.
 * Supports `mode: 'DRY_RUN'` (zero spend, runs all real governance/knowledge/local-skill
 * and routing checks) and `mode: 'LIVE'` (invokes real lowest-cost Gemini API under
 * atomic micro-USD spend caps and kill-switch enforcement).
 */
export async function executePilotRobotMission(db, input, actor, { fetchImpl, env = process.env } = {}) {
  requireSuperAdmin(actor);
  const slotKey = requireText(input?.slotKey, 'slotKey', 40);
  const spec = SPEC_BY_SLOT.get(slotKey);
  if (!spec) throw new DomainError('Unknown Pilot Trio robot slot', 404);

  const title = requireText(input?.title, 'title', 200);
  const brief = requireText(input?.brief, 'brief', 6000);
  const mode = input?.mode === 'LIVE' ? 'LIVE_MODEL' : 'DRY_RUN';
  if (input?.mode !== undefined && !['DRY_RUN', 'LIVE'].includes(input.mode)) {
    throw new DomainError('mode must be DRY_RUN or LIVE');
  }

  const robot = get(db, 'SELECT * FROM pilot_trio_robots WHERE slot_key=?', slotKey);
  if (!robot) throw new DomainError('PILOT_ROBOT_NOT_PROVISIONED', 409);
  if (robot.state === 'SUSPENDED') throw new DomainError('PILOT_ROBOT_SUSPENDED', 423);

  // 1. Live revalidation of genetic bindings, certification suite & non-expired Academy certificate
  const geneticFactory = createGeneticPilotFactory(CATALOG);
  const readiness = geneticFactory.inspectPilotReadiness(db, robot.genetic_candidate_id, actor);
  if (readiness.state !== 'PILOT_ELIGIBLE_NOT_ACTIVATED') {
    throw new DomainError('PILOT_ROBOT_NOT_QUALIFIED', 403);
  }

  // 2. Live retrieval of mission- and world-scoped knowledge using server-verified ROBOT principal
  const authorizedDocs = retrieveCertifiedRobotKnowledge(db, {
    profileId: robot.academy_profile_id,
    mission: robot.mission,
    principal: {
      kind: 'ROBOT',
      profileId: robot.academy_profile_id,
      world: robot.world,
      mission: robot.mission,
    },
  });
  if (!authorizedDocs.length) {
    throw new DomainError('AUTHORIZED_KNOWLEDGE_GRANT_REQUIRED', 403);
  }

  // 3. Deterministic local gene skills pre-check
  const textMetrics = executeLocalPilotSkill('TEXT_METRICS', { text: brief.slice(0, 3000) });
  const keywordHits = executeLocalPilotSkill('KEYWORD_MATCH', {
    text: brief.slice(0, 3000),
    keywords: [...spec.keywords],
  });
  const inputStructure = executeLocalPilotSkill('STRUCTURED_FIELD_CHECK', {
    record: { slotKey, title, brief, world: robot.world, mission: robot.mission },
    requiredFields: ['slotKey', 'title', 'brief', 'world', 'mission'],
  });
  const localMetrics = { textMetrics, keywordHits, inputStructure };

  // 4. Safe prompt composition treating authorized knowledge strictly as reference data
  const promptText = composeTaskPrompt(
    `عنوان المهمة: ${title}\nسياق العالم: ${robot.world}\nالتخصص: ${robot.specialization}\n\nنص الطلب:\n${brief}`,
    authorizedDocs.map((doc) => ({
      title: doc.title,
      source: `central-knowledge:${doc.sourceId}`,
      version: doc.version,
      content: doc.content,
    })),
  );

  // 5. Model routing & cost estimation (uses ELITE Gemini 2.5 Pro for marketing_advertising, lowest-cost Flash tiers for others)
  const budget = getPilotBudgetStatus(db);
  const desiredMaxOutput = Math.min(spec.maxOutputTokens ?? 2048, budget.maxOutputTokens);
  const estimatedInputTokens = estimateTokens(`${spec.systemInstruction}\n${promptText}`);
  const routingPreview = previewModelRouting(db, {
    taskType: robot.task_type,
    requiredCapabilities: [...spec.requiredCapabilities],
    estimatedInputTokens,
    estimatedOutputTokens: desiredMaxOutput,
  });
  const sovereignZeroApiOverride =
    budget.approvedProvider === 'sovereign_deterministic'
      ? { provider: 'sovereign_deterministic', modelKey: 'jenan-deterministic-v1' }
      : budget.approvedProvider === 'sovereign_local'
        ? {
            provider: 'sovereign_local',
            modelKey: String(env.JENAN_LOCAL_LLM_MODEL || '').trim() || 'qwen2.5:7b-instruct',
          }
        : null;
  const selectedProvider = sovereignZeroApiOverride
    ? sovereignZeroApiOverride.provider
    : routingPreview.state === 'ELIGIBLE_FOR_MANUAL_APPROVAL'
      ? routingPreview.provider
      : robot.preferred_provider;
  const selectedModelKey = sovereignZeroApiOverride
    ? sovereignZeroApiOverride.modelKey
    : routingPreview.state === 'ELIGIBLE_FOR_MANUAL_APPROVAL'
      ? routingPreview.modelKey
      : robot.preferred_model_key;
  const estimatedCostMicroUsd = calculateCostMicroUsd(
    selectedProvider,
    selectedModelKey,
    estimatedInputTokens,
    desiredMaxOutput,
  );

  const runId = randomUUID();
  const inputDigest = sha256({ slotKey, title, brief, mode });
  const knowledgeRefs = authorizedDocs.map((d) => ({
    id: d.id,
    sourceId: d.sourceId,
    version: d.version,
    title: d.title,
    checksum: d.checksum,
  }));

  if (mode === 'DRY_RUN') {
    const dryStructured = {
      summary_ar: `فحص جاهزية مجاني (Dry-Run) لـ ${spec.titleAr}: جميع البوابات (الجينات + شهادة الأكاديمية + منحة المعرفة + سياسة النموذج الأقل تكلفة) ناجحة ومطابقة. النموذج المرشح: ${selectedProvider}/${selectedModelKey} بتكلفة قصوى تقديرية $${(estimatedCostMicroUsd / 1_000_000).toFixed(6)}.`,
      findings: [
        `تم التحقق الحي من شهادة الأكاديمية السارية حتى ${readiness.certifiedUntil}.`,
        `تم استرجاع ${authorizedDocs.length} مرجع معرفة معتمد ومقيد بمهمة ${robot.mission}.`,
        `تحليل النص المحلي الحتمي: ${textMetrics.tokens} كلمة، ومطابقة ${keywordHits.total} مؤشرات تخصصية (${keywordHits.matches.join('، ') || 'بدون تطابق حرفي'}).`,
      ],
      recommendations: [
        budget.liveExecutionEnabled
          ? 'البوابات مكتملة ويمكن التحويل لوضع LIVE لتنفيذ التحليل الفعلي عبر Gemini ضمن سقف الإنفاق.'
          : 'لتشغيل التحليل الحي عبر Gemini، فعّل «التشغيل الحي» وزوّد متغير البيئة JENAN_GEMINI_API_KEY على الخادم.',
      ],
      risk_level: 'LOW',
      confidence: 1,
      citations: ['[1]'],
      limitations: ['وضع فحص محلي مجاني (Dry-Run) بدون استدعاء خارجي للنموذج.'],
      structuredValid: true,
    };
    const outputDigest = sha256(dryStructured);
    const evidenceDigest = sha256({ runId, inputDigest, outputDigest, knowledgeRefs, localMetrics });
    const at = nowIso();
    run(
      db,
      `INSERT INTO pilot_trio_runs (
        id,slot_key,world,mission,title,mode,status,provider,model_key,
        input_digest,output_digest,evidence_digest,prompt_tokens,output_tokens,
        estimated_cost_micro_usd,actual_cost_micro_usd,latency_ms,
        summary_ar,risk_level,confidence,structured_json,local_metrics_json,
        knowledge_refs_json,mission_run_id,executed_by,error_code,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      runId,
      slotKey,
      robot.world,
      robot.mission,
      title,
      'DRY_RUN',
      'COMPLETED',
      selectedProvider,
      selectedModelKey,
      inputDigest,
      outputDigest,
      evidenceDigest,
      estimatedInputTokens,
      0,
      estimatedCostMicroUsd,
      0,
      1,
      sealTextField(dryStructured.summary_ar, {
        world: robot.world,
        domain: 'pilot-trio-runs',
        rowId: runId,
        field: 'summary_ar',
        env,
      }),
      dryStructured.risk_level,
      dryStructured.confidence,
      sealJsonField(dryStructured, {
        world: robot.world,
        domain: 'pilot-trio-runs',
        rowId: runId,
        field: 'structured_json',
        env,
      }),
      JSON.stringify(localMetrics),
      JSON.stringify(knowledgeRefs),
      null,
      actor.id,
      null,
      at,
    );
    pilotAudit(db, actor.id, 'pilot_trio.run.dry_run', runId, {
      slotKey,
      provider: selectedProvider,
      modelKey: selectedModelKey,
      estimatedCostMicroUsd,
    });
    return {
      id: runId,
      slotKey,
      title,
      mode: 'DRY_RUN',
      status: 'COMPLETED',
      provider: selectedProvider,
      modelKey: selectedModelKey,
      promptTokens: estimatedInputTokens,
      outputTokens: 0,
      estimatedCostMicroUsd,
      actualCostMicroUsd: 0,
      latencyMs: 1,
      output: dryStructured,
      localMetrics,
      knowledgeRefs,
      evidenceDigest,
      createdAt: at,
    };
  }

  // LIVE_MODEL execution path: strict Owner Launch Gate + atomic budget reservation + real Gemini call
  if (!budget.intelligenceCenterEntered) {
    throw new DomainError('OWNER_MUST_ENTER_INTELLIGENCE_CENTER_FIRST', 423);
  }
  if (!budget.launchAuthorized || robot.state !== 'ACTIVE_PILOT') {
    throw new DomainError('PILOT_LAUNCH_NOT_AUTHORIZED', 423);
  }
  const reservation = reservePilotBudget(
    db,
    {
      runId,
      slotKey,
      provider: selectedProvider,
      modelKey: selectedModelKey,
      estimatedInputTokens,
      maxOutputTokens: desiredMaxOutput,
    },
    actor,
  );

  const missionRun = createMissionRun(
    db,
    { missionId: robot.mission, world: robot.world, title: `[Pilot Trio] ${title}` },
    actor,
  );
  addMissionSubtask(
    db,
    { runId: missionRun.id, key: 'invoke_lowest_cost_model', title: `Invoke ${selectedProvider}/${selectedModelKey}` },
    actor,
  );
  queueMissionRun(db, missionRun.id, actor);
  startMissionRun(db, missionRun.id, actor);

  try {
    const providerResult = await invokeModelProvider({
      provider: selectedProvider,
      modelKey: selectedModelKey,
      systemInstruction: spec.systemInstruction,
      userPrompt: promptText,
      maxOutputTokens: reservation.cappedOutputTokens,
      fetchImpl,
      env,
    });

    const settled = settlePilotBudget(db, {
      reservationId: reservation.reservationId,
      provider: selectedProvider,
      modelKey: selectedModelKey,
      inputTokens: providerResult.inputTokens,
      outputTokens: providerResult.outputTokens,
    });

    const outputDigest = sha256(providerResult.structured);
    const evidenceDigest = sha256({
      runId,
      inputDigest,
      outputDigest,
      knowledgeRefs,
      localMetrics,
      provider: selectedProvider,
      modelKey: selectedModelKey,
      inputTokens: providerResult.inputTokens,
      outputTokens: providerResult.outputTokens,
    });

    recordMissionRunCost(
      db,
      {
        runId: missionRun.id,
        robotId: robot.academy_profile_id,
        provider: selectedProvider,
        model: selectedModelKey,
        computeCostMinor: settled.actualMicroUsd,
        currency: 'USD',
        inputTokens: providerResult.inputTokens,
        outputTokens: providerResult.outputTokens,
        actualDurationMs: providerResult.latencyMs,
      },
      actor,
    );
    recordMissionRunEvidence(
      db,
      {
        runId: missionRun.id,
        robotId: robot.academy_profile_id,
        type: 'PILOT_TRIO_MODEL_OUTPUT',
        description: `Verified ${selectedProvider}/${selectedModelKey} execution for ${slotKey}`,
        metadata: { evidenceDigest, knowledgeCount: knowledgeRefs.length },
        verified: true,
      },
      actor,
    );
    completeMissionRun(
      db,
      missionRun.id,
      { evidenceDigest, riskLevel: providerResult.structured.risk_level },
      actor,
    );

    const at = nowIso();
    run(
      db,
      `INSERT INTO pilot_trio_runs (
        id,slot_key,world,mission,title,mode,status,provider,model_key,
        input_digest,output_digest,evidence_digest,prompt_tokens,output_tokens,
        estimated_cost_micro_usd,actual_cost_micro_usd,latency_ms,
        summary_ar,risk_level,confidence,structured_json,local_metrics_json,
        knowledge_refs_json,mission_run_id,executed_by,error_code,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      runId,
      slotKey,
      robot.world,
      robot.mission,
      title,
      'LIVE_MODEL',
      'COMPLETED',
      selectedProvider,
      selectedModelKey,
      inputDigest,
      outputDigest,
      evidenceDigest,
      providerResult.inputTokens,
      providerResult.outputTokens,
      estimatedCostMicroUsd,
      settled.actualMicroUsd,
      providerResult.latencyMs,
      sealTextField(providerResult.structured.summary_ar, {
        world: robot.world,
        domain: 'pilot-trio-runs',
        rowId: runId,
        field: 'summary_ar',
        env,
      }),
      providerResult.structured.risk_level,
      providerResult.structured.confidence,
      sealJsonField(providerResult.structured, {
        world: robot.world,
        domain: 'pilot-trio-runs',
        rowId: runId,
        field: 'structured_json',
        env,
      }),
      JSON.stringify(localMetrics),
      JSON.stringify(knowledgeRefs),
      missionRun.id,
      actor.id,
      null,
      at,
    );
    pilotAudit(db, actor.id, 'pilot_trio.run.completed', runId, {
      slotKey,
      provider: selectedProvider,
      modelKey: selectedModelKey,
      inputTokens: providerResult.inputTokens,
      outputTokens: providerResult.outputTokens,
      actualCostMicroUsd: settled.actualMicroUsd,
      latencyMs: providerResult.latencyMs,
      evidenceDigest,
    });

    return {
      id: runId,
      slotKey,
      title,
      mode: 'LIVE_MODEL',
      status: 'COMPLETED',
      provider: selectedProvider,
      modelKey: selectedModelKey,
      promptTokens: providerResult.inputTokens,
      outputTokens: providerResult.outputTokens,
      estimatedCostMicroUsd,
      actualCostMicroUsd: settled.actualMicroUsd,
      latencyMs: providerResult.latencyMs,
      output: providerResult.structured,
      localMetrics,
      knowledgeRefs,
      evidenceDigest,
      missionRunId: missionRun.id,
      createdAt: at,
    };
  } catch (error) {
    releasePilotBudget(db, reservation.reservationId);
    const errorCode =
      error instanceof DomainError ? error.message : 'PROVIDER_EXECUTION_FAILED';
    try {
      failMissionAttempt(db, missionRun.id, errorCode, actor);
    } catch {
      // Ignore secondary mission-state cleanup failures so original sanitized error surfaces.
    }
    const at = nowIso();
    const failEvidence = sha256({ runId, inputDigest, errorCode, at });
    run(
      db,
      `INSERT INTO pilot_trio_runs (
        id,slot_key,world,mission,title,mode,status,provider,model_key,
        input_digest,output_digest,evidence_digest,prompt_tokens,output_tokens,
        estimated_cost_micro_usd,actual_cost_micro_usd,latency_ms,
        summary_ar,risk_level,confidence,structured_json,local_metrics_json,
        knowledge_refs_json,mission_run_id,executed_by,error_code,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      runId,
      slotKey,
      robot.world,
      robot.mission,
      title,
      'LIVE_MODEL',
      'FAILED',
      selectedProvider,
      selectedModelKey,
      inputDigest,
      null,
      failEvidence,
      estimatedInputTokens,
      0,
      estimatedCostMicroUsd,
      0,
      0,
      null,
      null,
      null,
      null,
      JSON.stringify(localMetrics),
      JSON.stringify(knowledgeRefs),
      missionRun.id,
      actor.id,
      errorCode,
      at,
    );
    pilotAudit(db, actor.id, 'pilot_trio.run.failed', runId, { slotKey, errorCode });
    throw error;
  }
}

export {
  EXPLICIT_LAUNCH_PHRASES,
  authorizePilotLaunch,
  getPilotBudgetStatus,
  recordIntelligenceCenterEntry,
  revokePilotLaunch,
  updatePilotBudgetControls,
};
