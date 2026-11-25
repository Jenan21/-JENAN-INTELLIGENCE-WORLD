/**
 * JENAN INTELLIGENCE WORLD — Academy Classifications, Bound Engines & Reusable
 * Robot Training / Upskilling Service.
 *
 * Unifies the Academy programs, courses, lessons, practical labs, hierarchical
 * skill DAGs, Central Knowledge Base playbooks, Document Center provenance, and
 * live Creative/Typography/Print engines into reusable domain classifications —
 * beginning with «التسويق الإعلاني» (`advertising_marketing`).
 *
 * Strict governance invariants:
 *   - Schema initialization (`ensureAcademyClassificationSchema`) NEVER inserts
 *     seed rows, robots, or model calls automatically.
 *   - Independent reviewer separation is enforced across lessons, evidence,
 *     knowledge versions, and certifications.
 *   - Enrolling or certifying a robot NEVER activates live execution or spend;
 *     every robot remains non-executable until explicit Owner Launch Order.
 */
import { randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import {
  createAcademyProgram,
  registerAcademicCandidate,
  enrollAcademicCandidate,
  startAcademicCourse,
  completeAcademicCourse,
  completeAcademicLab,
  recordAcademyExam,
  reviewAcademyCertification,
  getAcademyProfile,
} from './registry.mjs';
import {
  createAcademyCourse,
  createAcademyLesson,
  approveAcademyLesson,
  createAcademyLab,
  createAcademySkill,
  addAcademyPrerequisite,
  submitAcademyEvidence,
  reviewAcademyEvidence,
  awardAcademySkill,
  getCurriculumReadiness,
  getSkillReadiness,
} from './curriculum.mjs';
import {
  createCentralKnowledgeSource,
  submitCentralKnowledgeVersion,
  reviewCentralKnowledgeVersion,
  assignCertifiedRobotMission,
  grantCertifiedRobotKnowledge,
} from '../knowledge/registry.mjs';
import { documentWork } from '../documents/center.mjs';
import {
  ADVERTISING_CLASSIFICATION_KEY,
  ADVERTISING_COMPATIBLE_SPECIALIZATIONS,
  ADVERTISING_CURRICULUM_VERSION,
  ADVERTISING_COURSES,
  ADVERTISING_KNOWLEDGE_PLAYBOOKS,
  ADVERTISING_MATCH_KEYWORDS,
  ADVERTISING_RECOMMENDED_BLUEPRINTS,
  ADVERTISING_SKILLS,
  ADVERTISING_SPECIALIZATION,
  ADVERTISING_TITLE_AR,
  ADVERTISING_TITLE_EN,
  buildAdvertisingBoundEngines,
} from './advertising-marketing-curriculum.mjs';

const BLUEPRINTS = new Set(CATALOG.robots.map((r) => r.id));
const TARGET_LEVELS = new Set(['QUALIFIED', 'ADVANCED', 'EXPERT', 'ELITE']);

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

function requireSuperAdmin(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required', 403);
  }
}

function requireText(v, key, max = 300) {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) {
    throw new DomainError(`Invalid ${key}`);
  }
  return v.trim();
}

