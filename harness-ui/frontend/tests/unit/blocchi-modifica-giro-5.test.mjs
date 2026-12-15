/*
 * Row 247, round 5 (14/12/2026, G4-R1): `inRigiocata` is true for the WHOLE replay of a reconnection (`legacy/app.js`, the stream
 * opening sets it, `?after=<last seen>` asks only the gap), so an event of the «Modifica…» turn that arrives inside that gap was taken
 * for history: its RunError with no `runId` never closed the wait and the counter ran for ever. The wait now remembers the last
 * `_sequenza` seen when it was sent: an event at or below it is a replay, one above it is new even while `inRigiocata` is true.
 * Event shapes: `src/agui-events.mjs` (`runStarted` {type, threadId, runId}, `runFinished` {type, threadId, runId}, `runError`
 * {type, message, code} with no `runId`) plus the `_sequenza` that `src/session-registry.mjs` (broadcast) puts on every kept event.
 * Sources: Hermes skips a replayed event at or below the last sequence of its snapshot
 * (`acp_adapter/gateway_server.py:958`) and compares a sequence taken before the start (`use-voice-conversation.ts:875`); Codex
 * finalizes the turn on a server error (`codex-rs/tui/src/chatwidget/turn_runtime.rs:394`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documento, clic, orologio, voceDelMenu } from './aiuto-dom-blocchi.mjs';
import { leggi } from '../../../src/blocchi/lettore.mjs';
import { impostaLingua } from '../../src/components/lingua.js';
import { disegnaBlocco } from '../../src/components/blocchi/guscio.js';
import { creaModificaDellaChat } from '../../src/components/blocchi/modifica.js';

impostaLingua('it');
const TESTO = readFileSync(new URL('../../../tests/fixtures/blocchi/01-tabella.txt', import.meta.url), 'utf8');
const tasto = (key) => Object.assign(new Event('keydown', { cancelable: true, bubbles: true }), { key });
const dopo = () => new Promise((r) => setImmediate(r));
const scrivi = (nodo, testo) => { const c = nodo.querySelector('.gu__modifica input'); c.value = testo; c.dispatchEvent(new Event('input', { bubbles: true })); return c; };

/* the page as app.js wires it: the block's host is the chat's `invia`, the last seen `_sequenza` is 7 when the person sends */
function pagina({ vista = 7 } = {}) {
  const p = { qui: 'sA', vista, mandate: [] };
  p.chat = creaModificaDellaChat({
    sessione: () => p.qui,
    locale: () => false,
    manda: (testo, opzioni) => { p.mandate.push({ testo, ...opzioni }); return undefined; },
    sequenza: () => p.vista,
  });
  p.orologio = orologio();
  p.doc = documento();
  p.nodo = disegnaBlocco(leggi(TESTO), {
    document: p.doc, timer: p.orologio.timer, nome: 'b1', testo: TESTO,
    modifica: { occupato: () => false, locale: () => false, invia: (r) => p.chat.invia(r) },
  });
  p.doc.body.append(p.nodo);
  clic(voceDelMenu(p.nodo, 'modifica'));
  scrivi(p.nodo, 'ordina').dispatchEvent(tasto('Enter'));
  return p;
}
const inAttesa = (p) => p.nodo.querySelector('.gu__modifica-attesa') !== null;

test('G5.1 a RunError of its chat with no runId, after the send, inside a gap replay: the wait ends and its counter stops', async () => {
  const p = pagina();
  assert.equal(p.mandate.length, 1);
  assert.equal(inAttesa(p), true);
  p.orologio.avanza(3000);
  assert.equal(p.nodo.querySelector('.gu__modifica-conto').textContent.includes('3'), true, 'the counter runs while it waits');
  /* the stream dropped and came back with `?after=7`: what follows is the gap, `inRigiocata` true */
  p.chat.evento({ type: 'RunError', message: 'The session is in use', code: 'SESSION_LEASED', _sequenza: 8 }, { sessione: 'sA', inRigiocata: true });
  await dopo();
  assert.equal(inAttesa(p), false, 'the wait row is gone');
  assert.notEqual(p.nodo.querySelector('.gu__modifica-errore'), null, 'it says it failed');
  assert.equal(p.orologio.attese(), 0, 'no timer left behind');
  p.orologio.avanza(5000);
  assert.equal(p.orologio.attese(), 0);
});

test('G5.2 replayed events at or below the last sequence seen at the send never close it, live or in a replay', async () => {
  const p = pagina();
  const vecchi = [
    { type: 'RunStarted', threadId: 't0', runId: 'r0', _sequenza: 5 },
    { type: 'RunFinished', threadId: 't0', runId: 'r0', _sequenza: 6 },
    { type: 'RunError', message: 'vecchio', code: 'SESSION_LEASED', _sequenza: 7 }, // the last one seen: equal is old too
  ];
  for (const inRigiocata of [true, false]) for (const evento of vecchi) p.chat.evento({ ...evento }, { sessione: 'sA', inRigiocata });
  await dopo();
  assert.equal(inAttesa(p), true, 'still waiting');
  assert.equal(p.orologio.attese(), 1, 'its counter still runs');
  /* an old RunStarted taken for its run would let the old RunFinished close it: it must not */
  p.chat.evento({ type: 'RunFinished', threadId: 't0', runId: 'r0', _sequenza: 6 }, { sessione: 'sA', inRigiocata: false });
  await dopo();
  assert.equal(inAttesa(p), true);
});

test('G5.3 a new event during a gap replay counts: its RunStarted is its run, its RunFinished closes it', async () => {
  const p = pagina();
  p.chat.evento({ type: 'RunStarted', threadId: 't1', runId: 'r1', _sequenza: 8 }, { sessione: 'sA', inRigiocata: true });
  p.chat.evento({ type: 'RunFinished', threadId: 't1', runId: 'r1', _sequenza: 12 }, { sessione: 'sA', inRigiocata: true });
  await dopo();
  assert.equal(inAttesa(p), false, 'its own end closed it');
  assert.equal(p.orologio.attese(), 0);
});

test('G5.4 a RunError with no runId of ANOTHER chat, new and live, does not close it', async () => {
  const p = pagina();
  p.chat.evento({ type: 'RunError', message: 'B', code: 'fermato', _sequenza: 50 }, { sessione: 'sB', inRigiocata: false });
  p.chat.evento({ type: 'RunError', message: 'B', code: 'fermato', _sequenza: 51 }, { sessione: 'sB', inRigiocata: true });
  await dopo();
  assert.equal(inAttesa(p), true, 'still waiting');
  assert.equal(p.orologio.attese(), 1);
  /* and the same chat then closes it as usual */
  p.chat.evento({ type: 'RunError', message: 'guasto', code: 'X', _sequenza: 9 }, { sessione: 'sA', inRigiocata: false });
  await dopo();
  assert.equal(inAttesa(p), false);
});

test('G5.5 with no sequence (nothing seen yet, or an event without `_sequenza`) the replay flag still decides, as before', async () => {
  const p = pagina({ vista: 0 });
  p.chat.evento({ type: 'RunError', message: 'storia', _sequenza: 3 }, { sessione: 'sA', inRigiocata: true });
  p.chat.evento({ type: 'RunError', message: 'storia' }, { sessione: 'sA', inRigiocata: true });
  await dopo();
  assert.equal(inAttesa(p), true, 'a replay with nothing to compare with is history');
  p.chat.evento({ type: 'RunError', message: 'ora' }, { sessione: 'sA', inRigiocata: false });
  await dopo();
  assert.equal(inAttesa(p), false);
});
