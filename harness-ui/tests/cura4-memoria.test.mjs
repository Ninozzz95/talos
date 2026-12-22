import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFileSync } from 'node:fs';
import { bancoLocale } from './aiuto/cure-locali.mjs';
import { chiaviDagliArgomenti } from '../src/llama-router-supervisor.mjs';

const leggi = (a,k) => a.includes(k) ? a[a.indexOf(k)+1] : null;
const lotto = a => [leggi(a,'-b'),leggi(a,'-ub')];

test('C4-01 sweep 16K/32K/64K, lotti identici alla sonda e al processo, KV e livelli seguono la libera anche al ritorno', async t => {
  const { apri, dati, fit, scheda } = bancoLocale(t);
  for (const n of [16384,32768,65536]) {
    for (const [mib,b,ub,kv,ngl] of [[15000,4096,2048,'f16','99'],[7000,2048,2048,'f16','99'],[4000,2048,1024,'q8_0','99'],
      [2000,2048,512,'q8_0',null],[0,2048,512,'q8_0',null],[15000,4096,2048,'f16','99']]) {
      dati.libera = mib;
      const { args } = await apri(n);
      assert.deepEqual(lotto(args),[String(b),String(ub)]);
      assert.equal(scheda.liberaMiB(),mib);
      assert.deepEqual(lotto(fit.at(-1)),lotto(args));
      assert.equal(leggi(fit.at(-1),'-c'),String(n));
      assert.equal(leggi(args,'--cache-type-k'),kv);
      assert.equal(leggi(args,'--cache-type-v'),kv);
      assert.equal(leggi(args,'-ngl'),ngl);
      assert.equal(leggi(args,'--load-mode'),ngl ? 'none' : null);
      if(kv==='q8_0') assert.equal(leggi(fit.at(-1),'-ctv'),kv);
    }
  }
});
test('C4-02 ricontrolla anche nella stessa fascia, a file sostituito e dopo OOM, riusa a condizioni identiche', async t => {
  const { apri, dati, fit, modelPath, binaryPath } = bancoLocale(t);
  await apri();
  await apri();
  assert.equal(fit.length,1);
  dati.libera -= 256;
  await apri();
  assert.equal(fit.length,2);
  for (const path of [binaryPath,modelPath]) { appendFileSync(path,'2'); await apri(); }
  assert.equal(fit.length,4);
  dati.oom = true;
  await assert.rejects(apri(),{code:'RUNTIME_OUT_OF_MEMORY'});
  dati.oom = false;
  await apri();
  assert.equal(fit.length,5);
});
test('C4-03 il router riceve gli stessi lotti e con memoria ignota resta il percorso precedente', async t => {
  const { apri, dati, sup, modelPath } = bancoLocale(t);
  await apri();
  const scelte = await sup.sceltePerIlRouter({modelPath,contextLength:65536});
  const p = Object.fromEntries(chiaviDagliArgomenti(scelte.argomenti));
  assert.deepEqual([p['batch-size'],p['ubatch-size']],['4096','2048']);
  dati.libera = null;
  assert.deepEqual(lotto((await apri()).args),[null,null]);
});
test('C4-04 riduce il microbatch prima di sacrificare la residenza completa', async t => {
  const { apri, fit } = bancoLocale(t,{fit: a => leggi(a,'-ub')==='512' ? '-ngl all' : '-ngl 3'});
  const { args } = await apri();
  assert.deepEqual(lotto(args),['2048','512']);
  assert.deepEqual(lotto(fit.at(-1)),lotto(args));
  assert.equal(leggi(args,'--cache-type-v'),'f16');
});
test('C3-06 firma speciale stabile solo attraverso la finestra, firma ordinaria sempre stretta', async t => {
  const { apri, modelPath, dati } = bancoLocale(t);
  const a = (await apri()).stato, b = (await apri(98304)).stato;
  assert.match(a.firmaMigrazione,/^[a-f0-9]{64}$/u);
  assert.notEqual(a.firmaScheda,b.firmaScheda);
  assert.equal(a.firmaMigrazione,b.firmaMigrazione);
  dati.libera = 4000;
  assert.notEqual(a.firmaMigrazione,(await apri()).stato.firmaMigrazione);
  dati.libera = 15000;
  appendFileSync(modelPath,'changed');
  assert.notEqual(a.firmaMigrazione,(await apri()).stato.firmaMigrazione);
});

