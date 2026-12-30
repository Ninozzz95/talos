/*
 * Row 316, a permission TALOS worked past. The kernel says it once (`talos.permesso-aperto`): the card gets a note, live, from history and
 * for a sub-agent's request; the yes says the note was there (`altroLavoroVisto`) only when it was drawn whole, a no never does. A yes
 * refused with APPROVAL_WORLD_CHANGED leaves the card open and grants nothing. First the parts alone, then the controller over the
 * kernel's own events, then the real TuiApp over a fake host.
 */
import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {overtakenApprovalOf} from '../../src/runtime/kernel-queue.ts';
import * as kernelQueue from '../../src/runtime/kernel-queue.ts';
import {createApprovalCoordinator} from '../../src/tui/approval.ts';
import {createApprovalWorld,isWorldChanged,noteDrawn,shownApproval} from '../../src/tui/approval-world.ts';
import {approvalAsideRows,approvalCardRows,approvalDialogModel,cardChoices} from '../../src/tui/overlays/approval-dialog.ts';
import {createTuiSessionController,type PendingTuiApproval} from '../../src/tui/session-controller.ts';
import {displayWidth} from '../../src/tui/text-width.ts';
import {fakeRemote,mountApp,sleep,type Screen} from './consent-order-fixture.ts';
import {hermeticProfile} from './r1-layout-fixture.ts';

const env=hermeticProfile();after(()=>env.restore());
const NOTE='TALOS kept working after this request: files may have changed.';
const HINT='Ctrl+X: write a message, answer later';
const tick=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
const refused=()=>Object.assign(new Error('the world changed'),{code:'APPROVAL_WORLD_CHANGED'});
const flat=(rows:readonly string[])=>rows.map(row=>row.replace(/[│╭╮╰╯─]/gu,' ').trim()).join(' ').replace(/\s+/gu,' ');
const pending=(requestId='q1',more:Partial<PendingTuiApproval>={}):PendingTuiApproval=>({requestId,sessionId:'s1',action:{tool:'Bash',command:'npm test'},rawPayload:{command:'npm test'},reason:'no rule matched',...more} as PendingTuiApproval);

/* ---- the parts alone ---- */
test('the kernel\'s sentence is read only in its own shape',()=>{
  assert.equal(overtakenApprovalOf({requestId:'q1',altroLavoro:true}),'q1');
  for(const raw of [null,undefined,'q1',{},{requestId:'q1'},{requestId:'q1',altroLavoro:'true'},{requestId:'q1',altroLavoro:false},{requestId:'',altroLavoro:true},{requestId:7,altroLavoro:true}])
    assert.equal(overtakenApprovalOf(raw),null,JSON.stringify(raw));
});

test('the note comes once on its own card, and also when the sentence came before the card',()=>{
  const shown:Array<PendingTuiApproval|null>=[],world=createApprovalWorld(next=>shown.push(next));
  world.show(pending('q1'));world.changed('other');assert.equal(shown.length,1,'another request changes nothing on this card');
  world.changed('q1');world.changed('q1');
  assert.deepEqual(shown.map(card=>card?.otherWork===true),[false,true],'shown again once');
  world.closed('q1');assert.equal(shown.at(-1),null);
  world.show(pending('other'));assert.equal(shown.at(-1)?.otherWork,true,'marked before it was drawn');
  world.changed('third');world.reset();world.show(pending('third'));assert.equal(shown.at(-1)?.otherWork,undefined,'the marks of the cards not on the screen do not reach another conversation');
});

test('row 224: another conversation keeps the card on the screen with its own marks, and drops every other card and mark',()=>{
  for(const [name,late] of [['worked past',(world:ReturnType<typeof createApprovalWorld>)=>world.changed('q2')],['left open',(world:ReturnType<typeof createApprovalWorld>)=>world.left(['q2'])]] as const){
    const shown:Array<PendingTuiApproval|null>=[],world=createApprovalWorld(next=>shown.push(next));
    world.show(pending('q1',{postponable:true}));world.show(pending('q2',{postponable:true}));world.changed('q1');late(world);
    const card=shown.at(-1),drawn=shown.length;assert.equal(card?.requestId,'q2');
    world.reset();
    assert.equal(shown.length,drawn,`${name}: the card did not change, nothing is shown again`);
    assert.deepEqual(cardChoices(card).map(row=>row.action),['approval-once','approval-deny-once'],name);
    assert.deepEqual([world.lateness('q2')(),world.overtaken('q2'),world.lateness('q1')(),world.overtaken('q1')],[true,name==='worked past',false,false],name);
    world.show(pending('q2',{postponable:true}));
    assert.deepEqual([shown.at(-1)?.otherWork,shown.at(-1)?.leftOpen],[card?.otherWork,card?.leftOpen],`${name}: asked again, it has its marks`);
    world.closed('q2');assert.equal(shown.at(-1),null,`${name}: the card that was under it does not come back`);
  }
  const none:unknown[]=[];createApprovalWorld(next=>none.push(next)).reset();assert.deepEqual(none,[]);
});

