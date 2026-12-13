import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import {
  listComposedRobots,
  manufactureCustomRobot,
  manufactureHybridRobot,
  registerCustomGene,
  upgradeRobotGenome,
} from '../src/factory/custom-genome-composer.mjs';
import {
  assignCustomSpecialistToSwarm,
  createCustomSwarm,
  getSovereignSwarmsOverview,
  provisionSovereignSwarms,
} from '../src/swarms/sovereign-swarms-corps.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const OWNER = { id: 'owner:unrestricted-foundry', role: 'SUPER_ADMIN' };

test('Unrestricted Gene & Robot Foundry manufactures any count, any robot type/world, any custom swarm, any custom/inline genes, hybrid offspring, and generational upgrades at 0.00 SAR while keeping Dark-Forge containment intact', () => {
  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);
    provisionSovereignSwarms(db, {}, OWNER);

    // 1. Invent arbitrary new custom genes with custom categories & kinds
    const g1 = registerCustomGene(
      db,
      {
        code: 'quantum-spatial-optimizer',
        nameAr: 'جين التحسين المكاني الفائق',
        category: 'spatial-quantum',
        kind: 'COGNITIVE_TRAIT',
        description: 'تحسين المسارات المكانية وتحليل الكثافة لحظياً بصفر تكلفة',
      },
      OWNER,
    );
    const g2 = registerCustomGene(
      db,
      {
        code: 'zero-trust-dom-shield',
        nameAr: 'جين درع الواجهات الصارم ضد XSS',
        category: 'cyber-ui',
        kind: 'SAFETY_GUARD',
        description: 'منع كامل للأنماط المضمّنة وفحص CSP الصارم في كل مكوّن',
      },
      OWNER,
    );
    assert.equal(g1.code, 'quantum-spatial-optimizer');
    assert.equal(g2.code, 'zero-trust-dom-shield');

    // 2. Create a brand-new 13th custom swarm in any world (even a newly invented world)
    const customSwarm = createCustomSwarm(
      db,
      {
        swarmKey: 'INT_MAP_CYBER_GUARDIANS',
        wing: 'INTERNAL',
        world: 'map',
        sectionKey: 'map-cyber-defense',
        sectionAr: 'حراسة وأمن خريطة جنان',
        nameAr: 'سرب حراسة واستقرار خريطة جنان السيادية',
        missionAr: 'مراقبة وتأمين بلاطات الخرائط وواجهات الملاحة على مدار الساعة',
      },
      OWNER,
    );
    assert.equal(customSwarm.created, true);
    assert.equal(customSwarm.productionCostSar, '0.00');

    // 3. Assign a specialist to the custom swarm with a FREE-FORM roleKey (not in preset 12!),
    //    NO catalog blueprint cage, custom genes + inline custom gene + custom behavioral traits!
    const customSpec = assignCustomSpecialistToSwarm(
      db,
      {
        swarmKey: 'INT_MAP_CYBER_GUARDIANS',
        roleKey: 'FORENSIC_TILE_GUARDIAN_X9', // completely new custom role/type!
        blueprintId: 'custom.sovereign.composed', // zero catalog blueprint cage!
        nameAr: 'حارس البلاطات المتجهة الجنائي',
        serviceAr: 'تدقيق سلامة PMTiles وحماية مسارات OSRM',
        customGeneIds: [g1.code, g2.code],
        inlineCustomGenes: [
          {
            code: 'pmtiles-byte-range-sentinel',
            nameAr: 'جين فحص نطاقات البايت للبلاطات',
            category: 'map-storage',
            kind: 'DOMAIN_CAPABILITY',
            description: 'التحقق من سلامة رؤوس PMTiles v3 ومنع تجاوز الحجم',
            upsert: true,
          },
        ],
        traits: ['دقة جنائية 100%', 'استجابة أقل من 10 مللي ثانية'],
      },
      OWNER,
    );
    assert.equal(customSpec.productionCostSar, '0.00');
    assert.equal(customSpec.roleKey, 'FORENSIC_TILE_GUARDIAN_X9');
    assert.equal(customSpec.blueprintId, 'custom.sovereign.composed');
    assert.ok(customSpec.totalGenesCount >= 6); // 3 zero-cost swarm genes + g1 + g2 + inline gene

    // Verify fullyProvisioned stays true even with >12 swarms!
    const ov = getSovereignSwarmsOverview(db);
    assert.equal(ov.fullyProvisioned, true);
    assert.ok(ov.stats.provisionedSwarmsCount >= 13);

    // 4. Manufacture an unrestricted batch of 10 distinct standalone custom robots across any worlds/tiers
    const batchRobots = [];
    const tiers = ['DEPARTMENT_SCOPED', 'CAPPED_AUTONOMY', 'RESTRICTED', 'UNBOUNDED_SOVEREIGN', 'CUSTOM'];
    for (let i = 0; i < 10; i += 1) {
      const produced = manufactureCustomRobot(
        db,
        {
          name: `روبوت سيادي حر #${i + 1}`,
          world: `custom-world-${(i % 4) + 1}`,
          specialization: `free-specialty-type-${i + 1}`,
          customGeneIds: i % 2 === 0 ? [g1.code] : [g2.code],
          inlineCustomGenes: [
            {
              code: `dynamic-gene-batch-${i + 1}`,
              nameAr: `جين مبتكر تلقائي #${i + 1}`,
              category: 'batch-foundry',
              kind: 'CUSTOM',
              description: 'قدرة مخصصة مولدة لحظياً أثناء الإنتاج',
              upsert: true,
            },
          ],
          traits: [`سمة حرة ${i + 1}`],
          constitution: { policyTier: tiers[i % tiers.length] },
        },
        OWNER,
      );
      batchRobots.push(produced);
    }
    assert.equal(batchRobots.length, 10);

    // 5. Cross-breed Parent #1 + Parent #2 into a brand-new Hybrid Child Robot + upgrade to Gen 2!
    const hybrid = manufactureHybridRobot(
      db,
      {
        parentRobotIds: [batchRobots[0].robot.id, batchRobots[1].robot.id],
        name: 'الهجين السيادي المتفوق (أمن + ذكاء مكاني)',
        world: 'map',
        specialization: 'hybrid-spatial-cyber-architect',
        inlineCustomGenes: [
          {
            code: 'hybrid-synergy-catalyst',
            nameAr: 'جين التآزر الهجين',
            category: 'hybrid-core',
            kind: 'COGNITIVE_TRAIT',
            description: 'دمج قدرات الأبوين بتناغم حتمي كامل',
            upsert: true,
          },
        ],
        traitOverrides: ['تناغم هجين كامل'],
      },
      OWNER,
    );
    assert.equal(hybrid.productionCostSar, '0.00');
    assert.equal(hybrid.robot.blueprintId, 'custom.sovereign.hybrid');
    assert.ok(hybrid.genome.customGeneIds.includes(g1.id));
    assert.ok(hybrid.genome.customGeneIds.includes(g2.id));
    assert.ok(hybrid.genome.customGeneIds.includes('custom.hybrid-core.hybrid-synergy-catalyst'));

    const upgraded = upgradeRobotGenome(
      db,
      {
        robotId: hybrid.robot.id,
        inlineCustomGenes: [
          {
            code: 'gen2-self-healing-ui',
            nameAr: 'جين الإصلاح الذاتي للواجهات (الجيل 2)',
            category: 'ui-evolution',
            kind: 'DOMAIN_CAPABILITY',
            description: 'ترقية الجيل الثاني لفحص وإصلاح التباين والـ CSP',
            upsert: true,
          },
        ],
        upsertTraits: ['جيل ثانٍ مطوّر'],
      },
      OWNER,
    );
    assert.equal(upgraded.generation, 2);
    assert.ok(upgraded.customGeneIds.includes('custom.ui-evolution.gen2-self-healing-ui'));

    const listed = listComposedRobots(db, { limit: 100 });
    assert.ok(listed.some((r) => r.id === hybrid.robot.id && r.isHybrid === true && r.generation === 2));

    // 6. Security invariant: Dark-Robot genes MUST still require the Dark-Genome Forge (403 on bypass)
    assert.throws(
      () =>
        registerCustomGene(
          db,
          {
            code: 'unauthorized-dark-bypass',
            nameAr: 'محاولة تجاوز',
            category: 'dark-sense',
            kind: 'CUSTOM',
            description: 'يجب أن يُرفض خارج مسبك الجينات الظلامية',
          },
          OWNER,
        ),
      /Dark-Genome Forge/,
    );
  } finally {
    db.close();
  }
});

