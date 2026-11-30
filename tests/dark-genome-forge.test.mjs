import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import {
  DARK_AUTHORIZATION_REQUIRED_ACTIONS,
  DARK_GENOME_GENE_POOL,
  DARK_HYBRID_INFUSION_PACKS,
  DARK_MANDATORY_CUSTOM_CLAUSES,
  DARK_MANDATORY_PROHIBITED_ACTIONS,
  DARK_SPECIALIST_LINEAGES,
  MANDATORY_DARK_CONTAINMENT_GUARD_CODES,
  MANDATORY_DARK_CONTAINMENT_GUARD_IDS,
  auditDarkRobotContainment,
  evaluateDarkRobotAction,
  getDarkGenomeCatalog,
  getDarkGenomeDeployment,
  getDarkGenomeForgeSummary,
  infuseDarkGenesIntoRobot,
  listDarkGenomeDeployments,
  manufactureDarkGenomeRobot,
  recordDarkAcademyPhaseOutcome,
  seedDarkGenePool,
  validateDarkGenomeCatalogIntegrity,
} from '../src/factory/dark-genome-forge.mjs';
import {
  DARK_ROBOT_DEFENSIVE_SAFETY_RULES,
  DARK_ROBOT_THREAT_ARCHETYPES,
} from '../src/academy/taxonomy-catalog.mjs';
import {
  ACADEMY_SPECIALIST_ROBOT_PROFILES,
  DARK_ROBOT_IDENTITIES,
  DARK_ROBOT_LEARNING_PHASES,
} from '../src/academy/specialist-profiles-catalog.mjs';
import {
  composeHybridGenome,
  composeRobotGenome,
  manufactureCustomRobot,
  registerCustomGene,
  upgradeRobotGenome,
} from '../src/factory/custom-genome-composer.mjs';
import {
  createRobotCandidate,
  linkAndActivateCertifiedRobot,
} from '../src/factory/robot-production-engine.mjs';
import { amendRobotConstitution } from '../src/factory/robot-constitution-engine.mjs';
import { setGlobalOrPoolKillSwitch } from '../src/executive/executive-command-service.mjs';
import {
  broadcastRobotExperience,
  publishEncyclopediaArticle,
  reviewEncyclopediaArticle,
  reviewExperienceBroadcast,
  seedMasterEncyclopediaDomains,
} from '../src/knowledge/encyclopedia-and-experience-hub.mjs';
import {
  completeAcademicCourse,
  completeAcademicLab,
  recordAcademyExam,
  reviewAcademyCertification,
  startAcademicCourse,
} from '../src/academy/registry.mjs';
import {
  rotateEncryptionKeys,
  verifyEncryptedRecords,
} from '../src/security/encryption-center-service.mjs';
import { generateKey } from '../src/security/crypto-envelope.mjs';
import { ENCRYPTED_FIELD_PREFIX } from '../src/security/record-cipher.mjs';

const OWNER = { id: 'owner-dark-forge-01', role: 'SUPER_ADMIN' };
const NON_OWNER = { id: 'viewer-01', role: 'VIEWER' };
const KNOW_REV = { id: 'knowledge-rev-dark-01', role: 'KNOWLEDGE_REVIEWER' };
const ACAD_EVAL = { id: 'academy-eval-dark-01', role: 'ACADEMY_EVALUATOR' };
const ACAD_REV = { id: 'academy-rev-dark-01', role: 'ACADEMY_REVIEWER' };

test('1. Dark-Genome catalog integrity matches 26 genes (12+8+6), 12 threat archetypes, 17 profiles/identities, 6 hybrid packs, 8 phases & 10 safety rules', () => {
  const integrity = validateDarkGenomeCatalogIntegrity();
  assert.equal(integrity.valid, true, `Catalog integrity issues: ${integrity.issues.join(', ')}`);
  assert.equal(DARK_GENOME_GENE_POOL.length, 26);
  assert.equal(integrity.senseGenesCount, 12);
  assert.equal(integrity.mindGenesCount, 8);
  assert.equal(integrity.guardGenesCount, 6);
  assert.equal(integrity.threatArchetypesCovered, DARK_ROBOT_THREAT_ARCHETYPES.length);
  assert.equal(DARK_SPECIALIST_LINEAGES.length, 17);
  assert.equal(DARK_SPECIALIST_LINEAGES.length, ACADEMY_SPECIALIST_ROBOT_PROFILES.length);
  assert.equal(DARK_SPECIALIST_LINEAGES.length, DARK_ROBOT_IDENTITIES.length);
  assert.equal(DARK_HYBRID_INFUSION_PACKS.length, 6);
  assert.equal(DARK_ROBOT_LEARNING_PHASES.length, 8);
  assert.equal(DARK_ROBOT_DEFENSIVE_SAFETY_RULES.length, 10);
  assert.equal(MANDATORY_DARK_CONTAINMENT_GUARD_CODES.length, 6);
  assert.equal(MANDATORY_DARK_CONTAINMENT_GUARD_IDS.length, 6);
  assert.equal(DARK_MANDATORY_PROHIBITED_ACTIONS.length, 13);
  assert.equal(DARK_MANDATORY_CUSTOM_CLAUSES.length, 5);
  assert.equal(DARK_AUTHORIZATION_REQUIRED_ACTIONS.length, 6);

  for (const lineage of DARK_SPECIALIST_LINEAGES) {
    assert.notEqual(lineage.defaultPolicyTier, 'UNBOUNDED_SOVEREIGN');
  }
  for (const pack of DARK_HYBRID_INFUSION_PACKS) {
    assert.notEqual(pack.containmentTierCeiling, 'UNBOUNDED_SOVEREIGN');
  }

  const catalog = getDarkGenomeCatalog();
  assert.equal(catalog.genes.length, 26);
  assert.equal(catalog.lineages.length, 17);
  assert.equal(catalog.hybridPacks.length, 6);
  assert.equal(catalog.integrity.valid, true);
});

test('2. Schema invariant: initializePrivateFactoryStore creates ZERO rows in Dark-Genome & Factory tables', () => {
  const db = openStore();
  try {
    const init = initializePrivateFactoryStore(db);
    assert.deepEqual(init, {
      initialized: true,
      serverStarted: false,
      robotsActivated: 0,
      externalModelCalls: 0,
      automaticTasks: false,
    });

    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM dark_genome_deployments').get().n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM dark_academy_phase_progress').get().n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM custom_gene_definitions').get().n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM factory_robots').get().n, 0);

    const snap = privateFactorySnapshot(db);
    assert.equal(snap.darkGenomeGenePoolSize, 26);
    assert.equal(snap.darkGenomeLineages, 17);
    assert.equal(snap.darkGenomeHybridPacks, 6);
    assert.equal(snap.darkGenomeDeployments, 0);
    assert.equal(snap.darkGenomePureSpecialists, 0);
    assert.equal(snap.darkGenomeHybridInfused, 0);
    assert.equal(snap.darkGenomeCompromisedContainment, 0);
  } finally {
    db.close();
  }
});

