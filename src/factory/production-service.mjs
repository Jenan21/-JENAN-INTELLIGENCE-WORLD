/**
 * Factory intake and qualification ledger for the private Intelligence World.
 * Adapted from the Business World workforce candidate / certification flow.
 * Stores batches, qualified candidate assignments and explicit owner approval.
 *
 * Approval is for PLANNING ONLY: NO executable robot is manufactured here.
 * No network I/O, model calls, inventory registration, payment or task execution.
 */
import { randomUUID } from 'node:crypto';
import { CATALOG, DomainError } from '../core.mjs';
import { planRobotManufacturing } from './production-plan.mjs';

const KNOWN_BLUEPRINTS = new Set(CATALOG.robots.map(item=>item.id));
const get=(db,sql,...args)=>db.prepare(sql).get(...args);
const run=(db,sql,...args)=>db.prepare(sql).run(...args);
const all=(db,sql,...args)=>db.prepare(sql).all(...args);
const now=()=>new Date().toISOString();
const tx=(db,fn)=>{
  db.exec('BEGIN IMMEDIATE');
  try { const value=fn(); db.exec('COMMIT'); return value; }
  catch(e){ db.exec('ROLLBACK'); throw e; }
};
const name=(v,k,max=180)=>{
  if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw new DomainError('Invalid '+k);
  return v.trim();
};
const requireOwner=actor=>{
  if (!actor||actor.role!=='SUPER_ADMIN'||typeof actor.id!=='string'||!actor.id.trim())
    throw new DomainError('Owner authorization required',403);
};
function event(db,actor,action,batchId,metadata={}){
  run(db,'INSERT INTO factory_audit VALUES(?,?,?,?,?,?)',randomUUID(),actor.id,action,batchId,JSON.stringify(metadata),now());
}
function findBatch(db,id){
  const batch=get(db,'SELECT * FROM factory_batches WHERE id=?',id);
  if (!batch) throw new DomainError('Factory batch not found',404);
  return batch;
}

