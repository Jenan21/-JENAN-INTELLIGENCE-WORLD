import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.mjs';
import {
  openStore, createOrder, routeSales, addInventory, manufacturingReady,
  submitTaskResult, approveDelivery, listResults, createKnowledge,
  reviewKnowledge, knowledgeForRobot, proposeExperiment, getOverview, CATALOG,
} from '../src/core.mjs';

const req = (n, kind='TASK') => ({
  idempotencyKey:`req-${n}`,kind,title:'إعلان تجريبي',description:'إنشاء محتوى تسويقي في بيئة اختبار',
  specialization:'marketing',quantity:1,
});
const firstRobot = CATALOG.robots[0].id;
const firstGene = CATALOG.genes[0].id;

const dbTest = (name, fn) => test(name, () => {const db=openStore();try{fn(db)}finally{db.close()}});

dbTest('catalog contains expected specifications, no executable agents', db => {
  assert.equal(getOverview(db).geneSpecifications,682);
  assert.equal(getOverview(db).robotBlueprints,475);
  assert.equal(getOverview(db).executableGenes,0);
});
dbTest('idempotency is per world and cannot silently change an order', db => {
  const first=createOrder(db,'business',req(1));
  assert.equal(first.created,true);
  assert.equal(createOrder(db,'business',req(1)).created,false);
  assert.notEqual(createOrder(db,'market',req(1)).order.id,first.order.id);
  assert.throws(()=>createOrder(db,'business',{...req(1),title:'Different'}),/Idempotency/);
});
dbTest('task sales, quality, delivery and experience DRAFT lifecycle', db => {
  const {order}=createOrder(db,'business',req(2));
  assert.equal(routeSales(db,order.id).state,'TASK_QUEUED');
  assert.throws(()=>approveDelivery(db,order.id),/Not ready/);
  assert.throws(()=>submitTaskResult(db,order.id,{summary:'انتهى',evidence:[]}),/evidence/);
  assert.equal(submitTaskResult(db,order.id,{summary:'نص تسويقي تجريبي',evidence:['review-123']}).state,'AWAITING_QUALITY');
  assert.equal(approveDelivery(db,order.id).state,'DELIVERED');
  assert.equal(listResults(db,'market').length,0);
  assert.equal(listResults(db,'business').length,1);
  assert.equal(db.prepare('SELECT status FROM experiences').get().status,'DRAFT');
});
dbTest('robot requests go to manufacturing until certified inventory available', db => {
  const {order}=createOrder(db,'business',req(3,'ROBOT'));
  assert.equal(routeSales(db,order.id).state,'MANUFACTURING_REQUESTED');
  assert.throws(()=>manufacturingReady(db,order.id),/Not enough/);
  assert.throws(()=>addInventory(db,{blueprintId:firstRobot,specialization:'marketing',certification:'CERTIFIED'}),/evidence/);
  addInventory(db,{blueprintId:firstRobot,specialization:'marketing',certification:'CERTIFIED',academyEvidence:'manual-evaluation-id'});
  assert.equal(manufacturingReady(db,order.id).state,'READY_FOR_DELIVERY');
  assert.equal(approveDelivery(db,order.id).state,'DELIVERED');
});
dbTest('knowledge is isolated by world, discipline, mission, approval', db => {
  const shared=createKnowledge(db,{title:'التحليل السوقي',content:'خطوات تحليل موثقة',specialization:'marketing',source:'research',evidence:['source-one']},'authorA');
  const restricted=createKnowledge(db,{title:'سوق جنان',content:'ملاحظة خاصة',specialization:'marketing',scope:'WORLD',ownerWorld:'market',source:'internal',evidence:['source-two']},'authorA');
  assert.equal(knowledgeForRobot(db,{world:'business',specialization:'marketing'}).length,0);
  assert.throws(()=>reviewKnowledge(db,shared.id,'authorA','APPROVED'),/Independent reviewer/);
  reviewKnowledge(db,shared.id,'reviewerB','APPROVED');
  reviewKnowledge(db,restricted.id,'reviewerB','APPROVED');
  assert.equal(knowledgeForRobot(db,{world:'business',specialization:'marketing'}).length,1);
  assert.equal(knowledgeForRobot(db,{world:'market',specialization:'marketing'}).length,2);
  assert.equal(knowledgeForRobot(db,{world:'market',specialization:'finance'}).length,0);
});
dbTest('gene experiments are proposals only', db => {
  const outcome=proposeExperiment(db,{parents:[firstRobot],geneIds:[firstGene],hypothesis:'رفع دقة التحليل',goal:'قياس دقة التصنيف'});
  assert.equal(outcome.execution,'NOT_ENABLED');
  assert.equal(outcome.state,'PROPOSED');
  assert.throws(()=>proposeExperiment(db,{parents:['unknown'],geneIds:[firstGene],hypothesis:'X',goal:'Y'}),/Unknown parent/);
});

