/**
 * JENAN INTELLIGENCE WORLD — Growth SEO Spider & Growth Bounty Hunter (0.00 SAR).
 *
 * Marketing robots that need NO social-media account: they bring users from search engines.
 *   - Growth Spider: crawls ONLY Jenan PRO's own public hosts (fixed allowlist), reads robots.txt + sitemap.xml, and
 *     audits each page for what search engines need (status, response time, title, description, H1, canonical,
 *     language/direction, noindex, Open Graph).
 *   - Growth Bounty Hunter: turns the crawl into a ranked "bounty board" of issues that cost visitors, each with
 *     severity, bounty points and a concrete fix.
 *   - Optional IndexNow submission (free, supported by Bing/Yandex/Seznam/Naver) of healthy sitemap URLs, only when the
 *     host publishes its own key file, at most once per host every 24 h.
 * It never crawls third-party sites, never posts content anywhere, and never collects personal data.
 */
import { createHash } from 'node:crypto';
import { DomainError } from '../core.mjs';

export const GROWTH_ALLOWED_HOSTS = Object.freeze(['jenanpro.sa', 'biz.jenanpro.sa', 'tools.jenanpro.sa', 'map.jenanpro.sa']);
const USER_AGENT = 'JenanGrowthSpider/1.0 (+https://jenanpro.sa)';
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const INDEXNOW_INTERVAL_MS = 24 * 60 * 60 * 1000;

const HOST_HINTS = Object.freeze([
  ['tools.jenanpro.sa', /(برمجي|أدوات|ادوات|tools|software)/i],
  ['biz.jenanpro.sa', /(أعمال|اعمال|حلول|biz|business)/i],
  ['map.jenanpro.sa', /(خريط|map)/i],
  ['jenanpro.sa', /(بوابة|الرئيسي|portal|jenanpro\.sa)/i],
]);

export function resolveGrowthHost(text = '', explicit = null) {
  if (explicit && GROWTH_ALLOWED_HOSTS.includes(explicit)) return explicit;
  for (const [host, rx] of HOST_HINTS) if (rx.test(String(text))) return host;
  return 'tools.jenanpro.sa';
}

