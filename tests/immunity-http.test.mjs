import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../src/server.mjs';
import {openStore} from '../src/core.mjs';
import {createWorldImmunity} from '../src/security/world-immunity.mjs';
const B='b'.repeat(64),M='m'.repeat(64),P='p'.repeat(64),O='o'.repeat(64),R='r'.repeat(64);
const policies={business:{operations:['orders:create','orders:read','results:read']},
  market:{operations:['orders:create','orders:read','results:read']}};
const testServer=async (fn,overrides={})=>{
  const db=openStore();
  const server=createServer({db,ownerSecret:O,reviewerSecret:R,portalSecret:P,
    ownerUserId:'owner-uid',enforceImmunity:true,
    worldPermissions:policies,worldTokensJSON:JSON.stringify({business:B,market:M}),...overrides}).server;
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const get=(token,path='/api/bridge/orders')=>fetch(base+path,{
    headers:{authorization:'Bearer '+token},redirect:'error',
  });
  const post=(token,body)=>fetch(base+'/api/bridge/orders',{
    method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    body:JSON.stringify(body),redirect:'error',
  });
  try{await fn({db,server,get,post,base});}
  finally{await new Promise(resolve=>server.close(resolve));db.close();}
};
test('private HTTP bridge authenticates world, scopes reads and safely stages robot orders',async()=>{
  await testServer(async({db,get,post})=>{
    const payload={idempotencyKey:'robot-001',kind:'ROBOT',title:'Robot request',description:'Non-executing test request',
      specialization:'marketing',quantity:2,priority:'NORMAL'};
    const ordered=await post(B,payload);
    assert.equal(ordered.status,201);
    const response=await ordered.json();
    assert.equal(response.order.world,'business');
    assert.equal(response.order.kind,'ROBOT');
    const intake=db.prepare('SELECT * FROM factory_bridge_intake WHERE order_id=?').get(response.order.id);
    assert.equal(intake.world,'business');
    assert.equal(intake.state,'AWAITING_OWNER_MAPPING');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM factory_batches').get().n,0);
    const wrong=await get('x'.repeat(64));
    assert.equal(wrong.status,401);
    const businessRead=await (await get(B)).json();
    const marketRead=await (await get(M)).json();
    assert.equal(businessRead.orders.length,1);
    assert.equal(marketRead.orders.length,0);
    const duplicate=await post(B,payload);
    assert.equal(duplicate.status,200);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM factory_bridge_intake').get().n,1);
  });
});
test('security quarantine persists at HTTP boundary and healthy world continues',async()=>{
  await testServer(async({db,get,post})=>{
    const monitor={id:'trusted-security-monitor',role:'SECURITY_MONITOR'};
    const immunity=createWorldImmunity(db,{ownerUserId:'owner-uid'});
    const pre=await get(B);assert.equal(pre.status,200);
    immunity.quarantine('business','SUSPECTED_COMPROMISE','local-integration-security-evidence',monitor);
    assert.equal((await get(B)).status,401);
    assert.equal((await post(B,{idempotencyKey:'nope',kind:'TASK',title:'x',description:'y'})).status,401);
    assert.equal((await get(M)).status,200);
    assert.equal(db.prepare("SELECT mode FROM immunity_worlds WHERE world='business'").get().mode,'QUARANTINED');
  });
});
test('production gateway refuses missing authorization policy without falling back to static tokens',()=>{
  const db=openStore();
  try{
    assert.throws(()=>createServer({db,ownerSecret:O,reviewerSecret:R,portalSecret:P,
      ownerUserId:'owner-uid',enforceImmunity:true,
      worldTokensJSON:JSON.stringify({business:B})}),
    /Trusted per-world permissions configuration is required/);
  }finally{db.close();}
});

test('production-style private gateway refuses prototype login/SSO/admin mutation routes',async()=>{
  await testServer(async({base})=>{
    const check=async(path,method='POST',body={})=>{
      const response=await fetch(base+path,{method,headers:{
        'authorization':'Bearer '+P,'origin':base,'content-type':'application/json'
      },...(method!=='GET'?{body:JSON.stringify(body)}:{})});
      assert.equal(response.status,404,path);
      const data=await response.json();assert.equal(data.error,'Route unavailable');
    };
    await check('/api/login','POST',{secret:O});
    await check('/api/owner/sso','POST',{ticket:'x'});
    await check('/api/bridge/owner/sso-ticket','POST',{role:'SUPER_ADMIN'});
    await check('/api/admin/overview','GET');
    // The separate read-only owner portal remains available via BFF.
    const portal=await fetch(base+'/api/bridge/owner/overview',{headers:{authorization:'Bearer '+P}});
    assert.equal(portal.status,200);
  },{disableLegacyOwnerAuth:true});
});

test('owner BFF read-only dashboard exposes only sanitized world-immunity state counts',async()=>{
  await testServer(async({db,base})=>{
    const monitor={id:'monitor',role:'SECURITY_MONITOR'};
    const immunity=createWorldImmunity(db,{ownerUserId:'owner-uid'});
    immunity.quarantine('business','OWNER_ISOLATION','owner-security-incident',monitor);
    const response=await fetch(base+'/api/bridge/owner/overview',{headers:{authorization:'Bearer '+P}});
    assert.equal(response.status,200);
    const data=await response.json();
    assert.equal(data.immunity.enforcement,'ON');
    assert.equal(data.immunity.quarantined,1);
    assert.equal(data.immunity.active,1);
    assert.equal(data.immunity.verifying,0);
    assert.equal(JSON.stringify(data.immunity).includes(B),false);
    const unauthorized=await fetch(base+'/api/bridge/owner/overview');
    assert.equal(unauthorized.status,401);
  });
});
