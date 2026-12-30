/*
 * F0210-V (21/12/2026, 0.2.10): the flows card belongs to its PROGRAM, not to the turn on screen. Measured before the cure: after
 * every message in the same chat the clicks of the card were dead, its state stood still and the next live event drew a second card;
 * a ready chat came back with the picture of the card. These tests run the REAL lines of legacy/app.js (where the cards are kept,
 * the new generation, the parking and the return of a ready chat) with the real mounting; only the page and the server are small.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hostDelPannello, montaCarteFlussi } from '../../src/components/carta-flussi/monta.js';
import { creaChatPronte } from '../../src/components/chat-pronte.js';
import { impostaLingua } from '../../src/components/lingua.js';

const APP = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const fra = (da, a, dove = APP) => {
  const i = dove.indexOf(da);
  const f = dove.indexOf(a, i);
  assert.ok(i >= 0 && f > i, `app.js still has «${da}»`);
  return dove.slice(i, f);
};
const TENUTA = `${fra('let carteFlussi = null;', '    return carteFlussi;\n  }\n')}    return carteFlussi;\n  }\n`;
/* The cards go away in the reset of the panels that belong to a chat: its first line runs here, and only where the app calls it. */
const CAMBIO = fra('function nuovaGenerazioneSessione({', '\n  }\n');
const SOLO_AL_CAMBIO = fra('\n    if (!continua) {\n', '\n    }\n', CAMBIO).includes('\n      resettaSuperficiRealiDedicate();');
const AZZERA = fra('function resettaSuperficiRealiDedicate() {\n', 'scollegaTerminaleReale();').split('\n')[1];
assert.equal(APP.match(/^\s*resettaSuperficiRealiDedicate\(\);/gm)?.length, 1, 'the reset has one caller');
const GENERAZIONE = `${SOLO_AL_CAMBIO ? 'if (!continua)' : ''} { ${AZZERA} } ${fra('const generation = (state.realSession.generation += 1);', '\n', CAMBIO)}`;
const PARCHEGGIO = fra('const tenuta = registro.parcheggia(rs.id, voce);', 'registro.ultimoEsito = { sessionId: rs.id');
const RITORNO = fra('function rimettiChatPronta(voce) {', '\n  }\n').split('\n').filter((r) => /carteFlussi/.test(r)).join('\n');

const INIZIO = Date.parse('2026-12-21T09:00:00.000Z');
const giro = () => new Promise((f) => setImmediate(f));

/** A node with listeners that can be counted and buttons that can be clicked only when they are drawn. */
function nodo() {
  const n = {
    innerHTML: '', dataset: {}, className: '', isConnected: true, ascolti: [],
    classList: { contains: (c) => n.className.split(' ').includes(c) },
    ownerDocument: { createElement: () => nodo(), activeElement: null },
    addEventListener: (_tipo, f) => n.ascolti.push(f),
    removeEventListener: (_tipo, f) => { n.ascolti = n.ascolti.filter((x) => x !== f); },
    contains: () => true,
    querySelectorAll: (s) => (s === '.cf-grafo-host' && n.innerHTML.includes('cf-grafo-host')
      ? [{ dataset: { posto: 'pannello', orientamento: 'verticale' }, replaceWith() {} }] : []),
    querySelector: () => null,
    clic(azione) {
      assert.ok(n.innerHTML.includes(`data-azione="${azione}"`), `the button «${azione}» is drawn`);
      const b = { dataset: { azione }, closest: (s) => (s === '[data-azione]' ? b : null) };
      for (const f of [...n.ascolti]) f({ target: b });
    },
  };
  return n;
}

