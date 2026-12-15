/*
 * PROPOSTE DI SEGUITO (riga 238, 0.2.7) — il registro. A giro concluso con successo e interruttore acceso: UNA chiamata in più, col
 * modello della chat, e l'evento `talos.seguiti` effimero (mai sul disco, mai nella rigiocata). Da spento, o senza la porta (la CLI di
 * oggi), niente cambia: zero chiamate, zero eventi. Ogni «quando no» del server cablato sul registro vero. Il servizio del giro è finto
 * (eventi e risultato copiati dalla forma di `agent-service.mjs`, `esitoInEventoFinale`); la chiamata dei seguiti è iniettata.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { improntaDellaRichiesta, MARCATORE_CACHE_CINQUE_MINUTI } from '../src/kernel/talosHarness.mjs';

const MODELLO = 'openrouter:prova/modello-chat';
const ATTREZZI = [{ type: 'function', function: { name: 'leggi', parameters: {} } }];
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

function storiaDel(giro, risposta = `Risposta ${giro}.`) {
  return [{ role: 'system', content: 'You are TALOS.' }, { role: 'user', content: `Domanda ${giro}` }, { role: 'assistant', content: risposta }];
}

/** Il servizio del giro, finto: RunStarted, testo, RunFinished come `esitoInEventoFinale`, e il risultato col suo `statoCache`. */
function servizioFinto({ esito = () => ({ comeFinita: 'concluso' }), ok = true, ritardo = 0 } = {}) {
  let giro = 0;
  return async (input) => {
    giro += 1;
    const n = giro;
    const runId = `r${n}`;
    input.onEvento({ type: 'RunStarted', threadId: 't', runId });
    if (ritardo) await attesa(ritardo);
    const storia = storiaDel(n);
    const fatto = { detto: `Risposta ${n}.`, messaggiFinali: storia, compattazioni: 0, premesseNegate: [], usage: null,
      statoCache: { ...improntaDellaRichiesta({ modello: MODELLO, messaggi: storia.slice(0, 2), attrezzi: ATTREZZI }), attrezziInviati: ATTREZZI,
        marcatoreInviato: MARCATORE_CACHE_CINQUE_MINUTI, durataMs: 300_000 }, ...esito(n) };
    input.onEvento(fatto.comeFinita === 'concluso'
      ? { type: 'RunFinished', threadId: 't', runId, outcome: { type: 'success' }, result: { detto: fatto.detto, usage: null } }
      : { type: 'RunError', message: fatto.detto, code: fatto.comeFinita });
    return { threadId: 't', runId, ok: ok && fatto.comeFinita === 'concluso', esito: fatto, erroreInterno: null };
  };
}

function banco({ acceso = true, opzioni = {}, servizio = servizioFinto(), risposta = '{"seguiti":["Run the tests and show me what fails","Show the diff","Commit it"]}' } = {}) {
  const chiamate = [];
  const eventi = [];
  const registro = createSessionRegistry({
    cartellaStore: mkdtempSync(join(tmpdir(), 'seg-reg-')), guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: async () => ({ ok: true, cartella: tmpdir(), task: { consegna: 'Domanda 1' } }),
    modello: MODELLO, chiave: 'k', avviaSessioneFn: servizio,
    ...(acceso === 'assente' ? {} : { seguitiAccesiFn: () => acceso }),
    chiediSeguitiFn: async (o) => { chiamate.push(o); return { scelta: { content: typeof risposta === 'function' ? await risposta(o) : risposta }, usage: { prompt_tokens: 900, prompt_tokens_details: { cached_tokens: 850 }, completion_tokens: 30 }, finishReason: 'stop' }; },
    ...opzioni,
  });
  /* secondo giro (R-REG-03): chi ascolta è la finestra, che dichiara `talos.seguiti`; senza nessun client capace la chiamata non parte */
  return { registro, chiamate, eventi, ascolta(id) { registro.iscriviti(id, (e) => eventi.push(e), 0, { capacita: ['talos.seguiti'] }); } };
}
const seguitiDi = (eventi) => eventi.filter((e) => e?.type === 'CUSTOM' && e.name === 'talos.seguiti');
async function finoA(cond, ms = 3000) { for (let t = 0; t < ms && !cond(); t += 20) await attesa(20); }

