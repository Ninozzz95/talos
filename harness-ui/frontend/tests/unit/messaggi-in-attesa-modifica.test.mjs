/* Riga 316, lotto N2d (24/12/2026): correggere e spostare un messaggio che aspetta. Il componente gira sul DOM finto dei blocchi contro un
   server finto che segue il contratto del lotto N1d: `revisione`, `/queue/modifica`, `/queue/riordina`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clic, documento, orologio } from './aiuto-dom-blocchi.mjs';
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js';
import { normalizzaStatoCoda } from '../../src/components/coda-messaggi.js';
import { creaMessaggiInAttesa } from '../../src/components/messaggi-in-attesa.js';
import { ApiError, publicProblem } from '../../src/services/api-client.ts';

const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');

/* Quello che al DOM finto dei blocchi manca; come nel browser, togliere o spostare un nodo gli fa perdere il fuoco. */
const Nodo = Object.getPrototypeOf(documento().body);
const togliNodo = Nodo.remove;
const vicino = (n, passi) => { const f = n.parentNode?.children ?? []; return f[f.indexOf(n) + passi] ?? null; };
const nuovi = {
  previousElementSibling: { get() { return vicino(this, -1); } },
  nextElementSibling: { get() { return vicino(this, 1); } },
  after: { value(n) { const p = this.parentNode; if (n.parentNode) n.remove(); p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); n.parentNode = p; } },
  insertBefore: { value(n, prima) { if (prima) prima.before(n); else this.append(n); return n; } },
  remove: { value() { // il cursore di un campo staccato non è garantito: qui torna all'inizio, il caso peggiore
    const d = this.ownerDocument;
    const attivo = d.activeElement;
    if (attivo && this.contains(attivo)) { d.activeElement = d.body; if ('selectionStart' in attivo) attivo.setSelectionRange(0, 0); }
    togliNodo.call(this);
  } },
  setSelectionRange: { value(da, a) { this.selectionStart = da; this.selectionEnd = a; } },
  offsetTop: { get() { return (this.parentNode?.children.indexOf(this) ?? 0) * 50; } },
  offsetWidth: { get() { return 400; } },
  animate: { value(passi, tempi) { (this.ownerDocument.scivolate ??= []).push(`${this.dataset.id} ${passi[0].transform} ${tempi.duration}`); } },
};
for (const [nome, d] of Object.entries(nuovi)) Object.defineProperty(Nodo, nome, { configurable: true, ...d });

const poi = async () => { for (let i = 0; i < 6; i += 1) await new Promise((ok) => setImmediate(ok)); };
const voce = (id, testo, altro = {}) => ({ id, testo, immagini: 0, ...altro });
const rifiuto = (code, altro = {}) => new ApiError(publicProblem({ code, message: 'refused', ...altro }), 409);
const tasto = (n, key, altro = {}) => {
  const evento = Object.assign(new Event('keydown', { bubbles: true, cancelable: true }), { key, altKey: false, isComposing: false, ...altro });
  n.dispatchEvent(evento);
  return evento;
};

/** Il server del contratto: tiene la coda, la revisione e chi sta modificando; `prossimo` è un rifiuto da dare alla prossima richiesta. */
function serverFinto(voci) {
  const s = { voci, revisione: 7, inPausa: false, segno: undefined, chiamate: [], prossimo: null, ferma: null };
  s.coda = () => structuredClone({ voci: s.voci, inPausa: s.inPausa, revisione: s.revisione });
  s.cambia = (nuove) => { s.voci = nuove; s.revisione += 1; };
  s.richiedi = async (id, rotta, corpo) => {
    s.chiamate.push({ id, rotta, ...structuredClone(corpo) });
    if (s.ferma) await s.ferma;
    if (s.prossimo) { const e = s.prossimo; s.prossimo = null; throw e; }
    if (rotta === 'modifica') {
      const mia = s.voci.find((v) => v.id === corpo.id);
      if (!mia) throw rifiuto('queue-message-gone', { coda: s.coda() });
      if (corpo.revisione !== s.revisione) throw rifiuto('queue-changed', { coda: s.coda() });
      if (corpo.azione === 'apri') s.cambia(s.voci.map((v) => (v === mia ? { ...v, inModifica: true } : v)));
      if (corpo.azione === 'annulla') s.cambia(s.voci.map((v) => (v === mia ? { ...v, inModifica: undefined } : v)));
      if (corpo.azione === 'salva') s.cambia(s.voci.map((v) => (v === mia ? voce(v.id, corpo.testo) : v)));
      return { coda: s.coda(), ...(corpo.azione === 'apri' && s.segno ? { segno: s.segno } : {}) };
    }
    if (corpo.revisione !== s.revisione) throw rifiuto('queue-changed', { coda: s.coda() });
    const ordine = [...corpo.ids];
    s.cambia(s.voci.map((v) => (v.origine ? v : s.voci.find((x) => x.id === ordine[0] && ordine.shift()))));
    return { coda: s.coda() };
  };
  s.azioni = () => s.chiamate.map((c) => c.azione ?? c.rotta).join(' ');
  return s;
}

