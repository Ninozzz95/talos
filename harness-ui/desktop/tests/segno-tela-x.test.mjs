/*
 * Riga 311, giro 4 (owner 20/12, «X subito nella 0.2.10»): la X della pillola della tela. Il preload MINIMO della finestra del segno espone una sola funzione
 * (`talosTela.togli()`); il guscio accetta il messaggio solo dalla cornice principale di una sua finestra e solo con una tela viva; la finestra prende i clic
 * solo mentre il mouse è sopra la X, e torna passante all'uscita, quando si nasconde, quando la tela finisce e dopo la X.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { CANALE_TELA_TOGLI, INDIRIZZO_X_FUORI, INDIRIZZO_X_SOPRA, PRELOAD_SEGNO, creaSegnoFinestre, opzioniFinestraSegno } from '../segno-finestra.mjs';
import { BASE, finti, vivi } from './fixtures/segno-finestre-finte.mjs';

/** Il preload caricato con un `electron` finto: che cosa espone e che cosa manda. */
function caricaPreload() {
  const esposti = []; const mandati = [];
  const electron = { contextBridge: { exposeInMainWorld: (k, v) => esposti.push([k, v]) }, ipcRenderer: { send: (...a) => mandati.push(a), on: () => { throw new Error('mai'); } } };
  const codice = readFileSync(PRELOAD_SEGNO, 'utf8');
  vm.runInNewContext(codice, { require: (m) => { if (m !== 'electron') throw new Error(`require ${m}`); return electron; } });
  return { esposti, mandati };
}

function ipcFinto() {
  const ascoltatori = new Map();
  return { ascoltatori, on: (c, f) => ascoltatori.set(c, f), removeListener: (c, f) => { if (ascoltatori.get(c) === f) ascoltatori.delete(c); }, manda: (evento) => ascoltatori.get(CANALE_TELA_TOGLI)?.(evento) };
}

async function pronto({ togli = [] } = {}) {
  const f = finti();
  const ipc = ipcFinto();
  const segno = creaSegnoFinestre({ ...f.dipendenze, accesa: true, vecchio: false, ipcMain: ipc, togliTela: () => togli.push('togli') });
  await segno.aggiorna(BASE, 1);
  for (const w of vivi(f)) { w.webContents.mainFrame = { url: `${BASE}/segno.html?fx=0` }; w.carica(200); w.batti(); }
  return { f, ipc, segno, togli, w: vivi(f)[0] };
}
const ultimoIgnora = (w) => w.ordine.filter(([n]) => n === 'ignora').at(-1);
const dalla = (w) => ({ sender: w.webContents, senderFrame: w.webContents.mainFrame });

test('TELAX-01 il preload espone UNA sola funzione senza argomenti, e manda solo il canale della X', () => {
  const { esposti, mandati } = caricaPreload();
  assert.equal(esposti.length, 1);
  assert.equal(esposti[0][0], 'talosTela');
  assert.deepEqual(Object.keys(esposti[0][1]), ['togli']);
  assert.ok(Object.isFrozen(esposti[0][1]));
  esposti[0][1].togli('niente', { di: 'questo' });
  assert.deepEqual(mandati, [[CANALE_TELA_TOGLI]], 'gli argomenti della pagina non passano');
  assert.equal(existsSync(PRELOAD_SEGNO), true);
  const o = opzioniFinestraSegno({ x: 0, y: 0, width: 1, height: 1 }).webPreferences;
  assert.deepEqual([o.contextIsolation, o.sandbox, o.nodeIntegration, o.preload], [true, true, false, PRELOAD_SEGNO]);
  const pacchetto = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(pacchetto.build.files.includes('segno-preload.cjs'), 'il preload entra nel pacchetto');
});

