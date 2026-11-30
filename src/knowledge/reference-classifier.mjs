/**
 * Deterministic, explainable classification and PII screening for reference material
 * entering the central Intelligence World Information Center.
 * Ported from jenanbiz1-git/services/data-center/reference-classifier.ts.
 *
 * Classification only suggests metadata; every imported item still enters as DRAFT
 * requiring independent human review. Blocking identifiers (IBAN, Saudi national/resident ID,
 * payment cards) must never enter shared knowledge.
 */

export const REFERENCE_KINDS = Object.freeze({
  CURRICULUM: Object.freeze({
    typeKey: 'reference.curriculum',
    label: 'منهج ومقرر تعليمي',
    layer: 'KNOWLEDGE',
    cues: Object.freeze(['منهج', 'مقرر', 'الوحدة', 'وحدات', 'أهداف التعلم', 'مخرجات التعلم', 'الخطة الدراسية', 'syllabus', 'curriculum', 'module', 'learning outcomes']),
  }),
  LECTURE: Object.freeze({
    typeKey: 'reference.lecture',
    label: 'محاضرة وشرح',
    layer: 'KNOWLEDGE',
    cues: Object.freeze(['محاضرة', 'المحاضرة', 'الدرس', 'شرح', 'ندوة', 'ورشة', 'lecture', 'lesson', 'seminar', 'workshop', 'slides']),
  }),
  ASSESSMENT: Object.freeze({
    typeKey: 'reference.assessment',
    label: 'اختبار وتقييم',
    layer: 'KNOWLEDGE',
    cues: Object.freeze(['اختبار', 'الاختبار', 'سؤال', 'أسئلة', 'الإجابة', 'الإجابات', 'اختر الإجابة', 'exam', 'quiz', 'question', 'answer key']),
  }),
  STUDY: Object.freeze({
    typeKey: 'reference.study',
    label: 'دراسة وبحث',
    layer: 'KNOWLEDGE',
    cues: Object.freeze(['دراسة', 'بحث', 'المنهجية', 'الملخص التنفيذي', 'النتائج', 'التوصيات', 'عينة', 'study', 'research', 'methodology', 'findings', 'abstract']),
  }),
  REGULATION: Object.freeze({
    typeKey: 'reference.regulation',
    label: 'نظام ولائحة',
    layer: 'KNOWLEDGE',
    cues: Object.freeze(['نظام', 'لائحة', 'اللائحة', 'المادة', 'قرار', 'مرسوم', 'الضوابط', 'regulation', 'law', 'article', 'policy']),
  }),
  GUIDE: Object.freeze({
    typeKey: 'reference.guide',
    label: 'دليل وإجراءات',
    layer: 'KNOWLEDGE',
    cues: Object.freeze(['دليل', 'إجراءات', 'خطوات', 'الإجراء', 'تعليمات', 'guide', 'manual', 'procedure', 'handbook']),
  }),
  REPORT: Object.freeze({
    typeKey: 'reference.report',
    label: 'تقرير وتحليل',
    layer: 'INTELLIGENCE',
    cues: Object.freeze(['تقرير', 'التقرير', 'تحليل', 'مؤشرات', 'report', 'analysis', 'indicators']),
  }),
  DATASET: Object.freeze({
    typeKey: 'reference.dataset',
    label: 'بيانات وجداول',
    layer: 'DATA',
    cues: Object.freeze([]),
  }),
  GENERAL: Object.freeze({
    typeKey: 'reference.general',
    label: 'مرجع عام',
    layer: 'KNOWLEDGE',
    cues: Object.freeze([]),
  }),
});