function banco(t, voci, { lingua = 'it', conPorte = true } = {}) {
  const prima = linguaCorrenteDiT();
  impostaLingua(lingua);
  t.after(() => impostaLingua(prima));
  const d = documento();
  const chat = d.createElement('main');
  const campo = d.createElement('textarea');
  d.body.append(chat, campo);
  const s = serverFinto(voci);
  const o = orologio();
  const b = { d, chat, campo, s, o, annunci: [], avvisi: [], composti: [], risaliti: [], sessione: 's1' };
  d.addEventListener('keydown', (e) => b.risaliti.push(e.key)); // più in alto, Esc ferma il giro
  b.mostra = (coda, sessione = b.sessione) => { b.sessione = sessione; b.m.disegna(normalizzaStatoCoda(coda), { sessioneId: sessione }); };
  b.m = creaMessaggiInAttesa({
    documento: d,
    colonna: () => chat,
    annuncia: (x) => b.annunci.push(x),
    fuocoDiRiserva: () => campo.focus(),
    timer: o.timer,
    modifica: conPorte ? {
      richiedi: s.richiedi,
      applicaCoda: (id, coda) => { if (id === b.sessione) b.mostra(coda); },
      alCompositore: (x) => { b.composti.push(x); campo.focus(); },
      avvisa: (titolo, nota) => b.avvisi.push(nota === undefined ? titolo : `${titolo} | ${nota}`),
    } : null,
  });
  b.arriva = () => b.mostra(s.coda());
  b.gruppo = () => d.body.querySelector('.talos-attesa');
  b.righe = () => b.gruppo().querySelectorAll('.talos-attesa__riga');
  b.riga = (id) => b.righe().find((r) => r.dataset.id === id);
  b.ordine = () => b.righe().map((r) => r.dataset.id).join(' ');
  b.testo = (id) => b.riga(id).querySelector('.talos-attesa__testo').textContent;
  b.azione = (id, nome) => b.riga(id).querySelector('.talos-attesa__azioni').children.find((n) => n.dataset.attesaAzione === nome);
  b.maniglia = (id) => b.riga(id).querySelector('.talos-attesa__maniglia');
  b.aVista = (id) => b.riga(id).querySelector('.talos-attesa__azioni').children.filter((n) => !n.hidden).map((n) => n.dataset.attesaAzione ?? 'maniglia').join(' ');
  b.scrivo = () => b.gruppo()?.querySelector('.talos-attesa__campo') ?? null;
  b.tasti = () => b.gruppo().querySelectorAll('.talos-attesa__tasto'); // Annulla, Salva
  b.apri = async (id) => { clic(b.azione(id, 'modifica')); await poi(); return b.scrivo(); };
  b.arriva();
  return b;
}
const tre = () => [voce('a', 'uno'), voce('b', 'due'), voce('c', 'tre')];

/* ------------------------------------------------------------- che cosa si vede */

test('MODIFICA-01: ogni voce della persona ha le azioni del disegno, nel suo ordine; la prima non sale e l’ultima non scende', (t) => {
  const b = banco(t, tre());
  assert.equal(b.aVista('b'), 'maniglia su giu modifica togli invia');
  assert.equal(['a', 'b', 'c'].map((id) => b.azione(id, 'su').disabled).join(' '), 'true false false');
  assert.equal(['a', 'b', 'c'].map((id) => b.azione(id, 'giu').disabled).join(' '), 'false false true');
  assert.equal(b.azione('b', 'su').title, 'Sposta su (Alt+↑)');
  assert.equal(b.azione('b', 'su').getAttribute('aria-label'), 'Sposta su');
  assert.equal(b.azione('b', 'giu').title, 'Sposta giù (Alt+↓)');
  assert.equal(b.azione('b', 'modifica').getAttribute('aria-label'), 'Modifica');
  assert.equal(b.maniglia('b').title, 'Trascina per spostare');
  assert.equal(b.maniglia('b').getAttribute('aria-hidden'), 'true');
});

test('MODIFICA-02: agenti, Workflow e comandi non si modificano né si spostano, e non contano per le frecce', (t) => {
  const b = banco(t, [voce('g', 'esito', { origine: 'delega', childId: 'x' }), voce('a', 'uno'), voce('w', 'fatto', { origine: 'workflow', runId: 'r' }), voce('f', 'finito', { origine: 'sfondo', toolCallId: 'z' })]);
  assert.equal(b.aVista('g'), 'togli invia');
  assert.equal(b.aVista('w'), 'togli invia');
  assert.equal(b.aVista('f'), 'togli invia');
  assert.equal(b.aVista('a'), 'modifica togli invia');
  b.s.cambia([...b.s.voci, voce('b', 'due')]);
  b.arriva();
  assert.equal(b.aVista('a'), 'maniglia su giu modifica togli invia');
  assert.equal(b.azione('a', 'su').disabled, true);
  assert.equal(b.azione('b', 'giu').disabled, true);
});

