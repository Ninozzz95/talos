/*
 * Carta dei flussi, round 4 (judge 18/12 12:59): the PC card follows the approved mockup to the letter
 * (`Downloads/TALOS/bozzetto-carta-flussi-2026-12-18-grafo.html`, cardB 682-691, head 645-652, meters 636-639, sub 653,
 * retBlock 654-659, pins 660-666, CSS 97-210) and never writes an inline style (the CSP `style-src 'self' 'nonce-…'` blocks it:
 * live test 18/12, «Applying inline style violates…» from vista.js:100 on every second of «chiusura»).
 * The five scenes are the lab's, built from real server-shaped events (lab/carta-flussi/scene.js).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { impostaLingua } from '../../src/components/lingua.js';
import { modelloCarta, unisciEvento } from '../../src/components/carta-flussi/modello.js';
import { cartaPC, cartaTelefono, menu, pannello, passo } from '../../src/components/carta-flussi/vista.js';
import { SCENE } from '../../lab/carta-flussi/scene.js';

const STATI = ['corso', 'tetto', 'chiusura', 'forzato', 'finito'];
const tutto = (m) => [cartaPC(m, { titolo: 'Research' }), cartaTelefono(m, { titolo: 'Research' }), menu(m), menu(m, { telefono: true }),
  pannello(m, { scheda: 'aiutanti' }), pannello(m, { scheda: 'grafo' })].join('\n');

test('CSP: no view of the card writes an inline style, in any state, in English or Italian', () => {
  for (const lingua of ['en', 'it']) {
    impostaLingua(lingua);
    for (const s of STATI) assert.doesNotMatch(tutto(SCENE[s]()), /\sstyle\s*=/iu, `${s} ${lingua}`);
  }
  impostaLingua('en');
  const src = readFileSync(new URL('../../src/components/carta-flussi/vista.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /style\s*=/iu, 'vista.js never builds a style attribute');
});

test('CSP: bars carry a stepped data-p that the stylesheet turns into --p, every step from 0 to 100', () => {
  const html = tutto(SCENE.chiusura()) + tutto(SCENE.tetto()) + tutto(SCENE.corso());
  const usati = [...html.matchAll(/data-p="(\d+)"/gu)].map((x) => Number(x[1]));
  assert.ok(usati.length >= 6, 'phases, caps and the countdown all carry data-p');
  assert.ok(usati.every((p) => p % 5 === 0 && p >= 0 && p <= 100), `steps of 5: ${usati}`);
  assert.match(cartaPC(SCENE.chiusura()), /<div class="cf-cd" data-p="\d+" aria-hidden="true"><span><\/span><\/div>/u);
  const css = readFileSync(new URL('../../src/styles/carta-flussi.css', import.meta.url), 'utf8');
  for (let p = 0; p <= 100; p += 5) assert.match(css, new RegExp(`\\[data-p="${p}"\\]\\s*\\{\\s*--p:\\s*${p}%`, 'u'), `step ${p}`);
});

test('mockup head: progress glyph, kind and title in the open button; meters helpers/spent/time with icons; Stop with its icon', () => {
  impostaLingua('en');
  const html = cartaPC(SCENE.corso(), { titolo: 'Research' });
  assert.match(html, /<button type="button" class="cf-open"[^>]*><span class="cf-g cf-spin" aria-hidden="true"><\/span><span class="cf-kind">Program<\/span><span class="cf-title">Research<\/span><\/button>/u);
  const metri = html.match(/<span class="cf-meters">([\s\S]*?)<\/span><\/span><\/span>/u)?.[0] ?? '';
  assert.match(metri, /title="helpers"><svg[^>]*class="cf-i"[\s\S]*?<span class="cf-sr">helpers<\/span>4\/4<\/span>/u);
  assert.match(metri, /title="spent"><svg[\s\S]*?<span class="cf-sr">spent<\/span>\$0\.27<\/span>/u);
  assert.match(metri, /title="time"><svg[\s\S]*?<span class="cf-sr">time<\/span><span>1:24<\/span>/u);
  assert.match(html, /<button type="button" class="cf-btn cf-btn--stop" data-azione="ferma"><svg[^>]*>[\s\S]*?<\/svg>Stop<\/button>/u);
  assert.match(html, /class="cf-icon-btn" data-azione="menu"[^>]*><svg/u, '⋯ is the dots icon');
  // a finished program shows every helper out of the total, as the mockup (4/4), and the ✓ glyph
  const fine = cartaPC(SCENE.finito(), { titolo: 'Research' });
  assert.match(fine, /<span class="cf-sr">helpers<\/span>4\/4/u);
  assert.match(fine, /class="cf-open"[^>]*><span class="cf-g cf-ok" aria-hidden="true"><svg/u);
  assert.match(cartaPC(SCENE.chiusura()), /class="cf-open"[^>]*><span class="cf-g cf-spin cf-spin--warn"/u);
  assert.match(cartaPC(SCENE.forzato()), /class="cf-open"[^>]*><span class="cf-g cf-sq cf-sq--bad"/u);
});

test('mockup status line is a div (never a chat <p>), the countdown a div', () => {
  const html = cartaPC(SCENE.corso());
  assert.match(html, /<div class="cf-sub" data-tone="run" role="status" aria-live="polite"><b>4 of 4 helpers working<\/b> · each one stops at \$0\.25<\/div>/u);
  assert.doesNotMatch(html, /<p class="cf-(sub|sumline)/u);
});

test('mockup phase bars: one li per phase with label, helpers count, state and progress', () => {
  impostaLingua('en');
  const html = cartaPC(SCENE.tetto());
  assert.match(html, /<ol class="cf-phases" aria-label="Phase">/u);
  assert.match(html, /<li data-ph="now" data-p="50"><span class="cf-phases__bar" aria-hidden="true"><\/span><span class="cf-phases__lbl">Search<\/span><span class="cf-phases__sub">2 helpers<\/span><\/li>/u);
  assert.match(html, /<li data-ph="todo" data-p="0">[\s\S]*?Write<\/span><span class="cf-phases__sub">2 helpers/u);
  assert.match(cartaPC(SCENE.chiusura()), /<li data-ph="halt" data-p="50">/u);
  assert.match(cartaPC(SCENE.forzato()), /<li data-ph="dead" data-p="50">/u);
  assert.match(cartaPC(SCENE.finito()), /<li data-ph="done" data-p="100">[\s\S]*<li data-ph="done" data-p="100">/u);
  // the server sent no phases: one bar for the helpers, from their own states (never an empty card)
  const m = new Map();
  ['a', 'b'].forEach((id, i) => unisciEvento(m, { type: 'CUSTOM', name: 'talos.agenti', value: { version: 1, sessionId: 'r', parentId: 'r', childId: id, reason: 'updated',
    emittedAt: '2026-12-18T09:00:00.000Z', agent: { sessionId: id, parentId: 'r', nome: id, conclusa: id === 'a', interrotta: false } } }, { ordine: i }));
  const senza = cartaPC(modelloCarta({ aiutanti: m, ora: 0 }));
  assert.match(senza, /<li data-ph="now" data-p="50">[\s\S]*?<span class="cf-phases__lbl">Helpers<\/span><span class="cf-phases__sub">2 helpers<\/span>/u);
  impostaLingua('it');
  assert.match(cartaPC(SCENE.tetto()), /<span class="cf-phases__sub">2 aiutanti<\/span>/u);
  impostaLingua('en');
});

test('mockup counters: «1 done · 3 working · $0.42 of $1.00» under the phases, Italian singular and plural', () => {
  impostaLingua('en');
  const html = cartaPC(SCENE.tetto());
  assert.match(html, /<div class="cf-sumline"><span><b>3<\/b> working<\/span><span><b>1<\/b> at cap<\/span><span><b>\$0\.42<\/b> of \$1\.00<\/span><\/div>/u);
  assert.match(cartaPC(SCENE.forzato()), /<span><b>1<\/b> done<\/span><span><b>2<\/b> stopped<\/span><span><b>1<\/b> closed by force<\/span>/u);
  impostaLingua('it');
  assert.match(cartaPC(SCENE.tetto()), /<span><b>3<\/b> al lavoro<\/span><span><b>1<\/b> al tetto<\/span><span><b>0,42\s\$<\/b> su 1,00\s\$<\/span>/u);
  assert.match(cartaPC(SCENE.finito()), /<span><b>4<\/b> finiti<\/span>/u);
  assert.match(cartaPC(SCENE.forzato()), /<span><b>1<\/b> finito<\/span><span><b>2<\/b> fermati<\/span><span><b>1<\/b> chiuso per forza<\/span>/u);
  assert.match(cartaPC(SCENE.finito()), /Mostra i 4 aiutanti/u);
  impostaLingua('en');
});

test('mockup pins, return block with its meta, and the foot as two buttons with icons', () => {
  impostaLingua('en');
  assert.match(cartaPC(SCENE.tetto()), /<div class="cf-pins"><button type="button" class="cf-pin" data-tone="warn" data-azione="apriPannello" data-child="b"><svg[^>]*>[\s\S]*?<\/svg><span><b>Read the docs<\/b> stopped at its \$0\.25 cap · partial notes kept<\/span><\/button><\/div>/u);
  assert.match(cartaPC(SCENE.forzato()), /class="cf-pin" data-tone="bad"[^>]*data-child="c"><span class="cf-g cf-sq cf-sq--bad" aria-hidden="true"><\/span><span><b>Compare the repos<\/b> didn&#39;t answer in 30 s and was closed by force · partial work kept<\/span>/u);
  assert.doesNotMatch(cartaPC(SCENE.corso()), /cf-pins/u);
  const fine = cartaPC(SCENE.finito());
  assert.match(fine, /<div class="cf-ret" data-errore="no"><div class="cf-ret__t"><svg[^>]*>[\s\S]*?<\/svg>Sent back to the model<\/div><p>Four sources compared[^<]*<\/p><span class="cf-ret__meta">Total \$0\.27 · 5:00<\/span><\/div>/u);
  assert.match(fine, /<div class="cf-foot"><button type="button" class="cf-btn cf-btn--accent" data-azione="apriPannello">Show 4 helpers<svg[\s\S]*?<\/svg><\/button><button type="button" class="cf-btn" data-azione="apriGrafo"><svg[\s\S]*?<\/svg>Open the graph<\/button><\/div>/u);
});

test('bars move in steps of 5, the steps the 21 CSS rules know, and stay inside 0-100', () => {
  assert.deepEqual([0.33, 0.12, 0.98, -1, 2, Number.NaN].map(passo), [35, 10, 100, 0, 100, 0]);
  const css = readFileSync(new URL('../../src/styles/carta-flussi.css', import.meta.url), 'utf8');
  for (let p = 0; p <= 100; p += 5) assert.match(css, new RegExp(`\\[data-p="${p}"\\]`, 'u'), `rule for data-p ${p}`);
});
