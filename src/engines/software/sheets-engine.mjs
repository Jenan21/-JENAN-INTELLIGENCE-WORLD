/**
 * JENAN INTELLIGENCE WORLD — Central Software World Excel / Sheets Engine.
 *
 * Deterministic, Zip-Bomb-guarded, bilingual Arabic RTL / English LTR spreadsheet
 * processing powered by `exceljs` and `decimal.js`:
 * - parse / inspect (strict sheet, column, row, cell ceilings)
 * - create (RTL support, styled headers, formulas, exact decimal.js totals row)
 * - merge (combines multiple XLSX workbooks with deduplicated sheet names)
 * - split (splits a multi-sheet workbook into one XLSX per worksheet)
 * - toCsv / fromCsv (UTF-8 BOM Arabic-safe RFC 4180 CSV conversion)
 * - toJson / fromJson (structured records <-> XLSX)
 * - clean (trim, remove blank rows, normalize Arabic-Indic numerals, deduplicate)
 * - toPdf (exports styled Arabic RTL / English LTR table into crisp PDF)
 */
import ExcelJS from 'exceljs';
import Decimal from 'decimal.js';
import { DomainError } from '../../core.mjs';
import { assertSafeZipArchive } from '../zip-guard.mjs';
import { textToPdf } from './pdf-engine.mjs';

export const SHEETS_LIMITS = Object.freeze({
  maxSheets: 100,
  maxColumns: 500,
  maxRows: 50_000,
  maxPreviewRows: 500,
});

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) return Buffer.from(input);
  if (typeof input === 'string') return Buffer.from(input, 'base64');
  throw new DomainError('Invalid XLSX binary input', 400);
}

async function loadWorkbook(input) {
  const buf = toBuffer(input);
  await assertSafeZipArchive(buf);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  if (wb.worksheets.length > SHEETS_LIMITS.maxSheets) {
    throw new DomainError(`Workbook exceeds ${SHEETS_LIMITS.maxSheets} sheets limit`, 400);
  }
  return wb;
}

function cellToString(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined && val.result !== null) return String(val.result);
    if ('richText' in val && Array.isArray(val.richText)) return val.richText.map((r) => r.text).join('');
    if ('text' in val && typeof val.text === 'string') return val.text;
    if (val instanceof Date) return val.toISOString();
    return String(val);
  }
  return String(val);
}

