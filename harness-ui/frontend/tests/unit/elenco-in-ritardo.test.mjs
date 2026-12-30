/*
 * 26/12/2026: a list of the chats asked for BEFORE a live turn begins may arrive AFTER it, with the open chat still «concluded». It closed
 * the running turn: no Stop, no «Stop and send», no «Stop and retry» until the turn ended. The browser specs RAMI-B4, REV4-R2 and REV4-R3
 * found it on a loaded computer. Here the REAL function of app.js runs, with the answer of the server held back.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const APP = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const pezzo = (sorgente, espressione, nome) => { const p = sorgente.match(espressione)?.[0]; assert.ok(p, `${nome} missing from app.js: follow it here`); return p; };

function banco(sorgente = APP, corrente = {}) {
  const lettura = pezzo(sorgente, /^ {2}async function leggiElencoSessioniReali\([^]*?^ {2}\}/mu, 'leggiElencoSessioniReali');
  const inizio = pezzo(sorgente, /^ {8}if \(!state\.realSession\.inRigiocata\) \{\r?\n {10}state\.realSession\.chiusaDalServer = false;[^]*?^ {8}\}/mu, 'the start of a live turn');
  const domande = [];
  const state = { realSession: { id: 's1', chiusaDalServer: true, eventoTerminaleVisto: true, inRigiocata: false, ...corrente }, sessionSelection: { available: new Map() } };
  const veri = {
    state, senzaPassiWorkflow: (x) => x, normalizzaModelloSessione: () => 'm', statoImpostazioniDalVivo: () => ({ versioni: new Map() }),
    apiGet: () => new Promise((resolve) => { domande.push((riga) => resolve({ items: [{ sessionId: 's1', ...riga }] })); }),
    pezzoEvoluzione: { sincronizza: async () => {} }, ultimoElencoSessioniReali: [], workspaceUI: null, cieloAperto: null, galaxyApp: null,
  };
  const tutto = new Proxy(veri, { has: (_, k) => typeof k === 'string', get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : () => undefined) });
  const fa = new Function('tutto', `with (tutto) { return { leggi: (${lettura}), inizia() { ${inizio} state.realSession.eventoTerminaleVisto = false; } }; }`)(tutto);
  /* what comes after the state (drawing the rows) is not of this test: the stubs may stop it, and the state is already decided */
  return { state, domande, inizia: fa.inizia, leggi: () => fa.leggi().catch(() => {}) };
}
const chiusa = (b) => [b.state.realSession.chiusaDalServer, b.state.realSession.eventoTerminaleVisto];

async function domandaPrimaDelGiro(sorgente) {
  const b = banco(sorgente);
  const lettura = b.leggi();
  b.inizia();
  b.domande[0]({ conclusa: true });
  await lettura;
  return b;
}

test('ELR-01: a list asked for before the live turn does not close it, and the next one still can', async () => {
  const b = await domandaPrimaDelGiro(APP);
  assert.deepEqual(chiusa(b), [false, false], 'the turn that began meanwhile is still running');
  const dopo = b.leggi();
  b.domande[1]({ conclusa: true });
  await dopo;
  assert.deepEqual(chiusa(b), [true, true], 'the server is still the one who says it is over (O-48)');
});

test('ELR-02: a list asked for during the turn closes it, concluded or interrupted, as before', async () => {
  for (const riga of [{ conclusa: true }, { interrotta: true }]) {
    const b = banco();
    b.inizia();
    const lettura = b.leggi();
    b.domande[0](riga);
    await lettura;
    assert.deepEqual(chiusa(b), [true, true], JSON.stringify(riga));
  }
});

test('ELR-03: a turn of the HISTORY does not count as a live one, so the list closes a chat left open', async () => {
  const b = banco(APP, { chiusaDalServer: false, eventoTerminaleVisto: false, inRigiocata: true });
  const lettura = b.leggi();
  b.inizia();
  b.domande[0]({ conclusa: true });
  await lettura;
  assert.deepEqual(chiusa(b), [true, true]);
});

test('ELR-04: without the comparison the defect comes back (this bench sees it)', async () => {
  const guasta = APP.replace(' && state.realSession.giriVivi === giriAllaDomanda', '');
  assert.notEqual(guasta, APP, 'the comparison is no longer there: follow it here');
  assert.deepEqual(chiusa(await domandaPrimaDelGiro(guasta)), [true, true]);
});

/* A resumed turn (a follow-up, ▶, «Send now»): its RunStarted comes back only inside the replay, so the accepted answer is what says it runs. */
const ACCETTATA = /^ {6}[^\n]*state\.realSession\.chiusaDalServer = false; \/\/ ▶[^\n]*/mu;
async function domandaPrimaDellaRipresa(sorgente) {
  const b = banco(sorgente);
  const riga = pezzo(sorgente, ACCETTATA, 'the accepted resume');
  const lettura = b.leggi();
  new Function('state', riga)(b.state);
  b.state.realSession.eventoTerminaleVisto = false;
  b.state.realSession.inRigiocata = true;
  b.inizia(); // the RunStarted of the replay: it must not be needed
  b.domande[0]({ conclusa: true });
  await lettura;
  return b;
}

test('ELR-05: a list asked for before an accepted resume does not close the resumed turn, and the next one still can', async () => {
  const b = await domandaPrimaDellaRipresa(APP);
  assert.deepEqual(chiusa(b), [false, false], 'the resumed turn is still running');
  const dopo = b.leggi();
  b.domande[1]({ conclusa: true });
  await dopo;
  assert.deepEqual(chiusa(b), [true, true], 'the server still says when it is over');
});
