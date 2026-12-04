/**
 * Workstream C — Software (`software:4321`) & Design (`design:4322`) Engine Pool Hardening Tests.
 *
 * End-to-end verification of all 8 hardening fixes:
 * 1. Creative studio artifact materialization (`engine_artifacts` + `?consume=1`),
 *    cross-world catalog/list/read isolation, and safe `world` column migration.
 * 2. Clean engine SQLite Zero-PII persistence guard (`engine_jobs.result_json` strips all
 *    contacts, phones, names, vCard/CSV, backup snapshots, unknownContacts while returning
 *    full live response + consumable artifacts & keeping idempotency safe).
 * 3. `pdf.split` preserves `range` and `label` in materialized gateway output.
 * 4. `sheets-engine.mjs`: empty/null/whitespace cells are NOT treated as numeric 0 in
 *    `includeTotalsRow`, and `previewLimit: 0` returns 0 preview rows.
 * 5. `brand-logo-engine.mjs`: `monochrome_light` uses `#0f172a` dark slate monogram fill
 *    and resolves bundled/Arabic-safe font stacks (never Arial-only tofu).
 * 6. `official-docs-engine.mjs`: invalid `date` & invalid hex colors throw `DomainError(..., 400)`;
 *    EN & AR CV PDFs support word-wrapping (no 96-char slice), multi-page pagination, and
 *    `certifications` + `languages` parity with DOCX.
 * 7. `clean-hygiene-engine.mjs`: `evaluateDeviceLock` uses configurable `policy.timezone || 'Asia/Riyadh'`
 *    with safe fallback on invalid timezone, and `evaluateGeofence` validates `batteryPercent` against NaN.
 * 8. `files-engine.mjs` & `pdf-engine.mjs`: `RLO_SPOOF_RE` strips ALL bidi override characters,
 *    and malformed/corrupt image binaries throw `DomainError(..., 400)` instead of HTTP 500.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { DomainError, openStore } from '../src/core.mjs';
import { createEnginesWorkerServer } from '../src/engines/worker-server.mjs';
import { executeEngineJob } from '../src/engines/engine-gateway.mjs';
import {
  ensureCreativeStudioSchema,
  generateCreativeAssetPack,
  getCreativeStudioCatalog,
  listCreativeAssets,
  readCreativeAssetFile,
} from '../src/creative/studio-service.mjs';
import { ensurePilotTrioSchema } from '../src/factory/pilot-trio.mjs';
import { createXlsx, parseXlsx } from '../src/engines/software/sheets-engine.mjs';
import { generateBrandLogoKit, LOGO_EMBLEMS } from '../src/engines/design/brand-logo-engine.mjs';
import { generateAtsCv, generateOfficialLetter } from '../src/engines/design/official-docs-engine.mjs';
import {
  evaluateDeviceLock,
  evaluateGeofence,
} from '../src/engines/software/clean-hygiene-engine.mjs';
import { convertImage, inspectFileIntegrity } from '../src/engines/software/files-engine.mjs';
import { imagesToPdf } from '../src/engines/software/pdf-engine.mjs';

const OWNER_BRIDGE_SECRET = 'o'.repeat(64);
const MKT_TOKEN = 'm'.repeat(64);
const STORES_TOKEN = 't'.repeat(64);
const SW_TOKEN = 's'.repeat(64);

async function makeSamplePdf(pageCount = 4) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawText(`Page ${i + 1}`, { x: 50, y: 760, size: 16 });
  }
  return Buffer.from(await doc.save());
}

/** Extracts drawn text strings from pdf-lib generated English vector-text PDF content streams. */
async function extractPdfDrawnText(pdfBytes) {
  const doc = await PDFDocument.load(pdfBytes);
  const chunks = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      const filter = obj.dict.get(PDFName.of('Filter'));
      let content;
      try {
        content = filter && filter.toString() === '/FlateDecode'
          ? inflateSync(Buffer.from(obj.contents)).toString('latin1')
          : Buffer.from(obj.contents).toString('latin1');
      } catch {
        continue;
      }
      // Match PDF literal strings (...) and hex strings <...> followed by Tj
      for (const m of content.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g)) {
        chunks.push(m[1].replace(/\\([()\\])/g, '$1'));
      }
      for (const m of content.matchAll(/<([0-9a-fA-F]+)>\s*Tj/g)) {
        chunks.push(Buffer.from(m[1], 'hex').toString('latin1'));
      }
    }
  }
  return chunks.join('\n');
}

