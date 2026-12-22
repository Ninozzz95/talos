/*
 * Galaxy V2, lotto 4 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L4), prima parte: il ciclo dei fotogrammi col fotogramma finto.
 * Contratto: il bozzetto (`ciclo` :2848, `sveglia` :2847, ascoltatori :2861-2863) e Hermes `budgeted-loop.ts` (dorme quando non c'è niente di vivo).
 * Numeri della forma: pagina nascosta e finestra senza fuoco → 0 disegni in 2 s; niente di vivo → nessun fotogramma in coda; la stessa velocità a
 * 60 e a 144 Hz; densità dei pixel ≤ 2. (Gli spostamenti in pixel, 0,16 e 9,3, si misurano nel browser col disegno della Minimal.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CICLO, CicloGalaxy, densitaTela, fpsDelDisegno } from '../../src/features/galaxy/ciclo.ts';

/** Uno schermo finto a `hz` fotogrammi al secondo: i fotogrammi chiesti partono al prossimo battito. */
function schermo(hz) {
  let t = 1000; let prossimo = 1; const coda = new Map(); let massimo = 0;
  return {
    pianificatore: { richiedi: (f) => { const id = prossimo; prossimo += 1; coda.set(id, f); massimo = Math.max(massimo, coda.size); return id; }, annulla: (id) => coda.delete(id), adesso: () => t },
    avanti(ms, passo = 1000 / hz) { const fine = t + ms; while (t + passo <= fine + 1e-9) { t += passo; const cb = [...coda.values()]; coda.clear(); for (const f of cb) f(t); } t = fine; },
    get coda() { return coda.size; }, get massimo() { return massimo; },
  };
}
function ciclo(hz, { vivo = true, anima = false, avanza } = {}) {
  const s = schermo(hz); const fondi = []; const stato = { vivo, anima };
  const c = new CicloGalaxy({ pianificatore: s.pianificatore, vivo: () => stato.vivo, anima: () => stato.anima, avanza, disegna: (ora, fondo) => fondi.push(fondo) });
  return { s, c, fondi, stato };
}

test('GALAXY-CICLO-01 niente di vivo: un disegno, poi nessun fotogramma in coda e nessun disegno in 2 s', () => {
  const { s, c } = ciclo(60, { vivo: false });
  c.ridisegna(); s.avanti(100); assert.equal(c.disegni, 1); assert.equal(s.coda, 0); assert.equal(c.inCoda, false);
  s.avanti(2000); assert.equal(c.disegni, 1, 'dorme');
});

test('GALAXY-CICLO-02 il cielo ambiente al massimo 30 disegni al secondo, a 60 come a 144 Hz; la stessa velocità del moto', () => {
  for (const hz of [60, 144]) {
    const { s, c } = ciclo(hz); c.sveglia(); s.avanti(2000);
    assert.ok(c.disegni >= 56 && c.disegni <= 61, `${hz} Hz: ${c.disegni} disegni in 2 s`);
    assert.ok(Math.abs(c.tMoto - 2) < 1.5 / hz, `${hz} Hz: moto ${c.tMoto}`);
    assert.ok(s.massimo <= 1, 'mai due fotogrammi in coda');
  }
  const { s, c } = ciclo(240); c.sveglia(); s.avanti(1000); assert.ok(c.disegni <= 31, `240 Hz: ${c.disegni}`);
  assert.equal(CICLO.fps, 30);
});

test('GALAXY-CICLO-03 movimento ridotto: il moto e le dissolvenze fermi (giro 3); lento 0,2 e le dissolvenze vanno', () => {
  const r = ciclo(60); r.c.impostaMovimento('ridotto'); r.s.avanti(2000); assert.equal(r.c.tMoto, 0); assert.equal(r.c.tDissolvenze, 0);
  const l = ciclo(60); l.c.impostaMovimento('lento'); l.s.avanti(2000); assert.ok(Math.abs(l.c.tMoto - 0.4) < 0.01, `lento ${l.c.tMoto}`); assert.ok(Math.abs(l.c.tDissolvenze - 2) < 0.03);
  const n = ciclo(60); n.c.impostaMovimento('normale'); n.s.avanti(2000); assert.ok(n.c.tMoto > 1.9);
});

test('GALAXY-CICLO-04 pagina nascosta: il fotogramma in coda si toglie e in 2 s nessun disegno; tornata visibile disegna subito', () => {
  const { s, c } = ciclo(60); c.sveglia(); s.avanti(200); const prima = c.disegni;
  c.impostaNascosta(true); assert.equal(s.coda, 0); c.sveglia(); c.ridisegna(); assert.equal(s.coda, 0, 'nascosta: niente si mette in coda');
  s.avanti(2000); assert.equal(c.disegni, prima);
  c.impostaNascosta(false); s.avanti(20); assert.equal(c.disegni, prima + 1);
});