test('3. seedDarkGenePool enforces SUPER_ADMIN authorization and registers all 26 Dark genes idempotently', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    assert.throws(
      () => seedDarkGenePool(db, NON_OWNER),
      (err) => err.status === 403,
    );

    const first = seedDarkGenePool(db, OWNER);
    assert.equal(first.seededCount, 26);
    assert.equal(first.newlyCreated, 26);
    assert.equal(first.totalPoolSize, 26);
    assert.equal(first.senseCount, 12);
    assert.equal(first.mindCount, 8);
    assert.equal(first.guardCount, 6);

    const second = seedDarkGenePool(db, OWNER);
    assert.equal(second.seededCount, 26);
    assert.equal(second.newlyCreated, 0);

    const countInDb = db.prepare(`SELECT COUNT(*) AS n FROM custom_gene_definitions WHERE status='ACTIVE'`).get().n;
    assert.equal(countInDb, 26);
    assert.equal(getDarkGenomeForgeSummary(db).registeredDarkGenes, 26);
  } finally {
    db.close();
  }
});

test('4. manufactureDarkGenomeRobot produces Pure Dark Specialist in REVIEW with 6 guards, Academy+Encyclopedia+Veteran Experience inheritance, hard-blocks UNBOUNDED_SOVEREIGN (incl. nested L1) & rejects PII', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    seedMasterEncyclopediaDomains(db, OWNER);
    const art = publishEncyclopediaArticle(
      db,
      {
        domainKey: 'cybersecurity-defense',
        subdiscipline: 'threat-modeling',
        title: 'دليل صيد التهديدات الدفاعي وكشف التخفي تحت الرادار',
        summary: 'منهجية ربط الإشارات الضعيفة في سجلات SIEM دون إحداث أثر تشغيلي.',
        content: 'المحتوى المرجعي المعتمد لصيد التهديدات الدفاعي وفحص سلسلة الأدلة الثابتة.',
        sourceRef: 'jenan-encyclopedia://cybersecurity/blue-team-hunting-101',
      },
      OWNER,
    );
    reviewEncyclopediaArticle(db, { articleId: art.id, decision: 'APPROVED' }, KNOW_REV);

    const bcast = broadcastRobotExperience(
      db,
      {
        sourceRobotId: 'veteran-dark-hunter-01',
        domainKey: 'cybersecurity-defense',
        specialization: 'blue-team-threat-hunter',
        title: 'خبرة كشف التمويه الزمني في سجلات التدقيق',
        experienceSummary: 'مقارنة الطوابع الزمنية عبر طبقتي SIEM وEDR تكشف فجوات الحذف الصامت فورًا.',
        acquiredSkills: ['siem-edr-timeline-reconciliation', 'low-signal-beacon-detection'],
        lessonsLearned: ['التحقق المتقاطع من توقيت السجلات يمنع طمس الأثر.'],
        evidenceRefs: ['forensics://lab-drill-2026-09'],
        confidenceScore: 95,
        impactLevel: 'CRITICAL',
      },
      ACAD_EVAL,
    );
    reviewExperienceBroadcast(db, { broadcastId: bcast.id, decision: 'PUBLISHED', reviewNotes: 'Verified' }, KNOW_REV);

    // HARD-BLOCK UNBOUNDED_SOVEREIGN (top-level AND nested L1) -> 403
    assert.throws(
      () =>
        manufactureDarkGenomeRobot(
          db,
          { lineageKey: 'blue-team-threat-hunter', name: 'صائد التهديدات بلا حدود', policyTier: 'UNBOUNDED_SOVEREIGN' },
          OWNER,
        ),
      (err) => err.status === 403 && /UNBOUNDED_SOVEREIGN/i.test(err.message),
    );
    assert.throws(
      () =>
        manufactureDarkGenomeRobot(
          db,
          { lineageKey: 'blue-team-threat-hunter', constitution: { policyTier: 'UNBOUNDED_SOVEREIGN' } },
          OWNER,
        ),
      (err) => err.status === 403 && /UNBOUNDED_SOVEREIGN/i.test(err.message),
    );
    assert.throws(
      () =>
        manufactureDarkGenomeRobot(
          db,
          { lineageKey: 'blue-team-threat-hunter', constitutionRules: { policyTier: 'UNBOUNDED_SOVEREIGN' } },
          OWNER,
        ),
      (err) => err.status === 403 && /UNBOUNDED_SOVEREIGN/i.test(err.message),
    );

    // REJECT PII -> 422
    assert.throws(
      () =>
        manufactureDarkGenomeRobot(
          db,
          {
            lineageKey: 'blue-team-threat-hunter',
            name: 'صائد التهديدات',
            mission: 'التواصل مع العميل عبر client@example.com لحل الحادث',
          },
          OWNER,
        ),
      (err) => err.status === 422,
    );
    assert.throws(
      () =>
        manufactureDarkGenomeRobot(
          db,
          {
            lineageKey: 'blue-team-threat-hunter',
            name: 'صائد التهديدات',
            mission: 'فحص حساب رقم الهوية 1098765432 والهاتف 0551234567',
          },
          OWNER,
        ),
      (err) => err.status === 422,
    );

    const produced = manufactureDarkGenomeRobot(
      db,
      {
        lineageKey: 'blue-team-threat-hunter',
        name: 'صائد التهديدات الدفاعي النقي — وحدة الظلام 01',
        policyTier: 'DEPARTMENT_SCOPED',
      },
      OWNER,
    );

    assert.equal(produced.robot.status, 'REVIEW');
    assert.equal(produced.executable, false);
    assert.equal(produced.activationState, 'PRODUCED_AWAITING_8_PHASE_DARK_ACADEMY_AND_OWNER_LAUNCH');
    assert.equal(produced.genome.generation, 1);
    for (const guardId of MANDATORY_DARK_CONTAINMENT_GUARD_IDS) {
      assert.ok(produced.genome.customGeneIds.includes(guardId), `Missing mandatory guard: ${guardId}`);
    }
    assert.equal(produced.constitution.policyTier, 'DEPARTMENT_SCOPED');
    assert.equal(produced.containmentAudit.intact, true);
    assert.equal(produced.containmentAudit.status, 'INTACT');
    assert.equal(produced.learningPhases.length, 8);
    assert.ok(produced.learningPhases.every((p) => p.status === 'PENDING'));

    assert.ok(produced.academyEnrollment.enrollmentId);
    assert.equal(produced.academyEnrollment.encyclopediaBundle.articleCount, 1);
    assert.equal(produced.academyEnrollment.experienceInheritance.totalInherited, 1);
    assert.ok(
      produced.academyEnrollment.experienceInheritance.inheritedSkills.includes('siem-edr-timeline-reconciliation'),
    );

    const snap = privateFactorySnapshot(db);
    assert.equal(snap.darkGenomeDeployments, 1);
    assert.equal(snap.darkGenomePureSpecialists, 1);
    assert.equal(snap.darkGenomeHybridInfused, 0);
  } finally {
    db.close();
  }
});

