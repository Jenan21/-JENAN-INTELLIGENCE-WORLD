/**
 * JENAN INTELLIGENCE WORLD — Governed Scheduled Swarm Cycle Runner (0.00 SAR).
 *
 * Orchestrates one complete periodic cycle of BOTH external & internal robot missions:
 *   EXTERNAL MISSIONS (authorized own-property & public open-data only):
 *     1. Growth SEO Spider & Bounty Hunter (`growth-seo-spider`): crawls Jenan PRO's 4 allowlisted hosts
 *        (`jenanpro.sa`, `biz.jenanpro.sa`, `tools.jenanpro.sa`, `map.jenanpro.sa`), ranks SEO/conversion
 *        bounties, optionally submits healthy sitemap URLs via IndexNow (throttled 24h), and records
 *        verified lessons in the Knowledge Center.
 *     2. OpenStreetMap Spatial Harvester (`map-data-curation-spatial`): rotates across all 17 Saudi cities
 *        and 9 business sectors via Overpass API (ODbL 1.0, 24h grid cache), raising owner-reviewable
 *        map update proposals ONLY when real live OSM data returns.
 *     3. External Marketing & User Acquisition Briefs (`social-media-user-acquisition`): prepares rotating
 *        SEO/social acquisition content plans & UTM tracking briefs for Owner/channel publishing (never
 *        auto-posts to external third-party accounts without linked credentials).
 *   INTERNAL MISSIONS:
 *     4. Software Maintenance & Security Inspection (`software-maintenance-security`): audits platform
 *        health & defensive hygiene and feeds findings into the Knowledge Center.
 *     5. Supervision & Governance Oversight (`supervision-and-oversight-governance`): audits fleet size,
 *        0.00 SAR cost discipline, and Knowledge Center accumulation.
 *
 * Every mission runs inside its own error boundary so one transient network timeout never aborts the cycle.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { GROWTH_ALLOWED_HOSTS } from '../growth/growth-seo-spider.mjs';
import { SA_CITY_GAZETTEER, SECTOR_FILTERS } from '../spatial/osm-open-data-harvester.mjs';
import { createRobotCandidate, ensureRobotProductionEngineSchema } from '../factory/robot-production-engine.mjs';
import { dispatchIntuitiveRobotMission } from '../workers/portable-intuitive-robot-runner.mjs';
import { feedMissionIntoKnowledgeCenter } from '../knowledge/mission-knowledge-feed.mjs';
import { ensureEncyclopediaAndExperienceSchema } from '../knowledge/encyclopedia-and-experience-hub.mjs';
import { createMapProposalFromMission } from '../spatial/map-data-proposals.mjs';

const SA_CITIES = Object.freeze(Object.keys(SA_CITY_GAZETTEER));
const SA_SECTORS = Object.freeze(Object.keys(SECTOR_FILTERS));
const MARKETING_WORLDS = Object.freeze([
  { world: 'software', host: 'tools.jenanpro.sa', labelAr: 'عالم البرمجيات' },
  { world: 'business', host: 'biz.jenanpro.sa', labelAr: 'عالم حلول الأعمال' },
  { world: 'map', host: 'map.jenanpro.sa', labelAr: 'عالم خريطة جنان' },
  { world: 'portal', host: 'jenanpro.sa', labelAr: 'بوابة عوالم جنان الرئيسية' },
]);

const BLOCKED_STATES = `'SUSPENDED','ARCHIVED','HIDDEN'`;
const VALID_TRIGGERS = new Set(['GITHUB_ACTIONS_CRON', 'OWNER_MANUAL', 'API']);

export function ensureScheduledSwarmCycleSchema(db) {
  ensureRobotProductionEngineSchema(db);
  ensureEncyclopediaAndExperienceSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS scheduled_swarm_cycles (
      id TEXT PRIMARY KEY,
      cycle_number INTEGER NOT NULL,
      trigger_source TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('COMPLETED','PARTIAL','FAILED')),
      missions_total INTEGER NOT NULL DEFAULT 0,
      missions_succeeded INTEGER NOT NULL DEFAULT 0,
      missions_failed INTEGER NOT NULL DEFAULT 0,
      knowledge_published INTEGER NOT NULL DEFAULT 0,
      map_proposals_created INTEGER NOT NULL DEFAULT 0,
      bounties_found INTEGER NOT NULL DEFAULT 0,
      indexnow_submitted INTEGER NOT NULL DEFAULT 0,
      cost_sar TEXT NOT NULL DEFAULT '0.00',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_scheduled_swarm_cycles_created
      ON scheduled_swarm_cycles(created_at DESC);
  `);
}

function nextCycleNumber(db) {
  const row = db.prepare('SELECT MAX(cycle_number) AS max_num FROM scheduled_swarm_cycles').get();
  return Number(row?.max_num || 0) + 1;
}

export function resolveCycleRotation(cycleNumber) {
  const idx = Math.max(0, Number(cycleNumber || 1) - 1);
  const city = SA_CITIES[idx % SA_CITIES.length];
  const sector = SA_SECTORS[idx % SA_SECTORS.length];
  const marketingTarget = MARKETING_WORLDS[idx % MARKETING_WORLDS.length];
  return Object.freeze({ city, sector, marketingTarget });
}

function pickOrCreateRobot(db, { specialization, world, team, name, mission }, actor) {
  const existing = db
    .prepare(
      `SELECT id, name, specialization, world FROM factory_robots
       WHERE specialization = ? AND status NOT IN (${BLOCKED_STATES})
       ORDER BY created_at ASC LIMIT 1`,
    )
    .get(specialization);
  if (existing) return existing;

  const created = createRobotCandidate(
    db,
    { name, team, mission, world, specialization },
    actor,
  );
  return {
    id: created.robot.id,
    name: created.robot.name,
    specialization: created.robot.specialization,
    world: created.robot.world,
  };
}

function summarizeMissionOutcome(key, category, labelAr, robot, out, knowledgeFeed, mapProposal) {
  const output = out?.executionOutput ?? {};
  const bounties = Array.isArray(output.bountyBoard) ? output.bountyBoard.length : 0;
  const indexNowSubmitted = output.indexNow?.submitted === true ? 1 : 0;
  return {
    key,
    category,
    labelAr,
    status: 'COMPLETED',
    robotId: robot.id,
    robotName: robot.name,
    missionId: out.missionId ?? out.id ?? null,
    intentDomain: out.intentDomain ?? null,
    host: output.host ?? null,
    healthScore: typeof output.healthScore === 'number' ? output.healthScore : null,
    bountiesFound: bounties,
    indexNowSubmitted,
    knowledgeStatus: knowledgeFeed?.status ?? null,
    mapProposalCreated: Boolean(mapProposal?.id),
    mapProposalId: mapProposal?.id ?? null,
    durationMs: Number(out.durationMs || 0),
    costSar: '0.00',
  };
}

/**
 * Runs one complete scheduled swarm cycle (external + internal missions) at 0.00 SAR.
 */
