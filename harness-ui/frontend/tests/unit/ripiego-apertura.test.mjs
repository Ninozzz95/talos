/*
 * 20/12/2026, fast start: a conversation opened before its row of the list has arrived shows a fallback name and the default permission.
 * The row completes it, but the row was read BEFORE whatever happened meanwhile: a choice of the person, or a value the server confirmed
 * after the opening, always wins. Here the REAL functions of the page run (cut out of `legacy/app.js`, only the DOM and the network are
 * fake), so the wiring is proved and not only the rule.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { identitaSessione, nomeLeggibileSessione } from '../../src/components/session-item.js';
import { creaInvioInAttesa } from '../../src/app/invio-in-attesa.js';
import * as ripiego from '../../src/app/ripiego-apertura.js';

const APP = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8').replace(/\r\n/gu, '\n');
const VERE = ['passaASessione', 'applicaImpostazioniSessione', 'applicaIstantaneaImpostazioni', 'statoImpostazioniDalVivo', 'trattieniOApplicaIstantanea',
  'fineSceltaInVolo', 'sincronizzaImpostazioniSessione', 'impostaPermesso', 'normalizzaModelloSessione', 'allineaPilloleAlGiroVivo', 'rinominaSessioneCorrente'];
function vera(nome) {
  const trovata = new RegExp(`\\n  (?:async )?function ${nome}\\([\\s\\S]*?\\n  \\}\\n`, 'u').exec(APP);
  assert.ok(trovata, `${nome} is in the page`);
  return trovata[0];
}
/* Answers anything: what the page draws is not under test here. */
const muto = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k === Symbol.iterator ? function* () {} : muto),
  set: () => true, apply: () => muto, construct: () => muto,
});
const differita = () => { let risolvi; let rifiuta; const promessa = new Promise((ok, no) => { risolvi = ok; rifiuta = no; }); return { promessa, risolvi, rifiuta }; };
const giri = async () => { for (let i = 0; i < 40; i += 1) await null; };

function pagina() {
  const elenco = differita(); const richieste = [];
  const state = {
    session: '', model: '', effort: null, permissions: 'Workspace write', modalitaOperativa: 'normale', permessiPerAttrezzo: {}, sessioneTarget: null,
    sessionSelection: { active: false, available: new Map(), selected: new Set() }, board: {}, pendingCustomSession: null,
    realSession: { id: null, generation: 0, runCount: 0 },
  };
  const note = { state, identitaSessione, nomeLeggibileSessione, ...ripiego, invioInAttesa: creaInvioInAttesa(), sessionTitle: {}, catenaAggiornamentiSessione: Promise.resolve(),
    DESKTOP_CHAT_DEFAULTS: { permissions: 'Workspace write' }, PERMESSI_SESSIONE_VALIDI: ['Read only', 'Workspace write', 'On request', 'Full access'],
    normalizzaModoDiLavoro: (m) => (m === 'piano' ? 'piano' : 'normale'), fiduciaDa: () => null, statoFasciaPianoRichiesto: () => ({}), letturaElencoInVolo: null,
    nuovaGenerazioneSessione: () => (state.realSession.generation += 1), collegaEventiSessione: (id) => { state.realSession.id = id; },
    registroChatPronte: () => ({ prendi: () => null, dimentica() {} }), aggiornaElencoSessioniReali: () => elenco.promessa,
    nomeUnicoSessione: (nome) => ({ nome, cambiato: false }), $$: () => [], tr: (k) => k,
    apiPost: (percorso, corpo) => { const r = differita(); richieste.push({ percorso, corpo, ...r }); return r.promessa; } };
  const ambito = new Proxy(note, { has: (_, k) => typeof k === 'string' && !(k in globalThis), get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : muto) });
  // eslint-disable-next-line no-new-func
  const p = new Function('ambito', `with (ambito) { ${VERE.map(vera).join('')} return { ${VERE.join(', ')} }; }`)(ambito);
  return { ...p, state, richieste, invio: note.invioInAttesa,
    /** The list arrives with rows read before everything that happened on this page. */
    arriva: async (...righe) => { state.sessionSelection.available = new Map(righe.map((r) => [r.sessionId, { ...r }])); elenco.risolvi(); await giri(); } };
}
const riga = (altro = {}) => ({ sessionId: 'a', taskId: 'libero', nome: 'Saved name', modello: 'x/modello', permessi: 'Read only', modalitaOperativa: 'normale', reasoning: { effort: 'high' }, versioneImpostazioni: 5, ...altro });
const istantanea = (altro = {}) => ({ modello: 'x/modello', permessi: 'On request', modalitaOperativa: 'normale', reasoning: { effort: 'high' }, nome: 'Saved name', versione: 9, ...altro });

test('the row replaces the fallback: name, permission, model', async () => {
  const p = pagina(); p.passaASessione('a');
  assert.equal(p.state.permissions, 'Workspace write'); assert.notEqual(p.state.session, 'Saved name');
  await p.arriva(riga());
  assert.deepEqual([p.state.session, p.state.permissions, p.state.model, p.state.effort], ['Saved name', 'Read only', 'x/modello', 'high']);
});

