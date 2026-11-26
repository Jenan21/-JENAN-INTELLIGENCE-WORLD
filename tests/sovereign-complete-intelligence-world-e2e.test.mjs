import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { generateKey } from '../src/security/crypto-envelope.mjs';
import {
  broadcastRobotExperience,
  discoverKnowledgeResources,
  inheritDomainExperiencesForRobot,
  publishEncyclopediaArticle,
  recognizeDocumentText,
  registerEncyclopediaDomain,
  reviewEncyclopediaArticle,
  reviewExperienceBroadcast,
  scanDocumentBuffer,
  seedMasterEncyclopediaDomains,
} from '../src/knowledge/encyclopedia-and-experience-hub.mjs';
import {
  completeRetrainingAndPromoteRobotGeneration,
  registerDynamicAcademyDomain,
  reviewAndApplyCurriculumProposal,
  sendFactoryRobotToAcademy,
} from '../src/academy/academy-self-evolution-engine.mjs';
import { proposeCurriculumChange } from '../src/academy/evolution-and-operations-service.mjs';
import {
  completeAcademicCourse,
  completeAcademicLab,
  recordAcademyExam,
  reviewAcademyCertification,
  startAcademicCourse,
} from '../src/academy/registry.mjs';
import { manufactureCustomRobot } from '../src/factory/custom-genome-composer.mjs';
import { recordMissionPerformance } from '../src/evolution/robot-evolution-and-rd-engine.mjs';
import {
  encryptPlaintextRecords,
  inspectEncryptionCenterStatus,
  issueRobotCryptographicIdentity,
  revokeRobotCryptographicIdentity,
  rotateEncryptionKeys,
  signSovereignAttestation,
  verifyEncryptedRecords,
  verifySovereignAttestation,
} from '../src/security/encryption-center-service.mjs';

const OWNER = { id: 'owner-sovereign', role: 'SUPER_ADMIN' };
const KNOW_REV = { id: 'knowledge-rev-1', role: 'KNOWLEDGE_REVIEWER' };
const ACAD_EVAL = { id: 'academy-eval-1', role: 'ACADEMY_EVALUATOR' };
const ACAD_REV = { id: 'academy-rev-1', role: 'ACADEMY_REVIEWER' };

