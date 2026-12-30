/*
 * Giro di sicurezza 4 (11/11/2026; controllore del giro 3, reperto C2: mutanti C01 e C02 vivi) — un `electron` FINTO per far girare
 * `main.mjs` VERO sotto Node. Nessun Chromium, nessuna finestra: ogni oggetto ricorda che cosa gli è stato chiesto.
 * Il copione, quando la principale carica il documento dell'app: una cornice del servizio arriva (`did-frame-navigate`), poi il suo
 * processo cade (cornice «staccata», come in Chromium); dopo 2,5 secondi si scrive in `PROVA_USCITA` che cosa ha fatto il guscio e si esce.
 * Il servizio locale è quello finto di `./servizio/server.mjs` (la prova lo indica con `TALOS_DESKTOP_HARNESS_DIR`).
 */
import { EventEmitter } from 'node:events';
import { runInNewContext } from 'node:vm';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const USCITA = process.env.PROVA_USCITA;
const CAP = 'C'.repeat(43);
const rapporto = { switch: [], primaDiReady: null, pronta: false, finestre: 0, avvisi: [], copioni: [], dialoghi: [], errori: [], ascoltiCornici: null, fine: null,
  indirizzi: [], file: [], ordine: [], gettoneAllaFine: null, preferenze: [], intestazioni: [], stili: [] };
const scrivi = () => { if (USCITA) writeFileSync(USCITA, JSON.stringify(rapporto, null, 1)); };
let finito = false;
function fine(come) {
  if (finito) return;
  finito = true;
  rapporto.fine = come;
  /* interruttore C (giudice v2842): che cosa c'è nel file del gettone di prova un attimo prima che il processo esca */
  const fileGettone = process.env.TALOS_PROVE_GETTONE_FILE;
  if (fileGettone && existsSync(fileGettone)) rapporto.gettoneAllaFine = readFileSync(fileGettone, 'utf8');
  scrivi();
  setTimeout(() => process.exit(0), 50);
}
process.on('uncaughtException', (e) => { rapporto.errori.push(String(e?.stack ?? e)); fine('eccezione'); });
process.on('unhandledRejection', (e) => { rapporto.errori.push(String(e?.stack ?? e)); });
setTimeout(() => fine('tetto'), Number(process.env.PROVA_TETTO_MS) || 25000).unref?.();

const percorsi = new Map();
const switchVeri = new Map();
const nulla = () => {};

const commandLine = {
  appendSwitch(nome, valore) { rapporto.switch.push({ nome, valore: valore ?? null, primaDiReady: !rapporto.pronta }); switchVeri.set(nome, valore ?? ''); },
  getSwitchValue(nome) { return switchVeri.get(nome) ?? ''; },
  hasSwitch(nome) { return switchVeri.has(nome); },
  appendArgument: nulla, removeSwitch(nome) { switchVeri.delete(nome); },
};

class App extends EventEmitter {
  commandLine = commandLine;
  isPackaged = false;
  getAppPath() { return fileURLToPath(new URL('../../../', import.meta.url)).replace(/[\\/]$/u, ''); }
  getPath(nome) { return percorsi.get(nome) ?? process.env.APPDATA ?? process.env.TEMP; }
  setPath(nome, valore) { percorsi.set(nome, valore); }
  setName = nulla; setAppUserModelId = nulla;
  getName() { return 'TALOS'; }
  getVersion() { return '0.0.0'; }
  getLocale() { return 'en-US'; }
  requestSingleInstanceLock() { return process.env.PROVA_SECONDA !== 'negata'; }
  whenReady() { return new Promise((fatto) => setTimeout(() => { rapporto.pronta = true; fatto(); prova(); }, Number(process.env.PROVA_READY_MS) || 30)); }
  quit() { fine('quit'); }
  exit(codice) { fine(`exit ${codice}`); }
  enableSandbox = nulla;
}
export const app = new App();
/* PROVA_DURANTE: che cosa succede mentre il servizio non ha ancora risposto */
let provato = false;
function prova() {
  if (provato) return; provato = true;
  const che = process.env.PROVA_DURANTE;
  /* `finestra:<event>`: an event Windows sends to the main window, `ferme` counts who tries to block it */
  if (che?.startsWith('finestra:')) setTimeout(() => { rapporto.ferme = 0; principale.emit(che.slice(9), { preventDefault: () => { rapporto.ferme += 1; } }); }, 1000);
  else if (che) setTimeout(() => { rapporto.paginaPrima = rapporto.indirizzi.length; app.emit(che, { preventDefault: nulla }, [], ''); if (che === 'second-instance') setTimeout(() => fine('seconda'), 3000); }, 150);
}