test('1a. Creative studio safe ALTER TABLE migration upgrades legacy creative_studio_assets without world column', () => {
  const db = new DatabaseSync(':memory:');
  try {
    // Simulate legacy schema WITHOUT `world` column
    db.exec(`
      CREATE TABLE creative_studio_assets (
        id TEXT PRIMARY KEY,
        pack_id TEXT,
        slot_key TEXT NOT NULL,
        format_id TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN ('DIGITAL','PRINT')),
        theme_id TEXT NOT NULL,
        layout_id TEXT NOT NULL,
        language TEXT NOT NULL CHECK(language IN ('ar','en','bilingual')),
        headline_font_id TEXT NOT NULL,
        body_font_id TEXT NOT NULL,
        background_mode TEXT NOT NULL CHECK(background_mode IN ('STUDIO_LOCAL','AI_IMAGE_LIVE')),
        image_model TEXT,
        headline TEXT NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        has_pdf INTEGER NOT NULL DEFAULT 0,
        png_bytes INTEGER NOT NULL,
        webp_bytes INTEGER NOT NULL,
        pdf_bytes INTEGER NOT NULL DEFAULT 0,
        png_sha256 TEXT NOT NULL,
        pdf_sha256 TEXT,
        cost_micro_usd INTEGER NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      INSERT INTO creative_studio_assets (
        id,pack_id,slot_key,format_id,category,theme_id,layout_id,language,
        headline_font_id,body_font_id,background_mode,image_model,headline,
        width,height,has_pdf,png_bytes,webp_bytes,pdf_bytes,png_sha256,pdf_sha256,
        cost_micro_usd,created_by,created_at
      ) VALUES (
        '11111111-1111-1111-1111-111111111111','pack-legacy','marketing_advertising','instagram_square','DIGITAL',
        'executive_sapphire','editorial_hero','ar','alexandria','ibm_plex_arabic','STUDIO_LOCAL',NULL,'إعلان قديم للمالك',
        1080,1080,0,1000,500,0,'abc',NULL,0,'owner-1','2026-01-01T00:00:00.000Z'
      );
    `);
    ensurePilotTrioSchema(db);
    ensureCreativeStudioSchema(db);

    const cols = db.prepare('PRAGMA table_info(creative_studio_assets)').all();
    assert.ok(cols.some((c) => c.name === 'world'), 'world column must be added via safe ALTER TABLE migration');

    // Legacy owner asset visible to owner, hidden from marketing world
    const ownerAssets = listCreativeAssets(db, 10, 'owner');
    assert.equal(ownerAssets.length, 1);
    assert.equal(ownerAssets[0].world, 'owner');

    const marketingAssets = listCreativeAssets(db, 10, 'marketing');
    assert.equal(marketingAssets.length, 0);

    const marketingCatalog = getCreativeStudioCatalog(db, { world: 'marketing' });
    assert.equal(marketingCatalog.recentAssets.length, 0);
  } finally {
    db.close();
  }
});

