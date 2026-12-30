/*
 * Row 316, the yes given late. A person's yes from the terminal's keys carries `confermatoDa: {tipo: 'terminale'}`; an automatic yes and a
 * no never do. A permission TALOS went on without (left open by a delivery, or worked past) offers «once» and «no» only, and no rule is
 * written from it, whatever key, click or race brought the answer. The other cards keep their choices. First the parts alone, then the
 * controller over the kernel's own events, then the real TuiApp over a fake host. The kernel's own checks of the mark are not here.
 */
import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {openQuestionsOf} from '../../src/runtime/kernel-queue.ts';
import {createSessionFacade} from '../../src/runtime/session-facade.ts';
import {createApprovalCoordinator} from '../../src/tui/approval.ts';
import * as worlds from '../../src/tui/approval-world.ts';
import * as dialog from '../../src/tui/overlays/approval-dialog.ts';
import {createTuiSessionController,type PendingTuiApproval} from '../../src/tui/session-controller.ts';
import {fakeRemote,mountApp,sleep,type Screen} from './consent-order-fixture.ts';
import {hermeticProfile} from './r1-layout-fixture.ts';

const env=hermeticProfile();after(()=>env.restore());
const NOTE='TALOS kept working after this request: files may have changed.';
const MARK={confermatoDa:{tipo:'terminale'}} as const;
const SEEN={altroLavoroVisto:true,...MARK} as const;
const tick=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
const failure=(code:string)=>Object.assign(new Error(code),{code});
const flat=(rows:readonly string[])=>rows.map(row=>row.replace(/[│╭╮╰╯─]/gu,' ').trim()).join(' ').replace(/\s+/gu,' ');
const pending=(action:Record<string,unknown>={tool:'Bash',command:'npm test'},more:Record<string,unknown>={})=>({requestId:'q1',sessionId:'s1',action,rawPayload:{},reason:'no rule matched',...more}) as unknown as PendingTuiApproval;
const cardChoices=(next:PendingTuiApproval)=>(dialog as any).cardChoices(next) as ReadonlyArray<dialog.ApprovalChoiceRow>;

/* ---- the parts alone ---- */
test('a delivery names the permissions it left open, in the kernel\'s words and in v2',()=>{
  assert.deepEqual(openQuestionsOf({carteAperte:[{requestId:'a1',tipo:'permesso'},{requestId:'q1',tipo:'domanda'},{tipo:'permesso'},{requestId:7,tipo:'permesso'}]}),{openQuestions:['q1'],openPermissions:['a1']});
  assert.deepEqual(openQuestionsOf({openPermissions:['a1','',null]}),{openPermissions:['a1']});
  assert.deepEqual(openQuestionsOf({carteAperte:[{requestId:'a1',tipo:'altro'}]}),{});
});

const CARDS:Array<[string,Record<string,unknown>]>=[
  ['a command',{tool:'Bash',command:'npm test'}],['an exact command',{tool:'Bash',command:'echo a > b',shellWrites:true}],
  ['a group of an outside tool',{tool:'Mcp',serverId:'x',operation:'y',noToThisTool:true,sameCalls:3}],['the root card of WSL',{tool:'Bash',command:'ls',wslRoot:true}],
  ['a child\'s card',{tool:'Bash',command:'ls',sessionOnly:true}],['a network folder',{tool:'Read',sensitive:'network',network:{scope:'session'}}],['a file',{tool:'Write',resource:'a.ts'}],
];
test('a card left open, or worked past, offers once and no; the same card before keeps every choice',()=>{
  for(const [name,action] of CARDS){
    assert.equal(cardChoices(pending(action)),dialog.approvalChoicesFor(action as any),name);
    assert.equal(cardChoices(pending(action,{postponable:true})),dialog.approvalChoicesFor(action as any),`${name}, it could wait but nobody left it`);
    for(const more of [{leftOpen:true},{otherWork:true},{leftOpen:true,otherWork:true}]){
      assert.deepEqual(cardChoices(pending(action,more)).map(row=>[row.action,row.digit,row.label]),[['approval-once','1','approval.choice.once'],['approval-deny-once','2','approval.choice.deny']],name);
      const model=dialog.approvalDialogModel(pending(action,more),{expanded:false,selected:3});
      assert.deepEqual([model.choices?.length,model.selected],[2,1],`${name}: what is drawn`);
    }
  }
  const research={tool:'TalosService',operation:'research_start',question:'What is X?'};
  assert.equal(cardChoices(pending(research)).length,3);
  assert.deepEqual(cardChoices(pending(research,{leftOpen:true})).map(row=>[row.action,row.label]),[['approval-once','approval.choice.startResearch'],['approval-deny-once','approval.choice.cancelResearch']]);
  /* the digits, the review and Enter answer nothing wider than what is offered */
  const choices=cardChoices(pending(undefined,{leftOpen:true}));
  for(const action of ['approval-always','approval-session','approval-deny-always','approval-deny-tool','approval-confirm','approval-once','approval-deny-once'])for(const expanded of [false,true])for(let selected=0;selected<5;selected++){
    const out=dialog.approvalKeyOutcome(action,{expanded,selected,escape:false,choices});
    assert.ok(out.kind==='ignore'||(out.kind==='answer'&&(out.choice==='allow-once'||out.choice==='deny-once')),`${action} ${selected}`);
  }
});

