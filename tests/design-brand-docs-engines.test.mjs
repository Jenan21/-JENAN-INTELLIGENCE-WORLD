import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import {
  generateBrandLogoKit,
  getBrandKit,
  listBrandKits,
} from '../src/engines/design/brand-logo-engine.mjs';
import {
  generateCarouselPack,
  generateCompanyProfile,
  generateFoldedBrochure,
} from '../src/engines/design/brochure-engine.mjs';
import {
  auditCvAtsReadiness,
  generateAtsCv,
  generateOfficialLetter,
} from '../src/engines/design/official-docs-engine.mjs';
import { parseDocx } from '../src/engines/software/docs-engine.mjs';
import { inspectPdf } from '../src/engines/software/pdf-engine.mjs';
import { generateCreativeAssetPack } from '../src/creative/studio-service.mjs';

test('Brand Logo & Corporate Brand Kit engine generates SVG suite, 1024px PNG, favicon, Brand Sheet PDF & persists in SQLite', async () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const kit = await generateBrandLogoKit(
      db,
      {
        world: 'marketing',
        organizationKey: 'org-jenan-riyadh',
        brandNameAr: 'شركة النخبة للتقنية',
        brandNameEn: 'ELITE TECH SA',
        taglineAr: 'حلول رقمية متكاملة',
        emblem: 'shield_crown',
        primaryColor: '#0b2d5b',
        accentColor: '#d4af37',
      },
      { id: 'owner-1', role: 'SUPER_ADMIN' },
    );

    assert.ok(kit.svgs.primary.includes('<svg'));
    assert.ok(kit.svgs.horizontal.includes('<svg'));
    assert.ok(kit.svgs.monogram.includes('<svg'));
    assert.ok(kit.svgs.monochromeDark.includes('<svg'));
    assert.ok(kit.svgs.monochromeLight.includes('<svg'));

    const meta1024 = await sharp(kit.binaries.primaryPng).metadata();
    assert.equal(meta1024.width, 1024);
    assert.equal(meta1024.height, 1024);

    const favMeta = await sharp(kit.binaries.faviconPng).metadata();
    assert.equal(favMeta.width, 64);

    assert.equal(kit.binaries.brandSheetPdf.subarray(0, 5).toString(), '%PDF-');
    const primarySwatch = kit.kit.palette.find((c) => c.role === 'primary');
    const accentSwatch = kit.kit.palette.find((c) => c.role === 'accent');
    assert.ok(primarySwatch?.cmyk);
    assert.ok(accentSwatch?.contrastOnDark >= 1);

    const listed = listBrandKits(db, { world: 'marketing' });
    assert.equal(listed.length, 1);
    const fetched = getBrandKit(db, kit.id);
    assert.equal(fetched.kit.brandNameEn, 'ELITE TECH SA');
  } finally {
    db.close();
  }
});

