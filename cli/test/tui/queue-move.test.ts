/*
 * Row 316, T5: «Move up» and «Move down» in /queue (tui/queue-move.ts): the sheet's keys, then the controller over a queue announced by
 * the kernel and over the CLI's own, then the whole terminal on the real registry.
 */
import assert from 'node:assert/strict';
import test,{after,type TestContext} from 'node:test';
import {t as words} from '../../src/i18n/index.ts';
import {queueSheet,sheetStep,type QueuedView,type SheetState} from '../../src/tui/panel/commands.ts';
import {hintRow,panelKey} from '../../src/tui/panel/sheet.ts';
import {queueEntriesOf} from '../../src/tui/queued-items.ts';
import {createTuiSessionController} from '../../src/tui/session-controller.ts';
import {queueBench,wait} from '../support/queue-bench.ts';
import {hermeticProfile,KEY,mountApp} from './r1-layout-fixture.ts';

const env=hermeticProfile();after(()=>env.restore());
const theModule=()=>import('../../src/tui/queue-move.ts');

/* ---- the sheet ---- */
const mine=(id:string,movable=true):QueuedView=>({id:`kernel:${id}`,kind:'prompt',text:id,inTurn:true,...(movable?{movable:true}:{})} as QueuedView);
const own=(id:string):QueuedView=>({id,kind:'prompt',text:id});
const answer:QueuedView={id:'answer:a',kind:'answer',text:'late',inTurn:true};
const press=(sheet:SheetState,key:string)=>sheetStep(sheet,panelKey(sheet.panel,{name:key} as any));
const keysOn=(entries:QueuedView[],sel=0)=>{const row=hintRow(queueSheet(entries,{sel}).panel).map(part=>part.text).join('');return{up:/u Move up/u.test(row),down:/j Move down/u.test(row)};};
const BOTH={up:true,down:true},NONE={up:false,down:false};

test('QM-01 the two keys show when two entries of the same kind can be moved, and only on those rows',()=>{
  assert.deepEqual(keysOn([mine('a'),mine('b')]),BOTH);assert.deepEqual(keysOn([own('a'),own('b')]),BOTH);
  assert.deepEqual(keysOn([mine('a')]),NONE);assert.deepEqual(keysOn([own('a')]),NONE);assert.deepEqual(keysOn([]),NONE);
  assert.deepEqual(keysOn([mine('a'),own('b')]),NONE,'one of each kind: nothing to move');
  assert.deepEqual(keysOn([mine('a',false),mine('b',false)]),NONE,'a kernel without the door');
  const mixed=[mine('a'),answer,mine('b'),own('c')];
  assert.deepEqual([0,1,2,3].map(sel=>keysOn(mixed,sel)),[BOTH,NONE,BOTH,NONE]);
});

test('QM-02 `u` asks for one place up and `j` for one down; a row that cannot be moved asks for nothing',()=>{
  const list=[mine('a'),answer,mine('b'),own('c')];
  assert.deepEqual(press(queueSheet(list,{sel:2}),'u').action,{kind:'queueMove',id:'kernel:b',by:-1});
  assert.deepEqual(press(queueSheet(list),'j').action,{kind:'queueMove',id:'kernel:a',by:1});
  for(const sel of [1,3])for(const key of ['u','j']){const out=press(queueSheet(list,{sel}),key);assert.equal(out.action,null,`${key} on row ${sel}`);assert.ok(out.sheet);}
});

test('QM-03 the entries carry the move only from a kernel with the door and a queue with a revision',()=>{
  const items=[{id:'a',origin:'person' as const,text:'A'},{id:'x',origin:'answer' as const},{id:'b',origin:'person' as const,text:'B'}];
  const movable=(queue:any,door:boolean)=>(queueEntriesOf as any)(queue,[],door).map((row:any)=>row.movable===true);
  assert.deepEqual(movable({items,paused:false,revision:4},true),[true,true],'a late answer is listed only while the queue is paused');
  assert.deepEqual(movable({items,paused:true,revision:4},true),[true,false,true]);
  assert.deepEqual(movable({items,paused:false,revision:4},false),[false,false]);
  assert.deepEqual(movable({items,paused:false},true),[false,false]);
});

