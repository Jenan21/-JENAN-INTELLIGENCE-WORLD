/**
 * Read-only, independently signed fallback snapshots for healthy worlds.
 *
 * Signature must be issued by a separate offline / KMS protected signing key.
 * The public key must be pinned by the operator, not sent alongside the
 * untrusted snapshot. This module performs ZERO network I/O or write failover.
 */
import {createHash,verify as verifySignature,timingSafeEqual} from 'node:crypto';
import {DomainError} from '../core.mjs';

const token=/^[a-z][a-z0-9_-]{1,69}$/;
const hex=/^[a-f0-9]{64}$/;
const MAX_BYTES=1_000_000;
function sha256(data){return createHash('sha256').update(data,'utf8').digest('hex');}
function reject(){throw new DomainError('Verified fallback unavailable',503);}
export function fallbackSigningMessage({world,service,version,issuedAt,expiresAt,sha256:checksum}){
  return JSON.stringify(['JENAN_FALLBACK_V1',world,service,version,issuedAt,expiresAt,checksum]);
}
export function verifyReadOnlyFallback({
  snapshot,publicKey,principal,service,at=Date.now(),maxAgeMs=15*60_000,
}={}){
  if(!principal||typeof principal.world!=='string'||!token.test(principal.world)||
     typeof principal.permission!=='string'||!principal.permission.endsWith(':read')||
     typeof service!=='string'||!token.test(service)||
     !snapshot||typeof snapshot!=='object'||Array.isArray(snapshot)||
     !Number.isFinite(at)||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<1)
    reject();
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
  if(typeof snapshot.signature!=='string'||snapshot.signature.length<70||snapshot.signature.length>1024)
    reject();
  const message=fallbackSigningMessage(snapshot);
  try{
    if(!verifySignature(null,Buffer.from(message),publicKey,Buffer.from(snapshot.signature,'base64')))
      reject();
  }catch{reject();}
  let payload;
  try{payload=JSON.parse(snapshot.payloadJson);}catch{reject();}
  if(!payload||typeof payload!=='object'||Array.isArray(payload))reject();
  return Object.freeze({
    world:principal.world,service,version:snapshot.version,
    issuedAt:snapshot.issuedAt,expiresAt:snapshot.expiresAt,
    payload,source:'SIGNED_READ_ONLY_FALLBACK',writesPermitted:false,
    robotExecutionPermitted:false,
  });
}
