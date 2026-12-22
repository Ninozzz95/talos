/**
 * G1 flows, lot L2, piece c (17/12/2026; contract AVVISO-MOBILE-CLI-PERFORMANCE-NUCLEO-G1-FLUSSI-L2, judge decision
 * DECISIONE-GIUDICE-2026-12-17-L2-FLUSSI condition 3): the DRY RUN of a workflow program, before the card and the launch.
 *
 * It runs the program in the SAME QuickJS sandbox as the real run (eseguiNelRecinto: one worker, no files, no network,
 * never node:vm), with a fake host that answers every agent call with a placeholder at once and only counts the calls,
 * and with caps much shorter than a real run: an endless loop ends in a refusal with a reason (CPU cap, wall-clock cap
 * or the meta.maxAgents call cap), never in a stuck server. Nothing reaches a model or a process, nothing is spent.
 *
 * What it gives back:
 *   { ok: true, fasi, agentiMin, agentiMax, costoStimato: { minUsd, maxUsd }, impronta, cpuMs, spesoUsd, logs }
 *   { ok: false, motivo, messaggio, suggerimento, impronta, agentiMin, cpuMs }
 * agentiMin = the calls the program made with placeholder answers; agentiMax = the declared meta.maxAgents (a loop that
 * depends on real results cannot be bounded by a dry run, recinto-meta.mjs:7, so the declared cap is the ceiling).
 * impronta = sha256 of the program text only: «always» binds to it plus the project folder (judge condition 1), and new
 * arguments are judged by a new dry run, never by the fingerprint.
 *
 * Sources (17/12/2026):
 *   hermes-agent-2026-12-02/agent/curator.py:269 (CURATOR_DRY_RUN_BANNER: the dry run is a report-only preview pass);
 *   hermes-agent-2026-12-02/agent/iteration_budget.py:34-37 (consume() refuses once used >= max_total: a call cap, not a wish);
 *   pi-mono-2026-12-02/packages/codemode/test/sandbox.test.ts:588-592 (a synchronous `while (true) {}` ends with kind 'timeout');
 *   codex-2026-12-02/codex-rs/core/src/exec.rs:67 (DEFAULT_EXEC_COMMAND_TIMEOUT_MS = 10_000: a short default wall cap).
 *   Web: github.com/justjake/quickjs-emscripten (setInterruptHandler, shouldInterruptAfterDeadline); quickjs interrupt-test.c
 *   (JS_SetInterruptHandler turns `while (true) {}` into an uncatchable error, sync and async).
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { eseguiNelRecinto } from './recinto.mjs';

/** Dry-run caps: far below a real run (5 s CPU, 4 h wall). A caller may only ask for less. */
export const LIMITI_PROVA_SECCO = Object.freeze({
  maxCpuMs: 1_000,
  maxWallMs: 10_000,
  settleGraceMs: 0,
});

/**
 * Default estimate of one live agent call in USD, used only for the card's range until the caller passes the price of the
 * model it will really use. No price table exists yet in the workflow code (grep estimateUsd outside recinto.mjs: none).
 */
export const STIMA_AGENTE_USD = 0.05;

const ERRORE_INGRESSO = 'WORKFLOW_DRY_RUN_INVALID_INPUT';

export function improntaProgramma(programma) {
  return createHash('sha256').update(String(programma), 'utf8').digest('hex');
}

const tondo = (usd) => Math.round(usd * 1e6) / 1e6;

/*
 * Cure C3 (judge re-read L2, MEDIO 5): the program must not tell the dry run from the real run by the child's answer, or the
 * phases shown on the card could differ from the real ones. The answer is OPAQUE: random at each call, no word that says
 * «dry run», and of the shape the real host gives (programma-host.mjs valoreDi: the child's text; with a `schema`, the child
 * answers a JSON text that respects it, so here a random value that respects the schema, as JSON text). The values are
 * non-authoritative (docs.nvidia.com/raft/26.12/dry_run_protocol: «Do not present them as computed results»): the dry run
 * keeps only phases and counts, and says its phases are indicative, since a program with branches may do otherwise for real.
 */
