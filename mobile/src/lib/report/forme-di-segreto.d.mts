/* Types of the generated copy `forme-di-segreto.mjs` (core: harness-ui/src/forme-di-segreto.mjs) for the phone's typed build. Only what the
   phone imports: the tool row's masks (`lib/harness/r4/maschereArgomentiR4.ts`). */
export declare const SEGRETO_OSCURATO: string;
export declare function oscuraPerStruttura<T>(valore: T, opzioni?: { nodi?: number; caratteri?: number; ricorda?: boolean; comandi?: boolean }): T;
export declare function oscuraFormeDiSegreto(testo: string, opzioni?: { soloLaChiave?: boolean; shell?: string; dubbio?: boolean }): string;
