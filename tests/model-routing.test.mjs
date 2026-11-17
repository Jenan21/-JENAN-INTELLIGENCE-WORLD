import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, getOverview } from '../src/core.mjs';
import {
  ensureModelRoutingSchema,estimatedCostMinor,registerAvailableModel,configureModelRule,
  setModelReadiness,setRoutingRuleReadiness,previewModelRouting,
} from '../src/models/routing.mjs';
const owner={id:'owner-test',role:'SUPER_ADMIN'};
const admin={id:'admin-test',role:'ADMIN'};
const input={provider:'internal-test',modelKey:'model-candidate',
  displayName:'Model test only',capabilities:['text','sales'],
  qualityScore:94,averageLatencyMs:300,
  inputCostPerMillionMinor:100,outputCostPerMillionMinor:500};
test('ported model routing stores disabled model, enforces owner review and never calls a provider',()=>{
  const db=openStore();
  try{
    ensureModelRoutingSchema(db);
    const before=getOverview(db);
    assert.throws(()=>registerAvailableModel(db,input,admin),/authorization/);
    const model=registerAvailableModel(db,input,owner);
    assert.equal(model.enabled,false);
    const rule=configureModelRule(db,{modelId:model.id,taskType:'SALES',
      priority:10,requiredCapabilities:['sales'],minimumQuality:90,maximumCostMinor:10},owner);
    assert.equal(rule.enabled,false);
    assert.equal(previewModelRouting(db,{taskType:'SALES',requiredCapabilities:['text'],
      estimatedInputTokens:500,estimatedOutputTokens:500}).state,'NO_ELIGIBLE_MODEL');
    setModelReadiness(db,model.id,true,owner);
    setRoutingRuleReadiness(db,rule.id,true,owner);
    const planned=previewModelRouting(db,{taskType:'SALES',requiredCapabilities:['text'],
      estimatedInputTokens:500,estimatedOutputTokens:500});
    assert.equal(planned.state,'ELIGIBLE_FOR_MANUAL_APPROVAL');
    assert.equal(planned.mode,'DRY_RUN');
    assert.equal(planned.externalCalls,0);
    assert.equal(planned.executionAuthorized,false);
    assert.equal(planned.estimatedCostMinor,1);
    assert.deepEqual(getOverview(db),before);
    assert.equal(previewModelRouting(db,{taskType:'SALES',requiredCapabilities:['vision']}).state,'NO_ELIGIBLE_MODEL');
    setModelReadiness(db,model.id,false,owner);
    assert.equal(previewModelRouting(db,{taskType:'SALES'}).state,'NO_ELIGIBLE_MODEL');
  }finally{db.close();}
});
test('model cost and routing validation rejects malformed or unauthorized settings',()=>{
  const db=openStore();
  try{
    ensureModelRoutingSchema(db);
    assert.equal(estimatedCostMinor(input,0,0),0);
    assert.equal(estimatedCostMinor(input,1000000,1000000),600);
    assert.throws(()=>estimatedCostMinor(input,-1,0),/Invalid estimated input tokens/);
    assert.throws(()=>registerAvailableModel(db,{...input,qualityScore:110},owner),/Quality score/);
    const model=registerAvailableModel(db,input,owner);
    assert.throws(()=>registerAvailableModel(db,input,owner),/already registered/);
    assert.throws(()=>setModelReadiness(db,model.id,true,admin),/authorization/);
    assert.throws(()=>configureModelRule(db,{modelId:'missing',taskType:'SALES'},owner),/not found/);
    assert.throws(()=>configureModelRule(db,{modelId:model.id,taskType:'SALES',minimumQuality:999},owner),/Quality score/);
  }finally{db.close();}
});
