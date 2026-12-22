/*
 * G1 flows, L1 step 2, condition 1 of the judge (16/12/2026): a GRAPH run recorded by the store BEFORE program runs entered
 * it reads the same, byte for byte. The fixture is a real run made on 16/12 with the store of that day (implement + test
 * through the orchestrator, then run_succeeded): its files are copied, the store opens them, and what it reads must be
 * exactly what that store read, while no byte of the run's files changes.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  createWorkflowStore, listRunIds, listRunSummariesForSession, readEvents, readRunHistory, readRunState,
} from '../src/workflow/store.mjs';
import { workflowStateHash, workflowStateProjection } from '../src/workflow/run.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/workflow/corsa-grafo-16-12/', import.meta.url));
const attese = JSON.parse(readFileSync(join(FIXTURE, 'attese.json'), 'utf8'));

function impronte(dir) {
  const out = {};
  const visita = (d) => {
    for (const nome of readdirSync(d)) {
      const p = join(d, nome);
      if (statSync(p).isDirectory()) visita(p);
      else out[relative(dir, p).replaceAll('\\', '/')] = createHash('sha256').update(readFileSync(p)).digest('hex');
    }
  };
  visita(dir);
  return out;
}

test('L1P2-C1: a graph run recorded before step 2 reads byte-identical, and opening the store changes none of its bytes', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'talos-l1p2-c1-'));
  t.after(() => rimuoviCartellaDiProva(root));
  cpSync(join(FIXTURE, 'archivio'), root, { recursive: true });
  const runDir = join(root, 'runs', attese.runId);
  const prima = impronte(runDir);
  assert.ok(Object.keys(prima).length >= 2, 'the fixture holds the Definition and the journal of the run');
  const store = await createWorkflowStore({ workflowDataRoot: root, workspaceRoots: [], resultLimits: { maxItemBytes: 1_048_576, maxRunBytes: 8_388_608 } });
  t.after(async () => { if (store.state !== 'closed') await store.close(); });
  assert.equal(store.state, 'ready', JSON.stringify(store.diagnostics));
  assert.deepEqual(await listRunIds(store), [attese.runId]);
  const { state, events } = await readRunState(store, { runId: attese.runId });
  assert.equal(JSON.stringify(events), JSON.stringify(attese.events), 'the events read are the same, byte for byte');
  assert.equal(JSON.stringify(await readEvents(store, { runId: attese.runId })), JSON.stringify(attese.events));
  assert.equal(workflowStateHash(state), attese.stateHash);
  assert.equal(JSON.stringify(workflowStateProjection(state)), JSON.stringify(attese.projection));
  assert.equal(JSON.stringify(await readRunHistory(store, { runId: attese.runId })), JSON.stringify(attese.history));
  assert.equal(JSON.stringify(await listRunSummariesForSession(store, { rootSessionId: attese.events[0].payload.rootSessionId })),
    JSON.stringify(attese.summaries));
  await store.close();
  assert.deepEqual(impronte(runDir), prima, 'opening and reading the store changed no byte of the run');
});
