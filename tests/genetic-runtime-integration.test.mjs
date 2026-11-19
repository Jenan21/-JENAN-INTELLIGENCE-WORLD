import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import { createGeneticPilotFactory, executeLocalPilotSkill } from '../src/factory/genetic-runtime.mjs';

const owner={id:'integration-owner',role:'SUPER_ADMIN'};
const reviewer={id:'integration-reviewer',role:'KNOWLEDGE_REVIEWER'};
const evaluator={id:'integration-evaluator',role:'ACADEMY_EVALUATOR'};

test('actual catalog gene -> independently reviewed skill -> compiled sandbox candidate -> real local evidence',()=>{
  const blueprint = CATALOG.robots.find(b => Array.isArray(b.genes) && b.genes.length &&
    CATALOG.genes.some(g => b.genes.includes(g.id) && g.status === 'SPEC_ONLY' && g.execution_permissions_granted === false));
  assert.ok(blueprint,'At least one original blueprint should contain a non-executable gene specification');
  const selectedGene=CATALOG.genes.find(g => blueprint.genes.includes(g.id) && g.status==='SPEC_ONLY' && g.execution_permissions_granted===false);
  const db=openStore();
  try {
    const initial=initializePrivateFactoryStore(db);
    assert.equal(initial.robotsActivated,0);
    const system=createGeneticPilotFactory(CATALOG);
    system.proposeGeneSkill(db,{geneId:selectedGene.id,skill:'TEXT_METRICS',evidenceReference:'integration test mapping, not real production verification'},owner);
    system.reviewGeneSkill(db,selectedGene.id,{approve:true,evidenceReference:'integration independent test review'},reviewer);
    const candidate=system.compilePilotCandidate(db,{blueprintId:blueprint.id,geneIds:[selectedGene.id],world:'business',specialization:'integration_test'},owner);
    assert.equal(candidate.liveAIExecutable,false);
    const payload={text:'جنان برو اختبار فعلي محلي'};
    const evidence=system.runSandboxExperiment(db,candidate.id,{caseId:'integration-example',skill:'TEXT_METRICS',payload,expectedOutput:executeLocalPilotSkill('TEXT_METRICS',payload)},evaluator);
    assert.equal(evidence.passed,true);
    const snapshot=privateFactorySnapshot(db);
    assert.equal(snapshot.geneticPilotCandidates,1);
    assert.equal(snapshot.geneticSandboxExecutions,1);
    assert.equal(snapshot.executableRobotsProducedByThisFactory,0);
  } finally {db.close();}
});
