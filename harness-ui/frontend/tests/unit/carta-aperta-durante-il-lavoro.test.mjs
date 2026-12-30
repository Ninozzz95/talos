/* Riga 316, lotto N1e (owner 24/12/2026): una domanda aperta non ferma più TALOS. Il messaggio viene letto, la carta resta e si può ancora
   rispondere; la risposta in ritardo non si vede; la testata dice quando una carta trattiene il messaggio; un rifiuto si dice dal codice.
   La domanda è il dock vero e la coda il gruppo vero, sul DOM finto dei blocchi; i pezzi di `app.js` girano come sono scritti. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clic, documento } from './aiuto-dom-blocchi.mjs';
import { ApiError, publicProblem } from '../../src/services/api-client.ts';
import { impostaLingua, linguaCorrenteDiT, t as testo } from '../../src/components/lingua.js';
import { CAMPI_DELLA_CHAT } from '../../src/components/chat-pronte.js';
import { normalizzaStatoCoda } from '../../src/components/coda-messaggi.js';
import { creaMessaggiInAttesa, testataAttesa } from '../../src/components/messaggi-in-attesa.js';
import { mountUserQuestionDock } from '../../src/components/user-question-dock.js';
import * as carte from '../../src/components/carte-aperte-durante-il-lavoro.js';

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const NOTA = 'TALOS ha letto il tuo messaggio. Puoi ancora rispondere alla domanda.';
const CONTINUA = 'Continua con il tuo messaggio';
const PER_IL_MODELLO = 'Risposta in ritardo <b>alla domanda</b> r1: Veloce. Tienine conto da qui in avanti.';

/* Quello che al DOM finto dei blocchi manca e che qui serve. */
const Nodo = Object.getPrototypeOf(documento().body);
const nuovi = {
  nextElementSibling: { get() { const f = this.parentNode?.children ?? []; return f[f.indexOf(this) + 1] ?? null; } },
  parentElement: { get() { return this.parentNode; } },
  childElementCount: { get() { return this.children.length; } },
  after: { value(n) { const p = this.parentNode; if (n.parentNode) n.remove(); p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); n.parentNode = p; } },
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

