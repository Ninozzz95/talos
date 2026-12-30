/*
 * Row 316, T4: a queued message the kernel could not write to disk (`talos.riga-in-attesa`). The terminal says it with the page's
 * approved sentences, in one row per message, and the same row says when the message is saved.
 */
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createSessionRegistry} from '../../../harness-ui/src/session-registry.mjs';
// @ts-expect-error the page's texts are plain JavaScript without types
import pageTexts from '../../../harness-ui/frontend/src/i18n/testi/server.js';
import {createV2EventBridge} from '../../src/protocol/v2/events.ts';
import {waitingLineOf} from '../../src/runtime/waiting-line.ts';
import {createTuiEventAdapter} from '../../src/tui/event-adapter.ts';
import {createTranscriptModel,reduceTranscriptEvent,type TranscriptModel} from '../../src/tui/transcript-model.ts';

const clock=()=>'2026-12-25T09:00:00.000Z';
const NOT_SAVED:string=pageTexts.en['sessionPersistence.messageNotConfirmed'],SAVED:string=pageTexts.en['sessionPersistence.queueSavedNow'];
const waiting=(id='coda-non-salvata-1')=>({id,stato:'in-attesa',message:NOT_SAVED,messageChiave:'server.sessionPersistence.messageNotConfirmed'});
const saved=(id='coda-non-salvata-1')=>({id,stato:'adottata',message:SAVED,messageChiave:'server.sessionPersistence.queueSavedNow'});
let seq=0;
const row=(value:unknown)=>({type:'CUSTOM',_sequenza:++seq,name:'talos.riga-in-attesa',value});
/** What the person sees: every value through the v2 stream, the terminal's adapter and the transcript. */
function screen(values:unknown[]){
  const bridge=createV2EventBridge('s1',clock),adapter=createTuiEventAdapter();adapter.bindSession('s1');
  let model:TranscriptModel=createTranscriptModel();
  for(const value of values){const event=bridge.translate(row(value) as any);if(event)for(const mine of adapter.translateAll(event as any))model=reduceTranscriptEvent(model,mine);}
  return model.items.filter(item=>item.kind==='warning').map((item:any)=>({text:item.text,settled:item.settled===true}));
}

test('WL-01 the v2 stream says it as a passing warning with its own code and the page\'s sentence',()=>{
  assert.equal(NOT_SAVED,'The waiting message was not saved to disk. TALOS paused it: send it yourself whenever you like.');
  assert.equal(SAVED,'The waiting message is now saved.');
  const event=createV2EventBridge('s1',clock).translate(row(waiting()) as any) as any;
  assert.equal(event?.type,'warning');assert.equal(event.durability,'transient','never in the diary: the kernel says it again to whoever subscribes');
  assert.deepEqual({code:event.data.code,message:event.data.message,state:event.data.state,lineId:event.data.lineId},{code:'MESSAGE_NOT_ON_DISK',message:NOT_SAVED,state:'waiting',lineId:'coda-non-salvata-1'});
});

test('WL-02 one row per message: saved, the same row says so, and a late «not saved» does not bring it back',()=>{
  assert.deepEqual(screen([waiting()]),[{text:NOT_SAVED,settled:false}]);
  assert.deepEqual(screen([waiting(),waiting()]),[{text:NOT_SAVED,settled:false}],'said again to a new subscriber: still one row');
  assert.deepEqual(screen([waiting(),saved()]),[{text:SAVED,settled:true}]);
  assert.deepEqual(screen([waiting(),saved(),waiting()]),[{text:SAVED,settled:true}]);
  assert.deepEqual(screen([waiting(),waiting('coda-non-salvata-2'),saved()]),[{text:SAVED,settled:true},{text:NOT_SAVED,settled:false}],'two messages, two rows');
});

test('WL-03 a value without its name, its sentence or a known state is no row',()=>{
  for(const broken of [null,'x',{},{...waiting(),id:''},{...waiting(),message:''},{...waiting(),message:undefined},{...waiting(),stato:'altro'}]){
    assert.equal(waitingLineOf(broken),null,JSON.stringify(broken));assert.deepEqual(screen([broken]),[],JSON.stringify(broken));
  }
});

test('WL-04 with the real kernel: the disk refuses late, the terminal says it, and it says when the message is saved',async t=>{
  const root=mkdtempSync(join(tmpdir(),'talos-waiting-line-'));t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:50}));
  const [store,project]=['store','project'].map(name=>{const dir=join(root,name);mkdirSync(dir);return dir;}) as [string,string];
  const line:Array<{resolve:()=>void;reject:(error:Error)=>void}>=[];const heard:unknown[]=[];let done=(_:unknown)=>{};
  const registry:any=createSessionRegistry({modello:'m',chiave:'k',cartellaStore:store,cartellaEsisteFn:()=>true,fiduciaDellaCartellaFn:()=>true,guardaWorkspaceFn:()=>()=>{},
    preparaEsecuzioneFn:(id:string)=>({cartella:project,comandoProva:null,task:{id,consegna:'x'}}),
    avviaSessioneFn:(input:any)=>{input.onEvento({type:'RunStarted',threadId:'t',runId:'r1'});return new Promise(resolve=>{done=resolve;});},
    registraRigaSyncFn:({record}:any)=>{if(record?.tipo==='coda')throw Object.assign(new Error('busy'),{code:'SESSION_STORE_BUSY'});},
    registraRigaFn:({record}:any)=>record?.tipo==='coda'?new Promise<void>((resolve,reject)=>{line.push({resolve,reject});}):Promise.resolve()} as any);
  const id:string=registry.avvia('task',{permessiScelto:'Full access',modalitaOperativaScelta:'normale',dispositivoDelGiro:null}).sessionId;
  registry.iscriviti(id,(event:any)=>{if(event.type==='CUSTOM'&&event.name==='talos.riga-in-attesa')heard.push(event.value);});
  const turnOfTheLoop=()=>new Promise<void>(resolve=>setImmediate(resolve));
  registry.accodaMessaggio(id,'keep me');line[0]!.reject(new Error('disk full'));await turnOfTheLoop();await turnOfTheLoop();
  assert.deepEqual(screen(heard),[{text:NOT_SAVED,settled:false}]);
  registry.accodaMessaggio(id,'and me');for(const write of line.slice(1))write.resolve();await turnOfTheLoop();await turnOfTheLoop();
  assert.deepEqual(screen(heard),[{text:SAVED,settled:true}]);
  done({ok:true,esito:{detto:'ok',comeFinita:'concluso',messaggiFinali:[{role:'system',content:'s'},{role:'user',content:'x'},{role:'assistant',content:'ok'}]}});
  await registry.attendiAssestamento?.(id);
});
