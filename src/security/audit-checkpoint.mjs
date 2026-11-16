/**
 * Explicit operator-authorized audit checkpoint for secure offline backup.
 * Never stores a signing private key and never creates a checkpoint automatically.
 * Operator must keep the Ed25519 private key in an offline/HSM/KMS context;
 * the stored checkpoint must be immutable and independently retained.
 */
import {KeyObject,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {verifyWorldImmunityAudit} from './world-immunity.mjs';

const HEX=/^[a-f0-9]{64}$/;
const B64=/^[A-Za-z0-9+/]{86}==$/;
function message(data){
  return Buffer.from(JSON.stringify([
    'JENAN_IMMUNITY_AUDIT_CHECKPOINT_V1',data.world,data.terminalHash,
    data.verifiedEvents,data.legacyEvents,data.issuedAt,
  ]),'utf8');
}
function asPrivate(key){
  const value=key instanceof KeyObject?key:createPrivateKey(key);
  if(value.type!=='private'||value.asymmetricKeyType!=='ed25519')throw Error('Offline Ed25519 private key required');
  return value;
}
function asPublic(key){
  const value=key instanceof KeyObject?key:createPublicKey(key);
  if(value.type!=='public'||value.asymmetricKeyType!=='ed25519')throw Error('Pinned Ed25519 public key required');
  return value;
}
export function createAuditCheckpoint(db,world,privateKey,{issuedAt=new Date().toISOString()}={}){
  const summary=verifyWorldImmunityAudit(db,world);
  if(!summary.valid||summary.verifiedEvents<1||!Number.isFinite(Date.parse(issuedAt)))
    throw Error('Audit ledger cannot be checkpointed without verified events');
  const data={
    world,terminalHash:summary.terminalHash,
    verifiedEvents:summary.verifiedEvents,legacyEvents:summary.legacyEvents,issuedAt,
  };
  return Object.freeze({...data,signature:sign(null,message(data),asPrivate(privateKey)).toString('base64')});
}
export function verifyAuditCheckpoint(db,checkpoint,pinnedPublicKey,{at=Date.now(),maxAgeMs=24*60*60_000}={}){
  try{
    if(!checkpoint||typeof checkpoint!=='object'||Array.isArray(checkpoint)||!HEX.test(checkpoint.terminalHash)||
      !B64.test(checkpoint.signature)||!Number.isSafeInteger(checkpoint.verifiedEvents)||
      checkpoint.verifiedEvents<1||!Number.isSafeInteger(checkpoint.legacyEvents)||checkpoint.legacyEvents<0||
      typeof checkpoint.world!=='string'||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<=0)
      return false;
    const created=Date.parse(checkpoint.issuedAt);
    if(!Number.isFinite(created)||created>at||at-created>maxAgeMs)return false;
    if(!verify(null,message(checkpoint),asPublic(pinnedPublicKey),Buffer.from(checkpoint.signature,'base64')))
      return false;
    const current=verifyWorldImmunityAudit(db,checkpoint.world);
    return current.valid&&current.terminalHash===checkpoint.terminalHash&&
      current.verifiedEvents===checkpoint.verifiedEvents&&current.legacyEvents===checkpoint.legacyEvents;
  }catch{return false;}
}
