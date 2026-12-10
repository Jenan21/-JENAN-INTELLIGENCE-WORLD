import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import {
  CHIEF_EXECUTIVE_DIRECTORS_CATALOG,
  decideAdminRecommendation,
  expandChiefDirectorCouncil,
  getCommandHierarchyCatalog,
  getCommandHierarchyOverview,
  listAdminExecutiveInbox,
  provisionCommandHierarchy,
  runHierarchicalMissionToAdmin,
} from '../src/swarms/robot-command-hierarchy.mjs';
import { setGlobalOrPoolKillSwitch } from '../src/executive/executive-command-service.mjs';
import { generateKey } from '../src/security/crypto-envelope.mjs';
import { verifyEncryptedRecords } from '../src/security/encryption-center-service.mjs';
import { ENCRYPTED_FIELD_PREFIX } from '../src/security/record-cipher.mjs';

const OWNER = { id: 'owner-hierarchy-01', role: 'SUPER_ADMIN' };
const VIEWER = { id: 'viewer-01', role: 'VIEWER' };
const secret = () => randomBytes(32).toString('hex');

test('1. Command Hierarchy Catalog verifies 4 Tiers, 8 Veteran ELITE Chief Directors (4 Internal + 4 External/Excellence), 13 Supervisors, and 56 Specialists at 0.00 SAR', () => {
  const catalog = getCommandHierarchyCatalog();
  assert.equal(catalog.tiers.length, 4);
  assert.equal(catalog.defaultDirectorsCount, 8);
  assert.equal(catalog.internalDirectorsCount, 4);
  assert.equal(catalog.externalDirectorsCount, 4);
  assert.equal(catalog.totalSupervisedSwarms, 13);
  assert.equal(catalog.totalSwarmSpecialists, 56);
  assert.equal(catalog.costGuaranteeSar, '0.00');
  assert.equal(CHIEF_EXECUTIVE_DIRECTORS_CATALOG.length, 8);

  for (const dir of CHIEF_EXECUTIVE_DIRECTORS_CATALOG) {
    assert.ok(dir.veteranIntelligence >= 97, `Director ${dir.directorKey} intelligence must be >= 97`);
    assert.ok(dir.veteranExperienceYearsEq >= 460, `Director ${dir.directorKey} experience must be >= 460`);
  }
});

test('2. Schema invariant: initializePrivateFactoryStore inserts ZERO automatic rows in Command Hierarchy tables', () => {
  const db = openStore();
  try {
    const init = initializePrivateFactoryStore(db);
    assert.equal(init.robotsActivated, 0);
    const snap = privateFactorySnapshot(db);
    assert.equal(snap.commandChiefDirectors, 0);
    assert.equal(snap.commandSupervisorAssignments, 0);
    assert.equal(snap.commandAdminInbox, 0);
    assert.equal(snap.factoryRobots, 0);
  } finally {
    db.close();
  }
});

