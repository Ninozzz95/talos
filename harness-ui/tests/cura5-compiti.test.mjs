import assert from 'node:assert/strict';
import test from 'node:test';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';
import { chiaviDagliArgomenti } from '../src/llama-router-supervisor.mjs';
import { creaAperturaCondivisa } from '../src/apertura-condivisa.mjs';
import { bancoLocale } from './aiuto/cure-locali.mjs';

function trasporto(capace = true) {
  const aperture = [], invii = [];
  let pronto = false, sonde = 0;
  const invia = async (url,opt) => {
    invii.push({url,body:opt.body});
    return Response.json({ choices: [{ message:{role:'assistant',content:'ok'},finish_reason:'stop' }] });
  };
  const fetch = creaFetchMultiProvider(invia,{ dipendenze: {
    leggiChiave: () => 'dummy', leggiRuntime: () => ({ endpoint:'http://127.0.0.1:1234/v1' }),
    localePronto: () => pronto, chiamaLocale: invia,
    avviaLocale: async (_,o) => { pronto = true; aperture.push(o.anticipo); },
    ragionamentoLocaleDisponibile: () => { sonde++; return capace; },
  } });
  async function manda(content,extra={}) {
    const body = JSON.stringify({ model:'local:m', messages:[{role:'user',content}], ...extra });
    const url = 'https://openrouter.ai/api/v1/chat/completions';
    await (await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body})).text();
    return { mandato: invii.at(-1), originale:{url,body}, corpo: JSON.parse(invii.at(-1).body) };
  }
  return { manda, aperture, sonde:()=>sonde };
}

test('C5-01 decide dal compito al primo avvio, cambia il budget a caldo senza riaprire', async () => {
  for (const [compito, budget, anticipo] of [
    ['Rinomina cartellaScratch ovunque e ricopia il file',0,'alternativo'],
    ['Leggi src/main.js e cerca il nome',256,'predefinito'],
    ['Analizza il problema e dimostra perché succede',-1,'spento'],
    ['Traduci questa frase in inglese',0,'spento'],
  ]) {
    const { manda, aperture } = trasporto();
    const r = await manda(compito);
    assert.deepEqual(aperture,[anticipo]);
    assert.equal(r.corpo.thinking_budget_tokens,budget);
    assert.equal(Object.hasOwn(r.corpo,'anticipo'),false);
    assert.equal((await manda('Rename foo to bar everywhere')).corpo.thinking_budget_tokens,0);
    assert.equal(aperture.length,1);
  }
});
test('C5-02 priorità esplicita, limiti di uscita, capacità sconosciuta e dati degli strumenti', async () => {
  const q = 'Leggi il file';
  for (const extra of [{reasoning:{effort:'high'}},{reasoning_effort:'low'},{reasoning_budget_tokens:88},{chat_template_kwargs:{enable_thinking:true}},{thinking_budget_tokens:123}]) {
    const { corpo } = await trasporto().manda(q,extra);
    assert.equal(corpo.thinking_budget_tokens,extra.thinking_budget_tokens);
  }
  assert.equal((await trasporto(false).manda(q)).corpo.thinking_budget_tokens,undefined);
  assert.equal((await trasporto(false).manda(q,{reasoning_effort:'none'})).corpo.thinking_budget_tokens,0);
  assert.equal((await trasporto().manda(q,{max_tokens:100})).corpo.thinking_budget_tokens,25);
  const messages = [{role:'user',content:q},{role:'tool',content:'rename rewrite all everywhere'}];
  assert.equal((await trasporto().manda(q,{messages})).corpo.thinking_budget_tokens,256);
});
test('C5-03 cloud OpenRouter immutato byte per byte, zero sonde locali, nessuna leva neanche su Ollama/LM Studio', async () => {
  const { manda, aperture, sonde } = trasporto();
  for (const model of ['vendor/model','openrouter:vendor/model','ollama:m','lmstudio:m']) {
    const { mandato, originale, corpo } = await manda('Rename all text',{model,tools:[],stream:false});
    if (model==='vendor/model' || model.startsWith('openrouter:')) assert.deepEqual(mandato,originale);
    assert.equal(Object.hasOwn(corpo,'thinking_budget_tokens'),false);
    assert.equal(Object.hasOwn(corpo,'anticipo'),false);
  }
  assert.equal(sonde(),0);
  assert.deepEqual(aperture,[]);
});
test('C5-04 anticipo reale nei parametri di avvio e nei preset, non memorizzato col fitter, binario vecchio protetto', async t => {
  const { apri, sup, modelPath } = bancoLocale(t);
  for(const [anticipo,valori] of [['spento',[]],['predefinito',['24','48','64']],['alternativo',['16','16','256']]]) {
    const {args,stato} = await apri(65536,anticipo);
    assert.equal(args.includes('--spec-type'),valori.length>0);
    assert.equal(stato.ragionamentoDisponibile,true);
    const p = Object.fromEntries(chiaviDagliArgomenti((await sup.sceltePerIlRouter({modelPath,contextLength:65536,anticipo})).argomenti));
    for (const [i,k] of ['match','min','max'].entries()) {
      const flag = 'spec-ngram-mod-n-'+k;
      assert.equal(p[flag],valori[i]);
      const j = args.indexOf('--'+flag);
      assert.equal(j<0 ? undefined : args[j+1],valori[i]);
    }
  }
  const vecchio = bancoLocale(t,{ help:'--other' });
  const {args,stato} = await vecchio.apri(65536,'alternativo');
  assert.equal(args.some(v=>v.startsWith('--spec')),false);
  assert.notEqual(stato.ragionamentoDisponibile,true);
});
test('C5-05 due chat condividono la prima scelta di avvio',async () => {
  const visti=[];
  const a=creaAperturaCondivisa({apri:async (_,o)=>{visti.push(o.anticipo);return true;}});
  await Promise.all(['alternativo','spento'].map(anticipo=>a.apri('m',{anticipo,coda:true})));
  assert.deepEqual(visti,['alternativo']);
});
test('C5-06 compiti/min conta tutti i tempi, scarta troncamenti, fallimenti ed errori', async () => {
  const { compitiAlMinuto } = await import('../scripts/banco-cure-locali.mjs');
  const ok={riuscito:true,ms:10000};
  assert.equal(compitiAlMinuto([ok,ok,{...ok,tagliata:true},{...ok,errore:'HTTP'},{riuscito:false,ms:20000}]),2);
  assert.equal(compitiAlMinuto([{...ok,riuscito:false}]),0);
  for(const righe of [[],[ok,{riuscito:true}],[{...ok,ms:0}]]) assert.equal(compitiAlMinuto(righe),null);
});

