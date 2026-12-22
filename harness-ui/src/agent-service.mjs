/**
 * agent-service.mjs — espone `talosLavora` (AVM-harness) come servizio per
 * Harness UI. Piano `elegant-spinning-dongarra.md`, FASE 1, §1.2.
 *
 * ⛔⛔⛔ 02/09 — CORRETTO, questo commento era rimasto FALSO per due giorni.
 * Descriveva un import relativo diretto verso `talosHarness.mjs` come
 * cartella sorella — dal commit `16677c48` (31/8) quell'import non esiste
 * più: `talosLavora` (riga 104 sotto) passa per `createOwnerRuntimeAdapter()`
 * (`runtime-owner-adapter.mjs`), che carica il kernel SOLO se
 * `TALOS_OWNER_RUNTIME_MODULE` è impostata a un percorso assoluto —
 * altrimenti lancia `OwnerRuntimeUnavailableError` su OGNI giro, nuovo o
 * ripreso. La cartella sorella (`AVM-harness/mobile/scripts/harness-talos/
 * talosHarness.mjs`, verificata il 24/8 e ancora vera oggi) resta il valore
 * giusto da passare in quella variabile — ma va DICHIARATA a chi avvia il
 * server, non più assunta dal codice. Il server è rimasto acceso per due
 * giorni con la copia PRECEDENTE (senza questo requisito) finché un riavvio
 * il 02/09 non ha esposto il buco: ogni sessione, nuova o ripresa,
 * rispondeva "Il runtime agente non è configurato per questa
 * installazione." Vedi `.claude/LEDGER-RUNTIME-OWNER-MODULE-2026-09-02.md`.
 *
 * ⛔ `talosLavora` non sa niente di AG-UI: riporta dati grezzi (`onGiro`,
 * `onScrittura`) tramite i quattro parametri opzionali aggiunti in
 * AVM-harness (piano §1.2, stesso giorno). Questo file è il SOLO punto dove
 * quei dati grezzi diventano eventi AG-UI (agui-events.mjs) — la separazione
 * è deliberata: talosLavora resta provabile senza sapere di HTTP/SSE, e
 * agui-events.mjs resta provabile senza sapere di talosLavora.
 */
import { testoDellaRispostaALato } from './chat-a-lato.mjs'; // FE-010
import { createHash, randomUUID } from 'node:crypto';
import { createToolOutputPreview } from './kernel/tool-output-preview.mjs';
import { segnaTappa } from './velocita/sonde.mjs'; // VELOCITÀ V0: tappe dei tempi, spente di serie
import { NOME_EVENTO_PROGRESSO_COMPATTAZIONE, creaContatoreRiassunto } from './kernel/compattazione-desktop.mjs'; // lane CLI, 03/10/2026: compaction.progress
import { CODICE_RICHIESTA_TROPPO_GRANDE } from './kernel/richiesta-troppo-grande.mjs'; // §4.2, regola N: la richiesta nuova che non entra
import { idRiassuntoValido } from './kernel/consumo-di-servizio.mjs'; // spesa dei riassunti nella scheda Contesto (owner 30/10 sera)
import { delegaLimitata } from './delegation-contract.mjs';
import { join as joinPercorso, relative as percorsoRelativo, sep as separatorePercorso } from 'node:path';
import { ePercorsoDiControllo, motivoDaChiedere as motivoDelSegreto } from './path-policy.mjs';
import { livelloLetto, nomeMostratoFileSfondo, percorsoFileSfondo, percorsoFileSfondoNeiDati, registroDellAvvio, testoSfondoPerGliEventi } from './kernel/talosHarness.mjs'; // BUG-14: il file di output dei comandi in sfondo (solo il percorso, nessun ciclo); C1: ciò che l'esecutore dice al lancio

import { createOwnerRuntimeAdapter } from './runtime-owner-adapter.mjs';
import { salvaArtefatto as salvaArtefattoReale } from './artifact-store.mjs';
import { salvaVoce as salvaVoceLibreriaReale } from './library-store.mjs'; // 06/9: un artefatto e' lavoro, e il lavoro si ritrova
import { creaOspiteDeiBlocchi } from './blocchi/aggiorna.mjs'; // G-B2 (05/11): nomi e versioni dei blocchi vivi, salvati col messaggio
import { EVENTO_VERSIONE_DEL_BLOCCO } from './blocchi/versioni.mjs';
import { bloccoDaSalvare, creaVoceDiBlocco, sembraUnBlocco } from './blocchi/in-libreria.mjs'; // decisione 142 (04/11): la seconda porta dei blocchi in Libreria
import { generateTalosDocument as generateTalosDocumentReale, TALOS_SOURCE_TEXT_FORMATS, verifyTalosDocument as verifyTalosDocumentReale } from './document-generator.mjs';
import { leggiImmaginiDelDocumento } from './immagini-del-documento.mjs'; // lavoro 11, P5
import { generaImmagineOpenRouter as generaImmagineOpenRouterReale } from './image-generator.mjs';
import { leggiContestoWorkspaceAsync as leggiContestoWorkspaceReale } from './workspace-context.mjs';
import { modelloSulFilo } from './modelli-ritirati.mjs'; // giudice v2998 cond. 1: l'etichetta di RunStarted dice il modello del filo
import { contestoDelProgetto as contestoDelProgettoReale, aggiornamentoInCoda as aggiornamentoInCodaReale } from './contesto-del-progetto.mjs'; // BC-07 (11/09): il preambolo a 4 blocchi, e l'aggiornamento che si APPENDE invece di riscrivere il prefisso
import { creaFiltroGitignore as creaFiltroGitignoreReale } from './gitignore-elenco.mjs'; // P-13: le regole che decidono cosa NON elencare
import { etichettaSandbox } from './kernel/etichetta-sandbox.mjs'; // BLOCCO 6 (B3): l'esito di una shell dice DOVE ha girato e che cosa e vero li
import { creaFileWorkspace as creaFileWorkspaceReale, WorkspaceFileError } from './workspace-files.mjs';
import { talosSafeFileStem } from './document-filename.mjs'; // owner 26/09: una cartella nel titolo di un documento si ripulisce come un nome di file
import { preparaToolMcpPerSessione as preparaToolMcpPerSessioneReale } from './mcp-session.mjs';
import { skillDaOffrire as caricaSkillReale } from './skill-registry.mjs';
import { schemaIngressoAttrezzo } from './tool-schema-normalize.mjs';
import {
  cercaVoci as cercaVociLibreria,
  creaCursoriLibreria,
  elencaVoci as elencaVociReale,
  elencaVociConTesto as elencaVociConTestoReale,
  eliminaVoce as eliminaVoceReale,
  eliminaVoci as eliminaVociReale,
  impaginaVoci as impaginaVociLibreria,
  leggiBytesVoce as leggiBytesVoceReale,
  leggiVoce as leggiVoceReale,
  aggiungiVersione as aggiungiVersioneReale,
  elencaVersioni as elencaVersioniReale,
  origineVoce as origineVoceReale,
  rinominaVoce as rinominaVoceReale,
  trovaVoce as trovaVoceLibreria,
} from './library-store.mjs';
import {
  aggiornaNota as aggiornaNotaReale,
  creaNota as creaNotaReale,
  elencaNote as elencaNoteReale,
  eliminaNota as eliminaNotaReale,
  leggiNota as leggiNotaReale,
} from './notes-store.mjs';
import {
  aggiornaAttivita as aggiornaAttivitaReale,
  completaAttivita as completaAttivitaReale,
  creaAttivita as creaAttivitaReale,
  elencaAttivita as elencaAttivitaReale,
  eliminaAttivita as eliminaAttivitaReale,
  leggiAttivita as leggiAttivitaReale,
} from './tasks-store.mjs';
import {
  aggiornaMemoria as aggiornaMemoriaReale,
  cercaMemorie,
  creaMemoria as creaMemoriaReale,
  elencaMemorie as elencaMemorieReale,
  eliminaMemoria as eliminaMemoriaReale,
  leggiMemoria as leggiMemoriaReale,
} from './memory-store.mjs';
// 27/09/2026, decisione owner (`decisioni-owner-capacita-sezioni-27-09`): le letture delle sezioni e le memorie nel prompt.
import { trovaAttivita, trovaNote, trovaMemorie, trovaLibreria, leggiNotaIntera } from './letture-delle-sezioni.mjs';
import { bloccoDelleMemorie } from './memorie-nel-prompt.mjs';
import {
  elencaToolForgiati as elencaToolForgiatiReale,
  installaToolForgiato as installaToolForgiatoReale,
  ToolForgeStoreError,
} from './tool-forge-store.mjs';
import {
  MODALITA_SUPPORTATE as MODALITA_SUPPORTATE_LIBRERIA,
  creaRicevutaPolitica as creaRicevutaPoliticaLibreria,
  creaRicevutePolitica as creaRicevutePoliticaLibreria,
  leggiPolitica as leggiPoliticaReale,
  ricordaRicevutaPolitica as ricordaRicevutaPoliticaLibreria,
  scriviPolitica as scriviPoliticaReale,
} from './library-policy-store.mjs';
import { improntaPacchettoPlugin, statoTrustPlugin } from './plugin-registry.mjs';

/*
 * ⛔ A-6(b): le frasi del RIPIEGO della riverifica all'uso. `statoTrustPlugin` porta già la sua
 *   `frase` per ogni motivo; queste servono solo se un motivo nuovo nascesse senza frase, e ci
 *   sono perché il ripiego precedente ne diceva UNA SOLA — «non è più quello che hai approvato» —
 *   anche quando il motivo era `mai-approvato`, cioè raccontava una manomissione dove c'era
 *   soltanto una fiducia mai data.
 */
const FRASI_RIVERIFICA = Object.freeze({
  'mai-approvato': 'This plugin is not approved: open it from the panel and approve it if you want to use it.',
  'regola-precedente': 'This plugin was approved under the previous rule: approve it again.',
  'contenuto-cambiato': 'The content of this plugin has changed since you approved it.',
});
import { preparaToolPluginPerSessione as preparaToolPluginPerSessioneReale } from './plugin-session.mjs';
import { eseguiHook as eseguiHookReale } from './hook-registry.mjs';
import { oscuraFormeDiSegreto } from './forme-di-segreto.mjs'; // PERF R-34: il frammento della chiamata nel testo, prima del giornale
import { dettaglioPerLEvento } from './sistema-unico.mjs'; // cura 0.2.9: il dettaglio coperto del fornitore nel RunError («Dettagli tecnici»)
import { creaBattitoDelRagionamento } from './kernel/riga-del-ragionamento.mjs'; // revisione D R1 (30/10): il battito col titolo, calcolato qui una volta
import {
  artifactCreated,
  eventiPerRisposta,
  comandoUtenteFinito, comandoUtenteIniziato, eventoPerEsitoTool, toolCallOutput,
  eventoPerScrittura,
  eventoPerUsage,
  hookInvoked,
  reasoningMessageContent,
  reasoningMessageEnd,
  reasoningMessageStart,
  runError,
  runFinished,
  runStarted,
  textMessageContent,
  textMessageEnd,
  textMessageStart,
  toolCallArgs,
  toolCallStart,
} from './agui-events.mjs';

const OWNER_RUNTIME = createOwnerRuntimeAdapter();
const chiamaConRitenta = (options) => OWNER_RUNTIME.chiamaConRitenta(options);

/*
 * ⛔⛔⛔ 06/9, owner: «il modello deve avere gli occhi sulla sezione Browser anche se sono io a
 * navigarci dentro». La pagina la legge il SERVER, con la stessa funzione dell'attrezzo `naviga`
 * (validazione degli indirizzi già scritta e provata): dal browser non si può, il confine di
 * origine lo vieta. Esportata qui perché la rotta HTTP la usi senza conoscere l'adattatore.
 */
export function leggiPaginaPerLaVista(url) {
  return OWNER_RUNTIME.leggiPagina(url);
}
/* /goal G3 (14/10/2026): le prove del contratto girano con la STESSA esecuzione dell'attrezzo shell e passano dallo STESSO cancello
   dei permessi, quelli del motore della sessione (mai una seconda implementazione che diverge in silenzio). */
export function eseguiComandoDellaProva(...args) {
  return OWNER_RUNTIME.eseguiComandoSandboxato(...args);
}
export function permessoDelMotore(...args) {
  return OWNER_RUNTIME.verificaPermessoScrittura(...args);
}
/* ⭐ 06/10/2026 — la ricarica post-compact (opzione A, ricerca 5×5×5×5 §6.4): il TERZO argomento
 * (le fonti dichiarate per il blocco di fatti) attraversa anche questa maglia. Additivo: chi chiama
 * a due argomenti non vede cambiare niente, chi inietta una funzione propria lo ignora. */
const compattaConversazioneReale = (messaggi, chiamaModello, fontiRicarica = null) => OWNER_RUNTIME.compattaConversazione(messaggi, chiamaModello, fontiRicarica);
const eseguiComandoSandboxatoReale = (...args) => OWNER_RUNTIME.eseguiComandoSandboxato(...args);
const eseguiFlowForge = (...args) => OWNER_RUNTIME.eseguiFlowForge(...args);
const FORGE_PREFISSO_NOME_TOOL = OWNER_RUNTIME.forgeToolPrefix;
const talosLavoraReale = (input) => OWNER_RUNTIME.talosLavora(input);
const validaManifestForge = (manifest) => OWNER_RUNTIME.validaManifestForge(manifest);

/**
 * ⭐⭐⭐ 28/8 — un artefatto molto grande sarebbe un evento SSE molto grande
 * (l'html non passa dal tetto di 8.000 caratteri che il kernel applica al
 * TESTO tornato al modello — quel tetto riguarda `esito`, non l'html grezzo
 * inoltrato qui via `onArtefatto`, side-channel separato, stesso principio
 * di `onScrittura`). Rifiutato PRIMA di costruire l'evento, mai troncato in
 * silenzio: un HTML troncato a metà tag è peggio di un rifiuto dichiarato.
 */
const ARTEFATTO_MAX_BYTE = 400_000; // stesso tetto di artifactTools.ts mobile