export async function runScheduledSwarmCycle(
  db,
  input = {},
  actor,
  { env = process.env, outboundFetchImpl = globalThis.fetch, storageRoot } = {},
) {
  if (!actor || actor.role !== 'SUPER_ADMIN') {
    throw new DomainError('SUPER_ADMIN owner actor is required', 403);
  }
  ensureScheduledSwarmCycleSchema(db);

  const startedAtMs = Date.now();
  const cycleNumber = nextCycleNumber(db);
  const triggerSource = VALID_TRIGGERS.has(String(input?.triggerSource || '').toUpperCase())
    ? String(input.triggerSource).toUpperCase()
    : 'API';
  const includeExternal = input?.includeExternal !== false;
  const includeInternal = input?.includeInternal !== false;
  const submitIndexNow = input?.submitIndexNow !== false;
  const maxPagesPerHost = Math.max(1, Math.min(20, Math.floor(Number(input?.maxPagesPerHost) || 10)));

  const requestedHosts = Array.isArray(input?.hosts)
    ? input.hosts.filter((h) => GROWTH_ALLOWED_HOSTS.includes(h))
    : [...GROWTH_ALLOWED_HOSTS];
  const hostsToAudit = requestedHosts.length > 0 ? requestedHosts : [...GROWTH_ALLOWED_HOSTS];

  const rotation = resolveCycleRotation(cycleNumber);
  const dateTag = new Date().toISOString().slice(0, 10);
  const results = [];

  const runMissionStep = async ({ key, category, labelAr, robotSpec, directiveAr, extraInput = {} }) => {
    const robot = pickOrCreateRobot(db, robotSpec, actor);
    const payload = {
      robotId: robot.id,
      targetEntity: robotSpec.world,
      targetDevice: 'INTELLIGENCE_HUB',
      directiveAr,
      ...extraInput,
    };
    try {
      const out = await dispatchIntuitiveRobotMission(db, payload, actor, {
        env,
        outboundFetchImpl,
        ...(storageRoot ? { storageRoot } : {}),
      });
      const knowledgeFeed = feedMissionIntoKnowledgeCenter(db, {
        mission: out,
        input: payload,
        actor,
        env,
      });
      const mapProposal = createMapProposalFromMission(db, out);
      results.push(summarizeMissionOutcome(key, category, labelAr, robot, out, knowledgeFeed, mapProposal));
    } catch (err) {
      results.push({
        key,
        category,
        labelAr,
        status: 'FAILED',
        robotId: robot.id,
        robotName: robot.name,
        error: String(err?.message || 'Mission failed').slice(0, 220),
        bountiesFound: 0,
        indexNowSubmitted: 0,
        knowledgeStatus: null,
        mapProposalCreated: false,
        durationMs: 0,
        costSar: '0.00',
      });
    }
  };

  if (includeExternal) {
    // 1. External Growth SEO Spider & Bounty Hunter across all 4 Jenan PRO hosts
    for (const host of hostsToAudit) {
      await runMissionStep({
        key: `external-growth-spider:${host}`,
        category: 'EXTERNAL_SEO_GROWTH',
        labelAr: `فحص عنكبوت النمو وصائد الفرص للنطاق ${host}`,
        robotSpec: {
          specialization: 'growth-seo-spider',
          world: 'marketing',
          team: 'growth',
          name: 'عنكبوت النمو المجدول',
          mission: 'فحص ظهور عوالم جنان في محركات البحث واكتشاف فرص النمو',
        },
        directiveAr: `دورة مجدولة #${cycleNumber} (${dateTag}): فحص SEO وصيد فرص النمو للنطاق ${host}`,
        extraInput: {
          host,
          maxPages: maxPagesPerHost,
          submitIndexNow,
        },
      });
    }

    // 2. External OpenStreetMap Open-Data Harvester (rotating 17 Saudi cities x 9 sectors)
    await runMissionStep({
      key: `external-osm-harvester:${rotation.city}:${rotation.sector}`,
      category: 'EXTERNAL_SPATIAL_OPEN_DATA',
      labelAr: `حصاد بيانات الخرائط المفتوحة لمدينة ${rotation.city} (${rotation.sector})`,
      robotSpec: {
        specialization: 'map-data-curation-spatial',
        world: 'map',
        team: 'spatial-maps',
        name: 'روبوت تطوير الخرائط المجدول',
        mission: 'تحديث بيانات خريطة جنان برو من البيانات المفتوحة وإعداد مقترحات المالك',
      },
      directiveAr: `دورة مجدولة #${cycleNumber} (${dateTag}): تحليل الموقع وحصاد بيانات OpenStreetMap لمدينة ${rotation.city} في قطاع ${rotation.sector} لرفع مقترح تحديث للخريطة`,
      extraInput: {
        city: rotation.city,
        sector: rotation.sector,
        radiusMeters: 1000,
      },
    });

    // 3. External Marketing & Acquisition Brief Preparation (rotating across the 4 worlds)
    await runMissionStep({
      key: `external-acquisition-brief:${rotation.marketingTarget.world}`,
      category: 'EXTERNAL_ACQUISITION_PREP',
      labelAr: `إعداد خطة ومحتوى استقطاب زوار لـ ${rotation.marketingTarget.labelAr}`,
      robotSpec: {
        specialization: 'social-media-user-acquisition',
        world: 'marketing',
        team: 'marketing',
        name: 'روبوت جذب المستخدمين المجدول',
        mission: 'إعداد محتوى وحملات استقطاب المستخدمين وروابط التتبع لعوالم جنان',
      },
      directiveAr: `دورة مجدولة #${cycleNumber} (${dateTag}): إعداد حزمة محتوى وروابط تتبع لجذب الزوار إلى ${rotation.marketingTarget.labelAr} (${rotation.marketingTarget.host})`,
      extraInput: {
        targetHost: rotation.marketingTarget.host,
      },
    });
  }

  if (includeInternal) {
    // 4. Internal Maintenance & Security Audit
    await runMissionStep({
      key: 'internal-maintenance-security',
      category: 'INTERNAL_MAINTENANCE_SECURITY',
      labelAr: 'فحص الصيانة والأمن والسلامة التشغيلية للمنصة',
      robotSpec: {
        specialization: 'software-maintenance-security',
        world: 'software',
        team: 'maintenance',
        name: 'روبوت الصيانة والأمن المجدول',
        mission: 'فحص الأنظمة واكتشاف الأخطاء الأمنية واقتراح الإصلاحات',
      },
      directiveAr: `دورة مجدولة #${cycleNumber} (${dateTag}): فحص الصيانة الدورية والسلامة الأمنية ومراجعة جاهزية العوالم`,
    });

    // 5. Internal Supervision & Governance Oversight
    await runMissionStep({
      key: 'internal-supervision-governance',
      category: 'INTERNAL_SUPERVISION',
      labelAr: 'تقرير الإشراف والرقابة وتراكم الخبرات (0.00 ريال)',
      robotSpec: {
        specialization: 'supervision-and-oversight-governance',
        world: 'owner',
        team: 'supervision',
        name: 'روبوت الإشراف والرقابة المجدول',
        mission: 'متابعة أداء الأسراب والرقابة على الجودة والتكلفة ورفع التوصيات',
      },
      directiveAr: `دورة مجدولة #${cycleNumber} (${dateTag}): مراجعة أداء الأسراب الداخلية والخارجية وتدقيق التزام التكلفة الصفرية وتراكم المعرفة`,
    });
  }

  const missionsTotal = results.length;
  const missionsSucceeded = results.filter((r) => r.status === 'COMPLETED').length;
  const missionsFailed = missionsTotal - missionsSucceeded;
  const knowledgePublished = results.filter((r) => r.knowledgeStatus === 'PUBLISHED').length;
  const mapProposalsCreated = results.filter((r) => r.mapProposalCreated).length;
  const bountiesFound = results.reduce((sum, r) => sum + Number(r.bountiesFound || 0), 0);
  const indexNowSubmitted = results.reduce((sum, r) => sum + Number(r.indexNowSubmitted || 0), 0);
  const status =
    missionsFailed === 0 ? 'COMPLETED' : missionsSucceeded > 0 ? 'PARTIAL' : 'FAILED';
  const durationMs = Date.now() - startedAtMs;
  const createdAt = new Date().toISOString();
  const id = `cycle_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const summary = {
    id,
    cycleNumber,
    triggerSource,
    status,
    rotation: {
      city: rotation.city,
      sector: rotation.sector,
      marketingWorld: rotation.marketingTarget.world,
      marketingHost: rotation.marketingTarget.host,
    },
    missionsTotal,
    missionsSucceeded,
    missionsFailed,
    knowledgePublished,
    mapProposalsCreated,
    bountiesFound,
    indexNowSubmitted,
    costSar: '0.00',
    durationMs,
    createdAt,
    results,
  };

  db.prepare(
    `INSERT INTO scheduled_swarm_cycles (
       id, cycle_number, trigger_source, status,
       missions_total, missions_succeeded, missions_failed,
       knowledge_published, map_proposals_created, bounties_found, indexnow_submitted,
       cost_sar, duration_ms, summary_json, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    cycleNumber,
    triggerSource,
    status,
    missionsTotal,
    missionsSucceeded,
    missionsFailed,
    knowledgePublished,
    mapProposalsCreated,
    bountiesFound,
    indexNowSubmitted,
    '0.00',
    durationMs,
    JSON.stringify(summary),
    createdAt,
  );

  return summary;
}

