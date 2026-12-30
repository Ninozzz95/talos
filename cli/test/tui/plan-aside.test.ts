/*
 * Row 316, E3 (owner 25/12): with a plan on the screen Ctrl+X hands the keys to the composer, as it does with a question. The card stays
 * drawn above it, nothing typed there approves it, and Ctrl+X takes it back with its first moment. The drawing and the desk alone, then
 * the real TuiApp over a fake host. Once TALOS has read a message the plan stays open and says so (`deferred`).
 */
import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {openPlanCard,planCardRows} from '../../src/tui/plan-card.ts';
import {asideRows,createQuestionDesk,withNewPlan} from '../../src/tui/question-aside.ts';
import {openQuestionCard} from '../../src/tui/question-card.ts';
import type {CardRow} from '../../src/tui/question-card-rows.ts';
import {displayWidth} from '../../src/tui/text-width.ts';
import {composerLine,fakeRemote,mountApp,sleep,type Screen} from './consent-order-fixture.ts';
import {hermeticProfile} from './r1-layout-fixture.ts';

const env=hermeticProfile();after(()=>env.restore());
const HINT='Ctrl+X: write a message, answer later',BACK='ctrl+x ↑';
const PLAN='1. Move the pipeline\n2. Add a queue\n3. Test it';
const LONG=Array.from({length:30},(_,i)=>`${i+1}. step number ${i+1}`).join('\n');
const card=(content=PLAN,requestId='p1')=>openPlanCard({requestId,hash:`h-${requestId}`,content});
const QUESTIONS=[{id:'one',question:'Which port?',options:[{label:'Yes',description:'a'},{label:'No',description:'b'}]}];
const asked=()=>openQuestionCard({requestId:'q1',questions:QUESTIONS,now:0,timeoutMs:null});
const line=(row:CardRow)=>row.map(s=>s.text).join('');
const words=(rows:readonly string[])=>rows.map(r=>r.replace(/^│/u,'').trim()).join(' ').replace(/\s+/gu,' ');

for(const width of [120,80,40])test(`the plan says how to write a message at ${width} columns; set aside it has no button and no key of its own`,()=>{
  for(const content of [PLAN,LONG]){
    const open=planCardRows(card(content),width,14);
    assert.ok(words(open.map(line)).includes(HINT),open.map(line).join('\n'));assert.ok(open.length<=14);
    const aside=planCardRows(card(content),width,8,true),text=words(aside.map(line));
    assert.ok(aside.length<=8);assert.ok(text.includes(BACK)&&text.includes('1. '),text);
    assert.doesNotMatch(text,/Approve|Keep planning|Ctrl\+X|e opens|accept edits/u);
    assert.ok(aside.every(row=>row.every(s=>s.action===undefined)),'a click approves nothing');
    if(content===LONG)assert.match(text,/… \+26/u);
    for(const row of [...open,...aside])assert.ok(displayWidth(line(row))<=width,line(row));
  }
});

test('the desk: a plan is aside by itself, and with a question aside too each comes back in its turn',()=>{
  const desk=createQuestionDesk(),plan=card(),question=asked();
  assert.equal(desk.put(plan),true);assert.equal(desk.aside(plan),true);
  assert.equal(desk.aside(card('1. Another',"p2")),false,'a new plan is not aside');assert.equal(desk.aside(card()),false,'nor the same one opened again');
  desk.put(question);assert.deepEqual(desk.waiting(question,plan),[plan,question]);
  desk.take(plan);desk.put(plan);assert.deepEqual(desk.waiting(question,plan),[question,plan]);
  assert.deepEqual(desk.waiting(null,card()),[],'a card that closed does not come back');
  /* both are drawn in the rows of the band, the next one with the most room */
  for(const limit of [8,12]){
    const rows=asideRows(desk,{question,plan},80,0,undefined,limit,0).map(line);
    assert.ok(rows.length<=limit,rows.join('\n'));assert.match(rows.join('\n'),/TALOS asks[\s\S]*TALOS proposes this plan/u);
  }
  desk.clear();assert.deepEqual([desk.aside(question),desk.aside(plan)],[false,true],'the end of the questions says nothing of the plan');
});

test('a new plan of the same chat takes the place of the old one, which stays closed',()=>{
  const closed=new Set<string>(),one={requestId:'p1',sessionId:'s1'},two={requestId:'p2',sessionId:'s1'},other={requestId:'p3',sessionId:'s2'};
  assert.deepEqual(withNewPlan([one,other],two,closed),[other,two]);assert.deepEqual([...closed],['p1']);
});

