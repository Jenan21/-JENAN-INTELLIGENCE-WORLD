import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {openStore} from '../src/core.mjs';
import {ensureWorldImmunitySchema,createWorldImmunity} from '../src/security/world-immunity.mjs';
import {createWorldGatewayAdmission} from '../src/security/gateway-admission.mjs';
import {fallbackSigningMessage} from '../src/security/verified-fallback.mjs';
const owner={id:'owner-id',role:'SUPER_ADMIN'};
const monitor={id:'trusted-security-monitor',role:'SECURITY_MONITOR'};
const tokenBusiness='b'.repeat(64),tokenSoftware='s'.repeat(64);
const make=()=>{
  const db=openStore();ensureWorldImmunitySchema(db);
  const immunity=createWorldImmunity(db,{ownerUserId:owner.id,maxRequests:10});
  immunity.enrollWorld('business',tokenBusiness,owner);
  immunity.enrollWorld('software',tokenSoftware,owner);
  const api=createWorldGatewayAdmission(immunity,{worldPermissions:{
    business:{operations:['orders:create','orders:read','results:read']},
    software:{operations:['orders:read','results:read']},
  }});
  return {db,immunity,api};
};
const call=(api,authorization,method='GET',path='/api/bridge/orders',contentLength=null)=>
  api.authorizeOperation({authorization,method,path,contentLength});
test('gateway uses server-verified bearer identity, never caller world ID',()=>{
  const {db,api}=make();
  try{
    assert.deepEqual(call(api,'Bearer '+tokenBusiness).world,'business');
    assert.deepEqual(call(api,'Bearer '+tokenSoftware).world,'software');
    assert.throws(()=>call(api,'Bearer invalid'),/Unauthorized world/);
    assert.throws(()=>call(api,null),/Unauthorized world/);
    assert.throws(()=>call(api,'Bearer '+tokenSoftware,'POST','/api/bridge/orders'),/World scope denied/);
    assert.equal(call(api,'Bearer '+tokenBusiness,'POST','/api/bridge/orders').permission,'orders:create');
  }finally{db.close();}
});
test('unapproved endpoints and oversized requests fail before invoking service',()=>{
  const {db,api}=make();
  try{
    assert.throws(()=>call(api,'Bearer '+tokenBusiness,'POST','/api/bridge/knowledge'),/Route unavailable/);
    assert.throws(()=>call(api,'Bearer '+tokenBusiness,'POST','/api/bridge/orders',120001),/Payload too large/);
    assert.throws(()=>createWorldGatewayAdmission({
      authorize:()=>({world:'business',epoch:1}),
      assertWorldEpoch:()=>true,
    },{worldPermissions:{business:{operations:['*']}}}),/Invalid trusted server-side gateway policy/);
  }finally{db.close();}
});
test('quarantined world is rejected while healthy world remains admitted',()=>{
  const {db,api,immunity}=make();
  try{
    immunity.quarantine('business','SUSPECTED_COMPROMISE','incident-239',monitor);
    assert.throws(()=>call(api,'Bearer '+tokenBusiness),/Unauthorized world/);
    assert.equal(call(api,'Bearer '+tokenSoftware).world,'software');
  }finally{db.close();}
});

test('previously admitted world request is fenced out immediately after quarantine',()=>{
  const {db,api,immunity}=make();
  try{
    const active=call(api,'Bearer '+tokenBusiness,'POST','/api/bridge/orders');
    assert.equal(api.assertActive(active),true);
    assert.throws(()=>api.assertActive({...active}),/Unrecognized world principal/);
    immunity.quarantine('business','CREDENTIAL_LEAK','gateway-incident-1',
      {id:'security-daemon',role:'SECURITY_MONITOR'});
    assert.throws(()=>api.assertActive(active),/World permission revoked/);
    const other=call(api,'Bearer '+tokenSoftware);
    assert.equal(api.assertActive(other),true);
  }finally{db.close();}
});

test('signed fallback is available only through authenticated gateway principal and is revoked on quarantine',()=>{
  const {db,api,immunity}=make();
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const at=Date.parse('2026-11-16T12:00:00Z');
  try{
    const admission=call(api,'Bearer '+tokenBusiness,'GET','/api/bridge/results');
    const payloadJson=JSON.stringify({summary:'verified cached result'});
    const snapshot={world:'business',service:'results',version:1,classification:'READ_ONLY_VERIFIED',
      issuedAt:new Date(at-1000).toISOString(),expiresAt:new Date(at+30000).toISOString(),
      payloadJson,sha256:createHash('sha256').update(payloadJson).digest('hex')};
    snapshot.signature=sign(null,Buffer.from(fallbackSigningMessage(snapshot)),privateKey).toString('base64');
    assert.equal(api.readSignedFallback({admission,snapshot,publicKey,service:'results',at}).writesPermitted,false);
    assert.throws(()=>api.readSignedFallback({admission:{...admission},snapshot,publicKey,service:'results',at}),/Verified fallback unavailable/);
    immunity.quarantine('business','SUSPECTED_COMPROMISE','fallback-fencing-incident',monitor);
    assert.throws(()=>api.readSignedFallback({admission,snapshot,publicKey,service:'results',at}),/Verified fallback unavailable/);
    assert.equal(call(api,'Bearer '+tokenSoftware).world,'software');
  }finally{db.close();}
});
