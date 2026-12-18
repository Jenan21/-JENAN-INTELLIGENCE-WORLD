/**
 * JENAN INTELLIGENCE WORLD — Mission -> Knowledge Center automatic feed.
 *
 * Every COMPLETED robot mission (internal or external) is turned into a governed experience record:
 *   1. The mission's intent is mapped to a Knowledge Center (encyclopedia) domain (created on first use).
 *   2. The experience is broadcast into the shared pool as PENDING_REVIEW (submitter = mission actor).
 *   3. An independent deterministic Knowledge Curator (separate identity, KNOWLEDGE_REVIEWER role) applies a
 *      quality gate: completed status, verifiable SHA-256 evidence, a real engine deliverable, and no duplicate
 *      lesson fingerprint. Passing records are PUBLISHED; the rest are REJECTED with a reason. Nothing is ever
 *      silently dropped, and the maker-checker rule (submitter != reviewer) of the hub is preserved.
 *   4. When the robot has an Academy profile, the mission outcome updates its reputation (quality/reliability/trust).
 *
 * Provenance is explicit: missions that ran on modeled/default inputs (no real source data supplied) are published as
 * METHODOLOGY experience only and are never labelled as factual field data. The feed never throws into the caller.
 */
import { createHash } from 'node:crypto';
import {
  broadcastRobotExperience,
  registerEncyclopediaDomain,
  reviewExperienceBroadcast,
} from './encyclopedia-and-experience-hub.mjs';
import { recordMissionPerformance } from '../evolution/robot-evolution-and-rd-engine.mjs';

export const KNOWLEDGE_CURATOR = Object.freeze({ id: 'knowledge-curator:sovereign', role: 'KNOWLEDGE_REVIEWER' });

const INTENT_DOMAINS = Object.freeze({
  MARKETING_AND_ACQUISITION: {
    domainKey: 'field-marketing-acquisition',
    titleAr: 'خبرات التسويق وجذب المستخدمين ومنصات التواصل',
    titleEn: 'Marketing, Social Media & User Acquisition Field Experience',
    skills: ['utm-attribution', 'multi-channel-campaign-planning', 'social-post-compliance'],
  },
  SPATIAL_AND_MAP_INTELLIGENCE: {
    domainKey: 'field-spatial-map-intelligence',
    titleAr: 'خبرات الذكاء المكاني وتطوير الخرائط',
    titleEn: 'Spatial & Map Intelligence Field Experience',
    skills: ['catchment-scoring', 'site-suitability', 'spatial-methodology'],
  },
  UI_AND_LANDING_DESIGN: {
    domainKey: 'field-ui-landing-design',
    titleAr: 'خبرات تصميم الواجهات وصفحات الهبوط وتحسين الظهور',
    titleEn: 'UI, Landing Pages & SEO Field Experience',
    skills: ['landing-page-generation', 'seo-readiness', 'csp-compliance'],
  },
  SECURITY_AND_MAINTENANCE: {
    domainKey: 'field-security-maintenance',
    titleAr: 'خبرات الصيانة والأمن وفحص الأنظمة',
    titleEn: 'Security & Maintenance Field Experience',
    skills: ['repository-audit', 'defensive-findings-triage', 'health-scoring'],
  },
  STRATEGIC_OPERATIONS_AND_EXECUTION: {
    domainKey: 'field-strategic-operations',
    titleAr: 'خبرات التخطيط والإشراف والتنفيذ التشغيلي',
    titleEn: 'Strategic Operations, Supervision & Execution Field Experience',
    skills: ['atomic-task-decomposition', 'operational-planning', 'supervision'],
  },
  GROWTH_SPIDER_AND_BOUNTY: {
    domainKey: 'field-growth-search-acquisition',
    titleAr: 'خبرات عنكبوت النمو وصائدي فرص الظهور في محركات البحث',
    titleEn: 'Growth Spider & Search Acquisition Bounty Experience',
    skills: ['seo-crawl-audit', 'growth-bounty-ranking', 'indexnow-submission'],
  },
});

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function safeText(value, max) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function ensureIntentDomain(db, intentDomain, actor) {
  const meta = INTENT_DOMAINS[intentDomain] ?? INTENT_DOMAINS.STRATEGIC_OPERATIONS_AND_EXECUTION;
  const exists = db
    .prepare(`SELECT domain_key FROM encyclopedia_domains WHERE domain_key=? AND status='ACTIVE'`)
    .get(meta.domainKey);
  if (!exists) {
    registerEncyclopediaDomain(
      db,
      {
        domainKey: meta.domainKey,
        titleAr: meta.titleAr,
        titleEn: meta.titleEn,
        category: 'FIELD_EXPERIENCE',
        descriptionAr: `${meta.titleAr} — تتراكم تلقائيًا من مهام روبوتات المصنع الداخلية والخارجية بعد تدقيق أمين المعرفة.`,
        subdisciplines: meta.skills,
        upsert: true,
      },
      { id: actor.id, role: 'SUPER_ADMIN' },
    );
  }
  return meta;
}