test('SEG-REG-01: acceso — UNA chiamata in più col modello della chat sulla sua cache, e l\'evento effimero dopo il RunFinished', async () => {
  const b = banco();
  const { sessionId } = b.registro.avvia('t1');
  b.ascolta(sessionId);
  await finoA(() => seguitiDi(b.eventi).length > 0);
  const [evento] = seguitiDi(b.eventi);
  assert.ok(evento, 'l\'evento arriva');
  assert.equal(b.chiamate.length, 1, 'una chiamata sola per giro');
  const c = b.chiamate[0];
  assert.equal(c.modello, MODELLO, 'sempre il modello della chat');
  assert.deepEqual(c.attrezzi, ATTREZZI, 'gli stessi attrezzi del giro: la cache si rilegge');
  assert.deepEqual(c.marcatoreDiCache, { type: 'ephemeral' });
  assert.deepEqual(c.messaggi.slice(0, 3), storiaDel(1));
  assert.match(c.messaggi.at(-1).content, /^\[TALOS: suggested next messages request/u);
  assert.equal(c.chiave, 'k');
  assert.deepEqual(evento.value.voci, ['Run the tests and show me what fails', 'Show the diff', 'Commit it']);
  assert.equal(evento.value.tab, 'Run the tests and show me what fails');
  assert.equal(evento.value.forma, 'cache');
  assert.equal(evento.value.runId, 'r1');
  assert.deepEqual(evento.value.misura, { ingresso: 900, uscita: 30, daCache: 850, costo: null });
  assert.equal(evento._sequenza, undefined, 'effimero: niente numero, niente disco, niente rigiocata');
  const indiceFine = b.eventi.findIndex((e) => e?.type === 'RunFinished');
  assert.ok(indiceFine >= 0 && indiceFine < b.eventi.indexOf(evento), 'dopo il RunFinished');
  const rigiocati = [];
  b.registro.iscriviti(sessionId, (e) => rigiocati.push(e), 0);
  assert.equal(seguitiDi(rigiocati).length, 0, 'chi apre dopo non lo riceve');
});

test('SEG-REG-02: AL CONTRARIO — spento, o senza la porta (la CLI di oggi): zero chiamate, zero eventi', async () => {
  for (const acceso of [false, 'assente']) {
    const b = banco({ acceso });
    const { sessionId } = b.registro.avvia('t1');
    b.ascolta(sessionId);
    await finoA(() => b.eventi.some((e) => e?.type === 'RunFinished'));
    await attesa(150);
    assert.equal(b.chiamate.length, 0, `acceso=${acceso}`);
    assert.equal(seguitiDi(b.eventi).length, 0);
  }
});

test('SEG-REG-03: quando no — giro fallito, giri esauriti, senza nessuno davanti, piano a crediti', async () => {
  const casi = [
    { nome: 'giri-esauriti', servizio: servizioFinto({ esito: () => ({ comeFinita: 'giri-esauriti' }) }) },
    { nome: 'senza-testo', servizio: servizioFinto({ esito: () => ({ detto: '' }) }) },
    { nome: 'attrezzo in fondo', servizio: servizioFinto({ esito: (n) => ({ messaggiFinali: [...storiaDel(n).slice(0, 2), { role: 'assistant', content: null, tool_calls: [{ id: 'x', type: 'function', function: { name: 'leggi', arguments: '{}' } }] }] }) }) },
    { nome: 'senza-persona', avvio: { senzaInterfaccia: true } },
    { nome: 'a-crediti', opzioni: { modello: 'chatgpt:gpt-5.5', limitiDelPianoFn: () => ({ primario: { usatoPercento: 100 }, secondario: null, scattato: null }) } },
  ];
  for (const caso of casi) {
    const b = banco({ servizio: caso.servizio, opzioni: caso.opzioni });
    const { sessionId } = b.registro.avvia('t1', caso.avvio ?? {});
    b.ascolta(sessionId);
    await finoA(() => b.eventi.some((e) => e?.type === 'RunFinished' || e?.type === 'RunError'));
    await attesa(150);
    assert.equal(b.chiamate.length, 0, caso.nome);
    assert.equal(seguitiDi(b.eventi).length, 0, caso.nome);
  }
  /* verso contrario del credito: lo stesso piano con un limite non finito propone */
  const b = banco({ opzioni: { modello: 'chatgpt:gpt-5.5', limitiDelPianoFn: () => ({ primario: { usatoPercento: 30 }, secondario: null, scattato: null }) } });
  const { sessionId } = b.registro.avvia('t1');
  b.ascolta(sessionId);
  await finoA(() => b.chiamate.length > 0);
  assert.equal(b.chiamate.length, 1);
  assert.equal(b.chiamate[0].modello, 'chatgpt:gpt-5.5');
});

test('SEG-REG-04: un giro nuovo che parte mentre i seguiti sono in volo li ferma, e quelli vecchi non arrivano mai', async () => {
  let sblocca;
  const b = banco({ risposta: async (o) => { await new Promise((r) => { sblocca = r; o.segnaleStop?.addEventListener('abort', r); }); return '{"seguiti":["vecchio"]}'; } });
  const { sessionId } = b.registro.avvia('t1');
  b.ascolta(sessionId);
  await finoA(() => b.chiamate.length === 1);
  assert.equal(b.chiamate.length, 1);
  b.registro.resume(sessionId, 'Domanda 2');
  await finoA(() => b.chiamate[0].segnaleStop?.aborted === true);
  assert.equal(b.chiamate[0].segnaleStop?.aborted, true, 'il segnale della chiamata vecchia è fermato');
  sblocca?.();
  await finoA(() => b.chiamate.length === 2);
  await finoA(() => seguitiDi(b.eventi).length > 0);
  await attesa(100);
  const visti = seguitiDi(b.eventi);
  assert.ok(visti.every((e) => e.value.runId === 'r2'), `solo quelli del giro 2: ${JSON.stringify(visti.map((e) => e.value.runId))}`);
});

test('SEG-REG-05: una risposta illeggibile, una chiamata che fallisce: niente evento, il giro resta com\'è', async () => {
  for (const risposta of ['non è json', async () => { throw new Error('429'); }]) {
    const b = banco({ risposta });
    const { sessionId } = b.registro.avvia('t1');
    b.ascolta(sessionId);
    await finoA(() => b.chiamate.length === 1);
    await attesa(150);
    assert.equal(b.chiamate.length, 1);
    assert.equal(seguitiDi(b.eventi).length, 0);
    assert.equal(b.eventi.filter((e) => e?.type === 'RunError').length, 0, 'mai un errore del giro per un di più');
  }
});

test('SEG-REG-06: chi si collega dopo (un invio che riapre il flusso, una ricarica, il telefono) riceve i seguiti di adesso dopo il confine; un giro nuovo o l\'interruttore spento li tolgono', async () => {
  const { iscriviConRigiocata } = await import('../src/iscrizione-sessione.mjs');
  let acceso = true;
  const b = banco({ opzioni: { seguitiAccesiFn: () => acceso } });
  const { sessionId } = b.registro.avvia('t1');
  b.ascolta(sessionId);
  await finoA(() => seguitiDi(b.eventi).length === 1);
  const arrivati = [];
  const via = iscriviConRigiocata({ sessionRegistry: b.registro, sessionId, capacita: 'talos.seguiti', manda: (e) => arrivati.push(e) });
  const nomi = arrivati.filter((e) => e.type === 'CUSTOM').map((e) => e.name);
  assert.ok(nomi.indexOf('talos.seguiti') > nomi.indexOf('talos.fine-rigiocata'), `dopo il confine: ${nomi.join(' ')}`);
  assert.equal(nomi.filter((n) => n === 'talos.seguiti').length, 1, 'una volta sola: mai dalla storia');
  assert.deepEqual(arrivati.find((e) => e.name === 'talos.seguiti').value.voci, seguitiDi(b.eventi)[0].value.voci);
  via();
  acceso = false;
  assert.equal(b.registro.statoSeguiti(sessionId), null, 'spento: niente');
  acceso = true;
  assert.ok(b.registro.statoSeguiti(sessionId));
  b.registro.resume(sessionId, 'Domanda 2');
  await finoA(() => b.eventi.filter((e) => e?.type === 'RunStarted').length === 2);
  assert.equal(b.registro.statoSeguiti(sessionId), null, 'un giro nuovo scorda quelli di prima');
  assert.equal(b.registro.statoSeguiti('nessuna'), null);
  await finoA(() => seguitiDi(b.eventi).length === 2);
});
