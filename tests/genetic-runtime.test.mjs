import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createGeneticPilotFactory, ensureGeneticRuntimeSchema, executeLocalPilotSkill } from '../src/factory/genetic-runtime.mjs';

const catalog = {
  genes: [
    {id:'gene-a',status:'SPEC_ONLY',execution_permissions_granted:false},
    {id:'gene-b',status:'SPEC_ONLY',execution_permissions_granted:false},
    {id:'gene-c',status:'SPEC_ONLY',execution_permissions_granted:false},
    {id:'gene-e',status:'SPEC_ONLY',execution_permissions_granted:false},
    {id:'danger',status:'SPEC_ONLY',execution_permissions_granted:true},
  ],
  robots: [
    {id:'blueprint-1',genes:['gene-a','gene-b','gene-c']},
    {id:'blueprint-2',genes:['gene-e']},
  ],
};
const factory = createGeneticPilotFactory(catalog);
const owner={id:'owner-1',role:'SUPER_ADMIN'};
const academyReviewer={id:'academy-reviewer-2',role:'ACADEMY_REVIEWER'};
const knowledgeReviewer={id:'knowledge-reviewer-3',role:'KNOWLEDGE_REVIEWER'};
const evaluator={id:'evaluator-4',role:'ACADEMY_EVALUATOR'};
const intruder={id:'intruder',role:'STAFF'};
function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  ensureGeneticRuntimeSchema(db);
  db.exec(`
    CREATE TABLE academy_profiles(id TEXT PRIMARY KEY,blueprint_id TEXT NOT NULL,world TEXT NOT NULL,specialization TEXT NOT NULL,status TEXT NOT NULL);
    CREATE TABLE academy_certifications(id TEXT PRIMARY KEY,profile_id TEXT NOT NULL,status TEXT NOT NULL,reviewer_id TEXT NOT NULL,expires_at TEXT NOT NULL);
  `);
  return db;
}
function bind(db, geneId, skill) {
  factory.proposeGeneSkill(db,{geneId,skill,evidenceReference:'local checked mapping evidence for '+geneId},owner);
  return factory.reviewGeneSkill(db,geneId,{approve:true,evidenceReference:'independent local review '+geneId},knowledgeReviewer);
}
function candidate(db,genes=['gene-a']) {
  return factory.compilePilotCandidate(db,{blueprintId:'blueprint-1',geneIds:genes,world:'business',specialization:'analysis'},owner);
}
function academy(db,{id='profile-1',blueprintId='blueprint-1',world='business',specialization='analysis',reviewerId='academy-reviewer-2',expiresAt='2999-01-01T00:00:00Z'}={}) {
  db.prepare('INSERT INTO academy_profiles VALUES(?,?,?,?,?)').run(id,blueprintId,world,specialization,'CERTIFIED');
  db.prepare('INSERT INTO academy_certifications VALUES(?,?,?,?,?)').run('cert-'+id,id,'CERTIFIED',reviewerId,expiresAt);
  return id;
}

test('gene specifications are not executable without independent binding',()=>{
  const db=setup();
  try{
    assert.throws(()=>factory.proposeGeneSkill(db,{geneId:'danger',skill:'TEXT_METRICS',evidenceReference:'test'},owner),/GENE_NOT_A_VERIFIABLE_SPEC/);
    assert.throws(()=>factory.proposeGeneSkill(db,{geneId:'gene-a',skill:'NETWORK_FETCH',evidenceReference:'test'},owner),/SKILL_NOT_ALLOWLISTED/);
    assert.throws(()=>factory.proposeGeneSkill(db,{geneId:'gene-a',skill:'TEXT_METRICS',evidenceReference:'test'},intruder),/UNAUTHORIZED_ACTOR/);
    assert.throws(()=>candidate(db),/UNVERIFIED_GENE_CAPABILITY/);
    factory.proposeGeneSkill(db,{geneId:'gene-a',skill:'TEXT_METRICS',evidenceReference:'test'},owner);
    assert.throws(()=>factory.reviewGeneSkill(db,'gene-a',{approve:true,evidenceReference:'test'},owner),/UNAUTHORIZED_ACTOR/);
    assert.throws(()=>candidate(db),/UNVERIFIED_GENE_CAPABILITY/);
    factory.reviewGeneSkill(db,'gene-a',{approve:true,evidenceReference:'reviewed'},knowledgeReviewer);
    const pilot=candidate(db);
    assert.equal(pilot.sandboxExecutable,true);
    assert.equal(pilot.liveAIExecutable,false);
    assert.equal(pilot.scope,'LIMITED_BLUEPRINT_SUBSET');
    assert.equal(factory.pilotSnapshot(db,owner).productionRobotsCreated,0);
  }finally{db.close()}
});

