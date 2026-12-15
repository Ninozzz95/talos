/*
 * Galaxy V2, lotto 5, terza parte: il fotogramma della Rich su tele finte che registrano. Il confronto coi pixel del bozzetto si fa nel browser
 * (stessa pagina, stessa scena, 8 viste: confronta-rich.mjs nella cartella del lotto); qui le quattro opzioni accese di serie e cosa cambia ognuna,
 * la ronda d'oro (chi ti serve fuori vista: segni sul bordo, gruppi, pillola), l'ordine delle passate, i bersagli e i nomi, e che niente fuori
 * dalla Galassia importi i moduli nuovi (con l'interruttore spento il prodotto resta quello di oggi).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DisegnoRich, QUATTRO, gruppiRonda, pillola, rondaFuori, tacche } from '../../src/features/galaxy/disegno-rich.ts';
import { TAVOLOZZE } from '../../src/features/galaxy/disegno-minimal.ts';
import { disponiSistema } from '../../src/features/galaxy/disposizione.ts';
import { magnitudineCorta, rigaCapitali, rigaToken, tokenCorti } from '../../src/features/galaxy/etichette-rich.ts';

/** Una tela finta: registra ogni chiamata col colore, la trasparenza e il carattere del momento; misura il testo a 7 px per lettera. */
function telaFinta(nome = '') {
  const ev = []; const st = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, font: '', letterSpacing: '0px', dash: [] }; const pila = [];
  return new Proxy(st, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'eventi') return ev;
      if (k === 'nome') return nome;
      if (k === 'save') return () => pila.push({ ...o, dash: [...o.dash] });
      if (k === 'restore') return () => Object.assign(o, pila.pop());
      if (k === 'setLineDash') return (d) => { o.dash = [...d]; };
      if (k === 'measureText') return (t) => ({ width: String(t).length * 7 });
      if (k === 'createImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
      if (k === 'createPattern') return (img) => { ev.push({ f: 'createPattern', a: [img] }); return { motivo: true }; };
      if (k.startsWith('create')) return (...a) => { ev.push({ f: k, a }); return { addColorStop() {} }; };
      return (...a) => { ev.push({ f: k, a, fill: o.fillStyle, stroke: o.strokeStyle, alfa: o.globalAlpha, lw: o.lineWidth, font: o.font, spazio: o.letterSpacing, dash: o.dash.length }); };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
}
let sprite = [];
const creaTela = () => { const c = { width: 0, height: 0, ctx: telaFinta('sprite') }; c.getContext = () => c.ctx; sprite.push(c); return c; };
const testiSprite = () => sprite.flatMap((c) => c.ctx.eventi.filter((e) => e.f === 'fillText').map((e) => ({ t: e.a[0], font: e.font, col: e.fill, spazio: e.spazio })));
const pal = TAVOLOZZE.scuro;

