/*
 * Galaxy V2, lotto 3 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L3): disposizione ed etichette, funzioni pure, contro il bozzetto della Minimal B13.
 * I dati sono PIENI ed ENORMI del bozzetto (fixtures/galaxy, generati eseguendo le sue righe :2576-2659 e datiB5 :1303). Il riferimento della
 * disposizione e le tracce dei nomi sono estratti dal bozzetto in un browser senza rete (riferimento-bozzetto.mjs, traccia-nomi.mjs).
 * I numeri di B13 (RIFINITURE-B13-MINIMAL-GALAXY-V2.md): pianeti sul disco 0/20 e 0/94, pianeta-sole ≥ 11 px, incroci filo-nome e filo-pianeta 0
 * in 12 fasi, nomi entro 14,5 px ≥ 88% (Pieni) e ≥ 89% (Enormi), rapporto fra soli 3,31 e 2,55, cielo fisso fermo (soglie 1,5 e 0,75 px).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ORBITE, SOGLIE_FISSO, aSchermo, cerchiDelCorpo, disponiSistema, disponiSistemi, distanzeVicini, esteso, fattoreSole, fissoDaRifare, impronta, inOrbita,
  ingombro, inquadraTutto, origineSoli, raggioBase, raggioPianeta, raggioSole, raggiOrbite, scalaDi, scostaCorpi, tieniToken, tokenDelSistema,
} from '../../src/features/galaxy/disposizione.ts';
import { PaginaNomi, filoDi, limitiDi, posaEtichette, segmentoTaglia, tocca } from '../../src/features/galaxy/etichette.ts';
import { leggiFixture, misuraTraccia } from './aiuto-galaxy-misure.mjs';

const ORA = Date.parse('2026-12-06T10:00:00Z');
const RIF = leggiFixture('riferimento-disposizione.json');
const DATI = { pieni: leggiFixture('pieni.json'), enormi: leggiFixture('enormi.json') };
const LAVORO = new Set(['lavoro', 'agenti', 'muta']);
const vista = (dati, nome) => RIF.viste.find((v) => v.dati === dati && v.vista === nome);
/** I sistemi del codice dai dati del bozzetto, con gli stati mostrati dal bozzetto (madre accesa dalle figlie: statoMostrato :2665). */
const sistemiDi = (dati, stati = vista(dati, 'insieme').stati, tok = (c) => c.token) => DATI[dati].progetti.map((p, i) => ({
  chiave: p.nome ?? '', ordine: i, nome: p.nome,
  corpi: p.sessioni.map((s) => ({ id: s.id, stato: stati[s.id], token: tok(s), da: ORA - s.minFa * 60000, haMotivo: stati[s.id] === 'serve' })),
}));
const nomeDi = (s) => s.nome ?? String(s.ordine);
/** I token dopo t secondi di simulazione, come crescitaToken del bozzetto: chi lavora consuma 40 + hashId(`tok|id`) % 560 token al secondo (datiB5 :1307). */
const cresciuti = (sistemi, t) => sistemi.map((x) => ({ ...x, corpi: x.corpi.map((c) => (LAVORO.has(c.stato) && c.token !== null
  ? { ...c, token: c.token + Math.round((40 + (impronta(`tok|${c.id}`) % 560)) * t) } : c)) }));
const gapSole = (q, P) => Math.hypot(P.px - q.sx, P.py - q.sy) - q.rs - esteso(P.corpo.stato, P.r);
const inVista = (v, P) => P.px > 0 && P.py > 0 && P.px < v.W && P.py < v.H;
/** Una vista del codice: disposizione, poi ogni sistema sullo schermo con la camera del bozzetto. */
function scena(v, sistemi = sistemiDi(v.dati), tMoto = v.tMoto) {
  const disp = disponiSistemi(sistemi, { area: v.areaPrimaDisposizione, origine: origineSoli(sistemi), nomeDi });
  const vic = distanzeVicini(disp.posti); const origine = origineSoli(sistemi);
  const sist = sistemi.map((s) => {
    const p = disp.posti.get(s.chiave); const [sx, sy] = aSchermo(v.cam, v.W, v.H, p.x, p.y);
    return { s, sx, sy, ...disponiSistema(s, { sx, sy, z: v.cam.z, tMoto, origine, dVicino: vic.get(s.chiave) }) };
  });
  return { disp, sist };
}