test('GALAXY-CICLO-05 finestra senza fuoco: il moto si ferma, 0 disegni in 2 s e il ciclo dorme; col fuoco riparte', () => {
  const { s, c } = ciclo(60); c.sveglia(); s.avanti(200); const prima = c.disegni; const moto = c.tMoto;
  c.impostaFuoco(false); s.avanti(2000); assert.equal(c.disegni, prima); assert.equal(c.tMoto, moto); assert.equal(s.coda, 0); assert.equal(c.motoFermo, true);
  c.impostaFuoco(true); s.avanti(500); assert.ok(c.disegni > prima + 10); assert.ok(c.tMoto > moto);
});

test('GALAXY-CICLO-06 «ferma il movimento»: un disegno e poi dorme; un volo della camera tiene vivo il ciclo anche a moto fermo', () => {
  const { s, c, stato } = ciclo(60); c.impostaFermo(true); s.avanti(2000); assert.equal(c.disegni, 1); assert.equal(c.tMoto, 0); assert.equal(s.coda, 0);
  stato.anima = true; c.sveglia(); s.avanti(1000); assert.ok(c.disegni >= 29, `volo: ${c.disegni}`); assert.equal(c.tMoto, 0, 'il moto resta fermo');
  stato.anima = false; s.avanti(100); assert.equal(s.coda, 0);
  c.impostaFermo(false); s.avanti(1000); assert.ok(c.tMoto > 0.9);
});

test('GALAXY-CICLO-07 un passo lungo non fa saltare il moto (al più 100 ms); avanza riceve il dt; ridisegnare dentro avanza non mette due fotogrammi', () => {
  const dts = []; const r = ciclo(60, { avanza: (dt) => { dts.push(dt); r.c.ridisegna(); } });
  r.c.sveglia(); r.s.avanti(500, 500); assert.ok(r.c.tMoto <= CICLO.dtMassimo / 1000 + 1e-9, `moto ${r.c.tMoto}`); assert.equal(dts[0], 100);
  r.s.avanti(200); assert.ok(r.s.massimo <= 1, `in coda al più uno: ${r.s.massimo}`);
});

test('GALAXY-CICLO-08 il cielo fisso si chiede una volta; chiudi toglie la coda e rende muto ogni sveglia', () => {
  const { s, c, fondi } = ciclo(60, { vivo: false }); c.ridisegna(true); s.avanti(100); c.ridisegna(); s.avanti(100);
  assert.deepEqual(fondi, [true, false]);
  const v = ciclo(60); v.c.sveglia(); v.c.chiudi(); assert.equal(v.s.coda, 0); v.c.sveglia(); v.c.ridisegna(); v.s.avanti(500); assert.equal(v.c.disegni, 0);
});

test('GALAXY-CICLO-09 la densità dei pixel della tela al più 2', () => {
  assert.equal(densitaTela(3), 2); assert.equal(densitaTela(2), 2); assert.equal(densitaTela(1.5), 1.5); assert.equal(densitaTela(undefined), 1); assert.equal(densitaTela(0), 1);
  assert.equal(densitaTela(null), 1);
});

test('GALAXY-CICLO-10 i pixel del moto (Pieni d\'insieme, B13 «come dice il sistema» 9,3 px in 2 s, ridotto 0,16): il ciclo guida le orbite', async () => {
  const d = await import('../../src/features/galaxy/disposizione.ts'); const { leggiFixture } = await import('./aiuto-galaxy-misure.mjs');
  const v = leggiFixture('riferimento-disposizione.json').viste.find((x) => x.dati === 'pieni' && x.vista === 'insieme'); const P = leggiFixture('pieni.json');
  const ora = Date.parse('2026-12-06T10:00:00Z');
  const sistemi = P.progetti.map((p, i) => ({ chiave: p.nome ?? '', ordine: i, corpi: p.sessioni.map((s) => ({ id: s.id, stato: v.stati[s.id], token: s.token, da: ora - s.minFa * 60000, haMotivo: v.stati[s.id] === 'serve' })) }));
  const origine = d.origineSoli(sistemi); const disp = d.disponiSistemi(sistemi, { area: v.areaPrimaDisposizione, origine }); const vic = d.distanzeVicini(disp.posti);
  const posti = (t) => new Map(sistemi.flatMap((s) => { const p = disp.posti.get(s.chiave); const [sx, sy] = d.aSchermo(v.cam, v.W, v.H, p.x, p.y);
    return d.disponiSistema(s, { sx, sy, z: v.cam.z, tMoto: t, origine, dVicino: vic.get(s.chiave) }).corpi.map((q) => [q.corpo.id, [q.px, q.py]]); }));
  const spostamento = (movimento) => {
    const { s, c } = ciclo(60); c.impostaMovimento(movimento); c.sveglia(); s.avanti(2000); const a = posti(0), b = posti(c.tMoto);
    return Math.max(...[...a].map(([id, p]) => Math.hypot(p[0] - b.get(id)[0], p[1] - b.get(id)[1])));
  };
  const normale = spostamento('normale'), ridotto = spostamento('ridotto'), lento = spostamento('lento');
  console.log(`misura: in 2 s il pianeta che si sposta di più fa ${normale.toFixed(2)} px (ridotto ${ridotto.toFixed(2)}, lento ${lento.toFixed(2)})`);
  assert.ok(normale > 9 && normale < 9.8, `normale ${normale}`); assert.ok(ridotto <= 0.2, `ridotto ${ridotto}`); assert.ok(Math.abs(lento - normale * 0.2) < 0.1, `lento ${lento}`);
});