/** Detects whether a mission ran purely on modeled/default inputs (no real source data was supplied). */
function resolveProvenance(mission, input) {
  const declared = mission?.executionOutput?.dataProvenance;
  if (typeof declared === 'string' && declared) return declared;
  if (mission.intentDomain !== 'SPATIAL_AND_MAP_INTELLIGENCE') return 'ENGINE_COMPUTED_OUTPUT';
  const supplied = input && typeof input === 'object' && input.sourceData && typeof input.sourceData === 'object';
  return supplied ? 'OWNER_SUPPLIED_SOURCE_DATA' : 'MODELED_DEFAULT_INPUTS';
}

function lessonFingerprint(mission, robot) {
  const output = mission.executionOutput ?? {};
  return sha256(
    JSON.stringify({
      intent: mission.intentDomain,
      specialization: robot?.specialization ?? null,
      engine: output.engineExecuted ?? null,
      hint: output.fingerprintHint ?? null,
      directive: safeText(mission.directiveAr, 400).toLowerCase(),
    }),
  ).slice(0, 24);
}

function summarizeDeliverable(output) {
  if (!output || typeof output !== 'object') return 'لا يوجد مخرج محرك.';
  const parts = [`المحرك المنفّذ: ${output.engineExecuted ?? 'غير محدد'}`];
  if (typeof output.seoReadinessPercent === 'number') parts.push(`جاهزية SEO: ${output.seoReadinessPercent}%`);
  if (typeof output.healthScore === 'number') parts.push(`مؤشر صحة الكود: ${output.healthScore}`);
  if (typeof output.channelsPrepared === 'number') parts.push(`القنوات المجهزة: ${output.channelsPrepared}`);
  if (typeof output.pagesCrawled === 'number') {
    parts.push(`الموقع: ${output.host} · صفحات مفحوصة: ${output.pagesCrawled} · مؤشر الظهور: ${output.healthScore}`);
    const top = Array.isArray(output.bountyBoard) ? output.bountyBoard.slice(0, 3).map((b) => `${b.severity}:${b.code}`).join('، ') : '';
    if (top) parts.push(`أهم الفرص: ${top}`);
  }
  if (output.openData?.counts) {
    const c = output.openData.counts;
    parts.push(`بيانات OpenStreetMap الحية: نقاط اهتمام ${c.poisInRadius} · منافسون ${c.competitorsInRadius} · مبانٍ ${c.buildingsCount} · طرق ${c.roadsCount}`);
  }
  if (output.suitabilityOutput && typeof output.suitabilityOutput === 'object') {
    const s = output.suitabilityOutput;
    const score = s.suitabilityScore ?? s.score ?? s.overallScore;
    if (score !== undefined) parts.push(`درجة الملاءمة: ${score}`);
  }
  if (Array.isArray(output.actionPlanAr)) parts.push(`خطة من ${output.actionPlanAr.length} خطوات`);
  return parts.join(' · ');
}

