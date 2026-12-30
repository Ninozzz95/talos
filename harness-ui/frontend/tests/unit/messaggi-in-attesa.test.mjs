/* Riga 316 (owner 24/12/2026): ciò che si scrive mentre TALOS lavora si accoda subito e resta a vista in fondo alla chat finché TALOS non
   lo legge. Il componente gira sul DOM finto dei blocchi; i due pezzi di `app.js` (l'Invio e l'accodamento) girano come sono scritti. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clic, documento } from './aiuto-dom-blocchi.mjs';
import { impostaLingua, linguaCorrenteDiT, t as testo } from '../../src/components/lingua.js';
import { descriviVoceDiCoda, normalizzaStatoCoda } from '../../src/components/coda-messaggi.js';
import { allineaInvii, creaMessaggiInAttesa, inviiSenzaCoda } from '../../src/components/messaggi-in-attesa.js';
import * as invio from '../../src/legacy/invio-durante-il-giro.js';

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');

/* Quello che al DOM finto dei blocchi manca e che il gruppo usa. */
const Nodo = Object.getPrototypeOf(documento().body);
const cercaUno = Nodo.querySelector;
const vicino = (n, passi) => { const f = n.parentNode?.children ?? []; return f[f.indexOf(n) + passi] ?? null; };
const nuovi = {
  previousElementSibling: { get() { return vicino(this, -1); } },
  nextElementSibling: { get() { return vicino(this, 1); } },
  after: { value(n) { const p = this.parentNode; if (n.parentNode) n.remove(); p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); n.parentNode = p; } },
  insertBefore: { value(n, prima) { if (prima) prima.before(n); else this.append(n); return n; } },
  querySelector: { value(s) {
    if (s !== ':scope > .talos-message > :not(.talos-message__head)') return cercaUno.call(this, s);
    return this.children.filter((f) => f.classList.contains('talos-message')).flatMap((f) => f.children).find((f) => !f.classList.contains('talos-message__head')) ?? null;
  } },
};
for (const [nome, d] of Object.entries(nuovi)) Object.defineProperty(Nodo, nome, { configurable: true, ...d });

const poi = async () => { for (let i = 0; i < 4; i += 1) await new Promise((ok) => setImmediate(ok)); };
const voce = (id, parole, altro = {}) => ({ id, testo: parole, immagini: 0, ...altro });

function inLingua(t, lingua) {
  const prima = linguaCorrenteDiT();
  impostaLingua(lingua);
  t.after(() => impostaLingua(prima));
}

function banco(t, { lingua = 'it' } = {}) {
  inLingua(t, lingua);
  const d = documento();
  const chat = d.createElement('main');
  const campo = d.createElement('textarea');
  d.body.append(chat, campo);
  const b = { d, chat, campo, invii: [], porte: [], annunci: [] };
  b.m = creaMessaggiInAttesa({
    documento: d,
    colonna: () => chat,
    invii: () => b.invii,
    onInvia: (v) => { b.porte.push(`invia ${v.id}`); },
    onTogli: (v) => { b.porte.push(`togli ${v.id}`); },
    annuncia: (x) => b.annunci.push(x),
    fuocoDiRiserva: () => campo.focus(),
  });
  b.server = (voci, inPausa = false) => b.m.disegna(normalizzaStatoCoda({ voci, inPausa }), { sessioneId: 's1' });
  b.gruppo = () => d.body.querySelector('.talos-attesa');
  b.righe = () => b.gruppo()?.querySelectorAll('.talos-attesa__riga') ?? [];
  b.parole = () => b.righe().map((r) => r.querySelector('.talos-attesa__testo').textContent);
  b.testata = () => b.gruppo().querySelector('.talos-attesa__testa').children.map((n) => n.textContent);
  b.turno = (chi, parole) => {
    const turno = d.createElement('article');
    turno.dataset.turno = chi;
    const messaggio = d.createElement('div');
    messaggio.className = 'talos-message';
    const testa = d.createElement('header');
    testa.className = 'talos-message__head';
    messaggio.append(testa);
    if (parole) {
      const corpo = d.createElement('div');
      corpo.className = 'talos-message__body';
      corpo.textContent = parole;
      messaggio.append(corpo);
    }
    turno.append(messaggio);
    chat.append(turno);
    return turno;
  };
  b.lette = () => chat.querySelectorAll('.talos-letto').length;
  return b;
}

