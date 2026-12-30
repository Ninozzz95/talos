/*
 * Riga 311 (PC 0.2.10, fase 1): la tela nella pagina del segno (`components/computer-use/tela.js`). Le forme arrivano dal canale della bolla;
 * la pagina le rilegge (8 al più, 140 caratteri, 30 s), mostra sempre il NOME VERO dell'elemento accanto alla frase, accende la pillola
 * «TALOS sta indicando · Esc» e spegne la scritta del bordo; pausa, Stop e fine compito tolgono tutto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documento, orologio } from './aiuto-dom-blocchi.mjs';
import { leggiForma, riduciTela, disegnaTela, creaTela, EVENTO_TELA } from '../../src/components/computer-use/tela.js';
import { leggiMessaggio } from '../../src/components/computer-use/bolla-messaggi.js';

const schermo = { fx: 0, fy: 0, fw: 1920, fh: 1080, scala: 1 };
const forma = (id, extra = {}) => ({ id, tipo: 'cerchio', rettangolo: { x: 200, y: 200, w: 120, h: 30 }, frase: 'Qui si cancella', nome: { ruolo: 'pulsante', nome: 'Elimina account' }, restanti: 30_000, ...extra });
const evento = (name, value) => ({ tipo: 'evento', evento: { name, value } });
/** Il finto DOM non sa dove sta il mouse: per `:hover` la X risponde con `su()`. */
const mouseFinto = (doc, su) => { const crea = doc.createElement; doc.createElement = (tag) => { const n = crea(tag); if (tag === 'button') { const m = n.matches.bind(n); n.matches = (s) => (s === ':hover' ? su() : m(s)); } return n; }; };

test('leggiForma: senza nome vero niente disegno; frase tagliata a 140; restanti al più 30 s', () => {
  assert.equal(leggiForma({ ...forma('t1'), nome: undefined }), null);
  assert.equal(leggiForma({ ...forma('t1'), id: 'x1' }), null);
  assert.equal(leggiForma({ ...forma('t1'), tipo: 'finestra-di-sistema' }), null);
  assert.equal([...leggiForma(forma('t1', { frase: 'a'.repeat(300) })).frase].length, 140);
  assert.equal(leggiForma(forma('t1', { restanti: 999_999 })).restanti, 30_000);
  assert.equal(leggiForma({ ...forma('t1'), tipo: 'scritta', frase: '' }), null);
});

test('riduciTela: al più 8 forme; pausa, Stop ed esito svuotano', () => {
  const dodici = Array.from({ length: 12 }, (_, i) => forma(`t${i + 1}`));
  const s = riduciTela({ forme: [] }, evento(EVENTO_TELA, { forme: dodici }));
  assert.equal(s.forme.length, 8);
  for (const n of ['talos.computer-use-pausa', 'talos.computer-use-fermato', 'talos.computer-use-esito']) assert.deepEqual(riduciTela(s, evento(n, {})), { forme: [] });
  assert.equal(riduciTela(s, evento('talos.computer-use-passo', {})), s);
});

test('il canale della bolla lascia passare la tela', () => {
  assert.ok(leggiMessaggio(evento(EVENTO_TELA, { forme: [] })));
});

test('disegnaTela: targhetta «TALOS ·» con frase E nome vero, come testo; pillola con Esc', () => {
  const doc = documento();
  const { nodo, qui } = disegnaTela({ document: doc, schermo, forme: [leggiForma(forma('t1', { frase: '<img src=x onerror=alert(1)>' }))] });
  assert.equal(qui, 1);
  const scritta = nodo.querySelector('.scritta');
  assert.equal(scritta.querySelector('.scritta__frase').textContent, '<img src=x onerror=alert(1)>');
  assert.match(scritta.querySelector('.scritta__nome').textContent, /pulsante: \u00abElimina account\u00bb/u);
  assert.equal(nodo.querySelectorAll('img').length, 0);
  const pillola = nodo.querySelector('.pillola');
  assert.match(pillola.textContent, /TALOS sta indicando/u);
  assert.match(pillola.textContent, /Esc/u);
  assert.equal(nodo.querySelectorAll('.forma--cerchio').length, 1);
  const en = disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t1'))], lingua: 'en' });
  assert.match(en.nodo.querySelector('.pillola').textContent, /TALOS is pointing/u);
  // the words of the approved mockup, letter by letter, now read from the dictionary of the sign (`computer-segno.js`)
  for (const [lingua, scritta, etichetta] of [['it', 'TALOS sta indicando·Esc per togliere', 'Togli tutti i disegni'], ['en', 'TALOS is pointing·Esc to clear', 'Clear all drawings']]) {
    const p = disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t1'))], lingua, x: { togli() {}, sopra() {} } }).nodo.querySelector('.pillola');
    assert.equal(p.children.slice(0, 3).map((s) => s.textContent).join(''), scritta);
    assert.equal(p.querySelector('.pillola__x').getAttribute('aria-label'), etichetta);
  }
});

