/*
 * Galaxy V2, lotto 5, prima parte: il cielo fisso della Rich su una tela finta che registra. Il confronto coi pixel del bozzetto si fa nel browser
 * (stessa pagina, stessa scena, 8 viste); qui il cielo decorativo uguale al bozzetto (fixture letta dal bozzetto), la firma, la grana ×0,7,
 * lo strato fisso (costellazioni, corone, cinture, soli), lo scintillio che non passa sopra un sole, i bagliori dei soli.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CIELO_RICH, DisegnoRichCielo, GRANA, PROF, SpriteRich, TAVOLOZZE_RICH, bagliori, firmaCielo, orbite } from '../../src/features/galaxy/disegno-rich-cielo.ts';
import { TAVOLOZZE } from '../../src/features/galaxy/disegno-minimal.ts';
import { impronta } from '../../src/features/galaxy/disposizione.ts';
import { leggiFixture } from './aiuto-galaxy-misure.mjs';

/** Una tela finta: registra ogni chiamata con lo stato del momento (colori, trasparenza, tratteggio, composizione). */
function telaFinta(nome = '') {
  const ev = []; const st = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, font: '', dash: [], globalCompositeOperation: 'source-over' }; const pila = [];
  const g = new Proxy(st, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'eventi') return ev;
      if (k === 'nome') return nome;
      if (k === 'save') return () => pila.push({ ...o, dash: [...o.dash] });
      if (k === 'restore') return () => Object.assign(o, pila.pop());
      if (k === 'setLineDash') return (d) => { o.dash = [...d]; };
      if (k === 'createPattern') return (img) => { ev.push({ f: 'createPattern', a: [img] }); return { motivo: true }; };
      if (k.startsWith('create')) return () => ({ addColorStop(...a) { ev.push({ f: 'stop', a }); } });
      return (...a) => { ev.push({ f: k, a, fill: o.fillStyle, stroke: o.strokeStyle, alfa: o.globalAlpha, lw: o.lineWidth, dash: o.dash.length, op: o.globalCompositeOperation }); };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
  return g;
}
const tele = [];
const creaTela = () => { const c = { width: 0, height: 0, ctx: telaFinta('sprite') }; c.getContext = () => c.ctx; tele.push(c); return c; };
const sole = (i, x, y, cambia = {}) => ({ i, x, y, rs: 14, nLav: 0, nVis: 3, finite: 1, tok: 50_000, libere: false, cintura: 0, ext: 80, raggioMondo: 120, raggi: [40, 55.04, 55.01], ...cambia });
const scena = (cambia = {}) => ({ W: 1200, H: 800, dpr: 1, camera: { x: 10, y: -20, z: 0.5 }, soli: [sole(0, 300, 300, { nLav: 2 }), sole(1, 800, 500)],
  tutte: [[300, 300, 0], [800, 500, 1], [3000, 2000, 2]], estesi: new Map([[0, 80], [1, 80], [2, 60]]), acc: null, ...cambia });
const disegna = (s = scena(), pal = TAVOLOZZE.scuro, o = { grana: true }) => {
  const d = new DisegnoRichCielo(creaTela); const f = telaFinta('fondo'), b1 = telaFinta('b1'), b2 = telaFinta('b2'); d.disegna(f, [b1, b2], s, pal, o);
  return { d, f, b1, b2 };
};