test('two cards: only one the kernel lets wait comes back, with the note that reached it while it was covered',()=>{
  const shown:Array<PendingTuiApproval|null>=[],world=createApprovalWorld(next=>shown.push(next));
  world.show(pending('q1',{postponable:true}));world.show(pending('q2'));world.changed('q1');
  assert.equal(shown.at(-1)?.requestId,'q2');
  world.closed('q2');
  assert.deepEqual([shown.at(-1)?.requestId,shown.at(-1)?.otherWork],['q1',true]);
  world.closed('q1');assert.equal(shown.at(-1),null);
  world.show(pending('q3'));world.show(pending('q4'));world.closed('q4');
  assert.equal(shown.at(-1),null,'a card that cannot wait does not come back');
});

test('the note starts the card\'s moment again, and is seen only when drawn whole',()=>{
  const first=shownApproval(null,pending(),100);assert.equal(shownApproval(first,pending(),900),first);
  first.answered=true;const noted=shownApproval(first,pending('q1',{otherWork:true}),900);
  assert.deepEqual([noted.shownAt,noted.answered,noted.noteSeen],[900,false,undefined]);
  noteDrawn(noted,'q1',undefined);assert.equal(noted.noteSeen,false);
  noteDrawn(noted,'other',true);assert.equal(noted.noteSeen,false);
  noteDrawn(noted,'q1',true);assert.equal(noted.noteSeen,true);
  noteDrawn(noted,'q1',false);assert.equal(noted.noteSeen,false);
  noteDrawn(null,'q1',true);assert.equal(isWorldChanged(refused()),true);assert.equal(isWorldChanged(null),false);
});

/* ---- what goes to the kernel, and what the engine hears ---- */
async function desk(action:Record<string,unknown>={tool:'Bash'},answer?:()=>Promise<void>){
  const sent:any[][]=[],engine:any[]=[];
  const c=createApprovalCoordinator({engine:{decide:async()=>({kind:'ask',requestId:'e',action,reason:'r'}),resolve:async(...a:any[])=>{engine.push(a);}} as any,
    answer:async(...a:any[])=>{sent.push(a);await answer?.();},interactive:true,mode:'default'});
  await c.request('s1','q1',action as any);return{c,sent,engine};
}

test('the yes says the note only when it was there; a no never does, whatever the screen says',async()=>{
  const cases:Array<[Record<string,unknown>,any,boolean,any[]]>=[
    [{tool:'Bash'},'allow-once',false,['s1','q1',true]],
    [{tool:'Bash'},'allow-once',true,['s1','q1',true,{altroLavoroVisto:true}]],
    [{tool:'Bash'},'allow-session',true,['s1','q1',true,{altroLavoroVisto:true}]],
    [{tool:'Bash',sameCalls:3},'allow-calls',true,['s1','q1',true,{ambito:'risposta',altroLavoroVisto:true}]],
    [{tool:'Bash',shellWrites:true},'allow-command',true,['s1','q1',true,{ambito:'comando',altroLavoroVisto:true}]],
    [{tool:'Bash'},'deny-once',true,['s1','q1',false]],
    [{tool:'Bash'},'deny-always',true,['s1','q1',false]],
    [{tool:'x',noToThisTool:true},'deny-tool',true,['s1','q1',false,{ambito:'strumento'}]],
  ];
  for(const [action,choice,seen,expected] of cases){
    const d=await desk(action);await d.c.resolve('q1',choice,undefined,seen);
    assert.deepEqual(d.sent,[expected],`${choice} ${seen}`);assert.equal(d.engine.length,1,choice);
  }
});

