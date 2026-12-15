/*
 * Galaxy V2, gli 11 stati (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 1). Contratto: il bozzetto approvato, `STATI` :2530,
 * `FILTRI` :2546, `statoMostrato` :2665. Ingresso: la classe di `statoBoard` (board.js:32), così Bacheca, barra e Galaxy dicono lo
 * stesso stato. Funzioni pure, niente tela e niente testi: le parole stanno in `sezioni.galaxy.*` (lotto 6).
 * - rango = la priorità quando gli stati si sovrappongono: «ti serve» vince su tutto (Hermes `session-dot-state.ts:108`, `'needs-input': 0`;
 *   Codex `agents_overview_view.rs:75`, NeedsYou prima di Working).
 * - forma = il segno che non è un colore (WCAG 1.4.1), fam = il colore.
 */

/* L9 (giudice v3308): la funzione del lotto 1 ha UNA fonte, `harness-ui/src/galaxy-stati.mjs`, che legge anche il server (conversation_search) */
import type { Motivo, StatoGalaxy } from '../../../../src/galaxy-stati.mjs';
export type { AttesaDellElenco, Motivo, StatoGalaxy } from '../../../../src/galaxy-stati.mjs';
export { DA_BOARD, SILENZIO_MS, STATO_DI_RIPIEGO, motivoDa, statoDaChiave } from '../../../../src/galaxy-stati.mjs';

export type Famiglia = 'serve' | 'errore' | 'lavoro' | 'pausa' | 'interrotta' | 'fermata' | 'nuova' | 'finita' | 'arrivo';
export type Forma = 'serve' | 'triangolo' | 'disco' | 'lune' | 'anello' | 'barre' | 'freccia' | 'quadrato' | 'tratteggio' | 'spunta' | 'cometa';
export interface DescrizioneStato { readonly fam: Famiglia; readonly forma: Forma; readonly rango: number }

export const STATI: Readonly<Record<StatoGalaxy, DescrizioneStato>> = Object.freeze({
  serve: { fam: 'serve', forma: 'serve', rango: 0 },
  errore: { fam: 'errore', forma: 'triangolo', rango: 1 },
  lavoro: { fam: 'lavoro', forma: 'disco', rango: 2 },
  agenti: { fam: 'lavoro', forma: 'lune', rango: 2 },
  muta: { fam: 'lavoro', forma: 'anello', rango: 2 },
  pausa: { fam: 'pausa', forma: 'barre', rango: 3 },
  interrotta: { fam: 'interrotta', forma: 'freccia', rango: 3 },
  fermata: { fam: 'fermata', forma: 'quadrato', rango: 3 },
  nuova: { fam: 'nuova', forma: 'tratteggio', rango: 4 },
  finita: { fam: 'finita', forma: 'spunta', rango: 5 },
  arrivo: { fam: 'arrivo', forma: 'cometa', rango: 6 },
});
export const STATI_GALAXY: readonly StatoGalaxy[] = Object.freeze(Object.keys(STATI) as StatoGalaxy[]);

export interface StatoConMotivo { stato: StatoGalaxy; motivo: Motivo | null }
export interface StatoDellaFiglia extends StatoConMotivo { nome: string | null }
const FAMIGLIA_AL_LAVORO: ReadonlySet<StatoGalaxy> = new Set(['lavoro', 'agenti', 'muta']);
const ACCESA_DALLE_FIGLIE: ReadonlySet<StatoGalaxy> = new Set(['finita', 'muta', 'lavoro']);

/**
 * Lo stato mostrato di una sessione guarda anche le figlie (il passo che mancava a `cielo-dati.js:55`):
 * - una figlia che chiede accende la madre, col motivo della figlia (t3code `Sidebar.logic.ts:1053`, `pendingSubagentRequest`);
 *   una madre che chiede per conto suo tiene il suo motivo;
 * - l'errore di una figlia NON accende la madre (Codex `agents_overview_view.rs:93`, «A subagent failure ends its work without asking
 *   the user to act»);
 * - la madre resta «al lavoro» finché una figlia lavora (Hermes `session-dot-state.ts:200`, `claim(delegating, 'background')`), anche
 *   quando le figlie non sono nell'elenco ma il server le conta (`altreAlLavoro`, da `discendentiAlLavoro`).
 */
export function statoMostrato(proprio: StatoConMotivo, figlie: readonly StatoDellaFiglia[], altreAlLavoro = false): StatoConMotivo {
  const chiede = figlie.find((f) => f.stato === 'serve');
  if (chiede && (proprio.stato !== 'serve' || proprio.motivo === null)) return { stato: 'serve', motivo: { tipo: 'agente', figlia: chiede.nome, dentro: chiede.motivo } };
  if (proprio.stato === 'serve' && proprio.motivo === null) return { stato: 'serve', motivo: { tipo: 'agente', figlia: null, dentro: null } };
  if (ACCESA_DALLE_FIGLIE.has(proprio.stato) && (altreAlLavoro || figlie.some((f) => FAMIGLIA_AL_LAVORO.has(f.stato)))) return { stato: 'agenti', motivo: null };
  return proprio;
}

export type Filtro = 'tutte' | 'serve' | 'lavoro' | 'errore' | 'fermi' | 'nuove' | 'finite';
/** I sette filtri della barra in alto (bozzetto :2546). «Fermi» non contiene «Nuova» (aggancio B5): una chat nuova non è ferma, aspetta. */
export const FILTRI: Readonly<{ tutte: null } & Record<Exclude<Filtro, 'tutte'>, readonly StatoGalaxy[]>> = Object.freeze({
  tutte: null,
  serve: Object.freeze(['serve'] as StatoGalaxy[]),
  lavoro: Object.freeze(['lavoro', 'agenti', 'muta'] as StatoGalaxy[]),
  errore: Object.freeze(['errore'] as StatoGalaxy[]),
  fermi: Object.freeze(['pausa', 'interrotta', 'fermata'] as StatoGalaxy[]),
  nuove: Object.freeze(['nuova'] as StatoGalaxy[]),
  finite: Object.freeze(['finita'] as StatoGalaxy[]),
});
export function nelFiltro(stato: StatoGalaxy, filtro: Filtro): boolean {
  const ammessi = FILTRI[filtro];
  return ammessi === null || ammessi.includes(stato);
}
