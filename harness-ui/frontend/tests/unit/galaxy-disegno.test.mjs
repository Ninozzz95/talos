/*
 * Galaxy V2, lotto 4 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L4), seconda parte: il disegno della Minimal su una tela finta che registra.
 * Il confronto coi pixel del bozzetto si fa nel browser (stessa pagina, stessa scena): qui l'ordine del disegno, il cielo fisso, i colori, le forme.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR, DisegnoMinimal, FONDO, TAVOLOZZE, faro, livelloDi, ordina, segno, tintaSole } from '../../src/features/galaxy/disegno-minimal.ts';
import { aSchermo, disponiSistema, disponiSistemi, distanzeVicini, origineSoli } from '../../src/features/galaxy/disposizione.ts';
import { STATI_GALAXY } from '../../src/features/galaxy/stati.ts';
import { leggiFixture } from './aiuto-galaxy-misure.mjs';

/** Una tela finta: registra ogni chiamata con lo stato del momento (colori, trasparenza, tratteggio). */
function telaFinta() {
  const ev = []; const st = { fillStyle: '', strokeStyle: '', globalAlpha: 1, lineWidth: 1, font: '', dash: [] }; const pila = [];
  const g = new Proxy(st, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'eventi') return ev;
      if (k === 'save') return () => pila.push({ ...o, dash: [...o.dash] });
      if (k === 'restore') return () => Object.assign(o, pila.pop());
      if (k === 'setLineDash') return (d) => { o.dash = [...d]; };
      if (k === 'measureText') return (t) => ({ width: String(t).length * (parseFloat(o.font.split(' ')[1]) || 10) * 0.55 });
      if (k.startsWith('create')) return () => ({ addColorStop() {} });
      return (...a) => { ev.push({ f: k, a, fill: o.fillStyle, stroke: o.strokeStyle, alfa: o.globalAlpha, dash: o.dash.length, font: o.font }); };
    },
    set(o, k, v) { o[k] = v; return true; },
  });
  return g;
}
const creaTela = () => ({ width: 0, height: 0, getContext: () => telaFinta() });

const ORA = Date.parse('2026-12-06T10:00:00Z');
const RIF = leggiFixture('riferimento-disposizione.json');
/** Una scena del codice dai dati del bozzetto, disposta come nella prova del lotto 3; testi = l'id e lo stato. */
function scenaDi(dati, nome, cambia = (c) => c) {
  const v = RIF.viste.find((x) => x.dati === dati && x.vista === nome); const D = leggiFixture(`${dati}.json`);
  const sistemiIn = D.progetti.map((p, i) => ({ chiave: p.nome ?? '', ordine: i, nome: p.nome,
    corpi: p.sessioni.map((s) => cambia({ id: s.id, stato: v.stati[s.id], token: s.token, da: ORA - s.minFa * 60000, haMotivo: v.stati[s.id] === 'serve', motivo: s.motivo ?? null })) }));
  const origine = origineSoli(sistemiIn); const disp = disponiSistemi(sistemiIn, { area: v.areaPrimaDisposizione, origine, nomeDi: (s) => s.nome ?? String(s.ordine) });
  const vic = distanzeVicini(disp.posti); const perId = new Map(sistemiIn.flatMap((s) => s.corpi.map((c) => [c.id, c])));
  const sistemi = sistemiIn.map((s) => {
    const p = disp.posti.get(s.chiave); const [sx, sy] = aSchermo(v.cam, v.W, v.H, p.x, p.y);
    return { chiave: s.chiave, sx, sy, raggioMondo: p.r12, visti: s.corpi.map((c) => c.stato), nome: s.nome ?? 'Chat libere', riassunto: `${s.corpi.length}`, libere: s.nome === null,
      disposto: disponiSistema(s, { sx, sy, z: v.cam.z, tMoto: v.tMoto, origine, dVicino: vic.get(s.chiave) }) };
  });
  return { v, scena: { W: v.W, H: v.H, dpr: 1, z: v.cam.z, centro: aSchermo(v.cam, v.W, v.H, 0, 0), camera: [v.cam.x, v.cam.y], sistemi, comete: [],
    enorme: perId.size > 100, testi: { nome: (c) => c.id, frase: (c) => c.stato, finite: (n) => `${n} finite`, motivo: (c) => perId.get(c.id)?.motivo ?? null } } };
}
const fermo = { ora: ORA, tMoto: 0, tDissolvenze: 0, calma: false, fermo: true };