const corpi = [
  { id: 'chiede', stato: 'serve', token: 40_000, da: 9, haMotivo: true, contesto: null },
  { id: 'lavora', stato: 'lavoro', token: 250_000, da: 8, contesto: 60 },
  { id: 'rotto', stato: 'errore', token: null, da: 7, contesto: 30 },
  ...Array.from({ length: 8 }, (_, i) => ({ id: `fine${i}`, stato: 'finita', token: 1000, da: 1 - i, contesto: null })),
];
const W = 1400, H = 900;
function scena({ z = 1.4, sx = 700, sy = 450, conCometa = true } = {}) {
  const disposto = disponiSistema({ chiave: '3', ordine: 3, corpi }, { sx, sy, z, tMoto: 0, origine: 3, dVicino: Infinity, rich: true });
  const per = new Map(corpi.map((c) => [c.id, c]));
  return {
    W, H, dpr: 1, camera: { x: 0, y: 0, z }, enorme: false, locale: 'it-IT',
    sistemi: [{ chiave: '3', ordine: 3, sx, sy, disposto, raggioMondo: 120, ingombroMondo: disposto.ext / z, visti: corpi.map((c) => c.stato), nome: 'Progetto alfa', riassunto: '1 ti serve',
      tok: 291_000, rigaToken: '291 k token in tutto, mag. 3,9' }],
    comete: conCometa ? [{ id: 'auto', x: 200, y: 160, a0: 0.4, nome: 'Rapporto', frase: 'parte tra 5 min' }] : [],
    testi: { nome: (c) => `Sessione ${c.id}`, frase: (c) => `fa ${c.stato}`, finite: (n) => `${n} finite`, token: (c) => `token ${per.get(c.id).token ?? 'non misurato'}`,
      motivoIntero: () => 'Bash: npm test', fuoriVista: (n) => `${n} ti servono fuori vista`, altriAgenti: (n) => `+${n} agenti`,
      dati: (c) => ({ id: c.id, contesto: per.get(c.id).contesto ?? null, superficie: 'roccia', compattazioni: 1, cicatrici: 0, attrezzi: [], agenti: [], motivo: c.stato === 'serve' ? { tipo: 'permesso', attrezzo: 'Bash', cosa: 'npm test' } : null }) },
  };
}
const momento = { ora: 1_000_000, tMoto: 0, tDissolvenze: 0, calma: false, fermo: true, faro: 'minimal' };
function fotogramma({ o = QUATTRO, s = scena(), sc = {} } = {}) {
  sprite = []; const d = new DisegnoRich(creaTela); d.usaOpzioni(o);
  const t = { fondo: telaFinta('fondo'), brilli: [telaFinta('b1'), telaFinta('b2')], vivo: telaFinta('vivo'), opz: telaFinta('opz') };
  const esito = d.disegna(t, s, pal, momento, { area: { x0: 8, y0: 64, x1: W - 8, y1: H - 58 }, ...sc }, o, true);
  return { d, t, esito, testi: testiSprite() };
}

test('GALAXY-RICH-DIS-01: le quattro opzioni del bozzetto accese di serie (QUATTRO10 :1767), e solo quelle', () => {
  assert.deepEqual(Object.keys(QUATTRO).sort(), ['capitali', 'grana', 'ronda', 'tokmag']);
  assert.ok(Object.values(QUATTRO).every((v) => v === true)); assert.ok(Object.isFrozen(QUATTRO));
});

test('GALAXY-RICH-DIS-02: la ronda guarda fuori dall area con 14 px di margine e porta il segno sul bordo, nella direzione (ronda9 :2288)', () => {
  const A = { x0: 0, y0: 0, x1: 200, y1: 100 };
  const f = rondaFuori(A, [{ id: 'dentro', x: 50, y: 50 }, { id: 'destra', x: 400, y: 50 }, { id: 'su', x: 100, y: 13 }, { id: 'bordo', x: 15, y: 50 }]);
  assert.deepEqual(f.map((q) => q.id), ['destra', 'su'], 'dentro e a 15 px dal bordo non contano; a 13 px sì');
  const [d, s] = f;
  assert.ok(Math.abs(d.x - 193) < 1e-9 && Math.abs(d.y - 50) < 1e-9 && d.a === 0, `destra: ${JSON.stringify(d)}`);
  assert.ok(Math.abs(s.x - 100) < 1e-9 && Math.abs(s.y - 7) < 1e-9 && Math.abs(s.a + Math.PI / 2) < 1e-12, `su: ${JSON.stringify(s)}`);
});

