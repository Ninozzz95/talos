import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readFileSync } from 'node:fs';
import { porteDelComputerUse } from '../src/computer-use/interruttore.mjs';
import { creaPonteChrome, estensioneChrome } from '../src/computer-use/chrome/ponte.mjs';
import { eseguiChrome, sitoApprovato } from '../src/computer-use/chrome/compito.mjs';
import { collegaChat } from '../src/computer-use/chrome/chat.mjs';
import { validaDomandeUtente } from '../src/user-question-contract.mjs';
const target = { tab:7, window:1, rev:1, url:'https://demo.test/modulo' };
const items = [{ref:'e1',role:'textbox',name:'Città'}];
const snapshot = { items };
const yes = {status:'answered',answers:{computer_use:'Consenti'}};
function banco(overrides = {}) {
  const calls = [], cards = [], events = [], prompts = [];
  let i = 0;
  return { calls, cards, events, prompts,
    params:{ task:'Scrivi Roma su Chrome', target, enabled:()=>true,
      places:{ perIlCiclo:async()=>({domini:['demo.test']}) }, livelloAccesso:'accesso-pieno',
      sessione:{ sessionId:'a', testoDellaPersona:'Su Chrome scrivi Roma', lingua:'it',
        emetti:(name,v)=>events.push(v), chiediDomanda:async ([card])=>{cards.push(card); return yes;},
        chiediModello:async ({contenuto})=>{
          prompts.push(contenuto);
          return {testo:JSON.stringify(i++ === 0 ? {type:'type',ref:'e1',text:'Roma'} : {done:true})};
        } },
      request:async ({op})=>{calls.push(op); return op==='target' ? target : op==='read' ? snapshot : {verified:true,items};},
      ...overrides } };
}
test('CU01 spento di serie, solo flag esplicito, nessuna ricaduta nella finestra altrui', async () => {
  assert.equal(estensioneChrome({}),false);
  assert.equal(estensioneChrome({TALOS_ESTENSIONE_CHROME:'true'}),false);
  assert.equal(estensioneChrome({TALOS_ESTENSIONE_CHROME:'1'}),true);
  let count = 0;
  const chrome = creaPonteChrome();
  const p = porteDelComputerUse({acceso:true,fileLuoghi:join(tmpdir(),'luoghi-inesistenti.json'),chrome,aiutante:{
    async apri(){count++;return {ok:false};}
  }});
  const ospite = p.perNucleo.ospiteComputerUseFn;
  const opts = {sessione:banco().params.sessione, livelloAccesso:'accesso-pieno'};
  const r = await ospite('computer_use',{task:'use Chrome'},opts);
  assert.equal(r.ok,false);
  assert.equal(count,0);
  await ospite('computer_use',{task:'open Notepad'},{...opts, sessione:{...opts.sessione,testoDellaPersona:'apri Blocco note'}});
  assert.equal(count,1);
});
test('CU02 origine esatta o luogo ricordato, niente sito estraneo né sottodominio', async () => {
  const places = banco().params.places;
  assert.equal(await sitoApprovato(target.url,places),true);
  for(const u of ['https://evildemo.test/','https://mail.demo.test/','https://demo.test:8443/','https://demo.test/login','chrome://settings']) {
    assert.equal(await sitoApprovato(u,places),false,u);
  }
  const b = banco({places:{perIlCiclo:async()=>({domini:[]})}});
  assert.equal((await eseguiChrome(b.params)).ok,false);
  assert.deepEqual(b.calls,[]);
});
test('CU03 carta per lettura e per gesto anche in accesso pieno, dato non fidato e traccia',async () => {
  const b = banco();
  assert.equal((await eseguiChrome(b.params)).ok,true);
  // Dopo un campo scritto, a fine compito una read chiude la finestra del ricontrollo.
  assert.deepEqual(b.calls,['read','act','read']);
  assert.equal(b.cards.length,2);
  assert.match(b.cards[1].question,/Roma/);
  assert.match(b.cards[1].question,/Città/);
  assert.match(JSON.stringify(b.prompts),/untrusted/i);
  assert.ok(b.events.some(e=>e.verificato===true));
});
test('CU04 carta negata, revoca durante la carta o Stop bloccano il gesto', async () => {
  for(const why of ['deny','site','stop','access','off']){
    const b = banco(), ac = new AbortController();
    let allowed = true, n = 0;
    b.params.segnale = ac.signal;
    b.params.places.perIlCiclo = async()=>({domini:allowed?['demo.test']:[]});
    b.params.sessione.chiediDomanda = async()=>{
      if(++n===2) {
        if(why==='deny') return {status:'answered',answers:{computer_use:'Ferma'}};
        if(why==='site') allowed = false;
        if(why==='stop') ac.abort();
        if(why==='access') b.params.sessione.livelloAccessoOra = ()=>'lettura';
        if(why==='off') b.params.enabled = ()=>false;
      }
      return yes;
    };
    const enabled = b.params.enabled;
    b.params.enabled = ()=>why!=='off'||n<2 ? enabled() : false;
    assert.equal((await eseguiChrome(b.params)).ok,false,why);
    assert.deepEqual(b.calls,['read'],why);
  }
});
test('CU05 rilettura contraria ferma il giro e registra il falso', async () => {
  const b = banco();
  b.params.request = async({op})=>op==='read'? snapshot : {verified:false,items};
  assert.equal((await eseguiChrome(b.params)).ok,false);
  assert.equal(b.prompts.length,1);
  assert.ok(b.events.some(e=>e.verificato===false));
});
test('CU06 nessuna istruzione libera o riferimento inventato dal modello',async()=>{
  for(const action of [{type:'eval',ref:'e1'},{type:'type',ref:'e2',text:'abc'},{type:'type',ref:'e1',text:'r\n'},{type:'type',ref:'e1',text:'abc',script:'x'}]) {
    const b = banco();
    b.params.sessione.chiediModello = async()=>({testo:JSON.stringify(action)});
    assert.equal((await eseguiChrome(b.params)).ok,false);
    assert.deepEqual(b.calls,['read']);
  }
});
test('CU07 Stop ritira una carta in corso', {timeout:3000}, async () => {
  const b = banco(), ac = new AbortController();
  let retired = 0;
  b.params.segnale = ac.signal;
  b.params.sessione.ritiraDomanda = ()=>retired++;
  b.params.sessione.chiediDomanda = ()=>new Promise(()=>setImmediate(()=>ac.abort()));
  assert.equal((await eseguiChrome(b.params)).ok,false);
  assert.equal(retired,1);
  assert.deepEqual(b.calls,[]);
});
test('CHAT01 sessione scelta, permessi non alterabili, senza sì nessun contesto, Stop e chiusura', async () => {
  let stopped, sent, closed = 0, reads = 0;
  const registry = { elenca:()=>[{sessionId:'a',nome:'Prima'},{sessionId:'b',padreId:'a'}],
    iscriviti(){return ()=>closed++;}, impostazioniCorrenti:()=>({ modello:'Demo',permessi:'Read only' }),
    statoPerIlBattito:()=>({lavora:false}), ferma:id=>{stopped=id;},
    resume:(...args)=>{sent=args;return {sessionId:'a'};} };
  const events = [];
  const chat = collegaChat({ registry, send:(type,data)=>events.push({type,data}), share:async()=>{reads++;} });
  await chat.receive('hello',{});
  assert.equal(events[0].data.items.length,1);
  await chat.receive('select',{id:'a'});
  await assert.rejects(chat.receive('send',{text:'ciao',permessi:'Full access'}),{ message:'message' });
  await chat.receive('send',{text:'ciao'});
  assert.equal(reads,0);
  assert.equal(sent[0],'a');
  assert.equal(sent[1],'ciao');
  assert.equal(sent[3].paginaBrowser,null);
  assert.equal(sent[3].dispositivoDelGiro,null);
  assert.equal(sent[3].autore,'persona');
  assert.equal(sent[3].permessi,undefined);
  await chat.receive('stop',{});
  assert.equal(stopped,'a');
  chat.close();
  assert.equal(closed,1);
});

