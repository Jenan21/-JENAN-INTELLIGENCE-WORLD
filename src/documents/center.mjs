/**
 * Central private documentation + information intake for JENAN PRO.
 *
 * Every accepted work record is deposited ATOMICALLY into both:
 *  (a) append-only work/rights evidence ledger and (b) Information Center inbox.
 * Being in the inbox is NOT verified knowledge and is NEVER distributed to robots.
 *
 * Hash chains detect accidental/unsophisticated edits. They are NOT digital
 * signatures, timestamp notarization, or a legal determination of copyright.
 */
import {createHash, randomUUID} from 'node:crypto';
import {DomainError} from '../core.mjs';

const KINDS=new Set(['TRAINING_BASELINE','TRAINING_ASSESSMENT','SKILL_PROGRESS',
  'UI_DESIGN','CODE_CHANGE','ENGINE_CHANGE','DOCUMENTATION','TEST_REPORT',
  'KNOWLEDGE_DISCOVERY','FACTORY_CHANGE','OTHER_WORK']);
const BASES=new Set(['JENAN_ORIGINAL_CLAIM','CONTRACTED_ASSIGNMENT',
  'OPEN_SOURCE_LICENSE','THIRD_PARTY_LICENSE','MIXED_RIGHTS','UNDETERMINED']);
