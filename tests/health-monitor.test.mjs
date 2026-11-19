import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldHealthMonitor} from '../src/security/health-monitor.mjs';
import {DomainError} from '../src/core.mjs';
const actor={id:'verified-security-monitor',role:'SECURITY_MONITOR'};
const endpoints={business:'https://business.internal/health/ready',market:'https://market.internal/health/ready'};
test('each world is checked independently and a failing world cannot break healthy probes',async()=>{
  const calls=[];
  const immunity={recordOutcome:(world,healthy)=>{
    calls.push([world,healthy]);
    return {world,mode:healthy?'ACTIVE':'CIRCUIT_OPEN'};
  },inspect:()=>({})};
  const probe=createWorldHealthMonitor({worldEndpoints:endpoints,immunity,actor,fetchImpl:async url=>{
    if(url.includes('market'))throw new Error('Simulated isolated outage');
    return new Response(JSON.stringify({world:'business',status:'ok'}),{status:200,headers:{'content-type':'application/json'}});
  }});
  const result=await probe.runOnce();
  assert.equal(result.length,2);
  assert.equal(result.find(x=>x.world==='business').healthy,true);
  assert.equal(result.find(x=>x.world==='market').mode,'CIRCUIT_OPEN');
  assert.deepEqual(calls.sort((a, b) => a[0].localeCompare(b[0])), [['business', true], ['market', false]]);
});
test('a quarantined world cannot be reopened by readiness success',async()=>{
  const immunity={recordOutcome:()=>{throw new DomainError('World quarantined',403);},inspect:()=>({})};
  const probe=createWorldHealthMonitor({worldEndpoints:{business:endpoints.business},immunity,actor,
    fetchImpl:async()=>new Response(JSON.stringify({world:'business',status:'ok'}),{status:200,headers:{'content-type':'application/json'}})});
  const [result]=await probe.runOnce();
  assert.equal(result.mode,'QUARANTINED');
  assert.equal(result.healthy,false);
});
test('monitor refuses untrusted or unsafe upstream health endpoints',()=>{
  const immunity={recordOutcome:()=>({}),inspect:()=>({})};
  assert.throws(()=>createWorldHealthMonitor({worldEndpoints:{business:'http://10.0.0.1/health/ready'},immunity,actor}),/fixed HTTPS/);
  assert.throws(()=>createWorldHealthMonitor({worldEndpoints:{business:'https://example.net/private?token=secret'},immunity,actor}),/fixed HTTPS/);
  assert.throws(()=>createWorldHealthMonitor({worldEndpoints:endpoints,immunity,actor:{id:'x',role:'ADMIN'}}),/Verified independent monitor/);
});


test('health probe bounds untrusted response bodies and rejects misleading content types',async()=>{
  const status=[];
  const immunity={recordOutcome:(world,healthy)=>{status.push(healthy);return {world,mode:healthy?'ACTIVE':'CIRCUIT_OPEN'};},inspect:()=>({})};
  const badType=createWorldHealthMonitor({worldEndpoints:{business:endpoints.business},immunity,actor,
    fetchImpl:async()=>new Response('{"status":"ok","world":"business"}',{status:200,headers:{'content-type':'text/plain'}})});
  assert.equal((await badType.runOnce())[0].healthy,false);
  const oversized=createWorldHealthMonitor({worldEndpoints:{business:endpoints.business},immunity,actor,maxResponseBytes:128,
    fetchImpl:async()=>new Response(JSON.stringify({world:'business',status:'ok',padding:'x'.repeat(4096)}),
      {status:200,headers:{'content-type':'application/json'}})});
  assert.equal((await oversized.runOnce())[0].healthy,false);
  assert.deepEqual(status,[false,false]);
});
test('health probe fails closed on streamed body larger than declared content limit',async()=>{
  let healthy=true;
  const immunity={recordOutcome:(world,isHealthy)=>{healthy=isHealthy;return {world,mode:'CIRCUIT_OPEN'};},inspect:()=>({})};
  const probe=createWorldHealthMonitor({worldEndpoints:{business:endpoints.business},immunity,actor,maxResponseBytes:256,
    fetchImpl:async()=>new Response(JSON.stringify({world:'business',status:'ok',padding:'x'.repeat(2048)}),
      {status:200,headers:{'content-type':'application/json'}})});
  await probe.runOnce();
  assert.equal(healthy,false);
});
