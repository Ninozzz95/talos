/*
 * 16/12/2026 — G1 flows, lot L1: the durable record of a run of kind «programma».
 *
 * Every agent() call of a program becomes an `agent-session` Activity of this run, driven by the EXISTING activity runner
 * (activity-runner.mjs: scheduled + started written together, recover after a restart, reconcile of a cut call). The run is
 * not an approved Definition of the graph store: its nodes are DECLARED as the program calls agent() (one node per call key,
 * a new node for the same key only when the last one ended without a value), so the graph store stays untouched and L2 can
 * show the same facts as a view. The journal key of the call (sha256:...) is the Activity's idempotency key.
 *
 * File: <root>/programmi/<workflowId>/registro-<sha256(runId)>.jsonl, one fact per line, appended one at a time and synced
 * to disk before the state changes.
 *
 * Review cures of 16/12 (giro 3, passo 1):
 *   1. A crash can cut the last line. The opener cuts the file back to its last whole line (or ends a whole last line that only
 *      lacks its newline) BEFORE appending, and a failed append is cut back too: a new fact never glues to a broken piece. The
 *      reader skips a broken line and keeps every valid line after it; a broken line that is not the cut tail is written down
 *      as `program_record_line_skipped` (once per line), a dropped tail as `program_record_tail_dropped`: never silent.
 *   2. One opener at a time: an exclusive lock file (created with 'wx', holding pid, time and a token) lives as long as the
 *      opening; a second opener gets WORKFLOW_PROGRAM_RUN_BUSY. The lock of a dead process is taken over under a guard file,
 *      so two takers never both win (Hermes agent/idle_schedule.py claim_run/_unlink_guard). Released by chiudi().
 *   3. A cut call whose child ended WELL is closed as proved_completed with the child's answer (0 repeated calls); it runs
 *      again only when the child ended WITHOUT a value (interrupted, failed); any other answer keeps it refused as uncertain.
 *   4. The adapter's cancel stops the child through the host (`fermaFiglio`).
 *   5. A child started whose id could not be written leaves the attempt UNCERTAIN with the child named, never failed.
 *   6. workflowId and workflowDataRoot are checked here with the rule of giornale-chiave.mjs.
 * Reading, appending and the lock sit behind a small store interface (apri/aggiungi/leggi/chiudi, `depositoSuFile`), so
 * step 2 can put the activities in the workflow store without rewriting the node choice or the adapter.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, realpath, stat, truncate, unlink, utimes } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import { leggiImpronte, leggiImpronteProc } from '../impronta-processo.mjs';
import { createActivityRunner } from './activity-runner.mjs';
import { canonicalHash } from './canonical-json.mjs';
import { PROGRAM_RUN_KIND, isProgramRunCreated, programRunRecord, programWorkflowId } from './programma-core.mjs';
import { WorkflowProgramError } from './recinto.mjs';
import { passoFinito } from './stati-finali.mjs';
import { apriArchivioInSolaLettura, appendEvent, createProgramRun, findProgramRun, readEvents, readRunState } from './store.mjs';
import { putResultBytes } from './result-store.mjs';

/** G1 flows L2 (e) part 2: the node id under which a program run keeps its final value (workflow_output reads it there). */
export const NODO_DEL_VALORE = 'program-value';
/** The ids session-registry draws for a root program run (randomUUID): only such an id becomes the store run id too. */
const UUID_DELLA_RADICE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

