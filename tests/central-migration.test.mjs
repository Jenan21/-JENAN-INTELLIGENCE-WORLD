import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, openStore, getOverview } from '../src/core.mjs';
import {
  ensureAcademySchema, createAcademyProgram, registerAcademicCandidate, enrollAcademicCandidate,
  startAcademicCourse, completeAcademicCourse, completeAcademicLab, recordAcademyExam,
  completeRemedialTraining, reviewAcademyCertification, getAcademyProfile, listAcademyAudit,
} from '../src/academy/registry.mjs';
import {
  ensureCentralKnowledgeSchema, createCentralKnowledgeSource, submitCentralKnowledgeVersion,
  reviewCentralKnowledgeVersion, assignCertifiedRobotMission, grantCertifiedRobotKnowledge,
  revokeCentralKnowledgeGrant, retrieveCertifiedRobotKnowledge,
} from '../src/knowledge/registry.mjs';

const owner={id:'owner-01',role:'SUPER_ADMIN'};
const examiner={id:'examiner-01',role:'ACADEMY_EVALUATOR'};
const reviewer={id:'reviewer-01',role:'ACADEMY_REVIEWER'};
const knowledgeReviewer={id:'knowledge-reviewer-01',role:'KNOWLEDGE_REVIEWER'};
const member={id:'regular-01',role:'ADMIN'};
const blueprintId=CATALOG.robots[0].id;
const robotQuery=(id,world='business',mission='mission-one')=>({profileId:id,mission,
  principal:{kind:'ROBOT',profileId:id,world,mission}});
const setup=()=>{const db=openStore();ensureAcademySchema(db);ensureCentralKnowledgeSchema(db);return db;};
function newCandidate(db,world='business',mission='mission-one') {
  const course=createAcademyProgram(db,{title:'Sales Expert',specialization:'sales'},owner);
  const candidate=registerAcademicCandidate(db,{programId:course.id,blueprintId,world,
    specialization:'sales',mission},owner);
  return candidate;
}
function qualify(db,id) {
  enrollAcademicCandidate(db,id,owner);
  startAcademicCourse(db,id,owner);
  completeAcademicCourse(db,id,owner);
  recordAcademyExam(db,{profileId:id,assessmentType:'THEORY',score:95,evidence:'Theory evidence reference'},examiner);
  completeAcademicLab(db,id,owner);
  recordAcademyExam(db,{profileId:id,assessmentType:'PRACTICAL',score:95,evidence:'Lab assessment reference'},examiner);
  recordAcademyExam(db,{profileId:id,assessmentType:'BLIND',score:95,evidence:'Blind assessment reference'},examiner);
}