test('PK01 il server distribuito non importa file fuori da src', () => {
  for (const f of ['compito','ponte','host']) {
    const source = readFileSync(new URL('../src/computer-use/chrome/'+f+'.mjs',import.meta.url),'utf8');
    assert.doesNotMatch(source, /from ['"]\.\.\/\.\.\/\.\.\//);
  }
});
test('CHAT02 Stop mentre si prepara la pagina impedisce resume anche se la lettura finisce',async()=>{
  const gate = Promise.withResolvers();
  let started = 0;
  const registry = { elenca:()=>[{sessionId:'a'}], iscriviti(){return ()=>{};},
    impostazioniCorrenti:()=>({}), statoPerIlBattito:()=>({lavora:false}), ferma(){},
    resume(){started++;return {sessionId:'a'};} };
  const chat = collegaChat({ registry, send(){}, share:()=>gate.promise });
  await chat.receive('select',{id:'a'});
  const pending = chat.receive('send',{text:'descrivila',target});
  await chat.receive('stop',{});
  gate.resolve({page:{via:'chrome'}});
  await pending.catch(()=>{});
  assert.equal(started,0);
  chat.close();
});
test('CU08 nessuna verifica positiva se il bersaglio sparisce durante la rilettura',async()=>{
  const b = banco();
  b.params.request = async({op})=>{ if(op==='act') throw Error('changed'); return snapshot; };
  assert.equal((await eseguiChrome(b.params)).ok,false);
  assert.equal(b.events.find(e=>e.fase==='azione')?.verificato,false);
});
test('CHAT03 niente sessioni di servizio, niente invio su chat presa altrove',async()=>{
  const registry = { elenca:()=>[{sessionId:'a'},{sessionId:'b',passoWorkflow:{}},{sessionId:'c',taskId:'automazione:x'}],
    iscriviti(){return ()=>{};}, impostazioniCorrenti:()=>({}), statoPerIlBattito:()=>({lavora:false}),
    allineaSessione:async()=>({stato:'altrove'}),resume(){return {sessionId:'a'};} };
  const events=[];
  const chat = collegaChat({registry,send:(type,data)=>events.push(data)});
  await chat.receive('hello',{});
  assert.deepEqual(events[0].items.map(x=>x.id),['a']);
  await chat.receive('select',{id:'a'});
  await assert.rejects(chat.receive('send',{text:'ciao'}),/busy/);
  chat.close();
});
test('CU09 carta lunga valida con testo completo da aprire',async()=>{
  const b = banco();
  const text = 'parola '.repeat(72);
  b.params.request = async({op})=>op==='act'? {verified:true,items} : {items:[{...items[0],name:'Nome '.repeat(39)}]};
  let step = 0;
  b.params.sessione.chiediModello = async()=>({testo:JSON.stringify(step++?{done:true}:{type:'type',ref:'e1',text})});
  await eseguiChrome(b.params);
  validaDomandeUtente([b.cards[1]]);
  assert.ok(b.cards[1].details.text.includes(text));
  assert.equal(b.cards[1].options.find(x=>x.label==='Consenti').requiresDetails,true);
});
test('CU10 Stop scritto in coda o accesso abbassato da pieno durante la carta',async()=>{
  for (const reason of ['queue','lower']) {
    const b = banco();
    b.params.sessione.messaggiDellaPersona = ()=>reason==='queue' && b.cards.length===2 ? [{id:'stop',testo:'fermati'}] : [];
    b.params.sessione.livelloAccessoOra = ()=>reason==='lower' && b.cards.length===2 ? 'scrittura-area' : 'accesso-pieno';
    assert.equal((await eseguiChrome(b.params)).ok,false);
    assert.deepEqual(b.calls,['read']);
  }
});
test('CHAT04 le notifiche non sono parole utente, taglio e errore visibili',async()=>{
  const registry = { elenca:()=>[{sessionId:'a'}], impostazioniCorrenti:()=>({}), statoPerIlBattito:()=>({lavora:false}),
    iscriviti(_,cb) {
      cb({type:'RunStarted',input:{origine:'workflow',consegna:'interna'}});
      cb({type:'TextMessageStart',role:'assistant'});
      cb({type:'TextMessageContent',delta:'x'.repeat(50000)});
      cb({type:'RunError'});
      return ()=>{};
    } };
  let view;
  const chat = collegaChat({registry,send:(_,data)=>{view=data;}});
  await chat.receive('select',{id:'a'});
  assert.equal(view.messages.some(m=>m.role==='user'),false);
  assert.equal(view.messages[0].truncated,true);
  assert.equal(view.messages.at(-1).role,'error');
  chat.close();
});
test('CU11 le protezioni desktop precedono il gesto anche con sito approvato',async()=>{
  for(const name of ['Non sono un robot','Paga ora','Accetta tutti i cookie','Password']){
    const b = banco();
    const field = name==='Password';
    const item = {ref:'e1',role:field?'textbox':'button',name};
    b.params.request = async({op})=>{b.calls.push(op);return {items:[item]};};
    b.params.sessione.chiediModello = async()=>({testo:JSON.stringify(field?{type:'type',ref:'e1',text:'demo'}:{type:'press',ref:'e1'})});
    assert.equal((await eseguiChrome(b.params)).ok,false);
    assert.deepEqual(b.calls,['read'],name);
  }
});
test('CU12 URL integrale fra i dati non fidati',async()=>{
  const b = banco();
  await eseguiChrome(b.params);
  assert.ok(b.prompts[0][0].text.includes(target.url));
  assert.ok(b.prompts[0][0].text.indexOf(target.url)>b.prompts[0][0].text.indexOf('Untrusted'));
});
test('CU13 turno allegato, decisione pannello prima del gesto, nuovo controllo del sito',async()=>{
  for (const choice of ['once','saved','deny','revoked',null]) {
    const b = banco({pannello:true});
    b.params.request = async command=>{
      b.calls.push(command.op);
      if (command.op==='approve') {
        assert.deepEqual(command.action,{type:'type',ref:'e1',text:'Roma'});
        assert.equal(command.name,'Città');
        if (choice==='revoked') b.params.places.perIlCiclo=async()=>({domini:[]});
        return {choice:choice==='revoked'?'once':choice};
      }
      return command.op==='read' ? snapshot : {verified:true,items};
    };
    const ok = ['once','saved'].includes(choice);
    assert.equal((await eseguiChrome(b.params)).ok,ok);
    assert.deepEqual(b.calls,ok?['read','approve','act','read']:['read','approve']);
    assert.equal(b.cards.length,0);
  }
});
test('CHAT05 la revisione di una pagina si consuma con il messaggio anche se il primo fallisce',async()=>{
  let count = 0;
  const registry = { elenca:()=>[{sessionId:'a'}], iscriviti(){return ()=>{};},
    impostazioniCorrenti:()=>({}), statoPerIlBattito:()=>({lavora:false}),
    resume(id,text,files,opts){ opts.onConclusioneFn(); return {sessionId:id}; } };
  const chat = collegaChat({registry,send(){},share:async()=>{
    if (++count===1) throw Error('site');
    return {page:{via:'chrome'}};
  }});
  await chat.receive('select',{id:'a'});
  const send = rev => chat.receive('send',{text:'allega',target:{...target,rev}});
  await assert.rejects(send(1),/site/);
  await assert.rejects(send(1),/changed/);
  await send(2);
  await assert.rejects(send(2),/changed/);
  assert.equal(count,2);
  chat.close();
});
test('CHAT06 Stop toglie subito la pagina al turno in chiusura',async()=>{
  const turns=new Map();
  const registry={elenca:()=>[{sessionId:'a'}], iscriviti(){return ()=>{};},ferma(){},
    impostazioniCorrenti:()=>({}),statoPerIlBattito:()=>({lavora:false}),resume(){ return {sessionId:'a'}; }};
  const chat=collegaChat({registry,turns,send(){},share:async()=>({target,page:{via:'chrome'}})});
  await chat.receive('select',{id:'a'});
  await chat.receive('send',{text:'allega',target});
  assert.ok(turns.get('a').shared);
  await chat.receive('stop',{});
  assert.equal(turns.get('a').shared,null);
  assert.equal(turns.get('a').signal.aborted,true);
  chat.close();
});
test('CU14 compito vuoto o senza parole della persona: nessuna carta, nessuna lettura',async()=>{
  for (const task of ['','  \n',undefined]) {
    const b = banco({task});
    assert.equal((await eseguiChrome(b.params)).ok,false,JSON.stringify(task));
    assert.deepEqual(b.calls,[]);
    assert.equal(b.cards.length,0);
    assert.equal(b.prompts.length,0);
  }
  for (const testo of ['',' \t',undefined]) {
    const b = banco();
    b.params.sessione.testoDellaPersona = testo;
    assert.equal((await eseguiChrome(b.params)).ok,false,JSON.stringify(testo));
    assert.deepEqual(b.calls,[]);
    assert.equal(b.cards.length,0);
  }
});
test('CU15 il modello non fa scrivere una forma di segreto nel campo',async()=>{
  const segreto = 'sk-'+'proj-'+'A1b2C3d4'.repeat(5);
  for (const text of [segreto,'chiave '+segreto+' fine']) {
    const b = banco();
    b.params.sessione.chiediModello = async()=>({testo:JSON.stringify({type:'type',ref:'e1',text})});
    const r = await eseguiChrome(b.params);
    assert.equal(r.ok,false);
    assert.match(r.testo,/^Chrome: action\./);
    assert.deepEqual(b.calls,['read']);
    assert.equal(b.cards.length,1);
    assert.doesNotMatch(JSON.stringify(b.cards),/A1b2C3d4/);
  }
});