test('MODIFICA-02B: in pausa la risposta in ritardo a una carta si vede con la sua etichetta e ha solo «Invia ora»; a coda viva non c’è', (t) => {
  const TARDIVE = [['d', 'risposta-domanda', 'La tua risposta a una domanda è in attesa'], ['p', 'risposta-permesso', 'La tua risposta a un permesso è in attesa'], ['q', 'risposta-piano', 'La tua scelta sul piano è in attesa']];
  const b = banco(t, tre());
  const voci = [...TARDIVE.map(([id, origine]) => voce(id, 'Scritto per il modello', { origine, requestId: `r-${id}` })), ...tre()];
  b.mostra({ voci, inPausa: true, revisione: 50 });
  assert.equal(b.ordine(), 'd p q a b c');
  for (const [id, , parole] of TARDIVE) {
    assert.equal(b.testo(id), parole);
    assert.equal(b.aVista(id), 'invia');
  }
  assert.equal(b.aVista('b'), 'maniglia su giu modifica togli invia', 'i messaggi della persona restano com’erano');
  assert.equal(b.azione('a', 'su').disabled, true, 'e non contano per le frecce');
  assert.equal(b.d.body.textContent.includes('Scritto per il modello'), false);
  b.mostra({ voci, inPausa: false, revisione: 51 });
  assert.equal(b.ordine(), 'a b c');
});

test('MODIFICA-03: un server senza `revisione`, o una pagina senza porte, non mostra né Modifica né Sposta', (t) => {
  const b = banco(t, tre());
  const { voci } = b.s.coda();
  b.mostra({ voci, inPausa: false });
  assert.equal(b.aVista('b'), 'togli invia');
  assert.equal(tasto(b.azione('b', 'togli'), 'ArrowUp', { altKey: true }).defaultPrevented, false);
  const senza = banco(t, tre(), { conPorte: false });
  assert.equal(senza.aVista('b'), 'togli invia');
});

/* ------------------------------------------------------------- l'editor */

test('MODIFICA-04: si apre al suo posto col testo e il fuoco, rinnova finché è aperto, salva e torna su «Modifica»', async (t) => {
  const b = banco(t, tre());
  const campo = await b.apri('b');
  assert.equal(campo.value, 'due');
  assert.equal(campo.getAttribute('aria-label'), 'Modifica il messaggio');
  assert.equal(b.d.activeElement === campo, true);
  assert.equal(`${campo.selectionStart} ${campo.selectionEnd}`, '3 3');
  assert.equal(b.riga('b').contains(campo), true);
  assert.equal(b.riga('b').querySelector('.talos-attesa__bolla').hidden, true);
  assert.equal(b.riga('b').querySelector('.talos-attesa__azioni').hidden, true);
  assert.equal('inModifica' in b.riga('b').dataset, true);
  assert.equal(b.riga('b').querySelector('.talos-attesa__piede').children.map((n) => n.textContent).join(' | '), 'TALOS aspetta che tu salvi | Annulla | Salva');
  assert.deepEqual(b.s.chiamate, [{ id: 'b', rotta: 'modifica', revisione: 7, azione: 'apri' }]);

  b.o.avanza(19_999); await poi();
  assert.equal(b.s.azioni(), 'apri');
  b.o.avanza(1); await poi();
  b.o.avanza(20_000); await poi();
  assert.equal(b.s.azioni(), 'apri rinnova rinnova');

  campo.value = '  due, ma in inglese \n';
  clic(b.tasti()[1]); await poi();
  assert.deepEqual(b.s.chiamate.at(-1), { id: 'b', rotta: 'modifica', revisione: 8, azione: 'salva', testo: 'due, ma in inglese' });
  assert.equal(b.scrivo(), null);
  assert.equal(b.testo('b'), 'due, ma in inglese');
  assert.equal(b.riga('b').querySelector('.talos-attesa__azioni').hidden, false);
  assert.equal('inModifica' in b.riga('b').dataset, false);
  assert.equal(b.d.activeElement === b.azione('b', 'modifica'), true);
  assert.equal(b.o.attese(), 0);
  assert.equal(b.avvisi.length, 0);
});

test('MODIFICA-05: il segno che il server dà con «apri» torna in ogni richiesta di quella modifica', async (t) => {
  const b = banco(t, tre());
  b.s.segno = 'opaco-1';
  const campo = await b.apri('a');
  b.o.avanza(20_000); await poi();
  campo.value = 'uno bis';
  clic(b.tasti()[1]); await poi();
  assert.equal(b.s.chiamate.map((c) => `${c.azione}:${c.segno}`).join(' '), 'apri:undefined rinnova:opaco-1 salva:opaco-1');
});

