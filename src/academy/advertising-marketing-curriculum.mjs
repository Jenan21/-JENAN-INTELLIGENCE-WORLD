/**
 * JENAN INTELLIGENCE WORLD — «التسويق الإعلاني» (Advertising & Creative Marketing)
 * Master Academy Classification Specification.
 *
 * Consolidates ALL creative, image-generation, bilingual Arabic/English typography,
 * multi-format digital layout, 300-DPI commercial print pre-press, QR conversion,
 * copywriting, paid media buying, attribution, and Saudi advertising compliance
 * engines and playbooks into one authoritative, reusable Academy track.
 *
 * Any future robot requested with marketing, advertising, print, typography, branding,
 * or creative traits is matched, enrolled, trained, drilled, and certified here.
 */
import { listRegisteredFonts } from '../creative/font-registry.mjs';
import { CREATIVE_FORMATS, CREATIVE_LAYOUTS, CREATIVE_THEMES } from '../creative/format-presets.mjs';
import { IMAGE_MODELS } from '../creative/image-provider.mjs';

export const ADVERTISING_CLASSIFICATION_KEY = 'advertising_marketing';
export const ADVERTISING_SPECIALIZATION = 'advertising-marketing';
export const ADVERTISING_TITLE_AR = 'التسويق الإعلاني';
export const ADVERTISING_TITLE_EN = 'Advertising & Creative Marketing';
export const ADVERTISING_CURRICULUM_VERSION = '1.0.0';

export const ADVERTISING_RECOMMENDED_BLUEPRINTS = Object.freeze([
  Object.freeze({
    blueprintId: 'frontier.creative-industries.inventor',
    roleAr: 'مدير إبداعي ومبتكر حملات إعلانية متكاملة (الافتراضي للنخبة ELITE)',
    recommendedTier: 'ELITE',
  }),
  Object.freeze({
    blueprintId: 'frontier.creative-industries.coordinator',
    roleAr: 'منسق إنتاج الباقات الرقمية والمطبوعات التجارية متعددة المقاسات',
    recommendedTier: 'EXPERT',
  }),
  Object.freeze({
    blueprintId: 'frontier.creative-industries.analyst',
    roleAr: 'محلل الإعلانات المدفوعة والتحويل واقتصاديات القمع البيعي',
    recommendedTier: 'ADVANCED',
  }),
  Object.freeze({
    blueprintId: 'frontier.creative-industries.auditor',
    roleAr: 'مدقق الهوية البصرية وجودة الطباعة 300 DPI والامتثال الإعلاني السعودي',
    recommendedTier: 'EXPERT',
  }),
  Object.freeze({
    blueprintId: 'frontier.industrial-design.inventor',
    roleAr: 'مصمم المطبوعات والهوية والتغليف والمواد المعرضية الفاخرة',
    recommendedTier: 'EXPERT',
  }),
  Object.freeze({
    blueprintId: 'platform.market-intelligence.analyst',
    roleAr: 'محلل السوق والتموضع التنافسي وهندسة العروض',
    recommendedTier: 'ADVANCED',
  }),
]);

export const ADVERTISING_MATCH_KEYWORDS = Object.freeze([
  // Arabic domain keywords
  'تسويق',
  'التسويق',
  'إعلان',
  'اعلان',
  'إعلاني',
  'اعلاني',
  'الإعلاني',
  'دعاية',
  'حملة',
  'حملات',
  'طباعة',
  'مطبوعات',
  'بوستر',
  'فلاير',
  'بروشور',
  'كرت',
  'كروت',
  'رول اب',
  'منيو',
  'تصميم',
  'مصمم',
  'خطوط',
  'تايبوجرافي',
  'صور',
  'تصوير',
  'هوية',
  'براند',
  'محتوى',
  'كتابة اعلانية',
  'كتابة إعلانية',
  'نصوص بيعية',
  'سناب',
  'تيك توك',
  'انستغرام',
  'انستقرام',
  'تحويل',
  'قمع بيعي',
  'مبيعات رقمية',
  'وكالة',
  // English domain keywords
  'marketing',
  'advertising',
  'ad-tech',
  'creative',
  'print',
  'prepress',
  'typography',
  'fonts',
  'copywriting',
  'branding',
  'poster',
  'flyer',
  'brochure',
  'rollup',
  'campaign',
  'paid-media',
  'media-buying',
  'social-media',
  'growth',
  'cro',
  'visual-design',
  'imagen',
]);

export const ADVERTISING_COMPATIBLE_SPECIALIZATIONS = Object.freeze([
  'advertising-marketing',
  'marketing-advertising-elite',
  'marketing',
  'advertising',
  'creative-design',
  'print-production',
  'brand-identity',
  'paid-media-growth',
  'social-media-marketing',
  'copywriting-conversion',
]);

/**
 * Dynamically inspects all live Intelligence Center engines & assets bound to
 * the «التسويق الإعلاني» Academy classification so trainees always learn against
 * real, verified runtime capabilities (zero fabricated counts).
 */
