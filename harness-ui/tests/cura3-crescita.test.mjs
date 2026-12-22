import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { creaFinestraCheCresce } from '../src/finestra-che-cresce.mjs';
import { creaFotoConversazioni } from '../src/foto-conversazioni.mjs';
import { identitaFoto, MINIMO_TOKEN } from '../src/archivio-foto.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const firma = 'e'.repeat(64);
const discoLibero = () => 1e12;
function banco(t, op = {}) {
  const cartella = mkdtempSync(join(tmpdir(), 'astra3-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const trace = [], richieste = [];
  let stato = {}, tempo = 0, caldo = false;
  let prefissoRipristinato = null;
  const [A, B] = op.finestre ?? [65536, 98304];
  const sup = {
    status: () => ({ ...stato }),
    stop: async () => { trace.push('stop'); tempo += 3; stato.state = 'stopped'; caldo = false; prefissoRipristinato = null; },
    start: async ({ contextLength, modelId }) => {
      trace.push(contextLength);
      tempo += 50;
      if (contextLength === B && op.annulla) throw Object.assign(new Error('cancelled'), { code:'RUNTIME_START_CANCELLED' });
      if (contextLength === B && op.oom) throw Object.assign(new Error('OOM'), { code: 'RUNTIME_OUT_OF_MEMORY' });
      stato = { state: 'ready', modelId, windowTokens: contextLength, fotoAttive: true, processo: (stato.processo ?? 0) + 1,
        firmaScheda: String(contextLength), firmaMigrazione: firma, motore: { variante: 'vulkan' },
        ...(contextLength === B ? op.cambio : {}) };
      return { ...stato };
    },
    request: async (url, init) => {
      if (url === '/slots') return Response.json([{ id: 0, is_processing: false }]);
      if (url === '/metrics') return new Response('', { status: 404 });
      const body = JSON.parse(init.body);
      if (url.startsWith('/slots/0?')) return Response.json(await slot(url.split('=')[1], body.filename));
      assert.equal(url, '/v1/chat/completions');
      richieste.push(body);
      tempo += caldo ? 5 : 100;
      const prima = stato.windowTokens === A;
      const finale = body.messages.at(-1).role === 'tool';
      const message = { role: 'assistant', content: prima ? 'READY' : finale ? 'AMBER-17 / KITE-82 / TICKET-41' : '',
        ...(!prima && !finale ? { tool_calls: [{ type: 'function', id: 'random-' + Number(caldo),
          function: { name: 'lookup', arguments: JSON.stringify({ first: 'AMBER-17', last: 'KITE-82' }) } }] } : {}) };
      if (prima && op.noReady) message.content = 'not ready';
      if (caldo && finale) op.cambiaRisposta?.(message);
      const risposta = { choices: [{ message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }],
        timings: { cache_n: caldo ? 31900 : 0, prompt_n: caldo ? 100 : 32000, predicted_n: 22 } };
      if (prima) op.cambiaIniziale?.(risposta);
      return Response.json(risposta);
    },
  };
  async function slot(azione, filename) {
    trace.push(azione);
    tempo += 10;
    if (azione === 'erase') { caldo = false; prefissoRipristinato = null; if (op.noErase) throw new Error('erase failed'); return { id_slot: 0, n_erased: 32000 }; }
    if (azione === 'save') {
      if (op.sostituito) stato.processo++;
      const prefisso = op.prefisso ?? 'slot';
      writeFileSync(join(cartella, filename), prefisso);
      return { filename, id_slot: 0, n_written: Buffer.byteLength(prefisso), n_saved: 32000, ...op.salvata };
    }
    caldo = true;
    if (op.altroModello) { stato.processo++; stato.modelId = 'altro'; }
    if (op.rifiuto) throw new Error('failed');
    prefissoRipristinato = readFileSync(join(cartella, filename), 'utf8');
    return { filename, id_slot: 0, n_read: Buffer.byteLength(prefissoRipristinato), n_restored: 32000, ...op.rimessa };
  }
  return { sup, cartella, trace, richieste, ora: () => tempo, slot, ripristinato: () => prefissoRipristinato };
}

test('C3-01 64K → 96K, cambia la domanda, conserva entrambi i fatti, verifica tool e risposta intera, cronometra anche save, stop e apertura', async t => {
  const { provaCrescita, confrontoCrescita } = await import('../scripts/banco-cure-locali.mjs');
  const corse = [];
  for (const migra of [false, true]) {
    const { sup, cartella, ora, richieste } = banco(t);
    const r = await provaCrescita({ sup, cartella, modello: 'm.gguf', migra, ora, discoLibero });
    assert.equal(r.totaleMs, migra ? 83 : 253);
    assert.deepEqual(richieste.map(r => [r.temperature, r.seed, r.cache_prompt]), Array(3).fill([0, 42, true]));
    const [prima, dopo, fine] = richieste.map(r => r.messages);
    assert.notDeepEqual(prima.at(-1), dopo.at(-1));
    assert.deepEqual(prima.slice(0, -1), dopo.slice(0, -1));
    assert.match(JSON.stringify(prima.slice(0, -1)), /AMBER-17.{25000,}KITE-82/su);
    assert.equal(fine.at(-1).content, 'TICKET-41');
    assert.equal(r.cacheN, migra ? 31900 : 0);
    corse.push(r);
  }
  const [a,b] = corse;
  assert.equal(confrontoCrescita(a,b), true);
  for (const cambia of [{ finale: b.finale+'!' }, { argomenti: { first: 'AMBER-17', last: 'X' } },
    { cacheN: 0 }, { totaleMs: 0 }, { firma: 'x' }, { testo: 'unexpected content' }, { tagliata: true }]) {
    assert.equal(confrontoCrescita(a, { ...b, ...cambia }), false, JSON.stringify(cambia));
  }
  for (const cambia of [{ finale: 'AMBER-17' }, { argomenti: { first: 'fake' } }, { tagliata: true }]) {
    assert.equal(confrontoCrescita({ ...a, ...cambia }, { ...b, ...cambia }), false, 'due errori identici');
  }
});

async function preparaCrescita(t, op) {
  const { sup, cartella, trace, slot, ripristinato } = banco(t, op);
  await sup.start({ modelId: 'm', contextLength: op.finestraIniziale ?? 65536 });
  const foto = await creaFotoConversazioni({ cartella, motore: { stato: sup.status, slot },
    migrazioneVerificata: f => f === firma && !op.nonProvata, tettoConversazioni: () => op.spenta ? 0 : op.tetto ?? 100,
    discoLibero: () => op.pieno ? 1 : 1e12, identita: async modello => identitaFoto({ modello, motore: 'vulkan',
      ggufSha256: (op.altroFile && sup.status().processo > 1 ? 'c' : 'b').repeat(64), build: sup.status().firmaScheda, finestra: sup.status().windowTokens }) });
  if (!op.anonimo) await foto.primaDelGiro('s');
  const f = creaFinestraCheCresce({ supervisor: sup, cartella, conMigrazione: foto.conMigrazione, gpuLayers: 99,
    motore: { load: sup.start, unload: sup.stop }, modello: async () => ({ modelPath: 'm.gguf' }),
    leggiIntestazione: async () => ({ trainedContext: op.massimo ?? 131072 }) });
  return { f, foto, cartella, trace, sup, ripristinato };
}
async function cresci(t, op = {}) {
  const { f, foto, cartella, trace } = await preparaCrescita(t, op);
  const r = await f.allarga({ modelId: 'm', servono: 51000, proattiva: true, ...op.richiesta });
  assert.equal(readdirSync(cartella).some(n => n.endsWith('.bin')), false);
  assert.equal(r.ok, !(op.oom || op.annulla || op.sostituito || op.altroModello));
  if (!r.ok) assert.equal(await f.finestraPreferita('m'),null);
  return { trace, foto, r };
}
test('C3-02 la finestra reale migra in fila, lascia la sessione residente senza indebolire le foto ordinarie', async t => {
  const { trace, foto, r } = await cresci(t);
  assert.deepEqual(trace, [65536, 'save', 'stop', 98304, 'restore']);
  assert.equal(r.migrazione, 'verificata');
  assert.equal((await foto.primaDelGiro('s')).esito, 'gia-sulla-scheda');
  assert.equal((await foto.primaDelGiro('altra')).esito, 'assente');
});
test('C3-03 negata prima della scrittura se spenta, disco pieno, anonima o combinazione mai provata', async t => {
  for (const k of ['nonProvata','spenta','pieno','anonimo']) assert.deepEqual((await cresci(t,{[k]:true})).trace, [65536,'stop',98304]);
});
test('C3-04 esclude GGUF, processo, firma, finestra o ricevuta diversi e pulisce anche su OOM', async t => {
  for (const op of [{ altroFile:true }, { cambio:{ processo:1 } }, { cambio:{ firmaMigrazione:'x' } }, { cambio:{ windowTokens:90000 } },
    { salvata:{ n_written:3 } }, { salvata:{ n_saved:70000 } }, { salvata:{ id_slot:1 } }]) {
    assert.deepEqual((await cresci(t,op)).trace, [65536,'save','stop',98304]);
  }
  assert.deepEqual((await cresci(t,{oom:true})).trace,[65536,'save','stop',98304,'stop',65536]);
});
test('C3-05 nessun riuso dopo restore dubbio, riapertura pulita se fallisce anche erase', async t => {
  for (const rimessa of [{ n_read:2 },{ n_restored:31999 },{ filename:'altra.bin' },{ id_slot:1 }]) {
    const {trace,r} = await cresci(t,{rimessa});
    assert.deepEqual(trace.slice(-2), ['restore','erase']);
    assert.notEqual(r.migrazione, 'verificata');
  }
  assert.deepEqual((await cresci(t,{rifiuto:true,noErase:true})).trace.slice(-4),['restore','erase','stop',98304]);
});
test('C3-07 un nuovo proprietario non si scarica, non si cancella e non determina la finestra ricordata',async t=>{
  assert.deepEqual((await cresci(t,{sostituito:true})).trace,[65536,'save']);
  assert.deepEqual((await cresci(t,{altroModello:true})).trace,[65536,'save','stop',98304,'restore']);
});
test('C3-08 annullare la crescita non riaccende il motore',async t=>{
  assert.deepEqual((await cresci(t,{annulla:true})).trace,[65536,'save','stop',98304]);
});
test('C3-09 il banco rifiuta i contatori impossibili e una risposta iniziale errata',async t=>{
  const { provaCrescita, confrontoCrescita } = await import('../scripts/banco-cure-locali.mjs');
  const prova = async (migra,noReady=false) => {
    const {sup,cartella,ora}=banco(t,{noReady});
    return provaCrescita({sup,cartella,ora,migra,modello:'m.gguf',discoLibero});
  };
  const a=await prova(false), b=await prova(true);
  assert.equal(confrontoCrescita(a,{...b,promptN:-1,cacheN:32001}),false);
  assert.equal(confrontoCrescita(a,{...b,promptN:0.5,cacheN:31999.5}),false);
  await assert.rejects(prova(false,true),/prefix/u);
});
test('C3-10 azioni sullo slot con scadenza e rifiuto HTTP esplicito',async ()=>{
  const {azioneSlot}=await import('../src/foto-conversazioni.mjs');
  let url, init;
  const sup={request:async (u,o)=>{url=u;init=o;return new Response('busy',{status:503});}};
  await assert.rejects(azioneSlot(sup,'save','s.bin'),{code:'HTTP_503'});
  assert.equal(url,'/slots/0?action=save');
  assert.deepEqual(JSON.parse(init.body),{filename:'s.bin'});
  assert.ok(init.signal instanceof AbortSignal);
});
test('C3-11 il banco rilascia la firma solo dopo tutte le coppie verificate',async t=>{
  const {eseguiCura}=await import('../scripts/banco-cure-locali.mjs');
  for(const errore of [false,true]) {
    const {sup,cartella,ora}=banco(t,errore?{rimessa:{n_read:3}}:{});
    const righe=[];
    const ok=await eseguiCura({cura:3,crea:()=>sup,modello:'m',cartella,ora,discoLibero,ripetizioni:3,scrivi:r=>righe.push(r)});
    assert.equal(ok,!errore);
    assert.equal(righe.at(-1).firmaVerificata,errore?null:firma);
  }
});
test('C3-12 un risultato giusto ma più lento non abilita la migrazione',async t=>{
  const {eseguiCura}=await import('../scripts/banco-cure-locali.mjs');
  const {sup,cartella,ora,trace}=banco(t);
  const righe=[];
  const ok=await eseguiCura({cura:3,crea:()=>sup,modello:'m',cartella,ora:()=>ora()+300*trace.filter(a=>a==='save').length,
    discoLibero,ripetizioni:3,scrivi:r=>righe.push(r)});
  assert.equal(ok,false);
  assert.equal(righe.at(-1).firmaVerificata,null);
  assert.deepEqual(righe.at(-1).medianeTotaleMs,[253,383]);
});
test('C3-13 nessuna sovrapposizione se il vecchio processo resta vivo o la memoria è scesa',async t=>{
  const {eseguiCura}=await import('../scripts/banco-cure-locali.mjs');
  for (const vivo of [true,false]) {
    const {sup,cartella,ora,trace}=banco(t);
    sup.attendiUscita=async()=>!vivo;
    const controlla=async()=>{if (!vivo && trace.includes('stop')) throw new Error('pressione');};
    await assert.rejects(eseguiCura({cura:3,crea:()=>sup,modello:'m',cartella,ora,discoLibero,ripetizioni:3,scrivi:()=>{},controlla}),
      vivo ? {code:'ENGINE_STILL_RUNNING'} : {message:'pressione'});
    assert.deepEqual(trace.filter(n=>typeof n==='number'),[65536]);
  }
});

test('C3-14 spazio simulato insufficiente, nessuna scrittura o approvazione',async t=>{
  const {provaCrescita}=await import('../scripts/banco-cure-locali.mjs');
  const {sup,cartella,ora,trace}=banco(t);
  const r=await provaCrescita({sup,cartella,ora,migra:true,modello:'m',discoLibero:()=>1});
  assert.equal(r.esito,'rilettura');
  assert.equal(trace.includes('save'),false);
});

test('C3-15 un prompt da 70000 richiede 106496 token, fuori dalla coppia verificata si rilegge senza salvare', async t => {
  const { trace, r } = await cresci(t, { richiesta: { servono: 70000, proattiva: false } });
  assert.equal(r.dopo, 106496);
  assert.equal(r.migrazione, 'rilettura');
  assert.deepEqual(trace, [65536, 'stop', 106496]);
});

test('C3-16 sotto MINIMO_TOKEN niente restore anche con ricevute concordi, alla soglia si migra', async t => {
  for (const n of [0, MINIMO_TOKEN - 1, MINIMO_TOKEN]) {
    const { trace, r } = await cresci(t, { salvata: { n_saved: n }, rimessa: { n_restored: n } });
    const ammessa = n === MINIMO_TOKEN;
    assert.equal(r.migrazione, ammessa ? 'verificata' : 'rilettura', `n_saved=${n}`);
    assert.deepEqual(trace, [65536, 'save', 'stop', 98304, ...(ammessa ? ['restore'] : [])]);
  }
});

test('C3-17 un byte diverso dopo un solo restore valido esclude la firma, anche se le altre coppie coincidono', async t => {
  const { eseguiCura } = await import('../scripts/banco-cure-locali.mjs');
  for (const campo of ['content', 'reasoning_content']) {
    let finaliMigrati = 0;
    const { sup, cartella, ora } = banco(t, {
      cambiaRisposta(message) {
        if (++finaliMigrati === 2) message[campo] = campo === 'content' ? message.content.replace('41', '42') : 'x';
      },
    });
    const righe = [];
    const ok = await eseguiCura({ cura: 3, crea: () => sup, modello: 'm', cartella, ora, discoLibero,
      ripetizioni: 3, scrivi: r => righe.push(r) });
    const coppie = righe.filter(r => r.etichetta === 'crescita');
    assert.deepEqual(coppie.map(r => r.identici), [true, false, true, true], campo);
    const { rifatta, ripristinata } = coppie[1];
    assert.equal(ripristinata.esito, 'verificata');
    assert.deepEqual(ripristinata.argomenti, rifatta.argomenti);
    assert.equal(rifatta.finale, 'AMBER-17 / KITE-82 / TICKET-41');
    assert.equal(ripristinata.finale, campo === 'content' ? 'AMBER-17 / KITE-82 / TICKET-42' : rifatta.finale);
    assert.equal(ripristinata.ragionamento[1], campo === 'reasoning_content' ? 'x' : undefined);
    assert.equal(ok, false);
    assert.equal(righe.at(-1).firmaVerificata, null);
  }
});

test('C3-18 dopo il rifiuto a 64K, identici i byte del nuovo invio e della risposta con rilettura o migrazione', async t => {
  const { creaFetchMultiProvider } = await import('../src/runtime-owner-adapter.mjs');
  const prefisso = 'AMBRA-17' + ' nota'.repeat(16_000) + ' AQUILONE-82';
  const messages = [
    { role: 'user', content: prefisso },
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'leggi', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'BIGLIETTO-41' },
  ];
  async function esegui(migra) {
    const { f, foto, sup, trace, ripristinato } = await preparaCrescita(t, {
      prefisso, tetto: Buffer.byteLength(prefisso), massimo: 98304, nonProvata: !migra,
    });
    const invii = [], esiti = [];
    const fetchLocale = creaFetchMultiProvider(() => assert.fail('invio in rete'), { sessioneDelGiro: 's', dipendenze: {
      localePronto: () => true, leggiRuntime: () => ({}), leggiChiave: () => null,
      primaDellaRichiestaLocale: async (s, op) => esiti.push((await foto.primaDelGiro(s, op)).esito),
      allargaFinestraLocale: f.allarga,
      chiamaLocale: async (_, { body }) => {
        invii.push(body);
        if (sup.status().windowTokens === 65536) return Response.json({ error: {
          code: 400, type: 'exceed_context_size_error', message: 'request exceeds the available context size',
          n_prompt_tokens: 70000, n_ctx: 65536,
        } }, { status: 400 });
        const storia = JSON.parse(body).messages;
        const parole = (ripristinato() ?? storia[0].content).split(' ');
        const content = [parole[0], parole.at(-1), storia.at(-1).content].join(' / ');
        return Response.json({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] });
      },
    } });
    const risposta = await fetchLocale('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', body: JSON.stringify({ model: 'local:m', messages }),
    });
    assert.equal(risposta.status, 200);
    assert.deepEqual(esiti, ['gia-sulla-scheda', migra ? 'gia-sulla-scheda' : 'assente']);
    assert.deepEqual(trace, migra ? [65536, 'save', 'stop', 98304, 'restore'] : [65536, 'stop', 98304]);
    assert.equal(ripristinato(), migra ? prefisso : null);
    assert.equal(invii.length, 2);
    assert.equal(invii[1], invii[0]);
    assert.deepEqual(JSON.parse(invii[1]).messages, messages);
    return { invio: Buffer.from(invii[1]), risposta: Buffer.from(await risposta.arrayBuffer()) };
  }
  const fredda = await esegui(false);
  assert.equal(JSON.parse(fredda.risposta).choices[0].message.content, 'AMBRA-17 / AQUILONE-82 / BIGLIETTO-41');
  assert.deepEqual(await esegui(true), fredda);
});