const CONTRIBUTIONS=new Set(['AI_ASSISTED','AI_GENERATED','HUMAN_ONLY','UNKNOWN']);
const one=(db,q,...args)=>db.prepare(q).get(...args);
const many=(db,q,...args)=>db.prepare(q).all(...args);
const run=(db,q,...args)=>db.prepare(q).run(...args);
const timestamp=()=>new Date().toISOString();
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
const value=(v,k,max=300)=>{
  if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw new DomainError('Invalid '+k);
  return v.trim();
};
function ensureActor(actor,roles=['SUPER_ADMIN','ACADEMY_EVALUATOR','ACADEMY_REVIEWER','KNOWLEDGE_REVIEWER','WORK_REGISTRAR']){
  if(!actor||!roles.includes(actor.role)||typeof actor.id!=='string'||!actor.id.trim())
    throw new DomainError('Document Center authorization required',403);
}
function stringList(input,key,max=40){
  if(!Array.isArray(input)||input.length>max||input.some(s=>typeof s!=='string'||!s.trim()||s.trim().length>300))
    throw new DomainError('Invalid '+key);
  return [...new Set(input.map(s=>s.trim()))];
}
function normalize(input){
  if(!input||typeof input!=='object')throw new DomainError('Invalid documentation evidence');
  const kind=value(input.kind,'kind',80);
  if(!KINDS.has(kind))throw new DomainError('Unsupported work type');
  const world=value(input.world,'world',70);
  if(!/^[a-z][a-z0-9_-]{1,69}$/.test(world))throw new DomainError('Invalid world');
  const title=value(input.title,'title',240);
  const specialty=value(input.specialty,'specialty',140);
  const authorId=value(input.authorId,'authorId',160);
  const rightsBasis=value(input.rightsBasis,'rightsBasis',100);
  if(!BASES.has(rightsBasis))throw new DomainError('Unknown intellectual property rights basis');
  const claimant=value(input.rightsClaimant,'rightsClaimant',240);
  const sourceReference=value(input.sourceReference,'sourceReference',1800);
  const evidenceReference=value(input.evidenceReference,'evidenceReference',1800);
  const summary=value(input.summary,'summary',10000);
  const contributors=stringList(input.contributors??[authorId],'contributors');
  if(!contributors.includes(authorId))throw new DomainError('Author must appear in contributor attribution');
  const dependencies=stringList(input.thirdPartyDependencies??[],'third-party dependencies');
  if(rightsBasis==='JENAN_ORIGINAL_CLAIM'&&dependencies.length)
    throw new DomainError('Third-party dependencies require MIXED_RIGHTS or license classification');
  const aiContribution=input.aiContribution??'UNKNOWN';
  if(!CONTRIBUTIONS.has(aiContribution))throw new DomainError('Unknown AI contribution declaration');
  const artifactSha256=input.artifactSha256??null;
  if(artifactSha256!==null&&!(typeof artifactSha256==='string'&&/^[a-f0-9]{64}$/.test(artifactSha256)))
    throw new DomainError('Invalid artifact checksum');
  const repository=input.repository==null?null:value(input.repository,'repository',240);
  const commitSha=input.commitSha==null?null:value(input.commitSha,'commitSha',64);
  if(commitSha&&!/^[a-f0-9]{40}$/.test(commitSha))throw new DomainError('Full commit SHA is required');
  if(commitSha&&!repository)throw new DomainError('Repository required for a commit');
  return {kind,world,title,specialty,authorId,contributors,rightsBasis,
    rightsClaimant:claimant,thirdPartyDependencies:dependencies,aiContribution,
    sourceReference,evidenceReference,summary,artifactSha256,repository,commitSha,
    sourceRobotId:input.sourceRobotId==null?null:value(input.sourceRobotId,'sourceRobotId',160)};
}
export function ensureDocumentCenterSchema(db){
  db.exec("CREATE TABLE IF NOT EXISTS doc_center_records (sequence INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,idempotency_key TEXT NOT NULL UNIQUE,actor_id TEXT NOT NULL,created_at TEXT NOT NULL,record_json TEXT NOT NULL,previous_digest TEXT NOT NULL,record_digest TEXT NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS central_information_intake (record_id TEXT PRIMARY KEY,kind TEXT NOT NULL,world TEXT NOT NULL,specialty TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('PENDING_REVIEW','VERIFIED_FOR_KNOWLEDGE','REJECTED')),distribution_allowed INTEGER NOT NULL DEFAULT 0 CHECK(distribution_allowed=0),reviewer_id TEXT,review_evidence TEXT,reviewed_at TEXT,FOREIGN KEY(record_id) REFERENCES doc_center_records(id))");
  db.exec("CREATE INDEX IF NOT EXISTS idx_central_information_intake_status ON central_information_intake(state,world,specialty)");
  db.exec("CREATE TABLE IF NOT EXISTS doc_center_reviews (id TEXT PRIMARY KEY,record_id TEXT NOT NULL UNIQUE,reviewer_id TEXT NOT NULL,decision TEXT NOT NULL,review_evidence TEXT NOT NULL,created_at TEXT NOT NULL,FOREIGN KEY(record_id) REFERENCES doc_center_records(id))");
}
function writeInExistingTransaction(db,input,actor){
  ensureActor(actor);
  const normalized=normalize(input);
  const idempotencyKey=value(input.idempotencyKey,'idempotencyKey',220);
  const existing=one(db,'SELECT id,record_json FROM doc_center_records WHERE idempotency_key=?',idempotencyKey);
  if(existing){
    const old=JSON.parse(existing.record_json);
    if(JSON.stringify(old)!==JSON.stringify(normalized))
      throw new DomainError('Work documentation idempotency conflict',409);
    return {id:existing.id,created:false,knowledgeState:'PENDING_OR_REVIEWED',ownershipVerified:false};
  }
  const head=one(db,'SELECT record_digest FROM doc_center_records ORDER BY sequence DESC LIMIT 1');
  const previous=head?.record_digest??'GENESIS';
  const id=randomUUID(),at=timestamp(),data=JSON.stringify(normalized);
  const checksum=digest(JSON.stringify([id,idempotencyKey,actor.id,at,data,previous]));
  run(db,'INSERT INTO doc_center_records(id,idempotency_key,actor_id,created_at,record_json,previous_digest,record_digest) VALUES(?,?,?,?,?,?,?)',
    id,idempotencyKey,actor.id,at,data,previous,checksum);
  run(db,'INSERT INTO central_information_intake(record_id,kind,world,specialty,state,distribution_allowed) VALUES(?,?,?,?,?,0)',
    id,normalized.kind,normalized.world,normalized.specialty,'PENDING_REVIEW');
  return {id,created:true,knowledgeState:'PENDING_REVIEW',ownershipVerified:false,
    digest:checksum,createdAt:at,sourceReference:normalized.sourceReference};
}
export function documentWorkInsideTransaction(db,input,actor){
  // Calling code must already have BEGIN IMMEDIATE and the required schema.
  return writeInExistingTransaction(db,input,actor);
}
export function documentWork(db,input,actor){
  db.exec('BEGIN IMMEDIATE');
  try{
    const result=writeInExistingTransaction(db,input,actor);
    db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export function reviewInformationIntake(db,recordId,decision,evidenceReference,actor){
  ensureActor(actor,['KNOWLEDGE_REVIEWER','SUPER_ADMIN']);
  const id=value(recordId,'recordId',100);
  if(!['VERIFIED_FOR_KNOWLEDGE','REJECTED'].includes(decision))
    throw new DomainError('Invalid knowledge review decision');
  const proof=value(evidenceReference,'evidenceReference',1800);
  db.exec('BEGIN IMMEDIATE');
  try{
    const entry=one(db,'SELECT * FROM doc_center_records WHERE id=?',id);
    if(!entry)throw new DomainError('Documented work not found',404);
    if(entry.actor_id===actor.id)throw new DomainError('Independent knowledge review required',403);
    if(one(db,'SELECT id FROM doc_center_reviews WHERE record_id=?',id))
      throw new DomainError('Knowledge entry already reviewed',409);
    const details=JSON.parse(entry.record_json);
    if(decision==='VERIFIED_FOR_KNOWLEDGE' && details.rightsBasis==='UNDETERMINED')
      throw new DomainError('Unresolved rights prevent knowledge approval',409);
    run(db,'INSERT INTO doc_center_reviews VALUES(?,?,?,?,?,?)',
      randomUUID(),id,actor.id,decision,proof,timestamp());
    run(db,'UPDATE central_information_intake SET state=?,reviewer_id=?,review_evidence=?,reviewed_at=? WHERE record_id=?',
      decision,actor.id,proof,timestamp(),id);
    db.exec('COMMIT');
    return {id,state:decision,distributedToRobots:false,legalOwnershipDetermined:false};
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export function verifyDocumentChain(db){
  const records=many(db,'SELECT * FROM doc_center_records ORDER BY sequence');
  let previous='GENESIS';
  for(const r of records){
    const expected=digest(JSON.stringify([r.id,r.idempotency_key,r.actor_id,r.created_at,r.record_json,previous]));
    if(r.previous_digest!==previous||r.record_digest!==expected)
      return {valid:false,checked:r.sequence-1,brokenAt:r.sequence};
    previous=r.record_digest;
  }
  return {valid:true,checked:records.length,headDigest:previous,externallyNotarized:false};
}
export function documentCenterSnapshot(db,actor){
  ensureActor(actor,['SUPER_ADMIN']);
  const total=one(db,'SELECT COUNT(*) AS n FROM doc_center_records').n;
  const intake=many(db,'SELECT state,COUNT(*) AS n FROM central_information_intake GROUP BY state');
  return {totalDocuments:total,informationInbox:intake,verifiedRights:0,
    proofStatus:'CLAIMS_AND_EVIDENCE_NOT_LEGAL_ADJUDICATION',
    chain:verifyDocumentChain(db),externalProviderCalls:0};
}
export function listDocumentationRecords(db,actor,limit=30){
  ensureActor(actor,['SUPER_ADMIN','KNOWLEDGE_REVIEWER']);
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new DomainError('Invalid limit');
  return many(db,'SELECT r.id,r.actor_id,r.created_at,r.record_json,r.record_digest,i.state FROM doc_center_records r JOIN central_information_intake i ON i.record_id=r.id ORDER BY r.sequence DESC LIMIT ?',limit)
    .map(r=>({id:r.id,actorId:r.actor_id,createdAt:r.created_at,metadata:JSON.parse(r.record_json),
      digest:r.record_digest,knowledgeState:r.state}));
}