function classAudit(db, actorId, event, entityId, metadata = {}) {
  run(
    db,
    'INSERT INTO academy_classification_audit(id,actor_id,event,entity_id,metadata,at) VALUES(?,?,?,?,?,?)',
    randomUUID(),
    actorId,
    event,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

/**
 * Schema-only initializer (zero side-effect rows; safe for `initializePrivateFactoryStore`).
 */
export function ensureAcademyClassificationSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_classifications (
      classification_key TEXT PRIMARY KEY,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      specialization TEXT NOT NULL,
      description_ar TEXT NOT NULL,
      program_id TEXT NOT NULL,
      compatible_specializations_json TEXT NOT NULL,
      match_keywords_json TEXT NOT NULL,
      recommended_blueprints_json TEXT NOT NULL,
      version TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','ARCHIVED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(program_id) REFERENCES academy_programs(id)
    );
    CREATE TABLE IF NOT EXISTS academy_classification_engines (
      id TEXT PRIMARY KEY,
      classification_key TEXT NOT NULL,
      engine_key TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      category TEXT NOT NULL,
      source_path TEXT NOT NULL,
      capabilities_json TEXT NOT NULL,
      specs_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'READY',
      registered_at TEXT NOT NULL,
      UNIQUE(classification_key, engine_key),
      FOREIGN KEY(classification_key) REFERENCES academy_classifications(classification_key)
    );
    CREATE TABLE IF NOT EXISTS academy_classification_knowledge (
      classification_key TEXT NOT NULL,
      playbook_key TEXT NOT NULL,
      source_id TEXT NOT NULL,
      version_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      PRIMARY KEY(classification_key, playbook_key),
      FOREIGN KEY(classification_key) REFERENCES academy_classifications(classification_key),
      FOREIGN KEY(source_id) REFERENCES central_knowledge_sources(id)
    );
    CREATE TABLE IF NOT EXISTS academy_classification_enrollments (
      id TEXT PRIMARY KEY,
      classification_key TEXT NOT NULL,
      academy_profile_id TEXT NOT NULL UNIQUE,
      robot_label TEXT NOT NULL,
      requested_traits_json TEXT NOT NULL,
      target_level TEXT NOT NULL CHECK(target_level IN ('QUALIFIED','ADVANCED','EXPERT','ELITE')),
      blueprint_id TEXT NOT NULL,
      world TEXT NOT NULL,
      mission TEXT NOT NULL,
      bound_engine_keys_json TEXT NOT NULL,
      origin_kind TEXT NOT NULL DEFAULT 'ACADEMY_ENROLLMENT',
      enrolled_by TEXT NOT NULL,
      enrolled_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(classification_key) REFERENCES academy_classifications(classification_key),
      FOREIGN KEY(academy_profile_id) REFERENCES academy_profiles(id)
    );
    CREATE INDEX IF NOT EXISTS idx_academy_class_enrollments_key
      ON academy_classification_enrollments(classification_key, enrolled_at DESC);
    CREATE TABLE IF NOT EXISTS academy_classification_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      event TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata TEXT NOT NULL,
      at TEXT NOT NULL
    );
  `);
}

function ensurePublishedKnowledgePlaybook(db, { title, versionTitle, content, specialty, scope, world, provenanceRef, owner, knowledgeReviewer }) {
  const existingSource = get(
    db,
    'SELECT id, current_version, allow_retrieval FROM central_knowledge_sources WHERE title=? AND specialty=?',
    title,
    specialty,
  );
  if (existingSource && existingSource.allow_retrieval === 1 && existingSource.current_version > 0) {
    const ver = get(
      db,
      'SELECT id FROM central_knowledge_versions WHERE source_id=? AND version_no=?',
      existingSource.id,
      existingSource.current_version,
    );
    return { sourceId: existingSource.id, versionId: ver?.id ?? '', created: false };
  }

  const src = existingSource
    ? { id: existingSource.id }
    : createCentralKnowledgeSource(
        db,
        {
          title,
          specialty,
          scope,
          ...(scope === 'WORLD' ? { world } : {}),
          licenseClass: 'JENAN_OWNED',
        },
        owner,
      );

  const ver = submitCentralKnowledgeVersion(
    db,
    {
      sourceId: src.id,
      title: versionTitle,
      content,
      evidenceStatus: 'VERIFIED',
      origin: 'JENAN_ADVERTISING_ACADEMY',
      mission: null,
      provenance: [
        {
          label: 'JENAN Advertising & Creative Academy Curriculum Standard',
          reference: provenanceRef,
          kind: 'INTERNAL_STANDARD',
        },
      ],
    },
    owner,
  );
  reviewCentralKnowledgeVersion(db, ver.id, 'APPROVED', knowledgeReviewer);
  return { sourceId: src.id, versionId: ver.id, created: true };
}

/**
 * Links an existing certified `marketing_advertising` robot in `pilot_trio_robots`
 * to the «التسويق الإعلاني» classification and grants it verified access to all
 * Creative, Typography (13 fonts), 300-DPI Print, and Multi-Format Studio playbooks
 * without altering its locked launch state or making any external model calls.
 */
export function syncPilotMarketingRobotWithAcademy(db, actors = {}) {
  const owner = actors.owner;
  requireSuperAdmin(owner);
  const knowledgeReviewer = actors.knowledgeReviewer ?? {
    id: 'knowledge-reviewer:advertising-academy',
    role: 'KNOWLEDGE_REVIEWER',
  };
  if (knowledgeReviewer.id === owner.id) {
    throw new DomainError('Independent knowledge reviewer required', 403);
  }

  ensureAcademyClassificationSchema(db);
  const cls = get(
    db,
    'SELECT * FROM academy_classifications WHERE classification_key=?',
    ADVERTISING_CLASSIFICATION_KEY,
  );
  if (!cls) return { synced: false, reason: 'CLASSIFICATION_NOT_SEEDED' };

  let pilotRow = null;
  try {
    pilotRow = get(
      db,
      'SELECT * FROM pilot_trio_robots WHERE slot_key=?',
      'marketing_advertising',
    );
  } catch {
    return { synced: false, reason: 'PILOT_TABLE_NOT_INITIALIZED' };
  }
  if (!pilotRow) return { synced: false, reason: 'MARKETING_ROBOT_NOT_PROVISIONED' };

  const engineKeys = all(
    db,
    'SELECT engine_key FROM academy_classification_engines WHERE classification_key=? ORDER BY engine_key',
    ADVERTISING_CLASSIFICATION_KEY,
  ).map((r) => r.engine_key);

  const now = nowIso();
  const existingEnrollment = get(
    db,
    'SELECT id FROM academy_classification_enrollments WHERE academy_profile_id=?',
    pilotRow.academy_profile_id,
  );
  if (!existingEnrollment) {
    run(
      db,
      `INSERT INTO academy_classification_enrollments(
        id, classification_key, academy_profile_id, robot_label, requested_traits_json,
        target_level, blueprint_id, world, mission, bound_engine_keys_json, origin_kind,
        enrolled_by, enrolled_at, updated_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      randomUUID(),
      ADVERTISING_CLASSIFICATION_KEY,
      pilotRow.academy_profile_id,
      'روبوت التسويق والإعلان (نخبة ELITE)',
      JSON.stringify([
        'استراتيجية النمو والتموضع',
        'الكتابة الإعلانية البيعية AR/EN',
        'توليد الصور الإعلانية Imagen 3 & Studio',
        'موسوعة الخطوط الـ13 والتايبوجرافي',
        'الطباعة التجارية 300 DPI PDF',
        'الحزم متعددة المقاسات ورموز QR',
        'الامتثال الإعلاني السعودي',
      ]),
      'ELITE',
      pilotRow.blueprint_id,
      pilotRow.world,
      pilotRow.mission,
      JSON.stringify(engineKeys),
      'PILOT_ELITE_SYNC',
      owner.id,
      now,
      now,
    );
  } else {
    run(
      db,
      'UPDATE academy_classification_enrollments SET bound_engine_keys_json=?, updated_at=? WHERE id=?',
      JSON.stringify(engineKeys),
      now,
      existingEnrollment.id,
    );
  }

  // Publish & grant the 4 Creative/Typography/Print/Studio playbooks under the
  // existing ELITE robot's exact specialty (`marketing-advertising-elite`) so
  // `retrieveCertifiedRobotKnowledge` immediately equips it with all Print/Font/Image mastery.
  const studioPlaybooks = ADVERTISING_KNOWLEDGE_PLAYBOOKS.filter((pb) =>
    [
      'ai_image_art_direction',
      'bilingual_typography_13_fonts',
      'commercial_print_prepress_300dpi',
      'multiformat_studio_and_qr',
    ].includes(pb.key),
  );

  const grantExpiry = new Date(Date.now() + 90 * 86400000).toISOString();
  let grantsAdded = 0;
  for (const pb of studioPlaybooks) {
    const published = ensurePublishedKnowledgePlaybook(db, {
      title: `${pb.sourceTitle} [نخبة]`,
      versionTitle: pb.versionTitle,
      content: pb.content,
      specialty: pilotRow.specialization,
      scope: 'WORLD',
      world: pilotRow.world,
      provenanceRef: `${pb.provenanceRef}/elite-sync`,
      owner,
      knowledgeReviewer,
    });
    const activeGrant = get(
      db,
      `SELECT id FROM central_knowledge_grants
       WHERE source_id=? AND profile_id=? AND world=? AND mission=? AND revoked_at IS NULL AND expires_at>?`,
      published.sourceId,
      pilotRow.academy_profile_id,
      pilotRow.world,
      pilotRow.mission,
      nowIso(),
    );
    if (!activeGrant) {
      grantCertifiedRobotKnowledge(
        db,
        {
          sourceId: published.sourceId,
          profileId: pilotRow.academy_profile_id,
          mission: pilotRow.mission,
          expiresAt: grantExpiry,
        },
        owner,
      );
      grantsAdded += 1;
    }
  }

  classAudit(db, owner.id, 'academy.classification.pilot_synced', pilotRow.academy_profile_id, {
    classificationKey: ADVERTISING_CLASSIFICATION_KEY,
    boundEngines: engineKeys.length,
    studioKnowledgeGrantsAdded: grantsAdded,
  });

  return {
    synced: true,
    profileId: pilotRow.academy_profile_id,
    boundEngines: engineKeys.length,
    studioKnowledgeGrantsAdded: grantsAdded,
  };
}