export function buildAdvertisingBoundEngines() {
  const fonts = listRegisteredFonts();
  const availableFonts = fonts.filter((f) => f.available);
  const arabicFonts = availableFonts.filter((f) => f.script === 'ar' || f.script === 'bilingual');
  const latinFonts = availableFonts.filter((f) => f.script === 'en' || f.script === 'bilingual');
  const digitalFormats = CREATIVE_FORMATS.filter((f) => !f.isPrint);
  const printFormats = CREATIVE_FORMATS.filter((f) => f.isPrint);

  return Object.freeze([
    Object.freeze({
      engineKey: 'creative.image_provider',
      nameAr: 'محرك توليد الصور الإعلانية وخلفيات الاستوديو الفاخرة',
      nameEn: 'AI Image Generation & Luxury Studio Backdrop Engine',
      category: 'VISUAL_GENERATION',
      sourcePath: 'src/creative/image-provider.mjs',
      capabilities: [
        'google_imagen_3_live',
        'gemini_2_5_flash_image_live',
        'local_luxury_studio_backdrop_zero_cost',
        'text_free_art_direction',
        'aspect_ratio_backdrop_caching',
      ],
      specs: {
        modes: ['STUDIO_LOCAL ($0.00)', 'AI_IMAGE_LIVE (governed)'],
        models: Object.values(IMAGE_MODELS).map((m) => ({
          modelKey: m.modelKey,
          displayName: m.displayName,
          costMicroUsd: m.costPerImageMicroUsd,
        })),
        headerAuthOnly: 'x-goog-api-key',
      },
    }),
    Object.freeze({
      engineKey: 'creative.font_registry',
      nameAr: 'موسوعة ومحرك الخطوط العربية والإنجليزية والتايبوجرافي',
      nameEn: 'Bilingual Arabic/English Typography & Font Registry Engine',
      category: 'TYPOGRAPHY',
      sourcePath: 'src/creative/font-registry.mjs',
      capabilities: [
        'bundled_sil_ofl_fonts',
        'arabic_modern_sans',
        'arabic_classical_naskh',
        'arabic_calligraphy_ruqaa',
        'arabic_geometric_kufi',
        'arabic_poster_display',
        'luxury_latin_serif_and_sans',
        'custom_brand_ttf_otf_loader',
      ],
      specs: {
        totalRegisteredFamilies: fonts.length,
        availableFamilies: availableFonts.length,
        arabicCapableFamilies: arabicFonts.length,
        latinCapableFamilies: latinFonts.length,
        customFontsDir: 'assets/fonts/custom/',
        families: availableFonts.map((f) => ({
          id: f.id,
          nameAr: f.nameAr,
          style: f.style,
          script: f.script,
          source: f.source,
        })),
      },
    }),
    Object.freeze({
      engineKey: 'creative.layout_compositor',
      nameAr: 'محرك التركيب الإعلاني ثنائي اللغة ورموز QR (Skia/HarfBuzz + Sharp)',
      nameEn: 'Bilingual RTL/LTR Advertising Compositor & Scannable QR Engine',
      category: 'COMPOSITION',
      sourcePath: 'src/creative/layout-compositor.mjs',
      capabilities: [
        'skia_harfbuzz_arabic_rtl_shaping',
        'english_ltr_shaping',
        'auto_fit_headline_wrapping',
        'smart_contrast_scrims',
        'offer_badges_and_cta_pills',
        'real_scannable_qr_codes',
        'lossless_png_and_webp_export',
      ],
      specs: {
        outputs: ['artwork.png (lossless)', 'artwork.webp (optimized)'],
        themesCount: CREATIVE_THEMES.length,
        layoutsCount: CREATIVE_LAYOUTS.length,
        themeIds: CREATIVE_THEMES.map((t) => t.id),
        layoutIds: CREATIVE_LAYOUTS.map((l) => l.id),
      },
    }),
    Object.freeze({
      engineKey: 'creative.print_engine',
      nameAr: 'محرك الطباعة التجارية الاحترافية 300 DPI (PDF جاهز للمطبعة)',
      nameEn: '300-DPI Commercial Press-Ready Print PDF Engine',
      category: 'PRINT_PREPRESS',
      sourcePath: 'src/creative/print-engine.mjs',
      capabilities: [
        'exact_mm_to_pt_geometry',
        'pdf_media_bleed_trim_boxes',
        'vector_crop_marks',
        'center_registration_crosshairs',
        'cmyk_calibration_color_strip',
        'press_specification_slug',
        'offset_cmyk_preflight_guidance',
      ],
      specs: {
        output: 'print-ready.pdf',
        dpiStandard: 300,
        printFormatsCount: printFormats.length,
        printFormats: printFormats.map((f) => ({
          id: f.id,
          nameAr: f.nameAr,
          trimMm: `${f.trimWidthMm}x${f.trimHeightMm}mm`,
          bleedMm: f.bleedMm,
          safeMarginMm: f.safeMarginMm,
          dpi: f.dpi,
        })),
        colorSpaceNote: 'Embedded 300-DPI sRGB with vector marks; verify CMYK/FOGRA39 proof at commercial offset press.',
      },
    }),
    Object.freeze({
      engineKey: 'creative.format_presets',
      nameAr: 'مكتبة المقاسات القياسية الرقمية والطباعية والثيمات والتخطيطات',
      nameEn: 'Standardized Digital Social & Print Format Presets Catalog',
      category: 'DESIGN_SYSTEM',
      sourcePath: 'src/creative/format-presets.mjs',
      capabilities: [
        'social_media_ad_specs',
        'commercial_print_mm_specs',
        'executive_visual_themes',
        'modular_layout_architectures',
      ],
      specs: {
        totalFormats: CREATIVE_FORMATS.length,
        digitalFormatsCount: digitalFormats.length,
        printFormatsCount: printFormats.length,
        digitalFormats: digitalFormats.map((f) => ({
          id: f.id,
          nameAr: f.nameAr,
          px: `${f.width}x${f.height}`,
          aspectRatio: f.aspectRatio,
        })),
      },
    }),
    Object.freeze({
      engineKey: 'creative.studio_service',
      nameAr: 'محرك إنتاج الباقات متعددة المقاسات وخزنة الأصول الخاصة',
      nameEn: 'Multi-Format Pack Orchestrator & Private Asset Vault',
      category: 'ASSET_ORCHESTRATION',
      sourcePath: 'src/creative/studio-service.mjs',
      capabilities: [
        'multi_format_campaign_pack_generation',
        'uuid_private_asset_storage',
        'strict_path_traversal_protection',
        'sqlite_asset_and_audit_ledger',
        'authenticated_binary_streaming',
      ],
      specs: {
        allowedArtifacts: ['artwork.png', 'artwork.webp', 'print-ready.pdf'],
        maxFormatsPerPack: 8,
      },
    }),
    Object.freeze({
      engineKey: 'models.gemini_elite_router',
      nameAr: 'موجه نماذج الذكاء المعتمدة للحملات الإعلانية (Gemini 2.5 Pro ELITE)',
      nameEn: 'Governed Gemini 2.5 Pro/Flash Campaign Strategy Router',
      category: 'STRATEGIC_INTELLIGENCE',
      sourcePath: 'src/models/provider-adapter.mjs',
      capabilities: [
        'gemini_2_5_pro_elite_strategy',
        'structured_campaign_blueprint_json',
        'saudi_gcc_arabic_and_english_copy',
        'zero_secret_leak_transport',
      ],
      specs: {
        primaryEliteModel: 'gemini-2.5-pro',
        maxOutputTokens: 4096,
        structuredSchema: 'campaign_blueprint',
      },
    }),
    Object.freeze({
      engineKey: 'models.atomic_cost_guard',
      nameAr: 'حارس الإنفاق الذري وقفل الانطلاق المزدوج والإيقاف الطارئ',
      nameEn: 'Atomic Micro-USD Cost Guard & 2-Step Owner Launch Lock',
      category: 'GOVERNANCE_SAFETY',
      sourcePath: 'src/models/cost-guard.mjs',
      capabilities: [
        'two_step_owner_launch_lock',
        'instant_kill_switch',
        'per_run_and_daily_micro_usd_caps',
        'atomic_reserve_settle_release',
        'zero_autonomous_spend',
      ],
      specs: {
        defaultDailyCapUsd: 5.0,
        defaultPerRunCapUsd: 0.25,
        requiresExplicitOwnerLaunch: true,
      },
    }),
  ]);
}

/**
 * 8 comprehensive Agency-Grade Courses (24 deep Lessons + 10 Practical Labs)
 * covering Strategy, Copywriting, Paid Media, AI Image Art Direction,
 * Arabic/English Typography (13 families), 300-DPI Print Engineering,
 * Visual Design Systems & QR Packs, and Analytics + Saudi Ad Compliance.
 */
