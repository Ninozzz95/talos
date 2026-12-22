/*
 * VELOCITÀ V0, pezzo 1 (18/12/2026): la «scatola nera» e le sonde dei tempi di un turno.
 *
 * - SPENTA di serie: si accende solo con `TALOS_SONDE_VELOCITA=1`. Spenta, `segnaTappa` costa una condizione e nessuna allocazione.
 * - Accesa: ogni tappa va in un buffer in memoria e poi su disco in modo ASINCRONO, in un JSONL per processo, nella cartella dati
 *   dell'app (`<TALOS_DESKTOP_DATA_DIR>/velocita/`; `TALOS_SONDE_DIR` la sostituisce, per le prove e per il banco).
 * - MAI testo del prompt, del modello o degli strumenti: solo nomi di tappe, numeri, vero/falso e nomi corti (strumento, id).
 *   Un valore che non ha la forma di un nome corto si scarta.
 * - Scatola nera: `monitorEventLoopDelay` (10 ms) con un riassunto p50/p95/max ogni 10 s, e un rilevatore di blocchi (setInterval
 *   da 50 ms): una deriva oltre 200 ms scrive l'evento `blocco` con la durata e l'ultima tappa nota.
 */
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const ACCESE = process.env.TALOS_SONDE_VELOCITA === '1';
const NOME_CORTO = /^[A-Za-z0-9_.:\-]{1,80}$/;
const PASSO_BLOCCHI_MS = 50;
const SOGLIA_BLOCCO_MS = 200;
const PASSO_RIASSUNTO_MS = 10_000;

let buffer = [];
let scritturaInCorso = Promise.resolve();
let svuotaProgrammato = null;
let file = null;
let ultimaTappa = null;
let contatoreId = 0;
const giaSegnate = new Set();

export function sondeAccese() { return ACCESE; }

export function cartellaDelleSonde(env = process.env) {
  if (env.TALOS_SONDE_DIR) return env.TALOS_SONDE_DIR;
  if (env.TALOS_DESKTOP_DATA_DIR) return join(env.TALOS_DESKTOP_DATA_DIR, 'velocita');
  return join(homedir(), '.talos', 'velocita');
}

function nomeSicuro(valore) {
  return typeof valore === 'string' && NOME_CORTO.test(valore) ? valore : null;
}

function riga(sessione, giro, tappa, extra) {
  const r = { t: performance.timeOrigin + performance.now(), sessione: nomeSicuro(sessione), giro: Number.isFinite(giro) ? giro : null, tappa: nomeSicuro(tappa) ?? '?' };
  if (extra && typeof extra === 'object') {
    for (const [chiave, valore] of Object.entries(extra)) {
      if (!NOME_CORTO.test(chiave) || chiave in r) continue;
      if (typeof valore === 'number' && Number.isFinite(valore)) r[chiave] = valore;
      else if (typeof valore === 'boolean') r[chiave] = valore;
      else { const nome = nomeSicuro(valore); if (nome !== null) r[chiave] = nome; }
    }
  }
  return r;
}

function accoda(r) {
  buffer.push(JSON.stringify(r));
  if (!svuotaProgrammato) {
    svuotaProgrammato = setTimeout(() => { svuotaProgrammato = null; svuotaSonde(); }, 200);
    svuotaProgrammato.unref?.();
  }
}

/** Una tappa del turno. Spenta: una condizione e via. */
export function segnaTappa(sessione, giro, tappa, extra) {
  if (!ACCESE) return;
  ultimaTappa = nomeSicuro(tappa);
  accoda(riga(sessione, giro, tappa, extra));
}

/** Come `segnaTappa`, ma una volta sola per (sessione, giro, tappa): il primo delta di un flusso. */
export function segnaTappaUnaVolta(sessione, giro, tappa, extra) {
  if (!ACCESE) return;
  const chiave = `${sessione}|${giro}|${tappa}`;
  if (giaSegnate.has(chiave)) return;
  if (giaSegnate.size > 5000) giaSegnate.clear();
  giaSegnate.add(chiave);
  segnaTappa(sessione, giro, tappa, extra);
}

/** Un id corto per legare le tappe di una chiamata (spente: stringa vuota, nessuna allocazione). */
export function idDelleSonde(prefisso = 's') {
  if (!ACCESE) return '';
  contatoreId += 1;
  return `${prefisso}${process.pid}-${contatoreId}`;
}

/** Scrive su disco ciò che è nel buffer (asincrono, in fila). */
export function svuotaSonde() {
  if (!ACCESE || buffer.length === 0) return scritturaInCorso;
  const testo = buffer.join('\n') + '\n';
  buffer = [];
  scritturaInCorso = scritturaInCorso.then(async () => {
    if (!file) {
      const cartella = cartellaDelleSonde();
      await mkdir(cartella, { recursive: true });
      file = join(cartella, `sonde-${process.pid}-${Date.now()}.jsonl`);
    }
    await appendFile(file, testo, 'utf8');
  }).catch(() => {});
  return scritturaInCorso;
}

export function fileDelleSonde() { return file; }

function avviaScatolaNera() {
  const istogramma = monitorEventLoopDelay({ resolution: 10 });
  istogramma.enable();
  const riassunto = setInterval(() => {
    const ms = (ns) => Math.round(ns / 1e4) / 100;
    accoda(riga(null, null, 'ciclo-riassunto', {
      p50: ms(istogramma.percentile(50)), p95: ms(istogramma.percentile(95)), max: ms(istogramma.max), n: istogramma.count,
    }));
    istogramma.reset();
  }, PASSO_RIASSUNTO_MS);
  riassunto.unref?.();
  let ultimo = performance.now();
  const rilevatore = setInterval(() => {
    const ora = performance.now();
    const deriva = ora - ultimo - PASSO_BLOCCHI_MS;
    ultimo = ora;
    if (deriva > SOGLIA_BLOCCO_MS) accoda(riga(null, null, 'blocco', { durata: Math.round(deriva), ultimaTappa }));
  }, PASSO_BLOCCHI_MS);
  rilevatore.unref?.();
  process.once('beforeExit', () => { svuotaSonde(); });
}

if (ACCESE) avviaScatolaNera();
