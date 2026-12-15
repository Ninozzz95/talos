import test from 'node:test';
import assert from 'node:assert/strict';
import {
  piega, contaOccorrenze, occorrenzeIn, indiceDeiRisultati, posizioneDellOrdinale, ordinaleVicino,
  etichettaContatore, azioneDelTasto, intornoDelSalto, ricercaNellaChatAccesa, CHIAVE_ACCESA, rangeAncoraValido, scorriContenitoriInterni,
} from '../../src/components/trova-nella-chat.js';

/*
 * Decisione dell'owner del 12/11/2026 09:49 (ricerca dentro la chat «come Codex»), 0.2.7 corsia NUOVO: la logica pura della barra.
 * La forma: `desktop/in-corso/FORMA-RICERCA-NELLA-CHAT-027-2026-12-05.md`. Come Codex (`codex-rs/tui/src/transcript_view/search.rs:1-6`:
 * ricerca letterale su tutto il trascritto, indipendente da ciò che è a schermo) e il contatore di Hermes
 * (`apps/desktop/src/lib/find-in-page.ts:23-38`: niente testo = niente contatore, zero onesto, ordinale dentro [1, totale]).
 */

const t = (chiave, p = {}) => `${chiave}${Object.keys(p).length ? JSON.stringify(p) : ''}`;

test('TROVA-U-01: piega rende uguali maiuscole e minuscole e tiene la lunghezza (gli scostamenti servono all\'evidenza)', () => {
  assert.equal(piega('Ciao MONDO'), 'ciao mondo');
  const strano = 'İstanbul'; // la I con il punto diventa due unità con toLowerCase: qui resta una
  assert.equal(piega(strano).length, strano.length);
  assert.equal(piega(strano).slice(1), 'stanbul');
  assert.equal(piega(''), '');
  assert.equal(piega(null), '');
});

test('TROVA-U-02: le occorrenze sono letterali e non si sovrappongono', () => {
  assert.equal(contaOccorrenze('aaaa', 'aa'), 2);
  assert.deepEqual(occorrenzeIn('aaaa', 'aa'), [0, 2]);
  assert.equal(contaOccorrenze('a.b a.b', 'a.b'), 2, 'il punto è un punto, non un\'espressione');
  assert.equal(contaOccorrenze('niente', ''), 0);
  assert.equal(contaOccorrenze('', 'x'), 0);
  assert.deepEqual(occorrenzeIn('xyz', 'q'), []);
});

test('TROVA-U-03: l\'indice tiene solo i turni con risultati, coi conti e le somme prefisse; il totale è la somma', () => {
  const turni = ['uno', 'due', 'tre', 'quattro'];
  const testi = { uno: 'gatto e gatto', due: 'cane', tre: 'GATTO', quattro: 'niente' };
  const indice = indiceDeiRisultati(turni, 'gatto', (x) => piega(testi[x]));
  assert.deepEqual(indice.turni, ['uno', 'tre']);
  assert.deepEqual(indice.conti, [2, 1]);
  assert.deepEqual(indice.prefissi, [0, 2]);
  assert.equal(indice.totale, 3);
  assert.equal(indiceDeiRisultati(turni, '', (x) => testi[x]).totale, 0);
});

test('TROVA-U-04: un ordinale globale diventa (turno, occorrenza nel turno)', () => {
  const indice = { turni: ['a', 'b', 'c'], conti: [2, 1, 3], prefissi: [0, 2, 3], totale: 6 };
  assert.deepEqual(posizioneDellOrdinale(indice, 0), { pos: 0, occorrenza: 0 });
  assert.deepEqual(posizioneDellOrdinale(indice, 1), { pos: 0, occorrenza: 1 });
  assert.deepEqual(posizioneDellOrdinale(indice, 2), { pos: 1, occorrenza: 0 });
  assert.deepEqual(posizioneDellOrdinale(indice, 3), { pos: 2, occorrenza: 0 });
  assert.deepEqual(posizioneDellOrdinale(indice, 5), { pos: 2, occorrenza: 2 });
  assert.equal(posizioneDellOrdinale(indice, 6), null);
  assert.equal(posizioneDellOrdinale(indice, -1), null);
});

test('TROVA-U-05: successivo e precedente ripartono dall\'altro capo', () => {
  assert.equal(ordinaleVicino(0, 5, 1), 1);
  assert.equal(ordinaleVicino(4, 5, 1), 0);
  assert.equal(ordinaleVicino(0, 5, -1), 4);
  assert.equal(ordinaleVicino(3, 5, -1), 2);
  assert.equal(ordinaleVicino(0, 0, 1), -1);
});

test('TROVA-U-06: il contatore tace senza testo, dice lo zero, e conta da 1', () => {
  assert.equal(etichettaContatore('', 0, 0, t), '');
  assert.equal(etichettaContatore('x', -1, 0, t), 'chat.trova.nessuno');
  assert.equal(etichettaContatore('x', 2, 12, t), 'chat.trova.conto{"n":3,"totale":12}');
  assert.equal(etichettaContatore('x', 99, 12, t), 'chat.trova.conto{"n":12,"totale":12}');
});

