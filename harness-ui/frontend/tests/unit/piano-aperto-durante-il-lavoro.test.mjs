/* Riga 316, lotto N1e-E3 (owner 24/12/2026): un piano da approvare non ferma più TALOS. Il messaggio viene letto, il piano resta con tutte e
   quattro le scelte e la sua nota; la scelta in ritardo è scritta per il modello e non diventa mai una bolla della persona.
   La scheda è quella vera (`createPlanArtifact`, `creaRigaPianoSostituito`, `applicaDecisionePiano`), sul DOM finto dei blocchi: i pezzi di
   `app.js` girano come sono scritti, e un nome che la prova non conosce la ferma invece di passare in silenzio. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clic, documento } from './aiuto-dom-blocchi.mjs';
import { impostaLingua, linguaCorrenteDiT, t as testo } from '../../src/components/lingua.js';
import { normalizzaStatoCoda } from '../../src/components/coda-messaggi.js';
import { creaMessaggiInAttesa } from '../../src/components/messaggi-in-attesa.js';
import { applicaDecisionePiano, createPlanArtifact, parsePlanEvent, SCELTE_PIANO } from '../../src/components/plan-artifact.js';
import { aggiungiCosaECambiato, creaRigaPianoSostituito, differenzeDelPiano } from '../../src/components/piano-rivisto.js';
import * as carte from '../../src/components/carte-aperte-durante-il-lavoro.js';

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const NOTA = 'TALOS ha letto il tuo messaggio. Puoi ancora scegliere che cosa fare di questo piano.';
const NOTE = { it: NOTA, en: 'TALOS read your message. You can still choose what to do with this plan.' };
const IN_CODA = { it: 'La tua scelta sul piano è in attesa', en: 'Your choice on the plan is waiting' };
const CONTINUA = 'Continua con il tuo messaggio';
const PER_IL_MODELLO = 'Scelta in ritardo <b>sul piano</b> q1: procedi, chiedendo conferma.';
const NEI_DUE_MODI = [['dal vivo', false], ['dalla storia', true]];
const TUTTE = SCELTE_PIANO.map((s) => s.decisione);

/* Quello che al DOM finto dei blocchi manca e che qui serve: nel DOM vero un attributo `data-…` e `dataset` sono la stessa cosa. */
const Nodo = Object.getPrototypeOf(documento().body);
const { hasAttribute, querySelectorAll, removeAttribute } = Nodo;
const daDataset = (k) => (k.startsWith('data-') ? k.slice(5).replace(/-([a-z])/gu, (_, x) => x.toUpperCase()) : null);
const nuovi = {
  nextElementSibling: { get() { const f = this.parentNode?.children ?? []; return f[f.indexOf(this) + 1] ?? null; } },
  nextSibling: { get() { const f = this.parentNode?.childNodes ?? []; return f[f.indexOf(this) + 1] ?? null; } },
  parentElement: { get() { return this.parentNode; } },
  childElementCount: { get() { return this.children.length; } },
  after: { value(n) { const p = this.parentNode; if (n.parentNode) n.remove(); p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); n.parentNode = p; } },
  appendChild: { value(n) { this.append(n); return n; } },
  insertBefore: { value(n, prima) { if (prima) prima.before(n); else this.append(n); return n; } },
  querySelectorAll: { value(s) { return [...new Set(s.split(/,(?![^(]*\))/u).flatMap((uno) => querySelectorAll.call(this, uno)))]; } }, // anche una lista con le virgole
  hasAttribute: { value(k) { return (daDataset(k) !== null && this.dataset[daDataset(k)] !== undefined) || hasAttribute.call(this, k); } },
  removeAttribute: { value(k) { if (daDataset(k) !== null) delete this.dataset[daDataset(k)]; removeAttribute.call(this, k); } },
};
for (const [nome, d] of Object.entries(nuovi)) Object.defineProperty(Nodo, nome, { configurable: true, ...d });

/** Un pezzo di `app.js` com'è scritto: da un testo, compreso, fino a un altro, escluso. */
function pezzo(da, a) {
  const i = app.indexOf(da);
  assert.ok(i >= 0, `in app.js manca: ${da}`);
  const f = app.indexOf(a, i);
  assert.ok(f > i, `in app.js manca la fine di: ${da}`);
  return app.slice(i, f);
}
const corpo = (da, a) => pezzo(da, a).slice(da.length).replace(/\bbreak;/gu, 'return;');