test('01 la disposizione è quella del bozzetto: posti, zoom d\'insieme, camera, soli e pianeti sullo schermo (scarto ≤ 1e-6)', () => {
  for (const v of RIF.viste) {
    const { disp, sist } = scena(v);
    assert.ok(Math.abs(disp.zInsieme - v.zInsieme) < 1e-9, `${v.dati}: zoom ${disp.zInsieme} contro ${v.zInsieme}`);
    for (const st of v.stelle) {
      const p = disp.posti.get(st.nome ?? '');
      assert.ok(Math.hypot(p.x - st.x, p.y - st.y) < 1e-6 && Math.abs(p.r12 - st.r12) < 1e-6, `${v.dati} ${st.nome}: ${p.x},${p.y},${p.r12}`);
    }
    if (v.vista === 'insieme') { const c = inquadraTutto(disp.posti, v.area, v.W, v.H); assert.ok(Math.abs(c.x - v.cam.x) + Math.abs(c.y - v.cam.y) + Math.abs(c.z - v.cam.z) < 1e-6); }
    let pianeti = 0;
    for (const so of v.soli) {
      const q = sist[so.i]; assert.ok(Math.abs(q.rs - so.rs) < 1e-6 && Math.hypot(q.sx - so.x, q.sy - so.y) < 1e-6, `${v.dati} sole ${so.i}`);
      for (const P of q.corpi) {
        const b = v.pianeti.find((x) => x.id === P.corpo.id); assert.ok(b, `${P.corpo.id} nel bozzetto`); pianeti += 1;
        assert.ok(Math.hypot(P.px - b.x, P.py - b.y) < 1e-6 && Math.abs(P.r - b.r) < 1e-6, `${v.dati} ${v.vista} ${P.corpo.id}`);
      }
    }
    assert.equal(pianeti, v.pianeti.length, `${v.dati} ${v.vista}: tutti i pianeti del bozzetto`);
  }
});

test('02 B13: in 12 fasi del moto nessun pianeta sul disco del sole (0/20 e 0/94); pianeta-sole ≥ 11 px alla fase di B13, ≥ 9,5 in tutte; rapporto 3,31 e 2,55', () => {
  const atteso = { pieni: { n: 20, minimo: 11.6, rapporto: 3.31 }, enormi: { n: 94, minimo: 11.2, rapporto: 2.55 } };
  for (const dati of ['pieni', 'enormi']) {
    const v = vista(dati, 'insieme'); const { sist } = scena(v); let n = 0, sulDisco = 0, minimo = Infinity;
    for (let k = 0; k < 12; k += 1) for (const q of scena(v, undefined, k * 10.5).sist) for (const P of q.corpi) {
      if (!inVista(v, P)) continue;
      n += 1; const gap = gapSole(q, P); minimo = Math.min(minimo, gap); if (gap < 0) sulDisco += 1;
    }
    assert.equal(n, atteso[dati].n * 12); assert.equal(sulDisco, 0, `${dati}: ${sulDisco}/${n} sul disco`);
    /* il punto più vicino dell'orbita (sopra e sotto il sole) dista 0,15·rs + 8,4 px: col sole più piccolo di Pieni (12 px) 10,2, di Enormi (8,1 px) 9,7. B13 misurava una fase sola */
    assert.ok(minimo >= 9.5, `${dati}: pianeta-sole ${minimo} in 12 fasi`);
    let m0 = Infinity; for (const q of scena(v).sist) for (const P of q.corpi) if (inVista(v, P)) m0 = Math.min(m0, gapSole(q, P));
    assert.ok(m0 >= 11, `${dati}: pianeta-sole ${m0} alla fase del riferimento (B13: ${atteso[dati].minimo})`); console.log(`misura: ${dati} pianeta-sole alla fase del riferimento ${m0.toFixed(2)} px`); console.log(`misura: ${dati} pianeta-sole minimo in 12 fasi ${minimo.toFixed(2)} px`);
    const rs = sist.map((q) => q.rs); assert.ok(Math.abs(Math.max(...rs) / Math.min(...rs) - atteso[dati].rapporto) < 0.005, `${dati}: rapporto ${Math.max(...rs) / Math.min(...rs)}`);
  }
});

test('03 B13: i nomi rigiocati sui fotogrammi del bozzetto cadono negli stessi riquadri; 0 incroci in 12 fasi; nomi entro 14,5 px ≥ 88% e ≥ 89%', () => {
  const soglia = { pieni: 0.88, enormi: 0.89 };
  for (const dati of ['pieni', 'enormi']) {
    const m = misuraTraccia(leggiFixture(`traccia-nomi-${dati}.json.gz`));
    assert.equal(m.fotogrammi, dati === 'pieni' ? 156 : 396); assert.equal(m.diversi, 0, `${dati}: ${m.diversi} riquadri diversi dal bozzetto su ${m.richieste}`);
    assert.equal(m.incN, 0, `${dati}: fili che tagliano un nome`); assert.equal(m.incP, 0, `${dati}: fili che tagliano un pianeta`);
    const entro = 1 - m.oltre / m.nomi; assert.ok(entro >= soglia[dati], `${dati}: entro 14,5 px ${entro}`);
    if (dati === 'pieni') assert.equal(m.nomi, 669); else assert.ok(m.nomi >= 2200, `${dati}: nomi mostrati ${m.nomi}`);
  }
});

