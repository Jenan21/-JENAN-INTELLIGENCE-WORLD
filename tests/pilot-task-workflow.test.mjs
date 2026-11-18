import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createGeneticPilotFactory, ensureGeneticRuntimeSchema} from '../src/factory/genetic-runtime.mjs';
import {createPilotTaskWorkflow, ensurePilotTaskWorkflowSchema} from '../src/orchestration/pilot-task-workflow.mjs';

const catalog={
  genes:[
    {id:'g-text',status:'SPEC_ONLY',execution_permissions_granted:false},
    {id:'g-keywords',status:'SPEC_ONLY',execution_permissions_granted:false},
    {id:'g-fields',status:'SPEC_ONLY',execution_permissions_granted:false},
  ],
  robots:[{id:'blueprint',genes:['g-text','g-keywords','g-fields']}],
};
const factory=createGeneticPilotFactory(catalog);
const owner={id:'owner',role:'SUPER_ADMIN'};
const reviewer={id:'reviewer',role:'KNOWLEDGE_REVIEWER'};
const evaluator={id:'evaluator',role:'ACADEMY_EVALUATOR'};
const bad={id:'guest',role:'GUEST'};
function setup(){
  const db=new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  ensureGeneticRuntimeSchema(db);
  db.exec(`CREATE TABLE academy_profiles(id TEXT PRIMARY KEY,blueprint_id TEXT NOT NULL,world TEXT NOT NULL,specialization TEXT NOT NULL,mission TEXT,status TEXT NOT NULL);
    CREATE TABLE academy_certifications(id TEXT PRIMARY KEY,profile_id TEXT NOT NULL,status TEXT NOT NULL,reviewer_id TEXT NOT NULL,expires_at TEXT NOT NULL);`);
  ensurePilotTaskWorkflowSchema(db);
  return db;
}
function qualify(db,skill='TEXT_METRICS',geneId='g-text',mission='mission-1',world='business'){
  factory.proposeGeneSkill(db,{geneId,skill,evidenceReference:'source evidence'},owner);
  factory.reviewGeneSkill(db,geneId,{approve:true,evidenceReference:'review proof'},reviewer);
  const candidate=factory.compilePilotCandidate(db,{blueprintId:'blueprint',geneIds:[geneId],world,specialization:'analysis'},owner);
  factory.runCertificationSuite(db,candidate.id,skill,evaluator);
  const profileId='profile-'+geneId;
  db.prepare('INSERT INTO academy_profiles VALUES(?,?,?,?,?,?)').run(profileId,'blueprint',world,'analysis',mission,'CERTIFIED');
  db.prepare('INSERT INTO academy_certifications VALUES(?,?,?,?,?)').run('cert-'+geneId,profileId,'CERTIFIED','academy-reviewer','2999-01-01T00:00:00Z');
  factory.qualifyCandidateWithAcademy(db,candidate.id,{academyProfileId:profileId},owner);
  return {candidate,profileId};
}
function request(candidateId,extra={}){
  return {candidateId,mission:'mission-1',idempotencyKey:'idempotency-1',skill:'TEXT_METRICS',
    sourceMode:'MANUAL_INPUT',payload:{text:'جنان برو تدير أعمالك'},...extra};
}
function approved(db,workflow,requestData){
  const queued=workflow.queue(db,requestData,owner);
  workflow.review(db,queued.id,{approve:true,evidenceReference:'review log'},reviewer);
  return queued;
}

test('qualifications are mandatory; no queue from guest or wrong mission',()=>{
  const db=setup();try{
    const w=createPilotTaskWorkflow(factory);
    assert.throws(()=>w.queue(db,request('missing'),owner),/CANDIDATE_NOT_FOUND/);
    const {candidate}=qualify(db);
    assert.throws(()=>w.queue(db,request(candidate.id),bad),/UNAUTHORIZED_ACTOR/);
    assert.throws(()=>w.queue(db,request(candidate.id,{mission:'other'}),owner),/ACADEMY_MISSION_MISMATCH/);
    assert.equal(w.snapshot(db,owner).tasks.length,0);
  }finally{db.close()}
});

