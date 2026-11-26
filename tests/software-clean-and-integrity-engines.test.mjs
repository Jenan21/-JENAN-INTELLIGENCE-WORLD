import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEnginesWorkerServer } from '../src/engines/worker-server.mjs';
import { compareFiles, formatData, inspectFileIntegrity } from '../src/engines/software/files-engine.mjs';
import { runCleanHygieneOperation } from '../src/engines/software/clean-hygiene-engine.mjs';

const OWNER_BRIDGE_SECRET = 'e'.repeat(64);
const SW_TOKEN = 's'.repeat(64);

test('Software pool files-engine provides real SHA-256/512 Magic-Byte integrity, fileCompare, and JSON/CSV/Text dataFormat', () => {
  const fakePdfExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
  const spoofed = inspectFileIntegrity({ declaredName: 'invoice.pdf', bytes: fakePdfExe });
  assert.equal(spoofed.detectedRealType, 'windows-executable');
  assert.equal(spoofed.isSpoofedOrDangerous, true);
  assert.equal(spoofed.sha256.length, 64);
  assert.equal(spoofed.sha512.length, 128);

  const rlo = inspectFileIntegrity({ declaredName: 'contract\u202Efdp.exe', headBase64: Buffer.from('%PDF-1.4').toString('base64') });
  assert.equal(rlo.hasRightToLeftOverrideAttack, true);
  assert.equal(rlo.isSpoofedOrDangerous, true);

  const validPdf = inspectFileIntegrity({ declaredName: 'report.pdf', bytes: Buffer.from('%PDF-1.4\n%%EOF\n') });
  assert.equal(validPdf.detectedRealType, 'pdf');
  assert.equal(validPdf.isSpoofedOrDangerous, false);

  const cmpSame = compareFiles({ leftBytes: Buffer.from('jenan-pro'), rightBytes: Buffer.from('jenan-pro') });
  assert.equal(cmpSame.identical, true);
  const cmpDiff = compareFiles({ leftBytes: Buffer.from('jenan-a'), rightBytes: Buffer.from('jenan-b') });
  assert.equal(cmpDiff.identical, false);

  const csv = formatData({ mode: 'jsonToCsv', text: JSON.stringify([{ name: 'جنان, الرياض', score: 99 }]) });
  assert.ok(csv.output.startsWith('\uFEFF'));
  assert.match(csv.output, /"جنان, الرياض"/);
  const back = formatData({ mode: 'csvToJson', text: csv.output });
  assert.equal(JSON.parse(back.output)[0].name, 'جنان, الرياض');

  const cleaned = formatData({ mode: 'cleanLines', text: '  alpha \n\nbeta\nalpha\n gamma ' });
  assert.equal(cleaned.output, 'alpha\nbeta\ngamma');
  assert.equal(cleaned.duplicatesRemoved, 1);
});

