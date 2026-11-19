/**
 * Private operator/monitor/reviewer identity policy.
 * These secrets are process-side control-plane credentials and MUST NOT be
 * passed through HTTP, logged, or imported by browser code.
 * Distinct principals and keys prevent forged role-only actor objects.
 * Production-grade KMS / short-lived machine identity remains a deployment
 * responsibility and can replace this internal verifier interface.
 */
import {createHash,timingSafeEqual} from 'node:crypto';
function validSecret(value){
  return typeof value==='string'&&value.length>=48&&value.length<=512&&
    /^[\x21-\x7e]+$/.test(value)&&!/replace-with|example|changeme/i.test(value);
}
const digest=secret=>createHash('sha256').update(secret,'utf8').digest();
function eq(a,b){return a.length===b.length&&timingSafeEqual(a,b);}
export function createControlAuthority({
  ownerUserId,monitorId,reviewerId,ownerSecret,monitorSecret,reviewerSecret,
}={}){
  const records=[
    ['SUPER_ADMIN',ownerUserId,ownerSecret],
    ['SECURITY_MONITOR',monitorId,monitorSecret],
    ['SECURITY_REVIEWER',reviewerId,reviewerSecret],
  ];
  if(records.some(([role,id,secret])=>typeof id!=='string'||!id.trim()||!validSecret(secret))||
    new Set(records.map(x=>x[1])).size!==3||
    new Set(records.map(x=>x[2])).size!==3)
    throw new Error('Distinct trusted control-plane identities and 48+ character secrets are required');
  const trusted=new Map(records.map(([role,id,secret])=>[role,{id,digest:digest(secret)}]));
  return Object.freeze({
    verify(actor,role){
      if(!actor||typeof actor!=='object'||actor.role!==role||typeof actor.id!=='string'||
        typeof actor.proof!=='string'||!validSecret(actor.proof))return false;
      const selected=trusted.get(role);
      return Boolean(selected&&selected.id===actor.id&&eq(selected.digest,digest(actor.proof)));
    },
  });
}
