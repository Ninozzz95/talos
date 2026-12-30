/*
 * Row 316, T3: «edit» on a message of the kernel's queue, from the terminal's facade to the real registry. The message keeps its place,
 * no turn reads it while it is held, and every refusal leaves it as it was.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {queueEditResultOf} from '../../src/runtime/queue-edit.ts';
import {createSessionFacade} from '../../src/runtime/session-facade.ts';
import {queueBench} from '../support/queue-bench.ts';

const deliveries=(b:ReturnType<typeof queueBench>)=>b.events.filter(event=>event.type==='RunRedirectRequested').map(event=>event.codaId);

test('QE-01 a saved edit keeps the place of the message; the file named in the new text goes with it',async t=>{
  const b=queueBench(t);const [,second]=await b.queue('first','second','third');
  const opened=await b.runtime.editQueuedMessage!(b.id,{id:second!,action:'open',revision:b.revision()});
  assert.equal(opened.status,'ok');if(opened.status!=='ok')return;
  assert.equal(opened.text,'second');assert.equal(typeof opened.token,'string');
  assert.equal((await b.runtime.editQueuedMessage!(b.id,{id:second!,action:'save',revision:opened.revision,token:opened.token,text:'second, better',attachments:[{kind:'text',path:'a.txt',mimeType:'text/plain',bytes:8,text:'inside a'}]})).status,'ok');
  const texts=b.texts();assert.deepEqual([texts.length,texts[0],texts[2]],[3,'first','third']);
  assert.match(texts[1]!,/second, better/u);assert.match(texts[1]!,/inside a/u);
});

test('QE-02 while the editor is open no turn takes the message: it goes, with its new text, once it is saved',async t=>{
  const b=queueBench(t);const [only]=await b.queue('draft');
  const opened:any=await b.runtime.editQueuedMessage!(b.id,{id:only!,action:'open',revision:b.revision()});
  await b.end();
  assert.deepEqual([b.turns.length,b.texts(),deliveries(b)],[1,['draft'],[]]);
  assert.equal((await b.runtime.editQueuedMessage!(b.id,{id:only!,action:'renew',revision:opened.revision,token:opened.token})).status,'ok');
  assert.equal((await b.runtime.editQueuedMessage!(b.id,{id:only!,action:'save',revision:opened.revision,token:opened.token,text:'final'})).status,'ok');
  for(let i=0;i<50&&b.turns.length<2;i++)await new Promise(done=>setTimeout(done,20));
  assert.deepEqual([b.turns.length,b.texts()],[2,[]]);
  const given=JSON.stringify([b.turns[1].messaggiIniziali,b.turns[1].task]);assert.match(given,/final/u);assert.doesNotMatch(given,/draft/u);
});

test('QE-03 leaving the editor keeps the old text and frees the message for another window',async t=>{
  const b=queueBench(t);const [id]=await b.queue('as it was');
  const opened:any=await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'open',revision:b.revision()});
  assert.deepEqual(await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'open',revision:b.revision()}),{status:'refused',why:'elsewhere'});
  assert.equal((await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'cancel',token:opened.token})).status,'ok');
  assert.deepEqual(b.texts(),['as it was']);
  assert.equal((await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'open',revision:b.revision()})).status,'ok');
});

test('QE-04 an old revision changes nothing and brings back the one of now',async t=>{
  const b=queueBench(t);const [id]=await b.queue('mine');const old=b.revision();await b.queue('another');
  assert.notEqual(b.revision(),old);
  for(const request of [{action:'open'},{action:'save',text:'over it'}] as const)
    assert.deepEqual(await b.runtime.editQueuedMessage!(b.id,{id:id!,revision:old,...request}),{status:'changed',revision:b.revision()});
  assert.deepEqual(b.texts(),['mine','another']);
});

test('QE-05 a message already read is gone, whatever is asked',async t=>{
  const b=queueBench(t);const [id]=await b.queue('read');
  assert.equal((await b.runtime.sendQueuedMessage!(b.id,id!)).status,'taken');await b.end();
  for(const action of ['open','renew','save'] as const)assert.deepEqual(await b.runtime.editQueuedMessage!(b.id,{id:id!,action,revision:b.revision(),text:'late'}),{status:'gone'});
});

test('QE-06 the disk does not save: the message stays as it was, still held, and the next save goes through',async t=>{
  const b=queueBench(t);const [id]=await b.queue('safe');
  const opened:any=await b.runtime.editQueuedMessage!(b.id,{id:id!,action:'open',revision:b.revision()});
  const save=(text:string)=>b.runtime.editQueuedMessage!(b.id,{id:id!,action:'save',revision:opened.revision,token:opened.token,text});
  b.disk(false);
  assert.deepEqual(await save('new'),{status:'refused',why:'not-saved'});
  assert.deepEqual(b.texts(),['safe']);
  b.disk(true);
  assert.equal((await save('new')).status,'ok');
  assert.deepEqual(b.texts(),['new']);
});

test('QE-07 a message written in the app is edited by its sentence: what the kernel added after it stays',async t=>{
  const b=queueBench(t);const bubble=(testo:string)=>({testo,allegati:[]});
  assert.equal(b.registry.accodaMessaggio(b.id,'hello\n\n[attached list]',[],{bolla:bubble('hello')}).ok,true);
  const id=b.registry.statoCoda(b.id).voci[0].id;
  const opened:any=await b.runtime.editQueuedMessage!(b.id,{id,action:'open',revision:b.revision()});
  assert.equal(opened.text,'hello');
  assert.equal((await b.runtime.editQueuedMessage!(b.id,{id,action:'save',revision:opened.revision,token:opened.token,text:'good morning'})).status,'ok');
  assert.deepEqual(b.texts(),['good morning\n\n[attached list]']);
  assert.equal(b.registry.accodaMessaggio(b.id,'x'.repeat(20_000),[],{bolla:bubble('x'.repeat(20_000))}).ok,true);
  assert.deepEqual(await b.runtime.editQueuedMessage!(b.id,{id:b.registry.statoCoda(b.id).voci[1].id,action:'open',revision:b.revision()}),{status:'refused',why:'too-long'});
});

test('QE-08 the words of the kernel are read once: every refusal has its outcome, an unknown one is a refusal',()=>{
  const told=(reason:string,extra={})=>queueEditResultOf({erroreAvvio:'x',code:'C',reason,...extra},'q1','open');
  assert.deepEqual(told('queue-message-not-yours'),{status:'refused',why:'not-yours'});
  assert.deepEqual(told('session-not-found'),{status:'gone'});
  assert.deepEqual(told('queue-changed'),{status:'changed'});
  assert.deepEqual(told('anything else'),{status:'refused',why:'other'});
  assert.deepEqual(queueEditResultOf(undefined,'q1','open'),{status:'refused',why:'other'});
});

test('QE-09 a kernel without the door says so',async()=>{
  const runtime=createSessionFacade({ripristina:async()=>({ripristinate:0,totali:0})} as any,{model:'m'});
  await assert.rejects(runtime.editQueuedMessage!('s1',{id:'q1',action:'open'}),(error:any)=>error.code==='SESSION_QUEUE_UNAVAILABLE');
});
