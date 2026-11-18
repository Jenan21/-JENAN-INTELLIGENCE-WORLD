import test from 'node:test';
import assert from 'node:assert/strict';
import {createVerifiedPilotKnowledgeReader} from '../src/knowledge/pilot-reader.mjs';
const context={profileId:'p-1',mission:'analyze',world:'business',specialization:'analysis',candidateId:'pilot-1'};
const good={kind:'ROBOT',profileId:'p-1',mission:'analyze',world:'business'};
test('pilot connector refuses missing trusted functions and unverified principal',()=>{
  assert.throws(()=>createVerifiedPilotKnowledgeReader(),/TRUSTED_KNOWLEDGE_CONNECTOR_REQUIRED/);
  let fetched=0;
  for(const principal of [null,{...good,profileId:'p-2'},{...good,world:'other'},{...good,mission:'wrong'},{...good,kind:'USER'}]){
    const adapter=createVerifiedPilotKnowledgeReader({
      resolveAuthenticatedRobot:()=>principal,
      retrieveCertifiedRobotKnowledge:()=>{fetched++;return []}
    });
    assert.throws(()=>adapter({},context),/VERIFIED_ROBOT_PRINCIPAL_REQUIRED/);
  }
  assert.equal(fetched,0);
});
test('pilot connector forwards only scoped identity to the actual knowledge registry',()=>{
  let called=false;
  const db={};
  const expected=[{id:'version-1',sourceId:'source-1',version:1,checksum:'a'.repeat(64),title:'t',content:'x',specialty:'analysis',mission:'analyze'}];
  const adapter=createVerifiedPilotKnowledgeReader({
    resolveAuthenticatedRobot:scope=>{
      assert.deepEqual(scope,context);
      assert.equal(Object.isFrozen(scope),true);
      return good;
    },
    retrieveCertifiedRobotKnowledge:(received,{profileId,mission,principal})=>{
      called=true;
      assert.strictEqual(received,db);
      assert.equal(profileId,'p-1');
      assert.equal(mission,'analyze');
      assert.deepEqual(principal,good);
      return expected;
    }
  });
  assert.strictEqual(adapter(db,context),expected);
  assert.equal(called,true);
});
test('pilot connector does not allow asynchronous retrieval',()=>{
  const adapter=createVerifiedPilotKnowledgeReader({
    resolveAuthenticatedRobot:()=>good,
    retrieveCertifiedRobotKnowledge:async()=>[]
  });
  assert.throws(()=>adapter({},context),/SYNCHRONOUS_KNOWLEDGE_READER_REQUIRED/);
});