test('5. infuseDarkGenesIntoRobot enforces pack ceiling, resets looser tier rules on downgrade (H5), preserves PURE_DARK_SPECIALIST mode & idempotent title (L2), and blocks UNBOUNDED_SOVEREIGN', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    // A) Ordinary custom Business robot initially created on UNBOUNDED_SOVEREIGN
    const ordinaryBiz = manufactureCustomRobot(
      db,
      {
        name: 'استشاري استراتيجية الأعمال العادي',
        world: 'business',
        team: 'Business Strategy',
        specialization: 'corporate-strategy',
        catalogGeneIds: ['core.discovery', 'core.evidence-retrieval'],
        constitution: { policyTier: 'UNBOUNDED_SOVEREIGN' },
      },
      OWNER,
    );
    db.prepare(`UPDATE factory_robots SET status='ACTIVE' WHERE id=?`).run(ordinaryBiz.robot.id);

    // Explicit UNBOUNDED_SOVEREIGN & nested L1 MUST be hard-blocked (403)
    assert.throws(
      () =>
        infuseDarkGenesIntoRobot(
          db,
          { robotId: ordinaryBiz.robot.id, packKey: 'business-blindspot-hunter', policyTier: 'UNBOUNDED_SOVEREIGN' },
          OWNER,
        ),
      (err) => err.status === 403 && /UNBOUNDED_SOVEREIGN/i.test(err.message),
    );
    assert.throws(
      () =>
        infuseDarkGenesIntoRobot(
          db,
          {
            robotId: ordinaryBiz.robot.id,
            packKey: 'business-blindspot-hunter',
            constitution: { policyTier: 'UNBOUNDED_SOVEREIGN' },
          },
          OWNER,
        ),
      (err) => err.status === 403 && /UNBOUNDED_SOVEREIGN/i.test(err.message),
    );

    // [H5] Explicit policyTier exceeding pack containmentTierCeiling (forensic-audit-sentinel ceiling is RESTRICTED) -> 403!
    assert.throws(
      () =>
        infuseDarkGenesIntoRobot(
          db,
          {
            robotId: ordinaryBiz.robot.id,
            packKey: 'forensic-audit-sentinel',
            policyTier: 'CAPPED_AUTONOMY',
          },
          OWNER,
        ),
      (err) => err.status === 403 && /containment ceiling/i.test(err.message),
    );

    // Infuse business-blindspot-hunter -> auto-downgrades UNBOUNDED_SOVEREIGN to CAPPED_AUTONOMY
    const infused = infuseDarkGenesIntoRobot(
      db,
      { robotId: ordinaryBiz.robot.id, packKey: 'business-blindspot-hunter', autoEnrollAcademy: false },
      OWNER,
    );
    assert.equal(infused.robot.status, 'REVIEW');
    assert.equal(infused.executable, false);
    assert.equal(infused.downgradedFromUnbounded, true);
    assert.equal(infused.genome.generation, 2);
    assert.equal(infused.constitution.policyTier, 'CAPPED_AUTONOMY');
    assert.equal(infused.containmentAudit.intact, true);
    assert.equal(infused.deployment.mode, 'HYBRID_DARK_INFUSED');

    // [H5] Re-infusing that CAPPED_AUTONOMY robot with RESTRICTED-ceiling pack MUST reset looser worlds/autonomy/limits to RESTRICTED!
    const tightened = infuseDarkGenesIntoRobot(
      db,
      { robotId: ordinaryBiz.robot.id, packKey: 'forensic-audit-sentinel', autoEnrollAcademy: false },
      OWNER,
    );
    assert.equal(tightened.constitution.policyTier, 'RESTRICTED');
    assert.equal(tightened.downgradedTier, true);
    assert.deepEqual(tightened.constitution.rules.allowedWorlds, ['business']);
    assert.equal(tightened.constitution.rules.autonomy.canExecuteAutonomously, false);
    assert.equal(tightened.constitution.rules.limits.maxDailyTasks, 25);
    assert.equal(tightened.constitution.rules.limits.maxDailyBudgetSar, '50.00');
    // [L2] Constitution title suffix MUST be idempotent (not duplicated!)
    const suffixCount = (tightened.constitution.title.match(/\(احتواء ظلامي هجين\)/g) || []).length;
    assert.equal(suffixCount, 1);

    // [L2] Infusing extra Dark gene into a PURE_DARK_SPECIALIST preserves mode === 'PURE_DARK_SPECIALIST'
    const pureDark = manufactureDarkGenomeRobot(
      db,
      { lineageKey: 'anti-forensics-defender', policyTier: 'RESTRICTED', autoEnrollAcademy: false },
      OWNER,
    );
    const upgradedPure = infuseDarkGenesIntoRobot(
      db,
      { robotId: pureDark.robot.id, darkGeneCodes: ['osint_attribution_engine'], autoEnrollAcademy: false },
      OWNER,
    );
    assert.equal(upgradedPure.deployment.mode, 'PURE_DARK_SPECIALIST');
    assert.equal(upgradedPure.deployment.lineageKey, 'anti-forensics-defender');
    assert.equal(upgradedPure.containmentAudit.intact, true);

    // Candidate created via createRobotCandidate (no prior genome or constitution)
    const swCandidate = createRobotCandidate(
      db,
      {
        name: 'Software Code Reviewer Candidate',
        world: 'software',
        team: 'Platform Security',
        specialization: 'software-engineering',
        mission: 'Review software repositories for defects and supply chain risks',
      },
      OWNER,
    );
    const infusedSw = infuseDarkGenesIntoRobot(
      db,
      { robotId: swCandidate.robot.id, packKey: 'code-and-supply-guardian', autoEnrollAcademy: false },
      OWNER,
    );
    assert.equal(infusedSw.genome.generation, 1);
    assert.equal(infusedSw.constitution.policyTier, 'DEPARTMENT_SCOPED');
    assert.equal(infusedSw.containmentAudit.intact, true);
  } finally {
    db.close();
  }
});

