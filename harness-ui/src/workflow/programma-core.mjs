/*
 * Flussi L1, passo 2 (16/12/2026): a program run is a store run of kind `programma`.
 *
 * A program has no approved Definition: its graph is the list of `agent()` calls it makes while it runs. So the run's Core is
 * synthesized from its own `run_created` fact (never written to disk, never read from `definitions/`), and each call adds
 * one node with `program_call_declared`. A graph run is untouched: none of this applies unless `run_created` says
 * `runKind: 'programma'`.
 *
 * Hermes versions its compaction records the same way: v1 records stay valid while later versions add kinds
 * (TALOS-RICERCHE/concorrenti/hermes-agent-2026-12-02/agent/compaction_events.py:27 and :33).
 */
import { createHash } from 'node:crypto';
import { canonicalHash } from './canonical-json.mjs';

export const PROGRAM_CORE_SCHEMA = 'talos.workflow-program-core.v1';
export const PROGRAM_RECORD_SCHEMA = 'talos.workflow-program-record.v1';
export const PROGRAM_RUN_KIND = 'programma';
export const PROGRAM_EVENT_TYPES = Object.freeze(['program_call_declared', 'program_call_retried', 'program_child_recorded', 'program_call_adopted']);

/** One attempt per node; a doubtful attempt is never run again on its own (a person or a proof decides). */
export const PROGRAM_CALL_POLICY = Object.freeze({ effectClass: 'reconcilable', retryMode: 'manual-on-uncertain', maxAttempts: 1, deadlineMs: null });

const PROGRAM_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;

function programError(message, code = 'WORKFLOW_PROGRAM_RUN_INVALID') {
  return Object.assign(new Error(message), { code });
}

/** RFC 9562 §6.5: a name-based id from SHA-256 lives in the UUIDv8 space. */
export function programWorkflowId(programId) {
  if (typeof programId !== 'string' || !PROGRAM_ID.test(programId)) throw programError('program id is invalid');
  const hex = createHash('sha256').update(`talos-program:${programId}`).digest('hex').slice(0, 32).split('');
  hex[12] = '8';
  hex[16] = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

export function programCore(programId) {
  if (typeof programId !== 'string' || !PROGRAM_ID.test(programId)) throw programError('program id is invalid');
  return { schema: PROGRAM_CORE_SCHEMA, programId, title: programId, engineCompatibility: { minEngineSchemaVersion: 1 }, nodes: [], edges: [] };
}

export function isProgramCore(definition) {
  return definition?.schema === PROGRAM_CORE_SCHEMA;
}

/** The Core the reducer starts from: always the empty one (calls are added by facts, so a replay rebuilds the same list). */
export function validateProgramCore(definition) {
  const keys = Object.keys(definition ?? {}).sort();
  const expected = ['edges', 'engineCompatibility', 'nodes', 'programId', 'schema', 'title'];
  if (keys.length !== expected.length || keys.some((key, i) => key !== expected[i])) throw programError('program Core has unexpected fields');
  if (canonicalHash(definition) !== canonicalHash(programCore(definition.programId))) throw programError('program Core must start empty');
  return definition;
}

export function isProgramRunCreated(event) {
  return event?.type === 'run_created' && event.payload?.runKind === PROGRAM_RUN_KIND;
}

/** The run record a graph run reads from `definition/record.json`, synthesized for a program run from its first fact. */
export function programRunRecord(created) {
  if (!isProgramRunCreated(created)) throw programError('not a program run');
  const core = programCore(created.payload.programId);
  return { schema: PROGRAM_RECORD_SCHEMA, workflowId: created.payload.workflowId, version: 1, definitionHash: canonicalHash(core), core };
}

export function programCallNode(nodeId, label) {
  return { id: nodeId, kind: 'agent', label: typeof label === 'string' && label ? label : nodeId, priority: 0, activityPolicy: { ...PROGRAM_CALL_POLICY } };
}