const POLICY = Object.freeze({ effectClass: 'reconcilable', retryMode: 'manual-on-uncertain', maxAttempts: 1, deadlineMs: null });
const TERMINALI_SENZA_VALORE = new Set(['succeeded', 'failed', 'cancelled']);
// The same rule as giornale-chiave.mjs WORKFLOW_ID: lowercase, never a Windows device name, never a trailing dot.
const WORKFLOW_ID = /^(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[a-z0-9][a-z0-9._-]{0,127}(?<!\.)$/u;
/** What esitoDelFiglio answers for a child that ended with its answer, and for one that ended without a value. */
const FINITO_BENE = new Set(['succeeded', 'completato']);
const FINITO_SENZA_VALORE = new Set(['interrotto', 'interrupted', 'fallito', 'failed', 'annullato', 'cancelled']);
const PREFISSO_FIGLIO = 'talos-child:';
/** A lock file with no readable owner is being written right now; it counts as abandoned only after this long. */
const BLOCCO_ILLEGGIBILE_MS = 10_000;
/**
 * Cure R5: a pid can be recycled, so «the pid is alive» does not prove the holder is. The holder touches its lock every
 * BLOCCO_BATTITO_MS (an unref'd timer: it never keeps the process up); a lock held by another live pid that has not been
 * touched for BLOCCO_FERMO_MS (twelve beats missed) belongs to a process that is gone, and the pid is someone else's.
 * Cure B1 of the lot verification (17/12): an old beat alone never takes a lock (a live holder can miss its beats: a
 * suspended machine, a loaded one, a clock jump). Under an old beat the pid's start is read, as Hermes does
 * (agent/idle_schedule.py _owner_alive): the start written in the lock (Linux, Android: /proc, free) must match; on
 * Windows the creation time must not be later than the lock (the holder was alive when it wrote it, a process born
 * after that reuses its pid). A start that cannot be read keeps the lock: the run says busy, never two writers.
 */
const BLOCCO_BATTITO_MS = 5_000;
const BLOCCO_FERMO_MS = 60_000;

const errore = (code, message) => new WorkflowProgramError(code, message);

function percorsoDelRegistro({ workflowDataRoot, workflowId, runId }) {
  if (typeof workflowDataRoot !== 'string' || !isAbsolute(workflowDataRoot)) throw errore('WORKFLOW_PROGRAM_RECORD_INVALID', 'workflowDataRoot must be an absolute path');
  if (typeof workflowId !== 'string' || !WORKFLOW_ID.test(workflowId)) {
    throw errore('WORKFLOW_PROGRAM_RECORD_INVALID', 'workflowId must be 1-128 lowercase letters, digits, dot, dash or underscore, not ending with a dot, and not a Windows device name');
  }
  if (typeof runId !== 'string' || runId.length === 0) throw errore('WORKFLOW_PROGRAM_RECORD_INVALID', 'a run id is required for the program record');
  const nome = createHash('sha256').update(runId).digest('hex').slice(0, 40);
  return join(workflowDataRoot, 'programmi', workflowId, `registro-${nome}.jsonl`);
}

function nuovoStato() {
  return { kind: null, registroId: null, nodes: new Map(), definitionNodes: [], declared: [], activities: new Map(), events: [], righeSegnalate: new Set() };
}

/** The reducer: program facts declare nodes, runner facts move nodes and activities (the same transitions as the runner's tests). */
function riduci(stato, fact) {
  stato.events.push(fact);
  if (fact.type === 'program_run_opened') {
    stato.kind = fact.payload.kind;
    stato.registroId = fact.payload.registroId;
    return;
  }
  // passo 2: a store run names itself in run_created; the store run id is the record id
  if (fact.type === 'run_created') {
    stato.kind = fact.payload.runKind ?? null;
    stato.registroId = fact.runId;
    return;
  }
  if (fact.type === 'program_record_line_skipped') {
    stato.righeSegnalate.add(fact.payload.line);
    return;
  }
  if (fact.type === 'program_call_declared') {
    const { key, label, phase, index } = fact.payload;
    stato.declared.push({ nodeId: fact.nodeId, key, label, phase, index });
    stato.definitionNodes.push({ id: fact.nodeId, kind: 'agent', label: label ?? fact.nodeId, activityPolicy: POLICY });
    stato.nodes.set(fact.nodeId, { nodeId: fact.nodeId, state: 'ready', attempt: 0, leaseEpoch: 0, activeLeaseId: null, activeActivityExecutionId: null, resultRefIds: [] });
    return;
  }
  const node = stato.nodes.get(fact.nodeId);
  const activity = stato.activities.get(fact.activityExecutionId);
  // a fact whose node or attempt sat on a skipped line has nothing to move
  if (!node || (fact.type !== 'activity_scheduled' && fact.type.startsWith('activity_') && !activity)) return;
  if (fact.type === 'activity_scheduled') {
    stato.activities.set(fact.activityExecutionId, {
      activityExecutionId: fact.activityExecutionId, nodeId: fact.nodeId, attempt: fact.attempt, leaseId: fact.leaseId,
      leaseEpoch: fact.leaseEpoch, state: 'scheduled', activityKind: fact.payload.activityKind,
      effectClass: fact.payload.effectClass, retryMode: fact.payload.retryMode, idempotencyKey: fact.payload.idempotencyKey, childId: null,
      reconcileOutcome: null,
    });
    Object.assign(node, { state: 'leased', attempt: fact.attempt, leaseEpoch: fact.leaseEpoch, activeLeaseId: fact.leaseId, activeActivityExecutionId: fact.activityExecutionId });
  } else if (fact.type === 'activity_started') {
    activity.state = 'started';
    node.state = 'running';
  } else if (fact.type === 'agent_session_created' || fact.type === 'program_child_recorded') {
    if (activity) activity.childId = fact.payload.sessionId;
  } else if (fact.type === 'activity_completed') activity.state = 'completed';
  else if (fact.type === 'activity_failed') activity.state = 'failed';
  else if (fact.type === 'activity_uncertain') {
    activity.state = 'uncertain';
    node.state = 'uncertain';
    // cure 5: a child that started but could not be written is named by the uncertain fact itself
    const ricevuta = fact.payload?.observedReceiptRef;
    if (!activity.childId && typeof ricevuta === 'string' && ricevuta.startsWith(PREFISSO_FIGLIO)) activity.childId = ricevuta.slice(PREFISSO_FIGLIO.length);
  } else if (fact.type === 'activity_reconciled') {
    const ignoto = fact.payload.outcome === 'still_unknown';
    activity.state = ignoto ? 'uncertain' : 'reconciled';
    activity.reconcileOutcome = fact.payload.outcome;
    node.state = ignoto ? 'uncertain' : 'reconciling';
  } else if (fact.type === 'program_call_adopted') {
    node.state = 'succeeded';
    node.activeLeaseId = null;
    node.activeActivityExecutionId = null;
  } else if (fact.type === 'node_succeeded' || fact.type === 'node_failed' || fact.type === 'node_cancelled') {
    node.state = fact.type.slice(5);
    if (fact.type === 'node_succeeded') node.resultRefIds = [...fact.payload.resultIds];
    node.activeLeaseId = null;
    node.activeActivityExecutionId = null;
  }
}

const eOggetto = (valore) => valore !== null && typeof valore === 'object' && !Array.isArray(valore);
/** Facts whose payload riduci() reads: without an object payload they cannot be applied. */
const PAYLOAD_LETTO = new Set(['program_run_opened', 'run_created', 'program_record_line_skipped', 'program_call_declared',
  'activity_scheduled', 'agent_session_created', 'program_child_recorded', 'activity_reconciled', 'node_succeeded']);

/** The shape riduci() needs: an object with a type, an object payload when it has one or reads one, result ids as a list. */
function eUnFatto(valore) {
  if (!eOggetto(valore) || typeof valore.type !== 'string' || valore.type.length === 0) return false;
  if (valore.payload !== undefined && !eOggetto(valore.payload)) return false;
  if (PAYLOAD_LETTO.has(valore.type) && !eOggetto(valore.payload)) return false;
  return valore.type !== 'node_succeeded' || Array.isArray(valore.payload.resultIds);
}

/**
 * Splits the record into facts. A line that does not parse is skipped and the lines after it are kept: the last line
 * without its newline is a cut tail (`coda`, its bytes), any other one is a broken line (`rotte`, 1-based line numbers).
 */
function analizza(testo) {
  const righe = testo.split('\n'); // only \n: U+2028 inside a JSON string is not a line end
  const finisceACapo = testo.endsWith('\n');
  const fatti = [];
  const rotte = [];
  let coda = 0;
  righe.forEach((riga, i) => {
    if (!riga.trim()) return;
    try {
      const fatto = JSON.parse(riga);
      // cure R3: a line that parses but is not a fact (null, a number, a fact with no payload to read) is a broken line too
      if (eUnFatto(fatto)) fatti.push(fatto); else rotte.push(i + 1);
    } catch {
      if (i === righe.length - 1 && !finisceACapo) coda = Buffer.byteLength(riga, 'utf8');
      else rotte.push(i + 1);
    }
  });
  return { fatti, rotte, coda };
}

/**
 * Cure R4: the folder of a run's record is used only if it is truly root/programmi/<workflowId>. Each step under the data
 * root must resolve to itself, so a junction or a link in place of «programmi» or of the workflow folder is refused before
 * anything is created, read or written through it (the store refuses a link that leaves its root, store.mjs
 * ensureContainedDirectory; here the folder is ours alone, so any link is refused). `crea` makes the missing steps one at
 * a time; without it a missing step answers false (no record yet).
 */
async function cartellaSicura(workflowDataRoot, file, { crea }) {
  let radice;
  try { radice = await realpath(workflowDataRoot); } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    if (!crea) return false;
    await mkdir(workflowDataRoot, { recursive: true });
    radice = await realpath(workflowDataRoot);
  }
  let cursore = radice;
  for (const pezzo of relative(workflowDataRoot, dirname(file)).split(sep)) {
    cursore = join(cursore, pezzo);
    let vero;
    try { vero = await realpath(cursore); } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      if (!crea) return false;
      try { await mkdir(cursore); } catch (errore2) { if (errore2?.code !== 'EEXIST') throw errore2; }
      vero = await realpath(cursore);
    }
    if (vero !== cursore) throw errore('WORKFLOW_PROGRAM_RECORD_UNSAFE', 'the folder of the program record is a link or a junction: refused, never followed');
  }
  return true;
}

