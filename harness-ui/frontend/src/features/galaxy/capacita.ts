/*
 * Galaxy V2, lotto 8 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L8; owner 27/11 09:34: «la versione Minimal la terrei per i PC meno potenti
 * come default», sempre cambiabile dalle Impostazioni). «Automatico» decide UNA volta, alla prima apertura della Galaxy, con due misure locali:
 * - la composizione di Chromium (`app.getGPUFeatureStatus().gpu_compositing`), che il guscio posa in `window.__talosGpu` col canale degli
 *   aggiornamenti (desktop/canale-gpu.mjs; l'app non ha preload, prova R01: niente ponte nuovo). Solo lettura, niente esce dal PC, niente rete.
 *   Nel browser il guscio non c'è: «ignota», e decide solo la sonda;
 * - la sonda: 2 s di Dettagliato, i ms di disegno di ogni fotogramma, mediana e p95.
 * Software ⇒ Minimal; sonda oltre la SOGLIA ⇒ Minimal; altrimenti Dettagliato. La scelta della persona (Dettagliato o Minimal) vince sempre;
 * la decisione si salva con le altre impostazioni della Galaxy e non cambia più da sola.
 * Concorrenti: opencode sceglie da sé la scena leggera (`arcade3d.tsx:254-257`: senza webgl2 ripiega; «lite» con poca memoria o pochi core)
 * e non lo dice; Hermes tiene il ciclo a budget (`budgeted-loop.ts`) ma non misura il PC. Qui la scelta si vede in Impostazioni.
 */
import type { Aspetto } from './impostazioni.ts';

export type Composizione = 'gpu' | 'software' | 'ignota';
export type Motivo = 'software' | 'lento' | 'veloce' | 'senza-misura';
export type Disegno = 'rich' | 'minimal';
export interface Sonda { readonly mediana: number; readonly p95: number; readonly fotogrammi: number }
export interface Decisione { readonly disegno: Disegno; readonly motivo: Motivo }
/** Ciò che si salva in `talos.galaxy.v1` dopo la sonda: la decisione e le misure (servono alla notte N2 per fissare la SOGLIA). */
export interface Automatico extends Decisione { readonly composizione: Composizione; readonly sonda: Sonda | null; readonly soglia: number; readonly alle: number }

/** SOGLIA (provvisoria, la fissa la notte N2): mediana dei ms di disegno di un fotogramma Dettagliato oltre la quale Automatico sceglie Minimal.
 *  12 ms = il tetto storico della Rich (224 ms di CPU al secondo) diviso i suoi 15 disegni al secondo (14,9 ms), meno il 10% della regola N2
 *  (13,4), arrotondato in giù perché la sonda misura solo il disegno della tela, non il resto della pagina. */
export const SOGLIA_SONDA_MS = 12;
/** La sonda dura 2 s dal primo fotogramma misurato (forma, L8 B). */
export const SONDA_MS = 2000;
/** L'evento con cui il guscio dice che `window.__talosGpu` è cambiato. */
export const EVENTO_GPU = 'talos:gpu';

/** `gpu_compositing` di Chromium: enabled* ⇒ la GPU compone; disabled_* e unavailable_* ⇒ software; il resto non si sa. */
export function composizioneDi(stato: unknown): Composizione {
  if (!stato || typeof stato !== 'object') return 'ignota';
  const v = (stato as Record<string, unknown>).gpu_compositing;
  if (typeof v !== 'string') return 'ignota';
  if (/^enabled(?:_[a-z_]+)?$/u.test(v)) return 'gpu';
  if (/^(?:disabled|unavailable)_[a-z_]+$/u.test(v)) return 'software';
  return 'ignota';
}
/** La composizione che il guscio ha posato nella pagina; senza guscio (browser) «ignota». */
export const leggiComposizione = (finestra: unknown): Composizione =>
  (finestra && typeof finestra === 'object' ? composizioneDi((finestra as { __talosGpu?: unknown }).__talosGpu) : 'ignota');