test('GALAXY-RICH-DIS-03: i segni si raggruppano per lato (8 direzioni) entro 72 px, col numero e la direzione media (gruppiRonda10 :1879)', () => {
  const g = gruppiRonda([{ id: 'a', x: 1000, y: 300, a: 0.05 }, { id: 'b', x: 1000, y: 360, a: -0.05 }, { id: 'c', x: 1000, y: 600, a: 0.1 }, { id: 'd', x: 400, y: 10, a: -Math.PI / 2 }]);
  const ab = g.find((x) => x.ids.includes('a'));
  assert.deepEqual(ab.ids.sort(), ['a', 'b'], 'a e b sullo stesso lato a 60 px: un segno solo');
  assert.equal(ab.y, 330); assert.ok(Math.abs(ab.a) < 1e-12, 'la direzione media');
  assert.equal(g.length, 3, 'c troppo lontano, d su un altro lato');
  assert.equal(g.find((x) => x.ids.includes('d')).lato, 6);
});

test('GALAXY-RICH-DIS-04: la pillola in alto al centro dell area, fondo di cielo, bordo e testo d oro; torna la zona che occupa (pillola9 :2435)', () => {
  const g = telaFinta(); const z = pillola(g, pal, { x0: 8, y0: 64, x1: 1392, y1: 842 }, '3 ti servono fuori vista');
  const w = '3 ti servono fuori vista'.length * 7 + 24; const x = 700 - w / 2;
  assert.deepEqual(z, [x - 4, 74 - 4, w + 8, 34]);
  const ev = g.eventi; const riempi = ev.find((e) => e.f === 'fill'); const testo = ev.find((e) => e.f === 'fillText');
  assert.equal(riempi.fill, pal.cielo); assert.equal(riempi.alfa, 0.92);
  assert.equal(ev.find((e) => e.f === 'stroke').stroke, pal.serve); assert.equal(testo.fill, pal.serveP); assert.match(testo.font, /^600 12\.5px /u);
});

test('GALAXY-RICH-DIS-05: la tacca d oro: contorno di cielo largo, pieno oro, filo oro chiaro (tacche9 :2431)', () => {
  const g = telaFinta(); tacche(g, pal, 1, [{ x: 10, y: 20, a: 1 }, { x: 30, y: 40, a: 2 }]);
  const tratti = g.eventi.filter((e) => e.f === 'stroke'); const pieni = g.eventi.filter((e) => e.f === 'fill');
  assert.equal(pieni.length, 2); assert.ok(pieni.every((e) => e.fill === pal.serve));
  assert.deepEqual(tratti.map((e) => [e.stroke, e.lw]), [[pal.cielo, 5], [pal.serveP, 1.2], [pal.cielo, 5], [pal.serveP, 1.2]]);
  assert.deepEqual(g.eventi.filter((e) => e.f === 'rotate').map((e) => e.a[0]), [1, 2]);
});

test('GALAXY-RICH-DIS-06: le capitali incise: nome del progetto in maiuscole della lingua, Source Serif 600, spaziatura 0,14, inchiostro pieno', () => {
  const r = rigaCapitali({ t: 'Ìstanbul ilk', px: 17 }, 'tr-TR', pal);
  assert.equal(r.t, 'ÌSTANBUL İLK'); assert.equal(r.peso, 600); assert.equal(r.spazio, 0.14); assert.equal(r.col, '#ffffff'); assert.match(r.car, /Source Serif 4/u);
  assert.equal(rigaCapitali({ t: 'a', px: 15 }, 'it-IT', TAVOLOZZE.chiaro).col, '#000000');
  const con = fotogramma().testi; const senza = fotogramma({ o: { ...QUATTRO, capitali: false } }).testi;
  const nome = con.find((x) => x.t === 'PROGETTO ALFA'); assert.ok(nome, 'con le capitali il nome è in maiuscole');
  assert.match(nome.font, /^600 17px "Source Serif 4"/u); assert.equal(nome.spazio, '2.38px'); assert.equal(nome.col, '#ffffff');
  assert.ok(senza.some((x) => x.t === 'Progetto alfa') && !senza.some((x) => x.t === 'PROGETTO ALFA'), 'senza, il nome com è');
});

