/*
 * Riga 316, lotto N1d: le rotte `/queue/modifica` e `/queue/riordina`, e la nota «non salvato sul disco» che si chiude da sé.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import testiErrori from '../frontend/src/i18n/testi/errori-invio.js';
import testiServer from '../frontend/src/i18n/testi/server.js';
import { queuedMessageDelivered } from '../src/agui-events.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { creaCodaDelRegistro } from '../src/session-registry-coda.mjs';

async function ascolta(t, rispondi) {
  const fatte = [];
  const porta = (nome) => async (...a) => { fatte.push([nome, ...a]); return rispondi(nome, ...a); };
  const server = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null,
    sessionRegistry: { elenca: () => [], esiste: () => true, modificaCoda: porta('modificaCoda'), riordinaCoda: porta('riordinaCoda') } }));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const chiedi = async (coda, corpo, { metodo = 'POST', intestazioni = {} } = {}) => {
    const r = await fetch(`${base}/api/v1/sessions/s%201/queue/${coda}`, { method: metodo, headers: { 'content-type': 'application/json', ...intestazioni }, ...(metodo === 'POST' ? { body: JSON.stringify(corpo) } : {}) });
    return { stato: r.status, corpo: await r.json().catch(() => null) };
  };
  return { fatte, chiedi };
}
const CODA = { voci: [{ id: 'q-1', testo: 'x', inModifica: true }], inPausa: false, revisione: 5 };

test('N1D-R1 — modifica e riordina: gli argomenti arrivano alla porta del registro, la risposta porta la coda e il segno', async (t) => {
  const { fatte, chiedi } = await ascolta(t, (nome) => ({ ok: true, coda: CODA, ...(nome === 'modificaCoda' ? { segno: 'mio' } : {}) }));
  const apri = await chiedi('modifica', { id: 'q-1', revisione: 4, azione: 'apri' });
  assert.equal(apri.stato, 200, JSON.stringify(apri.corpo));
  assert.deepEqual(apri.corpo.data, { coda: CODA, segno: 'mio' });
  await chiedi('modifica', { id: 'q-1', revisione: 5, azione: 'salva', segno: 'mio', testo: 'nuovo' });
  await chiedi('modifica', { id: 'q-1', revisione: 5, azione: 'annulla', segno: 'mio', testo: 'ignorato' });
  assert.deepEqual((await chiedi('riordina', { revisione: 5, ids: ['b', 'a'] })).corpo.data, { coda: CODA });
  assert.deepEqual(fatte, [
    ['modificaCoda', 's 1', { id: 'q-1', revisione: 4, azione: 'apri', segno: null }],
    ['modificaCoda', 's 1', { id: 'q-1', revisione: 5, azione: 'salva', segno: 'mio', testo: 'nuovo' }],
    ['modificaCoda', 's 1', { id: 'q-1', revisione: 5, azione: 'annulla', segno: 'mio' }],
    ['riordinaCoda', 's 1', { revisione: 5, ids: ['b', 'a'] }],
  ]);
});

test('N1D-R2 — un corpo storto si ferma alla rotta: 400 e nessuna porta toccata', async (t) => {
  const { fatte, chiedi } = await ascolta(t, () => assert.fail('mai'));
  const buona = { id: 'q-1', revisione: 4, azione: 'apri' };
  for (const [coda, corpo] of [
    ['modifica', {}], ['modifica', { ...buona, id: '' }], ['modifica', { ...buona, revisione: '4' }], ['modifica', { ...buona, revisione: 1.5 }],
    ['modifica', { ...buona, azione: 'cancella' }], ['modifica', { ...buona, segno: 3 }], ['modifica', { ...buona, azione: 'salva' }],
    ['modifica', { ...buona, azione: 'salva', testo: 7 }],
    ['riordina', {}], ['riordina', { revisione: 4 }], ['riordina', { revisione: 4, ids: 'a' }], ['riordina', { revisione: 4, ids: ['a', 2] }], ['riordina', { ids: ['a'] }],
  ]) {
    const r = await chiedi(coda, corpo);
    assert.deepEqual([r.stato, r.corpo?.error?.code], [400, 'QUERY_INVALID'], JSON.stringify(corpo));
  }
  assert.deepEqual(fatte, []);
});

test('N1D-R3 — il rifiuto «è cambiata» porta il motivo e la coda di adesso; gli altri solo il motivo', async (t) => {
  let esito = { erroreAvvio: 'x', code: 'SESSION_NOT_READY', reason: 'queue-changed', coda: CODA };
  const { chiedi } = await ascolta(t, () => esito);
  const cambiata = await chiedi('riordina', { revisione: 1, ids: ['a'] });
  assert.equal(cambiata.corpo.ok, false);
  assert.ok(cambiata.stato >= 400 && cambiata.stato < 500);
  assert.deepEqual([cambiata.corpo.error.reason, cambiata.corpo.error.coda], ['queue-changed', CODA]);
  esito = { erroreAvvio: 'x', code: 'NOT_FOUND', reason: 'queue-message-gone' };
  const sparita = await chiedi('modifica', { id: 'a', revisione: 1, azione: 'apri' });
  assert.deepEqual([sparita.stato, sparita.corpo.error.reason, 'coda' in sparita.corpo.error], [404, 'queue-message-gone', false]);
});

test('N1D-R4 — la rotta senza accesso: una pagina di un altro sito non modifica né riordina, come per «Togli»', async (t) => {
  const { fatte, chiedi } = await ascolta(t, () => assert.fail('mai'));
  const intestazioni = { origin: 'https://altro.example', 'sec-fetch-site': 'cross-site' };
  const togli = await chiedi('annulla', { id: 'q-1' }, { intestazioni });
  assert.ok(togli.stato >= 400, 'premessa');
  for (const [coda, corpo] of [['modifica', { id: 'q-1', revisione: 4, azione: 'apri' }], ['riordina', { revisione: 4, ids: ['q-1'] }]]) {
    const r = await chiedi(coda, corpo, { intestazioni });
    assert.deepEqual([r.stato, r.corpo?.error?.code], [togli.stato, togli.corpo?.error?.code], coda);
    assert.equal((await chiedi(coda, corpo, { metodo: 'GET' })).stato, 405, `${coda}: solo POST`);
  }
  assert.deepEqual(fatte, []);
});

/* La coda da sola, col disco pilotato a mano: `righe[n].atterra()` o `.fallisce()`. */
function codaConDisco(codaMessaggi, { subito = null } = {}) {
  const note = []; const righe = []; const stato = { subito };
  const voce = { sessionId: 's', codaMessaggi, codaInPausa: false, conclusa: false };
  const coda = creaCodaDelRegistro({
    sessioni: new Map([['s', voce]]), cartellaStore: '/finta', broadcast: () => {},
    consegnaNota: (_voce, evento) => { note.push({ id: evento.value.id, stato: evento.value.stato, chiave: evento.value.messageChiave, frase: evento.value.message }); },
    scriviRigaSyncOInCoda: (_voce, _record, { suErroreInCoda }) => {
      if (stato.subito === true) return true;
      if (stato.subito) throw stato.subito;
      return new Promise((resolve, reject) => { righe.push({ atterra: resolve, fallisce: () => { suErroreInCoda(new Error('disco pieno')); reject(new Error('disco pieno')); } }); });
    },
    eRifiutoDellAffitto: () => false, eOrigineAsincrona: (o) => o === 'delega' || o === 'workflow' || o === 'sfondo', aspettaLAffitto: () => {},
    inFinestraDiChiusura: () => false, rifiuto: (code, reason) => ({ erroreAvvio: reason, code, reason }), rifiutoPerChiusura: () => ({ erroreAvvio: 'chiuso' }),
    fattiUscitaSfondo: (f) => f ?? {}, dispositivoValido: (x) => x ?? null, mano: { aspetta: () => ({}) }, chiuso: () => false,
  });
  return { voce, note, righe, stato, scrivi: () => coda.annunciaCoda(voce), respira: () => new Promise((r) => { setImmediate(r); }) };
}
const persona = { id: 'p', testo: 'della persona', autore: 'persona' };