async function leggiTesto(path) {
  try { return await readFile(path, 'utf8'); } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function proprietarioDi(testo) {
  try {
    const p = JSON.parse(testo);
    return p && typeof p === 'object' && Number.isSafeInteger(p.pid) && typeof p.token === 'string' ? p : null;
  } catch { return null; }
}

/** Tokens of the locks (and guards) this process holds: a lock with our pid but a token not here is a dead process's. */
const tenutiQui = new Set();

function vivo(proprietario) {
  if (proprietario.pid === process.pid) return tenutiQui.has(proprietario.token);
  if (proprietario.pid <= 0) return false;
  // signal 0 only tests that the process exists (also on Windows, where Node checks it without killing); EPERM = it exists
  try { process.kill(proprietario.pid, 0); return true; } catch (error) { return error?.code === 'EPERM'; }
}

/** This process's start as /proc gives it (two small reads), written in its locks; null where it costs a process (Windows). */
function avvioDiQuesto() {
  if (process.platform !== 'linux' && process.platform !== 'android') return null;
  try { return leggiImpronteProc([process.pid]).get(process.pid)?.impronta ?? null; } catch { return null; }
}

const FILETIME_EPOCA_MS = 11_644_473_600_000; // from 1601-01-01 to 1970-01-01

/** Whether a live pid is still the process that wrote the lock: true, false (its pid was reused), null (cannot tell). */
async function stessoProcesso(proprietario) {
  let impronta = null;
  try { impronta = (await leggiImpronte([proprietario.pid])).get(proprietario.pid)?.impronta ?? null; } catch { impronta = null; }
  if (typeof impronta !== 'string') return null;
  if (typeof proprietario.avvio === 'string') return impronta === proprietario.avvio;
  const creato = /^win:(\d+)$/u.exec(impronta);
  const scritto = Date.parse(proprietario.ora);
  if (!creato || !Number.isFinite(scritto)) return null;
  return Number(BigInt(creato[1]) / 10_000n) - FILETIME_EPOCA_MS <= scritto;
}

async function abbandonato(path, testo) {
  const proprietario = proprietarioDi(testo);
  let etaMs;
  try { etaMs = Date.now() - (await stat(path)).mtimeMs; } catch { return true; }
  // a lock with no readable owner is being written, or was broken by a crash: only its age tells
  if (!proprietario) return etaMs > BLOCCO_ILLEGGIBILE_MS;
  if (!vivo(proprietario)) return true;
  // our own pid is told by the token; another live pid keeps its lock while it beats, and after that while it is the same
  if (proprietario.pid === process.pid || etaMs <= BLOCCO_FERMO_MS) return false;
  return (await stessoProcesso(proprietario)) === false;
}

async function crea(path) {
  const avvio = avvioDiQuesto();
  const proprietario = { pid: process.pid, ora: new Date().toISOString(), token: randomUUID(), ...(avvio ? { avvio } : {}) };
  const handle = await open(path, 'wx');
  tenutiQui.add(proprietario.token);
  try {
    await handle.writeFile(JSON.stringify(proprietario), 'utf8');
    await handle.sync();
  } finally { await handle.close(); }
  const battito = setInterval(() => { const ora = new Date(); utimes(path, ora, ora).catch(() => {}); }, BLOCCO_BATTITO_MS);
  battito.unref();
  Object.defineProperty(proprietario, 'battito', { value: battito }); // not enumerable: never written in the lock
  return proprietario;
}

async function lascia(path, proprietario) {
  try {
    if (proprietarioDi((await leggiTesto(path)) ?? '')?.token === proprietario.token) await unlink(path);
  } catch { /* a lock that cannot be removed is a dead process's lock for the next opener */ } finally {
    clearInterval(proprietario.battito);
    tenutiQui.delete(proprietario.token);
  }
}

const occupato = () => errore('WORKFLOW_PROGRAM_RUN_BUSY', 'this program run is already open (another resume of the same run is in progress); it was not opened twice');

async function prendiBlocco(path) {
  for (let giro = 0; giro < 3; giro += 1) {
    try { return await crea(path); } catch (error) { if (error?.code !== 'EEXIST') throw error; }
    const testo = await leggiTesto(path);
    if (testo === null) continue; // released meanwhile
    if (!(await abbandonato(path, testo))) throw occupato();
    const guardia = `${path}.guardia`;
    let mia;
    try { mia = await crea(guardia); } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const altra = await leggiTesto(guardia);
      if (altra !== null && !(await abbandonato(guardia, altra))) throw occupato();
      await unlink(guardia).catch(() => {});
      continue;
    }
    try {
      // under the guard: remove only the abandoned lock we judged, never one another opener took meanwhile
      if ((await leggiTesto(path)) === testo) await unlink(path).catch((error) => { if (error?.code !== 'ENOENT') throw error; });
    } finally { await lascia(guardia, mia); }
  }
  throw occupato();
}

