/**
 * JENAN SECRET INTELLIGENCE WORLD — Free-Form Dynamic Robot Genome, Trait & Production Composer.
 *
 * Removes hardcoded blueprint restrictions while preserving sovereign auditability,
 * SHA-256 genome integrity, Zero-PII enforcement, and Owner Launch Lock:
 *   - Register ANY custom gene, cognitive trait, behavioral directive, or skill dynamically.
 *   - Compose a robot genome from ANY combination of the 682 CATALOG genes (cross-blueprint),
 *     registered custom genes, inline custom genes, arbitrary traits, and custom specifications.
 *   - Hybrid cross-breeding (`composeHybridGenome`) combining traits & genes from 2+ parent genomes.
 *   - One-step sovereign manufacturing (`manufactureCustomRobot`) creating the durable robot record,
 *     its custom genome (Generation 1), AND its individualized dynamic Constitution in one atomic transaction.
 *   - Generational upgrades (`upgradeRobotGenome`) bumping `generation + 1` with immutable lineage.
 *
 * Constitutional Invariants:
 *   - `ensureCustomGenomeSchema(db)` creates ONLY tables/indexes — ZERO automatic rows.
 *   - Manufactured robots ALWAYS start in `REVIEW` / `executable: false` until certified & owner-launched.
 */
import { createHash, randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { openJsonField, sealJsonField } from '../security/record-cipher.mjs';
import { ensureRobotProductionEngineSchema } from './robot-production-engine.mjs';
import { ensureRobotConstitutionSchema, issueRobotConstitution } from './robot-constitution-engine.mjs';

const CATALOG_GENE_MAP = new Map(CATALOG.genes.map((g) => [g.id, g]));
const CATALOG_BLUEPRINT_MAP = new Map(CATALOG.robots.map((r) => [r.id, r]));

export const DARK_FORGE_INTERNAL_TOKEN = Symbol('jenan.dark_forge.internal');

const DARK_GENE_CATEGORIES = new Set(['dark-sense', 'dark-mind', 'dark-guard']);
const DARK_GENE_ID_PREFIXES = ['custom.dark-sense.', 'custom.dark-mind.', 'custom.dark-guard.'];
const DARK_GUARD_PREFIX = 'custom.dark-guard.';
const DARK_FORGE_ONLY_MESSAGE =
  'Dark-Robot genes must be composed, infused, or upgraded exclusively via the Sovereign Dark-Genome Forge with mandatory containment';

const VALID_GENE_KINDS = new Set([
  'COGNITIVE_TRAIT',
  'DOMAIN_CAPABILITY',
  'TOOL_ADAPTER',
  'ENGINE_BINDING',
  'BEHAVIORAL_DIRECTIVE',
  'LANGUAGE_FACULTY',
  'SAFETY_GUARD',
  'CUSTOM',
]);

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_gen_${++spSeq}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const out = fn();
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return out;
  } catch (err) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw err;
  }
}

function requireOwner(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required for custom genome composition', 403);
  }
}

function cleanText(val, key, max = 240) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

function slugifyCode(input, fallbackPrefix = 'custom') {
  const cleaned = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return cleaned || `${fallbackPrefix}-${randomUUID().slice(0, 8)}`;
}

function canonicalDigest(obj) {
  const canonical = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  };
  return createHash('sha256').update(canonical(obj)).digest('hex');
}

