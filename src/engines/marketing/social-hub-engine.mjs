/**
 * JENAN INTELLIGENCE WORLD — Central Marketing & Social Publishing Hub Engine.
 *
 * Provides governed multi-platform social account vaulting, strict official
 * platform format validation, editorial approval workflow, scheduling calendar,
 * and fail-closed external publishing dispatch across 8 networks:
 *   Instagram, Facebook, TikTok, Snapchat, X, LinkedIn, YouTube, Google Business.
 *
 * Security & Zero-Fabrication Constitution:
 * - OAuth tokens are sealed at rest via `sealTextField` (AES-256-GCM when
 *   JENAN_ENCRYPTION=on) and are NEVER returned in any read/list/dispatch response.
 * - Cross-world account or post access is strictly denied (`403`).
 * - Publishing without a verified approval + live encrypted OAuth connection
 *   NEVER fabricates a "PUBLISHED" state — it transitions honestly to
 *   `AWAITING_PROVIDER_CONNECTION` with exact missing prerequisites.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../../core.mjs';
import {
  isEncryptedField,
  openTextField,
  sealTextField,
} from '../../security/record-cipher.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

export const SOCIAL_PLATFORM_SPECS = Object.freeze({
  instagram: Object.freeze({
    id: 'instagram',
    nameAr: 'إنستغرام',
    nameEn: 'Instagram',
    officialApi: 'Meta Graph API (Instagram Content Publishing)',
    captionMaxChars: 2200,
    hashtagLimit: 30,
    mediaRequired: true,
    allowedMediaTypes: ['image/jpeg', 'image/png', 'video/mp4'],
    supportedAspectRatios: ['1:1', '4:5', '9:16'],
    oauthScopes: ['instagram_basic', 'instagram_content_publish', 'pages_show_list'],
  }),
  facebook: Object.freeze({
    id: 'facebook',
    nameAr: 'فيسبوك (صفحات الأعمال)',
    nameEn: 'Facebook Pages',
    officialApi: 'Meta Graph API (Pages Publishing)',
    captionMaxChars: 63_206,
    hashtagLimit: 20,
    mediaRequired: false,
    allowedMediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'],
    supportedAspectRatios: ['1:1', '16:9', '4:5', '9:16'],
    oauthScopes: ['pages_manage_posts', 'pages_read_engagement'],
  }),
  tiktok: Object.freeze({
    id: 'tiktok',
    nameAr: 'تيك توك',
    nameEn: 'TikTok',
    officialApi: 'TikTok Content Posting API v2',
    captionMaxChars: 2200,
    hashtagLimit: 15,
    mediaRequired: true,
    allowedMediaTypes: ['video/mp4', 'image/jpeg', 'image/webp'],
    supportedAspectRatios: ['9:16', '1:1'],
    oauthScopes: ['video.publish', 'user.info.basic'],
  }),
  snapchat: Object.freeze({
    id: 'snapchat',
    nameAr: 'سناب شات',
    nameEn: 'Snapchat Public Profile',
    officialApi: 'Snap Public Profile & Marketing API',
    captionMaxChars: 250,
    hashtagLimit: 5,
    mediaRequired: true,
    allowedMediaTypes: ['image/jpeg', 'image/png', 'video/mp4'],
    supportedAspectRatios: ['9:16'],
    oauthScopes: ['snapchat-marketing-api', 'snapchat-profile-api'],
  }),
  x: Object.freeze({
    id: 'x',
    nameAr: 'إكس (تويتر)',
    nameEn: 'X (Twitter)',
    officialApi: 'X API v2',
    captionMaxChars: 280,
    hashtagLimit: 6,
    mediaRequired: false,
    allowedMediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'],
    supportedAspectRatios: ['16:9', '1:1'],
    oauthScopes: ['tweet.read', 'tweet.write', 'users.read', 'offline.access'],
  }),
  linkedin: Object.freeze({
    id: 'linkedin',
    nameAr: 'لينكدإن (صفحات المنشآت)',
    nameEn: 'LinkedIn Organization Pages',
    officialApi: 'LinkedIn Community Management API',
    captionMaxChars: 3000,
    hashtagLimit: 10,
    mediaRequired: false,
    allowedMediaTypes: ['image/jpeg', 'image/png', 'application/pdf', 'video/mp4'],
    supportedAspectRatios: ['1.91:1', '1:1', '4:5'],
    oauthScopes: ['w_organization_social', 'r_organization_social'],
  }),
  youtube: Object.freeze({
    id: 'youtube',
    nameAr: 'يوتيوب (فيديو و Shorts)',
    nameEn: 'YouTube Data API v3',
    captionMaxChars: 5000,
    hashtagLimit: 15,
    mediaRequired: true,
    allowedMediaTypes: ['video/mp4'],
    supportedAspectRatios: ['16:9', '9:16'],
    oauthScopes: ['https://www.googleapis.com/auth/youtube.upload'],
  }),
  google_business: Object.freeze({
    id: 'google_business',
    nameAr: 'ملف النشاط التجاري على جوجل',
    nameEn: 'Google Business Profile',
    officialApi: 'Google Business Profile API',
    captionMaxChars: 1500,
    hashtagLimit: 5,
    mediaRequired: false,
    allowedMediaTypes: ['image/jpeg', 'image/png'],
    supportedAspectRatios: ['4:3', '16:9', '1:1'],
    oauthScopes: ['https://www.googleapis.com/auth/business.manage'],
  }),
});

export function getSocialPlatformSpecs() {
  return Object.values(SOCIAL_PLATFORM_SPECS);
}

export function ensureSocialHubSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS social_accounts (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      organization_key TEXT NOT NULL,
      platform TEXT NOT NULL,
      handle TEXT NOT NULL,
      display_name TEXT NOT NULL,
      external_account_id TEXT,
      oauth_token_sealed TEXT,
      refresh_token_sealed TEXT,
      token_expires_at TEXT,
      scopes_json TEXT NOT NULL DEFAULT '[]',
      connection_status TEXT NOT NULL CHECK(connection_status IN ('DISCONNECTED','CONNECTED_LOCAL_VAULT','REVOKED')),
      live_publish_enabled INTEGER NOT NULL DEFAULT 0,
      provider_publish_url TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_social_accounts_world ON social_accounts(world, platform);

    CREATE TABLE IF NOT EXISTS social_posts (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      organization_key TEXT NOT NULL,
      account_id TEXT NOT NULL REFERENCES social_accounts(id),
      platform TEXT NOT NULL,
      campaign_tag TEXT,
      caption TEXT NOT NULL,
      hashtags_json TEXT NOT NULL DEFAULT '[]',
      media_refs_json TEXT NOT NULL DEFAULT '[]',
      link_url TEXT,
      scheduled_for TEXT,
      status TEXT NOT NULL CHECK(status IN (
        'DRAFT','PENDING_APPROVAL','APPROVED','SCHEDULED',
        'PUBLISHED','AWAITING_PROVIDER_CONNECTION','FAILED','CANCELLED'
      )),
      approval_actor_id TEXT,
      approved_at TEXT,
      provider_post_id TEXT,
      provider_response_summary TEXT,
      failure_reason TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_social_posts_world_sched ON social_posts(world, scheduled_for);

    CREATE TABLE IF NOT EXISTS social_publish_audit (
      id TEXT PRIMARY KEY,
      world TEXT NOT NULL,
      post_id TEXT,
      account_id TEXT,
      event TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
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

function validateOptionalHttpsUrl(raw, label) {
  if (!raw) return null;
  let parsed;
  try {
    parsed = new URL(String(raw).trim());
  } catch {
    throw new DomainError(`Invalid URL in ${label}`, 400);
  }
  if (parsed.protocol !== 'https:') {
    throw new DomainError(`${label} must use https://`, 400);
  }
  return parsed.toString();
}

export function validatePostForPlatform(platform, { caption = '', hashtags = [], mediaRefs = [], linkUrl = null } = {}) {
  const spec = SOCIAL_PLATFORM_SPECS[platform];
  if (!spec) {
    throw new DomainError(`Unsupported social platform: ${platform}`, 400);
  }
  const cleanCaption = String(caption ?? '').trim();
  const cleanTags = Array.isArray(hashtags)
    ? [...new Set(hashtags.map((h) => String(h || '').trim().replace(/^#*/, '')).filter(Boolean))]
    : [];
  const cleanMedia = Array.isArray(mediaRefs) ? mediaRefs.filter((m) => m && typeof m === 'object') : [];

  const composedCaption = cleanTags.length
    ? `${cleanCaption}\n${cleanTags.map((t) => `#${t}`).join(' ')}`.trim()
    : cleanCaption;

  const errors = [];
  const warnings = [];
  if (!cleanCaption) errors.push('Caption text is required');
  if (composedCaption.length > spec.captionMaxChars) {
    errors.push(`Caption exceeds ${spec.nameEn} limit (${composedCaption.length}/${spec.captionMaxChars} chars)`);
  }
  if (cleanTags.length > spec.hashtagLimit) {
    errors.push(`Hashtags exceed ${spec.nameEn} limit (${cleanTags.length}/${spec.hashtagLimit})`);
  }
  if (spec.mediaRequired && cleanMedia.length === 0) {
    errors.push(`${spec.nameEn} requires at least one media attachment (${spec.allowedMediaTypes.join(', ')})`);
  }
  for (const m of cleanMedia) {
    if (m.mimeType && !spec.allowedMediaTypes.includes(m.mimeType)) {
      errors.push(`Media MIME type '${m.mimeType}' is not supported on ${spec.nameEn}`);
    }
  }
  if (linkUrl) {
    try {
      const u = new URL(linkUrl);
      if (!['https:', 'http:'].includes(u.protocol)) errors.push('linkUrl must use http(s) protocol');
    } catch {
      errors.push('linkUrl is not a valid URL');
    }
  }
  if (platform === 'instagram' && linkUrl) {
    warnings.push('Instagram captions do not render clickable hyperlinks; place CTA in bio or story link.');
  }

  return {
    valid: errors.length === 0,
    platform,
    charCount: composedCaption.length,
    maxChars: spec.captionMaxChars,
    hashtagCount: cleanTags.length,
    hashtagLimit: spec.hashtagLimit,
    errors,
    warnings,
    normalizedHashtags: cleanTags,
  };
}

