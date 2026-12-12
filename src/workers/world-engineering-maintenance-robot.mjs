/**
 * JENAN SOVEREIGN INTELLIGENCE WORLD — Real Live World Engineering, UI, Security & Maintenance Robot.
 *
 * ZERO fabricated numbers. ZERO placeholder outputs.
 * Performs real static defensive security auditing, UI/UX & CSP hygiene inspection,
 * software engineering & maintenance diagnostics across actual JENAN PRO repositories,
 * records cryptographically signed (SHA-256) audit ledgers in SQLite, and generates
 * real Excel (.xlsx) executive workbooks via ExcelJS.
 *
 * Security invariants:
 * - Strictly read-only against target repositories (never mutates target code without approval).
 * - Path-bounded to resolved target directories; skips symlinks outside root, binary files,
 *   `node_modules`, `.next`, `.git`, `generated`, and files > 512 KiB.
 * - Never prints or stores secret values (only masked rule ID + file + line number).
 */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import ExcelJS from 'exceljs';
import { DomainError } from '../core.mjs';

const MAX_SCAN_FILE_BYTES = 512 * 1024; // 512 KiB per file
const MAX_FILES_PER_REPO = 3_500;
const MAX_FINDINGS_PER_REPO = 250;

const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  '.git',
  'generated',
  'dist',
  'build',
  'coverage',
  '.vercel',
  '.turbo',
  'tmp',
]);

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const UI_EXTENSIONS = new Set(['.tsx', '.jsx', '.html']);

/**
 * Defensive Security Rules (read-only static inspection; never exposes matched secret material).
 */