export function ensureCustomGenomeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS custom_gene_definitions (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('COGNITIVE_TRAIT','DOMAIN_CAPABILITY','TOOL_ADAPTER','ENGINE_BINDING','BEHAVIORAL_DIRECTIVE','LANGUAGE_FACULTY','SAFETY_GUARD','CUSTOM')),
      parameters_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','DEPRECATED','REVOKED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_custom_genes_cat ON custom_gene_definitions(category, status);

    CREATE TABLE IF NOT EXISTS composed_robot_genomes (
      id TEXT PRIMARY KEY,
      robot_id TEXT NOT NULL,
      generation INTEGER NOT NULL DEFAULT 1,
      base_blueprint_id TEXT,
      parent_genome_ids_json TEXT NOT NULL DEFAULT '[]',
      catalog_gene_ids_json TEXT NOT NULL DEFAULT '[]',
      custom_gene_ids_json TEXT NOT NULL DEFAULT '[]',
      traits_json TEXT NOT NULL DEFAULT '[]',
      specifications_json TEXT NOT NULL DEFAULT '{}',
      genome_digest TEXT NOT NULL,
      rationale TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','SUPERSEDED','ARCHIVED')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(robot_id, generation)
    );
    CREATE INDEX IF NOT EXISTS idx_composed_genomes_robot ON composed_robot_genomes(robot_id, status);

    CREATE TABLE IF NOT EXISTS custom_genome_audit (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function writeGenomeAudit(db, actorId, action, entityId, metadata = {}) {
  run(
    db,
    `INSERT INTO custom_genome_audit (id, actor_id, action, entity_id, metadata_json, created_at)
     VALUES (?,?,?,?,?,?)`,
    randomUUID(),
    actorId,
    action,
    entityId,
    JSON.stringify(metadata),
    nowIso(),
  );
}

/**
 * Registers any new custom gene, trait, or capability dynamically — no hardcoded catalog ceiling.
 */
export function registerCustomGene(db, input, actor, { darkForgeToken = null } = {}) {
  ensureCustomGenomeSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.registerCustomGene' });

  const code = slugifyCode(input?.code || input?.nameEn || input?.nameAr, 'gene');
  const nameAr = cleanText(input?.nameAr || input?.nameEn || code, 'nameAr', 200);
  const nameEn = cleanText(input?.nameEn || input?.nameAr || code, 'nameEn', 200);
  const category = cleanText(input?.category || 'custom', 'category', 100).toLowerCase();
  const description = cleanText(input?.description || `${nameAr} / ${nameEn}`, 'description', 2000);
  const kind = String(input?.kind || 'CUSTOM').toUpperCase();
  if (!VALID_GENE_KINDS.has(kind)) {
    throw new DomainError(`Invalid custom gene kind: ${kind}`, 400);
  }
  if (
    (DARK_GENE_CATEGORIES.has(category) || isDarkGeneIdentifier(code) || isDarkGeneIdentifier(input?.code)) &&
    darkForgeToken !== DARK_FORGE_INTERNAL_TOKEN
  ) {
    throw new DomainError(DARK_FORGE_ONLY_MESSAGE, 403);
  }
  const parameters =
    input?.parameters && typeof input.parameters === 'object' && !Array.isArray(input.parameters)
      ? input.parameters
      : {};

  return transact(db, () => {
    const existing = get(db, 'SELECT * FROM custom_gene_definitions WHERE code=?', code);
    if (existing) {
      const existingIsDark =
        DARK_GENE_CATEGORIES.has(String(existing.category || '').trim().toLowerCase()) ||
        isDarkGeneIdentifier(existing.id);
      if (existingIsDark && darkForgeToken !== DARK_FORGE_INTERNAL_TOKEN) {
        throw new DomainError(DARK_FORGE_ONLY_MESSAGE, 403);
      }
      if (input?.upsert !== true) {
        throw new DomainError(`Custom gene with code '${code}' already exists`, 409);
      }
      const ts = nowIso();
      run(
        db,
        `UPDATE custom_gene_definitions
         SET name_ar=?, name_en=?, category=?, description=?, kind=?, parameters_json=?, status='ACTIVE', updated_at=?
         WHERE id=?`,
        nameAr,
        nameEn,
        category,
        description,
        kind,
        JSON.stringify(parameters),
        ts,
        existing.id,
      );
      writeGenomeAudit(db, actor.id, 'CUSTOM_GENE_UPDATED', existing.id, { code, category, kind });
      return formatCustomGene(get(db, 'SELECT * FROM custom_gene_definitions WHERE id=?', existing.id));
    }

    const id = `custom.${category}.${code}`;
    const ts = nowIso();
    run(
      db,
      `INSERT INTO custom_gene_definitions (
        id, code, name_ar, name_en, category, description, kind, parameters_json, status, created_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,'ACTIVE',?,?,?)`,
      id,
      code,
      nameAr,
      nameEn,
      category,
      description,
      kind,
      JSON.stringify(parameters),
      actor.id,
      ts,
      ts,
    );
    writeGenomeAudit(db, actor.id, 'CUSTOM_GENE_REGISTERED', id, { code, category, kind });
    return formatCustomGene(get(db, 'SELECT * FROM custom_gene_definitions WHERE id=?', id));
  });
}

function formatCustomGene(r) {
  return Object.freeze({
    id: r.id,
    code: r.code,
    nameAr: r.name_ar,
    nameEn: r.name_en,
    category: r.category,
    description: r.description,
    kind: r.kind,
    parameters: JSON.parse(r.parameters_json),
    status: r.status,
    source: 'CUSTOM_DYNAMIC',
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });
}

export function listAvailableGenes(db, { category = null, query = '', includeCatalog = true, includeCustom = true, limit = 100 } = {}) {
  ensureCustomGenomeSchema(db);
  const q = String(query || '').trim().toLowerCase();
  const cat = category ? String(category).trim().toLowerCase() : null;
  const max = Math.max(1, Math.min(1000, Number(limit) || 100));
  const items = [];

  if (includeCustom) {
    const rows = all(db, `SELECT * FROM custom_gene_definitions WHERE status='ACTIVE' ORDER BY created_at DESC`);
    for (const r of rows) {
      if (cat && r.category.toLowerCase() !== cat) continue;
      const hay = `${r.id} ${r.code} ${r.name_ar} ${r.name_en} ${r.category} ${r.description}`.toLowerCase();
      if (q && !hay.includes(q)) continue;
      items.push(formatCustomGene(r));
    }
  }
  if (includeCatalog) {
    for (const g of CATALOG.genes) {
      if (cat && String(g.category || '').toLowerCase() !== cat) continue;
      const hay = `${g.id} ${g.name_ar || ''} ${g.category || ''} ${g.description_ar || ''}`.toLowerCase();
      if (q && !hay.includes(q)) continue;
      items.push(
        Object.freeze({
          id: g.id,
          code: g.id,
          nameAr: g.name_ar,
          nameEn: g.id,
          category: g.category,
          description: g.description_ar,
          kind: g.kind || 'capability_contract',
          status: g.status,
          source: 'CATALOG_SPEC',
        }),
      );
    }
  }
  return Object.freeze({
    totalMatched: items.length,
    catalogGenePoolSize: CATALOG.genes.length,
    customGenePoolSize: get(db, `SELECT COUNT(*) AS n FROM custom_gene_definitions WHERE status='ACTIVE'`).n,
    items: items.slice(0, max),
  });
}

function normalizeTraits(traitsInput) {
  if (!traitsInput) return [];
  if (!Array.isArray(traitsInput) || traitsInput.length > 200) {
    throw new DomainError('traits must be an array of up to 200 items', 400);
  }
  return traitsInput.map((t, idx) => {
    if (typeof t === 'string') {
      const label = cleanText(t, `traits[${idx}]`, 180);
      return { key: slugifyCode(label, `trait-${idx}`), labelAr: label, labelEn: label, value: true, weight: 1, directive: null };
    }
    if (!t || typeof t !== 'object' || Array.isArray(t)) {
      throw new DomainError(`Invalid traits[${idx}]`, 400);
    }
    const key = slugifyCode(t.key || t.labelEn || t.labelAr, `trait-${idx}`);
    const weight = t.weight == null ? 1 : Number(t.weight);
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
      throw new DomainError(`Invalid trait weight on traits[${idx}]`, 400);
    }
    return {
      key,
      labelAr: cleanText(t.labelAr || t.labelEn || key, `traits[${idx}].labelAr`, 200),
      labelEn: cleanText(t.labelEn || t.labelAr || key, `traits[${idx}].labelEn`, 200),
      value: t.value ?? true,
      weight,
      directive: t.directive ? cleanText(t.directive, `traits[${idx}].directive`, 1000) : null,
    };
  });
}

