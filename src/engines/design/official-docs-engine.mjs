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

function formatDualDate(date = new Date()) {
  const gregorian = date.toISOString().slice(0, 10);
  let hijri = '';
  try {
    hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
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
      continue;
    }
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width <= maxW || !cur) {
        cur = cand;
      } else {
        out.push(cur);
        cur = w;
        if (out.length >= maxLines) return out;
      }
    }
    if (cur) out.push(cur);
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
  organizationName = resolvedOrgName;
  const isRtl = language === 'ar' || (language === 'auto' && ARABIC_RE.test(`${organizationName}${subject}${body}`));
  const dates = formatDualDate(date instanceof Date ? date : new Date(date));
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
export async function generateAtsCv(cv = {}, { targetJobKeywords = [], language = 'auto', accentColor = '#0b2d5b' } = {}) {
  if (!cv.fullName?.trim()) throw new DomainError('fullName is required for CV generation', 400);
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

  // 2. PDF Output (native selectable-text ATS PDF for English; crisp RTL A4 PDF for Arabic)
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${cv.fullName} — CV`);
  pdfDoc.setCreator('JENAN INTELLIGENCE WORLD — ATS CV Engine');

  if (!isRtl) {
    const fontReg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const page = pdfDoc.addPage([595.28, 841.89]);
    let y = 790;
    const write = (txt, size, bold = false, gap = 16) => {
      if (y < 48) return;
      page.drawText(String(txt).replace(/[^\x20-\x7E]/g, ' ').slice(0, 96), {
        x: 48,
        y,
        size,
        font: bold ? fontBold : fontReg,
        color: rgb(0.07, 0.14, 0.24),
      });
      y -= gap;
    };
    write(cv.fullName, 20, true, 24);
    if (cv.headlineTitle) write(cv.headlineTitle, 12, true, 18);
    if (contactLine) write(contactLine, 9.5, false, 22);
    if (cv.summary) {
      write(labels.summary, 11.5, true, 16);
      write(cv.summary, 10, false, 20);
    }
    if (Array.isArray(cv.experience) && cv.experience.length) {
      write(labels.experience, 11.5, true, 16);
      for (const exp of cv.experience.slice(0, 6)) {
        write(`${exp.role || ''} | ${exp.company || ''} (${exp.period || ''})`, 10.5, true, 14);
        for (const h of (exp.highlights || []).slice(0, 4)) write(`- ${h}`, 9.5, false, 13);
        y -= 6;
      }
    }
    if (Array.isArray(cv.education) && cv.education.length) {
      write(labels.education, 11.5, true, 16);
      for (const edu of cv.education.slice(0, 3)) write(`${edu.degree || ''} - ${edu.institution || ''} (${edu.year || ''})`, 10, false, 15);
    }
    if (Array.isArray(cv.skills) && cv.skills.length) {
      write(labels.skills, 11.5, true, 16);
      write(cv.skills.join(', '), 9.5, false, 16);
    }
  } else {
    const cw = 1240;
    const ch = 1754;
    const canvas = createCanvas(cw, ch);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 0, cw, 18);

    const headFont = resolveFontFamily('alexandria', { language: 'ar', role: 'headline' });
    const bodyFont = resolveFontFamily('ibm_plex_arabic', { language: 'ar', role: 'body' });
    const padX = 88;
    const anchorX = cw - padX;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';

    let y = 58;
    ctx.font = `700 46px ${headFont}`;
    ctx.fillStyle = accentColor;
    ctx.fillText(cv.fullName.trim(), anchorX, y);
    y += 62;
    if (cv.headlineTitle) {
      ctx.font = `600 26px ${bodyFont}`;
      ctx.fillStyle = '#334155';
      ctx.fillText(cv.headlineTitle.trim(), anchorX, y);
      y += 40;
    }
    if (contactLine) {
      ctx.font = `400 20px ${bodyFont}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(contactLine, anchorX, y);
      y += 46;
    }

    const section = (title) => {
      y += 16;
      ctx.font = `700 26px ${headFont}`;
      ctx.fillStyle = accentColor;
      ctx.fillText(title, anchorX, y);
      y += 38;
      ctx.fillStyle = accentColor;
      ctx.fillRect(padX, y, cw - padX * 2, 2);
      y += 18;
    };

    if (cv.summary) {
      section(labels.summary);
      ctx.font = `400 22px ${bodyFont}`;
      ctx.fillStyle = '#1e293b';
      for (const l of wrapLines(ctx, cv.summary, cw - padX * 2, 5)) {
        ctx.fillText(l, anchorX, y);
        y += 34;
      }
    }
    if (Array.isArray(cv.experience) && cv.experience.length) {
      section(labels.experience);
      for (const exp of cv.experience.slice(0, 5)) {
        if (y > 1480) break;
        ctx.font = `700 23px ${bodyFont}`;
        ctx.fillStyle = '#0f172a';
        ctx.fillText(`${exp.role || ''} — ${exp.company || ''} (${exp.period || ''})`, anchorX, y);
        y += 34;
        ctx.font = `400 21px ${bodyFont}`;
        ctx.fillStyle = '#334155';
        for (const h of (exp.highlights || []).slice(0, 4)) {
          if (y > 1520) break;
          ctx.fillText(`• ${String(h).trim().slice(0, 110)}`, anchorX, y);
          y += 32;
        }
        y += 10;
      }
    }
    if (Array.isArray(cv.education) && cv.education.length && y < 1560) {
      section(labels.education);
      ctx.font = `400 22px ${bodyFont}`;
      ctx.fillStyle = '#1e293b';
      for (const edu of cv.education.slice(0, 3)) {
        ctx.fillText(`${edu.degree || ''} — ${edu.institution || ''} (${edu.year || ''})`, anchorX, y);
        y += 34;
      }
    }
    if (Array.isArray(cv.skills) && cv.skills.length && y < 1640) {
      section(labels.skills);
      ctx.font = `600 21px ${bodyFont}`;
      ctx.fillStyle = '#0f172a';
      for (const l of wrapLines(ctx, cv.skills.join('  •  '), cw - padX * 2, 3)) {
        ctx.fillText(l, anchorX, y);
        y += 32;
      }
    }

    const emb = await pdfDoc.embedPng(canvas.toBuffer('image/png'));
    const page = pdfDoc.addPage([595.28, 841.89]);
    page.drawImage(emb, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }

  const pdfBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: true }));
  return {
    pdfBytes,
    docxBytes,
    atsAudit,
    searchableVectorTextPdf: !isRtl,
    editableDocx: true,
    mimeTypes: {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  };
}