test('N1D-N1 — guasto, scrittura buona, secondo guasto: due note, la prima chiusa; una riscrittura che fallisce la lascia aperta', async () => {
  const b = codaConDisco([persona]);
  b.scrivi(); b.righe[0].fallisce(); await b.respira();
  assert.equal(b.note.length, 1);
  const [prima] = b.note;
  assert.match(prima.id, /^coda-non-salvata-\d+$/u);
  assert.deepEqual([prima.stato, prima.frase], ['in-attesa', 'The waiting message was not saved to disk. TALOS paused it: send it yourself whenever you like.']);
  b.scrivi(); b.righe[1].fallisce(); await b.respira();
  assert.equal(b.note.every((n) => n.id === prima.id && n.stato === 'in-attesa'), true, 'stesso episodio, ancora aperto');
  b.scrivi(); b.righe[2].atterra(); await b.respira();
  assert.deepEqual([b.note.at(-1).id, b.note.at(-1).stato, b.note.at(-1).frase], [prima.id, 'adottata', 'The waiting message is now saved.']);
  const quante = b.note.length;
  b.scrivi(); b.righe[3].atterra(); await b.respira();
  assert.equal(b.note.length, quante, 'si chiude una volta sola');
  b.scrivi(); b.righe[4].fallisce(); await b.respira();
  assert.notEqual(b.note.at(-1).id, prima.id, 'il secondo guasto è una nota nuova');
  assert.equal(b.note.at(-1).stato, 'in-attesa');
  b.stato.subito = true; b.scrivi();
  assert.deepEqual([b.note.at(-1).stato, new Set(b.note.map((n) => n.id)).size], ['adottata', 2], 'anche una riga scritta subito la chiude');
});

