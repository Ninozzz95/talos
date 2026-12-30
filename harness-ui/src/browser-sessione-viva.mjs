/**
 * Il browser VIVO di una sessione: un Chromium di sistema pilotato dal nostro server.
 *
 * ⛔ 07/09/2026, owner: «bisogna trovare un modo per visualizzare ogni fottuta pagina web —
 *   dobbiamo fare meglio degli altri». Il tag `iframe` non può farlo: un sito che vieta la cornice
 *   lascia un rettangolo grigio, e Chrome ci carica dentro la propria pagina d'errore sparando un
 *   `load` regolare, così nemmeno il ripiego scatta. Tutti i concorrenti diretti usano un browser
 *   VERO — Hermes un `webview` di Electron, altri il Chrome dell'utente via estensione oppure
 *   un browser in-app — e i servizi che lo fanno da server (Browserbase, Steel, Cloudflare
 *   Browser Run) ne trasmettono lo schermo via CDP invece di incorniciarlo.
 *
 * ⭐ Il nostro vantaggio, e non è estetico: il browser lo apre il SERVER, cioè lo stesso posto dove
 *   gira l'agente e dove vive il dev server. `localhost:5173` è vero per tutti e due, senza tunnel.
 *   Hermes dichiara nel proprio `preview-reach.ts` che col gateway cloud quel problema non ha
 *   soluzione: qui non si pone.
 *
 * Questo modulo è il COLLANTE fra i tre pezzi già provati, e non ne duplica nessuno:
 *   `browser-vivo.mjs`   trova e avvia il Chromium, parla CDP
 *   `browser-stream.mjs` trasmette i fotogrammi e riporta indietro i gesti
 *   `browser-annota.mjs` mette l'overlay nella pagina e descrive un elemento
 *
 * ── I tre vincoli che la ricerca ha aggiunto, e che dal nostro codice non si vedevano ───────────
 *
 * 1. ⛔ UNA SCHEDA NON È UN CONFINE. Le schede aperte nel contesto predefinito **si scambiano
 *    cookie, localStorage e sessionStorage**: due sessioni TALOS che aprono due pagine si
 *    vedrebbero i dati a vicenda. Il confine è il BrowserContext, che è un confine di *storage*,
 *    non di finestra — schede di contesti diversi stanno nella stessa finestra senza problemi.
 *    ⇒ Un contesto per sessione, creato con `Target.createBrowserContext` e buttato con
 *    `Target.disposeBrowserContext` quando la sessione chiude.
 *    (vercel-labs/agent-browser #1068 e la guida CDP di browser-use, lette il 07/09/2026.)
 *
 * 2. ⛔ UNA SCHEDA PUÒ MORIRE SENZA DIRCELO (crash del renderer, la persona che la chiude nella
 *    finestra vera). Senza ascoltare `Target.detachedFromTarget` il gestore continua a credere
 *    viva una scheda che non c'è più, e ogni comando successivo fallisce in un modo che non
 *    somiglia alla causa. ⇒ Si ascolta, e la scheda morta si toglie dalla mappa subito.
 *    (Il pattern «SessionManager come unica fonte di verità», stessa guida.)
 *
 * 3. ⛔ LA DURATA È IL COSTO. Sui servizi in cloud si paga al minuto («optimizing your agent to
 *    close sessions promptly is the largest cost lever», Steel, 07/09/2026); qui non si paga in
 *    denaro ma in RAM sul computer di chi ci lavora — una scheda dimenticata tiene vivo un
 *    Chromium intero. ⇒ Una scadenza per inattività: niente gesti, niente trasmissione, niente
 *    navigazioni per un tempo dichiarato ⇒ la scheda si chiude da sé (`browser-scadenza.mjs`: 10 minuti, 60 se ci si è lavorato).
 *
 * ── E la regola che vale su tutto ───────────────────────────────────────────────────────────────
 * ⛔ Una sola finestra per tutto il server: aprire un browser per sessione vorrebbe dire N processi
 *   Chrome sul computer di chi ci lavora.
 * ⛔ Il profilo è NOSTRO e sta fuori dal progetto: TALOS non tocca mai il profilo personale, non
 *   vede le tue schede e non eredita i tuoi cookie.
 * ⛔ Ciò che arriva dalla pagina (testo, HTML, errori di console) è contenuto NON AFFIDABILE:
 *   diventa un dato dentro un pacchetto, mai un'istruzione per il modello.
 */