test('the choices that change start the grace of the keys again',()=>{
  const first=worlds.shownApproval(null,pending(),100);first.answered=true;
  const left=worlds.shownApproval(first,pending(undefined,{leftOpen:true}),900);
  assert.deepEqual([left.shownAt,left.answered],[900,false]);
  assert.equal(worlds.shownApproval(left,pending(undefined,{leftOpen:true}),950),left);
});

async function desk(action:Record<string,unknown>,{late=()=>false,answer}:{late?:()=>boolean;answer?:(n:number)=>Promise<void>}={}){
  const sent:any[][]=[],engine:any[]=[],log:string[]=[];
  const c=createApprovalCoordinator({engine:{decide:async()=>({kind:'ask',requestId:'e',action,reason:'r'}),resolve:async(...a:any[])=>{engine.push(a);}} as any,
    answer:async(...a:any[])=>{sent.push(a);await answer?.(sent.length);},interactive:true,mode:'default',onDecided:(d:any)=>log.push(d.choice),lateness:()=>late} as any);
  await c.request('s1','q1',action as any);return{c:c as any,sent,engine,log};
}

test('the person\'s mark goes with a yes, beside its scope and the note; never with a no, never by itself',async()=>{
  const cases:Array<[Record<string,unknown>,string,any,boolean,any[]]>=[
    [{tool:'Bash'},'allow-once',undefined,false,['s1','q1',true,MARK]],[{tool:'Bash'},'allow-session',undefined,false,['s1','q1',true,MARK]],
    [{tool:'Bash'},'allow-always',undefined,false,['s1','q1',true,MARK]],[{tool:'Bash'},'allow-once',undefined,true,['s1','q1',true,SEEN]],
    [{tool:'x',sameCalls:3},'allow-calls',undefined,false,['s1','q1',true,{ambito:'risposta',...MARK}]],
    [{tool:'Bash',shellWrites:true},'allow-command',undefined,false,['s1','q1',true,{ambito:'comando',...MARK}]],
    [{tool:'Bash',wslRoot:true},'allow-once',undefined,false,['s1','q1',true,{ambito:'volta',...MARK}]],
    [{tool:'x'},'allow-once',{domandaModificata:'Y?'},false,['s1','q1',true,{domandaModificata:'Y?',...MARK}]],
    [{tool:'Bash'},'deny-once',undefined,true,['s1','q1',false]],[{tool:'Bash'},'deny-always',undefined,false,['s1','q1',false]],
    [{tool:'x',noToThisTool:true},'deny-tool',undefined,false,['s1','q1',false,{ambito:'strumento'}]],
  ];
  for(const [action,choice,extra,seen,expected] of cases){const d=await desk(action);await d.c.resolve('q1',choice,extra,seen,MARK);assert.deepEqual(d.sent,[expected],choice);}
  const bare=await desk({tool:'Bash'});await bare.c.resolve('q1','allow-once');assert.deepEqual(bare.sent,[['s1','q1',true]],'a yes nobody pressed says nothing');
});

test('a wide yes on a late card is not sent and grants nothing; the card still takes once or no',async()=>{
  const wide:Array<[string,any]>=[['allow-session',undefined],['allow-always',undefined],['allow-calls',undefined],['allow-command',undefined],['allow-once',{domandaModificata:'Y?'}]];
  for(const [choice,extra] of wide){
    const d=await desk({tool:'Bash',shellWrites:true,sameCalls:3},{late:()=>true});
    assert.equal(await d.c.resolve('q1',choice,extra,false,MARK),null,choice);assert.deepEqual([d.sent,d.engine,d.log],[[],[],[]],choice);
    assert.equal(await d.c.resolve('q1','allow-once',undefined,false,MARK),'allow-once');
    assert.deepEqual([d.sent,d.engine],[[['s1','q1',true,MARK]],[['e','allow-once']]]);
  }
  for(const choice of ['deny-once','deny-always','deny-tool']){
    const d=await desk({tool:'x',noToThisTool:true},{late:()=>true});assert.equal(await d.c.resolve('q1',choice,undefined,false,MARK),'deny-once');
    assert.deepEqual([d.sent,d.engine],[[['s1','q1',false]],[['e','deny-once']]],`${choice}: a plain no, no rule`);
  }
});