/** Una chat: riceve gli stessi eventi dal vivo o dalla storia. */
function chat(t, { rigiocata = false, lingua = 'it' } = {}) {
  const prima = linguaCorrenteDiT();
  impostaLingua(lingua);
  t.after(() => impostaLingua(prima));
  const d = documento();
  const colonna = d.createElement('main');
  const dock = d.createElement('aside');
  const campo = d.createElement('textarea');
  d.body.append(colonna, dock, campo);
  const inviate = [];
  const schede = new Map();
  const c = { d, colonna, inviate, aggiornamenti: 0, elenchi: 0, elencoDopo: false, avvisi: [], permesso: false };
  const state = { realSession: { id: 's1', codaMessaggi: [], domandePendenti: new Map(), approvazioniPendenti: new Map(), messageElements: new Map(), inRigiocata: rigiocata } };
  c.state = state;
  const messaggiInAttesa = creaMessaggiInAttesa({ documento: d, colonna: () => colonna, annuncia: () => {}, fuocoDiRiserva: () => campo.focus() });
  c.gruppo = messaggiInAttesa;
  const dentro = {
    ...carte, normalizzaStatoCoda, state, messaggiInAttesa,
    tr: testo, document: { querySelector: () => null, querySelectorAll: () => [] },
    segnaElenco: (vivo) => { if (vivo) c.elenchi += 1; else c.elencoDopo = true; },
    syncRunComposerState: () => { c.aggiornamenti += 1; }, aggiornaInspectorDaStato: () => {}, aggiornaElencoSessioniReali: () => { c.elenchi += 1; },
    mostraDialogoAgente: () => false, eDialogoAgente: () => false, nascondiAttesaRisposta: () => {}, mostraAttesaRisposta: () => {}, bollaRigiocata: () => null,
    appendUserFollowUp: (scritto) => { const b = d.createElement('article'); b.className = 'talos-message--user'; b.textContent = scritto; colonna.append(b); return b; },
    rispostaDaUnAltraFinestra: () => false, togliSeguiti: () => {},
    finalizzaUserQuestionCard: (carta, status, _altra, dati) => schede.get(carta).render({ stage: 'resolved', status, answers: dati.answers }),
    toast: (titolo, nota) => c.avvisi.push(nota ? `${titolo} | ${nota}` : titolo),
    runRealeAttivo: () => true, apiPost: async () => { throw c.rifiuto; },
  };
  const codice = `let elencoDaRileggereDopoLaStoria = false;
    ${pezzo('function aspettaLaPersona() {', '\n  /** Chiede un aggiornamento')}
    ${pezzo('function cosaStaFacendo() {', '\n  /** Vero quando il fondo')}
    ${pezzo('function mostraRisultatoDelega(evento) {', '\n  /*\n   * ⭐ C3b')}
    ${pezzo('function applicaStatoCoda(valore', '\n  function svuotaComposerDopoScelta')}
    ${pezzo('async function inviaOraDallaCoda(voce) {', "\n  $$('[data-approve]")}
    function consegnato(evento) { ${corpo("case 'QueuedMessageDelivered': {\n        state.", "\n      }\n      case 'RunRedirectRequested'").replace(/^/u, 'state.')} }
    function risolta(evento) { ${corpo("case 'UserQuestionResolved': {\n        const card", "\n          state.realSession.domandePendenti.delete").replace(/^/u, 'const card')} state.realSession.domandePendenti.delete(evento.requestId); } }
    function partito(evento) { ${pezzo('const domandaDelGiro = typeof', '/* cura BG3 round 8')}${pezzo('if (giroDellaPersona) { state.realSession.ultimaDomanda', '\n')} return giroDellaPersona; }
    function cambiaChat() { ${pezzo('state.realSession.codaInPausa = false; state.realSession.codaRevisione = null;', '//')} }
    return { aspettaLaPersona, cosaStaFacendo, mostraRisultatoDelega, applicaStatoCoda, renderizzaBannerCoda, inviaOraDallaCoda, consegnato, risolta, partito, cambiaChat, dopo: () => elencoDaRileggereDopoLaStoria };`;
  const a = new Function(...Object.keys(dentro), codice)(...Object.values(dentro));
  c.app = a;
  const chiedi = (evento) => {
    const root = d.createElement('div');
    dock.append(root);
    const controller = mountUserQuestionDock({ root, composer: campo, question: { sessionId: 's1', ...evento }, onSubmit: (x) => { inviate.push(x); } });
    const carta = root.querySelector('.talos-question-card');
    schede.set(carta, controller);
    state.realSession.domandePendenti.set(evento.requestId, carta);
  };
  c.arriva = (...eventi) => {
    for (const e of JSON.parse(JSON.stringify(eventi))) {
      if (e.type === 'UserQuestionRequested') chiedi(e);
      else if (e.type === 'UserQuestionResolved') a.risolta(e);
      else if (e.type === 'QueuedMessageDelivered') a.consegnato(e);
      else if (e.type === 'RunStarted') { a.partito(e); a.mostraRisultatoDelega({ ...e.input }); }
      else a.applicaStatoCoda(e.value);
    }
    return c;
  };
  c.carta = (id) => state.realSession.domandePendenti.get(id);
  c.note = () => dock.querySelectorAll('.talos-question-card__nota').map((n) => n.textContent);
  c.riga = () => (a.aspettaLaPersona() ? 'aspetta la persona' : a.cosaStaFacendo().cosa);
  c.testata = () => { const gruppo = d.body.querySelector('.talos-attesa'); return !gruppo || gruppo.hidden ? '' : gruppo.querySelector('.talos-attesa__testa').textContent; };
  c.bolle = () => colonna.querySelectorAll('.talos-message--user').map((n) => n.textContent);
  c.tutto = () => d.body.textContent;
  return c;
}

const domanda = (requestId, question = 'Quale strada prendo?') => ({ type: 'UserQuestionRequested', requestId,
  questions: [{ id: 'strada', question, options: [{ label: 'Veloce', description: 'Meno prove' }, { label: 'Completa', description: 'Tutte le prove' }] }] });