test('mapping may only use genes from requested blueprint',()=>{
  const db=setup();
  try{
    bind(db,'gene-e','TEXT_METRICS');
    assert.throws(()=>candidate(db,['gene-e']),/GENE_OUTSIDE_BLUEPRINT/);
    assert.throws(()=>candidate(db,['gene-a','gene-a']),/DUPLICATE_GENE_IDS/);
  }finally{db.close()}
});

test('sandbox local skills run and emit actual deterministic evidence, no external providers',()=>{
  const db=setup();
  try{
    bind(db,'gene-a','TEXT_METRICS');bind(db,'gene-b','KEYWORD_MATCH');bind(db,'gene-c','STRUCTURED_FIELD_CHECK');
    const pilot=candidate(db,['gene-a','gene-b','gene-c']);
    assert.equal(pilot.scope,'ALL_BLUEPRINT_SPECS_MAPPED_TO_LOCAL_SKILLS');
    const metricsInput={text:'جنان برو تساعد المنشآت'};
    const expected=executeLocalPilotSkill('TEXT_METRICS',metricsInput);
    assert.equal(expected.tokens,4);
    const result=factory.runSandboxExperiment(db,pilot.id,{caseId:'case-1',skill:'TEXT_METRICS',payload:metricsInput,expectedOutput:expected},evaluator);
    assert.equal(result.passed,true);
    assert.equal(result.output.tokens,4);
    assert.equal(result.externalModelCalls,0);
    const keywordInput={text:'جنان برو تعمل',keywords:['جنان','فشل']};
    const k=factory.runSandboxExperiment(db,pilot.id,{caseId:'case-2',skill:'KEYWORD_MATCH',payload:keywordInput,expectedOutput:{matches:['جنان'],total:1}},evaluator);
    assert.equal(k.passed,true);
    const f=factory.runSandboxExperiment(db,pilot.id,{caseId:'case-3',skill:'STRUCTURED_FIELD_CHECK',payload:{record:{name:'A'},requiredFields:['name','date']},expectedOutput:{valid:false,missing:['date']}},evaluator);
    assert.equal(f.passed,true);
    assert.equal(factory.pilotSnapshot(db,owner).sandboxExecutions,3);
    assert.throws(()=>factory.runSandboxExperiment(db,pilot.id,{caseId:'reject',skill:'NETWORK_FETCH',payload:{text:'x'},expectedOutput:{}},evaluator),/SKILL_NOT_IN_CANDIDATE/);
  }finally{db.close()}
});

test('academy certification plus actual passing sandbox evidence is required for pilot eligibility',()=>{
  const db=setup();
  try{
    bind(db,'gene-a','TEXT_METRICS');
    const pilot=candidate(db);
    const profileId=academy(db);
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner),/CERTIFICATION_SUITE_REQUIRED/);
    const bad=factory.runSandboxExperiment(db,pilot.id,{caseId:'wrong',skill:'TEXT_METRICS',payload:{text:'one two'},expectedOutput:{characters:3}},evaluator);
    assert.equal(bad.passed,false);
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner),/CERTIFICATION_SUITE_REQUIRED/);
    const correct=factory.runSandboxExperiment(db,pilot.id,{caseId:'correct',skill:'TEXT_METRICS',payload:{text:'one two'},expectedOutput:{characters:7,tokens:2,nonempty:true}},evaluator);
    assert.equal(correct.passed,true);
    // User-supplied expectations can never qualify a candidate.
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner),/CERTIFICATION_SUITE_REQUIRED/);
    const suite=factory.runCertificationSuite(db,pilot.id,'TEXT_METRICS',evaluator);
    assert.equal(suite.allPassed,true);
    assert.equal(suite.total,3);
    const q=factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner);
    assert.equal(q.state,'PILOT_ELIGIBLE_NOT_ACTIVATED');
    assert.equal(q.productionActivated,false);
    const readiness=factory.inspectPilotReadiness(db,pilot.id,owner);
    assert.deepEqual(readiness.skills,['TEXT_METRICS']);
    assert.equal(readiness.usableInProduction,false);
    assert.equal(factory.pilotSnapshot(db,owner).productionRobotsCreated,0);
    assert.throws(()=>factory.runSandboxExperiment(db,pilot.id,{caseId:'too-late',skill:'TEXT_METRICS',payload:{text:'x'}},evaluator),/SANDBOX_STAGE_CLOSED/);
  }finally{db.close()}
});

