/*
 * G1 A2b in the CLI (lot 2), parity and rule 17. The same ten delegation requests run through the REAL kernel turn (talosLavora) on
 * the REAL session registry, once with the PC's options (server.mjs `agentiDelega`, fiducia-cartelle.mjs `opzioniFiduciaPerIlRegistro`
 * on the real trust file) and once with the CLI's (agents-options.ts `kernelAgentsDelegation`, folder-trust.ts cache): the children,
 * their profiles and the refusals must be the same. Each permission card is counted (rule 17: at most 1 for a normal task), and the
 * prompt prefix (system message + tools) is measured before (the CLI without `agentiDelega`) and after. The model is scripted.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {REPO_ROOT} from '../provider/first-run-fixture.ts';
import {kernelAgentsDelegation} from '../../src/runtime/agents-options.ts';
import {createFolderTrustCache} from '../../src/runtime/folder-trust.ts';
import {removeTemp,withCleanup} from '../support/remove-temp.ts';

const kernel=(file:string)=>import(pathToFileURL(path.join(REPO_ROOT,'harness-ui','src',file)).href);
const PROFILE=(name:string,tools='leggi, cerca')=>`---\nname: ${name}\ndescription: Reviews the code for bugs.\ntools: ${tools}\neffort: high\n---\nRead only the files you are asked about.\n`;
const call=(name:string,args:Record<string,unknown>)=>({id:`c-${Math.random().toString(36).slice(2,10)}`,type:'function',function:{name,arguments:JSON.stringify(args)}});
/* `t.after` runs its hooks in the order they were registered, and the folders are made first: one hook, registries first, folders last. */
const closing:Array<()=>Promise<void>>=[],folders:string[]=[];
const closeAll=async()=>{for(const close of closing.splice(0))await close();};
const removeAll=async()=>{for(const folder of folders.splice(0))await removeTemp(folder);};
const temp=(t:any,prefix:string)=>{const d=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),prefix)));if(folders.push(d)===1)t.after(()=>withCleanup(closeAll,removeAll));return d;};

type Ctx={ids:string[];starts:any[]};
/* The ten typical delegation tasks: each is the list of calls the model makes in one turn (built when the turn reaches it). */
const TASKS:Array<[string,Array<(c:Ctx)=>any>]>=[
  ['one read-only helper',[()=>call('delega_sottotask',{task:'read a.txt and say what it does',modalita:'lettura'})]],
  ['a named profile of the person',[()=>call('delega_sottotask',{task:'review a.txt',modalita:'lettura',agente:'revisore'})]],
  ['three in parallel, one call',[()=>call('delega_sottotask',{compiti:[{task:'find uses of x',modalita:'lettura'},{task:'find uses of y',modalita:'lettura'},{task:'find uses of z',modalita:'lettura'}]})]],
  ['a project profile in a trusted folder',[()=>call('delega_sottotask',{task:'test a.txt',modalita:'lettura',agente:'tester'})]],
  ['steer a working child',[c=>call('child_control',{action:'steer',childId:c.ids[0],message:'look only at the first ten lines'})]],
  ['continue a finished child',[c=>{c.starts[1].finish('done');return call('child_control',{action:'continue',childId:c.ids[0],message:'now the next ten lines'});}]],
  ['a profile nobody wrote',[()=>call('delega_sottotask',{task:'x',modalita:'lettura',agente:'fantasma'})]],
  ['continue a child still working',[c=>call('child_control',{action:'continue',childId:c.ids[1],message:'more'})]],
  ['low effort helper with context',[()=>call('delega_sottotask',{task:'summarise a.txt',modalita:'lettura',sforzo:'low',contesto:'the file is a demo'})]],
  ['stop a child',[c=>call('child_control',{action:'stop',childId:c.ids[1]})]],
];

