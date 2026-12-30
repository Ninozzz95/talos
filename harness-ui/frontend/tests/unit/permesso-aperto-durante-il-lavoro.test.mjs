/* Riga 316, lotto N1e-E6b (owner 24/12/2026): un permesso aperto non ferma più TALOS. Il messaggio viene letto, la carta resta con il solo sì
   per una volta e il no; la risposta in ritardo è scritta per il modello e non si vede mai.
   Le carte sono quelle vere (`appendApprovalCard`, `appendCartaAutomazione`, `creaApprovazione`), sul DOM finto dei blocchi: i pezzi di
   `app.js` girano come sono scritti, e un nome che la prova non conosce la ferma invece di passare in silenzio. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clic, documento } from './aiuto-dom-blocchi.mjs';
import { ApiError, publicProblem } from '../../src/services/api-client.ts';
import { impostaLingua, linguaCorrenteDiT, t as testo } from '../../src/components/lingua.js';
import { normalizzaStatoCoda } from '../../src/components/coda-messaggi.js';
import { creaMessaggiInAttesa } from '../../src/components/messaggi-in-attesa.js';
import { creaApprovazione, segnaEsitoApprovazione } from '../../src/components/conversazione.js';
import { cartaModificabile, creaBloccoCartaAutomazione, eCartaAutomazione, testiCartaAutomazione } from '../../src/components/automazione-carta.js';
import { bloccoDegliArgomenti, notaDegliArgomentiTagliati } from '../../src/components/carta-dal-testo.js';
import { bloccoDelGruppo, gruppoDellaCarta, testoDelleRisposte } from '../../src/components/carta-gruppo.js';
import { testoDelCampo } from '../../src/components/testo-server.js';
import { EVENTI_DELLA_CORSA_OMESSI } from '../../src/components/trascrizione-corsa.js';
import * as carte from '../../src/components/carte-aperte-durante-il-lavoro.js';

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const NOTA = 'TALOS ha letto il tuo messaggio. Il permesso aspetta ancora: il sì vale una volta, solo per questa azione.';
const CONTINUA = 'Continua con il tuo messaggio';
const PER_IL_MODELLO = 'Risposta in ritardo <b>al permesso</b> p1: sì. Puoi eseguire quella azione una volta.';
const NEI_DUE_MODI = [['dal vivo', false], ['dalla storia', true]];

const Nodo = Object.getPrototypeOf(documento().body);
const nuovi = {
  nextElementSibling: { get() { const f = this.parentNode?.children ?? []; return f[f.indexOf(this) + 1] ?? null; } },
  parentElement: { get() { return this.parentNode; } },
  childElementCount: { get() { return this.children.length; } },
  after: { value(n) { const p = this.parentNode; if (n.parentNode) n.remove(); p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); n.parentNode = p; } },
  appendChild: { value(n) { this.append(n); return n; } },
  click: { value() { if (!this.disabled) clic(this); } },
  insertBefore: { value(n, prima) { if (prima) prima.before(n); else this.append(n); return n; } },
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
const MUTI = ['nellaChat', 'aggiornaTickGiro', 'markMotionEnter', 'scorriAllaBollaAppesa', 'renderizzaBrowser', 'aggiornaBarraApprovazioni', 'liberaConsensoDellaRichiesta',
  'aggiornaInspectorDaStato', 'nascondiAttesaRisposta', 'mostraAttesaRisposta', 'togliSeguiti', 'avvisoDellaTrifecta', 'bloccoDelTestoProposto',
  'eCartaFornitori', 'eCartaImpostazioni', 'mostraDialogoAgente', 'eDialogoAgente', 'bollaRigiocata', 'motivoRichiestaApprovazione', 'codiceAzioneApprovazione', 'vistaDelPermessoEsterno'];

/** L'inizio della riga di `app.js` che riceve «dopo questa richiesta TALOS ha fatto altro». */
const ALTRO_LAVORO = "if (evento.type === 'CUSTOM' && evento.name === 'talos.permesso-aperto')";