test('manual queued task must be independently reviewed, has immutable input and executes only once',()=>{
  const db=setup();try{
    const {candidate}=qualify(db);
    const w=createPilotTaskWorkflow(factory);
    const r=request(candidate.id);
    const q=w.queue(db,r,owner);
    assert.equal(q.state,'WAITING_REVIEW');
    assert.equal(w.queue(db,r,owner).created,false);
    assert.throws(()=>w.queue(db,{...r,payload:{text:'changed'}},owner),/IDEMPOTENCY_CONFLICT/);
    assert.throws(()=>w.execute(db,q.id,r.payload,owner),/TASK_NOT_APPROVED/);
    assert.throws(()=>w.review(db,q.id,{approve:true,evidenceReference:'review'},owner),/UNAUTHORIZED_ACTOR/);
    w.review(db,q.id,{approve:true,evidenceReference:'approved'},reviewer);
    assert.throws(()=>w.execute(db,q.id,{text:'changed'},owner),/PAYLOAD_DIGEST_MISMATCH/);
    const result=w.execute(db,q.id,r.payload,owner);
    assert.equal(result.output.tokens,4);
    assert.equal(result.state,'COMPLETED_SANDBOX_ONLY');
    assert.equal(result.modelCalls,0);
    assert.equal(result.externalToolCalls,0);
    assert.equal(result.productionActivated,false);
    assert.throws(()=>w.execute(db,q.id,r.payload,owner),/TASK_NOT_APPROVED/);
    const stored=db.prepare('SELECT * FROM pilot_tasks WHERE id=?').get(q.id);
    assert.equal(JSON.stringify(stored).includes(r.payload.text),false);
    assert.equal(w.snapshot(db,owner).tasks[0].total,1);
  }finally{db.close()}
});

test('denied task cannot execute or be reviewed twice',()=>{
  const db=setup();try{
    const {candidate}=qualify(db),w=createPilotTaskWorkflow(factory);
    const q=w.queue(db,request(candidate.id),owner);
    assert.equal(w.review(db,q.id,{approve:false,evidenceReference:'review says no'},reviewer).state,'REJECTED');
    assert.throws(()=>w.review(db,q.id,{approve:true,evidenceReference:'retry'},reviewer),/TASK_ALREADY_REVIEWED/);
    assert.throws(()=>w.execute(db,q.id,request(candidate.id).payload,owner),/TASK_NOT_APPROVED/);
  }finally{db.close()}
});

test('a changed certificate or revoked gene blocks previously approved tasks',()=>{
  const db=setup();try{
    const {candidate,profileId}=qualify(db),w=createPilotTaskWorkflow(factory);
    const r=request(candidate.id),q=approved(db,w,r);
    db.prepare('UPDATE academy_certifications SET expires_at=? WHERE profile_id=?').run('2020-01-01',profileId);
    assert.throws(()=>w.execute(db,q.id,r.payload,owner),/ACADEMY_CERTIFICATION_REQUIRED/);
    db.prepare('UPDATE academy_certifications SET expires_at=? WHERE profile_id=?').run('2999-01-01T00:00:00Z',profileId);
    factory.revokeGeneSkill(db,'g-text','risk',owner);
    assert.throws(()=>w.execute(db,q.id,r.payload,owner),/GENE_CAPABILITY_REVOKED/);
    assert.equal(db.prepare('SELECT state FROM pilot_tasks WHERE id=?').get(q.id).state,'APPROVED_SANDBOX_ONLY');
  }finally{db.close()}
});

test('knowledge mode fails closed without an authenticated reader, no plain content in DB',()=>{
  const db=setup();try{
    const {candidate}=qualify(db),w=createPilotTaskWorkflow(factory);
    const r=request(candidate.id,{sourceMode:'GRANTED_KNOWLEDGE',payload:{}}),q=approved(db,w,r);
    assert.throws(()=>w.execute(db,q.id,r.payload,owner),/TRUSTED_KNOWLEDGE_READER_REQUIRED/);
    assert.equal(db.prepare('SELECT sources_json FROM pilot_tasks WHERE id=?').get(q.id).sources_json,null);
  }finally{db.close()}
});

