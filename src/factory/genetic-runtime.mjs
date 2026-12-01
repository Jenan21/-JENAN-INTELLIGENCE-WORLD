/**
 * JENAN PRO / Intelligence World: private deterministic gene-to-capability pilot.
 *
 * Catalog entries labeled SPEC_ONLY remain specifications. This module maps only
 * individually reviewed catalog gene IDs to a fixed, auditable set of LOCAL
 * deterministic skills; it does not execute unknown genetic instructions, launch
 * autonomous workers, invoke any AI provider, or grant production access.
 *
 * Entry points are internal server functions; caller identity MUST be verified
 * by a trusted application layer before supplying `actor`.
 */
import { createHash, randomUUID } from 'node:crypto';
import { LOCAL_CERTIFICATION_CASES, GENETIC_CERTIFICATION_SUITE_VERSION } from './genetic-certification-suite.mjs';

export class GeneticRuntimeError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.name = 'GeneticRuntimeError';
    this.code = code;
    this.status = status;
  }
}

const SKILLS = Object.freeze(['TEXT_METRICS', 'KEYWORD_MATCH', 'STRUCTURED_FIELD_CHECK']);
const now = () => new Date().toISOString();
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const query = (db, sql, ...args) => db.prepare(sql).get(...args);
const list = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
function transact(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function text(v, key, max = 160) {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new GeneticRuntimeError('INVALID_' + key.toUpperCase());
  return v.trim();
}
function person(actor, roles) {
  if (!isObject(actor) || !roles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new GeneticRuntimeError('UNAUTHORIZED_ACTOR', 403);
  }
  return actor.id.trim();
}
function jsonArray(input, key, max = 60) {
  if (!Array.isArray(input) || input.length < 1 || input.length > max || input.some(v => typeof v !== 'string' || !v.trim() || v.length > 160)) {
    throw new GeneticRuntimeError('INVALID_' + key.toUpperCase());
  }
  const unique = [...new Set(input.map(v => v.trim()))];
  if (unique.length !== input.length) throw new GeneticRuntimeError('DUPLICATE_' + key.toUpperCase(), 409);
  return unique;
}
function audit(db, actor, action, entity, detail = {}) {
  run(db, 'INSERT INTO genetic_runtime_audit VALUES(?,?,?,?,?,?)', randomUUID(), actor.id, action, entity, JSON.stringify(detail), now());
}
export function ensureGeneticRuntimeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS genetic_skill_bindings (
      gene_id TEXT PRIMARY KEY,
      skill TEXT NOT NULL CHECK(skill IN ('TEXT_METRICS','KEYWORD_MATCH','STRUCTURED_FIELD_CHECK')),
      evidence TEXT NOT NULL, proposed_by TEXT NOT NULL,
      review_state TEXT NOT NULL CHECK(review_state IN ('PENDING','VERIFIED','REJECTED')),
      reviewed_by TEXT, review_evidence TEXT, created_at TEXT NOT NULL, reviewed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS genetic_pilot_candidates (
      id TEXT PRIMARY KEY, blueprint_id TEXT NOT NULL, world TEXT NOT NULL,
      specialization TEXT NOT NULL, scope TEXT NOT NULL,
      manifest_json TEXT NOT NULL, manifest_digest TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('COMPILED_SANDBOX_ONLY','PILOT_ELIGIBLE_NOT_ACTIVATED','REJECTED')),
      academy_profile_id TEXT UNIQUE,
      created_by TEXT NOT NULL, reviewed_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS genetic_pilot_experiments (
      id TEXT PRIMARY KEY, candidate_id TEXT NOT NULL, skill TEXT NOT NULL,
      case_id TEXT NOT NULL, input_digest TEXT NOT NULL, output_digest TEXT NOT NULL,
      passed INTEGER NOT NULL CHECK(passed IN (0,1)),
      executed_by TEXT NOT NULL, created_at TEXT NOT NULL,
      FOREIGN KEY(candidate_id) REFERENCES genetic_pilot_candidates(id)
    );
    CREATE INDEX IF NOT EXISTS idx_genetic_pilot_experiments ON genetic_pilot_experiments(candidate_id,skill,created_at);
    CREATE TABLE IF NOT EXISTS genetic_pilot_certification_cases (
      candidate_id TEXT NOT NULL, skill TEXT NOT NULL,
      suite_version TEXT NOT NULL, suite_digest TEXT NOT NULL,
      case_id TEXT NOT NULL, case_digest TEXT NOT NULL,
      expected_digest TEXT NOT NULL, actual_digest TEXT NOT NULL,
      passed INTEGER NOT NULL CHECK(passed IN (0,1)),
      evaluated_by TEXT NOT NULL, evaluated_at TEXT NOT NULL,
      PRIMARY KEY(candidate_id,skill,suite_version,case_id),
      FOREIGN KEY(candidate_id) REFERENCES genetic_pilot_candidates(id)
    );
    CREATE INDEX IF NOT EXISTS idx_genetic_pilot_suite ON genetic_pilot_certification_cases(candidate_id,skill,passed);
    CREATE TABLE IF NOT EXISTS genetic_runtime_audit (
      id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL,
      entity_id TEXT NOT NULL, metadata TEXT NOT NULL, created_at TEXT NOT NULL
    );
  `);
}

const WORDS = /[\p{L}\p{M}\p{N}]+/gu;
const MAX_TEXT_LENGTH = 3000;
function verifyText(input) {
  if (!isObject(input) || typeof input.text !== 'string' || input.text.length > MAX_TEXT_LENGTH) {
    throw new GeneticRuntimeError('INVALID_SANDBOX_TEXT');
  }
  return input.text;
}
/** Local, deterministic skills with zero external side effects. */
export function executeLocalPilotSkill(skill, input) {
  if (!SKILLS.includes(skill)) throw new GeneticRuntimeError('UNKNOWN_LOCAL_SKILL', 404);
  if (skill === 'TEXT_METRICS') {
    const source = verifyText(input);
    return { characters: [...source].length, tokens: (source.match(WORDS) ?? []).length, nonempty: source.trim().length > 0 };
  }
  if (skill === 'KEYWORD_MATCH') {
    const source = verifyText(input).toLocaleLowerCase('und');
    const words = jsonArray(input.keywords, 'keywords', 12).map(word => word.toLocaleLowerCase('und'));
    return { matches: words.filter(word => source.includes(word)).sort(), total: words.filter(word => source.includes(word)).length };
  }
  const payload = input?.record;
  if (!isObject(payload) || Object.keys(payload).length > 30) throw new GeneticRuntimeError('INVALID_SANDBOX_RECORD');
  const fields = jsonArray(input.requiredFields, 'required_fields', 16);
  if (fields.some(field => !/^[a-zA-Z][\w-]{0,63}$/.test(field))) throw new GeneticRuntimeError('INVALID_FIELD_NAME');
  const missing = fields.filter(field => !Object.hasOwn(payload, field)).sort();
  return { valid: missing.length === 0, missing };
}

/** No catalog entry is interpreted as runnable code; explicit mappings are mandatory. */
export function createGeneticPilotFactory(catalog) {
  if (!isObject(catalog) || !Array.isArray(catalog.genes) || !Array.isArray(catalog.robots)) {
    throw new GeneticRuntimeError('INVALID_CATALOG');
  }
  const genes = new Map(catalog.genes.map(g => [g.id, g]));
  const blueprints = new Map(catalog.robots.map(r => [r.id, r]));
  function checkGene(geneId) {
    const gene = genes.get(geneId);
    const nonExecutableSpec =
      gene &&
      gene.status === 'SPEC_ONLY' &&
      gene.execution_permissions_granted !== true &&
      (gene.execution_permissions_granted === false ||
        (gene.execution === 'NOT_IMPLEMENTED' && gene.operational_access === 'REQUIRES_SEPARATE_APPROVAL'));
    if (!nonExecutableSpec) {
      throw new GeneticRuntimeError('GENE_NOT_A_VERIFIABLE_SPEC', 403);
    }
    return gene;
  }
  function candidate(db, id) {
    const found = query(db, 'SELECT * FROM genetic_pilot_candidates WHERE id=?', text(id, 'candidate_id'));
    if (!found) throw new GeneticRuntimeError('CANDIDATE_NOT_FOUND', 404);
    const manifest = JSON.parse(found.manifest_json);
    if (sha(manifest) !== found.manifest_digest) throw new GeneticRuntimeError('MANIFEST_INTEGRITY_FAILURE', 409);
    return { row: found, manifest };
  }

  function proposeGeneSkill(db, input, actor) {
    person(actor, ['SUPER_ADMIN']);
    const geneId = text(input?.geneId, 'gene_id');
    checkGene(geneId);
    const skill = text(input?.skill, 'skill');
    if (!SKILLS.includes(skill)) throw new GeneticRuntimeError('SKILL_NOT_ALLOWLISTED', 403);
    const evidence = text(input?.evidenceReference, 'evidence_reference', 1000);
    return transact(db, () => {
      if (query(db, 'SELECT gene_id FROM genetic_skill_bindings WHERE gene_id=?', geneId)) {
        throw new GeneticRuntimeError('BINDING_ALREADY_EXISTS', 409);
      }
      run(db, 'INSERT INTO genetic_skill_bindings VALUES(?,?,?,?,?,?,?,?,?)', geneId, skill, evidence, actor.id, 'PENDING', null, null, now(), null);
      audit(db, actor, 'gene.binding.proposed', geneId, {skill});
      return {geneId, skill, state:'PENDING', executable:false};
    });
  }

  function reviewGeneSkill(db, geneId, input, actor) {
    person(actor, ['ACADEMY_REVIEWER', 'KNOWLEDGE_REVIEWER']);
    checkGene(text(geneId, 'gene_id'));
    if (typeof input?.approve !== 'boolean') throw new GeneticRuntimeError('INVALID_REVIEW_DECISION');
    const evidence = text(input.evidenceReference, 'evidence_reference', 1000);
    return transact(db, () => {
      const binding = query(db, 'SELECT * FROM genetic_skill_bindings WHERE gene_id=?', geneId);
      if (!binding) throw new GeneticRuntimeError('BINDING_NOT_FOUND', 404);
      if (binding.review_state !== 'PENDING') throw new GeneticRuntimeError('ALREADY_REVIEWED', 409);
      if (binding.proposed_by === actor.id) throw new GeneticRuntimeError('INDEPENDENT_REVIEW_REQUIRED', 403);
      const state = input.approve ? 'VERIFIED' : 'REJECTED';
      run(db, 'UPDATE genetic_skill_bindings SET review_state=?,reviewed_by=?,review_evidence=?,reviewed_at=? WHERE gene_id=?',
        state, actor.id, evidence, now(), geneId);
      audit(db, actor, 'gene.binding.reviewed', geneId, {state});
      return {geneId, state, skill:binding.skill, executable:false};
    });
  }

  /** Emergency revocation immediately prevents new compilation and sandbox runs. */
  function revokeGeneSkill(db, geneId, reason, actor) {
    person(actor, ['SUPER_ADMIN']);
    checkGene(text(geneId, 'gene_id'));
    text(reason, 'reason', 500);
    return transact(db, () => {
      const binding = query(db, 'SELECT * FROM genetic_skill_bindings WHERE gene_id=?', geneId);
      if (!binding) throw new GeneticRuntimeError('BINDING_NOT_FOUND', 404);
      if (binding.review_state !== 'VERIFIED') throw new GeneticRuntimeError('BINDING_NOT_ACTIVE', 409);
      run(db, 'UPDATE genetic_skill_bindings SET review_state=?,review_evidence=?,reviewed_at=? WHERE gene_id=?',
        'REJECTED', 'revoked: ' + reason, now(), geneId);
      audit(db, actor, 'gene.binding.revoked', geneId, {reason});
      return {geneId, state:'REJECTED', executable:false};
    });
  }

  function verifyCurrentBindings(db, manifest) {
    for (const cap of manifest.capabilities) {
      const binding = query(db, 'SELECT * FROM genetic_skill_bindings WHERE gene_id=?',cap.geneId);
      if (!binding || binding.review_state !== 'VERIFIED' || binding.skill !== cap.skill ||
          binding.reviewed_by !== cap.reviewerId || binding.review_evidence !== cap.reviewEvidence) {
        throw new GeneticRuntimeError('GENE_CAPABILITY_REVOKED', 403);
      }
    }
  }

  function compilePilotCandidate(db, input, actor) {
    person(actor, ['SUPER_ADMIN']);
    const blueprintId = text(input?.blueprintId, 'blueprint_id');
    const blueprint = blueprints.get(blueprintId);
    if (!blueprint || !Array.isArray(blueprint.genes)) throw new GeneticRuntimeError('BLUEPRINT_NOT_FOUND', 404);
    const world = text(input?.world, 'world', 70);
    if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new GeneticRuntimeError('INVALID_WORLD');
    const specialization = text(input?.specialization, 'specialization', 160);
    const selected = jsonArray(input?.geneIds, 'gene_ids');
    if (!selected.every(g => blueprint.genes.includes(g))) throw new GeneticRuntimeError('GENE_OUTSIDE_BLUEPRINT', 403);
    selected.forEach(checkGene);
    return transact(db, () => {
      const capabilities = selected.map(geneId => {
        const b = query(db, 'SELECT * FROM genetic_skill_bindings WHERE gene_id=? AND review_state=?', geneId, 'VERIFIED');
        if (!b || !b.reviewed_by || b.reviewed_by === b.proposed_by) {
          throw new GeneticRuntimeError('UNVERIFIED_GENE_CAPABILITY', 403);
        }
        return {geneId, skill:b.skill, reviewerId:b.reviewed_by, reviewEvidence:b.review_evidence};
      });
      const scope = selected.length === blueprint.genes.length && selected.every(id => blueprint.genes.includes(id))
        ? 'ALL_BLUEPRINT_SPECS_MAPPED_TO_LOCAL_SKILLS' : 'LIMITED_BLUEPRINT_SUBSET';
      const manifest = {version:1, blueprintId, world, specialization, scope,
        capabilities, executionMode:'LOCAL_DETERMINISTIC_SANDBOX_ONLY',
        modelCallsEnabled:false, externalToolsEnabled:false, productionAccess:false};
      const id = randomUUID(), at = now();
      run(db, 'INSERT INTO genetic_pilot_candidates VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id, blueprintId, world, specialization, scope, JSON.stringify(manifest),sha(manifest),
        'COMPILED_SANDBOX_ONLY', null, actor.id, null, at, at);
      audit(db, actor, 'genetic.pilot.compiled', id, {blueprintId, geneCount:selected.length, scope});
      return {id, scope, capabilities, state:'COMPILED_SANDBOX_ONLY',
        sandboxExecutable:true, liveAIExecutable:false, productionActivated:false};
    });
  }

  function runSandboxExperiment(db, candidateId, input, actor) {
    person(actor, ['SUPER_ADMIN','ACADEMY_EVALUATOR']);
    const caseId = text(input?.caseId, 'case_id', 150);
    const requestedSkill = text(input?.skill, 'skill');
    const {row,manifest} = candidate(db, candidateId);
    if (row.state !== 'COMPILED_SANDBOX_ONLY') throw new GeneticRuntimeError('SANDBOX_STAGE_CLOSED', 409);
    if (!manifest.capabilities.some(c => c.skill === requestedSkill)) throw new GeneticRuntimeError('SKILL_NOT_IN_CANDIDATE', 403);
    if (!isObject(input?.payload)) throw new GeneticRuntimeError('INVALID_SANDBOX_INPUT');
    const serialized = JSON.stringify(input.payload);
    if (serialized.length > 12_000) throw new GeneticRuntimeError('SANDBOX_INPUT_TOO_LARGE');
    const output = executeLocalPilotSkill(requestedSkill, input.payload);
    const passed = input.expectedOutput !== undefined && JSON.stringify(output) === JSON.stringify(input.expectedOutput);
    const at = now(), id = randomUUID();
    return transact(db, () => {
      // Cross-check status after BEGIN IMMEDIATE, to avoid qualifying a stale candidate.
      verifyCurrentBindings(db, manifest);
      const current = query(db, 'SELECT state FROM genetic_pilot_candidates WHERE id=?',candidateId);
      if (current.state !== 'COMPILED_SANDBOX_ONLY') throw new GeneticRuntimeError('SANDBOX_STAGE_CLOSED',409);
      run(db, 'INSERT INTO genetic_pilot_experiments VALUES(?,?,?,?,?,?,?,?,?)',
        id, candidateId, requestedSkill, caseId, sha(input.payload), sha(output), passed?1:0,actor.id,at);
      audit(db, actor, 'genetic.sandbox.executed', id, {candidateId,skill:requestedSkill,passed,caseId});
      return {id, candidateId, skill:requestedSkill, output, passed,
        execution:'LOCAL_DETERMINISTIC', externalModelCalls:0, networkCalls:0};
    });
  }

  /**
   * Run a fixed, reviewed test suite, separate from experiments with caller-supplied
   * expected outputs. Only a trusted evaluator may contribute qualification evidence.
   * The suite is versioned and immutable at runtime. Never stores raw input text.
   */
  function runCertificationSuite(db, candidateId, skill, actor) {
    person(actor, ['ACADEMY_EVALUATOR']);
    const requestedSkill = text(skill, 'skill');
    const cases = LOCAL_CERTIFICATION_CASES[requestedSkill];
    if (!cases || !Array.isArray(cases) || cases.length < 3) {
      throw new GeneticRuntimeError('UNKNOWN_CERTIFICATION_SUITE', 404);
    }
    return transact(db, () => {
      const {row,manifest} = candidate(db, candidateId);
      if (row.state !== 'COMPILED_SANDBOX_ONLY') throw new GeneticRuntimeError('SANDBOX_STAGE_CLOSED',409);
      verifyCurrentBindings(db, manifest);
      if (!manifest.capabilities.some(cap => cap.skill === requestedSkill)) {
        throw new GeneticRuntimeError('SKILL_NOT_IN_CANDIDATE',403);
      }
      const version = GENETIC_CERTIFICATION_SUITE_VERSION;
      const suiteDigest = sha({version,skill:requestedSkill,cases});
      const previous = query(db, 'SELECT case_id FROM genetic_pilot_certification_cases WHERE candidate_id=? AND skill=? AND suite_version=? LIMIT 1',
        candidateId, requestedSkill, version);
      if (previous) throw new GeneticRuntimeError('SUITE_ALREADY_RECORDED',409);
      let passedCount = 0;
      for (const vector of cases) {
        const actual = executeLocalPilotSkill(requestedSkill, vector.input);
        const expectedDigest=sha(vector.expected), actualDigest=sha(actual);
        const passed=expectedDigest === actualDigest;
        if (passed) passedCount++;
        run(db, `INSERT INTO genetic_pilot_certification_cases
          (candidate_id,skill,suite_version,suite_digest,case_id,case_digest,expected_digest,actual_digest,passed,evaluated_by,evaluated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
          candidateId, requestedSkill, version, suiteDigest,
          vector.caseId, sha(vector), expectedDigest, actualDigest, passed?1:0, actor.id, now());
      }
      audit(db,actor,'genetic.certification.suite',candidateId,{skill:requestedSkill,version,total:cases.length,passed:passedCount});
      return {candidateId,skill:requestedSkill,version,total:cases.length,passed:passedCount,
        allPassed:passedCount === cases.length, externalModelCalls:0,productionAccess:false};
    });
  }

  function validateCertificationSuiteEvidence(db, candidateId, capabilities, approverId) {
    const skills=[...new Set(capabilities.map(cap=>cap.skill))];
    for (const skill of skills) {
      const cases = LOCAL_CERTIFICATION_CASES[skill];
      if (!cases || cases.length < 3) throw new GeneticRuntimeError('CERTIFICATION_SUITE_NOT_FOUND',409);
      const suiteDigest=sha({version:GENETIC_CERTIFICATION_SUITE_VERSION,skill,cases});
      const records=list(db, `SELECT * FROM genetic_pilot_certification_cases
        WHERE candidate_id=? AND skill=? AND suite_version=?`,
        candidateId,skill,GENETIC_CERTIFICATION_SUITE_VERSION);
      if (records.length!==cases.length) throw new GeneticRuntimeError('CERTIFICATION_SUITE_REQUIRED',409);
      for (const vector of cases) {
        const item=records.find(record=>record.case_id===vector.caseId);
        if (!item || !item.passed || item.suite_digest!==suiteDigest ||
            item.case_digest!==sha(vector) || item.expected_digest!==sha(vector.expected) ||
            item.actual_digest!==sha(vector.expected) || item.evaluated_by===approverId) {
          throw new GeneticRuntimeError('CERTIFICATION_SUITE_INVALID',409);
        }
      }
      if (new Set(records.map(item=>item.evaluated_by)).size!==1) {
        throw new GeneticRuntimeError('CERTIFICATION_SUITE_INVALID',409);
      }
    }
  }

  /** Read-only readiness check; never starts a robot or grants permissions. */
  function inspectPilotReadiness(db, candidateId, actor) {
    person(actor, ['SUPER_ADMIN']);
    const {row,manifest}=candidate(db,candidateId);
    verifyCurrentBindings(db,manifest);
    if (row.state!=='PILOT_ELIGIBLE_NOT_ACTIVATED' || !row.academy_profile_id) {
      throw new GeneticRuntimeError('CANDIDATE_NOT_QUALIFIED',409);
    }
    const p=query(db,'SELECT * FROM academy_profiles WHERE id=?',row.academy_profile_id);
    const c=query(db,'SELECT * FROM academy_certifications WHERE profile_id=?',row.academy_profile_id);
    if (!p || p.status!=='CERTIFIED' || !c || c.status!=='CERTIFIED' || c.expires_at<=now()) {
      throw new GeneticRuntimeError('ACADEMY_CERTIFICATION_REQUIRED',403);
    }
    if (p.blueprint_id!==row.blueprint_id || p.world!==row.world || p.specialization!==row.specialization) {
      throw new GeneticRuntimeError('ACADEMY_PROFILE_SCOPE_MISMATCH',403);
    }
    validateCertificationSuiteEvidence(db,row.id,manifest.capabilities,row.reviewed_by);
    return {candidateId:row.id, blueprintId:row.blueprint_id, world:row.world,
      specialization:row.specialization, skills:[...new Set(manifest.capabilities.map(c=>c.skill))],
      certifiedUntil:c.expires_at, state:row.state, usableInProduction:false,
      modelCallsEnabled:false, externalToolsEnabled:false};
  }

  function qualifyCandidateWithAcademy(db, candidateId, input, actor) {
    person(actor, ['SUPER_ADMIN']);
    const profileId = text(input?.academyProfileId, 'academy_profile_id');
    return transact(db, () => {
      const {row,manifest} = candidate(db,candidateId);
      verifyCurrentBindings(db, manifest);
      if (row.state !== 'COMPILED_SANDBOX_ONLY') throw new GeneticRuntimeError('CANDIDATE_STAGE_CLOSED',409);
      const profile = query(db, 'SELECT * FROM academy_profiles WHERE id=?', profileId);
      const certificate = query(db, 'SELECT * FROM academy_certifications WHERE profile_id=?', profileId);
      if (!profile || profile.status !== 'CERTIFIED' || !certificate || certificate.status !== 'CERTIFIED' || certificate.expires_at <= now()) {
        throw new GeneticRuntimeError('ACADEMY_CERTIFICATION_REQUIRED',403);
      }
      if (profile.blueprint_id !== row.blueprint_id || profile.world !== row.world || profile.specialization !== row.specialization) {
        throw new GeneticRuntimeError('ACADEMY_PROFILE_SCOPE_MISMATCH',403);
      }
      if (certificate.reviewer_id === actor.id) throw new GeneticRuntimeError('INDEPENDENT_CERTIFICATION_REQUIRED',403);
      // Arbitrary caller-supplied expectedOutput is NOT trusted qualification evidence.
      validateCertificationSuiteEvidence(db,candidateId,manifest.capabilities,actor.id);
      run(db,'UPDATE genetic_pilot_candidates SET state=?,academy_profile_id=?,reviewed_by=?,updated_at=? WHERE id=?',
        'PILOT_ELIGIBLE_NOT_ACTIVATED',profileId,actor.id,now(),candidateId);
      audit(db,actor,'genetic.pilot.qualified_not_activated',candidateId,{profileId,certificateId:certificate.id});
      return {candidateId, state:'PILOT_ELIGIBLE_NOT_ACTIVATED', certificateId:certificate.id,
        productionActivated:false, modelCallsEnabled:false, autoTasksStarted:0};
    });
  }

  function pilotSnapshot(db,actor) {
    person(actor,['SUPER_ADMIN']);
    const states = list(db,'SELECT state,COUNT(*) AS n FROM genetic_pilot_candidates GROUP BY state');
    return {catalogGeneSpecifications:catalog.genes.length, catalogBlueprints:catalog.robots.length,
      reviewedLocalBindings:query(db,"SELECT COUNT(*) AS n FROM genetic_skill_bindings WHERE review_state='VERIFIED'").n,
      candidateStates:states, sandboxExecutions:query(db,'SELECT COUNT(*) AS n FROM genetic_pilot_experiments').n,
      externalModelCalls:0, productionRobotsCreated:0};
  }
  return Object.freeze({proposeGeneSkill,reviewGeneSkill,revokeGeneSkill,compilePilotCandidate,
    runSandboxExperiment,runCertificationSuite,qualifyCandidateWithAcademy,
    inspectPilotReadiness,pilotSnapshot});
}