const letto = (codaId, scritto, aperte) => ({ type: 'QueuedMessageDelivered', codaId, testo: scritto, timestamp: new Date(2026, 11, 24, 9, 5).getTime(),
  ...(aperte ? { carteAperte: aperte.map((requestId) => ({ requestId, tipo: 'domanda' })) } : {}) });
const chiusa = (requestId, status = 'answered') => ({ type: 'UserQuestionResolved', requestId, status, ...(status === 'answered' ? { answers: { strada: 'Veloce' } } : {}) });
const tardiva = (requestId) => ({ type: 'QueuedMessageDelivered', codaId: `t-${requestId}`, origine: 'risposta-domanda', requestId, testo: PER_IL_MODELLO, timestamp: 1 });
const coda = (voci, altro = {}) => ({ type: 'CUSTOM', name: 'talos.coda', value: { voci, inPausa: false, ...altro } });
const voce = (id, scritto = id, altro = {}) => ({ id, testo: scritto, immagini: 0, ...altro });
const rifiuto = (reason) => new ApiError(publicProblem({ code: 'SESSION_NOT_READY', reason, message: 'testo del nucleo' }), 409);

const NEI_DUE_MODI = [['dal vivo', false], ['dalla storia', true]];

/* ------------------------------------------------------------- 1. la carta che resta */

