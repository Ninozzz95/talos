/**
 * «Sopra-talos» (0.2.6, judge v3146 point b), the shell half: TALOS reduces its main window for the whole computer use task and puts it
 * back as it was at the end, also when the task stops, fails, the person presses Stop, the server dies or the app closes.
 * Fake windows only: no test touches a real window of the PC.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as modulo from '../scansa-finestra.mjs';

const creaScansa = (...a) => modulo.creaScansa(...a);

/** A fake BrowserWindow with the states Windows gives: normal, maximized, full screen, minimized, hidden (tray). Every call is counted. */
function finestraFinta({ massimizzata = false, schermoIntero = false, ridotta = false, nascosta = false } = {}) {
  const f = { stato: { massimizzata, schermoIntero, ridotta, nascosta, distrutta: false }, chiamate: [] };
  const segna = (n) => f.chiamate.push(n);
  Object.assign(f, {
    isDestroyed: () => f.stato.distrutta,
    isMinimized: () => f.stato.ridotta,
    isMaximized: () => f.stato.massimizzata && !f.stato.ridotta, // Windows: IsZoomed is false while iconic
    isFullScreen: () => f.stato.schermoIntero,
    isVisible: () => !f.stato.nascosta && !f.stato.ridotta, // Electron on Windows: WS_VISIBLE && !IsMinimized
    minimize: () => { segna('minimize'); f.stato.ridotta = true; },
    restore: () => { segna('restore'); f.stato.ridotta = false; f.stato.nascosta = false; },
    maximize: () => { segna('maximize'); f.stato.massimizzata = true; f.stato.ridotta = false; },
    setFullScreen: (v) => { segna(`setFullScreen:${v}`); f.stato.schermoIntero = v; },
    hide: () => { segna('hide'); f.stato.nascosta = true; },
  });
  return f;
}
const FIGLIO = { nome: 'server' }; const ALTRO = { nome: 'server-2' };
const SI = { tipo: 'scansati', ridotta: true }; const NO = { tipo: 'scansati', ridotta: false };

test('SC-01 normal end: reduced once when the task starts looking, put back once at the end', () => {
  const f = finestraFinta(); const s = creaScansa({ finestra: () => f });
  assert.equal(s.messaggio(FIGLIO, SI), true);
  assert.deepEqual(f.chiamate, ['minimize']);
  s.messaggio(FIGLIO, SI); // said again: nothing more
  assert.deepEqual(f.chiamate, ['minimize']);
  assert.equal(s.messaggio(FIGLIO, NO), true);
  assert.deepEqual(f.chiamate, ['minimize', 'restore']);
  assert.equal(f.isMinimized(), false);
});

test('SC-02 maximized before the task: maximized again after', () => {
  const f = finestraFinta({ massimizzata: true }); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI);
  f.stato.massimizzata = false; // a restore that forgets the maximized state
  s.messaggio(FIGLIO, NO);
  assert.equal(f.isMaximized(), true, JSON.stringify(f.chiamate));
});

test('SC-03 full screen before the task: full screen again after', () => {
  const f = finestraFinta({ schermoIntero: true }); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI);
  f.stato.schermoIntero = false; // Windows drops the full screen of a minimized window
  s.messaggio(FIGLIO, NO);
  assert.equal(f.isFullScreen(), true, JSON.stringify(f.chiamate));
  assert.equal(f.isMinimized(), false);
});

test('SC-04 already minimized by the person: never touched, it stays minimized after', () => {
  const f = finestraFinta({ ridotta: true }); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI); s.messaggio(FIGLIO, NO);
  assert.deepEqual(f.chiamate, []);
  assert.equal(f.isMinimized(), true);
});

test('SC-04b already minimized where a minimized window still says «visible» (Electron outside Windows): never touched either', () => {
  const f = finestraFinta({ ridotta: true }); f.isVisible = () => !f.stato.nascosta;
  const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI); s.messaggio(FIGLIO, NO);
  assert.deepEqual(f.chiamate, []);
});

test('SC-05 hidden in the tray: never shown by the task', () => {
  const f = finestraFinta({ nascosta: true }); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI); s.messaggio(FIGLIO, NO);
  assert.deepEqual(f.chiamate, []);
});

test('SC-06 the person opened it again during the task: at the end it is left as the person left it', () => {
  const f = finestraFinta(); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI);
  f.restore(); f.stato.massimizzata = true; f.chiamate.length = 0;
  s.messaggio(FIGLIO, NO);
  assert.deepEqual(f.chiamate, []);
});

