/**
 * JENAN SECRET INTELLIGENCE WORLD — Academy Self-Evolution, Factory-to-Academy
 * Auto-Enrollment & Closed-Loop Robot Rehabilitation / Generation Promotion Engine.
 *
 * Bridges the final gaps between:
 *   - Factory (`factory_robots` + `composed_robot_genomes` + `robot_constitutions`)
 *   - Encyclopedia & Shared Experience Broadcast Hub (`encyclopedia-and-experience-hub.mjs`)
 *   - Academy (`academy_programs`, `academy_profiles`, `academy_courses`, `academy_lessons`,
 *     `academy_curriculum_versions`, `academy_curriculum_proposals`)
 *   - R&D Evolution (`robot_evolutions`, `robot_performance_records`, `robot_retraining_queue`)
 *
 * Capabilities:
 *   1. `registerDynamicAcademyDomain`: dynamically create new colleges/disciplines/programs
 *      in SQLite (no hardcoded array limits — supports Philosophy, Trading, AI, Quantum, etc.).
 *   2. `reviewAndApplyCurriculumProposal`: closes Academy self-evolution loop! Independent
 *      reviewer approves a proposal -> mints APPROVED curriculum version + appends new lessons/skills!
 *   3. `sendFactoryRobotToAcademy`: sends ANY manufactured robot (catalog OR 100% custom genome)
 *      straight from Factory -> Academy, automatically attaching its Encyclopedia bundle AND
 *      inheriting ALL published veteran-robot experiences in its domain!
 *   4. `completeRetrainingAndPromoteRobotGeneration`: closes the R&D rehabilitation & generational
 *      upgrade loop (`generation + 1`, genome upgrade, constitution amendment, suspension lift,
 *      and optional experience broadcast back to the Shared Information Store!).
 */
import { randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import {
  createAcademyProgram,
  ensureAcademySchema,
  registerAcademicCandidate,
} from './registry.mjs';
import {
  approveAcademyLesson,
  createAcademyCourse,
  createAcademyLesson,
  createAcademySkill,
  ensureAcademyCurriculumSchema,
} from './curriculum.mjs';
import { ensureAcademyOperationsSchema } from './evolution-and-operations-service.mjs';
import { ensureRobotProductionEngineSchema } from '../factory/robot-production-engine.mjs';
import {
  ensureCustomGenomeSchema,
  getRobotGenome,
  upgradeRobotGenome,
} from '../factory/custom-genome-composer.mjs';
import {
  amendRobotConstitution,
  ensureRobotConstitutionSchema,
} from '../factory/robot-constitution-engine.mjs';
import { ensureRobotEvolutionSchema } from '../evolution/robot-evolution-and-rd-engine.mjs';
import {
  broadcastRobotExperience,
  ensureEncyclopediaAndExperienceSchema,
  inheritDomainExperiencesForRobot,
  packageEncyclopediaBundleForAcademy,
  registerEncyclopediaDomain,
} from '../knowledge/encyclopedia-and-experience-hub.mjs';

const CATALOG_BLUEPRINTS = new Set(CATALOG.robots.map((r) => r.id));
const DEFAULT_ACADEMIC_TRACK_BLUEPRINT = CATALOG.robots[0]?.id || 'platform.academy.explorer';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_aevo_${++spSeq}`;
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

function requireRole(actor, roles) {
  if (!actor || !roles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Academy evolution authorization required', 403);
  }
}

function cleanText(val, key, max = 240) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

export function ensureAcademySelfEvolutionSchema(db) {
  ensureAcademySchema(db);
  ensureAcademyCurriculumSchema(db);
  ensureAcademyOperationsSchema(db);
  ensureEncyclopediaAndExperienceSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_dynamic_domains (
      domain_key TEXT PRIMARY KEY,
      college_key TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      specialization TEXT NOT NULL,
      default_program_id TEXT NOT NULL REFERENCES academy_programs(id),
      encyclopedia_domain_key TEXT REFERENCES encyclopedia_domains(domain_key),
      curriculum_revision INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','ARCHIVED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academy_factory_enrollments (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL,
      academy_profile_id TEXT NOT NULL REFERENCES academy_profiles(id),
      program_id TEXT NOT NULL REFERENCES academy_programs(id),
      domain_keys_json TEXT NOT NULL DEFAULT '[]',
      encyclopedia_bundle_id TEXT REFERENCES encyclopedia_bundles(id),
      inherited_experience_count INTEGER NOT NULL DEFAULT 0,
      inherited_skills_json TEXT NOT NULL DEFAULT '[]',
      target_level TEXT NOT NULL DEFAULT 'QUALIFIED' CHECK(target_level IN ('QUALIFIED','ADVANCED','EXPERT','ELITE')),
      status TEXT NOT NULL DEFAULT 'ENROLLED' CHECK(status IN ('ENROLLED','STUDYING','CERTIFIED','RETRAINING','GRADUATED')),
      enrolled_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_academy_factory_enroll_robot ON academy_factory_enrollments(robot_id, status);

    CREATE TABLE IF NOT EXISTS academy_self_evolution_log (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      program_id TEXT,
      proposal_id TEXT,
      robot_id TEXT,
      actor_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);
}

function logAcademyEvolution(db, { eventType, programId = null, proposalId = null, robotId = null, actorId, summary, metadata = {} }) {
  run(
    db,
    `INSERT INTO academy_self_evolution_log (id, event_type, program_id, proposal_id, robot_id, actor_id, summary, metadata_json, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    randomUUID(),
    eventType,
    programId,
    proposalId,
    robotId,
    actorId,
    summary,
    JSON.stringify(metadata),
    nowIso(),
  );
}