test('GALAXY-RICH-DIS-07: token e grandezza: sotto il nome da vicino, corsivo Source Serif 600 a 14 px; da lontano e da spenta no', () => {
  assert.equal(tokenCorti(52_400, 'it-IT', 'token'), '52 k token'); assert.equal(tokenCorti(1_250_000, 'en-US', 'tokens'), '1.25 M tokens'); assert.equal(tokenCorti(800, 'it-IT', 'token'), '800 token');
  assert.equal(magnitudineCorta(1000, 'it-IT'), '6,0'); assert.equal(magnitudineCorta(1_000_000, 'en-US'), '1.0');
  assert.deepEqual(rigaToken('x', pal), { t: 'x', px: 14, car: '"Source Serif 4", Georgia, serif', it: true, peso: 600, col: '#ffffff' });
  const vicino = fotogramma().testi; const tok = vicino.filter((x) => /^token |in tutto/u.test(x.t));
  assert.ok(tok.some((x) => x.t === '291 k token in tutto, mag. 3,9'), 'la riga del sole'); assert.ok(tok.some((x) => x.t === 'token 40000'), `la riga di un pianeta: ${JSON.stringify(vicino.map((x) => x.t))}`);
  assert.ok(tok.every((x) => /^italic 600 14px "Source Serif 4"/u.test(x.font)), JSON.stringify(tok.map((x) => x.font)));
  assert.ok(!fotogramma({ o: { ...QUATTRO, tokmag: false } }).testi.some((x) => /^token |in tutto/u.test(x.t)), 'spenta: nessuna riga');
  assert.ok(!fotogramma({ s: scena({ z: 0.5 }) }).testi.some((x) => /^token |in tutto/u.test(x.t)), 'da lontano: nessuna riga');
});

test('GALAXY-RICH-DIS-08: la ronda d oro sulla tela delle opzioni: chi ti serve fuori vista accende la pillola; spenta, la tela resta vuota', () => {
  const fuori = fotogramma({ s: scena({ sx: 2600, sy: 450, conCometa: false }) });
  assert.equal(fuori.esito.fuori.length, 1); assert.equal(fuori.esito.fuori[0].id, 'chiede'); assert.equal(fuori.esito.ronda.length, 1);
  assert.ok(fuori.t.opz.eventi.some((e) => e.f === 'fillText' && e.a[0] === '1 ti servono fuori vista')); assert.equal(fuori.esito.zoneOpz.length, 1);
  const spenta = fotogramma({ o: { ...QUATTRO, ronda: false }, s: scena({ sx: 2600, sy: 450, conCometa: false }) });
  assert.equal(spenta.esito.fuori.length, 0); assert.deepEqual(spenta.t.opz.eventi.map((e) => e.f), ['setTransform', 'clearRect']);
  const dentro = fotogramma(); assert.equal(dentro.esito.fuori.length, 0); assert.ok(!dentro.t.opz.eventi.some((e) => e.f === 'fillText'), 'tutti in vista: niente pillola');
});

test('GALAXY-RICH-DIS-09: la grana passa al cielo fisso, accesa di serie', () => {
  const pat = (r) => r.t.fondo.eventi.filter((e) => e.f === 'createPattern').length;
  assert.ok(pat(fotogramma()) >= 1); assert.equal(pat(fotogramma({ o: { ...QUATTRO, grana: false } })), 0);
});