function mondo({ telefono = false } = {}) {
  impostaLingua('en');
  const w = {
    colonna: [], tutti: [], comandi: [], panoramiche: [], grafi: 0, stati: {}, rispostaComando: null, rispostaPanoramica: null,
    registro: creaChatPronte(), pannello: Object.assign(nodo(), { className: 'cf-panel-host' }),
    state: { realSession: { id: 's1', generation: 1 } },
  };
  const sezione = { parentElement: {}, previousElementSibling: w.pannello };
  const ambiente = {
    state: w.state, montaCarteFlussi, hostDelPannello, API: '', $: (s) => (s === '#railAgenti' ? sezione : null),
    fetch: () => { throw new Error('no network'); },
    creaClientGrafo: ({ sessionId }) => ({
      comando: async (s, c) => { w.comandi.push(`${sessionId}/${s.runId}/${c}`); return (await w.rispostaComando) ?? { ok: true }; },
      panoramica: async (s) => {
        w.panoramiche.push(`${sessionId}/${s.runId}`);
        return w.rispostaPanoramica ? w.rispostaPanoramica(s) : { data: { runId: s.runId, status: w.stati[s.runId] ?? 'running' } };
      },
    }),
    document: { createElement: () => { const n = nodo(); w.tutti.push(n); return n; } },
    nellaChat: (h) => { w.colonna.push(h); }, markMotionEnter() {}, requestAnimationFrame: (f) => (w.quadriFermi ? undefined : f()),
    ...(telefono ? { globalThis: { matchMedia: () => ({ matches: true }) } } : {}),
    pannelloFlottante: () => false, appShell: { classList: { contains: () => false } }, openPanel() {}, toggleDesktopInspector() {}, setInspectorTab() {},
    grafoDelFlusso: () => { w.grafi += 1; return { distruggi() { w.grafi -= 1; } }; },
    __TALOS_TELEFONO__: false,
  };
  w.app = new Function('ambiente', `with (ambiente) { ${TENUTA}
    return { carte: () => carteFlussiDellaSessione(),
      nuova(continua) { state.realSession.id = null; ${GENERAZIONE}
        return generation; },
      parcheggia(registro, rs, voce, colonna, frammento) { ${PARCHEGGIO}
        return tenuta; },
      rimetti(voce) { ${RITORNO}
      } }; }`)(ambiente);
  /* what the page does: a message or a command (`continua`), a chat change with or without a ready page, the replay */
  w.messaggio = () => { const { id } = w.state.realSession; w.app.nuova(true); w.state.realSession.id = id; };
  w.vaiA = (id, { pronte = true, nodi = 10 } = {}) => {
    const voce = w.registro.prendi(id);
    const rs = w.state.realSession;
    if (pronte) {
      const righe = w.colonna.splice(0);
      for (const h of righe) h.isConnected = false;
      w.app.parcheggia(w.registro, rs, { sessionId: rs.id, righe, nodi, moduli: {}, rs: {}, finestra: {} }, { append: () => { w.colonna.push(...righe); } }, null);
    }
    w.app.nuova(false);
    for (const h of w.colonna.splice(0)) h.isConnected = false;
    if (voce) {
      for (const h of voce.righe) h.isConnected = true;
      w.colonna.push(...voce.righe);
      w.app.rimetti(voce);
    }
    rs.id = id;
    return Boolean(voce);
  };
  w.avvio = (runId) => w.app.carte().riceviAvvio(JSON.stringify({ runId, stato: 'avviato' }));
  w.figlio = (runId, childId, finito = false, opzioni = undefined) => w.app.carte().riceviAgenti({ version: 1, childId, parentId: w.state.realSession.id,
    agent: { sessionId: childId, padreId: w.state.realSession.id, nome: childId, conclusa: finito, interrotta: false, esitoDelega: finito ? 'concluso' : null,
      programma: { runId, tettoUsd: 1, spesoUsd: 0, avviataAlle: INIZIO, superato: null } } }, opzioni);
  w.stato = (runId) => w.app.carte().carta(runId)?.modello().stato;
  w.aprePannello = (host) => { host.clic('menu'); host.clic('apriGrafo'); };
  return w;
}

/** One card in the chat, its clicks answer once, the graph opens in the panel, Stop reaches the server of THIS chat; the true state. */
async function viva(w, runId, { stato = 'corso', stop = true, carte = 1, posto = 0 } = {}) {
  assert.equal(w.colonna.length, carte, `${carte} card(s) in the chat`);
  const host = w.colonna[posto];
  assert.equal(host.ascolti.length, 1, 'one click listener');
  assert.equal(w.stato(runId), stato);
  w.aprePannello(host);
  assert.equal(w.pannello.dataset.runId, runId);
  assert.match(w.pannello.innerHTML, /cf-panel/);
  assert.equal(w.pannello.ascolti.length, 1, 'the buttons of the panel answer once');
  assert.equal(w.grafi, 1, 'one live graph');
  if (!stop) return;
  const prima = w.comandi.length;
  host.clic('ferma');
  await giro();
  assert.deepEqual(w.comandi.slice(prima), [`${w.state.realSession.id}/${runId}/cancel`], 'Stop reaches the server once');
  assert.equal(w.stato(runId), 'chiusura');
}