/** The store of one program run's record on disk: apri (lock + repair), aggiungi, leggi (read-only), chiudi (unlock). */
export function depositoSuFile(where) {
  const file = percorsoDelRegistro(where);
  const fileBlocco = file.replace(/\.jsonl$/u, '.blocco');
  let proprietario = null;
  let lunghezza = 0;
  let guasto = null;
  const deposito = {
    async leggi() {
      if (!(await cartellaSicura(where.workflowDataRoot, file, { crea: false }))) return null;
      const testo = await leggiTesto(file);
      return testo === null ? null : analizza(testo);
    },
    async apri() {
      await cartellaSicura(where.workflowDataRoot, file, { crea: true });
      proprietario = await prendiBlocco(fileBlocco);
      try {
        let byte;
        try { byte = await readFile(file); } catch (error) {
          if (error?.code !== 'ENOENT') throw error;
          byte = Buffer.alloc(0);
        }
        let codaTolta = 0;
        if (byte.length > 0 && byte[byte.length - 1] !== 0x0a) {
          const inizio = byte.lastIndexOf(0x0a) + 1;
          if (analizza(byte.subarray(inizio).toString('utf8')).coda === 0) {
            // a whole last fact that only lacks its newline: end it, so the next fact starts on its own line
            const handle = await open(file, 'a');
            try { await handle.appendFile('\n', 'utf8'); await handle.datasync(); } finally { await handle.close(); }
            byte = Buffer.concat([byte, Buffer.from('\n')]);
          } else {
            await truncate(file, inizio);
            codaTolta = byte.length - inizio;
            byte = byte.subarray(0, inizio);
          }
        }
        lunghezza = byte.length;
        return { ...analizza(byte.toString('utf8')), codaTolta };
      } catch (error) {
        await deposito.chiudi();
        throw error;
      }
    },
    async aggiungi(fact) {
      if (!proprietario) throw errore('WORKFLOW_PROGRAM_RECORD_CLOSED', 'the program record is closed');
      if (guasto) throw guasto;
      // a record whose lock is no longer ours has another writer now: never write a line beside it
      // (a lock that cannot be read right now, e.g. EBUSY from a scanner on Windows, is not a proof: the write goes on)
      const bloccoOra = await leggiTesto(fileBlocco).catch(() => undefined);
      if (bloccoOra !== undefined && proprietarioDi(bloccoOra ?? '')?.token !== proprietario.token) {
        guasto = errore('WORKFLOW_PROGRAM_LOCK_LOST', 'the lock of this program run is no longer held by this run; nothing more is written');
        throw guasto;
      }
      const riga = Buffer.from(`${JSON.stringify(fact)}\n`, 'utf8');
      try {
        const handle = await open(file, 'a');
        try {
          await handle.appendFile(riga);
          await handle.datasync();
        } finally { await handle.close(); }
      } catch (error) {
        // never leave a piece the next fact would glue to: back to the last whole line, or no more writes
        try { await truncate(file, lunghezza); } catch {
          guasto = errore('WORKFLOW_PROGRAM_RECORD_DAMAGED', 'a write to the program record failed and could not be undone');
        }
        throw error;
      }
      lunghezza += riga.length;
    },
    async chiudi() {
      if (!proprietario) return;
      const mio = proprietario;
      proprietario = null;
      await lascia(fileBlocco, mio);
    },
  };
  return deposito;
}

/** The production limits of server.mjs, for a store opened here (read-only view, or a run with no store passed). */
export const LIMITI_DEL_SERVER = Object.freeze({ maxItemBytes: 1_048_576, maxRunBytes: 67_108_864 });

/** The run_created of a program run: no approved Definition, its core is the fixed empty one of programma-core.mjs. */
// G1 flows L2 d3 (17/12/2026): `impronta` and `stima` (contract.mjs validateRunEstimate) only when given: old runs unchanged
function runCreatedDelProgramma({ workflowId, runId, rootSessionId, impronta, stima, storeRunId = randomUUID() }) {
  const record = programRunRecord({ type: 'run_created', payload: { workflowId: programWorkflowId(workflowId), runKind: PROGRAM_RUN_KIND, programId: workflowId } });
  return {
    schema: 'talos.workflow-event.v1', eventSchemaVersion: 1, engineSchemaVersion: 1, eventId: randomUUID(), runId: storeRunId,
    seq: 1, at: new Date().toISOString(), type: 'run_created', nodeId: null,
    commandId: randomUUID(), commandType: 'start-run', commandPayloadHash: canonicalHash({ programId: workflowId, programRunId: runId }),
    causationId: null, correlationId: storeRunId, graphVersion: 1,
    activityExecutionId: null, attempt: null, leaseId: null, leaseEpoch: null,
    payload: {
      workflowId: record.workflowId, definitionVersion: record.version, definitionHash: record.definitionHash, rootSessionId,
      workspaceBaselineId: null, workspaceBaselineHash: null, runKind: PROGRAM_RUN_KIND, programId: workflowId, programRunId: runId,
      ...(impronta !== undefined ? { impronta } : {}), ...(stima !== undefined ? { stima } : {}),
    },
  };
}

