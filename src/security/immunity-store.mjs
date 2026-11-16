/**
 * Dedicated security control-plane database for JENAN PRO World Immunity.
 *
 * The credentials / revocation ledger must be kept outside the Business World
 * data store and outside public/static assets. Use a separate encrypted volume
 * and independently permissioned identity in production. A separate file alone
 * does NOT provide host/process or availability-domain isolation.
 */
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,statSync} from 'node:fs';
import {dirname,isAbsolute,resolve,sep} from 'node:path';
import {ensureWorldImmunitySchema} from './world-immunity.mjs';

export function openImmunityStore(rawPath,{production=false}={}){
  if(typeof rawPath!=='string'||!rawPath.trim())throw new Error('Private immunity database path required');
  const path=rawPath.trim();
  if(production&&(path===':memory:'||!isAbsolute(path)))
    throw new Error('Production immunity database must have a dedicated absolute path');
  if(path!==':memory:'){
    const resolved=resolve(path);
    if(resolved.split(sep).includes('public')||resolved.split(sep).includes('.next'))
      throw new Error('Immunity database cannot be in a public/build directory');
    mkdirSync(dirname(resolved),{recursive:true,mode:0o700});
    try{
      const st=statSync(resolved);
      if(!st.isFile())throw new Error('Immunity storage is not a regular file');
    }catch(e){if(e.code!=='ENOENT')throw e;}
  }
  const db=new DatabaseSync(path);
  try{
    db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
    ensureWorldImmunitySchema(db);
    return db;
  }catch(error){
    db.close();
    throw error;
  }
}