test('F0210-V-01: a message while the program works leaves the same card, alive, with its panel and graph open', async () => {
  const w = mondo();
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  const [host] = w.colonna;
  w.aprePannello(host);
  w.messaggio();
  assert.match(w.pannello.innerHTML, /cf-panel/, 'the open panel stays open');
  assert.equal(w.pannello.ascolti.length, 1);
  assert.equal(w.grafi, 1, 'the live graph is not destroyed');
  w.figlio('run-1', 'a', true, { daElenco: true });
  w.figlio('run-1', 'b');
  assert.equal(w.colonna[0], host);
  assert.deepEqual(w.app.carte().carta('run-1').modello().aiutanti.map((r) => [r.childId, r.stato]), [['a', 'done'], ['b', 'working']]);
  await viva(w, 'run-1');
});

test('F0210-V-02: two messages in a row, still one living card at its place', async () => {
  const w = mondo();
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  w.messaggio();
  w.messaggio();
  w.avvio('run-1');
  w.figlio('run-1', 'b');
  assert.equal(w.tutti.length, 1, 'no second host was ever made');
  await viva(w, 'run-1');
});

test('F0210-V-03: back on a ready chat the card is alive and reads the real state again', async () => {
  const w = mondo();
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  const [host] = w.colonna;
  w.aprePannello(host);
  host.clic('menu');
  assert.match(host.innerHTML, /role="menu"/, 'the menu is open when the chat is left');
  w.vaiA('s2');
  assert.equal(w.pannello.innerHTML, '', 'nothing of the left chat stays in the panel');
  assert.equal(w.pannello.ascolti.length, 0);
  assert.equal(w.grafi, 0, 'its live graph is destroyed');
  const lette = w.panoramiche.length;
  assert.equal(w.vaiA('s1'), true, 'the ready page came back');
  await giro();
  assert.doesNotMatch(host.innerHTML, /role="menu"/, 'the menu left open is closed');
  assert.deepEqual(w.panoramiche.slice(lette), ['s1/run-1']);
  assert.equal(w.colonna[0], host);
  w.figlio('run-1', 'b');
  await viva(w, 'run-1');
});

test('F0210-V-04: away and back with a full replay, one living card; the chat in between has none', async () => {
  const w = mondo();
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  const [vecchia] = w.colonna;
  w.vaiA('s2', { pronte: false });
  assert.equal(w.app.carte().carta('run-1'), null);
  assert.equal(vecchia.ascolti.length, 0);
  w.vaiA('s1', { pronte: false });
  w.avvio('run-1');
  w.figlio('run-1', 'a', false, { daElenco: true });
  await giro();
  await viva(w, 'run-1');
});

test('F0210-V-05: a program that ends while the person is elsewhere is over on return; an old answer cannot undo it', async () => {
  const w = mondo();
  w.avvio('run-1');
  let vecchia;
  w.rispostaPanoramica = () => new Promise((f) => { vecchia = f; });
  w.figlio('run-1', 'a', false, { daElenco: true });
  w.vaiA('s2');
  w.stati['run-1'] = 'succeeded';
  w.rispostaPanoramica = null;
  w.vaiA('s1');
  await giro();
  vecchia({ data: { runId: 'run-1', status: 'running' } });
  await giro();
  const lette = w.panoramiche.length;
  await viva(w, 'run-1', { stato: 'finito', stop: false });
  w.vaiA('s2');
  w.vaiA('s1');
  await giro();
  assert.equal(w.panoramiche.length, lette, 'a program that is over is not read again');
  await viva(w, 'run-1', { stato: 'finito', stop: false });
});