test('GALAXY-DISEGNO-01 le tavolozze sono quelle del bozzetto, nei due temi', () => {
  const B = leggiFixture('tavolozze-bozzetto.json');
  for (const tema of ['scuro', 'chiaro']) assert.deepEqual({ ...TAVOLOZZE[tema] }, B[tema], tema);
  assert.equal(CAR, '"Instrument Sans", system-ui, sans-serif'); assert.equal(FONDO.length, 260); assert.deepEqual(FONDO[7], { x: 577, y: 229, r: 0.35, f: 1 });
});

test('GALAXY-DISEGNO-02 «ti serve» sopra tutto: dopo l\'ultimo corpo «ti serve» nessun altro corpo si riempie', () => {
  for (const dati of ['pieni', 'enormi']) for (const tema of ['scuro', 'chiaro']) {
    const { scena } = scenaDi(dati, 'insieme'); const pal = TAVOLOZZE[tema]; const fisso = telaFinta(), vivo = telaFinta();
    new DisegnoMinimal(creaTela).disegna(fisso, vivo, scena, pal, fermo);
    const ev = vivo.eventi; const corpi = new Set(['lavoro', 'errore', 'pausa', 'fermata', 'interrotta', 'finita', 'nuova'].map((f) => pal[f]));
    const ultimoServe = ev.findLastIndex((e) => e.f === 'fill' && e.fill === pal.serve && e.alfa === 1);
    assert.ok(ultimoServe > 0, `${dati} ${tema}: c'è un «ti serve»`);
    const dopo = ev.slice(ultimoServe + 1).filter((e) => (e.f === 'fill' && corpi.has(e.fill)) || (e.f === 'stroke' && corpi.has(e.stroke) && e.stroke !== pal.tenue));
    assert.deepEqual(dopo.map((e) => e.f), [], `${dati} ${tema}: niente corpi dopo «ti serve»`);
    assert.ok(ev.findIndex((e) => e.f === 'strokeText') > ultimoServe, 'i nomi dopo i corpi');
  }
  const P = (id, stato, r) => ({ corpo: { id, stato }, r });
  assert.deepEqual(ordina([P('a', 'serve', 9), P('b', 'lavoro', 4), P('c', 'lavoro', 12), P('d', 'serve', 3)]).map((x) => x.corpo.id), ['c', 'b', 'a', 'd']);
});

test('GALAXY-DISEGNO-03 il cielo fisso si fa una volta: stesso fotogramma niente, fondo chiesto sì; sulla tela viva niente orbite né soli', () => {
  const { scena } = scenaDi('pieni', 'insieme'); const d = new DisegnoMinimal(creaTela); const fisso = telaFinta(), vivo = telaFinta(); const pal = TAVOLOZZE.scuro;
  d.disegna(fisso, vivo, scena, pal, fermo); const n1 = fisso.eventi.length; assert.equal(d.fissiRifatti, 1); assert.ok(n1 > 100);
  assert.ok(fisso.eventi.some((e) => e.f === 'ellipse') && fisso.eventi.filter((e) => e.f === 'drawImage').length === scena.sistemi.length, 'orbite e un alone per sole');
  d.disegna(fisso, vivo, scena, pal, { ...fermo, tMoto: 3, tDissolvenze: 2 }); assert.equal(fisso.eventi.length, n1, 'il moto non tocca il cielo fisso'); assert.equal(d.fissiRifatti, 1);
  d.disegna(fisso, vivo, scena, pal, fermo, {}, true); assert.equal(d.fissiRifatti, 2);
  d.disegna(fisso, vivo, scena, TAVOLOZZE.chiaro, fermo); assert.equal(d.fissiRifatti, 3, 'cambio di tema');
  const spostata = { ...scena, sistemi: scena.sistemi.map((s, i) => (i === 0 ? { ...s, sx: s.sx + 2 } : s)) }; d.disegna(fisso, vivo, spostata, TAVOLOZZE.chiaro, fermo);
    assert.equal(d.fissiRifatti, 4);
  const vivo2 = telaFinta(); d.disegna(telaFinta(), vivo2, scena, pal, fermo);
  assert.equal(vivo2.eventi.filter((e) => e.f === 'ellipse' && e.stroke === pal.linea).length, 0, 'le orbite stanno solo sul fisso');
});