function decodeGenomeRow(row, env = process.env) {
  if (!row) return null;
  const specifications = openJsonField(row.specifications_json, {
    world: 'intelligence',
    domain: 'robot-genomes',
    rowId: row.id,
    field: 'specifications_json',
    env,
  });
  const catalogGeneIds = JSON.parse(row.catalog_gene_ids_json);
  const customGeneIds = JSON.parse(row.custom_gene_ids_json);
  const traits = JSON.parse(row.traits_json);
  return Object.freeze({
    id: row.id,
    robotId: row.robot_id,
    generation: row.generation,
    baseBlueprintId: row.base_blueprint_id,
    parentGenomeIds: JSON.parse(row.parent_genome_ids_json),
    catalogGeneIds,
    customGeneIds,
    totalGenesCount: catalogGeneIds.length + customGeneIds.length,
    traits,
    specifications,
    genomeDigest: row.genome_digest,
    rationale: row.rationale,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at,
  });
}

function isDarkGeneIdentifier(val) {
  if (typeof val !== 'string') return false;
  const s = val.trim().toLowerCase();
  return DARK_GENE_ID_PREFIXES.some((prefix) => s.startsWith(prefix));
}

function isDarkGuardIdentifier(val) {
  if (typeof val !== 'string') return false;
  return val.trim().toLowerCase().startsWith(DARK_GUARD_PREFIX);
}

function isDarkGeneRecord(db, idOrCode) {
  if (isDarkGeneIdentifier(idOrCode)) return true;
  if (typeof idOrCode !== 'string' || !idOrCode.trim()) return false;
  const clean = idOrCode.trim();
  const row = get(
    db,
    `SELECT id, category FROM custom_gene_definitions WHERE id=? OR code=?`,
    clean,
    clean,
  );
  if (!row) return false;
  return DARK_GENE_CATEGORIES.has(String(row.category || '').trim().toLowerCase()) || isDarkGeneIdentifier(row.id);
}

function isDarkGuardRecord(db, idOrCode) {
  if (isDarkGuardIdentifier(idOrCode)) return true;
  if (typeof idOrCode !== 'string' || !idOrCode.trim()) return false;
  const clean = idOrCode.trim();
  const row = get(
    db,
    `SELECT id, category FROM custom_gene_definitions WHERE id=? OR code=?`,
    clean,
    clean,
  );
  if (!row) return false;
  return String(row.category || '').trim().toLowerCase() === 'dark-guard' || isDarkGuardIdentifier(row.id);
}

function genomeHasDarkGene(db, genome) {
  if (!genome) return false;
  return (Array.isArray(genome.customGeneIds) ? genome.customGeneIds : []).some((gid) => isDarkGeneRecord(db, gid));
}

