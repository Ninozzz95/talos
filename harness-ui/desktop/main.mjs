import { spawn } from 'node:child_process';
import { release } from 'node:os';
import { rispondiPreparazione } from './bolla-finestra.mjs';
import { creaGuscioHud } from './geometria-computer-use.mjs';
import { windowsVecchio } from './segno-finestra.mjs';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeTheme, net, powerMonitor, powerSaveBlocker, screen, session, shell, Tray, WebContentsView } from 'electron';
import { migraPreferenzeOrigine } from './preferenze-origine.mjs';
import { bollaAccesa, creaBolla } from './bolla-finestra.mjs'; // FE-066, la bolla del computer use (03/11/2026)
import { creaDisegniComputerUse } from './disegni-computer-use.mjs'; // owner 28/12/2026: bolla e segno solo mentre un compito è in corso
import { creaSegnoFinestre } from './segno-finestra.mjs'; // FE-070, il cursore di TALOS e il bordo: una finestra trasparente per schermo (05/11/2026)
import { creaScansa } from './scansa-finestra.mjs'; // sopra-talos (giudice v3146 b): la principale si scansa durante il computer use
import { creaPcSveglio } from './pc-sveglio.mjs'; // il PC non dorme mentre TALOS lavora (01/11/2026, forma con l'OK del Desktop)
import { aggiornamentiSpentiDallAmbiente, creaAggiornatore } from './aggiornamenti.mjs';
import { applicaPreferenzeIniziali } from './preferenze-iniziali.mjs'; // 0.2.2 (SignPath): le due scelte dell'installatore, una volta sola
import { leggiFonteDiProva } from './fonte-aggiornamenti.mjs';
import { azioneAggiornamenti, copioneStato, statoPerLaPagina } from './canale-aggiornamenti.mjs';
import { copioneGpu, statoGpuPerLaPagina } from './canale-gpu.mjs'; // Galaxy V2 L8: GPU o software, per «Automatico» (Minimal sui PC deboli)
import { creaCicloDiVita, TETTO_CHIUSURA_MS } from './lifecycle.mjs';
import { COPIONE_COLORI, creaAttesaForma, documentoDellApp, leggiForma, salvaForma } from './forma-avvio.mjs'; // AVVIO FULMINE (20/12/2026): la finestra prima del server
import { motoreAllAvvio, potaCacheCodice } from './motore-avvio.mjs';
import { ascoltaPronto, attendiServer } from './salute-figlio.mjs';
import { leggiStatoFinestra, salvaStatoFinestra } from './window-state.mjs';
import { coloriDellaBarra, puntoDelMenu } from './barra-finestra.mjs';
import { PARTIZIONE_ARTEFATTI, chiudiRetePagineRese, consegnaGettoneArtefatti, creaFinestreArtefatto, gestisciRichiestaArtefatto, isolaPagineRese, sorvegliaAnteprime } from './finestra-artefatto.mjs'; // 0.2.1-ART D1: «Apri» di un artefatto (09/11/2026)
import { copioneSegnala, etichettaSegnala } from './segnalazione.mjs'; // «Segnala un problema» (owner 29/10/2026)
import { EVOLUZIONE_NEL_GUSCIO, apribileNelBrowserDelSistema, consegnaSegreti, creaAvvioFiglio, rimandoConsentito, navigazioneCorniceConsentita, risolviPercorsi, scegliPortaPersistente, urlIngresso, validaHandshake } from './runtime.mjs';
import { creaRegistro } from './log.mjs';
import { creaFineSessione } from './fine-sessione.mjs';
import { desktopProfile } from './profile.mjs';
import { migraDatiBrowser } from './migrazione-browser.mjs';
import { creaGettoneFinestraPC, posaIntestazioneFinestraPC } from './finestra-pc.mjs'; // EV-1, lotto E: il terzo gettone, della finestra di questo PC
import { collegaCancellazione, gettoneDiProva } from './gettone-di-prova.mjs'; // interruttore C, solo di prova (giudice v2842, 28/11/2026)

const packageMetadata = JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8'));
const profile = desktopProfile({ metadata: packageMetadata, env: process.env, appData: app.getPath('appData'), localAppData: process.env.LOCALAPPDATA });
app.setName(profile.name);
if (process.platform === 'win32') app.setAppUserModelId(profile.appId);
// Set both paths before the single-instance lock and before Chromium creates a session.
/*
 * ⛔ Owner, 24/09/2026 — la sessione di Chromium passa da Roaming a %LOCALAPPDATA%\<nome>\browser (profile.mjs). Al
 *   primo avvio si migra (desktop/migrazione-browser.mjs): solo le voci di Chromium, mai sovrascrivendo, e se qualcosa
 *   è occupato si rimette a posto e questo avvio resta sulla cartella vecchia. `app.setPath` vuole la cartella già
 *   esistente (Electron docs/api/app.md). Nei rami di pulizia (disinstallazione) non si sposta niente.
 */
const PULIZIA_IN_CORSO = process.argv.includes('--talos-pulizia-dati') || process.argv.includes('--talos-pulizia-scratch');
const migrazioneBrowser = PULIZIA_IN_CORSO ? { cartella: profile.sessionData, stato: 'saltata' }
  : migraDatiBrowser({ da: profile.sessionDataPrecedente, a: profile.sessionData });
mkdirSync(profile.dataDir, { recursive: true });
mkdirSync(migrazioneBrowser.cartella, { recursive: true });
app.setPath('userData', profile.dataDir);
app.setPath('sessionData', migrazioneBrowser.cartella);
app.commandLine.appendSwitch('ignore-gpu-blocklist');
/* 0.2.2, giro di sicurezza 3 (N1): ogni pagina resa ha un processo suo, così una che cade non porta via le altre (finestra-artefatto.mjs) */
isolaPagineRese(app.commandLine);
/*
 * ⛔ Owner 12/10/2026, «Sì, segue il sistema»: qui c'era `appendSwitch('lang', 'it')`, dal primo guscio (12/09, prima della fase
 *   della lingua). Forzava Chromium in italiano su OGNI Windows ⇒ `navigator.languages` era sempre `['it']` e l'interfaccia,
 *   che senza una scelta salvata negozia da lì (`frontend/src/components/lingua.js`, `risolviLingua`), partiva in italiano anche
 *   su un sistema inglese. Senza la forzatura Chromium prende la lingua di Windows: inglese ovunque, italiano se il sistema è
 *   italiano (stessa regola dell'installer). NON rimetterla: lo controlla `tests/lingua-del-sistema.test.mjs`.
 */
