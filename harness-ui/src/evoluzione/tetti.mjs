// @ts-check
/*
 * EV-1 (TALOS Evolution, solo protocollo): i numeri, in un posto solo (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Numeri»).
 *
 * Sono TETTI DI RISORSA (costo del modello, disco, rete, CPU, memoria), mai tetti d'aspetto: il vincolo assoluto dell'owner (27/11, riga
 * 240) vieta limiti su che cosa la persona può avere. Valori di partenza: la misura di EV-0 non c'è ancora (domanda Q14 dell'architettura).
 * Puro, nessun import: lo legge ogni modulo di `src/evoluzione/`.
 */

export const TETTI = Object.freeze({
  /** riparazioni automatiche per `submit` (cap. 3, «I ritentativi»): poi la versione resta ROTTA e il modello lo dice */
  riparazioni: 2,
  /** errori del disegnatore che, dentro la finestra, mandano in quarantena (cap. 8) */
  erroriPerQuarantena: 3,
  finestraErroriMs: 10 * 60 * 1000,
  /** caricamenti completi senza «rotto» per segnare una versione BUONA (prova d'uso, cap. 8) */
  caricamentiPerBuona: 3,
  /** oltre, le versioni vanno in archivio compresso, mai cancellate (cap. 8, «Conservazione») */
  versioniPrimaDellArchivio: 50,
  /** magazzino di serie (risposta dell'owner a Q14) e avviso all'80% */
  magazzinoByte: 5 * 1024 ** 3,
  avvisoMagazzino: 0.8,
  /** letture insieme (a coda, non a rifiuto: cap. 5, regola 7) */
  lettureInsiemePerCreazione: 4,
  lettureInsiemeInTutto: 16,
  /** obiettivo della sezione «Creations» del prompt (cap. 3) */
  tokenDelPrompt: 1500,
  /** l'anteprima si ridisegna al più ogni 33 ms (`frontend/src/components/blocchi/guscio.js:16-19`) */
  ritmoAnteprimaMs: 33,
  /* Tetti di risorsa del lettore e del compilatore (cap. 2: il profilo «TALOS pagine» non ha `CARATTERI_MASSIMI` né
     `ISTRUZIONI_MASSIME` e «si ferma con i tetti di tempo e di memoria della compilazione»). Oltre: `troppoGrande`, che resta un codice di
     sole risorse. Proteggono la macchina e la pila, non l'aspetto: 16 MiB di sorgente, 256 livelli di annidamento, 10.000 espansioni
     di componenti della persona, 2 secondi di compilazione. */
  caratteriDiRisorsa: 16 * 1024 ** 2,
  profonditaDiRisorsa: 256,
  espansioniDiRisorsa: 10_000,
  msDiCompilazione: 2_000,
});
