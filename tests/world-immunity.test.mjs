import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../src/core.mjs';
import {createWorldImmunity,ensureWorldImmunitySchema,verifyWorldImmunityAudit} from '../src/security/world-immunity.mjs';

const OWNER={id:'owner-identity',role:'SUPER_ADMIN'};
const OTHER_ADMIN={id:'someone-else',role:'SUPER_ADMIN'};
const MONITOR={id:'verified-monitor-1',role:'SECURITY_MONITOR'};
const REVIEWER={id:'independent-reviewer-1',role:'SECURITY_REVIEWER'};
const FALSE_REVIEWER={id:'owner-identity',role:'SECURITY_REVIEWER'};
const A='a'.repeat(64),B='b'.repeat(64),A2='c'.repeat(64);
function fixture(policy={}){
  let t=1000;
  const db=openStore();
  ensureWorldImmunitySchema(db);
  const gate=createWorldImmunity(db,{
    ownerUserId:OWNER.id,now:()=>t,windowMs:1000,cooldownMs:50,
    maxRequests:3,tripFailures:2,tripRateViolations:2,...policy,
  });
  gate.enrollWorld('business',A,OWNER);
  gate.enrollWorld('software',B,OWNER);
  return {db,gate,setTime:x=>{t=x;}};
}
test('each world has independently hashed bearer credentials, with no cross-world access',()=>{
  const {db,gate}=fixture();
  try{
    assert.equal(gate.authorize(A).world,'business');
    assert.equal(gate.authorize(B).world,'software');
    assert.throws(()=>gate.authorize('invalid'),/Unauthorized world/);
    assert.throws(()=>gate.inspect('business',OTHER_ADMIN),/Trusted security authority required/);
    assert.equal(db.prepare('SELECT key_digest FROM immunity_credentials WHERE world=?').get('business').key_digest===A,false);
    assert.throws(()=>gate.enrollWorld('business','d'.repeat(64),OWNER),/already enrolled/);
  }finally{db.close();}
});
test('repeated rate violations commit quarantine and revoke only sick-world credentials',()=>{
  const {db,gate}=fixture({maxRequests:2});
  try{
    gate.authorize(A);gate.authorize(A);
    assert.throws(()=>gate.authorize(A),/rate limited/);
    assert.throws(()=>gate.authorize(A),/rate limited/);
    assert.equal(gate.inspect('business',OWNER).mode,'QUARANTINED');
    assert.equal(db.prepare("SELECT revoked FROM immunity_credentials WHERE world='business'").get().revoked,1);
    assert.equal(gate.authorize(B).world,'software');
    const afterRestart=createWorldImmunity(db,{ownerUserId:OWNER.id});
    assert.throws(()=>afterRestart.authorize(A),/Unauthorized world/);
    assert.equal(afterRestart.inspect('business',OWNER).mode,'QUARANTINED');
    assert.equal(gate.inspect('software',OWNER).mode,'ACTIVE');
  }finally{db.close();}
});
test('routine failures open temporary circuit, half-open probes, not security quarantine',()=>{
  const {db,gate,setTime}=fixture();
  try{
    gate.recordOutcome('business',false,MONITOR);
    assert.equal(gate.recordOutcome('business',false,MONITOR).mode,'CIRCUIT_OPEN');
    assert.throws(()=>gate.authorize(A),/temporarily unavailable/);
    assert.equal(gate.recordOutcome('business',true,MONITOR).mode,'CIRCUIT_OPEN'); // cannot bypass cooldown
    setTime(1051);
    assert.equal(gate.authorize(A).mode,'PROBING');
    assert.throws(()=>gate.authorize(A),/already probing/);
    assert.equal(gate.recordOutcome('business',true,MONITOR).mode,'ACTIVE');
    assert.equal(gate.authorize(A).world,'business');
    assert.equal(gate.authorize(B).world,'software');
  }finally{db.close();}
});
test('probe expiration reopens circuit in committed state rather than rolling back',()=>{
  const {db,gate,setTime}=fixture();
  try{
    gate.recordOutcome('business',false,MONITOR);
    gate.recordOutcome('business',false,MONITOR);
    setTime(1051);
    assert.equal(gate.authorize(A).mode,'PROBING');
    setTime(1103);
    assert.throws(()=>gate.authorize(A),/Probe expired/);
    assert.equal(gate.inspect('business',OWNER).mode,'CIRCUIT_OPEN');
  }finally{db.close();}
});
test('suspected compromise requires two independent probes, reviewer and owner; old token never revives',()=>{
  const {db,gate}=fixture();
  try{
    assert.throws(()=>gate.quarantine('business','CREDENTIAL_LEAK','incident-ref',OTHER_ADMIN),/Trusted security authority/);
    assert.equal(gate.quarantine('business','CREDENTIAL_LEAK','incident-ref',MONITOR).mode,'QUARANTINED');
    assert.throws(()=>gate.authorize(A),/Unauthorized world/);
    assert.equal(gate.authorize(B).world,'software');
    assert.throws(()=>gate.stageRecovery('business',A,{
      cleanWorkload:true,securityScan:true,storageIntegrity:true,credentialsRotated:true,
    },'same-key',OWNER),/Old credential cannot be reused/);
    const stage=gate.stageRecovery('business',A2,{
      cleanWorkload:true,securityScan:true,storageIntegrity:true,credentialsRotated:true,
    },'clean-container-and-key-record',OWNER);
    assert.equal(stage.mode,'VERIFYING');
    assert.throws(()=>gate.authorize(A2),/Unauthorized world/);
    assert.throws(()=>gate.approveRecovery('business',OWNER),/incomplete/);
    assert.equal(gate.recordRecoveryProbe('business',true,'probe-1',MONITOR).healthyProbes,1);
    assert.equal(gate.recordRecoveryProbe('business',true,'probe-2',MONITOR).healthyProbes,2);
    assert.throws(()=>gate.approveRecovery('business',OWNER),/Independent security attestation/);
    assert.throws(()=>gate.attestRecovery('business','security-review',FALSE_REVIEWER),/author cannot independently attest/);
    const approved=gate.attestRecovery('business','independent-attestation-001',REVIEWER);
    assert.equal(approved.credentialsEnabled,false);
    assert.equal(gate.approveRecovery('business',OWNER).mode,'ACTIVE');
    assert.equal(gate.authorize(A2).world,'business');
    assert.throws(()=>gate.authorize(A),/Unauthorized world/);
    assert.equal(gate.authorize(B).world,'software');
    const events=db.prepare("SELECT event FROM immunity_audit WHERE world='business'").all().map(x=>x.event);
    assert.ok(events.includes('QUARANTINED_CREDENTIAL_LEAK'));
    assert.ok(events.includes('RECOVERY_APPROVED'));
  }finally{db.close();}
});
test('failed recovery probe quarantines again and does not activate staged credential',()=>{
  const {db,gate}=fixture();
  try{
    gate.quarantine('business','OWNER_ISOLATION','owner-incident',OWNER);
    gate.stageRecovery('business',A2,{
      cleanWorkload:true,securityScan:true,storageIntegrity:true,credentialsRotated:true,
    },'rebuild-evidence',OWNER);
    assert.equal(gate.recordRecoveryProbe('business',false,'failed-integrity-probe',MONITOR).mode,'QUARANTINED');
    assert.equal(gate.inspect('business',OWNER).mode,'QUARANTINED');
    assert.throws(()=>gate.authorize(A2),/Unauthorized world/);
    assert.equal(gate.authorize(B).world,'software');
  }finally{db.close();}
});