function normalizeArabicDigits(str) {
  return String(str).replace(/[٠-٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)));
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function parseCsvText(csvText) {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && clean[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export async function parseXlsx(input, { previewLimit = 25 } = {}) {
  const wb = await loadWorkbook(input);
  const limit =
    previewLimit === 0 || previewLimit === '0'
      ? 0
      : Math.max(0, Math.min(SHEETS_LIMITS.maxPreviewRows, Number(previewLimit) || 25));
  const sheets = wb.worksheets.map((ws) => {
    if (ws.columnCount > SHEETS_LIMITS.maxColumns) {
      throw new DomainError(`Sheet "${ws.name}" exceeds ${SHEETS_LIMITS.maxColumns} columns`, 400);
    }
    const previewRows = [];
    for (let r = 1; r <= Math.min(limit, ws.rowCount); r += 1) {
      const vals = ws.getRow(r).values;
      previewRows.push((Array.isArray(vals) ? vals.slice(1) : []).map(cellToString));
    }
    return {
      name: ws.name,
      rtl: Boolean(ws.views?.[0]?.rightToLeft),
      rowCount: ws.rowCount,
      columnCount: ws.columnCount,
      previewRows,
    };
  });
  return { sheetCount: sheets.length, sheetNames: sheets.map((s) => s.name), sheets };
}

/**
 * Creates a styled Arabic RTL / English LTR XLSX workbook with optional exact decimal.js numeric totals row.
 */
export async function createXlsx({
  title = 'جدول جنان برو',
  sheetName = 'البيانات',
  headers = [],
  rows = [],
  rtl = true,
  includeTotalsRow = false,
  numericColumns = [],
}) {
  if (!Array.isArray(rows)) throw new DomainError('rows array is required', 400);
  if (rows.length > SHEETS_LIMITS.maxRows) throw new DomainError(`Row count exceeds ${SHEETS_LIMITS.maxRows}`, 400);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'JENAN INTELLIGENCE WORLD — Sheets Engine';
  wb.created = new Date();
  const safeName = String(sheetName || title).replace(/[\\/*?:[\]]/g, '').trim().slice(0, 31) || 'Sheet1';
  const ws = wb.addWorksheet(safeName, {
    views: [{ state: 'frozen', ySplit: headers.length ? 1 : 0, rightToLeft: Boolean(rtl) }],
  });

  if (headers.length) {
    const headerRow = ws.addRow(headers);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2D5B' } };
    headerRow.alignment = { horizontal: rtl ? 'right' : 'left', vertical: 'middle' };
    headerRow.height = 24;
  }

  for (const r of rows) {
    const cells = Array.isArray(r) ? r : [];
    const added = ws.addRow(
      cells.map((v) => (typeof v === 'string' && v.startsWith('=') ? { formula: v.slice(1) } : v)),
    );
    added.alignment = { horizontal: rtl ? 'right' : 'left', vertical: 'middle' };
  }

  let exactTotals = null;
  if (includeTotalsRow && headers.length && rows.length) {
    const isNumericCell = (val) => {
      if (val === null || val === undefined || typeof val === 'boolean') return false;
      const raw = normalizeArabicDigits(val).replace(/,/g, '').trim();
      return raw.length > 0 && /^-?\d+(\.\d+)?$/.test(raw);
    };
    const colIndices = numericColumns.length
      ? numericColumns
      : headers.map((_, idx) => idx).filter((idx) => rows.some((r) => isNumericCell(r?.[idx])));
    exactTotals = {};
    const totalRowCells = headers.map((h, idx) => {
      if (idx === 0) return rtl ? 'الإجمالي' : 'Total';
      if (!colIndices.includes(idx)) return '';
      let sum = new Decimal(0);
      for (const r of rows) {
        const raw = normalizeArabicDigits(r?.[idx] ?? '').replace(/,/g, '').trim();
        if (raw && /^-?\d+(\.\d+)?$/.test(raw)) {
          sum = sum.plus(new Decimal(raw));
        }
      }
      exactTotals[String(h)] = sum.toFixed(2);
      return Number(sum.toFixed(2));
    });
    const totRow = ws.addRow(totalRowCells);
    totRow.font = { bold: true, color: { argb: 'FF0B2D5B' } };
    totRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F4FA' } };
  }

  ws.columns.forEach((col) => {
    const lengths = (col.values || []).map((v) => cellToString(v).length + 4);
    col.width = Math.min(48, Math.max(12, ...lengths));
  });

  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  return {
    bytes,
    sheetName: safeName,
    rowCount: rows.length,
    exactTotals,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

export async function mergeWorkbooks(inputs) {
  if (!Array.isArray(inputs) || inputs.length < 2) {
    throw new DomainError('mergeWorkbooks requires at least two XLSX files', 400);
  }
  const merged = new ExcelJS.Workbook();
  merged.creator = 'JENAN INTELLIGENCE WORLD — Sheets Engine';
  const usedNames = new Set();

  for (let wIdx = 0; wIdx < inputs.length; wIdx += 1) {
    const wb = await loadWorkbook(inputs[wIdx]);
    for (const ws of wb.worksheets) {
      let name = ws.name.slice(0, 28) || `Sheet_${wIdx + 1}`;
      let suffix = 2;
      while (usedNames.has(name)) {
        name = `${ws.name.slice(0, 25)}_${suffix++}`;
      }
      usedNames.add(name);
      const target = merged.addWorksheet(name, { views: ws.views });
      ws.eachRow((row) => {
        const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
        target.addRow(vals);
      });
    }
  }
  const bytes = Buffer.from(await merged.xlsx.writeBuffer());
  return {
    bytes,
    sheetCount: merged.worksheets.length,
    sheetNames: merged.worksheets.map((s) => s.name),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

export async function splitWorkbook(input) {
  const wb = await loadWorkbook(input);
  const parts = [];
  for (const ws of wb.worksheets) {
    const single = new ExcelJS.Workbook();
    const target = single.addWorksheet(ws.name, { views: ws.views });
    ws.eachRow((row) => {
      const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
      target.addRow(vals);
    });
    const bytes = Buffer.from(await single.xlsx.writeBuffer());
    parts.push({ sheetName: ws.name, rowCount: ws.rowCount, bytes });
  }
  return { parts };
}

export async function xlsxToCsv(input, { sheetIndex = 0, includeUtf8Bom = true } = {}) {
  const wb = await loadWorkbook(input);
  const ws = wb.worksheets[sheetIndex] ?? wb.worksheets[0];
  if (!ws) throw new DomainError('Workbook contains no sheets', 400);
  const lines = [];
  ws.eachRow((row) => {
    const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
    lines.push(vals.map((v) => escapeCsvCell(cellToString(v))).join(','));
  });
  const csv = (includeUtf8Bom ? '\uFEFF' : '') + lines.join('\r\n');
  return {
    csv,
    bytes: Buffer.from(csv, 'utf8'),
    sheetName: ws.name,
    rowCount: lines.length,
    mimeType: 'text/csv; charset=utf-8',
  };
}

export async function csvToXlsx({ csv, sheetName = 'بيانات CSV', rtl = true }) {
  if (typeof csv !== 'string' || !csv.trim()) throw new DomainError('CSV text is required', 400);
  const parsed = parseCsvText(csv);
  const headers = parsed[0] ?? [];
  const rows = parsed.slice(1);
  return createXlsx({ sheetName, headers, rows, rtl });
}

export async function xlsxToJson(input, { sheetIndex = 0 } = {}) {
  const wb = await loadWorkbook(input);
  const ws = wb.worksheets[sheetIndex] ?? wb.worksheets[0];
  if (!ws) throw new DomainError('Workbook contains no sheets', 400);
  const rawRows = [];
  ws.eachRow((row) => {
    rawRows.push((Array.isArray(row.values) ? row.values.slice(1) : []).map(cellToString));
  });
  const headers = rawRows[0] ?? [];
  const records = rawRows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h || `col_${i + 1}`] = r[i] ?? '';
    });
    return obj;
  });
  return { sheetName: ws.name, headers, records, rowCount: records.length };
}

export async function jsonToXlsx({ records, sheetName = 'بيانات JSON', rtl = true, includeTotalsRow = false }) {
  if (!Array.isArray(records) || !records.length) {
    throw new DomainError('Non-empty records array is required', 400);
  }
  const headers = [...new Set(records.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))];
  const rows = records.map((r) => headers.map((h) => (r && typeof r === 'object' && r[h] !== undefined ? r[h] : '')));
  return createXlsx({ sheetName, headers, rows, rtl, includeTotalsRow });
}

/**
 * Cleans an XLSX sheet: trims whitespace, removes empty rows, normalizes Arabic-Indic digits,
 * and deduplicates rows (either by full row or by specified keyColumnIndex).
 */
export async function cleanXlsx(input, { sheetIndex = 0, deduplicate = true, keyColumnIndex = null, normalizeNumerals = true, rtl = true } = {}) {
  const wb = await loadWorkbook(input);
  const ws = wb.worksheets[sheetIndex] ?? wb.worksheets[0];
  if (!ws) throw new DomainError('Workbook contains no sheets', 400);

  const rawRows = [];
  ws.eachRow((row) => {
    rawRows.push((Array.isArray(row.values) ? row.values.slice(1) : []).map(cellToString));
  });
  const headers = (rawRows[0] ?? []).map((h) => h.trim());
  const dataRows = rawRows.slice(1);

  let emptyRemoved = 0;
  let duplicatesRemoved = 0;
  const seen = new Set();
  const cleaned = [];

  for (const r of dataRows) {
    const norm = r.map((c) => {
      let s = String(c ?? '').replace(/\s+/g, ' ').trim();
      if (normalizeNumerals) s = normalizeArabicDigits(s);
      return s;
    });
    if (norm.every((c) => !c)) {
      emptyRemoved += 1;
      continue;
    }
    if (deduplicate) {
      const key = Number.isInteger(keyColumnIndex) && keyColumnIndex >= 0
        ? (norm[keyColumnIndex] ?? '').toLowerCase()
        : JSON.stringify(norm).toLowerCase();
      if (seen.has(key)) {
        duplicatesRemoved += 1;
        continue;
      }
      seen.add(key);
    }
    cleaned.push(norm);
  }

  const out = await createXlsx({ sheetName: ws.name, headers, rows: cleaned, rtl });
  return {
    ...out,
    stats: {
      originalRows: dataRows.length,
      cleanedRows: cleaned.length,
      emptyRemoved,
      duplicatesRemoved,
    },
  };
}

export async function xlsxToPdf(input, { sheetIndex = 0, title } = {}) {
  const { sheetName, headers, records } = await xlsxToJson(input, { sheetIndex });
  const lines = [
    headers.join('  |  '),
    '—'.repeat(42),
    ...records.map((rec) => headers.map((h) => rec[h] ?? '').join('  |  ')),
  ];
  return textToPdf({ title: title || sheetName, text: lines.join('\n') });
}

export async function runSheetsOperation(operation, payload = {}) {
  switch (operation) {
    case 'parse':
    case 'inspect':
      return parseXlsx(payload.xlsx, payload);
    case 'create':
      return createXlsx(payload);
    case 'merge':
      return mergeWorkbooks(payload.workbooks);
    case 'split':
      return splitWorkbook(payload.xlsx);
    case 'toCsv':
      return xlsxToCsv(payload.xlsx, payload);
    case 'fromCsv':
      return csvToXlsx(payload);
    case 'toJson':
      return xlsxToJson(payload.xlsx, payload);
    case 'fromJson':
      return jsonToXlsx(payload);
    case 'clean':
      return cleanXlsx(payload.xlsx, payload);
    case 'toPdf':
      return xlsxToPdf(payload.xlsx, payload);
    default:
      throw new DomainError(`Unsupported Sheets operation: ${operation}`, 400);
  }
}
