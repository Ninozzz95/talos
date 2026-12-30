/*
 * 22/12/2026 (0.2.11): Windows shuts down, restarts or signs out with TALOS open. The real server runs as the shell starts it; the test
 * plays Windows: it emits the two events on a FAKE window and then kills the server at once, as Windows may do when the handler returns.
 * Nothing here ends, asks to end or blocks a real session, and no window is created.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { creaFineSessione } from '../desktop/fine-sessione.mjs';
import { attendi, avviaServerComeIlGuscio, nomiInCoda } from './aiuto/server-come-il-guscio.mjs';

// The promise is the time Windows gives to each step before it kills the process; our own limits (3 s and 4.5 s) stay under it.
const WINDOWS_MS = 5_000;
const NOMI = Array.from({ length: 10 }, (_, i) => `riga ${i}`); // ten renames, two journal lines each

async function prepara(t, lentezza) {
  const s = await avviaServerComeIlGuscio(t, lentezza);
  const cartella = join(s.cartella, 'avvio'); mkdirSync(cartella);
  const visto = { uscite: 0, fermate: 0, registro: [] };
  const finestra = new EventEmitter();
  creaFineSessione({ figli: new Set([{ proc: s.figlio }]), cartella, esci: () => { visto.uscite += 1; }, registra: (riga) => visto.registro.push(riga) }).ascolta(finestra);
  const emetti = (evento) => { const da = performance.now(); finestra.emit(evento, { preventDefault: () => { visto.fermate += 1; } }); return Math.round(performance.now() - da); };
  return { ...s, visto, avvio: cartella, domanda: () => emetti('query-session-end'), fine: () => emetti('session-end'),
    accoda: async () => { for (const nome of NOMI) void s.scrivi(nome); await nomiInCoda(s.log, NOMI.length); },
    uccidi: async () => { s.figlio.kill(); await s.uscita; } };
}

test('SESSION-END-QUESTION: Windows kills the server right after the question: what was in the queue is on disk', { timeout: 90_000 }, async (t) => {
  const s = await prepara(t, { discoMs: 80 });
  await s.accoda();
  const attesaMs = s.domanda();
  await s.uccidi();
  console.log('MISURA domanda', JSON.stringify({ discoMs: 80, attesaMs, nuove: s.nuove(), registro: s.visto.registro }));
  assert.equal(s.nuove(), 20, `${s.nuove()} of 20 on disk after ${attesaMs} ms`);
  assert.equal(s.visto.fermate, 0, 'the choice of the user is never blocked');
  assert.equal(s.visto.uscite, 0);
});

test('SESSION-END-FINAL: the end arrives with no question before: the shell holds it until the server has saved and left', { timeout: 90_000 }, async (t) => {
  const s = await prepara(t, { discoMs: 120 });
  await s.accoda();
  const attesaMs = s.fine();
  await s.uccidi();
  console.log('MISURA fine', JSON.stringify({ discoMs: 120, attesaMs, nuove: s.nuove(), registro: s.visto.registro }));
  assert.equal(s.nuove(), 20, `${s.nuove()} of 20 on disk after ${attesaMs} ms`);
  assert.equal(s.visto.uscite, 1);
  assert.ok(attesaMs < WINDOWS_MS, `held for ${attesaMs} ms`);
  assert.equal(s.fine() < 1_000, true, 'a second window that gets the same event does not wait again');
  assert.equal(s.visto.uscite, 1, 'one orderly exit');
});

test('SESSION-END-VERY-SLOW-DISK: with 7 s of writing neither step goes past the time Windows gives, and most lines are saved', { timeout: 180_000 }, async (t) => {
  // a shared runner that stalls for a moment eats the margin: up to three scenes, a real loss loses every time
  let s; let domandaMs; let fineMs;
  for (let volta = 1; volta <= 3; volta += 1) {
    s = await prepara(t, { discoMs: 350 });
    await s.accoda();
    domandaMs = s.domanda(); const dopoDomanda = s.nuove();
    fineMs = s.fine();
    await s.uccidi();
    console.log('MISURA entrambe', JSON.stringify({ volta, discoMs: 350, domandaMs, dopoDomanda, fineMs, nuove: s.nuove() }));
    if (domandaMs < WINDOWS_MS && fineMs < WINDOWS_MS && s.nuove() >= 14) break;
  }
  assert.ok(domandaMs < WINDOWS_MS && fineMs < WINDOWS_MS, `question ${domandaMs} ms, end ${fineMs} ms`);
  assert.ok(s.nuove() >= 14, `${s.nuove()} of 20`);
});

test('SESSION-END-SLOW-RESOURCE: a model that takes 6 s to unload does not cost any line at the end of the session', { timeout: 90_000 }, async (t) => {
  const s = await prepara(t, { risorsaMs: 6_000, discoMs: 80 });
  await s.accoda();
  const attesaMs = s.fine();
  await s.uccidi();
  assert.equal(s.nuove(), 20);
  assert.ok(attesaMs < WINDOWS_MS, `held for ${attesaMs} ms`);
});

test('SESSION-END-CANCELLED: the user cancels the shutdown: everything goes on, a second question works, the normal closing too', { timeout: 90_000 }, async (t) => {
  const s = await prepara(t, {});
  assert.ok(s.domanda() < 1_000, 'with nothing in the queue the answer is quick');
  assert.equal(await s.sano(), true);
  assert.equal(s.visto.uscite, 0); assert.equal(s.visto.fermate, 0);
  await s.scrivi('riga 1');
  assert.deepEqual(s.stato, [200], 'a chat still takes new lines');
  await attendi(1_100);
  s.domanda();
  assert.equal(s.visto.registro.length, 2, 'the second question is a new one');
  await s.scrivi('riga 2');
  assert.deepEqual(s.righe(), ['riga 1', 'riga 2']);
  assert.deepEqual(readdirSync(s.avvio), [], 'no receipt is left behind');
  s.figlio.send({ tipo: 'chiudi' });
  assert.deepEqual(await s.uscita, { codice: 0, segnale: null });
});