/** The same envelope the orchestrator writes (workflow-orchestrator.mjs appendInQueue), for a fact of the program record. */
/** Facts the store deposit writes on its own (creation, start, recovery resume): never counted as carried from step 1. */
const FATTI_DELLO_STORE = new Set(['run_created', 'run_started', 'run_resumed']);
/** Facts that described the step-1 FILE itself (its opening, a cut tail, a broken line): the file keeps them, the run does not. */
const FATTI_DEL_FILE = new Set(['run_created', 'run_started', 'program_run_opened', 'program_record_tail_dropped', 'program_record_line_skipped']);

/** One step-1 fact as the store run writes it today: the adoption of a child answer became its own program event. */
function fattoDelPasso1(fatto) {
  if (FATTI_DEL_FILE.has(fatto.type)) return [];
  if (fatto.type === 'node_succeeded' && typeof fatto.payload?.adoptedChildId === 'string') {
    return [{ type: 'program_call_adopted', nodeId: fatto.nodeId, payload: { childId: fatto.payload.adoptedChildId } }];
  }
  return [fatto];
}

function busta(storeRunId, seq, fact) {
  const attivita = fact.activityExecutionId !== undefined;
  return {
    schema: 'talos.workflow-event.v1', eventSchemaVersion: 1, engineSchemaVersion: 1, eventId: randomUUID(), runId: storeRunId,
    seq, at: new Date().toISOString(), type: fact.type, nodeId: fact.nodeId ?? null,
    commandId: null, commandType: null, commandPayloadHash: null, causationId: null, correlationId: storeRunId, graphVersion: 1,
    activityExecutionId: attivita ? fact.activityExecutionId : null, attempt: attivita ? fact.attempt : null,
    leaseId: attivita ? fact.leaseId : null, leaseEpoch: attivita ? fact.leaseEpoch : null,
    payload: structuredClone(fact.payload ?? {}),
  };
}

/**
 * Flussi L1 passo 2: the record IS a run of the workflow store, of kind «programma» (programma-core.mjs), with no approved
 * Definition: every fact goes through the store's hash chain, its reducer and its caches, so every reader of the store sees
 * the program run. The runner's agent_session_created becomes program_child_recorded (the graph's own fact keeps its shape).
 * One opener at a time: the same lock file as step 1, released by chiudi(). `store` is an open, writable workflow store.
 */
