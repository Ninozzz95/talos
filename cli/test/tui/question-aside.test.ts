/*
 * Row 316, T6 (owner 24/12): with a question on the screen Ctrl+X hands the keys to the composer. The card stays drawn above it,
 * Ctrl+X takes it back with every choice and note as they were, and a message TALOS reads meanwhile does not close it.
 * The key and the drawing alone, the controller over the kernel's own events, then the real TuiApp.
 */
import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {openQuestionsOf} from '../../src/runtime/kernel-queue.ts';
import {splitInputChunk} from '../../src/tui/keybindings.ts';
import {asideNote,createQuestionDesk,isAsideKey} from '../../src/tui/question-aside.ts';
import {cardKeyOf,cardKeysOf,openQuestionCard,questionCardKey,questionCardTick,type CardQuestion,type QuestionCardState} from '../../src/tui/question-card.ts';
import {fitCardRows} from '../../src/tui/card-fit.ts';
import {questionCardRows,type CardRow} from '../../src/tui/question-card-rows.ts';
import {createTuiSessionController,type PendingTuiQuestion} from '../../src/tui/session-controller.ts';
import {displayWidth} from '../../src/tui/text-width.ts';
import {composerLine,fakeRemote,mountApp,sleep,type Screen} from './consent-order-fixture.ts';
import {hermeticProfile} from './r1-layout-fixture.ts';

const env=hermeticProfile();after(()=>env.restore());
const HINT='Ctrl+X: write a message, answer later';
const READ='TALOS read your message. You can still answer the question.';
const FIRST='Answer the question first: TALOS reads the message as soon as the current step ends.';
const QUESTIONS:CardQuestion[]=[
  {id:'way',question:'Which way should the import go?',why:'The two roads touch different files, so it is better to know now.',multiSelect:true,options:[{label:'Rewrite',description:'cleaner, slower'},{label:'Patch',description:'quick'}]},
  {id:'when',question:'When should it run?',options:[{label:'Now',description:'at once'},{label:'Tonight',description:'after six'}]}];
const Q=(id:string,question=`Question ${id}?`):CardQuestion[]=>[{id,question,options:[{label:'Yes',description:'a'},{label:'No',description:'b'}]}];
const card=(questions=QUESTIONS,requestId='q1',timeoutMs:number|null=300_000)=>openQuestionCard({requestId,questions,now:0,timeoutMs});
const line=(row:CardRow)=>row.map(s=>s.text).join('');
/* what the person reads: the rows without the frame, joined as one text */
const words=(rows:readonly string[])=>rows.map(r=>r.replace(/^│/u,'').trim()).join(' ').replace(/\s+/gu,' ');
const type=(state:QuestionCardState,...names:string[])=>names.reduce((s,name)=>questionCardKey(s,name.length===1?{name,text:name}:{name}).state,state);

test('Ctrl+X is one key however the terminal writes it',()=>{
  for(const [ch,key] of [['x',{ctrl:true}],['X',{ctrl:true}],['\x18',{}]] as const){
    assert.equal(isAsideKey(ch,key),true,JSON.stringify([ch,key]));
    assert.deepEqual(cardKeyOf(ch,key),{name:'x',ctrl:true});
  }
  assert.equal(isAsideKey('x',{}),false);assert.equal(isAsideKey('x',{ctrl:true,meta:true}),false);
  assert.deepEqual(cardKeysOf('a\x18b',{}),[{name:'a',text:'a'},{name:'x',ctrl:true},{name:'b',text:'b'}]);
  /* glued to other keys it is still the key, and the text around it keeps its order */
  assert.deepEqual(splitInputChunk('\x18wait',{}),[{ch:'x',key:{ctrl:true}},{ch:'wait',key:{}}]);
  assert.deepEqual(splitInputChunk('keep\x18wait\r',{}),[{ch:'keep',key:{}},{ch:'x',key:{ctrl:true}},{ch:'wait',key:{}},{ch:'\r',key:{return:true}}]);
  assert.deepEqual(splitInputChunk('\x18\x18',{}),[{ch:'x',key:{ctrl:true}},{ch:'x',key:{ctrl:true}}]);
  /* a card that knows no Ctrl+X is not touched by it: the question's own steps leave everything as it was */
  const before=type(card(),'down');assert.deepEqual(questionCardKey(before,{name:'x',ctrl:true}),{state:before,outcome:{kind:'none'}});
  const noting=type(card(),'tab','h');assert.deepEqual(questionCardKey(noting,{name:'x',ctrl:true}).state,noting);
});