for(const choice of ['allow-once','allow-session','allow-always'] as const)test(`APPROVAL_WORLD_CHANGED on ${choice}: nothing is granted, and the person answers again`,async()=>{
  for(const second of ['allow-once','deny-once'] as const){
    let fail=true;const d=await desk({tool:'Bash'},async()=>{if(fail)throw refused();});
    await assert.rejects(d.c.resolve('q1',choice),{code:'APPROVAL_WORLD_CHANGED'});
    assert.deepEqual(d.engine,[],'the engine heard an allow the kernel refused');
    fail=false;await d.c.resolve('q1',second,undefined,true);
    assert.deepEqual(d.sent[1],second==='allow-once'?['s1','q1',true,{altroLavoroVisto:true}]:['s1','q1',false]);
    assert.deepEqual(d.engine,[['e',second]]);
  }
});

/* ---- the card, down to the narrow ones ---- */
test('the note is on the card whole or not at all, and the card never goes past its rows',()=>{
  let whole=0,none=0;
  for(const columns of [120,80,40,24])for(let maxRows=4;maxRows<=24;maxRows++)for(const postponable of [undefined,true] as const){
    const where=`${columns}x${maxRows}`;
    const {rows,fit}=approvalCardRows(approvalDialogModel(pending('q1',{otherWork:true,...(postponable?{postponable}:{})}),{expanded:false}),{columns,maxRows});
    const lines=rows.map(row=>row.map(part=>part.text).join('')),text=flat(lines);
    assert.ok(rows.length<=maxRows,where);for(const row of lines)assert.ok(displayWidth(row)<=columns,`${where} ${row}`);
    assert.equal(fit.note===true,text.includes(NOTE),`${where}\n${lines.join('\n')}`);
    if(fit.note)whole++;else none++;
    const plain=approvalCardRows(approvalDialogModel(pending(),{expanded:false}),{columns,maxRows});
    assert.notEqual(plain.fit.note,true,'no note without other work');
    if(!postponable)assert.ok(!text.includes('Ctrl+X'),where);
  }
  assert.ok(whole>0&&none>0,`whole ${whole}, none ${none}`);
  const wide=approvalCardRows(approvalDialogModel(pending('q1',{postponable:true}),{expanded:false}),{columns:120,maxRows:20});
  assert.ok(flat(wide.rows.map(row=>row.map(part=>part.text).join(''))).includes(HINT));
});

test('set aside, the card keeps its operation and offers no answer',()=>{
  /* three rows are the least the desk ever gives a card (question-aside.ts SHORT) */
  for(const columns of [120,80,40,24])for(let maxRows=3;maxRows<=10;maxRows++){
    const rows=approvalAsideRows(pending('q1',{postponable:true,otherWork:true}),{columns,maxRows});
    assert.ok(rows.length<=maxRows,`${columns}x${maxRows}: ${rows.length}`);
    for(const row of rows){assert.ok(displayWidth(row.map(part=>part.text).join(''))<=columns);assert.ok(row.every(part=>!('action' in part)||(part as any).action===undefined));}
  }
  assert.match(flat(approvalAsideRows(pending('q1',{postponable:true}),{columns:80,maxRows:8}).map(row=>row.map(part=>part.text).join(''))),/npm test/u);
});

/* ---- the controller, over the kernel's own events ---- */
const wants=(requestId:string,more={})=>({type:'ApprovalRequested',requestId,azione:{tipo:'comando',comando:'npm test'},...more});
const overtook=(requestId:string)=>({type:'CUSTOM',name:'talos.permesso-aperto',value:{requestId,altroLavoro:true}});
async function live({history=[],elsewhere=[],rules={},answer}:{history?:any[];/** what conversation s3 has in its history */elsewhere?:any[];rules?:{allow?:string[]};answer?:()=>Promise<void>}={}){
  const sinks=new Map<string,Set<(e:any)=>void>>(),answers:any[][]=[],shown:Array<PendingTuiApproval|null>=[];let rows:any[]=[{sessionId:'s1',parentId:null,depth:0,outcome:'running'}];
  const runtime:any={restore:async()=>({restored:1,total:1}),listSessions:async()=>rows,export:()=>({eventi:[]}),start:async()=>'s1',resume:async(id:string)=>id,
    subscribe(id:string,sink:(e:any)=>void){for(const e of id==='s1'?history:id==='s3'?elsewhere:[])sink(e);const set=sinks.get(id)??new Set();set.add(sink);sinks.set(id,set);return()=>set.delete(sink);},
    answerApproval:async(...a:any[])=>{answers.push(a);await answer?.();},cancel:async()=>{},close:async()=>{}};
  const c=createTuiSessionController({runtime,projectRoot:process.cwd(),model:'m',mode:'default',rules:{allow:[],ask:[],deny:[],...rules},onEvent:()=>{},onApproval:(next:PendingTuiApproval|null)=>shown.push(next)} as any);
  const emit=(e:any,id='s1')=>{for(const sink of sinks.get(id)??[])sink(e);};
  if(history.length)await c.initialize({resume:'s1'});else{await c.initialize({initialPrompt:'GO'});emit({type:'RunStarted',threadId:'s1',runId:'r1'});}
  await tick(20);
  const until=async(check:()=>boolean,label:string)=>{for(let i=0;i<120&&!check();i++)await tick(25);assert.ok(check(),label);};
  return{c,answers,shown,emit,until,last:()=>shown.at(-1)??null,setRows:(next:any[])=>{rows=next;},listeners:(id:string)=>sinks.get(id)?.size??0};
}