test('SC-07 the server dies during the task (error, crash): the window comes back', () => {
  const f = finestraFinta({ massimizzata: true }); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI);
  s.figlioUscito(FIGLIO);
  assert.equal(f.isMinimized(), false);
  assert.equal(f.isMaximized(), true);
});

test('SC-08 two servers: back only when neither works on the screen; a server that never asked does not put it back', () => {
  const f = finestraFinta(); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI); s.messaggio(ALTRO, SI);
  s.messaggio(FIGLIO, NO);
  assert.equal(f.isMinimized(), true);
  s.figlioUscito({ nome: 'mai-chiesto' });
  assert.equal(f.isMinimized(), true);
  s.messaggio(ALTRO, NO);
  assert.equal(f.isMinimized(), false);
});

test('SC-09 only `{ tipo: scansati, ridotta: boolean }` from a server counts', () => {
  const f = finestraFinta(); const s = creaScansa({ finestra: () => f });
  for (const m of [null, {}, { tipo: 'sveglio', acceso: true }, { tipo: 'scansati', ridotta: 'true' }, { tipo: 'scansati' }]) assert.equal(s.messaggio(FIGLIO, m), false);
  assert.equal(s.messaggio(null, SI), false);
  assert.deepEqual(f.chiamate, []);
});

test('SC-10 the app closes during the task: the saved state is the one from before, and the window is not shown on the way out', () => {
  const f = finestraFinta({ massimizzata: true }); const s = creaScansa({ finestra: () => f });
  assert.equal(s.massimizzata(), null, 'outside a task the window says it itself');
  s.messaggio(FIGLIO, SI);
  assert.equal(f.isMaximized(), false, 'minimized: Windows says not maximized');
  assert.equal(s.massimizzata(), true, 'what `salva` writes: maximized, as before the task');
  s.chiudi();
  assert.deepEqual(f.chiamate, ['minimize'], 'no restore on the way out (Hermes main.ts:17703-17706)');
  s.messaggio(FIGLIO, NO);
  assert.deepEqual(f.chiamate, ['minimize'], 'after the close nothing moves');
});

test('SC-11 the person closes it to the tray during the task: the end of the task does not show it again', () => {
  const f = finestraFinta(); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI);
  s.lascia(); f.hide();
  s.messaggio(FIGLIO, NO);
  assert.deepEqual(f.chiamate, ['minimize', 'hide']);
});

test('SC-12 a card in the middle: back for the card, reduced again at the next look, back at the end', () => {
  const f = finestraFinta(); const s = creaScansa({ finestra: () => f });
  s.messaggio(FIGLIO, SI); s.messaggio(FIGLIO, NO); s.messaggio(FIGLIO, SI); s.messaggio(FIGLIO, NO);
  assert.deepEqual(f.chiamate, ['minimize', 'restore', 'minimize', 'restore']);
});

test('SC-13 no window yet, or a destroyed one: nothing, never a throw', () => {
  let f = null; const s = creaScansa({ finestra: () => f });
  assert.doesNotThrow(() => { s.messaggio(FIGLIO, SI); s.messaggio(FIGLIO, NO); });
  f = finestraFinta(); f.stato.distrutta = true;
  assert.doesNotThrow(() => { s.messaggio(FIGLIO, SI); s.messaggio(FIGLIO, NO); });
  assert.deepEqual(f.chiamate, []);
});

