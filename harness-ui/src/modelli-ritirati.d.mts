/* Types of `modelli-ritirati.mjs` for the phone's typed build (mobile/src/lib/chat/ritiri.ts and openAiCompatibleAdapter.ts), like `galaxy-stati.d.mts`. */
export declare const MODELLI_RITIRATI: Readonly<Record<string, Readonly<Record<string, string>>>>;
export declare function sostituisciRitirato(
  fonte: string,
  modelloRemoto: string,
): { fonte: string; modelloRemoto: string; modoRagionamento?: 'pro' };
export declare function modelloSulFilo<T>(modello: T): T;