test('GALAXY-DISEGNO-04 il faro: fermo un alone che respira (mai spento), in moto due onde; il movimento ridotto come fermo', () => {
  const pal = TAVOLOZZE.chiaro;
  const a = telaFinta(); faro(a, pal, 100, 100, 10, fermo); assert.ok(a.eventi.some((e) => e.f === 'fill' && e.fill === pal.serveAlone && Math.abs(e.alfa - 0.88) < 1e-9));
  const b = telaFinta(); faro(b, pal, 100, 100, 10, { ...fermo, fermo: false, tDissolvenze: 0.6 }); const onde = b.eventi.filter((e) => e.f === 'arc');
  assert.equal(onde.length, 2); assert.ok(Math.abs(onde[0].a[2] - (12 + 0.25 * 22)) < 1e-9 && Math.abs(onde[1].a[2] - (12 + 0.75 * 22)) < 1e-9);
  const c = telaFinta(); faro(c, pal, 100, 100, 10, { ...fermo, fermo: false, calma: true, tDissolvenze: 0.8 }); assert.ok(c.eventi.some((e) => e.f === 'fill' && e.fill === pal.serveAlone));
  const d = telaFinta(); faro(d, pal, 100, 100, 10, { ...fermo, fermo: false, faro: 'alone' }); assert.ok(d.eventi.some((e) => e.f === 'fill'));
});

test('GALAXY-DISEGNO-05 ogni stato ha la sua forma (si legge anche in grigio); il distintivo del motivo su «ti serve»', () => {
  const pal = TAVOLOZZE.scuro; const forme = new Map();
  for (const st of STATI_GALAXY) { const g = telaFinta(); segno(g, pal, st, 50, 50, 8, { verso: 0 }); forme.set(st, g.eventi.map((e) => e.f).join(',')); assert.ok(g.eventi.length > 0, st); }
  const dist = new Set(['serve', 'errore', 'lavoro', 'pausa', 'interrotta', 'fermata', 'nuova', 'finita', 'arrivo'].map((s) => forme.get(s))); assert.equal(dist.size, 9, 'nove forme diverse');
  const ag = telaFinta(); segno(ag, pal, 'agenti', 50, 50, 8, { nLune: 3, filo: true }); assert.equal(ag.eventi.filter((e) => e.f === 'fill' && e.fill === pal.lavoro).length, 1 + 3, 'tre lune');
  assert.equal(ag.eventi.filter((e) => e.f === 'fill' && e.fill === pal.cielo).length, 3, 'ogni luna col suo filo');
  const dom = telaFinta(); segno(dom, pal, 'serve', 50, 50, 8, { motivo: { tipo: 'domanda', testo: 'x' } }); assert.ok(dom.eventi.some((e) => e.f === 'fillText' && e.a[0] === '?'));
  const per = telaFinta(); segno(per, pal, 'serve', 50, 50, 8, { motivo: { tipo: 'permesso', attrezzo: 'shell', cosa: 'x' } });
    assert.ok(per.eventi.some((e) => e.f === 'ellipse') && !per.eventi.some((e) => e.f === 'fillText'));
  const pia = telaFinta(); segno(pia, pal, 'serve', 50, 50, 8, { motivo: { tipo: 'agente', figlia: 'f', dentro: { tipo: 'piano' } } });
    assert.ok(pia.eventi.some((e) => e.f === 'fillText' && e.a[0] === '≡'));
  assert.equal(pia.eventi.filter((e) => e.f === 'fill' && e.fill === pal.lavoro).length, 1, 'il pallino della figlia');
  const er = telaFinta(); segno(er, pal, 'errore', 50, 50, 4); assert.ok(!er.eventi.some((e) => e.f === 'fillRect'), 'sotto 4,5 px il triangolo senza punto esclamativo');
});