for (const [come, rigiocata] of NEI_DUE_MODI) {
  test(`CARTA-01 ${come}: TALOS legge il messaggio, la domanda resta e si può rispondere; la riga non dice più che aspetta`, (t) => {
    const c = chat(t, { rigiocata }).arriva(domanda('r1'), coda([voce('a', 'usa la strada nuova')]));
    assert.equal(c.riga(), 'aspetta la persona');
    assert.deepEqual(c.note(), []);
    c.arriva(letto('a', 'usa la strada nuova', ['r1']));
    assert.deepEqual(c.note(), [NOTA]);
    assert.equal(c.carta('r1').children.at(-1).textContent, NOTA, 'sotto la carta');
    assert.equal(c.riga(), CONTINUA);
    assert.deepEqual(c.bolle().map((x) => x.startsWith('usa la strada nuova')), [true]);
    assert.equal(c.aggiornamenti, 1);
    assert.deepEqual([c.elenchi, c.app.dopo()], rigiocata ? [0, true] : [1, false]);
    const scelta = c.carta('r1').querySelector('input');
    scelta.checked = true; scelta.dispatchEvent(new Event('change'));
    for (const parole of ['chat.question.review.open', 'chat.question.review.confirm']) {
      c.carta('r1').querySelectorAll('button').find((b) => !b.hidden && b.textContent === testo(parole)).dispatchEvent(new Event('click'));
      assert.deepEqual(c.note(), [NOTA], 'la nota resta anche mentre si rilegge la risposta');
    }
    assert.equal(c.inviate.length, 1, 'la carta è ancora viva');
    assert.equal(c.inviate[0].requestId, 'r1');
  });

  test(`CARTA-02 ${come}: la nota se ne va quando la domanda si chiude, risposta o no`, (t) => {
    for (const stato of ['answered', 'cancelled']) {
      const c = chat(t, { rigiocata }).arriva(domanda('r1'), letto('a', 'uno', ['r1']));
      assert.equal(c.note().length, 1);
      c.arriva(chiusa('r1', stato));
      assert.deepEqual(c.note(), [], stato);
      assert.equal(c.state.realSession.domandePendenti.size, 0);
      assert.notEqual(c.riga(), CONTINUA);
    }
  });

  test(`CARTA-03 ${come}: due domande aperte: una nota per carta e mai due; una domanda nuova fa di nuovo aspettare`, (t) => {
    const c = chat(t, { rigiocata }).arriva(domanda('r1'), domanda('r2', 'E poi?'), letto('a', 'uno', ['r1', 'r2']), letto('b', 'due', ['r1', 'r2']));
    assert.deepEqual(c.note(), [NOTA, NOTA]);
    assert.equal(c.riga(), CONTINUA);
    c.arriva(chiusa('r1'));
    assert.deepEqual(c.note(), [NOTA]);
    assert.equal(c.riga(), CONTINUA, 'la seconda è ancora aperta e superata');
    c.arriva(domanda('r3', 'Un altro dubbio?'));
    assert.equal(c.riga(), 'aspetta la persona');
    assert.deepEqual(c.note(), [NOTA]);
    c.arriva(chiusa('r3'), chiusa('r2'));
    assert.deepEqual(c.note(), []);
  });

  test(`CARTA-04 ${come}: un server di prima non manda \`carteAperte\`: tutto com'era`, (t) => {
    const c = chat(t, { rigiocata }).arriva(domanda('r1'), letto('a', 'uno'));
    assert.deepEqual(c.note(), []);
    assert.equal(c.riga(), 'aspetta la persona');
    assert.equal(c.aggiornamenti, 0);
    assert.equal(c.bolle().length, 1);
  });

  /* ------------------------------------------------------------- 2. la risposta in ritardo */

  test(`TARDIVA-01 ${come}: niente bolla, niente testo, niente «Letto da TALOS»; la scelta si legge nella carta chiusa`, (t) => {
    const c = chat(t, { rigiocata }).arriva(domanda('r1'), letto('a', 'uno', ['r1']));
    const prima = c.colonna.querySelectorAll('.talos-letto').length;
    assert.equal(prima, 1);
    c.arriva(chiusa('r1'), coda([voce('t-r1', PER_IL_MODELLO, { origine: 'risposta-domanda', requestId: 'r1' })]));
    assert.equal(c.testata(), '', 'non è un messaggio in attesa');
    c.arriva(tardiva('r1'));
    assert.equal(c.bolle().length, 1);
    assert.equal(c.colonna.querySelectorAll('.talos-letto').length, prima);
    assert.equal(c.tutto().includes('Risposta in ritardo'), false);
    assert.equal(c.tutto().includes('Veloce'), true);
  });

  test(`TARDIVA-02 ${come}: il giro che parte da lei non è una richiesta della persona`, (t) => {
    const c = chat(t, { rigiocata }).arriva({ type: 'RunStarted', input: { consegna: 'Controlla i test' } });
    assert.equal(c.state.realSession.ultimaDomanda, 'Controlla i test');
    c.arriva({ type: 'RunStarted', input: { consegna: PER_IL_MODELLO, origine: 'risposta-domanda', requestId: 'r1' } });
    assert.equal(c.state.realSession.ultimaDomanda, 'Controlla i test');
    assert.equal(c.app.mostraRisultatoDelega({ origine: 'risposta-domanda', consegna: PER_IL_MODELLO }), true);
    assert.equal(c.tutto().includes('Risposta in ritardo'), false);
  });

  /* ------------------------------------------------------------- 3. la testata */

  test(`TESTATA-01 ${come}: chi trattiene il messaggio lo dice la testata; valore sconosciuto o assente: quella di sempre; la pausa vince`, (t) => {
    const c = chat(t, { rigiocata });
    const nota = (altro, voci = [voce('a')]) => { c.arriva(coda(voci, altro)); return c.testata(); };
    const DOMANDA = 'Rispondi prima alla domanda: TALOS legge il messaggio appena finisce il passo in corso.';
    const PERMESSO = 'Rispondi prima al permesso: TALOS legge il messaggio alla fine del lavoro.';
    const solita = nota({});
    assert.match(solita, /TALOS lo legge appena finisce il passo in corso/u);
    for (const [carta, parole] of [['uso-del-computer', DOMANDA], ['mcp', DOMANDA], ['abbonamento', PERMESSO],
      ['permesso', 'Rispondi prima al permesso: TALOS legge il messaggio appena finisce il passo in corso.']]) {
      const detta = nota({ aspettaLaCarta: carta });
      assert.ok(detta.includes(parole), `${carta}: ${detta}`);
      assert.equal(/TALOS lo legge/u.test(detta), false, 'al posto della nota, non insieme');
      assert.ok(nota({ aspettaLaCarta: carta }, [voce('a'), voce('b')]).includes(parole), 'anche con più messaggi');
      const ferma = nota({ aspettaLaCarta: carta, inPausa: true });
      assert.equal(ferma.includes('Rispondi prima'), false);
      assert.match(ferma, /pausa/iu);
    }
    for (const valore of ['permesso-nuovo', 'constructor', 3, null, {}]) assert.equal(nota({ aspettaLaCarta: valore }), solita, String(valore));
    nota({ aspettaLaCarta: 'mcp' });
    assert.equal(nota({}), solita, 'la carta si è chiusa');
  });
}

