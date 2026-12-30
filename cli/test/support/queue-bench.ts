/*
 * Row 316, T3: a conversation with a turn at work and its queue, in the real registry behind the terminal's facade. Only the model is
 * missing: `turns` holds what each turn was started with, `end()` ends the last one.
 */
import {chmodSync,mkdirSync,mkdtempSync,readdirSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {TestContext} from 'node:test';
import {createSessionRegistry} from '../../../harness-ui/src/session-registry.mjs';
import {createSessionFacade} from '../../src/runtime/session-facade.ts';
import {removeTemp,withCleanup} from './remove-temp.ts';

export const wait=(ms=60)=>new Promise(done=>setTimeout(done,ms));

export function queueBench(t:TestContext){
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'talos-queue-edit-')));
  const [store,project]=['store','project'].map(name=>{const dir=join(root,name);mkdirSync(dir);return dir;}) as [string,string];
  const turns:any[]=[],asked:any[]=[],events:any[]=[];
  const kernel:any=createSessionRegistry({modello:'m',chiave:'k',cartellaStore:store,cartellaEsisteFn:()=>true,fiduciaDellaCartellaFn:()=>true,guardaWorkspaceFn:()=>()=>{},
    preparaEsecuzioneFn:(id:string)=>({cartella:project,comandoProva:null,task:{id,consegna:'x'}}),
    avviaSessioneFn:(input:any)=>{
      turns.push(input);const runId=`r${turns.length}`;input.onEvento({type:'RunStarted',threadId:'t',runId});
      return new Promise(done=>{input.end=()=>{input.onEvento({type:'RunFinished',threadId:'t',runId,outcome:{type:'success'},result:{}});
        done({ok:true,esito:{detto:'ok',comeFinita:'concluso',messaggiFinali:[...(input.messaggiIniziali??[{role:'system',content:'s'},{role:'user',content:'x'}]),{role:'assistant',content:'ok'}]}});};});
    }} as any);
  // The registry is frozen: a copy with the same methods, where what is asked of the edit's door is also written down.
  const tokens=new Map<string,string>();
  const registry:any={...kernel,async modificaCoda(id:string,request:any){asked.push(request);const out=await kernel.modificaCoda(id,request);if(out?.segno)tokens.set(request.id,out.segno);return out;}};
  const runtime=createSessionFacade(registry,{model:'m',origin:'talos-cli'});
  const start=():string=>registry.avvia('task',{permessiScelto:'Full access',modalitaOperativaScelta:'normale',dispositivoDelGiro:null}).sessionId;
  const id=start();registry.iscriviti(id,(event:any)=>events.push(event));
  const logs=()=>readdirSync(store,{recursive:true,withFileTypes:true}).filter(row=>row.isFile()&&row.name.includes(id)&&row.name.endsWith('.jsonl')).map(row=>join(row.parentPath,row.name));
  /** The conversation's file refuses to be written, as a full or locked disk would. */
  const disk=(works:boolean)=>{const files=logs();if(!files.length)throw new Error('the conversation has no file yet');for(const file of files)chmodSync(file,works?0o644:0o444);};
  t.after(()=>withCleanup(async()=>{if(logs().length)disk(true);for(const turn of turns)turn.end();await registry.chiudi?.({attesaMassimaMs:500});await wait();},()=>removeTemp(root)));
  return{runtime,registry,id,project,turns,asked,/** the last hold given on each message */tokens,events,disk,start,
    texts:()=>registry.statoCoda(id).voci.map((row:any)=>row.testo) as string[],
    revision:()=>registry.statoCoda(id).revisione as number,
    /** the ids of the messages just queued, in order */
    async queue(...texts:string[]){const ids:string[]=[];for(const text of texts)ids.push((await runtime.queueMessage!(id,text)).items.at(-1)!.id);return ids;},
    end:async()=>{turns.at(-1).end();await registry.attendiAssestamento?.(id);await wait();}};
}
