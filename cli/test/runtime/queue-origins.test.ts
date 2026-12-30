/*
 * The kernel now queues two more kinds of item besides the person's words, a sub-agent's result and a dialogue message
 * (session-registry.mjs): a background command's exit (`origine: 'sfondo'`) and a workflow run's result (`origine: 'workflow'`).
 * Until 14/10/2026 the CLI read every origin it did not know as `dialogue`, so v2 called them «dialogue» and the screen drew
 * «Message from a sub-agent waiting» for a command that had finished. They now have their own English origins in the queue
 * (queue.changed), at delivery (queue.delivered) and on the screen; an origin the CLI does not know still reads as dialogue.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createV2EventBridge} from '../../src/protocol/v2/events.ts';
import {kernelQueueOf} from '../../src/runtime/kernel-queue.ts';
import {createTuiEventAdapter} from '../../src/tui/event-adapter.ts';
import * as queued from '../../src/tui/queued-items.ts';
import {createTranscriptModel,reduceTranscriptEvent} from '../../src/tui/transcript-model.ts';
import {exportMarkdown} from '../../src/sessions/export-format.ts';
import {sessionDigest,sessionTurns} from '../../src/sessions/digest.ts';

const {queuedTranscriptItems}=queued;

const NOW=()=>'2026-10-14T10:00:00.000Z';
const ROWS=[
  {id:'q1',testo:'[TALOS] The background command finished (exit 0).',immagini:0,origine:'sfondo',toolCallId:'call_1',sfondo:{exitCode:0}},
  {id:'q2',testo:'[TALOS] Workflow run r1 finished.',immagini:0,origine:'workflow',runId:'r1'},
  {id:'q3',testo:'a message from a sub-agent',immagini:0,origine:'agent-dialogue',childId:'c1'},
  {id:'q4',testo:'something new',immagini:0,origine:'qualcosa-di-nuovo'},
];

test('the kernel queue reads a background exit and a workflow result with their own origins; unknown ones stay dialogue',()=>{
  const queue=kernelQueueOf({voci:ROWS,inPausa:false});
  assert.deepEqual(queue.items.map(item=>[item.id,item.origin]),[['q1','background'],['q2','workflow'],['q3','dialogue'],['q4','dialogue']]);
  assert.deepEqual(kernelQueueOf({items:[{id:'e1',text:'x',origin:'background'},{id:'e2',text:'y',origin:'workflow'}]}).items.map(item=>item.origin),['background','workflow'],'the English values read back');
});

test('v2: queue.changed and queue.delivered name background and workflow, never the model-facing note',()=>{
  const bridge=createV2EventBridge('main',NOW);
  const changed=bridge.translate({type:'CUSTOM',name:'talos.coda',_sequenza:3,value:{voci:ROWS,inPausa:false}});
  assert.deepEqual((changed?.data as any).items,[{id:'q1',origin:'background'},{id:'q2',origin:'workflow'},{id:'q3',origin:'dialogue',childId:'c1'},{id:'q4',origin:'dialogue'}]);
  for(const [origine,origin] of [['sfondo','background'],['workflow','workflow'],['agent-dialogue','dialogue'],['qualcosa-di-nuovo','dialogue'],[undefined,'person']] as const){
    const delivered=bridge.translate({type:'QueuedMessageDelivered',_sequenza:4,testo:'the note',codaId:'q9',...(origine?{origine}:{})});
    assert.equal(delivered?.type,'queue.delivered');
    assert.equal((delivered?.data as any).origin,origin,`origine ${origine}`);
  }
  assert.doesNotMatch(JSON.stringify(changed),/sfondo|\[TALOS\]/u);
});

test('the screen says what waits: a finished background command, a workflow result',()=>{
  const bridge=createV2EventBridge('main',NOW);const adapter=createTuiEventAdapter();adapter.bindSession('main');
  const changed=adapter.translateAll(bridge.translate({type:'CUSTOM',name:'talos.coda',_sequenza:3,value:{voci:ROWS.slice(0,3),inPausa:false}}));
  const items=(changed.find((event:any)=>event.type==='queue.changed') as any)?.items??kernelQueueOf({voci:ROWS.slice(0,3)}).items;
  const lines=queuedTranscriptItems({items,paused:false},[]).map(item=>item.queued);
  assert.deepEqual(lines,['Background command finished · result waiting','Workflow result waiting','Message from a sub-agent waiting']);
});

test('a turn the kernel starts to hand over a background exit or a workflow result is not the person\'s prompt',()=>{
  const bridge=createV2EventBridge('main',NOW);const adapter=createTuiEventAdapter();adapter.bindSession('main');
  const cases=[
    [{consegna:'[TALOS] The background command finished (exit 0).',progetto:'C:/p',seguito:true,origine:'sfondo',codaIds:['q1'],toolCallIds:['call_1'],risultatiSfondo:[{testo:'[TALOS] note'}]},{project:'C:/p',followUp:true,origin:'background',queueIds:['q1'],toolCallIds:['call_1']}],
    [{consegna:'[TALOS] Workflow run r1 finished.',seguito:true,origine:'workflow',codaIds:['q2'],runIds:['r1'],risultatiWorkflow:[{testo:'[TALOS] note'}]},{followUp:true,origin:'workflow',queueIds:['q2'],runIds:['r1']}],
  ] as const;
  for(const [input,expected] of cases){
    const event=bridge.translate({type:'RunStarted',runId:'r9',_sequenza:7,input});
    assert.deepEqual((event?.data as any).input,expected);
    assert.doesNotMatch(JSON.stringify(event),/\[TALOS\]|sfondo|risultati|codaIds|testo/u,'neither the model-facing note nor the kernel\'s words');
    const screen=adapter.translateAll(event).find((row:any)=>row.type==='run.started') as any;
    assert.equal(screen?.prompt,undefined,'the screen draws no «You» message for it');
  }
});

/* Row 316: the kernel's queue says more (`revisione`, `aspettaLaCarta`, an item's `urgente` and `inModifica`) and has one more
   kind of item, the person's late answer to a question (`origine: 'risposta-domanda'`), worded by the kernel for the model. */