test('una forma su un altro schermo non si disegna qui, e qui niente pillola', () => {
  const { qui, nodo } = disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t1', { rettangolo: { x: 3000, y: 200, w: 50, h: 50 } }))] });
  assert.equal(qui, 0);
  assert.equal(nodo.querySelector('.pillola'), null);
});

test('creaTela: il canale disegna, il corpo prende tela-attiva, a 30 s sparisce; Stop toglie tutto subito', () => {
  const doc = documento(); const o = orologio(); const canale = { onmessage: null };
  const tela = creaTela({ document: doc, canale, schermo, leggi: leggiMessaggio, timer: o.timer });
  doc.body.append(tela.nodo);
  const manda = (m) => canale.onmessage({ data: m });
  manda(evento(EVENTO_TELA, { forme: [forma('t1'), forma('t2', { restanti: 10_000 })] }));
  assert.equal(tela.stato().forme.length, 2);
  assert.ok(doc.body.classList.contains('tela-attiva'));
  o.avanza(10_000);
  assert.deepEqual(tela.stato().forme.map((f) => f.id), ['t1']);
  o.avanza(19_999);
  assert.equal(tela.stato().forme.length, 1);
  o.avanza(1);
  assert.equal(tela.stato().forme.length, 0);
  assert.ok(!doc.body.classList.contains('tela-attiva'));
  manda(evento(EVENTO_TELA, { forme: [forma('t3')] }));
  manda(evento('talos.computer-use-fermato', {}));
  assert.equal(tela.stato().forme.length, 0);
  tela.chiudi();
  assert.equal(canale.onmessage, null);
});

test('lo stesso canale del segno: il segno riceve per primo e come prima, la tela dopo; chiusa la tela il segno resta in ascolto', () => {
  const doc = documento(); const o = orologio(); const visti = [];
  const delSegno = (e) => visti.push(e.data.evento.name);
  const canale = { onmessage: delSegno };
  const tela = creaTela({ document: doc, canale, schermo, leggi: leggiMessaggio, timer: o.timer });
  canale.onmessage({ data: evento(EVENTO_TELA, { forme: [forma('t1')] }) });
  assert.deepEqual(visti, [EVENTO_TELA]);
  assert.equal(tela.stato().forme.length, 1);
  tela.chiudi();
  assert.equal(canale.onmessage, delSegno);
});

