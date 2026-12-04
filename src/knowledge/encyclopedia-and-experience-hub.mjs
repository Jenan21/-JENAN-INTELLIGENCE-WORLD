/**
 * JENAN SECRET INTELLIGENCE WORLD — Multi-Domain Scientific Encyclopedia,
 * Governed Discovery, Fail-Closed Scanner/OCR Intake & Robot Experience Broadcast Hub.
 *
 * Delivers:
 *   1. Extensible Multi-Domain Scientific Encyclopedia (`encyclopedia_domains`,
 *      `encyclopedia_articles`, `encyclopedia_bundles`) covering programming,
 *      philosophy, languages, design, marketing, business, finance, trading,
 *      law, cybersecurity, sciences/engineering, sales — plus unlimited dynamic domains.
 *   2. Shared Robot Experience Broadcast & New-Robot Inheritance Hub
 *      (`robot_experience_broadcasts`, `robot_experience_inheritances`):
 *      every robot broadcasts its field-tested experiences & acquired skills,
 *      independently verified, so every newly manufactured robot in that domain
 *      automatically inherits vetted collective wisdom with full provenance!
 *   3. Governed Knowledge Discovery (`discoverKnowledgeResources`) ported from
 *      `jenanbiz1-git/services/data-center/discovery.ts` (never leaks hidden/unapproved entries).
 *   4. Fail-Closed ClamAV File Scanner & Local OCR Intake Adapters ported from
 *      `jenanbiz1-git/services/data-center/{scanner,ocr}.ts` (reports `UNAVAILABLE`
 *      when external scanner/OCR runtime is not configured — ZERO fabrication!).
 *
 * Constitutional Invariants:
 *   - `ensureEncyclopediaAndExperienceSchema(db)` creates ONLY tables/indexes — ZERO auto rows.
 *   - Independent reviewer separation (author cannot approve own article or broadcast).
 *   - Zero customer PII (`assertSovereignSanitizedPayload` + `detectSensitiveIdentifiers`).
 *   - AES-256-GCM at-rest sealing via `sealTextField`/`openTextField` when `JENAN_ENCRYPTION=on`.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createConnection } from 'node:net';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { openJsonField, openTextField, sealJsonField, sealTextField } from '../security/record-cipher.mjs';
import { detectSensitiveIdentifiers } from './reference-classifier.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_enc_${++spSeq}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const out = fn();
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return out;
  } catch (err) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw err;
  }
}

export const MASTER_ENCYCLOPEDIA_DOMAINS = Object.freeze([
  Object.freeze({
    domainKey: 'programming-software-ai',
    titleAr: 'البرمجة وهندسة البرمجيات والذكاء الاصطناعي',
    titleEn: 'Programming, Software Engineering & Artificial Intelligence',
    category: 'TECHNOLOGY',
    subdisciplines: ['algorithms', 'distributed-systems', 'full-stack', 'databases', 'compilers', 'ai-ml', 'devops', 'testing'],
    descriptionAr: 'موسوعة شاملة لهندسة البرمجيات وهياكل البيانات والخوارزميات والأنظمة الموزعة والذكاء الاصطناعي وجودة الكود.',
  }),
  Object.freeze({
    domainKey: 'philosophy-logic-humanities',
    titleAr: 'الفلسفة والمنطق والمنهج العلمي والأخلاقيات',
    titleEn: 'Philosophy, Formal Logic, Epistemology & Ethics',
    category: 'HUMANITIES',
    subdisciplines: ['formal-logic', 'epistemology', 'ethics', 'critical-thinking', 'systems-philosophy', 'decision-theory', 'history-of-ideas'],
    descriptionAr: 'موسوعة الفلسفة التحليلية والمنطق الصوري ونظرية المعرفة وأخلاقيات التقنية والتفكير النقدي والمنهجي.',
  }),
  Object.freeze({
    domainKey: 'languages-linguistics',
    titleAr: 'اللغات واللسانيات والترجمة والبلاغة',
    titleEn: 'Languages, Linguistics, Translation & Rhetoric',
    category: 'LANGUAGES',
    subdisciplines: ['arabic-rhetoric', 'english-business', 'multilingual-translation', 'technical-writing', 'semantics', 'localization'],
    descriptionAr: 'موسوعة اللغات الطبيعية والبلاغة العربية والكتابة الاحترافية والترجمة التخصصية والتعريب الدقيق.',
  }),
  Object.freeze({
    domainKey: 'design-creative-ux',
    titleAr: 'التصميم الإبداعي والهوية البصرية وتجربة المستخدم والطباعة',
    titleEn: 'Creative Design, Visual Identity, UX/UI & Print Production',
    category: 'CREATIVE',
    subdisciplines: ['brand-identity', 'typography', 'ui-ux', 'print-prepress-300dpi', 'motion-design', 'industrial-design', 'architecture'],
    descriptionAr: 'موسوعة التصميم الجرافيكي والهويات التجارية والتايبوجرافي والطباعة التجارية وتجربة المستخدم.',
  }),
  Object.freeze({
    domainKey: 'marketing-advertising',
    titleAr: 'التسويق والإعلان والنمو والاتصال الجماهيري',
    titleEn: 'Marketing, Advertising, Growth & Mass Communication',
    category: 'MARKETING',
    subdisciplines: ['brand-strategy', 'copywriting', 'performance-media', 'seo-sem', 'social-media', 'cro', 'consumer-psychology'],
    descriptionAr: 'موسوعة التسويق الاستراتيجي والكتابة الإعلانية وشراء الوسائط وتحسين التحويل وسلوك المستهلك.',
  }),
  Object.freeze({
    domainKey: 'business-management',
    titleAr: 'إدارة الأعمال والاستراتيجية والعمليات والموارد البشرية',
    titleEn: 'Business Administration, Strategy, Operations & Organizational Leadership',
    category: 'BUSINESS',
    subdisciplines: ['corporate-strategy', 'feasibility-studies', 'operations-supply-chain', 'project-management', 'hr-org-design', 'governance'],
    descriptionAr: 'موسوعة إدارة المنشآت ودراسات الجدوى والاستراتيجية المؤسسية وسلاسل الإمداد والكفاءة التشغيلية.',
  }),
  Object.freeze({
    domainKey: 'finance-accounting',
    titleAr: 'المال والمحاسبة والتمويل والتدقيق والضرائب',
    titleEn: 'Finance, Accounting, Corporate Valuation, Audit & Taxation',
    category: 'FINANCE',
    subdisciplines: ['ifrs-accounting', 'financial-modeling', 'valuation', 'treasury-cashflow', 'internal-audit', 'zakat-tax-compliance'],
    descriptionAr: 'موسوعة المعايير المحاسبية والتحليل المالي والتدفقات النقدية والتقييم المالي والامتثال الزكوي والضريبي.',
  }),
  Object.freeze({
    domainKey: 'trading-markets',
    titleAr: 'التداول والأسواق المالية والأصول الرقمية وإدارة المخاطر',
    titleEn: 'Trading, Capital Markets, Digital Assets & Quantitative Risk',
    category: 'TRADING',
    subdisciplines: ['market-microstructure', 'equities-analysis', 'quantitative-risk', 'portfolio-theory', 'commodities-fx', 'digital-assets-compliance'],
    descriptionAr: 'موسوعة أسواق المال وبنية السيولة والتحليل الكمي وإدارة مخاطر المحافظ والامتثال المالي.',
  }),
  Object.freeze({
    domainKey: 'sales-negotiation',
    titleAr: 'المبيعات والتفاوض وتطوير الأعمال وإدارة الحسابات',
    titleEn: 'Sales Engineering, Negotiation, Pricing & Commercial Growth',
    category: 'SALES',
    subdisciplines: ['consultative-selling', 'pricing-margins', 'enterprise-negotiation', 'funnel-analytics', 'account-expansion'],
    descriptionAr: 'موسوعة المبيعات الاستشارية وهندسة التسعير وإدارة قمع التحويل والتفاوض التجاري.',
  }),
  Object.freeze({
    domainKey: 'law-governance-compliance',
    titleAr: 'القانون والحوكمة والامتثال التنظيمي وحماية البيانات',
    titleEn: 'Law, Corporate Governance, Regulatory Compliance & Data Protection',
    category: 'LAW',
    subdisciplines: ['commercial-law', 'contracts', 'ip-rights', 'data-privacy-pdpl', 'corporate-governance'],
    descriptionAr: 'موسوعة العقود التجارية والأنظمة واللوائح وحقوق الملكية الفكرية وحماية البيانات الشخصية.',
  }),
  Object.freeze({
    domainKey: 'cybersecurity-defense',
    titleAr: 'الأمن السيبراني والوعي الدفاعي والتشفير والهندسة العكسية الآمنة',
    titleEn: 'Cybersecurity, Defensive Threat Awareness, Cryptography & AppSec',
    category: 'SECURITY',
    subdisciplines: ['applied-cryptography', 'appsec', 'threat-modeling', 'incident-response', 'zero-trust', 'forensics'],
    descriptionAr: 'موسوعة الأمن السيبراني الدفاعي والتشفير التطبيقي ونمذجة التهديدات والاستجابة للحوادث.',
  }),
  Object.freeze({
    domainKey: 'sciences-math-engineering',
    titleAr: 'العلوم الطبيعية والرياضيات والهندسة والذكاء المكاني',
    titleEn: 'Natural Sciences, Mathematics, Engineering & Spatial Intelligence',
    category: 'SCIENCE',
    subdisciplines: ['applied-mathematics', 'statistics', 'gis-spatial-analysis', 'physics-materials', 'energy-systems', 'logistics-optimization'],
    descriptionAr: 'موسوعة الرياضيات التطبيقية والإحصاء والذكاء المكاني والخرائط والهندسة والعلوم الطبيعية.',
  }),
]);

function requireRole(actor, roles) {
  if (!actor || !roles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Knowledge & Experience Hub authorization required', 403);
  }
}

function cleanText(val, key, max = 300) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

function cleanKey(val, key) {
  const s = cleanText(val, key, 100).toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,99}$/.test(s)) {
    throw new DomainError(`Invalid slug key for ${key}`, 400);
  }
  return s;
}

function sha256Text(val) {
  return createHash('sha256').update(String(val)).digest('hex');
}

export function ensureEncyclopediaAndExperienceSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS encyclopedia_domains (
      domain_key TEXT PRIMARY KEY,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      category TEXT NOT NULL,
      subdisciplines_json TEXT NOT NULL DEFAULT '[]',
      description_ar TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','ARCHIVED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS encyclopedia_articles (
      id TEXT PRIMARY KEY,
      domain_key TEXT NOT NULL REFERENCES encyclopedia_domains(domain_key),
      subdiscipline TEXT,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      source_ref TEXT NOT NULL,
      geography_codes_json TEXT NOT NULL DEFAULT '[]',
      effective_from TEXT,
      expires_at TEXT,
      content_checksum TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','APPROVED','REJECTED','ARCHIVED')),
      author_id TEXT NOT NULL,
      reviewer_id TEXT,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_encyclopedia_articles_domain ON encyclopedia_articles(domain_key, status);

    CREATE VIRTUAL TABLE IF NOT EXISTS encyclopedia_articles_fts USING fts5(
      article_id UNINDEXED,
      domain_key,
      subdiscipline,
      title,
      summary,
      tags,
      tokenize='unicode61'
    );

    CREATE TABLE IF NOT EXISTS encyclopedia_bundles (
      id TEXT PRIMARY KEY,
      specialization TEXT NOT NULL,
      domain_keys_json TEXT NOT NULL,
      article_ids_json TEXT NOT NULL,
      broadcast_ids_json TEXT NOT NULL,
      bundle_checksum TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS robot_experience_broadcasts (
      id TEXT PRIMARY KEY,
      source_robot_id TEXT NOT NULL,
      source_world TEXT NOT NULL DEFAULT 'intelligence',
      domain_key TEXT NOT NULL REFERENCES encyclopedia_domains(domain_key),
      specialization TEXT NOT NULL,
      title TEXT NOT NULL,
      experience_summary TEXT NOT NULL,
      acquired_skills_json TEXT NOT NULL DEFAULT '[]',
      lessons_learned_json TEXT NOT NULL DEFAULT '[]',
      pitfalls_avoided_json TEXT NOT NULL DEFAULT '[]',
      evidence_refs_json TEXT NOT NULL DEFAULT '[]',
      confidence_score INTEGER NOT NULL DEFAULT 80 CHECK(confidence_score BETWEEN 0 AND 100),
      impact_level TEXT NOT NULL DEFAULT 'HIGH' CHECK(impact_level IN ('LOW','MEDIUM','HIGH','CRITICAL')),
      content_checksum TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK(status IN ('PENDING_REVIEW','PUBLISHED','REJECTED','ARCHIVED')),
      inheritance_count INTEGER NOT NULL DEFAULT 0,
      submitted_by TEXT NOT NULL,
      reviewer_id TEXT,
      review_notes TEXT,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_experience_broadcasts_domain ON robot_experience_broadcasts(domain_key, specialization, status);

    CREATE TABLE IF NOT EXISTS robot_experience_inheritances (
      id TEXT PRIMARY KEY,
      broadcast_id TEXT NOT NULL REFERENCES robot_experience_broadcasts(id),
      target_robot_id TEXT NOT NULL,
      domain_key TEXT NOT NULL,
      specialization TEXT NOT NULL,
      inherited_skills_json TEXT NOT NULL DEFAULT '[]',
      granted_by TEXT NOT NULL,
      inherited_at TEXT NOT NULL,
      UNIQUE(broadcast_id, target_robot_id)
    );
    CREATE INDEX IF NOT EXISTS idx_experience_inherit_robot ON robot_experience_inheritances(target_robot_id, domain_key);

    CREATE TABLE IF NOT EXISTS encyclopedia_hub_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function writeHubAudit(db, actorId, action, entityId, metadata = {}) {
  run(
    db,
    `INSERT INTO encyclopedia_hub_audit (id, actor_id, action, entity_id, metadata_json, created_at)
     VALUES (?,?,?,?,?,?)`,
    randomUUID(),
    actorId,
    action,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

/**
 * Registers ANY new encyclopedia domain dynamically (zero hardcoded limit!).
 */
