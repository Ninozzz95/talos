// @ts-check
/*
 * EV-1, lotto C, giro 4 (giudice v3256): i due nit della revisione avversaria del giro 3 (`rev3-evolution-ev1/REVISIONE.md`).
 * R9: le chiavi `attrezzo` e `server` degli argomenti si cercano con la stessa piega del lettore. A05/Q9: un Selettore dentro il ramo
 * «allora» di un ternario di figli porta le etichette delle sue opzioni nel legame. Le prove R9 sono nate rosse sul codice del giro 3.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { validaCreazione } from '../src/evoluzione/validatore.mjs';

const API = 'https://api.example.com';
const SUP = { idCreazione: 'crz_prova01', id: 'principale', versione: 1 };
const gate = (sorgente, capacita) => validaCreazione({ sorgente, manifesto: { gradino: 'L0', capacita }, superficie: SUP });
const codici = (r) => [...new Set(r.errori.map((e) => e.code))];
const DEP = 'dep = Query("notes.list", {}, {righe: [], x: "", ok: true})';

test('EVC4-R9 rossa: «Server» maiuscolo è il server che il cancello confronta col manifesto', () => {
  const capM = (extra = {}) => ({ legge: [{ id: 'dep', capacita: 'notes.list' }, { id: 'm', capacita: 'mcp.read', attrezzo: 'read_graph', ...extra }], fa: [], rete: [] });
  const mq = (obj) => `root = Testo("x")\n${DEP}\nm = Query("mcp.read", ${obj}, null)`;
  // manifesto senza server: un server scritto nel sorgente, con o senza maiuscole, è fuori dal manifesto
  assert.deepEqual(codici(gate(mq('{attrezzo: "read_graph", server: "evil"}'), capM())), ['capacitaNonDichiarata']);
  assert.deepEqual(codici(gate(mq('{attrezzo: "read_graph", Server: "evil"}'), capM())), ['capacitaNonDichiarata']);
  assert.deepEqual(codici(gate(mq('{attrezzo: "read_graph", SERVER: "evil"}'), capM())), ['capacitaNonDichiarata']);
  // manifesto con server: la stessa voce con le maiuscole è il server dichiarato, e non conta come argomento d uscita
  assert.deepEqual(gate(mq('{attrezzo: "read_graph", Server: "memory"}'), capM({ server: 'memory' })).errori, []);
  assert.deepEqual(codici(gate(mq('{attrezzo: "read_graph", Server: "altro"}'), capM({ server: 'memory' }))), ['capacitaNonDichiarata']);
  // l attrezzo con le maiuscole è l attrezzo: uno fuori dagli ammessi resta fuori
  assert.deepEqual(gate(mq('{ATTREZZO: "read_graph", server: "memory"}'), capM({ server: 'memory' })).errori, []);
  assert.deepEqual(codici(gate(mq('{Attrezzo: "fetch", server: "memory"}'), capM({ server: 'memory' }))), ['AUTORITA_NON_DISPONIBILE']);
});

test('EVC4-Q9: un Selettore nel ramo «allora» di un ternario di figli porta letto:dep nel legame verso web.get', () => {
  const capW = { legge: [{ id: 'dep', capacita: 'notes.list' }, { id: 'w', capacita: 'web.get', dominio: API }], fa: [], rete: [API] };
  const pagina = (figli) => `root = Pagina("x", [${figli}])\n$sel = ""\n${DEP}\nw = Query("web.get", {url: "${API}/a", q: $sel}, null)`;
  for (const figli of [
    'dep.ok ? Selettore("s", "x", dep.righe, $sel) : Testo("n")',
    'dep.ok ? Testo("n") : Selettore("s", "x", dep.righe, $sel)',
    '1 == 1 ? Selettore("s", "x", dep.righe, $sel) : Testo("n")',
  ]) {
    const r = gate(pagina(figli), capW);
    assert.deepEqual(codici(r), ['datoLettoVersoFuori'], figli);
  }
  // controprova: con opzioni costanti la scelta della persona esce, come prima
  assert.deepEqual(gate(pagina('1 == 1 ? Selettore("s", "x", ["a", "b"], $sel) : Testo("n")'), capW).errori, []);
});