test('C4-05 banco incrocia tre finestre, quattro lotti, due cache e scelta automatica',async ()=>{
  const {eseguiCura}=await import('../scripts/banco-cure-locali.mjs');
  const corse=[];
  const crea=({lottoBanco,kvBanco})=>({
    start:async ({contextLength})=>({windowTokens:contextLength,parametriLocali:{liberaMiB:8000,batch:lottoBanco?.[0]??2048,ubatch:lottoBanco?.[1]??1024,kv:kvBanco??'f16',livelli:99}}),
    request:async ()=>Response.json({choices:[{message:{content:'READY'},finish_reason:'stop'}],timings:{prompt_n:5000,prompt_ms:12}}),
    stop:async ()=>{},
  });
  await eseguiCura({cura:4,crea,modello:'m',ripetizioni:3,scrivi:r=>corse.push(r)});
  const righe=corse.filter(r=>r.etichetta==='lotti' && !r.riscaldamento);
  assert.equal(righe.length,81);
  assert.deepEqual([...new Set(righe.map(r=>r.finestra))].sort(),[16384,32768,65536]);
  assert.equal(new Set(righe.map(r=>r.caso)).size,9);
  assert.ok(righe.every(r=>r.parametriLocali.liberaMiB===8000 && r.riuscito && r.promptMs===12));
  // C4-08 no pooling across windows or KV types.
  const sintesi=corse.filter(r=>r.etichetta==='mediane-lotti');
  assert.equal(sintesi.length,27);
  assert.ok(sintesi.every(r=>r.promptMs===12 && r.totaleMs>0 && r.corse===3));
});

test('C4-06 RT-12 il cambio di compito e di libera non riavvia un modello già residente',async t=>{
  const {createLlamaRouterSupervisor}=await import('../src/llama-router-supervisor.mjs');
  const {creaRouterFinto}=await import('./aiuto/router-finto.mjs');
  const {sup,modelPath,binaryPath,dati,scheda,fit}=bancoLocale(t);
  const b=creaRouterFinto();
  const altro=modelPath+'.b.gguf';
  appendFileSync(altro,'modello');
  const router=createLlamaRouterSupervisor({standalone:sup,binaryPath,scheda,spawnImpl:b.spawnImpl,fetchImpl:b.fetchImpl,portAllocator:b.portAllocator,
    presetFile:modelPath+'.ini',pollIntervalMs:1,uccidiAlbero:async f=>f.kill('SIGTERM'),memoriaUtilizzabile:async()=>100e9,
    leggiIntestazione:async()=>({kvCacheBytesPerToken:10})});
  try {
    await router.start({modelPath,modelId:'a',contextLength:65536,anticipo:'predefinito'});
    dati.libera=7000;
    await router.start({modelPath:altro,modelId:'b',contextLength:65536,anticipo:'spento'});
    assert.equal(scheda.liberaMiB(),7000);
    const sonde=fit.length;
    dati.libera=1500;
    const stato=await router.start({modelPath,modelId:'a',contextLength:65536,anticipo:'alternativo'});
    assert.equal(b.routers[0].caricati.filter(c=>c.nome==='a').length,1);
    assert.equal(stato.anticipo,'predefinito');
    assert.equal(fit.length,sonde);
  } finally { await router.chiudi(); }
});

test('C4-07 una lettura sconosciuta non prolunga il fit precedente e non blocca il recupero', async t=>{
  const {apri,dati,fit}=bancoLocale(t);
  await apri();
  dati.libera=null;
  await apri();
  const prima=fit.length;
  await apri();
  assert.ok(fit.length>prima);
  dati.libera=15000;
  assert.equal(leggi((await apri()).args,'--cache-type-k'),'f16');
});

test('C4-09 dopo il ripiego su CPU il router non riusa la memoria libera del dispositivo perso', async t => {
  const { apri, scheda, sup, modelPath, dati, fit } = bancoLocale(t, { dispositivoPerso: true });
  const { stato } = await apri();
  assert.deepEqual(lotto(fit[0]), ['4096', '2048']);
  assert.equal(stato.motore.ripiego.da, 'vulkan');
  assert.equal(stato.motore.variante, 'cpu');
  const scelte = () => sup.sceltePerIlRouter({ modelPath, contextLength: 65536 });
  assert.equal(scheda.liberaMiB(), null);
  assert.deepEqual(lotto((await scelte()).argomenti), [null, null]);
  dati.libera = 4000;
  await scheda.primaDiAprire();
  assert.equal(scheda.liberaMiB(), 4000);
  assert.deepEqual(lotto((await scelte()).argomenti), ['2048', '1024']);
});