export function ensureFactorySchema(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS factory_batches(
      id TEXT PRIMARY KEY,world TEXT NOT NULL,request_key TEXT NOT NULL,
      blueprint_id TEXT NOT NULL,specialization TEXT NOT NULL,mission TEXT,
      quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100),
      status TEXT NOT NULL,created_by TEXT NOT NULL,approved_by TEXT,
      created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(world,request_key)
    );
    CREATE TABLE IF NOT EXISTS factory_batch_candidates(
      batch_id TEXT NOT NULL,profile_id TEXT NOT NULL UNIQUE,assigned_by TEXT NOT NULL,
      assigned_at TEXT NOT NULL,PRIMARY KEY(batch_id,profile_id),
      FOREIGN KEY(batch_id) REFERENCES factory_batches(id)
    );
    CREATE TABLE IF NOT EXISTS factory_audit(
      id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,event TEXT NOT NULL,
      batch_id TEXT NOT NULL,metadata TEXT NOT NULL,created_at TEXT NOT NULL
    );
  `);
}
export function createFactoryBatch(db,input,actor){
  requireOwner(actor);
  const world=name(input?.world,'world',70);
  if(!/^[a-z][a-z0-9_-]{1,69}$/.test(world))throw new DomainError('Invalid world');
  const blueprintId=name(input?.blueprintId,'blueprintId',140);
  if(!KNOWN_BLUEPRINTS.has(blueprintId))throw new DomainError('Unknown robot blueprint',404);
  const specialization=name(input?.specialization,'specialization',140);
  const mission=input?.mission==null?null:name(input.mission,'mission',140);
  const requestKey=name(input?.idempotencyKey,'idempotencyKey',120);
  const quantity=input?.quantity??1;
  if(!Number.isInteger(quantity)||quantity<1||quantity>100)throw new DomainError('Quantity must be 1 to 100');
  return tx(db,()=>{
    const old=get(db,'SELECT * FROM factory_batches WHERE world=? AND request_key=?',world,requestKey);
    if(old){
      if(old.blueprint_id!==blueprintId||old.specialization!==specialization||
        old.quantity!==quantity||old.mission!==mission)throw new DomainError('Idempotency conflict',409);
      return {...readFactoryBatch(db,old.id),created:false};
    }
    const id=randomUUID(),at=now();
    run(db,'INSERT INTO factory_batches(id,world,request_key,blueprint_id,specialization,mission,quantity,status,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      id,world,requestKey,blueprintId,specialization,mission,quantity,'DRAFT',actor.id,at,at);
    event(db,actor,'factory.batch.drafted',id,{blueprintId,specialization,quantity});
    return {...readFactoryBatch(db,id),created:true};
  });
}
export function attachCertifiedCandidate(db,batchId,profileId,actor){
  requireOwner(actor);
  return tx(db,()=>{
    const batch=findBatch(db,batchId);
    if(batch.status!=='DRAFT')throw new DomainError('Batch is not editable',409);
    const profile=get(db,'SELECT id,blueprint_id,world,specialization,mission,status FROM academy_profiles WHERE id=?',profileId);
    if(!profile||profile.status!=='CERTIFIED'||
      !get(db,'SELECT id FROM academy_certifications WHERE profile_id=? AND status=? AND expires_at>?',profileId,'CERTIFIED',now()))
      throw new DomainError('Independent academy certification required',403);
    if(profile.blueprint_id!==batch.blueprint_id||profile.world!==batch.world||
      profile.specialization!==batch.specialization||profile.mission!==batch.mission)
      throw new DomainError('Certified candidate does not match production order',403);
    const used=get(db,'SELECT COUNT(*) AS n FROM factory_batch_candidates WHERE batch_id=?',batchId).n;
    if(used>=batch.quantity)throw new DomainError('Batch is full',409);
    if(get(db,'SELECT profile_id FROM factory_batch_candidates WHERE profile_id=?',profileId))
      throw new DomainError('Candidate already allocated',409);
    run(db,'INSERT INTO factory_batch_candidates VALUES(?,?,?,?)',batchId,profileId,actor.id,now());
    event(db,actor,'factory.candidate.attached',batchId,{profileId});
    return readFactoryBatch(db,batchId);
  });
}
export function submitFactoryBatchForReview(db,batchId,actor){
  requireOwner(actor);
  return tx(db,()=>{
    const batch=findBatch(db,batchId);
    if(batch.status!=='DRAFT')throw new DomainError('Batch already submitted',409);
    const count=get(db,'SELECT COUNT(*) AS n FROM factory_batch_candidates WHERE batch_id=?',batchId).n;
    if(count!==batch.quantity)throw new DomainError('Batch has uncertified/unassigned candidates',409);
    run(db,'UPDATE factory_batches SET status=?,updated_at=? WHERE id=?',
      'AWAITING_OWNER_REVIEW',now(),batchId);
    event(db,actor,'factory.batch.review_requested',batchId,{certifiedCandidates:count});
    return readFactoryBatch(db,batchId);
  });
}
export function approveFactoryBatchPlan(db,batchId,actor){
  requireOwner(actor);
  return tx(db,()=>{
    const batch=findBatch(db,batchId);
    if(batch.status!=='AWAITING_OWNER_REVIEW')throw new DomainError('Batch not awaiting approval',409);
    const selected=all(db,'SELECT p.status,c.status AS certificate_status,c.expires_at FROM factory_batch_candidates b JOIN academy_profiles p ON p.id=b.profile_id JOIN academy_certifications c ON c.profile_id=b.profile_id WHERE b.batch_id=?',batchId);
    if(selected.length!==batch.quantity||selected.some(p=>p.status!=='CERTIFIED'||p.certificate_status!=='CERTIFIED'||p.expires_at<=now()))
      throw new DomainError('Some candidates have no valid certification',403);
    run(db,'UPDATE factory_batches SET status=?,approved_by=?,updated_at=? WHERE id=?',
      'PLAN_APPROVED_NOT_EXECUTABLE',actor.id,now(),batchId);
    event(db,actor,'factory.batch.plan_approved',batchId,{quantity:batch.quantity,runtimeEnabled:false});
    return readFactoryBatch(db,batchId);
  });
}
export function readFactoryBatch(db,batchId){
  const batch=findBatch(db,batchId);
  const candidates=all(db,'SELECT profile_id FROM factory_batch_candidates WHERE batch_id=? ORDER BY assigned_at,profile_id',batchId).map(x=>x.profile_id);
  return {id:batch.id,world:batch.world,blueprintId:batch.blueprint_id,
    specialization:batch.specialization,mission:batch.mission,quantity:batch.quantity,
    status:batch.status,approvedBy:batch.approved_by,candidateProfileIds:candidates,
    executableRobotsCreated:0,activatedRobots:0};
}
export function inspectFactoryCapacity(db,input){
  return planRobotManufacturing(db,input);
}