/** Una chat: riceve gli stessi eventi dal vivo o dalla storia. */
function chat(t, { rigiocata = false, lingua = 'it' } = {}) {
  const prima = linguaCorrenteDiT();
  impostaLingua(lingua);
  const d = documento();
  Object.assign(d, { querySelector: (selettore) => d.body.querySelector(selettore), querySelectorAll: (selettore) => d.body.querySelectorAll(selettore), setTimeout: (fai) => { fai(); } });
  const documentoDiPrima = globalThis.document;
  globalThis.document = d; // i componenti veri lo prendono da qui
  t.after(() => { impostaLingua(prima); globalThis.document = documentoDiPrima; });
  const colonna = d.createElement('main');
  const campo = d.createElement('textarea');
  d.body.append(colonna, campo);
  const c = { d, inviate: [], sempre: [], avvisi: [], menu: [], righeVive: [], annunci: [], rifiuto: null };
  const nuova = () => ({ id: 's1', codaMessaggi: [], domandePendenti: new Map(), approvazioniPendenti: new Map(), carteDelleFiglie: new Map(), messageElements: new Map(), toolCallNomi: new Map(), inRigiocata: rigiocata });
  const state = { realSession: nuova(), sessionSelection: { available: new Map() }, permessiPerAttrezzo: {} };
  c.state = state;
  const messaggiInAttesa = creaMessaggiInAttesa({ documento: d, colonna: () => colonna, annuncia: () => {}, fuocoDiRiserva: () => campo.focus() });
  const dentro = {
    ...Object.fromEntries(MUTI.map((nome) => [nome, () => null])),
    ...carte, normalizzaStatoCoda, state, messaggiInAttesa, creaApprovazione, segnaEsitoApprovazione, eCartaAutomazione, bloccoDelGruppo, gruppoDellaCarta, testoDelleRisposte,
    tr: testo, document: d, window: d, $: (selettore, radice = d.body) => radice.querySelector(selettore), CHIAVE_COORDINAZIONE: 'coordinazione',
    bloccoDegliArgomenti, notaDegliArgomentiTagliati, creaChiChiede: (chi) => { const n = d.createElement('span'); n.textContent = chi; return n; },
    descriviAzioneApprovazione: (azione) => ['TALOS vuole eseguire questa azione', testoDelCampo(azione?.percorsoDiRete, 'frase')].filter(Boolean).join(' '), nomeDiRipiegoAttrezzo: (x) => x, nomeUmanoAttrezzo: (x) => x, comeTitolo: (x) => x,
    textElement: (tag, classe, valore) => { const n = d.createElement(tag); n.className = classe; n.textContent = valore; return n; },
    iconaSvgAlbero: () => d.createElement('i'), montaCreaUtenteNellaCarta: async () => {}, apiGet: async () => ({}),
    CARTA_AUTOMAZIONI: { testi: testiCartaAutomazione, modificabile: cartaModificabile, blocco: creaBloccoCartaAutomazione, dato: 'cartaAutomazione' },
    creaMenuContestuale: () => { const n = d.createElement('div'); n.className = 'menu-finto'; d.body.append(n); return n; },
    apriMenuContestuale: (menu, { voci }) => { menu.hidden = false; c.menu = voci; },
    unisciSempreDallaCarta: async (_sessione, tipo) => { c.sempre.push(tipo); return true; },
    apiPost: async (rotta, dati) => { c.inviate.push(JSON.parse(JSON.stringify(dati))); if (c.rifiuto) throw c.rifiuto; return {}; },
    toast: (titolo, nota) => c.avvisi.push(`${titolo} | ${nota}`), runRealeAttivo: () => true, annunciaNellaRegioneViva: (detto) => c.annunci.push(detto),
    segnaElenco: () => {}, syncRunComposerState: () => {}, aggiornaElencoSessioniReali: () => {}, rigaDelComandoDopoLaCarta: (id) => c.righeVive.push(id),
    appendUserFollowUp: (scritto) => { const b = d.createElement('article'); b.className = 'talos-message--user'; b.textContent = scritto; colonna.append(b); return b; },
  };
  const tutto = new Proxy(dentro, {
    has: (nomi, nome) => typeof nome === 'string' && (Object.hasOwn(nomi, nome) || !(nome in globalThis)),
    get: (nomi, nome) => { if (nome === Symbol.unscopables) return undefined; if (!Object.hasOwn(nomi, nome)) throw new ReferenceError(`la prova non conosce ${String(nome)}`); return nomi[nome]; },
  });
  const codice = `with (tutto) { return (() => { let elencoDaRileggereDopoLaStoria = false; let catenaAggiornamentiSessione = Promise.resolve();
    const TIPI_STRUMENTO_DI_FUORI = new Set(['mcp_tool', 'plugin_tool', 'forge_tool']); const datiAutomazioni = [];
    ${pezzo('function appendApprovalCard(requestId, azione, figlia = null) {', '\n  /*\n   * Automazioni a due porte (owner 08/10/2026 notte')}
    ${pezzo('function appendCartaAutomazione(requestId, azione, adattatore = CARTA_AUTOMAZIONI) {', '\n  /*\n')}
    ${pezzo('function rispostaDaUnAltraFinestra(card, risolta = null) {', '\n  /*\n')}
    ${pezzo('function aspettaLaPersona() {', '\n  /** Chiede un aggiornamento')}
    ${pezzo('function cosaStaFacendo() {', '\n  /** Vero quando il fondo')}
    ${pezzo('function mostraRisultatoDelega(evento) {', '\n  /*\n   * ⭐ C3b')}
    ${pezzo('function applicaStatoCoda(valore','\n  function svuotaComposerDopoScelta')}
    function consegnato(evento) { ${corpo("case 'QueuedMessageDelivered': {\n        state.", "\n      }\n      case 'RunRedirectRequested'").replace(/^/u, 'state.')} }
    function risolto(evento) { ${corpo("case 'ApprovalResolved': {\n        /*", "\n      }\n      case 'McpElicitationRequested'").replace(/^/u, '/*')} }
    function partito(evento) { ${pezzo('const domandaDelGiro = typeof', '/* cura BG3 round 8')}${pezzo('if (giroDellaPersona) { state.realSession.ultimaDomanda', '\n')} return giroDellaPersona; }
    function altroLavoro(evento) { ${app.includes(ALTRO_LAVORO) ? pezzo(ALTRO_LAVORO, "if (evento.type === 'CUSTOM' && evento.name === 'talos.seguiti')") : ''} }
    return { appendApprovalCard, aspettaLaPersona, cosaStaFacendo, mostraRisultatoDelega, applicaStatoCoda, consegnato, risolto, partito, altroLavoro }; })(); }`;
  const a = new Function('tutto', codice)(tutto);
  c.arriva = (...eventi) => {
    for (const e of JSON.parse(JSON.stringify(eventi))) {
      if (e.name === 'talos.permesso-aperto') a.altroLavoro(e);
      else if (e.type === 'ApprovalRequested') { const carta = a.appendApprovalCard(e.requestId, e.azione, e.figlia); colonna.append(carta); state.realSession.approvazioniPendenti.set(e.requestId, carta); }
      else if (e.type === 'UserQuestionRequested') { const carta = d.createElement('section'); colonna.append(carta); state.realSession.domandePendenti.set(e.requestId, carta); }
      else if (e.type === 'ApprovalResolved') a.risolto(e);
      else if (e.type === 'QueuedMessageDelivered') a.consegnato(e);
      else if (e.type === 'RunStarted') { c.dellaPersona = a.partito(e); a.mostraRisultatoDelega({ ...e.input }); }
      else a.applicaStatoCoda(e.value);
    }
    return c;
  };
  c.apriUnaltraChat = () => { state.realSession = nuova(); colonna.replaceChildren(); return c; };
  c.carta = (id = 'p1') => colonna.querySelector(`.real-approval-card[data-request-id="${id}"]`);
  c.pulsanti = (id) => c.carta(id).querySelectorAll('button').map((b) => b.textContent);
  c.preme = async (quale, id) => { c.carta(id).querySelector(quale).click(); for (let i = 0; i < 6; i += 1) await new Promise((r) => { setImmediate(r); }); return c; };
  c.note = () => colonna.querySelectorAll('.talos-question-card__nota').map((n) => n.textContent);
  c.riga = () => (state.realSession.approvazioniPendenti.size > 0 && c.ferma() ? 'aspetta il permesso' : a.cosaStaFacendo().cosa);
  c.ferma = () => carte.aspettaUnaDomanda(state.realSession.approvazioniPendenti);
  c.bolle = () => colonna.querySelectorAll('.talos-message--user').map((n) => n.textContent);
  c.tutto = () => d.body.textContent;
  return c;
}