test('04 il valore 1,81 di B11: il rapporto fra soli scende solo perché il sole più piccolo cresce davvero (Ricette, «muta» al lavoro)', () => {
  const v = vista('pieni', 'insieme'); const base = sistemiDi('pieni');
  const rapportoA = (t, cresce) => {
    const s = cresce ? cresciuti(base, t) : base;
    const disp = disponiSistemi(base, { area: v.areaPrimaDisposizione, origine: origineSoli(base), nomeDi }); const vic = distanzeVicini(disp.posti);
    const origine = origineSoli(s, origineSoli(base)); /* l'origine scende soltanto: resta sul sole più piccolo di prima */
    const rs = s.map((x) => {
      const p = disp.posti.get(x.chiave); const [sx, sy] = aSchermo(v.cam, v.W, v.H, p.x, p.y);
      return disponiSistema(x, { sx, sy, z: v.cam.z, tMoto: 0, origine, dVicino: vic.get(x.chiave) }).rs;
    });
    return { r: Math.max(...rs) / Math.min(...rs), tok: s.map((x) => tokenDelSistema(x.corpi)) };
  };
  assert.ok(Math.abs(rapportoA(25, false).r - 3.31) < 0.005, 'token fermi: 3,31 anche dopo 25 s');
  const dopo = rapportoA(25, true); const ricette = base.findIndex((x) => x.nome === 'Ricette di casa');
  assert.ok(dopo.r < 1.9 && dopo.r > 1.6, `dopo 25 s di simulazione ${dopo.r} (B11 dichiarava 1,81)`);
  assert.ok(dopo.tok[ricette] / 2700 > 3.5, 'Ricette ha quasi quadruplicato i suoi token: il dato è cambiato, non la regola');
  let prima = Infinity; for (const t of [0, 5, 10, 15, 20, 25]) { const r = rapportoA(t, true).r; assert.ok(r <= prima); prima = r; }
});

test('05 cielo fisso: con i token che crescono 0 rifacimenti in 5 s dentro un passo di 10 s; le soglie sono 1,5 px (orbite) e 0,75 px (sole)', () => {
  for (const dati of ['pieni', 'enormi']) {
    const v = vista(dati, 'insieme'); const base = sistemiDi(dati);
    const disp = disponiSistemi(base, { area: v.areaPrimaDisposizione, origine: origineSoli(base), nomeDi }); const vic = distanzeVicini(disp.posti);
    const tenuti = new Map(); let ultimo = null, rifatti = -1; const t0 = 20_000; let origine = null;
    for (let k = 0; k <= 75; k += 1) { /* 5 s a 15 disegni al secondo */
      const ms = t0 + k * (1000 / 15); const t = (ms - t0) / 1000;
      const s = cresciuti(base, t);
      origine = origineSoli(s, origine);
      const fisso = { firma: `${v.cam.x}|${v.cam.y}|${v.cam.z}|${v.W}x${v.H}|scuro`, sistemi: s.map((x) => {
        const h = tieniToken(tenuti.get(x.chiave), tokenDelSistema(x.corpi), ms); tenuti.set(x.chiave, h);
        const p = disp.posti.get(x.chiave); const [sx, sy] = aSchermo(v.cam, v.W, v.H, p.x, p.y);
        const o = disponiSistema(x, { sx, sy, z: v.cam.z, tMoto: 0, origine, dVicino: vic.get(x.chiave), tokSole: h.tok }); return { rs: o.rs, ext: o.ext, raggi: o.raggi };
      }) };
      if (fissoDaRifare(ultimo, fisso)) { rifatti += 1; ultimo = fisso; }
    }
    assert.equal(rifatti, 0, `${dati}: cielo fisso rifatto ${rifatti} volte in 5 s`);
  }
  const f = (rs, R, firma = 'a') => ({ firma, sistemi: [{ rs, ext: R + 10, raggi: [R, R + 9] }] });
  assert.equal(fissoDaRifare(null, f(10, 30)), true);
  assert.equal(fissoDaRifare(f(10, 30), f(10.7, 31.45)), false, 'sotto 0,75 e 1,5 px: resta'); assert.deepEqual({ ...SOGLIE_FISSO }, { orbita: 1.5, sole: 0.75 });
  assert.equal(fissoDaRifare(f(10, 30), f(10.8, 30)), true, 'il sole oltre 0,75 px');
  assert.equal(fissoDaRifare(f(10, 30), f(10, 31.6)), true, 'un\'orbita oltre 1,5 px');
  assert.equal(fissoDaRifare(f(10, 30), f(10, 30, 'b')), true, 'camera, finestra o tema: la firma');
  assert.equal(fissoDaRifare(f(10, 30), { firma: 'a', sistemi: [{ rs: 10, ext: 40, raggi: [30] }] }), true, 'un\'orbita in meno');
  assert.equal(fissoDaRifare(f(10, 30), { firma: 'a', sistemi: [] }), true);
});

test('06 i token del sole a passi di 10 s: subito se scendono, compaiono o spariscono', () => {
  const a = tieniToken(undefined, 1000, 20_000); assert.deepEqual(a, { tok: 1000, passo: 2 });
  assert.equal(tieniToken(a, 1500, 29_999), a, 'stesso passo: resta 1000');
  assert.deepEqual(tieniToken(a, 1500, 30_000), { tok: 1500, passo: 3 });
  assert.deepEqual(tieniToken(a, 900, 21_000), { tok: 900, passo: 2 }, 'scende: subito');
  assert.deepEqual(tieniToken(a, null, 21_000), { tok: null, passo: 2 }, 'sparisce: subito');
  assert.deepEqual(tieniToken({ tok: null, passo: 2 }, 50, 21_000), { tok: 50, passo: 2 }, 'compare: subito');
  assert.equal(tieniToken({ tok: null, passo: 2 }, null, 21_000).tok, null);
});

