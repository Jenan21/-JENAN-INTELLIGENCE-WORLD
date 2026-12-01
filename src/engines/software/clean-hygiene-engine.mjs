/**
 * JENAN INTELLIGENCE WORLD — Central Software Pool Clean, Zero-False-Merge Contacts,
 * Privacy Radar & Family Guard Stateless Computation Engine.
 *
 * Strictly stateless: processes caller-supplied payloads and returns deterministic
 * results/artifacts with ZERO customer database storage inside Intelligence World.
 */
import crypto from 'node:crypto';
import { DomainError } from '../../core.mjs';

const ARABIC_INDIC_MAP = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

const INVISIBLE_MARKS_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;
const BUSINESS_KEYWORDS_RE =
  /(شركة|شركه|مؤسسة|مؤسسه|مصنع|مطعم|متجر|مكتب|بنك|مستشفى|عيادة|عياده|محامي|مقاولات|للخدمات|للتجارة|للتجاره|صيانة|صيانه|عقار|توصيل|مندوب|support|corp|llc|ltd|inc|co\.|company|store|bank|clinic)/i;

export function toAsciiDigits(input) {
  return String(input ?? '').replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export function stripInvisibleMarks(input) {
  return String(input ?? '').replace(INVISIBLE_MARKS_RE, '');
}

export function normalizeNameKey(name) {
  return toAsciiDigits(stripInvisibleMarks(name))
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function cleanDisplayName(rawName) {
  const raw = String(rawName ?? '');
  const noMarks = stripInvisibleMarks(raw);
  const hadMessyMarks = noMarks !== raw || /\s{2,}/.test(noMarks) || noMarks !== noMarks.trim();
  const collapsed = noMarks
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[-–—_.,:;•|]+|[-–—_.,:;•|]+$/g, '')
    .trim();

  const tokens = collapsed.split(' ').filter(Boolean);
  const deduped = [];
  let hadDuplicateWords = false;
  for (const token of tokens) {
    const prev = deduped[deduped.length - 1];
    if (prev && normalizeNameKey(prev) === normalizeNameKey(token)) {
      hadDuplicateWords = true;
      continue;
    }
    deduped.push(token);
  }
  return { cleaned: deduped.join(' '), hadMessyMarks, hadDuplicateWords };
}

export function looksLikePhoneNumberOnly(name) {
  const stripped = toAsciiDigits(stripInvisibleMarks(name)).replace(/[\s\-()+.]/g, '');
  return stripped.length >= 6 && /^\d+$/.test(stripped);
}

export function normalizePhoneNumber(rawInput) {
  const raw = String(rawInput ?? '');
  const cleaned = toAsciiDigits(stripInvisibleMarks(raw)).trim();
  const hasLeadingPlus = cleaned.startsWith('+');
  const digitsOnly = cleaned.replace(/\D/g, '');

  if (!digitsOnly) {
    return { raw, normalized: '', isValid: false, isServiceNumber: false, countryHint: 'UNKNOWN', wasReformatted: false };
  }

  if (
    !hasLeadingPlus &&
    (/^(9200\d{5}|800\d{7})$/.test(digitsOnly) || /^(911|999|997|998|993|937|19\d{2,3})$/.test(digitsOnly))
  ) {
    return {
      raw,
      normalized: digitsOnly,
      isValid: true,
      isServiceNumber: true,
      countryHint: 'SERVICE',
      wasReformatted: digitsOnly !== raw.trim(),
    };
  }

  let normalized = '';
  let countryHint = 'UNKNOWN';
  if (!hasLeadingPlus && digitsOnly.startsWith('00') && digitsOnly.length >= 10) normalized = `+${digitsOnly.slice(2)}`;
  else if (hasLeadingPlus) normalized = `+${digitsOnly}`;
  else if (/^9665\d{8}$/.test(digitsOnly)) normalized = `+${digitsOnly}`;
  else if (/^05\d{8}$/.test(digitsOnly)) normalized = `+966${digitsOnly.slice(1)}`;
  else if (/^5\d{8}$/.test(digitsOnly)) normalized = `+966${digitsOnly}`;
  else if (/^01[1-7]\d{7}$/.test(digitsOnly)) normalized = `+966${digitsOnly.slice(1)}`;
  else if (/^9661[1-7]\d{7}$/.test(digitsOnly)) normalized = `+${digitsOnly}`;
  else normalized = digitsOnly;

  if (normalized.startsWith('+966')) countryHint = 'SA';
  else if (normalized.startsWith('+')) countryHint = 'INTL';

  const finalDigits = normalized.replace(/\D/g, '');
  const isValid =
    (countryHint === 'SA' && finalDigits.length === 12) ||
    (countryHint === 'INTL' && finalDigits.length >= 8 && finalDigits.length <= 15) ||
    (countryHint === 'UNKNOWN' && finalDigits.length >= 7 && finalDigits.length <= 15);

  return { raw, normalized, isValid, isServiceNumber: false, countryHint, wasReformatted: normalized !== raw.trim() };
}

function classifyContact(contact, normalizedPhones) {
  if (normalizedPhones.length === 0 || normalizedPhones.every((p) => !p.normalized)) return 'ghost-no-phone';
  if (normalizedPhones.some((p) => p.isServiceNumber)) return 'service-number';
  if (contact.organization?.trim() || BUSINESS_KEYWORDS_RE.test(contact.fullName || '')) return 'business';
  if (normalizedPhones.some((p) => p.countryHint === 'INTL')) return 'international';
  if (normalizedPhones.some((p) => p.countryHint === 'SA')) return 'saudi-mobile';
  return 'general';
}

function decodeQuotedPrintableUtf8(input) {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < unfolded.length; i += 1) {
    if (unfolded[i] === '=' && i + 2 < unfolded.length && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      for (const b of Buffer.from(unfolded[i], 'utf8')) bytes.push(b);
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function unescapeVcardValue(v) {
  return v.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
}

function escapeVcardValue(v) {
  return String(v ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

export function parseVcard(vcfText) {
  const unfolded = String(vcfText ?? '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  return cards.map((rawCard, idx) => {
    const body = rawCard.split(/END:VCARD/i)[0] ?? '';
    const lines = body.split(/\r?\n/).filter((l) => l.trim().length > 0);
    let fullName = '';
    let structuredName = '';
    const phones = [];
    const emails = [];
    let organization = '';
    const notes = [];
    const tags = [];
    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      const meta = line.slice(0, colonIdx).toUpperCase();
      let value = line.slice(colonIdx + 1).trim();
      value = meta.includes('QUOTED-PRINTABLE') ? decodeQuotedPrintableUtf8(value) : unescapeVcardValue(value);
      const prop = meta.split(';')[0]?.replace(/^ITEM\d+\./, '') ?? '';
      if (prop === 'FN') fullName = value;
      else if (prop === 'N' && !structuredName) {
        const parts = value.split(';').map((p) => p.trim()).filter(Boolean);
        structuredName = parts.length >= 2 ? [parts[1], parts[2], parts[0]].filter(Boolean).join(' ').trim() : (parts[0] ?? '');
      } else if (prop === 'TEL' && value) phones.push(value);
      else if (prop === 'EMAIL' && value) emails.push(value);
      else if (prop === 'ORG' && value) organization = value.replace(/;+$/, '').replace(/;/g, ' - ').trim();
      else if (prop === 'NOTE' && value) notes.push(value);
      else if (prop === 'CATEGORIES' && value) value.split(',').map((t) => t.trim()).filter(Boolean).forEach((t) => tags.push(t));
    }
    return {
      id: `vcf-${idx + 1}`,
      fullName: fullName || structuredName || '',
      phones,
      emails,
      organization: organization || undefined,
      notes: notes.length ? notes.join(' | ') : undefined,
      tags: tags.length ? Array.from(new Set(tags)) : undefined,
      source: 'vcard',
    };
  });
}

export function exportVcard(contacts) {
  return contacts
    .map((c) => {
      const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${escapeVcardValue(c.fullName || '')}`, `N:;${escapeVcardValue(c.fullName || '')};;;`];
      for (const phone of c.phones || []) if (phone.trim()) lines.push(`TEL;TYPE=CELL:${phone.trim()}`);
      for (const email of c.emails || []) if (email.trim()) lines.push(`EMAIL;TYPE=INTERNET:${email.trim()}`);
      if (c.organization?.trim()) lines.push(`ORG:${escapeVcardValue(c.organization.trim())}`);
      if (c.tags?.length) lines.push(`CATEGORIES:${c.tags.map(escapeVcardValue).join(',')}`);
      if (c.notes?.trim()) lines.push(`NOTE:${escapeVcardValue(c.notes.trim())}`);
      lines.push('END:VCARD');
      return lines.join('\r\n');
    })
    .join('\r\n');
}

function parseCsvLine(line) {
  const fields = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') {
      fields.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  fields.push(cur.trim());
  return fields;
}

export function parseContactsCsv(csvText) {
  const lines = String(csvText ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
  const findCol = (cands) => headers.findIndex((h) => cands.some((c) => h === c || h.includes(c)));
  const nameIdx = findCol(['fullname', 'full name', 'name', 'الاسم', 'اسم']);
  const phoneIdx = findCol(['phone', 'mobile', 'tel', 'number', 'الرقم', 'جوال', 'هاتف']);
  const emailIdx = findCol(['email', 'mail', 'البريد']);
  const orgIdx = findCol(['org', 'company', 'الشركة', 'المنشأة', 'جهة العمل']);
  const noteIdx = findCol(['note', 'ملاحظات', 'ملاحظة']);

  return lines.slice(1).map((line, i) => {
    const cols = parseCsvLine(line);
    return {
      id: `csv-${i + 1}`,
      fullName: nameIdx >= 0 ? (cols[nameIdx] ?? '') : (cols[0] ?? ''),
      phones: (phoneIdx >= 0 ? (cols[phoneIdx] ?? '') : (cols[1] ?? '')).split(/[;|/]/).map((p) => p.trim()).filter(Boolean),
      emails: (emailIdx >= 0 ? (cols[emailIdx] ?? '') : '').split(/[;|]/).map((e) => e.trim()).filter(Boolean),
      organization: (orgIdx >= 0 ? cols[orgIdx] : '') || undefined,
      notes: (noteIdx >= 0 ? cols[noteIdx] : '') || undefined,
      source: 'csv',
    };
  });
}

function exportContactsCsv(contacts) {
  const esc = (v) => (/[",\r\n]/.test(String(v ?? '')) ? `"${String(v ?? '').replace(/"/g, '""')}"` : String(v ?? ''));
  const rows = contacts.map((c) => [
    esc(c.fullName), esc((c.phones || []).join(' ; ')), esc((c.emails || []).join(' ; ')),
    esc(c.organization ?? ''), esc((c.tags || []).join(' ; ')), esc(c.notes ?? ''),
  ].join(','));
  return `\uFEFF${['FullName,Phones,Emails,Organization,Tags,Notes', ...rows].join('\r\n')}`;
}

function extractContacts(payload) {
  if (Array.isArray(payload.contacts)) {
    return payload.contacts.map((c, idx) => ({
      id: String(c?.id || `c-${idx + 1}`),
      fullName: String(c?.fullName ?? ''),
      phones: Array.isArray(c?.phones) ? c.phones.map(String) : [],
      emails: Array.isArray(c?.emails) ? c.emails.map(String) : [],
      organization: c?.organization ? String(c.organization) : undefined,
      notes: c?.notes ? String(c.notes) : undefined,
      tags: Array.isArray(c?.tags) ? c.tags.map(String) : undefined,
    }));
  }
  if (typeof payload.vcardText === 'string' && payload.vcardText.trim()) return parseVcard(payload.vcardText);
  if (typeof payload.csvText === 'string' && payload.csvText.trim()) return parseContactsCsv(payload.csvText);
  throw new DomainError('Provide contacts array, vcardText, or csvText', 400);
}

function pickPrimaryName(contacts) {
  const candidates = contacts.map((c) => cleanDisplayName(c.fullName).cleaned).filter((n) => n.length > 0 && !looksLikePhoneNumberOnly(n));
  if (!candidates.length) return contacts.map((c) => (c.fullName || '').trim()).find(Boolean) ?? 'بدون اسم';
  return candidates.sort((a, b) => (b.split(' ').length - a.split(' ').length) || (b.length - a.length))[0];
}

function buildMergedContact(contacts, preferredName, normalizePhones = true) {
  const primaryName = preferredName?.trim() || pickPrimaryName(contacts);
  const primaryKey = normalizeNameKey(primaryName);
  const phoneMap = new Map();
  const emailSet = new Set();
  const tagSet = new Set();
  const noteParts = [];
  const alternateNames = [];
  let organization = '';

  for (const c of contacts) {
    const cleanedName = cleanDisplayName(c.fullName).cleaned;
    if (cleanedName && normalizeNameKey(cleanedName) !== primaryKey && !looksLikePhoneNumberOnly(cleanedName)) {
      if (!alternateNames.some((n) => normalizeNameKey(n) === normalizeNameKey(cleanedName))) alternateNames.push(cleanedName);
    }
    for (const rawPhone of c.phones || []) {
      const norm = normalizePhoneNumber(rawPhone);
      if (norm.normalized && !phoneMap.has(norm.normalized)) {
        phoneMap.set(norm.normalized, normalizePhones ? norm.normalized : rawPhone.trim());
      }
    }
    for (const email of c.emails || []) if (email.trim()) emailSet.add(email.trim().toLowerCase());
    if (!organization && c.organization?.trim()) organization = c.organization.trim();
    for (const tag of c.tags || []) if (tag.trim()) tagSet.add(tag.trim());
    if (c.notes?.trim() && !noteParts.includes(c.notes.trim())) noteParts.push(c.notes.trim());
  }
  if (alternateNames.length) noteParts.push(`أسماء سابقة مدمجة: ${alternateNames.join(' / ')}`);

  return {
    merged: {
      id: contacts[0]?.id ?? `merged-${crypto.randomUUID().slice(0, 8)}`,
      fullName: primaryName,
      phones: Array.from(phoneMap.values()),
      emails: Array.from(emailSet),
      organization: organization || undefined,
      tags: tagSet.size ? Array.from(tagSet) : undefined,
      notes: noteParts.length ? noteParts.join(' | ') : undefined,
      source: 'clean-guard-merged',
    },
    alternateNames,
  };
}

export function auditContacts(contacts) {
  const normalizedByContact = new Map();
  const issues = [];
  const categorized = {};
  const categoryCounts = { 'saudi-mobile': 0, international: 0, 'service-number': 0, business: 0, 'ghost-no-phone': 0, general: 0 };
  const phoneIndex = new Map();
  const nameIndex = new Map();

  for (const contact of contacts) {
    const normPhones = (contact.phones || []).map((p) => normalizePhoneNumber(p)).filter((p) => p.normalized.length > 0);
    normalizedByContact.set(contact.id, normPhones);
    const cat = classifyContact(contact, normPhones);
    categorized[contact.id] = cat;
    categoryCounts[cat] += 1;

    const nameCheck = cleanDisplayName(contact.fullName);
    if (!nameCheck.cleaned) {
      issues.push({ contactId: contact.id, code: 'EMPTY_NAME', severity: 'warning', detailAr: 'جهة اتصال بدون اسم.', detailEn: 'Contact has no display name.' });
    } else if (looksLikePhoneNumberOnly(nameCheck.cleaned)) {
      issues.push({ contactId: contact.id, code: 'NAME_IS_PHONE_NUMBER', severity: 'warning', detailAr: `الاسم المسجّل عبارة عن رقم هاتف فقط (${nameCheck.cleaned}).`, detailEn: `Display name is just a phone number (${nameCheck.cleaned}).` });
    } else {
      if (nameCheck.hadMessyMarks) issues.push({ contactId: contact.id, code: 'MESSY_WHITESPACE_OR_MARKS', severity: 'info', detailAr: 'الاسم يحتوي على فراغات زائدة أو رموز اتجاه مخفية.', detailEn: 'Name contains excess whitespace or invisible marks.', suggestedValue: nameCheck.cleaned });
      if (nameCheck.hadDuplicateWords) issues.push({ contactId: contact.id, code: 'DUPLICATE_WORDS_IN_NAME', severity: 'info', detailAr: `توجد كلمات مكررة داخل الاسم؛ المقترح: «${nameCheck.cleaned}».`, detailEn: `Name has repeated words; suggested: "${nameCheck.cleaned}".`, suggestedValue: nameCheck.cleaned });
    }

    if (!normPhones.length) {
      issues.push({ contactId: contact.id, code: 'NO_PHONE_NUMBER', severity: 'warning', detailAr: 'جهة اتصال شبحية لا تحتوي على أي رقم هاتف.', detailEn: 'Ghost contact with no phone number.' });
    } else {
      for (const np of normPhones) {
        if (!np.isValid) issues.push({ contactId: contact.id, code: 'INVALID_OR_SHORT_PHONE', severity: 'high', detailAr: `الرقم «${np.raw}» يبدو غير مكتمل أو بصيغة غير صالحة.`, detailEn: `Phone "${np.raw}" appears incomplete.` });
        else if (np.wasReformatted) issues.push({ contactId: contact.id, code: 'UNNORMALIZED_PHONE_FORMAT', severity: 'info', detailAr: `يمكن توحيد الرقم «${np.raw}» إلى الصيغة القياسية ${np.normalized}.`, detailEn: `Phone "${np.raw}" can be standardized to ${np.normalized}.`, suggestedValue: np.normalized });
        if (np.isValid) {
          const bucket = phoneIndex.get(np.normalized) ?? [];
          if (!bucket.some((x) => x.id === contact.id)) {
            bucket.push(contact);
            phoneIndex.set(np.normalized, bucket);
          }
        }
      }
    }

    const nameKey = normalizeNameKey(nameCheck.cleaned);
    if (nameKey && !looksLikePhoneNumberOnly(nameCheck.cleaned)) {
      const nb = nameIndex.get(nameKey) ?? [];
      nb.push(contact);
      nameIndex.set(nameKey, nb);
    }
  }

  const parent = new Map(contacts.map((c) => [c.id, c.id]));
  const find = (id) => {
    let cur = id;
    while (parent.get(cur) !== cur) cur = parent.get(cur);
    return cur;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const sharedPhoneByRoot = new Map();
  for (const [normPhone, bucket] of phoneIndex.entries()) {
    if (bucket.length < 2) continue;
    for (let i = 1; i < bucket.length; i += 1) union(bucket[0].id, bucket[i].id);
    sharedPhoneByRoot.set(find(bucket[0].id), normPhone);
  }

  const componentMap = new Map();
  for (const c of contacts) {
    const r = find(c.id);
    const list = componentMap.get(r) ?? [];
    list.push(c);
    componentMap.set(r, list);
  }

  const safeNumberMergeGroups = [];
  let safeIdx = 1;
  for (const [root, groupContacts] of componentMap.entries()) {
    if (groupContacts.length < 2) continue;
    const sharedPhone = sharedPhoneByRoot.get(root) ?? normalizedByContact.get(groupContacts[0].id)?.[0]?.normalized ?? '';
    const { merged, alternateNames } = buildMergedContact(groupContacts, undefined, true);
    safeNumberMergeGroups.push({
      groupId: `safe-num-${safeIdx++}`,
      rule: 'SAFE_NUMBER_MATCH',
      sharedNormalizedPhone: sharedPhone,
      contacts: groupContacts,
      recommendedPrimaryName: merged.fullName,
      alternateNamesPreservedInNotes: alternateNames,
      mergedPreview: merged,
    });
  }

  const sameNameConflictGroups = [];
  let conflictIdx = 1;
  for (const [nameKey, nameContacts] of nameIndex.entries()) {
    if (nameContacts.length < 2) continue;
    const reps = [];
    const seenRoots = new Set();
    for (const c of nameContacts) {
      const r = find(c.id);
      if (!seenRoots.has(r)) {
        seenRoots.add(r);
        reps.push(c);
      }
    }
    if (reps.length < 2) continue;
    const distinctPhones = new Set();
    for (const c of reps) for (const np of normalizedByContact.get(c.id) ?? []) if (np.normalized) distinctPhones.add(np.normalized);
    const displayName = cleanDisplayName(reps[0].fullName).cleaned;
    const suggestedDifferentiatedNames = {};
    reps.forEach((c, idx) => {
      const phones = normalizedByContact.get(c.id) ?? [];
      const suffix = c.organization?.trim() || (phones[0]?.normalized ? `آخره ${phones[0].normalized.slice(-4)}` : `رقم ${idx + 1}`);
      suggestedDifferentiatedNames[c.id] = `${displayName} (${suffix})`;
    });
    sameNameConflictGroups.push({
      groupId: `conflict-name-${conflictIdx++}`,
      rule: 'CONFLICT_SAME_NAME_DIFFERENT_NUMBERS',
      autoMergeAllowed: false,
      normalizedNameKey: nameKey,
      displayName,
      contacts: reps,
      distinctNormalizedPhones: Array.from(distinctPhones),
      reasonAr: 'تشابه الاسم فقط مع اختلاف الأرقام — ممنوع الدمج التلقائي لحماية أرقام الأشخاص المختلفين. اختر «تمييز الاسم» أو «دمج يدوي» بعد التأكد.',
      reasonEn: 'Same/similar name with DIFFERENT phone numbers — automatic merge is strictly blocked to prevent mixing different people.',
      suggestedDifferentiatedNames,
    });
  }

  return {
    summary: {
      totalContacts: contacts.length,
      safeNumberMergeGroupsCount: safeNumberMergeGroups.length,
      safeDuplicateContactsCount: safeNumberMergeGroups.reduce((sum, g) => sum + (g.contacts.length - 1), 0),
      sameNameConflictsProtectedCount: sameNameConflictGroups.length,
      contactsWithIssuesCount: new Set(issues.map((i) => i.contactId)).size,
      ghostContactsCount: categoryCounts['ghost-no-phone'],
      categories: categoryCounts,
    },
    safeNumberMergeGroups,
    sameNameConflictGroups,
    issues,
    categorized,
  };
}

export function applyContactsCleanup(originalContacts, options = {}) {
  const cloned = structuredClone(originalContacts);
  const vcardBackup = exportVcard(cloned);
  const backupSnapshot = {
    snapshotId: `snap-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
    checksumSha256: crypto.createHash('sha256').update(vcardBackup, 'utf8').digest('hex'),
    originalCount: cloned.length,
    contacts: cloned,
    vcardBackup,
  };

  const audit = auditContacts(originalContacts);
  const organizeNames = options.organizeNames ?? true;
  const normalizePhones = options.normalizePhones ?? true;
  const approvedSafeIds = new Set(options.approveSafeMergeGroupIds ?? audit.safeNumberMergeGroups.map((g) => g.groupId));
  const working = new Map(originalContacts.map((c) => [c.id, structuredClone(c)]));

  let safeGroupsMerged = 0;
  let contactsMergedRemoved = 0;
  for (const group of audit.safeNumberMergeGroups) {
    if (!approvedSafeIds.has(group.groupId)) continue;
    const members = group.contacts.map((c) => working.get(c.id)).filter(Boolean);
    if (members.length < 2) continue;
    const { merged } = buildMergedContact(members, undefined, normalizePhones);
    for (const m of members) working.delete(m.id);
    working.set(merged.id, merged);
    safeGroupsMerged += 1;
    contactsMergedRemoved += members.length - 1;
  }

  const decisionsByGroup = new Map((options.conflictDecisions ?? []).map((d) => [d.groupId, d]));
  let conflictsProtectedFromFalseMerge = 0;
  let conflictsDifferentiated = 0;
  let conflictsManuallyMergedByUser = 0;

  for (const conflict of audit.sameNameConflictGroups) {
    const decision = decisionsByGroup.get(conflict.groupId);
    if (!decision || decision.action === 'keep-separate') {
      conflictsProtectedFromFalseMerge += 1;
      continue;
    }
    if (decision.action === 'differentiate') {
      conflictsProtectedFromFalseMerge += 1;
      conflictsDifferentiated += 1;
      for (const c of conflict.contacts) {
        const target = working.get(c.id);
        if (!target) continue;
        target.fullName = decision.customNames?.[c.id]?.trim() || conflict.suggestedDifferentiatedNames[c.id] || target.fullName;
      }
      continue;
    }
    if (decision.action === 'manual-merge') {
      const members = conflict.contacts.map((c) => working.get(c.id)).filter(Boolean);
      if (members.length < 2) continue;
      const { merged } = buildMergedContact(members, decision.mergedName, normalizePhones);
      for (const m of members) working.delete(m.id);
      working.set(merged.id, merged);
      conflictsManuallyMergedByUser += 1;
      contactsMergedRemoved += members.length - 1;
    }
  }

  let namesOrganized = 0;
  let phonesNormalized = 0;
  const finalContacts = [];
  for (const contact of working.values()) {
    if (organizeNames && contact.fullName) {
      const cleaned = cleanDisplayName(contact.fullName);
      if (cleaned.cleaned && cleaned.cleaned !== contact.fullName) {
        contact.fullName = cleaned.cleaned;
        namesOrganized += 1;
      }
    }
    if (normalizePhones && contact.phones?.length) {
      const deduped = [];
      const seen = new Set();
      for (const p of contact.phones) {
        const np = normalizePhoneNumber(p);
        const val = np.normalized || p.trim();
        if (!val) continue;
        if (np.wasReformatted) phonesNormalized += 1;
        if (!seen.has(val)) {
          seen.add(val);
          deduped.push(val);
        }
      }
      contact.phones = deduped;
    }
    finalContacts.push(contact);
  }
  finalContacts.sort((a, b) => a.fullName.localeCompare(b.fullName, 'ar'));

  return {
    backupSnapshot,
    contacts: finalContacts,
    vcardExport: exportVcard(finalContacts),
    csvExport: exportContactsCsv(finalContacts),
    stats: {
      beforeCount: originalContacts.length,
      afterCount: finalContacts.length,
      safeGroupsMerged,
      contactsMergedRemoved,
      conflictsProtectedFromFalseMerge,
      conflictsDifferentiated,
      conflictsManuallyMergedByUser,
      namesOrganized,
      phonesNormalized,
    },
  };
}

const EXPECTED_PERMISSIONS_BY_CATEGORY = {
  flashlight: new Set(['CAMERA']),
  calculator: new Set([]),
  wallpaper: new Set(['READ_STORAGE']),
  game: new Set(['NOTIFICATIONS']),
  utility: new Set(['READ_STORAGE', 'NOTIFICATIONS']),
  social: new Set(['CAMERA', 'MICROPHONE', 'READ_CONTACTS', 'READ_STORAGE', 'NOTIFICATIONS']),
  banking: new Set(['CAMERA', 'NOTIFICATIONS']),
  navigation: new Set(['ACCESS_BACKGROUND_LOCATION', 'NOTIFICATIONS']),
};

const PERMISSION_WEIGHTS = {
  READ_SMS: { weight: 35, severity: 'critical', labelAr: 'قراءة رسائل SMS (خطر سرقة رموز التحقق OTP)' },
  CALL_LOG: { weight: 30, severity: 'critical', labelAr: 'قراءة سجل المكالمات' },
  ACCESS_BACKGROUND_LOCATION: { weight: 28, severity: 'high', labelAr: 'تتبّع الموقع الجغرافي بالخلفية' },
  MICROPHONE: { weight: 25, severity: 'high', labelAr: 'الوصول للميكروفون والتسجيل الصوتي' },
  READ_CONTACTS: { weight: 22, severity: 'high', labelAr: 'قراءة جهات الاتصال بالكامل' },
  SYSTEM_ALERT_WINDOW: { weight: 22, severity: 'high', labelAr: 'الظهور فوق التطبيقات الأخرى (خطر التصيّد)' },
  CAMERA: { weight: 18, severity: 'warning', labelAr: 'الوصول إلى الكاميرا' },
  READ_STORAGE: { weight: 12, severity: 'warning', labelAr: 'قراءة ملفات التخزين' },
  NOTIFICATIONS: { weight: 4, severity: 'warning', labelAr: 'الإشعارات' },
};

export function auditAppPermissions(appName, category, grantedPermissions = []) {
  if (!appName || !EXPECTED_PERMISSIONS_BY_CATEGORY[category]) {
    throw new DomainError('Valid appName and category are required', 400);
  }
  const allowed = EXPECTED_PERMISSIONS_BY_CATEGORY[category];
  const findings = [];
  let rawScore = 0;
  for (const perm of Array.from(new Set(grantedPermissions))) {
    if (allowed.has(perm)) continue;
    const meta = PERMISSION_WEIGHTS[perm];
    if (!meta) continue;
    rawScore += meta.weight;
    findings.push({
      permission: perm,
      severity: meta.severity,
      reasonAr: `تطبيق من فئة «${category}» يطلب صلاحية غير مبررة: ${meta.labelAr}.`,
      reasonEn: `App in category "${category}" requests unjustified permission: ${perm}.`,
    });
  }
  const riskScore = Math.min(100, rawScore);
  const riskLevel = riskScore >= 60 ? 'critical' : riskScore >= 35 ? 'high' : riskScore >= 15 ? 'moderate' : 'low';
  const summaryAr = findings.length === 0
    ? `صلاحيات «${appName}» متوافقة مع وظيفته دون أذونات مبالغ فيها.`
    : `تم رصد ${findings.length} صلاحية غير مبررة في «${appName}» بدرجة خطورة ${riskScore}/100.`;
  return { appName, category, riskScore, riskLevel, unjustifiedFindings: findings, summaryAr };
}

function parseClockMinutes(hhmm) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm ?? '').trim());
  if (!m) throw new DomainError(`Invalid 24-hour time format "${hhmm}". Expected HH:MM.`, 400);
  return Number(m[1]) * 60 + Number(m[2]);
}

function resolveZonedClockParts(date, rawTimeZone) {
  const candidate = typeof rawTimeZone === 'string' && rawTimeZone.trim() ? rawTimeZone.trim() : 'Asia/Riyadh';
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: candidate,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Riyadh',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  const partMap = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  const weekday = partMap.weekday;
  const rawHour = Number(partMap.hour);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(partMap.minute);
  return {
    isWeekend: weekday === 'Fri' || weekday === 'Sat',
    nowMinutes: hour * 60 + minute,
  };
}

export function evaluateDeviceLock(policy, usageMinutesToday = 0, nowIsoInput = null) {
  if (!policy || typeof policy !== 'object') throw new DomainError('policy is required', 400);
  const nowDate = nowIsoInput ? new Date(nowIsoInput) : new Date();
  if (Number.isNaN(nowDate.getTime())) throw new DomainError('Invalid nowIso timestamp', 400);
  const emergencyAllowed = Array.isArray(policy.emergencyAllowlist) ? policy.emergencyAllowlist : ['SOS', 'ولي الأمر', '911', '999', '997'];
  const bonus = Math.max(0, Number(policy.bonusMinutesGrantedToday) || 0);
  const limitMin = Math.max(1, Number(policy.dailyUsageLimitMinutes) || 420);
  const usedMin = Math.max(0, Number(usageMinutesToday) || 0);

  if (policy.manualLockActive) {
    return {
      isLocked: true,
      reasonCode: 'MANUAL_PARENT_LOCK',
      reasonAr: policy.manualLockReason?.trim() || 'تم قفل الجهاز فوريًا من ولي الأمر.',
      reasonEn: policy.manualLockReason?.trim() || 'Device locked immediately by parent.',
      minutesRemainingToday: policy.dailyUsageLimitEnabled ? Math.max(0, limitMin + bonus - usedMin) : null,
      activeWarningMinutes: null,
      nextUnlockHint: 'يُفتح بموافقة ولي الأمر',
      emergencyAllowed,
    };
  }

  const { isWeekend, nowMinutes } = resolveZonedClockParts(nowDate, policy.timezone || 'Asia/Riyadh');
  const curfew = isWeekend ? policy.weekendCurfew : policy.weekdayCurfew;

  if (curfew?.enabled) {
    const start = parseClockMinutes(curfew.lockAtTime);
    const end = parseClockMinutes(curfew.unlockAtTime);
    const inside = start < end ? (nowMinutes >= start && nowMinutes < end) : (start !== end && (nowMinutes >= start || nowMinutes < end));
    if (inside) {
      return {
        isLocked: true,
        reasonCode: 'SCHEDULED_CLOCK_CURFEW',
        reasonAr: `الجهاز مقفل حسب الجدول (${curfew.labelAr || 'الجدول'}: من ${curfew.lockAtTime} حتى ${curfew.unlockAtTime}).`,
        reasonEn: `Device locked by scheduled curfew (${curfew.lockAtTime} to ${curfew.unlockAtTime}).`,
        minutesRemainingToday: policy.dailyUsageLimitEnabled ? Math.max(0, limitMin + bonus - usedMin) : null,
        activeWarningMinutes: null,
        nextUnlockHint: curfew.unlockAtTime,
        emergencyAllowed,
      };
    }
  }

  let remaining = null;
  if (policy.dailyUsageLimitEnabled) {
    remaining = Math.max(0, limitMin + bonus - usedMin);
    if (remaining <= 0) {
      return {
        isLocked: true,
        reasonCode: 'DAILY_DURATION_EXHAUSTED',
        reasonAr: 'انتهت مدة التشغيل المحددة لليوم وتم إقفال الجهاز تلقائيًا.',
        reasonEn: 'Daily operating time limit reached; device auto-locked.',
        minutesRemainingToday: 0,
        activeWarningMinutes: null,
        nextUnlockHint: '00:00',
        emergencyAllowed,
      };
    }
  }

  return {
    isLocked: false,
    reasonCode: 'UNLOCKED',
    reasonAr: 'الجهاز مفتوح ضمن الوقت المسموح.',
    reasonEn: 'Device is unlocked within allowed schedule.',
    minutesRemainingToday: remaining,
    activeWarningMinutes: null,
    nextUnlockHint: curfew?.enabled ? curfew.lockAtTime : null,
    emergencyAllowed,
  };
}

export function evaluateSafeSearch({ queryOrUrl, blockedDomains = ['bet365.com', '1xbet.com', 'pornhub.com'], alertKeywords = ['قمار', 'مراهنات', 'اختراق حساب', 'gambling', 'hack password'] }) {
  const clean = String(queryOrUrl ?? '').trim();
  if (!clean) throw new DomainError('queryOrUrl is required', 400);
  const lower = clean.toLowerCase();
  const dom = blockedDomains.find((d) => lower.includes(String(d).toLowerCase()));
  if (dom) return { queryOrUrl: clean, decision: 'blocked', matchedRule: `domain:${dom}` };
  const kw = alertKeywords.find((k) => lower.includes(String(k).toLowerCase()));
  if (kw) return { queryOrUrl: clean, decision: 'flagged', matchedRule: `keyword:${kw}` };
  return { queryOrUrl: clean, decision: 'allowed', matchedRule: null };
}

export function evaluateGeofence({ latitude, longitude, batteryPercent = 100, safeZones = [] }) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new DomainError('Valid latitude and longitude are required', 400);
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  let matched = null;
  for (const z of safeZones) {
    const dLat = toRad(z.latitude - lat);
    const dLon = toRad(z.longitude - lon);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat)) * Math.cos(toRad(z.latitude)) * Math.sin(dLon / 2) ** 2;
    const dist = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    if (dist <= Number(z.radiusMeters || 250)) {
      matched = { ...z, distanceMeters: dist };
      break;
    }
  }
  const hasValidBattery =
    batteryPercent !== null &&
    batteryPercent !== undefined &&
    batteryPercent !== '' &&
    typeof batteryPercent !== 'boolean' &&
    Number.isFinite(Number(batteryPercent));
  const bat = hasValidBattery ? Math.max(0, Math.min(100, Math.round(Number(batteryPercent)))) : 100;
  return {
    insideSafeZoneId: matched?.id ?? null,
    insideSafeZoneName: matched?.name ?? null,
    batteryPercent: bat,
    lowBatteryAwayAlert: bat <= 15 && matched?.type !== 'home',
  };
}

export function detectUnknownChildContacts({ childContacts = [], approvedParentPhones = [] }) {
  const approvedSet = new Set(approvedParentPhones.map((p) => normalizePhoneNumber(p).normalized).filter(Boolean));
  const unknownContacts = [];
  for (const c of childContacts) {
    for (const rawPhone of c.phones || []) {
      const np = normalizePhoneNumber(rawPhone);
      if (!np.normalized || np.isServiceNumber) continue;
      if (!approvedSet.has(np.normalized)) {
        unknownContacts.push({ name: c.fullName || 'بدون اسم', rawPhone, normalizedPhone: np.normalized });
      }
    }
  }
  return { totalChecked: childContacts.length, unknownContacts };
}

export const PLATFORM_CAPABILITY_MATRIX = Object.freeze([
  { platform: 'android', labelAr: 'أندرويد (Android)', labelEn: 'Android', ramTelemetry: 'real-os', contactsZeroFalseMerge: true, storageDuplicateScan: true },
  { platform: 'ios', labelAr: 'آيفون / آيباد (iOS)', labelEn: 'iPhone / iPad (iOS)', ramTelemetry: 'app-scoped', contactsZeroFalseMerge: true, storageDuplicateScan: true },
  { platform: 'windows', labelAr: 'ويندوز / لابتوب (Windows)', labelEn: 'Windows Desktop', ramTelemetry: 'real-os', contactsZeroFalseMerge: true, storageDuplicateScan: true },
  { platform: 'web', labelAr: 'تطبيق الويب (PWA)', labelEn: 'Web / PWA', ramTelemetry: 'unavailable-in-browser', contactsZeroFalseMerge: true, storageDuplicateScan: true },
]);

export async function runCleanHygieneOperation(operation, payload = {}) {
  switch (operation) {
    case 'contactsAudit': {
      const contacts = extractContacts(payload);
      return { contacts, report: auditContacts(contacts) };
    }
    case 'contactsApply': {
      const contacts = extractContacts(payload);
      return applyContactsCleanup(contacts, payload.options ?? {});
    }
    case 'privacyAuditApp':
      return auditAppPermissions(String(payload.appName ?? '').trim(), payload.category, payload.permissions ?? []);
    case 'familyLockEvaluate':
      return evaluateDeviceLock(payload.policy, payload.usageMinutesToday, payload.nowIso);
    case 'familySafeSearch':
      return evaluateSafeSearch(payload);
    case 'familyGeofenceEvaluate':
      return evaluateGeofence(payload);
    case 'familyUnknownContacts':
      return detectUnknownChildContacts(payload);
    case 'platformCapabilities':
      return { platforms: PLATFORM_CAPABILITY_MATRIX };
    default:
      throw new DomainError(`Unsupported Clean/Hygiene operation: ${operation}`, 400);
  }
}
