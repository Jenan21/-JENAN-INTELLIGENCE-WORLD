/**
 * Explicit historical software register import.
 * The checked-in manifest is only a GitHub SOURCE index until this importer is
 * run against a trusted private factory SQLite database. No implicit startup
 * mutation, web endpoints, model calls or publication to robots.
 */
import {readFileSync} from 'node:fs';
import {DomainError} from '../core.mjs';
import {documentWorkInsideTransaction} from './center.mjs';

export const ORIGINAL_WORK_REGISTER=Object.freeze(JSON.parse(
  readFileSync(new URL('../../config/documents/initial-work-register.v1.json',import.meta.url),'utf8'),
));
export function registerHistoricalWork(db,actor){
  if(!actor||actor.role!=='SUPER_ADMIN'||typeof actor.id!=='string'||!actor.id.trim())
    throw new DomainError('Owner permission required for historical work registration',403);
  if(ORIGINAL_WORK_REGISTER.registrationStatus!=='GITHUB_PROVISIONAL_INVENTORY_NOT_IMPORTED_TO_LIVE_DOCUMENT_CENTER')
    throw new DomainError('Historical work manifest is not approved for source import');
  const items=ORIGINAL_WORK_REGISTER.artifacts;
  if(!Array.isArray(items)||items.length<1||items.length>500)
    throw new DomainError('Invalid work inventory');
  // Caller must have initialized the Document Center schema. All records
  // succeed or all roll back, avoiding partial/ambiguous ownership archives.
  db.exec('BEGIN IMMEDIATE');
  try{
    let created=0,existing=0;
    const evidence=[];
    for(const item of items){
      const result=documentWorkInsideTransaction(db,item,actor);
      if(result.created)created++;
      else existing++;
      evidence.push({id:result.id,sourceReference:item.sourceReference});
    }
    db.exec('COMMIT');
    return {registered:items.length,created,existing,
      ownershipLegallyEstablished:false,
      knowledgeReleasedToRobots:false,
      evidence};
  }catch(error){
    db.exec('ROLLBACK');
    throw error;
  }
}
