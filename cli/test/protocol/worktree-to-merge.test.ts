/*
 * Lot 2, point 3 (CLI delegations v2): a sub-agent that ran in its own worktree and left work there. The kernel says it with the
 * durable CUSTOM `talos.worktree-da-unire` `{version:1, childId, ramo, percorso, commit, sporco}` (harness-ui/src/session-registry.mjs,
 * only with agentiDelega). The PC draws ONE line in the chat and has no buttons on it
 * (harness-ui/frontend/src/components/worktree-da-unire.js `creaRigaWorktreeDaUnire`, null without ramo or percorso; text
 * `app.worktree.toMerge`). The CLI says the same line, durable, on the screen and in the JSON, with the same refusal.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createV2EventBridge} from '../../src/protocol/v2/events.ts';
import {createEventBridge} from '../../src/events/bridge.ts';
import {createTuiEventAdapter,type TuiEvent} from '../../src/tui/event-adapter.ts';
import {createTranscriptModel,reduceTranscriptEvent,type TranscriptModel} from '../../src/tui/transcript-model.ts';
import {describeError} from '../../src/i18n/error-view.ts';

const clock=()=>'2026-12-17T09:00:00.000Z';
const VALUE={version:1,childId:'figlio-7',ramo:'talos/agente-7',percorso:'C:\\progetti\\codice\\.worktrees\\figlio-7',commit:'abc1234',sporco:true};
const row=(value:Record<string,unknown>)=>({type:'CUSTOM',_sequenza:9,name:'talos.worktree-da-unire',value});
const LINE='A sub-agent left work to merge on branch talos/agente-7, in C:\\progetti\\codice\\.worktrees\\figlio-7';

test('v2: the worktree left to merge is one durable warning with the PC sentence and its facts',()=>{
  const event=createV2EventBridge('s1',clock).translate(row(VALUE)) as any;
  assert.equal(event?.type,'warning');
  assert.equal(event.durability,'durable','history: a replay says it again where it happened');
  assert.equal(event.data.code,'WORKTREE_TO_MERGE');
  assert.equal(event.data.message,LINE);
  assert.deepEqual({branch:event.data.branch,path:event.data.path,commit:event.data.commit,dirty:event.data.dirty,childId:event.data.childId},
    {branch:'talos/agente-7',path:VALUE.percorso,commit:'abc1234',dirty:true,childId:'figlio-7'});
});

test('v2: no branch or no folder is no line, as on the PC',()=>{
  for(const broken of [{...VALUE,ramo:''},{...VALUE,percorso:''},{...VALUE,ramo:undefined},{...VALUE,percorso:7}]){
    assert.equal(createV2EventBridge('s1',clock).translate(row(broken as Record<string,unknown>)),null,JSON.stringify(broken));
  }
  const bare=createV2EventBridge('s1',clock).translate(row({ramo:'r',percorso:'p'})) as any;
  assert.equal(bare?.data.message,'A sub-agent left work to merge on branch r, in p','commit, sporco and childId are optional');
  assert.equal('commit' in bare.data,false);assert.equal('dirty' in bare.data,false);assert.equal('childId' in bare.data,false);
  const clean=createV2EventBridge('s1',clock).translate(row({...VALUE,sporco:false})) as any;
  assert.equal(clean?.data.dirty,false,'a clean worktree says so');
});

test('v1 JSON: the same warning, with the same refusal',()=>{
  const event=createEventBridge('s1',clock).translate(row(VALUE) as any) as any;
  assert.equal(event?.type,'warning');
  assert.equal(event.data.code,'WORKTREE_TO_MERGE');
  assert.equal(event.data.message,LINE);
  assert.equal(event.data.branch,'talos/agente-7');assert.equal(event.data.path,VALUE.percorso);
  assert.equal(createEventBridge('s1',clock).translate(row({...VALUE,percorso:''}) as any),null);
});

function feed(...records:Array<Record<string,unknown>>){
  const adapter=createTuiEventAdapter();adapter.bindSession('s1');
  const bridge=createV2EventBridge('s1',clock);
  const events:TuiEvent[]=[];let model:TranscriptModel=createTranscriptModel();
  for(const record of records)for(const event of adapter.translateAll(bridge.translate(record))){events.push(event);model=reduceTranscriptEvent(model,event);}
  return{events,model};
}

test('the screen: the line is said whole even when the branch or the folder has Italian words in it',()=>{
  const {events,model}=feed(row(VALUE));
  const warning=events.find(e=>e.type==='warning') as Extract<TuiEvent,{type:'warning'}>|undefined;
  assert.ok(warning,'the TUI receives it');
  assert.equal(warning.message,LINE,'not replaced by the untranslated notice');
  assert.ok(JSON.stringify(model).includes('A sub-agent left work to merge on branch talos/agente-7'),'it is in the transcript');
});

test('the code has its English explanation and a next step',()=>{
  const view=describeError({code:'WORKTREE_TO_MERGE',message:LINE}) as any;
  assert.equal(view.what,'A sub-agent left its work on a separate branch.');
  assert.match(String(view.todo),/review the branch and merge it/u);
});