/** I nomi di `app.js` che qui non contano: non fanno niente e non dicono niente. */
const MUTI = ['aggiornaInspectorDaStato', 'nascondiAttesaRisposta', 'mostraAttesaRisposta', 'togliSeguiti', 'mostraDialogoAgente', 'eDialogoAgente', 'bollaRigiocata',
  'nascondiAvvisoPiano', 'segnalaRigaSessioneViva', 'syncRunComposerState', 'aggiornaElencoSessioniReali', 'passaASessione', 'usageDellaSessione'];

/** Una chat: riceve gli stessi eventi dal vivo o dalla storia. */
function chat(t, { rigiocata = false, lingua = 'it' } = {}) {
  const prima = linguaCorrenteDiT();
  impostaLingua(lingua);
  const d = documento();
  Object.assign(d, { querySelector: (s) => d.body.querySelector(s), querySelectorAll: (s) => d.body.querySelectorAll(s), createDocumentFragment: () => d.createElement('x-frammento') });
  const documentoDiPrima = globalThis.document;
  globalThis.document = d;
  t.after(() => { impostaLingua(prima); globalThis.document = documentoDiPrima; });
  const colonna = d.createElement('main');
  colonna.id = 'conversation';
  const campo = d.createElement('textarea');
  const rigaDellElenco = d.createElement('div');
  rigaDellElenco.className = 'talos-session-item';
  rigaDellElenco.dataset.realSessionId = 's1';
  d.body.append(colonna, campo, rigaDellElenco);
  const c = { d, inviate: [], stati: [], rifiuto: null };
  const nuova = () => ({ id: 's1', codaMessaggi: [], domandePendenti: new Map(), approvazioniPendenti: new Map(), messageElements: new Map(), inRigiocata: rigiocata });
  const state = { realSession: nuova() };
  c.state = state;
  const messaggiInAttesa = creaMessaggiInAttesa({ documento: d, colonna: () => colonna, annuncia: () => {}, fuocoDiRiserva: () => campo.focus() });
  const dentro = {
    ...Object.fromEntries(MUTI.map((nome) => [nome, () => null])),
    ...carte, normalizzaStatoCoda, state, messaggiInAttesa, applicaDecisionePiano, createPlanArtifact, parsePlanEvent, aggiungiCosaECambiato, creaRigaPianoSostituito, differenzeDelPiano,
    tr: testo, document: d, $: (s, radice = d.body) => radice.querySelector(s), testiDeiPiani: new WeakMap(), nellaChat: (n) => colonna.append(n), runRealeAttivo: () => true,
    statoSessione: (s) => (s.inAttesaDomanda ? 'aspetta te' : 'altro'), aggiornaSessionItem: (_riga, { stato }) => c.stati.push(stato?.testo ?? stato),
    apiPost: async (rotta, dati) => { c.inviate.push([rotta, JSON.parse(JSON.stringify(dati))]); if (c.rifiuto) throw c.rifiuto; return {}; },
    appendUserFollowUp: (scritto) => { const b = d.createElement('article'); b.className = 'talos-message--user'; b.textContent = scritto; colonna.append(b); return b; },
  };
  const tutto = new Proxy(dentro, {
    has: (nomi, nome) => typeof nome === 'string' && (Object.hasOwn(nomi, nome) || !(nome in globalThis)),
    get: (nomi, nome) => { if (nome === Symbol.unscopables) return undefined; if (!Object.hasOwn(nomi, nome)) throw new ReferenceError(`la prova non conosce ${String(nome)}`); return nomi[nome]; },
  });
  const codice = `with (tutto) { return (() => { let elencoDaRileggereDopoLaStoria = false; let legacyPlanCard = null; let rigaVivaProgrammata = null; let ultimaRigaViva = 0;
    ${pezzo('function scriviRigaSessioneViva() {', '\n  /** Chiede un aggiornamento')}
    ${pezzo('async function inviaDecisionePiano(sessionId, corpo) {', '\n  /*\n')}
    ${pezzo('function cosaStaFacendo() {', '\n  /** Vero quando il fondo')}
    ${pezzo('function mostraRisultatoDelega(evento) {', '\n  /*\n   * ⭐ C3b')}
    ${pezzo('function applicaStatoCoda(valore','\n  function svuotaComposerDopoScelta')}
    function piano(evento) { ${pezzo("if (evento.type === 'CUSTOM' && evento.name === 'talos.plan') {", '\n    /* ⛔ 24/09/2026, decisione owner 37')} }
    function consegnato(evento) { ${corpo("case 'QueuedMessageDelivered': {\n        state.", "\n      }\n      case 'RunRedirectRequested'").replace(/^/u, 'state.')} }
    function partito(evento) { ${pezzo('const domandaDelGiro = typeof', '/* cura BG3 round 8')}${pezzo('if (giroDellaPersona) { state.realSession.ultimaDomanda', '\n')} return giroDellaPersona; }
    return { scriviRigaSessioneViva, aspettaLaPersona, cosaStaFacendo, mostraRisultatoDelega, applicaStatoCoda, piano, consegnato, partito }; })(); }`;
  const a = new Function('tutto', codice)(tutto);
  c.arriva = (...eventi) => {
    for (const e of JSON.parse(JSON.stringify(eventi))) {
      if (e.name === 'talos.plan') a.piano(e);
      else if (e.type === 'UserQuestionRequested') { const carta = d.createElement('section'); colonna.append(carta); state.realSession.domandePendenti.set(e.requestId, carta); }
      else if (e.type === 'ApprovalRequested') { const carta = d.createElement('section'); carta._scelte = { si: d.createElement('button'), nega: d.createElement('button') }; colonna.append(carta); state.realSession.approvazioniPendenti.set(e.requestId, carta); }
      else if (e.type === 'QueuedMessageDelivered') a.consegnato(e);
      else if (e.type === 'RunStarted') { c.dellaPersona = a.partito(e); a.mostraRisultatoDelega({ ...e.input }); }
      else a.applicaStatoCoda(e.value);
    }
    return c;
  };
  c.apriUnaltraChat = () => { state.realSession = nuova(); colonna.replaceChildren(); return c; };
  c.carta = (id = 'q1') => colonna.querySelector(`[data-c="PlanArtifact"][data-request-id="${id}"]`);
  c.note = (dove = colonna) => dove.querySelectorAll('.talos-question-card__nota').map((n) => n.textContent);
  c.scelte = (id) => c.carta(id).querySelectorAll('.talos-plan-artifact__choice').filter((b) => !b.disabled).map((b) => b.dataset.decisione);
  c.sceglie = async (decisione, id) => { clic(c.carta(id).querySelectorAll('.talos-plan-artifact__choice').find((b) => b.dataset.decisione === decisione)); await attimo(); return c; };
  c.riga = () => (a.aspettaLaPersona() ? 'aspetta la persona' : a.cosaStaFacendo().cosa);
  c.elenco = () => { a.scriviRigaSessioneViva(); return c.stati.at(-1); };
  c.bolle = () => colonna.querySelectorAll('.talos-message--user').map((n) => n.textContent.replace(n.querySelector('.talos-letto')?.textContent ?? '', '')); // le parole, senza la riga «Letto da TALOS»
  c.tutto = () => d.body.textContent;
  return c;
}