for(const width of [80,40])test(`the card says how to write a message at ${width} columns, and no row is cut`,()=>{
  const review=type(card(Q('one')),'1');assert.equal(review.review,true);
  for(const state of [card(),type(card(),'tab','h','i'),review]){
    const rows=questionCardRows(state,width,0,{aside:false}).map(line);
    assert.ok(words(rows).includes(HINT),rows.join('\n'));
    for(const row of rows)assert.ok(displayWidth(row)<=width,row);
  }
  const open=questionCardRows(card(),width,0,{aside:false}).map(line);
  for(const text of ['TALOS asks · 1 of 2 · 2 unanswered · closes in 5m 00s','ctrl+] skip · esc cancel',QUESTIONS[0]!.why!])assert.ok(words(open).includes(text),`${text}\n${open.join('\n')}`);
  /* set aside: the sentence and the card's keys leave, the way back stays */
  const aside=questionCardRows({...card(),deferred:true},width,0,{aside:true,note:READ}).map(line);
  assert.ok(words(aside).includes(READ));assert.ok(words(aside).includes('ctrl+x ↑'));
  assert.ok(!words(aside).includes(HINT)&&!words(aside).includes('esc cancel'),aside.join('\n'));
  assert.ok(words(aside).includes('Which way should the import go?')&&words(aside).includes('Rewrite')&&words(aside).includes('Patch'));
  /* no caret in a card that does not have the keys */
  assert.ok(!questionCardRows(type(card(),'tab','h'),width,0,{aside:true}).map(line).join('').includes('▍'));
  /* a short window keeps the way out and the way back */
  assert.ok(words(fitCardRows(questionCardRows(card(),width,0,{aside:false}),10).map(line)).includes(HINT));
  assert.ok(words(fitCardRows(questionCardRows(card(),width,0,{aside:true}),7).map(line)).includes('ctrl+x ↑'));
});

test('the desk keeps each card as the person left it',()=>{
  const desk=createQuestionDesk();const make=(id:string)=>()=>card(Q(id),id);
  const one=type(desk.show({requestId:'q1'},null,0,make('q1')),'down','tab','h');
  desk.put(one);assert.equal(desk.aside(one),true);
  /* another question takes the place: the first waits with its time standing still */
  const two=desk.show({requestId:'q2'},one,60_000,make('q2'));
  assert.equal(two.requestId,'q2');assert.equal(desk.aside(two),false);
  const back=desk.show({requestId:'q1'},two,200_000,()=>{throw new Error('opened again');});
  assert.deepEqual([back.sel,back.editing,back.deadline],[one.sel,one.editing,200_000+240_000]);assert.equal(desk.aside(back),true);
  desk.take('q1');assert.equal(desk.aside(back),false);
  /* read by TALOS: open with no clock, the choices intact */
  const read=desk.show({requestId:'q1',deferred:true},back,0,make('q1'));
  assert.deepEqual([read.deadline,read.deferred,read.sel],[null,true,one.sel]);assert.deepEqual(questionCardTick(read,1e12),{kind:'none'});
  assert.equal(asideNote(read,undefined),READ);assert.equal(asideNote(back,undefined),undefined);
  for(const wait of ['mcp','computer-use'] as const)assert.equal(asideNote(back,wait),FIRST);
  assert.equal(asideNote(back,'subscription'),undefined);
  desk.put(read);desk.clear();assert.equal(desk.aside(read),false);
});

test('a delivery names its open questions, and the permission cards beside them under their own name',()=>{
  assert.deepEqual(openQuestionsOf({carteAperte:[{requestId:'a1',tipo:'permesso'},{requestId:'q1',tipo:'domanda'},{tipo:'domanda'},null]}),{openQuestions:['q1'],openPermissions:['a1']});
  assert.deepEqual(openQuestionsOf({carteAperte:[{requestId:'a1',tipo:'permesso'}]}),{openPermissions:['a1']});
});

