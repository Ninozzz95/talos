/*
 * Riga 133 (strada B, quarto giro: gli eventi della chat riletti a pagine), linea Performance della PC 0.2.7, 06/12/2026.
 * I DUE DIFETTI che il 21/11 alle 22:57 hanno fatto uscire la chat leggera dalla 0.2.5 (VERIFICA UNICA del revisore CORRETTEZZA ripreso,
 * `Downloads/TALOS/desktop/in-corso/prove-rev-025-cl-correttezza/verifica-unica/`, `a5r.test.mjs` e `a1c.test.mjs`; revert 1675a84bc del
 * 22/11 01:35 e i 12 revert dei giri 2 e 3). Riprodotti il 06/12 sul codice di 159b30106 (testa di `cura/chat-leggera-026-2026-11-21`):
 *   · A5r — un risultato di comando arrivato tardi SPARISCE dalla rilettura a pagine: i pezzi del giro aperto, rifiutati dall'affitto e
 *     adottati in coda (4 → 8), si perdono quando «Mostra precedenti» rilegge lo scambio insieme al successivo (testo «» invece di «esito»);
 *   · A1c — un pezzo di testo compare DOPPIO dopo il riavvio del server con la pagina aperta: la copia tenuta del tardivo e la riga salvata
 *     escono tutte e due quando lo scambio si rilegge insieme al successivo («ciao primo primo secondo»).
 * Le prove eseguono il codice VERO: `eventiInIntervallo` (la rotta del server) e i blocchi della pagina di `legacy/app.js`
 * (`leggiIntervalloDegliEventi` .. `eventiDelleVoci`, e la riga che segna il tardivo), letti dal sorgente come sono scritti.
 * ⛔ Oggi (testa della 0.2.7) la strada B NON c'è: le prove si SALTANO e lo dicono. Si accendono da sole quando la strada B torna (piano
 *   in `Downloads/TALOS/giudice/corsie/RAPPORTO-LINEA-PERFORMANCE-027-GIRO1-2026-12-06.md`); per vederle ROSSE sul codice del 22/11:
 *   `TALOS_RADICE_STRADA_B=<copia di harness-ui a 159b30106> node --test tests/strada-b-difetti-22-11.test.mjs`.
 * Concorrenti: Hermes tiene i risultati per id della chiamata (`agent/agent_runtime_helpers.py:3022-3026`), Codex alla rigiocata decide
 *   per id della chiamata cosa rimostrare (`codex-rs/tui/src/app/pending_interactive_replay.rs:357-376`); AG-UI MESSAGES_SNAPSHOT: la copia
 *   del produttore con lo stesso id sostituisce quella tenuta.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RADICE = resolve(process.env.TALOS_RADICE_STRADA_B || fileURLToPath(new URL('..', import.meta.url)));
const ROTTA = join(RADICE, 'src', 'eventi-a-intervallo.mjs');
const APP = join(RADICE, 'frontend', 'src', 'legacy', 'app.js');
const INIZIO_BLOCCO = '  /** Gli eventi da `da` a `a` dal server, a pezzi';
const FINE_BLOCCO = '  /** Il segnaposto rilegge le sue voci';
const INIZIO_TARDIVO = "        if (typeof sequenza === 'number') {\n          lasciato.tardivi";
const FINE_TARDIVO = '        else lasciato.effimeri';

const SORGENTE = existsSync(APP) ? readFileSync(APP, 'utf8') : '';
const presente = existsSync(ROTTA) && SORGENTE.includes(INIZIO_BLOCCO) && SORGENTE.includes(INIZIO_TARDIVO);
const MOTIVO = `strada B assente in ${RADICE} (manca src/eventi-a-intervallo.mjs o il blocco delle pagine in legacy/app.js): la prova si accende quando torna`;

const tra = (inizio, fine) => {
  const ini = SORGENTE.indexOf(inizio);
  const fin = SORGENTE.indexOf(fine, ini);
  assert.ok(ini > 0 && fin > ini, `premise: the block is in app.js (${inizio.slice(0, 40)})`);
  return SORGENTE.slice(ini, fin);
};

const TIPI_DELLO_SCAMBIO = new Set(['RunStarted', 'RunFinished', 'RunError', 'TextMessageStart', 'TextMessageContent', 'TextMessageEnd',
  'ReasoningMessageStart', 'ReasoningMessageContent', 'ReasoningMessageEnd', 'ToolCallStart', 'ToolCallArgs', 'ToolCallOutput', 'ToolCallResult']);
const PEZZI_DA_UNIRE = new Map([['TextMessageContent', 'messageId'], ['ReasoningMessageContent', 'messageId'], ['ToolCallArgs', 'toolCallId']]);

let eventiInIntervallo = null;
let fabbrica = null;
let segnaTardivo = null;
if (presente) {
  ({ eventiInIntervallo } = await import(pathToFileURL(ROTTA).href));
  // eslint-disable-next-line no-new-func
  fabbrica = new Function('fetchSorvegliata', 'API', 'PEZZI_DA_UNIRE', 'TIPI_DELLO_SCAMBIO', 'idDegliScambiLasciati',
    `${tra(INIZIO_BLOCCO, FINE_BLOCCO)}\nreturn { eventiDelleVoci, eventiDellaVoce, leggiIntervalloDegliEventi };`);
  /* il tardivo di uno scambio lasciato, come lo segna la pagina quando arriva (riceviEventoDellaChat) */
  // eslint-disable-next-line no-new-func
  segnaTardivo = new Function('lasciato', 'rs', 'sequenza', 'evento', tra(INIZIO_TARDIVO, FINE_TARDIVO));
}

