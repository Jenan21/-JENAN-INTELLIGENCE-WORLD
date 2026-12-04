/**
 * JENAN INTELLIGENCE WORLD — Executive Official Letters (Letterhead) &
 * ATS-Friendly Bilingual CV / Resume Engine.
 *
 * 1. Official Letters (`generateOfficialLetter`):
 *    - Executive Arabic RTL / English LTR letterhead with CR/VAT numbers,
 *      dual Hijri + Gregorian date, reference number, formal salutation,
 *      structured body, signature/stamp block, and verification QR code.
 *    - Outputs BOTH a press-ready PDF AND an editable DOCX.
 *
 * 2. ATS-Friendly CV / Resume (`generateAtsCv`):
 *    - Generates BOTH a genuine searchable-text ATS PDF (for Latin/English
 *      searchable text + crisp Arabic RTL A4 PDF) AND an editable ATS DOCX,
 *      plus a deterministic ATS Readiness Audit (zero fabricated scores!).
 */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { DomainError } from '../../core.mjs';
import { resolveFontFamily } from '../../creative/font-registry.mjs';

const ARABIC_RE = /[\u0600-\u06ff]/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function parseValidDate(input) {
  if (input === undefined) return new Date();
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new DomainError('Invalid date format', 400);
    }
    return input;
  }
  if (typeof input === 'string' || typeof input === 'number') {
    if (typeof input === 'string' && !input.trim()) {
      throw new DomainError('Invalid date format', 400);
    }
    const parsed = new Date(input);
    if (Number.isNaN(parsed.getTime())) {
      throw new DomainError('Invalid date format', 400);
    }
    return parsed;
  }
  throw new DomainError('Invalid date format', 400);
}

function validateHexColor(value, fieldName, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string' || !HEX_COLOR_RE.test(value.trim())) {
    throw new DomainError(`Invalid ${fieldName}: expected 6-digit hex color (#RRGGBB)`, 400);
  }
  return value.trim().toLowerCase();
}

function hexToPdfRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function sanitizePdfAscii(text) {
  return String(text ?? '')
    .replace(/\r/g, '')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '*')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x0A\x20-\x7E]/g, ' ');
}

function wrapPdfLines(text, font, size, maxWidth) {
  const clean = sanitizePdfAscii(text);
  const paragraphs = clean.split('\n');
  const out = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let cur = '';
    for (const word of words) {
      const cand = cur ? `${cur} ${word}` : word;
      if (font.widthOfTextAtSize(cand, size) <= maxWidth) {
        cur = cand;
      } else {
        if (cur) {
          out.push(cur);
          cur = '';
        }
        if (font.widthOfTextAtSize(word, size) <= maxWidth) {
          cur = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            const nextChunk = chunk + ch;
            if (chunk && font.widthOfTextAtSize(nextChunk, size) > maxWidth) {
              out.push(chunk);
              chunk = ch;
            } else {
              chunk = nextChunk;
            }
          }
          cur = chunk;
        }
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

function formatDualDate(date = new Date()) {
  const validDate = parseValidDate(date);
  const gregorian = validDate.toISOString().slice(0, 10);
  let hijri = '';
  try {
    hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(validDate);
  } catch {
    hijri = '';
  }
  return { gregorian, hijri };
}

function wrapLines(ctx, text, maxW, maxLines = 40) {
  const paragraphs = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      if (out.length >= maxLines) return out;
      continue;
    }
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width <= maxW) {
        cur = cand;
      } else {
        if (cur) {
          out.push(cur);
          cur = '';
          if (out.length >= maxLines) return out;
        }
        if (ctx.measureText(w).width <= maxW) {
          cur = w;
        } else {
          let chunk = '';
          for (const ch of w) {
            const nextChunk = chunk + ch;
            if (chunk && ctx.measureText(nextChunk).width > maxW) {
              out.push(chunk);
              if (out.length >= maxLines) return out;
              chunk = ch;
            } else {
              chunk = nextChunk;
            }
          }
          cur = chunk;
        }
      }
    }
    if (cur) {
      out.push(cur);
      if (out.length >= maxLines) return out;
    }
  }
  return out;
}

/**
 * Generates an executive Arabic RTL / English LTR Official Letter in BOTH PDF and DOCX formats.
 */
