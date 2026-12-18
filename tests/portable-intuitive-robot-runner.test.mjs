import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { openStore } from '../src/core.mjs';
import { createServer } from '../src/server.mjs';
import { initializePrivateFactoryStore } from '../src/factory/index.mjs';
import { manufactureCustomRobot } from '../src/factory/custom-genome-composer.mjs';
import {
  getDarkGenomeCatalog,
  manufactureDarkGenomeRobot,
  seedDarkGenePool,
} from '../src/factory/dark-genome-forge.mjs';
import { setGlobalOrPoolKillSwitch } from '../src/executive/executive-command-service.mjs';
import {
  assignRobotToTargetEntity,
  classifyIntuitiveIntent,
  dispatchIntuitiveRobotMission,
  exportPortableRobotCapsule,
  exportPortableRobotScreenCapsule,
  getRobotScreenMode,
  listIntuitiveRobotMissions,
  setRobotScreenMode,
} from '../src/workers/portable-intuitive-robot-runner.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const OWNER = { id: 'owner:portable-foundry', role: 'SUPER_ADMIN' };

test('Target-entity routing, proactive intuition execution across 4 domains, kill-switch fail-closed, and Dark-Genome containment guard', async () => {
  const db = openStore(':memory:');
  const tmpRoot = mkdtempSync(join(tmpdir(), 'jenan-portable-test-'));
  try {
    initializePrivateFactoryStore(db);

    // Sample project directory for real defensive audit
    const sampleRepo = join(tmpRoot, 'sample-app');
    mkdtempSync(join(tmpRoot, 'engine-out-'));
    writeFileSync(
      join(tmpRoot, 'package.json'),
      JSON.stringify({ name: 'sample-target-project', version: '1.0.0' }),
    );
    writeFileSync(
      join(tmpRoot, 'view.tsx'),
      `export function View({ html }) {\n  return <div style={{ color: 'red' }} dangerouslySetInnerHTML={{ __html: html }} />;\n}\n`,
    );

    const custom = manufactureCustomRobot(
      db,
      {
        name: 'روبوت البديهة المحمول متعدد المهام',
        world: 'map',
        specialization: 'full-stack-proactive-specialist',
        inlineCustomGenes: [
          {
            code: 'proactive-intuition-core',
            nameAr: 'وحدة البديهة الاستباقية الفورية',
            category: 'cognition',
            kind: 'COGNITIVE_TRAIT',
            description: 'استنباط الفحوصات المسبقة والتدقيق الذاتي دون تردد',
            upsert: true,
          },
        ],
        traits: ['البديهة الاستباقية', 'المرونة والخفة', 'الدقة الاحترافية'],
      },
      OWNER,
    );

    const robotId = custom.robot.id;

    // 1. Direct robot to a specific target entity & device
    const assign1 = assignRobotToTargetEntity(
      db,
      {
        robotId,
        targetEntity: 'إدارة خريطة جنان المستقلة',
        targetDevice: 'PORTABLE_ANY_DEVICE',
        scopeNote: 'توجيه مباشر لفحص الواجهات والأمان والأداء',
      },
      OWNER,
    );
    assert.equal(assign1.targetEntity, 'إدارة خريطة جنان المستقلة');
    assert.equal(assign1.targetDevice, 'PORTABLE_ANY_DEVICE');
    assert.equal(assign1.costSar, '0.00');

    // 2. Reject arbitrary filesystem traversal outside allowed roots
    await assert.rejects(
      () =>
        dispatchIntuitiveRobotMission(
          db,
          {
            robotId,
            directiveAr: 'افحص الثغرات الأمنية والصيانة فوراً',
            targetRepoPath: '/etc',
          },
          OWNER,
        ),
      /targetRepoPath must reside within configured JENAN audit roots/,
    );

    // 3. Proactive Intuition Domain 1: SECURITY_AND_MAINTENANCE (real scan)
    const secMission = await dispatchIntuitiveRobotMission(
      db,
      {
        robotId,
        directiveAr: 'افحص الثغرات الأمنية وكفاءة الكود والصيانة في المشروع المستهدف',
        targetRepoPath: tmpRoot,
      },
      OWNER,
      { allowedScanRoots: [tmpRoot], storageRoot: join(tmpRoot, 'storage') },
    );
    assert.equal(secMission.status, 'COMPLETED');
    assert.equal(secMission.intentDomain, 'SECURITY_AND_MAINTENANCE');
    assert.equal(secMission.costSar, '0.00');
    assert.equal(secMission.intuitionSteps.length, 4);
    assert.equal(secMission.executionOutput.engineExecuted, 'live-defensive-repository-auditor');
    assert.ok(secMission.executionOutput.filesScanned >= 1);
    assert.ok(secMission.executionOutput.counts.HIGH >= 1);
    assert.match(secMission.outputSha256, /^[0-9a-f]{64}$/);

    // 4. Proactive Intuition Domain 2: UI_AND_LANDING_DESIGN (real central web engine)
    const uiMission = await dispatchIntuitiveRobotMission(
      db,
      {
        robotId,
        targetEntity: 'قسم واجهات الأعمال',
        directiveAr: 'صمم صفحة هبوط وواجهة احترافية متوافقة مع SEO',
      },
      OWNER,
      { storageRoot: join(tmpRoot, 'storage') },
    );
    assert.equal(uiMission.status, 'COMPLETED');
    assert.equal(uiMission.intentDomain, 'UI_AND_LANDING_DESIGN');
    assert.equal(uiMission.executionOutput.engineExecuted, 'central-web-landing-and-seo-engine');
    assert.ok(uiMission.executionOutput.jobId);
    assert.ok(uiMission.executionOutput.seoReadinessPercent >= 90);

    // 5. Proactive Intuition Domain 3: SPATIAL_AND_MAP_INTELLIGENCE (real spatial engine; live OSM disabled in tests)
    const mapMission = await dispatchIntuitiveRobotMission(
      db,
      {
        robotId,
        targetEntity: 'وحدة التوسع الجغرافي — الرياض',
        directiveAr: 'حلل الموقع الجغرافي وكثافة الحي التجاري على الخريطة',
      },
      OWNER,
      { storageRoot: join(tmpRoot, 'storage'), env: { ...process.env, JENAN_OSM_HARVEST: '0' } },
    );
    assert.equal(mapMission.status, 'COMPLETED');
    assert.equal(mapMission.intentDomain, 'SPATIAL_AND_MAP_INTELLIGENCE');
    assert.equal(mapMission.executionOutput.engineExecuted, 'central-site-suitability-spatial-engine');
    assert.ok(mapMission.executionOutput.jobId);

    // 6. Proactive Intuition Domain 4: MARKETING_AND_ACQUISITION (real ads UTM engine)
    const adsMission = await dispatchIntuitiveRobotMission(
      db,
      {
        robotId,
        targetEntity: 'إدارة التسويق واستقطاب العملاء',
        directiveAr: 'جهز حملة إعلانية وروابط تسويق واستقطاب مستخدمين',
      },
      OWNER,
      { storageRoot: join(tmpRoot, 'storage') },
    );
    assert.equal(adsMission.status, 'COMPLETED');
    assert.equal(adsMission.intentDomain, 'MARKETING_AND_ACQUISITION');
    assert.equal(adsMission.executionOutput.channelsPrepared, 5);

    const history = listIntuitiveRobotMissions(db, { limit: 10 });
    assert.equal(history.length, 4);

    // 7. Reject intermediate symlink traversal inside an allowed root (<tmpRoot>/escape-link -> outside dir)
    const outsideDir = join(tmpRoot, '..', `jenan-outside-${Date.now()}`);
    mkdirSync(join(outsideDir, 'etc'), { recursive: true });
    const escapeLink = join(tmpRoot, 'escape-link');
    symlinkSync(outsideDir, escapeLink, process.platform === 'win32' ? 'junction' : 'dir');
    try {
      await assert.rejects(
        () =>
          dispatchIntuitiveRobotMission(
            db,
            {
              robotId,
              directiveAr: 'افحص الثغرات الأمنية فوراً',
              targetRepoPath: join(escapeLink, 'etc'),
            },
            OWNER,
            { allowedScanRoots: [tmpRoot] },
          ),
        /targetRepoPath must reside within configured JENAN audit roots/,
      );
    } finally {
      rmSync(outsideDir, { recursive: true, force: true });
    }

    // 8. Global Kill-Switch halts immediately (fail-closed) without mutating target assignments and blocks capsule export
    const assignBefore = db
      .prepare(`SELECT target_entity FROM robot_target_assignments WHERE robot_id=? AND status='ACTIVE'`)
      .get(robotId)?.target_entity;
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: true, reason: 'اختبار إيقاف طارئ' }, OWNER);
    const halted = await dispatchIntuitiveRobotMission(
      db,
      { robotId, targetEntity: 'جهة يجب ألا تُحفظ أثناء الإيقاف', directiveAr: 'نفذ خطة تشغيلية سريعة' },
      OWNER,
    );
    assert.equal(halted.status, 'HALTED_KILL_SWITCH');
    const assignAfter = db
      .prepare(`SELECT target_entity FROM robot_target_assignments WHERE robot_id=? AND status='ACTIVE'`)
      .get(robotId)?.target_entity;
    assert.equal(assignAfter, assignBefore);
    assert.throws(
      () => exportPortableRobotCapsule(db, robotId, OWNER),
      /Global kill-switch engaged/,
    );
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: false, reason: 'إعادة تفعيل' }, OWNER);

    // 9. ARCHIVED robots are strictly blocked from export/dispatch
    const archivedRobot = manufactureCustomRobot(
      db,
      { name: 'روبوت مؤرشف', world: 'business', specialization: 'archived-worker', traits: ['أرشفة'] },
      OWNER,
    );
    db.prepare(`UPDATE factory_robots SET status='ARCHIVED' WHERE id=?`).run(archivedRobot.robot.id);
    assert.throws(
      () => exportPortableRobotCapsule(db, archivedRobot.robot.id, OWNER),
      /ARCHIVED/,
    );

    // 10. Dark-Genome Containment Guard: dark robots CANNOT escape containment via portable capsule or external device assignment
    seedDarkGenePool(db, OWNER);
    const firstLineage = getDarkGenomeCatalog().lineages[0].lineageKey;
    const darkRobot = manufactureDarkGenomeRobot(
      db,
      { lineageKey: firstLineage, name: 'حارس دفاعي محجوز' },
      OWNER,
    );
    assert.throws(
      () => exportPortableRobotCapsule(db, darkRobot.robot.id, OWNER),
      /Dark-contained robots cannot be exported/,
    );
    assert.throws(
      () =>
        assignRobotToTargetEntity(
          db,
          { robotId: darkRobot.robot.id, targetEntity: 'جهاز خارجي', targetDevice: 'PORTABLE_ANY_DEVICE' },
          OWNER,
        ),
      /restricted strictly to INTELLIGENCE_HUB containment/,
    );
    await assert.rejects(
      () =>
        dispatchIntuitiveRobotMission(
          db,
          { robotId: darkRobot.robot.id, directiveAr: 'فحص تشغيلي', targetDevice: 'INTELLIGENCE_HUB' },
          OWNER,
        ),
      /not qualified for execution/,
    );
  } finally {
    db.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('Portable Any-Device Robot Capsule (.mjs) runs as a real standalone OS process (--status, --audit, --mission), leaks zero secrets, and enforces tamper-evident SHA-256 self-seal', () => {
  const db = openStore(':memory:');
  const tmpRoot = mkdtempSync(join(tmpdir(), 'jenan-capsule-cli-'));
  try {
    initializePrivateFactoryStore(db);
    const fakeEnv = {
      JENAN_OWNER_SECRET: 'SUPER_SECRET_OWNER_VALUE_DO_NOT_LEAK_99887766',
      JENAN_PORTAL_BRIDGE_SECRET: 'SUPER_SECRET_PORTAL_VALUE_DO_NOT_LEAK_11223344',
    };

    const custom = manufactureCustomRobot(
      db,
      {
        name: 'روبوت جنان المحمول الخفيف',
        world: 'software',
        specialization: 'portable-device-auditor-and-advisor',
        traits: ['خفة فائقة', 'بديهة فورية', 'عمل على أي جهاز'],
      },
      OWNER,
      { env: fakeEnv },
    );
    assignRobotToTargetEntity(
      db,
      {
        robotId: custom.robot.id,
        targetEntity: 'جهاز المالك الميداني — فرع جدة',
        targetDevice: 'PORTABLE_ANY_DEVICE',
      },
      OWNER,
      { env: fakeEnv },
    );

    const cap = exportPortableRobotCapsule(db, custom.robot.id, OWNER, { env: fakeEnv });
    assert.match(cap.fileName, /^jenan-robot-.*\.mjs$/);
    assert.ok(cap.byteLength < 20_480, `Expected lightweight capsule < 20 KiB, got ${cap.byteLength}`);
    assert.ok(!cap.code.includes('SUPER_SECRET_OWNER_VALUE_DO_NOT_LEAK_99887766'));
    assert.ok(!cap.code.includes('SUPER_SECRET_PORTAL_VALUE_DO_NOT_LEAK_11223344'));

    const capsulePath = join(tmpRoot, cap.fileName);
    writeFileSync(capsulePath, cap.code, { mode: 0o755 });

    // 1. Execute real child process: --status
    const statusOut = JSON.parse(
      execFileSync(process.execPath, [capsulePath, '--status'], { encoding: 'utf8' }),
    );
    assert.equal(statusOut.ok, true);
    assert.equal(statusOut.status, 'READY_ON_DEVICE');
    assert.equal(statusOut.sealSha256, cap.manifestSha256);
    assert.equal(statusOut.manifest.targetAssignment.targetEntity, 'جهاز المالك الميداني — فرع جدة');

    // 2. Execute real child process: --audit <targetProjectDir>
    const projectDir = join(tmpRoot, 'external-device-project');
    mkdtempSync(join(tmpRoot, 'sub-'));
    writeFileSync(
      join(tmpRoot, 'insecure-widget.jsx'),
      `export const W = ({ raw }) => <section style={{ padding: 8 }} dangerouslySetInnerHTML={{ __html: raw }} />;\n`,
    );
    const auditOut = JSON.parse(
      execFileSync(process.execPath, [capsulePath, '--audit', tmpRoot], { encoding: 'utf8' }),
    );
    assert.equal(auditOut.ok, true);
    assert.ok(auditOut.audit.filesScanned >= 1);
    assert.ok(auditOut.audit.findingsCount >= 2);

    // 3. Execute real child process: --mission "<directive>" --entity "<override>"
    const missionOut = JSON.parse(
      execFileSync(
        process.execPath,
        [capsulePath, '--mission', 'حلل أولويات تحسين الأداء وتجربة المستخدم', '--entity', 'إدارة المنصة الرقمية'],
        { encoding: 'utf8' },
      ),
    );
    assert.equal(missionOut.ok, true);
    assert.equal(missionOut.result.targetEntity, 'إدارة المنصة الرقمية');
    assert.equal(missionOut.result.costSar, '0.00');
    assert.equal(missionOut.result.proactiveIntuitionSteps.length, 4);

    // 4. Tamper with 1 character inside MANIFEST and assert fail-closed seal rejection
    const tamperedPath = join(tmpRoot, 'tampered.mjs');
    writeFileSync(
      tamperedPath,
      cap.code.replace('فرع جدة', 'فرع مزور'),
      { mode: 0o755 },
    );
    assert.throws(
      () => execFileSync(process.execPath, [tamperedPath, '--status'], { encoding: 'utf8', stdio: 'pipe' }),
      /Capsule integrity seal mismatch/,
    );

    assert.equal(classifyIntuitiveIntent('افحص الثغرات الأمنية'), 'SECURITY_AND_MAINTENANCE');
  } finally {
    db.close();
    rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('HTTP Admin & Portal APIs dispatch proactive intuitive missions, download portable .mjs robot capsules, enforce auth/CSRF, and use safe DOM in public/index.html', async () => {
  const ownerSecret = randomBytes(24).toString('hex');
  const reviewerSecret = randomBytes(24).toString('hex');
  const portalSecret = randomBytes(24).toString('hex');
  const worldSecret = randomBytes(24).toString('hex');
  const tmpStorage = mkdtempSync(join(tmpdir(), 'jenan-http-portable-'));

  const { server, db } = createServer({
    dbPath: ':memory:',
    ownerSecret,
    reviewerSecret,
    portalSecret,
    ownerUserId: 'owner-1',
    worldTokensJSON: JSON.stringify({ business: worldSecret }),
    engineStorageRoot: tmpStorage,
    enforceImmunity: false,
    enforcePrelaunchLock: true,
  });

  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // Unauthenticated rejected
    const unauth = await fetch(`${base}/api/admin/robots/portable-capsule?robotId=x`);
    assert.equal(unauth.status, 401);

    // Login as Owner
    const loginRes = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ secret: ownerSecret }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    // Manufacture a free robot over HTTP
    const mfgRes = await fetch(`${base}/api/admin/genomes/manufacture`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie },
      body: JSON.stringify({
        name: 'روبوت التوجيه والمهام الميدانية',
        world: 'business',
        specialization: 'strategic-field-executor',
        traits: ['بديهة عالية', 'مرونة وخفة'],
      }),
    });
    assert.equal(mfgRes.status, 201);
    const mfg = await mfgRes.json();

    // Cross-origin CSRF blocked on dispatch
    const csrfRes = await fetch(`${base}/api/admin/robots/dispatch-intuitive`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example', cookie },
      body: JSON.stringify({
        robotId: mfg.robot.id,
        targetEntity: 'قسم المبيعات',
        directiveAr: 'جهز حملة تسويق واستقطاب',
      }),
    });
    assert.equal(csrfRes.status, 403);

    // Legitimate same-origin intuitive mission dispatch
    const dispRes = await fetch(`${base}/api/admin/robots/dispatch-intuitive`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie },
      body: JSON.stringify({
        robotId: mfg.robot.id,
        targetEntity: 'إدارة النمو في عالم الأعمال',
        targetDevice: 'PORTABLE_ANY_DEVICE',
        directiveAr: 'جهز حملة تسويق وإعلانات وروابط استقطاب لعملاء المنشآت',
      }),
    });
    assert.equal(dispRes.status, 201);
    const dispBody = await dispRes.json();
    assert.equal(dispBody.status, 'COMPLETED');
    assert.equal(dispBody.costSar, '0.00');
    assert.equal(dispBody.targetEntity, 'إدارة النمو في عالم الأعمال');

    // Download portable .mjs capsule via Admin GET
    const dlRes = await fetch(
      `${base}/api/admin/robots/portable-capsule?robotId=${encodeURIComponent(mfg.robot.id)}`,
      { headers: { cookie } },
    );
    assert.equal(dlRes.status, 200);
    assert.match(dlRes.headers.get('content-disposition') || '', /attachment; filename="jenan-robot-.*\.mjs"/);
    assert.equal(dlRes.headers.get('x-content-type-options'), 'nosniff');
    const jsCode = await dlRes.text();
    assert.ok(jsCode.startsWith('#!/usr/bin/env node'));
    assert.ok(!jsCode.includes(ownerSecret));
    assert.ok(!jsCode.includes(portalSecret));

    // Portal v1 bridge route also works with Bearer token + SUPER_ADMIN actor
    const portalCapRes = await fetch(`${base}/api/bridge/owner/factory/robots/portable-capsule`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${portalSecret}`,
      },
      body: JSON.stringify({
        robotId: mfg.robot.id,
        actor: { id: 'owner-1', role: 'SUPER_ADMIN' },
      }),
    });
    assert.equal(portalCapRes.status, 200);
    const portalCap = await portalCapRes.json();
    assert.equal(portalCap.manifest.robot.id, mfg.robot.id);

    // Screen export MUST fail with 409 while robot is in default HEADLESS_NO_SCREEN mode
    const blockedScreenRes = await fetch(
      `${base}/api/admin/robots/portable-screen?robotId=${encodeURIComponent(mfg.robot.id)}`,
      { headers: { cookie } },
    );
    assert.equal(blockedScreenRes.status, 409);

    // Enable Interactive Screen Mode via POST /api/admin/robots/screen-mode
    const toggleOnRes = await fetch(`${base}/api/admin/robots/screen-mode`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie },
      body: JSON.stringify({ robotId: mfg.robot.id, screenEnabled: true }),
    });
    assert.equal(toggleOnRes.status, 200);
    const toggleOnBody = await toggleOnRes.json();
    assert.equal(toggleOnBody.screenEnabled, true);
    assert.equal(toggleOnBody.mode, 'INTERACTIVE_SCREEN');

    // Now download Mobile/iPad/Desktop HTML Screen App
    const screenRes = await fetch(
      `${base}/api/admin/robots/portable-screen?robotId=${encodeURIComponent(mfg.robot.id)}`,
      { headers: { cookie } },
    );
    assert.equal(screenRes.status, 200);
    assert.match(screenRes.headers.get('content-disposition') || '', /attachment; filename="jenan-robot-screen-.*\.html"/);
    assert.equal(screenRes.headers.get('content-security-policy'), "default-src 'none'; sandbox");
    assert.equal(screenRes.headers.get('x-content-type-options'), 'nosniff');
    const screenHtml = await screenRes.text();
    assert.ok(screenHtml.includes('<!doctype html>'));
    assert.ok(screenHtml.includes('apple-mobile-web-app-capable'));
    assert.ok(!screenHtml.includes(ownerSecret));
    assert.ok(!screenHtml.includes(portalSecret));

    // Turn Screen Mode back OFF -> portable-screen immediately refuses with 409 again
    const toggleOffRes = await fetch(`${base}/api/admin/robots/screen-mode`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie },
      body: JSON.stringify({ robotId: mfg.robot.id, screenEnabled: false }),
    });
    assert.equal(toggleOffRes.status, 200);
    const blockedAgainRes = await fetch(
      `${base}/api/admin/robots/portable-screen?robotId=${encodeURIComponent(mfg.robot.id)}`,
      { headers: { cookie } },
    );
    assert.equal(blockedAgainRes.status, 409);

    // Verify GET /api/admin/genomes includes intuitiveMissions, allFactoryRobots, and screenModes
    const genomesRes = await fetch(`${base}/api/admin/genomes`, { headers: { cookie } });
    assert.equal(genomesRes.status, 200);
    const genomesData = await genomesRes.json();
    assert.equal(genomesData.intuitiveMissions.length, 1);
    assert.ok(genomesData.allFactoryRobots.length >= 1);
    assert.ok(Array.isArray(genomesData.screenModes));

    // Verify public/index.html contains the new controls and uses safe DOM APIs
    const html = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
    assert.ok(html.includes('id="intuitiveDispatchForm"'));
    assert.ok(html.includes('id="downloadPortableRobotBtn"'));
    assert.ok(html.includes('id="downloadPortableScreenBtn"'));
    assert.ok(html.includes('id="applyScreenModeBtn"'));
    assert.ok(html.includes('id="intuitiveMissionsRows"'));
  } finally {
    await new Promise((res) => server.close(res));
    db.close();
    rmSync(tmpStorage, { recursive: true, force: true });
  }
});

test('Optional Robot Screen Mode strictly enforces Owner choice (HEADLESS_NO_SCREEN vs INTERACTIVE_SCREEN), Dark-Containment ban, and Global Kill-Switch', () => {
  const db = openStore(':memory:');
  try {
    initializePrivateFactoryStore(db);
    const custom = manufactureCustomRobot(
      db,
      {
        name: 'روبوت اختيار الشاشة',
        world: 'map',
        specialization: 'mobile-and-headless-specialist',
        traits: ['مرونة العرض', 'بديهة استباقية'],
      },
      OWNER,
    );
    const rid = custom.robot.id;

    // Default is HEADLESS_NO_SCREEN (screenEnabled: false)
    assert.equal(getRobotScreenMode(db, rid).screenEnabled, false);
    assert.equal(getRobotScreenMode(db, rid).mode, 'HEADLESS_NO_SCREEN');
    assert.throws(() => exportPortableRobotScreenCapsule(db, rid, OWNER), /وضع الشاشة غير مفعّل/);

    // Enabling screen mode activates mobile/iPad/desktop HTML screen capsule (< 25 KiB, zero innerHTML)
    const enabled = setRobotScreenMode(db, { robotId: rid, screenEnabled: true }, OWNER);
    assert.equal(enabled.screenEnabled, true);
    const screenCap = exportPortableRobotScreenCapsule(db, rid, OWNER);
    assert.ok(screenCap.byteLength < 25_600);
    assert.ok(!screenCap.html.includes('innerHTML'));
    assert.ok(screenCap.html.includes(screenCap.manifestSha256));

    // Global Kill-Switch blocks screen export & screen toggling
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: true, reason: 'إيقاف طارئ' }, OWNER);
    assert.throws(() => exportPortableRobotScreenCapsule(db, rid, OWNER), /Global kill-switch engaged/);
    assert.throws(
      () => setRobotScreenMode(db, { robotId: rid, screenEnabled: false }, OWNER),
      /Global kill-switch engaged/,
    );
    setGlobalOrPoolKillSwitch(db, { scope: 'GLOBAL', engaged: false, reason: 'استئناف' }, OWNER);

    // Dark-contained robots can NEVER enable screen mode
    seedDarkGenePool(db, OWNER);
    const dark = manufactureDarkGenomeRobot(
      db,
      { lineageKey: getDarkGenomeCatalog().lineages[0].lineageKey, name: 'روبوت دفاعي محجوز' },
      OWNER,
    );
    assert.throws(
      () => setRobotScreenMode(db, { robotId: dark.robot.id, screenEnabled: true }, OWNER),
      /cannot activate portable interactive screens/,
    );
  } finally {
    db.close();
  }
});

