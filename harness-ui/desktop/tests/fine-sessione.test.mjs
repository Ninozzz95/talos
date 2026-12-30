/*
 * 22/12/2026 (0.2.11): the end of the Windows session. The REAL main.mjs under the fake Electron, the REAL child-bootstrap.mjs in a Node of
 * its own, and the module alone with fake children. Nothing here ends, asks to end or blocks a real session, and no window is created.
 * The saving, measured with the real server and a slow disk, is in tests/fine-sessione-salva-le-chat.test.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaFineSessione } from '../fine-sessione.mjs';
import { MARGINE_FIGLIO_MS, TETTO_DOMANDA_MS, TETTO_FINE_SESSIONE_MS } from '../lifecycle.mjs';
import { giraMain } from './fixtures/electron-finto/gira-main.mjs';

const prove = mkdtempSync(join(tmpdir(), 'talos-fine-sessione-'));
test.after(() => { try { rmSync(prove, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a file still open */ } });

/** Fake children and a clock that moves only while the shell sleeps. */
function banco(processi) {
  let ora = 0; const b = { uscite: 0, registro: [], vivi: new Set(processi), cartella: mkdtempSync(join(prove, 'banco-')), adesso: () => ora, passa: ms => { ora += ms; } };
  const figli = new Set(processi.map(proc => ({ proc })));
  b.f = creaFineSessione({ figli, cartella: b.cartella, esci: () => { b.uscite += 1; figli.clear(); b.suEsci?.(); }, registra: r => b.registro.push(r),
    vivo: p => b.vivi.has(p), dormi: ms => { ora += ms; b.suSonno?.(ora); }, adesso: () => ora });
  return b;
}
const processo = (pid, send = () => {}, connected = true) => { const p = { pid, connected, messaggi: [], send(m) { p.messaggi.push(m); send(m); } }; return p; };

test('SESSION-END-WIRE-01: the main window tells the shell that the session ends: one orderly exit, and the service is already gone', async () => {
  const { rapporto, errori, registro } = await giraMain(prove, { ambiente: { PROVA_DURANTE: 'finestra:session-end' } });
  assert.equal(rapporto?.fine, 'quit', errori); assert.deepEqual(rapporto.errori, []); assert.equal(rapporto.ferme, 0);
  assert.match(registro, /Windows chiude la sessione: servizio locale uscito dopo \d+ ms/u);
});

test('SESSION-END-WIRE-02: the question closes nothing and blocks nothing: the shell goes on to the end of its script', async () => {
  const { rapporto, errori, registro } = await giraMain(prove, { ambiente: { PROVA_DURANTE: 'finestra:query-session-end' } });
  assert.equal(rapporto?.fine, 'copione', errori); assert.deepEqual(rapporto.errori, []); assert.equal(rapporto.ferme, 0);
  assert.match(registro, /Windows chiede di chiudere la sessione: scritture concluse dopo \d+ ms/u);
  assert.doesNotMatch(registro, /in-chiusura/u);
});

test('SESSION-END-DEAD: no child, a dead child, a closed channel, a channel that throws: no wait and no exception', () => {
  const chiuso = processo(1, () => {}, false); const lancia = processo(2, () => { throw new Error('ERR_IPC_CHANNEL_CLOSED'); }); const morto = processo(3);
  for (const processi of [[], [chiuso, lancia, morto]]) {
    const b = banco(processi); b.vivi.clear();
    b.f.domanda(); b.f.fine(); b.f.domanda(); b.f.fine();
    assert.equal(b.adesso(), 0); assert.equal(b.uscite, 1); assert.equal(b.registro.length, 2);
  }
  assert.deepEqual(chiuso.messaggi, []);
});

test('SESSION-END-ORDER: the child is told first, with the short time, and an exit that throws does not stop the wait', () => {
  const p = processo(7); const b = banco([p]); let detti = null;
  b.suEsci = () => { detti = structuredClone(p.messaggi); throw new Error('no'); }; // checked outside: the module swallows what the exit throws
  b.suSonno = ora => { if (ora >= 700) b.vivi.delete(p); };
  b.f.fine();
  assert.deepEqual(detti, [{ tipo: 'chiudi', entroMs: TETTO_FINE_SESSIONE_MS - MARGINE_FIGLIO_MS }]);
  assert.equal(b.adesso(), 700); assert.match(b.registro.at(-1), /uscito dopo 700 ms/u);
});