test('F0210-V-06: two programs in one chat keep one living card each, after a message and after a return', async () => {
  const w = mondo();
  for (const r of ['run-1', 'run-2']) { w.avvio(r); w.figlio(r, `${r}-a`); }
  const prime = [...w.colonna];
  w.messaggio();
  for (const r of ['run-1', 'run-2']) w.figlio(r, `${r}-b`);
  assert.deepEqual(w.colonna, prime);
  await viva(w, 'run-1', { carte: 2, posto: 0 });
  w.vaiA('s2');
  w.vaiA('s1');
  await giro();
  assert.deepEqual(w.colonna, prime);
  await viva(w, 'run-2', { carte: 2, posto: 1 });
  assert.equal(w.stato('run-1'), 'chiusura', 'the Stop of one program stays its own');
});

test('F0210-V-07: a new chat has none of the old cards and no listener is left behind', () => {
  for (const messaggi of [0, 2]) {
    const w = mondo();
    for (const r of ['run-1', 'run-2']) { w.avvio(r); w.figlio(r, `${r}-a`); }
    for (let i = 0; i < messaggi; i += 1) w.messaggio();
    w.aprePannello(w.colonna[0]);
    assert.deepEqual([...w.tutti, w.pannello].map((n) => n.ascolti.length), [1, 1, 1]);
    w.vaiA('s2', { pronte: false });
    assert.equal(w.colonna.length, 0);
    assert.deepEqual([...w.tutti, w.pannello].map((n) => n.ascolti.length), [0, 0, 0], `listeners after ${messaggi} messages`);
    assert.equal(w.grafi, 0);
    assert.equal(w.pannello.innerHTML, '');
    assert.equal(w.app.carte().carta('run-1'), null);
  }
});

test('F0210-V-08: a chat too big to be kept ready lets its cards go like any left chat', () => {
  const w = mondo();
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  w.aprePannello(w.colonna[0]);
  w.vaiA('s2', { nodi: 10 ** 9 });
  assert.equal(w.registro.prendi('s1'), null);
  assert.deepEqual([...w.tutti, w.pannello].map((n) => n.ascolti.length), [0, 0]);
});

test('F0210-V-09: a chat with no program between two others does not take or lose their cards', async () => {
  const w = mondo();
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  w.vaiA('s2');
  w.vaiA('s3');
  assert.equal(w.vaiA('s2'), true);
  assert.equal(w.app.carte().carta('run-1'), null, 'the card of s1 never answers in s2');
  w.vaiA('s1');
  await giro();
  await viva(w, 'run-1');
});

test('F0210-V-10: an answer in flight of the left chat writes on its own card, never in the panel of the new chat', async () => {
  const w = mondo();
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  let risposta;
  w.rispostaComando = new Promise((f) => { risposta = f; });
  w.aprePannello(w.colonna[0]);
  w.colonna[0].clic('ferma');
  w.vaiA('s2');
  w.avvio('run-9');
  w.figlio('run-9', 'z');
  w.aprePannello(w.colonna[0]);
  const scritto = w.pannello.innerHTML;
  risposta({ ok: true });
  await giro();
  assert.equal(w.pannello.innerHTML, scritto);
  assert.equal(w.pannello.dataset.runId, 'run-9');
  w.vaiA('s1');
  assert.equal(w.stato('run-1'), 'chiusura', 'the Stop taken meanwhile is on the card');
});

test('F0210-V-11: two readings in flight, in both orders of arrival the last one asked wins and an ended run never goes back', async () => {
  for (const ordine of [[0, 1], [1, 0]]) {
    const w = mondo();
    w.avvio('run-1');
    const risposte = [];
    w.rispostaPanoramica = () => new Promise((f) => risposte.push(f));
    w.figlio('run-1', 'a', false, { daElenco: true });
    w.figlio('run-1', 'a', true, { daElenco: true });
    assert.equal(risposte.length, 2, 'two readings in flight');
    const dati = ['running', 'cancelled'].map((status) => ({ data: { runId: 'run-1', status, cancelRequested: status === 'cancelled', groups: [] } }));
    for (const i of ordine) { risposte[i](dati[i]); await giro(); }
    assert.equal(w.stato('run-1'), 'forzato', `arrival ${ordine.join(', ')}`);
    w.figlio('run-1', 'b', false, { daElenco: true });
    assert.equal(risposte.length, 2, 'an ended run is not read again');
  }
});

