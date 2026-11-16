/**
 * Independent, explicit health-check cycle. The operator schedules this
 * from a SECURITY MONITOR service in a separate failure domain.
 *
 * This module does not start timers or deploy itself. It never unquarantines
 * a compromised world and never sends world credentials.
 */
import {DomainError} from '../core.mjs';

function parseEndpoint(raw){
  if(typeof raw!=='string')throw new Error('Health endpoint must be configured by the operator');
  let url;
  try{url=new URL(raw);}catch{throw new Error('Invalid health endpoint configuration');}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||
     url.pathname!=='/health/ready'||!url.hostname)
    throw new Error('Health endpoint must be a fixed HTTPS /health/ready URL');
  return url.toString();
}
function validateConfig(worldEndpoints){
  if(!worldEndpoints||typeof worldEndpoints!=='object'||Array.isArray(worldEndpoints))
    throw new Error('World health endpoints must be a trusted object');
  const entries=Object.entries(worldEndpoints);
  if(!entries.length||entries.length>100)throw new Error('Invalid number of world health endpoints');
  return entries.map(([world,url])=>{
    if(!/^[a-z][a-z0-9_-]{1,69}$/.test(world))throw new Error('Invalid world');
    return {world,url:parseEndpoint(url)};
  });
}
async function readBoundedHealthJson(response,maxBytes){
  const mime=response.headers?.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if(mime!=='application/json')throw new Error('Health response must be JSON');
  const declared=response.headers?.get('content-length');
  if(declared!==null&&declared!==undefined){
    if(!/^\d+$/.test(declared)||Number(declared)>maxBytes)throw new Error('Oversized health response');
  }
  if(!response.body||typeof response.body.getReader!=='function')
    throw new Error('Health response streaming unavailable');
  const reader=response.body.getReader();
  const chunks=[];let length=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>maxBytes)throw new Error('Oversized health response');
      chunks.push(Buffer.from(value));
    }
  }catch(err){
    await reader.cancel().catch(()=>{});
    throw err;
  }finally{
    reader.releaseLock();
  }
  if(length===0)throw new Error('Empty health response');
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createWorldHealthMonitor({worldEndpoints,immunity,actor,fetchImpl=fetch,timeoutMs=3000,maxResponseBytes=4096}={}){
  const entries=validateConfig(worldEndpoints);
  if(!immunity||typeof immunity.recordOutcome!=='function'||typeof immunity.inspect!=='function')
    throw new Error('Trusted immunity service required');
  if(!actor||actor.role!=='SECURITY_MONITOR'||!actor.id)
    throw new Error('Verified independent monitor required');
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>30_000)
    throw new Error('Invalid monitor timeout');
  if(!Number.isSafeInteger(maxResponseBytes)||maxResponseBytes<64||maxResponseBytes>16_384)
    throw new Error('Invalid health response size cap');
  const ownerActor=actor; // caller must provide an authenticated internal monitor principal
  return Object.freeze({
    async runOnce(){
      // One failing world must not block or stop the other probes. This cycle
      // must be called periodically by a separate scheduler, not by this module.
      return Promise.all(entries.map(async({world,url})=>{
        let healthy=false,errorCode='UNAVAILABLE';
        try{
          const response=await fetchImpl(url,{
            method:'GET',redirect:'error',cache:'no-store',
            headers:{accept:'application/json'},signal:AbortSignal.timeout(timeoutMs),
          });
          if(response.status===200){
            const body=await readBoundedHealthJson(response,maxResponseBytes);
            healthy=Boolean(body&&body.status==='ok'&&body.world===world);
            errorCode=healthy?'OK':'UNEXPECTED_HEALTH_PAYLOAD';
          }else errorCode='HTTP_FAILURE';
        }catch{errorCode='UNREACHABLE';}
        // No IP/URL/HTTP body or secret in the audit response.
        try{
          const result=immunity.recordOutcome(world,healthy,ownerActor);
          return {world,healthy,mode:result.mode,signal:errorCode};
        }catch(e){
          if(e instanceof DomainError&&e.status===403)
            return {world,healthy:false,mode:'QUARANTINED',signal:'ISOLATION_ACTIVE'};
          return {world,healthy:false,mode:'MONITOR_ERROR',signal:'INTERNAL_CHECK_UNAVAILABLE'};
        }
      }));
    }
  });
}