export function ensureGrowthSpiderSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS growth_indexnow_submissions (
      id TEXT PRIMARY KEY,
      host TEXT NOT NULL,
      url_count INTEGER NOT NULL,
      http_status INTEGER NOT NULL,
      submitted_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_growth_indexnow_host ON growth_indexnow_submissions(host, submitted_at DESC);
  `);
}

async function fetchText(fetchImpl, url, { timeoutMs = 12_000 } = {}) {
  const t0 = Date.now();
  const res = await fetchImpl(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xml;q=0.9,*/*;q=0.5' },
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const ttfbMs = Date.now() - t0;
  const body = res.status >= 200 && res.status < 300 ? await res.text() : '';
  return { status: res.status, ttfbMs, body: body.slice(0, 600_000), location: res.headers?.get?.('location') ?? null };
}

function disallowedPaths(robotsTxt) {
  const out = [];
  let applies = false;
  for (const raw of String(robotsTxt || '').split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    const [k, ...rest] = line.split(':');
    const key = k.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') applies = value === '*';
    else if (applies && key === 'disallow' && value) out.push(value);
  }
  return out;
}

const pick = (html, rx) => {
  const m = rx.exec(html);
  return m ? m[1].replace(/\s+/g, ' ').trim() : null;
};

export function auditHtml(html) {
  const title = pick(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = pick(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)
    ?? pick(html, /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const canonical = pick(html, /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  const robotsMeta = pick(html, /<meta[^>]+name=["']robots["'][^>]+content=["']([^"']*)["']/i);
  const lang = pick(html, /<html[^>]*\slang=["']([^"']+)["']/i);
  const dir = pick(html, /<html[^>]*\sdir=["']([^"']+)["']/i);
  const ogTitle = pick(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i);
  const ogImage = pick(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']*)["']/i);
  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  return { title, description, canonical, robotsMeta, lang, dir, ogTitle, ogImage, h1Count };
}

const SEVERITY_POINTS = Object.freeze({ CRITICAL: 100, HIGH: 50, MEDIUM: 20, LOW: 5 });

function findingsForPage(page, inSitemap) {
  const f = [];
  const add = (severity, code, fixAr) => f.push({ url: page.url, severity, code, fixAr, bountyPoints: SEVERITY_POINTS[severity] });
  if (page.status >= 500) add('CRITICAL', 'SERVER_ERROR', 'الصفحة تعيد خطأ خادم — تمنع الزوار ومحركات البحث كليًا؛ أصلحها فورًا.');
  else if (page.status >= 400) add(inSitemap ? 'HIGH' : 'MEDIUM', 'NOT_FOUND', 'صفحة مدرجة لكنها غير موجودة — احذفها من خريطة الموقع أو أعد توجيهها.');
  else if (page.status >= 300) add('LOW', 'REDIRECT_IN_SITEMAP', 'رابط في خريطة الموقع يعيد توجيه — ضع الرابط النهائي مباشرة.');
  if (page.status !== 200 || !page.audit) return f;
  const a = page.audit;
  if (a.robotsMeta && /noindex/i.test(a.robotsMeta) && inSitemap) add('CRITICAL', 'NOINDEX_ON_PUBLIC_PAGE', 'صفحة عامة في خريطة الموقع لكنها ممنوعة من الفهرسة (noindex) — أزل المنع ليجدها الزوار.');
  if (!a.title) add('HIGH', 'MISSING_TITLE', 'أضف عنوانًا واضحًا (30–60 حرفًا) يحتوي الكلمة المفتاحية للخدمة.');
  else if (a.title.length > 70) add('LOW', 'TITLE_TOO_LONG', 'اختصر العنوان إلى 60 حرفًا تقريبًا حتى لا يُقطع في نتائج البحث.');
  if (!a.description) add('MEDIUM', 'MISSING_DESCRIPTION', 'أضف وصفًا تسويقيًا (70–160 حرفًا) يشجع على النقر من نتائج البحث.');
  else if (a.description.length > 170) add('LOW', 'DESCRIPTION_TOO_LONG', 'اختصر الوصف إلى 160 حرفًا تقريبًا.');
  if (a.h1Count === 0) add('MEDIUM', 'MISSING_H1', 'أضف عنوانًا رئيسيًا H1 واحدًا يصف محتوى الصفحة.');
  if (!a.canonical) add('MEDIUM', 'MISSING_CANONICAL', 'أضف رابط canonical لتجنب تكرار المحتوى بين الدومينات.');
  if (!a.lang) add('LOW', 'MISSING_LANG', 'حدد لغة الصفحة (lang) لتحسين الظهور في البحث العربي.');
  if (!a.ogImage) add('LOW', 'MISSING_OG_IMAGE', 'أضف صورة مشاركة (og:image) لتظهر الروابط بشكل جذاب عند مشاركتها.');
  if (page.ttfbMs > 1500) add('MEDIUM', 'SLOW_RESPONSE', `زمن الاستجابة ${page.ttfbMs}ms مرتفع — فعّل التخزين المؤقت للصفحة لتسريعها.`);
  return f;
}

async function maybeSubmitIndexNow(db, { host, urls, fetchImpl, now }) {
  ensureGrowthSpiderSchema(db);
  const last = db.prepare('SELECT submitted_at FROM growth_indexnow_submissions WHERE host=? ORDER BY submitted_at DESC LIMIT 1').get(host);
  if (last && now() - Date.parse(last.submitted_at) < INDEXNOW_INTERVAL_MS) {
    return { submitted: false, reason: 'THROTTLED_24H', lastSubmittedAt: last.submitted_at };
  }
  const keyLocation = `https://${host}/indexnow-key.txt`;
  const keyRes = await fetchText(fetchImpl, keyLocation, { timeoutMs: 8000 });
  const key = keyRes.status === 200 ? keyRes.body.trim() : '';
  if (!/^[a-zA-Z0-9-]{8,128}$/.test(key)) return { submitted: false, reason: 'NO_INDEXNOW_KEY_ON_HOST' };
  const urlList = urls.slice(0, 100);
  if (urlList.length === 0) return { submitted: false, reason: 'NO_HEALTHY_URLS' };
  const res = await fetchImpl(INDEXNOW_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8', 'user-agent': USER_AGENT },
    body: JSON.stringify({ host, key, keyLocation, urlList }),
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  });
  const submittedAt = new Date(now()).toISOString();
  db.prepare('INSERT INTO growth_indexnow_submissions (id, host, url_count, http_status, submitted_at) VALUES (?,?,?,?,?)')
    .run(createHash('sha256').update(`${host}:${submittedAt}`).digest('hex').slice(0, 32), host, urlList.length, res.status, submittedAt);
  return { submitted: res.status === 200 || res.status === 202, httpStatus: res.status, urlCount: urlList.length, submittedAt };
}