export const NOTA_FASI_INDICATIVE = 'indicative phases: seen in a dry run with placeholder answers; a program with branches may take other phases in the real run';

// hex only: no letters to spell «dry», «fake» or any other mark by chance
const parola = () => randomBytes(4).toString('hex');
const testoACaso = (parole = 6) => Array.from({ length: parole }, parola).join(' ');

function valoreDelloSchema(schema, profondita = 0) {
  if (!schema || typeof schema !== 'object' || profondita > 8) return testoACaso(3);
  if (Object.hasOwn(schema, 'const')) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[randomInt(schema.enum.length)];
  const scelta = schema.anyOf ?? schema.oneOf;
  if (Array.isArray(scelta) && scelta.length > 0) return valoreDelloSchema(scelta[0], profondita + 1);
  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) return valoreDelloSchema({ ...schema.allOf[0], ...schema, allOf: undefined }, profondita + 1);
  const tipo = Array.isArray(schema.type) ? schema.type.find((t) => t !== 'null') ?? 'null' : schema.type ?? (schema.properties ? 'object' : 'string');
  const min = Number.isFinite(schema.minimum) ? schema.minimum : 0;
  const max = Number.isFinite(schema.maximum) ? schema.maximum : min + 1000;
  if (tipo === 'integer') return Math.ceil(min) + randomInt(Math.max(1, Math.floor(max) - Math.ceil(min) + 1));
  if (tipo === 'number') return min + Math.random() * (max - min);
  if (tipo === 'boolean') return randomInt(2) === 1;
  if (tipo === 'null') return null;
  if (tipo === 'array') {
    const quanti = Math.max(Number.isSafeInteger(schema.minItems) ? schema.minItems : 1, 1);
    return Array.from({ length: Math.min(quanti, 20) }, () => valoreDelloSchema(schema.items, profondita + 1));
  }
  if (tipo === 'object') {
    const oggetto = {};
    for (const [chiave, sotto] of Object.entries(schema.properties ?? {})) oggetto[chiave] = valoreDelloSchema(sotto, profondita + 1);
    for (const chiave of Array.isArray(schema.required) ? schema.required : []) if (!(chiave in oggetto)) oggetto[chiave] = testoACaso(2);
    return oggetto;
  }
  const lunghezza = Number.isSafeInteger(schema.minLength) ? schema.minLength : 0;
  let testo = testoACaso(3);
  while (testo.length < lunghezza) testo += ` ${parola()}`;
  return Number.isSafeInteger(schema.maxLength) ? testo.slice(0, Math.max(schema.maxLength, lunghezza)) : testo;
}

/** The opaque answer of one child in the dry run: a random text, or with a schema a random JSON text that respects it. */
export function segnapostoDelFiglio(schema) {
  return schema && typeof schema === 'object' ? JSON.stringify(valoreDelloSchema(schema)) : testoACaso();
}

function rifiuto(motivo, messaggio, { suggerimento = null, impronta = null, agentiMin = 0, cpuMs = 0 } = {}) {
  return { ok: false, motivo, messaggio, suggerimento, impronta, agentiMin, cpuMs };
}

function capoCorto(nome, chiesto, tetto) {
  if (chiesto === undefined) return tetto;
  if (!Number.isSafeInteger(chiesto) || chiesto < 1) throw new TypeError(`caps.${nome} must be a positive integer`);
  return Math.min(chiesto, tetto);
}

/**
 * @param {object} p
 * @param {string} p.programma the program text (export const meta = {...} first)
 * @param {*} [p.argomenti] the args the run will get (JSON)
 * @param {number} [p.stimaPerAgenteUsd] estimated cost of one live agent call, > 0
 * @param {{maxCpuMs?: number, maxWallMs?: number}} [p.caps] only shorter than LIMITI_PROVA_SECCO
 * @param {(call: {indice: number, prompt: string, label: string|null, fase: string|null, modello: string|null}) => void} [p.onChiamata]
 * @param {AbortSignal} [p.signal]
 */