/**
 * Dynamically expands the Academy with any new college, domain, specialization, and program
 * without any hardcoded code limitation, automatically linking to the Encyclopedia.
 */
export function registerDynamicAcademyDomain(db, input, actor) {
  ensureAcademySelfEvolutionSchema(db);
  requireRole(actor, ['SUPER_ADMIN']);
  assertSovereignSanitizedPayload(input, { context: 'academy.registerDynamicDomain' });

  const domainKey = cleanText(input?.domainKey, 'domainKey', 100).toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,99}$/.test(domainKey)) throw new DomainError('Invalid domainKey slug', 400);
  const collegeKey = cleanText(input?.collegeKey || 'sovereign-studies', 'collegeKey', 80).toLowerCase();
  const titleAr = cleanText(input?.titleAr, 'titleAr', 220);
  const titleEn = cleanText(input?.titleEn || input?.titleAr, 'titleEn', 220);
  const specialization = cleanText(input?.specialization || domainKey, 'specialization', 140);

  return transact(db, () => {
    const existing = get(db, 'SELECT * FROM academy_dynamic_domains WHERE domain_key=?', domainKey);
    if (existing) {
      return Object.freeze({
        domainKey: existing.domain_key,
        collegeKey: existing.college_key,
        titleAr: existing.title_ar,
        titleEn: existing.title_en,
        specialization: existing.specialization,
        programId: existing.default_program_id,
        encyclopediaDomainKey: existing.encyclopedia_domain_key,
        curriculumRevision: existing.curriculum_revision,
        created: false,
      });
    }

    // Ensure matching Encyclopedia domain exists
    const encKey = input?.encyclopediaDomainKey ? String(input.encyclopediaDomainKey).toLowerCase() : domainKey;
    const encExists = get(db, 'SELECT domain_key FROM encyclopedia_domains WHERE domain_key=?', encKey);
    if (!encExists) {
      registerEncyclopediaDomain(
        db,
        {
          domainKey: encKey,
          titleAr,
          titleEn,
          category: collegeKey.toUpperCase(),
          descriptionAr: input?.descriptionAr || titleAr,
          subdisciplines: input?.subdisciplines ?? [specialization],
          upsert: true,
        },
        actor,
      );
    }

    const program = createAcademyProgram(
      db,
      {
        title: `برنامج الأكاديمية — ${titleAr}`,
        specialization,
        requiredExams: input?.requiredExams ?? ['THEORY', 'PRACTICAL', 'BLIND', 'REAL_WORLD'],
      },
      actor,
    );

    const ts = nowIso();
    run(
      db,
      `INSERT INTO academy_dynamic_domains (
        domain_key, college_key, title_ar, title_en, specialization, default_program_id,
        encyclopedia_domain_key, curriculum_revision, status, created_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,1,'ACTIVE',?,?,?)`,
      domainKey,
      collegeKey,
      titleAr,
      titleEn,
      specialization,
      program.id,
      encKey,
      actor.id,
      ts,
      ts,
    );

    logAcademyEvolution(db, {
      eventType: 'ACADEMY_DOMAIN_CREATED',
      programId: program.id,
      actorId: actor.id,
      summary: `Registered dynamic academy domain '${domainKey}' (${titleAr})`,
      metadata: { domainKey, collegeKey, specialization, encyclopediaDomainKey: encKey },
    });

    return Object.freeze({
      domainKey,
      collegeKey,
      titleAr,
      titleEn,
      specialization,
      programId: program.id,
      encyclopediaDomainKey: encKey,
      curriculumRevision: 1,
      created: true,
    });
  });
}