/* ------------------------------------------------------------- l'Invio */

test('ATTESA-01 — a giro vivo l’Invio accoda; a giro fermo invia; un comando `!` resta un comando', () => {
  assert.equal(invio.decidiInvio({ testo: 'poi il README', giroAttivo: true }), 'accoda');
  assert.equal(invio.decidiInvio({ testo: 'poi il README', giroAttivo: true, ctrl: true }), 'accoda');
  assert.equal(invio.decidiInvio({ testo: 'poi il README', giroAttivo: false }), 'invia');
  assert.equal(invio.decidiInvio({ testo: '!ls', giroAttivo: true }), 'comando');
});

test('ATTESA-02 — con una domanda, un piano o un permesso aperto l’Invio accoda lo stesso e non reindirizza mai', () => {
  const da = app.indexOf('const azione = decidiInvio(');
  assert.ok(da > 0, 'l’Invio passa da decidiInvio');
  const codice = app.slice(da, app.indexOf('composerForm.requestSubmit();\n', da) + 'composerForm.requestSubmit();'.length);
  const aperte = { nessuna: {}, domanda: { domandaInAttesa: { requestId: 'r' } }, piano: { pianoInAttesa: true }, permesso: { approvazioneInAttesa: { id: 'a' } } };
  for (const [nome, attese] of Object.entries(aperte)) {
    const fatti = [];
    const cose = {
      ...invio, testo: 'cambio di direzione', runRealeAttivo: () => true, state: { realSession: { id: 's1', ...attese } },
      event: { ctrlKey: false, metaKey: false }, e: {}, composerForm: { requestSubmit: () => fatti.push('invia') },
      accodaDalComposer: (x) => fatti.push(`accoda ${x}`),
    };
    const intorno = new Proxy(cose, { has: (_, k) => typeof k === 'string', get: (o, k) => (typeof k !== 'string' ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : () => { fatti.push(k); }) });
    new Function('intorno', `with (intorno) { (function () { ${codice} })(); }`)(intorno);
    assert.equal(fatti.join(' | '), 'accoda cambio di direzione', nome);
  }
  assert.equal(app.includes('reindirizzaSessioneReale('), false);
});

/* ------------------------------------------------------------- il gruppo */

test('ATTESA-03 — tre messaggi: un gruppo solo dopo la conversazione, in ordine, con la frase scritta una volta', (t) => {
  const b = banco(t);
  b.server([voce('a', 'uno'), voce('b', 'due'), voce('c', 'tre')]);
  assert.equal(b.chat.nextElementSibling === b.gruppo(), true);
  assert.equal(b.chat.children.length, 0);
  assert.equal(b.parole().join(','), 'uno,due,tre');
  assert.equal(b.testata().join(' / '), '3 in attesa / TALOS li legge appena finisce il passo in corso');
  const elenco = b.gruppo().querySelector('.talos-attesa__elenco');
  assert.equal(elenco.getAttribute('aria-label'), 'Messaggi in attesa');
  assert.equal(elenco.getAttribute('role'), 'list');
  b.server([voce('c', 'tre'), voce('a', 'uno'), voce('b', 'due')]);
  assert.equal(b.parole().join(','), 'tre,uno,due');
});

test('ATTESA-04 — un messaggio solo: parole al singolare; la coda vuota toglie il gruppo', (t) => {
  const b = banco(t);
  b.server([]);
  assert.equal(b.gruppo(), null);
  b.server([voce('a', 'uno')]);
  assert.equal(b.testata().join(' / '), 'In attesa / TALOS lo legge appena finisce il passo in corso');
  b.server([]);
  assert.equal(b.gruppo().hidden, true);
  assert.equal(b.righe().length, 0);
});

test('ATTESA-05 — dopo uno stop: la testata della pausa, e torna quella di prima quando la pausa finisce', (t) => {
  const b = banco(t);
  b.server([voce('a', 'uno'), voce('b', 'due')], true);
  assert.equal(b.testata().join(' / '), 'In pausa dallo stop / Partono solo se li invii tu');
  assert.equal(b.gruppo().dataset.pausa, '');
  b.server([voce('a', 'uno')], true);
  assert.equal(b.testata()[1], 'Parte solo se lo invii tu');
  b.server([voce('a', 'uno')], false);
  assert.equal(b.gruppo().dataset.pausa, undefined);
  assert.equal(b.testata()[0], 'In attesa');
});