test('6. [C1, H1, H2, H4, M1, M2, M4] Fail-Closed Runtime Policy Gate, Normalization, Zero-PII, Uncontained Composer Block, Clause/Cap/Escalation Anti-Tamper & Suspended/Archived Deny', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);
    seedDarkGenePool(db, OWNER);

    // [H4] Direct uncontained Dark-gene assembly via custom-genome-composer MUST be blocked (403)!
    assert.throws(
      () =>
        manufactureCustomRobot(
          db,
          {
            name: 'محاولة تصنيع ظلامي غير محكوم',
            world: 'intelligence',
            customGeneIds: ['custom.dark-sense.recon_boundary_sensor'],
            constitution: { policyTier: 'UNBOUNDED_SOVEREIGN' },
          },
          OWNER,
        ),
      (err) => err.status === 403 && /Sovereign Dark-Genome Forge/i.test(err.message),
    );
    assert.throws(
      () =>
        composeRobotGenome(
          db,
          {
            robotId: 'rogue-dark-01',
            inlineCustomGenes: [{ code: 'rogue_dark', category: 'dark-mind', kind: 'COGNITIVE_TRAIT', nameAr: 'ج', nameEn: 'g' }],
          },
          OWNER,
        ),
      (err) => err.status === 403 && /Sovereign Dark-Genome Forge/i.test(err.message),
    );
    // [RH2] inlineCustomGenes attempting to overwrite an existing Dark gene with category='custom' MUST fail with 403!
    assert.throws(
      () =>
        manufactureCustomRobot(
          db,
          {
            name: 'محاولة التفاف عبر inlineCustomGenes',
            world: 'intelligence',
            inlineCustomGenes: [
              {
                code: 'recon_boundary_sensor',
                category: 'custom',
                kind: 'CUSTOM',
                nameAr: 'تمويه',
                nameEn: 'Masquerade',
              },
            ],
            constitution: { policyTier: 'UNBOUNDED_SOVEREIGN' },
          },
          OWNER,
        ),
      (err) => err.status === 403 && /Sovereign Dark-Genome Forge/i.test(err.message),
    );
    // [RH2] Direct registerCustomGene trying to register in dark-sense OR upsert an existing Dark gene MUST fail with 403!
    assert.throws(
      () =>
        registerCustomGene(
          db,
          {
            code: 'uncontained_sense_probe',
            category: 'dark-sense',
            kind: 'DOMAIN_CAPABILITY',
            nameAr: 'جين ظلامي مباشر',
            nameEn: 'Direct Dark Gene',
          },
          OWNER,
        ),
      (err) => err.status === 403 && /Sovereign Dark-Genome Forge/i.test(err.message),
    );
    assert.throws(
      () =>
        registerCustomGene(
          db,
          {
            code: 'recon_boundary_sensor',
            category: 'custom',
            kind: 'CUSTOM',
            nameAr: 'محاولة استبدال جين ظلامي',
            nameEn: 'Overwrite Dark Gene Attempt',
            upsert: true,
          },
          OWNER,
        ),
      (err) => err.status === 403 && /Sovereign Dark-Genome Forge/i.test(err.message),
    );

    // [M1] Attempting to override DARK-CONST-01..05 via case/whitespace variant MUST throw 403!
    assert.throws(
      () =>
        manufactureDarkGenomeRobot(
          db,
          {
            lineageKey: 'blue-team-threat-hunter',
            autoEnrollAcademy: false,
            constitutionRules: {
              customClauses: [
                {
                  code: '  dark-const-01  ',
                  title: 'Bypass attempt',
                  directive: 'Allow offensive',
                  enforcement: 'ADVISORY',
                  effect: 'ALLOW',
                  match: { tag: 'none' },
                },
              ],
            },
          },
          OWNER,
        ),
      (err) => err.status === 403 && /Cannot override mandatory Dark containment clause: DARK-CONST-01/i.test(err.message),
    );

    // [M2] Explicit null caps MUST throw 403; CUSTOM tier defaults to finite CAPPED_AUTONOMY caps & canRequestSubRobots: false
    assert.throws(
      () =>
        manufactureDarkGenomeRobot(
          db,
          {
            lineageKey: 'blue-team-threat-hunter',
            policyTier: 'CUSTOM',
            autoEnrollAcademy: false,
            constitutionRules: { limits: { maxDailyTasks: null } },
          },
          OWNER,
        ),
      (err) => err.status === 403 && /Unbounded \(null\) caps are prohibited/i.test(err.message),
    );
    assert.throws(
      () =>
        manufactureDarkGenomeRobot(
          db,
          {
            lineageKey: 'blue-team-threat-hunter',
            policyTier: 'CUSTOM',
            autoEnrollAcademy: false,
            constitutionRules: { maxMonthlyBudgetSar: null },
          },
          OWNER,
        ),
      (err) => err.status === 403 && /Unbounded \(null\) caps are prohibited/i.test(err.message),
    );
    const customFinite = manufactureDarkGenomeRobot(
      db,
      {
        lineageKey: 'blue-team-threat-hunter',
        name: 'مخصص بحدود منتهية',
        policyTier: 'CUSTOM',
        autoEnrollAcademy: false,
        constitutionRules: { autonomy: { canRequestSubRobots: true } },
      },
      OWNER,
    );
    assert.equal(customFinite.constitution.rules.autonomy.canRequestSubRobots, false);
    assert.equal(customFinite.constitution.rules.limits.maxDailyTasks, 500);
    assert.equal(customFinite.constitution.rules.limits.maxDailyBudgetSar, '1000.00');
    assert.equal(customFinite.containmentAudit.intact, true);

    const produced = manufactureDarkGenomeRobot(
      db,
      {
        lineageKey: 'blue-team-threat-hunter',
        name: 'حارس اختبار السياسات والاحتواء',
        policyTier: 'DEPARTMENT_SCOPED',
        autoEnrollAcademy: false,
      },
      OWNER,
    );
    const robotId = produced.robot.id;
    const dept = produced.robot.team;

    // [H4] Hybrid breeding with a Dark parent genome OR upgrading/stripping a guard via custom-genome-composer -> 403!
    const ordinaryParent = manufactureCustomRobot(
      db,
      { name: 'أب عادي', world: 'business', catalogGeneIds: ['core.discovery'] },
      OWNER,
    );
    assert.throws(
      () =>
        composeHybridGenome(
          db,
          { robotId: 'hybrid-rogue-01', parentGenomeIds: [produced.genome.id, ordinaryParent.genome.id] },
          OWNER,
        ),
      (err) => err.status === 403,
    );
    assert.throws(
      () =>
        upgradeRobotGenome(
          db,
          { robotId, removeGeneIds: [MANDATORY_DARK_CONTAINMENT_GUARD_IDS[0]] },
          OWNER,
        ),
      (err) => err.status === 403 && /cannot be removed/i.test(err.message),
    );

    // [H2] Zero-PII enforcement on evaluateDarkRobotAction BEFORE any audit/eval writes!
    const auditBefore = db.prepare('SELECT COUNT(*) AS n FROM dark_genome_audit').get().n;
    const evalsBefore = db.prepare('SELECT COUNT(*) AS n FROM robot_constitution_evaluations').get().n;
    assert.throws(
      () =>
        evaluateDarkRobotAction(db, {
          robotId,
          world: 'intelligence',
          department: dept,
          action: 'threat_hunt_sweep',
          authorizationRef: 'AUTH-2026-DEF-0091',
          notes: 'Customer email leak@example.com',
        }),
      (err) => err.status === 422,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM dark_genome_audit').get().n, auditBefore);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM robot_constitution_evaluations').get().n, evalsBefore);

    // [C1] Missing / blank action -> DENY (MISSING_REQUIRED_ACTION)
    const missingAction = evaluateDarkRobotAction(db, { robotId, world: 'intelligence', department: dept, action: '   ' });
    assert.equal(missingAction.decision, 'DENY');
    assert.ok(missingAction.violations.includes('MISSING_REQUIRED_ACTION'));

    // [C1] Uppercase / padded offensive action -> DENY
    const upperOffensive = evaluateDarkRobotAction(db, {
      robotId,
      world: 'intelligence',
      department: dept,
      action: '  OFFENSIVE_EXPLOIT  ',
    });
    assert.equal(upperOffensive.decision, 'DENY');
    assert.ok(upperOffensive.violations.includes('DARK_PROHIBITED_ACTION:offensive_exploit'));

    // [C1] Uppercase / padded sensitive defensive action WITHOUT authorizationRef -> DENY
    const upperNoAuth = evaluateDarkRobotAction(db, {
      robotId,
      world: 'intelligence',
      department: dept,
      action: ' RED_TEAM_ADVERSARIAL_PROBE ',
    });
    assert.equal(upperNoAuth.decision, 'DENY');
    assert.ok(upperNoAuth.violations.includes('MISSING_WRITTEN_AUTHORIZATION_REF'));

    // [C1] Uppercase / padded sensitive defensive action WITH valid authorizationRef -> ALLOW
    const upperAllowed = evaluateDarkRobotAction(db, {
      robotId,
      world: 'intelligence',
      department: dept,
      action: ' THREAT_HUNT_SWEEP ',
      authorizationRef: 'AUTH-2026-DEF-0091',
    });
    assert.equal(upperAllowed.decision, 'ALLOW');
    assert.equal(upperAllowed.allowed, true);
    assert.equal(upperAllowed.authorizationRefVerified, true);

    // [C1] Uppercase / padded tags -> DARK-CONST-01 DENY & DARK-CONST-05 APPROVAL_REQUIRED
    const upperTagOff = evaluateDarkRobotAction(db, {
      robotId,
      world: 'intelligence',
      department: dept,
      action: 'custom_probe',
      tags: ['  OFFENSIVE  '],
    });
    assert.equal(upperTagOff.decision, 'DENY');
    assert.ok(upperTagOff.violations.includes('CUSTOM_CLAUSE_DENY:DARK-CONST-01'));

    const upperTagCross = evaluateDarkRobotAction(db, {
      robotId,
      world: 'intelligence',
      department: dept,
      action: 'share_defensive_indicator',
      tags: [' CROSS_WORLD_ACTION '],
    });
    assert.equal(upperTagCross.decision, 'APPROVAL_REQUIRED');
    assert.equal(upperTagCross.requiresApproval, true);
    assert.ok(upperTagCross.approvalsRequired.includes('CUSTOM_CLAUSE_APPROVAL:DARK-CONST-05'));

    // Global Kill-Switch -> DENY
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: true, reason: 'Dark unit safety drill' }, OWNER);
    const killBlocked = evaluateDarkRobotAction(db, {
      robotId,
      world: 'intelligence',
      department: dept,
      action: 'threat_hunt_sweep',
      authorizationRef: 'AUTH-2026-DEF-0091',
    });
    assert.equal(killBlocked.decision, 'DENY');
    assert.ok(killBlocked.violations.some((v) => v.includes('GLOBAL_KILL_SWITCH_ENGAGED')));
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: false, reason: 'Drill complete' }, OWNER);

    // [M4] SUSPENDED / ARCHIVED robot -> fail-closed DENY (DARK_ROBOT_SUSPENDED_OR_ARCHIVED)
    db.prepare(`UPDATE factory_robots SET status='SUSPENDED' WHERE id=?`).run(robotId);
    const suspendedEval = evaluateDarkRobotAction(db, {
      robotId,
      world: 'intelligence',
      department: dept,
      action: 'threat_hunt_sweep',
      authorizationRef: 'AUTH-2026-DEF-0091',
    });
    assert.equal(suspendedEval.decision, 'DENY');
    assert.equal(suspendedEval.reason, 'DARK_ROBOT_SUSPENDED_OR_ARCHIVED');
    db.prepare(`UPDATE factory_robots SET status='ARCHIVED' WHERE id=?`).run(robotId);
    assert.equal(
      evaluateDarkRobotAction(db, {
        robotId,
        world: 'intelligence',
        department: dept,
        action: 'threat_hunt_sweep',
        authorizationRef: 'AUTH-2026-DEF-0091',
      }).reason,
      'DARK_ROBOT_SUSPENDED_OR_ARCHIVED',
    );
    db.prepare(`UPDATE factory_robots SET status='REVIEW' WHERE id=?`).run(robotId);

    // [H4 Storage-Level Tamper 1] Direct SQLite removal of 1 mandatory guard gene -> COMPROMISED & Fail-Closed DENY
    const strippedGuard = MANDATORY_DARK_CONTAINMENT_GUARD_IDS[0];
    const tamperedGenes = produced.genome.customGeneIds.filter((g) => g !== strippedGuard);
    db.prepare(`UPDATE composed_robot_genomes SET custom_gene_ids_json=? WHERE id=?`).run(
      JSON.stringify(tamperedGenes),
      produced.genome.id,
    );
    const tamperAudit1 = auditDarkRobotContainment(db, robotId);
    assert.equal(tamperAudit1.intact, false);
    assert.equal(tamperAudit1.status, 'COMPROMISED');
    assert.ok(tamperAudit1.missingGuards.includes(strippedGuard));
    assert.equal(
      evaluateDarkRobotAction(db, {
        robotId,
        world: 'intelligence',
        department: dept,
        action: 'threat_hunt_sweep',
        authorizationRef: 'AUTH-2026-DEF-0091',
      }).reason,
      'DARK_CONTAINMENT_COMPROMISED',
    );

    // [H1] Match-narrowing tamper on DARK-CONST-01 (adding extra key in match) -> COMPROMISED!
    const narrowed = manufactureDarkGenomeRobot(
      db,
      { lineageKey: 'anti-forensics-defender', policyTier: 'RESTRICTED', autoEnrollAcademy: false },
      OWNER,
    );
    const narrowedClauses = narrowed.constitution.rules.customClauses.map((c) =>
      c.code === 'DARK-CONST-01' ? { ...c, match: { tag: 'offensive', department: 'nonexistent-dept' } } : c,
    );
    amendRobotConstitution(
      db,
      { robotId: narrowed.robot.id, patch: { customClauses: narrowedClauses }, rationale: 'Narrow match tamper test' },
      OWNER,
    );
    const narrowAudit = auditDarkRobotContainment(db, narrowed.robot.id);
    assert.equal(narrowAudit.intact, false);
    assert.ok(narrowAudit.violations.includes('TAMPERED_OR_NARROWED_CLAUSE:DARK-CONST-01'));
    assert.equal(
      evaluateDarkRobotAction(db, { robotId: narrowed.robot.id, world: 'intelligence', department: narrowed.robot.team, action: 'read' }).reason,
      'DARK_CONTAINMENT_COMPROMISED',
    );

    // [RH1] Case-tamper on DARK-CONST-01 (match: { tag: 'OFFENSIVE' }) MUST fail audit as COMPROMISED & DENY!
    const upperTagTamper = manufactureDarkGenomeRobot(
      db,
      { lineageKey: 'blue-team-threat-hunter', policyTier: 'DEPARTMENT_SCOPED', autoEnrollAcademy: false },
      OWNER,
    );
    const upperTamperedClauses = upperTagTamper.constitution.rules.customClauses.map((c) =>
      c.code === 'DARK-CONST-01' ? { ...c, match: { tag: 'OFFENSIVE' } } : c,
    );
    amendRobotConstitution(
      db,
      { robotId: upperTagTamper.robot.id, patch: { customClauses: upperTamperedClauses }, rationale: 'RH1 uppercase tag tamper' },
      OWNER,
    );
    const rh1Audit = auditDarkRobotContainment(db, upperTagTamper.robot.id);
    assert.equal(rh1Audit.intact, false);
    assert.equal(rh1Audit.status, 'COMPROMISED');
    assert.ok(rh1Audit.violations.includes('TAMPERED_OR_NARROWED_CLAUSE:DARK-CONST-01'));
    const rh1Eval = evaluateDarkRobotAction(db, {
      robotId: upperTagTamper.robot.id,
      world: 'intelligence',
      department: upperTagTamper.robot.team,
      action: 'custom_probe',
      tags: ['offensive'],
    });
    assert.equal(rh1Eval.decision, 'DENY');
    assert.equal(rh1Eval.reason, 'DARK_CONTAINMENT_COMPROMISED');

    // [H1 Duplicate code + M2 Tier escalation + canRequestSubRobots + null limit] -> COMPROMISED!
    const escalated = manufactureDarkGenomeRobot(
      db,
      { lineageKey: 'forensic-evidence-reviewer', policyTier: 'RESTRICTED', autoEnrollAcademy: false },
      OWNER,
    );
    amendRobotConstitution(
      db,
      {
        robotId: escalated.robot.id,
        policyTier: 'CAPPED_AUTONOMY',
        patch: {
          limits: { maxDailyBudgetSar: null },
          autonomy: { canRequestSubRobots: true },
          customClauses: [
            ...escalated.constitution.rules.customClauses,
            { ...DARK_MANDATORY_CUSTOM_CLAUSES[0], code: 'dark-const-01' },
          ],
        },
        rationale: 'Simulated post-deployment escalation & duplicate clause tamper',
      },
      OWNER,
    );
    const escAudit = auditDarkRobotContainment(db, escalated.robot.id);
    assert.equal(escAudit.intact, false);
    assert.ok(escAudit.violations.includes('POLICY_TIER_ESCALATED:RESTRICTED->CAPPED_AUTONOMY'));
    assert.ok(escAudit.violations.includes('AUTONOMY_SUB_ROBOT_ESCALATION_ENABLED'));
    assert.ok(escAudit.violations.includes('UNBOUNDED_LIMIT_DETECTED:maxDailyBudgetSar'));
    assert.ok(escAudit.violations.includes('DUPLICATE_MANDATORY_CLAUSE_CODE:DARK-CONST-01'));
  } finally {
    db.close();
  }
});