async function lane(t:any,{options,project,ask=false}:{options:Record<string,unknown>;project:string;ask?:boolean}){
  const {createSessionRegistry}=await kernel('session-registry.mjs');
  const {talosLavora,stimaToken}=await kernel('kernel/talosHarness.mjs');
  const starts:any[]=[];
  const registry=createSessionRegistry({
    guardaWorkspaceFn:()=>()=>{},modello:'z-ai/glm-5.3-flash',chiave:'chiave-finta',
    preparaEsecuzioneLiberaFn:(_c:any,{cartellaLibera,consegna}:any)=>({cartella:cartellaLibera,comandoProva:'npm test',task:{consegna,consegnaCorta:consegna}}),
    avviaSessioneFn:async(input:any)=>{
      let close:any;const wait=new Promise(r=>{close=r;});
      const start:any={input};
      start.stop=()=>{try{input.onEvento({type:'RunError',code:'fermato',message:'stopped'});}catch{/* closed */}close({ok:false,esito:{detto:'stopped',comeFinita:'fermato'}});};
      start.finish=(said='done')=>{input.onEvento({type:'RunFinished',outcome:{type:'success'},result:{detto:said}});close({ok:true,esito:{detto:said,comeFinita:'concluso'}});};
      starts.push(start);
      input.onEvento({type:'RunStarted',threadId:`t${starts.length}`,runId:`r${starts.length}`});
      return wait;
    },
    ...options,
  });
  closing.push(async()=>{for(const s of starts){try{s.stop();}catch{/* already closed */}}await registry.chiudi?.({attesaMassimaMs:2_000});});
  registry.avviaLibero({cartellaLibera:project,consegna:'delega',permessi:'On request'});
  const mother=starts[0].input;
  const ctx:Ctx={ids:[],starts};
  let prefix:{tokens:number;toolsHash:string;toolsTokens:number}|null=null;
  const rows:any[]=[];
  for(const [name,script] of TASKS){
    const cards:string[]=[];let n=0;const before=starts.length;
    const out=await talosLavora({...mother,task:{consegna:name},...(ask?{coordinazioneFn:async()=>({modo:'chiedi',motivo:'spenta'})}:{}),
      onDelega:async(...a:any[])=>{const r=await mother.onDelega(...a);if(r?.childId)ctx.ids.push(r.childId);return r;},
      chiediApprovazioneFn:async(azione:any)=>{cards.push(String(azione?.tipo));return true;},
      fetchDiRete:async(_u:any,init:any)=>{
        const body=JSON.parse(init.body);
        if(!prefix){const system=JSON.stringify(body.messages.filter((m:any)=>m.role==='system'));const tools=JSON.stringify(body.tools??[]);
          prefix={tokens:stimaToken(system+tools),toolsTokens:stimaToken(tools),toolsHash:createHash('sha256').update(tools).digest('hex').slice(0,16)};}
        const next=script[n++];
        const message=next?{role:'assistant',content:null,tool_calls:[next(ctx)]}:{role:'assistant',content:'fatto'};
        return{ok:true,status:200,text:async()=>'',json:async()=>({choices:[{message}],usage:{prompt_tokens:10,completion_tokens:5}})};
      }});
    const results=(out.messaggiFinali??[]).filter((m:any)=>m.role==='tool').map((m:any)=>String(m.content??''));
    const children=starts.slice(before).map((s:any)=>({tools:s.input.task?.contrattoDelega?.attrezzi??null,effort:s.input.task?.contrattoDelega?.sforzo??null}));
    rows.push({task:name,cards:cards.length,children,
      refused:results.some(r=>/REFUSED|"esito":"rifiutato"|"(steered|continued)":false|not started|DELEGATION_/u.test(r))});
  }
  return{rows,prefix};
}