/** ⭐ 29/8 — FASE H: i `media_type`/mime VERI che i due percorsi di image-generator.mjs possono tornare (png sempre, jpeg/webp se il fornitore li dichiara) — mai un'estensione inventata per un formato ignoto, ricade su 'png' onestamente. */
const ESTENSIONE_PER_MEDIA_TYPE = Object.freeze({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' });

/**
 * ⛔ 'giri-esauriti' e 'fermato' sono ENTRAMBI RunError, non solo il primo:
 * nessuno dei due è un successo, e trattarli diversamente costringerebbe
 * ogni chiamante a conoscere il vocabolario interno di talosLavora invece di
 * leggere lo standard AG-UI. `code` porta la stringa originale — chi vuole
 * distinguerli può farlo senza che questo file decida per lui.
 */
function esitoInEventoFinale({ threadId, runId, esito }) {
  if (esito.comeFinita === 'concluso') {
    return runFinished({
      threadId,
      runId,
      outcome: { type: 'success' },
      /*
       * ⭐⭐⭐ Piano procedi-col-generare-un-snoopy-neumann.md, Fase 3 —
       * `esito.usage` esisteva già in `talosHarness.mjs` (accumulato per
       * TALOS-BANCO) ma veniva scartato qui: mai tradotto in nessun
       * evento, quindi mai visibile a chi guarda una sessione HTTP. `null`
       * quando nessun giro l'ha mai riportato — inoltrato com'è, mai
       * inventato.
       */
      result: { detto: esito.detto, compattazioni: esito.compattazioni, premesseNegate: esito.premesseNegate, usage: esito.usage ?? null },
    });
  }
  /* Blocco 20 (Mobile, 01/11/2026): col rifiuto dopo il testo sotto la frase ci sarebbe tutta la risposta, che sta già nella bolla sopra */
  const frase = esito.comeFinita === 'rifiuto-del-modello' ? String(esito.detto ?? '').split('\n')[0] : esito.detto;
  return runError({ message: frase, code: esito.comeFinita });
}

/**
 * Avvia un task vero attraverso `talosLavora` e traduce ogni evento in AG-UI,
 * consegnandolo a `onEvento` man mano che accade (mai in un batch finale: chi
 * guarda una sessione dal vivo deve vedere i tool-call mentre succedono, non
 * dopo).
 *
 * @param {object} input
 * @param {string} input.cartella
 * @param {{consegna:string}} input.task
 * @param {string} input.modello
 * @param {string} input.chiave
 * @param {string} [input.comandoProva]
 * @param {(evento:object)=>void} input.onEvento
 * @param {AbortSignal} [input.segnaleStop]
 * @param {Array<object>} [input.messaggiIniziali] — per resume/fork (§1.4)
 * @param {{effort?:string, summary?:string}} [input.reasoning] — ⭐ 27/8, R1:
 *   passato così com'è a talosLavora/OpenRouter. Assente: nessun ragionamento
 *   richiesto, nessun evento Reasoning*, comportamento di prima.
 * @param {boolean} [input.mobile] — piano `procedi-col-generare-un-snoopy-neumann.md`,
 *   Fase 3: sessione avviata da un client mobile. Solo l'attrezzo `shell`
 *   se ne accorge (vedi talosHarness.mjs, `eseguiComandoSandboxato`) — ogni
 *   altro attrezzo si comporta identico, `false` è il default di sempre.
 * @param {()=>string|null|undefined} [input.codaMessaggiFn] — FASE D (28/8),
 *   coda messaggi. Stesso principio di `hookFn`/`onDelega`: inoltrato SENZA
 *   logica propria, la coda vera (FIFO, per-sessione) vive in
 *   `session-registry.mjs`. Il kernel la chiama SOLO quando un giro conclude
 *   senza tool-call — vedi `talosHarness.mjs`, LEDGER-FASE-D-CODA.md.
 * @param {typeof talosLavoraReale} [input.talosLavoraFn] — SOLO per test: la
 *   funzione reale è il default, iniettarne una finta evita di dover far
 *   girare un vero ciclo (già provato per conto suo in AVM-harness) solo per
 *   provare la traduzione degli eventi.
 * @returns {Promise<{threadId:string, runId:string, ok:boolean, esito:object|null, erroreInterno:string|null}>}
 *   Non lancia MAI: un fallimento interno (talosLavora che getta invece di
 *   tornare un esito) emette comunque un RunError su `onEvento` prima di
 *   tornare — un chiamante HTTP/SSE non deve gestire due canali di errore
 *   diversi (eccezione E RunError) per la stessa cosa.
 */
export async function avviaSessione({
  cartella, task, modello, chiave, comandoProva,
  /*
   * ⛔ BUG-5 (05/10/2026) — il cavo che mancava: il registro (`conCompattazione`, session-registry.mjs) passa
   *   da qui la FINESTRA del modello (`model-catalog.mjs`, `contextLength`, via `finestraTokenFn` di server.mjs)
   *   e prima questa funzione la SCARTAVA — `talosLavora` la legge in `input.finestraToken ?? null` e con null
   *   la soglia di compattazione valeva il solo tetto assoluto (200k) su QUALUNQUE modello. Additivo: chi non
   *   la passa resta com'era (null → tetto).
   */
  finestraToken = null,
  /* 24/10/2026 (artefatti con versioni): da quale chat nasce un artefatto o una sua versione — `() => ({ sessionId, sessionNome })` dal
     registro, letto al momento (una chat si rinomina). Additivo: assente ⇒ il `meta.json` resta senza sessione, come prima. */
  sessionePerLibreria = null,
  /* 21/10/2026 (revisione avversaria S2 della compattazione): il limite d'uscita del modello, sullo stesso filo della finestra. Additivo. */
  limiteUscitaToken = null,
  /* 21/10/2026 (CLI, `context.compactAtTokens`): il tetto di compattazione scelto dall'ospite, sullo stesso filo. Additivo. */
  tettoCompattazioneToken = null,
  /* Riga 31 (owner 11/12/2026): la finestra di lavoro scelta dalla persona per il modello, sullo stesso filo. Additivo: assente ⇒ la
     finestra vera. */
  finestraDiLavoroToken = null,
  /* L1 1.3, revisione blocco 4 (A-3, A-4; owner A1-1 26/10/2026): la finestra del modello locale di questo PC, viva — `{ attuale,
     puoCrescere, cresci }` dal registro, solo per un modello `local:` del supervisore. Additivo: assente ⇒ il giro com'era. */
  finestraLocale = null,
  /* L1 1.3, revisione blocco 5 (A-4; owner 26/10 notte): il giro non ha la persona davanti (automazione, passo di Workflow, sotto-agente).
     Va all'adattatore: sul rifiuto del motore locale si riassume, non si riapre e non si chiede. Additivo: assente ⇒ come prima. */
  senzaPersona = false,
  /* OB-REV-03 (owner 15/10 sera): «nessuno davanti» al kernel, che toglie la guida «the tool pauses for an answer». Il registro lo
     metteva già nelle opzioni del giro (`session-registry.mjs`, `nessunoDavanti(voce)`), ma qui si perdeva: trovato nella revisione 5. */
  nessunoDavanti = false,
  /* R-34 parte 2 (30/10/2026): la porta della presenza del registro, al nucleo. Questa funzione inoltra i campi uno per uno: senza questa
     riga la porta si sarebbe persa qui, e il nucleo non avrebbe mai promosso una chiamata scritta come testo. Assente ⇒ come prima. */
  personaPresenteFn = null,
  /* Decisione 44: la promozione del testo libero, spenta di serie; il campo va al nucleo qui sotto */
  promuoviDalTesto = false,
  /* Owner 28/10/2026 (cache, punto 2): lo stato della cache del giro prima, dal registro. Additivo. */
  statoCachePrecedente = null,
  fasciaDiServizioFn = null, // modalità veloce: dal registro alla fetch del piano
  /* Revisione 6 della CLI (S2-2): lo scarto misurato nel giro prima, dal registro, sullo stesso filo. Additivo: assente ⇒ gli attrezzi. */
  scartoMisurato = null,
  /* Revisione 8 della CLI (N1): la stima degli schemi del giro che ha misurato lo scarto, dal registro, sullo stesso filo. Additivo. */
  stimaAttrezziMisurati = null,
  /* Revisione 7 della CLI (F6): la finestra per cui la sessione ha già detto «non entra», dal registro, sullo stesso filo. Additivo. */
  nonEntraDetto = null,
  /* R11-7 (revisione 11 della CLI): la finestra e la scala dell'ultimo rifiuto del fornitore per questo modello, dal registro. Additivo. */
  rifiutoNoto = null,
  /* R12-2 (revisione 12 della CLI): il codice del ripiego dal motore già detto in questa sessione e non guarito, dal registro. Additivo. */
  ripiegoDetto = null,
  controlloSpentoDetto = null, // CONTRATTO-CONTROLLO-SPENTO (29/10/2026): il controllo delle scritture spento già detto
  /* R13-2 (revisione 13 della CLI, 23/10/2026): le posizioni nella storia delle richieste non inviate che il motore del contesto ha già
     archiviato (il registro le TIENE nella storia, il kernel le sostituisce con una nota). Additivo: assente ⇒ nessuna. */
  richiesteNonInviate = null,
  /* Pezzo D del §4 (23/10/2026): il freno dei riassunti della sessione, il suo giro e il verdetto in attesa, dal registro, sullo stesso
     filo. Additivi: assenti ⇒ nessun freno, nessuna ricarica contata, nessun verdetto ereditato. */
  freno = null,
  /* R10-3 (revisione 10 della CLI): la copia del freno del registro, viva (una funzione), per il giro che la unisce alla sua */
  frenoVivo = null,
  versioneGiro = null,
  verdettoInAttesa = false,
  /* Pezzo E del §4 (23/10/2026): i riassunti veri della sessione (la loro stima, per la mediana S) e k, il fattore di sottostima, dal
     registro, sullo stesso filo. Additivi: assenti ⇒ S stimato dal tratto e k = 1 fino al primo numero vero. */
  riassuntiVeri = null,
  fattoreK = null,
  /* §4.2, regola N (owner 22/10/2026): «Invia come allegato» — `true` o una funzione del testo della richiesta (il registro), inoltrata
     com'è. Assente ⇒ una richiesta nuova che non entra ferma il giro con REQUEST_TOO_LARGE. */
  allegaSeTroppoGrande = false,
  /* 21/10/2026 (CLI): il modello che scrive i riassunti e la sua finestra, sullo stesso filo. Additivi: assenti ⇒ la conversazione. */
  modelloRiassunto = null,
  finestraRiassuntoToken = null,
  /* C6-bis (owner 28/10/2026): la riserva dei riassunti (id già risolto), la sua finestra, chi ha scelto il modello dei riassunti e la
     memoria della conversazione (`Map`). Additivi: assenti ⇒ il modello scelto e le regole di sempre. */
  riservaRiassunto = null,
  finestraRiservaToken = null,
  origineRiassunto = null,
  statoModelliRiassunto = null,
  /* 21/10/2026 (A1 + B1 dell'owner, contratto riga viva §4-§5): lo Skip della persona (un segnale per giro, dal registro) e i due
     orologi del riassunto atteso (l'ospite li cambia; assenti ⇒ quelli di serie dell'adattatore). Additivi. */
  segnaleSaltaRiassunto = null,
  /* 22/10/2026 (revisione avversaria, C): lo Skip della compattazione in corso, riarmato dal registro; letto al momento */
  saltaRiassuntoFn = null,
  riassuntoInattivitaMs = null,
  riassuntoTettoMs = null,
  /*
   * ⛔⛔⛔ 11/09/2026 — DOVE FINISCE UN FILE *GENERATO*, che non è dove il modello LEGGE.
   *
   * Difetto misurato sulla sessione `91ae0634` dell'owner: `document_create` rispondeva
   * `EPERM: operation not permitted, open 'C:\Qwen 3.8 ….pdf'`. Il PDF era corretto; falliva solo
   * la scrittura, e sempre alla RADICE DEL DISCO. La catena, per intero:
   *  1. la sessione nasce su `C:\Users\…\AVM-harness-desktop` con permesso «Read only»;
   *  2. l'owner alza il permesso a «Full access» (riga 2242 del suo `.jsonl`);
   *  3. `session-registry.mjs` ricalcola la cartella effettiva con `cartellaEffettivaPerPermessi`,
   *     che per «Full access» ritorna `parse(base).root` — cioè `C:\` (è VOLUTO: al kernel non si
   *     insegna un permesso nuovo, gli si consegna una cartella più larga);
   *  4. `creaFileWorkspace` scrive «alla radice del workspace» ⇒ `C:\<nome>.pdf`;
   *  5. Windows rifiuta. E non è un caso: la radice del volume di sistema è protetta da ACL che
   *     lasciano al gruppo Users creare CARTELLE ma non FILE (WinTips.org, «FIX: Write Access
   *     Denied on Drive C:\», e Microsoft Learn «Access Control: Understanding Windows File And
   *     Registry Permissions», letti l'11/09/2026) ⇒ nessun nome diverso può mai riuscire.
   *
   * ⛔ La cura NON è restringere «Full access» (allargare è la funzione, e il modello deve poter
   *   leggere tutto il disco). È separare le due domande, che finora erano una sola:
   *   **da dove si legge** (il workspace, largo quanto il permesso dice) e **dove si DEPOSITA un
   *   file appena generato** (la cartella da cui la sessione è partita, che l'owner ha scelto e
   *   che ha i suoi permessi). `cartellaCreazioni` è la seconda. Assente ⇒ è la prima, cioè
   *   esattamente il comportamento di prima per ogni chiamante che non la passa (tutti i test).
   *
   * ⭐ È anche la regola del minimo privilegio applicata al verso giusto: «un agente che deve solo
   *   leggere una cartella non ha bisogno di scrivere nella radice del filesystem» (Firecrawl,
   *   «AI Agent Sandbox: How to Safely Run Autonomous Agents in 2026», 11/09/2026).
   */
  cartellaCreazioni = null,
  /*
   * ⭐⭐⭐ PO-26 (owner 16/09 «PO-26 si», 24/09 «PO-26 intera, adesso») — DOVE vivono Libreria e Ricerca.
   *   Una FUNZIONE che restituisce (una promessa del) la radice dei dati generati del progetto, sotto cui
   *   stanno `.harness-ui-library/` e `.harness-ui-research/`. Il registro la dà (`datiDi(voce)`), il server
   *   la fa puntare alla cartella dati dell'app (`src/cartella-dati-progetto.mjs`).
   * ⛔ Una funzione e non un valore: si risolve solo quando un attrezzo della Libreria o il deposito del
   *   rapporto la usa, così il giro parte senza un `await` in più (chi chiama conta su RunStarted già nel
   *   buffer al ritorno). Assente ⇒ `cartella`, cioè il comportamento di prima per ogni chiamante che non la
   *   passa (i test, il banco).
   */
  cartellaDatiProgettoFn = null,
  /*
   * ⛔⛔ Blocco 26 (PO-26 per i registri dello sfondo, forma chiusa il 01/11/2026) — la radice dei dati del progetto sotto cui vanno i
   *   registri dei comandi in sottofondo (`<radice>/background/`), e i registri già scritti dalla SESSIONE (`registriSfondoFn`, dal
   *   giornale). Inoltrati al nucleo come `cartellaSfondo`/`registriSfondoFn` solo se ci sono: ⛔ NON si deducono da
   *   `cartellaDatiProgettoFn`, che nei test e nel banco è il progetto stesso (i registri finirebbero in `<progetto>/background/`).
   */
  cartellaSfondoFn = null,
  registriSfondoFn = null,
  allegatiConversazioneFn = null, // decisioni 43 e 47: gli allegati di questa conversazione (`allegatiDaEventi`), inoltrati al nucleo solo se ci sono
  vistaAllegatiFn = null, spazioAllegatiFn = null, // riga 8 (PC 0.2.7): la vista $TALOS_ALLEGATI e lo spazio degli allegati, inoltrati solo se ci sono
  onEvento, segnaleStop, messaggiIniziali, reasoning, contextHooks, onStoriaIniziale, ricostruisciContestoIniziale = false, mobile = false, senzaIstruzioniDelProgetto = false,
  /* ⛔ IST-REV-00/00b (bugfixer, 15/10/2026 notte): il registro mette questi campi (session-registry.mjs, `conCompattazione`) e qui
     in mezzo l'elenco esplicito li perdeva — lo stesso «cavo che mancava» di BUG-5 per `finestraToken`. Dal vivo sul 4176:
     l'istantanea mai accesa, e dal 24/09 (5ca876475) ogni giro dopo una compattazione ripartiva dalla storia INTERA
     (giro 2 a 30.273 token, ricompattato in primo piano per 13,6 s). Passati al motore solo se ci sono: la CLI non li passa. */
  recordCompattazioneIniziale = null, compattazioneIstantanea = false, compattazionePronta = null, compattazioneInArrivo = null,
  /* cache, punto 4 (owner 28/10/2026): passato al motore solo se acceso — l'elenco esplicito qui sotto lo perderebbe altrimenti (IST-REV-00) */
  riassuntoSicuroPerCache = false,
  /* C3 tappa 4 (owner 09/10): la PAUSA di una delega — l'attrezzo in volo finisce, il giro dopo non parte. Passata al motore
     solo se c'è (la CLI non la passa e non vede niente di diverso). */
  segnalePausa = null,
  /* Decisione 166, seconda forma (revisione del blocco UI R1): `() => boolean`, chi ha fermato. Passata al motore solo se c'è: senza, il
     motore non scrive la nota di fermata (la CLI che non la passa non vede niente di diverso). */
  fermataDallaPersona = null,
  /* L3-6 (13/10/2026) — C1, la scheda Contesto: `({ messages, tools, model }) => void`, il corpo che parte DAVVERO verso il
     fornitore. Il registro lo passava dal 10/10 e l'adattatore lo chiama se lo trova nell'input del motore, ma QUI in mezzo si
     perdeva: in produzione «l'ultima richiesta» non arrivava mai. Passato così com'è, solo se c'è (chi non lo passa non vede
     nessuna chiave nuova nell'input del motore). */
  onRichiestaSpedita = null,
  /* Stop per riga (owner 02/10/2026): `({ toolCallId, ferma }) => sgancia`, passata così com'è al motore. */
  registraComandoFermabile = null,
  /* A6-bis (08/10/2026): `({ toolCallId, codice, segnale }) => void`, l'uscita vera di un comando già sfondato; passata al motore. */
  segnalaUscitaSfondo = null,
  /* G02 (dalla lane CLI, e1f7eb363): l'identità con cui la CLI chiave il suo checkpoint; passata così com'è al motore. */
  checkpointSessionId = null, checkpointOperation = 'start',
  ambienteComandiFn,
  processOutputFn,
  processOutputReadFn,
  fallbackProviders = [], onCambioFornitore: depositaCambioFornitore,
  /* K3b (03/10/2026): la lingua dell'interfaccia, per l'istruzione della descrizione dei comandi; assente ⇒ italiano. */
  linguaInterfaccia = null,
  /* owner 28/10/2026: la lingua delle risposte ('auto'/assente = Automatica, o un codice) — il nucleo la mette nella riga di lingua. */
  linguaDelleRisposte = null,
  /* owner 28/10/2026: la lingua dell'ultimo messaggio (codice), quando chi lo manda la sa — il nucleo ne fa una nota in coda in Automatica. */
  linguaDelMessaggio = null,
  /* FE-003 (03/11/2026): il catalogo dei blocchi per il primo messaggio di sistema; lo decide chi ospita. */
  catalogoBlocchi = null,
  /* G-B2 (05/11/2026): `statoDeiBlocchi` della conversazione (+ `conversazione`), ricostruito da chi ospita dagli eventi salvati. */
  blocchiDellaConversazione = null,
  /* FE-008 (03/11/2026): i Passi; li decide chi ospita. */
  listaPassi = false,
  passiIniziali = null,
  onPassi = null,
  /*
   * ⛔⛔⛔ 02/09 — LEDGER-STREAMING-SCROLL-TERMINALE-2026-09-02.md, §6/§7.
   * L'etichetta del permesso della sessione ("Read only"/"Workspace
   * write"/"On request"/"Full access") — SOLO per dichiararla in
   * RunStarted.contesto, accanto a `modello` e `reasoning`. Nessuna
   * logica: la regola vive in `livelloAccesso`/`chiediApprovazioneFn`
   * (kernel). Perché: la sessione dell'owner è stata messa in "Read only"
   * da un altro client fra un giro e l'altro, l'attrezzo scrivi ha
   * rifiutato per "sola lettura" e la UI diceva ancora "Full access" —
   * nessun evento portava il permesso VERO del giro. Ora ogni giro lo
   * dichiara, e la cronologia lo mostra sotto la bolla utente.
   */
  permessi = null,
  /* richiesta CLI 15/10/2026: come l'OSPITE vuole che il modello legga il permesso del giro, se diverso dall'etichetta di `permessi`
     (la CLI manda sempre «On request» e applica il suo modo da sé: il modello in accesso pieno leggeva «On request» e rinunciava).
     Lo leggono SOLO la riga «Turn permission» del preambolo e la sua chiave; `RunStarted.contesto` e `livelloAccesso` restano su
     `permessi`. Codex fa lo stesso: dice al modello la politica DAVVERO in vigore (`prompts/src/permissions_instructions.rs:88`,
     «Developer fragment describing the active sandbox and approval policy»). Assente ⇒ identico a prima. */
  permessoPerIlModello = null,
  /* richiesta CLI 16/10/2026 notte: `() => boolean`, il Full access che l'ospite applica da sé (la CLI manda «On request» al kernel).
     Lo guarda `onDocumento` (un documento su un segreto). Assente ⇒ vale solo `livelloAccesso`. */
  accessoPienoDellOspite = null,
  modalitaOperativa = 'normale',
  strumentiEstesi, ricercaWeb,
  // C5 attrezzi differiti (17/10/2026): inoltrato al kernel com'è; assente ⇒ spento, come prima
  attrezziDifferiti,
  /* Ricerca a due porte (01/11/2026): `research_start` davanti (opzione dell'ospite) e la chiamata della persona al primo passo.
     Inoltrati com'è (lezione del 17/10: un'opzione nuova si porta lungo tutto il filo); assenti ⇒ come prima. */
  ricercaDavanti = false,
  chiamataIniziale = null,
  strumentiDaSoli = false, // lavoro 11 (29/11/2026): inoltrato com'è; assente ⇒ come prima
  // L1 (20/10/2026): la finestra del motore locale del PC per gli attrezzi davanti; inoltrata com'è, assente ⇒ come prima
  finestraPerGliAttrezzi = null,
  // ⭐ 04/9, R-03 — trasporto iniettato per la ricerca SENZA chiave (DuckDuckGo, `duckduckgo-search.mjs`): inoltrato al kernel com'è (parametro `richiediRicercaFn` di talosLavora), undefined per le fonti con chiave.
  richiediRicercaFn,
  /*
   * ⭐⭐⭐ 29/8 — FASE K, R2 planner costoso + editor economico. Stesso
   * principio di `ricercaWeb`/`reasoning`: inoltrato SENZA logica
   * propria — il pre-loop, il gate `livelloAccesso:'lettura'`, il
   * filtro read-safe degli attrezzi vivono TUTTI dentro
   * `talosHarness.mjs` (questo file non li duplica). `undefined` per
   * default (owner, 29/8: "Configurabile, nessun default forzato") —
   * PARITÀ, il loop resta quello di sempre, un modello solo.
   */
  modelloPlanner,
  /*
   * ⭐⭐⭐ 29/8 — FASE H, `generate_image`. A differenza di `ricercaWeb`:
   * SEMPRE definito (config.mjs, `parseImmagine` — un default onesto e
   * reale, mai `undefined`), perché `generate_image` non ha una
   * credenziale propria da mancare — riusa `chiave`, la stessa già
   * richiesta per far girare il modello di chat (senza quella la
   * sessione non parte affatto, vedi session-registry.avvia()). Questo
   * È il one-up dichiarato: zero secondo sistema di
   * configurazione provider.
   */
  immagine,
  /* L-1 del kit (owner 29/10/2026 sera): `() => string|null`, la base di OpenRouter scelta dalla persona (server.mjs) */
  baseImmaginiFn = null,
  generaImmagineFn = generaImmagineOpenRouterReale,
  persistGeneratedImageFn,
  removeGeneratedImageFn,
  /* Owner 27/10/2026, `view_image`: inoltrati com'è al nucleo (`onGuardaImmagine`, `vedeImmaginiFn`) — vedi `guarda-immagine-ospite.mjs` */
  guardaImmagineFn = null,
  vedeImmaginiFn = null,
  /* 0.2.4, blocco 6, giro 2 (giudice v2220): () => string[], le chiavi della persona dalla memoria dell'ospite; inoltrata com'è al nucleo */
  segretiConosciutiFn = null,
  /* 01/11/2026: inoltrata com'è al nucleo (`motoreInCaricamentoFn`), il punto della carta dell'arresto durante un'apertura */
  motoreInCaricamentoFn = null,
  /* Decisioni 57 e 144 (04/11/2026): inoltrata com'è al nucleo (`prezzoDelModelloFn`), il prezzo pubblicato per i dollari sulla carta della ricerca */
  prezzoDelModelloFn = null,
  /* Owner 27/10/2026, `local_page`: inoltrata com'è al nucleo; la conversazione l'ha già legata il registro */
  apriPaginaLocaleFn = null,
  /* Decisione 201 (04/11/2026), `browser_page`: inoltrata com'è al nucleo, già legata alla conversazione dal registro; e la pagina che il
     messaggio del giro riporta (`undefined` = il messaggio non porta il campo: telefono, CLI, un giro partito altrove). */
  leggiPaginaBrowserFn = null,
  paginaBrowser = undefined,
  /*
   * ⭐⭐⭐ 29/8 — FASE D, firma Ed25519 delle ricevute. Stesso principio di
   * `ricercaWeb` appena sopra: inoltrato SENZA logica propria a
   * `talosLavoraFn` — la decisione (dove vive la chiave) vive tutta in
   * `config.mjs`/`harness-receipt-keypair.mjs`.
   */
  firma,
  /*
   * ⭐⭐⭐ 28/8 — pillola permessi: entrambi opzionali, inoltrati SENZA
   * logica propria a talosLavoraFn (la decisione COSA rifiutare vive
   * tutta nel kernel, `verificaPermessoScrittura` — vedi la sua doc).
   * Questo file resta un adattatore, non un secondo posto dove la
   * regola potrebbe divergere in silenzio.
   */
  livelloAccesso, chiediApprovazioneFn,
  /*
   * ⭐⭐⭐ FASE B (28/8) — stesso principio di `livelloAccesso`/
   * `chiediApprovazioneFn`: inoltrato senza logica propria, la semantica
   * di ogni valore vive nel kernel (`verificaPermessoScrittura`).
   */
  permessiPerAttrezzo,
  /*
   * ⭐⭐⭐ 28/8 — FASE A (hook), piano `elegant-spinning-dongarra.md`.
   * Stesso principio di `livelloAccesso`/`chiediApprovazioneFn` appena
   * sopra: inoltrato SENZA logica propria, la decisione (quale hook
   * fidato blocca cosa) vive tutta in `costruisciHookFn`
   * (`session-registry.mjs`) e nel kernel (`talosHarness.mjs`). Prima
   * di questo commit `hookFn` veniva costruito da `session-registry.mjs`
   * ma MAI arrivava qui — silenziosamente ignorato, nessun errore:
   * il gap dichiarato in `LEDGER-FASE-A-HOOKS.md`, chiuso ora.
   */
  hookFn,
  /*
   * ⭐⭐⭐ FASE C (28/8) — sub-agenti, stesso principio di `hookFn` appena
   * sopra: inoltrato SENZA logica propria, la decisione (limiti di
   * concorrenza/profondità, isolamento) vive tutta in
   * `subagent-orchestrator.mjs` (session-registry.mjs) e nel kernel
   * (`talosHarness.mjs`). Lo stesso gap di `hookFn` prima di FASE A —
   * un parametro costruito dal chiamante ma mai arrivato fin qui — non
   * si ripete: aggiunto nello stesso commit del resto della fase.
   */
  onDelega,
  // C2b «Coordinazione» (08/10/2026): inoltrata SENZA logica come `onDelega`; assente ⇒ la delega va come prima
  coordinazioneFn,
  // G1 A1-nucleo (13/12/2026): inoltrata SENZA logica come coordinazioneFn; assente => nessun campo agente nella delega
  agentiDelegaFn,
  chiediDomandaFn,
  // CLI 6b (02/10/2026): inoltrato senza logica, come `chiediDomandaFn`.
  figliaChiedeAllaPersona,
  // owner 14/10/2026 («Se lo chiedi tu, vale»): interruttore del confine dei dati, inoltrato senza logica (confine-dati.mjs).
  fileAdottatiDallaPersona,
  // owner 15/10/2026: il testo scritto dalla persona in questo giro, dal registro; inoltrato senza logica (talosHarness.mjs).
  testoDellaPersona,
  /* /goal G5 (owner 15/10/2026, «8 giri»): il tetto dei giri di QUESTA sessione — oggi solo il confutatore dell'obiettivo. Inoltrato
     senza logica al parametro del kernel che lo regge (`_giriMassimiInterno`); assente ⇒ il kernel come sempre. */
  giriMassimi = null,
  // 24/09/2026, decisioni owner 36-39: il canale della scelta sul piano, inoltrato SENZA logica come `chiediDomandaFn`.
  presentaPianoFn,
  agentRole, askParentFn, answerChildQuestionFn, askChildFn, answerParentQuestionFn, onWorkflowPlanPropose, listChildrenFn, stopChildFn,
  steerChildFn = null, continueChildFn = null, // G1 A2b: steer and continue of a direct child, desktop only (null ⇒ the kernel of before)
  pauseChildFn = null, resumeChildFn = null, retryChildFn = null, // C3 tappa 4 (retry: decisione 198): pausa e ripresa dei figli, inoltrate al motore
  // D1 «Come Claude» (24/09/2026): inoltrati SENZA logica, come gli altri: il modo del padre letto a ogni chiamata e le figlie vive all'avvio.
  modalitaOperativaCorrenteFn, figliViviAllAvvio,
  permessiCorrentiFn, // C2-a (07/10/2026): i permessi della catena letti a ogni chiamata, inoltrati senza logica come il modo
  /*
   * ⭐⭐⭐ FASE D (28/8) — coda messaggi su una sessione IN CORSO. Stesso
   * principio di `hookFn`/`onDelega`: inoltrato SENZA logica propria, la
   * coda vera (FIFO, `voce.codaMessaggi`) vive in `session-registry.mjs`.
   * Stesso gap da non ripetere: un parametro costruito dal chiamante ma
   * mai arrivato fin qui — aggiunto nello stesso commit del resto della
   * fase, non un secondo giro.
   */
  codaMessaggiFn,
  cartellaPagineWeb, // politica di taglio di `naviga` (owner 01/10/2026): la cartella delle pagine della sessione, inoltrata com'è al kernel
  cartellaIncollati, // §4.2 regola K (owner 22/10/2026): la cartella delle copie intere delle richieste accorciate, inoltrata com'è
  cartellaUscite, // M8 (owner 11/12/2026): la cartella delle uscite lunghe salvate intere, inoltrata com'è
  ricercheInCorso, // F001b (owner 01/10/2026): il registro delle ricerche che continuano della sessione, inoltrato com'è al kernel
  percorsiBloccatiFn, // owner 27/10/2026: le cartelle bloccate per il dispositivo del giro, inoltrate tal quali al kernel
  preferenzeWslFn, consensiSessione, // F009 (owner 01/10/2026): preferenza utente WSL e consenso root della sessione, inoltrati tal quali al kernel
  casaLinuxSessione, // Fase B (owner 01/10/2026): la casa Linux della sessione, inoltrata com'è al kernel
  registroLetture, // T25/B09: il registro delle letture della SESSIONE, inoltrato com'è al kernel (assente ⇒ il kernel ne crea uno per il giro)
  /*
   * ⭐⭐⭐ FASE N, ottavo sistema (30/8) — Deep Research, "fetta onesta".
   * Stesso principio ESATTO di `hookFn`/`onDelega`/`codaMessaggiFn`
   * sopra: inoltrati SENZA logica propria — gli 8 thin delegate verso
   * `research-orchestrator.mjs` vivono tutti in `session-registry.mjs`
   * (avviaESegui), questo file li passa soltanto fino a `talosLavoraFn`.
   * Stesso gap da non ripetere: aggiunti nello stesso commit del resto
   * della fase, non un secondo giro.
   */
  onRicercaLista, onRicercaAvvia, onRicercaLeggi, onRicercaRinomina,
  onRicercaPausa, onRicercaRiprendi, onRicercaAnnulla, onRicercaElimina,
  /*
   * ⭐ 27/09/2026, decisione owner (`decisioni-owner-capacita-sezioni-27-09`) — due letture che solo il registro sa fare, e
   *   che questo file inoltra dentro `onLetturaSezione`: `onRicercaCerca` (le ricerche di QUESTO progetto) e
   *   `conversazioniFn` (le altre sessioni: Board e Conversazioni). Assenti = l'attrezzo lo dice, non inventa.
   */
  onRicercaCerca, conversazioniFn,
  /*
   * ⛔⛔ F-012 (piano 0.1.19 §1.5, 28/09) — il canale dei TRE attrezzi dei run dei Workflow
   *   (`workflow_status`/`workflow_output`/`workflow_control`). Questo file NON aggiunge logica,
   *   inoltra e basta (come conversazioniFn): lo compone il server (`creaOnWorkflowFn`) e lo
   *   lega alla sessione il registro (`rootSessionId`). Assente = il kernel non li offre.
   */
  onWorkflowFn,
  /* G1 flows L2, card 029 round 4 (18/12/2026, live test BLOCKER): the host of workflow_run/workflow_guide, forwarded as is (the
     registry gives it only to a root with TALOS_FLUSSI_DEL_PROGRAMMA on). Without this line the kernel never offered workflow_run. */
  onFlussoFn,
  /* Automazioni a due porte (08/10/2026): il canale degli attrezzi `automation_*`, inoltrato com'è (lo lega il registro). */
  onAutomazioneFn,
  /* 0.1.25 (owner 09/10/2026): il canale degli attrezzi `provider_*` (fornitori esclusi), inoltrato com'è (lo lega il registro). */
  onFornitoriFn,
  // Fase 8 «Impostazioni dalla chat» (owner 01/11/2026): il canale di `app_settings`, inoltrato com'è (lo lega il registro)
  onImpostazioniFn,
  // /goal G6 (owner 15/10/2026): la seconda porta dell'obiettivo, inoltrata com'è (src/obiettivo/per-il-modello.mjs)
  onObiettivoFn,
  // R5.11 (owner 18/10/2026): annullare le modifiche ai file dalla chat, inoltrato com'è (lo lega il registro)
  onAnnullaFileFn,
  // R-26 B (owner 29/10/2026 notte): che cosa ha scritto l'agente nel progetto, per il kernel che protegge il lavoro della persona
  lavoroDellAgenteFn,
  // «Segnala un problema» (owner 29/10/2026): la bozza di `report_problem`, inoltrata com'è (lo lega il registro)
  onSegnalazioneFn,
  // Centro assistenza (owner 01/11/2026): la guida di TALOS per `talos_help`, inoltrata com'è (la passa il registro)
  aiutoTalos,
  // R5.12 (owner 18/10/2026): i telefoni collegati dalla chat, inoltrato com'è (lo lega il registro)
  onTelefoniFn,
  /* 04/11/2026 (decisione 129, passo 5 del computer use): i luoghi di «Consenti sempre» e l'attrezzo `computer_use`, inoltrati com'è
     (li lega il registro, solo alla radice con qualcuno davanti e l'interruttore acceso) */
  onLuoghiFn,
  onComputerUseFn,
  /*
   * ⛔⛔ Rilievo 3 (piano 0.1.19 §1.7, 28/09) — il canale di `request_plan_mode`: inoltrato così
   *   com'è (il registro lo costruisce: accoda il cambio del modo, la patch va a fine giro).
   */
  onRichiestaPianoFn,
  /*
   * ⭐⭐⭐⭐ L8 (12/09/2026) — il compositore del record del rapporto della ricerca
   * approfondita. Inoltrato SENZA logica propria, come tutto il resto in questo file: lo
   * costruisce `research-orchestrator.componiRapportoRicerca` (che usa `src/research/report.mjs`)
   * e lo usa il kernel dentro `research_deposit`. Assente ⇒ il deposito scrive il testo così
   * com'è, cioè il comportamento di prima di oggi.
   */
  componiRapportoRicercaFn,
  /*
   * ⭐⭐⭐⭐ L9 (12/09/2026) — la ricerca approfondita: la cache della corsa e la finestra di
   * pagina. Inoltrati SENZA logica propria, come `componiRapportoRicercaFn` qui sopra: chi li
   * costruisce è `research-orchestrator.mjs`, chi li usa è il kernel dentro `web_search` e
   * `naviga`. Assenti (ogni sessione che non è una ricerca, il banco, i test) ⇒ comportamento
   * bit-per-bit di ieri.
   */
  cacheWeb,
  onPaginaLetta,
  /*
   * ⭐⭐⭐ 29/8 — FASE E, seconda meta'. Stesso principio di
   * `hookFn`/`onDelega`/`codaMessaggiFn` sopra: inoltrato SENZA logica
   * propria — la scoperta/trust/connessione vive tutta in
   * `mcp-session.mjs`/`mcp-registry.mjs`.
   *
   * ⛔⛔⛔ A differenza di quei tre, PERO', qui c'e' un vero lavoro da
   * fare in QUESTO file (non solo un pass-through): connettersi a un
   * server MCP e' I/O asincrono, e i tool MCP devono essere pronti
   * PRIMA della prima chiamata al modello (dentro talosLavoraFn) — ma
   * DOPO RunStarted (riga 199, gia' sincrono prima di questo). Questo
   * e' esattamente il punto giusto: gia' dentro il corpo async di
   * avviaSessione, gia' dopo RunStarted, gia' prima di talosLavoraFn.
   * Non serve toccare session-registry.mjs (avvia()/avviaLibero()
   * restano sincrone) ne' i 110 punti che chiamano quelle due funzioni
   * nei test — investigato PRIMA di scrivere, non assunto (vedi
   * elegant-spinning-dongarra.md, FASE E).
   *
   * `cartellaTrustMcp` ASSENTE (ogni test esistente, e — finche'
   * session-registry.mjs non lo passa — ogni sessione reale di oggi)
   * ⇒ ZERO lavoro nuovo: nessuna I/O, toolMcp/chiamaToolMcpFn restano
   * `undefined`, comportamento bit-per-bit quello di oggi. Stessa
   * garanzia gia' data per ogni altro parametro di questa lista.
   */
  cartellaTrustMcp,
  /* ⛔ 02/10/2026 — elicitation MCP: chi risponde alle richieste dei server (il registro, solo se c'è una persona). */
  onElicitazioneMcp,
  preparaToolMcpPerSessioneFn = preparaToolMcpPerSessioneReale,
  /*
   * ⭐⭐⭐ 29/8 — FASE F (Skills). Piu' semplice di toolMcp sopra: una
   * skill e' testo, nessuna connessione da preparare. ⛔ Riga 117 L2 (16/12/2026): le skill delle cartelle nuove passano
   * dall'impronta fidata del progetto (`cartellaTrustSkill`, sotto); quelle delle cartelle di sempre restano coperte dalla
   * fiducia della cartella (giudice 16/12 21:03). Chiamata SEMPRE (non dietro un
   * flag come cartellaTrustMcp): caricaSkill({cartella}) e' gia'
   * economica sul percorso comune ("nessuna .harness-ui-skills/") —
   * un solo tentativo di lettura cartella che fallisce con ENOENT,
   * stesso costo di leggiContestoWorkspaceFn poco sotto. Iniettabile
   * per i test (mai una vera lettura disco nella suite unitaria).
   */
  caricaSkillDisponibiliFn = caricaSkillReale,
  /* Riga 117 L2: dove sta il registro delle impronte fidate delle skill. Assente ⇒ solo le skill delle cartelle di sempre. */
  cartellaTrustSkill,
  /*
   * ⭐⭐⭐ 29/8 — FASE G (Plugin system). Stesso gate esplicito di
   * `cartellaTrustMcp` sopra (a differenza di `caricaSkillDisponibiliFn`,
   * sempre chiamata): un tool di plugin ESEGUE un comando locale, e un
   * hook di plugin intercetta il ciclo dell'agente — entrambi la
   * stessa categoria di rischio di un server MCP o di un hook
   * standalone, mai testo inerte come una skill. Assente (ogni test
   * esistente, e — finché session-registry.mjs non lo passa — ogni
   * sessione reale di oggi) ⇒ ZERO lavoro nuovo, stessa garanzia già
   * data per `cartellaTrustMcp`.
   *
   * ⛔ A differenza di MCP: nessun `chiudiPlugin()` nel `finally` sotto
   * — un tool di plugin non apre una connessione persistente, spawna
   * ON DEMAND ad ogni chiamata (vedi `plugin-session.mjs`), zero
   * risorsa da rilasciare a fine run.
   */
  cartellaTrustPlugin,
  preparaToolPluginPerSessioneFn = preparaToolPluginPerSessioneReale,
  eseguiHookFn = eseguiHookReale,
  talosLavoraFn = talosLavoraReale,
  leggiContestoWorkspaceFn = leggiContestoWorkspaceReale,
  // ⭐ P-13 (10/09) — iniettabili per le prove, come ogni altro *Fn qui: nessun test deve
  // camminare un albero vero per provare l'ordine degli eventi.
  contestoDelProgettoFn = contestoDelProgettoReale,
  aggiornamentoInCodaFn = aggiornamentoInCodaReale,
  creaFiltroGitignoreFn = creaFiltroGitignoreReale,
  salvaArtefattoFn = salvaArtefattoReale,
  /*
   * ⛔⛔⛔ 06/9, owner: «con i modelli a chiave API gli artefatti vengono creati, ma non salvati
   * nella libreria». Vero, e peggio di così: non erano salvati DA NESSUNA PARTE. `artifact-store.mjs`
   * li tiene in una Map in memoria — dichiarato nella sua doc, «non sopravvive a un riavvio del
   * server» — quindi un artefatto spariva al primo riavvio e non compariva mai in Libreria.
   * Un artefatto è lavoro prodotto per la persona, non un'anteprima: si salva dove lo ritrova.
   * La Map resta com'è (serve a servire la rotta senza toccare il disco a ogni apertura); qui si
   * aggiunge la copia durevole, nella Libreria del progetto.
   */
  salvaVoceLibreriaFn = salvaVoceLibreriaReale,
  generateTalosDocumentFn = generateTalosDocumentReale,
  verifyTalosDocumentFn = verifyTalosDocumentReale,
  creaFileWorkspaceFn = creaFileWorkspaceReale,
  /*
   * ⭐⭐⭐ 29/8 — FASE N (Libreria), prima fetta. Stesso principio di
   * `caricaSkillDisponibiliFn`: SOLO i quattro punti di contatto I/O
   * con `library-store.mjs` sono iniettabili (per i test — mai un vero
   * filesystem mockato altrove, il modulo stesso è già testato per
   * conto suo). `impaginaVoci`/`cercaVoci`/`creaCursoriLibreria` sono
   * PURE — usate direttamente, mai iniettate: non c'è I/O da fingere.
   * Nessun gate/trust (stesso motivo di `caricaSkillDisponibiliFn`:
   * una voce di Libreria è un file locale come un altro, non un
   * comando o una connessione — vedi la doc in library-store.mjs).
   */
  elencaVociFn = elencaVociReale,
  elencaVociConTestoFn = elencaVociConTestoReale,
  leggiVoceFn = leggiVoceReale,
  aggiungiVersioneFn = aggiungiVersioneReale,
  elencaVersioniFn = elencaVersioniReale,
  /*
   * ⛔ 14/09 (F03 della review) — la porta BINARIA della Libreria, sorella di `leggiVoceFn`. Non è un doppione:
   * `leggiVoce` legge in utf8 tutto ciò che non è un'immagine ed è giusta così (serve al MODELLO, che vuole testo),
   * mentre qui i byte devono restare byte. Vedi la doc di `leggiBytesVoce` in `library-store.mjs`.
   */
  leggiBytesVoceFn = leggiBytesVoceReale,
  origineVoceFn = origineVoceReale,
  /*
   * ⭐⭐⭐ 29/8 — FASE N, seconda fetta (mutazioni). Stesso principio
   * appena sopra: solo i punti di contatto I/O sono iniettabili
   * (`rinominaVoceFn`/`eliminaVoceFn`); `trovaVoceLibreria` è PURA,
   * usata direttamente. `library_export` non ha un I/O tutto suo —
   * compone `leggiBytesVoceFn` (già iniettabile sopra) con
   * `creaFileWorkspaceFn` (già iniettabile per onDocumento/onImmagine,
   * riuso diretto, nessuna funzione nuova per "scrivi un file nel
   * workspace").
   */
  rinominaVoceFn = rinominaVoceReale,
  eliminaVoceFn = eliminaVoceReale,
  /*
   * ⭐ (16/09/2026) — la porta del LOTTO per library_delete (richiesta owner): sorella di
   * `eliminaVoceFn`, stessa forma contrattuale, iniettabile per gli stessi motivi.
   */
  eliminaVociFn = eliminaVociReale,
  /*
   * ⭐⭐⭐ 29/8 — FASE N, terza fetta (library_context_policy_update).
   * Stesso principio dei punti I/O sopra: solo leggiPoliticaFn/
   * scriviPoliticaFn iniettabili — creaRicevutaPolitica/
   * ricordaRicevutaPolitica sono PURE (nessuna I/O da fingere).
   */
  leggiPoliticaFn = leggiPoliticaReale,
  scriviPoliticaFn = scriviPoliticaReale,
  /*
   * ⭐⭐⭐ FASE N, quarto sistema (30/8) — Notes. `cartellaNote`: GLOBALE,
   * non `cartella` (il workspace di QUESTA sessione) — una nota non è
   * un artefatto di un progetto, vedi la doc in notes-store.mjs. Stesso
   * pattern di threading di `cartellaTrustHook`/`cartellaTrustMcp`/
   * `cartellaTrustPlugin`: nessun default QUI, il default reale vive in
   * session-registry.mjs. Nessun gate di fiducia (come le skill/Libreria
   * di lettura): una nota è un file locale dell'owner, non un comando o
   * una connessione.
   */
  cartellaNote,
  elencaNoteFn = elencaNoteReale,
  creaNotaFn = creaNotaReale,
  aggiornaNotaFn = aggiornaNotaReale,
  eliminaNotaFn = eliminaNotaReale,
  leggiNotaFn = leggiNotaReale,
  /*
   * ⭐⭐⭐ FASE N, quinto sistema (30/8) — Tasks. Stesso pattern ESATTO di
   * cartellaNote/elencaNoteFn appena sopra: GLOBALE, nessun default
   * QUI (il default reale vive in session-registry.mjs).
   */
  cartellaAttivita,
  elencaAttivitaFn = elencaAttivitaReale,
  creaAttivitaFn = creaAttivitaReale,
  completaAttivitaFn = completaAttivitaReale,
  aggiornaAttivitaFn = aggiornaAttivitaReale,
  eliminaAttivitaFn = eliminaAttivitaReale,
  leggiAttivitaFn = leggiAttivitaReale,
  /*
   * ⭐⭐⭐ FASE N, sesto sistema (30/8) — Memory. Stesso pattern ESATTO
   * di cartellaAttivita/elencaAttivitaFn appena sopra: GLOBALE, nessun
   * default QUI. `cercaMemorieFn` è PURA (mai iniettata: non c'è I/O
   * da fingere), stesso trattamento di `impaginaVociLibreria`.
   */
  cartellaMemoria,
  elencaMemorieFn = elencaMemorieReale,
  creaMemoriaFn = creaMemoriaReale,
  aggiornaMemoriaFn = aggiornaMemoriaReale,
  eliminaMemoriaFn = eliminaMemoriaReale,
  leggiMemoriaFn = leggiMemoriaReale,
  /*
   * ⭐⭐⭐⭐ FASE N, nono e ultimo sistema (30/8) — Tool Forge. Stesso
   * pattern ESATTO di cartellaMemoria/elencaMemorieFn appena sopra:
   * GLOBALE (nessun default QUI, il default reale vive in
   * session-registry.mjs — vedi la doc in tool-forge-store.mjs sul
   * perché GLOBALE come Notes/Tasks/Memory).
   */
  cartellaForge,
  elencaToolForgiatiFn = elencaToolForgiatiReale,
  installaToolForgiatoFn = installaToolForgiatoReale,
}) {
  const threadId = randomUUID();
  const runId = randomUUID();
  segnaTappa(runId, null, 'sessione-inizio');

  /*
   * ⭐ Il pannello "Ambiente" del Context Rail — prima statico/demo (§1.3 del
   * piano). `branch` è onestamente `null` per ogni task di progetti/ (nessuno
   * è un repository git, vedi workspace-context.mjs) — non un difetto qui.
   * ⛔ Letto PRIMA di RunStarted apposta: un fallimento di `git` (comando
   * assente, permessi) non deve mai impedire l'avvio della sessione — per
   * questo leggiContestoWorkspace non lancia mai, anche se questo file non
   * lo intercetta con un try/catch: la garanzia vive nella funzione stessa.
   */
  /*
   * ⭐ La cartella dove si DEPOSITA un file generato — vedi la doc di `cartellaCreazioni` in testa
   *   a questa funzione. Senza il parametro è `cartella`: il comportamento di prima, invariato.
   */
  const cartellaPerCreare = cartellaCreazioni || cartella;
  /*
   * Il Full access di ADESSO, per document_create e library_export (file di controllo e segreti), o quello dell'ospite (la CLI,
   *   16/10 notte). Viene dal livello VIVO della catena, `permessiCorrentiFn`, lo stesso che il kernel rilegge a ogni chiamata di
   *   attrezzo (C16) e che il cancello di `scrivi` legge con `catenaInAccessoPieno` (session-registry): per una figlia è già il
   *   livello di tutti gli antenati, per la radice quello salvato adesso nella cartella.
   * ⛔ Revisori del giro 2 della cura alias (08/11/2026, ALTO, tutti e tre): qui si leggeva `livelloAccesso`, la stringa FISSATA
   *   all'avvio del giro, e il commento diceva «letto a ogni chiamata». Misurato sul filo vero: partita in Accesso pieno e abbassata
   *   a Workspace write a giro vivo, document_create scriveva CLAUDE.md e accodava ad AGENTS.md con 0 carte, library_export copiava
   *   CLAUDE.md, e il rifiuto dei segreti lasciava accodare credentials.json (buco già nelle versioni uscite, giudice 00:37, E);
   *   una figlia nata in Accesso pieno sotto un padre abbassato faceva lo stesso.
   * ⛔ Un lettore vivo che lancia o non dà una parola NON apre (come il `catch` del kernel e «un anello illeggibile non apre niente»
   *   di `catenaInAccessoPieno`). Senza `permessiCorrentiFn` (livello d'avvio assente, chiamanti diretti) vale la stringa d'avvio,
   *   come prima. Nei due versi: un rialzo a Accesso pieno a giro vivo apre da subito, come per `scrivi`.
   *   Hermes rilegge il modo delle approvazioni a ogni passaggio del cancello (`hermes-agent-2026-11-01/tools/approval.py:998`) e
   *   l'elenco permanente a ogni controllo (`:359`).
   */
  const inAccessoPieno = () => {
    let livello = livelloAccesso;
    if (typeof permessiCorrentiFn === 'function') {
      try {
        const correnti = permessiCorrentiFn();
        livello = typeof correnti?.livelloAccesso === 'string' ? correnti.livelloAccesso : null;
      } catch {
        livello = null;
      }
    }
    if (typeof livello === 'string' && livelloLetto(livello) === 'accesso-pieno') return true;
    if (typeof accessoPienoDellOspite !== 'function') return false;
    try { return accessoPienoDellOspite() === true; } catch { return false; }
  };
  const solaLetturaDelega = delegaLimitata(task);
  /** PO-26 — la radice di Libreria e Ricerca del progetto (vedi `cartellaDatiProgettoFn` in testa). */
  const cartellaDatiDelProgetto = typeof cartellaDatiProgettoFn === 'function'
    ? () => Promise.resolve().then(() => cartellaDatiProgettoFn())
    : async () => cartella;
  /*
   * ⛔ Il pannello File e la scheda Review mostrano un percorso RELATIVO AL WORKSPACE: se il file
   *   è stato depositato altrove (cioè `cartellaPerCreare !== cartella`), il solo nome sarebbe una
   *   bugia — punterebbe alla radice del workspace, dove il file non c'è. Si ricalcola davvero.
   *   Quando il deposito è FUORI dal workspace `relative` produce un percorso con `..`: la si
   *   lascia passare com'è (è onesta) invece di inventare un percorso interno che non esiste.
   */
  const percorsoNellAlbero = (nome) => (
    cartellaPerCreare === cartella
      ? nome
      : percorsoRelativo(cartella, joinPercorso(cartellaPerCreare, nome)).split(separatorePercorso).join('/')
  );
  const contestoWorkspace = await leggiContestoWorkspaceFn({ cartella, progetto: task?.progetto ?? null });
  const contesto = {
    ...contestoWorkspace,
    /* CLI 0.7.2, giudice v2998 cond. 1 (01/12/2026): il modello che va DAVVERO sul filo (un id ritirato salvato è già al sostituto,
       `separaFonteModello`); `modello` resta com'è per il preambolo e per ciò che la sessione ha salvato. */
    modello: modelloSulFilo(modello),
    reasoning: reasoning ?? null,
    permessi: permessi ?? null,
    ...(senzaIstruzioniDelProgetto === true ? { senzaIstruzioniDelProgetto: true } : {}), // si vede nella traccia del giro (Frontend, 02/11)
    modalitaOperativa,
    /* 26/10/2026 (allegati apribili, revisione A-F1): la cartella di PARTENZA, dove stanno i file della chat (`cartellaPerChatFile`), quando
       non è la radice dei permessi (Accesso pieno da un progetto: radice = il disco). Assente quando coincide: la finestra usa `cartella`. */
    ...(cartellaPerCreare !== cartella ? { cartellaBase: cartellaPerCreare } : {}),
    /* ⛔ 24/09/2026, decisione owner 36 — in questo giro il piano si presenta con l'attrezzo (e si approva sulla sua scheda):
       lo schermo non deve fabbricare un «piano proposto» dal testo finale. Presente solo quando è vero. */
    ...(modalitaOperativa === 'piano' && agentRole !== 'child' && typeof presentaPianoFn === 'function'
      && Array.isArray(strumentiEstesi) && strumentiEstesi.includes('present_plan') ? { pianoConAttrezzo: true } : {}),
  };

  onEvento(runStarted({ threadId, runId, input: task, contesto }));

  /*
   * ⛔⛔⛔ P-13 (10/09) — L'ELENCO DEI FILE, e perché sta ESATTAMENTE qui.
   *
   * IL DIFETTO, misurato il 22/08: l'attrezzo `elenca` arriva a profondità 2; i 106 percorsi dei
   * task del corpus `storia` stanno a profondità 4-6, ZERO a profondità ≤2; e 35 consegne su 35
   * non nominano nessun file. Il modello non può risolverli — non per bravura: non li VEDE.
   *
   * ⛔ IL PUNTO NON È UNA PREFERENZA, È UNA MISURA. Il primo tentativo agganciava questo in
   *   `session-registry.mjs`, dentro `avviaESegui`: un solo tick di ritardo lì fa cadere 148
   *   test su 2084, perché `avviaSessione` emette RunStarted come sua PRIMA riga e chi chiama
   *   conta su quell'evento già nel buffer al ritorno (la riga 2245 di quel file lo dice a
   *   chiare lettere). Qui invece siamo DOPO RunStarted e PRIMA di talosLavoraFn — lo stesso
   *   posto, e per la stessa ragione, dove già vivono MCP (sotto), Skills e Plugin.
   * ⛔ E SE FALLISCE NON SI FERMA NIENTE: stesso principio delle Skills poche righe sotto —
   *   una sessione che non parte perché non si sono potuti elencare i file sarebbe una cura
   *   molto peggiore della malattia.
   * ⭐ Al kernel arriva una STRINGA già pronta: `contesto-del-progetto.mjs` tiene la cache per
   *   cartella (39 ms la prima volta su questo repo, 2 ms dopo — misurato), e la stabilità di
   *   quella stringa è ciò che fa prendere la cache del fornitore: costa un sesto e prende
   *   dalla terza chiamata (22/08, 16.768 token su 16.811 letti dalla cache).
   */
  let testoContestoProgetto;
  let sospettoDelContesto = null; // F-027, estensione: il sospetto del preambolo, se arriva al modello in questo giro
  try {
    /*
     * ⛔ I DUE CONTRATTI, e non è pignoleria: `contestoDelProgetto` chiama `creaFiltro(radice)`
     *   con una STRINGA; `creaFiltroGitignore` vuole `{radice}`. Passata la stringa nuda, Node
     *   lancia ERR_INVALID_ARG_TYPE, il catch là dentro lo scambia per un .gitignore illeggibile
     *   e l'elenco esce SENZA FILTRO. Trovato dal vivo il 10/09 sulla cartella vera: 1500
     *   percorsi troncati e 25.163 token invece di ~6.500, con dentro i file di log. Non un
     *   errore visibile: un elenco che sembra funzionare e costa quattro volte tanto.
     */
    const preambolo = await contestoDelProgettoFn({
      cartella,
      creaFiltro: (radice) => creaFiltroGitignoreFn({ radice }),
      /*
       * ⭐ BC-07 — I TRE VALORI CHE ENTRANO NEL PREAMBOLO e che possono cambiare senza che il
       *   disco cambi: cartella, permesso del giro, modello. Sono anche la chiave della cache in
       *   `contesto-del-progetto.mjs`, e per questo il prefisso resta byte-identico fra due
       *   messaggi consecutivi e cambia SOLO quando uno dei tre cambia davvero.
       * ⛔ `permessi` e' l'ETICHETTA gia' calcolata per RunStarted.contesto (02/09): la stessa
       *   che la persona vede nella pillola. Due nomi diversi per lo stesso permesso — uno a
       *   schermo e uno nel prompt — sarebbero due verita' da tenere allineate a mano.
       */
      permesso: rigaDelPermessoPerIlModello(permessoPerIlModello) ?? permessi ?? null,
      modello: modello ?? null,
      /* L1 (owner 20/10/2026 sera, «Sì, dire dove girano»): sul desktop la piattaforma VERA la dice il kernel nella nota «dove sei»
         (`doveNelPrompt`, qui sotto), perché la casa Linux si decide a ogni giro; «Piattaforma: win32» mentiva con gli attrezzi in
         Linux. La sessione mobile tiene la riga di prima. */
      piattaforma: mobile ? process.platform : null,
      ...(senzaIstruzioniDelProgetto === true ? { senzaIstruzioni: true } : {}),
    });
    testoContestoProgetto = preambolo?.testo;
    /* F-027, estensione (owner 03/10/2026): il sospetto della mappa o della scheda va al kernel SOLO se il preambolo arriva al
       modello in questo giro — sessione nuova o ricostruita (lo mette il kernel in testa), oppure aggiornamento in coda (qui sotto). */
    const preamboloInTesta = !(Array.isArray(messaggiIniziali) && messaggiIniziali.length > 0) || ricostruisciContestoIniziale === true;
    if (preamboloInTesta) sospettoDelContesto = preambolo?.sospetto ?? null;

    /*
     * ⛔⛔⛔ IL CONTESTO SI APPENDE, NON SI RISCRIVE — e qui sta la differenza fra le due cose.
     *
     * Su una sessione FRESCA il kernel mette il preambolo in testa (subito dopo le istruzioni) e
     * non lo tocca piu'. Su un SEGUITO (`messaggiIniziali` pieno) il kernel lo IGNORA del tutto:
     * il prefisso e' gia' dentro la conversazione salvata, e riscriverlo la' significherebbe
     * invalidare tutto cio' che sta dopo — la lookup della cache lavora sul prefisso INTERO fino
     * al breakpoint, non sul singolo blocco (Claude Platform Docs, «Prompt caching», letto
     * 11/09/2026: «Cache hits require 100% identical prompt segments»).
     * ⇒ Se nel frattempo e' cambiato qualcosa (un `WorkspaceChanged` ha invalidato la mappa, un
     *   `AGENTS.md` e' stato salvato, il permesso del giro e' cambiato), il preambolo nuovo si
     *   APPENDE IN CODA dichiarando che sostituisce. Se non e' cambiato niente, non si appende
     *   niente: zero token.
     * ⛔ Il confronto non tiene nessuno stato in memoria: legge dalla conversazione stessa che
     *   cosa il modello ha davvero davanti (`preamboloVistoDa`). Una mappa in memoria mentirebbe
     *   dopo un riavvio del server, e la conversazione salvata no.
     */
    if (!ricostruisciContestoIniziale && Array.isArray(messaggiIniziali) && messaggiIniziali.length > 0 && testoContestoProgetto) {
      const coda = aggiornamentoInCodaFn({ storia: messaggiIniziali, testo: testoContestoProgetto });
      if (coda) {
        messaggiIniziali = [...messaggiIniziali, { role: 'system', content: coda }];
        sospettoDelContesto = preambolo?.sospetto ?? null;
      }
    }
  } catch {
    // ⭐ nessun preambolo: si parte esattamente come prima di BC-07, zero differenza per la sessione.
  }

  /*
   * ⭐⭐⭐ 29/8 — FASE E: DOPO RunStarted (sincrono, sopra), PRIMA di
   * talosLavoraFn (sotto) — vedi la doc sul parametro `cartellaTrustMcp`.
   */
  let toolMcp;
  let chiamaToolMcpFn;
  let chiudiMcp = async () => {};
  if (cartellaTrustMcp && !solaLetturaDelega) {
    segnaTappa(runId, null, 'mcp-inizio');
    const preparato = await preparaToolMcpPerSessioneFn({ cartella, cartellaTrust: cartellaTrustMcp, ...(typeof onElicitazioneMcp === 'function' ? { onElicitazione: onElicitazioneMcp } : {}) });
    toolMcp = preparato.toolMcp;
    chiamaToolMcpFn = preparato.chiamaToolMcpFn;
    chiudiMcp = preparato.chiudiTutti;
    segnaTappa(runId, null, 'mcp-fine', { server: Array.isArray(preparato.esiti) ? preparato.esiti.length : 0 });
    /*
     * ⛔ Owner 17/10/2026 («Avviso in chat + stato in Estensioni»): i server che non partivano finivano in `falliti` e qui si
     *   scartavano in silenzio — la persona non sapeva che un suo server era giù, né perché. Come Codex («MCP client for `x`
     *   failed to start: …», `tui/src/chatwidget/tests/mcp_startup.rs:536-565`) l'esito di ogni server diventa un evento DUREVOLE:
     *   la chat dice chi non parte (una volta, finché l'esito non cambia), la scheda Estensioni lo rilegge accanto al server.
     *   Non blocca niente: la sessione prosegue con i server che sono partiti. Una delega in modifica o un passo di Workflow avviano
     *   MCP anche loro (solo le deleghe limitate lo saltano, `delegation-contract.mjs:22-24`): l'evento va nella LORO sessione.
     */
    if (Array.isArray(preparato.esiti) && preparato.esiti.length > 0) {
      await onEvento({ type: 'CUSTOM', name: 'talos.mcp-avvio', value: { id: randomUUID(), esiti: preparato.esiti } }, { durable: true });
    }
  }

  /*
   * ⭐⭐⭐ 29/8 — FASE F (Skills). Nessun gate (a differenza di MCP
   * sopra): caricaSkill() e' gia' economica sul percorso comune, vedi
   * la doc su caricaSkillDisponibiliFn. Un .harness-ui-skills/
   * malformato non deve MAI impedire alla sessione di partire —
   * degrada a "nessuna skill", stesso principio di costruisciHookFn
   * in session-registry.mjs (try/catch a vuoto, mai un blocco).
   */
  let skillsDisponibili;
  let caricaSkillFn;
  /* 208 bis (MEDIA-6, decisione 196): in una cartella a cui la persona ha detto «No» le skill del progetto non si leggono né si offrono */
  if (senzaIstruzioniDelProgetto !== true) try {
    const { skills } = await caricaSkillDisponibiliFn({ cartella, ...(cartellaTrustSkill ? { cartellaTrust: cartellaTrustSkill } : {}) });
    if (skills.length > 0) {
      skillsDisponibili = skills.map((s) => ({ name: s.name, description: s.description }));
      caricaSkillFn = async (nome) => {
        const skill = skills.find((s) => s.name === nome);
        if (!skill) throw new Error(`skill "${nome}" disappeared between the offer to the model and the call`);
        return skill.corpo;
      };
    }
  } catch {
    // ⭐ un .harness-ui-skills/ malformato non deve mai bloccare l'avvio: skillsDisponibili resta undefined, zero tool nuovo offerto.
  }
  segnaTappa(runId, null, 'skill', { n: skillsDisponibili ? skillsDisponibili.length : 0 });

  /*
   * ⭐⭐⭐ 29/8 — FASE G (Plugin system). Stesso gate esplicito di MCP
   * sopra (`cartellaTrustPlugin`), stesso punto (dopo RunStarted,
   * prima di talosLavoraFn) — vedi la doc sul parametro.
   * `preparaToolPluginPerSessioneFn` già filtra ai soli plugin FIDATI
   * (hash sull'intero manifesto, `plugin-session.mjs`): un plugin mai
   * fidato non contribuisce né un tool né un hook, qui come là.
   */
  let toolPlugin;
  let eseguiToolPluginFn;
  let hookPlugin = [];
  if (cartellaTrustPlugin && !solaLetturaDelega) {
    const preparato = await preparaToolPluginPerSessioneFn({ cartella, cartellaTrust: cartellaTrustPlugin });
    toolPlugin = preparato.toolPlugin;
    eseguiToolPluginFn = preparato.eseguiToolPluginFn;
    hookPlugin = preparato.hookPlugin;
    segnaTappa(runId, null, 'plugin');

    /*
     * ⛔⛔⛔ A2 (17/09/2026) — LA FIDUCIA SI RIVERIFICA AL MOMENTO DELL'USO, non solo all'avvio.
     *
     * Il cancello sopra gira UNA volta, quando la sessione parte. Fra quel momento e la chiamata
     * di un attrezzo passa tutto il tempo che il modello impiega a ragionare, e in quella
     * finestra il pacchetto può cambiare sotto: il revisore l'ha misurato riscrivendo `run.js`
     * dopo la verifica — e il codice scambiato girava.
     * ⛔ È la forma classica del TOCTOU: «verifico lo stato → [buco] → uso lo stato»
     *   (en.wikipedia.org/wiki/Time-of-check_to_time-of-use, e la stessa raccomandazione nelle
     *   fonti sul contenimento dei punti d'ingresso dei plugin — OpenHands/software-agent-sdk
     *   #5101, WindWang2/exp-rs #756: il controllo va fatto alla validazione **e** all'uso.
     *   Letti il 17/09/2026.)
     *
     * ⛔ IL COSTO, rimisurato il 17/09/2026 e CORRETTO: la prima stesura di questo commento
     *   riportava 0,8 / 2,3 / 16,2 ms misurando la sola impronta, non ciò che gira davvero qui.
     *   Il numero onesto è quello di TUTTO il wrapper (impronta + lettura dell'archivio di
     *   fiducia), mediana su 20 giri a cache calda, insieme al termine di paragone che decide:
     *     · pacchetto minuscolo (3 file, 2 KB)   wrapper **1,3 ms**  · UN attrezzo **71 ms**
     *     · normale (40 file, 200 KB)            wrapper **2,9 ms**  · UN attrezzo **56 ms**
     *     · grosso (400 file, 4 MB)              wrapper **19,3 ms** · UN attrezzo **61 ms**
     *   ⛔ Il revisore, sulla stessa macchina ma sotto carico, ha misurato 1,5 / 6,5 / 48,2 ms
     *   (massimo 62): due-tre volte i miei. Non lo si sceglie il numero comodo — si dice che
     *   BALLANO con il carico, e che nel suo caso peggiore il wrapper resta comunque sotto il
     *   costo di un solo avvio di processo.
     *   ⇒ La conclusione regge con i numeri di tutti e due: NESSUNA cache per mtime+size. Sarebbe
     *   una seconda verità da tenere allineata per un guadagno che sta sotto il rumore di ciò che
     *   la riverifica protegge. Se un giorno un pacchetto la rendesse visibile, la cache va
     *   aggiunta QUI e dichiarata, non dedotta.
     *
     * ⛔ Copre gli ATTREZZI, non gli HOOK: quelli li arma `talosLavora` e passano da
     *   `costruisciHookFn`, fuori da questa funzione. Per loro la verifica resta quella d'avvio.
     *   È un buco più stretto ma è un buco, ed è scritto qui invece che taciuto.
     */
    if (eseguiToolPluginFn) {
      const eseguiSenzaRiverifica = eseguiToolPluginFn;
      eseguiToolPluginFn = async (nomeEsposto, argomenti) => {
        /*
         * ⛔⛔⛔ A-3, SECONDA STESURA (17/09/2026): l'id si CHIEDE a chi ha armato la sessione, non
         *   si ricava tagliando il nome esposto.
         *   La prima stesura lo estraeva con una espressione, e il terzo controllo ha misurato che
         *   quella espressione e il cancello del caricamento NON dicevano la stessa cosa: un id
         *   `_sano` si caricava e poi non veniva mai riconosciuto qui — l'attrezzo c'era e non
         *   funzionava, per sempre, senza che nessuno lo dicesse.
         * ⇒ Una verità sola: `pluginIdDiTool` viene dalla mappa dell'instradamento, dove l'id è
         *   quello VERO. Se l'attrezzo non è in quella mappa non è di questa sessione, e non si
         *   esegue.
         */
        const pluginId = preparato.pluginIdDiTool?.(nomeEsposto) ?? null;
        if (!pluginId) return '⛔ I cannot tell which plugin this tool belongs to, so I am not running it.';
        let stato;
        try {
          const hash = await improntaPacchettoPlugin({ cartella, pluginId });
          stato = await statoTrustPlugin({ cartellaTrust: cartellaTrustPlugin, pluginId, hash });
        } catch (errore) {
          /* Un pacchetto che non si legge più non autorizza: si dice, non si esegue. */
          return `⛔ I can no longer check the files of this plugin, so I am not running it. (${errore?.message ?? 'read failed'})`;
        }
        /*
         * ⛔ A-6(b): la frase è quella del MOTIVO vero. Prima il ripiego diceva sempre «non è più
         *   quello che hai approvato» anche quando il motivo era `mai-approvato`, cioè raccontava
         *   una manomissione dove c'era una fiducia mai data.
         */
        if (!stato.fidato) return `⛔ ${stato.frase ?? FRASI_RIVERIFICA[stato.motivo] ?? FRASI_RIVERIFICA['mai-approvato']}`;
        return eseguiSenzaRiverifica(nomeEsposto, argomenti);
      };
    }
  }

  /*
   * ⭐⭐⭐⭐ FASE N, nono e ultimo sistema (30/8) — Tool Forge. Nessun
   * gate di fiducia (come le Skills sopra — a differenza di MCP/Plugin:
   * un manifest forgiato è già validato ALL'INSTALLAZIONE da
   * validaManifestForge, non da un click di fiducia dell'owner qui).
   * `eseguiCapacitaForge` compone le funzioni Notes/Tasks/Memory GIÀ
   * iniettate sopra — zero nuova primitiva di dominio, solo un nuovo
   * modo di comporle (porto diretto di createLocalCapabilities in
   * talosIntegration.ts mobile). `toolForge`/`eseguiToolForgeFn` sono
   * costruiti SEMPRE (un .tool-forge-store/ malformato degrada a
   * "nessun tool forgiato", mai un blocco dell'avvio — stesso
   * principio di caricaSkillDisponibiliFn sopra).
   */
  async function eseguiCapacitaForge(capacita, input) {
    switch (capacita) {
      case 'tasks.list':
        return elencaAttivitaFn({ cartella: cartellaAttivita });
      case 'tasks.create':
        return creaAttivitaFn({ cartella: cartellaAttivita, title: String(input?.title ?? ''), description: input?.description ?? null, priority: input?.priority ?? 'normal' });
      case 'tasks.setStatus':
        return completaAttivitaFn({ cartella: cartellaAttivita, id: String(input?.id ?? ''), status: input?.status ?? 'done' });
      case 'notes.list':
        return elencaNoteFn({ cartella: cartellaNote });
      case 'notes.create':
        return creaNotaFn({ cartella: cartellaNote, title: String(input?.title ?? ''), content: String(input?.content ?? '') });
      case 'notes.update':
        // ⛔ porto diretto di talosIntegration.ts mobile: title/content passati SOLO se presenti (spread condizionale), mai `title: undefined` esplicito — aggiornaNotaFn tratterebbe comunque undefined come "non toccare", ma questa è la forma VERA del mobile, non solo equivalente.
        return aggiornaNotaFn({
          cartella: cartellaNote, id: String(input?.id ?? ''),
          ...(input?.title !== undefined ? { title: input.title } : {}),
          ...(input?.content !== undefined ? { content: input.content } : {}),
        });
      case 'memory.search': {
        const tutte = await elencaMemorieFn({ cartella: cartellaMemoria });
        return cercaMemorie(tutte, { query: String(input?.query ?? ''), limit: input?.limit });
      }
      case 'memory.create': {
        const { voce } = await creaMemoriaFn({ cartella: cartellaMemoria, title: String(input?.title ?? ''), content: String(input?.content ?? ''), kind: input?.kind ?? 'procedure' });
        return voce;
      }
      default:
        throw new Error(`TALOS_FORGE_CAPABILITY_UNAVAILABLE:${capacita}`);
    }
  }

  let toolForge;
  let eseguiToolForgeFn;
  try {
    const installati = solaLetturaDelega ? [] : await elencaToolForgiatiFn({ cartella: cartellaForge });
    const abilitati = installati.filter((t) => t.abilitato);
    if (abilitati.length > 0) {
      const manifestPerNome = new Map(abilitati.map((t) => [`${FORGE_PREFISSO_NOME_TOOL}${t.id}`, t.manifest]));
      toolForge = abilitati.map((t) => ({
        name: `${FORGE_PREFISSO_NOME_TOOL}${t.id}`,
        description: t.manifest.description,
        /*
         * ⛔⛔⛔ 03/9 — QUI passava lo schema del manifest COSI' COM'E'.
         *
         * Un manifest Forge scrive le proprietà in forma abbreviata
         * (`nome_contatto: 'string'` invece di `{ type: 'string' }`), che è
         * comoda e NON è JSON Schema. OpenRouter non se ne accorge perché non
         * costruisce grammatiche; llama.cpp deve farlo e si ferma:
         * «JSON schema conversion failed: Unrecognized schema: "string"»,
         * due volte — esattamente le due proprietà di quel manifest.
         * ⇒ Il difetto era nostro e vecchio: l'ha scoperto il primo motore
         * abbastanza severo da leggere quello schema davvero.
         */
        inputSchema: schemaIngressoAttrezzo(t.manifest.inputSchema),
      }));
      eseguiToolForgeFn = async (nome, argomenti) => {
        const manifest = manifestPerNome.get(nome);
        if (!manifest) throw new Error(`unknown forged tool: ${nome}`);
        return eseguiFlowForge(manifest, argomenti, { capacitaFn: eseguiCapacitaForge });
      };
    }
  } catch {
    // ⭐ un .tool-forge-store/ malformato non deve mai bloccare l'avvio: toolForge resta undefined, zero tool nuovo offerto.
  }
  segnaTappa(runId, null, 'forgiati', { n: toolForge ? toolForge.length : 0 });

  /**
   * ⭐⭐⭐⭐ Il tool_create dispatch — valida via validaManifestForge
   * (kernel) PRIMA di scrivere, mai un tentativo di installazione con
   * un manifest sospetto. Porto diretto dei messaggi mobile
   * (`forgeCreateTool.ts`): "That tool could not be created: ...",
   * "Created "X" — it stays off until the user enables it in Tool
   * Forge." — verbatim, non riformulati.
   */
  const onForgeCrea = async (argomenti) => {
    const manifestoGrezzo = {
      id: argomenti?.id, title: argomenti?.title, description: argomenti?.description,
      inputSchema: argomenti?.input_schema, flow: argomenti?.flow,
    };
    const validazione = validaManifestForge(manifestoGrezzo);
    if (!validazione.ok) {
      return { ok: false, esito: `That tool could not be created: ${validazione.diagnostica.join('; ') || 'the manifest is invalid'}.` };
    }
    try {
      await installaToolForgiatoFn({
        cartella: cartellaForge, manifest: manifestoGrezzo,
        capacita: validazione.capacita, azioni: validazione.azioni, rischio: validazione.rischio,
      });
    } catch (errore) {
      if (errore instanceof ToolForgeStoreError) return { ok: false, esito: `That tool could not be created: ${errore.message}.` };
      throw errore;
    }
    return { ok: true, esito: `Created "${manifestoGrezzo.title}" — it stays off until the user enables it in Tool Forge.` };
  };

  /*
   * ⭐⭐⭐ 29/8 — FASE G: gli hook di un plugin fidato NON passano dal
   * trust hash-vincolato di hook-registry.mjs (namespace diverso, per
   * costruzione: uno standalone è fidato per hash del SUO comando, uno
   * di plugin per hash dell'INTERO manifesto — vedi la doc in
   * plugin-session.mjs sul perché mischiare i due sarebbe un bug di
   * sicurezza) — sono GIÀ fidati qui, il plugin intero lo è.
   *
   * Si fondono in QUESTO file, non dentro `costruisciHookFn`
   * (session-registry.mjs): quella funzione è costruita PRIMA di
   * questo prep asincrono (l'ordine lo fissa già FASE A — hookFn
   * sincrono, passato com'è), e conosce solo `.harness-ui-hooks.json`.
   * Questo è il solo punto dove un evento hook incontra ENTRAMBE le
   * fonti. `hookFn` (il parametro ricevuto, gli hook standalone) resta
   * la prima parola: se rifiuta, gli hook di plugin non girano nemmeno
   * — stessa semantica AND ("il primo che rifiuta vince") già in uso
   * dentro il ciclo di `costruisciHookFn` per gli hook standalone fra
   * loro, estesa qui a una seconda fonte.
   *
   * PARITÀ: hookPlugin vuoto (ogni sessione senza plugin fidati con
   * hook, cioè ogni sessione oggi) ⇒ hookFnConPlugin === hookFn,
   * stesso riferimento, zero wrapping — comportamento bit-per-bit
   * quello di prima di FASE G.
   */
  const hookFnConPlugin = solaLetturaDelega ? undefined : hookPlugin.length === 0
    ? hookFn
    : async (evento) => {
      if (hookFn) {
        const esitoBase = await hookFn(evento);
        if (esitoBase?.consentito === false) return esitoBase;
      }
      const pertinenti = hookPlugin.filter((h) => h.eventi.includes(evento.tipo));
      for (const hook of pertinenti) {
        let esito;
        try {
          esito = await eseguiHookFn({ hook, evento, cartella });
        } catch {
          esito = { consentito: false, motivo: `the plugin hook "${hook.id}" failed while running.` };
        }
        onEvento(hookInvoked({ hookId: hook.id, tipo: evento.tipo, azione: evento.azione, esito }));
        if (esito?.consentito === false) return esito;
      }
      return { consentito: true };
    };

  /*
   * ⭐⭐⭐ 27/8, R1 — un messageId per il testo e uno per il ragionamento,
   * PER GIRO (una Map, non due variabili: `talosLavora` numera i giri da
   * 0, e un giro può ripassare da qui più volte in task lunghi). Aperto
   * al PRIMO delta di quel tipo per quel giro, chiuso quando `onGiro`
   * segnala che il giro è concluso — mai aperto due volte per lo stesso
   * giro (altrimenti TextMessageStart/ReasoningMessageStart duplicati,
   * stesso difetto già chiuso stanotte per i bubble duplicati via
   * `_sequenza`/replay SSE, causa diversa stessa famiglia).
   */
  const messaggiTestoPerGiro = new Map();
  /* ⛔⛔ BUG-7-cura2 (04/10/2026, owner: «chi sta scassando le palle ogni volta»): il Set NON vive qui.
     `avviaSessione` è chiamata PER GIRO da `avviaIlGiro` (session-registry.mjs:6085-6094), quindi ogni
     closure di questa funzione nasce e muore a ogni giro: transcript a0cc8ee0 misurato, 337 occorrenze
     della frase in una sessione sola (24.154 righe). Hermes fa lo stesso con i suoi avvisi ausiliari
     memoizzati per (route, model) (agent/auxiliary_reasoning_floor.py:24-26: «the (route, model) pair
     is memoised so the next … call starts at the floor instead of burning the guaranteed 400 first»).
     La casa giusta è `consensiSessione` — «una volta per sessione, in memoria» (session-registry.mjs:2652,
     creato a :5950) — che QUESTA funzione riceve già da F009 (riga 386). Chi non la passa (TALOS-BANCO,
     CLI, prove) non vede differenze: il Set resta locale alla chiamata, dedup per-chiamata come prima. */
  const avvisiFornitoreGiaDetti = consensiSessione
    ? (consensiSessione.avvisiFornitoreGiaDetti ??= new Set())
    : new Set();
  const messaggiRagionamentoPerGiro = new Map();
  /* Revisione D R1 (30/10/2026, OK di CLI e Mobile): `talos.ragionamento-in-corso { giro, at, titolo }` mentre il modello ragiona, al più
     uno ogni 5 s per giro, NON durevole (effimero nel registro), titolo coi segreti oscurati (`riga-del-ragionamento.mjs`). */
  const battitoDelRagionamento = creaBattitoDelRagionamento({ emetti: evento => { Promise.resolve(onEvento(evento)).catch(() => {}); } });
  /*
   * ⭐⭐⭐ Piano procedi-col-generare-un-snoopy-neumann.md, Fase 4 — un
   * `Set` di toolCallId PER GIRO (non una Map messageId-per-giro come
   * sopra: una tool-call non ha un "messaggio", ha un `toolCallId` già
   * suo — vedi `talosHarness.mjs`, `tipo:'tool-inizio'`/`'tool-args'`).
   * Popolato al primo `tool-inizio` di un id, letto (e svuotato) quando
   * `onGiro` segnala la fine del giro — stesso ciclo di vita delle due
   * Map sopra, stessa ragione: mai un ToolCallStart/Args duplicato
   * quando `eventiPerRisposta` traduce la risposta finale.
   */
  const toolCallIdStreamatiPerGiro = new Map();
  /* C5 attrezzi differiti (17/10/2026): una chiamata a `tool_call` NON si annuncia a pezzi. Il suo nome dice solo «il ponte»,
     e l'attrezzo vero sta dentro argomenti ancora incompleti: la annuncia `eventiPerRisposta` a risposta intera, già
     spacchettata (`chiamataPerChiGuarda`). Non annunciata ⇒ non si chiude nemmeno da annullata: la regola dell'11/09
     («N annunciati, N chiusi») resta vera. */
  const chiamateDelPonte = new Set();
  /* 19/10/2026: il ponte è acceso col valore di sempre (`true`) e per il modello locale del telefono (`'essenziali'`) */
  const ponteAcceso = attrezziDifferiti === true || attrezziDifferiti === 'essenziali';
  /*
   * ⭐ SEMPRE passato (non condizionato da `reasoning`): chiedere lo
   * streaming del TESTO è a costo zero — stessi token, consegnati a
   * pezzi invece che in un colpo solo — mentre `reasoning` da solo
   * cambia comportamento/costo del modello ed è per questo opzionale.
   * Le due cose sono indipendenti in chiamaConRitenta (vedi la sua doc).
   */
  const onDelta = (evento) => {
    if (ponteAcceso && evento.tipo === 'tool-inizio' && evento.nome === 'tool_call') { chiamateDelPonte.add(evento.toolCallId); return; }
    if ((evento.tipo === 'tool-args' || evento.tipo === 'tool-annullato') && chiamateDelPonte.has(evento.toolCallId)) return;
    if (evento.tipo === 'tool-inizio' || evento.tipo === 'tool-args') {
      /*
       * ⭐⭐⭐ Piano procedi-col-generare-un-snoopy-neumann.md, Fase 4 —
       * argomenti di tool-call a pezzi, il canale che mancava (prima
       * d'ora `ToolCallArgs` arrivava tutto insieme, a fine giro — vedi
       * `eventiPerRisposta`). `app.js` gestisce già oggi argomenti
       * parziali con ri-parse tollerante: zero modifiche frontend.
       */
      let streamati = toolCallIdStreamatiPerGiro.get(evento.giro);
      if (!streamati) { streamati = new Set(); toolCallIdStreamatiPerGiro.set(evento.giro, streamati); }
      if (evento.tipo === 'tool-inizio') {
        streamati.add(evento.toolCallId);
        /*
         * ⭐ OSS-1 (17/09/2026) — L'ORA DEL SERVER, TIMBRATA QUI.
         *
         * Nella scheda «Processi» ogni riga diceva «0 s» al REPLAY: il client ricavava l'istante
         * da `ricevutoA`, cioe' da quando l'evento gli ARRIVA, e al replay arrivano tutti insieme.
         * ⇒ L'istante deve viaggiare DENTRO l'evento.
         *
         * ⛔ Timbrato qui e non nel kernel: `tool-inizio` e' il verbale del parser SSE, e due prove
         *   di `talosHarness.test.mjs` ne confrontano la forma per intero (misurato: un campo in
         *   piu' le faceva rosse). `onDelta` e' chiamato in modo SINCRONO dal parser, quindi questo
         *   `Date.now()` cade nello stesso millisecondo — nessuna approssimazione comprata.
         * ⛔ `evento.avviatoA` ha comunque la precedenza: il giorno in cui un kernel lo misurera'
         *   piu' vicino alla fonte, quel valore vince senza toccare questa riga.
         */
        battitoDelRagionamento.chiudi(evento.giro); // il modello è passato oltre: il ragionamento del giro non è più in corso
        onEvento(toolCallStart({ toolCallId: evento.toolCallId, toolCallName: evento.nome, avviatoA: evento.avviatoA ?? Date.now(), ...(evento.daTesto === true ? { daTesto: true } : {}), ...(evento.parentToolCallId ? { parentToolCallId: evento.parentToolCallId } : {}) })); // CodeMode: solo le chiamate dentro uno script
        return;
      }
      onEvento(toolCallArgs({ toolCallId: evento.toolCallId, delta: evento.delta }));
      return;
    }
    /*
     * ⛔⛔⛔ 11/09/2026, owner: «se la UI è avvisata di N attrezzi partiti, deve
     * vedere finire N». Il kernel annuncia un `tool-inizio` appena una chiamata
     * comincia, ma DUE strade la lasciano senza esito — la valanga di copie
     * identiche del modello locale (misurato: 4 annunciate, 2 sopravvissute) e
     * lo stop premuto a metà risposta (2 annunciate, 2 orfane). In entrambi i
     * casi restavano indicatori che giravano per sempre.
     *
     * ⭐ Si chiude con un `ToolCallResult`, cioè un evento che il frontend
     * DISEGNA GIÀ: nessuna riga di UI cambia. È la forma che la spec AG-UI
     * prescrive (`messageId` + `toolCallId` + `content`, `role` opzionale —
     * `docs/concepts/messages.mdx`, letto via ctx7 l'11/09/2026) e la cura che
     * ag-ui#1168 descrive per lo stesso guasto: «a fresh message ID is used so
     * the client creates a proper standalone ToolMessage and closes the spinner
     * correctly».
     *
     * ⛔ E il `content` PORTA IL MOTIVO, non è un segnaposto vuoto: openclaw
     * #42112 («persisted orphaned toolCall poisons session replay») vale anche
     * per noi, perché `session-registry.mjs` persiste questi eventi — chi
     * rilegge la sessione domani deve trovare scritto perché quell'attrezzo non
     * è mai partito, non un buco.
     */
    if (evento.tipo === 'tool-annullato') {
      onEvento(eventoPerEsitoTool({ messageId: randomUUID(), toolCallId: evento.toolCallId, content: evento.motivo, isError: true, ...(evento.partita === true ? { interrotta: true } : { outcome: 'cancelled' }), ...(evento.causa === 'copia' ? { duplicate: true } : {}) }));
      return;
    }
    /*
     * ⛔⛔ E QUI SOTTO C'ERA UNA TRAPPOLA: la riga successiva manda al ramo
     * «ragionamento» QUALUNQUE tipo che non sia 'testo' — cioè un tipo nuovo,
     * aggiunto un giorno nel kernel da chi non legge questo file, sarebbe
     * comparso a schermo come un ragionamento del modello, inventato di sana
     * pianta. È esattamente il motivo per cui `tool-annullato` non poteva
     * essere emesso dal solo kernel. Adesso i tipi sconosciuti si IGNORANO:
     * non sapere e mentire non sono la stessa cosa.
     */
    if (evento.tipo !== 'testo' && evento.tipo !== 'ragionamento') return;
    const mappa = evento.tipo === 'testo' ? messaggiTestoPerGiro : messaggiRagionamentoPerGiro;
    let messageId = mappa.get(evento.giro);
    if (!messageId) {
      messageId = randomUUID();
      mappa.set(evento.giro, messageId);
      onEvento(evento.tipo === 'testo'
        ? textMessageStart({ messageId })
        : reasoningMessageStart({ messageId }));
    }
    onEvento(evento.tipo === 'testo'
      ? textMessageContent({ messageId, delta: evento.delta })
      : reasoningMessageContent({ messageId, delta: evento.delta }));
    /* dopo il pezzo, così chi legge vede il ragionamento aperto prima del suo battito */
    if (evento.tipo === 'testo') battitoDelRagionamento.chiudi(evento.giro); else battitoDelRagionamento.ragionamento(evento.giro, evento.delta);
  };

  /* F3 (24/09/2026): il motivo dell'inizio (`soglia`/`emergenza`/`overflow`) si ricorda per giro, per riportarlo nella fine. */
  const motivoCompattazionePerGiro = new Map();
  /* G02 (dalla lane CLI, b82fa22a2, M4-E): la ricevuta che il kernel emette per un attrezzo, in attesa del suo esito. */
  const ricevuteToolPerId = new Map();
  const onGiro = (evento) => {
    if (evento.tipo === 'ricevuta') {
      const ricevuta = evento.ricevuta;
      const toolCallId = ricevuta && typeof ricevuta === 'object' && !Array.isArray(ricevuta) && typeof ricevuta.toolCallId === 'string' ? ricevuta.toolCallId : '';
      if (toolCallId) ricevuteToolPerId.set(toolCallId, ricevuta);
      return;
    }
    /* CONTRATTO-CONTROLLO-SPENTO (owner 29/10/2026 notte, «una volta per chat»): il controllo delle scritture non ha potuto giudicare.
       Durevole: PC, telefono e CLI disegnano la nota leggera da QUESTO evento (codice chiuso), anche alla rigiocata. */
    if (evento.tipo === 'controllo-spento') {
      return onEvento({ type: 'CUSTOM', name: 'talos.controllo-spento', value: {
        schema: 'talos.controllo-spento.v1', threadId, runId, giro: evento.giro, codice: evento.codice, perche: evento.perche,
        ...(typeof evento.percorso === 'string' && evento.percorso ? { percorso: evento.percorso } : {}),
      } }, { durable: true });
    }
    if (evento.tipo === 'provider-retry') {
      return onEvento({ type: 'CUSTOM', name: 'talos.provider-retry', value: {
        schema: 'talos.provider-retry.v1', threadId, runId,
        requestId: evento.requestId, giro: evento.giro, fase: evento.fase,
        modello: evento.modello, tentativo: evento.tentativo, tentativiMassimi: evento.tentativiMassimi,
        httpStatus: evento.httpStatus, attesaMs: evento.attesaMs, retryAt: evento.retryAt,
        ...(evento.httpStatus === 402 && evento.motivo === 'budget-occupato' ? { motivo: evento.motivo } : {}),
        ...(evento.httpStatus === 429 && evento.motivo === 'limite-del-piano' ? { motivo: evento.motivo } : {}), // 11/10/2026: il piano ChatGPT
        /* R1 della review avversariale BUG-16: il canale «esito incerto» non ha uno HTTP status da
           mostrare, ma porta il suo canale e il suo motivo onesto — senza questi la validazione del
           frontend buttava l'evento e l'attesa restava muta (fino a ~4 minuti senza banner). */
        ...(evento.canale === 'esito-incerto' ? { canale: evento.canale, motivo: evento.motivo } : {}),
        /* OWN-01 (09/10/2026, bugfixer, nel port del kernel CLI 0.5.2): il kernel dice anche la CAUSA (`nessuna-prima-risposta`:
           il fornitore non ha mandato nemmeno gli header). Senza questa riga il campo si perdeva qui, e il banner diceva «si è
           interrotta» per una risposta mai cominciata. Solo il valore conosciuto, solo sul canale incerto. */
        ...(evento.canale === 'esito-incerto' && evento.causa === 'nessuna-prima-risposta' ? { causa: evento.causa } : {}),
        /* CONTRATTO-R30-R31 (30/10/2026, condizioni della CLI): il tetto d'uscita si dice con campi STRUTTURATI, senza stato HTTP né
           attesa (la CLI e lo schermo leggono il canale, mai il testo); il motivo è uno dei tre conosciuti */
        ...(evento.canale === 'tetto-uscita' ? { canale: 'tetto-uscita',
          ...(['solo-ragionamento', 'chiamata-tagliata', 'credito'].includes(evento.motivo) ? { motivo: evento.motivo } : {}),
          ...(Number.isSafeInteger(evento.tettoNuovo) ? { tettoNuovo: evento.tettoNuovo } : {}),
          ...(typeof evento.ragionamento?.a === 'string' ? { ragionamento: { da: typeof evento.ragionamento.da === 'string' ? evento.ragionamento.da : null, a: evento.ragionamento.a } } : {}),
          costoDiNuovo: evento.costoDiNuovo === true } : {}),
      } });
    }
    /* Decisione 14 (owner 08/10/2026 sera): chi ha servito il giro. Un evento persistito, così la testata della risposta lo dice
       anche dopo una ricarica; il nome è quello di OpenRouter, mai riscritto. */
    if (evento.tipo === 'riassunto-modello-inutilizzabile') {
      /* C6-bis (owner 28/10/2026, contratto «mai aspettare»): il modello dei riassunti non si può usare (tolto, senza chiave, accesso
         negato, fornitore non configurato). DUREVOLE (non è fra gli effimeri): le Impostazioni e la riga della compattazione lo dicono,
         con «Scegli un altro» solo se l'aveva scelto la persona (`scelto`). Additivo: chi non lo conosce lo ignora. */
      return onEvento({ type: 'CUSTOM', name: 'talos.riassunto-modello-inutilizzabile', value: {
        schema: 'talos.riassunto-modello-inutilizzabile.v1', threadId, runId, giro: evento.giro, at: evento.at, modello: evento.modello,
        motivo: evento.motivo, scelto: evento.scelto, ruolo: evento.ruolo ?? null,
      } });
    }
    if (evento.tipo === 'cache-ricominciata') {
      /* Owner 28/10/2026 (cache, punto 2): la cache del fornitore è ripartita da capo, col motivo. Additivo: chi non lo conosce lo ignora. */
      return onEvento({ type: 'CUSTOM', name: 'talos.cache-ricominciata', value: {
        schema: 'talos.cache-ricominciata.v1', threadId, runId, giro: evento.giro, motivo: evento.motivo,
        tokenDaRileggere: evento.tokenDaRileggere ?? null, at: evento.at,
        // cura 029: QUALI attrezzi (solo nomi e impronte brevi), se il motivo è degli attrezzi
        ...(evento.attrezziCambiati && typeof evento.attrezziCambiati === 'object' ? { attrezziCambiati: evento.attrezziCambiati } : {}),
      } });
    }
    if (evento.tipo === 'fornitore-evitato') {
      /* Decisione 193 (owner 04/11/2026): un fornitore a valle che ha perso la cache due volte, e se la sessione lo evita (`escluso`), o perché
         no (`motivo`: unico-fornitore | slug-sconosciuto | nessun-fornitore-rimasto, quest'ultimo dopo un 404 di OpenRouter: non si evita più).
         Stesso `runId` e `giro` di `talos.cache-ricominciata`. Additivo: chi non lo conosce lo ignora. */
      return onEvento({ type: 'CUSTOM', name: 'talos.fornitore-evitato', value: {
        schema: 'talos.fornitore-evitato.v1', threadId, runId, giro: evento.giro, modello: evento.modello ?? null,
        fornitore: typeof evento.fornitore === 'string' ? evento.fornitore : null, slug: typeof evento.slug === 'string' ? evento.slug : null,
        escluso: evento.escluso === true, ...(typeof evento.motivo === 'string' ? { motivo: evento.motivo } : {}),
        ...(Number.isSafeInteger(evento.volte) ? { volte: evento.volte } : {}), at: evento.at ?? null,
      } });
    }
    if (evento.tipo === 'continuazione' && evento.motivo === 'fermata-contesto') {
      /* Decisione 245 (owner 05/11/2026): il modello ha detto di fermarsi per il contesto e il nucleo l'ha richiamato una volta. Solo il
         giornale su disco (durevole) porta la riga; la chat non la disegna (`EVENTI_CONTABILI`): zero carte, zero avvisi. Le altre
         continuazioni (tetto-uscita, comando-rosso) restano come prima. */
      return onEvento({ type: 'CUSTOM', name: 'talos.continuazione', value: {
        schema: 'talos.continuazione.v1', threadId, runId, giro: evento.giro, motivo: 'fermata-contesto', riga: 'ripreso dopo una fermata per il contesto',
      } }, { durable: true });
    }
    if (evento.tipo === 'chiamata-nel-testo') {
      /* PERF R-34 (owner 30/10/2026): una chiamata arrivata come testo in coda alla risposta. Durevole (giornale grezzo, col frammento
         tolto dalla storia del modello: Desktop 30/10); additivo — chi non lo conosce lo ignora. `esito`: 'ripresa' (chiesto di rifarla),
         'lasciata' (seconda di fila: il giro finisce come prima), 'interrotta' (R1-R, 30/10: Stop o errore a metà di una chiamata scritta come
         testo — mai a schermo, il frammento solo qui). Elenco chiuso: ripresa | lasciata | interrotta (| promossa, parte 2). */
      return onEvento({ type: 'CUSTOM', name: 'talos.chiamata-nel-testo', value: {
        schema: 'talos.chiamata-nel-testo.v1', threadId, runId, giro: evento.giro, esito: evento.esito, nome: evento.nome, forma: evento.forma,
        /* R-34 parte 2: 'promossa' dice se la persona ha detto sì; una ripresa di un modello locale dice perché non si è promosso */
        ...(typeof evento.approvata === 'boolean' ? { approvata: evento.approvata } : {}),
        ...(['argomenti', 'nessuna-persona', 'nessun-client', 'gia-rifiutata'].includes(evento.motivo) ? { motivo: evento.motivo } : {}),
        ...(typeof evento.modello === 'string' && evento.modello ? { modello: evento.modello } : {}),
        ...(typeof evento.fornitore === 'string' && evento.fornitore ? { fornitore: evento.fornitore } : {}),
        /* CLI 30/10: il frammento può essere uno script intero, un segreto o il comando iniettato ⇒ segreti oscurati (`forme-di-segreto`,
           come i giornali) e al più 2.000 caratteri, col conto di quanto è stato tagliato */
        frammento: ((t) => (t.length > 2_000 ? `${t.slice(0, 2_000)}… (+${t.length - 2_000})` : t))(oscuraFormeDiSegreto(typeof evento.frammento === 'string' ? evento.frammento : '')),
      } }, { durable: true }); // revisione del Desktop S2-1 (30/10): senza, non arrivava al giornale
    }
    if (evento.tipo === 'fornitore-a-valle') {
      if (typeof evento.fornitore !== 'string' || !evento.fornitore) return undefined;
      return onEvento({ type: 'CUSTOM', name: 'talos.fornitore-a-valle', value: {
        schema: 'talos.fornitore-a-valle.v1', threadId, runId, giro: evento.giro, fornitore: evento.fornitore,
        ...(typeof evento.modello === 'string' && evento.modello ? { modello: evento.modello } : {}),
      } });
    }
    if (evento.tipo === 'compattazione-inizio' && evento.motivo) motivoCompattazionePerGiro.set(evento.giro, evento.motivo);
    if (evento.tipo === 'risposta') {
      battitoDelRagionamento.chiudi(evento.giro);
      /*
       * ⛔ Chiude PRIMA di tradurre la risposta finale: un consumer che
       * legge gli eventi in ordine deve vedere End prima del prossimo
       * Start (di un giro successivo), mai i due mescolati.
       */
      const messageIdTesto = messaggiTestoPerGiro.get(evento.giro);
      if (messageIdTesto) { onEvento(textMessageEnd({ messageId: messageIdTesto })); messaggiTestoPerGiro.delete(evento.giro); }
      const messageIdRagionamento = messaggiRagionamentoPerGiro.get(evento.giro);
      if (messageIdRagionamento) { onEvento(reasoningMessageEnd({ messageId: messageIdRagionamento })); messaggiRagionamentoPerGiro.delete(evento.giro); }
      /*
       * ⭐⭐⭐ Piano procedi-col-generare-un-snoopy-neumann.md, Fase 4 —
       * stesso principio delle due righe sopra, applicato alle
       * tool-call: `toolCallsGiaStreamate` dice a `eventiPerRisposta`
       * quali id non ri-emettere (già mandati a pezzi da onDelta sopra).
       * Letto QUI, poi tolto — un giro successivo riparte da un Set
       * vuoto, mai quello del giro precedente.
       */
      const toolCallsGiaStreamate = toolCallIdStreamatiPerGiro.get(evento.giro);
      if (toolCallsGiaStreamate) toolCallIdStreamatiPerGiro.delete(evento.giro);

      const messageId = randomUUID();
      for (const e of eventiPerRisposta(evento.risposta, { messageId, testoGiaStreamato: Boolean(messageIdTesto), toolCallsGiaStreamate, ponteAcceso })) onEvento(e);
      /*
       * ⭐⭐⭐ Piano procedi-col-generare-un-snoopy-neumann.md, Fase 3 —
       * `evento.totali`, quando presente (talosHarness.mjs lo omette
       * finché nessun giro ha mai riportato `usage`), è già la somma
       * cumulativa fino a questo giro: inoltrato com'è, dopo gli eventi
       * della risposta (un consumer vede prima il testo/tool-call del
       * giro, poi il totale aggiornato — mai il contrario).
       */
      if (evento.totali) onEvento(eventoPerUsage(evento.totali));
      return;
    }
    /*
     * ⛔ D-10B — l'uscita mentre esce. Sta PRIMA di `tool-esito` perche' e' cio' che arriva prima:
     *   chi legge gli eventi in ordine vede l'avanzamento e poi il risultato, mai il contrario.
     */
    if (evento.tipo === 'tool-uscita') {
      onEvento(toolCallOutput({ toolCallId: evento.toolCallId, delta: evento.delta }));
      return;
    }
    if (evento.tipo === 'tool-esito') {
      /* ⭐ OSS-1/OSS-2 — `durataMs`, `comando` e `cwd` arrivano dal kernel solo per gli attrezzi che
         li misurano (oggi `prova` e `shell`) e passano di qui invariati. */
      /* G02-2: la ricevuta si correla per id, si consuma una volta e si inoltra senza interpretarla. */
      const ricevuta = ricevuteToolPerId.get(evento.toolCallId);
      if (ricevuta) ricevuteToolPerId.delete(evento.toolCallId);
      onEvento(eventoPerEsitoTool({
        messageId: randomUUID(), toolCallId: evento.toolCallId, content: evento.content,
        durataMs: evento.durataMs, comando: evento.comando, cwd: evento.cwd,
        isError: evento.isError, exitCode: evento.exitCode,
        ...(ricevuta ? { receipt: ricevuta } : {}),
        ...(evento.parentToolCallId ? { parentToolCallId: evento.parentToolCallId } : {}), // CodeMode
        // F-027: il kernel ha trovato nel risultato testo che sembra un'istruzione per un'IA
        ...(evento.contenutoSospetto ? { suspicious: { source: evento.contenutoSospetto.fonte, patterns: evento.contenutoSospetto.motivi, place: evento.contenutoSospetto.luogo } } : {}),
        // Full access (owner 17/10/2026): un'automazione fatta senza carta, con ciò che la carta avrebbe segnalato
        ...(evento.senzaCarta ? { unasked: evento.senzaCarta } : {}),
        // R-03 (17/10/2026): il rifiuto della delega come dati, per chi lo traduce per la persona (la CLI) senza regex sul testo
        ...(evento.rifiuto ? { refusal: { code: evento.rifiuto.codice, retryable: evento.rifiuto.ritentabile, reason: evento.rifiuto.motivo } } : {}),
        // Decisione 116 C (Desktop 15:31): la scheda «Accedi e riprendi» messa dall'ospite di chatgpt_account sign_in; solo `true`
        ...(evento.schedaChatgpt === true ? { schedaChatgpt: true } : {}),
        // M8: l'uscita intera salvata su file (percorso, caratteri, righe); la forma la controlla `toolCallResult`
        ...(evento.uscitaSalvata ? { uscitaSalvata: evento.uscitaSalvata } : {}),
        // view_image (27/10/2026): l'immagine guardata, coi nomi del contratto pubblicato (`images`); `toolCallResult` decide cosa entra
        ...(Array.isArray(evento.immagini) && evento.immagini.length
          ? { images: evento.immagini.map((i) => ({ id: i?.riferimento, mimeType: i?.mime, width: i?.larghezza, height: i?.altezza })) } : {}),
        /* ⛔ BUG-14: il kernel sparge `processoPerEvento` direttamente sull'evento `tool-esito`
           (talosHarness.mjs `...(processoPerEvento ?? {})`) — inoltra i campi sfondo per la riga dei Processi. */
        ...(evento.inSfondo === true
          ? { inSfondo: true, ...(evento.fileSfondo ? { fileSfondo: evento.fileSfondo } : {}), ...(evento.fileSfondoMostrato ? { fileSfondoMostrato: evento.fileSfondoMostrato } : {}), ...(evento.sfondoDa ? { sfondoDa: evento.sfondoDa } : {}) }
          : {}),
      }));
      return;
    }
    /*
     * ⭐ F3, onda 2 di F2 (24/09/2026) — LA COMPATTAZIONE SI VEDE (decisione 6 dell'owner: avviso, stato durante,
     *   riga «X → Y token» con Annulla dopo). L'adapter desktop emette `compattazione-inizio`/`compattazione-fine`
     *   su `onGiro` (rapporto F1 §6); qui diventano UN evento AG-UI `CUSTOM talos.compattazione`, persistito come
     *   gli altri, così F5 disegna barra e separatore anche dopo una ricarica.
     * ⛔ Il RIASSUNTO non viaggia nell'evento: sta nella riga `compattazione` del journal, scritta dal registro a
     *   fine giro dal `recordDiCompattazione` del risultato. Una fonte sola per la proiezione (stessa disciplina
     *   di `usageDaEventi`: si legge ciò che è persistito, non se ne tiene una seconda copia); nell'evento vanno i
     *   NUMERI e l'identificativo `at`, che è ciò che serve alla riga «X → Y» e al pulsante Annulla.
     */
    if (evento.tipo === 'compattazione-inizio') {
      onEvento({ type: 'CUSTOM', name: 'talos.compattazione', value: {
        fase: 'inizio', giro: evento.giro, tokenPrima: evento.tokenMisurati ?? null, soglia: evento.soglia ?? null, motivo: evento.motivo ?? null,
        /* spesa di servizio, parte 2 B: l'attesa di un riassunto del MOTORE dice quale lavoro e da quando (resta NON durevole) */
        ...(typeof evento.jobId === 'string' && evento.jobId ? { jobId: evento.jobId } : {}), ...(typeof evento.at === 'string' ? { at: evento.at } : {}),
      } });
      return;
    }
    /* Spesa di servizio, parte 2 B (30/10/2026; Performance, CLI, Mobile): UNA riga durevole per attesa del giro su un riassunto del motore,
       coi due orari dentro. Nessuna riga = attesa non finita o processo morto in mezzo, MAI «attesa zero» (Mobile). Nome suo: nessun
       lettore di talos.compattazione la confonde con una compattazione fallita. */
    if (evento.tipo === 'attesa-del-motore') {
      Promise.resolve(onEvento({ type: 'CUSTOM', name: 'talos.attesa-del-motore', value: {
        schema: 'talos.attesa-del-motore.v1', threadId, runId,
        /* N1 di Performance: l'indice della richiesta nel giro (da 0) col nome della riga di servizio, mai `giro` (che lì è il giro della conversazione) */
        ...(Number.isSafeInteger(evento.giro) ? { richiestaDelGiro: evento.giro } : {}), inizioAt: evento.inizioAt, at: evento.at, esito: evento.esito,
        ...(typeof evento.jobId === 'string' && evento.jobId ? { jobId: evento.jobId } : {}),
      } }, { durable: true })).catch(() => {});
      return;
    }
    /* R13-1 (revisione 13 della CLI, 23/10/2026): un riassunto gratuito annunciato in un giro che poi è fallito non si tiene — lo stesso
       evento dell'«Annulla» (`fase:'annullata'` con l'`at` del record), che interfaccia e CLI disegnano già; `motivo:'giro-fallito'` dice
       che non l'ha annullato la persona. Solo un `at` ISO valido. */
    if (evento.tipo === 'compattazione-annullata') {
      if (typeof evento.at !== 'string' || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/u.test(evento.at)) return;
      Promise.resolve(onEvento({ type: 'CUSTOM', name: 'talos.compattazione', value: { fase: 'annullata', at: evento.at,
        ...(Number.isSafeInteger(evento.coveredThrough) ? { coveredThrough: evento.coveredThrough } : {}), motivo: 'giro-fallito',
        ...(idRiassuntoValido(evento.idRiassunto) ? { idRiassunto: evento.idRiassunto } : {}) } }, { durable: true })).catch(() => {}); // spesa dei riassunti (CLI 1)
      return;
    }
    if (evento.tipo === 'compattazione-fine') {
      const record = evento.compattato ? evento.record : null;
      /* Spesa dei riassunti (contratto del 30/10 sera, condizione 4 del Mobile): la fine si rilegge dal giornale alla riapertura — durevole,
         come annullata e preparata; prima andava al giornale senza attesa né fsync. Porta l'id del suo riassunto. */
      Promise.resolve(onEvento({ type: 'CUSTOM', name: 'talos.compattazione', value: record
        ? { fase: 'fine', giro: evento.giro, compattato: true, tokenPrima: record.tokenPrima ?? null, tokenDopo: record.tokenDopo ?? null, misura: record.misura ?? null, coveredThrough: record.coveredThrough, at: record.at, modello: record.modello ?? null,
          ...(idRiassuntoValido(record.idRiassunto) ? { idRiassunto: record.idRiassunto } : {}),
          /* 15/10/2026: lo scambio istantaneo non ha un `compattazione-inizio` — il motivo lo porta lui, e il giornale dice che è stato
             istantaneo (nessuna attesa). Solo se lo è: il contratto delle compattazioni di prima non cambia. */
          /* §4.2, regola K (contratto con la CLI, c): una riduzione SOLO gratuita che ha accorciato richieste vecchie della persona ha il
             motivo suo, `accorciati`, e dice quante (`messaggi`): la CLI la disegna muta, il desktop come una riga sobria */
          motivo: evento.soloCoda === true && evento.accorciati > 0 ? 'accorciati'
            : motivoCompattazionePerGiro.get(evento.giro) ?? (evento.istantanea === true ? evento.motivo ?? null : null),
          ...(Number.isSafeInteger(evento.accorciati) && evento.accorciati > 0 ? { messaggi: evento.accorciati } : {}),
          /* riga dei risultati accorciati (owner 01/11/2026): quante uscite della richiesta in corso; il registro tiene il massimo del giro */
          ...(Number.isSafeInteger(evento.accorciateRichiesta) && evento.accorciateRichiesta > 0 ? { accorciateRichiesta: evento.accorciateRichiesta } : {}),
          /* F1 della revisione 9 della CLI (23/10/2026): la riga senza riassunto lo dice (`soloCoda`) con quanto ha accorciato — esiti
             d'attrezzo (`ridotti`) e immagini vecchie in segnaposto (`immagini`). Senza, qui si perdevano (la lista è a campi ammessi). */
          ...(evento.soloCoda === true ? { soloCoda: true } : {}),
          ...(Number.isSafeInteger(evento.ridotti) && evento.ridotti > 0 ? { ridotti: evento.ridotti } : {}),
          ...(Number.isSafeInteger(evento.immagini) && evento.immagini > 0 ? { immagini: evento.immagini } : {}),
          ...(evento.istantanea === true ? { istantanea: true } : {}),
          /* «Mai aspettare» (owner 27/10/2026 notte, contratto C5): il riassunto del modello che prende il posto del rapido porta l'`at` del
             rapido, così la riga si aggiorna invece di raddoppiare e il conto delle compattazioni non sale. Solo un istante ISO. */
          ...(evento.migliora && typeof evento.migliora === 'object' && typeof evento.migliora.at === 'string'
            && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/u.test(evento.migliora.at) ? { migliora: { at: evento.migliora.at } } : {}),
          /* 21/10/2026 (contratto riga viva §3, e D5 b della CLI): il riassunto SENZA modello si dice — `ripiego`, la `ragione` in una
             parola (tempo · saltato · esaurito · rifiutato) e la `classe` dell'adattatore. Prima si perdevano qui. Solo se ci sono. */
          ...(evento.ripiego === true ? { ripiego: true } : {}),
          /* Contratto con la CLI (28/10/2026): il lavoro del motore del contesto che scrive il riassunto che sostituirà questo rapido. Solo un id
             (stringa, ≤256): la riga lo usa per unirsi alla versione pubblicata da quel lavoro, e da nessun'altra. */
          ...(typeof record.lavoroDelMotore === 'string' && record.lavoroDelMotore && record.lavoroDelMotore.length <= 256 ? { lavoroDelMotore: record.lavoroDelMotore } : {}),
          /* Contratto P1 con la CLI (28/10/2026): sul motore a posto unico il riassunto del modello lo scrive il fine giro — la TUI lo può dire */
          ...(record.aFineGiro === true ? { aFineGiro: true } : {}),
          ...(typeof evento.ragione === 'string' ? { ragione: evento.ragione } : {}),
          /* C6-bis (owner 28/10, CLI 30/10): il ripiego perché il modello del riassunto non era disponibile (quale, bloccato o inutilizzabile,
             il perché), e il modello che ha scritto il riassunto quando non è quello della conversazione (la riserva lo dice). Additivi. */
          ...(evento.nonDisponibile && typeof evento.nonDisponibile === 'object' && typeof evento.nonDisponibile.modello === 'string'
            ? { nonDisponibile: { modello: evento.nonDisponibile.modello, stato: evento.nonDisponibile.stato ?? null, motivo: evento.nonDisponibile.motivo ?? null,
              ...(Number.isFinite(evento.nonDisponibile.finoAlle) ? { finoAlle: evento.nonDisponibile.finoAlle } : {}), ...(evento.nonDisponibile.diAccount === true ? { diAccount: true } : {}) } } : {}),
          ...(typeof evento.riassuntoDi === 'string' && evento.riassuntoDi ? { riassuntoDi: evento.riassuntoDi, ...(evento.dallaRiserva === true ? { dallaRiserva: true } : {}) } : {}),
          ...(typeof evento.classe === 'string' ? { classe: evento.classe } : {}),
          /* Giudice v1597 (c), 12/11/2026: la linea d'emergenza dello scambio istantaneo, che non ha un inizio che la dica. Facoltativo:
             solo su una fine istantanea all'emergenza, solo un intero positivo; un nucleo che non la scrive lascia la riga com'era. */
          ...(evento.istantanea === true && evento.motivo === 'emergenza' && Number.isSafeInteger(evento.soglia) && evento.soglia > 0 ? { soglia: evento.soglia } : {}),
          /* 22/10/2026 (revisione 4 della CLI, S3-2): la riga del giro nata da un record preparato altrove lo dice — `at` di quel
             record (solo un istante ISO), `origine` ('giro' · 'fine-giro'), `tokenDopo` dopo di lui, `conResto`. Chi disegna anche la
             riga di sottofondo non la conta due volte. Solo questi campi, validati. */
          ...(evento.adottato && typeof evento.adottato === 'object' && typeof evento.adottato.at === 'string'
            && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/u.test(evento.adottato.at) && (evento.adottato.origine === 'giro' || evento.adottato.origine === 'fine-giro')
            ? { adottato: { at: evento.adottato.at, origine: evento.adottato.origine,
              ...(Number.isSafeInteger(evento.adottato.tokenDopo) ? { tokenDopo: evento.adottato.tokenDopo } : {}), conResto: evento.adottato.conResto === true } }
            : {}),
          /* 22/10/2026 (quarta passata avversaria): la base adottata è stata applicata ma il riassunto del resto no — il perché resta nel
             giornale della sessione (solo campi di codice, mai testo del fornitore); l'interfaccia disegna la riga «compattato» e basta. */
          ...(evento.restoNonRiuscito && typeof evento.restoNonRiuscito === 'object' ? { restoNonRiuscito: {
            motivo: typeof evento.restoNonRiuscito.motivo === 'string' ? evento.restoNonRiuscito.motivo.slice(0, 64) : null,
            ...(typeof evento.restoNonRiuscito.interrottaIn === 'string' ? { interrottaIn: evento.restoNonRiuscito.interrottaIn.slice(0, 32) } : {}),
            ...(typeof evento.restoNonRiuscito.classe === 'string' ? { classe: evento.restoNonRiuscito.classe.slice(0, 64) } : {}),
            ...(Number.isSafeInteger(evento.restoNonRiuscito.fallimentiConsecutivi) ? { fallimentiConsecutivi: evento.restoNonRiuscito.fallimentiConsecutivi } : {}),
          } } : {}) }
        : { fase: 'fine', giro: evento.giro, compattato: false, motivo: evento.motivo ?? null, ...(evento.interrottaIn ? { interrottaIn: evento.interrottaIn } : {}),
          ...(idRiassuntoValido(evento.idRiassunto) ? { idRiassunto: evento.idRiassunto } : {}), // spesa dei riassunti: pagato, non applicato
          ...(typeof evento.classe === 'string' ? { classe: evento.classe } : {}), // D5 b della CLI (21/10): la classe del fallimento
          ...(Number.isSafeInteger(evento.fallimentiConsecutivi) ? { fallimentiConsecutivi: evento.fallimentiConsecutivi } : {}),
          /* Revisione 7 della CLI (F6), contratto con la CLI: «non entra» porta la finestra e il pavimento che la supera */
          ...(Number.isSafeInteger(evento.finestra) ? { finestra: evento.finestra } : {}),
          ...(Number.isSafeInteger(evento.pavimento) ? { pavimento: evento.pavimento } : {}),
          /* R-05 fino in fondo (12/10/2026): il codice e il «dove» (posizioni e ruolo, mai contenuto) arrivano al giornale e al
             trascritto. Nel trascritto dell'owner (36289618) la riga del ripiego era muta sulla causa. Solo se ci sono. */
          ...(typeof evento.codice === 'string' ? { codice: evento.codice } : {}),
          ...(evento.dettaglio && typeof evento.dettaglio === 'object' && !Array.isArray(evento.dettaglio) ? { dettaglio: evento.dettaglio } : {}),
          /* Pezzo D del §4 (contratto (c) con la CLI, 23/10): il freno che tira dice perché e lo stato con `at`, l'identità della tirata.
             Solo questi campi, validati: senza, qui si perdevano (la lista è a campi ammessi). */
          ...(evento.motivo === 'freno' && (evento.perche === 'colpi' || evento.perche === 'ricariche') ? { perche: evento.perche } : {}),
          ...(evento.motivo === 'freno' && evento.freno && typeof evento.freno === 'object' && typeof evento.freno.at === 'string'
            ? { freno: { colpi: Number.isSafeInteger(evento.freno.colpi) ? evento.freno.colpi : 0,
              mezzoAlVerdetto: Number.isFinite(evento.freno.mezzoAlVerdetto) ? evento.freno.mezzoAlVerdetto : null, at: evento.freno.at } }
            : {}) } }, { durable: true }))
        .catch((errore) => console.error('[agent-service] compaction end not saved:', errore instanceof Error ? errore.message : errore));
      motivoCompattazionePerGiro.delete(evento.giro);
    }
    /*
     * Lane CLI, 03/10/2026 — `compaction.progress`: i passi veri di una compattazione mentre succede (lettura, riassunto
     *   contato dal vivo, sostituzione). È AVANZAMENTO, non storia: il registro lo consegna a chi è connesso adesso e non
     *   lo scrive (`consegnaEvento`, elenco degli effimeri), come l'uscita di un comando.
     */
    /*
     * 16/10/2026 — la compattazione istantanea prepara i riassunti in sottofondo (`compattazione-preparata`: `inizio`, `pronta`,
     *   `scartata` col perché, o `compattato: false` col motivo del fallimento). Sono riassunti PAGATI: il giornale li tiene, durevoli,
     *   così il Doctor e il banco sanno quanti ne sono stati fatti e perché non sono stati usati. L'interfaccia non disegna i CUSTOM che
     *   non conosce: la chat non cambia.
     */
    if (evento.tipo === 'compattazione-preparata') {
      const { tipo: _tipo, ...valore } = evento;
      /* 22/10/2026: `onEvento` torna la promessa della scrittura durevole — qui non la si aspetta, ma un fallimento si registra */
      Promise.resolve(onEvento({ type: 'CUSTOM', name: 'talos.compattazione-preparata', value: valore }, { durable: true }))
        .catch((errore) => console.error('[agent-service] compaction-prepared event not saved:', errore instanceof Error ? errore.message : errore));
      return;
    }
    if (evento.tipo === 'compattazione-progresso') {
      const { tipo: _tipo, ...valore } = evento;
      onEvento({ type: 'CUSTOM', name: NOME_EVENTO_PROGRESSO_COMPATTAZIONE, value: valore });
    }
  };

  /*
   * ⭐ 27/8 — `esisteva` ora arriva DIRETTAMENTE da `talosHarness.mjs`
   * (`premessaDellaScrittura`, che lo calcola comunque leggendo `prima`
   * per il cancello semantico): dice se il file era già sul disco PRIMA
   * di questa scrittura. Prima di questa riga era una approssimazione
   * per sessione (un `Set` di percorsi già scritti IN QUESTA sessione),
   * che etichettava "nuovo" ogni file toccato per la prima volta nel
   * run anche se esisteva da sempre su disco — bug del pannello Review.
   *
   * ⭐⭐⭐ 27/8 (secondo giro) — `contenutoPrima`, quarto argomento:
   * stessa storia di `esisteva`, un livello più in la. `talosHarness.mjs`
   * ora tiene (invece di buttare) il testo che legge comunque dal disco
   * per calcolare `esisteva` — questo file lo inoltra cosi' com'e', zero
   * logica qui: la traduzione in un formato di evento vive tutta in
   * `agui-events.mjs`, come per `esisteva`.
   */
  const onScrittura = (percorso, contenuto, esisteva, contenutoPrima) => {
    onEvento(eventoPerScrittura({ percorso, contenuto, esisteva, contenutoPrima }));
  };

  /*
   * ⭐⭐⭐ 28/8 — side-channel dell'attrezzo `artifact_create` (talosHarness.mjs),
   * STESSO principio di `onScrittura`: il tool torna al modello una riga di
   * testo ("created: ..."), l'HTML vero arriva qui, separato, per diventare
   * un evento AG-UI che il frontend può renderizzare (iframe sandboxato —
   * vedi app.js). Se assente (nessun `talosLavora` la offre mai a
    * TALOS-BANCO), il kernel dichiara il canale indisponibile. Qui il
    * salvataggio precede sempre l'evento e la conferma al modello.
   */
  /* ⛔ F-015 (owner 30/09, «Artefatto sì, Libreria no»): il kernel passa `copiaInLibreria:false` in sola lettura (sessione Read
     only, passo di Workflow). L'artefatto si salva e si mostra lo stesso; salta solo la copia durevole in Libreria. Senza terzo
     argomento (chiamanti di prima) la copia resta com'era. Prova: tests/rev-artifact-readonly-library.test.mjs. */
  const onArtefatto = async (titolo, html, { copiaInLibreria = true } = {}) => {
    if (Buffer.byteLength(html, 'utf8') > ARTEFATTO_MAX_BYTE) {
      throw Object.assign(new RangeError(`ARTIFACT_TOO_LARGE: HTML is ${Buffer.byteLength(html, 'utf8')} bytes; the maximum is ${ARTEFATTO_MAX_BYTE}. Nothing was saved.`), { code: 'ARTIFACT_TOO_LARGE' });
    }
    /*
     * ⭐ Decisione 142 (owner 04/11/2026), la SECONDA PORTA di «Salva in Libreria» per i blocchi vivi: il modello passa a
     *   `artifact_create` il sorgente di un blocco (`root = …`, o il recinto ```talos-blocco) invece di una pagina HTML. Nessun
     *   attrezzo nuovo e nessuna riga nel nucleo: la voce si salva come quella del pulsante sotto il blocco (`src/blocchi/in-libreria.mjs`:
     *   testo, `<titolo>.txt`, legame `blocco` nel meta.json), e il PC la riapre viva nel lettore della Libreria.
     *   ⛔ Sempre una voce NUOVA (il nucleo risponde «version 1»): la versione dopo la dà `artifact_update` con l'id, o la persona col
     *   pulsante, che trova la voce dal legame. ⛔ Niente carta di pagina in chat (`ArtifactCreated`): la carta disegna HTML, e un blocco
     *   ci finirebbe come testo. ⛔ Un sorgente di blocco rotto non diventa una pagina né una voce: errore al modello, niente salvato.
     *   ⛔ Revisione J (04/11), D2: la voce di quel blocco c'è già (la persona l'ha salvata, o il modello prima) ⇒ BLOCK_EXISTS con l'id e
     *   «call artifact_update», mai una seconda voce; la stessa fila del pulsante (`creaVoceDiBlocco`), quindi anche un clic nello
     *   stesso istante fa una voce sola. Hermes chiave (sessione, slug) come identità sola (`store/artifacts.ts:14-17, :274-297`).
     *   D3: in sola lettura un blocco non si vede in chat e non si salva ⇒ READ_ONLY, mai «created».
     *   Nota della revisione: il nome della voce è il `titolo` dell'attrezzo, lo stesso che il nucleo ripete nel «created: "<titolo>"».
     */
    if (sembraUnBlocco(html)) {
      let letto;
      try { letto = bloccoDaSalvare(html); } catch (errore) {
        throw erroreArtefatto('BLOCK_INVALID', `INVALID. ${errore.message}. Nothing was created. Fix the block, or send a full HTML page.`);
      }
      if (copiaInLibreria === false) throw erroreArtefatto('READ_ONLY', BLOCCO_IN_SOLA_LETTURA('created'));
      const sessione = typeof sessionePerLibreria === 'function' ? (sessionePerLibreria() ?? {}) : {};
      let voceBlocco;
      try {
        ({ id: voceBlocco } = await creaVoceDiBlocco({
          cartella: await cartellaDatiDelProgetto(), testo: letto.sorgente, titolo, modello,
          sessionId: sessione.sessionId, sessionNome: sessione.sessionNome,
        }, { salvaVoceFn: salvaVoceLibreriaFn }));
      } catch (errore) {
        if (errore?.code === 'BLOCK_EXISTS') throw erroreArtefatto('BLOCK_EXISTS', errore.message);
        throw errore;
      }
      if (typeof voceBlocco !== 'string' || !/^lib-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(voceBlocco)) {
        throw new Error('The Library did not return a valid reference to the saved block');
      }
      return { id: voceBlocco, voceLibreriaId: voceBlocco };
    }
    const id = randomUUID();
    await salvaArtefattoFn(id, html);
    let voceLibreriaId;
    /*
     * La copia durevole, in Libreria. ⛔ Non blocca e non fa fallire il giro: se la Libreria non è
     * scrivibile l'artefatto resta comunque a schermo e apribile — meglio un artefatto senza copia
     * che un giro rotto per una scrittura. Il motivo si vede nel log del server, mai in silenzio.
     */
    if (copiaInLibreria !== false) try {
      const voceSalvata = await salvaVoceLibreriaFn({
        cartella: await cartellaDatiDelProgetto(),
        nome: `${(titolo || 'artefatto').replace(/[\\/:*?"<>|]/g, '-').slice(0, 80)}.html`,
        mediaType: 'text/html',
        origine: 'generated',
        /* ⭐ BC-38 (12/09/2026) — «da chi è stato creato» a schermo: `salvaVoce` tiene
           `modello` solo per le voci generate, e questa lo è. Senza, il dettaglio poteva dire
           soltanto «il modello» — misurato: 14 voci su 14 sul disco dell'owner erano senza. */
        modello,
        ...(typeof sessionePerLibreria === 'function' ? (() => { const s = sessionePerLibreria() ?? {}; return { sessionId: s.sessionId, sessionNome: s.sessionNome }; })() : {}),
        testo: html,
      });
      if (typeof voceSalvata !== 'string' || !/^lib-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(voceSalvata)) {
        throw new Error('The Library did not return a valid reference to the copy');
      }
      voceLibreriaId = voceSalvata;
    } catch (errore) {
      console.error('[artifacts] copy to Library failed:', errore instanceof Error ? errore.message : errore);
    }
    onEvento(artifactCreated({ messageId: randomUUID(), id, titolo, voceLibreriaId, ...(voceLibreriaId ? { versione: 1 } : {}) }));
    return { id, ...(voceLibreriaId ? { voceLibreriaId } : {}), ...(copiaInLibreria === false ? { salvata: false } : {}) };
  };

  /*
   * ⭐⭐⭐ 24/10/2026 — side-channel di `artifact_update` (owner: «aggiorna la stessa», versioni tutte; contratto con la CLI in handoff
   *   `CONTRATTO-ARTIFACT-UPDATE-2026-10-24.md`). L'artefatto è la voce di Libreria `lib-…`: la versione nuova si aggiunge con
   *   `aggiungiVersione`, che applica gli `edits` DENTRO il lucchetto della voce all'ultima versione vera (uno dopo l'altro, tutto o
   *   niente). Poi l'evento `ArtifactCreated` con la stessa voce e la sua versione: la carta di questo giro resta su QUESTA versione.
   * ⛔ Sola lettura (F-015, «Artefatto sì, Libreria no»): la versione nuova si mostra e non si salva; la voce resta com'era.
   */
  const erroreArtefatto = (code, message) => Object.assign(new Error(message), { code });
  /* Revisione J, D3 (04/11): la frase di un blocco in sola lettura, per `artifact_create` («created») e `artifact_update` («changed»). */
  const BLOCCO_IN_SOLA_LETTURA = (fatto) => `Not saved: this conversation is read-only, and a live block is kept only in the Library. Nothing was ${fatto}.`;
  const applicaModifica = (testo, { html, edits }) => {
    if (typeof html === 'string') return html;
    let corrente = testo;
    edits.forEach((e, i) => {
      const volte = corrente.split(e.old).length - 1;
      if (volte !== 1) {
        throw erroreArtefatto(volte === 0 ? 'EDIT_NOT_FOUND' : 'EDIT_AMBIGUOUS',
          `Edit ${i + 1}: "${e.old.slice(0, 60)}" appears ${volte} times in the latest version (after the edits before it). Nothing was changed.`);
      }
      corrente = corrente.replace(e.old, () => e.new);
    });
    return corrente;
  };
  const onAggiornaArtefatto = async (id, modifica, { titolo, copiaInLibreria = true } = {}) => {
    const cartella = await cartellaDatiDelProgetto();
    const voce = await leggiVoceFn({ cartella, id });
    if (!voce) throw erroreArtefatto('NOT_FOUND', `no saved artifact with id "${id}"`);
    /* Decisione 142: una voce salvata da un blocco vivo (generata, di testo, col sorgente di un blocco completo) si aggiorna come un
       artefatto; la versione nuova deve restare un blocco valido, altrimenti niente cambia. */
    const eBlocco = voce.origine === 'generated' && /^text\/plain\b/u.test(voce.mediaType ?? '') && (() => { try { bloccoDaSalvare(voce.testo); return true; } catch { return false; } })();
    if (!eBlocco && (voce.origine !== 'generated' || !/^text\/html\b/u.test(voce.mediaType ?? ''))) throw erroreArtefatto('NOT_AN_ARTIFACT', `"${id}" is not an artifact`);
    const controllaPeso = (testo) => {
      const byte = Buffer.byteLength(testo, 'utf8');
      if (byte > ARTEFATTO_MAX_BYTE) throw erroreArtefatto('ARTIFACT_TOO_LARGE', `The new version is ${byte} bytes; the maximum is ${ARTEFATTO_MAX_BYTE}. Nothing was changed.`);
      if (!eBlocco) return testo;
      try { return bloccoDaSalvare(testo).sorgente; } catch (errore) {
        throw erroreArtefatto('BLOCK_INVALID', `INVALID. The new version: ${errore.message}. Nothing was changed.`);
      }
    };
    if (eBlocco) {
      const titoloBlocco = titolo || String(voce.nome).replace(/\.txt$/iu, '');
      /* Revisione J, D3: un blocco in sola lettura non si mostra in chat e non si salva ⇒ READ_ONLY, mai «shown» */
      if (copiaInLibreria === false) throw erroreArtefatto('READ_ONLY', BLOCCO_IN_SOLA_LETTURA('changed'));
      const sessione = typeof sessionePerLibreria === 'function' ? (sessionePerLibreria() ?? {}) : {};
      const esito = await aggiungiVersioneFn({
        cartella, id, modello,
        sessionId: sessione.sessionId, sessionNome: sessione.sessionNome,
        ...(titolo ? { nome: `${titolo.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80)}.txt` } : {}),
        trasforma: (ultimo) => controllaPeso(applicaModifica(ultimo, modifica)),
      });
      if (!esito) throw erroreArtefatto('NOT_FOUND', `no saved artifact with id "${id}"`);
      return { versione: esito.versione, totale: esito.totale, titolo: titoloBlocco };
    }
    const titoloFinale = titolo || String(voce.nome).replace(/\.html?$/iu, '');
    if (copiaInLibreria === false) {
      const nuovo = controllaPeso(applicaModifica(voce.testo, modifica));
      const totale = (await elencaVersioniFn({ cartella, id }))?.length ?? 1;
      const idMemoria = randomUUID();
      await salvaArtefattoFn(idMemoria, nuovo);
      onEvento(artifactCreated({ messageId: randomUUID(), id: idMemoria, titolo: titoloFinale }));
      return { salvata: false, versione: totale, totale, titolo: titoloFinale };
    }
    let nuovo = null;
    const sessione = typeof sessionePerLibreria === 'function' ? (sessionePerLibreria() ?? {}) : {};
    const esito = await aggiungiVersioneFn({
      cartella, id, modello,
      sessionId: sessione.sessionId, sessionNome: sessione.sessionNome,
      ...(titolo ? { nome: `${titolo.replace(/[\\/:*?"<>|]/g, '-').slice(0, 80)}.html` } : {}),
      trasforma: (ultimo) => { nuovo = controllaPeso(applicaModifica(ultimo, modifica)); return nuovo; },
    });
    if (!esito) throw erroreArtefatto('NOT_FOUND', `no saved artifact with id "${id}"`);
    const idMemoria = randomUUID();
    await salvaArtefattoFn(idMemoria, nuovo);
    onEvento(artifactCreated({ messageId: randomUUID(), id: idMemoria, titolo: titoloFinale, voceLibreriaId: id, versione: esito.versione }));
    return { versione: esito.versione, totale: esito.totale, titolo: titoloFinale };
  };

  /*
   * ⭐⭐⭐ 28/8 — side-channel dell'attrezzo `document_create`
   * (talosHarness.mjs), stesso principio di `onArtefatto`/`onScrittura`:
   * il kernel resta a zero dipendenze, la generazione vera (7 librerie
   * npm — owner 28/8, "sì, aggiungile", SOLO qui) vive interamente in
   * questo backend. Pipeline identica al mobile
   * (documentTools.ts/documentGenerator.ts, letti per intero prima di
   * scrivere): generate → verify → salva — MAI il passo dopo se quello
   * prima è fallito, e ogni fallimento porta la RAGIONE vera, non un
   * "errore tecnico" generico.
   *
   * ⛔⛔ 07/9, O-37 — owner: «con i modelli a chiave API gli artefatti vengono creati ma non
   * salvati nella Libreria». RIPRODOTTO con un giro vero (GLM 5.3 Flash, istanza di prova 4311):
   * il `.docx` finiva nel workspace, e in Libreria non arrivava niente. La causa era QUI, e non era
   * un guasto: era un commento rimasto indietro. Diceva «qui non c'è una Libreria (il desktop non ne
   * ha una)» — vero fino al 28/8, falso dal 29/8, quando è nata la FASE N. `onArtefatto` (gli
   * artefatti HTML) la copia c'era già; `onDocumento` no, e il modello usa proprio questo.
   * ⇒ Il file finisce nel WORKSPACE vero, stesso
   * trattamento di `scrivi`: un evento StateDelta con `op:'add'` (mai
   * 'replace' — creaFileWorkspaceFn rifiuta un nome già esistente,
   * quindi ogni successo qui È per costruzione un file nuovo) fa scattare
   * lo stesso refresh dell'albero già provato per `scrivi`
   * (`segnalaScritturaNellAlbero`, app.js) — nessun meccanismo nuovo sul
   * frontend. Il `value` è il testo VERO per i formati testuali (si
   * vede nella scheda Review, come un file scritto normale); per i
   * formati binari (docx/xlsx/pptx/pdf) è una riga onesta — mai i byte
   * grezzi dentro un evento SSE/JSON, che li corromperebbe comunque
   * (non sono UTF-8 valido).
   */
  /*
   * ⛔⛔⛔ BC-11 (11/09/2026) — «MODE» LO SCRIVE IL MODELLO, E LO SCRIVE COME GLI PARE.
   *
   * Il kernel consegna `argomenti` VERBATIM a questo callback (talosHarness.mjs:6175,
   * `onDocumento(argomenti)`; il commento alla riga 5069 lo dichiara: «`argomenti` passa SEMPRE
   * verbatim»), quindi una chiave che lo schema non nomina arriva qui intatta. È l'unico posto in
   * cui la modalità può essere letta senza toccare il kernel.
   *
   * ⛔ Perché tre nomi e non uno: misurato sulle due sessioni di BC-11, il modello ha sbagliato il
   *   nome dell'argomento **46 volte su 308 chiamate** — `shell.command` invece di `comando` 39
   *   volte (30 nella sessione `8dde6bff`, 9 nella `37e10d21`), `scrivi.path` 2, `scrivi.content`
   *   1, `scrivi.contuto` 1 (un refuso suo). Ogni volta il campo arrivava `undefined` e il giro era
   *   perso. Non è un difetto del nostro modello: anthropics/claude-quickstarts#348 (letto
   *   11/09/2026) documenta la stessa cosa sull'implementazione di riferimento del fornitore — «the
   *   class expects `new_str`… but Claude actually outputs `insert_text`. This causes insert
   *   commands to fail». ⇒ Si accettano gli alias, in UN posto solo. Stessa scelta di hermes-agent
   *   v0.21, che sul suo `patch` accetta entrambe le forme e ne pubblicizza una sola
   *   (`tools/file_tools.py:2747`, PATCH_SCHEMA: «The handler accepts BOTH shapes from any model
   *   regardless»).
   * ⛔ E `append:true` come booleano è la terza forma perché è quella che un modello scrive quando
   *   l'idea gliel'ha data la frase «call it again to append», non un nome di enum.
   */
  const MODALITA_DOCUMENTO = { append: 'accoda', accoda: 'accoda', add: 'accoda', new: 'nuovo', nuovo: 'nuovo', create: 'nuovo', replace: 'nuovo' };
  const modalitaDelDocumento = (argomenti) => {
    if (argomenti?.append === true) return 'accoda';
    const grezza = argomenti?.mode ?? argomenti?.modalita ?? argomenti?.modality;
    if (grezza === undefined || grezza === null || grezza === '') return 'nuovo';
    return MODALITA_DOCUMENTO[String(grezza).trim().toLowerCase()] ?? null; // null = detto male: si risponde a parole, non si indovina
  };
  /*
   * ⛔ I formati BINARI non si accodano, e non è una prudenza: un `.docx`/`.xlsx`/`.pptx` è uno zip
   *   e un `.pdf` ha un trailer con la tavola degli offset in fondo — concatenare due file di
   *   questi tipi produce un file che si APRE come corrotto, cioè il peggiore degli esiti: una
   *   scrittura «riuscita» che ha distrutto il lavoro dei giri precedenti. L'insieme è lo stesso
   *   `testuale` già usato più sotto per decidere cosa mostrare in chat: una definizione sola.
   */
  /*
   * ⛔⛔ E `html` NON è accodabile, contro ogni aspettativa — l'ho verificato nel generatore prima
   *   di scriverlo, non dedotto: `document-generator.mjs:234-245` non scrive `body` così com'è, lo
   *   AVVOLGE (`<!doctype html>`, `<html><head>…`, un `<h1>` col titolo, ogni blocco separato da
   *   riga vuota dentro un `<p>`, poi `</body></html>`) e lo passa da `escapeHtml`. Accodare un
   *   secondo documento completo a uno che finisce con `</body></html>` produce un file con due
   *   doctype: una scrittura «riuscita» che rompe il risultato. I formati sorgente
   *   (`TALOS_SOURCE_TEXT_FORMATS`) passano invece VERBATIM (`document-generator.mjs:223-225`), e
   *   `md`/`csv` sono testo piatto — quelli sì.
   * ⛔ Che `format:'html'` non sappia scrivere una pagina scritta a mano è un difetto a parte, più
   *   grande di questo, e sta nel rapporto: NON è questa funzione a poterlo curare.
   */
  const formatoAccodabile = (formato) => TALOS_SOURCE_TEXT_FORMATS.includes(formato) || ['md', 'csv'].includes(formato);

  /*
   * ⛔⛔ Owner 26/09/2026 («Rispettare la cartella») — un titolo come `tokenizer project/ricerca_tokenizer_gpt` VUOLE
   *   una cartella: fino a oggi la barra diventava uno spazio e il file nasceva nella radice col nome storpiato
   *   (sessione `c15ba17c`, 25/09). Qui si legge l'intenzione: tutto prima dell'ultima barra è una cartella RELATIVA
   *   (ogni pezzo ripulito come un nome di file, `talosSafeFileStem`), l'ultimo pezzo è il titolo del documento.
   *   La serratura vera è `normalizzaSottocartella` in `workspace-files.mjs`. Assoluti e `..` si rifiutano con la
   *   frase che dice la strada giusta, non si «aggiustano».
   */
  const separaCartellaDalTitolo = (titolo) => {
    if (typeof titolo !== 'string' || !/[\\/]/u.test(titolo)) return { sottocartella: '', titolo, rifiuto: null };
    const pulito = titolo.trim();
    if (/^[a-zA-Z]:/u.test(pulito) || /^[\\/]/u.test(pulito)) {
      return { rifiuto: 'The title contains an absolute path. Put only a folder RELATIVE to the workspace before the name, like "reports/q3 summary", or no folder at all.' };
    }
    const pezzi = pulito.split(/[\\/]+/u);
    const nome = (pezzi.pop() ?? '').trim();
    if (!nome) return { rifiuto: 'The title ends with a slash: write the document name after the folder, like "reports/q3 summary".' };
    const cartelle = pezzi.map((p) => p.trim()).filter((p) => p !== '' && p !== '.');
    if (cartelle.some((p) => p === '..')) {
      return { rifiuto: 'The folder in the title goes outside the workspace (".."). Use a folder inside the workspace, like "reports/q3 summary".' };
    }
    const sicure = cartelle.map((p) => talosSafeFileStem(p, 60, 'folder').replace(/[. ]+$/u, '') || 'folder');
    return { sottocartella: sicure.join('/'), titolo: nome, rifiuto: null };
  };

  const onDocumento = async (argomenti, controlli) => {
    const modalita = modalitaDelDocumento(argomenti);
    if (modalita === null) {
      return {
        ok: false,
        esito: `"${argomenti?.mode ?? argomenti?.modalita}" is not a mode. Use mode:"append" to add to the end of an existing file, or leave mode out to create a new one.`,
      };
    }
    const cartellaDelTitolo = separaCartellaDalTitolo(argomenti?.title);
    if (cartellaDelTitolo.rifiuto) return { ok: false, esito: cartellaDelTitolo.rifiuto };
    const { sottocartella } = cartellaDelTitolo;
    /* Lavoro 11, P5: `images` (il nucleo lo passa solo con l'interruttore acceso) — lette qui, solo dentro la cartella, solo immagini vere */
    let immagini = null;
    if (argomenti?.images !== undefined && !(Array.isArray(argomenti.images) && argomenti.images.length === 0)) {
      const formato = argomenti?.format;
      if (!['md', 'html', 'docx', 'pdf'].includes(formato)) return { ok: false, esito: 'Pictures go only into md, html, docx or pdf documents. Nothing was created.' };
      const lette = await leggiImmaginiDelDocumento({ cartella, percorsi: argomenti.images, cartellaDelDocumento: sottocartella });
      if (!lette.ok) return lette;
      const nonVa = lette.immagini.find((im) => (formato === 'pdf' && !/^image\/(?:png|jpeg)$/u.test(im.mime)) || (formato === 'docx' && im.mime === 'image/webp'));
      if (nonVa) return { ok: false, esito: `"${argomenti.images[nonVa.numero - 1]}" is ${nonVa.mime === 'image/webp' ? 'WebP' : 'GIF'}: a ${formato} document takes ${formato === 'pdf' ? 'PNG or JPEG' : 'PNG, JPEG or GIF'} pictures. Nothing was created.` };
      immagini = lette.immagini;
    }
    let documento;
    try {
      const spec = sottocartella ? { ...argomenti, title: cartellaDelTitolo.titolo } : argomenti;
      documento = await generateTalosDocumentFn(immagini ? { ...spec, immagini } : spec);
    } catch (errore) {
      const dettaglio = errore instanceof Error ? errore.message : String(errore);
      return { ok: false, esito: `The document was not created: ${dettaglio}` };
    }
    if (modalita === 'accoda' && !formatoAccodabile(documento.format)) {
      return {
        ok: false,
        esito: `A .${documento.format} file cannot be appended to: it is a binary container, and joining two of them produces a corrupt file. `
          /* ⛔ 11/9 — `html` era in questo elenco e NON è accodabile: `formatoAccodabile` (sei righe
             sopra) ammette `TALOS_SOURCE_TEXT_FORMATS` più `md` e `csv`, e `html` non è in nessuno
             dei due. Il commento sopra lo diceva già, questa riga no: il suggerimento mandava il
             modello dritto sull'errore che stava rifiutando. */
          + 'Send the whole document in one call, or use a text format (md, csv, txt, or a source format) if you need to build it in pieces.',
      };
    }

    const controllo = await verifyTalosDocumentFn(documento);
    if (!controllo.ok) {
      return {
        ok: false,
        esito: `The file was written but failed its check (${controllo.detail}), so it was discarded. Tell the user, and try a simpler structure.`,
      };
    }

    /*
     * ⛔ Revisione del bugfixer, 16/10/2026 notte (SEG-DOC-REV-01): `document_create` scriveva un segreto del progetto senza domanda —
     *   `{format:"json", title:"credentials", mode:"append"}` accodava a `credentials.json` con 0 carte, mentre `scrivi` sullo stesso
     *   file chiede (owner 16/10: «Chiedi, ma non in Full access»). Il cancello del kernel vede solo `{tipo, formato}`: il nome finale
     *   si conosce QUI. ⇒ Un documento che finirebbe su un file che può contenere chiavi o password non si scrive da qui: il modello
     *   usa `scrivi` sullo stesso percorso, che chiede alla persona con tutto il resto (il «per la sessione» separato, nessuno davanti,
     *   le credenziali della casa mai). Una domanda sola, sempre la stessa. In Full access si scrive, come ogni altra scrittura.
     */
    const relativoDelDocumento = sottocartella ? `${sottocartella}/${documento.fileName}` : documento.fileName;
    /* ⛔ Cura F1 0.2.6 (giudice v3031): una cartella bloccata per il dispositivo del giro, sul percorso FINALE, prima di ogni scrittura */
    const bloccato = await controlli?.bloccato?.(joinPercorso(cartellaPerCreare, relativoDelDocumento));
    if (bloccato) return { ok: false, esito: `REFUSED. ${bloccato} Nothing was created.` };
    const accessoPienoAdesso = inAccessoPieno();
    /*
     * ⛔ Revisore lettori della cura alias, 07/11/2026 (ALTO): il titolo sceglie il nome, quindi `{title:"AGENTS", mode:"append"}`
     *   accodava alle regole dell'agente, e `.harness-ui-hooks`, `.talos/hooks`, `.claude/settings` si creavano, con 0 carte in
     *   Workspace write: il cancello dei file di controllo (session-registry, `costruisciCancelloFileDiControllo`) copre `scrivi` e
     *   `file_edit`, e la carta del kernel per document_create vede solo `{tipo, formato}`. Il nome finale si sa QUI ⇒ stesso rifiuto
     *   dei segreti: il modello usa `scrivi` sullo stesso percorso, che mostra la carta del file di controllo. Come Hermes, che fa la
     *   stessa domanda per OGNI attrezzo che scrive un file di istruzioni (`tools/file_tools.py:875` write_file e `:788` patch,
     *   `_check_protected_instruction_write`, `tools/file_tools_write_guards.py:346`, clone 01/11). Accesso pieno: si scrive
     *   (decisione 372). Un documento ordinario non cambia (decisione 375).
     */
    if (!accessoPienoAdesso && ePercorsoDiControllo(cartellaPerCreare, relativoDelDocumento)) {
      return {
        ok: false,
        esito: `"${relativoDelDocumento}" is a TALOS control file (the agent's rules, not a project file), so document_create does not write it and nothing was written. `
          + 'Use scrivi with the same path instead: it asks the person first.',
      };
    }
    if (!accessoPienoAdesso
      && motivoDelSegreto({ tipo: 'scrivi', percorso: relativoDelDocumento, cartella: cartellaPerCreare })) {
      return {
        ok: false,
        esito: `"${relativoDelDocumento}" may hold keys or passwords, so document_create does not write it and nothing was written. `
          + 'Use scrivi with the same path instead: it asks the person first.',
      };
    }

    let salvato;
    try {
      salvato = await creaFileWorkspaceFn({ cartella: cartellaPerCreare, nome: documento.fileName, bytes: documento.bytes, modalita, ...(sottocartella ? { sottocartella } : {}) });
    } catch (errore) {
      const dettaglio = errore instanceof WorkspaceFileError ? errore.message : (errore instanceof Error ? errore.message : String(errore));
      /*
       * ⛔⛔⛔ BC-11 — ERA QUESTO MESSAGGIO A INSEGNARE `_p2.html`.
       *
       * Fino all'11/09/2026 un nome già preso rispondeva «Do not silently retry with the same name
       * — offer a different title, or ask»: cioè l'harness stesso diceva al modello di inventarsi un
       * NOME DIVERSO. Nelle due sessioni di BC-11 il modello ha fatto esattamente questo di sua
       * iniziativa — `_p2.html`, `_p3.html`, `_p4.html`, `_p5.html`, `_p6core.js` e poi un passo di
       * «assemblaggio» che non è mai arrivato in fondo.
       * ⇒ Un rifiuto deve nominare la STRADA GIUSTA, non solo vietarne una. È la forma che usa
       *   cline nell'errore del suo `insert_line` (`sdk-diff-edit-coordinator.ts:401`, letto
       *   11/09/2026): non dice solo che il valore è fuori intervallo, dice «Use N to append at
       *   EOF» — il messaggio porta la mossa successiva.
       * ⛔ Il ramo `FILE_EXISTS` è distinto dagli altri perché è l'unico con una strada giusta da
       *   nominare: un tetto superato o un contenuto mancante vogliono altro, e il loro messaggio
       *   (scritto in `workspace-files.mjs`) lo dice già.
       */
      if (errore instanceof WorkspaceFileError && errore.code === 'FILE_EXISTS') {
        return {
          ok: false,
          esito: `"${sottocartella ? `${sottocartella}/${documento.fileName}` : documento.fileName}" already exists. To ADD to it, call document_create again with the same title and mode:"append" — the new body goes at the end of that same file. `
            + 'To make a separate file instead, use a different title. Do not invent numbered variants of the same name.',
        };
      }
      return {
        ok: false,
        esito: `"${documento.fileName}" was created and checked, but it could not be saved to the workspace: ${dettaglio}`,
      };
    }

    const testuale = TALOS_SOURCE_TEXT_FORMATS.includes(documento.format) || ['md', 'csv', 'html'].includes(documento.format);
    const valore = testuale ? new TextDecoder('utf-8').decode(documento.bytes) : `[binary ${documento.format} file, ${documento.bytes.byteLength} bytes]`;
    /*
     * ⛔ PO-05 — `[binary docx file, 7714 bytes]` è una riga onesta e inservibile: dice che il file
     *   esiste e non dà modo di averlo. L'allegato viaggia accanto al valore (mai al posto suo: chi
     *   legge la chat come testo continua a vedere la stessa riga di prima) e porta il minimo per
     *   costruire il collegamento — nome, formato, byte. I BYTE no: quelli stanno dietro la rotta.
     * ⛔ Vale per TUTTI i formati, non solo i binari: anche un `.md` generato si scarica con un clic,
     *   ed è la differenza fra «te lo mostro» e «te lo do».
     */
    /*
     * ⛔ BC-11 — `esisteva` era scritto `false` a mano, e la ragione stava nel commento sopra
     *   («creaFileWorkspaceFn rifiuta un nome già esistente, quindi ogni successo qui È per
     *   costruzione un file nuovo»). Con `mode:"append"` quella costruzione non vale più: un
     *   successo può ora atterrare su un file che c'era. Si legge dall'esito VERO della scrittura
     *   (`salvato.accodato`), mai da una costanza che non è più vera — un pannello Review che dice
     *   «nuovo» su un file cresciuto è la stessa classe di bugia che questo file rifiuta altrove.
     */
    onEvento(eventoPerScrittura({
      percorso: percorsoNellAlbero(salvato.percorso),
      contenuto: valore,
      esisteva: salvato.accodato === true,
      allegato: { nome: documento.fileName, formato: documento.format, byte: documento.bytes.byteLength },
    }));

    /*
     * La copia durevole in Libreria, come per gli artefatti HTML. ⛔ Non blocca e non fa fallire il
     * giro: se la Libreria non è scrivibile il documento resta comunque nel workspace, dove il
     * modello l'ha messo — meglio un documento senza copia che un giro rotto per una scrittura. Il
     * motivo si vede nel log del server, mai in silenzio.
     * ⛔ I binari viaggiano in base64 (`salvaVoce` lo prevede): un `docx` dentro un campo di testo
     *   non è UTF-8 valido e si corromperebbe.
     */
    /*
     * ⛔ BC-11 — una AGGIUNTA non è una voce nuova di Libreria. Copiare in Libreria anche i pezzi
     *   accodati produrrebbe N voci con lo stesso nome per UN file (e `salvaVoce` le terrebbe
     *   tutte): la Libreria custodisce documenti, non frammenti. Il file intero resta nel
     *   workspace, che è dove il modello e la persona lo vedono; la copia durevole si fa quando il
     *   documento NASCE. ⇒ Se un giorno servirà la copia del file completo, vorrà rileggere il
     *   file dal disco — non concatenare i pezzi qui, che sarebbe un secondo stato da tenere
     *   allineato.
     */
    if (salvato.accodato !== true) {
      try {
        await salvaVoceLibreriaFn({
          cartella: await cartellaDatiDelProgetto(),
          nome: documento.fileName,
          mediaType: documento.mediaType,
          origine: 'generated',
          modello, // ⭐ BC-38: chi ha scritto il documento, letto dal meta e mai dedotto dal nome
          ...(testuale
            ? { testo: new TextDecoder('utf-8').decode(documento.bytes) }
            : { base64: Buffer.from(documento.bytes).toString('base64') }),
        });
      } catch (errore) {
        console.error('[documents] copy to Library failed:', errore instanceof Error ? errore.message : errore);
      }
    }

    const dimensione = Math.max(1, Math.round(documento.bytes.byteLength / 1024));
    /*
     * ⛔⛔ BC-11 — L'ESITO DICE LA MOSSA SUCCESSIVA, ed è la parte che fa risparmiare i giri.
     *   Lo schema di `document_create` vive nel kernel e non nomina `mode` (fuori dalla mia lane:
     *   vedi il rapporto), quindi l'UNICO canale per far sapere al modello che l'aggiunta esiste è
     *   il risultato dell'attrezzo — che il modello legge per intero, a ogni giro. È la stessa
     *   scelta di hermes-agent v0.21 (`tools/file_tools.py:2729`), che nella risposta di
     *   `write_file` mette «The result's verified:true means the on-disk content hash was
     *   confirmed — do NOT re-read the file to check the write landed»: una riga nell'esito che
     *   toglie un giro di verifica a ogni scrittura.
     * ⛔ Solo per i formati accodabili: suggerire l'aggiunta su un `.docx` sarebbe un consiglio che
     *   porta a un file corrotto.
     */
    const comeContinuare = formatoAccodabile(documento.format)
      ? ' To make it longer, call document_create again with the same title and mode:"append" instead of writing a second file.'
      : '';
    /* Owner 26/09/2026: l'esito dice il percorso COMPLETO — relativo allo spazio di lavoro e sul disco — così il modello
     * non deve cercarlo con `elenca`/`cerca` come nella sessione `c15ba17c`. */
    const doveRelativo = salvato.percorso ?? documento.fileName;
    const sulDisco = typeof salvato.assoluto === 'string' ? ` at ${salvato.assoluto}` : '';
    if (salvato.accodato === true) {
      const totale = Math.max(1, Math.round((salvato.byteTotali ?? documento.bytes.byteLength) / 1024));
      return {
        ok: true,
        esito: `Appended ${dimensione} KB to "${doveRelativo}"${sulDisco} — it is now ${totale} KB. Checked by reopening it: ${controllo.detail}.${comeContinuare}`,
      };
    }
    return {
      ok: true,
      esito: `Created "${doveRelativo}" (${dimensione} KB)${sulDisco || ' in the workspace'}. Checked by reopening it: ${controllo.detail}.${comeContinuare}`,
    };
  };

  /*
   * ⭐⭐⭐ 29/8 — side-channel dell'attrezzo `generate_image`
   * (talosHarness.mjs), STESSO principio di `onDocumento` appena
   * sopra: il kernel resta a zero dipendenze, la chiamata vera vive
   * qui (`image-generator.mjs`). A differenza di `onDocumento` non
   * c'è un passo "verify" separato — `generaImmagineFn` stessa lancia
   * se la risposta è malformata (vedi la sua doc, `TALOS_IMAGE_*`),
   * quindi il primo `try` copre GENERAZIONE, non solo la chiamata di
   * rete grezza.
   */
  const onImmagine = async (argomenti, controlli) => {
    // ⛔ difesa in profondità: `immagine` è SEMPRE presente quando session-registry.mjs offre questo attrezzo (config.mjs, parseImmagine non torna mai undefined) — ma un chiamante diverso di agent-service.mjs che offra 'generate_image' senza wireare `immagine` non deve MAI vedere un crash, stesso principio onesto di web_search senza provider.
    if (!immagine) {
      return { ok: false, esito: 'image generation is not configured on this harness: no model was set.' };
    }
    /* ⛔ Reperto 10 Gemini (02/12, riga 290): la cartella delle creazioni bloccata si rifiuta PRIMA della generazione a pagamento; il
     *   nome vero del file si ricontrolla dopo (sotto), quando si conosce. */
    const bloccataPrima = await controlli?.bloccato?.(cartellaPerCreare);
    if (bloccataPrima) return { ok: false, esito: `REFUSED. ${bloccataPrima} Nothing was created.` };
    let immagineGenerata;
    const prompt = String(argomenti?.prompt ?? '');
    try {
      /* L-1 del kit (owner 29/10/2026 sera): la chiave va solo all'indirizzo di OpenRouter scelto dalla persona, come la chat */
      let baseUrl = null;
      try { baseUrl = typeof baseImmaginiFn === 'function' ? baseImmaginiFn() : null; } catch { baseUrl = null; }
      immagineGenerata = await generaImmagineFn({
        prompt, shape: argomenti?.shape, modello: immagine.modello, nativo: immagine.nativo, chiave, baseUrl,
      });
    } catch (errore) {
      const dettaglio = errore instanceof Error ? errore.message : String(errore);
      return { ok: false, esito: `The image was not generated: ${dettaglio}` };
    }

    const estensione = ESTENSIONE_PER_MEDIA_TYPE[immagineGenerata.mediaType] ?? 'png';
    /* ⛔ Cura F1 0.2.6: dove si salva (la cartella delle creazioni) non sta in una cartella bloccata del giro; prima di ogni scrittura */
    const bloccato = await controlli?.bloccato?.(joinPercorso(cartellaPerCreare, `${immagineGenerata.fileStem}.${estensione}`));
    if (bloccato) return { ok: false, esito: `REFUSED. ${bloccato} Nothing was created.` };
    let persistito = null;
    if (typeof persistGeneratedImageFn === 'function') {
      try {
        persistito = await persistGeneratedImageFn({
          bytes: immagineGenerata.bytes,
          mimeType: immagineGenerata.mediaType,
          source: `openrouter/${immagine.modello}`,
          promptHash: createHash('sha256').update(prompt).digest('hex'),
        });
      } catch (errore) {
        const dettaglio = errore instanceof Error ? errore.message : String(errore);
        return {
          ok: false,
          esito: `The image was generated but could not be saved safely: ${dettaglio}. Check local storage in Doctor before trying again.`,
        };
      }
    }
    let salvato;
    try {
      salvato = await creaFileWorkspaceFn({ cartella: cartellaPerCreare, nome: `${immagineGenerata.fileStem}.${estensione}`, bytes: immagineGenerata.bytes });
    } catch (errore) {
      if (persistito?.id && typeof removeGeneratedImageFn === 'function') await removeGeneratedImageFn(persistito.id).catch(() => {});
      const dettaglio = errore instanceof WorkspaceFileError ? errore.message : (errore instanceof Error ? errore.message : String(errore));
      return {
        ok: false,
        esito: `The image was generated but could not be saved to the workspace: ${dettaglio}. Do not silently retry with the same prompt — offer a different title, or ask.`,
      };
    }

    // ⛔ mai i byte grezzi dentro un evento SSE/JSON (non sono UTF-8 valido) — stessa disciplina già in uso per un documento binario in onDocumento.
    /*
     * ⛔⛔ 10/09, owner: «OGNI artefatto va salvato in libreria». Misurato in questo file prima di
     *   toccarlo: `salvaVoceLibreriaFn` era chiamata DUE volte — per l'artefatto HTML e per il
     *   documento — e l'immagine generata non era nessuna delle due. Finiva solo nel workspace, e chi
     *   riapriva la sessione domani non la ritrovava fra le cose prodotte.
     * ⛔ Come per l'artefatto e il documento, questa scrittura NON blocca e non fa fallire il giro: se
     *   la Libreria non è scrivibile l'immagine resta comunque nel workspace, dove il modello l'ha
     *   messa. Meglio un'immagine senza copia che un giro rotto per una copia.
     * ⛔ I byte viaggiano in base64 (`salvaVoce` lo prevede): un PNG dentro un campo di testo non è
     *   UTF-8 valido e si corromperebbe — lo stesso motivo per cui il documento binario fa così.
     */
    try {
      await salvaVoceLibreriaFn({
        cartella: await cartellaDatiDelProgetto(),
        nome: `${immagineGenerata.fileStem}.${estensione}`,
        mediaType: immagineGenerata.mediaType,
        origine: 'generated',
        /* ⭐ BC-38: qui l'autore è il modello di IMMAGINE, non quello della conversazione — sono
           due cose diverse (`immagine.modello`, riga 1303) e scriverne uno per l'altro sarebbe una
           provenienza falsa. Ripiego sul modello della sessione solo se il primo manca. */
        modello: immagine?.modello || modello,
        base64: Buffer.from(immagineGenerata.bytes).toString('base64'),
      });
    } catch (errore) {
      console.error('[images] copy to Library failed:', errore instanceof Error ? errore.message : errore);
    }
    /*
     * ⛔ PO-05, stessa cura del documento: `[image image/png, 51234 bytes]` è una riga onesta e
     *   inservibile. Con l'allegato accanto, la chat costruisce la scheda con nome, formato,
     *   dimensione misurata e il collegamento che scarica i byte veri.
     */
    onEvento(eventoPerScrittura({
      percorso: percorsoNellAlbero(salvato.percorso),
      contenuto: `[image ${immagineGenerata.mediaType}, ${immagineGenerata.bytes.byteLength} bytes]`,
      esisteva: false,
      allegato: { nome: `${immagineGenerata.fileStem}.${estensione}`, formato: estensione, byte: immagineGenerata.bytes.byteLength },
    }));

    const dimensioneKb = Math.max(1, Math.round(immagineGenerata.bytes.byteLength / 1024));
    return {
      ok: true,
      esito: `Generated and saved "${salvato.percorso}" (${dimensioneKb} KB) with ${immagine.modello}.`,
    };
  };

  /*
   * ⭐⭐⭐ 29/8 — FASE N (Libreria), prima fetta. `argomenti` è quello che
   * il modello ha scritto (i nomi di campo inglesi dello schema JSON —
   * `origin`/`file_type`/`page_size`/`page_token`, ecc., mai tradotti
   * qui): la traduzione verso i nomi italiani di library-store.mjs vive
   * SOLO in questi quattro punti, che il kernel non vede.
   *
   * `cursoriLibreria` — una Map per QUESTO run (stessa vita di
   * `libraryListCursors` mobile, un'istanza per chat): un `page_token`
   * sopravvive fra i giri dello STESSO run, non fra due run diversi —
   * un resume/follow-up ricostruisce agent-service da capo, quindi un
   * token vecchio torna onestamente CURSOR_INVALID (il contratto del
   * tool lo prevede già, mai un crash).
   */
  const cursoriLibreria = creaCursoriLibreria();
  const onLibreriaLista = async (argomenti) => {
    const voci = await elencaVociFn({ cartella: await cartellaDatiDelProgetto() });
    return impaginaVociLibreria(voci, {
      origine: argomenti?.origin ?? 'all',
      fileType: argomenti?.file_type ?? 'all',
      pageSize: argomenti?.page_size ?? 10,
      pageToken: argomenti?.page_token,
    }, cursoriLibreria);
  };
  const onLibreriaCerca = async (argomenti) => {
    const voci = await elencaVociConTestoFn({ cartella: await cartellaDatiDelProgetto() });
    return cercaVociLibreria(voci, { query: argomenti?.query ?? '', limit: argomenti?.limit ?? 5, offset: argomenti?.offset ?? 0 });
  };
  const onLibreriaLeggi = async (argomenti) => leggiVoceFn({ cartella: await cartellaDatiDelProgetto(), id: argomenti?.id ?? '' });
  const onLibreriaOrigine = async (argomenti) => origineVoceFn({ cartella: await cartellaDatiDelProgetto(), id: argomenti?.id ?? '' });

  /*
   * ⭐⭐⭐ 29/8 — FASE N, seconda fetta (mutazioni). Stesso contratto
   * ESATTO di onDocumento/onImmagine sopra: `(spec) => {ok, esito}` —
   * il kernel passa `argomenti` (i nomi di campo inglesi dello schema
   * JSON: id/name/reference) verbatim; questi tre scrivono il
   * messaggio finale PER INTERO (a differenza dei 4 callback di
   * lettura sopra, che tornano dati grezzi per un formattatore del
   * kernel — qui l'esito è un singolo messaggio, non una pagina).
   */
  const onLibreriaRinomina = async (argomenti) => {
    const risultato = await rinominaVoceFn({ cartella: await cartellaDatiDelProgetto(), id: argomenti?.id ?? '', nome: argomenti?.name ?? '' });
    if (!risultato) {
      return { ok: false, esito: `No Library file has the id "${argomenti?.id}". Use library_find to find it.` };
    }
    return { ok: true, esito: `Renamed «${risultato.nomePrima}» to «${risultato.nomeDopo}».` };
  };

  const onLibreriaElimina = async (argomenti) => {
    /*
     * ⭐ (16/09/2026) — via a LOTTI (richiesta owner): `ids` array non vuoto ⇒ si elaborano SOLO
     * gli `ids` — `id` NON si processa a parte (ramo nuovo, non una fusione; lo schema chiede al
     * modello di ripetere in `id` il primo degli `ids` per compatibilità col campo richiesto).
     * Un id già sparito NON è un guasto: finisce nell'elenco degli assenti, l'esito resta onesto.
     * In ogni altro caso (`ids` assente o array vuoto) il flusso singolo resta IDENTICO a prima.
     */
    if (Array.isArray(argomenti?.ids) && argomenti.ids.length > 0) {
      const { eliminate, assenti } = await eliminaVociFn({ cartella: await cartellaDatiDelProgetto(), ids: argomenti.ids });
      const parti = [];
      if (eliminate.length > 0) {
        parti.push(`Removed ${eliminate.length} ${eliminate.length === 1 ? 'file' : 'files'} from the Library: `
          + eliminate.map((voce) => `«${voce.nome}»`).join(', ') + '.');
      }
      if (assenti.length > 0) parti.push(`Not found in the Library (already gone?): ${assenti.join(', ')}.`);
      return { ok: true, esito: parti.join(' ') || 'Nothing was deleted.' };
    }
    const risultato = await eliminaVoceFn({ cartella: await cartellaDatiDelProgetto(), id: argomenti?.id ?? '' });
    if (!risultato) {
      return { ok: false, esito: `No Library file has the id "${argomenti?.id}". It may already be gone.` };
    }
    return { ok: true, esito: `«${risultato.nome}» has been removed from the Library.` };
  };

  /*
   * ⭐⭐⭐ 29/8 — FASE N, library_export. A differenza di onDocumento/
   * onImmagine (generano contenuto NUOVO): qui il contenuto esiste già
   * nella Libreria — "esportare" sul desktop vuol dire materializzarlo
   * come file vero DENTRO il workspace stesso, riusando
   * `creaFileWorkspaceFn` (già iniettato per onDocumento/onImmagine,
   * nessuna funzione nuova). Nessun picker di sistema: quel confine
   * (Libreria privata → storage condiviso) esiste solo su Android —
   * vedi la doc nel kernel. Un nome già occupato nel workspace
   * rifiuta onestamente (`creaFileWorkspaceFn` lancia `FILE_EXISTS`),
   * mai una sovrascrittura silenziosa.
   */
  /**
   * L'anteprima che finisce nell'evento a schermo, decisa dal MEDIA TYPE e non dal caso: il testo si legge, il
   * binario si DICHIARA. ⛔ Mai un `toString('utf8')` alla cieca sui byte di uno zip o di un PDF — a schermo
   * arriverebbero righe di caratteri sostituti, cioè un contenuto che il file non ha. Il confine testo/binario è
   * quello già in uso in `context-asset-adapter.mjs` (`text/*` più `application/json`), esteso ai suffissi
   * `+json`/`+xml` che l'ecosistema usa per i formati derivati: non un criterio nuovo inventato qui.
   */
  function anteprimaDiUnFileEsportato({ mediaType, bytes }) {
    const tipo = String(mediaType || 'application/octet-stream');
    const testuale = tipo.startsWith('text/') || tipo === 'application/json' || tipo === 'application/xml'
      || tipo.endsWith('+json') || tipo.endsWith('+xml');
    return testuale ? bytes.toString('utf8') : `[${tipo}, ${bytes.byteLength} bytes]`;
  }

  const onLibreriaEsporta = async (argomenti) => {
    const voci = await elencaVociFn({ cartella: await cartellaDatiDelProgetto() });
    const trovata = trovaVoceLibreria(voci, argomenti?.reference ?? '');
    if (!trovata) {
      return { ok: false, esito: `No available Library file exactly matches "${argomenti?.reference}". Ask for the exact filename or Library id.` };
    }
    if (trovata.ambiguo) {
      return { ok: false, esito: `More than one Library file is named "${argomenti?.reference}". Ask the user which one; do not choose for them.` };
    }
    /*
     * ⛔⛔⛔ 14/09 (F03 della review, riprodotto): qui si leggeva con `leggiVoceFn`, cioè la porta del MODELLO, che
     *   decodifica in utf8 tutto ciò che non è un'immagine. Un `.docx` (che è uno zip), un `.pdf`, un `.xlsx`
     *   passavano da lì e ogni byte non valido diventava U+FFFD, IRREVERSIBILMENTE: l'esportazione consegnava un
     *   file rotto dichiarando «Exported», con un conteggio di byte che non era nemmeno quello del file vero.
     *   La porta giusta esiste da sempre ed è la stessa dello scarico dalla UI — `leggiBytesVoce`.
     * ⛔ E il suo rifiuto si dice: il tetto dei 64 MB e la scheda-senza-file LANCIANO. Un attrezzo del modello non
     *   deve esplodere per questo, ma nemmeno tacere: torna `ok:false` col motivo, e nessun file scritto.
     */
    let letta;
    try {
      letta = await leggiBytesVoceFn({ cartella: await cartellaDatiDelProgetto(), id: trovata.id });
    } catch (errore) {
      const dettaglio = errore instanceof Error ? errore.message : String(errore);
      return { ok: false, esito: `"${trovata.nome}" could not be read from the Library: ${dettaglio}. No copy was saved.` };
    }
    if (!letta) {
      return { ok: false, esito: `"${trovata.nome}" is no longer available. No copy was saved.` };
    }
    const { bytes } = letta;
    /* ⛔ 07/11/2026 (stesso ALTO di document_create): una voce della Libreria che si chiama CLAUDE.md o AGENTS.md si esportava alla
       radice del progetto senza carta, cioè diventava le regole dell'agente. Fuori dall'Accesso pieno non si copia: `scrivi` chiede. */
    if (!inAccessoPieno() && ePercorsoDiControllo(cartellaPerCreare, letta.nome)) {
      return {
        ok: false,
        esito: `"${letta.nome}" is a TALOS control file (the agent's rules, not a project file), so library_export does not copy it there and nothing was written. `
          + `If the person wants this content there, read it with library_read and use scrivi with the path "${letta.nome}": it asks the person first.`,
      };
    }
    /* ⛔ Revisori del giro 2 (08/11/2026, BASSO): document_create rifiutava un nome che può tenere chiavi o password (`.env`,
       `credentials.json`…), library_export no: una voce della Libreria con quel nome si copiava nel progetto senza carta. Stesso
       rifiuto, stessa via d'uscita (`scrivi` chiede alla persona). Accesso pieno: si copia. Un nome ordinario non cambia (375). */
    if (!inAccessoPieno() && motivoDelSegreto({ tipo: 'scrivi', percorso: letta.nome, cartella: cartellaPerCreare })) {
      return {
        ok: false,
        esito: `"${letta.nome}" may hold keys or passwords, so library_export does not copy it there and nothing was written. `
          + `If the person wants this content there, read it with library_read and use scrivi with the path "${letta.nome}": it asks the person first.`,
      };
    }
    let salvato;
    try {
      salvato = await creaFileWorkspaceFn({ cartella: cartellaPerCreare, nome: letta.nome, bytes });
    } catch (errore) {
      const dettaglio = errore instanceof WorkspaceFileError ? errore.message : (errore instanceof Error ? errore.message : String(errore));
      return { ok: false, esito: `"${letta.nome}" could not be saved into the workspace: ${dettaglio}. Do not silently retry with the same name — offer a different name, or ask.` };
    }
    // ⛔ mai i byte grezzi dentro un evento SSE/JSON — stessa disciplina già in uso per un documento/immagine binari in onDocumento/onImmagine.
    onEvento(eventoPerScrittura({ percorso: percorsoNellAlbero(salvato.percorso), contenuto: anteprimaDiUnFileEsportato(letta), esisteva: false }));
    return { ok: true, esito: `Exported "${letta.nome}" into the workspace (${bytes.byteLength} bytes).` };
  };

  /*
   * ⭐⭐⭐ 29/8 — FASE N, terza fetta (library_context_policy_update).
   * `ricevutePolitica` — una Map per QUESTO run (stessa vita di
   * `cursoriLibreria` sopra): un `receipt_id` non sopravvive a un
   * resume — `undo` con un id di un run precedente torna onestamente
   * "non trovato" (mobile stesso lo prevede come esito normale).
   *
   * La validazione per-azione ("mode è richiesto solo per set_mode",
   * porto di `libraryContextPolicyTools.ts`, il `.superRefine` Zod
   * vive QUI perché il kernel passa `argomenti` verbatim, senza
   * saperne il significato) vive PRIMA della lettura della politica:
   * un input incompleto non deve costare un giro di I/O.
   */
  const ricevutePolitica = creaRicevutePoliticaLibreria();
  const onLibreriaPolitica = async (argomenti) => {
    const azione = argomenti?.action;
    const campoMancante = (campo) => ({ ok: false, esito: `${campo} is required when action is ${azione}. Nothing was changed.` });
    if (azione === 'set_mode' && typeof argomenti?.mode !== 'string') return campoMancante('mode');
    if (azione === 'set_enabled' && typeof argomenti?.enabled !== 'boolean') return campoMancante('enabled');
    if ((azione === 'include_files' || azione === 'exclude_files') && !Array.isArray(argomenti?.file_ids)) return campoMancante('file_ids');
    if (azione === 'undo' && typeof argomenti?.receipt_id !== 'string') return campoMancante('receipt_id');

    let attuale;
    try {
      attuale = await leggiPoliticaFn({ cartella: await cartellaDatiDelProgetto() });
    } catch (errore) {
      return { ok: false, esito: `The current Library policy could not be read. Nothing was changed. (${errore instanceof Error ? errore.message : String(errore)})` };
    }
    if (attuale.revision !== argomenti?.expected_revision) {
      return { ok: false, esito: `Library policy changed before this update (expected revision ${argomenti?.expected_revision}, current revision ${attuale.revision}). Read the current policy and ask again; nothing was changed.` };
    }

    if (azione === 'undo') {
      /*
       * ⭐⭐⭐ 29/8 — porto diretto di `receiptLookupIds` mobile
       * (`libraryContextPolicyTools.ts` righe 268-274): il messaggio
       * di successo finisce la frase con un punto subito dopo l'id
       * ("Undo receipt: libpol-xxx."), e un modello che lo rilegge e
       * lo cita può includere quel punto per errore — provato dal
       * vivo dalla mia stessa suite di test, non solo temuto: un
       * `\S+` naive nel MIO test ha catturato il punto, riproducendo
       * esattamente lo scenario che mobile aveva già previsto.
       */
      const idEsatto = String(argomenti.receipt_id).trim();
      const idSenzaPunteggiatura = idEsatto.replace(/[.,;:!?]+$/u, '');
      const ricevuta = ricevutePolitica.get(idEsatto) ?? (idSenzaPunteggiatura !== idEsatto ? ricevutePolitica.get(idSenzaPunteggiatura) : undefined);
      if (!ricevuta || ricevuta.revisioneDopo !== attuale.revision) {
        return { ok: false, esito: 'That Library policy undo receipt is missing, expired, already used, or belongs to another scope. Nothing was changed.' };
      }
      let ripristinata;
      try {
        ripristinata = await scriviPoliticaFn({ cartella: await cartellaDatiDelProgetto(), valore: ricevuta.prima, revisioneAttesa: attuale.revision });
      } catch (errore) {
        return { ok: false, esito: `The Library policy could not be restored: ${errore instanceof Error ? errore.message : String(errore)}` };
      }
      ricevutePolitica.delete(ricevuta.receiptId);
      return { ok: true, esito: `Restored the previous Library policy at revision ${ripristinata.revision}.` };
    }

    let prossima = { enabled: attuale.enabled, mode: attuale.mode, includedFileIds: attuale.includedFileIds, excludedFileIds: attuale.excludedFileIds };
    if (azione === 'set_mode') {
      if (!MODALITA_SUPPORTATE_LIBRERIA.includes(argomenti.mode)) {
        return { ok: false, esito: `This harness only supports the "${MODALITA_SUPPORTATE_LIBRERIA[0]}" mode today; "${argomenti.mode}" is not implemented. Nothing was changed.` };
      }
      prossima.mode = argomenti.mode;
    } else if (azione === 'set_enabled') {
      prossima.enabled = argomenti.enabled;
    } else if (azione === 'include_files') {
      const aggiunte = new Set(argomenti.file_ids);
      prossima.includedFileIds = [...new Set([...attuale.includedFileIds, ...argomenti.file_ids])];
      prossima.excludedFileIds = attuale.excludedFileIds.filter((id) => !aggiunte.has(id));
    } else if (azione === 'exclude_files') {
      const aggiunte = new Set(argomenti.file_ids);
      prossima.excludedFileIds = [...new Set([...attuale.excludedFileIds, ...argomenti.file_ids])];
      prossima.includedFileIds = attuale.includedFileIds.filter((id) => !aggiunte.has(id));
    } else if (azione === 'clear_overrides') {
      prossima = { enabled: true, mode: MODALITA_SUPPORTATE_LIBRERIA[0], includedFileIds: [], excludedFileIds: [] };
    } else {
      return { ok: false, esito: `Unknown action "${azione}". Nothing was changed.` };
    }

    let aggiornata;
    try {
      aggiornata = await scriviPoliticaFn({ cartella: await cartellaDatiDelProgetto(), valore: prossima, revisioneAttesa: attuale.revision });
    } catch (errore) {
      return { ok: false, esito: `The Library policy could not be updated: ${errore instanceof Error ? errore.message : String(errore)}` };
    }
    const ricevuta = creaRicevutaPoliticaLibreria({ azione, prima: attuale, revisionePrima: attuale.revision, revisioneDopo: aggiornata.revision });
    ricordaRicevutaPoliticaLibreria(ricevutePolitica, ricevuta);
    return { ok: true, esito: `Updated the Library policy to revision ${aggiornata.revision}. Undo receipt: ${ricevuta.receiptId}.` };
  };

  /*
   * ⭐⭐⭐ FASE N, quarto sistema (30/8) — Notes. `cartellaNote` è GLOBALE
   * (non `cartella`, il workspace di questa sessione — vedi la doc in
   * notes-store.mjs) — stesso contratto "questo file non sa DOVE/COME"
   * dei callback Libreria sopra: `argomenti` verbatim, la traduzione
   * verso i nomi italiani dello store vive SOLO qui.
   */
  const onNoteLista = async (argomenti) => {
    const note = await elencaNoteFn({ cartella: cartellaNote });
    /*
     * ⛔ NON `Number(argomenti?.limit) || 20` — trovato da un test
     * proprio, non ipotizzato: `||` tratta `0` come assente e lo
     * riporterebbe al default 20 invece che al minimo 1. `limit:0` è
     * un valore VALIDO (fuori range, va clampato), non un'assenza.
     */
    const richiesto = Number(argomenti?.limit);
    const limite = Number.isFinite(richiesto) ? Math.min(Math.max(richiesto, 1), 50) : 20;
    return { note: note.slice(0, limite), totale: note.length };
  };

  const onNoteCrea = async (argomenti) => {
    try {
      const creata = await creaNotaFn({ cartella: cartellaNote, title: argomenti?.title, content: argomenti?.content });
      return { ok: true, esito: `Saved the note «${creata.titolo}» (id ${creata.id}).` };
    } catch (errore) {
      return { ok: false, esito: errore instanceof Error ? errore.message : String(errore) };
    }
  };

  const onNoteAggiorna = async (argomenti) => {
    // ⛔ Rifiutato QUI, non nello store: una patch vuota non è un errore di validazione del campo, è "niente da fare" — stesso principio del tool mobile (verbatim, notesWriteTools.ts).
    if (argomenti?.title === undefined && argomenti?.content === undefined) {
      return { ok: false, esito: 'Nothing to change: pass a new title, a new body, or both.' };
    }
    try {
      const aggiornata = await aggiornaNotaFn({ cartella: cartellaNote, id: argomenti?.id, title: argomenti?.title, content: argomenti?.content });
      return { ok: true, esito: `Updated the note «${aggiornata.titolo}».` };
    } catch (errore) {
      if (errore?.code === 'NOTE_NOT_FOUND') {
        return { ok: false, esito: 'There is no note with that id. Call notes_find to see the current ones.' };
      }
      return { ok: false, esito: errore instanceof Error ? errore.message : String(errore) };
    }
  };

  const onNoteElimina = async (argomenti) => {
    const id = argomenti?.id ?? '';
    // ⛔ Verificato PRIMA di cancellare (eliminaNotaFn è idempotente, mai un throw su un id già assente): stesso messaggio a due facce del tool mobile — "cancellata ora" contro "già assente, niente da fare".
    const esisteva = await leggiNotaFn({ cartella: cartellaNote, id });
    await eliminaNotaFn({ cartella: cartellaNote, id });
    return esisteva
      ? { ok: true, esito: 'That note has been deleted.' }
      : { ok: true, esito: 'There was no note with that id — nothing to delete.' };
  };

  /*
   * ⭐⭐⭐ FASE N, quinto sistema (30/8) — Tasks. `cartellaAttivita` è
   * GLOBALE (stesso principio di cartellaNote sopra). Stesso contratto
   * "questo file non sa DOVE/COME" dei callback Notes.
   */
  const onAttivitaLista = async (argomenti) => {
    const tutte = await elencaAttivitaFn({ cartella: cartellaAttivita });
    const stato = argomenti?.status ?? 'all';
    const filtrate = stato === 'all'
      ? tutte
      : tutte.filter((a) => (stato === 'done' ? a.stato === 'done' : a.stato !== 'done'));
    const richiesto = Number(argomenti?.limit);
    const limite = Number.isFinite(richiesto) ? Math.min(Math.max(richiesto, 1), 50) : 20;
    return { attivita: filtrate.slice(0, limite), totale: filtrate.length };
  };

  const onAttivitaCrea = async (argomenti) => {
    try {
      const creata = await creaAttivitaFn({ cartella: cartellaAttivita, title: argomenti?.title, description: argomenti?.description, priority: argomenti?.priority ?? 'normal' });
      return { ok: true, esito: `Added the task «${creata.titolo}» (id ${creata.id}).` };
    } catch (errore) {
      return { ok: false, esito: errore instanceof Error ? errore.message : String(errore) };
    }
  };

  const onAttivitaCompleta = async (argomenti) => {
    try {
      const stato = argomenti?.status ?? 'done';
      const aggiornata = await completaAttivitaFn({ cartella: cartellaAttivita, id: argomenti?.id, status: stato });
      return { ok: true, esito: stato === 'done' ? `Marked «${aggiornata.titolo}» as done.` : `Moved «${aggiornata.titolo}» to ${stato}.` };
    } catch (errore) {
      if (errore?.code === 'TASK_NOT_FOUND') {
        return { ok: false, esito: 'There is no task with that id. Call tasks_find to see the current ones.' };
      }
      return { ok: false, esito: errore instanceof Error ? errore.message : String(errore) };
    }
  };

  const onAttivitaAggiorna = async (argomenti) => {
    // ⛔ Rifiutato QUI, non nello store: una patch vuota non è un errore di validazione del campo, è "niente da fare" — stesso principio del tool mobile. Per marcare fatto/iniziato c'è tasks_complete, mai qui.
    if (argomenti?.title === undefined && argomenti?.description === undefined && argomenti?.priority === undefined) {
      return { ok: false, esito: 'Nothing to change: send at least a title, a description or a priority. To mark a task done, use tasks_complete.' };
    }
    try {
      const aggiornata = await aggiornaAttivitaFn({ cartella: cartellaAttivita, id: argomenti?.id, title: argomenti?.title, description: argomenti?.description, priority: argomenti?.priority });
      return { ok: true, esito: `Updated the task «${aggiornata.titolo}».` };
    } catch (errore) {
      if (errore?.code === 'TASK_NOT_FOUND') {
        return { ok: false, esito: 'There is no task with that id. Call tasks_find to see the current ones.' };
      }
      return { ok: false, esito: errore instanceof Error ? errore.message : String(errore) };
    }
  };

  const onAttivitaElimina = async (argomenti) => {
    const id = argomenti?.id ?? '';
    // ⛔ Stesso principio di onNoteElimina: verificato PRIMA di cancellare, per distinguere "cancellata ora" da "già assente".
    const esisteva = await leggiAttivitaFn({ cartella: cartellaAttivita, id });
    await eliminaAttivitaFn({ cartella: cartellaAttivita, id });
    return esisteva
      ? { ok: true, esito: 'That task has been deleted.' }
      : { ok: true, esito: 'There was no task with that id — nothing to delete.' };
  };

  /*
   * ⭐⭐⭐ FASE N, sesto sistema (30/8) — Memory. `cartellaMemoria` è
   * GLOBALE (stesso principio di cartellaNote/cartellaAttivita sopra).
   */
  const onMemoriaCerca = async (argomenti) => {
    const tutte = await elencaMemorieFn({ cartella: cartellaMemoria });
    const richiesto = Number(argomenti?.limit);
    const limite = Number.isFinite(richiesto) ? Math.min(Math.max(richiesto, 1), 20) : 5;
    // 27/09/2026: `inTutto` — senza risultati l'esito dice quante memorie ci sono e come vederle.
    return { ...cercaMemorie(tutte, { query: argomenti?.query ?? '', limit: limite }), inTutto: tutte.length };
  };

  /*
   * ⭐ 27/09/2026, decisione owner (`decisioni-owner-capacita-sezioni-27-09`, punti 2-3) — le letture NUOVE delle sezioni, un
   *   canale solo verso il kernel (`ATTREZZI_LETTURA_SEZIONI`). Il testo lo compongono `letture-delle-sezioni.mjs` e, per le
   *   conversazioni, `conversazioni-per-il-modello.mjs` dal registro.
   */
  const onLetturaSezione = async (nome, argomenti = {}) => {
    switch (nome) {
      // C5 (owner 10/10): memory_list + memory_search → memory_find, come note e attività
      case 'memory_find': return trovaMemorie(await elencaMemorieFn({ cartella: cartellaMemoria }), argomenti);
      // C5 (owner 10/10): notes_list + notes_search → notes_find, un elenco o una ricerca col contratto comune degli elenchi
      case 'notes_find': return trovaNote(await elencaNoteFn({ cartella: cartellaNote }), argomenti);
      case 'notes_read': {
        const id = String(argomenti?.id ?? '');
        return leggiNotaIntera(id ? await leggiNotaFn({ cartella: cartellaNote, id }) : null, { ...argomenti, id });
      }
      // C5 (owner 10/10): tasks_list + tasks_search → tasks_find, come le note
      case 'tasks_find': return trovaAttivita(await elencaAttivitaFn({ cartella: cartellaAttivita }), argomenti);
      // C5 (owner 10/10): library_list + library_search → library_find. Il testo estratto (pesante) si legge solo per una query.
      case 'library_find': {
        const cartella = await cartellaDatiDelProgetto();
        const query = typeof argomenti?.query === 'string' ? argomenti.query.trim() : '';
        const voci = query && query !== '*' ? await elencaVociConTestoFn({ cartella }) : await elencaVociFn({ cartella });
        return trovaLibreria(voci, argomenti);
      }
      case 'research_find': // C5 (owner 10/10): research_list + research_search → research_find
        return typeof onRicercaCerca === 'function' ? onRicercaCerca(argomenti) : 'deep research is not configured on this harness.';
      case 'conversation_search':
        return typeof conversazioniFn === 'function' ? conversazioniFn(argomenti) : 'conversations are not available on this harness.';
      default: throw new Error(`no section reader for ${nome}`);
    }
  };
  /* ⭐ 27/09/2026, punto 1 («memoria come Hermes»): il blocco per il prompt di una sessione NUOVA. Una ripresa e una figlia non
     lo leggono nemmeno (il kernel non lo userebbe; Hermes `delegate_tool.py:241`, `skip_memory=True`): la lettura in più
     ritardava la prima richiesta della figlia, e FIG-01 — che aspetta proprio quella — cadeva 2 volte su 3 nella suite intera.
     Un negozio illeggibile non ferma il giro: niente blocco, e gli attrezzi lo diranno. */
  const sessioneNuova = !(Array.isArray(messaggiIniziali) && messaggiIniziali.length > 0);
  const memorieNelPrompt = (sessioneNuova || ricostruisciContestoIniziale) && agentRole !== 'child'
    ? await elencaMemorieFn({ cartella: cartellaMemoria }).then(bloccoDelleMemorie, () => null)
    : null;
  segnaTappa(runId, null, 'memorie', { presenti: memorieNelPrompt !== null });

  const onMemoriaScrivi = async (argomenti) => {
    try {
      const { voce, duplicato } = await creaMemoriaFn({ cartella: cartellaMemoria, title: argomenti?.title, content: argomenti?.content, kind: argomenti?.kind ?? 'preference' });
      // ⛔ Porto diretto del ramo dedup mobile (memoryWriteTools.ts): un doppione NON è un fallimento, e' la postcondizione "c'e' gia' una memoria con questo titolo" gia' vera.
      return duplicato
        ? { ok: true, esito: `Already remembered as «${voce.titolo}» (id ${voce.id}). Nothing new was written. Use memory_update if the fact has changed.` }
        : { ok: true, esito: `Remembered as «${voce.titolo}» (id ${voce.id}): ${voce.contenuto}` };
    } catch (errore) {
      return { ok: false, esito: errore instanceof Error ? errore.message : String(errore) };
    }
  };

  const onMemoriaAggiorna = async (argomenti) => {
    if (argomenti?.title === undefined && argomenti?.content === undefined && argomenti?.kind === undefined) {
      return { ok: false, esito: 'Nothing to change: send at least one of title, content or kind. To remove the memory entirely, use memory_delete.' };
    }
    try {
      const aggiornata = await aggiornaMemoriaFn({ cartella: cartellaMemoria, id: argomenti?.id, title: argomenti?.title, content: argomenti?.content, kind: argomenti?.kind });
      return { ok: true, esito: `Memory «${aggiornata.titolo}» updated.` };
    } catch (errore) {
      if (errore?.code === 'MEMORY_NOT_FOUND') {
        return { ok: false, esito: `No memory has the id "${argomenti?.id}". Use memory_find to find the right one.` };
      }
      return { ok: false, esito: errore instanceof Error ? errore.message : String(errore) };
    }
  };

  const onMemoriaElimina = async (argomenti) => {
    const id = argomenti?.id ?? '';
    // ⛔ Stesso principio di onNoteElimina/onAttivitaElimina: verificato PRIMA di cancellare.
    const esisteva = await leggiMemoriaFn({ cartella: cartellaMemoria, id });
    await eliminaMemoriaFn({ cartella: cartellaMemoria, id });
    return esisteva
      ? { ok: true, esito: 'That memory has been removed from this device.' }
      : { ok: true, esito: `No memory has the id "${id}". It may already be gone.` };
  };

  try {
    segnaTappa(runId, null, 'sessione-pronta');
    const esito = await talosLavoraFn({
      cartella, task, modello, chiave, comandoProva, segnaleStop, messaggiIniziali, mobile,
      ...(segnalePausa ? { segnalePausa } : {}), // C3 tappa 4: la pausa di una delega
      ...(typeof fermataDallaPersona === 'function' ? { fermataDallaPersona } : {}), // decisione 166 (R1): chi ha fermato
      finestraToken, /* ⛔ BUG-5 (05/10/2026): inoltrata al kernel — la soglia diventa 0,75 della finestra VERA del modello */
      ...(limiteUscitaToken ? { limiteUscitaToken } : {}), // 21/10: il tetto d'uscita del riassunto (`tettoUscitaRiassunto`)
      ...(limiteUscitaToken ? { limiteUscitaDelModello: limiteUscitaToken } : {}), // CONTRATTO-R30-R31: e quello del giro
      ...(Number.isSafeInteger(tettoCompattazioneToken) && tettoCompattazioneToken > 0 ? { tettoCompattazioneToken } : {}), // 21/10: il tetto dell'ospite
      ...(Number.isSafeInteger(finestraDiLavoroToken) && finestraDiLavoroToken > 0 ? { finestraDiLavoroToken } : {}), // riga 31: la finestra di lavoro
      ...(finestraLocale && typeof finestraLocale === 'object' ? { finestraLocale } : {}), // L1 1.3 (A-3, A-4): la finestra viva del modello locale
      ...(senzaPersona === true ? { senzaPersona: true } : {}), // revisione blocco 5 (A-4): all'adattatore, sul rifiuto si riassume
      ...(nessunoDavanti === true ? { nessunoDavanti: true } : {}), // OB-REV-03: al kernel, il filo che mancava
      /* forma A (revisione del blocco permessi 04/11/2026, A1 e A2): il Full access dell'ospite arriva anche al cancello del nucleo */
      ...(typeof accessoPienoDellOspite === 'function' ? { accessoPienoDellOspite } : {}),
      /* K (forma permessi 2, 04/11/2026): con la cartella allargata (Accesso pieno da una cartella dell'elenco) il cancello critico riceve il progetto vero */
      ...(typeof cartellaCreazioni === 'string' && cartellaCreazioni !== '' && cartellaCreazioni !== cartella ? { progettiCritici: [cartellaCreazioni] } : {}),
      ...(typeof personaPresenteFn === 'function' ? { personaPresenteFn } : {}), // R-34 parte 2: la porta della presenza
      ...(promuoviDalTesto === true ? { promuoviDalTesto: true } : {}), // decisione 44: solo se l'ospite la chiede
      ...(statoCachePrecedente && typeof statoCachePrecedente === 'object' ? { statoCachePrecedente } : {}), // cache, punto 2
      ...(typeof fasciaDiServizioFn === 'function' ? { fasciaDiServizioFn } : {}),
      ...(typeof modelloRiassunto === 'string' && modelloRiassunto ? { modelloRiassunto } : {}), // 21/10 (CLI): il modello dei riassunti
      ...(Number.isFinite(finestraRiassuntoToken) && finestraRiassuntoToken > 0 ? { finestraRiassuntoToken } : {}),
      ...(typeof riservaRiassunto === 'string' && riservaRiassunto ? { riservaRiassunto } : {}), // C6-bis
      ...(Number.isFinite(finestraRiservaToken) && finestraRiservaToken > 0 ? { finestraRiservaToken } : {}),
      ...(origineRiassunto === 'persona' || origineRiassunto === 'ospite' ? { origineRiassunto } : {}),
      ...(statoModelliRiassunto instanceof Map ? { statoModelliRiassunto } : {}),
      ...(Number.isFinite(scartoMisurato) && scartoMisurato >= 0 ? { scartoMisurato } : {}), // revisione 6 della CLI (S2-2)
      ...(Number.isFinite(stimaAttrezziMisurati) && stimaAttrezziMisurati > 0 ? { stimaAttrezziMisurati } : {}), // revisione 8 della CLI (N1)
      ...(Number.isSafeInteger(nonEntraDetto) ? { nonEntraDetto } : {}), // revisione 7 della CLI (F6)
      ...(rifiutoNoto && typeof rifiutoNoto === 'object' ? { rifiutoNoto } : {}), // R11-7
      ...(typeof ripiegoDetto === 'string' && ripiegoDetto ? { ripiegoDetto } : {}), // R12-2
      ...(typeof controlloSpentoDetto === 'string' && controlloSpentoDetto ? { controlloSpentoDetto } : {}), // CONTRATTO-CONTROLLO-SPENTO
      ...(Array.isArray(richiesteNonInviate) && richiesteNonInviate.length ? { richiesteNonInviate } : {}), // R13-2
      ...(freno && typeof freno === 'object' ? { freno } : {}), // pezzo D del §4
      ...(typeof frenoVivo === 'function' ? { frenoVivo } : {}), // R10-3
      ...(Number.isSafeInteger(versioneGiro) && versioneGiro >= 0 ? { versioneGiro } : {}),
      ...(verdettoInAttesa === true ? { verdettoInAttesa: true } : {}),
      ...(Array.isArray(riassuntiVeri) && riassuntiVeri.length > 0 ? { riassuntiVeri } : {}), // pezzo E del §4
      ...(Number.isFinite(fattoreK) && fattoreK > 0 ? { fattoreK } : {}),
      ...(allegaSeTroppoGrande === true || typeof allegaSeTroppoGrande === 'function' ? { allegaSeTroppoGrande } : {}), // §4.2, regola N
      ...(segnaleSaltaRiassunto instanceof AbortSignal ? { segnaleSaltaRiassunto } : {}), // 21/10: lo Skip del riassunto atteso
      ...(typeof saltaRiassuntoFn === 'function' ? { saltaRiassuntoFn } : {}), // 22/10 (C): riarmato a ogni compattazione
      ...(Number.isSafeInteger(riassuntoInattivitaMs) && riassuntoInattivitaMs > 0 ? { riassuntoInattivitaMs } : {}),
      ...(Number.isSafeInteger(riassuntoTettoMs) && riassuntoTettoMs > 0 ? { riassuntoTettoMs } : {}),
      ...(recordCompattazioneIniziale ? { recordCompattazioneIniziale } : {}), // IST-REV-00b: il turno parte già proiettato
      ...(compattazioneIstantanea === true ? { compattazioneIstantanea: true } : {}), // IST-REV-00: la compattazione istantanea
      ...(riassuntoSicuroPerCache === true ? { riassuntoSicuroPerCache: true } : {}), // cache, punto 4
      ...(compattazionePronta ? { compattazionePronta } : {}),
      ...(compattazioneInArrivo ? { compattazioneInArrivo } : {}),
      ...(typeof onRichiestaSpedita === 'function' ? { onRichiestaSpedita } : {}), // L3-6: la scheda Contesto
      ...(typeof registraComandoFermabile === 'function' ? { registraComandoFermabile } : {}),
      ...(typeof segnalaUscitaSfondo === 'function' ? { segnalaUscitaSfondo } : {}),
      ...(checkpointSessionId ? { checkpointSessionId, checkpointOperation } : {}),
      ambienteComandiFn,
      ...(processOutputFn ? { captureProcessFn: ({toolCallId}, execute) => processOutputFn({runId, toolCallId}, execute) } : {}),
      ...(typeof processOutputReadFn === 'function' ? {readProcessOutputFn: processOutputReadFn} : {}),
      // ⭐ P-13 — il kernel lo mette in testa al prompt, subito dopo le istruzioni e PRIMA della
      // consegna: un contenuto stabile messo DOPO uno variabile non viene mai riusato dalla cache.
      contestoDelProgetto: testoContestoProgetto,
      ...(sospettoDelContesto ? { sospettoDelContesto } : {}),
      onGiro, onScrittura, onDelta, reasoning, contextHooks,
      progressoCompattazione: true, // lane CLI, 03/10/2026: la compattazione del giro dice i suoi passi (`compattazione-progresso`)
      ...(typeof onStoriaIniziale === 'function' ? { onStoriaIniziale } : {}),
      ...(ricostruisciContestoIniziale === true ? { ricostruisciContestoIniziale: true } : {}),
      fallbackProviders,
      ...(linguaInterfaccia ? { linguaInterfaccia } : {}),
      ...(linguaDelleRisposte ? { linguaDelleRisposte } : {}), // owner 28/10
      ...(linguaDelMessaggio ? { linguaDelMessaggio } : {}), // owner 28/10
      ...(catalogoBlocchi ? { catalogoBlocchi } : {}), // FE-003
      /* G-B2: con il catalogo e lo stato dei blocchi, `blocco_aggiorna` ha chi lo ospita; ogni versione è un evento durevole */
      ...(catalogoBlocchi && blocchiDellaConversazione ? creaOspiteDeiBlocchi({
        stato: blocchiDellaConversazione, conversazione: String(blocchiDellaConversazione.conversazione ?? ''),
        emetti: (valore) => onEvento({ type: 'CUSTOM', name: EVENTO_VERSIONE_DEL_BLOCCO, value: valore }, { durable: true }),
      }) : {}),
      ...(listaPassi === true ? { listaPassi: true, passiIniziali, onPassi } : {}), // FE-008
      onAvviso: async (messaggio, { ripetibile = false, nota = false, riga = null, dati = null } = {}) => {
        /* ⭐ L1 1.3 (owner 26/10/2026, bozzetto approvato): la finestra del modello locale allargata da sola è UNA RIGA di stato nella
           conversazione (come «Context compacted»), non una bolla del modello: evento durevole che il frontend disegna come separatore,
           coi dettagli a richiesta. `messaggio` resta la frase completa per chi non conosce l'evento (registro, esportazioni). */
        if (riga === 'finestra-locale' && dati && typeof dati === 'object') {
          await onEvento({ type: 'CUSTOM', name: 'talos.finestra-locale', value: { ...dati, testo: typeof messaggio === 'string' ? messaggio : String(messaggio?.testo ?? ''), at: new Date().toISOString() } }, { durable: true });
          return;
        }
        /*
         * ⭐ Decisione 116 C (owner 04/11/2026; forma §2-§4) — il rinnovo dell'accesso col piano ChatGPT a metà giro. Mai una bolla:
         *   - la riga VIVA «Rinnovo l'accesso a ChatGPT…» va sul canale dei ritentativi (`talos.provider-retry`, canale `rinnovo-accesso`),
         *     effimera come gli altri ritentativi, senza stato HTTP; sul telefono porta `chiedeTokenAllApp` e l'impronta del token rifiutato;
         *   - la riga QUIETA («rinnovato», «ripreso») è durevole (`talos.accesso-chatgpt`), una per giro, rileggibile dopo un reload.
         * Additivi: chi non li conosce li ignora (contratto dei CUSTOM). Mai un token, un codice o uno stato.
         */
        if (riga === 'rinnovo-accesso' && dati && typeof dati === 'object') {
          await onEvento({ type: 'CUSTOM', name: 'talos.provider-retry', value: {
            schema: 'talos.provider-retry.v1', threadId, runId, requestId: dati.requestId, fase: dati.fase,
            tentativo: dati.tentativo, tentativiMassimi: dati.tentativiMassimi, at: dati.at, canale: 'rinnovo-accesso',
            ...(dati.chiedeTokenAllApp === true ? { chiedeTokenAllApp: true } : {}),
            ...(typeof dati.impronta === 'string' && /^[0-9a-f]{16}$/u.test(dati.impronta) ? { impronta: dati.impronta } : {}),
          } });
          return;
        }
        if (riga === 'accesso-chatgpt' && dati && typeof dati === 'object') {
          await onEvento({ type: 'CUSTOM', name: 'talos.accesso-chatgpt', value: {
            schema: 'talos.accesso-chatgpt.v1', threadId, runId, esito: dati.esito, allInvio: dati.allInvio === true,
            testo: typeof messaggio === 'string' ? messaggio : String(messaggio?.testo ?? ''), at: new Date().toISOString(),
          } }, { durable: true });
          return;
        }
        /* FE-050 (disegno approvato dall'owner, 01/11/2026): «Aperto con l'altro motore» è un separatore che resta, come la finestra allargata */
        if (riga === 'ripiego-locale' && dati && typeof dati === 'object') {
          await onEvento({ type: 'CUSTOM', name: 'talos.ripiego-locale', value: { ...dati, testo: typeof messaggio === 'string' ? messaggio : String(messaggio?.testo ?? ''), ...(messaggio?.testoChiave ? { testoChiave: messaggio.testoChiave } : {}), at: new Date().toISOString() } }, { durable: true }); // la chiave: il telefono lo dice nella sua lingua (Mobile, 01/11)
          return;
        }
        /* ⛔ BUG-7 (04/10, owner): stesso messaggio = una bolla sola per sessione (Set sopra).
           ⛔ BUG-7-cura2: la dedup ora dura TUTTA la sessione (Set su consensiSessione), quindi chi ha
           un avviso che DEVE potersi ripetere lo dichiara: `onAvviso(testo, { ripetibile: true })` —
           oggi solo «chiave rifiutata» (runtime-owner-adapter.mjs:1155): due chiavi diverse dello
           stesso pool rifiutate in giri diversi sono DUE notizie, non una. */
        /* ⛔ BUG-18 (05/10, owner): `{ nota: true }` = telemetria di normalizzazione del fornitore
           (livelli adattati, campi non inviati): va nel journal DUREVOLE della sessione come evento
           CUSTOM `avviso-fornitore` (registrato, rileggibile) e MAI in bolla in chat. Il frontend
           non renderizza i CUSTOM che non conosce: la frase esiste, il registro la tiene, la chat tace. */
        if (nota) {
          await onEvento({ type: 'CUSTOM', name: 'avviso-fornitore', value: { messaggio } }, { durable: true });
          return;
        }
        if (!ripetibile) {
          /* ⛔ K4b × BUG-7 (07/10/2026): un avviso per la persona ora arriva anche come OGGETTO
             `{testo, testoChiave, testoParams}`, costruito NUOVO a ogni giro (`frasiAvvisi`). Confrontato per
             identità non sarebbe mai «già detto» e la bolla tornerebbe a ogni giro: la dedup legge il testo. */
          const giaDetto = typeof messaggio === 'string' ? messaggio : String(messaggio?.testo ?? '');
          if (avvisiFornitoreGiaDetti.has(giaDetto)) return;
          avvisiFornitoreGiaDetti.add(giaDetto);
        }
        const messageId = randomUUID();
        await onEvento(textMessageStart({ messageId, role: 'assistant' }), { durable: true });
        const delta = typeof messaggio === 'string' ? messaggio : messaggio.testo;
        const evento = textMessageContent({ messageId, delta });
        if (messaggio?.testoChiave) { evento.deltaChiave = messaggio.testoChiave; if (messaggio.testoParams) evento.deltaParams = messaggio.testoParams; }
        await onEvento(evento, { durable: true });
        await onEvento(textMessageEnd({ messageId }), { durable: true });
      },
      onCambioFornitore: async evento => {
        if (typeof depositaCambioFornitore !== 'function') throw new Error('The switch is not connected to the session.');
        for (const messageId of messaggiTestoPerGiro.values()) await onEvento(textMessageEnd({ messageId }), { durable: true });
        for (const messageId of messaggiRagionamentoPerGiro.values()) await onEvento(reasoningMessageEnd({ messageId }), { durable: true });
        for (const ids of toolCallIdStreamatiPerGiro.values()) for (const toolCallId of ids) await onEvento(eventoPerEsitoTool({ messageId: randomUUID(), toolCallId, content: 'Request interrupted before execution.', isError: true }), { durable: true });
        messaggiTestoPerGiro.clear(); messaggiRagionamentoPerGiro.clear(); toolCallIdStreamatiPerGiro.clear(); battitoDelRagionamento.chiudiTutti();
        const messageId = randomUUID();
        await onEvento(textMessageStart({ messageId, role: 'assistant' }), { durable: true });
        const deltaCambio = textMessageContent({ messageId, delta: evento.messaggio });
        if (evento.messaggioChiave) { deltaCambio.deltaChiave = evento.messaggioChiave; if (evento.messaggioParams) deltaCambio.deltaParams = evento.messaggioParams; }
        await onEvento(deltaCambio, { durable: true });
        await onEvento(textMessageEnd({ messageId }), { durable: true });
        await onEvento({ type: 'CUSTOM', name: 'cambio-fornitore', value: evento }, { durable: true });
        await depositaCambioFornitore(evento);
      },
      onConsumoFornitore: async evento => onEvento({ type: 'CUSTOM', name: 'consumo-fornitore', value: evento }, { durable: true }),
      /* Spesa di servizio (owner 30/10/2026, parte 2 A): i riassunti DENTRO il giro (segnati dal kernel) — riga col costruttore unico */
      /* Performance (30/10): col runId del giro, così il banco allinea la riga del riassunto alla talos.compattazione dello stesso giro */
      onConsumoDiServizio: async valore => onEvento({ type: 'CUSTOM', name: 'consumo-di-servizio', value: { ...valore, runId } }, { durable: true }),
      strumentiEstesi, ricercaWeb, richiediRicercaFn, onArtefatto, onAggiornaArtefatto, onDocumento, onImmagine, modelloPlanner,
      ...(typeof guardaImmagineFn === 'function' ? { onGuardaImmagine: guardaImmagineFn, vedeImmaginiFn } : {}), // owner 27/10/2026, view_image
      ...(typeof segretiConosciutiFn === 'function' ? { segretiConosciutiFn } : {}), // blocco 6, giro 2: le chiavi per valore, foto del web
      ...(typeof apriPaginaLocaleFn === 'function' ? { apriPaginaLocaleFn, vedeImmaginiFn } : {}), // owner 27/10/2026, local_page
      ...(typeof leggiPaginaBrowserFn === 'function' ? { leggiPaginaBrowserFn } : {}), // decisione 201, browser_page
      ...(paginaBrowser !== undefined ? { paginaBrowser } : {}), // decisione 201: la nota della pagina, solo se il messaggio la porta
      ...(typeof motoreInCaricamentoFn === 'function' ? { motoreInCaricamentoFn } : {}), // 01/11/2026: «while the model was still loading»
      ...(typeof prezzoDelModelloFn === 'function' ? { prezzoDelModelloFn } : {}), // decisioni 57 e 144: i dollari sulla carta della ricerca
      /* computer use (04/11/2026): il nucleo lo offre solo se il modello vede le immagini, quindi `vedeImmaginiFn` va con l'ospite */
      ...(typeof onComputerUseFn === 'function' ? { onComputerUseFn, vedeImmaginiFn } : {}),
      ...(ponteAcceso ? { attrezziDifferiti } : {}), // 19/10: `true` o `'essenziali'` (il modello locale del telefono), inoltrato com'è
      ...(ricercaDavanti === true ? { ricercaDavanti: true } : {}), // ricerca a due porte, 01/11/2026
      ...(strumentiDaSoli === true ? { strumentiDaSoli: true } : {}), // lavoro 11, strumenti usati da soli
      ...(chiamataIniziale ? { chiamataIniziale } : {}), // ricerca a due porte: la chiamata della persona, solo il primo passo
      ...(ponteAcceso && Number.isSafeInteger(finestraPerGliAttrezzi) && finestraPerGliAttrezzi > 0 ? { finestraPerGliAttrezzi } : {}), // L1, 20/10
      // ⭐ L9 (12/09/2026) — inoltrati SENZA logica propria, come tutto il resto in questo file:
      // la cache della corsa e la finestra della pagina le costruisce `research-orchestrator.mjs`
      // («raccolta viva»). Assenti ⇒ il kernel si comporta esattamente come ieri.
      cacheWeb, onPaginaLetta,
      livelloAccesso, modalitaOperativa, chiediApprovazioneFn, chiediDomandaFn, figliaChiedeAllaPersona, fileAdottatiDallaPersona, presentaPianoFn,
      ...(typeof testoDellaPersona === 'string' ? { testoDellaPersona } : {}),
      ...(senzaIstruzioniDelProgetto === true ? { senzaIstruzioniDelProgetto: true } : {}), // le sezioni: `runtime-owner-adapter.mjs`
      ...(Number.isSafeInteger(giriMassimi) && giriMassimi > 0 ? { _giriMassimiInterno: giriMassimi } : {}), // /goal G5
      agentRole, askParentFn, answerChildQuestionFn, askChildFn, answerParentQuestionFn, onWorkflowPlanPropose, listChildrenFn, stopChildFn, pauseChildFn, resumeChildFn, retryChildFn,
      ...(typeof steerChildFn === 'function' ? { steerChildFn } : {}), ...(typeof continueChildFn === 'function' ? { continueChildFn } : {}),
      modalitaOperativaCorrenteFn, figliViviAllAvvio, permessiCorrentiFn,
      hookFn: hookFnConPlugin, permessiPerAttrezzo, onDelega, coordinazioneFn, agentiDelegaFn, codaMessaggiFn,
      /* A13 (owner 10/10/2026, «Sì, come nella CLI»): i GIRI IN TONDO anche sul desktop — la stessa chiamata con lo stesso risultato
         dalla 2ª volta arriva al modello come una nota, alla 5ª si chiede alla persona (carta «giri-in-tondo», session-registry);
         senza nessuno che risponda il giro si ferma col suo motivo. Visto dal vivo: gpt-5-nano, 82 `leggi` identiche di fila. */
      guardiaGiriInTondo: true,
      firma, toolMcp, chiamaToolMcpFn, skillsDisponibili, caricaSkillFn, toolPlugin, eseguiToolPluginFn,
      onLibreriaLista, onLibreriaCerca, onLibreriaLeggi, onLibreriaOrigine,
      onLibreriaRinomina, onLibreriaElimina, onLibreriaEsporta, onLibreriaPolitica,
      onNoteLista, onNoteCrea, onNoteAggiorna, onNoteElimina,
      onAttivitaLista, onAttivitaCrea, onAttivitaCompleta, onAttivitaAggiorna, onAttivitaElimina,
      onMemoriaCerca, onMemoriaScrivi, onMemoriaAggiorna, onMemoriaElimina,
      onLetturaSezione, memorieNelPrompt, // 27/09/2026, decisione owner: le letture delle sezioni e le memorie nel prompt
      onWorkflowFn, // F-012 (piano 0.1.19 §1.5): i tre attrezzi dei run, inoltrato com'è
      ...(typeof onFlussoFn === 'function' ? { onFlussoFn } : {}), // card 029 round 4: workflow_run's host, forwarded as is; absent ⇒ absent
      onAutomazioneFn, // automazioni a due porte (08/10/2026): inoltrato com'è
      onFornitoriFn, // 0.1.25: i fornitori esclusi, inoltrato com'è
      onImpostazioniFn, // Fase 8 (01/11/2026): `app_settings`, inoltrato com'è (lezione del 17/10: un'opzione nuova lungo tutto il filo)
      onObiettivoFn, // /goal G6: l'obiettivo, inoltrato com'è
      onAnnullaFileFn, // R5.11: annullare le modifiche ai file, inoltrato com'è
      lavoroDellAgenteFn, // R-26 B: inoltrato com'è (lezione del 17/10: un'opzione nuova si porta lungo tutto il filo)
      onSegnalazioneFn, // «Segnala un problema» (29/10/2026): inoltrato com'è
      aiutoTalos, // Centro assistenza (01/11/2026): inoltrato com'è (lezione del 17/10: un'opzione nuova lungo tutto il filo)
      onTelefoniFn, // R5.12: i telefoni collegati, inoltrato com'è
      onLuoghiFn, // computer use (04/11/2026): i luoghi ricordati, inoltrato com'è
      onRichiestaPianoFn, // Rilievo 3 (§1.7): la richiesta del modo Piano, inoltrata com'è
      onRicercaLista, onRicercaAvvia, onRicercaLeggi, onRicercaRinomina,
      onRicercaPausa, onRicercaRiprendi, onRicercaAnnulla, onRicercaElimina,
      componiRapportoRicercaFn,
      cartellaRicerche: cartellaDatiDelProgetto,
      /* Blocco 26: i registri dello sfondo nella cartella dati, e quelli già scritti dalla sessione (lezione del 17/10: lungo tutto il filo) */
      ...(typeof cartellaSfondoFn === 'function' ? { cartellaSfondo: () => Promise.resolve().then(() => cartellaSfondoFn()) } : {}),
      ...(typeof registriSfondoFn === 'function' ? { registriSfondoFn } : {}),
      ...(typeof allegatiConversazioneFn === 'function' ? { allegatiConversazioneFn } : {}),
      ...(typeof vistaAllegatiFn === 'function' ? { vistaAllegatiFn } : {}),
      ...(typeof spazioAllegatiFn === 'function' ? { spazioAllegatiFn } : {}),
      onForgeCrea, toolForge, eseguiToolForgeFn,
      registroLetture,
      cartellaPagineWeb,
      cartellaIncollati,
      cartellaUscite,
      ricercheInCorso,
      preferenzeWslFn,
      consensiSessione,
      casaLinuxSessione,
      ...(typeof percorsiBloccatiFn === 'function' ? { percorsiBloccatiFn } : {}),
      /* L1 (owner 20/10/2026 sera, «Percorso vero a tutti»): la nota «dove sei» e gli alias del percorso (`kernel/dove-sei.mjs`);
         il kernel la ignora in una sessione mobile. */
      doveNelPrompt: true,
    });
    onEvento(esitoInEventoFinale({ threadId, runId, esito }));
    return { threadId, runId, ok: esito.comeFinita === 'concluso', esito, erroreInterno: null };
  } catch (errore) {
    /*
     * ⛔ talosLavora oggi non lancia per un esito del TASK (giri esauriti,
     * fermato, premesse negate sono tutti valori di ritorno, non eccezioni)
     * — un throw qui è un guasto del SERVIZIO (rete giù senza che
     * chiamaConRitenta l'abbia già assorbito, un bug), non del task. Va
     * dichiarato come tale: RunError con un code dedicato, mai confuso con
     * 'giri-esauriti'/'fermato'.
     */
    const messaggio = errore instanceof Error ? errore.message : String(errore);
    /*
     * ⛔ 09/09 — il `code` era FISSO a 'internal-error', e con esso spariva l'unica cosa che la chat
     * poteva usare per riconoscere l'errore: una `ContextEngineError` arriva qui con il suo
     * `CTX_TRUNCATED_SUMMARY` / `CTX_INVALID_SOURCE` / `CTX_SUMMARY_RESPONSE_INVALID` addosso, e
     * questa riga lo buttava. Misurato in tre giri veri con glm-5.3-flash: il messaggio (italiano)
     * sopravviveva, il codice no, e la chat doveva indovinare dalla frase.
     * ⛔ Resta vero ciò che dice il commento sopra: un throw è un guasto del SERVIZIO. Per questo il
     *   codice si prende solo se è una stringa in forma di codice (nessuno spazio, non vuota) e MAI
     *   uno di quelli che descrivono un esito del task — un errore interno non deve poter fingersi
     *   'fermato' o 'giri-esauriti' passando per il `.code` di un'eccezione qualunque.
     */
    const ESITI_DEL_TASK = new Set(['fermato', 'giri-esauriti', 'premesse-negate', 'concluso', 'rifiuto-del-modello']);
    const codiceGrezzo = typeof errore?.code === 'string' ? errore.code.trim() : '';
    /* Reperto (1) dello stress test del telefono 0.1.47 (30/10/2026; forma approvata da CLI, Mobile, Performance): lo Stop che arriva
       mentre il nucleo salva la storia del giro esce come eccezione COL segno che mette solo il nucleo (`fermatoSuRichiesta`,
       talosHarness `catturaSenzaFermare`) — è uno Stop, non un guasto: `fermato` come uno Stop normale. Il solo `.code` o il solo nome
       AbortError non bastano (un errore qualunque non deve potersi fingere uno Stop). */
    const code = errore?.fermatoSuRichiesta === true ? 'fermato'
      : codiceGrezzo && !/\s/.test(codiceGrezzo) && !ESITI_DEL_TASK.has(codiceGrezzo)
        ? codiceGrezzo
        : 'internal-error';
    /* ⭐ F3-41a (25/09/2026) — anche la CLASSE del guasto, quando il kernel l'ha già decisa (`erroreFornitorePubblico`,
     *   runtime-owner-adapter.mjs:896-905: `traffico`, `rete`, `guasto-fornitore`…). Il messaggio pubblico è in italiano
     *   («Troppo traffico presso il fornitore.») e la tabella che riconosce le classi dalle frasi (`classificaErroreDiCorsa`)
     *   non lo riconosce: senza questo campo, sul disco un 429 e un difetto nostro si leggono uguali, e un passo di Workflow
     *   non può sapere se ritentare. Solo una parola in forma di classe, mai un oggetto.
     */
    const classe = typeof errore?.classe === 'string' && /^[a-z][a-z-]{0,39}$/u.test(errore.classe) ? errore.classe : undefined;
    const eventoFinale = runError({ message: messaggio, code, classe });
    if (errore?.chiave) { eventoFinale.messageChiave = errore.chiave; if (errore.params) eventoFinale.messageParams = errore.params; }
    Object.assign(eventoFinale, dettaglioPerLEvento(errore)); // cura 0.2.9: stato, tipo, messaggio coperto e causa del fornitore
    if (errore?.classe === 'rifiuto-del-modello' && typeof errore.categoria === 'string' && /^[a-z][a-z_]{0,39}$/u.test(errore.categoria)) eventoFinale.categoriaRifiuto = errore.categoria; // A1 cyber, una parola sola
    /*
     * §4.2, regola N (owner 22/10/2026; contratto con la CLI): la richiesta nuova non entrava e NON è partita. Prima del RunError, un
     *   evento durevole lo dice (`talos.richiesta-non-inviata { at, indice }`: `indice` è la posizione della richiesta nella storia grezza
     *   del giro, sistema compreso) — la rigiocata lo ritrova, e la storia salvata del giro non ha la richiesta. I numeri stanno in alto
     *   (`tokensRichiesta`, `tokensCornice`, `finestra`, `fonte`, `allegabile`) e in `messageParams`: la CLI li legge in tutti e due i posti.
     */
    /*
     * Z-K1 (revisione della CLI su Z, 23/10/2026, misurato sulla CLI costruita col registro vero): il «contesto pieno» porta la sua
     *   diagnosi — `contestoPieno { scalino, bersaglio, numeri?, esauriti? }`, scritta dal giro sull'errore (`riscriviPerIlContestoPieno`)
     *   — anche sul RunError. Prima qui si perdeva: la CLI riceveva solo `classe:'contesto'` e non poteva dire «anche dopo aver accorciato
     *   (N di M)». Solo questi campi, validati, come per REQUEST_TOO_LARGE; e `classificazione:'contesto-pieno'` in alto.
     */
    const pieno = errore?.contestoPieno;
    if (pieno && typeof pieno === 'object' && !Array.isArray(pieno) && Number.isSafeInteger(pieno.scalino) && pieno.scalino >= 0) {
      const intero = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null);
      const n = pieno.numeri;
      const numeri = n && typeof n === 'object' && intero(n.richiesti) !== null && intero(n.massimo) !== null
        ? { richiesti: n.richiesti, massimo: n.massimo, uscita: intero(n.uscita) } : null;
      eventoFinale.contestoPieno = { scalino: pieno.scalino, bersaglio: Number.isFinite(pieno.bersaglio) && pieno.bersaglio >= 0 ? Math.round(pieno.bersaglio) : null,
        ...(numeri ? { numeri } : {}), ...(pieno.esauriti === true ? { esauriti: true } : {}) };
      eventoFinale.classificazione = 'contesto-pieno';
    }
    if (code === CODICE_RICHIESTA_TROPPO_GRANDE && errore?.dati && typeof errore.dati === 'object') {
      Object.assign(eventoFinale, errore.dati);
      await Promise.resolve(onEvento({ type: 'CUSTOM', name: 'talos.richiesta-non-inviata',
        value: { at: new Date().toISOString(), indice: Number.isSafeInteger(errore.indice) ? errore.indice : null,
          /* R13-2: col motore del contesto la richiesta è già nel suo archivio e il registro la TIENE nella storia (il kernel la mostra come
             nota): `nelMotore` lo dice, così anche dopo un riavvio il registro sa quale posizione è una richiesta non inviata. Additivo. */
          ...(errore.archiviataDalMotore === true ? { nelMotore: true } : {}) } }, { durable: true })).catch(() => {});
    }
    onEvento(eventoFinale);
    /*
     * ⭐⭐⭐ BC-44 (12/09/2026) — IL CODICE VIAGGIAVA SOLO NELL'EVENTO, e chi conclude legge il
     * VALORE DI RITORNO. Questo ramo tornava `erroreInterno` (la frase) e buttava `code`: chi
     * riceve la conclusione (`onConclusioneFn` — la ricerca approfondita, la delega) vedeva un
     * guasto senza nome, e per distinguere «la rete è caduta» da «il codice ha un bug» doveva
     * andarsi a rileggere il `.jsonl` della sessione. Due file, nessun ponte: la ricerca
     * `dec896c0` è finita `failed` con la causa scritta solo nel registro degli eventi.
     * ⛔ ADDITIVO, e la riga sopra non cambia: l'evento `RunError` porta esattamente quello che
     *   portava, stesso `message` e stesso `code`. Qui si aggiunge un campo al ritorno, e chi
     *   non lo legge non se ne accorge.
     */
    /*
     * ⛔ 25/09/2026 notte (decisione owner «il lavoro fatto resta, sempre, come Hermes»): il kernel attacca all'errore la storia
     *   coerente del giro (`storiaDelGiroFallito`). Viaggia nel valore di ritorno, ADDITIVA come `codiceErrore`: decide il
     *   registro se salvarla (solo se la storia di prima ne è il prefisso).
     */
    const messaggiDelGiro = Array.isArray(errore?.messaggiDelGiro) ? errore.messaggiDelGiro : null;
    /* R10-7 (revisione 10 della CLI): anche il record della compattazione applicata nel giro fallito e lo stato del giro (freno, scarto,
       riassunti veri, k), ADDITIVI come `messaggiDelGiro` — il registro li tiene solo se tiene il lavoro del giro */
    const recordDiCompattazione = Array.isArray(errore?.recordDiCompattazione) && errore.recordDiCompattazione.length > 0 ? errore.recordDiCompattazione : null;
    const statoDelGiro = errore?.statoDelGiro && typeof errore.statoDelGiro === 'object' && !Array.isArray(errore.statoDelGiro) ? errore.statoDelGiro : null;
    return { threadId, runId, ok: false, esito: null, erroreInterno: messaggio, codiceErrore: code, ...(messaggiDelGiro ? { messaggiDelGiro } : {}),
      ...(recordDiCompattazione ? { recordDiCompattazione } : {}), ...(statoDelGiro ? { statoDelGiro } : {}),
      /* Seguito della revisione C-9 (28/10/2026): il riassunto già pronto e quello ancora in preparazione che il kernel attacca all'errore
         (`talosHarness.desktop-hotfix.mjs`, C-9) tornano al registro come da un giro riuscito: senza, il giro dopo lo ripagava. Additivi;
         quello in preparazione solo se è una promessa vera. */
      ...(errore?.compattazionePronta && typeof errore.compattazionePronta === 'object' ? { compattazionePronta: errore.compattazionePronta } : {}),
      ...(typeof errore?.compattazioneInPreparazione?.then === 'function' ? { compattazioneInPreparazione: errore.compattazioneInPreparazione } : {}),
      ...(errore?.archiviataDalMotore === true ? { archiviataDalMotore: true } : {}),
      // A1 cyber: il turno rifiutato esce dal contesto del turno dopo (il registro toglie la sua richiesta)
      ...(errore?.classe === 'rifiuto-del-modello' ? { turnoRifiutato: true } : {}) }; // R13-2: la richiesta non inviata è già nell'archivio del motore
  } finally {
    segnaTappa(runId, null, 'sessione-fine');
    battitoDelRagionamento.chiudiTutti(); // nessun battito dopo la fine del lavoro
    /*
     * ⭐⭐⭐ 29/8 — FASE E: un server MCP è un processo figlio VERO
     * (a differenza di ogni altra risorsa di questo file) — lasciarlo
     * aperto oltre la vita di QUESTO run sarebbe il primo leak di
     * processo mai introdotto in questo file. `chiudiMcp` è sempre
     * definita (no-op se `cartellaTrustMcp` era assente, sopra) — un
     * `finally` gira sia sul ritorno riuscito sia su quello d'errore,
     * mai un percorso che lascia una connessione aperta.
     */
    await chiudiMcp();
  }
}

/**
 * "Compatta ora" (piano §1.4) — chiede al modello un riassunto della
 * conversazione FINALE di una sessione già conclusa. Riusa
 * `compattaConversazione` di talosHarness.mjs, la STESSA funzione che Stadio A
 * chiama dentro il ciclo di `talosLavora` (mai duplicata: un secondo
 * riassuntore divergerebbe in silenzio, stesso motivo per cui questo intero
 * file importa il kernel invece di copiarlo) — qui semplicemente invocata
 * FUORI dal ciclo, su richiesta esplicita invece che al checkpoint automatico.
 *
 * ⛔ Costa una vera chiamata al modello — dichiarato nella doc di
 * compattaConversazione stessa, non un'operazione gratuita solo perché è un
 * pulsante nella UI.
 *
 * ⛔ Non lancia mai: compattaConversazione stessa intercetta un fallimento di
 * chiamaModello (rete giù, 429 oltre i ritentativi) e torna
 * `compattato:false` invece di propagare — qui basta restituire quel valore,
 * nessun try/catch in più da aggiungere.
 *
 * @param {object} input
 * @param {Array<object>} input.messaggiFinali — la conversazione da compattare
 * @param {string} input.modello
 * @param {string} input.chiave
 * @param {typeof fetch} [input.fetchDiRete] — SOLO per test
 * @param {typeof compattaConversazioneReale} [input.compattaConversazioneFn] — SOLO per test
 * @returns {Promise<{compattato:boolean, messaggi:Array<object>, usage:object|null}>}
 */
export async function compattaSessione({
  messaggiFinali, modello, chiave, fetchDiRete = fetch,
  compattaConversazioneFn = compattaConversazioneReale,
  onProgresso = null,
  /* ⭐ 06/10/2026 — le fonti della RICARICA POST-COMPACT (`ricarica-post-compact.mjs`, opzione A della ricerca
     5×5×5×5 §6.4): passate al terzo parametro di `compattaConversazioneFn` — additive, la firma dei due
     argomenti resta valida (il registro le dichiara, chi inietta una funzione propria le ignora). */
  fontiRicarica = null,
}) {
  /* Lane CLI, 03/10/2026 — con `onProgresso` il riassunto viaggia in streaming e si conta mentre si scrive
     (`creaContatoreRiassunto`, `kernel/compattazione-desktop.mjs`); senza, la chiamata è quella di sempre. */
  let tentativo = 0;
  const chiamaModello = async (richiesta) => {
    tentativo += 1;
    const contatore = typeof onProgresso === 'function' ? creaContatoreRiassunto({ emetti: onProgresso, tentativo }) : null;
    const esito = await chiamaConRitenta({
      modello, chiave, messaggi: richiesta, attrezzi: [], fetchDiRete,
      ...(contatore ? { onDelta: contatore.onDelta, accettaVuota: true } : {}),
    });
    contatore?.chiudi(esito?.usage);
    return esito;
  };
  return compattaConversazioneFn(messaggiFinali, chiamaModello, fontiRicarica ?? null);
}

/**
 * ⭐ F3, onda 2 di F2 (24/09/2026) — UNA richiesta di riassunto per la compattazione in BACKGROUND del registro
 * (decisione 5 dell'owner: a fine giro, senza bloccare la persona). Il registro costruisce i messaggi con la catena
 * pura dell'adapter (`compattazione-desktop.mjs`, rapporto F1 §6) e qui si chiama il modello della SESSIONE con lo
 * stesso trasporto di un giro (`chiamaConRitenta`: stesso backoff, stesso `fetchDiRete` instradato).
 * ⛔ `attrezzi: []` come `compattaSessione` e come l'adapter (`talosHarness.desktop-hotfix.mjs`, `chiediRiassunto`):
 *   un riassuntore che potesse chiamare attrezzi non starebbe riassumendo. `maxOutputTokens` e `reasoning` (abbassato
 *   dal registro con `reasoningPerRiassunto`) passano com'è: Hermes toglie il tetto («NO max_tokens … thinking models
 *   burn it on reasoning», `agent/context_compressor.py:3730-3733`), noi lo teniamo e abbassiamo il ragionamento —
 *   misurato il 09/09 sul giro D1 (`runtime-owner-adapter.mjs::callContextModel`).
 * @returns {Promise<{scelta:object|null, finishReason:string|null, usage:object|null}>}
 */
export async function riassumiPerCompattazione({ modello, chiave, messaggi, maxOutputTokens, reasoning, fetchDiRete = fetch, segnaleStop, onProgresso = null, tentativo = 1, tentativiMassimi, attesaRitentaMassimaMs, attrezzi = [], marcatoreDiCache }) {
  /* Lane CLI, 03/10/2026: con `onProgresso` il riassunto si conta mentre si scrive, come in `compattaSessione`. */
  const contatore = typeof onProgresso === 'function' ? creaContatoreRiassunto({ emetti: onProgresso, tentativo }) : null;
  const esito = await chiamaConRitenta({
    /* cache, punto 4 (owner 28/10/2026): gli attrezzi della conversazione nella forma che rilegge la cache; di serie nessuno, come sempre.
       `marcatoreDiCache` passa com'è: `null` = nessun marcatore, assente = quello di serie del nucleo. */
    modello, chiave, messaggi, attrezzi: Array.isArray(attrezzi) ? attrezzi : [], fetchDiRete,
    ...(marcatoreDiCache !== undefined ? { marcatoreDiCache } : {}),
    ...(Number.isSafeInteger(maxOutputTokens) && maxOutputTokens > 0 ? { maxOutputTokens } : {}),
    ...(reasoning ? { reasoning } : {}),
    ...(segnaleStop ? { segnaleStop } : {}),
    /* 22/10/2026 (CLI): il riassunto ritenta come l'adapter (`TENTATIVI_RIASSUNTO`), non come un giro */
    ...(Number.isSafeInteger(tentativiMassimi) && tentativiMassimi > 0 ? { tentativiMassimi } : {}),
    ...(Number.isSafeInteger(attesaRitentaMassimaMs) && attesaRitentaMassimaMs >= 0 ? { attesaRitentaMassimaMs } : {}),
    ...(contatore ? { onDelta: contatore.onDelta, accettaVuota: true } : {}),
  });
  contatore?.chiudi(esito?.usage);
  return { scelta: esito?.scelta ?? null, finishReason: esito?.finishReason ?? null, usage: esito?.usage ?? null };
}

/**
 * FE-010: la chat a lato. Stessa porta di ogni giro, nessun ritentativo oltre quelli della rete, nessun ripiego su un altro fornitore.
 * ⛔ `talosSenzaCollegamento`: sul piano va su HTTP. La chiave del collegamento è quella della cache: una domanda a parte sostituirebbe lo stato del
 *   filo del giro, che perderebbe la continuazione (Performance, 03/11). Fuori dal piano il campo non fa niente: `fetch` lo ignora.
 */
export async function rispondiALato({ modello, chiave, messaggi, attrezzi, reasoning, maxOutputTokens, fetchDiRete = fetch, segnaleStop }) {
  const senzaCollegamento = (url, opzioni) => fetchDiRete(url, { ...opzioni, talosSenzaCollegamento: true });
  const esito = await chiamaConRitenta({
    modello, chiave, messaggi, attrezzi: Array.isArray(attrezzi) ? attrezzi : [], fetchDiRete: senzaCollegamento,
    ...(reasoning ? { reasoning } : {}),
    ...(Number.isSafeInteger(maxOutputTokens) && maxOutputTokens > 0 ? { maxOutputTokens } : {}),
    ...(segnaleStop ? { segnaleStop } : {}),
  });
  /* L'Assistente (11/11/2026): le chiamate di attrezzo tornano a chi chiama, che le giudica coi due muri (`kernel/assistente-lato.mjs`) */
  const chiamate = Array.isArray(esito?.scelta?.tool_calls) ? esito.scelta.tool_calls : [];
  return { ...testoDellaRispostaALato(esito?.scelta), chiamate, usage: esito?.usage ?? null };
}

/**
 * Proposte di seguito (riga 238, 0.2.7; `seguiti.mjs`): UNA chiamata a giro concluso, col modello della chat e lo STESSO trasporto di
 * un giro (`chiamaConRitenta`). Come Claude Code (`CHANGELOG.md:6381`) rimanda gli attrezzi, il ragionamento e il marcatore del giro
 * quando il registro li passa (forma «cache»); `marcatoreDiCache: null` = nessun marcatore (forma «corta»).
 * ⛔ `talosSenzaCollegamento` come la chat a lato: sul piano una domanda a parte sostituirebbe lo stato del filo del giro. Un tentativo
 *   solo: è un di più, un 429 non si ripaga.
 */
export async function chiediSeguitiAlModello({ modello, chiave, messaggi, attrezzi, marcatoreDiCache, reasoning, maxOutputTokens, fetchDiRete = fetch, segnaleStop }) {
  const senzaCollegamento = (url, opzioni) => fetchDiRete(url, { ...opzioni, talosSenzaCollegamento: true });
  const esito = await chiamaConRitenta({
    modello, chiave, messaggi, attrezzi: Array.isArray(attrezzi) ? attrezzi : [], fetchDiRete: senzaCollegamento, tentativiMassimi: 1,
    ...(marcatoreDiCache !== undefined ? { marcatoreDiCache } : {}),
    ...(reasoning ? { reasoning } : {}),
    ...(Number.isSafeInteger(maxOutputTokens) && maxOutputTokens > 0 ? { maxOutputTokens } : {}),
    ...(segnaleStop ? { segnaleStop } : {}),
  });
  return { scelta: esito?.scelta ?? null, finishReason: esito?.finishReason ?? null, usage: esito?.usage ?? null };
}

/** Il permesso detto al modello dall'ospite: una riga sola, entro 200 caratteri; vuoto o non stringa ⇒ `null` (vale `permessi`). */
export function rigaDelPermessoPerIlModello(valore) {
  if (typeof valore !== 'string') return null;
  const riga = valore.replace(/\s+/gu, ' ').trim();
  return riga === '' ? null : [...riga].slice(0, 200).join('');
}

/**
 * ⭐⭐⭐⭐ L9 (12/09/2026) — UNA DOMANDA SOLA A UN MODELLO, senza attrezzi e senza giro.
 *
 * ⛔⛔ A che cosa serve, e perché non poteva vivere altrove: il GIUDICE della ricerca
 *   approfondita. `verification.mjs` chiede una funzione `ask(affermazione, passaggio) =>
 *   Promise<string>` e non sa niente di fornitori, chiavi o ritentativi — è puro apposta. Chi
 *   quelle cose le sa è questo file, che le sa già per `compattaSessione` qui sopra.
 *
 * ⛔ Nessuna seconda implementazione del trasporto: `chiamaConRitenta` è LA STESSA funzione del
 *   kernel che ogni giro usa — stesso backoff, stesso rispetto del segnale di stop, stesso
 *   `fetchDiRete` iniettabile per provare senza rete. Scriverne una qui accanto vorrebbe dire
 *   due politiche di ritentativo che divergono al primo 429.
 *
 * ⛔ `attrezzi: []` non è un dettaglio: un giudice che potesse chiamare attrezzi potrebbe
 *   andare a CERCARE conferme, e il suo compito è l'opposto — dire se quel passaggio, DA SOLO,
 *   sostiene l'affermazione. È la riga portante di `talosResearchJudgePrompt` («non usare altro:
 *   né quello che sai, né quello che ti sembra probabile»), e qui è resa impossibile da violare.
 *
 * ⛔ Torna una STRINGA, vuota quando il modello non ha detto niente: chi la interpreta è
 *   `talosResearchParseVerdict`, che su una risposta illeggibile risponde `unchecked` col motivo.
 *   Un lancio qui diventerebbe «il giudice non ha risposto» sull'affermazione, che è comunque
 *   onesto — ma una stringa vuota è più vicina al fatto.
 *
 * @param {object} input
 * @param {string} input.modello
 * @param {string} input.chiave
 * @param {string} input.prompt
 * @param {Array<object>} [input.contenuto] — computer use (04/11/2026): le parti del messaggio (testo + UNA immagine `image_url`)
 *   al posto di `prompt`; il formato è quello dei messaggi del nucleo, tradotto per fornitore come gli allegati della chat
 * @param {AbortSignal} [input.segnaleStop]
 * @param {typeof fetch} [input.fetchDiRete] — SOLO per test
 * @param {(usage: object|null) => void} [input.onConsumo] — /goal G5d (owner 15/10/2026, «giudice e confutatore nel tetto»): chi deve
 *   contare la spesa riceve l'`usage` del fornitore; un osservatore che lancia non cambia l'esito
 * @returns {Promise<string>}
 */
/*
 * Computer use, voce h del quinto giro (giudice v2846-v2847, 28/11/2026): la chiamata di ogni passo sullo schermo partiva SENZA tetto
 *   d'uscita, cioè col tetto del fornitore (decine di migliaia di token per un modello forte), mentre la risposta attesa è un JSON di poche
 *   azioni. Un tetto fisso con un nome, passato SOLO dal computer use (`session-registry.mjs`, `chiediModello`): il giudice e /goal restano
 *   senza, com'erano.
 * ⛔ Il valore, 8192: la demo di computer use di Anthropic chiede 4096 (`anthropic-quickstarts-2026-11-01/computer-use-demo/
 *   computer_use_demo/loop.py:101`, `max_tokens: int = 4096`) e Hermes tiene 4096 come tetto delle chiamate ausiliarie del campionamento
 *   MCP (`hermes-agent-2026-11-27/tools/mcp_tool_sampling.py:108`), mentre la sua visione non ne manda nessuno
 *   (`tools/vision_tools.py:775-776`) e il suo trasporto principale 16384 (`agent/transports/anthropic.py:27`). Codex non manda
 *   `max_output_tokens` (`codex-rs/codex-api/src/common.rs:408-436`); Claude Code ha un tetto suo regolabile con
 *   `CLAUDE_CODE_MAX_OUTPUT_TOKENS` (`claude-code-2026-11-27/CHANGELOG.md:553`). Il doppio di 4096 perché da noi il modello del passo può
 *   ragionare: su OpenRouter il ragionamento sta DENTRO `max_tokens` (docs «Reasoning Tokens», lette il 28/11/2026: l'esempio con 300
 *   dà un token visibile; per Anthropic il budget è una quota di max_tokens, metà a sforzo medio), e con 4096 un modello che ragiona a metà
 *   lascerebbe 2048 al JSON.
 */
export const MAX_TOKENS_COMPUTER_USE = 8192;

export async function chiediAlModelloUnaVolta({ modello, chiave, prompt, contenuto, segnaleStop, fetchDiRete = fetch, onConsumo, onSpesa, maxOutputTokens }) {
  /* Spesa di servizio, parte 2 C (30/10/2026; CLI: «la porta più in basso», così il giudice della ricerca, quello di /goal e la domanda
     della persona si contano tutti): UNA chiamata a `onSpesa` per chiamata, col suo uso, l'esito, la durata e i tentativi. Chi la passa
     sa la sessione e lo scopo. Un guasto della porta non tocca mai la risposta. */
  let tentativi = 1;
  const t0 = Date.now();
  const spesa = (valore) => { if (typeof onSpesa === 'function') { try { onSpesa({ ...valore, durataMs: Date.now() - t0, tentativi }); } catch { /* osservatore isolato */ } } };
  let risultato;
  try {
    risultato = await chiamaConRitenta({
      modello, chiave, messaggi: [{ role: 'user', content: Array.isArray(contenuto) && contenuto.length ? contenuto : String(prompt ?? '') }], attrezzi: [],
      fetchDiRete, ...(segnaleStop ? { segnaleStop } : {}),
      ...(Number.isSafeInteger(maxOutputTokens) && maxOutputTokens > 0 ? { maxOutputTokens } : {}), // voce h: solo chi lo passa
      ...(typeof onSpesa === 'function' ? { onRitenta: (e) => { if (e?.fase === 'invio' && Number.isSafeInteger(e.tentativo)) tentativi = Math.max(tentativi, e.tentativo); } } : {}),
    });
  } catch (errore) {
    spesa({ usage: errore?.usage ?? null, esito: segnaleStop?.aborted ? 'fermato' : 'interrotto' });
    throw errore;
  }
  const { scelta, usage } = risultato;
  spesa({ usage: usage ?? null, esito: 'completato' });
  if (typeof onConsumo === 'function') { try { onConsumo(usage ?? null); } catch { /* osservatore isolato */ } }
  return String(scelta?.content ?? '').trim();
}

/**
 * Il comando diretto (`!comando` nel composer, piano §1.3-BIS.T seconda
 * metà) — esegue UN comando nella cartella di una sessione, FUORI dal ciclo
 * di `talosLavora`: nessun modello coinvolto, l'owner sceglie il comando,
 * non un attrezzo che il modello sceglie di chiamare.
 *
 * ⛔ Riusa `eseguiComandoSandboxato` (talosHarness.mjs) — STESSA funzione
 * che l'attrezzo `shell` chiama dentro il ciclo, stessi livelli onesti
 * (`wsl2`/`adb-shell-on-device`/`none`), mai una seconda implementazione
 * che diverge in silenzio.
 *
 * ⛔ Emette un RunStarted/RunFinished che avvolge un SOLO ToolCallStart/
 * Args/Result — non un vero "run" nel senso di talosLavora, ma lo stesso
 * vocabolario di eventi: chi ascolta (handleRealEvent in app.js) non ha
 * bisogno di un ramo nuovo, funziona già per come è scritto oggi.
 */
export async function eseguiComandoDiretto({
  cartella, comando, onEvento, mobile = false,
  processOutputFn,
  /* ⛔ D-10F — dove gira questo comando: 'wsl2', 'windows', o null = «come prima» (il ripiego
     automatico). E' una scelta della SESSIONE, non una conseguenza di quale programma hai scritto. */
  dove = null,
  /* F009 (owner 01/10/2026) — `{ usaUtenteNormale }`, la preferenza della persona per l'utente di WSL. Nessuna conferma di
     root qui: il comando lo ha scritto la persona stessa. L'esito dichiara comunque con che utente ha girato. */
  preferenzeWsl = null,
  /* Fase B (owner 01/10/2026): con la casa Linux della sessione, «Automatico» vale Linux se WSL c'è, anche per i comandi `!`. */
  automaticoInLinux = false,
  eseguiComandoSandboxatoFn = eseguiComandoSandboxatoReale,
  /* ⛔ Stop per riga (owner 02/10/2026): `({ toolCallId, ferma }) => sgancia`. Fino a oggi un comando `!` della persona non
     riceveva NESSUN segnale di stop: si poteva solo aspettare la sua fine o i 120 s. */
  registraComandoFermabile = null,
  /* A6-bis (08/10/2026): quando il comando finisce in sfondo, la sua uscita vera va al registro (`talos.processo-sfondo`). */
  segnalaUscitaSfondo = null,
  /* Blocco 26: la radice dei dati del progetto per il registro dello sfondo (`<radice>/background/<id>.log`); assente = come prima. */
  cartellaSfondoFn = null,
}) {
  /*
   * ⛔⛔⛔ D-10D — questo NON è più un giro del modello: ha il suo vocabolario.
   *   Vedi `comandoUtenteIniziato` in agui-events.mjs per il perché e per la fonte (AWS Bedrock
   *   AgentCore: due operazioni distinte sulla stessa sessione, eseguibili insieme).
   *   Il `toolCallId` resta, perché la resa in chat della riga «comando» è già quella e non cambia.
   */
  const comandoId = randomUUID();
  const toolCallId = randomUUID();
  onEvento(comandoUtenteIniziato({ comandoId, comando }));
  onEvento(toolCallStart({ toolCallId, toolCallName: 'shell' }));
  onEvento(toolCallArgs({ toolCallId, delta: JSON.stringify({ comando }) }));
  /*
   * ⛔⛔⛔ D-10B — È QUI CHE IL DEBITO FA PIÙ MALE: questo è il comando scritto DALLA PERSONA col
   *   `!` del composer. Misurato prima della cura: 2.091 ms di schermo fermo su un comando da
   *   2.091 ms — un `await` dell'intero comando e poi un solo `ToolCallResult`. Chi lancia
   *   `!npm test` guarda un riquadro vuoto finché non finisce, e non sa nemmeno se è partito.
   *
   * ⛔ L'accorpamento è lo stesso dell'attrezzo shell del modello (kernel, `talosLavora`): ogni
   *   120 ms oppure appena il pezzo supera i 2 KB, con un tetto. Un evento per ogni `data` di un
   *   `npm test` inonderebbe l'SSE con eventi da pochi byte.
   * ⛔ Il testo definitivo resta quello del `ToolCallResult` qui sotto, tagliato da `uscitaUtile`:
   *   questi pezzi sono avanzamento, non storia — `session-registry` non li persiste (sono
   *   effimeri come `WorkspaceChanged`, stessa lezione: 1,9 MB rigiocati a ogni apertura).
   * Ricerca 10/09/2026: AG-UI, «a vocabulary of typed events that agents emit to frontends», dove
   * l'avanzamento è distinto dal messaggio finale; Vercel Academy, «Streaming and Tool Rendering».
   */
  const anteprima = createToolOutputPreview({
    onOutput: (delta) => onEvento(toolCallOutput({ toolCallId, delta })),
  });
  /* Stop per riga + canale di sfondo (BUG-14): il comando ha i SUOI segnali, registrati col suo `toolCallId` finché gira.
     ⛔ `sfonda` NON uccide: l'esecutore stacca la cattura, apre il file di output e conclude l'attesa — il processo vive. */
  const fermaQuesto = new AbortController();
  const sfondoQuesto = new AbortController();
  /* Blocco 26: con la cartella dati il registro va lì (col nome da mostrare); una radice che non si risolve non ricade nel progetto */
  let sfondoFile = percorsoFileSfondo(cartella, toolCallId);
  if (typeof cartellaSfondoFn === 'function') {
    let radice = null;
    try { radice = await cartellaSfondoFn(); } catch { radice = null; }
    sfondoFile = typeof radice === 'string' && radice !== ''
      ? { percorso: percorsoFileSfondoNeiDati(radice, toolCallId), mostrato: nomeMostratoFileSfondo(toolCallId) }
      : null;
  }
  const avvio = registroDellAvvio(); // C1 (10/10/2026): lo dice l'esecutore appena lancia la shell, per CPU e memoria nei Processi
  const sgancia = typeof registraComandoFermabile === 'function'
    ? registraComandoFermabile({ toolCallId, ferma: () => fermaQuesto.abort('stop-della-riga'), sfonda: () => sfondoQuesto.abort('sfondo-della-riga'), pid: avvio.pid, wsl: avvio.wsl }) // = MOTIVO_STOP_DELLA_RIGA / MOTIVO_SFONDO_DELLA_RIGA del kernel
    : null;
  const execute = ({onBytes} = {}) => eseguiComandoSandboxatoFn(comando, cartella, {
    mobile,
    ...(onBytes ? {onBytes} : {}),
    /* ⛔ D-10D-bis: si chiede al kernel di dire DOVE si e' fermato il comando, cosi' il prossimo
       riparte da li'. Chi non lo chiede non vede nessuna differenza. */
    tracciaCartella: true,
    dove,
    ...(preferenzeWsl ? { wsl: preferenzeWsl } : {}),
    ...(automaticoInLinux ? { automaticoInLinux: true } : {}),
    segnaleStop: fermaQuesto.signal,
    /* ⛔ BUG-3/BUG-14: anche un `!` della persona sfonda al tempo (non muore più) e può essere sfondato dalla sua riga. */
    segnaleSfondo: sfondoQuesto.signal,
    fileSfondo: sfondoFile,
    onAvvio: avvio.annuncia,
    onPezzo: ({ testo }) => anteprima.append(testo),
  });
  let risultato;
  try {
    risultato = processOutputFn ? await processOutputFn({runId: comandoId, toolCallId}, execute) : await execute();
  } finally {
    // A6-bis R2: uno sfondato resta fermabile finché vive (come nel kernel): si sgancia alla sua uscita vera
    // decisione 374 R1 (owner 1037): e anche all'uscita dell'ultimo processo del suo albero, se il lanciatore la segue
    if (typeof sgancia === 'function' && !(risultato?.messoInSfondo && risultato.uscita) && !risultato?.alberoVuoto) sgancia();
  }
  const fineVera = [risultato?.messoInSfondo ? risultato.uscita : null, risultato?.alberoVuoto].filter((x) => typeof x?.then === 'function');
  if (typeof sgancia === 'function' && fineVera.length) Promise.allSettled(fineVera).then(() => sgancia()).catch(() => {});
  anteprima.flush(); // Anche l'ultimo pezzo ammesso deve essere consegnato.
  if (risultato?.messoInSfondo && risultato.uscita && typeof segnalaUscitaSfondo === 'function') {
    risultato.uscita.then((u) => segnalaUscitaSfondo({ toolCallId, ...u, comando, file: risultato.fileSfondoMostrato ?? risultato.fileSfondo ?? null, dellaPersona: true })).catch(() => {}); // A6-bis (G2); C06: comando e file per la nota al modello; blocco 26: il nome corto
  }
  /* ⛔ BLOCCO 6 (B3) — era `[sandbox: ${risultato.enforcement}]`, cioè `[sandbox: none]`: un valore
     che non dice a chi legge che il comando è partito con gli stessi privilegi di TALOS. Qui il
     comando è quello scritto dalla PERSONA (`!`), quindi la dichiarazione serve ancora di più.
     L'etichetta viene da `kernel/etichetta-sandbox.mjs`: una fonte sola per i due punti che
     costruiscono questa riga (l'altro è il kernel). */
  /* ⛔ BUG-14: un comando sfondato NON ha «exit N» — non è uscito. Il suo testo è già l'«IN BACKGROUND» del kernel;
     l'etichetta sandbox resta ma in coda (non è un esito, è dove ha girato). */
  const content = risultato.messoInSfondo
    ? `${risultato.testo}\n[sandbox: ${etichettaSandbox(risultato.enforcement, risultato.wsl)}]`
    : `exit ${risultato.codice} [sandbox: ${etichettaSandbox(risultato.enforcement, risultato.wsl)}]\n${risultato.testo}`;
  /* ⛔ BLOCCO 7 (B4) — l'evento porta anche i DUE FLUSSI separati e il codice d'uscita, quando il
     kernel li ha davvero (allega solo i non vuoti: vedi `toolCallResult`). Per un comando scritto
     dalla PERSONA serve ancora di più: `npm` scrive l'avanzamento su stderr e `git` ci mette i
     suggerimenti, e senza i due campi un avviso e un errore si leggevano uguali. Il `content` resta
     quello di sempre — il modello non cambia di un byte. */
  onEvento(eventoPerEsitoTool({
    /* Blocco 26, ritocco D1: l'evento (che può andare al ponte) col nome corto del registro; `testo`, più sotto, resta pieno per il modello */
    messageId: randomUUID(), toolCallId, content: testoSfondoPerGliEventi(content, risultato.fileSfondo, risultato.fileSfondoMostrato),
    stdout: risultato.fuori, stderr: risultato.errori, exitCode: risultato.codice,
    ...(processOutputFn && !risultato.messoInSfondo ? {isError: risultato.codice !== 0 || risultato.outputStorageFailed === true} : {}),
    /* ⛔ BUG-14: la riga dei Processi deve dire «in sfondo» + file + chi lo ha sfondato (additivi). */
    ...(risultato.messoInSfondo ? { inSfondo: true, ...(risultato.fileSfondo ? { fileSfondo: risultato.fileSfondo } : {}), ...(risultato.fileSfondo && risultato.fileSfondoMostrato ? { fileSfondoMostrato: risultato.fileSfondoMostrato } : {}), ...(risultato.daSfondo ? { sfondoDa: risultato.daSfondo } : {}) } : {}),
  }));
  onEvento(comandoUtenteFinito({ comandoId, codice: risultato.codice, enforcement: risultato.enforcement }));
  /*
   * ⭐⭐⭐ D-10S (11/09) — `comando` e `testo` TORNANO al chiamante, e non è una comodità.
   *   Finora l'uscita di un comando `!` viveva solo negli eventi: la persona la vedeva, il modello
   *   no. Chi poi chiedeva «e allora?» parlava di una cosa che per il modello non era mai successa.
   *   Per cucire il comando nella cronologia della sessione (session-registry, `shell()`) servono
   *   qui: il testo della domanda e il testo della risposta.
   * ⛔ Sono campi IN PIÙ: chi legge `ok`/`codice`/`enforcement`/`cartellaFinale` non vede differenza.
   * ⛔ `risultato.testo` è già passato da `uscitaUtile`, cioè è già tagliato: la cucitura non deve
   *   ritagliare di nuovo con un'altra regola, o la persona e il modello leggerebbero due cose
   *   diverse sotto lo stesso nome.
   */
  return {
    ok: true,
    codice: risultato.codice,
    enforcement: risultato.enforcement,
    cartellaFinale: risultato.cartellaFinale ?? null,
    comando,
    testo: risultato.testo ?? '',
    ...(risultato.processOutput ? {processOutput: risultato.processOutput} : {}),
  };
}
