/*
 * Carta dei flussi (18/12/2026, bozzetto approvato dall'owner alle 09:39: `Downloads/TALOS/bozzetto-carta-flussi-2026-12-18-grafo.html`).
 * The pure model of the card that follows a PROGRAM run (G1 flows L2, `workflow_run` with a program): five states, one row per
 * helper with its spend against its cap, the countdown of the Stop and what went back to the model. Only facts the server sends:
 *   - the run overview (`workflow/read-model.mjs` projectWorkflowOverview: status, cancelRequested, groups with label/total/terminated);
 *   - `talos.agenti` CUSTOM events (`session-registry.mjs` annunciaAgenteAgliAntenati: childId, reason, agent snapshot, operation);
 *     a forced close carries its own code (operation.code WORKFLOW_CHILD_FORCED_CLOSE, session-registry.mjs chiudiDiForzaIFigliDellaCorsa),
 *     never guessed from the clock; the snapshot's `programma` {runId, tettoUsd, spesoUsd, superato} is the server's cap and spend;
 *   - each helper's own journal: `consumo-fornitore` CUSTOM events (declared cost, as session-registry.mjs costoDiUnaChiamata) and the
 *     RunError `stop-timeout` of a forced close;
 *   - the Workflow outcome text the root receives (`kernel/confine-dati.mjs` testoDellEsitoWorkflow, schema talos.workflow-outcome.v1).
 * The cap of one helper is the run's approved top shared among its most agents (session-registry.mjs: caps.estimateUsd =
 * costoMassimo / agentiMassimi), the grace after Stop is ATTESA_CHIUSURA_FIGLI_DOPO_STOP_MS (session-registry.mjs, 30 s).
 * Competitors: Codex multi_agents.rs:657-680 (a colour per child state), Hermes delegate-model.ts:58-63 (never green what failed).
 */
export const ATTESA_CHIUSURA_MS = 30_000;
export const CODICI_TETTO = Object.freeze(['WORKFLOW_CHILD_SPEND_CAP', 'WORKFLOW_CHILD_UNPRICED_CAP', 'WORKFLOW_CHILD_CALL_CAP']);
export const CODICE_CHIUSURA_FORZATA = 'WORKFLOW_CHILD_FORCED_CLOSE';
const SCHEMA_ESITO = 'talos.workflow-outcome.v1';

/** The five states of the card, in the mockup's words: running, stopping (30 s countdown), cap reached, closed by force, finished. */
export const STATI_CARTA = Object.freeze(['corso', 'chiusura', 'tetto', 'forzato', 'finito']);

const numero = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);

/** The cap of one helper: the approved top of the run shared among its most agents (the server's own formula). */
export function tettoPerAiutante(stima) {
  const massimo = numero(stima?.costoStimato?.maxUsd);
  if (massimo === null || massimo <= 0) return null;
  const agenti = Number.isSafeInteger(stima?.agentiMax) && stima.agentiMax > 0 ? stima.agentiMax : 1;
  return massimo / agenti;
}

/** The declared spend of one call, as the server counts it for a program child: a positive declared cost (costoDichiarato, else usage.cost). */
export function costoDichiarato(valore) {
  const dichiarato = numero(valore?.costoDichiarato) ?? numero(valore?.usage?.cost);
  return dichiarato !== null && dichiarato > 0 ? dichiarato : 0;
}

const nuovoAiutante = (childId) => ({ childId, agente: null, spesoUsd: 0, chiamate: 0, viste: new Set(), forzato: false, ordine: Infinity });

/** The server's cap and spend of one helper (its snapshot's `programma`), or null for an older server. */
export function programmaDi(a) {
  const p = a?.agente?.programma;
  return p && typeof p === 'object' && typeof p.runId === 'string' ? p : null;
}

/**
 * Folds one event into the helpers' map (childId → helper). Accepts the root's `talos.agenti` CUSTOM event and the events of a
 * helper's own journal (`consumo-fornitore`, RunError) together with that helper's id. Returns the same map.
 */