/* ---- the controller, over the kernel's own events ---- */
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const asked=(requestId:string)=>({type:'UserQuestionRequested',requestId,questions:Q(requestId),toolCallId:`call_${requestId}`});
const delivered=(id:string,...open:string[])=>({type:'QueuedMessageDelivered',codaId:id,testo:'wait',...(open.length?{carteAperte:open.map(requestId=>({requestId,tipo:'domanda'}))}:{})});
const finished={type:'RunFinished',threadId:'s1',runId:'r1',outcome:{type:'success'},result:{}};
async function live({history=[],outcome='running',answer}:{history?:any[];outcome?:string;answer?:()=>Promise<void>}={}){
  const sinks=new Map<string,(e:any)=>void>();const answers:any[]=[],shown:Array<PendingTuiQuestion|null>=[];
  const runtime:any={restore:async()=>({restored:1,total:1}),listSessions:async()=>[{sessionId:'s1',outcome},{sessionId:'s2',outcome:'completed'}],export:()=>({eventi:[]}),
    start:async()=>'s1',resume:async(id:string)=>id,subscribe(id:string,sink:(e:any)=>void){sinks.set(id,sink);if(id==='s1')for(const e of history)sink(e);return()=>sinks.delete(id);},
    answerApproval:async()=>{},answerQuestion:async(...a:any[])=>{await answer?.();answers.push(a);},cancel:async()=>{},close:async()=>{}};
  const c=createTuiSessionController({runtime,projectRoot:process.cwd(),model:'m',mode:'default',rules:{allow:[],ask:[],deny:[]},onEvent:()=>{},onQuestion:(q:PendingTuiQuestion|null)=>shown.push(q)} as any);
  if(history.length)await c.initialize({resume:'s1'});
  else{await c.initialize({initialPrompt:'GO'});sinks.get('s1')!({type:'RunStarted',threadId:'s1',runId:'r1'});}
  await tick(20);
  return{c,answers,shown,last:()=>shown.at(-1)??null,emit:(e:any)=>sinks.get('s1')?.(e)};
}

test('a message TALOS reads leaves the question open past the end of the turn; its answer goes once',async()=>{
  const f=await live();
  f.emit(asked('q1'));assert.equal(f.last()?.deferred,undefined);
  f.emit(delivered('m1','q1'));
  assert.deepEqual([f.last()?.requestId,f.last()?.deferred],['q1',true]);
  const calls=f.shown.length;f.emit(finished);
  assert.equal(f.shown.length,calls,'the end of the turn took the question away');
  await f.c.answerQuestion('q1',{status:'answered',answers:{q1:'Yes'}});
  assert.deepEqual(f.answers,[['s1','q1',{status:'answered',answers:{q1:'Yes'}}]]);assert.equal(f.last(),null);
  await assert.rejects(f.c.answerQuestion('q1',{status:'answered',answers:{q1:'Yes'}}),{code:'QUESTION_NOT_OPEN'});
  assert.equal(f.answers.length,1);f.c.close();
});

test('only the questions the kernel names stay: another one ends with its turn, Stop and the kernel close them all',async()=>{
  let f=await live();f.emit(asked('q1'));f.emit(delivered('m1'));assert.equal(f.last()?.deferred,undefined,'nobody said it stays');
  f.emit(finished);assert.equal(f.last(),null);f.c.close();
  f=await live();f.emit(asked('q1'));f.emit(delivered('m1','q1'));const stop=f.c.interrupt();await tick(20);f.emit({type:'RunError',message:'stopped',code:'fermato'});await stop;assert.equal(f.last(),null,'Stop left the card');f.c.close();
  f=await live();f.emit(asked('q1'));f.emit(delivered('m1','q1'));f.emit({type:'UserQuestionResolved',requestId:'q1',status:'cancelled',da:'sistema'});assert.equal(f.last(),null);f.c.close();
});

