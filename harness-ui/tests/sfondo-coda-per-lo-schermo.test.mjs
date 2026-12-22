/*
 * Cura 0.2.9 (19/12) — la nota di un sottofondo finito, consegnata a giro in corso (`QueuedMessageDelivered`, durevole: giornale,
 *   SSE di PC, telefono e CLI, esportazione), portava il comando in chiaro. Lo schermo riceve la nota coperta; il modello legge la
 *   vera dal vivo, dopo un RunError e dopo una ricarica (la riga `consegna-coda-vera` del giornale, che non è un evento).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { consegnaSfondoPerLoSchermo, testoVeroDellaConsegna, testiVeriDalGiornale } from '../src/sfondo-per-lo-schermo.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const TOKEN = 'sk-test-abcdefghijklmnopqrstuvwxyz0123';
const BEARER = `curl -H "Authorization: Bearer ${TOKEN}" https://x.example &`;
const NOTA_VERA = `The background command \`${BEARER}\` completed (exit code 0).`;

function runtimeControllabile() {
  const runs = [];
  return {
    runs,
    avviaSessioneFn(input) {
      let resolve;
      const promise = new Promise((r) => { resolve = r; });
      const index = runs.length;
      runs.push({ input, resolve });
      input.onEvento({ type: 'RunStarted', threadId: `t${index}`, runId: `r${index}`, input: input.task });
      return promise;
    },
    errore(index) {
      const run = runs[index];
      run.input.onEvento({ type: 'RunError', code: 'provider', message: 'boom' });
      run.resolve({ ok: false, esito: { comeFinita: 'errore', detto: 'boom' } });
    },
  };
}
const opzioni = (cartellaStore, runtime) => ({ cartellaStore, avviaSessioneFn: runtime.avviaSessioneFn,
  preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'avvia il server' } }),
  modello: 'm', chiave: 'k', cartellaEsisteFn: () => true });
async function conStore(corpo) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-sfondo-coda-'));
  try { await corpo(cartellaStore); }
  finally {
    try { await attendiScritture({ cartellaStore }); } catch { /* la pulizia serve comunque */ }
    rimuoviCartellaDiProva(cartellaStore);
  }
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const testoDi = (c) => (typeof c === 'string' ? c : String(c?.testo ?? ''));
const haLaNotaVera = (messaggi) => (messaggi ?? []).some((m) => m?.role === 'user' && m.content === NOTA_VERA);

test('SCS-01: the delivered background note is covered on the wire and in the journal events; the model reads it whole, after a RunError and after a reload', () => conStore(async (cartellaStore) => {
  const runtime = runtimeControllabile();
  const eventi = [];
  const registry = createSessionRegistry(opzioni(cartellaStore, runtime));
  const { sessionId } = registry.avvia('task');
  registry.iscriviti(sessionId, (e) => eventi.push(e));
  runtime.runs[0].input.segnalaUscitaSfondo({ toolCallId: 'call_bg', codice: 0, segnale: null, comando: BEARER, file: null });
  await pausa(70);
  const alModello = runtime.runs[0].input.codaMessaggiFn();
  assert.equal(testoDi(alModello), NOTA_VERA, 'AL CONTRARIO: the live model reads the real command');
  const consegne = eventi.filter((e) => e?.type === 'QueuedMessageDelivered' && e.origine === 'sfondo');
  assert.equal(consegne.length, 1, 'premise: the note was delivered');
  assert.ok(!JSON.stringify(consegne[0]).includes(TOKEN), JSON.stringify(consegne[0]));
  assert.ok(consegne[0].testo.includes('Bearer [redacted]'), consegne[0].testo);
  runtime.errore(0);
  await registry.attendiAssestamento(sessionId);
  await pausa(50);
  const ripresa = registry.resume(sessionId, 'vai avanti');
  assert.notEqual(ripresa?.ok, false, JSON.stringify(ripresa));
  await pausa(50);
  assert.equal(runtime.runs.length, 2, 'premise: resumed after the RunError');
  assert.ok(haLaNotaVera(runtime.runs[1].input.messaggiIniziali), 'after the RunError the model still reads the real command');
  runtime.errore(1);
  await registry.attendiAssestamento(sessionId);
  await attendiScritture({ cartellaStore });
  const righe = readFileSync(join(cartellaStore, `${sessionId}.jsonl`), 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r));
  const eventiConToken = righe.filter((r) => typeof r.type === 'string' && JSON.stringify(r).includes(TOKEN));
  assert.deepEqual(eventiConToken.filter((r) => r.type === 'QueuedMessageDelivered'), [], 'no QueuedMessageDelivered event of the journal carries the token');
  await registry.chiudi?.();

  const runtime2 = runtimeControllabile();
  const ricaricato = createSessionRegistry(opzioni(cartellaStore, runtime2));
  await ricaricato.ripristina();
  const rigiocati = [];
  ricaricato.iscriviti(sessionId, (e) => rigiocati.push(e));
  assert.ok(!rigiocati.some((e) => e?.type === 'QueuedMessageDelivered' && JSON.stringify(e).includes(TOKEN)), 'the replay never carries the token');
  const esportato = JSON.stringify(ricaricato.esporta(sessionId)?.eventi ?? ricaricato.esporta(sessionId));
  assert.ok(!/QueuedMessageDelivered[^}]*sk-test/.test(esportato), 'the export never carries the token in the delivery');
  const dopo = ricaricato.resume(sessionId, 'ancora');
  assert.notEqual(dopo?.ok, false, JSON.stringify(dopo));
  await pausa(50);
  assert.equal(runtime2.runs.length, 1, 'premise: resumed after the reload');
  assert.ok(haLaNotaVera(runtime2.runs[0].input.messaggiIniziali), 'after a reload the model still reads the real command');
  runtime2.errore(0);
  await ricaricato.attendiAssestamento(sessionId);
  await ricaricato.chiudi?.();
}));

