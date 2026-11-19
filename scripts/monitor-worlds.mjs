/**
 * Operator-invoked one-shot, independent world-health check.
 * This script does NOT install a scheduler or start background work.
 * Never launch from customer HTTP requests. Keep the security volume,
 * endpoints and security-monitor role secret in a separate service identity.
 */
import {openImmunityStore} from '../src/security/immunity-store.mjs';
import {createWorldImmunity} from '../src/security/world-immunity.mjs';
import {createControlAuthority} from '../src/security/control-authority.mjs';
import {createWorldHealthMonitor} from '../src/security/health-monitor.mjs';

function required(name){
  const value=process.env[name];
  if(!value||!value.trim())throw Error('Missing required private security configuration: '+name);
  return value;
}
async function run(){
  // Input is solely trusted server/operator configuration, never a request or CLI URL.
  const ownerUserId=required('JENAN_INTELLIGENCE_OWNER_USER_ID');
  const monitorId=required('JENAN_IMMUNITY_MONITOR_ID');
  const reviewerId=required('JENAN_IMMUNITY_REVIEWER_ID');
  const config={
    ownerUserId,monitorId,reviewerId,
    ownerSecret:required('JENAN_IMMUNITY_OWNER_CONTROL_SECRET'),
    monitorSecret:required('JENAN_IMMUNITY_MONITOR_CONTROL_SECRET'),
    reviewerSecret:required('JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET'),
  };
  const authority=createControlAuthority(config);
  let worldEndpoints;
  try{worldEndpoints=JSON.parse(required('JENAN_HEALTH_ENDPOINTS_JSON'));}
  catch{throw Error('Invalid trusted world health endpoint policy');}
  const securityDb=openImmunityStore(required('JENAN_IMMUNITY_DB_PATH'),{production:true});
  try{
    const immunity=createWorldImmunity(securityDb,{ownerUserId,authority,requireVerifiedActors:true});
    const monitor=createWorldHealthMonitor({
      worldEndpoints,immunity,
      actor:{id:monitorId,role:'SECURITY_MONITOR',proof:config.monitorSecret},
    });
    const outcome=await monitor.runOnce();
    const healthy=outcome.filter(x=>x.healthy).length;
    // Deliberately do not print endpoints, bearer keys, raw HTTP data, or identities.
    console.log(JSON.stringify({checked:outcome.length,healthy,unhealthy:outcome.length-healthy,
      worlds:outcome.map(({world,mode,signal})=>({world,mode,signal}))}));
    if(healthy!==outcome.length)process.exitCode=2;
  }finally{securityDb.close();}
}
run().catch(error=>{
  // Avoid accidentally logging secret-bearing config / network details.
  console.error('Independent world-health check failed closed');
  process.exitCode=1;
});