test('GALAXY-DISEGNO-06 livelli, tinta del sole, filtro: chi non passa il filtro resta al 16%', () => {
  assert.equal(livelloDi(0.94), 'galassia'); assert.equal(livelloDi(0.95), 'progetto'); assert.equal(livelloDi(2.39), 'progetto'); assert.equal(livelloDi(2.4), 'sessione');
  assert.equal(tintaSole(1, 3, 0), 'caldo'); assert.equal(tintaSole(0, 3, 2), 'neutro'); assert.equal(tintaSole(0, 3, 3), 'freddo');
  const { scena } = scenaDi('pieni', 'insieme'); const vivo = telaFinta(); const pal = TAVOLOZZE.scuro;
  new DisegnoMinimal(creaTela).disegna(telaFinta(), vivo, scena, pal, fermo, { passa: (s) => s === 'serve' });
  assert.ok(vivo.eventi.some((e) => e.f === 'fill' && e.fill === pal.lavoro && Math.abs(e.alfa - 0.16) < 1e-9), 'al lavoro velato');
  assert.ok(!vivo.eventi.some((e) => e.f === 'fill' && e.fill === pal.lavoro && e.alfa === 1), 'nessun corpo pieno fuori dal filtro');
});

test('GALAXY-DISEGNO-07 i nomi: misurati e posati senza sovrapporsi, il testo arriva da chi chiama; col fuoco l\'anello tratteggiato e il nome sempre', () => {
  const { scena } = scenaDi('pieni', 'insieme'); const vivo = telaFinta(); const pal = TAVOLOZZE.scuro;
  const r = new DisegnoMinimal(creaTela).disegna(telaFinta(), vivo, scena, pal, fermo);
  const testi = vivo.eventi.filter((e) => e.f === 'fillText' && e.font.includes(CAR)).map((e) => e.a[0]);
  assert.ok(r.nomi > 10 && testi.includes('Atlante') && testi.includes('serve'), `${r.nomi} nomi`);
  assert.equal(r.bersagli.filter((b) => b.k === 'stella').length, scena.sistemi.length);
  const f = scena.sistemi.flatMap((s) => s.disposto.corpi).find((P) => P.corpo.stato === 'finita');
  const v2 = telaFinta(); const r2 = new DisegnoMinimal(creaTela).disegna(telaFinta(), v2, scena, pal, fermo, { fuoco: f.corpo.id });
  assert.ok(v2.eventi.some((e) => e.f === 'arc' && e.stroke === pal.anello && e.dash === 2), 'anello del fuoco tratteggiato');
  assert.ok(v2.eventi.some((e) => e.f === 'fillText' && e.a[0] === f.corpo.id), 'il nome col fuoco non si nasconde'); assert.ok(r2.nomi >= r.nomi);
  const v3 = telaFinta(); new DisegnoMinimal(creaTela).disegna(telaFinta(), v3, scena, pal, fermo, { sopra: f.corpo.id, fuoco: f.corpo.id });
  assert.ok(v3.eventi.some((e) => e.f === 'arc' && e.stroke === pal.anello && e.dash === 0), 'sotto il puntatore: anello pieno');
});

