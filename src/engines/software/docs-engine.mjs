/**
 * JENAN INTELLIGENCE WORLD — Central Software World Word / DOCX Engine.
 *
 * Deterministic, Zip-Bomb-guarded, bilingual Arabic RTL / English LTR DOCX engine:
 * - parse (safe zip guard + raw text + HTML + word/paragraph/char stats)
 * - create (formatted RTL/LTR DOCX with headings, paragraphs, bullets, tables, header/footer)
 * - merge (combines multiple DOCX documents cleanly into one DOCX)
 * - toHtml / toMarkdown / toText
 * - fromMarkdown (Markdown headings, lists, pipe tables -> formatted DOCX)
 * - toPdf (converts DOCX content into crisp multi-page Arabic RTL / English LTR PDF)
 */
import mammoth from 'mammoth';
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { DomainError } from '../../core.mjs';
import { assertSafeZipArchive } from '../zip-guard.mjs';
import { textToPdf } from './pdf-engine.mjs';

export const MAX_DOCX_TEXT_CHARS = 5_000_000;
const ARABIC_RE = /[\u0600-\u06ff]/;

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) return Buffer.from(input);
  if (typeof input === 'string') return Buffer.from(input, 'base64');
  throw new DomainError('Invalid DOCX binary input', 400);
}

export async function parseDocx(input) {
  const buf = toBuffer(input);
  await assertSafeZipArchive(buf);
  const [rawRes, htmlRes] = await Promise.all([
    mammoth.extractRawText({ buffer: buf }),
    mammoth.convertToHtml({ buffer: buf }),
  ]);
  const text = (rawRes.value || '').trim();
  if (text.length > MAX_DOCX_TEXT_CHARS) {
    throw new DomainError(`Document exceeds ${MAX_DOCX_TEXT_CHARS} characters limit`, 400);
  }
  const paragraphs = text ? text.split(/\n+/).filter((p) => p.trim()) : [];
  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  return {
    text,
    html: htmlRes.value || '',
    paragraphCount: paragraphs.length,
    wordCount: words.length,
    charCount: text.length,
    hasArabic: ARABIC_RE.test(text),
  };
}

function makeParagraph(line, { rtl, heading = null, bold = false } = {}) {
  const align = rtl ? AlignmentType.RIGHT : AlignmentType.LEFT;
  if (heading) {
    return new Paragraph({
      heading,
      alignment: align,
      bidirectional: rtl,
      children: [new TextRun({ text: line, bold: true, rightToLeft: rtl })],
      spacing: { before: 180, after: 120 },
    });
  }
  return new Paragraph({
    alignment: align,
    bidirectional: rtl,
    children: [new TextRun({ text: line || ' ', bold, rightToLeft: rtl })],
    spacing: { after: line ? 120 : 60 },
  });
}

