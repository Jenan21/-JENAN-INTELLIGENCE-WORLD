import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import {
  provisionPilotTrio,
  recordIntelligenceCenterEntry,
  authorizePilotLaunch,
  updatePilotBudgetControls,
} from '../src/factory/pilot-trio.mjs';
import { listRegisteredFonts } from '../src/creative/font-registry.mjs';
import {
  getCreativeStudioCatalog,
  generateCreativeAssetPack,
  readCreativeAssetFile,
} from '../src/creative/studio-service.mjs';
import { createServer } from '../src/server.mjs';
import { createPilotTrioPortalClient } from '../src/bridge-client.mjs';

const OWNER = { id: 'usr_owner_super_admin_001', role: 'SUPER_ADMIN' };
const FAKE_GEMINI_KEY = 'AIzaSyCreativeStudioTestOnly1234567890';
const secret = () => randomBytes(32).toString('hex');

test('font registry loads bundled Arabic & English OFL fonts across modern, Naskh, Ruqaa, Kufi, poster, and luxury serif styles', () => {
  const fonts = listRegisteredFonts();
  assert.ok(fonts.length >= 13);
  const byId = new Map(fonts.map((f) => [f.id, f]));
  for (const id of [
    'cairo', 'ibm_plex_arabic', 'alexandria', 'tajawal',
    'amiri_naskh', 'aref_ruqaa', 'reem_kufi', 'lalezar_poster',
    'playfair_en', 'montserrat_en', 'inter_en', 'bebas_en',
  ]) {
    assert.equal(byId.get(id)?.available, true, `Expected font ${id} to be registered`);
  }
});