test('07 una stella nuova non sposta le altre (cielo-dati.js:6); un cambio di stato non sposta niente; la nuova non si posa su una vecchia', () => {
  const v = vista('enormi', 'insieme'); const tutti = sistemiDi('enormi'); const senza = tutti.filter((s) => s.nome !== 'Officina');
  const prima = disponiSistemi(senza, { area: v.areaPrimaDisposizione, origine: origineSoli(senza), nomeDi });
  const dopo = disponiSistemi(tutti, { area: v.areaPrimaDisposizione, origine: origineSoli(tutti), nomeDi, prima });
  for (const s of senza) assert.deepEqual(dopo.posti.get(s.chiave), prima.posti.get(s.chiave), `${s.nome} è rimasto dov'era`);
  assert.equal(disponiSistemi(senza, { area: v.area, origine: 3, nomeDi, prima }).zInsieme, prima.zInsieme, 'niente di nuovo: lo stesso zoom d\'insieme');
  const nuova = dopo.posti.get('Officina'); assert.ok(nuova);
  const rNuova = disponiSistemi([tutti.find((s) => s.nome === 'Officina')], { area: v.areaPrimaDisposizione, origine: origineSoli(tutti) }).posti.get('Officina');
  void rNuova;
  for (const s of senza) { const p = prima.posti.get(s.chiave); assert.ok(Math.hypot(p.x - nuova.x, (p.y - nuova.y) / 0.86) >= (p.r12 + nuova.r12) * 0.98, `Officina non si posa su ${s.nome}`); }
  const cambiati = sistemiDi('enormi', Object.fromEntries(Object.keys(vista('enormi', 'insieme').stati).map((id) => [id, 'finita'])));
  const ferma = disponiSistemi(cambiati, { area: v.areaPrimaDisposizione, origine: origineSoli(cambiati), nomeDi, prima: dopo });
  for (const s of tutti) assert.deepEqual(ferma.posti.get(s.chiave), dopo.posti.get(s.chiave), 'stati cambiati, posti uguali');
  const tolto = disponiSistemi(senza, { area: v.areaPrimaDisposizione, origine: origineSoli(senza), nomeDi, prima: dopo });
  for (const s of senza) assert.deepEqual(tolto.posti.get(s.chiave), dopo.posti.get(s.chiave), 'un sistema sparito non sposta gli altri');
  assert.equal(disponiSistemi([], { area: v.area, origine: 3 }).posti.size, 0);
});

test('08 chi sta in orbita: le vive tutte, le finite fino a 6 corpi, la cintura il resto; prima per stato, poi le più recenti', () => {
  const c = (id, stato, da) => ({ id, stato, token: null, da });
  const { orbita, cintura } = inOrbita([c('f1', 'finita', 1), c('l1', 'lavoro', 5), c('s1', 'serve', 2), c('f2', 'finita', 9), c('f3', 'finita', 3), c('l2', 'lavoro', 8),
    c('f4', 'finita', 4), c('f5', 'finita', 6)]);
  assert.deepEqual(orbita.map((x) => x.id), ['s1', 'l2', 'l1', 'f2', 'f5', 'f4']);
  assert.deepEqual(cintura.map((x) => x.id), ['f3', 'f1']);
  const vive = Array.from({ length: 8 }, (_, k) => c(`v${k}`, 'pausa', k));
  assert.equal(inOrbita([...vive, c('f', 'finita', 99)]).orbita.length, 8, 'con 6 vive o più nessuna finita in orbita');
  assert.equal(tokenDelSistema([c('a', 'lavoro', 0), c('b', 'lavoro', 0)]), null, 'nessun token misurato: null, mai zero');
  assert.equal(tokenDelSistema([{ ...c('a', 'lavoro', 0), token: 5 }, c('b', 'lavoro', 0)]), 5);
});