test('C3-19 da 32K a 96K si rilegge senza salvare né ripristinare lo slot anche con firma verificata', async t => {
  const { trace, r } = await cresci(t, {
    finestraIniziale: 32768, richiesta: { servono: 65536, proattiva: false },
  });
  assert.equal(r.migrazione, 'rilettura');
  assert.deepEqual(trace, [32768, 'stop', 98304]);
});

async function misuraPrefisso(t, cambiaIniziale) {
  const { eseguiCura } = await import('../scripts/banco-cure-locali.mjs');
  const { sup, cartella, ora, trace } = banco(t, { cambiaIniziale });
  const righe = [];
  const ok = await eseguiCura({ cura: 3, crea: () => sup, modello: 'm', cartella, ora, discoLibero,
    ripetizioni: 3, scrivi: r => righe.push(JSON.parse(JSON.stringify(r))) });
  return { ok, trace, coppie: righe.slice(0, -1), verdetto: righe.at(-1) };
}

test('C3-20 il prefisso comprende i token riusati, anche sulla soglia di 16000 in entrambi i bracci', async t => {
  let avvii = 0;
  const { ok, coppie, verdetto } = await misuraPrefisso(t, r => {
    r.timings = ++avvii <= 2 ? { prompt_n: 32000 } : { prompt_n: 1, cache_n: 15999 };
  });
  assert.equal(avvii, 8);
  assert.deepEqual(coppie.map(r => r.identici), [true, true, true, true]);
  assert.equal(ok, true);
  assert.equal(verdetto.firmaVerificata, firma);
});

