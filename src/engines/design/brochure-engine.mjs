/**
 * JENAN INTELLIGENCE WORLD — Multi-Page Brochure, Tri-Fold/Bi-Fold Print,
 * Company Profile, and Social Media Carousel Engine.
 *
 * - trifold_brochure: 2-sided A4 landscape (6 panels) with BleedBox, TrimBox,
 *   vector Crop Marks, AND dashed Fold Marks at exact panel boundaries.
 * - bifold_brochure: 2-sided A4 landscape (4 panels) with center Fold Mark.
 * - company_profile: Multi-page executive Arabic RTL / English LTR PDF deck (4-12 pages).
 * - carousel_pack: 3-10 cohesive Instagram/LinkedIn carousel slides (PNG + WebP + combined PDF).
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { DomainError } from '../../core.mjs';
import { resolveFontFamily } from '../../creative/font-registry.mjs';
import { THEME_BY_ID } from '../../creative/format-presets.mjs';

const MM_TO_PT = 72 / 25.4;
const pt = (mm) => mm * MM_TO_PT;
const ARABIC_RE = /[\u0600-\u06ff]/;

function wrapText(ctx, text, maxW, maxLines = 12) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(cand).width <= maxW || !cur) {
      cur = cand;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function drawPanelContent(ctx, { x, y, w, h, panel, theme, headFont, bodyFont, isRtl, isCover = false }) {
  const pad = Math.round(w * 0.085);
  const innerW = w - pad * 2;
  const anchorX = isRtl ? x + w - pad : x + pad;
  ctx.save();
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.textBaseline = 'top';

  if (isCover) {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, theme.bgStart);
    grad.addColorStop(1, theme.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(x, y, w, Math.max(8, Math.round(h * 0.012)));
  } else {
    ctx.fillStyle = theme.isLight ? '#fbf9f4' : '#081e3a';
    ctx.fillRect(x, y, w, h);
  }

  let cy = y + pad;
  if (panel.eyebrow) {
    ctx.font = `700 ${Math.round(w * 0.036)}px ${bodyFont}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(String(panel.eyebrow).slice(0, 60), anchorX, cy);
    cy += Math.round(w * 0.068);
  }

  const titleSize = Math.round(w * (isCover ? 0.088 : 0.062));
  ctx.font = `700 ${titleSize}px ${headFont}`;
  ctx.fillStyle = isCover ? '#ffffff' : theme.textPrimary;
  const titleLines = wrapText(ctx, panel.title || '', innerW, 4);
  for (const l of titleLines) {
    ctx.fillText(l, anchorX, cy);
    cy += Math.round(titleSize * 1.32);
  }

  cy += Math.round(w * 0.03);
  ctx.fillStyle = theme.accent;
  const barW = Math.round(innerW * 0.28);
  ctx.fillRect(isRtl ? anchorX - barW : anchorX, cy, barW, Math.max(4, Math.round(w * 0.008)));
  cy += Math.round(w * 0.055);

  if (panel.body) {
    const bodySize = Math.round(w * 0.038);
    ctx.font = `400 ${bodySize}px ${bodyFont}`;
    ctx.fillStyle = isCover ? '#d5ebfa' : theme.textSecondary;
    const bodyLines = wrapText(ctx, panel.body, innerW, 14);
    for (const l of bodyLines) {
      if (cy > y + h - pad * 1.5) break;
      ctx.fillText(l, anchorX, cy);
      cy += Math.round(bodySize * 1.55);
    }
    cy += Math.round(w * 0.03);
  }

  if (Array.isArray(panel.bullets)) {
    const bSize = Math.round(w * 0.036);
    ctx.font = `600 ${bSize}px ${bodyFont}`;
    ctx.fillStyle = isCover ? '#ffffff' : theme.textPrimary;
    for (const item of panel.bullets.slice(0, 6)) {
      if (cy > y + h - pad * 1.4) break;
      ctx.fillText(`✦ ${String(item).slice(0, 80)}`, anchorX, cy);
      cy += Math.round(bSize * 1.65);
    }
  }
  ctx.restore();
}

/**
 * Generates a 2-sided press-ready Tri-Fold (6 panels) or Bi-Fold (4 panels) A4 Landscape PDF
 * with BleedBox, TrimBox, Crop Marks, and vector dashed Fold Marks.
 */