test('ATTESA-06 — letto per id: con due testi uguali esce quello giusto, senza doppioni', (t) => {
  const b = banco(t);
  const stato = normalizzaStatoCoda({ voci: [voce('a', 'ok'), voce('b', 'ok'), voce('c', 'poi')], inPausa: false });
  b.m.disegna(stato);
  const restano = b.m.consegna(stato.voci, { testo: 'ok', codaId: 'b' });
  assert.equal(restano.map((v) => v.id).join(','), 'a,c');
  b.m.disegna({ voci: restano, inPausa: false });
  assert.equal(b.righe().map((r) => r.dataset.id).join(','), 'a,c');
  assert.equal(b.m.consegna(restano, { testo: 'mai visto', codaId: 'z' }).length, 2);
  assert.equal(b.m.consegna([{ id: null, testo: 'x' }, { id: null, testo: 'y' }], { testo: 'y' }).map((v) => v.testo).join(','), 'x');
});

test('ATTESA-07 — la risposta di una rotta arrivata tardi non riporta in attesa un messaggio già letto', (t) => {
  const b = banco(t);
  const due = [voce('a', 'uno'), voce('b', 'due')];
  b.server(due);
  b.m.consegna(normalizzaStatoCoda({ voci: due }).voci, { testo: 'uno', codaId: 'a' });
  b.server(due);
  assert.equal(b.parole().join(','), 'due');
});

test('ATTESA-08 — alla ricarica il gruppo rinasce uguale dallo stato del server', (t) => {
  const prima = banco(t);
  const dopo = banco(t);
  const stato = [voce('a', 'uno'), voce('b', 'due')];
  prima.server(stato, true);
  dopo.server(JSON.parse(JSON.stringify(stato)), true);
  assert.equal(dopo.gruppo().textContent, prima.gruppo().textContent);
  assert.equal(dopo.invii.map((x) => x.id).join(','), 'a,b');
});

test('ATTESA-09 — «Togli» e «Invia ora» chiamano la porta col messaggio della riga, e un doppio clic conta una volta', async (t) => {
  const b = banco(t);
  b.server([voce('a', 'uno'), voce('b', 'due')]);
  const togli = b.righe()[1].querySelector('.talos-attesa__togli');
  assert.equal(togli.getAttribute('aria-label'), 'Togli');
  clic(togli);
  clic(togli);
  await poi();
  const ora = b.righe()[0].querySelector('.talos-attesa__ora');
  assert.equal(ora.textContent, 'Invia ora');
  clic(ora);
  await poi();
  assert.equal(b.porte.join(' | '), 'togli b | invia a');
});

test('ATTESA-10 — «Invia ora» a giro fermo: la riga lascia il posto alla sua bolla, e torna se l’invio non parte', (t) => {
  const b = banco(t);
  const due = [voce('a', 'uno'), voce('b', 'due')];
  b.server(due, true);
  b.m.parte('a');
  b.server(due, true);
  assert.equal(b.parole().join(','), 'due');
  b.m.parte('a', false);
  b.server(due, true);
  assert.equal(b.parole().join(','), 'uno,due');
});

test('ATTESA-11 — una voce non della persona sta nello stesso gruppo con le parole di oggi', (t) => {
  const b = banco(t);
  const grezze = [voce('a', 'uno'), voce('s', 'uscita di un comando in sottofondo', { origine: 'sfondo' })];
  b.server(grezze);
  const attesa = descriviVoceDiCoda(normalizzaStatoCoda({ voci: grezze }).voci[1], { sessioneId: 's1' }).testo;
  assert.equal(b.righe().length, 2);
  assert.equal(b.parole()[1], attesa);
});

test('ATTESA-12 — le immagini di una voce si vedono, anche senza testo', (t) => {
  const b = banco(t);
  b.server([voce('a', 'guarda', { immagini: 1 }), voce('b', 'e queste', { immagini: 2 })]);
  const allegati = b.righe().map((r) => r.querySelector('.talos-attesa__allegati'));
  assert.equal(allegati.map((n) => n.textContent).join(','), '1 immagine,2 immagini');
  assert.equal(allegati[0].hidden, false);
});

