/**
 * JENAN PRIVATE WORLD API GATEWAY — authentication/authorization boundary.
 *
 * The caller supplies ONLY the raw server-to-server authorization header
 * and intended operation. The world identity comes from the immunity store,
 * never from a URL, Origin, IP, request JSON or X-World header.
 *
 * This module is a library. The reviewed private HTTP server must install it
 * before any /api/bridge/* order/result/knowledge endpoint is exposed.
 */
import {DomainError} from '../core.mjs';
import {verifyReadOnlyFallback} from './verified-fallback.mjs';

export const BRIDGE_OPERATIONS=Object.freeze({
  'POST /api/bridge/orders':'orders:create',
  'GET /api/bridge/orders':'orders:read',
  'GET /api/bridge/results':'results:read',
  'POST /api/bridge/fulfillment/orders':'orders:create',
  'GET /api/bridge/fulfillment/orders':'orders:read',
  'GET /api/bridge/deliveries':'results:read',
  'POST /api/bridge/deliveries/ack':'orders:create',
  'GET /api/bridge/engines/catalog':'engines:catalog',
  'POST /api/bridge/engines/execute':'engines:execute',
  'GET /api/bridge/engines/jobs':'engines:read',
  'GET /api/v1/engines/catalog':'engines:catalog',
  'POST /api/v1/engines/execute':'engines:execute',
  'GET /api/v1/engines/jobs':'engines:read',
});
const ENGINE_ARTIFACT_ROUTE_RE=/^\/api\/(?:bridge|v1)\/engines\/artifacts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/i;
const validWorld=/^[a-z][a-z0-9_-]{1,69}$/;
const validOperation=/^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$/;
function allowedEntry(entry){
  if(!entry||typeof entry!=='object'||Array.isArray(entry)||
     !Array.isArray(entry.operations)||entry.operations.some(o=>typeof o!=='string'||!validOperation.test(o)))
    throw new Error('Invalid trusted server-side gateway policy');
  return new Set(entry.operations);
}
function extractBearer(value){
  if(typeof value!=='string'||!/^Bearer [!-~]{48,512}$/.test(value))
    throw new DomainError('Unauthorized world',401);
  return value.slice(7);
}
export function createWorldGatewayAdmission(immunity,{worldPermissions,maxBodyBytes=120_000,maxEngineBodyBytes=15*1024*1024}={}){
  if(!immunity||typeof immunity.authorize!=='function'||
      typeof immunity.assertWorldEpoch!=='function'||!worldPermissions||
      typeof worldPermissions!=='object'||Array.isArray(worldPermissions)||
      !Number.isSafeInteger(maxBodyBytes)||maxBodyBytes<1||maxBodyBytes>2_000_000||
      !Number.isSafeInteger(maxEngineBodyBytes)||maxEngineBodyBytes<maxBodyBytes||maxEngineBodyBytes>25*1024*1024)
    throw new Error('Invalid gateway configuration');
  const policies=new Map(Object.entries(worldPermissions).map(([world,config])=>{
    if(!validWorld.test(world))throw new Error('Invalid configured world');
    return [world,allowedEntry(config)];
  }));
  if(!policies.size)throw new Error('No world permissions configured');
  const admittedPrincipals=new WeakSet();
  const assertActive=principal=>{
    if(!principal||typeof principal!=='object'||!admittedPrincipals.has(principal))
      throw new DomainError('Unrecognized world principal',403);
    immunity.assertWorldEpoch(principal.world,principal.credentialEpoch);
    return true;
  };
  const resolveBridgePermission=(method,path)=>{
    const direct=BRIDGE_OPERATIONS[method+' '+path];
    if(direct)return direct;
    if(method==='GET'&&ENGINE_ARTIFACT_ROUTE_RE.test(path))return 'engines:read';
    return null;
  };
  return Object.freeze({
    assertActive,
    readSignedFallback({admission,snapshot,publicKey,service,at}){
      return verifyReadOnlyFallback({
        snapshot,publicKey,principal:admission,service,at,
        assertActive,
      });
    },
    /**
     * HTTP adapter must call before reading a request body or calling any
     * service. The returned world, rather than caller-controlled JSON, scopes DB.
     */
    authorizeOperation({authorization,method,path,contentLength=null}){
      if(typeof method!=='string'||typeof path!=='string')throw new DomainError('Invalid route',400);
      const permission=resolveBridgePermission(method,path);
      if(!permission)throw new DomainError('Route unavailable',404);
      const effectiveMax=permission==='engines:execute'?maxEngineBodyBytes:maxBodyBytes;
      if(contentLength!==null&&(!Number.isSafeInteger(contentLength)||contentLength<0||contentLength>effectiveMax))
        throw new DomainError('Payload too large',413);
      const token=extractBearer(authorization);
      const principal=immunity.authorize(token);
      if(!policies.get(principal.world)?.has(permission))
        throw new DomainError('World scope denied',403);
      const admission=Object.freeze({world:principal.world,credentialEpoch:principal.epoch,permission});
      admittedPrincipals.add(admission);
      return admission;
    },
  });
}