test('C3-21 READY con spazi, punteggiatura o ragionamento iniziale chiuso lascia proseguire la prova', async t => {
  const { provaCrescita } = await import('../scripts/banco-cure-locali.mjs');
  for (const content of [' READY.\n', ' \tReady! ', '<think>Ho letto\nle chiavi.</think>\nREADY']) {
    const { sup, cartella, ora } = banco(t, { cambiaIniziale(r) {
      Object.assign(r.choices[0].message, { content, reasoning_content: 'verifica' });
    } });
    const r = await provaCrescita({ sup, cartella, ora, migra: true, modello: 'm', discoLibero });
    assert.equal(r.esito, 'verificata');
    assert.equal(r.finale, 'AMBER-17 / KITE-82 / TICKET-41');
  }
});

test('C3-22 il JSONL conserva codice, motivo, contatori e solo i primi 40 caratteri del contenuto in ogni errore', async t => {
  const inizio = '\u0001'.repeat(24) + 'a'.repeat(15) + '🔑';
  const { ok, trace, coppie, verdetto } = await misuraPrefisso(t, r => {
    r.timings = { prompt_n: 37, cache_n: 31963 };
    r.choices[0] = { finish_reason: 'length', message: { content: inizio + 'CODA', reasoning_content: 'PRIVATO' } };
  });
  assert.equal(ok, false);
  assert.equal(verdetto.firmaVerificata, null);
  assert.deepEqual(trace, Array(8).fill([65536, 'stop']).flat());
  for (const { rifatta, ripristinata } of coppie) {
    for (const lato of [rifatta, ripristinata]) {
      // the counters come before the preview, so the 200-character cut of the message never hides them
      assert.match(lato.errore, /^Incomplete long prefix: PREFIX_NOT_STOPPED \{"finishReason":"length","promptN":37,"cacheN":31963,"minimo":16000,"finestra":65536,"contenuto":/u);
      assert.equal(lato.codice, 'PREFIX_NOT_STOPPED');
      assert.deepEqual(lato.dettaglio, { finishReason: 'length', promptN: 37, cacheN: 31963, minimo: 16000, finestra: 65536, contenuto: inizio });
      assert.ok(lato.errore.length <= 200, lato.errore);
      assert.doesNotMatch(lato.errore + JSON.stringify(lato.dettaglio), /PRIVATO|CODA/u);
    }
  }
});

async function verificaRifiutoPrefisso(t, cambiaIniziale, codice) {
  const { provaCrescita } = await import('../scripts/banco-cure-locali.mjs');
  const { sup, cartella, ora, trace } = banco(t, { cambiaIniziale });
  const foto = { primaDelGiro: async () => {} };
  await assert.rejects(provaCrescita({ sup, cartella, ora, migra: false, modello: 'm', foto }), e => {
    assert.equal(e.code, codice);
    assert.match(e.message, new RegExp('^Incomplete long prefix: ' + codice + ' \\{', 'u'));
    return true;
  });
  assert.deepEqual(trace, [65536, 'stop']);
}

test('C3-23 il prefisso esclude generazione, stato finale dello slot e contatori impossibili', async t => {
  for (const [timings, codice] of [[{ prompt_n: 100, cache_n: 15899, predicted_n: 22 }, 'PREFIX_TOO_SHORT'], [{ prompt_n: 1 }, 'PREFIX_TOO_SHORT'],
    [{ prompt_n: -1, cache_n: 32001 }, 'PREFIX_NO_PROMPT_N'], [{ prompt_n: 32000, cache_n: -1 }, 'PREFIX_BAD_CACHE_N'],
    [{ prompt_n: 1.5, cache_n: 31998.5 }, 'PREFIX_NO_PROMPT_N'], [{ prompt_n: 16000, cache_n: 0.5 }, 'PREFIX_BAD_CACHE_N'],
    [{ prompt_n: 10, cache_n: '32000' }, 'PREFIX_BAD_CACHE_N'], [{ prompt_n: 1, cache_n: 65536 }, 'PREFIX_OVER_WINDOW'],
    [{ prompt_n: 65537 }, 'PREFIX_OVER_WINDOW'], [{ prompt_n: 16000, cache_n: null }, 'PREFIX_BAD_CACHE_N'],
    [{ cache_n: 32000 }, 'PREFIX_NO_PROMPT_N'], [{ prompt_n: 16000, cache_n: { toString: null } }, 'PREFIX_BAD_CACHE_N'], [undefined, 'PREFIX_NO_PROMPT_N']]) {
    await verificaRifiutoPrefisso(t, r => {
      r.timings = timings;
      r.tokens_cached = 32000;
    }, codice);
  }
  // both edges of the window pass: 65536 with the reuse counted, 16000 without cache_n
  const { provaCrescita } = await import('../scripts/banco-cure-locali.mjs');
  for (const timings of [{ prompt_n: 1, cache_n: 65535 }, { prompt_n: 16000 }]) {
    const { sup, cartella, ora } = banco(t, { cambiaIniziale: r => { r.timings = timings; } });
    assert.equal((await provaCrescita({ sup, cartella, ora, migra: true, modello: 'm', discoLibero })).esito, 'verificata');
  }
});

test('C3-24 serve solo READY nel testo visibile, risposta completa e nessuna chiamata', async t => {
  for (const [content, finish_reason = 'stop', tool_calls, codice = 'PREFIX_NOT_READY'] of [
    ['READY', 'length', undefined, 'PREFIX_NOT_STOPPED'], ['READY', 'stop', [{ id: 'x' }], 'PREFIX_TOOL_CALLS'],
    ['READY', 'stop', { id: 'x' }, 'PREFIX_TOOL_CALLS'], ['NOT READY.'], ['ALREADY'], ['READY?'],
    ['READY and waiting'], ['<think>READY</think>'], ['<think>incompleto\nREADY'], [null], [['READY']],
  ]) {
    await verificaRifiutoPrefisso(t, r => {
      r.choices[0] = { finish_reason, message: { content, tool_calls, reasoning_content: 'READY' } };
    }, codice);
  }
  // an empty list of calls is no call
  const { provaCrescita } = await import('../scripts/banco-cure-locali.mjs');
  const { sup, cartella, ora } = banco(t, { cambiaIniziale: r => { r.choices[0].message.tool_calls = []; } });
  assert.equal((await provaCrescita({ sup, cartella, ora, migra: true, modello: 'm', discoLibero })).esito, 'verificata');
});

test('C3-25 giudice 15/12: --finestre e --kv arrivano al motore e alla riga scritta; di serie 65536,98304 e il tipo di oggi',async t=>{
  const {eseguiCura}=await import('../scripts/banco-cure-locali.mjs');
  const corsa=async (op,extra)=>{ const b=banco(t,op); const righe=[], creati=[];
    await eseguiCura({cura:3,crea:o=>{creati.push(o);return b.sup;},modello:'m',cartella:b.cartella,ora:b.ora,discoLibero,ripetizioni:3,scrivi:r=>righe.push(r),...extra});
    return {crescita:righe.filter(r=>r.etichetta==='crescita'),creati,aperte:[...new Set(b.trace.filter(n=>typeof n==='number'))]}; };
  // 64K->96K in q8_0: the KV type reaches the supervisor and the row, the migration is verified as before
  const q8=await corsa({},{kv:'q8_0'});
  assert.deepEqual(q8.creati.map(o=>o.kvBanco),['q8_0']);
  for (const r of q8.crescita) { assert.equal(r.prima,65536); assert.equal(r.dopo,98304); assert.equal(r.kv,'q8_0'); assert.equal(r.identici,true); }
  // default: the windows of today and the type the supervisor picks
  const serie=await corsa({},{});
  assert.equal(serie.creati[0].kvBanco,undefined); assert.equal(serie.crescita[0].kv,'predefinito');
  // 32K->48K: the engine opens at those windows and the row says so; the product grows only 64K->96K (foto-conversazioni.mjs:147),
  // so the restored arm is a plain reread: a calibration of the engine, never a certificate of the migration
  const piccola=await corsa({finestre:[32768,49152]},{finestre:[32768,49152],kv:'q8_0'});
  assert.deepEqual(piccola.aperte,[32768,49152]);
  for (const r of piccola.crescita) { assert.equal(r.prima,32768); assert.equal(r.dopo,49152); assert.equal(r.ripristinata.esito,'rilettura'); assert.equal(r.identici,false); }
});
test('C3-26 giudice 15/12: finestre e tipo di KV invalidi si rifiutano prima di aprire il motore',async ()=>{
  const {leggiFinestreKv}=await import('../scripts/banco-cure-locali.mjs');
  assert.deepEqual(leggiFinestreKv(undefined,undefined),{finestre:[65536,98304],kv:null});
  assert.deepEqual(leggiFinestreKv('32768,49152','q8_0'),{finestre:[32768,49152],kv:'q8_0'});
  assert.deepEqual(leggiFinestreKv('16384,17408','f16'),{finestre:[16384,17408],kv:'f16'});
  for (const f of ['49152,32768','32768,32768','32000,49152','32768,49000','32768','32768,49152,65536','a,b','0,1024','-1024,1024','32768.0,49152',' 32768,49152',''])
    assert.throws(()=>leggiFinestreKv(f,null),/finestre/u,JSON.stringify(f));
  for (const k of ['q4_0','F16','','bf16']) assert.throws(()=>leggiFinestreKv(null,k),/kv/u,JSON.stringify(k));
});

test('C3-27 con finestre diverse da 64K e 96K le schede dicono codici e messaggi generici con la finestra chiesta', async () => {
  const { provaCrescita } = await import('../scripts/banco-cure-locali.mjs');
  const finto = ([A], a, b) => ({ status: () => ({}), stop: async () => {},
    start: async ({ contextLength }) => ({ windowTokens: contextLength, firmaMigrazione: firma, ...(contextLength === A ? a : b) }),
    request: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'READY' } }],
      timings: { prompt_n: 16000 } }) });
  const casi = [
    [[32768, 49152], { windowTokens: 16384 }, {}, 'SLOT_A_WINDOW', /^Slot A unavailable: /u, { finestra: 32768, windowTokens: 16384, firmaPresente: true }],
    [[32768, 49152], { firmaMigrazione: undefined }, {}, 'SLOT_A_NO_SIGNATURE', /^Slot A unavailable: /u, { finestra: 32768, windowTokens: 32768, firmaPresente: false }],
    [[32768, 49152], {}, { windowTokens: 32768 }, 'SLOT_B_WINDOW', /^Incompatible slot B: /u, { finestra: 49152, windowTokens: 32768, firmaUguale: true }],
    [[32768, 49152], {}, { firmaMigrazione: 'f'.repeat(64) }, 'SLOT_B_SIGNATURE', /^Incompatible slot B: /u, { finestra: 49152, windowTokens: 49152, firmaUguale: false }],
    // each slot keeps its own name when it is the product one: 96K stays 96K, 64K stays 64K
    [[49152, 98304], {}, { windowTokens: 49152 }, 'SLOT_96K_WINDOW', /^Incompatible 96K slot: /u, { windowTokens: 49152, firmaUguale: true }],
    [[65536, 131072], { windowTokens: 1 }, {}, 'SLOT_64K_WINDOW', /^64K slot unavailable: /u, { windowTokens: 1, firmaPresente: true }],
    [[65536, 131072], {}, { windowTokens: 98304 }, 'SLOT_B_WINDOW', /^Incompatible slot B: /u, { finestra: 131072, windowTokens: 98304, firmaUguale: true }],
  ];
  for (const [finestre, a, b, code, messaggio, atteso] of casi) {
    const e = await provaCrescita({ sup: finto(finestre, a, b), cartella: 'x', modello: 'm', migra: false, finestre, ora: () => 0,
      foto: { primaDelGiro: async () => {} } }).then(() => assert.fail('should fail'), e => e);
    assert.equal(e.code, code, JSON.stringify(finestre));
    assert.match(e.message, messaggio);
    assert.deepEqual(e.dettaglio, atteso);
    assert.doesNotMatch(e.message, /e{64}|f{64}/u);
  }
});

