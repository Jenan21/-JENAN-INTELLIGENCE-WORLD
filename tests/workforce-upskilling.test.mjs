import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore,getOverview} from '../src/core.mjs';
import {ensureDocumentCenterSchema,documentCenterSnapshot} from '../src/documents/center.mjs';
import {
  TRAINING_PROGRAM,ensureWorkforceTrainingSchema,enrollExistingRobot,
  recordTrainingCapstone,reviewTrainingPilotEligibility,getWorkforceTrainingSnapshot,
} from '../src/academy/workforce-upskilling.mjs';

const owner={id:'owner-robot-training',role:'SUPER_ADMIN'};
const reviewer={id:'qa-reviewer',role:'ACADEMY_EVALUATOR'};
const outsider={id:'normal-admin',role:'ADMIN'};
const source=i=>({id:i,status:'ACTIVE',specialization:'general'});
const trustedAdapter=async id=>source(id);
function setup(){const db=openStore();ensureWorkforceTrainingSchema(db);ensureDocumentCenterSchema(db);return db;}
test('37 slots are organized as seven teams of five and two reserved oversight roles',()=>{
  assert.equal(TRAINING_PROGRAM.teams.length,7);
  assert.equal(TRAINING_PROGRAM.teams.reduce((sum,t)=>sum+t.seats,0),35);
  assert.equal(TRAINING_PROGRAM.oversightRoles.length,2);
  assert.equal(TRAINING_PROGRAM.targetPopulation,37);
  assert.ok(TRAINING_PROGRAM.teams.every(t=>t.practice.length===3&&t.gate.length>=3));
});
test('enrollment needs verified source roster and never creates model calls or executable robots',async()=>{
  const db=setup();
  try{
    const before=getOverview(db);
    await assert.rejects(enrollExistingRobot(db,{sourceRobotId:'bot-1',teamId:'TEAM-01'},owner),
      /Read-only live robot verification required/);
    await assert.rejects(enrollExistingRobot(db,{sourceRobotId:'bot-1',teamId:'TEAM-01'},outsider,
      {lookupSourceRobot:trustedAdapter}),/Training permission denied/);
    await assert.rejects(enrollExistingRobot(db,{sourceRobotId:'bot-1',teamId:'TEAM-01'},owner,
      {lookupSourceRobot:async()=>null}),/Source roster verification failed/);
    const first=await enrollExistingRobot(db,{sourceRobotId:'bot-1',teamId:'TEAM-01'},owner,
      {lookupSourceRobot:trustedAdapter});
    assert.equal(first.status,'BASELINE_REQUIRED');
    assert.equal(first.runtimeActivated,false);
    await assert.rejects(enrollExistingRobot(db,{sourceRobotId:'bot-1',teamId:'TEAM-02'},owner,
      {lookupSourceRobot:trustedAdapter}),/already assigned/);
    for(let i=2;i<=5;i++){
      await enrollExistingRobot(db,{sourceRobotId:'bot-'+i,teamId:'TEAM-01'},owner,
        {lookupSourceRobot:trustedAdapter});
    }
    await assert.rejects(enrollExistingRobot(db,{sourceRobotId:'bot-6',teamId:'TEAM-01'},owner,
      {lookupSourceRobot:trustedAdapter}),/team is full/);
    assert.equal(getWorkforceTrainingSnapshot(db,owner).groups[0].assigned,5);
    assert.equal(documentCenterSnapshot(db,owner).totalDocuments,5);
    assert.deepEqual(getOverview(db),before);
  }finally{db.close();}
});
test('professional training needs all three independently reviewed capstones and mandatory gates',async()=>{
  const db=setup();
  try{
    const enrolled=await enrollExistingRobot(db,{sourceRobotId:'bot-prototype',teamId:'TEAM-01'},owner,
      {lookupSourceRobot:trustedAdapter});
    assert.throws(()=>reviewTrainingPilotEligibility(db,enrolled.id,owner),/three specialist capstones/);
    const team=TRAINING_PROGRAM.teams[0];
    for(let i=0;i<3;i++){
      const rubric={professionalQuality:96,correctness:94,security:96,
        documentation:90,independentReview:95};
      const gates=Object.fromEntries(team.gate.map(k=>[k,true]));
      if(i===0)gates.accessibility=false;
      const assessed=recordTrainingCapstone(db,{
        enrollmentId:enrolled.id,capstoneIndex:i,
        artifactReference:'sandbox-pr-'+i,testReference:'local-test-report-'+i,
        rubric,gates,
      },reviewer);
      assert.equal(assessed.passed,i!==0);
    }
    assert.throws(()=>reviewTrainingPilotEligibility(db,enrolled.id,owner),/three specialist capstones/);
    assert.equal(getWorkforceTrainingSnapshot(db,owner).groups[0].pilotEligible,0);
    assert.equal(documentCenterSnapshot(db,owner).totalDocuments,4);
  }finally{db.close();}
});
test('high-quality evidence can grant only non-executable pilot eligibility',async()=>{
  const db=setup();
  try{
    const enrolled=await enrollExistingRobot(db,{sourceRobotId:'bot-high-quality',teamId:'TEAM-02'},owner,
      {lookupSourceRobot:trustedAdapter});
    const team=TRAINING_PROGRAM.teams[1];
    for(let i=0;i<team.practice.length;i++){
      const gates=Object.fromEntries(team.gate.map(k=>[k,true]));
      const r=recordTrainingCapstone(db,{
        enrollmentId:enrolled.id,capstoneIndex:i,artifactReference:'verified-pr-'+i,
        testReference:'test-run-'+i,rubric:{professionalQuality:98,correctness:98,
          security:97,documentation:92,independentReview:95},gates,
      },reviewer);
      assert.equal(r.passed,true);
    }
    assert.throws(()=>reviewTrainingPilotEligibility(db,enrolled.id,reviewer),/Training permission denied|independent of evaluator/);
    const result=reviewTrainingPilotEligibility(db,enrolled.id,owner);
    assert.equal(result.status,'PILOT_ELIGIBLE_NOT_ACTIVATED');
    assert.equal(result.modelCallsAuthorized,false);
    assert.equal(result.robotActivated,false);
    assert.equal(getWorkforceTrainingSnapshot(db,owner).groups[1].pilotEligible,1);
    assert.equal(documentCenterSnapshot(db,owner).totalDocuments,5);
  }finally{db.close();}
});