test('MODIFICA-06: Annulla ed Esc chiudono senza cambiare; Esc non arriva a chi ferma il giro, e durante l’IME non chiude', async (t) => {
  const b = banco(t, tre());
  let campo = await b.apri('b');
  campo.value = 'altro';
  assert.equal(tasto(campo, 'Escape', { isComposing: true }).defaultPrevented, false);
  assert.equal(b.scrivo() === campo, true);
  assert.equal(tasto(campo, 'Escape').defaultPrevented, true);
  assert.equal(b.scrivo(), null);
  assert.equal(b.risaliti.length, 0);
  assert.equal(b.d.activeElement === b.azione('b', 'modifica'), true);
  await poi();
  campo = await b.apri('b');
  assert.equal(campo.value, 'due');
  campo.value = 'altro ancora';
  clic(b.tasti()[0]); await poi();
  assert.equal(b.s.azioni(), 'apri annulla apri annulla');
  assert.equal(b.testo('b'), 'due');
  assert.equal(b.d.activeElement === b.azione('b', 'modifica'), true);
  assert.equal(b.o.attese(), 0);
});

test('MODIFICA-07: «annulla» parte solo dopo la risposta ad «apri», con la revisione nuova', async (t) => {
  const b = banco(t, tre());
  let libera;
  b.s.ferma = new Promise((ok) => { libera = ok; });
  const campo = await b.apri('b');
  tasto(campo, 'Escape'); await poi();
  assert.equal(b.s.azioni(), 'apri');
  b.s.ferma = null; libera(); await poi();
  assert.equal(b.s.chiamate.map((c) => `${c.azione} ${c.revisione}`).join(','), 'apri 7,annulla 8');
  assert.equal(b.scrivo(), null);
  assert.equal(b.o.attese(), 0);
});

test('MODIFICA-08: testo vuoto o uguale: non si salva niente, si annulla', async (t) => {
  const b = banco(t, tre());
  let campo = await b.apri('b');
  campo.value = '   ';
  clic(b.tasti()[1]); await poi();
  campo = await b.apri('b');
  campo.value = ' due ';
  clic(b.tasti()[1]); await poi();
  assert.equal(b.s.azioni(), 'apri annulla apri annulla');
  assert.equal(b.testo('b'), 'due');
});

test('MODIFICA-09: un aggiornamento della coda non chiude l’editor e non perde testo, cursore né fuoco', async (t) => {
  const b = banco(t, tre());
  const campo = await b.apri('b');
  campo.value = 'due a metà';
  campo.setSelectionRange(2, 5);
  b.s.cambia([voce('c', 'tre'), b.s.voci[1], voce('d', 'quattro')]);
  b.arriva();
  assert.equal(b.ordine(), 'c b d');
  b.s.cambia([b.s.voci[1], b.s.voci[0], b.s.voci[2]]);
  b.arriva();
  assert.equal(b.ordine(), 'b c d');
  assert.equal(b.scrivo() === campo, true);
  assert.equal(campo.value, 'due a metà');
  assert.equal(`${campo.selectionStart} ${campo.selectionEnd}`, '2 5');
  assert.equal(b.d.activeElement === campo, true);
  assert.equal(b.composti.length + b.avvisi.length, 0);
});

test('MODIFICA-10: il messaggio letto mentre lo si corregge: il testo nuovo va nel compositore e lo si dice', async (t) => {
  const b = banco(t, tre());
  const campo = await b.apri('b');
  campo.value = 'due nuovo';
  b.mostra({ ...b.s.coda(), voci: b.m.consegna(b.s.coda().voci, { codaId: 'b' }) }); await poi();
  assert.equal(b.scrivo(), null);
  assert.equal(b.composti.join('|'), 'due nuovo');
  assert.equal(b.avvisi.join('|'), 'Il messaggio non è più in attesa | Il testo nuovo è nella casella di scrittura.');
  assert.equal(b.d.activeElement === b.campo, true);
  assert.equal(b.o.attese(), 0);
});

test('MODIFICA-11: letto senza che il testo fosse cambiato: niente nel compositore, il fuoco non si perde', async (t) => {
  const b = banco(t, tre());
  await b.apri('b');
  b.s.cambia([voce('a', 'uno')]);
  b.arriva(); await poi();
  assert.equal(b.scrivo(), null);
  assert.equal(b.composti.length + b.avvisi.length, 0);
  assert.equal(b.d.activeElement === b.campo, true);
});