class Cornice {
  constructor(id, processo, numero, url) { Object.assign(this, { frameTreeNodeId: id, processId: processo, routingId: numero, url, detached: false }); }
  isDestroyed() { return false; }
  executeJavaScript() { return Promise.resolve(undefined); }
}

class WebContents extends EventEmitter {
  url = '';
  mainFrame = { frames: [], executeJavaScript: (copione) => { rapporto.copioni.push({ dove: 'cornice-principale', copione }); return Promise.resolve(undefined); } };
  executeJavaScript(copione) { rapporto.copioni.push({ dove: 'contenuto', copione }); return Promise.resolve(undefined); }
  getURL() { return this.url; }
  insertCSS(css) { rapporto.stili.push({ url: this.url.split('/').pop(), css }); return Promise.resolve('1'); }
  setWindowOpenHandler = nulla; setWebRTCIPHandlingPolicy = nulla;
  getZoomFactor() { return 1; }
  isDestroyed() { return false; }
  reload = nulla;
}

let principale = null;
/* the waits for the shape (timers set by `forma-avvio.mjs`): did each one run to its limit? PROVA_FORMA=chiusa: the window goes away during the wait */
const svegliaVera = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...altro) => {
  if (!/forma-avvio\.mjs/u.test(new Error().stack)) return svegliaVera(fn, ms, ...altro);
  const attesa = { scaduta: false }; (rapporto.attese ??= []).push(attesa);
  if (process.env.PROVA_FORMA === 'chiusa' && !principale.chiusa) svegliaVera(() => { principale.chiusa = true; principale.emit('closed'); }, 20);
  return svegliaVera(() => { attesa.scaduta = true; fn(); }, ms);
};
export class BrowserWindow extends EventEmitter {
  static getAllWindows() { return []; }
  constructor(opzioni = {}) {
    super();
    rapporto.finestre += 1; rapporto.ordine.push('finestra');
    rapporto.preferenze.push(opzioni.webPreferences ?? null); // cura 029 privacy (b): il correttore spento si legge da qui
    this.opzioni = opzioni;
    this.webContents = new WebContents();
    if (!principale && opzioni.titleBarStyle === 'hidden') principale = this;
    app.emit('browser-window-created', {}, this); // as Electron does, for every window
  }
  /* AVVIO FULMINE (20/12/2026): la forma leggera, un file del pacchetto. Chi osserva la prova vuole sapere che cosa le è stato detto */
  async loadFile(file, opzioni = {}) {
    this.webContents.url = pathToFileURL(file).href + (opzioni.hash ? '#' + opzioni.hash : '');
    rapporto.file.push(this.webContents.url); rapporto.ordine.push('forma');
    const prima = rapporto.copioni.length;
    this.webContents.emit('did-finish-load');
    rapporto.copioniAllaForma = rapporto.copioni.length - prima;
    /* PROVA_FORMA: when the hidden window has something to show (`ready-to-show`): at once, after so many ms, never, or the file does not load */
    const come = process.env.PROVA_FORMA ?? '0';
    if (come === 'errore') throw new Error('ERR_FAILED (-2) loading the shape');
    /* `distrutta`: gone before the server is there, and the drawing is announced on a window that no longer exists */
    if (this === principale && come === 'distrutta') setTimeout(() => { this.chiusa = true; this.emit('closed'); this.emit('ready-to-show'); }, 20);
    if (this === principale && /^\d+$/u.test(come)) setTimeout(() => this.emit('ready-to-show'), Number(come));
  }
  async loadURL(indirizzo) {
    if (this.chiusa) throw new TypeError('Object has been destroyed'); // as Electron does
    this.webContents.url = indirizzo; rapporto.ordine.push('pagina');
    rapporto.indirizzi.push(indirizzo);
    if (process.env.PROVA_PAGINA_MS && this === principale) await new Promise((fatto) => setTimeout(fatto, Number(process.env.PROVA_PAGINA_MS))); // a page still on its way
    if (process.env.PROVA_SENZA_COPIONE) this.webContents.emit('did-finish-load'); // the test waits for what comes later (the dialog)
    else if (this === principale) setTimeout(() => copione(this), 50);
    return undefined;
  }
  isDestroyed() { return this.chiusa === true; }
  isMinimized() { return false; }
  isMaximized() { return false; }
  getNormalBounds() { return { x: 0, y: 0, width: 1200, height: 800 }; }
  /* how many pages had been asked for at every `show` of the main window */
  show() { if (this !== principale) return; if (this.chiusa) { rapporto.errori.push('show of a destroyed window'); throw new TypeError('Object has been destroyed'); } (rapporto.mostre ??= []).push(rapporto.indirizzi.length); }
  hide = nulla; focus = nulla; restore = nulla; maximize = nulla; destroy = nulla; close = nulla; setTitle = nulla;
  setTitleBarOverlay = nulla; removeMenu = nulla; setBounds = nulla; setIgnoreMouseEvents = nulla; setAlwaysOnTop = nulla;
}