import { join } from 'node:path';
import { radiceScratch } from './scratch.mjs';
import { avviaBrowserVivo, trovaChromium, creaClientCdp, vaiA } from './browser-vivo.mjs';
import { avviaTrasmissione, fermaTrasmissione, mandaClic, mandaTasto, mandaRotella, ridimensiona } from './browser-stream.mjs';
import { apriSchedaIsolata } from './browser-isolamento.mjs';
import { creaScadenza, INATTIVITA_MS } from './browser-scadenza.mjs';
import { installaOverlay, descriviElemento, raccogliErrori } from './browser-annota.mjs';

/**
 * Dove vive il profilo del browser pilotato: fuori dal progetto, sotto la radice dei temporanei di TALOS.
 * ⛔ Owner, 24/09/2026: prima stava in `%TEMP%\talos-browser-vivo`; ora sta nella radice (`src/scratch.mjs`) ed è
 *   soggetto alla sua pulizia (24 ore senza scritture nel sottoalbero): il profilo si ricrea alla navigazione dopo,
 *   perché `avviaBrowserVivo` crea la cartella con `mkdir` ricorsivo (`browser-vivo.mjs:278`). Il nome resta
 *   stabile: una sola finestra per server, un solo profilo. La vecchia cartella in TEMP la toglie la pulizia d'avvio.
 */
export function cartellaProfiloPredefinita(base = radiceScratch()) {
  return join(base, 'talos-browser-vivo');
}

export { INATTIVITA_MS };

export function errorePagina(codice, messaggio, causa) {
  const e = new Error(messaggio);
  e.code = codice;
  if (causa) e.cause = causa;
  return e;
}

