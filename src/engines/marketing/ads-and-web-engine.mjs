/**
 * JENAN INTELLIGENCE WORLD — Paid Ads Orchestration, UTM Attribution & Web/Landing Engine.
 *
 * Capabilities:
 * 1. Paid Ads Governance & Budget Guardrails (`meta_ads`, `google_ads`, `snapchat_ads`,
 *    `tiktok_ads`, `x_ads`, `linkedin_ads`) using exact `decimal.js` arithmetic for
 *    daily caps, total campaign caps, and max-CPA stop-loss thresholds.
 *    ZERO fabricated impressions, clicks, spend, or ROAS: until a live ad network
 *    account is connected, metrics explicitly report `externalMetricsAvailable: false`.
 * 2. Canonical UTM Attribution & Multi-Channel Conversion Tracking Pack
 *    (GA4, Meta CAPI, Snapchat Pixel, TikTok Events API).
 * 3. CSP-Clean Bilingual Arabic RTL / English LTR Landing Page Bundle Generator
 *    (`index.html` + `styles.css` + `sitemap.xml` + `robots.txt` + Schema.org JSON-LD)
 *    with deterministic SEO & CSP Hygiene Audit.
 */
import { createHash, randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { DomainError } from '../../core.mjs';
import { isEncryptedField, sealTextField } from '../../security/record-cipher.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();
const sha256Text = (s) => createHash('sha256').update(String(s), 'utf8').digest('hex');

export const AD_NETWORKS = Object.freeze([
  'meta_ads',
  'google_ads',
  'snapchat_ads',
  'tiktok_ads',
  'x_ads',
  'linkedin_ads',
]);

export const AD_OBJECTIVES = Object.freeze([
  'AWARENESS',
  'TRAFFIC',
  'LEADS',
  'CONVERSIONS',
  'APP_INSTALLS',
  'LOCAL_VISITS',
]);

export function ensureAdsAndWebSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS marketing_ad_accounts (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      organization_key TEXT NOT NULL,
      network TEXT NOT NULL,
      account_name TEXT NOT NULL,
      external_account_id TEXT,
      currency TEXT NOT NULL DEFAULT 'SAR',
      credential_sealed TEXT,
      connection_status TEXT NOT NULL CHECK(connection_status IN ('DISCONNECTED','CONNECTED_LOCAL_VAULT','REVOKED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ad_accounts_world ON marketing_ad_accounts(world, network);

    CREATE TABLE IF NOT EXISTS marketing_ad_campaigns (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      organization_key TEXT NOT NULL,
      ad_account_id TEXT REFERENCES marketing_ad_accounts(id),
      network TEXT NOT NULL,
      campaign_name TEXT NOT NULL,
      objective TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'SAR',
      daily_budget_cap TEXT NOT NULL,
      total_budget_cap TEXT NOT NULL,
      max_cpa_stop_loss TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      utm_campaign TEXT NOT NULL,
      targeting_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL CHECK(status IN ('DRAFT','PENDING_APPROVAL','APPROVED_AWAITING_PROVIDER','PAUSED','STOPPED_BY_GUARDRAIL')),
      provider_connected INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT,
      approved_at TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ad_campaigns_world ON marketing_ad_campaigns(world, created_at DESC);

    CREATE TABLE IF NOT EXISTS marketing_landing_pages (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      organization_key TEXT NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      language TEXT NOT NULL CHECK(language IN ('ar','en')),
      meta_description TEXT NOT NULL,
      canonical_url TEXT NOT NULL,
      seo_audit_json TEXT NOT NULL,
      html_sha256 TEXT NOT NULL,
      css_sha256 TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_landing_pages_world ON marketing_landing_pages(world, created_at DESC);
  `);
}

function cleanStr(val, label, max = 300, required = false) {
  if (val === undefined || val === null || val === '') {
    if (required) throw new DomainError(`Missing required field: ${label}`, 400);
    return '';
  }
  if (typeof val !== 'string' || val.trim().length > max) {
    throw new DomainError(`Invalid ${label}`, 400);
  }
  return val.trim();
}

function parsePositiveDecimal(raw, label) {
  let d;
  try {
    d = new Decimal(String(raw));
  } catch {
    throw new DomainError(`${label} must be a valid decimal number`, 400);
  }
  if (!d.isFinite() || d.lte(0)) {
    throw new DomainError(`${label} must be greater than zero`, 400);
  }
  return d;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHexColor(raw, fallback) {
  const s = String(raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

/**
 * Generates canonical UTM tracking links + server/browser conversion event specs
 * across ad & social channels. Never invents external Pixel IDs.
 */
export function buildUtmTrackingPack({
  destinationUrl,
  campaign,
  content = '',
  term = '',
  channels = ['instagram', 'tiktok', 'snapchat', 'google_search', 'linkedin', 'x', 'whatsapp'],
  conversionEvents = ['ViewContent', 'Lead', 'Purchase'],
} = {}) {
  let baseUrl;
  try {
    baseUrl = new URL(String(destinationUrl || '').trim());
  } catch {
    throw new DomainError('destinationUrl must be a valid URL', 400);
  }
  if (!['https:', 'http:'].includes(baseUrl.protocol)) {
    throw new DomainError('destinationUrl must use http(s) protocol', 400);
  }
  const cleanCampaign = cleanStr(campaign, 'campaign', 100, true)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleanCampaign) throw new DomainError('campaign slug is empty after normalization', 400);

  const channelMeta = {
    instagram: { source: 'instagram', medium: 'paid_social' },
    facebook: { source: 'facebook', medium: 'paid_social' },
    tiktok: { source: 'tiktok', medium: 'paid_social' },
    snapchat: { source: 'snapchat', medium: 'paid_social' },
    google_search: { source: 'google', medium: 'cpc' },
    linkedin: { source: 'linkedin', medium: 'paid_social' },
    x: { source: 'x', medium: 'paid_social' },
    whatsapp: { source: 'whatsapp', medium: 'messaging' },
    email: { source: 'newsletter', medium: 'email' },
  };

  const links = [];
  for (const ch of (Array.isArray(channels) ? channels : []).slice(0, 12)) {
    const key = String(ch || '').trim().toLowerCase();
    const meta = channelMeta[key] ?? { source: key.replace(/[^a-z0-9_-]/g, '') || 'direct', medium: 'campaign' };
    const u = new URL(baseUrl.toString());
    u.searchParams.set('utm_source', meta.source);
    u.searchParams.set('utm_medium', meta.medium);
    u.searchParams.set('utm_campaign', cleanCampaign);
    if (content) u.searchParams.set('utm_content', String(content).trim().slice(0, 80));
    if (term) u.searchParams.set('utm_term', String(term).trim().slice(0, 80));
    links.push({
      channel: key,
      utmSource: meta.source,
      utmMedium: meta.medium,
      utmCampaign: cleanCampaign,
      url: u.toString(),
    });
  }

  return {
    canonicalDestination: baseUrl.toString(),
    campaignSlug: cleanCampaign,
    links,
    conversionEventSpecs: {
      ga4: { status: 'AWAITING_MEASUREMENT_ID', measurementId: null, events: conversionEvents },
      metaCapi: { status: 'AWAITING_PIXEL_CONFIGURATION', pixelId: null, events: conversionEvents },
      snapchatPixel: { status: 'AWAITING_PIXEL_CONFIGURATION', pixelId: null, events: conversionEvents },
      tiktokEventsApi: { status: 'AWAITING_PIXEL_CONFIGURATION', pixelId: null, events: conversionEvents },
    },
  };
}

export function registerAdAccount(db, input = {}, actor = { id: 'owner' }, { env = process.env } = {}) {
  ensureAdsAndWebSchema(db);
  const world = cleanStr(input.world || 'marketing', 'world', 60, true);
  const organizationKey = cleanStr(input.organizationKey || 'default', 'organizationKey', 80, true);
  const network = cleanStr(input.network, 'network', 40, true);
  if (!AD_NETWORKS.includes(network)) {
    throw new DomainError(`Unsupported ad network: ${network}`, 400);
  }
  const accountName = cleanStr(input.accountName, 'accountName', 140, true);
  const externalAccountId = cleanStr(input.externalAccountId, 'externalAccountId', 120, false) || null;
  const currency = cleanStr(input.currency || 'SAR', 'currency', 8, true).toUpperCase();
  const rawCred = typeof input.apiToken === 'string' && input.apiToken.trim() ? input.apiToken.trim() : null;
  const id = randomUUID();
  const sealedCred = rawCred
    ? sealTextField(rawCred, { world, domain: 'marketing_ad_accounts', rowId: id, field: 'credential', env })
    : null;
  const connectionStatus = sealedCred ? 'CONNECTED_LOCAL_VAULT' : 'DISCONNECTED';
  const at = nowIso();

  run(
    db,
    `INSERT INTO marketing_ad_accounts (
      id,world,organization_key,network,account_name,external_account_id,
      currency,credential_sealed,connection_status,created_by,created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    world,
    organizationKey,
    network,
    accountName,
    externalAccountId,
    currency,
    sealedCred,
    connectionStatus,
    actor.id || 'owner',
    at,
  );
  return {
    id,
    world,
    organizationKey,
    network,
    accountName,
    externalAccountId,
    currency,
    hasCredential: Boolean(sealedCred),
    credentialEncryptedAtRest: isEncryptedField(sealedCred),
    connectionStatus,
    createdAt: at,
  };
}

function mapCampaignRow(r) {
  const daily = new Decimal(r.daily_budget_cap);
  const total = new Decimal(r.total_budget_cap);
  const days = Math.max(1, Math.ceil((Date.parse(r.end_date) - Date.parse(r.start_date)) / 86_400_000) + 1);
  const maxSpendByDays = daily.mul(days);
  const effectiveMaxSpend = Decimal.min(total, maxSpendByDays);
  return {
    id: r.id,
    world: r.world,
    organizationKey: r.organization_key,
    adAccountId: r.ad_account_id,
    network: r.network,
    campaignName: r.campaign_name,
    objective: r.objective,
    currency: r.currency,
    budgetGuardrails: {
      dailyBudgetCap: daily.toFixed(2),
      totalBudgetCap: total.toFixed(2),
      maxCpaStopLoss: r.max_cpa_stop_loss ? new Decimal(r.max_cpa_stop_loss).toFixed(2) : null,
      plannedDays: days,
      effectiveMaxExposure: effectiveMaxSpend.toFixed(2),
      arithmeticEngine: 'decimal.js',
    },
    startDate: r.start_date,
    endDate: r.end_date,
    utmCampaign: r.utm_campaign,
    targeting: JSON.parse(r.targeting_json || '{}'),
    status: r.status,
    providerConnected: Boolean(r.provider_connected),
    externalMetricsAvailable: false,
    liveSpendStatus: 'AWAITING_AD_NETWORK_CONNECTION',
    metrics: null,
    approvedBy: r.approved_by,
    approvedAt: r.approved_at,
    createdBy: r.created_by,
    createdAt: r.created_at,
  };
}

export function createAdCampaignDraft(db, input = {}, actor = { id: 'owner' }) {
  ensureAdsAndWebSchema(db);
  const world = cleanStr(input.world || 'marketing', 'world', 60, true);
  const organizationKey = cleanStr(input.organizationKey || 'default', 'organizationKey', 80, true);
  const network = cleanStr(input.network, 'network', 40, true);
  if (!AD_NETWORKS.includes(network)) throw new DomainError(`Unsupported ad network: ${network}`, 400);
  const objective = cleanStr(input.objective || 'LEADS', 'objective', 30, true).toUpperCase();
  if (!AD_OBJECTIVES.includes(objective)) throw new DomainError(`Unsupported campaign objective: ${objective}`, 400);

  const campaignName = cleanStr(input.campaignName, 'campaignName', 160, true);
  const currency = cleanStr(input.currency || 'SAR', 'currency', 8, true).toUpperCase();
  const dailyBudget = parsePositiveDecimal(input.dailyBudgetCap, 'dailyBudgetCap');
  const totalBudget = parsePositiveDecimal(input.totalBudgetCap, 'totalBudgetCap');
  if (dailyBudget.gt(totalBudget)) {
    throw new DomainError('dailyBudgetCap cannot exceed totalBudgetCap', 400);
  }
  const maxCpa = input.maxCpaStopLoss !== undefined && input.maxCpaStopLoss !== null && input.maxCpaStopLoss !== ''
    ? parsePositiveDecimal(input.maxCpaStopLoss, 'maxCpaStopLoss')
    : null;

  const startDate = cleanStr(input.startDate, 'startDate', 40, true);
  const endDate = cleanStr(input.endDate, 'endDate', 40, true);
  if (Number.isNaN(Date.parse(startDate)) || Number.isNaN(Date.parse(endDate)) || Date.parse(endDate) < Date.parse(startDate)) {
    throw new DomainError('Invalid startDate/endDate range', 400);
  }

  let adAccountId = null;
  let providerConnected = 0;
  if (input.adAccountId) {
    const acc = get(db, 'SELECT * FROM marketing_ad_accounts WHERE id=?', input.adAccountId);
    if (!acc) throw new DomainError('Ad account not found', 404);
    if (acc.world !== world) throw new DomainError('Cross-world ad account access denied', 403);
    adAccountId = acc.id;
    providerConnected = acc.connection_status === 'CONNECTED_LOCAL_VAULT' ? 1 : 0;
  }

  const utmCampaign = cleanStr(
    input.utmCampaign || campaignName.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 60) || `cmp_${Date.now()}`,
    'utmCampaign',
    100,
    true,
  );
  const targeting = input.targeting && typeof input.targeting === 'object' && !Array.isArray(input.targeting)
    ? input.targeting
    : {};

  const id = randomUUID();
  const at = nowIso();
  run(
    db,
    `INSERT INTO marketing_ad_campaigns (
      id,world,organization_key,ad_account_id,network,campaign_name,objective,currency,
      daily_budget_cap,total_budget_cap,max_cpa_stop_loss,start_date,end_date,
      utm_campaign,targeting_json,status,provider_connected,created_by,created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    world,
    organizationKey,
    adAccountId,
    network,
    campaignName,
    objective,
    currency,
    dailyBudget.toFixed(2),
    totalBudget.toFixed(2),
    maxCpa ? maxCpa.toFixed(2) : null,
    startDate,
    endDate,
    utmCampaign,
    JSON.stringify(targeting),
    'DRAFT',
    providerConnected,
    actor.id || 'owner',
    at,
  );
  return mapCampaignRow(get(db, 'SELECT * FROM marketing_ad_campaigns WHERE id=?', id));
}

export function approveAdCampaign(db, { world, campaignId } = {}, actor = { id: 'owner' }) {
  ensureAdsAndWebSchema(db);
  const row = get(db, 'SELECT * FROM marketing_ad_campaigns WHERE id=?', campaignId);
  if (!row) throw new DomainError('Ad campaign not found', 404);
  if (world && row.world !== world) throw new DomainError('Cross-world ad campaign access denied', 403);
  const at = nowIso();
  run(
    db,
    `UPDATE marketing_ad_campaigns SET status='APPROVED_AWAITING_PROVIDER', approved_by=?, approved_at=? WHERE id=?`,
    actor.id || 'owner',
    at,
    campaignId,
  );
  return mapCampaignRow(get(db, 'SELECT * FROM marketing_ad_campaigns WHERE id=?', campaignId));
}

export function listAdCampaigns(db, { world = null, network = null, limit = 50 } = {}) {
  ensureAdsAndWebSchema(db);
  const clauses = [];
  const params = [];
  if (world) {
    clauses.push('world=?');
    params.push(world);
  }
  if (network) {
    clauses.push('network=?');
    params.push(network);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  return all(
    db,
    `SELECT * FROM marketing_ad_campaigns ${where} ORDER BY created_at DESC LIMIT ?`,
    ...params,
    safeLimit,
  ).map(mapCampaignRow);
}

/**
 * Deterministic Technical SEO & Strict CSP Hygiene Audit for HTML landing pages.
 */
export function auditLandingPageSeo({ html = '', title = '', metaDescription = '', canonicalUrl = '', language = 'ar' } = {}) {
  const src = String(html || '');
  const h1Count = (src.match(/<h1[\s>]/gi) || []).length;
  const hasInlineScript = /<script(?![^>]*type=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/i.test(src);
  const hasInlineStyleAttr = /\sstyle\s*=/i.test(src);
  const hasInlineHandler = /\son[a-z]+\s*=/i.test(src);

  const checks = {
    hasLangAndDir: language === 'ar' ? /lang="ar"[^>]*dir="rtl"|dir="rtl"[^>]*lang="ar"/i.test(src) : /lang="en"[^>]*dir="ltr"|dir="ltr"[^>]*lang="en"/i.test(src),
    hasViewportMeta: /<meta[^>]+name="viewport"/i.test(src),
    hasValidTitleLength: title.trim().length >= 12 && title.trim().length <= 68,
    hasValidMetaDescription: metaDescription.trim().length >= 40 && metaDescription.trim().length <= 165,
    hasExactlyOneH1: h1Count === 1,
    hasCanonicalLink: Boolean(canonicalUrl) && /<link[^>]+rel="canonical"/i.test(src),
    hasOpenGraphTags: /property="og:title"/i.test(src) && /property="og:description"/i.test(src),
    hasJsonLdStructuredData: /<script[^>]+type="application\/ld\+json"/i.test(src),
    cspStrictZeroInlineScriptsOrStyles: !hasInlineScript && !hasInlineStyleAttr && !hasInlineHandler,
  };
  const passedChecks = Object.values(checks).filter(Boolean).length;
  const totalChecks = Object.keys(checks).length;
  return {
    passedChecks,
    totalChecks,
    readinessPercent: Math.round((passedChecks / totalChecks) * 100),
    checks,
  };
}

/**
 * Generates a complete, standalone, CSP-strict (zero inline scripts/styles)
 * bilingual Arabic RTL / English LTR Landing Page Bundle + sitemap.xml + robots.txt.
 */
export function generateLandingPageBundle(db, input = {}, actor = { id: 'owner' }) {
  const world = cleanStr(input.world || 'marketing', 'world', 60, true);
  const organizationKey = cleanStr(input.organizationKey || 'default', 'organizationKey', 80, true);
  const language = input.language === 'en' ? 'en' : 'ar';
  const dir = language === 'ar' ? 'rtl' : 'ltr';

  const brandName = cleanStr(input.brandName || (language === 'ar' ? 'جنان برو' : 'JENAN PRO'), 'brandName', 100, true);
  const title = cleanStr(input.title, 'title', 90, true);
  const metaDescription = cleanStr(input.metaDescription || input.subheadline || title, 'metaDescription', 220, true);
  const slug = cleanStr(input.slug || 'campaign-offer', 'slug', 80, true)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'campaign';

  const baseOrigin = cleanStr(input.baseOrigin || 'https://marketing.jenanpro.sa', 'baseOrigin', 160, true).replace(/\/+$/, '');
  let canonicalUrl;
  try {
    const parsed = new URL(`${baseOrigin}/${slug}`);
    if (parsed.protocol !== 'https:') throw new Error('https required');
    canonicalUrl = parsed.toString();
  } catch {
    throw new DomainError('baseOrigin must be a valid https:// origin', 400);
  }

  const headline = cleanStr(input.headline || title, 'headline', 160, true);
  const subheadline = cleanStr(input.subheadline || metaDescription, 'subheadline', 420, true);
  const ctaLabel = cleanStr(input.ctaLabel || (language === 'ar' ? 'اطلب استشارة الآن' : 'Request Consultation'), 'ctaLabel', 60, true);
  const ctaUrl = cleanStr(input.ctaUrl || '#lead-form', 'ctaUrl', 300, true);
  const contactPhone = cleanStr(input.contactPhone || '', 'contactPhone', 40, false);
  const contactEmail = cleanStr(input.contactEmail || '', 'contactEmail', 120, false);
  const primaryColor = sanitizeHexColor(input.primaryColor, '#0b2d5b');
  const accentColor = sanitizeHexColor(input.accentColor, '#d4af37');

  const features = Array.isArray(input.features) && input.features.length
    ? input.features.slice(0, 6).map((f) => ({
        title: cleanStr(typeof f === 'string' ? f : f?.title, 'feature.title', 100, true),
        description: cleanStr(typeof f === 'string' ? '' : f?.description, 'feature.description', 260, false),
      }))
    : [
        {
          title: language === 'ar' ? 'تنفيذ مؤسسي دقيق' : 'Enterprise Precision',
          description: language === 'ar' ? 'حلول متكاملة بمعايير جودة وحوكمة عالية.' : 'Governed workflows engineered for reliability.',
        },
        {
          title: language === 'ar' ? 'تغطية ثنائية اللغة' : 'Bilingual Arabic & English',
          description: language === 'ar' ? 'تصميم متجاوب يدعم العربية والإنجليزية بسلاسة.' : 'Responsive RTL and LTR layouts out of the box.',
        },
      ];

  const faq = Array.isArray(input.faq)
    ? input.faq.slice(0, 6).map((item) => ({
        q: cleanStr(item?.q, 'faq.q', 160, true),
        a: cleanStr(item?.a, 'faq.a', 400, true),
      }))
    : [];

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description: metaDescription,
    url: canonicalUrl,
    inLanguage: language,
    publisher: {
      '@type': 'Organization',
      name: brandName,
      url: baseOrigin,
    },
  }).replace(/</g, '\\u003c');

  const featuresHtml = features
    .map(
      (f) => `        <article class="card">
          <h3>${escapeHtml(f.title)}</h3>
          ${f.description ? `<p>${escapeHtml(f.description)}</p>` : ''}
        </article>`,
    )
    .join('\n');

  const faqHtml = faq.length
    ? `    <section class="section" aria-labelledby="faq-heading">
      <h2 id="faq-heading">${language === 'ar' ? 'الأسئلة الشائعة' : 'Frequently Asked Questions'}</h2>
      <div class="faq-list">
${faq
  .map(
    (item) => `        <details class="faq-item">
          <summary>${escapeHtml(item.q)}</summary>
          <p>${escapeHtml(item.a)}</p>
        </details>`,
  )
  .join('\n')}
      </div>
    </section>`
    : '';

  const html = `<!doctype html>
<html lang="${language}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(metaDescription)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(metaDescription)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="stylesheet" href="./styles.css" />
  <script type="application/ld+json">${jsonLd}</script>
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <strong class="brand">${escapeHtml(brandName)}</strong>
      <a class="btn btn-accent" href="${escapeHtml(ctaUrl)}">${escapeHtml(ctaLabel)}</a>
    </div>
  </header>
  <main>
    <section class="hero">
      <div class="container hero-inner">
        <h1>${escapeHtml(headline)}</h1>
        <p class="lead">${escapeHtml(subheadline)}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="${escapeHtml(ctaUrl)}">${escapeHtml(ctaLabel)}</a>
        </div>
      </div>
    </section>
    <section class="section" aria-labelledby="features-heading">
      <div class="container">
        <h2 id="features-heading">${language === 'ar' ? 'المزايا الرئيسية' : 'Key Capabilities'}</h2>
        <div class="grid">
${featuresHtml}
        </div>
      </div>
    </section>
${faqHtml}
    <section id="lead-form" class="section cta-band">
      <div class="container">
        <h2>${language === 'ar' ? 'تواصل معنا' : 'Get in Touch'}</h2>
        <form class="lead-form" method="post" action="${escapeHtml(ctaUrl === '#lead-form' ? '/api/leads' : ctaUrl)}">
          <label>${language === 'ar' ? 'الاسم الكامل' : 'Full Name'}<input name="fullName" type="text" required maxlength="120" /></label>
          <label>${language === 'ar' ? 'رقم الجوال أو البريد' : 'Phone or Email'}<input name="contact" type="text" required maxlength="140" /></label>
          <button class="btn btn-accent" type="submit">${escapeHtml(ctaLabel)}</button>
        </form>
      </div>
    </section>
  </main>
  <footer class="site-footer">
    <div class="container footer-inner">
      <span>${escapeHtml(brandName)}</span>
      ${contactPhone || contactEmail ? `<span>${escapeHtml([contactPhone, contactEmail].filter(Boolean).join(' • '))}</span>` : ''}
    </div>
  </footer>
</body>
</html>
`;

  const css = `:root {
  --brand-primary: ${primaryColor};
  --brand-accent: ${accentColor};
  --surface-bg: #f8fafc;
  --surface-card: #ffffff;
  --ink-main: #0f172a;
  --ink-muted: #475569;
  --radius: 14px;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
  background: var(--surface-bg);
  color: var(--ink-main);
  line-height: 1.65;
}
.container { width: min(1120px, 92%); margin-inline: auto; }
.site-header { background: var(--brand-primary); color: #ffffff; padding-block: 16px; }
.header-inner, .footer-inner { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }
.brand { font-size: 1.15rem; letter-spacing: 0.02em; }
.hero {
  background: linear-gradient(135deg, var(--brand-primary), #020617);
  color: #ffffff;
  padding-block: 72px;
}
.hero h1 { margin: 0 0 16px; font-size: clamp(1.9rem, 4vw, 3rem); line-height: 1.25; }
.lead { max-width: 68ch; font-size: 1.12rem; color: #e2e8f0; margin: 0 0 28px; }
.section { padding-block: 56px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px; margin-top: 24px; }
.card { background: var(--surface-card); border-radius: var(--radius); padding: 24px; border: 1px solid #e2e8f0; }
.card h3 { margin-top: 0; color: var(--brand-primary); }
.card p { margin-bottom: 0; color: var(--ink-muted); }
.btn { display: inline-block; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: 700; border: 0; cursor: pointer; }
.btn-primary { background: var(--brand-accent); color: #0f172a; }
.btn-accent { background: var(--brand-accent); color: #0f172a; }
.cta-band { background: #e2e8f0; }
.lead-form { display: grid; gap: 14px; max-width: 480px; }
.lead-form label { display: grid; gap: 6px; font-weight: 600; }
.lead-form input { padding: 12px; border-radius: 8px; border: 1px solid #cbd5e1; font: inherit; }
.faq-list { display: grid; gap: 12px; margin-top: 20px; }
.faq-item { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; }
.site-footer { background: #0f172a; color: #cbd5e1; padding-block: 24px; font-size: 0.9rem; }
`;

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeHtml(canonicalUrl)}</loc>
    <lastmod>${nowIso().slice(0, 10)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`;

  const robotsTxt = `User-agent: *\nAllow: /\nSitemap: ${baseOrigin}/sitemap.xml\n`;
  const seoAudit = auditLandingPageSeo({ html, title, metaDescription, canonicalUrl, language });
  const htmlSha = sha256Text(html);
  const cssSha = sha256Text(css);
  const id = randomUUID();
  const at = nowIso();

  if (db) {
    ensureAdsAndWebSchema(db);
    run(
      db,
      `INSERT INTO marketing_landing_pages (
        id,world,organization_key,slug,title,language,meta_description,
        canonical_url,seo_audit_json,html_sha256,css_sha256,created_by,created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      world,
      organizationKey,
      slug,
      title,
      language,
      metaDescription,
      canonicalUrl,
      JSON.stringify(seoAudit),
      htmlSha,
      cssSha,
      actor.id || 'owner',
      at,
    );
  }

  return {
    id,
    world,
    slug,
    canonicalUrl,
    language,
    seoAudit,
    htmlSha256: htmlSha,
    cssSha256: cssSha,
    files: {
      'index.html': Buffer.from(html, 'utf8'),
      'styles.css': Buffer.from(css, 'utf8'),
      'sitemap.xml': Buffer.from(sitemapXml, 'utf8'),
      'robots.txt': Buffer.from(robotsTxt, 'utf8'),
    },
    createdAt: at,
  };
}

export async function runAdsOperation(db, operation, payload = {}, actor = { id: 'owner' }, opts = {}) {
  switch (operation) {
    case 'networks':
      return { networks: AD_NETWORKS, objectives: AD_OBJECTIVES };
    case 'utmPack':
      return buildUtmTrackingPack(payload);
    case 'registerAccount':
      return registerAdAccount(db, payload, actor, opts);
    case 'createCampaign':
      return createAdCampaignDraft(db, payload, actor);
    case 'approveCampaign':
      return approveAdCampaign(db, payload, actor);
    case 'listCampaigns':
      return { campaigns: listAdCampaigns(db, payload) };
    default:
      throw new DomainError(`Unsupported Ads operation: ${operation}`, 400);
  }
}

export async function runWebOperation(db, operation, payload = {}, actor = { id: 'owner' }) {
  switch (operation) {
    case 'generateLandingPage':
      return generateLandingPageBundle(db, payload, actor);
    case 'auditSeo':
      return auditLandingPageSeo(payload);
    default:
      throw new DomainError(`Unsupported Web operation: ${operation}`, 400);
  }
}