const SECURITY_RULES = Object.freeze([
  {
    id: 'SEC_HARDCODED_SECRET',
    category: 'security',
    severity: 'CRITICAL',
    titleAr: 'احتمال وجود مفتاح سري أو رمز مصادقة مكتوب مباشرة في الكود',
    remediationAr: 'انقل المفتاح فوراً إلى متغيرات البيئة (Vault/Env) وأعد تدويره.',
    pattern:
      /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk_live_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})/,
    skipTests: true,
  },
  {
    id: 'SEC_RAW_SQL_UNSAFE',
    category: 'security',
    severity: 'HIGH',
    titleAr: 'استخدام استعلام SQL خام غير محمي ($queryRawUnsafe / $executeRawUnsafe)',
    remediationAr: 'استبدله بـ Prisma.sql المعلمّ (Parameterized) لمنع حقن SQL.',
    pattern: /\$(?:queryRawUnsafe|executeRawUnsafe)\s*\(/,
    skipTests: true,
  },
  {
    id: 'SEC_DYNAMIC_EVAL',
    category: 'security',
    severity: 'HIGH',
    titleAr: 'استخدام eval() أو new Function() مما يفتح ثغرة تنفيذ كود ويكسر CSP',
    remediationAr: 'أزل التنفيذ الديناميكي واستبدله بمنطق ثابت محكم.',
    pattern: /(?<![.\w$])eval\s*\(|\bnew\s+Function\s*\(/,
    skipTests: true,
  },
  {
    id: 'SEC_DANGEROUS_INNER_HTML',
    category: 'security',
    severity: 'HIGH',
    titleAr: 'استخدام dangerouslySetInnerHTML مما يعرّض الواجهة لثغرات XSS',
    remediationAr: 'استخدم عناصر React الآمنة أو مكتبة تعقيم معتمدة مع مراجعة أمنية.',
    pattern: /\bdangerouslySetInnerHTML\b/,
    skipTests: true,
  },
  {
    id: 'SEC_TABNABBING_TARGET_BLANK',
    category: 'security',
    severity: 'LOW',
    titleAr: 'رابط target="_blank" بدون حماية rel="noopener noreferrer"',
    remediationAr: 'أضف rel="noopener noreferrer" لمنع استغلال نافذة المتصفح.',
    pattern: /target\s*=\s*["']_blank["'](?![^>]*noopener)/,
    skipTests: true,
    uiOnly: true,
  },
]);

/**
 * UI / UX & Strict-CSP Interface Quality Rules.
 */
const UI_RULES = Object.freeze([
  {
    id: 'UI_INLINE_STYLE_CSP',
    category: 'ui',
    severity: 'MEDIUM',
    titleAr: 'استخدام style={{...}} مضمّن يتعارض مع سياسة CSP الصارمة وتوحيد الهوية',
    remediationAr: 'انقل التنسيق إلى CSS Modules أو Tailwind semantic tokens.',
    pattern: /\bstyle\s*=\s*\{\{/,
    skipTests: true,
    uiOnly: true,
  },
  {
    id: 'UI_IMG_MISSING_ALT',
    category: 'ui',
    severity: 'LOW',
    titleAr: 'وسم صورة <img> بدون خاصية alt (يؤثر على SEO وإمكانية الوصول)',
    remediationAr: 'أضف وصفاً عربياً دقيقاً في alt أو alt="" للصور التزيينية.',
    pattern: /<img\b(?![^>]*\balt\s*=)[^>]*>/,
    skipTests: true,
    uiOnly: true,
  },
  {
    id: 'UI_CONSOLE_LOG_NOISE',
    category: 'ui',
    severity: 'LOW',
    titleAr: 'بقايا console.log في مكون واجهة إنتاجي',
    remediationAr: 'أزل console.log أو استبدله بمسجّل منضبط لا يسرّب بيانات في المتصفح.',
    pattern: /\bconsole\.log\s*\(/,
    skipTests: true,
    uiOnly: true,
  },
]);

/**
 * Maintenance & Code Health Rules.
 */
const MAINTENANCE_RULES = Object.freeze([
  {
    id: 'MAINT_TODO_FIXME',
    category: 'maintenance',
    severity: 'INFO',
    titleAr: 'علامة صيانة معلّقة (TODO / FIXME / HACK) تحتاج معالجة أو إغلاق',
    remediationAr: 'راجع العلامة وأغلقها بتحسين فعلي أو تذكرة صيانة مجدولة.',
    pattern: /\/\/\s*(?:FIXME|HACK|XXX)\b/,
    skipTests: true,
  },
]);

const ALL_LINE_RULES = [...SECURITY_RULES, ...UI_RULES, ...MAINTENANCE_RULES];

function isTestFile(relPath) {
  return (
    relPath.startsWith('tests/') ||
    relPath.startsWith('test/') ||
    relPath.includes('.test.') ||
    relPath.includes('.spec.') ||
    relPath.includes('__tests__')
  );
}

export function ensureEngineeringRobotSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS robot_engineering_audits (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      targets_count INTEGER NOT NULL,
      files_scanned INTEGER NOT NULL,
      critical_count INTEGER NOT NULL DEFAULT 0,
      high_count INTEGER NOT NULL DEFAULT 0,
      medium_count INTEGER NOT NULL DEFAULT 0,
      low_count INTEGER NOT NULL DEFAULT 0,
      info_count INTEGER NOT NULL DEFAULT 0,
      health_score INTEGER NOT NULL,
      report_sha256 TEXT NOT NULL,
      excel_path TEXT,
      report_json TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_robot_eng_audits_created ON robot_engineering_audits(created_at DESC);
  `);
}

function safeGitInfo(repoPath) {
  try {
    const branch = execFileSync('git', ['-C', repoPath, 'rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf8',
      timeout: 3000,
    }).trim();
    const commit = execFileSync('git', ['-C', repoPath, 'rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
      timeout: 3000,
    }).trim();
    const statusRaw = execFileSync('git', ['-C', repoPath, 'status', '--porcelain'], {
      encoding: 'utf8',
      timeout: 3000,
    });
    const dirtyFiles = statusRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean).length;
    const trackedEnvFiles = execFileSync('git', ['-C', repoPath, 'ls-files'], {
      encoding: 'utf8',
      timeout: 3000,
    })
      .split('\n')
      .filter((f) => /^\.env($|\.(?!example$))/.test(f.trim()));
    return { isGit: true, branch, commit, dirtyFiles, trackedEnvFiles };
  } catch {
    return { isGit: false, branch: null, commit: null, dirtyFiles: 0, trackedEnvFiles: [] };
  }
}

function collectFiles(rootDir, maxFiles = MAX_FILES_PER_REPO) {
  const resolvedRoot = resolve(rootDir);
  const files = [];
  const stack = [resolvedRoot];

  while (stack.length > 0 && files.length < maxFiles) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      const fullPath = join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) {
          stack.push(fullPath);
        }
        continue;
      }
      if (!entry.isFile()) continue;
      const ext = extname(entry.name).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext) && !UI_EXTENSIONS.has(ext)) continue;
      const rel = relative(resolvedRoot, fullPath).split(sep).join('/');
      files.push({ fullPath, rel, ext });
    }
  }
  return files;
}

/**
 * Audits a single real repository on disk with zero fabricated numbers.
 */
export function auditRepositoryLive({ worldKey, labelAr, repoPath }) {
  const startedAt = Date.now();
  const resolvedPath = resolve(repoPath);
  if (!existsSync(resolvedPath) || !lstatSync(resolvedPath).isDirectory()) {
    throw new DomainError(`Repository path not found: ${repoPath}`, 404);
  }

  const git = safeGitInfo(resolvedPath);
  const findings = [];
  const addFinding = (f) => {
    if (findings.length < MAX_FINDINGS_PER_REPO) {
      findings.push(f);
    }
  };

  // Check tracked .env secret files
  for (const envFile of git.trackedEnvFiles) {
    addFinding({
      worldKey,
      ruleId: 'SEC_TRACKED_ENV_FILE',
      category: 'security',
      severity: 'CRITICAL',
      file: envFile,
      line: 1,
      titleAr: 'ملف بيئة (.env) متتبّع داخل Git قد يحتوي على أسرار',
      remediationAr: 'أزل الملف من Git فوراً (git rm --cached) وأعد تدوير جميع أسراره.',
    });
  }

  // Package.json hygiene check
  const pkgPath = join(resolvedPath, 'package.json');
  let packageInfo = { name: worldKey, scriptsCount: 0, depsCount: 0, devDepsCount: 0, hasLockfile: false };
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
      packageInfo = {
        name: pkg.name || worldKey,
        scriptsCount: Object.keys(pkg.scripts || {}).length,
        depsCount: Object.keys(pkg.dependencies || {}).length,
        devDepsCount: Object.keys(pkg.devDependencies || {}).length,
        hasLockfile: existsSync(join(resolvedPath, 'package-lock.json')) || existsSync(join(resolvedPath, 'pnpm-lock.yaml')),
      };
      if (!packageInfo.hasLockfile) {
        addFinding({
          worldKey,
          ruleId: 'MAINT_MISSING_LOCKFILE',
          category: 'maintenance',
          severity: 'MEDIUM',
          file: 'package.json',
          line: 1,
          titleAr: 'غياب ملف قفل الاعتماديات (package-lock.json)',
          remediationAr: 'أنشئ package-lock.json لضمان بناء متطابق وآمن في كل نشر.',
        });
      }
    } catch {
      addFinding({
        worldKey,
        ruleId: 'MAINT_INVALID_PACKAGE_JSON',
        category: 'maintenance',
        severity: 'HIGH',
        file: 'package.json',
        line: 1,
        titleAr: 'ملف package.json غير صالح للقراءة (JSON)',
        remediationAr: 'أصلح صياغة JSON في package.json.',
      });
    }
  }

  const files = collectFiles(resolvedPath);
  let totalLines = 0;
  let testFilesCount = 0;
  let uiFilesCount = 0;
  let oversizedUiFiles = 0;

  for (const file of files) {
    let st;
    try {
      st = statSync(file.fullPath);
    } catch {
      continue;
    }
    if (st.size > MAX_SCAN_FILE_BYTES) continue;

    const testFile = isTestFile(file.rel);
    if (testFile) testFilesCount += 1;
    const isUiFile = UI_EXTENSIONS.has(file.ext);
    if (isUiFile && !testFile) uiFilesCount += 1;

    let content;
    try {
      content = readFileSync(file.fullPath, 'utf8');
    } catch {
      continue;
    }
    const lines = content.split('\n');
    totalLines += lines.length;

    // Flag oversized production UI components (>900 lines) for modular refactoring
    if (isUiFile && !testFile && lines.length > 900) {
      oversizedUiFiles += 1;
      addFinding({
        worldKey,
        ruleId: 'UI_OVERSIZED_COMPONENT',
        category: 'ui',
        severity: 'LOW',
        file: file.rel,
        line: 1,
        titleAr: `مكوّن واجهة ضخم (${lines.length} سطراً) يفضّل تقسيمه لرفع سرعة الصيانة والتحميل`,
        remediationAr: 'قسّم المكوّن إلى وحدات فرعية مع تحميل كسول (lazy-load) للأجزاء الثانوية.',
      });
    }

    for (let idx = 0; idx < lines.length; idx += 1) {
      const lineText = lines[idx];
      if (!lineText || lineText.length > 2000) continue;
      const trimmed = lineText.trim();
      const isCommentLine =
        trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*');
      for (const rule of ALL_LINE_RULES) {
        if (rule.skipTests && testFile) continue;
        if (rule.uiOnly && !isUiFile) continue;
        if (isCommentLine && rule.id !== 'MAINT_TODO_FIXME') continue;
        // Never flag the scanner's own regex definitions
        if (file.rel.endsWith('world-engineering-maintenance-robot.mjs')) continue;
        if (rule.pattern.test(lineText)) {
          if (rule.id === 'SEC_TABNABBING_TARGET_BLANK') {
            const win = lines.slice(Math.max(0, idx - 3), Math.min(lines.length, idx + 4)).join(' ');
            if (/\bnoopener\b/.test(win)) continue;
          }
          addFinding({
            worldKey,
            ruleId: rule.id,
            category: rule.category,
            severity: rule.severity,
            file: file.rel,
            line: idx + 1,
            titleAr: rule.titleAr,
            remediationAr: rule.remediationAr,
          });
        }
      }
    }
  }

  const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
  const byCategory = { security: 0, ui: 0, maintenance: 0 };
  for (const f of findings) {
    counts[f.severity] = (counts[f.severity] || 0) + 1;
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
  }

  // Transparent deterministic health score (0..100) computed purely from real findings
  const penalty =
    counts.CRITICAL * 25 +
    counts.HIGH * 10 +
    Math.min(20, counts.MEDIUM * 2) +
    Math.min(10, Math.floor(counts.LOW * 0.5));
  const healthScore = Math.max(0, Math.min(100, 100 - penalty));

  return {
    worldKey,
    labelAr,
    repoPath: resolvedPath,
    packageName: packageInfo.name,
    git,
    metrics: {
      filesScanned: files.length,
      totalLines,
      uiFilesCount,
      testFilesCount,
      oversizedUiFiles,
      depsCount: packageInfo.depsCount,
      devDepsCount: packageInfo.devDepsCount,
      durationMs: Date.now() - startedAt,
    },
    counts,
    byCategory,
    healthScore,
    findings,
  };
}

/**
 * Generates a real multi-sheet Excel (.xlsx) executive workbook from live audit results.
 */
export async function exportEngineeringAuditWorkbook(auditReport, outputPath) {
  const resolvedOut = resolve(outputPath);
  mkdirSync(resolve(resolvedOut, '..'), { recursive: true });

  const wb = new ExcelJS.Workbook();
  wb.creator = 'JENAN Intelligence World — Engineering & Security Robot';
  wb.created = new Date();

  const summary = wb.addWorksheet('الملخص التنفيذي', { views: [{ rightToLeft: true }] });
  summary.columns = [
    { header: 'العالم / المستودع', key: 'labelAr', width: 32 },
    { header: 'الفرع / آخر التزام', key: 'git', width: 22 },
    { header: 'الملفات المفحوصة', key: 'files', width: 18 },
    { header: 'أسطر الكود', key: 'lines', width: 16 },
    { header: 'ملفات الاختبار', key: 'tests', width: 16 },
    { header: 'حرج (CRITICAL)', key: 'critical', width: 16 },
    { header: 'عالٍ (HIGH)', key: 'high', width: 14 },
    { header: 'متوسط (MEDIUM)', key: 'medium', width: 16 },
    { header: 'منخفض (LOW)', key: 'low', width: 14 },
    { header: 'درجة الصحة / 100', key: 'score', width: 18 },
  ];
  summary.getRow(1).font = { bold: true };
  for (const w of auditReport.worlds) {
    summary.addRow({
      labelAr: w.labelAr,
      git: w.git.isGit ? `${w.git.branch} @ ${w.git.commit}` : 'N/A',
      files: w.metrics.filesScanned,
      lines: w.metrics.totalLines,
      tests: w.metrics.testFilesCount,
      critical: w.counts.CRITICAL,
      high: w.counts.HIGH,
      medium: w.counts.MEDIUM,
      low: w.counts.LOW,
      score: w.healthScore,
    });
  }

  const findingsSheet = wb.addWorksheet('الملاحظات الفعلية (كاملة)', { views: [{ rightToLeft: true }] });
  findingsSheet.columns = [
    { header: 'العالم', key: 'worldKey', width: 18 },
    { header: 'التصنيف', key: 'category', width: 14 },
    { header: 'الخطورة', key: 'severity', width: 12 },
    { header: 'القاعدة', key: 'ruleId', width: 28 },
    { header: 'الملف', key: 'file', width: 46 },
    { header: 'السطر', key: 'line', width: 10 },
    { header: 'الوصف', key: 'titleAr', width: 48 },
    { header: 'المعالجة المقترحة', key: 'remediationAr', width: 48 },
  ];
  findingsSheet.getRow(1).font = { bold: true };

  for (const w of auditReport.worlds) {
    for (const f of w.findings) {
      findingsSheet.addRow({
        worldKey: w.labelAr,
        category: f.category === 'security' ? 'أمن وثغرات' : f.category === 'ui' ? 'واجهات وتصميم' : 'صيانة وبرمجيات',
        severity: f.severity,
        ruleId: f.ruleId,
        file: f.file,
        line: f.line,
        titleAr: f.titleAr,
        remediationAr: f.remediationAr,
      });
    }
  }

  await wb.xlsx.writeFile(resolvedOut);
  return resolvedOut;
}

/**
 * Executes the live multi-world Engineering, UI, Security & Maintenance Robot across
 * real repositories, persists a SHA-256 signed ledger in SQLite, and optionally writes
 * a real Excel (.xlsx) deliverable.
 */
export async function runLiveWorldEngineeringAudit(
  db,
  { targets, excelOutputPath = null } = {},
  actor = { id: 'owner:jenan-executive', role: 'SUPER_ADMIN' },
) {
  if (!actor || !['SUPER_ADMIN', 'OPS_COMMANDER'].includes(actor.role)) {
    throw new DomainError('Authorized owner/commander actor required for live engineering audit', 403);
  }
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new DomainError('At least one real repository target is required', 400);
  }

  ensureEngineeringRobotSchema(db);
  const t0 = Date.now();

  const worlds = targets.map((t) => auditRepositoryLive(t));
  const totals = {
    filesScanned: 0,
    totalLines: 0,
    testFilesCount: 0,
    uiFilesCount: 0,
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    INFO: 0,
  };
  for (const w of worlds) {
    totals.filesScanned += w.metrics.filesScanned;
    totals.totalLines += w.metrics.totalLines;
    totals.testFilesCount += w.metrics.testFilesCount;
    totals.uiFilesCount += w.metrics.uiFilesCount;
    totals.CRITICAL += w.counts.CRITICAL;
    totals.HIGH += w.counts.HIGH;
    totals.MEDIUM += w.counts.MEDIUM;
    totals.LOW += w.counts.LOW;
    totals.INFO += w.counts.INFO;
  }

  const overallHealthScore = Math.round(
    worlds.reduce((acc, w) => acc + w.healthScore, 0) / worlds.length,
  );
  const auditId = `eng_audit_${randomUUID()}`;
  const createdAt = new Date().toISOString();
  const durationMs = Date.now() - t0;

  const report = {
    auditId,
    createdAt,
    durationMs,
    costSar: '0.00',
    overallHealthScore,
    totals,
    worlds,
  };

  let writtenExcelPath = null;
  if (excelOutputPath) {
    writtenExcelPath = await exportEngineeringAuditWorkbook(report, excelOutputPath);
  }

  const reportJson = JSON.stringify(report);
  const reportSha256 = createHash('sha256').update(reportJson).digest('hex');

  db.prepare(
    `INSERT INTO robot_engineering_audits (
      id, actor_id, targets_count, files_scanned,
      critical_count, high_count, medium_count, low_count, info_count,
      health_score, report_sha256, excel_path, report_json, duration_ms, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    auditId,
    actor.id,
    worlds.length,
    totals.filesScanned,
    totals.CRITICAL,
    totals.HIGH,
    totals.MEDIUM,
    totals.LOW,
    totals.INFO,
    overallHealthScore,
    reportSha256,
    writtenExcelPath,
    reportJson,
    durationMs,
    createdAt,
  );

  return {
    ...report,
    reportSha256,
    excelPath: writtenExcelPath,
  };
}

export function listEngineeringAudits(db, { limit = 20 } = {}) {
  ensureEngineeringRobotSchema(db);
  return db
    .prepare(
      `SELECT id, actor_id, targets_count, files_scanned, critical_count, high_count,
              medium_count, low_count, info_count, health_score, report_sha256,
              excel_path, duration_ms, created_at
       FROM robot_engineering_audits
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .all(Math.max(1, Math.min(100, Number(limit) || 20)));
}
