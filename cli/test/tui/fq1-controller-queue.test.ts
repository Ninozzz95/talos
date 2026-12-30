/*
 * F-Q1 (owner 03/10, «Come Claude Code, completo»; kernel K5). While a turn runs, a message goes into the KERNEL's queue
 * and enters after the current step; ↑ takes the queued messages back; after a stop they come back to the composer
 * (owner 03/10, «Tornano nel composer»); only the /busy «interrupt and send» mode still sends them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createTuiSessionController} from '../../src/tui/session-controller.ts';
import {queuedTranscriptItems} from '../../src/tui/queued-items.ts';

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function kernelRuntime({refuse=false}:{refuse?:boolean}={}){
  const sinks=new Map<string,(e:any)=>void>();const queue:Array<{id:string;testo:string}>=[];const resumes:string[]=[];const unqueued:string[]=[];let n=0;
  const announce=(id:string)=>sinks.get(id)?.({type:'CUSTOM',name:'talos.coda',value:{voci:queue.map(item=>({...item,immagini:0})),inPausa:false}});
  const r:any={restore:async()=>({restored:0,total:0}),listSessions:async()=>[],export:()=>({eventi:[]}),start:async()=>'s1',
    resume:async(id:string,prompt?:string)=>{resumes.push(String(prompt));return id;},
    subscribe(id:string,sink:(e:any)=>void){sinks.set(id,sink);return()=>sinks.delete(id);},answerApproval:async()=>{},cancel:async()=>{},close:async()=>{},
    async queueMessage(id:string,prompt:string){if(refuse)throw Object.assign(new Error('closing'),{code:'SESSION_NOT_READY'});queue.push({id:`q${++n}`,testo:prompt});announce(id);return{items:queue.map(item=>({id:item.id,text:item.testo,images:0,origin:'person'})),paused:false};},
    async unqueueMessage(id:string,queuedId:string){const index=queue.findIndex(item=>item.id===queuedId);if(index<0)return false;queue.splice(index,1);unqueued.push(queuedId);announce(id);return true;}};
  return{r,sinks,queue,resumes,unqueued,deliver(id:string){const item=queue.shift();if(item){sinks.get(id)?.({type:'QueuedMessageDelivered',testo:item.testo,codaId:item.id});announce(id);}}};
}
const make=(f:ReturnType<typeof kernelRuntime>,extra:Record<string,unknown>={})=>createTuiSessionController({runtime:f.r,projectRoot:process.cwd(),model:'m',mode:'default',rules:{allow:[],ask:[],deny:[]},onEvent:()=>{},...extra} as any);

test('F-Q1: a message typed during a turn goes into the kernel queue, not the CLI queue, and the screen sees it',async()=>{
  const f=kernelRuntime();const seen:any[]=[];const c=make(f,{onKernelQueue:(q:any)=>seen.push(q)});c.attach('s1');
  const outcome=await c.send('also check the README',{model:'m',running:true});
  assert.deepEqual([outcome.queued,outcome.inKernel,outcome.position],[true,true,1]);
  assert.deepEqual(f.queue.map(item=>item.testo),['also check the README']);
  assert.deepEqual(c.queue(),[],'nothing waits in the CLI queue');
  assert.deepEqual(c.kernelQueue().items.map((item:any)=>[item.origin,item.text]),[['person','also check the README']]);
  assert.ok(seen.length>0);
  f.deliver('s1');
  assert.deepEqual(c.kernelQueue().items,[],'delivered: it leaves the waiting list');
  assert.deepEqual(f.resumes,[],'no turn of its own: it went into the running one');
});

test('F-Q1: when the kernel cannot take it (turn closing), it waits in the CLI queue and goes out at the turn end, never lost',async()=>{
  const f=kernelRuntime({refuse:true});const c=make(f);c.attach('s1');
  const outcome=await c.send('late message',{model:'m',running:true});
  assert.equal(outcome.inKernel,undefined);
  assert.deepEqual(c.queue(),[{kind:'prompt',text:'late message'}]);
});

test('F-Q1: ↑ takes back every queued message as one draft, oldest first; one already delivered is not taken back',async()=>{
  const f=kernelRuntime();const c=make(f);c.attach('s1');
  await c.send('first',{model:'m',running:true});await c.send('second',{model:'m',running:true});await c.send('third',{model:'m',running:true});
  f.deliver('s1');
  assert.equal(await c.takeBackQueued(),'second\n\nthird');
  assert.deepEqual(f.queue,[]);assert.deepEqual(f.unqueued,['q2','q3']);
  assert.equal(await c.takeBackQueued(),null,'nothing left');
});

test('F-Q1: a message delivered while ↑ is pressed (the screen still shows it queued) is not taken back twice',async()=>{
  const f=kernelRuntime();const c=make(f);c.attach('s1');
  await c.send('raced',{model:'m',running:true});await c.send('kept',{model:'m',running:true});
  f.queue.shift();/* the kernel delivered «raced»; its announcement has not reached the screen yet */
  assert.equal(c.kernelQueue().items.length,2,'the screen still lists both');
  assert.equal(await c.takeBackQueued(),'kept','only what was still waiting comes back');
});

