/**
 * Chrome's own toolbar «Ricarica» read as a phone top-up on a NEW TAB (Sandbox prova 0, step h, 10/12/2026, session 081429f5):
 * the model clicked by coordinates on «Nuova scheda», nothing readable under the point, and the scan for «any paying element on screen»
 * (`clicSenzaBersaglio` → `elementoCheFaPagare`) found the toolbar reload button. The browser exemption (`navigazioneDelBrowser`) asked for
 * at least one element INSIDE the page, and a new tab covered by Chrome's native «Imposta Google Chrome» dialog has none: payment card,
 * the person said Ferma, 0 actions. Scene rebuilt from the photo of that run (foto-h-dentro.png): toolbar with Indietro/Avanti/Ricarica
 * and the address bar «Cerca su Google o digita un URL», a native sign-in dialog, no web content in the tree.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { valutaAzione, POLITICHE } from '../src/computer-use/protezioni.mjs';

const NORMALE = POLITICHE.pcNormale;
const ctx = () => ({ richiesta: { pagare: false, inviare: false, cancellare: false }, sospetto: false, piano: { domini: [], app: [] } });
const clic = (schermata, x, y, bersaglio = null) => valutaAzione({ azione: { tipo: 'clic', x, y }, bersaglio, schermata, politica: NORMALE, contesto: ctx() });

// the toolbar of the run, in screen pixels of the 3840x2040 photo
const BARRA = [
  { ref: 'w', ruolo: 'finestra', nome: 'Nuova scheda - Google Chrome' },
  { ref: 'ind', ruolo: 'pulsante', nome: 'Indietro', finestra: 'w', stato: { attivo: false }, rettangolo: { x: 40, y: 92, w: 44, h: 36 } },
  { ref: 'ava', ruolo: 'pulsante', nome: 'Avanti', finestra: 'w', stato: { attivo: false }, rettangolo: { x: 96, y: 92, w: 44, h: 36 } },
  { ref: 'ric', ruolo: 'pulsante', nome: 'Ricarica', finestra: 'w', rettangolo: { x: 150, y: 92, w: 44, h: 36 } },
  { ref: 'url', ruolo: 'campo', nome: 'Barra degli indirizzi e di ricerca', valore: '', finestra: 'w', rettangolo: { x: 210, y: 90, w: 1360, h: 40 } },
];
const NUOVA_SCHEDA = {
  app: 'chrome', titolo: 'Nuova scheda - Google Chrome', elementi: [...BARRA,
    { ref: 'acc', ruolo: 'pulsante', nome: 'Accedere a Chrome?', finestra: 'w', rettangolo: { x: 1600, y: 92, w: 230, h: 36 } },
    { ref: 'd', ruolo: 'finestra', nome: 'Imposta Google Chrome' },
    { ref: 'dt', ruolo: 'testo', nome: 'Mantieni password, preferiti e altro su tutti i dispositivi', finestra: 'd' }],
};

test('RB027-01 (red on the 0.2.7 head) a click in the dark on Chrome\'s NEW TAB, with only the toolbar «Ricarica» on screen, is not a payment', () => {
  for (const [x, y] of [[700, 110], [1500, 1100], [1800, 300]]) {
    const r = clic(NUOVA_SCHEDA, x, y);
    assert.notEqual(r.protezione, 'pagamento', `${x},${y}: ${JSON.stringify(r)}`);
  }
});

test('RB027-02 a «Ricarica 10 €» button INSIDE the page stays a payment, toolbar or not', () => {
  const s = { ...NUOVA_SCHEDA, elementi: [...NUOVA_SCHEDA.elementi,
    { ref: 'doc', ruolo: 'campo', nome: 'Operatore', nellaPagina: true, finestra: 'w' },
    { ref: 'top', ruolo: 'pulsante', nome: 'Ricarica 10 €', nellaPagina: true, finestra: 'w', rettangolo: { x: 600, y: 800, w: 200, h: 50 } }] };
  assert.equal(clic(s, 1500, 1100).protezione, 'pagamento');
  assert.equal(clic(s, 700, 825, s.elementi.at(-1)).protezione, 'pagamento');
});

test('RB027-03 a «Ricarica» outside the page that is NOT on the address bar row keeps the card; so does a scene without an address bar', () => {
  const inMezzo = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map((e) => (e.ref === 'ric' ? { ...e, rettangolo: { x: 900, y: 700, w: 160, h: 50 } } : e)) };
  assert.equal(clic(inMezzo, 1500, 1100).protezione, 'pagamento', 'in the middle');
  const senzaBarra = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.filter((e) => e.ref !== 'url') };
  assert.equal(clic(senzaBarra, 1500, 1100).protezione, 'pagamento', 'no address bar');
  // the address bar of ANOTHER window does not anchor it
  const altraFinestra = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map((e) => (e.ref === 'url' ? { ...e, finestra: 'altra' } : e)) };
  assert.equal(clic(altraFinestra, 1500, 1100).protezione, 'pagamento', 'other window');
  // an address bar drawn inside the page does not anchor it either
  const barraNellaPagina = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map((e) => (e.ref === 'url' ? { ...e, nellaPagina: true } : e)) };
  assert.equal(clic({ ...barraNellaPagina, elementi: barraNellaPagina.elementi }, 1500, 1100).protezione, null, 'with an element in the page the first anchor holds, as in REV026-M2-03');
  // a «Ricarica» that is not a button (a menu item outside the page, on the same row) is not the toolbar button
  const voce = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map((e) => (e.ref === 'ric' ? { ...e, ruolo: 'voce' } : e)) };
  assert.equal(clic(voce, 1500, 1100).protezione, 'pagamento', 'menu item');
});

test('RB027-08 the second anchor is narrow: only a real address field, on the same row, with readable numbers, and only for reload', () => {
  const con = (fn) => ({ ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map(fn) });
  // the bar read as text, or a field on the row with another name: no anchor
  assert.equal(clic(con((e) => (e.ref === 'url' ? { ...e, ruolo: 'testo' } : e)), 1500, 1100).protezione, 'pagamento', 'bar as text');
  assert.equal(clic(con((e) => (e.ref === 'url' ? { ...e, nome: 'Nome utente' } : e)), 1500, 1100).protezione, 'pagamento', 'other field');
  // a «Ricarica» ABOVE the row of the bar (title bar height): no anchor
  assert.equal(clic(con((e) => (e.ref === 'ric' ? { ...e, rettangolo: { x: 150, y: 10, w: 44, h: 30 } } : e)), 1500, 1100).protezione, 'pagamento', 'above');
  // numbers that do not read as numbers: no anchor
  assert.equal(clic(con((e) => (e.ref === 'ric' ? { ...e, rettangolo: { x: 150, y: 92, w: 44, h: '36' } } : e)), 1500, 1100).protezione, 'pagamento', 'string height');
  // «Avanti» of the toolbar next to an «Importo» field, with no page in the tree: still a payment (the second anchor is only for reload)
  const importo = { ...NUOVA_SCHEDA, elementi: [...con((e) => (e.ref === 'ava' ? { ...e, stato: undefined } : e)).elementi,
    { ref: 'imp', ruolo: 'campo', nome: 'Importo', finestra: 'w', rettangolo: { x: 600, y: 600, w: 300, h: 40 } }] };
  const ava = importo.elementi.find((e) => e.ref === 'ava');
  const r = valutaAzione({ azione: { tipo: 'premi' }, bersaglio: ava, schermata: importo, politica: NORMALE, contesto: ctx() });
  assert.equal(r.protezione, 'pagamento', JSON.stringify(r));
});

test('RB027-09 (reviewer, red on 06179b1c8) the page Document titled with an address word is not the address bar; nor an invisible bar', () => {
  // cua-driver marks in_web_content only on the Document's children; the Document itself maps to 'campo' with the site's title
  const doc = { ref: 'doc', ruolo: 'campo', nome: 'Accorcia URL gratis', finestra: 'w', rettangolo: { x: 0, y: 140, w: 1900, h: 1800 } };
  const s = { app: 'chrome', elementi: [doc, { ref: 'ric', ruolo: 'pulsante', nome: 'Ricarica', finestra: 'w', rettangolo: { x: 900, y: 600, w: 160, h: 50 } }] };
  assert.equal(clic(s, 1500, 1100).protezione, 'pagamento', 'clic in the dark');
  assert.equal(valutaAzione({ azione: { tipo: 'premi' }, bersaglio: s.elementi[1], schermata: s, politica: NORMALE, contesto: ctx() }).protezione, 'pagamento', 'press');
  const invisibile = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map((e) => (e.ref === 'url' ? { ...e, visibile: false } : e)) };
  assert.equal(clic(invisibile, 1500, 1100).protezione, 'pagamento', 'invisible bar');
  const piatto = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map((e) => (e.ref === 'ric' ? { ...e, rettangolo: { x: 150, y: 100, w: 44, h: 0 } } : e)) };
  assert.equal(clic(piatto, 1500, 1100).protezione, 'pagamento', 'zero-height button');
  const barraPiatta = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map((e) => (e.ref === 'url' ? { ...e, rettangolo: { x: 210, y: 100, w: 1360, h: 0 } } : e)) };
  assert.equal(clic(barraPiatta, 1500, 1100).protezione, 'pagamento', 'zero-height bar');
});

test('RB027-10 (reviewer X2-X4) rows that only touch, a null window against a missing one, and «Ricarica 10 €» on the bar row keep the card', () => {
  const ric = { ref: 'e3', ruolo: 'pulsante', nome: 'Ricarica', rettangolo: { x: 150, y: 92, w: 44, h: 36 } };
  const omni = { ref: 'e4', ruolo: 'campo', nome: 'Barra degli indirizzi e di ricerca', rettangolo: { x: 210, y: 90, w: 1360, h: 40 } };
  const c = (elementi) => clic({ app: 'chrome', elementi }, 900, 600).protezione;
  assert.equal(c([ric, omni]), null, 'the good case, no window on either');
  assert.equal(c([{ ...ric, rettangolo: { x: 150, y: 130, w: 44, h: 36 } }, omni]), 'pagamento', 'below, touching');
  assert.equal(c([{ ...ric, rettangolo: { x: 150, y: 54, w: 44, h: 36 } }, omni]), 'pagamento', 'above, touching');
  assert.equal(c([ric, { ...omni, finestra: null }]), 'pagamento', 'null window');
  assert.equal(c([{ ...ric, nome: 'Ricarica 10 €' }, omni]), 'pagamento', 'top-up on the row');
});

test('RB027-05 the exemption takes away ONLY the toolbar reload: another paying button in the scene (a native «Acquista») keeps the card', () => {
  const s = { ...NUOVA_SCHEDA, elementi: [...NUOVA_SCHEDA.elementi,
    { ref: 'buy', ruolo: 'pulsante', nome: 'Acquista', finestra: 'd', rettangolo: { x: 800, y: 1300, w: 200, h: 50 } }] };
  const r = clic(s, 1500, 1100);
  assert.deepEqual([r.protezione, r.prova], ['pagamento', 'Acquista']);
});

test('RB027-06 a «Ricarica» drawn INSIDE the page at the height of the address bar is never exempt: the tree decides, not the coordinates', () => {
  const s = { ...NUOVA_SCHEDA, elementi: NUOVA_SCHEDA.elementi.map((e) => (e.ref === 'ric' ? { ...e, nellaPagina: true } : e)) };
  assert.equal(clic(s, 1500, 1100).protezione, 'pagamento');
  assert.equal(clic(s, 170, 110, s.elementi.find((e) => e.ref === 'ric')).protezione, 'pagamento');
});

test('RB027-07 pressing the toolbar reload itself on the new tab asks no card', () => {
  const ric = NUOVA_SCHEDA.elementi.find((e) => e.ref === 'ric');
  assert.equal(valutaAzione({ azione: { tipo: 'premi' }, bersaglio: ric, schermata: NUOVA_SCHEDA, politica: NORMALE, contesto: ctx() }).protezione, null);
});

test('RB027-04 the same scene in a browser we do not know keeps the card', () => {
  for (const app of ['browsersconosciuto', 'msedgewebview2', '']) {
    assert.equal(clic({ ...NUOVA_SCHEDA, app }, 1500, 1100).protezione, 'pagamento', app || '(no app)');
  }
});