/* Il copione della principale: una cornice del servizio arriva, poi il suo processo cade. */
function copione(finestra) {
  const contenuto = finestra.webContents;
  contenuto.emit('did-finish-load');
  const base = new URL(contenuto.url).origin;
  const indirizzo = `${base}/api/v1/pagine/${CAP}/pagina.html`;
  const cornice = new Cornice(41, 7, 9, indirizzo);
  contenuto.mainFrame.frames = [cornice];
  rapporto.ascoltiCornici = contenuto.listenerCount('did-frame-navigate');
  contenuto.emit('did-frame-navigate', {}, indirizzo, 200, 'OK', false, 7, 9);
  setTimeout(() => { cornice.detached = true; }, 100);
  setTimeout(() => {
    rapporto.avvisi = rapporto.copioni.filter((c) => c.copione.includes('talos:anteprime-cadute')).map((c) => ({ dove: c.dove, percorso: c.copione.includes(`/api/v1/pagine/${CAP}/pagina.html`) }));
    fine('copione');
  }, 2500);
}

class Sessione {
  flushStorageData() { rapporto.copiaVerificata = true; }
  /* EV-1 (Evolution spenta, 16/12/2026): chi ascolta le richieste per AGGIUNGERE intestazioni (`finestra-pc.mjs`) si scrive qui */
  webRequest = { onHeadersReceived: nulla, onBeforeRequest: nulla,
    onBeforeSendHeaders: (filtro) => { rapporto.intestazioni.push({ urls: filtro?.urls ?? null }); } };
  setPermissionRequestHandler = nulla; setPermissionCheckHandler = nulla; on = nulla; setProxy = async () => {};
}
const sessioni = new Map();
export const session = {
  defaultSession: new Sessione(),
  fromPartition(nome) { if (!sessioni.has(nome)) sessioni.set(nome, new Sessione()); return sessioni.get(nome); },
};

export class WebContentsView {
  constructor({ webPreferences }) {
    if (webPreferences.session !== session.defaultSession) throw new Error('Partizione errata');
    let contesto;
    this.webContents = {
      async loadURL(url, { baseURLForDataURL }) {
        if (!url.startsWith('data:text/html,')) throw new Error('Richiesta di rete vietata');
        contesto = { self: { origin: new URL(baseURLForDataURL).origin }, localStorage: { length: 0 } };
      },
      async executeJavaScript(s) { return runInNewContext(s, contesto); },
      close: nulla,
    };
  }
}
export const dialog = { showMessageBox: async (opzioni) => { rapporto.dialoghi.push(opzioni?.message ?? ''); rapporto.dettaglio = opzioni.detail; rapporto.dialogoAPronta = rapporto.pronta; fine('dialogo'); return { response: 2 }; }, showErrorBox: nulla };
export const globalShortcut = { register: () => true, unregister: nulla, unregisterAll: nulla, isRegistered: () => false };
export const nativeTheme = { shouldUseDarkColors: true };
/* riga 311: il canale della X della pillola (segno-finestra.mjs) */
export const ipcMain = { on: nulla, removeListener: nulla };
export const Menu = { buildFromTemplate: () => ({ popup: nulla, items: [] }), setApplicationMenu: nulla, getApplicationMenu: () => null };
export const net = { fetch: (...a) => globalThis.fetch(...a) };
export const powerMonitor = new EventEmitter();
export const powerSaveBlocker = { start: () => 1, stop: nulla, isStarted: () => false };
const schermo = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1080 }, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 };
export const screen = Object.assign(new EventEmitter(), { getAllDisplays: () => [schermo], getPrimaryDisplay: () => schermo, getDisplayMatching: () => schermo, getCursorScreenPoint: () => ({ x: 0, y: 0 }) });
export const shell = { openPath: async () => '', openExternal: async () => {} };
export class Tray extends EventEmitter { setToolTip = nulla; setContextMenu = nulla; isDestroyed() { return false; } destroy = nulla; }
export default { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeTheme, net, powerMonitor, powerSaveBlocker, screen, session, shell, Tray };