export async function generateFoldedBrochure({
  foldType = 'trifold',
  brandName = 'جنان برو',
  themeId = 'executive_sapphire',
  language = 'ar',
  panels = [],
  qrUrl = '',
}) {
  const isTrifold = foldType !== 'bifold';
  const panelCount = isTrifold ? 6 : 4;
  const cols = isTrifold ? 3 : 2;
  const theme = THEME_BY_ID.get(themeId) ?? THEME_BY_ID.get('executive_sapphire');
  const isRtl = language !== 'en';
  const headFont = resolveFontFamily(isRtl ? 'alexandria' : 'montserrat_en', { language: isRtl ? 'ar' : 'en', role: 'headline' });
  const bodyFont = resolveFontFamily(isRtl ? 'ibm_plex_arabic' : 'inter_en', { language: isRtl ? 'ar' : 'en', role: 'body' });

  const normalizedPanels = Array.from({ length: panelCount }, (_, i) => panels[i] ?? {
    eyebrow: i === 0 ? brandName : `القسم ${i + 1}`,
    title: i === 0 ? brandName : `لوحة ${i + 1}`,
    body: '',
    bullets: [],
  });

  // A4 Landscape: 297 x 210 mm + 3 mm bleed each side (at 150 DPI for fast crisp vector+raster output)
  const trimW = 297;
  const trimH = 210;
  const bleedMm = 3;
  const slugMm = 12;
  const dpi = 150;
  const canvasW = Math.round(((trimW + bleedMm * 2) / 25.4) * dpi);
  const canvasH = Math.round(((trimH + bleedMm * 2) / 25.4) * dpi);
  const bleedPx = Math.round((bleedMm / 25.4) * dpi);
  const panelW = Math.floor((canvasW - bleedPx * 2) / cols);
  const panelH = canvasH - bleedPx * 2;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${brandName} - ${isTrifold ? 'Tri-Fold' : 'Bi-Fold'} Brochure`);
  pdfDoc.setCreator('JENAN INTELLIGENCE WORLD — Multi-Page Brochure Engine');
  const slugFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const sidePngs = [];
  for (let side = 0; side < 2; side += 1) {
    const canvas = createCanvas(canvasW, canvasH);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = theme.bgStart;
    ctx.fillRect(0, 0, canvasW, canvasH);

    for (let col = 0; col < cols; col += 1) {
      const idx = side * cols + col;
      const panel = normalizedPanels[idx];
      const px = bleedPx + col * panelW;
      const isCover = side === 0 && ((isRtl && col === 0) || (!isRtl && col === cols - 1));
      drawPanelContent(ctx, {
        x: px,
        y: bleedPx,
        w: panelW,
        h: panelH,
        panel,
        theme,
        headFont,
        bodyFont,
        isRtl,
        isCover,
      });
      // Subtle vertical fold separator line inside preview
      if (col > 0) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, bleedPx);
        ctx.lineTo(px, bleedPx + panelH);
        ctx.stroke();
      }
    }

    if (side === 0 && qrUrl) {
      const qrBuf = await QRCode.toBuffer(qrUrl, { type: 'png', width: 160, margin: 1 });
      const qrImg = await loadImage(qrBuf);
      const backCol = isRtl ? cols - 1 : 0;
      const qx = bleedPx + backCol * panelW + Math.round((panelW - 160) / 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qx - 10, canvasH - bleedPx - 200, 180, 180);
      ctx.drawImage(qrImg, qx, canvasH - bleedPx - 190, 160, 160);
    }

    const sidePng = canvas.toBuffer('image/png');
    sidePngs.push(sidePng);

    const mediaW = pt(trimW + slugMm * 2);
    const mediaH = pt(trimH + slugMm * 2);
    const page = pdfDoc.addPage([mediaW, mediaH]);
    page.setTrimBox(pt(slugMm), pt(slugMm), pt(trimW), pt(trimH));
    page.setBleedBox(pt(slugMm - bleedMm), pt(slugMm - bleedMm), pt(trimW + bleedMm * 2), pt(trimH + bleedMm * 2));

    const emb = await pdfDoc.embedPng(sidePng);
    page.drawImage(emb, {
      x: pt(slugMm - bleedMm),
      y: pt(slugMm - bleedMm),
      width: pt(trimW + bleedMm * 2),
      height: pt(trimH + bleedMm * 2),
    });

    // Vector Crop Marks + Dashed Fold Marks in slug area
    const markColor = rgb(0.1, 0.1, 0.1);
    const x0 = pt(slugMm);
    const y0 = pt(slugMm);
    const x1 = pt(slugMm + trimW);
    const y1 = pt(slugMm + trimH);
    const gap = pt(bleedMm + 1.5);
    const len = pt(5);
    const line = (ax, ay, bx, by, dashArray) =>
      page.drawLine({ start: { x: ax, y: ay }, end: { x: bx, y: by }, thickness: 0.5, color: markColor, ...(dashArray ? { dashArray } : {}) });

    // Corner crop marks
    line(x0 - gap - len, y0, x0 - gap, y0);
    line(x0, y0 - gap - len, x0, y0 - gap);
    line(x1 + gap, y0, x1 + gap + len, y0);
    line(x1, y0 - gap - len, x1, y0 - gap);
    line(x0 - gap - len, y1, x0 - gap, y1);
    line(x0, y1 + gap, x0, y1 + gap + len);
    line(x1 + gap, y1, x1 + gap + len, y1);
    line(x1, y1 + gap, x1, y1 + gap + len);

    // Fold marks at exact panel divisions
    const foldPositionsMm = isTrifold ? [99, 198] : [148.5];
    for (const fm of foldPositionsMm) {
      const fx = pt(slugMm + fm);
      line(fx, y1 + gap, fx, y1 + gap + len, [2, 2]);
      line(fx, y0 - gap - len, fx, y0 - gap, [2, 2]);
    }

    page.drawText(
      `JENAN PRINT SPEC | ${isTrifold ? 'TRI-FOLD (6 PANELS)' : 'BI-FOLD (4 PANELS)'} | SIDE ${side + 1}/2 | Trim 297x210mm | Bleed 3mm`,
      { x: x0, y: pt(2.5), size: 6.5, font: slugFont, color: rgb(0.25, 0.25, 0.25) },
    );
  }

  const pdfBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: true }));
  return {
    foldType: isTrifold ? 'trifold' : 'bifold',
    panelCount,
    pageCount: 2,
    pdfBytes,
    sidePngs,
    mimeType: 'application/pdf',
  };
}

/**
 * Generates a Multi-Page Executive Company Profile PDF (4 to 12 pages).
 */
export async function generateCompanyProfile({
  companyName,
  tagline = '',
  themeId = 'executive_sapphire',
  language = 'ar',
  pages = [],
  contactLine = '',
  qrUrl = '',
}) {
  if (!companyName || !String(companyName).trim()) {
    throw new DomainError('companyName is required', 400);
  }
  const theme = THEME_BY_ID.get(themeId) ?? THEME_BY_ID.get('executive_sapphire');
  const isRtl = language !== 'en' && (language === 'ar' || ARABIC_RE.test(`${companyName}${tagline}`));
  const headFont = resolveFontFamily(isRtl ? 'alexandria' : 'montserrat_en', { language: isRtl ? 'ar' : 'en', role: 'headline' });
  const bodyFont = resolveFontFamily(isRtl ? 'ibm_plex_arabic' : 'inter_en', { language: isRtl ? 'ar' : 'en', role: 'body' });

  const normalizedPages = [
    { eyebrow: 'COMPANY PROFILE / الملف التعريفي', title: companyName, body: tagline, bullets: [], isCover: true },
    ...(Array.isArray(pages) && pages.length
      ? pages.slice(0, 10)
      : [
          { eyebrow: 'من نحن', title: 'الرؤية والرسالة', body: tagline || companyName, bullets: [] },
          { eyebrow: 'خدماتنا', title: 'الحلول والخدمات المعتمدة', body: '', bullets: [] },
        ]),
    { eyebrow: 'تواصل معنا', title: companyName, body: contactLine, bullets: [], isBackCover: true },
  ];

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${companyName} — Company Profile`);
  pdfDoc.setCreator('JENAN INTELLIGENCE WORLD — Company Profile Engine');

  const w = 1190;
  const h = 1684;
  for (let i = 0; i < normalizedPages.length; i += 1) {
    const p = normalizedPages[i];
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    drawPanelContent(ctx, {
      x: 0,
      y: 0,
      w,
      h,
      panel: p,
      theme,
      headFont,
      bodyFont,
      isRtl,
      isCover: Boolean(p.isCover || p.isBackCover),
    });

    if (p.isBackCover && qrUrl) {
      const qrBuf = await QRCode.toBuffer(qrUrl, { type: 'png', width: 240, margin: 1 });
      const qrImg = await loadImage(qrBuf);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect((w - 270) / 2, h - 420, 270, 270);
      ctx.drawImage(qrImg, (w - 240) / 2, h - 405, 240, 240);
    }

    ctx.font = `600 24px ${bodyFont}`;
    ctx.fillStyle = theme.accent;
    ctx.textAlign = 'center';
    ctx.fillText(`${i + 1} / ${normalizedPages.length}`, w / 2, h - 56);

    const emb = await pdfDoc.embedPng(canvas.toBuffer('image/png'));
    const pdfPage = pdfDoc.addPage([595.28, 841.89]);
    pdfPage.drawImage(emb, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }

  const pdfBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: true }));
  return { pageCount: normalizedPages.length, pdfBytes, mimeType: 'application/pdf' };
}

