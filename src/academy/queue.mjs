/**
 * Academy work queue, adapted from Business World services/academy/queue-service.ts.
 * No worker and no automatic processing: approvals prepare a work item ONLY.
 * No AI API call, robot launch, task execution or chargeable action.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';

const ALLOWED = new Set([
  'ADMISSION','ENROLLMENT','EXAMINATION','CERTIFICATION','RETRAINING',
  'RECERTIFICATION','CURRICULUM_CHANGE','GEOGRAPHY_REFRESH',
]);
const get=(db,s,...a)=>db.prepare(s).get(...a);
const all=(db,s,...a)=>db.prepare(s).all(...a);
const run=(db,s,...a)=>db.prepare(s).run(...a);
const now=()=>new Date().toISOString();
const tx=(db,fn)=>{
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
};
function queueAudit(db,actor,event,id){
  run(db,'INSERT INTO academy_audit(id,actor_id,event,entity_id,metadata,at) VALUES(?,?,?,?,?,?)',
    randomUUID(),actor.id,event,id,'{}',now());
}
function owner(actor){
  if(!actor||actor.role!=='SUPER_ADMIN'||typeof actor.id!=='string'||!actor.id.trim())
    throw new DomainError('Owner authorization required',403);
}
function required(value,key,max=150){
  if(typeof value!=='string'||!value.trim()||value.trim().length>max)
    throw new DomainError('Invalid '+key);
  return value.trim();
}
export function ensureAcademyQueueSchema(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_work_queue(
      id TEXT PRIMARY KEY, profile_id TEXT, kind TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK(status IN ('PENDING_APPROVAL','READY_FOR_MANUAL_HANDOFF','CANCELLED')),
      created_by TEXT NOT NULL, approved_by TEXT,
      created_at TEXT NOT NULL, approved_at TEXT,
      FOREIGN KEY(profile_id) REFERENCES academy_profiles(id)
    );
    CREATE INDEX IF NOT EXISTS idx_academy_work_status ON academy_work_queue(status,kind,created_at);
  `);
}
export function enqueueAcademyWork(db,input,actor){
  owner(actor);
  const kind=input?.kind;
  if(!ALLOWED.has(kind))throw new DomainError('Invalid academy queue kind');
  const idempotencyKey=required(input?.idempotencyKey,'idempotency key',120);
  const profileId=input?.profileId==null?null:required(input.profileId,'profileId');
  if(profileId&&!get(db,'SELECT id FROM academy_profiles WHERE id=?',profileId))
    throw new DomainError('Academy profile not found',404);
  return tx(db,()=>{
    const existing=get(db,'SELECT * FROM academy_work_queue WHERE idempotency_key=?',idempotencyKey);
    if(existing){
      if(existing.kind!==kind||existing.profile_id!==profileId)throw new DomainError('Idempotency key conflict',409);
      return {id:existing.id,kind,status:existing.status,created:false};
    }
    const id=randomUUID();
    run(db,'INSERT INTO academy_work_queue(id,profile_id,kind,idempotency_key,status,created_by,created_at) VALUES(?,?,?,?,?,?,?)',
      id,profileId,kind,idempotencyKey,'PENDING_APPROVAL',actor.id,now());
    queueAudit(db,actor,'academy.queue.enqueued',id);
    return {id,kind,status:'PENDING_APPROVAL',created:true,executed:false};
  });
}
export function approveAcademyWorkHandoff(db,jobId,actor){
  owner(actor);
  return tx(db,()=>{
    const job=get(db,'SELECT * FROM academy_work_queue WHERE id=?',jobId);
    if(!job)throw new DomainError('Academy queue item not found',404);
    if(job.status!=='PENDING_APPROVAL')throw new DomainError('Queue item is not pending',409);
    run(db,'UPDATE academy_work_queue SET status=?,approved_by=?,approved_at=? WHERE id=?',
      'READY_FOR_MANUAL_HANDOFF',actor.id,now(),jobId);
    queueAudit(db,actor,'academy.queue.handoff_approved',jobId);
    return {id:jobId,status:'READY_FOR_MANUAL_HANDOFF',executed:false,workerStarted:false};
  });
}
export function cancelAcademyWork(db,jobId,actor){
  owner(actor);
  return tx(db,()=>{
    const job=get(db,'SELECT status FROM academy_work_queue WHERE id=?',jobId);
    if(!job)throw new DomainError('Academy queue item not found',404);
    if(job.status==='CANCELLED')throw new DomainError('Already cancelled',409);
    run(db,'UPDATE academy_work_queue SET status=? WHERE id=?','CANCELLED',jobId);
    queueAudit(db,actor,'academy.queue.cancelled',jobId);
    return {id:jobId,status:'CANCELLED',executed:false};
  });
}
export function listAcademyWork(db,actor){
  owner(actor);
  return all(db,'SELECT id,profile_id,kind,status,created_by,approved_by,created_at,approved_at FROM academy_work_queue ORDER BY created_at DESC LIMIT 100')
    .map(row=>({id:row.id,profileId:row.profile_id,kind:row.kind,status:row.status,
      createdBy:row.created_by,approvedBy:row.approved_by,createdAt:row.created_at,approvedAt:row.approved_at}));
}
