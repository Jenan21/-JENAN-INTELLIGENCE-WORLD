/**
 * JENAN workforce cohort program. TRAINING / HUMAN REVIEW ONLY.
 * It does not create robots, model sessions, workers or task execution.
 * The source-robot lookup callback MUST come from a trusted read-only connector
 * to Business World's live roster; never from user-supplied HTTP JSON.
 */
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DomainError} from '../core.mjs';
import {documentWorkInsideTransaction} from '../documents/center.mjs';

export const TRAINING_PROGRAM = Object.freeze(JSON.parse(readFileSync(
  new URL('../../config/workforce/competency-paths.v1.json',import.meta.url),'utf8',
)));
const TEAMS = new Map(TRAINING_PROGRAM.teams.map(t=>[t.teamId,t]));
if (TEAMS.size!==7 || TRAINING_PROGRAM.teams.reduce((s,t)=>s+t.seats,0)!==35 ||
    TRAINING_PROGRAM.oversightRoles.length!==2)throw Error('Invalid specialist program catalog');
const row=(db,sql,...args)=>db.prepare(sql).get(...args);
const all=(db,sql,...args)=>db.prepare(sql).all(...args);
const run=(db,sql,...args)=>db.prepare(sql).run(...args);
const time=()=>new Date().toISOString();
const tx=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
const str=(v,key,max=240)=>{
  if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw new DomainError('Invalid '+key);
  return v.trim();
};
function guard(actor,roles=['SUPER_ADMIN']){
  if(!actor||!roles.includes(actor.role)||typeof actor.id!=='string'||!actor.id.trim())
    throw new DomainError('Training permission denied',403);
}
function audit(db,actor,event,id,data={}){
  run(db,'INSERT INTO workforce_training_audit VALUES(?,?,?,?,?,?)',
    randomUUID(),actor.id,event,id,JSON.stringify(data),time());
}
function candidate(db,id){
  const r=row(db,'SELECT * FROM workforce_training_enrollments WHERE id=?',id);
  if(!r)throw new DomainError('Cohort enrollment not found',404);
  return r;
}
export function ensureWorkforceTrainingSchema(db){
  db.exec("CREATE TABLE IF NOT EXISTS workforce_training_enrollments (id TEXT PRIMARY KEY,source_robot_id TEXT NOT NULL UNIQUE,team_id TEXT NOT NULL,status TEXT NOT NULL,source_status TEXT NOT NULL,source_specialty TEXT NOT NULL,source_verified_at TEXT NOT NULL,registered_by TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_workforce_training_teams ON workforce_training_enrollments(team_id,status)");
  db.exec("CREATE TABLE IF NOT EXISTS workforce_training_assessments (id TEXT PRIMARY KEY,enrollment_id TEXT NOT NULL,capstone_index INTEGER NOT NULL,artifact_ref TEXT NOT NULL,test_ref TEXT NOT NULL,reviewer_id TEXT NOT NULL,professional_quality INTEGER NOT NULL,correctness INTEGER NOT NULL,security INTEGER NOT NULL,documentation INTEGER NOT NULL,independent_review INTEGER NOT NULL,gates TEXT NOT NULL,passed INTEGER NOT NULL,created_at TEXT NOT NULL,UNIQUE(enrollment_id,capstone_index),FOREIGN KEY(enrollment_id) REFERENCES workforce_training_enrollments(id))");
  db.exec("CREATE TABLE IF NOT EXISTS workforce_training_audit (id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,event TEXT NOT NULL,entity_id TEXT NOT NULL,metadata TEXT NOT NULL,at TEXT NOT NULL)");
}
export function getTrainingProgram(){
  return TRAINING_PROGRAM;
}
/**
 * Adds an existing robot to a team only if the trusted external roster adapter
 * confirms that record. The adapter must not call paid models.
 */