const SI = '[data-approva-una-volta]';
const NO = '[data-nega]';
const permesso = (requestId = 'p1', azione = { tipo: 'shell', comando: 'npm test' }) => ({ type: 'ApprovalRequested', requestId, azione });
const domanda = (requestId) => ({ type: 'UserQuestionRequested', requestId });
const letto = (codaId, aperte, scritto = 'usa la strada nuova') => ({ type: 'QueuedMessageDelivered', codaId, testo: scritto, timestamp: new Date(2026, 11, 24, 9, 5).getTime(),
  carteAperte: aperte.map(([requestId, tipo = 'permesso']) => ({ requestId, tipo })) });
const deciso = (requestId = 'p1', altro = {}) => ({ type: 'ApprovalResolved', requestId, approvato: true, ...altro });
const tardiva = (requestId = 'p1') => ({ type: 'QueuedMessageDelivered', codaId: requestId, origine: 'risposta-permesso', requestId, testo: PER_IL_MODELLO, timestamp: 1 });
const coda = (voci) => ({ type: 'CUSTOM', name: 'talos.coda', value: { voci, inPausa: false } });
const rifiuto = (code) => new ApiError(publicProblem({ code, message: 'testo del nucleo' }), 409);
const una = () => testo('chat.approval.allowOnce');
const no = () => testo('chat.approval.deny');
const DI_FUORI = { tipo: 'mcp_tool', nome: 'mcp__github__crea', attrezzo: 'crea', server: 'github' };
const GRUPPO = { ...DI_FUORI, gruppo: { totale: 2, chiamate: [{ toolCallId: 't1', argomenti: { a: 1 } }, { toolCallId: 't2', argomenti: { a: 2 } }] } };
const RETE = { tipo: 'leggi', toolCallId: 't1', percorso: 'nota.txt', percorsoDiRete: { ospite: 'nas1', frase: 'The session folder is on a network computer (nas1).',
  fraseChiave: 'server.approval.network.sessionFolder', fraseParams: { ospite: 'nas1' }, via: 'cartella', ambito: 'sessione' } };
const RICERCA = { tipo: 'research_start', fraseChiave: 'ricerca', question: 'Quale memoria?' };

/* -------------------------------------------------- 1. la carta che resta */

for (const [come, rigiocata] of NEI_DUE_MODI) {
  test(`PERMESSO-01 ${come}: TALOS legge il messaggio, la carta resta con la nota e con le sole due risposte; chiusa, la nota sparisce`, async (t) => {
    const c = chat(t, { rigiocata }).arriva(permesso());
    const [si, nega] = [c.carta().querySelector(SI).textContent, c.carta().querySelector(NO).textContent];
    assert.equal(c.carta().querySelectorAll('.talos-approval__foot button').length, 3);
    assert.equal(c.ferma(), true);
    assert.deepEqual(c.note(), []);
    c.arriva(letto('a', [['p1']]));
    assert.deepEqual(c.note(), [NOTA]);
    assert.equal(c.carta().children.at(-1).textContent, NOTA, 'la nota sta in fondo alla carta, sotto i pulsanti');
    assert.equal(c.riga(), CONTINUA);
    assert.deepEqual(c.carta().querySelectorAll('.talos-approval__foot button').map((b) => b.textContent).sort(), [si, nega].sort());
    assert.equal(c.carta().querySelector(SI).disabled || c.carta().querySelector(NO).disabled, false);
    c.arriva(letto('b', [['p1']], 'ancora uno'));
    assert.deepEqual(c.note(), [NOTA], 'una volta sola');
    c.arriva(deciso('p1', { tardiva: true }));
    assert.deepEqual(c.note(), []);
    assert.equal(c.carta().querySelectorAll('button').length, 0);
    assert.ok(c.carta().querySelector('.talos-approval__esito'));
    assert.notEqual(c.riga(), CONTINUA);
  });

  test(`PERMESSO-02 ${come}: il testo scritto per il modello non si vede, non è una bolla, non è della persona e non resta in coda`, (t) => {
    const c = chat(t, { rigiocata }).arriva(permesso(), letto('a', [['p1']]), deciso('p1', { tardiva: true }));
    const bolle = c.bolle();
    c.arriva(coda([{ id: 'p1', testo: PER_IL_MODELLO, origine: 'risposta-permesso', requestId: 'p1' }]), tardiva());
    c.arriva({ type: 'RunStarted', input: { consegna: PER_IL_MODELLO, origine: 'risposta-permesso', requestId: 'p1' } });
    assert.equal(c.dellaPersona, false);
    assert.deepEqual(c.bolle(), bolle);
    assert.ok(!c.tutto().includes('Risposta in ritardo'));
    assert.deepEqual(c.state.realSession.codaMessaggi, []);
  });

  test(`PERMESSO-03 ${come}: la carta decade da sé (Stop, cambio di cartella) e nessuno ha risposto da un'altra finestra`, (t) => {
    const c = chat(t, { rigiocata }).arriva(permesso(), letto('a', [['p1']]), deciso('p1', { approvato: false }));
    assert.deepEqual(c.note(), []);
    assert.equal(c.carta().querySelectorAll('button').length, 0);
    const altra = chat(t).arriva(permesso(), deciso('p1', { approvato: false }));
    assert.notEqual(altra.carta().querySelector('.talos-approval__esito').textContent, c.carta().querySelector('.talos-approval__esito').textContent, 'una carta normale chiusa altrove lo dice ancora');
  });

  test(`PERMESSO-05 ${come}: decaduta senza una risposta la carta dice «Richiesta di permesso scaduta»; un no vero e lo Stop restano com'erano`, (t) => {
    const esito = (lingua, ...eventi) => chat(t, { rigiocata, lingua }).arriva(permesso(), ...eventi).carta().querySelector('.talos-approval__esito');
    const superata = letto('a', [['p1']]);
    for (const [lingua, scaduta] of [['it', 'Richiesta di permesso scaduta'], ['en', 'Permission request expired']]) {
      const riga = esito(lingua, superata, deciso('p1', { approvato: false }));
      assert.equal(riga.textContent, scaduta);
      assert.ok(riga.className.includes('--neutro'));
      assert.ok(esito(lingua, superata, deciso('p1', { approvato: false, tardiva: true })).textContent.startsWith(testo('chat.approval.youSaidNo')), 'il no in ritardo è un no');
      assert.ok(esito(lingua, deciso('p1', { approvato: false })).textContent.startsWith(testo('chat.approval.youSaidNo')), 'senza un segno la pagina non indovina');
      assert.equal(esito(lingua, superata, deciso('p1', { approvato: false, motivo: 'fermato' })).textContent, testo('chat.approval.stopped'));
      assert.equal(esito(lingua, superata, deciso('p1', { ambito: 'volta', tardiva: true })).textContent.includes(scaduta), false);
    }
  });

  test(`PERMESSO-04 ${come}: una domanda e un permesso aperti insieme, poi due permessi: la riga aspetta finché una carta non è superata`, (t) => {
    const c = chat(t, { rigiocata }).arriva(domanda('d1'), permesso('p1'));
    c.arriva(letto('a', [['d1', 'domanda'], ['p1']]));
    assert.deepEqual(c.note(), ['TALOS ha letto il tuo messaggio. Puoi ancora rispondere alla domanda.', NOTA]);
    assert.equal(c.riga(), CONTINUA);
    c.arriva(permesso('p2', DI_FUORI));
    assert.equal(c.ferma(), true, 'la carta nuova ferma TALOS');
    assert.notEqual(c.riga(), CONTINUA);
    assert.ok(c.carta('p2').querySelector('.talos-approval__piu'), 'la carta nuova ha tutte le scelte');
    c.arriva(letto('b', [['d1', 'domanda'], ['p1'], ['p2']], 'ancora'));
    assert.equal(c.note().length, 3);
    assert.equal(c.riga(), CONTINUA);
    c.arriva(deciso('p1', { tardiva: true }));
    assert.equal(c.note().length, 2);
    assert.ok(c.carta('p2').querySelector(SI));
  });
}