test('GALAXY-RICH-CIELO-01 il cielo decorativo e le tavolozze sono quelli del bozzetto (fixture letta dal bozzetto)', () => {
  const B = leggiFixture('cielo-rich-bozzetto.json');
  const somma = (l) => { const o = {}; for (const q of l) for (const [k, v] of Object.entries(q)) if (typeof v === 'number') o[k] = (o[k] || 0) + v; else if (typeof v === 'boolean') o[k] = (o[k] || 0) + (v ? 1 : 0);
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(6)])); };
  const tieni = (q, chiavi) => Object.fromEntries(chiavi.map((k) => [k, q[k]]));
  for (const k of ['blob', 'polvere', 'stelle', 'bagliori', 'lontane', 'corsie']) {
    const mio = CIELO_RICH[k]; const rif = B[k]; assert.equal(mio.length, rif.n, k);
    const chiavi = Object.keys(rif.primi[0]); assert.deepEqual(mio.slice(0, 3).map((q) => tieni(q, chiavi)), rif.primi, `${k}: i primi tre`);
    assert.deepEqual(tieni(somma(mio), Object.keys(rif.somma)), rif.somma, `${k}: le somme`);
  }
  for (const tema of ['scuro', 'chiaro']) assert.deepEqual(JSON.parse(JSON.stringify(TAVOLOZZE_RICH[tema])), B.tavolozze[tema], tema);
  assert.deepEqual([...PROF], B.prof);
});

test('GALAXY-RICH-CIELO-02 il fondo si rifà solo se cambia la firma: camera, tema, sole scelto, grandezza di un sole, grana', () => {
  const s = scena(); const d = new DisegnoRichCielo(creaTela); const f = telaFinta(), b1 = telaFinta(), b2 = telaFinta(); const pal = TAVOLOZZE.scuro;
  assert.equal(d.disegna(f, [b1, b2], s, pal, { grana: true }), true); const n = f.eventi.length; assert.ok(n > 500, `molti tratti (${n})`);
  assert.equal(d.disegna(f, [b1, b2], s, pal, { grana: true }), false); assert.equal(f.eventi.length, n, 'stessa firma: niente');
  assert.equal(d.disegna(f, [b1, b2], s, pal, { grana: true }, true), true, 'forzato');
  const casi = [{ ...s, camera: { ...s.camera, x: 11 } }, { ...s, acc: 1 }, { ...s, soli: [sole(0, 300, 300, { nLav: 2, rs: 16 }), s.soli[1]] }, { ...s, soli: [sole(0, 300, 300), s.soli[1]] }];
  let rifatti = d.fondiRifatti;
  for (const c of casi) { assert.equal(d.disegna(f, [b1, b2], c, pal, { grana: true }), true); rifatti += 1; d.disegna(f, [b1, b2], s, pal, { grana: true }); rifatti += 1; }
  assert.equal(d.disegna(f, [b1, b2], s, TAVOLOZZE.chiaro, { grana: true }), true, 'tema'); assert.equal(d.disegna(f, [b1, b2], s, TAVOLOZZE.chiaro, { grana: false }), true, 'grana');
  assert.equal(d.fondiRifatti, rifatti + 2);
  assert.notEqual(firmaCielo(s, pal, { grana: true }), firmaCielo({ ...s, soli: [s.soli[0], { ...s.soli[1], raggi: [40] }] }, pal, { grana: true }), 'un\'orbita in meno');
  assert.equal(firmaCielo(s, pal, { grana: true }), firmaCielo({ ...s, camera: { ...s.camera, x: 10.04 } }, pal, { grana: true }), 'sotto il decimo di pixel niente');
});

test('GALAXY-RICH-CIELO-03 l\'ordine del fondo: cielo, nebulose, Via Lattea, reticolo, velo, grana, poi lo strato fisso coi soli in cima', () => {
  const { f } = disegna(); const ev = f.eventi; assert.deepEqual(ev[0], { ...ev[0], f: 'setTransform', a: [1, 0, 0, 1, 0, 0] });
  assert.deepEqual(ev[1].a, [0, 0, 1200, 800]); assert.equal(ev[1].f, 'fillRect'); assert.equal(ev[1].fill, TAVOLOZZE.scuro.cielo);
  const pattern = ev.findIndex((e) => e.f === 'createPattern'); const velo = ev.findLastIndex((e, i) => i < pattern && e.f === 'fillRect' && e.a[2] === 1200);
  assert.ok(velo > 0 && pattern > velo, 'la grana dopo il velo');
  assert.deepEqual(ev[pattern + 1].a, [0, 0, 1200, 800], 'la grana copre tutto');
  const soli = ev.filter((e) => e.f === 'drawImage' && e.a[3] === 28 && e.a[4] === 28); assert.equal(soli.length, 2, 'un disco per sole, 2·rs');
  assert.ok(ev.indexOf(soli[0]) > pattern, 'i soli sopra la grana');
  const reticolo = ev.filter((e) => e.f === 'stroke' && e.stroke === TAVOLOZZE_RICH.scuro.griglia); assert.equal(reticolo.length, 1, 'il reticolo in un tratto solo');
});

