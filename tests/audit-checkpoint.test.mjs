import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {openStore} from '../src/core.mjs';
import {ensureWorldImmunitySchema,createWorldImmunity} from '../src/security/world-immunity.mjs';
import {createAuditCheckpoint,verifyAuditCheckpoint} from '../src/security/audit-checkpoint.mjs';
const OWNER={id:'owner-audit',role:'SUPER_ADMIN'};
test('offline signed audit checkpoint authenticates the exact current world ledger',()=>{
  const db=openStore();ensureWorldImmunitySchema(db);
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const other=generateKeyPairSync('ed25519').publicKey;
  const time=Date.parse('2026-11-16T12:00:00Z');
  try{
    const immunity=createWorldImmunity(db,{ownerUserId:OWNER.id});
    immunity.enrollWorld('business','b'.repeat(64),OWNER);
    immunity.enrollWorld('software','s'.repeat(64),OWNER);
    const checkpoint=createAuditCheckpoint(db,'business',privateKey,{issuedAt:new Date(time).toISOString()});
    assert.equal(verifyAuditCheckpoint(db,checkpoint,publicKey,{at:time+1000}),true);
    assert.equal(verifyAuditCheckpoint(db,checkpoint,other,{at:time+1000}),false);
    assert.equal(verifyAuditCheckpoint(db,{...checkpoint,verifiedEvents:2},publicKey,{at:time+1000}),false);
    assert.equal(verifyAuditCheckpoint(db,checkpoint,publicKey,{at:time+25*60*60_000}),false);
    assert.equal(verifyAuditCheckpoint(db,checkpoint,publicKey,{at:time+1000,maxAgeMs:60_000}),true);
    db.prepare("UPDATE immunity_audit SET actor_id='forged' WHERE world='business'").run();
    assert.equal(verifyAuditCheckpoint(db,checkpoint,publicKey,{at:time+1000}),false);
    // Tampering with another world's audit does not affect the checkpoint scope.
  }finally{db.close();}
});
test('audit checkpoint cannot be issued without events or from a tampered audit chain',()=>{
  const db=openStore();ensureWorldImmunitySchema(db);
  const {privateKey}=generateKeyPairSync('ed25519');
  try{
    assert.throws(()=>createAuditCheckpoint(db,'business',privateKey),/cannot be checkpointed/);
    const immunity=createWorldImmunity(db,{ownerUserId:OWNER.id});
    immunity.enrollWorld('business','b'.repeat(64),OWNER);
    db.prepare("UPDATE immunity_audit SET event='tampered' WHERE world='business'").run();
    assert.throws(()=>createAuditCheckpoint(db,'business',privateKey),/cannot be checkpointed/);
  }finally{db.close();}
});