test('live: the note reaches the open card, and only `rimandabile:true` lets it wait',async()=>{
  const f=await live();
  f.emit(wants('q1',{rimandabile:'true'}));await f.until(()=>f.last()?.requestId==='q1','the card');
  assert.equal(f.last()?.postponable,undefined);
  f.emit({type:'CUSTOM',name:'talos.permesso-aperto',value:{requestId:'q1'}});assert.equal(f.last()?.otherWork,undefined);
  f.emit(overtook('q1'));assert.equal(f.last()?.otherWork,true);
  await f.c.resolveApproval('q1','allow-once',undefined,true);
  assert.deepEqual(f.answers,[['s1','q1',true,{altroLavoroVisto:true}]]);assert.equal(f.last(),null);
  f.emit(wants('q2',{rimandabile:true}));await f.until(()=>f.last()?.requestId==='q2','the second card');
  assert.deepEqual([f.last()?.postponable,f.last()?.otherWork],[true,undefined]);f.c.close();
});

test('live: a yes refused because TALOS worked past the card leaves it open, with the note; the second yes goes',async()=>{
  let fail=true;const f=await live({answer:async()=>{if(fail)throw refused();}});
  f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
  await assert.rejects(f.c.resolveApproval('q1','allow-once'),{code:'APPROVAL_WORLD_CHANGED'});
  assert.deepEqual([f.last()?.requestId,f.last()?.otherWork],['q1',true]);
  fail=false;await f.c.resolveApproval('q1','allow-once',undefined,true);
  assert.deepEqual(f.answers,[['s1','q1',true],['s1','q1',true,{altroLavoroVisto:true}]]);assert.equal(f.last(),null);f.c.close();
});

test('from history: a request still open comes back with its note; an answered one does not',async()=>{
  const f=await live({history:[{type:'RunStarted',threadId:'s1',runId:'r1'},wants('q0'),overtook('q0'),{type:'ApprovalResolved',requestId:'q0',approvato:true},wants('q1',{rimandabile:true}),overtook('q1')]});
  await f.until(()=>f.last()?.requestId==='q1','the open request');
  assert.deepEqual([f.last()?.otherWork,f.last()?.postponable],[true,true]);
  assert.ok(f.shown.every(card=>card?.requestId!=='q0'));f.c.close();
});

test('row 224: a late card carried into another conversation keeps its note and its two choices, and its yes goes back to the one that asked',async()=>{
  const f=await live({history:[{type:'RunStarted',threadId:'s1',runId:'r1'},wants('q1',{rimandabile:true}),overtook('q1')]});
  await f.until(()=>f.last()?.requestId==='q1','the open request');const drawn=f.shown.length;
  await f.c.resumeSession('s3');await tick(30);
  assert.equal(f.c.current(),'s3');assert.equal(f.shown.length,drawn,'the card was not taken away, nor drawn again');
  assert.deepEqual([f.last()?.sessionId,f.last()?.otherWork,cardChoices(f.last()).length],['s1',true,2]);
  await f.c.resolveApproval('q1','allow-once',undefined,true);
  assert.deepEqual(f.answers,[['s1','q1',true,{altroLavoroVisto:true}]]);assert.equal(f.last(),null);f.c.close();
});