/* ---- the controller ---- */
type Row={id:string;testo:string;origine?:string};
/** A kernel that announces its queue as the registry does, and answers the new order as `reply` says (null: it obeys). */
function desk(rows:Row[]=[],reply:((request:any)=>any)|null=null){
  let sink:(event:any)=>void=()=>{},revisione=1,release:()=>void=()=>{};
  const f={asked:[] as any[],rows,hold:null as Promise<void>|null,drawn:[] as string[][],
    announce(){sink({type:'CUSTOM',name:'talos.coda',value:{voci:f.rows.map(row=>({...row,immagini:0})),inPausa:false,revisione:++revisione}});},
    revision:()=>revisione,wait(){f.hold=new Promise<void>(done=>{release=done;});},free(){release();f.hold=null;}};
  const runtime:any={restore:async()=>({restored:0,total:0}),listSessions:async()=>[],export:()=>({eventi:[]}),start:async()=>'s1',resume:async(id:string)=>id,
    subscribe(_id:string,next:(event:any)=>void){sink=next;return()=>{};},answerApproval:async()=>{},cancel:async()=>{},close:async()=>{},
    async queueMessage(){throw Object.assign(new Error('closing'),{code:'SESSION_NOT_READY'});},async unqueueMessage(){return false;},
    canReorderQueue:()=>true,
    async reorderQueuedMessages(id:string,request:any){
      f.asked.push([id,request]);await f.hold;if(reply)return reply(request);
      const turns=[...request.ids];f.rows=f.rows.map(row=>row.origine?row:f.rows.find(item=>item.id===turns[0]&&turns.shift())!);f.announce();return{status:'ok'};
    }};
  const c:any=createTuiSessionController({runtime,projectRoot:process.cwd(),model:'m',mode:'default',rules:{allow:[],ask:[],deny:[]},onEvent:()=>{},
    onKernelQueue:(queue:any)=>f.drawn.push(queue.items.map((item:any)=>item.id))} as any);
  c.attach('s1');if(rows.length)f.announce();
  return{f,c,runtime,order:()=>c.kernelQueue().items.map((item:any)=>item.id) as string[]};
}
const LONG:Row[]=[{id:'a',testo:'A'},{id:'r',testo:'result',origine:'delega'},{id:'b',testo:'B'},{id:'l',testo:'late',origine:'risposta-domanda'},{id:'d',testo:'D'}];

test('QM-04 a kernel message goes up and down past a late answer and an agent\'s result, which are not listed and keep their place',async()=>{
  const {f,c,order}=desk([...LONG]);const seen=f.revision();
  assert.deepEqual(await c.queueMoves.move('kernel:d',-1),{status:'moved'});
  assert.deepEqual(f.asked,[['s1',{ids:['a','d','b'],revision:seen}]]);assert.deepEqual(order(),['a','r','d','l','b']);
  assert.deepEqual(await c.queueMoves.move('kernel:a',1),{status:'moved'});
  assert.deepEqual(f.asked[1],['s1',{ids:['d','a','b'],revision:seen+1}]);assert.deepEqual(order(),['d','r','a','l','b']);
});

test('QM-05 the first up, the last down, an entry that is not the person\'s: nothing is asked and nothing is said',async()=>{
  const {f,c}=desk([...LONG]);
  for(const [id,by] of [['kernel:a',-1],['kernel:d',1],['kernel:r',1],['kernel:l',-1]] as const)assert.equal(await c.queueMoves.move(id,by),null,`${id} ${by}`);
  assert.deepEqual(f.asked,[]);
});

test('QM-06 one key, one question: a second key while the first travels starts nothing, on either queue',async()=>{
  const {f,c,order}=desk([...LONG]);f.wait();
  await c.send('one',{model:'m',running:true});await c.send('two',{model:'m',running:true});
  const [one]=c.queueEntries();const first=c.queueMoves.move('kernel:d',-1);
  assert.equal(await c.queueMoves.move('kernel:d',-1),null);assert.equal(await c.queueMoves.move(one.id,1),null);
  assert.deepEqual(order(),['a','r','b','l','d'],'the order on the screen waits for the kernel');
  f.free();assert.deepEqual(await first,{status:'moved'});assert.equal(f.asked.length,1);assert.equal(c.queueEntries()[0].id,one.id);
  assert.deepEqual(await c.queueMoves.move('kernel:d',-1),{status:'moved'},'then the next one goes');
});