test('GALAXY-RICH-DIS-10: la tela viva si pulisce a ogni fotogramma; sole, pianeti, cintura e cometa sono bersagli; i nomi non si coprono', () => {
  const { t, esito, d } = fotogramma();
  assert.deepEqual(t.vivo.eventi.slice(0, 2).map((e) => e.f), ['setTransform', 'clearRect']);
  const k = esito.bersagli.map((b) => b.k); const disp = scena().sistemi[0].disposto;
  assert.equal(k.filter((x) => x === 'stella').length, 1); assert.equal(k.filter((x) => x === 'pianeta').length, disp.corpi.length);
  assert.equal(k.filter((x) => x === 'cintura').length, disp.cintura.length ? 1 : 0); assert.equal(k.filter((x) => x === 'cometa').length, 1);
  const stella = esito.bersagli.find((b) => b.k === 'stella'); assert.equal(stella.r, Math.max(14, disp.rs + 4)); assert.equal(stella.occupa, stella.r);
  const chiede = esito.bersagli.find((b) => b.id === 'chiede'); assert.equal(chiede.occupa, Math.max(5, chiede.ext) + 3.5); assert.equal(chiede.r, Math.max(12, chiede.ext + 6));
  assert.ok(esito.nomi >= 4, `nomi posati ${esito.nomi}`);
  /* il motivo di «ti serve» da vicino: righe mono a 11 px nel cartiglio */
  assert.ok(testiSprite().some((x) => x.t === 'Bash: npm test' && /^500 11px "JetBrains Mono"/u.test(x.font)));
  /* il secondo fotogramma senza «forza» non rifà il cielo fisso */
  const f2 = telaFinta('fondo2'); d.disegna({ fondo: f2, brilli: [telaFinta(), telaFinta()], vivo: telaFinta(), opz: null }, scena(), pal, momento, {}, QUATTRO);
  assert.equal(f2.eventi.length, 0, 'cielo fermo: niente sul fondo');
});

test('GALAXY-RICH-DIS-11: il faro di «ti serve» e i brillamenti: un arco per chi lavora, al massimo 5, il faro attorno al pianeta che chiede', () => {
  const { t } = fotogramma(); const ev = t.vivo.eventi;
  const archi = ev.filter((e) => e.f === 'quadraticCurveTo'); assert.equal(archi.length, 1 + 1, 'un brillamento (una sessione al lavoro) e il ventaglio della coda della cometa');
  const pochi = fotogramma({ s: scena({ conCometa: false }) }).t.vivo.eventi.filter((e) => e.f === 'quadraticCurveTo'); assert.equal(pochi.length, 1);
});

test('GALAXY-RICH-DIS-12: con l interruttore spento il prodotto non cambia: niente fuori dalla Galassia importa i moduli della Rich', () => {
  const qui = path.dirname(fileURLToPath(import.meta.url)); const src = path.resolve(qui, '../../src');
  const nuovi = /(disegno-rich|disegno-rich-pianeti|disegno-rich-cielo|etichette-rich)\.ts/u; const chi = [];
  for (const f of fs.readdirSync(src, { recursive: true })) {
    const p = path.join(src, String(f)); if (!/\.(ts|tsx|js|mjs)$/u.test(p) || p.includes(`${path.sep}features${path.sep}galaxy${path.sep}`)) continue;
    if (nuovi.test(fs.readFileSync(p, 'utf8'))) chi.push(path.relative(src, p));
  }
  assert.deepEqual(chi, []);
});

test('GALAXY-RICH-DIS-13: i pianeti dettagliati leggono dati veri: superficie dalla famiglia del modello, atmosfera dal contesto, fasi che riprendono (B4 :880, :977)', async () => {
  const { superficieDi, spessoreAtm, conAtmosfera, FasiCorpi, fino3 } = await import('../../src/features/galaxy/disegno-rich-pianeti.ts');
  assert.equal(superficieDi('aion 2 pro'), 'bande'); assert.equal(superficieDi('GLM-5'), null); assert.equal(superficieDi('glm 5'), 'roccia');
  assert.equal(superficieDi('qwen3 (locale)'), 'ghiaccio'); assert.equal(superficieDi('local:gemma'), 'ghiaccio'); assert.equal(superficieDi(''), null); assert.equal(superficieDi(null), null);
  assert.equal(superficieDi('constructor'), null, 'un nome che coincide con una proprietà degli oggetti resta liscio');
  assert.equal(spessoreAtm(null, 10), 0); assert.equal(spessoreAtm(0, 10), 2.6); assert.equal(spessoreAtm(100, 20), 20 * 0.3); assert.equal(spessoreAtm(250, 20), 20 * 0.3, 'tetto a 100');
  assert.deepEqual(['serve', 'finita', 'nuova', 'lavoro', 'errore'].map(conAtmosfera), [false, false, false, true, true]);
  assert.deepEqual([fino3(-1), fino3(2.7), fino3(9), fino3(Number.NaN)], [0, 2, 3, 0]);
  const F = new FasiCorpi(); F.semina('a', 1, 10); assert.equal(F.fase('a', 0.5, 12), 2, 'riprende dalla fase seminata'); assert.equal(F.fase('a', 0.5, 11), 2, 'il tempo che torna indietro non la sposta');
  const nuova = F.fase('b', 1, 0); assert.ok(nuova >= 0 && nuova < 6.283, 'una fase nuova nasce dall impronta del nome, sul giro');
});

