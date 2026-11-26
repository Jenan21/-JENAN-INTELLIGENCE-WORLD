import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import {
  amendRobotConstitution,
  evaluateConstitutionAction,
  getActiveRobotConstitution,
  getConstitutionCenterSummary,
  issueRobotConstitution,
  listRobotConstitutionHistory,
  revokeRobotConstitution,
} from '../src/factory/robot-constitution-engine.mjs';
import {
  composeHybridGenome,
  getCustomGenomeSummary,
  getRobotGenome,
  listAvailableGenes,
  manufactureCustomRobot,
  registerCustomGene,
  upgradeRobotGenome,
} from '../src/factory/custom-genome-composer.mjs';
import { setGlobalOrPoolKillSwitch } from '../src/executive/executive-command-service.mjs';

const OWNER = { id: 'owner-sovereign', role: 'SUPER_ADMIN' };

test('Dynamic Robot Constitution enforces RESTRICTED, DEPARTMENT_SCOPED, CAPPED_AUTONOMY, UNBOUNDED_SOVEREIGN, CUSTOM clauses, decimal.js caps & Global Kill-Switch', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    // 1. RESTRICTED robot: requires manual approval and blocks unauthorized worlds/actions
    const restricted = issueRobotConstitution(
      db,
      {
        robotId: 'rob-restricted-1',
        policyTier: 'RESTRICTED',
        title: 'دستور روبوت مقيّد للتدقيق الداخلي',
        rules: {
          allowedWorlds: ['business'],
          allowedDepartments: ['audit'],
        },
      },
      OWNER,
    );
    assert.equal(restricted.policyTier, 'RESTRICTED');
    assert.equal(restricted.version, 1);

    const resWrongWorld = evaluateConstitutionAction(db, {
      robotId: 'rob-restricted-1',
      world: 'marketing',
      department: 'audit',
      action: 'read',
    });
    assert.equal(resWrongWorld.decision, 'DENY');
    assert.ok(resWrongWorld.violations.some((v) => v.includes('WORLD_OUTSIDE_SCOPE:marketing')));

    const resRightScope = evaluateConstitutionAction(db, {
      robotId: 'rob-restricted-1',
      world: 'business',
      department: 'audit',
      action: 'read',
    });
    assert.equal(resRightScope.decision, 'REQUIRE_OWNER_APPROVAL');

    // 2. DEPARTMENT_SCOPED robot: autonomous inside its own department, blocked outside
    issueRobotConstitution(
      db,
      {
        robotId: 'rob-dept-1',
        policyTier: 'DEPARTMENT_SCOPED',
        rules: {
          allowedWorlds: ['marketing'],
          allowedDepartments: ['advertising'],
          allowedEngines: ['ads', 'social', 'creative'],
        },
      },
      OWNER,
    );
    const deptOk = evaluateConstitutionAction(db, {
      robotId: 'rob-dept-1',
      world: 'marketing',
      department: 'advertising',
      engine: 'ads',
      action: 'campaign_draft',
      estimatedCostSar: '25.00',
    });
    assert.equal(deptOk.decision, 'ALLOW');
    assert.equal(deptOk.allowed, true);

    const deptBlocked = evaluateConstitutionAction(db, {
      robotId: 'rob-dept-1',
      world: 'marketing',
      department: 'finance',
      engine: 'ads',
      action: 'campaign_draft',
    });
    assert.equal(deptBlocked.decision, 'DENY');

    // 3. CAPPED_AUTONOMY robot: exact decimal.js cost ceilings & daily task limits
    issueRobotConstitution(
      db,
      {
        robotId: 'rob-capped-1',
        policyTier: 'CAPPED_AUTONOMY',
        rules: {
          limits: {
            maxDailyTasks: 10,
            maxDailyBudgetSar: '100.00',
            maxSingleActionCostSar: '60.00',
            requireOwnerApprovalAboveSar: '40.00',
          },
        },
      },
      OWNER,
    );
    assert.equal(
      evaluateConstitutionAction(db, {
        robotId: 'rob-capped-1',
        world: 'stores',
        department: 'ops',
        action: 'optimize',
        estimatedCostSar: '39.99',
        currentDailySpendSar: '10.01',
        currentDailyTasks: 5,
      }).decision,
      'ALLOW',
    );
    assert.equal(
      evaluateConstitutionAction(db, {
        robotId: 'rob-capped-1',
        world: 'stores',
        department: 'ops',
        action: 'optimize',
        estimatedCostSar: '45.00',
        currentDailySpendSar: '10.00',
        currentDailyTasks: 5,
      }).decision,
      'REQUIRE_OWNER_APPROVAL',
    );
    const overDaily = evaluateConstitutionAction(db, {
      robotId: 'rob-capped-1',
      world: 'stores',
      department: 'ops',
      action: 'optimize',
      estimatedCostSar: '50.01',
      currentDailySpendSar: '50.00',
      currentDailyTasks: 5,
    });
    assert.equal(overDaily.decision, 'DENY');
    assert.ok(overDaily.violations.some((v) => v.includes('DAILY_BUDGET_EXCEEDS_CAP')));

    // 4. UNBOUNDED_SOVEREIGN robot: zero operational caps across worlds/departments/costs
    issueRobotConstitution(
      db,
      {
        robotId: 'rob-unbounded-1',
        policyTier: 'UNBOUNDED_SOVEREIGN',
        title: 'دستور روبوت قيادي بلا حدود تشغيلية',
      },
      OWNER,
    );
    const unboundedOk = evaluateConstitutionAction(db, {
      robotId: 'rob-unbounded-1',
      world: 'any-future-world',
      department: 'strategic-command',
      engine: 'financial-feasibility',
      action: 'cross_world_synthesis',
      crossWorld: true,
      estimatedCostSar: '999999.99',
      currentDailyTasks: 50000,
    });
    assert.equal(unboundedOk.decision, 'ALLOW');

    // Global Kill-Switch STILL overrides even UNBOUNDED_SOVEREIGN!
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: true, reason: 'Emergency owner drill' }, OWNER);
    const halted = evaluateConstitutionAction(db, {
      robotId: 'rob-unbounded-1',
      world: 'business',
      action: 'read',
    });
    assert.equal(halted.decision, 'DENY');
    assert.ok(halted.violations.some((v) => v.includes('GLOBAL_KILL_SWITCH_ENGAGED')));
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: false, reason: 'Drill complete' }, OWNER);

    // 5. CUSTOM clauses + Amendment versioning + Fail-closed Revocation
    const amended = amendRobotConstitution(
      db,
      {
        robotId: 'rob-unbounded-1',
        policyTier: 'CUSTOM',
        rationale: 'Add bespoke sovereign trading clause',
        patch: {
          customClauses: [
            {
              code: 'NO-MARGIN-LEVERAGE',
              title: 'حظر الرافعة المالية العالية',
              directive: 'يُمنع تنفيذ صفقات بهامش رافعة مالية',
              enforcement: 'HARD',
              effect: 'DENY',
              match: { department: 'trading', tag: 'leverage' },
            },
          ],
        },
      },
      OWNER,
    );
    assert.equal(amended.version, 2);
    assert.equal(listRobotConstitutionHistory(db, 'rob-unbounded-1').length, 2);

    const clauseBlocked = evaluateConstitutionAction(db, {
      robotId: 'rob-unbounded-1',
      department: 'trading',
      action: 'open_position',
      tags: ['leverage'],
    });
    assert.equal(clauseBlocked.decision, 'DENY');
    assert.ok(clauseBlocked.violations.includes('CUSTOM_CLAUSE_DENY:NO-MARGIN-LEVERAGE'));

    // Revoke constitution -> fail closed!
    revokeRobotConstitution(db, { robotId: 'rob-unbounded-1', reason: 'Decommissioned' }, OWNER);
    assert.equal(getActiveRobotConstitution(db, 'rob-unbounded-1'), null);
    const failClosed = evaluateConstitutionAction(db, { robotId: 'rob-unbounded-1', action: 'read' });
    assert.equal(failClosed.decision, 'DENY');
    assert.ok(failClosed.violations.some((v) => v.includes('NO_ACTIVE_CONSTITUTION')));

    const summary = getConstitutionCenterSummary(db);
    assert.equal(summary.activeConstitutions, 3);
    assert.equal(summary.revokedConstitutions, 1);
  } finally {
    db.close();
  }
});

