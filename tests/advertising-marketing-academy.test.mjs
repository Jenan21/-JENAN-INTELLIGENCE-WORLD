import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import {
  seedAdvertisingMarketingClassification,
  getAcademyClassificationDetail,
  listAcademyClassifications,
  matchAcademyClassification,
  enrollRobotInClassification,
  graduateClassificationTrainee,
} from '../src/academy/classifications.mjs';
import { ADVERTISING_CLASSIFICATION_KEY, ADVERTISING_TITLE_AR } from '../src/academy/advertising-marketing-curriculum.mjs';
import { retrieveCertifiedRobotKnowledge } from '../src/knowledge/registry.mjs';
import { verifyDocumentChain } from '../src/documents/center.mjs';
import { provisionPilotTrio } from '../src/factory/pilot-trio.mjs';
import { createServer } from '../src/server.mjs';
import { createPilotTrioPortalClient } from '../src/bridge-client.mjs';

const OWNER = { id: 'owner-super-admin-1', role: 'SUPER_ADMIN' };
const EVALUATOR = { id: 'academy-evaluator-independent-1', role: 'ACADEMY_EVALUATOR' };
const ACADEMY_REVIEWER = { id: 'academy-reviewer-independent-1', role: 'ACADEMY_REVIEWER' };
const KNOWLEDGE_REVIEWER = { id: 'knowledge-reviewer-independent-1', role: 'KNOWLEDGE_REVIEWER' };

test('seeding «التسويق الإعلاني» classification is rich, verified, idempotent, and leaves zero robots launched', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    const seeded = seedAdvertisingMarketingClassification(db, {
      owner: OWNER,
      academyReviewer: ACADEMY_REVIEWER,
      knowledgeReviewer: KNOWLEDGE_REVIEWER,
    });

    assert.equal(seeded.classificationKey, ADVERTISING_CLASSIFICATION_KEY);
    assert.equal(seeded.titleAr, ADVERTISING_TITLE_AR);
    assert.equal(seeded.coursesCreated, 8);
    assert.equal(seeded.lessonsCreated, 24);
    assert.equal(seeded.labsCreated, 10);
    assert.equal(seeded.skillsCreated, 12);
    assert.equal(seeded.playbooksPublished, 7);
    assert.equal(seeded.boundEnginesCount, 8);

    const detail = getAcademyClassificationDetail(db, ADVERTISING_CLASSIFICATION_KEY);
    assert.ok(detail);
    assert.equal(detail.titleAr, 'التسويق الإعلاني');
    assert.equal(detail.counts.courses, 8);
    assert.equal(detail.counts.lessons, 24);
    assert.equal(detail.counts.approvedLessons, 24);
    assert.equal(detail.counts.labs, 10);
    assert.equal(detail.counts.skills, 12);
    assert.equal(detail.counts.boundEngines, 8);
    assert.equal(detail.counts.knowledgePlaybooks, 7);
    assert.ok(detail.knowledgePlaybooks.every((pb) => pb.verified === true));

    // Verify real live-introspected font & print engine bindings (zero fabrication)
    const fontEngine = detail.boundEngines.find((e) => e.engineKey === 'creative.font_registry');
    const printEngine = detail.boundEngines.find((e) => e.engineKey === 'creative.print_engine');
    const imageEngine = detail.boundEngines.find((e) => e.engineKey === 'creative.image_provider');
    assert.ok(fontEngine && fontEngine.specs.availableFamilies >= 13);
    assert.ok(printEngine && printEngine.specs.printFormatsCount === 6 && printEngine.specs.dpiStandard === 300);
    assert.ok(imageEngine && imageEngine.specs.models.some((m) => m.modelKey === 'imagen-3.0-generate-002'));

    // Verify Document Center hash chain integrity
    const chain = verifyDocumentChain(db);
    assert.equal(chain.valid, true);
    assert.ok(chain.checked >= 1);

    // Verify zero automatic activation or external model calls
    const snap = privateFactorySnapshot(db);
    assert.equal(snap.academyClassifications, 1);
    assert.equal(snap.academyClassificationEngines, 8);
    assert.equal(snap.academyCourses, 8);
    assert.equal(snap.academyLessons, 24);
    assert.equal(snap.academyLabs, 10);
    assert.equal(snap.academySkills, 12);
    assert.equal(snap.externalModelCalls, 0);
    assert.equal(snap.automaticTasksStarted, 0);

    // Idempotent second run creates zero duplicates
    const second = seedAdvertisingMarketingClassification(db, {
      owner: OWNER,
      academyReviewer: ACADEMY_REVIEWER,
      knowledgeReviewer: KNOWLEDGE_REVIEWER,
    });
    assert.equal(second.coursesCreated, 0);
    assert.equal(second.lessonsCreated, 0);
    assert.equal(second.labsCreated, 0);
    assert.equal(second.skillsCreated, 0);
    assert.equal(second.playbooksPublished, 0);
  } finally {
    db.close();
  }
});

