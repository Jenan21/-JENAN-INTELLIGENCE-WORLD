import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import {
  executeEngineJob,
  getCentralEngineCatalog,
  readEngineArtifact,
} from '../src/engines/engine-gateway.mjs';

const OWNER_SECRET = 'o'.repeat(64);
const REVIEWER_SECRET = 'r'.repeat(64);
const PORTAL_SECRET = 'p'.repeat(64);
const SW_TOKEN = 's'.repeat(64);
const MKT_TOKEN = 'm'.repeat(64);

test('Central Engine Gateway enforces strict per-world allowlists, idempotency, quotas, and isolated artifact storage', async () => {
  const db = openStore();
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-world-engines-'));
  try {
    initializePrivateFactoryStore(db);

    const swCatalog = getCentralEngineCatalog(db, { world: 'software' });
    assert.deepEqual(
      swCatalog.engines.map((e) => e.key).sort(),
      ['brand', 'brochure', 'clean', 'creative', 'docs', 'documents', 'files', 'pdf', 'sheets'],
    );

    const mktCatalog = getCentralEngineCatalog(db, { world: 'marketing' });
    assert.ok(mktCatalog.engines.some((e) => e.key === 'social'));
    assert.ok(mktCatalog.engines.some((e) => e.key === 'brand'));
    assert.ok(!mktCatalog.engines.some((e) => e.key === 'sheets'));

    // Software world CAN execute PDF textToPdf and download its own artifact
    const swJob = await executeEngineJob(
      db,
      {
        world: 'software',
        engine: 'pdf',
        operation: 'textToPdf',
        idempotencyKey: 'sw-pdf-idem-001',
        payload: { title: 'عالم البرمجيات', text: 'اختبار توليد PDF من البوابة المركزية.' },
      },
      { storageRoot },
    );
    assert.equal(swJob.status, 'COMPLETED');
    assert.equal(swJob.replayed, false);
    assert.equal(swJob.artifacts.length, 1);

    // Same idempotencyKey replays without re-running!
    const swReplay = await executeEngineJob(
      db,
      {
        world: 'software',
        engine: 'pdf',
        operation: 'textToPdf',
        idempotencyKey: 'sw-pdf-idem-001',
        payload: { title: 'عالم البرمجيات', text: 'اختبار توليد PDF من البوابة المركزية.' },
      },
      { storageRoot },
    );
    assert.equal(swReplay.replayed, true);
    assert.equal(swReplay.jobId, swJob.jobId);

    // Software world CAN read its own PDF artifact
    const ownArtifact = readEngineArtifact(
      db,
      { world: 'software', artifactId: swJob.artifacts[0].artifactId, fileName: swJob.artifacts[0].fileName },
      { storageRoot },
    );
    assert.equal(ownArtifact.buffer.subarray(0, 5).toString(), '%PDF-');

    // Cross-world artifact theft MUST fail closed (403)!
    assert.throws(
      () =>
        readEngineArtifact(
          db,
          { world: 'marketing', artifactId: swJob.artifacts[0].artifactId, fileName: swJob.artifacts[0].fileName },
          { storageRoot },
        ),
      /Cross-world artifact access denied/,
    );

    // Software world DENIED from invoking Marketing social engine (403)!
    await assert.rejects(
      () =>
        executeEngineJob(
          db,
          { world: 'software', engine: 'social', operation: 'platformSpecs' },
          { storageRoot },
        ),
      /not authorized to invoke engine 'social'/,
    );

    // Daily quota enforcement (429)
    await assert.rejects(
      () =>
        executeEngineJob(
          db,
          { world: 'software', engine: 'files', operation: 'textDiff', payload: { left: 'a', right: 'b' } },
          { storageRoot, dailyQuotaOverride: 1 },
        ),
      /Daily engine quota exceeded/,
    );

    const snap = privateFactorySnapshot(db);
    assert.equal(snap.centralEngineJobs, 1);
    assert.equal(snap.centralEngineArtifacts, 1);
  } finally {
    db.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});

test('HTTP /api/bridge/engines/* and /api/bridge/owner/engines/* enforce immunity gateway, world scoping & artifact isolation end-to-end', async () => {
  const db = openStore();
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-http-engines-'));
  const { server } = createServer({
    db,
    ownerSecret: OWNER_SECRET,
    reviewerSecret: REVIEWER_SECRET,
    portalSecret: PORTAL_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: true,
    engineStorageRoot: storageRoot,
    worldTokensJSON: JSON.stringify({ software: SW_TOKEN, marketing: MKT_TOKEN }),
    worldPermissions: {
      software: { operations: ['engines:catalog', 'engines:execute', 'engines:read'] },
      marketing: { operations: ['engines:catalog', 'engines:execute', 'engines:read'] },
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Owner overview includes centralEngines catalog & new components
    const ovRes = await fetch(`${base}/api/bridge/owner/overview`, {
      headers: { authorization: `Bearer ${PORTAL_SECRET}` },
    });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.version, '0.6.0-central-engines');
    assert.equal(ov.centralEngines.totalEngines, 29);
    assert.ok(ov.components.some((c) => c.key === 'software_engines' && c.status === 'READY'));
    assert.ok(ov.components.some((c) => c.key === 'marketing_social_web_engines' && c.status === 'READY'));
    assert.ok(ov.components.some((c) => c.key === 'business_analysis_engines' && c.status === 'READY'));
    assert.ok(ov.components.some((c) => c.key === 'spatial_maps_engines' && c.status === 'READY'));
    assert.ok(ov.components.some((c) => c.key === 'executive_high_command' && c.status === 'OPERATIONAL'));

    // 2. Software world executes Sheets create via HTTP bridge and downloads real XLSX binary
    const swExec = await fetch(`${base}/api/bridge/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'sheets',
        operation: 'create',
        payload: {
          sheetName: 'فواتير',
          rtl: true,
          includeTotalsRow: true,
          headers: ['البند', 'السعر'],
          rows: [['خدمة 1', '100.50'], ['خدمة 2', '249.50']],
        },
      }),
    });
    assert.equal(swExec.status, 201);
    const swBody = await swExec.json();
    assert.equal(swBody.output.exactTotals['السعر'], '350.00');
    assert.equal(swBody.artifacts.length, 1);

    const artPath = swBody.artifacts[0].downloadPath;
    const swDownload = await fetch(`${base}${artPath}`, {
      headers: { authorization: `Bearer ${SW_TOKEN}` },
    });
    assert.equal(swDownload.status, 200);
    const xlsxBytes = Buffer.from(await swDownload.arrayBuffer());
    assert.equal(xlsxBytes.subarray(0, 2).toString(), 'PK'); // valid ZIP/XLSX signature

    // Marketing world MUST NOT be able to download Software world's artifact (403)!
    const mktSteal = await fetch(`${base}${artPath}`, {
      headers: { authorization: `Bearer ${MKT_TOKEN}` },
    });
    assert.equal(mktSteal.status, 403);

    // 3. Marketing world generates a Brand Logo Kit + Official Letter via HTTP bridge
    const brandExec = await fetch(`${base}/api/bridge/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${MKT_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'brand',
        operation: 'generate',
        payload: {
          brandNameAr: 'علامة الرياض',
          brandNameEn: 'RIYADH MARK',
          emblem: 'diamond_star',
        },
      }),
    });
    assert.equal(brandExec.status, 201);
    const brandBody = await brandExec.json();
    assert.ok(brandBody.artifacts.some((a) => a.fileName === 'logo-primary.svg'));
    assert.ok(brandBody.artifacts.some((a) => a.fileName === 'brand-sheet.pdf'));

    // Marketing world is DENIED from calling Software-only 'sheets' engine (403)
    const mktDenied = await fetch(`${base}/api/bridge/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${MKT_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ engine: 'sheets', operation: 'create', payload: { headers: ['A'], rows: [['1']] } }),
    });
    assert.equal(mktDenied.status, 403);

    // 4. Owner Portal can execute ANY engine with SUPER_ADMIN actor
    const ownerExec = await fetch(`${base}/api/bridge/owner/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${PORTAL_SECRET}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        actor: { id: 'owner-uid', role: 'SUPER_ADMIN' },
        engine: 'web',
        operation: 'generateLandingPage',
        payload: {
          language: 'ar',
          brandName: 'جنان برو',
          title: 'صفحة تعريفية لخدمات جنان برو الذكية',
          metaDescription: 'اكتشف محركات جنان برو المركزية للبرمجيات والتسويق والتصميم المؤسسي.',
        },
      }),
    });
    assert.equal(ownerExec.status, 201);
    const ownerBody = await ownerExec.json();
    assert.equal(ownerBody.output.seoAudit.checks.cspStrictZeroInlineScriptsOrStyles, true);
    assert.ok(ownerBody.artifacts.some((a) => a.fileName === 'index.html'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});
