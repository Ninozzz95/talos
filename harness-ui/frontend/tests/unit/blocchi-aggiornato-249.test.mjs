/*
 * Row 249: a block the model updated says when («aggiornato ora», then «aggiornato 3 minuti fa»). Only for a version of the model past
 * the first; the time ages on screen with one timer, off once the block has left the page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documento, orologio } from './aiuto-dom-blocchi.mjs';
import { leggi } from '../../../src/blocchi/lettore.mjs';
import { aggiungiVersione, creaStorico, storicoDagliEventi, tornaAllaVersione } from '../../../src/blocchi/versioni.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { disegnaBlocco } from '../../src/components/blocchi/guscio.js';

const GRAFICO = readFileSync(new URL('../../../tests/fixtures/blocchi/02-grafico.txt', import.meta.url), 'utf8').trim();
const PRIMO = leggi(GRAFICO).blocco;
const SECONDO = leggi(GRAFICO.replace('y: 14', 'y: 16')).blocco;
const INIZIO = Date.parse('2026-12-22T10:00:00.000Z');
const iso = (msFa = 0) => new Date(INIZIO - msFa).toISOString();

/** A block drawn at v1, on the page, with a clock that moves the timers and the date together. */
function scena(t) {
  impostaLingua('it');
  const o = orologio();
  t.mock.method(Date, 'now', () => INIZIO + o.adesso());
  const document = documento();
  const v1 = creaStorico(PRIMO, 'b1', { sorgente: GRAFICO, quando: iso() });
  const nodo = disegnaBlocco({ stato: 'completo', blocco: PRIMO }, { document, testo: GRAFICO, timer: o.timer, storico: v1 });
  document.body.append(nodo);
  const scritto = () => nodo.querySelector('.gu__aggiornato')?.textContent ?? null;
  return { o, nodo, v1, scritto };
}
const dalModello = (storico, quando) => aggiungiVersione(storico, SECONDO, { origine: 'modello', quando });

test('R249-1 the first version says nothing and starts no timer', (t) => {
  const { o, scritto } = scena(t);
  assert.equal(scritto(), null);
  assert.equal(o.attese(), 0);
});

test('R249-2 an update of the model says «aggiornato ora», then ages by itself with one timer', (t) => {
  const { o, nodo, v1, scritto } = scena(t);
  nodo.__storicoDalServer(dalModello(v1, iso()));
  assert.equal(scritto(), 'aggiornato ora');
  assert.equal(nodo.querySelector('.gu__versione').textContent.startsWith('v2'), true, 'the version label stays first and apart');
  assert.equal(o.attese(), 1);
  o.avanza(3 * 60_000);
  assert.equal(scritto(), 'aggiornato 3 minuti fa');
  assert.equal(o.attese(), 1, 'still one timer');
});

test('R249-3 reopened later, it tells the age of the saved version, not «ora»', (t) => {
  const { nodo, v1, scritto } = scena(t);
  nodo.__storicoDalServer(dalModello(v1, iso(2 * 3600_000)));
  assert.equal(scritto(), 'aggiornato 2 ore fa');
});

test('R249-4 a change of view and a return are not an update: nothing written, no timer left', (t) => {
  const { o, nodo, v1, scritto } = scena(t);
  const v2 = dalModello(v1, iso());
  nodo.__storicoDalServer(v2);
  assert.equal(scritto(), 'aggiornato ora', 'premise');
  nodo.__storicoDalServer(aggiungiVersione(v2, PRIMO, { origine: 'vista', quando: iso() }));
  assert.equal(scritto(), null, 'the person changed the view');
  assert.equal(o.attese(), 0);
  nodo.__storicoDalServer(tornaAllaVersione(v2, 1, { quando: iso() }));
  assert.equal(scritto(), null, 'the person went back');
  assert.equal(o.attese(), 0);
});

test('R249-5 redrawn many times it keeps one timer; off the page the timer stops', (t) => {
  const { o, nodo, v1 } = scena(t);
  const v2 = dalModello(v1, iso());
  for (let i = 0; i < 4; i += 1) nodo.__storicoDalServer(v2);
  assert.equal(o.attese(), 1);
  nodo.remove();
  o.avanza(60_000);
  assert.equal(o.attese(), 0);
});

test('R249-7 an update that carries no date says nothing: the hour of the reading is not the hour of the update', (t) => {
  const { o, nodo, v1, scritto } = scena(t);
  nodo.__storicoDalServer(dalModello(v1, undefined));
  assert.equal(scritto(), null, 'a version with no date');
  const evento = { blocco: 'b1', versione: 2, origine: 'modello', sorgente: GRAFICO.replace('y: 14', 'y: 16') };
  nodo.__storicoDalServer(storicoDagliEventi('b1', GRAFICO, [evento]));
  assert.equal(scritto(), null, 'an event of the journal with no date');
  assert.equal(o.attese(), 0);
  nodo.__storicoDalServer(storicoDagliEventi('b1', GRAFICO, [{ ...evento, quando: iso() }]));
  assert.equal(scritto(), 'aggiornato ora', 'the same event with its date says it');
});

test('R249-6 a date that cannot be read writes nothing; in English the words are English', (t) => {
  const { nodo, v1, scritto } = scena(t);
  nodo.__storicoDalServer(dalModello(v1, 'boh'));
  assert.equal(scritto(), null);
  impostaLingua('en');
  nodo.__storicoDalServer(dalModello(v1, iso()));
  assert.equal(scritto(), 'updated just now');
  nodo.__storicoDalServer(dalModello(v1, iso(3 * 60_000)));
  assert.equal(scritto(), 'updated 3 minutes ago');
  impostaLingua('it');
});