test('row 224: back in the conversation that asked, the same card is there once',async()=>{
  const f=await live({history:[{type:'RunStarted',threadId:'s1',runId:'r1'},wants('q1',{rimandabile:true}),overtook('q1')]});
  await f.until(()=>f.last()?.requestId==='q1','the open request');
  await f.c.resumeSession('s3');await tick(30);await f.c.resumeSession('s1');await tick(30);
  assert.ok(f.shown.every(card=>card?.requestId==='q1'),'the card never left the screen');
  assert.deepEqual([f.last()?.sessionId,f.last()?.otherWork,f.last()?.postponable],['s1',true,true]);
  await f.c.resolveApproval('q1','allow-once',undefined,true);await tick(30);
  assert.equal(f.last(),null,'one answer closes it: no second copy underneath');assert.equal(f.answers.length,1);f.c.close();
});

test('a sub-agent\'s request takes the note too, and its yes goes to the sub-agent\'s session',async()=>{
  const f=await live();
  f.setRows([{sessionId:'s1',parentId:null,depth:0,outcome:'running'},{sessionId:'child',parentId:'s1',depth:1,delegatedTask:'run it'}]);
  await f.until(()=>f.listeners('child')>0,'the child is watched');
  f.emit(wants('k1'),'child');await f.until(()=>f.last()?.requestId==='k1','the child\'s card');
  assert.equal(f.last()?.otherWork,undefined);f.emit(overtook('k1'),'child');
  assert.deepEqual([f.last()?.otherWork,f.last()?.origin?.kind],[true,'agent']);
  await f.c.resolveApproval('k1','allow-once',undefined,true);
  assert.deepEqual(f.answers,[['child','k1',true,{altroLavoroVisto:true}]]);f.c.close();
});

/* ---- a permission that closes takes away its own card, and no other ---- */
const settled=(requestId:string)=>({type:'ApprovalResolved',requestId,approvato:true});
const child=[{sessionId:'s1',parentId:null,depth:0,outcome:'running'},{sessionId:'child',parentId:'s1',depth:1,delegatedTask:'run it'}];

test('closed: the card on the screen leaves only with its own request, and one that waited under it comes back once',()=>{
  const shown:Array<PendingTuiApproval|null>=[],world=createApprovalWorld(next=>shown.push(next)),ids=()=>shown.map(card=>card?.requestId??null);
  world.closed('nobody');assert.deepEqual(ids(),[],'no card, nothing to say');
  world.show(pending('q1',{postponable:true}));world.show(pending('q2'));world.closed('other');
  assert.deepEqual(ids(),['q1','q2'],'another request: the screen hears nothing');
  world.closed('q2');world.closed('q2');assert.deepEqual(ids(),['q1','q2','q1']);
  world.closed('q1');assert.deepEqual(ids(),['q1','q2','q1',null]);
  shown.length=0;world.show(pending('q3',{postponable:true}));world.show(pending('q4'));world.closed('q3');
  assert.deepEqual(ids(),['q3','q4'],'the one underneath closes: the one on top does not change');
  world.closed('q4');assert.deepEqual(ids(),['q3','q4',null],'and the closed one does not come back');
});

test('live: another request closes, the card that cannot wait stays, and its yes goes to its own conversation',async()=>{
  const f=await live();f.setRows(child);await f.until(()=>f.listeners('child')>0,'the child is watched');
  f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
  f.emit(settled('other'));f.emit(settled('k0'),'child');
  assert.deepEqual(f.shown.map(card=>card?.requestId),['q1'],'neither the same conversation nor a sub-agent takes it away');
  await f.c.resolveApproval('q1','allow-once');assert.deepEqual(f.answers,[['s1','q1',true]]);assert.deepEqual(f.shown.slice(1),[null]);f.c.close();
});

test('another conversation is opened: the permissions closed in its history leave the waiting card where it is',async()=>{
  const f=await live({elsewhere:[{type:'RunStarted',threadId:'s3',runId:'r3'},wants('old'),settled('old'),{type:'RunFinished',threadId:'s3',runId:'r3'}]});
  f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
  await f.c.resumeSession('s3');await tick(30);assert.equal(f.c.current(),'s3');
  assert.deepEqual(f.shown.map(card=>card?.requestId),['q1']);
  await f.c.resolveApproval('q1','allow-once');assert.deepEqual(f.answers,[['s1','q1',true]]);assert.equal(f.last(),null);f.c.close();
});

test('live: its own request closes, answered elsewhere: the card leaves, and the one that waited under it comes back',async()=>{
  const f=await live();f.setRows(child);await f.until(()=>f.listeners('child')>0,'the child is watched');
  f.emit(wants('q1',{rimandabile:true}));await f.until(()=>f.last()?.requestId==='q1','the first card');
  f.emit(wants('k1'),'child');await f.until(()=>f.last()?.requestId==='k1','the sub-agent\'s card');
  f.emit(settled('k1'),'child');assert.deepEqual(f.shown.map(card=>card?.requestId??null),['q1','k1','q1']);
  f.emit(settled('q1'));assert.equal(f.last(),null);assert.equal(f.shown.length,4);f.c.close();
});