export function registerEncyclopediaDomain(db, input, actor) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  assertSovereignSanitizedPayload(input, { context: 'encyclopedia.registerDomain' });

  const domainKey = cleanKey(input?.domainKey, 'domainKey');
  const titleAr = cleanText(input?.titleAr, 'titleAr', 220);
  const titleEn = cleanText(input?.titleEn || input?.titleAr, 'titleEn', 220);
  const category = cleanText(input?.category || 'GENERAL', 'category', 80).toUpperCase();
  const descriptionAr = cleanText(input?.descriptionAr || titleAr, 'descriptionAr', 2000);
  const subdisciplines = Array.isArray(input?.subdisciplines)
    ? [...new Set(input.subdisciplines.map((s) => cleanText(s, 'subdiscipline', 100).toLowerCase()))]
    : [];

  return transact(db, () => {
    const existing = get(db, 'SELECT * FROM encyclopedia_domains WHERE domain_key=?', domainKey);
    const ts = nowIso();
    if (existing) {
      if (input?.upsert !== true) {
        throw new DomainError(`Encyclopedia domain '${domainKey}' already exists`, 409);
      }
      run(
        db,
        `UPDATE encyclopedia_domains
         SET title_ar=?, title_en=?, category=?, subdisciplines_json=?, description_ar=?, status='ACTIVE', updated_at=?
         WHERE domain_key=?`,
        titleAr,
        titleEn,
        category,
        JSON.stringify(subdisciplines),
        descriptionAr,
        ts,
        domainKey,
      );
      writeHubAudit(db, actor.id, 'ENCYCLOPEDIA_DOMAIN_UPDATED', domainKey, { category, subdisciplines: subdisciplines.length });
    } else {
      run(
        db,
        `INSERT INTO encyclopedia_domains (
          domain_key, title_ar, title_en, category, subdisciplines_json, description_ar, status, created_by, created_at, updated_at
        ) VALUES (?,?,?,?,?,?,'ACTIVE',?,?,?)`,
        domainKey,
        titleAr,
        titleEn,
        category,
        JSON.stringify(subdisciplines),
        descriptionAr,
        actor.id,
        ts,
        ts,
      );
      writeHubAudit(db, actor.id, 'ENCYCLOPEDIA_DOMAIN_CREATED', domainKey, { category, subdisciplines: subdisciplines.length });
    }
    return formatDomainRow(get(db, 'SELECT * FROM encyclopedia_domains WHERE domain_key=?', domainKey));
  });
}