test('the card turns late while a wide yes is on its way: it counts once; refused, the card stays',async()=>{
  for(const choice of ['allow-session','allow-always']){
    let late=false;const d=await desk({tool:'Bash'},{late:()=>late,answer:async()=>{late=true;}});
    assert.equal(await d.c.resolve('q1',choice,undefined,false,MARK),'allow-once');
    assert.deepEqual([d.engine,d.log],[[['e','allow-once']],['allow-once']],choice);
  }
  let late=false;const d=await desk({tool:'Bash',shellWrites:true},{late:()=>late,answer:async n=>{late=true;if(n===1)throw failure('APPROVAL_ANSWER_FORBIDDEN');}});
  assert.equal(await d.c.resolve('q1','allow-command',undefined,false,MARK),null);assert.deepEqual(d.engine,[]);
  assert.equal(await d.c.resolve('q1','allow-once',undefined,false,MARK),'allow-once');assert.deepEqual(d.sent.at(-1),['s1','q1',true,MARK]);
  /* a narrow yes the kernel refuses says why, and the card is still there to say no */
  const no=await desk({tool:'Bash'},{late:()=>true,answer:async n=>{if(n===1)throw failure('APPROVAL_ANSWER_FORBIDDEN');}});
  await assert.rejects(no.c.resolve('q1','allow-once',undefined,false,MARK),{code:'APPROVAL_ANSWER_FORBIDDEN'});assert.deepEqual(no.engine,[]);
  assert.equal(await no.c.resolve('q1','deny-once'),'deny-once');
});

test('the facade adds no mark of its own: it hands over what it was given',async()=>{
  const calls:any[][]=[];const registry:any={ripristina:async()=>({}),iscriviti:()=>()=>{},ferma:()=>true,rispondiApprovazione:(...a:any[])=>{calls.push(a);return{};}};
  const runtime=createSessionFacade(registry,{model:'m'});
  await runtime.answerApproval('s1','q1',true);await runtime.answerApproval('s1','q2',true,{motivo:'regola'});await runtime.answerApproval('s1','q3',true,MARK as any);
  assert.deepEqual(calls,[['s1','q1',true],['s1','q2',true,{motivo:'regola'}],['s1','q3',true,MARK]]);
});

/* ---- the controller, over the kernel's own events ---- */
const wants=(requestId:string,more={})=>({type:'ApprovalRequested',requestId,rimandabile:true,azione:{tipo:'comando',comando:'npm test'},...more});
const delivered=(...open:string[])=>({type:'QueuedMessageDelivered',codaId:'c1',testo:'wait',carteAperte:open.map(requestId=>({requestId,tipo:'permesso'}))});
const overtook=(requestId:string)=>({type:'CUSTOM',name:'talos.permesso-aperto',value:{requestId,altroLavoro:true}});
async function live({history=[],allow=[],answer,saves=false}:{history?:any[];allow?:string[];answer?:(id:string)=>Promise<void>;/* «always» can write its rule */saves?:boolean}={}){
  const sinks=new Map<string,Set<(e:any)=>void>>(),answers:any[][]=[],shown:Array<PendingTuiApproval|null>=[];let rows:any[]=[{sessionId:'s1',parentId:null,depth:0,outcome:'running'}];
  const runtime:any={restore:async()=>({restored:1,total:1}),listSessions:async()=>rows,export:()=>({eventi:[]}),start:async()=>'s1',resume:async(id:string)=>id,
    subscribe(id:string,sink:(e:any)=>void){if(id==='s1')for(const e of history)sink(e);const set=sinks.get(id)??new Set();set.add(sink);sinks.set(id,set);return()=>set.delete(sink);},
    answerApproval:async(...a:any[])=>{answers.push(a);await answer?.(a[1]);},cancel:async()=>{},close:async()=>{}};
  const c:any=createTuiSessionController({runtime,projectRoot:env.root,...(saves?{paths:env.paths}:{}),model:'m',mode:'default',rules:{allow,ask:[],deny:[]},onEvent:()=>{},onApproval:(next:PendingTuiApproval|null)=>shown.push(next)} as any);
  const emit=(e:any,id='s1')=>{for(const sink of sinks.get(id)??[])sink(e);};
  if(history.length)await c.initialize({resume:'s1'});else{await c.initialize({initialPrompt:'GO'});emit({type:'RunStarted',threadId:'s1',runId:'r1'});}
  await tick(20);
  const until=async(check:()=>boolean,label:string)=>{for(let i=0;i<120&&!check();i++)await tick(25);assert.ok(check(),label);};
  return{c,answers,shown,emit,until,last:()=>shown.at(-1) as any??null,setRows:(next:any[])=>{rows=next;},listeners:(id:string)=>sinks.get(id)?.size??0};
}

