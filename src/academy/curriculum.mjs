/**
 * Academy curriculum, lessons, practice labs and skill passports.
 * Ported from Business World academy domain into private standalone SQLite.
 * Content and assessments only; NO AI lab runner and NO automatic certification.
 */
import {randomUUID} from 'node:crypto';
import {DomainError} from '../core.mjs';
const one=(db,s,...a)=>db.prepare(s).get(...a);
const many=(db,s,...a)=>db.prepare(s).all(...a);
const doSql=(db,s,...a)=>db.prepare(s).run(...a);
const time=()=>new Date().toISOString();
let curSpSeq = 0;
const tx = (db, fn) => {
  const sp = `sp_accur_${++curSpSeq}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const result = fn();
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return result;
  } catch (e) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw e;
  }
};
const valid=(x,k,max=2000)=>{if(typeof x!=='string'||!x.trim()||x.trim().length>max)throw new DomainError('Invalid '+k);return x.trim();};
function guard(actor,roles){if(!actor||!roles.includes(actor.role)||!actor.id)throw new DomainError('Academy authorization required',403);}
function event(db,actor,action,id){doSql(db,'INSERT INTO academy_audit(id,actor_id,event,entity_id,metadata,at) VALUES(?,?,?,?,?,?)',randomUUID(),actor.id,action,id,'{}',time());}
function prog(db,id){const r=one(db,'SELECT * FROM academy_programs WHERE id=?',id);if(!r)throw new DomainError('Academy program not found',404);return r;}
function candidate(db,id){const r=one(db,'SELECT * FROM academy_profiles WHERE id=?',id);if(!r)throw new DomainError('Academy candidate not found',404);return r;}
export function ensureAcademyCurriculumSchema(db){
  const defs=[
    'CREATE TABLE IF NOT EXISTS academy_courses (id TEXT PRIMARY KEY,program_id TEXT NOT NULL,code TEXT NOT NULL,title TEXT NOT NULL,description TEXT NOT NULL,created_by TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(program_id,code),FOREIGN KEY(program_id) REFERENCES academy_programs(id))',
    'CREATE TABLE IF NOT EXISTS academy_lessons (id TEXT PRIMARY KEY,course_id TEXT NOT NULL,sequence INTEGER NOT NULL,title TEXT NOT NULL,content TEXT NOT NULL,required INTEGER NOT NULL CHECK(required IN (0,1)),source_reference TEXT NOT NULL,reviewer_id TEXT,UNIQUE(course_id,sequence),FOREIGN KEY(course_id) REFERENCES academy_courses(id))',
    'CREATE TABLE IF NOT EXISTS academy_labs (id TEXT PRIMARY KEY,course_id TEXT NOT NULL,title TEXT NOT NULL,instructions TEXT NOT NULL,rubric TEXT NOT NULL,source_reference TEXT NOT NULL,provider_readiness TEXT NOT NULL,FOREIGN KEY(course_id) REFERENCES academy_courses(id))',
    'CREATE TABLE IF NOT EXISTS academy_lesson_evidence (profile_id TEXT NOT NULL,lesson_id TEXT NOT NULL,evidence_ref TEXT NOT NULL,evaluator_id TEXT NOT NULL,reviewer_id TEXT,PRIMARY KEY(profile_id,lesson_id),FOREIGN KEY(profile_id) REFERENCES academy_profiles(id),FOREIGN KEY(lesson_id) REFERENCES academy_lessons(id))',
    'CREATE TABLE IF NOT EXISTS academy_lab_evidence (profile_id TEXT NOT NULL,lab_id TEXT NOT NULL,evidence_ref TEXT NOT NULL,evaluator_id TEXT NOT NULL,reviewer_id TEXT,PRIMARY KEY(profile_id,lab_id),FOREIGN KEY(profile_id) REFERENCES academy_profiles(id),FOREIGN KEY(lab_id) REFERENCES academy_labs(id))',
    'CREATE TABLE IF NOT EXISTS academy_skills (id TEXT PRIMARY KEY,program_id TEXT NOT NULL,code TEXT NOT NULL,title TEXT NOT NULL,minimum_level TEXT NOT NULL,UNIQUE(program_id,code),FOREIGN KEY(program_id) REFERENCES academy_programs(id))',
    'CREATE TABLE IF NOT EXISTS academy_skill_prerequisites (skill_id TEXT NOT NULL,prerequisite_id TEXT NOT NULL,PRIMARY KEY(skill_id,prerequisite_id),FOREIGN KEY(skill_id) REFERENCES academy_skills(id),FOREIGN KEY(prerequisite_id) REFERENCES academy_skills(id),CHECK(skill_id!=prerequisite_id))',
    'CREATE TABLE IF NOT EXISTS academy_skill_passports (profile_id TEXT NOT NULL,skill_id TEXT NOT NULL,level TEXT NOT NULL,evidence_ref TEXT NOT NULL,reviewer_id TEXT NOT NULL,PRIMARY KEY(profile_id,skill_id),FOREIGN KEY(profile_id) REFERENCES academy_profiles(id),FOREIGN KEY(skill_id) REFERENCES academy_skills(id))',
  ];for(const sql of defs)db.exec(sql);
}
export function createAcademyCourse(db,input,actor){
  guard(actor,['SUPER_ADMIN']);const programId=valid(input?.programId,'programId');prog(db,programId);
  const code=valid(input?.code,'code',80).toUpperCase(),title=valid(input?.title,'title',240);
  const desc=input?.description==null?'':valid(input.description,'description',3000);
  return tx(db,()=>{const id=randomUUID();doSql(db,'INSERT INTO academy_courses VALUES(?,?,?,?,?,?,?)',id,programId,code,title,desc,actor.id,time());event(db,actor,'course.created',id);return{id,programId,code,title};});
}
export function createAcademyLesson(db,input,actor){
  guard(actor,['SUPER_ADMIN']);
  const courseId=valid(input?.courseId,'courseId');
  const course=one(db,'SELECT id FROM academy_courses WHERE id=?',courseId);if(!course)throw new DomainError('Course not found',404);
  const seq=input?.sequence;if(!Number.isInteger(seq)||seq<1||seq>10000)throw new DomainError('Invalid lesson sequence');
  const title=valid(input?.title,'title',240),body=valid(input?.content,'content',100000),
    source=valid(input?.sourceReference,'sourceReference',2000);
  return tx(db,()=>{const id=randomUUID();doSql(db,'INSERT INTO academy_lessons VALUES(?,?,?,?,?,?,?,NULL)',
    id,courseId,seq,title,body,input?.required===false?0:1,source);
    event(db,actor,'lesson.drafted',id);return{id,courseId,approved:false};});
}
export function approveAcademyLesson(db,id,actor){
  guard(actor,['SUPER_ADMIN','ACADEMY_REVIEWER']);
  return tx(db,()=>{
    const l=one(db,'SELECT l.*,c.created_by FROM academy_lessons l JOIN academy_courses c ON c.id=l.course_id WHERE l.id=?',id);
    if(!l)throw new DomainError('Lesson not found',404);
    if(l.created_by===actor.id)throw new DomainError('Independent reviewer required',403);
    if(l.reviewer_id)throw new DomainError('Lesson already approved',409);
    doSql(db,'UPDATE academy_lessons SET reviewer_id=? WHERE id=?',actor.id,id);
    event(db,actor,'lesson.approved',id);return{id,approved:true};
  });
}
export function createAcademyLab(db,input,actor){
  guard(actor,['SUPER_ADMIN']);const courseId=valid(input?.courseId,'courseId');
  if(!one(db,'SELECT id FROM academy_courses WHERE id=?',courseId))throw new DomainError('Course not found',404);
  const title=valid(input?.title,'title',240),instructions=valid(input?.instructions,'instructions',100000),
    rubric=valid(input?.rubric,'rubric',6000),source=valid(input?.sourceReference,'sourceReference',2000);
  const provider=input?.providerReadiness??'AWAITING_AI_PROVIDER';
  if(!['AWAITING_AI_PROVIDER','LOCAL_REVIEW'].includes(provider))throw new DomainError('Invalid lab readiness');
  return tx(db,()=>{const id=randomUUID();doSql(db,'INSERT INTO academy_labs VALUES(?,?,?,?,?,?,?)',
    id,courseId,title,instructions,rubric,source,provider);event(db,actor,'lab.created',id);return{id,providerReadiness:provider,executed:false};});
}
export function submitAcademyEvidence(db,input,actor){
  guard(actor,['SUPER_ADMIN','ACADEMY_EVALUATOR']);
  const profileId=valid(input?.profileId,'profileId'),p=candidate(db,profileId);
  const kind=input?.kind;if(!['LESSON','LAB'].includes(kind))throw new DomainError('Invalid evidence kind');
  const ref=valid(input?.evidenceReference,'evidence reference',2000),id=valid(input?.itemId,'itemId');
  const item=kind==='LESSON'
    ?one(db,'SELECT l.id,l.reviewer_id,c.program_id FROM academy_lessons l JOIN academy_courses c ON c.id=l.course_id WHERE l.id=?',id)
    :one(db,'SELECT l.id,l.provider_readiness,c.program_id FROM academy_labs l JOIN academy_courses c ON c.id=l.course_id WHERE l.id=?',id);
  if(!item||item.program_id!==p.program_id)throw new DomainError('Evidence outside candidate program',403);
  if(kind==='LESSON'&&(!item.reviewer_id||!['STUDYING','ENROLLED'].includes(p.status)))throw new DomainError('Unapproved lesson or invalid course stage',409);
  if(kind==='LAB'&&(p.status!=='LAB'||item.provider_readiness!=='LOCAL_REVIEW'))throw new DomainError('Lab not ready for manual assessment',409);
  const table=kind==='LESSON'?'academy_lesson_evidence':'academy_lab_evidence';
  return tx(db,()=>{if(kind==='LESSON')doSql(db,'INSERT INTO academy_lesson_evidence VALUES(?,?,?,?,NULL)',profileId,id,ref,actor.id);
    else doSql(db,'INSERT INTO academy_lab_evidence VALUES(?,?,?,?,NULL)',profileId,id,ref,actor.id);
    event(db,actor,'evidence.submitted',id);return{profileId,itemId:id,kind,approved:false,executed:false};});
}
export function reviewAcademyEvidence(db,profileId,itemId,kind,actor){
  guard(actor,['SUPER_ADMIN','ACADEMY_REVIEWER']);
  const table=kind==='LESSON'?'academy_lesson_evidence':kind==='LAB'?'academy_lab_evidence':null;
  const key=kind==='LESSON'?'lesson_id':'lab_id';
  if(!table)throw new DomainError('Invalid evidence kind');
  return tx(db,()=>{
    const e=one(db,'SELECT * FROM '+table+' WHERE profile_id=? AND '+key+'=?',profileId,itemId);
    if(!e)throw new DomainError('Evidence not found',404);
    if(e.evaluator_id===actor.id)throw new DomainError('Independent evidence review required',403);
    if(e.reviewer_id)throw new DomainError('Evidence already reviewed',409);
    doSql(db,'UPDATE '+table+' SET reviewer_id=? WHERE profile_id=? AND '+key+'=?',actor.id,profileId,itemId);
    event(db,actor,'evidence.approved',itemId);
    return{profileId,itemId,kind,approved:true};
  });
}
export function getCurriculumReadiness(db,profileId){
  const p=candidate(db,profileId);
  const lessons=many(db,'SELECT l.id,l.reviewer_id,e.reviewer_id AS evidence_review FROM academy_lessons l JOIN academy_courses c ON c.id=l.course_id LEFT JOIN academy_lesson_evidence e ON e.lesson_id=l.id AND e.profile_id=? WHERE c.program_id=? AND l.required=1',profileId,p.program_id);
  const labs=many(db,'SELECT l.id,l.provider_readiness,e.reviewer_id AS evidence_review FROM academy_labs l JOIN academy_courses c ON c.id=l.course_id LEFT JOIN academy_lab_evidence e ON e.lab_id=l.id AND e.profile_id=? WHERE c.program_id=?',profileId,p.program_id);
  return{lessonsConfigured:lessons.length,lessonsApproved:lessons.filter(x=>x.reviewer_id&&x.evidence_review).length,
    labsConfigured:labs.length,labsApproved:labs.filter(x=>x.provider_readiness==='LOCAL_REVIEW'&&x.evidence_review).length,
    lessonsReady:lessons.every(x=>x.reviewer_id&&x.evidence_review),labsReady:labs.every(x=>x.provider_readiness==='LOCAL_REVIEW'&&x.evidence_review)};
}
export function createAcademySkill(db,input,actor){
  guard(actor,['SUPER_ADMIN']);
  const programId=valid(input?.programId,'programId');prog(db,programId);
  const code=valid(input?.code,'code',90),title=valid(input?.title,'title',240),level=input?.minimumLevel??'QUALIFIED';
  if(!['TRAINEE','JUNIOR','QUALIFIED','ADVANCED','EXPERT','ELITE'].includes(level))throw new DomainError('Invalid skill level');
  return tx(db,()=>{const id=randomUUID();doSql(db,'INSERT INTO academy_skills VALUES(?,?,?,?,?)',id,programId,code,title,level);event(db,actor,'skill.created',id);return{id,programId,code,minimumLevel:level};});
}
export function addAcademyPrerequisite(db,skillId,prerequisiteId,actor){
  guard(actor,['SUPER_ADMIN']);
  const skill=one(db,'SELECT * FROM academy_skills WHERE id=?',skillId),prior=one(db,'SELECT * FROM academy_skills WHERE id=?',prerequisiteId);
  if(!skill||!prior||skill.program_id!==prior.program_id||skillId===prerequisiteId)throw new DomainError('Invalid prerequisite',409);
  const edges=many(db,'SELECT skill_id,prerequisite_id FROM academy_skill_prerequisites');
  const seen=new Set();
  function cycle(id){if(id===skillId)return true;if(seen.has(id))return false;seen.add(id);
    return edges.filter(e=>e.skill_id===id).some(e=>cycle(e.prerequisite_id));}
  if(cycle(prerequisiteId))throw new DomainError('Skill dependency cycle',409);
  return tx(db,()=>{doSql(db,'INSERT INTO academy_skill_prerequisites VALUES(?,?)',skillId,prerequisiteId);
    event(db,actor,'skill.prerequisite.added',skillId);return{skillId,prerequisiteId};});
}
export function awardAcademySkill(db,input,actor){
  guard(actor,['SUPER_ADMIN','ACADEMY_REVIEWER']);
  const p=candidate(db,valid(input?.profileId,'profileId'));
  const skillId=valid(input?.skillId,'skillId'),skill=one(db,'SELECT * FROM academy_skills WHERE id=?',skillId);
  if(!skill||skill.program_id!==p.program_id)throw new DomainError('Skill outside academy program',403);
  const levels=['TRAINEE','JUNIOR','QUALIFIED','ADVANCED','EXPERT','ELITE'],level=input?.level;
  if(!levels.includes(level)||levels.indexOf(level)<levels.indexOf(skill.minimum_level))throw new DomainError('Skill level insufficient',409);
  const evidence=valid(input?.evidenceReference,'evidence reference',2000);
  const prerequisites=many(db,'SELECT prerequisite_id FROM academy_skill_prerequisites WHERE skill_id=?',skillId);
  for(const prereq of prerequisites){const pass=one(db,'SELECT level FROM academy_skill_passports WHERE profile_id=? AND skill_id=?',p.id,prereq.prerequisite_id);
    if(!pass||levels.indexOf(pass.level)<levels.indexOf('QUALIFIED'))throw new DomainError('Prerequisite not satisfied',409);}
  return tx(db,()=>{doSql(db,'INSERT INTO academy_skill_passports VALUES(?,?,?,?,?)',p.id,skillId,level,evidence,actor.id);
    event(db,actor,'skill.awarded',skillId);return{profileId:p.id,skillId,level,executable:false};});
}
export function getSkillReadiness(db,profileId){
  const p=candidate(db,profileId),levels=['TRAINEE','JUNIOR','QUALIFIED','ADVANCED','EXPERT','ELITE'];
  const items=many(db,'SELECT s.minimum_level,p.level FROM academy_skills s LEFT JOIN academy_skill_passports p ON p.skill_id=s.id AND p.profile_id=? WHERE s.program_id=?',profileId,p.program_id);
  return{required:items.length,qualified:items.filter(x=>x.level&&levels.indexOf(x.level)>=levels.indexOf(x.minimum_level)).length,
    ready:items.every(x=>x.level&&levels.indexOf(x.level)>=levels.indexOf(x.minimum_level))};
}