test('F-Q1: Esc stops the turn and the queued messages come back to the composer; nothing goes out by itself',async()=>{
  const f=kernelRuntime();let restored:string|null=null;const c=make(f,{onComposerRestore:(text:string)=>{restored=text;}});c.attach('s1');
  await c.send('one',{model:'m',running:true});await c.send('two',{model:'m',running:true});
  const stopping=c.interrupt();await tick();
  f.sinks.get('s1')?.({type:'RunError',code:'fermato',message:'stopped'});await stopping;
  assert.equal(restored,'one\n\ntwo');
  assert.deepEqual(f.resumes,[],'nothing sent after the stop');
  assert.deepEqual(f.queue,[]);
});

test('F-Q1: /busy «interrupt and send» still sends what was queued, together, after the stop',async()=>{
  const f=kernelRuntime();let restored:string|null=null;const c=make(f,{onComposerRestore:(text:string)=>{restored=text;}});c.attach('s1');
  await c.send('now this',{model:'m',running:true});
  const stopping=c.interrupt({send:true});await tick();
  f.sinks.get('s1')?.({type:'RunError',code:'fermato',message:'stopped'});await stopping;
  assert.equal(restored,null);
  assert.deepEqual(f.resumes,['now this']);
});

test('F-Q1: Ctrl+C cancels and the queued messages come back to the composer too; a queued command is the only thing dropped',async()=>{
  const f=kernelRuntime();let restored:string|null=null;const c=make(f,{onComposerRestore:(text:string)=>{restored=text;}});c.attach('s1');
  await c.send('message',{model:'m',running:true});await c.send('!npm test',{model:'m',running:true});
  const dropped=await c.cancel();
  assert.equal(restored,'message');
  assert.deepEqual(dropped,[{kind:'command',text:'npm test'}]);
});

/* row 316, T3: the old edit took the message out and queued it again at the end; now it is the kernel's own (queue-edit.test.ts) */
test('F-Q1 and row 316, T3: /queue on a kernel message — edit saves in its place through the hold, never out and in again; delete takes it out',async()=>{
  const f=kernelRuntime();const asked:any[]=[];const c=make(f);c.attach('s1');
  await c.send('alpha',{model:'m',running:true});await c.send('beta',{model:'m',running:true});
  await assert.rejects(c.queueEdits.open('q1'),(error:any)=>error.code==='SESSION_QUEUE_UNAVAILABLE');
  f.r.editQueuedMessage=async(id:string,request:any)=>{asked.push([id,request.action]);const item=f.queue.find(row=>row.id===request.id)!;if(request.action==='save')item.testo=request.text;return{status:'ok',token:'k',revision:1,text:item.testo};};
  assert.deepEqual(await c.queueEdits.open('q1'),{status:'held',text:'alpha'});
  assert.deepEqual(await c.queueEdits.save('q1','alpha fixed'),{status:'saved'});
  assert.deepEqual(f.queue.map(item=>item.testo),['alpha fixed','beta']);assert.deepEqual(f.unqueued,[]);
  assert.deepEqual(asked,[['s1','open'],['s1','save']]);
  assert.equal(await c.deleteKernelQueued('q2'),true);
  f.deliver('s1');assert.deepEqual(await c.queueEdits.open('q1'),{status:'gone'});
});

test('row 316, T3: another chat, a new conversation and leaving each let the held message go, in the chat it belongs to; the same chat again does not',async()=>{
  for(const leave of [(c:any)=>c.attach('s2'),(c:any)=>c.startFresh({running:false}),(c:any)=>c.close()]){
    const f=kernelRuntime();const asked:any[]=[];const c=make(f);c.attach('s1');await c.send('alpha',{model:'m',running:true});
    f.r.editQueuedMessage=async(id:string,request:any)=>{asked.push([id,request.action,request.token]);return{status:'ok',token:'k',revision:1,text:'alpha'};};
    await c.queueEdits.open('q1');c.attach('s1');await tick();assert.equal(asked.length,1);assert.equal(c.queueEdits.holding(),'q1');
    leave(c);await tick();
    assert.deepEqual(asked,[['s1','open',undefined],['s1','cancel','k']]);assert.equal(c.queueEdits.holding(),null);
    assert.deepEqual(await c.queueEdits.save('q1','typed'),{status:'gone'},'the text goes to the composer');
  }
});

