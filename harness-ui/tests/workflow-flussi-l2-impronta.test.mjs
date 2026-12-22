/*
 * G1 flows L2, piece d1 (17/12/2026): run_created may carry the program fingerprint (`impronta`, sha256 hex of the text,
 * flussi-prova.mjs improntaProgramma) and the dry-run estimate (`stima`). Both are optional: a run recorded before this
 * piece reads exactly as before (judge condition 5 of DECISIONE-GIUDICE-2026-12-17-L2-FLUSSI: «chi legge un run vecchio
 * senza questi campi non si rompe»). Malformed values are refused by the contract. Stores live in temporary folders only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { validateWorkflowEvent } from '../src/workflow/contract.mjs';
import { createRun, createWorkflowStore, listRunSummariesForSession, readEvents } from '../src/workflow/store.mjs';
import { improntaProgramma } from '../src/workflow/flussi-prova.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/workflow/corsa-grafo-16-12/', import.meta.url));
const attese = JSON.parse(readFileSync(join(FIXTURE, 'attese.json'), 'utf8'));
const vecchioCreato = attese.events[0];
const IMPRONTA = improntaProgramma('export default async function main(talos) { await talos.agent({ prompt: "x" }); }');
const STIMA = Object.freeze({ fasi: ['Read', 'Write'], agentiMin: 1, agentiMax: 4, costoStimato: { minUsd: 0.05, maxUsd: 0.2 } });

function nuovoCreato(extra) {
  const runId = randomUUID();
  return {
    ...structuredClone(vecchioCreato), runId, correlationId: runId, eventId: randomUUID(), commandId: randomUUID(),
    at: new Date().toISOString(), payload: { ...structuredClone(vecchioCreato.payload), ...extra },
  };
}

async function apriCopia(t) {
  const root = mkdtempSync(join(tmpdir(), 'talos-fl2-d1-'));
  cpSync(join(FIXTURE, 'archivio'), root, { recursive: true });
  const store = await createWorkflowStore({ workflowDataRoot: root, workspaceRoots: [], resultLimits: { maxItemBytes: 1_048_576, maxRunBytes: 8_388_608 } });
  // one hook, store closed BEFORE its folder goes (the owner file is written on close)
  t.after(async () => { if (store.state !== 'closed') await store.close(); await rimuoviCartellaDiProva(root); });
  assert.equal(store.state, 'ready', JSON.stringify(store.diagnostics));
  return store;
}

test('FL2-D1-01: run_created with impronta and stima is validated, stored, and read back equal', async (t) => {
  assert.match(IMPRONTA, /^[0-9a-f]{64}$/u);
  const store = await apriCopia(t);
  const event = nuovoCreato({ impronta: IMPRONTA, stima: structuredClone(STIMA) });
  assert.doesNotThrow(() => validateWorkflowEvent(event));
  await createRun(store, { event });
  const [letto] = await readEvents(store, { runId: event.runId });
  assert.equal(letto.payload.impronta, IMPRONTA);
  assert.deepEqual(letto.payload.stima, STIMA);
  const riassunti = await listRunSummariesForSession(store, { rootSessionId: vecchioCreato.payload.rootSessionId });
  const nuovo = riassunti.find((voce) => voce.runId === event.runId);
  assert.ok(nuovo, 'the new run is listed');
  assert.equal(nuovo.impronta, IMPRONTA);
  assert.deepEqual(nuovo.stima, STIMA);
  const vecchio = riassunti.find((voce) => voce.runId === attese.runId);
  assert.equal(JSON.stringify(vecchio), JSON.stringify(attese.summaries.find((voce) => voce.runId === attese.runId)),
    'the old run summary is byte-identical, with no impronta or stima key');
});

test('FL2-D1-02: an old run_created without the two fields validates and reads as before', async (t) => {
  assert.doesNotThrow(() => validateWorkflowEvent(structuredClone(vecchioCreato)));
  const store = await apriCopia(t);
  const event = nuovoCreato({});
  await createRun(store, { event });
  const [letto] = await readEvents(store, { runId: event.runId });
  assert.equal(Object.hasOwn(letto.payload, 'impronta'), false);
  assert.equal(Object.hasOwn(letto.payload, 'stima'), false);
  const nuovo = (await listRunSummariesForSession(store, { rootSessionId: vecchioCreato.payload.rootSessionId }))
    .find((voce) => voce.runId === event.runId);
  assert.equal(nuovo.impronta ?? null, null);
  assert.equal(nuovo.stima ?? null, null);
  assert.equal(Object.hasOwn(nuovo, 'impronta'), false, 'an old-shape run adds no key to the summary');
});

test('FL2-D1-03: malformed impronta or stima are refused by the contract', () => {
  const cattivi = [
    { impronta: 'z'.repeat(64) },
    { impronta: `sha256:${IMPRONTA}` },
    { impronta: IMPRONTA.slice(1) },
    { impronta: IMPRONTA.toUpperCase() },
    { impronta: null },
    { stima: { ...STIMA, agentiMax: -1 } },
    { stima: { ...STIMA, agentiMin: 5, agentiMax: 4 } },
    { stima: { ...STIMA, estranea: 1 } },
    { stima: { ...STIMA, costoStimato: { minUsd: 0.05, maxUsd: 0.2, altro: 1 } } },
    { stima: { ...STIMA, costoStimato: { minUsd: 0.3, maxUsd: 0.2 } } },
    { stima: { ...STIMA, costoStimato: { minUsd: -0.1, maxUsd: 0.2 } } },
    { stima: { ...STIMA, fasi: ['Read', 7] } },
    { stima: { fasi: [], agentiMin: 0, agentiMax: 0 } },
    { stima: null },
  ];
  for (const extra of cattivi) {
    assert.throws(() => validateWorkflowEvent(nuovoCreato(extra)), (error) => error?.code === 'WORKFLOW_EVENT_INVALID',
      `refused: ${JSON.stringify(extra)}`);
  }
  assert.doesNotThrow(() => validateWorkflowEvent(nuovoCreato({ impronta: IMPRONTA })), 'impronta alone is accepted');
  assert.doesNotThrow(() => validateWorkflowEvent(nuovoCreato({ stima: { fasi: [], agentiMin: 0, agentiMax: 0, costoStimato: { minUsd: 0, maxUsd: 0 } } })),
    'an empty estimate is accepted');
});
