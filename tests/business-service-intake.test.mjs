import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/core.mjs';
import {
  loadBusinessServicesPackage, planBusinessKnowledgeIntake, stageBusinessKnowledgeDrafts,
} from '../src/knowledge/business-service-intake.mjs';
import { reviewCentralKnowledgeVersion } from '../src/knowledge/registry.mjs';

const owner={id:'owner-intake-review',role:'SUPER_ADMIN'};
const reviewer={id:'independent-reviewer',role:'KNOWLEDGE_REVIEWER'};

test('previewing knowledge requires no database and covers nine services',()=>{
  const p=planBusinessKnowledgeIntake();
  assert.equal(p.mode,'DRAFT_REVIEW_ONLY');
  assert.equal(p.count,9);
  assert.equal(p.services.length,9);
  assert.equal(p.executed,false);
  assert.ok(/^[0-9a-f]{64}$/.test(p.checksum));
  assert.equal(loadBusinessServicesPackage().services.length,9);
});

test('only a privileged actor can stage the service knowledge',()=>{
  const db=openStore(':memory:');
  try{
    assert.throws(()=>stageBusinessKnowledgeDrafts(db,{id:'visitor',role:'ADMIN'}),/SUPER_ADMIN/);
    assert.throws(()=>stageBusinessKnowledgeDrafts(db,{}),/SUPER_ADMIN/);
  } finally {db.close();}
});

test('stage nine private, unverified drafts without publication, robot activation or duplicate imports',()=>{
  const db=openStore(':memory:');
  try {
    const first=stageBusinessKnowledgeDrafts(db,owner);
    assert.equal(first.imported,9);
    assert.equal(first.created,9);
    assert.equal(first.published,false);
    assert.equal(first.robotsStarted,0);
    assert.equal(first.grantsCreated,0);
    assert.equal(first.modelCalls,0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM central_knowledge_sources').get().n,9);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM central_knowledge_versions').get().n,9);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM business_service_knowledge_intake').get().n,9);
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM central_knowledge_versions
      WHERE evidence_status='UNVERIFIED' AND state='DRAFT'`).get().n,9);
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM central_knowledge_sources
      WHERE scope='WORLD' AND owner_world='business' AND allow_retrieval=0`).get().n,9);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM central_knowledge_grants').get().n,0);
    const second=stageBusinessKnowledgeDrafts(db,owner);
    assert.equal(second.created,0);
    assert.equal(second.imported,9);
    assert.deepEqual(second.items.map(x=>x.sourceId),first.items.map(x=>x.sourceId));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM central_knowledge_versions').get().n,9);
  } finally {db.close();}
});

test('independent reviewer cannot approve unverified service drafts as facts',()=>{
  const db=openStore(':memory:');
  try {
    const first=stageBusinessKnowledgeDrafts(db,owner);
    assert.throws(()=>reviewCentralKnowledgeVersion(db,first.items[0].versionId,'APPROVED',owner),
      /Independent knowledge reviewer/);
    assert.throws(()=>reviewCentralKnowledgeVersion(db,first.items[0].versionId,'APPROVED',reviewer),
      /Only verified knowledge can be published/);
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM central_knowledge_sources WHERE allow_retrieval=1`).get().n,0);
  } finally {db.close();}
});

test('staged catalogs contain only owner product specs and protect client-world scope',()=>{
  const db=openStore(':memory:');
  try {
    stageBusinessKnowledgeDrafts(db,owner);
    const rows=db.prepare(`SELECT s.scope, s.owner_world AS world, v.evidence_status,
      v.content, v.origin FROM central_knowledge_versions v
      JOIN central_knowledge_sources s ON s.id=v.source_id`).all();
    for(const r of rows){
      assert.equal(r.scope,'WORLD');
      assert.equal(r.world,'business');
      assert.equal(r.evidence_status,'UNVERIFIED');
      assert.equal(r.origin,'OWNER_PRODUCT_DECISION');
      const content=JSON.parse(r.content);
      assert.equal(content.classification,'OWNER_PRODUCT_DECISION_NOT_PERFORMANCE_EVIDENCE');
      assert.equal(typeof content.service.name,'string');
      assert.equal(content.packageId,planBusinessKnowledgeIntake().packageId);
    }
  } finally {db.close();}
});