test('C3-28 la storia e la soglia del prefisso seguono A: di serie 32000 note e 16000, a 32768 la metà; A sotto 16384 si rifiuta', async t => {
  const { eseguiCura, provaCrescita, leggiFinestreKv } = await import('../scripts/banco-cure-locali.mjs');
  const note = body => body.messages[0].content.split(' note').length - 1;
  for (const [finestre, attese] of [[[65536, 98304], 32000], [[32768, 49152], 16000], [[16384, 17408], 8000]]) {
    const b = banco(t, { finestre });
    await eseguiCura({ cura: 3, crea: () => b.sup, modello: 'm', cartella: b.cartella, ora: b.ora, discoLibero, ripetizioni: 3,
      scrivi: () => {}, finestre });
    assert.ok(b.richieste.length >= 8);
    for (const r of b.richieste) assert.equal(note(r), attese, JSON.stringify(finestre));
  }
  const finestre = [32768, 49152];
  for (const [timings, codice, minimo] of [[{ prompt_n: 7999 }, 'PREFIX_TOO_SHORT', 8000], [{ prompt_n: 1, cache_n: 32768 }, 'PREFIX_OVER_WINDOW', 8000]]) {
    const { sup, cartella, ora } = banco(t, { finestre, cambiaIniziale: r => { r.timings = timings; } });
    const e = await provaCrescita({ sup, cartella, ora, migra: false, modello: 'm', finestre, foto: { primaDelGiro: async () => {} } })
      .then(() => assert.fail('should fail'), e => e);
    assert.equal(e.code, codice);
    assert.equal(e.dettaglio.minimo, minimo);
    assert.equal(e.dettaglio.finestra, 32768);
  }
  const { sup, cartella, ora } = banco(t, { finestre, cambiaIniziale: r => { r.timings = { prompt_n: 8000 }; } });
  const r = await provaCrescita({ sup, cartella, ora, migra: false, modello: 'm', finestre, foto: { primaDelGiro: async () => {} } });
  assert.equal(r.finale, 'AMBER-17 / KITE-82 / TICKET-41');
  assert.deepEqual(leggiFinestreKv('16384,17408', null).finestre, [16384, 17408]);
  for (const f of ['15360,16384', '1024,2048', '8192,65536'])
    assert.throws(() => leggiFinestreKv(f, null), /--finestre wants A of at least 16384/u, f);
});