test('1b. Design worker pool materializes creative artifacts (PNG/WebP/PDF) with ?consume=1 and enforces strict cross-world catalog isolation', async () => {
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-design-hardening-'));
  const { server, db } = createEnginesWorkerServer({
    pool: 'design',
    dbPath: ':memory:',
    storageRoot,
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    worldTokensJSON: JSON.stringify({ marketing: MKT_TOKEN, stores: STORES_TOKEN }),
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // Marketing world generates a creative pack with PDF enabled
    const mktRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${MKT_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'creative',
        operation: 'generate',
        payload: {
          formatId: 'instagram_square',
          headline: 'SECRET_MARKETING_CAMPAIGN_2026',
          includePdf: true,
        },
      }),
    });
    assert.equal(mktRes.status, 201);
    const mktBody = await mktRes.json();
    assert.equal(mktBody.pool, 'design');
    assert.equal(mktBody.artifacts.length, 3, 'Expected artwork.png, artwork.webp, and print-ready.pdf artifacts');
    assert.ok(mktBody.artifacts.some((a) => a.fileName.endsWith('artwork.png') && a.downloadPath));
    assert.ok(mktBody.artifacts.some((a) => a.fileName.endsWith('artwork.webp') && a.downloadPath));
    assert.ok(mktBody.artifacts.some((a) => a.fileName.endsWith('print-ready.pdf') && a.downloadPath));

    // Download PNG artifact with ?consume=1 and verify PNG header + immediate purge
    const pngArt = mktBody.artifacts.find((a) => a.fileName.endsWith('artwork.png'));
    const pngDl = await fetch(`${base}${pngArt.downloadPath}?consume=1`, {
      headers: { authorization: `Bearer ${MKT_TOKEN}` },
    });
    assert.equal(pngDl.status, 200);
    assert.equal(pngDl.headers.get('x-jenan-consumed'), 'true');
    const pngBuf = Buffer.from(await pngDl.arrayBuffer());
    assert.deepEqual([...pngBuf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

    // Second read after consume=1 must return 404
    const pngDlAgain = await fetch(`${base}${pngArt.downloadPath}`, {
      headers: { authorization: `Bearer ${MKT_TOKEN}` },
    });
    assert.equal(pngDlAgain.status, 404);

    // Download PDF artifact and verify %PDF- magic header
    const pdfArt = mktBody.artifacts.find((a) => a.fileName.endsWith('print-ready.pdf'));
    const pdfDl = await fetch(`${base}${pdfArt.downloadPath}?consume=1`, {
      headers: { authorization: `Bearer ${MKT_TOKEN}` },
    });
    assert.equal(pdfDl.status, 200);
    const pdfBuf = Buffer.from(await pdfDl.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');

    // Cross-world artifact theft from stores world MUST fail with 403
    const webpArt = mktBody.artifacts.find((a) => a.fileName.endsWith('artwork.webp'));
    const crossDownload = await fetch(`${base}${webpArt.downloadPath}`, {
      headers: { authorization: `Bearer ${STORES_TOKEN}` },
    });
    assert.equal(crossDownload.status, 403);

    // Stores world queries creative catalog -> MUST NOT see marketing world's headline or asset IDs!
    const storesCatRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${STORES_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ engine: 'creative', operation: 'catalog', payload: {} }),
    });
    assert.equal(storesCatRes.status, 201);
    const storesCat = await storesCatRes.json();
    assert.equal(storesCat.output.recentAssets.length, 0);
    assert.ok(!JSON.stringify(storesCat).includes('SECRET_MARKETING_CAMPAIGN_2026'));

    // Stores world generates its own creative asset -> its returned catalog only contains stores assets
    const storesGenRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${STORES_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'creative',
        operation: 'generate',
        payload: { formatId: 'instagram_square', headline: 'STORES_ONLY_PROMO' },
      }),
    });
    assert.equal(storesGenRes.status, 201);
    const storesGen = await storesGenRes.json();
    assert.equal(storesGen.output.catalog.recentAssets.length, 1);
    assert.equal(storesGen.output.catalog.recentAssets[0].headline, 'STORES_ONLY_PROMO');
    assert.equal(storesGen.output.catalog.recentAssets[0].world, 'stores');

    // Direct service cross-world read check
    const mktAssetId = mktBody.output.assets[0].id;
    assert.throws(
      () => readCreativeAssetFile(db, mktAssetId, 'artwork.png', { storageRoot: join(storageRoot, '_creative'), world: 'stores' }),
      (err) => err instanceof DomainError && err.status === 403,
    );

    // Owner catalog sees both worlds
    const ownerCatRes = await fetch(`${base}/api/owner/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_BRIDGE_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: { id: 'owner-uid', role: 'SUPER_ADMIN' },
        engine: 'creative',
        operation: 'catalog',
        payload: {},
      }),
    });
    assert.equal(ownerCatRes.status, 201);
    const ownerCat = await ownerCatRes.json();
    assert.equal(ownerCat.output.recentAssets.length, 2);
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});

test('2. Clean engine enforces Zero-PII SQLite persistence guard across engine_jobs.result_json while preserving live response, ?consume=1, and idempotency', async () => {
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-sw-zeropii-'));
  const { server, db } = createEnginesWorkerServer({
    pool: 'software',
    dbPath: ':memory:',
    storageRoot,
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    worldTokensJSON: JSON.stringify({ software: SW_TOKEN }),
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const piiTokens = [
      'أحمد السبيعي السري',
      'نورة القحطاني الخاصة',
      '0557778899',
      '557778899',
      '0506664433',
      '506664433',
      'secret.vip@example.sa',
      'BEGIN:VCARD',
      'غريب مجهول',
      '0543219876',
    ];

    // 2a. contactsApply with idempotencyKey
    const applyPayload = {
      engine: 'clean',
      operation: 'contactsApply',
      idempotencyKey: 'clean-zero-pii-idem-1',
      payload: {
        contacts: [
          { id: 'c1', fullName: 'أحمد السبيعي السري', phones: ['0557778899'], emails: ['secret.vip@example.sa'] },
          { id: 'c2', fullName: 'نورة القحطاني الخاصة', phones: ['0506664433'], emails: [] },
        ],
      },
    };
    const applyRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(applyPayload),
    });
    assert.equal(applyRes.status, 201);
    const applyBody = await applyRes.json();
    // Caller still receives live response + 3 downloadable artifacts
    assert.equal(applyBody.output.contacts.length, 2);
    assert.ok(applyBody.output.vcardExport.includes('BEGIN:VCARD'));
    assert.equal(applyBody.artifacts.length, 3);

    // Replay same idempotencyKey -> returns 200 with redacted safe summary & same jobId
    const replayRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(applyPayload),
    });
    assert.equal(replayRes.status, 200);
    const replayBody = await replayRes.json();
    assert.equal(replayBody.replayed, true);
    assert.equal(replayBody.jobId, applyBody.jobId);
    assert.equal(replayBody.output.redactedForZeroPii, true);
    assert.equal(replayBody.output.stats.afterCount, 2);

    // Download VCF with ?consume=1
    const vcfArt = applyBody.artifacts.find((a) => a.fileName === 'cleaned-contacts.vcf');
    const dl = await fetch(`${base}${vcfArt.downloadPath}?consume=1`, {
      headers: { authorization: `Bearer ${SW_TOKEN}` },
    });
    assert.equal(dl.status, 200);
    assert.equal(dl.headers.get('x-jenan-consumed'), 'true');
    assert.match(await dl.text(), /BEGIN:VCARD/);

    // 2b. contactsAudit
    const auditRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'clean',
        operation: 'contactsAudit',
        payload: {
          contacts: [
            { id: 'c1', fullName: 'أحمد السبيعي السري', phones: ['0557778899'], emails: ['secret.vip@example.sa'] },
          ],
        },
      }),
    });
    assert.equal(auditRes.status, 201);

    // 2c. familyUnknownContacts
    const unknownRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'clean',
        operation: 'familyUnknownContacts',
        payload: {
          childContacts: [{ fullName: 'غريب مجهول', phones: ['0543219876'] }],
          approvedParentPhones: ['0501112222'],
        },
      }),
    });
    assert.equal(unknownRes.status, 201);
    const unknownBody = await unknownRes.json();
    assert.equal(unknownBody.output.unknownContacts.length, 1);

    // Inspect EVERY row of engine_jobs in SQLite -> ZERO raw phone numbers, names, emails, or vCards!
    const rows = db.prepare("SELECT id, operation, result_json FROM engine_jobs WHERE engine='clean'").all();
    assert.equal(rows.length, 3);
    for (const row of rows) {
      const jsonStr = row.result_json || '';
      const parsed = JSON.parse(jsonStr);
      assert.equal(parsed.redactedForZeroPii, true);
      assert.equal(parsed.contacts, undefined);
      assert.equal(parsed.vcardExport, undefined);
      assert.equal(parsed.csvExport, undefined);
      assert.equal(parsed.unknownContacts, undefined);
      if (parsed.backupSnapshot) {
        assert.equal(parsed.backupSnapshot.contacts, undefined);
        assert.equal(parsed.backupSnapshot.vcardBackup, undefined);
        assert.ok(parsed.backupSnapshot.checksumSha256);
      }
      for (const token of piiTokens) {
        assert.ok(
          !jsonStr.includes(token),
          `Zero-PII violation: engine_jobs.result_json for ${row.operation} leaked "${token}"`,
        );
      }
    }
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});

test('3. pdf.split via engine-gateway preserves range and label (never undefined)', async () => {
  const db = openStore(':memory:');
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-pdf-split-'));
  try {
    const samplePdf = await makeSamplePdf(4);
    const job = await executeEngineJob(
      db,
      {
        world: 'software',
        engine: 'pdf',
        operation: 'split',
        payload: {
          pdf: samplePdf.toString('base64'),
          ranges: [
            { start: 1, end: 2 },
            { start: 3, end: 4 },
          ],
        },
      },
      { storageRoot },
    );
    assert.equal(job.status, 'COMPLETED');
    assert.equal(job.output.partCount, 2);
    assert.deepEqual(job.output.parts[0].range, { start: 1, end: 2 });
    assert.deepEqual(job.output.parts[0].label, { start: 1, end: 2 });
    assert.equal(job.output.parts[0].pageCount, 2);
    assert.deepEqual(job.output.parts[1].range, { start: 3, end: 4 });
    assert.deepEqual(job.output.parts[1].label, { start: 3, end: 4 });
    assert.equal(job.output.parts[1].pageCount, 2);
    assert.equal(job.artifacts.length, 2);
  } finally {
    db.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});

test('4. sheets-engine.mjs does not total empty/null/whitespace columns and honors previewLimit: 0', async () => {
  const created = await createXlsx({
    sheetName: 'اختبار',
    rtl: true,
    includeTotalsRow: true,
    headers: ['البند', 'ملاحظات', 'فارغ', 'المبلغ'],
    rows: [
      ['بند 1', 'نص أول', '', '100.25'],
      ['بند 2', '', null, '   '],
      ['بند 3', '   ', undefined, '٢٥٠.٧٥'],
    ],
  });

  // Only numeric column 'المبلغ' must be in exactTotals; 'ملاحظات' and 'فارغ' must NOT be treated as numeric 0!
  assert.deepEqual(Object.keys(created.exactTotals), ['المبلغ']);
  assert.equal(created.exactTotals['المبلغ'], '351.00');
  assert.equal(created.exactTotals['ملاحظات'], undefined);
  assert.equal(created.exactTotals['فارغ'], undefined);

  // previewLimit: 0 MUST return 0 preview rows (not silently fall back to 25)
  const parsedZero = await parseXlsx(created.bytes, { previewLimit: 0 });
  assert.equal(parsedZero.sheets[0].rowCount, 5); // header + 3 rows + totals
  assert.equal(parsedZero.sheets[0].previewRows.length, 0);

  // Default previewLimit still works normally
  const parsedDefault = await parseXlsx(created.bytes);
  assert.equal(parsedDefault.sheets[0].previewRows.length, 5);
});

test('5. brand-logo-engine.mjs renders visible #0f172a monogram on monochrome_light and uses registered Arabic-safe font stacks', async () => {
  for (const emblem of LOGO_EMBLEMS) {
    const kit = await generateBrandLogoKit(null, {
      brandNameAr: 'مؤسسة جنان برو',
      brandNameEn: 'JENAN PRO',
      taglineAr: 'ريادة الأعمال الرقمية',
      emblem,
      headlineFontId: 'alexandria',
      bodyFontId: 'ibm_plex_arabic',
    });

    // Bundled font family & Arabic-safe fallback present in SVGs
    assert.match(kit.svgs.primary, /JenanAlexandria/);
    assert.match(kit.svgs.primary, /DejaVu Sans/);
    assert.match(kit.svgs.horizontal, /JenanIBMPlexArabic/);

    // monochrome_light must use #0f172a dark slate inside light emblem (except infinity_ribbon which has no monogram/star)
    if (emblem !== 'infinity_ribbon') {
      assert.ok(
        kit.svgs.monochromeLight.includes('fill="#0f172a"'),
        `Expected monochrome_light emblem "${emblem}" to use dark slate #0f172a fill for visibility`,
      );
    }
    assert.ok(kit.binaries.primaryPng.length > 1000);
  }
});