test('SC-14 main.mjs: the message of each server, its exit, the save, the tray and the quit are wired', () => {
  const main = readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  const ascolto = main.indexOf("proc.on('message'");
  assert.ok(ascolto > 0 && main.indexOf('scansa.messaggio(proc, messaggio)', ascolto) > ascolto, 'each message of that server');
  assert.match(main, /const terminato = codice => \{[\s\S]{0,400}scansa\.figlioUscito\(proc\)/u, 'the server exits ⇒ back');
  assert.match(main, /massimizzata: scansa\.massimizzata\(\) \?\? finestra\.isMaximized\(\)/u, 'the save writes the state from before the task');
  assert.match(main, /if \(!staUscendo && restaNelVassoio\) \{ evento\.preventDefault\(\); scansa\.lascia\(\); questa\.hide\(\); \}/u, 'closed to the tray');
  assert.match(main, /staUscendo = true; salva\(\); scansa\.chiudi\(\);/u, 'quit: the save first, then forget');
  assert.match(main, /creaScansa\(\{ finestra: \(\) => finestra/u);
});

test('SC-15 the shell names the windows of the mark to its server (HWND): at start and at every change', () => {
  const main = readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  assert.match(main, /h\.proc\.send\(\{ tipo: 'segno', acceso, finestre: segno\.finestre\(\) \}/u);
  assert.match(main, /segnoAcceso: segno\.acceso\(\), segnoFinestre: segno\.finestre\(\)/u);
  const boot = readFileSync(new URL('../child-bootstrap.mjs', import.meta.url), 'utf8');
  assert.match(boot, /TALOS_SEGNO_FINESTRE/u);
});

test('SC-16 the HWND of a mark window: 8 or 4 bytes from Electron, the same number cua gives as window_id; anything else is null', async () => {
  const { idNativo } = await import('../segno-finestra.mjs');
  const b8 = Buffer.alloc(8); b8.writeBigUInt64LE(0x1b0f2an, 0);
  const b4 = Buffer.alloc(4); b4.writeUInt32LE(7001, 0);
  assert.equal(idNativo({ getNativeWindowHandle: () => b8 }), 0x1b0f2a);
  assert.equal(idNativo({ getNativeWindowHandle: () => b4 }), 7001);
  assert.equal(idNativo({ getNativeWindowHandle: () => Buffer.alloc(8) }), null, 'a zero handle is no window');
  assert.equal(idNativo({}), null);
  const segno = readFileSync(new URL('../segno-finestra.mjs', import.meta.url), 'utf8');
  assert.match(segno, /function finestre\(\) \{ return voci\.filter\(\(v\) => !v\.finestra\.isDestroyed\(\)\)\.map\(\(v\) => idNativo\(v\.finestra\)\)/u);
  assert.match(segno, /return \{ aggiorna, ripiego, bollaPronta, chiudi, acceso, aiutante, finestre, modalitaHud, accendi, usabile, postaHud, tela, togliDallaPagina \};/u);
});

test('SC-17 the server starts with the mark windows only from the shell and only with the mark on; an inherited value never passes', async () => {
  const { resolve } = await import('node:path');
  const { creaAvvioFiglio } = await import('../runtime.mjs');
  const percorsi = { root: resolve('r'), server: resolve('r/server.mjs'), bootstrap: resolve('r/child-bootstrap.mjs'), localRuntime: { cpu: resolve('cpu/llama-server.exe'), vulkan: resolve('vulkan/llama-server.exe') } };
  const base = { execPath: resolve('Electron.exe'), percorsi, port: 49152, token: 'a'.repeat(64), dataDir: resolve('profilo') };
  assert.equal(creaAvvioFiglio({ ...base, segnoAcceso: true, segnoFinestre: [7001, 'x', -1, 7002.5, 7003], env: {} }).options.env.TALOS_SEGNO_FINESTRE, '7001,7003');
  assert.equal(creaAvvioFiglio({ ...base, segnoAcceso: false, segnoFinestre: [7001], env: {} }).options.env.TALOS_SEGNO_FINESTRE, undefined, 'mark off: none');
  for (const nome of ['TALOS_SEGNO_FINESTRE', 'talos_segno_finestre']) {
    const amb = creaAvvioFiglio({ ...base, env: { PATH: 'sistema', [nome]: '666' } }).options.env;
    assert.equal(Object.keys(amb).some((k) => k.toUpperCase() === 'TALOS_SEGNO_FINESTRE'), false, `${nome} inherited reaches the server`);
  }
  const { VARIABILI_SOLO_DEL_SERVER } = await import('../../src/ambiente-solo-server.mjs');
  assert.ok([...VARIABILI_SOLO_DEL_SERVER].includes('TALOS_SEGNO_FINESTRE'), 'never inherited by a shell opened from TALOS');
});

test('SC-18 child-bootstrap: the `segno` message sets the mark windows while on, and clears them when off', () => {
  const boot = readFileSync(new URL('../child-bootstrap.mjs', import.meta.url), 'utf8');
  const riga = boot.split('\n').find((r) => r.includes('TALOS_SEGNO_FINESTRE'));
  const ambiente = {};
  // the line runs alone against a fake process: no IPC, no real environment touched
  const esegui = new Function('process', 'messaggio', riga.trim());
  esegui({ env: ambiente }, { tipo: 'segno', acceso: true, finestre: [7001, 'x', 7002] });
  assert.equal(ambiente.TALOS_SEGNO_FINESTRE, '7001,7002');
  esegui({ env: ambiente }, { tipo: 'segno', acceso: false, finestre: [7001] });
  assert.equal(ambiente.TALOS_SEGNO_FINESTRE, undefined);
  esegui({ env: ambiente }, { tipo: 'segno', acceso: true });
  assert.equal(ambiente.TALOS_SEGNO_FINESTRE, undefined);
});