/**
 * Curator quality gate. Returns { publish: boolean, reason: string }.
 * Deterministic and independent of the submitting identity.
 */
export function curateMissionExperience(db, { mission, fingerprint }) {
  if (mission?.status !== 'COMPLETED') return { publish: false, reason: 'MISSION_NOT_COMPLETED' };
  if (!/^[a-f0-9]{64}$/.test(String(mission.outputSha256 ?? ''))) return { publish: false, reason: 'MISSING_SHA256_EVIDENCE' };
  if (!mission.executionOutput || typeof mission.executionOutput !== 'object' || !mission.executionOutput.engineExecuted) {
    return { publish: false, reason: 'NO_ENGINE_DELIVERABLE' };
  }
  const duplicate = db
    .prepare(
      `SELECT 1 AS ok FROM robot_experience_broadcasts WHERE status='PUBLISHED' AND evidence_refs_json LIKE ? LIMIT 1`,
    )
    .get(`%fingerprint:${fingerprint}%`);
  if (duplicate) return { publish: false, reason: 'DUPLICATE_LESSON_ALREADY_PUBLISHED' };
  return { publish: true, reason: 'QUALITY_GATE_PASSED' };
}

/**
 * Feeds one completed mission into the Knowledge Center. Never throws; returns a report object.
 */
export function feedMissionIntoKnowledgeCenter(db, { mission, input = null, actor, env = process.env }) {
  try {
    if (!mission || mission.status !== 'COMPLETED' || !mission.robot?.id) {
      return { ok: false, skipped: true, reason: 'MISSION_NOT_COMPLETED' };
    }
    if (String(env.JENAN_KNOWLEDGE_AUTO_FEED ?? '1').trim() === '0') {
      return { ok: false, skipped: true, reason: 'AUTO_FEED_DISABLED' };
    }
    const robotRow = db.prepare('SELECT * FROM factory_robots WHERE id=?').get(mission.robot.id);
    const meta = ensureIntentDomain(db, mission.intentDomain, actor);
    const provenance = resolveProvenance(mission, input);
    const fingerprint = lessonFingerprint(mission, robotRow);
    const deliverableSummary = summarizeDeliverable(mission.executionOutput);
    const methodologyOnly = provenance === 'MODELED_DEFAULT_INPUTS';

    const broadcast = broadcastRobotExperience(
      db,
      {
        sourceRobotId: mission.robot.id,
        sourceWorld: safeText(robotRow?.world || mission.robot.world || 'intelligence', 60).toLowerCase() || 'intelligence',
        domainKey: meta.domainKey,
        specialization: safeText(robotRow?.specialization || mission.robot.specialization || meta.domainKey, 150) || meta.domainKey,
        title: safeText(`${mission.robot.name}: ${mission.directiveAr}`, 250),
        experienceSummary: safeText(
          [
            `نُفّذت المهمة لصالح «${mission.targetEntity}» ضمن مسار ${mission.intentDomain}.`,
            deliverableSummary,
            methodologyOnly
              ? 'تنبيه المصدر: نُفّذت على مدخلات نمذجة افتراضية — تُحفظ كخبرة منهجية فقط وليست بيانات ميدانية مؤكدة.'
              : `مصدر المخرج: ${provenance}.`,
            `المدة: ${mission.durationMs ?? 0}ms · التكلفة: ${mission.costSar ?? '0.00'} ريال.`,
          ].join(' '),
          4000,
        ),
        acquiredSkills: meta.skills,
        lessonsLearned: (mission.intuitionSteps || [])
          .map((s) => safeText(`${s.phaseAr ?? ''}: ${s.detailAr ?? ''}`, 900))
          .filter(Boolean)
          .slice(0, 4),
        pitfallsAvoided: methodologyOnly ? ['عدم اعتبار مخرجات النمذجة الافتراضية بيانات ميدانية مؤكدة'] : [],
        evidenceRefs: [
          `mission:${mission.missionId}`,
          `sha256:${mission.outputSha256}`,
          `fingerprint:${fingerprint}`,
          `provenance:${provenance}`,
          ...(mission.executionOutput?.jobId ? [`engine-job:${mission.executionOutput.jobId}`] : []),
        ],
        confidenceScore: methodologyOnly ? 60 : 85,
        impactLevel: methodologyOnly ? 'MEDIUM' : 'HIGH',
      },
      actor,
      { env },
    );

    const verdict = curateMissionExperience(db, { mission, fingerprint });
    const review = reviewExperienceBroadcast(
      db,
      {
        broadcastId: broadcast.id,
        decision: verdict.publish ? 'PUBLISHED' : 'REJECTED',
        reviewNotes: `knowledge-curator: ${verdict.reason}; provenance=${provenance}`,
      },
      KNOWLEDGE_CURATOR,
    );

    let performance = null;
    if (robotRow?.academy_profile_id) {
      try {
        performance = recordMissionPerformance(
          db,
          {
            profileId: robotRow.academy_profile_id,
            robotId: robotRow.id,
            missionId: mission.missionId,
            evidenceId: mission.outputSha256,
            title: safeText(mission.directiveAr, 230) || 'Robot mission',
            outcome: 'SUCCESS',
            complexity: 40,
            qualityScore: methodologyOnly ? 70 : 85,
            risk: 'LOW',
            validated: verdict.publish,
          },
          { id: actor.id, role: 'SUPER_ADMIN' },
        );
      } catch {
        performance = null;
      }
    }

    return {
      ok: true,
      domainKey: meta.domainKey,
      domainTitleAr: meta.titleAr,
      broadcastId: broadcast.id,
      status: review.status,
      curatorReason: verdict.reason,
      provenance,
      reputation: performance?.scores ?? null,
    };
  } catch (error) {
    return { ok: false, skipped: false, reason: error?.code ?? error?.message?.slice(0, 160) ?? 'FEED_FAILED' };
  }
}