export function getScheduledSwarmCycleHistory(db, { limit = 15 } = {}) {
  ensureScheduledSwarmCycleSchema(db);
  const capped = Math.max(1, Math.min(50, Math.floor(Number(limit) || 15)));
  const rows = db
    .prepare(
      `SELECT id, cycle_number, trigger_source, status,
              missions_total, missions_succeeded, missions_failed,
              knowledge_published, map_proposals_created, bounties_found, indexnow_submitted,
              cost_sar, duration_ms, summary_json, created_at
       FROM scheduled_swarm_cycles
       ORDER BY cycle_number DESC
       LIMIT ?`,
    )
    .all(capped);

  const totals = db
    .prepare(
      `SELECT COUNT(*) AS totalCycles,
              COALESCE(SUM(missions_succeeded), 0) AS totalMissionsSucceeded,
              COALESCE(SUM(knowledge_published), 0) AS totalKnowledgePublished,
              COALESCE(SUM(map_proposals_created), 0) AS totalMapProposalsCreated,
              COALESCE(SUM(bounties_found), 0) AS totalBountiesFound,
              COALESCE(SUM(indexnow_submitted), 0) AS totalIndexNowSubmitted
       FROM scheduled_swarm_cycles`,
    )
    .get();

  const nextNum = nextCycleNumber(db);
  const nextRotation = resolveCycleRotation(nextNum);

  return {
    totalCycles: Number(totals?.totalCycles || 0),
    totalMissionsSucceeded: Number(totals?.totalMissionsSucceeded || 0),
    totalKnowledgePublished: Number(totals?.totalKnowledgePublished || 0),
    totalMapProposalsCreated: Number(totals?.totalMapProposalsCreated || 0),
    totalBountiesFound: Number(totals?.totalBountiesFound || 0),
    totalIndexNowSubmitted: Number(totals?.totalIndexNowSubmitted || 0),
    lastCycleAt: rows[0]?.created_at ?? null,
    nextCycleNumber: nextNum,
    nextRotation: {
      city: nextRotation.city,
      sector: nextRotation.sector,
      marketingWorld: nextRotation.marketingTarget.world,
      marketingHost: nextRotation.marketingTarget.host,
    },
    cycles: rows.map((row) => {
      let parsed = null;
      try {
        parsed = JSON.parse(row.summary_json);
      } catch {
        parsed = null;
      }
      return {
        id: row.id,
        cycleNumber: row.cycle_number,
        triggerSource: row.trigger_source,
        status: row.status,
        missionsTotal: row.missions_total,
        missionsSucceeded: row.missions_succeeded,
        missionsFailed: row.missions_failed,
        knowledgePublished: row.knowledge_published,
        mapProposalsCreated: row.map_proposals_created,
        bountiesFound: row.bounties_found,
        indexNowSubmitted: row.indexnow_submitted,
        costSar: row.cost_sar,
        durationMs: row.duration_ms,
        createdAt: row.created_at,
        rotation: parsed?.rotation ?? null,
        results: Array.isArray(parsed?.results) ? parsed.results : [],
      };
    }),
  };
}
