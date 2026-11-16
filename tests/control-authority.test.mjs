import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../src/core.mjs';
import {ensureWorldImmunitySchema,createWorldImmunity} from '../src/security/world-immunity.mjs';
import {createControlAuthority} from '../src/security/control-authority.mjs';

const ownerSecret='o'.repeat(64),monitorSecret='m'.repeat(64),reviewerSecret='r'.repeat(64);
const owner={id:'owner-uid',role:'SUPER_ADMIN',proof:ownerSecret};
const monitor={id:'monitor-uid',role:'SECURITY_MONITOR',proof:monitorSecret};
const reviewer={id:'reviewer-uid',role:'SECURITY_REVIEWER',proof:reviewerSecret};
function authority(){return createControlAuthority({
  ownerUserId:owner.id,monitorId:monitor.id,reviewerId:reviewer.id,
  ownerSecret,monitorSecret,reviewerSecret,
});}
test('production gate rejects privileged operations on role-only assertions',()=>{
  const db=openStore();ensureWorldImmunitySchema(db);
  try{
    assert.throws(()=>createWorldImmunity(db,{ownerUserId:owner.id,requireVerifiedActors:true}),
      /Authenticated security control-plane authority/);
    const gate=createWorldImmunity(db,{ownerUserId:owner.id,authority:authority(),requireVerifiedActors:true});
    assert.throws(()=>gate.enrollWorld('business','b'.repeat(64),{id:owner.id,role:'SUPER_ADMIN'}),
      /Trusted security authority/);
    gate.enrollWorld('business','b'.repeat(64),owner);
    assert.throws(()=>gate.quarantine('business','OWNER_ISOLATION','incident-1',
      {id:monitor.id,role:'SECURITY_MONITOR',proof:reviewerSecret}),/Trusted security authority/);
    assert.equal(gate.quarantine('business','OWNER_ISOLATION','incident-1',monitor).mode,'QUARANTINED');
  }finally{db.close();}
});
test('reviewer cannot impersonate owner and all independent control credentials are distinct',()=>{
  assert.throws(()=>createControlAuthority({
    ownerUserId:owner.id,monitorId:monitor.id,reviewerId:reviewer.id,
    ownerSecret,monitorSecret:ownerSecret,reviewerSecret,
  }),/Distinct trusted control-plane/);
  const trusted=authority();
  assert.equal(trusted.verify(owner,'SUPER_ADMIN'),true);
  assert.equal(trusted.verify(monitor,'SECURITY_MONITOR'),true);
  assert.equal(trusted.verify(reviewer,'SECURITY_REVIEWER'),true);
  assert.equal(trusted.verify({...owner,proof:reviewerSecret},'SUPER_ADMIN'),false);
  assert.equal(trusted.verify({...owner,role:'SECURITY_MONITOR'},'SECURITY_MONITOR'),false);
});