test('GALAXY-RICH-CIELO-04 grana ×0,7: alfa dei granelli fra 0,063 e 0,112 nello scuro, 0,056 e 0,105 nel chiaro; spenta = niente motivo', () => {
  assert.equal(GRANA, 0.7);
  for (const [tema, lo, hi] of [['scuro', 0.09, 0.16], ['chiaro', 0.08, 0.15]]) {
    tele.length = 0; const sp = new SpriteRich(creaTela); sp.grana(TAVOLOZZE_RICH[tema]); const c = tele.at(-1); assert.equal(c.width, 256);
    const alfe = c.ctx.eventi.filter((e) => e.f === 'fillRect').map((e) => Number(e.fill.match(/,([\d.]+)\)$/u)[1]));
    assert.equal(alfe.length, 2600); assert.ok(Math.min(...alfe) >= lo * 0.7 - 1e-9 && Math.max(...alfe) <= hi * 0.7 + 1e-9, `${tema}: ${Math.min(...alfe)}-${Math.max(...alfe)}`);
    assert.ok(Math.max(...alfe) > (lo + 0.06) * 0.7, `${tema}: la grana usa tutta la sua escursione`);
    const p = TAVOLOZZE_RICH[tema].polvere; const [r, g, b] = [1, 3, 5].map((i) => parseInt(p.slice(i, i + 2), 16)); assert.ok(c.ctx.eventi[0].fill.startsWith(`rgba(${r},${g},${b},`));
    sp.grana(TAVOLOZZE_RICH[tema]); assert.equal(tele.length, 1, 'fatta una volta per tema');
  }
  const { f } = disegna(scena(), TAVOLOZZE.scuro, { grana: false }); assert.equal(f.eventi.filter((e) => e.f === 'createPattern').length, 0);
});

test('GALAXY-RICH-CIELO-05 costellazioni: tratteggio fermo fra soli in ordine, fermate dove comincia un sistema; il sole scelto accende le sue due', () => {
  const { f } = disegna(); const ev = f.eventi; const pal = TAVOLOZZE.scuro;
  const tratto = ev.find((e) => e.f === 'stroke' && e.stroke === pal.linea && e.dash === 2); assert.ok(tratto, 'tratteggiate'); assert.equal(tratto.alfa, 0.5);
  const i = ev.indexOf(tratto); const linee = []; for (let k = i - 1; k >= 0 && ev[k].f !== 'beginPath'; k -= 1) linee.unshift(ev[k]);
  assert.equal(linee.filter((e) => e.f === 'moveTo').length, 2, 'due tratti per tre soli');
  const [ax, ay] = linee[0].a; const L = Math.hypot(500, 200); assert.ok(Math.abs(ax - (300 + (500 / L) * 88)) < 1e-9 && Math.abs(ay - (300 + (200 / L) * 88)) < 1e-9, 'parte a ext + 8');
  const vicini = scena({ tutte: [[300, 300, 0], [380, 300, 1]] }); const v = disegna(vicini).f.eventi; const tv = v.findIndex((e) => e.f === 'stroke' && e.dash === 2);
  assert.equal(v[tv - 1].f, 'beginPath', 'troppo vicini: nessun tratto');
  assert.equal(ev.filter((e) => e.f === 'stroke' && e.stroke === 'rgba(223,228,238,0.7)').length, 0, 'nessuno scelto');
  const acc = disegna(scena({ acc: 1 })).f.eventi; const acceso = acc.find((e) => e.f === 'stroke' && e.stroke === 'rgba(223,228,238,0.7)'); assert.ok(acceso); assert.equal(acceso.lw, 1.5);
  const ia = acc.indexOf(acceso); const da = acc.findLastIndex((e, k) => k < ia && e.f === 'beginPath');
  assert.deepEqual(acc.slice(da + 1, ia).filter((e) => e.f === 'lineTo').map((e) => e.a), [[300, 300], [3000, 2000]], 'verso il precedente e il seguente');
  assert.equal(ev.filter((e) => e.f === 'arc' && e.a[2] === 2 && e.fill === pal.linea).length, 3, 'un punto per ogni sole, anche fuori vista');
});