export function depositoNelloStore({ store, workflowDataRoot, workflowId, runId, rootSessionId, impronta, stima }) {
  const file = percorsoDelRegistro({ workflowDataRoot, workflowId, runId });
  const fileBlocco = file.replace(/\.jsonl$/u, '.blocco');
  let proprietario = null;
  let storeRunId = null;
  let seq = 0;
  /**
   * The graph reducer stops a run for attention (an uncertain call, a failed step with nothing moving). In a program run the
   * program itself decides what follows (it refuses an uncertain call, or retries it on a new node), so the run goes back to
   * running at once, with a recovery resume that stays in the journal: the reason is never hidden, only not blocking.
   */
  async function riprendiSeFermo() {
    const { state } = await readRunState(store, { runId: storeRunId });
    if (state.run.status !== 'needs_attention' || state.run.cancelRequested) return;
    await appendEvent(store, { event: busta(storeRunId, seq + 1, { type: 'run_resumed', payload: { reason: 'recovery' } }) });
    seq += 1;
  }
  /**
   * Condition 4 of step 2: a run recorded by step 1 (its own JSONL file) is carried into the store run ONCE, before the program
   * goes on, so a child written only there is never started twice. The file is only read, never changed or removed: it stays
   * readable as it was. The facts carried are counted in the store run itself, so a migration cut by a crash resumes where it
   * stopped and a second open carries nothing (the program writes nothing before apri() returns).
   */
  async function portaIlPasso1(fatti) {
    const vecchio = await depositoSuFile({ workflowDataRoot, workflowId, runId }).leggi();
    if (!vecchio) return 0;
    const daPortare = vecchio.fatti.flatMap(fattoDelPasso1);
    const giaPortati = fatti.filter((fatto) => !FATTI_DELLO_STORE.has(fatto.type)).length;
    let portati = 0;
    for (const fatto of daPortare.slice(giaPortati)) { await deposito.aggiungi(fatto); portati += 1; }
    return portati;
  }
  /**
   * G1 flows L2 (e) part 2: the store run takes the id the root was given when that id is a UUID (session-registry
   * flussoDellaRadice draws one), so workflow_status and workflow_output accept the id of the root message as it is; an id
   * that is not a UUID, or one a run already holds, gets a fresh one as before (the program id + run id still find it).
   */
  async function creaLaCorsa() {
    const crea = (id) => createProgramRun(store, { event: runCreatedDelProgramma({ workflowId, runId, rootSessionId, impronta, stima, ...(id ? { storeRunId: id } : {}) }) });
    if (UUID_DELLA_RADICE.test(runId)) {
      try { return (await crea(runId)).runId; } catch (error) { if (error?.code !== 'WORKFLOW_RUN_CONFLICT') throw error; }
    }
    return (await crea(null)).runId;
  }
  /**
   * G1 flows L2 (e) part 2: the program's value as a result of the store (Temporal external storage: the bytes in the store, a
   * reference in the history), on the fixed node NODO_DEL_VALORE with no activity of its own. Over the store's item limit the
   * start is kept with a clear mark (Hermes web_tools_truncate.py:72 «stored copy truncated at»), never a refusal that leaves the
   * run open. Answers the fact to write and what was kept; null for a program that returned nothing.
   */
  async function valoreDaRegistrare(valore) {
    if (valore === undefined || valore === null) return null; // a program with no return ends with null in the sandbox
    const comeTesto = typeof valore === 'string';
    const testo = comeTesto ? valore : JSON.stringify(valore);
    if (typeof testo !== 'string') return null; // a value with no JSON form
    const limite = store.resultLimits.maxItemBytes;
    let bytes = Buffer.from(testo, 'utf8');
    const interi = bytes.byteLength;
    const troncato = interi > limite;
    if (troncato) {
      const segno = Buffer.from(`\n\n[truncated: the program value was ${interi} bytes, over the store limit of ${limite} bytes; only its start is kept]`, 'utf8');
      let fine = Math.max(0, limite - segno.byteLength);
      while (fine > 0 && (bytes[fine] & 0xc0) === 0x80) fine -= 1; // never cut inside a UTF-8 character
      bytes = Buffer.concat([bytes.subarray(0, fine), segno]).subarray(0, limite);
    }
    const stored = await putResultBytes({ workflowDataRoot: store.root, bytes, maxBytes: limite });
    const json = !comeTesto && !troncato;
    const resultRef = {
      schema: 'talos.workflow-result-ref.v1', id: NODO_DEL_VALORE, sha256: stored.sha256, runId: storeRunId, nodeId: NODO_DEL_VALORE,
      activityExecutionId: randomUUID(), kind: json ? 'json' : 'text', contentType: json ? 'application/json' : 'text/plain; charset=utf-8',
      // the ResultRef key is the CAS key without its folder prefix, as workflow-orchestrator.mjs writes it
      bytes: stored.bytes, storageKey: `${stored.sha256.slice(7, 9)}/${stored.sha256.slice(7)}`, summary: Array.from(testo.slice(0, 400)).slice(0, 200).join(''), trust: 'untrusted',
      provenance: {
        definitionHash: programRunRecord({ type: 'run_created', payload: { workflowId: programWorkflowId(workflowId), runKind: PROGRAM_RUN_KIND, programId: workflowId } }).definitionHash,
        workspaceBaselineHash: null, inputHash: canonicalHash({ programId: workflowId, programRunId: runId }), model: null, provider: null, toolVersions: {}, leaseEpoch: 0,
      },
      sensitivity: 'workspace', eligibleForIntegration: false,
    };
    return {
      fatto: { type: 'result_recorded', payload: { resultRef } },
      risultato: { runId: storeRunId, nodeId: NODO_DEL_VALORE, resultId: resultRef.id, bytes: stored.bytes, interi, troncato },
    };
  }
  const deposito = {
    valoreDaRegistrare,
    async apri() {
      await cartellaSicura(workflowDataRoot, file, { crea: true });
      proprietario = await prendiBlocco(fileBlocco);
      try {
        storeRunId = await findProgramRun(store, { programId: workflowId, programRunId: runId });
        if (!storeRunId) storeRunId = await creaLaCorsa();
        let fatti = await readEvents(store, { runId: storeRunId });
        seq = fatti.length;
        // a crash between the creation and the start leaves a run that was never started: it starts now, once
        if (!fatti.some((fatto) => fatto.type === 'run_started')) {
          fatti = [...fatti, await deposito.aggiungi({ type: 'run_started', payload: {} })];
        }
        await portaIlPasso1(fatti);
        await riprendiSeFermo();
        fatti = await readEvents(store, { runId: storeRunId });
        return { fatti, rotte: [], codaTolta: 0 };
      } catch (error) {
        await deposito.chiudi();
        throw error;
      }
    },
    async aggiungi(fact) {
      if (!proprietario) throw errore('WORKFLOW_PROGRAM_RECORD_CLOSED', 'the program record is closed');
      const tipo = fact.type === 'agent_session_created' ? 'program_child_recorded' : fact.type;
      const event = busta(storeRunId, seq + 1, { ...fact, type: tipo });
      await appendEvent(store, { event });
      seq += 1;
      await riprendiSeFermo();
      return event;
    },
    /** The store's own reducer says when the run may end: running, every call in a final state, no capacity held. */
    async puoFinire() {
      const { state } = await readRunState(store, { runId: storeRunId });
      return state.run.status === 'running' && [...state.nodes.values()].every((node) => passoFinito(node.state))
        && ![...(state.capacityClaims?.values?.() ?? [])].some((claim) => claim.state === 'active');
    },
    /**
     * G1 flows L2 d4: a stopped program run ends cancelled, as the workflow orchestrator ends one (run_cancel_requested,
     * node_cancelled for each call not ended, run_cancelled once no capacity is held). False when the run must stay open.
     */
    async annulla() {
      if (!proprietario) return false;
      let { state } = await readRunState(store, { runId: storeRunId });
      if (state.run.status === null || ['succeeded', 'succeeded_with_set_aside', 'failed', 'cancelled'].includes(state.run.status)) return false;
      if (!state.run.cancelRequested) await deposito.aggiungi({ type: 'run_cancel_requested', payload: { reason: 'user' } });
      ({ state } = await readRunState(store, { runId: storeRunId }));
      for (const node of state.nodes.values()) {
        if (!passoFinito(node.state)) await deposito.aggiungi({ type: 'node_cancelled', nodeId: node.nodeId, payload: { reason: 'run_cancelled' } });
      }
      ({ state } = await readRunState(store, { runId: storeRunId }));
      if ([...(state.capacityClaims?.values?.() ?? [])].some((claim) => claim.state === 'active')) return false;
      await deposito.aggiungi({ type: 'run_cancelled', payload: { reason: 'user' } });
      return true;
    },
    async chiudi() {
      if (!proprietario) return;
      const mio = proprietario;
      proprietario = null;
      await lascia(fileBlocco, mio);
    },
  };
  return deposito;
}

function vista(stato, righeSaltate = []) {
  const dichiarato = new Map(stato.declared.map((d) => [d.nodeId, d]));
  return {
    kind: stato.kind,
    registroId: stato.registroId,
    activities: [...stato.activities.values()].map((a) => ({
      ...a, label: dichiarato.get(a.nodeId)?.label ?? null, phase: dichiarato.get(a.nodeId)?.phase ?? null,
    })),
    events: stato.events.map((e) => structuredClone(e)),
    righeSaltate: [...righeSaltate],
  };
}