test('a permission chosen and saved while the list was read is not covered by the older row', async () => {
  for (const scelto of ['On request', 'Workspace write']) { // also when the choice has the same words as the fallback
    const p = pagina(); p.passaASessione('a'); p.impostaPermesso(scelto); await giri();
    p.richieste[0].risolvi({ istantanea: istantanea({ permessi: scelto }) }); await giri();
    await p.arriva(riga());
    assert.deepEqual([p.state.permissions, p.state.model, p.state.session], [scelto, 'x/modello', 'Saved name']);
  }
});

test('a choice still on its way stays on screen; when it is saved it stays, when it is refused the row speaks', async () => {
  for (const riesce of [true, false]) {
    const p = pagina(); p.passaASessione('a'); p.impostaPermesso('Workspace write'); await giri();
    let partito = 0; assert.equal(p.invio.trattieni(() => ({ sessionId: p.state.realSession.id, testo: 'ciao' }), () => { partito += 1; }), true);
    await p.arriva(riga());
    assert.equal(p.state.permissions, 'Workspace write'); assert.equal(p.state.session, 'Saved name', 'the name does not wait');
    assert.equal(partito, 0, 'the held message waits for the permission it will run with');
    if (riesce) p.richieste[0].risolvi({ istantanea: istantanea({ permessi: 'Workspace write' }) }); else p.richieste[0].rifiuta(new Error('refused'));
    await giri();
    assert.equal(p.state.permissions, riesce ? 'Workspace write' : 'Read only'); assert.equal(p.state.model, 'x/modello'); assert.equal(partito, 1);
  }
});

test('a message already sent: the row still replaces the fallback, and still does not cover a choice', async () => {
  const p = pagina(); p.passaASessione('a'); p.state.realSession.generation += 1;
  await p.arriva(riga()); assert.equal(p.state.permissions, 'Read only');
  const q = pagina(); q.passaASessione('a'); q.impostaPermesso('On request'); await giri();
  q.richieste[0].risolvi({ istantanea: istantanea() }); await giri(); q.state.realSession.generation += 1;
  await q.arriva(riga()); assert.equal(q.state.permissions, 'On request');
});

test('a value the server confirmed after the opening wins: a snapshot, or the turn that has just started', async () => {
  const p = pagina(); p.passaASessione('a'); p.trattieniOApplicaIstantanea(istantanea({ permessi: 'Full access' }), 'a');
  await p.arriva(riga()); assert.equal(p.state.permissions, 'Full access');
  for (const permessi of ['On request', 'Workspace write']) {
    const q = pagina(); q.passaASessione('a'); q.allineaPilloleAlGiroVivo({ modello: 'y/altro', permessi });
    await q.arriva(riga());
    assert.deepEqual([q.state.permissions, q.state.model, q.state.effort], [permessi, 'y/altro', 'high'], 'the rest still comes from the row');
  }
});

test('another conversation is open: the row of the first one writes nothing', async () => {
  const p = pagina(); p.passaASessione('a');
  p.passaASessione('b', null, 'Other', null, riga({ sessionId: 'b', nome: 'Other', permessi: 'On request' }));
  await p.arriva(riga(), riga({ sessionId: 'b', nome: 'Other', permessi: 'On request' }));
  assert.deepEqual([p.state.session, p.state.permissions], ['Other', 'On request']);
  /* also when it is opened while the choice of the first one is still on its way */
  const q = pagina(); q.passaASessione('a'); q.impostaPermesso('Full access'); await giri(); await q.arriva(riga());
  q.passaASessione('b', null, 'Other', null, riga({ sessionId: 'b', permessi: 'On request' }));
  q.richieste[0].rifiuta(new Error('refused')); await giri();
  assert.deepEqual([q.state.session, q.state.permissions], ['Other', 'On request']);
});

test('a name changed by hand while the list was read is not covered by the older row', async () => {
  for (const nome of [undefined, 'Name it was opened with']) {
    const p = pagina(); p.passaASessione('a', undefined, nome);
    const fatto = p.rinominaSessioneCorrente('Mine'); await giri(); p.richieste[0].risolvi({}); await fatto;
    await p.arriva(riga());
    assert.equal(p.state.session, 'Mine'); assert.equal(p.state.permissions, 'Read only', 'the permission still comes from the row');
  }
});

test('opening again the conversation on screen, with its row still unknown, does not bring the default permission back', async () => {
  const p = pagina(); p.passaASessione('a'); p.impostaPermesso('On request'); await giri();
  p.richieste[0].risolvi({ istantanea: istantanea() }); await giri();
  p.passaASessione('a'); await p.arriva(riga());
  assert.equal(p.state.permissions, 'On request');
});

test('the settings were known at the opening and only the name was missing: the row gives the name, not the settings', async () => {
  const p = pagina(); p.passaASessione('a', null, null, null, riga({ nome: null, permessi: 'On request' })); assert.notEqual(p.state.session, 'Saved name');
  await p.arriva(riga()); assert.deepEqual([p.state.session, p.state.permissions], ['Saved name', 'On request']);
});

test('a row that never comes invents nothing', async () => {
  const p = pagina(); p.passaASessione('a'); const prima = p.state.session; await p.arriva();
  assert.deepEqual([p.state.session, p.state.permissions], [prima, 'Workspace write']);
});