test('C4-10 sotto 2048 MiB di spazio la prima sonda e il processo usano -b 2048 -ub 512', async t => {
  for (const [spazio, ub] of [[2047, '512'], [2048, '1024']]) {
    // Il modello occupa 1 MiB arrotondato e il fitter ne riserva 1024. Nessun ripiego sul lotto ridotto.
    const { apri, fit } = bancoLocale(t, { libera: spazio + 1 + 1024, fit: () => '-ngl all' });
    const { args } = await apri();
    assert.deepEqual(lotto(fit[0]), ['2048', ub]);
    assert.deepEqual(lotto(args), ['2048', ub]);
  }
});

// Banco GPU 18/12 (RX 9070 XT, LFM2.5-24B-A2B, b12359): 108 righe su 108 con riuscito:false e nessun errore, prompt 8020 in
// 3124 ms, 41/41 strati sulla scheda, 300-600 ms di generazione = i 64 token di max_tokens finiti. Con thinking_budget_tokens 0
// llama.cpp chiude subito il pensiero (server-common.cpp:1685-1695) e questo modello ragiona lo stesso nel testo («We need to…»):
// cura 5 della stessa notte, ragionamento spento, analisi 0 su 12 contro 12 su 12 acceso. Il finto copia quel comportamento.
const PENSIERO_24B = 300;
function modello24B(body) {
  const budget = body.thinking_budget_tokens ?? body.reasoning_budget_tokens ?? -1;
  const pensa = 'We need to keep the keys: first archive key is AMBER-17 and the last is KITE-82, then reply READY.';
  const nelCanale = budget === -1 || budget >= PENSIERO_24B;
  const bastano = body.max_tokens >= PENSIERO_24B + 2;
  const message = nelCanale ? { content: bastano ? 'READY' : '', reasoning_content: pensa } : { content: '\n\n' + pensa + (bastano ? '\nREADY' : '') };
  return Response.json({ choices: [{ message, finish_reason: bastano ? 'stop' : 'length' }],
    timings: { prompt_n: 8020, prompt_ms: 3123.945, predicted_n: bastano ? PENSIERO_24B + 2 : body.max_tokens } });
}

test('C4-11 banco GPU 18/12: un modello che ragiona anche col pensiero spento fa READY nel suo canale, e un no dice perché', async () => {
  const { eseguiCura } = await import('../scripts/banco-cure-locali.mjs');
  const corse = [], corpi = [];
  const crea = ({ lottoBanco, kvBanco }) => ({
    start: async ({ contextLength }) => ({ windowTokens: contextLength, stratiSullaScheda: { sulla: 41, totali: 41 },
      parametriLocali: { liberaMiB: 15419, batch: lottoBanco?.[0] ?? 2048, ubatch: lottoBanco?.[1] ?? 1024, kv: kvBanco ?? 'f16', livelli: 99 } }),
    request: async (_url, init) => { const body = JSON.parse(init.body); corpi.push(body); return modello24B(body); },
    stop: async () => {},
  });
  const ok = await eseguiCura({ cura: 4, crea, modello: 'm', ripetizioni: 3, scrivi: r => corse.push(r) });
  const righe = corse.filter(r => r.etichetta === 'lotti');
  assert.equal(righe.length, 108);
  assert.equal(righe.filter(r => r.riuscito).length, 108, JSON.stringify(righe[0]));
  assert.equal(ok, true);
  assert.ok(corpi.every(b => b.thinking_budget_tokens !== 0 && b.cache_prompt === false));
  // Un no senza errore dice fine, token generati e l inizio del testo: la notte del 18/12 non diceva niente.
  const sempreTagliato = op => ({ ...crea(op), request: async () => Response.json({ choices: [{ message: { content: '\n\nWe need to keep the keys: first archive' }, finish_reason: 'length' }],
    timings: { prompt_n: 8020, prompt_ms: 3123.945, predicted_n: 64 } }) });
  const no = [];
  await eseguiCura({ cura: 4, crea: sempreTagliato, modello: 'm', ripetizioni: 3, scrivi: r => no.push(r) });
  const riga = no.find(r => r.etichetta === 'lotti');
  assert.equal(riga.riuscito, false);
  assert.equal(riga.errore, undefined);
  assert.deepEqual([riga.finishReason, riga.genN, riga.contenuto], ['length', 64, '\n\nWe need to keep the keys: first archiv']);
});
