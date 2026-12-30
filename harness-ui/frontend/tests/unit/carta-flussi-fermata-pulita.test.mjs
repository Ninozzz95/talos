/*
 * F0210-Q (21/12/2026): the mockup keeps red for «closed by force» (legend 488, glyphs 607-608, phase bar 684). A program the person
 * stopped, with nobody closed by force, showed the red square and the red bar beside an amber status line. The notice under the card
 * («there was nothing to close») had no style at all.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { impostaLingua } from '../../src/components/lingua.js';
import { cartaPC, cartaTelefono } from '../../src/components/carta-flussi/vista.js';
import { creaCartaFlussi } from '../../src/components/carta-flussi/monta.js';
import { SCENE } from '../../lab/carta-flussi/scene.js';

const testata = (html) => html.match(/class="cf-open"[^>]*><span class="([^"]*)"/u)?.[1];

test('F0210-Q-01: stopped with nobody closed by force is a plain square and an amber bar; closed by force stays red', () => {
  impostaLingua('en');
  const forzata = SCENE.forzato();
  const pulita = { ...forzata, conti: { ...forzata.conti, stopped: forzata.conti.stopped + forzata.conti.forced, forced: 0 } };
  for (const vista of [cartaPC, cartaTelefono]) {
    assert.equal(testata(vista(forzata)), 'cf-g cf-sq cf-sq--bad');
    assert.equal(testata(vista(pulita)), 'cf-g cf-sq');
  }
  assert.match(cartaPC(forzata), /data-ph="dead"/);
  assert.match(cartaPC(pulita), /data-ph="halt"/);
  assert.doesNotMatch(cartaPC(pulita), /data-ph="dead"/);
});

test('F0210-Q-02: the real card, stopped with nothing left to close: plain square, and the notice has its own style', async () => {
  impostaLingua('en');
  const client = { comando: async (_dove, azione) => ({ ok: true, dati: azione === 'close-now' ? { runId: 'run-1', closed: 0 } : { runId: 'run-1', status: 'cancelled' } }) };
  const carta = creaCartaFlussi({ runId: 'run-1', client, adesso: () => 1_000_000, uuid: () => 'cmd-1' });
  carta.impostaPanoramica({ runId: 'run-1', status: 'running', total: 1, terminated: 0 });
  await carta.azione('ferma');
  await carta.azione('chiudiSubito');
  assert.equal(carta.modello().stato, 'forzato');
  assert.equal(testata(carta.html()), 'cf-g cf-sq');
  assert.match(carta.html(), /<p class="cf-avviso" role="status">Nothing was left to close/);
  const css = readFileSync(new URL('../../src/styles/carta-flussi.css', import.meta.url), 'utf8');
  assert.match(css, /^\.cf-avviso \{[^}]*color: var\(--talos-muted\)/mu);
  assert.match(css, /^\.cf-avviso\[role="alert"\] \{ color: var\(--talos-danger\)/mu);
});