test('F-Q1, FE-048: the gray items are what TALOS waits to bring in; what the person queued is in the band; a child result by its task only',()=>{
  const items=queuedTranscriptItems({items:[{id:'q1',origin:'person',text:'also this'},{id:'q2',origin:'delegation',childId:'c1',result:{status:'completed',task:'Read the files'}}],paused:false},
    [{id:'l1',kind:'prompt',text:'later',status:'pending'},{id:'l2',kind:'command',text:'npm test',status:'pending'}]);
  assert.deepEqual(items.map(item=>[item.id,item.text,item.queued]),[
    ['queued:kernel:q2','','Sub-agent result waiting · Read the files']]);
});

/* review 9 F7 of 0.6.13 (23/10/2026): «Send as attachment» keeps the kernel's run option when the message is queued: the kernel
   queue takes it per message, and in the CLI's own queue it goes out alone, with the option, never merged into a group without it */
test('F7: a message sent as an attachment keeps the option in the kernel queue and in the CLI queue',async()=>{
  const f=kernelRuntime();const calls:any[]=[];const base=f.r.queueMessage.bind(f.r);
  f.r.queueMessage=async(id:string,prompt:string,attachments?:unknown,options?:unknown)=>{calls.push(options);return base(id,prompt);};
  const c=make(f);c.attach('s1');
  await c.send('the huge log',{model:'m',running:true,attachIfTooLarge:true});
  await c.send('a normal one',{model:'m',running:true});
  assert.deepEqual(calls,[{attachIfTooLarge:true},undefined],'only the attachment carries the option');
  const g=kernelRuntime({refuse:true});const resumed:any[]=[];
  g.r.resume=async(id:string,prompt?:string,attachments?:unknown,options?:unknown)=>{resumed.push({prompt,options});return id;};
  const d=make(g);d.attach('s1');
  await d.send('before',{model:'m',running:true});
  await d.send('the huge log',{model:'m',running:true,attachIfTooLarge:true});
  await d.send('after',{model:'m',running:true});
  assert.deepEqual(d.queue(),[{kind:'prompt',text:'before'},{kind:'prompt',text:'the huge log',attachIfTooLarge:true},{kind:'prompt',text:'after'}]);
  for(const entry of d.queueEntries())await d.sendQueuedNow(entry.id);
  assert.deepEqual(resumed,[{prompt:'before',options:undefined},{prompt:'the huge log',options:{attachIfTooLarge:true}},{prompt:'after',options:undefined}]);
});

test('F7: at the turn end the queued prompts go out together, but a prompt sent as an attachment goes alone, with its option',async()=>{
  const g=kernelRuntime({refuse:true});const resumed:any[]=[];
  g.r.resume=async(id:string,prompt?:string,attachments?:unknown,options?:unknown)=>{resumed.push({prompt,options});return id;};
  const d=make(g);d.attach('s1');
  await d.send('one',{model:'m',running:true});await d.send('two',{model:'m',running:true});
  await d.send('the huge log',{model:'m',running:true,attachIfTooLarge:true});await d.send('three',{model:'m',running:true});
  await d.dispatchQueue();
  assert.deepEqual(resumed,[{prompt:'one\n\ntwo',options:undefined}],'the group stops before the attachment');
  await d.dispatchQueue();
  assert.deepEqual(resumed[1],{prompt:'the huge log',options:{attachIfTooLarge:true}},'the attachment alone, with its option');
  await d.dispatchQueue();
  assert.deepEqual(resumed[2],{prompt:'three',options:undefined});
});