test('ATTESA-13 — senza id (server vecchio) niente «Invia ora», e «Togli» solo sull’ultima', (t) => {
  const b = banco(t);
  b.m.disegna({ voci: [{ id: null, testo: 'uno', immagini: 0 }, { id: null, testo: 'due', immagini: 0 }], inPausa: false });
  assert.equal(b.righe().map((r) => String(r.querySelector('.talos-attesa__ora').hidden)).join(','), 'true,true');
  assert.equal(b.righe().map((r) => String(r.querySelector('.talos-attesa__togli').hidden)).join(','), 'true,false');
});

test('ATTESA-14 — il fuoco passa alla stessa azione della riga che prende il posto, poi al campo', (t) => {
  const b = banco(t);
  b.server([voce('a', 'uno'), voce('b', 'due')]);
  b.righe()[0].querySelector('.talos-attesa__togli').focus();
  b.server([voce('a', 'uno'), voce('b', 'due'), voce('c', 'tre')]);
  assert.equal(b.d.activeElement === b.righe()[0].querySelector('.talos-attesa__togli'), true, 'un ridisegno non sposta il fuoco');
  b.server([voce('b', 'due'), voce('c', 'tre')]);
  assert.equal(b.d.activeElement === b.righe()[0].querySelector('.talos-attesa__togli'), true);
  b.server([]);
  assert.equal(b.d.activeElement === b.campo, true);
});

/* ------------------------------------------------------------- letto */

test('ATTESA-15 — letti di fila: una riga «Letto» sola, sull’ultimo, e l’annuncio li conta', (t) => {
  const b = banco(t);
  const primo = b.turno('persona', 'uno');
  b.m.segnaLetto(primo);
  assert.match(primo.querySelector('.talos-letto').textContent, /^Letto da TALOS alle \d{2}:\d{2}$/u);
  b.turno('talos'); // aperto dall'attesa, mai riempito
  const secondo = b.turno('persona', 'due');
  b.m.segnaLetto(secondo);
  assert.equal(b.chat.children.length, 2, 'il turno vuoto di TALOS se ne va');
  assert.equal(b.lette(), 1);
  assert.equal(secondo.querySelector('.talos-letto') !== null, true);
  assert.equal(secondo.classList.contains('talos-letto-seguito'), true);
  assert.equal(b.annunci.join(' | '), 'TALOS ha letto il messaggio | TALOS ha letto 2 messaggi');
});

test('ATTESA-16 — una risposta di TALOS in mezzo apre una fila nuova', (t) => {
  const b = banco(t);
  b.m.segnaLetto(b.turno('persona', 'uno'));
  b.turno('talos', 'ecco');
  const secondo = b.turno('persona', 'due');
  b.m.segnaLetto(secondo);
  assert.equal(b.lette(), 2);
  assert.equal(b.chat.children.length, 3);
  assert.equal(secondo.classList.contains('talos-letto-seguito'), false);
});

test('ATTESA-17 — alla ricarica: l’ora è quella dell’evento, mai inventata, e niente annunci', (t) => {
  const b = banco(t);
  const quando = new Date(2026, 11, 24, 9, 5).getTime();
  const conOra = b.turno('persona', 'uno');
  b.m.segnaLetto(conOra, { evento: { timestamp: quando }, dalVivo: false });
  assert.equal(conOra.querySelector('.talos-letto').textContent, 'Letto da TALOS alle 09:05');
  b.turno('talos', 'ecco');
  const senzaOra = b.turno('persona', 'due');
  b.m.segnaLetto(senzaOra, { evento: {}, dalVivo: false });
  assert.equal(senzaOra.querySelector('.talos-letto'), null);
  assert.equal(b.annunci.length, 0);
});

/* ------------------------------------------------------------- la voce che torna in coda (lotto E8) */