/** La rotta `eventi-a-intervallo`, come `http-app.mjs`, sulla lista e sulla mappa delle righe rinumerate date. */
function pagina({ lista, rinumerate }) {
  const richieste = [];
  const fetchSorvegliata = async (url) => {
    const u = new URL(url, 'http://x');
    const da = Number(u.searchParams.get('from'));
    const a = Number(u.searchParams.get('to'));
    richieste.push([da, a]);
    try {
      const letti = eventiInIntervallo(lista, { da, a, rinumerate });
      const corpo = { ok: true, data: { eventi: JSON.parse(JSON.stringify(letti.eventi)), prossimo: letti.prossimo } };
      return { ok: true, status: 200, json: async () => corpo };
    } catch (e) {
      return { ok: false, status: 410, json: async () => ({ ok: false, error: { code: e.code, message: e.message } }) };
    }
  };
  const mappa = new Map();
  const ids = { get: (k) => mappa.get(k), set: (k, v) => mappa.set(k, v) };
  return { ...fabbrica(fetchSorvegliata, (p) => p, PEZZI_DA_UNIRE, TIPI_DELLO_SCAMBIO, () => ids), mappa, richieste };
}

/* Lo scambio X (1-7) era APERTO e mostrava dal vivo i pezzi 4 e 5; l'affitto li ha rifiutati, l'altro TALOS ha scritto 4 e 5, il recinto
   li ha adottati in coda a 8 e 9. Poi lo scambio Y (10-14). */
const scambioX = (pezzo3) => [
  { type: 'RunStarted', runId: 'r1', _sequenza: 1 },
  { type: 'TextMessageStart', messageId: 'm1', role: 'assistant', _sequenza: 2 },
  pezzo3,
  { type: 'CUSTOM', name: 'talos.nota-altrove', value: { n: 4 }, _sequenza: 4 },
  { type: 'CUSTOM', name: 'talos.nota-altrove', value: { n: 5 }, _sequenza: 5 },
  { type: 'TextMessageEnd', messageId: 'm1', _sequenza: 6 },
  { type: 'RunFinished', runId: 'r1', _sequenza: 7 },
];
const Y = [
  { type: 'RunStarted', runId: 'r2', _sequenza: 10 },
  { type: 'TextMessageStart', messageId: 'm2', role: 'assistant', _sequenza: 11 },
  { type: 'TextMessageContent', messageId: 'm2', delta: 'ancora', _sequenza: 12 },
  { type: 'TextMessageEnd', messageId: 'm2', _sequenza: 13 },
  { type: 'RunFinished', runId: 'r2', _sequenza: 14 },
];
const voce = (da, a) => ({ registroADati: true, da, a, turni: 2 });

for (const conY of [false, true]) {
  test(`STRADA-B-A5r a late command result never disappears from the paged re-read (open-turn piece adopted 4 -> 8, no restart), ${conY ? 'read together with the next exchange' : 'read alone'}`,
    { skip: presente ? false : MOTIVO }, async () => {
      const XA = scambioX({ type: 'ToolCallStart', toolCallId: 'tc1', toolCallName: 'shell', _sequenza: 3 });
      const lista = [...XA, { type: 'ToolCallResult', toolCallId: 'tc1', content: 'esito', _sequenza: 8 }, { type: 'CUSTOM', name: 'riempi', _sequenza: 9 }, ...Y];
      const p = pagina({ lista, rinumerate: new Map([[4, 8]]) });
      const x = voce(1, 7);
      const y = voce(10, 14);
      p.mappa.set('m1', x); p.mappa.set('tc1', x); p.mappa.set('m2', y);
      const [ex] = await p.eventiDelleVoci('s', conY ? [x, y] : [x]);
      const testo = ex.filter((e) => e.type === 'ToolCallResult').map((e) => e.content).join('+');
      assert.equal(testo, 'esito', `the late result shows once (requests ${JSON.stringify(p.richieste)})`);
    });

  test(`STRADA-B-A1c a text piece is never shown twice after a server restart with the page open (pieces back as 8 and 9), ${conY ? 'read together with the next exchange' : 'read alone'}`,
    { skip: presente ? false : MOTIVO }, async () => {
      const pz = (s, delta) => ({ type: 'TextMessageContent', messageId: 'm1', delta, _sequenza: s });
      const x = voce(1, 7);
      const rs = { sequenzeViste: new Set(), impronteViste: new Map() };
      /* dopo il riavvio `rinumerate` è perso: la pagina, ricollegata, riceve 8 e 9 come nuovi e il blocco vero li segna tardivi di X */
      segnaTardivo(x, rs, 8, pz(8, ' primo'));
      segnaTardivo(x, rs, 9, pz(9, ' secondo'));
      const p = pagina({ lista: [...scambioX(pz(3, 'ciao')), pz(8, ' primo'), pz(9, ' secondo'), ...Y], rinumerate: null });
      const y = voce(10, 14);
      p.mappa.set('m1', x); p.mappa.set('m2', y);
      const [ex] = await p.eventiDelleVoci('s', conY ? [x, y] : [x]);
      const testo = ex.filter((e) => e.type === 'TextMessageContent' && e.messageId === 'm1').map((e) => e.delta).join('');
      assert.equal(testo, 'ciao primo secondo', `each piece once (kept copies ${JSON.stringify((x.tardiviTenuti ?? []).map((e) => e._sequenza))})`);
    });
}

test('STRADA-B-00 the switch is honest: today the paged chat is absent and the tests above say so; with TALOS_RADICE_STRADA_B they run', () => {
  if (process.env.TALOS_RADICE_STRADA_B) assert.equal(presente, true, `TALOS_RADICE_STRADA_B is set but ${MOTIVO}`);
  else assert.equal(typeof presente, 'boolean');
});
