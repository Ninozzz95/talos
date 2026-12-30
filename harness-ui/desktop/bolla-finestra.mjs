/*
 * FE-066 — la bolla del computer use, la parte del guscio (forma `Downloads/TALOS/frontend/in-corso/FORMA-BOLLA-COMPUTER-USE-2026-11-03.md`, decisione dell'owner del 02/11:
 *   la pagina è del Frontend, la finestra del Desktop). Una seconda `BrowserWindow` piccola, sempre sopra, fuori dalle catture, che carica `bolla.html` dallo stesso server.
 *
 * Che cosa fa il guscio, e basta:
 *   · la finestra: senza cornice, trasparente, fuori dalla barra delle applicazioni, `contextIsolation` e `sandbox` come la principale, NESSUN preload e nessuna `partition`:
 *     senza partition la bolla vede il cookie della principale e il suo `BroadcastChannel('talos-bolla')`;
 *   · il gettone non passa di qui: la bolla carica `${base}/bolla.html` DOPO che la principale è entrata col biglietto e ha il cookie, e ricarica quando cambia la
 *     generazione del server (`main.mjs`, `mostraOAggiorna`), altrimenti le API darebbero 401;
 *   · la misura: `enablePreferredSizeMode` e `preferred-size-changed` (docs Electron `web-contents.md`, via Context7 il 03/11/2026): la pagina non manda niente, il guscio
 *     legge quanto spazio le serve e allarga verso l'alto, col centro e il fondo fermi;
 *   · «Apri in TALOS»: la pagina fa `window.open('talos-bolla:porta-davanti')`, qui si nega e si porta davanti la principale, come gli aggiornamenti;
 *   · la scorciatoia globale: `register` fallisce IN SILENZIO se un altro programma la tiene (docs Electron `global-shortcut.md`), quindi il risultato si guarda e si
 *     dice, nel registro e nella voce del menu. Il mouse resta: la voce del vassoio apre la bolla anche senza scorciatoia;
 *   · il posto: centro e fondo in `bolla.json`, scritto col temporaneo e la rinomina.
 *
 * Fonti, lette il 03/11/2026 (`TALOS-RICERCHE/concorrenti/hermes-agent-2026-11-01/apps/desktop/electron`):
 *   · `main.ts:13420-13470`, la finestra rapida: `frame:false`, `transparent:true`, `skipTaskbar` fuori dal Mac, `alwaysOnTop`, `sandbox`, `show:false`;
 *   · `hud-overlay.ts:20-21`, `setAlwaysOnTop(true, 'screen-saver')` fuori dal Mac;
 *   · `quick-entry.ts:404-466`, la scorciatoia: `isRegistered` poi `register`, e un «occupata» che si mostra, mai inghiottito (goose non guarda il risultato,
 *     `goose-2026-11-01/ui/desktop/src/main.ts:2398`: non si copia).
 *   Diverso da Hermes: la sua finestra rapida si nasconde quando perde il fuoco; la nostra bolla resta a riposo come pillola, e aperta/chiusa li decide la pagina col fuoco.
 *
 * Owner 28/12/2026 («Interruttore, acceso»): finestra, scorciatoia e voce del vassoio esistono solo mentre un compito è in corso (`accendi`, deciso da
 *   `disegni-computer-use.mjs`): a riposo una pillola che non fa niente sarebbe una funzione finta. `--talos-bolla` la tiene sempre, per le prove.
 * ⛔ La combinazione Ctrl+Alt+Space è DECISA dall'owner (decisione 58 del registro; ricerca `RICERCA-SCORCIATOIA-BOLLA-2026-11-03.md`, A: non scrive niente con AltGr).
 *   La decisione 136 ha cambiato solo il tasto del freno (Esc), non questa. Il freno da tastiera
 *   NON è qui: sta nell'aiutante del computer use, e oggi non esiste.
 */
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { creaScansa } from './bolla-scansa.mjs';
import { calcolaGeometria } from './geometria-computer-use.mjs';
import { idNativo } from './segno-finestra.mjs';

export const ARGOMENTO_BOLLA = '--talos-bolla';
export const SCORCIATOIA_BOLLA = 'Control+Alt+Space';
export const INDIRIZZO_PORTA_DAVANTI = 'talos-bolla:porta-davanti';
/** Pixel DIP. La pillola a riposo è alta 64; la carta aperta cresce fino a `maxA`. Da rimisurare dal vivo con la pagina vera (treno). */
export const MISURA_BOLLA = Object.freeze({ larghezza: 480, altezza: 64, minL: 320, maxL: 600, minA: 48, maxA: 640, margine: 24 });