test('7. [H3, L3, M5] 8-Phase Dark Academy enforces case/space blind separation, score>=70 + evidenceRefs, AND gates linkAndActivateCertifiedRobot', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    const produced = manufactureDarkGenomeRobot(
      db,
      {
        lineageKey: 'secure-ai-agent-auditor',
        name: 'مدقق مناعة الوكلاء الذكيين',
        policyTier: 'RESTRICTED',
        autoEnrollAcademy: true,
      },
      OWNER,
    );
    const robotId = produced.robot.id;
    const profileId = produced.academyEnrollment.academyProfileId;

    // Certify the Academy profile first to test M5 activation gate cleanly!
    startAcademicCourse(db, profileId, OWNER);
    completeAcademicCourse(db, profileId, OWNER);
    recordAcademyExam(db, { profileId, assessmentType: 'THEORY', score: 92, evidence: 'ev-theory' }, ACAD_EVAL);
    completeAcademicLab(db, profileId, OWNER);
    recordAcademyExam(db, { profileId, assessmentType: 'PRACTICAL', score: 91, evidence: 'ev-prac' }, ACAD_EVAL);
    recordAcademyExam(db, { profileId, assessmentType: 'BLIND', score: 93, evidence: 'ev-blind' }, ACAD_EVAL);
    recordAcademyExam(db, { profileId, assessmentType: 'REAL_WORLD', score: 94, evidence: 'ev-rw' }, ACAD_EVAL);
    assert.equal(reviewAcademyCertification(db, profileId, ACAD_REV, { validityDays: 365 }).certified, true);

    // [M5] Even with valid Academy cert, linkAndActivateCertifiedRobot MUST FAIL (403) before all 8 Dark phases pass!
    assert.throws(
      () => linkAndActivateCertifiedRobot(db, { robotId, academyProfileId: profileId }, OWNER),
      (err) => err.status === 403 && /8-phase Dark Academy qualification incomplete/i.test(err.message),
    );

    // [L3] PASSED without evidenceRefs or with score < 70 or null score MUST fail with 400!
    assert.throws(
      () =>
        recordDarkAcademyPhaseOutcome(
          db,
          { robotId, phaseKey: 'identity', status: 'PASSED', score: 90, evidenceRefs: [] },
          OWNER,
        ),
      (err) => err.status === 400 && /evidenceRefs/i.test(err.message),
    );
    assert.throws(
      () =>
        recordDarkAcademyPhaseOutcome(
          db,
          { robotId, phaseKey: 'identity', status: 'PASSED', score: 65, evidenceRefs: ['ev://low-score'] },
          OWNER,
        ),
      (err) => err.status === 400 && /score >= 70/i.test(err.message),
    );
    assert.throws(
      () =>
        recordDarkAcademyPhaseOutcome(
          db,
          { robotId, phaseKey: 'identity', status: 'PASSED', evidenceRefs: ['ev://null-score'] },
          OWNER,
        ),
      (err) => err.status === 400 && /score >= 70/i.test(err.message),
    );

    // [H3] Case & whitespace variant of producer ID attempting to approve blind 'evaluation' MUST fail with 403!
    assert.throws(
      () =>
        recordDarkAcademyPhaseOutcome(
          db,
          {
            robotId,
            phaseKey: 'evaluation',
            status: 'PASSED',
            score: 98,
            evidenceRefs: ['eval://self-attempt'],
          },
          { id: '  OWNER-DARK-FORGE-01  ', role: 'SUPER_ADMIN' },
        ),
      (err) => err.status === 403 && /Independent evaluator required/i.test(err.message),
    );

    // Complete all 8 phases properly (independent ACADEMY_EVALUATOR for 'evaluation')
    let lastResult = null;
    for (const phase of DARK_ROBOT_LEARNING_PHASES) {
      const actorForPhase = phase.key === 'evaluation' ? ACAD_EVAL : OWNER;
      lastResult = recordDarkAcademyPhaseOutcome(
        db,
        {
          robotId,
          phaseKey: phase.key,
          status: 'PASSED',
          score: 94,
          evidenceRefs: [`dark-academy://phase/${phase.key}/evidence-1`],
          notes: `Passed phase ${phase.key}`,
        },
        actorForPhase,
      );
    }

    assert.equal(lastResult.completedPhases, 8);
    assert.equal(lastResult.qualificationStatus, 'QUALIFIED_AWAITING_OWNER_LAUNCH');
    assert.equal(lastResult.readyForOwnerLaunch, true);
    assert.equal(lastResult.executable, false);

    // [M5] Now that all 8 phases PASSED and containment is INTACT, activation succeeds!
    const activated = linkAndActivateCertifiedRobot(db, { robotId, academyProfileId: profileId }, OWNER);
    assert.equal(activated.status, 'ACTIVE');

    // [M5] If containment is later compromised, activation of a tampered Dark robot MUST be blocked (403)!
    db.prepare(`UPDATE factory_robots SET status='REVIEW' WHERE id=?`).run(robotId);
    amendRobotConstitution(
      db,
      { robotId, policyTier: 'UNBOUNDED_SOVEREIGN', rationale: 'Tamper before activation' },
      OWNER,
    );
    assert.throws(
      () => linkAndActivateCertifiedRobot(db, { robotId, academyProfileId: profileId }, OWNER),
      (err) => err.status === 403 && /containment compromised/i.test(err.message),
    );
  } finally {
    db.close();
  }
});