/** Il banco coi pezzi di `app.js` com'è scritta: il ramo del flusso, la consegna, il cambio di chat; `rotta` è la risposta di una porta. */
function bancoConApp(t) {
  const b = banco(t);
  const pezzo = (da, a) => { const i = app.indexOf(da), f = app.indexOf(a, i); assert.ok(i >= 0 && f > i, `in app.js manca: ${da}`); return app.slice(i, f); };
  const state = { realSession: { id: 's1', codaMessaggi: [], codaInPausa: false, codaRevisione: null, inRigiocata: false } };
  const dentro = { state, messaggiInAttesa: b.m, normalizzaStatoCoda, bollaRigiocata: () => null, appendUserFollowUp: (parole) => b.turno('persona', parole) };
  const a = new Function(...Object.keys(dentro), `${pezzo('  function applicaStatoCoda(valore', '\n  function svuotaComposerDopoScelta')}
    function flusso(evento) { ${pezzo("if (evento.type === 'CUSTOM' && evento.name === 'talos.coda') {", "if (evento.type === 'CUSTOM' && evento.name === 'talos.obiettivo')")} }
    function consegnato(evento) { ${pezzo('state.realSession.codaMessaggi = messaggiInAttesa.consegna(', '\n')}
      ${pezzo('const turnoLetto = appendUserFollowUp(', '        mostraAttesaRisposta();')} }
    function azzera() { ${pezzo('state.realSession.codaMessaggi = []', 'state.realSession.codaRevisione = null;')} state.realSession.codaRevisione = null; }
    return { rotta: (coda) => applicaStatoCoda(coda), flusso, consegnato, azzera };`)(...Object.values(dentro));
  return Object.assign(b, {
    rotta: a.rotta,
    flusso: (revisione, voci, altro = {}) => a.flusso({ type: 'CUSTOM', name: 'talos.coda', value: { voci, inPausa: false, revisione, ...altro } }),
    legge: (id, parole) => a.consegnato({ type: 'QueuedMessageDelivered', codaId: id, testo: parole }),
    vai: (id) => { a.azzera(); state.realSession.id = id; b.chat.replaceChildren(); },
  });
}

test('TORNA-01 — il server riparte prima di salvare la consegna: la voce riappare una volta, con le sue azioni, e «Letto» se ne va', async (t) => {
  const b = bancoConApp(t);
  const uno = [voce('a', 'uno')];
  b.flusso(10, uno);
  b.legge('a', 'uno');
  b.flusso(11, []);
  assert.equal(b.gruppo().hidden, true);
  assert.equal(b.lette(), 1);
  b.flusso(12, uno, { inPausa: true });
  b.flusso(12, uno, { inPausa: true });
  assert.deepEqual(b.parole(), ['uno']);
  assert.equal(b.lette(), 0, 'TALOS non l’ha letto');
  assert.equal(b.chat.children.length, 1, 'la conversazione resta com’era');
  const azioni = b.righe()[0].querySelector('.talos-attesa__azioni').children;
  clic(azioni.find((n) => n.dataset.attesaAzione === 'invia'));
  await poi();
  clic(b.righe()[0].querySelector('.talos-attesa__azioni').children.find((n) => n.dataset.attesaAzione === 'togli'));
  await poi();
  assert.deepEqual(b.porte, ['invia a', 'togli a']);
  b.legge('a', 'uno');
  assert.equal(b.righe().length, 0, 'letto davvero: esce di nuovo');
  assert.equal(b.lette(), 1);
  assert.equal(b.annunci.at(-1), 'TALOS ha letto il messaggio');
});

test('TORNA-02 — la risposta di una porta non la fa tornare, nemmeno con una revisione uguale, più nuova o assente', (t) => {
  const b = bancoConApp(t);
  const uno = [voce('a', 'uno')];
  b.flusso(10, uno);
  b.legge('a', 'uno');
  b.flusso(11, []);
  for (const revisione of [11, 12, undefined]) {
    b.rotta({ voci: uno, inPausa: false, revisione });
    assert.equal(b.righe().length, 0, `revisione ${revisione}`);
    assert.equal(b.lette(), 1);
  }
});

test('TORNA-03 — una fotografia più vecchia di quella a schermo non la fa tornare e non tocca «Letto»', (t) => {
  const b = bancoConApp(t);
  b.flusso(10, [voce('a', 'uno')]);
  b.legge('a', 'uno');
  b.flusso(11, []);
  b.flusso(10, [voce('a', 'uno')]);
  assert.equal(b.righe().length, 0);
  assert.equal(b.lette(), 1);
  b.rotta({ voci: [voce('a', 'uno')], inPausa: false, revisione: 11 });
  assert.equal(b.righe().length, 0, 'la fotografia scartata non ha sbloccato la voce');
});

