import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore,createOrder,routeSales,CATALOG,getOverview} from '../src/core.mjs';
import {initializePrivateFactoryStore} from '../src/factory/index.mjs';
import {stageAuthenticatedRobotOrder,readBridgeFactoryIntake,mapBridgeOrderToDraftBatch}
  from '../src/factory/bridge-intake.mjs';
const owner={id:'owner',role:'SUPER_ADMIN'};
const admin={id:'admin',role:'ADMIN'};
const request={idempotencyKey:'req-robot-100',kind:'ROBOT',title:'Sales robot',
  description:'Factory intake test only',specialization:'sales',quantity:2,priority:'NORMAL'};

test('bridge ROBOT order is staged idempotently and cannot create production before owner mapping',()=>{
  const db=openStore();
  try {
    initializePrivateFactoryStore(db);
    const {order}=createOrder(db,'business',request);
    const before=getOverview(db);
    assert.throws(()=>readBridgeFactoryIntake(db,order.id,owner),/not found/);
    assert.throws(()=>stageAuthenticatedRobotOrder(db,order.id,'otherworld'),/another world/);
    const first=stageAuthenticatedRobotOrder(db,order.id,'business');
    assert.equal(first.created,true);
    assert.equal(first.state,'AWAITING_OWNER_MAPPING');
    assert.equal(first.robotsManufactured,0);
    assert.equal(stageAuthenticatedRobotOrder(db,order.id,'business').created,false);
    assert.throws(()=>readBridgeFactoryIntake(db,order.id,admin),/Owner authorization/);
    assert.throws(()=>mapBridgeOrderToDraftBatch(db,order.id,
      {blueprintId:CATALOG.robots[0].id,mission:'review-sales'},owner),/not approved/);
    assert.equal(readBridgeFactoryIntake(db,order.id,owner).orderState,'SALES_REVIEW');
    routeSales(db,order.id);
    assert.equal(readBridgeFactoryIntake(db,order.id,owner).orderState,'MANUFACTURING_REQUESTED');
    assert.throws(()=>mapBridgeOrderToDraftBatch(db,order.id,
      {blueprintId:CATALOG.robots[0].id,mission:'review-sales'},admin),/Owner authorization/);
    assert.throws(()=>mapBridgeOrderToDraftBatch(db,order.id,
      {blueprintId:'not-a-blueprint',mission:'review-sales'},owner),/Unknown blueprint/);
    const linked=mapBridgeOrderToDraftBatch(db,order.id,
      {blueprintId:CATALOG.robots[0].id,mission:'review-sales'},owner);
    assert.equal(linked.created,true);
    assert.equal(linked.batch.status,'DRAFT');
    assert.equal(linked.batch.quantity,2);
    assert.equal(linked.batch.executableRobotsCreated,0);
    assert.equal(linked.batch.activatedRobots,0);
    assert.equal(linked.batch.candidateProfileIds.length,0);
    const retry=mapBridgeOrderToDraftBatch(db,order.id,
      {blueprintId:CATALOG.robots[0].id,mission:'review-sales'},owner);
    assert.equal(retry.created,false);
    assert.equal(retry.batch.id,linked.batch.id);
    assert.equal(readBridgeFactoryIntake(db,order.id,owner).intakeState,'DRAFT_BATCH_LINKED');
    const after=getOverview(db);
    assert.equal(after.stock,before.stock);
    assert.equal(after.knowledge,before.knowledge);
    assert.equal(after.experiments,before.experiments);
    assert.equal(after.geneSpecifications,before.geneSpecifications);
    assert.equal(after.robotBlueprints,before.robotBlueprints);
  } finally {db.close();}
});
test('bridge factory refuses TASK orders and mismatched world credentials',()=>{
  const db=openStore();
  try {
    initializePrivateFactoryStore(db);
    const {order}=createOrder(db,'business',{...request,idempotencyKey:'task-101',
      kind:'TASK',quantity:1});
    assert.throws(()=>stageAuthenticatedRobotOrder(db,order.id,'business'),/ROBOT bridge order/);
    assert.throws(()=>stageAuthenticatedRobotOrder(db,'missing','business'),/ROBOT bridge order/);
  } finally {db.close();}
});
