/*
 * Interruttore C, SOLO DI PROVA (giudice v2842, 28/11/2026): `TALOS_PROVE_GETTONE_FILE` fa scrivere al guscio il gettone di QUESTA istanza
 * in un file sotto C:\T\, e lo toglie alla chiusura. Spento di serie: nel prodotto nessun file. Le guardie sono quelle di A e B
 * (`src/computer-use/prove-dal-vivo.mjs`): file sotto C:\T\ E cartella dati sotto C:\T\. Il valore non va mai nel registro.
 * GDP-7/8 fanno girare `main.mjs` VERO con l'`electron` finto (`fixtures/electron-finto/`), come ART-GUSCIO-30.
 * Concorrenti: Hermes chiude le sue risorse su `will-quit` (`apps/desktop/electron/main.ts:16175`) e ricorda che `app.exit` lo salta (:11203).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import * as fsVero from 'node:fs';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VARIABILE_GETTONE, collegaCancellazione, gettoneDiProva, sottoCartellaDiProva } from '../gettone-di-prova.mjs';
import { sottoCartellaDiProva as gemellaDelServer } from '../../src/computer-use/prove-dal-vivo.mjs';

const suWindows = process.platform === 'win32' && existsSync('C:\\T');
const GETTONE = 'a1'.repeat(32);
const DATI = 'C:\\T\\talos-dati-di-prova';
const nuova = (nome) => `C:\\T\\talos-prova-gettone-${nome}-${process.pid}-${Date.now()}`;

test('GDP-1 off by default: no variable ⇒ no file and not a word in the log', { skip: suWindows ? false : 'needs C:\\T on Windows' }, () => {
  const dir = nuova('spento');
  const righe = [];
  try {
    const g = gettoneDiProva({ ambiente: { TALOS_DESKTOP_DATA_DIR: DATI }, gettone: GETTONE, registro: (r) => righe.push(r) });
    assert.equal(g.percorso, null);
    g.cancella();
    assert.equal(existsSync(dir), false);
    assert.deepEqual(righe, []);
    assert.deepEqual(gettoneDiProva({ ambiente: { [VARIABILE_GETTONE]: '', TALOS_DESKTOP_DATA_DIR: DATI }, gettone: GETTONE, registro: (r) => righe.push(r) }).percorso, null);
    assert.deepEqual(righe, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GDP-2 a data folder outside C:\\T (or none) ⇒ no file, one log line without the value', { skip: suWindows ? false : 'needs C:\\T on Windows' }, () => {
  const dir = nuova('dati-fuori');
  const file = join(dir, 'gettone.txt');
  const righe = [];
  try {
    for (const dati of ['C:\\Users\\Mario\\AppData\\Roaming\\TALOS', undefined, 'C:\\T', 'C:\\T\\..\\Users\\x']) {
      const g = gettoneDiProva({ ambiente: { [VARIABILE_GETTONE]: file, TALOS_DESKTOP_DATA_DIR: dati }, gettone: GETTONE, registro: (r) => righe.push(r) });
      assert.equal(g.percorso, null, String(dati));
      assert.equal(existsSync(file), false, `a real data folder must keep C off (${dati})`);
    }
    assert.equal(righe.length, 4, righe.join('\n'));
    assert.ok(righe.every((r) => /^\[prove\] TALOS_PROVE_GETTONE_FILE ignored: the data folder .* No file is written\.$/u.test(r)), righe.join('\n'));
    assert.ok(righe.every((r) => !r.includes(GETTONE)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GDP-3 a file outside C:\\T ⇒ no file, one log line without the value', () => {
  const fuori = join(tmpdir(), `talos-prova-gettone-fuori-${process.pid}-${Date.now()}`, 'gettone.txt');
  const righe = [];
  for (const file of [fuori, 'C:\\Users\\Mario\\gettone.txt', 'gettone.txt', 'C:\\T', 'C:\\T\\..\\Windows\\g.txt', 'C:\\Tmp\\g.txt', '\\\\server\\T\\g.txt', 'C:\\T\\x\0y']) {
    const g = gettoneDiProva({ ambiente: { [VARIABILE_GETTONE]: file, TALOS_DESKTOP_DATA_DIR: DATI }, gettone: GETTONE, registro: (r) => righe.push(r) });
    assert.equal(g.percorso, null, file);
  }
  assert.equal(existsSync(fuori), false);
  assert.equal(righe.length, 8, righe.join('\n'));
  assert.ok(righe.every((r) => /^\[prove\] TALOS_PROVE_GETTONE_FILE ignored: only an absolute file under C:\\T\\ is accepted\. No file is written\.$/u.test(r)), righe.join('\n'));
});

test('GDP-4 on ⇒ the file holds exactly this token, written through a temporary + rename, and cancella() removes it', { skip: suWindows ? false : 'needs C:\\T on Windows' }, () => {
  const dir = nuova('acceso');
  const file = join(dir, 'sotto', 'gettone.txt');
  const righe = [];
  const passi = [];
  /* the real fs, every call written down: the order says temporary first, then rename */
  const fs = new Proxy(/** @type {any} */ ({}), { get: (_, k) => (...a) => { passi.push([k, String(a[0]), typeof a[1] === 'string' ? a[1] : undefined]); return /** @type {any} */ (fsVero)[k](...a); } });
  try {
    const g = gettoneDiProva({ ambiente: { [VARIABILE_GETTONE]: file, TALOS_DESKTOP_DATA_DIR: DATI }, gettone: GETTONE, registro: (r) => righe.push(r), fs, pid: 4242 });
    assert.equal(g.percorso, file);
    assert.equal(readFileSync(file, 'utf8'), GETTONE);
    assert.deepEqual(readdirSync(join(dir, 'sotto')), ['gettone.txt'], 'no temporary left behind');
    const scrittura = passi.find((p) => p[0] === 'writeFileSync');
    assert.equal(scrittura[1], `${file}.4242.tmp`, 'the token is first written to a temporary');
    assert.deepEqual(passi.find((p) => p[0] === 'renameSync'), ['renameSync', `${file}.4242.tmp`, file]);
    assert.equal(righe.length, 1);
    assert.ok(righe[0].includes(file) && !righe[0].includes(GETTONE), righe[0]);
    g.cancella();
    assert.equal(existsSync(file), false, 'the file goes when the app quits');
    g.cancella(); // the next exit hook finds nothing and stays silent
    assert.equal(existsSync(file), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GDP-5 never another instance\'s token: cancella() leaves a file that holds a different token; a non-instance value is never written', { skip: suWindows ? false : 'needs C:\\T on Windows' }, () => {
  const dir = nuova('altra');
  const file = join(dir, 'gettone.txt');
  const righe = [];
  try {
    const g = gettoneDiProva({ ambiente: { [VARIABILE_GETTONE]: file, TALOS_DESKTOP_DATA_DIR: DATI }, gettone: GETTONE, registro: (r) => righe.push(r) });
    writeFileSync(file, 'b2'.repeat(32)); // another instance took the file over
    g.cancella();
    assert.equal(readFileSync(file, 'utf8'), 'b2'.repeat(32));
    rmSync(file);
    for (const no of ['', 'corto', 'Z'.repeat(64), undefined]) {
      assert.equal(gettoneDiProva({ ambiente: { [VARIABILE_GETTONE]: file, TALOS_DESKTOP_DATA_DIR: DATI }, gettone: /** @type {any} */ (no), registro: (r) => righe.push(r) }).percorso, null);
      assert.equal(existsSync(file), false);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('GDP-6 the guard is the twin of the server one (A and B): same answer on every case', () => {
  const casi = ['C:\\T\\cu-prova\\g.txt', 'c:/t/a/b/', 'C:\\T', 'C:\\T\\', 'C:\\Users\\Mario\\x', 'C:\\T\\..\\Windows', 'C:\\Tmp\\x', 'x', '\\\\server\\T\\x', '', ' ', 'C:\\T\\x\0y', null, undefined, 3, ' C:\\T\\spazio ', 'D:\\T\\x', 'C:\\t\\Minuscolo'];
  for (const c of casi) assert.equal(sottoCartellaDiProva(c), gemellaDelServer(c), String(c));
});

test('GDP-6b every exit removes the file: before-quit, will-quit and the process exit (app.exit skips the two events)', () => {
  for (const [chi, evento] of [['app', 'before-quit'], ['app', 'will-quit'], ['processo', 'exit']]) {
    const app = new EventEmitter();
    const processo = new EventEmitter();
    let volte = 0;
    collegaCancellazione({ app, processo, cancella: () => { volte += 1; } });
    (chi === 'app' ? app : processo).emit(evento);
    assert.equal(volte, 1, `${chi} ${evento}`);
  }
});

/* ---- main.mjs VERO, fatto girare sotto Node con l'electron finto (come ART-GUSCIO-30) ---- */
const desktop = fileURLToPath(new URL('..', import.meta.url));
const registra = new URL('./fixtures/electron-finto/registra.mjs', import.meta.url);
const servizio = fileURLToPath(new URL('./fixtures/electron-finto/servizio/', import.meta.url));
const VIETATE = new Set([4174, 4177, 4181, 4391, 4392, 9333, 47911]);
async function portaLibera() {
  for (;;) {
    const porta = await new Promise((fatto, errore) => {
      const s = createServer();
      s.once('error', errore);
      s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => fatto(p)); });
    });
    if (!VIETATE.has(porta) && porta >= 1024) return porta;
  }
}
async function giraMain(cartella, extra) {
  const dati = join(cartella, 'dati');
  mkdirSync(dati, { recursive: true });
  writeFileSync(join(dati, 'desktop-origin.json'), JSON.stringify({ version: 1, port: await portaLibera() }));
  const uscita = join(cartella, 'rapporto.json');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/KEY|TOKEN|SECRET|PASSWORD|TALOS_|NODE_OPTIONS|ELECTRON_RUN_AS_NODE|^PROVA_/iu.test(k)));
  Object.assign(env, { APPDATA: join(cartella, 'Roaming'), LOCALAPPDATA: join(cartella, 'Local'), TALOS_DESKTOP_DATA_DIR: dati,
    TALOS_DESKTOP_HARNESS_DIR: servizio.replace(/[\\/]$/u, ''), TALOS_HARNESS_UI_KEYRING: 'memoria', PROVA_USCITA: uscita, TALOS_PROVA_ISOLATA: '1', ...extra });
  const figlio = spawn(process.execPath, ['--import', registra.href, join(desktop, 'main.mjs')], { cwd: desktop, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let uscite = '';
  figlio.stdout.on('data', (d) => { uscite = (uscite + String(d)).slice(-20000); });
  figlio.stderr.on('data', (d) => { uscite = (uscite + String(d)).slice(-20000); });
  const tetto = setTimeout(() => { try { figlio.kill(); } catch { /* già uscito */ } }, 40000);
  await once(figlio, 'exit');
  clearTimeout(tetto);
  let rapporto = null;
  try { rapporto = JSON.parse(readFileSync(uscita, 'utf8')); } catch { rapporto = null; }
  const log = existsSync(join(dati, 'registro.log')) ? readFileSync(join(dati, 'registro.log'), 'utf8') : '';
  return { rapporto, uscite, log };
}
const gettoneDellUrl = (r) => { for (const u of r.indirizzi) { const t = new URL(u).searchParams.get('token'); if (t) return t; } return null; };

test('GDP-7 main.mjs (real, fake electron) with C on: the file holds the token the window opens with, it is gone after the exit, and the value is in no log', { skip: suWindows ? false : 'needs C:\\T on Windows', timeout: 60000 }, async () => {
  const cartella = nuova('main-acceso');
  const file = join(cartella, 'gettone.txt');
  try {
    const { rapporto: r, uscite, log } = await giraMain(cartella, { [VARIABILE_GETTONE]: file });
    assert.ok(r, `main.mjs wrote no report: ${uscite}`);
    assert.deepEqual(r.errori, []);
    const gettone = gettoneDellUrl(r);
    assert.match(String(gettone), /^[a-f0-9]{64}$/u, 'the window opened with the instance token');
    assert.equal(r.gettoneAllaFine, gettone, 'while running, the file holds exactly the token of this instance');
    assert.equal(existsSync(file), false, 'the file is gone after the app exits');
    assert.ok(log.includes(`[prove] ${VARIABILE_GETTONE}: the token of this test instance is in ${file}`), log.slice(-2000));
    assert.equal(log.includes(gettone), false, 'the token value is in the log');
    assert.equal(uscite.includes(gettone), false, 'the token value is on stdout/stderr');
  } finally { rmSync(cartella, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test('GDP-8 main.mjs (real, fake electron) with C off: no token file anywhere in the test folder, no [prove] line', { skip: suWindows ? false : 'needs C:\\T on Windows', timeout: 60000 }, async () => {
  const cartella = nuova('main-spento');
  try {
    const { rapporto: r, uscite, log } = await giraMain(cartella, {});
    assert.ok(r, `main.mjs wrote no report: ${uscite}`);
    assert.equal(r.gettoneAllaFine, null);
    const gettone = gettoneDellUrl(r);
    const tutti = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tutti(join(d, e.name)) : [join(d, e.name)]));
    const conIlGettone = tutti(cartella).filter((f) => !f.endsWith('rapporto.json') && readFileSync(f, 'utf8').includes(String(gettone)));
    assert.deepEqual(conIlGettone, [], 'with C off no file holds the token');
    assert.equal(log.includes('[prove]'), false, log.slice(-2000));
  } finally { rmSync(cartella, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