export async function enrollExistingRobot(db,input,actor,{lookupSourceRobot}={}){
  guard(actor);
  const sourceRobotId=str(input?.sourceRobotId,'sourceRobotId',160);
  const teamId=str(input?.teamId,'teamId',20);
  const team=TEAMS.get(teamId);
  if(!team)throw new DomainError('Unknown specialist team',404);
  if(typeof lookupSourceRobot!=='function')
    throw new DomainError('Read-only live robot verification required',503);
  const source=await lookupSourceRobot(sourceRobotId);
  if(!source||source.id!==sourceRobotId||typeof source.status!=='string'||
     !['ACTIVE','PENDING','HIDDEN','ARCHIVED'].includes(source.status)||
     typeof source.specialization!=='string'||!source.specialization.trim())
    throw new DomainError('Source roster verification failed',403);
  return tx(db,()=>{
    if(row(db,'SELECT id FROM workforce_training_enrollments WHERE source_robot_id=?',sourceRobotId))
      throw new DomainError('Robot already assigned to a team',409);
    const seats=row(db,'SELECT COUNT(*) AS n FROM workforce_training_enrollments WHERE team_id=?',teamId).n;
    if(seats>=team.seats)throw new DomainError('Specialist team is full',409);
    const id=randomUUID(),at=time();
    run(db,'INSERT INTO workforce_training_enrollments VALUES(?,?,?,?,?,?,?,?,?,?)',
      id,sourceRobotId,teamId,'BASELINE_REQUIRED',source.status,source.specialization,at,actor.id,at,at);
    documentWorkInsideTransaction(db,{
      idempotencyKey:'training:baseline:'+id,kind:'TRAINING_BASELINE',world:'intelligence',
      title:'Baseline enrollment for specialist team '+teamId,specialty:team.role,
      authorId:sourceRobotId,contributors:[sourceRobotId,actor.id],
      rightsBasis:'UNDETERMINED',rightsClaimant:'JENAN PRO - ownership claim pending review',
      aiContribution:'UNKNOWN',sourceReference:'verified Business World roster identity: '+sourceRobotId,
      evidenceReference:'training enrollment ID: '+id,
      summary:'Robot registered for baseline training; no knowledge, new skill, certification or robot execution is implied.',
      sourceRobotId,
    },actor);
    audit(db,actor,'training.roster.confirmed',id,{teamId,sourceRobotId,sourceStatus:source.status});
    return {id,teamId,sourceRobotId,status:'BASELINE_REQUIRED',trainingCompleted:false,runtimeActivated:false};
  });
}
const measures=['professionalQuality','correctness','security','documentation','independentReview'];
function score(v,name){
  if(!Number.isInteger(v)||v<0||v>100)throw new DomainError('Invalid '+name);
  return v;
}
/**
 * Three practical capstones per specialty. A human/independent evaluator checks
 * the artifact and references; no model generates or runs them here.
 */