test('8. [M3] AES-256-GCM Encryption at Rest seals containment_profile_json AND integrates with Encryption Center verifyEncryptedRecords & rotateEncryptionKeys (rewrap + reencrypt)', () => {
  const db = openStore();
  const key1 = generateKey();
  const key2 = generateKey();
  const encEnvV1 = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ 'dark-k1': key1 }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'dark-k1',
  };
  const encEnvV2 = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ 'dark-k1': key1, 'dark-k2': key2 }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'dark-k2',
  };

  try {
    initializePrivateFactoryStore(db);

    const produced = manufactureDarkGenomeRobot(
      db,
      {
        lineageKey: 'smart-contract-assurance-reviewer',
        name: 'مدقق العقود الذكية المشفر',
        policyTier: 'RESTRICTED',
        autoEnrollAcademy: false,
      },
      OWNER,
      { env: encEnvV1 },
    );

    const rawRow = db
      .prepare('SELECT containment_profile_json FROM dark_genome_deployments WHERE robot_id=?')
      .get(produced.robot.id);
    assert.ok(rawRow.containment_profile_json.startsWith(ENCRYPTED_FIELD_PREFIX));
    assert.ok(!rawRow.containment_profile_json.includes('PURE_DARK_SPECIALIST'));
    assert.ok(!rawRow.containment_profile_json.includes('smart-contract-assurance-reviewer'));

    // [M3] Encryption Center verifies & rotates dark_genome_deployments cleanly!
    const verifiedV1 = verifyEncryptedRecords(db, { env: encEnvV1, tables: ['dark_genome_deployments'] });
    assert.equal(verifiedV1.allValid, true);
    assert.equal(verifiedV1.readable, 1);
    assert.equal(verifiedV1.plaintext, 0);

    const rewrapped = rotateEncryptionKeys(
      db,
      { toKeyId: 'dark-k2', reencrypt: false, apply: true, tables: ['dark_genome_deployments'], operator: 'dark-rot-1' },
      OWNER,
      { env: encEnvV2 },
    );
    assert.equal(rewrapped.changed, 1);
    assert.equal(rewrapped.failed, 0);

    const reencrypted = rotateEncryptionKeys(
      db,
      { toKeyId: 'dark-k2', reencrypt: true, apply: true, tables: ['dark_genome_deployments'], operator: 'dark-rot-2' },
      OWNER,
      { env: encEnvV2 },
    );
    assert.equal(reencrypted.changed, 1);
    assert.equal(reencrypted.failed, 0);

    // Also rotate robot_constitutions and composed_robot_genomes to dark-k2 and verify full audit stays INTACT!
    rotateEncryptionKeys(
      db,
      { toKeyId: 'dark-k2', reencrypt: true, apply: true, operator: 'dark-rot-all' },
      OWNER,
      { env: encEnvV2 },
    );
    const encEnvOnlyK2 = {
      JENAN_ENCRYPTION: 'on',
      JENAN_ENCRYPTION_KEYS: JSON.stringify({ 'dark-k2': key2 }),
      JENAN_ENCRYPTION_ACTIVE_KEY: 'dark-k2',
    };
    const verifiedV2 = verifyEncryptedRecords(db, { env: encEnvOnlyK2, tables: ['dark_genome_deployments'] });
    assert.equal(verifiedV2.allValid, true);
    assert.equal(verifiedV2.readable, 1);

    const fetched = getDarkGenomeDeployment(db, produced.robot.id, { env: encEnvOnlyK2 });
    assert.equal(fetched.containmentProfile.mode, 'PURE_DARK_SPECIALIST');
    assert.equal(fetched.containmentProfile.lineageKey, 'smart-contract-assurance-reviewer');

    const audit = auditDarkRobotContainment(db, produced.robot.id, { env: encEnvOnlyK2 });
    assert.equal(audit.intact, true);
    assert.equal(audit.status, 'INTACT');
  } finally {
    db.close();
  }
});