test('auto-matcher routes future Arabic & English marketing/print/creative robot requests to «التسويق الإعلاني»', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    seedAdvertisingMarketingClassification(db, {
      owner: OWNER,
      academyReviewer: ACADEMY_REVIEWER,
      knowledgeReviewer: KNOWLEDGE_REVIEWER,
    });

    const arMatch = matchAcademyClassification(db, {
      title: 'روبوت تصميم مطبوعات وبوسترات وحملات سناب شات',
      description: 'يحتاج إتقان الخطوط العربية والطباعة 300 DPI وكتابة نصوص إعلانية بيعية',
      traits: ['تصميم', 'طباعة', 'تسويق إعلاني'],
    });
    assert.equal(arMatch.matched, true);
    assert.equal(arMatch.bestMatch.classificationKey, ADVERTISING_CLASSIFICATION_KEY);
    assert.equal(arMatch.bestMatch.titleAr, 'التسويق الإعلاني');
    assert.ok(arMatch.bestMatch.matchedKeywords.length >= 4);

    const enMatch = matchAcademyClassification(db, {
      specialization: 'print-production',
      description: 'Commercial poster, typography, and paid social campaign automation',
    });
    assert.equal(enMatch.matched, true);
    assert.equal(enMatch.bestMatch.exactSpecializationMatch, true);
    assert.equal(enMatch.bestMatch.classificationKey, ADVERTISING_CLASSIFICATION_KEY);

    const unrelated = matchAcademyClassification(db, {
      title: 'روبوت مطابقة فواتير ضريبية وجرد مستودعات',
      specialization: 'tax-reconciliation',
      description: 'ZATCA invoice ledger reconciliation only',
    });
    assert.equal(unrelated.matched, false);
  } finally {
    db.close();
  }
});

test('any future marketing/print robot can enroll, train, earn ELITE skills + cert, and retrieve all 7 playbooks while staying locked', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    seedAdvertisingMarketingClassification(db, {
      owner: OWNER,
      academyReviewer: ACADEMY_REVIEWER,
      knowledgeReviewer: KNOWLEDGE_REVIEWER,
    });

    const enrolled = enrollRobotInClassification(
      db,
      {
        classificationKey: ADVERTISING_CLASSIFICATION_KEY,
        robotLabel: 'روبوت تصميم المطبوعات والهوية التجارية 300 DPI',
        blueprintId: 'frontier.industrial-design.inventor',
        world: 'business',
        mission: 'commercial-print-and-brand-identity',
        targetLevel: 'ELITE',
        requestedTraits: ['طباعة 300 DPI', 'خطوط عربية وإنجليزية', 'هوية بصرية', 'رموز QR'],
      },
      OWNER,
    );

    assert.equal(enrolled.executable, false);
    assert.equal(enrolled.launchAuthorized, false);
    assert.equal(enrolled.profile.status, 'STUDYING');
    assert.equal(enrolled.boundEngineKeys.length, 8);
    assert.equal(enrolled.curriculumReadiness.lessonsConfigured, 24);
    assert.equal(enrolled.curriculumReadiness.labsConfigured, 10);
    assert.equal(enrolled.skillReadiness.required, 12);

    // Governed graduation through all lessons, labs, 4 critical exams, 12 DAG skills, independent cert, and 7 playbooks
    const graduated = graduateClassificationTrainee(
      db,
      {
        profileId: enrolled.profileId,
        evidenceDigest: 'sha256:verified-print-and-campaign-portfolio-v1',
        scores: {
          theoryScore: 97,
          practicalScore: 96,
          blindScore: 96,
          realWorldScore: 94,
        },
        validityDays: 180,
      },
      {
        owner: OWNER,
        evaluator: EVALUATOR,
        academyReviewer: ACADEMY_REVIEWER,
      },
    );

    assert.equal(graduated.executable, false);
    assert.equal(graduated.launchAuthorized, false);
    assert.equal(graduated.profile.certified, true);
    assert.equal(graduated.profile.level, 'ELITE');
    assert.equal(graduated.curriculumReadiness.lessonsReady, true);
    assert.equal(graduated.curriculumReadiness.labsReady, true);
    assert.equal(graduated.skillReadiness.ready, true);
    assert.equal(graduated.skillsAwarded, 12);
    assert.equal(graduated.knowledgeGranted, 7);

    // Certified robot retrieves all 7 verified playbooks (including 300-DPI Print, 13-Font Typography, and Imagen 3)
    const retrieved = retrieveCertifiedRobotKnowledge(db, {
      profileId: enrolled.profileId,
      mission: 'commercial-print-and-brand-identity',
      principal: {
        kind: 'ROBOT',
        profileId: enrolled.profileId,
        world: 'business',
        mission: 'commercial-print-and-brand-identity',
      },
    });
    assert.equal(retrieved.length, 7);
    assert.ok(retrieved.some((k) => k.content.includes('300 DPI') && k.content.includes('BleedBox')));
    assert.ok(retrieved.some((k) => k.content.includes('Aref Ruqaa') && k.content.includes('Reem Kufi')));
    assert.ok(retrieved.some((k) => k.content.includes('imagen-3.0-generate-002')));
  } finally {
    db.close();
  }
});

