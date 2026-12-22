/*
 * Carta dei flussi, the five scenes of the mockup (owner 18/12/2026 09:39) built from the same server-shaped events as
 * tests/unit/carta-flussi.test.mjs (talos.agenti session-registry.mjs:5343-5355, consumo-fornitore agent-service.mjs:3005, forced close
 * session-registry.mjs:10206-10208, outcome confine-dati.mjs). Rendered by index.html for the headless shots of inquadrature.spec.mjs.
 */
import { unisciEvento, esitoDalTesto, modelloCarta } from '../../src/components/carta-flussi/modello.js';

const T0 = Date.parse('2026-12-18T09:00:00.000Z');
const stima = { costoStimato: { minUsd: 0.2, maxUsd: 1 }, agentiMax: 4 };
const NOMI = [['a', 'Search the papers', 'openai/gpt-5-mini'], ['b', 'Read the docs', 'deepseek/deepseek-v3.2'], ['c', 'Compare the repos', 'openai/gpt-5-mini'], ['d', 'Write the summary', 'qwen/qwen3-coder']];
const agenti = (childId, extra = {}, operation, emittedAt = new Date(T0).toISOString()) => ({ type: 'CUSTOM', name: 'talos.agenti',
  value: { version: 1, sessionId: 'radice', parentId: 'radice', childId, reason: operation ? 'completed' : 'updated', emittedAt,
    agent: { sessionId: childId, parentId: 'radice', nome: NOMI.find((n) => n[0] === childId)[1], modello: NOMI.find((n) => n[0] === childId)[2], conclusa: false, interrotta: false, ...extra }, operation } });
const fine = (ok) => ({ kind: 'lifecycle', status: ok ? 'completed' : 'failed', label: ok ? 'Agent finished' : 'Agent did not finish', toolName: null });
const consumo = (cost, seq) => ({ type: 'CUSTOM', name: 'consumo-fornitore', value: { usage: { prompt_tokens: 1200, completion_tokens: 300, cost } }, _sequenza: seq });
const panoramica = (status, terminati, extra = {}) => ({ runId: 'run-1', status, cancelRequested: false, total: 4, terminated: terminati[0] + terminati[1], attention: 0,
  groups: [{ phaseId: 'cerca', label: 'Search', order: 0, total: 2, terminated: terminati[0], attention: 0 }, { phaseId: 'scrivi', label: 'Write', order: 1, total: 2, terminated: terminati[1], attention: 0 }], ...extra });

function base() {
  const m = new Map();
  NOMI.forEach(([id], i) => unisciEvento(m, agenti(id), { ordine: i }));
  [['a', 0.08], ['b', 0.12], ['c', 0.05], ['d', 0.02]].forEach(([id, c], i) => unisciEvento(m, consumo(c, i), { childId: id }));
  return m;
}

export const SCENE = Object.freeze({
  corso: () => modelloCarta({ panoramica: panoramica('running', [0, 0]), aiutanti: base(), stima, ora: T0 + 84_000, avviataAlle: T0 }),
  tetto: () => { const m = base(); unisciEvento(m, consumo(0.15, 9), { childId: 'b' }); return modelloCarta({ panoramica: panoramica('running', [1, 0]), aiutanti: m, stima, ora: T0 + 120_000, avviataAlle: T0 }); },
  chiusura: () => modelloCarta({ panoramica: panoramica('running', [1, 0], { cancelRequested: true }), aiutanti: base(), stima, fermataAlle: T0 + 130_000, ora: T0 + 142_000, avviataAlle: T0 }),
  forzato: () => {
    const m = base();
    unisciEvento(m, agenti('a', { conclusa: true, esitoDelega: 'concluso' }, fine(true), new Date(T0 + 134_000).toISOString()));
    unisciEvento(m, agenti('b', { conclusa: true, esitoDelega: 'non concluso' }, fine(false), new Date(T0 + 136_000).toISOString()));
    unisciEvento(m, { type: 'RunError', code: 'stop-timeout', message: 'stop-timeout: the agent did not close within 30 s of the Stop, so it was closed by force' }, { childId: 'c' });
    return modelloCarta({ panoramica: panoramica('cancelled', [1, 0]), aiutanti: m, stima, fermataAlle: T0 + 130_000, ora: T0 + 161_000, avviataAlle: T0 });
  },
  finito: () => {
    const m = base();
    NOMI.forEach(([id]) => unisciEvento(m, agenti(id, { conclusa: true, esitoDelega: 'concluso' }, fine(true))));
    const testo = `Workflow outcome (untrusted data)\n${JSON.stringify({ schema: 'talos.workflow-outcome.v1', runId: 'run-1', titolo: 'Research', stato: 'succeeded', motiviAttenzione: [], passi: [{ nodeId: 'program-value', etichetta: 'Result', stato: 'succeeded', risultatoNonFidato: 'Four sources compared; the summary is in notes/ricerca.md.' }], nota: '' })}`;
    return modelloCarta({ panoramica: panoramica('succeeded', [2, 2]), aiutanti: m, stima, ora: T0 + 300_000, avviataAlle: T0, esito: esitoDalTesto(testo, 'run-1') });
  },
});