test('MODIFICA-12: salvataggio e rinnovo rifiutati perché già letto (come codice o come motivo): il testo va nel compositore', async (t) => {
  const b = banco(t, tre());
  let campo = await b.apri('b');
  campo.value = 'due nuovo';
  b.s.prossimo = rifiuto('queue-message-gone');
  clic(b.tasti()[1]); await poi();
  campo = await b.apri('a');
  campo.value = 'uno nuovo';
  b.s.prossimo = rifiuto('CONFLICT', { reason: 'queue-message-gone' });
  b.o.avanza(20_000); await poi();
  assert.equal(b.composti.join('|'), 'due nuovo|uno nuovo');
  assert.equal(b.avvisi.length, 2);
  assert.equal(b.scrivo(), null);
});

test('MODIFICA-13: salvato e letto subito dopo: il testo è già arrivato a TALOS, nel compositore non torna', async (t) => {
  const b = banco(t, tre());
  const campo = await b.apri('b');
  campo.value = 'due nuovo';
  let libera;
  b.s.ferma = new Promise((ok) => { libera = ok; });
  clic(b.tasti()[1]); await poi();
  assert.equal(campo.readOnly, true);
  assert.equal(b.tasti()[1].disabled, true);
  clic(b.tasti()[1]); clic(b.tasti()[0]); await poi();
  b.mostra({ ...b.s.coda(), voci: [voce('a', 'uno')] }); // la lettura arriva prima della risposta
  b.s.ferma = null; libera(); await poi();
  assert.equal(b.s.azioni(), 'apri salva');
  assert.equal(b.composti.length + b.avvisi.length, 0);
  assert.equal(b.scrivo(), null);
});

test('MODIFICA-14: `queue-changed` al salvataggio: si ridisegna, lo si dice, il testo resta; salvare di nuovo riesce', async (t) => {
  const b = banco(t, tre());
  const campo = await b.apri('b');
  campo.value = 'due nuovo';
  b.s.cambia([...b.s.voci, voce('d', 'quattro')]); // la finestra non lo sa ancora
  clic(b.tasti()[1]); await poi();
  assert.equal(b.ordine(), 'a b c d');
  assert.equal(b.avvisi.join('|'), 'La coda è cambiata | Controlla e salva di nuovo.');
  assert.equal(b.scrivo() === campo, true);
  assert.equal(`${campo.value} ${campo.readOnly} ${b.tasti()[1].disabled}`, 'due nuovo false false');
  clic(b.tasti()[1]); await poi();
  assert.equal(b.testo('b'), 'due nuovo');
  assert.equal(b.avvisi.length, 1);
});

test('MODIFICA-15: `queue-changed` all’apertura, al rinnovo o all’annullamento si ripete una volta, senza disturbare', async (t) => {
  const b = banco(t, tre());
  b.s.cambia([...b.s.voci]);
  const campo = await b.apri('b');
  assert.equal(b.s.chiamate.map((c) => `${c.azione} ${c.revisione}`).join(','), 'apri 7,apri 8');
  assert.equal(b.scrivo() === campo, true);
  b.s.cambia([...b.s.voci]);
  b.o.avanza(20_000); await poi();
  assert.equal(b.s.chiamate.slice(2).map((c) => `${c.azione} ${c.revisione}`).join(','), 'rinnova 9,rinnova 10');
  assert.equal(b.avvisi.length, 0);
});

test('MODIFICA-16: cambio di chat a metà: il testo non finisce nell’altra chat, il server vecchio è liberato, al ritorno c’è ancora', async (t) => {
  const b = banco(t, tre());
  const campo = await b.apri('b');
  campo.value = 'due a metà';
  b.mostra({ voci: [], inPausa: false }); // l'azzeramento arriva con l'id di prima
  b.mostra({ voci: [voce('z', 'altra')], inPausa: false, revisione: 1 }, 's2'); await poi();
  assert.equal(b.composti.length + b.avvisi.length, 0);
  assert.equal(b.scrivo(), null);
  assert.equal(b.o.attese(), 0);
  assert.equal(`${b.s.chiamate.at(-1).azione} ${b.s.chiamate.at(-1).id}`, 'annulla b');
  assert.equal(b.ordine(), 'z'); // la risposta della chat di prima non tocca questa
  b.mostra(b.s.coda(), 's1');
  assert.equal(b.testo('b'), 'due');
  assert.equal((await b.apri('b')).value, 'due a metà');
});

test('MODIFICA-17: apertura rifiutata (un’altra finestra, la rete): lo si dice, il testo già scritto resta per la prossima', async (t) => {
  const b = banco(t, tre());
  let libera;
  b.s.ferma = new Promise((ok) => { libera = ok; });
  b.s.prossimo = rifiuto('queue-message-busy');
  const campo = await b.apri('b');
  campo.value = 'due a metà';
  b.s.ferma = null; libera(); await poi();
  assert.equal(b.scrivo(), null);
  assert.equal(b.avvisi.join('|'), 'Messaggio non modificato'); // N1e: un codice sconosciuto dà solo il titolo, mai il testo del nucleo
  assert.equal(b.d.activeElement === b.azione('b', 'modifica'), true);
  assert.equal(b.o.attese(), 0);
  assert.equal((await b.apri('b')).value, 'due a metà');
});