test('two questions: the oldest is shown, the other after it, none is lost',async()=>{
  const f=await live();f.emit(asked('q1'));f.emit(delivered('m1','q1'));f.emit(asked('q2'));
  assert.equal(f.last()?.requestId,'q1');
  f.emit(delivered('m2','q1','q2'));f.emit(finished);assert.equal(f.last()?.requestId,'q1');
  await f.c.answerQuestion('q1',{status:'answered',answers:{q1:'Yes'}});
  assert.deepEqual([f.last()?.requestId,f.last()?.deferred],['q2',true]);f.c.close();
});

test('another chat takes the question off; the chat opened again finds it, and one the kernel no longer has goes away',async()=>{
  const history=[{type:'RunStarted',threadId:'s1',runId:'r1'},asked('q1'),asked('q2'),delivered('m1','q1'),finished];
  const f=await live({history,outcome:'completed',answer:async()=>{throw Object.assign(new Error('QUESTION_NOT_PENDING'),{code:'QUESTION_NOT_PENDING'});}});
  assert.deepEqual([f.last()?.requestId,f.last()?.deferred],['q1',true],'only the one that was left open comes back');
  await assert.rejects(f.c.answerQuestion('q1',{status:'cancelled'}),{code:'QUESTION_NOT_PENDING'});assert.equal(f.last(),null,'a card nobody can answer stayed');
  f.c.close();
  const g=await live({history,outcome:'completed'});assert.equal(g.last()?.requestId,'q1');await g.c.resumeSession('s2');assert.equal(g.last(),null);g.c.close();
  const done=await live({history:[...history,{type:'UserQuestionResolved',requestId:'q1',status:'answered',answers:{q1:'Yes'},da:'persona'}],outcome:'completed'});assert.equal(done.last(),null);done.c.close();
});

/* ---- the real screen ---- */
const boxed=(s:Screen)=>words(s.lines);
async function screen(t:any,{cols=80,rows=24,questions=QUESTIONS}:{cols?:number;rows?:number;questions?:CardQuestion[]}={}){
  let now=100_000;const queued:string[]=[],answers:any[]=[];
  const app=await mountApp({cols,rows,root:env.root,paths:env.paths,clock:()=>now,remote:fakeRemote(),runtimeExtra:{
    queueMessage:async(_id:string,text:string)=>{queued.push(text);return{items:[{id:`m${queued.length}`,text,images:0,origin:'person'}],paused:false};},
    answerQuestion:async(...a:any[])=>{answers.push(a);}}});
  t.after(()=>app.unmount());
  app.emit('run.started',{runId:'r1'});app.emit('question.required',{requestId:'q1',questions,toolCallId:'c1'});
  await app.waitFor('the card',s=>/TALOS asks/u.test(s.text));now+=1_000;await sleep(40);
  return{app,queued,answers,later:(ms:number)=>{now+=ms;}};
}
const typed=(text:string)=>(s:Screen)=>composerLine(s).includes(`│ › ${text}`);

for(const cols of [80,40])test(`the screen at ${cols} columns: aside, a message, back, with choices, note and draft intact`,async t=>{
  const {app,queued,answers}=await screen(t,{cols});
  await app.waitFor('the sentence',s=>boxed(s).includes(HINT));
  app.press('\x1b[B');await sleep(40);app.press(' ');await sleep(40);app.press('\tkeep it');
  await app.waitFor('the note',s=>/note: keep it/u.test(s.text));
  /* the byte and the text after it in one chunk: the card keeps nothing of them */
  app.press('\x18wait a moment');
  const aside=await app.waitFor('the composer under the card',typed('wait a moment'));
  assert.match(aside.text,/TALOS asks/u);assert.match(aside.text,/\[x\] Patch/u);assert.ok(boxed(aside).includes('ctrl+x ↑'),aside.text);
  assert.ok(aside.lines.findIndex(l=>/TALOS asks/u.test(l))<aside.lines.findIndex(l=>/^│ ›/u.test(l)));
  app.press('\x18');
  await app.waitFor('the card again',s=>boxed(s).includes(HINT)&&/note: keep it▍/u.test(s.text)&&/\[x\] Patch/u.test(s.text));
  app.press('!');await app.waitFor('the note goes on',s=>/keep it!▍/u.test(s.text));
  app.press('\x18');await app.waitFor('the draft',typed('wait a moment'));
  app.press('\r');for(let i=0;i<80&&!queued.length;i++)await sleep(25);
  assert.deepEqual(queued,['wait a moment']);assert.deepEqual(answers,[]);
});