test('rate anomaly counters reset on a new interval, reducing false quarantine across unrelated windows',()=>{
  const {db,gate,setTime}=fixture({maxRequests:1});
  try{
    gate.authorize(A);
    assert.throws(()=>gate.authorize(A),/rate limited/);
    assert.equal(gate.inspect('business',OWNER).mode,'ACTIVE');
    setTime(2100);
    assert.equal(gate.authorize(A).world,'business');
    assert.throws(()=>gate.authorize(A),/rate limited/);
    assert.equal(gate.inspect('business',OWNER).mode,'ACTIVE');
    assert.equal(gate.authorize(B).world,'software');
  }finally{db.close();}
});

test('late healthy response cannot close an expired half-open circuit',()=>{
  const {db,gate,setTime}=fixture();
  try{
    gate.recordOutcome('business',false,MONITOR);
    gate.recordOutcome('business',false,MONITOR);
    setTime(1051);
    assert.equal(gate.authorize(A).mode,'PROBING');
    setTime(1103);
    assert.equal(gate.recordOutcome('business',true,MONITOR).mode,'CIRCUIT_OPEN');
    assert.equal(gate.inspect('business',OWNER).mode,'CIRCUIT_OPEN');
    assert.equal(gate.authorize(B).world,'software');
  }finally{db.close();}
});