const intero = (n) => Number.isFinite(n) ? Math.round(n) : NaN;
const fra = (n, minimo, massimo) => Math.min(Math.max(n, minimo), massimo);

/** La bolla si accende solo con l'argomento esatto. */
export function bollaAccesa(argv = []) {
  return argv.includes(ARGOMENTO_BOLLA);
}

/** Lo stesso controllo dell'ingresso della principale (`runtime.mjs`, `urlIngresso`), senza gettone: solo `http://127.0.0.1:<porta>/bolla.html`. */
export function indirizzoBolla(base) {
  const url = new URL(base);
  const porta = Number(url.port);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !Number.isInteger(porta) || porta < 1024 || porta > 65535 || url.username || url.password) {
    throw new Error('Indirizzo locale non consentito.');
  }
  url.pathname = '/bolla.html'; url.search = ''; url.hash = '';
  return url.href;
}

export function opzioniFinestraBolla(confini) {
  return {
    ...confini, title: 'TALOS', frame: false, transparent: true, backgroundColor: '#00000000', skipTaskbar: true, alwaysOnTop: true, show: false,
    resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, enablePreferredSizeMode: true, spellcheck: false }, // cura 029 privacy (b): nessun dizionario dalla rete
  };
}

/** Dentro l'area di lavoro dello schermo, sempre: una bolla fuori dallo schermo non si ritrova. */
function dentro({ x, y, width, height }, area) {
  return { x: fra(x, area.x, area.x + area.width - width), y: fra(y, area.y, area.y + area.height - height), width, height };
}

/** La nuova misura chiesta dalla pagina, col centro e il fondo fermi: la carta si apre sopra la pillola. */
export function nuoviConfini(attuali, misura, area) {
  const width = fra(intero(misura?.width) || MISURA_BOLLA.larghezza, MISURA_BOLLA.minL, Math.min(MISURA_BOLLA.maxL, area.width));
  const height = fra(intero(misura?.height) || MISURA_BOLLA.altezza, MISURA_BOLLA.minA, Math.min(MISURA_BOLLA.maxA, area.height));
  const centro = attuali.x + attuali.width / 2;
  const fondo = attuali.y + attuali.height;
  return dentro({ x: Math.round(centro - width / 2), y: fondo - height, width, height }, area);
}

/** Il posto salvato: `{ centro, fondo }` interi, o `null` (file assente, rotto, valori strani: vale il posto di serie). */
export function leggiPosto(file) {
  try {
    const { centro, fondo } = JSON.parse(readFileSync(file, 'utf8'));
    return Number.isInteger(centro) && Number.isInteger(fondo) ? { centro, fondo } : null;
  } catch { return null; }
}

function salvaPosto(file, posto) {
  const temporaneo = `${file}.tmp`;
  writeFileSync(temporaneo, `${JSON.stringify(posto)}\n`);
  renameSync(temporaneo, file);
}

/** Come le altre voci del menu nativo (`segnalazione.mjs`): inglese di serie, italiano se il sistema è in italiano. */
export function etichettaBolla(lingua, { occupata, scorciatoia }) {
  const tasti = scorciatoia.replace('Control', 'Ctrl');
  if (/^it(?:[-_]|$)/iu.test(String(lingua ?? ''))) return occupata ? `Mostra la bolla (un altro programma usa ${tasti})` : `Mostra la bolla (${tasti})`;
  return occupata ? `Show the bubble (another program uses ${tasti})` : `Show the bubble (${tasti})`;
}

function stessaOrigine(indirizzo, base) {
  try { return Boolean(base) && new URL(indirizzo).origin === new URL(base).origin; } catch { return false; }
}

/**
 * @param {{ accesa: boolean, BrowserWindow: Function, globalShortcut: object, screen: object, registro: (riga: string) => void, portaDavanti: () => void,
 *   filePosto: string, lingua: string, scorciatoia?: string, ritardoSalva?: number, quandoPronta?: () => void }} o
 *   `quandoPronta`: la pagina è arrivata con 200 e ha finito di caricare (FE-073: il segno le dice, su Windows vecchio, che il cursore non si vede).
 */