test('GALAXY-CICLO-11 casi di confine: due sveglia un solo fotogramma; chiuso niente coda; tornata visibile disegna anche senza niente di vivo', () => {
  const a = ciclo(60, { vivo: false }); a.c.sveglia(); a.c.sveglia(); a.c.ridisegna(); assert.equal(a.s.coda, 1);
  const b = ciclo(60); b.c.chiudi(); b.c.sveglia(); assert.equal(b.s.coda, 0, 'chiuso: niente in coda');
  const c = ciclo(60, { vivo: false }); c.c.impostaNascosta(true); c.c.impostaNascosta(false); c.s.avanti(20); assert.equal(c.c.disegni, 1);
});

test('GALAXY-CICLO-12 un pianificatore che non sa togliere (annulla senza effetto): nascosta o chiusa, il passo non disegna', () => {
  for (const come of ['nascosta', 'chiusa']) {
    const s = schermo(60); let disegni = 0;
    const c = new CicloGalaxy({ pianificatore: { ...s.pianificatore, annulla: () => {} }, vivo: () => true, disegna: () => { disegni += 1; } });
    c.sveglia(); if (come === 'nascosta') c.impostaNascosta(true); else c.chiudi(); s.avanti(500); assert.equal(disegni, 0, come);
  }
});

test('GALAXY-CICLO-13 ridisegnare dentro il disegno: un solo fotogramma in coda e il disegno dopo arriva', () => {
  const s = schermo(60); let n = 0; let c;
  c = new CicloGalaxy({ pianificatore: s.pianificatore, vivo: () => true, disegna: () => { n += 1; if (n === 1) c.ridisegna(); } });
  c.sveglia(); s.avanti(17); assert.equal(s.coda, 1); assert.ok(s.massimo <= 1); s.avanti(17); assert.equal(n, 2, 'il disegno chiesto dentro il disegno');
  const q = schermo(60); let m = 0; let d;
  d = new CicloGalaxy({ pianificatore: q.pianificatore, vivo: () => false, disegna: () => { m += 1; if (m === 1) d.ridisegna(); } });
  d.ridisegna(); q.avanti(100); assert.equal(m, 2, 'anche senza niente di vivo'); assert.equal(q.coda, 0);
});

test('GALAXY-CICLO-14 C07: con «ferma il movimento» o la finestra senza fuoco anche le dissolvenze si fermano, pure se un volo tiene vivo il ciclo', () => {
  for (const come of ['fermo', 'senza fuoco']) {
    const { s, c, stato } = ciclo(60); c.sveglia(); s.avanti(500); const prima = c.tDissolvenze;
    assert.ok(prima > 0.45, `${come}: premessa, le dissolvenze vanno (${prima})`);
    if (come === 'fermo') c.impostaFermo(true); else c.impostaFuoco(false);
    stato.anima = true; c.sveglia(); s.avanti(1000);
    assert.ok(c.disegni >= 40, `${come}: premessa, il volo tiene vivo il ciclo (${c.disegni} disegni)`);
    assert.ok(c.tDissolvenze - prima < 0.02, `${come}: dissolvenze avanzate di ${(c.tDissolvenze - prima).toFixed(3)} s a moto fermo`);
    if (come === 'fermo') c.impostaFermo(false); else c.impostaFuoco(true);
    s.avanti(500); assert.ok(c.tDissolvenze - prima > 0.45, `${come}: ripartito, le dissolvenze riprendono`);
  }
});

/* G1 (giudice v3287): la Rich del bozzetto ufficiale ridisegna il moto ambiente 15 volte al secondo, 12 col movimento ridotto (`disegnaTuttoRich`
   :681, aggancio B6); la Minimal 30 (B13 `ciclo` :2957). Nella pagina vera la Rich a 30 costava il doppio del bozzetto (214 contro 107,6 ms/s). */
test('GALAXY-CICLO-G1 il passo del moto ambiente per stile: Rich 15 (12 col ridotto), Minimal 30; camera e clic restano subito', () => {
  assert.equal(fpsDelDisegno(true, false), 15); assert.equal(fpsDelDisegno(true, true), 12);
  assert.equal(fpsDelDisegno(false, false), 30); assert.equal(fpsDelDisegno(false, true), 30);
  for (const [fps, min, max] of [[15, 29, 31], [12, 23, 25], [30, 58, 61]]) {
    const s = schermo(60); const c = new CicloGalaxy({ pianificatore: s.pianificatore, vivo: () => true, fps: () => fps, disegna: () => {} });
    c.sveglia(); s.avanti(2000);
    assert.ok(c.disegni >= min && c.disegni <= max, `${fps} al secondo: ${c.disegni} disegni in 2 s`);
    assert.ok(Math.abs(c.tMoto - 2) < 0.03, 'il moto resta a tempo');
    const prima = c.disegni; c.ridisegna(); s.avanti(1000 / 60); assert.equal(c.disegni, prima + 1, 'un cambio disegna al fotogramma dopo');
  }
});
