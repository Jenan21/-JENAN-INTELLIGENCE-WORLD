import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore,getOverview } from '../src/core.mjs';
import { initializePrivateFactoryStore,privateFactorySnapshot } from '../src/factory/index.mjs';

test('initializing the migrated factory creates only private data schemas; no workers, robots, tasks or model calls',()=>{
  const db=openStore();
  try{
    const before=getOverview(db);
    const result=initializePrivateFactoryStore(db);
    assert.deepEqual(result,{initialized:true,serverStarted:false,robotsActivated:0,externalModelCalls:0,automaticTasks:false});
    const first=privateFactorySnapshot(db);
    assert.equal(first.academyCandidates,0);
    assert.equal(first.productionBatches,0);
    assert.equal(first.modelCatalogEntries,0);
    assert.equal(first.externalModelCalls,0);
    assert.equal(first.executableRobotsProducedByThisFactory,0);
    initializePrivateFactoryStore(db);
    assert.deepEqual(privateFactorySnapshot(db),first);
    assert.deepEqual(getOverview(db),before);
  }finally{db.close();}
});