test('Intelligence Center Admin HTTP API & UI expose Open Gene, Custom Swarm, Free Robot, Hybrid Robot, and Genome Upgrade endpoints', async () => {
  const ui = readFileSync(resolve(ROOT, 'public/index.html'), 'utf8');
  for (const id of [
    'openGeneCreateForm',
    'createCustomSwarmForm',
    'freeRobotManufactureForm',
    'hybridRobotForm',
    'upgradeGenomeForm',
  ]) {
    assert.match(ui, new RegExp(`id="${id}"`), `Missing form #${id} in public/index.html`);
  }

  const ownerSecret = randomBytes(32).toString('hex');
  const reviewerSecret = randomBytes(32).toString('hex');
  const db = openStore(':memory:');
  initializePrivateFactoryStore(db);

  const instance = createServer({
    db,
    ownerSecret,
    reviewerSecret,
    worldTokensJSON: JSON.stringify({ business: randomBytes(32).toString('hex') }),
    disableLegacyOwnerAuth: false,
    prelaunchLock: false,
    enforceImmunity: false,
  });
  await new Promise((res) => instance.server.listen(0, '127.0.0.1', res));
  const { port } = instance.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const loginRes = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ secret: ownerSecret }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie')?.split(';')[0] || '';

    const headers = { 'content-type': 'application/json', origin: base, cookie };

    // 1. POST /api/admin/genomes/genes
    const geneRes = await fetch(`${base}/api/admin/genomes/genes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        code: 'http-open-gene-1',
        nameAr: 'جين مفتوح عبر واجهة المركز',
        category: 'open-foundry',
        kind: 'CUSTOM',
        description: 'اختبار حي عبر HTTP',
      }),
    });
    assert.equal(geneRes.status, 201);

    // 2. POST /api/admin/swarms/create
    const swarmRes = await fetch(`${base}/api/admin/swarms/create`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        swarmKey: 'EXT_CUSTOM_HTTP_SWARM',
        wing: 'EXTERNAL',
        world: 'map',
        nameAr: 'سرب مخصص عبر الواجهة',
        missionAr: 'اختبار إنشاء سرب جديد بلا حدود',
      }),
    });
    assert.equal(swarmRes.status, 201);

    // 3. POST /api/admin/genomes/manufacture (2 parent robots)
    const rA = await (
      await fetch(`${base}/api/admin/genomes/manufacture`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'الأب الأول الحر',
          world: 'business',
          specialization: 'fin-architect',
          customGeneIds: ['http-open-gene-1'],
        }),
      })
    ).json();
    const rB = await (
      await fetch(`${base}/api/admin/genomes/manufacture`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: 'الأب الثاني الحر',
          world: 'software',
          specialization: 'sec-architect',
          traits: ['سرعة فائقة'],
        }),
      })
    ).json();
    assert.ok(rA.robot?.id && rB.robot?.id);

    // 4. POST /api/admin/genomes/hybrid-robot
    const hybRes = await fetch(`${base}/api/admin/genomes/hybrid-robot`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        parentRobotIds: [rA.robot.id, rB.robot.id],
        name: 'الهجين الموحد عبر المركز',
        specialization: 'fin-sec-hybrid',
      }),
    });
    assert.equal(hybRes.status, 201);
    const hyb = await hybRes.json();

    // 5. POST /api/admin/genomes/upgrade
    const upgRes = await fetch(`${base}/api/admin/genomes/upgrade`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        robotId: hyb.robot.id,
        upsertTraits: ['ترقية الجيل الثاني'],
      }),
    });
    assert.equal(upgRes.status, 200);

    // 6. GET /api/admin/genomes
    const overviewRes = await fetch(`${base}/api/admin/genomes`, { headers: { cookie } });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.ok(overview.summary.activeCustomGenes >= 1);
    assert.ok(overview.composedRobots.length >= 3);
  } finally {
    await new Promise((res) => instance.server.close(res));
    db.close();
  }
});