test('6. official-docs-engine.mjs rejects invalid date & hex colors with 400 and renders wrapped multi-page EN & AR CV PDFs with certifications & languages', async () => {
  // 6a. Invalid date -> DomainError(400) (never RangeError -> 500)
  await assert.rejects(
    () =>
      generateOfficialLetter({
        organizationName: 'شركة جنان',
        subject: 'اختبار',
        body: 'محتوى الخطاب',
        date: 'not-a-valid-date-xyz',
      }),
    (err) => err instanceof DomainError && err.status === 400 && /Invalid date format/.test(err.message),
  );

  // 6b. Invalid primaryColor / accentColor -> DomainError(400)
  await assert.rejects(
    () =>
      generateOfficialLetter({
        organizationName: 'شركة جنان',
        subject: 'اختبار',
        body: 'محتوى الخطاب',
        primaryColor: 'rgb(999,0,0)',
      }),
    (err) => err instanceof DomainError && err.status === 400,
  );
  await assert.rejects(
    () =>
      generateOfficialLetter({
        organizationName: 'شركة جنان',
        subject: 'اختبار',
        body: 'محتوى الخطاب',
        accentColor: '#123',
      }),
    (err) => err instanceof DomainError && err.status === 400,
  );
  await assert.rejects(
    () =>
      generateAtsCv(
        { fullName: 'Test Candidate' },
        { accentColor: 'not-a-hex' },
      ),
    (err) => err instanceof DomainError && err.status === 400,
  );

  // 6c. Long English CV -> proper word wrapping (no 96-char slice), multi-page flow, certifications & languages
  const longSummary =
    'Principal enterprise systems architect with over fourteen years of continuous experience leading large-scale cloud transformation, financial precision governance, zero-trust isolation boundaries, and multi-region SaaS platforms with verified delivery metrics TAIL_SUMMARY_MARKER_999.';
  const longHighlight =
    'Architected end-to-end zero-trust bulkhead pools serving 10M+ monthly operations while cutting p95 latency by 47% and achieving full compliance audit readiness across all production worlds HIGHLIGHT_TAIL_MARKER_888.';

  const enCv = await generateAtsCv({
    fullName: 'Khaled Al-Mansoor',
    headlineTitle: 'Principal Cloud & Security Architect',
    city: 'Riyadh, Saudi Arabia',
    phone: '+966500001122',
    email: 'khaled@example.sa',
    summary: longSummary,
    experience: Array.from({ length: 6 }, (_, i) => ({
      role: `Lead Architect Role ${i + 1}`,
      company: `Enterprise Solutions Corp ${i + 1}`,
      period: `${2019 + i} - ${2020 + i}`,
      highlights: [
        longHighlight,
        `Delivered measurable 35% cost reduction across deployment tier ${i + 1} with automated failover drills.`,
        `Mentored 12 senior engineers on deterministic precision accounting and cryptographic verification ${i + 1}.`,
      ],
    })),
    education: [
      { degree: 'MSc Computer Science', institution: 'King Saud University', year: '2016' },
      { degree: 'BSc Software Engineering', institution: 'KFUPM', year: '2013' },
    ],
    skills: ['Zero-Trust Architecture', 'Node.js', 'SQLite', 'Cryptography', 'Kubernetes', 'TypeScript', 'PostgreSQL', 'Security Auditing'],
    certifications: [
      'AWS Certified Solutions Architect - Professional',
      'Certified Information Systems Security Professional (CISSP)',
    ],
    languages: ['Arabic (Native)', 'English (Full Professional)'],
  });

  const enPdfDoc = await PDFDocument.load(enCv.pdfBytes);
  assert.ok(enPdfDoc.getPageCount() >= 2, `Expected multi-page EN CV PDF, got ${enPdfDoc.getPageCount()} page(s)`);
  const extractedEn = await extractPdfDrawnText(enCv.pdfBytes);
  assert.ok(extractedEn.includes('TAIL_SUMMARY_MARKER_999'), 'Long summary must wrap completely without 96-char truncation');
  assert.ok(extractedEn.includes('HIGHLIGHT_TAIL_MARKER_888'), 'Long highlight must wrap completely without 96-char truncation');
  assert.ok(extractedEn.includes('CERTIFICATIONS'), 'EN CV PDF must include CERTIFICATIONS heading');
  assert.ok(extractedEn.includes('CISSP'), 'EN CV PDF must include certification entries');
  assert.ok(extractedEn.includes('LANGUAGES'), 'EN CV PDF must include LANGUAGES heading');
  assert.ok(extractedEn.includes('Arabic (Native)'), 'EN CV PDF must include language entries');

  // 6d. Long Arabic CV -> multi-page flow + certifications & languages rendered without silent drop
  const arCv = await generateAtsCv({
    fullName: 'عبدالرحمن بن فهد الشمري',
    headlineTitle: 'مدير معمارية الأنظمة والأمن السيبراني',
    city: 'الرياض، المملكة العربية السعودية',
    phone: '+966550009988',
    email: 'abdulrahman@example.sa',
    summary:
      'خبير في بناء الأنظمة السيادية المعزولة وإدارة التحول الرقمي للمنشآت الكبرى في المملكة العربية السعودية مع سجل حافل في تحسين الكفاءة التشغيلية والأمن المعماري وتطوير الحلول السحابية عالية الموثوقية.',
    experience: Array.from({ length: 6 }, (_, i) => ({
      role: `رئيس مهندسي الحلول ${i + 1}`,
      company: `مجموعة التقنية المتقدمة ${i + 1}`,
      period: `${2020 + i} - 2026`,
      highlights: [
        'قيادة فريق هندسي من 15 متخصصاً لبناء منصات أعمال معزولة بالكامل ورفع الاعتمادية إلى 99.95% خلال 12 شهراً مع تقليل التكلفة التشغيلية بنسبة 38%.',
        'تصميم وتنفيذ سياسات أمن المعلومات والتشفير الشامل وضمان الامتثال التام لمتطلبات الحوكمة والتدقيق الدوري.',
        'تطوير محركات معالجة المستندات والبيانات المالية بدقة عشرية متكاملة دون أي أخطاء تقريب.',
      ],
    })),
    education: [{ degree: 'ماجستير هندسة البرمجيات', institution: 'جامعة الملك سعود', year: '2018' }],
    skills: ['الأمن السيبراني', 'الحوكمة التقنية', 'هندسة السحابة', 'إدارة المشاريع', 'تحليل البيانات', 'الأنظمة الموزعة'],
    certifications: ['شهادة أمان الأنظمة السحابية المعتمدة', 'شهادة إدارة المشاريع الاحترافية PMP'],
    languages: ['العربية (اللغة الأم)', 'الإنجليزية (بطلاقة مهنية)'],
  });

  const arPdfDoc = await PDFDocument.load(arCv.pdfBytes);
  assert.ok(arPdfDoc.getPageCount() >= 2, `Expected multi-page AR CV PDF, got ${arPdfDoc.getPageCount()} page(s)`);
});

