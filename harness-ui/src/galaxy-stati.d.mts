/* I tipi di `galaxy-stati.mjs` per la finestra tipata (frontend/src/features/galaxy/stati.ts la riesporta), come `session-item.d.ts`. */
export type StatoGalaxy = 'serve' | 'errore' | 'lavoro' | 'agenti' | 'muta' | 'pausa' | 'interrotta' | 'fermata' | 'nuova' | 'finita' | 'arrivo';
export type Motivo =
  | { tipo: 'permesso'; attrezzo: string | null; cosa: string | null }
  | { tipo: 'domanda'; testo: string | null }
  | { tipo: 'piano' }
  | { tipo: 'mcp' }
  | { tipo: 'agente'; figlia: string | null; dentro: Motivo | null };
/** I campi dell'elenco che dicono un'attesa (session-registry `elenca`); `motivoAttesa` è il campo facoltativo del lotto 2. */
export interface AttesaDellElenco {
  inAttesaApprovazione?: unknown; inAttesaDomanda?: unknown; inAttesaPiano?: unknown; inAttesaRichiestaMcp?: unknown; motivoAttesa?: unknown;
}
export declare const DA_BOARD: Readonly<Record<string, StatoGalaxy>>;
export declare const STATO_DI_RIPIEGO: StatoGalaxy;
export declare const SILENZIO_MS: number;
export declare function statoDaChiave(chiave: string, opzioni: { adesso: number; ultimoEventoAlle?: number | null }): StatoGalaxy;
export declare function motivoDa(s: AttesaDellElenco): Motivo | null;
export declare function classeDellaRiga(r: Readonly<Record<string, unknown>>): string;
export declare function statoGalaxyDellaRiga(r: Readonly<Record<string, unknown>>, adesso: number): StatoGalaxy;