/* ---- the real screen ---- */
const boxed=(s:Screen)=>words(s.lines);
const typed=(text:string)=>(s:Screen)=>composerLine(s).includes(`│ › ${text}`);
const isAside=(s:Screen)=>boxed(s).includes(BACK)&&/Plan mode/u.test(s.text);
const isOpen=(s:Screen)=>boxed(s).includes(HINT)&&/Approve and start/u.test(s.text);
const noPlan=(s:Screen)=>!/Plan mode · TALOS/u.test(s.text);
const approved=['s1','p1','ask-before-edits'];
async function screen(t:any,{cols=80,rows=24}:{cols?:number;rows?:number}={}){
  let now=100_000;const queued:string[]=[],plans:any[]=[],answers:any[]=[];
  const app=await mountApp({cols,rows,root:env.root,paths:env.paths,clock:()=>now,remote:fakeRemote(),runtimeExtra:{
    queueMessage:async(_id:string,text:string)=>{queued.push(text);return{items:[{id:`m${queued.length}`,text,images:0,origin:'person'}],paused:false};},
    answerPlan:async(id:string,choice:any)=>{plans.push([id,choice.requestId,choice.decision]);},answerQuestion:async(...a:any[])=>{answers.push(a);}}});
  t.after(()=>app.unmount());
  const propose=(requestId:string,content=PLAN)=>app.emit('plan.required',{requestId,hash:`h-${requestId}`,content,toolCallId:`c-${requestId}`});
  app.emit('run.started',{runId:'r1'});propose('p1');
  await app.waitFor('the plan',s=>/Move the pipeline/u.test(s.text));now+=1_000;await sleep(40);
  return{app,queued,plans,answers,propose,later:(ms=1_000)=>{now+=ms;}};
}

/* The plan's state is changed in place, so the desk keeps it aside: the drawing must follow at once all the same, also when what TALOS
   read adds no row to the conversation (a late answer). */
const READ='TALOS read your message. You can still choose what to do with this plan.';
for(const origin of ['person','answer'] as const)for(const aside of [false,true])test(`TALOS reads a message (${origin}) with the plan ${aside?'aside':'open'}: the card says it at once, and is still answered`,async t=>{
  const {app,plans,later}=await screen(t,{cols:100,rows:30});
  if(aside){app.press('\x18');await app.waitFor('aside',isAside);}
  assert.ok(!boxed(await app.screen()).includes(READ));
  app.emit('queue.delivered',{id:'m1',origin,...(origin==='person'?{text:'wait a moment'}:{}),openPlans:['p1']});
  await app.waitFor('the note',s=>boxed(s).includes(READ),1_500);
  if(aside){app.press('\x18');await app.waitFor('back',s=>isOpen(s)&&boxed(s).includes(READ));}
  later();await sleep(40);app.press('\r');await app.waitFor('the plan leaves',noPlan);
  assert.deepEqual(plans,[approved]);
});

for(const cols of [80,40])test(`the screen at ${cols} columns: aside, a message, back; the draft stays and Enter there approves nothing`,async t=>{
  const {app,queued,plans,later}=await screen(t,{cols});
  await app.waitFor('the sentence',s=>boxed(s).includes(HINT));
  app.press('\x18wait a moment');
  const aside=await app.waitFor('the composer under the card',typed('wait a moment'));
  assert.ok(isAside(aside)&&/Move the pipeline/u.test(aside.text),aside.text);assert.doesNotMatch(aside.text,/Approve and/u);
  app.press('\x18');await app.waitFor('the card again',s=>boxed(s).includes(HINT)&&/Approve and/u.test(s.text));
  later();app.press('\x18');await app.waitFor('the draft',s=>typed('wait a moment')(s)&&isAside(s));
  app.press('\r');for(let i=0;i<80&&!queued.length;i++)await sleep(25);
  assert.deepEqual(queued,['wait a moment']);
  /* an empty composer too */
  app.press('\r');app.press('a');app.press('\x7f');app.press('\r');await sleep(120);assert.deepEqual(plans,[]);assert.ok(isAside(await app.screen()));
  /* back: its first moment still belongs to the composer, then Enter approves, once */
  app.press('\x18');await app.waitFor('back',s=>boxed(s).includes(HINT));
  app.press('\r');await sleep(120);assert.deepEqual(plans,[],'an Enter already on its way approved the plan');
  later();app.press('\r');app.press('\r');for(let i=0;i<80&&!plans.length;i++)await sleep(25);
  assert.deepEqual(plans,[approved]);assert.deepEqual(queued,['wait a moment']);
});

for(const [key,decision] of [['a','accept-edits'],['c','clean-conversation'],['\x1b','keep-planning']] as const)test(`back from aside ${JSON.stringify(key)} is still ${decision}`,async t=>{
  const {app,plans,later}=await screen(t);
  app.press('\x18');await app.waitFor('aside',isAside);app.press('\x18');await app.waitFor('back',isOpen);later();
  app.press(key);for(let i=0;i<80&&!plans.length;i++)await sleep(25);
  assert.deepEqual(plans,[['s1','p1',decision]]);
});