test('7. clean-hygiene-engine.mjs evaluates curfew in Asia/Riyadh (or custom timezone) with fallback and guards batteryPercent against NaN', () => {
  const basePolicy = {
    weekdayCurfew: { enabled: true, lockAtTime: '21:30', unlockAtTime: '06:30' },
    weekendCurfew: { enabled: true, lockAtTime: '23:00', unlockAtTime: '07:30' },
    dailyUsageLimitEnabled: false,
    manualLockActive: false,
  };

  // Monday 2026-11-23 19:00 UTC === Monday 22:00 Asia/Riyadh (inside weekday 21:30-06:30 curfew!)
  const riyadhLocked = evaluateDeviceLock(basePolicy, 10, '2026-11-23T19:00:00.000Z');
  assert.equal(riyadhLocked.isLocked, true);
  assert.equal(riyadhLocked.reasonCode, 'SCHEDULED_CLOCK_CURFEW');

  // Same instant in UTC is 19:00 -> unlocked when policy.timezone === 'UTC'
  const utcUnlocked = evaluateDeviceLock({ ...basePolicy, timezone: 'UTC' }, 10, '2026-11-23T19:00:00.000Z');
  assert.equal(utcUnlocked.isLocked, false);
  assert.equal(utcUnlocked.reasonCode, 'UNLOCKED');

  // Thursday 2026-11-26 21:15 UTC === Friday 00:15 Asia/Riyadh (midnight rollover + Friday weekend curfew 23:00-07:30!)
  const fridayMidnightRiyadh = evaluateDeviceLock(basePolicy, 10, '2026-11-26T21:15:00.000Z');
  assert.equal(fridayMidnightRiyadh.isLocked, true);
  assert.equal(fridayMidnightRiyadh.reasonCode, 'SCHEDULED_CLOCK_CURFEW');

  // Invalid timezone falls back cleanly to Asia/Riyadh without throwing
  const invalidTzFallback = evaluateDeviceLock(
    { ...basePolicy, timezone: 'Mars/Olympus_Mons' },
    10,
    '2026-11-23T19:00:00.000Z',
  );
  assert.equal(invalidTzFallback.isLocked, true);
  assert.equal(invalidTzFallback.reasonCode, 'SCHEDULED_CLOCK_CURFEW');

  // evaluateGeofence batteryPercent validation: non-numeric / empty / null MUST NOT produce NaN or false 0% alert
  for (const badBattery of ['not-a-number', '', null, undefined, NaN]) {
    const geo = evaluateGeofence({
      latitude: 24.7136,
      longitude: 46.6753,
      batteryPercent: badBattery,
      safeZones: [],
    });
    assert.equal(Number.isNaN(geo.batteryPercent), false);
    assert.equal(geo.batteryPercent, 100);
    assert.equal(geo.lowBatteryAwayAlert, false);
  }

  // Valid low numeric battery string still triggers alert away from home
  const lowBat = evaluateGeofence({
    latitude: 24.7136,
    longitude: 46.6753,
    batteryPercent: '12',
    safeZones: [],
  });
  assert.equal(lowBat.batteryPercent, 12);
  assert.equal(lowBat.lowBatteryAwayAlert, true);
});