test('CARTA-05: parole in inglese, testo sempre come testo; tipi sconosciuti e carte che non ci sono non toccano niente', (t) => {
  const c = chat(t, { lingua: 'en' }).arriva(domanda('r1'));
  c.arriva({ ...letto('a', 'uno'), carteAperte: [{ requestId: 'r1', tipo: 'permesso' }, { requestId: 'r9', tipo: 'domanda' }, { requestId: 'r1', tipo: 'constructor' }, null] });
  assert.deepEqual(c.note(), []);
  assert.equal(c.riga(), 'aspetta la persona');
  c.arriva({ ...letto('b', 'due'), carteAperte: 'r1' });
  assert.deepEqual(c.note(), []);
  c.arriva(letto('c', 'tre', ['r1']));
  assert.deepEqual(c.note(), ['TALOS read your message. You can still answer the question.']);
  assert.equal(c.riga(), 'Carrying on with your message');
});

test('CARTA-06: con un permesso da dare la riga non dice «Continua»', (t) => {
  const c = chat(t).arriva(domanda('r1'), letto('a', 'uno', ['r1']));
  c.state.realSession.approvazioniPendenti.set('p1', {});
  assert.notEqual(c.app.cosaStaFacendo().cosa, CONTINUA);
  c.state.realSession.approvazioniPendenti.clear();
  assert.equal(c.app.cosaStaFacendo().cosa, CONTINUA);
});

test('CARTA-07: cambio di chat: la nota e la carta che trattiene non passano alla chat nuova; tornando valgono i campi suoi', (t) => {
  const c = chat(t).arriva(domanda('r1'), letto('a', 'uno', ['r1']), coda([voce('b')], { aspettaLaCarta: 'mcp', revisione: 4 }));
  assert.match(c.testata(), /Rispondi prima alla domanda/u);
  assert.ok(CAMPI_DELLA_CHAT.includes('codaAspettaLaCarta'), 'una chat tenuta pronta la porta con sé');
  const s = c.state.realSession;
  s.domandePendenti = new Map();
  s.codaMessaggi = [];
  c.app.cambiaChat();
  s.id = 's2';
  assert.equal(s.codaAspettaLaCarta, null);
  assert.notEqual(c.riga(), CONTINUA);
  s.codaMessaggi = [voce('z')];
  c.app.renderizzaBannerCoda();
  assert.equal(/Rispondi prima/u.test(c.testata()), false);
});

test('TARDIVA-03: senza id non porta via dalla coda un messaggio della persona', (t) => {
  const c = chat(t).arriva(coda([voce('a', 'uno')]));
  c.arriva({ type: 'QueuedMessageDelivered', origine: 'risposta-domanda', requestId: 'r1', testo: 'uno' });
  assert.deepEqual(c.state.realSession.codaMessaggi.map((v) => v.id), ['a']);
  assert.deepEqual(normalizzaStatoCoda({ voci: [voce('a'), voce('t', 'x', { origine: 'risposta-domanda' })] }).voci.map((v) => v.id), ['a']);
  assert.equal('aspettaLaCarta' in normalizzaStatoCoda({ voci: [], aspettaLaCarta: 'mcp' }), false, 'senza messaggi non trattiene niente');
});

