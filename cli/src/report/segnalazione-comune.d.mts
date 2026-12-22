/* Types of the GENERATED copy segnalazione-comune.mjs (row 86): only what the CLI reads. The .mjs is regenerated, this file is not. */
export type TipoDiSegnalazione='bug'|'wrong_answer'|'idea';
export type EsitoDellaSegnalazione={stato:'pronta'|'troppo-lunga'|'solo-file'|'bloccata';anteprima:string|null;url:string|null;urlVuoto:string|null;
  file:{nome:string;testo:string}|null;bloccoIn:string[];bloccoDove:{campo:string;indice:number}[];avvisi:string[]};
export const TIPI_DI_SEGNALAZIONE:readonly TipoDiSegnalazione[];
export function preparaSegnalazione(ingresso:{prodotto:'desktop'|'cli'|'mobile';tipo:TipoDiSegnalazione;titolo:string;descrizione?:string;
  diagnostica?:object|null;codiciNoti?:string[];percorsi?:boolean;segretiNoti?:string[];offline?:boolean;tetto?:number;adesso?:Date}):EsitoDellaSegnalazione;
export function indirizzoAmmesso(url:string):boolean;
export function anteprimaDaIndirizzo(url:string):string;