export async function createDocx({
  title = 'مستند جنان برو',
  body = '',
  sections = [],
  headerText = 'JENAN PRO — جنان برو',
  footerText = 'مستند مُنشأ عبر محرك المستندات في مركز الذكاء',
  language = 'auto',
  pageSize = 'A4',
}) {
  const fullSample = `${title} ${body} ${JSON.stringify(sections)}`;
  const rtl = language === 'ar' || (language === 'auto' && ARABIC_RE.test(fullSample));
  const children = [];

  if (title && title.trim()) {
    children.push(makeParagraph(title.trim(), { rtl, heading: HeadingLevel.TITLE }));
  }

  const lines = String(body || '').replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const trimmed = lines[i].trim();
        if (!/^\|[\s:-|]+\|$/.test(trimmed)) tableLines.push(trimmed);
        i += 1;
      }
      if (tableLines.length) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableLines.map(
              (tl) =>
                new TableRow({
                  children: tl
                    .split('|')
                    .slice(1, -1)
                    .map(
                      (cell) =>
                        new TableCell({
                          children: [makeParagraph(cell.trim() || ' ', { rtl })],
                        }),
                    ),
                }),
            ),
          }),
        );
      }
      continue;
    }

    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const lvl = hMatch[1].length === 1 ? HeadingLevel.HEADING_1 : hMatch[1].length === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3;
      children.push(makeParagraph(hMatch[2].trim(), { rtl, heading: lvl }));
    } else if (/^[-*•]\s+/.test(line.trim())) {
      children.push(makeParagraph(`• ${line.trim().replace(/^[-*•]\s+/, '')}`, { rtl }));
    } else if (line.trim()) {
      children.push(makeParagraph(line.trim(), { rtl }));
    }
    i += 1;
  }

  if (Array.isArray(sections)) {
    for (const sec of sections) {
      if (!sec || typeof sec !== 'object') continue;
      if (sec.heading) children.push(makeParagraph(String(sec.heading), { rtl, heading: HeadingLevel.HEADING_2 }));
      if (sec.content) children.push(makeParagraph(String(sec.content), { rtl }));
      if (Array.isArray(sec.bullets)) {
        for (const b of sec.bullets) {
          if (typeof b === 'string' && b.trim()) children.push(makeParagraph(`• ${b.trim()}`, { rtl }));
        }
      }
    }
  }

  const isLetter = pageSize === 'LETTER';
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: isLetter ? 12_240 : 11_906,
              height: isLetter ? 15_840 : 16_838,
            },
          },
        },
        headers: {
          default: new Header({
            children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: rtl, text: headerText })],
          }),
        },
        footers: {
          default: new Footer({
            children: [new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: rtl, text: footerText })],
          }),
        },
        children,
      },
    ],
  });

  const bytes = Buffer.from(await Packer.toBuffer(doc));
  return {
    bytes,
    rtl,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
}

export async function mergeDocxFiles(inputs, { title = 'مستند مدمج — جنان برو' } = {}) {
  if (!Array.isArray(inputs) || inputs.length < 2) {
    throw new DomainError('mergeDocxFiles requires at least two DOCX files', 400);
  }
  const sections = [];
  for (let i = 0; i < inputs.length; i += 1) {
    const parsed = await parseDocx(inputs[i]);
    sections.push({
      heading: `المستند ${i + 1}`,
      content: parsed.text,
    });
  }
  const combined = await createDocx({ title, sections });
  return { ...combined, mergedCount: inputs.length };
}

function htmlToSimpleMarkdown(html) {
  return String(html || '')
    .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n')
    .replace(/<p[^>]*>(.*?)<\/p>/gi, '$1\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<strong[^>]*>(.*?)<\/strong>/gi, '**$1**')
    .replace(/<em[^>]*>(.*?)<\/em>/gi, '*$1*')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function docxToMarkdown(input) {
  const parsed = await parseDocx(input);
  const markdown = htmlToSimpleMarkdown(parsed.html) || parsed.text;
  return { markdown, bytes: Buffer.from(markdown, 'utf8'), wordCount: parsed.wordCount, mimeType: 'text/markdown; charset=utf-8' };
}

export async function docxToPdf(input, { title = 'مستند محوّل من Word' } = {}) {
  const parsed = await parseDocx(input);
  return textToPdf({ title, text: parsed.text || ' ' });
}

export async function runDocsOperation(operation, payload = {}) {
  switch (operation) {
    case 'parse':
      return parseDocx(payload.docx);
    case 'create':
    case 'fromMarkdown':
      return createDocx({
        title: payload.title,
        body: payload.markdown ?? payload.body ?? '',
        sections: payload.sections,
        headerText: payload.headerText,
        footerText: payload.footerText,
        language: payload.language,
        pageSize: payload.pageSize,
      });
    case 'merge':
      return mergeDocxFiles(payload.documents, payload);
    case 'toHtml': {
      const p = await parseDocx(payload.docx);
      return { html: p.html, wordCount: p.wordCount, mimeType: 'text/html; charset=utf-8' };
    }
    case 'toMarkdown':
      return docxToMarkdown(payload.docx);
    case 'toText': {
      const p = await parseDocx(payload.docx);
      return { text: p.text, wordCount: p.wordCount, mimeType: 'text/plain; charset=utf-8' };
    }
    case 'toPdf':
      return docxToPdf(payload.docx, payload);
    default:
      throw new DomainError(`Unsupported Docs operation: ${operation}`, 400);
  }
}
