import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openJsonField, openTextField, sealJsonField, sealTextField } from './security/record-cipher.mjs';

const bundledCatalog = JSON.parse(gunzipSync(Buffer.from(readFileSync(new URL('../assets/catalog/CATALOG_BUNDLE.b64', import.meta.url), 'utf8').trim(), 'base64')).toString('utf8'));
export const CATALOG = Object.freeze({ genes: bundledCatalog.genes, robots: bundledCatalog.robots });
const genes = new Map(CATALOG.genes.map(g => [g.id, g]));
const blueprints = new Map(CATALOG.robots.map(r => [r.id, r]));
const now = () => new Date().toISOString();
const id = () => randomUUID();
const json = v => JSON.stringify(v ?? null);
const parse = v => { try { return JSON.parse(v); } catch { return null; } };
export class DomainError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const requireText = (x, name, max = 2000) => { if (typeof x !== 'string' || !x.trim() || x.length > max) throw new DomainError(`Invalid ${name}`); return x.trim(); };
const requiredArray = (x, name, max = 50) => { if (!Array.isArray(x) || x.length > max || x.some(y => typeof y !== 'string' || !y.trim() || y.length > 150)) throw new DomainError(`Invalid ${name}`); return [...new Set(x)]; };
const row = (db, q, ...params) => db.prepare(q).get(...params);
const rows = (db, q, ...params) => db.prepare(q).all(...params);
const execute = (db, q, ...params) => db.prepare(q).run(...params);
const ORDER_STATES = new Set(['SALES_REVIEW','TASK_QUEUED','MANUFACTURING_REQUESTED','READY_FOR_DELIVERY','AWAITING_QUALITY','DELIVERED','REJECTED']);
const ORDER_KINDS = new Set(['TASK','ROBOT']);

