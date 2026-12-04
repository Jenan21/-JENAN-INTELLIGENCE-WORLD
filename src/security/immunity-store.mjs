/**
 * Dedicated security control-plane database for JENAN PRO World Immunity.
 *
 * The credentials / revocation ledger must be kept outside the Business World
 * data store and outside public/static assets. Use a separate encrypted volume
 * and independently permissioned identity in production. A separate file alone
 * does NOT provide host/process or availability-domain isolation.
 */
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,lstatSync,chmodSync,realpathSync} from 'node:fs';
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
    const realParent=realpathSync(dirname(resolved));
    if(realParent.split(sep).includes('public')||realParent.split(sep).includes('.next'))
      throw new Error('Immunity database directory resolves into a public/build directory');
    try{
      const st=lstatSync(resolved);
      // Never follow an attacker-placed symlink to secrets, /public, or a
      // Business World database. Operators must validate mount ownership.
      if(!st.isFile()||st.isSymbolicLink())throw new Error('Immunity storage must be a non-symlink regular file');
      if(process.platform!=='win32'&&production&&(st.mode&0o077)!==0)
        throw new Error('Production immunity database permissions must be owner-only');
    }catch(e){if(e.code!=='ENOENT')throw e;}
  }
  const db=new DatabaseSync(path);
  try{
    if(path!==':memory:')chmodSync(resolve(path),0o600);
    // Use DELETE journal mode in production (or when JENAN_IMMUNITY_JOURNAL_MODE=DELETE) so
    // least-privilege isolated worker containers mounting the immunity DB `:ro` never fail
    // trying to create a SQLite WAL `-shm` file inside a read-only mount.
    const rawJournal=String(process.env.JENAN_IMMUNITY_JOURNAL_MODE||'').trim().toUpperCase();
    const journalMode=['DELETE','TRUNCATE','WAL'].includes(rawJournal)
      ? rawJournal
      : (production && path!==':memory:' ? 'DELETE' : 'WAL');
    db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=${journalMode}; PRAGMA busy_timeout=5000;`);
    ensureWorldImmunitySchema(db);
    return db;
  }catch(error){
    db.close();
    throw error;
  }
}