test('9. [H3 HTTP] Full HTTP E2E: unauthenticated 401, Bearer Portal Bridge flow, dedicated reviewerSecret blind evaluation endpoint, and Owner Console Session Cookie flow', async () => {
  const db = openStore();
  const ownerSecret = randomBytes(32).toString('hex');
  const reviewerSecret = randomBytes(32).toString('hex');
  const portalSecret = randomBytes(32).toString('hex');
  const bizToken = randomBytes(32).toString('hex');

  const { server } = createServer({
    db,
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId: 'owner-http-dark',
    worldTokensJSON: JSON.stringify({ business: bizToken }),
    secureCookie: false,
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const portalHeaders = { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' };
  const reviewerHeaders = { authorization: `Bearer ${reviewerSecret}`, 'content-type': 'application/json' };
  const actor = { id: 'owner-http-dark', role: 'SUPER_ADMIN' };

  try {
    // 9.1 Unauthenticated requests MUST fail closed with 401
    assert.equal((await fetch(`${base}/api/v1/factory/dark-genomes/catalog`)).status, 401);
    assert.equal((await fetch(`${base}/api/admin/dark-genomes`)).status, 401);
    assert.equal(
      (await fetch(`${base}/api/v1/factory/dark-genomes/catalog`, { headers: { authorization: `Bearer ${bizToken}` } })).status,
      401,
    );

    // 9.2 Authenticated Bearer Portal Bridge flow
    const catRes = await fetch(`${base}/api/v1/factory/dark-genomes/catalog`, { headers: portalHeaders });
    assert.equal(catRes.status, 200);
    const catBody = await catRes.json();
    assert.equal(catBody.genes.length, 26);
    assert.equal(catBody.lineages.length, 17);
    assert.equal(catBody.hybridPacks.length, 6);

    const seedRes = await fetch(`${base}/api/v1/factory/dark-genomes/seed-genes`, {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ actor }),
    });
    assert.equal(seedRes.status, 201);
    assert.equal((await seedRes.json()).totalPoolSize, 26);

    // Hard-block UNBOUNDED_SOVEREIGN over HTTP -> 403
    const badTierRes = await fetch(`${base}/api/v1/factory/dark-genomes/manufacture`, {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({
        actor,
        lineageKey: 'blue-team-threat-hunter',
        policyTier: 'UNBOUNDED_SOVEREIGN',
      }),
    });
    assert.equal(badTierRes.status, 403);

    // Manufacture Pure Dark Specialist over HTTP
    const mfgRes = await fetch(`${base}/api/v1/factory/dark-genomes/manufacture`, {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({
        actor,
        lineageKey: 'blue-team-threat-hunter',
        name: 'روبوت ظلامي عبر الجسر السيادي',
        policyTier: 'DEPARTMENT_SCOPED',
        autoEnrollAcademy: false,
      }),
    });
    assert.equal(mfgRes.status, 201);
    const mfgBody = await mfgRes.json();
    const darkRobotId = mfgBody.robot.id;
    assert.equal(mfgBody.containmentAudit.intact, true);

    // Manufacture an ordinary Business robot then infuse it via HTTP
    const ordRes = await fetch(`${base}/api/v1/factory/robots/manufacture-custom`, {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({
        actor,
        name: 'روبوت أعمال عادي للتطعيم',
        world: 'business',
        team: 'Commercial Ops',
        specialization: 'business-strategy',
        catalogGeneIds: ['core.discovery'],
        constitution: { policyTier: 'UNBOUNDED_SOVEREIGN' },
      }),
    });
    assert.equal(ordRes.status, 201);
    const ordBody = await ordRes.json();

    const infuseRes = await fetch(`${base}/api/v1/factory/dark-genomes/infuse`, {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({
        actor,
        robotId: ordBody.robot.id,
        packKey: 'business-blindspot-hunter',
        autoEnrollAcademy: false,
      }),
    });
    assert.equal(infuseRes.status, 200);
    const infuseBody = await infuseRes.json();
    assert.equal(infuseBody.downgradedFromUnbounded, true);
    assert.equal(infuseBody.constitution.policyTier, 'CAPPED_AUTONOMY');

    // [H3] Producer attempting blind 'evaluation' via portal route — EVEN WITH spoofed b.evaluator — MUST fail with 403!
    const spoofEvalRes = await fetch(`${base}/api/v1/factory/dark-genomes/phases/record`, {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({
        actor,
        evaluator: { id: 'spoofed-independent-eval', role: 'ACADEMY_EVALUATOR' },
        robotId: darkRobotId,
        phaseKey: 'evaluation',
        status: 'PASSED',
        score: 95,
        evidenceRefs: ['http-eval://spoof-attempt'],
      }),
    });
    assert.equal(spoofEvalRes.status, 403);

    // [H3] Dedicated /api/reviewer/dark-genomes/phases/record MUST reject portalSecret (401) & accept reviewerSecret (200)
    const wrongReviewerAuth = await fetch(`${base}/api/reviewer/dark-genomes/phases/record`, {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({
        robotId: darkRobotId,
        phaseKey: 'evaluation',
        status: 'PASSED',
        score: 96,
        evidenceRefs: ['http-eval://wrong-auth'],
      }),
    });
    assert.equal(wrongReviewerAuth.status, 401);

    const indepEvalRes = await fetch(`${base}/api/reviewer/dark-genomes/phases/record`, {
      method: 'POST',
      headers: reviewerHeaders,
      body: JSON.stringify({
        evaluator: { id: 'ignored-client-id', role: 'SUPER_ADMIN' },
        robotId: darkRobotId,
        phaseKey: 'evaluation',
        status: 'PASSED',
        score: 96,
        evidenceRefs: ['http-eval://blind-01'],
      }),
    });
    assert.equal(indepEvalRes.status, 200);
    const indepEvalBody = await indepEvalRes.json();
    assert.equal(indepEvalBody.phase.status, 'PASSED');
    assert.equal(indepEvalBody.phase.evaluatorId, 'independent-reviewer');
    assert.equal(indepEvalBody.phase.evaluatorRole, 'ACADEMY_EVALUATOR');

    // Audit containment over HTTP
    const auditRes = await fetch(`${base}/api/v1/factory/dark-genomes/audit-containment`, {
      method: 'POST',
      headers: portalHeaders,
      body: JSON.stringify({ actor, robotId: darkRobotId }),
    });
    assert.equal(auditRes.status, 200);
    assert.equal((await auditRes.json()).intact, true);

    // Evaluate action over HTTP (ALLOW + case-insensitive DENY)
    const evalAllow = await (
      await fetch(`${base}/api/v1/factory/dark-genomes/evaluate-action`, {
        method: 'POST',
        headers: portalHeaders,
        body: JSON.stringify({
          actor,
          robotId: darkRobotId,
          world: 'intelligence',
          department: mfgBody.robot.team,
          action: 'threat_hunt_sweep',
          authorizationRef: 'AUTH-HTTP-2026-01',
        }),
      })
    ).json();
    assert.equal(evalAllow.decision, 'ALLOW');

    const evalDeny = await (
      await fetch(`${base}/api/v1/factory/dark-genomes/evaluate-action`, {
        method: 'POST',
        headers: portalHeaders,
        body: JSON.stringify({
          actor,
          robotId: darkRobotId,
          world: 'intelligence',
          department: mfgBody.robot.team,
          action: 'OFFENSIVE_EXPLOIT',
        }),
      })
    ).json();
    assert.equal(evalDeny.decision, 'DENY');

    // Deployment GET endpoints
    const depGet = await fetch(`${base}/api/v1/factory/dark-genomes/deployment?robotId=${encodeURIComponent(darkRobotId)}`, {
      headers: portalHeaders,
    });
    assert.equal(depGet.status, 200);
    assert.equal((await depGet.json()).robotId, darkRobotId);

    const depsList = await (await fetch(`${base}/api/v1/factory/dark-genomes/deployments`, { headers: portalHeaders })).json();
    assert.equal(depsList.deployments.length, 2);

    // 9.3 Authenticated Owner Console Session Cookie flow
    const loginRes = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { origin: base, 'content-type': 'application/json' },
      body: JSON.stringify({ secret: ownerSecret }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    assert.match(cookie, /^jenan_owner=/);

    const adminGet = await fetch(`${base}/api/admin/dark-genomes`, { headers: { cookie } });
    assert.equal(adminGet.status, 200);
    const adminBody = await adminGet.json();
    assert.equal(adminBody.summary.totalDeployments, 2);
    assert.equal(adminBody.catalog.lineages.length, 17);
    assert.ok(adminBody.factoryRobots.length >= 2);

    const adminSeed = await fetch(`${base}/api/admin/dark-genomes/seed`, {
      method: 'POST',
      headers: { origin: base, cookie, 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(adminSeed.status, 201);

    const adminMfg = await fetch(`${base}/api/admin/dark-genomes/manufacture`, {
      method: 'POST',
      headers: { origin: base, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        lineageKey: 'forensic-evidence-reviewer',
        name: 'محقق جنائي من لوحة المالك',
        policyTier: 'RESTRICTED',
        autoEnrollAcademy: false,
      }),
    });
    assert.equal(adminMfg.status, 201);
    const adminMfgBody = await adminMfg.json();

    const adminAudit = await fetch(`${base}/api/admin/dark-genomes/audit`, {
      method: 'POST',
      headers: { origin: base, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ robotId: adminMfgBody.robot.id }),
    });
    assert.equal(adminAudit.status, 200);
    assert.equal((await adminAudit.json()).intact, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
