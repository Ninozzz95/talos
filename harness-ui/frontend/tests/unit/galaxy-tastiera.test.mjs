/*
 * Galaxy V2, lotto 7: la tastiera della mappa, funzioni pure (features/galaxy/tastiera.ts). I tasti veri sono in tests/browser/galaxy-tastiera.spec.mjs.
 * (1) il giro di ← e → passa da ogni corpo disegnato una volta sola, anche dove il cono di 60° del bozzetto non arriva;
 * (2) WCAG 2.4.11: il corpo col fuoco sotto il pannello o sul bordo dice di quanto spostare la camera.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { MARGINE_FUOCO, RAGGIUNGIBILI, daSpostare, giroTastiera, passoFreccia } from '../../src/features/galaxy/tastiera.ts';

const SISTEMI = [
  { chiave: 'B', ordine: 1, corpi: [{ id: 'b1' }, { id: 'b2' }] },
  { chiave: 'A', ordine: 0, corpi: [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }] },
];
const BERSAGLI = [
  { k: 'pianeta', id: 'a3', x: 300, y: 300 }, { k: 'stella', id: 'B', x: 600, y: 200 }, { k: 'pianeta', id: 'b2', x: 640, y: 260 },
  { k: 'stella', id: 'A', x: 200, y: 200 }, { k: 'pianeta', id: 'a1', x: 150, y: 210 }, { k: 'cintura', id: 'A', x: 240, y: 170 },
  { k: 'pianeta', id: 'b1', x: 560, y: 150 }, { k: 'cometa', id: 'c', x: 400, y: 50 }, { k: 'pianeta', id: 'x9', x: 900, y: 900 },
];

test('GALAXY-L7-T01 il giro: i sistemi nel loro ordine, il sole, i pianeti del modello, la cintura; poi le comete; gli sconosciuti in fondo', () => {
  const g = giroTastiera(BERSAGLI, SISTEMI).map((b) => `${b.k}:${b.id}`);
  assert.deepEqual(g, ['stella:A', 'pianeta:a1', 'pianeta:a3', 'cintura:A', 'stella:B', 'pianeta:b1', 'pianeta:b2', 'cometa:c', 'pianeta:x9']);
});

test('GALAXY-L10A-A4 le comete si raggiungono coi tasti: dopo i sistemi, una volta sola, nell ordine in cui la scena le disegna', () => {
  assert.equal(RAGGIUNGIBILI.has('cometa'), true);
  const due = [...BERSAGLI, { k: 'cometa', id: 'd', x: 420, y: 60 }, { k: 'cometa', id: 'c', x: 400, y: 50 }];
  const g = giroTastiera(due, SISTEMI).map((b) => `${b.k}:${b.id}`);
  assert.deepEqual(g.filter((k) => k.startsWith('cometa:')), ['cometa:c', 'cometa:d']);
  assert.ok(g.indexOf('cometa:c') > g.indexOf('cintura:A') && g.indexOf('cometa:c') > g.indexOf('pianeta:b2'), 'dopo l ultimo sistema');
  assert.ok(g.indexOf('cometa:d') < g.indexOf('pianeta:x9'), 'prima di ciò che non sta in un sistema noto');
  const solo = giroTastiera([{ k: 'cometa', id: 'z', x: 1, y: 1 }], []);
  assert.deepEqual(passoFreccia(solo, null, 'ArrowRight'), solo[0], 'una mappa con la sola cometa: → la raggiunge');
});

test('GALAXY-L7-T02 → per tutto il giro passa da ogni corpo una volta e torna al primo; ← fa il giro al contrario', () => {
  const g = giroTastiera(BERSAGLI, SISTEMI); let f = null; const visti = [];
  for (let i = 0; i < g.length; i += 1) { f = passoFreccia(g, f, 'ArrowRight'); visti.push(`${f.k}:${f.id}`); }
  assert.equal(new Set(visti).size, g.length);
  assert.deepEqual(passoFreccia(g, f, 'ArrowRight'), g[0]);
  assert.deepEqual(passoFreccia(g, g[0], 'ArrowLeft'), g[g.length - 1]);
  assert.equal(passoFreccia([], null, 'ArrowRight'), null);
  assert.deepEqual(passoFreccia(g, null, 'ArrowLeft'), g[g.length - 1], 'senza fuoco ← parte dall ultimo');
  assert.deepEqual(passoFreccia(g, { k: 'pianeta', id: 'sparito' }, 'ArrowRight'), g[0], 'un corpo sparito: si riparte dal primo');
});

test('GALAXY-L7-T03 ↑ e ↓: la regola dello spazio del bozzetto (cono di 60°), e senza nessuno in quel verso il vicino del giro', () => {
  const g = giroTastiera(BERSAGLI, SISTEMI); const a1 = g.find((b) => b.id === 'a1');
  assert.equal(passoFreccia(g, a1, 'ArrowDown').id, 'a3', 'sotto a1 (150,210) il più vicino nel cono è a3 (300,300)');
  const b1 = g.find((b) => b.id === 'b1');
  assert.equal(`${passoFreccia(g, b1, 'ArrowUp').k}:${passoFreccia(g, b1, 'ArrowUp').id}`, 'cometa:c', 'sopra b1 (560,150) nel cono c è la cometa c (400,50): come nel bozzetto, le comete stanno nella regola dello spazio');
  const senza = giroTastiera(BERSAGLI.filter((b) => b.k !== 'cometa'), SISTEMI); const b1s = senza.find((b) => b.id === 'b1');
  assert.equal(`${passoFreccia(senza, b1s, 'ArrowUp').k}:${passoFreccia(senza, b1s, 'ArrowUp').id}`, 'stella:B', 'niente sopra b1: il precedente nel giro');
});

test('GALAXY-L7-T04 WCAG 2.4.11: sotto il pannello o sul bordo, di quanto spostare; a vista niente', () => {
  const A = { x0: 8, y0: 70, x1: 1500, y1: 1000 };
  assert.deepEqual(daSpostare(700, 500, A), [0, 0]);
  assert.deepEqual(daSpostare(1700, 500, A), [1500 - MARGINE_FUOCO.x - 1700, 0], 'sotto il pannello: a sinistra');
  assert.deepEqual(daSpostare(700, 50, A), [0, 70 + MARGINE_FUOCO.y - 50], 'sotto la barra in alto: giù');
  assert.deepEqual(daSpostare(10, 1020, A), [8 + MARGINE_FUOCO.x - 10, 1000 - MARGINE_FUOCO.y - 1020]);
  assert.deepEqual(daSpostare(5, 500, { x0: 0, y0: 0, x1: 60, y1: 1000 }), [25, 0], 'area più stretta del margine: al centro');
});

test('GALAXY-L7-T05 WCAG 2.4.11 sotto la minimappa: lo spostamento più corto verso un lato che resta nell area; fuori dalla minimappa niente', async () => {
  const { fuoriDaiRiquadri } = await import('../../src/features/galaxy/tastiera.ts');
  const A = { x0: 0, y0: 180, x1: 414, y1: 542 }; const mini = [202, 398, 200, 130];
  assert.deepEqual(fuoriDaiRiquadri(100, 300, [mini], A), [0, 0]);
  const [dx, dy] = fuoriDaiRiquadri(338, 454, [mini], A);
  assert.ok(338 + dx <= 202 - MARGINE_FUOCO.x || 454 + dy <= 398 - MARGINE_FUOCO.y, `fuori dalla minimappa: ${dx},${dy}`);
  assert.deepEqual([dx, dy], [0, 398 - MARGINE_FUOCO.y - 454], 'in su: il più corto che resta nell area');
});