/** Read-only view of a program run's record (tests and, from L2, the graph view). Takes no lock. */
export async function leggiRegistroDelProgramma(where) {
  percorsoDelRegistro(where);
  const archivio = await apriArchivioInSolaLettura({ workflowDataRoot: where.workflowDataRoot, resultLimits: LIMITI_DEL_SERVER });
  try {
    const storeRunId = await findProgramRun(archivio, { programId: where.workflowId, programRunId: where.runId });
    if (storeRunId) {
      const stato = nuovoStato();
      for (const fatto of await readEvents(archivio, { runId: storeRunId })) riduci(stato, fatto);
      return vista(stato);
    }
  } finally { await archivio.close(); }
  const letto = await depositoSuFile(where).leggi();
  if (!letto) throw errore('WORKFLOW_PROGRAM_RECORD_NOT_FOUND', 'no record for this program run');
  const stato = nuovoStato();
  for (const fatto of letto.fatti) riduci(stato, fatto);
  return vista(stato, letto.rotte);
}

/**
 * Opens (or creates) the record of one program run, holding its lock until chiudi(), and recovers it with the runner: a
 * call that was started and never ended becomes uncertain and is reconciled by the adapter below. `esitoDelFiglio(childId)`
 * tells how a child is: 'in-corso' (alive), one of FINITO_BENE (its answer comes from `rispostaDelFiglio(childId)`), one of
 * FINITO_SENZA_VALORE (the call may run again); `fermaFiglio(childId)` stops a child. `deposito` replaces the file store.
 */
export async function apriRegistroDelProgramma({ workflowDataRoot, workflowId, runId, esitoDelFiglio, rispostaDelFiglio, fermaFiglio, deposito } = {}) {
  const archivio = deposito ?? depositoSuFile({ workflowDataRoot, workflowId, runId });
  const aperto = await archivio.apri();
  try {
    return await registroAperto({ archivio, aperto, runId, esitoDelFiglio, rispostaDelFiglio, fermaFiglio });
  } catch (error) {
    await archivio.chiudi();
    throw error;
  }
}