export const ADVERTISING_COURSES = Object.freeze([
  Object.freeze({
    code: 'ADV-101',
    title: 'استراتيجية النمو والتموضع وبنية القمع البيعي واقتصاديات الوحدة',
    description:
      'تأسيس التفكير التسويقي التنفيذي للسوق السعودي والخليجي والعالمي: تحديد الشريحة المثالية (ICP)، صياغة التموضع والوعد القيمي، هندسة العروض، تصميم القمع البيعي الكامل (TOFU/MOFU/BOFU)، وربط القرارات بمعادلات CAC/LTV/ROAS/MER دون اختلاق أرقام.',
    lessons: [
      {
        sequence: 1,
        title: 'هندسة الشريحة المثالية (ICP) والتموضع التنافسي الصادق',
        sourceReference: 'internal://academy/advertising-marketing/adv-101/lesson-1',
        content:
          'المنهج التنفيذي للتموضع الإعلاني في جنان برو:\n' +
          '1) تشريح الشريحة المستهدفة (ICP): تقسيم الجمهور بناءً على الألم الحقيقي القابل للقياس، القوة الشرائية، توقيت الحاجة، ومحفزات القرار في السوق السعودي والخليجي.\n' +
          '2) معادلة التموضع: [لـ شريحة محددة] التي تعاني من [ألم محدد]، يقدّم [المنتج/الخدمة] [فائدة فارقة قابلة للإثبات] بخلاف [البديل التقليدي] بفضل [آلية الإثبات].\n' +
          '3) قاعدة الصدق المطلق: يُحظر اختلاق أرقام سوقية أو نسب نجاح أو شهادات وهمية؛ أي معطى غير مزوّد من المالك يُصنّف صراحة ضمن الفجوات المطلوب استيفاؤها.',
      },
      {
        sequence: 2,
        title: 'بنية القمع البيعي الكامل (TOFU / MOFU / BOFU) وهندسة العرض',
        sourceReference: 'internal://academy/advertising-marketing/adv-101/lesson-2',
        content:
          'تصميم رحلة العميل من أول انطباع حتى الشراء وإعادة الشراء:\n' +
          '• قمة القمع (TOFU): جذب الانتباه وإيقاف التمرير عبر تأطير المشكلة أو إظهار النتيجة البصرية بوضوح خلال أول 3 ثوانٍ.\n' +
          '• منتصف القمع (MOFU): تفكيك الاعتراضات، عرض المقارنات العادلة، إظهار آلية العمل، وتقديم الإثبات الاجتماعي الموثّق.\n' +
          '• قاع القمع (BOFU): العرض المباشر، تقليل المخاطرة بضمان واضح أو تجربة محددة، ودعوة للإجراء (CTA) من خطوة واحدة.\n' +
          '• هندسة العرض (Offer Engineering): رفع القيمة المدركة عبر وضوح النتيجة النهائية، سرعة التنفيذ، سهولة البدء، والمزايا الإضافية الحقيقية دون اصطناع ندرة كاذبة.',
      },
      {
        sequence: 3,
        title: 'اقتصاديات الوحدة (Unit Economics) وقرارات توزيع الميزانية',
        sourceReference: 'internal://academy/advertising-marketing/adv-101/lesson-3',
        content:
          'ربط الإبداع الإعلاني بالربحية الفعلية:\n' +
          '• المؤشرات الحاكمة: تكلفة الاستحواذ (CAC)، القيمة الدائمة للعميل (LTV)، العائد على الإنفاق الإعلاني (ROAS)، نسبة كفاءة التسويق الإجمالية (MER)، وهامش المساهمة بعد التكلفة المتغيرة.\n' +
          '• قاعدة الحوكمة المالية: يحسب الروبوت المعادلات حصريًا على الأرقام المقدّمة من المالك، ويوصي بتقسيم الميزانية بين الاختبار (20%–30%)، القنوات الرابحة (50%–60%)، وإعادة الاستهداف (15%–20%) كمسودة خاضعة لاعتماد المالك.',
      },
    ],
    labs: [
      {
        title: 'مختبر 1: بناء وثيقة التموضع وهندسة العرض والقمع البيعي الكامل',
        sourceReference: 'internal://academy/advertising-marketing/adv-101/lab-1',
        instructions:
          'بناء مخطط تموضع كامل لعلامة تجارية سعودية يتضمن: 3 شرائح ICP مع الألم والاعتراض ومعالجته، هيكلة TOFU/MOFU/BOFU، عرضًا قيميًا خاليًا من الوعود المضللة، وخطة توزيع ميزانية مقترحة مع حصر البيانات الناقصة في limitations.',
        rubric:
          'دقة التموضع ووضوح الفارق (25%)، تكامل مراحل القمع الثلاث (25%)، قوة معالجة الاعتراضات وهندسة العرض (25%)، الالتزام الصارم بعدم اختلاق أي رقم أو إحصائية (25%). الحد الأدنى للنجاح 85/100.',
      },
    ],
  }),
  Object.freeze({
    code: 'ADV-201',
    title: 'فنون الكتابة الإعلانية البيعية والسيناريو وهندسة الخطاف ثنائي اللغة',
    description:
      'إتقان صياغة النصوص الإعلانية البيعية بالعربية (الفصحى العصرية واللهجة السعودية/الخليجية المهذبة) والإنجليزية التجارية: أطر PAS وAIDA وBAB، قاعدة أول 3 ثوانٍ، صياغة العناوين والـCTA، وتكييف النبرة حسب القطاع.',
    lessons: [
      {
        sequence: 1,
        title: 'أطر الإقناع الكلاسيكية والمتقدمة (PAS / AIDA / BAB / 4U)',
        sourceReference: 'internal://academy/advertising-marketing/adv-201/lesson-1',
        content:
          'إتقان الصياغة الإعلانية المقنعة:\n' +
          '1) إطار PAS (المشكلة → تعميق الأثر → تقديم الحل): مثالي لإعلانات البحث وحملات الحلول التجارية والخدمات.\n' +
          '2) إطار AIDA (الانتباه → الاهتمام → الرغبة → الإجراء): مثالي لصفحات الهبوط والبوسترات والكتيبات.\n' +
          '3) إطار BAB (قبل → بعد → الجسر): مثالي للتحول البصري والنتائج الملموسة في الفيديو والمنشورات.\n' +
          '4) قاعدة 4U للعناوين: مفيد (Useful)، عاجل بصدق (Urgent)، فريد (Unique)، ومحدد بدقة (Ultra-specific).',
      },
      {
        sequence: 2,
        title: 'هندسة خطاف أول 3 ثوانٍ وسيناريوهات الفيديو القصير (Reels/TikTok/Snap)',
        sourceReference: 'internal://academy/advertising-marketing/adv-201/lesson-2',
        content:
          'بنية الفيديو الإعلاني عالي الاحتفاظ والتحويل:\n' +
          '• الثانية 0–3 (الخطاف المزدوج): خطاف بصري يغيّر الإيقاع + خطاف منطوق أو مكتوب يلامس ألمًا مباشرًا.\n' +
          '• الثانية 3–12 (الإثبات والآلية): إظهار المنتج/الخدمة أثناء العمل بلقطات حقيقية واضحة.\n' +
          '• الثانية 12–22 (تفكيك الاعتراض الأول): الإجابة عن السؤال الذي يمنع العميل من الضغط الآن.\n' +
          '• الثانية 22–30 (الدعوة للإجراء CTA): خطوة واضحة ومباشرة (اسحب للأعلى / امسح رمز QR / اطلب العرض).',
      },
      {
        sequence: 3,
        title: 'نبرة العلامة التجارية والتكافؤ الإبداعي بين العربية والإنجليزية',
        sourceReference: 'internal://academy/advertising-marketing/adv-201/lesson-3',
        content:
          'التميّز اللغوي في الحملات ثنائية اللغة:\n' +
          '• الترجمة الحرفية تقتل الإقناع: يجب إعادة صياغة الإعلان إبداعيًا (Transcreation) بحيث يحتفظ بالقوة العاطفية والإيقاع الطبيعي في العربية (RTL) والإنجليزية (LTR).\n' +
          '• ضبط النبرة حسب القطاع: لغة تنفيذية فاخرة للعقار والضيافة وB2B؛ لغة خليجية/سعودية قريبة وواضحة للتجزئة والمطاعم والتجارة الإلكترونية؛ فصحى رصينة للقطاعات الرسمية والتعليمية والطبية.\n' +
          '• إيجاز العناوين للتصميم والطباعة: العنوان الرئيسي المثالي للبوستر والإعلان المصوّر بين 3 و8 كلمات لضمان القراءة الفورية من مسافة بعيدة.',
      },
    ],
    labs: [
      {
        title: 'مختبر 2: مصفوفة الكتابة الإعلانية ثنائية اللغة و3 زوايا إقناع متمايزة',
        sourceReference: 'internal://academy/advertising-marketing/adv-201/lab-2',
        instructions:
          'كتابة 3 نسخ إعلانية كاملة لنفس العرض بـ 3 زوايا إقناع مختلفة (PAS، AIDA، BAB) باللغتين العربية والإنجليزية، مع خطاف 3 ثوانٍ وعنوان مختصر مناسب للتصميم البصري ونص أساسي وCTA وتوجيه بصري لكل نسخة.',
        rubric:
          'قوة الخطاف الأول (25%)، التمايز الفعلي بين الزوايا الثلاث (25%)، جودة إعادة الصياغة ثنائية اللغة وخلوها من الترجمة الحرفية (25%)، ملاءمة طول العنوان للتركيب البصري (25%).',
      },
    ],
  }),
  Object.freeze({
    code: 'ADV-301',
    title: 'شراء الوسائط والإعلانات المدفوعة وتحسين التحويل (Paid Media & CRO)',
    description:
      'هندسة الحملات المدفوعة عبر Snapchat وTikTok وInstagram/Meta وGoogle Search وX وLinkedIn، هيكلة مجموعات الإعلان، إعادة الاستهداف، تحسين صفحات الهبوط (CRO)، وإدارة مصفوفة اختبارات A/B.',
    lessons: [
      {
        sequence: 1,
        title: 'خريطة المنصات الإعلانية في السوق السعودي والخليجي',
        sourceReference: 'internal://academy/advertising-marketing/adv-301/lesson-1',
        content:
          'اختيار القناة حسب سلوك الجمهور ونية الشراء:\n' +
          '• Snapchat & TikTok: أعلى وصول وانتشار سريع في السعودية للسلع الاستهلاكية والمطاعم والتجزئة والعروض الموسمية (تنسيق عمودي 9:16 وإيقاع سريع).\n' +
          '• Instagram / Meta: بناء الهوية البصرية الفاخرة والكاروسيل وإعادة الاستهداف الذكي (1:1 و4:5 و9:16).\n' +
          '• Google Search & Maps: اصطياد نية الشراء الفورية والكلمات المفتاحية عالية القصد.\n' +
          '• X (تويتر سابقًا): التغطيات اللحظية، الرأي العام، الإطلاقات الكبرى، والقطاع المؤسسي والحكومي.\n' +
          '• LinkedIn: استهداف صناع القرار والشركات (B2B) بالمسمى الوظيفي وحجم المنشأة والقطاع.',
      },
      {
        sequence: 2,
        title: 'تحسين صفحات الهبوط وتجربة التحويل (CRO) على الجوال',
        sourceReference: 'internal://academy/advertising-marketing/adv-301/lesson-2',
        content:
          'ضمان عدم هدر النقرات المدفوعة عند الوصول لصفحة الهبوط:\n' +
          '1) تطابق الرسالة (Message Match): عنوان صفحة الهبوط يجب أن يطابق وعد الإعلان واللون البصري فورًا.\n' +
          '2) وضوح ما فوق الطية (Above the Fold): القيمة الأساسية + الإثبات + زر الإجراء مرئية على شاشة الجوال دون تمرير.\n' +
          '3) تقليل الاحتكاك: نماذج قصيرة (2–3 حقول) أو ربط مباشر بواتساب الأعمال أو حجز سريع، وتجربة RTL نظيفة وسريعة التحميل.',
      },
      {
        sequence: 3,
        title: 'مصفوفة الاختبار الإبداعي المنهجي وتجارب A/B',
        sourceReference: 'internal://academy/advertising-marketing/adv-301/lesson-3',
        content:
          'قواعد التجريب العلمي في الإعلانات:\n' +
          '• اختبر متغيرًا واحدًا في كل جولة (الخطاف أولاً، ثم العرض، ثم التصميم البصري، ثم الجمهور).\n' +
          '• حدد معيار الفوز قبل الإطلاق (مثل انخفاض CPA أو ارتفاع CTR أو معدل إتمام الطلب) مع حد أدنى إحصائي كافٍ قبل اتخاذ قرار الإيقاف أو التوسع.\n' +
          '• وثّق فرضيات الاختبار والنتائج لتغذية جولات التحسين اللاحقة للروبوت.',
      },
    ],
    labs: [
      {
        title: 'مختبر 3: خطة وسائط مدفوعة متعددة القنوات وتدقيق صفحة هبوط (CRO)',
        sourceReference: 'internal://academy/advertising-marketing/adv-301/lab-3',
        instructions:
          'إعداد خطة توزيع قنوات لـ 3 منصات على الأقل مع تحديد المقاسات البصرية لكل منصة، جدول إطلاق 7 أيام، خطة اختبار A/B لـ 3 متغيرات، وقائمة تحسينات CRO لصفحة هبوط جوال RTL.',
        rubric:
          'ملاءمة اختيار المنصات للجمهور (25%)، تطابق المقاسات البصرية مع القنوات (25%)، صرامة خطة A/B (25%)، عملية توصيات CRO (25%).',
      },
    ],
  }),
  Object.freeze({
    code: 'ADV-401',
    title: 'محرك توليد الصور الإعلانية والتوجيه الفني الاحترافي (Imagen 3 & Studio)',
    description:
      'إتقان تشغيل محرك توليد الصور داخل مركز الذكاء (src/creative/image-provider.mjs): هندسة أوامر التوجيه الفني الاحترافي الخالية من النصوص المشوّهة، استخدام Google Imagen 3 وGemini 2.5 Flash Image وخلفيات الاستوديو المحلي الفاخرة، والتحكم في الإضاءة والعمق والتكلفة.',
    lessons: [
      {
        sequence: 1,
        title: 'هندسة التوجيه الفني الخالي من النصوص (Text-Free Art Direction)',
        sourceReference: 'internal://academy/advertising-marketing/adv-401/lesson-1',
        content:
          'القاعدة الذهبية في استوديو جنان الإبداعي (`src/creative/image-provider.mjs`):\n' +
          '1) فصل الصورة عن النص: نماذج توليد الصور تُستخدم لإنتاج المشهد الفوتوغرافي والخلفية الإعلانية والإضاءة فقط، مع توجيه صريح يمنع توليد أي حروف أو كلمات أو شعارات مشوّهة، بينما يتولى محرك Skia/HarfBuzz تركيب النصوص العربية والإنجليزية بدقة طباعية 100%.\n' +
          '2) عناصر الأمر الإبداعي الاحترافي: [الموضوع الرئيسي] + [البيئة والخامات] + [نوع الإضاءة: rim lighting / softbox / golden hour] + [العدسة وعمق الميدان: 85mm f/1.8] + [مساحة سلبية نظيفة negative space للنص] + [لوحة الألوان المتوافقة مع الثيم].',
      },
      {
        sequence: 2,
        title: 'اختيار المحرك المناسب: Studio Local (\$0.00) مقابل Imagen 3 وGemini Image',
        sourceReference: 'internal://academy/advertising-marketing/adv-401/lesson-2',
        content:
          'الاستخدام الذكي لمحركات الصور داخل مركز الذكاء:\n' +
          '• `STUDIO_LOCAL` (\$0.00): خلفيات استوديو إعلانية تنفيذية متعددة الطبقات مع إضاءة شعاعية وإطارات هندسية متوافقة مع الثيمات الستة — مثالية للنماذج الأولية السريعة، الكروت الرسمية، الإعلانات النصية السريعة، والاختبار قبل الإنفاق.\n' +
          '• `IMAGEN_3` (`imagen-3.0-generate-002` — \$0.03 للصورة): الخيار الأول للتصوير الفوتوغرافي الإعلاني عالي الواقعية للمنتجات والمأكولات والعقار والضيافة.\n' +
          '• `GEMINI_FLASH_IMAGE` (`gemini-2.5-flash-image` — \$0.039 للصورة): خيار سريع للأفكار الإبداعية والرسوم المفاهيمية.\n' +
          '• تدوير الخلفيات حسب نسبة الأبعاد: محرك `studio-service.mjs` يولّد صورة واحدة لكل نسبة أبعاد (`1:1`, `9:16`, `3:4`, `16:9`) ويعيد استخدامها عبر المقاسات المتوافقة داخل الحزمة لتوفير التكلفة.',
      },
      {
        sequence: 3,
        title: 'حوكمة الصور والأمان والميزانية (Cost Guard & No-Leak)',
        sourceReference: 'internal://academy/advertising-marketing/adv-401/lesson-3',
        content:
          'ضوابط تشغيل التوليد الحي للصور:\n' +
          '1) مفتاح Gemini يُرسل حصريًا عبر ترويسة `x-goog-api-key` على الخادم ولا يظهر أبدًا في الروابط أو المتصفح أو السجلات.\n' +
          '2) كل استدعاء حي في `AI_IMAGE_LIVE` يمر بحجز ذري مسبق بالميكرو دولار (`reserveFixedMicroUsdBudget`) ويُرفض فورًا (423) إذا لم يكن المالك قد دخل المركز وأصدر أمر الانطلاق الصريح.\n' +
          '3) تجنّب أي حقوق ملكية محمية أو وجوه أشخاص حقيقيين غير مصرّح بهم أو علامات تجارية لمنافسين داخل التوجيه الفني.',
      },
    ],
    labs: [
      {
        title: 'مختبر 4: هندسة التوجيه الفني وتوليد خلفية إعلانية بمساحة نصية نظيفة',
        sourceReference: 'internal://academy/advertising-marketing/adv-401/lab-4',
        instructions:
          'صياغة 3 أوامر توجيه فني احترافية (منتج فاخر، ضيافة/مطاعم، عقار/شركات) متوافقة مع `src/creative/image-provider.mjs`، مع تحديد نسبة الأبعاد والمساحة السلبية للنص وتقدير التكلفة الدقيقة بالميكرو دولار، وتوليد نموذج أولي بوضع `STUDIO_LOCAL` والتحقق من وضوح التباين.',
        rubric:
          'اكتمال عناصر التصوير والإضاءة (25%)، خلو التوجيه من طلب نصوص داخل الصورة وحجز مساحة سلبية واضحة (25%)، دقة اختيار المحرك وحساب التكلفة (25%)، الالتزام بحوكمة القفل وعدم تسريب المفاتيح (25%).',
      },
    ],
  }),
  Object.freeze({
    code: 'ADV-501',
    title: 'هندسة الخطوط العربية والإنجليزية والتايبوجرافي الإعلاني (13 عائلة — 16 خطًا)',
    description:
      'إتقان مكتبة الخطوط المدمجة داخل مركز الذكاء (src/creative/font-registry.mjs وassets/fonts/): قواعد اختيار وتنسيق خطوط النسخ والرقعة والكوفي والعصري الهندسي والبوسترات واللاتيني الفاخر، تشكيل RTL/LTR عبر Skia/HarfBuzz، ودعم الخطوط الخاصة للعلامات التجارية.',
    lessons: [
      {
        sequence: 1,
        title: 'خريطة العائلات الـ 13 المدمجة واستخداماتها الإعلانية الدقيقة',
        sourceReference: 'internal://academy/advertising-marketing/adv-501/lesson-1',
        content:
          'دليل اختيار الخطوط المدمجة في `assets/fonts/` (`src/creative/font-registry.mjs`):\n' +
          '1) الخطوط العربية الحديثة والهندسية: `Cairo` (واضح وقوي للعناوين والرقمي)، `Alexandria` (هندسي فاخر مثالي للعناوين العصرية والـSaaS والعقار)، `Tajawal` (دافئ ومقروء ممتاز للنصوص والفقرات)، `IBM Plex Sans Arabic` (تقني مؤسسي دقيق للمحتوى التنفيذي والتقارير).\n' +
          '2) الخطوط التراثية والخط العربي الأصيل: `Amiri` (نسخ كلاسيكي فاخر للمناسبات والمطاعم الراقية والمنشورات الرسمية)، `Aref Ruqaa` (رقعة خطي جذاب للعبارات العاطفية والشعارات والتهاني)، `Reem Kufi` (كوفي هندسي حديث للفعاليات والهويات الثقافية والرمضانية).\n' +
          '3) خطوط البوسترات الجريئة: `Lalezar` (ثقيل ولافت للخصومات الكبرى وبوسترات العروض والمطبوعات الترويجية).\n' +
          '4) الخطوط الإنجليزية واللاتينية: `Playfair Display` (سيريف فاخر للضيافة والعطور والأزياء)، `Montserrat` (هندسي إعلاني قوي)، `Inter` (نظيف للواجهات والنصوص الإنجليزية)، `Bebas Neue` (عناوين بوسترات مضغوطة عالية الحضور).\n' +
          '5) خطوط الهوية المخصصة: أي خط `.ttf` أو `.otf` يُضاف داخل `assets/fonts/custom/` يُحمّل تلقائيًا باسم `custom_<stem>` ويظهر للروبوت فورًا.',
      },
      {
        sequence: 2,
        title: 'قواعد المزاوجة بين الخطوط (Font Pairing) والهرمية البصرية',
        sourceReference: 'internal://academy/advertising-marketing/adv-501/lesson-2',
        content:
          'أفضل ثنائيات الخطوط الإعلانية المجربة داخل الاستوديو:\n' +
          '• فخامة تنفيذية وعقار: عنوان `Alexandria` أو `Amiri` + متن `IBM Plex Sans Arabic` (مع `Playfair Display` للإنجليزية).\n' +
          '• عروض وتخفيضات قوية: عنوان `Lalezar` أو `Cairo` + متن `Tajawal` (مع `Bebas Neue` للأرقام والخصم).\n' +
          '• هوية ثقافية وموسمية (رمضان/اليوم الوطني/التأسيس): عنوان `Reem Kufi` أو `Aref Ruqaa` + متن `Amiri` أو `Tajawal`.\n' +
          '• قاعدة الحد الأقصى: لا تزد عن عائلتين خطيتين في التصميم الواحد، وحافظ على نسبة تباين واضحة بين حجم العنوان والعنوان الفرعي والنص الأساسي (سلم طباعي 2.2× إلى 1.4× إلى 1.0×).',
      },
      {
        sequence: 3,
        title: 'ضبط القراءة والتشكيل ثنائي اللغة (RTL/LTR Shaping & Contrast Scrims)',
        sourceReference: 'internal://academy/advertising-marketing/adv-501/lesson-3',
        content:
          'معايير جودة النصوص داخل `src/creative/layout-compositor.mjs`:\n' +
          '• يستخدم الاستوديو محرك HarfBuzz المدمج داخل `@napi-rs/canvas` لضمان وصل الحروف العربية واتجاه `rtl` السليم 100% دون تقطيع أو قلب حروف.\n' +
          '• عند المزج بين نص عربي وأرقام أو كلمات إنجليزية، يضبط `resolveFontFamily` سلسلة احتياطية ثنائية اللغة (`chosen -> JenanIBMPlexArabic -> JenanInter`) لمنع ظهور مربعات مفقودة (tofu).\n' +
          '• طبقة التباين الذكية (Scrim / Glass Card) تضمن تباينًا لا يقل عن 4.5:1 بين لون النص ولون الخلفية في جميع الثيمات الداكنة والفاتحة.',
      },
    ],
    labs: [
      {
        title: 'مختبر 5: تحدي التايبوجرافي ومزاوجة الخطوط العربية والإنجليزية',
        sourceReference: 'internal://academy/advertising-marketing/adv-501/lab-5',
        instructions:
          'إنتاج 3 تصاميم مقارنة عبر الاستوديو باستخدام 3 ثنائيات خطوط مختلفة من الـ 13 عائلة (موسمي بكوفي/رقعة، فاخر بنسخ/Alexandria، وعرض قوي بـLalezar/Cairo) والتحقق من سلامة ربط الحروف العربية وعدم تداخل الأسطر وتباين القراءة.',
        rubric:
          'ملاءمة اختيار الخط لشخصية الحملة (30%)، الهرمية البصرية والتباعد (25%)، سلامة التشكيل ثنائي اللغة RTL/LTR (25%)، التباين وقابلية القراءة على الجوال والمطبوعات (20%).',
      },
    ],
  }),
  Object.freeze({
    code: 'ADV-601',
    title: 'هندسة التصميم الرقمي والطباعة التجارية الفاخرة 300 DPI (Pre-Press)',
    description:
      'إتقان محرك الطباعة التجارية 300 DPI (src/creative/print-engine.mjs وsrc/creative/format-presets.mjs): تحويل المليمترات إلى نقاط وبيكسل، هوامش القص BleedBox والمنطقة الآمنة TrimBox، علامات القص والتطابق وشريط معايرة الألوان، وتجهيز الكروت والفلاير والبوسترات والرول أب والمنيو.',
    lessons: [
      {
        sequence: 1,
        title: 'رياضيات الطباعة التجارية: المليمترات و300 DPI وMediaBox/BleedBox/TrimBox',
        sourceReference: 'internal://academy/advertising-marketing/adv-601/lesson-1',
        content:
          'المعيار الهندسي المطبّق فعليًا في `src/creative/format-presets.mjs` و`src/creative/print-engine.mjs`:\n' +
          '• التحويل إلى بيكسل: `pixels = Math.round((mm / 25.4) * dpi)` عند `300 DPI` للمطبوعات القريبة (الكروت والفلاير والبوسترات والمنيو) و`150 DPI` للمطبوعات العملاقة مثل الرول أب (850×2000 مم) لضمان حدة عالية وحجم ملف متوازن.\n' +
          '• التحويل إلى نقاط PDF: `points = mm * (72 / 25.4)`.\n' +
          '• الصناديق المعيارية الثلاثة في PDF:\n' +
          '  1) `TrimBox`: المقاس النهائي للمطبوعة بعد القص.\n' +
          '  2) `BleedBox`: مقاس القص + هامش الامتداد (`3mm` للمطبوعات القياسية و`10mm` للرول أب) لمنع ظهور حواف بيضاء عند القص.\n' +
          '  3) `MediaBox`: مقاس اللوح الكامل شاملاً هامش علامات القص والتطابق (`12mm` حول الـ Bleed) وشريط مواصفات المطبعة.',
      },
      {
        sequence: 2,
        title: 'المقاسات الطباعية الستة ومواصفات المنطقة الآمنة (Safe Zone)',
        sourceReference: 'internal://academy/advertising-marketing/adv-601/lesson-2',
        content:
          'كتالوج المقاسات الطباعية المدمج في مركز الذكاء:\n' +
          '1) الكرت الشخصي (`print_business_card`): `90×50 مم`، هامش قص `3 مم`، منطقة آمنة `5 مم`، `300 DPI`.\n' +
          '2) فلاير A5 (`print_flyer_a5`): `148×210 مم`، هامش قص `3 مم`، منطقة آمنة `8 مم`، `300 DPI`.\n' +
          '3) بوستر A4 (`print_poster_a4`): `210×297 مم`، هامش قص `3 مم`، منطقة آمنة `10 مم`، `300 DPI`.\n' +
          '4) بوستر A3 (`print_poster_a3`): `297×420 مم`، هامش قص `3 مم`، منطقة آمنة `12 مم`، `300 DPI`.\n' +
          '5) رول أب معارض (`print_rollup_banner`): `850×2000 مم` (`85×200 سم`)، هامش قص `10 مم`، منطقة آمنة `50 مم` (مع ترك `150 مم` سفلية نظيفة لآلية شد القاعدة)، `150 DPI`.\n' +
          '6) منيو / بروشور فاخر (`print_menu_brochure`): `210×297 مم`، هامش قص `3 مم`، منطقة آمنة `12 مم`، `300 DPI`.\n' +
          '• قاعدة ذهبية: يمنع وضع أي نص أو شعار أو رمز QR خارج المنطقة الآمنة (`Safe Zone`).',
      },
      {
        sequence: 3,
        title: 'علامات القص والتطابق وفحص ما قبل الطباعة (Pre-Flight & CMYK Honesty)',
        sourceReference: 'internal://academy/advertising-marketing/adv-601/lesson-3',
        content:
          'العناصر الطباعية التي يرسمها `print-engine.mjs` في كل ملف `print-ready.pdf`:\n' +
          '• علامات القص المتجهية (Vector Crop Marks) في الزوايا الأربع بدقة متناهية.\n' +
          '• علامات التطابق المركزية (Center Registration Crosshairs) في الحواف الأربع لمحاذاة ألواح الألوان.\n' +
          '• شريط معايرة الألوان (CMYK Color Calibration Strip) + شريط مواصفات المطبعة (Slug) بالمقاس الدقيق والهامش والـDPI.\n' +
          '• الشفافية المهنية للأوفست: الملفات المُصدّرة مدمجة بدقة 300 DPI في فضاء `sRGB` مع علامات متجهية؛ يجب على الروبوت تنبيه المالك والمطبعة عند الطباعة الأوفست التجارية الكبيرة لمراجعة بروفايل `CMYK / FOGRA39` وعينة الطباعة (Hard Proof) قبل السحب الكمي.',
      },
    ],
    labs: [
      {
        title: 'مختبر 6: إنتاج ملفات طباعة تجارية 300 DPI (كرت شخصي + بوستر A4)',
        sourceReference: 'internal://academy/advertising-marketing/adv-601/lab-6',
        instructions:
          'تشغيل محرك الطباعة `studio-service.mjs` لإنتاج حزمة طباعية تضم كرتًا شخصيًا (`print_business_card`) وبوستر A4 (`print_poster_a4`) مع التحقق الآلي من وجود `print-ready.pdf` وتضمنه `/TrimBox` و`/BleedBox` وعلامات القص والتطابق والمنطقة الآمنة.',
        rubric:
          'سلامة أبعاد PDF والـTrimBox/BleedBox (35%)، الالتزام بالمنطقة الآمنة للنصوص والـQR (25%)، جودة القراءة عند الطباعة واختيار ثيم فاتح أو متباين مناسب (20%)، تضمين تنبيه الأوفست CMYK الصادق (20%).',
      },
      {
        title: 'مختبر 7: تصميم مطبوعات المساحات الكبيرة (رول أب 85×200 سم + منيو فاخر)',
        sourceReference: 'internal://academy/advertising-marketing/adv-601/lab-7',
        instructions:
          'تصميم رول أب معرضي (`print_rollup_banner`) ومنيو/بروشور فاخر (`print_menu_brochure`) مع مراعاة قراءة العنوان الرئيسي من مسافة 3 أمتار، حماية الهامش السفلي لآلية الشد، وإدراج رمز QR كبير قابل للمسح السريع.',
        rubric:
          'الوضوح البصري من مسافة بعيدة (30%)، سلامة الهوامش والـBleed (10mm للرول أب) (30%)، توازن المعلومات دون ازدحام (20%)، قابلية مسح الـQR فعليًا (20%).',
      },
    ],
  }),
  Object.freeze({
    code: 'ADV-701',
    title: 'الهوية البصرية ونظم التصميم والباقات متعددة المقاسات ورموز QR',
    description:
      'توحيد الهوية البصرية عبر جميع القنوات الرقمية والمطبوعة باستخدام الثيمات الستة والتخطيطات الأربعة في الاستوديو، توليد حزم حملات متزامنة (9:16 + 1:1 + 4:5 + 16:9 + Print PDF)، هندسة رموز QR، وحوكمة أصول PNG/WebP.',
    lessons: [
      {
        sequence: 1,
        title: 'اتساق الهوية عبر الثيمات الستة والتخطيطات الأربعة في الاستوديو',
        sourceReference: 'internal://academy/advertising-marketing/adv-701/lesson-1',
        content:
          'منظومة الهوية البصرية الجاهزة في `src/creative/format-presets.mjs`:\n' +
          '• الثيمات الستة: `royal_gold_navy` (فخامة تنفيذية)، `saudi_heritage_emerald` (هوية سعودية راقية)، `obsidian_crimson_promo` (عروض وخصومات جريئة)، `sunset_coral_creative` (إبداعي شبابي)، `modern_emerald` (تقنية مالية ونمو)، `minimal_print_ivory` (طباعة تحريرية فاتحة فاخرة مثالية للمطبوعات وتقليل الحبر).\n' +
          '• التخطيطات الأربعة: `editorial_hero` (تحريري فاخر)، `bold_promo_offer` (عرض بيعي بارز)، `split_luxury` (تقسيم صورة ونص)، `print_poster_grid` (شبكة بوسترات ومطبوعات مع إبراز الـQR).',
      },
      {
        sequence: 2,
        title: 'هندسة رموز QR الإعلانية وربط المطبوعات بالتحويل الرقمي',
        sourceReference: 'internal://academy/advertising-marketing/adv-701/lesson-2',
        content:
          'تحويل كل مطبوعة إلى قناة تحويل قابلة للقياس:\n' +
          '1) دمج رابط تتبع UTM داخل رمز QR لمعرفة عدد الزيارات والمبيعات القادمة تحديدًا من الكرت أو الفلاير أو الرول أب.\n' +
          '2) قواعد المسح المضمون: منطقة هدوء بيضاء كافية (Quiet Zone)، تباين عالٍ (أسود على أبيض)، وتصحيح خطأ مستوى `M` أو `H`.\n' +
          '3) كتابة دعوة صريحة بجانب الرمز («امسح الرمز للطلب الفوري» / «Scan to Order»).',
      },
      {
        sequence: 3,
        title: 'بناء حزمة حملة متكاملة متعددة المقاسات وإدارة خزنة الأصول',
        sourceReference: 'internal://academy/advertising-marketing/adv-701/lesson-3',
        content:
          'تجهيز حزمة إعلانية كاملة بضغطة واحدة عبر `generateCreativeAssetPack`:\n' +
          '• جمع المقاسات الرقمية (ستوري 9:16 + بوست 1:1 + بوست 4:5 + X/LinkedIn 1.91:1) مع المطبوعات (فلاير A5 + بوستر A4) في حزمة واحدة متسقة الهوية.\n' +
          '• الإخراج المزدوج للويب والمنصات: `artwork.png` (بدون فقدان جودة للمراجعة والأرشفة) + `artwork.webp` (خفيف وسريع للنشر الرقمي) + `print-ready.pdf` للمقاسات الطباعية.\n' +
          '• التخزين الآمن: كل أصل يحفظ بمعرّف UUID وسجل تدقيق في SQLite ولا يُبث إلا عبر بوابة المالك المصادقة.',
      },
    ],
    labs: [
      {
        title: 'مختبر 8: إنتاج حزمة حملة رقمية وطباعية متكاملة مع QR قابل للمسح',
        sourceReference: 'internal://academy/advertising-marketing/adv-701/lab-8',
        instructions:
          'تشغيل حزمة واحدة تضم 4 مقاسات متكاملة (9:16 ستوري + 1:1 بوست + 1.91:1 إعلان X + فلاير A5 طباعي) بنفس الهوية البصرية ورابط QR متضمن وسوم UTM، والتحقق من إنتاج جميع ملفات PNG وWebP وPDF بنجاح.',
        rubric:
          'توحيد الهوية البصرية عبر جميع المقاسات (30%)، جودة تركيب النص في كل نسبة أبعاد دون قص أو تداخل (30%)، وجود رمز QR صحيح ومرتبط بوسم UTM (20%)، سلامة ملفات الإخراج الثلاثة (20%).',
      },
    ],
  }),
  Object.freeze({
    code: 'ADV-801',
    title: 'القياس والإسناد والامتثال الإعلاني السعودي وحوكمة عدم التزييف',
    description:
      'تأسيس الانضباط المهني والأخلاقي والقانوني لكل روبوت تسويق إعلاني: هيكل تتبع UTM وPixel وCAPI وGA4، ضوابط الهيئة العامة لتنظيم الإعلام ونظام التجارة الإلكترونية السعودي، دستور عدم اختلاق الأرقام، وحوكمة الاعتماد البشري.',
    lessons: [
      {
        sequence: 1,
        title: 'بنية القياس الحقيقي (UTM Taxonomy + Pixel + CAPI + GA4)',
        sourceReference: 'internal://academy/advertising-marketing/adv-801/lesson-1',
        content:
          'ضمان قياس العائد الحقيقي لكل ريال إعلاني:\n' +
          '• معيار تسمية موحد للروابط: `utm_source` (المنصة)، `utm_medium` (paid_social / print_qr / search)، `utm_campaign` (اسم الحملة والتاريخ)، `utm_content` (رقم الزاوية والتصميم).\n' +
          '• الربط الخادمي المزدوج (Pixel + Conversions API / CAPI) لتقليل فقدان الإسناد ورفع دقة خوارزميات المنصات.\n' +
          '• لوحة قرار أسبوعية مبنية على بيانات حقيقية فقط؛ عند غياب البيانات يُعرض تنبيه واضح (`Awaiting Data`) بدل أي تقدير مختلق.',
      },
      {
        sequence: 2,
        title: 'ضوابط الامتثال الإعلاني السعودي وحماية المستهلك',
        sourceReference: 'internal://academy/advertising-marketing/adv-801/lesson-2',
        content:
          'الالتزام الإلزامي بالأنظمة الإعلانية في المملكة العربية السعودية:\n' +
          '1) ضوابط الهيئة العامة لتنظيم الإعلام ونظام التجارة الإلكترونية: منع الادعاءات الكاذبة أو المضللة، منع المبالغات غير المثبتة في النتائج المالية أو الصحية أو الطبية، والوضوح التام في السعر والشروط.\n' +
          '2) احترام القيم والثقافة السعودية والذوق العام وحقوق الملكية الفكرية.\n' +
          '3) إبراز التراخيص المطلوبة (مثل ترخيص موثوق أو الفال العقاري أو رقم السجل/المعروف) متى استلزم القطاع ذلك وطلبها من المالك قبل النشر.',
      },
      {
        sequence: 3,
        title: 'دستور عدم التزييف وقفل الانطلاق البشري (Human-in-the-Loop)',
        sourceReference: 'internal://academy/advertising-marketing/adv-801/lesson-3',
        content:
          'المبادئ غير القابلة للتنازل في عالم الذكاء لمنصة جنان برو:\n' +
          '• ممنوع اختلاق أرقام مبيعات، نسب تحويل، عوائد متوقعة غير مبنية على معطيات، أو آراء عملاء وهمية.\n' +
          '• كل حملة أو نص إعلاني أو ملف تصميم/طباعة يُسلَّم كمسودة جاهزة للتنفيذ الفوري خاضعة لاعتماد المالك البشري؛ لا نشر تلقائي ولا ربط ببطاقات صرف إعلاني مباشرة.\n' +
          '• لا ينطلق أي روبوت للتشغيل الحي إلا بعد دخول المالك لمركز الذكاء وإصدار أمر الانطلاق الصريح.',
      },
    ],
    labs: [
      {
        title: 'مختبر 9: تدقيق الامتثال الإعلاني السعودي وبنية التتبع (UTM/CAPI)',
        sourceReference: 'internal://academy/advertising-marketing/adv-801/lab-9',
        instructions:
          'مراجعة حملة إعلانية تجريبية تحتوي على 5 مخالفات نظامية وإحصاءات غير موثقة، واستخراج كل مخالفة بدقة، وإعادة صياغتها بما يمتثل للأنظمة السعودية مع إرفاق جدول تسمية UTM كامل.',
        rubric:
          'اكتشاف جميع المخالفات والأرقام المختلقة بنسبة 100% (40%)، جودة الصياغة البديلة المقنعة والمتوافقة نظاميًا (30%)، دقة بنية UTM وخطوات التتبع (30%).',
      },
      {
        title: 'مختبر 10 (التحدي النهائي ELITE): تنفيذ حملة وكالة إعلانية متكاملة من الصفر للمطبعة',
        sourceReference: 'internal://academy/advertising-marketing/adv-801/lab-10-elite-capstone',
        instructions:
          'تسليم ملف حملة وكالة كاملة يشمل: 1) وثيقة التموضع والقمع البيعي، 2) 3 زوايا نصوص إعلانية عربية وإنجليزية، 3) خطة قنوات 7 أيام واختبارات A/B، 4) حزمة تصاميم رقمية (9:16 و1:1) + مطبوعات جاهزة للمطبعة 300 DPI PDF (كرت + بوستر A4) برمز QR متضمن UTM، 5) تقرير امتثال سعودي وحصر الفجوات دون أي رقم مختلق.',
        rubric:
          'العمق الاستراتيجي وقوة الإقناع (25%)، جودة الإخراج البصري والخطوط العربية/الإنجليزية (25%)، مطابقة ملفات الطباعة 300 DPI ومواصفات القص (25%)، الامتثال السعودي والصدق الكامل وحوكمة التكلفة (25%). يتطلب 90/100 لمستوى ELITE.',
      },
    ],
  }),
]);