const NOTE='[TALOS] The person answered your question late. Question: which port? Answer: 4174.';
const LATE={id:'a1',testo:NOTE,immagini:0,origine:'risposta-domanda'};
const MINE={id:'p1',testo:'my own words',immagini:0};
const throughV2=(value:unknown)=>{
  const bridge=createV2EventBridge('main',NOW);const adapter=createTuiEventAdapter();adapter.bindSession('main');
  const v2=bridge.translate({type:'CUSTOM',name:'talos.coda',_sequenza:3,value});
  return{data:v2?.data as any,screen:adapter.translateAll(v2).find((event:any)=>event.type==='queue.changed') as any};
};

test('row 316: revision, waitingFor, urgent and editing reach v2 and the screen when the kernel says them',()=>{
  const value={voci:[{...MINE,urgente:true},{...MINE,id:'p2',inModifica:true}],inPausa:false,revisione:7,aspettaLaCarta:'abbonamento'};
  const queue=kernelQueueOf(value) as any;
  assert.deepEqual([queue.revision,queue.waitingFor,queue.items[0].urgent,queue.items[1].editing],[7,'subscription',true,true]);
  const {data,screen}=throughV2(value);
  for(const [where,seen] of [['v2',data],['screen',screen]] as const){
    assert.deepEqual([seen.revision,seen.waitingFor],[7,'subscription'],where);
    assert.deepEqual(seen.items.map((item:any)=>[item.id,item.urgent,item.editing]),[['p1',true,undefined],['p2',undefined,true]],where);
  }
  for(const [raw,english] of [['mcp','mcp'],['abbonamento','subscription'],['uso-del-computer','computer-use']] as const)assert.equal((kernelQueueOf({voci:[MINE],aspettaLaCarta:raw}) as any).waitingFor,english);
  assert.equal((kernelQueueOf({voci:[],revisione:0}) as any).revision,0,'zero is a revision');
});

