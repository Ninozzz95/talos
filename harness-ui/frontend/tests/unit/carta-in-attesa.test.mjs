/*
 * 27/12/2026 — the card that waits for the person is visible (`src/components/carta-in-attesa.js`). The pure arithmetic and the wiring,
 * on the fake DOM of the blocks; the real page is `tests/browser/carta-permesso-visibile.spec.mjs`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documento } from './aiuto-dom-blocchi.mjs';
import { aggiornaPiedeChat } from '../../src/components/chat-foot.js';
import { creaVistaDellaCarta, eCartaCheAspetta, elencoInUnaRiga, postoDellaCarta } from '../../src/components/carta-in-attesa.js';

test('CARTA-U1 the card fits under the pinned question: whole, right under it', () => {
  /* view 500, question 120, card 228 at 1000: the head sits 8 px under the question */
  assert.deepEqual(postoDellaCarta({ cima: 1000, altezza: 228, fascia: 120, vista: 500 }), { sciogli: false, top: 1000 - 120 - 8 });
  /* exactly as tall as the room left: no air, still whole */
  assert.deepEqual(postoDellaCarta({ cima: 1000, altezza: 380, fascia: 120, vista: 500 }), { sciogli: false, top: 880 });
});

test('CARTA-U2 one pixel more and the question does not stay pinned; without it the card is whole', () => {
  assert.deepEqual(postoDellaCarta({ cima: 1000, altezza: 381, fascia: 120, vista: 500 }), { sciogli: true, top: 992 });
  assert.deepEqual(postoDellaCarta({ cima: 1000, altezza: 497, fascia: 120, vista: 500 }), { sciogli: true, top: 997 }, 'the air is what is left');
});

test('CARTA-U3 taller than the view: it starts from the head, never from the end', () => {
  assert.deepEqual(postoDellaCarta({ cima: 1000, altezza: 900, fascia: 120, vista: 260 }), { sciogli: true, top: 992 });
  assert.deepEqual(postoDellaCarta({ cima: 1000, altezza: 900, vista: 260 }), { sciogli: false, top: 992 }, 'no question, nothing to release');
  assert.equal(postoDellaCarta({ cima: 3, altezza: 100, vista: 260 }).top, 0, 'never above the start');
});

/** A conversation with real numbers: `cima` and `altezza` of each card in the content, `scrollTop` clamped as a browser does. */
function scena({ vista = 500, contenuto = 3000, fascia = 120, elenco = null } = {}) {
  const doc = documento();
  const osservatori = [];
  doc.defaultView = { MutationObserver: class { constructor(fn) { this.fn = fn; osservatori.push(this); } observe(el, o) { this.visti = [...(this.visti ?? []), el]; this.opzioni = o; } } };
  const colonna = doc.createElement('div');
  doc.body.append(colonna);
  const letture = { rettangoli: 0 };
  const scorrevole = {
    clientHeight: vista, contenuto, _top: 0,
    get scrollHeight() { return this.contenuto; },
    get scrollTop() { return this._top; },
    set scrollTop(v) { this._top = Math.max(0, Math.min(v, this.contenuto - this.clientHeight)); },
    getBoundingClientRect: () => ({ top: 40 }),
  };
  const domanda = { sciolte: [], fasciaPer: () => ({ turno: 'turno', fascia }), sciogli(t) { this.sciolte.push(t); } };
  const cambi = [];
  const v = creaVistaDellaCarta({ domanda: () => domanda, elenco: () => elenco?.(scorrevole) ?? null, quandoCambia: () => cambi.push(1) });
  const ordine = [];
  function carta({ cima = 2000, altezza = 228, piede = true, classe = 'talos-approval', dentro = true } = {}) {
    const el = doc.createElement('section'); el.className = classe;
    if (piede) { const p = doc.createElement('footer'); p.className = 'talos-approval__foot'; el.append(p); }
    el.getBoundingClientRect = () => { letture.rettangoli += 1; return { top: 40 + cima - scorrevole.scrollTop, height: altezza }; };
    el.compareDocumentPosition = (altra) => (ordine.indexOf(altra) > ordine.indexOf(el) ? 4 : 2);
    ordine.push(el);
    if (dentro) colonna.append(el);
    return el;
  }
  const rispondi = (el) => { el.querySelector('.talos-approval__foot').remove(); osservatori[0].fn([{ target: el }]); };
  return { colonna, scorrevole, domanda, v, carta, rispondi, letture, cambi, osservatori };
}

