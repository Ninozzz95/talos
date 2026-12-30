/*
 * Row 316, T2: «send now» on a message of the kernel's queue, from the terminal's facade to the real registry (only the model is
 * missing). It never stops the turn nor loses the message; what the kernel answers is told as four outcomes.
 */
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test,{type TestContext} from 'node:test';
import {createSessionRegistry} from '../../../harness-ui/src/session-registry.mjs';
import {sendNowResultOf} from '../../src/runtime/send-now.ts';
import {createSessionFacade} from '../../src/runtime/session-facade.ts';
import {removeTemp,withCleanup} from '../support/remove-temp.ts';

const wait=(ms=60)=>new Promise(done=>setTimeout(done,ms));

function bench(t:TestContext){
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'talos-send-now-')));
  const [store,project]=['store','project'].map(name=>{const dir=join(root,name);mkdirSync(dir);return dir;}) as [string,string];
  const turns:any[]=[],redirects:unknown[]=[],events:any[]=[];
  const kernel:any=createSessionRegistry({modello:'m',chiave:'k',cartellaStore:store,cartellaEsisteFn:()=>true,fiduciaDellaCartellaFn:()=>true,guardaWorkspaceFn:()=>()=>{},
    preparaEsecuzioneFn:(id:string)=>({cartella:project,comandoProva:null,task:{id,consegna:'x'}}),
    avviaSessioneFn:(input:any)=>{
      turns.push(input);const runId=`r${turns.length}`;input.onEvento({type:'RunStarted',threadId:'t',runId});
      return new Promise(done=>{input.end=()=>{input.onEvento({type:'RunFinished',threadId:'t',runId,outcome:{type:'success'},result:{}});
        done({ok:true,esito:{detto:'ok',comeFinita:'concluso',messaggiFinali:[...(input.messaggiIniziali??[{role:'system',content:'s'},{role:'user',content:'x'}]),{role:'assistant',content:'ok'}]}});};});
    }} as any);
  // The registry is frozen: a copy with the same methods, where only the redirect is also written down.
  const registry:any={...kernel,reindirizza(...args:unknown[]){redirects.push(args);return kernel.reindirizza(...args);}};
  const runtime=createSessionFacade(registry,{model:'m',origin:'talos-cli'});
  const id:string=registry.avvia('task',{permessiScelto:'Full access',modalitaOperativaScelta:'normale',dispositivoDelGiro:null}).sessionId;
  registry.iscriviti(id,(event:any)=>events.push(event));
  t.after(()=>withCleanup(async()=>{for(const turn of turns)turn.end();await registry.chiudi?.({attesaMassimaMs:500});await wait();},()=>removeTemp(root)));
  const queued=()=>events.filter(event=>event?.name==='talos.coda').at(-1)?.value?.voci?.map((row:any)=>[row.testo,row.urgente===true])??[];
  return{runtime,registry,id,turns,redirects,events,queued,end:async()=>{turns.at(-1).end();await registry.attendiAssestamento?.(id);await wait();}};
}

test('SN-01 during a turn the message goes first in the queue: no redirect, no stop, and it stays queued until the model reads it',async t=>{
  const b=bench(t);await b.runtime.queueMessage!(b.id,'first');const queue=await b.runtime.queueMessage!(b.id,'second');
  const result=await b.runtime.sendQueuedMessage!(b.id,queue.items[1]!.id);
  assert.equal(result.status,'taken');
  assert.deepEqual(b.redirects,[],'the old road, which stopped the turn, is not taken');
  assert.equal(b.turns.length,1);
  assert.equal(b.events.some(event=>event.type==='RunError'||event.type==='RunFinished'||event.type==='RunRedirectRequested'),false,'the turn goes on');
  assert.deepEqual(b.queued(),[['second',true],['first',false]]);
});

