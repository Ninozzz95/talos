/*
 * Registro owner riga 59 (D11-1254:3, D11-1350:15): «Consenti tutte» che funziona davvero, anche per gli agenti. La carta di un agente
 * arriva al padre da `domandaInAttesa` (la rotta `/pending`, letta anche dal telefono), che non portava `approvabileFuori`: la barra le
 * dava solo «Vedi». Ora la rotta lo porta, calcolato sull'oggetto vivo (`CARTA_SEMPRE` è un Symbol e nel JSON si perde), con la stessa
 * regola dell'evento `ApprovalRequested` (`approvabile-fuori.mjs`). Il nome dell'agente nella riga c'era già (`_chiChiede`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createSessionRegistry } from '../src/session-registry.mjs';

function sessioneInAttesa(azione) {
  let input = null;
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: process.cwd(), comandoProva: null, task: { id: 'task-59', consegna: 'prova' } }),
    caricaHooksFn: async () => ({ hooks: [] }),
    avviaSessioneFn: (i) => { input = i; i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
  });
  const { sessionId } = registro.avvia('task-59', { permessiScelto: 'On request' });
  const eventi = [];
  registro.iscriviti(sessionId, (e) => eventi.push(e));
  void input.chiediApprovazioneFn(azione);
  return { registro, sessionId, eventi };
}

test('59 ROSSA→VERDE — `/pending` porta `approvabileFuori` come l\'evento: vero per una scrittura semplice', async () => {
  const { registro, sessionId, eventi } = sessioneInAttesa({ tipo: 'scrivi', percorso: 'src/a.js' });
  await new Promise((r) => setImmediate(r));
  const evento = eventi.find((e) => e.type === 'ApprovalRequested');
  assert.equal(evento?.approvabileFuori, true, 'premessa: l\'evento la dice approvabile');
  const pendente = registro.domandaInAttesa(sessionId);
  assert.equal(pendente.tipo, 'approvazione');
  assert.equal(pendente.approvabileFuori, true);
  assert.equal(JSON.parse(JSON.stringify(pendente)).approvabileFuori, true, 'arriva nel JSON della rotta');
});

test('59 AL CONTRARIO — un indirizzo di rete o un dato tagliato restano fuori dalla somma anche da `/pending`', async () => {
  for (const azione of [{ tipo: 'web_fetch', url: 'https://example.com' }, { tipo: 'shell', comando: `echo ${'x'.repeat(400)}` }, { tipo: 'shell', comando: 'echo a\necho b' }]) {
    const { registro, sessionId, eventi } = sessioneInAttesa(azione);
    await new Promise((r) => setImmediate(r));
    const evento = eventi.find((e) => e.type === 'ApprovalRequested');
    const pendente = registro.domandaInAttesa(sessionId);
    assert.equal(pendente.approvabileFuori === true, evento?.approvabileFuori === true, `stessa regola dell'evento: ${azione.tipo}`);
    assert.notEqual(pendente.approvabileFuori, true, azione.tipo);
  }
});

test('59 PC — la carta della figlia prende `approvabileFuori` dalla risposta di `/pending`', () => {
  const app = readFileSync(new URL('../frontend/src/legacy/app.js', import.meta.url), 'utf8');
  assert.match(app, /carta\._approvabileFuori = pendente\.approvabileFuori === true/u);
});