test('untrusted scope, expired certificate, or self-certified review is rejected',()=>{
  const db=setup();
  try{
    bind(db,'gene-a','TEXT_METRICS');
    const pilot=candidate(db);
    const expected=executeLocalPilotSkill('TEXT_METRICS',{text:'hello'});
    factory.runSandboxExperiment(db,pilot.id,{caseId:'checked',skill:'TEXT_METRICS',payload:{text:'hello'},expectedOutput:expected},evaluator);
    const p1=academy(db,{id:'foreign',world:'other'});
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:p1},owner),/ACADEMY_PROFILE_SCOPE_MISMATCH/);
    const p2=academy(db,{id:'expired',expiresAt:'2000-01-01T00:00:00Z'});
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:p2},owner),/ACADEMY_CERTIFICATION_REQUIRED/);
    const p3=academy(db,{id:'self-reviewed',reviewerId:owner.id});
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:p3},owner),/INDEPENDENT_CERTIFICATION_REQUIRED/);
    assert.equal(factory.pilotSnapshot(db,owner).candidateStates[0].state,'COMPILED_SANDBOX_ONLY');
  }finally{db.close()}
});

test('tampered manifests are refused and raw input is not stored in evidence ledger',()=>{
  const db=setup();
  try{
    bind(db,'gene-a','TEXT_METRICS');
    const pilot=candidate(db);
    db.prepare('UPDATE genetic_pilot_candidates SET manifest_json=? WHERE id=?').run('{"skills":["NETWORK_FETCH"]}',pilot.id);
    assert.throws(()=>factory.runSandboxExperiment(db,pilot.id,{caseId:'bad',skill:'TEXT_METRICS',payload:{text:'secret'}},evaluator),/MANIFEST_INTEGRITY_FAILURE/);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM genetic_pilot_experiments').get().n,0);
  }finally{db.close()}
});

test('owner emergency revocation prevents future sandbox execution for compiled candidates',()=>{
  const db=setup();
  try {
    bind(db,'gene-a','TEXT_METRICS');
    const pilot=candidate(db);
    const before=factory.runSandboxExperiment(db,pilot.id,{caseId:'before',skill:'TEXT_METRICS',payload:{text:'ok'},expectedOutput:{characters:2,tokens:1,nonempty:true}},evaluator);
    assert.equal(before.passed,true);
    const revoked=factory.revokeGeneSkill(db,'gene-a','incorrect capability mapping',owner);
    assert.equal(revoked.state,'REJECTED');
    assert.throws(()=>factory.runSandboxExperiment(db,pilot.id,{caseId:'after',skill:'TEXT_METRICS',payload:{text:'ok'}},evaluator),/GENE_CAPABILITY_REVOKED/);
    assert.equal(factory.pilotSnapshot(db,owner).sandboxExecutions,1);
  }finally{db.close()}
});