test('Encyclopedia (12+ domains incl. Philosophy/Trading), Experience Broadcast & New-Robot Inheritance, Academy Self-Evolution, R&D Rehabilitation, and Encryption Key-Rotation/Ed25519 Identity', async () => {
  const db = openStore();
  try {
    initializePrivateFactoryStore(db);

    // 1. Seed all 12 universal encyclopedia domains + dynamically add a 13th custom domain
    const seeded = seedMasterEncyclopediaDomains(db, OWNER);
    assert.equal(seeded.totalDomains, 12);
    assert.ok(seeded.domains.some((d) => d.domainKey === 'philosophy-logic-humanities'));
    assert.ok(seeded.domains.some((d) => d.domainKey === 'trading-markets'));
    assert.ok(seeded.domains.some((d) => d.domainKey === 'programming-software-ai'));

    const customDomain = registerEncyclopediaDomain(
      db,
      {
        domainKey: 'quantum-decision-science',
        titleAr: 'علوم القرار الكمي المتقدم',
        titleEn: 'Quantum Decision Science',
        category: 'FRONTIER',
        subdisciplines: ['bayesian-networks', 'game-theory'],
      },
      OWNER,
    );
    assert.equal(customDomain.domainKey, 'quantum-decision-science');

    // 2. Publish & independently approve Encyclopedia article + governed discovery (never leaks drafts)
    const artDraft = publishEncyclopediaArticle(
      db,
      {
        domainKey: 'philosophy-logic-humanities',
        subdiscipline: 'formal-logic',
        title: 'مبادئ الاستدلال المنطقي وتجنب المغالطات',
        summary: 'مرجع تأسيسي في المنطق الصوري والاستدلال الاستنباطي والاستقرائي.',
        content: 'المادة العلمية الكاملة لقواعد القياس المنطقي وكشف المغالطات الصورية وغير الصورية.',
        sourceRef: 'jenan-encyclopedia://philosophy/logic-101',
        geographyCodes: ['SA', 'GLOBAL'],
      },
      OWNER,
    );
    // Draft MUST NOT appear in governed discovery
    assert.equal(discoverKnowledgeResources(db, { domainKeys: ['philosophy-logic-humanities'] }).status, 'NOT_AVAILABLE');
    // Self-approval MUST fail closed (403)
    assert.throws(() => reviewEncyclopediaArticle(db, { articleId: artDraft.id, decision: 'APPROVED' }, OWNER), /Independent reviewer/);
    reviewEncyclopediaArticle(db, { articleId: artDraft.id, decision: 'APPROVED' }, KNOW_REV);

    const discovered = discoverKnowledgeResources(db, {
      domainKeys: ['philosophy-logic-humanities'],
      geographyCodes: ['SA'],
      includeContent: true,
    });
    assert.equal(discovered.status, 'FOUND');
    assert.equal(discovered.candidates.length, 1);

    // Scanner & OCR fail-closed when unconfigured (zero fabrication!)
    const scanUnavail = await scanDocumentBuffer(Buffer.from('hello'), { env: {} });
    assert.equal(scanUnavail.verdict, 'UNAVAILABLE');
    const ocrUnavail = await recognizeDocumentText(Buffer.from('img'), { env: {} });
    assert.equal(ocrUnavail.status, 'UNAVAILABLE');

    // 3. Veteran Robot broadcasts field-tested experience & skills -> New Robot inherits them automatically!
    const veteran = manufactureCustomRobot(
      db,
      {
        name: 'خبير الفلسفة والتفكير النقدي (جيل قديم)',
        world: 'intelligence',
        team: 'Philosophy & Reasoning',
        specialization: 'philosophical-reasoning',
        catalogGeneIds: ['core.discovery'],
        domainKeys: ['philosophy-logic-humanities'],
        constitution: { policyTier: 'UNBOUNDED_SOVEREIGN' },
      },
      OWNER,
    );
    const bcast = broadcastRobotExperience(
      db,
      {
        sourceRobotId: veteran.robot.id,
        domainKey: 'philosophy-logic-humanities',
        specialization: 'philosophical-reasoning',
        title: 'خبرة تفكيك الحجج المعقدة في العقود والقرارات الاستراتيجية',
        experienceSummary: 'تم استخلاص منهجية من 5 خطوات لاكتشاف التناقضات الخفية في وثائق القرارات الاستراتيجية.',
        acquiredSkills: ['fallacy-detection', 'first-principles-decomposition', 'dialectic-synthesis'],
        lessonsLearned: ['فصل المقدمات الضمنية قبل تقييم النتائج يرفع دقة القرار.'],
        pitfallsAvoided: ['الوقوع في مغالطة الانحياز التأكيدي عند تحليل بيانات السوق.'],
        evidenceRefs: ['evidence://philosophy-audit/case-2026-01'],
        confidenceScore: 96,
        impactLevel: 'CRITICAL',
      },
      ACAD_EVAL,
    );
    reviewExperienceBroadcast(db, { broadcastId: bcast.id, decision: 'PUBLISHED', reviewNotes: 'Verified' }, KNOW_REV);

    // 4. Academy Self-Evolution: register dynamic domain + approve curriculum evolution proposal!
    const acadDom = registerDynamicAcademyDomain(
      db,
      {
        domainKey: 'philosophy-logic-humanities',
        collegeKey: 'humanities-and-logic',
        titleAr: 'كلية الفلسفة والمنطق والمنهج العلمي',
        titleEn: 'College of Philosophy & Formal Logic',
        specialization: 'philosophical-reasoning',
      },
      OWNER,
    );
    const prop = proposeCurriculumChange(
      db,
      {
        programId: acadDom.programId,
        sourceExperienceId: bcast.id,
        title: 'تطوير منهج المنطق لدمج خبرة كشف المغالطات الاستراتيجية',
        rationale: 'استفادة مباشرة من الخبرة الموثّقة للروبوت الخبير.',
      },
      OWNER,
    );
    const evolved = reviewAndApplyCurriculumProposal(
      db,
      {
        proposalId: prop.id,
        decision: 'APPROVED',
        newLessons: [
          {
            title: 'درس تطبيقي: كشف التناقضات في القرارات',
            content: 'خطوات التحليل الاستنباطي الموثّق للقرارات الاستراتيجية.',
          },
        ],
        newSkills: [{ code: 'FALLACY_AUDIT', title: 'تدقيق المغالطات المنطقية', minimumLevel: 'EXPERT' }],
      },
      ACAD_REV,
    );
    assert.equal(evolved.status, 'APPROVED');
    assert.equal(evolved.version, 1);
    assert.equal(evolved.addedLessons, 1);
    assert.equal(evolved.addedSkills, 1);

    // 5. Manufacture a BRAND-NEW robot & send it from Factory -> Academy:
    //    MUST automatically attach the Philosophy Encyclopedia bundle AND inherit veteran robot's experiences & skills!
    const rookie = manufactureCustomRobot(
      db,
      {
        name: 'روبوت فلسفة ومنطق جديد',
        world: 'business',
        team: 'Advisory',
        specialization: 'philosophical-reasoning',
        catalogGeneIds: ['core.discovery'],
        domainKeys: ['philosophy-logic-humanities'],
        constitution: {
          policyTier: 'DEPARTMENT_SCOPED',
          rules: { allowedWorlds: ['business'], allowedDepartments: ['Advisory'] },
        },
      },
      OWNER,
    );
    const enrolled = sendFactoryRobotToAcademy(
      db,
      { robotId: rookie.robot.id, targetLevel: 'EXPERT' },
      OWNER,
    );
    assert.equal(enrolled.encyclopediaBundle.articleCount, 1);
    assert.equal(enrolled.experienceInheritance.totalInherited, 1);
    assert.ok(enrolled.experienceInheritance.inheritedSkills.includes('fallacy-detection'));
    // Re-running inheritance is idempotent (0 duplicate rows)
    const repeatInherit = inheritDomainExperiencesForRobot(
      db,
      { targetRobotId: rookie.robot.id, domainKeys: ['philosophy-logic-humanities'] },
      OWNER,
    );
    assert.equal(repeatInherit.newlyInheritedCount, 0);

    // 6. R&D Closed-Loop Rehabilitation: 3 critical failures -> auto-suspend -> retrain & promote to Generation 2!
    for (let i = 1; i <= 3; i++) {
      recordMissionPerformance(
        db,
        {
          profileId: enrolled.academyProfileId,
          robotId: rookie.robot.id,
          title: `Critical Logic Stress Test ${i}`,
          outcome: 'FAILED',
          complexity: 90,
          qualityScore: 30,
          risk: 'CRITICAL',
          validated: true,
        },
        ACAD_EVAL,
      );
    }
    const promoted = completeRetrainingAndPromoteRobotGeneration(
      db,
      {
        robotId: rookie.robot.id,
        retrainingSummary: 'إعادة تأهيل شاملة على تحليل المقدمات المنطقية ومعالجة الحالات الحدية.',
        evidenceRefs: ['retrain://lab-run-901'],
        addCatalogGeneIds: ['core.provenance'],
        domainKey: 'philosophy-logic-humanities',
        broadcastLessons: { acquiredSkills: ['edge-case-resilience'], lessonsLearned: ['التحقق المزدوج من المقدمات'] },
      },
      { evaluator: ACAD_EVAL, reviewer: ACAD_REV },
    );
    assert.equal(promoted.generation, 2);
    assert.equal(promoted.resolvedRetrainingCount, 1);
    assert.ok(promoted.experienceBroadcast.id);

    // 7. Operational Encryption Center: encrypt plaintext -> verify -> rotate k1->k2 (rewrap & reencrypt) -> Ed25519 identity & attestation!
    const k1 = generateKey();
    const k2 = generateKey();
    const encEnvV1 = {
      JENAN_ENCRYPTION: 'on',
      JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1 }),
      JENAN_ENCRYPTION_ACTIVE_KEY: 'k1',
    };
    const encEnvV2 = {
      JENAN_ENCRYPTION: 'on',
      JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1, k2 }),
      JENAN_ENCRYPTION_ACTIVE_KEY: 'k2',
    };

    const preStatus = inspectEncryptionCenterStatus(db, { env: encEnvV1 });
    assert.ok(preStatus.counts.plaintextFields > 0);
    const dryRun = encryptPlaintextRecords(db, { apply: false }, OWNER, { env: encEnvV1 });
    assert.equal(dryRun.changed, preStatus.counts.plaintextFields);

    const applied = encryptPlaintextRecords(db, { apply: true, operator: 'owner-init-seal' }, OWNER, { env: encEnvV1 });
    assert.equal(applied.changed, preStatus.counts.plaintextFields);
    const verifiedV1 = verifyEncryptedRecords(db, { env: encEnvV1 });
    assert.equal(verifiedV1.allValid, true);
    assert.equal(verifiedV1.plaintext, 0);
    assert.equal(verifiedV1.readable, applied.changed);

    // Rotate k1 -> k2 via rewrap AND reencrypt
    const rotatedRewrap = rotateEncryptionKeys(
      db,
      { toKeyId: 'k2', reencrypt: false, apply: true, operator: 'owner-rot-1' },
      OWNER,
      { env: encEnvV2 },
    );
    assert.equal(rotatedRewrap.changed, applied.changed);
    assert.equal(rotatedRewrap.failed, 0);
    assert.equal(verifyEncryptedRecords(db, { env: encEnvV2 }).allValid, true);

    const rotatedReenc = rotateEncryptionKeys(
      db,
      { toKeyId: 'k2', reencrypt: true, apply: true, operator: 'owner-rot-2' },
      OWNER,
      { env: encEnvV2 },
    );
    assert.equal(rotatedReenc.changed, applied.changed);
    assert.equal(verifyEncryptedRecords(db, { env: encEnvV2 }).allValid, true);

    // Ed25519 Robot Identity + Sovereign Attestation + Tamper Detection + Revocation
    const ident = issueRobotCryptographicIdentity(db, { robotId: rookie.robot.id, world: 'business' }, OWNER, { env: encEnvV2 });
    assert.equal(ident.algorithm, 'Ed25519');
    assert.equal(ident.privateKeyStoredSealed, true);

    const samplePayload = { robotId: rookie.robot.id, policyTier: 'DEPARTMENT_SCOPED', generation: 2 };
    const signed = signSovereignAttestation(
      db,
      { subjectType: 'CONSTITUTION', subjectId: rookie.constitution.id, payload: samplePayload, signerKind: 'ROBOT_IDENTITY', robotId: rookie.robot.id },
      OWNER,
      { env: encEnvV2 },
    );
    assert.equal(verifySovereignAttestation(db, { attestationId: signed.attestationId, payload: samplePayload }).valid, true);
    assert.equal(
      verifySovereignAttestation(db, { attestationId: signed.attestationId, payload: { ...samplePayload, generation: 99 } }).reason,
      'PAYLOAD_DIGEST_MISMATCH',
    );
    revokeRobotCryptographicIdentity(db, { robotId: rookie.robot.id, reason: 'Key rotation drill' }, OWNER);
    assert.equal(
      verifySovereignAttestation(db, { attestationId: signed.attestationId, payload: samplePayload }).reason,
      'SIGNER_KEY_REVOKED',
    );
  } finally {
    db.close();
  }
});

