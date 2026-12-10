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
  SOVEREIGN_SWARMS_CATALOG,
  SWARM_FUNCTIONAL_ROLES,
  ZERO_COST_SWARM_GENES,
  assignCustomSpecialistToSwarm,
  executeSovereignSwarmMission,
  getSovereignSwarmsCatalog,
  getSovereignSwarmsOverview,
  provisionSovereignSwarms,
} from '../src/swarms/sovereign-swarms-corps.mjs';
import { setGlobalOrPoolKillSwitch } from '../src/executive/executive-command-service.mjs';
import { generateKey } from '../src/security/crypto-envelope.mjs';
import { verifyEncryptedRecords } from '../src/security/encryption-center-service.mjs';
import { ENCRYPTED_FIELD_PREFIX } from '../src/security/record-cipher.mjs';

const OWNER = { id: 'owner-swarms-01', role: 'SUPER_ADMIN' };
const VIEWER = { id: 'viewer-01', role: 'VIEWER' };
const secret = () => randomBytes(32).toString('hex');

test('1. Sovereign Swarms Catalog verifies 13 Swarms (8 Internal World/Section/Service + 5 External), 56 Specialists, 12 Roles, and 0.00 SAR cost', () => {
  const catalog = getSovereignSwarmsCatalog();
  assert.equal(catalog.totalSwarms, 13);
  assert.equal(catalog.internalSwarmsCount, 8);
  assert.equal(catalog.externalSwarmsCount, 5);
  assert.equal(catalog.totalSpecialists, 56);
  assert.equal(catalog.internalSpecialistsCount, 38);
  assert.equal(catalog.externalSpecialistsCount, 18);
  assert.equal(catalog.productionCostSar, '0.00');
  assert.equal(catalog.runtimeCostPerMissionSar, '0.00');
  assert.equal(catalog.executionMode, 'LOCAL_DETERMINISTIC_PLAN');
  assert.equal(catalog.supportedSocialPlatforms.length, 8);
  assert.equal(Object.keys(SWARM_FUNCTIONAL_ROLES).length, 12);
  assert.equal(ZERO_COST_SWARM_GENES.length, 5);
  assert.equal(SOVEREIGN_SWARMS_CATALOG.length, 13);

  // Verify every requested functional role is represented across the swarms
  const usedRoles = new Set(
    catalog.swarms.flatMap((s) => s.specialists.map((m) => m.roleKey)),
  );
  for (const requiredRole of [
    'SUPERVISION',
    'MONITORING',
    'MAINTENANCE',
    'GUIDANCE',
    'ANALYSIS',
    'STUDY_RESEARCH',
    'ENGINEERING_BUILD',
    'CREATIVE_DESIGN',
    'MARKETING_ADS',
    'EXTERNAL_DATA_HARVEST',
    'FOLLOWER_USER_ACQUISITION',
    'SOCIAL_MEDIA_MANAGEMENT',
  ]) {
    assert.equal(usedRoles.has(requiredRole), true, `Missing required role ${requiredRole}`);
  }
});

test('2. Schema invariant: initializePrivateFactoryStore creates ZERO automatic rows in Sovereign Swarms tables', () => {
  const db = openStore();
  try {
    const init = initializePrivateFactoryStore(db);
    assert.equal(init.robotsActivated, 0);
    const snap = privateFactorySnapshot(db);
    assert.equal(snap.sovereignSwarms, 0);
    assert.equal(snap.sovereignSwarmMembers, 0);
    assert.equal(snap.sovereignSwarmMissions, 0);
    assert.equal(snap.factoryRobots, 0);
  } finally {
    db.close();
  }
});

test('3. Zero-Cost Provisioning manufactures all 56 specialist robots in REVIEW with 0.00 SAR Constitution, Academy enrollment, and full idempotency', () => {
  const db = openStore();
  try {
    assert.throws(() => provisionSovereignSwarms(db, {}, VIEWER), /Authorized sovereign swarm actor required/);

    const first = provisionSovereignSwarms(db, {}, OWNER);
    assert.equal(first.newlyProvisionedSwarms, 13);
    assert.equal(first.newlyManufacturedRobots, 56);
    assert.equal(first.reusedRobots, 0);
    assert.equal(first.productionCostSar, '0.00');
    assert.equal(first.activationState, 'PROVISIONED_ZERO_COST_AWAITING_OWNER_LAUNCH');
    assert.equal(first.overview.fullyProvisioned, true);

    // Re-running is 100% idempotent
    const second = provisionSovereignSwarms(db, {}, OWNER);
    assert.equal(second.newlyProvisionedSwarms, 0);
    assert.equal(second.newlyManufacturedRobots, 0);
    assert.equal(second.reusedRobots, 56);

    // Dynamic custom specialist assignment for a new sub-service at 0.00 SAR
    const added = assignCustomSpecialistToSwarm(
      db,
      {
        swarmKey: 'INT_SOFTWARE_TOOLS_ENGINES',
        slotKey: 'custom-barcode-batch-builder',
        roleKey: 'ENGINEERING_BUILD',
        nameAr: 'متخصص إنشاء دفعات الباركود ورموز QR للشركات',
        serviceKey: 'qr-batch-foundry',
        serviceAr: 'خدمة دفعات رموز QR المجمّعة',
        blueprintId: 'platform.software-engineering.inventor',
        boundEngines: ['files'],
      },
      OWNER,
    );
    assert.equal(added.productionCostSar, '0.00');
    assert.ok(added.robotId);
    assert.ok(added.academyProfileId);
  } finally {
    db.close();
  }
});