export function creaBolla({ accesa, BrowserWindow, globalShortcut, screen, registro, portaDavanti, riduciChat, filePosto, lingua, scorciatoia = SCORCIATOIA_BOLLA, ritardoSalva = 300, quandoPronta = () => {} }) {
  const daArgomento = accesa;
  let finestra = null; let base = null; let generazione = null; let caricata = null;
  let stato = { registrata: false, occupata: false, scorciatoia };
  let pronta = false; // N5: la pagina della bolla è arrivata con 200
  let protetta = null;
  let dettoScoperta = false; // «resta nelle foto»: nel registro una volta per avvio
  let hud = false, ultimo = null, altezza = 240, epoch = 0, erroreHud = false;
  const eventi = ['display-added', 'display-removed', 'display-metrics-changed'];
  const cambia = () => { epoch++; };
  let segnalaFuoco, inChat = false;
  function tornaAllaBarra() {
    if (!inChat || !verificaHud(finestra)) return;
    try {
      finestra.setAlwaysOnTop(true,'screen-saver');
      riduciChat?.();
      inChat = false;
    } catch { erroreHud = true; finestra.hide(); }
  }
  function modalitaHud(si, segnala) {
    segnalaFuoco = segnala;
    if (hud === si) return;
    inChat = false;
    if (finestra && !finestra.isDestroyed()) finestra.destroy();
    pronta = false; caricata = null; finestra = null;
    ultimo = null; altezza = 240; hud = si; erroreHud = false; cambia();
    for (const e of eventi) {
      if (si) screen.on(e, cambia); else screen.removeListener(e, cambia);
    }
    /* chiusa la barra approvata torna la bolla solo da riga di comando; con un compito la rifà `accendi` al compito dopo, mai un lampo alla fine */
    if (!si && daArgomento && base) aggiorna(base, generazione).catch(() => registro('Bolla non caricata.'));
  }
  function verificaHud(w) {
    try {
      if (hud && !erroreHud && pronta && w && w === finestra && w === protetta && !w.isDestroyed()
        && w.webContents.isCrashed() === false && w.isContentProtected() === true) return true;
    } catch { /* mai mostrare in caso di dubbio */ }
    if (hud && w === finestra) {
      erroreHud = true;
      if (w && !w.isDestroyed()) w.hide();
      registro('Barra protetta non disponibile.');
    }
    return false;
  }
  async function preparaHud() {
    const w = finestra;
    if (!verificaHud(w)) return false;
    return await w.webContents.executeJavaScript("document.documentElement.hasAttribute('data-cu-hud')") === true && verificaHud(w);
  }
  function posiziona() {
    const g = calcolaGeometria(screen, ultimo.finestra, { ...ultimo, altezza });
    const prima = finestra.getBounds();
    if (Object.keys(g.bounds).some(k => g.bounds[k] !== prima[k])) {
      cambia();
      finestra.setBounds(g.bounds);
    }
    return g;
  }
  async function statoHud(s) {
    const w = finestra;
    if (inChat && s.requestId !== ultimo?.requestId) tornaAllaBarra();
    if (!verificaHud(w)) return null;
    if (s.phase === 'payment') {
      try { w.setIgnoreMouseEvents(false); }
      catch { erroreHud = true; w.hide(); return null; }
    }
    ultimo = s;
    const g = posiziona();
    const dati = { tipo: 'cu-hud', stato: { ...s, ...g } };
    if (!verificaHud(w)) return null;
    const ok = await w.webContents.executeJavaScript(`window.talosHud?.(${JSON.stringify(dati)}) === true`);
    if (!verificaHud(w) || ok !== true) { w.hide(); return null; }
    if (!w.isVisible()) w.showInactive();
    return g;
  }
  function misuraHud() {
    const w = finestra;
    if (!ultimo || !verificaHud(w) || !w.isVisible() || typeof screen.dipToScreenRect !== 'function') return { ok: false };
    const { x, y, width, height } = rettangoloFisico();
    return { ok: true, epoch, fuoco: w.isFocused(), zone: [{ x, y, w: width, h: height }] };
  }

  const areaDi = (confini) => { try { return screen.getDisplayMatching(confini).workArea; } catch { return screen.getPrimaryDisplay().workArea; } };

  /** Un rettangolo di `w` in PIXEL FISICI. Su Windows converte il sistema (scala dello schermo della finestra); altrove la scala dello schermo che lo contiene. */
  function fisico(w, logico) {
    if (typeof screen.dipToScreenRect === 'function') return screen.dipToScreenRect(w, logico);
    let scala = 1;
    try { scala = Number(screen.getDisplayMatching(logico)?.scaleFactor) || 1; } catch { /* nessuno schermo: scala 1 */ }
    const per = (v) => Math.round(v * scala);
    return { x: per(logico.x), y: per(logico.y), width: per(logico.width), height: per(logico.height) };
  }

  /* 0.2.10: la barra si toglie da sotto i clic del modello (`bolla-scansa.mjs`). La barra approvata (`hud`) ha il suo posto e le sue zone: non si muove */
  const scansa = creaScansa({ finestra: () => (hud ? null : finestra), area: areaDi, fisico, appari });

  /**
   * 0.2.10: `w` è fuori dalle foto dello schermo? Windows può rifiutare la protezione senza errore, e può perderla: se manca si richiede una volta. Senza, la barra
   *   finirebbe nelle foto del modello, che la leggerebbe e ci cliccherebbe: allora non si mostra, come fa già il segno (`segno-finestra.mjs`). Esc ferma lo stesso.
   */
  function fuoriDalleFoto(w) {
    try {
      if (w.isContentProtected() !== true) w.setContentProtection(true);
      if (w.isContentProtected() === true) return true;
    } catch { /* non si può sapere: vale come rifiutata */ }
    if (!dettoScoperta) registro('Bolla: Windows non la toglie dalle foto dello schermo; la bolla resta nascosta, Esc ferma lo stesso.');
    dettoScoperta = true;
    return false;
  }

  /** L'unica strada con cui la bolla compare. ⇒ vero se ora si vede. */
  function appari(w, come = () => w.showInactive()) {
    if (hud || !pronta || w.isDestroyed() || !fuoriDalleFoto(w) || !scansa.puoComparire(w)) return false;
    come();
    if (fuoriDalleFoto(w)) return true;
    w.hide(); // persa nel comparire
    return false;
  }

  function crea() {
    scansa.azzera();
    const primaria = screen.getPrimaryDisplay().workArea;
    const posto = leggiPosto(filePosto) ?? { centro: Math.round(primaria.x + primaria.width / 2), fondo: primaria.y + primaria.height - MISURA_BOLLA.margine };
    const prima = { x: Math.round(posto.centro - MISURA_BOLLA.larghezza / 2), y: posto.fondo - MISURA_BOLLA.altezza, width: MISURA_BOLLA.larghezza, height: MISURA_BOLLA.altezza };
    const questa = new BrowserWindow(opzioniFinestraBolla(dentro(prima, areaDi(prima))));
    /* sopra anche le app a tutto schermo: su Windows il livello va provato dal vivo, la documentazione dice solo che dipende dal sistema */
    questa.setAlwaysOnTop(true, 'screen-saver');
    if (hud) {
      questa.webContents.setZoomMode('isolated');
      questa.webContents.on('did-finish-load', () => questa.webContents.setZoomFactor(1));
      questa.webContents.on('did-start-loading', () => { pronta = false; questa.hide(); cambia(); });
      questa.webContents.on('render-process-gone', () => { pronta = false; questa.hide(); cambia(); });
      for (const e of ['focus','blur','move','resize']) questa.on(e, cambia);
      questa.on('focus', () => {
        if (ultimaValida()) segnalaFuoco?.(ultimo);
      });
      function ultimaValida() { return finestra === questa && hud && ultimo && !questa.isDestroyed(); }
    }
    /*
     * fuori dalle catture (Windows: WDA_EXCLUDEFROMCAPTURE), come vuole il bozzetto («bolla e cursore non compaiono»). ⛔ N4 della seconda revisione: il modello quindi
     *   NON la vede, ma i suoi clic la colpirebbero, perché sta sopra a tutto e non lascia passare i clic. Per questo prima di ogni clic il server dice dove va, e la
     *   bolla si toglie da lì (`bolla-scansa.mjs`). Hermes fa passare i clic con un canale verso la pagina (`hud-ipc.ts:173`), che qui non c'è.
     */
    protetta = null;
    try { questa.setContentProtection(true); protetta = questa; } catch { registro('Bolla: protezione dalle catture non disponibile.'); }
    /* N5 della seconda revisione: si mostra solo una pagina arrivata con 200. Senza la pagina (404) o con un caricamento fallito resta nascosta, e si dice */
    questa.webContents.on('did-navigate', (_evento, _indirizzo, codice) => {
      pronta = codice === 200;
      if (!pronta && !questa.isDestroyed()) { questa.hide(); registro(`Bolla: la pagina non c'è (HTTP ${codice}); la bolla resta nascosta.`); }
    });
    questa.webContents.on('did-fail-load', (_evento, codice, descrizione, _indirizzo, cornicePrincipale) => {
      if (cornicePrincipale !== true) return;
      pronta = false;
      if (!questa.isDestroyed()) { questa.hide(); registro(`Bolla: caricamento non riuscito (${descrizione || codice}); la bolla resta nascosta.`); }
    });
    questa.webContents.on('did-finish-load', () => { if (pronta && finestra === questa) quandoPronta(); });
    questa.webContents.setWindowOpenHandler(({ url }) => {
      if (hud && url === 'talos-bolla:rilascia' && finestra === questa) questa.blur();
      if (url === INDIRIZZO_PORTA_DAVANTI && hud && finestra === questa && ultimo?.phase === 'payment') {
        if (ultimo.requestId && verificaHud(questa)) {
          try {
            questa.setAlwaysOnTop(false);
            inChat = true;
            portaDavanti();
          } catch { tornaAllaBarra(); }
        }
      } else if (url === INDIRIZZO_PORTA_DAVANTI && (!hud || (finestra === questa && verificaHud(questa)
        && ['working','private','review'].includes(ultimo?.phase)))) setImmediate(portaDavanti);
      return { action: 'deny' };
    });
    questa.webContents.on('will-navigate', (evento, destinazione) => { if (hud || !stessaOrigine(destinazione, base)) evento.preventDefault(); });
    questa.webContents.on('will-redirect', (evento) => { if (hud || !stessaOrigine(evento.url, base)) evento.preventDefault(); });
    questa.webContents.on('preferred-size-changed', (_evento, misura) => {
      if (questa.isDestroyed()) return;
      if (hud) {
        if (ultimo && misura?.height > 0 && Number.isFinite(misura.height)) {
          altezza = misura.height;
          try { posiziona(); } catch { erroreHud = true; questa.hide(); }
        }
        return;
      }
      const attuali = questa.getBounds();
      scansa.ridimensiona(questa, attuali, nuoviConfini(attuali, misura, areaDi(attuali)));
    });
    let timer = null;
    questa.on('move', () => {
      if (hud) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (questa.isDestroyed()) return;
        const { x, y, width, height } = questa.getBounds();
        if (!scansa.mossaDallaPersona({ x, y, width, height })) return; // si è scansata da sola: il posto della persona resta quello
        try { salvaPosto(filePosto, { centro: Math.round(x + width / 2), fondo: y + height }); } catch { registro('Bolla: impossibile salvare il posto.'); }
      }, ritardoSalva);
    });
    /* a riposo resta una pillola: si mostra senza rubare il fuoco */
    questa.once('ready-to-show', () => { appari(questa); });
    /* una finestra distrutta si riconosce da `isDestroyed()`: `aggiorna` e `mostra` la rifanno, e la creazione azzera `caricata` */
    questa.on('closed', () => { clearTimeout(timer); });
    return questa;
  }

  /** Dopo la principale, alla stessa generazione: crea se serve, ricarica solo se il server è cambiato. Vero se ha caricato. */
  async function aggiorna(nuovaBase, nuovaGenerazione) {
    if (!accesa && !hud) return false;
    base = nuovaBase; generazione = nuovaGenerazione;
    if (!finestra || finestra.isDestroyed()) { pronta = false; finestra = crea(); caricata = null; }
    if (caricata === nuovaGenerazione) return false;
    pronta = false; // la ridice `did-navigate` della pagina nuova
    const questa = finestra;
    await questa.loadURL(indirizzoBolla(nuovaBase) + (hud ? '#hud' : ''));
    if (finestra === questa) caricata = nuovaGenerazione;
    return true;
  }

  function mostra() {
    if (!accesa || hud) return;
    if ((!finestra || finestra.isDestroyed()) && base) aggiorna(base, generazione).catch(() => registro('Bolla: caricamento non riuscito.'));
    if (!finestra || finestra.isDestroyed()) return;
    if (!pronta) { registro('Bolla: la pagina non è pronta, la bolla non si apre.'); return; }
    const questa = finestra;
    appari(questa, () => { questa.show(); questa.focus(); });
  }

  /**
   * N4: dove sta la bolla visibile, in PIXEL FISICI dello schermo, per chi deve evitarla (il computer use cattura e clicca in pixel fisici); `null` se non si vede.
   * 03/11 (Computer use): `getBounds()` è in DIP, e a scala 150% la zona finiva altrove (`fisico`).
   */
  function rettangoloFisico() {
    if (!finestra || finestra.isDestroyed() || !finestra.isVisible()) return null; // spenta non ha mai una finestra
    return fisico(finestra, finestra.getBounds());
  }

  /** Il numero della finestra per Windows: il server la salta quando conta chi prende i clic, perché si scansa. `null` senza finestra o con la barra approvata. */
  function numero() { return hud || !finestra || finestra.isDestroyed() ? null : idNativo(finestra); }

  /**
   * FE-073: un messaggio nella pagina della bolla, con `postMessage` sulla sua stessa finestra (la pagina accetta solo quella sorgente e quell'origine, `bolla.js`).
   *   Vero se consegnato a una pagina arrivata con 200; falso senza finestra o con la pagina non pronta: chi manda riprova a `quandoPronta`.
   */
  function posta(messaggio) {
    if (!finestra || finestra.isDestroyed() || !pronta) return false; // spenta non ha finestra
    finestra.webContents.executeJavaScript(`postMessage(${JSON.stringify(messaggio)}, location.origin)`).catch(() => registro('Bolla: messaggio non consegnato.'));
    return true;
  }

  function registraScorciatoia() {
    if (!accesa) return stato;
    let ok = false;
    try { ok = !globalShortcut.isRegistered(scorciatoia) && globalShortcut.register(scorciatoia, mostra); } catch { ok = false; }
    stato = { registrata: ok, occupata: !ok, scorciatoia };
    if (!ok) registro(`Bolla: la scorciatoia ${scorciatoia.replace('Control', 'Ctrl')} non è registrata, la usa un altro programma. La bolla si apre dal menu del vassoio.`);
    return stato;
  }

  function voceDelMenu() {
    /* `lingua` può essere una funzione: `app.getLocale()` vale solo dopo `ready` */
    return accesa ? { id: 'mostra-bolla', label: etichettaBolla(typeof lingua === 'function' ? lingua() : lingua, stato), click: mostra } : null;
  }

  function rilasciaScorciatoia() {
    if (stato.registrata) { try { globalShortcut.unregister(scorciatoia); } catch { /* già rilasciata */ } }
    stato = { ...stato, registrata: false };
  }

  function chiudi() {
    rilasciaScorciatoia();
    if (finestra && !finestra.isDestroyed()) finestra.destroy();
  }

  /** Owner 28/12/2026: accesa solo mentre un compito è in corso. La finestra la fa `aggiorna`; spenta non restano finestra, scorciatoia né voce del vassoio. */
  function accendi(si) {
    const ora = daArgomento || si;
    if (!si && daArgomento) scansa.torna();
    if (ora === accesa) return;
    accesa = ora;
    if (ora) { if (!hud) registraScorciatoia(); return; }
    rilasciaScorciatoia();
    if (!hud && finestra && !finestra.isDestroyed()) finestra.destroy(); // la barra approvata ha la sua vita (`modalitaHud`)
    scansa.abbandona();
  }

  /** La persona ci sta scrivendo o cliccando: non si toglie da sotto le mani. */
  function aFuoco() { try { return Boolean(finestra) && !finestra.isDestroyed() && finestra.isFocused() === true; } catch { return false; } }

  function protezioneAttiva() {
    try {
      return pronta && Boolean(finestra) && protetta === finestra && !finestra.isDestroyed()
        && finestra.isVisible() === true && finestra.webContents.isCrashed() === false && finestra.isContentProtected() === true;
    } catch { return false; }
  }
  return { aggiorna, mostra, accendi, aFuoco, registraScorciatoia, voceDelMenu, chiudi, rettangoloFisico, scansa, numero, posta, protezioneAttiva,
    modalitaHud, preparaHud, statoHud, misuraHud, tornaAllaBarra };
}

export function rispondiPreparazione(proc, msg, verifica) {
  if (!proc.connected || msg?.tipo !== 'cu-prova-barra' || typeof msg.id !== 'string' || msg.id.length !== 36) return;
  let ok = false;
  try { ok = verifica() === true; } catch { /* nessuna prova */ }
  try { proc.send({ tipo: 'cu-esito-barra', id: msg.id, ok }, () => {}); } catch { /* figlio uscito */ }
}