test('GALAXY-RICH-DIS-14: guardando indietro niente motivo; un sistema conta in vista fino a 80 px oltre il bordo, col suo ingombro (disegnaTuttoRich :697, :762)', () => {
  const motivo = (sc) => { const r = fotogramma({ sc }); return r.testi.some((x) => x.t === 'Bash: npm test'); };
  assert.equal(motivo({ indietro: 0 }), true); assert.equal(motivo({ indietro: 5 }), false, 'guardando indietro il motivo di adesso non vale');
  const e = scena().sistemi[0].disposto.ext; const stella = (sx) => fotogramma({ s: scena({ sx, conCometa: false }) }).esito.bersagli.some((b) => b.k === 'stella');
  assert.equal(stella(-e - 79), true, 'a 79 px oltre il bordo sinistro si disegna'); assert.equal(stella(-e - 81), false, 'a 81 px no');
  assert.equal(stella(W + e + 79), true); assert.equal(stella(W + e + 81), false);
});

test('GALAXY-RICH-DIS-15: la scia in tre tratti (0,18 · 0,36 · 0,6), i brillamenti al massimo 5, l anello di scelta a ext + 8 per «ti serve» e + 7 per gli altri', () => {
  const alfe = fotogramma({ s: scena({ conCometa: false }) }).t.vivo.eventi.filter((e) => e.f === 'ellipse').length;
  assert.ok(alfe >= 3, 'tre archi d orbita per la scia');
  const scia = fotogramma({ s: scena({ conCometa: false }) }).t.vivo.eventi.filter((e) => e.f === 'stroke' && e.stroke === pal.lavoro).map((e) => e.alfa);
  for (const a of [0.18, 0.36, 0.6]) assert.ok(scia.includes(a), `tratto a ${a}: ${JSON.stringify(scia)}`);
  /* sette sessioni al lavoro sullo stesso sole: cinque archi di plasma, non sette */
  const molti = [{ id: 's', stato: 'serve', token: 5000, da: 9, haMotivo: true }, ...Array.from({ length: 7 }, (_, i) => ({ id: `w${i}`, stato: 'lavoro', token: 5000, da: i, contesto: null }))];
  const d = disponiSistema({ chiave: '5', ordine: 5, corpi: molti }, { sx: 700, sy: 450, z: 1.4, tMoto: 0, origine: 3, dVicino: Infinity, rich: true });
  const s7 = { ...scena({ conCometa: false }), sistemi: [{ ...scena().sistemi[0], disposto: d, visti: molti.map((c) => c.stato) }] };
  const per = new Map(molti.map((c) => [c.id, c])); s7.testi = { ...s7.testi, token: (c) => `token ${per.get(c.id).token}`, dati: (c) => ({ id: c.id, contesto: null, superficie: null, compattazioni: 0, cicatrici: 0, attrezzi: [], agenti: [], motivo: null }) };
  assert.equal(fotogramma({ s: s7 }).t.vivo.eventi.filter((e) => e.f === 'quadraticCurveTo').length, 5);
  /* l anello di scelta: «ti serve» più largo di un pixel (il suo anello d oro è più spesso); col solo fuoco è tratteggiato */
  const anello = (sc, id) => { const r = fotogramma({ sc, s: scena({ conCometa: false }) }); const b = r.esito.bersagli.find((x) => x.id === id);
    return r.t.vivo.eventi.filter((e) => e.f === 'arc' && e.a[0] === b.x && e.a[1] === b.y).map((e) => +(e.a[2] - b.ext).toFixed(6)); };
  assert.ok(anello({ scelto: 'chiede' }, 'chiede').includes(8)); assert.ok(anello({ scelto: 'lavora' }, 'lavora').includes(7)); assert.ok(!anello({}, 'lavora').includes(7));
  const fuoco = fotogramma({ sc: { fuoco: 'lavora' }, s: scena({ conCometa: false }) }); const b = fuoco.esito.bersagli.find((x) => x.id === 'lavora');
  assert.ok(fuoco.t.vivo.eventi.some((e) => e.f === 'arc' && e.a[0] === b.x && Math.abs(e.a[2] - b.ext - 7) < 1e-9 && e.stroke === pal.anello && e.dash === 2), 'col fuoco senza il puntatore: tratteggio 3,3');
});

