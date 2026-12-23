/* Types of the generated copy `segnalazione-comune.mjs` (core: harness-ui/src/segnalazione-comune.mjs) for the phone's typed build. Only what segnalazioneTelefono.ts imports. */
export declare const TIPI_DI_SEGNALAZIONE: readonly string[];
export declare function indirizzoAmmesso(url: unknown): boolean;
export declare function preparaSegnalazione(ingresso: {
  prodotto: 'desktop' | 'cli' | 'mobile';
  tipo: string;
  titolo: string;
  descrizione?: string;
  diagnostica?: unknown;
  codiciNoti?: readonly string[];
  percorsi?: boolean;
  segretiNoti?: readonly string[];
  offline?: boolean;
  tetto?: number;
  adesso?: Date;
}): {
  stato: 'pronta' | 'troppo-lunga' | 'solo-file' | 'bloccata';
  anteprima: string | null;
  url: string | null;
  urlVuoto: string | null;
  file: { nome: string; testo: string } | null;
  bloccoIn: string[];
  bloccoDove: { campo: string; indice: number }[];
  avvisi: string[];
};