export function unisciEvento(aiutanti, evento, { childId = null, ordine = null, runId = null } = {}) {
  if (!evento || typeof evento !== 'object') return aiutanti;
  if (evento.type === 'CUSTOM' && evento.name === 'talos.agenti') {
    const v = evento.value;
    if (!v || typeof v.childId !== 'string') return aiutanti;
    // a card follows ONE run: a child the server tags with another run's id stays out
    if (typeof runId === 'string' && typeof v.agent?.programma?.runId === 'string' && v.agent.programma.runId !== runId) return aiutanti;
    const a = aiutanti.get(v.childId) ?? nuovoAiutante(v.childId);
    if (v.agent && typeof v.agent === 'object') a.agente = v.agent;
    const op = v.operation;
    if (op?.kind === 'lifecycle' && op.code === CODICE_CHIUSURA_FORZATA) a.forzato = true;
    if (Number.isFinite(ordine)) a.ordine = Math.min(a.ordine, ordine);
    aiutanti.set(v.childId, a);
    return aiutanti;
  }
  if (typeof childId !== 'string') return aiutanti;
  const a = aiutanti.get(childId) ?? nuovoAiutante(childId);
  if (evento.type === 'CUSTOM' && evento.name === 'consumo-fornitore') {
    // the same call seen twice (a resync of the stream) is counted once, by its journal sequence, as the server does
    if (typeof evento._sequenza === 'number') {
      if (a.viste.has(evento._sequenza)) return aiutanti;
      a.viste.add(evento._sequenza);
    }
    a.chiamate += 1;
    a.spesoUsd += costoDichiarato(evento.value);
  } else if (evento.type === 'RunError' && evento.code === 'stop-timeout') {
    a.forzato = true;
  }
  aiutanti.set(childId, a);
  return aiutanti;
}

/** The Workflow outcome the root received, read like coda-messaggi.js descriviEsitoWorkflow: { stato, riassunto, codice } or null. */
export function esitoDalTesto(testo, runId) {
  if (typeof testo !== 'string' || typeof runId !== 'string') return null;
  try {
    const p = JSON.parse(testo.slice(testo.indexOf('\n') + 1));
    if (p?.schema !== SCHEMA_ESITO || p.runId !== runId || typeof p.stato !== 'string' || !Array.isArray(p.passi)) return null;
    const passo = p.passi.find((x) => x && typeof x.nodeId === 'string') ?? null;
    const riassunto = typeof passo?.risultatoNonFidato === 'string' ? passo.risultatoNonFidato.trim() : '';
    const codice = passo?.nodeId === 'reason' ? (/^([A-Z][A-Z0-9_]+):/u.exec(riassunto)?.[1] ?? null) : null;
    return { stato: p.stato, riassunto, codice };
  } catch { return null; }
}

const concluso = (a) => a?.agente?.conclusa === true || a?.agente?.interrotta === true;

/**
 * The state of one helper: done, working, closing, stopped, capped, forced, notStarted.
 * `fermata` = the run was stopped (Stop or cancel); `tetto` = the helper's cap in USD (null: no spend cap).
 */
export function statoAiutante(a, { fermata = false, tetto = null, scaduta = false } = {}) {
  if (a.forzato) return 'forced';
  const p = programmaDi(a);
  const cap = numero(p?.tettoUsd) ?? tetto;
  const sopraIlTetto = Boolean(p?.superato) || (cap !== null && spesoDi(a) > cap + 1e-12);
  if (concluso(a)) {
    if (sopraIlTetto) return 'capped';
    if (a.agente?.esitoDelega === 'concluso') return 'done';
    return fermata ? 'stopped' : 'failed';
  }
  if (!a.agente) return fermata ? 'notStarted' : 'waiting';
  if (sopraIlTetto) return 'capped';
  // once the grace is over (or the run has ended) a helper still open is no longer «closing»: stopped, until its end arrives
  if (fermata) return scaduta ? 'stopped' : 'closing';
  return 'working';
}

/** The spend of a helper: the server's own count when it sends one, else the sum of its journal's declared costs. */
export function spesoDi(a) {
  return numero(programmaDi(a)?.spesoUsd) ?? a.spesoUsd;
}

const TERMINALI = new Set(['succeeded', 'succeeded_with_set_aside', 'failed', 'cancelled']);

/**
 * The whole card. `fermataAlle` = when the person pressed Stop (ms, null if not), `ora` = now (ms); the countdown is the server's
 * 30 s grace. `esito` = esitoDalTesto(...) of the Workflow outcome, null until it arrives.
 */