test('healthy monitor checks do not erase authenticated abuse evidence in a rate window',()=>{
  const {db,gate}=fixture({maxRequests:1,tripRateViolations:2});
  try{
    gate.authorize(A);
    assert.throws(()=>gate.authorize(A),/rate limited/);
    assert.equal(db.prepare("SELECT limit_violations FROM immunity_worlds WHERE world='business'").get().limit_violations,1);
    assert.equal(gate.recordOutcome('business',true,MONITOR).mode,'ACTIVE');
    assert.equal(db.prepare("SELECT limit_violations FROM immunity_worlds WHERE world='business'").get().limit_violations,1);
    assert.throws(()=>gate.authorize(A),/rate limited/);
    assert.equal(gate.inspect('business',OWNER).mode,'QUARANTINED');
    assert.equal(gate.authorize(B).world,'software');
  }finally{db.close();}
});
test('recovery approval demands separate probe evidence and rejects replayed successful probes',()=>{
  const {db,gate}=fixture();
  try{
    gate.quarantine('business','OWNER_ISOLATION','incident-rx',OWNER);
    gate.stageRecovery('business',A2,{
      cleanWorkload:true,securityScan:true,storageIntegrity:true,credentialsRotated:true,
    },'rebuild-evidence-rx',OWNER);
    assert.equal(gate.recordRecoveryProbe('business',true,'readiness-1',MONITOR).healthyProbes,1);
    assert.throws(()=>gate.recordRecoveryProbe('business',true,'readiness-1',MONITOR),/Distinct probe evidence required/);
    assert.throws(()=>gate.attestRecovery('business','review-before-probes',REVIEWER),/probes incomplete/);
    assert.equal(gate.recordRecoveryProbe('business',true,'readiness-2',MONITOR).healthyProbes,2);
    assert.throws(()=>gate.recordRecoveryProbe('business',true,'readiness-3',MONITOR),/already complete/);
    assert.equal(gate.attestRecovery('business','review-rx',REVIEWER).attested,true);
    assert.equal(gate.approveRecovery('business',OWNER).mode,'ACTIVE');
    assert.equal(gate.authorize(A2).world,'business');
  }finally{db.close();}
});


test('legacy recoveries are forced to repeat probes instead of trusting unverifiable evidence',()=>{
  const {db,gate}=fixture();
  try{
    gate.quarantine('business','OWNER_ISOLATION','legacy-incident',OWNER);
    gate.stageRecovery('business',A2,{
      cleanWorkload:true,securityScan:true,storageIntegrity:true,credentialsRotated:true,
    },'legacy-rebuild',OWNER);
    gate.recordRecoveryProbe('business',true,'legacy-probe-1',MONITOR);
    assert.equal(gate.inspect('business',OWNER).recoveryProbes,1);
    db.exec('ALTER TABLE immunity_recovery DROP COLUMN first_probe_evidence');
    ensureWorldImmunitySchema(db);
    assert.equal(gate.inspect('business',OWNER).recoveryProbes,0);
    assert.throws(()=>gate.approveRecovery('business',OWNER),/incomplete/);
    assert.throws(()=>gate.authorize(A2),/Unauthorized world/);
    assert.equal(gate.authorize(B).world,'software');
  }finally{db.close();}
});

test('audit chain detects evidence mutation without affecting any other world',()=>{
  const {db,gate}=fixture();
  try{
    gate.recordOutcome('business',false,MONITOR);
    gate.recordOutcome('business',true,MONITOR);
    assert.equal(verifyWorldImmunityAudit(db,'business').valid,true);
    assert.ok(verifyWorldImmunityAudit(db,'business').verifiedEvents>=2);
    assert.equal(verifyWorldImmunityAudit(db,'software').valid,true);
    db.prepare("UPDATE immunity_audit SET evidence_reference='tampered-evidence' WHERE world='business' AND event='HEALTHY'").run();
    assert.equal(verifyWorldImmunityAudit(db,'business').valid,false);
    assert.equal(verifyWorldImmunityAudit(db,'software').valid,true);
    assert.equal(gate.authorize(B).world,'software');
  }finally{db.close();}
});
test('legacy audit events are explicitly marked unverifiable while new entries chain',()=>{
  const {db,gate}=fixture();
  try{
    db.prepare("INSERT INTO immunity_audit(id,world,event,actor_id,evidence_reference,created_at) VALUES(?,?,?,?,?,?)")
      .run('legacy-entry','business','LEGACY','legacy-actor','old-record','2026-01-01T00:00:00.000Z');
    gate.recordOutcome('business',true,MONITOR);
    const result=verifyWorldImmunityAudit(db,'business');
    assert.equal(result.valid,true);
    assert.equal(result.legacyEvents,1);
    assert.ok(result.verifiedEvents>=2);
    assert.equal(result.externalCheckpointRequired,true);
  }finally{db.close();}
});