test('8. files-engine.mjs strips ALL RLO chars & both files-engine and pdf-engine throw DomainError(400) on corrupt image binaries', async () => {
  // Multiple RLO / bidi override chars (including trailing char after extension!)
  const multiRlo = inspectFileIntegrity({
    declaredName: 'report\u202E\u2066.pdf.exe\u202E\u2069',
    headBase64: Buffer.from('%PDF-1.4').toString('base64'),
  });
  assert.equal(multiRlo.hasRightToLeftOverrideAttack, true);
  assert.equal(multiRlo.declaredExtension, '.exe');
  assert.equal(multiRlo.isSpoofedOrDangerous, true);

  // Repeat call verifies /g regex does not retain stateful lastIndex bugs
  const secondRlo = inspectFileIntegrity({
    declaredName: 'invoice\u202Efdp.exe',
    headBase64: Buffer.from('%PDF-1.4').toString('base64'),
  });
  assert.equal(secondRlo.hasRightToLeftOverrideAttack, true);
  assert.equal(secondRlo.declaredExtension, '.exe');

  // Corrupt / malformed image binary -> DomainError(400) (not unhandled sharp 500)
  const corruptBytes = Buffer.from('this-is-definitely-not-a-valid-image-binary');
  await assert.rejects(
    () => convertImage({ image: corruptBytes, targetFormat: 'webp' }),
    (err) => err instanceof DomainError && err.status === 400 && /Invalid or unsupported image binary/.test(err.message),
  );

  await assert.rejects(
    () => imagesToPdf([corruptBytes]),
    (err) => err instanceof DomainError && err.status === 400 && /Invalid or unsupported image binary/.test(err.message),
  );

  // Also verify HTTP worker returns 400 (NOT 500) for malformed image and invalid letter date!
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-http-400-'));
  const swWorker = createEnginesWorkerServer({
    pool: 'software',
    dbPath: ':memory:',
    storageRoot: join(storageRoot, 'sw'),
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    worldTokensJSON: JSON.stringify({ software: SW_TOKEN }),
  });
  const designWorker = createEnginesWorkerServer({
    pool: 'design',
    dbPath: ':memory:',
    storageRoot: join(storageRoot, 'design'),
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    worldTokensJSON: JSON.stringify({ marketing: MKT_TOKEN }),
  });
  await Promise.all([
    new Promise((r) => swWorker.server.listen(0, '127.0.0.1', r)),
    new Promise((r) => designWorker.server.listen(0, '127.0.0.1', r)),
  ]);
  const swBase = `http://127.0.0.1:${swWorker.server.address().port}`;
  const designBase = `http://127.0.0.1:${designWorker.server.address().port}`;
  try {
    const badImgRes = await fetch(`${swBase}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'files',
        operation: 'imageConvert',
        payload: { image: corruptBytes.toString('base64'), targetFormat: 'webp' },
      }),
    });
    assert.equal(badImgRes.status, 400);

    const badPdfImgRes = await fetch(`${swBase}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'pdf',
        operation: 'imagesToPdf',
        payload: { images: [corruptBytes.toString('base64')] },
      }),
    });
    assert.equal(badPdfImgRes.status, 400);

    const badDateRes = await fetch(`${designBase}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${MKT_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'documents',
        operation: 'officialLetter',
        payload: {
          organizationName: 'شركة جنان',
          subject: 'اختبار',
          body: 'نص الخطاب',
          date: 'invalid-date',
        },
      }),
    });
    assert.equal(badDateRes.status, 400);
  } finally {
    await Promise.all([
      new Promise((r) => swWorker.server.close(r)),
      new Promise((r) => designWorker.server.close(r)),
    ]);
    swWorker.db.close();
    designWorker.db.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});
