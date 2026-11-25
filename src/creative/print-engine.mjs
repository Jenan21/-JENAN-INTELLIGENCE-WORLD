/**
 * JENAN INTELLIGENCE WORLD — Press-Ready Print PDF Engine.
 *
 * Wraps high-resolution rendered artwork into a genuine press-ready PDF using
 * `pdf-lib` with exact physical mm -> PostScript points conversion, real
 * MediaBox / BleedBox / TrimBox metadata, vector Crop Marks, Center
 * Registration Marks, Color Calibration Strip, and a Print Specification Slug.
 */
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

const MM_TO_PT = 72 / 25.4;
const pt = (mm) => mm * MM_TO_PT;

/**
 * Generates a press-ready PDF Buffer with trim box, bleed box, crop marks,
 * registration crosshairs, and print-shop verification slug.
 */
export async function generatePrintReadyPdf({
  pngBuffer,
  format,
  title = 'JENAN Creative Print Artwork',
  fontSummary = '',
}) {
  const trimW = format.trimWidthMm || Math.round((format.width / 300) * 25.4);
  const trimH = format.trimHeightMm || Math.round((format.height / 300) * 25.4);
  const bleedMm = format.bleedMm || 3;
  const slugMarginMm = Math.max(12, bleedMm + 9);

  const bleedW = trimW + bleedMm * 2;
  const bleedH = trimH + bleedMm * 2;
  const mediaW = trimW + slugMarginMm * 2;
  const mediaH = trimH + slugMarginMm * 2;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(String(title).slice(0, 120));
  pdfDoc.setCreator('JENAN INTELLIGENCE WORLD — Creative & Print Studio Engine');
  pdfDoc.setProducer('JENAN PRO Print Engine (pdf-lib)');

  const page = pdfDoc.addPage([pt(mediaW), pt(mediaH)]);

  // Exact press-ready PDF boxes (in PostScript points)
  const trimOffsetX = pt(slugMarginMm);
  const trimOffsetY = pt(slugMarginMm);
  const bleedOffsetX = pt(slugMarginMm - bleedMm);
  const bleedOffsetY = pt(slugMarginMm - bleedMm);

  page.setTrimBox(trimOffsetX, trimOffsetY, pt(trimW), pt(trimH));
  page.setBleedBox(bleedOffsetX, bleedOffsetY, pt(bleedW), pt(bleedH));

  // Embed full-bleed high-resolution artwork
  const embeddedPng = await pdfDoc.embedPng(pngBuffer);
  page.drawImage(embeddedPng, {
    x: bleedOffsetX,
    y: bleedOffsetY,
    width: pt(bleedW),
    height: pt(bleedH),
  });

  // Draw crisp vector Crop Marks at all 4 trim corners (outside the bleed box)
  const markColor = rgb(0.05, 0.05, 0.05);
  const markLen = pt(5.5);
  const markGap = pt(bleedMm + 1.5);
  const lineW = 0.5;

  const x0 = trimOffsetX;
  const y0 = trimOffsetY;
  const x1 = trimOffsetX + pt(trimW);
  const y1 = trimOffsetY + pt(trimH);

  const drawMark = (ax, ay, bx, by) =>
    page.drawLine({ start: { x: ax, y: ay }, end: { x: bx, y: by }, thickness: lineW, color: markColor });

  // Bottom-left
  drawMark(x0 - markGap - markLen, y0, x0 - markGap, y0);
  drawMark(x0, y0 - markGap - markLen, x0, y0 - markGap);
  // Bottom-right
  drawMark(x1 + markGap, y0, x1 + markGap + markLen, y0);
  drawMark(x1, y0 - markGap - markLen, x1, y0 - markGap);
  // Top-left
  drawMark(x0 - markGap - markLen, y1, x0 - markGap, y1);
  drawMark(x0, y1 + markGap, x0, y1 + markGap + markLen);
  // Top-right
  drawMark(x1 + markGap, y1, x1 + markGap + markLen, y1);
  drawMark(x1, y1 + markGap, x1, y1 + markGap + markLen);

  // Center Registration Crosshairs (top & bottom)
  const drawReg = (cx, cy) => {
    const r = pt(2.2);
    page.drawCircle({ x: cx, y: cy, size: r, borderColor: markColor, borderWidth: 0.45 });
    drawMark(cx - r * 1.6, cy, cx + r * 1.6, cy);
    drawMark(cx, cy - r * 1.6, cx, cy + r * 1.6);
  };
  drawReg((x0 + x1) / 2, y1 + markGap + pt(2.8));
  drawReg((x0 + x1) / 2, y0 - markGap - pt(2.8));

  // Color Calibration Swatches along bottom slug
  const swatches = [
    rgb(0, 0.68, 0.94),   // C
    rgb(0.92, 0, 0.55),   // M
    rgb(1, 0.95, 0),      // Y
    rgb(0.08, 0.08, 0.08),// K
    rgb(0.5, 0.5, 0.5),   // 50% K
  ];
  const swSize = pt(3.2);
  swatches.forEach((col, i) => {
    page.drawRectangle({
      x: x0 + i * (swSize + pt(1)),
      y: pt(2.2),
      width: swSize,
      height: swSize,
      color: col,
      borderColor: markColor,
      borderWidth: 0.25,
    });
  });

  // Press-shop specification slug (ASCII-safe Helvetica outside trim area)
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const specLine =
    `JENAN INTELLIGENCE PRINT SPEC | Trim: ${trimW}x${trimH}mm | Bleed: ${bleedMm}mm | ` +
    `${format.dpi || 300} DPI | RGB Artwork (Verify CMYK/ICC at Press)` +
    (fontSummary ? ` | Font: ${fontSummary.replace(/[^\x20-\x7E]/g, '')}` : '');
  page.drawText(specLine.slice(0, 140), {
    x: x0 + swatches.length * (swSize + pt(1)) + pt(4),
    y: pt(2.8),
    size: 6.5,
    font,
    color: rgb(0.25, 0.25, 0.25),
  });

  const pdfBytes = await pdfDoc.save();
  return {
    pdfBuffer: Buffer.from(pdfBytes),
    pdfBytes: pdfBytes.length,
    trimWidthMm: trimW,
    trimHeightMm: trimH,
    bleedMm,
    dpi: format.dpi || 300,
  };
}