test('09 il sole: la scala dei token, il tetto del vicino, mai sotto 1,2 volte il pianeta più grande; l\'origine scende soltanto', () => {
  assert.equal(fattoreSole(null, 3), 1); assert.equal(fattoreSole(0, 3), 1); assert.equal(fattoreSole(-5, 3), 1); assert.equal(fattoreSole(1000, 3), 1);
  assert.equal(fattoreSole(100, 3), 1, 'sotto l\'origine: mai più piccolo del sole più piccolo');
  assert.ok(Math.abs(fattoreSole(10 ** 12, 3) - 3.6) < 0.01, 'si piega verso il tetto 3,6');
  const s = { tok: 10 ** 6, origine: 3, z: 1, scala: 1, maxR: 0, dVicino: Infinity };
  assert.equal(raggioSole({ ...s, dVicino: 40 }), 12, 'tetto del vicino: 0,3 × 40 × 1');
  assert.equal(raggioSole({ ...s, z: 0.5, scala: Math.sqrt(0.5), dVicino: 40 }), 6, 'il tetto segue lo zoom: 0,3 × 40 × 0,5');
  assert.ok(raggioSole(s) <= 48 && raggioSole(s) > 30);
  assert.equal(raggioSole({ ...s, tok: null, maxR: 20 }), 25, '1,2 × 20 + 1');
  assert.ok(raggioSole({ ...s, tok: null, maxR: 20, z: 0.06 }) < 25, 'oltre lo zoom 0,22 il pianeta conta in proporzione');
  assert.equal(raggioSole({ ...s, tok: null, z: 0.01, scala: 0.1 }), 5, 'mai sotto 5 px');
  const sis = (t) => ({ chiave: String(t), ordine: 0, corpi: [{ id: 'x', stato: 'lavoro', token: t, da: 0 }] });
  assert.equal(origineSoli([sis(1000), sis(10 ** 5)]), 3);
  assert.equal(origineSoli([sis(10 ** 5)], 3), 3, 'il piccolo cresce: l\'origine resta');
  assert.equal(origineSoli([sis(100)], 3), 2, 'compare uno più piccolo: scende');
  assert.equal(origineSoli([]), 3, 'senza token: mille');
  assert.equal(ORBITE.fy, 0.88);
});

test('10 i nomi: Liang-Barsky ristretto di 1 px, un nome non si posa su un filo, il filo non taglia un nome, il nome col fuoco non si nasconde', () => {
  assert.equal(segmentoTaglia(0, 5, 20, 5, [5, 0, 10, 10]), true);
  assert.equal(segmentoTaglia(0, 0.5, 20, 0.5, [5, 0, 10, 10]), false, 'sfiora il bordo: non conta');
  assert.equal(segmentoTaglia(0, 20, 20, 20, [5, 0, 10, 10]), false);
  assert.equal(segmentoTaglia(10, -5, 10, 15, [5, 0, 10, 10]), true, 'verticale');
  assert.equal(segmentoTaglia(10, -5, 10, -1, [5, 0, 10, 10]), false);
  const L = limitiDi(1000, 800);
  const p = new PaginaNomi(L, [[490.5, 390.5, 19, 19]]); /* il riquadro del suo corpo: ingombro + 1,1 (la richiesta ha ingombro + 1,6) */
  const a = p.posa({ id: 'a', x: 500, y: 400, r: 10, w: 60, h: 14, sessione: true });
  assert.ok(a && a.filo === null, 'vicino: niente filo'); assert.equal(a.x, 518); assert.equal(a.riquadro[0], 516);
  /* un nome lontano col filo: il nome dopo non si posa sul filo e il suo filo non taglia il primo nome */
  const q = new PaginaNomi(L, [[100, 100, 400, 400]]);
  const b = q.posa({ id: 'b', x: 300, y: 300, r: 10, w: 40, h: 14, sessione: true }); assert.equal(b, null, 'chiuso dentro un corpo: si nasconde');
  const c = q.posa({ id: 'c', x: 300, y: 300, r: 10, w: 40, h: 14, sessione: true, vip: true }); assert.ok(c, 'col fuoco: primo posto vicino anche sopra un corpo');
  const r = new PaginaNomi(L, [[530, 380, 120, 40], [380, 380, 100, 40], [470, 300, 60, 80]]);
  const d = r.posa({ id: 'd', x: 500, y: 400, r: 6, w: 50, h: 14, sessione: true });
  assert.ok(d && d.filo, 'lontano: col filo');
  assert.equal(r.fili.length, 1, 'il filo tirato si ricorda per i nomi dopo');
  for (const f of r.fili) for (const o of r.nomi.slice(0, -1)) assert.equal(segmentoTaglia(f[0], f[1], f[2], f[3], o), false);
  const r2 = new PaginaNomi(L, [[530, 380, 120, 40], [380, 380, 100, 40], [470, 300, 60, 80]]);
  const e = r2.posa({ id: 'e', x: 500, y: 400, r: 6, w: 50, h: 14, forte: true });
  assert.ok(e && e.filo === null && r2.fili.length === 0, 'un nome che non è di una sessione non ha il filo');
  const tutti = posaEtichette([{ id: 'x', x: 200, y: 200, r: 5, w: 30, h: 12 }, { id: 'v', x: 200, y: 200, r: 5, w: 30, h: 12, vip: true }], new PaginaNomi(L));
  assert.equal(tutti.get('v').riquadro[0], 211, 'il nome col fuoco si posa per primo, nel posto migliore (a destra, 8 px dal corpo)');
  assert.notEqual(tutti.get('x').riquadro[0], 211);
  assert.equal(new PaginaNomi(L).posa({ id: 'f', x: 990, y: 790, r: 5, w: 30, h: 12 }), null, 'fuori dai limiti: nascosto');
});

