import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {fallbackSigningMessage,verifyReadOnlyFallback} from '../src/security/verified-fallback.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const time=Date.parse('2026-11-16T10:00:00.000Z');
const principal={world:'business',permission:'results:read'};
const assertActive=()=>true;
function sample(){
  const payloadJson=JSON.stringify({summary:'approved public summary',count:3});
  const snapshot={
    world:'business',service:'results',version:1,
    classification:'READ_ONLY_VERIFIED',
    issuedAt:new Date(time-30_000).toISOString(),
    expiresAt:new Date(time+30_000).toISOString(),
    sha256:createHash('sha256').update(payloadJson).digest('hex'),
    payloadJson,
  };
  snapshot.signature=sign(null,Buffer.from(fallbackSigningMessage(snapshot)),privateKey).toString('base64');
  return snapshot;
}
test('clean signed fallback is bound to healthy authorized world and is read-only',()=>{
  const result=verifyReadOnlyFallback({assertActive,snapshot:sample(),principal,service:'results',at:time,publicKey});
  assert.equal(result.source,'SIGNED_READ_ONLY_FALLBACK');
  assert.equal(result.world,'business');
  assert.equal(result.writesPermitted,false);
  assert.equal(result.robotExecutionPermitted,false);
});
test('fallback rejects tampered payload, unauthorized world and write-only permission',()=>{
  const snapshot=sample();
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot:{...snapshot,payloadJson:'{"summary":"tampered"}'},principal,service:'results',at:time,publicKey}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot,principal:{world:'market',permission:'results:read'},service:'results',at:time,publicKey}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot,principal:{world:'business',permission:'orders:create'},service:'results',at:time,publicKey}),/Verified fallback unavailable/);
});
test('fallback rejects expired, stale or wrong trust-anchor signatures',()=>{
  const snapshot=sample();
  const wrong=generateKeyPairSync('ed25519').publicKey;
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot,principal,service:'results',at:time+31_000,publicKey}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot,principal,service:'results',at:time,publicKey:wrong}),/Verified fallback unavailable/);
});


test('fallback cannot be served without an active gateway admission, or after world quarantine',()=>{
  const snapshot=sample();
  assert.throws(()=>verifyReadOnlyFallback({snapshot,principal,service:'results',at:time,publicKey}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({snapshot,principal,service:'results',at:time,publicKey,assertActive:()=>false}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({snapshot,principal,service:'results',at:time,publicKey,assertActive:()=>{throw new Error('Quarantined');}}),/Verified fallback unavailable/);
});
test('signed fallback classification and exact service read scope cannot be substituted',()=>{
  const snapshot=sample();
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot:{...snapshot,classification:'UNVERIFIED'},principal,service:'results',at:time,publicKey}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot:{...snapshot,classification:'READ_ONLY_VERIFIED'},principal:{world:'business',permission:'orders:read'},service:'results',at:time,publicKey}),/Verified fallback unavailable/);
  const changed={...snapshot,classification:'UNVERIFIED'};
  changed.signature=sign(null,Buffer.from(fallbackSigningMessage(changed)),privateKey).toString('base64');
  changed.classification='READ_ONLY_VERIFIED';
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot:changed,principal,service:'results',at:time,publicKey}),/Verified fallback unavailable/);
});

test('fallback requires an Ed25519 public verification key and canonical signature',()=>{
  const snapshot=sample();
  const rsa=generateKeyPairSync('rsa',{modulusLength:2048}).publicKey;
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot,principal,service:'results',at:time,publicKey:rsa}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot:{...snapshot,signature:snapshot.signature+' '},principal,service:'results',at:time,publicKey}),/Verified fallback unavailable/);
});

test('signed fallback does not accept prototype-poisoning content and freezes all trusted nested values',()=>{
  const snapshot=sample();
  const payloadJson='{"summary":"approved","nested":{"scores":[1,2,{"ok":true}]}}';
  const good={...snapshot,payloadJson,
    sha256:createHash('sha256').update(payloadJson).digest('hex')};
  good.signature=sign(null,Buffer.from(fallbackSigningMessage(good)),privateKey).toString('base64');
  const verified=verifyReadOnlyFallback({assertActive,snapshot:good,principal,service:'results',at:time,publicKey});
  assert.equal(Object.isFrozen(verified.payload),true);
  assert.equal(Object.isFrozen(verified.payload.nested),true);
  assert.equal(Object.isFrozen(verified.payload.nested.scores),true);
  assert.equal(Object.isFrozen(verified.payload.nested.scores[2]),true);
  const poisonJson='{"__proto__":{"admin":true},"ok":true}';
  const poison={...snapshot,payloadJson:poisonJson,sha256:createHash('sha256').update(poisonJson).digest('hex')};
  poison.signature=sign(null,Buffer.from(fallbackSigningMessage(poison)),privateKey).toString('base64');
  assert.throws(()=>verifyReadOnlyFallback({assertActive,snapshot:poison,principal,service:'results',at:time,publicKey}),/Verified fallback unavailable/);
});