test('CARTA-U4 who waits: the feet are there, it is not a question card, the work does not go on', () => {
  const s = scena();
  assert.equal(eCartaCheAspetta(s.carta()), true);
  assert.equal(eCartaCheAspetta(s.carta({ piede: false })), false);
  assert.equal(eCartaCheAspetta(s.carta({ classe: 'talos-approval talos-question-card' })), false);
  const aperta = s.carta(); aperta.dataset.restaAperta = 'si';
  assert.equal(eCartaCheAspetta(aperta), false);
  assert.equal(eCartaCheAspetta(null), false);
});

test('CARTA-U5 without a card nothing is read, nothing is written, the usual rule stays', () => {
  const s = scena(); s.scorrevole.scrollTop = 700;
  s.v.annota(s.carta({ piede: false })); s.v.annota(null);
  assert.equal(s.v.porta(s.colonna, s.scorrevole), null);
  assert.deepEqual([s.scorrevole.scrollTop, s.letture.rettangoli, s.domanda.sciolte.length], [700, 0, 0]);
});

test('CARTA-U6 a card arrives: the first write may go up, then the person is free to go down to the buttons', () => {
  const s = scena({ vista: 260 }); const el = s.carta({ altezza: 900 });
  s.scorrevole.scrollTop = 2740; s.v.annota(el);
  assert.deepEqual(s.v.porta(s.colonna, s.scorrevole), { top: 1992, scritto: true });
  assert.deepEqual(s.domanda.sciolte, ['turno'], 'the two do not fit: the question goes back in the flow');
  s.scorrevole.scrollTop = 2400; // the person goes down
  assert.deepEqual(s.v.porta(s.colonna, s.scorrevole), { top: 2400, scritto: false });
  assert.equal(s.scorrevole.scrollTop, 2400);
  assert.equal(s.v.porta(s.colonna, s.scorrevole, { daCapo: true }).top, 1992, 'a reopened chat starts from the head again');
});

test('CARTA-U7 a shorter content that moves the view is not the person', () => {
  const s = scena({ contenuto: 2400 }); s.v.annota(s.carta({ cima: 2000, altezza: 300 }));
  assert.equal(s.v.porta(s.colonna, s.scorrevole).top, 1872);
  s.scorrevole.contenuto = 2300; s.scorrevole.scrollTop = 1872; // the browser clamps to 1800
  assert.equal(s.scorrevole.scrollTop, 1800);
  assert.equal(s.v.porta(s.colonna, s.scorrevole).scritto, true);
});

test('CARTA-U8 the first card in document order wins; once answered the next one, then everything as before', () => {
  const s = scena({ vista: 300 }); const una = s.carta({ cima: 1000 }); const due = s.carta({ cima: 2000 });
  s.v.annota(due); s.v.annota(una);
  assert.equal(s.v.prima(s.colonna), una);
  s.v.porta(s.colonna, s.scorrevole);
  assert.equal(s.scorrevole.scrollTop, 992);
  s.rispondi(una);
  assert.equal(s.cambi.length, 1);
  assert.equal(s.v.prima(s.colonna), due);
  s.v.porta(s.colonna, s.scorrevole);
  assert.equal(s.scorrevole.scrollTop, 1992, 'another card: the place is new, even if the view was ours');
  s.rispondi(due);
  assert.equal(s.v.prima(s.colonna), null);
  assert.equal(s.v.porta(s.colonna, s.scorrevole), null);
  assert.equal(s.domanda.sciolte.at(-1), null, 'the question may be pinned again');
  assert.equal(s.osservatori.length, 1, 'one observer for every card');
});

test('CARTA-U9 a card annotated before it enters the page waits; one that left with its chat does not come back by itself', () => {
  const s = scena(); const el = s.carta({ dentro: false });
  s.v.annota(el);
  assert.equal(s.v.prima(s.colonna), null);
  s.colonna.append(el);
  assert.equal(s.v.prima(s.colonna), el);
  el.remove();
  assert.equal(s.v.prima(s.colonna), null);
  s.colonna.append(el);
  assert.equal(s.v.prima(s.colonna), null);
  s.v.riscopri(s.colonna); // a ready chat put back as it was
  assert.equal(s.v.prima(s.colonna), el);
});