function formatDomainRow(r) {
  return Object.freeze({
    domainKey: r.domain_key,
    titleAr: r.title_ar,
    titleEn: r.title_en,
    category: r.category,
    subdisciplines: JSON.parse(r.subdisciplines_json),
    descriptionAr: r.description_ar,
    status: r.status,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });
}

/**
 * Explicitly seeds all 12 universal encyclopedia pillars (idempotent; never called automatically at schema init).
 */
export function seedMasterEncyclopediaDomains(db, actor) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(actor, ['SUPER_ADMIN']);
  return transact(db, () => {
    let created = 0;
    let updated = 0;
    for (const d of MASTER_ENCYCLOPEDIA_DOMAINS) {
      const existed = Boolean(get(db, 'SELECT 1 AS ok FROM encyclopedia_domains WHERE domain_key=?', d.domainKey));
      registerEncyclopediaDomain(db, { ...d, upsert: true }, actor);
      if (existed) updated += 1;
      else created += 1;
    }
    return Object.freeze({
      totalDomains: get(db, `SELECT COUNT(*) AS n FROM encyclopedia_domains WHERE status='ACTIVE'`).n,
      created,
      updated,
      domains: listEncyclopediaDomains(db),
    });
  });
}

export function listEncyclopediaDomains(db, { category = null, query = '' } = {}) {
  ensureEncyclopediaAndExperienceSchema(db);
  const q = String(query || '').trim().toLowerCase();
  const cat = category ? String(category).trim().toUpperCase() : null;
  return all(db, `SELECT * FROM encyclopedia_domains WHERE status='ACTIVE' ORDER BY category, domain_key`)
    .filter((r) => {
      if (cat && r.category !== cat) return false;
      if (q) {
        const hay = `${r.domain_key} ${r.title_ar} ${r.title_en} ${r.description_ar} ${r.subdisciplines_json}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map(formatDomainRow);
}

/**
 * Adds a scientific/reference encyclopedia article (starts as DRAFT; requires independent reviewer approval).
 */
export function publishEncyclopediaArticle(db, input, actor, { env = process.env } = {}) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(actor, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  assertSovereignSanitizedPayload(input, { context: 'encyclopedia.publishArticle' });

  const domainKey = cleanKey(input?.domainKey, 'domainKey');
  if (!get(db, `SELECT domain_key FROM encyclopedia_domains WHERE domain_key=? AND status='ACTIVE'`, domainKey)) {
    throw new DomainError(`Encyclopedia domain not found: ${domainKey}`, 404);
  }
  const title = cleanText(input?.title, 'title', 280);
  const summary = cleanText(input?.summary, 'summary', 2000);
  const content = cleanText(input?.content, 'content', 100_000);
  const screening = detectSensitiveIdentifiers(`${title}\n${summary}\n${content}`);
  if (screening.blocking.length > 0) {
    throw new DomainError(`Sensitive identifier blocked in encyclopedia article: ${screening.blocking.join(', ')}`, 422);
  }
  const sourceRef = cleanText(input?.sourceRef, 'sourceRef', 500);
  const subdiscipline = input?.subdiscipline ? cleanText(input.subdiscipline, 'subdiscipline', 100).toLowerCase() : null;
  const tags = Array.isArray(input?.tags)
    ? [...new Set(input.tags.map((t) => cleanText(t, 'tag', 80).toLowerCase()))]
    : [];
  const geographyCodes = Array.isArray(input?.geographyCodes)
    ? [...new Set(input.geographyCodes.map((g) => cleanText(g, 'geographyCode', 20).toUpperCase()))]
    : [];

  return transact(db, () => {
    const id = randomUUID();
    const ts = nowIso();
    const checksum = sha256Text(JSON.stringify({ domainKey, subdiscipline, title, summary, content, sourceRef }));
    const sealedContent = sealTextField(content, {
      world: 'shared',
      domain: 'encyclopedia-articles',
      rowId: id,
      field: 'content',
      env,
    });
    run(
      db,
      `INSERT INTO encyclopedia_articles (
        id, domain_key, subdiscipline, title, summary, content, tags_json, source_ref,
        geography_codes_json, effective_from, expires_at, content_checksum, status, author_id, created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?)`,
      id,
      domainKey,
      subdiscipline,
      title,
      summary,
      sealedContent,
      JSON.stringify(tags),
      sourceRef,
      JSON.stringify(geographyCodes),
      input?.effectiveFrom ?? null,
      input?.expiresAt ?? null,
      checksum,
      actor.id,
      ts,
    );
    writeHubAudit(db, actor.id, 'ENCYCLOPEDIA_ARTICLE_DRAFTED', id, { domainKey, subdiscipline, checksum });
    return Object.freeze({ id, domainKey, subdiscipline, title, status: 'DRAFT', contentChecksum: checksum, createdAt: ts });
  });
}

function upsertArticleFts(db, art) {
  run(db, 'DELETE FROM encyclopedia_articles_fts WHERE article_id=?', art.id);
  if (art.status !== 'APPROVED') return;
  const tagsText = (() => {
    try {
      const arr = JSON.parse(art.tags_json || '[]');
      return Array.isArray(arr) ? arr.join(' ') : '';
    } catch {
      return '';
    }
  })();
  run(
    db,
    `INSERT INTO encyclopedia_articles_fts (article_id, domain_key, subdiscipline, title, summary, tags)
     VALUES (?,?,?,?,?,?)`,
    art.id,
    art.domain_key,
    art.subdiscipline || '',
    art.title,
    art.summary,
    tagsText,
  );
}

function buildSafeFtsQuery(rawQuery) {
  const tokens = String(rawQuery || '')
    .trim()
    .replace(/["'`*():^~\\-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, 10);
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}

export function reviewEncyclopediaArticle(db, { articleId, decision }, reviewer) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(reviewer, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  if (!['APPROVED', 'REJECTED'].includes(decision)) {
    throw new DomainError("Review decision must be 'APPROVED' or 'REJECTED'", 400);
  }
  return transact(db, () => {
    const art = get(db, 'SELECT * FROM encyclopedia_articles WHERE id=?', cleanText(articleId, 'articleId', 140));
    if (!art) throw new DomainError('Encyclopedia article not found', 404);
    if (art.status !== 'DRAFT') throw new DomainError('Encyclopedia article already reviewed', 409);
    if (art.author_id === reviewer.id) {
      throw new DomainError('Independent reviewer required: author cannot approve own encyclopedia article', 403);
    }
    const ts = nowIso();
    run(db, `UPDATE encyclopedia_articles SET status=?, reviewer_id=?, reviewed_at=? WHERE id=?`, decision, reviewer.id, ts, art.id);
    const updated = get(db, 'SELECT * FROM encyclopedia_articles WHERE id=?', art.id);
    upsertArticleFts(db, updated);
    writeHubAudit(db, reviewer.id, `ENCYCLOPEDIA_ARTICLE_${decision}`, art.id, { domainKey: art.domain_key });
    return Object.freeze({ id: art.id, domainKey: art.domain_key, status: decision, reviewerId: reviewer.id, reviewedAt: ts });
  });
}

const FOUNDATIONAL_ENCYCLOPEDIA_ARTICLES = Object.freeze([
  Object.freeze({
    domainKey: 'programming-software-ai',
    subdiscipline: 'distributed-systems',
    title: 'هندسة العزل والتسامح مع الأعطال في الأنظمة السيادية الموزّعة',
    summary: 'مبادئ Bulkhead Isolation وCircuit Breakers والتدقيق المشفّر لمنع انهيار الخدمات المتسلسل.',
    content: 'تعتمد الأنظمة السيادية الحديثة على فصل أحواض التشغيل (Bulkheads) بحدود ذاكرة ومعالج وتخزين مستقلة مع قواطع دوائر (Circuit Breakers) وسجلات تدقيق متسلسلة بـ SHA-256.',
    tags: ['architecture', 'bulkhead', 'circuit-breaker', 'distributed-systems', 'software'],
    sourceRef: 'jenan:foundation:programming-software-ai:v1',
  }),
  Object.freeze({
    domainKey: 'philosophy-logic-humanities',
    subdiscipline: 'formal-logic',
    title: 'المنهج العلمي الاستدلالي وضبط الافتراضات بلا تلفيق',
    summary: 'قواعد التحقق المنطقي والفصل الصارم بين الدليل المثبت والافتراض الناقص في اتخاذ القرار.',
    content: 'يُلزم المنهج العلمي المنضبط بالإفصاح عن البيانات المفقودة (NEEDS_DATA) وتوثيق سلسلة الاستدلال قبل إصدار أي توصية، مع رفض أي رقم غير مستند إلى مصدر أو معادلة حتمية.',
    tags: ['logic', 'epistemology', 'verification', 'anti-fabrication', 'ethics'],
    sourceRef: 'jenan:foundation:philosophy-logic-humanities:v1',
  }),
  Object.freeze({
    domainKey: 'languages-linguistics',
    subdiscipline: 'arabic-rhetoric',
    title: 'معايير الكتابة العربية التنفيذية والتعريب الدقيق ثنائي اللغة',
    summary: 'ضوابط الصياغة العربية الفصحى المعاصرة وتوحيد المصطلحات التقنية والمالية في التقارير الرسمية.',
    content: 'تتطلب الوثائق التنفيذية العربية وضوح التراكيب، ودقة المصطلح المالي والقانوني، واتساق اتجاه RTL في الجداول والرسوم، مع الحفاظ على دقة الترجمة التقنية بين العربية والإنجليزية.',
    tags: ['arabic', 'localization', 'rtl', 'technical-writing', 'bilingual'],
    sourceRef: 'jenan:foundation:languages-linguistics:v1',
  }),
  Object.freeze({
    domainKey: 'design-creative-ux',
    subdiscipline: 'print-prepress-300dpi',
    title: 'معايير الهوية البصرية والإنتاج الطباعي الاحترافي بدقة 300 DPI',
    summary: 'ضبط الخطوط العربية المفتوحة والتباين البصري وهوامش القص والطباعة التجارية عالية الجودة.',
    content: 'يشترط الإنتاج الطباعي الاحترافي دقة 300 DPI وهوامش أمان واضحة، مع اختيار خطوط عربية متناسقة (مثل Alexandria وIBM Plex وAmiri) وتباين لوني يحقق سهولة القراءة على الشاشة والورق.',
    tags: ['design', 'typography', 'print', '300dpi', 'branding'],
    sourceRef: 'jenan:foundation:design-creative-ux:v1',
  }),
  Object.freeze({
    domainKey: 'marketing-advertising',
    subdiscipline: 'performance-media',
    title: 'هندسة الحملات الإعلانية وقياس العائد الحقيقي وتخصيص القنوات',
    summary: 'إطار بناء الرسالة الإعلانية (Hook / Angle / CTA) وتتبع UTM وقياس ROAS وCAC بدقة.',
    content: 'يرتكز التسويق الأدائي على اختبار زوايا إعلانية واضحة وربط كل حملة بمعرّفات UTM منضبطة وقياس تكلفة الاستحواذ CAC والعائد على الإنفاق الإعلاني ROAS دون مبالغة.',
    tags: ['marketing', 'roas', 'cac', 'utm', 'performance-media', 'advertising'],
    sourceRef: 'jenan:foundation:marketing-advertising:v1',
  }),
  Object.freeze({
    domainKey: 'business-management',
    subdiscipline: 'feasibility-studies',
    title: 'تحليل الجدوى الاقتصادية وتشخيص تسرب الأرباح في المنشآت',
    summary: 'منهجية تقييم صافي القيمة الحالية NPV ومعدل العائد الداخلي IRR وفترة الاسترداد ونقطة التعادل.',
    content: 'تقوم دراسة الجدوى الحتمية على حساب NPV وIRR وفترة الاسترداد ونقطة التعادل وتحليل الحساسية للتدفقات النقدية، مع كشف البيع بالخسارة وهدر التشغيل عبر بيانات فعلية موثّقة.',
    tags: ['feasibility', 'npv', 'irr', 'profit-leaks', 'operations', 'strategy'],
    sourceRef: 'jenan:foundation:business-management:v1',
  }),
  Object.freeze({
    domainKey: 'finance-accounting',
    subdiscipline: 'zakat-tax-compliance',
    title: 'الدقة المالية بـ Decimal والتحليل المحاسبي والامتثال الضريبي والزكوي',
    summary: 'استخدام الحسابات العشرية الدقيقة لمنع أخطاء الفاصلة العائمة والالتزام بمعايير الفوترة الإلكترونية.',
    content: 'يُمنع استخدام الفاصلة العائمة الثنائية في التسويات المالية وتُعتمد الدقة العشرية الثابتة (34 خانة) لحساب ضريبة القيمة المضافة 15% والزكاة 2.5% والهوامش والتدفقات النقدية.',
    tags: ['finance', 'accounting', 'vat', 'zatca', 'zakat', 'decimal'],
    sourceRef: 'jenan:foundation:finance-accounting:v1',
  }),
  Object.freeze({
    domainKey: 'trading-markets',
    subdiscipline: 'quantitative-risk',
    title: 'إدارة المخاطر الكمية والانضباط التداولي في المحاكاة الورقية',
    summary: 'ضوابط حجم المركز ووقف الخسارة ونسبة العائد للمخاطرة وفصل المحاكاة الورقية عن التنفيذ الحي.',
    content: 'تُقيّم أي استراتيجية كمية بحد أقصى للمخاطرة في الصفقة الواحدة ومقياس السحب الأقصى (Max Drawdown) مع حظر تام للتنفيذ الحي قبل الاعتماد التنظيمي الكامل.',
    tags: ['trading', 'risk-management', 'drawdown', 'paper-trading', 'quant'],
    sourceRef: 'jenan:foundation:trading-markets:v1',
  }),
  Object.freeze({
    domainKey: 'sales-negotiation',
    subdiscipline: 'pricing-margins',
    title: 'هندسة التسعير وإدارة قمع التحويل والتفاوض التجاري المنضبط',
    summary: 'تحويل متطلبات المنشآت إلى عروض قيمة دقيقة مع حماية هامش المساهمة ومنع الخصومات العشوائية.',
    content: 'يبدأ التفاوض التجاري المحترف بتحديد تكلفة التقديم وحد الهامش الأدنى، وربط كل مرحلة في قمع المبيعات بمؤشر تحويل قابل للقياس ومراجعة أسباب فقدان الفرص.',
    tags: ['sales', 'pricing', 'funnel', 'negotiation', 'margins'],
    sourceRef: 'jenan:foundation:sales-negotiation:v1',
  }),
  Object.freeze({
    domainKey: 'law-governance-compliance',
    subdiscipline: 'data-privacy-pdpl',
    title: 'حماية البيانات الشخصية (PDPL) والحوكمة التنظيمية وتقليل البيانات',
    summary: 'قواعد منع تسرب البيانات الشخصية PII وإلزام التنقيح المسبق قبل إرسال أي حمولة تحليلية.',
    content: 'يفرض مبدأ تقليل البيانات تنقيح المعرّفات الشخصية والمصرفية (الهوية، الجوال، البريد، IBAN) قبل أي معالجة تحليلية، مع توثيق صلاحيات الوصول وسجلات التدقيق غير القابلة للتلاعب.',
    tags: ['law', 'pdpl', 'privacy', 'zero-pii', 'governance', 'compliance'],
    sourceRef: 'jenan:foundation:law-governance-compliance:v1',
  }),
  Object.freeze({
    domainKey: 'cybersecurity-defense',
    subdiscipline: 'applied-cryptography',
    title: 'التشفير التطبيقي AES-256-GCM وتوقيع Ed25519 والدفاع بعمق',
    summary: 'حماية الأسرار بـ Envelope Encryption مع AAD سياقي وتدوير المفاتيح وعزل الامتيازات.',
    content: 'تُختم السجلات الحساسة بمظاريف AES-256-GCM مرتبطة بسياق الجدول والحقل (AAD) وتُوقّع الشهادات بـ Ed25519، مع فصل قواعد بيانات المناعة عن قواعد التطبيق وتدوير المفاتيح دون فقدان التحقق.',
    tags: ['security', 'aes-gcm', 'ed25519', 'zero-trust', 'cryptography', 'appsec'],
    sourceRef: 'jenan:foundation:cybersecurity-defense:v1',
  }),
  Object.freeze({
    domainKey: 'sciences-math-engineering',
    subdiscipline: 'gis-spatial-analysis',
    title: 'الذكاء المكاني ونطاقات الجذب Kontur H3 وتحليل المواقع التجارية',
    summary: 'حساب مسافات Haversine الدقيقة وتحليل الكثافة السكانية والمنافسة على شبكة H3 السداسية.',
    content: 'يجمع الذكاء المكاني بين حساب المسافات الحتمي بدقة 34 رقمًا وتحليل خلايا Kontur H3 السداسية لتقدير الكثافة السكانية وتشبع المنافسين قبل قرار افتتاح الفروع.',
    tags: ['gis', 'spatial', 'h3', 'kontur', 'haversine', 'catchment'],
    sourceRef: 'jenan:foundation:sciences-math-engineering:v1',
  }),
]);

/**
 * Explicitly seeds 12 vetted, zero-PII foundational reference articles (1 per master encyclopedia domain)
 * using dual maker-checker approval (`owner` drafts -> independent `reviewer` approves) & FTS5 indexing.
 * Idempotent: skips any domain that already has a foundational article (`source_ref` match).
 */
export function seedFoundationalEncyclopediaArticles(
  db,
  { owner, reviewer },
  { env = process.env } = {},
) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(owner, ['SUPER_ADMIN']);
  requireRole(reviewer, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER']);
  if (owner.id === reviewer.id) {
    throw new DomainError('Independent reviewer required to approve foundational encyclopedia articles', 403);
  }
  return transact(db, () => {
    seedMasterEncyclopediaDomains(db, owner);
    let created = 0;
    let skipped = 0;
    const articleIds = [];
    for (const spec of FOUNDATIONAL_ENCYCLOPEDIA_ARTICLES) {
      const existing = get(
        db,
        `SELECT id, status FROM encyclopedia_articles WHERE domain_key=? AND source_ref=?`,
        spec.domainKey,
        spec.sourceRef,
      );
      if (existing) {
        if (existing.status === 'APPROVED') {
          const full = get(db, 'SELECT * FROM encyclopedia_articles WHERE id=?', existing.id);
          upsertArticleFts(db, full);
        }
        skipped += 1;
        articleIds.push(existing.id);
        continue;
      }
      const drafted = publishEncyclopediaArticle(db, spec, owner, { env });
      reviewEncyclopediaArticle(db, { articleId: drafted.id, decision: 'APPROVED' }, reviewer);
      created += 1;
      articleIds.push(drafted.id);
    }
    return Object.freeze({
      totalDomainsCovered: FOUNDATIONAL_ENCYCLOPEDIA_ARTICLES.length,
      created,
      skipped,
      approvedArticlesTotal: get(db, `SELECT COUNT(*) AS n FROM encyclopedia_articles WHERE status='APPROVED'`).n,
      articleIds: Object.freeze(articleIds),
    });
  });
}

/**
 * Ported from `jenanbiz1-git/services/data-center/discovery.ts` and upgraded with SQLite FTS5 BM25:
 * Deterministic discovery of APPROVED in-force encyclopedia articles without ever revealing hidden/draft/expired entries.
 */
export function discoverKnowledgeResources(db, query = {}, { env = process.env } = {}) {
  ensureEncyclopediaAndExperienceSchema(db);
  const asOf = query?.asOf ? new Date(query.asOf) : new Date();
  if (!Number.isFinite(asOf.getTime())) throw new DomainError('Invalid asOf timestamp', 400);
  const asOfIso = asOf.toISOString();
  const limit = Math.max(1, Math.min(100, Number(query?.limit) || 20));
  const includeContent = query?.includeContent === true;

  const mapArticle = (r, rankScore = null) =>
    Object.freeze({
      id: r.id,
      domainKey: r.domain_key,
      subdiscipline: r.subdiscipline,
      title: r.title,
      summary: r.summary,
      ...(includeContent
        ? {
            content: openTextField(r.content, {
              world: 'shared',
              domain: 'encyclopedia-articles',
              rowId: r.id,
              field: 'content',
              env,
            }),
          }
        : {}),
      tags: JSON.parse(r.tags_json),
      sourceRef: r.source_ref,
      geographyCodes: JSON.parse(r.geography_codes_json),
      contentChecksum: r.content_checksum,
      reviewedAt: r.reviewed_at,
      ...(rankScore !== null ? { relevanceScore: Number(Math.abs(rankScore).toFixed(6)) } : {}),
    });

  if (Array.isArray(query?.articleIds) && query.articleIds.length > 0) {
    const requested = query.articleIds.slice(0, 50);
    const candidates = [];
    const unavailableIds = [];
    for (const aid of requested) {
      const r = get(db, `SELECT * FROM encyclopedia_articles WHERE id=? AND status='APPROVED'`, aid);
      const inForce = r && (!r.effective_from || r.effective_from <= asOfIso) && (!r.expires_at || r.expires_at > asOfIso);
      if (!inForce) unavailableIds.push(aid);
      else candidates.push(mapArticle(r));
    }
    return Object.freeze({
      mode: 'EXACT',
      policy: 'exact-version',
      asOf: asOfIso,
      status: unavailableIds.length === 0 ? 'FOUND' : 'NOT_AVAILABLE',
      candidates,
      unavailableIds,
    });
  }

  const domainKeys = Array.isArray(query?.domainKeys) ? query.domainKeys.map((d) => String(d).toLowerCase()) : [];
  const geoFilter = Array.isArray(query?.geographyCodes) ? query.geographyCodes.map((g) => String(g).toUpperCase()) : [];
  const search = String(query?.query || '').trim();
  const searchLower = search.toLowerCase();

  let searchEngine = 'indexed_scan';
  let rows = [];
  const ftsQuery = search ? buildSafeFtsQuery(search) : null;
  if (ftsQuery) {
    try {
      // Lazily ensure any pre-existing APPROVED rows (e.g., from legacy DBs) are present in FTS5
      const ftsCount = get(db, 'SELECT COUNT(*) AS n FROM encyclopedia_articles_fts')?.n ?? 0;
      const approvedCount = get(db, `SELECT COUNT(*) AS n FROM encyclopedia_articles WHERE status='APPROVED'`)?.n ?? 0;
      if (ftsCount < approvedCount) {
        const missing = all(db, `SELECT * FROM encyclopedia_articles WHERE status='APPROVED'`);
        for (const item of missing) upsertArticleFts(db, item);
      }
      const ftsRows = all(
        db,
        `SELECT a.*, bm25(encyclopedia_articles_fts) AS fts_rank
         FROM encyclopedia_articles_fts f
         JOIN encyclopedia_articles a ON a.id = f.article_id
         WHERE a.status='APPROVED' AND encyclopedia_articles_fts MATCH ?
         ORDER BY fts_rank ASC, a.reviewed_at DESC`,
        ftsQuery,
      );
      if (ftsRows.length > 0) {
        rows = ftsRows;
        searchEngine = 'sqlite_fts5_bm25';
      }
    } catch {
      rows = [];
    }
  }

  if (rows.length === 0) {
    rows = all(db, `SELECT * FROM encyclopedia_articles WHERE status='APPROVED' ORDER BY reviewed_at DESC, id ASC`);
    if (search) searchEngine = 'substring_fallback';
  }

  const matched = [];
  for (const r of rows) {
    if (domainKeys.length > 0 && !domainKeys.includes(r.domain_key)) continue;
    if (r.effective_from && r.effective_from > asOfIso) continue;
    if (r.expires_at && r.expires_at <= asOfIso) continue;
    if (geoFilter.length > 0) {
      const geos = JSON.parse(r.geography_codes_json);
      // Never turn "unknown coverage" into worldwide match!
      if (geos.length === 0 || !geoFilter.some((g) => geos.includes(g))) continue;
    }
    if (searchLower && searchEngine !== 'sqlite_fts5_bm25') {
      const hay = `${r.title} ${r.summary} ${r.tags_json} ${r.subdiscipline || ''} ${r.domain_key}`.toLowerCase();
      if (!hay.includes(searchLower)) continue;
    }
    matched.push(mapArticle(r, typeof r.fts_rank === 'number' ? r.fts_rank : null));
  }

  return Object.freeze({
    mode: 'BY_DOMAIN',
    policy: 'dc-version-selection-v1',
    searchEngine,
    asOf: asOfIso,
    status: matched.length > 0 ? 'FOUND' : 'NOT_AVAILABLE',
    totalMatched: matched.length,
    truncated: matched.length > limit,
    selected: matched[0] ?? null,
    candidates: matched.slice(0, limit),
  });
}

/**
 * Robot Experience Broadcast: ANY robot publishes its field-acquired experience,
 * reusable skills, lessons learned, and pitfalls avoided into the Shared Information Store.
 */
export function broadcastRobotExperience(db, input, actor, { env = process.env } = {}) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(actor, ['SUPER_ADMIN', 'ACADEMY_EVALUATOR', 'KNOWLEDGE_REVIEWER']);
  assertSovereignSanitizedPayload(input, { context: 'experience.broadcast' });

  const sourceRobotId = cleanText(input?.sourceRobotId, 'sourceRobotId', 140);
  const sourceWorld = cleanText(input?.sourceWorld || 'intelligence', 'sourceWorld', 70).toLowerCase();
  const domainKey = cleanKey(input?.domainKey, 'domainKey');
  if (!get(db, `SELECT domain_key FROM encyclopedia_domains WHERE domain_key=? AND status='ACTIVE'`, domainKey)) {
    throw new DomainError(`Encyclopedia domain not found for experience broadcast: ${domainKey}`, 404);
  }
  const specialization = cleanText(input?.specialization, 'specialization', 160);
  const title = cleanText(input?.title, 'title', 260);
  const experienceSummary = cleanText(input?.experienceSummary, 'experienceSummary', 50_000);
  const screening = detectSensitiveIdentifiers(`${title}\n${experienceSummary}`);
  if (screening.blocking.length > 0) {
    throw new DomainError(`Sensitive identifier blocked in experience broadcast: ${screening.blocking.join(', ')}`, 422);
  }

  const acquiredSkills = Array.isArray(input?.acquiredSkills)
    ? [...new Set(input.acquiredSkills.map((s) => cleanText(s, 'acquiredSkill', 140)))]
    : [];
  const lessonsLearned = Array.isArray(input?.lessonsLearned)
    ? input.lessonsLearned.map((l) => cleanText(l, 'lessonLearned', 1000))
    : [];
  const pitfallsAvoided = Array.isArray(input?.pitfallsAvoided)
    ? input.pitfallsAvoided.map((p) => cleanText(p, 'pitfallAvoided', 1000))
    : [];
  const evidenceRefs = Array.isArray(input?.evidenceRefs)
    ? input.evidenceRefs.map((e) => cleanText(e, 'evidenceRef', 500))
    : [];
  if (evidenceRefs.length === 0) {
    throw new DomainError('Experience broadcast requires at least one verifiable evidence reference', 400);
  }
  const confidenceScore = Number(input?.confidenceScore ?? 85);
  if (!Number.isInteger(confidenceScore) || confidenceScore < 0 || confidenceScore > 100) {
    throw new DomainError('confidenceScore must be integer 0..100', 400);
  }
  const impactLevel = String(input?.impactLevel || 'HIGH').toUpperCase();
  if (!['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(impactLevel)) {
    throw new DomainError(`Invalid impactLevel: ${impactLevel}`, 400);
  }

  return transact(db, () => {
    const id = randomUUID();
    const ts = nowIso();
    const checksum = sha256Text(
      JSON.stringify({ sourceRobotId, domainKey, specialization, title, experienceSummary, acquiredSkills, lessonsLearned }),
    );
    const sealedSummary = sealTextField(experienceSummary, {
      world: 'shared',
      domain: 'experience-broadcasts',
      rowId: id,
      field: 'experience_summary',
      env,
    });
    const sealedLessons = sealJsonField({ lessonsLearned, pitfallsAvoided }, {
      world: 'shared',
      domain: 'experience-broadcasts',
      rowId: id,
      field: 'lessons_learned_json',
      env,
    });

    run(
      db,
      `INSERT INTO robot_experience_broadcasts (
        id, source_robot_id, source_world, domain_key, specialization, title,
        experience_summary, acquired_skills_json, lessons_learned_json, pitfalls_avoided_json,
        evidence_refs_json, confidence_score, impact_level, content_checksum, status,
        submitted_by, created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PENDING_REVIEW',?,?)`,
      id,
      sourceRobotId,
      sourceWorld,
      domainKey,
      specialization,
      title,
      sealedSummary,
      JSON.stringify(acquiredSkills),
      sealedLessons,
      JSON.stringify(pitfallsAvoided),
      JSON.stringify(evidenceRefs),
      confidenceScore,
      impactLevel,
      checksum,
      actor.id,
      ts,
    );
    writeHubAudit(db, actor.id, 'EXPERIENCE_BROADCAST_SUBMITTED', id, {
      sourceRobotId,
      domainKey,
      specialization,
      skillsCount: acquiredSkills.length,
    });
    return Object.freeze({
      id,
      sourceRobotId,
      domainKey,
      specialization,
      title,
      acquiredSkills,
      confidenceScore,
      impactLevel,
      status: 'PENDING_REVIEW',
      contentChecksum: checksum,
      createdAt: ts,
    });
  });
}

/**
 * Independent maker-checker verification to publish a broadcast experience into the live pool.
 */
export function reviewExperienceBroadcast(db, { broadcastId, decision, reviewNotes = null }, reviewer) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(reviewer, ['SUPER_ADMIN', 'KNOWLEDGE_REVIEWER', 'ACADEMY_REVIEWER']);
  if (!['PUBLISHED', 'REJECTED'].includes(decision)) {
    throw new DomainError("Review decision must be 'PUBLISHED' or 'REJECTED'", 400);
  }
  return transact(db, () => {
    const row = get(db, 'SELECT * FROM robot_experience_broadcasts WHERE id=?', cleanText(broadcastId, 'broadcastId', 140));
    if (!row) throw new DomainError('Experience broadcast not found', 404);
    if (row.status !== 'PENDING_REVIEW') throw new DomainError('Experience broadcast already reviewed', 409);
    if (row.submitted_by === reviewer.id) {
      throw new DomainError('Independent reviewer required: submitter cannot publish own broadcast', 403);
    }
    const ts = nowIso();
    run(
      db,
      `UPDATE robot_experience_broadcasts SET status=?, reviewer_id=?, review_notes=?, reviewed_at=? WHERE id=?`,
      decision,
      reviewer.id,
      reviewNotes ? String(reviewNotes).slice(0, 1000) : null,
      ts,
      row.id,
    );
    writeHubAudit(db, reviewer.id, `EXPERIENCE_BROADCAST_${decision}`, row.id, {
      domainKey: row.domain_key,
      specialization: row.specialization,
    });
    return Object.freeze({
      id: row.id,
      domainKey: row.domain_key,
      specialization: row.specialization,
      status: decision,
      reviewerId: reviewer.id,
      reviewedAt: ts,
    });
  });
}

function decodeBroadcastRow(r, env = process.env) {
  const summary = openTextField(r.experience_summary, {
    world: 'shared',
    domain: 'experience-broadcasts',
    rowId: r.id,
    field: 'experience_summary',
    env,
  });
  const lessonsBlock = openJsonField(r.lessons_learned_json, {
    world: 'shared',
    domain: 'experience-broadcasts',
    rowId: r.id,
    field: 'lessons_learned_json',
    env,
  });
  return Object.freeze({
    id: r.id,
    sourceRobotId: r.source_robot_id,
    sourceWorld: r.source_world,
    domainKey: r.domain_key,
    specialization: r.specialization,
    title: r.title,
    experienceSummary: summary,
    acquiredSkills: JSON.parse(r.acquired_skills_json),
    lessonsLearned: Array.isArray(lessonsBlock?.lessonsLearned) ? lessonsBlock.lessonsLearned : [],
    pitfallsAvoided: Array.isArray(lessonsBlock?.pitfallsAvoided)
      ? lessonsBlock.pitfallsAvoided
      : JSON.parse(r.pitfalls_avoided_json),
    evidenceRefs: JSON.parse(r.evidence_refs_json),
    confidenceScore: r.confidence_score,
    impactLevel: r.impact_level,
    inheritanceCount: r.inheritance_count,
    status: r.status,
    contentChecksum: r.content_checksum,
    reviewedAt: r.reviewed_at,
  });
}

export function queryPublishedDomainExperiences(db, { domainKeys = [], specialization = null, limit = 50 } = {}, { env = process.env } = {}) {
  ensureEncyclopediaAndExperienceSchema(db);
  const domains = Array.isArray(domainKeys) ? domainKeys.map((d) => String(d).toLowerCase()) : [];
  const spec = specialization ? String(specialization).trim().toLowerCase() : null;
  const max = Math.max(1, Math.min(200, Number(limit) || 50));

  const rows = all(
    db,
    `SELECT * FROM robot_experience_broadcasts WHERE status='PUBLISHED' ORDER BY confidence_score DESC, reviewed_at DESC`,
  );
  return rows
    .filter((r) => {
      if (domains.length > 0 && !domains.includes(r.domain_key)) return false;
      if (spec && r.specialization.toLowerCase() !== spec && !domains.includes(r.domain_key)) return false;
      return true;
    })
    .slice(0, max)
    .map((r) => decodeBroadcastRow(r, env));
}

/**
 * Automatically inherits ALL published experiences & skills from veteran robots in the same
 * domain/specialization for a newly produced or studying robot — recording full lineage!
 */
export function inheritDomainExperiencesForRobot(db, { targetRobotId, domainKeys = [], specializations = [], limit = 50 }, actor, { env = process.env } = {}) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(actor, ['SUPER_ADMIN', 'ACADEMY_EVALUATOR', 'ACADEMY_REVIEWER']);
  const robotId = cleanText(targetRobotId, 'targetRobotId', 140);
  const domains = [...new Set((Array.isArray(domainKeys) ? domainKeys : []).map((d) => String(d).trim().toLowerCase()).filter(Boolean))];
  const specs = [...new Set((Array.isArray(specializations) ? specializations : []).map((s) => String(s).trim().toLowerCase()).filter(Boolean))];
  if (domains.length === 0 && specs.length === 0) {
    throw new DomainError('Provide at least one domainKey or specialization for experience inheritance', 400);
  }
  const max = Math.max(1, Math.min(200, Number(limit) || 50));

  return transact(db, () => {
    const published = all(
      db,
      `SELECT * FROM robot_experience_broadcasts WHERE status='PUBLISHED' AND source_robot_id != ? ORDER BY confidence_score DESC, reviewed_at DESC`,
      robotId,
    );
    const matching = published
      .filter(
        (r) =>
          (domains.length > 0 && domains.includes(r.domain_key)) ||
          (specs.length > 0 && specs.includes(r.specialization.toLowerCase())),
      )
      .slice(0, max);

    const inheritedItems = [];
    const acquiredSkillSet = new Set();
    let newlyInheritedCount = 0;
    const ts = nowIso();

    for (const r of matching) {
      const decoded = decodeBroadcastRow(r, env);
      decoded.acquiredSkills.forEach((s) => acquiredSkillSet.add(s));
      const existing = get(
        db,
        'SELECT id FROM robot_experience_inheritances WHERE broadcast_id=? AND target_robot_id=?',
        r.id,
        robotId,
      );
      if (!existing) {
        run(
          db,
          `INSERT INTO robot_experience_inheritances (
            id, broadcast_id, target_robot_id, domain_key, specialization, inherited_skills_json, granted_by, inherited_at
          ) VALUES (?,?,?,?,?,?,?,?)`,
          randomUUID(),
          r.id,
          robotId,
          r.domain_key,
          r.specialization,
          JSON.stringify(decoded.acquiredSkills),
          actor.id,
          ts,
        );
        run(db, 'UPDATE robot_experience_broadcasts SET inheritance_count = inheritance_count + 1 WHERE id=?', r.id);
        newlyInheritedCount += 1;
      }
      inheritedItems.push(decoded);
    }

    // Update target robot's experience/skill counters if it exists in factory_robots
    if (newlyInheritedCount > 0) {
      try {
        const existsRobot = get(db, 'SELECT id, experience, skill FROM factory_robots WHERE id=?', robotId);
        if (existsRobot) {
          const nextExp = Math.min(100, existsRobot.experience + newlyInheritedCount * 5);
          const nextSkill = Math.min(100, existsRobot.skill + Math.min(20, acquiredSkillSet.size * 2));
          run(db, 'UPDATE factory_robots SET experience=?, skill=?, updated_at=? WHERE id=?', nextExp, nextSkill, ts, robotId);
        }
      } catch {
        // factory_robots optional in isolated unit tests
      }
    }

    writeHubAudit(db, actor.id, 'EXPERIENCE_INHERITED_BY_ROBOT', robotId, {
      domains,
      specs,
      totalInherited: inheritedItems.length,
      newlyInheritedCount,
      skillsInherited: acquiredSkillSet.size,
    });

    return Object.freeze({
      targetRobotId: robotId,
      domains,
      specializations: specs,
      totalInherited: inheritedItems.length,
      newlyInheritedCount,
      inheritedSkills: [...acquiredSkillSet].sort(),
      experiences: inheritedItems,
    });
  });
}