test('academy lifecycle is persistent, reviewed and never activates a robot',()=>{
  const db=setup();
  try {
    const before=getOverview(db);
    const p=newCandidate(db);
    assert.equal(p.executable,false);
    assert.equal(getAcademyProfile(db,p.id).status,'CANDIDATE');
    qualify(db,p.id);
    assert.equal(getAcademyProfile(db,p.id).status,'CERTIFICATION_REVIEW');
    assert.throws(()=>reviewAcademyCertification(db,p.id,examiner),/authorization/);
    assert.throws(()=>reviewAcademyCertification(db,p.id,{id:examiner.id,role:'ACADEMY_REVIEWER'}),/Independent certification reviewer/);
    const result=reviewAcademyCertification(db,p.id,reviewer);
    assert.equal(result.certified,true);
    assert.equal(result.executable,false);
    assert.equal(getAcademyProfile(db,p.id).status,'CERTIFIED');
    assert.equal(getAcademyProfile(db,p.id).certified,true);
    assert.ok(listAcademyAudit(db,owner).length>=8);
    assert.deepEqual(getOverview(db),before); // The existing robot inventory and jobs are unchanged.
  } finally {db.close();}
});
test('academy rejects ordinary administrators, invalid transitions and unreviewed certificates',()=>{
  const db=setup();
  try {
    assert.throws(()=>createAcademyProgram(db,{title:'Sales',specialization:'sales'},member),/authorization/);
    const p=newCandidate(db);
    assert.throws(()=>completeAcademicCourse(db,p.id,owner),/Invalid academy transition/);
    assert.throws(()=>recordAcademyExam(db,{profileId:p.id,assessmentType:'THEORY',score:90,evidence:'ref'},examiner),/not open/);
    assert.throws(()=>reviewAcademyCertification(db,p.id,reviewer),/not ready/);
    assert.equal(getAcademyProfile(db,p.id).certified,false);
  } finally {db.close();}
});
test('academy failed exam requires explicit remedial training and respects rejection',()=>{
  const db=setup();
  try {
    const p=newCandidate(db);
    enrollAcademicCandidate(db,p.id,owner);
    startAcademicCourse(db,p.id,owner);
    completeAcademicCourse(db,p.id,owner);
    const fail=recordAcademyExam(db,{profileId:p.id,assessmentType:'THEORY',score:30,evidence:'failed theory'},examiner);
    assert.equal(fail.status,'REMEDIAL_TRAINING');
    assert.equal(getAcademyProfile(db,p.id).certified,false);
    completeRemedialTraining(db,p.id,'THEORY',owner);
    const second=recordAcademyExam(db,{profileId:p.id,assessmentType:'THEORY',score:40,evidence:'failed second theory'},examiner);
    assert.equal(second.status,'REJECTED');
    assert.throws(()=>completeRemedialTraining(db,p.id,'THEORY',owner),/Invalid academy transition/);
  } finally {db.close();}
});
test('knowledge stays draft until independent review and requires certified robot mission and active grant',()=>{
  const db=setup();
  try {
    const p=newCandidate(db);
    const source=createCentralKnowledgeSource(db,{title:'Operational Sales','specialty':'sales',
      scope:'WORLD',world:'business',licenseClass:'JENAN_OWNED'},owner);
    const v=submitCentralKnowledgeVersion(db,{
      sourceId:source.id,title:'Reviewed sales operations',content:'Restricted, reviewed procedures',
      evidenceStatus:'VERIFIED',origin:'USER_PROVIDED',mission:'mission-one',
      provenance:[{label:'Primary manual',kind:'INTERNAL',reference:'ref-01'}],
    },owner);
    assert.throws(()=>reviewCentralKnowledgeVersion(db,v.id,'APPROVED',owner),/Independent knowledge reviewer/);
    assert.throws(()=>assignCertifiedRobotMission(db,{profileId:p.id,mission:'mission-one'},owner),/Certified academy/);
    qualify(db,p.id);
    reviewAcademyCertification(db,p.id,reviewer);
    assignCertifiedRobotMission(db,{profileId:p.id,mission:'mission-one'},owner);
    assert.deepEqual(retrieveCertifiedRobotKnowledge(db,robotQuery(p.id)),[]);
    reviewCentralKnowledgeVersion(db,v.id,'APPROVED',knowledgeReviewer);
    assert.deepEqual(retrieveCertifiedRobotKnowledge(db,robotQuery(p.id)),[]);
    assert.throws(()=>retrieveCertifiedRobotKnowledge(db,{
      profileId:p.id,mission:'mission-one',principal:{kind:'ROBOT',profileId:'impostor',world:'business',mission:'mission-one'},
    }),/Verified robot principal/);
    const grant=grantCertifiedRobotKnowledge(db,{
      sourceId:source.id,profileId:p.id,mission:'mission-one',
      expiresAt:new Date(Date.now()+3600000).toISOString(),
    },owner);
    assert.equal(retrieveCertifiedRobotKnowledge(db,robotQuery(p.id)).length,1);
    assert.throws(()=>retrieveCertifiedRobotKnowledge(db,robotQuery(p.id,'business','wrong')),/mission differs/);
    assert.throws(()=>grantCertifiedRobotKnowledge(db,{
      sourceId:source.id,profileId:p.id,mission:'mission-one',
      expiresAt:new Date(Date.now()+3600000).toISOString(),
    },owner),/already exists/);
    revokeCentralKnowledgeGrant(db,grant.id,owner);
    assert.deepEqual(retrieveCertifiedRobotKnowledge(db,robotQuery(p.id)),[]);
  } finally {db.close();}
});
test('knowledge checksum detects tampering and drafts never leak to a robot',()=>{
  const db=setup();
  try {
    const p=newCandidate(db);
    qualify(db,p.id);
    reviewAcademyCertification(db,p.id,reviewer);
    assignCertifiedRobotMission(db,{profileId:p.id,mission:'mission-one'},owner);
    const source=createCentralKnowledgeSource(db,{title:'Internal Sales',specialty:'sales',
      scope:'WORLD',world:'business',licenseClass:'JENAN_OWNED'},owner);
    const v=submitCentralKnowledgeVersion(db,{sourceId:source.id,title:'Trusted note',
      content:'approved statement',evidenceStatus:'VERIFIED',origin:'INTERNAL',
      provenance:[{label:'document',reference:'ref-02',kind:'DOC'}]},owner);
    assert.throws(()=>grantCertifiedRobotKnowledge(db,{
      sourceId:source.id,profileId:p.id,mission:'mission-one',
      expiresAt:new Date(Date.now()+3600000).toISOString(),
    },owner),/not approved/);
    reviewCentralKnowledgeVersion(db,v.id,'APPROVED',knowledgeReviewer);
    grantCertifiedRobotKnowledge(db,{sourceId:source.id,profileId:p.id,mission:'mission-one',
      expiresAt:new Date(Date.now()+3600000).toISOString()},owner);
    assert.equal(retrieveCertifiedRobotKnowledge(db,robotQuery(p.id)).length,1);
    db.prepare('UPDATE central_knowledge_versions SET content=? WHERE id=?').run('tampered',v.id);
    assert.deepEqual(retrieveCertifiedRobotKnowledge(db,robotQuery(p.id)),[]);
  } finally {db.close();}
});
test('knowledge world segregation blocks cross-world grants even for certified candidates',()=>{
  const db=setup();
  try {
    const p=newCandidate(db,'market','mission-one');
    qualify(db,p.id);
    reviewAcademyCertification(db,p.id,reviewer);
    assignCertifiedRobotMission(db,{profileId:p.id,mission:'mission-one'},owner);
    const source=createCentralKnowledgeSource(db,{title:'Business-only Sales',specialty:'sales',
      scope:'WORLD',world:'business',licenseClass:'JENAN_OWNED'},owner);
    const v=submitCentralKnowledgeVersion(db,{sourceId:source.id,title:'Verified',content:'Private source',
      evidenceStatus:'VERIFIED',origin:'INTERNAL',provenance:[{label:'document',reference:'ref-03',kind:'DOC'}]},owner);
    reviewCentralKnowledgeVersion(db,v.id,'APPROVED',knowledgeReviewer);
    assert.throws(()=>grantCertifiedRobotKnowledge(db,{
      sourceId:source.id,profileId:p.id,mission:'mission-one',expiresAt:new Date(Date.now()+3600000).toISOString(),
    },owner),/world mismatch/);
    assert.deepEqual(retrieveCertifiedRobotKnowledge(db,robotQuery(p.id,'market')),[]);
  } finally {db.close();}
});