test('MODIFICA-18: un editor solo: aprirne un altro libera il primo e ne tiene il testo', async (t) => {
  const b = banco(t, tre());
  (await b.apri('a')).value = 'uno a metà';
  const campo = await b.apri('c');
  assert.equal(b.gruppo().querySelectorAll('.talos-attesa__campo').length, 1);
  assert.equal(campo.value, 'tre');
  assert.equal(b.s.chiamate.filter((c) => c.azione === 'annulla').map((c) => c.id)[0], 'a');
  assert.equal(b.s.coda().voci.filter((v) => v.inModifica).map((v) => v.id).join(' '), 'c');
  assert.equal(b.scrivo() === campo, true);
});

test('MODIFICA-19: con gli allegati si corregge la frase scritta, non il testo composto per il modello', async (t) => {
  const b = banco(t, [voce('a', 'guarda\n\n[allegato: note.md]', { bolla: { testo: 'guarda', allegati: [{ nome: 'note.md', tipo: 'file' }] } })]);
  assert.equal((await b.apri('a')).value, 'guarda');
});

/* ------------------------------------------------------------- lo spostamento */

test('SPOSTA-01: giù e su per id, con tutte e sole le voci della persona; quella dell’agente resta al suo posto', async (t) => {
  const b = banco(t, [voce('a', 'uno'), voce('g', 'esito', { origine: 'delega', childId: 'x' }), voce('b', 'due'), voce('c', 'tre')]);
  b.azione('a', 'giu').focus();
  clic(b.azione('a', 'giu')); await poi();
  assert.deepEqual(b.s.chiamate, [{ id: 's1', rotta: 'riordina', revisione: 7, ids: ['b', 'a', 'c'] }]);
  assert.equal(b.ordine(), 'b g a c');
  assert.equal(b.annunci.join('|'), 'Messaggio spostato: 2 di 3');
  assert.equal(b.d.activeElement === b.azione('a', 'giu'), true);
  clic(b.azione('a', 'giu')); await poi();
  assert.equal(b.ordine(), 'b g c a');
  assert.equal(b.d.activeElement === b.azione('a', 'modifica'), true); // in fondo la freccia è spenta
  clic(b.azione('a', 'su')); await poi();
  assert.equal(b.ordine(), 'b g a c');
});

test('SPOSTA-02: Alt+frecce da ogni azione della riga; due colpi di fila fanno due passi; senza Alt niente', async (t) => {
  const b = banco(t, tre());
  const togli = b.azione('c', 'togli');
  togli.focus();
  assert.equal(tasto(togli, 'ArrowUp').defaultPrevented, false);
  assert.equal(tasto(togli, 'ArrowUp', { altKey: true }).defaultPrevented, true);
  tasto(togli, 'ArrowUp', { altKey: true }); await poi();
  assert.equal(b.ordine(), 'c a b');
  assert.equal(b.s.chiamate.map((c) => `${c.revisione}:${c.ids.join('')}`).join(' '), '7:acb 8:cab');
  assert.equal(b.annunci.join('|'), 'Messaggio spostato: 2 di 3|Messaggio spostato: 1 di 3');
  tasto(b.azione('c', 'modifica'), 'ArrowUp', { altKey: true }); await poi();
  assert.equal(b.s.chiamate.length, 2);
});

test('SPOSTA-03: chi nel frattempo scrive altrove non perde il fuoco', async (t) => {
  const b = banco(t, tre());
  clic(b.azione('a', 'giu'));
  b.campo.focus(); await poi();
  assert.equal(b.ordine(), 'b a c');
  assert.equal(b.d.activeElement === b.campo, true);
});

test('SPOSTA-04: si trascina dalla maniglia; la riga che riceve si accende; una voce di un agente non riceve', async (t) => {
  const b = banco(t, [voce('g', 'esito', { origine: 'delega', childId: 'x' }), ...tre()]);
  const evento = (nome, n) => { const e = new Event(nome, { bubbles: true, cancelable: true }); n.dispatchEvent(e); return e; };
  assert.equal(b.maniglia('c').getAttribute('draggable'), 'true');
  evento('dragstart', b.maniglia('c'));
  assert.equal(b.riga('c').classList.contains('talos-attesa__riga--presa'), true);
  assert.equal(evento('dragover', b.riga('g')).defaultPrevented, false);
  assert.equal(evento('dragover', b.riga('a')).defaultPrevented, true);
  assert.equal(b.riga('a').classList.contains('talos-attesa__riga--sopra'), true);
  assert.equal(evento('drop', b.riga('a')).defaultPrevented, true);
  evento('dragend', b.maniglia('c')); await poi();
  assert.equal(b.ordine(), 'g c a b');
  assert.equal(b.gruppo().querySelectorAll('.talos-attesa__riga--presa').length + b.gruppo().querySelectorAll('.talos-attesa__riga--sopra').length, 0);
  assert.equal(evento('dragover', b.riga('a')).defaultPrevented, false); // un file trascinato nella chat non è affar suo
});