/**
 * Academy Self-Development Loop:
 * An independent reviewer reviews a `academy_curriculum_proposals` entry; on APPROVED,
 * mints a new APPROVED `academy_curriculum_versions` version, appends any new courses/lessons/skills,
 * bumps the domain's curriculum_revision, and records the Academy evolution audit event!
 */
export function reviewAndApplyCurriculumProposal(db, input, reviewer) {
  ensureAcademySelfEvolutionSchema(db);
  requireRole(reviewer, ['SUPER_ADMIN', 'ACADEMY_REVIEWER']);
  assertSovereignSanitizedPayload(input, { context: 'academy.reviewCurriculumProposal' });

  const proposalId = cleanText(input?.proposalId, 'proposalId', 140);
  const decision = String(input?.decision || '').toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(decision)) {
    throw new DomainError("decision must be 'APPROVED' or 'REJECTED'", 400);
  }

  return transact(db, () => {
    const prop = get(db, 'SELECT * FROM academy_curriculum_proposals WHERE id=?', proposalId);
    if (!prop) throw new DomainError('Curriculum change proposal not found', 404);
    if (prop.status !== 'PROPOSED') throw new DomainError('Curriculum proposal already reviewed', 409);
    if (prop.proposed_by === reviewer.id) {
      throw new DomainError('Independent reviewer required: proposer cannot approve own curriculum evolution', 403);
    }

    const ts = nowIso();
    run(
      db,
      `UPDATE academy_curriculum_proposals SET status=?, reviewed_by=?, reviewed_at=? WHERE id=?`,
      decision,
      reviewer.id,
      ts,
      proposalId,
    );

    if (decision === 'REJECTED') {
      logAcademyEvolution(db, {
        eventType: 'CURRICULUM_PROPOSAL_REJECTED',
        programId: prop.program_id,
        proposalId,
        actorId: reviewer.id,
        summary: `Rejected curriculum proposal: ${prop.title}`,
      });
      return Object.freeze({ proposalId, status: 'REJECTED', reviewedBy: reviewer.id, reviewedAt: ts });
    }

    // Mint a new APPROVED curriculum version & supersede older APPROVED versions to ARCHIVED
    const latestVer = get(
      db,
      'SELECT COALESCE(MAX(version), 0) AS v FROM academy_curriculum_versions WHERE program_id=?',
      prop.program_id,
    ).v;
    const nextVersion = latestVer + 1;
    const versionId = randomUUID();
    run(
      db,
      `UPDATE academy_curriculum_versions SET status='ARCHIVED' WHERE program_id=? AND status='APPROVED'`,
      prop.program_id,
    );
    run(
      db,
      `INSERT INTO academy_curriculum_versions (id, program_id, version, change_summary, source, status, created_by, created_at)
       VALUES (?,?,?,?,?,'APPROVED',?,?)`,
      versionId,
      prop.program_id,
      nextVersion,
      `${prop.title}: ${prop.rationale}`.slice(0, 2000),
      prop.source_experience_id ? `experience:${prop.source_experience_id}` : `proposal:${proposalId}`,
      reviewer.id,
      ts,
    );
    run(db, `UPDATE academy_curriculum_proposals SET curriculum_version_id=? WHERE id=?`, versionId, proposalId);

    // Optional automatic addition of new course/lessons/skills bundled with the approved evolution
    let addedCourses = 0;
    let addedLessons = 0;
    let addedSkills = 0;
    const authorActor = { id: prop.proposed_by, role: 'SUPER_ADMIN' };

    if (Array.isArray(input?.newLessons) && input.newLessons.length > 0) {
      let course = get(db, 'SELECT id FROM academy_courses WHERE program_id=? ORDER BY created_at DESC LIMIT 1', prop.program_id);
      if (!course) {
        course = createAcademyCourse(
          db,
          {
            programId: prop.program_id,
            code: `EVO-V${nextVersion}`,
            title: `تحديث المنهج v${nextVersion} — ${prop.title}`,
            description: prop.rationale,
          },
          authorActor,
        );
        addedCourses += 1;
      }
      const maxSeq = get(db, 'SELECT COALESCE(MAX(sequence), 0) AS s FROM academy_lessons WHERE course_id=?', course.id).s;
      input.newLessons.forEach((l, i) => {
        const created = createAcademyLesson(
          db,
          {
            courseId: course.id,
            sequence: maxSeq + i + 1,
            title: cleanText(l.title, `newLessons[${i}].title`, 220),
            content: cleanText(l.content, `newLessons[${i}].content`, 50_000),
            sourceReference: cleanText(l.sourceReference || `curriculum-evolution:v${nextVersion}`, 'sourceReference', 500),
          },
          authorActor,
        );
        approveAcademyLesson(db, created.id, reviewer);
        addedLessons += 1;
      });
    }

    if (Array.isArray(input?.newSkills) && input.newSkills.length > 0) {
      for (const sk of input.newSkills) {
        const code = cleanText(sk.code, 'skill.code', 80).toUpperCase();
        if (!get(db, 'SELECT id FROM academy_skills WHERE program_id=? AND code=?', prop.program_id, code)) {
          createAcademySkill(
            db,
            {
              programId: prop.program_id,
              code,
              title: cleanText(sk.title, 'skill.title', 200),
              minimumLevel: sk.minimumLevel || 'QUALIFIED',
            },
            authorActor,
          );
          addedSkills += 1;
        }
      }
    }

    run(
      db,
      `UPDATE academy_dynamic_domains SET curriculum_revision = curriculum_revision + 1, updated_at=? WHERE default_program_id=?`,
      ts,
      prop.program_id,
    );

    logAcademyEvolution(db, {
      eventType: 'CURRICULUM_EVOLVED',
      programId: prop.program_id,
      proposalId,
      actorId: reviewer.id,
      summary: `Approved & applied curriculum evolution v${nextVersion}: ${prop.title}`,
      metadata: { versionId, version: nextVersion, addedCourses, addedLessons, addedSkills },
    });

    return Object.freeze({
      proposalId,
      status: 'APPROVED',
      programId: prop.program_id,
      curriculumVersionId: versionId,
      version: nextVersion,
      addedCourses,
      addedLessons,
      addedSkills,
      reviewedBy: reviewer.id,
      reviewedAt: ts,
    });
  });
}