test('C5-07 tutte le celle provano gli stessi tre compiti, risposte vuote e troncate mai promosse', async ()=>{
  const {eseguiCura}=await import('../scripts/banco-cure-locali.mjs');
  const righe=[], budget=new Set();
  const crea=()=>({
    start:async ({anticipo,contextLength})=>({anticipo,windowTokens:contextLength,ragionamentoDisponibile:true}),
    request:async (_,init)=>{
      budget.add(JSON.parse(init.body).thinking_budget_tokens);
      return Response.json({choices:[{message:{content:''},finish_reason:'length'}]});
    },
    stop:async ()=>{},
  });
  const ok=await eseguiCura({cura:5,crea,modello:'m',ripetizioni:3,scrivi:r=>righe.push(r),originale:'cartellaScratch'});
  const celle=righe.filter(r=>r.etichetta==='compiti-minuto');
  assert.equal(ok,false);
  assert.equal(celle.length,9);
  assert.equal(new Set(celle.map(r=>r.anticipo+'/'+r.ragionamento)).size,9);
  assert.equal(celle.every(r=>r.compitiAlMinuto===0 && r.tentativi===9),true);
  assert.deepEqual(budget,new Set([0,256,-1]));
});

test('C5-08 disattivare ngram globalmente non spegne i budget su una build con capacità nota',async t=>{
  const {apri}=bancoLocale(t,{speculativaNgram:'off'});
  const {args,stato}=await apri(65536,'alternativo');
  assert.equal(args.includes('--spec-type'),false);
  assert.equal(stato.ragionamentoDisponibile,true);
});
test('C5-09 il router dichiara il profilo che arriva davvero al figlio',async t=>{
  const {createLlamaRouterSupervisor}=await import('../src/llama-router-supervisor.mjs');
  const {creaRouterFinto}=await import('./aiuto/router-finto.mjs');
  for(const [help,atteso] of [['--other','spento'],['--spec-type none,ngram-mod','auto']]) {
    const {sup,modelPath,binaryPath}=bancoLocale(t,{help});
    const {spawnImpl,fetchImpl,portAllocator}=creaRouterFinto();
    const router=createLlamaRouterSupervisor({standalone:sup,binaryPath,spawnImpl,fetchImpl,portAllocator,
      presetFile:modelPath+'.ini',pollIntervalMs:1,uccidiAlbero:async f=>f.kill('SIGTERM')});
    try {
      const stato=await router.start({modelPath,modelId:'prova',contextLength:65536,anticipo:'alternativo'});
      assert.equal(stato.anticipo,atteso);
    } finally { await router.chiudi(); }
  }
});