test('SN-02 the turn ends before reading it: it opens the next one, and a later press says it was already read',async t=>{
  const b=bench(t);const queue=await b.runtime.queueMessage!(b.id,'late');const queuedId=queue.items[0]!.id;
  assert.equal((await b.runtime.sendQueuedMessage!(b.id,queuedId)).status,'taken');
  await b.end();
  assert.equal(b.turns.length,2);assert.deepEqual(b.queued(),[]);
  /* the order send-queued-now.ts counts on: the new turn is asked for while the message is still in the last queue told */
  const askedAt=b.events.findIndex(event=>event.type==='RunRedirectRequested'&&event.codaId===queuedId);assert.ok(askedAt>=0);
  const lastTold=b.events.slice(0,askedAt).filter(event=>event?.name==='talos.coda').at(-1);
  assert.deepEqual(lastTold?.value?.voci?.map((row:any)=>row.id),[queuedId]);
  assert.equal(b.events.some(event=>event.type==='RunRedirectApplied'&&event.codaId===queuedId),true);
  assert.deepEqual(await b.runtime.sendQueuedMessage!(b.id,queuedId),{status:'already-read'});
});

test('SN-03 an unknown message is gone; one held by an edit is refused and still queued',async t=>{
  const b=bench(t);
  assert.deepEqual(await b.runtime.sendQueuedMessage!(b.id,'nope'),{status:'gone'});
  const queue=await b.runtime.queueMessage!(b.id,'being edited');const id=queue.items[0]!.id;
  assert.equal((await b.registry.modificaCoda(b.id,{id,revisione:queue.revision,azione:'apri'})).ok,true);
  const result=await b.runtime.sendQueuedMessage!(b.id,id);
  assert.deepEqual([result.status,(result as any).code],['refused','QUEUE_ENTRY_IN_EDIT']);
  assert.deepEqual(b.queued(),[['being edited',false]]);
  assert.deepEqual([b.redirects,b.turns.length],[[],1]);
});

test('SN-04 a kernel without the door says so, and never falls back to stopping the turn',async()=>{
  const calls:string[]=[];
  const registry:any={ripristina:async()=>({ripristinate:0,totali:0}),reindirizza:()=>{calls.push('reindirizza');return{redirectId:'r'};},svuotaCoda:()=>{calls.push('svuotaCoda');return{rimosso:true};}};
  const runtime=createSessionFacade(registry,{model:'m'});
  await assert.rejects(runtime.sendQueuedMessage!('s1','q1'),(error:any)=>error.code==='SESSION_QUEUE_UNAVAILABLE');
  assert.deepEqual(calls,[]);
});

test('SN-05 the kernel\'s answers, one by one; what it does not say is a refusal, never «sent»',()=>{
  const taken=(consegna?:unknown,modo='reindirizzato')=>sendNowResultOf({ok:true,modo,coda:{},...(consegna===undefined?{}:{consegna})});
  assert.deepEqual(taken('ora'),{status:'taken',delivery:'now'});
  assert.deepEqual(taken('dopo-il-passo'),{status:'taken',delivery:'after-step'});
  assert.deepEqual(taken(undefined,'ripreso'),{status:'taken',delivery:'new-turn'});
  assert.deepEqual(taken(7),{status:'taken'});
  assert.deepEqual(taken('gia-letta'),{status:'already-read'});
  const refused=(reason:string,erroreAvvio='no')=>sendNowResultOf({erroreAvvio,code:'SESSION_NOT_READY',reason});
  assert.deepEqual(refused('queue-message-gone'),{status:'gone'});
  assert.deepEqual(refused('queue-message-in-edit'),{status:'refused',code:'QUEUE_ENTRY_IN_EDIT',message:'no'});
  for(const reason of['redirect-cancelled-by-stop','redirect-message-not-saved','session-not-found'])assert.deepEqual(refused(reason),{status:'refused',code:'QUEUE_SEND_REFUSED',message:'no'},reason);
  for(const odd of[undefined,null,true,'ok',{},{ok:'true'}])assert.deepEqual(sendNowResultOf(odd),{status:'refused',code:'QUEUE_SEND_REFUSED'});
});