const attimo = async () => { for (let i = 0; i < 6; i += 1) await new Promise((r) => { setImmediate(r); }); };
const HASH = `sha256:${'a'.repeat(64)}`;
const fatto = (value) => ({ type: 'CUSTOM', name: 'talos.plan', value: { schema: 'talos.plan.v1', sessionId: 's1', planId: 'piano-1', revision: 1, requestId: 'q1', hash: HASH, at: '2026-12-24T09:00:00.000Z', ...value } });
const proposto = (altro = {}) => fatto({ status: 'proposed', content: '1. Leggo\n2. Scrivo', ...altro });
const approvato = (altro = {}) => fatto({ status: 'approved', decisione: 'procedi-con-conferma', da: 'persona', ...altro });
const annullato = (altro = {}) => fatto({ status: 'cancelled', da: 'sistema', ...altro });
const domanda = (requestId) => ({ type: 'UserQuestionRequested', requestId });
const permesso = (requestId) => ({ type: 'ApprovalRequested', requestId });
const letto = (codaId, aperte = [['q1']], scritto = 'usa la strada nuova') => ({ type: 'QueuedMessageDelivered', codaId, testo: scritto, timestamp: new Date(2026, 11, 24, 9, 5).getTime(),
  carteAperte: aperte.map(([requestId, tipo = 'piano']) => ({ requestId, tipo })) });