test('the outcome arrives with the card aside: it leaves and Ctrl+X does not bring it back',async t=>{
  const {app,plans}=await screen(t);
  app.press('\x18draft');await app.waitFor('aside',s=>isAside(s)&&typed('draft')(s));
  app.emit('plan.resolved',{requestId:'p1',status:'resolved',decision:'keep-planning'});await app.waitFor('gone',noPlan);
  app.press('\x18');await sleep(120);const after=await app.screen();
  assert.ok(noPlan(after)&&typed('draft')(after),after.text);assert.deepEqual(plans,[]);
});

test('Stop with the card aside closes it for good and keeps the draft',async t=>{
  const {app,plans}=await screen(t);
  app.press('\x18draft');await app.waitFor('aside',s=>isAside(s)&&typed('draft')(s));
  app.press('\x03');for(let i=0;i<40&&!app.cancels();i++)await sleep(25);assert.equal(app.cancels(),1);
  await app.waitFor('gone',s=>noPlan(s)&&typed('draft')(s));
  app.press('\x18');await sleep(120);assert.ok(noPlan(await app.screen()));assert.deepEqual(plans,[]);
});

test('a new plan while the old one is aside: the new one is shown, with its first moment, and the old one is over',async t=>{
  const {app,plans,propose,later}=await screen(t);
  app.press('\x18');await app.waitFor('aside',isAside);
  propose('p2','1. Only the queue');
  const fresh=await app.waitFor('the new plan',s=>isOpen(s)&&/Only the queue/u.test(s.text));assert.doesNotMatch(fresh.text,/Move the pipeline/u);
  app.press('\r');await sleep(120);assert.deepEqual(plans,[],'an Enter meant for the composer approved the new plan');
  propose('p1');later();
  app.press('\x18');await app.waitFor('the new one aside',s=>isAside(s)&&/Only the queue/u.test(s.text));
  app.press('\x18');await app.waitFor('the new one back',s=>isOpen(s)&&/Only the queue/u.test(s.text));later();
  app.press('\r');for(let i=0;i<80&&!plans.length;i++)await sleep(25);
  assert.deepEqual(plans,[['s1','p2','ask-before-edits']]);
  app.emit('plan.resolved',{requestId:'p2',status:'resolved',decision:'keep-planning'});await app.waitFor('gone',noPlan);
});

test('an approval covers the plan: aside, the composer has the keys again; up, it comes back with its first moment',async t=>{
  const {app,plans,later}=await screen(t);
  const ask=(id:string)=>app.emit('approval.required',{requestId:id,action:{tool:'shell',command:'npm test',toolCallId:id}});
  const covered=async(id:string)=>{ask(id);await app.waitFor('the approval',s=>/Shell · npm test/u.test(s.text));later();app.press('1');};
  await covered('a1');await app.waitFor('the plan drawn again',s=>isOpen(s)&&!/Shell · npm test/u.test(s.text));
  app.press('\r');await sleep(120);assert.deepEqual(plans,[],'the Enter of the approval approved the plan');
  later();app.press('\x18');await app.waitFor('aside',isAside);
  await covered('a2');await app.waitFor('aside again',s=>isAside(s)&&!/Shell · npm test/u.test(s.text));
  app.press('hello');await app.waitFor('the composer',typed('hello'));assert.deepEqual([app.answers.length,plans.length],[2,0]);
});

test('a question and the plan together: the keys go to the card on the screen, and Ctrl+X reaches both',async t=>{
  const {app,plans,answers,later}=await screen(t);
  app.press('\x18');await app.waitFor('the plan aside',isAside);
  app.emit('question.required',{requestId:'q1',questions:QUESTIONS,toolCallId:'c1'});
  await app.waitFor('the question',s=>boxed(s).includes(HINT)&&/Which port/u.test(s.text));later();
  app.press('\x18');await app.waitFor('both aside',s=>isAside(s)&&/TALOS asks/u.test(s.text)&&!boxed(s).includes(HINT));
  app.press('\x18');await app.waitFor('the plan first',isOpen);later(); // a card has no band (budget.ts): the question waits behind it
  app.press('\x18');await app.waitFor('aside again',s=>!boxed(s).includes(HINT));
  app.press('\x18');await app.waitFor('then the question',s=>boxed(s).includes(HINT)&&/Which port/u.test(s.text)&&!/Approve and/u.test(s.text));
  assert.deepEqual([plans,answers],[[],[]]);
});
