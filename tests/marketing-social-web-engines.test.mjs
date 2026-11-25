import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import {
  approveScheduledPost,
  createScheduledPost,
  dispatchScheduledPost,
  getSocialCalendar,
  getSocialPlatformSpecs,
  listSocialAccounts,
  registerSocialAccount,
  revokeSocialAccount,
  validatePostForPlatform,
} from '../src/engines/marketing/social-hub-engine.mjs';
import {
  approveAdCampaign,
  auditLandingPageSeo,
  buildUtmTrackingPack,
  createAdCampaignDraft,
  generateLandingPageBundle,
  listAdCampaigns,
  registerAdAccount,
} from '../src/engines/marketing/ads-and-web-engine.mjs';

function encryptedEnv() {
  return {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1: randomBytes(32).toString('base64') }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k1',
  };
}

test('Social Hub: 8 platforms, AES-256-GCM token vaulting (zero leak), validation, approval gate & honest AWAITING_PROVIDER_CONNECTION', async () => {
  const db = openStore();
  const env = encryptedEnv();
  const SECRET_TOKEN = 'oauth_live_secret_token_do_not_leak_99887766';
  try {
    initializePrivateFactoryStore(db);
    assert.equal(getSocialPlatformSpecs().length, 8);

    // X caption over 280 chars MUST fail validation
    const badX = validatePostForPlatform('x', { caption: 'أ'.repeat(290) });
    assert.equal(badX.valid, false);

    // Instagram without media MUST fail validation
    const badIg = validatePostForPlatform('instagram', { caption: 'منشور تجريبي' });
    assert.equal(badIg.valid, false);

    // Register account with live encryption ON -> stored sealed, NEVER leaked in API output!
    const acc = registerSocialAccount(
      db,
      {
        world: 'marketing',
        organizationKey: 'org-1',
        platform: 'instagram',
        handle: '@jenanpro_sa',
        displayName: 'جنان برو الرسمي',
        accessToken: SECRET_TOKEN,
      },
      { id: 'owner-1' },
      { env },
    );
    assert.equal(acc.hasAccessToken, true);
    assert.equal(acc.tokenEncryptedAtRest, true);
    assert.equal(JSON.stringify(acc).includes(SECRET_TOKEN), false);

    const rawDbRow = db.prepare('SELECT oauth_token_sealed FROM social_accounts WHERE id=?').get(acc.id);
    assert.ok(rawDbRow.oauth_token_sealed.startsWith('JENAN_ENC_V1:'));
    assert.equal(rawDbRow.oauth_token_sealed.includes(SECRET_TOKEN), false);

    const listed = listSocialAccounts(db, { world: 'marketing' });
    assert.equal(listed.length, 1);
    assert.equal(JSON.stringify(listed).includes(SECRET_TOKEN), false);

    // Cross-world scheduling MUST be denied (403)
    assert.throws(
      () =>
        createScheduledPost(db, {
          world: 'business',
          accountId: acc.id,
          caption: 'محاولة غير مصرح بها',
          mediaRefs: [{ mimeType: 'image/jpeg', url: 'https://marketing.jenanpro.sa/img.jpg' }],
        }),
      /Cross-world social account access denied/,
    );

    // Create valid Instagram post
    const created = createScheduledPost(db, {
      world: 'marketing',
      accountId: acc.id,
      campaignTag: 'ramadan-2026',
      caption: 'إطلاق خدمات الهوية البصرية من جنان برو',
      hashtags: ['جنان_برو', 'التسويق_الرقمي'],
      mediaRefs: [{ mimeType: 'image/png', artifactId: 'a1' }],
      scheduledFor: '2026-12-01T10:00:00.000Z',
    });
    assert.equal(created.post.status, 'PENDING_APPROVAL');

    // Attempting dispatch BEFORE approval MUST fail!
    await assert.rejects(
      () => dispatchScheduledPost(db, { world: 'marketing', postId: created.post.id }, { id: 'owner-1' }, { env }),
      /requires approval/,
    );

    // Approve then dispatch without live external publish flag -> honest AWAITING_PROVIDER_CONNECTION (zero fake publish!)
    const approved = approveScheduledPost(db, { world: 'marketing', postId: created.post.id }, { id: 'owner-1' });
    assert.equal(approved.status, 'SCHEDULED');

    const dispatchRes = await dispatchScheduledPost(
      db,
      { world: 'marketing', postId: created.post.id },
      { id: 'owner-1' },
      { env },
    );
    assert.equal(dispatchRes.dispatched, false);
    assert.equal(dispatchRes.status, 'AWAITING_PROVIDER_CONNECTION');
    assert.ok(dispatchRes.missingPrerequisites.includes('ACCOUNT_LIVE_PUBLISH_DISABLED'));

    // Calendar returns the post cleanly
    const cal = getSocialCalendar(db, { world: 'marketing' });
    assert.equal(cal.count, 1);

    // Revoking account wipes sealed token
    const revoked = revokeSocialAccount(db, { world: 'marketing', accountId: acc.id });
    assert.equal(revoked.connectionStatus, 'REVOKED');
    assert.equal(revoked.hasAccessToken, false);
  } finally {
    db.close();
  }
});