async function registroAperto({ archivio, aperto, runId, esitoDelFiglio, rispostaDelFiglio, fermaFiglio }) {
  const stato = nuovoStato();
  for (const fatto of aperto.fatti) riduci(stato, fatto);
  let chiuso = false;
  let coda = Promise.resolve();
  const scrivi = (fact) => {
    if (chiuso) return Promise.reject(errore('WORKFLOW_PROGRAM_RECORD_CLOSED', 'the program record is closed'));
    const turno = coda.then(async () => {
      // the store deposit answers with the fact as written (its envelope); the file deposit writes the fact itself
      const scritto = (await archivio.aggiungi(fact)) ?? fact;
      riduci(stato, scritto);
      return scritto;
    });
    coda = turno.catch(() => {});
    return turno;
  };
  if (!stato.registroId) await scrivi({ type: 'program_run_opened', payload: { kind: 'programma', registroId: randomUUID(), programRunId: runId } });
  if (aperto.codaTolta > 0) await scrivi({ type: 'program_record_tail_dropped', payload: { bytes: aperto.codaTolta } });
  for (const line of aperto.rotte) {
    if (!stato.righeSegnalate.has(line)) await scrivi({ type: 'program_record_line_skipped', payload: { line } });
  }

  const port = {
    async load() {
      return {
        definition: { nodes: stato.definitionNodes, edges: [] },
        state: { run: { runId: stato.registroId, status: 'running', graphVersion: 1, cancelRequested: false }, nodes: stato.nodes, activities: stato.activities, resultRefs: new Map() },
        events: stato.events,
      };
    },
    async append(_runId, fact) { return scrivi(structuredClone(fact)); },
  };

  const lavori = new Map();
  /** Attempts whose child was seen ended well: the next reconcile of each proves it completed. */
  const provati = new Map();
  const adapter = {
    id: 'talos-program-agent-session',
    async execute(ctx) {
      const lavoro = lavori.get(ctx.idempotencyKey);
      try {
        lavoro.esito = await lavoro.chiama({
          signal: ctx.signal,
          registraFiglio: (childId) => ctx.recordSessionFact('agent_session_created', { sessionId: String(childId) }),
        });
        return { status: 'completed', receiptRef: `talos-program:${ctx.idempotencyKey}`, results: [] };
      } catch (error) {
        lavoro.errore = error;
        if (error?.code === 'WORKFLOW_PROGRAM_CHILD_NOT_RECORDED') {
          // cure 5: the child may be running: the attempt stays uncertain and names it, so a resume asks before running again
          const ricevuta = typeof error.childId === 'string' ? `${PREFISSO_FIGLIO}${error.childId}` : null;
          return { status: 'uncertain', reasonClass: 'receipt_missing', observedReceiptRef: ricevuta };
        }
        if (ctx.signal.aborted) throw error; // stopped mid-call: the runner writes it uncertain
        const validation = /^WORKFLOW_PROGRAM_(OPTION_INVALID|WRITE_NOT_YET)$/u.test(error?.code ?? '');
        return { status: 'failed', errorClass: validation ? 'validation' : 'internal', retryable: false, evidenceResultIds: [] };
      }
    },
    async reconcile(ctx) {
      const childId = stato.activities.get(ctx.activityExecutionId)?.childId ?? null;
      // no child was ever started for this attempt: nothing ran, the same node can run again
      if (!childId) return { outcome: 'proved_not_performed', receiptRef: null, resultIds: [] };
      if (provati.get(ctx.activityExecutionId) === childId) return { outcome: 'proved_completed', receiptRef: `${PREFISSO_FIGLIO}${childId}`, resultIds: [] };
      return { outcome: 'still_unknown', receiptRef: `${PREFISSO_FIGLIO}${childId}`, resultIds: [] };
    },
    async cancel(ctx) {
      const childId = stato.activities.get(ctx.activityExecutionId)?.childId ?? null;
      if (childId && typeof fermaFiglio === 'function' && (await fermaFiglio(childId)) === true) return { outcome: 'cancelled', evidenceResultIds: [] };
      return { outcome: 'unknown', evidenceResultIds: [] };
    },
  };
  const runner = createActivityRunner({
    journal: port, adapters: new Map([['agent-session', adapter]]),
    publishResult: async () => { throw errore('WORKFLOW_PROGRAM_RECORD_INVALID', 'program calls publish no result refs'); },
    idFn: () => randomUUID(),
  });
  await runner.recover({ runIds: [stato.registroId] });

  const ultimoNodo = (key) => [...stato.declared].reverse().find((d) => d.key === key) ?? null;
  const ultimaAttivita = (nodeId) => [...stato.activities.values()].filter((a) => a.nodeId === nodeId).at(-1) ?? null;
  const dichiara = async (key, { index, label, phase }) => {
    const n = stato.declared.filter((d) => d.key === key).length + 1;
    const nodeId = `call-${key.slice('sha256:'.length)}-${n}`;
    await scrivi({ type: 'program_call_declared', nodeId, payload: { key, index: index ?? null, label: label ?? null, phase: phase ?? null } });
    return nodeId;
  };
  const incerta = (message = 'an earlier attempt of this agent() call may still be running; it was not started again') =>
    errore('WORKFLOW_PROGRAM_CALL_UNCERTAIN', message);

  /** Which node runs this call: reuse one that may run, take the answer of a child that ended well, open a new node after an
   * end without value, refuse a doubtful one. */
  async function nodoPer(key, meta) {
    const ultimo = ultimoNodo(key);
    if (!ultimo) return { nodeId: await dichiara(key, meta) };
    const node = stato.nodes.get(ultimo.nodeId);
    const attivita = ultimaAttivita(node.nodeId);
    if (node.state === 'reconciling' && attivita?.reconcileOutcome === 'proved_completed') return { nodeId: node.nodeId, adotta: attivita };
    if (['ready', 'reconciling', 'retry_wait'].includes(node.state)) return { nodeId: node.nodeId };
    if (TERMINALI_SENZA_VALORE.has(node.state)) return { nodeId: await dichiara(key, meta) };
    if (node.state === 'uncertain' && typeof esitoDelFiglio === 'function' && attivita?.childId) {
      const esito = await esitoDelFiglio(attivita.childId);
      if (FINITO_BENE.has(esito) && typeof rispostaDelFiglio === 'function') {
        provati.set(attivita.activityExecutionId, attivita.childId);
        await runner.reconcile({ runId: stato.registroId, activityExecutionId: attivita.activityExecutionId });
        if (attivita.reconcileOutcome === 'proved_completed') return { nodeId: node.nodeId, adotta: attivita };
      } else if (FINITO_SENZA_VALORE.has(esito)) {
        await scrivi({ type: 'program_call_retried', nodeId: node.nodeId, payload: { key, childId: attivita.childId, childOutcome: String(esito), reason: 'read_only_child_not_alive' } });
        return { nodeId: await dichiara(key, meta) };
      }
    }
    throw incerta();
  }

  /** The child of a cut attempt ended well: its answer is the call's value, the node closes, nothing runs again. */
  async function adotta({ nodeId, adotta: attivita }, servi, signal) {
    let risposta;
    try { risposta = await rispostaDelFiglio(attivita.childId, { signal }); } catch (error) {
      throw Object.assign(incerta('the child of an earlier attempt ended, but its answer could not be read; it was not started again'), { cause: error });
    }
    const servita = typeof servi === 'function' ? await servi(risposta) : risposta;
    await scrivi({ type: 'program_call_adopted', nodeId, payload: { childId: attivita.childId } });
    return servita;
  }

  /**
   * Runs one live call as an Activity of this run. `chiama(extra)` calls the host and records the value in the keyed journal;
   * `servi(risposta)` records an adopted child's answer the same way; `prenota()` reserves the spend once the node is chosen.
   */
  async function esegui({ key, index, label, phase, signal, chiama, servi, prenota }) {
    const scelta = await nodoPer(key, { index, label, phase });
    if (typeof prenota === 'function') await prenota();
    if (scelta.adotta) return adotta(scelta, servi, signal);
    const lavoro = { chiama, esito: undefined, errore: undefined };
    lavori.set(key, lavoro);
    try {
      await runner.execute({
        runId: stato.registroId, nodeId: scelta.nodeId, activityKind: 'agent-session', resourceClass: 'agent-session', idempotencyKey: key,
        budgetReservationId: null, deadlineAt: null, ...(signal instanceof AbortSignal ? { signal } : {}),
      });
    } finally { lavori.delete(key); }
    if (lavoro.errore !== undefined) throw lavoro.errore;
    if (lavoro.esito === undefined) throw incerta('the agent() call ended without a recorded outcome');
    return lavoro.esito;
  }

  /**
   * The program ended with its value: the run of the store ends too when every call has ended (a doubtful call keeps it open).
   * G1 flows L2 (e) part 2: the value is stored first as the run's final result (workflow_output reads it on NODO_DEL_VALORE);
   * a value that cannot be stored never keeps the run open: the run ends without it and the failure is answered.
   */
  async function finisci(valore) {
    if (chiuso || typeof archivio.puoFinire !== 'function') return { risultato: null, guasto: null };
    await coda;
    if (!(await archivio.puoFinire())) return { risultato: null, guasto: null };
    let risultato = null;
    let guasto = null;
    if (typeof archivio.valoreDaRegistrare === 'function') {
      try {
        const daScrivere = await archivio.valoreDaRegistrare(valore);
        if (daScrivere) { await scrivi(daScrivere.fatto); risultato = daScrivere.risultato; }
      } catch (error) { guasto = error; }
    }
    await scrivi({ type: 'run_succeeded', payload: { finalResultIds: risultato ? [risultato.resultId] : [], integrationCommit: null } });
    return { risultato, guasto };
  }

  /** G1 flows L2 d4: the program was stopped: the store run ends cancelled (the file deposit has no such end). */
  async function annulla() {
    if (chiuso || typeof archivio.annulla !== 'function') return false;
    await coda;
    return archivio.annulla();
  }

  /** Ends the opening: the writes already queued end, later ones are refused (the record reads as after a crash), then the
   * lock is released. */
  async function chiudi() {
    if (chiuso) return;
    chiuso = true;
    await coda;
    await archivio.chiudi();
  }

  return { esegui, finisci, annulla, chiudi, adattatore: adapter, registroId: stato.registroId, vista: () => vista(stato, aperto.rotte) };
}