/**
 * Factory -> Encyclopedia -> Experience Hub -> Academy bridge:
 * Sends ANY manufactured robot (catalog or custom-genome) into its matching Academy track,
 * auto-packages its specialty Encyclopedia bundle, and inherits ALL published experiences
 * broadcast by senior robots in the same field!
 */
export function sendFactoryRobotToAcademy(db, input, actor, { env = process.env } = {}) {
  ensureRobotProductionEngineSchema(db);
  ensureCustomGenomeSchema(db);
  ensureAcademySelfEvolutionSchema(db);
  requireRole(actor, ['SUPER_ADMIN']);

  const robotId = cleanText(input?.robotId, 'robotId', 140);
  const robot = get(db, 'SELECT * FROM factory_robots WHERE id=?', robotId);
  if (!robot) throw new DomainError('Factory robot not found', 404);

  const genome = getRobotGenome(db, robotId, { env });
  const targetLevel = ['QUALIFIED', 'ADVANCED', 'EXPERT', 'ELITE'].includes(String(input?.targetLevel || 'QUALIFIED').toUpperCase())
    ? String(input?.targetLevel || 'QUALIFIED').toUpperCase()
    : 'QUALIFIED';

  const domainKeys = [
    ...new Set(
      [
        ...(Array.isArray(input?.domainKeys) ? input.domainKeys : []),
        ...(Array.isArray(genome?.specifications?.domainKeys) ? genome.specifications.domainKeys : []),
      ]
        .map((d) => String(d).trim().toLowerCase())
        .filter(Boolean),
    ),
  ];

  return transact(db, () => {
    // 1. Resolve or dynamically create the Academy Program for the robot's specialization
    let program = get(db, 'SELECT * FROM academy_programs WHERE specialization=? ORDER BY created_at DESC LIMIT 1', robot.specialization);
    if (!program) {
      const dynamicDom = domainKeys[0]
        ? get(db, 'SELECT * FROM academy_dynamic_domains WHERE domain_key=?', domainKeys[0])
        : null;
      if (dynamicDom) {
        program = get(db, 'SELECT * FROM academy_programs WHERE id=?', dynamicDom.default_program_id);
      }
    }
    if (!program) {
      const created = createAcademyProgram(
        db,
        {
          title: `مسار الأكاديمية التخصصي — ${robot.specialization}`,
          specialization: robot.specialization,
          requiredExams: ['THEORY', 'PRACTICAL', 'BLIND', 'REAL_WORLD'],
        },
        actor,
      );
      program = get(db, 'SELECT * FROM academy_programs WHERE id=?', created.id);
    }

    // 2. Register academic candidate profile (supports 100% custom robots cleanly)
    const academicBlueprintId = CATALOG_BLUEPRINTS.has(robot.blueprint_id)
      ? robot.blueprint_id
      : DEFAULT_ACADEMIC_TRACK_BLUEPRINT;
    const candidate = registerAcademicCandidate(
      db,
      {
        blueprintId: academicBlueprintId,
        world: robot.world,
        specialization: program.specialization,
        programId: program.id,
        mission: robot.notes ? robot.notes.slice(0, 140) : robot.team.slice(0, 140),
      },
      actor,
    );

    // Move to ENROLLED immediately so study + encyclopedia + exams can begin
    run(db, `UPDATE academy_profiles SET status='ENROLLED', updated_at=? WHERE id=?`, nowIso(), candidate.id);

    // 3. Package matching Encyclopedia bundle if domainKeys exist & are registered
    let bundle = null;
    const validDomains = domainKeys.filter((dk) =>
      Boolean(get(db, `SELECT 1 AS ok FROM encyclopedia_domains WHERE domain_key=? AND status='ACTIVE'`, dk)),
    );
    if (input?.autoAttachEncyclopedia !== false && validDomains.length > 0) {
      bundle = packageEncyclopediaBundleForAcademy(
        db,
        {
          domainKeys: validDomains,
          specialization: robot.specialization,
          includeBroadcastExperiences: true,
        },
        actor,
        { env },
      );
    }

    // 4. Inherit ALL published experiences & skills broadcast by senior robots in the same domain/specialty!
    let inheritance = null;
    if (input?.autoInheritExperiences !== false && (validDomains.length > 0 || robot.specialization)) {
      inheritance = inheritDomainExperiencesForRobot(
        db,
        {
          targetRobotId: robotId,
          domainKeys: validDomains,
          specializations: [robot.specialization],
        },
        actor,
        { env },
      );
    }

    const enrollmentId = randomUUID();
    const ts = nowIso();
    run(
      db,
      `INSERT INTO academy_factory_enrollments (
        id, robot_id, academy_profile_id, program_id, domain_keys_json,
        encyclopedia_bundle_id, inherited_experience_count, inherited_skills_json,
        target_level, status, enrolled_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,'ENROLLED',?,?,?)`,
      enrollmentId,
      robotId,
      candidate.id,
      program.id,
      JSON.stringify(validDomains),
      bundle?.bundleId ?? null,
      inheritance?.totalInherited ?? 0,
      JSON.stringify(inheritance?.inheritedSkills ?? []),
      targetLevel,
      actor.id,
      ts,
      ts,
    );

    // Link academy_profile_id onto factory_robots (keeping status in REVIEW until certified!)
    run(db, 'UPDATE factory_robots SET academy_profile_id=?, updated_at=? WHERE id=?', candidate.id, ts, robotId);

    logAcademyEvolution(db, {
      eventType: 'FACTORY_ROBOT_ENROLLED_IN_ACADEMY',
      programId: program.id,
      robotId,
      actorId: actor.id,
      summary: `Sent robot '${robot.name}' to Academy with ${bundle?.articleCount ?? 0} encyclopedia articles & ${inheritance?.totalInherited ?? 0} inherited senior experiences`,
      metadata: {
        enrollmentId,
        academyProfileId: candidate.id,
        domainKeys: validDomains,
        encyclopediaBundleId: bundle?.bundleId ?? null,
        inheritedExperiences: inheritance?.totalInherited ?? 0,
      },
    });

    return Object.freeze({
      enrollmentId,
      robotId,
      robotName: robot.name,
      academyProfileId: candidate.id,
      programId: program.id,
      specialization: program.specialization,
      targetLevel,
      domainKeys: validDomains,
      encyclopediaBundle: bundle
        ? Object.freeze({
            bundleId: bundle.bundleId,
            articleCount: bundle.articleCount,
            experienceCount: bundle.experienceCount,
            bundleChecksum: bundle.bundleChecksum,
          })
        : null,
      experienceInheritance: inheritance
        ? Object.freeze({
            totalInherited: inheritance.totalInherited,
            newlyInheritedCount: inheritance.newlyInheritedCount,
            inheritedSkills: inheritance.inheritedSkills,
          })
        : null,
      status: 'ENROLLED',
      executable: false,
    });
  });
}