test('Social Hub executes real HTTPS dispatch ONLY when ALL prerequisites + explicit live flag + env are enabled', async () => {
  const db = openStore();
  const env = { ...encryptedEnv(), JENAN_SOCIAL_LIVE_PUBLISH: '1' };
  let receivedAuth = null;
  const mockFetch = async (_url, opts) => {
    receivedAuth = opts.headers.authorization;
    return { ok: true, status: 201, text: async () => JSON.stringify({ id: 'ext-post-9921' }) };
  };
  try {
    initializePrivateFactoryStore(db);
    const acc = registerSocialAccount(
      db,
      {
        world: 'marketing',
        platform: 'x',
        handle: '@jenanpro',
        accessToken: 'real-live-token-xyz',
        livePublishEnabled: true,
        providerPublishUrl: 'https://api.x.com/2/tweets',
      },
      { id: 'owner-1' },
      { env },
    );
    const { post } = createScheduledPost(db, { world: 'marketing', accountId: acc.id, caption: 'إعلان رسمي جديد' });
    approveScheduledPost(db, { world: 'marketing', postId: post.id });

    const published = await dispatchScheduledPost(
      db,
      { world: 'marketing', postId: post.id, allowLiveExternalPublish: true },
      { id: 'owner-1' },
      { env, fetchImpl: mockFetch },
    );
    assert.equal(published.dispatched, true);
    assert.equal(published.status, 'PUBLISHED');
    assert.equal(published.providerPostId, 'ext-post-9921');
    assert.equal(receivedAuth, 'Bearer real-live-token-xyz');
  } finally {
    db.close();
  }
});