function setup(t:any){
  const home=temp(t,'talos-a2b-home-');const project=temp(t,'talos-a2b-project-');
  fs.mkdirSync(path.join(home,'.talos','agents'),{recursive:true});
  fs.writeFileSync(path.join(home,'.talos','agents','revisore.md'),PROFILE('revisore'));
  fs.mkdirSync(path.join(project,'.talos','agents'),{recursive:true});
  fs.writeFileSync(path.join(project,'.talos','agents','tester.md'),PROFILE('tester','leggi'));
  fs.writeFileSync(path.join(project,'a.txt'),'uno\n');
  return{home,project};
}

test('parity: the same ten delegation requests give the same children, profiles and refusals on the PC and in the CLI; at most one card a task',{timeout:120_000},async(t)=>{
  const {home,project}=setup(t);
  /* PC: server.mjs:1334 and the real trust file, the folder trusted */
  const {creaFiduciaCartelle,opzioniFiduciaPerIlRegistro}=await kernel('fiducia-cartelle.mjs');
  const store=creaFiduciaCartelle({file:path.join(home,'fiducia.json'),casaFn:()=>home,avvisa:()=>{}});
  await store.imposta(project,true);
  const pc=await lane(t,{project,options:{agentiDelega:{cloudSpento:false,cartellaProfili:path.join(home,'.talos','agents')},...opzioniFiduciaPerIlRegistro(store)}});
  /* CLI: the composition's own pieces, the folder trusted through the cache */
  const cache=createFolderTrustCache({projectRoot:project,read:async()=>true});await cache.refresh();
  const cli=await lane(t,{project,options:{...kernelAgentsDelegation({env:{},home}),fiduciaDellaCartellaFn:(f:string)=>cache.forFolder(f)}});
  /* before: the CLI as it was (no agentiDelega) */
  const old=await lane(t,{project,options:{fiduciaDellaCartellaFn:(f:string)=>cache.forFolder(f)}});
  const same=pc.rows.filter((r,i)=>JSON.stringify(r)===JSON.stringify(cli.rows[i])).length;
  console.log('A2B-PARITY',JSON.stringify({same,of:TASKS.length}));
  console.log('A2B-CARDS',JSON.stringify({after:cli.rows.map(r=>r.cards),before:old.rows.map(r=>r.cards)}));
  console.log('A2B-PREFIX',JSON.stringify({before:old.prefix,after:cli.prefix,pc:pc.prefix}));
  console.log('A2B-ROWS',JSON.stringify(cli.rows));
  assert.deepEqual(cli.rows,pc.rows);
  assert.equal(cli.prefix?.toolsHash,pc.prefix?.toolsHash,'the CLI offers the PC\'s tools, byte for byte');
  /* the coordination that asks: every delegation gets a card, never more than one per task */
  const cliAsk=await lane(t,{project,ask:true,options:{...kernelAgentsDelegation({env:{},home}),fiduciaDellaCartellaFn:(f:string)=>cache.forFolder(f)}});
  const oldAsk=await lane(t,{project,ask:true,options:{fiduciaDellaCartellaFn:(f:string)=>cache.forFolder(f)}});
  console.log('A2B-CARDS-ASK',JSON.stringify({after:cliAsk.rows.map(r=>r.cards),before:oldAsk.rows.map(r=>r.cards),afterTotal:cliAsk.rows.reduce((a,r)=>a+r.cards,0),beforeTotal:oldAsk.rows.reduce((a,r)=>a+r.cards,0)}));
  for(const r of [...cli.rows,...cliAsk.rows])assert.ok(r.cards<=1,`${r.task}: ${r.cards} cards`);
  assert.equal(cli.rows[2].children.length,3);assert.equal(cliAsk.rows[2].cards,1,'three in parallel, one card');
  assert.deepEqual(cli.rows[1].children[0].tools,['leggi','cerca'],'the person\'s profile limits the tools');
  assert.deepEqual(cli.rows[3].children[0].tools,['leggi'],'the trusted project profile is used');
  assert.equal(cli.rows[6].refused,true,'a profile nobody wrote is refused');
});
