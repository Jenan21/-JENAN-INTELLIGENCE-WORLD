/**
 * Intelligence World: standalone AES-256-GCM envelope encryption (at rest).
 * Wire format matches Business World's v1 Envelope for interoperable encrypted
 * values when BOTH systems are authorized to use the same key ring and AAD.
 * NO KEYS ARE IMPORTED FROM BUSINESS WORLD OR COMMITTED TO SOURCE CONTROL.
 *
 * A fresh random 32-byte data key encrypts a JSON value with contextual AAD;
 * an independent 12-byte nonce wraps the data key using a designated master
 * key. This package never chooses or persists a master key automatically.
 */
import {createCipheriv, createDecipheriv, randomBytes} from 'node:crypto';

export const ENVELOPE_VERSION=1;
export const ENVELOPE_ALGORITHM='A256GCM';
export const MAX_PLAINTEXT_BYTES=1_048_576;
export const ENVELOPE_FIELDS=Object.freeze(['v','alg','kid','wdek','iv','ct']);
export const ENVELOPE_MARKER_FIELDS=Object.freeze(['alg','kid','wdek','iv','ct']);
const IV_BYTES=12, KEY_BYTES=32, TAG_BYTES=16,MAX_KEYS=16;
const MAX_CIPHERTEXT_BYTES=MAX_PLAINTEXT_BYTES+TAG_BYTES;
const KEY_ID=/^[a-z0-9][a-z0-9._-]{1,31}$/;
const PRIVATE_KEY_STORAGE=new WeakMap();

