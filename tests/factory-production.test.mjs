import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, openStore, getOverview } from '../src/core.mjs';
import {
  ensureAcademySchema, createAcademyProgram, registerAcademicCandidate,
  enrollAcademicCandidate, startAcademicCourse, completeAcademicCourse, completeAcademicLab,
  recordAcademyExam, reviewAcademyCertification,
} from '../src/academy/registry.mjs';
import {
  ensureFactorySchema, createFactoryBatch, attachCertifiedCandidate,
  submitFactoryBatchForReview, approveFactoryBatchPlan, readFactoryBatch,
  inspectFactoryCapacity,
} from '../src/factory/production-service.mjs';

const owner={id:'owner-one',role:'SUPER_ADMIN'};
const examiner={id:'teacher',role:'ACADEMY_EVALUATOR'};
const reviewer={id:'different-reviewer',role:'ACADEMY_REVIEWER'};
const admin={id:'ordinary-admin',role:'ADMIN'};
const blueprintId=CATALOG.robots[0].id;
function candidate(db,programId,mission='m-sales'){
  return registerAcademicCandidate(db,{blueprintId,programId,world:'business',
    specialization:'sales',mission},owner);
}
function qualify(db,id){
  enrollAcademicCandidate(db,id,owner);
  startAcademicCourse(db,id,owner);
  completeAcademicCourse(db,id,owner);
  recordAcademyExam(db,{profileId:id,assessmentType:'THEORY',score:90,evidence:'Theory pass'},examiner);
  completeAcademicLab(db,id,owner);
  recordAcademyExam(db,{profileId:id,assessmentType:'PRACTICAL',score:90,evidence:'Lab pass'},examiner);
  recordAcademyExam(db,{profileId:id,assessmentType:'BLIND',score:90,evidence:'Independent blind check'},examiner);
  return reviewAcademyCertification(db,id,reviewer);
}

test('factory cannot associate or approve unqualified candidates or run robots',()=>{
  const db=openStore();
  try{
    ensureAcademySchema(db);ensureFactorySchema(db);
    const before=getOverview(db);
    const p=createAcademyProgram(db,{title:'Sales specialist',specialization:'sales'},owner);
    const c=candidate(db,p.id);
    const b=createFactoryBatch(db,{idempotencyKey:'batch-01',world:'business',
      specialization:'sales',mission:'m-sales',blueprintId,quantity:1},owner);
    assert.equal(b.created,true);
    assert.equal(b.status,'DRAFT');
    assert.equal(b.executableRobotsCreated,0);
    assert.throws(()=>attachCertifiedCandidate(db,b.id,c.id,owner),/Independent academy certification/);
    assert.throws(()=>submitFactoryBatchForReview(db,b.id,owner),/uncertified\/unassigned/);
    qualify(db,c.id);
    const attached=attachCertifiedCandidate(db,b.id,c.id,owner);
    assert.deepEqual(attached.candidateProfileIds,[c.id]);
    const submitted=submitFactoryBatchForReview(db,b.id,owner);
    assert.equal(submitted.status,'AWAITING_OWNER_REVIEW');
    const approved=approveFactoryBatchPlan(db,b.id,owner);
    assert.equal(approved.status,'PLAN_APPROVED_NOT_EXECUTABLE');
    assert.equal(approved.activatedRobots,0);
    assert.deepEqual(getOverview(db),before); // no inventory, orders or active robots changed
    assert.throws(()=>approveFactoryBatchPlan(db,b.id,owner),/not awaiting approval/);
    const same=createFactoryBatch(db,{idempotencyKey:'batch-01',world:'business',
      specialization:'sales',mission:'m-sales',blueprintId,quantity:1},owner);
    assert.equal(same.created,false);
    assert.equal(same.id,b.id);
  } finally{db.close();}
});
test('factory rejects ordinary admins, idempotency changes and wrong mission',()=>{
  const db=openStore();
  try{
    ensureAcademySchema(db);ensureFactorySchema(db);
    const p=createAcademyProgram(db,{title:'Sales specialist',specialization:'sales'},owner);
    const wrong=candidate(db,p.id,'other-mission');
    qualify(db,wrong.id);
    const details={idempotencyKey:'batch-02',world:'business',
      specialization:'sales',mission:'m-sales',blueprintId,quantity:1};
    assert.throws(()=>createFactoryBatch(db,details,admin),/authorization/);
    const b=createFactoryBatch(db,details,owner);
    assert.throws(()=>createFactoryBatch(db,{...details,quantity:2},owner),/Idempotency conflict/);
    assert.throws(()=>attachCertifiedCandidate(db,b.id,wrong.id,owner),/does not match/);
    assert.deepEqual(readFactoryBatch(db,b.id).candidateProfileIds,[]);
    const planning=inspectFactoryCapacity(db,{world:'business',blueprintId,
      specialization:'sales',mission:'m-sales',quantity:1});
    assert.equal(planning.mode,'DRY_RUN');
    assert.equal(planning.executableRobotsCreated,0);
  } finally{db.close();}
});
