/*
 * Galaxy V2, le impostazioni della schermata (forma, lotto 6): «Aspetto della Galaxy: Automatico · Dettagliato · Minimal» e le quattro opzioni
 * della Rich, accese di serie (owner, B10; bozzetto `QUATTRO10` :1767). Stanno in una chiave loro (`talos.galaxy.v1`), fuori dalle impostazioni
 * del desktop: con l'interruttore spento nessuno le legge né le scrive, e le impostazioni di oggi restano byte per byte quelle di prima.
 * «Automatico» (lotto 8, capacita.ts): Dettagliato finché la sonda della prima apertura non decide; poi la decisione salvata qui (`automatico`),
 * Minimal sui PC deboli. Un cambio d'aspetto o d'opzione la tiene.
 */
import { automaticoValido, disegnoDaUsare, type Automatico } from './capacita.ts';
import { QUATTRO, type OpzioniRich } from './disegno-rich.ts';

export const CHIAVE_IMPOSTAZIONI = 'talos.galaxy.v1';
export type Aspetto = 'auto' | 'rich' | 'minimal';
export const ASPETTI: readonly Aspetto[] = Object.freeze(['auto', 'rich', 'minimal'] as Aspetto[]);
export const OPZIONI: readonly (keyof OpzioniRich)[] = Object.freeze(['tokmag', 'capitali', 'ronda', 'grana'] as (keyof OpzioniRich)[]);
/** `automatico`: la decisione della sonda (null: non ha ancora girato su questo PC). */
export interface ImpostazioniGalaxy { readonly aspetto: Aspetto; readonly opzioni: OpzioniRich; readonly automatico?: Automatico | null }
export const DI_SERIE: ImpostazioniGalaxy = Object.freeze({ aspetto: 'auto', opzioni: QUATTRO, automatico: null });

interface Memoria { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** Le impostazioni lette: un valore sconosciuto torna a quello di serie, campo per campo. */
export function leggiImpostazioniGalaxy(storage: Memoria | null | undefined): ImpostazioniGalaxy {
  let grezzo: unknown = null;
  try { grezzo = JSON.parse(storage?.getItem(CHIAVE_IMPOSTAZIONI) ?? 'null'); } catch { grezzo = null; }
  const r = grezzo && typeof grezzo === 'object' ? grezzo as Record<string, unknown> : {};
  const aspetto = ASPETTI.includes(r.aspetto as Aspetto) ? r.aspetto as Aspetto : DI_SERIE.aspetto;
  const o = r.opzioni && typeof r.opzioni === 'object' ? r.opzioni as Record<string, unknown> : {};
  const opzioni = Object.fromEntries(OPZIONI.map((k) => [k, typeof o[k] === 'boolean' ? o[k] : QUATTRO[k]])) as unknown as OpzioniRich;
  return { aspetto, opzioni, automatico: automaticoValido(r.automatico) };
}

export function salvaImpostazioniGalaxy(storage: Memoria | null | undefined, v: ImpostazioniGalaxy): boolean {
  try { storage?.setItem(CHIAVE_IMPOSTAZIONI, JSON.stringify({ aspetto: v.aspetto, opzioni: { ...v.opzioni }, ...(v.automatico ? { automatico: v.automatico } : {}) })); return Boolean(storage); } catch { return false; }
}

/** Il disegno che si usa davvero: la scelta della persona vince sempre; «Automatico» segue la decisione della sonda (capacita.ts). */
export const disegnoDi = (aspetto: Aspetto, deboleSecondoIlPc = false): 'rich' | 'minimal' => disegnoDaUsare(aspetto, deboleSecondoIlPc ? { disegno: 'minimal' } : null);