export function modelloCarta({ panoramica = null, aiutanti = new Map(), stima = null, fermataAlle = null, ora = Date.now(), esito = null, avviataAlle = null } = {}) {
  const tetto = tettoPerAiutante(stima);
  const statoRun = typeof panoramica?.status === 'string' ? panoramica.status : null;
  const fermata = Number.isFinite(fermataAlle) || panoramica?.cancelRequested === true || statoRun === 'cancelled';
  const scaduta = (statoRun !== null && TERMINALI.has(statoRun)) || (Number.isFinite(fermataAlle) && ora - fermataAlle >= ATTESA_CHIUSURA_MS);
  const righe = [...aiutanti.values()].sort((a, b) => a.ordine - b.ordine).map((a) => ({
    childId: a.childId,
    nome: a.agente?.nome ?? a.agente?.taskCorto ?? null,
    modello: a.agente?.modello ?? null,
    spesoUsd: spesoDi(a),
    tettoUsd: numero(programmaDi(a)?.tettoUsd) ?? tetto,
    stato: statoAiutante(a, { fermata, tetto, scaduta }),
  }));
  const quanti = (s) => righe.filter((r) => r.stato === s).length;
  const aperti = quanti('working') + quanti('closing');
  const finitoIlRun = statoRun !== null && TERMINALI.has(statoRun);
  let stato;
  if (righe.some((r) => r.stato === 'forced')) stato = 'forzato';
  else if (fermata && (aperti > 0 || !finitoIlRun) && Number.isFinite(fermataAlle) && ora - fermataAlle < ATTESA_CHIUSURA_MS) stato = 'chiusura';
  else if (fermata) stato = 'forzato';
  else if (finitoIlRun || esito) stato = 'finito';
  else if (righe.some((r) => r.stato === 'capped')) stato = 'tetto';
  else stato = 'corso';
  const secondi = stato === 'chiusura' ? Math.max(0, Math.ceil((fermataAlle + ATTESA_CHIUSURA_MS - ora) / 1000)) : null;
  const speso = righe.reduce((s, r) => s + r.spesoUsd, 0);
  const fasi = (Array.isArray(panoramica?.groups) ? panoramica.groups : []).map((g) => ({
    phaseId: g.phaseId,
    nome: g.label,
    totale: g.total,
    finiti: g.terminated,
    progresso: typeof g.progress === 'number' ? g.progress : null,
  }));
  const errore = (finitoIlRun && statoRun !== 'succeeded' && statoRun !== 'succeeded_with_set_aside') || (esito && esito.stato !== 'succeeded');
  // the clock of a run that is over stops at its last helper's end (the server's `conclusaAlle`), it does not run on after a reload
  const fini = [...aiutanti.values()].map((a) => Date.parse(a.agente?.conclusaAlle ?? '')).filter(Number.isFinite);
  const fine = (stato === 'finito' || stato === 'forzato') && aperti === 0 && fini.length > 0 ? Math.min(ora, Math.max(...fini)) : ora;
  return {
    stato,
    secondi,
    errore: Boolean(errore) && stato === 'finito',
    aiutanti: righe,
    totali: { aiutanti: righe.length, aperti, speso, tetto: righe.find((r) => r.tettoUsd !== null)?.tettoUsd ?? tetto, tettoRun: numero(stima?.costoStimato?.maxUsd) },
    conti: Object.fromEntries(['done', 'working', 'waiting', 'closing', 'stopped', 'capped', 'forced', 'notStarted', 'failed']
      .map((s) => [s, quanti(s)]).filter(([, n]) => n > 0)),
    fasi,
    durataMs: Number.isFinite(avviataAlle) ? Math.max(0, fine - avviataAlle) : null,
    ritorno: stato === 'finito' || stato === 'forzato' ? { testo: esito?.riassunto ?? null, codice: esito?.codice ?? null } : null,
  };
}

/** Tone of a helper in the graph, from grafo/comuni.js STATI_PASSO: ok, corso, attesa, avviso, errore, neutro. */
export function tonoGrafo(stato) {
  return { done: 'ok', working: 'corso', waiting: 'attesa', closing: 'avviso', capped: 'avviso', forced: 'errore', failed: 'errore', stopped: 'neutro', notStarted: 'neutro' }[stato] ?? 'neutro';
}
/** Tone of a helper on the card: ok, run, warn, bad or none. */
export function tonoCarta(stato) {
  return { done: 'ok', working: 'run', closing: 'warn', capped: 'warn', forced: 'bad', failed: 'bad' }[stato] ?? '';
}

/** The overview says the run is over (nothing will change any more). */
export const runFinito = (panoramica) => TERMINALI.has(panoramica?.status);
