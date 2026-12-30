import './src/difesa-ricerca-programmi.mjs'; // ⛔ PER PRIMO: su Windows un `git.exe` dentro il workspace non deve battere il git vero (misura e fonti nel file)
import { KERNEL_DI_SERIE_DESKTOP } from './src/kernel-di-serie-desktop.avvio.mjs'; // ⛔ PER SECONDO (L3-9): senza la variabile del kernel vale l'adattatore desktop, e va deciso PRIMA che config e runtime la leggano
import './src/guardia-portachiavi-prove.avvio.mjs'; // ⛔ PER TERZO (P045, 11/11/2026): la lettura degli antenati parte qui, in parallelo, e trattiene solo il primo accesso al portachiavi
import { cartellaDelleSegnalazioni } from './src/segnalazione-conversazione.mjs'; // riga 86, cura 3, pezzo 3
import { mkdirSync, readFileSync, renameSync, statfsSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto'; // F3 (24/09): il gettone dello spegnimento gentile
import { createLocalResumeDiagnostics } from './src/local-resume-diagnostics.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createAutomationScheduler } from './src/automation-scheduler.mjs';
import { creaOspiteAutomazioni } from './src/automation-per-il-modello.mjs'; // automazioni a due porte (08/10/2026)
import { createAutomationStore } from './src/automation-store.mjs';
import { indirizzoDelServer, loadConfig, trovaPortaLibera } from './src/config.mjs';
import { segretiDellAvvio, serverDellAvvio } from './src/ascolto-anticipato.mjs'; // owner 14/10 (via mobile): i segreti dallo stdin; 20/12: il socket aperto prima del resto
import { CAMPO_BIGLIETTO, chiaveDeiBiglietti, creaBiglietto, DURATA_BIGLIETTO_MS, scegliGettone } from './src/gettone.mjs'; // owner 02/11: il gettone c'è sempre
import { chiudiCollegamentiDelPiano, collegamentiDelProcesso } from './src/chatgpt-collegamento.mjs';
import { createHttpApp } from './src/http-app.mjs';
import { creaPonteChrome, estensioneChrome } from './src/computer-use/chrome/ponte.mjs';
import { configurazione as configurazioneChrome } from './src/computer-use/chrome/host.mjs';
import { createSessionRegistry, modelloDiSessionePerRete } from './src/session-registry.mjs';
import { creaEsperienza, modelloSulPc } from './src/computer-use/esperienza.mjs';
import { conEsperienza } from './src/computer-use/esperienza-http.mjs';
import { verificaBarra } from './src/computer-use/preparazione-guscio.mjs';
import { blocchiViviAllaNascita, catalogoBlocchiDaAmbiente } from './src/blocchi/prompt-del-catalogo.mjs';
import { listaPassiDelServer, passiSenzaPersonaPerProva } from './src/passi-del-server.mjs';
import { createProcessOutputStore } from './src/process-output-store.mjs';
import { attendiScritture, impostaPoliticaScritturaSync, modalitaPubblicazioneIntestazione } from './src/session-store.mjs'; // F3 (24/09): il writer sincrono rispetta la coda; 24/09: la modalità dell'intestazione per il Doctor
import { apriArchivioInSolaLettura, createWorkflowStore } from './src/workflow/store.mjs';
import { proposeWorkflowFromTool } from './src/workflow/planning-control.mjs';
import { creaAvvioDaSolo } from './src/workflow/avvio-da-solo.mjs';
import { creaRisveglioDaiWorkflow } from './src/workflow/esito-al-padre.mjs'; // C3b: l'esito di un run sveglia il padre
import { createWorkflowOrchestrator } from './src/workflow-orchestrator.mjs';
import { createAgentSessionAdapter } from './src/workflow/adapters/agent-session.mjs';
import { createCapacitaAdattiva, createWorkflowScheduler } from './src/workflow/scheduler.mjs';
import { creaOnWorkflowFn } from './src/workflow/per-il-modello.mjs';
import { createStaticHandler } from './src/static-files.mjs';
import { listaTaskDisponibili } from './src/task-catalog.mjs';
import { elencaCartelleProgetto, validaCartellaLibera } from './src/custom-task.mjs';
import { diagnosi, statoDelServizioAgente } from './src/doctor.mjs';
import { avviaPuliziaScratch, statoScratch } from './src/scratch.mjs';
import { creaAvvisoSveglio } from './src/pc-sveglio.mjs';
import { createImpostazioniPcSveglio } from './src/impostazioni-pc-sveglio.mjs';
import { createImpostazioniMemoriaConversazioni } from './src/impostazioni-memoria-conversazioni.mjs';
import { azioneSlot, cediScheda, creaFotoConversazioni } from './src/foto-conversazioni.mjs'; // 01/11/2026, «Memoria delle conversazioni»
import { identitaFoto } from './src/archivio-foto.mjs';
import { capacitaDelLocaleAperto, proiettoreDelManifesto, vedeDaRuntimeCompatibile } from './src/proiettore-visione.mjs';
import { creaSorveglianteScheda } from './src/scheda-lenta.mjs';
import { statoPrimoAvvio } from './src/setup-stato.mjs';
import { createSearchSourceStore } from './src/search-source-store.mjs';
import { cartellaDegliAllegati, creaArchivioAllegati } from './src/allegati-dati.mjs'; // decisioni 43 e 47: gli allegati nei dati di TALOS
import { createPreferenzeWslStore } from './src/preferenze-wsl-store.mjs'; // F009 (owner 01/10/2026): l'utente di WSL
import { apriTerminaleCreaUtente } from './src/crea-utente-wsl.mjs'; import { dimenticaFattiWsl } from './src/kernel/utente-wsl.mjs'; // riga 9 (owner 19/12/2026)
import { statoWsl, statoCancelloWorker } from './src/kernel/talosHarness.mjs';
import { verificaCasaLinux } from './src/casa-linux-binari.mjs'; // Fase B (owner 01/10/2026): i binari per Linux del pacchetto
import { ENDPOINT_SENTINELLA_DUCKDUCKGO, creaTrasportoSenzaChiave } from './src/duckduckgo-search.mjs';
import { createModelCatalog } from './src/model-catalog.mjs';
import { createCompactionWindowSource } from './src/compaction-window-source.mjs';
import { creaFinestraMotoriEsterni } from './src/finestra-motori-esterni.mjs'; // F8 L2 (riga 42): the real window of LM Studio and Ollama
import { creaFinestraDaiCataloghi, creaSceltaDellaFinestra, creaFinestraDellOspite } from './src/finestra-di-ripiego.mjs'; // owner 11/11 13:50 (v1465, punto 5)
import { createModelsDevCatalog, createProviderModelCatalog } from './src/model-catalog-models-dev.mjs'; // P-E (12/09)
import { creaRegistroTerminali, MINUTI_PRIMA_DI_CHIUDERE_PTY_ORFANA } from './src/pty-terminal.mjs';
import { creaRegistroSchedeTerminale } from './src/terminal-registry.mjs'; // ⭐ 05/9, W1-01
import { creaServizioGit } from './src/git-service.mjs'; // ⭐ 05/9, W1-05
import { creaServizioGh } from './src/gh-service.mjs'; // ⭐ F6-3, 27/09
import { creaGestoreTerminaleWs } from './src/terminal-ws.mjs';
import { originiDelTerminale } from './src/rifiuto-upgrade.mjs';
import { misuraCapacitaMacchina } from './src/machine-capacity.mjs';
import { createLocalModelStore } from './src/local-model-store.mjs';
import { createOpenAiCompatibleRuntime } from './src/openai-compatible-runtime.mjs';
import { ID_MOTORI_LOCALI_OPENAI, REGISTRO_FORNITORI } from './src/provider-registry.mjs'; // 12/09, P-C: i motori locali li nomina il registro, non due letterali
import { createHfHubClient } from './src/hf-hub-client.mjs';
import { createHfDirectTransfer } from './src/hf-direct-transfer.mjs';
import { fetchAllowedHfImage } from './src/hf-image-proxy.mjs';
import { createLlamaServerSupervisor, finestraDelMotoreLocale } from './src/llama-server-supervisor.mjs';
import { createLlamaRouterSupervisor } from './src/llama-router-supervisor.mjs';
import { createLlamaBinaryProbe } from './src/llama-binary-probe.mjs';
import { createVersioneDelMotore, rigaDelRegistro } from './src/versione-del-motore.mjs';
import { creaAperturaCondivisa, fotoDelCaricamento, nomeDaMostrare } from './src/apertura-condivisa.mjs';
import { creaLettoreScheda, creaMemoriaScheda, nomiDispositivi } from './src/attesa-scheda.mjs';
import { creaCambioDiModello } from './src/attesa-turno.mjs';
import { motoreConosceArchitettura } from './src/motore-architetture.mjs';
import { createLlamaServerRuntime } from './src/local-runtime-llama-server.mjs';
import { createProviderProbe, CATALOGHI_DIRETTI } from './src/provider-probe.mjs';
import { descriviKernelCaricato } from './src/kernel-caricato.mjs';
import { creaModelliUtilizzabili } from './src/modelli-utilizzabili.mjs';
import { createProviderCredentialStore } from './src/provider-credential-store.mjs';
import { leggiScopePortachiavi, avvolgiAdattatoreKeyring, creaAdattatorePortachiavi, leggiPortachiaviDiProva } from './src/adattatore-keyring.mjs';
import { rigaDellaGuardia } from './src/guardia-portachiavi-prove.mjs';
import { migraChiaviLegacySuDesktop } from './src/migrazione-chiavi.mjs';
import { createGeneratedImageStore } from './src/generated-image-store.mjs';
import { createOwnerRuntimeAdapter, creaFetchMultiProvider, reasoningAlCambioDiModello } from './src/runtime-owner-adapter.mjs';
import { creaLettorePorte } from './src/server-locali.mjs';
import { spawn as spawnServerLocali } from 'node:child_process';
/* ⛔ CLI-REQ-05: «di CHI è questo modello, e ha una chiave utilizzabile ADESSO» — la regola e le sue prove stanno lì. */
import { creaProntoFn } from './src/sessione-pronta.mjs';
import { createDesktopContextRuntime, resolveDesktopContextProfile, resolveDesktopDefaultProfile } from './src/context-runtime.mjs';
import { createImpostazioniContesto, giroUsaIlMotore, descriviFinestraDiLavoro, finestraAutomaticaPer } from './src/impostazioni-contesto.mjs';
import { creaFiduciaCartelle, opzioniFiduciaPerIlRegistro, voceFiduciaRovinata } from './src/fiducia-cartelle.mjs';
import { createImpostazioniComandi } from './src/impostazioni-comandi.mjs'; // owner 27/10/2026: dove girano i comandi, di serie
import { createImpostazioniChat } from './src/impostazioni-chat.mjs'; // decisione 140 (04/11/2026): «Blocchi vivi nelle risposte»
import { createImpostazioniAssistente } from './src/impostazioni-assistente.mjs'; // l'Assistente (11/11/2026): con che modello pensa
import { createPreferenzeModelli } from './src/preferenze-modelli.mjs'; // owner 29/10/2026: preferiti e recenti dei modelli
import { createContextTokenCounter, buildPreparedDesktopContextRequest, credenzialeDelContatore } from './src/context-token-counters.mjs';
import { createChatImageStore } from './src/chat-image-attachments.mjs';
import { creaGuardaImmagine, ridimensionatoreDisponibile } from './src/guarda-immagine-ospite.mjs';
import { apriPaginaLocaleSeCeIlBrowser } from './src/pagina-locale-ospite.mjs'; // owner 27/10/2026, local_page
import { baseImmaginiOpenRouter } from './src/image-generator.mjs'; // L-1 del kit: le immagini all'indirizzo di OpenRouter scelto
import { avviaSessione, leggiPaginaPerLaVista } from './src/agent-service.mjs';
import { creaAgenteDesktop } from './src/abbonamento-claude.mjs';
import { leggiPaginaBrowserSeCeIlBrowser } from './src/pagina-browser-ospite.mjs'; // decisione 201, browser_page
import { RUNTIME_BOOTSTRAP_SCHEMA, RUNTIME_RESOURCE_SCHEMA } from './src/runtime-contract.mjs';
import { applicaTempiDelServer, closeRuntimeResources } from './src/http-lifecycle.mjs';
import { dispatcherDiGenerazione, leggiInattivitaGenerazioneMs } from './src/generation-idle.mjs';
import { creaOrigineConsentita, creaPreconnessione } from './src/preconnessione-fornitori.mjs'; // VELOCITA V1.2 (riga 309)
import { creaPreriscaldoCache, creaImpostazionePreriscaldo } from './src/preriscaldo-cache.mjs'; // VELOCITA V1.2 (riga 309): il preriscaldo della cache
import { scaldaSdkDopoLAvvio } from './src/preriscaldo-sdk.mjs';
import { createWorkspaceLaunchStore } from './src/workspace-launch-store.mjs';
import { cartelleConsigliate } from './src/frequent-dirs.mjs';
import { createWorkspaceBrowser, elencaDischi } from './src/workspace-browser.mjs';
import { WebSocket } from 'ws'; // 07/9: il canale di controllo verso il Chromium pilotato (CDP parla WebSocket)
import { creaGestoreBrowserVivo } from './src/browser-sessione-viva.mjs'; // 07/9: il Chromium di sistema pilotato dal server
import { createLocalRuntimeProbe } from './src/local-runtime-probe.mjs';
import { creaFinestraCheCresce, creaSceltaFinestraPiena } from './src/finestra-che-cresce.mjs';
import { readGgufHeader } from './src/gguf-header.mjs';
import { join, parse, isAbsolute } from 'node:path';
import { CARTELLA_PROGETTI, creaCartellaDatiProgetto } from './src/cartella-dati-progetto.mjs';
import { creaPuntiDiRipristino } from './src/punti-di-ripristino.mjs'; // R5.11: «Annulla le modifiche ai file» // PO-26 (24/09): Libreria e Ricerca fuori dal progetto
import { creaInstradamentoDiSerie } from './src/esclusi-di-serie.mjs'; // 0.1.25: i fornitori a valle esclusi di serie, per modello
import { creaOspiteFornitori } from './src/fornitori-per-il-modello.mjs'; // 0.1.25: la seconda porta dei fornitori esclusi
import { creaServizioImpostazioni } from './src/impostazioni/servizio-impostazioni.mjs'; // Fase 8 (01/11/2026): impostazioni dalla chat
import { creaCopiaFinestra } from './src/impostazioni/copia-finestra.mjs';
import { creaFontiDelServer } from './src/impostazioni/fonti-impostazioni.mjs';
import { prezzoPerMilione, prezzoCacheLetturaPerMilione } from './src/impostazioni/prezzo-del-modello.mjs';
import { slugDelFornitore } from './src/openrouter-fornitori.mjs';
import { creaCustodiaChatgpt } from './src/chatgpt-custodia.mjs'; // 11/10/2026: «Continue with ChatGPT»
import { creaAccessoChatgpt } from './src/chatgpt-accesso.mjs';
import { creaAccessoChatgptOspite } from './src/chatgpt-accesso-ospite.mjs'; // 18/10/2026: il custode del piano è l'app che ospita r4
import { creaLucchettoRinnovoChatgpt, fileLucchettoRinnovoChatgpt } from './src/chatgpt-lucchetto-rinnovo.mjs'; // L3-1
import { accessoConUso, creaRegistroUsoChatgpt } from './src/chatgpt-uso.mjs';
import { creaRegistroNotifiche } from './src/notifiche-registro.mjs';
import { porteDelComputerUse } from './src/computer-use/interruttore.mjs';
import { porteEvoluzione } from './src/porta-evoluzione.mjs'; // EV-1, lotto E: SOLO la porta del nucleo, vuota di serie (mai `src/evoluzione/`: EVB-03)
import { creaCustodeFileComputerUse } from './src/computer-use/file-approvati.mjs'; // decisione 374 (07/11): la versione approvata dei due file
import { creaImpostazioneComputerUse } from './src/computer-use/impostazione.mjs'; // decisione 310 (06/11): «Anteprima», spento di serie, acceso solo a mano
import { creaImpostazioneCodeMode } from './src/impostazione-codemode.mjs'; // CodeMode (decisione 265): spenta di serie
import { creaImpostazioneSeguiti } from './src/impostazione-seguiti.mjs'; // riga 238 (0.2.7): «Proponi i prossimi messaggi», spento di serie
import { creaImpostazioneMessaggiDuranteIlLavoro } from './src/impostazione-messaggi-durante-il-lavoro.mjs'; // riga 316: entra dopo il passo in corso, o alla fine
import { FILE_INTERRUTTORE_CYBER, impostazioneCyber, interruttoreCyber, kaliConfigDelServer } from './src/kali-del-server.mjs'; // TALOS Cyber B5 (16/12/2026): la Console Kali nel server vero
import { creaCasaKali } from './src/kernel/casa-kali.mjs'; // TALOS Cyber B5: la distro TALOS-Kali (solo wsl.exe con i nomi esatti)
import { FILE_CATALOGO_PUBBLICO, creaImpostazioneCatalogoPubblico } from './src/catalogo-pubblico.mjs'; // 0.2.2 (SignPath): il catalogo pubblico si spegne
import { chiudiTuttiGliAiutanti } from './src/computer-use/aiutante-mcp.mjs'; // 04/11/2026: l'aiutante nativo si spegne con l'app
import { creaScrittoriNotifiche } from './src/notifiche-scrittori.mjs';
import { creaPulitoreMarkdown } from './src/notifiche-testo.mjs'; // markdown-it si importa alla prima voce con segni, mai qui
import { creaCatalogoChatgpt, creaFasciaVeloceDelModello, creaRotteChatgpt } from './src/chatgpt-rotte.mjs';
import { creaAccessoLocaleOspite, finestraDelModelloOspite } from './src/accesso-locale-ospite.mjs';
import { creaPresenzaDaApp } from './src/presenza-da-app.mjs'; // R-34 parte 2: la presenza dal telefono
import { homedir, hostname } from 'node:os';
import { creaRemoto } from './src/remoto/index.mjs'; // 18/10/2026: il controllo remoto, lato PC
import { caricaBindingIroh } from './src/remoto/binding.mjs';
import { creaChiamataInterna } from './src/remoto/chiamata-interna.mjs';
import { creaArchiviCustoditi, voceDelRemoto } from './src/remoto/archivi-custoditi.mjs'; // riga 132: telefoni e consensi, solo la versione approvata
import { creaLettoreBloccate } from './src/remoto/lettore-bloccate.mjs'; // owner 27/10/2026: le cartelle bloccate per un dispositivo, dal file
import { iscriviConRigiocata } from './src/iscrizione-sessione.mjs';
import { segnalazioneAccesaDallAmbiente } from './src/segnalazione-problema.mjs'; // «Segnala un problema»: l'interruttore positivo (revisione D, F4)
import { allegatiDellOspite } from './src/allegati-dell-ospite.mjs'; // COD-248: ogni ospite salva a modo suo
import { statoDalSupervisore } from './src/doctor-motore-locale.mjs'; // 023, giro dopo il revisore: lo stato del modello per il Doctor
import { aiutoDelServer } from './src/aiuto/aiuto-del-server.mjs'; // Centro assistenza (owner 01/11/2026): la guida di TALOS per `talos_help`
import { GALAXY_V2_ACCESO } from './src/galaxy-campi-elenco.mjs'; // Galaxy V2: l'interruttore unico, per la voce delle Labs del Doctor

/** ⛔ Stessi tre nomi loopback validati in config.mjs (`LOOPBACK_HOSTS`, non esportato — costante minuscola e stabile, duplicarla qui è più semplice che aggiungere un export per tre stringhe). Un browser può presentarsi con uno qualunque dei tre alias anche se il server è bindato su un altro. */

// Proposta R-02: preservare il default sorgente e rispettare il profilo desktop.
function percorsoDatiDesktop(relativo) {
  const cartella = process.env.TALOS_DESKTOP_DATA_DIR;
  if (!cartella) return fileURLToPath(new URL(relativo, import.meta.url));
  if (!isAbsolute(cartella)) throw new Error('TALOS_DESKTOP_DATA_DIR deve essere assoluto.');
  return join(cartella, relativo);
}
/* row 62, point 17 (13/12/2026): the models live in the data folder (`.local-models/`), so the free disk for them is measured there,
   never on `public/` (another drive in the installed app). '.' and not '.local-models/': that folder may not exist yet. */
const misuraDelPcDeiModelli = () => misuraCapacitaMacchina({ storagePath: percorsoDatiDesktop('.') });

/**
 * Il proiettore scaricato col modello, nella forma che vuole il motore (`{ path, bytes? }`), o null. S9 della revisione cloud della PR 20 (04/11/2026): la stessa
 * espressione stava due volte, per la sezione del router e per `load`; ora è una, e le due non possono divergere.
 */
function proiettoreDelModello(manifest, radiceModelli) {
  const voce = proiettoreDelManifesto(manifest);
  return voce ? { path: join(radiceModelli, manifest.path, voce.path), ...(Number.isSafeInteger(voce.bytes) ? { bytes: voce.bytes } : {}) } : null;
}

async function startServer() {
  /* ⭐ 14/10/2026 — `TALOS_HARNESS_UI_SEGRETI_DA=stdin`: i segreti arrivano dallo stdin, PRIMA del config. Il token va al config in
     una COPIA dell'ambiente e mai in `process.env` (lo erediterebbero i processi figli, e su Android si legge in
     /proc/<pid>/environ); il resto va al portachiavi a modulo. Vedi `src/segreti-da-stdin.mjs`. */
  const segreti = await segretiDellAvvio();
  // Sovrapporre solo le voci dello stdin. Copiare process.env leggerebbe anche gli accessi degli agenti esterni.
  const config = loadConfig(Object.assign(Object.create(process.env), segreti.perR4), import.meta.url);
  // Fissare l'ambiente del figlio prima di caricare portachiavi e fornitori.
  const agenteDesktop = creaAgenteDesktop({ claudeCodeEsterno: config.claudeCodeEsterno });
  /* ⛔⛔ «Gettone sempre» (owner 02/11/2026, `src/gettone.mjs`): da qui in poi si usa SOLO `gettoneDelServer`, mai `config.token`. Sta in memoria:
     mai in `process.env` (lo erediterebbero i figli), mai su disco, mai nei log. */
  const { gettone: gettoneDelServer, origine: origineDelGettone } = scegliGettone({ argv: process.argv.slice(2), env: process.env,
    daStdin: segreti.perR4.TALOS_HARNESS_UI_TOKEN ?? null, cartelle: [config.cartellaStore, process.env.TALOS_DESKTOP_DATA_DIR] });
  if (origineDelGettone === 'prove') console.warn('[gettone] test mode: this server runs with no token, on a test folder only / modo prove: questo server gira senza gettone, solo su una cartella di prova');
  /*
   * ⭐ F3, onda 2 di F2 (24/09/2026) — IL WRITER SINCRONO NON SCAVALCA PIÙ LA CODA (J3, rapporto F2 §2.2). Con
   *   `'busy'` un sync che trova una scrittura in volo lancia `SESSION_STORE_BUSY` prima di toccare il disco, e il
   *   registro lo ACCODA in ordine (`scriviRigaSyncOInCoda`) invece di scavalcare: le righe del journal restano
   *   nell'ordine in cui sono nate. Una riga sola qui invece di 14 punti nel registro, com'era previsto dall'onda 1.
   *   `TALOS_SESSION_STORE_SYNC=scavalca` rimette il comportamento vecchio, per diagnosi.
   */
  impostaPoliticaScritturaSync(process.env.TALOS_SESSION_STORE_SYNC === 'scavalca' ? 'scavalca' : 'busy');
  /*
   * ⛔ (16/09/2026) — lo scope del portachiavi arriva dal guscio desktop (runtime.mjs). Null in
   * sviluppo: i nomi servizio restano quelli di sempre. «desktop»: l'app installata legge/scrive
   * `<servizio>-desktop` (namespace suo, nasce vuoto) e ignora i semi di chiavi dall'ambiente —
   * l'app prende le chiavi SOLO dalla UI. Vedi `src/adattatore-keyring.mjs`.
   */
  const scopePortachiavi = leggiScopePortachiavi(process.env);
  /* 23/09/2026: anche la custodia di prova (`TALOS_HARNESS_UI_KEYRING=memoria`) ignora i semi: un server
     di prova non deve ricevere la chiave vera dell'owner dall'ambiente. Vedi `src/adattatore-keyring.mjs`. */
  const portachiaviDiProva = leggiPortachiaviDiProva(process.env);
  const ignoraSemiAmbiente = scopePortachiavi !== null || portachiaviDiProva; // PR #27: vale per OGNI scope (anche l'anteprima), non solo «desktop»
  // Opt-in only: observe the real resumed turn without changing prompts or cache flags.
  const resumeDiagnostics = await createLocalResumeDiagnostics({ sourceFiles: {
    server: fileURLToPath(import.meta.url),
    supervisor: new URL('./src/llama-server-supervisor.mjs', import.meta.url),
    adapter: new URL('./src/local-runtime-llama-server.mjs', import.meta.url),
    ownerAdapter: new URL('./src/runtime-owner-adapter.mjs', import.meta.url),
    registry: new URL('./src/session-registry.mjs', import.meta.url),
    ownerKernel: config.ownerRuntimeModule,
  } });
  let providerKeyring = null;
  let portachiaviSenzaDiProposito = false; // riga 86, giro 5: il profilo di prova non apre il portachiavi di proposito
  try {
    /* ⛔ (16/09/2026) — l'adattatore arriva dalla fabbrica unica di `src/adattatore-keyring.mjs`,
       condivisa con la routine di pulizia alla disinstallazione: un contratto, nessuna copia. */
    providerKeyring = avvolgiAdattatoreKeyring(await creaAdattatorePortachiavi(process.env, { segreti: segreti.perIlPortachiavi }), scopePortachiavi);
  } catch (errore) {
    /* 14/10/2026 — il portachiavi di un MODULO scelto da chi ospita (`modulo:<percorso>`) è chiuso per difetto: se non si carica,
       il server non parte. Proseguire senza portachiavi (come per quello del sistema) lascerebbe le chiavi senza custodia. */
    if (String(errore?.code ?? '').startsWith('KEYRING_MODULE')) throw errore;
    /* P045 (11/11/2026): a test run (explicit mark or test-runner ancestor) never opens the real keychain; one line says which mark, never a value. */
    portachiaviSenzaDiProposito = errore?.code === 'KEYRING_TEST_PROFILE'; // riga 86, giro 5: il profilo di prova non riprova
    if (errore?.code === 'KEYRING_TEST_PROFILE') console.warn(rigaDellaGuardia(errore.segno));
    else console.warn('[provider-store] portachiavi del sistema non disponibile; Doctor segnalerà il limite');
  }
  /*
   * ⭐ (16/09/2026, decisione owner) — chi aveva l'app ≤ 0.1.10 non deve reinserire le chiavi:
   * al primo avvio l'app le COPIA dal namespace vecchio (senza suffisso) al proprio (`-desktop`),
   * una volta sola (marcatore su disco). I servizi vecchi restano allo sviluppo; vedi
   * `src/migrazione-chiavi.mjs`.
   */
  // Preview never imports legacy or production credentials.
  if (scopePortachiavi === 'desktop' && !portachiaviDiProva) {
    try {
      const migrazione = await migraChiaviLegacySuDesktop({ markerFile: percorsoDatiDesktop('.chiavi-migrate.json') });
      if (migrazione.migrati.length) {
        const conteggi = migrazione.migrati.reduce((acc, v) => { acc[v.tipo] = (acc[v.tipo] ?? 0) + v.chiavi; return acc; }, {});
        console.log(`[chiavi] migrazione namespace vecchio → desktop: ${Object.entries(conteggi).map(([k, n]) => `${n} ${k === 'provider' ? 'chiavi provider' : 'fonti di ricerca'}`).join(', ')}`);
      }
      if (migrazione.errori.length) console.warn(`[chiavi] migrazione incompleta: ${migrazione.errori.length} errori — si riprova al prossimo avvio`);
    } catch (errore) {
      console.warn(`[chiavi] migrazione non riuscita: ${errore?.message ?? errore}`);
    }
  }
  const providerStore = createProviderCredentialStore({
    env: process.env,
    keyring: providerKeyring,
    runtimeFile: percorsoDatiDesktop('.provider-runtime.json'),
    ignoraSemiAmbiente,
    /* Owner 14/10/2026 (desktop): la chiave Z.AI va SOLO all'indirizzo scelto dalla persona; senza scelta non si parte. */
    indirizzoDaScegliere: ['zai'],
  });
  providerStore.loadFromKeyring();
  /*
   * 11/10/2026 — «Continue with ChatGPT» (D9, parte OpenAI). Stesso portachiavi delle chiavi, servizio proprio
   * (`chatgpt-custodia.mjs`). Senza portachiavi niente accesso: le rotte rispondono 503 invece di tenere i token altrove.
   */
  /* Il conteggio NOSTRO di ciò che TALOS manda col piano (decisione owner 11/10: «Link + conteggio nostro»): soli numeri, nella
     cartella dei dati. Scollegare lo azzera, da tutte e due le porte (`accessoConUso`). */
  const usoChatgpt = creaRegistroUsoChatgpt({ file: percorsoDatiDesktop('.chatgpt-uso.json') });
  /* Notifiche del PC (contratto «notifiche», 31/10/2026): un registro solo nella cartella dei dati, letto alla prima richiesta
     (mai all'avvio), servito dalle rotte /api/v1/notifications e dal ponte dei dispositivi. */
  /* 03/11/2026: i luoghi di «Consenti sempre», nella cartella dei dati; il ciclo del computer use li riceverà da qui (attrezzo, fase 7c).
     Decisioni 79-80: il computer use è SPENTO in questa release (`COMPUTER_USE_ACCESO` in `computer-use/interruttore.mjs`): niente
     registro, niente rotte, niente operazioni dal dispositivo. Decisione 310 (06/11/2026): la costante è accesa (la funzione è nella
     versione, come «Anteprima»), la scelta della persona è SPENTA di serie e si accende solo a mano, dalle Impostazioni → Strumenti o da
     `app_settings` (`tools.computerUse`) dietro la carta; porte, rotte, ponte e giri la rileggono dal vivo, senza riavviare. */
  /* Decisione 374 (07/11/2026): un custode per server tiene la versione APPROVATA dei due file; i lettori la prendono da lui, mai dal file,
     e il registro delle sessioni gli chiede di controllarli prima e dopo ogni comando della shell fuori dall'Accesso completo.
     Giro 2 (08/11/2026, A1): l'impronta approvata vive nel portachiavi delle chiavi, fuori dai file; senza portachiavi il computer use
     resta spento (chiuso), mai adottato ciò che c'è sul disco. */
  const custodeFileComputerUse = creaCustodeFileComputerUse({ file: [percorsoDatiDesktop('.computer-use-impostazione.json'), percorsoDatiDesktop('.computer-use-luoghi.json')], portachiavi: providerKeyring });
  /* Giro 3 (decisione 387, B2): il primo controllo subito all'avvio, non al primo comando; l'esito resta per l'avviso della prima sessione. */
  custodeFileComputerUse.avvia().catch((e) => console.warn(`[computer-use-files] the startup check failed: ${e?.code ?? e?.message ?? e}`));
  const impostazioneComputerUse = creaImpostazioneComputerUse({ file: percorsoDatiDesktop('.computer-use-impostazione.json'), custode: custodeFileComputerUse });
  /* CodeMode (decisione 265): «Unisci i passi in un piccolo programma», spenta di serie */
  const impostazioneCodeMode = creaImpostazioneCodeMode({ file: percorsoDatiDesktop('.codemode-impostazione.json') });
  const impostazioneSeguiti = creaImpostazioneSeguiti({ file: percorsoDatiDesktop('.seguiti-impostazione.json') }); // riga 238 (0.2.7)
  const impostazioneMessaggi = creaImpostazioneMessaggiDuranteIlLavoro({ file: percorsoDatiDesktop('.messaggi-durante-il-lavoro-impostazione.json') }); // riga 316
  /* VELOCITA V1.2 (riga 309): il preriscaldo della cache dei prompt di Anthropic, acceso di serie (scelta dell owner del 18/12) */
  const impostazionePreriscaldo = creaImpostazionePreriscaldo({ file: percorsoDatiDesktop('.preriscaldo-cache-impostazione.json') });
  const preriscaldoCache = creaPreriscaldoCache({
    accesoFn: () => impostazionePreriscaldo.acceso(),
    dispatcherFn: () => dispatcherDiGenerazione({ limiteMs: leggiInattivitaGenerazioneMs() }),
    registraConsumo: (sessione, valore) => { if (sessione) sessionRegistry.annotaConsumoDiServizio?.(sessione, valore); },
    giornale: (riga) => console.log(riga),
    /* giudice 18/12: il prefisso comune fra sessioni vale solo nello STESSO progetto (letto quando serve: il registro nasce piu avanti) */
    progettoFn: (sessione) => sessionRegistry.cartellaDelProgettoDi?.(sessione) ?? null,
  });
  /* EV-1, lotto E: le porte le registra solo il guscio del PC a Evolution accesa (`src/evoluzione/avvio-desktop.mjs`, `--import` del figlio);
     non registrate (di serie, telefono, CLI): oggetti vuoti e nessuna rotta, nessun riduttore, nessun gettone della finestra del PC. */
  const evoluzione = porteEvoluzione();
  const chrome = process.platform === 'win32' && estensioneChrome() ? creaPonteChrome() : null;
  // L'account del custode dipende dall'insieme dei file. Il terzo file ha
  // un account proprio, altrimenti al primo aggiornamento si perdono i primi due.
  const fileEsperienza = percorsoDatiDesktop('.computer-use-esperienza.json');
  const custodeEsperienza = creaCustodeFileComputerUse({ file: [fileEsperienza], portachiavi: providerKeyring });
  await custodeEsperienza.avvia();
  const esp = creaEsperienza({ file: fileEsperienza, custode: custodeEsperienza });
  const computerUse = porteDelComputerUse({ fileLuoghi: percorsoDatiDesktop('.computer-use-luoghi.json'), acceso: impostazioneComputerUse.acceso, disegni: impostazioneComputerUse, custode: custodeFileComputerUse, chrome });
  const leggiPaginaDesktop = leggiPaginaBrowserSeCeIlBrowser({ browserVivoFn: () => browserVivo, leggiPaginaFn: leggiPaginaPerLaVista });
  const registroNotifiche = creaRegistroNotifiche({ file: percorsoDatiDesktop('.notifiche.jsonl'), pulisciTesto: creaPulitoreMarkdown() });
  const avvisaRemoto = (azione, nomi) => { console.warn(`[remote-files] ${azione}: ${nomi.join(', ')}`); Promise.resolve(registroNotifiche.scrivi(voceDelRemoto(azione, nomi))).catch(() => {}); };
  const archiviRemoto = providerKeyring ? creaArchiviCustoditi({ cartella: percorsoDatiDesktop('remoto'), portachiavi: providerKeyring, avvisa: avvisaRemoto }) : null;
  if (!archiviRemoto) console.warn('[remote-files] no system keychain: changes made outside TALOS to the connected devices cannot be detected');
  /* L3-1 (13/10/2026): il portachiavi di sistema è di TUTTI i processi TALOS desktop dell'utente (l'app e un server a mano):
     un rinnovo alla volta fra loro, o il secondo butta la sessione che il primo ha appena salvato. La custodia di prova
     (`memoria`) è di questo processo solo: lì nessun lucchetto. */
  const lucchettoRinnovoChatgpt = portachiaviDiProva ? undefined
    : creaLucchettoRinnovoChatgpt({ file: fileLucchettoRinnovoChatgpt({ scope: scopePortachiavi }) });
  /* 18/10/2026, legge dell'owner «un solo accesso» (contratto con la sessione mobile): con `TALOS_CHATGPT_CUSTODE=app` il custode del
     piano è l'app che ospita r4 (il telefono). r4 non crea la sua custodia, non legge né scrive `talos-harness-chatgpt` e non rinnova
     mai: tiene in memoria il token che l'app spinge (`POST /api/v1/providers/chatgpt/access`). Senza la variabile, tutto come prima. */
  const custodeChatgptApp = process.env.TALOS_CHATGPT_CUSTODE === 'app';
  const accessoChatgpt = custodeChatgptApp ? accessoConUso(creaAccessoChatgptOspite(), usoChatgpt)
    : providerKeyring ? accessoConUso(creaAccessoChatgpt({ custodia: creaCustodiaChatgpt({ keyring: providerKeyring }),
      ...(lucchettoRinnovoChatgpt ? { conLucchettoDiRinnovo: lucchettoRinnovoChatgpt } : {}) }), usoChatgpt) : null;
  const catalogoChatgpt = accessoChatgpt ? creaCatalogoChatgpt({ accesso: accessoChatgpt }) : null;
  const rotteChatgpt = creaRotteChatgpt({ accesso: accessoChatgpt, catalogo: catalogoChatgpt, uso: usoChatgpt });
  /* 18/10/2026, legge dell'owner «il Codice è identico alla chat» (contratto con la sessione mobile): con `TALOS_LOCALE_OSPITE_DIR`
     l'app che ospita r4 spinge il suo motore locale (socket privato + chiave per avvio) e i modelli `locale-ospite:<nome>` gli
     parlano. Senza la variabile la fonte non esiste e le sue rotte rispondono 404. */
  const accessoLocaleOspite = creaAccessoLocaleOspite({ cartella: process.env.TALOS_LOCALE_OSPITE_DIR || null });
  /* R-34 parte 2 (forma del Mobile, OK di CLI e Performance, 30/10/2026): con `TALOS_PRESENZA_DA_APP=1` l'app che ospita r4 dice se la
     persona è davanti (`POST /api/v1/presence`); parte ASSENTE e un «presente» scade dopo 60 s senza rinnovo. Senza la variabile non
     esiste: la rotta risponde 404 e il registro decide solo dai client capaci, come sul desktop. */
  const presenzaDaApp = process.env.TALOS_PRESENZA_DA_APP === '1' ? creaPresenzaDaApp() : null;
  const flussiDelProgrammaAcceso = process.env.TALOS_FLUSSI_DEL_PROGRAMMA === '1'; // cure C1 L2: workflow_run off by default

  /*
   * ⭐⭐⭐ 04/9 — R-03, la fonte della ricerca web dalle Impostazioni (parità
   * mobile) e la ricerca SENZA chiave. Stesso portachiavi dei provider
   * (servizio diverso), scelta in `.search-source.json` accanto al server,
   * `TALOS_HARNESS_SEARCH_*` come seme finché non si sceglie dalla UI.
   * Il trasporto senza chiave (DuckDuckGo) è iniettato al kernel come
   * `richiediRicercaFn` SOLO per quella fonte: per Tavily/Brave/SearXNG/custom
   * il kernel usa il suo, con la guardia DNS pubblica.
   */
  const searchSourceStore = createSearchSourceStore({
    env: process.env,
    keyring: providerKeyring,
    file: percorsoDatiDesktop('.search-source.json'),
    ignoraSemiAmbiente,
  });
  /*
   * ⛔⛔ Fase B «casa di esecuzione» (owner 01/10/2026) — i binari per Linux (Node e rg) che il pacchetto porta. Pronti ⇒ ogni
   * sessione ha la sua casa Linux. Mancanti ⇒ si DICE (registro del server e stato di /api/v1/wsl), mai un ripiego muto.
   */
  const casaLinux = process.platform === 'win32' ? await verificaCasaLinux() : { pronta: false, motivo: 'la casa Linux esiste solo su Windows con WSL' };
  if (process.platform === 'win32' && !casaLinux.pronta) console.warn(`[casa-linux] non disponibile: ${casaLinux.motivo}. Shell e attrezzi dei file restano come prima (due case).`);
  /* F009 (owner 01/10/2026, «come gli altri, insieme») — la preferenza dell'utente di WSL, accanto alla fonte di ricerca. */
  const preferenzeWslStore = createPreferenzeWslStore({
    file: percorsoDatiDesktop('.preferenze-wsl.json'),
    statoFn: async (preferenze) => ({ ...(await statoWsl(preferenze)), casaLinux: casaLinux.pronta ? { pronta: true } : { pronta: false, motivo: casaLinux.motivo } }),
    apriTerminaleFn: process.platform === 'win32' ? apriTerminaleCreaUtente : null, dimenticaFn: dimenticaFattiWsl, // riga 9 (owner 19/12/2026): «Crea utente» e «Ricontrolla»
  });
  /* Decisioni 43 e 47: i file allegati, nei dati di TALOS, accanto alle sessioni (BD2). Ciò che non è mai stato legato si pulisce all'avvio e a ogni caricamento. */
  const archivioAllegati = creaArchivioAllegati({ cartella: cartellaDegliAllegati(config.cartellaStore), ...allegatiDellOspite(process.env) });
  void archivioAllegati.pulisci().catch((errore) => { console.warn(`[allegati] pulizia non riuscita: ${errore?.message ?? errore}`); });
  const trasportoSenzaChiave = creaTrasportoSenzaChiave();
  const ricercaWebFn = () => searchSourceStore.perKernel({ trasportoSenzaChiave, sentinellaDuckDuckGo: ENDPOINT_SENTINELLA_DUCKDUCKGO });
  const provaRicercaWebFn = async (query) => {
    const { ricercaWeb, richiediRicercaFn } = ricercaWebFn();
    if (!ricercaWeb) { const errore = new Error('La fonte non è pronta'); errore.code = 'SEARCH_NOT_READY'; throw errore; }
    let risultati;
    if (richiediRicercaFn) {
      const u = new URL(ricercaWeb.endpoint); u.searchParams.set('q', query); u.searchParams.set('count', '3');
      risultati = JSON.parse((await richiediRicercaFn(u)).corpo).results ?? [];
    } else {
      if (!config.ownerRuntimeModule) { const errore = new Error('Kernel non configurato: la prova con una fonte a chiave passa dal kernel'); errore.code = 'SEARCH_STORE_UNAVAILABLE'; throw errore; }
      const kernel = await import(pathToFileURL(config.ownerRuntimeModule).href);
      try { risultati = await kernel.eseguiRicercaWeb(query, 3, ricercaWeb); }
      catch (errore) { const e = new Error(errore?.message ?? 'ricerca fallita'); e.code = 'SEARCH_FAILED'; throw e; }
    }
    return { fonte: searchSourceStore.fonte(), risultati: risultati.length, titoli: risultati.slice(0, 3).map((r) => r.title) };
  };

  /*
   * ⭐⭐⭐ 03/9 — la prova della credenziale. Legge la chiave dal portachiavi
   * (mai dal browser) e l'indirizzo/tempo massimo dalle preferenze del
   * provider, così la prova usa ESATTAMENTE la configurazione con cui poi
   * girerà davvero: provare con parametri diversi da quelli veri sarebbe una
   * sonda che scagiona.
   */
  const providerProbe = createProviderProbe({
    leggiChiave: (provider) => providerStore.getKey(provider),
    leggiRuntime: (provider) => providerStore.getRuntime(provider),
  });
  /* R-02: i modelli che questa app sa usare ADESSO, dalle stesse fonti del selettore della chat (`src/modelli-utilizzabili.mjs`). */
  const modelliUtilizzabili = creaModelliUtilizzabili({
    openrouter: () => modelCatalog.ottieni(),
    accessoChatgpt, catalogoChatgpt,
    fornitoriDiretti: CATALOGHI_DIRETTI,
    leggiChiave: (fornitore) => { try { return providerStore.getKey(fornitore); } catch { return null; } },
    elencaFornitore: (fornitore) => providerProbe.elencaModelli(fornitore),
    runtimeLocali: { get ollama() { return localRuntimes?.ollama; }, get lmstudio() { return localRuntimes?.lmstudio; } },
    statoLocale: () => supervisoreLocale?.status?.() ?? null,
  });
  /* 0.2.2 (SignPath, brief «rete spegnibile»): il catalogo pubblico di OpenRouter partiva da solo all'apertura. Ora lo decide
     `catalogo-pubblico.mjs` a ogni richiesta: l'impostazione, `TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off`, la chiave di OpenRouter o la scelta
     di un suo modello. Spento, `readModelCapabilities`, il selettore e `modelliUtilizzabili` leggono la copia o il catalogo incorporato. */
  const catalogoPubblico = creaImpostazioneCatalogoPubblico({ file: percorsoDatiDesktop(FILE_CATALOGO_PUBBLICO), spentoDallAmbiente: config.catalogoPubblicoSpento });
  const chiaveOpenRouterPresente = () => { try { return providerStore.hasKey('openrouter') === true; } catch { return false; } };
  const modelCatalog = createModelCatalog({ consentitoFn: () => catalogoPubblico.consentito({ chiaveOpenRouter: chiaveOpenRouterPresente() }) });
  /* P-E (12/09, Astra): i fornitori DIRETTI prendono modelli e prezzi da models.dev (cache su disco con ETag,
     copia servita se la rete manca); OpenRouter resta sul suo catalogo. La chiave non viaggia: si guarda solo se c'è. */
  const modelsDevCatalog = createModelsDevCatalog({ cartellaStore: config.cartellaStore, url: config.modelsDevUrl, fuoriLinea: config.fuoriLinea });
  const providerModelCatalog = createProviderModelCatalog({ catalogo: modelsDevCatalog, chiaveConfigurata: (id) => providerStore.hasKey(id) });
  /*
   * ⛔ 03/9 — LEGAME TARDIVO, e non per eleganza: il supervisore di
   * llama-server viene creato più in basso in questo file (serve il catalogo
   * modelli), mentre l'adattatore agente nasce qui. Passargli il supervisore
   * adesso significherebbe passargli `null` per sempre — e i modelli locali
   * non partirebbero mai, senza un errore da nessuna parte.
   * ⇒ Si passa una funzione che lo legge QUANDO serve, cioè al momento della
   * richiesta, quando il motore può anche essere stato acceso nel frattempo.
   */
  /**
   * Quanti livelli si possono mandare sulla GPU con QUESTO binario.
   *
   * ⛔ 99 è la convenzione affermata per «tutti quelli che ci sono»
   * (llama.cpp docs): non serve sapere quanti siano. Zero se il binario non
   * dichiara nessun dispositivo — una build CPU accetterebbe `-ngl` e lo
   * ignorerebbe, e resteremmo convinti di usare una scheda che non tocchiamo.
   */
  async function rilevaMotore(percorsoBinario) {
    // R-03: oltre a «c'è una GPU?» si tengono i NOMI dei dispositivi, per dirli alla persona.
    try {
      const { execFile } = await import('node:child_process');
      const { promisify } = await import('node:util');
      const { stdout } = await promisify(execFile)(percorsoBinario, ['--list-devices'], { timeout: 20_000, windowsHide: true });
      const dispositivi = nomiDispositivi(stdout);
      const haDispositivo = dispositivi.length > 0 && !/\(none\)/u.test(stdout);
      if (haDispositivo) console.log('[runtime] backend GPU rilevato dal binario llama-server:', stdout.trim().split(/\r?\n/u).slice(1).join(' | '));
      /* Router mode (27/10/2026, decision 1): the devices' total memory, as the binary measures it («Vulkan0: NAME (16304 MiB, 15419 MiB
         free)»); only the router reads it, to decide how many models stay loaded together. */
      const memoriaMiB = haDispositivo ? [...stdout.matchAll(/^\s{2,}\S+\d*:.*\((\d+) MiB,/gmu)].map((m) => Number(m[1])) : [];
      return { gpuLayers: haDispositivo ? 99 : 0, dispositivi: haDispositivo ? dispositivi : [], memoriaMiB };
    } catch {
      return { gpuLayers: 0, dispositivi: [] }; // ⛔ se non si riesce a chiedere, non si dà per scontato
    }
  }

  let supervisoreLocale = null;
  let schedaLenta = null; // `src/scheda-lenta.mjs`, created with today's engine
  /* Router mode (27/10/2026): the router and its children go down with the server (null with the switch OFF: nothing changes) */
  let chiudiRouterLocale = null;
  /* L1 1.3 (26/10/2026): la finestra che cresce — nasce col supervisore, più sotto (`src/finestra-che-cresce.mjs`) */
  let finestraCheCresce = null;
  const proiettoriPerPercorso = new Map(); // 02/11/2026: percorso del modello → il suo proiettore (o null), dall'ultima apertura

  /* modelId → { nome, motivo }: by model, because a refused request also passes here and must not rename the opening in course (revisione del 01/11, M1) */
  const datiDelleAperture = new Map();
  const datiApertura = (modelId, dati) => { datiDelleAperture.set(modelId, { ...datiDelleAperture.get(modelId), ...dati }); };
  const aperturaCondivisa = creaAperturaCondivisa({ apri: (modelId, opzioni) => localRuntimes['llama.cpp'].load(modelId, opzioni) });
  const nomeDelModello = async (modelId) => {
    const manifesto = await localModelStore.inspect(modelId).catch(() => null);
    /* prima di ogni attesa: un modello che non c'è non deve costare quello aperto (revisione 2, M1) */
    if (!manifesto || manifesto.state !== 'ready') { const errore = new Error('Modello locale non pronto'); errore.code = 'MODEL_NOT_FOUND'; throw errore; }
    datiApertura(modelId, { nome: nomeDaMostrare(manifesto.name) ?? nomeDaMostrare(manifesto.repo) });
  };
  let emulatoreLocale = null;
  const localiInsieme = () => {
    const router = supervisoreLocale?.status?.()?.router;
    return config.motoreLocaleRouter === true && router?.proprietario !== 'standalone' && router?.modelliMax !== 1;
  };
  /* owner 01/11/2026, «Aspetta l'altra» (`attesa-turno.mjs`). Letto dallo stato vero a ogni richiesta: `config` dice se c'è il router */
  const cambioDiModello = creaCambioDiModello({
    stato: () => supervisoreLocale?.status?.() ?? null,
    scarica: () => localRuntimes['llama.cpp'].unload(),
    giriInCorso: (modelId) => sessionRegistry.giriSulModelloLocale(modelId),
    giroDi: (sessione) => sessionRegistry.giroDellaSessione(sessione),
    /* col modello sul motore di oggi il router rifiuta: si aspetta come senza router (revisione 2, M2) */
    /* e se la memoria regge un modello solo il router scaricherebbe chi scrive: «Aspetta l'altra» vale anche lì (revisione 2, M5) */
    conRouter: () => localiInsieme(),
    /* Desktop: rotta spenta o processo uscito, si va avanti; un timeout a processo vivo non vuol dire fermo: un motore sotto carico risponde male */
    motoreOccupato: async ({ signal } = {}) => {
      const stato = supervisoreLocale?.status?.()?.state;
      if (stato === 'loading' || stato === 'stopping') return true; // reopening: a window that grows is not a still engine (revisione 2, D3)
      if (stato !== 'ready') return false;
      try {
        const risposta = await supervisoreLocale.request('/slots', { method: 'GET', signal: AbortSignal.any([signal, AbortSignal.timeout(3_000)]) });
        if (risposta.status === 404 || risposta.status === 501) return false;
        if (!risposta.ok) return true;
        const posti = await risposta.json();
        return !Array.isArray(posti) || posti.some((posto) => posto?.is_processing === true);
      } catch { return true; }
    },
  });
  let contextRuntime = null;

  const chatImageStore = createChatImageStore({ rootDir: percorsoDatiDesktop('.chat-images/') });
  const readModelCapabilities = async modelId => {
    /* 01/11/2026, vista locale: per il modello locale APERTO decide quello che il motore ha detto all'avvio (`/props`), prima del catalogo */
    const delMotore = capacitaDelLocaleAperto(modelId, supervisoreLocale?.status?.());
    if (delMotore) return delMotore;
    try {
      const { modelli } = await modelCatalog.ottieni();
      return modelli.find(modello => modello.id === modelId) ?? null;
    } catch { return null; }
  };
  /*
   * Owner 27/10/2026 — «guarda immagine» (`view_image`): l'ospite legge, riduce e mette nello store delle immagini della chat; chi vede
   *   immagini lo dice il catalogo (OpenRouter e gli altri: `inputModalities`; il piano ChatGPT: il suo elenco, `input_modalities` di
   *   OpenAI, `chatgpt-rotte.mjs:50`). Non si sa ⇒ `null` ⇒ l'attrezzo non si offre (contratto con la CLI).
   */
  const guardaImmagineFn = creaGuardaImmagine({ chatImageStore, trovaRidimensionatore: ridimensionatoreDisponibile });
  const vedeImmaginiFn = async (modelId) => {
    const id = String(modelId ?? '');
    /* 01/11/2026, vista locale (forma, punto 3): Ollama e LM Studio dicono già se un modello vede (`capabilities.vision` osservata,
       la stessa che la scheda dei fornitori mostra, `http-app.mjs`); prima qui valeva sempre null. Non osservata = null, mai false. */
    if (/^(ollama|lmstudio):/u.test(id)) return vedeDaRuntimeCompatibile(id, localRuntimes);
    const modalita = id.startsWith('chatgpt:')
      ? (catalogoChatgpt ? (await catalogoChatgpt.elenca().catch(() => null))?.find?.(m => m.id === id)?.inputModalities : null)
      : (await readModelCapabilities(id))?.inputModalities;
    return Array.isArray(modalita) && modalita.length ? modalita.includes('image') : null;
  };
  /* 01/11/2026 (contratto di Desktop, Frontend e Mobile): allo Stop, il motore locale di QUESTO modello si stava ancora aprendo? La carta dice
     allora «while the model was still loading». Solo un `local:` col supervisore in apertura su quel modello; tutto il resto false. */
  const motoreInCaricamentoFn = (modello) => {
    const id = typeof modello === 'string' && modello.startsWith('local:') ? modello.slice('local:'.length) : null;
    if (!id) return false;
    const s = supervisoreLocale?.status?.();
    return s?.state === 'loading' && s.modelId === id;
  };
  /* Il prezzo pubblicato di un modello, dollari per milione `{ in, out }`, dal catalogo (`prezzo-del-modello.mjs`); ignoto ⇒ null. Una sola funzione
     per la carta di `app_settings` (D4) e, decisioni 57 e 144 (04/11/2026), per i dollari sulla carta della ricerca e nella chat a lato. */
  const prezzoDelModelloFn = async (id) => prezzoPerMilione(await readModelCapabilities(id));
  /*
   * ⭐⭐⭐ 03/9 — da qui passano i modelli che NON sono di OpenRouter.
   * La chiave viene dal portachiavi del computer e non tocca mai il
   * browser; l'indirizzo è quello che la persona ha impostato nella scheda
   * Provider, cioè lo stesso con cui il pulsante «Prova» l'ha verificato:
   * instradare con parametri diversi da quelli provati renderebbe la prova
   * una bugia.
   *
   * ⛔ 17/09 (CLI-REQ-05): estratto in una costante perché adesso serve DUE volte — all'adattatore
   *   del runtime e alla destinazione che il registro delle sessioni usa per compattazione e
   *   giudice. Una copia per cliente sarebbe due instradamenti che divergono.
   */
  const destinazioneModelloDeps = {
    /* Il collegamento aperto lo accende chi ospita. Dentro la strada la `fetch` è sempre avvolta dalla resilienza: un confronto con `globalThis.fetch` non lo accendeva mai (dal vivo, 31/10/2026). */
    collegamentiDelPiano: collegamentiDelProcesso(),
    preriscaldoCache, // VELOCITA V1.2 (riga 309): la fetch nativa di Anthropic ricorda il prefisso del giro
    leggiChiave: (fonte) => { try { return providerStore.getKey(fonte); } catch { return null; } },
    leggiRuntime: (fonte) => { try { return providerStore.getRuntime(fonte); } catch { return {}; } },
    /* 01/11/2026: pronto per QUEL modello: con un altro aperto rispondeva lui in silenzio, e la ricevuta scriveva il nome chiesto. A porta chiusa non è pronto per nessuno. */
    localePronto: (modello, { sessione } = {}) => { const stato = supervisoreLocale?.status?.(); return !cambioDiModello.portaChiusa() && !cambioDiModello.staDietro(sessione) && stato?.state === 'ready' && (modello === undefined || stato.modelId === modello); },
    // 18/10/2026: il motore dell'app che ospita r4 — pronto se ha aperto QUEL modello; spedisce l'accesso, che ha socket e chiave
    ospitePronto: (modello) => accessoLocaleOspite.pronto(modello),
    chiamaLocaleOspite: (percorso, opzioni) => accessoLocaleOspite.chiama(percorso, opzioni),
    /* L1 1.1 (26/10/2026): la sonda della forma dei messaggi di sistema (`kernel/sistema-piegato.mjs`) — rende il template senza
       generare. Il motore dell'app avrà la rotta dal Mobile; finché non c'è risponde 404 e resta la rete reattiva. */
    applicaTemplateOspite: (opzioni) => accessoLocaleOspite.chiama('/apply-template', opzioni),
    applicaTemplateLocale: (opzioni) => supervisoreLocale.request('/apply-template', opzioni),
    // 11/10/2026: il token del piano ChatGPT, preso (e rinnovato) un attimo prima di ogni invio. Mai la chiave API al suo posto.
    leggiTokenDelPiano: async () => {
      if (!accessoChatgpt) throw Object.assign(new Error('A ChatGPT account cannot be connected on this computer.'), { code: 'CHATGPT_NON_DISPONIBILE' });
      return accessoChatgpt.tokenDiAccesso();
    },
    registraUsoDelPiano: (voce) => usoChatgpt.registra(voce),
    registraLimitiDelPiano: (voce) => usoChatgpt.registraLimiti(voce),
    /* 18/10/2026: col custode nell'app un 401 del piano = token da rinnovare nell'app; r4 lo dimentica e lo dice (runtime-owner-adapter) */
    ...(custodeChatgptApp ? { suTokenDelPianoRifiutato: () => { accessoChatgpt.dimentica(); return Object.assign(new Error('The ChatGPT access token must be renewed by the app.'), { code: 'CHATGPT_TOKEN_DA_RINNOVARE', transitorio: false, fornitore: 'chatgpt' }); } } : {}),
    /* Decisione 116 C (owner 04/11/2026): un 401 a metà giro si rinnova SUBITO e la stessa richiesta riparte, una volta (runtime-owner-adapter).
       Sul PC rinnova la custodia nostra (rinnovo forzato); sul telefono r4 chiede il token all'app con la riga viva e lo aspetta ≤10 s. Se il
       rinnovo non arriva, il gancio di sopra resta la strada di sempre. */
    ...(accessoChatgpt ? (custodeChatgptApp
      ? { rinnovaTokenDelPiano: ({ rifiutato, signal }) => accessoChatgpt.attendiTokenNuovo({ rifiutato, entroMs: 10_000, signal }), rinnovoDelPianoDallApp: true }
      : { rinnovaTokenDelPiano: ({ rifiutato }) => accessoChatgpt.rinnovaDopoRifiuto(rifiutato),
        segnaAccessoRifiutato: () => accessoChatgpt.segnaRifiutatoDopoRinnovo() }) : {}), // D1 di R116: rifiutato anche dopo il rinnovo
    /*
     * ⛔ Si passa il PONTE, non la chiave: `request()` del supervisore
     * aggiunge da sé l'`--api-key` generata all'avvio, che non deve essere
     * copiata da nessuna parte — men che meno in una risposta HTTP.
     */
    chiamaLocale: (percorso, opzioni) => resumeDiagnostics.withRoute('owner-transport', () => supervisoreLocale.request(percorso, opzioni)),
    /* il modulo si legge solo con l'interruttore acceso (Desktop, condizione 5) */
    ...(config.attrezziEmulati ? { attrezziEmulati: async (corpo, opzioni) => {
      /* la promessa, non il risultato: due prime richieste insieme dividono lo stesso emulatore e la sua memoria (quinta revisione, R-06) */
      emulatoreLocale ??= import('./src/attrezzi-emulati.mjs').then((m) => m.creaEmulatore({ identitaDelMotore: () => supervisoreLocale?.status?.()?.port ?? null, // ogni avvio ha la sua porta
        chiama: (percorso, o) => resumeDiagnostics.withRoute('owner-transport', () => supervisoreLocale.request(percorso, o)) }));
      return (await emulatoreLocale).genera(corpo, opzioni);
    } } : {}),
    /*
     * ⭐⭐⭐ 3/9 — owner, dal vivo: "non è così che si deve fare... deve
     * partire tutto in automatico". LM Studio/Ollama caricano il modello
     * alla prima richiesta, nessun passo manuale — stesso principio qui:
     * chi risolve la destinazione, se trova il motore spento, chiama
     * QUESTA funzione invece di arrendersi. `localRuntimes['llama.cpp']`
     * non esiste ancora in questo punto del file (viene costruito più
     * sotto): la freccia qui sotto lo referenzia per closure, non lo usa
     * subito — `avviaLocale` viene CHIAMATA solo durante una richiesta
     * vera, ben dopo che il server ha finito di avviarsi. Se il runtime
     * llama.cpp non è configurato affatto (nessun `TALOS_LLAMA_SERVER_PATH`),
     * `localRuntimes['llama.cpp']` è `undefined` e l'errore che risale è
     * quello vero — "non configurato", non un silenzio.
     */
    /* L1 1.3 (26/10/2026): la finestra di un modello locale di questo PC si allarga da sola quando la conversazione non ci sta più
       (se il massimo addestrato e la memoria lo reggono). Solo il supervisore di questo PC: il motore dell'app e Ollama/LM Studio no. */
    allargaFinestraLocale: (richiesta) => (finestraCheCresce ? finestraCheCresce.allarga(richiesta) : Promise.resolve({ ok: false, motivo: 'motore-non-configurato' })),
    ragionamentoLocaleDisponibile: modello => {
      const s = supervisoreLocale?.status?.();
      return s?.state === 'ready' && s.modelId === modello && s.ragionamentoDisponibile === true;
    },
    avviaLocale: async (modelId, { signal, sessione = null, anticipo } = {}) => {
      /* Durante un allargamento il motore è giù per pochi secondi: chi arriva aspetta che torni, invece di chiedere un secondo avvio
         (RUNTIME_ALREADY_RUNNING) */
      await finestraCheCresce?.attendi({ signal });
      const ora = supervisoreLocale?.status?.();
      if (ora?.state === 'ready' && ora.modelId === modelId && !cambioDiModello.portaChiusa() && !cambioDiModello.staDietro(sessione)) return ora;
      const runtime = localRuntimes['llama.cpp'];
      /* F8 L3, round 2: shared core; row 62 (13/12): the English sentence by default, the Italian one only with TALOS_MOTORE_TESTI_F8=0 (the interface reads both) */
      if (!runtime) { const errore = new Error(process.env.TALOS_MOTORE_TESTI_F8 !== '0' ? 'The local engine is not configured on this server.' : 'Il motore locale non è configurato su questo server.'); errore.code = 'LOCAL_RUNTIME_NOT_CONFIGURED'; throw errore; }
      /* 01/11/2026 (`apertura-condivisa.mjs`): lo Stop annulla un primo caricamento o un cambio di modello; chi aspetta la stessa apertura la divide */
      datiApertura(modelId, { motivo: ora?.modelId && ora.modelId !== modelId ? 'cambio' : 'apertura' });
      return aperturaCondivisa.apri(modelId, { signal, coda: true, anticipo, prima: (segnale) => cambioDiModello.prepara(modelId, segnale, { sessione, alVia: () => nomeDelModello(modelId) }) });
    },
  };

  const ownerRuntime = createOwnerRuntimeAdapter({
    providerStore,
    /* Owner 14/10/2026: niente sonde degli altri indirizzi Z.AI, niente cambio da soli; a un «niente credito» lo si dice. */
    zaiSoloIndirizzo: true,
    resolveImagesFn: messages => chatImageStore.resolveMessages(messages),
    modulePath: config.ownerRuntimeModule,
    openRouterRuntimeFn: () => providerStore.getRuntime('openrouter'),
    // 0.1.25 (owner 08-09/10/2026): glm-5.3-flash esclude OpenInference di serie, togliibile nelle Impostazioni
    openRouterRoutingFn: creaInstradamentoDiSerie(() => providerStore.getRuntime('openrouter')),
    destinazioneModelloDeps,
    modelCapabilityFn: readModelCapabilities,
  });
  let taskCatalogProvider = null;
  let taskCatalogError = null;
  try {
    taskCatalogProvider = await ownerRuntime.taskCatalogProvider();
  } catch (error) {
    taskCatalogError = error;
    console.warn(`[runtime-owner] catalogo task non disponibile: ${error.message}`);
  }
  const localModelStore = createLocalModelStore({ rootDir: percorsoDatiDesktop('.local-models/') });
  /*
   * ⭐ 12/09, P-C — il motore locale si sonda all'INDIRIZZO che la persona ha scelto nel pannello
   *   Provider, lo stesso con cui la chat lo chiamerà: sondare un indirizzo e chiamarne un altro
   *   renderebbe la prova una bugia (è la stessa ragione già scritta per `destinazioneModelloDeps`).
   *   ⛔ Si passa una FUNZIONE, non un valore: l'indirizzo può cambiare a server acceso.
   */
  const compatibleRuntime = createOpenAiCompatibleRuntime({
    endpoints: Object.fromEntries(ID_MOTORI_LOCALI_OPENAI.map((id) => [id, () => {
      try { const scelto = providerStore.getRuntime(id)?.endpoint; return scelto ? { baseUrl: scelto } : {}; }
      catch { return {}; }
    }])),
  });
  const hfHubClient = createHfHubClient({ token: config.hfToken });
  const localModelTransfer = createHfDirectTransfer({ rootDir: percorsoDatiDesktop('.local-models/'), modelStore: localModelStore, hubClient: hfHubClient });
  const generatedImageStore = createGeneratedImageStore({ rootDir: percorsoDatiDesktop('.generated-images/') });
  const workspaceLaunchStore = createWorkspaceLaunchStore({ credentialFile: percorsoDatiDesktop('.workspace-launch-token') });
  const localRuntimes = {
    ollama: {
      detect: () => compatibleRuntime.detect('ollama'), listModels: () => compatibleRuntime.listModels('ollama'),
      inspect: (modelId) => compatibleRuntime.inspect('ollama', modelId),
      load: (modelId, options) => compatibleRuntime.load('ollama', modelId, options),
      unload: (modelId) => compatibleRuntime.unload('ollama', modelId),
      generateStream: (options) => compatibleRuntime.generateStream({ ...options, provider: 'ollama' }),
      cancel: (requestId) => compatibleRuntime.cancel(requestId), health: () => compatibleRuntime.health('ollama'),
    },
    lmstudio: {
      detect: () => compatibleRuntime.detect('lmstudio'), listModels: () => compatibleRuntime.listModels('lmstudio'),
      inspect: (modelId) => compatibleRuntime.inspect('lmstudio', modelId),
      load: (modelId, options) => compatibleRuntime.load('lmstudio', modelId, options),
      unload: (modelId) => compatibleRuntime.unload('lmstudio', modelId),
      generateStream: (options) => compatibleRuntime.generateStream({ ...options, provider: 'lmstudio' }),
      cancel: (requestId) => compatibleRuntime.cancel(requestId), health: () => compatibleRuntime.health('lmstudio'),
    },
  };
  /*
   * ⭐⭐⭐ 02/9 — Fase 5, punto 4: `local-runtime-probe.mjs` esisteva già
   * completo (inspectModel/fit/qualify) ma senza `readHeader` non poteva
   * mai partire — vedi `.claude/PIANO-COMPLETO-DESKTOP-2026-08-31.md`. Il
   * probe è specifico a llama.cpp (l'unico runtime locale con file GGUF
   * reali su disco da ispezionare): resta `null` se `config.llamaServerPath`
   * non è configurata, stessa condizione già in uso per `localRuntimes['llama.cpp']`.
   */
  let localRuntimeProbe = null;
  /* 03/12/2026, cure B of 0.2.6: the shell started this server without the packaged engine, which cannot start on this PC
     (`desktop/runtime.mjs`, `scegliMotoreLocale`). Said only when no engine was found here either: an engine that exists wins. */
  const motoreLocaleNonDisponibile = config.llamaServerPath ? null : config.motoreLocaleNonDisponibile;
  if (motoreLocaleNonDisponibile) process.stderr.write(`Local engine unavailable on this PC (${motoreLocaleNonDisponibile.causa}${motoreLocaleNonDisponibile.codice !== null ? ', exit code ' + motoreLocaleNonDisponibile.codice : ''}): the server starts without it.\n`);
  if (config.llamaServerPath) {
    /*
     * ⭐⭐⭐ 03/9 — si CHIEDE AL BINARIO se ha una GPU, non lo si indovina.
     *
     * `llama-server --list-devices` è la sola risposta che vale: la build CPU
     * dice «(none)», quella Vulkan elenca la scheda con la sua VRAM. Da lì
     * si decide se passare `-ngl`, invece di fidarsi del nome del file o di
     * quello che Windows racconta sulla VRAM (tronca a 32 bit: riportava 4 GB
     * per una scheda da 16).
     */
    const { gpuLayers, dispositivi, memoriaMiB } = await rilevaMotore(config.llamaServerPath);
    /*
     * R-03, 13/09 — la riserva CPU (`TALOS_LLAMA_SERVER_FALLBACK_PATH`, messa dal guscio
     * quando sceglie Vulkan) e la descrizione del motore entrano nel supervisore: se la
     * scheda manca o si perde durante il caricamento, il modello riparte sul processore
     * una volta sola e lo stato dichiara (`motore.ripiego`).
     */
    /* A2-1: only a graphics engine has a card to wait for; the same record goes to both supervisors */
    const scheda = gpuLayers > 0 ? creaMemoriaScheda({ leggi: creaLettoreScheda({ binaryPath: config.llamaServerPath }) }) : null;
    /* 01/11/2026, la scheda che rallenta da sola (#26663, forma con gli OK delle sessioni): la storia sta accanto ai modelli, mai nel nucleo */
    const fileSchedaLenta = percorsoDatiDesktop('.local-models/velocita-viste.json');
    schedaLenta = creaSorveglianteScheda({
      leggi: () => { try { return JSON.parse(readFileSync(fileSchedaLenta, 'utf8')); } catch { return null; } },
      scrivi: (dati) => { try { writeFileSync(`${fileSchedaLenta}.tmp`, JSON.stringify(dati)); renameSync(`${fileSchedaLenta}.tmp`, fileSchedaLenta); } catch { /* a help, never a stop */ } },
    });
    const motoreDiOggi = createLlamaServerSupervisor(resumeDiagnostics.supervisorOptions({
      binaryPath: config.llamaServerPath,
      scheda,
      onTempiRisposta: ({ generati, tokenPerSecondo, modelId, finestra, scheda: nomeScheda }) => {
        const versione = (() => { try { return versioneDelMotore.versione(config.llamaServerPath)?.build ?? null; } catch { return null; } })(); // runs after start: the const exists by then
        const sullaScheda = nomeScheda ?? (gpuLayers > 0 ? 'vulkan' : 'cpu');
        const esito = schedaLenta?.registra({ modello: modelId, scheda: sullaScheda, versione, tokenPerSecondo, generati, finestra });
        if (esito?.evento !== 'lenta' || !esito.schedaLenta) return;
        /* the row goes under the answer that made it fire: the conversations working on this model now (once in each start) */
        for (const sessionId of sessionRegistry.giriSulModelloLocale?.(modelId) ?? []) {
          void sessionRegistry.rigaSchedaLenta?.(sessionId, { ...esito.schedaLenta, modello: datiDelleAperture.get(modelId)?.nome ?? modelId, scheda: sullaScheda, versione: versione == null ? null : `b${versione}` }).catch(() => {});
        }
      },
      fallbackBinaryPath: config.llamaServerFallbackPath && config.llamaServerFallbackPath !== config.llamaServerPath ? config.llamaServerFallbackPath : null,
      motore: { variante: gpuLayers > 0 ? 'vulkan' : 'cpu', dispositivi },
      modelStore: localModelStore,
      gpuLayers,
      caricamento: config.caricamentoMotore,
      // L1 (20/10/2026): le finestre vere dei modelli già accesi, fra un avvio dell'app e l'altro (accanto ai modelli, file piccolo)
      finestreFile: percorsoDatiDesktop('.local-models/finestre-viste.json'),
      // 01/11/2026, «Memoria delle conversazioni» (forma FOTO-E-RIORDINO, punto 1): dove llama-server scrive le foto della scheda
      cartellaFoto: percorsoDatiDesktop('.local-models/foto/'),
    }));
    /*
     * Router mode of the local engine (owner 26/10/2026 night; `src/llama-router-supervisor.mjs`). Behind `TALOS_LOCAL_ROUTER=1`, OFF by
     * default (decision 3): with it OFF the supervisor is exactly today's one. With it ON the router takes every load, and today's engine
     * stays inside it for the per-model choices and as the fallback for a model the router cannot load (decision 2).
     */
    const supervisor = resumeDiagnostics.wrapSupervisor(config.motoreLocaleRouter ? createLlamaRouterSupervisor(resumeDiagnostics.supervisorOptions({
      binaryPath: config.llamaServerPath,
      scheda,
      standalone: motoreDiOggi,
      modelStore: localModelStore,
      /* one file per server process: the installed app and the 4174 can share the data folder, never this file */
      presetFile: percorsoDatiDesktop(`.local-runtime-router/presets-${process.pid}.ini`),
      /* one section per installed model, with the start options today's `load` would give it (below, `opzioniDiAvvio`) */
      modelliInstallati: async () => {
        const voci = [];
        for (const manifest of await localModelStore.list()) {
          const file = manifest?.state === 'ready' ? manifest.files?.[0] : null;
          if (!file) continue;
          const modelPath = join(percorsoDatiDesktop('.local-models/'), manifest.path, file.path);
          /* 02/11, CLI review of the router vision (a): the projector of the manifest, the same one `load` gives the model */
          const proiettore = proiettoreDelModello(manifest, percorsoDatiDesktop('.local-models/'));
          voci.push({ modelId: manifest.id, modelPath, opzioni: await opzioniDiAvvio(manifest.id, modelPath), ...(proiettore ? { proiettore } : {}) });
        }
        return voci;
      },
      /* decision 1: the memory the models share. With the card, its free budget minus Hermes' margin (`hardware.py:35-36, 537-542`: the larger
         of 2 GiB and 9%); without, the RAM minus 20% (`hardware.py:413-418`). Unknown ⇒ null ⇒ one model at a time, as today. */
      memoriaUtilizzabile: async () => {
        if (gpuLayers > 0) {
          const totale = (memoriaMiB ?? []).reduce((somma, mib) => somma + mib, 0) * 2 ** 20;
          const libera = scheda?.liberaMiB();
          return totale > 0 && Number.isFinite(libera) ? Math.max(0, Math.min(totale, libera * 2 ** 20) - Math.max(2 * 2 ** 30, Math.floor(totale * 0.09))) : null;
        }
        const ram = Number((await misuraDelPcDeiModelli().catch(() => null))?.memory?.totalBytes);
        return Number.isFinite(ram) && ram > 0 ? Math.floor(ram * 0.8) : null;
      },
      ...(Number.isSafeInteger(Number(process.env.TALOS_LOCAL_ROUTER_IDLE_SECONDS)) && Number(process.env.TALOS_LOCAL_ROUTER_IDLE_SECONDS) > 0
        ? { dormiDopoSecondi: Number(process.env.TALOS_LOCAL_ROUTER_IDLE_SECONDS) } : {}),
    })) : motoreDiOggi);
    if (config.motoreLocaleRouter) chiudiRouterLocale = () => supervisor.chiudi();
    // ⛔ Registrato SUBITO dopo la creazione: è l'unico punto in cui il
    // legame tardivo di sopra si chiude davvero. Senza questa riga i modelli
    // locali resterebbero irraggiungibili con un messaggio che dice
    // «il motore non è acceso» anche quando lo è.
    supervisoreLocale = supervisor;
    const llama = resumeDiagnostics.wrapRuntime(createLlamaServerRuntime({ supervisor }));
    finestraCheCresce = creaFinestraCheCresce({
      supervisor,
      conMigrazione: async (o) => {
        if (!fotoConversazioni.conMigrazione || supervisor.status()?.motore?.ripiego
          || versioneDelMotore.versione(config.llamaServerPath)?.diverso !== false) return o.riapri();
        return fotoConversazioni.conMigrazione(o);
      },
      /* `riapri`: l'avvio di sempre (`localRuntimes['llama.cpp'].load`, qui sotto) — il ritorno a com'era quando la finestra nuova non
         entra (revisione blocco 4, A-2); si legge alla chiamata, quando `localRuntimes` è già pieno */
      motore: { load: (opzioni) => llama.load({ ...opzioni, proiettore: proiettoriPerPercorso.get(opzioni?.modelPath) ?? null }), unload: () => llama.unload(), riapri: (modelId) => localRuntimes['llama.cpp'].load(modelId) },
      cambioInAttesa: () => cambioDiModello.inAttesa() !== null,
      modello: async (modelId) => {
        const manifest = await localModelStore.inspect(modelId);
        const file = manifest?.state === 'ready' ? manifest.files?.[0] : null;
        return file ? { modelPath: join(percorsoDatiDesktop('.local-models/'), manifest.path, file.path), nome: manifest.repo ?? modelId } : null;
      },
      leggiIntestazione: (percorso) => readGgufHeader(percorso),
      misuraMacchina: () => misuraDelPcDeiModelli(),
      gpuLayers,
      cartella: percorsoDatiDesktop('.local-models/'),
    });
    /* 01/11/2026 (`versione-del-motore.mjs`): the read starts now, in the background, so the first `GET /api/v1/runtime` after a restart already knows */
    const versioneDelMotore = createVersioneDelMotore({ sonda: createLlamaBinaryProbe(), manuale: config.llamaServerManuale,
      onLetta: (letta) => { const riga = rigaDelRegistro(letta); if (riga) process.stderr.write(riga); } });
    versioneDelMotore.versione(config.llamaServerPath);
    const caricamentoAdesso = (s) => {
      const coda = aperturaCondivisa.inCoda();
      const inFila = coda.length ? { inCoda: coda } : {}; // who waits behind the opening on the screen: their row says it, with this same sentence
      const inAttesa = cambioDiModello.inAttesa();
      if (inAttesa) {
        const { modelId, iniziatoIl } = inAttesa;
        return { modelId, nome: datiDelleAperture.get(modelId)?.nome ?? null, fase: 'waiting', percentuale: null, iniziatoIl, motivo: 'cambio', altroMotore: false, ...inFila };
      }
      const dati = datiDelleAperture.get(s.modelId);
      const foto = fotoDelCaricamento(s, { motivo: finestraCheCresce?.inCorso() ? 'allargamento' : dati?.motivo ?? 'apertura', nome: dati?.nome ?? null });
      return foto ? { ...foto, ...inFila } : foto;
    };
    localRuntimes['llama.cpp'] = {
      detect: async () => {
        const s = supervisor.status();
        const percorsoInUso = s.motore?.ripiego ? config.llamaServerFallbackPath : config.llamaServerPath;
        return { state: 'observed', runtimeId: 'llama.cpp', runtimeState: s.state, modelId: s.modelId ?? null, motore: { ...s.motore, versione: versioneDelMotore.versione(percorsoInUso) },
          caricamento: caricamentoAdesso(s), schedaLenta: s.modelId ? schedaLenta?.corrente(s.modelId) ?? null : null, observedAt: s.observedAt };
      },
      /* 023, giro dopo il revisore (giudice v1503, opzione A): la lettura dello stato del modello per «Prova il motore locale» del Doctor
         (`doctor-motore-locale.mjs`, `PERCORSO_DELLO_STATO`). Solo `GET /models`, che non carica niente; col router il supervisore
         filtra il modello corrente (`llama-router-supervisor.mjs:1201`); provata in DOCTOR-MOTORE-09. */
      statoDelMotore: statoDalSupervisore(supervisor),
      /* 01/11/2026: la rotta leggera della riga viva, solo stato in memoria (`GET /api/v1/runtime` sonda anche Ollama e LM Studio) */
      caricamento: () => { const s = supervisor.status(); return { caricamento: caricamentoAdesso(s), observedAt: s.observedAt }; },
      listModels: async () => (await localModelStore.list()).filter((model) => model.state === 'ready').map((model) => ({ id: model.id, name: model.repo, source: 'llama.cpp', context: { state: 'unknown' } })),
      inspect: (modelId) => localModelStore.inspect(modelId),
      /*
       * ⭐⭐⭐ 03/9 — IL CONTESTO SI SCEGLIE, non si lascia decidere al motore.
       *
       * Owner: «ne ho scaricato uno da 27 b, perché cazzo ne devi usare uno da
       * 600 milioni?». Perché il 27B non partiva — e non per la sua taglia.
       * Senza `-c`, llama.cpp alloca il contesto ADDESTRATO del modello:
       * 262.144 token per quel file, cioè una cache che non sta in nessuna
       * memoria di questo computer. Il 0.6B funzionava solo perché il suo
       * contesto addestrato è 40.960.
       *
       * ⛔ MISURATO: lo stesso file, lanciato a mano con `-c 2048`, dice
       * «model loaded / listening» in 13 secondi.
       *
       * ⇒ Si calcola quanti token ci stanno DAVVERO, con i numeri che questo
       * server già misura: i byte per token della cache (dall'header GGUF) e
       * la memoria libera adesso. Metà del libero, mai oltre il contesto
       * addestrato, mai sotto 4.096 — sotto quella soglia una sessione
       * agentica non ha spazio nemmeno per il prompt di sistema.
       */
      load: async (modelId, opzioni = {}) => {
        const manifest = await localModelStore.inspect(modelId);
        if (!manifest || manifest.state !== 'ready') { const error = new Error('Modello locale non pronto'); error.code = 'MODEL_NOT_FOUND'; throw error; }
        const file = manifest.files[0];
        datiApertura(modelId, { nome: nomeDaMostrare(manifest.name) ?? nomeDaMostrare(manifest.repo) }); // the name the person gave it comes first
        const radiceModelli = percorsoDatiDesktop('.local-models/');
        const modelPath = join(radiceModelli, manifest.path, file.path);
        /* 02/11/2026, forma «proiettore nel conto»: il proiettore scaricato col modello apre la vista (owner 01/11 «Sempre col modello»);
           ricordato per percorso così anche la finestra che cresce riapre con la vista */
        const proiettore = proiettoreDelModello(manifest, radiceModelli);
        proiettoriPerPercorso.set(modelPath, proiettore);
        let contextLength = Number.isInteger(opzioni.contextLength) && opzioni.contextLength > 0 ? opzioni.contextLength : null;
        /* L1 1.3: la finestra allargata l'ultima volta si riprende al prossimo avvio. Se oggi non entra più (altri programmi hanno preso
           la memoria), si dimentica e si torna alla scelta di sempre, qui sotto. */
        if (contextLength === null && finestraCheCresce) {
          /* revisione blocco 4 (A-5): una finestra ricordata che non parte più si dimentica per QUALUNQUE guasto, non solo la memoria
             della scheda (`conLaPreferita`, provato in finestra-che-cresce.test.mjs) */
          const conRicordata = await finestraCheCresce.conLaPreferita(modelId, (preferita) => llama.load({ modelId, modelPath, contextLength: preferita, signal: opzioni.signal, proiettore, anticipo: opzioni.anticipo }));
          if (conRicordata.avviato) return conRicordata.esito;
          if (conRicordata.dimenticata) { try { await llama.unload(); } catch { /* già spento */ } }
        }
        if (contextLength === null) {
          contextLength = await bandaDelCaricatore(modelPath);
          /* L1-d, revisione del 20/10 (T1): con la scheda la finestra la decide il SUPERVISORE (pavimento di 64K se ci sta, vedi
             `finestraDiSerie`): questa banda gli arriva come RISERVA, per i modelli densi che non ci stanno e per un fitter muto —
             cioè resta esattamente quello che succedeva prima. Senza scheda si decide qui, come sempre. */
          if (gpuLayers > 0) return llama.load({ modelId, modelPath, finestraDiRiserva: contextLength ?? 8_192, signal: opzioni.signal, proiettore, anticipo: opzioni.anticipo });
        }
        return llama.load({ modelId, modelPath, contextLength: contextLength ?? 8_192, signal: opzioni.signal, proiettore, anticipo: opzioni.anticipo });
      },
      /* the Model Lab's load (`POST /api/v1/runtime/load`) enters the same opening: a chat that arrives meanwhile waits instead of being refused (revisione del 01/11, M3; condition of Performance) */
      apri: (modelId, { contextLength } = {}) => aperturaCondivisa.apri(modelId, Number.isInteger(contextLength) && contextLength > 0 ? { opzioni: { contextLength } } : {}),
      unload: () => llama.unload({ tutti: true }), // «Free the memory»: every model of the router (`POST /api/v1/runtime/unload`)
      /* row 62, the card of the two models: the open model with its memory, and whether the engine can hold two (the router only), so the
         load route asks «close the open one or keep both?» instead of RUNTIME_ALREADY_RUNNING (`http-app.mjs`, R62-2M) */
      aperto: () => {
        const s = supervisor.status();
        if (!(s?.state === 'ready' || s?.state === 'loading') || !s.modelId) return null;
        return { id: s.modelId, nome: datiDelleAperture.get(s.modelId)?.nome ?? s.modelId, memoriaBytes: Number.isSafeInteger(s.memoriaBytes) ? s.memoriaBytes : null };
      },
      insiemePossibile: () => localiInsieme(),
      /* 13/12/2026, the card of the two models (G2): the turns still answering on a model, so «close and open» refuses instead of cutting them */
      inUso: (id) => sessionRegistry.giriSulModelloLocale?.(id) ?? [],
      generateStream: (options) => llama.generateStream(options),
      cancel: (requestId) => llama.cancel(requestId),
      health: () => llama.health(),
    };
    /*
     * The loader's band, moved here unchanged from `load` above (router mode, 27/10/2026: the router gives every installed model the
     * options `load` would give it, `opzioniDiAvvio`). Same reads, same order, same answer: null when it cannot measure, 8.192 on error.
     */
    async function bandaDelCaricatore(modelPath) {
      let contextLength = null;
      try {
        const header = await readGgufHeader(modelPath);
        const macchina = await misuraDelPcDeiModelli();
        const liberi = Number(macchina?.memory?.freeBytes);
        const perToken = Number(header?.kvCacheBytesPerToken);
        if (Number.isFinite(liberi) && Number.isFinite(perToken) && perToken > 0) {
          /*
           * ⛔⛔ I PESI NON SI SOTTRAGGONO. La prima stesura calcolava
           * `(liberi - pesi) * 0.5` e sul 27B dava 7.157 token: la
           * richiesta di apertura ne vuole 8.314 (prompt di sistema più 43
           * attrezzi), quindi la sessione moriva subito con
           * «request exceeds the available context size».
           *
           * MISURATO: lo stesso modello con `-c 32768` parte e resta
           * pronto. Il motivo è che llama.cpp mappa i pesi dal disco
           * (mmap): il sistema li pagina su richiesta e NON occupano la
           * memoria libera. Quella se la prende la cache del contesto, e
           * basta contare quella.
           *
           * ⛔ E il pavimento non è 4.096: sotto gli 8.192 una sessione
           * agentica non ha spazio nemmeno per la propria apertura, e
           * partirebbe solo per fallire al primo messaggio.
           */
          const possibili = Math.floor((liberi * 0.6) / perToken);
          const tetto = header.trainedContext || possibili;
          contextLength = Math.max(8_192, Math.min(tetto, possibili));
          /*
           * ⛔⛔ CON LA GPU IL BUDGET E' UN ALTRO: la cache finisce in
           * VRAM, non nella RAM di sistema, e su questa scheda sono 15,4
           * GB contro un modello da 15,7. Il calcolo qui sopra guarda la
           * RAM e dava 58.739 token: il caricamento moriva.
           *
           * MISURATO sulla RX 9070 XT: `-ngl 99 -c 8192` carica in 15
           * secondi e genera a 7,7 token/s su un 27B, in italiano
           * corretto. Lasciando decidere a llama.cpp (`common_fit_params`,
           * che si adatta alla memoria libera del dispositivo) il modello
           * parte ma il contesto scende a 4.096 — meno degli 8.314 che
           * l'apertura di una sessione agentica richiede, quindi la
           * sessione morirebbe al primo messaggio.
           * ⇒ Con la GPU si resta in una banda misurata e prudente.
           */
          if (gpuLayers > 0) contextLength = Math.max(8_192, Math.min(tetto, 16_384));
        }
      } catch {
        /* ⛔ Se non si riesce a misurare non si inventa un numero grande:
           si resta su un contesto piccolo e sicuro, che almeno parte. */
        contextLength = 8_192;
      }
      return contextLength;
    }
    /** Router mode: the start options today's `load(modelId)` gives a model with no window asked (remembered window first, then the band). */
    async function opzioniDiAvvio(modelId, modelPath) {
      const preferita = finestraCheCresce ? await finestraCheCresce.finestraPreferita(modelId).catch(() => null) : null;
      if (preferita) return { contextLength: preferita };
      const banda = await bandaDelCaricatore(modelPath);
      return gpuLayers > 0 ? { finestraDiRiserva: banda ?? 8_192 } : { contextLength: banda ?? 8_192 };
    }
    localRuntimeProbe = createLocalRuntimeProbe({
      runtime: llama,
      modelStore: localModelStore,
      /*
       * ⛔ 02/9 (sera) — la radice assoluta la mette QUI il chiamante, che
       * è l'unico a conoscerla: la sonda compone `cartella/file` dal
       * manifest e non sa dove viva `.local-models/`. Stessa radice usata
       * da `load` poche righe sopra — un solo posto da cambiare se un
       * giorno la cartella si sposta.
       */
      readHeader: (percorsoRelativo) => readGgufHeader(join(percorsoDatiDesktop('.local-models/'), percorsoRelativo)),
      measureMachine: () => misuraDelPcDeiModelli(),
    });
  }
  /*
   * ⛔ Nessun fail() se config.chiaveApi manca (vedi config.mjs): il server
   * parte comunque — avviare una sessione fallisce per-richiesta con
   * CONFIG_INVALID, dichiarato al chiamante, non un rifiuto all'avvio.
   */
  let workflowStore = null;
  if (config.workflowDataRoot) {
    try {
      workflowStore = await createWorkflowStore({
        workflowDataRoot: config.workflowDataRoot,
        workspaceRoots: config.cartelleProgetto.map(({ percorso }) => percorso),
        resultLimits: { maxItemBytes: 1_048_576, maxRunBytes: 67_108_864 },
      });
      // F3-41c (owner 25/09, «Da parte + rename»): i run nati a metà da un crollo non fermano più il registro — si DICONO, qui
      for (const voce of workflowStore.quarantinedRuns ?? []) {
        console.warn(`[workflow] run messo da parte all'avvio (${voce.code}): ${voce.scope} — niente è stato cancellato`);
      }
    } catch (error) {
      console.error('Workflow Store non disponibile:', error?.code ?? 'WORKFLOW_STORE_UNAVAILABLE');
    }
  }
  /* Owner 10/10/2026 («Sola lettura dall'altro archivio») — i Workflow delle sessioni condivise con un altro processo TALOS (il 4174
     e l'app installata): si leggono dal suo archivio, senza diventarne proprietari e senza scriverci. Mai il proprio, e mai se
     il proprio non c'è. */
  let workflowStoreAltro = null;
  if (workflowStore && config.workflowAltroArchivio) {
    try {
      const candidato = await apriArchivioInSolaLettura({ workflowDataRoot: config.workflowAltroArchivio,
        resultLimits: { maxItemBytes: 1_048_576, maxRunBytes: 67_108_864 } });
      if (candidato.root === workflowStore.root) { await candidato.close(); console.warn('[workflow] l\'altro archivio è questo stesso: ignorato'); }
      else workflowStoreAltro = candidato;
    } catch (error) {
      console.warn(`[workflow] altro archivio non leggibile (${error?.code ?? 'WORKFLOW_STORE_UNAVAILABLE'}): i suoi Workflow non si vedranno`);
    }
  }
  /* Il catalogo indica il modello; solo il minimo degli endpoint verificati
   * limita in modo conservativo una route OpenRouter dinamica. La prima lettura
   * resta sincrona e prudenziale mentre la verifica parte in background. */
  const compactionWindowSource = createCompactionWindowSource();
  /* 11/11/2026 (owner 13:50, v1465, punto 5; misura MISURE-RESA-DEL-MODELLO §4): quando `/endpoints` non risponde, o alla prima chiamata,
     la finestra non è più `null` (che valeva 200.000 anche su un modello da 163.840, e TALOS compattava solo dopo il rifiuto): prima la
     memoria scritta dalla persona, poi la rotta, poi il catalogo del modello, poi una prudente (`finestra-di-ripiego.mjs`). La fonte va
     al registro (`fonteFinestraFn`): la riga «memoria non nota» si mostra solo per la prudente. `impostazioniContesto` nasce più sotto:
     si legge alla chiamata, e prima che esista vale «nessuna scritta». */
  const finestreDaiCataloghi = creaFinestraDaiCataloghi({
    openrouter: () => modelCatalog.ottieni(),
    chatgpt: catalogoChatgpt && accessoChatgpt ? async () => (accessoChatgpt.stato()?.collegato === true ? catalogoChatgpt.elenca() : null) : null,
    diretto: (fornitore) => providerModelCatalog.ottieni(fornitore),
  });
  const sceltaDellaFinestra = creaSceltaDellaFinestra({ rotta: compactionWindowSource, cataloghi: finestreDaiCataloghi,
    scrittaFn: (modello) => impostazioniContesto?.finestraScrittaPer?.(modello) ?? null });
  /* `undefined` = la finestra la dice un motore locale (la sua, vera), non la scelta del cloud.
     18/10/2026: un modello del motore dell'app ha la finestra VERA della sua apertura (16-32k sul Pad, decisione dell'owner), spinta
     dall'app: compattare per una finestra da catalogo la sforerebbe. L1-c (20/10/2026): un modello del motore del PC ha la finestra VERA
     con cui è partito (16.384 per LFM2.5 da 128K sulla RX 9070 XT); motore spento: la finestra vista l'ultima volta, o una prudente
     (vedi `finestraDelMotoreLocale`). */
  /* F8 L2 (riga 42): LM Studio and Ollama say the window they run a model with, read at the address the chat uses
     (`finestra-motori-esterni.mjs`). Off until the live proof: `TALOS_FINESTRA_MOTORI_ESTERNI=1`. */
  const finestraMotoriEsterni = process.env.TALOS_FINESTRA_MOTORI_ESTERNI === '1' ? creaFinestraMotoriEsterni({
    baseUrlFn: (id) => { try { return providerStore.getRuntime(id)?.endpoint || REGISTRO_FORNITORI[id]?.baseUrl || null; } catch { return REGISTRO_FORNITORI[id]?.baseUrl ?? null; } },
    chiaveFn: (id) => providerStore?.getKey?.(id) ?? null, // round 2: LM Studio with «Require authentication» (a throw: read without a key)
  }) : null;
  const finestraDiUnMotoreLocale = (modello) => {
    const ospite = finestraDelModelloOspite(accessoLocaleOspite, modello);
    if (ospite !== undefined) return ospite;
    const esterna = finestraMotoriEsterni?.get(modello);
    if (esterna !== undefined) return esterna;
    return finestraDelMotoreLocale(() => supervisoreLocale?.status?.() ?? null, modello, { notaFn: (id) => supervisoreLocale?.finestraNota?.(id) });
  };
  /* Giro dopo i revisori (punto 2, mutanti A1/A2 vivi): il cablaggio sta in `creaFinestraDellOspite` e lo prova anche il server vero
     (`tests/soglia-giro-dopo-i-revisori-11-11.test.mjs`, SG2-03). */
  const finestraDellOspite = creaFinestraDellOspite({ scelta: sceltaDellaFinestra, finestraLocale: finestraDiUnMotoreLocale });
  const fonteDellaFinestra = finestraDellOspite.fonte;
  const finestraDallaRoute = finestraDellOspite.finestra;
  /* F3 (24/09): l'oggetto della rotta di spegnimento; gettone e funzione si riempiono dopo che `shutdown` esiste. */
  const spegnimentoPerLaApp = { gettone: null, spegniFn: null };
  /*
   * ⭐⭐⭐ PO-26 (owner 16/09 «PO-26 si», 24/09 «PO-26 intera, adesso») — Libreria e Ricerca di ogni progetto
   *   vivono nella cartella dati dell'app, `<dati>/.workspaces/<slug>-<impronta>/`, non più nel progetto. La
   *   prima volta che un progetto si tocca, ciò che le versioni precedenti avevano lasciato lì si sposta qui.
   *   Il rapporto di ogni migrazione che ha fatto qualcosa va nel terminale del server: chi, da dove, dove.
   */
  const cartellaDatiProgetto = creaCartellaDatiProgetto({
    radiceDati: percorsoDatiDesktop(`${CARTELLA_PROGETTI}/`),
    onMigrazione: (r) => {
      const conta = (k) => (Array.isArray(r[k]) ? r[k].length : 0);
      console.log(`[dati-progetto] ${r.progetto} → ${r.destinazione}: spostate ${conta('spostate')}, unite ${conta('unite')}, doppioni tolti ${conta('doppioni')}, conflitti ${conta('conflitti')}, saltate ${conta('saltate')}, errori ${conta('errori')}`);
      for (const c of r.conflitti ?? []) console.warn(`[dati-progetto] conflitto, resta nel progetto: ${join(r.progetto, c)}`);
      for (const e of r.errori ?? []) console.warn(`[dati-progetto] errore su ${e.percorso}: ${e.codice ?? ''} ${e.messaggio}`);
    },
  });
  const maxProcessOutputBytes = process.env.TALOS_PROCESS_OUTPUT_MAX_BYTES === undefined
    ? 67_108_864 : Number(process.env.TALOS_PROCESS_OUTPUT_MAX_BYTES);
  if (!Number.isSafeInteger(maxProcessOutputBytes) || maxProcessOutputBytes <= 0) throw new Error('TALOS_PROCESS_OUTPUT_MAX_BYTES must be a positive integer.');
  let processOutputStorePromise;
  const processOutputStoreFn = () => processOutputStorePromise ??= createProcessOutputStore({
    databasePath: percorsoDatiDesktop('.process-output/output.sqlite'), maxOutputBytes: maxProcessOutputBytes,
  });
  /* Le cartelle GLOBALI di Note, Attività e Memoria: calcolate UNA volta e date sia al registro (elenchi, attrezzi del modello)
     sia alle porte di scrittura della persona (createHttpApp, più sotto) — vedi il commento lì (08/10/2026). */
  const cartelleArchiviPersonali = Object.freeze({
    cartellaNote: percorsoDatiDesktop('.notes-store/'),
    cartellaAttivita: percorsoDatiDesktop('.tasks-store/'),
    cartellaMemoria: percorsoDatiDesktop('.memory-store/'),
  });
  /* C1 (owner 09/10/2026 sera, «Motore col metodo» di serie, «solo le nuove», interruttore in Impostazioni → Contesto): la scelta
     sta sul server accanto al database del contesto, si legge alla NASCITA di ogni conversazione e si timbra su di lei. Senza
     cartella delle sessioni non c'è archivio del contesto: il motore resta spento (la prova `TALOS_CONTEXT_TRIAL` resta com'era). */
  const impostazioniContesto = config.cartellaStore
    ? createImpostazioniContesto({ file: join(config.cartellaStore, 'context', 'impostazioni-contesto.json'), fonteOspite: accessoLocaleOspite.attivo,
      /* riga 31 (11/12/2026, Q2): una finestra di lavoro si sceglie solo dentro la finestra VERA (rotta, catalogo o la memoria scritta);
         se e ancora la prudente si legge il catalogo una volta, poi una finestra ignota rifiuta la scelta */
      finestraVeraFn: async (id) => {
        let scelta = sceltaDellaFinestra(id);
        if (scelta.fonte === 'prudente') { try { await finestreDaiCataloghi.rinfresca(id); } catch { /* resta prudente */ } scelta = sceltaDellaFinestra(id); }
        return scelta.fonte === 'prudente' ? null : scelta.finestra;
      } })
    : null;
  const motoreContestoAttivo = Boolean(config.contextTrial || impostazioniContesto);
  /* Decisioni 173, 189 e 196 (owner 04/11/2026): la fiducia delle cartelle, accanto alle sessioni. Mai sul telefono (contratto del 29/10,
     «CLI e telefono non cambiano»): lì il registro non riceve le due funzioni e la rotta risponde FOLDER_TRUST_UNAVAILABLE. */
  const fiduciaCartelle = config.cartellaStore && !accessoLocaleOspite.attivo
    ? creaFiduciaCartelle({ file: join(config.cartellaStore, 'fiducia', 'fiducia-cartelle.json'), suRovinato: () => registroNotifiche.scrivi(voceFiduciaRovinata()) })
    : null;
  /* Owner 27/10/2026 («Di serie nelle Impostazioni + per conversazione»): dove girano i comandi delle conversazioni NUOVE, accanto
     alla preferenza di WSL. Si legge alla nascita e si timbra sulla conversazione, come il motore del contesto. */
  const impostazioniComandi = createImpostazioniComandi({ file: percorsoDatiDesktop('.impostazioni-comandi.json') });
  /* decisione 140: «Blocchi vivi nelle risposte», per le conversazioni nuove; accesa di serie */
  const impostazioniChat = createImpostazioniChat({ file: percorsoDatiDesktop('.impostazioni-chat.json') });
  /* L'Assistente (decisione 1645 punto 2, 11/11/2026): il suo modello, di serie quello della chat */
  const impostazioniAssistente = createImpostazioniAssistente({ file: percorsoDatiDesktop('.impostazioni-assistente.json') });
  const impostazioniPcSveglio = createImpostazioniPcSveglio({ file: percorsoDatiDesktop('.impostazioni-pc-sveglio.json') }); // 01/11/2026
  /* 01/11/2026, «Memoria delle conversazioni»: il massimo dal disco libero dove stanno i modelli (soglia di 20 GB di Performance) */
  const impostazioniMemoriaConversazioni = createImpostazioniMemoriaConversazioni({ file: percorsoDatiDesktop('.impostazioni-memoria-conversazioni.json'),
    discoLibero: () => { const s = statfsSync(percorsoDatiDesktop('.')); return Number(s.bavail) * Number(s.bsize); } });
  /* 01/11/2026, «Memoria delle conversazioni»: a fine giro la scheda di un modello `local:` va su disco e torna quando la persona riprende
     quella conversazione (`foto-conversazioni.mjs`). Identità = modello + impronta del GGUF + impronta di come il processo tiene la scheda
     (binario, finestra, tipo di cache, livelli, speculativa: `firmaScheda` del supervisore) + finestra vera + motore. */
  const fotoConversazioni = await creaFotoConversazioni({
    cartella: percorsoDatiDesktop('.local-models/foto/'),
    migrazioneVerificata: firma => (process.env.TALOS_LOCAL_VERIFIED_GROWTH ?? '').split(',').includes(firma),
    motore: {
      stato: () => supervisoreLocale?.status?.() ?? null,
      slot: (azione, filename) => azioneSlot(supervisoreLocale, azione, filename), cedi: (segnale) => cediScheda(supervisoreLocale, segnale),
    },
    identita: async (modelId) => {
      const s = supervisoreLocale?.status?.();
      if (!s?.firmaScheda || s.modelId !== modelId) return null;
      const manifesto = (await localModelStore.list().catch(() => [])).find((m) => m?.id === modelId) ?? null;
      return identitaFoto({ modello: modelId, ggufSha256: manifesto?.sha256 ?? null, ggufBytes: manifesto?.bytes ?? null, build: s.firmaScheda,
        finestra: s.windowTokens ?? null, motore: s.motore?.variante ?? null });
    },
    tettoConversazioni: () => impostazioniMemoriaConversazioni.tettoAdesso(),
    discoLibero: () => { const s = statfsSync(percorsoDatiDesktop('.')); return Number(s.bavail) * Number(s.bsize); },
  });
  /* una riga nel registro del server per ciò che tocca il disco o la scheda (mai il contenuto, mai un percorso di file della persona) */
  const rigaFoto = (fase, sessione, e) => {
    if (!['rimessa', 'salvata', 'non-riuscita', 'identita-diversa', 'disco-pieno', 'non-entra'].includes(e?.esito)) return;
    console.log(`[snapshots] ${fase} ${e.esito}${e.ms != null ? ` in ${Math.round(e.ms)} ms` : ''}${e.bytes ? `, ${(e.bytes / 1e6).toFixed(1)} MB` : ''}${e.attesaMs ? `, waited ${e.attesaMs} ms` : ''} (${String(sessione).slice(0, 8)})`);
  };
  destinazioneModelloDeps.primaDellaRichiestaLocale = async (sessione, { modello, signal, corpo } = {}) => {
    await finestraCheCresce?.attendi({ signal });
    const e = await fotoConversazioni.primaDelGiro(sessione, { modello, richiesta: corpo, segnale: signal });
    rigaFoto('restore', sessione, e);
    return e;
  };
  const fotoConversazioniDelRegistro = {
    dopoIlGiro: async (sessione, o) => { const e = await fotoConversazioni.dopoIlGiro(sessione, o); rigaFoto('save', sessione, e); return e; },
    dimentica: (sessione) => fotoConversazioni.dimentica(sessione), // revisione 1/11, nota 3: una conversazione cancellata porta via la sua foto
  };
  /* dentro l'app installata il guscio ci ha dato il canale IPC: è lì, e solo lì, che il PC può essere tenuto sveglio */
  const nellAppInstallata = () => typeof process.send === 'function' && process.connected === true;
  const preferenzeModelli = createPreferenzeModelli({ file: percorsoDatiDesktop('.preferenze-modelli.json') });
  /* L1 1.3: la scelta per la finestra piena senza motore (nessun binario) — una sola, usata dalle Impostazioni e dalle impostazioni dalla chat */
  const sceltaFinestraPienaSenzaMotore = creaSceltaFinestraPiena({ cartella: percorsoDatiDesktop('.local-models/') });
  /*
   * ⭐ Fase 8 «Impostazioni dalla chat» (owner 01/11/2026, D1-D8): il catalogo unico e `app_settings`. Le fonti sono gli STESSI magazzini
   *   delle rotte delle Impostazioni (stesse convalide, stesse code); la copia delle preferenze della finestra sta nella cartella dei dati
   *   (§3.5, strada A), con le ricevute dell'Annulla. Il registro e la finestra che cresce nascono dopo: si leggono pigri.
   * ⛔ Mai col server dell'app del telefono (`accessoLocaleOspite.attivo`): il telefono vuole lo stesso attrezzo col SUO catalogo, al via
   *   dell'owner (Mobile, 01/11) — finché non c'è, lì l'attrezzo non esiste.
   */
  const impostazioniApp = accessoLocaleOspite.attivo ? null : creaServizioImpostazioni({
    fonti: creaFontiDelServer({
      impostazioniContesto, impostazioniComandi, preferenzeWslStore, searchSourceStore, impostazioniChat, fiduciaCartelle,
      impostazioneComputerUse, // decisione 310: `tools.computerUse`, gruppo sicurezza ⇒ la carta c'è sempre
      impostazioneCodeMode, // CodeMode (decisione 265): `tools.codeMode`, dietro la carta fuori dall'Accesso pieno
      impostazioneSeguiti, // riga 238 (0.2.7): `chat.followUps`, dietro la carta fuori dall'Accesso pieno
      impostazioneMessaggi, // riga 316: `chat.messageDuringRun`, dietro la carta fuori dall'Accesso pieno
      catalogoPubblico, // 0.2.2: `models.publicCatalog`, gruppo sicurezza ⇒ il modello non lo riaccende da solo
      finestraPienaFn: () => finestraCheCresce ?? sceltaFinestraPienaSenzaMotore,
      registroFn: () => sessionRegistry,
    }),
    copiaFinestra: creaCopiaFinestra({ file: percorsoDatiDesktop('.preferenze-finestra.json') }),
    fileRicevute: percorsoDatiDesktop('.impostazioni-ricevute.json'),
    /* D4: il prezzo prima → dopo sulla carta, dal catalogo dei modelli (dollari per token → per milione); sconosciuto ⇒ «price unknown» */
    /* REV8-06: anche un prezzo d'uscita assente o negativo ⇒ sconosciuto, mai «$0.00» (`prezzo-del-modello.mjs`, con le sue prove) */
    prezzoDelModelloFn,
    /* Fase 8, cura 3 (D6): un cambio del modello diventa la voce `impostazioni` del registro delle notifiche del PC. Il servizio la chiama
       dopo l'esito, al giro dopo del ciclo; scrittori e registro nascono più sotto, quindi si leggono qui solo al momento della chiamata. */
    osservaCambioFn: (ricevuta) => {
      let nome = '';
      try { nome = sessionRegistry.impostazioniCorrenti(ricevuta?.sessionId)?.nome ?? ''; } catch { nome = ''; }
      scrittoriNotifiche.impostazioni(ricevuta, { nome });
    },
    /* Giro 2 delle cure, voce 1 (02/11/2026): il modello viene informato di un cambio della persona, col suo prossimo messaggio. Il registro
       nasce più sotto: si legge al momento della chiamata, come qui sopra. */
    annotaPerIlModelloFn: (sessionId, testo) => sessionRegistry.annotaCambioDellaPersona(sessionId, testo),
  });
  /* 18/10/2026 — il controllo remoto nasce DOPO il gestore HTTP (chiama le stesse rotte in processo) e dopo il legame alla porta:
     il gestore e il registro (R5.12, gli attrezzi dei telefoni) lo raggiungono attraverso una funzione, e fino ad allora le sue
     rotte rispondono «non disponibile». Dichiarato QUI, prima del registro, perché la sua funzione non cada nella zona morta. */
  let remoto = null;
  /* R5.11: l'archivio ombra di «Annulla le modifiche ai file». 19/10/2026: git si misura SUBITO, così dove manca (il telefono)
     l'attrezzo del modello non si offre nemmeno al primo giro (`gitPresente`, session-registry). */
  const puntiDiRipristino = creaPuntiDiRipristino({
    cartellaDelloStore: async (progetto) => join(await cartellaDatiProgetto(progetto), '.file-checkpoints'),
    avvisa: (x) => console.warn(`[punti-di-ripristino] ${x.tipo}: ${x.motivo ?? ''}${x.dettaglio ? ` — ${x.dettaglio}` : ''}`),
  });
  void puntiDiRipristino.misuraGit(process.cwd()).catch(() => {});
  const scrittoriNotifiche = creaScrittoriNotifiche({ registro: registroNotifiche,
    segnala: (e) => { console.error(`[notifiche] write failed: ${e instanceof Error ? e.message : e}`); } });
  const pc = computerUse.collegaEsperienza?.({ esp, vede: vedeImmaginiFn, barra: verificaBarra,
    locale: async id => {
      const via = /^(ollama|lmstudio):/u.exec(id)?.[1];
      if (!via) return false;
      const endpoint = providerStore.getRuntime(via)?.endpoint || REGISTRO_FORNITORI[via].baseUrl;
      if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(endpoint).hostname)) return false;
      const info = await localRuntimes[via].inspect(id.slice(via.length + 1));
      return modelloSulPc(endpoint, info);
    },
    modello: id => modelloDiSessionePerRete(sessionRegistry.leggiSessioneContesto(id)),
    pendente: id => sessionRegistry.domandaInAttesa(id),
    accoda: (id, testo) => sessionRegistry.accodaMessaggio(id, testo, []),
    ferma: id => sessionRegistry.ferma(id),
    rispondi: (...args) => sessionRegistry.rispondiDomanda(...args),
  });
  const sessionRegistry = resumeDiagnostics.wrapRegistry(createSessionRegistry(resumeDiagnostics.registryOptions({
    agenteDesktop,
    processOutputStoreFn,
    /* 189: le due insieme (la fiducia e le istruzioni del progetto), solo sul PC; null = mai chiesta, vale fidata (R2-F2) */
    ...opzioniFiduciaPerIlRegistro(fiduciaCartelle, { telefono: accessoLocaleOspite.attivo }),
    /* contratto «notifiche» (31/10/2026): permessi, domande e fine dei giri diventano voci del registro, dagli eventi della sessione */
    /* VELOCITA V1.2 (riga 309): una sessione eliminata esce anche dalla memoria del preriscaldo; le notifiche restano com erano */
    osservatoreNotifiche: Object.assign(Object.create(scrittoriNotifiche), {
      eliminata(sessionId) { try { preriscaldoCache.dimentica(sessionId); } catch { /* mai un errore qui */ } return scrittoriNotifiche.eliminata?.(sessionId); },
    }),
    custodeFileComputerUse, // decisione 374: i due file del computer use controllati prima e dopo ogni comando
    ...(presenzaDaApp ? { personaPresenteFn: () => presenzaDaApp.presente() } : {}), // R-34 parte 2: la presenza dal telefono
    /* Decisione 44 (03/11), condizione del Mobile: sul telefono (l'app che ospita r4 spinge la presenza) la promozione del testo resta accesa finché
       il Codice locale non è provato sul Pad con Spark e Gemma; poi si toglie questa riga. Sul PC è spenta di serie. */
    ...(presenzaDaApp ? { promuoviDalTesto: true } : {}),
    guardaImmagineFn, vedeImmaginiFn, // owner 27/10/2026, view_image
    /* 0.2.4, blocco 6, giro 2 (giudice v2220, forma B): le chiavi salvate, dalla MEMORIA del deposito (caricato una volta all'avvio,
       `loadFromKeyring` sopra): una foto del web che porta una di loro non si scarica. Mai il portachiavi a ogni scaricamento. */
    segretiConosciutiFn: () => providerStore.segretiInMemoria(),
    motoreInCaricamentoFn, // 01/11/2026: la carta dell'arresto durante un'apertura
    prezzoDelModelloFn, // decisioni 57 e 144: dollari sulla carta della ricerca e nella chat a lato
    fotoConversazioni: fotoConversazioniDelRegistro, // 01/11/2026: «Memoria delle conversazioni», la scheda su disco a fine giro
    /* 04/11/2026 (decisione 129, passo 5): i due ospiti del computer use, decisi SOLO dall'interruttore (spento: nessuno); il registro li
       lega alla conversazione principale con qualcuno davanti */
    ...computerUse.perNucleo,
    ...evoluzione.perNucleo, // EV-1, lotto E: la carta «Attiva» ridotta per chi non è la finestra del PC; spenta ⇒ niente
    /* owner 27/10/2026, local_page: registro e browser vivo nascono più sotto, per questo passano come funzioni */
    /* Mobile 29/10/2026: solo dove c'è un Chromium da pilotare (sul telefono no, e l'attrezzo non si offre) */
    apriPaginaLocaleFn: apriPaginaLocaleSeCeIlBrowser({ registroFn: () => sessionRegistry, browserVivoFn: () => browserVivo, chatImageStore }),
    /* Decisione 201 (04/11/2026): dove c'è il Browser (il PC: Edge c'è di serie), deciso all'avvio del server e mai dopo — la riga del
       catalogo nasce con la conversazione e non entra né esce col pannello (condizione 1 di Performance). Sul telefono no (forma, §6). */
    leggiPaginaBrowserFn: chrome ? chrome.pagina(leggiPaginaDesktop) : leggiPaginaDesktop,
    remotoFn: () => remoto, // R5.12 (owner 18/10/2026): elenca, apre il QR, revoca — dalla chat
    /* «Segnala un problema» (owner 29/10/2026, due porte): la bozza dalla chat (`report_problem`). Solo dove chi ospita il server lo
       ACCENDE (`TALOS_SEGNALAZIONE_PROBLEMA=on`: il guscio desktop e lo script del 4174; revisione D, F4) e mai col server dell'app del
       telefono (`TALOS_LOCALE_OSPITE_DIR`) — contratto del 29/10, «CLI e telefono non cambiano». */
    segnalazione: segnalazioneAccesaDallAmbiente(process.env),
    /* Centro assistenza (owner 01/11/2026): la copia della guida accanto al server (`aiuto/index.json`, la mette la release); senza,
       `talos_help` non si offre. La versione come per «Segnala un problema»: dal guscio, o da `desktop/package.json` da sorgente. */
    aiutoTalos: aiutoDelServer(process.env, {
      cartellaPredefinita: fileURLToPath(new URL('./aiuto/', import.meta.url)),
      versioneDesktopFn: () => {
        if (process.env.TALOS_DESKTOP_VERSION?.trim()) return process.env.TALOS_DESKTOP_VERSION.trim();
        try { return JSON.parse(readFileSync(new URL('./desktop/package.json', import.meta.url), 'utf8')).version ?? null; }
        catch { return null; }
      },
    }),
    impostazioniApp, // Fase 8 (01/11/2026): `app_settings`, solo alla conversazione principale con qualcuno davanti
    repositoryFn: () => servizioGit, // C-3 (owner 21/10/2026): lo stato del repository per il confutatore del /goal
    cartellaDatiProgettoFn: cartellaDatiProgetto,
    /* R5.11 (owner 18/10/2026, «Come Hermes, PC e telefono»): «Annulla le modifiche ai file». L'archivio git ombra di ogni progetto
       sta nella sua cartella dati (PO-26), mai nel progetto; un guasto non ferma mai un giro (`src/punti-di-ripristino.mjs`). */
    puntiDiRipristino,
    finestraTokenFn: finestraDallaRoute,
    fonteFinestraFn: fonteDellaFinestra, // 11/11/2026: 'prudente' ⇒ la politica dice `windowUnknown: true` e la scheda Contesto la riga «memoria non nota»; `sopraIlCatalogo` ⇒ `windowWrittenAboveCatalog`
    catalogoBlocchi: catalogoBlocchiDaAmbiente(process.env, { telefono: accessoLocaleOspite.attivo }), // FE-003, decisione 139; mai sul telefono (Z-3.1)
    listaPassi: listaPassiDelServer(process.env, { telefono: accessoLocaleOspite.attivo }), // FE-008, decisione 143
    passiSenzaPersona: passiSenzaPersonaPerProva(process.env), // SOLO per le prove
    // owner 27/10/2026: i server locali di npm run dev nella scheda Browser — le porte in ascolto dei comandi della conversazione
    lettorePorteServerLocali: creaLettorePorte({ spawnFn: spawnServerLocali }),
    // owner 27/10/2026: il ragionamento al cambio di modello, «Codex, ma mai più caro», col catalogo vero
    reasoningAlCambioDiModelloFn: async (reasoning, modello) => reasoningAlCambioDiModello(reasoning, await readModelCapabilities(modello)),
    fasciaVeloceDelModelloFn: creaFasciaVeloceDelModello({ catalogo: catalogoChatgpt }),
    /* L1 1.3, revisione blocco 4 (A-3, A-4; owner A1-1 26/10/2026): alla soglia del riassunto la finestra del modello locale di questo PC
       si allarga invece di riassumere. Solo `local:` del supervisore (`finestraCheCresce` esiste solo col motore configurato: sul
       telefono, dove `local:` è il motore dell'app, non c'è); si legge alla chiamata, quando il supervisore è già nato. */
    finestraLocaleFn: (modelloPerRete) => {
      if (!finestraCheCresce || typeof modelloPerRete !== 'string' || !modelloPerRete.startsWith('local:')) return null;
      const modelId = modelloPerRete.slice('local:'.length);
      return {
        puoCrescere: ({ senzaPersona = false } = {}) => finestraCheCresce.puoCrescere(modelId, { senzaPersona }),
        cresci: ({ servono, senzaPersona = false }) => finestraCheCresce.allarga({ modelId, servono, proattiva: true, senzaPersona }),
        /* revisione blocco 5 (A-2): la finestra del motore ADESSO, se è pronto con questo modello — vince su un rifiuto ricordato più piccolo */
        viva: () => {
          const ora = supervisoreLocale?.status?.();
          return ora?.state === 'ready' && ora.modelId === modelId && Number.isSafeInteger(ora.windowTokens) ? ora.windowTokens : null;
        },
      };
    },
    /* 21/10/2026: il limite d'uscita del modello per il tetto del riassunto (solo le route OpenRouter lo dichiarano negli endpoint) */
    limiteUscitaFn: (modello) => compactionWindowSource.getUscita(typeof modello === 'string' && modello.startsWith('openrouter:') ? modello.slice('openrouter:'.length) : modello),
    /* riga 31 (11/12/2026, Q1-Q2): la finestra di lavoro scelta dalla persona per un modello; `null` = Automatica, la finestra vera intera; v3578: o l Automatica ridotta del modello (`finestraAutomaticaPer`, ~400k per deepseek-v4-pro non misurato) */
    finestraDiLavoroFn: (modello) => impostazioniContesto?.finestraDiLavoroDelGiro?.(modello) ?? null,
    finestraDiLavoroSceltaFn: (modello) => impostazioniContesto?.finestraDiLavoroPer?.(modello) ?? null, // 0.2.10: solo la scelta della persona, per dirlo in pagina
    /* owner 14/10/2026 (anche per il desktop, confermato in sessione): una domanda SCADUTA non ferma il giro; il modello riceve
       «nessuna risposta» e prosegue col suo giudizio, come Codex, Hermes e zcode (l'interruttore è della CLI, `110714a01`). */
    domandaScadutaFerma: false,
    /* C5 attrezzi differiti (owner 18/10/2026, «Acceso nella 0.1.33», dopo l'A/B del banco C5): sul desktop il ponte è ACCESO di
       serie — prima chiamata −50% sul codice (56/60 = 56/60) e −49% sulle sezioni (27/30 = 27/30), circa due giri in più sulle
       sezioni. Il registro resta spento di serie per chi lo importa (la CLI decide da sé). `TALOS_ATTREZZI_DIFFERITI=0` lo spegne. */
    attrezziDifferiti: process.env.TALOS_ATTREZZI_DIFFERITI !== '0',
    /* Ricerca a due porte (owner 21-22/10/2026: «research_start di nuovo davanti»; forma del 01/11 con l'OK di Mobile, CLI e Performance):
       sul PC `research_start` resta davanti anche col ponte acceso, +267 token a richiesta misurati col contatore del ponte. Solo qui:
       il registro la tiene spenta per chi lo importa (la CLI decide con l'owner). */
    ricercaDavanti: true,
    /* Lavoro 11 (29/11/2026, PC 0.2.6): strumenti usati da soli (P0-P5, `src/kernel/strumenti-da-soli.mjs`), acceso di serie sul PC.
       `TALOS_STRUMENTI_DA_SOLI=0` lo spegne: la richiesta al modello torna byte per byte quella della 0.2.5. */
    strumentiDaSoli: process.env.TALOS_STRUMENTI_DA_SOLI !== '0',
    ...(impostazioniContesto ? { motoreContestoPerNuoveFn: () => impostazioniContesto.motorePerUnaConversazioneNuova() } : {}),
    /* C6 (28/10/2026): il modello dei riassunti scelto dalla persona in Impostazioni → Memoria e contesto (salvato da ef7a6903f) arriva
       al registro (compattazione semplice, fine giro e dentro il giro); la strada del motore lo riceve da `modelloDelRiassuntoFn` più sotto */
    ...(impostazioniContesto ? { sceltaDelRiassuntoFn: () => impostazioniContesto.riassuntoPerUnGiro() } : {}),
    modelloAssistenteFn: () => impostazioniAssistente.modelloPerUnaDomanda(), // l'Assistente (decisione 1645 punto 2): null = il modello della chat
    doveComandiPerNuoveFn: () => impostazioniComandi.dovePerUnaConversazioneNuova(), // owner 27/10: Impostazioni → Strumenti
    codeModeAccesoFn: () => impostazioneCodeMode.acceso(), // CodeMode (decisione 265): spenta di serie, letta a ogni giro
    messageDuringRunFn: () => impostazioneMessaggi.valore(), // riga 316: letta a ogni sguardo alla coda
    seguitiAccesiFn: () => impostazioneSeguiti.acceso(), // riga 238 (0.2.7): le proposte di seguito, spente di serie, lette a ogni fine giro
    limitiDelPianoFn: () => usoChatgpt.limiti(), // riga 238: col piano ChatGPT a limite finito il giro va a crediti, niente seguiti
    /* decisione 140: letta UNA volta alla nascita (Performance); una conversazione nata dal telefono resta senza fino a UI-137 (Mobile) */
    blocchiViviPerNuoveFn: blocchiViviAllaNascita(() => impostazioniChat.blocchiViviPerUnaConversazioneNuova()),
    contextHooksFn: motoreContestoAttivo ? input => contextRuntime?.service.createKernelHooks(input) : undefined,
    // C1 review Y1: lo stesso criterio di `politicaAbilitazione`/`enabledSessionIds` qui sotto, ma sincrono, PRIMA dei ganci
    giroUsaIlMotoreFn: giroUsaIlMotore({ trialSessionIds: config.contextTrial?.sessionIds ?? null }),
    contextCompactFn: motoreContestoAttivo ? input => contextRuntime?.service.compact(input) : undefined,
    /* F3-11c (24/09 notte), decisione owner 42: un passo della bozza può chiedere un altro modello solo fra i disponibili
       (il catalogo che serve `/api/v1/models`); se il catalogo non risponde, l'elenco resta ignoto e il compilatore lo dice. */
    workflowPlanProposeFn: workflowStore ? input => proposeWorkflowFromTool(workflowStore, input, {
      availableModelIdsFn: (opzioni) => modelliUtilizzabili.elenco(opzioni), // R-02: lo stesso catalogo unico della delega
    }) : null,
    /* ⭐ C3b (owner 09/10/2026 sera): con la Coordinazione accesa il Workflow proposto parte da solo — approva e avvia con la stessa
       porta della persona, poi sveglia lo scheduler. Il runtime si legge all'uso (nasce sotto, come `workflowPerIlModelloFn`). */
    /* G1 flows L2 d3 (17/12/2026): the program host of workflow_run, on the same store; the price of one child from the model
       catalog (30k tokens in, 5k out, a rough per-agent estimate for the card); unknown price ⇒ the kernel default.
       Cure C1 (judge re-read L2, ALTO 1): OFF by default, like the other unfinished features (`TALOS_PRESENZA_DA_APP`,
       `TALOS_FINESTRA_MOTORI_ESTERNI`): without TALOS_FLUSSI_DEL_PROGRAMMA=1 no session gets onFlussoFn, so the kernel offers
       neither workflow_run nor workflow_guide (Codex features/src/lib.rs:1224 `default_enabled: false`). */
    flussiDelProgramma: workflowStore && flussiDelProgrammaAcceso ? { workflowDataRoot: config.workflowDataRoot, store: workflowStore,
      stimaPerAgenteUsdFn: async (modello) => {
        const prezzo = await prezzoDelModelloFn(modello);
        return prezzo && Number.isFinite(prezzo.in) && Number.isFinite(prezzo.out) ? (prezzo.in * 30_000 + prezzo.out * 5_000) / 1_000_000 : null;
      } } : null,
    workflowAvvioDaSoloFn: workflowStore ? creaAvvioDaSolo({ store: workflowStore, runtimeFn: () => workflowRuntime,
      sessionExistsFn: (id) => Boolean(sessionRegistry?.leggiSessioneContesto?.(id)) }) : null,
    /*
     * ⛔⛔ F-012 (piano 0.1.19 §1.5, 28/09) — il canale dei TRE attrezzi dei run (`workflow_status`/
     * `workflow_output`/`workflow_control`), l'unico pezzo che il modello mancava. La fabbrica è
     * in `src/workflow/per-il-modello.mjs` e riusa le funzioni GIÀ esistenti (read-model, CAS,
     * `requestRunControl` + `scheduler.sveglia`): nessuna logica di dominio nuova, solo esposizione.
     * `runtimeFn` è RITARDATO di proposito: l'orchestratore nasce sotto (adattatore dei passi →
     * registro) e la chiusura lo legge quando il modello chiama, non quando il registro si costruisce.
     */
    workflowPerIlModelloFn: workflowStore ? creaOnWorkflowFn({ store: workflowStore, runtimeFn: () => workflowRuntime }) : null,
    avviaSessioneFn: (input) => avviaSessione({
      ...input,
      talosLavoraFn: (runtimeInput) => ownerRuntime.talosLavora(runtimeInput),
    }),
    modello: config.modello,
    /* ⛔ C2-Q (owner 07/10/2026 sera, contratto C2 §5): il desktop sa mostrare la domanda di una figlia alla persona (la carta nel
       padre), quindi la accende. CLI e mobile decidono da sé; il loro predefinito resta `false`. */
    domandeDeiFigli: true,
    /* ⛔ owner 14/10/2026 notte («Se lo chiedi tu, vale», decisione presa con la sessione CLI): un file che la persona, nel SUO
       messaggio di quel giro, chiede di leggere e seguire diventa la sua richiesta — stessi permessi, stessa modalità, mai un file
       nominato da un altro file, l'uscita di un attrezzo, il risultato di una figlia o un messaggio di TALOS (confine-dati.mjs).
       Il desktop la accende come la CLI 0.6.5. ⛔ Una sessione salvata prima tiene la frase di prima (la riconosce dal segno) */
    fileAdottatiDallaPersona: true,
    /* ⛔⛔ C2b «Coordinazione» (owner 08/10/2026 sera): il desktop la accende — spenta di serie per ogni sessione, carta prima di
       avviare un agente, tetto di 20 avvii da soli per albero. Il modello chiesto per una figlia si sceglie fra lo stesso catalogo
       che i passi di Workflow usano già (F3-11c, decisione owner 42, `workflowPlanProposeFn` qui sotto). CLI e mobile no. */
    coordinazione: true,
    /* ⛔ R-02 (12/10/2026, owner «un catalogo unico»): prima qui c'era il SOLO catalogo di OpenRouter, e una sessione sul piano
       ChatGPT (o su un fornitore diretto, o sul motore locale) non poteva nominare il proprio modello per una figlia. */
    modelliDisponibiliFn: (opzioni) => modelliUtilizzabili.elenco(opzioni),
    /* G1 A1-nucleo (13/12/2026, decisione owner 2348): il modello sceglie l'agente della delega fra TALOS, i locali e i cloud
       accesi; l'interruttore dell'amministratore (TALOS_HARNESS_UI_CATALOGO_PUBBLICO=off o TALOS_OFFLINE) toglie ogni cloud */
    /* G1 A2b (13/12/2026): the person's agent profiles live in `~/.talos/agents/*.md`, like Claude Code `~/.claude/agents` and pi
       `~/.pi/agent/agents` (`packages/coding-agent/examples/extensions/subagent/agents.ts:10-18`); read at each delegation */
    agentiDelega: { cloudSpento: config.catalogoPubblicoSpento === true, cartellaProfili: join(homedir(), '.talos', 'agents') },
    /*
     * ⛔ (16/09/2026, review — portato dal main pubblico il 18/09) — la riserva `config.chiaveApi` è la OPENROUTER_API_KEY
     *   dell'AMBIENTE: nello scope desktop NON deve raggiungere le sessioni nemmeno come riserva. Con lo scope desktop la UI
     *   dice «non collegata», e una chiave che lavora e fattura senza dirlo è peggio di una che manca: le sessioni prendono
     *   SOLO dal portachiavi dell'app (`-desktop`). Vale anche per `prontoFn`, qui sotto: stessa riserva, stessa regola.
     */
    chiave: ignoraSemiAmbiente ? undefined : config.chiaveApi,
    chiaveFn: ignoraSemiAmbiente
      ? () => providerStore.getKey('openrouter')
      : () => providerStore.getKey('openrouter') ?? config.chiaveApi,
    /*
     * ⛔⛔⛔ CLI-REQ-05, punto 1 (17/09/2026) — CHI RISPONDE A «QUESTO MODELLO SI PUÒ USARE».
     *
     * Il registro non conosce i fornitori: conosceva solo `chiaveFn`, che è la chiave di
     * OpenRouter, e rifiutava QUALUNQUE sessione non locale senza di essa — anche una sessione
     * DeepSeek con la chiave DeepSeek già salvata, con un messaggio che nomina
     * `OPENROUTER_API_KEY`, una variabile che quella persona non ha mai impostato.
     * ⇒ La domanda la risponde l'host, che ha il portachiavi, e la risposta parla del fornitore
     *   DEL MODELLO col suo nome umano. Sincrona: non serve rete, e `avviaESegui` non è `async`.
     * ⛔ Un fornitore che non richiede credenziale (`chiaveObbligatoria: false`) è pronto per
     *   costruzione: non gli si chiede una chiave che non esiste.
     */
    /* ⛔ 17/09, dopo la fusione: la regola vive in `src/sessione-pronta.mjs`, dove ha le sue prove. Qui dentro era una
       chiusura che nessuno poteva chiamare, e per i fornitori diversi da OpenRouter contava come «pronta» anche una chiave
       in PANCHINA (`hasKey` invece di `getKey`): la sessione partiva e il giro moriva senza una chiave utilizzabile. */
    prontoFn: creaProntoFn({ providerStore, chiaveApi: ignoraSemiAmbiente ? null : config.chiaveApi }),
    obiettiviNellaChat: config.obiettiviNellaChat === true, // /goal: la seconda porta dell'obiettivo, solo dove c'è la sua superficie
    compattazioneIstantanea: config.compattazioneIstantanea === true, // 15/10/2026: il riassunto pronto prima della soglia
    riassuntoSicuroPerCache: config.riassuntoSicuroPerCache === true, // 28/10/2026, cache punto 4: spento di serie
    /*
     * ⛔⛔⛔ CLI-REQ-05, punto 2 e 3 — LA STESSA DESTINAZIONE CHE USA UN GIRO NORMALE.
     * Senza questa, la compattazione e il giudice della ricerca partivano con una `fetch` nuda, e
     * il kernel spedisce a un indirizzo FISSO di OpenRouter: la conversazione intera di una
     * sessione DeepSeek se ne andava lì. `destinazioneModelloDeps` è la stessa che sceglie
     * fornitore, indirizzo e chiave per ogni turno — una fonte sola, non una seconda copia.
     */
    /* revisione blocco 6 (A-R5): riassunti, /compact e giudice sono chiamate di servizio — sul rifiuto del motore locale non lo riaprono e
       non chiedono una carta che nessuno vede (la crescita la decide il giro, nel registro e nel kernel) */
    fetchModelloFn: () => creaFetchMultiProvider(fetch, { dipendenze: destinazioneModelloDeps, senzaPersona: true }),
    /* spesa di servizio (owner 30/10/2026): i riassunti di fine giro e del /compact entrano nel giornale come `consumo-di-servizio` */
    consumoDiServizioDurevole: true,
    cartelleProgetto: config.cartelleProgetto,
    taskCatalogProvider,
    ricercaWeb: config.ricercaWeb, // seme dell'ambiente: resta per compatibilità, ma è ricercaWebFn a valere a ogni giro
    ricercaWebFn,
    preferenzeWslFn: () => preferenzeWslStore.leggi(), // F009: letta a ogni comando, come ricercaWebFn
    archivioAllegati, // decisioni 43 e 47
    /* owner 27/10/2026: le cartelle bloccate per un dispositivo, lette dallo STESSO file che scrive il coordinatore del remoto
       (`cartelle-dispositivi.mjs`: accanto a `consensi.json`) — contratto CONTRATTO-CARTELLE-BLOCCATE-2026-10-27, giro 2 */
    bloccateDelDispositivoFn: creaLettoreBloccate({ fileBloccate: percorsoDatiDesktop('remoto/cartelle-bloccate.json'), ...(archiviRemoto ? { fs: archiviRemoto.fs } : {}) }),
    casaLinux: casaLinux.pronta ? { node: casaLinux.node, rg: casaLinux.rg } : null, // Fase B: la casa Linux di ogni sessione
    // ⭐⭐⭐ 29/8 — FASE D, firma Ed25519 delle ricevute. Stesso principio di
    // ricercaWeb: undefined quando non configurata (vedi config.mjs), le
    // ricevute restano non firmate — comportamento di sempre.
    firma: config.firmaRicevute,
    // ⭐⭐⭐ 29/8 — FASE H, generate_image. A differenza di ricercaWeb: SEMPRE
    // definita (config.mjs, parseImmagine — un default reale, mai undefined).
    immagine: config.immagine,
    /* L-1 del kit (owner 29/10/2026 sera): le immagini vanno all'indirizzo di OpenRouter scelto, come la chat; letto a ogni immagine */
    baseImmaginiFn: () => baseImmaginiOpenRouter(providerStore.getRuntime('openrouter')),
    persistGeneratedImageFn: generatedImageStore.persistGeneratedImage,
    removeGeneratedImageFn: generatedImageStore.removeGeneratedImage,
    localRuntimes,
    resolveWorkspaceLaunchFn: workspaceLaunchStore.resolve,
    consumeWorkspaceLaunchFn: workspaceLaunchStore.consume,
    /*
     * ⭐⭐⭐ FASE L (30/8) — l'UNICO punto che passa un valore vero (vedi
     * la doc in session-registry.mjs sul perché nessun default lì
     * dentro): `.sessions-store/` accanto a questo file, gitignorata
     * come `.automations/`/`.hooks-trust/` — dati locali generati a
     * runtime, non tracciati.
     */
    /*
     * ⭐ 02/9 — il valore ora viene da `config` invece che essere cablato
     * qui: `TALOS_HARNESS_UI_SESSIONS_DIR` lo sposta, e senza quella
     * variabile resta ESATTAMENTE questa cartella (il default vive in
     * `parseCartellaStore`, calcolato sullo stesso `import.meta.url` di
     * questo file). Serve a dare ai test un'istanza isolata invece di
     * girare sulle sessioni vere dell'owner — vedi il commento lì per la
     * ricerca sui tre concorrenti che fanno la stessa cosa.
     */
    cartellaStore: config.cartellaStore,
    localiInsiemeFn: localiInsieme,
    /*
     * ⭐ 10/10/2026 — l'affitto fra processi sull'archivio (owner 09/10: «Affitto come Hermes»): il 4174 e l'app installata usano lo
     *   stesso `%APPDATA%\TALOS\sessions`. L'etichetta è ciò che l'ALTRO processo dirà alla persona («aperta in …»).
     */
    affittoFraProcessi: config.cartellaStore
      ? { etichetta: process.env.TALOS_DESKTOP_DATA_DIR ? 'the TALOS desktop app' : `the TALOS server on port ${config.port}` }
      : null,
    // R-02: nel prodotto installato i negozi vivono nella cartella dati del guscio (TALOS_DESKTOP_DATA_DIR); da sorgente restano accanto a server.mjs, come i default del registro.
    cartellaTrustHook: percorsoDatiDesktop('.hooks-trust/'),
    cartellaTrustMcp: percorsoDatiDesktop('.mcp-trust/'),
    cartellaTrustPlugin: percorsoDatiDesktop('.plugin-trust/'),
    // Riga 117 L2: le impronte fidate delle skill del progetto, accanto alle altre fiducie.
    cartellaTrustSkill: percorsoDatiDesktop('.skill-trust/'),
    ...cartelleArchiviPersonali,
    cartellaForge: percorsoDatiDesktop('.tool-forge-store/'),
    /*
     * ⭐⭐⭐ O-01 (04/9) — il Capability hub («+» del composer) elenca gli
     * attrezzi VERI chiedendoli al kernel, invece dei sette scritti a mano nel
     * template (il kernel ne offre 43). Stesso principio di `chiaveFn`: una
     * funzione, non un valore — il kernel si carica pigramente e una sola
     * volta, e un'installazione senza kernel dice «non osservato» invece di
     * elencare zero attrezzi.
     */
    attrezziKernelFn: () => ownerRuntime.attrezziKernel(),
  })));
  /*
   * ⭐⭐⭐ FASE L (30/8) — ricostruisce le sessioni persistite PRIMA di
   * accettare richieste: un riavvio del server (non solo un F5 del
   * browser) non deve più mostrare un elenco vuoto. Loggato, mai
   * silenzioso — l'owner che guarda il terminale vede quante sessioni
   * sono tornate.
   */
  /* contratto «notifiche»: l'avviso anche sul flusso della conversazione a cui la voce porta (effimero, per il telefono iscritto lì) */
  registroNotifiche.ascolta((avviso) => {
    const porta = avviso?.voce?.porta;
    if (porta?.tipo === 'sessione' && typeof porta.id === 'string') sessionRegistry.avvisaNotifica(porta.id, avviso);
  });
  /* 0.2.10 (apertura): il worker sqlite del contesto parte MENTRE si ripristinano le sessioni; lo si attende dove lo si attendeva */
  let contestoInPartenza = null;
  if (motoreContestoAttivo) {
    const localCounterBase = 'http://talos-context-runtime.invalid/v1';
    const readLocalRuntime = async () => {
      const before = supervisoreLocale?.status();
      if (before?.state !== 'ready') return before;
      const response = await supervisoreLocale.request('/props', { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return { state: 'unavailable' };
      const props = await response.json();
      const after = supervisoreLocale.status();
      if (after.modelId !== before.modelId || after.state !== 'ready') return { state: 'changed' };
      return { state: after.state, modelId: after.modelId, windowTokens: props.default_generation_settings?.n_ctx };
    };
    const tokenCounter = createContextTokenCounter({
      resolveProfile: async model => ({
        ...credenzialeDelContatore(model.provider, { leggiRuntime: (p) => providerStore.getRuntime(p), leggiChiave: (p) => providerStore.getKey(p), baseLocale: localCounterBase,
          /* 21/10/2026: il conteggio esatto del motore dell'app, sul suo socket con la sua chiave (`accesso-locale-ospite.mjs`) */
          contaOspite: (corpo, segnale) => accessoLocaleOspite.chiama('/tokenize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: segnale }) }),
        nativeRequestBuilder: request => buildPreparedDesktopContextRequest(request, {
          resolveImages: messages => chatImageStore.resolveMessages(messages), readModelCapabilities,
        }),
      }),
      fetchFn: (url, options) => {
        if (String(url).startsWith(`${localCounterBase}/`)) {
          if (!supervisoreLocale) throw Object.assign(new Error('Motore locale non disponibile.'), { code: 'CTX_RUNTIME_PROFILE_MISMATCH' });
          return resumeDiagnostics.withRoute('context-counter', () => supervisoreLocale.request(new URL(url).pathname, options));
        }
        return fetch(url, options);
      },
    });
    const creaRuntimeContesto = () => createDesktopContextRuntime({
      sessionDirectory: config.cartellaStore,
      ...(config.contextTrial
        ? { enabledSessionIds: config.contextTrial.sessionIds }
        // C1: di serie, il motore vale per le conversazioni NATE col timbro «engine» (`session-registry.mjs`, motoreContesto)
        : { politicaAbilitazione: ({ session }) => session?.motoreContesto === 'engine' }),
      readSession: sessionId => sessionRegistry.leggiSessioneContesto(sessionId),
      resolveModelProfile: selected => (config.contextTrial
        ? resolveDesktopContextProfile({ profiles: config.contextTrial.models, ...selected, readLocalRuntime })
        : resolveDesktopDefaultProfile({ ...selected, finestraFn: finestraDallaRoute, readLocalRuntime,
          /* riga 31 (punto 5): la stessa finestra di lavoro e la stessa riserva d uscita del registro */
          finestraDiLavoroFn: (id) => impostazioniContesto?.finestraDiLavoroDelGiro?.(id) ?? null,
          limiteUscitaFn: (id) => compactionWindowSource.getUscita(typeof id === 'string' && id.startsWith('openrouter:') ? id.slice('openrouter:'.length) : id) })),
      tokenCounter,
      callModel: request => ownerRuntime.callContextModel(request),
      onEvent: input => sessionRegistry.pubblicaEventoContesto(input),
      onPrepared: input => sessionRegistry.annotaPreparazioneContesto(input), // C1 (10/10): i conteggi del livello 1 per la scheda Contesto
      // C6 (28/10/2026): la scelta globale della persona per i riassunti del motore (precedenza in `modelloDelRiassuntoScelto`)
      ...(impostazioniContesto ? { modelloDelRiassuntoFn: () => impostazioniContesto.riassuntoPerUnGiro().modelloDelRiassunto } : {}),
      // C6-bis (owner 28/10/2026): la riserva, la memoria della conversazione (la stessa della strada legacy) e l'avviso durevole
      ...(impostazioniContesto ? { riservaDelRiassuntoFn: () => impostazioniContesto.riassuntoPerUnGiro().riservaDelRiassunto } : {}),
      memoriaRiassuntoFn: sessionId => sessionRegistry.memoriaRiassuntoDi(sessionId),
      localiInsiemeFn: localiInsieme,
      onModelloInutilizzabile: valore => { sessionRegistry.pubblicaModelloRiassuntoInutilizzabile(valore).catch((errore) => console.error('[context] summary-model warning not saved:', errore?.message ?? errore)); },
      // spesa di servizio, parte 2 B (30/10/2026): ogni chiamata pagata del motore, nella sua conversazione
      onConsumoDiServizio: input => sessionRegistry.pubblicaSpesaDelMotore(input),
    });
    contestoInPartenza = creaRuntimeContesto();
    contestoInPartenza.catch(() => {}); // su una copia: niente unhandledRejection, l errore resta per l await qui sotto
  }
  const { ripristinate, totali } = await sessionRegistry.ripristina().catch(async (errore) => {
    await contestoInPartenza?.then((runtime) => runtime?.close(), () => {}).catch(() => {}); // un avvio fallito non lascia il worker aperto
    throw errore;
  });
  if (chrome) {
    try { await chrome.ascolta(configurazioneChrome(), sessionRegistry); }
    catch { console.warn('[Chrome] Controllare installazione host e istanza TALOS già aperta. / Check native host installation and other TALOS instances.'); }
  }
  /* BD6: i legami verso chat sparite non tengono lo spazio per sempre; in sottofondo, l'avvio non aspetta */
  sessionRegistry.riconciliaAllegati().catch((e) => { console.warn(`[allegati] riconciliazione non riuscita: ${e instanceof Error ? e.message : e}`); });
  /* contratto «notifiche»: una carta sparita col riavvio non resta «da fare» per sempre (in sottofondo: l'avvio non aspetta il registro) */
  scrittoriNotifiche.riconcilia({ attesaDi: (id) => sessionRegistry.domandaInAttesa(id, { capacita: ['chiamata-dal-testo'] }) })
    .catch((e) => { console.error(`[notifiche] reconciliation failed: ${e instanceof Error ? e.message : e}`); });
  if (totali > 0) console.log(`[session-store] ${ripristinate}/${totali} sessioni ripristinate da .sessions-store/`);
  /*
   * ⭐ F3-41b (25/09/2026) — IL RUNTIME DEI WORKFLOW, composto qui come chiedeva l'audit (`WFS` punto 1: il server componeva
   *   Store, proposta e HTTP, ma non l'orchestratore, il recupero all'avvio né l'adattatore dei passi). DOPO il ripristino delle
   *   sessioni (la riconciliazione di un passo cerca la sua sessione per legame), PRIMA di `listen`: quarantena → recupero →
   *   scheduler. Se il recupero fallisce, il registro resta leggibile e lo scheduler non parte: nessun passo nuovo finché
   *   qualcuno non guarda. Nessuna rotta nuova: `/start` arriva con F3-51 e sveglierà lo scheduler.
   */
  let workflowRuntime = null;
  if (workflowStore) {
    /* C3b (owner 09/10/2026 sera): quando un run finisce o entra in «Serve attenzione» la sessione che lo ha avviato riparte con
       l'esito, come coi risultati delle figlie. PRIMA del recupero: un run che il recupero porta in «Serve attenzione» è un
       cambio vero, e il padre lo deve sapere. */
    creaRisveglioDaiWorkflow({ store: workflowStore, accodaFn: (esito) => sessionRegistry.accodaEsitoWorkflow(esito),
      onErrore: (errore, dove) => console.error(`[workflow] the outcome of run ${dove?.runId} did not reach its session: ${errore?.code ?? errore?.message ?? errore}`) });
    const capacita = createCapacitaAdattiva();
    const orchestrator = createWorkflowOrchestrator({ store: workflowStore, capacityFn: () => capacita.politica(),
      adapters: new Map([['agent-session', createAgentSessionAdapter({ sessions: sessionRegistry })]]) });
    const scheduler = createWorkflowScheduler({ orchestrator, store: workflowStore, capacita,
      onErrore: (errore, dove) => console.error(`[workflow] ${errore?.code ?? 'errore'}: ${errore?.message ?? errore}`, dove) });
    try {
      await orchestrator.recover();
      await scheduler.avvia();
      workflowRuntime = Object.freeze({ orchestrator, scheduler, capacita });
      console.log('[workflow] runtime pronto: recupero fatto, al massimo 4 passi insieme');
    } catch (errore) {
      scheduler.ferma();
      console.error(`[workflow] runtime in attesa di attenzione: ${errore?.code ?? errore?.message ?? errore}`);
    }
  }
  // PO-26 — in sottofondo: una richiesta sulla stessa sessione aspetta la STESSA migrazione, non una seconda.
  sessionRegistry.preparaCartelleDati().then(
    (progetti) => { if (progetti > 0) console.log(`[dati-progetto] ${progetti} progetti controllati`); },
    (errore) => console.warn(`[dati-progetto] passata iniziale non riuscita: ${errore?.message ?? errore}`),
  );
  if (contestoInPartenza) {
    if (config.contextTrial) contextRuntime = await contestoInPartenza;
    else {
      /* C1: di serie un archivio del contesto che non si apre NON ferma l'app — il motore si spegne, lo dice, e le
         conversazioni (anche quelle timbrate «engine») vanno col legacy: i ganci senza runtime rispondono «non mio». */
      try { contextRuntime = await contestoInPartenza; }
      catch (errore) { contextRuntime = null; console.error(`[context] engine OFF for this run, conversations use the legacy compaction: ${errore?.code ?? errore?.message ?? errore}`); }
    }
  }
  const workspaceBrowser = createWorkspaceBrowser({
    rootDir: parse(process.cwd()).root, // il ripiego, se l'elenco dei dischi non trovasse niente
    rootsFn: () => elencaDischi(), // owner 29/10/2026: tutti i dischi, non solo quello del server
    projectDirectories: config.cartelleProgetto,
    recommendedDirectoriesFn: () => cartelleConsigliate({ sessionRegistry }),
  });
  /*
   * ⭐⭐⭐ 27/8 — blocco 7, la vera schedulazione. Owner: "hai il mio via
   * libera". `.automations/` accanto a `server.mjs`, gitignorata come
   * `.sessions/` — dati locali generati a runtime, non tracciati.
   * ⛔ Il tick gira SOLO col processo vivo: `unref()` in
   * automation-scheduler.mjs non tiene mai il server acceso da solo, e
   * un riavvio (frequente in sviluppo con --watch) perde solo il timer,
   * mai le automazioni — quelle sono su disco, il tick le rilegge al
   * prossimo giro.
   */
  const automationStore = createAutomationStore({
    cartella: percorsoDatiDesktop('.automations/'),
    osservaGiro: (giro) => scrittoriNotifiche.giro(giro), // contratto «notifiche»: i giri da guardare diventano voci
  });
  const automationScheduler = createAutomationScheduler({
    store: automationStore,
    sessionRegistry,
    puoCambiareSeStessa: true, // D5 (owner 08/10/2026 notte): un giro può cambiare le sue istruzioni o il suo prossimo giro
  });
  /*
   * ⛔⛔ Automazioni a due porte (owner 08/10/2026 notte, «non negoziabile»): la porta del MODELLO. Il registro offre gli
   *   attrezzi `automation_*` solo da qui in poi; la CLI non lo chiama, e da lei non si offrono.
   */
  sessionRegistry.collegaAutomazioni(creaOspiteAutomazioni({
    store: automationStore, scheduler: automationScheduler, verificaCartellaFn: validaCartellaLibera,
  }));
  /* ⭐ 0.1.25 (owner 09/10/2026) — la seconda porta dei fornitori esclusi: elencare libero, escludere e riammettere con la carta.
     Come le automazioni, il registro offre gli attrezzi `provider_*` solo da qui in poi; la CLI non lo chiama. */
  /* 01/11/2026, `local_model` (forma `FORMA-MODELLI-DALLA-CHAT`): l'ospite del PC. Solo modelli già scaricati e pronti; il nome è quello
     del manifesto come la riga viva; «entra» è il verdetto del PC (`estimateFit`): stretto conta come «entra», bloccato no, ignoto null. */
  const modelliLocali = {
    elenca: async () => {
      const pronti = (await localModelStore.list()).filter((m) => m?.state === 'ready');
      return Promise.all(pronti.map(async (m) => {
        let entra = null;
        try { const v = await localRuntimeProbe?.estimateFit?.({ bytes: m.bytes }); entra = v?.state === 'compatible' || v?.state === 'tight' ? true : v?.state === 'blocked' && v?.reason === 'memory' ? false : null; } catch { entra = null; }
        return { id: m.id, nome: nomeDaMostrare(m.name) ?? nomeDaMostrare(m.repo) ?? m.id, bytes: m.bytes ?? null, entra };
      }));
    },
    aperto: () => {
      const s = supervisoreLocale?.status?.();
      if (!(s?.state === 'ready' || s?.state === 'loading') || !s.modelId) return null;
      return { id: s.modelId, nome: datiDelleAperture?.get?.(s.modelId)?.nome ?? s.modelId };
    },
    inUso: (id) => sessionRegistry.giriSulModelloLocale?.(id) ?? [],
    insieme: () => localiInsieme() === true, // 13/12/2026 (D2): the router holds two; one supervisor holds one, so «open» closes the open one first
    apri: async (id) => { try { await localRuntimes['llama.cpp'].load(id, {}); return { ok: true }; } catch (e) { return { ok: false, motivo: e?.message ?? 'error' }; } },
    chiudi: async () => { try { await localRuntimes['llama.cpp'].unload?.(); return { ok: true }; } catch (e) { return { ok: false, motivo: e?.message ?? 'error' }; } },
    memoriaAperta: () => { const s = supervisoreLocale?.status?.(); return Number.isSafeInteger(s?.memoriaBytes) ? { bytes: s.memoriaBytes, stima: false } : null; },
  };
  sessionRegistry.collegaFornitori(creaOspiteFornitori({ providerStore, slugDelFornitoreFn: (q) => slugDelFornitore(q), accessoChatgpt, finestraLocale: finestraCheCresce, modelliLocali })); // L1 1.3: local_model_window · 01/11: local_model
  /*
   * ⭐⭐⭐ 27/8 — owner: "un picker per il modello, dropdown stilizzato
   * (l'abbiamo già fatto nel mobile)". Il catalogo VERO di OpenRouter
   * (417 modelli oggi, pubblico, nessuna chiave richiesta per leggerlo),
   * non le 7 scorciatoie scritte a mano — una sola istanza condivisa,
   * cache in-memory 10 minuti, così il foglio "Nuova sessione" non
   * richiama OpenRouter a ogni apertura.
   */
  /*
   * ⭐⭐⭐ 02/09 — estratta a const (prima era inline dentro createHttpApp)
   * per poterla richiamare anche subito dopo l'avvio, non solo quando
   * qualcuno apre Settings → Doctor. Trovato dal vivo lo stesso giorno:
   * il server è rimasto sano su `/api/v1/health` (200) per due giorni
   * mentre OGNI giro reale falliva (`TALOS_OWNER_RUNTIME_MODULE` non
   * impostata) — perché nessuno aveva mai chiamato QUESTA funzione, che
   * l'avrebbe detto subito. Vedi
   * `.claude/LEDGER-RUNTIME-OWNER-MODULE-2026-09-02.md`.
   */
  const diagnosiFn = async () => {
    let snapshot;
    try { snapshot = await ownerRuntime.runtimeSnapshot(); } catch (error) { snapshot = { status: 'unavailable', reason: error?.code || 'runtime_unavailable' }; }
    const ownerRuntimeState = statoDelServizioAgente({ configurato: Boolean(config.ownerRuntimeModule), snapshot, taskCatalogError });
    return diagnosi({
      chiaveConfigurata: providerStore.hasKey('openrouter'), cartelleProgetto: config.cartelleProgetto,
      ricercaWeb: searchSourceStore.listPublic(),
      labsAccesi: config.labs, galaxyV2Acceso: GALAXY_V2_ACCESO, // Galaxy V2: la voce delle Labs dice lo stato del server (giudice v3308)
      providerRows: providerStore.listPublic(), providerStoreAvailable: Boolean(providerKeyring),
      ownerRuntime: ownerRuntimeState,
      catalogoTask: taskCatalogProvider
        ? { disponibile: true, dettaglio: 'Preset tasks list available.', dettaglioChiave: 'server.doctor.catalog.available' }
        : { disponibile: false, dettaglio: 'The preset tasks list is not available in this installation.', dettaglioChiave: 'server.doctor.catalog.unavailable' },
      sessioniPersistenza: typeof sessionRegistry.statoPersistenza === 'function' ? sessionRegistry.statoPersistenza() : undefined,
      scratch: await statoScratch().catch(() => undefined),
      /* 24/09/2026 — come il negozio pubblica l'intestazione di una sessione in QUESTA cartella ('link' | 'senza-link' | null
         finché nessuna è stata scritta da questo avvio): la voce del Doctor esisteva dal commit 34e78a9d4 e nessuno gliela passava. */
      negozioSessioni: config.cartellaStore
        ? { modalitaIntestazione: modalitaPubblicazioneIntestazione(config.cartellaStore), cartella: config.cartellaStore }
        : undefined,
      /* R-39 (30/10/2026): il worker del cancello delle scritture — vivo, giudizi, cadute, spento e perché */
      cancelloScritture: statoCancelloWorker(),
      /* cure B of 0.2.6: the packaged local engine cannot start on this PC, and why (null when it can, or when there is none) */
      motoreLocaleNonDisponibile,
    });
  };
  /*
   * ⭐⭐⭐ 05/9, W1-01 — I DUE registri del terminale, montati QUI (prima erano
   * più in basso, dopo `createHttpApp`) perché ora le rotte HTTP hanno bisogno
   * di quello delle schede. Sono due di proposito:
   *   · `registroTerminali` (pty-terminal.mjs) — il ciclo di vita delle PTY:
   *     spawn, backlog per scheda, reap delle orfane;
   *   · `registroSchedeTerminale` (terminal-registry.mjs) — CHI può attaccarsi
   *     a quale PTY, e in quale cartella.
   *
   * ⛔⛔⛔ Il difetto che questa separazione chiude, misurato il 05/9 su questo
   * stesso file: `risolviCartella` faceva
   * `sessionRegistry.cartellaDi(id) ?? config.cartelleProgetto[0]?.percorso ?? process.cwd()`
   * — un id SCONOSCIUTO non veniva rifiutato, cadeva sul primo progetto.
   * Finché l'id ERA il sessionId il danno era contenuto; con schede multiple
   * qualunque stringa avrebbe aperto una shell. Ora la cartella la decide il
   * registro delle schede, UNA volta, alla creazione — mai il client, mai a
   * ogni connessione. Forma esatta di CVE-2026-59224 (Open WebUI, 2026).
   */
  const registroTerminali = creaRegistroTerminali();
  const registroSchedeTerminale = creaRegistroSchedeTerminale({
    cartellaDiSessione: (sessionId) => sessionRegistry.cartellaDi(sessionId),
    chiudiPtyFn: (terminalId) => registroTerminali.chiudiForzato(terminalId),
    statoPtyFn: (terminalId) => registroTerminali.stato(terminalId),
    /*
     * ⛔ 16/10/2026, owner («Chiudila adesso») — il «debito dichiarato» del 05/09 è chiuso: il monolite inventava un id per il
     *   terminale senza sessione e il registro lo accoglieva qui. Ora quei terminali nascono SOLO da `POST /api/v1/terminals`, con
     *   l'id scelto dal server, uno per finestra (owner, la sera stessa); questa è la loro cartella. Un id inventato riceve 403.
     */
    // 16/10/2026: la cartella dei terminali senza sessione, che nascono solo dalla rotta POST /api/v1/terminals (id del server)
    /* 29/10/2026: senza un progetto (l'app installata parte senza) la cartella dell'utente, mai quella del programma (`process.cwd()` è
       `…\Programs\TALOS\resources` nel pacchetto) */
    cartellaStandalone: config.cartelleProgetto[0]?.percorso ?? homedir(),
  });

  /*
   * ⭐⭐⭐ 07/9 — IL BROWSER VIVO. Owner: «visualizzare ogni fottuta pagina web». Un `iframe` non può
   * mostrare i siti che vietano la cornice; questo gestore apre un Chromium GIÀ INSTALLATO (Chrome
   * o Edge) con un profilo NOSTRO e lo pilota via CDP, e la pagina di TALOS ne riceve lo schermo.
   * ⛔ Il browser non parte all'avvio del server: nasce alla prima pagina chiesta e muore da sé dopo
   *   dieci minuti che nessuno lo tocca (un'ora se ci si è cliccato o scritto) — un Chromium acceso per nulla è RAM di chi ci lavora.
   * ⛔ `connettiFn` è iniettata qui e non dentro il modulo: così i test non aprono mai un socket.
   */
  const browserVivo = creaGestoreBrowserVivo({
    connettiFn: (wsUrl) => new Promise((risolvi, rifiuta) => {
      const socket = new WebSocket(wsUrl, { perMessageDeflate: false, maxPayload: 256 * 1024 * 1024 });
      socket.once('open', () => risolvi(socket));
      socket.once('error', rifiuta);
    }),
  });

  /* F6-3 (27/09): il servizio git serve anche alle PR (`gh-service` legge ramo, remoti e bozza da qui): uno solo, per entrambi. */
  const servizioGit = creaServizioGit({ cartellaDiSessione: (sessionId) => sessionRegistry.cartellaDi(sessionId) });

  /* «Segnala un problema» (owner 29/10/2026): la versione dell'app per la diagnostica. L'app installata la riceve dal guscio
     (`TALOS_DESKTOP_VERSION`, `desktop/runtime.mjs`); da sorgente (il 4174) è quella di `desktop/package.json`, detta «da sorgente». */
  const versioneDesktopFn = () => {
    const dalGuscio = process.env.TALOS_DESKTOP_VERSION;
    if (typeof dalGuscio === 'string' && dalGuscio.trim()) return { versione: dalGuscio.trim(), installata: true };
    try { return { versione: JSON.parse(readFileSync(new URL('./desktop/package.json', import.meta.url), 'utf8')).version ?? null, installata: false }; }
    catch { return { versione: null, installata: false }; }
  };

  /* TALOS Cyber B5 giro 2: un interruttore solo, letto dalla Console e scritto dalla riga di Impostazioni › Sicurezza e privacy. Le chiavi
     delle ricevute, senza la coppia nell'ambiente, nascono da sole in `<dati>/.cyber/chiavi-ricevute.env` (vedi `src/kali-del-server.mjs`). */
  const interruttoreCyberDelServer = interruttoreCyber(percorsoDatiDesktop(FILE_INTERRUTTORE_CYBER));
  const app = createHttpApp({
    agenteDesktop,
    portachiaviSegnalazione: providerKeyring, // riga 86, giro 3: la segnalazione si confronta con ciò che il portachiavi tiene davvero
    /* riga 86, giro 5 (giudice 17/12): lo stato «portachiavi non disponibile» dell avvio resta; a ogni segnalazione un nuovo tentativo
       con la stessa fabbrica; aperto una volta, si tiene. Il profilo di prova (KEYRING_TEST_PROFILE) non riprova: niente portachiavi di proposito */
    riapriPortachiaviSegnalazione: providerKeyring || portachiaviSenzaDiProposito ? null : (() => {
      let riaperto = null;
      return async () => {
        if (riaperto) return riaperto;
        try { riaperto = avvolgiAdattatoreKeyring(await creaAdattatorePortachiavi(process.env, { segreti: segreti.perIlPortachiavi }), scopePortachiavi); }
        catch { riaperto = null; /* ancora chiuso: la rotta rifiuta la diagnostica col suo codice fisso */ }
        return riaperto;
      };
    })(),
    cartellaSegnalazioni: cartellaDelleSegnalazioni(config.cartellaStore), // riga 86, cura 3: la chat in un file, solo al clic
    cartellaEsportazioni: config.cartellaStore ? join(config.cartellaStore, 'remoto', 'esportazioni') : null,
    remotoFn: () => remoto,
    ...computerUse.perHttp, // 03/11/2026: i luoghi di «Consenti sempre»; spento ⇒ niente `luoghiFn`
    ...evoluzione.perHttp, // EV-1, lotto E: le rotte delle creazioni; spenta ⇒ niente `creazioni`
    ...(evoluzione.acceso ? { gettoneFinestraPC: segreti.finestraPC ?? null } : {}),
    notificheFn: () => registroNotifiche, // contratto «notifiche» 31/10/2026: GET col cursore, seen, seen-all con confine
    impostazioniApp, // Fase 8 (01/11/2026): /api/v1/app-settings/* e l'evento delle preferenze della finestra sul flusso del PC
    versioneDesktopFn, // «Segnala un problema» (owner 29/10/2026): la versione dell'app nella diagnostica
    riconosciLinguaScritta: config.riconosciLinguaScritta !== false, // M 28/10/2026 notte: spento nel profilo del dispositivo
    // /goal G2c (14/10/2026): la proposta dei criteri adatta il ragionamento al catalogo del modello, come i giri
    modelCapabilityFn: readModelCapabilities,
    /*
     * ⛔ 16/09 — il tetto sul corpo delle richieste (10 MiB di serie, vedi `MAX_REQUEST_BODY_BYTES` in http-app.mjs):
     *   `TALOS_HTTP_BODY_MAX_BYTES` lo cambia; un valore storto (vuoto, non numerico, ≤ 0) NON deve impedire
     *   l'avvio, quindi si ignora e resta il default — stessa disciplina di `TALOS_MCP_STARTUP_CONCURRENCY`.
     */
    ...(Number.isInteger(Number(process.env.TALOS_HTTP_BODY_MAX_BYTES)) && Number(process.env.TALOS_HTTP_BODY_MAX_BYTES) > 0
      ? { limiteCorpoByte: Number(process.env.TALOS_HTTP_BODY_MAX_BYTES) }
      : {}),
    /*
     * ⛔⛔ PO-01 (10/09) — l'UNICO punto in cui la chiave ottenuta dall'accesso lascia il flusso
     *   OAuth. Va nel PORTACHIAVI DEL SISTEMA, da dove entrano già tutte le altre chiavi
     *   (`providerStore`, cablato sopra con `@napi-rs/keyring`): così «Rimuovi chiave», il Doctor,
     *   l'elenco dei fornitori e la prova di collegamento continuano a funzionare senza sapere che
     *   esiste un accesso, e non nascono due custodie destinate a divergere.
     * ⛔ La chiave passa come argomento e basta: non entra in un log, in un errore o in una
     *   risposta HTTP. Se questa riga manca, le rotte rispondono che l'accesso non è configurato
     *   invece di far fare tutto il giro sul sito del fornitore e buttare la chiave alla fine.
     */
    custodisciChiaveOpenRouter: async (chiave) => { providerStore.setKey('openrouter', chiave); },
    rotteChatgpt, catalogoChatgpt,
    accessoLocaleOspite, // 18/10/2026: il motore locale dell'app che ospita r4
    presenzaDaApp, // R-34 parte 2 (30/10/2026): la presenza spinta dall'app che ospita r4
    leggiTokenDelPianoFn: accessoChatgpt ? () => accessoChatgpt.tokenDiAccesso() : null,
    registraUsoDelPianoFn: (voce) => usoChatgpt.registra(voce),
    registraLimitiDelPianoFn: (voce) => usoChatgpt.registraLimiti(voce),
    contextService: contextRuntime?.service,
    impostazioniContesto, // C1: «Motore del contesto» in Impostazioni → Contesto
    /* giro dopo i revisori (punto 11): quale memoria TALOS usa adesso per un modello. Riga 31 (Q1): e il blocco della finestra di lavoro,
       con le scelte e il costo di un messaggio alla soglia (prezzo d ingresso e della cache dal catalogo; mai un numero inventato) */
    finestraDelModelloFn: async (modello) => {
      const carta = finestraDellOspite.perLaCarta(modello);
      if (!carta) return carta;
      let capacita = null;
      if (carta.fonte !== 'motore-locale') { try { capacita = await readModelCapabilities(modello); } catch { capacita = null; } }
      let uscita = null;
      try { uscita = compactionWindowSource.getUscita(modello.startsWith('openrouter:') ? modello.slice('openrouter:'.length) : modello) ?? null; } catch { uscita = null; }
      return { ...carta, finestraDiLavoro: descriviFinestraDiLavoro({ finestra: carta.finestra, fonte: carta.fonte,
        scelta: impostazioniContesto?.finestraDiLavoroPer?.(modello) ?? null, prezzo: prezzoPerMilione(capacita),
        prezzoCacheLettura: prezzoCacheLetturaPerMilione(capacita), uscita, automatica: finestraAutomaticaPer(modello) }) };
    },
    fiduciaCartelle, // decisioni 173/189/196: GET e POST /api/v1/folder-trust (assente sul telefono)
    /* L1 1.3: la scelta «quando la finestra di un modello locale si riempie». Senza motore (nessun binario) resta la sola scelta: si legge
       e si salva lo stesso, e «Allarga» risponde LOCAL_RUNTIME_NOT_CONFIGURED (27/10, prima era un 500 a ogni apertura delle Impostazioni) */
    finestraPiena: finestraCheCresce ?? sceltaFinestraPienaSenzaMotore,
    impostazioniComandi, // owner 27/10: GET/POST /api/v1/command-settings
    impostazioniChat, // decisione 140: GET/POST /api/v1/chat-settings
    impostazioniAssistente, // l'Assistente: GET/POST /api/v1/assistant-settings
    impostazioneComputerUse, // decisione 310 (06/11): GET/POST /api/v1/computer-use/settings
    impostazioneCodeMode, // CodeMode (decisione 265): GET/POST /api/v1/code-mode-settings
    impostazioneSeguiti, // riga 238 (0.2.7): GET/POST /api/v1/follow-up-settings
    impostazioneMessaggi, // riga 316: GET/POST /api/v1/message-during-run-settings
    catalogoPubblico, // 0.2.2: GET/POST /api/v1/public-catalog/settings, e la scelta di un modello di OpenRouter dalle rotte delle sessioni
    /* VELOCITA V1.2 (riga 309): all apertura di una sessione, il socket verso il fornitore scelto, sullo STESSO dispatcher dei giri;
       solo cloud, solo con una chiave, mai verso un indirizzo che non sia quello del giro (`creaOrigineConsentita`) */
    preriscaldoCache, impostazionePreriscaldo, // VELOCITA V1.2 (riga 309): POST /api/v1/cache-prewarm e GET/POST /api/v1/cache-prewarm-settings
    preconnessioneFornitori: creaPreconnessione({
      dispatcherFn: () => dispatcherDiGenerazione({ limiteMs: leggiInattivitaGenerazioneMs() }),
      origineFn: creaOrigineConsentita({
        haChiave: (fonte) => { try { return providerStore.hasKey(fonte) === true; } catch { return false; } },
        runtimeDi: (fonte) => { try { return providerStore.getRuntime(fonte); } catch { return null; } },
      }),
    }),
    impostazioniPcSveglio, nellAppInstallata, // 01/11/2026: GET/POST /api/v1/keep-awake-settings
    impostazioniMemoriaConversazioni, // 01/11/2026: GET/POST /api/v1/conversation-memory-settings
    preferenzeModelli, // owner 29/10/2026: GET/POST /api/v1/model-preferences
    // ⭐ 10/09: le favicon delle fonti, prese dal server una volta sola e tenute qui accanto alle sessioni.
    cartellaFavicon: percorsoDatiDesktop('.favicon-cache/'),
    /*
     * ⛔⛔ 08/10/2026 (bugfixer) — le STESSE tre cartelle date al registro qui sopra (`cartellaNote`…). Dal 12/09 (R-02) solo il
     *   registro le riceveva: le porte di scrittura della PERSONA (`magazziniDellaPersona` in http-app.mjs) restavano sul loro
     *   default accanto al codice. Senza TALOS_DESKTOP_DATA_DIR le due coincidono; nell'app installata no: misurato con la
     *   cartella dati impostata, POST di una nota → 201 nel codice, elenco → 0, e un aggiornamento che sostituisce il codice la
     *   cancella. Il commento in http-app.mjs lo chiamava «il difetto peggiore possibile per questa funzione».
     */
    ...cartelleArchiviPersonali,
    chatImageStore,
    staticHandler: createStaticHandler(config.publicDir),
    sessionRegistry,
    workflowStore,
    workflowStoreAltro, // owner 10/10/2026: l'archivio di un altro processo TALOS, solo da leggere (null ⇒ nessuno)
    workflowRuntime, // F3-51c (25/09/2026): Avvia e i controlli del run; null ⇒ «non disponibile»
    terminalRegistry: registroSchedeTerminale, // ⭐ 05/9, W1-01
    /* TALOS Cyber B5, cablaggio (16/12/2026): la Console Kali. Interruttore = `.cyber-impostazione.json` nella cartella dati (spento di
       serie); registro e ambiti in `<cartella dati>/.cyber`; chiavi = la coppia delle ricevute (`config.firmaRicevute`) o, senza,
       quella della cartella dati (caricata o creata alla prima domanda, stesso formato). Vedi `src/kali-del-server.mjs`. */
    funzioniCyberAccese: interruttoreCyberDelServer,
    impostazioneCyber: impostazioneCyber(percorsoDatiDesktop(FILE_INTERRUTTORE_CYBER), interruttoreCyberDelServer), // giro 2: la riga di Impostazioni
    kaliConfig: kaliConfigDelServer({ cartellaDati: percorsoDatiDesktop('.'), firmaRicevute: config.firmaRicevute ?? null, casa: creaCasaKali() }),
    /*
     * ⭐⭐⭐ 05/9, W1-05 — lo stato Git di una sessione: la sorgente
     * «Non committato» della Review a due sorgenti (W1-06).
     * ⛔ La cartella la decide SOLO il registro delle sessioni, esattamente
     * come per le schede terminale: il client nomina una sessione, non
     * sceglie mai un percorso di lavoro. Un id sconosciuto torna `null` e il
     * servizio risponde NOT_FOUND — nessun ripiego sul primo progetto
     * configurato, che era il difetto di `server.mjs:589` chiuso da W1-01.
     * ⛔⛔ Non c'è nessun push da cablare: quella porta non esiste nel
     * servizio, per regola dell'owner.
     */
    gitService: servizioGit,
    firmaRicevute: config.firmaRicevute ?? null,
    /*
     * ⭐ F6-3 (27/09) — le PR con `gh` (decisioni owner 5-7, 25-28): il `gh` che TALOS scarica, se serve, sta nella cartella dati
     *   (`.tools/gh/<versione>/`, ignorata da git come ogni `.tools/`); quello di sistema, se è abbastanza nuovo, ha la precedenza.
     */
    ghService: creaServizioGh({ cartellaStrumenti: percorsoDatiDesktop('.tools/gh/'), servizioGit }),
    // Un catalogo non configurato è uno stato degradato osservabile, non un crash HTTP.
    listaTaskDisponibili: () => (taskCatalogProvider ? listaTaskDisponibili(taskCatalogProvider) : []),
    elencaCartelleProgetto: () => elencaCartelleProgetto(config.cartelleProgetto),
    automationStore,
    automationScheduler, // automazioni a due porte (08/10/2026): «esegui ora» e «ferma il giro»
    diagnosiFn,
    // ⭐ 04/9, R-02 — l'intro al primo avvio legge da qui cosa manca davvero: chiavi nel portachiavi (solo i nomi dei provider), motore locale, cartelle. TALOS_INTRO=0 la spegne (rollback del ledger).
    setupStatoFn: () => statoPrimoAvvio({
      claudeCodeEsterno: agenteDesktop.stato(),
      providerStore,
      localeConfigurato: Boolean(config.llamaServerPath),
      introDisattivato: process.env.TALOS_INTRO === '0',
      cartelleProgetto: config.cartelleProgetto.length,
    }),
    searchSourceStore,
    provaRicercaWebFn,
    preferenzeWslStore, // F009: GET/POST /api/v1/wsl
    archivioAllegati, // decisioni 43 e 47: POST /api/v1/chat-files
    token: gettoneDelServer, // ⭐ 04/9, W1-10 — il cancello; dal 02/11/2026 c'è sempre (`src/gettone.mjs`)
    senzaGettone: origineDelGettone === 'prove' ? 'prove' : null,
    origineStrettaSenzaGettone: origineDelGettone === 'prove', // difesa in profondità del modo prove: un programma senza intestazioni non arriva alle azioni della persona
    spegnimento: spegnimentoPerLaApp, // F3 (24/09): la rotta di spegnimento gentile; gettone e funzione arrivano dopo l'ascolto (oggetto condiviso)
    catalogoModelliFn: (opts) => modelCatalog.ottieni(opts),
    // P-K (12/09) — i cataloghi cloud dipendono dal collegamento dell'owner: Bedrock si legge dalla sonda, Azure/Vertex dichiarano che serve una configurazione.
    catalogoFornitoriFn: (id, opts) => ['azure', 'bedrock', 'vertex'].includes(id) ? providerProbe.elencaModelli(id) : providerModelCatalog.ottieni(id, opts),
    capacitaMacchinaFn: () => misuraDelPcDeiModelli(),
    localRuntimes,
    motoreLocaleNonDisponibile, // cure B of 0.2.6: `GET /api/v1/runtime` and the Doctor's engine test say why there is no local engine
    runtimeBootstrapFn: async () => {
      const observedAt = new Date().toISOString();
      const items = [];
      for (const [runtimeId, runtime] of Object.entries(localRuntimes)) {
        try {
          const detection = typeof runtime?.detect === 'function' ? await runtime.detect(runtimeId) : { state: 'unavailable' };
          items.push({ runtimeId, ...(detection && typeof detection === 'object' ? detection : { state: 'unavailable' }) });
        } catch (error) {
          items.push({ runtimeId, state: 'unavailable', reason: error?.code || 'runtime_unreachable' });
        }
      }
      return {
        schema: RUNTIME_BOOTSTRAP_SCHEMA,
        authoritative: 'backend',
        runtime: {
          schema: RUNTIME_RESOURCE_SCHEMA,
          status: 'available',
          items,
          consulted: true,
          observedAt,
          reason: null,
        },
        observedAt,
      };
    },
    localModelStore,
    localModelTransfer,
    localRuntimeProbe,
    hfHubClient,
    // 27/09: la pagina di un modello HF dice prima di scaricare se il motore installato sa leggerne l'architettura
    motoreConosceArchitetturaFn: (architettura) => (config.llamaServerPath ? motoreConosceArchitettura(config.llamaServerPath, architettura) : null),
    hfImageProxyFn: (url) => fetchAllowedHfImage(url),
    providerStore,
    providerProbe,
    workspaceLaunchStore,
    workspaceBrowser,
    browserVivo,
  });
  const server = await serverDellAvvio(pc ? conEsperienza(app, { ...pc, token: gettoneDelServer, custodi: [custodeFileComputerUse, custodeEsperienza] }) : app, { gettone: gettoneDelServer, config });

  /*
   * ⛔⛔ P0 · punto 7 (16/09/2026) — I TEMPI DEL SERVER SI DICHIARANO, PRIMA DI `listen`.
   *
   * Fin qui questa riga era solo `createServer(app)`: nessuno dei quattro tempi era impostato, e
   * quelli attivi erano i default di qualunque Node fosse installato (misurati su v24.18.0:
   * timeout 0 · headersTimeout 60 s · keepAliveTimeout 5 s · requestTimeout 300 s — e
   * `server.timeout` valeva 120 s fino a Node 13). La rotta `/events` deve reggere un
   * ragionamento lungo: non può dipendere da questo.
   * I numeri e le ragioni stanno in `src/http-lifecycle.mjs` (`TEMPI_SERVER_HTTP`), nello stesso
   * posto da cui li legge la prova che il battito regge oltre il vecchio muro.
   */
  const tempiDelServer = applicaTempiDelServer(server);

  /*
   * ⭐⭐⭐ 03/9 — R-01 (lanciatore doppio-clic, owner: "porta libera scelta
   * da sola"). Il legame avviene QUI, prima di costruire l'allowlist delle
   * origini del terminale sotto: quella allowlist e il log finale devono
   * vedere la porta VERA su cui il server è finito, non quella richiesta —
   * se fossero costruiti da `config.port` e la porta richiesta risultasse
   * occupata, l'origine consentita del terminale punterebbe alla porta
   * SBAGLIATA e ogni upgrade WebSocket verrebbe rifiutato in silenzio.
   * `trovaPortaLibera` (config.mjs) decide se spostarsi (porta di default)
   * o fermarsi con un errore onesto (TALOS_HARNESS_UI_PORT esplicita).
   */
  const portaAscolto = await trovaPortaLibera(config.port, {
    esplicita: config.portaEsplicita,
    tentaLegameFn: (porta) => server.listening ? { ok: true } : new Promise((risolvi) => {
      const alSuccesso = () => { server.removeListener('error', alFallimento); risolvi({ ok: true }); };
      const alFallimento = (errore) => { server.removeListener('listening', alSuccesso); risolvi({ ok: false, errore }); };
      server.once('error', alFallimento);
      server.once('listening', alSuccesso);
      server.listen(porta, config.host);
    }),
  });

  /*
   * ⭐ 03/9, R-01 — handshake per `scripts/avvia-talos.mjs`: la porta reale
   * può differire da quella richiesta (vedi sopra), quindi il lanciatore
   * non la indovina, la LEGGE da qui. Solo se il lanciatore lo chiede
   * (variabile impostata): un avvio da terminale normale non scrive nulla
   * di nuovo su disco. Migliore sforzo: se la scrittura fallisce, il server
   * parte comunque — l'handshake è una comodità per il lanciatore, non un
   * requisito del prodotto.
   */
  if (typeof process.env.TALOS_HARNESS_UI_REPORT_FILE === 'string' && process.env.TALOS_HARNESS_UI_REPORT_FILE !== '') {
    try {
      writeFileSync(process.env.TALOS_HARNESS_UI_REPORT_FILE, JSON.stringify({ host: config.host, port: portaAscolto }));
    } catch (errore) {
      console.warn('[avvio] handshake per il lanciatore non scritto:', errore.message);
    }
  }

  /*
   * ⭐⭐⭐ 28/8 — Terminale REALE (LEDGER-TERMINALE-REALE.md). Nessuna
   * porta nuova: l'upgrade WebSocket avviene sullo STESSO `server`,
   * quindi eredita lo stesso bind loopback-only di ogni altra rotta.
   *
   * ⭐⭐⭐ 05/9, W1-01 — `risolviCartella` (che tornava SEMPRE una cartella) è
   * diventato `risolviScheda`, che ha il diritto di dire **no**: un
   * `terminalId` che il server non ha creato riceve 403 e la PTY non nasce
   * nemmeno. I due registri sono montati più in alto, insieme alle rotte.
   */
  /*
   * 18/10/2026 — il CONTROLLO REMOTO (contratto v0.3, mockup v5). Spento di serie: nessun endpoint finché la persona non sceglie
   * come il telefono arriva al PC fuori casa. Le chiavi nel portachiavi del sistema, le impostazioni e l'elenco dei telefoni nella
   * cartella dei dati. Senza portachiavi o senza binding iroh il remoto lo dice («non disponibile») e il server parte lo stesso.
   */
  if (providerKeyring) {
    try {
      remoto = creaRemoto({
        keyring: providerKeyring,
        fileImpostazioni: percorsoDatiDesktop('remoto/impostazioni.json'),
        fileTelefoni: percorsoDatiDesktop('remoto/telefoni.json'),
        /* R5.12 (owner 23/10/2026 sera): le cartelle dei dispositivi col consenso del PC. Consentite a tutti: solo l'elenco ESPLICITO
           dell'amministratore (`TALOS_HARNESS_UI_PROJECT_DIRS`), mai la cartella del server che `config.mjs` usa quando l'elenco manca
           (D-REM-6: nell'app installata è quella del programma). Mai date a un dispositivo: la cartella del server, quella
           dell'eseguibile (l'app installata gira come TALOS.exe) e quella dei dati. */
        fileConsensi: percorsoDatiDesktop('remoto/consensi.json'),
        fileSegretoCartelle: percorsoDatiDesktop('remoto/segreto-cartelle'),
        /* Parità, punto 4 (owner 23/10/2026): la Chat del dispositivo gira sul PC in una cartella di serie nei dati di TALOS, consentita
           una volta; il nome è quello che il PC mostra sulla carta del consenso (inglese prima) */
        cartellaChat: percorsoDatiDesktop('remoto/Chats from devices'),
        chatImageStore, // D-5 (25/10/2026): le immagini dal dispositivo vanno al modello come quelle della finestra
        archivioAllegati, // decisione 47: il telefono nuovo manda i file nei dati di TALOS
        capacita: archivioAllegati.disponibile ? ['allegati-nei-dati'] : [], // BD9: il telefono nuovo lo sa senza provare, e con un PC vecchio resta alla strada di prima
        ...computerUse.perRemoto, // 03/11/2026: computer-use.places.* dal dispositivo; spento ⇒ niente `luoghi`
        ...evoluzione.perRemoto, // EV-1, lotto E: vuoto (il telefono si decide in EV-6)
        notifiche: registroNotifiche, // contratto «notifiche» 31/10/2026: notifications.list/seen/seen-all dal dispositivo
        cartelleAmmesse: (config.cartelleProgetto ?? []).filter((c) => c?.id !== 'default').map((c) => c.percorso),
        cartelleEscluse: [fileURLToPath(new URL('./', import.meta.url)), parse(process.execPath).dir,
          ...(process.env.TALOS_DESKTOP_DATA_DIR ? [process.env.TALOS_DESKTOP_DATA_DIR] : [])],
        chiama: creaChiamataInterna({ httpApp: app, porta: portaAscolto, gettone: gettoneDelServer }),
        sessionRegistry, iscriviConRigiocata,
        caricaIroh: caricaBindingIroh,
        /* 21/10/2026 (ripresa M09 del video): il nome che il telefono mostra per questo PC si può scegliere (`TALOS_REMOTE_PC_NAME`,
           es. un'istanza di prova «Studio PC» senza l'hostname vero); senza, resta l'hostname. Solo testo stampabile, al massimo 64. */
        nomePc: (() => {
          const scelto = String(process.env.TALOS_REMOTE_PC_NAME ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 64);
          return scelto || hostname();
        })(),
        archivi: archiviRemoto,
        avvisa: (a) => { if (a?.nuovo) avvisaRemoto('new', [`${a.nuovo} · ${new Date().toLocaleString('sv').slice(0, 16)}`]); if (a?.tipo && !String(a.tipo).startsWith('telefono-')) console.info(`[remoto] ${a.tipo}${a.motivo ? `: ${a.motivo}` : ''}`); },
        /* 24/10/2026 (fetta C del Mobile): un server col portachiavi di prova in memoria ha un'identità che rinasce a ogni avvio —
           lo dice al dispositivo all'accoppiamento, che la segna «di prova» invece di accumularla come un PC vero */
        effimero: portachiaviDiProva === true,
      });
      remoto.riprendi().catch((e) => console.warn('[remoto] non riacceso:', e?.code ?? e?.message));
    } catch (e) {
      console.warn('[remoto] non disponibile:', e?.code ?? e?.message);
    }
  }

  const terminaleWs = creaGestoreTerminaleWs({
    registro: registroTerminali,
    originiConsentite: originiDelTerminale(portaAscolto),
    risolviScheda: (terminalId) => registroSchedeTerminale.risolviPerConnessione(terminalId),
    token: gettoneDelServer, // ⭐ 04/9, W1-10
  });
  server.on('upgrade', (req, socket, head) => terminaleWs.gestisciUpgrade(req, socket, head));
  /*
   * ⛔ Due pulizie DIVERSE sullo stesso battito, e non si confondono: il
   * registro delle PTY chiude le SHELL orfane (minuti), il registro delle
   * schede dimentica le SCHEDE che nessuno tocca da un giorno. La seconda e'
   * programmata e non probabilistica di proposito — una GC che passa «a volte»
   * su un server acceso per settimane puo' non passare mai (ricerca 05/09/2026,
   * cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
   * ⛔ E cio' che viene tolto si DICE: una scheda sparita in silenzio si
   * presenta come un 403 inspiegabile alla riconnessione successiva.
   */
  const reaperTerminali = setInterval(() => {
    registroTerminali.reap();
    const { tolte, restano } = registroSchedeTerminale.dimenticaLeVecchie();
    for (const scheda of tolte) {
      console.info(`[terminali] scheda dimenticata ${scheda.terminalId} (sessione ${scheda.sessionId ?? 'nessuna'}, ${scheda.origine}): ferma da ${Math.round(scheda.fermaDaMs / 3_600_000)} h. Restano ${restano}.`);
    }
  }, MINUTI_PRIMA_DI_CHIUDERE_PTY_ORFANA * 60_000).unref();

  automationScheduler.avvia();

  let shutdownStarted = false;
  const shutdown = async (richiesta) => {
    if (shutdownStarted) return;
    shutdownStarted = true;
    /*
     * 22/12/2026: the chats are saved first. The desktop shell says how long it waits (desktop/lifecycle.mjs), anyone else gives 10 s; a remote
     * or a model that is slow to stop goes on by itself and never holds back the saving. `entro` waits for a job at most until `ms` from the start.
     */
    const inizio = performance.now(); const entroMs = richiesta?.entroMs ?? 9_500;
    const restano = (ms) => Math.max(0, inizio + ms - performance.now());
    const entro = (lavoro, ms) => { let t; return Promise.race([lavoro, new Promise((ok) => { t = setTimeout(ok, restano(ms), false); })]).finally(() => clearTimeout(t)); };
    togliGettoneSpegnimento();
    clearInterval(reaperTerminali);
    const remotoFermo = remoto?.ferma().catch(() => {}); // 18/10/2026: l'endpoint del controllo remoto si chiude col server
    /*
     * 17/12/2026 — Evolution: the activation cards run in the background and hold quota.sqlite inside a transaction while they
     * write. Before the session store closes, refuse new ones, close open cards as interrupted and wait for their real end
     * (bounded), so no rollback journal and no half-written registry stay behind. Hermes shape: base.py:4538 shutdown drain.
     */
    try {
      const attesaMassimaMs = Math.min(1_500, Math.max(0, entroMs - 3_000)); // a short closing leaves its time to the chats
      const esitoEvoluzione = await evoluzione.ferma?.({ attesaMassimaMs });
      if (esitoEvoluzione?.scaduta) console.error(`[evoluzione] spegnimento: ${esitoEvoluzione.rimasti} invii ancora in corso dopo ${attesaMassimaMs} ms`);
    } catch (errore) {
      console.error('[evoluzione] spegnimento fallito:', errore instanceof Error ? errore.message : errore);
    }
    /*
     * ⛔⛔ 05/9, W1-01 — le chiavi si fotografano PRIMA di iterare: ora le
     * schede per sessione sono molte, `chiudiForzato` cancella dalla stessa
     * Map su cui si sta iterando, e una PTY lasciata viva su Windows lascia
     * dietro di sé anche il suo `conhost` (node-pty#471). Zero PTY superstiti
     * allo shutdown, contate dal test.
     */
    for (const id of [...registroTerminali._terminali.keys()]) registroTerminali.chiudiForzato(id);
    const risorseChiuse = closeRuntimeResources('shutdown', { // every stop is called here, now; their end is awaited after the registry
      resources: [
        { stop: () => automationScheduler.ferma() },
        // F3-41b: lo scheduler si ferma PRIMA che il registro si chiuda (un passo che finisce dopo non scrive più niente)
        ...(workflowRuntime ? [{ stop: () => workflowRuntime.scheduler.ferma() }] : []),
        ...(workflowStore ? [{ close: () => workflowStore.close() }] : []),
        ...(workflowStoreAltro ? [{ close: () => workflowStoreAltro.close() }] : []),
        ...(contextRuntime ? [{ close: () => contextRuntime.close() }] : []),
        ...Object.values(localRuntimes).map((runtime) => ({ close: () => typeof runtime?.unload === 'function' ? runtime.unload() : undefined })),
        ...(chiudiRouterLocale ? [{ close: () => chiudiRouterLocale() }] : []), // router mode: the router and its children, the whole tree
      ],
      logger: console,
    });
    try { // revisione O, nota 6 (04/11/2026): gli aiutanti del computer use si spengono anche se qui sotto qualcosa lancia (`finally`)
    /*
     * ⭐ F3, onda 2 di F2 (24/09/2026), decisione 8 — il registro si chiude PRIMA di `server.close`: fence sulle operazioni
     *   nuove e flush della coda del negozio (`attendiScritture`), fino a 1 s prima dell'uscita. Un flush scaduto si DICE a log.
     *   Forma di Hermes `gateway/shutdown_flush.py` («Flush pending messages … before shutdown to prevent data loss»).
     */
    try {
      chrome?.close();
      const esito = await sessionRegistry.chiudi({ attesaMassimaMs: restano(entroMs - 1_000) });
      console.log(`[session-store] spegnimento: ${esito.scrittureAttese} scritture attese in ${esito.giri} giri${esito.scaduta ? ' — ATTENZIONE: flush scaduto, qualcosa può non essere su disco' : ''}${esito.sintesiInCorso ? ` · ${esito.sintesiInCorso} sintesi in background abbandonate` : ''}`);
    } catch (errore) {
      console.error('[session-store] chiusura del registro fallita:', errore instanceof Error ? errore.message : errore);
    }
    } finally {
    /*
     * Computer use (04/11/2026, revisione del passo 5, difetto 7): gli aiutanti nativi si spengono DOPO il registro. Prima, un compito
     *   ancora in volo durante `sessionRegistry.chiudi` riapriva l'aiutante appena spento (`apri` lo riavviava) e il processo restava
     *   orfano; ora l'aiutante spento rifiuta ogni `apri` (`chiuso`). Come Hermes, che spegne il computer use all'uscita
     *   (`tools/computer_use/tool.py:263-295`, atexit), e come la specifica MCP: chiusura su stdio = ingresso chiuso, attesa, poi la forza.
     */
    await closeRuntimeResources('shutdown', { resources: [{ close: () => chiudiTuttiGliAiutanti() }], logger: console });
    }
    // The slow ones have 4.5 s in all, as before; then the lines written while they were stopping (a turn that ends, a rename) reach the disk too.
    await entro(Promise.allSettled([risorseChiuse, remotoFermo]).then(() => resumeDiagnostics.flush()).catch(() => {}), Math.min(4_500, entroMs - 1_000));
    if (await entro(attendiScritture({ cartellaStore: config.cartellaStore }).catch(() => false), entroMs - 700) === false) console.error('[session-store] spegnimento: ATTENZIONE: flush scaduto, qualcosa può non essere su disco');
    // A deaf MCP server or a slow unload leaves no time to the flush above: the resume diagnostics get their own here, after the chats.
    await entro(resumeDiagnostics.flush().catch(() => {}), entroMs - 500);
    if (processOutputStorePromise) {
      try {await (await processOutputStorePromise).close();}
      catch {console.error('[process-output] archivio non chiuso regolarmente; le catture incomplete restano incomplete.');}
    }
    chiudiCollegamentiDelPiano();
    server.close(() => process.exit(0));
    /*
     * ⛔⛔ 24/09/2026 — `close()` DA SOLO NON CHIUDE I FLUSSI APERTI. Segnalato dalla lane mobile (stesso difetto curato sul
     *   telefono) e riprodotto qui: `tests/server-spegnimento-con-flussi-aperti.test.mjs`, con un flusso
     *   `/api/v1/sessions/:id/events` aperto il processo restava vivo oltre 6 s dopo lo stop gentile. Node
     *   (nodejs.org/api/http.html, letto il 24/09/2026): `server.close()` chiude solo le connessioni «not sending a request
     *   or waiting for a response»; `closeAllConnections()` (v18.2.0) chiude anche quelle, e va chiamata DOPO `close()`
     *   «to avoid race conditions where new connections are created between a call to this and a call to server.close».
     *   Il registro ha già fatto il flush qui sopra: chiudere le risposte vive non perde niente.
     * ⛔ `closeAllConnections` non tocca i socket passati a un altro protocollo (il WebSocket del terminale): per quelli
     *   resta la rete di sicurezza, che esce comunque dopo 2 s e lo DICE a log. `unref`: da sola non tiene vivo il processo.
     */
    server.closeAllConnections?.();
    setTimeout(() => {
      console.error('[spegnimento] connessioni ancora aperte 2 s dopo la chiusura: esco comunque (il registro ha già fatto il flush)');
      process.exit(1);
    }, 2_000).unref();
  };
  /*
   * ⭐ F3 (24/09/2026), decisione 8 — il gettone dello spegnimento gentile: casuale a ogni avvio, scritto nella cartella
   *   dei journal (`config.cartellaStore`; solo l'utente, `mode 0o600` — su Windows le ACL dell'utente) e letto da `scripts/aggiorna-4174.ps1`, che lo
   *   presenta a `POST /api/v1/admin/shutdown` PRIMA di qualunque `Stop-Process -Force`.
   */
  let gettoneSpegnimento = null;
  const fileGettoneSpegnimento = join(config.cartellaStore, `.spegnimento-gettone-${portaAscolto}`);
  /* ⭐ 09/10/2026 (bugfixer, seguito suggerito dalla review di «talos desktop») — allo spegnimento gentile il server TOGLIE il suo
     file, come Jupyter Server toglie il suo `jpserver-<pid>.json` (`ServerApp.remove_server_info_file`, «removes the …json file
     created for this server, and ignores the error raised when the file has already been removed»; letto il 09/10/2026): con
     un file per porta, l'app installata che si chiude non lascia gettoni morti a ogni porta usata. Solo se il file porta ANCORA
     il nostro gettone (un altro server sulla stessa porta, dopo di noi, avrebbe il suo). Uno stop brusco lo lascia, e il
     prossimo avvio sulla stessa porta lo riscrive. */
  const togliGettoneSpegnimento = () => {
    if (!gettoneSpegnimento) return;
    try {
      if (readFileSync(fileGettoneSpegnimento, 'utf8') === gettoneSpegnimento) unlinkSync(fileGettoneSpegnimento);
    } catch (errore) {
      if (errore?.code !== 'ENOENT') console.error('[spegnimento] gettone non tolto:', errore instanceof Error ? errore.message : errore);
    }
  };
  try {
    gettoneSpegnimento = randomBytes(32).toString('hex');
    /* Nella cartella dei journal (`config.cartellaStore`, gitignorata, dell'utente): mai accanto a `server.mjs` nel repo —
       la prima stesura ci lasciava un file non tracciato quando una prova avviava il server (misurato: `?? .spegnimento-gettone`). */
    /* ⛔⛔ 09/10/2026 (bugfixer) — UN FILE PER PORTA. Dal 07/10 (decisione owner) il 4174 e l'app installata scrivono nella
       STESSA cartella (`%APPDATA%\TALOS\sessions`), e col nome unico vinceva l'ultimo server partito: dopo un avvio dell'app,
       `aggiorna-4174.ps1` presentava al 4174 il gettone dell'app ⇒ 401 ⇒ `-Force`, cioè proprio lo stop brusco che la
       decisione 8 voleva evitare. Visto dal vivo il 09/10 alle 00:22 («(401) Non autorizzato: passo al -Force») e riprodotto
       con due server sulla stessa cartella (tests/server-spegnimento-con-flussi-aperti.test.mjs). È la forma di Jupyter Server,
       che con più istanze nella stessa cartella di runtime scrive un file per istanza (`jpserver-<pid>.json`, con porta e
       token; jupyter-server.readthedocs.io «Security», letta il 09/10/2026). Qui la chiave è la PORTA: lo script la conosce, e
       il file lasciato da un server morto si riscrive al prossimo avvio sulla stessa porta. */
    mkdirSync(config.cartellaStore, { recursive: true });
    writeFileSync(fileGettoneSpegnimento, gettoneSpegnimento, { encoding: 'utf8', mode: 0o600 });
  } catch (errore) {
    gettoneSpegnimento = null;
    console.error('[spegnimento] gettone non scritto (la rotta di spegnimento resta spenta):', errore instanceof Error ? errore.message : errore);
  }
  spegnimentoPerLaApp.gettone = gettoneSpegnimento;
  spegnimentoPerLaApp.spegniFn = shutdown;
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  // Windows asks to end the session (desktop/fine-sessione.mjs): the queue goes to disk and nothing closes. A turn at work never stops writing, so the waits are counted.
  process.on('talos:salva', (fatto) => { void attendiScritture({ cartellaStore: config.cartellaStore, giriMassimi: 20 }).then(fatto, fatto); });
  /* 01/11/2026, il PC che non dorme mentre TALOS lavora (forma con l'OK del Desktop): solo sotto il guscio, che ci ha dato il canale IPC.
     Il modo è quello delle Impostazioni («Tieni sveglio il PC», `impostazioni-pc-sveglio.mjs`), di serie «mentre lavora». Se il server
     cade, il guscio rilascia il blocco da solo all'uscita del figlio. */
  creaAvvisoSveglio({
    giriAlLavoro: () => sessionRegistry.giriAlLavoro?.() ?? 0,
    motoreInApertura: () => supervisoreLocale?.status?.()?.state === 'loading',
    modo: () => impostazioniPcSveglio.modoAdesso(),
    manda: nellAppInstallata() ? (m) => { if (process.connected) process.send(m); } : null,
  }).avvia();
  /* Avvio a mano (README, un terminale): il gettone l'ha fatto il server e nessuno lo conosce. Si stampa un BIGLIETTO, mai il gettone: monouso e da
     60 secondi, in un log non vale niente dopo l'uso (come Hermes, `mint_printed_launch_ticket`, `hermes_cli/web_routers/webapp.py:86-89`). */
  if (origineDelGettone === 'generato') {
    const link = `${indirizzoDelServer(config.host, portaAscolto)}/?${CAMPO_BIGLIETTO}=${creaBiglietto(chiaveDeiBiglietti(gettoneDelServer))}`;
    const secondi = DURATA_BIGLIETTO_MS / 1000;
    console.log(`Open this link within ${secondi} seconds, it works once: ${link}`);
    console.log(`Apri questo link entro ${secondi} secondi, vale una volta sola: ${link}`);
  }
  console.log(`Harness UI disponibile su ${indirizzoDelServer(config.host, portaAscolto)}`);
  /*
   * 13/10/2026 (bugfixer, C1) — QUALE KERNEL: una riga, e un avviso quando non è l'adattatore desktop (`src/kernel-caricato.mjs`).
   * Tre volte un server di prova è rimasto per giorni sul kernel di base senza dirlo. Si guarda il modulo CARICATO (lo stesso
   * specifier dell'adattatore del runtime: la cache dei moduli lo restituisce, non lo ricarica); non si aspetta e non blocca.
   */
  void (async () => {
    const percorso = config.ownerRuntimeModule ?? null;
    let modulo = null; let erroreKernel = null;
    if (percorso) { try { modulo = await import(pathToFileURL(percorso).href); } catch (errore) { erroreKernel = errore; } }
    const kernel = descriviKernelCaricato({ percorso, modulo, errore: erroreKernel, daVariabile: !KERNEL_DI_SERIE_DESKTOP.applicato && Boolean(process.env.TALOS_OWNER_RUNTIME_MODULE?.trim()) });
    (kernel.avviso ? console.error : console.log)(kernel.riga);
  })();
  /*
   * ⭐ P0 · punto 7: si stampa ciò che il server ha DAVVERO (rilettura, non ciò che gli abbiamo
   * chiesto) più il failsafe attivo. Sono i due numeri che servono quando qualcuno segnala «si è
   * fermato da solo»: senza, la diagnosi ricomincia dalla lettura del codice.
   */
  console.log(`[tempi] socket ${tempiDelServer.timeout === 0 ? 'senza scadenza' : `${tempiDelServer.timeout} ms`} · keep-alive ${tempiDelServer.keepAliveTimeout} ms · intestazioni ${tempiDelServer.headersTimeout} ms · richiesta ${tempiDelServer.requestTimeout} ms · silenzio del fornitore ${leggiInattivitaGenerazioneMs() === 0 ? 'nessun limite' : `${Math.round(leggiInattivitaGenerazioneMs() / 60_000)} min`}`);
  /*
   * ⭐⭐⭐ 02/09 — stesso principio di `hermes doctor`/`claude doctor`
   * (ricerca fatta lo stesso giorno, vedi
   * `.claude/DOSSIER-RICERCA-RESILIENZA-SERVER-2026-09-02.md`): un
   * processo vivo (`/api/v1/health` 200) non vuol dire un processo che fa
   * il suo lavoro. Questo controllo esisteva già (`doctor.mjs`), ma prima
   * di oggi nessuno lo chiamava finché l'owner non apriva Settings →
   * Doctor a mano. Qui gira UNA volta all'avvio, best-effort (un
   * fallimento qui non deve mai impedire al server di partire), e mette
   * a log — non solo nella UI — esattamente i due problemi che il
   * riavvio di oggi ha trovato nel modo peggiore (un utente reale che
   * riceve un errore): il runtime agente non configurato, e sessioni
   * scartate al ripristino.
   */
  /*
   * ⭐ Corsia SCRATCH, 24/09/2026 — la pulizia della radice dei temporanei (src/scratch.mjs) parte
   * QUI, dopo che il server ascolta, e NON si attende: è asincrona, non lancia mai, e al massimo una
   * volta l'ora fra processi (file-timbro). Toglie le voci il cui sottoalbero è fermo da 24 ore, più i
   * residui storici fuori radice (talos-doctor-/talos-git-msg-/talos-avvio- in TEMP, avvio-* nella
   * cartella dati del desktop). Come Hermes (`hermes_constants.py:1234-1248`).
   */
  void avviaPuliziaScratch();
  void scaldaSdkDopoLAvvio({ configurato: (id) => id === 'chatgpt' ? accessoChatgpt?.stato?.()?.collegato === true : providerStore.hasKey(id) }).catch(() => {}); // the first message then waits for no SDK
  diagnosiFn().then((esito) => {
    /*
     * ⛔ `configurato:false` (nessun modulo indicato) è quanto ha rotto
     * OGNI giro oggi — severità alta. `configurato:true` ma
     * `pronto:false` è più stretto (di solito solo il catalogo task
     * opzionale, verificato dal vivo il 02/09: talosLavora ha continuato
     * a funzionare con questa stessa combinazione) — severità bassa,
     * mai la stessa frase allarmante dell'altro caso.
     */
    if (esito.ownerRuntime && !esito.ownerRuntime.configurato) {
      console.error(`[doctor] ATTENZIONE all'avvio: TALOS_OWNER_RUNTIME_MODULE non è impostata — ogni giro reale (sessione nuova o ripresa) fallirà finché non è risolto.`);
    } else if (esito.ownerRuntime && !esito.ownerRuntime.pronto) {
      console.error(`[doctor] avviso all'avvio (non blocca l'uso normale): ${esito.ownerRuntime.dettaglio}`);
    }
    if (esito.sessioniPersistenza?.corrotte?.length > 0) {
      console.error(`[doctor] ATTENZIONE all'avvio: ${esito.sessioniPersistenza.corrotte.length} sessione/i corrotta/e al ripristino: ${esito.sessioniPersistenza.corrotte.join(', ')}`);
    }
  }).catch((error) => {
    console.error('[doctor] controllo all\'avvio non riuscito (non blocca il server):', error instanceof Error ? error.message : error);
  });
}

const direct = process.argv[1]
  && pathToFileURL(process.argv[1]).href === import.meta.url;
if (direct) {
  startServer().catch((error) => {
    console.error('Harness UI non avviabile: controlla configurazione e file locali');
    console.error('[avvio] causa reale:', error instanceof Error ? (error.stack || error.message) : error);
    process.exitCode = 1;
    /* 29/10/2026: `exitCode` da solo non basta — timer e sorveglianze già aperti tenevano vivo il processo, e sul 4174 cinque avvii
       falliti («porta in uso») erano ancora lì ore dopo. Si esce dal richiamo di una scrittura su stderr, quando le righe sopra
       sono già passate (doc Node «A note on process I/O»: su Unix le pipe sono asincrone, `process.exit()` le può troncare); il
       timer è la riserva e non tiene vivo niente. */
    process.stderr.write('', () => process.exit(1));
    setTimeout(() => process.exit(1), 2000).unref();
  });
}