test('Brochure engine generates Tri-Fold (6 panels), Bi-Fold (4 panels), multi-page Company Profile & Carousel Pack', async () => {
  const trifold = await generateFoldedBrochure({
    foldType: 'trifold',
    brandName: 'جنان للتسويق الإعلاني',
    language: 'ar',
    panels: [
      { eyebrow: 'الوجه الرئيسي', title: 'بروشور خدمات التسويق', body: 'إدارة حملات وهوية بصرية شاملة.' },
      { title: 'عن المنشأة', body: 'خبرة تنفيذية في السوق السعودي.' },
      { title: 'تواصل معنا', body: 'الرياض — المملكة العربية السعودية' },
      { title: 'إدارة الحسابات', body: 'جدولة ونشر محكوم.' },
      { title: 'تصميم الهوية', body: 'شعارات ومطبوعات عالية الدقة.' },
      { title: 'الحملات الممولة', body: 'ضوابط ميزانية دقيقة.' },
    ],
  });
  assert.equal(trifold.foldType, 'trifold');
  assert.equal(trifold.panelCount, 6);
  assert.equal(trifold.pageCount, 2);
  assert.equal(trifold.sidePngs.length, 2);
  const trifoldMeta = await inspectPdf(trifold.pdfBytes);
  assert.equal(trifoldMeta.pageCount, 2);

  const bifold = await generateFoldedBrochure({
    foldType: 'bifold',
    brandName: 'JENAN STUDIO',
    language: 'en',
    panels: [
      { title: 'Executive Brochure', body: 'Precision print.' },
      { title: 'Contact', body: 'Riyadh, KSA' },
      { title: 'Services', body: 'Design & Marketing' },
      { title: 'Results', body: 'Governed operations' },
    ],
  });
  assert.equal(bifold.panelCount, 4);

  const profile = await generateCompanyProfile({
    companyName: 'مجموعة جنان للأعمال',
    tagline: 'منظومة عوالم رقمية متكاملة',
    language: 'ar',
    pages: [
      { title: 'من نحن', body: 'نقدم حلولاً متكاملة للمنشآت.', bullets: ['الجودة', 'الأمان', 'الابتكار'] },
      { title: 'خدماتنا', body: 'البرمجيات والتسويق والتصميم.' },
      { title: 'منهجية العمل', body: 'حوكمة وعزل كامل لكل عالم.' },
    ],
  });
  assert.equal(profile.pageCount, 5); // cover + 3 content pages + closing back-cover

  const carousel = await generateCarouselPack({
    brandName: 'جنان برو',
    language: 'ar',
    slides: [
      { title: '5 خطوات لهوية بصرية قوية', body: 'دليل عملي للمنشآت السعودية' },
      { title: '1. شعار متجه واضح', body: 'استخدم SVG قابل للتكبير والطباعة' },
      { title: '2. لوحة ألوان متباينة', body: 'تأكد من تباين WCAG للقراءة' },
    ],
  });
  assert.equal(carousel.slideCount, 3);
  assert.equal(carousel.slides.length, 3);
  assert.equal(carousel.pdfBytes.subarray(0, 5).toString(), '%PDF-');
});