test('live: a sub-agent\'s request a rule lets through shows no card, and takes none away',async()=>{
  const f=await live({rules:{allow:['Bash(git status)']}});f.setRows(child);await f.until(()=>f.listeners('child')>0,'the child is watched');
  f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
  f.emit({type:'ApprovalRequested',requestId:'k1',azione:{tipo:'comando',comando:'git status'}},'child');
  await f.until(()=>f.answers.length===1,'the rule answered');await tick(30);
  assert.deepEqual([f.answers[0]!.slice(0,3),f.shown.map(card=>card?.requestId)],[['child','k1',true],['q1']]);f.c.close();
});

test('live: a card that came while a yes was on its way stays when the yes arrives',async()=>{
  let arrive=()=>{};const f=await live({answer:()=>new Promise<void>(resolve=>{arrive=resolve;})});f.setRows(child);await f.until(()=>f.listeners('child')>0,'the child is watched');
  f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
  const yes=f.c.resolveApproval('q1','allow-once');await f.until(()=>f.answers.length===1,'the yes left');
  f.emit(wants('k1'),'child');await f.until(()=>f.last()?.requestId==='k1','the sub-agent\'s card');
  arrive();await yes;assert.deepEqual(f.shown.map(card=>card?.requestId),['q1','k1']);f.c.close();
});

test('an answer the kernel refuses because the request is already closed takes its own card away: no dead card is left',async()=>{
  const f=await live({answer:async()=>{throw Object.assign(new Error('closed'),{code:'APPROVAL_NOT_PENDING'});}});
  f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
  await assert.rejects(f.c.resolveApproval('q1','allow-once'),{code:'APPROVAL_NOT_PENDING'});
  assert.deepEqual(f.shown.map(card=>card?.requestId??null),['q1',null]);f.c.close();
});

/* ---- the real app ---- */
const has=(words:string)=>(s:Screen)=>flat(s.lines).includes(words);
async function app(t:any,{postponable=false,cols=100,rows=30,answer}:{postponable?:boolean;cols?:number;rows?:number;answer?:(n:number)=>Promise<void>}={}){
  let now=100_000;const calls:any[][]=[];
  const a=await mountApp({cols,rows,root:env.root,paths:env.paths,clock:()=>now,remote:fakeRemote(),runtimeExtra:{answerApproval:async(...args:any[])=>{calls.push(args);await answer?.(calls.length);}}});
  t.after(()=>a.unmount());
  a.emit('run.started',{runId:'r1'});
  a.emit('approval.required',{requestId:'q1',...(postponable?{postponable:true}:{}),action:{tool:'shell',command:'npm test',toolCallId:'t-q1'}});
  await a.waitFor('the card',s=>/npm test/u.test(s.text)&&/Allow once/iu.test(s.text));now+=1_000;await sleep(40);
  return{a,calls,later:async(ms=1_000)=>{now+=ms;await sleep(40);}};
}

test('the screen: the yes given on a card with the note says so',async t=>{
  const {a,calls,later}=await app(t);
  assert.ok(!has(NOTE)(await a.screen()));
  a.emit('approval.overtaken',{requestId:'q1'});await a.waitFor('the note',has(NOTE));
  a.press('1');await sleep(80);assert.equal(calls.length,0,'the note starts the grace of the keys again');
  await later();a.press('1');await a.waitFor('the card leaves',s=>!has(NOTE)(s));
  assert.deepEqual(calls,[['s1','q1',true,{altroLavoroVisto:true,confermatoDa:{tipo:'terminale'}}]]);
});

test('the screen: another permission closes, the card stays and its key answers at once',async t=>{
  const {a,calls}=await app(t);
  a.emit('approval.resolved',{requestId:'other',approved:true});await sleep(120);
  assert.match((await a.screen()).text,/Allow once/iu);
  a.press('1');await a.waitFor('the card leaves',s=>!/Allow once/iu.test(s.text));
  assert.deepEqual(calls,[['s1','q1',true,{confermatoDa:{tipo:'terminale'}}]]);
});

