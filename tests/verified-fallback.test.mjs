import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {fallbackSigningMessage,verifyReadOnlyFallback} from '../src/security/verified-fallback.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const time=Date.parse('2026-11-16T10:00:00.000Z');
const principal={world:'business',permission:'results:read'};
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
  const result=verifyReadOnlyFallback({snapshot:sample(),principal,service:'results',at:time,publicKey});
  assert.equal(result.source,'SIGNED_READ_ONLY_FALLBACK');
  assert.equal(result.world,'business');
  assert.equal(result.writesPermitted,false);
  assert.equal(result.robotExecutionPermitted,false);
});
test('fallback rejects tampered payload, unauthorized world and write-only permission',()=>{
  const snapshot=sample();
  assert.throws(()=>verifyReadOnlyFallback({snapshot:{...snapshot,payloadJson:'{"summary":"tampered"}'},principal,service:'results',at:time,publicKey}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({snapshot,principal:{world:'market',permission:'results:read'},service:'results',at:time,publicKey}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({snapshot,principal:{world:'business',permission:'orders:create'},service:'results',at:time,publicKey}),/Verified fallback unavailable/);
});
test('fallback rejects expired, stale or wrong trust-anchor signatures',()=>{
  const snapshot=sample();
  const wrong=generateKeyPairSync('ed25519').publicKey;
  assert.throws(()=>verifyReadOnlyFallback({snapshot,principal,service:'results',at:time+31_000,publicKey}),/Verified fallback unavailable/);
  assert.throws(()=>verifyReadOnlyFallback({snapshot,principal,service:'results',at:time,publicKey:wrong}),/Verified fallback unavailable/);
});
