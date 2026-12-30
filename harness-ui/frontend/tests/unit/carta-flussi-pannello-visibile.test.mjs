// 0.2.10, red 1 of the flows card (live test 21/12/2026: «Open graph» measured 0×0): the page carries TWO Agents sections, the visible
// one of the shell (`#railAgenti`) and the hidden legacy copy (`#inspector-agents`). The card's panel must land beside the visible one,
// OUTSIDE it (the Agents tab redraws itself with replaceChildren), and go away with the session.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { impostaLingua } from '../../src/components/lingua.js';
import { hostDelPannello, montaCarteFlussi } from '../../src/components/carta-flussi/monta.js';

const leggi = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

/** The smallest DOM the host needs: ordered children, previousElementSibling, before, replaceChildren, listeners. */
function nodo(id = '') {
  const n = {
    id, className: '', innerHTML: '', dataset: {}, hidden: false, figli: [], parentElement: null, ascolti: [],
    ownerDocument: { createElement: () => nodo() },
    get classList() { return { contains: (c) => n.className.split(' ').includes(c) }; },
    append(x) { x.parentElement = n; n.figli.push(x); },
    before(x) { const p = n.parentElement; x.parentElement = p; p.figli.splice(p.figli.indexOf(n), 0, x); },
    replaceChildren(...x) { n.figli = []; for (const f of x) n.append(f); },
    get previousElementSibling() { const f = n.parentElement?.figli ?? []; return f[f.indexOf(n) - 1] ?? null; },
    addEventListener: (tipo, f) => n.ascolti.push(f),
    removeEventListener: (tipo, f) => { n.ascolti = n.ascolti.filter((x) => x !== f); },
    contains: () => true,
    querySelectorAll: () => [],
  };
  return n;
}
function colonna() {
  const corpo = nodo('inspectorPanel');
  for (const id of ['railContesto', 'railAgenti', 'railLato']) corpo.append(nodo(id));
  return { corpo, agenti: corpo.figli[1] };
}
const valore = (runId) => ({
  version: 1, childId: 'a', parentId: 'radice', emittedAt: '2026-12-21T09:00:00.000Z', operation: { kind: 'lifecycle', status: 'running', label: 'x', toolName: null },
  agent: { sessionId: 'a', padreId: 'radice', nome: 'a', conclusa: false, interrotta: false, programma: { runId, tettoUsd: 0.25, spesoUsd: 0, superato: null } },
});

test('F0210-P-01: the host is one, beside the visible Agents section, and a redraw of that section does not remove it', () => {
  const { corpo, agenti } = colonna();
  const host = hostDelPannello(agenti);
  assert.equal(host.className, 'cf-panel-host');
  assert.deepEqual(corpo.figli.map((f) => f.id || f.className), ['railContesto', 'cf-panel-host', 'railAgenti', 'railLato']);
  agenti.replaceChildren(nodo('redrawn'));
  assert.equal(hostDelPannello(agenti), host, 'the same host after a redraw, never a second one');
  assert.equal(corpo.figli.length, 4);
  assert.equal(hostDelPannello(null), null);
});

test('F0210-P-02: the app asks for the section of the shell, never the hidden legacy copy', () => {
  const app = leggi('../../src/legacy/app.js');
  const i = app.indexOf('carteFlussi = montaCarteFlussi({');
  const corpo = app.slice(i, app.indexOf('return carteFlussi;', i));
  assert.match(corpo, /hostPannello:\s*\(\) => hostDelPannello\(\$\('#railAgenti'\)\)/);
  assert.doesNotMatch(corpo, /#inspector-agents/);
  assert.match(corpo, /#inspector-tab-agents/, 'the visible tab, by the id the bridge gives it');
  assert.match(leggi('../../index.template.html'), /id="railAgenti"/, 'the section belongs to the visible shell');
  assert.match(leggi('../../src/legacy/frammenti.html'), /id="inspector-agents"/, 'the other one is the hidden copy');
});

test('F0210-P-03: a session change empties the panel and takes its clicks away', () => {
  impostaLingua('en');
  const { agenti } = colonna();
  const host = hostDelPannello(agenti);
  const monta = montaCarteFlussi({ client: { comando: async () => ({ ok: true }) }, creaHost: () => nodo(), nellaChat: () => {}, hostPannello: () => host });
  monta.riceviAgenti(valore('run-1'));
  monta.carta('run-1').azione('apriGrafo');
  assert.match(host.innerHTML, /cf-panel/);
  assert.match(host.innerHTML, /data-orientamento="verticale"/, 'top to bottom in the panel');
  monta.azzera();
  assert.equal(host.innerHTML, '');
  assert.equal(host.ascolti.length, 0);
});

test('F0210-P-04: opening another session drops the cards at once, also when that session has no program', () => {
  assert.match(leggi('../../src/legacy/app.js'), /function resettaSuperficiRealiDedicate\(\) \{\n\s*carteFlussi\?\.azzera\(\); carteFlussi = null;/);
});

test('F0210-P-05: the panel hides with the Agents section (other tab, helper conversation open)', () => {
  assert.match(leggi('../../src/styles/carta-flussi.css'), /\.cf-panel-host:has\(\+ #railAgenti\[hidden\]\)[^{]*\{\s*display:\s*none/);
});