test('GALAXY-RICH-CIELO-06 corona, cintura e sole dal dato vero: chi lavora ha la corona piena e più grande, la cintura conta le finite', () => {
  const s = scena({ soli: [sole(0, 300, 300, { nLav: 2, cintura: 3, ext: 90 }), sole(1, 800, 500, { libere: true })] }); const { f } = disegna(s); const ev = f.eventi; const pal = TAVOLOZZE.scuro;
  const corone = ev.filter((e) => e.f === 'drawImage' && e.a[1] === e.a[2] && e.a[1] < -14 && e.alfa >= 0.7 && e.a[0].width === 256); assert.equal(corone.length, 2);
  const RC = (i, k) => { const h = impronta(`corona|${i}`); return 14 * k * (0.9 + ((h >>> 8) % 100) / 500); };
  assert.ok(Math.abs(-corone[0].a[1] - RC(0, 5.4)) < 1e-9 && corone[0].alfa === 1, 'al lavoro: 5,4 rs, piena');
  assert.ok(Math.abs(-corone[1].a[1] - RC(1, 4)) < 1e-9 && corone[1].alfa === 0.72, 'ferma: 4 rs, velata');
  const sassi = ev.filter((e) => e.f === 'arc' && e.fill === pal.finita && e.a[2] <= 0.75); assert.equal(sassi.length, Math.min(140, 3 * 6 + 24));
  const fascia = ev.find((e) => e.f === 'ellipse' && e.a[2] === 90 + 2 + 4 * 0.5); assert.ok(fascia, 'fuori dall\'ultima orbita'); assert.ok(Math.abs(fascia.a[3] - (94 * 0.88)) < 1e-9);
  const senza = disegna(scena()).f.eventi; assert.equal(senza.filter((e) => e.f === 'arc' && e.fill === pal.finita).length, 0, 'senza finite niente cintura');
  const anello = ev.find((e) => e.f === 'arc' && e.a[2] === 14 * 0.55); assert.ok(anello && ev[ev.indexOf(anello) + 1].stroke === pal.cielo, 'chat libere: anello di cielo');
  for (const [k, c] of corone.entries()) { const fam = impronta(`corona|${k}`) % 3; assert.equal(c.a[0].ctx.eventi.filter((e) => e.f === 'rotate').length, 22 + fam * 6, `sole ${k}: famiglia ${fam}`); }
  const molti = disegna(scena({ soli: [0, 1, 2, 3, 4, 5].map((i) => sole(i, 100 + i * 150, 300)) })).f.eventi.filter((e) => e.f === 'drawImage' && e.a[1] === e.a[2] && e.a[1] < -14 && e.alfa >= 0.7 && e.a[0].width === 256);
  const fams = molti.map((c, i) => [impronta(`corona|${i}`) % 3, c.a[0].ctx.eventi.filter((e) => e.f === 'rotate').length]); assert.ok(fams.some(([f]) => f === 2), 'una della terza famiglia');
  for (const [fam, n] of fams) assert.equal(n, 22 + fam * 6);
  tele.length = 0; const sp = new SpriteRich(creaTela); const p = TAVOLOZZE_RICH.scuro;
  const base = sp.sole(TAVOLOZZE.scuro, p, 'neutro'); assert.equal(sp.sole(TAVOLOZZE.scuro, p, 'neutro'), base); const caldo = sp.sole(TAVOLOZZE.scuro, p, 'caldo'); assert.notEqual(caldo, base);
  assert.equal(caldo.ctx.eventi.at(-1).fill, 'rgba(255,179,92,0.24)'); assert.equal(caldo.ctx.eventi.at(-1).op, 'source-atop');
  assert.equal(sp.sole(TAVOLOZZE.scuro, p, 'freddo').ctx.eventi.at(-1).fill, 'rgba(143,180,255,0.24)');
});