export class EnvelopeError extends Error {
  constructor(code) {super(code);this.name='EnvelopeError';this.code=code;}
}
function nope(code){throw new EnvelopeError(code)}
function plain(v){return v!==null&&typeof v==='object'&&!Array.isArray(v)}
function aadText(value){
  if(typeof value!=='string'||value.length===0||value.length>2000)nope('ENVELOPE_MALFORMED');
  return value;
}
function decodeB64(s,length){
  if(typeof s!=='string'||s.length===0||s.length>4*MAX_CIPHERTEXT_BYTES)nope('ENVELOPE_MALFORMED');
  const b=Buffer.from(s,'base64');
  if((typeof length==='number'?b.length!==length:b.length<length.min||b.length>length.max)||b.toString('base64')!==s) {
    nope('ENVELOPE_MALFORMED');
  }
  return b;
}
export class KeyRing {
  constructor(activeKeyId,keys){
    if(!KEY_ID.test(activeKeyId)||!(keys instanceof Map)||keys.size<1||keys.size>MAX_KEYS||!keys.has(activeKeyId)) {
      nope('KEYRING_INVALID');
    }
    const checked=new Map([...keys].map(([id,value])=>{
      if(!KEY_ID.test(id)||!Buffer.isBuffer(value)||value.length!==KEY_BYTES)nope('KEYRING_INVALID');
      return [id,Buffer.from(value)];
    }));
    PRIVATE_KEY_STORAGE.set(this,checked);
    Object.defineProperty(this,'activeKeyId',{value:activeKeyId,writable:false,enumerable:true});
    Object.freeze(this);
  }
  has(id){return PRIVATE_KEY_STORAGE.get(this)?.has(id)??false}
  keyIds(){return [...(PRIVATE_KEY_STORAGE.get(this)?.keys()??[])].sort()}
}
function keyBytes(ring,id){
  const key=PRIVATE_KEY_STORAGE.get(ring)?.get(id);
  if(!key)nope('KEY_UNAVAILABLE');
  return key;
}
export function parseKeyRing(rawKeys,activeKeyId){
  if(typeof rawKeys!=='string'||!rawKeys||typeof activeKeyId!=='string')nope('KEYRING_INVALID');
  let value;
  try{value=JSON.parse(rawKeys)}catch{nope('KEYRING_INVALID')}
  if(!plain(value)||Object.getPrototypeOf(value)!==Object.prototype)nope('KEYRING_INVALID');
  const entries=Object.entries(value);
  if(!entries.length||entries.length>MAX_KEYS)nope('KEYRING_INVALID');
  const keys=new Map(),seen=new Set();
  for(const [key,encoded] of entries){
    if(!KEY_ID.test(key)||typeof encoded!=='string'||seen.has(encoded))nope('KEYRING_INVALID');
    let bytes;
    try{bytes=decodeB64(encoded,KEY_BYTES)}catch{nope('KEYRING_INVALID')}
    seen.add(encoded);keys.set(key,bytes);
  }
  return new KeyRing(activeKeyId,keys);
}
/** Generate a random encryption key: store it only in an external secret manager. */
export function generateKey(){return randomBytes(KEY_BYTES).toString('base64')}
const dataAad=aad=>Buffer.from(`jenan-envelope/1/data|${aad}`,'utf8');
const wrapAad=(id,aad)=>Buffer.from(`jenan-envelope/1/wrap|${id}|${aad}`,'utf8');
function encrypt(key,plaintext,aad){
  const iv=randomBytes(IV_BYTES);
  const cipher=createCipheriv('aes-256-gcm',key,iv,{authTagLength:TAG_BYTES});
  cipher.setAAD(aad);
  const ciphertext=Buffer.concat([cipher.update(plaintext),cipher.final()]);
  return {iv,ciphertext,tag:cipher.getAuthTag()};
}
function decrypt(key,iv,ciphertext,tag,aad){
  try{
    const dec=createDecipheriv('aes-256-gcm',key,iv,{authTagLength:TAG_BYTES});
    dec.setAAD(aad);dec.setAuthTag(tag);
    return Buffer.concat([dec.update(ciphertext),dec.final()]);
  }catch{nope('AUTHENTICATION_FAILED')}
}
function wrapKey(ring,id,dataKey,aad){
  const v=encrypt(keyBytes(ring,id),dataKey,wrapAad(id,aad));
  return Buffer.concat([v.iv,v.ciphertext,v.tag]).toString('base64');
}
function unwrapKey(ring,e,aad){
  const raw=decodeB64(e.wdek,IV_BYTES+KEY_BYTES+TAG_BYTES);
  return decrypt(keyBytes(ring,e.kid),raw.subarray(0,IV_BYTES),
    raw.subarray(IV_BYTES,IV_BYTES+KEY_BYTES),raw.subarray(IV_BYTES+KEY_BYTES),wrapAad(e.kid,aad));
}
export function isEnvelope(e){
  return plain(e)&&e.v===ENVELOPE_VERSION&&e.alg===ENVELOPE_ALGORITHM&&
    typeof e.kid==='string'&&KEY_ID.test(e.kid)&&typeof e.wdek==='string'&&
    typeof e.iv==='string'&&typeof e.ct==='string';
}
export function claimsEnvelope(e){return plain(e)&&ENVELOPE_MARKER_FIELDS.some(k=>Object.hasOwn(e,k))}
export function sealEnvelope(value,aad,ring,keyId=ring?.activeKeyId){
  aad=aadText(aad);
  if(!(ring instanceof KeyRing)||!ring.has(keyId))nope('KEY_UNAVAILABLE');
  let json;
  try{json=JSON.stringify(value)}catch{nope('VALUE_NOT_ENCRYPTABLE')}
  if(json===undefined)nope('VALUE_NOT_ENCRYPTABLE');
  const input=Buffer.from(json,'utf8');
  if(input.length>MAX_PLAINTEXT_BYTES)nope('VALUE_NOT_ENCRYPTABLE');
  const dataKey=randomBytes(KEY_BYTES);
  try{
    const v=encrypt(dataKey,input,dataAad(aad));
    return {v:ENVELOPE_VERSION,alg:ENVELOPE_ALGORITHM,kid:keyId,
      wdek:wrapKey(ring,keyId,dataKey,aad),iv:v.iv.toString('base64'),
      ct:Buffer.concat([v.ciphertext,v.tag]).toString('base64')};
  }finally{dataKey.fill(0)}
}
export function openEnvelope(value,aad,ring){
  aad=aadText(aad);
  if(!isEnvelope(value))nope('ENVELOPE_MALFORMED');
  const iv=decodeB64(value.iv,IV_BYTES);
  const sealed=decodeB64(value.ct,{min:TAG_BYTES,max:MAX_CIPHERTEXT_BYTES});
  if(!(ring instanceof KeyRing)||!ring.has(value.kid))nope('KEY_UNAVAILABLE');
  const dataKey=unwrapKey(ring,value,aad);
  try{
    const json=decrypt(dataKey,iv,sealed.subarray(0,sealed.length-TAG_BYTES),
      sealed.subarray(sealed.length-TAG_BYTES),dataAad(aad));
    try{return JSON.parse(json.toString('utf8'))}catch{nope('ENVELOPE_MALFORMED')}
  }finally{dataKey.fill(0)}
}
export function rewrapEnvelope(value,aad,ring,toKeyId=ring?.activeKeyId){
  aad=aadText(aad);
  if(!isEnvelope(value))nope('ENVELOPE_MALFORMED');
  decodeB64(value.iv,IV_BYTES);
  decodeB64(value.ct,{min:TAG_BYTES,max:MAX_CIPHERTEXT_BYTES});
  if(!(ring instanceof KeyRing)||!ring.has(value.kid)||!ring.has(toKeyId))nope('KEY_UNAVAILABLE');
  const dataKey=unwrapKey(ring,value,aad);
  try{
    return {v:ENVELOPE_VERSION,alg:ENVELOPE_ALGORITHM,kid:toKeyId,
      wdek:wrapKey(ring,toKeyId,dataKey,aad),iv:value.iv,ct:value.ct};
  }finally{dataKey.fill(0)}
}
export function reencryptEnvelope(value,aad,ring,keyId=ring?.activeKeyId){
  return sealEnvelope(openEnvelope(value,aad,ring),aad,ring,keyId);
}