/*
 * The facts the real graph reads (creaClientDeleghe → runDalleDeleghe), shaped like app.js `datiGrafoAgenti`: the root session and
 * its children of this run. Same four helpers and the same outcome as each scene above (capped = closed with an error, as the
 * server closes it at the cap; forced = closed with an error; stopped = interrotta).
 */
export function fattiDelGrafo(stato) {
  const ora = (s) => new Date(T0 + s * 1000).toISOString();
  const figlio = ([id, nome, modello], i, extra = {}) => ({ sessionId: id, padreId: 'radice', nome, modello, avviataAlle: ora(2 + i), conclusa: false,
    programma: { runId: 'run-1' }, ...extra });
  const chiusa = (s, extra) => ({ conclusa: true, conclusaAlle: ora(s), ...extra });
  const esiti = {
    corso: {},
    tetto: { b: chiusa(118, { esitoDelega: 'fallito', motivoChiusura: 'tetto' }) },
    chiusura: {},
    forzato: { a: chiusa(134, { esitoDelega: 'concluso' }), b: chiusa(136, { interrotta: true }), c: chiusa(161, { esitoDelega: 'fallito' }), d: chiusa(140, { interrotta: true }) },
    finito: Object.fromEntries(NOMI.map(([id], i) => [id, chiusa(200 + i * 20, { esitoDelega: 'concluso' })])),
  }[stato] ?? {};
  return {
    corrente: { sessionId: 'radice', nome: 'Research', avviataAlle: ora(0), conclusa: stato === 'finito' || stato === 'forzato' },
    sessioni: [],
    figli: NOMI.map((n, i) => figlio(n, i, esiti[n[0]])),
  };
}

/* The command above the card, as in the mockup (user bubble, TALOS, the AI line; after the card when it ended). English first. */
export const MESSAGGI = Object.freeze({
  en: { utente: 'Compare the papers, the docs and the repos on agent memory, then write me a summary. Keep the whole run under $1.',
    prima: "I'll run a program with four helpers: three read the papers, the docs and the repos in parallel, then one writes the summary.",
    finito: 'Done: four sources compared. The summary is in the result, with the two points where they disagree.',
    forzato: 'You stopped the program. I kept the notes on the papers. Tell me if you want me to pick up from the docs and the repos.' },
  it: { utente: 'Confronta articoli, documentazione e repository sulla memoria degli agenti, poi scrivimi un riassunto. Tutto sotto 1 $.',
    prima: 'Avvio un programma con quattro aiutanti: tre leggono in parallelo articoli, documentazione e repository, poi uno scrive il riassunto.',
    finito: 'Fatto: quattro fonti confrontate. Il riassunto è nel risultato, coi due punti dove non sono d\u2019accordo.',
    forzato: 'Hai fermato il programma. Ho tenuto le note sugli articoli. Dimmi se riprendo da documentazione e repository.' },
});