test('TORNA-04 — cambio di chat e ritorno: una risposta in ritardo non la riporta, la coda del flusso sì', (t) => {
  const b = bancoConApp(t);
  const uno = [voce('a', 'uno')];
  b.flusso(10, uno);
  b.legge('a', 'uno');
  b.vai('s2');
  b.flusso(3, [voce('z', 'altra chat')]);
  assert.deepEqual(b.parole(), ['altra chat']);
  b.vai('s1');
  b.rotta({ voci: uno, inPausa: false, revisione: 10 });
  assert.equal(b.righe().length, 0);
  b.flusso(12, uno, { inPausa: true });
  assert.deepEqual(b.parole(), ['uno']);
});

test('TORNA-05 — più voci lette insieme: tornano tutte, o solo quella non salvata; il «Letto» delle altre resta', (t) => {
  const tre = [voce('a', 'uno'), voce('b', 'due'), voce('c', 'tre')];
  const tutte = bancoConApp(t);
  tutte.flusso(10, tre);
  for (const v of tre) tutte.legge(v.id, v.testo);
  assert.equal(tutte.lette(), 1);
  tutte.flusso(11, tre, { inPausa: true });
  assert.deepEqual(tutte.parole(), ['uno', 'due', 'tre']);
  assert.equal(tutte.lette(), 0);

  const ultima = bancoConApp(t);
  ultima.flusso(10, tre);
  ultima.legge('a', 'uno');
  ultima.turno('talos', 'ecco');
  ultima.legge('b', 'due');
  ultima.legge('c', 'tre');
  assert.equal(ultima.lette(), 2);
  ultima.flusso(11, [tre[2]], { inPausa: true });
  assert.deepEqual(ultima.parole(), ['tre']);
  assert.equal(ultima.lette(), 1);
  assert.notEqual(ultima.chat.children[0].querySelector('.talos-letto'), null, 'il primo è stato letto davvero');
  ultima.rotta({ voci: tre, inPausa: true, revisione: 11 });
  assert.deepEqual(ultima.parole(), ['tre'], 'le altre due restano lette');
});

test('TORNA-06 — le consegne ricordate hanno un tetto: se ne va la più vecchia, le ultime restano', (t) => {
  const b = bancoConApp(t);
  for (let i = 0; i < 300; i += 1) b.m.consegna([], { codaId: `v${i}`, testo: 'x' });
  b.rotta({ voci: [voce('v0', 'la prima'), voce('v150', 'a metà'), voce('v299', 'l’ultima')], inPausa: false, revisione: 1 });
  assert.deepEqual(b.parole(), ['la prima']);
});

test('TORNA-07 — solo il flusso degli eventi dice che una voce è ancora in coda: nessuna porta lo può dire', () => {
  const chiamate = [...app.matchAll(/(?<!function )applicaStatoCoda\(([^()]*(?:\([^()]*\))?[^()]*)\)/gu)].map((m) => m[1]);
  assert.ok(chiamate.length >= 4, `chiamate trovate: ${chiamate.length}`);
  assert.deepEqual(chiamate.filter((x) => x.includes(',')), ['evento.value, true']);
});

/* ------------------------------------------------------------- gli invii */

test('ATTESA-18 — gli invii in attesa: stesso elenco, la coda col suo id, e chi aspetta un giro non la conta', (t) => {
  const b = banco(t);
  const diretto = { nodo: { mio: true }, consegna: 'diretto' };
  b.invii.push(diretto);
  const elenco = b.invii;
  b.server([voce('a', 'uno'), voce('b', 'due')]);
  b.server([voce('a', 'uno'), voce('b', 'due')]);
  assert.equal(b.invii === elenco, true);
  assert.equal(b.invii.length, 3);
  assert.equal(b.invii.slice(1).map((x) => `${x.id} ${x.stato} ${x.viaCoda}`).join(','), 'a in-attesa true,b in-attesa true');
  assert.equal(inviiSenzaCoda(b.invii).length, 1);
  assert.equal(inviiSenzaCoda(b.invii)[0] === diretto, true);
  allineaInvii(b.invii, []);
  assert.equal(b.invii.length, 1);
});