test('F0210-V-12: a late failure of an old reading does not make the last one be asked twice', async () => {
  const w = mondo();
  w.avvio('run-1');
  const errori = [];
  w.rispostaPanoramica = () => new Promise((_f, no) => errori.push(no));
  w.figlio('run-1', 'a', false, { daElenco: true });
  w.figlio('run-1', 'b', false, { daElenco: true });
  errori[0](new Error('gone'));
  await giro();
  w.figlio('run-1', 'b', false, { daElenco: true });
  assert.equal(errori.length, 2, 'the last reading is still in flight');
  errori[1](new Error('gone'));
  await giro();
  w.figlio('run-1', 'b', false, { daElenco: true });
  assert.equal(errori.length, 3, 'once it failed, the next list asks again');
});

test('F0210-V-13: on the phone the open graph sheet leaves with its chat at once, without waiting for the next frame', () => {
  const w = mondo({ telefono: true });
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  const [host] = w.colonna;
  w.aprePannello(host);
  assert.match(host.innerHTML, /cf-foglio-grafo/, 'the sheet is open');
  w.quadriFermi = true;
  w.vaiA('s2');
  assert.doesNotMatch(host.innerHTML, /cf-foglio-grafo/);
});

test('F0210-V-14: the cards answer only for their own chat, even when its id changes with no reset', () => {
  const w = mondo();
  w.avvio('run-1');
  w.figlio('run-1', 'a');
  const [host] = w.colonna;
  w.state.realSession.id = 's9';
  assert.equal(w.app.carte().carta('run-1'), null);
  assert.equal(host.ascolti.length, 0);
});

test('F0210-V-15: listed helpers held for a run go in once, with one reading, and never undo a later live event', async () => {
  const w = mondo();
  w.figlio('run-1', 'a', false, { daElenco: true });
  assert.equal(w.colonna.length, 0, 'no place yet');
  w.avvio('run-1');
  assert.deepEqual(w.panoramiche, ['s1/run-1'], 'the real state is read as soon as the card is there');
  await giro();
  w.figlio('run-1', 'a', true);
  w.figlio('run-1', 'b');
  assert.deepEqual(w.app.carte().carta('run-1').modello().aiutanti.map((r) => [r.childId, r.stato]), [['a', 'done'], ['b', 'working']]);
});

test('F0210-V-16: a section that is not on the page gives no panel host', () => {
  const messi = [];
  const sezione = { parentElement: null, previousElementSibling: null, ownerDocument: { createElement: () => nodo() }, before: (h) => messi.push(h) };
  assert.equal(hostDelPannello(sezione), null);
  assert.equal(messi.length, 0);
});

test('F0210-V-17: the clock stops at the last helper of an ended or stopped run, never while one is open, never after now', () => {
  const ORA = INIZIO + 600_000;
  const durata = (fini, { status = null, esito = false } = {}) => {
    const carte = montaCarteFlussi({ client: {}, creaHost: () => nodo(), nellaChat() {}, opzioni: { adesso: () => ORA } });
    fini.forEach((fine, i) => carte.riceviAgenti({ version: 1, childId: `h${i}`, parentId: 's1', agent: { sessionId: `h${i}`, padreId: 's1', nome: `h${i}`,
      conclusa: fine !== null, interrotta: false, conclusaAlle: fine === null ? null : new Date(INIZIO + fine).toISOString(),
      programma: { runId: 'run-1', tettoUsd: 1, spesoUsd: 0, avviataAlle: INIZIO, superato: null } } }));
    if (status) carte.carta('run-1').impostaPanoramica({ runId: 'run-1', status, total: fini.length, terminated: fini.length });
    if (esito) carte.riceviEsito(`Workflow outcome\n${JSON.stringify({ schema: 'talos.workflow-outcome.v1', runId: 'run-1', stato: 'succeeded', passi: [] })}`);
    return carte.carta('run-1').modello().durataMs;
  };
  assert.equal(durata([60_000, 120_000], { status: 'succeeded' }), 120_000, 'the last one, not the first');
  assert.equal(durata([60_000, 120_000], { status: 'cancelled' }), 120_000, 'stopped by the person');
  assert.equal(durata([60_000, null], { esito: true }), 600_000, 'one is still open');
  assert.equal(durata([900_000], { status: 'succeeded' }), 600_000, 'a server clock ahead of this one');
});
