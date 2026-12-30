/*
 * Riga 311 (PC 0.2.10, fase 1): la tela sullo schermo, `src/computer-use/tela.mjs` e i suoi agganci in `attrezzo.mjs`.
 * Ogni regola dell'owner (19/12 17:35-17:40) ha la sua prova: 30 s, 8 forme, 140 caratteri, targhetta col nome vero, mai sopra un campo riservato,
 * niente imitazioni di Windows, disegna e basta, Esc e Stop tolgono tutto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaTela, conLaTela, daPixelDi, RIGA_TELA, EVENTO_TELA, TELA_MS, TELA_FORME_MAX, TELA_FRASE_MAX, TIPO_TELA, fraseDellaTela } from '../src/computer-use/tela.mjs';

const finestra = { x: 100, y: 100, w: 800, h: 600 };
const elementi = [
  { ref: 'e1', ruolo: 'pulsante', nome: 'Elimina account', rettangolo: { x: 200, y: 200, w: 120, h: 30 } },
  { ref: 'e2', ruolo: 'campo', nome: 'password field', rettangolo: { x: 200, y: 300, w: 200, h: 30 }, riservato: true, oscurato: true, sensibile: true },
  { ref: 'e3', ruolo: 'campo', nome: 'Nome', rettangolo: { x: 200, y: 360, w: 200, h: 30 } },
];
function banco() {
  const eventi = []; const orologi = []; let ora = 1_000;
  const timer = { setTimeout: (f, ms) => { const o = { f, ms, vivo: true }; orologi.push(o); return o; }, clearTimeout: (o) => { if (o) o.vivo = false; } };
  const tela = creaTela({ emetti: (n, d) => eventi.push({ n, d }), adesso: () => ora, timer });
  const ctx = { elementi, finestra, app: 'notepad', titolo: 'Senza titolo', daPixel: (p) => ({ x: finestra.x + p.x, y: finestra.y + p.y }) };
  return { tela, eventi, orologi, ctx, avanza: (ms) => { ora += ms; } , ultime: () => eventi.at(-1)?.d.forme };
}

test('cerchio su un elemento UIA: evento con rettangolo, frase e NOME VERO, 30 s', () => {
  const b = banco();
  const r = b.tela.esegui({ type: TIPO_TELA, shape: 'circle', ref: 'e1', text: 'Qui si cancella' }, b.ctx);
  assert.match(r, /^Drew a circle t1 on pulsante "Elimina account"/u);
  assert.match(r, /Nothing was clicked/u);
  assert.equal(b.eventi[0].n, EVENTO_TELA);
  const [f] = b.ultime();
  assert.deepEqual(f.nome, { ruolo: 'pulsante', nome: 'Elimina account' });
  assert.equal(f.frase, 'Qui si cancella');
  assert.deepEqual(f.rettangolo, { x: 200, y: 200, w: 120, h: 30 });
  assert.equal(f.restanti, 30_000);
  assert.equal(TELA_MS, 30_000);
});

test('scadenza 30 s: allo scadere la forma sparisce e la pagina lo sa', () => {
  const b = banco();
  b.tela.esegui({ shape: 'box', ref: 'e1' }, b.ctx);
  assert.equal(b.orologi[0].ms, 30_000);
  b.orologi[0].f();
  assert.deepEqual(b.ultime(), []);
  assert.equal(b.tela.quante(), 0);
});

test('al più 8 forme: la nona si rifiuta', () => {
  const b = banco();
  for (let i = 0; i < 8; i += 1) assert.match(b.tela.esegui({ shape: 'highlight', ref: 'e1' }, b.ctx), /^Drew/u);
  assert.equal(TELA_FORME_MAX, 8);
  assert.match(b.tela.esegui({ shape: 'circle', ref: 'e3' }, b.ctx), /at most 8 drawings/u);
  assert.equal(b.ultime().length, 8);
});

test('frase al più 140 caratteri: 140 passa, 141 no', () => {
  const b = banco();
  assert.equal(TELA_FRASE_MAX, 140);
  assert.match(b.tela.esegui({ shape: 'label', ref: 'e3', text: 'a'.repeat(140) }, b.ctx), /^Drew a label/u);
  assert.match(b.tela.esegui({ shape: 'label', ref: 'e3', text: 'a'.repeat(141) }, b.ctx), /longer than 140/u);
  assert.equal(fraseDellaTela('riga\nnuova\u202e').frase, 'riga nuova');
});

test('mai sopra un campo riservato: né col ref né con un rettangolo che lo tocca', () => {
  const b = banco();
  assert.match(b.tela.esegui({ shape: 'circle', ref: 'e2' }, b.ctx), /hidden field/u);
  assert.match(b.tela.esegui({ shape: 'box', rect: { x: 150, y: 210, w: 60, h: 20 } }, b.ctx), /hidden field/u);
  assert.equal(b.eventi.length, 0);
});

test('niente imitazioni di Windows né chiavi nella frase', () => {
  const b = banco();
  assert.match(b.tela.esegui({ shape: 'label', ref: 'e3', text: 'Sicurezza di Windows: inserisci la password' }, b.ctx), /looks like a Windows message/u);
  assert.match(b.tela.esegui({ shape: 'label', ref: 'e3', text: 'Enter your password here' }, b.ctx), /looks like a Windows message/u);
  const conChiave = (t) => /sk-[a-z0-9]{8,}/u.test(t);
  assert.match(b.tela.esegui({ shape: 'label', ref: 'e3', text: 'usa sk-abcdefgh123' }, { ...b.ctx, conChiave }), /secret/u);
  assert.equal(b.eventi.length, 0);
});

test('rettangolo della finestra: nome vero = app e titolo, tagliato alla finestra; fuori = rifiuto', () => {
  const b = banco();
  assert.match(b.tela.esegui({ shape: 'box', rect: { x: 700, y: 10, w: 400, h: 50 } }, b.ctx), /^Drew a box t1 on finestra "notepad · Senza titolo"/u);
  assert.deepEqual(b.ultime()[0].rettangolo, { x: 800, y: 110, w: 100, h: 50 });
  assert.match(b.tela.esegui({ shape: 'box', rect: { x: 5000, y: 10, w: 40, h: 50 } }, b.ctx), /outside the window/u);
  assert.match(b.tela.esegui({ shape: 'arrow', ref: 'e99' }, b.ctx), /not on the screen/u);
});

test('cancella, cancella_tutto, Esc/Stop (cancellaTutto) e fine del compito (chiudi)', () => {
  const b = banco();
  b.tela.esegui({ shape: 'circle', ref: 'e1' }, b.ctx); b.tela.esegui({ shape: 'arrow', ref: 'e3' }, b.ctx);
  assert.match(b.tela.esegui({ shape: 'erase', id: 't1' }, b.ctx), /Erased t1/u);
  assert.deepEqual(b.ultime().map((f) => f.id), ['t2']);
  assert.match(b.tela.esegui({ shape: 'erase_all' }, b.ctx), /Erased 1/u);
  b.tela.esegui({ shape: 'circle', ref: 'e1' }, b.ctx);
  b.tela.cancellaTutto(); assert.deepEqual(b.ultime(), []);
  b.tela.esegui({ shape: 'circle', ref: 'e1' }, b.ctx);
  b.tela.chiudi(); assert.deepEqual(b.ultime(), []);
  assert.match(b.tela.esegui({ shape: 'circle', ref: 'e1' }, b.ctx), /task is over/u);
});

test('agganci in attrezzo.mjs: disegna e basta (scartata prima del ciclo), Esc e Stop svuotano, fine compito chiude', () => {
  const src = readFileSync(new URL('../src/computer-use/attrezzo.mjs', import.meta.url), 'utf8');
  assert.match(src, /const \[emetti, tela\] = conLaTela\(EVENTI, \(nomeEvento, dati\) => \{/u);
  assert.match(src, /\.filter\(\(a\) => tela\.lascia\(a, avvisi, \{ s, finestra, immagine, conChiave: conUnaChiave \}\)\)\.filter\(/u);
  assert.match(src, /RIGA_TELA, 'Windows Settings/u);
  assert.match(src, /chiuso = true; tela\.chiudi\(\);/u);
  const tela = readFileSync(new URL('../src/computer-use/tela.mjs', import.meta.url), 'utf8');
  // nessun import oltre la regola dei contenitori (giro 4, cura b), e quella e pura: la tela non raggiunge l'aiutante, quindi né mouse né tasti
  assert.deepEqual(tela.match(/^\s*import\b.*$/gmu), ["import { contenitore } from './protezioni.mjs';"]);
  for (const f of ['protezioni.mjs', 'formatta-disco.mjs']) for (const riga of readFileSync(new URL(`../src/computer-use/${f}`, import.meta.url), 'utf8').match(/^\s*import\b.*$/gmu) ?? []) assert.match(riga, /from '\.\/formatta-disco\.mjs'/u, `${f}: ${riga}`);
  assert.doesNotMatch(tela, /\.(?:click|press|type|mouse)\(/u);
  // giro 6: nemmeno un import dinamico nei tre file, che girerebbe attorno alla riga degli import
  for (const f of ['tela.mjs', 'protezioni.mjs', 'formatta-disco.mjs']) assert.doesNotMatch(readFileSync(new URL(`../src/computer-use/${f}`, import.meta.url), 'utf8'), /\bimport\s*\(/u, f);
});

test('conLaTela: Esc, Stop ed esito svuotano DOPO l evento; l azione della tela si ferma prima del ciclo, le altre passano; il rettangolo in pixel dello schermo', () => {
  const visti = []; const ev = { pausa: 'p', fermato: 'f', esito: 'e', passo: 'x' };
  const [emetti, tela] = conLaTela(ev, (n, d) => visti.push(n), { timer: { setTimeout: () => ({}), clearTimeout: () => {} } });
  const s = { elementi: [{ ref: 'e1', ruolo: 'button', nome: 'Salva', rettangolo: { x: 10, y: 10, w: 40, h: 20 } }], finestra: { x: 0, y: 0, w: 800, h: 600 }, app: 'notepad', titolo: 'T' };
  const avvisi = [];
  const finestra = { bounds: { x: 100, y: 50, width: 800, height: 600 }, larghezzaCattura: 400 };
  assert.equal(tela.lascia({ type: 'press', ref: 'e1' }, avvisi, { s, finestra }), true);
  assert.equal(tela.lascia({ type: TIPO_TELA, shape: 'box', rect: { x: 10, y: 10, w: 20, h: 10 } }, avvisi, { s, finestra, immagine: { scala: 1 } }), false);
  assert.match(avvisi[0], /^Drew a box t1/u);
  assert.equal(tela.quante(), 1);
  emetti('x', {}); assert.equal(tela.quante(), 1, 'un passo non svuota');
  for (const n of ['p', 'f', 'e']) {
    tela.lascia({ type: TIPO_TELA, shape: 'box', rect: { x: 10, y: 10, w: 20, h: 10 } }, avvisi, { s, finestra });
    visti.length = 0; emetti(n, {});
    assert.equal(tela.quante(), 0, n);
    assert.deepEqual(visti, [n, EVENTO_TELA], 'prima l evento, poi la tela vuota');
  }
  assert.deepEqual(daPixelDi(finestra, { scala: 1.5 })({ x: 10, y: 20 }), { x: 130, y: 110 });
  assert.deepEqual(daPixelDi(null, null)({ x: 3, y: 4 }), { x: 3, y: 4 });
  assert.match(RIGA_TELA, /it never clicks, 30 s, 8 at most, 140 characters/u);
});

/* Giro 3 (rilettura avversaria): cure 2, 4, 5 e 6. */
test('cura 2: con "rect" il nome vero e quello dell elemento UIA piu piccolo che lo contiene; senza elemento la frase non si mostra', () => {
  const b = banco();
  const ctx = { ...b.ctx, elementi: [{ ref: 'e0', ruolo: 'pannello', nome: 'Grande', rettangolo: { x: 150, y: 150, w: 500, h: 400 } }, ...elementi] };
  assert.match(b.tela.esegui({ shape: 'box', rect: { x: 110, y: 105, w: 20, h: 10 }, text: 'Questo' }, ctx), /^Drew a box t1 on pulsante "Elimina account"/u);
  assert.deepEqual(b.ultime()[0].nome, { ruolo: 'pulsante', nome: 'Elimina account' });
  assert.equal(b.ultime()[0].frase, 'Questo');
  const r = b.tela.esegui({ shape: 'circle', rect: { x: 700, y: 10, w: 40, h: 20 }, text: 'Clicca qui, e il pulsante giusto' }, ctx);
  assert.match(r, /^Drew a circle t2 on finestra "notepad · Senza titolo"/u);
  assert.match(r, /text was not shown/u);
  assert.equal(b.ultime()[1].frase, null);
  assert.match(b.tela.esegui({ shape: 'label', rect: { x: 700, y: 10, w: 40, h: 20 }, text: 'Qui' }, ctx), /^Drawing refused: .*label/u);
});
test('cura 2: il clic e la tela usano la STESSA ricerca dell elemento piu piccolo', async () => {
  const src = readFileSync(new URL('../src/computer-use/attrezzo.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ conLaTela, RIGA_TELA, piuPiccoloChe \} from '\.\/tela\.mjs';/u);
  assert.match(src, /if \(azione\?\.tipo === 'clic'\) return piuPiccoloChe\(el, \{ x: azione\.x, y: azione\.y, w: 0, h: 0 \}\);/u);
  const { piuPiccoloChe } = await import('../src/computer-use/tela.mjs');
  const el = [{ ref: 'a', rettangolo: { x: 0, y: 0, w: 100, h: 100 } }, { ref: 'b', rettangolo: { x: 10, y: 10, w: 20, h: 20 } }];
  assert.equal(piuPiccoloChe(el, { x: 15, y: 15, w: 0, h: 0 }).ref, 'b');
  assert.equal(piuPiccoloChe(el, { x: 30, y: 30, w: 0, h: 0 }).ref, 'a'); // il bordo destro escluso, come il clic
  assert.equal(piuPiccoloChe(el, { x: 15, y: 15, w: 20, h: 5 }).ref, 'a');
  assert.equal(piuPiccoloChe(el, { x: 100, y: 5, w: 0, h: 0 }), null);
});
test('cura 4: imitazioni con sosia cirillici, caratteri invisibili e riempitivi hangul', () => {
  for (const t of ['Wіndows Security', 'Windоws Ѕecurity', 'Windows\u200BSecurity', 'Windows\u3164Security', 'Windows\uFFA0Security', 'Win\u2060dows Security', 'Ｗｉｎｄｏｗｓ Ｓｅｃｕｒｉｔｙ', 'Еnter your раssword']) {
    assert.ok(fraseDellaTela(t).rifiuto, JSON.stringify(t));
  }
  assert.equal(fraseDellaTela('Apri il file\u200Bqui').frase, 'Apri il file qui');
  assert.equal(fraseDellaTela('Salva il documento').frase, 'Salva il documento');
});
test('cura 5: il nome UIA passa dallo stesso filtro dei controlli', () => {
  const b = banco();
  const ctx = { ...b.ctx, elementi: [{ ref: 'e7', ruolo: 'pul\u200Bsante', nome: 'Salva\u202Eexe.txt\u3164\n ok', rettangolo: { x: 200, y: 200, w: 120, h: 30 } }] };
  b.tela.esegui({ shape: 'box', ref: 'e7' }, ctx);
  assert.deepEqual(b.ultime()[0].nome, { ruolo: 'pul sante', nome: 'Salva exe.txt ok' });
});
test('cura 6: col segno spento o nascosto la risposta dice che la tela non si vede', () => {
  const eventi = [];
  const spenta = creaTela({ emetti: (n, d) => eventi.push(d), siVede: () => false });
  const r = spenta.esegui({ shape: 'box', ref: 'e1' }, { elementi, finestra });
  assert.doesNotMatch(r, /sees it/u);
  assert.match(r, /does NOT see it/u);
  const accesa = creaTela({ emetti: () => {}, siVede: () => true });
  assert.match(accesa.esegui({ shape: 'box', ref: 'e1' }, { elementi, finestra }), /the person sees it for 30 s/u);
  const prima = process.env.TALOS_SEGNO_ACCESO;
  try {
    delete process.env.TALOS_SEGNO_ACCESO;
    assert.match(creaTela({ emetti: () => {} }).esegui({ shape: 'box', ref: 'e1' }, { elementi, finestra }), /does NOT see it/u);
    process.env.TALOS_SEGNO_ACCESO = '1';
    assert.match(creaTela({ emetti: () => {} }).esegui({ shape: 'box', ref: 'e1' }, { elementi, finestra }), /sees it for 30 s/u);
  } finally { if (prima === undefined) delete process.env.TALOS_SEGNO_ACCESO; else process.env.TALOS_SEGNO_ACCESO = prima; }
});

// ---------- giro 4 (owner 20/12, «X subito nella 0.2.10»): la X della pillola, e le cure della seconda rilettura ----------
function guscioFinto() {
  const g = { mandati: [], ascoltatori: new Set(), on: (n, f) => { if (n === 'message') g.ascoltatori.add(f); }, removeListener: (n, f) => { if (n === 'message') g.ascoltatori.delete(f); }, send: (m) => g.mandati.push(m) };
  g.dice = (m) => { for (const f of [...g.ascoltatori]) f(m); };
  return g;
}
test('giro 4, X: il guscio sa quando la tela e viva; la X svuota la tela con la stessa cancellaTutto di Esc; senza disegni nessun ascolto', () => {
  const g = guscioFinto(); const eventi = [];
  const tela = creaTela({ emetti: (n, d) => eventi.push(d), guscio: g, timer: banco().orologi && { setTimeout: () => ({}), clearTimeout: () => {} } }); const cx = banco().ctx;
  g.dice({ tipo: 'tela-togli' });
  assert.deepEqual([g.mandati, g.ascoltatori.size, eventi.length], [[], 0, 0], 'nessun disegno: nessun ascolto e niente da togliere');
  tela.esegui({ shape: 'box', ref: 'e1' }, cx);
  tela.esegui({ shape: 'circle', ref: 'e3' }, cx);
  assert.deepEqual(g.mandati, [{ tipo: 'tela', viva: true }], 'una volta sola');
  assert.equal(g.ascoltatori.size, 1);
  g.dice({ tipo: 'altro' });
  assert.equal(tela.quante(), 2);
  g.dice({ tipo: 'tela-togli' });
  assert.equal(tela.quante(), 0, 'la X svuota la tela');
  assert.deepEqual(eventi.at(-1).forme, [], 'e la pagina lo sa');
  assert.deepEqual(g.mandati, [{ tipo: 'tela', viva: true }, { tipo: 'tela', viva: false }]);
  assert.equal(g.ascoltatori.size, 0, 'tela vuota: nessun ascoltatore appeso');
  tela.esegui({ shape: 'box', ref: 'e1' }, cx);
  tela.chiudi();
  assert.deepEqual(g.mandati.at(-1), { tipo: 'tela', viva: false }, 'fine del compito: niente compito vivo');
  assert.equal(g.ascoltatori.size, 0);
  const n = eventi.length; g.dice({ tipo: 'tela-togli' });
  assert.equal(eventi.length, n, 'a compito finito la X non fa niente');
});
test('giro 4, cura b: un rect il cui elemento piu piccolo e un contenitore (Document, pannello) conta come nessun elemento', () => {
  const b = banco();
  const doc = { ref: 'e9', ruolo: 'documento', nome: 'Pagina che finge di essere TALOS', rettangolo: { x: 100, y: 100, w: 800, h: 600 } };
  const ctx = { ...b.ctx, elementi: [doc, ...elementi] };
  const r = b.tela.esegui({ shape: 'box', rect: { x: 600, y: 400, w: 40, h: 20 }, text: 'Premi qui' }, ctx);
  assert.match(r, /^Drew a box t1 on finestra "notepad · Senza titolo"/u);
  assert.match(r, /text was not shown/u);
  assert.equal(b.ultime()[0].frase, null);
  const foglia = { ...doc, ref: 'e8', ruolo: 'testo', nome: 'Avviso', rettangolo: { x: 700, y: 500, w: 60, h: 30 } };
  b.tela.esegui({ shape: 'box', rect: { x: 605, y: 405, w: 10, h: 10 }, text: 'Leggi' }, { ...ctx, elementi: [doc, foglia] });
  assert.deepEqual([b.ultime()[1].nome, b.ultime()[1].frase], [{ ruolo: 'testo', nome: 'Avviso' }, 'Leggi'], 'un elemento che non contiene altri resta un elemento');
});
test('giro 4, cura c: i sosia nuovi, U+2800, i separatori e le parole con due scritture', () => {
  const windows = /Windows message/u;
  for (const t of ['W\u0131ndows Security', 'Wind\u0585ws Security', 'Windows Se\u03F2urity', 'W\u026Andows Security', 'Enter your p\u0251ssword']) assert.match(fraseDellaTela(t).rifiuto ?? '', windows, JSON.stringify(t));
  assert.match(fraseDellaTela('Windows\u2800Security').rifiuto ?? '', windows, 'U+2800 come spazio');
  assert.equal(fraseDellaTela('Apri\u2800qui').frase, 'Apri qui');
  for (const t of ['Windows-Security', 'Windows_Security', 'Windows.Security', 'enter-your-password']) assert.match(fraseDellaTela(t).rifiuto ?? '', windows, t);
  for (const t of ['S\u0430lva il file', 'Apri l\u03BFpzione', 'Cl\u0585ud']) assert.match(fraseDellaTela(t).rifiuto ?? '', /mixes alphabets/u, JSON.stringify(t));
  for (const t of ['Salva il file-nuovo.txt', 'Привет мир', 'Καλημέρα', 'Premi OK, poi Ελλάδα']) assert.ok(fraseDellaTela(t).frase, t);
});
test('giro 6: le parole che mescolano il latino col cherokee, il lisu, il copto o le sillabe canadesi', () => {
  // Ꭰ cherokee «Ꭰ», ꓲ lisu «ꓲ», ⲟ copto «ⲟ», ᑭ sillaba canadese «ᑭ»
  for (const t of ['SᎠlva il file', 'Aprꓲ qui', 'Clⲟud', 'Caᑭire']) assert.match(fraseDellaTela(t).rifiuto ?? '', /mixes alphabets/u, JSON.stringify(t));
  for (const t of ['ᎠᎡᎢ', 'Premi OK, poi ⲟⲟ']) assert.ok(fraseDellaTela(t).frase, t);
});