/*
 * ⛔ (16/09/2026) — LA PULIZIA ALLA DISINSTALLAZIONE (bug 2, gamba 2b). L'uninstaller lancia
 * `TALOS.exe --talos-pulizia-dati` con ExecWait PRIMA di cancellare i file, SOLO se l'utente ha
 * chiesto di eliminare dati e chiavi. Qui si esegue la routine (src/pulizia-dati.mjs, spedita
 * col pacchetto: vedi staging di prepara-pacchetto.mjs) e si esce col suo codice: 0 = tutto
 * pulito, non-0 = fallimento onesto che l'uninstaller mostra e che gli impedisce di cancellare
 * i dati (una pulizia a metà non si nasconde). Il ramo sta PRIMA del lock a istanza singola e
 * di qualunque finestra: questa non è una sessione, è una pulizia — e deve poter girare anche
 * se un'altra istanza fosse rimasta appesa.
 */
if (profile.preview && process.argv.includes('--talos-pulizia-dati')) {
  console.error('La preview non esegue la pulizia dei dati o delle credenziali di TALOS Desktop.');
  app.exit(1);
} else if (process.argv.includes('--talos-pulizia-dati')) {
  void (async () => {
    try {
      const percorsi = risolviPercorsi({ appPath: app.getAppPath(), isPackaged: app.isPackaged, resourcesPath: process.resourcesPath });
      const { puliziaDatiDesktop } = await import(pathToFileURL(join(percorsi.root, 'src', 'pulizia-dati.mjs')).href);
      const esito = await puliziaDatiDesktop({ delPacchetto: () => app.isPackaged }); // 0.2.4 B1, round 2: the installed app's keychain namespace only from the package (Electron app.isPackaged)
      app.exit(esito.ok ? 0 : 1);
    } catch (errore) {
      console.error('Pulizia dati non riuscita: ' + (errore?.message ?? errore));
      app.exit(1);
    }
  })();
} else if (process.argv.includes('--talos-pulizia-scratch')) {
  /*
   * ⛔ Owner, 24/09/2026 — alla disinstallazione la radice dei temporanei si toglie SEMPRE (installer.nsh la chiama
   *   fuori dalla scelta sui dati). La toglie Node e non `RMDir /r` di NSIS: il `myDelete` di NSIS
   *   (Source/exehead/util.c) scende in ogni cartella con FILE_ATTRIBUTE_DIRECTORY, giunzioni comprese, mentre
   *   `fs.rmSync` di Node 24 toglie la giunzione senza toccare il bersaglio (misurato il 23/09/2026). Solo la radice:
   *   mai le cartelle sopra, che possono essere dell'utente. Esce 1 se non ci riesce (l'uninstaller non ne dipende).
   */
  try {
    rmSync(profile.scratchDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    app.exit(0);
  } catch (errore) {
    console.error('Pulizia dei temporanei non riuscita: ' + (errore?.code ?? errore?.message ?? errore));
    app.exit(1);
  }
} else if (!app.requestSingleInstanceLock()) app.exit(0);
else avviaGuscio();

function avviaGuscio() {
  const dataDir = app.getPath('userData');
  mkdirSync(dataDir, { recursive: true });
  const fileStato = join(dataDir, 'window-state.json');
  const fileRegistro = join(dataDir, 'registro.log');
  const token = randomBytes(32).toString('hex');
  const segreti = Object.entries(process.env).filter(([k]) => /TOKEN|KEY|SECRET|PASSWORD/i.test(k)).map(([, v]) => v);
  const registro = creaRegistro(fileRegistro, [token, ...segreti]);
  /* Interruttore C, SOLO DI PROVA (giudice v2842): con `TALOS_PROVE_GETTONE_FILE` e la cartella dati sotto C:\T\ il gettone di QUESTA istanza
     va in quel file e se ne va a ogni uscita; spento di serie, nel prodotto nessun file (gettone-di-prova.mjs) */
  collegaCancellazione({ app, cancella: gettoneDiProva({ gettone: token, registro: riga => registro.scrivi(riga) }).cancella });
  /* 0.2.2 (SignPath): le scelte dell'installatore (aggiornamenti automatici, catalogo pubblico dei modelli), lette UNA volta e SOLO dalla
     cartella dell'utente, PRIMA che partano l'aggiornatore e il server che le leggono (`preferenze-iniziali.mjs`, regole del giudice v1313). */
  try {
    const iniziali = applicaPreferenzeIniziali({ cartellaUtente: dataDir });
    if (iniziali.esito !== 'nessuno') registro.scrivi('Preferenze dell’installazione: ' + JSON.stringify(iniziali));
  } catch (errore) { registro.scrivi('Preferenze dell’installazione non lette: ' + (errore?.code ?? errore?.message ?? errore)); }
  if (migrazioneBrowser.stato === 'migrata' || migrazioneBrowser.stato === 'rimandata') {
    const { stato, cartella, spostate, copiate, lasciate, errori } = migrazioneBrowser;
    registro.scrivi('Dati del browser interno: ' + JSON.stringify({ stato, cartella, spostate, copiate, lasciate, errori }));
  }
  /*
   * ⛔ Corsia SCRATCH, 24/09/2026 — l'handshake nasce sotto la radice dei temporanei (profile.scratchDir), non
   *   più nella cartella dati in Roaming, dove ogni crash lasciava un `avvio-*` per sempre (3 trovate il 23/09).
   *   Le vecchie le toglie la pulizia all'avvio del server (src/scratch.mjs, dopo 24 ore di silenzio).
   */
  mkdirSync(profile.scratchDir, { recursive: true });
  const cartellaHandshake = mkdtempSync(join(profile.scratchDir, 'avvio-'));
  const figli = new Set();
  const pcSveglio = creaPcSveglio({ blocker: powerSaveBlocker, registro: riga => registro.scrivi(riga) });
  let finestra = null; let vassoio = null; let base = null;
  const scansa = creaScansa({ finestra: () => finestra, registro: riga => registro.scrivi(riga) });
  let staUscendo = false; let uscitaPronta = false; let dialogoAperto = false;
  let generazione = 0; let generazioneMostrata = 0; let attesaForma = null; // of the window in `finestra`
  let riverificaMotore = null; const fileForma = join(dataDir, 'forma-avvio.json');
  let restaNelVassoio = leggiStatoFinestra(fileStato).restaNelVassoio;
  let motoreLocalePreferito = leggiStatoFinestra(fileStato).motoreLocale;
  let cambioMotoreInCorso = false;
  const attendi = ms => new Promise(r => setTimeout(r, ms));
  /* FE-066: la seconda finestra, accesa da `disegni` durante un compito, o sempre con `--talos-bolla` per le prove (bolla-finestra.mjs) */
  const bolla = creaBolla({ accesa: bollaAccesa(process.argv), BrowserWindow, globalShortcut, screen, registro: riga => registro.scrivi(riga),
    riduciChat: () => { if (finestra && !finestra.isDestroyed() && finestra.isVisible()) finestra.minimize(); },
    portaDavanti: () => portaDavanti(), filePosto: join(dataDir, 'bolla.json'), lingua: () => app.getLocale(), quandoPronta: () => segno.bollaPronta() });
  /* FE-070: il segno del computer use, con lo stesso cancello della bolla; su Windows prima della 2004 niente finestre, e lo dice la bolla (segno-finestra.mjs) */
  const segno = creaSegnoFinestre({ accesa: bollaAccesa(process.argv), BrowserWindow, screen, registro: riga => registro.scrivi(riga),
    postaNellaBolla: messaggio => bolla.posta(messaggio),
    /* giudice v1790: il segno smette di vedersi ⇒ il server lo sa (child-bootstrap.mjs) e l'aiutante riaccende il suo cursore al prossimo avvio.
       Giro 5 della bolla: anche quando torna a vedersi (primo battito di ogni schermo), e il prossimo aiutante parte senza il suo cursore */
    quandoCambia: acceso => { for (const h of figli) if (h.proc.connected) h.proc.send({ tipo: 'segno', acceso, finestre: segno.finestre() }, () => {}); },
    /* riga 311 (owner 20/12): la X della pillola. Il preload minimo chiama `talosTela.togli()`; il segno controlla mittente e tela viva, poi i server svuotano
       la tela con la stessa `cancellaTutto` di Esc e Stop (`src/computer-use/tela.mjs`) */
    ipcMain, togliTela: () => { for (const h of figli) if (h.proc.connected) h.proc.send({ tipo: 'tela-togli' }, () => {}); } });
  /* owner 28/12/2026 («Interruttore, acceso»): a riposo né finestre né scorciatoia; la voce del vassoio segue */
  const disegni = creaDisegniComputerUse({ bolla, segno, registro: riga => registro.scrivi(riga), alCambio: () => { if (vassoio && !staUscendo) creaMenu(); } });

  /*
   * ⭐ 01/10/2026 — L'AGGIORNAMENTO AUTOMATICO (owner: «seamless, automatizzato e user friendly», come Codex, Hermes e Claude).
   *   Il lavoro sta in `aggiornamenti.mjs` (ricerca della release desktop, manifesto firmato Ed25519, electron-updater) e il
   *   canale con la pagina in `canale-aggiornamenti.mjs`. Qui solo i fili: SOLO nell'app impacchettata e mai nella preview
   *   (owner: «solo l'app vera»), electron-updater caricato a richiesta, la rete di Chromium (`net.fetch`, proxy di sistema),
   *   le impostazioni in `aggiornamenti.json` accanto alle altre del guscio.
   */
  const gettoneAggiornamenti = randomBytes(24).toString('hex');
  /* 0.2.1-ART D1 (09/11/2026): «Apri» di un artefatto chiede la finestra con un gettone suo, come gli aggiornamenti (finestra-artefatto.mjs) */
  const gettoneArtefatti = randomBytes(24).toString('hex');
  /* EV-1, lotto E: il gettone della finestra di questo PC, solo su stdin al figlio e come intestazione della cornice principale (finestra-pc.mjs) */
  const gettoneFinestraPC = EVOLUZIONE_NEL_GUSCIO ? creaGettoneFinestraPC() : null; // spenta: nessun gettone (revisione fusione 029, punto 1)
  const finestreArtefatto = creaFinestreArtefatto({ BrowserWindow, sessione: () => session.fromPartition(PARTIZIONE_ARTEFATTI),
    registro: riga => registro.scrivi(riga), icona: join(app.getAppPath(), 'assets', 'talos.png'), lingua: () => app.getLocale() });
  const fileAggiornamenti = join(dataDir, 'aggiornamenti.json');
  const motivoAggiornamentiSpenti = profile.preview ? 'preview' : !app.isPackaged ? 'sviluppo' : null;
  let aggiornatore = null; let avvisoAggiornamentoNascosto = false;
  const impostazioniAggiornamenti = {
    leggi: () => { try { return JSON.parse(readFileSync(fileAggiornamenti, 'utf8')); } catch { return null; } },
    scrivi: (valore) => {
      const temporaneo = fileAggiornamenti + '.tmp';
      writeFileSync(temporaneo, JSON.stringify(valore, null, 2));
      renameSync(temporaneo, fileAggiornamenti);
    },
  };
  function inviaStatoAggiornamenti() {
    if (!finestra || finestra.isDestroyed() || !documentoDellApp(finestra.webContents, base)) return; // mai alla forma d'avvio: qui dentro c'è un gettone
    const dati = statoPerLaPagina(aggiornatore?.stato() ?? { versioneAttuale: app.getVersion() },
      { attivo: Boolean(aggiornatore), motivoSpento: motivoAggiornamentiSpenti ?? 'non-avviato', gettone: gettoneAggiornamenti, nascosto: avvisoAggiornamentoNascosto });
    finestra.webContents.executeJavaScript(copioneStato(dati), true).catch(() => { /* pagina non ancora pronta: la rimanda did-finish-load */ });
  }
  /* Galaxy V2, lotto 8: la pagina sa se Chromium compone con la GPU o in software (solo `gpu_compositing`, canale-gpu.mjs). Lo stato è
     buono solo dopo `gpu-info-update` (documentazione di Electron, `app.getGPUFeatureStatus`): si manda al caricamento e a ogni aggiornamento. */
  function inviaStatoGpu() {
    if (!finestra || finestra.isDestroyed() || !documentoDellApp(finestra.webContents, base)) return;
    let stato = null; try { stato = app.getGPUFeatureStatus?.() ?? null; } catch { stato = null; }
    finestra.webContents.executeJavaScript(copioneGpu(statoGpuPerLaPagina(stato)), true).catch(() => { /* pagina non ancora pronta: la rimanda did-finish-load */ });
  }
  app.on('gpu-info-update', () => inviaStatoGpu());
  async function avviaAggiornatore() {
    if (motivoAggiornamentiSpenti) { registro.scrivi('Aggiornamenti automatici spenti: ' + motivoAggiornamentiSpenti + '.'); return; }
    try {
      const { default: pacchetto } = await import('electron-updater');
      const updater = pacchetto.autoUpdater;
      updater.logger = {
        info: (m) => registro.scrivi('[aggiornamenti] ' + m), warn: (m) => registro.scrivi('[aggiornamenti] ' + m),
        error: (m) => registro.scrivi('[aggiornamenti] ' + m), debug: () => {},
      };
      /* Passo 4 (owner 02/10/2026, «File solo nella build di prova»): la build di prova del CI porta nelle risorse la fonte locale e la
         chiave di prova; la build vera non ce l'ha (`distribuisci.mjs` si ferma se la trova). Un file malformato ferma l'aggiornatore. */
      const fonteDiProva = leggiFonteDiProva(process.resourcesPath);
      if (fonteDiProva) registro.scrivi('Aggiornamenti: FONTE DI PROVA ' + fonteDiProva.api + ' (build di prova del CI, mai una release).');
      aggiornatore = creaAggiornatore({
        updater, fetch: (indirizzo, opzioni) => net.fetch(indirizzo, opzioni),
        ...(fonteDiProva ? { fonte: { api: fonteDiProva.api, download: fonteDiProva.download }, repo: fonteDiProva.repo } : {}),
        chiavePubblica: fonteDiProva?.chiavePubblica ?? readFileSync(join(app.getAppPath(), 'assets', 'aggiornamenti-pubblica.pem'), 'utf8'),
        versioneAttuale: app.getVersion(), impostazioni: impostazioniAggiornamenti,
        spentiDallAmbiente: aggiornamentiSpentiDallAmbiente(process.env), // 0.2.2: `TALOS_DESKTOP_AGGIORNAMENTI=off`
        registra: (dove, errore) => registro.scrivi('Aggiornamenti (' + dove + '): ' + (errore?.message ?? errore)),
        notifica: () => inviaStatoAggiornamenti(),
      });
      aggiornatore.avvia();
    } catch (errore) { registro.scrivi('Aggiornatore non avviato: ' + (errore?.message ?? errore)); }
    inviaStatoAggiornamenti();
  }
  function eseguiAzioneAggiornamenti(richiesta) {
    if (richiesta.azione === 'nascondi') avvisoAggiornamentoNascosto = true; // fino al prossimo avvio (owner)
    else if (!aggiornatore) registro.scrivi('Azione aggiornamenti senza aggiornatore: ' + richiesta.azione + '.');
    else if (richiesta.azione === 'controlla') void aggiornatore.controlla({ manuale: true });
    else if (richiesta.azione === 'riavvia') aggiornatore.riavviaOra();
    else if (richiesta.azione === 'automatici') aggiornatore.impostaAutomatici(richiesta.acceso);
    inviaStatoAggiornamenti();
  }

  function salva() {
    try {
      const stato = finestra && !finestra.isDestroyed()
        ? { ...finestra.getNormalBounds(), massimizzata: scansa.massimizzata() ?? finestra.isMaximized() }
        : leggiStatoFinestra(fileStato);
      salvaStatoFinestra(fileStato, { ...stato, restaNelVassoio, motoreLocale: motoreLocalePreferito });
    } catch { registro.scrivi('Impossibile salvare la posizione della finestra.'); }
  }

  async function fermaFiglio(handle) {
    if (!handle || handle.terminato) return;
    if (handle.chiusura) return handle.chiusura;
    handle.chiusura = new Promise(resolve => {
      const fine = () => { clearTimeout(forza); resolve(); };
      const forza = setTimeout(() => { try { handle.proc.kill(); } catch { /* già uscito */ } }, TETTO_CHIUSURA_MS);
      handle.proc.once('exit', fine);
      handle.proc.once('error', fine);
      if (handle.proc.connected) handle.proc.send({ tipo: 'chiudi' }, errore => {
        if (errore) { try { handle.proc.kill(); } catch { /* già uscito */ } }
      });
      else { try { handle.proc.kill(); } catch { fine(); } }
    });
    return handle.chiusura;
  }

  /* la porta risponde, l'applicazione no: la pagina si carica già adesso, il resto aspetta «pronto»; se non riesce, si riprova lì */
  function portaAperta(indirizzo) {
    base = indirizzo;
    void (async () => { await app.whenReady(); creaFinestra(); if (finestra && !staUscendo) await caricaPagina(); })().catch(() => registro.scrivi('Pagina non caricata alla porta aperta: si riprova a servizio pronto.'));
  }

  async function salute(handle) {
    const indirizzo = await attendiServer({ handle, token, fermo: () => staUscendo, portaAperta });
    if (indirizzo) base = indirizzo;
    return indirizzo !== null;
  }

  async function apriRegistro() {
    const errore = await shell.openPath(fileRegistro);
    if (errore) await dialog.showMessageBox({ type: 'error', title: 'TALOS', message: 'Non riesco ad aprire il registro.', detail: 'Puoi leggerlo in ' + fileRegistro, buttons: ['Chiudi'] });
  }

  async function mostraErrore(dettaglio) {
    if (dialogoAperto || staUscendo) return;
    dialogoAperto = true;
    try {
      await app.whenReady(); // il server parte prima di Electron: un guasto può arrivare quando i dialoghi non ci sono ancora
      let risposta;
      do {
        risposta = (await dialog.showMessageBox({ type: 'error', title: 'TALOS', message: 'TALOS non riesce ad avviare il servizio locale.',
          detail: dettaglio ?? 'I tentativi automatici sono terminati. Puoi riprovare oppure aprire il registro per vedere che cosa è successo.',
          buttons: ['Riprova', 'Apri il registro', 'Esci'], defaultId: 0, cancelId: 2, noLink: true })).response;
        if (risposta === 1) await apriRegistro();
      } while (risposta === 1 && !staUscendo);
      dialogoAperto = false;
      if (!staUscendo && risposta === 0) await ciclo.riprova();
      else if (!staUscendo) app.quit();
    } catch { registro.scrivi('Impossibile mostrare il messaggio di errore.'); app.quit(); }
    finally { dialogoAperto = false; }
  }

  const hud = creaGuscioHud({ bolla, segno, abilitato: proc => !staUscendo && ciclo.handle()?.proc === proc
    && process.platform === 'win32' && !windowsVecchio(process.platform, release()) });
  const ciclo = creaCicloDiVita({
    avviaFiglio: async () => {
      await Promise.all([...figli].filter(h => h.chiusura).map(h => h.chiusura));
      if (staUscendo) throw new Error('Chiusura in corso.');
      const percorsi = risolviPercorsi({ appPath: app.getAppPath(), isPackaged: app.isPackaged, resourcesPath: process.resourcesPath, harnessDir: process.env.TALOS_DESKTOP_HARNESS_DIR });
      const { motoreLocale, riverifica } = await motoreAllAvvio({ file: join(dataDir, 'motore-avvio.json'), percorsi, preferenza: motoreLocalePreferito, versione: app.getVersion() });
      riverificaMotore = riverifica;
      if (motoreLocale) registro.scrivi('Motore locale: ' + JSON.stringify(motoreLocale));
      if (!existsSync(percorsi.server)) throw new Error('Il servizio locale manca dal pacchetto.');
      const port = await scegliPortaPersistente(join(dataDir, 'desktop-origin.json'), {
        portaManuale: process.env.TALOS_HARNESS_UI_PORT,
        migra: async (da, a) => { await app.whenReady(); return migraPreferenzeOrigine(da, a, { WebContentsView, sessione: session.defaultSession }); },
        registro: riga => registro.scrivi(riga),
      });
      if (staUscendo) throw new Error('Chiusura in corso.');
      /* Corsia SCRATCH: un'app aperta da giorni può vedersi togliere la cartella dalla pulizia di un ALTRO processo
         (24 ore senza scritture): si ricrea prima di ogni figlio, o il nuovo handshake non avrebbe dove scriversi. */
      mkdirSync(cartellaHandshake, { recursive: true });
      const reportFile = join(cartellaHandshake, 'figlio-' + (++generazione) + '.json');
      const avvio = creaAvvioFiglio({ execPath: process.execPath, percorsi, port, token, reportFile, dataDir, scratchDir: profile.scratchDir, motoreLocale, keyringScope: profile.keyringScope, installata: app.isPackaged, versione: app.getVersion(), segnoAcceso: segno.acceso(), segnoFinestre: segno.finestre(), gettoneFinestraPC });
      for (const avviso of avvio.avvisi) registro.scrivi(avviso); // L3-8: una variabile del kernel ereditata e ignorata si dice
      avvio.options.env.TALOS_CACHE_CODICE = join(dataDir, 'cache-codice', app.getVersion()); // la legge e la toglie child-bootstrap.mjs
      const proc = spawn(avvio.command, avvio.args, avvio.options);
      const pronto = ascoltaPronto(proc);
      consegnaSegreti(proc, avvio);
      const handle = { proc, pronto, port, reportFile, generazione, terminato: false, get exitCode() { return proc.exitCode; } };
      figli.add(handle);
      /* il server dice { tipo: 'sveglio', acceso } quando i giri al lavoro passano da 0 a 1 e da 1 a 0; vale solo questo figlio */
      pcSveglio.nuovoFiglio(proc);
      proc.on('message', messaggio => {
        pcSveglio.messaggio(proc, messaggio);
        void hud.ricevi(proc, messaggio);
        rispondiPreparazione(proc, messaggio, () => process.platform === 'win32' && !windowsVecchio(process.platform, release())
          && ciclo.handle() === handle && bolla.protezioneAttiva());
        /* giro 5 della bolla: il server dice quando un suo aiutante gira col SUO cursore; finché uno qualunque dei figli sì, il segno non si mostra (mai due) */
        if (messaggio?.tipo === 'segno-aiutante') segno.aiutante(messaggio.conCursore, handle);
        if (messaggio?.tipo === 'tela') segno.tela(messaggio.viva === true, handle); // riga 311: la X prende il clic solo con una tela viva
        disegni.messaggio(proc, messaggio); // un compito comincia o finisce, o la persona spegne i disegni
        scansa.messaggio(proc, messaggio); // sopra-talos: il server lavora sullo schermo, la principale si scansa
      });
      const uscita = registro.canale(); const errori = registro.canale();
      proc.stdout.on('data', chunk => uscita.scrivi(chunk)); proc.stderr.on('data', chunk => errori.scrivi(chunk));
      proc.once('close', () => { uscita.fine(); errori.fine(); });
      const terminato = codice => {
        handle.terminato = true; figli.delete(handle);
        segno.aiutante(false, handle); // il suo aiutante esce con lui
        segno.tela(false, handle); // e la sua tela con lui
        hud.uscito(proc); disegni.figlioUscito(proc, ciclo.handle() === handle);
        scansa.figlioUscito(proc); // un server caduto a metà compito non può più rimetterla
        pcSveglio.figlioUscito(proc); // un server caduto col blocco preso non può più dire «spento»
        registro.scrivi('Servizio locale terminato (' + (codice ?? 'errore') + '), generazione ' + handle.generazione + '.');
        if (ciclo.handle() === handle) ciclo.figlioUscito(codice);
      };
      proc.once('exit', terminato);
      proc.once('error', errore => { registro.scrivi('Avvio figlio fallito: ' + (errore.code ?? 'errore')); terminato(null); });
      registro.scrivi('Servizio locale avviato: pid ' + proc.pid + ', porta ' + port + ', generazione ' + generazione + '.');
      return handle;
    },
    uccidiFiglio: fermaFiglio, attendiSalute: salute,
    onStato: (stato, dettaglio) => {
      registro.scrivi('Stato: ' + stato + ' ' + (dettaglio ? JSON.stringify(dettaglio) : ''));
      if (vassoio) creaMenu();
      if (stato === 'pronto') void mostraOAggiorna().catch(() => { registro.scrivi('Impossibile aprire la finestra.'); app.quit(); });
      if (stato === 'arreso') void mostraErrore(dettaglio?.errore);
    },
    onAvviso: messaggio => registro.scrivi(messaggio),
  });

  async function apriBrowser() {
    if (!base || ciclo.stato() !== 'pronto') {
      await dialog.showMessageBox({ title: 'TALOS', message: 'TALOS si sta avviando. Riprova fra poco.', buttons: ['Chiudi'] });
      return;
    }
    try { await shell.openExternal(urlIngresso(base, token)); }
    catch { registro.scrivi('Apertura browser non riuscita.'); await dialog.showMessageBox({ type: 'error', title: 'TALOS', message: 'Non riesco ad aprire il browser. Controlla il browser predefinito e riprova.', buttons: ['Chiudi'] }); }
  }

  function portaDavanti() {
    if (!finestra || finestra.isDestroyed()) return;
    if (finestra.isMinimized()) finestra.restore();
    finestra.show(); finestra.focus();
  }

  /* «Segnala un problema»: come gli aggiornamenti (`canale-aggiornamenti.mjs`), un copione fisso verso la pagina, nessun dato */
  function segnalaUnProblema() {
    if (!finestra || finestra.isDestroyed()) return;
    portaDavanti();
    finestra.webContents.executeJavaScript(copioneSegnala(), true).catch(() => { registro.scrivi('Segnala un problema: pagina non pronta.'); });
  }

  async function cambiaMotoreLocale(preferenza) {
    if (cambioMotoreInCorso || staUscendo || preferenza === motoreLocalePreferito) return;
    cambioMotoreInCorso = true;
    motoreLocalePreferito = preferenza; salva(); creaMenu();
    registro.scrivi('Preferenza manuale del motore locale: ' + preferenza + '. Riavvio del servizio; ricaricare il modello scelto.');
    try { await ciclo.riavvia(); }
    catch (errore) { registro.scrivi('Cambio motore non riuscito: ' + errore.message); }
    finally { cambioMotoreInCorso = false; if (!staUscendo) creaMenu(); }
  }

  function creaMenu() {
    const motore = () => ({ label: 'Motore locale', submenu: [
      ['auto', 'Automatico'], ['vulkan', 'Scheda grafica (Vulkan)'], ['cpu', 'Processore'],
    ].map(([valore, label]) => ({ id: 'motore-' + valore, label, type: 'radio', checked: motoreLocalePreferito === valore,
      enabled: !cambioMotoreInCorso && !['avvio', 'in-chiusura'].includes(ciclo.stato()), click: () => { void cambiaMotoreLocale(valore); } })) });
    const azioni = () => [
      { id: 'apri-talos', label: 'Apri TALOS', click: portaDavanti },
      ...[bolla.voceDelMenu()].filter(Boolean), // la porta del mouse: c'è anche quando la scorciatoia è occupata
      { id: 'apri-browser', label: 'Apri nel browser', click: apriBrowser },
      motore(),
      { type: 'separator' },
      { id: 'esci', label: 'Esci', click: () => app.quit() },
    ];
    vassoio.setContextMenu(Menu.buildFromTemplate(azioni()));
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'TALOS', submenu: [
        ...azioni().slice(0, -2), { type: 'separator' },
        { id: 'resta-vassoio', label: 'Resta nel vassoio alla chiusura', type: 'checkbox', checked: restaNelVassoio,
          click: voce => { restaNelVassoio = voce.checked; salva(); } },
        { label: 'Apri il registro', click: apriRegistro },
        /* «Segnala un problema» (owner 29/10/2026, la prima delle due porte): la finestra davanti, poi la pagina apre la segnalazione */
        { id: 'segnala-problema', label: etichettaSegnala(app.getLocale()), click: segnalaUnProblema },
        { type: 'separator' }, azioni().at(-1),
      ] },
      { label: 'Modifica', submenu: [
        { label: 'Annulla', role: 'undo' }, { label: 'Ripeti', role: 'redo' }, { type: 'separator' },
        { label: 'Taglia', role: 'cut' }, { label: 'Copia', role: 'copy' }, { label: 'Incolla', role: 'paste' }, { label: 'Seleziona tutto', role: 'selectAll' },
      ] },
      { label: 'Visualizza', submenu: [{ label: 'Ricarica', role: 'reload' }, { label: 'Ingrandisci', role: 'zoomIn' }, { label: 'Riduci', role: 'zoomOut' }, { label: 'Dimensione originale', role: 'resetZoom' }] },
    ]));
  }

  /* AVVIO FULMINE (20/12/2026): i colori della pagina vera, per la forma del prossimo avvio (forma-avvio.mjs: solo colori, ricontrollati) */
  async function ricordaForma(contenuto) {
    try {
      if (contenuto.isDestroyed() || !documentoDellApp(contenuto, base)) return;
      salvaForma(fileForma, await contenuto.executeJavaScript(COPIONE_COLORI, true), nativeTheme.shouldUseDarkColors);
    } catch { /* al prossimo avvio la forma ha i colori di prima */ }
  }

  function creaFinestra() {
    if (staUscendo) return;
    if (!finestra || finestra.isDestroyed()) {
      const forma = leggiForma(fileForma, { sistemaScuro: nativeTheme.shouldUseDarkColors });
      const stato = leggiStatoFinestra(fileStato, screen.getAllDisplays().map(d => d.workArea));
      finestra = new BrowserWindow({
        width: stato.width, height: stato.height, x: stato.x, y: stato.y, minWidth: 900, minHeight: 600,
        title: profile.name, show: false, backgroundColor: forma.fondo, icon: join(app.getAppPath(), 'assets', 'talos.png'),
        /* F7-1 (owner 27/09, «barra propria come Hermes»): la barra di Windows sparisce, i comandi veri restano (Snap
           layout compreso) sopra la striscia che disegna la pagina — Hermes `apps/desktop/electron/main.ts:13945`. Il
           colore di partenza è quello del fondo; la pagina lo corregge col suo `theme-color` (sotto). */
        titleBarStyle: 'hidden', titleBarOverlay: coloriDellaBarra(forma.barra),
        /* cura 029 privacy (b), 17/12/2026: il correttore di Chromium spento, come nella finestra degli artefatti: su Windows scarica i
           dizionari Hunspell dalla rete di Google (Hermes `apps/desktop/electron/main.ts:17441`) */
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
      });
      const questa = finestra;
      if (stato.massimizzata) questa.maximize();
      const attesa = attesaForma = creaAttesaForma({ mostra: () => { if (!staUscendo && !questa.isDestroyed()) questa.show(); } });
      questa.once('ready-to-show', attesa.disegnata);
      if (profile.preview) questa.webContents.on('page-title-updated', (event, title) => { event.preventDefault(); questa.setTitle(`${profile.name} — ${title}`); });
      /* F6-3 (27/09): la finestra nuova si nega SEMPRE; un indirizzo di github.com (una PR, un controllo) va al browser del
         sistema, come nell'esempio di Electron security.md §14 (`setImmediate` + `shell.openExternal`, poi `deny`) */
      questa.webContents.setWindowOpenHandler(({ url }) => {
        /* 0.2.1-ART D1 (09/11/2026): la richiesta di un artefatto si nega come finestra di Chromium e, col gettone giusto, la finestra la apre il guscio */
        const sceltaArtefatto = gestisciRichiestaArtefatto(url, { gettone: gettoneArtefatti, base, apri: dove => finestreArtefatto.apri(dove), registro: riga => registro.scrivi(riga) });
        if (sceltaArtefatto) return sceltaArtefatto;
        if (url === 'talos-bolla:mostra-barra') {
          if (questa === finestra && !questa.isDestroyed()) bolla.tornaAllaBarra();
          return { action:'deny' };
        }
        /* 01/10/2026 — gli aggiornamenti: stessa forma del menu qui sotto; senza il gettone giusto si nega e basta. */
        const richiestaAggiornamenti = azioneAggiornamenti(url, gettoneAggiornamenti);
        if (richiestaAggiornamenti) {
          if (richiestaAggiornamenti.valida) setImmediate(() => eseguiAzioneAggiornamenti(richiestaAggiornamenti));
          else registro.scrivi('Richiesta degli aggiornamenti negata: gettone o azione non validi.');
          return { action: 'deny' };
        }
        /* F7-1 (owner 27/09, «senza ponte»): il pulsante «⋯» della striscia chiede il menu con un indirizzo che qui si nega
           e diventa il menu NATIVO di sempre (lo stesso della riga dei menu, con le sue scorciatoie), nel punto del
           pulsante. Le coordinate arrivano in pixel CSS: il fattore di ingrandimento della pagina le porta in DIP. */
        const punto = puntoDelMenu(url);
        if (punto) {
          const zoom = questa.webContents.getZoomFactor();
          const dove = 'x' in punto ? { x: Math.round(punto.x * zoom), y: Math.round(punto.y * zoom) } : {};
          setImmediate(() => { if (!questa.isDestroyed()) Menu.getApplicationMenu()?.popup({ window: questa, ...dove }); });
          return { action: 'deny' };
        }
        if (apribileNelBrowserDelSistema(url, { base })) setImmediate(() => { shell.openExternal(url).catch(() => {}); });
        return { action: 'deny' };
      });
      /* F7-1: il colore della striscia arriva dal `<meta name="theme-color">` della pagina; i comandi di Windows lo seguono. */
      questa.webContents.on('did-change-theme-color', (_evento, colore) => {
        const colori = coloriDellaBarra(colore);
        if (colori && !questa.isDestroyed()) { try { questa.setTitleBarOverlay(colori); } catch { /* piattaforma senza overlay */ } }
        void ricordaForma(questa.webContents);
      });
      const controllaNavigazione = (evento, destinazione) => {
        try { if (new URL(destinazione).origin === base) return; } catch { /* URL non valido */ }
        evento.preventDefault();
      };
      /* Ogni caricamento (anche un «Ricarica») ritrova lo stato degli aggiornamenti. */
      questa.webContents.on('did-finish-load', () => {
        if (!documentoDellApp(questa.webContents, base)) return; // la forma d'avvio: nessuno stato, nessun gettone
        if (generazioneMostrata !== generazione) questa.webContents.navigationHistory?.clear(); // «Indietro» non riporta alla forma d'avvio
        inviaStatoAggiornamenti(); inviaStatoGpu(); void ricordaForma(questa.webContents);
        /* revisioni di sicurezza 1 (R1), 2 (N20) e 3 (reperto 5, M25): solo sul documento dell'app, solo nella cornice principale, senza gesto simulato (finestra-artefatto.mjs) */
        consegnaGettoneArtefatti(questa.webContents, base, gettoneArtefatti, riga => registro.scrivi(riga));
      });
      /* 0.2.2, giro di sicurezza 3 (N1): un'anteprima il cui processo cade lo si dice al documento dell'app, che la ricarica una volta (finestra-artefatto.mjs) */
      sorvegliaAnteprime(questa.webContents, () => base, { registro: riga => registro.scrivi(riga) });
      questa.webContents.on('will-navigate', controllaNavigazione);
      questa.webContents.on('will-redirect', (evento) => { if (!rimandoConsentito(base, evento.url, evento.isMainFrame !== false)) evento.preventDefault(); });
      // F5: una cornice di pagina HTML resa nel lettore non naviga fuori dal suo lasciapassare (runtime.mjs)
      questa.webContents.on('will-frame-navigate', (evento) => {
        if (!evento.isMainFrame && !navigazioneCorniceConsentita(base, evento.frame?.url ?? '', evento.url)) evento.preventDefault();
      });
      let timer;
      const salvaDifferito = () => { clearTimeout(timer); timer = setTimeout(salva, 300); };
      for (const evento of ['resize', 'move', 'maximize', 'unmaximize']) questa.on(evento, salvaDifferito);
      questa.on('close', evento => {
        clearTimeout(timer); salva();
        if (!staUscendo && restaNelVassoio) { evento.preventDefault(); scansa.lascia(); questa.hide(); }
      });
      /* con la bolla aperta `window-all-closed` non arriverebbe: senza vassoio la principale chiusa chiude anche lei, e l'app esce come prima */
      if (forma.stile) questa.webContents.once('dom-ready', () => { if (!documentoDellApp(questa.webContents, base)) void questa.webContents.insertCSS(forma.stile).catch(() => {}); }); // colours only, only on the shape
      questa.loadFile(join(app.getAppPath(), 'forma-avvio.html'), { hash: forma.frammento }).catch(attesa.senzaForma); // superata dalla pagina vera, finestra chiusa, o file illeggibile
      questa.on('closed', () => { clearTimeout(timer); attesa.senzaForma(); finestra = null; if (!staUscendo && !restaNelVassoio) bolla.chiudi(); if (!staUscendo && !restaNelVassoio) segno.chiudi(); if (!staUscendo && !restaNelVassoio) finestreArtefatto.chiudiTutte(); });
    }
  }

  let caricamento = null; // { generazione, promessa }: una sola pagina per ogni avvio del servizio, chiunque la chieda
  function caricaPagina() {
    if (generazioneMostrata === generazione) return Promise.resolve();
    if (caricamento?.generazione === generazione) return caricamento.promessa;
    const mio = { generazione, promessa: null }; const questa = finestra;
    mio.promessa = attesaForma.attendi().then(async () => {
      if (finestra !== questa || staUscendo || generazione !== mio.generazione) return; // closed, quitting or restarted meanwhile
      await questa.loadURL(urlIngresso(base, token));
      generazioneMostrata = mio.generazione; registro.scrivi('Finestra pronta, credenziale nel cookie.');
    }).finally(() => { if (caricamento === mio) caricamento = null; });
    caricamento = mio;
    return mio.promessa;
  }

  async function mostraOAggiorna() {
    if (!base || staUscendo) return;
    await app.whenReady();
    creaFinestra();
    if (!finestra) return;
    await caricaPagina();
    /* la bolla DOPO, ora che c'è il cookie; non ferma la principale */
    hud.aggiorna(base, generazione); disegni.aggiorna(base, generazione);
    bolla.aggiorna(base, generazione).catch(() => { registro.scrivi('Bolla non caricata.'); });
    segno.aggiorna(base, generazione).catch(() => { registro.scrivi('Segno del computer use non caricato.'); });
    /* il motore locale veniva dal risultato salvato: si richiede adesso, a pagina fatta, e un cambio vale dal prossimo avvio del servizio */
    const riverifica = riverificaMotore; riverificaMotore = null;
    void potaCacheCodice(join(dataDir, 'cache-codice'), app.getVersion());
    if (riverifica) setTimeout(() => { if (!staUscendo) riverifica().then(({ cambiata, scelta }) => { if (cambiata) registro.scrivi('Motore locale cambiato, dal prossimo avvio: ' + JSON.stringify(scelta)); }).catch(() => {}); }, 10000).unref?.();
  }

  app.on('second-instance', () => { registro.scrivi('Seconda istanza: riporto TALOS davanti.'); portaDavanti(); });
  app.on('activate', portaDavanti);
  app.on('window-all-closed', () => { if (!restaNelVassoio || staUscendo) app.quit(); });
  function esci() { // one orderly exit, whoever asks for it: the user, the updater, the end of the Windows session
    if (staUscendo) return;
    staUscendo = true; salva(); scansa.chiudi(); ciclo.chiudi(); aggiornatore?.ferma(); disegni.chiudi(); pcSveglio.chiudi(); bolla.chiudi(); segno.chiudi(); finestreArtefatto.chiudiTutte();
    void (async () => {
      await Promise.all([...figli].map(fermaFiglio));
      if (vassoio && !vassoio.isDestroyed()) vassoio.destroy();
      // Cartella creata dal guscio sotto il proprio userData.
      try { rmSync(cartellaHandshake, { recursive: true, force: true }); } catch { registro.scrivi('Pulizia file di avvio non riuscita.'); }
      uscitaPronta = true; app.quit();
    })();
  }
  app.on('before-quit', evento => { if (uscitaPronta) return; evento.preventDefault(); esci(); });
  /* Windows ends the session: heard on EVERY window, because the main one can be hidden in the tray or gone while the bubble stays */
  const fineSessione = creaFineSessione({ figli, cartella: cartellaHandshake, esci, registra: riga => registro.scrivi(riga) });
  app.on('browser-window-created', (_evento, questa) => fineSessione.ascolta(questa));
  /* AVVIO FULMINE: il servizio parte ORA, mentre Chromium si prepara; ciò che vuole Electron pronto (finestra, dialoghi, migrazione) lo aspetta da sé */
  const avviato = ciclo.avvia();
  avviato.catch(() => {}); // lo racconta la catena qui sotto
  app.whenReady().then(async () => {
    chiudiRetePagineRese(session.defaultSession, () => base); // 0.2.2, giro di sicurezza 2: l'anteprima di una pagina resa non esce con WebRTC (finestra-artefatto.mjs)
    /* EV-1, lotto E; spenta nessun ascolto: Electron intercetta solo mentre c'è un ascoltatore (docs/api/web-request.md) */
    if (EVOLUZIONE_NEL_GUSCIO) posaIntestazioneFinestraPC({ sessione: session.defaultSession, finestra: () => finestra, base: () => base, gettone: gettoneFinestraPC });
    creaFinestra(); // subito, con la forma leggera; la pagina vera arriva con «pronto»
    vassoio = new Tray(join(app.getAppPath(), 'assets', 'talos-tray.png'));
    bolla.registraScorciatoia(); // prima del menu: se è occupata la voce lo dice
    vassoio.setToolTip(profile.name); vassoio.on('double-click', portaDavanti); creaMenu();
    powerMonitor.on('suspend', () => ciclo.sospendi());
    powerMonitor.on('resume', () => { void ciclo.riprendi(); });
    void avviaAggiornatore(); // il primo controllo parte 30 s dopo: mai durante l'avvio (Codex `updates.rs:27-50`)
    await avviato;
  }).catch(errore => { registro.scrivi('Avvio fallito: ' + errore.message); void mostraErrore(); });
}