test('Creative & Print Studio generates real bilingual PNG, WebP, QR, and press-ready 300-DPI Print PDFs with TrimBox & BleedBox', async () => {
  const db = openStore(':memory:');
  const tmpDir = mkdtempSync(join(tmpdir(), 'jenan-creative-test-'));
  try {
    initializePrivateFactoryStore(db);

    const pack = await generateCreativeAssetPack(
      db,
      {
        formatIds: ['snapchat_tiktok_story', 'instagram_square', 'print_business_card', 'print_a4_poster'],
        themeId: 'royal_gold_obsidian',
        layoutId: 'editorial_hero',
        language: 'bilingual',
        headlineFontId: 'aref_ruqaa',
        bodyFontId: 'ibm_plex_arabic',
        brandName: 'JENAN PRO',
        brandTagAr: 'جنان برو للأعمال',
        eyebrow: 'حملة الإطلاق الحصرية 2026',
        offerBadge: 'عرض محدود',
        headline: 'ضاعف مبيعات منشأتك بذكاء الأعمال السعودي',
        subheadline: 'تشخيص فوري للمبيعات والمخزون والفروع وتقارير تنفيذية جاهزة للقرار في دقائق.',
        bullets: ['تغطية شاملة لكافة فروعك', 'تقارير عربية وإنجليزية احترافية', 'جاهز للعمل الفوري'],
        ctaText: 'ابدأ تجربتك الآن',
        contactLine: 'biz.jenanpro.sa • الرياض — المملكة العربية السعودية',
        qrUrl: 'https://biz.jenanpro.sa',
        backgroundMode: 'STUDIO_LOCAL',
      },
      OWNER,
      { storageRoot: tmpDir },
    );

    assert.equal(pack.assets.length, 4);
    assert.equal(pack.totalCostMicroUsd, 0);
    assert.equal(privateFactorySnapshot(db).creativeStudioAssets, 4);

    // 1. Verify Snapchat 9:16 PNG & WebP dimensions and magic headers
    const story = pack.assets.find((a) => a.formatId === 'snapchat_tiktok_story');
    assert.ok(story);
    assert.equal(story.hasPdf, false);
    const storyPng = readCreativeAssetFile(db, story.id, 'artwork.png', { storageRoot: tmpDir });
    const storyMeta = await sharp(storyPng.buffer).metadata();
    assert.equal(storyMeta.format, 'png');
    assert.equal(storyMeta.width, 1080);
    assert.equal(storyMeta.height, 1920);

    const storyWebp = readCreativeAssetFile(db, story.id, 'artwork.webp', { storageRoot: tmpDir });
    const webpMeta = await sharp(storyWebp.buffer).metadata();
    assert.equal(webpMeta.format, 'webp');
    assert.equal(webpMeta.width, 1080);

    // 2. Verify Print A4 Poster 300-DPI PDF has genuine PDF structure, TrimBox, and BleedBox
    const poster = pack.assets.find((a) => a.formatId === 'print_a4_poster');
    assert.ok(poster);
    assert.equal(poster.hasPdf, true);
    const posterPdf = readCreativeAssetFile(db, poster.id, 'print-ready.pdf', { storageRoot: tmpDir });
    assert.equal(posterPdf.contentType, 'application/pdf');
    assert.equal(posterPdf.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    const loadedPdf = await PDFDocument.load(posterPdf.buffer);
    assert.equal(loadedPdf.getPageCount(), 1);
    const page = loadedPdf.getPage(0);
    const trim = page.getTrimBox();
    const bleed = page.getBleedBox();
    // A4 = 210x297mm -> ~595.28 x 841.89 pt
    assert.ok(Math.abs(trim.width - 595.28) < 1.5, `Unexpected A4 trim width: ${trim.width}`);
    assert.ok(Math.abs(trim.height - 841.89) < 1.5, `Unexpected A4 trim height: ${trim.height}`);
    assert.ok(bleed.width > trim.width && bleed.height > trim.height, 'BleedBox must extend past TrimBox');

    // 3. Reject path traversal & unknown asset files
    assert.throws(() => readCreativeAssetFile(db, '../etc/passwd', 'artwork.png', { storageRoot: tmpDir }), /Invalid asset ID/);
    assert.throws(() => readCreativeAssetFile(db, story.id, '../secret.env', { storageRoot: tmpDir }), /Invalid asset file/);
  } finally {
    db.close();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AI_IMAGE_LIVE mode enforces 2-step Owner Launch Lock, sends x-goog-api-key header, settles micro-USD, and streams over HTTP bridge', async () => {
  const db = openStore(':memory:');
  const tmpDir = mkdtempSync(join(tmpdir(), 'jenan-creative-http-'));
  const portalSecret = secret();
  const captured = [];

  // Build a real 64x64 PNG buffer as mock Google Imagen 3 response
  const mockPhoto = await sharp({
    create: { width: 64, height: 64, channels: 4, background: { r: 14, g: 48, b: 84, alpha: 1 } },
  })
    .png()
    .toBuffer();

  const mockImagenFetch = async (url, init) => {
    captured.push({ url, init });
    return new Response(
      JSON.stringify({
        predictions: [{ bytesBase64Encoded: mockPhoto.toString('base64'), mimeType: 'image/png' }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const { server } = createServer({
    db,
    ownerSecret: secret(),
    reviewerSecret: secret(),
    portalSecret,
    ownerUserId: OWNER.id,
    worldTokensJSON: JSON.stringify({ business: secret() }),
    creativeStorageRoot: tmpDir,
    modelFetchImpl: mockImagenFetch,
    modelEnv: { JENAN_GEMINI_API_KEY: FAKE_GEMINI_KEY },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;

  try {
    const client = createPilotTrioPortalClient({ baseUrl, portalToken: portalSecret });

    // Catalog readable via owner bridge
    const cat = await client.getCreativeCatalog();
    assert.ok(cat.fonts.length >= 13);
    assert.ok(cat.formats.length >= 12);
    assert.equal(cat.aiImageReady, false);

    // AI_IMAGE_LIVE blocked BEFORE owner enters Intelligence Center & issues explicit launch order
    const blockedRes = await fetch(`${baseUrl}api/bridge/owner/creative/generate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: OWNER,
        formatIds: ['instagram_square'],
        headline: 'إعلان اختباري',
        backgroundMode: 'AI_IMAGE_LIVE',
      }),
    });
    assert.equal(blockedRes.status, 423);
    assert.equal(captured.length, 0);

    // Complete 2-step Owner Launch Protocol + enable live mode
    provisionPilotTrio(db, {}, { owner: OWNER });
    recordIntelligenceCenterEntry(db, OWNER, { source: '/admin/intelligence' });
    authorizePilotLaunch(db, { explicitLaunchOrder: true, commandPhrase: 'أمر انطلاق صريح' }, OWNER);
    updatePilotBudgetControls(db, { liveExecutionEnabled: true }, OWNER);

    // Generate 2 same-ratio formats (1:1 Instagram + 1:1 WhatsApp) -> should invoke Imagen ONCE ($0.03 total!)
    const generated = await client.generateCreativePack({
      actor: OWNER,
      formatIds: ['instagram_square', 'whatsapp_promo_card'],
      themeId: 'executive_sapphire',
      layoutId: 'bold_promo_offer',
      language: 'ar',
      headlineFontId: 'reem_kufi',
      bodyFontId: 'cairo',
      headline: 'إطلاق حملة جنان برو الإعلانية',
      subheadline: 'تصميم وإنتاج إعلاني فوري بأعلى دقة عربية وإنجليزية.',
      ctaText: 'اطلب العرض',
      includePdf: true,
      backgroundMode: 'AI_IMAGE_LIVE',
      artPrompt: 'Luxury dark sapphire modern Saudi office skyline',
    });

    assert.equal(generated.assets.length, 2);
    assert.equal(captured.length, 1, 'Same aspect ratio within pack should reuse AI backdrop to save cost');
    assert.equal(captured[0].init.headers['x-goog-api-key'], FAKE_GEMINI_KEY);
    assert.ok(!captured[0].url.includes(FAKE_GEMINI_KEY));
    assert.equal(generated.totalCostMicroUsd, 30_000);

    // Stream PNG & PDF binaries via authenticated owner bridge endpoint
    const firstId = generated.assets[0].id;
    const pngRes = await fetch(`${baseUrl}api/bridge/owner/creative/assets/${firstId}/artwork.png`, {
      headers: { authorization: `Bearer ${portalSecret}` },
    });
    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.headers.get('content-type'), 'image/png');
    assert.ok((await pngRes.arrayBuffer()).byteLength > 2000);

    const pdfRes = await fetch(`${baseUrl}api/bridge/owner/creative/assets/${firstId}/print-ready.pdf`, {
      headers: { authorization: `Bearer ${portalSecret}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');

    // Anonymous binary download rejected (401)
    const anonRes = await fetch(`${baseUrl}api/bridge/owner/creative/assets/${firstId}/artwork.png`);
    assert.equal(anonRes.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