const IN_PAUSA = [['risposta-domanda', 'La tua risposta a una domanda è in attesa', 'Your answer to a question is waiting'],
  ['risposta-permesso', 'La tua risposta a un permesso è in attesa', 'Your answer to a permission request is waiting'],
  ['risposta-piano', 'La tua scelta sul piano è in attesa', 'Your choice on the plan is waiting']];
const righe = (d) => d.body.querySelectorAll('.talos-attesa__riga').filter((r) => !r.hidden);
const parole = (d) => righe(d).map((r) => r.querySelector('.talos-attesa__testo').textContent);

for (const [come, rigiocata] of NEI_DUE_MODI) {
  test(`TARDIVA-05 ${come}: in pausa la risposta ferma si vede e si conta, mai il testo per il modello; letta, esce per id e non nasce una bolla`, (t) => {
    for (const [lingua, dove] of [['it', 1], ['en', 2]]) {
      const c = chat(t, { rigiocata, lingua });
      for (const caso of IN_PAUSA) {
        const mia = voce(`t-${caso[0]}`, PER_IL_MODELLO, { origine: caso[0], requestId: 'r1', immagini: 2 });
        c.arriva(coda([mia], { inPausa: true }));
        assert.deepEqual(parole(c.d), [caso[dove]]);
        const daSola = c.testata();
        assert.equal(daSola, Object.values(testataAttesa(1, true)).join(''));
        c.arriva(coda([mia, voce('a', 'uno')], { inPausa: true }));
        assert.deepEqual(parole(c.d), [caso[dove], 'uno']);
        assert.equal(c.testata(), Object.values(testataAttesa(2, true)).join(''));
        assert.equal(c.tutto().includes('Risposta in ritardo'), false);
        assert.equal(JSON.stringify(c.state.realSession.codaMessaggi).includes('Risposta in ritardo'), false);
        c.arriva({ type: 'QueuedMessageDelivered', codaId: mia.id, origine: caso[0], requestId: 'r1', testo: PER_IL_MODELLO, timestamp: 1 });
        assert.deepEqual(parole(c.d), ['uno']);
        assert.deepEqual(c.bolle(), []);
        assert.equal(c.colonna.querySelectorAll('.talos-letto').length, 0);
      }
    }
  });

  test(`TARDIVA-06 ${come}: a coda viva resta nascosta e non conta`, (t) => {
    const c = chat(t, { rigiocata });
    for (const [origine] of IN_PAUSA) {
      const mia = voce(`t-${origine}`, PER_IL_MODELLO, { origine });
      c.arriva(coda([mia]));
      assert.equal(c.testata(), '');
      assert.deepEqual(c.state.realSession.codaMessaggi, []);
      c.arriva(coda([mia, voce('a', 'uno')]));
      assert.deepEqual(parole(c.d), ['uno']);
      assert.equal(c.testata(), Object.values(testataAttesa(1, false)).join(''));
    }
  });
}