test('TROVA-U-07: i tasti: Ctrl/Cmd+F apre, F3 e Ctrl+G avanzano, Maiusc torna indietro, Invio ed Esc solo nel campo', () => {
  const k = (key, extra = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...extra });
  assert.equal(azioneDelTasto(k('f', { ctrlKey: true }), { aperta: false }), 'apri');
  assert.equal(azioneDelTasto(k('F', { metaKey: true }), { aperta: true }), 'apri');
  assert.equal(azioneDelTasto(k('f', { ctrlKey: true, altKey: true }), { aperta: false }), null);
  assert.equal(azioneDelTasto(k('f', { ctrlKey: true, shiftKey: true }), { aperta: false }), null, 'Ctrl+Maiusc+F resta di chi lo usa');
  assert.equal(azioneDelTasto(k('F3'), { aperta: false }), 'apri', 'F3 a barra chiusa la apre');
  assert.equal(azioneDelTasto(k('F3'), { aperta: true }), 'successivo');
  assert.equal(azioneDelTasto(k('F3', { shiftKey: true }), { aperta: true }), 'precedente');
  assert.equal(azioneDelTasto(k('g', { ctrlKey: true }), { aperta: true }), 'successivo');
  assert.equal(azioneDelTasto(k('G', { ctrlKey: true, shiftKey: true }), { aperta: true }), 'precedente');
  assert.equal(azioneDelTasto(k('g', { ctrlKey: true }), { aperta: false }), null, 'a barra chiusa Ctrl+G resta del browser');
  assert.equal(azioneDelTasto(k('Enter'), { aperta: true, inCampo: true }), 'successivo');
  assert.equal(azioneDelTasto(k('Enter', { shiftKey: true }), { aperta: true, inCampo: true }), 'precedente');
  assert.equal(azioneDelTasto(k('Enter'), { aperta: true, inCampo: false }), null, 'Invio fuori dal campo è del compositore');
  assert.equal(azioneDelTasto(k('Escape'), { aperta: true, inCampo: true }), 'chiudi');
  assert.equal(azioneDelTasto(k('Escape'), { aperta: true, inCampo: false }), null, 'Esc fuori dalla barra resta allo Stop e ai menu');
  /* cura 2: Esc chiude da qualunque punto della barra (Hermes `find-in-page.ts:66` e `:78-79`), mai con un modificatore, mai a barra chiusa */
  assert.equal(azioneDelTasto(k('Escape'), { aperta: true, inCampo: false, inBarra: true }), 'chiudi', 'Esc su un bottone della barra la chiude');
  assert.equal(azioneDelTasto(k('Escape'), { aperta: false, inCampo: false, inBarra: true }), null, 'a barra chiusa Esc non è suo');
  assert.equal(azioneDelTasto(k('Escape', { ctrlKey: true }), { aperta: true, inCampo: true, inBarra: true }), null, 'Ctrl+Esc non chiude');
  assert.equal(azioneDelTasto(k('Enter'), { aperta: true, inCampo: false, inBarra: true }), null, 'Invio su un bottone della barra resta al bottone');
  assert.equal(azioneDelTasto(k('Enter', { isComposing: true }), { aperta: true, inCampo: true }), null, 'mai durante una composizione');
  assert.equal(azioneDelTasto(k('Enter', { keyCode: 229 }), { aperta: true, inCampo: true }), null);
});

test('TROVA-U-08: l\'intorno del salto: due prima e due dopo, mai dentro la coda montata, mai fuori dai bordi', () => {
  assert.deepEqual(intornoDelSalto(10, 100), { inizio: 8, fine: 12 });
  assert.deepEqual(intornoDelSalto(0, 100), { inizio: 0, fine: 2 });
  assert.deepEqual(intornoDelSalto(98, 100), { inizio: 96, fine: 99 }, 'si ferma prima della coda');
  assert.deepEqual(intornoDelSalto(5, 100, 0), { inizio: 5, fine: 5 });
});

test('TROVA-U-09: spenta di serie; l\'indirizzo la accende e la spegne, e la scelta resta', () => {
  const memoria = new Map();
  const storage = { getItem: (k) => (memoria.has(k) ? memoria.get(k) : null), setItem: (k, v) => memoria.set(k, String(v)), removeItem: (k) => memoria.delete(k) };
  assert.equal(ricercaNellaChatAccesa({ storage, search: '' }), false);
  assert.equal(ricercaNellaChatAccesa({ storage, search: '?ricerca-chat=1' }), true);
  assert.equal(memoria.get(CHIAVE_ACCESA), '1');
  assert.equal(ricercaNellaChatAccesa({ storage, search: '' }), true, 'la scelta resta dopo il ricaricamento');
  assert.equal(ricercaNellaChatAccesa({ storage, search: '?ricerca-chat=0' }), false);
  assert.equal(memoria.has(CHIAVE_ACCESA), false);
  assert.equal(ricercaNellaChatAccesa({ storage: null, search: '' }), false, 'senza memoria resta spenta');
  const rotta = { getItem: () => { throw new Error('negato'); }, setItem: () => { throw new Error('negato'); }, removeItem: () => {} };
  assert.equal(ricercaNellaChatAccesa({ storage: rotta, search: '?ricerca-chat=1' }), true, 'l\'indirizzo vale anche se la memoria rifiuta');
});