test('hard-coded qualification suite cannot be fabricated by an operator supplying expected output',()=>{
  const db=setup();
  try {
    bind(db,'gene-a','TEXT_METRICS');
    const pilot=candidate(db);const profileId=academy(db);
    for(let i=0;i<4;i++){
      const payload={text:'fake evidence '+i};
      factory.runSandboxExperiment(db,pilot.id,{caseId:'fake-'+i,skill:'TEXT_METRICS',payload,
        expectedOutput:executeLocalPilotSkill('TEXT_METRICS',payload)},evaluator);
    }
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner),/CERTIFICATION_SUITE_REQUIRED/);
    assert.throws(()=>factory.runCertificationSuite(db,pilot.id,'TEXT_METRICS',owner),/UNAUTHORIZED_ACTOR/);
    const result=factory.runCertificationSuite(db,pilot.id,'TEXT_METRICS',evaluator);
    assert.equal(result.passed,3);
    assert.throws(()=>factory.runCertificationSuite(db,pilot.id,'TEXT_METRICS',evaluator),/SUITE_ALREADY_RECORDED/);
    const q=factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner);
    assert.equal(q.state,'PILOT_ELIGIBLE_NOT_ACTIVATED');
  }finally{db.close()}
});

test('multi-skill candidate needs independently evaluated suite for every capability',()=>{
  const db=setup();
  try {
    bind(db,'gene-a','TEXT_METRICS');bind(db,'gene-b','KEYWORD_MATCH');bind(db,'gene-c','STRUCTURED_FIELD_CHECK');
    const pilot=candidate(db,['gene-a','gene-b','gene-c']);
    const profileId=academy(db);
    factory.runCertificationSuite(db,pilot.id,'TEXT_METRICS',evaluator);
    factory.runCertificationSuite(db,pilot.id,'KEYWORD_MATCH',evaluator);
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner),/CERTIFICATION_SUITE_REQUIRED/);
    const third=factory.runCertificationSuite(db,pilot.id,'STRUCTURED_FIELD_CHECK',evaluator);
    assert.equal(third.allPassed,true);
    const result=factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner);
    assert.equal(result.productionActivated,false);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM genetic_pilot_certification_cases').get().n,9);
  }finally{db.close()}
});

test('tampering with test evidence is detected before qualification',()=>{
  const db=setup();
  try {
    bind(db,'gene-a','TEXT_METRICS');
    const pilot=candidate(db);const profileId=academy(db);
    factory.runCertificationSuite(db,pilot.id,'TEXT_METRICS',evaluator);
    db.prepare('UPDATE genetic_pilot_certification_cases SET actual_digest=? WHERE candidate_id=? AND case_id=?')
      .run('0'.repeat(64),pilot.id,'arabic-unicode');
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner),/CERTIFICATION_SUITE_INVALID/);
  }finally{db.close()}
});

test('certified pilot remains non-production and loses readiness on gene revocation or expired certificate',()=>{
  const db=setup();
  try {
    bind(db,'gene-a','TEXT_METRICS');
    const pilot=candidate(db);const profileId=academy(db);
    factory.runCertificationSuite(db,pilot.id,'TEXT_METRICS',evaluator);
    factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner);
    assert.equal(factory.inspectPilotReadiness(db,pilot.id,owner).usableInProduction,false);
    db.prepare('UPDATE academy_certifications SET expires_at=? WHERE profile_id=?').run('2000-01-01T00:00:00Z',profileId);
    assert.throws(()=>factory.inspectPilotReadiness(db,pilot.id,owner),/ACADEMY_CERTIFICATION_REQUIRED/);
    db.prepare('UPDATE academy_certifications SET expires_at=? WHERE profile_id=?').run('2999-01-01T00:00:00Z',profileId);
    factory.revokeGeneSkill(db,'gene-a','emergency revocation',owner);
    assert.throws(()=>factory.inspectPilotReadiness(db,pilot.id,owner),/GENE_CAPABILITY_REVOKED/);
  }finally{db.close()}
});

test('pilot qualification refuses evaluation from the approver itself even if row was altered',()=>{
  const db=setup();
  try {
    bind(db,'gene-a','TEXT_METRICS');const pilot=candidate(db);const profileId=academy(db);
    factory.runCertificationSuite(db,pilot.id,'TEXT_METRICS',evaluator);
    db.prepare('UPDATE genetic_pilot_certification_cases SET evaluated_by=? WHERE candidate_id=?').run(owner.id,pilot.id);
    assert.throws(()=>factory.qualifyCandidateWithAcademy(db,pilot.id,{academyProfileId:profileId},owner),/CERTIFICATION_SUITE_INVALID/);
  }finally{db.close()}
});