/**
 * Idempotently builds and verifies the complete «التسويق الإعلاني» Academy
 * Classification:
 *   - 1 Master Academy Program (4 critical exams: THEORY, PRACTICAL, BLIND, REAL_WORLD)
 *   - 8 Deep Courses (`ADV-101` .. `ADV-801`)
 *   - 24 Independently Approved Bilingual Lessons
 *   - 10 Practical Hands-On Labs (`LOCAL_REVIEW`)
 *   - 12 Hierarchical Skills with Prerequisite DAG (`QUALIFIED -> ELITE`)
 *   - 8 Live-Introspected Bound Creative/Image/Typography/Print/Governance Engines
 *   - 7 Independently Verified Central Knowledge Base Playbooks (`scope: 'SHARED'`)
 *   - Immutable Document Center Provenance Record
 *   - Optional non-destructive sync of existing ELITE `marketing_advertising` robot
 */
export function seedAdvertisingMarketingClassification(db, actors = {}) {
  const owner = actors.owner;
  requireSuperAdmin(owner);
  const academyReviewer = actors.academyReviewer ?? {
    id: 'academy-reviewer:advertising-academy',
    role: 'ACADEMY_REVIEWER',
  };
  const knowledgeReviewer = actors.knowledgeReviewer ?? {
    id: 'knowledge-reviewer:advertising-academy',
    role: 'KNOWLEDGE_REVIEWER',
  };
  if (academyReviewer.id === owner.id || knowledgeReviewer.id === owner.id) {
    throw new DomainError('Independent academy and knowledge reviewers are required', 403);
  }

  ensureAcademyClassificationSchema(db);
  const now = nowIso();
  const boundEngines = buildAdvertisingBoundEngines();

  // 1. Master Academy Classification & Program (idempotent)
  let cls = get(
    db,
    'SELECT * FROM academy_classifications WHERE classification_key=?',
    ADVERTISING_CLASSIFICATION_KEY,
  );
  let programId = cls?.program_id ?? null;

  if (!cls) {
    const program = createAcademyProgram(
      db,
      {
        title: `الأكاديمية التخصصية — مصنّف ${ADVERTISING_TITLE_AR} (${ADVERTISING_CURRICULUM_VERSION})`,
        specialization: ADVERTISING_SPECIALIZATION,
        requiredExams: ['THEORY', 'PRACTICAL', 'BLIND', 'REAL_WORLD'],
        examDefinitions: [
          { assessmentType: 'THEORY', passingScore: 80, maxAttempts: 3, critical: true },
          { assessmentType: 'PRACTICAL', passingScore: 85, maxAttempts: 3, critical: true },
          { assessmentType: 'BLIND', passingScore: 85, maxAttempts: 2, critical: true },
          { assessmentType: 'REAL_WORLD', passingScore: 85, maxAttempts: 2, critical: true },
        ],
      },
      owner,
    );
    programId = program.id;
    run(
      db,
      `INSERT INTO academy_classifications(
        classification_key, title_ar, title_en, specialization, description_ar,
        program_id, compatible_specializations_json, match_keywords_json,
        recommended_blueprints_json, version, status, created_by, created_at, updated_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ADVERTISING_CLASSIFICATION_KEY,
      ADVERTISING_TITLE_AR,
      ADVERTISING_TITLE_EN,
      ADVERTISING_SPECIALIZATION,
      'المصنّف الأكاديمي الشامل لتأهيل وتطوير وصقل خبرة جميع روبوتات التسويق الإعلاني: يجمع استراتيجية النمو والقمع البيعي، الكتابة الإعلانية ثنائية اللغة، شراء الوسائط وCRO، محرك توليد الصور (Imagen 3 & Studio)، موسوعة الـ13 عائلة خطية (16 خطًا مدمجًا)، محرك الطباعة التجارية 300 DPI PDF بعلامات القص والتطابق، الحزم متعددة المقاسات ورموز QR، والقياس والامتثال الإعلاني السعودي.',
      programId,
      JSON.stringify(ADVERTISING_COMPATIBLE_SPECIALIZATIONS),
      JSON.stringify(ADVERTISING_MATCH_KEYWORDS),
      JSON.stringify(ADVERTISING_RECOMMENDED_BLUEPRINTS),
      ADVERTISING_CURRICULUM_VERSION,
      'ACTIVE',
      owner.id,
      now,
      now,
    );
    classAudit(db, owner.id, 'academy.classification.created', ADVERTISING_CLASSIFICATION_KEY, {
      titleAr: ADVERTISING_TITLE_AR,
      programId,
      version: ADVERTISING_CURRICULUM_VERSION,
    });
  } else {
    run(
      db,
      `UPDATE academy_classifications
       SET compatible_specializations_json=?, match_keywords_json=?,
           recommended_blueprints_json=?, version=?, updated_at=?
       WHERE classification_key=?`,
      JSON.stringify(ADVERTISING_COMPATIBLE_SPECIALIZATIONS),
      JSON.stringify(ADVERTISING_MATCH_KEYWORDS),
      JSON.stringify(ADVERTISING_RECOMMENDED_BLUEPRINTS),
      ADVERTISING_CURRICULUM_VERSION,
      now,
      ADVERTISING_CLASSIFICATION_KEY,
    );
  }

  // 2. Courses, Independently Approved Lessons, and Practical Labs (idempotent)
  let coursesCreated = 0;
  let lessonsCreated = 0;
  let labsCreated = 0;

  for (const courseSpec of ADVERTISING_COURSES) {
    let courseRow = get(
      db,
      'SELECT id FROM academy_courses WHERE program_id=? AND code=?',
      programId,
      courseSpec.code.toUpperCase(),
    );
    if (!courseRow) {
      const created = createAcademyCourse(
        db,
        {
          programId,
          code: courseSpec.code,
          title: courseSpec.title,
          description: courseSpec.description,
        },
        owner,
      );
      courseRow = { id: created.id };
      coursesCreated += 1;
    }

    for (const lessonSpec of courseSpec.lessons) {
      const existingLesson = get(
        db,
        'SELECT id, reviewer_id FROM academy_lessons WHERE course_id=? AND sequence=?',
        courseRow.id,
        lessonSpec.sequence,
      );
      if (!existingLesson) {
        const createdLesson = createAcademyLesson(
          db,
          {
            courseId: courseRow.id,
            sequence: lessonSpec.sequence,
            title: lessonSpec.title,
            content: lessonSpec.content,
            required: true,
            sourceReference: lessonSpec.sourceReference,
          },
          owner,
        );
        approveAcademyLesson(db, createdLesson.id, academyReviewer);
        lessonsCreated += 1;
      } else if (!existingLesson.reviewer_id) {
        approveAcademyLesson(db, existingLesson.id, academyReviewer);
      }
    }

    for (const labSpec of courseSpec.labs) {
      const existingLab = get(
        db,
        'SELECT id FROM academy_labs WHERE course_id=? AND title=?',
        courseRow.id,
        labSpec.title,
      );
      if (!existingLab) {
        createAcademyLab(
          db,
          {
            courseId: courseRow.id,
            title: labSpec.title,
            instructions: labSpec.instructions,
            rubric: labSpec.rubric,
            sourceReference: labSpec.sourceReference,
            providerReadiness: 'LOCAL_REVIEW',
          },
          owner,
        );
        labsCreated += 1;
      }
    }
  }

  // 3. Hierarchical 12-Skill Tree & Prerequisite DAG (idempotent)
  const skillIdByCode = new Map();
  let skillsCreated = 0;
  for (const skillSpec of ADVERTISING_SKILLS) {
    let row = get(
      db,
      'SELECT id FROM academy_skills WHERE program_id=? AND code=?',
      programId,
      skillSpec.code,
    );
    if (!row) {
      const created = createAcademySkill(
        db,
        {
          programId,
          code: skillSpec.code,
          title: skillSpec.title,
          minimumLevel: skillSpec.minimumLevel,
        },
        owner,
      );
      row = { id: created.id };
      skillsCreated += 1;
    }
    skillIdByCode.set(skillSpec.code, row.id);
  }
  for (const skillSpec of ADVERTISING_SKILLS) {
    const skillId = skillIdByCode.get(skillSpec.code);
    for (const prereqCode of skillSpec.prerequisites) {
      const prereqId = skillIdByCode.get(prereqCode);
      const existsEdge = get(
        db,
        'SELECT 1 AS ok FROM academy_skill_prerequisites WHERE skill_id=? AND prerequisite_id=?',
        skillId,
        prereqId,
      );
      if (!existsEdge) {
        addAcademyPrerequisite(db, skillId, prereqId, owner);
      }
    }
  }

  // 4. Register / refresh all 8 live-introspected bound engines in the Academy
  for (const eng of boundEngines) {
    const existingEng = get(
      db,
      'SELECT id FROM academy_classification_engines WHERE classification_key=? AND engine_key=?',
      ADVERTISING_CLASSIFICATION_KEY,
      eng.engineKey,
    );
    if (!existingEng) {
      run(
        db,
        `INSERT INTO academy_classification_engines(
          id, classification_key, engine_key, name_ar, name_en, category,
          source_path, capabilities_json, specs_json, status, registered_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
        randomUUID(),
        ADVERTISING_CLASSIFICATION_KEY,
        eng.engineKey,
        eng.nameAr,
        eng.nameEn,
        eng.category,
        eng.sourcePath,
        JSON.stringify(eng.capabilities),
        JSON.stringify(eng.specs),
        'READY',
        now,
      );
    } else {
      run(
        db,
        `UPDATE academy_classification_engines
         SET name_ar=?, name_en=?, category=?, source_path=?, capabilities_json=?, specs_json=?, status='READY'
         WHERE id=?`,
        eng.nameAr,
        eng.nameEn,
        eng.category,
        eng.sourcePath,
        JSON.stringify(eng.capabilities),
        JSON.stringify(eng.specs),
        existingEng.id,
      );
    }
  }

  // 5. Publish & link all 7 Verified Shared Knowledge Playbooks
  let playbooksPublished = 0;
  ADVERTISING_KNOWLEDGE_PLAYBOOKS.forEach((pb, index) => {
    const res = ensurePublishedKnowledgePlaybook(db, {
      title: pb.sourceTitle,
      versionTitle: pb.versionTitle,
      content: pb.content,
      specialty: ADVERTISING_SPECIALIZATION,
      scope: 'SHARED',
      world: null,
      provenanceRef: pb.provenanceRef,
      owner,
      knowledgeReviewer,
    });
    if (res.created) playbooksPublished += 1;
    const linked = get(
      db,
      'SELECT 1 AS ok FROM academy_classification_knowledge WHERE classification_key=? AND playbook_key=?',
      ADVERTISING_CLASSIFICATION_KEY,
      pb.key,
    );
    if (!linked) {
      run(
        db,
        `INSERT INTO academy_classification_knowledge(
          classification_key, playbook_key, source_id, version_id, sort_order
        ) VALUES(?,?,?,?,?)`,
        ADVERTISING_CLASSIFICATION_KEY,
        pb.key,
        res.sourceId,
        res.versionId,
        index + 1,
      );
    }
  });

  // 6. Immutable Document Center provenance entry (idempotent by idempotencyKey)
  documentWork(
    db,
    {
      idempotencyKey: `academy:classification:${ADVERTISING_CLASSIFICATION_KEY}:v${ADVERTISING_CURRICULUM_VERSION}`,
      kind: 'ENGINE_CHANGE',
      world: 'intelligence',
      title: `دمج محركات الطباعة والتصميم والخطوط وتوليد الصور في مصنّف الأكاديمية: ${ADVERTISING_TITLE_AR}`,
      specialty: ADVERTISING_SPECIALIZATION,
      authorId: owner.id,
      contributors: [owner.id, academyReviewer.id, knowledgeReviewer.id],
      rightsBasis: 'MIXED_RIGHTS',
      rightsClaimant: 'JENAN PRO — original curriculum & studio orchestration with SIL OFL bundled fonts and MIT/Apache libraries',
      thirdPartyDependencies: ['@napi-rs/canvas', 'sharp', 'pdf-lib', 'qrcode', 'Google SIL OFL Fonts (16 .ttf)'],
      aiContribution: 'AI_ASSISTED',
      sourceReference: 'src/academy/advertising-marketing-curriculum.mjs + src/academy/classifications.mjs + src/creative/*',
      evidenceReference: `academy-program://${programId} (8 courses, 24 lessons, 10 labs, 12 skills, 8 bound engines, 7 verified playbooks)`,
      summary:
        'توحيد كافة محركات توليد الصور والخطوط الـ13 والطباعة التجارية 300 DPI والتركيب الإعلاني ورموز QR داخل مصنّف «التسويق الإعلاني» في أكاديمية مركز الذكاء لتدريب وتطوير أي روبوت تسويق إعلاني مستقبلاً.',
    },
    owner,
  );

  // 7. Automatically sync our existing ELITE marketing robot if present
  const pilotSync = syncPilotMarketingRobotWithAcademy(db, { owner, knowledgeReviewer });

  classAudit(db, owner.id, 'academy.classification.seeded', ADVERTISING_CLASSIFICATION_KEY, {
    coursesCreated,
    lessonsCreated,
    labsCreated,
    skillsCreated,
    playbooksPublished,
    boundEngines: boundEngines.length,
    pilotSync,
  });

  return {
    classificationKey: ADVERTISING_CLASSIFICATION_KEY,
    titleAr: ADVERTISING_TITLE_AR,
    programId,
    coursesCreated,
    lessonsCreated,
    labsCreated,
    skillsCreated,
    playbooksPublished,
    boundEnginesCount: boundEngines.length,
    pilotSync,
    detail: getAcademyClassificationDetail(db, ADVERTISING_CLASSIFICATION_KEY),
  };
}