test('3. Provisioning & Dynamic Expansion: manufactures 8 Veteran Chief Directors, binds 13 Section Supervisors + 56 Specialists (64 total), and expands Council to 10 Chief Directors at 0.00 SAR', () => {
  const db = openStore();
  try {
    assert.throws(() => provisionCommandHierarchy(db, {}, VIEWER), /Authorized Admin\/Owner command actor required/);

    const first = provisionCommandHierarchy(db, {}, OWNER);
    assert.equal(first.newlyCreatedDirectors, 8);
    assert.equal(first.newlyBoundSupervisors, 13);
    assert.equal(first.newlyManufacturedSwarmRobots, 56);
    assert.equal(first.productionCostSar, '0.00');
    assert.equal(first.overview.provisioned, true);
    assert.equal(first.overview.stats.chiefDirectorsCount, 8);
    assert.equal(first.overview.stats.sectionSupervisorsCount, 13);
    assert.equal(first.overview.stats.fieldSpecialistsCount, 56);
    assert.equal(first.overview.stats.totalGovernedWorkforce, 64);

    // Re-running is 100% idempotent
    const second = provisionCommandHierarchy(db, {}, OWNER);
    assert.equal(second.newlyCreatedDirectors, 0);
    assert.equal(second.newlyBoundSupervisors, 0);
    assert.equal(second.newlyManufacturedSwarmRobots, 0);

    // Dynamically expand Chief Directors Council to 9 and 10 seats
    const dir9 = expandChiefDirectorCouncil(
      db,
      {
        directorKey: 'CHIEF_DIR_09_REGIONAL_GCC_EXPANSION',
        scope: 'EXTERNAL',
        world: 'business',
        titleAr: 'المدير الرئيسي التاسع: كبير مدراء التوسع الإقليمي ومؤشرات الأسواق الخليجية والعربية',
        titleEn: 'Chief Director #9 of Regional GCC & Arab Markets Expansion',
        domainAr: 'قيادة مشرفي مسح الأسواق الإقليمية ومعايرة مؤشرات الدول والمدن الجديدة بصفر تكلفة',
      },
      OWNER,
    );
    assert.equal(dir9.seatNumber, 9);
    assert.equal(dir9.productionCostSar, '0.00');

    const dir10 = expandChiefDirectorCouncil(
      db,
      {
        directorKey: 'CHIEF_DIR_10_ENTERPRISE_PARTNERSHIPS',
        scope: 'INTERNAL_AND_EXTERNAL',
        world: 'business',
        titleAr: 'المدير الرئيسي العاشر: كبير مدراء جودة تقارير المنشآت الكبرى والجاهزية المؤسسية',
        titleEn: 'Chief Director #10 of Enterprise Report Quality & Institutional Readiness',
        domainAr: 'مراجعة جودة مخرجات التقارير التنفيذية وتعزيز موثوقية التوصيات قبل عرضها على العملاء',
      },
      OWNER,
    );
    assert.equal(dir10.seatNumber, 10);
    assert.equal(dir10.productionCostSar, '0.00');

    const overviewAfterExpand = getCommandHierarchyOverview(db);
    assert.equal(overviewAfterExpand.stats.chiefDirectorsCount, 10);
    assert.equal(overviewAfterExpand.stats.totalGovernedWorkforce, 66);
  } finally {
    db.close();
  }
});