test('row 316: a field that is absent or malformed stays absent, and the queue still reads',()=>{
  const plain={items:[{id:'p1',text:'my own words',images:0,origin:'person'}],paused:false};
  assert.deepEqual(kernelQueueOf({voci:[MINE],inPausa:false}),plain,'absent');
  for(const revisione of [-1,1.5,'7',null,Number.NaN,{}])assert.deepEqual(kernelQueueOf({voci:[MINE],revisione}),plain,`revisione ${String(revisione)}`);
  for(const aspettaLaCarta of ['something-new','toString','',null,3,{}])assert.deepEqual(kernelQueueOf({voci:[MINE],aspettaLaCarta}),plain,`aspettaLaCarta ${String(aspettaLaCarta)}`);
  for(const odd of ['true',1,null,{},false])assert.deepEqual(kernelQueueOf({voci:[{...MINE,urgente:odd,inModifica:odd}]}),plain,`urgente ${String(odd)}`);
  const {data,screen}=throughV2({voci:[{...MINE,urgente:'yes'}],inPausa:false,revisione:'x',aspettaLaCarta:'?'});
  assert.deepEqual(data,{items:[{id:'p1',origin:'person',text:'my own words',images:0}],paused:false});
  for(const name of ['revision','waitingFor'])assert.equal(Object.hasOwn(screen,name),false,name);
});

test('row 316: a late answer waits under its own origin, and neither v2 nor the screen carries the note for the model',()=>{
  assert.equal(kernelQueueOf({voci:[LATE]}).items[0]!.origin,'answer');
  const {data,screen}=throughV2({voci:[LATE,MINE],inPausa:false});
  assert.deepEqual(data.items[0],{id:'a1',origin:'answer'});
  assert.deepEqual(screen.items[0],{id:'a1',origin:'answer'});
  assert.doesNotMatch(JSON.stringify([data,screen]),/TALOS|4174/u);
  /* a running queue delivers it by itself: it is not listed; a paused one (after a restart) lists it under its label */
  const listed=(paused:boolean)=>(queued as any).queueEntriesOf({...screen,paused},[{id:'l1',kind:'command',text:'npm test',status:'pending'}]).map((entry:any)=>[entry.id,entry.kind,entry.text]);
  assert.deepEqual(listed(false),[['kernel:p1','prompt','my own words'],['l1','command','npm test']]);
  assert.deepEqual(listed(true),[['answer:a1','answer','Your answer to a question is waiting'],['kernel:p1','prompt','my own words'],['l1','command','npm test']]);
  assert.deepEqual(queuedTranscriptItems({items:screen.items,paused:false}),[],'the band says it once: the conversation does not repeat it');
});

test('row 316: a late answer delivered, inside the turn or with a turn of its own, is never the person\'s message',()=>{
  const bridge=createV2EventBridge('main',NOW);const adapter=createTuiEventAdapter();adapter.bindSession('main');
  const inside=bridge.translate({type:'QueuedMessageDelivered',_sequenza:4,testo:NOTE,codaId:'a1',origine:'risposta-domanda'});
  assert.deepEqual([(inside?.data as any).origin,(inside?.data as any).text],['answer',undefined]);
  const started=bridge.translate({type:'RunStarted',runId:'r9',_sequenza:7,input:{consegna:NOTE,progetto:'C:/p',seguito:true,origine:'risposta-domanda',codaId:'a1'}});
  assert.deepEqual((started?.data as any).input,{project:'C:/p',followUp:true,origin:'answer',queueIds:['a1']});
  assert.doesNotMatch(JSON.stringify([inside,started]),/TALOS|4174|risposta/u);
  let model=createTranscriptModel();
  for(const event of [inside,started])for(const row of adapter.translateAll(event))model=reduceTranscriptEvent(model,row);
  assert.deepEqual(model.items.filter((item:any)=>item.kind==='message'&&item.role==='user'),[],'no «You» message');
  assert.doesNotMatch(JSON.stringify(model),/4174/u);
});

