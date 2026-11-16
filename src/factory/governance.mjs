/**
 * Private higher-management & governance registry ported from Business World's
 * robot-governance-service.ts and workforce-service.ts. Administration only.
 * These entries represent ORGANIZATIONAL ASSIGNMENTS of certified profiles,
 * not executable robots. No models, tools, workers or payments are invoked.
 */
import {randomUUID} from 'node:crypto';
import {DomainError} from '../core.mjs';

const one=(db,s,...a)=>db.prepare(s).get(...a);
const all=(db,s,...a)=>db.prepare(s).all(...a);
const run=(db,s,...a)=>db.prepare(s).run(...a);
const now=()=>new Date().toISOString();
const transact=(db,fn)=>{db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}};
function owner(actor){
  if(!actor||actor.role!=='SUPER_ADMIN'||typeof actor.id!=='string'||!actor.id.trim())
    throw new DomainError('Owner authorization required',403);
}
function label(x,k,max=180){
  if(typeof x!=='string'||!x.trim()||x.trim().length>max)throw new DomainError('Invalid '+k);
  return x.trim();
}
const ROLES=['COMMITTEE','DIRECTOR','SUPERVISOR','EXECUTIVE'];
const PARENTS={COMMITTEE:null,DIRECTOR:'COMMITTEE',SUPERVISOR:'DIRECTOR',EXECUTIVE:'SUPERVISOR'};
function audit(db,actor,event,entity,metadata={}){
  run(db,'INSERT INTO robot_governance_audit VALUES(?,?,?,?,?,?)',randomUUID(),actor.id,event,entity,JSON.stringify(metadata),now());
}
function record(db,id){
  const r=one(db,'SELECT * FROM robot_governance_roster WHERE id=?',id);
  if(!r)throw new DomainError('Robot governance assignment not found',404);
  return r;
}
function certified(db,profileId){
  const p=one(db,'SELECT * FROM academy_profiles WHERE id=?',profileId);
  const c=one(db,'SELECT * FROM academy_certifications WHERE profile_id=? AND status=? AND expires_at>?',
    profileId,'CERTIFIED',now());
  if(!p||p.status!=='CERTIFIED'||!c)throw new DomainError('Current independent academy certification required',403);
  return p;
}
export function ensureRobotGovernanceSchema(db){
  db.exec("CREATE TABLE IF NOT EXISTS robot_governance_roster (id TEXT PRIMARY KEY,profile_id TEXT NOT NULL UNIQUE,world TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('COMMITTEE','DIRECTOR','SUPERVISOR','EXECUTIVE')),parent_id TEXT,status TEXT NOT NULL CHECK(status IN ('PROPOSED','AUTHORIZED_PLAN','SUSPENDED')),name TEXT NOT NULL,assigned_by TEXT NOT NULL,updated_at TEXT NOT NULL,FOREIGN KEY(profile_id) REFERENCES academy_profiles(id),FOREIGN KEY(parent_id) REFERENCES robot_governance_roster(id))");
  db.exec("CREATE INDEX IF NOT EXISTS idx_governance_hierarchy ON robot_governance_roster(world,role,parent_id,status)");
  db.exec("CREATE TABLE IF NOT EXISTS robot_governance_permissions (id TEXT PRIMARY KEY,roster_id TEXT NOT NULL,tool_key TEXT NOT NULL,allowed INTEGER NOT NULL CHECK(allowed IN (0,1)),requires_approval INTEGER NOT NULL CHECK(requires_approval IN (0,1)),updated_by TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(roster_id,tool_key),FOREIGN KEY(roster_id) REFERENCES robot_governance_roster(id))");
  db.exec("CREATE TABLE IF NOT EXISTS robot_tool_approvals (id TEXT PRIMARY KEY,roster_id TEXT NOT NULL,tool_key TEXT NOT NULL,task_reference TEXT NOT NULL,requested_by TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('PENDING','APPROVED_NOT_EXECUTABLE','REJECTED')),decided_by TEXT,reason TEXT,created_at TEXT NOT NULL,decided_at TEXT,FOREIGN KEY(roster_id) REFERENCES robot_governance_roster(id))");
  db.exec("CREATE TABLE IF NOT EXISTS robot_governance_audit (id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,event TEXT NOT NULL,entity_id TEXT NOT NULL,metadata TEXT NOT NULL,at TEXT NOT NULL)");
}
export function proposeHierarchyAssignment(db,input,actor){
  owner(actor);
  const p=certified(db,label(input?.profileId,'profileId'));
  const role=input?.role;
  if(!ROLES.includes(role))throw new DomainError('Unknown governance role');
  const name=label(input?.name,'name',120);
  const parentId=input?.parentId==null?null:label(input.parentId,'parentId');
  if(role==='COMMITTEE' && parentId)throw new DomainError('Committee has no parent',409);
  if(role!=='COMMITTEE'&&!parentId)throw new DomainError('Governance parent required',409);
  return transact(db,()=>{
    if(parentId){
      const parent=record(db,parentId);
      if(parent.role!==PARENTS[role] ||parent.world!==p.world||parent.status==='SUSPENDED')
        throw new DomainError('Invalid governance parent',403);
    }
    if(role==='COMMITTEE'){
      const count=one(db,"SELECT COUNT(*) AS n FROM robot_governance_roster WHERE world=? AND role='COMMITTEE'",p.world).n;
      if(count>=50)throw new DomainError('Committee capacity reached',409);
    }
    const id=randomUUID();
    run(db,'INSERT INTO robot_governance_roster VALUES(?,?,?,?,?,?,?,?,?)',
      id,p.id,p.world,role,parentId,'PROPOSED',name,actor.id,now());
    audit(db,actor,'governance.assignment.proposed',id,{role,parentId,world:p.world});
    return {id,profileId:p.id,role,parentId,world:p.world,status:'PROPOSED',executable:false};
  });
}
export function decideHierarchyPlan(db,id,approve,actor){
  owner(actor);
  if(typeof approve!=='boolean')throw new DomainError('Invalid plan decision');
  return transact(db,()=>{
    const r=record(db,label(id,'id'));
    if(r.status!=='PROPOSED')throw new DomainError('Assignment is not proposed',409);
    certified(db,r.profile_id);
    if(r.parent_id){
      const p=record(db,r.parent_id);
      if(p.status!=='AUTHORIZED_PLAN')throw new DomainError('Parent hierarchy plan not approved',409);
    }
    const next=approve?'AUTHORIZED_PLAN':'SUSPENDED';
    run(db,'UPDATE robot_governance_roster SET status=?,updated_at=? WHERE id=?',next,now(),id);
    audit(db,actor,'governance.assignment.decided',id,{approved:approve,runtimeActivated:false});
    return{id,status:next,executable:false};
  });
}
export function suspendGovernanceAssignment(db,id,reason,actor){
  owner(actor);
  reason=label(reason,'reason',500);
  return transact(db,()=>{
    const r=record(db,label(id,'id'));
    if(r.status==='SUSPENDED')throw new DomainError('Assignment already suspended',409);
    const descendants=all(db,"WITH RECURSIVE descendants(id) AS (SELECT id FROM robot_governance_roster WHERE id=? UNION ALL SELECT r.id FROM robot_governance_roster r JOIN descendants d ON r.parent_id=d.id) SELECT id FROM descendants",id);
    for(const child of descendants)run(db,"UPDATE robot_governance_roster SET status='SUSPENDED',updated_at=? WHERE id=?",now(),child.id);
    audit(db,actor,'governance.assignment.suspended',id,{reason,affected:descendants.length});
    return{id,status:'SUSPENDED',affected:descendants.length,toolsExecuted:0};
  });
}
export function setRobotToolPermission(db,id,toolKey,input,actor){
  owner(actor);
  const r=record(db,label(id,'assignmentId'));
  toolKey=label(toolKey,'toolKey',140);
  if(typeof input?.allowed!=='boolean'||typeof input?.requiresApproval!=='boolean')
    throw new DomainError('Invalid tool permission flags');
  if(r.status==='SUSPENDED'&&input.allowed)throw new DomainError('Suspended assignment cannot grant tools',403);
  return transact(db,()=>{
    const permissionId=one(db,'SELECT id FROM robot_governance_permissions WHERE roster_id=? AND tool_key=?',id,toolKey)?.id??randomUUID();
    run(db,"INSERT INTO robot_governance_permissions VALUES(?,?,?,?,?,?,?) ON CONFLICT(roster_id,tool_key) DO UPDATE SET allowed=excluded.allowed,requires_approval=excluded.requires_approval,updated_by=excluded.updated_by,updated_at=excluded.updated_at",
      permissionId,id,toolKey,input.allowed?1:0,input.requiresApproval?1:0,actor.id,now());
    audit(db,actor,'governance.tool.permission',id,{toolKey,allowed:input.allowed,requiresApproval:input.requiresApproval});
    return{assignmentId:id,toolKey,allowed:input.allowed,requiresApproval:input.requiresApproval,executed:false};
  });
}
export function requestToolApproval(db,input,actor){
  const assignmentId=label(input?.assignmentId,'assignmentId');
  const r=record(db,assignmentId);
  if(r.status!=='AUTHORIZED_PLAN')throw new DomainError('Assignment not authorized',403);
  if(!actor||typeof actor.id!=='string'||!actor.id.trim())throw new DomainError('Authenticated requester required',403);
  const toolKey=label(input?.toolKey,'toolKey',140),taskRef=label(input?.taskReference,'taskReference',200);
  const perm=one(db,'SELECT * FROM robot_governance_permissions WHERE roster_id=? AND tool_key=?',assignmentId,toolKey);
  if(!perm||!perm.allowed||!perm.requires_approval)throw new DomainError('Manual tool approval not configured',403);
  return transact(db,()=>{
    const id=randomUUID();
    run(db,'INSERT INTO robot_tool_approvals(id,roster_id,tool_key,task_reference,requested_by,state,created_at) VALUES(?,?,?,?,?,?,?)',
      id,assignmentId,toolKey,taskRef,actor.id,'PENDING',now());
    audit(db,actor,'governance.tool.approval.requested',id,{assignmentId,toolKey});
    return{id,state:'PENDING',executed:false};
  });
}
export function decideToolApproval(db,id,approve,reason,actor){
  owner(actor);
  if(typeof approve!=='boolean')throw new DomainError('Invalid decision');
  reason=label(reason,'reason',500);
  return transact(db,()=>{
    const row=one(db,'SELECT * FROM robot_tool_approvals WHERE id=?',label(id,'approvalId'));
    if(!row)throw new DomainError('Tool approval not found',404);
    if(row.state!=='PENDING')throw new DomainError('Tool approval already decided',409);
    if(row.requested_by===actor.id)throw new DomainError('Independent tool decision required',403);
    const assignment=record(db,row.roster_id);
    if(assignment.status!=='AUTHORIZED_PLAN')throw new DomainError('Assignment suspended',403);
    const perm=one(db,'SELECT * FROM robot_governance_permissions WHERE roster_id=? AND tool_key=?',row.roster_id,row.tool_key);
    if(!perm||!perm.allowed||!perm.requires_approval)throw new DomainError('Tool permission revoked',403);
    const state=approve?'APPROVED_NOT_EXECUTABLE':'REJECTED';
    run(db,'UPDATE robot_tool_approvals SET state=?,decided_by=?,reason=?,decided_at=? WHERE id=?',
      state,actor.id,reason,now(),id);
    audit(db,actor,'governance.tool.approval.decided',id,{approved:approve,executed:false});
    return{id,state,executed:false};
  });
}
export function governanceSnapshot(db,actor){
  owner(actor);
  const counts=all(db,'SELECT role,status,COUNT(*) AS n FROM robot_governance_roster GROUP BY role,status');
  const pending=one(db,"SELECT COUNT(*) AS n FROM robot_tool_approvals WHERE state='PENDING'").n;
  return{counts,pendingToolApprovals:pending,executingRobots:0,toolExecutions:0};
}
