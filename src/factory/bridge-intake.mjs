/**
 * Private adapter between the authenticated world bridge and the new factory.
 * Stage an existing ROBOT order without launching work. Owner must explicitly
 * map blueprint and mission after the SALES_REVIEW -> MANUFACTURING_REQUESTED step.
 * The server must pass authenticatedWorld from its VERIFIED bearer token only.
 */
import { CATALOG, DomainError } from '../core.mjs';
import { createFactoryBatch, readFactoryBatch } from './production-service.mjs';

const BLUEPRINT_IDS = new Set(CATALOG.robots.map(x => x.id));
const now = () => new Date().toISOString();
const get = (db,sql,...args) => db.prepare(sql).get(...args);
const run = (db,sql,...args) => db.prepare(sql).run(...args);
const transaction = (db,fn) => {
  db.exec('BEGIN IMMEDIATE');
  try {const value=fn();db.exec('COMMIT');return value;}
  catch(e){db.exec('ROLLBACK');throw e;}
};
function owner(actor) {
  if(!actor || actor.role!=='SUPER_ADMIN' || typeof actor.id!=='string' || !actor.id.trim())
    throw new DomainError('Owner authorization required',403);
}
function text(v,k,max=140) {
  if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw new DomainError('Invalid '+k);
  return v.trim();
}
function requireRobotOrder(db,orderId) {
  const order=get(db,'SELECT * FROM orders WHERE id=?',orderId);
  if(!order || order.kind!=='ROBOT')throw new DomainError('ROBOT bridge order not found',404);
  return order;
}
export function ensureFactoryBridgeIntakeSchema(db) {
  db.exec("CREATE TABLE IF NOT EXISTS factory_bridge_intake (order_id TEXT PRIMARY KEY,world TEXT NOT NULL,idempotency_key TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('AWAITING_OWNER_MAPPING','DRAFT_BATCH_LINKED')),batch_id TEXT UNIQUE,received_at TEXT NOT NULL,linked_at TEXT,FOREIGN KEY(order_id) REFERENCES orders(id),FOREIGN KEY(batch_id) REFERENCES factory_batches(id),UNIQUE(world,idempotency_key))");
  db.exec("CREATE INDEX IF NOT EXISTS idx_factory_bridge_intake_state ON factory_bridge_intake(world,state)");
}
/** Only call after verifying the world's bearer token at a trusted server boundary. */
export function stageAuthenticatedRobotOrder(db,orderId,authenticatedWorld) {
  const world=text(authenticatedWorld,'world',70);
  if(!/^[a-z][a-z0-9_-]{1,69}$/.test(world))throw new DomainError('Invalid world',403);
  orderId=text(orderId,'orderId');
  const order=requireRobotOrder(db,orderId);
  if(order.world!==world)throw new DomainError('Order belongs to another world',403);
  return transaction(db,()=>{
    const existing=get(db,'SELECT * FROM factory_bridge_intake WHERE order_id=?',orderId);
    if(existing) {
      if(existing.world!==world || existing.idempotency_key!==order.idempotency)
        throw new DomainError('Bridge intake identity conflict',409);
      return {orderId,world,state:existing.state,batchId:existing.batch_id,created:false,robotsManufactured:0};
    }
    run(db,'INSERT INTO factory_bridge_intake(order_id,world,idempotency_key,state,received_at) VALUES(?,?,?,?,?)',
      orderId,world,order.idempotency,'AWAITING_OWNER_MAPPING',now());
    return {orderId,world,state:'AWAITING_OWNER_MAPPING',batchId:null,created:true,robotsManufactured:0};
  });
}
export function readBridgeFactoryIntake(db,orderId,actor) {
  owner(actor);
  const intake=get(db,'SELECT * FROM factory_bridge_intake WHERE order_id=?',text(orderId,'orderId'));
  if(!intake)throw new DomainError('Factory intake not found',404);
  const order=requireRobotOrder(db,orderId);
  return {orderId,world:order.world,orderState:order.state,
    intakeState:intake.state,batchId:intake.batch_id,
    title:order.title,specialization:order.specialization,quantity:order.quantity,
    robotsManufactured:0};
}
/**
 * Calls the existing factory batch service after the owner provides the missing
 * blueprint and mission; does NOT certify or produce a robot.
 * Idempotency key is deterministic for crash-safe retries.
 */
export function mapBridgeOrderToDraftBatch(db,orderId,input,actor) {
  owner(actor);
  orderId=text(orderId,'orderId');
  const order=requireRobotOrder(db,orderId);
  const intake=get(db,'SELECT * FROM factory_bridge_intake WHERE order_id=?',orderId);
  if(!intake || intake.world!==order.world)throw new DomainError('Bridge order not staged',409);
  if(intake.batch_id){
    const batch=readFactoryBatch(db,intake.batch_id);
    if(batch.blueprintId!==input?.blueprintId||batch.mission!==input?.mission)
      throw new DomainError('Order already mapped to a different blueprint or mission',409);
    return {orderId,created:false,batch};
  }
  if(order.state!=='MANUFACTURING_REQUESTED')
    throw new DomainError('Upstream order not approved for manufacturing',409);
  const blueprintId=text(input?.blueprintId,'blueprintId');
  const mission=text(input?.mission,'mission');
  if(!BLUEPRINT_IDS.has(blueprintId))throw new DomainError('Unknown blueprint',404);
  const batch=createFactoryBatch(db,{
    world:order.world,idempotencyKey:'bridge:'+order.id,
    blueprintId,specialization:order.specialization,mission,quantity:order.quantity,
  },actor);
  transaction(db,()=>{
    const current=get(db,'SELECT batch_id FROM factory_bridge_intake WHERE order_id=?',orderId);
    if(!current)throw new DomainError('Factory intake missing',409);
    if(current.batch_id && current.batch_id!==batch.id)
      throw new DomainError('Factory intake conflict',409);
    run(db,'UPDATE factory_bridge_intake SET state=?,batch_id=?,linked_at=? WHERE order_id=?',
      'DRAFT_BATCH_LINKED',batch.id,now(),orderId);
  });
  return {orderId,created:batch.created,batch:readFactoryBatch(db,batch.id)};
}