/* E3: the kernel's twin for a plan answered late (`origine: 'risposta-piano'`), sent once the plan no longer holds the message back. */
test('row 316: a late choice on the plan waits and is delivered like a late answer, under its own origin and words',()=>{
  const note='[TALOS] The person approved the plan late.',late={id:'a2',testo:note,immagini:0,origine:'risposta-piano'};
  assert.equal(kernelQueueOf({voci:[late]}).items[0]!.origin,'plan-answer');
  const {data,screen}=throughV2({voci:[late,LATE],inPausa:false});
  assert.deepEqual(data.items,[{id:'a2',origin:'plan-answer'},{id:'a1',origin:'answer'}]);
  assert.deepEqual((queued as any).queueEntriesOf({...screen,paused:true},[]).map((entry:any)=>[entry.id,entry.kind,entry.text]),
    [['answer:a2','answer','Your choice on the plan is waiting'],['answer:a1','answer','Your answer to a question is waiting']]);
  assert.deepEqual((queued as any).queueEntriesOf(screen,[]),[],'not listed while the queue runs');
  /* and the twin for a permission, with the card that holds the message back */
  const permission=throughV2({voci:[{id:'a3',testo:note,immagini:0,origine:'risposta-permesso'}],inPausa:true,aspettaLaCarta:'permesso'});
  assert.deepEqual([permission.data.items,permission.data.waitingFor,permission.screen.waitingFor],[[{id:'a3',origin:'permission-answer'}],'permission','permission']);
  assert.deepEqual((queued as any).queueEntriesOf(permission.screen,[]).map((entry:any)=>[entry.id,entry.kind,entry.text]),[['answer:a3','answer','Your answer to a permission request is waiting']]);
  assert.doesNotMatch(JSON.stringify(permission),/approved the plan late/u);
  assert.deepEqual(queuedTranscriptItems({items:screen.items,paused:false}),[]);
  const bridge=createV2EventBridge('main',NOW);const adapter=createTuiEventAdapter();adapter.bindSession('main');
  const inside=bridge.translate({type:'QueuedMessageDelivered',_sequenza:4,testo:note,codaId:'a2',origine:'risposta-piano'});
  const started=bridge.translate({type:'RunStarted',runId:'r9',_sequenza:7,input:{consegna:note,progetto:'C:/p',seguito:true,origine:'risposta-piano',codaId:'a2'}});
  assert.deepEqual((started?.data as any).input,{project:'C:/p',followUp:true,origin:'plan-answer',queueIds:['a2']});
  let model=createTranscriptModel();
  for(const event of [inside,started])for(const row of adapter.translateAll(event))model=reduceTranscriptEvent(model,row);
  assert.ok(!model.items.some((item:any)=>item.kind==='message'&&item.role==='user'));
  assert.doesNotMatch(JSON.stringify([data,screen,inside,started,model]),/TALOS|approved|risposta/u);
});

test('row 316: the export and the digest leave a late answer\'s note out, and keep what the person wrote',()=>{
  const eventi=[{type:'RunStarted',runId:'r1',input:{consegna:'my own words'}},{type:'RunFinished',runId:'r1'},
    {type:'QueuedMessageDelivered',testo:NOTE,codaId:'a0',origine:'risposta-domanda'},
    {type:'RunStarted',runId:'r2',input:{consegna:NOTE,origine:'risposta-domanda',codaId:'a1'}},{type:'RunFinished',runId:'r2'}];
  const md=exportMarkdown({schema:'talos.harness-ui.session-export.v1',sessionId:'s1',eventi},{secrets:[]});
  assert.match(md,/my own words/u);assert.doesNotMatch(md,/4174|late/u);
  assert.equal(sessionDigest(eventi).you,'my own words');
  assert.deepEqual(sessionTurns(eventi).map(turn=>turn.runId),['r1']);
});