export async function provaASecco({ programma, argomenti = null, stimaPerAgenteUsd = STIMA_AGENTE_USD, caps = {}, onChiamata, signal } = {}) {
  if (typeof programma !== 'string' || programma.length === 0) {
    return rifiuto(ERRORE_INGRESSO, 'the program must be a non-empty string');
  }
  const impronta = improntaProgramma(programma);
  if (typeof stimaPerAgenteUsd !== 'number' || !Number.isFinite(stimaPerAgenteUsd) || stimaPerAgenteUsd <= 0) {
    return rifiuto(ERRORE_INGRESSO, 'the estimated cost of one agent call must be a finite number > 0', { impronta });
  }
  let maxCpuMs;
  let maxWallMs;
  try {
    maxCpuMs = capoCorto('maxCpuMs', caps?.maxCpuMs, LIMITI_PROVA_SECCO.maxCpuMs);
    maxWallMs = capoCorto('maxWallMs', caps?.maxWallMs, LIMITI_PROVA_SECCO.maxWallMs);
  } catch (error) {
    return rifiuto(ERRORE_INGRESSO, error.message, { impronta });
  }

  // The fake host: an opaque placeholder answer at once, marked replayed so the sandbox never asks for a spend reservation.
  const ospiteFinto = async (prompt, options, ctx) => {
    try {
      onChiamata?.({
        indice: ctx.index,
        prompt,
        label: ctx.label ?? null,
        fase: ctx.phase ?? null,
        modello: typeof options?.model === 'string' ? options.model : null,
      });
    } catch { /* an observer never breaks the dry run */ }
    return { value: segnapostoDelFiglio(options?.schema), costUsd: 0, replayed: true };
  };

  const fasiViste = [];
  const nota = (titolo) => { if (typeof titolo === 'string' && titolo && !fasiViste.includes(titolo)) fasiViste.push(titolo); };

  let esito;
  try {
    esito = await eseguiNelRecinto({
      source: programma,
      args: argomenti,
      agent: ospiteFinto,
      signal,
      // maxUsd 0: even a host that forgot the replayed mark could not spend anything.
      caps: { maxCpuMs, maxWallMs, settleGraceMs: LIMITI_PROVA_SECCO.settleGraceMs, maxUsd: 0, estimateUsd: stimaPerAgenteUsd },
      onEvent: (e) => { if (e?.type === 'phase') nota(e.title); },
    });
  } catch (error) {
    // eseguiNelRecinto throws only for wrong input (args not JSON, caps): a refusal, never an exception to the tool.
    return rifiuto(typeof error?.code === 'string' ? error.code : ERRORE_INGRESSO, String(error?.message ?? error), { impronta });
  }

  const agentiMin = esito.usage?.agents ?? 0;
  const cpuMs = esito.usage?.cpuMs ?? 0;
  if (esito.outcome !== 'ok') {
    return rifiuto(esito.error?.code ?? 'WORKFLOW_DRY_RUN_FAILED', esito.error?.message ?? `the dry run ended with ${esito.outcome}`,
      { suggerimento: esito.error?.hint ?? null, impronta, agentiMin, cpuMs });
  }
  const fasi = [];
  for (const p of esito.meta?.phases ?? []) if (!fasi.includes(p.title)) fasi.push(p.title);
  for (const t of fasiViste) if (!fasi.includes(t)) fasi.push(t);
  const agentiMax = Math.max(esito.meta?.maxAgents ?? agentiMin, agentiMin);
  return {
    ok: true,
    fasi,
    notaFasi: NOTA_FASI_INDICATIVE,
    agentiMin,
    agentiMax,
    costoStimato: { minUsd: tondo(agentiMin * stimaPerAgenteUsd), maxUsd: tondo(agentiMax * stimaPerAgenteUsd) },
    impronta,
    cpuMs,
    spesoUsd: esito.usage?.costUsd ?? 0,
    logs: esito.logs ?? [],
  };
}
