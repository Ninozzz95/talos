/**
 * VELOCITA V1.2, seconda meta (riga 309, 18/12/2026): il preriscaldo della cache dei prompt di Anthropic.
 * Tutto contro un finto Anthropic su 127.0.0.1 (`aiuto/finto-anthropic-cache.mjs`): nessuna rete esterna, nessuna chiave vera.
 * Il giro vero passa dall adattatore nativo VERO (`nativeProviderResponse`, l SDK che scrive il corpo sul filo).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeProviderResponse } from '../src/native-provider-adapter.mjs';
import { creaPreriscaldoCache, prefissoFinoAlPunto, TTL_PRERISCALDO_MS, SCOPO_PRERISCALDO, intestazioniDalFilo } from '../src/preriscaldo-cache.mjs';
import { avviaFintoAnthropic } from './aiuto/finto-anthropic-cache.mjs';

const SISTEMA = `Sei TALOS. ${'Regole del progetto. '.repeat(900)}`;
const ATTREZZI = [{ type: 'function', function: { name: 'leggi', description: 'Legge un file', parameters: { type: 'object', properties: { percorso: { type: 'string' } }, required: ['percorso'] } } }];

/* la stessa via del giro vero, con la chiave di ADESSO (come `risolvi` nell adattatore) */
const rifaiCon = (finto, chiave = () => 'chiave-finta-di-prova') => () => intestazioniDalFilo({ apiKey: chiave(), baseURL: finto.baseURL, model: 'claude-finto-1' });

async function giro({ finto, fetchFn, testo, apiKey = 'chiave-finta-di-prova' }) {
  const risposta = await nativeProviderResponse({
    provider: 'anthropic', model: 'claude-finto-1', apiKey, baseURL: finto.baseURL, fetchFn,
    body: { stream: true, max_tokens: 1024, tools: ATTREZZI, messages: [
      { role: 'system', content: [{ type: 'text', text: SISTEMA, cache_control: { type: 'ephemeral' } }] },
      { role: 'user', content: testo },
    ] },
  });
  await risposta.text();
}

const veri = (finto) => finto.corpi.filter((c) => c.corpo.max_tokens !== 0);
const caldi = (finto) => finto.corpi.filter((c) => c.corpo.max_tokens === 0);

test('il preriscaldo manda lo STESSO prefisso al byte della prima richiesta vera della sessione nuova, e niente della conversazione', async () => {
  let adesso = 1_000_000;
  const finto = await avviaFintoAnthropic({ senzaCacheMs: 5, conCacheMs: 1, ora: () => adesso });
  const consumi = [];
  const pre = creaPreriscaldoCache({ ora: () => adesso, progettoFn: () => 'C:/progetti/uno', registraConsumo: (sessione, valore) => consumi.push({ sessione, valore }) });
  try {
    await giro({ finto, fetchFn: pre.avvolgi(fetch, { sessione: 'A', rifai: rifaiCon(finto) }), testo: 'segreto della sessione A' });
    adesso += 300_001; // la cache del giro di A (5 minuti) e scaduta
    assert.equal(await pre.preriscalda({ sessione: 'B', modello: 'anthropic/claude-finto-1' }), 'inviato');
    await giro({ finto, fetchFn: pre.avvolgi(fetch, { sessione: 'B', rifai: rifaiCon(finto) }), testo: 'prima domanda di B' });

    const [caldo] = caldi(finto);
    const vero = veri(finto)[1];
    assert.ok(caldo && vero, 'un preriscaldo e un giro vero');
    const pc = prefissoFinoAlPunto(caldo.corpo);
    const pv = prefissoFinoAlPunto(vero.corpo);
    assert.equal(pv.punto, 'system', 'il nucleo segna il sistema');
    assert.equal(JSON.stringify(pc.system), JSON.stringify(pv.system), 'system identico al byte');
    assert.equal(JSON.stringify(pc.tools), JSON.stringify(pv.tools), 'tools identici al byte');
    assert.equal(pc.model, pv.model);
    assert.equal(caldo.intestazioni['x-api-key'], vero.intestazioni['x-api-key']);
    assert.equal(caldo.intestazioni['anthropic-version'], vero.intestazioni['anthropic-version']);
    assert.deepEqual(caldo.corpo.messages, [{ role: 'user', content: 'warmup' }], 'nessun dato di A nel preriscaldo di B');
    assert.ok(!caldo.grezzo.includes('segreto della sessione A'));
    assert.equal(caldo.corpo.stream, undefined);
    /* la cache scritta dal preriscaldo e quella letta dal giro vero */
    assert.ok(vero.corpo && finto.corpi.length === 3);
    assert.equal(consumi.length, 1);
    assert.equal(consumi[0].sessione, 'B');
    assert.equal(consumi[0].valore.scopo, SCOPO_PRERISCALDO);
    assert.equal(consumi[0].valore.schema, 'talos.consumo-di-servizio.v1', 'una riga di consumo di servizio, separata dai giri');
    assert.equal(consumi[0].valore.inPrimoPiano, false);
    assert.ok(!JSON.stringify(consumi).includes('chiave-finta'), 'nessuna intestazione nel conto');
    assert.ok(consumi[0].valore.usage.cache_creation_input_tokens > 0, 'il costo e la scrittura in cache');
  } finally { await finto.chiudi(); }
});