const tardiva = { type: 'QueuedMessageDelivered', codaId: 'q1', origine: 'risposta-piano', requestId: 'q1', testo: PER_IL_MODELLO, timestamp: 1 };
const coda = (voci) => ({ type: 'CUSTOM', name: 'talos.coda', value: { voci, inPausa: false } });

/* --------------------------------------------------- 1. il piano che resta */

for (const [come, rigiocata] of NEI_DUE_MODI) {
  test(`PIANO-APERTO-01 ${come}: TALOS legge il messaggio, il piano resta con la sua nota e le quattro scelte; la riga non aspetta più`, async (t) => {
    const c = chat(t, { rigiocata }).arriva(proposto());
    assert.equal(c.riga(), 'aspetta la persona');
    assert.equal(c.elenco(), 'aspetta te');
    assert.deepEqual(c.note(), []);
    c.arriva(letto('a'));
    assert.deepEqual(c.note(c.carta()), [NOTA]);
    assert.deepEqual(c.scelte(), TUTTE);
    assert.equal(c.riga(), CONTINUA);
    assert.equal(c.elenco(), testo('app.common.inProgress'));
    assert.deepEqual(c.bolle(), ['usa la strada nuova'], 'il messaggio della persona è una bolla sua');
    await c.sceglie('procedi-accetta-modifiche');
    assert.deepEqual(c.inviate, [['/api/v1/sessions/s1/plan-decision', { requestId: 'q1', decisione: 'procedi-accetta-modifiche', hash: HASH }]]);
  });

  test(`PIANO-APERTO-02 ${come}: più messaggi letti, la nota resta una sola; la ricevuta della scelta la toglie`, (t) => {
    const c = chat(t, { rigiocata }).arriva(proposto(), letto('a'), letto('b', [['q1']], 'e anche questo'), letto('c', [], 'basta'));
    assert.deepEqual(c.note(), [NOTA]);
    assert.deepEqual(c.scelte(), TUTTE);
    const carta = c.carta();
    c.arriva(approvato());
    assert.deepEqual(c.note(), []);
    assert.equal(carta.dataset.restaAperta, undefined);
    assert.equal(carta.querySelectorAll('.talos-plan-artifact__choice').length, 0);
    assert.ok(carta.querySelector('.talos-plan-artifact__receipt'));
    assert.equal(c.riga(), testo('app.status.talosWorking'));
    c.arriva(letto('d'));
    assert.deepEqual(c.note(), [], 'un piano già scelto non riprende la nota');
  });

  test(`PIANO-APERTO-03 ${come}: chiuso senza una scelta, o sostituito da una revisione nuova, la nota se ne va; il piano nuovo aspetta`, (t) => {
    const chiuso = chat(t, { rigiocata }).arriva(proposto(), letto('a'), annullato());
    assert.deepEqual(chiuso.note(), []);
    assert.equal(chiuso.riga(), testo('app.status.talosWorking'));

    for (const passaggi of [[], [annullato()]]) { // con la chiusura prima della revisione nuova, e senza
      const c = chat(t, { rigiocata }).arriva(proposto(), letto('a'));
      const vecchia = c.carta();
      c.arriva(...passaggi, proposto({ revision: 2, requestId: 'q2', content: '1. Leggo\n2. Provo' }));
      assert.deepEqual(c.note(), []);
      assert.equal(vecchia.dataset.restaAperta, undefined);
      assert.equal(vecchia.dataset.approvabile, undefined);
      assert.deepEqual(c.scelte('q2'), TUTTE);
      assert.equal(c.riga(), 'aspetta la persona', 'il piano nuovo ferma TALOS');
      c.arriva(letto('b', [['q2']], 'ancora'));
      assert.deepEqual(c.note(c.carta('q2')), [NOTA]);
      assert.equal(c.riga(), CONTINUA);
    }
  });

  test(`PIANO-APERTO-04 ${come}: con una domanda e un permesso accanto, la riga aspetta finché una carta non è superata`, (t) => {
    const c = chat(t, { rigiocata }).arriva(proposto(), domanda('d1'), permesso('p1'), letto('a'));
    assert.equal(c.riga(), 'aspetta la persona');
    c.arriva(letto('b', [['q1'], ['d1', 'domanda']]));
    assert.notEqual(c.riga(), CONTINUA, 'il permesso ferma ancora TALOS');
    c.arriva(letto('c', [['q1'], ['d1', 'domanda'], ['p1', 'permesso']]));
    assert.equal(c.riga(), CONTINUA);
    assert.equal(c.note().length, 3);
    c.arriva(approvato());
    assert.equal(c.note().length, 2);
    assert.equal(c.riga(), CONTINUA, 'la domanda e il permesso sono ancora lì');
  });

  test(`PIANO-APERTO-05 ${come}: la scelta in ritardo non si vede mai: né in coda, né come bolla, né come giro della persona`, (t) => {
    const c = chat(t, { rigiocata }).arriva(proposto(), letto('a'), coda([{ id: 'q1', testo: PER_IL_MODELLO, origine: 'risposta-piano', requestId: 'q1', immagini: 0 }]));
    assert.deepEqual(c.state.realSession.codaMessaggi, []);
    c.arriva(tardiva, { type: 'RunStarted', input: { testo: PER_IL_MODELLO, origine: 'risposta-piano', requestId: 'q1' } }, approvato());
    assert.deepEqual(c.bolle(), ['usa la strada nuova']);
    assert.equal(c.dellaPersona, false);
    assert.equal(c.tutto().includes('Scelta in ritardo'), false);
  });
}