test('11 misura: Enormi d\'insieme, disposizione dei 16 sistemi e corpi di un fotogramma', () => {
  const v = vista('enormi', 'insieme'); const s = sistemiDi('enormi'); const tempi = [];
  for (let k = 0; k < 5; k += 1) { const t0 = performance.now(); scena(v, s); tempi.push(performance.now() - t0); }
  tempi.sort((a, b) => a - b); const t = tempi[2];
  const f = []; const { disp } = scena(v, s); const vic = distanzeVicini(disp.posti); const origine = origineSoli(s);
  for (let k = 0; k < 15; k += 1) {
    const t0 = performance.now();
    for (const x of s) { const p = disp.posti.get(x.chiave); const [sx, sy] = aSchermo(v.cam, v.W, v.H, p.x, p.y); disponiSistema(x, { sx, sy, z: v.cam.z, tMoto: k, origine, dVicino: vic.get(x.chiave) }); }
    f.push(performance.now() - t0);
  }
  f.sort((a, b) => a - b);
  console.log(`misura: disposizione Enormi mediana ${t.toFixed(2)} ms; corpi di un fotogramma mediana ${f[7].toFixed(3)} ms`);
  assert.ok(t < 250, `disposizione ${t} ms`); assert.ok(f[7] < 4, `corpi di un fotogramma ${f[7]} ms`);
});

test('12 le fasi del moto: nelle 12 fasi tracciate dal bozzetto i pianeti d\'insieme stanno dove li mette il codice (moto, «ti serve» fermo, spazio)', () => {
  for (const dati of ['pieni', 'enormi']) {
    const v = vista(dati, 'insieme'); const traccia = leggiFixture(`traccia-nomi-${dati}.json.gz`);
    const fasi = traccia.fotogrammi.filter((x) => x.vista.startsWith('insieme f')); assert.equal(fasi.length, 12);
    let n = 0;
    fasi.forEach((fot, k) => {
      const { sist } = scena(v, undefined, (k + 1) * 10.5);
      for (const q of sist) for (const P of q.corpi) {
        const b = fot.pianeti.find((x) => x.id === P.corpo.id); if (!b) continue; n += 1;
        assert.ok(Math.hypot(P.px - b.x, P.py - b.y) < 2e-3, `${dati} f${k} ${P.corpo.id}: ${P.px},${P.py} contro ${b.x},${b.y}`);
        assert.ok(Math.abs(esteso(P.corpo.stato, P.r) - b.ext) < 2e-3, `${dati} f${k} ${P.corpo.id}: grandezza`);
      }
    });
    assert.ok(n >= (dati === 'pieni' ? 20 : 94) * 12, `${dati}: ${n} pianeti confrontati`);
  }
});

test('13 lo spazio di un corpo: il corpo col filo, il distintivo, il segno del motivo; due corpi si scostano lungo la congiungente, «ti serve» resta', () => {
  const P = (stato, r = 10, haMotivo = false, px = 0, py = 0) => ({ corpo: { id: stato, stato, token: null, da: 0, haMotivo }, r, a: 0, R: 0, px, py, fattore: 1 });
  assert.deepEqual(cerchiDelCorpo(P('lavoro')), [[0, 0, 12.4]]);
  for (const st of ['muta', 'nuova']) { const k = cerchiDelCorpo(P(st)); assert.ok(k.length === 1 && Math.abs(k[0][2] - 17.6) < 1e-9, st); }
  const fin = cerchiDelCorpo(P('finita')); assert.equal(fin.length, 2); const sf = Math.max(4.8, 10.8 * 0.62);
  assert.ok(Math.abs(fin[1][2] - (sf + 3.4)) < 1e-9 && Math.abs(fin[1][0] - (10.8 + 1 + sf * 0.7) * 0.7071) < 1e-9 && fin[1][1] === -fin[1][0]);
  const err = cerchiDelCorpo(P('errore')); const se = Math.max(4.8, 13.8 * 0.62); assert.ok(Math.abs(err[1][2] - (se * 1.4 + 3.4)) < 1e-9);
  assert.deepEqual(cerchiDelCorpo(P('serve', 10, true))[1], [16, -16, 11.9]); assert.equal(cerchiDelCorpo(P('serve', 10, false)).length, 1);
  assert.equal(cerchiDelCorpo(P('pausa')).length, 2); assert.equal(cerchiDelCorpo(P('agenti')).length, 1);
  const a = P('lavoro', 10, false, 0, 0), b = P('lavoro', 10, false, 10, 0); scostaCorpi([a, b]);
  assert.ok(Math.abs(b.px - a.px - 26) < 1e-9 && Math.abs(a.px + 8) < 1e-9, 'si scostano di metà ciascuno, 0,2 px oltre il contatto');
  const sv = P('serve', 10, false, 0, 0), l = P('lavoro', 10, false, 10, 0); scostaCorpi([sv, l]);
  assert.equal(sv.px, 0); assert.ok(Math.abs(l.px - (ingombro('serve', 10) + 12.4 + 1 + 0.2)) < 1e-9, '«ti serve» non si sposta');
  const fila = [P('lavoro', 10, false, 0, 0), P('lavoro', 10, false, 6, 0), P('lavoro', 10, false, 12, 0)]; scostaCorpi(fila);
  const dmin = Math.min(...[[0, 1], [0, 2], [1, 2]].map(([i, j]) => Math.hypot(fila[i].px - fila[j].px, fila[i].py - fila[j].py)));
  console.log(`misura: fila di tre corpi, distanza minima dopo la spinta ${dmin.toFixed(3)}`); assert.ok(dmin > 25, `fila di tre: ${dmin} (più giri di spinta)`);
});

