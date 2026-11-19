/**
 * Internal, code-reviewed fixed fixtures for local deterministic pilot skills.
 * No fixture is accepted from a candidate, a client or the operator running it.
 * Editing this file changes suiteDigest and requires a new independently reviewed release.
 * These tests are NOT evidence that any LLM, autonomous robot or production tool works.
 */
export const GENETIC_CERTIFICATION_SUITE_VERSION = 'local-sandbox-v1';

const fixtures = {
  TEXT_METRICS: [
    {caseId:'arabic-unicode',input:{text:'جنان برو'},expected:{characters:8,tokens:2,nonempty:true}},
    {caseId:'empty',input:{text:''},expected:{characters:0,tokens:0,nonempty:false}},
    {caseId:'multiline',input:{text:'ABC 22\nxyz'},expected:{characters:10,tokens:3,nonempty:true}},
  ],
  KEYWORD_MATCH: [
    {caseId:'found',input:{text:'جنان برو',keywords:['جنان','غياب']},expected:{matches:['جنان'],total:1}},
    {caseId:'sorted',input:{text:'رياض ونمو',keywords:['نمو','رياض']},expected:{matches:['رياض','نمو'],total:2}},
    {caseId:'absent',input:{text:'لا شيء',keywords:['مبيعات']},expected:{matches:[],total:0}},
  ],
  STRUCTURED_FIELD_CHECK: [
    {caseId:'present',input:{record:{name:'A',date:0},requiredFields:['name','date']},expected:{valid:true,missing:[]}},
    {caseId:'one-missing',input:{record:{name:'A'},requiredFields:['name','date']},expected:{valid:false,missing:['date']}},
    {caseId:'all-missing',input:{record:{},requiredFields:['id']},expected:{valid:false,missing:['id']}},
  ],
};
const deepFreeze = obj => {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    for (const value of Object.values(obj)) deepFreeze(value);
    Object.freeze(obj);
  }
  return obj;
};
export const LOCAL_CERTIFICATION_CASES = deepFreeze(fixtures);