test('GALAXY-DISEGNO-08 Enormi d\'insieme: solo i nomi di «ti serve» e dei soli; nel progetto anche le sessioni', () => {
  const { scena } = scenaDi('enormi', 'insieme'); const vivo = telaFinta(); const pal = TAVOLOZZE.scuro;
  new DisegnoMinimal(creaTela).disegna(telaFinta(), vivo, scena, pal, fermo);
  const frasi = vivo.eventi.filter((e) => e.f === 'fillText' && /^(lavoro|errore|pausa|agenti|muta)$/u.test(e.a[0])); assert.equal(frasi.length, 0);
  const p = scenaDi('enormi', 'progetto'); const vp = telaFinta(); new DisegnoMinimal(creaTela).disegna(telaFinta(), vp, p.scena, pal, fermo);
  assert.ok(vp.eventi.some((e) => e.f === 'fillText' && /^(lavoro|errore|pausa|agenti)$/u.test(e.a[0])));
});

test('GALAXY-DISEGNO-09 ogni «ti serve» si disegna una volta sola; il faro sulla stella solo d\'insieme; il bersaglio della stella', () => {
  for (const nome of ['insieme', 'progetto']) {
    const { scena } = scenaDi('pieni', nome); const vivo = telaFinta(); const pal = TAVOLOZZE.chiaro; /* nel chiaro serve e serveP sono diversi (la mano usa serveP) */
    const r = new DisegnoMinimal(creaTela).disegna(telaFinta(), vivo, scena, pal, fermo);
    const serve = r.bersagli.filter((b) => b.k === 'pianeta' && b.stato === 'serve').length; assert.ok(serve > 0);
    assert.equal(vivo.eventi.filter((e) => e.f === 'fill' && e.fill === pal.serve && e.alfa === 1).length, serve, `${nome}: ${serve} corpi «ti serve»`);
    const centri = new Set(scena.sistemi.map((s) => `${s.sx},${s.sy}`));
    const fari = vivo.eventi.filter((e) => e.f === 'arc' && e.stroke === pal.serve && e.fill === pal.serveAlone && centri.has(`${e.a[0]},${e.a[1]}`)).length;
    assert.ok(nome === 'insieme' ? fari > 0 : fari === 0, `${nome}: fari sulle stelle ${fari}`);
    for (const s of scena.sistemi) { const b = r.bersagli.find((x) => x.k === 'stella' && x.id === s.chiave); if (b) assert.equal(b.r, Math.max(14, s.disposto.rs + 4)); }
  }
});

test('GALAXY-DISEGNO-10 segni, casi di confine: al più 4 lune, senza filo niente cielo, distintivo solo su «ti serve», motivo della figlia', () => {
  const pal = TAVOLOZZE.scuro; const conta = (g, f) => g.eventi.filter((e) => e.f === 'fill' && e.fill === f).length;
  const a = telaFinta(); segno(a, pal, 'agenti', 50, 50, 8, { nLune: 6, filo: true }); assert.equal(conta(a, pal.lavoro), 1 + 4);
  const b = telaFinta(); segno(b, pal, 'agenti', 50, 50, 8, { nLune: 2 }); assert.equal(conta(b, pal.cielo), 0);
  const c = telaFinta(); segno(c, pal, 'lavoro', 50, 50, 8, { motivo: { tipo: 'domanda', testo: 'x' } }); assert.ok(!c.eventi.some((e) => e.f === 'fillText'));
  const d = telaFinta(); segno(d, pal, 'serve', 50, 50, 8, { motivo: { tipo: 'agente', figlia: 'f', dentro: { tipo: 'domanda', testo: 'x' } } });
    assert.ok(d.eventi.some((e) => e.f === 'fillText' && e.a[0] === '?'));
  const e = telaFinta(); segno(e, pal, 'serve', 50, 50, 8, { motivo: { tipo: 'agente', figlia: 'f', dentro: null } });
    assert.ok(e.eventi.some((x) => x.f === 'ellipse'), 'senza motivo dentro: la mano');
  const m = telaFinta(); segno(m, pal, 'serve', 50, 50, 8, { motivo: { tipo: 'mcp' } }); assert.ok(m.eventi.some((x) => x.f === 'fillText' && x.a[0] === '≡'));
  const f = telaFinta(); segno(f, pal, 'agenti', 50, 50, 8, { nLune: 2, alfa: 0.16 });
    assert.ok(f.eventi.filter((x) => x.f === 'fill' && x.fill === pal.lavoro).every((x) => Math.abs(x.alfa - 0.16) < 1e-9), 'lune velate col filtro');
});