/**
 * Closes the R&D Rehabilitation & Generational Promotion Cycle:
 *   - Completes any queued retraining entry in `robot_retraining_queue`
 *   - Upgrades the robot's composed genome to `generation + 1` (if genome exists)
 *   - Increments `robot_evolutions` generation counter
 *   - Optionally amends its Constitution
 *   - Lifts suspension (only if robot holds a valid active Academy certification)
 *   - Optionally broadcasts the rehabilitation lessons back into the Shared Experience Hub!
 */
export function completeRetrainingAndPromoteRobotGeneration(db, input, { evaluator, reviewer }, { env = process.env } = {}) {
  ensureRobotProductionEngineSchema(db);
  ensureCustomGenomeSchema(db);
  ensureRobotConstitutionSchema(db);
  ensureRobotEvolutionSchema(db);
  ensureAcademySelfEvolutionSchema(db);

  requireRole(evaluator, ['SUPER_ADMIN', 'ACADEMY_EVALUATOR']);
  requireRole(reviewer, ['SUPER_ADMIN', 'ACADEMY_REVIEWER']);
  if (evaluator.id === reviewer.id) {
    throw new DomainError('Independent evaluator and reviewer required for retraining completion and generation promotion', 403);
  }
  assertSovereignSanitizedPayload(input, { context: 'academy.completeRetrainingAndPromote' });

  const robotId = cleanText(input?.robotId, 'robotId', 140);
  const robot = get(db, 'SELECT * FROM factory_robots WHERE id=?', robotId);
  if (!robot) throw new DomainError('Factory robot not found', 404);
  const retrainingSummary = cleanText(input?.retrainingSummary, 'retrainingSummary', 3000);
  const evidenceRefs = Array.isArray(input?.evidenceRefs) ? input.evidenceRefs.map((e) => cleanText(e, 'evidenceRef', 400)) : [];
  if (evidenceRefs.length === 0) {
    throw new DomainError('Retraining completion requires verifiable evidenceRefs', 400);
  }

  return transact(db, () => {
    const ts = nowIso();

    // 1. Complete pending retraining events for this robot's academy profile
    let resolvedRetraining = 0;
    if (robot.academy_profile_id) {
      resolvedRetraining = run(
        db,
        `UPDATE robot_retraining_events SET status='COMPLETED', completed_at=? WHERE profile_id=? AND status IN ('ASSIGNED','IN_PROGRESS')`,
        ts,
        robot.academy_profile_id,
      ).changes;
    }

    // 2. Upgrade composed genome to generation + 1 if present
    let upgradedGenome = null;
    const currentGenome = getRobotGenome(db, robotId, { env });
    if (currentGenome) {
      upgradedGenome = upgradeRobotGenome(
        db,
        {
          robotId,
          addCatalogGeneIds: input?.addCatalogGeneIds ?? [],
          addCustomGeneIds: input?.addCustomGeneIds ?? [],
          removeGeneIds: input?.removeGeneIds ?? [],
          upsertTraits: input?.upsertTraits ?? [],
          specificationPatch: input?.specificationPatch ?? {},
          rationale: `R&D rehabilitation promotion: ${retrainingSummary.slice(0, 400)}`,
        },
        { id: reviewer.id, role: 'SUPER_ADMIN' },
        { env },
      );
    }

    // 3. Append generational promotion record to `robot_evolutions`
    const latestEvo = get(db, 'SELECT COALESCE(MAX(generation), 1) AS g FROM robot_evolutions WHERE robot_id=?', robotId);
    const nextGen = upgradedGenome ? upgradedGenome.generation : (latestEvo?.g ?? 1) + 1;
    run(
      db,
      `INSERT INTO robot_evolutions (id, robot_id, generation, experience_delta, reason, recorded_at) VALUES (?,?,?,?,?,?)`,
      randomUUID(),
      robotId,
      nextGen,
      10,
      `R&D Retraining & Promotion: ${retrainingSummary.slice(0, 300)}`,
      ts,
    );

    // 4. Optional constitution amendment
    let amendedConstitution = null;
    if (input?.constitutionPatch && typeof input.constitutionPatch === 'object') {
      amendedConstitution = amendRobotConstitution(
        db,
        {
          robotId,
          policyTier: input.constitutionPatch.policyTier ?? null,
          patch: input.constitutionPatch.rules ?? input.constitutionPatch,
          rationale: `Updated after R&D retraining promotion to generation ${nextGen}`,
        },
        { id: reviewer.id, role: 'SUPER_ADMIN' },
        { env },
      );
    }

    // 5. Lift suspension only if robot has valid non-expired academy certification; otherwise stay REVIEW
    let newStatus = robot.status;
    if (robot.academy_profile_id) {
      const cert = get(
        db,
        `SELECT id FROM academy_certifications WHERE profile_id=? AND status='CERTIFIED' AND expires_at > ?`,
        robot.academy_profile_id,
        ts,
      );
      if (cert && (robot.status === 'SUSPENDED' || robot.status === 'REVIEW')) {
        newStatus = 'ACTIVE';
      }
    }
    const nextIntel = Math.min(100, Math.max(robot.intelligence, 75) + 5);
    run(
      db,
      'UPDATE factory_robots SET status=?, intelligence=?, updated_at=? WHERE id=?',
      newStatus,
      nextIntel,
      ts,
      robotId,
    );

    // 6. Optionally broadcast rehabilitation lessons back to the Shared Experience Hub!
    let broadcast = null;
    if (input?.broadcastLessons && input?.domainKey) {
      broadcast = broadcastRobotExperience(
        db,
        {
          sourceRobotId: robotId,
          sourceWorld: robot.world,
          domainKey: input.domainKey,
          specialization: robot.specialization,
          title: `دروس التطوير وإعادة التأهيل — الجيل ${nextGen} (${robot.name})`,
          experienceSummary: retrainingSummary,
          acquiredSkills: input.broadcastLessons.acquiredSkills ?? [],
          lessonsLearned: input.broadcastLessons.lessonsLearned ?? [retrainingSummary],
          pitfallsAvoided: input.broadcastLessons.pitfallsAvoided ?? [],
          evidenceRefs,
          confidenceScore: 90,
          impactLevel: 'HIGH',
        },
        evaluator,
        { env },
      );
    }

    logAcademyEvolution(db, {
      eventType: 'ROBOT_RETRAINED_AND_PROMOTED',
      robotId,
      actorId: reviewer.id,
      summary: `Promoted robot '${robot.name}' to generation ${nextGen} (status=${newStatus})`,
      metadata: {
        resolvedRetraining,
        generation: nextGen,
        evaluatorId: evaluator.id,
        reviewerId: reviewer.id,
        broadcastId: broadcast?.id ?? null,
      },
    });

    return Object.freeze({
      robotId,
      generation: nextGen,
      status: newStatus,
      resolvedRetrainingCount: resolvedRetraining,
      upgradedGenome,
      amendedConstitution,
      experienceBroadcast: broadcast,
      promotedAt: ts,
    });
  });
}

export function getAcademySelfEvolutionSummary(db) {
  ensureAcademySelfEvolutionSchema(db);
  return Object.freeze({
    dynamicDomains: get(db, `SELECT COUNT(*) AS n FROM academy_dynamic_domains WHERE status='ACTIVE'`).n,
    factoryEnrollments: get(db, `SELECT COUNT(*) AS n FROM academy_factory_enrollments`).n,
    evolutionEvents: get(db, `SELECT COUNT(*) AS n FROM academy_self_evolution_log`).n,
    approvedCurriculumVersions: get(db, `SELECT COUNT(*) AS n FROM academy_curriculum_versions WHERE status='APPROVED'`).n,
    pendingCurriculumProposals: get(db, `SELECT COUNT(*) AS n FROM academy_curriculum_proposals WHERE status='PROPOSED'`).n,
  });
}