test('C5-10 matrice positiva e prova in senso contrario su un solo argomento, incluse tutte le durate',async ()=>{
  const {eseguiCura}=await import('../scripts/banco-cure-locali.mjs');
  for(const sbagliata of [false,true]) {
    const righe=[];
    const crea=()=>({
      start:async ({anticipo,contextLength})=>({anticipo,windowTokens:contextLength,ragionamentoDisponibile:true}),
      request:async (_,init)=>{
        const {tools}=JSON.parse(init.body);
        const name=tools?.at(-1)?.function.name;
        const dati=name==='write_file'?{path:'src/scratch.mjs',content:'scratchFolder'}:{city:sbagliata?'Paris':'Rome'};
        const message=!name?{content:'3792'}:{tool_calls:[{id:'1',type:'function',function:{name,arguments:JSON.stringify(dati)}}]};
        return Response.json({choices:[{message,finish_reason:name?'tool_calls':'stop'}],timings:{predicted_n:16}});
      },
      stop:async ()=>{},
    });
    const ok=await eseguiCura({cura:5,crea,modello:'m',ripetizioni:3,scrivi:r=>righe.push(r),originale:'cartellaScratch'});
    assert.equal(ok,!sbagliata);
    // C5-11 the two rates come from exactly the measured cells, one task of each kind per repetition.
    const confronto=righe.find(r=>r.etichetta==='confronto-compiti');
    assert.ok(confronto);
    for (const [k,scelte] of [['prima',['predefinito/acceso','predefinito/acceso','predefinito/acceso']],
      ['dopo',['spento/acceso','predefinito/limitato','alternativo/spento']]]) {
      const scelteReali=righe.filter(r=>r.etichetta==='compito' && !r.riscaldamento
        && scelte[['analisi','lettura','copia'].indexOf(r.nome)]===r.anticipo+'/'+r.ragionamento);
      assert.equal(scelteReali.length,9);
      assert.equal(confronto[k],60000*(sbagliata?6:9)/scelteReali.reduce((a,r)=>a+r.ms,0));
    }
    for(const c of righe.filter(r=>r.etichetta==='compiti-minuto')) {
      const tempi=righe.filter(r=>r.etichetta==='compito' && !r.riscaldamento && c.anticipo===r.anticipo && c.ragionamento===r.ragionamento);
      assert.equal(c.riusciti,sbagliata?6:9);
      assert.equal(c.compitiAlMinuto,60000*c.riusciti/tempi.reduce((a,r)=>a+r.ms,0));
    }
  }
});

test('C5-12 il template riceve la scelta, anche se il valore predefinito del modello è spento',async()=>{
  for (const [q,flag] of [['Compute an integral',true],['Rinomina il progetto',false],['Leggi il file',true]]) {
    const {corpo}=await trasporto().manda(q,{chat_template_kwargs:{lingua:'it'}});
    assert.deepEqual(corpo.chat_template_kwargs,{lingua:'it',enable_thinking:flag});
  }
});

test('C5-13 anticipo e budget seguono l’ultima richiesta utente anche dopo la risposta di uno strumento', async () => {
  const { manda, aperture } = trasporto();
  const messages = [
    { role: 'user', content: 'Analizza il problema e dimostra perché succede' },
    { role: 'assistant', content: 'Ho trovato la causa.' },
    { role: 'user', content: 'Ora rinomina la cartella in archivio' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'leggi', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'Leggi i file e cerca il nome' },
  ];
  const { corpo } = await manda(null, { messages });
  assert.deepEqual(aperture, ['alternativo']);
  assert.equal(corpo.thinking_budget_tokens, 0);
  assert.equal(corpo.chat_template_kwargs.enable_thinking, false);
});

test('C5-14 supports_thinking falso in /props prevale su </think> e impedisce l’invio dei due parametri', async t => {
  for (const supporta of [true, false]) {
    const { apri } = bancoLocale(t, { capacitaTemplate: { supports_thinking: supporta } });
    const { stato } = await apri();
    assert.equal(stato.ragionamentoDisponibile === true, supporta);
    const { corpo } = await trasporto(stato.ragionamentoDisponibile === true).manda('Leggi il file');
    assert.equal(corpo.thinking_budget_tokens, supporta ? 256 : undefined);
    assert.deepEqual(corpo.chat_template_kwargs, supporta ? { enable_thinking: true } : undefined);
  }
});