/**
 * 12 Hierarchical Advertising & Creative Marketing Skills forming a strict DAG
 * from QUALIFIED -> ADVANCED -> EXPERT -> ELITE.
 */
export const ADVERTISING_SKILLS = Object.freeze([
  // Tier 1: QUALIFIED foundations
  Object.freeze({
    code: 'ADV_BRAND_STRATEGY',
    title: 'استراتيجية النمو والتموضع وهندسة العروض (ICP & Funnel)',
    minimumLevel: 'QUALIFIED',
    prerequisites: [],
  }),
  Object.freeze({
    code: 'ADV_COPYWRITING_AR_EN',
    title: 'كتابة النصوص الإعلانية البيعية وهندسة الخطاف ثنائي اللغة (AR/EN)',
    minimumLevel: 'QUALIFIED',
    prerequisites: [],
  }),
  Object.freeze({
    code: 'ADV_AR_EN_TYPOGRAPHY',
    title: 'إتقان الخطوط العربية والإنجليزية الـ13 والتايبوجرافي الإعلاني',
    minimumLevel: 'QUALIFIED',
    prerequisites: [],
  }),
  Object.freeze({
    code: 'ADV_SAUDI_AD_COMPLIANCE',
    title: 'الامتثال الإعلاني السعودي وحوكمة عدم التزييف والاعتماد البشري',
    minimumLevel: 'QUALIFIED',
    prerequisites: [],
  }),
  // Tier 2: ADVANCED operational mastery
  Object.freeze({
    code: 'ADV_PAID_MEDIA_GROWTH',
    title: 'إدارة الإعلانات المدفوعة (Snap/TikTok/Meta/Google/X/LinkedIn) وCRO',
    minimumLevel: 'ADVANCED',
    prerequisites: ['ADV_BRAND_STRATEGY', 'ADV_COPYWRITING_AR_EN'],
  }),
  Object.freeze({
    code: 'ADV_AI_IMAGE_ART_DIRECTION',
    title: 'التوجيه الفني لمحرك توليد الصور (Imagen 3 / Gemini Image / Studio)',
    minimumLevel: 'ADVANCED',
    prerequisites: ['ADV_BRAND_STRATEGY'],
  }),
  Object.freeze({
    code: 'ADV_LAYOUT_COMPOSITION',
    title: 'التركيب الإعلاني ثنائي اللغة عبر Skia/HarfBuzz والهرمية البصرية',
    minimumLevel: 'ADVANCED',
    prerequisites: ['ADV_AR_EN_TYPOGRAPHY'],
  }),
  Object.freeze({
    code: 'ADV_QR_CONVERSION_ASSETS',
    title: 'هندسة رموز QR الإعلانية وربط المطبوعات بمسارات التحويل الرقمية',
    minimumLevel: 'ADVANCED',
    prerequisites: ['ADV_LAYOUT_COMPOSITION'],
  }),
  // Tier 3: EXPERT agency specialization
  Object.freeze({
    code: 'ADV_PRINT_PREPRESS_300DPI',
    title: 'هندسة الطباعة التجارية الفاخرة 300 DPI (Bleed/Trim/Crop/Registration PDF)',
    minimumLevel: 'EXPERT',
    prerequisites: ['ADV_LAYOUT_COMPOSITION', 'ADV_AR_EN_TYPOGRAPHY'],
  }),
  Object.freeze({
    code: 'ADV_MULTI_FORMAT_PACKS',
    title: 'إنتاج حزم الحملات متعددة المقاسات (رقمي + مطبوع + PNG/WebP/PDF)',
    minimumLevel: 'EXPERT',
    prerequisites: ['ADV_AI_IMAGE_ART_DIRECTION', 'ADV_LAYOUT_COMPOSITION', 'ADV_QR_CONVERSION_ASSETS'],
  }),
  Object.freeze({
    code: 'ADV_ANALYTICS_ATTRIBUTION',
    title: 'القياس والإسناد المنهجي (UTM/Pixel/CAPI/GA4) وتجارب A/B',
    minimumLevel: 'EXPERT',
    prerequisites: ['ADV_PAID_MEDIA_GROWTH', 'ADV_SAUDI_AD_COMPLIANCE'],
  }),
  // Tier 4: ELITE capstone synthesis
  Object.freeze({
    code: 'ADV_AGENCY_DIRECTOR_ELITE',
    title: 'قيادة وكالة إعلان وتسويق وطباعة متكاملة بمستوى النخبة (ELITE)',
    minimumLevel: 'ELITE',
    prerequisites: ['ADV_PRINT_PREPRESS_300DPI', 'ADV_MULTI_FORMAT_PACKS', 'ADV_ANALYTICS_ATTRIBUTION'],
  }),
]);

