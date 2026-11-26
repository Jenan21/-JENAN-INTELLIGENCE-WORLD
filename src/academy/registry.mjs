/**
 * Central academy persistence for Intelligence World.
 * Adapted from Business World: lib/academy/academy-engine.ts,
 * services/academy/workforce-service.ts and queue-service.ts.
 *
 * Internal only: no public HTTP endpoint, model calls, robot execution or payments.
 * The existing Business World PostgreSQL records are NOT imported by this module.
 */
import { randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import { deriveLevel, statusAfterRemedial } from './assessment-policy.mjs';
import { evaluateCertificationRequirements } from './certification-policy.mjs';

const BLUEPRINTS = new Set(CATALOG.robots.map(item => item.id));
const TYPES = ['THEORY', 'PRACTICAL', 'BLIND', 'REAL_WORLD'];
const examStage = { THEORY: 'THEORY_EXAM', PRACTICAL: 'PRACTICAL_EXAM', BLIND: 'BLIND_CHALLENGE', REAL_WORLD: 'REAL_WORLD_EXAM' };
const nextStage = { THEORY: 'LAB', PRACTICAL: 'BLIND_CHALLENGE', BLIND: 'CERTIFICATION_REVIEW', REAL_WORLD: 'CERTIFICATION_REVIEW' };
const text = (v, key, max=200) => {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw new DomainError('Invalid ' + key);
  return v.trim();
};
const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const time = () => new Date().toISOString();
let regSpSeq = 0;
const transact = (db, fn) => {
  const sp = `sp_acreg_${++regSpSeq}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const result = fn();
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return result;
  } catch (err) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw err;
  }
};
function requireRole(actor, roles) {
  if (!actor || !roles.includes(actor.role) || !actor.id || typeof actor.id !== 'string')
    throw new DomainError('Academy authorization required', 403);
}
function audit(db, actor, event, profileId, metadata={}) {
  run(db, 'INSERT INTO academy_audit(id,actor_id,event,entity_id,metadata,at) VALUES(?,?,?,?,?,?)',
    randomUUID(), actor.id, event, profileId, JSON.stringify(metadata), time());
}
function profile(db, profileId) {
  const item = get(db, 'SELECT * FROM academy_profiles WHERE id=?', profileId);
  if (!item) throw new DomainError('Academy candidate not found', 404);
  return item;
}
function program(db, programId) {
  const item = get(db, 'SELECT * FROM academy_programs WHERE id=?', programId);
  if (!item) throw new DomainError('Academy program not found', 404);
  return item;
}

export function ensureAcademySchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_programs(
      id TEXT PRIMARY KEY, title TEXT NOT NULL, specialization TEXT NOT NULL,
      required_exams TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_profiles(
      id TEXT PRIMARY KEY, blueprint_id TEXT NOT NULL, world TEXT NOT NULL,
      specialization TEXT NOT NULL, mission TEXT, program_id TEXT NOT NULL,
      status TEXT NOT NULL, theory_score INTEGER NOT NULL DEFAULT 0,
      practical_score INTEGER NOT NULL DEFAULT 0, blind_score INTEGER NOT NULL DEFAULT 0,
      real_world_score INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL, FOREIGN KEY(program_id) REFERENCES academy_programs(id)
    );
    CREATE INDEX IF NOT EXISTS idx_academy_program_profiles ON academy_profiles(program_id,status);
    CREATE TABLE IF NOT EXISTS academy_exam_definitions(
      program_id TEXT NOT NULL, assessment_type TEXT NOT NULL,
      passing_score INTEGER NOT NULL CHECK(passing_score BETWEEN 0 AND 100),
      max_attempts INTEGER NOT NULL CHECK(max_attempts BETWEEN 1 AND 20),
      critical INTEGER NOT NULL CHECK(critical IN (0,1)),
      PRIMARY KEY(program_id,assessment_type),
      FOREIGN KEY(program_id) REFERENCES academy_programs(id)
    );
    CREATE TABLE IF NOT EXISTS academy_exam_attempts(
      id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, assessment_type TEXT NOT NULL,
      attempt_no INTEGER NOT NULL, score INTEGER NOT NULL, outcome TEXT NOT NULL,
      evaluator_id TEXT NOT NULL, evidence TEXT NOT NULL, recorded_at TEXT NOT NULL,
      UNIQUE(profile_id,assessment_type,attempt_no),
      FOREIGN KEY(profile_id) REFERENCES academy_profiles(id)
    );
    CREATE TABLE IF NOT EXISTS academy_certifications(
      id TEXT PRIMARY KEY, profile_id TEXT NOT NULL UNIQUE, status TEXT NOT NULL,
      reviewer_id TEXT NOT NULL, issued_at TEXT NOT NULL,expires_at TEXT NOT NULL,
      FOREIGN KEY(profile_id) REFERENCES academy_profiles(id)
    );
    CREATE TABLE IF NOT EXISTS academy_audit(
      id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, event TEXT NOT NULL,
      entity_id TEXT NOT NULL, metadata TEXT NOT NULL, at TEXT NOT NULL
    );
  `);
}
export function createAcademyProgram(db, input, actor) {
  requireRole(actor, ['SUPER_ADMIN']);
  const title = text(input?.title, 'title', 240);
  const specialization = text(input?.specialization, 'specialization', 140);
  const requested = input?.requiredExams ?? ['THEORY','PRACTICAL','BLIND'];
  if (!Array.isArray(requested) || requested.length < 3 ||
      requested.some(x => !TYPES.includes(x)) || new Set(requested).size !== requested.length ||
      !['THEORY','PRACTICAL','BLIND'].every(x => requested.includes(x)))
    throw new DomainError('Academic program must require theory, practical and blind examinations');
  const overrides=input?.examDefinitions??[];
  if (!Array.isArray(overrides) || overrides.some(x=>!x||typeof x!=='object'||!requested.includes(x.assessmentType)) ||
    new Set(overrides.map(x=>x.assessmentType)).size!==overrides.length)
    throw new DomainError('Invalid academy exam definitions');
  const examDefs=requested.map(type=>{
    const custom=overrides.find(x=>x.assessmentType===type);
    const passingScore=custom?.passingScore??70;
    const maxAttempts=custom?.maxAttempts??3;
    const critical=custom?.critical??true;
    if(!Number.isInteger(passingScore)||passingScore<0||passingScore>100 ||
      !Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>20 ||
      typeof critical!=='boolean')throw new DomainError('Invalid examination threshold');
    return {type,passingScore,maxAttempts,critical};
  });
  return transact(db, () => {
    const id = randomUUID();
    run(db, 'INSERT INTO academy_programs VALUES(?,?,?,?,?,?)',
      id, title, specialization, JSON.stringify(requested), actor.id, time());
    for(const def of examDefs)
      run(db,'INSERT INTO academy_exam_definitions VALUES(?,?,?,?,?)',
        id,def.type,def.passingScore,def.maxAttempts,def.critical?1:0);
    audit(db, actor, 'academy.program.created', id, { specialization, requiredExams: requested });
    return { id, title, specialization, requiredExams: requested };
  });
}
export function registerAcademicCandidate(db, input, actor) {
  requireRole(actor, ['SUPER_ADMIN']);
  if (!BLUEPRINTS.has(input?.blueprintId)) throw new DomainError('Unknown robot blueprint', 404);
  const course = program(db, text(input.programId, 'programId'));
  const world = text(input.world, 'world', 70);
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid world');
  const specialization = text(input.specialization, 'specialization', 140);
  if (course.specialization !== specialization) throw new DomainError('Program specialization mismatch', 409);
  const mission = input.mission == null ? null : text(input.mission,'mission',140);
  return transact(db, () => {
    const id = randomUUID(), now = time();
    run(db, 'INSERT INTO academy_profiles(id,blueprint_id,world,specialization,mission,program_id,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
      id, input.blueprintId, world, specialization, mission, course.id, 'CANDIDATE', now, now);
    audit(db, actor, 'academy.candidate.registered', id, { blueprintId: input.blueprintId, world, specialization });
    return { id, status:'CANDIDATE', blueprintId:input.blueprintId, world, specialization, programId:course.id, executable:false };
  });
}
function advance(db, id, from, to, actor, event) {
  return transact(db, () => {
    const p = profile(db, id);
    if (p.status !== from) throw new DomainError('Invalid academy transition', 409);
    run(db, 'UPDATE academy_profiles SET status=?,updated_at=? WHERE id=?', to, time(), id);
    audit(db, actor, event, id, { from, to });
    return getAcademyProfile(db, id);
  });
}
export function enrollAcademicCandidate(db, id, actor) {
  requireRole(actor,['SUPER_ADMIN']);
  return advance(db, id, 'CANDIDATE','ENROLLED',actor,'academy.candidate.enrolled');
}
export function startAcademicCourse(db, id, actor) {
  requireRole(actor,['SUPER_ADMIN']);
  return advance(db,id,'ENROLLED','STUDYING',actor,'academy.course.started');
}
export function completeAcademicCourse(db, id, actor) {
  requireRole(actor,['SUPER_ADMIN']);
  return advance(db,id,'STUDYING','THEORY_EXAM',actor,'academy.course.completed');
}
export function completeAcademicLab(db, id, actor) {
  requireRole(actor,['SUPER_ADMIN']);
  return advance(db,id,'LAB','PRACTICAL_EXAM',actor,'academy.lab.completed');
}
export function recordAcademyExam(db, input, actor) {
  requireRole(actor,['SUPER_ADMIN','ACADEMY_EVALUATOR']);
  const id = text(input?.profileId,'profileId');
  const type = input?.assessmentType;
  if (!TYPES.includes(type)) throw new DomainError('Invalid assessment type');
  const score = input?.score;
  if (!Number.isInteger(score) || score < 0 || score > 100) throw new DomainError('Invalid academic score');
  const evidence = text(input?.evidence, 'evidence', 4000);
  return transact(db, () => {
    const p = profile(db,id);
    const allowed = JSON.parse(program(db,p.program_id).required_exams);
    if (!allowed.includes(type)) throw new DomainError('Examination not required by program',409);
    const expected = type==='BLIND' && allowed.includes('REAL_WORLD') ? 'BLIND_CHALLENGE' : examStage[type];
    if (p.status !== expected) throw new DomainError('Exam not open for this candidate',409);
    const definition=get(db,'SELECT passing_score,max_attempts,critical FROM academy_exam_definitions WHERE program_id=? AND assessment_type=?',p.program_id,type);
    if(!definition)throw new DomainError('Examination definition missing',409);
    const count = get(db, 'SELECT COUNT(*) AS n FROM academy_exam_attempts WHERE profile_id=? AND assessment_type=?',id,type).n;
    if (count >= definition.max_attempts) throw new DomainError('Exam attempt limit reached',409);
    const outcome = score >= definition.passing_score ? 'PASSED':'FAILED';
    const isFinalFailure=definition.critical && count>=1 || count+1>=definition.max_attempts;
    const status = outcome === 'FAILED' ? (isFinalFailure ? 'REJECTED' : 'REMEDIAL_TRAINING')
      : type === 'BLIND' && allowed.includes('REAL_WORLD') ? 'REAL_WORLD_EXAM' : nextStage[type];
    const field = { THEORY:'theory_score',PRACTICAL:'practical_score',BLIND:'blind_score',REAL_WORLD:'real_world_score' }[type];
    run(db,'INSERT INTO academy_exam_attempts VALUES(?,?,?,?,?,?,?,?,?)',
      randomUUID(),id,type,count+1,score,outcome,actor.id,evidence,time());
    run(db, 'UPDATE academy_profiles SET '+field+'=?,status=?,updated_at=? WHERE id=?',score,status,time(),id);
    audit(db,actor,'academy.exam.recorded',id,{ type,outcome,attempt:count+1,status });
    return { profileId:id, type, outcome, status, attempt:count+1, level: deriveLevel({
      theoryScore:type==='THEORY'?score:p.theory_score,
      practicalScore:type==='PRACTICAL'?score:p.practical_score,
      blindScore:type==='BLIND'?score:p.blind_score,
      realWorldScore:type==='REAL_WORLD'?score:p.real_world_score,
    }) };
  });
}
export function completeRemedialTraining(db, id, type, actor) {
  requireRole(actor,['SUPER_ADMIN']);
  if (!TYPES.includes(type)) throw new DomainError('Invalid assessment type');
  const retry = type==='REAL_WORLD' ? 'REAL_WORLD_EXAM' : statusAfterRemedial(type);
  return advance(db,id,'REMEDIAL_TRAINING',retry,actor,'academy.remediation.completed');
}
export function reviewAcademyCertification(db, id, actor, {validityDays=365}={}) {
  requireRole(actor,['SUPER_ADMIN','ACADEMY_REVIEWER']);
  if(!Number.isInteger(validityDays)||validityDays<1||validityDays>365)
    throw new DomainError('Certificate validity must be 1-365 days');
  return transact(db, () => {
    const p = profile(db,id);
    if (p.status !== 'CERTIFICATION_REVIEW') throw new DomainError('Candidate not ready for certification',409);
    const required = JSON.parse(program(db,p.program_id).required_exams);
    const attempts = required.map(type => get(db,
      'SELECT assessment_type AS examId,outcome,evaluator_id FROM academy_exam_attempts WHERE profile_id=? AND assessment_type=? ORDER BY attempt_no DESC LIMIT 1',id,type));
    const evaluation = evaluateCertificationRequirements({
      requirements:required.map(type=>({examId:type,hardFailureGate:true})),
      latestAttempts:attempts.filter(Boolean),
    });
    if (!evaluation.eligibleForReview) return { certified:false, reasons:evaluation.reasons };
    if (attempts.some(item => item.evaluator_id === actor.id)) throw new DomainError('Independent certification reviewer required',403);
    if (get(db,'SELECT id FROM academy_certifications WHERE profile_id=?',id)) throw new DomainError('Already certified',409);
    const certId=randomUUID();
    const issuedAt=time();
    const expiresAt=new Date(Date.now()+validityDays*86400000).toISOString();
    run(db,'INSERT INTO academy_certifications VALUES(?,?,?,?,?,?)',certId,id,'CERTIFIED',actor.id,issuedAt,expiresAt);
    run(db,'UPDATE academy_profiles SET status=?,updated_at=? WHERE id=?','CERTIFIED',time(),id);
    audit(db,actor,'academy.certification.approved',id,{certificateId:certId});
    return {certified:true, certificateId:certId, expiresAt, executable:false};
  });
}
export function getAcademyProfile(db, id) {
  const p=profile(db,id);
  return { id:p.id, blueprintId:p.blueprint_id, world:p.world, specialization:p.specialization,
    mission:p.mission, programId:p.program_id, status:p.status,
    scores:{theoryScore:p.theory_score,practicalScore:p.practical_score,blindScore:p.blind_score,realWorldScore:p.real_world_score},
    level:deriveLevel({theoryScore:p.theory_score,practicalScore:p.practical_score,blindScore:p.blind_score,realWorldScore:p.real_world_score}),
    certified:Boolean(get(db,'SELECT id FROM academy_certifications WHERE profile_id=? AND status=? AND expires_at>?',id,'CERTIFIED',time())), executable:false };
}
export function listAcademyAudit(db, actor) {
  requireRole(actor,['SUPER_ADMIN']);
  return all(db,'SELECT actor_id,event,entity_id,metadata,at FROM academy_audit ORDER BY at DESC LIMIT 200')
    .map(row=>({ ...row, metadata:JSON.parse(row.metadata) }));
}
