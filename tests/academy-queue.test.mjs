import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, getOverview } from '../src/core.mjs';
import { ensureAcademySchema } from '../src/academy/registry.mjs';
import {
  ensureAcademyQueueSchema,enqueueAcademyWork,approveAcademyWorkHandoff,
  cancelAcademyWork,listAcademyWork,
} from '../src/academy/queue.mjs';
const owner={id:'owner',role:'SUPER_ADMIN'};
const regular={id:'admin',role:'ADMIN'};
test('academy queue is persistent and manual-only; idempotent enqueue and explicit approval do not execute tasks',()=>{
  const db=openStore();
  try{
    ensureAcademySchema(db);
    ensureAcademyQueueSchema(db);
    const before=getOverview(db);
    assert.throws(()=>enqueueAcademyWork(db,{kind:'ADMISSION',idempotencyKey:'a1'},regular),/Owner authorization/);
    const first=enqueueAcademyWork(db,{kind:'ADMISSION',idempotencyKey:'a1'},owner);
    assert.equal(first.status,'PENDING_APPROVAL');
    assert.equal(first.executed,false);
    const same=enqueueAcademyWork(db,{kind:'ADMISSION',idempotencyKey:'a1'},owner);
    assert.equal(same.created,false);
    assert.equal(same.id,first.id);
    assert.throws(()=>enqueueAcademyWork(db,{kind:'CERTIFICATION',idempotencyKey:'a1'},owner),/Idempotency key conflict/);
    const approved=approveAcademyWorkHandoff(db,first.id,owner);
    assert.equal(approved.status,'READY_FOR_MANUAL_HANDOFF');
    assert.equal(approved.workerStarted,false);
    assert.equal(listAcademyWork(db,owner).length,1);
    assert.deepEqual(getOverview(db),before);
    assert.throws(()=>approveAcademyWorkHandoff(db,first.id,owner),/not pending/);
    assert.equal(cancelAcademyWork(db,first.id,owner).status,'CANCELLED');
  }finally{db.close();}
});