test('PERMESSO-05: due permessi, solo uno superato; un id di domanda o un tipo che non conosce non toccano niente', (t) => {
  const c = chat(t).arriva(permesso('p1'), permesso('p2'), domanda('d1'));
  c.arriva(letto('a', [['d1', 'permesso'], ['p1', 'domanda'], ['p2', 'piano'], ['nessuno']]));
  assert.deepEqual(c.note(), []);
  assert.equal(c.carta('p1').querySelectorAll('.talos-approval__foot button').length, 3);
  c.arriva(letto('b', [['p1']]));
  assert.equal(c.carta('p1').querySelectorAll('.talos-approval__foot button').length, 2);
  assert.equal(c.carta('p2').querySelectorAll('.talos-approval__foot button').length, 3);
  assert.equal(c.ferma(), true);
});

test('PERMESSO-06: cambiata chat e tornati, la storia rifà la carta con la nota e le due risposte', (t) => {
  const c = chat(t).arriva(permesso(), letto('a', [['p1']]));
  c.apriUnaltraChat().arriva(letto('z', [['p1']], 'di un altra chat'));
  assert.deepEqual(c.note(), []);
  assert.notEqual(c.riga(), CONTINUA);
  c.apriUnaltraChat().state.realSession.inRigiocata = true;
  c.arriva(permesso(), letto('a', [['p1']]));
  assert.deepEqual(c.note(), [NOTA]);
  assert.equal(c.carta().querySelectorAll('.talos-approval__foot button').length, 2);
});

test('PERMESSO-07: in inglese la nota è quella inglese', (t) => {
  const c = chat(t, { lingua: 'en' }).arriva(permesso(), letto('a', [['p1']]));
  assert.deepEqual(c.note(), ['TALOS read your message. The permission is still waiting: your yes counts once, for this action only.']);
});

/* ------------------------------------------------ 2. le sole due risposte */

const LARGHE = [
  ['un comando', { tipo: 'shell', comando: 'npm test' }, 'chat.approval.forSession'],
  ['un segreto', { tipo: 'leggi', percorso: 'C:/x/.env', segreto: { percorso: 'C:/x/.env' } }, 'app.approval.allowSecretSession'],
  ['una cartella fuori dal progetto', { tipo: 'scrivi', percorso: 'C:/y/a.txt', fuoriDalProgetto: { verificato: true, chiave: 'C:/y' } }, 'app.approval.allowFolderSession'],
  ['root in WSL', { tipo: 'shell', comando: 'ls', wslRoot: { distro: 'Ubuntu' } }, 'app.approval.allowThisChat'],
  ['uno strumento di fuori', DI_FUORI, 'chat.approval.forThisToolSession'],
];
for (const [nome, azione, larga] of LARGHE) {
  test(`SCELTE-01 ${nome}: superata, restano il sì e il no coi loro testi, e partono senza ambito`, async (t) => {
    const c = chat(t).arriva(permesso('p1', azione), permesso('p2', azione));
    if (testo(larga) !== larga) assert.ok(c.pulsanti('p1').includes(testo(larga)), `la carta normale offre «${testo(larga)}»`);
    const [si, nega] = [c.carta().querySelector(SI), c.carta().querySelector(NO)].map((b) => b.textContent);
    c.arriva(letto('a', [['p1'], ['p2']]));
    assert.deepEqual(c.pulsanti('p1').sort(), [si, nega].sort());
    const piede = c.carta().querySelector('.talos-approval__foot-note');
    if (piede) assert.equal(piede.textContent, testo('app.approval.appliesOnce'));
    await c.preme(SI, 'p1');
    await c.preme(NO, 'p2');
    /* il sì di root in WSL dice da sempre «volta»: per il nucleo è lo stesso di nessun ambito */
    assert.deepEqual(c.inviate, [{ requestId: 'p1', approvato: true, ...(azione.wslRoot && { ambito: 'volta' }) }, { requestId: 'p2', approvato: false }]);
    assert.deepEqual(c.sempre, []);
  });
}