test('C3-29 la riga verdetto-crescita dice le finestre e il tipo di KV della corsa', async t => {
  const { eseguiCura } = await import('../scripts/banco-cure-locali.mjs');
  for (const [op, extra, atteso, firmaAttesa] of [
    [{}, {}, { prima: 65536, dopo: 98304, kv: 'predefinito' }, firma],
    [{}, { kv: 'q8_0' }, { prima: 65536, dopo: 98304, kv: 'q8_0' }, firma],
    [{ finestre: [32768, 49152] }, { finestre: [32768, 49152], kv: 'f16' }, { prima: 32768, dopo: 49152, kv: 'f16' }, null],
  ]) {
    const b = banco(t, op);
    const righe = [];
    await eseguiCura({ cura: 3, crea: () => b.sup, modello: 'm', cartella: b.cartella, ora: b.ora, discoLibero, ripetizioni: 3,
      scrivi: r => righe.push(r), ...extra });
    const v = righe.at(-1);
    assert.equal(v.etichetta, 'verdetto-crescita');
    assert.deepEqual({ prima: v.prima, dopo: v.dopo, kv: v.kv }, atteso);
    assert.equal(v.firmaVerificata, firmaAttesa);
  }
});

// Banco GPU 18/12 (RX 9070 XT, LFM2.5-24B-A2B, b12359, --finestre 32768,65536 --kv q8_0): 8 lati su 8 PREFIX_NOT_STOPPED
// {"finishReason":"length","promptN":16133,"cacheN":0,"minimo":8000,"contenuto":"\n\nWe need to keep the keys: first archiv"}.
// Con thinking_budget_tokens 0 llama.cpp chiude subito il pensiero (server-common.cpp:1685-1695) e il modello ragiona lo stesso
// nel testo, oltre i 256 token. cacheN 0 è giusto: è la prima richiesta dopo l apertura, non c è niente da riusare.
test('C3-30 banco GPU 18/12: col modello che ragiona anche a pensiero spento il prefisso, la chiamata e la risposta reggono', async t => {
  const { provaCrescita, confrontoCrescita } = await import('../scripts/banco-cure-locali.mjs');
  const finestre = [32768, 65536], PENSIERO = 300, corpi = [], corse = [];
  const pensa = 'We need to keep the keys: first archive key is AMBER-17 and the last is KITE-82.';
  for (const migra of [false, true]) {
    const b = banco(t, { finestre, cambiaIniziale: r => { r.timings = { cache_n: 0, prompt_n: 16133 }; } });
    const vera = b.sup.request;
    b.sup.request = async (url, init) => {
      const res = await vera(url, init);
      if (url !== '/v1/chat/completions') return res;
      const body = JSON.parse(init.body), j = await res.json(), c = j.choices[0];
      corpi.push(body);
      const budget = body.thinking_budget_tokens ?? body.reasoning_budget_tokens ?? -1;
      const bastano = body.max_tokens >= PENSIERO + 64;
      if ((budget === -1 || budget >= PENSIERO) && bastano) c.message.reasoning_content = pensa;
      else {
        c.message = { role: 'assistant', content: '\n\n' + pensa };
        c.finish_reason = 'length';
      }
      return Response.json(j);
    };
    corse.push(await provaCrescita({ sup: b.sup, cartella: b.cartella, ora: b.ora, migra, modello: 'm', finestre, discoLibero }));
  }
  assert.deepEqual(corse.map(r => r.finale), Array(2).fill('AMBER-17 / KITE-82 / TICKET-41'));
  assert.equal(corse[0].cacheN, 0);
  assert.ok(corpi.length === 6 && corpi.every(b => b.thinking_budget_tokens !== 0));
  assert.deepEqual(corse[0].ragionamento, [pensa, pensa]);
  assert.equal(typeof confrontoCrescita(...corse), 'boolean');
});