function sanitizeAccountRow(row) {
  return {
    id: row.id,
    world: row.world,
    organizationKey: row.organization_key,
    platform: row.platform,
    platformNameAr: SOCIAL_PLATFORM_SPECS[row.platform]?.nameAr ?? row.platform,
    handle: row.handle,
    displayName: row.display_name,
    externalAccountId: row.external_account_id,
    scopes: JSON.parse(row.scopes_json || '[]'),
    hasAccessToken: Boolean(row.oauth_token_sealed),
    tokenEncryptedAtRest: isEncryptedField(row.oauth_token_sealed),
    hasRefreshToken: Boolean(row.refresh_token_sealed),
    tokenExpiresAt: row.token_expires_at,
    connectionStatus: row.connection_status,
    livePublishEnabled: Boolean(row.live_publish_enabled),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPostRow(row) {
  return {
    id: row.id,
    world: row.world,
    organizationKey: row.organization_key,
    accountId: row.account_id,
    platform: row.platform,
    platformNameAr: SOCIAL_PLATFORM_SPECS[row.platform]?.nameAr ?? row.platform,
    campaignTag: row.campaign_tag,
    caption: row.caption,
    hashtags: JSON.parse(row.hashtags_json || '[]'),
    mediaRefs: JSON.parse(row.media_refs_json || '[]'),
    linkUrl: row.link_url,
    scheduledFor: row.scheduled_for,
    status: row.status,
    approvalActorId: row.approval_actor_id,
    approvedAt: row.approved_at,
    providerPostId: row.provider_post_id,
    providerResponseSummary: row.provider_response_summary,
    failureReason: row.failure_reason,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function writeSocialAudit(db, { world, postId = null, accountId = null, event, actorId, details = {} }) {
  run(
    db,
    'INSERT INTO social_publish_audit(id,world,post_id,account_id,event,actor_id,details_json,created_at) VALUES(?,?,?,?,?,?,?,?)',
    randomUUID(),
    world,
    postId,
    accountId,
    event,
    actorId || 'owner',
    JSON.stringify(details),
    nowIso(),
  );
}

/**
 * Registers or updates a governed social media account in the encrypted local vault.
 * Raw tokens are sealed via AES-256-GCM when JENAN_ENCRYPTION=on and NEVER returned.
 */
export function registerSocialAccount(
  db,
  input = {},
  actor = { id: 'owner' },
  { env = process.env } = {},
) {
  ensureSocialHubSchema(db);
  const world = cleanStr(input.world || 'marketing', 'world', 60, true);
  const organizationKey = cleanStr(input.organizationKey || 'default', 'organizationKey', 80, true);
  const platform = cleanStr(input.platform, 'platform', 40, true);
  const spec = SOCIAL_PLATFORM_SPECS[platform];
  if (!spec) throw new DomainError(`Unsupported social platform: ${platform}`, 400);

  const handle = cleanStr(input.handle, 'handle', 120, true);
  const displayName = cleanStr(input.displayName || handle, 'displayName', 140, true);
  const externalAccountId = cleanStr(input.externalAccountId, 'externalAccountId', 160, false) || null;
  const accessToken = typeof input.accessToken === 'string' && input.accessToken.trim() ? input.accessToken.trim() : null;
  const refreshToken = typeof input.refreshToken === 'string' && input.refreshToken.trim() ? input.refreshToken.trim() : null;
  const tokenExpiresAt = cleanStr(input.tokenExpiresAt, 'tokenExpiresAt', 40, false) || null;
  const providerPublishUrl = validateOptionalHttpsUrl(input.providerPublishUrl, 'providerPublishUrl');
  const scopes = Array.isArray(input.scopes)
    ? input.scopes.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 20)
    : [...spec.oauthScopes];

  const id = randomUUID();
  const sealedAccess = accessToken
    ? sealTextField(accessToken, { world, domain: 'social_accounts', rowId: id, field: 'oauth_token', env })
    : null;
  const sealedRefresh = refreshToken
    ? sealTextField(refreshToken, { world, domain: 'social_accounts', rowId: id, field: 'refresh_token', env })
    : null;

  const livePublishEnabled = Boolean(input.livePublishEnabled && sealedAccess);
  if (livePublishEnabled && env.NODE_ENV === 'production' && !isEncryptedField(sealedAccess)) {
    throw new DomainError('Live social publishing in production requires JENAN_ENCRYPTION=on', 503);
  }
  const connectionStatus = sealedAccess ? 'CONNECTED_LOCAL_VAULT' : 'DISCONNECTED';
  const at = nowIso();

  run(
    db,
    `INSERT INTO social_accounts (
      id,world,organization_key,platform,handle,display_name,external_account_id,
      oauth_token_sealed,refresh_token_sealed,token_expires_at,scopes_json,
      connection_status,live_publish_enabled,provider_publish_url,created_by,created_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    world,
    organizationKey,
    platform,
    handle,
    displayName,
    externalAccountId,
    sealedAccess,
    sealedRefresh,
    tokenExpiresAt,
    JSON.stringify(scopes),
    connectionStatus,
    livePublishEnabled ? 1 : 0,
    providerPublishUrl,
    actor.id || 'owner',
    at,
    at,
  );
  writeSocialAudit(db, {
    world,
    accountId: id,
    event: 'social.account.registered',
    actorId: actor.id,
    details: { platform, handle, connectionStatus, tokenEncryptedAtRest: isEncryptedField(sealedAccess) },
  });
  return sanitizeAccountRow(get(db, 'SELECT * FROM social_accounts WHERE id=?', id));
}

export function revokeSocialAccount(db, { world, accountId }, actor = { id: 'owner' }) {
  ensureSocialHubSchema(db);
  const row = get(db, 'SELECT * FROM social_accounts WHERE id=?', accountId);
  if (!row) throw new DomainError('Social account not found', 404);
  if (world && row.world !== world) throw new DomainError('Cross-world social account access denied', 403);
  const at = nowIso();
  run(
    db,
    `UPDATE social_accounts
       SET oauth_token_sealed=NULL, refresh_token_sealed=NULL,
           connection_status='REVOKED', live_publish_enabled=0, updated_at=?
     WHERE id=?`,
    at,
    accountId,
  );
  writeSocialAudit(db, {
    world: row.world,
    accountId,
    event: 'social.account.revoked',
    actorId: actor.id,
    details: { platform: row.platform, handle: row.handle },
  });
  return sanitizeAccountRow(get(db, 'SELECT * FROM social_accounts WHERE id=?', accountId));
}

export function listSocialAccounts(db, { world = null, platform = null } = {}) {
  ensureSocialHubSchema(db);
  const clauses = [];
  const params = [];
  if (world) {
    clauses.push('world=?');
    params.push(world);
  }
  if (platform) {
    clauses.push('platform=?');
    params.push(platform);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return all(db, `SELECT * FROM social_accounts ${where} ORDER BY created_at DESC LIMIT 100`, ...params).map(sanitizeAccountRow);
}

/**
 * Creates a validated social post draft or pending-approval queue item.
 * Never publishes directly — requires explicit human approval via `approveScheduledPost`.
 */
export function createScheduledPost(db, input = {}, actor = { id: 'owner' }) {
  ensureSocialHubSchema(db);
  const world = cleanStr(input.world || 'marketing', 'world', 60, true);
  const accountId = cleanStr(input.accountId, 'accountId', 80, true);
  const account = get(db, 'SELECT * FROM social_accounts WHERE id=?', accountId);
  if (!account) throw new DomainError('Social account not found', 404);
  if (account.world !== world) {
    throw new DomainError('Cross-world social account access denied', 403);
  }
  if (account.connection_status === 'REVOKED') {
    throw new DomainError('Cannot schedule post on a revoked social account', 409);
  }

  const validation = validatePostForPlatform(account.platform, {
    caption: input.caption,
    hashtags: input.hashtags,
    mediaRefs: input.mediaRefs,
    linkUrl: input.linkUrl,
  });
  if (!validation.valid) {
    throw new DomainError(`Post failed ${account.platform} validation: ${validation.errors.join('; ')}`, 400);
  }

  const scheduledFor = cleanStr(input.scheduledFor, 'scheduledFor', 40, false) || null;
  if (scheduledFor && Number.isNaN(Date.parse(scheduledFor))) {
    throw new DomainError('scheduledFor must be a valid ISO-8601 timestamp', 400);
  }
  const initialStatus = input.submitForApproval === false ? 'DRAFT' : 'PENDING_APPROVAL';
  const id = randomUUID();
  const at = nowIso();
  const campaignTag = cleanStr(input.campaignTag, 'campaignTag', 100, false) || null;
  const linkUrl = cleanStr(input.linkUrl, 'linkUrl', 500, false) || null;
  const mediaRefs = Array.isArray(input.mediaRefs) ? input.mediaRefs.slice(0, 10) : [];

  run(
    db,
    `INSERT INTO social_posts (
      id,world,organization_key,account_id,platform,campaign_tag,caption,
      hashtags_json,media_refs_json,link_url,scheduled_for,status,
      created_by,created_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    world,
    account.organization_key,
    accountId,
    account.platform,
    campaignTag,
    String(input.caption).trim(),
    JSON.stringify(validation.normalizedHashtags),
    JSON.stringify(mediaRefs),
    linkUrl,
    scheduledFor,
    initialStatus,
    actor.id || 'owner',
    at,
    at,
  );
  writeSocialAudit(db, {
    world,
    postId: id,
    accountId,
    event: 'social.post.created',
    actorId: actor.id,
    details: { platform: account.platform, status: initialStatus, charCount: validation.charCount },
  });
  return {
    post: mapPostRow(get(db, 'SELECT * FROM social_posts WHERE id=?', id)),
    validation,
  };
}

/**
 * Explicit human editorial approval gate before any post can be scheduled or dispatched.
 */
export function approveScheduledPost(db, { world, postId, scheduledFor = null } = {}, actor = { id: 'owner' }) {
  ensureSocialHubSchema(db);
  const post = get(db, 'SELECT * FROM social_posts WHERE id=?', postId);
  if (!post) throw new DomainError('Social post not found', 404);
  if (world && post.world !== world) throw new DomainError('Cross-world social post access denied', 403);
  if (!['DRAFT', 'PENDING_APPROVAL', 'AWAITING_PROVIDER_CONNECTION'].includes(post.status)) {
    throw new DomainError(`Post in status '${post.status}' cannot be approved`, 409);
  }
  const finalSchedule = scheduledFor || post.scheduled_for || null;
  if (finalSchedule && Number.isNaN(Date.parse(finalSchedule))) {
    throw new DomainError('scheduledFor must be a valid ISO-8601 timestamp', 400);
  }
  const nextStatus = finalSchedule ? 'SCHEDULED' : 'APPROVED';
  const at = nowIso();
  run(
    db,
    `UPDATE social_posts
       SET status=?, scheduled_for=?, approval_actor_id=?, approved_at=?, updated_at=?
     WHERE id=?`,
    nextStatus,
    finalSchedule,
    actor.id || 'owner',
    at,
    at,
    postId,
  );
  writeSocialAudit(db, {
    world: post.world,
    postId,
    accountId: post.account_id,
    event: 'social.post.approved',
    actorId: actor.id,
    details: { nextStatus, scheduledFor: finalSchedule },
  });
  return mapPostRow(get(db, 'SELECT * FROM social_posts WHERE id=?', postId));
}

/**
 * Attempts governed dispatch of an APPROVED/SCHEDULED social post.
 * Zero-Fabrication rule: if live OAuth token / explicit live publish policy /
 * provider publish endpoint is not configured, sets `AWAITING_PROVIDER_CONNECTION`
 * honestly and NEVER fabricates a published confirmation.
 */
export async function dispatchScheduledPost(
  db,
  { world, postId, allowLiveExternalPublish = false } = {},
  actor = { id: 'owner' },
  { env = process.env, fetchImpl = globalThis.fetch } = {},
) {
  ensureSocialHubSchema(db);
  const post = get(db, 'SELECT * FROM social_posts WHERE id=?', postId);
  if (!post) throw new DomainError('Social post not found', 404);
  if (world && post.world !== world) throw new DomainError('Cross-world social post access denied', 403);
  if (!['APPROVED', 'SCHEDULED'].includes(post.status)) {
    throw new DomainError(`Post requires approval before dispatch (current status: ${post.status})`, 409);
  }

  const account = get(db, 'SELECT * FROM social_accounts WHERE id=?', post.account_id);
  if (!account || account.connection_status === 'REVOKED') {
    throw new DomainError('Linked social account is missing or revoked', 409);
  }

  const missingPrerequisites = [];
  if (!account.oauth_token_sealed) missingPrerequisites.push('OAUTH_TOKEN_NOT_CONNECTED');
  if (!account.live_publish_enabled) missingPrerequisites.push('ACCOUNT_LIVE_PUBLISH_DISABLED');
  if (!account.provider_publish_url) missingPrerequisites.push('PROVIDER_ENDPOINT_NOT_CONFIGURED');
  if (!allowLiveExternalPublish) missingPrerequisites.push('EXPLICIT_LIVE_PUBLISH_FLAG_REQUIRED');
  if (env.JENAN_SOCIAL_LIVE_PUBLISH !== '1') missingPrerequisites.push('ENV_JENAN_SOCIAL_LIVE_PUBLISH_NOT_ENABLED');

  const at = nowIso();
  if (missingPrerequisites.length > 0) {
    run(
      db,
      `UPDATE social_posts
         SET status='AWAITING_PROVIDER_CONNECTION',
             provider_response_summary=?,
             updated_at=?
       WHERE id=?`,
      `Awaiting live provider prerequisites: ${missingPrerequisites.join(', ')}`,
      at,
      postId,
    );
    writeSocialAudit(db, {
      world: post.world,
      postId,
      accountId: account.id,
      event: 'social.post.awaiting_provider',
      actorId: actor.id,
      details: { missingPrerequisites },
    });
    return {
      dispatched: false,
      status: 'AWAITING_PROVIDER_CONNECTION',
      providerConnected: Boolean(account.oauth_token_sealed),
      missingPrerequisites,
      post: mapPostRow(get(db, 'SELECT * FROM social_posts WHERE id=?', postId)),
    };
  }

  const accessToken = openTextField(account.oauth_token_sealed, {
    world: account.world,
    domain: 'social_accounts',
    rowId: account.id,
    field: 'oauth_token',
    env,
  });

  try {
    const res = await fetchImpl(account.provider_publish_url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        platform: post.platform,
        externalAccountId: account.external_account_id,
        caption: post.caption,
        hashtags: JSON.parse(post.hashtags_json || '[]'),
        mediaRefs: JSON.parse(post.media_refs_json || '[]'),
        linkUrl: post.link_url,
      }),
    });
    const text = await res.text();
    let parsed = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { rawPreview: text.slice(0, 160) };
    }
    if (!res.ok) {
      run(
        db,
        `UPDATE social_posts SET status='FAILED', failure_reason=?, updated_at=? WHERE id=?`,
        `Provider HTTP ${res.status}`,
        nowIso(),
        postId,
      );
      writeSocialAudit(db, {
        world: post.world,
        postId,
        accountId: account.id,
        event: 'social.post.publish_failed',
        actorId: actor.id,
        details: { httpStatus: res.status },
      });
      return {
        dispatched: false,
        status: 'FAILED',
        httpStatus: res.status,
        post: mapPostRow(get(db, 'SELECT * FROM social_posts WHERE id=?', postId)),
      };
    }

    const providerPostId = String(parsed.id || parsed.postId || `provider-ack-${randomUUID().slice(0, 8)}`);
    run(
      db,
      `UPDATE social_posts
         SET status='PUBLISHED', provider_post_id=?, provider_response_summary=?, failure_reason=NULL, updated_at=?
       WHERE id=?`,
      providerPostId,
      `Published via configured endpoint (HTTP ${res.status})`,
      nowIso(),
      postId,
    );
    writeSocialAudit(db, {
      world: post.world,
      postId,
      accountId: account.id,
      event: 'social.post.published',
      actorId: actor.id,
      details: { providerPostId, httpStatus: res.status },
    });
    return {
      dispatched: true,
      status: 'PUBLISHED',
      providerPostId,
      post: mapPostRow(get(db, 'SELECT * FROM social_posts WHERE id=?', postId)),
    };
  } catch (err) {
    run(
      db,
      `UPDATE social_posts SET status='FAILED', failure_reason=?, updated_at=? WHERE id=?`,
      String(err?.message || 'Network dispatch error').slice(0, 240),
      nowIso(),
      postId,
    );
    writeSocialAudit(db, {
      world: post.world,
      postId,
      accountId: account.id,
      event: 'social.post.publish_error',
      actorId: actor.id,
      details: { error: String(err?.message || 'dispatch_error').slice(0, 160) },
    });
    return {
      dispatched: false,
      status: 'FAILED',
      post: mapPostRow(get(db, 'SELECT * FROM social_posts WHERE id=?', postId)),
    };
  }
}