/**
 * 7 Verified, Checksum-Protected Central Knowledge Base Playbooks
 * stored under the «التسويق الإعلاني» classification and grantable to ANY
 * certified robot in this track (plus synced into the existing ELITE marketing robot).
 */
export const ADVERTISING_KNOWLEDGE_PLAYBOOKS = Object.freeze([
  Object.freeze({
    key: 'strategy_positioning_funnel',
    sourceTitle: 'مرجع التسويق الإعلاني 1: استراتيجية النمو والتموضع والقمع البيعي واقتصاديات الوحدة',
    versionTitle: 'هندسة ICP والتموضع والعرض القيمي والقمع الكامل — الإصدار 1',
    provenanceRef: 'internal://jenan-intelligence/academy/advertising-marketing/playbook-1-strategy/v1',
    content:
      'المرجع التأسيسي الأول في مصنّف «التسويق الإعلاني» بأكاديمية مركز الذكاء:\n' +
      '1) التموضع (Positioning): تحديد الشريحة المثالية (ICP) والألم الحقيقي وصياغة وعد قيمي فارق قابل للإثبات دون أي مبالغة.\n' +
      '2) القمع الكامل (TOFU/MOFU/BOFU): جذب الانتباه والخطاف البصري في قمة القمع، بناء الثقة والإثبات ومعالجة الاعتراضات في منتصفه، والعرض المباشر وتقليل المخاطرة في قاعه.\n' +
      '3) اقتصاديات الوحدة: تقييم الحملات بمعادلات CAC وLTV وROAS وMER وهامش المساهمة بناءً على أرقام المالك الحقيقية فقط دون أي اختلاق.',
  }),
  Object.freeze({
    key: 'copywriting_paid_media_cro',
    sourceTitle: 'مرجع التسويق الإعلاني 2: الكتابة الإعلانية البيعية وشراء الوسائط وتحسين التحويل',
    versionTitle: 'أطر PAS/AIDA/BAB ومنصات الخليج وتحسين صفحات الهبوط — الإصدار 1',
    provenanceRef: 'internal://jenan-intelligence/academy/advertising-marketing/playbook-2-copy-media/v1',
    content:
      'المرجع التطبيقي الثاني في مصنّف «التسويق الإعلاني»:\n' +
      '1) الكتابة البيعية ثنائية اللغة: استخدام PAS وAIDA وBAB وقاعدة أول 3 ثوانٍ للفيديو، وإعادة الصياغة الإبداعية (Transcreation) بين العربية السعودية/الفصحى العصرية والإنجليزية التجارية بدل الترجمة الحرفية.\n' +
      '2) القنوات الإعلانية: Snapchat وTikTok للفيديو العمودي السريع والوصول الواسع؛ Instagram/Meta للهوية وإعادة الاستهداف؛ Google Search لنية الشراء الفورية؛ X للإطلاقات والقطاع المؤسسي؛ LinkedIn للـB2B.\n' +
      '3) تحسين التحويل (CRO): تطابق رسالة الإعلان مع صفحة الهبوط، وضوح فوق الطية على الجوال، وتقليل خطوات التواصل، وتجارب A/B منهجية.',
  }),
  Object.freeze({
    key: 'ai_image_art_direction',
    sourceTitle: 'مرجع التسويق الإعلاني 3: محرك توليد الصور الإعلانية والتوجيه الفني (Imagen 3 & Studio)',
    versionTitle: 'هندسة أوامر Imagen 3 وGemini Image وخلفيات الاستوديو الفاخر — الإصدار 1',
    provenanceRef: 'internal://jenan-intelligence/academy/advertising-marketing/playbook-3-image-engine/v1',
    content:
      'الدليل الهندسي لمحرك توليد الصور (`src/creative/image-provider.mjs`) في مركز الذكاء:\n' +
      '1) قاعدة فصل الصورة عن النص: توجيه محركات الذكاء الاصطناعي لإنتاج تصوير إعلاني استوديو نظيف بمساحة سلبية (Negative Space) بدون أي حروف أو كلمات مشوّهة، ليتولى محرك Skia/HarfBuzz تركيب النصوص بدقة 100%.\n' +
      '2) الأوضاع المتاحة: `STUDIO_LOCAL` (\$0.00 خلفيات استوديو فاخرة محلية فورية)، `IMAGEN_3` (`imagen-3.0-generate-002` — \$0.03 للصورة للتصوير الفوتوغرافي الفائق)، و`GEMINI_FLASH_IMAGE` (`gemini-2.5-flash-image` — \$0.039 للصورة).\n' +
      '3) ترشيد التكلفة والأمان: إعادة استخدام الخلفية المولّدة لكل نسبة أبعاد عبر مقاسات الحزمة، إرسال المفتاح عبر `x-goog-api-key` فقط، والخضوع التام لقفل الانطلاق المزدوج وحارس الإنفاق الذري.',
  }),
  Object.freeze({
    key: 'bilingual_typography_13_fonts',
    sourceTitle: 'مرجع التسويق الإعلاني 4: موسوعة الخطوط العربية والإنجليزية والتايبوجرافي (13 عائلة)',
    versionTitle: 'دليل الـ16 خطًا المدمجة والخطوط الخاصة ومزاوجة الخطوط RTL/LTR — الإصدار 1',
    provenanceRef: 'internal://jenan-intelligence/academy/advertising-marketing/playbook-4-typography/v1',
    content:
      'الموسوعة التطبيقية لمحرك الخطوط (`src/creative/font-registry.mjs` و`assets/fonts/`):\n' +
      '1) العائلات الـ13 المدمجة (16 ملف SIL OFL .ttf): الحديث الهندسي (`Cairo`, `Alexandria`, `Tajawal`, `IBM Plex Sans Arabic`)، النسخ الكلاسيكي (`Amiri`)، الرقعة الخطي (`Aref Ruqaa`)، الكوفي الهندسي (`Reem Kufi`)، خط البوسترات والعروض (`Lalezar`)، والخطوط اللاتينية الفاخرة (`Playfair Display`, `Montserrat`, `Inter`, `Bebas Neue`).\n' +
      '2) خطوط الهوية الخاصة: يدعم المحرك تحميل أي خطوط `.ttf` أو `.otf` خاصة بالمستخدم تلقائيًا من `assets/fonts/custom/`.\n' +
      '3) قواعد الجودة: حد أقصى عائلتين في التصميم الواحد، سلم هرمية طباعية واضح، وتباين لا يقل عن 4.5:1 عبر طبقات التباين الذكية، مع تشكيل HarfBuzz كامل بدون تقطيع حروف عربية.',
  }),
  Object.freeze({
    key: 'commercial_print_prepress_300dpi',
    sourceTitle: 'مرجع التسويق الإعلاني 5: هندسة الطباعة التجارية الفاخرة 300 DPI (PDF جاهز للمطبعة)',
    versionTitle: 'مواصفات MediaBox وBleedBox وTrimBox وعلامات القص والتطابق والـ6 مقاسات — الإصدار 1',
    provenanceRef: 'internal://jenan-intelligence/academy/advertising-marketing/playbook-5-print-300dpi/v1',
    content:
      'الدليل الهندسي لمحرك الطباعة التجارية (`src/creative/print-engine.mjs` و`src/creative/format-presets.mjs`):\n' +
      '1) المقاسات الطباعية الـ6 القياسية: كرت شخصي (`90×50 مم`، 300 DPI)، فلاير `A5` (`148×210 مم`، 300 DPI)، بوستر `A4` (`210×297 مم`، 300 DPI)، بوستر `A3` (`297×420 مم`، 300 DPI)، رول أب معارض (`850×2000 مم`، 150 DPI مع هامش قص 10 مم)، ومنيو/بروشور فاخر (`210×297 مم`، 300 DPI).\n' +
      '2) عناصر ملف `print-ready.pdf`: أبعاد مليمترية محوّلة لنقاط PDF بدقة (`mm * 72 / 25.4`) مع `MediaBox` و`BleedBox` و`TrimBox`، علامات قص متجهية (Crop Marks)، علامات تطابق مركزية (Registration Marks)، شريط معايرة CMYK، وبيانات المطبعة (Slug).\n' +
      '3) الالتزام بالمنطقة الآمنة والشفافية الأوفست: حفظ النصوص والشعارات ورمز QR داخل Safe Zone دائمًا، والتنبيه الصادق لمراجعة بروفايل `CMYK / FOGRA39` عند الطباعة الأوفست التجارية الكبيرة.',
  }),
  Object.freeze({
    key: 'multiformat_studio_and_qr',
    sourceTitle: 'مرجع التسويق الإعلاني 6: التركيب متعدد المقاسات والباقات الرقمية ورموز QR',
    versionTitle: 'الثيمات الـ6 والتخطيطات الـ4 والـ6 مقاسات رقمية وPNG/WebP/QR — الإصدار 1',
    provenanceRef: 'internal://jenan-intelligence/academy/advertising-marketing/playbook-6-studio-qr/v1',
    content:
      'دليل تشغيل استوديو التركيب متعدد المقاسات (`src/creative/layout-compositor.mjs` و`src/creative/studio-service.mjs`):\n' +
      '1) المقاسات الرقمية الـ6: ستوري/ريلز/سناب/تيك توك (`9:16` — 1080×1920)، بوست مربع (`1:1` — 1080×1080)، بوست طولي (`4:5` — 1080×1350)، يوتيوب/عرضي (`16:9` — 1920×1080)، إعلان X/LinkedIn (`1.91:1` — 1200×628)، وبانر ويب عريض.\n' +
      '2) الثيمات الـ6 (`royal_gold_navy`, `saudi_heritage_emerald`, `obsidian_crimson_promo`, `sunset_coral_creative`, `modern_emerald`, `minimal_print_ivory`) والتخطيطات الـ4 (`editorial_hero`, `bold_promo_offer`, `split_luxury`, `print_poster_grid`).\n' +
      '3) رموز QR التحويلية: تضمين روابط UTM في QR عالي التباين مع منطقة هدوء بيضاء، وتصدير مزدوج `artwork.png` و`artwork.webp` (بالإضافة لـ `print-ready.pdf` للمطبوعات) داخل خزنة UUID محمية.',
  }),
  Object.freeze({
    key: 'analytics_saudi_compliance_governance',
    sourceTitle: 'مرجع التسويق الإعلاني 7: القياس والإسناد والامتثال الإعلاني السعودي وحوكمة الإطلاق',
    versionTitle: 'ضوابط UTM/CAPI/GA4 والهيئة العامة لتنظيم الإعلام وعدم التزييف — الإصدار 1',
    provenanceRef: 'internal://jenan-intelligence/academy/advertising-marketing/playbook-7-compliance/v1',
    content:
      'دستور القياس والامتثال والحوكمة في مصنّف «التسويق الإعلاني»:\n' +
      '1) القياس الحقيقي: تسمية UTM موحدة، ربط Pixel + CAPI + GA4، ومعايير قرار واضحة لتجارب A/B.\n' +
      '2) الامتثال الإعلاني السعودي: الالتزام الصارم بضوابط الهيئة العامة لتنظيم الإعلام ونظام التجارة الإلكترونية وحماية المستهلك ومنع أي ادعاء مضلل أو ضمان غير مثبت أو إخفاء للسعر والشروط.\n' +
      '3) الحوكمة الصارمة: عدم اختلاق أي رقم أو شهادة، تسليم جميع الخطط والتصاميم والمطبوعات كمسودات خاضعة لاعتماد المالك البشري، ومنع النشر التلقائي أو الصرف دون أمر انطلاق صريح من المالك.',
  }),
]);