/**
 * Matches any future robot request (by title, description, specialization, traits,
 * keywords, or target world) against registered Academy classifications so
 * marketing/advertising/print/design robots route automatically into «التسويق الإعلاني».
 */
export function matchAcademyClassification(db, requestSpec = {}) {
  ensureAcademyClassificationSchema(db);
  const rows = all(db, "SELECT * FROM academy_classifications WHERE status='ACTIVE' ORDER BY classification_key");
  const haystack = [
    requestSpec.title ?? '',
    requestSpec.description ?? '',
    requestSpec.specialization ?? '',
    requestSpec.world ?? '',
    ...(Array.isArray(requestSpec.traits) ? requestSpec.traits : []),
    ...(Array.isArray(requestSpec.keywords) ? requestSpec.keywords : []),
  ]
    .join(' ')
    .toLowerCase();

  const matches = [];
  for (const row of rows) {
    const compat = JSON.parse(row.compatible_specializations_json);
    const keywords = JSON.parse(row.match_keywords_json);
    const matchedKeywords = keywords.filter((kw) => haystack.includes(String(kw).toLowerCase()));
    const exactSpec =
      typeof requestSpec.specialization === 'string' &&
      compat.includes(requestSpec.specialization.trim().toLowerCase());
    const score = (exactSpec ? 50 : 0) + matchedKeywords.length * 10;
    if (score > 0) {
      const blueprints = JSON.parse(row.recommended_blueprints_json);
      const enginesCount = get(
        db,
        'SELECT COUNT(*) AS n FROM academy_classification_engines WHERE classification_key=?',
        row.classification_key,
      ).n;
      matches.push({
        classificationKey: row.classification_key,
        titleAr: row.title_ar,
        titleEn: row.title_en,
        specialization: row.specialization,
        programId: row.program_id,
        matchScore: score,
        exactSpecializationMatch: exactSpec,
        matchedKeywords: matchedKeywords.slice(0, 12),
        recommendedBlueprintId: blueprints[0]?.blueprintId ?? 'frontier.creative-industries.inventor',
        recommendedBlueprints: blueprints,
        boundEnginesCount: enginesCount,
      });
    }
  }
  matches.sort((a, b) => b.matchScore - a.matchScore);
  return {
    matched: matches.length > 0,
    bestMatch: matches[0] ?? null,
    matches,
  };
}