export async function generateOfficialLetter({
  organizationName,
  organizationNameAr = '',
  organizationNameEn = '',
  crNumber = '',
  vatNumber = '',
  referenceNumber = '',
  recipientName = '',
  recipientTitle = '',
  subject,
  body,
  bullets = [],
  signatoryName = '',
  signatoryTitle = '',
  contactLine = '',
  verificationUrl = '',
  primaryColor = '#0b2d5b',
  accentColor = '#c89b3c',
  language = 'auto',
  date = new Date(),
}) {
  const resolvedOrgName = String(organizationName || organizationNameAr || '').trim();
  if (!resolvedOrgName || !subject?.trim() || !body?.trim()) {
    throw new DomainError('organizationName, subject, and body are required', 400);
  }
  primaryColor = validateHexColor(primaryColor, 'primaryColor', '#0b2d5b');
  accentColor = validateHexColor(accentColor, 'accentColor', '#c89b3c');
  organizationName = resolvedOrgName;
  const isRtl = language === 'ar' || (language === 'auto' && ARABIC_RE.test(`${organizationName}${subject}${body}`));
  const dates = formatDualDate(parseValidDate(date));
  const refNo = referenceNumber.trim() || `JN-${dates.gregorian.replace(/-/g, '')}-001`;

  // 1. Render crisp A4 150-DPI Official Letter PDF
  const cw = 1240;
  const ch = 1754;
  const canvas = createCanvas(cw, ch);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);

  const headFont = resolveFontFamily(isRtl ? 'alexandria' : 'montserrat_en', { language: isRtl ? 'ar' : 'en', role: 'headline' });
  const bodyFont = resolveFontFamily(isRtl ? 'ibm_plex_arabic' : 'inter_en', { language: isRtl ? 'ar' : 'en', role: 'body' });

  // Executive header band
  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, cw, 22);
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 22, cw, 6);

  const padX = 96;
  const anchorX = isRtl ? cw - padX : padX;
  const oppX = isRtl ? padX : cw - padX;
  ctx.direction = isRtl ? 'rtl' : 'ltr';
  ctx.textBaseline = 'top';

  // Organization Header Lockup
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.font = `700 42px ${headFont}`;
  ctx.fillStyle = primaryColor;
  ctx.fillText(organizationName.trim().slice(0, 80), anchorX, 68);
  if (organizationNameEn) {
    ctx.font = `600 22px ${bodyFont}`;
    ctx.fillStyle = '#475569';
    ctx.fillText(organizationNameEn.trim().slice(0, 80), anchorX, 122);
  }

  // Right/Left Metadata Block (Date, Hijri, Ref, CR/VAT)
  ctx.textAlign = isRtl ? 'left' : 'right';
  ctx.font = `600 21px ${bodyFont}`;
  ctx.fillStyle = '#334155';
  const metaLines = [
    isRtl ? `الرقم المرجعي: ${refNo}` : `Ref: ${refNo}`,
    isRtl ? `التاريخ: ${dates.gregorian}${dates.hijri ? ` | ${dates.hijri}` : ''}` : `Date: ${dates.gregorian}`,
    crNumber ? (isRtl ? `السجل التجاري: ${crNumber}` : `CR: ${crNumber}`) : '',
    vatNumber ? (isRtl ? `الرقم الضريبي: ${vatNumber}` : `VAT: ${vatNumber}`) : '',
  ].filter(Boolean);
  metaLines.forEach((line, idx) => ctx.fillText(line, oppX, 68 + idx * 30));

  // Header divider
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(padX, 196, cw - padX * 2, 3);

  // Recipient & Subject
  ctx.textAlign = isRtl ? 'right' : 'left';
  let y = 240;
  if (recipientName) {
    ctx.font = `700 28px ${bodyFont}`;
    ctx.fillStyle = '#0f172a';
    ctx.fillText(isRtl ? `السادة / ${recipientName.trim()}` : `To: ${recipientName.trim()}`, anchorX, y);
    y += 42;
  }
  if (recipientTitle) {
    ctx.font = `500 24px ${bodyFont}`;
    ctx.fillStyle = '#475569';
    ctx.fillText(recipientTitle.trim(), anchorX, y);
    y += 40;
  }

  // Subject box
  y += 14;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(padX, y, cw - padX * 2, 74);
  ctx.fillStyle = accentColor;
  ctx.fillRect(isRtl ? cw - padX - 8 : padX, y, 8, 74);
  ctx.font = `700 28px ${headFont}`;
  ctx.fillStyle = primaryColor;
  ctx.fillText(
    `${isRtl ? 'الموضوع: ' : 'Subject: '}${subject.trim().slice(0, 110)}`,
    isRtl ? cw - padX - 28 : padX + 28,
    y + 20,
  );
  y += 116;

  // Body paragraphs
  ctx.font = `400 25px ${bodyFont}`;
  ctx.fillStyle = '#1e293b';
  const bodyLines = wrapLines(ctx, body, cw - padX * 2, 24);
  for (const line of bodyLines) {
    if (y > 1280) break;
    if (line) ctx.fillText(line, anchorX, y);
    y += 42;
  }

  // Bullets
  if (Array.isArray(bullets) && bullets.length) {
    y += 14;
    ctx.font = `600 24px ${bodyFont}`;
    for (const item of bullets.slice(0, 6)) {
      if (y > 1320) break;
      ctx.fillText(`•  ${String(item).trim().slice(0, 120)}`, anchorX, y);
      y += 40;
    }
  }

  // Signatory & Stamp Block + Verification QR
  const sigY = Math.max(y + 56, 1340);
  ctx.textAlign = isRtl ? 'left' : 'right';
  if (signatoryName) {
    ctx.font = `700 28px ${headFont}`;
    ctx.fillStyle = primaryColor;
    ctx.fillText(signatoryName.trim(), oppX, sigY);
    if (signatoryTitle) {
      ctx.font = `500 22px ${bodyFont}`;
      ctx.fillStyle = '#475569';
      ctx.fillText(signatoryTitle.trim(), oppX, sigY + 40);
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(oppX, sigY + 122);
    ctx.lineTo(isRtl ? oppX + 260 : oppX - 260, sigY + 122);
    ctx.stroke();
  }

  if (verificationUrl) {
    const qrBuf = await QRCode.toBuffer(verificationUrl, { type: 'png', width: 136, margin: 1 });
    const qrImg = await loadImage(qrBuf);
    const qx = isRtl ? cw - padX - 144 : padX;
    ctx.drawImage(qrImg, qx, sigY - 8, 136, 136);
  }

  // Footer band
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(padX, ch - 116, cw - padX * 2, 2);
  ctx.textAlign = 'center';
  ctx.font = `500 20px ${bodyFont}`;
  ctx.fillStyle = '#475569';
  ctx.fillText(contactLine || organizationName, cw / 2, ch - 86);
  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, ch - 18, cw, 18);

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${organizationName} - ${subject}`);
  pdfDoc.setCreator('JENAN INTELLIGENCE WORLD — Official Letters Engine');
  const emb = await pdfDoc.embedPng(canvas.toBuffer('image/png'));
  const pdfPage = pdfDoc.addPage([595.28, 841.89]);
  pdfPage.drawImage(emb, { x: 0, y: 0, width: 595.28, height: 841.89 });
  const pdfBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: true }));

  // 2. Editable DOCX Letterhead
  const align = isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT;
  const p = (txt, opts = {}) =>
    new Paragraph({
      alignment: opts.align ?? align,
      bidirectional: isRtl,
      heading: opts.heading,
      spacing: { after: opts.after ?? 140 },
      children: [new TextRun({ text: txt, bold: Boolean(opts.bold), size: opts.size ?? 24, rightToLeft: isRtl })],
    });

  const docxDoc = new Document({
    sections: [
      {
        properties: { page: { size: { width: 11_906, height: 16_838 } } },
        headers: {
          default: new Header({
            children: [
              p(organizationName, { bold: true, size: 32, after: 40 }),
              p(metaLines.join('  |  '), { size: 18, after: 80 }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [p(contactLine || organizationName, { align: AlignmentType.CENTER, size: 18 })],
          }),
        },
        children: [
          ...(recipientName ? [p(isRtl ? `السادة / ${recipientName}` : `To: ${recipientName}`, { bold: true })] : []),
          ...(recipientTitle ? [p(recipientTitle)] : []),
          p(`${isRtl ? 'الموضوع: ' : 'Subject: '}${subject}`, { heading: HeadingLevel.HEADING_2, bold: true }),
          ...body.split(/\r?\n/).filter((l) => l.trim()).map((l) => p(l.trim())),
          ...(Array.isArray(bullets) ? bullets.map((b) => p(`• ${String(b).trim()}`)) : []),
          ...(signatoryName ? [p(' ', { after: 240 }), p(signatoryName, { bold: true }), ...(signatoryTitle ? [p(signatoryTitle)] : [])] : []),
        ],
      },
    ],
  });
  const docxBytes = Buffer.from(await Packer.toBuffer(docxDoc));

  return {
    referenceNumber: refNo,
    dates,
    pdfBytes,
    docxBytes,
    mimeTypes: {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  };
}

/**
 * Deterministic ATS Readiness Audit (zero fabricated scores — explicit check counts only).
 */
export function auditCvAtsReadiness(cv, targetJobKeywords = []) {
  const checks = {
    hasFullName: Boolean(cv.fullName?.trim()),
    hasContactEmail: Boolean(cv.email?.trim() && cv.email.includes('@')),
    hasContactPhone: Boolean(cv.phone?.trim()),
    hasHeadlineTitle: Boolean(cv.headlineTitle?.trim()),
    hasExecutiveSummary: Boolean(cv.summary?.trim() && cv.summary.trim().length >= 40),
    hasWorkExperience: Array.isArray(cv.experience) && cv.experience.length > 0,
    hasQuantifiedAchievements:
      Array.isArray(cv.experience) &&
      cv.experience.some((e) => (e.highlights || []).some((h) => /\d+%|\d+\s*(ريال|SAR|USD|\$|عميل|مشروع|سنة|x)/i.test(String(h)))),
    hasEducation: Array.isArray(cv.education) && cv.education.length > 0,
    hasSkillsSection: Array.isArray(cv.skills) && cv.skills.length >= 4,
  };
  const passed = Object.values(checks).filter(Boolean).length;
  const total = Object.keys(checks).length;

  const fullText = JSON.stringify(cv).toLowerCase();
  const cleanKeywords = Array.isArray(targetJobKeywords)
    ? [...new Set(targetJobKeywords.map((k) => String(k || '').trim()).filter(Boolean))]
    : [];
  const matchedKeywords = cleanKeywords.filter((k) => fullText.includes(k.toLowerCase()));
  const missingKeywords = cleanKeywords.filter((k) => !fullText.includes(k.toLowerCase()));

  return {
    passedChecks: passed,
    totalChecks: total,
    completenessPercent: Math.round((passed / total) * 100),
    checks,
    keywordAudit: cleanKeywords.length
      ? {
          totalTargetKeywords: cleanKeywords.length,
          matched: matchedKeywords,
          missing: missingKeywords,
          matchPercent: Math.round((matchedKeywords.length / cleanKeywords.length) * 100),
        }
      : null,
  };
}

/**
 * Generates an ATS-Friendly Executive CV / Resume in BOTH PDF and editable DOCX formats,
 * plus a deterministic ATS Readiness Audit.
 */
export async function generateAtsCv(
  cv = {},
  { targetJobKeywords = [], language = 'auto', accentColor = '#0b2d5b', primaryColor = undefined } = {},
) {
  if (!cv.fullName?.trim()) throw new DomainError('fullName is required for CV generation', 400);
  accentColor = validateHexColor(accentColor, 'accentColor', '#0b2d5b');
  if (primaryColor !== undefined) {
    validateHexColor(primaryColor, 'primaryColor', accentColor);
  }
  const sample = `${cv.fullName} ${cv.headlineTitle || ''} ${cv.summary || ''}`;
  const isRtl = language === 'ar' || (language === 'auto' && ARABIC_RE.test(sample));
  const atsAudit = auditCvAtsReadiness(cv, targetJobKeywords);

  const labels = isRtl
    ? { summary: 'الملخص المهني', experience: 'الخبرات العملية', education: 'التعليم والمؤهلات', skills: 'المهارات الأساسية', certs: 'الشهادات المهنية', languages: 'اللغات' }
    : { summary: 'PROFESSIONAL SUMMARY', experience: 'WORK EXPERIENCE', education: 'EDUCATION', skills: 'CORE SKILLS', certs: 'CERTIFICATIONS', languages: 'LANGUAGES' };

  const contactLine = [cv.city, cv.phone, cv.email, cv.linkedin].filter(Boolean).join('  |  ');

  // 1. Editable ATS-Friendly DOCX (100% single-column clean ATS parsing structure)
  const align = isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT;
  const makeHeading = (text) =>
    new Paragraph({
      alignment: align,
      bidirectional: isRtl,
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 220, after: 100 },
      border: { bottom: { color: accentColor.replace('#', ''), space: 4, style: BorderStyle.SINGLE, size: 6 } },
      children: [new TextRun({ text, bold: true, size: 26, color: accentColor.replace('#', ''), rightToLeft: isRtl })],
    });
  const makeBody = (text, bold = false) =>
    new Paragraph({
      alignment: align,
      bidirectional: isRtl,
      spacing: { after: 80 },
      children: [new TextRun({ text, bold, size: 22, rightToLeft: isRtl })],
    });

  const docxChildren = [
    new Paragraph({
      alignment: align,
      bidirectional: isRtl,
      spacing: { after: 60 },
      children: [new TextRun({ text: cv.fullName.trim(), bold: true, size: 38, color: accentColor.replace('#', ''), rightToLeft: isRtl })],
    }),
    ...(cv.headlineTitle ? [makeBody(cv.headlineTitle.trim(), true)] : []),
    ...(contactLine ? [makeBody(contactLine)] : []),
  ];

  if (cv.summary?.trim()) {
    docxChildren.push(makeHeading(labels.summary), makeBody(cv.summary.trim()));
  }
  if (Array.isArray(cv.experience) && cv.experience.length) {
    docxChildren.push(makeHeading(labels.experience));
    for (const exp of cv.experience.slice(0, 8)) {
      docxChildren.push(makeBody(`${exp.role || ''} — ${exp.company || ''} (${exp.period || ''})`, true));
      for (const h of (exp.highlights || []).slice(0, 6)) {
        docxChildren.push(makeBody(`• ${String(h).trim()}`));
      }
    }
  }
  if (Array.isArray(cv.education) && cv.education.length) {
    docxChildren.push(makeHeading(labels.education));
    for (const edu of cv.education.slice(0, 4)) {
      docxChildren.push(makeBody(`${edu.degree || ''} — ${edu.institution || ''} (${edu.year || ''})`));
    }
  }
  if (Array.isArray(cv.skills) && cv.skills.length) {
    docxChildren.push(makeHeading(labels.skills), makeBody(cv.skills.map((s) => String(s).trim()).join('  •  ')));
  }
  if (Array.isArray(cv.certifications) && cv.certifications.length) {
    docxChildren.push(makeHeading(labels.certs));
    for (const c of cv.certifications.slice(0, 6)) docxChildren.push(makeBody(`• ${String(c).trim()}`));
  }
  if (Array.isArray(cv.languages) && cv.languages.length) {
    docxChildren.push(makeHeading(labels.languages), makeBody(cv.languages.map((l) => String(l).trim()).join('  •  ')));
  }

  const docxDoc = new Document({
    sections: [{ properties: { page: { size: { width: 11_906, height: 16_838 } } }, children: docxChildren }],
  });
  const docxBytes = Buffer.from(await Packer.toBuffer(docxDoc));

  // 2. PDF Output (native selectable-text ATS PDF for English; crisp multi-page RTL A4 PDF for Arabic)
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${cv.fullName} — CV`);
  pdfDoc.setCreator('JENAN INTELLIGENCE WORLD — ATS CV Engine');

  if (!isRtl) {
    const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pageW = 595.28;
    const pageH = 841.89;
    const marginX = 48;
    const topY = 790;
    const bottomY = 52;
    const maxW = pageW - marginX * 2;
    const accentRgb = hexToPdfRgb(accentColor);
    const textRgb = rgb(0.07, 0.14, 0.24);
    const subRgb = rgb(0.28, 0.34, 0.42);

    let page = pdfDoc.addPage([pageW, pageH]);
    let y = topY;

    const ensureSpace = (needed) => {
      if (y - needed < bottomY) {
        page = pdfDoc.addPage([pageW, pageH]);
        y = topY;
      }
    };

    const writeWrapped = (txt, size, { bold = false, lineHeight = size + 5, afterGap = 4, color = textRgb, indent = 0 } = {}) => {
      const font = bold ? fontBold : fontReg;
      const lines = wrapPdfLines(txt, font, size, maxW - indent);
      for (const line of lines) {
        ensureSpace(lineHeight);
        if (line) {
          page.drawText(line, {
            x: marginX + indent,
            y,
            size,
            font,
            color,
          });
        }
        y -= lineHeight;
      }
      y -= afterGap;
    };

    const writeSection = (title) => {
      if (y < topY) y -= 6;
      ensureSpace(34);
      page.drawText(sanitizePdfAscii(title), {
        x: marginX,
        y,
        size: 11.5,
        font: fontBold,
        color: accentRgb,
      });
      y -= 5;
      page.drawLine({
        start: { x: marginX, y },
        end: { x: pageW - marginX, y },
        thickness: 0.8,
        color: accentRgb,
      });
      y -= 14;
    };

    writeWrapped(cv.fullName.trim(), 20, { bold: true, lineHeight: 24, afterGap: 2, color: accentRgb });
    if (cv.headlineTitle) {
      writeWrapped(cv.headlineTitle.trim(), 12, { bold: true, lineHeight: 16, afterGap: 2, color: subRgb });
    }
    if (contactLine) {
      writeWrapped(contactLine, 9.5, { bold: false, lineHeight: 13.5, afterGap: 8, color: subRgb });
    }
    if (cv.summary?.trim()) {
      writeSection(labels.summary);
      writeWrapped(cv.summary.trim(), 10, { lineHeight: 14.5, afterGap: 6 });
    }
    if (Array.isArray(cv.experience) && cv.experience.length) {
      writeSection(labels.experience);
      for (const exp of cv.experience.slice(0, 8)) {
        writeWrapped(`${exp.role || ''} | ${exp.company || ''} (${exp.period || ''})`, 10.5, {
          bold: true,
          lineHeight: 14.5,
          afterGap: 2,
        });
        for (const h of (exp.highlights || []).slice(0, 6)) {
          writeWrapped(`- ${String(h).trim()}`, 9.5, { lineHeight: 13.5, afterGap: 2, indent: 8 });
        }
        y -= 4;
      }
    }
    if (Array.isArray(cv.education) && cv.education.length) {
      writeSection(labels.education);
      for (const edu of cv.education.slice(0, 4)) {
        writeWrapped(`${edu.degree || ''} - ${edu.institution || ''} (${edu.year || ''})`, 10, {
          lineHeight: 14.5,
          afterGap: 3,
        });
      }
    }
    if (Array.isArray(cv.skills) && cv.skills.length) {
      writeSection(labels.skills);
      writeWrapped(cv.skills.map((s) => String(s).trim()).join('  |  '), 9.5, { lineHeight: 14, afterGap: 6 });
    }
    if (Array.isArray(cv.certifications) && cv.certifications.length) {
      writeSection(labels.certs);
      for (const c of cv.certifications.slice(0, 6)) {
        writeWrapped(`- ${String(c).trim()}`, 9.5, { lineHeight: 13.5, afterGap: 2, indent: 8 });
      }
    }
    if (Array.isArray(cv.languages) && cv.languages.length) {
      writeSection(labels.languages);
      writeWrapped(cv.languages.map((l) => String(l).trim()).join('  |  '), 9.5, { lineHeight: 14, afterGap: 6 });
    }
  } else {
    const cw = 1240;
    const ch = 1754;
    const padX = 88;
    const anchorX = cw - padX;
    const maxW = cw - padX * 2;
    const topY = 58;
    const bottomLimit = ch - 84;
    const headFont = resolveFontFamily('alexandria', { language: 'ar', role: 'headline' });
    const bodyFont = resolveFontFamily('ibm_plex_arabic', { language: 'ar', role: 'body' });

    const canvases = [];
    let canvas;
    let ctx;
    let y = topY;

    const startNewPage = () => {
      canvas = createCanvas(cw, ch);
      ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, cw, 18);
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      canvases.push(canvas);
      y = topY;
    };
    startNewPage();

    const ensureSpace = (needed) => {
      if (y + needed > bottomLimit) {
        startNewPage();
      }
    };

    const drawRtlWrapped = (text, { font, fillStyle, lineHeight, afterGap = 0 }) => {
      ctx.font = font;
      ctx.fillStyle = fillStyle;
      const lines = wrapLines(ctx, text, maxW, 500);
      for (const line of lines) {
        ensureSpace(lineHeight);
        ctx.font = font;
        ctx.fillStyle = fillStyle;
        if (line) ctx.fillText(line, anchorX, y);
        y += lineHeight;
      }
      y += afterGap;
    };

    const section = (title) => {
      if (y > topY) y += 16;
      ensureSpace(120);
      ctx.font = `700 26px ${headFont}`;
      ctx.fillStyle = accentColor;
      ctx.fillText(title, anchorX, y);
      y += 38;
      ctx.fillStyle = accentColor;
      ctx.fillRect(padX, y, maxW, 2);
      y += 18;
    };

    drawRtlWrapped(cv.fullName.trim(), { font: `700 46px ${headFont}`, fillStyle: accentColor, lineHeight: 62 });
    if (cv.headlineTitle) {
      drawRtlWrapped(cv.headlineTitle.trim(), { font: `600 26px ${bodyFont}`, fillStyle: '#334155', lineHeight: 40 });
    }
    if (contactLine) {
      drawRtlWrapped(contactLine, { font: `400 20px ${bodyFont}`, fillStyle: '#64748b', lineHeight: 34, afterGap: 12 });
    }

    if (cv.summary?.trim()) {
      section(labels.summary);
      drawRtlWrapped(cv.summary.trim(), { font: `400 22px ${bodyFont}`, fillStyle: '#1e293b', lineHeight: 34 });
    }
    if (Array.isArray(cv.experience) && cv.experience.length) {
      section(labels.experience);
      for (const exp of cv.experience.slice(0, 8)) {
        drawRtlWrapped(`${exp.role || ''} — ${exp.company || ''} (${exp.period || ''})`, {
          font: `700 23px ${bodyFont}`,
          fillStyle: '#0f172a',
          lineHeight: 34,
        });
        for (const h of (exp.highlights || []).slice(0, 6)) {
          drawRtlWrapped(`• ${String(h).trim()}`, {
            font: `400 21px ${bodyFont}`,
            fillStyle: '#334155',
            lineHeight: 32,
          });
        }
        y += 10;
      }
    }
    if (Array.isArray(cv.education) && cv.education.length) {
      section(labels.education);
      for (const edu of cv.education.slice(0, 4)) {
        drawRtlWrapped(`${edu.degree || ''} — ${edu.institution || ''} (${edu.year || ''})`, {
          font: `400 22px ${bodyFont}`,
          fillStyle: '#1e293b',
          lineHeight: 34,
        });
      }
    }
    if (Array.isArray(cv.skills) && cv.skills.length) {
      section(labels.skills);
      drawRtlWrapped(cv.skills.map((s) => String(s).trim()).join('  •  '), {
        font: `600 21px ${bodyFont}`,
        fillStyle: '#0f172a',
        lineHeight: 32,
      });
    }
    if (Array.isArray(cv.certifications) && cv.certifications.length) {
      section(labels.certs);
      for (const c of cv.certifications.slice(0, 6)) {
        drawRtlWrapped(`• ${String(c).trim()}`, {
          font: `400 21px ${bodyFont}`,
          fillStyle: '#1e293b',
          lineHeight: 32,
        });
      }
    }
    if (Array.isArray(cv.languages) && cv.languages.length) {
      section(labels.languages);
      drawRtlWrapped(cv.languages.map((l) => String(l).trim()).join('  •  '), {
        font: `600 21px ${bodyFont}`,
        fillStyle: '#0f172a',
        lineHeight: 32,
      });
    }

    for (const pageCanvas of canvases) {
      const emb = await pdfDoc.embedPng(pageCanvas.toBuffer('image/png'));
      const page = pdfDoc.addPage([595.28, 841.89]);
      page.drawImage(emb, { x: 0, y: 0, width: 595.28, height: 841.89 });
    }
  }

  const pdfBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: true }));
  return {
    pdfBytes,
    docxBytes,
    atsAudit,
    pageCount: pdfDoc.getPageCount(),
    searchableVectorTextPdf: !isRtl,
    editableDocx: true,
    mimeTypes: {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  };
}