export function openStore(file = ':memory:') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, world TEXT NOT NULL, idempotency TEXT NOT NULL, kind TEXT NOT NULL,
      title TEXT NOT NULL, description TEXT NOT NULL, specialization TEXT, quantity INTEGER NOT NULL DEFAULT 1,
      priority TEXT NOT NULL, state TEXT NOT NULL, result TEXT, result_evidence TEXT, created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL, UNIQUE(world,idempotency)
    );
    CREATE INDEX IF NOT EXISTS idx_orders_world ON orders(world,created_at);
    CREATE TABLE IF NOT EXISTS inventory (
      id TEXT PRIMARY KEY, blueprint_id TEXT NOT NULL, specialization TEXT NOT NULL,
      state TEXT NOT NULL, certification TEXT NOT NULL, reserved_order TEXT,
      created_at TEXT NOT NULL, FOREIGN KEY(reserved_order) REFERENCES orders(id)
    );
    CREATE INDEX IF NOT EXISTS idx_stock_specialization ON inventory(specialization,state);
    CREATE TABLE IF NOT EXISTS knowledge (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL, specialization TEXT NOT NULL,
      scope TEXT NOT NULL, owner_world TEXT, mission TEXT, source TEXT NOT NULL, evidence TEXT NOT NULL,
      author TEXT NOT NULL, reviewer TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, reviewed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_knowledge_lookup ON knowledge(specialization,status,scope);
    CREATE TABLE IF NOT EXISTS experiences (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE, world TEXT NOT NULL, title TEXT NOT NULL,
      content TEXT NOT NULL, evidence TEXT NOT NULL, status TEXT NOT NULL, knowledge_id TEXT,
      created_at TEXT NOT NULL, FOREIGN KEY(order_id) REFERENCES orders(id)
    );
    CREATE TABLE IF NOT EXISTS experiments (
      id TEXT PRIMARY KEY, parents TEXT NOT NULL, gene_ids TEXT NOT NULL, hypothesis TEXT NOT NULL,
      goal TEXT NOT NULL, state TEXT NOT NULL, findings TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit (
      id TEXT PRIMARY KEY, event TEXT NOT NULL, actor TEXT NOT NULL, entity TEXT NOT NULL,
      metadata TEXT NOT NULL, occurred_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sso_tickets (
      ticket TEXT PRIMARY KEY, user_id TEXT NOT NULL, role TEXT NOT NULL,
      email TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sso_tickets_expiry ON sso_tickets(expires_at);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id TEXT NOT NULL, role TEXT NOT NULL,
      email TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
  `);
  return db;
}
function transaction(db, work) { db.exec('BEGIN IMMEDIATE'); try { const result = work(); db.exec('COMMIT'); return result; } catch (err) { db.exec('ROLLBACK'); throw err; } }
function audit(db, event, actor, entity, metadata = {}) {
  execute(db, 'INSERT INTO audit VALUES (?,?,?,?,?,?)', id(), event, actor, entity, json(metadata), now());
}
function getOrder(db, orderId) {
  const data = row(db, 'SELECT * FROM orders WHERE id=?', orderId);
  if (!data) throw new DomainError('Order not found', 404);
  return data;
}
function transition(db, order, expected, next, actor, more = {}) {
  if (!ORDER_STATES.has(next) || !expected.includes(order.state)) throw new DomainError(`Invalid transition ${order.state} -> ${next}`, 409);
  const updates = ['state=?','updated_at=?']; const values = [next, now()];
  for (const [k, v] of Object.entries(more)) { if (!['result','result_evidence'].includes(k)) throw new DomainError('Unsupported update'); updates.push(`${k}=?`); values.push(v); }
  execute(db, `UPDATE orders SET ${updates.join(', ')} WHERE id=? AND state=?`, ...values, order.id, order.state);
  audit(db, 'order.transition', actor, order.id, { from: order.state, to: next });
  return getOrder(db, order.id);
}
function publicOrder(o, withDetails = false) {
  const base = { id:o.id, world:o.world, kind:o.kind, title:o.title, specialization:o.specialization, quantity:o.quantity, state:o.state, createdAt:o.created_at, updatedAt:o.updated_at };
  if (!withDetails) return base;
  const description = openTextField(o.description, { world: o.world, domain: 'orders', rowId: o.id, field: 'description' });
  const result = o.state === 'DELIVERED'
    ? openJsonField(o.result, { world: o.world, domain: 'orders', rowId: o.id, field: 'result' })
    : null;
  return { ...base, description, priority: o.priority, result };
}
export function createOrder(db, world, input) {
  world = requireText(world, 'world', 70);
  if (!/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid world');
  const key = requireText(input?.idempotencyKey, 'idempotencyKey', 120);
  const kind = input?.kind;
  if (!ORDER_KINDS.has(kind)) throw new DomainError('Invalid kind');
  const title = requireText(input.title, 'title', 200);
  const description = requireText(input.description, 'description', 5000);
  const specialization = kind === 'ROBOT' ? requireText(input.specialization,'specialization',140) : (input.specialization ? requireText(input.specialization,'specialization',140) : null);
  const quantity = kind === 'ROBOT' ? Number(input.quantity ?? 1) : 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new DomainError('Quantity must be 1 to 100');
  const priority = input.priority ?? 'NORMAL';
  if (!['LOW','NORMAL','HIGH'].includes(priority)) throw new DomainError('Invalid priority');
  return transaction(db, () => {
    const previous = row(db, 'SELECT * FROM orders WHERE world=? AND idempotency=?', world, key);
    if (previous) {
      const prevDesc = openTextField(previous.description, { world: previous.world, domain: 'orders', rowId: previous.id, field: 'description' });
      if ([kind,title,description,specialization,quantity,priority].some((v,i)=>v!==[previous.kind,previous.title,prevDesc,previous.specialization,previous.quantity,previous.priority][i])) throw new DomainError('Idempotency key already used with different order',409);
      return { order:publicOrder(previous), created:false };
    }
    const orderId=id(), t=now();
    const storedDescription = sealTextField(description, { world, domain: 'orders', rowId: orderId, field: 'description' });
    execute(db,'INSERT INTO orders (id,world,idempotency,kind,title,description,specialization,quantity,priority,state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',orderId,world,key,kind,title,storedDescription,specialization,quantity,priority,'SALES_REVIEW',t,t);
    audit(db,'order.received',`world:${world}`,orderId,{kind,specialization,quantity});
    return {order:publicOrder(getOrder(db,orderId)),created:true};
  });
}
export function routeSales(db, orderId) {
  return transaction(db, () => {
    const o=getOrder(db,orderId);
    if (o.state!=='SALES_REVIEW') throw new DomainError('Order is not awaiting sales review',409);
    if (o.kind==='TASK') return publicOrder(transition(db,o,['SALES_REVIEW'],'TASK_QUEUED','sales'),true);
    const available=rows(db,"SELECT * FROM inventory WHERE specialization=? AND state='AVAILABLE' AND certification='CERTIFIED' ORDER BY created_at LIMIT ?",o.specialization,o.quantity);
    if(available.length<o.quantity) {
      audit(db,'manufacturing.requested','sales',o.id,{needed:o.quantity-available.length,available:available.length,specialization:o.specialization});
      return publicOrder(transition(db,o,['SALES_REVIEW'],'MANUFACTURING_REQUESTED','sales'),true);
    }
    for(const unit of available) execute(db,"UPDATE inventory SET state='RESERVED',reserved_order=? WHERE id=?",o.id,unit.id);
    return publicOrder(transition(db,o,['SALES_REVIEW'],'READY_FOR_DELIVERY','sales'),true);
  });
}
export function addInventory(db, input) {
  const blueprintId=requireText(input?.blueprintId,'blueprintId',140);
  if (!blueprints.has(blueprintId)) throw new DomainError('Unknown blueprint');
  const specialization=requireText(input.specialization,'specialization',140);
  const certification=input.certification;
  if(!['ENROLLED','IN_TRAINING','CERTIFIED'].includes(certification)) throw new DomainError('Invalid certification status');
  if(certification==='CERTIFIED' && (!input.academyEvidence || !requireText(input.academyEvidence,'academyEvidence',2000))) throw new DomainError('Certification requires academy evidence');
  return transaction(db,()=>{
    const robotId=id();execute(db,'INSERT INTO inventory VALUES (?,?,?,?,?,?,?)',robotId,blueprintId,specialization,certification==='CERTIFIED'?'AVAILABLE':'TRAINING',certification,null,now());
    audit(db,'inventory.registered','production',robotId,{blueprintId,specialization,certification,academyEvidence:input.academyEvidence??null});
    return { id:robotId,blueprintId,specialization,certification };
  });
}
export function manufacturingReady(db, orderId) {
  return transaction(db,()=>{
    const o=getOrder(db,orderId);
    if(o.kind!=='ROBOT'||o.state!=='MANUFACTURING_REQUESTED') throw new DomainError('Not a manufacturing order',409);
    const available=rows(db,"SELECT * FROM inventory WHERE specialization=? AND state='AVAILABLE' AND certification='CERTIFIED' ORDER BY created_at LIMIT ?",o.specialization,o.quantity);
    if (available.length<o.quantity) throw new DomainError('Not enough academy-certified inventory',409);
    for(const unit of available)execute(db,"UPDATE inventory SET state='RESERVED',reserved_order=? WHERE id=?",o.id,unit.id);
    return publicOrder(transition(db,o,['MANUFACTURING_REQUESTED'],'READY_FOR_DELIVERY','production'),true);
  });
}
export function submitTaskResult(db,orderId,input){
  const summary=requireText(input?.summary,'summary',5000);
  const evidence=requiredArray(input.evidence,'evidence',30);
  if (!evidence.length) throw new DomainError('Results need evidence');
  return transaction(db,()=>{
    const o=getOrder(db,orderId);if(o.kind!=='TASK') throw new DomainError('Not a task');
    const sealedResult = sealJsonField({ summary }, { world: o.world, domain: 'orders', rowId: o.id, field: 'result' });
    const sealedEvidence = sealJsonField(evidence, { world: o.world, domain: 'orders', rowId: o.id, field: 'result_evidence' });
    return publicOrder(transition(db,o,['TASK_QUEUED'],'AWAITING_QUALITY','operations',{result:sealedResult,result_evidence:sealedEvidence}),true);
  });
}
export function approveDelivery(db, orderId) {
  return transaction(db,()=>{
    const o=getOrder(db,orderId);const expected=o.kind==='TASK'?['AWAITING_QUALITY']:['READY_FOR_DELIVERY'];
    if(!expected.includes(o.state)) throw new DomainError('Not ready for quality approval',409);
    const delivered=transition(db,o,expected,'DELIVERED','quality');
    if(o.kind==='ROBOT') execute(db,"UPDATE inventory SET state='DELIVERED' WHERE reserved_order=?",o.id);
    if(o.kind==='TASK'){
      const result = openJsonField(o.result, { world: o.world, domain: 'orders', rowId: o.id, field: 'result' });
      const evidence = openJsonField(o.result_evidence, { world: o.world, domain: 'orders', rowId: o.id, field: 'result_evidence' });
      const expId = id();
      const sealedContent = sealTextField(result.summary, { world: o.world, domain: 'experiences', rowId: expId, field: 'content' });
      const sealedExpEvidence = sealJsonField(evidence, { world: o.world, domain: 'experiences', rowId: expId, field: 'evidence' });
      execute(db,'INSERT INTO experiences VALUES (?,?,?,?,?,?,?,?,?)',expId,o.id,o.world,o.title,sealedContent,sealedExpEvidence,'DRAFT',null,now());
      audit(db,'experience.drafted','operations',o.id,{world:o.world});
    }
    return publicOrder(delivered,true);
  });
}
export function listOrders(db,world=null) {return rows(db,world?'SELECT * FROM orders WHERE world=? ORDER BY created_at DESC LIMIT 200':'SELECT * FROM orders ORDER BY created_at DESC LIMIT 200',...(world?[world]:[])).map(o=>publicOrder(o,true));}
export function listResults(db,world) {return rows(db,"SELECT * FROM orders WHERE world=? AND state='DELIVERED' ORDER BY updated_at DESC LIMIT 100",world).map(o=>publicOrder(o,true));}
export function getOverview(db) {
  const counts = Object.fromEntries(rows(db,'SELECT state,COUNT(*) AS count FROM orders GROUP BY state').map(x=>[x.state,x.count]));
  return {orders:counts,stock:row(db,'SELECT COUNT(*) AS n FROM inventory').n,knowledge:row(db,"SELECT COUNT(*) AS n FROM knowledge WHERE status='APPROVED'").n,pendingKnowledge:row(db,"SELECT COUNT(*) AS n FROM knowledge WHERE status='DRAFT'").n,experiments:row(db,'SELECT COUNT(*) AS n FROM experiments').n,geneSpecifications:CATALOG.genes.length,robotBlueprints:CATALOG.robots.length,executableGenes:0};
}
export function createKnowledge(db,input,author='owner') {
  const title=requireText(input?.title,'title',240),content=requireText(input?.content,'content',100000);
  const specialization=requireText(input?.specialization,'specialization',140),source=requireText(input?.source,'source',500);
  const scope=input.scope??'SHARED';if(!['SHARED','WORLD'].includes(scope))throw new DomainError('Invalid scope');
  const ownerWorld=scope==='WORLD'?requireText(input.ownerWorld,'ownerWorld',70):null;
  const mission=input.mission?requireText(input.mission,'mission',140):null;
  const evidence=requiredArray(input.evidence??[],'evidence',50);
  return transaction(db,()=>{
    const knowledgeId=id();
    const storedContent = sealTextField(content, { world: ownerWorld || 'shared', domain: 'knowledge', rowId: knowledgeId, field: 'content' });
    execute(db,'INSERT INTO knowledge VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',knowledgeId,title,storedContent,specialization,scope,ownerWorld,mission,source,json(evidence),author,null,'DRAFT',now(),null);
    audit(db,'knowledge.drafted',author,knowledgeId,{specialization,scope});return { id:knowledgeId,status:'DRAFT' };
  });
}
export function reviewKnowledge(db,knowledgeId,reviewer,decision) {
  reviewer=requireText(reviewer,'reviewer',140);
  if(!['APPROVED','REJECTED'].includes(decision))throw new DomainError('Invalid knowledge decision');
  return transaction(db,()=>{
    const k=row(db,'SELECT * FROM knowledge WHERE id=?',knowledgeId);
    if(!k)throw new DomainError('Knowledge not found',404);
    if(k.status!=='DRAFT')throw new DomainError('Knowledge already reviewed',409);
    if(k.author===reviewer)throw new DomainError('Independent reviewer required',409);
    if(decision==='APPROVED'&&parse(k.evidence).length===0)throw new DomainError('Approval requires evidence',409);
    execute(db,'UPDATE knowledge SET status=?,reviewer=?,reviewed_at=? WHERE id=?',decision,reviewer,now(),knowledgeId);
    audit(db,'knowledge.reviewed',reviewer,knowledgeId,{decision});return { id:knowledgeId,status:decision };
  });
}
export function listKnowledge(db) {return rows(db,'SELECT id,title,specialization,scope,owner_world,status,created_at FROM knowledge ORDER BY created_at DESC LIMIT 200');}
export function knowledgeForRobot(db,context) {
  const world=requireText(context?.world,'world',70);
  const specialization=requireText(context?.specialization,'specialization',140);
  const mission=context.mission?requireText(context.mission,'mission',140):null;
  // A robot only receives a narrow per-task projection. DRAFT, other-world, and unrelated mission data never flow out.
  return rows(db,`SELECT id,title,content,specialization,source,owner_world,reviewed_at FROM knowledge
     WHERE status='APPROVED' AND specialization=? AND (scope='SHARED' OR (scope='WORLD' AND owner_world=?))
     AND (mission IS NULL OR mission=?) ORDER BY reviewed_at DESC LIMIT 30`,specialization,world,mission)
    .map(({ owner_world: ownerW, content: rawContent, ...rest }) => ({
      ...rest,
      content: openTextField(rawContent, { world: ownerW || 'shared', domain: 'knowledge', rowId: rest.id, field: 'content' }),
    }));
}
export function proposeExperiment(db,input) {
  const parents=requiredArray(input?.parents,'parents',8),candidate=requiredArray(input?.geneIds,'geneIds',60);
  if(!parents.length||!candidate.length)throw new DomainError('Parents and genes are required');
  for(const p of parents)if(!blueprints.has(p))throw new DomainError('Unknown parent blueprint');
  for(const g of candidate)if(!genes.has(g))throw new DomainError('Unknown gene specification');
  const hypothesis=requireText(input.hypothesis,'hypothesis',3000),goal=requireText(input.goal,'goal',1000);
  return transaction(db,()=>{
    const experimentId=id();execute(db,'INSERT INTO experiments VALUES (?,?,?,?,?,?,?,?)',experimentId,json(parents),json(candidate),hypothesis,goal,'PROPOSED',null,now());
    audit(db,'genetics.experiment.proposed','research',experimentId,{parents,genes:candidate.length});
    return {id:experimentId,state:'PROPOSED',parents,genes:candidate.length,execution:'NOT_ENABLED'};
  });
}
export function listExperiments(db) {return rows(db,'SELECT * FROM experiments ORDER BY created_at DESC LIMIT 100').map(e=>({...e,parents:parse(e.parents),gene_ids:parse(e.gene_ids)}));}
export function listAudit(db) {return rows(db,'SELECT * FROM audit ORDER BY occurred_at DESC LIMIT 100');}
export function recordAudit(db, event, actor, entity, metadata = {}) { return audit(db, event, actor, entity, metadata); }

export function issueSsoTicket(db, { userId, role, email, ttlMs = 60_000 }) {
  const ticket = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  const expiresAt = Date.now() + ttlMs;
  return transaction(db, () => {
    execute(db, 'DELETE FROM sso_tickets WHERE expires_at < ?', Date.now());
    execute(db, 'INSERT INTO sso_tickets VALUES (?,?,?,?,?,?)', ticket, userId, role, email, expiresAt, now());
    audit(db, 'owner.sso_ticket_issued', userId, 'sso_ticket', { role, email });
    return { ticket, expiresInSeconds: Math.floor(ttlMs / 1000) };
  });
}

export function consumeSsoTicket(db, ticket) {
  if (typeof ticket !== 'string' || !ticket.trim()) return null;
  return transaction(db, () => {
    const record = row(db, 'SELECT * FROM sso_tickets WHERE ticket=?', ticket);
    if (!record) return null;
    execute(db, 'DELETE FROM sso_tickets WHERE ticket=?', ticket);
    if (record.expires_at < Date.now()) return null;
    return record;
  });
}

export function createSession(db, { userId, role, email, ttlMs = 3600_000 }) {
  const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  const expiresAt = Date.now() + ttlMs;
  return transaction(db, () => {
    execute(db, 'DELETE FROM sessions WHERE expires_at < ?', Date.now());
    execute(db, 'INSERT INTO sessions VALUES (?,?,?,?,?,?)', token, userId, role, email, expiresAt, now());
    audit(db, 'owner.session_created', userId, 'session', { role, email });
    return { token, expiresAt };
  });
}

export function validateSession(db, token) {
  if (typeof token !== 'string' || !token.trim()) return null;
  const session = row(db, 'SELECT * FROM sessions WHERE token=? AND expires_at >= ?', token, Date.now());
  return session || null;
}

export function revokeSession(db, token) {
  if (typeof token !== 'string' || !token.trim()) return;
  return transaction(db, () => {
    execute(db, 'DELETE FROM sessions WHERE token=?', token);
    audit(db, 'owner.session_revoked', 'owner', 'session', {});
  });
}
