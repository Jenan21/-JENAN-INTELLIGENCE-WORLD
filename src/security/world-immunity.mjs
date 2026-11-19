/*
 * JENAN PRO / WORLD IMMUNITY — PRIVATE SERVER MODULE
 * Stateful containment and revocation for separately authenticated worlds.
 * No web routes, model calls, workers, network requests or automatic deployment.
 * Legal rights notices should be applied only after rights review.
 */
import {createHash,randomUUID} from 'node:crypto';
import {DomainError} from '../core.mjs';

const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const iso=()=>new Date().toISOString();
const row=(db,q,...p)=>db.prepare(q).get(...p);
const run=(db,q,...p)=>db.prepare(q).run(...p);
const transact=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
const WORLD=/^[a-z][a-z0-9_-]{1,69}$/;
const REASONS=new Set(['SUSPECTED_COMPROMISE','CREDENTIAL_LEAK','DATA_EXFILTRATION','POLICY_VIOLATION','OWNER_ISOLATION','REPEATED_ANOMALY']);
function worldId(id){if(typeof id!=='string'||!WORLD.test(id))throw new DomainError('Invalid world',400);return id;}
function key(token){if(typeof token!=='string'||token.length<48||token.length>512||!/^[\x21-\x7e]+$/.test(token))throw new DomainError('Invalid credential',400);return hash(token);}
function actorId(actor,role,ownerId,authority){
  if(!actor||actor.role!==role||typeof actor.id!=='string'||!actor.id.trim()||(role==='SUPER_ADMIN'&&actor.id!==ownerId))
    throw new DomainError('Trusted security authority required',403);
  if(authority && authority.verify(actor,role)!==true)
    throw new DomainError('Trusted security authority required',403);
  return actor.id;
}
function state(db,world){
  const s=row(db,'SELECT * FROM immunity_worlds WHERE world=?',world);
  if(!s)throw new DomainError('World unavailable',503);
  return s;
}
const AUDIT_GENESIS='0'.repeat(64);
function auditHash(previous,world,id,action,actor,ref,createdAt){
  return hash(JSON.stringify(['JENAN_IMMUNITY_AUDIT_V1',previous,world,id,action,actor,ref,createdAt]));
}
function audit(db,world,action,actor,ref=''){
  const id=randomUUID(),created=iso();
  const prev=row(db,'SELECT entry_hash FROM immunity_audit WHERE world=? AND chain_version=1 ORDER BY rowid DESC LIMIT 1',world)?.entry_hash??AUDIT_GENESIS;
  const digest=auditHash(prev,world,id,action,actor,ref,created);
  run(db,'INSERT INTO immunity_audit(id,world,event,actor_id,evidence_reference,created_at,previous_hash,entry_hash,chain_version) VALUES(?,?,?,?,?,?,?,?,1)',
    id,world,action,actor,ref,created,prev,digest);
}
/**
 * Read-only detection of local audit mutation. Legacy rows are reported but
 * not treated as cryptographically verified. A hostile DB administrator can
 * reforge an unsigned hash chain, so deploy external signed audit checkpoints.
 */