const DOMAINS = Object.freeze([
  { name: 'التسويق', cues: ['تسويق', 'التسويق', 'العلامة التجارية', 'الحملات', 'marketing', 'brand'] },
  { name: 'المالية والمحاسبة', cues: ['محاسبة', 'المحاسبة', 'مالية', 'الميزانية', 'التدفقات النقدية', 'الأرباح', 'accounting', 'finance', 'budget', 'cash flow'] },
  { name: 'الزكاة والضرائب', cues: ['الزكاة', 'ضريبة', 'الضريبة', 'القيمة المضافة', 'vat', 'tax'] },
  { name: 'الموارد البشرية', cues: ['الموارد البشرية', 'التوظيف', 'الرواتب', 'الموظفين', 'human resources', 'payroll', 'recruitment'] },
  { name: 'القانون والأنظمة', cues: ['قانون', 'قانونية', 'العقد', 'العقود', 'نظام الشركات', 'legal', 'contract'] },
  { name: 'العقار', cues: ['عقار', 'العقارات', 'الإيجار', 'real estate', 'property'] },
  { name: 'التقنية', cues: ['برمجة', 'البرمجيات', 'تقنية المعلومات', 'الذكاء الاصطناعي', 'software', 'programming', 'artificial intelligence'] },
  { name: 'إدارة المشاريع', cues: ['إدارة المشاريع', 'المشروع', 'الجدول الزمني', 'project management', 'milestone'] },
  { name: 'سلاسل الإمداد', cues: ['سلاسل الإمداد', 'المخزون', 'اللوجستية', 'الموردين', 'supply chain', 'inventory', 'logistics'] },
  { name: 'المبيعات', cues: ['المبيعات', 'العملاء', 'البيع', 'sales', 'customers'] },
  { name: 'ريادة الأعمال', cues: ['ريادة الأعمال', 'الشركات الناشئة', 'دراسة الجدوى', 'خطة العمل', 'entrepreneurship', 'startup', 'feasibility'] },
  { name: 'تحليل الأسواق', cues: ['السوق', 'الأسواق', 'المنافسين', 'المنافسة', 'الطلب', 'market', 'competitors'] },
]);

const STOPWORDS = new Set([
  'التي', 'الذي', 'الذين', 'هذه', 'هذا', 'ذلك', 'تلك', 'على', 'إلى', 'الى', 'عن', 'من', 'في', 'مع', 'كما', 'وقد', 'قد', 'كان', 'كانت', 'يكون', 'تكون', 'بين', 'حيث', 'عند', 'بعد', 'قبل', 'أكثر', 'أيضا', 'أيضًا', 'خلال', 'ضمن', 'حول', 'لكل', 'وفي', 'ومن', 'وهو', 'وهي', 'هناك', 'لدى', 'إذا', 'الا', 'إلا', 'عليه', 'عليها', 'منها', 'منه', 'فيها', 'فيه', 'لها', 'له', 'ولا', 'وما',
  'that', 'this', 'with', 'from', 'have', 'were', 'which', 'their', 'there', 'these', 'those', 'about', 'into', 'will', 'would', 'should', 'could', 'been', 'being', 'also', 'more', 'than', 'then', 'such', 'each', 'other', 'your', 'they', 'them', 'what', 'when', 'where',
]);

const normalize = (value) => String(value ?? '')
  .toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[إأآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه');

function occurrences(haystack, needle) {
  const target = normalize(needle);
  if (!target) return 0;
  let count = 0;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(target, from);
    if (at < 0) return count;
    count += 1;
    from = at + target.length;
  }
}

function detectLanguage(text) {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (!arabic && !latin) return 'unknown';
  const share = arabic / (arabic + latin);
  return share > 0.8 ? 'ar' : share < 0.2 ? 'en' : 'mixed';
}

function summarize(text) {
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!؟?。])\s+/).map((part) => part.trim()).filter((part) => part.length >= 25);
  let summary = '';
  for (const sentence of sentences) {
    if (summary.length + sentence.length > 400) break;
    summary = summary ? `${summary} ${sentence}` : sentence;
    if (summary.length >= 160) break;
  }
  return (summary || text.replace(/\s+/g, ' ').trim()).slice(0, 400);
}

function topKeywords(text) {
  const counts = new Map();
  for (const raw of text.toLowerCase().match(/[\p{L}][\p{L}\p{M}]{3,}/gu) ?? []) {
    const word = raw.replace(/^(وال|بال|فال|كال|لل|ال)(?=\p{L}{3,})/u, '');
    if (STOPWORDS.has(raw) || STOPWORDS.has(word) || word.length < 4) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([word]) => word);
}