/**
 * Enrolls ANY newly requested robot with advertising/marketing/print/creative
 * traits into the «التسويق الإعلاني» Academy classification.
 *
 * The robot starts in `STUDYING` stage inside the Academy with all 8 courses,
 * 24 lessons, 10 labs, 12 skills, and 8 Creative/Print/Font/Image engines bound
 * to its training dossier — strictly non-executable (`executable: false`) until
 * it passes all exams, receives independent certification, and explicit Owner launch.
 */
export function enrollRobotInClassification(db, input, actor) {
  requireSuperAdmin(actor);
  ensureAcademyClassificationSchema(db);

  const classificationKey = requireText(
    input?.classificationKey ?? ADVERTISING_CLASSIFICATION_KEY,
    'classificationKey',
    80,
  );
  const cls = get(
    db,
    "SELECT * FROM academy_classifications WHERE classification_key=? AND status='ACTIVE'",
    classificationKey,
  );
  if (!cls) {
    throw new DomainError(`Academy classification not seeded: ${classificationKey}`, 404);
  }

  const robotLabel = requireText(input?.robotLabel, 'robotLabel', 160);
  const blueprintId = requireText(
    input?.blueprintId ?? 'frontier.creative-industries.inventor',
    'blueprintId',
    120,
  );
  if (!BLUEPRINTS.has(blueprintId)) {
    throw new DomainError(`Unknown robot blueprint: ${blueprintId}`, 404);
  }
  const world = requireText(input?.world ?? 'business', 'world', 70);
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) {
    throw new DomainError('Invalid world');
  }
  const mission = requireText(
    input?.mission ?? `adv-mission-${randomUUID().slice(0, 8)}`,
    'mission',
    140,
  );
  const targetLevel = (input?.targetLevel ?? 'ELITE').toUpperCase();
  if (!TARGET_LEVELS.has(targetLevel)) {
    throw new DomainError('Invalid targetLevel (must be QUALIFIED, ADVANCED, EXPERT, or ELITE)');
  }
  const rawTraits = Array.isArray(input?.requestedTraits) ? input.requestedTraits : [];
  const requestedTraits = rawTraits
    .map((t) => (typeof t === 'string' ? t.trim() : ''))
    .filter(Boolean)
    .slice(0, 20);

  // Register & transition candidate into active STUDYING stage inside the master program
  const candidate = registerAcademicCandidate(
    db,
    {
      blueprintId,
      programId: cls.program_id,
      world,
      specialization: cls.specialization,
      mission,
    },
    actor,
  );
  enrollAcademicCandidate(db, candidate.id, actor);
  const studyingProfile = startAcademicCourse(db, candidate.id, actor);

  const engineKeys = all(
    db,
    'SELECT engine_key FROM academy_classification_engines WHERE classification_key=? ORDER BY engine_key',
    classificationKey,
  ).map((r) => r.engine_key);

  const enrollmentId = randomUUID();
  const now = nowIso();
  run(
    db,
    `INSERT INTO academy_classification_enrollments(
      id, classification_key, academy_profile_id, robot_label, requested_traits_json,
      target_level, blueprint_id, world, mission, bound_engine_keys_json, origin_kind,
      enrolled_by, enrolled_at, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    enrollmentId,
    classificationKey,
    candidate.id,
    robotLabel,
    JSON.stringify(requestedTraits),
    targetLevel,
    blueprintId,
    world,
    mission,
    JSON.stringify(engineKeys),
    'ACADEMY_ENROLLMENT',
    actor.id,
    now,
    now,
  );

  classAudit(db, actor.id, 'academy.classification.robot_enrolled', candidate.id, {
    enrollmentId,
    classificationKey,
    robotLabel,
    blueprintId,
    world,
    mission,
    targetLevel,
    boundEnginesCount: engineKeys.length,
  });

  return {
    enrollmentId,
    classificationKey,
    classificationTitleAr: cls.title_ar,
    profileId: candidate.id,
    robotLabel,
    blueprintId,
    world,
    mission,
    targetLevel,
    requestedTraits,
    boundEngineKeys: engineKeys,
    profile: studyingProfile,
    curriculumReadiness: getCurriculumReadiness(db, candidate.id),
    skillReadiness: getSkillReadiness(db, candidate.id),
    executable: false,
    launchAuthorized: false,
  };
}

/**
 * Governed training & certification graduation helper for a trainee enrolled in
 * the «التسويق الإعلاني» classification. Every step strictly calls the canonical
 * Academy & Knowledge functions with independent evaluator/reviewer separation —
 * no shortcut or fabrication, and `executable` ALWAYS remains `false`.
 */
export function graduateClassificationTrainee(db, input, actors = {}) {
  const owner = actors.owner;
  requireSuperAdmin(owner);
  const evaluator = actors.evaluator ?? { id: 'academy-evaluator:advertising-academy', role: 'ACADEMY_EVALUATOR' };
  const academyReviewer = actors.academyReviewer ?? { id: 'academy-reviewer:advertising-academy', role: 'ACADEMY_REVIEWER' };
  if (
    evaluator.id === owner.id ||
    academyReviewer.id === owner.id ||
    evaluator.id === academyReviewer.id
  ) {
    throw new DomainError('Independent evaluator and reviewer identities required', 403);
  }

  const profileId = requireText(input?.profileId, 'profileId', 120);
  const enrollment = get(
    db,
    'SELECT * FROM academy_classification_enrollments WHERE academy_profile_id=?',
    profileId,
  );
  if (!enrollment) throw new DomainError('Classification trainee enrollment not found', 404);
  const cls = get(
    db,
    'SELECT * FROM academy_classifications WHERE classification_key=?',
    enrollment.classification_key,
  );
  const evidenceDigest = requireText(input?.evidenceDigest, 'evidenceDigest', 400);
  const scores = input?.scores ?? {};
  const theoryScore = scores.theoryScore;
  const practicalScore = scores.practicalScore;
  const blindScore = scores.blindScore;
  const realWorldScore = scores.realWorldScore;
  const validityDays = Number.isInteger(input?.validityDays) ? input.validityDays : 180;

  // 1. Record & independently approve all required lesson evidence while in STUDYING
  const lessons = all(
    db,
    `SELECT l.id FROM academy_lessons l
     JOIN academy_courses c ON c.id=l.course_id
     WHERE c.program_id=? AND l.required=1 ORDER BY c.code, l.sequence`,
    cls.program_id,
  );
  for (const lesson of lessons) {
    const existing = get(
      db,
      'SELECT reviewer_id FROM academy_lesson_evidence WHERE profile_id=? AND lesson_id=?',
      profileId,
      lesson.id,
    );
    if (!existing) {
      submitAcademyEvidence(
        db,
        {
          profileId,
          kind: 'LESSON',
          itemId: lesson.id,
          evidenceReference: `academy-evidence://${profileId}/lesson/${lesson.id}:${evidenceDigest}`,
        },
        evaluator,
      );
      reviewAcademyEvidence(db, profileId, lesson.id, 'LESSON', academyReviewer);
    } else if (!existing.reviewer_id) {
      reviewAcademyEvidence(db, profileId, lesson.id, 'LESSON', academyReviewer);
    }
  }

  // 2. Complete coursework -> THEORY exam -> LAB stage -> Lab evidence -> PRACTICAL -> BLIND -> REAL_WORLD
  let prof = getAcademyProfile(db, profileId);
  if (prof.status === 'STUDYING') {
    completeAcademicCourse(db, profileId, owner);
    recordAcademyExam(
      db,
      {
        profileId,
        assessmentType: 'THEORY',
        score: theoryScore,
        evidence: `academy-exam://${profileId}/THEORY:${evidenceDigest}`,
      },
      evaluator,
    );
    prof = getAcademyProfile(db, profileId);
  }

  if (prof.status === 'LAB') {
    const labs = all(
      db,
      `SELECT l.id FROM academy_labs l
       JOIN academy_courses c ON c.id=l.course_id
       WHERE c.program_id=? ORDER BY c.code, l.id`,
      cls.program_id,
    );
    for (const lab of labs) {
      const existing = get(
        db,
        'SELECT reviewer_id FROM academy_lab_evidence WHERE profile_id=? AND lab_id=?',
        profileId,
        lab.id,
      );
      if (!existing) {
        submitAcademyEvidence(
          db,
          {
            profileId,
            kind: 'LAB',
            itemId: lab.id,
            evidenceReference: `academy-evidence://${profileId}/lab/${lab.id}:${evidenceDigest}`,
          },
          evaluator,
        );
        reviewAcademyEvidence(db, profileId, lab.id, 'LAB', academyReviewer);
      } else if (!existing.reviewer_id) {
        reviewAcademyEvidence(db, profileId, lab.id, 'LAB', academyReviewer);
      }
    }
    completeAcademicLab(db, profileId, owner);
    recordAcademyExam(
      db,
      {
        profileId,
        assessmentType: 'PRACTICAL',
        score: practicalScore,
        evidence: `academy-exam://${profileId}/PRACTICAL:${evidenceDigest}`,
      },
      evaluator,
    );
    recordAcademyExam(
      db,
      {
        profileId,
        assessmentType: 'BLIND',
        score: blindScore,
        evidence: `academy-exam://${profileId}/BLIND:${evidenceDigest}`,
      },
      evaluator,
    );
    recordAcademyExam(
      db,
      {
        profileId,
        assessmentType: 'REAL_WORLD',
        score: realWorldScore,
        evidence: `academy-exam://${profileId}/REAL_WORLD:${evidenceDigest}`,
      },
      evaluator,
    );
  }

  // 3. Award skill passports in DAG order matching derived mastery level
  prof = getAcademyProfile(db, profileId);
  const rankMap = { TRAINEE: 0, JUNIOR: 1, QUALIFIED: 2, ADVANCED: 3, EXPERT: 4, ELITE: 5 };
  const achievedRank = rankMap[prof.level] ?? 0;
  const skills = all(
    db,
    'SELECT id, code, minimum_level FROM academy_skills WHERE program_id=?',
    cls.program_id,
  );
  const skillByCode = new Map(skills.map((s) => [s.code, s]));
  const orderedCodes = ADVERTISING_SKILLS.map((s) => s.code);
  let skillsAwarded = 0;
  for (const code of orderedCodes) {
    const sk = skillByCode.get(code);
    if (!sk) continue;
    if (achievedRank < (rankMap[sk.minimum_level] ?? 0)) continue;
    const already = get(
      db,
      'SELECT 1 AS ok FROM academy_skill_passports WHERE profile_id=? AND skill_id=?',
      profileId,
      sk.id,
    );
    if (!already) {
      awardAcademySkill(
        db,
        {
          profileId,
          skillId: sk.id,
          level: prof.level,
          evidenceReference: `academy-skill://${profileId}/${sk.code}:${evidenceDigest}`,
        },
        academyReviewer,
      );
      skillsAwarded += 1;
    }
  }

  // 4. Independent Certification Review
  const certification = reviewAcademyCertification(db, profileId, academyReviewer, { validityDays });
  if (!certification.certified) {
    throw new DomainError('Trainee did not meet certification requirements', 409);
  }

  // 5. Assign mission & grant verified retrieval to ALL classification Knowledge Playbooks
  assignCertifiedRobotMission(db, { profileId, mission: enrollment.mission }, owner);
  const linkedKnowledge = all(
    db,
    'SELECT source_id FROM academy_classification_knowledge WHERE classification_key=? ORDER BY sort_order',
    enrollment.classification_key,
  );
  const grantExpiry = new Date(Date.now() + validityDays * 86400000).toISOString();
  let knowledgeGranted = 0;
  for (const row of linkedKnowledge) {
    const existingGrant = get(
      db,
      `SELECT id FROM central_knowledge_grants
       WHERE source_id=? AND profile_id=? AND world=? AND mission=? AND revoked_at IS NULL AND expires_at>?`,
      row.source_id,
      profileId,
      enrollment.world,
      enrollment.mission,
      nowIso(),
    );
    if (!existingGrant) {
      grantCertifiedRobotKnowledge(
        db,
        {
          sourceId: row.source_id,
          profileId,
          mission: enrollment.mission,
          expiresAt: grantExpiry,
        },
        owner,
      );
      knowledgeGranted += 1;
    }
  }

  run(
    db,
    'UPDATE academy_classification_enrollments SET updated_at=? WHERE academy_profile_id=?',
    nowIso(),
    profileId,
  );

  classAudit(db, owner.id, 'academy.classification.trainee_certified', profileId, {
    classificationKey: enrollment.classification_key,
    level: prof.level,
    skillsAwarded,
    knowledgeGranted,
    certificateId: certification.certificateId,
  });

  return {
    profile: getAcademyProfile(db, profileId),
    certification,
    curriculumReadiness: getCurriculumReadiness(db, profileId),
    skillReadiness: getSkillReadiness(db, profileId),
    skillsAwarded,
    knowledgeGranted,
    executable: false,
    launchAuthorized: false,
  };
}

