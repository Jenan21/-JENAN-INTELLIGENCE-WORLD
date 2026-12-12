import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/core.mjs';
import {
  listEngineeringAudits,
  runLiveWorldEngineeringAudit,
} from '../src/workers/world-engineering-maintenance-robot.mjs';

const OWNER = { id: 'owner:test-eng', role: 'SUPER_ADMIN' };

test('World Engineering, Security & Maintenance Robot detects real security/UI/maintenance findings and exports real Excel workbook', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'jenan-eng-robot-'));
  const repoDir = join(dir, 'sample-world');
  mkdirSync(join(repoDir, 'src'), { recursive: true });
  writeFileSync(
    join(repoDir, 'package.json'),
    JSON.stringify({ name: 'sample-world', dependencies: { react: '^19.0.0' } }),
  );
  // Intentional defensive-audit fixtures (never real secrets)
  writeFileSync(
    join(repoDir, 'src', 'Page.tsx'),
    [
      'export function Page({ html }: { html: string }) {',
      '  console.log("debug noise");',
      '  return <div style={{ color: "red" }} dangerouslySetInnerHTML={{ __html: html }}><img src="/x.png" /></div>;',
      '}',
      '// FIXME: clean up legacy path',
    ].join('\n'),
  );
  writeFileSync(
    join(repoDir, 'src', 'db.ts'),
    'export async function run(db: any, q: string) { return db.$queryRawUnsafe(q); }\n',
  );

  const db = openStore(':memory:');
  try {
    const excelPath = join(dir, 'audit.xlsx');
    const report = await runLiveWorldEngineeringAudit(
      db,
      {
        targets: [{ worldKey: 'sample', labelAr: 'عالم تجريبي', repoPath: repoDir }],
        excelOutputPath: excelPath,
      },
      OWNER,
    );

    assert.equal(report.costSar, '0.00');
    assert.equal(report.totals.filesScanned, 2);
    assert.ok(report.totals.HIGH >= 2, 'Expected HIGH findings for $queryRawUnsafe & dangerouslySetInnerHTML');
    assert.ok(report.totals.MEDIUM >= 2, 'Expected MEDIUM findings for inline style & missing lockfile');
    assert.ok(report.totals.LOW >= 2, 'Expected LOW findings for missing alt & console.log');
    assert.ok(report.totals.INFO >= 1, 'Expected INFO finding for FIXME');
    assert.ok(report.reportSha256.length === 64, 'Expected SHA-256 digest');
    assert.equal(existsSync(excelPath), true, 'Expected real .xlsx file on disk');
    assert.ok(statSync(excelPath).size > 2000, 'Expected non-empty .xlsx workbook');

    const history = listEngineeringAudits(db, { limit: 5 });
    assert.equal(history.length, 1);
    assert.equal(history[0].id, report.auditId);
    assert.equal(history[0].report_sha256, report.reportSha256);

    // Unauthorized actor must fail closed (403)
    await assert.rejects(
      () =>
        runLiveWorldEngineeringAudit(
          db,
          { targets: [{ worldKey: 'sample', labelAr: 'x', repoPath: repoDir }] },
          { id: 'u1', role: 'MEMBER' },
        ),
      /Authorized owner\/commander actor required/,
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