export function classifyReference(input) {
  const fileName = String(input?.fileName ?? '');
  const extension = String(input?.extension ?? '').toLowerCase().replace(/^\./, '');
  const text = String(input?.text ?? '');
  const taxonomy = Array.isArray(input?.taxonomy) ? input.taxonomy : [];
  const body = normalize(text);
  const name = normalize(fileName.replace(/[_\-.]+/g, ' '));
  const words = (text.match(/[\p{L}\p{N}]+/gu) ?? []).length;
  const reasons = [];
  let kind = 'GENERAL';
  let confidence = 0;

  if (['csv', 'xlsx', 'json', 'geojson'].includes(extension)) {
    kind = 'DATASET';
    confidence = 95;
    reasons.push(`صيغة الملف (${extension}) بيانات منظمة`);
  } else {
    const scores = Object.entries(REFERENCE_KINDS)
      .filter(([, def]) => def.cues.length)
      .map(([key, def]) => {
        let score = 0;
        const hits = [];
        for (const cue of def.cues) {
          const inName = occurrences(name, cue);
          const inBody = Math.min(occurrences(body, cue), 20);
          if (inName) hits.push(`اسم الملف يتضمن «${cue}»`);
          if (inBody >= 2) hits.push(`ورد «${cue}» ${inBody} مرات`);
          score += inName * 8 + inBody;
        }
        return { key, score, hits };
      })
      .sort((a, b) => b.score - a.score);
    const total = scores.reduce((sum, row) => sum + row.score, 0);
    const best = scores[0];
    if (best && best.score >= 3) {
      kind = best.key;
      confidence = Math.round((best.score / total) * 100);
      reasons.push(...best.hits.slice(0, 3));
      const runnerUp = scores[1];
      if (runnerUp && runnerUp.score >= best.score * 0.8) {
        reasons.push(`قريب أيضًا من «${REFERENCE_KINDS[runnerUp.key].label}»؛ راجع التصنيف`);
      }
    } else {
      reasons.push('لا توجد مؤشرات كافية على نوع محدد؛ صُنّف مرجعًا عامًا');
    }
  }

  const specialties = [];
  const hint = typeof input?.specialtyHint === 'string' ? input.specialtyHint.trim() : '';
  if (hint) specialties.push(hint.slice(0, 80));
  const scored = [
    ...taxonomy.map((term) => ({ name: term, count: occurrences(name, term) * 5 + occurrences(body, term) })),
    ...DOMAINS.map((domain) => ({
      name: domain.name,
      count: domain.cues.reduce((sum, cue) => sum + occurrences(name, cue) * 5 + Math.min(occurrences(body, cue), 20), 0),
    })),
  ].filter((row) => row.count >= 3).sort((a, b) => b.count - a.count);

  for (const row of scored) {
    if (specialties.length >= 3) break;
    if (!specialties.some((existing) => normalize(existing) === normalize(row.name))) {
      specialties.push(row.name.slice(0, 80));
    }
  }
  if (scored.length) reasons.push(`التخصص: ${specialties.join('، ')}`);

  const def = REFERENCE_KINDS[kind];
  return Object.freeze({
    kind,
    typeKey: def.typeKey,
    typeLabel: def.label,
    layer: def.layer,
    confidence,
    specialties: Object.freeze(specialties),
    keywords: Object.freeze(topKeywords(text)),
    language: detectLanguage(text),
    words,
    summary: summarize(text),
    reasons: Object.freeze(reasons),
  });
}

function luhn(digits) {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

function validIban(candidate) {
  const iban = candidate.replace(/\s/g, '').toUpperCase();
  const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`.replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of rearranged) remainder = (remainder * 10 + Number(digit)) % 97;
  return remainder === 1;
}

/**
 * Screens text for sensitive personal/financial identifiers that must never enter
 * shared Intelligence World knowledge (IBAN, Saudi national/resident IDs, payment cards).
 */
export function detectSensitiveIdentifiers(text) {
  const ascii = String(text ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  const blocking = new Set();
  const warnings = new Set();
  let rest = ascii;

  for (const match of ascii.matchAll(/\bSA\d{2}(?:\s?[0-9A-Z]){20}\b/gi)) {
    if (!validIban(match[0])) continue;
    blocking.add('IBAN');
    rest = rest.replace(match[0], ' ');
  }
  // Ignore strict RFC-4122 UUIDs and 64-char hex digests (containing at least one hex letter)
  // so internal entity IDs/hashes never trigger false-positive Luhn NATIONAL_ID / PAYMENT_CARD hits.
  rest = rest
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, ' ')
    .replace(/\b(?=[0-9a-f]*[a-f])[0-9a-f]{64}\b/gi, ' ');
  for (const match of rest.matchAll(/(?<![\d.,])[12]\d{9}(?![\d.,])/g)) {
    if (luhn(match[0])) {
      blocking.add('NATIONAL_ID');
      break;
    }
  }
  for (const match of rest.matchAll(/(?<![\d])(?:\d[ -]?){13,19}(?![\d])/g)) {
    const digits = match[0].replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && !/^(\d)\1+$/.test(digits) && luhn(digits)) {
      blocking.add('PAYMENT_CARD');
      break;
    }
  }
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(ascii)) warnings.add('EMAIL');
  if (/(?<![\d])(?:\+?966|00966|0)5\d{8}(?![\d])/.test(rest.replace(/[ -]/g, ''))) warnings.add('PHONE');
  return Object.freeze({ blocking: Object.freeze([...blocking]), warnings: Object.freeze([...warnings]) });
}
