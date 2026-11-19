/**
 * JENAN PRO — private, manual-only, deterministic pilot task workflow.
 *
 * This module is not a model gateway and MUST NOT be wired to a public request
 * handler. The server must authenticate actors; never build an actor from JSON.
 * An authorized knowledge reader MUST be injected by the trusted gateway; it
 * must enforce source grants and mission scope in the central Information Center.
 * No provider calls, autonomous tasks, funds, external tools or secrets are used.
 */
import { createHash, randomUUID } from 'node:crypto';
import { executeLocalPilotSkill, GeneticRuntimeError } from '../factory/genetic-runtime.mjs';

const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const stamp = () => new Date().toISOString();
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const fail = (code, status = 400) => { throw new GeneticRuntimeError(code, status); };
const string = (value, key, limit = 140) => {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) fail('INVALID_' + key.toUpperCase());
  return value.trim();
};
function requireActor(actor, roles) {
  if (!object(actor) || !roles.includes(actor.role) || typeof actor.id !== 'string' || !actor.id.trim()) {
    fail('UNAUTHORIZED_ACTOR', 403);
  }
  return actor.id;
}
function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = action(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
function audit(db, actor, event, taskId, metadata = {}) {
  run(db, 'INSERT INTO pilot_task_audit VALUES(?,?,?,?,?,?)', randomUUID(), actor.id, event, taskId, JSON.stringify(metadata), stamp());
}

export function ensurePilotTaskWorkflowSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_tasks (
      id TEXT PRIMARY KEY, idempotency_key TEXT NOT NULL,
      candidate_id TEXT NOT NULL, academy_profile_id TEXT NOT NULL,
      world TEXT NOT NULL, specialization TEXT NOT NULL, mission TEXT NOT NULL,
      skill TEXT NOT NULL, source_mode TEXT NOT NULL CHECK(source_mode IN ('MANUAL_INPUT','GRANTED_KNOWLEDGE')),
      payload_digest TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN (
        'WAITING_REVIEW','APPROVED_SANDBOX_ONLY','REJECTED','COMPLETED_SANDBOX_ONLY'
      )), proposed_by TEXT NOT NULL, reviewer_id TEXT, reviewed_at TEXT,
      executor_id TEXT, executed_at TEXT, result_digest TEXT, sources_json TEXT,
      created_at TEXT NOT NULL, UNIQUE(world,idempotency_key),
      FOREIGN KEY(candidate_id) REFERENCES genetic_pilot_candidates(id)
    );
    CREATE TABLE IF NOT EXISTS pilot_task_audit (
      id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, event TEXT NOT NULL,
      task_id TEXT NOT NULL, metadata TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pilot_task_states ON pilot_tasks(world,state);
  `);
}

const MAX_KNOWLEDGE_RECORDS = 3;
const MAX_KNOWLEDGE_CHARS = 2400;
function validateKnowledge(raw, mission, specialization) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_KNOWLEDGE_RECORDS) {
    fail('AUTHORIZED_KNOWLEDGE_REQUIRED', 403);
  }
  const unique = new Set();
  return raw.map(item => {
    if (!object(item) || typeof item.id !== 'string' || !item.id.trim() ||
        typeof item.sourceId !== 'string' || !item.sourceId.trim() ||
        typeof item.title !== 'string' || !item.title.trim() ||
        typeof item.content !== 'string' || !item.content.trim() ||
        item.specialty !== specialization || item.mission !== mission ||
        !Number.isInteger(item.version) || item.version < 1 ||
        typeof item.checksum !== 'string' || !/^[a-f0-9]{64}$/i.test(item.checksum)) {
      fail('UNTRUSTED_KNOWLEDGE_RESULT', 403);
    }
    if (unique.has(item.id)) fail('DUPLICATE_KNOWLEDGE_RESULT', 409);
    unique.add(item.id);
    return item;
  });
}
function knowledgePayload(skill, request, docs) {
  if (!object(request)) fail('INVALID_PAYLOAD');
  if (Object.hasOwn(request, 'text') || Object.hasOwn(request,'record')) fail('UNTRUSTED_KNOWLEDGE_OVERRIDE',403);
  if (skill === 'TEXT_METRICS') {
    if (Object.keys(request).length !== 0) fail('INVALID_PAYLOAD');
    return {text: docs.map(doc=>doc.content).join('\n').slice(0,MAX_KNOWLEDGE_CHARS)};
  }
  if (skill === 'KEYWORD_MATCH') {
    if (Object.keys(request).some(key => key !== 'keywords')) fail('INVALID_PAYLOAD');
    return {text: docs.map(doc=>doc.content).join('\n').slice(0,MAX_KNOWLEDGE_CHARS), keywords:request.keywords};
  }
  if (skill === 'STRUCTURED_FIELD_CHECK') {
    if (Object.keys(request).some(key => key !== 'requiredFields')) fail('INVALID_PAYLOAD');
    const doc=docs[0];
    return {record:{sourceId:doc.sourceId,title:doc.title,version:doc.version,checksum:doc.checksum},requiredFields:request.requiredFields};
  }
  fail('SKILL_NOT_ALLOWLISTED',403);
}

/** Factory is the existing createGeneticPilotFactory(catalog) instance.
 * readAuthorizedKnowledge is a sync, trusted server-side function. In production,
 * it must call retrieveCertifiedRobotKnowledge with a separately authenticated
 * robot principal, not the owner-supplied task input.
 */
export function createPilotTaskWorkflow(factory, {readAuthorizedKnowledge} = {}) {
  if (!object(factory) || typeof factory.inspectPilotReadiness !== 'function') fail('FACTORY_REQUIRED');
  function fetchTask(db,id) {
    const record=get(db,'SELECT * FROM pilot_tasks WHERE id=?',string(id,'task_id'));
    if (!record) fail('PILOT_TASK_NOT_FOUND',404);
    return record;
  }
  function queue(db, input, actor) {
    requireActor(actor,['SUPER_ADMIN']);
    const candidateId=string(input?.candidateId,'candidate_id');
    const mission=string(input?.mission,'mission');
    const idempotencyKey=string(input?.idempotencyKey,'idempotency_key',190);
    const skill=string(input?.skill,'skill');
    const sourceMode=input?.sourceMode;
    if (!['MANUAL_INPUT','GRANTED_KNOWLEDGE'].includes(sourceMode)) fail('INVALID_SOURCE_MODE');
    if (!object(input?.payload) || JSON.stringify(input.payload).length>12000) fail('INVALID_PAYLOAD');
    const ready=factory.inspectPilotReadiness(db,candidateId,actor);
    if (!ready.skills.includes(skill)) fail('SKILL_NOT_IN_CANDIDATE',403);
    const profile=get(db,'SELECT id,mission FROM academy_profiles WHERE id=?',
      get(db,'SELECT academy_profile_id FROM genetic_pilot_candidates WHERE id=?',candidateId)?.academy_profile_id);
    if (!profile || (profile.mission && profile.mission!==mission)) fail('ACADEMY_MISSION_MISMATCH',403);
    const payloadDigest=sha(input.payload);
    return transaction(db,()=>{
      const existing=get(db,'SELECT * FROM pilot_tasks WHERE world=? AND idempotency_key=?',ready.world,idempotencyKey);
      if (existing) {
        if (existing.candidate_id!==candidateId || existing.mission!==mission ||
            existing.skill!==skill || existing.source_mode!==sourceMode || existing.payload_digest!==payloadDigest) {
          fail('IDEMPOTENCY_CONFLICT',409);
        }
        return {id:existing.id,state:existing.state,created:false,productionActivated:false};
      }
      const id=randomUUID(),at=stamp();
      run(db,`INSERT INTO pilot_tasks
        (id,idempotency_key,candidate_id,academy_profile_id,world,specialization,mission,skill,source_mode,
         payload_digest,state,proposed_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,idempotencyKey,candidateId,profile.id,ready.world,ready.specialization,mission,skill,sourceMode,payloadDigest,
      'WAITING_REVIEW',actor.id,at);
      audit(db,actor,'pilot.task.queued',id,{world:ready.world,mission,skill,sourceMode});
      return {id,state:'WAITING_REVIEW',created:true,productionActivated:false};
    });
  }
  function review(db,taskId,{approve,evidenceReference},actor) {
    requireActor(actor,['ACADEMY_REVIEWER','KNOWLEDGE_REVIEWER']);
    if (typeof approve !== 'boolean') fail('INVALID_REVIEW_DECISION');
    string(evidenceReference,'evidence_reference',1000);
    return transaction(db,()=>{
      const task=fetchTask(db,taskId);
      if (task.state!=='WAITING_REVIEW') fail('TASK_ALREADY_REVIEWED',409);
      if (task.proposed_by===actor.id) fail('INDEPENDENT_REVIEW_REQUIRED',403);
      const state=approve?'APPROVED_SANDBOX_ONLY':'REJECTED';
      run(db,'UPDATE pilot_tasks SET state=?,reviewer_id=?,reviewed_at=? WHERE id=?',state,actor.id,stamp(),task.id);
      audit(db,actor,'pilot.task.reviewed',task.id,{state,evidenceDigest:sha(evidenceReference)});
      return {id:task.id,state,executed:false};
    });
  }
  function execute(db,taskId,payload,actor) {
    requireActor(actor,['SUPER_ADMIN']);
    if (!object(payload) || JSON.stringify(payload).length>12000) fail('INVALID_PAYLOAD');
    return transaction(db,()=>{
      const task=fetchTask(db,taskId);
      if (task.state!=='APPROVED_SANDBOX_ONLY') fail('TASK_NOT_APPROVED',409);
      if (task.reviewer_id===actor.id) fail('INDEPENDENT_EXECUTION_REQUIRED',403);
      if (sha(payload)!==task.payload_digest) fail('PAYLOAD_DIGEST_MISMATCH',409);
      // Revalidate all genetic bindings and the current academy certificate at execution time.
      const ready=factory.inspectPilotReadiness(db,task.candidate_id,actor);
      if (ready.world!==task.world || ready.specialization!==task.specialization ||
          !ready.skills.includes(task.skill) || ready.state!=='PILOT_ELIGIBLE_NOT_ACTIVATED' ||
          get(db,'SELECT academy_profile_id FROM genetic_pilot_candidates WHERE id=?',task.candidate_id)?.academy_profile_id!==task.academy_profile_id) {
        fail('CANDIDATE_READINESS_CHANGED',403);
      }
      const profile=get(db,'SELECT mission FROM academy_profiles WHERE id=?',task.academy_profile_id);
      if (!profile || (profile.mission && profile.mission!==task.mission)) fail('ACADEMY_MISSION_MISMATCH',403);
      let input=payload, references=[];
      if (task.source_mode==='GRANTED_KNOWLEDGE') {
        if (typeof readAuthorizedKnowledge!=='function') fail('TRUSTED_KNOWLEDGE_READER_REQUIRED',503);
        // This callback is ONLY supplied by a server gateway after authenticating
        // the robot principal and checking its exact mission/grants.
        const raw=readAuthorizedKnowledge(db,{
          profileId:task.academy_profile_id,mission:task.mission,world:task.world,
          specialization:task.specialization,candidateId:task.candidate_id
        });
        if (raw && typeof raw.then==='function') fail('SYNCHRONOUS_KNOWLEDGE_READER_REQUIRED',503);
        const docs=validateKnowledge(raw,task.mission,task.specialization);
        input=knowledgePayload(task.skill,payload,docs);
        references=docs.map(({id,sourceId,version,checksum})=>({id,sourceId,version,checksum}));
      }
      const output=executeLocalPilotSkill(task.skill,input);
      run(db,`UPDATE pilot_tasks SET state='COMPLETED_SANDBOX_ONLY',executor_id=?,executed_at=?,result_digest=?,sources_json=? WHERE id=?`,
        actor.id,stamp(),sha(output),JSON.stringify(references),task.id);
      audit(db,actor,'pilot.task.executed',task.id,{skill:task.skill,sourceCount:references.length,resultDigest:sha(output)});
      return {id:task.id,skill:task.skill,output,sourceReferences:references,
        state:'COMPLETED_SANDBOX_ONLY',modelCalls:0,externalToolCalls:0,
        productionActivated:false};
    });
  }
  function snapshot(db,actor) {
    requireActor(actor,['SUPER_ADMIN']);
    const counts=db.prepare('SELECT world,state,COUNT(*) AS total FROM pilot_tasks GROUP BY world,state').all();
    return {tasks:counts,automaticRuns:0,paidModelCalls:0,productionRobots:0};
  }
  return Object.freeze({queue,review,execute,snapshot});
}