test('live: an automatic yes says its reason and never the person\'s mark',async()=>{
  const f=await live({allow:['Bash(npm test)']});f.emit(wants('q1'));await f.until(()=>f.answers.length===1,'the rule answers');
  assert.deepEqual(f.answers,[['s1','q1',true,{motivo:'regola'}]]);f.c.close();
});

test('live: a delivery that left the card open narrows it, without the note; a wide yes stays here',async()=>{
  const f=await live();f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
  f.emit(delivered());assert.equal(f.last()?.leftOpen,undefined,'left to its place');
  f.emit(delivered('other','q1'));assert.deepEqual([f.last()?.requestId,f.last()?.leftOpen,f.last()?.otherWork],['q1',true,undefined]);
  for(const choice of ['allow-session','allow-always','allow-calls','allow-command'])assert.equal(await f.c.resolveApproval('q1',choice,undefined,false,MARK),null);
  assert.deepEqual([f.answers,f.last()?.requestId],[[],'q1'],'nothing went, the card is there');
  assert.equal(await f.c.resolveApproval('q1','allow-once',undefined,false,MARK),'allow-once');
  assert.deepEqual([f.answers,f.last()],[[['s1','q1',true,MARK]],null]);f.c.close();
});

for(const choice of ['allow-session','allow-always'])test(`live: ${choice} on its way when the card turns late writes no rule: the next one is asked`,async()=>{
  const control=await live({saves:true});control.emit(wants('q1'));await control.until(()=>control.last()?.requestId==='q1','the card');await control.c.resolveApproval('q1',choice);
  control.emit(wants('q2'));await control.until(()=>control.answers.length===2,'an ordinary card keeps its rule');control.c.close();
  for(const late of [delivered('q1'),overtook('q1')]){
    const f=await live({saves:true,answer:async id=>{if(id==='q1'){f.emit(late);f.emit({type:'ApprovalResolved',requestId:'q1',approvato:true});await tick(5);}}});
    f.emit(wants('q1'));await f.until(()=>f.last()?.requestId==='q1','the card');
    assert.equal(await f.c.resolveApproval('q1',choice,undefined,false,MARK),'allow-once');
    f.emit(wants('q2'));await f.until(()=>f.last()?.requestId==='q2','the same command is asked again');assert.equal(f.answers.length,1);
    assert.equal(f.last()?.leftOpen,undefined,'another request is not late');f.c.close();
  }
});

test('from history and for a sub-agent, a permission left open is narrowed too',async()=>{
  const h=await live({history:[{type:'RunStarted',threadId:'s1',runId:'r1'},wants('q1'),delivered('q1')]});
  await h.until(()=>h.last()?.requestId==='q1','the open request');assert.equal(h.last()?.leftOpen,true);h.c.close();
  const f=await live();f.setRows([{sessionId:'s1',parentId:null,depth:0,outcome:'running'},{sessionId:'child',parentId:'s1',depth:1,delegatedTask:'run it'}]);
  await f.until(()=>f.listeners('child')>0,'the child is watched');
  f.emit(wants('k1'),'child');await f.until(()=>f.last()?.requestId==='k1','the child\'s card');f.emit(delivered('k1'),'child');
  assert.deepEqual([f.last()?.leftOpen,f.last()?.origin?.kind],[true,'agent']);
  assert.equal(await f.c.resolveApproval('k1','allow-session',undefined,false,MARK),null);assert.deepEqual(f.answers,[]);f.c.close();
});