export function verifyWorldImmunityAudit(db,world){
  world=worldId(world);
  const records=db.prepare('SELECT id,world,event,actor_id,evidence_reference,created_at,previous_hash,entry_hash,chain_version FROM immunity_audit WHERE world=? ORDER BY rowid').all(world);
  let previous=AUDIT_GENESIS,legacy=0,verified=0;
  for(const item of records){
    if(item.chain_version!==1){legacy++;continue;}
    const wanted=auditHash(previous,item.world,item.id,item.event,item.actor_id,item.evidence_reference,item.created_at);
    if(item.previous_hash!==previous||item.entry_hash!==wanted){
      return Object.freeze({world,valid:false,verifiedEvents:verified,legacyEvents:legacy,
        externalCheckpointRequired:true});
    }
    previous=wanted;verified++;
  }
  return Object.freeze({world,valid:true,verifiedEvents:verified,legacyEvents:legacy,
    terminalHash:previous,externalCheckpointRequired:true});
}
export function ensureWorldImmunitySchema(db){
  db.exec("CREATE TABLE IF NOT EXISTS immunity_worlds (world TEXT PRIMARY KEY,mode TEXT NOT NULL CHECK(mode IN ('ACTIVE','CIRCUIT_OPEN','PROBING','QUARANTINED','VERIFYING')),epoch INTEGER NOT NULL DEFAULT 1,window_ms INTEGER NOT NULL DEFAULT 0,requests INTEGER NOT NULL DEFAULT 0,limit_violations INTEGER NOT NULL DEFAULT 0,failures INTEGER NOT NULL DEFAULT 0,blocked_until_ms INTEGER NOT NULL DEFAULT 0,reason TEXT,updated_at TEXT NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS immunity_credentials (world TEXT PRIMARY KEY,key_digest TEXT NOT NULL UNIQUE,revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1)),epoch INTEGER NOT NULL,FOREIGN KEY(world) REFERENCES immunity_worlds(world))");
  db.exec("CREATE TABLE IF NOT EXISTS immunity_recovery (world TEXT PRIMARY KEY,evidence_ref TEXT NOT NULL,submitted_by TEXT NOT NULL,clean_workload INTEGER NOT NULL,security_scan INTEGER NOT NULL,storage_integrity INTEGER NOT NULL,rotated_credentials INTEGER NOT NULL,health_probes INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,FOREIGN KEY(world) REFERENCES immunity_worlds(world))");
  // Add fields without discarding recoveries from an earlier development revision.
  const columns=new Set(db.prepare('PRAGMA table_info(immunity_recovery)').all().map(c=>c.name));
  if(!columns.has('pending_key_digest'))db.exec('ALTER TABLE immunity_recovery ADD COLUMN pending_key_digest TEXT');
  if(!columns.has('reviewed_by'))db.exec('ALTER TABLE immunity_recovery ADD COLUMN reviewed_by TEXT');
  if(!columns.has('review_evidence'))db.exec('ALTER TABLE immunity_recovery ADD COLUMN review_evidence TEXT');
  if(!columns.has('reviewed_at'))db.exec('ALTER TABLE immunity_recovery ADD COLUMN reviewed_at TEXT');
  if(!columns.has('first_probe_evidence')){
    db.exec('ALTER TABLE immunity_recovery ADD COLUMN first_probe_evidence TEXT');
    // Older recoveries cannot prove that their earlier probes were distinct.
    // Discard their probe/reviewer attestations, but keep the staged key revoked.
    db.exec('UPDATE immunity_recovery SET health_probes=0,reviewed_by=NULL,review_evidence=NULL,reviewed_at=NULL');
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_immunity_pending_key ON immunity_recovery(pending_key_digest) WHERE pending_key_digest IS NOT NULL");
  db.exec("CREATE TABLE IF NOT EXISTS immunity_audit (id TEXT PRIMARY KEY,world TEXT NOT NULL,event TEXT NOT NULL,actor_id TEXT NOT NULL,evidence_reference TEXT NOT NULL,created_at TEXT NOT NULL)");
  const auditColumns=new Set(db.prepare('PRAGMA table_info(immunity_audit)').all().map(c=>c.name));
  if(!auditColumns.has('previous_hash'))db.exec('ALTER TABLE immunity_audit ADD COLUMN previous_hash TEXT');
  if(!auditColumns.has('entry_hash'))db.exec('ALTER TABLE immunity_audit ADD COLUMN entry_hash TEXT');
  if(!auditColumns.has('chain_version'))db.exec('ALTER TABLE immunity_audit ADD COLUMN chain_version INTEGER NOT NULL DEFAULT 0');
  db.exec("CREATE INDEX IF NOT EXISTS idx_immunity_audit_world ON immunity_audit(world,created_at)");
}
export function createWorldImmunity(db,{ownerUserId,authority=null,requireVerifiedActors=false,now=()=>Date.now(),maxRequests=90,windowMs=60000,tripFailures=4,cooldownMs=20000,tripRateViolations=3}={}){
  if(typeof ownerUserId!=='string'||!ownerUserId.trim())throw new Error('Owner identity must be configured; fail closed');
  for(const x of [maxRequests,windowMs,tripFailures,cooldownMs,tripRateViolations])
    if(!Number.isSafeInteger(x)||x<1)throw new Error('Invalid immunity policy');
  if((requireVerifiedActors||process.env.NODE_ENV==='production')&&(!authority||typeof authority.verify!=='function'))
    throw new Error('Authenticated security control-plane authority is required');
  const owner=actor=>actorId(actor,'SUPER_ADMIN',ownerUserId,authority);
  const monitor=actor=>actorId(actor,'SECURITY_MONITOR',ownerUserId,authority);
  const reviewer=actor=>actorId(actor,'SECURITY_REVIEWER',ownerUserId,authority);
  function enrollWorld(world,token,actor){
    world=worldId(world);owner(actor);const digest=key(token);
    return transact(db,()=>{
      if(row(db,'SELECT 1 FROM immunity_worlds WHERE world=?',world))throw new DomainError('World already enrolled',409);
      run(db,"INSERT INTO immunity_worlds(world,mode,updated_at) VALUES(?,'ACTIVE',?)",world,iso());
      run(db,'INSERT INTO immunity_credentials(world,key_digest,epoch) VALUES(?,?,1)',world,digest);
      audit(db,world,'WORLD_ENROLLED',actor.id);
      return {world,mode:'ACTIVE',epoch:1};
    });
  }
  /** Trusted server: verify the raw world bearer and enforce state + quotas in one SQLite write lock. */
  function authorize(token){
    let digest;
    try{digest=key(token);}catch{throw new DomainError('Unauthorized world',401);}
    // Commit security transitions BEFORE reporting denial: throwing inside the
    // SQLite transaction would roll back quarantine, rate counters and probes.
    const decision=transact(db,()=>{
      const cred=row(db,'SELECT world,revoked,epoch FROM immunity_credentials WHERE key_digest=?',digest);
      if(!cred||cred.revoked)throw new DomainError('Unauthorized world',401);
      const s=state(db,cred.world);
      if(s.epoch!==cred.epoch)return {deny:401,reason:'Revoked credential generation'};
      if(s.mode==='QUARANTINED'||s.mode==='VERIFYING')return {deny:403,reason:'World quarantined'};
      const t=now();
      if(s.mode==='CIRCUIT_OPEN'){
        if(s.blocked_until_ms>t)return {deny:503,reason:'World temporarily unavailable'};
        // One temporary half-open probe, serialized by BEGIN IMMEDIATE.
        run(db,"UPDATE immunity_worlds SET mode='PROBING',blocked_until_ms=? WHERE world=?",t+cooldownMs,cred.world);
      }else if(s.mode==='PROBING'){
        if(s.blocked_until_ms>t)throw new DomainError('World already probing',503);
        run(db,"UPDATE immunity_worlds SET mode='CIRCUIT_OPEN',blocked_until_ms=? WHERE world=?",t+cooldownMs,cred.world);
        audit(db,cred.world,'PROBE_EXPIRED','AUTOMATED_SECURITY_GATE');
        return {deny:503,reason:'Probe expired; circuit reopened'};
      }
      const newWindow=t-s.window_ms>=windowMs;
      const start=newWindow?t:s.window_ms;
      const count=newWindow?0:s.requests;
      if(count>=maxRequests){
        // Do not aggregate unrelated rate violations across arbitrary days.
        const violations=(newWindow?0:s.limit_violations)+1;
        if(violations>=tripRateViolations){
          isolate(db,cred.world,'REPEATED_ANOMALY','AUTOMATED_SECURITY_GATE','Repeated authenticated rate limit excess');
        }else run(db,'UPDATE immunity_worlds SET window_ms=?,requests=?,limit_violations=? WHERE world=?',
          start,count,violations,cred.world);
        return {deny:429,reason:'World rate limited'};
      }
      run(db,'UPDATE immunity_worlds SET window_ms=?,requests=?,limit_violations=?,updated_at=? WHERE world=?',
        start,count+1,newWindow?0:s.limit_violations,iso(),cred.world);
      return {world:cred.world,epoch:s.epoch,mode:s.mode==='CIRCUIT_OPEN'?'PROBING':s.mode};
    });
    if(decision.deny)throw new DomainError(decision.reason,decision.deny);
    return decision;
  }
  function isolate(db,world,reason,who,ref){
    const s=state(db,world);
    if(s.mode==='QUARANTINED'||s.mode==='VERIFYING')return {world,mode:s.mode,epoch:s.epoch,alreadyIsolated:true};
    run(db,"UPDATE immunity_worlds SET mode='QUARANTINED',epoch=epoch+1,reason=?,blocked_until_ms=0,updated_at=? WHERE world=?",
      reason,iso(),world);
    run(db,'UPDATE immunity_credentials SET revoked=1 WHERE world=?',world);
    run(db,'DELETE FROM immunity_recovery WHERE world=?',world);
    audit(db,world,'QUARANTINED_'+reason,who,ref);
    return {world,mode:'QUARANTINED',epoch:s.epoch+1,credentialsRevoked:true};
  }
  function quarantine(world,reason,evidenceRef,actor){
    world=worldId(world);
    if(!REASONS.has(reason))throw new DomainError('Invalid incident',400);
    const who=actor?.role==='SECURITY_MONITOR'?monitor(actor):owner(actor);
    if(typeof evidenceRef!=='string'||!evidenceRef.trim()||evidenceRef.length>500)throw new DomainError('Incident reference required');
    return transact(db,()=>isolate(db,world,reason,who,evidenceRef));
  }
  /** A verified bridge-health monitor only. Ordinary client errors must not count as upstream failures. */
  function recordOutcome(world,successful,actor){
    world=worldId(world);monitor(actor);
    if(typeof successful!=='boolean')throw new DomainError('Boolean health outcome required');
    return transact(db,()=>{
      const s=state(db,world);
      if(s.mode==='QUARANTINED'||s.mode==='VERIFYING')throw new DomainError('Quarantined world cannot report health',403);
      if(successful){
        // Ordinary health signals never override quarantine or an open breaker.
        if(s.mode==='CIRCUIT_OPEN')return {world,mode:'CIRCUIT_OPEN',ignored:true};
        if(s.mode==='PROBING' && s.blocked_until_ms<now()){
          run(db,"UPDATE immunity_worlds SET mode='CIRCUIT_OPEN',blocked_until_ms=?,updated_at=? WHERE world=?",now()+cooldownMs,iso(),world);
          audit(db,world,'STALE_PROBE_REJECTED',actor.id);
          return {world,mode:'CIRCUIT_OPEN',ignored:true};
        }
        // Readiness success must not clear security-rate evidence in this window.
        // Only a new rate window or a formally approved recovery may reset it.
        run(db,"UPDATE immunity_worlds SET mode='ACTIVE',failures=0,blocked_until_ms=0,updated_at=? WHERE world=?",iso(),world);
        audit(db,world,'HEALTHY',actor.id);
        return {world,mode:'ACTIVE'};
      }
      const failures=s.failures+1,open=s.mode==='PROBING'||failures>=tripFailures;
      run(db,'UPDATE immunity_worlds SET mode=?,failures=?,blocked_until_ms=?,updated_at=? WHERE world=?',
        open?'CIRCUIT_OPEN':s.mode,failures,open?now()+cooldownMs:0,iso(),world);
      if(open)audit(db,world,'CIRCUIT_OPEN',actor.id);
      return {world,mode:open?'CIRCUIT_OPEN':s.mode,failures};
    });
  }
  /** A quarantined world stages a FRESH secret; old credentials stay revoked. */
  function stageRecovery(world,newToken,flags,evidenceRef,actor){
    world=worldId(world);owner(actor);
    const digest=key(newToken);
    if(!flags||flags.cleanWorkload!==true||flags.securityScan!==true||
       flags.storageIntegrity!==true||flags.credentialsRotated!==true)
      throw new DomainError('Independent clean workload, scan, data and key evidence required',409);
    if(typeof evidenceRef!=='string'||!evidenceRef.trim()||evidenceRef.length>500)
      throw new DomainError('Recovery evidence reference required');
    return transact(db,()=>{
      const s=state(db,world);
      if(s.mode!=='QUARANTINED')throw new DomainError('World must be quarantined',409);
      const previous=row(db,'SELECT key_digest FROM immunity_credentials WHERE world=?',world);
      if(previous?.key_digest===digest)throw new DomainError('Old credential cannot be reused',409);
      // Keep the old credential revoked and stage the next digest separately.
      // Never make a quarantined world capable of authenticating via the new key.
      if(row(db,'SELECT world FROM immunity_credentials WHERE key_digest=?',digest)||
         row(db,'SELECT world FROM immunity_recovery WHERE pending_key_digest=?',digest))
        throw new DomainError('Proposed key already in use',409);
      run(db,'INSERT INTO immunity_recovery(world,evidence_ref,submitted_by,clean_workload,security_scan,storage_integrity,rotated_credentials,health_probes,created_at,pending_key_digest) VALUES(?,?,?,?,?,?,?,?,?,?)',
        world,evidenceRef,actor.id,1,1,1,1,0,iso(),digest);
      run(db,"UPDATE immunity_worlds SET mode='VERIFYING',updated_at=? WHERE world=?",iso(),world);
      audit(db,world,'RECOVERY_STAGED',actor.id,evidenceRef);
      return {world,mode:'VERIFYING',requiresIndependentHealthProbes:2,credentialsEnabled:false};
    });
  }
  function recordRecoveryProbe(world,passed,evidenceRef,actor){
    world=worldId(world);monitor(actor);
    if(typeof passed!=='boolean'||typeof evidenceRef!=='string'||!evidenceRef.trim()||evidenceRef.length>500)
      throw new DomainError('Trusted probe result and evidence required');
    return transact(db,()=>{
      const s=state(db,world);
      if(s.mode!=='VERIFYING')throw new DomainError('World is not verifying',409);
      if(!passed){
        // Retain staged secret revoked, require the entire recovery plan again.
        run(db,'DELETE FROM immunity_recovery WHERE world=?',world);
        run(db,"UPDATE immunity_worlds SET mode='QUARANTINED',updated_at=? WHERE world=?",iso(),world);
        audit(db,world,'RECOVERY_PROBE_FAILED',actor.id,evidenceRef);
        return {world,mode:'QUARANTINED',healthyProbes:0};
      }
      const evidence=row(db,'SELECT health_probes,first_probe_evidence FROM immunity_recovery WHERE world=?',world);
      if(!evidence)throw new DomainError('Recovery evidence missing',409);
      if(evidence.health_probes>0&&!evidence.first_probe_evidence)
        throw new DomainError('Recovery probe evidence invalid; restage required',409);
      if(evidence.health_probes>=2)throw new DomainError('Recovery probes already complete',409);
      if(evidence.health_probes===1 && evidence.first_probe_evidence===evidenceRef)
        throw new DomainError('Distinct probe evidence required',409);
      run(db,'UPDATE immunity_recovery SET health_probes=health_probes+1,first_probe_evidence=COALESCE(first_probe_evidence,?) WHERE world=?',evidenceRef,world);
      const probes=evidence.health_probes+1;
      audit(db,world,'RECOVERY_PROBE_PASSED',actor.id,evidenceRef);
      return {world,mode:'VERIFYING',healthyProbes:probes};
    });
  }
  function attestRecovery(world,evidenceRef,actor){
    world=worldId(world);reviewer(actor);
    if(typeof evidenceRef!=='string'||!evidenceRef.trim()||evidenceRef.length>500)
      throw new DomainError('Independent attestation evidence required',400);
    return transact(db,()=>{
      if(state(db,world).mode!=='VERIFYING')throw new DomainError('World not verifying',409);
      const r=row(db,'SELECT * FROM immunity_recovery WHERE world=?',world);
      if(!r||r.health_probes<2||!r.first_probe_evidence)throw new DomainError('Independent probes incomplete',409);
      if(r.submitted_by===actor.id)throw new DomainError('Recovery author cannot independently attest',403);
      if(r.reviewed_by)throw new DomainError('Recovery already attested',409);
      run(db,'UPDATE immunity_recovery SET reviewed_by=?,review_evidence=?,reviewed_at=? WHERE world=?',
        actor.id,evidenceRef,iso(),world);
      audit(db,world,'RECOVERY_ATTESTED',actor.id,evidenceRef);
      return {world,mode:'VERIFYING',attested:true,credentialsEnabled:false};
    });
  }
  function approveRecovery(world,actor){
    world=worldId(world);owner(actor);
    return transact(db,()=>{
      if(state(db,world).mode!=='VERIFYING')throw new DomainError('World not verifying',409);
      const r=row(db,'SELECT * FROM immunity_recovery WHERE world=?',world);
      if(!r||r.health_probes<2||!r.first_probe_evidence||!r.clean_workload||!r.security_scan||!r.storage_integrity||!r.rotated_credentials)
        throw new DomainError('Recovery evidence and probes incomplete',409);
      if(!r.reviewed_by||r.reviewed_by===actor.id||!r.review_evidence||!r.pending_key_digest)
        throw new DomainError('Independent security attestation required',403);
      const s=state(db,world);
      run(db,'UPDATE immunity_credentials SET key_digest=?,epoch=?,revoked=0 WHERE world=?',
        r.pending_key_digest,s.epoch,world);
      run(db,"UPDATE immunity_worlds SET mode='ACTIVE',failures=0,requests=0,limit_violations=0,blocked_until_ms=0,reason=NULL,updated_at=? WHERE world=?",
        iso(),world);
      run(db,'DELETE FROM immunity_recovery WHERE world=?',world);
      audit(db,world,'RECOVERY_APPROVED',actor.id,r.review_evidence);
      return {world,mode:'ACTIVE',epoch:s.epoch,credentialsRotated:true,oldKeyRevoked:true};
    });
  }
  /**
   * Revocation fence for an operation admitted before a concurrent quarantine.
   * Call again after parsing an asynchronous body and before sending results.
   * Resource writes require an additional check inside their OWN DB transaction.
   */
  function assertWorldEpoch(world,epoch){
    world=worldId(world);
    if(!Number.isSafeInteger(epoch)||epoch<1)throw new DomainError('World permission revoked',403);
    const live=state(db,world);
    const credential=row(db,'SELECT revoked,epoch FROM immunity_credentials WHERE world=?',world);
    if(!credential||credential.revoked||credential.epoch!==epoch||live.epoch!==epoch||
       (live.mode!=='ACTIVE'&&live.mode!=='PROBING'))
      throw new DomainError('World permission revoked',403);
    if(live.mode==='PROBING'&&live.blocked_until_ms<now())
      throw new DomainError('World probe expired',503);
    return true;
  }
  function inspect(world,actor){
    world=worldId(world);owner(actor);
    const s=state(db,world);
    return {world,mode:s.mode,epoch:s.epoch,failures:s.failures,
      blockedUntilMs:s.blocked_until_ms,reason:s.reason,
      recoveryProbes:row(db,'SELECT health_probes FROM immunity_recovery WHERE world=?',world)?.health_probes??0};
  }
  return Object.freeze({enrollWorld,authorize,quarantine,recordOutcome,stageRecovery,
    recordRecoveryProbe,attestRecovery,approveRecovery,assertWorldEpoch,inspect});
}