export function getSocialCalendar(db, { world = null, platform = null, status = null, limit = 50 } = {}) {
  ensureSocialHubSchema(db);
  const clauses = [];
  const params = [];
  if (world) {
    clauses.push('world=?');
    params.push(world);
  }
  if (platform) {
    clauses.push('platform=?');
    params.push(platform);
  }
  if (status) {
    clauses.push('status=?');
    params.push(status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  const posts = all(
    db,
    `SELECT * FROM social_posts ${where} ORDER BY COALESCE(scheduled_for, created_at) ASC LIMIT ?`,
    ...params,
    safeLimit,
  ).map(mapPostRow);
  return { count: posts.length, posts };
}

export async function runSocialOperation(db, operation, payload = {}, actor = { id: 'owner' }, opts = {}) {
  switch (operation) {
    case 'platformSpecs':
      return { platforms: getSocialPlatformSpecs() };
    case 'validatePost':
      return validatePostForPlatform(payload.platform, payload);
    case 'registerAccount':
      return registerSocialAccount(db, payload, actor, opts);
    case 'revokeAccount':
      return revokeSocialAccount(db, payload, actor);
    case 'listAccounts':
      return { accounts: listSocialAccounts(db, payload) };
    case 'createPost':
      return createScheduledPost(db, payload, actor);
    case 'approvePost':
      return approveScheduledPost(db, payload, actor);
    case 'dispatchPost':
      return dispatchScheduledPost(db, payload, actor, opts);
    case 'calendar':
      return getSocialCalendar(db, payload);
    default:
      throw new DomainError(`Unsupported Social Hub operation: ${operation}`, 400);
  }
}
