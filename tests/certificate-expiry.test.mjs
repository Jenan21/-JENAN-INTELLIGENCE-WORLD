import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG,openStore } from '../src/core.mjs';
import {
  ensureAcademySchema,createAcademyProgram,registerAcademicCandidate,
  enrollAcademicCandidate,startAcademicCourse,completeAcademicCourse,
  completeAcademicLab,recordAcademyExam,reviewAcademyCertification,getAcademyProfile,
} from '../src/academy/registry.mjs';
import { ensureCentralKnowledgeSchema,assignCertifiedRobotMission } from '../src/knowledge/registry.mjs';
import { ensureFactorySchema,createFactoryBatch,attachCertifiedCandidate } from '../src/factory/production-service.mjs';
const owner={id:'owner',role:'SUPER_ADMIN'};
const teacher={id:'teacher',role:'ACADEMY_EVALUATOR'};
const reviewer={id:'reviewer',role:'ACADEMY_REVIEWER'};
test('expired academy certificate blocks both knowledge mission assignment and factory candidate attachment',()=>{
  const db=openStore();
  try{
    ensureAcademySchema(db);ensureCentralKnowledgeSchema(db);ensureFactorySchema(db);
    const program=createAcademyProgram(db,{title:'Sales',specialization:'sales'},owner);
    const p=registerAcademicCandidate(db,{programId:program.id,blueprintId:CATALOG.robots[0].id,
      world:'business',specialization:'sales',mission:'m'},owner);
    enrollAcademicCandidate(db,p.id,owner);
    startAcademicCourse(db,p.id,owner);
    completeAcademicCourse(db,p.id,owner);
    recordAcademyExam(db,{profileId:p.id,assessmentType:'THEORY',score:90,evidence:'theory'},teacher);
    completeAcademicLab(db,p.id,owner);
    recordAcademyExam(db,{profileId:p.id,assessmentType:'PRACTICAL',score:90,evidence:'practical'},teacher);
    recordAcademyExam(db,{profileId:p.id,assessmentType:'BLIND',score:90,evidence:'blind'},teacher);
    reviewAcademyCertification(db,p.id,reviewer,{validityDays:1});
    assert.equal(getAcademyProfile(db,p.id).certified,true);
    const batch=createFactoryBatch(db,{idempotencyKey:'batch-expiry',world:'business',
      specialization:'sales',blueprintId:CATALOG.robots[0].id,mission:'m',quantity:1},owner);
    db.prepare('UPDATE academy_certifications SET expires_at=? WHERE profile_id=?').run('2020-01-01T00:00:00.000Z',p.id);
    assert.equal(getAcademyProfile(db,p.id).certified,false);
    assert.throws(()=>assignCertifiedRobotMission(db,{profileId:p.id,mission:'m'},owner),/Certified academy/);
    assert.throws(()=>attachCertifiedCandidate(db,batch.id,p.id,owner),/certification required/);
  }finally{db.close();}
});