test('PIANO-APERTO-06: ciò che la persona stava scrivendo nel piano resta, e una scelta rifiutata torna possibile con la sua nota', async (t) => {
  const c = chat(t).arriva(proposto());
  await c.sceglie('continua-a-pianificare');
  const campo = c.carta().querySelector('textarea');
  campo.value = 'prova prima la cache';
  c.arriva(letto('a'));
  assert.equal(c.carta().querySelector('textarea'), campo);
  assert.equal(campo.value, 'prova prima la cache');
  assert.equal(c.carta().querySelector('.talos-plan-artifact__feedback').hidden, false);
  c.rifiuto = new Error('no');
  await c.sceglie('procedi-con-conferma');
  assert.equal(c.inviate.length, 1);
  assert.deepEqual(c.scelte(), TUTTE);
  assert.deepEqual(c.note(), [NOTA]);
});

test('PIANO-APERTO-07: si segna solo il piano nominato, e solo come piano; senza elenco non cambia niente', (t) => {
  const c = chat(t).arriva(proposto(), letto('a', [['q1', 'domanda'], ['q1', 'permesso'], ['altro']]));
  assert.deepEqual(c.note(), []);
  assert.equal(c.riga(), 'aspetta la persona');
  const { carteAperte, ...senza } = letto('b');
  assert.equal(carteAperte.length, 1);
  c.arriva(senza);
  assert.deepEqual(c.note(), []);
  assert.equal(c.riga(), 'aspetta la persona');
});

test('PIANO-APERTO-08: un cambio di chat butta il segno, la storia lo rimette', (t) => {
  const storia = [proposto(), letto('a')];
  const c = chat(t).arriva(...storia).apriUnaltraChat();
  assert.equal(c.riga(), testo('app.status.talosWorking'));
  c.arriva(proposto());
  assert.equal(c.riga(), 'aspetta la persona');
  c.apriUnaltraChat().arriva(...storia);
  assert.deepEqual(c.note(), [NOTA]);
  assert.equal(c.riga(), CONTINUA);
});

/* ---------------------------------------------------------- 2. le parole */

for (const lingua of ['it', 'en']) {
  test(`PIANO-APERTO-09 ${lingua}: le due frasi approvate, alla lettera`, (t) => {
    const c = chat(t, { lingua }).arriva(proposto(), letto('a'));
    assert.deepEqual(c.note(), [NOTE[lingua]]);
    assert.equal(testo('attesa.queue.planChoice'), IN_CODA[lingua]);
  });
}

test('PIANO-APERTO-10: l origine si confronta in un posto solo', () => {
  assert.equal(carte.eRispostaTardiva({ origine: 'risposta-piano' }), true);
  assert.equal(app.includes('risposta-piano'), false);
});