test('QM-07 the CLI\'s own queue goes up and down alone, without the kernel, and stops at its edges',async()=>{
  const {f,c}=desk([{id:'k',testo:'K'}]);for(const text of ['one','two','three'])await c.send(text,{model:'m',running:true});
  const texts=()=>c.queueEntries().map((row:any)=>row.text),[one,two,three]=c.queueEntries();
  assert.deepEqual(await c.queueMoves.move(three.id,-1),{status:'moved'});assert.deepEqual(texts(),['one','three','two']);
  assert.deepEqual(await c.queueMoves.move(one.id,1),{status:'moved'});assert.deepEqual(texts(),['three','one','two']);
  assert.equal(await c.queueMoves.move(three.id,-1),null);assert.equal(await c.queueMoves.move(two.id,1),null);assert.deepEqual(texts(),['three','one','two']);
  assert.deepEqual(await c.queueMoves.move('read-already',1),{status:'gone'});assert.deepEqual(f.asked,[]);
});

test('QM-08 a queue that changed is drawn as the kernel says it is now; a message no longer there is «gone»',async()=>{
  const now={items:[{id:'d',text:'D',images:0,origin:'person'},{id:'a',text:'A',images:0,origin:'person'}],paused:false,revision:9};
  const {f,c,order}=desk([...LONG],()=>({status:'changed',queue:now}));
  assert.equal((await c.queueMoves.move('kernel:b',-1)).status,'changed');
  assert.deepEqual(order(),['d','a']);assert.equal(c.kernelQueue().revision,9);assert.deepEqual(f.drawn.at(-1),['d','a']);
  assert.deepEqual(await c.queueMoves.move('kernel:b',-1),{status:'gone'});assert.equal(f.asked.length,1);
});

test('QM-09 a queue announced while the question travels is not undone by an older answer',async()=>{
  const {f,c,order}=desk([...LONG],()=>({status:'changed',queue:{items:[],paused:false,revision:1}}));f.wait();
  const move=c.queueMoves.move('kernel:b',-1);f.rows=[{id:'b',testo:'B'}];f.announce();f.free();
  assert.equal((await move).status,'changed');assert.deepEqual(order(),['b']);
});

test('QM-15 another conversation opened while the question travels: the answer of the old one is not drawn on it',async()=>{
  const {f,c,order}=desk([...LONG],()=>({status:'changed',queue:{items:[{id:'old',origin:'person',text:'Old'}],paused:false,revision:99}}));f.wait();
  const move=c.queueMoves.move('kernel:b',-1);c.attach('s2');const now=order();f.free();
  assert.equal(await move,null);assert.deepEqual(order(),now);
});

test('QM-10 a kernel without the door, or a queue without a revision: the keys are not offered and nothing is asked',async()=>{
  const {f,c,runtime}=desk([...LONG]);assert.equal(c.queueMoves.kernelDoor(),true);
  runtime.canReorderQueue=()=>false;assert.equal(c.queueMoves.kernelDoor(),false);assert.equal(await c.queueMoves.move('kernel:b',-1),null);
  delete runtime.canReorderQueue;assert.equal(c.queueMoves.kernelDoor(),false);assert.deepEqual(f.asked,[]);
});

test('QM-11 the words of each answer; a move that worked, or that asked nothing, says nothing',async()=>{
  const {runQueueMove}=await theModule();
  const said=async(out:unknown)=>{const heard:string[]=[];await runQueueMove({kind:'queueMove',id:'x',by:1},{moves:{kernelDoor:()=>true,move:async()=>{if(out instanceof Error)throw out;return out as any;}},say:text=>heard.push(text),fail:error=>heard.push(`failed: ${(error as Error).message}`)});return heard;};
  assert.deepEqual(await said({status:'moved'}),[]);assert.deepEqual(await said(null),[]);
  assert.deepEqual(await said({status:'changed'}),['The queue has changed · You see the order as it is now.']);
  assert.deepEqual(await said({status:'gone'}),['No longer in the queue']);
  assert.deepEqual(await said({status:'refused',why:'not-saved'}),['Message not moved · The change to the queue could not be saved to disk: the message stays as it was. Try again.']);
  assert.deepEqual(await said({status:'refused',why:'other'}),['Message not moved']);
  assert.deepEqual(await said(new Error('boom')),['failed: boom']);
});