test('GALAXY-RICH-DIS-16: il lampo dura 1,4 s; i nomi non finiscono sotto la pillola della ronda (b9Zone, lampoRich :639)', () => {
  const lampo = (eta) => { const s = scena({ conCometa: false }); s.testi = { ...s.testi, lampo: (c) => (c.id === 'lavora' ? momento.ora - eta : 0) };
    const r = fotogramma({ s }); const b = r.esito.bersagli.find((x) => x.id === 'lavora'); const k = eta / 1400;
    return r.t.vivo.eventi.some((e) => e.f === 'arc' && e.a[0] === b.x && Math.abs(e.a[2] - (b.ext + 3 + k * 28)) < 1e-9); };
  assert.equal(lampo(1000), true, 'a 1 s il lampo c è ancora'); assert.equal(lampo(1500), false, 'a 1,5 s è finito');
  /* un sole che ti serve fuori vista accende la pillola; un altro sole sta proprio sotto: il suo nome va altrove */
  const lontano = disponiSistema({ chiave: '8', ordine: 8, corpi: [{ id: 'via', stato: 'serve', token: 9000, da: 1, haMotivo: true }] }, { sx: 3000, sy: 450, z: 1.4, tMoto: 0, origine: 3, dVicino: Infinity, rich: true });
  const sopra = []; for (const sy of [96, 104, 112, 120, 128, 136, 150, 170]) {
    const vicino = disponiSistema({ chiave: '9', ordine: 9, corpi: [{ id: 'qui', stato: 'lavoro', token: 9000, da: 1 }] }, { sx: 700, sy, z: 1.4, tMoto: 0, origine: 3, dVicino: Infinity, rich: true });
    const base = scena({ conCometa: false }).sistemi[0];
    const s = { ...scena({ conCometa: false }), sistemi: [{ ...base, chiave: '8', ordine: 8, sx: 3000, sy: 450, disposto: lontano, visti: ['serve'], nome: 'Lontano' },
      { ...base, chiave: '9', ordine: 9, sx: 700, sy, disposto: vicino, visti: ['lavoro'], nome: 'Sotto la pillola' }] };
    s.testi = { ...s.testi, dati: (c) => ({ id: c.id, contesto: null, superficie: null, compattazioni: 0, cicatrici: 0, attrezzi: [], agenti: [], motivo: c.id === 'via' ? { tipo: 'permesso', attrezzo: 'Bash', cosa: 'x' } : null }), token: () => 'token 9000' };
    const r = fotogramma({ s }); const [zx, zy, zw, zh] = r.esito.zoneOpz[0]; const nomi = new Set(sprite.filter((c) => c.ctx.eventi.some((e) => e.f === 'fillText'))); /* gli sprite delle righe, col loro margine di 4 px */
    for (const e of r.t.vivo.eventi) if (e.f === 'drawImage' && nomi.has(e.a[0])) { const [, x0, y0, w0, h0] = e.a; const x = x0 + 4, y = y0 + 4, w = w0 - 8, h = h0 - 8; if (x < zx + zw && x + w > zx && y < zy + zh && y + h > zy) sopra.push({ sy, x, y }); }
  }
  assert.deepEqual(sopra, [], 'nessun nome sotto la pillola');
});