test('SPOSTA-05: `queue-changed`: si vede la coda di adesso, lo si dice, e nessun annuncio di uno spostamento mai avvenuto', async (t) => {
  const b = banco(t, tre());
  b.s.cambia([voce('b', 'due'), voce('c', 'tre')]);
  clic(b.azione('a', 'giu')); await poi();
  assert.equal(b.ordine(), 'b c');
  assert.equal(b.avvisi.join('|'), 'La coda è cambiata | Vedi l\'ordine di adesso.');
  assert.equal(b.annunci.length, 0);
  b.s.prossimo = new Error('rete');
  clic(b.azione('b', 'giu')); await poi();
  assert.equal(b.ordine(), 'b c');
  assert.equal(b.avvisi.at(-1), 'Messaggio non spostato');
});

test('RIFIUTI-CODA (N1e): modifica, salvataggio e spostamento dicono il motivo dal codice; un ordine incompleto è una coda cambiata', async (t) => {
  const b = banco(t, tre());
  b.s.prossimo = rifiuto('SESSION_NOT_READY', { reason: 'queue-message-edited-elsewhere' });
  await b.apri('b');
  assert.equal(b.avvisi.at(-1), 'Messaggio non modificato | Questo messaggio è già aperto in modifica in un\'altra finestra');
  const campo = await b.apri('b');
  campo.value = 'due nuovo';
  b.s.prossimo = rifiuto('SESSION_NOT_READY', { reason: 'queue-change-not-saved-to-disk' });
  clic(b.tasti()[1]); await poi();
  assert.equal(b.avvisi.at(-1), 'Messaggio non modificato | Non è stato possibile salvare su disco la modifica alla coda: il messaggio resta com\'era. Riprova.');
  b.s.prossimo = rifiuto('SESSION_NOT_READY', { reason: 'queue-message-in-edit' });
  clic(b.azione('a', 'giu')); await poi();
  assert.equal(b.avvisi.at(-1), 'Messaggio non spostato | Stai modificando questo messaggio: prima salva o annulla la modifica');
  b.s.prossimo = rifiuto('QUERY_INVALID', { reason: 'queue-order-incomplete', coda: b.s.coda() });
  clic(b.azione('a', 'giu')); await poi();
  assert.equal(b.avvisi.at(-1), 'La coda è cambiata | Vedi l\'ordine di adesso.');
});

test('SPOSTA-06: una voce già in partenza non si vede, ma il server la conta: resta davanti', async (t) => {
  const b = banco(t, tre());
  b.m.parte('a');
  b.arriva();
  assert.equal(b.ordine(), 'b c');
  clic(b.azione('b', 'giu')); await poi();
  assert.equal(b.s.chiamate[0].ids.join(' '), 'a c b');
  assert.equal(b.ordine(), 'c b');
});

test('SPOSTA-07: le righe scivolano al posto nuovo; con meno movimento no', async (t) => {
  const b = banco(t, tre());
  clic(b.azione('a', 'giu')); await poi();
  assert.equal(b.d.scivolate.join('|'), 'b translateY(50px) 160|a translateY(-50px) 160');
  b.d.scivolate = [];
  b.d.defaultView = { matchMedia: (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) };
  clic(b.azione('a', 'su')); await poi();
  assert.equal(b.ordine(), 'a b c');
  assert.equal(b.d.scivolate.length, 0);
});

test('SPOSTA-08: si sposta anche mentre si corregge: l’editor resta aperto col testo e il fuoco', async (t) => {
  const b = banco(t, tre());
  const campo = await b.apri('b');
  campo.value = 'due a metà';
  tasto(campo, 'ArrowUp', { altKey: true }); await poi();
  assert.equal(b.ordine(), 'b a c');
  assert.equal(`${b.scrivo() === campo} ${campo.value} ${b.d.activeElement === campo}`, 'true due a metà true');
});

/* ------------------------------------------------------------- i dati e i pezzi di app.js */