test('read by TALOS and the turn over, the card is still there and its answer goes once',async t=>{
  const {app,answers,later}=await screen(t,{questions:Q('one')});
  app.press('\x18');await app.waitFor('aside',s=>boxed(s).includes('ctrl+x ↑'));
  app.emit('queue.delivered',{id:'m1',origin:'person',text:'wait a moment',images:0,openQuestions:['q1']});
  const read=await app.waitFor('the page\'s words',s=>boxed(s).includes(READ));assert.doesNotMatch(read.text,/closes in/u);
  app.emit('run.completed',{runId:'r1'});later(3_600_000);await sleep(1_100);
  await app.waitFor('still open',s=>/TALOS asks/u.test(s.text));assert.deepEqual(answers,[]);
  app.press('\x18');await sleep(60);app.press('1');
  await app.waitFor('the review',s=>/Ready to send your answers/u.test(s.text));app.press('\r');app.press('\r');
  await app.waitFor('the card gone',s=>!/TALOS asks/u.test(s.text));
  assert.deepEqual(answers,[['s1','q1',{status:'answered',answers:{one:'Yes'}}]]);
  app.press('next');await app.waitFor('the composer',typed('next'));
});

test('Esc with the card aside is the composer\'s, with the card up it cancels the question',async t=>{
  const {app,answers}=await screen(t,{questions:Q('one')});
  app.press('\x18');await app.waitFor('aside',s=>boxed(s).includes('ctrl+x ↑'));
  /* read and the turn over: the composer's Esc has nothing to stop, and the question is not cancelled by it */
  app.emit('queue.delivered',{id:'m1',origin:'person',text:'wait',images:0,openQuestions:['q1']});app.emit('run.completed',{runId:'r1'});
  await app.waitFor('read',s=>boxed(s).includes(READ));
  app.press('\x1b');await sleep(300);
  assert.deepEqual(answers,[]);assert.match((await app.screen()).text,/TALOS asks/u);
  app.press('\x18');await app.waitFor('back',s=>boxed(s).includes(HINT));
  app.press('\x1b');for(let i=0;i<40&&!answers.length;i++)await sleep(25);
  assert.deepEqual(answers,[['s1','q1',{status:'cancelled'}]]);
});

test('Ctrl+C with the card aside is the composer\'s: it clears the draft when idle, and stops the turn at work, never the question',async t=>{
  let {app,answers}=await screen(t,{questions:Q('one')});
  app.emit('queue.delivered',{id:'m1',origin:'person',text:'wait',images:0,openQuestions:['q1']});app.emit('run.completed',{runId:'r1'});await sleep(60);
  app.press('\x18draft');await app.waitFor('the draft',typed('draft'));
  app.press('\x03');await app.waitFor('the draft gone',s=>!typed('draft')(s));
  assert.equal(app.cancels(),0);assert.deepEqual(answers,[]);assert.match((await app.screen()).text,/TALOS asks/u);
  ({app,answers}=await screen(t,{questions:Q('one')}));
  app.press('\x18draft');await app.waitFor('the draft',typed('draft'));
  app.press('\x03');for(let i=0;i<40&&!app.cancels();i++)await sleep(25);
  assert.equal(app.cancels(),1);assert.deepEqual(answers,[]);await app.waitFor('Stop closes the card',s=>!/TALOS asks/u.test(s.text)&&typed('draft')(s));
});

test('a question that holds the message back says to answer first',async t=>{
  const {app}=await screen(t,{questions:Q('one')});
  app.press('\x18');await app.waitFor('aside',s=>boxed(s).includes('ctrl+x ↑'));
  app.emit('queue.changed',{items:[{id:'m1',origin:'person',text:'wait',images:0}],paused:false,revision:1,waitingFor:'mcp'});
  await app.waitFor('answer first',s=>boxed(s).includes(FIRST));
});