test('14 le orbite, il sole di «ti serve», il pavimento del sistema', () => {
  assert.equal(raggiOrbite(10, Array(4).fill(5)).per, 1); assert.equal(raggiOrbite(10, Array(9).fill(5)).R.length, 5); assert.equal(raggiOrbite(10, Array(11).fill(5)).R.length, 4);
  const o = raggiOrbite(10, [5, 6]); assert.ok(Math.abs(o.R[0] - (10 * 1.15 + 3 + 5 + 3) / 0.88) < 1e-9 && Math.abs(o.R[1] - o.R[0] - Math.max(7, 11 * 0.45 + 3)) < 1e-9 && Math.abs(o.ext - (o.R[1] + 6 + 4)) < 1e-9);
  const c = (id, stato, token = null) => ({ id, stato, token, da: 0, haMotivo: true });
  assert.equal(raggioBase([c('a', 'lavoro'), c('b', 'pausa'), c('c', 'nuova')]), 48 + 3 * 19 + 18);
  assert.equal(raggioBase(Array.from({ length: 11 }, (_, k) => c(`v${k}`, 'lavoro'))), 48 + 11 * 13 + 18);
  const sole = disponiSistema({ chiave: 's', ordine: 0, corpi: [c('s1', 'serve', 1e6)] }, { sx: 0, sy: 0, z: 1, tMoto: 0, origine: 6, dVicino: Infinity });
  assert.ok(Math.abs(sole.rs - (11.2 * 1.12 * 1.2 + 1)) < 1e-9, `il sole di un «ti serve» grande: ${sole.rs}`);
  const due = [{ chiave: 'a', ordine: 0, corpi: [c('a1', 'finita')] }, { chiave: 'b', ordine: 1, corpi: [c('b1', 'finita')] }];
  const d = disponiSistemi(due, { area: { x0: 0, y0: 0, x1: 1290, y1: 830 }, origine: 3 });
  for (const p of d.posti.values()) assert.equal(p.r12, 48 + 19 + 18, 'un sistema piccolo non scende sotto il raggio di prima');
  const uno = disponiSistemi([due[0]], { area: { x0: 0, y0: 0, x1: 1290, y1: 830 }, origine: 3 }); assert.equal(uno.posti.get('a').r12, 85);
});

test('15 i nomi, casi di confine: limiti, bordi che si toccano, filo che passa per un angolo, soglia del filo, ordine di «ti serve»', () => {
  assert.deepEqual(limitiDi(1000, 800), { x0: 4, y0: 60, x1: 996, y1: 744 });
  assert.equal(tocca([0, 0, 10, 10], [10, 0, 5, 5]), false, 'bordi che si toccano: liberi'); assert.equal(tocca([0, 0, 10, 10], [9.9, 0, 5, 5]), true);
  assert.equal(segmentoTaglia(0, 0, 10, 10, [4, 4, 2, 2]), false, 'il riquadro ristretto è un punto: il filo che ci passa non taglia');
  assert.equal(filoDi([311, 295, 20, 10], 300, 300, 0), null, 'a 11 px: attaccato'); assert.ok(filoDi([312, 295, 20, 10], 300, 300, 0), 'a 12 px: col filo');
  const L = limitiDi(1000, 800);
  const ordine = posaEtichette([{ id: 'f', x: 200, y: 200, r: 5, w: 30, h: 12, forte: true }, { id: 's', x: 200, y: 200, r: 5, w: 30, h: 12, serve: true }], new PaginaNomi(L));
  assert.equal(ordine.get('s').riquadro[0], 211, '«ti serve» prima dei soli');
  /* un nome non si posa su un filo già tirato */
  const p = new PaginaNomi(L); p.fili.push([225, 50, 225, 200]);
  assert.equal(p.posa({ id: 'a', x: 200, y: 120, r: 5, w: 30, h: 12 }).riquadro[0], 155);
});