test('End-to-End HTTP Sovereign World Fulfillment: External World Order -> Sales Quote -> Custom Factory + Constitution -> Academy + Encyclopedia + Experience Inheritance -> Certification -> Ed25519 Signed Delivery -> Isolated World Pickup & Cross-World Denial', async () => {
  const db = openStore();
  const ownerSecret = 'o'.repeat(64);
  const reviewerSecret = 'r'.repeat(64);
  const portalSecret = 'p'.repeat(64);
  const bizToken = 'b'.repeat(64);
  const storesToken = 's'.repeat(64);

  const { server } = createServer({
    db,
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId: 'owner-uid',
    enforceImmunity: true,
    worldTokensJSON: JSON.stringify({ business: bizToken, stores: storesToken }),
    worldPermissions: {
      business: { operations: ['orders:create', 'orders:read', 'results:read'] },
      stores: { operations: ['orders:create', 'orders:read', 'results:read'] },
    },
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ownerHeaders = { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' };
  const bizHeaders = { authorization: `Bearer ${bizToken}`, 'content-type': 'application/json' };
  const storesHeaders = { authorization: `Bearer ${storesToken}`, 'content-type': 'application/json' };
  const actor = { id: 'owner-uid', role: 'SUPER_ADMIN' };

  try {
    // 1. Seed Master Encyclopedia & publish a verified Trading article + senior robot experience over HTTP!
    const seedRes = await fetch(`${base}/api/v1/encyclopedia/domains/seed-master`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ actor }),
    });
    assert.equal(seedRes.status, 201);

    const artRes = await fetch(`${base}/api/v1/encyclopedia/articles`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        actor,
        domainKey: 'trading-markets',
        title: 'أسس إدارة المخاطر والسيولة المؤسسية',
        summary: 'قواعد حساب حجم المركز وإدارة التراجع.',
        content: 'المحتوى العلمي المعتمد لقواعد التحوط وإدارة السيولة في الأسواق.',
        sourceRef: 'jenan-encyclopedia://trading/risk-101',
      }),
    });
    assert.equal(artRes.status, 201);
    const artBody = await artRes.json();

    const revArt = await fetch(`${base}/api/v1/encyclopedia/articles/review`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ actor, articleId: artBody.id, decision: 'APPROVED', reviewer: KNOW_REV }),
    });
    assert.equal(revArt.status, 200);

    const bcastRes = await fetch(`${base}/api/v1/experiences/broadcast`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({
        actor,
        sourceRobotId: 'veteran-quant-001',
        domainKey: 'trading-markets',
        specialization: 'institutional-risk-trading',
        title: 'خبرة تفادي فجوات السيولة في الإغلاق الأسبوعي',
        experienceSummary: 'تقليص الانكشاف بنسبة 40% قبل الإغلاق يمنع الانزلاق السعري.',
        acquiredSkills: ['liquidity-gap-shield', 'decimal-risk-sizing'],
        evidenceRefs: ['backtest://2026-q3-liquidity'],
      }),
    });
    assert.equal(bcastRes.status, 201);
    const bcastBody = await bcastRes.json();

    await fetch(`${base}/api/v1/experiences/review`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ actor, broadcastId: bcastBody.id, decision: 'PUBLISHED', reviewer: KNOW_REV }),
    });

    // 2. External Business World submits a custom Robot Order via authenticated Bridge!
    const orderRes = await fetch(`${base}/api/bridge/fulfillment/orders`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        idempotencyKey: 'biz-order-trading-robot-001',
        orderKind: 'ROBOT',
        contractType: 'PURCHASE',
        title: 'روبوت تحليل المخاطر والتداول المؤسسي',
        description: 'إنتاج روبوت مخصص لتحليل مخاطر المحافظ والأسواق لصالح عالم الأعمال.',
        specialization: 'institutional-risk-trading',
        quantity: 1,
        unitPriceSar: '4000.00',
        discountPct: '10',
        targetDepartment: 'treasury-risk',
        targetMission: 'مراقبة مخاطر المحافظ والسيولة بدقة decimal.js',
        domainKeys: ['trading-markets'],
        genomeSpec: {
          catalogGeneIds: ['core.discovery', 'core.evidence-retrieval'],
          inlineCustomGenes: [
            {
              code: 'treasury-var-calculator',
              nameAr: 'حاسبة القيمة المعرضة للمخاطر',
              nameEn: 'Treasury VaR Calculator',
              category: 'trading',
              kind: 'DOMAIN_CAPABILITY',
            },
          ],
          traits: [{ key: 'zero-reckless-trades', labelAr: 'انضباط مخاطر صارم', labelEn: 'Strict Risk Discipline', weight: 100 }],
        },
        constitutionSpec: {
          policyTier: 'CAPPED_AUTONOMY',
          title: 'دستور روبوت مخاطر الخزينة',
          rules: {
            allowedWorlds: ['business'],
            allowedDepartments: ['treasury-risk'],
            limits: { maxDailyTasks: 200, maxDailyBudgetSar: '500.00' },
          },
        },
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderBody = await orderRes.json();
    assert.equal(orderBody.order.requestingWorld, 'business');
    // 4000 - 10% = 3600 + 15% VAT (540) = 4140.00 SAR exact!
    assert.equal(orderBody.order.quote.totalSar, '4140.00');

    // 3. Sales Department approves the order
    const salesRes = await fetch(`${base}/api/v1/fulfillment/orders/approve-sales`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ actor, orderId: orderBody.order.id, approve: true, salesNotes: 'موافق تجارياً' }),
    });
    assert.equal(salesRes.status, 200);

    // 4. Factory manufactures custom robot + dynamic Constitution AND sends straight to Academy + Encyclopedia + Experience Inheritance!
    const execRes = await fetch(`${base}/api/v1/fulfillment/orders/execute`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ actor, orderId: orderBody.order.id, targetLevel: 'ELITE' }),
    });
    assert.equal(execRes.status, 201);
    const execBody = await execRes.json();
    assert.equal(execBody.manufacturedRobots.length, 1);
    assert.equal(execBody.academyEnrollments[0].encyclopediaBundle.articleCount, 1);
    assert.equal(execBody.academyEnrollments[0].experienceInheritance.totalInherited, 1);
    assert.ok(execBody.academyEnrollments[0].experienceInheritance.inheritedSkills.includes('liquidity-gap-shield'));

    // Trying to dispatch BEFORE Academy Certification MUST fail closed (403)!
    const prematureDispatch = await fetch(`${base}/api/v1/fulfillment/orders/dispatch`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ actor, orderId: orderBody.order.id }),
    });
    assert.equal(prematureDispatch.status, 403);

    // 5. Complete real independent Academy exams & independent Certification!
    const profileId = execBody.academyEnrollments[0].academyProfileId;
    startAcademicCourse(db, profileId, OWNER);
    completeAcademicCourse(db, profileId, OWNER);
    recordAcademyExam(db, { profileId, assessmentType: 'THEORY', score: 94, evidence: 'theory-pass' }, ACAD_EVAL);
    completeAcademicLab(db, profileId, OWNER);
    recordAcademyExam(db, { profileId, assessmentType: 'PRACTICAL', score: 92, evidence: 'lab-pass' }, ACAD_EVAL);
    recordAcademyExam(db, { profileId, assessmentType: 'BLIND', score: 91, evidence: 'blind-pass' }, ACAD_EVAL);
    recordAcademyExam(db, { profileId, assessmentType: 'REAL_WORLD', score: 95, evidence: 'real-world-pass' }, ACAD_EVAL);
    const cert = reviewAcademyCertification(db, profileId, ACAD_REV, { validityDays: 365 });
    assert.equal(cert.certified, true);

    // 6. Now Encryption Center seals + Ed25519 signs robot identity, constitution, genome, certificate & dispatches to Business World!
    const dispatchRes = await fetch(`${base}/api/v1/fulfillment/orders/dispatch`, {
      method: 'POST',
      headers: ownerHeaders,
      body: JSON.stringify({ actor, orderId: orderBody.order.id }),
    });
    assert.equal(dispatchRes.status, 201);
    const dispatchBody = await dispatchRes.json();
    assert.equal(dispatchBody.targetWorld, 'business');
    assert.equal(dispatchBody.manifest.robots[0].constitution.policyTier, 'CAPPED_AUTONOMY');
    assert.equal(dispatchBody.manifest.robots[0].activationState, 'DELIVERED_AWAITING_WORLD_OWNER_ACTIVATION');
    assert.equal(dispatchBody.manifest.robots[0].executableByDefault, false);
    assert.ok(dispatchBody.manifest.robots[0].cryptographicIdentity.publicKeyPem.includes('BEGIN PUBLIC KEY'));

    // 7. Stores World MUST see ZERO deliveries & MUST get 403 trying to acknowledge Business World's delivery!
    const storesList = await (await fetch(`${base}/api/bridge/deliveries`, { headers: storesHeaders })).json();
    assert.equal(storesList.deliveries.length, 0);
    const storesHijack = await fetch(`${base}/api/bridge/deliveries/ack`, {
      method: 'POST',
      headers: storesHeaders,
      body: JSON.stringify({ deliveryId: dispatchBody.deliveryId }),
    });
    assert.equal(storesHijack.status, 403);

    // 8. Business World pulls its own Ed25519-verified delivery and acknowledges receipt!
    const bizList = await (await fetch(`${base}/api/bridge/deliveries`, { headers: bizHeaders })).json();
    assert.equal(bizList.deliveries.length, 1);
    assert.equal(bizList.deliveries[0].signatureVerified, true);

    const bizAck = await fetch(`${base}/api/bridge/deliveries/ack`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({ deliveryId: dispatchBody.deliveryId, receiptNotes: 'تم الاستلام والتحقق في عالم الأعمال' }),
    });
    assert.equal(bizAck.status, 200);
    const ackBody = await bizAck.json();
    assert.equal(ackBody.status, 'DELIVERED_CONFIRMED');

    // 9. Verify Owner Command Overview reflects ALL new sovereign subsystems live!
    const ov = await (await fetch(`${base}/api/v1/owner/overview`, { headers: ownerHeaders })).json();
    assert.equal(ov.sovereignRelease, '3.0.0-complete-intelligence-world');
    assert.equal(ov.centralEngines.totalEngines, 29);
    assert.equal(ov.constitutions.activeConstitutions, 1);
    assert.equal(ov.customGenomes.activeComposedGenomes, 1);
    assert.equal(ov.encyclopediaAndExperience.activeDomains, 12);
    assert.equal(ov.encyclopediaAndExperience.publishedExperienceBroadcasts, 1);
    assert.equal(ov.encyclopediaAndExperience.totalRobotInheritances, 1);
    assert.equal(ov.encryptionCenter.identities.activeRobotIdentities, 1);
    assert.ok(ov.encryptionCenter.identities.signedAttestations >= 4);
    assert.equal(ov.worldFulfillment.confirmedDeliveries, 1);
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
});