test('Pilot Trio provisioning syncs ELITE marketing robot into «التسويق الإعلاني» & HTTP Owner Bridge exposes full Academy APIs', async () => {
  const portalSecret = 'p'.repeat(64);
  const ownerSecret = 'o'.repeat(64);
  const reviewerSecret = 'r'.repeat(64);
  const { server, db } = createServer({
    dbPath: ':memory:',
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId: OWNER.id,
    worldTokensJSON: JSON.stringify({ business: 'b'.repeat(64) }),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;

  try {
    // Provision all 4 Pilot Trio robots — automatically seeds «التسويق الإعلاني» & syncs ELITE marketing robot
    const provisioned = provisionPilotTrio(db, { validityDays: 90 }, { owner: OWNER });
    assert.equal(provisioned.overview.robots.length, 4);
    assert.equal(provisioned.overview.controls.launchAuthorized, false);

    // Verify existing ELITE marketing robot now retrieves its original 3 playbooks + 4 Creative/Font/Print/Studio playbooks = 7 total!
    const mktRobot = db.prepare("SELECT * FROM pilot_trio_robots WHERE slot_key='marketing_advertising'").get();
    assert.ok(mktRobot);
    assert.equal(mktRobot.state, 'CERTIFIED_READY');
    const mktKnowledge = retrieveCertifiedRobotKnowledge(db, {
      profileId: mktRobot.academy_profile_id,
      mission: mktRobot.mission,
      principal: {
        kind: 'ROBOT',
        profileId: mktRobot.academy_profile_id,
        world: mktRobot.world,
        mission: mktRobot.mission,
      },
    });
    assert.equal(mktKnowledge.length, 7);
    assert.ok(mktKnowledge.some((k) => k.content.includes('print-ready.pdf')));

    // Verify Owner Bridge HTTP endpoints via server-to-server portal client
    const portalClient = createPilotTrioPortalClient({ baseUrl, portalToken: portalSecret });
    const overviewRes = await fetch(`${baseUrl}api/bridge/owner/overview`, {
      headers: { authorization: `Bearer ${portalSecret}` },
    });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.equal(overview.academyClassifications.advertisingMarketingReady, true);
    assert.equal(overview.academyClassifications.classifications[0].titleAr, 'التسويق الإعلاني');

    const listed = await portalClient.getAcademyClassifications();
    assert.equal(listed.totalClassifications, 1);

    const detail = await portalClient.getAcademyClassificationDetail(ADVERTISING_CLASSIFICATION_KEY);
    assert.equal(detail.counts.courses, 8);
    assert.equal(detail.counts.boundEngines, 8);
    assert.equal(detail.counts.enrolledRobots, 1); // ELITE marketing robot synced automatically

    const matched = await portalClient.matchAcademyClassification({
      actor: OWNER,
      title: 'روبوت حملات إعلانية وتصميم بروشورات',
      traits: ['تسويق', 'طباعة'],
    });
    assert.equal(matched.matched, true);
    assert.equal(matched.bestMatch.classificationKey, ADVERTISING_CLASSIFICATION_KEY);

    const enrolled = await portalClient.enrollAdvertisingRobot({
      actor: OWNER,
      robotLabel: 'روبوت سوشيال ميديا وبوسترات ترويجية',
      blueprintId: 'frontier.creative-industries.coordinator',
      world: 'business',
      mission: 'social-promo-factory',
      targetLevel: 'EXPERT',
      requestedTraits: ['سناب شات', 'تيك توك', 'بوسترات A4', 'خطوط عربية'],
    });
    assert.equal(enrolled.enrollment.executable, false);
    assert.equal(enrolled.enrollment.profile.status, 'STUDYING');

    const updatedList = listAcademyClassifications(db);
    assert.equal(updatedList.classifications[0].counts.enrolledRobots, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
