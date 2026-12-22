// Funzione 029 (18/12/2026, judge 10:52): the EXISTING workflow diagram (montaGrafoWorkflow → disponi) learns an orientation.
// Left to right stays the default (the full PC page); top to bottom is for the right panel and the phone sheet of the flows card.
// Airflow elkGraphUtils.ts reads `elk.direction` from the graph's direction (LR/TB); ELK «elk.direction» RIGHT / DOWN.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

import { disponi } from '../../src/components/grafo/disposizione.js';

const ELK = createRequire(import.meta.url)('elkjs/lib/elk.bundled.js');

const gruppi = [{ phaseId: 'a', label: 'A', order: 0, total: 3 }, { phaseId: 'b', label: 'B', order: 1, total: 2 }, { phaseId: 'c', label: 'C', order: 2, total: 1 }];
const righe = (p, n) => Array.from({ length: n }, (_, i) => ({ nodeId: `${p}${i}`, phaseId: p }));
const panoramica = { groups: gruppi, groupConnections: [{ fromPhaseId: 'a', toPhaseId: 'b', total: 1 }, { fromPhaseId: 'b', toPhaseId: 'c', total: 1 }] };
const archi = [{ edgeId: 'a0-a1', fromNodeId: 'a0', toNodeId: 'a1' }, { edgeId: 'a1-a2', fromNodeId: 'a1', toNodeId: 'a2' }, { edgeId: 'a2-b0', fromNodeId: 'a2', toNodeId: 'b0' }];
const dati = () => ({ panoramica, righeFase: new Map([['a', righe('a', 3)], ['b', righe('b', 2)]]), archi });

test('F029-GO-01: top to bottom stacks the phases downward, steps inside a phase go down, the edge leaves the bottom', async () => {
  const v = await disponi(new ELK(), dati(), new Set(['a', 'b']), { orientamento: 'verticale' });
  const [a, b, c] = v.blocchi;
  assert.equal(new Set(v.blocchi.map((x) => x.x)).size, 1, 'one column of phases');
  assert.ok(b.y >= a.y + a.h && c.y >= b.y + b.h, 'each phase below the one before');
  const [p0, p1, p2] = ['a0', 'a1', 'a2'].map((id) => v.passi.get(id));
  assert.ok(p1.y > p0.y && p2.y > p1.y, 'chained steps go down');
  const fra = v.archi.find((x) => x.id === 'a2-b0');
  const b0 = v.passi.get('b0');
  assert.deepEqual(fra.punti[0], [p2.x + p2.w / 2, p2.y + p2.h]);
  assert.deepEqual(fra.punti.at(-1), [b0.x + b0.w / 2, b0.y]);
  assert.ok(v.altezza > v.larghezza, 'taller than wide');
  assert.ok(v.sessione.y + v.sessione.h <= a.y);
});

test('F029-GO-02: left to right stays the default, unchanged', async () => {
  const o = await disponi(new ELK(), dati(), new Set(['a', 'b']));
  assert.equal(new Set(o.blocchi.map((x) => x.y)).size, 1, 'tops aligned');
  assert.ok(o.blocchi[1].x > o.blocchi[0].x + o.blocchi[0].w);
  const [p0, p1] = ['a0', 'a1'].map((id) => o.passi.get(id));
  assert.ok(p1.x > p0.x, 'chained steps go right');
  const esplicito = await disponi(new ELK(), dati(), new Set(['a', 'b']), { orientamento: 'orizzontale' });
  assert.deepEqual(esplicito.blocchi, o.blocchi);
});

test('F029-GO-03: montaGrafoWorkflow takes `orientamento` and hands it to the layout and the root', () => {
  const src = readFileSync(new URL('../../src/components/grafo-workflow.js', import.meta.url), 'utf8');
  assert.match(src, /orientamento = 'orizzontale'/);
  assert.match(src, /disponi\(elk, \{[^}]*\}, stato\.aperti, \{ orientamento \}\)/);
  assert.match(src, /root\.dataset\.orientamento = orientamento/);
});
