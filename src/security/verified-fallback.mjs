/**
 * Read-only, independently signed fallback snapshots for healthy worlds.
 *
 * Signature must be issued by a separate offline / KMS protected signing key.
 * The public key must be pinned by the operator, not sent alongside the
 * untrusted snapshot. This module performs ZERO network I/O or write failover.
 */
import {createHash,createPublicKey,KeyObject,verify as verifySignature,timingSafeEqual} from 'node:crypto';
import {DomainError} from '../core.mjs';

const token=/^[a-z][a-z0-9_-]{1,69}$/;
const hex=/^[a-f0-9]{64}$/;
const MAX_BYTES=1_000_000;
function sha256(data){return createHash('sha256').update(data,'utf8').digest('hex');}
function reject(){throw new DomainError('Verified fallback unavailable',503);}
export function fallbackSigningMessage({world,service,version,classification,issuedAt,expiresAt,sha256:checksum}){
  // Security-significant classification must be in the Ed25519 signature.
  // V2 deliberately rejects old V1 snapshot signatures.
  return JSON.stringify(['JENAN_FALLBACK_V2',world,service,version,classification,issuedAt,expiresAt,checksum]);
}
const unsafeKeys=new Set(['__proto__','prototype','constructor']);
function validateAndFreezePayload(root){
  let nodes=0;
  const visit=(value,depth)=>{
    if(++nodes>20_000||depth>24)reject();
    if(value===null||typeof value==='string'||typeof value==='boolean')return value;
    if(typeof value==='number'){if(!Number.isFinite(value))reject();return value;}
    if(Array.isArray(value)){
      if(value.length>10_000)reject();
      for(const item of value)visit(item,depth+1);
      return Object.freeze(value);
    }
    if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype)reject();
    const entries=Object.entries(value);
    if(entries.length>2000)reject();
    for(const [key,item] of entries){
      if(unsafeKeys.has(key)||key.length>256)reject();
      visit(item,depth+1);
    }
    return Object.freeze(value);
  };
  return visit(root,0);
}

export function verifyReadOnlyFallback({
  snapshot,publicKey,principal,service,assertActive,at=Date.now(),maxAgeMs=15*60_000,
}={}){
  if(!principal||typeof principal.world!=='string'||!token.test(principal.world)||
     typeof principal.permission!=='string'||principal.permission!==service+':read'||
     typeof service!=='string'||!token.test(service)||typeof assertActive!=='function'||
     !snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||
     !Number.isFinite(at)||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<1)
    reject();
  // This must be bound to the actual authenticated gateway admission.
  // A signed cached response must not bypass a quarantine or revoked epoch.
  try{if(assertActive(principal)!==true)reject();}catch{reject();}
  if(snapshot.world!==principal.world||snapshot.service!==service||
     snapshot.classification!=='READ_ONLY_VERIFIED'||!Number.isSafeInteger(snapshot.version)||snapshot.version<1)
    reject();
  if(!hex.test(snapshot.sha256||'')||typeof snapshot.payloadJson!=='string'||
     Buffer.byteLength(snapshot.payloadJson,'utf8')>MAX_BYTES||!snapshot.payloadJson.length)
    reject();
  const issued=Date.parse(snapshot.issuedAt),expires=Date.parse(snapshot.expiresAt);
  if(!Number.isFinite(issued)||!Number.isFinite(expires)||issued>at||
     expires<=at||issued<at-maxAgeMs||expires-issued>maxAgeMs)
    reject();
  const actual=sha256(snapshot.payloadJson);
  if(!timingSafeEqual(Buffer.from(actual,'hex'),Buffer.from(snapshot.sha256,'hex')))reject();
  if(typeof snapshot.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(snapshot.signature))
    reject();
  const message=fallbackSigningMessage(snapshot);
  try{
    const trustedKey=publicKey instanceof KeyObject?publicKey:createPublicKey(publicKey);
    if(trustedKey.type!=='public'||trustedKey.asymmetricKeyType!=='ed25519')reject();
    if(!verifySignature(null,Buffer.from(message),trustedKey,Buffer.from(snapshot.signature,'base64')))
      reject();
  }catch{reject();}
  let payload;
  try{payload=JSON.parse(snapshot.payloadJson);}catch{reject();}
  if(!payload||typeof payload!=='object'||Array.isArray(payload))reject();
  const verifiedPayload=validateAndFreezePayload(payload);
  return Object.freeze({
    world:principal.world,service,version:snapshot.version,
    issuedAt:snapshot.issuedAt,expiresAt:snapshot.expiresAt,
    payload:verifiedPayload,source:'SIGNED_READ_ONLY_FALLBACK',writesPermitted:false,
    robotExecutionPermitted:false,
  });
}