test('GALAXY-RICH-CIELO-07 orbite: una per raggio (al decimo), sul fondo, nel colore delle linee; senza pianeti visibili niente', () => {
  const g = telaFinta(); orbite(g, TAVOLOZZE.chiaro, sole(0, 100, 100)); const el = g.eventi.filter((e) => e.f === 'ellipse');
  assert.deepEqual(el.map((e) => e.a[2]), [40, 55]); assert.ok(Math.abs(el[1].a[3] - 55 * 0.88) < 1e-9);
  const tratto = g.eventi.find((e) => e.f === 'stroke'); assert.equal(tratto.stroke, TAVOLOZZE.chiaro.linea); assert.equal(tratto.alfa, 0.6);
  const s = telaFinta(); orbite(s, TAVOLOZZE.scuro, sole(0, 1, 1)); assert.equal(s.eventi.find((e) => e.f === 'stroke').alfa, 0.5);
  const v = telaFinta(); orbite(v, TAVOLOZZE.scuro, sole(0, 1, 1, { raggi: [] })); assert.equal(v.eventi.length, 0);
});

test('GALAXY-RICH-CIELO-08 scintillio: le stelle in due gruppi sulle due tele, i bagliori sulla seconda, mai sopra un sole', () => {
  const s = scena(); const { b1, b2 } = disegna(s);
  const punti = (t) => t.eventi.filter((e) => e.f === 'drawImage').map((e) => [e.a[1] + e.a[3] / 2, e.a[2] + e.a[4] / 2]);
  const p1 = punti(b1), p2 = punti(b2); assert.ok(p1.length > 5 && p2.length > 5, `${p1.length} / ${p2.length}`);
  assert.deepEqual(b1.eventi[0].f, 'setTransform'); assert.deepEqual(b1.eventi[1].a, [0, 0, 1200, 800], 'si pulisce prima');
  for (const [x, y] of [...p1, ...p2.slice(0, p2.length - 18)]) for (const q of s.soli) assert.ok(Math.hypot(x - q.x, y - q.y) >= q.rs * 1.6 + 4 - 1e-9, 'una stella sopra un sole');
  const grande = disegna(scena({ soli: [sole(0, 600, 400, { rs: 300 })] })); assert.ok(punti(grande.b1).length < p1.length / 2, 'un sole enorme spegne lo scintillio sotto di sé');
  const stelle2 = punti({ eventi: b2.eventi.slice(0, b2.eventi.findIndex((e) => e.f === 'save')) }); const chiavi1 = new Set(p1.map((q) => q.join(',')));
  assert.equal(stelle2.filter((q) => chiavi1.has(q.join(','))).length, 0, 'due gruppi disgiunti'); assert.ok(stelle2.length > 5);
  const ruotati = b2.eventi.filter((e) => e.f === 'rotate'); assert.ok(ruotati.length > 0 && ruotati.length <= 18, 'i bagliori ruotati, al massimo 18');
  assert.equal(b1.eventi.filter((e) => e.f === 'rotate').length, 0);
});

