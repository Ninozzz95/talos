/*
 * Row 316, T5: «Move up» and «Move down» on the kernel's queue (runtime/queue-order.ts), with the real registry behind the facade: what
 * the kernel does with an order, and how each of its answers reaches the terminal.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createSessionFacade} from '../../src/runtime/session-facade.ts';
import {queueBench} from '../support/queue-bench.ts';

test('QO-01 the real registry puts the messages in the order asked, once, and the turn at work is not touched',async t=>{
  const b=queueBench(t),[a,c,d]=await b.queue('alpha','beta','gamma') as [string,string,string];
  const before=b.revision(),turns=b.turns.length;
  const out:any=await b.runtime.reorderQueuedMessages!(b.id,{ids:[c,a,d],revision:before});
  assert.equal(out.status,'ok');assert.deepEqual(b.texts(),['beta','alpha','gamma']);
  assert.deepEqual(out.queue.items.map((row:any)=>row.id),[c,a,d]);assert.equal(out.queue.revision,b.revision());assert.ok(b.revision()>before);
  assert.equal(b.turns.length,turns,'no turn is started or stopped');
});

test('QO-02 a queue that changed, or an order that leaves one out, is refused with the queue of now; nothing moves',async t=>{
  const b=queueBench(t),[a,c]=await b.queue('alpha','beta') as [string,string],old=b.revision();
  await b.queue('gamma');
  for(const request of [{ids:[c,a],revision:old},{ids:[c,a],revision:b.revision()}]){
    const out:any=await b.runtime.reorderQueuedMessages!(b.id,request);
    assert.equal(out.status,'changed');assert.deepEqual(b.texts(),['alpha','beta','gamma']);
    if(request.revision===old)assert.deepEqual([out.queue.revision,out.queue.items.length],[b.revision(),3]);
  }
});

test('QO-03 a message already read is «gone»; a disk that refuses leaves the old order and says so',async t=>{
  const b=queueBench(t),[a,c]=await b.queue('alpha','beta') as [string,string];
  assert.deepEqual(await b.runtime.reorderQueuedMessages!(b.id,{ids:[c,'read-already'],revision:b.revision()}),{status:'gone'});
  b.disk(false);
  assert.deepEqual(await b.runtime.reorderQueuedMessages!(b.id,{ids:[c,a],revision:b.revision()}),{status:'refused',why:'not-saved'});
  assert.deepEqual(b.texts(),['alpha','beta']);
});

test('QO-04 a kernel without the door says so before anything is asked',async t=>{
  const b=queueBench(t),ids=await b.queue('alpha','beta');
  assert.equal(b.runtime.canReorderQueue!(),true);
  const {riordinaCoda:_door,...old}=b.registry,runtime=createSessionFacade(old,{model:'m',origin:'talos-cli'});
  assert.equal(runtime.canReorderQueue!(),false);
  await assert.rejects(runtime.reorderQueuedMessages!(b.id,{ids,revision:b.revision()}),(error:any)=>error.code==='SESSION_QUEUE_UNAVAILABLE');
});