test('la finestra del segno resta senza clic: segno.js aggancia la tela, lo stile spegne la scritta del bordo', () => {
  const segno = readFileSync(new URL('../../src/segno.js', import.meta.url), 'utf8');
  assert.match(segno, /creaTela\(/u);
  const css = readFileSync(new URL('../../src/styles/tela.css', import.meta.url), 'utf8');
  assert.match(css, /body\.tela-attiva \.guarda__avviso\s*\{\s*display:\s*none/u);
  assert.match(css, /content:\s*"TALOS · "/u);
  assert.match(readFileSync(new URL('../../src/styles/segno.css', import.meta.url), 'utf8'), /@import '\.\/tela\.css';/u);
});

/* Giro 3 (rilettura avversaria): cure 1 e 3. */
test('cura 1: elemento in alto a sinistra e frase di 140 caratteri: la targhetta gira sotto e a destra, resta dentro lo schermo, si taglia solo la frase', () => {
  const frase = 'x'.repeat(140);
  const { nodo } = disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t1', { tipo: 'riquadro', frase, rettangolo: { x: 12, y: 20, w: 80, h: 24 } }))] });
  const t = nodo.querySelector('.scritta');
  assert.match(t.className, /scritta--sotto/u);
  assert.match(t.className, /scritta--destra/u);
  const left = parseFloat(t.style.left); const top = parseFloat(t.style.top); const larga = parseFloat(t.style.maxWidth);
  assert.ok(left >= 8 && top >= 8, `${left} ${top}`);
  assert.ok(left + larga <= 1920 - 8, `${left} + ${larga}`);
  assert.equal(t.querySelector('.scritta__riga .scritta__frase').textContent, frase); // tutta nel testo, il taglio lo fa lo stile
  assert.match(t.querySelector('.scritta__nome').textContent, /pulsante: \u00abElimina account\u00bb/u);
  // in basso a destra: resta sopra e a sinistra, come il bozzetto
  const b = disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t2', { tipo: 'riquadro', frase, rettangolo: { x: 1800, y: 1000, w: 100, h: 40 } }))] }).nodo.querySelector('.scritta');
  assert.doesNotMatch(b.className, /scritta--(?:sotto|destra)/u);
  assert.ok(parseFloat(b.style.left) - parseFloat(b.style.maxWidth) >= 8);
  // la riga in fondo allo schermo con un elemento alto quanto lo schermo: dentro lo schermo
  const c = disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t3', { tipo: 'riquadro', frase, rettangolo: { x: 0, y: 0, w: 1920, h: 1080 } }))] }).nodo.querySelector('.scritta');
  assert.ok(parseFloat(c.style.top) >= 8 && parseFloat(c.style.top) <= 1080 - 8);
  const css = readFileSync(new URL('../../src/styles/tela.css', import.meta.url), 'utf8');
  assert.match(css, /\.scritta__riga::before\{content:"TALOS · ";[^}]*flex:none/u); // «TALOS ·» sempre intera
  assert.match(css, /\.scritta__frase\{[^}]*text-overflow:ellipsis/u);
  assert.match(css, /\.scritta__nome\{[^}]*white-space:normal;overflow-wrap:anywhere/u); // il nome vero va a capo, mai tagliato
  assert.match(css, /\.scritta--destra\.scritta--sotto\{transform:none\}/u);
});
test('giro 4, X (owner 20/12): la pillola ha la X del bozzetto; solo lei prende il mouse; sopra, fuori e clic vanno al guscio', () => {
  const chiamate = []; const x = { sopra: () => chiamate.push('sopra'), fuori: () => chiamate.push('fuori'), togli: () => chiamate.push('togli') };
  const { nodo } = disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t1'))], x });
  const bottoni = nodo.querySelectorAll('button');
  assert.equal(bottoni.length, 1);
  const [b] = bottoni;
  assert.deepEqual([b.getAttribute('aria-label'), b.textContent, b.type], ['Togli tutti i disegni', '\u2715', 'button']);
  assert.equal(disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t1'))], x, lingua: 'en' }).nodo.querySelector('button').getAttribute('aria-label'), 'Clear all drawings');
  assert.match(nodo.querySelector('.pillola').textContent, /Esc/u);
  for (const n of ['mouseenter', 'click', 'mouseleave']) b.dispatchEvent(new Event(n));
  assert.deepEqual(chiamate, ['sopra', 'togli', 'fuori']);
  assert.equal(disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t1'))] }).nodo.querySelectorAll('button').length, 0, 'senza guscio nessuna X');
  const css = readFileSync(new URL('../../src/styles/tela.css', import.meta.url), 'utf8');
  assert.match(css, /\.tela-strato \.pillola\{[^}]*padding:3px 4px 3px 12px/u);
  assert.match(css, /\.tela-strato \.pillola button\{width:24px;height:24px;border-radius:50%;border:0;background:var\(--su-ambra\);color:var\(--ambra\);line-height:1;[^}]*pointer-events:auto\}/u);
  assert.deepEqual(css.match(/pointer-events:(?!none)[a-z]+/gu), ['pointer-events:auto'], 'solo la X prende il mouse');
});
test('giro 4, X: ridisegnando con il mouse sopra la X si torna prima passanti; il clic svuota la tela vista', () => {
  const doc = documento(); const o = orologio(); const canale = { onmessage: null }; const chiamate = [];
  mouseFinto(doc, () => false); // il mouse lascia la X mentre si ridisegna: niente nuovo «sopra»
  const tela = creaTela({ document: doc, canale, schermo, leggi: leggiMessaggio, timer: o.timer, x: { sopra: () => chiamate.push('sopra'), fuori: () => chiamate.push('fuori'), togli: () => chiamate.push('togli') } });
  const manda = (m) => canale.onmessage({ data: m });
  manda(evento(EVENTO_TELA, { forme: [forma('t1')] }));
  tela.nodo.querySelector('button').dispatchEvent(new Event('mouseenter'));
  manda(evento(EVENTO_TELA, { forme: [forma('t1'), forma('t2')] }));
  assert.deepEqual(chiamate, ['sopra', 'fuori']);
  tela.nodo.querySelector('button').dispatchEvent(new Event('click'));
  manda(evento(EVENTO_TELA, { forme: [] }));
  assert.deepEqual(chiamate, ['sopra', 'fuori', 'togli']);
  assert.equal(tela.nodo.querySelectorAll('button').length, 0);
  assert.ok(!doc.body.classList.contains('tela-attiva'));
});
test('giro 6: col mouse fermo sulla X, ridisegnando o quando la X compare, la pagina rimanda «sopra»; senza il mouse no', () => {
  const doc = documento(); const o = orologio(); const canale = { onmessage: null }; const chiamate = []; let fermoSullaX = false;
  mouseFinto(doc, () => fermoSullaX);
  creaTela({ document: doc, canale, schermo, leggi: leggiMessaggio, timer: o.timer, x: { sopra: () => chiamate.push('sopra'), fuori: () => chiamate.push('fuori'), togli: () => chiamate.push('togli') } });
  const manda = (m) => canale.onmessage({ data: m });
  fermoSullaX = true;
  manda(evento(EVENTO_TELA, { forme: [forma('t1')] }));
  assert.deepEqual(chiamate, ['sopra'], 'la X compare sotto il mouse fermo');
  manda(evento(EVENTO_TELA, { forme: [forma('t1'), forma('t2')] }));
  assert.deepEqual(chiamate, ['sopra', 'fuori', 'sopra'], 'ridisegnata sotto il mouse fermo');
  fermoSullaX = false;
  manda(evento(EVENTO_TELA, { forme: [forma('t1')] }));
  assert.deepEqual(chiamate, ['sopra', 'fuori', 'sopra', 'fuori']);
});
test('giro 4, cura a: forma a x=1200 su uno schermo di 1280, senza frase e col nome lungo: la targhetta resta larga quanto serve e dentro lo schermo', () => {
  const stretto = { fx: 0, fy: 0, fw: 1280, fh: 800, scala: 1 };
  const nome = { ruolo: 'pulsante', nome: 'Impostazioni avanzate della sincronizzazione dei file condivisi con il gruppo di lavoro' };
  const t = disegnaTela({ document: documento(), schermo: stretto, forme: [leggiForma(forma('t1', { tipo: 'riquadro', frase: null, nome, rettangolo: { x: 1200, y: 300, w: 60, h: 30 } }))] }).nodo.querySelector('.scritta');
  assert.ok(t, 'la targhetta col solo nome vero c\'e');
  assert.ok(parseFloat(t.style.left) - parseFloat(t.style.maxWidth) >= 8, `${t.style.left} ${t.style.maxWidth}`);
  assert.ok(parseFloat(t.style.left) <= 1280);
  const css = readFileSync(new URL('../../src/styles/tela.css', import.meta.url), 'utf8');
  assert.match(css, /\.tela-strato \.scritta\{[^}]*width:max-content/u, 'senza, accanto al bordo destro la targhetta si stringe a una colonna');
});
test('giro 4, cura d: il nome vero sta sempre tra virgolette, anche quando sembra una frase', () => {
  const nome = (n) => disegnaTela({ document: documento(), schermo, forme: [leggiForma(forma('t1', { nome: { ruolo: 'pulsante', nome: n } }))] }).nodo.querySelector('.scritta__nome').textContent;
  assert.match(nome('Elimina account'), /pulsante: \u00abElimina account\u00bb/u);
  assert.match(nome('Premi OK: e sicuro'), /pulsante: \u00abPremi OK: e sicuro\u00bb/u);
  assert.match(nome('Dice \u00abok\u00bb qui'), /\u00abDice \u2039ok\u203a qui\u00bb/u, 'le virgolette dentro il nome non chiudono la nostra');
});