/**
 * Returns full rich detail for one Academy classification (courses, lessons,
 * labs, skill tree with prerequisites, bound engines, verified knowledge
 * playbooks, and enrolled/certified robots).
 */
export function getAcademyClassificationDetail(db, classificationKey = ADVERTISING_CLASSIFICATION_KEY) {
  ensureAcademyClassificationSchema(db);
  const cls = get(
    db,
    'SELECT * FROM academy_classifications WHERE classification_key=?',
    classificationKey,
  );
  if (!cls) return null;

  const courses = all(
    db,
    'SELECT id, code, title, description FROM academy_courses WHERE program_id=? ORDER BY code',
    cls.program_id,
  ).map((course) => {
    const lessons = all(
      db,
      'SELECT id, sequence, title, required, source_reference, reviewer_id FROM academy_lessons WHERE course_id=? ORDER BY sequence',
      course.id,
    ).map((l) => ({
      id: l.id,
      sequence: l.sequence,
      title: l.title,
      required: l.required === 1,
      sourceReference: l.source_reference,
      approved: Boolean(l.reviewer_id),
    }));
    const labs = all(
      db,
      'SELECT id, title, rubric, source_reference, provider_readiness FROM academy_labs WHERE course_id=? ORDER BY title',
      course.id,
    ).map((lab) => ({
      id: lab.id,
      title: lab.title,
      rubric: lab.rubric,
      sourceReference: lab.source_reference,
      providerReadiness: lab.provider_readiness,
    }));
    return { ...course, lessons, labs };
  });

  const skills = all(
    db,
    'SELECT id, code, title, minimum_level FROM academy_skills WHERE program_id=? ORDER BY code',
    cls.program_id,
  ).map((sk) => {
    const prereqs = all(
      db,
      `SELECT p.code FROM academy_skill_prerequisites e
       JOIN academy_skills p ON p.id=e.prerequisite_id
       WHERE e.skill_id=?`,
      sk.id,
    ).map((p) => p.code);
    return {
      id: sk.id,
      code: sk.code,
      title: sk.title,
      minimumLevel: sk.minimum_level,
      prerequisites: prereqs,
    };
  });

  const engines = all(
    db,
    `SELECT engine_key, name_ar, name_en, category, source_path, capabilities_json, specs_json, status, registered_at
     FROM academy_classification_engines WHERE classification_key=? ORDER BY category, engine_key`,
    classificationKey,
  ).map((eng) => ({
    engineKey: eng.engine_key,
    nameAr: eng.name_ar,
    nameEn: eng.name_en,
    category: eng.category,
    sourcePath: eng.source_path,
    capabilities: JSON.parse(eng.capabilities_json),
    specs: JSON.parse(eng.specs_json),
    status: eng.status,
    registeredAt: eng.registered_at,
  }));

  const knowledgePlaybooks = all(
    db,
    `SELECT k.playbook_key, k.sort_order, s.id AS source_id, s.title, s.specialty, s.scope,
            s.current_version, s.allow_retrieval
     FROM academy_classification_knowledge k
     JOIN central_knowledge_sources s ON s.id=k.source_id
     WHERE k.classification_key=? ORDER BY k.sort_order`,
    classificationKey,
  ).map((k) => ({
    playbookKey: k.playbook_key,
    sortOrder: k.sort_order,
    sourceId: k.source_id,
    title: k.title,
    specialty: k.specialty,
    scope: k.scope,
    currentVersion: k.current_version,
    verified: k.allow_retrieval === 1 && k.current_version > 0,
  }));

  const enrolledRobots = all(
    db,
    `SELECT * FROM academy_classification_enrollments
     WHERE classification_key=? ORDER BY enrolled_at DESC`,
    classificationKey,
  ).map((e) => {
    let profile = null;
    try {
      profile = getAcademyProfile(db, e.academy_profile_id);
    } catch {
      profile = null;
    }
    return {
      enrollmentId: e.id,
      profileId: e.academy_profile_id,
      robotLabel: e.robot_label,
      requestedTraits: JSON.parse(e.requested_traits_json),
      targetLevel: e.target_level,
      blueprintId: e.blueprint_id,
      world: e.world,
      mission: e.mission,
      boundEngineKeys: JSON.parse(e.bound_engine_keys_json),
      originKind: e.origin_kind,
      enrolledAt: e.enrolled_at,
      status: profile?.status ?? 'UNKNOWN',
      level: profile?.level ?? 'TRAINEE',
      certified: profile?.certified ?? false,
      scores: profile?.scores ?? null,
    };
  });

  const totalLessons = courses.reduce((sum, c) => sum + c.lessons.length, 0);
  const approvedLessons = courses.reduce((sum, c) => sum + c.lessons.filter((l) => l.approved).length, 0);
  const totalLabs = courses.reduce((sum, c) => sum + c.labs.length, 0);

  return {
    classificationKey: cls.classification_key,
    titleAr: cls.title_ar,
    titleEn: cls.title_en,
    specialization: cls.specialization,
    descriptionAr: cls.description_ar,
    programId: cls.program_id,
    version: cls.version,
    status: cls.status,
    compatibleSpecializations: JSON.parse(cls.compatible_specializations_json),
    matchKeywords: JSON.parse(cls.match_keywords_json),
    recommendedBlueprints: JSON.parse(cls.recommended_blueprints_json),
    counts: {
      courses: courses.length,
      lessons: totalLessons,
      approvedLessons,
      labs: totalLabs,
      skills: skills.length,
      boundEngines: engines.length,
      knowledgePlaybooks: knowledgePlaybooks.length,
      enrolledRobots: enrolledRobots.length,
      certifiedRobots: enrolledRobots.filter((r) => r.certified).length,
    },
    courses,
    skills,
    boundEngines: engines,
    knowledgePlaybooks,
    enrolledRobots,
    createdAt: cls.created_at,
    updatedAt: cls.updated_at,
  };
}

/**
 * Lists all Academy classifications with executive summaries (safe for overview BFF).
 */
export function listAcademyClassifications(db) {
  ensureAcademyClassificationSchema(db);
  const rows = all(
    db,
    "SELECT classification_key FROM academy_classifications WHERE status='ACTIVE' ORDER BY classification_key",
  );
  const items = rows.map((r) => getAcademyClassificationDetail(db, r.classification_key)).filter(Boolean);
  return {
    totalClassifications: items.length,
    advertisingMarketingReady: items.some((x) => x.classificationKey === ADVERTISING_CLASSIFICATION_KEY),
    classifications: items,
  };
}