test('SCS-02: the pure pieces: a harmless command is unchanged and leaves no journal row; a missing row falls back to the event text', () => {
  const scritte = [];
  const voce = {};
  const innocua = consegnaSfondoPerLoSchermo(voce, { id: 'q1', testo: 'The background command `npm run dev &` completed (exit code 0).', origine: 'sfondo', sfondo: { comando: 'npm run dev &' } }, (_v, r) => scritte.push(r));
  assert.equal(innocua, 'The background command `npm run dev &` completed (exit code 0).');
  assert.equal(scritte.length, 0);
  const coperta = consegnaSfondoPerLoSchermo(voce, { id: 'q2', testo: NOTA_VERA, origine: 'sfondo', sfondo: { comando: BEARER } }, (_v, r) => scritte.push(r));
  assert.ok(!coperta.includes(TOKEN) && coperta.includes('Bearer [redacted]'), coperta);
  assert.deepEqual(scritte, [{ tipo: 'consegna-coda-vera', codaId: 'q2', testo: NOTA_VERA }]);
  assert.equal(testoVeroDellaConsegna({ codaId: 'q2', testo: coperta }, voce.testiVeriDellaCoda), NOTA_VERA);
  assert.equal(testoVeroDellaConsegna({ codaId: 'q9', testo: 'x' }, voce.testiVeriDellaCoda), 'x');
  assert.equal(testiVeriDalGiornale(scritte).get('q2'), NOTA_VERA);
  const rotto = consegnaSfondoPerLoSchermo({}, { id: 'q3', testo: NOTA_VERA, origine: 'sfondo', sfondo: { comando: BEARER } }, () => { throw new Error('disk'); });
  assert.ok(!rotto.includes(TOKEN), 'a failed journal row never uncovers the screen');
});

test('SCS-03: a RunError right after the delivery, then a reload: the resumed model reads the real note from the journal row', () => conStore(async (cartellaStore) => {
  const runtime = runtimeControllabile();
  const registry = createSessionRegistry(opzioni(cartellaStore, runtime));
  const { sessionId } = registry.avvia('task');
  runtime.runs[0].input.segnalaUscitaSfondo({ toolCallId: 'call_bg', codice: 0, segnale: null, comando: BEARER, file: null });
  await pausa(70);
  assert.equal(testoDi(runtime.runs[0].input.codaMessaggiFn()), NOTA_VERA);
  runtime.errore(0);
  await registry.attendiAssestamento(sessionId);
  await attendiScritture({ cartellaStore });
  await registry.chiudi?.();
  const runtime2 = runtimeControllabile();
  const ricaricato = createSessionRegistry(opzioni(cartellaStore, runtime2));
  await ricaricato.ripristina();
  const dopo = ricaricato.resume(sessionId, 'ancora');
  assert.notEqual(dopo?.ok, false, JSON.stringify(dopo));
  await pausa(50);
  assert.equal(runtime2.runs.length, 1, 'premise: resumed after the reload');
  const messaggi = runtime2.runs[0].input.messaggiIniziali;
  assert.ok(haLaNotaVera(messaggi), JSON.stringify(messaggi));
  runtime2.errore(0);
  await ricaricato.attendiAssestamento(sessionId);
  await ricaricato.chiudi?.();
}));