test('the screen: a refused yes brings the note, not an error; the second yes goes with it',async t=>{
  const {a,calls,later}=await app(t,{answer:async n=>{if(n===1)throw refused();}});
  a.press('1');const s=await a.waitFor('the note',has(NOTE));
  assert.ok(!/APPROVAL_WORLD_CHANGED|the world changed/u.test(s.text),s.text);
  await later();a.press('1');await a.waitFor('the card leaves',s=>!has(NOTE)(s));
  assert.deepEqual(calls,[['s1','q1',true,{confermatoDa:{tipo:'terminale'}}],['s1','q1',true,{altroLavoroVisto:true,confermatoDa:{tipo:'terminale'}}]]);
});

test('the screen: Ctrl+X sets a permission aside only when the kernel lets it wait',async t=>{
  const no=await app(t);assert.ok(!has('Ctrl+X')(await no.a.screen()));
  no.a.press('\x18');await sleep(120);assert.match((await no.a.screen()).text,/Allow once/iu,'it stays the card with its answers');assert.equal(no.calls.length,0);
  const yes=await app(t,{postponable:true});assert.ok(has(HINT)(await yes.a.screen()),(await yes.a.screen()).text);
  yes.a.press('\x18');await yes.a.waitFor('the card aside',s=>!/Allow once/iu.test(s.text)&&/npm test/u.test(s.text));
  yes.a.press('1');await sleep(120);assert.equal(yes.calls.length,0,'a key typed in the composer answers nothing');
  yes.a.press('\x18');await yes.a.waitFor('the card back',s=>/Allow once/iu.test(s.text));
  await yes.later();yes.a.press('1');for(let i=0;i<40&&!yes.calls.length;i++)await sleep(25);
  assert.deepEqual(yes.calls,[['s1','q1',true,{confermatoDa:{tipo:'terminale'}}]]);
});

/* ---- S5: the same permission asked again ---- */
const AGAIN='Asking again: TALOS kept working after the first request, so files may have changed.';
const repeats=(requestId='q1',richiestoDiNuovo:unknown=true)=>({type:'CUSTOM',name:'talos.permesso-aperto',value:{requestId,richiestoDiNuovo}});
const cardText=(card:PendingTuiApproval|null,columns=120,maxRows=24)=>flat(approvalCardRows(approvalDialogModel(card!,{expanded:false}),{columns,maxRows}).rows.map(row=>row.map(part=>part.text).join('')));

test('asked again: the kernel\'s sentence is read only in its own shape, and never as other work',()=>{
  assert.equal(kernelQueue.repeatedApprovalOf({requestId:'q1',richiestoDiNuovo:true}),'q1');
  assert.equal(overtakenApprovalOf({requestId:'q1',richiestoDiNuovo:true}),null);
  for(const raw of [null,undefined,'q1',{},{requestId:'q1'},{requestId:'q1',richiestoDiNuovo:'true'},{requestId:'q1',richiestoDiNuovo:false},{requestId:'q1',richiestoDiNuovo:1},{requestId:'',richiestoDiNuovo:true},{requestId:7,richiestoDiNuovo:true},{richiestoDiNuovo:true},{requestId:'q1',altroLavoro:true}])
    assert.equal(kernelQueue.repeatedApprovalOf(raw),null,JSON.stringify(raw));
});

test('asked again: whole or not at all, never past the rows, never counted as the other note, and never in its way',()=>{
  let whole=0,none=0;
  for(const columns of [120,80,40,24])for(let maxRows=4;maxRows<=24;maxRows++){
    const where=`${columns}x${maxRows}`,draw=(more:Partial<PendingTuiApproval>)=>{
      const {rows,fit}=approvalCardRows(approvalDialogModel(pending('q1',more),{expanded:false}),{columns,maxRows});
      assert.ok(rows.length<=maxRows,where);return{fit,text:flat(rows.map(row=>row.map(part=>part.text).join('')))};
    };
    const alone=draw({askedAgain:true});
    assert.notEqual(alone.fit.note,true,`${where}: this sentence is not the note a yes speaks of`);
    assert.equal(alone.text.includes('Asking'),alone.text.includes(AGAIN),`${where}\n${alone.text}`);
    if(alone.text.includes(AGAIN))whole++;else none++;
    const both=draw({askedAgain:true,otherWork:true}),other=draw({otherWork:true});
    assert.equal(both.fit.note,other.fit.note,`${where}: the other note keeps its place`);
    assert.equal(both.fit.note===true,both.text.includes(NOTE),where);
    if(both.text.includes(AGAIN))assert.ok(both.text.indexOf(AGAIN)<both.text.indexOf(NOTE),`${where}: this one first`);
  }
  assert.ok(whole>0&&none>0,`whole ${whole}, none ${none}`);
  const aside=flat(approvalAsideRows(pending('q1',{askedAgain:true,otherWork:true}),{columns:120,maxRows:12}).map(row=>row.map(part=>part.text).join('')));
  assert.ok(aside.includes(`${AGAIN} ${NOTE}`),aside);
});

