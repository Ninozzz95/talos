/*
 * Lot 2, point 2 (CLI delegations v2): the agents as the PC shows them.
 * 1. A task handed to an agent in the cloud: the kernel's durable CUSTOM `talos.agente-in-cloud` v2
 *    `{fase:'partito', childId, agente, etichetta}` / `{fase:'concluso', ..., esito, token:{ingresso,uscita}, costoUsd}`
 *    (harness-ui/src/session-registry.mjs). The PC draws ONE row per child, the end replacing the start, and a start replayed
 *    after the end never brings it back (frontend/src/components/context-separator.js `testoRigaAgenteInCloud`,
 *    `aggiornaRigaAgenteInCloud`). Same words here, durable, in the v2 stream, the v1 JSON and the transcript.
 * 2. The agents page lists them in the PC's three sections with their counts (frontend/src/components/pannello/agenti.js:
 *    «Needs attention», «In progress», «Finished»).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createV2EventBridge} from '../../src/protocol/v2/events.ts';
import {createEventBridge} from '../../src/events/bridge.ts';
import {createTuiEventAdapter,type TuiEvent} from '../../src/tui/event-adapter.ts';
import {createTranscriptModel,reduceTranscriptEvent,type TranscriptModel} from '../../src/tui/transcript-model.ts';
import {agentsPageRows,type AgentCard} from '../../src/tui/agents-panel.ts';
import {cloudAgentName} from '../../src/runtime/cloud-agent.ts';

const clock=()=>'2026-12-17T09:00:00.000Z';
const START={version:2,fase:'partito',childId:'nuvola-1',agente:'openrouter:anthropic/claude-sonnet-4.5',etichetta:'Ricerca'};
const END={...START,fase:'concluso',esito:'concluso',token:{ingresso:1000,uscita:234},costoUsd:0.0123};
let seq=0;
const row=(value:Record<string,unknown>)=>({type:'CUSTOM',_sequenza:++seq,name:'talos.agente-in-cloud',value});

test('v2: the start and the end are durable notices with the PC sentences and their facts',()=>{
  const bridge=createV2EventBridge('s1',clock);
  const start=bridge.translate(row(START)) as any;
  assert.equal(start?.type,'warning');assert.equal(start.durability,'durable');
  assert.equal(start.data.code,'CLOUD_AGENT');assert.equal(start.data.phase,'started');assert.equal(start.data.childId,'nuvola-1');
  assert.equal(start.data.message,'Task handed to claude-sonnet-4.5 in the cloud');
  const end=bridge.translate(row(END)) as any;
  assert.equal(end.data.phase,'finished');
  assert.equal(end.data.message,'claude-sonnet-4.5 finished the task in the cloud · 1.2k tokens · $0.012');
  assert.equal(end.data.tokens,1234);assert.equal(end.data.costUsd,0.0123);
  const stopped=bridge.translate(row({...END,esito:'fallito',token:{ingresso:1,uscita:0},costoUsd:undefined})) as any;
  assert.equal(stopped.data.phase,'stopped');
  assert.equal(stopped.data.message,'claude-sonnet-4.5 stopped before finishing the task in the cloud · 1 token');
});

test('v2: an unknown shape is no row, and the name falls back to the label, then to a plain word',()=>{
  const bridge=createV2EventBridge('s1',clock);
  for(const broken of [{...START,version:1},{...START,childId:''},{...START,fase:'altro'},{...START,childId:7}]){
    assert.equal(bridge.translate(row(broken as Record<string,unknown>)),null,JSON.stringify(broken));
  }
  assert.equal((bridge.translate(row({...START,agente:''})) as any).data.message,'Task handed to Ricerca in the cloud');
  assert.equal((bridge.translate(row({...START,agente:undefined,etichetta:' '})) as any).data.message,'Task handed to A cloud agent in the cloud');
  assert.equal(cloudAgentName('openai:gpt-5'),'gpt-5');assert.equal(cloudAgentName('moonshotai/kimi-k2'),'kimi-k2');
});

test('v1 JSON: the same notice, with the same refusal',()=>{
  const event=createEventBridge('s1',clock).translate(row(END) as any) as any;
  assert.equal(event?.type,'warning');assert.equal(event.data.code,'CLOUD_AGENT');
  assert.equal(event.data.message,'claude-sonnet-4.5 finished the task in the cloud · 1.2k tokens · $0.012');
  assert.equal(createEventBridge('s1',clock).translate(row({...START,fase:'altro'}) as any),null);
});

function feed(...values:Array<Record<string,unknown>>){
  const adapter=createTuiEventAdapter();adapter.bindSession('s1');
  const bridge=createV2EventBridge('s1',clock);
  const events:TuiEvent[]=[];let model:TranscriptModel=createTranscriptModel();
  for(const value of values)for(const event of adapter.translateAll(bridge.translate(row(value)))){events.push(event);model=reduceTranscriptEvent(model,event);}
  const lines=model.items.filter(item=>item.kind==='warning').map(item=>(item as {text:string}).text);
  return{events,lines};
}

test('the screen: one row per child, the end replaces the start, a start replayed after the end changes nothing',()=>{
  assert.deepEqual(feed(START).lines,['Task handed to claude-sonnet-4.5 in the cloud']);
  const done='claude-sonnet-4.5 finished the task in the cloud · 1.2k tokens · $0.012';
  assert.deepEqual(feed(START,END).lines,[done]);
  assert.deepEqual(feed(START,END,START).lines,[done],'a replayed start does not bring the start back');
  assert.deepEqual(feed(END,START).lines,[done]);
  const other={...START,childId:'nuvola-2',agente:'openai:gpt-5'};
  assert.deepEqual(feed(START,other,END).lines,[done,'Task handed to gpt-5 in the cloud'],'two children, two rows');
  const italian=feed({...START,agente:'',etichetta:'Cerca le fatture del mese'}).lines;
  assert.deepEqual(italian,['Task handed to Cerca le fatture del mese in the cloud'],'not replaced by the untranslated notice');
});

const card=(over:Partial<AgentCard>):AgentCard=>({id:'x',task:'',prompt:'',model:'qwen3-coder',state:'working',ok:true,startMs:0,endMs:null,tokens:0,activity:'',log:[],...over});

test('the agents page: the PC three sections with their counts, the waiting before the failed, the finished before the stopped',()=>{
  const cards=[card({id:'s',task:'Stopped one',state:'done',ok:false,stopped:true,endMs:1}),card({id:'d',task:'Done one',state:'done',endMs:1}),
    card({id:'w',task:'Working one'}),card({id:'f',task:'Failed one',state:'done',ok:false,endMs:1}),card({id:'n',task:'Waiting one',state:'needs'})];
  const lines=agentsPageRows(cards,{width:80,height:30,now:6000,tab:0,selectedId:'n',glyph:'*'}).map(r=>r.map(s=>s.text).join('').trimEnd());
  const at=(re:RegExp)=>lines.findIndex(l=>re.test(l));
  const heads=[at(/^ Needs attention 2$/u),at(/^ In progress 1$/u),at(/^ Finished 2$/u)];
  assert.ok(heads.every(i=>i>=0),lines.join('\n'));
  assert.ok(heads[0]!<heads[1]!&&heads[1]!<heads[2]!,'the PC order');
  const order=['Waiting one','Failed one','Working one','Done one','Stopped one'].map(task=>at(new RegExp(task,'u')));
  assert.deepEqual([...order].sort((a,b)=>a-b),order,'inside the sections the old order holds');
  assert.ok(order[1]!<heads[1]!&&order[2]!>heads[1]!&&order[3]!>heads[2]!,'each under its section');
  const onlyDone=agentsPageRows(cards,{width:80,height:30,now:6000,tab:3,selectedId:'d',glyph:'*'}).map(r=>r.map(s=>s.text).join('').trimEnd());
  assert.ok(onlyDone.includes(' Finished 1')&&!onlyDone.some(l=>/^ (Needs attention|In progress) /u.test(l)),'a tab shows only its section');
});
