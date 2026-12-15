/*
 * Galaxy V2, lotto 5 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L5), seconda parte: la disposizione della Rich (disponiSistema con rich = true).
 * Il riferimento sono i sistemi del bozzetto MINIMAL-B13 nella vista Rich, letti nella sua pagina senza rete dopo un fotogramma col moto fermo
 * (confronta-disposizione-rich.mjs nella cartella del lotto): ingressi, raggio del sole, ingombro e ogni pianeta (posto, raggio, orbita).
 * Pieni insieme e sessione, Enormi sessione: la scala dei dettagli oltre lo zoom 2,4 e l'atmosfera del contesto usato nell'ingombro.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { atmosferaDi, cerchiDelCorpo, disponiSistema, scalaDettagli, scalaDi, scostaCorpi, spessoreAtmosfera } from '../../src/features/galaxy/disposizione.ts';

const RIF = JSON.parse(fs.readFileSync(new URL('../fixtures/galaxy/disposizione-rich-bozzetto.json', import.meta.url), 'utf8'));
const conInfinito = (ing) => ({ ...ing, dVicino: ing.dVicino ?? Infinity });
const vicino = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} invece di ${b}`);

test('GALAXY-RICH-DISP-01: ogni sistema del bozzetto nella Rich, sole, ingombro e pianeti uguali', () => {
  assert.equal(RIF.bozzetto, 'bozzetto-galaxy-v2-MINIMAL-B13.html');
  let pianeti = 0, sessione = 0;
  for (const v of RIF.viste) for (const caso of v.casi) {
    const d = disponiSistema(caso.sistema, conInfinito(caso.ingressi)); const nome = `${v.dati} ${v.vista} sistema ${caso.sistema.chiave}`;
    vicino(d.rs, caso.atteso.rs, `${nome} raggio del sole`); vicino(d.ext, caso.atteso.ext, `${nome} ingombro`);
    assert.equal(d.corpi.length, caso.atteso.corpi.length, `${nome} quanti pianeti`);
    const perId = new Map(d.corpi.map((c) => [c.corpo.id, c]));
    for (const [id, px, py, r, R] of caso.atteso.corpi) {
      const c = perId.get(id); assert.ok(c, `${nome} manca ${id}`); pianeti += 1;
      vicino(c.px, px, `${nome} ${id} x`); vicino(c.py, py, `${nome} ${id} y`); vicino(c.r, r, `${nome} ${id} raggio`); vicino(c.R, R, `${nome} ${id} orbita`);
    }
    if (caso.ingressi.z > 2.4) sessione += 1;
  }
  assert.ok(pianeti >= 30, `pianeti confrontati ${pianeti}`); assert.ok(sessione >= 2, 'servono sistemi oltre lo zoom della sessione');
});

test('GALAXY-RICH-DISP-02: senza rich la disposizione resta quella della Minimal, con rich cambia dove il bozzetto lo dice', () => {
  const v = RIF.viste.find((x) => x.vista === 'sessione'); const caso = v.casi[0]; const ing = conInfinito(caso.ingressi);
  const minimal = disponiSistema(caso.sistema, { ...ing, rich: false }); const senza = disponiSistema(caso.sistema, (({ rich, ...resto }) => resto)(ing));
  assert.deepEqual(senza.corpi.map((c) => [c.px, c.py, c.r, c.R]), minimal.corpi.map((c) => [c.px, c.py, c.r, c.R]));
  const rich = disponiSistema(caso.sistema, ing);
  assert.ok(rich.ext > minimal.ext, `la Rich occupa di più (${rich.ext} contro ${minimal.ext})`);
});

test('GALAXY-RICH-DISP-03: la scala dei dettagli e lo spessore dell atmosfera come nel bozzetto (:977-978)', () => {
  for (const z of [0.1, 0.5, 1, 2, 2.39]) vicino(scalaDettagli(z), Math.min(1.8, Math.sqrt(z)), `scala a ${z}`);
  vicino(scalaDettagli(2.4), Math.min(3.6, Math.sqrt(2.4)), 'scala al livello della sessione');
  vicino(scalaDettagli(4), Math.min(3.6, Math.sqrt(2.4) * (4 / 2.4) ** 1.15), 'scala a 4');
  vicino(scalaDettagli(40), 3.6, 'tetto della scala');
  assert.ok(scalaDettagli(3) > scalaDi(3), 'da vicino il pianeta della Rich cresce più di quello della Minimal');
  assert.equal(spessoreAtmosfera(null, 10), 0); assert.equal(spessoreAtmosfera(undefined, 10), 0);
  vicino(spessoreAtmosfera(0, 10), 2.6, 'minimo 2,6'); vicino(spessoreAtmosfera(50, 40), 40 * (0.08 + 0.11), 'metà contesto');
  vicino(spessoreAtmosfera(100, 40), 40 * 0.3, 'contesto pieno'); vicino(spessoreAtmosfera(250, 40), 40 * 0.3, 'oltre 100 si ferma a 100');
});

test('GALAXY-RICH-DISP-04: atmosfera solo per chi ce l ha, e nei cerchi che si scostano', () => {
  const corpo = (stato, contesto) => ({ corpo: { id: 'x', stato, token: 1000, da: 0, contesto }, r: 20, px: 0, py: 0, R: 0 });
  vicino(atmosferaDi(corpo('lavoro', 60)), 20 * (0.08 + 0.132), 'al lavoro');
  for (const st of ['serve', 'finita', 'nuova']) assert.equal(atmosferaDi(corpo(st, 60)), 0, st);
  assert.equal(atmosferaDi(corpo('lavoro', null)), 0);
  const P = corpo('pausa', 80); const senza = cerchiDelCorpo(P); const con = cerchiDelCorpo(P, atmosferaDi); const a = atmosferaDi(P);
  vicino(con[0][2] - senza[0][2], a, 'il cerchio del corpo cresce dell atmosfera');
  assert.ok(con[1][2] > senza[1][2] && con[1][0] > senza[1][0], 'il distintivo si allarga e si allontana');
});

test('GALAXY-RICH-DISP-05: due corpi che si toccano solo con l atmosfera si scostano nella Rich (spazio10 con atm), non nella Minimal', () => {
  const corpo = (id, px) => ({ corpo: { id, stato: 'lavoro', token: 1000, da: 0, contesto: 100 }, r: 20, px, py: 0, R: 0, a: 0, fattore: 1 });
  const senza = [corpo('a', 0), corpo('b', 0)]; const d0 = cerchiDelCorpo(senza[0])[0][2] * 2 + 1.5; senza[1].px = d0;
  const con = [corpo('a', 0), corpo('b', d0)];
  scostaCorpi(senza); assert.deepEqual([senza[0].px, senza[1].px], [0, d0], 'senza atmosfera non si toccano');
  scostaCorpi(con, atmosferaDi); const dopo = con[1].px - con[0].px; const serve = cerchiDelCorpo(con[0], atmosferaDi)[0][2] * 2 + 1;
  assert.ok(dopo >= serve - 1e-9, `con l atmosfera si scostano fino a ${serve} (sono a ${dopo})`);
});

/*
 * Sistemi costruiti apposta (lotto 5, giudice v3283): i dati del bozzetto non arrivano mai alla stretta fra due corpi né allo scostamento con
 * l'atmosfera nell'ingombro (i raggi delle orbite la contengono già). Questi otto sistemi (9-10 corpi, zoom 3,5 e 5, token e contesto sparsi) li
 * raggiungono; i valori attesi NON vengono da questo codice: li ha dati `corpiDellaStella` del bozzetto UFFICIALE, nella sua pagina, con una stella
 * finta fatta di quelle sessioni (sistemi-dal-bozzetto.mjs nella cartella del lotto). Il codice li rifà a 1e-6.
 */