test('SCELTE-02: il menu «altre risposte» aperto si chiude, e la sua voce scelta in quell istante non parte più larga', async (t) => {
  const c = chat(t).arriva(permesso('p1', DI_FUORI));
  await c.preme('.talos-approval__piu');
  assert.equal(c.menu.length, 1);
  const menu = c.d.body.querySelector('.menu-finto');
  assert.equal(menu.hidden, false);
  c.arriva(letto('a', [['p1']]));
  assert.equal(menu.hidden, true);
  assert.equal(c.carta().querySelector('.talos-approval__piu'), null);
  c.menu[0][1]();
  await new Promise((r) => { setImmediate(r); });
  assert.deepEqual(c.inviate, [{ requestId: 'p1', approvato: false }]);
});

test('SCELTE-03: il fuoco su una scelta tolta passa al no, non si perde', (t) => {
  const c = chat(t).arriva(permesso());
  const larga = c.carta().querySelectorAll('.talos-approval__foot button').find((b) => b.dataset.nega === undefined && b.dataset.approvaUnaVolta === undefined);
  larga.focus();
  c.d.activeElement = larga;
  let preso = 0;
  c.carta().querySelector(NO).focus = () => { preso += 1; };
  c.arriva(letto('a', [['p1']]));
  assert.equal(preso, 1);
});

test('SCELTE-04: la domanda della ricerca torna quella chiesta e non si modifica più, nemmeno dopo un rifiuto', async (t) => {
  const c = chat(t).arriva(permesso('p1', RICERCA));
  const campo = c.carta().querySelector('textarea');
  campo.value = 'Un altra domanda';
  c.arriva(letto('a', [['p1']]));
  assert.equal(campo.value, 'Quale memoria?');
  assert.equal(campo.readOnly, true);
  campo.value = 'Forzata';
  c.rifiuto = rifiuto('APPROVAL_ANSWER_FORBIDDEN');
  await c.preme(SI);
  assert.deepEqual(c.inviate, [{ requestId: 'p1', approvato: true }]);
  assert.equal(campo.readOnly, true);
  assert.equal(c.carta().querySelector(SI).disabled, false);
});

test('SCELTE-05: la carta di un automazione perde «Modifica» e la nota che ne parlava', async (t) => {
  const azione = { tipo: 'automation_create', bozza: { nome: 'Ogni mattina', consegna: 'Controlla', pianificazione: { tipo: 'giornaliera', ora: '08:00' } } };
  const c = chat(t).arriva(permesso('p1', azione));
  assert.ok(c.carta().querySelector('[data-modifica-automazione]'));
  c.arriva(letto('a', [['p1']]));
  assert.equal(c.carta().querySelector('[data-modifica-automazione]'), null);
  assert.ok(!c.carta().textContent.includes(testo('sezioni.automations.v2.card.editNote')));
  assert.deepEqual(c.note(), [NOTA]);
  await c.preme(SI);
  assert.deepEqual(c.inviate, [{ requestId: 'p1', approvato: true }]);
});

test('SCELTE-06: più chiamate, e non si sa quale ha aperto la carta: il sì non se lo inventa, resta il no, senza la nota che lo promette', async (t) => {
  for (const azione of [GRUPPO, { ...GRUPPO, toolCallId: 't9' }]) {
    const c = chat(t).arriva(permesso('p1', azione));
    const nega = c.carta().querySelector(NO).textContent;
    c.arriva(letto('a', [['p1']]));
    assert.deepEqual(c.pulsanti(), [nega]);
    assert.deepEqual(c.note(), []);
    assert.equal(c.carta().querySelectorAll('[data-chiamata]').length, 2);
    assert.equal(c.riga(), CONTINUA);
    await c.preme(NO);
    assert.deepEqual(c.inviate, [{ requestId: 'p1', approvato: false }]);
  }
});

const piede = (c) => c.carta().querySelector('.talos-approval__foot-note').textContent;
/** La carta della sola chiamata t2, com'è quando nessun gruppo la accompagna. */
const DA_SOLA = { ...DI_FUORI, toolCallId: 't2', argomenti: { repo: 'due' } };
const DI_DUE = { ...DA_SOLA, gruppo: { totale: 9, nonMostrate: 2, chiamate: ['uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette'].map((repo, i) => ({ toolCallId: `t${i + 1}`, argomenti: { repo } })) } };