test('QM-12 the row chosen, and the one waiting for the second `d`, follow their message; a message gone takes its question away',async()=>{
  const {followQueue}=await theModule();
  const at=(entries:QueuedView[],sel:number,confirmDel:number|null=null)=>{const sheet=queueSheet(entries,{sel});return{...sheet,panel:{...sheet.panel,confirmDel}} as SheetState;};
  const after=(open:SheetState,entries:QueuedView[])=>{const {panel}=followQueue(open,queueSheet(entries)),body:any=panel.tabs[0]!.body;return[body.sel,panel.confirmDel];};
  const [a,b,c]=[mine('a'),mine('b'),mine('c')];
  assert.deepEqual(after(at([a,b,c],2),[a,c,b]),[1,null]);
  assert.deepEqual(after(at([a,b,c],1,1),[b,a,c]),[0,0]);
  assert.deepEqual(after(at([a,b,c],1,1),[a,c]),[1,null],'the question was about a message that is no longer there');
  assert.deepEqual(after(at([a,b,c],2),[a]),[0,null]);
});

/* ---- the whole terminal, on the real registry ---- */
const catalog={listModels:async()=>[],listProviders:async()=>[],chosenProvider:()=>'openai',readiness:async(model:string)=>({ready:true,provider:'openai',model})};
async function screenOf(t:TestContext,b:ReturnType<typeof queueBench>,...texts:string[]){
  const app=await mountApp({cols:110,rows:32,root:env.root,paths:env.paths,runtime:b.runtime,catalog,invocation:{model:'m',permissionMode:'default',resume:b.id}});
  t.after(()=>app.unmount());
  await app.waitFor('the turn at work',s=>s.text.includes('Thinking'));await b.queue(...texts);await app.waitFor('the band',s=>s.text.includes(texts.at(-1)!));
  const type=async(text:string)=>{for(const ch of text){app.press(ch);await wait(15);}};
  await type('/queue');await app.settle();app.press(KEY.enter);
  await app.waitFor('the queue',s=>s.text.includes(words('panel.queue.title')));
  return{app,type};
}
/** The sheet's rows, with the mark of the chosen one. */
const rowsOf=(lines:string[],names:string[])=>{const from=lines.findIndex(line=>line.includes(words('panel.queue.title')));
  return lines.slice(from+1).flatMap(line=>{const name=names.find(item=>line.includes(item));return name?[`${line.trimStart().startsWith('›')?'>':''}${name}`]:[];});};

test('QM-13 on the whole terminal the real registry moves the message, the selection stays on it, and it can be moved again',async t=>{
  const names=['alpha','beta','gamma'],b=queueBench(t);const {app,type}=await screenOf(t,b,...names);
  await app.waitFor('the two keys',s=>/u Move up {3}j Move down/u.test(s.text));
  const shows=(...rows:string[])=>app.waitFor(rows.join(' '),s=>JSON.stringify(rowsOf(s.lines,names).slice(0,3))===JSON.stringify(rows));
  await type('u');await wait(80);assert.deepEqual(b.texts(),names,'the first does not go up');
  await type('j');await shows('beta','>alpha','gamma');assert.deepEqual(b.texts(),['beta','alpha','gamma']);
  await type('j');await shows('beta','gamma','>alpha');assert.deepEqual(b.texts(),['beta','gamma','alpha']);
  await type('u');await shows('beta','>alpha','gamma');assert.deepEqual(b.texts(),['beta','alpha','gamma']);
});

test('QM-14 on the whole terminal a disk that refuses is told, and the old order is on the screen',async t=>{
  const names=['alpha','beta'],b=queueBench(t);const {app,type}=await screenOf(t,b,...names);
  b.disk(false);await type('j');
  await app.waitFor('the reason',s=>s.text.includes('Message not moved'));assert.deepEqual(b.texts(),names);
  await app.waitFor('the old order',s=>rowsOf(s.lines,names).slice(0,2).join(' ')==='>alpha beta');
});