/**
 * Packages APPROVED Encyclopedia articles + PUBLISHED robot experiences for a specialty
 * into a verifiable study syllabus bundle ready to feed directly into the Academy!
 */
export function packageEncyclopediaBundleForAcademy(db, { domainKeys = [], specialization, includeBroadcastExperiences = true }, actor, { env = process.env } = {}) {
  ensureEncyclopediaAndExperienceSchema(db);
  requireRole(actor, ['SUPER_ADMIN', 'ACADEMY_REVIEWER', 'ACADEMY_EVALUATOR']);
  const spec = cleanText(specialization, 'specialization', 160);
  const domains = [...new Set((Array.isArray(domainKeys) ? domainKeys : []).map((d) => cleanKey(d, 'domainKey')))];
  if (domains.length === 0) throw new DomainError('At least one domainKey is required to package an encyclopedia bundle', 400);

  const discovered = discoverKnowledgeResources(db, { domainKeys: domains, includeContent: true, limit: 100 }, { env });
  const experiences = includeBroadcastExperiences
    ? queryPublishedDomainExperiences(db, { domainKeys: domains, specialization: spec, limit: 50 }, { env })
    : [];

  return transact(db, () => {
    const id = randomUUID();
    const ts = nowIso();
    const articleIds = discovered.candidates.map((a) => a.id);
    const broadcastIds = experiences.map((e) => e.id);
    const bundleChecksum = sha256Text(
      JSON.stringify({
        specialization: spec,
        domains,
        articles: discovered.candidates.map((a) => a.contentChecksum),
        experiences: experiences.map((e) => e.contentChecksum),
      }),
    );
    run(
      db,
      `INSERT INTO encyclopedia_bundles (
        id, specialization, domain_keys_json, article_ids_json, broadcast_ids_json, bundle_checksum, created_by, created_at
      ) VALUES (?,?,?,?,?,?,?,?)`,
      id,
      spec,
      JSON.stringify(domains),
      JSON.stringify(articleIds),
      JSON.stringify(broadcastIds),
      bundleChecksum,
      actor.id,
      ts,
    );
    writeHubAudit(db, actor.id, 'ENCYCLOPEDIA_BUNDLE_PACKAGED', id, {
      specialization: spec,
      domains,
      articleCount: articleIds.length,
      experienceCount: broadcastIds.length,
    });
    return Object.freeze({
      bundleId: id,
      specialization: spec,
      domainKeys: domains,
      articleCount: articleIds.length,
      experienceCount: broadcastIds.length,
      bundleChecksum,
      articles: discovered.candidates,
      broadcastExperiences: experiences,
      createdAt: ts,
    });
  });
}