test('an approval over the card aside takes its keys, then the composer has them again',async t=>{
  const {app,answers,later}=await screen(t,{questions:Q('one')});
  app.press('\x18');await app.waitFor('aside',s=>boxed(s).includes('ctrl+x ↑'));
  app.emit('approval.required',{requestId:'a1',action:{tool:'shell',command:'npm test',toolCallId:'t1'}});
  await app.waitFor('the approval',s=>/Shell · npm test/u.test(s.text));later(1_000);
  app.press('\x18');await sleep(60);assert.match((await app.screen()).text,/Shell · npm test/u);
  app.press('1');await app.waitFor('the approval gone',s=>!/Shell · npm test/u.test(s.text)&&/TALOS asks/u.test(s.text));
  app.press('hello');await app.waitFor('the composer',typed('hello'));
  assert.deepEqual([app.answers.length,answers.length],[1,0]);
});

test('Ctrl+X in the first moment of an approval does not draw the question over it: the keys go to the card on the screen',async t=>{
  const {app,answers,later}=await screen(t,{questions:Q('one')});
  app.press('\x18');await app.waitFor('aside',s=>boxed(s).includes('ctrl+x ↑'));
  app.emit('approval.required',{requestId:'a1',action:{tool:'shell',command:'npm test',toolCallId:'t1'}});
  await app.waitFor('the approval',s=>/Shell · npm test/u.test(s.text));
  /* the clock stands still: the approval does not take its keys yet */
  app.press('\x18');await sleep(120);later(1_000);
  assert.match((await app.screen()).text,/Shell · npm test/u);
  app.press('1');await app.waitFor('the approval gone',s=>!/Shell · npm test/u.test(s.text));
  assert.deepEqual([app.answers.length,answers.length],[1,0]);
});

test('an approval over the card that has the keys gives it back: no card takes keys without being on the screen',async t=>{
  const {app,answers,later}=await screen(t,{questions:Q('one')});
  app.emit('queue.delivered',{id:'m1',origin:'person',text:'wait',images:0,openQuestions:['q1']});await app.waitFor('read',s=>boxed(s).includes(READ));
  /* TALOS went on with the question open, and its next step needs a permission */
  app.emit('approval.required',{requestId:'a1',action:{tool:'shell',command:'npm test',toolCallId:'t1'}});
  await app.waitFor('the approval',s=>/Shell · npm test/u.test(s.text));later(1_000);
  app.press('1');await app.waitFor('the question again',s=>!/Shell · npm test/u.test(s.text)&&/TALOS asks/u.test(s.text)&&boxed(s).includes(HINT));
  assert.deepEqual([app.answers.length,answers.length],[1,0]);
  /* back with its first moment: a second 1 meant for the approval picks nothing */
  app.press('1');await sleep(120);assert.doesNotMatch((await app.screen()).text,/Ready to send your answers/u);
  app.press('\x7f');later(1_000);
  app.press('1');await app.waitFor('the review',s=>/Ready to send your answers/u.test(s.text));
});

test('a sub-agent\'s card offers no Ctrl+X: a message written to TALOS does not reach the agent that waits',()=>{
  const child={...card(Q('one')),asker:'Write the tests'},desk=createQuestionDesk();
  for(const width of [80,40])assert.ok(!words(questionCardRows(child,width,0,{aside:false}).map(line)).includes('Ctrl+X'));
  assert.equal(desk.put(child),false);assert.equal(desk.aside(child),false);
  assert.equal(desk.put(card(Q('one'))),true);
  /* what holds back the messages to TALOS is not this question */
  assert.equal(asideNote(child,'mcp'),undefined);
});

test('without a question Ctrl+X does nothing',async t=>{
  const app=await mountApp({cols:80,rows:24,root:env.root,paths:env.paths,clock:()=>1,remote:fakeRemote()});t.after(()=>app.unmount());
  app.press('ab\x18cd');await app.waitFor('the text',typed('abcd'));
});
