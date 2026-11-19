import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../src/server.mjs';
import {openStore} from '../src/core.mjs';
import {openImmunityStore} from '../src/security/immunity-store.mjs';
import {createWorldImmunity} from '../src/security/world-immunity.mjs';

const owner='owner-uid';
const B='b'.repeat(64),M='m'.repeat(64),O='o'.repeat(64),R='r'.repeat(64),P='p'.repeat(64);
const config={dbPath:':memory:',ownerSecret:O,reviewerSecret:R,portalSecret:P,
  ownerUserId:owner,enforceImmunity:true,
  worldTokensJSON:JSON.stringify({business:B,market:M}),
  worldPermissions:{
    business:{operations:['orders:create','orders:read','results:read']},
    market:{operations:['orders:create','orders:read','results:read']},
  }};

test('world revocation survives private HTTP server restart in separate security database',async()=>{
  const factoryDb=openStore();
  const securityDb=openImmunityStore(':memory:');
  let server;
  try{
    const setup=createServer({...config,db:factoryDb,immunityDb:securityDb});
    server=setup.server;
    assert.equal(setup.securityDb,securityDb);
    assert.equal(factoryDb.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='immunity_worlds'").get().n,0);
    assert.equal(securityDb.prepare('SELECT COUNT(*) AS n FROM immunity_worlds').get().n,2);
    const monitor={id:'trusted-monitor',role:'SECURITY_MONITOR'};
    createWorldImmunity(securityDb,{ownerUserId:owner})
      .quarantine('business','SUSPECTED_COMPROMISE','separate-control-plane-incident',monitor);
    assert.equal(securityDb.prepare("SELECT mode FROM immunity_worlds WHERE world='business'").get().mode,'QUARANTINED');
    const next=createServer({...config,db:factoryDb,immunityDb:securityDb});
    server=next.server; // no listener started
    assert.equal(securityDb.prepare("SELECT mode FROM immunity_worlds WHERE world='business'").get().mode,'QUARANTINED');
    assert.equal(securityDb.prepare("SELECT revoked FROM immunity_credentials WHERE world='business'").get().revoked,1);
    assert.equal(securityDb.prepare("SELECT revoked FROM immunity_credentials WHERE world='market'").get().revoked,0);
  }finally{
    factoryDb.close();securityDb.close();
  }
});
test('production path policy refuses shared factory/immunity file and missing dedicated path',()=>{
  // Leave NODE_ENV untouched: a separate, standalone process test can set it.
  // This assertion tests store-level constraints, not a simulated cloud deployment.
  assert.throws(()=>openImmunityStore(':memory:',{production:true}),/absolute path/);
  assert.throws(()=>openImmunityStore('relative.sqlite',{production:true}),/absolute path/);
});