/* ---- the real app ---- */
const has=(words:string)=>(s:Screen)=>flat(s.lines).includes(words);
async function app(t:any,{action={tool:'shell',command:'npm test',toolCallId:'t-q1'},answer}:{action?:Record<string,unknown>;answer?:(n:number)=>Promise<void>}={}){
  let now=100_000;const calls:any[][]=[];
  let pointer:any=null;const mouseSelection={subscribe:()=>()=>{},key(){},active:()=>false,copyAgain:async()=>false,onClick(handler:any){pointer=handler;}};
  const a=await mountApp({cols:100,rows:30,root:env.root,paths:env.paths,clock:()=>now,remote:fakeRemote(),props:{mouseSelection},runtimeExtra:{answerApproval:async(...args:any[])=>{calls.push(args);await answer?.(calls.length);}}});
  t.after(()=>a.unmount());a.emit('run.started',{runId:'r1'});a.emit('approval.required',{requestId:'q1',postponable:true,action});
  await a.waitFor('the card',s=>/\[1\]/u.test(s.text));now+=1_000;await sleep(40);
  const left=async()=>{a.emit('queue.delivered',{id:'c1',text:'wait',images:0,origin:'person',openPermissions:['q1']});await a.waitFor('two choices',s=>!/\[3\]|\[e\]/u.test(s.text)&&/\[2\]/u.test(s.text));};
  const sent=async(n:number)=>{for(let i=0;i<60&&calls.length<n;i++)await sleep(25);await sleep(60);assert.equal(calls.length,n);};
  const click=async(label:RegExp)=>{const {lines}=await a.screen();const row=lines.findIndex(line=>label.test(line)),target=pointer.target({row,col:lines[row]!.search(label)+2});assert.ok(target,'premise: the choice takes the click');pointer.run(target);};
  return{a,calls,left,sent,click,later:async(ms=1_000)=>{now+=ms;await sleep(40);}};
}

test('the screen: a key or a click for yes carries the mark, a no does not; the ordinary card keeps its four choices',async t=>{
  const key=await app(t);const s=(await key.a.screen()).text;for(const digit of [1,2,3,4])assert.ok(s.includes(`[${digit}]`),s);
  key.a.press('1');await key.sent(1);assert.deepEqual(key.calls,[['s1','q1',true,MARK]]);
  const session=await app(t);session.a.press('2');await session.sent(1);assert.deepEqual(session.calls,[['s1','q1',true,MARK]]);
  const no=await app(t);no.a.press('4');await no.sent(1);assert.deepEqual(no.calls,[['s1','q1',false]]);
  const mouse=await app(t);await mouse.click(/\[1\]/u);await mouse.sent(1);assert.deepEqual(mouse.calls,[['s1','q1',true,MARK]]);
});

test('the screen: left open, the card has once and no; the keys of the wide choices do nothing',async t=>{
  const f=await app(t);await f.left();const s=await f.a.screen();
  assert.match(s.text,/\[1\] Allow once/u);assert.match(s.text,/\[2\] Deny/u);assert.ok(!/for this session|Always/u.test(s.text),s.text);assert.ok(!has(NOTE)(s),'nothing was done yet: no note');
  f.a.press('2');await sleep(80);assert.equal(f.calls.length,0,'the choices changed under the finger: the grace starts again');
  await f.later();for(const key of ['3','5','6','7','e']){f.a.press(key);await sleep(30);}
  assert.equal(f.calls.length,0);f.a.press('1');await f.sent(1);assert.deepEqual(f.calls,[['s1','q1',true,MARK]]);
});

test('the screen: a session yes refused because TALOS worked past the card comes back with two choices',async t=>{
  const f=await app(t,{answer:async n=>{if(n===1)throw failure('APPROVAL_WORLD_CHANGED');}});
  f.a.press('2');const s=await f.a.waitFor('the note',has(NOTE));assert.ok(!/\[3\]/u.test(s.text),s.text);
  await f.later();f.a.press('1');await f.sent(2);assert.deepEqual(f.calls.at(-1),['s1','q1',true,SEEN]);
});

test('the screen: a yes the kernel forbids on a late card leaves the card to answer',async t=>{
  const f=await app(t,{answer:async n=>{if(n===1)throw failure('APPROVAL_ANSWER_FORBIDDEN');}});await f.left();await f.later();
  f.a.press('1');await f.sent(1);assert.match((await f.a.screen()).text,/\[2\] Deny/u);
  f.a.press('2');await f.sent(2);assert.deepEqual(f.calls.at(-1),['s1','q1',false]);
});

test('the screen: the field of the research card closes when the card is left open, and nothing edited goes',async t=>{
  const f=await app(t,{action:{tool:'research_start',question:'What is X?'}});
  f.a.press('e');await f.a.waitFor('the field',s=>/enter start/iu.test(s.text));f.a.press('!');await sleep(40);
  await f.left();assert.ok(!/enter start/iu.test((await f.a.screen()).text));await f.later();
  f.a.press('e');await sleep(60);assert.ok(!/enter start/iu.test((await f.a.screen()).text));
  f.a.press('1');await f.sent(1);assert.deepEqual(f.calls,[['s1','q1',true,MARK]]);
});