test('N1D-N2 — un rifiuto immediato del disco non chiude la nota', async () => {
  const b = codaConDisco([persona]);
  b.scrivi(); b.righe[0].fallisce(); await b.respira();
  b.stato.subito = new Error('disco pieno');
  assert.equal(b.scrivi(), false);
  await b.respira();
  assert.equal(b.note.some((n) => n.stato === 'adottata'), false);
});

test('N1D-N3 — vale anche per sotto-agente, comando in sottofondo e Workflow: la loro nota si chiude con la frase di sempre', async () => {
  for (const [voce, chiave] of [
    [{ id: 'd', testo: 'esito', origine: 'delega', childId: 'c' }, 'server.sessionPersistence.childNotConfirmed'],
    [{ id: 'b', testo: 'uscita', origine: 'sfondo', toolCallId: 't', sfondo: {} }, 'server.sessionPersistence.backgroundNotConfirmed'],
    [{ id: 'w', testo: 'esito', origine: 'workflow', runId: 'r' }, 'server.sessionPersistence.workflowNotConfirmed'],
  ]) {
    const b = codaConDisco([voce]);
    b.scrivi(); b.righe[0].fallisce(); await b.respira();
    b.scrivi(); b.righe[1].atterra(); await b.respira();
    assert.deepEqual(b.note.map((n) => [n.stato, n.chiave]), [['in-attesa', chiave], ['adottata', 'server.sessionPersistence.lateLineAdded']]);
    assert.equal(b.note[0].id, b.note[1].id);
  }
});

test('N1D-N4 — le parole approvate, nelle due lingue', () => {
  const trova = (o, chiave) => chiave.split('.').reduce((v, k) => v?.[k], o);
  const cerca = (lingua, coda) => JSON.stringify(testiServer[lingua] ?? trova(testiServer, lingua)).includes(coda);
  assert.ok(cerca('it', 'Il messaggio in attesa non è stato salvato sul disco. TALOS l\'ha messo in pausa: invialo tu quando vuoi.')
    || cerca('it', 'Il messaggio in attesa non è stato salvato sul disco. TALOS l’ha messo in pausa: invialo tu quando vuoi.'));
  assert.ok(cerca('it', 'Il messaggio in attesa ora è salvato.'));
  assert.ok(cerca('en', 'The waiting message was not saved to disk. TALOS paused it: send it yourself whenever you like.'));
  assert.ok(cerca('en', 'The waiting message is now saved.'));
  for (const lingua of ['it', 'en']) {
    const tutto = JSON.stringify(testiErrori[lingua]);
    for (const motivo of ['queue_changed', 'queue_message_not_yours', 'queue_answer_not_removable', 'queue_message_edited_elsewhere', 'queue_message_in_edit', 'queue_order_incomplete',
      'queue_message_too_long_to_edit', 'queue_change_not_saved_to_disk']) assert.ok(tutto.includes(motivo), `${lingua}: ${motivo}`);
  }
  /* owner 26/12/2026: solo la risposta in ritardo non si toglie. Le altre voci non tue si tolgono, e la loro frase non dice il contrario */
  const parole = (lingua, motivo) => testiErrori[lingua][`QUERY_INVALID.${motivo}`];
  assert.equal(parole('it', 'queue_answer_not_removable'), 'Questa voce non l’hai scritta tu: non si può modificare, spostare né togliere');
  assert.equal(parole('en', 'queue_answer_not_removable'), 'You did not write this item: it cannot be edited, moved or removed');
  assert.equal(parole('it', 'queue_message_not_yours'), 'Questa voce non l’hai scritta tu: non si può modificare né spostare');
});

test('N1D-E1 — l’ora di lettura è additiva: senza, l’evento di un giornale di prima è identico byte per byte', () => {
  assert.equal(JSON.stringify(queuedMessageDelivered({ testo: 'x' })), '{"type":"QueuedMessageDelivered","testo":"x"}');
  assert.equal(JSON.stringify(queuedMessageDelivered({ testo: 'x', timestamp: NaN })), '{"type":"QueuedMessageDelivered","testo":"x"}');
  assert.equal(queuedMessageDelivered({ testo: 'x', timestamp: 5 }).timestamp, 5);
});