test('Free-Form Genome Composer builds 100% custom robots across arbitrary catalog & custom genes, traits, hybrids & generational upgrades', () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    // Register bespoke custom genes outside the 682 catalog
    const philGene = registerCustomGene(
      db,
      {
        code: 'dialectic-first-principles',
        nameAr: 'التحليل الفلسفي وفق المبادئ الأولى',
        nameEn: 'First-Principles Dialectic Reasoning',
        category: 'philosophy',
        kind: 'COGNITIVE_TRAIT',
        description: 'تفكيك المشكلات المعقدة منطقياً وفلسفياً وإعادة بنائها.',
        parameters: { depth: 'exhaustive', fallacyDetection: true },
      },
      OWNER,
    );
    assert.equal(philGene.id, 'custom.philosophy.dialectic-first-principles');

    const tradeGene = registerCustomGene(
      db,
      {
        code: 'orderflow-risk-discipline',
        nameAr: 'انضباط إدارة المخاطر والسيولة في الأسواق',
        nameEn: 'Market Microstructure & Risk Discipline',
        category: 'trading',
        kind: 'DOMAIN_CAPABILITY',
        description: 'تحليل عمق السيولة وحدود المخاطر بدقة عشرية.',
      },
      OWNER,
    );

    // Search unified gene pool (682 catalog + custom genes)
    const searchRes = listAvailableGenes(db, { query: 'dialectic' });
    assert.equal(searchRes.catalogGenePoolSize, 682);
    assert.equal(searchRes.customGenePoolSize, 2);
    assert.equal(searchRes.items[0].id, philGene.id);

    // Manufacture a 100% custom robot from scratch (NO baseBlueprintId!) mixing genes across catalog + custom + inline!
    const robotA = manufactureCustomRobot(
      db,
      {
        name: 'فيلسوف التداول والاستراتيجية',
        world: 'business',
        team: 'Strategic Research',
        specialization: 'philosophy-driven-quantitative-strategy',
        baseBlueprintId: null,
        catalogGeneIds: ['core.discovery', 'core.evidence-retrieval', 'platform.software-engineering.capability-01'],
        customGeneIds: [philGene.id, tradeGene.id],
        inlineCustomGenes: [
          {
            code: 'classical-arabic-eloquence',
            nameAr: 'البلاغة العربية وصياغة التقارير السيادية',
            nameEn: 'Classical Arabic Rhetoric',
            category: 'languages',
            kind: 'LANGUAGE_FACULTY',
          },
        ],
        traits: [
          { key: 'zero-hype', labelAr: 'صفر تهويل وموضوعية مطلقة', labelEn: 'Absolute Objectivity', weight: 95 },
          'التفكير النقدي المتقدم',
        ],
        domainKeys: ['philosophy-logic-humanities', 'trading-markets', 'languages-linguistics'],
        boundEngines: ['financial-feasibility', 'risk-decision'],
        constitution: {
          policyTier: 'CAPPED_AUTONOMY',
          title: 'دستور فيلسوف التداول',
          rules: {
            allowedWorlds: ['business', 'intelligence'],
            limits: { maxDailyBudgetSar: '750.00', maxDailyTasks: 100 },
          },
        },
      },
      OWNER,
    );
    assert.equal(robotA.robot.blueprintId, 'custom.sovereign.composed');
    assert.equal(robotA.robot.status, 'REVIEW');
    assert.equal(robotA.executable, false);
    assert.equal(robotA.genome.generation, 1);
    assert.equal(robotA.genome.catalogGeneIds.length, 3);
    assert.equal(robotA.genome.customGeneIds.length, 3);
    assert.equal(robotA.constitution.policyTier, 'CAPPED_AUTONOMY');
    assert.equal(robotA.constitution.rules.limits.maxDailyBudgetSar, '750.00');

    // Manufacture a second custom robot and cross-breed a Hybrid Generation!
    const robotB = manufactureCustomRobot(
      db,
      {
        name: 'مهندس التصميم والتسويق السيادي',
        world: 'marketing',
        team: 'Creative Engineering',
        specialization: 'creative-brand-engineering',
        catalogGeneIds: ['core.provenance'],
        traits: [{ key: 'visual-perfection', labelAr: 'إتقان بصري 300 DPI', labelEn: 'Visual Perfection', weight: 90 }],
        domainKeys: ['design-creative-ux', 'marketing-advertising'],
        constitution: { policyTier: 'UNBOUNDED_SOVEREIGN' },
      },
      OWNER,
    );

    const hybrid = composeHybridGenome(
      db,
      {
        robotId: 'rob-hybrid-001',
        parentGenomeIds: [robotA.genome.id, robotB.genome.id],
        specifications: { primarySpecialization: 'executive-polymath-hybrid' },
      },
      OWNER,
    );
    assert.equal(hybrid.parentGenomeIds.length, 2);
    assert.ok(hybrid.catalogGeneIds.includes('core.provenance'));
    assert.ok(hybrid.customGeneIds.includes(philGene.id));
    assert.ok(hybrid.specifications.domainKeys.includes('philosophy-logic-humanities'));
    assert.ok(hybrid.specifications.domainKeys.includes('design-creative-ux'));

    // Generational upgrade of robotA: generation 1 -> 2
    const upgraded = upgradeRobotGenome(
      db,
      {
        robotId: robotA.robot.id,
        addCatalogGeneIds: ['core.provenance'],
        upsertTraits: [{ key: 'meta-cognition', labelAr: 'ما وراء المعرفة', labelEn: 'Metacognition', weight: 100 }],
        rationale: 'Upgrade after strategic review',
      },
      OWNER,
    );
    assert.equal(upgraded.generation, 2);
    assert.equal(getRobotGenome(db, robotA.robot.id).generation, 2);
    assert.ok(getCustomGenomeSummary(db).activeCustomGenes >= 3);

    // Zero-PII Sovereignty guard blocks customer IBAN inside custom traits/specs!
    assert.throws(
      () =>
        manufactureCustomRobot(
          db,
          {
            name: 'روبوت اختبار PII',
            world: 'business',
            mission: 'تحويل إلى SA0380000000608010167519',
            catalogGeneIds: ['core.discovery'],
          },
          OWNER,
        ),
      /Sovereignty violation.*IBAN/,
    );
  } finally {
    db.close();
  }
});