test('CARTA-U10 `sistema` releases the question also for who scrolled up, and never scrolls', () => {
  const s = scena({ vista: 300 }); s.v.annota(s.carta()); s.scorrevole.scrollTop = 500;
  assert.equal(s.v.sistema(s.colonna, s.scorrevole).top, 1992);
  assert.deepEqual([s.scorrevole.scrollTop, s.domanda.sciolte], [500, ['turno']]);
});

test('CARTA-U12 the view that changes height (the status strip goes or comes back) is not the person: the card is placed again', () => {
  const s = scena({ vista: 153, contenuto: 2250 }); s.v.annota(s.carta({ altezza: 202 }));
  const vista = (px) => { s.scorrevole.clientHeight = px; s.scorrevole.scrollTop = s.scorrevole.scrollTop; return s.v.porta(s.colonna, s.scorrevole); }; // the browser clamps first
  assert.deepEqual(s.v.porta(s.colonna, s.scorrevole), { top: 1992, scritto: true });
  assert.deepEqual(vista(262), { top: 1988, scritto: true }, 'the strip goes: the whole card, at the end of the content');
  assert.deepEqual(vista(153), { top: 1992, scritto: true }, 'the strip comes back: from the head again');
  assert.deepEqual(vista(420), { top: 1830, scritto: true }, 'now both fit');
  assert.deepEqual(s.domanda.sciolte, ['turno', 'turno', 'turno', null], 'and the question is pinned again');
  s.scorrevole.scrollTop = 1700; // this one is the person
  assert.deepEqual(vista(400), { top: 1700, scritto: false });
});

const APP = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');

/** The list above the composer takes its height from the view, as the page does. */
function elencoFinto({ intera = 117, riga = 44 } = {}) {
  const e = { stretta: false, cambi: 0 };
  return [e, (scorrevole) => ({
    misura: () => ({ adesso: e.stretta ? riga : intera, intera }),
    stringi(si) { if (e.stretta === si) return; e.stretta = si; e.cambi += 1; scorrevole.clientHeight += (si ? 1 : -1) * (intera - riga); },
  })];
}

test('CARTA-U16 the list becomes one row when the card does not fit in the view that the whole list leaves', () => {
  /* measured on 28/12/2026 with two requests: 100%, 150%, 200% */
  assert.equal(elencoInUnaRiga({ altezza: 228, vista: 313, adesso: 181, intera: 181 }), false);
  assert.equal(elencoInUnaRiga({ altezza: 202, vista: 137, adesso: 117, intera: 117 }), true);
  assert.equal(elencoInUnaRiga({ altezza: 228, vista: 20, adesso: 150, intera: 150 }), true);
  assert.equal(elencoInUnaRiga({ altezza: 202, vista: 210, adesso: 44, intera: 117 }), true, 'the room made by the one row does not open the list again');
  assert.equal(elencoInUnaRiga({ altezza: 137, vista: 137, adesso: 117, intera: 117 }), false, 'exactly as tall as the view: it fits');
});

test('CARTA-U17 the list shrinks before the card is placed, does not swing, and is whole again when the view grows or nobody waits', () => {
  const [e, elenco] = elencoFinto(); const s = scena({ vista: 137, elenco }); const el = s.carta({ altezza: 202 }); s.v.annota(el);
  assert.deepEqual(s.v.porta(s.colonna, s.scorrevole), { top: 1992, scritto: true }, 'placed on the view that is left after shrinking: 210 px, the card is whole');
  for (let i = 0; i < 4; i += 1) s.v.sistema(s.colonna, s.scorrevole);
  assert.deepEqual([e.stretta, e.cambi, s.scorrevole.clientHeight], [true, 1, 210]);
  s.scorrevole.clientHeight = 500;
  s.v.sistema(s.colonna, s.scorrevole);
  assert.deepEqual([e.stretta, e.cambi], [false, 2]);
  s.scorrevole.clientHeight = 137;
  s.v.sistema(s.colonna, s.scorrevole); assert.equal(e.stretta, true);
  s.rispondi(el); s.v.sistema(s.colonna, s.scorrevole);
  assert.equal(e.stretta, false);
});