export function creaGestoreBrowserVivo({
  trovaFn = trovaChromium,
  avviaFn = avviaBrowserVivo,
  clientFn = creaClientCdp,
  connettiFn = null, // (wsUrl) => Promise<socket ws>, iniettata da chi crea il gestore
  cartellaProfilo = cartellaProfiloPredefinita(),
  schedeMassime = 6,
  inattivitaMs = INATTIVITA_MS,
  orologio = () => Date.now(),
  intervallo, fermaIntervallo, // il controllo periodico delle scadenze: iniettabile dalle prove
} = {}) {
  let finestra = null; // {browser, cdp, socket, canale, staccaMorte}
  const schede = new Map(); // sessionId → {cdpSessionId, targetId, contestoId, url, ferma, errori, staccaErrori, toccataA}

  const scadenza = creaScadenza({ inattivitaMs, orologio, intervallo, fermaIntervallo });
  const { tocca } = scadenza;

  /** La scheda è morta là fuori: si toglie dalla mappa, senza provare a parlarle. */
  function dimentica(targetId) {
    for (const [sessionId, scheda] of schede) {
      if (scheda.targetId !== targetId) continue;
      if (scheda.staccaErrori) { try { scheda.staccaErrori(); } catch { /* già staccati */ } }
      scheda.ferma = null;
      schede.delete(sessionId);
      return sessionId;
    }
    return null;
  }

  /*
   * ⛔ C1b (10/10/2026). Il Chromium pilotato può andarsene senza dircelo (un crash, la persona che ne chiude la finestra):
   *   `finestra` restava in piedi con la connessione chiusa, e ogni apertura dopo falliva finché il server non ripartiva.
   *   Prima di riusarlo si guarda se è vivo, come fa Hermes (`tools/browser_tool_session.py:366-380`, letto il 10/10/2026).
   */
  function finestraMorta(f) {
    const processo = f.browser?.processo;
    return f.cdp?.chiuso === true || (processo != null && (processo.exitCode != null || processo.signalCode != null));
  }

  /** Il browser è morto: anche le sue schede lo sono. Si dimenticano tutte e si chiude quel che resta (nessuno zombie). */
  async function scartaFinestraMorta() {
    const f = finestra;
    finestra = null;
    for (const scheda of schede.values()) {
      if (scheda.staccaErrori) { try { scheda.staccaErrori(); } catch { /* già staccati */ } }
      scheda.ferma = null; // chi la seguiva lo scopre dalla sua funzione di stop, che ormai non tocca niente
    }
    schede.clear();
    try { f.staccaMorte?.(); } catch { /* idem */ }
    try { f.staccaNavigazione?.(); } catch { /* idem */ }
    try { f.staccaDentroDocumento?.(); } catch { /* idem */ }
    try { f.cdp.chiudi(); } catch { /* il socket è già andato */ }
    try { await f.browser.chiudi(); } catch { /* il processo è già andato */ }
  }

  /* `scala`: la densità dello schermo di chi apre la PRIMA pagina; il Chromium la tiene finché vive (si fissa al lancio) */
  async function assicuraFinestra({ scala = 1 } = {}) {
    if (finestra && !finestraMorta(finestra)) return finestra;
    if (finestra) await scartaFinestraMorta();
    const trovato = trovaFn();
    if (!trovato) {
      throw errorePagina('BROWSER_VIVO_ASSENTE',
        'Cannot find a Chromium browser on this computer. TALOS uses an already installed one — Chrome or Edge — and does not download its own.');
    }
    const browser = await avviaFn({ percorso: trovato.percorso, cartellaProfilo, scala });
    if (typeof connettiFn !== 'function') {
      await browser.chiudi();
      throw errorePagina('BROWSER_VIVO_SENZA_CONNESSIONE', 'There is no way to connect to the browser (connettiFn)');
    }
    let socket;
    try {
      socket = await connettiFn(browser.wsUrl);
    } catch (causa) {
      await browser.chiudi();
      throw errorePagina('BROWSER_VIVO_CONNESSIONE_FALLITA', 'The browser started but does not answer the control protocol', causa);
    }
    const cdp = clientFn(socket);
    // vincolo 2: la verità su chi è vivo la dice il browser, non la nostra mappa
    const staccaMorte = cdp.su('Target.detachedFromTarget', (evento) => { if (evento?.targetId) dimentica(evento.targetId); });
    /*
     * ⛔ 07/9, trovato dalla prova C25: cliccando un link DENTRO la pagina, TALOS continuava a
     *   credere di stare all'indirizzo di prima — la barra mostrava il vecchio, e chi rileggeva la
     *   pagina rileggeva quella sbagliata. Una pagina viva naviga per conto suo (un clic, un
     *   redirect, un `history.pushState`): l'indirizzo lo dice il browser, non la nostra memoria.
     */
    const segnaIndirizzo = (sessione, url) => {
      if (!url) return;
      for (const scheda of schede.values()) {
        if (scheda.cdpSessionId === sessione) { scheda.url = url; tocca(scheda); }
      }
    };
    const daContesto = (contesto) => (typeof contesto === 'string' ? contesto : contesto?.sessionId);
    const staccaNavigazione = cdp.su('Page.frameNavigated', (evento, contesto) => {
      const frame = evento?.frame;
      if (!frame || frame.parentId) return; // solo il frame principale: un iframe dentro la pagina non è «la pagina»
      segnaIndirizzo(daContesto(contesto), frame.url);
    });
    /*
     * ⛔⛔ 07/9 — misurato sul 4174 cliccando «Issues» dentro github: la pagina cambiava DAVVERO
     *   (l'annotazione leggeva «Issues Search Issues…») e l'indirizzo di TALOS restava quello di
     *   prima. Causa: i siti moderni navigano SENZA ricaricare il documento (`history.pushState`,
     *   Turbo, i router delle SPA), e `Page.frameNavigated` non scatta — è il limite che il modulo
     *   del motore aveva dichiarato e lasciato aperto. `Page.navigatedWithinDocument` è l'evento che
     *   racconta proprio quel caso: senza, la barra mente su metà del web.
     */
    const staccaDentroDocumento = cdp.su('Page.navigatedWithinDocument', (evento, contesto) => {
      segnaIndirizzo(daContesto(contesto), evento?.url);
    });
    finestra = { browser, cdp, socket, canale: trovato.canale, staccaMorte, staccaNavigazione, staccaDentroDocumento };
    return finestra;
  }

  async function chiudiFinestraSeVuota() {
    if (!finestra || schede.size > 0) return;
    const f = finestra;
    finestra = null;
    try { f.staccaMorte?.(); } catch { /* l'ascoltatore può essere già andato */ }
    try { f.staccaNavigazione?.(); } catch { /* idem */ }
    try { f.staccaDentroDocumento?.(); } catch { /* idem */ }
    try { f.cdp.chiudi(); } catch { /* il socket può essere già andato */ }
    try { await f.browser.chiudi(); } catch { /* idem per il processo */ }
  }

  function schedaDi(sessionId) {
    const scheda = schede.get(sessionId);
    if (!scheda) throw errorePagina('BROWSER_VIVO_SCHEDA_ASSENTE', 'This session has no page open');
    return scheda;
  }

  const gestore = {
    /** Apre (o riusa) la scheda di questa sessione e ci porta l'indirizzo. */
    async apri(sessionId, url, { larghezza = 1280, altezza = 800, scala = 1 } = {}) {
      if (!sessionId) throw errorePagina('BROWSER_VIVO_SENZA_SESSIONE', 'The session the tab belongs to is required');
      await gestore.raccogliScadute();
      if (!schede.has(sessionId) && schede.size >= schedeMassime) {
        throw errorePagina('BROWSER_VIVO_TROPPE_SCHEDE', `Too many pages open at once: the maximum is ${schedeMassime}`);
      }
      const { cdp } = await assicuraFinestra({ scala });
      let scheda = schede.get(sessionId);
      if (!scheda) {
        // vincolo 1: un contesto per sessione, così i cookie di una non finiscono nell'altra
        const aperta = await apriSchedaIsolata(cdp).catch(async (causa) => { await chiudiFinestraSeVuota(); throw causa; });
        scheda = {
          cdpSessionId: aperta.sessionId, targetId: aperta.targetId, contestoId: aperta.contestoId,
          url: null, ferma: null, errori: null, staccaErrori: null, toccataA: orologio(),
        };
        schede.set(sessionId, scheda);
        scadenza.sorveglia(() => gestore.raccogliScadute(), () => schede.size > 0);
        await ridimensiona(cdp, scheda.cdpSessionId, { larghezza, altezza, scala });
        /*
         * ⛔ L'overlay serve ad ANNOTARE, non a vedere: se non si installa (un frame che non c'è
         *   ancora, un mondo isolato rifiutato) la pagina deve aprirsi lo stesso, senza gli spilli.
         *   Trovato da un test, non da una lettura: la prima versione faceva fallire l'apertura
         *   INTERA perché il mondo isolato non era pronto — cioè rompeva la cosa principale per la
         *   cosa accessoria. Chi non ha l'overlay lo dichiara (`annotabile: false`), non lo finge.
         */
        try {
          await installaOverlay(cdp, scheda.cdpSessionId);
          scheda.annotabile = true;
        } catch (causa) {
          scheda.annotabile = false;
          scheda.motivoNonAnnotabile = causa instanceof Error ? causa.message : String(causa);
        }
        try {
          const errori = raccogliErrori(cdp, scheda.cdpSessionId);
          scheda.errori = errori;
          scheda.staccaErrori = errori.smetti;
        } catch { scheda.errori = null; scheda.staccaErrori = null; }
      }
      tocca(scheda); // il controllo periodico non deve chiuderla mentre sta navigando
      const esito = await vaiA(cdp, scheda.cdpSessionId, url);
      scheda.url = esito.url || url;
      tocca(scheda);
      return { ok: esito.ok, stato: esito.stato, errore: esito.errore ?? null, ...(esito.erroreChiave ? { erroreChiave: esito.erroreChiave, ...(esito.erroreParams ? { erroreParams: esito.erroreParams } : {}) } : {}), url: scheda.url, canale: finestra?.canale ?? null, isolata: Boolean(scheda.contestoId), annotabile: Boolean(scheda.annotabile) };
    },

    /** Comincia a trasmettere: `onFrame` riceve un fotogramma per volta. Torna la funzione per smettere. */
    async segui(sessionId, onFrame, opzioni = {}) {
      const scheda = schedaDi(sessionId);
      if (scheda.ferma) await scheda.ferma();
      /*
       * ⛔ 07/9 — il fotogramma porta anche l'INDIRIZZO corrente. Misurato sul 4174: cliccando
       *   «Issues» dentro github la pagina navigava davvero, il server lo sapeva (`frameNavigated` e
       *   `navigatedWithinDocument`) e la barra dell'indirizzo di TALOS mostrava ancora la pagina di
       *   prima — visto nello screenshot. Chi guarda deve poter fidarsi di quella barra: dire dove
       *   sei è metà del mestiere di un browser.
       */
      const finestraDelSeguito = finestra;
      const trasmissione = await avviaTrasmissione(finestraDelSeguito.cdp, scheda.cdpSessionId, opzioni, (frame) => {
        tocca(scheda); // chi guarda sta usando la pagina: non è inattiva
        onFrame({ ...frame, url: scheda.url });
      });
      scheda.sceltaTrasmissione = trasmissione.opzioni; // C36: il risveglio al ridimensionamento riparte con queste
      /*
       * ⛔ C1b (10/10/2026, misurato dalla UI sulla 4177: il server moriva alla sesta apertura). Chi tiene questa funzione la chiama
       *   quando la SUA risposta si chiude, e quel momento non lo decide nessuno: può arrivare dopo che la scheda è stata chiusa
       *   (e l'ultima ha portato via il browser: `finestra` è null) o dopo che un seguito nuovo l'ha sostituita. Prima leggeva
       *   `finestra.cdp` a quel momento e lanciava; il rifiuto non lo raccoglieva nessuno e Node 24 chiude il processo.
       *   ⇒ si ferma UNA volta; tocca il flusso solo se è ancora il suo (come la sessione di Hermes, che si ricicla solo se è ancora
       *   quella registrata: `tools/browser_tool_session.py:885-903`); parla col browser con cui è nata, e solo se c'è ancora.
       */
      let fermato = false;
      const ferma = async () => {
        if (fermato) return;
        fermato = true;
        try { trasmissione.sgancia(); } catch { /* l'ascoltatore può essere già andato col client */ }
        if (scheda.ferma !== ferma) return; // un seguito nuovo, o la morte della scheda, l'ha già sostituito: il flusso non è più suo
        scheda.ferma = null;
        tocca(scheda); // da qui nessuno la guarda più: il conto della scadenza parte adesso
        scheda.sceltaTrasmissione = null;
        if (finestra !== finestraDelSeguito) return; // il browser con cui è nato non c'è più: non c'è niente da fermare
        await fermaTrasmissione(finestraDelSeguito.cdp, scheda.cdpSessionId).catch(() => {});
      };
      scheda.ferma = ferma;
      return ferma;
    },

    /** Un gesto della persona: clic, tasto o rotella, già in coordinate della PAGINA. */
    async gesto(sessionId, gesto = {}) {
      const scheda = schedaDi(sessionId);
      scadenza.segnaGesto(scheda, gesto.tipo);
      const cdp = finestra.cdp;
      const s = scheda.cdpSessionId;
      if (gesto.tipo === 'clic') return mandaClic(cdp, s, gesto);
      if (gesto.tipo === 'tasto') return mandaTasto(cdp, s, gesto);
      if (gesto.tipo === 'rotella') return mandaRotella(cdp, s, gesto);
      throw errorePagina('BROWSER_VIVO_GESTO_IGNOTO', `Gesture not recognized: ${gesto?.tipo}`);
    },

    /*
     * ⛔ 08/09/2026, owner: «non si estende a tutto schermo». La misura della finestra pilotata era
     *   fissa a 1280x800 e non c'entrava niente col riquadro che la persona ha davanti: la pagina
     *   arrivava con la forma sbagliata e restavano bande vuote ai lati. Qui la vista dice quanto
     *   e' grande DAVVERO, all'apertura e a ogni ridimensionamento, e la pagina prende quella forma.
     *
     * ⛔ Non ricarica niente: `Emulation.setDeviceMetricsOverride` cambia il viewport della pagina
     *   gia' aperta. Ricaricare per un ridimensionamento perderebbe lo scorrimento, i moduli
     *   compilati a meta' e — su una pagina che l'agente sta leggendo — il lavoro fatto.
     */
    async misura(sessionId, { larghezza, altezza, scala = 1 } = {}) {
      const scheda = schedaDi(sessionId);
      tocca(scheda);
      // C36: il flusso si sveglia solo se qualcuno lo segue (`scheda.ferma` esiste finché c'è un seguito); senza, niente screencast
      const esito = await ridimensiona(finestra.cdp, scheda.cdpSessionId, { larghezza, altezza, scala, sveglia: typeof scheda.ferma === 'function', trasmissione: scheda.sceltaTrasmissione ?? null });
      return { larghezza: esito?.larghezza ?? null, altezza: esito?.altezza ?? null, url: scheda.url };
    },

    /** Il pacchetto di un elemento sotto un punto: selettore, HTML, stili, antenati, errori. */
    async descrivi(sessionId, punto) {
      const scheda = schedaDi(sessionId);
      tocca(scheda);
      const pacchetto = await descriviElemento(finestra.cdp, scheda.cdpSessionId, punto);
      return { ...pacchetto, url: scheda.url, errori: scheda.errori?.errori ?? [] };
    },

    /** Quanti errori la scheda ha raccolto finora: chi apre una pagina li conta prima, e dopo legge solo i suoi. */
    quantiErrori(sessionId) {
      const raccolta = schede.get(sessionId)?.errori;
      return raccolta?.totale ?? raccolta?.errori?.length ?? 0; // R2: tutte, non solo le prime 20
    },

    /*
     * Owner 27/10/2026 (server locali, attrezzo `local_page`): ciò che il MODELLO vede della pagina aperta nella scheda della
     *   conversazione — il testo, gli errori della console da `daErrore` in poi, o una foto. È la stessa scheda che la persona
     *   guarda nel Browser. Come Cline (foto e console dopo ogni azione del suo browser) e Hermes (testo tagliato, mai intero).
     * ⛔ Il testo di una pagina di sviluppo arriva spesso DOPO il `load` (Vite e le SPA disegnano da script): si aspetta fino a
     *   `attesaTestoMs` che il testo ci sia e smetta di cambiare, poi si legge comunque quel che c'è.
     */
    async leggi(sessionId, { guarda = 'text', daErrore = 0, attesaTestoMs = 2000, pausaMs = 250 } = {}) {
      const scheda = schedaDi(sessionId);
      tocca(scheda);
      const { cdp } = finestra;
      if (guarda === 'console') {
        /* R2: le ultime 20 della scheda, da `daErrore` (un numero del conto totale) in poi */
        const raccolta = scheda.errori;
        const recenti = raccolta?.recenti ?? raccolta?.errori ?? [];
        const primo = (raccolta?.totale ?? recenti.length) - recenti.length;
        const errori = recenti.slice(Math.max(0, (Number(daErrore) || 0) - primo));
        return { url: scheda.url, console: errori.map((e) => `[${e.tipo}] ${e.testo}`) };
      }
      if (guarda === 'screenshot') {
        const foto = await cdp.invia('Page.captureScreenshot', { format: 'png' }, scheda.cdpSessionId);
        return { url: scheda.url, immagine: typeof foto?.data === 'string' && foto.data ? { base64: foto.data, mime: 'image/png' } : null };
      }
      const leggiTesto = async () => {
        const r = await cdp.invia('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""', returnByValue: true }, scheda.cdpSessionId);
        return typeof r?.result?.value === 'string' ? r.result.value : '';
      };
      let testo = await leggiTesto();
      for (let atteso = 0; atteso < attesaTestoMs; atteso += pausaMs) {
        await new Promise((fatto) => { setTimeout(fatto, pausaMs); });
        const ora = await leggiTesto();
        if (ora && ora === testo) break;
        testo = ora;
      }
      return { url: scheda.url, testo };
    },

    /** Chiude la scheda di questa sessione; l'ultima porta via anche il browser. */
    async chiudi(sessionId) {
      const scheda = schede.get(sessionId);
      if (!scheda) return { chiusa: false };
      if (scheda.ferma) await scheda.ferma().catch(() => {});
      if (scheda.staccaErrori) { try { scheda.staccaErrori(); } catch { /* già staccati */ } }
      schede.delete(sessionId);
      if (finestra) {
        await finestra.cdp.invia('Target.closeTarget', { targetId: scheda.targetId }).catch(() => {});
        // il contesto se ne va con la scheda: è lui a tenere i cookie, e nessun altro lo usa
        if (scheda.contestoId) await finestra.cdp.invia('Target.disposeBrowserContext', { browserContextId: scheda.contestoId }).catch(() => {});
      }
      await chiudiFinestraSeVuota();
      return { chiusa: true };
    },

    /** vincolo 3: chi non viene toccato da un pezzo se ne va, e col suo Chromium. */
    async raccogliScadute() {
      const scadute = [...schede.entries()].filter(([, s]) => scadenza.scaduta(s)).map(([id]) => id);
      for (const sessionId of scadute) await gestore.chiudi(sessionId).catch(() => {});
      return scadute;
    },

    /** Cosa c'è di vivo adesso — per Doctor e per le prove. */
    stato() {
      const adesso = orologio();
      return {
        finestraAperta: Boolean(finestra),
        canale: finestra?.canale ?? null,
        schede: [...schede.entries()].map(([sessionId, s]) => ({
          sessionId, url: s.url, trasmette: Boolean(s.ferma), isolata: Boolean(s.contestoId), annotabile: Boolean(s.annotabile), fermaDaMs: adesso - s.toccataA,
        })),
        cartellaProfilo,
        inattivitaMs,
      };
    },

    /** Spegne tutto: si chiama quando il server chiude. */
    async spegni() {
      for (const sessionId of [...schede.keys()]) await gestore.chiudi(sessionId).catch(() => {});
      schede.clear();
      scadenza.smetti();
      await chiudiFinestraSeVuota();
    },
  };

  return gestore;
}