for (const [come, rigiocata] of NEI_DUE_MODI) {
  test(`SCELTE-08 ${come}: la cartella di rete «per la sessione», superata, tiene il sì per una volta e non parla più della sessione`, async (t) => {
    for (const [lingua, frase, elenco] of [
      ['it', 'Vuole leggere un file su un computer di rete (nas1)', 'Vuole vedere i file di una cartella su un computer di rete (nas1)'],
      ['en', 'It wants to read a file on a network computer (nas1)', 'It wants to see the files of a folder on a network computer (nas1)'],
    ]) {
      for (const [quale, approvato] of [[SI, true], [NO, false]]) {
        const c = chat(t, { rigiocata, lingua }).arriva(permesso('p1', RETE));
        assert.deepEqual(c.pulsanti(), [testo('app.approval.allowSession'), no()]);
        assert.ok(c.carta().textContent.includes(testo('server.approval.network.sessionFolder', { ospite: 'nas1' })));
        c.arriva(letto('a', [['p1']]));
        assert.deepEqual(c.pulsanti(), [una(), no()]);
        assert.equal(piede(c), testo('app.approval.appliesOnce'));
        assert.deepEqual(c.note(), [testo('attesa.card.permissionNote')]);
        assert.ok(c.carta().textContent.includes(frase), c.carta().textContent);
        assert.ok(!c.carta().textContent.includes(testo('server.approval.network.sessionFolder', { ospite: 'nas1' })));
        await c.preme(quale);
        assert.deepEqual(c.inviate, [{ requestId: 'p1', approvato }]);
      }
      const c = chat(t, { rigiocata, lingua }).arriva(permesso('p1', { ...RETE, tipo: 'elenca' }), letto('a', [['p1']]));
      assert.ok(c.carta().textContent.includes(elenco), c.carta().textContent);
    }
  });

  test(`SCELTE-09 ${come}: la carta di più chiamate, superata, diventa quella della sola chiamata che l ha aperta, senza ambito`, async (t) => {
    for (const lingua of ['it', 'en']) {
      for (const [quale, approvato] of [[SI, true], [NO, false]]) {
        const c = chat(t, { rigiocata, lingua }).arriva(permesso('p1', DI_DUE));
        assert.ok(c.carta().querySelector('.talos-approval__conteggio'));
        c.arriva(letto('a', [['p1']]));
        assert.deepEqual(c.pulsanti(), [una(), no()]);
        assert.equal(piede(c), testo('app.approval.appliesOnce'));
        assert.deepEqual(c.note(), [testo('attesa.card.permissionNote')]);
        const sola = chat(t, { rigiocata, lingua }).arriva(permesso('p1', DA_SOLA), letto('a', [['p1']]));
        assert.equal(c.carta().textContent, sola.carta().textContent);
        assert.deepEqual(c.carta().querySelectorAll('.talos-kv__v').map((n) => n.textContent), ['due']);
        assert.equal(c.carta().dataset.gruppoChiamate, undefined);
        await c.preme(quale);
        assert.deepEqual(c.inviate, [{ requestId: 'p1', approvato }]);
      }
    }
  });

  test(`SCELTE-10 ${come}: la carta di un agente si riduce come le altre, e la risposta dice chi l ha data`, async (t) => {
    for (const azione of [RETE, DI_DUE]) {
      const c = chat(t, { rigiocata }).arriva({ ...permesso('p1', azione), figlia: { sessionId: 'f1', chi: 'Agente' } }, letto('a', [['p1']]));
      assert.deepEqual(c.pulsanti(), [una(), no()]);
      assert.deepEqual(c.note(), [NOTA]);
      await c.preme(SI);
      assert.deepEqual(c.inviate, [{ requestId: 'p1', approvato: true, rispostoDa: 's1' }]);
    }
  });
}

test('SCELTE-11: il fuoco su «Mostra tutte» passa al no quando le righe delle altre chiamate se ne vanno', (t) => {
  const c = chat(t).arriva(permesso('p1', DI_DUE));
  c.carta().querySelector('.talos-approval__mostra-tutto').focus();
  c.arriva(letto('a', [['p1']]));
  assert.ok(c.d.activeElement === c.carta().querySelector(NO));
});

test('SCELTE-12: il sì di una carta superata arriva ma la conferma si perde: la carta sa che la risposta è partita da qui', async (t) => {
  const c = chat(t).arriva(permesso('p1', DI_DUE), letto('a', [['p1']]));
  c.rifiuto = new TypeError('Failed to fetch');
  await c.preme(SI);
  assert.equal(c.carta()._rispostaDataQui({ approvato: true }), true);
  assert.equal(c.carta()._rispostaDataQui({ approvato: false }), false);
});

test('SCELTE-07: una carta NON rimandata offre ancora tutto, e ciò che parte è quello di sempre', async (t) => {
  const c = chat(t).arriva(permesso('p1'), permesso('p2', DI_FUORI), permesso('p3', GRUPPO), permesso('p4', RICERCA));
  const larga = (id) => c.carta(id).querySelectorAll('.talos-approval__foot button').find((b) => b.dataset.nega === undefined && b.dataset.approvaUnaVolta === undefined && !b.classList.contains('talos-approval__piu'));
  larga('p1').click();
  await c.preme(SI, 'p3');
  larga('p2').click();
  c.carta('p4').querySelector('textarea').value = 'Un altra domanda';
  await c.preme(SI, 'p4');
  assert.deepEqual(c.sempre, ['shell']);
  const per = Object.fromEntries(c.inviate.map((x) => [x.requestId, x]));
  assert.deepEqual(per.p1, { requestId: 'p1', approvato: true });
  assert.deepEqual(per.p2, { requestId: 'p2', approvato: true, ambito: 'strumento' });
  assert.equal(per.p3.approvato, true);
  assert.equal(per.p4.domandaModificata, 'Un altra domanda');
  const altra = chat(t).arriva(permesso('p3', GRUPPO));
  await altra.preme(NO, 'p3');
  assert.deepEqual(altra.inviate, [{ requestId: 'p3', approvato: false, ambito: 'risposta' }]);
  c.state.realSession.toolCallNomi.set('t1', { richiestaConsenso: 'p1' });
  c.arriva(deciso('p1'));
  assert.deepEqual(c.righeVive, ['t1'], 'un sì normale fa partire quella chiamata');
});

/* ------------------------------------------- 3. il testo per il modello */

test('MODELLO-01: la trascrizione esportata non porta il testo scritto per il modello', () => {
  const descriviTask = new Function('tr', 'blocco', 'eRispostaTardiva', `${pezzo('const descriviTask = (input) => {', "\n    righe.push(tr('app.transcript.heading')")}; return descriviTask;`)((k) => k, String, carte.eRispostaTardiva);
  assert.equal(descriviTask({ consegna: PER_IL_MODELLO, origine: 'risposta-permesso' }), '');
  assert.equal(descriviTask({ consegna: 'Controlla i test' }), 'Controlla i test');
  const esporta = new Function('evento', 'righe', 'tr', 'eRispostaTardiva', corpo("case 'QueuedMessageDelivered': {\n          if", "\n        }\n        case 'ApprovalRequested'").replace(/^/u, 'if'));
  const righe = [];
  esporta(tardiva(), righe, (k) => k, carte.eRispostaTardiva);
  assert.deepEqual(righe, []);
  esporta({ testo: 'ciao' }, righe, (k) => k, carte.eRispostaTardiva);
  assert.ok(righe.includes('ciao'));
});

test('MODELLO-02: l origine si confronta in un posto solo', () => {
  assert.equal(/'risposta-(?:domanda|permesso|piano)'/u.test(app), false);
});

test('MODELLO-03: un sì in ritardo non riaccende la riga del comando di prima', (t) => {
  const c = chat(t).arriva(permesso(), letto('a', [['p1']]));
  c.state.realSession.toolCallNomi.set('t1', { richiestaConsenso: 'p1' });
  c.arriva(deciso('p1', { tardiva: true }));
  assert.deepEqual(c.righeVive, []);
});

