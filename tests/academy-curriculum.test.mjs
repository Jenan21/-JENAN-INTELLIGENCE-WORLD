import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, openStore } from '../src/core.mjs';
import {
  ensureAcademySchema,createAcademyProgram,registerAcademicCandidate,
  enrollAcademicCandidate,startAcademicCourse,completeAcademicCourse,
  recordAcademyExam,
} from '../src/academy/registry.mjs';
import {
  ensureAcademyCurriculumSchema,createAcademyCourse,createAcademyLesson,
  approveAcademyLesson,createAcademyLab,submitAcademyEvidence,
  reviewAcademyEvidence,getCurriculumReadiness,createAcademySkill,
  addAcademyPrerequisite,awardAcademySkill,getSkillReadiness,
} from '../src/academy/curriculum.mjs';
const owner={id:'owner-01',role:'SUPER_ADMIN'};
const reviewer={id:'reviewer-01',role:'ACADEMY_REVIEWER'};
const evaluator={id:'evaluator-01',role:'ACADEMY_EVALUATOR'};
const regular={id:'admin-01',role:'ADMIN'};
function setup(){
  const db=openStore();ensureAcademySchema(db);ensureAcademyCurriculumSchema(db);
  const p=createAcademyProgram(db,{title:'Business sales',specialization:'sales'},owner);
  const course=createAcademyCourse(db,{programId:p.id,title:'Sales Academy',code:'SALES-101'},owner);
  const profile=registerAcademicCandidate(db,{programId:p.id,blueprintId:CATALOG.robots[0].id,
    world:'business',specialization:'sales',mission:'mission-01'},owner);
  return {db,p,course,profile};
}
test('academy course/lesson review and evidence are human-controlled and independent',()=>{
  const {db,course,profile}=setup();
  try{
    const l=createAcademyLesson(db,{courseId:course.id,sequence:1,title:'Sales ethics',
      content:'Documented approved training content',sourceReference:'manual-001'},owner);
    assert.equal(l.approved,false);
    assert.throws(()=>approveAcademyLesson(db,l.id,owner),/Independent reviewer/);
    approveAcademyLesson(db,l.id,reviewer);
    enrollAcademicCandidate(db,profile.id,owner);
    startAcademicCourse(db,profile.id,owner);
    const e=submitAcademyEvidence(db,{kind:'LESSON',itemId:l.id,profileId:profile.id,
      evidenceReference:'manual-test-01'},evaluator);
    assert.equal(e.executed,false);
    assert.equal(getCurriculumReadiness(db,profile.id).lessonsReady,false);
    assert.throws(()=>reviewAcademyEvidence(db,profile.id,l.id,'LESSON',evaluator),/authorization/);
    assert.throws(()=>reviewAcademyEvidence(db,profile.id,l.id,'LESSON',{id:evaluator.id,role:'ACADEMY_REVIEWER'}),/Independent/);
    reviewAcademyEvidence(db,profile.id,l.id,'LESSON',reviewer);
    const r=getCurriculumReadiness(db,profile.id);
    assert.equal(r.lessonsConfigured,1);
    assert.equal(r.lessonsApproved,1);
    assert.equal(r.lessonsReady,true);
    assert.throws(()=>createAcademyLesson(db,{courseId:course.id,sequence:2,title:'X',
      content:'Y',sourceReference:'ref'},regular),/authorization/);
  }finally{db.close();}
});
test("academy's local lab evidence is reviewed manually and never runs a provider",()=>{
  const {db,course,profile}=setup();
  try{
    const lab=createAcademyLab(db,{courseId:course.id,title:'Sales workshop',
      instructions:'Demonstrate customer analysis in offline sandbox',
      rubric:'Human evaluation rubric',sourceReference:'manual-002',
      providerReadiness:'LOCAL_REVIEW'},owner);
    const closed=createAcademyLab(db,{courseId:course.id,title:'Remote workshop',
      instructions:'Not configured',rubric:'Require source',sourceReference:'manual-003'},owner);
    assert.equal(closed.executed,false);
    enrollAcademicCandidate(db,profile.id,owner);
    startAcademicCourse(db,profile.id,owner);
    completeAcademicCourse(db,profile.id,owner);
    recordAcademyExam(db,{profileId:profile.id,assessmentType:'THEORY',
      score:93,evidence:'theory evidence'},evaluator);
    assert.throws(()=>submitAcademyEvidence(db,{profileId:profile.id,itemId:closed.id,
      kind:'LAB',evidenceReference:'unavailable'},evaluator),/not ready/);
    submitAcademyEvidence(db,{profileId:profile.id,itemId:lab.id,kind:'LAB',
      evidenceReference:'manual approval evidence'},evaluator);
    reviewAcademyEvidence(db,profile.id,lab.id,'LAB',reviewer);
    const status=getCurriculumReadiness(db,profile.id);
    assert.equal(status.labsConfigured,2);
    assert.equal(status.labsApproved,1);
    assert.equal(status.labsReady,false);
  }finally{db.close();}
});
test('academy skill passport tracks prerequisites and rejects cycles',()=>{
  const {db,p,profile}=setup();
  try{
    const foundation=createAcademySkill(db,{programId:p.id,code:'intro',title:'Foundation'},owner);
    const advanced=createAcademySkill(db,{programId:p.id,code:'advanced',title:'Advanced'},owner);
    addAcademyPrerequisite(db,advanced.id,foundation.id,owner);
    assert.throws(()=>addAcademyPrerequisite(db,foundation.id,advanced.id,owner),/cycle/);
    assert.throws(()=>awardAcademySkill(db,{profileId:profile.id,skillId:advanced.id,
      level:'QUALIFIED',evidenceReference:'approved'},reviewer),/Prerequisite/);
    awardAcademySkill(db,{profileId:profile.id,skillId:foundation.id,
      level:'QUALIFIED',evidenceReference:'foundation review'},reviewer);
    assert.equal(getSkillReadiness(db,profile.id).qualified,1);
    awardAcademySkill(db,{profileId:profile.id,skillId:advanced.id,
      level:'QUALIFIED',evidenceReference:'advanced review'},reviewer);
    assert.deepEqual(getSkillReadiness(db,profile.id),{required:2,qualified:2,ready:true});
  }finally{db.close();}
});
