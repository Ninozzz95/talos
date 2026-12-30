/*
 * Whose a turn is, from the terminal (review of 20/12/2026): what the person writes in front of the screen is the computer's, and takes away
 * the phone's blocked folders and cards, also after a restart. ⛔ Nobody else may say so from here: `talos -p`, a command, a program on
 * stream-json and a resume without a message leave the turn whose it was. A phone hosted by the terminal never passes here: it goes to the
 * kernel's own routes with its device (remote/host.ts). The real facade on the real registry; only the model is missing.
 */
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test,{type TestContext} from 'node:test';
import {createSessionRegistry} from '../../../harness-ui/src/session-registry.mjs';
import {createInProcessCall} from '../../src/remote/host.ts';
import {createSessionFacade} from '../../src/runtime/session-facade.ts';
import {removeTemp,withCleanup} from '../support/remove-temp.ts';

const PHONE='abcd1234efgh5678';
const wait=(ms=60)=>new Promise(done=>setTimeout(done,ms));
const repoRoot=realpathSync.native(join(import.meta.dirname,'..','..','..'));

function bench(t:TestContext){
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'talos-who-steers-')));
  const [store,project,secret]=['store','project','secret'].map(name=>{const dir=join(root,name);mkdirSync(dir);return dir;}) as [string,string,string];
  const turns:any[]=[],registries:any[]=[];
  const b:any={turns};
  const born=()=>{
    b.registry=createSessionRegistry({modello:'m',chiave:'k',cartellaStore:store,cartellaEsisteFn:()=>true,fiduciaDellaCartellaFn:()=>true,guardaWorkspaceFn:()=>()=>{},
      bloccateDelDispositivoFn:async(id:string)=>id===PHONE?[secret]:[],
      preparaEsecuzioneFn:(id:string)=>({cartella:project,comandoProva:null,task:{id,consegna:'x'}}),
      preparaEsecuzioneLiberaFn:(_c:unknown,x:any)=>({cartella:x.cartellaLibera,comandoProva:null,task:{consegna:x.consegna,consegnaCorta:x.consegna}}),
      avviaSessioneFn:(input:any)=>{
        turns.push(input);const runId=`r${turns.length}`;input.onEvento({type:'RunStarted',threadId:'t',runId});
        return new Promise(done=>{input.end=()=>{input.onEvento({type:'RunFinished',threadId:'t',runId,outcome:{type:'success'},result:{}});
          done({ok:true,esito:{detto:'ok',comeFinita:'concluso',messaggiFinali:[...(input.messaggiIniziali??[{role:'system',content:'s'},{role:'user',content:'x'}]),{role:'assistant',content:'ok'}]}});};});
      }} as any);
    registries.push(b.registry);
  };
  /** the terminal's facade: with the person in front (the screen), or with nobody (`talos -p`, a command) */
  b.facade=(nobodyInFront=false)=>createSessionFacade(b.registry,{model:'m',origin:'talos-cli',nobodyInFront});
  b.end=async()=>{turns.at(-1).end();await b.registry.attendiAssestamento?.(b.id);await wait();};
  b.restart=async()=>{await wait();born();await b.registry.ripristina();};
  /** the phone, hosted by this terminal: the very call of remote/host.ts */
  b.phone=async(path:string,body:unknown)=>{const {call}=await createInProcessCall({repoRoot,registry:b.registry});
    return call({metodo:'POST',percorso:`/api/v1/sessions/${b.id}/${path}`,corpo:body,origineRemota:{tipo:'telefono',nome:'Pixel',dispositivoId:PHONE}} as any);};
  /** [a phone's folders are blocked, a research starts without a card] */
  b.whose=async()=>{const turn=turns.at(-1);assert.deepEqual(await turn.percorsiBloccatiFn(),turn.percorsiBloccatiFn.attiva()?[secret]:[]);return turn.percorsiBloccatiFn.attiva()?'phone':turn.onRicercaAvvia.senzaCartaFn()?'computer':'computer, with cards';};
  t.after(()=>withCleanup(async()=>{for(const turn of turns)turn.end();for(const r of registries)await r.chiudi?.({attesaMassimaMs:500});await wait();},()=>removeTemp(root)));
  born();b.id=b.registry.avvia('task',{permessiScelto:'Full access',modalitaOperativaScelta:'normale',dispositivoDelGiro:null}).sessionId;
  /** the phone writes and its turn runs */
  b.phoneTurn=async()=>{await b.end();await b.phone('resume',{messaggio:'from the phone'});assert.equal(await b.whose(),'phone');};
  return b;
}
/** the turn is told that a person wrote its words */
const bySomeone=(b:any)=>b.turns.at(-1).task?.autore==='persona';
const lost=async(b:any)=>{assert.equal(b.registry.resume(b.id,null)?.erroreAvvio,undefined);};

