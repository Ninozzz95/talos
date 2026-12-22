// Card 029 round 4, point 3 (live test 18/12/2026, RED): the card's Stop went to «closing» before the server answered, and
// stayed there when cancel answered 500; «Close now» answered 200 {closed:0} and the card stayed «closing» for 27 s.
// Now the card reads the REAL result: closing only after the server accepted the Stop, the error said on the card otherwise,
// and an accepted «Close now» ends the wait at once (forced state), with closed:0 said as it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import { creaClientGrafo } from '../../src/components/workflow-graph-client.js';
import { creaCartaFlussi } from '../../src/components/carta-flussi/monta.js';

const T0 = Date.parse('2026-12-18T09:00:00.000Z');
const corpo = (status, json) => ({ ok: status >= 200 && status < 300, status, json: async () => json });

/** A client whose POST answers with `risposte[azione]` and whose reread (GET) fails, as with a broken server. */
function clientCon(risposte) {
  const chiamate = [];
  const fetchFn = async (url, init = {}) => {
    chiamate.push({ url, metodo: init.method ?? 'GET' });
    if (init.method !== 'POST') return corpo(500, null);
    const azione = url.split('/').pop();
    return risposte[azione] ?? corpo(500, null);
  };
  return { chiamate, client: creaClientGrafo({ fetchFn, sessionId: 'radice' }) };
}
const ERRORE_409 = corpo(409, { ok: false, error: { code: 'WORKFLOW_RUN_STATE_CONFLICT' } });
const nuova = (risposte) => {
  const { chiamate, client } = clientCon(risposte);
  const carta = creaCartaFlussi({ runId: 'run-1', client, adesso: () => T0, uuid: () => 'cmd-1' });
  carta.impostaPanoramica({ runId: 'run-1', status: 'running', total: 1, terminated: 0 });
  return { carta, chiamate };
};

test('F029-S-01: Stop answered 500 (and no reread) leaves the card running and says the outcome is unknown', async () => {
  impostaLingua('en');
  const { carta } = nuova({});
  const r = await carta.azione('ferma');
  assert.equal(r.ok, false);
  assert.notEqual(carta.modello().stato, 'chiusura', 'no «closing» when the server did not accept the Stop');
  assert.equal(carta.modello().stato, 'corso');
  assert.match(carta.html(), /role="alert"[^>]*>[^<]*not known whether Stop went through/);
});

test('F029-S-02: Stop refused 409 (the run is already over) says so on the card and does not count down', async () => {
  impostaLingua('en');
  const { carta } = nuova({ cancel: ERRORE_409 });
  await carta.azione('ferma');
  assert.equal(carta.modello().stato, 'corso');
  assert.match(carta.html(), /role="alert"[^>]*>[^<]*already over/);
});

test('F029-S-03: Stop accepted (202) moves the card to closing, with no alert', async () => {
  impostaLingua('en');
  const { carta } = nuova({ cancel: corpo(202, { ok: true, data: { runId: 'run-1', action: 'cancel', status: 'cancelled' } }) });
  await carta.azione('ferma');
  assert.equal(carta.modello().stato, 'chiusura');
  assert.doesNotMatch(carta.html(), /role="alert"/);
});

test('F029-S-04: «Close now» accepted ends the wait at once: forced state before the 30 s, with the count of the server', async () => {
  impostaLingua('en');
  const { carta } = nuova({ cancel: corpo(202, { ok: true, data: { runId: 'run-1', status: 'cancelled' } }),
    'close-now': corpo(200, { ok: true, data: { runId: 'run-1', closed: 2 } }) });
  await carta.azione('ferma');
  assert.equal(carta.modello().stato, 'chiusura');
  await carta.azione('chiudiSubito');
  assert.equal(carta.modello().stato, 'forzato', 'the forced state is reached at once, not after the grace');
  assert.match(carta.html(), /2 helpers were closed by force/);
});

test('F029-S-05: «Close now» with closed:0 says honestly that nothing was left to close', async () => {
  impostaLingua('en');
  const { carta } = nuova({ cancel: corpo(202, { ok: true, data: { runId: 'run-1', status: 'cancelled' } }),
    'close-now': corpo(200, { ok: true, data: { runId: 'run-1', closed: 0 } }) });
  await carta.azione('ferma');
  await carta.azione('chiudiSubito');
  assert.equal(carta.modello().stato, 'forzato');
  assert.match(carta.html(), /Nothing was left to close/);
  assert.doesNotMatch(carta.html(), /closed by force/);
});

test('F029-S-06: «Close now» refused (run still going) keeps the countdown and says why', async () => {
  impostaLingua('en');
  const { carta } = nuova({ cancel: corpo(202, { ok: true, data: { runId: 'run-1', status: 'cancelled' } }), 'close-now': ERRORE_409 });
  await carta.azione('ferma');
  await carta.azione('chiudiSubito');
  assert.equal(carta.modello().stato, 'chiusura');
  assert.match(carta.html(), /role="alert"[^>]*>[^<]*Close now did not go through/);
});