/* ------------------------------------------------ 4. la risposta rifiutata */

test('RIFIUTO-01: rifiutata, la carta torna rispondibile con le sole due risposte; scaduta, la chiude il suo evento', async (t) => {
  const c = chat(t).arriva(permesso(), letto('a', [['p1']]));
  c.rifiuto = rifiuto('APPROVAL_ANSWER_FORBIDDEN');
  await c.preme(SI);
  assert.equal(c.avvisi.length, 1);
  assert.ok(c.avvisi[0].startsWith(testo('app.approval.responseFailed')));
  assert.deepEqual([c.carta().querySelector(SI).disabled, c.carta().querySelector(NO).disabled], [false, false]);
  assert.equal(c.pulsanti().length, 2);
  assert.deepEqual(c.note(), [NOTA]);
  c.rifiuto = rifiuto('APPROVAL_NOT_PENDING');
  await c.preme(NO);
  c.arriva(deciso('p1', { approvato: false }));
  assert.equal(c.pulsanti().length, 0);
  assert.deepEqual(c.note(), []);
});

test('RIFIUTO-02: un sì partito un attimo prima della lettura e rifiutato lascia la carta ridotta', async (t) => {
  const c = chat(t).arriva(permesso('p1', RICERCA));
  c.rifiuto = rifiuto('APPROVAL_NOT_PENDING');
  c.carta().querySelector(SI).click();
  c.arriva(letto('a', [['p1']]));
  assert.equal(c.carta().querySelector(SI).disabled, true, 'la risposta è ancora in volo');
  for (let i = 0; i < 6; i += 1) await new Promise((r) => { setImmediate(r); });
  assert.equal(c.carta().querySelector(SI).disabled, false);
  assert.equal(c.carta().querySelector('textarea').readOnly, true);
  assert.deepEqual(c.pulsanti().sort(), [testo('app.approval.researchStart'), testo('app.approval.researchCancel')].sort());
});

/* ----------------------------- 5. il permesso, e intanto TALOS ha lavorato */

const ALTRO = 'Dopo questa richiesta TALOS ha continuato a lavorare: i file possono essere cambiati.';
const intanto = (requestId = 'p1', valore = { altroLavoro: true }) => ({ type: 'CUSTOM', name: 'talos.permesso-aperto', value: { requestId, ...valore } });
const AUTOMAZIONE = { tipo: 'automation_create', bozza: { nome: 'Ogni mattina', consegna: 'Controlla', pianificazione: { tipo: 'giornaliera', ora: '08:00' } } };

for (const [come, rigiocata] of NEI_DUE_MODI) {
  test(`ALTRO-01 ${come}: la seconda nota, una volta sola e sotto la prima; se ne va con la carta; la dice la regione viva solo dal vivo`, (t) => {
    const c = chat(t, { rigiocata }).arriva(permesso(), letto('a', [['p1']]), intanto(), intanto());
    assert.deepEqual(c.note(), [NOTA, ALTRO]);
    assert.equal(c.carta().children.at(-1).textContent, ALTRO);
    assert.deepEqual(c.annunci, rigiocata ? [] : [ALTRO]);
    c.arriva(deciso('p1', { tardiva: true }));
    assert.deepEqual(c.note(), []);
    c.arriva(intanto());
    assert.deepEqual(c.note(), [], 'una carta chiusa non prende niente');
  });

  test(`ALTRO-02 ${come}: arrivata prima dell'altra nota resta l'ultima; una carta sconosciuta o un valore diverso non toccano niente`, (t) => {
    const c = chat(t, { rigiocata }).arriva(permesso(), permesso('p2'));
    c.arriva(intanto('p9'), intanto('p1', { altroLavoro: false }), intanto('p1', { altroLavoro: 'true' }), { type: 'CUSTOM', name: 'talos.permesso-aperto' });
    assert.deepEqual(c.note(), []);
    c.arriva(intanto(), letto('a', [['p1']]));
    assert.deepEqual(c.note(), [NOTA, ALTRO]);
    assert.equal(c.carta('p2').querySelectorAll('.talos-question-card__nota').length, 0, 'solo la sua carta');
  });
}

test('ALTRO-03: parole in inglese; nella trascrizione la corsa la conta e non la scrive', (t) => {
  const c = chat(t, { lingua: 'en' }).arriva(permesso(), intanto());
  assert.deepEqual(c.note(), ['TALOS kept working after this request: files may have changed.']);
  assert.ok(EVENTI_DELLA_CORSA_OMESSI.includes('talos.permesso-aperto'));
});

test('ALTRO-04: con la nota a schermo il sì dice «vista»; senza nota il campo non c\'è; un no non lo manda mai', async (t) => {
  for (const azione of [undefined, AUTOMAZIONE, DI_DUE]) {
    for (const superata of [false, true]) {
      for (const [quale, conNota] of [[SI, true], [SI, false], [NO, true], [NO, false]]) {
        const c = chat(t).arriva(permesso('p1', azione), ...(superata ? [letto('a', [['p1']])] : []), ...(conNota ? [intanto()] : []));
        await c.preme(quale);
        assert.equal(c.inviate.length, 1);
        assert.equal(c.inviate[0].approvato, quale === SI);
        const detto = `${azione?.tipo ?? 'shell'}, superata ${superata}, ${quale}, nota ${conNota}`;
        if (quale === SI && conNota) assert.equal(c.inviate[0].altroLavoroVisto, true, detto);
        else assert.equal('altroLavoroVisto' in c.inviate[0], false, detto);
      }
    }
  }
});