const COSTRUITI = JSON.parse(fs.readFileSync(new URL('../fixtures/galaxy/disposizione-rich-costruita.json', import.meta.url), 'utf8'));
test('GALAXY-RICH-DISP-06: la stretta e lo scostamento con l atmosfera, sui sistemi costruiti rifatti dal bozzetto', () => {
  assert.equal(COSTRUITI.bozzetto, 'bozzetto-galaxy-v2-APPROVATO-UFFICIALE.html');
  const casi = COSTRUITI.viste.flatMap((v) => v.casi); assert.ok(casi.length >= 8, `casi ${casi.length}`);
  const perChi = new Set(casi.map((c) => c.perChi));
  for (const k of ['vicini senza atmosfera A', 'vicini senza atmosfera B', 'libero senza atmosfera', 'k senza atmosfera', 'scosta senza atmosfera']) assert.ok(perChi.has(k), `manca un sistema per ${k}`);
  for (const caso of casi) {
    const d = disponiSistema(caso.sistema, conInfinito(caso.ingressi)); const nome = `sistema ${caso.sistema.corpi[0].id} (${caso.perChi})`;
    vicino(d.rs, caso.atteso.rs, `${nome} raggio del sole`); vicino(d.ext, caso.atteso.ext, `${nome} ingombro`);
    assert.equal(d.corpi.length, caso.atteso.corpi.length, `${nome} quanti pianeti`);
    const perId = new Map(d.corpi.map((c) => [c.corpo.id, c]));
    for (const [id, px, py, r, R] of caso.atteso.corpi) {
      const c = perId.get(id); assert.ok(c, `${nome} manca ${id}`);
      vicino(c.px, px, `${nome} ${id} x`); vicino(c.py, py, `${nome} ${id} y`); vicino(c.r, r, `${nome} ${id} raggio`); vicino(c.R, R, `${nome} ${id} orbita`);
    }
  }
});

test('GALAXY-RICH-DISP-07: i due mutanti equivalenti della scala, dimostrati sui numeri', () => {
  /* soglia «z < 2,4» contro «z <= 2,4»: a 2,4 i due rami danno lo stesso numero, (2,4 / 2,4) ** 1,15 = 1 esatto */
  assert.equal(Math.min(1.8, Math.sqrt(2.4)), Math.min(3.6, Math.sqrt(2.4) * (2.4 / 2.4) ** 1.15));
  assert.equal(scalaDettagli(2.4), Math.sqrt(2.4));
  /* tetto 1,8 del primo ramo: sotto 2,4 la radice resta sotto 1,5492, il tetto non si raggiunge mai (1,9 al suo posto non cambia niente) */
  assert.ok(Math.sqrt(2.4) < 1.8); assert.equal(scalaDettagli(2.3999999), Math.sqrt(2.3999999));
});
