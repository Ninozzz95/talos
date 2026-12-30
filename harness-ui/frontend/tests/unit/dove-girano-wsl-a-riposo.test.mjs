/*
 * WSL-RIPOSO (27/12/2026): la carta «Dove girano i comandi» chiede i fatti di WSL solo quando si vede. Quella domanda accende la macchina
 * Linux (circa 1 GB di memoria): fatta all'avvio della pagina, ogni apertura di TALOS la accendeva per una carta che nessuno guardava.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { montaDoveGiranoDiSerie } from '../../src/components/dove-girano-di-serie.js';

const attesa = () => new Promise((r) => setImmediate(r));
const WSL = '/api/v1/wsl';

/* La carta nasce da `innerHTML`: qui basta un elemento che risponda alle sue domande, le frasi non si guardano. */
function elemento() {
  const figli = []; const pezzi = new Map();
  return {
    dataset: {}, children: figli, isConnected: false, classList: { toggle() {} }, set innerHTML(_) {}, setAttribute() {}, addEventListener() {},
    append(n) { figli.push(n); n.isConnected = true; }, before(n) { n.isConnected = true; }, after(n) { n.isConnected = true; },
    querySelector(s) { if (!pezzi.has(s)) pezzi.set(s, elemento()); return pezzi.get(s); },
  };
}
function scena({ conOcchio = true } = {}) {
  const chieste = []; const occhi = []; const clic = []; const pannello = elemento();
  const documento = {
    createElement: elemento, getElementById: (id) => (id === 'setting-panel-tools' ? pannello : null),
    addEventListener: (tipo, f) => { if (tipo === 'click') clic.push(f); }, removeEventListener() {},
    documentElement: { addEventListener() {}, removeEventListener() {} },
  };
  class Occhio { constructor(f) { this.f = f; this.vivo = false; occhi.push(this); } observe() { this.vivo = true; } disconnect() { this.vivo = false; } }
  const fetchFn = async (url) => { chieste.push(url); return { ok: true, json: async () => ({ data: url === WSL ? { wsl: { disponibile: true } } : { doveDiSerie: null } }) }; };
  const carta = montaDoveGiranoDiSerie({ documento, fetchFn, Osservatore: conOcchio ? Occhio : null });
  const voce = (tab) => ({ target: { closest: (s) => (s === `[data-settings-tab="${tab}"]` ? {} : null) } });
  return { carta, occhi, clicca: (tab) => clic.forEach((f) => f(voce(tab))), wsl: () => chieste.filter((u) => u === WSL).length, scelte: () => chieste.filter((u) => u !== WSL).length };
}
const vede = (s, isIntersecting) => s.occhi.at(-1).f([{ isIntersecting }]);

test('WSL-RIPOSO-01: opening the page reads the saved choice and never asks about WSL', async () => {
  const s = scena(); await attesa(); await attesa();
  assert.equal(s.scelte(), 1);
  assert.equal(s.wsl(), 0);
  vede(s, false); await attesa();
  assert.equal(s.wsl(), 0, 'a hidden card asks nothing');
});

test('WSL-RIPOSO-02: the first time the card is seen, without a click on its tab, WSL is asked once', async () => {
  const s = scena(); await attesa(); await attesa();
  vede(s, true); await attesa(); await attesa();
  assert.equal(s.wsl(), 1);
  assert.equal(s.occhi.at(-1).vivo, false, 'the observer stops after the first look');
});

test('WSL-RIPOSO-03: a click on the tab reads both again; another tab reads nothing', async () => {
  const s = scena(); await attesa(); await attesa();
  s.clicca('privacy'); await attesa();
  assert.deepEqual([s.scelte(), s.wsl()], [1, 0]);
  s.clicca('tools'); await attesa(); await attesa();
  assert.deepEqual([s.scelte(), s.wsl()], [2, 1]);
});

test('WSL-RIPOSO-04: a click and the first look together ask WSL once', async () => {
  const s = scena(); await attesa(); await attesa();
  s.clicca('tools'); vede(s, true); await attesa(); await attesa();
  assert.equal(s.wsl(), 1);
});

test('WSL-RIPOSO-05: without an observer the click still reads WSL, and closing stops the observer', async () => {
  const s = scena({ conOcchio: false }); await attesa(); await attesa();
  assert.equal(s.wsl(), 0);
  s.clicca('tools'); await attesa(); await attesa();
  assert.equal(s.wsl(), 1);
  const chiusa = scena(); await attesa(); await attesa();
  chiusa.carta.distruggi();
  assert.equal(chiusa.occhi.at(-1).vivo, false);
});