/**
 * Crawls one allowlisted Jenan PRO host and returns the audit + bounty board.
 */
export async function runGrowthSpider(db, { host, maxPages = 20, submitIndexNow = false } = {}, { fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  if (!GROWTH_ALLOWED_HOSTS.includes(host)) throw new DomainError('Growth spider only crawls Jenan PRO hosts', 403);
  const limit = Math.max(1, Math.min(30, Math.floor(Number(maxPages) || 20)));
  const base = `https://${host}`;
  const t0 = now();

  let disallow = [];
  try { disallow = disallowedPaths((await fetchText(fetchImpl, `${base}/robots.txt`, { timeoutMs: 8000 })).body); } catch { disallow = []; }

  let sitemapUrls = [];
  try {
    const sm = await fetchText(fetchImpl, `${base}/sitemap.xml`, { timeoutMs: 10_000 });
    sitemapUrls = [...sm.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  } catch { sitemapUrls = []; }
  const sameHost = sitemapUrls.filter((u) => { try { return new URL(u).host === host; } catch { return false; } });
  const sitemapSet = new Set(sameHost);
  const queue = [...new Set([`${base}/`, ...sameHost])]
    .filter((u) => { const p = new URL(u).pathname; return !disallow.some((d) => d !== '/' && p.startsWith(d)); })
    .slice(0, limit);

  const pages = [];
  for (let i = 0; i < queue.length; i += 3) {
    const slice = queue.slice(i, i + 3);
    const results = await Promise.all(slice.map(async (url) => {
      try {
        const r = await fetchText(fetchImpl, url);
        return { url, status: r.status, ttfbMs: r.ttfbMs, audit: r.status === 200 ? auditHtml(r.body) : null };
      } catch (error) {
        return { url, status: 0, ttfbMs: 0, audit: null, error: error?.name || 'FETCH_FAILED' };
      }
    }));
    pages.push(...results);
  }

  const findings = pages.flatMap((p) => (p.status === 0
    ? [{ url: p.url, severity: 'HIGH', code: 'UNREACHABLE', fixAr: 'تعذر الوصول للصفحة من الخارج — تحقق من الخادم أو جدار الحماية.', bountyPoints: SEVERITY_POINTS.HIGH }]
    : findingsForPage(p, sitemapSet.has(p.url))));
  const penalty = findings.reduce((sum, f) => sum + (f.severity === 'CRITICAL' ? 15 : f.severity === 'HIGH' ? 8 : f.severity === 'MEDIUM' ? 3 : 1), 0);
  const healthScore = Math.max(0, Math.round(100 - penalty / Math.max(1, pages.length) * 3));
  const bountyBoard = [...findings].sort((a, b) => b.bountyPoints - a.bountyPoints).slice(0, 15);

  let indexNow = { submitted: false, reason: 'NOT_REQUESTED' };
  if (submitIndexNow) {
    const healthy = pages.filter((p) => p.status === 200 && sitemapSet.has(p.url) && !(p.audit?.robotsMeta && /noindex/i.test(p.audit.robotsMeta))).map((p) => p.url);
    try { indexNow = await maybeSubmitIndexNow(db, { host, urls: healthy, fetchImpl, now }); }
    catch (error) { indexNow = { submitted: false, reason: `INDEXNOW_FAILED:${error?.name || 'error'}` }; }
  }

  return Object.freeze({
    host,
    pagesCrawled: pages.length,
    sitemapUrlsFound: sameHost.length,
    robotsDisallowRules: disallow.length,
    healthScore,
    counts: {
      critical: findings.filter((f) => f.severity === 'CRITICAL').length,
      high: findings.filter((f) => f.severity === 'HIGH').length,
      medium: findings.filter((f) => f.severity === 'MEDIUM').length,
      low: findings.filter((f) => f.severity === 'LOW').length,
    },
    totalBountyPoints: findings.reduce((s, f) => s + f.bountyPoints, 0),
    bountyBoard,
    pagesSample: pages.slice(0, 10).map((p) => ({ url: p.url, status: p.status, ttfbMs: p.ttfbMs, title: p.audit?.title ?? null })),
    indexNow,
    durationMs: now() - t0,
  });
}