test('asked again, live: only on its own card, once; the choices stay all and the yes says nothing more',async()=>{
  const f=await live();
  f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
  const before=f.shown.length,choices=cardChoices(f.last()!);
  for(const wrong of [false,'true',1,null])f.emit(repeats('q1',wrong));f.emit(repeats('q9'));f.emit({type:'CUSTOM',name:'talos.permesso-aperto',value:{richiestoDiNuovo:true}});
  assert.equal(f.shown.length,before,'nothing is shown again');
  f.emit(repeats());f.emit(repeats());
  assert.equal(f.shown.length,before+1,'shown again once');
  assert.deepEqual([f.last()?.askedAgain,f.last()?.otherWork,f.last()?.leftOpen],[true,undefined,undefined]);
  assert.deepEqual(cardChoices(f.last()!),choices);
  const text=cardText(f.last());assert.equal(text.split(AGAIN).length,2);assert.ok(!text.includes(NOTE));
  await f.c.resolveApproval('q1','allow-once');
  assert.deepEqual(f.answers,[['s1','q1',true]]);assert.equal(f.last(),null);
  const after=f.shown.length;f.emit(repeats());assert.equal(f.shown.length,after,'a closed card takes nothing');f.c.close();
});

test('asked again, then other work: both on the card, this one first, and the yes speaks only of the second',async()=>{
  for(const order of [[repeats(),overtook('q1')],[overtook('q1'),repeats()]]){
    const f=await live();f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
    for(const event of order)f.emit(event);
    assert.ok(cardText(f.last()).includes(`${AGAIN} ${NOTE}`));
    await f.c.resolveApproval('q1','allow-once',undefined,true);
    assert.deepEqual(f.answers,[['s1','q1',true,{altroLavoroVisto:true}]]);f.c.close();
  }
});

test('asked again, from history, for a sub-agent and after another conversation: the open card has it, an answered one does not',async()=>{
  const run={type:'RunStarted',threadId:'s1',runId:'r1'};
  const f=await live({history:[run,wants('q0'),repeats('q0'),{type:'ApprovalResolved',requestId:'q0',approvato:true},wants('q1'),repeats()]});
  await f.until(()=>f.last()?.requestId==='q1','the open request');
  assert.deepEqual([f.last()?.askedAgain,f.last()?.otherWork],[true,undefined]);assert.ok(f.shown.every(card=>card?.requestId!=='q0'));f.c.close();
  const g=await live();g.setRows(child);await g.until(()=>g.listeners('child')>0,'the child is watched');
  g.emit(wants('k1'),'child');await g.until(()=>g.last()?.requestId==='k1','the child\'s card');g.emit(repeats('k1'),'child');
  assert.equal(g.last()?.askedAgain,true);g.c.close();
  const shown:Array<PendingTuiApproval|null>=[],world=createApprovalWorld(next=>shown.push(next));
  world.show(pending('q1'));const late=world.lateness('q1');world.repeated('q1');world.repeated('q2');assert.equal(late(),false,'asked again is not late');
  world.reset();world.show(pending('q1'));assert.equal(shown.at(-1)?.askedAgain,true,'the card on the screen keeps it');
  world.show(pending('q2'));assert.equal(shown.at(-1)?.askedAgain,undefined,'the others do not');
});

test('the screen: asked again, the card says it, every choice stays, and its yes does not speak of other work',async t=>{
  const {a,calls,later}=await app(t);const before=await a.screen();
  a.emit('approval.repeated',{requestId:'q1'});await a.waitFor('the sentence',has(AGAIN));
  const now=await a.screen();assert.ok(!has(NOTE)(now));
  for(const row of before.lines.filter(line=>/^\W*\d\W/u.test(line)))assert.ok(flat(now.lines).includes(flat([row])),row);
  await later();a.press('1');await a.waitFor('the card leaves',s=>!has(AGAIN)(s));
  assert.deepEqual(calls,[['s1','q1',true,{confermatoDa:{tipo:'terminale'}}]]);
});