test('uno per sessione ogni 4 minuti e mezzo, mai se il prefisso e ancora caldo, interruttore, niente senza un prefisso visto', async () => {
  let adesso = 5_000_000;
  let acceso = true;
  const finto = await avviaFintoAnthropic({ senzaCacheMs: 1, conCacheMs: 1, ora: () => adesso });
  const pre = creaPreriscaldoCache({ ora: () => adesso, progettoFn: () => 'C:/progetti/uno', accesoFn: () => acceso });
  try {
    assert.equal(await pre.preriscalda({ sessione: 'X', modello: 'claude-finto-1' }), 'nessun-prefisso');
    await giro({ finto, fetchFn: pre.avvolgi(fetch, { sessione: 'X', rifai: rifaiCon(finto) }), testo: 'ciao' });
    assert.equal(await pre.preriscalda({ sessione: 'Y', modello: 'claude-finto-1' }), 'ancora-caldo', 'il giro vero ha appena scaldato');
    adesso += TTL_PRERISCALDO_MS;
    assert.equal(await pre.preriscalda({ sessione: 'Y', modello: 'claude-finto-1' }), 'inviato');
    adesso += 1000;
    assert.equal(await pre.preriscalda({ sessione: 'Y', modello: 'claude-finto-1' }), 'tetto');
    adesso += TTL_PRERISCALDO_MS - 1001;
    assert.equal(await pre.preriscalda({ sessione: 'Y', modello: 'claude-finto-1' }), 'tetto', 'ancora dentro i 4 minuti e mezzo');
    adesso += 2;
    acceso = false;
    assert.equal(await pre.preriscalda({ sessione: 'Y', modello: 'claude-finto-1' }), 'spento');
    acceso = true;
    assert.equal(await pre.preriscalda({ sessione: 'Y', modello: 'claude-finto-1' }), 'inviato');
    assert.equal(await pre.preriscalda({ sessione: 'Z', modello: 'openai/gpt-finto' }), 'nessun-prefisso');
    assert.equal(caldi(finto).length, 2);
  } finally { await finto.chiudi(); }
});

test('nella stessa sessione il prefisso puo arrivare fino al punto nei messaggi; fra sessioni no', () => {
  const corpo = { model: 'm', max_tokens: 10, system: 'corto', messages: [
    { role: 'user', content: [{ type: 'text', text: 'storia', cache_control: { type: 'ephemeral' } }, { type: 'text', text: 'dopo il punto' }] },
    { role: 'assistant', content: 'r' }, { role: 'user', content: 'nuovo' }] };
  const p = prefissoFinoAlPunto(corpo);
  assert.equal(p.punto, 'messages');
  assert.equal(JSON.stringify(p.messages), JSON.stringify([{ role: 'user', content: [{ type: 'text', text: 'storia', cache_control: { type: 'ephemeral' } }] }]));
  assert.equal(prefissoFinoAlPunto({ model: 'm', messages: [{ role: 'user', content: 'x' }] }), null, 'senza punto niente preriscaldo');
});

test('le intestazioni non si ricordano: dopo un cambio di chiave il preriscaldo usa la chiave nuova, e il giornale non ne ha', async () => {
  let adesso = 9_000_000;
  let chiave = 'chiave-vecchia-AAA';
  const righe = [];
  const finto = await avviaFintoAnthropic({ senzaCacheMs: 1, conCacheMs: 1, ora: () => adesso });
  const pre = creaPreriscaldoCache({ ora: () => adesso, giornale: (r) => righe.push(r), registraConsumo: (s, v) => righe.push(JSON.stringify(v)) });
  try {
    await giro({ finto, apiKey: chiave, fetchFn: pre.avvolgi(fetch, { sessione: 'K', rifai: rifaiCon(finto, () => chiave) }), testo: 'ciao' });
    assert.equal(veri(finto)[0].intestazioni['x-api-key'], 'chiave-vecchia-AAA');
    chiave = 'chiave-nuova-BBB';
    adesso += TTL_PRERISCALDO_MS;
    assert.equal(await pre.preriscalda({ sessione: 'K', modello: 'claude-finto-1' }), 'inviato');
    assert.equal(caldi(finto)[0].intestazioni['x-api-key'], 'chiave-nuova-BBB', 'la chiave di adesso, mai una copia del giro');
    assert.ok(righe.length >= 1);
    for (const r of righe) assert.ok(!/chiave-|x-api-key|authorization/iu.test(r), 'niente intestazioni nel giornale: ' + r);
    /* senza la via per rifarle, niente si ricorda e niente parte */
    const senza = creaPreriscaldoCache({ ora: () => adesso });
    await giro({ finto, fetchFn: senza.avvolgi(fetch, { sessione: 'S' }), testo: 'ciao' });
    assert.equal(await senza.preriscalda({ sessione: 'S', modello: 'claude-finto-1' }), 'nessun-prefisso');
  } finally { await finto.chiudi(); }
});

test('costo: senza un giro vero della sessione e senza un prefisso di tools e system ricordato il preriscaldo non parte', async () => {
  const finto = await avviaFintoAnthropic({ senzaCacheMs: 1, conCacheMs: 1 });
  const pre = creaPreriscaldoCache({});
  try {
    assert.equal(await pre.preriscalda({ sessione: 'nuova', modello: 'anthropic/claude-finto-1' }), 'nessun-prefisso');
    assert.equal(await pre.preriscalda({ sessione: 'nuova' }), 'nessun-prefisso');
    assert.equal(finto.corpi.length, 0, 'nessuna richiesta al fornitore');
  } finally { await finto.chiudi(); }
});
