/**
 * Central versioned Information Center for the private Intelligence World.
 * Adapted from jenanbiz1-git/services/data-center/{policy,retrieval,service,version-*}.
 *
 * Explicit owner grants, independently reviewed evidence, published version
 * integrity and academy-certified robot mission assignment are REQUIRED.
 * No public routes, no network access, no automatic task execution.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { computeDataCenterVersionChecksum, dataCenterVersionChecksumMatches } from './version-checksum.mjs';
import { rankVersions } from './version-selection.mjs';
import { detectSensitiveIdentifiers } from './reference-classifier.mjs';
import { openTextField, sealTextField } from '../security/record-cipher.mjs';

const q = (db,sql,...args) => db.prepare(sql).get(...args);
const query = (db,sql,...args) => db.prepare(sql).all(...args);
const exec = (db,sql,...args) => db.prepare(sql).run(...args);
const iso = () => new Date().toISOString();
const transaction = (db,fn) => {
  db.exec('BEGIN IMMEDIATE');
  try { const result=fn(); db.exec('COMMIT'); return result; }
  catch(e){ db.exec('ROLLBACK'); throw e; }
};
const txt = (value,name,max=300) => {
  if (typeof value!=='string' || !value.trim() || value.trim().length>max) throw new DomainError('Invalid '+name);
  return value.trim();
};
function owner(actor) {
  if (!actor || actor.role!=='SUPER_ADMIN' || typeof actor.id!=='string' || !actor.id.trim()) throw new DomainError('Owner permission required',403);
}
function reviewer(actor,authorId) {
  if (!actor || !['SUPER_ADMIN','KNOWLEDGE_REVIEWER'].includes(actor.role) ||
    typeof actor.id!=='string' || !actor.id.trim() || actor.id===authorId)
    throw new DomainError('Independent knowledge reviewer required',403);
}
function log(db,actor,event,entity,data={}) {
  exec(db,'INSERT INTO central_knowledge_audit VALUES(?,?,?,?,?,?)',randomUUID(),actor.id,event,entity,JSON.stringify(data),iso());
}
function getSource(db,id) {
  const source=q(db,'SELECT * FROM central_knowledge_sources WHERE id=?',id);
  if (!source) throw new DomainError('Knowledge source not found',404);
  return source;
}
function parts(source,version){
  const missionContexts=version.mission?[version.mission]:[];
  return {
    title:version.title,content:version.content,evidenceStatus:version.evidence_status,
    origin:version.origin,provenance:JSON.parse(version.provenance),
    specialties:[source.specialty],missionContexts,requiredPermission:null,
    sourcePublishedAt:version.source_published_at?new Date(version.source_published_at):null,
    expiresAt:version.expires_at?new Date(version.expires_at):null,
    effectiveFrom:null,effectiveTo:null,attribution:null,
    coverageCountries:[],coverageRegions:[],bboxWest:null,bboxSouth:null,bboxEast:null,bboxNorth:null,
    upstreamVersionIds:[],
  };
}
function academyProfile(db,profileId) {
  // No candidate is assumed to be a working robot: only independently certified profiles qualify for data access.
  const p=q(db,'SELECT id,world,specialization,mission,status FROM academy_profiles WHERE id=?',profileId);
  if (!p || p.status!=='CERTIFIED' ||
    !q(db,'SELECT id FROM academy_certifications WHERE profile_id=? AND status=? AND expires_at>?',profileId,'CERTIFIED',iso()))
    throw new DomainError('Certified academy profile required',403);
  return p;
}
export function ensureCentralKnowledgeSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS central_knowledge_sources(
      id TEXT PRIMARY KEY, title TEXT NOT NULL, specialty TEXT NOT NULL,
      scope TEXT NOT NULL CHECK(scope IN ('SHARED','WORLD')), owner_world TEXT,
      license_class TEXT NOT NULL, allow_retrieval INTEGER NOT NULL DEFAULT 0,
      current_version INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
      CHECK((scope='SHARED' AND owner_world IS NULL) OR (scope='WORLD' AND owner_world IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS central_knowledge_versions(
      id TEXT PRIMARY KEY, source_id TEXT NOT NULL, version_no INTEGER NOT NULL,
      title TEXT NOT NULL, content TEXT NOT NULL,
      evidence_status TEXT NOT NULL, origin TEXT NOT NULL, provenance TEXT NOT NULL,
      mission TEXT, checksum TEXT NOT NULL, state TEXT NOT NULL,
      author_id TEXT NOT NULL, reviewer_id TEXT, created_at TEXT NOT NULL,
      published_at TEXT, source_published_at TEXT, expires_at TEXT,
      UNIQUE(source_id,version_no),FOREIGN KEY(source_id) REFERENCES central_knowledge_sources(id)
    );
    CREATE INDEX IF NOT EXISTS idx_central_knowledge_versions ON central_knowledge_versions(source_id,state,version_no);
    CREATE TABLE IF NOT EXISTS central_robot_missions(
      profile_id TEXT NOT NULL, mission TEXT NOT NULL, world TEXT NOT NULL,
      assigned_by TEXT NOT NULL, assigned_at TEXT NOT NULL, revoked_at TEXT,
      PRIMARY KEY(profile_id,mission,world)
    );
    CREATE TABLE IF NOT EXISTS central_knowledge_grants(
      id TEXT PRIMARY KEY, source_id TEXT NOT NULL, profile_id TEXT NOT NULL,
      world TEXT NOT NULL, specialty TEXT NOT NULL, mission TEXT NOT NULL,
      access TEXT NOT NULL CHECK(access='READ'), granted_by TEXT NOT NULL,
      expires_at TEXT NOT NULL, revoked_at TEXT,
      FOREIGN KEY(source_id) REFERENCES central_knowledge_sources(id)
    );
    CREATE INDEX IF NOT EXISTS idx_central_knowledge_grants ON central_knowledge_grants(profile_id,mission,world,expires_at);
    CREATE TABLE IF NOT EXISTS central_knowledge_audit(
      id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,event TEXT NOT NULL,
      entity_id TEXT NOT NULL,metadata TEXT NOT NULL,at TEXT NOT NULL
    );
  `);
}
export function createCentralKnowledgeSource(db,input,actor) {
  owner(actor);
  const title=txt(input?.title,'source title',240);
  const specialty=txt(input?.specialty,'specialty',140);
  const scope=input?.scope;
  if (!['SHARED','WORLD'].includes(scope)) throw new DomainError('Invalid knowledge scope');
  const world=scope==='WORLD'?txt(input?.world,'owner world',70):null;
  if (world && !/^[a-z][a-z0-9_-]{1,69}$/.test(world)) throw new DomainError('Invalid owner world');
  const licenseClass=input?.licenseClass;
  if (!['JENAN_OWNED','OPEN_LICENSE','LICENSED','RESTRICTED'].includes(licenseClass))
    throw new DomainError('Explicit license classification required');
  return transaction(db,()=>{
    const id=randomUUID();
    exec(db,'INSERT INTO central_knowledge_sources(id,title,specialty,scope,owner_world,license_class,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)',
      id,title,specialty,scope,world,licenseClass,actor.id,iso());
    log(db,actor,'source.created',id,{scope,specialty,licenseClass});
    return {id,title,specialty,scope,ownerWorld:world,allowRetrieval:false};
  });
}
export function submitCentralKnowledgeVersion(db,input,actor){
  owner(actor);
  const source=getSource(db,txt(input?.sourceId,'source ID'));
  const title=txt(input?.title,'title',240);
  const content=txt(input?.content,'content',100000);
  const screening=detectSensitiveIdentifiers(`${title}\n${content}`);
  if (screening.blocking.length) {
    throw new DomainError(`Sensitive identifier blocked: ${screening.blocking.join(', ')}`, 400);
  }
  const evidenceStatus=input?.evidenceStatus;
  if (!['VERIFIED','ESTIMATED','UNVERIFIED','CONFLICTED'].includes(evidenceStatus))
    throw new DomainError('Invalid evidence classification');
  const origin=txt(input?.origin,'origin',140);
  const evidence=input?.provenance;
  if (!Array.isArray(evidence)||!evidence.length||evidence.length>20||
    evidence.some(x=>!x||typeof x!=='object'||!x.kind||!x.reference||!x.label))
    throw new DomainError('Documented source provenance required');
  const provenance=evidence.map(x=>({
    label:txt(x.label,'provenance label',160),
    reference:txt(x.reference,'provenance reference',2000),
    kind:txt(x.kind,'provenance kind',80),
  }));
  const mission=input?.mission==null?null:txt(input.mission,'mission',140);
  const sourcePublished=input?.sourcePublishedAt==null?null:new Date(input.sourcePublishedAt);
  const expires=input?.expiresAt==null?null:new Date(input.expiresAt);
  if ((sourcePublished&&!Number.isFinite(sourcePublished.getTime()))||
    (expires&&!Number.isFinite(expires.getTime()))) throw new DomainError('Invalid source date');
  if (expires && expires.getTime()<=Date.now()) throw new DomainError('Knowledge expiry must be future');
  return transaction(db,()=>{
    // Allocate immutable version number under BEGIN IMMEDIATE; only approved versions become visible.
    const count=q(db,'SELECT COALESCE(MAX(version_no),0) AS n FROM central_knowledge_versions WHERE source_id=?',source.id).n;
    const no=count+1, id=randomUUID();
    const record={title,content,evidence_status:evidenceStatus,origin,
      provenance:JSON.stringify(provenance),mission,
      source_published_at:sourcePublished?.toISOString()??null,
      expires_at:expires?.toISOString()??null};
    const checksum=computeDataCenterVersionChecksum(parts(source,record));
    const storedContent = sealTextField(content, {
      world: source.owner_world || 'shared',
      domain: 'central-knowledge',
      rowId: id,
      field: 'content',
    });
    exec(db,'INSERT INTO central_knowledge_versions(id,source_id,version_no,title,content,evidence_status,origin,provenance,mission,checksum,state,author_id,created_at,source_published_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id,source.id,no,title,storedContent,evidenceStatus,origin,record.provenance,mission,checksum,'DRAFT',actor.id,iso(),record.source_published_at,record.expires_at);
    log(db,actor,'version.drafted',id,{sourceId:source.id,version:no,evidenceStatus});
    return {id,sourceId:source.id,version:no,state:'DRAFT',checksum};
  });
}
export function reviewCentralKnowledgeVersion(db,versionId,decision,actor){
  if (!['APPROVED','REJECTED'].includes(decision)) throw new DomainError('Invalid review decision');
  return transaction(db,()=>{
    const version=q(db,'SELECT * FROM central_knowledge_versions WHERE id=?',versionId);
    if (!version) throw new DomainError('Knowledge version not found',404);
    reviewer(actor,version.author_id);
    if (version.state!=='DRAFT') throw new DomainError('Version already reviewed',409);
    if (decision==='APPROVED' && version.evidence_status!=='VERIFIED')
      throw new DomainError('Only verified knowledge can be published',409);
    const source=getSource(db,version.source_id);
    if (decision==='APPROVED' && version.version_no <= source.current_version)
      throw new DomainError('Cannot publish a stale knowledge version',409);
    const openedVersion = {
      ...version,
      content: openTextField(version.content, {
        world: source.owner_world || 'shared',
        domain: 'central-knowledge',
        rowId: version.id,
        field: 'content',
      }),
    };
    if (!dataCenterVersionChecksumMatches(parts(source,openedVersion),version.checksum))
      throw new DomainError('Knowledge checksum mismatch',409);
    const when=decision==='APPROVED'?iso():null;
    exec(db,'UPDATE central_knowledge_versions SET state=?,reviewer_id=?,published_at=? WHERE id=?',
      decision,actor.id,when,versionId);
    if (decision==='APPROVED'){
      exec(db,'UPDATE central_knowledge_sources SET current_version=?,allow_retrieval=1 WHERE id=?',version.version_no,source.id);
    }
    log(db,actor,'version.reviewed',versionId,{sourceId:source.id,decision,version:version.version_no});
    return {id:versionId,state:decision,version:version.version_no};
  });
}
export function assignCertifiedRobotMission(db,input,actor){
  owner(actor);
  const profileId=txt(input?.profileId,'profileId');
  const mission=txt(input?.mission,'mission',140);
  const p=academyProfile(db,profileId);
  if (p.mission && p.mission!==mission) throw new DomainError('Candidate mission differs',403);
  return transaction(db,()=>{
    exec(db,'INSERT INTO central_robot_missions(profile_id,mission,world,assigned_by,assigned_at,revoked_at) VALUES(?,?,?,?,?,NULL) ON CONFLICT(profile_id,mission,world) DO UPDATE SET revoked_at=NULL,assigned_by=excluded.assigned_by,assigned_at=excluded.assigned_at',
      profileId,mission,p.world,actor.id,iso());
    log(db,actor,'mission.assigned',profileId,{mission,world:p.world});
    return {profileId,mission,world:p.world,assigned:true,executed:false};
  });
}
export function grantCertifiedRobotKnowledge(db,input,actor){
  owner(actor);
  const source=getSource(db,txt(input?.sourceId,'sourceId'));
  if (!source.allow_retrieval || source.current_version===0 || source.license_class==='RESTRICTED')
    throw new DomainError('Source not approved for retrieval',409);
  const profileId=txt(input?.profileId,'profileId');
  const mission=txt(input?.mission,'mission',140);
  const p=academyProfile(db,profileId);
  if (p.specialization!==source.specialty) throw new DomainError('Knowledge specialty mismatch',403);
  if (source.scope==='WORLD'&&source.owner_world!==p.world) throw new DomainError('Knowledge world mismatch',403);
  if (!q(db,'SELECT profile_id FROM central_robot_missions WHERE profile_id=? AND mission=? AND world=? AND revoked_at IS NULL',profileId,mission,p.world))
    throw new DomainError('Explicit robot mission assignment required',403);
  const until=new Date(input?.expiresAt);
  if (!Number.isFinite(until.getTime())||until.getTime()<=Date.now()||until.getTime()>Date.now()+365*86400000)
    throw new DomainError('Knowledge grant expiry must be within one year');
  return transaction(db,()=>{
    const existing=q(db,'SELECT id FROM central_knowledge_grants WHERE source_id=? AND profile_id=? AND world=? AND mission=? AND revoked_at IS NULL AND expires_at>?',
      source.id,profileId,p.world,mission,iso());
    if (existing) throw new DomainError('Active knowledge grant already exists',409);
    const id=randomUUID();
    exec(db,'INSERT INTO central_knowledge_grants VALUES(?,?,?,?,?,?,?,?,?,NULL)',
      id,source.id,profileId,p.world,p.specialization,mission,'READ',actor.id,until.toISOString());
    log(db,actor,'knowledge.grant',id,{sourceId:source.id,profileId,mission,world:p.world});
    return {id,sourceId:source.id,profileId,mission,world:p.world,expiresAt:until.toISOString(),access:'READ'};
  });
}
export function revokeCentralKnowledgeGrant(db,grantId,actor){
  owner(actor);
  return transaction(db,()=>{
    const record=q(db,'SELECT id FROM central_knowledge_grants WHERE id=? AND revoked_at IS NULL',grantId);
    if (!record) throw new DomainError('Active grant not found',404);
    exec(db,'UPDATE central_knowledge_grants SET revoked_at=? WHERE id=?',iso(),grantId);
    log(db,actor,'knowledge.grant.revoked',grantId);
    return {id:grantId,revoked:true};
  });
}
export function retrieveCertifiedRobotKnowledge(db,input,at=new Date()){
  const profileId=txt(input?.profileId,'profileId');
  const mission=txt(input?.mission,'mission',140);
  const p=academyProfile(db,profileId);
  const principal=input?.principal;
  // Must be a verified identity from a server-side authenticated robot gateway, not an arbitrary profile reference.
  if (!principal || principal.kind!=='ROBOT' || principal.profileId!==profileId ||
      principal.world!==p.world || principal.mission!==mission)
    throw new DomainError('Verified robot principal required',403);
  if (p.mission && p.mission!==mission) throw new DomainError('Candidate mission differs',403);
  if (!q(db,'SELECT 1 AS ok FROM central_robot_missions WHERE profile_id=? AND mission=? AND world=? AND revoked_at IS NULL',
    profileId,mission,p.world)) throw new DomainError('Mission assignment missing',403);
  const grants=query(db,'SELECT source_id FROM central_knowledge_grants WHERE profile_id=? AND world=? AND specialty=? AND mission=? AND revoked_at IS NULL AND expires_at>?',
    profileId,p.world,p.specialization,mission,at.toISOString());
  const results=[];
  for(const grant of grants){
    const source=getSource(db,grant.source_id);
    if (!source.allow_retrieval || source.license_class==='RESTRICTED' || source.specialty!==p.specialization ||
      (source.scope==='WORLD'&&source.owner_world!==p.world)) continue;
    const versions=query(db,'SELECT * FROM central_knowledge_versions WHERE source_id=? AND state=?',
      source.id,'APPROVED')
      .map(v => ({
        ...v,
        content: openTextField(v.content, {
          world: source.owner_world || 'shared',
          domain: 'central-knowledge',
          rowId: v.id,
          field: 'content',
        }),
      }))
      .filter(v=>v.version_no===source.current_version &&
        (v.mission===null||v.mission===mission)&&v.evidence_status==='VERIFIED' &&
        dataCenterVersionChecksumMatches(parts(source,v),v.checksum));
    const ranked=rankVersions(versions.map(v=>({
      ...v,versionId:v.id,sourcePublishedAt:v.source_published_at?new Date(v.source_published_at):null,
      publishedAt:v.published_at?new Date(v.published_at):null,effectiveFrom:null,effectiveTo:null,
      expiresAt:v.expires_at?new Date(v.expires_at):null,
    })),at,true).ranked;
    if (!ranked.length) continue;
    const selected=ranked[0];
    results.push({id:selected.id,sourceId:source.id,version:selected.version_no,title:selected.title,
      content:selected.content,specialty:source.specialty,mission,checksum:selected.checksum});
  }
  return results;
}
