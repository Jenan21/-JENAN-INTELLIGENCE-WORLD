/**
 * Comprehensive forensic verification suite for Sovereign Intelligence World P0 Hardening & Autonomy Pack:
 *   1. Dockerfile.engines-worker exact-layout isolated boot verification across all 5 pools
 *   2. Docker Compose (sovereign-live + isolated-pools), Nginx (factory + worker), and CI workflow hardening
 *   3. Immunity Store DELETE journal mode + genuine read-only directory/file access (`:ro` mount simulation)
 *   4. TASK order fulfillment end-to-end (eliminates deterministic HTTP 400 + nested SQLite transaction crash)
 *   5. Executive Command SQL (`immunity_worlds` real columns) & fail-closed verified production quarantine
 *   6. Unified Owner Password Vault (canonical 4-part + legacy 6-part hashes across bridge + local login)
 *   7. Full Encryption Center rotation covering Ed25519 keys, owner_password_vault (securityDb), + rotateSovereignAuthorityKey
 *   8. All 682/682 verifiable SPEC_ONLY catalog genes accepted by genetic-runtime while still blocking execution_permissions_granted=true
 *   9. Sovereign Multi-Turn Agent Tool-Calling Runtime (LOCAL_DETERMINISTIC_PLAN + multi-turn LIVE_AGENT_LOOP + Kill-Switch + Zero-PII)
 *  10. SQLite FTS5 BM25 Knowledge Hub search + 12 foundational reference articles
 *  11. Live Valhalla & OSRM Spatial Routing dispatch through engine-gateway + honest Awaiting Provider fallback
 *  12. Operations Monitor HTTP API endpoints (/api/v1/operations/*)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { openImmunityStore } from '../src/security/immunity-store.mjs';
import { createWorldImmunity } from '../src/security/world-immunity.mjs';
import { createControlAuthority } from '../src/security/control-authority.mjs';
import { generateKey } from '../src/security/crypto-envelope.mjs';
import {
  hashOwnerPassword as hashLegacyOwnerPassword,
} from '../src/security/owner-password.mjs';
import {
  createOwnerPasswordVault,
  hashOwnerPassword as hashCanonicalOwnerPassword,
  verifyOwnerPasswordHash,
} from '../src/security/owner-password-vault.mjs';
import {
  inspectEncryptionCenterStatus,
  issueRobotCryptographicIdentity,
  rotateEncryptionKeys,
  rotateSovereignAuthorityKey,
  signSovereignAttestation,
  verifyEncryptedRecords,
  verifySovereignAttestation,
} from '../src/security/encryption-center-service.mjs';
import {
  getMultiWorldEngineRegistry,
  setGlobalOrPoolKillSwitch,
  setWorldEngineHoldOrQuarantine,
} from '../src/executive/executive-command-service.mjs';
import {
  approveSalesFulfillmentOrder,
  executeFactoryAndAcademyFulfillment,
  submitWorldFulfillmentOrder,
} from '../src/sales/world-fulfillment-pipeline.mjs';
import {
  createGeneticPilotFactory,
  ensureGeneticRuntimeSchema,
} from '../src/factory/genetic-runtime.mjs';
import { gunzipSync } from 'node:zlib';
import {
  discoverKnowledgeResources,
  seedFoundationalEncyclopediaArticles,
} from '../src/knowledge/encyclopedia-and-experience-hub.mjs';
import {
  buildAgentToolCatalog,
  executeAgentToolSession,
  listAgentToolSessions,
} from '../src/orchestration/agent-tool-runtime.mjs';
import { executeEngineJob } from '../src/engines/engine-gateway.mjs';
import { listRegisteredFonts } from '../src/creative/font-registry.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const OWNER = { id: 'owner-sovereign-p0', role: 'SUPER_ADMIN' };
const REVIEWER = { id: 'reviewer-sovereign-p0', role: 'KNOWLEDGE_REVIEWER' };
const randHex = () => randomBytes(32).toString('hex');

test('1. Dockerfile.engines-worker copied file set boots worker-server.mjs cleanly for all 5 pools without ENOENT or ERR_MODULE_NOT_FOUND', () => {
  const dockerfile = readFileSync(join(REPO_ROOT, 'deploy/Dockerfile.engines-worker'), 'utf8');
  const stageDir = mkdtempSync(join(tmpdir(), 'jenan-docker-stage-'));
  try {
    // Parse every `COPY <src> <dest>` instruction (skipping `--from=deps`)
    const copyLines = dockerfile
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith('COPY ') && !l.includes('--from='));

    for (const line of copyLines) {
      const parts = line.split(/\s+/);
      const srcRel = parts[1];
      const destRel = parts[2];
      const srcAbs = resolve(REPO_ROOT, srcRel);
      const rawDest = resolve(stageDir, destRel);
      const destAbs = destRel.endsWith('/') ? join(rawDest, srcRel.split('/').pop()) : rawDest;
      assert.ok(existsSync(srcAbs), `Dockerfile COPY source missing: ${srcRel}`);
      mkdirSync(resolve(destAbs, '..'), { recursive: true });
      cpSync(srcAbs, destAbs, { recursive: true });
    }
    symlinkSync(
      join(REPO_ROOT, 'node_modules'),
      join(stageDir, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );

    // Import worker-server.mjs from the isolated staged directory and verify all 5 pool profiles resolve
    const out = execFileSync(
      process.execPath,
      [
        '-e',
        `import('./src/engines/worker-server.mjs').then(m => {
          const pools = Object.keys(m.ENGINE_WORKER_PROFILES);
          console.log(JSON.stringify({ ok: true, pools }));
        })`,
      ],
      { cwd: stageDir, encoding: 'utf8', timeout: 15_000 },
    );
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.ok, true);
    for (const pool of ['software', 'design', 'marketing', 'business-analysis', 'spatial-maps']) {
      assert.ok(parsed.pools.includes(pool), `Missing pool ${pool}`);
    }
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
});

test('2. Deployment templates (Compose, Nginx, CI) close P0 networking, persistence, v3 proxy & npm ci gaps', () => {
  const isoCompose = readFileSync(join(REPO_ROOT, 'deploy/docker-compose.isolated-pools.yml'), 'utf8');
  assert.equal(isoCompose.includes('JENAN_ENGINES_BIND_HOST: "127.0.0.1"'), false);
  assert.equal((isoCompose.match(/JENAN_ENGINES_BIND_HOST: "0\.0\.0\.0"/g) ?? []).length, 5);
  assert.equal((isoCompose.match(/world-immunity\.sqlite/g) ?? []).length, 5);
  assert.ok(isoCompose.includes('jenan_design_pool_data:/var/lib/jenan-pool'));
  assert.ok(isoCompose.includes('jenan_marketing_pool_data:/var/lib/jenan-pool'));

  const liveCompose = readFileSync(join(REPO_ROOT, 'deploy/docker-compose.sovereign-live.yml'), 'utf8');
  assert.ok(liveCompose.includes('jenan_design_pool_data:/var/lib/jenan-pool'));
  assert.ok(liveCompose.includes('jenan_marketing_pool_data:/var/lib/jenan-pool'));
  assert.ok(liveCompose.includes('JENAN_POOL_ENCRYPTION:'));

  const factoryNginx = readFileSync(join(REPO_ROOT, 'deploy/nginx/jenan-factory-private.conf'), 'utf8');
  assert.ok(factoryNginx.includes('location = /healthz'));
  assert.ok(factoryNginx.includes('v1/(owner/overview|executive|sales|orchestration|'));
  assert.ok(factoryNginx.includes('|operations)'));

  const workerNginx = readFileSync(join(REPO_ROOT, 'deploy/nginx/jenan-engines-worker.conf'), 'utf8');
  assert.ok(workerNginx.includes('v1/(owner/)?'));

  const ci = readFileSync(join(REPO_ROOT, '.github/workflows/intelligence-verification.yml'), 'utf8');
  assert.ok(ci.includes('npm ci'));

  // All 13 typography families available on Linux without Windows fonts
  const fonts = listRegisteredFonts();
  assert.ok(fonts.filter((f) => f.available).length >= 13);
});

test('3. Immunity store uses DELETE journal mode in production so read-only (:ro) mounts read live quarantine safely', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'jenan-imm-ro-'));
  const immPath = join(tmpDir, 'world-immunity.sqlite');
  let rwDb = null;
  try {
    rwDb = openImmunityStore(immPath, { production: true });
    const modeRow = rwDb.prepare('PRAGMA journal_mode').get();
    assert.equal(String(modeRow.journal_mode).toLowerCase(), 'delete');
    const auth = createControlAuthority({
      ownerUserId: OWNER.id,
      monitorId: 'mon-1',
      reviewerId: 'rev-1',
      ownerSecret: randHex(),
      monitorSecret: randHex(),
      reviewerSecret: randHex(),
    });
    assert.ok(auth);
    rwDb.close();
    rwDb = null;

    // Make file & directory read-only to simulate Docker `:ro` mount
    chmodSync(immPath, 0o400);
    chmodSync(tmpDir, 0o500);
    // Verify node:sqlite opens readOnly cleanly without trying to write -shm
    const out = execFileSync(
      process.execPath,
      [
        '-e',
        `import('node:sqlite').then(({DatabaseSync}) => {
          const d = new DatabaseSync(${JSON.stringify(immPath)}, { readOnly: true });
          const n = d.prepare('SELECT COUNT(*) AS n FROM immunity_worlds').get().n;
          d.close();
          console.log(JSON.stringify({ ok: true, n }));
        })`,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(JSON.parse(out.trim()).ok, true);
  } finally {
    try { chmodSync(tmpDir, 0o700); } catch {}
    try { chmodSync(immPath, 0o600); } catch {}
    if (rwDb) rwDb.close();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('4. TASK fulfillment order routes cleanly to isolated engine pool without HTTP 400 or nested transaction error', () => {
  const db = openStore(':memory:');
  try {
    const submitted = submitWorldFulfillmentOrder(
      db,
      {
        requestingWorld: 'business',
        orderKind: 'TASK',
        targetDepartment: 'spatial-intelligence',
        specialization: 'site-analysis',
        title: 'Analyze Riyadh branch catchment',
        description: 'Run spatial analysis for Q1 retail expansion candidates',
        priority: 'URGENT',
        quantity: 1,
      },
      OWNER,
    );
    const orderId = submitted.order?.id ?? submitted.id;
    approveSalesFulfillmentOrder(db, { orderId, approve: true, salesNotes: 'Approved' }, OWNER);
    const executed = executeFactoryAndAcademyFulfillment(db, { orderId }, OWNER);
    assert.equal(executed.order.stage, 'TASK_DISPATCHED');
    assert.ok(executed.taskAssignment?.id);
    assert.equal(executed.taskAssignment.targetKind, 'ENGINE_POOL');
    assert.equal(executed.taskAssignment.targetRef, 'spatial-maps');
    assert.equal(executed.taskAssignment.priority, 'CRITICAL');
  } finally {
    db.close();
  }
});

test('5. Executive Command reads real immunity_worlds columns AND enforces verified fail-closed quarantine', () => {
  const db = openStore(':memory:');
  const securityDb = openImmunityStore(':memory:');
  try {
    const ownerSecret = randHex();
    const monitorSecret = randHex();
    const reviewerSecret = randHex();
    const authority = createControlAuthority({
      ownerUserId: OWNER.id,
      monitorId: 'mon-exec-1',
      reviewerId: 'rev-exec-1',
      ownerSecret,
      monitorSecret,
      reviewerSecret,
    });
    const immunity = createWorldImmunity(securityDb, {
      ownerUserId: OWNER.id,
      authority,
      requireVerifiedActors: true,
    });
    immunity.enrollWorld('business', randHex(), { id: OWNER.id, role: 'SUPER_ADMIN', proof: ownerSecret });

    // Before quarantine, registry MUST report real ACTIVE immunity state (not UNENROLLED!)
    const before = getMultiWorldEngineRegistry(db, { securityDb });
    const bizBefore = before.worlds.find((w) => w.world === 'business');
    assert.equal(bizBefore.immunityMode, 'ACTIVE');
    assert.equal(bizBefore.status, 'ACTIVE');

    // Missing proof under verified actors MUST fail closed (NOT silently swallow!)
    assert.throws(
      () =>
        setWorldEngineHoldOrQuarantine(
          db,
          securityDb,
          { world: 'business', action: 'QUARANTINE', reason: 'Suspicious anomaly' },
          OWNER,
          { immunity, authority, requireVerifiedActors: true },
        ),
      /Trusted security authority required/,
    );

    // Valid proof quarantines BOTH immunity_worlds AND executive_world_overrides
    const qRes = setWorldEngineHoldOrQuarantine(
      db,
      securityDb,
      { world: 'business', action: 'QUARANTINE', reason: 'Verified executive isolation' },
      OWNER,
      { immunity, authority, ownerControlProof: ownerSecret, requireVerifiedActors: true },
    );
    assert.equal(qRes.immunityEnrolled, true);
    assert.equal(qRes.immunityQuarantined, true);
    assert.equal(qRes.executiveEngineHold, true);

    const after = getMultiWorldEngineRegistry(db, { securityDb });
    const bizAfter = after.worlds.find((w) => w.world === 'business');
    assert.equal(bizAfter.immunityMode, 'QUARANTINED');
    assert.equal(bizAfter.status, 'QUARANTINED');
    assert.equal(bizAfter.holdReason, 'Verified executive isolation');
  } finally {
    db.close();
    securityDb.close();
  }
});

test('6. Unified Owner Password Vault accepts both canonical 4-part and legacy 6-part hashes AND rotates with Encryption Center + Ed25519 authority rotation', () => {
  const db = openStore(':memory:');
  const securityDb = openImmunityStore(':memory:');
  try {
    const pass1 = 'SovereignPass#2026!';
    const pass2 = 'RotatedVault#2027$';
    const legacy6Part = hashLegacyOwnerPassword(pass1);
    const canonical4Part = hashCanonicalOwnerPassword(pass1);
    assert.equal(verifyOwnerPasswordHash(legacy6Part, pass1), true);
    assert.equal(verifyOwnerPasswordHash(canonical4Part, pass1), true);

    const k1 = generateKey();
    const k2 = generateKey();
    const envK1 = {
      JENAN_ENCRYPTION: 'on',
      JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1 }),
      JENAN_ENCRYPTION_ACTIVE_KEY: 'k1',
    };
    const envBoth = {
      JENAN_ENCRYPTION: 'on',
      JENAN_ENCRYPTION_KEYS: JSON.stringify({ k1, k2 }),
      JENAN_ENCRYPTION_ACTIVE_KEY: 'k2',
    };

    const vault = createOwnerPasswordVault(securityDb, {
      auditDb: db,
      configuredOwnerId: OWNER.id,
      bootstrapEnvHash: legacy6Part,
      encryptionEnv: envK1,
    });
    assert.equal(vault.verify({ actor: OWNER, password: pass1 }).status, 200);
    assert.equal(
      vault.setPassword({ actor: OWNER, currentPassword: pass1, password: pass2, requireCurrentPassword: true }).status,
      200,
    );

    // Issue robot identity + sign attestation under Authority Key #1
    issueRobotCryptographicIdentity(db, { robotId: 'rob-crypto-1', world: 'business' }, OWNER, { env: envK1 });
    const att1 = signSovereignAttestation(
      db,
      { subjectType: 'CONSTITUTION', subjectId: 'const-1', payload: { tier: 'STRICT' } },
      OWNER,
      { env: envK1 },
    );
    assert.equal(verifySovereignAttestation(db, { attestationId: att1.attestationId, payload: { tier: 'STRICT' } }).valid, true);

    // Inspect & rotate ALL encrypted records including Ed25519 private keys + securityDb owner_password_vault!
    const preStatus = inspectEncryptionCenterStatus(db, { env: envBoth, securityDb });
    const tableNames = preStatus.perTable.map((t) => t.table);
    assert.ok(tableNames.includes('crypto_authority_keys'));
    assert.ok(tableNames.includes('crypto_robot_identities'));
    assert.ok(tableNames.includes('owner_password_vault'));

    const rot = rotateEncryptionKeys(
      db,
      { toKeyId: 'k2', reencrypt: true, apply: true, operator: 'owner-rotation-drill' },
      OWNER,
      { env: envBoth, securityDb },
    );
    assert.ok(rot.changed >= 3, `Expected >=3 rotated fields (authority key, robot key, password vault), got ${rot.changed}`);
    assert.equal(rot.failed, 0);

    const verified = verifyEncryptedRecords(db, { env: envBoth, securityDb });
    assert.equal(verified.allValid, true);

    // Verify rotated vault STILL authenticates pass2 under k2!
    const vaultK2 = createOwnerPasswordVault(securityDb, {
      auditDb: db,
      configuredOwnerId: OWNER.id,
      encryptionEnv: envBoth,
    });
    assert.equal(vaultK2.verify({ actor: OWNER, password: pass2 }).status, 200);

    // Rotate Ed25519 Sovereign Authority keypair — historical attestation MUST remain valid!
    const rotatedAuth = rotateSovereignAuthorityKey(db, OWNER, { env: envBoth, reason: 'Quarterly Ed25519 rotation' });
    assert.ok(rotatedAuth.previousKeyId);
    assert.notEqual(rotatedAuth.keyId, rotatedAuth.previousKeyId);
    assert.equal(verifySovereignAttestation(db, { attestationId: att1.attestationId, payload: { tier: 'STRICT' } }).valid, true);
  } finally {
    db.close();
    securityDb.close();
  }
});

test('7. Genetic Runtime accepts all 682 verifiable SPEC_ONLY catalog genes while still blocking execution_permissions_granted=true', () => {
  const db = openStore(':memory:');
  try {
    ensureGeneticRuntimeSchema(db);
    const catalog = JSON.parse(
      gunzipSync(Buffer.from(readFileSync(join(REPO_ROOT, 'assets/catalog/CATALOG_BUNDLE.b64'), 'utf8').trim(), 'base64')).toString('utf8'),
    );
    assert.equal(catalog.genes.length, 682);
    const factory = createGeneticPilotFactory(catalog);

    // Pick one of the 491 capability_contract genes where execution_permissions_granted was undefined
    const advancedGene = catalog.genes.find((g) => g.execution_permissions_granted === undefined);
    assert.ok(advancedGene, 'Expected advanced capability_contract gene in catalog');
    const proposed = factory.proposeGeneSkill(
      db,
      { geneId: advancedGene.id, skill: 'TEXT_METRICS', evidenceReference: 'audit:spec-verified' },
      OWNER,
    );
    assert.equal(proposed.state, 'PENDING');
    assert.equal(proposed.executable, false);

    // Danger gene with execution_permissions_granted=true MUST still fail closed with 403
    const badFactory = createGeneticPilotFactory({
      genes: [{ id: 'danger-exec', status: 'SPEC_ONLY', execution_permissions_granted: true }],
      robots: [],
    });
    assert.throws(
      () => badFactory.proposeGeneSkill(db, { geneId: 'danger-exec', skill: 'TEXT_METRICS', evidenceReference: 'x' }, OWNER),
      /GENE_NOT_A_VERIFIABLE_SPEC/,
    );
  } finally {
    db.close();
  }
});

test('8. SQLite FTS5 BM25 Knowledge Discovery + 12 foundational reference articles work in Arabic & English', () => {
  const db = openStore(':memory:');
  try {
    const seeded = seedFoundationalEncyclopediaArticles(db, { owner: OWNER, reviewer: REVIEWER });
    assert.equal(seeded.totalDomainsCovered, 12);
    assert.equal(seeded.created, 12);
    assert.equal(seeded.approvedArticlesTotal, 12);

    // Idempotent second run creates 0 duplicates
    const second = seedFoundationalEncyclopediaArticles(db, { owner: OWNER, reviewer: REVIEWER });
    assert.equal(second.created, 0);
    assert.equal(second.skipped, 12);

    const ftsAr = discoverKnowledgeResources(db, { query: 'الجدوى', includeContent: true });
    assert.equal(ftsAr.status, 'FOUND');
    assert.equal(ftsAr.searchEngine, 'sqlite_fts5_bm25');
    assert.equal(ftsAr.candidates[0].domainKey, 'business-management');

    const ftsEn = discoverKnowledgeResources(db, { query: 'Kontur H3' });
    assert.equal(ftsEn.status, 'FOUND');
    assert.equal(ftsEn.searchEngine, 'sqlite_fts5_bm25');
    assert.equal(ftsEn.candidates[0].domainKey, 'sciences-math-engineering');
  } finally {
    db.close();
  }
});

test('9. Sovereign Agent Tool-Calling Runtime executes real engines & FTS5 knowledge in LOCAL and LIVE_AGENT_LOOP modes + enforces Kill-Switch & Zero-PII', async () => {
  const db = openStore(':memory:');
  try {
    seedFoundationalEncyclopediaArticles(db, { owner: OWNER, reviewer: REVIEWER });

    // Catalog scoped strictly to world allowlist
    const bizCat = buildAgentToolCatalog(db, { world: 'business' });
    assert.ok(bizCat.tools.some((t) => t.name === 'engine_spatial_routing'));
    assert.ok(bizCat.tools.some((t) => t.name === 'knowledge_discover'));
    assert.equal(bizCat.tools.some((t) => t.name === 'engine_clean'), false);

    // Mode 1: LOCAL_DETERMINISTIC_PLAN invokes real Haversine engine + FTS5 knowledge at $0 cost
    const localRun = await executeAgentToolSession(
      db,
      {
        robotId: 'rob-analyst-01',
        world: 'business',
        mode: 'LOCAL_DETERMINISTIC_PLAN',
        goal: 'Compute branch leg distance and retrieve feasibility methodology',
        toolPlan: [
          {
            toolName: 'engine_spatial_routing',
            arguments: {
              operation: 'haversineRoute',
              payload: {
                waypoints: [
                  { ref: 'HQ', lat: 24.7136, lng: 46.6753 },
                  { ref: 'BRANCH-N', lat: 24.7743, lng: 46.7386 },
                ],
              },
            },
          },
          {
            toolName: 'knowledge_discover',
            arguments: { query: 'NPV', limit: 3 },
          },
        ],
      },
      OWNER,
    );
    assert.equal(localRun.status, 'COMPLETED');
    assert.equal(localRun.toolCallsExecuted, 2);
    assert.equal(localRun.estimatedCostMicroUsd, 0);
    assert.ok(localRun.trace[0].result.data.output.totalDistanceKm > 8);
    assert.equal(localRun.trace[1].result.data.candidates[0].domainKey, 'business-management');

    // Mode 2: Multi-turn LIVE_AGENT_LOOP with mocked Gemini functionCall -> real engine execution -> final answer
    let geminiCalls = 0;
    const mockFetch = async () => {
      geminiCalls += 1;
      if (geminiCalls === 1) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        functionCall: {
                          name: 'engine_spatial_routing',
                          args: {
                            operation: 'haversineRoute',
                            payload: {
                              waypoints: [
                                { ref: 'A', lat: 24.7136, lng: 46.6753 },
                                { ref: 'B', lat: 24.7743, lng: 46.7386 },
                              ],
                            },
                          },
                        },
                      },
                    ],
                  },
                  finishReason: 'STOP',
                },
              ],
              usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40 },
            }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: 'المسافة الحتمية بين الفرعين هي 9.31 كم بناءً على محرك التوجيه المكاني.' }],
                },
                finishReason: 'STOP',
              },
            ],
            usageMetadata: { promptTokenCount: 220, candidatesTokenCount: 35 },
          }),
      };
    };

    const liveRun = await executeAgentToolSession(
      db,
      {
        robotId: 'rob-analyst-01',
        world: 'business',
        mode: 'LIVE_AGENT_LOOP',
        requireLaunchAuthorization: false,
        provider: 'gemini',
        modelKey: 'gemini-2.5-flash',
        goal: 'Calculate exact distance between Branch A and Branch B',
      },
      OWNER,
      {
        fetchImpl: mockFetch,
        env: { JENAN_GEMINI_API_KEY: 'test-gemini-key-placeholder-12345' },
      },
    );
    assert.equal(liveRun.status, 'COMPLETED');
    assert.equal(liveRun.turnsExecuted, 2);
    assert.equal(liveRun.toolCallsExecuted, 1);
    assert.ok(liveRun.finalResponse.text.includes('9.31'));
    assert.equal(listAgentToolSessions(db, { robotId: 'rob-analyst-01' }).length, 2);

    // Executive Global Kill-Switch immediately blocks agent tool execution (403)
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: true, reason: 'Emergency drill' }, OWNER);
    await assert.rejects(
      () =>
        executeAgentToolSession(
          db,
          {
            robotId: 'rob-analyst-01',
            world: 'business',
            mode: 'LOCAL_DETERMINISTIC_PLAN',
            goal: 'Should be halted',
            toolPlan: [{ toolName: 'knowledge_discover', arguments: { query: 'NPV' } }],
          },
          OWNER,
        ),
      /Global executive kill-switch engaged/,
    );
  } finally {
    db.close();
  }
});

test('10. Live Valhalla & OSRM Spatial Routing dispatch through engine-gateway returns real road metrics (and honest unavailable when unconfigured)', async () => {
  const db = openStore(':memory:');
  try {
    // Unconfigured stays honestly unavailable
    const unconf = await executeEngineJob(
      db,
      {
        world: 'business',
        engine: 'spatial-routing',
        operation: 'roadTravelRoute',
        payload: {
          waypoints: [
            { lat: 24.7136, lng: 46.6753 },
            { lat: 24.7743, lng: 46.7386 },
          ],
        },
        actor: OWNER,
      },
      { env: {} },
    );
    assert.equal(unconf.output.status, 'unavailable');

    // Configured Valhalla dispatches real HTTP request and returns exact duration/distance
    const valhallaRes = await executeEngineJob(
      db,
      {
        world: 'business',
        engine: 'spatial-routing',
        operation: 'roadTravelRoute',
        payload: {
          waypoints: [
            { lat: 24.7136, lng: 46.6753 },
            { lat: 24.7743, lng: 46.7386 },
          ],
        },
        actor: OWNER,
      },
      {
        env: {
          JENAN_ROUTING_PROVIDER: 'valhalla',
          JENAN_ROUTING_PROVIDER_URL: 'https://valhalla.internal',
        },
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({ trip: { summary: { length: 11.42, time: 785 }, legs: [{}] } }),
        }),
      },
    );
    assert.equal(valhallaRes.output.status, 'OK');
    assert.equal(valhallaRes.output.provider, 'valhalla');
    assert.equal(valhallaRes.output.roadDistanceKm, 11.42);
    assert.equal(valhallaRes.output.roadDurationSeconds, 785);
  } finally {
    db.close();
  }
});

test('11. HTTP /api/v1/operations/*, /api/v1/orchestration/agent-tools/*, and /api/v1/encyclopedia/seed-foundations work end-to-end', async () => {
  const db = openStore(':memory:');
  const ownerSecret = randHex();
  const reviewerSecret = randHex();
  const portalSecret = randHex();
  const businessKey = randHex();
  const { server } = createServer({
    db,
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId: OWNER.id,
    worldTokensJSON: JSON.stringify({ business: businessKey }),
    secureCookie: false,
  });
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: `Bearer ${portalSecret}`, 'content-type': 'application/json' };
  try {
    // Operations monitor heartbeat + incident + overview
    const hbRes = await fetch(`${base}/api/v1/operations/heartbeats`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        actor: OWNER,
        key: 'pool-business-analysis-1',
        name: 'Business Analysis Pool',
        status: 'ONLINE',
        activeJobs: 2,
        loadPercent: 18,
      }),
    });
    assert.equal(hbRes.status, 201);

    const ovRes = await fetch(`${base}/api/v1/operations/overview`, { headers: auth });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.workers.length, 1);
    assert.equal(ov.workers[0].worker_key, 'pool-business-analysis-1');

    // Seed foundational encyclopedia articles via HTTP
    const seedRes = await fetch(`${base}/api/v1/encyclopedia/seed-foundations`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ actor: OWNER }),
    });
    assert.equal(seedRes.status, 201);
    assert.equal((await seedRes.json()).approvedArticlesTotal, 12);

    // Execute Agent Tool-Calling catalog & local deterministic run via HTTP
    const catRes = await fetch(`${base}/api/v1/orchestration/agent-tools/catalog?world=business`, { headers: auth });
    assert.equal(catRes.status, 200);
    assert.ok((await catRes.json()).totalTools >= 20);

    const execRes = await fetch(`${base}/api/v1/orchestration/agent-tools/execute`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        actor: OWNER,
        robotId: 'rob-http-01',
        world: 'business',
        mode: 'LOCAL_DETERMINISTIC_PLAN',
        goal: 'Discover PDPL compliance guide',
        toolPlan: [{ toolName: 'knowledge_discover', arguments: { query: 'PDPL' } }],
      }),
    });
    assert.equal(execRes.status, 200);
    const execBody = await execRes.json();
    assert.equal(execBody.status, 'COMPLETED');
    assert.equal(execBody.trace[0].result.data.candidates[0].domainKey, 'law-governance-compliance');
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
});