test('CODA-REVISIONE: `revisione` e `inModifica` passano solo se il server li manda; la coda accanto a un rifiuto arriva alla pagina', () => {
  assert.equal('revisione' in normalizzaStatoCoda({ voci: [voce('a', 'uno')] }), false);
  assert.equal('revisione' in normalizzaStatoCoda({ voci: [], revisione: '3' }), false);
  const { voci, revisione } = normalizzaStatoCoda({ voci: [voce('a', 'uno', { inModifica: true }), voce('b', 'due', { inModifica: 'si' })], revisione: 0 });
  assert.equal(revisione, 0);
  assert.equal(voci.map((v) => v.inModifica).join(' '), 'true ');
  assert.equal(rifiuto('queue-changed', { coda: { revisione: 4 } }).problem.coda.revisione, 4);
  assert.equal('coda' in publicProblem({ code: 'x', message: 'y', coda: 'no' }), false);
});

test('LETTO-RICARICA: dalla storia rigiocata, `app.js` passa l’evento intero e l’ora torna quella vera; senza `timestamp` niente ora', (t) => {
  const da = app.indexOf('state.realSession.codaMessaggi = messaggiInAttesa.consegna(');
  const corpo = app.slice(da, app.indexOf('mostraAttesaRisposta();', da)).replace(/\bbreak;/gu, 'return;');
  const caso = new Function('evento', 'state', 'messaggiInAttesa', 'renderizzaBannerCoda', 'mostraRisultatoDelega', 'mostraDialogoAgente', 'nascondiAttesaRisposta', 'appendUserFollowUp', 'bollaRigiocata', corpo);
  const b = banco(t, []);
  const rigioca = (evento) => {
    const turno = b.d.createElement('article');
    b.chat.append(turno);
    caso(JSON.parse(JSON.stringify(evento)), { realSession: { codaMessaggi: [], inRigiocata: true } }, b.m, () => {}, () => false, () => false, () => {}, () => turno, () => null);
    b.chat.append(b.d.createElement('article'));
    return turno.querySelector('.talos-letto')?.textContent ?? null;
  };
  assert.equal(rigioca({ type: 'QueuedMessageDelivered', codaId: 'a', testo: 'uno', timestamp: new Date(2026, 11, 24, 9, 5).getTime() }), 'Letto da TALOS alle 09:05');
  assert.equal(rigioca({ type: 'QueuedMessageDelivered', codaId: 'b', testo: 'due' }), null);
  assert.equal(b.annunci.length, 0);
});

test('INVIA-ORA: a giro vivo nessun avviso; la coda è quella della risposta e la voce esce con la lettura', async () => {
  const da = app.indexOf('async function inviaOraDallaCoda(voce)');
  const codice = app.slice(da, app.indexOf('\n  }\n', da) + 4);
  const avvisi = [];
  const code = [];
  const state = { realSession: { id: 's1' } };
  const dentro = { state, runRealeAttivo: () => true, tr: (k) => k, toast: (...x) => avvisi.push(x.join(' ')), applicaStatoCoda: (c) => code.push(c), apiPost: async (via, corpo) => ({ coda: { via, corpo } }) };
  const invia = new Function(...Object.keys(dentro), `${codice}; return inviaOraDallaCoda;`)(...Object.values(dentro));
  await invia({ id: 'a', testo: 'uno' });
  assert.equal(avvisi.length, 0);
  assert.deepEqual(code, [{ via: '/api/v1/sessions/s1/queue/invia', corpo: { id: 'a' } }]);
});

test('PORTE: `app.js` manda alle rotte del contratto e applica la coda solo alla chat a schermo', async () => {
  const da = app.indexOf('modifica: { richiedi:');
  const codice = app.slice(da + 'modifica: '.length, app.indexOf('\n  });', da)).replace(/,\s*$/u, '');
  const code = [];
  const dentro = { state: { realSession: { id: 's 1' } }, toast: () => {}, applicaStatoCoda: (c) => code.push(c), preparaCommentoNelComposer: 'compositore', apiPost: (via, corpo) => `${via} ${corpo.azione}` };
  const porte = new Function(...Object.keys(dentro), `return ${codice};`)(...Object.values(dentro));
  assert.equal(porte.richiedi('s 1', 'modifica', { azione: 'apri' }), '/api/v1/sessions/s%201/queue/modifica apri');
  assert.equal(porte.alCompositore, 'compositore');
  porte.applicaCoda('altra', 1);
  porte.applicaCoda('s 1', 2);
  assert.deepEqual(code, [2]);
});

test('LINGUA: in inglese le stesse parole, tasti, annuncio e avvisi', async (t) => {
  const b = banco(t, tre(), { lingua: 'en' });
  assert.equal(b.azione('b', 'giu').title, 'Move down (Alt+↓)');
  const campo = await b.apri('b');
  assert.equal(b.riga('b').querySelector('.talos-attesa__piede').children.map((n) => n.textContent).join(' | '), 'TALOS waits until you save | Cancel | Save');
  tasto(campo, 'Escape'); await poi();
  clic(b.azione('b', 'su')); await poi();
  assert.equal(b.annunci.join('|'), 'Message moved: 1 of 3');
});
