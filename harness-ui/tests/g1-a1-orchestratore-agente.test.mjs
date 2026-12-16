/*
 * ⭐ G1 A1-nucleo (13/12/2026) — l'orchestratore e l'agente scelto: il contratto v2 sulla figlia, l'agente nella scheda, la riga
 *   «TALOS ha passato il compito a <agente>, in cloud» al padre quando la figlia parte in cloud. Senza agente tutto resta v1.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { creaSubagentOrchestrator } from '../src/subagent-orchestrator.mjs';

function mondo({ reasoning = null } = {}) {
  const sessioni = new Map([['padre-1', { cartella: '/padre', profonditaDelega: 0, conclusa: false, padreId: null, modello: 'local:qwen3-4b', reasoning, permessi: null, permessiPerAttrezzo: null }]]);
  const avvii = [];
  const creati = [];
  let n = 0;
  const orch = creaSubagentOrchestrator({
    sessioni,
    cartellaEsisteFn: () => true,
    modelloPerLaFigliaFn: (padre) => ({ ok: true, modello: padre.modello }),
    avviaESeguiFn: (opzioni) => {
      avvii.push(opzioni);
      const id = `figlia-${++n}`;
      sessioni.set(id, { padreId: 'padre-1', conclusa: false, eventi: [], task: opzioni.task, modello: opzioni.modelloRichiesta });
      return { sessionId: id };
    },
    onFiglioCreatoFn: (dati) => creati.push(dati),
  });
  return { orch, avvii, creati };
}
const CLOUD = { id: 'chatgpt:gpt-5.5', tipo: 'cloud', etichetta: 'ChatGPT' };
const LOCALE = { id: 'ollama:qwen3', tipo: 'locale', etichetta: 'Ollama Local' };
const TALOS = { id: 'talos', tipo: 'talos', etichetta: 'TALOS' };

test('G1-O-01 — without agente the child gets the v1 contract and the creation notice is the old one', async () => {
  const { orch, avvii, creati } = mondo();
  const esito = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'fai', modalita: 'lettura' });
  assert.equal(esito.esito, 'avviato');
  assert.deepEqual(avvii[0].task.contrattoDelega, { schema: 'talos.delegation.v1', modalita: 'lettura' });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(creati, [{ parentId: 'padre-1', childId: 'figlia-1' }]);
  assert.equal(orch.snapshotFiglio('figlia-1').agente, undefined);
});

test('G1-CHAT — a cloud child: v2 contract with the agent; the creation notice carries data (agente, tipoAgente, the label for the chat line), never a chat sentence', async () => {
  const { orch, avvii, creati } = mondo();
  const esito = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'fai', modalita: 'modifica', modelloChiesto: CLOUD.id, agente: CLOUD });
  assert.equal(esito.esito, 'avviato');
  assert.equal(avvii[0].modelloRichiesta, 'chatgpt:gpt-5.5');
  assert.deepEqual(avvii[0].task.contrattoDelega, { schema: 'talos.delegation.v2', modalita: 'modifica', agente: 'chatgpt:gpt-5.5' });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(creati, [{ parentId: 'padre-1', childId: 'figlia-1', agente: 'chatgpt:gpt-5.5', tipoAgente: 'cloud', etichettaAgente: 'ChatGPT' }]);
  /* G1 A2a: data only, never a sentence in the notice */
  assert.equal(creati[0].rigaInChat, undefined);
  assert.equal(creati[0].testo, undefined);
  assert.deepEqual(orch.snapshotFiglio('figlia-1').agente, { id: 'chatgpt:gpt-5.5', tipo: 'cloud' });
})

test('G1-CHAT-b — a local agent or TALOS itself: no cloud line', async () => {
  const { orch, creati } = mondo();
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', modelloChiesto: LOCALE.id, agente: LOCALE });
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'b', modalita: 'modifica', agente: TALOS });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(creati, [
    { parentId: 'padre-1', childId: 'figlia-1', agente: 'ollama:qwen3', tipoAgente: 'locale' },
    { parentId: 'padre-1', childId: 'figlia-2', agente: 'talos', tipoAgente: 'talos' },
  ]);
  assert.deepEqual(orch.snapshotFiglio('figlia-2').agente, { id: 'talos', tipo: 'talos' });
});

test('G1-O-02 — effort, context and result shape: effort reaches the child, the other two go into its brief and the contract', async () => {
  const { orch, avvii } = mondo({ reasoning: { effort: 'low', summary: 'auto' } });
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'cerca il bug', modalita: 'lettura', agente: TALOS, sforzo: 'high', contesto: 'the parent saw X', formaRisultato: 'a bullet list', gruppo: 'g-1' });
  assert.deepEqual(avvii[0].reasoningRichiesto, { effort: 'high', summary: 'auto' });
  assert.deepEqual(avvii[0].task.contrattoDelega, { schema: 'talos.delegation.v2', modalita: 'lettura', agente: 'talos', gruppo: 'g-1', contesto: 'the parent saw X', forma_risultato: 'a bullet list', sforzo: 'high' });
  assert.equal(avvii[0].task.consegnaCorta, 'cerca il bug');
  assert.match(avvii[0].task.consegna, /^cerca il bug\n\nContext from the parent:\nthe parent saw X\n\nShape of the result:\na bullet list$/u);
});

test('G1-O-03 — a field the contract refuses: the child does not start (fail closed before the start)', async () => {
  const { orch, avvii } = mondo();
  const esito = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'x', modalita: 'modifica', sforzo: 'turbo' });
  assert.equal(esito.esito, 'rifiutato');
  assert.equal(esito.codice, 'DELEGATION_CONTRACT_INVALID');
  assert.deepEqual(avvii, []);
});