test('GALAXY-RICH-DIS-17: il peso dei nomi come nel bozzetto (pesoEtichetta :1256): sotto il puntatore 8, cartiglio 4, «ti serve» 2, forte 1', async () => {
  const { pesoNome } = await import('../../src/features/galaxy/etichette-rich.ts');
  for (let m = 0; m < 16; m += 1) {
    const e = { x: 0, y: 0, r: 1, righe: [], vip: !!(m & 8), cartiglio: !!(m & 4), serve: !!(m & 2), forte: !!(m & 1) };
    assert.equal(pesoNome(e), m, JSON.stringify(e));
  }
});

test('GALAXY-RICH-DIS-18: l anello d oro di «ti serve» staccato almeno 2,5 px anche sui pianeti piccoli; le bande scorrono solo mentre lavora', async () => {
  const { pianeta, SpritePianeti, FasiCorpi } = await import('../../src/features/galaxy/disegno-rich-pianeti.ts');
  const { TAVOLOZZE_RICH } = await import('../../src/features/galaxy/disegno-rich-cielo.ts');
  const S = new SpritePianeti(creaTela).tema(pal, TAVOLOZZE_RICH.scuro.alone, TAVOLOZZE_RICH.scuro.polvere);
  const dati = (id, superficie = null) => ({ id, contesto: null, superficie, compattazioni: 0, cicatrici: 0, attrezzi: [], agenti: [], motivo: null });
  const base = { x: 100, y: 100, versoSole: 0, sole: [0, 100], vicino: true, liv: 'sessione', nomi: false, calma: false, ora: 0, tMoto: 0, alfa: 1, etichette: null, occupati: null };
  for (const r of [4, 10]) {
    const g = telaFinta(); pianeta(g, pal, S, new FasiCorpi(), { ...base, dati: dati('s'), st: 'serve', r });
    const atteso = r * 1.12 + Math.max(2.5, r * 0.45);
    assert.ok(g.eventi.some((e) => e.f === 'arc' && Math.abs(e.a[2] - atteso) < 1e-9), `r ${r}: anello a ${atteso}`);
  }
  const fasi = (st) => { const F = new FasiCorpi(); F.semina('b', 1, 0); const g = telaFinta(); pianeta(g, pal, S, F, { ...base, dati: dati('b', 'bande'), st, r: 12, tMoto: 10 }); return F.fase('b', 0, 10); };
  assert.ok(Math.abs(fasi('lavoro') - (1 + 10 * 0.22)) < 1e-9, 'al lavoro le bande avanzano di 0,22 al secondo'); assert.equal(fasi('pausa'), 1, 'in pausa restano ferme');
  /* da vicino l atmosfera colora anche il bordo del corpo: un gradiente radiale da 0,72 del raggio al bordo */
  const g = telaFinta(); pianeta(g, pal, S, new FasiCorpi(), { ...base, dati: { ...dati('a'), contesto: 50 }, st: 'lavoro', r: 12 });
  assert.ok(g.eventi.some((e) => e.f === 'createRadialGradient' && Math.abs(e.a[2] - 12 * 0.72) < 1e-9 && e.a[5] === 12), 'gradiente interno da 0,72 r');
});
