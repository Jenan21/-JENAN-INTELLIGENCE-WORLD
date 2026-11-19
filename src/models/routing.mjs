/**
 * Portable, internal-only model routing policy moved from
 * jenanbiz1-git/services/ai/model-routing-service.ts.
 *
 * Registers model metadata, policies and fallback preferences in local SQLite.
 * Routing returns a PLAN ONLY; it never calls a provider, creates a billable
 * request, launches a task, stores an API key or activates a robot.
 */
import { randomUUID } from 'node:crypto';
import { DomainError } from '../core.mjs';

const get=(db,s,...a)=>db.prepare(s).get(...a);
const all=(db,s,...a)=>db.prepare(s).all(...a);
const run=(db,s,...a)=>db.prepare(s).run(...a);
const now=()=>new Date().toISOString();
const tx=(db,fn)=>{
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
};
function owner(actor){
  if (!actor||actor.role!=='SUPER_ADMIN'||typeof actor.id!=='string'||!actor.id.trim())
    throw new DomainError('Owner authorization required',403);
}
const text=(s,k,max=150)=>{
  if (typeof s!=='string'||!s.trim()||s.trim().length>max)throw new DomainError('Invalid '+k);
  return s.trim();
};
function nonnegative(n,k){
  if(!Number.isSafeInteger(n)||n<0)throw new DomainError('Invalid '+k);
  return n;
}
function optionalCeiling(value,key){
  return value==null?null:nonnegative(value,key);
}
function skills(list){
  if(!Array.isArray(list)||list.some(x=>typeof x!=='string'||!x.trim()||x.length>100)||list.length>80)
    throw new DomainError('Invalid model capabilities');
  return [...new Set(list)];
}
function audit(db,actor,action,ref){
  run(db,'INSERT INTO model_routing_audit VALUES(?,?,?,?,?)',randomUUID(),actor.id,action,ref,now());
}
export function ensureModelRoutingSchema(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS model_catalog(
      id TEXT PRIMARY KEY,provider TEXT NOT NULL,model_key TEXT NOT NULL,
      display_name TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('DISABLED','ACTIVE','DEGRADED')),
      enabled INTEGER NOT NULL DEFAULT 0,capabilities TEXT NOT NULL,
      quality_score INTEGER NOT NULL,average_latency_ms INTEGER NOT NULL,
      input_cost_per_million_minor INTEGER NOT NULL,output_cost_per_million_minor INTEGER NOT NULL,
      created_at TEXT NOT NULL,UNIQUE(provider,model_key)
    );
    CREATE TABLE IF NOT EXISTS model_routing_rules(
      id TEXT PRIMARY KEY,model_id TEXT NOT NULL,task_type TEXT NOT NULL,
      priority INTEGER NOT NULL,required_capabilities TEXT NOT NULL,
      minimum_quality INTEGER NOT NULL,maximum_latency_ms INTEGER,
      maximum_cost_minor INTEGER,enabled INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY(model_id) REFERENCES model_catalog(id)
    );
    CREATE TABLE IF NOT EXISTS model_routing_fallbacks(
      primary_id TEXT NOT NULL,fallback_id TEXT NOT NULL,priority INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(primary_id,fallback_id),
      FOREIGN KEY(primary_id) REFERENCES model_catalog(id),
      FOREIGN KEY(fallback_id) REFERENCES model_catalog(id),
      CHECK(primary_id!=fallback_id)
    );
    CREATE TABLE IF NOT EXISTS model_routing_audit(
      id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,action TEXT NOT NULL,
      entity_id TEXT NOT NULL,at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS model_execution_metrics(
      id TEXT PRIMARY KEY,trace_id TEXT NOT NULL,model_id TEXT NOT NULL,
      routing_rule_id TEXT,robot_id TEXT,task_type TEXT NOT NULL,
      fallback_from_id TEXT,input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,cost_minor INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL,quality_score INTEGER,
      success INTEGER NOT NULL CHECK(success IN (0,1)),error TEXT,
      recorded_by TEXT NOT NULL,recorded_at TEXT NOT NULL,
      FOREIGN KEY(model_id) REFERENCES model_catalog(id)
    );
    CREATE INDEX IF NOT EXISTS idx_model_exec_metrics ON model_execution_metrics(model_id,recorded_at DESC);
  `);
}
export function estimatedCostMinor(model,inputTokens,outputTokens){
  nonnegative(inputTokens,'estimated input tokens');
  nonnegative(outputTokens,'estimated output tokens');
  const inCost=nonnegative(model.inputCostPerMillionMinor,'input price');
  const outCost=nonnegative(model.outputCostPerMillionMinor,'output price');
  const result=Math.ceil((inputTokens*inCost+outputTokens*outCost)/1000000);
  if(!Number.isSafeInteger(result))throw new DomainError('Model cost exceeds safe bounds');
  return result;
}
export function registerAvailableModel(db,input,actor){
  owner(actor);
  const provider=text(input?.provider,'provider');
  const modelKey=text(input?.modelKey,'modelKey');
  const displayName=text(input?.displayName,'displayName',200);
  const capabilities=skills(input?.capabilities??[]);
  const qualityScore=nonnegative(input?.qualityScore??0,'qualityScore');
  if(qualityScore>100)throw new DomainError('Quality score exceeds 100');
  const averageLatencyMs=nonnegative(input?.averageLatencyMs??0,'latency');
  const inputCost=nonnegative(input?.inputCostPerMillionMinor??0,'input price');
  const outputCost=nonnegative(input?.outputCostPerMillionMinor??0,'output price');
  // New models are always disabled. Enablement is a separate authorized decision.
  return tx(db,()=>{
    const existing=get(db,'SELECT id FROM model_catalog WHERE provider=? AND model_key=?',provider,modelKey);
    if(existing)throw new DomainError('Model already registered',409);
    const id=randomUUID();
    run(db,'INSERT INTO model_catalog VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      id,provider,modelKey,displayName,'DISABLED',0,JSON.stringify(capabilities),qualityScore,
      averageLatencyMs,inputCost,outputCost,now());
    audit(db,actor,'model.registered',id);
    return {id,provider,modelKey,enabled:false,status:'DISABLED',externalCalls:0};
  });
}
export function configureModelRule(db,input,actor){
  owner(actor);
  const modelId=text(input?.modelId,'modelId');
  if(!get(db,'SELECT id FROM model_catalog WHERE id=?',modelId))throw new DomainError('Registered model not found',404);
  const taskType=text(input?.taskType,'taskType',140);
  const priority=nonnegative(input?.priority??0,'priority');
  const caps=skills(input?.requiredCapabilities??[]);
  const quality=nonnegative(input?.minimumQuality??0,'minimum quality');
  if(quality>100)throw new DomainError('Quality score exceeds 100');
  const maxLatency=optionalCeiling(input?.maximumLatencyMs,'maximum latency');
  const maxCost=optionalCeiling(input?.maximumCostMinor,'maximum cost');
  return tx(db,()=>{
    const id=randomUUID();
    run(db,'INSERT INTO model_routing_rules VALUES(?,?,?,?,?,?,?,?,0)',
      id,modelId,taskType,priority,JSON.stringify(caps),quality,maxLatency,maxCost);
    audit(db,actor,'rule.configured',id);
    return {id,modelId,taskType,enabled:false};
  });
}
export function setModelReadiness(db,modelId,enabled,actor){
  owner(actor);
  if(typeof enabled!=='boolean')throw new DomainError('Invalid readiness flag');
  return tx(db,()=>{
    if(!get(db,'SELECT id FROM model_catalog WHERE id=?',modelId))throw new DomainError('Unknown model',404);
    run(db,'UPDATE model_catalog SET enabled=?,status=? WHERE id=?',enabled?1:0,enabled?'ACTIVE':'DISABLED',modelId);
    audit(db,actor,'model.readiness.changed',modelId);
    return {id:modelId,enabled,externalCalls:0};
  });
}
export function setRoutingRuleReadiness(db,ruleId,enabled,actor){
  owner(actor);
  if(typeof enabled!=='boolean')throw new DomainError('Invalid readiness flag');
  return tx(db,()=>{
    if(!get(db,'SELECT id FROM model_routing_rules WHERE id=?',ruleId))throw new DomainError('Unknown model rule',404);
    run(db,'UPDATE model_routing_rules SET enabled=? WHERE id=?',enabled?1:0,ruleId);
    audit(db,actor,'rule.readiness.changed',ruleId);
    return {id:ruleId,enabled,externalCalls:0};
  });
}
export function previewModelRouting(db,input){
  const taskType=text(input?.taskType,'taskType',140);
  const need=skills(input?.requiredCapabilities??[]);
  const inputTokens=nonnegative(input?.estimatedInputTokens??0,'estimated input tokens');
  const outputTokens=nonnegative(input?.estimatedOutputTokens??0,'estimated output tokens');
  const rules=all(db,`SELECT r.*,m.provider,m.model_key,m.display_name,m.status AS model_status,
    m.enabled AS model_enabled,m.capabilities,m.quality_score,m.average_latency_ms,
    m.input_cost_per_million_minor,m.output_cost_per_million_minor
    FROM model_routing_rules r JOIN model_catalog m ON m.id=r.model_id
    WHERE r.enabled=1 AND m.enabled=1 AND m.status IN ('ACTIVE','DEGRADED') AND r.task_type=?`,taskType);
  const eligible=rules.map(r=>{
    const cost=estimatedCostMinor({
      inputCostPerMillionMinor:r.input_cost_per_million_minor,
      outputCostPerMillionMinor:r.output_cost_per_million_minor,
    },inputTokens,outputTokens);
    return {r,cost};
  }).filter(({r,cost})=>
    r.quality_score>=r.minimum_quality &&
    (r.maximum_latency_ms===null||r.average_latency_ms<=r.maximum_latency_ms) &&
    (r.maximum_cost_minor===null||cost<=r.maximum_cost_minor) &&
    [...need,...JSON.parse(r.required_capabilities)].every(k=>JSON.parse(r.capabilities).includes(k))
  ).sort((a,b)=>b.r.priority-a.r.priority ||
    b.r.quality_score-a.r.quality_score || a.cost-b.cost ||
    a.r.average_latency_ms-b.r.average_latency_ms ||
    a.r.model_id.localeCompare(b.r.model_id));
  if(!eligible.length)return {state:'NO_ELIGIBLE_MODEL',mode:'DRY_RUN',externalCalls:0,estimatedCostMinor:null,fallbacks:[]};
  const selected=eligible[0],r=selected.r;
  const fallbacks=all(db,`SELECT f.priority,m.id,m.provider,m.model_key,m.display_name,m.status
    FROM model_routing_fallbacks f JOIN model_catalog m ON m.id=f.fallback_id
    WHERE f.primary_id=? AND f.enabled=1 AND m.enabled=1 AND m.status IN ('ACTIVE','DEGRADED')
    ORDER BY f.priority ASC, m.id ASC`,r.model_id).map(fb=>({
      id:fb.id,provider:fb.provider,modelKey:fb.model_key,displayName:fb.display_name,
      status:fb.status,priority:fb.priority,
    }));
  return {state:'ELIGIBLE_FOR_MANUAL_APPROVAL',mode:'DRY_RUN',
    provider:r.provider,modelKey:r.model_key,ruleId:r.id,
    estimatedCostMinor:selected.cost,fallbacks,externalCalls:0,executionAuthorized:false};
}
export function configureModelFallback(db,input,actor){
  owner(actor);
  const primaryId=text(input?.primaryModelId,'primaryModelId');
  const fallbackId=text(input?.fallbackModelId,'fallbackModelId');
  if(primaryId===fallbackId)throw new DomainError('Fallback model must differ from primary model');
  const priority=nonnegative(input?.priority??1,'priority');
  const enabled=typeof input?.enabled==='boolean'?input.enabled:true;
  return tx(db,()=>{
    if(!get(db,'SELECT id FROM model_catalog WHERE id=?',primaryId))throw new DomainError('Primary model not found',404);
    if(!get(db,'SELECT id FROM model_catalog WHERE id=?',fallbackId))throw new DomainError('Fallback model not found',404);
    run(db,`INSERT INTO model_routing_fallbacks(primary_id,fallback_id,priority,enabled) VALUES(?,?,?,?)
      ON CONFLICT(primary_id,fallback_id) DO UPDATE SET priority=excluded.priority,enabled=excluded.enabled`,
      primaryId,fallbackId,priority,enabled?1:0);
    audit(db,actor,'fallback.configured',`${primaryId}:${fallbackId}`);
    return {primaryModelId:primaryId,fallbackModelId:fallbackId,priority,enabled,externalCalls:0};
  });
}
export function recordModelExecutionMetric(db,input,actor){
  owner(actor);
  const modelId=text(input?.modelId,'modelId');
  const taskType=text(input?.taskType,'taskType',140);
  const traceId=text(input?.traceId??randomUUID(),'traceId',120);
  const latencyMs=nonnegative(input?.latencyMs,'latencyMs');
  const inputTokens=nonnegative(input?.inputTokens??0,'inputTokens');
  const outputTokens=nonnegative(input?.outputTokens??0,'outputTokens');
  if(typeof input?.success!=='boolean')throw new DomainError('Invalid success flag');
  const qualityScore=input?.qualityScore==null?null:nonnegative(input.qualityScore,'qualityScore');
  if(qualityScore!==null&&qualityScore>100)throw new DomainError('Quality score exceeds 100');
  const error=input?.error==null?null:text(input.error,'error',500);
  const routingRuleId=input?.routingRuleId==null?null:text(input.routingRuleId,'routingRuleId');
  const robotId=input?.robotId==null?null:text(input.robotId,'robotId');
  const fallbackFromId=input?.fallbackFromId==null?null:text(input.fallbackFromId,'fallbackFromId');
  return tx(db,()=>{
    const model=get(db,'SELECT * FROM model_catalog WHERE id=?',modelId);
    if(!model)throw new DomainError('Registered model not found',404);
    const costMinor=input?.costMinor==null
      ? estimatedCostMinor({
          inputCostPerMillionMinor:model.input_cost_per_million_minor,
          outputCostPerMillionMinor:model.output_cost_per_million_minor,
        },inputTokens,outputTokens)
      : nonnegative(input.costMinor,'costMinor');
    const id=randomUUID();
    const recordedAt=now();
    run(db,`INSERT INTO model_execution_metrics
      (id,trace_id,model_id,routing_rule_id,robot_id,task_type,fallback_from_id,input_tokens,output_tokens,cost_minor,latency_ms,quality_score,success,error,recorded_by,recorded_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,traceId,modelId,routingRuleId,robotId,taskType,fallbackFromId,
      inputTokens,outputTokens,costMinor,latencyMs,qualityScore,input.success?1:0,error,actor.id,recordedAt);
    const nextLatency=model.average_latency_ms>0?Math.round((model.average_latency_ms+latencyMs)/2):latencyMs;
    const nextStatus=input.success?model.status:(model.enabled?'DEGRADED':model.status);
    run(db,'UPDATE model_catalog SET average_latency_ms=?,status=? WHERE id=?',nextLatency,nextStatus,modelId);
    audit(db,actor,'model.metric.recorded',id);
    return {id,traceId,modelId,costMinor,latencyMs,nextAverageLatencyMs:nextLatency,status:nextStatus,success:input.success,externalCalls:0};
  });
}
export function getModelPerformanceSummary(db){
  return all(db,`SELECT m.id,m.provider,m.model_key,m.status,m.enabled,m.average_latency_ms,
    COUNT(e.id) AS total_runs,
    COALESCE(SUM(CASE WHEN e.success=1 THEN 1 ELSE 0 END),0) AS successful_runs,
    COALESCE(SUM(e.cost_minor),0) AS total_cost_minor,
    AVG(e.quality_score) AS avg_quality_score
    FROM model_catalog m LEFT JOIN model_execution_metrics e ON e.model_id=m.id
    GROUP BY m.id ORDER BY m.provider ASC, m.model_key ASC`).map(row=>({
      id:row.id,provider:row.provider,modelKey:row.model_key,status:row.status,
      enabled:Boolean(row.enabled),averageLatencyMs:row.average_latency_ms,
      totalRuns:row.total_runs,successfulRuns:row.successful_runs,
      successRate:row.total_runs?Math.round((row.successful_runs/row.total_runs)*100):null,
      totalCostMinor:row.total_cost_minor,
      avgQualityScore:row.avg_quality_score==null?null:Math.round(row.avg_quality_score),
    }));
}