test('GALAXY-RICH-CIELO-09 i bagliori dei soli: forza da sessioni al lavoro e token, respiro di 5-9 s diverso per sole', () => {
  const l = bagliori([sole(0, 300, 300, { nLav: 3, tok: 10_000_000 }), sole(1, 100, 100, { nLav: 0, tok: null, nVis: 1, finite: 1 }), sole(2, 0, 0, { nLav: 1, tok: 100_000 })], true);
  assert.ok(Math.abs(l[0].alfa - 0.6) < 1e-9, 'pieno'); assert.ok(Math.abs(l[1].alfa - 0.6 * 0.18) < 1e-9, 'fermo, senza token');
  assert.ok(Math.abs(l[2].alfa - 0.6 * (0.18 + 0.55 / 3 + 0.27 / 3)) < 1e-9);
  assert.ok(Math.abs(l[0].lato - 14 * (2 + 1.2) * 2) < 1e-9); assert.ok(Math.abs(l[0].x - (300 - 14 * 3.2)) < 1e-9);
  assert.equal(l[0].colore, '255,214,160'); assert.equal(l[1].colore, '196,214,255'); assert.equal(bagliori([sole(0, 0, 0)], false)[0].colore, '255,214,140');
  l.forEach((q, k) => { const h = impronta(`sole|${k}`); assert.equal(q.periodo, 5 + (h % 400) / 100); assert.equal(q.ritardo, -((h % 900) / 100)); });
  for (const q of l) { assert.ok(q.periodo >= 5 && q.periodo < 9); assert.ok(q.ritardo <= 0 && q.ritardo > -9); }
  assert.notEqual(l[0].periodo, l[2].periodo); assert.ok(Math.abs(bagliori([sole(0, 0, 0)], false)[0].alfa - 0.4 * (0.18 + 0.27 * (Math.log10(50_000) - 4) / 3)) < 1e-9);
});

test('GALAXY-RICH-CIELO-10 gli sprite si fanno una volta per tema e per tinta; il caso della corona è fisso per famiglia', () => {
  tele.length = 0; const sp = new SpriteRich(creaTela); const p = TAVOLOZZE_RICH.scuro; const pal = TAVOLOZZE.scuro;
  sp.tema(pal, p); const n = sp.fatti; assert.equal(n, 11, 'via1, via2, galassia, 3 punti, bagliore, nebulose, nucleo, corsia, sole'); sp.tema(pal, p); assert.equal(sp.fatti, n);
  const a = sp.corona(pal, p, 'caldo', 1); assert.equal(sp.corona(pal, p, 'caldo', 1), a); assert.notEqual(sp.corona(pal, p, 'caldo', 2), a);
  const raggi = (c) => c.ctx.eventi.filter((e) => e.f === 'rotate').length; assert.equal(raggi(a), 28); assert.equal(raggi(sp.corona(pal, p, 'neutro', 0)), 22);
  const pm = (seme) => () => { seme = (seme * 16807) % 2147483647; return (seme - 1) / 2147483646; }; /* il seme del bozzetto: 11 + fam·97 */
  for (const fam of [0, 1, 2]) { const c = pm(11 + fam * 97); const a0 = (c() - 0.5) * 0.3; const primo = sp.corona(pal, p, 'freddo', fam).ctx.eventi.find((e) => e.f === 'rotate').a[0];
    assert.ok(Math.abs(primo - a0) < 1e-12, `famiglia ${fam}: il primo raggio`); }
  const b = new SpriteRich(creaTela).corona(pal, p, 'caldo', 1); assert.deepEqual(b.ctx.eventi.filter((e) => e.f === 'rotate').map((e) => e.a[0]), a.ctx.eventi.filter((e) => e.f === 'rotate').map((e) => e.a[0]));
  sp.tema(TAVOLOZZE.chiaro, TAVOLOZZE_RICH.chiaro); assert.equal(sp.fatti, n + 6 + 11, 'sei corone, poi gli undici del tema chiaro');
});