test('4. Zero-Cost Deterministic Missions execute across Geo/Rental Map Export, 8-Platform Social Follower Growth, Ads/SEO Acquisition & Per-Service Specialists with AES-256-GCM encryption', async () => {
  const db = openStore();
  const tempRoot = mkdtempSync(join(tmpdir(), 'jenan-swarms-test-'));
  const k1 = generateKey();
  const encEnv = {
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k1',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1 }),
  };
  try {
    provisionSovereignSwarms(
      db,
      { wing: 'EXTERNAL' },
      OWNER,
      { env: encEnv },
    );
    provisionSovereignSwarms(
      db,
      { swarmKey: 'INT_BIZ_HIDDEN_KHABAYA' },
      OWNER,
      { env: encEnv },
    );

    // A. External Geo & Rental Harvester -> Unified Map Intelligence Export Packet (Saudi Prime District + Multi-Country Dubai)
    const riyadhHarvest = await executeSovereignSwarmMission(
      db,
      {
        swarmKey: 'EXT_GEO_RENTAL_HARVESTER',
        missionType: 'GEO_RENTAL_HARVEST',
        payload: {
          countryCode: 'SA',
          city: 'الرياض',
          district: 'العليا',
          sector: 'food',
          streetTier: 'arterial_commercial',
          areaSqm: 150,
          lat: 24.6977,
          lng: 46.6852,
          radiusMeters: 1000,
          modeledPopulation: 34200,
          competitorsInRadius: 11,
          poisInRadius: 240,
        },
      },
      OWNER,
      { env: encEnv, storageRoot: tempRoot },
    );
    assert.equal(riyadhHarvest.costSar, '0.00');
    assert.equal(riyadhHarvest.paidLlmTokensUsed, 0);
    const pkt = riyadhHarvest.output.mapIntelligencePacket;
    assert.equal(pkt.schemaVersion, 'jenan-map-export-v1');
    assert.equal(pkt.rentalIntelligence.sourceTier, 'OPEN_DATA_DISTRICT_INDEX');
    assert.equal(pkt.rentalIntelligence.currency, 'SAR');
    assert.ok(Number(pkt.rentalIntelligence.commercialSqmAnnualBand.avg) > 2000);
    assert.ok(Number(pkt.rentalIntelligence.estimatedUnitMonthlyRentLocal) > 25000);
    assert.deepEqual(pkt.exportedToWorlds, ['business', 'software', 'stores', 'market']);

    // Multi-country spatial vitality fallback (e.g. Muscat, Oman)
    const omanHarvest = await executeSovereignSwarmMission(
      db,
      {
        swarmKey: 'EXT_GEO_RENTAL_HARVESTER',
        missionType: 'GEO_RENTAL_HARVEST',
        payload: {
          countryCode: 'OM',
          city: 'مسقط',
          district: 'القرم',
          sector: 'retail',
          streetTier: 'secondary_commercial',
          areaSqm: 100,
          lat: 23.61,
          lng: 58.49,
        },
      },
      OWNER,
      { env: encEnv, storageRoot: tempRoot },
    );
    assert.equal(omanHarvest.output.mapIntelligencePacket.rentalIntelligence.currency, 'OMR');
    assert.equal(
      omanHarvest.output.mapIntelligencePacket.rentalIntelligence.sourceTier,
      'SPATIAL_VITALITY_MODEL_BAND',
    );

    // B. External 8-Platform Social Media Command & Organic Follower Growth
    const socialMission = await executeSovereignSwarmMission(
      db,
      {
        swarmKey: 'EXT_SOCIAL_MEDIA_COMMAND',
        missionType: 'SOCIAL_FOLLOWER_CAMPAIGN',
        payload: {
          topicAr: 'فحص موقعك التجاري وتسربات الأرباح بدقة قبل التوسع',
        },
      },
      OWNER,
      { env: encEnv, storageRoot: tempRoot },
    );
    assert.equal(socialMission.costSar, '0.00');
    assert.equal(socialMission.output.platformsCovered, 8);
    assert.equal(socialMission.output.validatedPosts.every((p) => p.valid === true), true);
    assert.equal(socialMission.output.attributionLinks.length, 5);

    // C. External Ads & SEO Landing User Acquisition Pack
    const adsMission = await executeSovereignSwarmMission(
      db,
      {
        swarmKey: 'EXT_ADS_USER_ACQUISITION',
        missionType: 'ADS_USER_ACQUISITION_PACK',
        payload: { plannedAdMediaBudgetSar: '5000' },
      },
      OWNER,
      { env: encEnv, storageRoot: tempRoot },
    );
    assert.equal(adsMission.costSar, '0.00');
    assert.equal(adsMission.output.channelAllocations.length, 5);
    assert.equal(adsMission.output.landingPageSeoAudit.readinessPercent, 100);

    // D. Internal Per-Service Specialist Execution (Selling-at-Loss Specialist in Khabaya Section)
    const serviceMission = await executeSovereignSwarmMission(
      db,
      {
        swarmKey: 'INT_BIZ_HIDDEN_KHABAYA',
        missionType: 'INTERNAL_SERVICE_SPECIALIST',
        serviceKey: 'selling-at-loss',
        payload: {
          engine: 'selling-at-loss',
          operation: 'analyze',
          enginePayload: {
            items: [
              { itemRef: 'SKU-CAFE-1', sellingPrice: 18, unitCost: 21, unitsSold: 900 },
              { itemRef: 'SKU-CAFE-2', sellingPrice: 24, unitCost: 9, unitsSold: 1200 },
            ],
          },
        },
      },
      OWNER,
      { env: encEnv, storageRoot: tempRoot },
    );
    assert.equal(serviceMission.costSar, '0.00');
    assert.equal(serviceMission.assignedSpecialist.slotKey, 'selling-at-loss-specialist');
    assert.equal(serviceMission.output.engineExecuted, 'selling-at-loss');

    // Verify AES-256-GCM at-rest encryption on sovereign_swarm_missions
    const rawRow = db.prepare(`SELECT payload_sealed, result_sealed FROM sovereign_swarm_missions LIMIT 1`).get();
    assert.ok(String(rawRow.payload_sealed).startsWith(ENCRYPTED_FIELD_PREFIX));
    assert.ok(String(rawRow.result_sealed).startsWith(ENCRYPTED_FIELD_PREFIX));
    const verified = verifyEncryptedRecords(db, { tables: ['sovereign_swarm_missions'], env: encEnv });
    assert.equal(verified.allValid, true);
    assert.equal(verified.readable, 10);
    assert.equal(verified.plaintext, 0);

    // Zero-PII guard rejects customer email/phone injection
    await assert.rejects(
      () =>
        executeSovereignSwarmMission(
          db,
          {
            swarmKey: 'EXT_GEO_RENTAL_HARVESTER',
            payload: { customerEmail: 'victim@example.com' },
          },
          OWNER,
          { env: encEnv, storageRoot: tempRoot },
        ),
      /PII|customer|forbidden|sanitized/i,
    );

    // Global Kill-Switch halts swarm missions immediately (fail-closed 503)
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: true, reason: 'Emergency drill' }, OWNER);
    await assert.rejects(
      () =>
        executeSovereignSwarmMission(
          db,
          { swarmKey: 'EXT_GEO_RENTAL_HARVESTER', payload: {} },
          OWNER,
          { env: encEnv, storageRoot: tempRoot },
        ),
      /Global Kill-Switch engaged/,
    );
  } finally {
    db.close();
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('5. HTTP Owner Portal Bridge (/api/v1/swarms/* & /api/bridge/owner/overview) serves Sovereign Swarms securely', async () => {
  const db = openStore();
  const ownerSec = secret();
  const revSec = secret();
  const portalSec = secret();
  const tempRoot = mkdtempSync(join(tmpdir(), 'jenan-swarms-http-'));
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
  const headers = {
    authorization: `Bearer ${portalSec}`,
    'content-type': 'application/json',
  };

  try {
    const unauth = await fetch(`${base}/api/v1/swarms/catalog`);
    assert.equal(unauth.status, 401);

    const catRes = await fetch(`${base}/api/v1/swarms/catalog?wing=INTERNAL`, { headers });
    assert.equal(catRes.status, 200);
    const catBody = await catRes.json();
    assert.equal(catBody.totalSwarms, 8);

    const provRes = await fetch(`${base}/api/v1/swarms/provision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ swarmKey: 'EXT_GEO_RENTAL_HARVESTER', actor: OWNER }),
    });
    assert.equal(provRes.status, 201);
    const provBody = await provRes.json();
    assert.equal(provBody.newlyManufacturedRobots, 4);
    assert.equal(provBody.productionCostSar, '0.00');

    const missRes = await fetch(`${base}/api/v1/swarms/missions/execute`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        actor: OWNER,
        swarmKey: 'EXT_GEO_RENTAL_HARVESTER',
        missionType: 'GEO_RENTAL_HARVEST',
        payload: { countryCode: 'SA', city: 'جدة', district: 'الشاطئ', sector: 'food', areaSqm: 140 },
      }),
    });
    assert.equal(missRes.status, 201);
    const missBody = await missRes.json();
    assert.equal(missBody.costSar, '0.00');
    assert.equal(missBody.output.mapIntelligencePacket.location.city, 'جدة');

    const ovRes = await fetch(`${base}/api/bridge/owner/overview`, { headers });
    assert.equal(ovRes.status, 200);
    const ovBody = await ovRes.json();
    assert.equal(ovBody.sovereignSwarmsCorps.provisioned, true);
    assert.equal(
      ovBody.components.some((c) => c.key === 'sovereign_swarms_corps' && c.status === 'PROVISIONED_ZERO_COST'),
      true,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