test('CARTA-U18 «See» puts the card in the middle, as always; from its head when it is taller than the view', () => {
  const visti = []; const carta = (offsetHeight) => ({ offsetHeight, scrollIntoView: (o) => visti.push(o.block) }); const { v } = scena();
  v.mostra(carta(228), { clientHeight: 313 }); v.mostra(carta(228), { clientHeight: 126 }); v.mostra(carta(228), null); v.mostra(null, null);
  assert.deepEqual(visti, ['center', 'start', 'center']);
});

test('CARTA-U13 under a card that waits there is no reserve; a question of TALOS comes first, without either it is free', () => {
  const corpo = APP.match(/^ {2}function chiaveStrutturaleSpazioCoda\(\) \{[\s\S]*?^ {2}\}/mu)[0];
  const chiave = (dock, carta) => new Function('document', 'vistaCarta', '$', `${corpo}; return chiaveStrutturaleSpazioCoda();`)( // eslint-disable-line no-new-func
    { getElementById: () => dock }, { prima: () => carta }, () => ({}));
  assert.equal(chiave(null, {}), 'carta');
  assert.equal(chiave(null, null), 'libera');
  assert.equal(chiave({ hidden: false, childElementCount: 1 }, {}), 'domanda');
  assert.match(APP, /if \(haMessaggi && chiaveStrutturaleSpazioCoda\(\) === 'libera'\)/u);
});

test('CARTA-U14 the foot of the chat: who follows is at the card, no layout read for it; who scrolled up keeps the arrow', () => {
  const espressione = APP.match(/cartaAspetta: (.+?), inFondo: (.+?), \/\//u);
  const piede = (segue, carta, inVista) => {
    let letture = 0;
    const [cartaAspetta, inFondo] = new Function('streamingAutoFollow', 'vistaCarta', '$', 'fondoConversazioneInVista', // eslint-disable-line no-new-func
      `return [${espressione[1]}, ${espressione[2]}];`)(segue, { prima: () => carta }, () => ({}), () => { letture += 1; return inVista; });
    return { cartaAspetta, inFondo, letture };
  };
  assert.deepEqual(piede(true, {}, false), { cartaAspetta: true, inFondo: true, letture: 0 });
  assert.deepEqual(piede(false, {}, false), { cartaAspetta: true, inFondo: false, letture: 1 });
  assert.deepEqual(piede(true, null, false), { cartaAspetta: false, inFondo: false, letture: 1 });
  assert.deepEqual(piede(true, null, true), { cartaAspetta: false, inFondo: true, letture: 1 });
});

test('CARTA-U15 the status strip is silent while a card waits, not when the contact is lost; the arrow does not depend on the card', () => {
  const doc = documento();
  const striscia = doc.createElement('div'); const freccia = doc.createElement('button');
  const piede = { ownerDocument: doc, querySelector: (s) => ({ '#chatTornaInFondo': freccia, '.talos-status-strip': striscia })[s] ?? null };
  const vede = (dati) => { aggiornaPiedeChat(piede, { attivo: true, contatto: 'collegato', ...dati }); return { striscia: !striscia.hidden, freccia: !freccia.hidden }; };
  assert.deepEqual(vede({ inFondo: false, cartaAspetta: true }), { striscia: false, freccia: true });
  assert.deepEqual(vede({ inFondo: true, cartaAspetta: true }), { striscia: false, freccia: false });
  assert.deepEqual(vede({ inFondo: false, cartaAspetta: false }), { striscia: true, freccia: true });
  assert.deepEqual(vede({ inFondo: false, cartaAspetta: true, contatto: 'perso' }), { striscia: true, freccia: true });
});

test('CARTA-U11 the version label under a block beats the paragraph rules of a message, without !important', () => {
  const css = readFileSync(new URL('../../src/styles/blocchi.css', import.meta.url), 'utf8');
  const regola = css.match(/^\.gu__versione,[^{]*\{[^}]*\}/mu)?.[0] ?? '';
  assert.match(regola, /\.talos-message p\.gu__versione\{/u);
  assert.match(regola, /font-size:var\(--talos-font-size-xs\)/u);
  assert.doesNotMatch(regola, /!important/u);
});