/** Compact Knowledge Center view for the owner portal. */
export function getKnowledgeCenterFeedSummary(db, { limit = 8 } = {}) {
  try {
    const count = (sql, ...args) => Number(db.prepare(sql).get(...args)?.n ?? 0);
    const byDomain = db
      .prepare(
        `SELECT b.domain_key AS domainKey, d.title_ar AS titleAr, COUNT(*) AS published
         FROM robot_experience_broadcasts b LEFT JOIN encyclopedia_domains d ON d.domain_key=b.domain_key
         WHERE b.status='PUBLISHED' GROUP BY b.domain_key ORDER BY published DESC LIMIT 20`,
      )
      .all();
    const recent = db
      .prepare(
        `SELECT id, title, domain_key AS domainKey, status, confidence_score AS confidenceScore, review_notes AS reviewNotes, created_at AS createdAt
         FROM robot_experience_broadcasts ORDER BY created_at DESC LIMIT ?`,
      )
      .all(Math.max(1, Math.min(30, Number(limit) || 8)));
    return {
      published: count(`SELECT COUNT(*) AS n FROM robot_experience_broadcasts WHERE status='PUBLISHED'`),
      pending: count(`SELECT COUNT(*) AS n FROM robot_experience_broadcasts WHERE status='PENDING_REVIEW'`),
      rejected: count(`SELECT COUNT(*) AS n FROM robot_experience_broadcasts WHERE status='REJECTED'`),
      inheritances: count(`SELECT COUNT(*) AS n FROM robot_experience_inheritances`),
      byDomain,
      recent,
    };
  } catch {
    return { published: 0, pending: 0, rejected: 0, inheritances: 0, byDomain: [], recent: [] };
  }
}