test('ATTESA-19 — il prossimo che TALOS leggerà e i nodi di chi aspetta', (t) => {
  const b = banco(t);
  assert.equal(b.m.primaInAttesa(), null);
  b.server([voce('a', 'uno'), voce('b', 'due')]);
  assert.equal(b.m.primaInAttesa().id, 'a');
  assert.equal(b.m.nodiInAttesa().length, 2);
  assert.equal(b.m.nodiInAttesa()[1] === b.righe()[1], true);
});

/* ------------------------------------------------------------- l'errore */

async function accoda({ errore }) {
  const da = app.indexOf('async function accodaMessaggioReale(');
  const codice = app.slice(da, app.indexOf('\n  }\n', da) + 4);
  const chiamate = [];
  const detto = (nome) => (...x) => { chiamate.push([nome, ...x]); };
  const cose = {
    state: { realSession: { id: 's1', codaMessaggi: [] } },
    apiPost: async (via, corpo) => { chiamate.push(['post', via, corpo.messaggio]); if (errore) throw errore; return { coda: { voci: [voce('a', corpo.messaggio)], inPausa: false } }; },
    allineaLinguaDellaSessione: async () => {}, paginaBrowserDelMessaggio: () => null, payloadImmagini: (x) => x, tr: (k) => k,
    messaggiInAttesa: { mostra: detto('mostra') }, applicaStatoCoda: detto('coda'), toast: detto('toast'), rimettiInvioFallito: detto('rimetti'),
    annunciaNellaRegioneViva: detto('annuncia'), resumeSession: detto('riprendi'), composerInput: { value: '' },
  };
  const intorno = new Proxy(cose, { has: (_, k) => typeof k === 'string', get: (o, k) => (typeof k !== 'string' ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : () => {}) });
  const funzione = new Function('intorno', `with (intorno) { ${codice}\nreturn accodaMessaggioReale; }`)(intorno);
  await funzione('poi il README', [], null, { testo: 'poi il README', allegati: [] });
  return chiamate;
}

test('ATTESA-20 — accodato: una richiesta alla coda e l’annuncio; rifiutato: il testo torna nel campo', async () => {
  const bene = await accoda({ errore: null });
  assert.equal(bene.map((x) => x[0]).join(','), 'post,coda,annuncia,mostra');
  assert.equal(bene[0][1], '/api/v1/sessions/s1/queue');
  const male = await accoda({ errore: Object.assign(new Error('rete'), { code: 'NETWORK' }) });
  assert.equal(male.map((x) => x[0]).join(','), 'post,toast,rimetti');
  assert.equal(male[2][2].testo, 'poi il README');
});

/* ------------------------------------------------------------- le parole */

test('ATTESA-21 — le parole ci sono in italiano e in inglese, senza trattini lunghi', (t) => {
  const chiavi = ['list.label', 'header.waitingOne', 'header.waitingMany', 'header.waitingNoteOne', 'header.waitingNoteMany', 'header.waitingEndNoteOne', 'header.waitingEndNoteMany', 'composer.liveEnd', 'header.paused', 'header.pausedNoteOne', 'header.pausedNoteMany',
    'action.sendNow', 'action.remove', 'read.at', 'images.one', 'images.many', 'announce.queued', 'announce.readOne', 'announce.readMany', 'announce.removed', 'composer.live', 'composer.stop',
    'edit.open', 'edit.label', 'edit.holds', 'edit.cancel', 'edit.save', 'edit.gone', 'edit.goneNote', 'edit.changedNote', 'edit.reopenNote', 'edit.failed',
    'move.drag', 'move.up', 'move.upTitle', 'move.down', 'move.downTitle', 'move.changedNote', 'move.failed', 'queue.changed', 'announce.moved'];
  const leggi = (lingua) => { inLingua(t, lingua); return chiavi.map((k) => testo(`attesa.${k}`, { n: 2, totale: 3, ora: '09:05' })); };
  const it = leggi('it');
  const en = leggi('en');
  chiavi.forEach((k, i) => {
    assert.equal(it[i].includes(k) || en[i].includes(k), false, `${k} manca`);
    assert.equal(it[i] === en[i], false, `${k} è uguale nelle due lingue`);
    assert.equal(/[\u2013\u2014]/u.test(it[i] + en[i]), false, k);
  });
});