test('the messages the CLI sends by itself at the end of a turn say they had waited; Enter, "send now" and the queue started again are gestures of now',async()=>{
  const f=kernelRuntime({refuse:true});const sent:any[]=[];
  f.r.resume=async(id:string,prompt?:string,_attachments?:unknown,options?:any)=>{sent.push([prompt,options?.waited===true]);return id;};
  const c=make(f);c.attach('s1');
  await c.send('late',{model:'m',running:true});assert.deepEqual(sent,[]);
  f.sinks.get('s1')?.({type:'RunStarted',runId:'r1'});f.sinks.get('s1')?.({type:'RunFinished',runId:'r1',outcome:{type:'success'}});
  for(let i=0;i<100&&!sent.length;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.deepEqual(sent,[['late',true]]);
  await c.send('typed',{model:'m',running:false});assert.deepEqual(sent.at(-1),['typed',false]);
  const d=make(f);d.attach('s2');
  await d.send('kept',{model:'m',running:true});await d.dispatchQueue();assert.deepEqual(sent.at(-1),['kept',false]);
  await d.send('pressed',{model:'m',running:true});await d.sendQueuedNow(d.queueEntries()[0]!.id);assert.deepEqual(sent.at(-1),['pressed',false]);
  const e=make(f);e.attach('s3');await e.send('kept',{model:'m',running:true});await e.send('and typed',{model:'m',running:false});
  assert.deepEqual(sent.at(-1),['kept\n\nand typed',false],'typed with something left in the queue: the same gesture');
});

/** row 316, T2: a kernel whose «send now» answers `answer()`; the message leaves its queue only when it is delivered */
function sendNowBench(answer:()=>Promise<any>){
  const f=kernelRuntime(),asked:string[][]=[],stops:string[]=[];
  Object.assign(f.r,{sendQueuedMessage:async(id:string,queuedId:string)=>{asked.push([id,queuedId]);return answer();},steer:async()=>{stops.push('steer');return{redirectId:'r'};},cancel:async()=>{stops.push('cancel');}});
  const c=make(f);c.attach('s1');return{f,c,asked,stops};
}

test('row 316: «send now» asks the kernel once, takes nothing out of the queue, and neither steers nor stops the turn',async()=>{
  const {f,c,asked,stops}=sendNowBench(async()=>({status:'taken',delivery:'now'}));
  await c.send('one',{model:'m',running:true});await c.send('two',{model:'m',running:true});
  const answers=await Promise.all([c.steerKernelQueued('q2'),c.steerKernelQueued('q2')]);
  assert.deepEqual(answers.map(row=>row.status),['taken','taken']);
  assert.deepEqual(asked,[['s1','q2']],'two presses are one request');
  assert.deepEqual([stops,f.unqueued,f.resumes],[[],[],[]]);
  assert.deepEqual(c.kernelQueue().items.map((item:any)=>item.text),['one','two']);
  f.sinks.get('s1')?.({type:'CUSTOM',name:'talos.coda',value:{voci:[{id:'q2',testo:'two',immagini:0,urgente:true},{id:'q1',testo:'one',immagini:0}],inPausa:false}});
  assert.equal((await c.steerKernelQueued('q2')).status,'taken');assert.equal(asked.length,1,'already first in the queue: nothing more to ask');
  assert.equal((await c.steerKernelQueued('q1')).status,'taken');assert.deepEqual(asked.at(-1),['s1','q1'],'another message is another request');
});

test('row 316: a refused «send now» leaves the message in the queue, and it can be sent again; a failure too',async()=>{
  let answer:()=>Promise<any>=async()=>({status:'refused',code:'QUEUE_SEND_REFUSED'});
  const {f,c,asked,stops}=sendNowBench(()=>answer());await c.send('keep me',{model:'m',running:true});
  assert.deepEqual(await c.steerKernelQueued('q1'),{status:'refused',code:'QUEUE_SEND_REFUSED'});
  answer=async()=>{throw Object.assign(new Error('leased'),{code:'SESSION_LEASED'});};
  await assert.rejects(c.steerKernelQueued('q1'),(error:any)=>error.code==='SESSION_LEASED');
  assert.deepEqual(c.kernelQueue().items.map((item:any)=>item.text),['keep me']);assert.deepEqual(f.queue.map(item=>item.testo),['keep me']);
  assert.deepEqual([stops,f.unqueued],[[],[]]);
  answer=async()=>({status:'taken'});assert.equal((await c.steerKernelQueued('q1')).status,'taken');assert.equal(asked.length,3);
});

test('row 316: «send now» on a message already read is not an error, one no longer listed is gone, a late answer is not the person\'s to send',async()=>{
  const {f,c,asked}=sendNowBench(async()=>({status:'already-read'}));await c.send('raced',{model:'m',running:true});
  assert.deepEqual(await c.steerKernelQueued('q1'),{status:'already-read'});
  f.deliver('s1');assert.deepEqual(await c.steerKernelQueued('q1'),{status:'gone'});assert.equal(asked.length,1);
  f.sinks.get('s1')?.({type:'CUSTOM',name:'talos.coda',value:{voci:[{id:'a1',testo:'[TALOS] note',immagini:0,origine:'risposta-domanda'}],inPausa:false}});
  await assert.rejects(c.steerKernelQueued('a1'),/QUEUE_ENTRY_NOT_FOUND/u);assert.equal(asked.length,1);
  delete f.r.sendQueuedMessage;await assert.rejects(c.steerKernelQueued('a1'),/QUEUE_ENTRY_NOT_FOUND/u);
});

test('row 316: in a paused queue a late answer can be sent, asked of the kernel by its id; nothing else can touch it, and nothing reads its words',async()=>{
  for(const origine of ['risposta-domanda','risposta-piano','risposta-permesso']){
    const {f,c,asked}=sendNowBench(async()=>({status:'taken'}));
    f.sinks.get('s1')?.({type:'CUSTOM',name:'talos.coda',value:{voci:[{id:'a1',testo:'[TALOS] note',immagini:0,origine}],inPausa:true}});
    await assert.rejects(c.deleteKernelQueued('a1'),/QUEUE_ENTRY_NOT_FOUND/u);assert.deepEqual(await c.queueEdits.open('a1'),{status:'refused',why:'not-yours'});
    assert.equal(await c.takeBackQueued(),null);assert.deepEqual(asked,[]);
    assert.deepEqual(await c.steerKernelQueued('a1'),{status:'taken'},origine);
    assert.deepEqual([asked,f.unqueued,f.resumes],[[['s1','a1']],[],[]],'the kernel delivers it: never a message of the person');
    assert.doesNotMatch(JSON.stringify(c.kernelQueue()),/note/u);
  }
  /* a sub-agent's result in the same paused queue is still nobody's to send */
  const {f,c,asked}=sendNowBench(async()=>({status:'taken'}));
  f.sinks.get('s1')?.({type:'CUSTOM',name:'talos.coda',value:{voci:[{id:'d1',testo:'x',immagini:0,origine:'delega'}],inPausa:true}});
  await assert.rejects(c.steerKernelQueued('d1'),/QUEUE_ENTRY_NOT_FOUND/u);assert.deepEqual(asked,[]);
});

test('row 316: the controller keeps what the kernel says of the queue, and refuses to change or take back a late answer',async()=>{
  const f=kernelRuntime();const seen:any[]=[];const c=make(f,{onKernelQueue:(q:any)=>seen.push(q)});c.attach('s1');
  f.sinks.get('s1')?.({type:'CUSTOM',name:'talos.coda',value:{voci:[{id:'a1',testo:'[TALOS] note',immagini:0,origine:'risposta-domanda'},{id:'p1',testo:'mine',immagini:0,urgente:true}],inPausa:false,revisione:4,aspettaLaCarta:'mcp'}});
  assert.deepEqual(c.kernelQueue(),{items:[{id:'a1',origin:'answer'},{id:'p1',origin:'person',text:'mine',urgent:true}],paused:false,revision:4,waitingFor:'mcp'});
  assert.deepEqual(seen.at(-1),c.kernelQueue());
  f.r.editQueuedMessage=async()=>{throw new Error('asked the kernel');};
  assert.deepEqual(await c.queueEdits.open('a1'),{status:'refused',why:'not-yours'});
  await assert.rejects(c.deleteKernelQueued('a1'),/QUEUE_ENTRY_NOT_FOUND/u);
  assert.deepEqual([f.unqueued,f.queue],[[],[]],'nothing reached the kernel');
});

test('row 316: ↑ and Esc bring back the person\'s messages only; a late answer stays in the kernel queue, even if it carries a text',async()=>{
  for(const how of['up','esc']){
    const f=kernelRuntime(),restored:string[]=[];const c=make(f,{onComposerRestore:(text:string)=>restored.push(text)});c.attach('s1');
    const asked:string[]=[];f.r.unqueueMessage=async(_id:string,id:string)=>{asked.push(id);return true;};
    f.r.cancel=async(id:string)=>{f.sinks.get(id)?.({type:'RunError',message:'stopped',code:'ABORTED'});};
    f.sinks.get('s1')?.({type:'CUSTOM',name:'talos.coda',value:{voci:[{id:'a1',testo:'[TALOS] note',immagini:0,origine:'risposta-domanda'},{id:'p1',testo:'mine',immagini:0}],inPausa:false}});
    if(how==='up')restored.push(String(await c.takeBackQueued()));else await c.interrupt();
    assert.deepEqual([restored,asked],[['mine'],['p1']],how);
  }
});