test('SESSION-END-LIMITS: a child that never answers holds Windows less than 5 s, and the same question on another window does not wait again', () => {
  const p = processo(8); const b = banco([p]);
  b.f.domanda(); assert.equal(b.adesso(), TETTO_DOMANDA_MS);
  b.f.domanda(); assert.equal(b.adesso(), TETTO_DOMANDA_MS); assert.equal(p.messaggi.length, 1);
  b.passa(1_000); b.suSonno = () => writeFileSync(p.messaggi.at(-1).ricevuta, '');
  b.f.domanda(); assert.equal(p.messaggi.length, 2, 'a new question later is asked again');
  assert.notEqual(p.messaggi[0].ricevuta, p.messaggi[1].ricevuta, 'a late receipt never answers the next question');
  assert.deepEqual(readdirSync(b.cartella), []);
  b.suSonno = null; const prima = b.adesso(); b.f.fine();
  assert.equal(b.adesso() - prima, TETTO_FINE_SESSIONE_MS); assert.ok(TETTO_FINE_SESSIONE_MS < 5_000 && TETTO_DOMANDA_MS < 5_000);
});

test('SESSION-END-EVERY-WINDOW: a hidden or second window is heard too, and the handlers never touch the event', () => {
  const p = processo(9); const b = banco([p]); b.vivi.clear();
  const principale = new EventEmitter(); const bolla = new EventEmitter();
  b.f.ascolta(principale); b.f.ascolta(bolla);
  const evento = { preventDefault() { throw new Error('never block the choice of the user'); } };
  bolla.emit('query-session-end', evento); assert.equal(b.uscite, 0);
  bolla.emit('session-end', evento); principale.emit('session-end', evento); assert.equal(b.uscite, 1);
});

/** The real bootstrap in a Node of its own, with a program that takes the SIGTERM and never leaves by itself. */
function figlioVero(t, programma) {
  const figlio = spawn(process.execPath, ['--import', new URL('../child-bootstrap.mjs', import.meta.url).href, '--input-type=module', '-e', programma + '; setInterval(() => {}, 1000); process.send("via");'],
    { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true });
  t.after(() => { if (figlio.exitCode === null) figlio.kill(); });
  return figlio;
}

test('SESSION-END-CHILD-SAVE: with no server yet the receipt comes at once, a wrong path does not kill the child, and it goes on', { timeout: 20_000 }, async t => {
  const figlio = figlioVero(t, ''); await once(figlio, 'message');
  const ricevuta = join(prove, 'ricevuta');
  figlio.send({ tipo: 'salva' }); figlio.send({ tipo: 'salva', ricevuta: join(prove, 'non', 'esiste') }); figlio.send({ tipo: 'salva', ricevuta });
  for (let i = 0; i < 100 && !existsSync(ricevuta); i += 1) await new Promise(ok => setTimeout(ok, 20));
  assert.ok(existsSync(ricevuta)); assert.equal(figlio.exitCode, null);
});

test('SESSION-END-CHILD-SHORTER: a closing already started gets shorter, never longer, and the server hears it once', { timeout: 20_000 }, async t => {
  const figlio = figlioVero(t, 'process.on("SIGTERM", r => process.send(r))'); await once(figlio, 'message');
  const detti = []; figlio.on('message', m => detti.push(m));
  const da = performance.now();
  figlio.send({ tipo: 'chiudi' }); figlio.send({ tipo: 'chiudi', entroMs: 600 }); figlio.send({ tipo: 'chiudi' }); figlio.send({ tipo: 'chiudi', entroMs: 'x' }); figlio.send({ tipo: 'chiudi', entroMs: -5 });
  const [codice] = await once(figlio, 'exit');
  const dopo = performance.now() - da;
  assert.equal(codice, 0); assert.ok(dopo >= 500 && dopo < 6_000, `${Math.round(dopo)} ms`); // 600 asked; a closing that does not get shorter takes 9_500
  assert.deepEqual(detti, [{ entroMs: 9_500 }]);
});