for (const [nome, azione] of [['permesso', undefined], ['automazione', AUTOMAZIONE]]) {
  test(`ALTRO-05 ${nome}: il server rifiuta il sì perché intanto è cambiato qualcosa: la carta resta coi suoi tasti, compare la nota e nessun avviso; il clic dopo conferma`, async (t) => {
    const c = chat(t).arriva(permesso('p1', azione), letto('a', [['p1']]));
    const tasti = c.pulsanti();
    c.rifiuto = rifiuto('APPROVAL_WORLD_CHANGED');
    await c.preme(SI);
    assert.equal('altroLavoroVisto' in c.inviate[0], false);
    assert.deepEqual(c.note(), [NOTA, ALTRO]);
    assert.deepEqual(c.annunci, [ALTRO]);
    assert.deepEqual(c.avvisi, []);
    assert.deepEqual(c.pulsanti(), tasti);
    assert.deepEqual([c.carta().querySelector(SI).disabled, c.carta().querySelector(NO).disabled], [false, false]);
    c.rifiuto = null;
    await c.preme(SI);
    assert.equal(c.inviate[1].altroLavoroVisto, true);
    assert.deepEqual(c.avvisi, []);
  });

  test(`ALTRO-06 ${nome}: rifiutato anche il sì che la nota l'aveva vista, si dice con l'avviso di sempre; un altro rifiuto non mette la nota`, async (t) => {
    const c = chat(t).arriva(permesso('p1', azione), intanto());
    c.rifiuto = rifiuto('APPROVAL_WORLD_CHANGED');
    await c.preme(SI);
    assert.equal(c.avvisi.length, 1);
    assert.deepEqual(c.note(), [ALTRO]);
    const altra = chat(t).arriva(permesso('p1', azione));
    altra.rifiuto = rifiuto('APPROVAL_ANSWER_FORBIDDEN');
    await altra.preme(SI);
    assert.equal(altra.avvisi.length, 1);
    assert.deepEqual(altra.note(), []);
  });
}

/* ----------------------------- 6. la seconda richiesta (S5) */

const DI_NUOVO = 'Te lo chiedo di nuovo: dopo la prima richiesta TALOS ha continuato a lavorare e i file possono essere cambiati.';
const rifatta = (requestId = 'p1', valore = { richiestoDiNuovo: true }) => intanto(requestId, valore);

for (const [come, rigiocata] of NEI_DUE_MODI) {
  test(`DI-NUOVO-01 ${come}: la frase una volta sola, solo sulla sua carta; se ne va con la carta; la regione viva la dice solo dal vivo`, (t) => {
    const c = chat(t, { rigiocata }).arriva(permesso(), permesso('p2'), rifatta(), rifatta());
    assert.deepEqual(c.note(), [DI_NUOVO]);
    assert.equal(c.carta('p2').querySelectorAll('.talos-question-card__nota').length, 0, 'solo la sua carta');
    assert.deepEqual(c.annunci, rigiocata ? [] : [DI_NUOVO]);
    c.arriva(deciso());
    assert.deepEqual(c.note(), []);
    c.arriva(rifatta());
    assert.deepEqual(c.note(), [], 'una carta chiusa non prende niente');
    assert.deepEqual(c.annunci, rigiocata ? [] : [DI_NUOVO]);
  });

  test(`DI-NUOVO-02 ${come}: un valore diverso da vero, un id mancante o sconosciuto non toccano niente`, (t) => {
    const c = chat(t, { rigiocata }).arriva(permesso());
    for (const valore of [false, 'true', 1, null, {}]) c.arriva(rifatta('p1', { richiestoDiNuovo: valore }));
    c.arriva(rifatta('p9'), rifatta(undefined, { requestId: null, richiestoDiNuovo: true }), { type: 'CUSTOM', name: 'talos.permesso-aperto', value: { richiestoDiNuovo: true } });
    assert.deepEqual(c.note(), []);
    assert.deepEqual(c.annunci, []);
  });

  test(`DI-NUOVO-03 ${come}: con l'altra nota si leggono tutte e due, questa per prima, in qualunque ordine arrivino`, (t) => {
    for (const eventi of [[rifatta(), intanto()], [intanto(), rifatta()], [rifatta('p1', { richiestoDiNuovo: true, altroLavoro: true })]]) {
      assert.deepEqual(chat(t, { rigiocata }).arriva(permesso(), ...eventi).note(), [DI_NUOVO, ALTRO]);
    }
    assert.deepEqual(chat(t, { rigiocata }).arriva(permesso(), rifatta(), letto('a', [['p1']]), intanto()).note(), [DI_NUOVO, NOTA, ALTRO]);
  });
}

test('DI-NUOVO-04: in inglese la frase è quella inglese', (t) => {
  assert.deepEqual(chat(t, { lingua: 'en' }).arriva(permesso(), rifatta()).note(), ['Asking again: TALOS kept working after the first request, so files may have changed.']);
});

test('DI-NUOVO-05: da sola non toglie scelte e non manda «vista»; con l\'altra nota il sì la manda', async (t) => {
  for (const azione of [undefined, AUTOMAZIONE, DI_DUE]) {
    const prima = chat(t).arriva(permesso('p1', azione)).pulsanti();
    const da = chat(t).arriva(permesso('p1', azione), rifatta());
    assert.deepEqual(da.note(), [DI_NUOVO]);
    assert.deepEqual(da.pulsanti(), prima);
    assert.equal(da.ferma(), true, 'TALOS aspetta ancora questa risposta');
    for (const quale of [SI, NO]) {
      const sola = chat(t).arriva(permesso('p1', azione), rifatta());
      const senza = chat(t).arriva(permesso('p1', azione));
      await sola.preme(quale); await senza.preme(quale);
      assert.equal('altroLavoroVisto' in sola.inviate[0], false, quale);
      assert.deepEqual(sola.inviate, senza.inviate, 'parte quello di sempre');
    }
    const insieme = chat(t).arriva(permesso('p1', azione), rifatta(), intanto());
    await insieme.preme(SI);
    assert.equal(insieme.inviate[0].altroLavoroVisto, true);
  }
});

test('le etichette usate qui esistono', () => { assert.ok(una() && no()); });

test('SINTASSI-01: `app.js` intero si analizza (i tipi non lo leggono, le prove qui sopra ne prendono solo dei pezzi)', async () => {
  const { transform } = await import('esbuild');
  const esito = await transform(app, { loader: 'js', format: 'esm', logLevel: 'silent' });
  assert.ok(esito.code.length > app.length / 4);
  await assert.rejects(transform(`${app}\n}`, { loader: 'js', format: 'esm', logLevel: 'silent' }), /Unexpected "\}"/u);
});