function inputTouchesDarkGene(db, { customGeneIds = [], inlineCustomGenes = [] } = {}) {
  for (const cid of Array.isArray(customGeneIds) ? customGeneIds : []) {
    if (isDarkGeneRecord(db, cid)) return true;
  }
  for (const g of Array.isArray(inlineCustomGenes) ? inlineCustomGenes : []) {
    const cat = String(g?.category || '').trim().toLowerCase();
    if (DARK_GENE_CATEGORIES.has(cat)) return true;
    if (isDarkGeneIdentifier(g?.code) || isDarkGeneIdentifier(g?.id)) return true;
    const derivedCode = slugifyCode(g?.code || g?.nameEn || g?.nameAr, 'gene');
    if (
      isDarkGeneRecord(db, g?.code) ||
      isDarkGeneRecord(db, g?.id) ||
      isDarkGeneRecord(db, derivedCode)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Composes an unrestricted, custom genome for any robot from catalog genes (across ANY blueprints),
 * dynamic custom genes, inline genes, arbitrary traits, and full specifications.
 */
export function composeRobotGenome(db, input, actor, { env = process.env, darkForgeToken = null } = {}) {
  ensureCustomGenomeSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.composeRobotGenome' });

  const robotId = cleanText(input?.robotId, 'robotId', 140);
  const baseBlueprintId = input?.baseBlueprintId ? cleanText(input.baseBlueprintId, 'baseBlueprintId', 140) : null;
  if (baseBlueprintId && !CATALOG_BLUEPRINT_MAP.has(baseBlueprintId)) {
    throw new DomainError(`Unknown baseBlueprintId in CATALOG: ${baseBlueprintId} (omit baseBlueprintId for 100% custom robot)`, 404);
  }

  const existingActive = getRobotGenome(db, robotId, { env });
  const touchesDark =
    inputTouchesDarkGene(db, {
      customGeneIds: input?.customGeneIds,
      inlineCustomGenes: input?.inlineCustomGenes,
    }) || genomeHasDarkGene(db, existingActive);
  if (touchesDark && darkForgeToken !== DARK_FORGE_INTERNAL_TOKEN) {
    throw new DomainError(DARK_FORGE_ONLY_MESSAGE, 403);
  }

  return transact(db, () => {
    // 1. Collect catalog genes (from optional baseBlueprint + explicit catalogGeneIds across ANY domains)
    const catalogSet = new Set();
    if (baseBlueprintId && input?.inheritBlueprintGenes !== false) {
      for (const g of CATALOG_BLUEPRINT_MAP.get(baseBlueprintId).genes || []) {
        catalogSet.add(g);
      }
    }
    for (const gid of Array.isArray(input?.catalogGeneIds) ? input.catalogGeneIds : []) {
      const cleanGid = cleanText(gid, 'catalogGeneId', 160);
      if (!CATALOG_GENE_MAP.has(cleanGid)) {
        throw new DomainError(`Catalog gene not found: ${cleanGid}`, 404);
      }
      catalogSet.add(cleanGid);
    }

    // 2. Collect registered custom genes + auto-register inline custom genes on the fly!
    const customSet = new Set();
    for (const cid of Array.isArray(input?.customGeneIds) ? input.customGeneIds : []) {
      const cleanCid = cleanText(cid, 'customGeneId', 160);
      const found = get(
        db,
        `SELECT id FROM custom_gene_definitions WHERE (id=? OR code=?) AND status='ACTIVE'`,
        cleanCid,
        cleanCid,
      );
      if (!found) throw new DomainError(`Custom gene not found or inactive: ${cleanCid}`, 404);
      customSet.add(found.id);
    }
    for (const inlineGene of Array.isArray(input?.inlineCustomGenes) ? input.inlineCustomGenes : []) {
      const registered = registerCustomGene(db, { ...inlineGene, upsert: true }, actor, { darkForgeToken });
      customSet.add(registered.id);
    }

    const traits = normalizeTraits(input?.traits ?? []);
    const catalogGeneIds = [...catalogSet].sort();
    const customGeneIds = [...customSet].sort();
    if (catalogGeneIds.length === 0 && customGeneIds.length === 0 && traits.length === 0) {
      throw new DomainError('A composed genome must specify at least one catalog gene, custom gene, or trait', 400);
    }

    const parentGenomeIds = Array.isArray(input?.parentGenomeIds)
      ? [...new Set(input.parentGenomeIds.map((p) => cleanText(p, 'parentGenomeId', 140)))]
      : [];

    const specsInput =
      input?.specifications && typeof input.specifications === 'object' && !Array.isArray(input.specifications)
        ? input.specifications
        : {};
    const specifications = {
      role: specsInput.role ? cleanText(specsInput.role, 'specifications.role', 140) : 'custom-specialist',
      mission: specsInput.mission ? cleanText(specsInput.mission, 'specifications.mission', 2000) : null,
      primarySpecialization: specsInput.primarySpecialization
        ? cleanText(specsInput.primarySpecialization, 'specifications.primarySpecialization', 160)
        : 'multi-domain-custom',
      secondarySpecializations: Array.isArray(specsInput.secondarySpecializations)
        ? [...new Set(specsInput.secondarySpecializations.map((s) => cleanText(s, 'secondarySpecialization', 140)))]
        : [],
      domainKeys: Array.isArray(specsInput.domainKeys)
        ? [...new Set(specsInput.domainKeys.map((d) => cleanText(d, 'domainKey', 100).toLowerCase()))]
        : [],
      languages: Array.isArray(specsInput.languages)
        ? [...new Set(specsInput.languages.map((l) => cleanText(l, 'language', 20).toLowerCase()))]
        : ['ar', 'en'],
      boundEngines: Array.isArray(specsInput.boundEngines)
        ? [...new Set(specsInput.boundEngines.map((e) => cleanText(e, 'boundEngine', 100)))]
        : [],
      boundTools: Array.isArray(specsInput.boundTools)
        ? [...new Set(specsInput.boundTools.map((t) => cleanText(t, 'boundTool', 120)))]
        : [],
      cognitiveProfile:
        specsInput.cognitiveProfile && typeof specsInput.cognitiveProfile === 'object'
          ? { ...specsInput.cognitiveProfile }
          : {},
      customAttributes:
        specsInput.customAttributes && typeof specsInput.customAttributes === 'object'
          ? { ...specsInput.customAttributes }
          : {},
    };

    const maxGen = get(db, 'SELECT COALESCE(MAX(generation), 0) AS g FROM composed_robot_genomes WHERE robot_id=?', robotId).g;
    const generation = maxGen + 1;
    const id = randomUUID();
    const ts = nowIso();
    const digest = canonicalDigest({
      robotId,
      generation,
      baseBlueprintId,
      parentGenomeIds,
      catalogGeneIds,
      customGeneIds,
      traits,
      specifications,
    });

    run(db, `UPDATE composed_robot_genomes SET status='SUPERSEDED' WHERE robot_id=? AND status='ACTIVE'`, robotId);

    const sealedSpecs = sealJsonField(specifications, {
      world: 'intelligence',
      domain: 'robot-genomes',
      rowId: id,
      field: 'specifications_json',
      env,
    });

    run(
      db,
      `INSERT INTO composed_robot_genomes (
        id, robot_id, generation, base_blueprint_id, parent_genome_ids_json,
        catalog_gene_ids_json, custom_gene_ids_json, traits_json, specifications_json,
        genome_digest, rationale, status, created_by, created_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,'ACTIVE',?,?)`,
      id,
      robotId,
      generation,
      baseBlueprintId,
      JSON.stringify(parentGenomeIds),
      JSON.stringify(catalogGeneIds),
      JSON.stringify(customGeneIds),
      JSON.stringify(traits),
      sealedSpecs,
      digest,
      input?.rationale ? cleanText(input.rationale, 'rationale', 1200) : null,
      actor.id,
      ts,
    );

    writeGenomeAudit(db, actor.id, generation === 1 ? 'GENOME_COMPOSED' : 'GENOME_UPGRADED', id, {
      robotId,
      generation,
      catalogGenes: catalogGeneIds.length,
      customGenes: customGeneIds.length,
      traits: traits.length,
      genomeDigest: digest,
    });

    return decodeGenomeRow(get(db, 'SELECT * FROM composed_robot_genomes WHERE id=?', id), env);
  });
}

/**
 * Cross-breeds / synthesizes a hybrid genome from 2 or more parent genomes + optional overrides.
 */
export function composeHybridGenome(db, input, actor, { env = process.env, darkForgeToken = null } = {}) {
  ensureCustomGenomeSchema(db);
  requireOwner(actor);
  const parentIds = Array.isArray(input?.parentGenomeIds) ? [...new Set(input.parentGenomeIds)] : [];
  if (parentIds.length < 2) {
    throw new DomainError('composeHybridGenome requires at least 2 parentGenomeIds', 400);
  }
  const parents = parentIds.map((pid) => {
    const row = get(db, 'SELECT * FROM composed_robot_genomes WHERE id=?', pid);
    if (!row) throw new DomainError(`Parent genome not found: ${pid}`, 404);
    return decodeGenomeRow(row, env);
  });

  const touchesDark =
    parents.some((p) => genomeHasDarkGene(db, p)) ||
    inputTouchesDarkGene(db, {
      customGeneIds: input?.extraCustomGeneIds,
      inlineCustomGenes: input?.inlineCustomGenes,
    });
  if (touchesDark && darkForgeToken !== DARK_FORGE_INTERNAL_TOKEN) {
    throw new DomainError(DARK_FORGE_ONLY_MESSAGE, 403);
  }

  const mergedCatalog = new Set(input?.extraCatalogGeneIds ?? []);
  const mergedCustom = new Set(input?.extraCustomGeneIds ?? []);
  const traitMap = new Map();
  const domainKeys = new Set();
  const engines = new Set();
  const languages = new Set();

  for (const p of parents) {
    p.catalogGeneIds.forEach((g) => mergedCatalog.add(g));
    p.customGeneIds.forEach((g) => mergedCustom.add(g));
    p.traits.forEach((t) => traitMap.set(t.key, t));
    (p.specifications?.domainKeys ?? []).forEach((d) => domainKeys.add(d));
    (p.specifications?.boundEngines ?? []).forEach((e) => engines.add(e));
    (p.specifications?.languages ?? []).forEach((l) => languages.add(l));
  }
  for (const override of normalizeTraits(input?.traitOverrides ?? [])) {
    traitMap.set(override.key, override);
  }

  return composeRobotGenome(
    db,
    {
      robotId: input.robotId,
      parentGenomeIds: parentIds,
      catalogGeneIds: [...mergedCatalog],
      customGeneIds: [...mergedCustom],
      inlineCustomGenes: input?.inlineCustomGenes ?? [],
      traits: [...traitMap.values()],
      specifications: {
        ...(input?.specifications ?? {}),
        domainKeys: [...new Set([...domainKeys, ...(input?.specifications?.domainKeys ?? [])])],
        boundEngines: [...new Set([...engines, ...(input?.specifications?.boundEngines ?? [])])],
        languages: [...new Set([...languages, ...(input?.specifications?.languages ?? [])])],
      },
      rationale: input?.rationale || `Hybrid genome synthesized from ${parentIds.length} parent genomes`,
    },
    actor,
    { env, darkForgeToken },
  );
}

/**
 * Upgrades an active robot's genome in-place to `generation + 1` (adding/removing genes or traits).
 */
export function upgradeRobotGenome(db, input, actor, { env = process.env, darkForgeToken = null } = {}) {
  ensureCustomGenomeSchema(db);
  requireOwner(actor);
  const current = getRobotGenome(db, input?.robotId, { env });
  if (!current) throw new DomainError('No active composed genome found for robot', 404);

  const removeList = Array.isArray(input?.removeGeneIds) ? input.removeGeneIds : [];
  const currentHasDark = genomeHasDarkGene(db, current);
  const addingDark = inputTouchesDarkGene(db, {
    customGeneIds: input?.addCustomGeneIds,
    inlineCustomGenes: input?.inlineCustomGenes,
  });
  const removingDarkGuard = removeList.some((gid) => isDarkGuardRecord(db, gid));

  if (currentHasDark && removingDarkGuard) {
    throw new DomainError(
      'Mandatory Dark containment guard genes cannot be removed from a Dark-Genome robot',
      403,
    );
  }
  if ((currentHasDark || addingDark) && darkForgeToken !== DARK_FORGE_INTERNAL_TOKEN) {
    throw new DomainError(DARK_FORGE_ONLY_MESSAGE, 403);
  }

  const removeSet = new Set(removeList);
  const catalogGeneIds = [
    ...new Set([
      ...current.catalogGeneIds.filter((g) => !removeSet.has(g)),
      ...(Array.isArray(input?.addCatalogGeneIds) ? input.addCatalogGeneIds : []),
    ]),
  ];
  const customGeneIds = [
    ...new Set([
      ...current.customGeneIds.filter((g) => !removeSet.has(g)),
      ...(Array.isArray(input?.addCustomGeneIds) ? input.addCustomGeneIds : []),
    ]),
  ];
  const traitMap = new Map(current.traits.map((t) => [t.key, t]));
  for (const t of normalizeTraits(input?.upsertTraits ?? [])) {
    traitMap.set(t.key, t);
  }

  return composeRobotGenome(
    db,
    {
      robotId: current.robotId,
      baseBlueprintId: current.baseBlueprintId,
      inheritBlueprintGenes: false,
      parentGenomeIds: [current.id],
      catalogGeneIds,
      customGeneIds,
      inlineCustomGenes: input?.inlineCustomGenes ?? [],
      traits: [...traitMap.values()],
      specifications: {
        ...current.specifications,
        ...(input?.specificationPatch ?? {}),
      },
      rationale: input?.rationale || `Generational upgrade to generation ${current.generation + 1}`,
    },
    actor,
    { env, darkForgeToken },
  );
}

/**
 * Crown-jewel ONE-STEP custom robot manufacturing:
 *   1. Creates durable robot identity in `factory_robots` (no blueprint cage!).
 *   2. Composes its custom Genome (any catalog genes + custom genes + traits + specs).
 *   3. Binds its individualized Dynamic Constitution at production time (RESTRICTED / DEPARTMENT_SCOPED / CAPPED_AUTONOMY / UNBOUNDED_SOVEREIGN / CUSTOM).
 *   4. Leaves robot in non-executable `REVIEW` state awaiting Academy study & explicit Owner launch.
 */
export function manufactureCustomRobot(db, input, actor, { env = process.env, darkForgeToken = null } = {}) {
  ensureRobotProductionEngineSchema(db);
  ensureCustomGenomeSchema(db);
  ensureRobotConstitutionSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.manufactureCustomRobot' });

  const touchesDark = inputTouchesDarkGene(db, {
    customGeneIds: input?.customGeneIds,
    inlineCustomGenes: input?.inlineCustomGenes,
  });
  if (touchesDark && darkForgeToken !== DARK_FORGE_INTERNAL_TOKEN) {
    throw new DomainError(DARK_FORGE_ONLY_MESSAGE, 403);
  }
  if (
    touchesDark &&
    String(input?.constitution?.policyTier || '').trim().toUpperCase() === 'UNBOUNDED_SOVEREIGN'
  ) {
    throw new DomainError(
      'UNBOUNDED_SOVEREIGN policy tier is strictly forbidden for robots carrying Dark-Robot genes',
      403,
    );
  }

  const name = cleanText(input?.name, 'name', 160);
  const world = cleanText(input?.world || 'intelligence', 'world', 70).toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid world identifier', 400);
  const team = cleanText(input?.team || 'Custom Sovereign Fleet', 'team', 120);
  const specialization = cleanText(
    input?.specialization || input?.specifications?.primarySpecialization || 'custom-specialist',
    'specialization',
    160,
  );
  const baseBlueprintId = input?.baseBlueprintId ? cleanText(input.baseBlueprintId, 'baseBlueprintId', 140) : null;
  if (baseBlueprintId && !CATALOG_BLUEPRINT_MAP.has(baseBlueprintId)) {
    throw new DomainError(`Unknown baseBlueprintId: ${baseBlueprintId}`, 404);
  }
  const mission = input?.mission ? cleanText(input.mission, 'mission', 1000) : null;

  return transact(db, () => {
    const robotId = randomUUID();
    const slug = `${slugifyCode(name, 'robot').slice(0, 60)}-${robotId.slice(0, 8)}`;
    const ts = nowIso();
    const storedBlueprint = baseBlueprintId || 'custom.sovereign.composed';

    run(
      db,
      `INSERT INTO factory_robots (
        id, slug, name, world, team, blueprint_id, specialization,
        intelligence, skill, experience, status, is_visible, notes, created_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,0,0,0,'REVIEW',1,?,?,?,?)`,
      robotId,
      slug,
      name,
      world,
      team,
      storedBlueprint,
      specialization,
      mission,
      actor.id,
      ts,
      ts,
    );

    const genome = composeRobotGenome(
      db,
      {
        robotId,
        baseBlueprintId,
        inheritBlueprintGenes: input?.inheritBlueprintGenes !== false,
        catalogGeneIds: input?.catalogGeneIds ?? [],
        customGeneIds: input?.customGeneIds ?? [],
        inlineCustomGenes: input?.inlineCustomGenes ?? [],
        traits: input?.traits ?? [],
        specifications: {
          ...(input?.specifications ?? {}),
          primarySpecialization: specialization,
          mission: mission ?? input?.specifications?.mission ?? null,
          domainKeys: input?.domainKeys ?? input?.specifications?.domainKeys ?? [],
          languages: input?.languages ?? input?.specifications?.languages ?? ['ar', 'en'],
          boundEngines: input?.boundEngines ?? input?.specifications?.boundEngines ?? [],
          boundTools: input?.boundTools ?? input?.specifications?.boundTools ?? [],
        },
        rationale: input?.rationale || 'Initial custom robot production genome',
      },
      actor,
      { env, darkForgeToken },
    );

    const constSpec = input?.constitution ?? {};
    const constitution = issueRobotConstitution(
      db,
      {
        robotId,
        policyTier: constSpec.policyTier || 'DEPARTMENT_SCOPED',
        title: constSpec.title || `دستور ${name}`,
        rules: constSpec.rules ?? {
          ...(constSpec.policyTier === 'DEPARTMENT_SCOPED' || !constSpec.policyTier
            ? { allowedWorlds: [world], allowedDepartments: [team, specialization] }
            : {}),
        },
        rationale: constSpec.rationale || 'Issued at custom robot production time',
      },
      actor,
      { env },
    );

    writeGenomeAudit(db, actor.id, 'CUSTOM_ROBOT_MANUFACTURED', robotId, {
      name,
      world,
      specialization,
      genomeId: genome.id,
      constitutionId: constitution.id,
      policyTier: constitution.policyTier,
    });

    return Object.freeze({
      robot: Object.freeze({
        id: robotId,
        slug,
        name,
        world,
        team,
        blueprintId: storedBlueprint,
        specialization,
        status: 'REVIEW',
        createdAt: ts,
      }),
      genome,
      constitution,
      activationState: 'PRODUCED_AWAITING_ACADEMY_AND_OWNER_LAUNCH',
      executable: false,
    });
  });
}

export function getRobotGenome(db, robotId, { env = process.env } = {}) {
  ensureCustomGenomeSchema(db);
  const row = get(db, `SELECT * FROM composed_robot_genomes WHERE robot_id=? AND status='ACTIVE'`, robotId);
  return decodeGenomeRow(row, env);
}

/**
 * One-step Hybrid Robot Manufacturing:
 * Synthesizes a brand-new child robot in `factory_robots` by cross-breeding 2 or more
 * parent robots (`parentRobotIds`) or parent genomes (`parentGenomeIds`), optionally
 * infusing extra custom/inline/catalog genes and behavioral trait overrides at `0.00 SAR`.
 */
export function manufactureHybridRobot(db, input, actor, { env = process.env } = {}) {
  ensureRobotProductionEngineSchema(db);
  ensureCustomGenomeSchema(db);
  ensureRobotConstitutionSchema(db);
  requireOwner(actor);
  assertSovereignSanitizedPayload(input, { context: 'factory.manufactureHybridRobot' });

  const resolvedParentGenomeIds = [];
  if (Array.isArray(input?.parentGenomeIds)) {
    for (const gid of input.parentGenomeIds) {
      if (typeof gid === 'string' && gid.trim()) resolvedParentGenomeIds.push(gid.trim());
    }
  }
  if (Array.isArray(input?.parentRobotIds)) {
    for (const rid of input.parentRobotIds) {
      if (typeof rid !== 'string' || !rid.trim()) continue;
      const gRow = get(
        db,
        `SELECT id FROM composed_robot_genomes WHERE robot_id=? AND status='ACTIVE'`,
        rid.trim(),
      );
      if (!gRow) {
        throw new DomainError(`Parent robot '${rid}' has no active composed genome`, 404);
      }
      resolvedParentGenomeIds.push(gRow.id);
    }
  }
  const uniqueParentGenomeIds = [...new Set(resolvedParentGenomeIds)];
  if (uniqueParentGenomeIds.length < 2) {
    throw new DomainError(
      'manufactureHybridRobot requires at least 2 distinct parent robots or parent genomes',
      400,
    );
  }

  const name = cleanText(input?.name, 'name', 160);
  const world = cleanText(input?.world || 'intelligence', 'world', 70).toLowerCase();
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid world identifier', 400);
  const team = cleanText(input?.team || 'Hybrid Sovereign Fleet', 'team', 120);
  const specialization = cleanText(
    input?.specialization || 'hybrid-multi-domain-specialist',
    'specialization',
    160,
  );
  const mission = input?.mission ? cleanText(input.mission, 'mission', 1000) : null;

  return transact(db, () => {
    const robotId = randomUUID();
    const slug = `${slugifyCode(name, 'hybrid').slice(0, 60)}-${robotId.slice(0, 8)}`;
    const ts = nowIso();

    run(
      db,
      `INSERT INTO factory_robots (
        id, slug, name, world, team, blueprint_id, specialization,
        intelligence, skill, experience, status, is_visible, notes, created_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,'custom.sovereign.hybrid',?,0,0,0,'REVIEW',1,?,?,?,?)`,
      robotId,
      slug,
      name,
      world,
      team,
      specialization,
      mission,
      actor.id,
      ts,
      ts,
    );

    const genome = composeHybridGenome(
      db,
      {
        robotId,
        parentGenomeIds: uniqueParentGenomeIds,
        extraCatalogGeneIds: input?.extraCatalogGeneIds ?? [],
        extraCustomGeneIds: input?.extraCustomGeneIds ?? [],
        inlineCustomGenes: input?.inlineCustomGenes ?? [],
        traitOverrides: input?.traitOverrides ?? [],
        specifications: {
          ...(input?.specifications ?? {}),
          primarySpecialization: specialization,
          mission,
        },
        rationale:
          input?.rationale ||
          `Hybrid child robot synthesized from ${uniqueParentGenomeIds.length} parent genomes`,
      },
      actor,
      { env },
    );

    const constSpec = input?.constitution ?? {};
    const policyTier = constSpec.policyTier || 'DEPARTMENT_SCOPED';
    const constitution = issueRobotConstitution(
      db,
      {
        robotId,
        policyTier,
        title: constSpec.title || `دستور الهجين السيادي ${name}`,
        rules: constSpec.rules ?? {
          ...(policyTier === 'DEPARTMENT_SCOPED'
            ? { allowedWorlds: [world], allowedDepartments: [team, specialization] }
            : {}),
          limits: {
            maxDailyBudgetSar: '0.00',
            maxSingleActionCostSar: '0.00',
            requireOwnerApprovalAboveSar: '0.00',
          },
        },
        rationale: constSpec.rationale || 'Issued at hybrid robot production time',
      },
      actor,
      { env },
    );

    writeGenomeAudit(db, actor.id, 'HYBRID_ROBOT_MANUFACTURED', robotId, {
      name,
      world,
      specialization,
      parentGenomeIds: uniqueParentGenomeIds,
      genomeId: genome.id,
      constitutionId: constitution.id,
    });

    return Object.freeze({
      robot: Object.freeze({
        id: robotId,
        slug,
        name,
        world,
        team,
        blueprintId: 'custom.sovereign.hybrid',
        specialization,
        status: 'REVIEW',
        createdAt: ts,
      }),
      genome,
      constitution,
      parentGenomeIds: uniqueParentGenomeIds,
      productionCostSar: '0.00',
      activationState: 'PRODUCED_AWAITING_ACADEMY_AND_OWNER_LAUNCH',
      executable: false,
    });
  });
}

export function listComposedRobots(db, { limit = 100 } = {}) {
  ensureRobotProductionEngineSchema(db);
  ensureCustomGenomeSchema(db);
  const max = Math.max(1, Math.min(500, Number(limit) || 100));
  const rows = all(
    db,
    `SELECT r.id, r.slug, r.name, r.world, r.team, r.blueprint_id, r.specialization, r.status, r.created_at,
            g.id AS genome_id, g.generation, g.catalog_gene_ids_json, g.custom_gene_ids_json,
            g.traits_json, g.parent_genome_ids_json, g.genome_digest
     FROM composed_robot_genomes g
     JOIN factory_robots r ON r.id = g.robot_id
     WHERE g.status = 'ACTIVE'
     ORDER BY r.created_at DESC
     LIMIT ?`,
    max,
  );
  return rows.map((r) => {
    const catIds = JSON.parse(r.catalog_gene_ids_json || '[]');
    const custIds = JSON.parse(r.custom_gene_ids_json || '[]');
    const traits = JSON.parse(r.traits_json || '[]');
    const parents = JSON.parse(r.parent_genome_ids_json || '[]');
    return Object.freeze({
      id: r.id,
      slug: r.slug,
      name: r.name,
      world: r.world,
      team: r.team,
      blueprintId: r.blueprint_id,
      specialization: r.specialization,
      status: r.status,
      genomeId: r.genome_id,
      generation: r.generation,
      catalogGeneIds: catIds,
      customGeneIds: custIds,
      totalGenesCount: catIds.length + custIds.length,
      traitsCount: traits.length,
      parentGenomeIds: parents,
      isHybrid: parents.length >= 2 || r.blueprint_id === 'custom.sovereign.hybrid',
      genomeDigest: r.genome_digest,
      createdAt: r.created_at,
    });
  });
}

export function getCustomGenomeSummary(db) {
  ensureCustomGenomeSchema(db);
  return Object.freeze({
    catalogGenePoolSize: CATALOG.genes.length,
    catalogBlueprintPoolSize: CATALOG.robots.length,
    activeCustomGenes: get(db, `SELECT COUNT(*) AS n FROM custom_gene_definitions WHERE status='ACTIVE'`).n,
    activeComposedGenomes: get(db, `SELECT COUNT(*) AS n FROM composed_robot_genomes WHERE status='ACTIVE'`).n,
    totalGenomeGenerations: get(db, `SELECT COUNT(*) AS n FROM composed_robot_genomes`).n,
  });
}