/* Cura 3 (seconda revisione, N-1): lo streaming rifà i nodi del turno vivo; il Range di prima collassa e non va più misurato */
test('TROVA-U-10: un Range vale solo se dice ancora l\'ago, su nodi ancora nella pagina', () => {
  const range = (testo, { collapsed = false, connesso = true } = {}) => ({ collapsed, startContainer: { isConnected: connesso }, toString: () => testo });
  assert.equal(rangeAncoraValido(range('VoceStream'), 'vocestream'), true, 'maiuscole piegate come nella ricerca');
  assert.equal(rangeAncoraValido(range('', { collapsed: true }), 'vocestream'), false, 'collassato dallo streaming');
  assert.equal(rangeAncoraValido(range('vocestream', { connesso: false }), 'vocestream'), false, 'nodo tolto dalla pagina');
  assert.equal(rangeAncoraValido(range('vocestrea'), 'vocestream'), false, 'il testo non è più l\'ago');
  assert.equal(rangeAncoraValido(range('vocestream'), ''), false, 'senza ago niente vale');
  assert.equal(rangeAncoraValido(null, 'vocestream'), false);
});

/* Cura 3 (seconda revisione, N-2): il punto in fondo a una riga lunga o a una tabella larga va portato in vista anche di lato */
test('TROVA-U-11: i contenitori interni che scorrono portano il punto dentro, a un terzo; quelli che non scorrono no; il limite ferma', () => {
  const punto = { left: 2300, right: 2400, top: 500, bottom: 520 };
  const el = (nome, { sw = 800, cw = 800, sh = 100, ch = 100, ox = 'visible', oy = 'visible', box = { left: 500, top: 400 } } = {}) => ({
    nome, scrollWidth: sw, clientWidth: cw, scrollHeight: sh, clientHeight: ch, clientLeft: 0, clientTop: 0, scrollLeft: 0, scrollTop: 0, ox, oy,
    getBoundingClientRect: () => box, parentElement: null,
  });
  const tabella = el('tabella', { sw: 3000, ox: 'auto' });
  const largo = el('largo-ma-nascosto', { sw: 3000, ox: 'hidden' });
  const turno = el('turno', { sw: 5000, ox: 'auto' });
  const sopra = el('sopra-il-turno', { sw: 5000, ox: 'auto' });
  const cella = el('cella');
  cella.parentElement = tabella; tabella.parentElement = largo; largo.parentElement = turno; turno.parentElement = sopra;
  const finestra = { getComputedStyle: (e) => ({ overflowX: e.ox, overflowY: e.oy }) };
  const range = { startContainer: { parentElement: cella }, getBoundingClientRect: () => ({ ...punto, left: punto.left - tabella.scrollLeft, right: punto.right - tabella.scrollLeft }) };
  assert.equal(scorriContenitoriInterni(range, turno, finestra), 1);
  assert.equal(tabella.scrollLeft, Math.round(2300 - 500 - 800 / 3), 'il punto a un terzo della tabella');
  assert.equal(largo.scrollLeft, 0, 'overflow nascosto: non scorre');
  assert.equal(turno.scrollLeft, 0, 'il limite (il turno) e ciò che sta sopra restano a scorriAlPunto');
  assert.equal(sopra.scrollLeft, 0);
  /* il punto già dentro: niente si muove */
  assert.equal(scorriContenitoriInterni(range, turno, finestra), 0);
  /* in verticale, un contenitore interno alto 100 col punto sotto il suo fondo */
  const scatola = el('scatola', { sh: 900, ch: 100, oy: 'auto', box: { left: 0, top: 100 } });
  const dentro = el('dentro'); dentro.parentElement = scatola; scatola.parentElement = turno;
  const rv = { startContainer: { parentElement: dentro }, getBoundingClientRect: () => ({ left: 10, right: 50, top: 700 - scatola.scrollTop, bottom: 720 - scatola.scrollTop }) };
  assert.equal(scorriContenitoriInterni(rv, turno, finestra), 1);
  assert.equal(scatola.scrollTop, Math.round(700 - 100 - 100 / 3));
  assert.equal(scorriContenitoriInterni(null, turno, finestra), 0);
  /* un contenitore largo col solo overflow nascosto (o `clip`, la scatola dei blocchi di codice) non si scorre mai, anche col punto fuori */
  const nascosto = el('nascosto', { sw: 3000, ox: 'hidden' });
  const foglia = el('foglia'); foglia.parentElement = nascosto; nascosto.parentElement = turno;
  const rn = { startContainer: { parentElement: foglia }, getBoundingClientRect: () => ({ ...punto }) };
  assert.equal(scorriContenitoriInterni(rn, turno, finestra), 0);
  assert.equal(nascosto.scrollLeft, 0);
});
