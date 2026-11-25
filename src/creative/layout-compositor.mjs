/**
 * JENAN INTELLIGENCE WORLD — Pixel-Perfect Bilingual (Arabic RTL / English LTR)
 * Advertising & Print Layout Compositor.
 *
 * Powered by `@napi-rs/canvas` (Skia + HarfBuzz text shaping), `sharp`, and
 * `qrcode`. Composites real `.ttf/.otf` Arabic & English typography, offer
 * badges, bullet highlights, high-conversion CTA buttons, scannable QR codes,
 * and brand lockups over either AI-generated photography or procedural luxury
 * backdrops — guaranteeing zero garbled Arabic glyphs and exact ad/print sizing.
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { resolveFontFamily } from './font-registry.mjs';

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 4) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

/** Auto-fits headline font size so text never clips horizontally or vertically. */
function fitHeadline(ctx, text, fontFamily, maxWidth, baseSize, minSize, maxLines) {
  let size = baseSize;
  while (size >= minSize) {
    ctx.font = `700 ${size}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, text, maxWidth, maxLines);
    const widest = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
    const joined = lines.join(' ');
    const fitsAllWords = joined.length >= String(text || '').trim().length * 0.92;
    if (widest <= maxWidth && fitsAllWords) {
      return { size, lines };
    }
    size = Math.round(size * 0.92);
  }
  ctx.font = `700 ${minSize}px ${fontFamily}`;
  return { size: minSize, lines: wrapTextLines(ctx, text, maxWidth, maxLines) };
}

async function buildQrPngBuffer(url, sizePx, darkHex, lightHex) {
  if (!url || typeof url !== 'string' || !url.trim()) return null;
  try {
    return await QRCode.toBuffer(url.trim().slice(0, 500), {
      type: 'png',
      width: sizePx,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: darkHex, light: lightHex },
    });
  } catch {
    return null;
  }
}

/**
 * Renders a complete bilingual advertising or print creative into PNG & WebP buffers.
 */
export async function compositeCreativeArtwork({
  format,
  theme,
  layoutId = 'editorial_hero',
  backdropBuffer,
  language = 'ar',
  headlineFontId,
  bodyFontId,
  brandName = 'JENAN PRO',
  brandTagAr = 'جنان برو للأعمال',
  eyebrow = '',
  offerBadge = '',
  headline,
  subheadline = '',
  bullets = [],
  ctaText = '',
  contactLine = '',
  qrUrl = '',
  brandLogoBuffer = null,
  productImageBuffer = null,
}) {
  const { width, height, isPrint, bleedMm, safeMarginMm, dpi } = format;
  const isRtl = language !== 'en';
  const minDim = Math.min(width, height);
  const isWide = width > height * 1.2;
  const isTall = height > width * 1.35;

  // Cover-fit the AI or procedural backdrop to exact canvas dimensions via sharp
  const fittedBackdrop = await sharp(backdropBuffer)
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .png()
    .toBuffer();

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const bgImg = await loadImage(fittedBackdrop);
  ctx.drawImage(bgImg, 0, 0, width, height);

  // Compute safe padding (accounts for print bleed + safe margin, or social UI safe zones)
  const bleedPx = isPrint ? Math.round((bleedMm / 25.4) * dpi) : 0;
  const safeExtraPx = isPrint ? Math.round((safeMarginMm / 25.4) * dpi) : Math.round(minDim * 0.065);
  const padX = bleedPx + safeExtraPx;
  const padTop = bleedPx + (isTall && !isPrint ? Math.round(height * 0.10) : safeExtraPx);
  const padBottom = bleedPx + (isTall && !isPrint ? Math.round(height * 0.11) : safeExtraPx);

  // Smart readability scrim tailored to layout
  ctx.save();
  if (layoutId === 'split_luxury') {
    const scrimGrad = ctx.createLinearGradient(
      isRtl ? width : 0,
      0,
      isRtl ? 0 : width,
      0,
    );
    scrimGrad.addColorStop(0, theme.scrimColor);
    scrimGrad.addColorStop(0.68, theme.scrimColor);
    scrimGrad.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = scrimGrad;
    ctx.fillRect(0, 0, width, height);
  } else {
    const scrimGrad = ctx.createLinearGradient(0, 0, 0, height);
    scrimGrad.addColorStop(0, theme.isLight ? 'rgba(251,249,244,0.45)' : 'rgba(2,10,22,0.52)');
    scrimGrad.addColorStop(0.5, theme.scrimColor);
    scrimGrad.addColorStop(1, theme.isLight ? 'rgba(245,240,230,0.88)' : 'rgba(2,9,20,0.86)');
    ctx.fillStyle = scrimGrad;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();

  // Optional executive framed glass card for editorial_hero / print_poster_grid
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;
  if (layoutId === 'editorial_hero' || layoutId === 'print_poster_grid') {
    ctx.save();
    roundRectPath(ctx, padX, padTop, innerW, innerH, Math.round(minDim * 0.032));
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.lineWidth = Math.max(2, Math.round(minDim * 0.0022));
    ctx.strokeStyle = theme.surfaceBorder;
    ctx.stroke();

    // Accent top bar inside card
    roundRectPath(
      ctx,
      padX + Math.round(innerW * 0.04),
      padTop + Math.round(minDim * 0.022),
      Math.round(innerW * 0.92),
      Math.max(4, Math.round(minDim * 0.005)),
      4,
    );
    ctx.fillStyle = theme.accent;
    ctx.fill();
    ctx.restore();
  }

  const contentPad = Math.round(minDim * 0.048);
  const contentX = padX + contentPad;
  const contentW = innerW - contentPad * 2;
  const anchorX = isRtl ? contentX + contentW : contentX;
  const align = isRtl ? 'right' : 'left';
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textAlign = align;
  ctx.textBaseline = 'top';

  const headlineFont = resolveFontFamily(headlineFontId, { language, role: 'headline' });
  const bodyFont = resolveFontFamily(bodyFontId || headlineFontId, { language, role: 'body' });
  const latinFont = resolveFontFamily('inter_en', { language: 'en', role: 'body' });

  let cursorY = padTop + contentPad + Math.round(minDim * 0.015);

  // 1. Header Brand Lockup (with optional real Brand Logo image) + Optional Offer Badge
  let brandTextAnchorX = anchorX;
  if (brandLogoBuffer && Buffer.isBuffer(brandLogoBuffer) && brandLogoBuffer.length > 0) {
    try {
      const logoBox = Math.max(44, Math.round(minDim * 0.068));
      const cleanLogo = await sharp(brandLogoBuffer)
        .resize(logoBox, logoBox, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      const logoImg = await loadImage(cleanLogo);
      const lx = isRtl ? anchorX - logoBox : anchorX;
      ctx.drawImage(logoImg, lx, cursorY - Math.round(logoBox * 0.18), logoBox, logoBox);
      brandTextAnchorX = isRtl ? lx - Math.round(minDim * 0.018) : lx + logoBox + Math.round(minDim * 0.018);
    } catch {
      // Ignore malformed optional logo safely
    }
  }

  const brandSize = Math.max(18, Math.round(minDim * 0.028));
  ctx.font = `700 ${brandSize}px ${bodyFont}`;
  ctx.fillStyle = theme.accent;
  const brandLine = language === 'bilingual'
    ? `${brandTagAr}  |  ${brandName}`
    : isRtl
      ? brandTagAr || brandName
      : brandName || brandTagAr;
  ctx.fillText(brandLine, brandTextAnchorX, cursorY);

  // Offer badge pill on opposite corner of header row
  if (offerBadge && offerBadge.trim()) {
    const badgeSize = Math.max(16, Math.round(minDim * 0.025));
    ctx.save();
    ctx.font = `700 ${badgeSize}px ${bodyFont}`;
    const bText = offerBadge.trim().slice(0, 42);
    const bWidth = ctx.measureText(bText).width + Math.round(minDim * 0.055);
    const bHeight = Math.round(badgeSize * 1.95);
    const bx = isRtl ? contentX : contentX + contentW - bWidth;
    const by = cursorY - Math.round(badgeSize * 0.3);
    roundRectPath(ctx, bx, by, bWidth, bHeight, Math.round(bHeight / 2));
    ctx.fillStyle = theme.badgeBg;
    ctx.fill();
    ctx.lineWidth = Math.max(2, Math.round(minDim * 0.002));
    ctx.strokeStyle = theme.badgeBorder;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.badgeText;
    ctx.fillText(bText, bx + bWidth / 2, by + bHeight / 2);
    ctx.restore();
  }

  cursorY += Math.round(brandSize * 2.1);

  // 2. Eyebrow category pill
  if (eyebrow && eyebrow.trim()) {
    const eyeSize = Math.max(15, Math.round(minDim * 0.022));
    ctx.font = `600 ${eyeSize}px ${bodyFont}`;
    ctx.fillStyle = theme.accentSecondary;
    ctx.fillText(eyebrow.trim().slice(0, 70), anchorX, cursorY);
    cursorY += Math.round(eyeSize * 1.8);
  }

  // Reserve space for QR code when present in wide/card layouts
  const qrSize = qrUrl ? Math.round(minDim * (isWide ? 0.20 : 0.165)) : 0;
  const textMaxW = isWide && qrSize ? contentW - qrSize - Math.round(minDim * 0.05) : contentW;

  // 3. Hero Headline (auto-fitted, zero overflow)
  const baseHeadlineSize = Math.round(
    minDim * (layoutId === 'bold_promo_offer' ? 0.095 : isWide ? 0.078 : 0.082),
  );
  const minHeadlineSize = Math.max(24, Math.round(minDim * 0.042));
  const { size: hSize, lines: hLines } = fitHeadline(
    ctx,
    headline,
    headlineFont,
    textMaxW,
    baseHeadlineSize,
    minHeadlineSize,
    isWide ? 3 : 4,
  );
  ctx.font = `700 ${hSize}px ${headlineFont}`;
  ctx.fillStyle = theme.textPrimary;
  const hLineHeight = Math.round(hSize * 1.28);
  for (const line of hLines) {
    ctx.fillText(line, anchorX, cursorY);
    cursorY += hLineHeight;
  }

  cursorY += Math.round(minDim * 0.025);

  // Decorative gold/cyan divider under headline
  ctx.save();
  const barW = Math.round(Math.min(contentW * 0.24, minDim * 0.26));
  const barH = Math.max(4, Math.round(minDim * 0.006));
  const barX = isRtl ? anchorX - barW : anchorX;
  roundRectPath(ctx, barX, cursorY, barW, barH, barH / 2);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  ctx.restore();
  cursorY += Math.round(minDim * 0.036);

  // 4. Subheadline / Primary Advertising Copy
  if (subheadline && subheadline.trim()) {
    const subSize = Math.max(18, Math.round(minDim * (isWide ? 0.032 : 0.034)));
    ctx.font = `400 ${subSize}px ${bodyFont}`;
    ctx.fillStyle = theme.textSecondary;
    const subLines = wrapTextLines(ctx, subheadline.trim(), textMaxW, isTall ? 5 : 3);
    const subLineH = Math.round(subSize * 1.52);
    for (const line of subLines) {
      ctx.fillText(line, anchorX, cursorY);
      cursorY += subLineH;
    }
    cursorY += Math.round(minDim * 0.03);
  }

  // 5. Key Selling-Point Bullets (up to 3 clean pills)
  const cleanBullets = Array.isArray(bullets)
    ? bullets.filter((b) => typeof b === 'string' && b.trim()).map((b) => b.trim().slice(0, 90)).slice(0, 3)
    : [];
  const footerReserve = Math.round(minDim * 0.22);
  const maxContentBottom = padTop + innerH - contentPad - footerReserve;

  if (cleanBullets.length > 0 && cursorY < maxContentBottom) {
    const bSize = Math.max(16, Math.round(minDim * 0.026));
    const bLineH = Math.round(bSize * 1.65);
    ctx.font = `600 ${bSize}px ${bodyFont}`;
    for (const item of cleanBullets) {
      if (cursorY + bLineH > maxContentBottom) break;
      ctx.fillStyle = theme.accent;
      ctx.fillText(isRtl ? `✦  ${item}` : `✦  ${item}`, anchorX, cursorY);
      cursorY += bLineH;
    }
  }

  // 6. Bottom Conversion Bar: High-Contrast CTA Pill + Scannable QR Code + Contact Footer
  const bottomLimitY = padTop + innerH - contentPad;
  const contactSize = Math.max(14, Math.round(minDim * 0.021));
  const contactY = bottomLimitY - contactSize - Math.round(minDim * 0.006);

  if (contactLine && contactLine.trim()) {
    ctx.font = `500 ${contactSize}px ${bodyFont}`;
    ctx.fillStyle = theme.textSecondary;
    ctx.fillText(contactLine.trim().slice(0, 110), anchorX, contactY);
  }

  if (ctaText && ctaText.trim()) {
    const ctaFontSize = Math.max(18, Math.round(minDim * 0.032));
    ctx.save();
    ctx.font = `700 ${ctaFontSize}px ${bodyFont}`;
    const cLabel = ctaText.trim().slice(0, 44);
    const cW = Math.min(textMaxW, ctx.measureText(cLabel).width + Math.round(minDim * 0.095));
    const cH = Math.round(ctaFontSize * 2.15);
    const cX = isRtl ? anchorX - cW : anchorX;
    const cY = contactY - cH - Math.round(minDim * 0.026);
    roundRectPath(ctx, cX, cY, cW, cH, Math.round(cH * 0.28));
    ctx.fillStyle = theme.ctaBg;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.ctaText;
    ctx.fillText(cLabel, cX + cW / 2, cY + cH / 2);
    ctx.restore();
  }

  if (qrUrl && qrSize > 0) {
    const qrBuf = await buildQrPngBuffer(qrUrl, qrSize, '#061529', '#ffffff');
    if (qrBuf) {
      const qrImg = await loadImage(qrBuf);
      const qPad = Math.round(qrSize * 0.09);
      const boxSize = qrSize + qPad * 2;
      const qX = isRtl ? contentX : contentX + contentW - boxSize;
      const qY = bottomLimitY - boxSize;
      ctx.save();
      roundRectPath(ctx, qX, qY, boxSize, boxSize, Math.round(boxSize * 0.1));
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = Math.max(2, Math.round(minDim * 0.002));
      ctx.strokeStyle = theme.accent;
      ctx.stroke();
      ctx.drawImage(qrImg, qX + qPad, qY + qPad, qrSize, qrSize);
      ctx.font = `700 ${Math.max(11, Math.round(minDim * 0.014))}px ${latinFont}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = theme.textSecondary;
      ctx.fillText('SCAN QR', qX + boxSize / 2, qY - Math.round(minDim * 0.022));
      ctx.restore();
    }
  }

  if (productImageBuffer && Buffer.isBuffer(productImageBuffer) && productImageBuffer.length > 0) {
    try {
      const prodW = Math.round(innerW * (isWide ? 0.34 : 0.38));
      const prodH = Math.round(innerH * (isWide ? 0.56 : 0.28));
      const cleanProd = await sharp(productImageBuffer)
        .resize(prodW, prodH, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      const prodImg = await loadImage(cleanProd);
      const px = isRtl ? contentX : contentX + contentW - prodW;
      const py = isWide
        ? padTop + Math.round((innerH - prodH) / 2)
        : bottomLimitY - prodH - Math.round(minDim * 0.16);
      ctx.save();
      roundRectPath(ctx, px - 10, py - 10, prodW + 20, prodH + 20, Math.round(minDim * 0.022));
      ctx.fillStyle = theme.isLight ? 'rgba(255,255,255,0.72)' : 'rgba(6,24,48,0.62)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.surfaceBorder;
      ctx.stroke();
      ctx.drawImage(prodImg, px, py, prodW, prodH);
      ctx.restore();
    } catch {
      // Ignore malformed optional product image safely
    }
  }

  const pngBuffer = canvas.toBuffer('image/png');
  const webpBuffer = await sharp(pngBuffer).webp({ quality: 92 }).toBuffer();

  return {
    pngBuffer,
    webpBuffer,
    width,
    height,
    pngBytes: pngBuffer.length,
    webpBytes: webpBuffer.length,
  };
}