/**
 * Ported from `jenanbiz1-git/services/data-center/scanner.ts`:
 * Fail-closed ClamAV INSTREAM file scanner (never fakes CLEAN when unconfigured!).
 */
export async function scanDocumentBuffer(bytes, { env = process.env, scannerOverride = null } = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw new DomainError('Non-empty binary buffer required for scanning', 400);
  }
  if (scannerOverride && typeof scannerOverride.scan === 'function') {
    const verdict = await scannerOverride.scan(bytes);
    return Object.freeze({ engine: scannerOverride.name || 'custom-scanner', verdict, configured: true });
  }
  const host = env?.DATA_CENTER_CLAMAV_HOST?.trim();
  const port = Number(env?.DATA_CENTER_CLAMAV_PORT ?? 3310);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    return Object.freeze({
      engine: 'clamav-instream',
      verdict: 'UNAVAILABLE',
      configured: false,
      reason: 'Awaiting Provider: DATA_CENTER_CLAMAV_HOST is not configured',
    });
  }
  const verdict = await new Promise((resolve) => {
    let settled = false;
    let response = '';
    const socket = createConnection({ host, port });
    const finish = (v) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(v);
    };
    socket.setTimeout(10_000, () => finish('UNAVAILABLE'));
    socket.once('error', () => finish('UNAVAILABLE'));
    socket.once('end', () => finish('UNAVAILABLE'));
    socket.once('close', () => finish('UNAVAILABLE'));
    socket.on('data', (chunk) => {
      response += chunk.toString('utf8');
      if (response.length > 4096) return finish('UNAVAILABLE');
      if (!response.includes('\0') && !response.includes('\n')) return;
      if (/^stream: OK[\0\n]/.test(response)) finish('CLEAN');
      else if (/^stream: .+ FOUND[\0\n]/.test(response)) finish('INFECTED');
      else finish('UNAVAILABLE');
    });
    socket.once('connect', () => {
      socket.write('zINSTREAM\0');
      let offset = 0;
      const write = () => {
        while (!settled && offset < bytes.length) {
          const chunk = bytes.subarray(offset, offset + 64 * 1024);
          const size = Buffer.alloc(4);
          size.writeUInt32BE(chunk.length);
          offset += chunk.length;
          socket.write(size);
          if (!socket.write(chunk)) {
            socket.once('drain', write);
            return;
          }
        }
        if (!settled) socket.write(Buffer.alloc(4));
      };
      write();
    });
  });
  return Object.freeze({ engine: 'clamav-instream', verdict, configured: true });
}