const valido = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
/** Mediana e p95 (rango più vicino) dei ms di disegno; i tempi non validi si scartano; senza tempi validi null. */
export function misuraSonda(tempi: readonly unknown[] | null | undefined): Sonda | null {
  const t = (Array.isArray(tempi) ? tempi : []).filter(valido).sort((a, b) => a - b); const n = t.length;
  if (!n) return null;
  const mediana = n % 2 ? t[(n - 1) / 2]! : (t[n / 2 - 1]! + t[n / 2]!) / 2;
  return { mediana, p95: t[Math.ceil(0.95 * n) - 1]!, fotogrammi: n };
}

const sondaValida = (s: Sonda | null | undefined): s is Sonda => Boolean(s) && valido(s!.mediana) && valido(s!.p95) && valido(s!.fotogrammi);
/** LA regola (pura): software ⇒ Minimal; la sonda oltre la soglia ⇒ Minimal; sotto o uguale ⇒ Dettagliato; senza sonda valida ⇒ Dettagliato. */
export function decidiAutomatico(composizione: Composizione, sonda: Sonda | null | undefined, soglia: number = SOGLIA_SONDA_MS): Decisione {
  if (composizione === 'software') return { disegno: 'minimal', motivo: 'software' };
  if (!sondaValida(sonda)) return { disegno: 'rich', motivo: 'senza-misura' };
  return sonda.mediana > soglia ? { disegno: 'minimal', motivo: 'lento' } : { disegno: 'rich', motivo: 'veloce' };
}
/** Il disegno di adesso: la scelta della persona vince sempre; Automatico usa la decisione salvata, Dettagliato finché non c'è. */
export const disegnoDaUsare = (aspetto: Aspetto, automatico: { readonly disegno: Disegno } | null | undefined): Disegno =>
  (aspetto === 'rich' || aspetto === 'minimal' ? aspetto : automatico?.disegno === 'minimal' ? 'minimal' : 'rich');

const MOTIVI: readonly Motivo[] = ['software', 'lento', 'veloce', 'senza-misura'];
const COMPOSIZIONI: readonly Composizione[] = ['gpu', 'software', 'ignota'];
/** La decisione letta dalla memoria, campo per campo; rotta ⇒ null (si rifà la sonda), mai un Minimal inventato. */
export function automaticoValido(x: unknown): Automatico | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Record<string, unknown>;
  if ((r.disegno !== 'rich' && r.disegno !== 'minimal') || !MOTIVI.includes(r.motivo as Motivo) || !COMPOSIZIONI.includes(r.composizione as Composizione)) return null;
  if (!valido(r.soglia) || !valido(r.alle)) return null;
  const s = r.sonda as Sonda | null | undefined;
  if (s !== null && !sondaValida(s)) return null;
  return { disegno: r.disegno, motivo: r.motivo as Motivo, composizione: r.composizione as Composizione, sonda: s ? { mediana: s.mediana, p95: s.p95, fotogrammi: s.fotogrammi } : null, soglia: r.soglia, alle: r.alle };
}

/** I tempi della sonda: si contano dal primo fotogramma misurato; finita a SONDA_MS. `azzera` (Galaxy nascosta a metà) butta tutto. */
export class RaccoltaSonda {
  private tempi: number[] = []; private inizio: number | null = null; private readonly durataMs: number;
  constructor(durataMs: number = SONDA_MS) { this.durataMs = durataMs; }
  /** Un fotogramma Dettagliato disegnato all'istante `ora` in `ms`: true quando la sonda è finita. */
  registra(ora: number, ms: number): boolean {
    if (this.inizio === null) this.inizio = ora;
    this.tempi.push(ms);
    return ora - this.inizio >= this.durataMs;
  }
  azzera(): void { this.tempi = []; this.inizio = null; }
  get risultato(): Sonda | null { return misuraSonda(this.tempi); }
}