test('Paid Ads & Web Engine: decimal.js budget guardrails, zero fabricated metrics, UTM pack, and CSP-strict RTL Landing Page', () => {
  const db = openStore();
  const env = encryptedEnv();
  try {
    initializePrivateFactoryStore(db);

    const utm = buildUtmTrackingPack({
      destinationUrl: 'https://marketing.jenanpro.sa/offer-2026',
      campaign: 'National Day 2026',
      channels: ['instagram', 'google_search', 'snapchat'],
    });
    assert.equal(utm.links.length, 3);
    assert.ok(utm.links[0].url.includes('utm_source=instagram'));
    assert.equal(utm.conversionEventSpecs.metaCapi.status, 'AWAITING_PIXEL_CONFIGURATION');
    assert.equal(utm.conversionEventSpecs.metaCapi.pixelId, null);

    // Reject javascript: URL in UTM pack
    assert.throws(() => buildUtmTrackingPack({ destinationUrl: 'javascript:alert(1)', campaign: 'bad' }), /http\(s\)/);

    const adAcc = registerAdAccount(
      db,
      { world: 'marketing', network: 'meta_ads', accountName: 'حساب ميتا الرسمي', apiToken: 'meta-secret-123' },
      { id: 'owner-1' },
      { env },
    );
    assert.equal(adAcc.credentialEncryptedAtRest, true);
    assert.equal(JSON.stringify(adAcc).includes('meta-secret-123'), false);

    // Daily cap > total cap MUST fail
    assert.throws(
      () =>
        createAdCampaignDraft(db, {
          world: 'marketing',
          network: 'meta_ads',
          campaignName: 'Invalid Cap',
          dailyBudgetCap: '500',
          totalBudgetCap: '300',
          startDate: '2026-12-01',
          endDate: '2026-12-10',
        }),
      /cannot exceed totalBudgetCap/,
    );

    const cmp = createAdCampaignDraft(db, {
      world: 'marketing',
      adAccountId: adAcc.id,
      network: 'meta_ads',
      campaignName: 'حملة إطلاق الهوية البصرية',
      objective: 'LEADS',
      currency: 'SAR',
      dailyBudgetCap: '150.25',
      totalBudgetCap: '1500.00',
      maxCpaStopLoss: '45.50',
      startDate: '2026-12-01',
      endDate: '2026-12-10',
    });
    assert.equal(cmp.budgetGuardrails.dailyBudgetCap, '150.25');
    assert.equal(cmp.budgetGuardrails.effectiveMaxExposure, '1500.00');
    assert.equal(cmp.externalMetricsAvailable, false);
    assert.equal(cmp.metrics, null);
    assert.equal(cmp.liveSpendStatus, 'AWAITING_AD_NETWORK_CONNECTION');

    const approvedCmp = approveAdCampaign(db, { world: 'marketing', campaignId: cmp.id });
    assert.equal(approvedCmp.status, 'APPROVED_AWAITING_PROVIDER');
    assert.equal(listAdCampaigns(db, { world: 'marketing' }).length, 1);

    // CSP-Strict Bilingual Arabic RTL Landing Page Bundle + SEO Audit
    const bundle = generateLandingPageBundle(db, {
      world: 'marketing',
      language: 'ar',
      brandName: 'جنان للتسويق الإعلاني',
      slug: 'brand-identity-launch',
      title: 'باقة الهوية البصرية والتسويق المؤسسي — جنان برو',
      metaDescription: 'تصميم شعارات متجهة وبروشورات مطبوعة وإدارة حملات تواصل اجتماعي متكاملة للمنشآت السعودية.',
      headline: 'حوّل حضور منشأتك الرقمي بهوية بصرية احترافية',
      subheadline: 'منظومة متكاملة لتصميم الشعارات والمطبوعات وإدارة الحملات الإعلانية بدقة تنفيذية.',
      features: [
        { title: 'شعارات متجهة SVG', description: 'ملفات طباعة ورقمية جاهزة فوراً.' },
        { title: 'إدارة حسابات التواصل', description: 'جدولة ونشر محكوم بالاعتماد.' },
      ],
      faq: [{ q: 'هل تشمل الباقة ملفات الطباعة؟', a: 'نعم، تشمل ملفات PDF بدقة 300 DPI مع علامات القص والطي.' }],
    });

    const html = bundle.files['index.html'].toString('utf8');
    const css = bundle.files['styles.css'].toString('utf8');
    assert.ok(html.includes('lang="ar" dir="rtl"'));
    assert.ok(html.includes('application/ld+json'));
    assert.ok(css.includes('--brand-primary'));
    assert.equal(bundle.seoAudit.checks.cspStrictZeroInlineScriptsOrStyles, true);
    assert.equal(bundle.seoAudit.passedChecks, bundle.seoAudit.totalChecks);

    // SEO audit catches inline script CSP violation!
    const badSeo = auditLandingPageSeo({ html: '<html><body><script>alert(1)</script></body></html>', title: 'Hi', metaDescription: 'Short' });
    assert.equal(badSeo.checks.cspStrictZeroInlineScriptsOrStyles, false);
  } finally {
    db.close();
  }
});