/**
 * Ported from `jenanbiz1-git/services/data-center/ocr.ts`:
 * Fail-closed Arabic+English OCR intake adapter (never fabricates OCR output when unconfigured!).
 */
const BIDI_CONTROLS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
export async function recognizeDocumentText(bytes, { env = process.env, ocrEngine = null } = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw new DomainError('Non-empty image buffer required for OCR', 400);
  }
  if (env?.DATA_CENTER_OCR === 'disabled') {
    return Object.freeze({ status: 'UNAVAILABLE', configured: false, reason: 'DATA_CENTER_OCR disabled' });
  }
  if (!ocrEngine || typeof ocrEngine.recognize !== 'function') {
    return Object.freeze({
      status: 'UNAVAILABLE',
      configured: false,
      supportedLanguages: ['ara', 'eng'],
      reason: 'Awaiting Provider: local Tesseract OCR runtime not attached',
    });
  }
  try {
    const res = await ocrEngine.recognize(bytes);
    const cleaned = String(res.text || '')
      .replace(BIDI_CONTROLS, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return Object.freeze({
      status: 'OK',
      configured: true,
      engine: ocrEngine.name || 'local-ocr',
      text: cleaned,
      confidence: Math.round(Number(res.confidence ?? 0)),
    });
  } catch {
    return Object.freeze({ status: 'FAILED', configured: true });
  }
}

export function getEncyclopediaAndExperienceSummary(db) {
  ensureEncyclopediaAndExperienceSchema(db);
  return Object.freeze({
    activeDomains: get(db, `SELECT COUNT(*) AS n FROM encyclopedia_domains WHERE status='ACTIVE'`).n,
    approvedArticles: get(db, `SELECT COUNT(*) AS n FROM encyclopedia_articles WHERE status='APPROVED'`).n,
    draftArticles: get(db, `SELECT COUNT(*) AS n FROM encyclopedia_articles WHERE status='DRAFT'`).n,
    packagedBundles: get(db, `SELECT COUNT(*) AS n FROM encyclopedia_bundles`).n,
    publishedExperienceBroadcasts: get(db, `SELECT COUNT(*) AS n FROM robot_experience_broadcasts WHERE status='PUBLISHED'`).n,
    pendingExperienceBroadcasts: get(db, `SELECT COUNT(*) AS n FROM robot_experience_broadcasts WHERE status='PENDING_REVIEW'`).n,
    totalRobotInheritances: get(db, `SELECT COUNT(*) AS n FROM robot_experience_inheritances`).n,
    masterSeedCatalogCount: MASTER_ENCYCLOPEDIA_DOMAINS.length,
  });
}
