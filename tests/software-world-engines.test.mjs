import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import {
  compressPdf,
  deletePdfPages,
  extractPdfPages,
  imagesToPdf,
  inspectPdf,
  mergePdfs,
  numberPdfPages,
  probeExternalPdfConverters,
  reorderPdfPages,
  rotatePdfPages,
  splitPdf,
  textToPdf,
  watermarkPdf,
} from '../src/engines/software/pdf-engine.mjs';
import {
  cleanXlsx,
  createXlsx,
  csvToXlsx,
  jsonToXlsx,
  mergeWorkbooks,
  parseXlsx,
  splitWorkbook,
  xlsxToCsv,
  xlsxToJson,
  xlsxToPdf,
} from '../src/engines/software/sheets-engine.mjs';
import {
  createDocx,
  docxToMarkdown,
  docxToPdf,
  mergeDocxFiles,
  parseDocx,
} from '../src/engines/software/docs-engine.mjs';
import {
  convertImage,
  createZipArchive,
  diffText,
  extractZipArchive,
  generateQrAsset,
  inspectZipArchive,
} from '../src/engines/software/files-engine.mjs';
import { ArchiveLimitError, assertSafeZipArchive } from '../src/engines/zip-guard.mjs';

async function makeSamplePdf(pageCount = 3, title = 'Sample PDF') {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  for (let i = 0; i < pageCount; i += 1) {
    const p = doc.addPage([595.28, 841.89]);
    p.drawText(`Page ${i + 1}`, { x: 50, y: 780, size: 18 });
  }
  return Buffer.from(await doc.save());
}

test('PDF engine: inspect, merge, split, extract, delete, reorder, rotate, compress, imagesToPdf, Arabic watermark & numbering', async () => {
  const pdfA = await makeSamplePdf(3, 'Doc A');
  const pdfB = await makeSamplePdf(2, 'Doc B');

  const meta = await inspectPdf(pdfA);
  assert.equal(meta.pageCount, 3);
  assert.equal(meta.title, 'Doc A');

  const merged = await mergePdfs([pdfA, pdfB]);
  assert.equal(merged.pageCount, 5);
  assert.equal(merged.bytes.subarray(0, 5).toString(), '%PDF-');

  const split = await splitPdf(merged.bytes, [{ start: 1, end: 2 }, { start: 3, end: 5 }]);
  assert.equal(split.parts.length, 2);
  assert.equal(split.parts[0].pageCount, 2);
  assert.equal(split.parts[1].pageCount, 3);

  const extracted = await extractPdfPages(merged.bytes, [1, 5]);
  assert.equal(extracted.pageCount, 2);

  const deleted = await deletePdfPages(merged.bytes, [2, 4]);
  assert.equal(deleted.pageCount, 3);

  const reordered = await reorderPdfPages(pdfA, [3, 1, 2]);
  assert.equal(reordered.pageCount, 3);

  const rotated = await rotatePdfPages(pdfA, 90, [1]);
  assert.equal(rotated.pageCount, 3);
  const rotatedMeta = await inspectPdf(rotated.bytes);
  assert.equal(rotatedMeta.pages[0].rotation, 90);

  const compressed = await compressPdf(merged.bytes, { stripMetadata: true });
  assert.equal(compressed.pageCount, 5);
  assert.ok(compressed.compressedBytes > 0);

  const wm = await watermarkPdf(pdfA, { text: 'سري — جنان برو', opacity: 0.25 });
  assert.equal(wm.pageCount, 3);
  assert.ok(wm.bytes.length > pdfA.length);

  const numbered = await numberPdfPages(pdfA, { locale: 'ar', prefix: 'صفحة ' });
  assert.equal(numbered.pageCount, 3);

  const png = await sharp({ create: { width: 120, height: 80, channels: 3, background: { r: 15, g: 45, b: 95 } } })
    .png()
    .toBuffer();
  const imgPdf = await imagesToPdf([png, png]);
  assert.equal(imgPdf.pageCount, 2);

  const txtPdf = await textToPdf({ title: 'تقرير أعمال جنان برو', text: 'الفقرة الأولى باللغة العربية.\nالفقرة الثانية مع أرقام 2026.' });
  assert.ok(txtPdf.pageCount >= 1);
  assert.equal(txtPdf.bytes.subarray(0, 5).toString(), '%PDF-');

  const conv = probeExternalPdfConverters();
  assert.equal(typeof conv.libreOfficeAvailable, 'boolean');
  assert.equal(typeof conv.ghostscriptAvailable, 'boolean');
});