test('4. Full 4-Tier Escalation Pipeline (Robot -> Supervisor -> Chief Director + Security Co-Auditor -> Admin Inbox) with AES-256-GCM Encryption, Admin Decisions, Zero-PII & Kill-Switch', async () => {
  const db = openStore();
  const tempRoot = mkdtempSync(join(tmpdir(), 'jenan-hierarchy-test-'));
  const k1 = generateKey();
  const encEnv = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k1',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1 }),
  };

  try {
    provisionCommandHierarchy(db, {}, OWNER, { env: encEnv });

    // A. Escalate World Excellence & Prestige R&D study (Chief Director #8)
    const excellenceEscalation = await runHierarchicalMissionToAdmin(
      db,
      {
        swarmKey: 'EXT_WORLD_EXCELLENCE_RD',
        missionType: 'WORLD_EXCELLENCE_RD_STUDY',
        priority: 'CRITICAL',
        payload: {
          targetWorld: 'ALL_WORLDS',
          focusPillars: ['SPEED_CACHE', 'ZERO_COST_DISCIPLINE', 'UX_PRESTIGE'],
        },
      },
      OWNER,
      { env: encEnv, storageRoot: tempRoot },
    );
    assert.equal(excellenceEscalation.stage, 'PENDING_ADMIN_DECISION');
    assert.equal(excellenceEscalation.priority, 'CRITICAL');
    assert.equal(excellenceEscalation.costSar, '0.00');
    assert.equal(excellenceEscalation.chainOfCommand.length, 4);
    assert.equal(excellenceEscalation.supervisorAudit.passed, true);
    assert.equal(excellenceEscalation.directorReview.directorKey, 'CHIEF_DIR_08_WORLD_EXCELLENCE_AND_PRESTIGE');
    assert.equal(excellenceEscalation.directorReview.securityCoAuditorKey, 'CHIEF_DIR_04_SECURITY_DISCIPLINE_ZERO_COST');
    assert.ok(excellenceEscalation.directorReview.finalRecommendationsForAdminAr.length >= 3);

    // B. Escalate Geo & Rental Map Harvester mission (Chief Director #5)
    const geoEscalation = await runHierarchicalMissionToAdmin(
      db,
      {
        swarmKey: 'EXT_GEO_RENTAL_HARVESTER',
        missionType: 'GEO_RENTAL_HARVEST',
        payload: {
          countryCode: 'SA',
          city: 'الرياض',
          district: 'الملقا',
          sector: 'food',
          areaSqm: 130,
        },
      },
      OWNER,
      { env: encEnv, storageRoot: tempRoot },
    );
    assert.equal(geoEscalation.stage, 'PENDING_ADMIN_DECISION');
    assert.equal(geoEscalation.directorReview.directorKey, 'CHIEF_DIR_05_MAPS_AND_GEO_HARVEST');

    // C. Verify AES-256-GCM at-rest encryption on command_admin_inbox.dossier_sealed
    const rawRow = db.prepare(`SELECT dossier_sealed FROM command_admin_inbox WHERE id=?`).get(excellenceEscalation.inboxId);
    assert.equal(rawRow.dossier_sealed.startsWith(ENCRYPTED_FIELD_PREFIX), true);
    const encCheck = verifyEncryptedRecords(db, { tables: ['command_admin_inbox'], env: encEnv });
    assert.equal(encCheck.allValid, true);
    assert.equal(encCheck.readable, 2);
    assert.equal(encCheck.plaintext, 0);

    // D. Admin approves recommendation #1 and issues directive on recommendation #2
    const decision1 = decideAdminRecommendation(
      db,
      {
        inboxId: excellenceEscalation.inboxId,
        decision: 'APPROVE',
        adminNotesAr: 'معتمد للتطبيق الفوري عبر جميع العوالم مع الحفاظ على سقف الصفر تكلفة.',
      },
      OWNER,
      { env: encEnv },
    );
    assert.equal(decision1.stage, 'ADMIN_APPROVED');

    // Cannot re-decide an already-decided item
    assert.throws(
      () =>
        decideAdminRecommendation(
          db,
          { inboxId: excellenceEscalation.inboxId, decision: 'REJECT_FOR_REWORK' },
          OWNER,
          { env: encEnv },
        ),
      /already in stage/,
    );

    const decision2 = decideAdminRecommendation(
      db,
      {
        inboxId: geoEscalation.inboxId,
        decision: 'ISSUE_DIRECTIVE',
        adminNotesAr: 'تحديث طبقة إيجارات حي الملقا في خريطة جنان وتصديرها لدراسة الجدوى.',
      },
      OWNER,
      { env: encEnv },
    );
    assert.equal(decision2.stage, 'ADMIN_DIRECTIVE_ISSUED');

    const inboxAll = listAdminExecutiveInbox(db, { env: encEnv });
    assert.equal(inboxAll.length, 2);
    const ov = getCommandHierarchyOverview(db, { env: encEnv });
    assert.equal(ov.stats.pendingAdminDecisionsCount, 0);
    assert.equal(ov.stats.approvedOrDirectedCount, 2);

    // E. Zero-PII enforcement rejects customer email/phone in mission payload
    await assert.rejects(
      () =>
        runHierarchicalMissionToAdmin(
          db,
          {
            swarmKey: 'EXT_WORLD_EXCELLENCE_RD',
            payload: { customerEmail: 'leak@example.com' },
          },
          OWNER,
          { env: encEnv },
        ),
      /PII|email|prohibited|sovereign/i,
    );

    // F. Global Kill-Switch halts hierarchical execution immediately
    setGlobalOrPoolKillSwitch(db, { scopeKey: 'GLOBAL', engaged: true, reason: 'اختبار إيقاف هرمي طارئ' }, OWNER);
    await assert.rejects(
      () =>
        runHierarchicalMissionToAdmin(
          db,
          { swarmKey: 'EXT_WORLD_EXCELLENCE_RD', payload: {} },
          OWNER,
          { env: encEnv },
        ),
      /Kill-Switch engaged/,
    );
  } finally {
    db.close();
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('5. HTTP Bridge & /api/v1/hierarchy/* endpoints authenticate, provision, escalate, decide, and expose commandHierarchy in /api/bridge/owner/overview', async () => {
  const db = openStore();
  const ownerSec = secret();
  const revSec = secret();
  const portalSec = secret();
  const tempRoot = mkdtempSync(join(tmpdir(), 'jenan-hierarchy-http-'));
  const { server } = createServer({
    db,
    ownerSecret: ownerSec,
    reviewerSecret: revSec,
    portalSecret: portalSec,
    worldTokensJSON: JSON.stringify({ business: secret(), software: secret() }),
    engineStorageRoot: tempRoot,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const ownerHeaders = {
    Authorization: `Bearer ${portalSec}`,
    'Content-Type': 'application/json',
  };

  try {
    // Unauthenticated rejected
    const unauth = await fetch(`${base}/api/v1/hierarchy/catalog`);
    assert.equal(unauth.status, 401);

    // Hierarchy catalog over /api/v1/hierarchy/catalog
    const catRes = await fetch(`${base}/api/v1/hierarchy/catalog`, { headers: ownerHeaders });
    assert.equal(catRes.status, 200);
    const catBody = await catRes.json();
    assert.equal(catBody.defaultDirectorsCount, 8);
    assert.equal(catBody.totalSupervisedSwarms, 13);

    // Provision hierarchy via /api/v1/hierarchy/provision
    const provRes = await fetch(`${base}/api/v1/hierarchy/provision`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ actor: OWNER }),
    });
    assert.equal(provRes.status, 201);
    const provBody = await provRes.json();
    assert.equal(provBody.newlyCreatedDirectors, 8);
    assert.equal(provBody.newlyBoundSupervisors, 13);

    // Escalate mission via /api/v1/hierarchy/missions/escalate
    const escRes = await fetch(`${base}/api/v1/hierarchy/missions/escalate`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        actor: OWNER,
        swarmKey: 'EXT_ADS_USER_ACQUISITION',
        missionType: 'ADS_USER_ACQUISITION_PACK',
        priority: 'HIGH',
        payload: {},
      }),
    });
    assert.equal(escRes.status, 201);
    const escBody = await escRes.json();
    assert.equal(escBody.stage, 'PENDING_ADMIN_DECISION');
    assert.equal(escBody.costSar, '0.00');

    // Decide recommendation via /api/v1/hierarchy/inbox/decide
    const decRes = await fetch(`${base}/api/v1/hierarchy/inbox/decide`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        actor: OWNER,
        inboxId: escBody.inboxId,
        decision: 'APPROVE',
        adminNotesAr: 'اعتماد خطة جذب المستخدمين للعوالم.',
      }),
    });
    assert.equal(decRes.status, 200);
    const decBody = await decRes.json();
    assert.equal(decBody.stage, 'ADMIN_APPROVED');

    // Owner bridge overview includes commandHierarchy & robot_command_hierarchy component
    const bridgeOvRes = await fetch(`${base}/api/bridge/owner/overview`, { headers: ownerHeaders });
    assert.equal(bridgeOvRes.status, 200);
    const bridgeOv = await bridgeOvRes.json();
    assert.ok(bridgeOv.commandHierarchy);
    assert.equal(bridgeOv.commandHierarchy.provisioned, true);
    assert.equal(bridgeOv.commandHierarchy.costGuaranteeSar, '0.00');
    assert.equal(bridgeOv.commandHierarchy.stats.chiefDirectorsCount, 8);
    assert.equal(bridgeOv.commandHierarchy.stats.approvedOrDirectedCount, 1);
    assert.equal(
      bridgeOv.components.some((c) => c.key === 'robot_command_hierarchy' && c.status === 'PROVISIONED_ZERO_COST'),
      true,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