/** «Invia ora» a giro fermo: il gruppo vero, `inviaOraDallaCoda` e `resumeSession` come sono scritte in `app.js`. */
function fermo(t, errore = null) {
  const prima = linguaCorrenteDiT();
  impostaLingua('it');
  t.after(() => impostaLingua(prima));
  const d = documento();
  const colonna = d.createElement('main');
  const campo = d.createElement('textarea');
  d.body.append(colonna, campo);
  const s = { id: 's1', taskId: 'g1', generation: 1, codaMessaggi: [], attesaBubble: null };
  const b = { d, s, porte: [], avvisi: [], bolle: [], note: [], collegate: 0, turni: () => colonna.querySelectorAll('.talos-turn').length };
  const attesa = () => {
    if (s.attesaBubble) return;
    const [turno, messaggio, testa, bolla] = ['article', 'div', 'header', 'div'].map((nome) => d.createElement(nome));
    [turno.className, messaggio.className, testa.className] = ['talos-turn', 'talos-message', 'talos-message__head'];
    messaggio.append(testa, bolla);
    turno.append(messaggio);
    turno.querySelector = () => messaggio.children.find((n) => n !== testa) ?? null; // `:scope >` non c'è nel DOM finto: ciò che il turno ha oltre alla testata
    colonna.append(turno);
    s.attesaBubble = bolla;
  };
  const dentro = {
    ...carte, normalizzaStatoCoda, state: { realSession: s }, tr: testo, runRealeAttivo: () => false,
    messaggiInAttesa: creaMessaggiInAttesa({ documento: d, colonna: () => colonna, annuncia: () => {}, fuocoDiRiserva: () => campo.focus(), onInvia: (v) => b.app.inviaOraDallaCoda(v) }),
    apiPost: async (rotta, dati) => { b.porte.push([rotta, dati]); if (errore) throw errore; return {}; },
    toast: (titolo, nota) => b.avvisi.push(nota ? `${titolo} | ${nota}` : titolo), mostraToast: { chiudi: () => {} },
    appendUserFollowUp: (scritto) => { b.bolle.push(scritto); return d.createElement('article'); }, appendStatusNote: (nota) => b.note.push(nota),
    mostraAttesaRisposta: attesa, nascondiAttesaRisposta: () => { s.attesaBubble?.remove(); s.attesaBubble = null; },
    nuovaGenerazioneSessione: () => { s.generation += 1; return s.generation; }, collegaEventiSessione: () => { b.collegate += 1; }, ultimaSequenzaVista: () => 0,
    iniziaMisuraLatenza: () => {}, segnaTappaLatenza: () => {}, aggiornaElencoSessioniReali: () => {}, fraseDelMotivo: () => '', messaggioUmano: (e) => e.message,
  };
  b.app = new Function(...Object.keys(dentro), `${pezzo('function applicaStatoCoda(valore', '\n  function svuotaComposerDopoScelta')}
    ${pezzo('async function resumeSession(messaggioFollowUp', '\n  /*\n   * «Continua adesso con')}
    ${pezzo('async function inviaOraDallaCoda(voce) {', "\n  $$('[data-approve]")}
    return { applicaStatoCoda, inviaOraDallaCoda };`)(...Object.values(dentro));
  b.app.applicaStatoCoda({ voci: [voce('t1', PER_IL_MODELLO, { origine: 'risposta-permesso', requestId: 'p1' })], inPausa: true });
  b.invia = async () => { clic(righe(d)[0].querySelector('.talos-attesa__azioni').children.find((n) => n.dataset.attesaAzione === 'invia')); for (let i = 0; i < 6; i += 1) await new Promise((r) => { setImmediate(r); }); };
  return b;
}

test('TARDIVA-07: «Invia ora» sulla risposta ferma usa la porta di sempre con l\'id: nessuna bolla e nessun avviso di ripresa', async (t) => {
  const b = fermo(t);
  await b.invia();
  assert.deepEqual(b.porte, [['/api/v1/sessions/s1/queue/invia', { id: 't1' }]]);
  assert.deepEqual([b.bolle, b.avvisi, b.note], [[], [], []]);
  assert.deepEqual([b.collegate, b.turni()], [1, 1], 'il giro è ripartito e TALOS ha il suo turno');
  assert.deepEqual(parole(b.d), [], 'partita, la riga non si ripete');
});

test('TARDIVA-08: rifiutata, torna in attesa: via il turno vuoto di TALOS, nessuna bolla, e l\'avviso dice che l\'invio non è riuscito', async (t) => {
  for (const [codice, motivo] of [['queue-message-in-edit', ` | ${FRASI['queue-message-in-edit']}`], ['queue-altro', '']]) {
    const b = fermo(t, rifiuto(codice));
    await b.invia();
    assert.deepEqual(b.avvisi, [`${testo('app.run.sendFailed')}${motivo}`]);
    assert.deepEqual([b.bolle, b.note, b.collegate, b.turni()], [[], [], 0, 0]);
    assert.deepEqual(parole(b.d), ['La tua risposta a un permesso è in attesa']);
  }
});