test('WS-01 the person writes on the screen after a phone\'s turn: the turn is the computer\'s, and stays so after two restarts',async t=>{
  for(const cut of[false,true]){
    const b=bench(t);await b.phoneTurn();if(cut)await b.restart();else await b.end();
    await b.facade().resume(b.id,'from the keyboard');assert.equal(await b.whose(),'computer',`cut ${cut}`);assert.equal(bySomeone(b),true);
    for(const n of[1,2]){await b.restart();await lost(b);assert.equal(await b.whose(),'computer',`cut ${cut}, restart ${n}`);}
  }
});

test('WS-02 CONTRARY: nobody in front, or no message, and the turn stays the phone\'s',async t=>{
  for(const[nobody,text]of[[true,'a script'],[false,undefined],[false,'   '],[true,undefined]]as const){
    const b=bench(t);await b.phoneTurn();await b.restart();
    await b.facade(nobody).resume(b.id,text);assert.equal(await b.whose(),'phone',`${nobody} ${text}`);assert.equal(bySomeone(b),false,`${nobody} ${text}`);
    await b.restart();await lost(b);assert.equal(await b.whose(),'phone',`${nobody} ${text}, after a restart`);
  }
});

test('WS-03 a message that waited in the terminal\'s own queue starts a turn of the computer, but a phone may have acted since: the cards stay',async t=>{
  const b=bench(t);await b.phoneTurn();await b.end();
  await b.facade().resume(b.id,'typed before',undefined,{waited:true});assert.equal(await b.whose(),'computer, with cards');
  await b.end();await b.facade().resume(b.id,'typed now');assert.equal(await b.whose(),'computer');
});

test('WS-04 queue and steer on the phone\'s turn: the person\'s give the turn back when theirs starts, nobody\'s never',async t=>{
  for(const nobody of[false,true])for(const first of[false,true]){
    const b=bench(t);await b.phoneTurn();const f=b.facade(nobody),said=`nobody ${nobody}, queued before ${first}`;
    if(first){await f.queueMessage!(b.id,'queued');assert.ok(b.turns.at(-1).codaMessaggiFn());assert.equal(await b.whose(),'phone',said);}
    await f.steer(b.id,'go left');assert.equal(await b.whose(),'phone',said);
    const n=b.turns.length;await b.end();await wait();assert.equal(b.turns.length,n+1,said);
    assert.equal(await b.whose(),nobody?'phone':'computer',said);
  }
});

test('WS-05 CONTRARY: a phone hosted by the terminal never gets a turn without its folders, whatever it does after the person',async t=>{
  for(const[path,body]of[['resume',{messaggio:'again'}],['redirect',{messaggio:'again'}]]as const){
    const b=bench(t);await b.phoneTurn();await b.end();await b.facade().resume(b.id,'from the keyboard');
    if(path==='resume')await b.end();
    await b.phone(path,body);
    if(path==='redirect'){const n=b.turns.length;await b.end();await wait();assert.equal(b.turns.length,n+1);}
    assert.equal(await b.whose(),'phone',path);await b.restart();await lost(b);assert.equal(await b.whose(),'phone',`${path}, after a restart`);
  }
  const b=bench(t);await b.phoneTurn();await b.facade().steer(b.id,'left');await b.phone('queue',{messaggio:'and then'});await b.end();await wait();
  assert.equal(await b.whose(),'phone','it acted after the person');
});
