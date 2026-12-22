// 029 fase 1a (owner 16/12): GET /api/v1/sessions/:id/consumo — rapporto e consigli, stessa protezione di /metrics.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createHttpApp } from '../src/http-app.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';

async function ascolta(t, sessionRegistry, token = 'token-di-prova') {
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry, ...(token ? { token } : {}) });
  const server = createServer(app);
  await new Promise((r, e) => { server.once('error', e); server.listen(0, '127.0.0.1', r); });
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  return `http://127.0.0.1:${server.address().port}`;
}

const consumo = (seq, letti, scritti, memoria) => ({ type: 'CUSTOM', name: 'consumo-fornitore', value: { tipo: 'consumo-fornitore', provider: 'anthropic', model: 'claude',
  usage: { prompt_tokens: 40_000, completion_tokens: 200, cache_read_input_tokens: letti, cache_creation_input_tokens: scritti }, esito: 'completato',
  impronte: { sistema: 'aaaaaaaaaaaa', memoria }, alle: 1_800_000_000_000 + seq * 60_000 } });

test('029 — rotta /consumo: gettone richiesto, 404 per la sessione ignota, rapporto completo dal registro VERO', async (t) => {
  let onEvento = null;
  const registro = createSessionRegistry({
    avviaSessioneFn: async (input) => { onEvento = input.onEvento; return new Promise(() => {}); },
    preparaEsecuzioneFn: (taskId) => ({ cartella: 'C:\\corpus\\x', comandoProva: 'npm test', task: { id: taskId, consegna: 'c' } }),
    guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k',
  });
  const base = await ascolta(t, registro);
  const { sessionId } = registro.avvia('sconto-a-scaglioni');
  await Promise.resolve();
  onEvento({ type: 'RunStarted', threadId: 't', runId: 'r1', input: { consegna: 'c' } });
  onEvento(consumo(1, 0, 39_000, 'm1'));
  onEvento(consumo(2, 39_000, 500, 'm1'));
  onEvento(consumo(3, 0, 39_500, 'm2'));
  onEvento(consumo(4, 39_500, 0, 'm2'));
  onEvento(consumo(5, 0, 39_500, 'm3'));
  await new Promise((r) => setTimeout(r, 20));

  assert.equal((await fetch(`${base}/api/v1/sessions/${sessionId}/consumo`)).status, 401, 'senza gettone niente');
  const headers = { cookie: 'talos_token=token-di-prova' };
  assert.equal((await fetch(`${base}/api/v1/sessions/ignota/consumo`, { headers })).status, 404);
  // cura 1a (verifica punto 4): una domanda sconosciuta si rifiuta come su /metrics
  assert.equal((await fetch(`${base}/api/v1/sessions/${sessionId}/consumo?x=1`, { headers })).status, 400, '?x=1 rifiutata come su /metrics');
  assert.equal((await fetch(`${base}/api/v1/sessions/%E0%A4%A/consumo`, { headers })).status, 404);
  assert.notEqual((await fetch(`${base}/api/v1/sessions/${sessionId}/consumo`, { method: 'POST', headers })).status, 200, 'solo lettura');
  // cura dell'unione (mutante M13): l'id arriva DECODIFICATO al registro (ogni carattere in %XX)
  const codificato = [...sessionId].map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join('');
  assert.equal((await fetch(`${base}/api/v1/sessions/${codificato}/consumo`, { headers })).status, 200, 'id codificato = stesso id');
  const risposta = await fetch(`${base}/api/v1/sessions/${sessionId}/consumo`, { headers });
  assert.equal(risposta.status, 200);
  const { data } = await risposta.json();
  assert.equal(data.chiamate, 5);
  assert.deepEqual(data.rotture.map((r) => r.causa), [['memoria'], ['memoria']]);
  assert.equal(data.consigli[0].codice, 'rotture-ripetute');
  assert.equal(data.riassunto.rotture, 2);
  assert.ok(Array.isArray(data.piuCare) && data.piuCare.length === 5);
  assert.equal(data.sottoAgenti.numero, 0);
  assert.equal(data.serie.intervalloMs, 300_000); assert.ok(data.serie.punti.length >= 1);
  assert.equal(data.ok, undefined);
  assert.ok(Array.isArray(data.righe) && data.righe[0].startsWith('Calls: 5'), 'righe di testo per la CLI e la riga del piede');
  assert.ok(data.righe.some((riga) => riga.startsWith('Cache breaks: 2')), JSON.stringify(data.righe));
});