test('trusted granted knowledge is scoped to mission and specialty; only digests retained',()=>{
  const db=setup();try{
    const {candidate,profileId}=qualify(db);
    const secret='Private approved knowledge of Riyadh market. Do not persist this content.';
    let called=0;
    const reader=(database,identity)=>{
      called++;
      assert.strictEqual(database,db);
      assert.equal(identity.profileId,profileId);
      assert.equal(identity.world,'business');
      assert.equal(identity.mission,'mission-1');
      return [{id:'version-1',sourceId:'source-1',title:'Market notes',content:secret,version:2,
        specialty:'analysis',mission:'mission-1',checksum:'a'.repeat(64)}];
    };
    const w=createPilotTaskWorkflow(factory,{readAuthorizedKnowledge:reader});
    const r=request(candidate.id,{sourceMode:'GRANTED_KNOWLEDGE',payload:{}}),q=approved(db,w,r);
    const done=w.execute(db,q.id,r.payload,owner);
    assert.equal(called,1);
    assert.equal(done.output.tokens,11);
    assert.equal(done.sourceReferences[0].id,'version-1');
    assert.ok(!JSON.stringify(db.prepare('SELECT * FROM pilot_tasks WHERE id=?').get(q.id)).includes(secret));
    assert.ok(!JSON.stringify(db.prepare('SELECT * FROM pilot_task_audit').all()).includes(secret));
  }finally{db.close()}
});

test('untrusted knowledge records (wrong mission or specialization) are rejected and rolled back',()=>{
  const db=setup();try{
    const {candidate}=qualify(db);
    for(const patch of [{mission:'other'},{specialty:'marketing'},{checksum:'bad'},{version:0}]){
      const r=request(candidate.id,{sourceMode:'GRANTED_KNOWLEDGE',idempotencyKey:'case:'+JSON.stringify(patch),payload:{}});
      const reader=()=>[{id:'v',sourceId:'s',title:'t',content:'sensitive',version:1,mission:'mission-1',specialty:'analysis',checksum:'a'.repeat(64),...patch}];
      const w=createPilotTaskWorkflow(factory,{readAuthorizedKnowledge:reader});
      const q=approved(db,w,r);
      assert.throws(()=>w.execute(db,q.id,r.payload,owner),/UNTRUSTED_KNOWLEDGE_RESULT/);
      assert.equal(db.prepare('SELECT state FROM pilot_tasks WHERE id=?').get(q.id).state,'APPROVED_SANDBOX_ONLY');
    }
  }finally{db.close()}
});

test('rejects attempts to override source text and blocks async/untrusted readers',()=>{
  const db=setup();try{
    const {candidate}=qualify(db),payload={text:'arbitrary fake source'};
    const reader=()=>[{id:'v',sourceId:'s',title:'t',content:'approved',version:1,mission:'mission-1',specialty:'analysis',checksum:'a'.repeat(64)}];
    const w=createPilotTaskWorkflow(factory,{readAuthorizedKnowledge:reader});
    const r=request(candidate.id,{sourceMode:'GRANTED_KNOWLEDGE',payload}),q=approved(db,w,r);
    assert.throws(()=>w.execute(db,q.id,payload,owner),/UNTRUSTED_KNOWLEDGE_OVERRIDE/);
    const w2=createPilotTaskWorkflow(factory,{readAuthorizedKnowledge:async()=>[]});
    assert.throws(()=>w2.execute(db,q.id,payload,owner),/SYNCHRONOUS_KNOWLEDGE_READER_REQUIRED/);
  }finally{db.close()}
});

test('structured field check uses granted source metadata, not untrusted record',()=>{
  const db=setup();try{
    const {candidate}=qualify(db,'STRUCTURED_FIELD_CHECK','g-fields');
    const r=request(candidate.id,{skill:'STRUCTURED_FIELD_CHECK',sourceMode:'GRANTED_KNOWLEDGE',payload:{requiredFields:['sourceId','checksum','date']}});
    const reader=()=>[{id:'v',sourceId:'s',title:'t',content:'approved',version:1,mission:'mission-1',specialty:'analysis',checksum:'a'.repeat(64)}];
    const w=createPilotTaskWorkflow(factory,{readAuthorizedKnowledge:reader});
    const q=approved(db,w,r),out=w.execute(db,q.id,r.payload,owner);
    assert.deepEqual(out.output,{valid:false,missing:['date']});
  }finally{db.close()}
});