test('TELAX-02 il main accetta la X solo dalla cornice principale di una sua finestra, e solo con una tela viva', async () => {
  const { ipc, segno, togli, w, f } = await pronto();
  assert.equal(typeof ipc.ascoltatori.get(CANALE_TELA_TOGLI), 'function');
  assert.equal(segno.togliDallaPagina(dalla(w)), false, 'nessuna tela viva');
  segno.tela(true, 'figlio');
  assert.equal(segno.togliDallaPagina({ sender: {}, senderFrame: w.webContents.mainFrame }), false, 'un altro webContents');
  assert.equal(segno.togliDallaPagina({ sender: w.webContents, senderFrame: { url: `${BASE}/segno.html` } }), false, 'una cornice interna');
  w.webContents.mainFrame.url = 'https://altro.example/segno.html';
  assert.equal(segno.togliDallaPagina(dalla(w)), false, 'un altra origine');
  w.webContents.mainFrame.url = `${BASE}/segno.html`;
  assert.deepEqual(togli, []);
  ipc.manda(dalla(vivi(f)[1]));
  assert.deepEqual(togli, ['togli'], 'dalla finestra dell altro schermo va bene');
  segno.tela(false, 'figlio');
  assert.equal(segno.togliDallaPagina(dalla(w)), false, 'la tela è finita');
  segno.chiudi();
  assert.equal(ipc.ascoltatori.has(CANALE_TELA_TOGLI), false, 'chiuso il guscio, il canale non ascolta più');
});

test('TELAX-03 i clic passano sempre, tranne col mouse sopra la X; tornano passanti all uscita, da nascosta, a tela finita e dopo la X', async () => {
  const { segno, w } = await pronto();
  const passa = { forward: true };
  w.apertura({ url: INDIRIZZO_X_SOPRA });
  assert.deepEqual(ultimoIgnora(w), ['ignora', true, passa], 'senza tela viva la X non prende niente');
  segno.tela(true, 'figlio');
  w.apertura({ url: INDIRIZZO_X_SOPRA });
  assert.deepEqual(ultimoIgnora(w), ['ignora', false], 'sopra la X: il clic resta nella finestra');
  w.apertura({ url: INDIRIZZO_X_FUORI });
  assert.deepEqual(ultimoIgnora(w), ['ignora', true, passa], 'fuori dalla X: passanti');
  w.apertura({ url: INDIRIZZO_X_SOPRA });
  segno.aiutante(true); // la finestra si nasconde (il cursore dell aiutante)
  assert.equal(w.visibile, false);
  assert.deepEqual(ultimoIgnora(w), ['ignora', true, passa], 'nascosta: passanti');
  w.apertura({ url: INDIRIZZO_X_SOPRA });
  assert.deepEqual(ultimoIgnora(w), ['ignora', true, passa], 'nascosta, la X non prende');
  segno.aiutante(false);
  w.apertura({ url: INDIRIZZO_X_SOPRA });
  segno.tela(false, 'figlio');
  assert.deepEqual(ultimoIgnora(w), ['ignora', true, passa], 'tela finita: passanti');
  segno.tela(true, 'figlio');
  w.apertura({ url: INDIRIZZO_X_SOPRA });
  assert.equal(segno.togliDallaPagina(dalla(w)), true);
  assert.deepEqual(ultimoIgnora(w), ['ignora', true, passa], 'dopo la X: passanti');
  w.apertura({ url: INDIRIZZO_X_SOPRA });
  segno.chiudi();
  assert.deepEqual(ultimoIgnora(w), ['ignora', true, passa], 'guscio chiuso: passanti');
});

test('TELAX-04 main.mjs: il canale della X va ai server, la tela viva viene dai server, e un figlio uscito la chiude', () => {
  const src = readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  assert.match(src, /ipcMain, togliTela: \(\) => \{ for \(const h of figli\) if \(h\.proc\.connected\) h\.proc\.send\(\{ tipo: 'tela-togli' \}, \(\) => \{\}\); \}/u);
  assert.match(src, /if \(messaggio\?\.tipo === 'tela'\) segno\.tela\(messaggio\.viva === true, handle\);/u);
  assert.match(src, /segno\.tela\(false, handle\);/u);
});