/**
 * Generates a cohesive 3-10 slide Social Media Carousel Pack (PNG + WebP + combined PDF deck).
 */
export async function generateCarouselPack({
  brandName = 'جنان برو',
  themeId = 'executive_sapphire',
  language = 'ar',
  aspect = 'portrait',
  slides = [],
}) {
  if (!Array.isArray(slides) || slides.length < 2 || slides.length > 10) {
    throw new DomainError('Carousel pack requires 2 to 10 slides', 400);
  }
  const theme = THEME_BY_ID.get(themeId) ?? THEME_BY_ID.get('executive_sapphire');
  const isRtl = language !== 'en';
  const headFont = resolveFontFamily(isRtl ? 'alexandria' : 'montserrat_en', { language: isRtl ? 'ar' : 'en', role: 'headline' });
  const bodyFont = resolveFontFamily(isRtl ? 'ibm_plex_arabic' : 'inter_en', { language: isRtl ? 'ar' : 'en', role: 'body' });

  const w = 1080;
  const h = aspect === 'square' ? 1080 : 1350;
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${brandName} — Social Carousel`);

  const outputs = [];
  for (let i = 0; i < slides.length; i += 1) {
    const s = slides[i];
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    drawPanelContent(ctx, {
      x: 0,
      y: 0,
      w,
      h,
      panel: {
        eyebrow: `${brandName}  •  ${i + 1}/${slides.length}`,
        title: s.title || '',
        body: s.body || '',
        bullets: s.bullets || [],
      },
      theme,
      headFont,
      bodyFont,
      isRtl,
      isCover: i === 0 || i === slides.length - 1,
    });

    // Swipe indicator bar at bottom
    ctx.font = `700 24px ${bodyFont}`;
    ctx.fillStyle = theme.accent;
    ctx.textAlign = 'center';
    ctx.fillText(i < slides.length - 1 ? (isRtl ? 'اسحب للشريحة التالية ←' : 'Swipe Next →') : brandName, w / 2, h - 68);

    const pngBuffer = canvas.toBuffer('image/png');
    const webpBuffer = await sharp(pngBuffer).webp({ quality: 90 }).toBuffer();
    const emb = await pdfDoc.embedPng(pngBuffer);
    const pdfPage = pdfDoc.addPage([w * 0.5, h * 0.5]);
    pdfPage.drawImage(emb, { x: 0, y: 0, width: w * 0.5, height: h * 0.5 });

    outputs.push({ slideIndex: i + 1, pngBuffer, webpBuffer, width: w, height: h });
  }

  const pdfBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: true }));
  return { slideCount: outputs.length, slides: outputs, pdfBytes };
}