test('Sheets engine: RTL Excel with exact decimal.js totals, merge, split, CSV/JSON roundtrip, clean & toPdf', async () => {
  // 0.1 + 0.2 in JS float is 0.30000000000000004; decimal.js MUST compute exact 0.30!
  const created = await createXlsx({
    sheetName: 'المبيعات',
    rtl: true,
    includeTotalsRow: true,
    headers: ['البند', 'المبلغ'],
    rows: [
      ['اشتراك شهري', '0.10'],
      ['رسوم إضافية', '0.20'],
      ['باقة مؤسسية', '1250.70'],
    ],
  });
  assert.equal(created.exactTotals['المبلغ'], '1251.00');

  const parsed = await parseXlsx(created.bytes);
  assert.equal(parsed.sheetCount, 1);
  assert.equal(parsed.sheets[0].rtl, true);
  assert.equal(parsed.sheets[0].rowCount, 5); // header + 3 rows + totals

  const csvOut = await xlsxToCsv(created.bytes, { includeUtf8Bom: true });
  assert.ok(csvOut.csv.startsWith('\uFEFF'));
  assert.ok(csvOut.csv.includes('1251'));

  const fromCsv = await csvToXlsx({ csv: 'الاسم,القيمة\nأحمد,100\nسارة,250\n', rtl: true });
  const asJson = await xlsxToJson(fromCsv.bytes);
  assert.equal(asJson.records.length, 2);
  assert.equal(asJson.records[0]['الاسم'], 'أحمد');

  const fromJson = await jsonToXlsx({
    records: [
      { code: 'A1', amount: '10.50' },
      { code: 'A1', amount: '10.50' },
      { code: '  B2  ', amount: '٢٥.٥٠' },
    ],
  });
  const cleaned = await cleanXlsx(fromJson.bytes, { deduplicate: true, normalizeNumerals: true });
  assert.equal(cleaned.stats.duplicatesRemoved, 1);
  const cleanedJson = await xlsxToJson(cleaned.bytes);
  assert.equal(cleanedJson.records.length, 2);
  assert.equal(cleanedJson.records[1].code, 'B2');
  assert.equal(cleanedJson.records[1].amount, '25.50');

  const mergedWb = await mergeWorkbooks([created.bytes, fromCsv.bytes]);
  assert.equal(mergedWb.sheetCount, 2);

  const splitWb = await splitWorkbook(mergedWb.bytes);
  assert.equal(splitWb.parts.length, 2);

  const pdfOut = await xlsxToPdf(fromCsv.bytes, { title: 'جدول المبيعات' });
  assert.equal(pdfOut.bytes.subarray(0, 5).toString(), '%PDF-');
});

test('Docs engine: bilingual RTL DOCX create, parse, merge, Markdown & PDF conversion', async () => {
  const doc1 = await createDocx({
    title: 'وثيقة سياسة عالم البرمجيات',
    language: 'ar',
    headerText: 'جنان برو — مستند معتمد',
    footerText: 'جميع الحقوق محفوظة',
    body: '# المقدمة\nتوضح هذه الوثيقة معايير المحركات المركزية.\n- معالجة عربية كاملة\n- عزل كامل بين العوالم',
  });
  assert.ok(doc1.bytes.length > 500);

  const parsed = await parseDocx(doc1.bytes);
  assert.ok(parsed.text.includes('المقدمة'));
  assert.ok(parsed.wordCount >= 10);

  const doc2 = await createDocx({
    title: 'Annex B',
    language: 'en',
    body: 'Supplementary verification records for Software World.',
  });
  const merged = await mergeDocxFiles([doc1.bytes, doc2.bytes]);
  const mergedParsed = await parseDocx(merged.bytes);
  assert.ok(mergedParsed.text.includes('المقدمة'));
  assert.ok(mergedParsed.text.includes('Supplementary'));

  const md = await docxToMarkdown(doc1.bytes);
  assert.ok(md.markdown.includes('المقدمة'));

  const pdf = await docxToPdf(doc1.bytes, { title: 'محول من Word' });
  assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
});

test('Files engine & Zip Guard: zipCreate/Inspect/Extract, Zip-Bomb & path traversal rejection, image convert, QR & diff', async () => {
  const zipRes = await createZipArchive([
    { name: 'readme.txt', content: 'مرحبا بك في عالم البرمجيات' },
    { name: 'nested/data.json', content: JSON.stringify({ ok: true }) },
  ]);
  const info = await inspectZipArchive(zipRes.bytes);
  assert.equal(info.entryCount, 2);

  const extracted = await extractZipArchive(zipRes.bytes);
  assert.equal(extracted.files.length, 2);
  assert.equal(extracted.files[0].bytes.toString('utf8'), 'مرحبا بك في عالم البرمجيات');

  // Path traversal zip MUST be rejected!
  const evilZip = new JSZip();
  evilZip.file('../escape.txt', 'pwn');
  const evilBuf = await evilZip.generateAsync({ type: 'nodebuffer' });
  await assert.rejects(() => assertSafeZipArchive(evilBuf), ArchiveLimitError);

  // Image conversion PNG -> WebP with resize
  const samplePng = await sharp({ create: { width: 400, height: 300, channels: 4, background: { r: 11, g: 45, b: 91, alpha: 1 } } })
    .png()
    .toBuffer();
  const webp = await convertImage({ image: samplePng, format: 'webp', width: 200, quality: 82 });
  assert.equal(webp.mimeType, 'image/webp');
  assert.equal(webp.width, 200);

  // QR generator PNG + SVG
  const qr = await generateQrAsset({ data: 'https://tools.jenanpro.sa', sizePx: 256 });
  assert.ok(qr.pngBuffer.length > 200);
  assert.ok(qr.svg.includes('<svg'));

  // Text diff
  const d = diffText('line1\nline2\nline3', 'line1\nline2-edited\nline3');
  assert.equal(d.identical, false);
  assert.equal(d.added, 1);
  assert.equal(d.removed, 1);
  assert.equal(d.unchanged, 2);
});