test('16 il nome col fuoco (vicino13): due giri vicini, mai sotto le zone, mai su un nome o su un filo, e il suo filo non taglia un nome', () => {
  const L = { x0: 290, y0: 289, x1: 370, y1: 311 }; const e = { id: 'v', x: 300, y: 300, r: 10, w: 40, h: 14, vip: true };
  const a = new PaginaNomi(L); a.nomi.push([316, 291, 3, 3]); a.occupati.push([316, 291, 3, 3]);
  assert.equal(a.posa(e).riquadro[0], 322, 'il giro a 8 px è occupato: quello a 14 px');
  const b = new PaginaNomi(L); b.nomi.push([312, 298, 6, 4]); b.occupati.push([312, 298, 6, 4]);
  assert.equal(b.posa(e), null, 'a 14 px il filo taglierebbe il nome: nascosto');
  const c = new PaginaNomi({ x0: 0, y0: 0, x1: 1000, y1: 800 }, [[100, 100, 400, 400]]); c.fili.push([330, 250, 330, 350]);
  assert.equal(c.posa(e).riquadro[0], 240, 'sopra un corpo sì, su un filo no');
  const d = new PaginaNomi({ x0: 0, y0: 0, x1: 1000, y1: 800 }, [[100, 100, 400, 400]], [[310, 280, 60, 40]]);
  assert.equal(d.posa(e).riquadro[0], 240, 'mai sotto una zona dell\'interfaccia');
  const g = new PaginaNomi({ x0: 0, y0: 0, x1: 1000, y1: 800 }, [[100, 100, 400, 400]]); g.nomi.push([316, 291, 3, 3]);
  assert.equal(g.posa(e).riquadro[0], 240, 'mai su un nome già posato');
});

test('17 i casi che i dati di esempio non esercitano, contro il bozzetto: sistema affollato (corpi stretti, ordine delle grandezze) e area molto larga', () => {
  const C = leggiFixture('riferimento-casi.json');
  assert.equal(scalaDi(4), 1.8, 'la scala dei corpi si ferma a 1,8'); assert.equal(scalaDi(1), 1);
  let strettiVicini = 0;
  for (const caso of C.casi) {
    const sistema = { chiave: caso.nome, ordine: 99, corpi: caso.sessioni.map((x) => ({ id: x.id, stato: x.stato, token: x.tok, da: x.da, haMotivo: x.stato === 'serve' })) };
    const o = disponiSistema(sistema, { sx: 0, sy: 0, z: caso.z, tMoto: 0, origine: caso.lMin, dVicino: caso.dVicino ?? Infinity });
    assert.ok(Math.abs(o.rs - caso.rs) < 1e-9, `${caso.nome}: sole ${o.rs} contro ${caso.rs}`);
    assert.deepEqual(o.corpi.map((P) => P.corpo.id), caso.corpi.map((P) => P.id));
    let stretti = 0;
    o.corpi.forEach((P, k) => {
      const b = caso.corpi[k]; assert.ok(Math.hypot(P.px - b.px, P.py - b.py) < 1e-9 && Math.abs(P.r - b.r) < 1e-9, `${caso.nome} ${b.id}: ${P.r} contro ${b.r}`);
      if (P.r < raggioPianeta(P.fattore, scalaDi(caso.z)) - 1e-9) stretti += 1;
    });
    if (caso.dVicino !== null) strettiVicini += stretti;
  }
  assert.ok(strettiVicini > 0, `col sole piccolo (vicino a 50) il bozzetto stringe dei corpi: ${strettiVicini}`);
  const v = vista('pieni', 'insieme'); const s = sistemiDi('pieni');
  const d = disponiSistemi(s, { area: C.largo.area, origine: origineSoli(s), nomeDi });
  assert.ok(Math.abs(d.zInsieme - C.largo.zInsieme) < 1e-9, `area larga: zoom ${d.zInsieme} contro ${C.largo.zInsieme}`);
  for (const st of C.largo.stelle) { const p = d.posti.get(st.nome ?? ''); assert.ok(Math.hypot(p.x - st.x, p.y - st.y) < 1e-6 && Math.abs(p.r12 - st.r12) < 1e-6, `area larga: ${st.nome}`); }
  void v;
});

test('GALAXY-DISP-R5 il sole per stile: la Rich segue l ufficiale (il pianeta più grande conta per intero a ogni zoom), la Minimal tiene B13', () => {
  const s = { tok: null, origine: 3, z: 0.06, scala: Math.sqrt(0.06), maxR: 20, dVicino: Infinity };
  assert.equal(raggioSole({ ...s, rich: true }), 25, 'Rich (ufficiale :1788): 1,2 × 20 + 1 anche sotto lo zoom 0,22');
  assert.ok(raggioSole(s) < 25, 'Minimal (B13 :1887): oltre lo zoom 0,22 il pianeta conta in proporzione');
  assert.equal(raggioSole({ ...s, rich: false }), raggioSole(s), 'di serie la Minimal');
  assert.equal(raggioSole({ ...s, z: 0.5, scala: Math.sqrt(0.5), rich: true }), raggioSole({ ...s, z: 0.5, scala: Math.sqrt(0.5) }), 'sopra lo zoom 0,22 i due stili coincidono');
  const sis = { chiave: 'x', ordine: 0, corpi: [{ id: 'a', stato: 'lavoro', token: 10 ** 7, da: 0 }, { id: 'b', stato: 'serve', token: 10 ** 9, da: 0 }] };
  const ing = { sx: 0, sy: 0, z: 0.06, tMoto: 0, origine: 3, dVicino: 10 }; /* il tetto del vicino tiene basso il sole dei token: conta il pianeta */
  assert.ok(disponiSistema(sis, { ...ing, rich: true }).rs > disponiSistema(sis, ing).rs, 'disponiSistema passa lo stile al sole');
});
