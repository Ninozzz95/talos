/*
 * G1 flows L2, piece (e) part 2 (17/12/2026): workflow_output reads the final value of a program run.
 *   1. a root program run that ended well: the runId the root was given is the store run id, workflow_status and
 *      workflow_output accept it, and workflow_output(runId, "program-value") gives the WHOLE value (not the 600 characters
 *      of the root message);
 *   2. a value over the store's item limit: the run still ends succeeded, the stored value is cut with a clear mark;
 *   3. a run with no value (a program with no return, as an L1 run recorded before this piece): the run ends as before,
 *      workflow_output on "program-value" says there is no value instead of failing, a call node reads as before;
 *   4. the root message names workflow_output with the run id and "program-value" when the value was stored.
 * Scaffold from workflow-store-programma-lettori.test.mjs (fake children) and workflow-flussi-l2-esito.test.mjs (root queue).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { eseguiProgramma } from '../src/workflow/esegui-programma.mjs';
import { creaHostDelegato } from '../src/workflow/programma-host.mjs';
import { createWorkflowStore, listRunIds, readEvents, readRunState } from '../src/workflow/store.mjs';
import { readResultBytes } from '../src/workflow/result-store.mjs';
import { creaOnWorkflowFn } from '../src/workflow/per-il-modello.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WF = 'flusso-uscita';
const CAPS = { maxUsd: 1, estimateUsd: 0.01, settleGraceMs: 50 };
const LUNGO = 'L'.repeat(1500);
const CON_VALORE = "export const meta = { name: 'uscita', description: 'one call and a long value', maxAgents: 2 }\n"
  + `const r = await agent('a', { label: 'A' }); return '${LUNGO}' + r + 'FINE'`;
const GRANDE = "export const meta = { name: 'grande', description: 'a value over the item limit', maxAgents: 2 }\n"
  + "const r = await agent('a'); return 'G'.repeat(20000) + r";
const SENZA_VALORE = "export const meta = { name: 'vuoto', description: 'no return', maxAgents: 2 }\n"
  + "await agent('a')";

function figliFinti() {
  const conclusioni = new Map();
  let n = 0;
  return creaHostDelegato({
    delega: async (task) => {
      n += 1;
      const childId = `figlio-${task}-${n}`;
      conclusioni.set(childId, Promise.resolve({ esito: 'succeeded', testo: `R(${task})`, costUsd: 0.001 }));
      return { esito: 'avviato', childId, riassunto: 'started' };
    },
    cartella: 'C:/progetto',
    attendiConclusione: (childId) => conclusioni.get(childId) ?? new Promise(() => {}),
    esitoDelFiglio: async () => 'interrotto',
    fermaFiglio: async () => {},
  });
}

async function corsa(t, source, limiti = { maxItemBytes: 1_048_576, maxRunBytes: 8_388_608 }) {
  const root = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-uscita-'));
  const store = await createWorkflowStore({ workflowDataRoot: root, resultLimits: limiti });
  t.after(async () => { await store.close(); rimuoviCartellaDiProva(root); });
  const runId = randomUUID(); // what session-registry flussoDellaRadice gives the root
  const rootSessionId = randomUUID();
  const out = await eseguiProgramma({ source, workflowDataRoot: root, workflowId: WF, runId, host: figliFinti(), caps: CAPS,
    registro: true, store, rootSessionId });
  assert.equal(out.outcome, 'ok', JSON.stringify(out.error ?? out.diagnostics));
  const onWorkflowFn = creaOnWorkflowFn({ store, runtimeFn: () => null });
  return { root, store, runId, rootSessionId, out, onWorkflowFn };
}

test('FL2-E2-01 — the runId given to the root is the store run: workflow_status works and workflow_output gives the whole value', async (t) => {
  const { root, store, runId, rootSessionId, out, onWorkflowFn } = await corsa(t, CON_VALORE);
  assert.equal(out.risultato?.nodeId, 'program-value', JSON.stringify(out.diagnostics));
  assert.deepEqual(await listRunIds(store), [runId], 'the store run carries the id the root was given');
  const { state } = await readRunState(store, { runId });
  assert.equal(state.run.status, 'succeeded');
  // the run_succeeded event names the stored value as the final result, and that id leads to the whole value
  const fini = (await readEvents(store, { runId })).filter((evento) => evento.type === 'run_succeeded');
  assert.equal(fini.length, 1);
  assert.deepEqual(fini[0].payload.finalResultIds, [out.risultato.resultId]);
  const ref = state.resultRefs.get(fini[0].payload.finalResultIds[0]);
  assert.equal(ref?.nodeId, 'program-value');
  const finale = new TextDecoder().decode(await readResultBytes({ workflowDataRoot: root, sha256: ref.sha256, maxBytes: 1_048_576 }));
  assert.equal(finale.includes(`${LUNGO}R(a)FINE`), true, finale.slice(0, 300));
  const dettaglio = await onWorkflowFn('workflow_status', { runId }, { rootSessionId });
  assert.match(dettaglio, /succeeded/u);
  const letto = await onWorkflowFn('workflow_output', { runId, nodeId: 'program-value', limit: 5000 }, { rootSessionId });
  assert.ok(letto.includes(`${LUNGO}R(a)FINE`), letto.slice(0, 300));
  assert.equal(out.risultato?.nodeId, 'program-value');
  assert.equal(out.risultato?.troncato, false);
  // another session never reads it
  await assert.rejects(onWorkflowFn('workflow_output', { runId, nodeId: 'program-value' }, { rootSessionId: randomUUID() }),
    (error) => error?.code === 'WORKFLOW_RUN_NOT_FOUND');
});

test('FL2-E2-02 — a value over the item limit: the run still ends succeeded and the stored value is cut with a clear mark', async (t) => {
  const limiti = { maxItemBytes: 4096, maxRunBytes: 8_388_608 };
  const { root, store, runId, rootSessionId, out, onWorkflowFn } = await corsa(t, GRANDE, limiti);
  const { state } = await readRunState(store, { runId });
  assert.equal(state.run.status, 'succeeded', 'a value too big never leaves the run open');
  const refs = [...state.resultRefs.values()];
  assert.equal(refs.length, 1);
  assert.ok(refs[0].bytes <= limiti.maxItemBytes, `stored ${refs[0].bytes} bytes`);
  const bytes = await readResultBytes({ workflowDataRoot: root, sha256: refs[0].sha256, maxBytes: limiti.maxItemBytes });
  const testo = new TextDecoder().decode(bytes);
  assert.match(testo, /^G{100}/u);
  assert.match(testo, /truncated: the program value was 20004 bytes, over the store limit of 4096 bytes/u);
  assert.equal(out.risultato?.troncato, true);
  const letto = await onWorkflowFn('workflow_output', { runId, nodeId: 'program-value', offset: 3500, limit: 2000 }, { rootSessionId });
  assert.match(letto, /truncated/u);
});

test('FL2-E2-03 — a run with no value ends as before; workflow_output says there is no value; a call node reads as before', async (t) => {
  const { store, runId, rootSessionId, out, onWorkflowFn } = await corsa(t, SENZA_VALORE);
  const { state } = await readRunState(store, { runId });
  assert.equal(state.run.status, 'succeeded');
  assert.equal(state.resultRefs.size, 0, 'nothing stored without a value');
  const [fine] = (await readEvents(store, { runId })).filter((evento) => evento.type === 'run_succeeded');
  assert.deepEqual(fine?.payload.finalResultIds, [], 'no value, no final result');
  assert.equal(out.risultato ?? null, null);
  assert.match(await onWorkflowFn('workflow_status', { runId }, { rootSessionId }), /succeeded/u);
  const senza = await onWorkflowFn('workflow_output', { runId, nodeId: 'program-value' }, { rootSessionId });
  assert.match(senza, /no recorded value/u);
  const [chiamata] = [...state.nodes.keys()];
  const nodo = await onWorkflowFn('workflow_output', { runId, nodeId: chiamata }, { rootSessionId });
  assert.match(nodo, /has no recorded output/u);
});

test('FL2-E2-04 — the root message names workflow_output with the run id and "program-value" when the value was stored', { timeout: 30_000 }, async (t) => {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-uscita-reg-'));
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-flussi-l2-uscita-dati-'));
  const runs = [];
  const corse = [];
  const registry = createSessionRegistry({ cartellaStore,
    avviaSessioneFn(input) { runs.push(input); input.onEvento({ type: 'RunStarted', threadId: 't1', runId: 'r1' }); return new Promise(() => {}); },
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true,
    flussiDelProgramma: { workflowDataRoot, eseguiProgrammaFn: (argomenti) => new Promise((ok) => { corse.push({ argomenti, ok }); }) } });
  t.after(async () => {
    await registry.chiudi?.();
    try { await attendiScritture({ cartellaStore }); } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore);
    rimuoviCartellaDiProva(workflowDataRoot);
  });
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' });
  for (let i = 0; i < 300 && !runs[0]; i++) await new Promise((r) => setTimeout(r, 10));
  const risposta = await runs[0].onFlussoFn({ fase: 'avvio', programma: 'export const meta = { name: "x", description: "x", maxAgents: 1 }',
    argomenti: null, nome: 'Exit lot', toolCallId: 'c1', impronta: 'c'.repeat(64),
    stima: { fasi: ['uno'], agentiMin: 1, agentiMax: 1, costoStimato: { minUsd: 0.05, maxUsd: 0.1 } }, carta: 'persona' });
  assert.equal(risposta.ok, true);
  assert.equal(corse[0].argomenti.runId, risposta.runId, 'the program runs under the id the root was given');
  corse[0].ok({ outcome: 'ok', value: 'X'.repeat(900),
    risultato: { runId: risposta.runId, nodeId: 'program-value', resultId: 'program-value', bytes: 900, troncato: false } });
  const esiti = () => (registry.statoCoda(sessionId)?.voci ?? []).filter((m) => m.origine === 'workflow');
  for (let i = 0; i < 300 && esiti().length === 0; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(esiti().length, 1);
  const testo = esiti()[0].testo;
  // the message is JSON (testoDellEsitoWorkflow): the call is read as the model reads it, inside the JSON string
  assert.ok(testo.includes(JSON.stringify(`workflow_output(${JSON.stringify(risposta.runId)}, "program-value")`).slice(1, -1)), testo);
  assert.match(testo, /whole value/u);
});