test('GALAXY-DISEGNO-11 il cielo fisso: un\'ellisse per orbita (solo di chi passa il filtro), un tema con gli stessi colori ma scuro rifà il cielo', () => {
  const { scena } = scenaDi('pieni', 'insieme'); const pal = TAVOLOZZE.scuro;
  const orbite = (passa) => { const f = telaFinta(); new DisegnoMinimal(creaTela).disegna(f, telaFinta(), scena, pal, fermo, passa ? { passa } : {});
    return f.eventi.filter((e) => e.f === 'ellipse' && e.dash === 0).length; };
  const attese = scena.sistemi.reduce((n, s) => n + new Set(s.disposto.corpi.map((P) => Math.round(P.R * 10) / 10)).size, 0);
  assert.equal(orbite(), attese);
    const soloServe = scena.sistemi.reduce((n, s) => n + new Set(s.disposto.corpi.filter((P) => P.corpo.stato === 'serve').map((P) => Math.round(P.R * 10) / 10)).size, 0);
  assert.equal(orbite((st) => st === 'serve'), soloServe);
  const d = new DisegnoMinimal(creaTela); d.disegna(telaFinta(), telaFinta(), scena, pal, fermo); d.disegna(telaFinta(), telaFinta(), scena, { ...pal, scuro: false }, fermo);
    assert.equal(d.fissiRifatti, 2);
  const e = new DisegnoMinimal(creaTela); e.disegna(telaFinta(), telaFinta(), scena, pal, fermo); e.disegna(telaFinta(), telaFinta(), scena, { ...pal, cielo: '#000000' }, fermo);
    assert.equal(e.fissiRifatti, 2);
});

test('GALAXY-DISEGNO-12 d\'insieme i nomi di finite e nuove restano nascosti, ma col fuoco ciascuno compare (non si nasconde mai)', () => {
  const pal = TAVOLOZZE.scuro;
  for (const dati of ['pieni', 'enormi']) {
    const { scena } = scenaDi(dati, 'insieme'); const vivo = telaFinta(); new DisegnoMinimal(creaTela).disegna(telaFinta(), vivo, scena, pal, fermo);
    const ferme = scena.sistemi.flatMap((s) => s.disposto.corpi).filter((P) => P.corpo.stato === 'finita' || P.corpo.stato === 'nuova' || (dati === 'enormi' && P.corpo.stato !== 'serve'));
    const scritti = new Set(vivo.eventi.filter((e) => e.f === 'fillText').map((e) => e.a[0])); assert.ok(ferme.every((P) => !scritti.has(P.corpo.id)), dati);
    const dentro = ferme.filter((P) => P.px > 60 && P.py > 100 && P.px < scena.W - 60 && P.py < scena.H - 100);
    let visti = 0; for (const P of dentro) { const g = telaFinta(); new DisegnoMinimal(creaTela).disegna(telaFinta(), g, scena, pal, fermo, { fuoco: P.corpo.id });
      if (g.eventi.some((e) => e.f === 'fillText' && e.a[0] === P.corpo.id)) visti += 1; }
    assert.equal(visti, dentro.length, `${dati}: ${visti} su ${dentro.length}`);
  }
});