export function recordTrainingCapstone(db,input,reviewer){
  guard(reviewer,['ACADEMY_EVALUATOR','ACADEMY_REVIEWER','SUPER_ADMIN']);
  const enrollment=candidate(db,str(input?.enrollmentId,'enrollmentId'));
  if(enrollment.status==='PILOT_ELIGIBLE_NOT_ACTIVATED')throw new DomainError('Already reviewed for pilot',409);
  if(reviewer.id===enrollment.registered_by)throw new DomainError('Independent training reviewer required',403);
  const team=TEAMS.get(enrollment.team_id);
  const index=input?.capstoneIndex;
  if(!Number.isInteger(index)||index<0||index>=team.practice.length)
    throw new DomainError('Invalid capstone index');
  const artifactRef=str(input?.artifactReference,'artifactReference',2000);
  const testRef=str(input?.testReference,'testReference',2000);
  const values=input?.rubric;
  if(!values||typeof values!=='object')throw new DomainError('Scored rubric required');
  const scores=Object.fromEntries(measures.map(k=>[k,score(values[k],k)]));
  const gates=input?.gates;
  if(!gates||typeof gates!=='object'||team.gate.some(k=>typeof gates[k]!=='boolean'))
    throw new DomainError('Explicit specialist hard-gate results required');
  const allGatesPassed=team.gate.every(k=>gates[k]===true);
  const passed=allGatesPassed &&
    scores.professionalQuality>=team.score &&
    scores.correctness>=team.qualityRubric.codeOrMethodCorrectness &&
    scores.security>=team.qualityRubric.securityAndPrivacy &&
    scores.documentation>=team.qualityRubric.documentation &&
    scores.independentReview>=team.qualityRubric.independentReview;
  return tx(db,()=>{
    if(row(db,'SELECT id FROM workforce_training_assessments WHERE enrollment_id=? AND capstone_index=?',enrollment.id,index))
      throw new DomainError('Capstone already reviewed; a new attempt requires a separate revision process',409);
    const id=randomUUID();
    run(db,'INSERT INTO workforce_training_assessments VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id,enrollment.id,index,artifactRef,testRef,reviewer.id,
      scores.professionalQuality,scores.correctness,scores.security,
      scores.documentation,scores.independentReview,JSON.stringify(gates),passed?1:0,time());
    documentWorkInsideTransaction(db,{
      idempotencyKey:'training:capstone:'+enrollment.id+':'+index,
      kind:'TRAINING_ASSESSMENT',world:'intelligence',
      title:'Specialist capstone evidence '+team.teamId+' #'+(index+1),
      specialty:team.role,authorId:enrollment.source_robot_id,
      contributors:[enrollment.source_robot_id,reviewer.id],
      rightsBasis:'UNDETERMINED',rightsClaimant:'JENAN PRO - ownership claim pending review',
      aiContribution:'UNKNOWN',sourceReference:artifactRef,evidenceReference:testRef,
      summary:JSON.stringify({trainingRecord:id,teamId:team.teamId,capstoneIndex:index,
        professionalQuality:scores.professionalQuality,correctness:scores.correctness,
        security:scores.security,documentation:scores.documentation,
        independentReview:scores.independentReview,gates,passed}),
      sourceRobotId:enrollment.source_robot_id,
    },reviewer);
    audit(db,reviewer,'training.capstone.reviewed',id,{enrollmentId:enrollment.id,index,passed});
    run(db,'UPDATE workforce_training_enrollments SET status=?,updated_at=? WHERE id=?',
      'TRAINING_REVIEW_IN_PROGRESS',time(),enrollment.id);
    return {id,enrollmentId:enrollment.id,teamId:team.teamId,capstoneIndex:index,passed,
      reviewed:true,runtimeActivated:false};
  });
}
export function reviewTrainingPilotEligibility(db,enrollmentId,actor){
  guard(actor);
  const record=candidate(db,str(enrollmentId,'enrollmentId'));
  if(record.status==='PILOT_ELIGIBLE_NOT_ACTIVATED')throw new DomainError('Pilot review already completed',409);
  const team=TEAMS.get(record.team_id);
  const attempts=all(db,'SELECT capstone_index,passed,reviewer_id FROM workforce_training_assessments WHERE enrollment_id=?',record.id);
  if(attempts.length!==team.practice.length||attempts.some(a=>a.passed!==1) ||
    new Set(attempts.map(a=>a.capstone_index)).size!==team.practice.length)
    throw new DomainError('All three specialist capstones must pass independent review',409);
  if(attempts.some(a=>a.reviewer_id===actor.id))
    throw new DomainError('Owner approval must be independent of evaluator',403);
  return tx(db,()=>{
    run(db,'UPDATE workforce_training_enrollments SET status=?,updated_at=? WHERE id=?',
      'PILOT_ELIGIBLE_NOT_ACTIVATED',time(),record.id);
    documentWorkInsideTransaction(db,{
      idempotencyKey:'training:pilot:'+record.id,kind:'SKILL_PROGRESS',world:'intelligence',
      title:'Specialist pilot eligibility review '+team.teamId,
      specialty:team.role,authorId:record.source_robot_id,
      contributors:[record.source_robot_id,actor.id],
      rightsBasis:'UNDETERMINED',rightsClaimant:'JENAN PRO - ownership claim pending review',
      aiContribution:'UNKNOWN',sourceReference:'training enrollment: '+record.id,
      evidenceReference:'approved capstone review count: '+attempts.length,
      summary:'All specialty capstones passed and owner reviewed. ELIGIBLE FOR PILOT ONLY; no live model execution, deployment, certificate or autonomous access.',
      sourceRobotId:record.source_robot_id,
    },actor);
    audit(db,actor,'training.pilot.eligibility.approved',record.id,{teamId:team.teamId});
    return {enrollmentId:record.id,teamId:team.teamId,status:'PILOT_ELIGIBLE_NOT_ACTIVATED',
      productionAccess:false,modelCallsAuthorized:false,robotActivated:false};
  });
}
export function getWorkforceTrainingSnapshot(db,actor){
  guard(actor);
  const rows=all(db,'SELECT team_id,status,COUNT(*) AS n FROM workforce_training_enrollments GROUP BY team_id,status');
  const groups=TRAINING_PROGRAM.teams.map(t=>{
    const assignments=rows.filter(x=>x.team_id===t.teamId);
    return {teamId:t.teamId,role:t.role,targetSeats:t.seats,
      assigned:assignments.reduce((n,x)=>n+x.n,0),
      pilotEligible:assignments.filter(x=>x.status==='PILOT_ELIGIBLE_NOT_ACTIVATED').reduce((n,x)=>n+x.n,0)};
  });
  return {programId:TRAINING_PROGRAM.programId,targetPopulation:37,
    enrolled:groups.reduce((n,t)=>n+t.assigned,0),groups,
    supervisorAssignments:0,actualRobotExecutions:0,externalModelCalls:0,
    important:'Pilot eligibility is not proof of a trained production robot'};
}
