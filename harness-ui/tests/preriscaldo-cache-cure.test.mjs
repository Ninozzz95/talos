/**
 * VELOCITA V1.2 (riga 309), giro di cura dopo la rilettura avversaria del 18/12/2026: il preriscaldo della cache.
 *  · niente preriscaldo all avvio della sessione (si paga senza guadagno): lo chiama solo l interfaccia quando la persona scrive;
 *  · il prefisso comune passa solo fra sessioni dello STESSO progetto;
 *  · il corpo porta gli stessi campi del giro vero che contano per la cache (tool_choice, thinking, output_config);
 *  · mappe col tetto e una sessione eliminata esce da tutte; nessun redirect; il percorso «fallito» libera il prefisso.
 * Tutto in memoria: una fetch finta, nessuna rete, nessuna chiave.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaPreriscaldoCache, TTL_PRERISCALDO_MS } from '../src/preriscaldo-cache.mjs';

const URL_MESSAGGI = 'http://127.0.0.1:9/v1/messages';
const SISTEMA = [{ type: 'text', text: 'Regole del progetto X', cache_control: { type: 'ephemeral' } }];
const filoBuono = () => ({ url: URL_MESSAGGI, intestazioni: { 'x-finta': '1' } });

function banco({ progetti = null, risposta = () => Response.json({ usage: { cache_creation_input_tokens: 10 } }) } = {}) {
  let adesso = 1_000_000;
  const inviati = [];
  const p = creaPreriscaldoCache({
    ora: () => adesso,
    fetchDiRete: async (url, opzioni) => { inviati.push({ url, opzioni, corpo: JSON.parse(opzioni.body) }); return risposta(); },
    ...(progetti ? { progettoFn: (s) => progetti[s] ?? null } : {}),
  });
  const giro = (sessione, corpo, rifai = filoBuono) => p.avvolgi(async () => new Response('{}'), { sessione, rifai })(URL_MESSAGGI, { method: 'POST', body: JSON.stringify(corpo) });
  return { p, inviati, giro, avanti: (ms) => { adesso += ms; } };
}

const corpoConSistema = (testo = 'ciao') => ({ model: 'claude-finto-1', max_tokens: 1024, system: SISTEMA, messages: [{ role: 'user', content: testo }] });

test('cura 1: nessun preriscaldo all avvio della sessione; resta solo la rotta che chiama l interfaccia', () => {
  const sorgente = readFileSync(new URL('../src/http-app.mjs', import.meta.url), 'utf8');
  assert.equal(sorgente.split('preriscaldoCache.preriscalda(').length - 1, 1);
  assert.match(sorgente, /await preriscaldoCache\.preriscalda\(\{ sessione, modello: modelloChiesto \}\)/u);
});

test('cura 2: una sessione del progetto Y non preriscalda MAI il prefisso del progetto X; una del progetto X si', async () => {
  const b = banco({ progetti: { s1: 'C:/progetti/X', s2: 'C:/progetti/Y', s3: 'C:/progetti/X' } });
  await b.giro('s1', corpoConSistema());
  b.avanti(TTL_PRERISCALDO_MS + 1);
  assert.equal(await b.p.preriscalda({ sessione: 's2', modello: 'anthropic/claude-finto-1' }), 'nessun-prefisso');
  assert.equal(b.inviati.length, 0);
  assert.equal(await b.p.preriscalda({ sessione: 's3', modello: 'anthropic/claude-finto-1' }), 'inviato');
  assert.equal(b.inviati.length, 1);
  assert.deepEqual(b.inviati[0].corpo.system, SISTEMA);
});

test('cura 2: senza un progetto noto fra sessioni diverse non passa niente', async () => {
  const b = banco();
  await b.giro('s1', corpoConSistema());
  b.avanti(TTL_PRERISCALDO_MS + 1);
  assert.equal(await b.p.preriscalda({ sessione: 's2', modello: 'claude-finto-1' }), 'nessun-prefisso');
  assert.equal(b.inviati.length, 0);
});

test('cura 3: il corpo del preriscaldo e quello del giro vero sono uguali su tutti i campi che contano per la cache', async () => {
  const b = banco();
  const vero = {
    model: 'claude-finto-1', max_tokens: 4096, stream: true,
    tools: [{ name: 'leggi', description: 'Legge', input_schema: { type: 'object', properties: {} } }],
    system: [{ type: 'text', text: 'Regole' }],
    thinking: { type: 'adaptive' }, output_config: { effort: 'high' }, tool_choice: { type: 'auto', disable_parallel_tool_use: true },
    messages: [{ role: 'user', content: [{ type: 'text', text: 'prima domanda', cache_control: { type: 'ephemeral' } }] }],
  };
  await b.giro('s1', vero);
  b.avanti(TTL_PRERISCALDO_MS + 1);
  assert.equal(await b.p.preriscalda({ sessione: 's1' }), 'inviato');
  const caldo = b.inviati[0].corpo;
  for (const campo of ['model', 'tools', 'system', 'thinking', 'output_config', 'tool_choice', 'messages']) assert.deepEqual(caldo[campo], vero[campo], campo);
  assert.equal(caldo.max_tokens, 0);
  assert.equal('stream' in caldo, false);
});

test('cura 3: un tool_choice diverso e un altro prefisso (impronta diversa): il giro con l altro valore non conta come caldo', async () => {
  const b = banco();
  const base = { model: 'claude-finto-1', max_tokens: 10, messages: [{ role: 'user', content: [{ type: 'text', text: 'x', cache_control: { type: 'ephemeral' } }] }] };
  await b.giro('s1', { ...base, tool_choice: { type: 'any' } });
  b.avanti(1000);
  await b.giro('s1', { ...base, tool_choice: { type: 'auto' } });
  assert.equal(b.p.dimensioni().caldoFino, 2); // due impronte: con lo stesso valore sarebbe una sola
});

test('cura 5: una sessione eliminata esce da tutte le mappe', async () => {
  const b = banco({ progetti: { s1: 'X' } });
  await b.giro('s1', corpoConSistema());
  b.avanti(TTL_PRERISCALDO_MS + 1);
  assert.equal(await b.p.preriscalda({ sessione: 's1' }), 'inviato');
  assert.deepEqual(b.p.dimensioni(), { perSessione: 1, perModello: 1, caldoFino: 1, ultimoPerSessione: 1 });
  b.p.dimentica('s1');
  assert.deepEqual(b.p.dimensioni(), { perSessione: 0, perModello: 0, caldoFino: 0, ultimoPerSessione: 0 });
  b.avanti(TTL_PRERISCALDO_MS + 1);
  assert.equal(await b.p.preriscalda({ sessione: 's1', modello: 'claude-finto-1' }), 'nessun-prefisso');
});

test('cura 5: caldoFino e ultimoPerSessione hanno un tetto', async () => {
  const progetti = {};
  for (let i = 0; i < 400; i += 1) progetti[`s${i}`] = `P${i}`;
  const b = banco({ progetti });
  for (let i = 0; i < 400; i += 1) await b.giro(`s${i}`, { ...corpoConSistema(), system: [{ ...SISTEMA[0], text: `progetto ${i}` }] });
  b.avanti(TTL_PRERISCALDO_MS + 1);
  for (let i = 336; i < 400; i += 1) assert.equal(await b.p.preriscalda({ sessione: `s${i}` }), 'inviato');
  const d = b.p.dimensioni();
  assert.ok(d.caldoFino <= 256, `caldoFino ${d.caldoFino}`);
  assert.ok(d.ultimoPerSessione <= 64, `ultimoPerSessione ${d.ultimoPerSessione}`);
  assert.ok(d.perSessione <= 64 && d.perModello <= 64, JSON.stringify(d));
});

test('cura 6: la fetch del preriscaldo rifiuta i redirect', async () => {
  const b = banco();
  await b.giro('s1', corpoConSistema());
  b.avanti(TTL_PRERISCALDO_MS + 1);
  assert.equal(await b.p.preriscalda({ sessione: 's1' }), 'inviato');
  assert.equal(b.inviati[0].opzioni.redirect, 'error');
});

/* Il percorso «fallito» libera il prefisso (righe con `caldoFino.delete`): subito dopo, un altra sessione dello stesso progetto lo
   preriscalda; senza la pulizia risponderebbe «ancora-caldo». */
test('cura 7: dopo un fallito, senza altri giri, il prefisso torna subito preriscaldabile da un altra sessione del progetto', async () => {
  for (const modo of ['null', '500', 'lancia']) {
    const stato = { modo };
    const b = banco({ progetti: { s1: 'X', s3: 'X' }, risposta: () => {
      if (stato.modo === '500') return new Response('{}', { status: 500 });
      if (stato.modo === 'lancia') throw new Error('rete giu');
      return Response.json({});
    } });
    await b.giro('s1', corpoConSistema(), () => (stato.modo === 'null' ? null : filoBuono()));
    b.avanti(TTL_PRERISCALDO_MS + 1);
    assert.equal(await b.p.preriscalda({ sessione: 's1' }), 'fallito', modo);
    stato.modo = 'ok';
    assert.equal(await b.p.preriscalda({ sessione: 's3', modello: 'claude-finto-1' }), 'inviato', modo);
  }
});