test('TARDIVA-04: la trascrizione esportata non porta il testo scritto per il modello', () => {
  const descriviTask = new Function('tr', 'blocco', 'eRispostaTardiva', `${pezzo('const descriviTask = (input) => {', "\n    righe.push(tr('app.transcript.heading')")}; return descriviTask;`)((k) => k, String, carte.eRispostaTardiva);
  assert.equal(descriviTask({ consegna: PER_IL_MODELLO, origine: 'risposta-domanda' }), '');
  assert.equal(descriviTask({ consegna: 'Controlla i test' }), 'Controlla i test');
  const esporta = new Function('evento', 'righe', 'tr', 'eRispostaTardiva', corpo("case 'QueuedMessageDelivered': {\n          if", "\n        }\n        case 'ApprovalRequested'").replace(/^/u, 'if'));
  const consegna = (evento, righe, tr) => esporta(evento, righe, tr, carte.eRispostaTardiva);
  const righe = [];
  consegna(tardiva('r1'), righe, (k) => k);
  assert.deepEqual(righe, []);
  consegna(letto('a', 'uno'), righe, (k) => k);
  assert.deepEqual(righe, ['app.transcript.queuedFollowUp', '', 'uno', '']);
});

/* ------------------------------------------------------------- 4. i rifiuti */

const FRASI = {
  'queue-message-edited-elsewhere': 'Questo messaggio è già aperto in modifica in un\'altra finestra',
  'queue-message-too-long-to-edit': 'Questo messaggio è troppo lungo per modificarlo qui: toglilo e riscrivilo',
  'queue-message-not-yours': 'Questa voce non l\'hai scritta tu: non si può modificare né spostare',
  'queue-message-in-edit': 'Stai modificando questo messaggio: prima salva o annulla la modifica',
  'queue-change-not-saved-to-disk': 'Non è stato possibile salvare su disco la modifica alla coda: il messaggio resta com\'era. Riprova.',
};

test('RIFIUTO-01: la frase si sceglie dal codice; un codice sconosciuto non dà parole, e il testo del nucleo mai', (t) => {
  const c = chat(t);
  for (const [codice, frase] of Object.entries(FRASI)) {
    assert.equal(carte.motivoDelRifiuto(rifiuto(codice)), frase);
    assert.equal(carte.motivoDelRifiuto({ code: codice, message: 'x' }), frase);
  }
  for (const ignoto of [rifiuto('queue-altro'), rifiuto('constructor'), new Error('rete'), null, undefined]) assert.equal(carte.motivoDelRifiuto(ignoto), undefined);
  impostaLingua('en');
  for (const codice of Object.keys(FRASI)) assert.notEqual(carte.motivoDelRifiuto(rifiuto(codice)), FRASI[codice]);
  assert.ok(c);
});

test('RIFIUTO-02: «Invia ora» a giro vivo: titolo e motivo dal codice; sconosciuto, solo il titolo', async (t) => {
  const c = chat(t);
  const titolo = testo('app.redirect.failed');
  c.rifiuto = rifiuto('queue-message-in-edit');
  await c.app.inviaOraDallaCoda(voce('a'));
  c.rifiuto = rifiuto('queue-altro');
  await c.app.inviaOraDallaCoda(voce('a'));
  assert.deepEqual(c.avvisi, [`${titolo} | ${FRASI['queue-message-in-edit']}`, titolo]);
});

test('RIFIUTO-03: «Invia ora» a giro fermo: per una voce della coda il testo del nucleo non arriva; un invio del compositore resta com\'era', (t) => {
  chat(t);
  const riga = pezzo('const motivoInvio = ', '\n');
  const motivo = (error, viaCodaId, umano = error.message) => new Function('error', 'viaCodaId', 'motivoDelRifiuto', 'fraseDelMotivo', 'messaggioUmano', `${riga}\n return motivoInvio;`)(error, viaCodaId, carte.motivoDelRifiuto, () => '', () => umano);
  assert.equal(motivo(rifiuto('queue-message-in-edit'), 'a'), FRASI['queue-message-in-edit']);
  assert.equal(motivo(rifiuto('queue-altro'), 'a'), '');
  assert.equal(motivo(rifiuto('queue-altro'), 'a', 'La rete non risponde.'), 'La rete non risponde.');
  assert.equal(motivo(new Error('detto dal server'), undefined), 'detto dal server');
});