test('Official Docs engine generates bilingual Official Letter (PDF + DOCX + Hijri/Gregorian) and ATS CV (PDF + DOCX + Audit)', async () => {
  const letter = await generateOfficialLetter({
    organizationNameAr: 'شركة جنان لحلول الأعمال',
    organizationNameEn: 'JENAN BUSINESS SOLUTIONS',
    crNumber: '1010998877',
    vatNumber: '310123456700003',
    referenceNumber: 'JN-2026-0412',
    recipientName: 'مدير إدارة المشتريات المحترم',
    recipientTitle: 'شركة الشريك الاستراتيجي',
    subject: 'عرض شراكة خدمات التسويق والتصميم المؤسسي',
    body: 'نهديكم أطيب التحيات، ويسعدنا تقديم عرضنا المتكامل لإدارة الهوية البصرية والحملات الرقمية.',
    bullets: ['إعداد الهوية البصرية الكاملة', 'تصميم المطبوعات والبروشورات', 'إدارة صفحات التواصل بآلية اعتماد'],
    signatoryName: 'الإدارة التنفيذية',
    signatoryTitle: 'المدير العام',
    verificationUrl: 'https://biz.jenanpro.sa/verify/JN-2026-0412',
  });
  assert.equal(letter.referenceNumber, 'JN-2026-0412');
  assert.ok(letter.dates.hijri.length > 4);
  assert.equal(letter.pdfBytes.subarray(0, 5).toString(), '%PDF-');
  const parsedLetterDocx = await parseDocx(letter.docxBytes);
  assert.ok(parsedLetterDocx.text.includes('عرض شراكة خدمات التسويق'));

  // Arabic ATS CV
  const arCv = await generateAtsCv(
    {
      fullName: 'عبدالله بن محمد العتيبي',
      headlineTitle: 'مدير تسويق رقمي ونمو',
      city: 'الرياض، السعودية',
      phone: '+966500000001',
      email: 'abdullah@example.sa',
      summary: 'خبرة تتجاوز 8 سنوات في قيادة حملات التسويق الرقمي وإدارة الهويات البصرية للمنشآت السعودية.',
      experience: [
        {
          role: 'مدير التسويق الرقمي',
          company: 'شركة الرواد',
          period: '2022 - 2026',
          highlights: ['رفع المبيعات الرقمية بنسبة 42% خلال 12 شهراً', 'إدارة أكثر من 18 مشروع هوية بصرية'],
        },
      ],
      education: [{ degree: 'بكالوريوس تسويق', institution: 'جامعة الملك سعود', year: '2018' }],
      skills: ['إدارة الحملات', 'SEO', 'Google Ads', 'Meta Ads', 'تحليل البيانات'],
    },
    { targetJobKeywords: ['SEO', 'Google Ads', 'CRM'] },
  );
  assert.equal(arCv.atsAudit.passedChecks, arCv.atsAudit.totalChecks);
  assert.deepEqual(arCv.atsAudit.keywordAudit.matched, ['SEO', 'Google Ads']);
  assert.deepEqual(arCv.atsAudit.keywordAudit.missing, ['CRM']);
  assert.equal(arCv.pdfBytes.subarray(0, 5).toString(), '%PDF-');
  const parsedCvDocx = await parseDocx(arCv.docxBytes);
  assert.ok(parsedCvDocx.text.includes('عبدالله بن محمد العتيبي'));

  // English ATS CV produces native searchable vector-text PDF
  const enCv = await generateAtsCv({
    fullName: 'Sara Al-Harbi',
    headlineTitle: 'Senior Product Designer',
    email: 'sara@example.sa',
    phone: '+966500000002',
    summary: 'Product designer with 7+ years building bilingual SaaS design systems and enterprise interfaces.',
    experience: [{ role: 'Lead Designer', company: 'Jenan', period: '2023-2026', highlights: ['Increased conversion by 35%'] }],
    education: [{ degree: 'BSc Design', institution: 'PNU', year: '2019' }],
    skills: ['Figma', 'Design Systems', 'Typography', 'UX Research'],
  });
  assert.equal(enCv.searchableVectorTextPdf, true);
  assert.equal(enCv.pdfBytes.subarray(0, 5).toString(), '%PDF-');

  const auditOnly = auditCvAtsReadiness({ fullName: 'Test User' });
  assert.equal(auditOnly.checks.hasFullName, true);
  assert.equal(auditOnly.checks.hasContactEmail, false);
});

test('Upgraded Creative Studio composites real brandLogoBase64 and productImageBase64 cleanly', async () => {
  const db = openStore();
  const tmpDir = mkdtempSync(join(tmpdir(), 'jenan-creative-embed-'));
  try {
    initializePrivateFactoryStore(db);
    const logoPng = await sharp({ create: { width: 180, height: 180, channels: 4, background: { r: 212, g: 175, b: 55, alpha: 1 } } })
      .png()
      .toBuffer();
    const productPng = await sharp({ create: { width: 640, height: 480, channels: 4, background: { r: 240, g: 245, b: 255, alpha: 1 } } })
      .png()
      .toBuffer();

    const pack = await generateCreativeAssetPack(
      db,
      {
        formatId: 'instagram_square',
        themeId: 'executive_sapphire',
        layoutId: 'editorial_hero',
        language: 'ar',
        brandName: 'جنان برو',
        headline: 'أطلق حملتك الإعلانية بهوية متكاملة',
        subheadline: 'دمج حقيقي للشعار وصورة المنتج بدقة احترافية.',
        ctaText: 'ابدأ الآن',
        brandLogoBase64: logoPng.toString('base64'),
        productImageBase64: productPng.toString('base64'),
      },
      { id: 'owner-1', role: 'SUPER_ADMIN' },
      { storageRoot: tmpDir },
    );
    assert.equal(pack.assets.length, 1);
    assert.ok(pack.assets[0].pngBytes > 5000);
    assert.ok(pack.assets[0].webpBytes > 1000);
  } finally {
    db.close();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