test('HTTP owner and per-world boundaries on localhost', async () => {
  const db=openStore();
  const {server}=createServer({db,ownerSecret:'owner-'+('a'.repeat(60)),reviewerSecret:'review-'+('b'.repeat(60)),worldTokensJSON:JSON.stringify({business:'b'.repeat(64),market:'m'.repeat(64)}),portalSecret:'p'.repeat(64)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const port=server.address().port,base=`http://127.0.0.1:${port}`;
  const post=(path,data,headers={})=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(data)});
  try {
    assert.equal((await fetch(base+'/api/admin/overview')).status,401);
    assert.equal((await fetch(base+'/api/bridge/owner/overview')).status,401);
    assert.equal((await fetch(base+'/api/bridge/owner/overview',{headers:{authorization:'Bearer '+('b'.repeat(64))}})).status,401);
    assert.equal((await fetch(base+'/api/bridge/owner/overview',{headers:{authorization:'Bearer '+('p'.repeat(64))}})).status,200);
    const portalData=await (await fetch(base+'/api/bridge/owner/overview',{headers:{authorization:'Bearer '+('p'.repeat(64))}})).json();
    assert.equal(portalData.overview.geneSpecifications,682);
    assert.equal(portalData.overview.robotBlueprints,475);
    assert.equal(portalData.recentOrders.length,0);
    assert.equal((await post('/api/bridge/owner/overview',{}, {authorization:'Bearer '+('p'.repeat(64))})).status,405);
    assert.equal((await post('/api/login',{secret:'bad'}, {origin:base})).status,401);
    const login=await post('/api/login',{secret:'owner-'+('a'.repeat(60))},{origin:base});
    assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(base+'/api/admin/overview',{headers:{cookie}})).status,200);
    assert.equal((await post('/api/admin/knowledge',{title:'test',content:'test',specialization:'m',source:'s'},{cookie})).status,403);
    assert.equal((await post('/api/bridge/orders',req(4),{authorization:'Bearer not-a-key'})).status,401);
    const order=await post('/api/bridge/orders',req(4),{authorization:'Bearer '+('b'.repeat(64))});
    assert.equal(order.status,201);
    const b=await (await fetch(base+'/api/bridge/orders',{headers:{authorization:'Bearer '+('b'.repeat(64))}})).json();
    const m=await (await fetch(base+'/api/bridge/orders',{headers:{authorization:'Bearer '+('m'.repeat(64))}})).json();
    assert.equal(b.orders.length,1);assert.equal(m.orders.length,0);
    assert.equal((await fetch(base+'/api/bridge/orders')).status,401);
    assert.equal((await post('/api/reviewer/knowledge/review',{knowledgeId:'x',decision:'APPROVED'},{authorization:'Bearer '+('b'.repeat(64))})).status,401);
  } finally { await new Promise(resolve=>server.close(resolve));db.close(); }
});

test('authenticated owner navigation back to Business admin is safe and private', async () => {
  const db = openStore();
  const baseOptions = {
    db, ownerSecret:'o'.repeat(64), reviewerSecret:'r'.repeat(64),
    worldTokensJSON: JSON.stringify({business:'b'.repeat(64)}),
    portalSecret: 'p'.repeat(64),
  };
  for (const destination of ['https://example.com/admin?secret=1', 'http://public.example/admin', 'https://a:b@example.com/admin', 'https://example.com/not-admin']) {
    assert.throws(() => createServer({ ...baseOptions, businessAdminUrl: destination }), /JENAN_BUSINESS_ADMIN_URL/);
  }
  const { server } = createServer({ ...baseOptions, businessAdminUrl: 'https://jenanpro.sa/admin' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await fetch(origin + '/api/admin/navigation')).status, 401);
    assert.equal((await fetch(origin + '/api/admin/navigation', {
      headers: { authorization: 'Bearer ' + 'p'.repeat(64) },
    })).status, 401);
    const login = await fetch(origin + '/api/login', {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ secret: 'o'.repeat(64) }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const result = await fetch(origin + '/api/admin/navigation', { headers: { cookie } });
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { businessAdminUrl: 'https://jenanpro.sa/admin' });
    assert.equal((await fetch(origin + '/api/bridge/owner/overview', { headers: { cookie } })).status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
});
