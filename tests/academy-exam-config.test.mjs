import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, openStore } from '../src/core.mjs';
import {
  ensureAcademySchema,createAcademyProgram,registerAcademicCandidate,
  enrollAcademicCandidate,startAcademicCourse,completeAcademicCourse,
  recordAcademyExam,completeRemedialTraining,getAcademyProfile,
} from '../src/academy/registry.mjs';
const owner={id:'owner',role:'SUPER_ADMIN'};
const evaluator={id:'evaluator',role:'ACADEMY_EVALUATOR'};
test('ported configurable exam score, max attempts and critical gates survive in SQLite',()=>{
  const db=openStore();
  try{
    ensureAcademySchema(db);
    const pg=createAcademyProgram(db,{title:'Sales',specialization:'sales',
      examDefinitions:[{assessmentType:'THEORY',passingScore:85,maxAttempts:3,critical:false}]},owner);
    const p=registerAcademicCandidate(db,{programId:pg.id,blueprintId:CATALOG.robots[0].id,
      world:'business',specialization:'sales'},owner);
    enrollAcademicCandidate(db,p.id,owner);
    startAcademicCourse(db,p.id,owner);
    completeAcademicCourse(db,p.id,owner);
    const failed=recordAcademyExam(db,{profileId:p.id,assessmentType:'THEORY',score:84,evidence:'assessment-1'},evaluator);
    assert.equal(failed.outcome,'FAILED');
    assert.equal(failed.status,'REMEDIAL_TRAINING');
    completeRemedialTraining(db,p.id,'THEORY',owner);
    const passed=recordAcademyExam(db,{profileId:p.id,assessmentType:'THEORY',score:85,evidence:'assessment-2'},evaluator);
    assert.equal(passed.outcome,'PASSED');
    assert.equal(passed.status,'LAB');
    assert.equal(getAcademyProfile(db,p.id).certified,false);
  }finally{db.close();}
});
test('academy refuses missing required examinations and invalid thresholds',()=>{
  const db=openStore();
  try{
    ensureAcademySchema(db);
    assert.throws(()=>createAcademyProgram(db,{title:'Invalid',specialization:'sales',
      requiredExams:['THEORY','PRACTICAL']},owner),/must require/);
    assert.throws(()=>createAcademyProgram(db,{title:'Invalid',specialization:'sales',
      examDefinitions:[{assessmentType:'THEORY',passingScore:150}]},owner),/threshold/);
  }finally{db.close();}
});
