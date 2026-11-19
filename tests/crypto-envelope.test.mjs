import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ENVELOPE_VERSION,ENVELOPE_ALGORITHM,MAX_PLAINTEXT_BYTES,
  parseKeyRing,generateKey,sealEnvelope,openEnvelope,
  rewrapEnvelope,reencryptEnvelope,isEnvelope,claimsEnvelope
} from '../src/security/crypto-envelope.mjs';

function ring(active='key-01',second=false){
  const a=generateKey(), b=generateKey();
  return parseKeyRing(JSON.stringify(second?{'key-01':a,'key-02':b}:{'key-01':a}),active);
}

test('sealed Arabic JSON is authenticated, opaque and bound to correct AAD',()=>{
  const keyring=ring();
  const value={world:'intelligence',details:{title:'مركز المعلومات',count:5},list:['روبوت','أكاديمية']};
  const envelope=sealEnvelope(value,'intelligence|dataset|row1',keyring);
  assert.equal(envelope.v,ENVELOPE_VERSION);
  assert.equal(envelope.alg,ENVELOPE_ALGORITHM);
  assert.equal(isEnvelope(envelope),true);
  assert.equal(claimsEnvelope(envelope),true);
  assert.deepEqual(openEnvelope(envelope,'intelligence|dataset|row1',keyring),value);
  assert.ok(!JSON.stringify(envelope).includes('مركز المعلومات'));
  assert.throws(()=>openEnvelope(envelope,'other-world|dataset|row1',keyring),/AUTHENTICATION_FAILED/);
});

test('random data keys and nonces prevent repeated ciphertext equality',()=>{
  const k=ring(),value={p:'same'};
  const a=sealEnvelope(value,'world|row|column',k),b=sealEnvelope(value,'world|row|column',k);
  assert.notDeepEqual(a,b);
  assert.notEqual(a.ct,b.ct);
  assert.notEqual(a.wdek,b.wdek);
});

test('modification of ciphertext, tag, wrapped key, iv, or key id fails',()=>{
  const k=ring('key-01',true),value=sealEnvelope({record:'secret'},'world|row',k);
  for(const field of ['ct','wdek','iv']){
    const flip=value[field][0]==='A'?'B':'A';
    const copy={...value,[field]:flip+value[field].slice(1)};
    assert.throws(()=>openEnvelope(copy,'world|row',k),/AUTHENTICATION_FAILED|ENVELOPE_MALFORMED/);
  }
  assert.throws(()=>openEnvelope({...value,kid:'key-02'},'world|row',k),/AUTHENTICATION_FAILED/);
});

test('destroyed envelopes do not fall back to plain JSON',()=>{
  const k=ring(),e=sealEnvelope('private','world|field',k);
  assert.equal(isEnvelope({...e,ct:undefined}),false);
  assert.equal(claimsEnvelope({...e,ct:undefined}),true);
  assert.throws(()=>openEnvelope({...e,ct:undefined},'world|field',k),/ENVELOPE_MALFORMED/);
  assert.throws(()=>openEnvelope({...e,iv:'---'},'world|field',k),/ENVELOPE_MALFORMED/);
});

test('key wrap rotation preserves content ciphertext; re-encryption refreshes data key',()=>{
  const k=ring('key-02',true);
  const value=sealEnvelope({secret:42},'world|record',k,'key-01');
  const rotated=rewrapEnvelope(value,'world|record',k);
  assert.equal(rotated.kid,'key-02');
  assert.equal(rotated.ct,value.ct);
  assert.notEqual(rotated.wdek,value.wdek);
  assert.deepEqual(openEnvelope(rotated,'world|record',k),{secret:42});
  const reencrypted=reencryptEnvelope(rotated,'world|record',k);
  assert.notEqual(reencrypted.ct,rotated.ct);
  assert.deepEqual(openEnvelope(reencrypted,'world|record',k),{secret:42});
});

test('key rotation cannot access unknown key or wrong context',()=>{
  const k=ring(),e=sealEnvelope('data','world|field',k);
  assert.throws(()=>rewrapEnvelope(e,'world|field',k,'key-unknown'),/KEY_UNAVAILABLE/);
  assert.throws(()=>rewrapEnvelope(e,'other-world|field',k),/AUTHENTICATION_FAILED/);
});

test('invalid rings, noncanonical keys, missing active key or repeated key are refused',()=>{
  const a=generateKey();
  assert.throws(()=>parseKeyRing('not json','key-01'),/KEYRING_INVALID/);
  assert.throws(()=>parseKeyRing('{}','key-01'),/KEYRING_INVALID/);
  assert.throws(()=>parseKeyRing(JSON.stringify({'key-01':a}),'missing'),/KEYRING_INVALID/);
  assert.throws(()=>parseKeyRing(JSON.stringify({'key-01':'123'}),'key-01'),/KEYRING_INVALID/);
  assert.throws(()=>parseKeyRing(JSON.stringify({'key-01':a,'key-02':a}),'key-01'),/KEYRING_INVALID/);
  assert.throws(()=>parseKeyRing(JSON.stringify({'x':a}),'x'),/KEYRING_INVALID/);
  assert.equal(ring().keyIds().length,1);
});

test('oversized data, non-JSON values and invalid AAD are rejected',()=>{
  const k=ring();
  assert.throws(()=>sealEnvelope({text:'x'.repeat(MAX_PLAINTEXT_BYTES)},'valid|aad',k),/VALUE_NOT_ENCRYPTABLE/);
  assert.throws(()=>sealEnvelope(undefined,'valid|aad',k),/VALUE_NOT_ENCRYPTABLE/);
  assert.throws(()=>sealEnvelope({nested:1},'',k),/ENVELOPE_MALFORMED/);
  const circular={};circular.self=circular;
  assert.throws(()=>sealEnvelope(circular,'valid|aad',k),/VALUE_NOT_ENCRYPTABLE/);
});

test('keyring never exposes master keys as public properties or methods',()=>{
  const k=ring();
  assert.equal(Object.hasOwn(k,'keyBytes'),false);
  assert.equal('keyBytes' in k,false);
  assert.deepEqual(Object.keys(k),['activeKeyId']);
  assert.equal(JSON.stringify(k).includes('key-01'),true);
  assert.ok(!JSON.stringify(k).includes(generateKey()));
});