test('Isolated Software Pool serves stateless Clean (Zero-False-Merge Contacts, Privacy Radar, Family Guard) with zero-retention VCF artifacts', async () => {
  const storageRoot = mkdtempSync(join(tmpdir(), 'jenan-sw-clean-pool-'));
  const { server, db } = createEnginesWorkerServer({
    pool: 'software',
    dbPath: ':memory:',
    storageRoot,
    ownerBridgeSecret: OWNER_BRIDGE_SECRET,
    ownerUserId: 'owner-uid',
    enforceImmunity: false,
    sweepIntervalMs: 0,
    worldTokensJSON: JSON.stringify({ software: SW_TOKEN }),
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Zero-False-Merge Contacts Apply over isolated software pool
    const contactsRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'clean',
        operation: 'contactsApply',
        payload: {
          contacts: [
            { id: 'c1', fullName: 'أبو محمد', phones: ['0551234567'], emails: [] },
            { id: 'c2', fullName: 'محمد العتيبي العتيبي', phones: ['+966 55-123-4567'], emails: [] },
            { id: 'c3', fullName: 'خالد الدوسري', phones: ['٠٥٠١١١٢٢٢٢'], emails: [] },
            { id: 'c4', fullName: 'خالد الدوسري', phones: ['0559998888'], emails: [] },
          ],
        },
      }),
    });
    assert.equal(contactsRes.status, 201);
    const body = await contactsRes.json();
    assert.equal(body.pool, 'software');
    assert.equal(body.output.stats.safeGroupsMerged, 1);
    assert.equal(body.output.stats.conflictsProtectedFromFalseMerge, 1);
    assert.equal(body.output.stats.afterCount, 3);
    assert.equal(body.artifacts.length, 3);
    assert.ok(body.artifacts.some((a) => a.fileName === 'cleaned-contacts.vcf'));
    assert.ok(body.artifacts.some((a) => a.fileName === 'undo-backup-contacts.vcf'));

    // Download & wipe artifact immediately (?consume=1)
    const vcfArt = body.artifacts.find((a) => a.fileName === 'cleaned-contacts.vcf');
    const dl = await fetch(`${base}/api/engines/artifacts/${vcfArt.artifactId}/${vcfArt.fileName}?consume=1`, {
      headers: { authorization: `Bearer ${SW_TOKEN}` },
    });
    assert.equal(dl.status, 200);
    assert.equal(dl.headers.get('x-jenan-consumed'), 'true');
    assert.match(await dl.text(), /BEGIN:VCARD/);

    // 2. Privacy Radar & Family Guard stateless checks
    const privRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'clean',
        operation: 'privacyAuditApp',
        payload: { appName: 'مصباح', category: 'flashlight', permissions: ['CAMERA', 'READ_SMS', 'READ_CONTACTS'] },
      }),
    });
    assert.equal(privRes.status, 201);
    const privBody = await privRes.json();
    assert.ok(privBody.output.riskScore >= 50);

    const lockEval = await runCleanHygieneOperation('familyLockEvaluate', {
      policy: {
        weekdayCurfew: { enabled: true, lockAtTime: '21:30', unlockAtTime: '06:30' },
        weekendCurfew: { enabled: true, lockAtTime: '23:00', unlockAtTime: '07:30' },
        dailyUsageLimitEnabled: true,
        dailyUsageLimitMinutes: 420,
        bonusMinutesGrantedToday: 0,
        manualLockActive: false,
      },
      usageMinutesToday: 420,
      nowIso: '2026-11-23T15:00:00.000Z',
    });
    assert.equal(lockEval.isLocked, true);
    assert.equal(lockEval.reasonCode, 'DAILY_DURATION_EXHAUSTED');

    const safeSearch = await runCleanHygieneOperation('familySafeSearch', { queryOrUrl: 'https://bet365.com' });
    assert.equal(safeSearch.decision, 'blocked');

    // 3. files:zipCreate -> files:zipExtract materializes extracted files cleanly as downloadable artifacts
    const zipCreateRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        engine: 'files',
        operation: 'zipCreate',
        payload: { files: [{ name: 'docs/hello.txt', text: 'Jenan Software World ZIP' }] },
      }),
    });
    assert.equal(zipCreateRes.status, 201);
    const zipCreated = await zipCreateRes.json();
    const zipArt = zipCreated.artifacts[0];
    const zipBytesRes = await fetch(`${base}/api/engines/artifacts/${zipArt.artifactId}/${zipArt.fileName}`, {
      headers: { authorization: `Bearer ${SW_TOKEN}` },
    });
    const zipB64 = Buffer.from(await zipBytesRes.arrayBuffer()).toString('base64');

    const zipExtractRes = await fetch(`${base}/api/engines/execute`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SW_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ engine: 'files', operation: 'zipExtract', payload: { zip: zipB64 } }),
    });
    assert.equal(zipExtractRes.status, 201);
    const extracted = await zipExtractRes.json();
    assert.equal(extracted.output.entryCount, 1);
    assert.equal(extracted.artifacts.length, 1);
    const exArt = extracted.artifacts[0];
    const exDl = await fetch(`${base}/api/engines/artifacts/${exArt.artifactId}/${exArt.fileName}?consume=1`, {
      headers: { authorization: `Bearer ${SW_TOKEN}` },
    });
    assert.equal(exDl.status, 200);
    assert.equal(await exDl.text(), 'Jenan Software World ZIP');
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
    rmSync(storageRoot, { recursive: true, force: true });
  }
});
