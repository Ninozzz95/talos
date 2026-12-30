/*
 * Row 316, T6: a question left open by the person's message, in the real registry behind the terminal's facade and controller. Only the
 * model is missing: the turn asks with the kernel's own `chiediDomandaFn` and reads the queue between its steps.
 */
import assert from 'node:assert/strict';
import test,{type TestContext} from 'node:test';
import {createQuestionDesk} from '../../src/tui/question-aside.ts';
import {openQuestionCard} from '../../src/tui/question-card.ts';
import {createTuiSessionController,type PendingTuiQuestion} from '../../src/tui/session-controller.ts';
import {queueBench,wait} from '../support/queue-bench.ts';

const QUESTIONS=[{id:'way',question:'Which way?',why:'It decides the files.',options:[{label:'A',description:'first'},{label:'B',description:'second'}]}];
/** The model's `ask_user_question` in the turn at work; `outcome` is what the tool gives back to it. */
export function ask(turn:any,toolCallId:string){
  const out:{outcome?:any}={};
  void turn.chiediDomandaFn(QUESTIONS,{toolCallId,rimandabile:true,messaggi:[{role:'user',content:'x'},{role:'assistant',content:'',tool_calls:[{id:toolCallId,type:'function',function:{name:'ask_user_question',arguments:JSON.stringify({questions:QUESTIONS})}}]}]}).then((value:any)=>{out.outcome=value;});
  return out;
}
export async function terminal(t:TestContext){
  const b=queueBench(t),shown:Array<PendingTuiQuestion|null>=[];
  const c=createTuiSessionController({runtime:b.runtime,projectRoot:b.project,model:'m',mode:'default',rules:{allow:[],ask:[],deny:[]},onEvent:()=>{},onQuestion:(q:PendingTuiQuestion|null)=>shown.push(q)} as any);
  t.after(()=>c.close());
  await c.initialize({resume:b.id});await wait();
  return{b,c,shown,last:()=>shown.at(-1)??null};
}

test('the message goes through with the question open, the card stays, the late answer enters the queue once',async t=>{
  const {b,c,last}=await terminal(t),turn=b.turns[0];
  const tool=ask(turn,'c1');await wait();
  const id=last()!.requestId;assert.equal(last()!.deferred,undefined);
  await c.send('carry on with the rest',{model:'m',running:true});await wait();
  /* the kernel let the tool go: the turn reads the message at its next step */
  assert.equal(tool.outcome?.status,'pending');
  assert.equal(turn.codaMessaggiFn({traIPassi:true})?.dallaPersona,true);await wait();
  assert.deepEqual([last()?.requestId,last()?.deferred],[id,true]);
  await c.answerQuestion(id,{status:'answered',answers:{way:'B'}});await wait();
  assert.equal(last(),null);
  assert.deepEqual(c.kernelQueue().items.map((item:any)=>item.origin),['answer']);
  await assert.rejects(c.answerQuestion(id,{status:'answered',answers:{way:'B'}}),{code:'QUESTION_NOT_OPEN'});
  assert.equal(b.registry.statoCoda(b.id).voci.length,1);
});

test('two questions left open: the oldest first, both answered',async t=>{
  const {b,c,last}=await terminal(t),turn=b.turns[0];
  const one=ask(turn,'c1');await wait();const first=last()!.requestId;
  await c.send('go on',{model:'m',running:true});await wait();turn.codaMessaggiFn({traIPassi:true});await wait();
  assert.equal(one.outcome?.status,'pending');
  ask(turn,'c2');await wait();assert.equal(last()?.requestId,first);
  await c.answerQuestion(first,{status:'answered',answers:{way:'A'}});await wait();
  const second=last()!;assert.notEqual(second.requestId,first);assert.equal(second.deferred,undefined);
  await c.answerQuestion(second.requestId,{status:'answered',answers:{way:'B'}});await wait();assert.equal(last(),null);
});

test('answered after the turn: the card stays, the answer enters once, closes it and starts one turn',async t=>{
  const {b,c,last}=await terminal(t),turn=b.turns[0],desk=createQuestionDesk();
  ask(turn,'c1');await wait();
  const card=openQuestionCard({requestId:last()!.requestId,questions:QUESTIONS,now:Date.now(),timeoutMs:300_000}),id=card.requestId;assert.equal(desk.put(card),true);
  await c.send('carry on with the rest',{model:'m',running:true});await wait();
  assert.equal(turn.codaMessaggiFn({traIPassi:true})?.dallaPersona,true);await b.end();
  /* the turn is over and nothing waits: the question is still there, in the conversation and beside the composer */
  assert.equal(b.turns.length,1);assert.equal(b.registry.statoCoda(b.id).voci.length,0);
  assert.deepEqual([last()?.requestId,last()?.deferred],[id,true]);
  const beside=desk.show(last()!,card,Date.now(),()=>assert.fail('the card on the desk is kept'));
  assert.deepEqual([desk.aside(beside),beside.deferred,beside.deadline],[true,true,null]);
  await c.answerQuestion(id,{status:'answered',answers:{way:'B'}});await wait(200);
  assert.equal(last(),null);
  assert.equal(b.turns.length,2);assert.equal(b.registry.statoCoda(b.id).voci.length,0);
  const said=JSON.stringify([b.turns[1].task,b.turns[1].messaggiIniziali]);
  assert.match(said,/Which way\?/);assert.match(said,/\bB\b/);
  await assert.rejects(c.answerQuestion(id,{status:'answered',answers:{way:'A'}}),{code:'QUESTION_NOT_OPEN'});
  await b.end();assert.equal(b.turns.length,2);
});

test('Stop takes the open question away',async t=>{
  const {b,c,last}=await terminal(t),turn=b.turns[0];
  ask(turn,'c1');await wait();await c.send('go on',{model:'m',running:true});await wait();turn.codaMessaggiFn({traIPassi:true});await wait();
  assert.equal(last()?.deferred,true);
  const stopped=b.registry.ferma(b.id);turn.end();await stopped;await wait();
  assert.equal(last(),null);
});
