/**
 * ⛔⛔⛔ P0 · PUNTO 7 — IL FAILSAFE DELLA GENERAZIONE, IN UNA PORTA SOLA (16/09/2026).
 *
 * ## Il difetto che questo file chiude
 *
 * TALOS aveva TRE tetti sulla DURATA di una risposta del modello, tutti e tre deadline TOTALI —
 * cioè misurate dall'inizio della chiamata, indifferenti al fatto che il modello stesse parlando:
 *
 *   1. `talosHarness.mjs` · `AbortSignal.timeout(180_000)` su ogni giro, streaming compreso;
 *   2. `runtime-owner-adapter.mjs` · `AbortSignal.timeout(timeoutSeconds * 1000)`, default 60 s;
 *   3. `undici` sotto `fetch` · `headersTimeout` e `bodyTimeout` a 300 s DI SERIE, mai dichiarati.
 *
 * Misurato il 16/09/2026 con un fornitore finto non-OpenRouter che emette un token ogni 2 s per
 * 90 s, col default di 60 s: la risposta veniva **tagliata a 60 s mentre i token arrivavano**, e
 * l'errore diceva «Il fornitore ha superato il tempo massimo» — una bugia, il fornitore stava
 * rispondendo benissimo.
 *
 * ⛔ È la stessa forma del tetto sui GIRI, tolto l'11/09/2026 (`giri-senza-tetto.test.mjs`): *un
 *   tetto sulla durata non è una guardia contro il guasto — è una guardia contro il TEMPO, e il
 *   primo a incontrarla è il compito lungo ma SANO*.
 *
 * ## Perché un'INATTIVITÀ e non un numero più grande
 *
 * Alzare 60 a 600 sposta il muro, non lo toglie: il giorno del prompt da 200k token su CPU si
 * ripresenta identico. La domanda giusta non è «quanto può durare» ma «da quanto tempo è MORTO».
 *
 * Ricerca fatta PRIMA di scrivere, 16/09/2026:
 *  · **OpenAI Codex CLI** — `DEFAULT_STREAM_IDLE_TIMEOUT_MS = 300_000`
 *    (`codex-rs/model-provider-info/src/lib.rs`): un'inattività dello stream, non un tetto totale.
 *  · **openai/codex#39771**, «High-reasoning Responses WebSocket idle timeout is a false
 *    dead-stream (model resumed after 8.5 min of no text frames)»: con ragionamento alto perfino
 *    CINQUE minuti di silenzio sono normali, e l'issue conclude che «lowering the stream idle
 *    timeout globally is not a safe fix because healthy reasoning can produce no response frames
 *    for that length of time».
 *  · **openai/codex#23807** e **#31376**: stalli di ESATTAMENTE 300 s fra un risultato di attrezzo
 *    e la richiesta successiva — la firma inconfondibile di un tetto di trasporto che nessuno ha
 *    dichiarato (i nostri 300 s di undici).
 *  · **ggml-org/llama.cpp#22997** e `tools/server/README.md`: durante il *prefill* di un prompt
 *    lungo llama-server non manda **nessun byte** per minuti; da lì `sse_ping_interval`, i commenti
 *    SSE emessi apposta per rendere osservabile un canale vivo che tace.
 *  · **OpenRouter · Streaming**: durante l'elaborazione il canale porta commenti SSE
 *    (`: OPENROUTER PROCESSING`) come keep-alive.
 *  · **Anthropic** (anthropics/anthropic-sdk-python#1698): sopra i ~10 minuti lo streaming diventa
 *    obbligatorio — cioè il primo fornitore al mondo mette la sua soglia di «operazione lunga ma
 *    sana» a dieci minuti, non a uno.
 *
 * ⇒ **30 minuti.** Il numero non è tondo per caso: è ~6× l'inattività di Codex e ~3× la soglia
 *   Anthropic, cioè ampiamente oltre il peggior silenzio SANO documentato (8,5 minuti misurati
 *   nell'issue #39771), e comunque un ordine di grandezza sotto «per sempre». Chi ha un caso
 *   peggiore lo dice con `TALOS_GENERATION_IDLE_MS`.
 *
 * ## Cosa NON è questo failsafe
 *
 * ⛔ Non è un timeout di generazione, e l'errore che produce non deve dirlo: quando scatta, il
 *   canale è **morto** — nessun byte, nessun commento, per mezz'ora. La classe è `rete`
 *   («la connessione con il fornitore del modello è caduta»), ed è TRANSITORIA: una ricerca caduta
 *   così si può riprendere. Chiamarlo «timeout» manderebbe a studiare il modello invece del cavo.
 *
 * ⛔ Non sostituisce lo STOP della persona, che resta la prima e più veloce via d'uscita: qui il
 *   `userSignal` è sempre onorato per primo, e la prova `P0-D-08`/`P0-D-09` misura che chiude in
 *   meno di un secondo anche su un fornitore che tace.
 */
import { subscribe } from 'node:diagnostics_channel';

/**
 * Trenta minuti. Vedi la motivazione in testa al file: è oltre il peggior silenzio SANO
 * documentato (8,5 min, openai/codex#39771), non un numero scelto perché suona grande.
 */
export const INATTIVITA_GENERAZIONE_MS_PREDEFINITA = 1_800_000;

/**
 * ⛔ Sotto il minuto non è un failsafe, è il tetto di prima con un altro nome: un prefill lungo su
 * CPU tace molto più a lungo. Chi scrive un valore più basso lo sta usando per il verso sbagliato.
 */
export const INATTIVITA_GENERAZIONE_MS_MINIMA = 60_000;

/** Il nome della variabile, in un posto solo: lo cita il README e lo leggono i test. */
export const VARIABILE_INATTIVITA_GENERAZIONE = 'TALOS_GENERATION_IDLE_MS';

/*
 * ⛔ F-ENG-4 (stress test della 0.5.0, 08/10/2026, sessione b7fb2459; decisione owner 09/10 «5 minuti, poi ritenta»). Il
 * failsafe qui sopra conta OGNI byte, commenti SSE compresi: è giusto per dire «il canale è morto», ma non vede un fornitore
 * vivo che non manda più NIENTE di utile. Misurato: 53 caratteri, poi 20 minuti di soli segnali di vita, poi 32.000 token
 * fatturati. Il secondo guardiano conta solo i DATI (testo, ragionamento, chiamate, la fine della risposta) e parte solo dopo
 * il primo dato: prima, un prefill lungo su CPU tace per minuti ed è sano (llama.cpp#22997), e lì restano le guardie di sopra.
 * Cinque minuti come Codex (`stream_idle_timeout_ms` 300000) e OpenCode (`chunkTimeout` 300000); Hermes usa 120 s
 * (`HERMES_STREAM_READ_TIMEOUT`). Lo zero lo spegne; un valore illeggibile torna al predefinito.
 */
export const INATTIVITA_DATI_MS_PREDEFINITA = 300_000;
export const VARIABILE_INATTIVITA_DATI = 'TALOS_STREAM_IDLE_MS';
/** @returns {number} millisecondi; `0` significa nessuna sorveglianza dei dati */
export function leggiInattivitaDatiMs(env = process.env) {
  const grezzo = env?.[VARIABILE_INATTIVITA_DATI];
  if (grezzo === undefined || grezzo === null || String(grezzo).trim() === '') return INATTIVITA_DATI_MS_PREDEFINITA;
  const valore = Number(grezzo);
  if (!Number.isFinite(valore) || valore < 0) return INATTIVITA_DATI_MS_PREDEFINITA;
  return Math.round(valore);
}

/**
 * Il silenzio del fornitore: nessun byte E nessun commento SSE per tutto il limite.
 *
 * ⛔ `classe: 'rete'` e non `'timeout-fornitore'`: `classificaGuasto` in `runtime-owner-adapter.mjs`
 *   legge questo `code` ESPLICITAMENTE, invece di lasciare che la tabella dei segni indovini dal
 *   testo del messaggio — un filtro che riconosce la MENZIONE di una parola non riconosce la cosa.
 */
export class SilenzioDelFornitoreError extends Error {
  constructor(limiteMs) {
    const minuti = Math.max(1, Math.round(limiteMs / 60_000));
    super(`Connection with the provider interrupted: no data for ${minuti} minutes.`);
    this.name = 'SilenzioDelFornitoreError';
    this.code = 'PROVIDER_SILENCE';
    this.chiave = 'server.providerOutcome.noData';
    this.params = { minutes: minuti };
    this.classe = 'rete';
    this.transitorio = true;
    this.limiteMs = limiteMs;
  }
}

/**
 * Il limite di inattività, letto dall'ambiente.
 *
 * ⛔ Un valore illeggibile NON spegne la guardia in silenzio: si torna al default e si va avanti.
 *   Lo ZERO invece la spegne davvero, ed è l'unico modo DICHIARATO per farlo — chi lo scrive sa
 *   cosa sta facendo, e la differenza fra «non ho capito il tuo valore» e «hai chiesto niente
 *   guardia» deve restare leggibile.
 * ⛔ Sotto il minimo si SALE al minimo invece di obbedire: vedi `INATTIVITA_GENERAZIONE_MS_MINIMA`.
 *
 * @param {Record<string, string|undefined>} [env]
 * @returns {number} millisecondi; `0` significa nessun failsafe
 */
export function leggiInattivitaGenerazioneMs(env = process.env) {
  const grezzo = env?.[VARIABILE_INATTIVITA_GENERAZIONE];
  if (grezzo === undefined || grezzo === null || String(grezzo).trim() === '') return INATTIVITA_GENERAZIONE_MS_PREDEFINITA;
  const valore = Number(grezzo);
  if (!Number.isFinite(valore) || valore < 0) return INATTIVITA_GENERAZIONE_MS_PREDEFINITA;
  if (valore === 0) return 0;
  return Math.max(INATTIVITA_GENERAZIONE_MS_MINIMA, Math.round(valore));
}

/**
 * Il guardiano dell'inattività, in una funzione sola.
 *
 * Aspetta `promessa`; se non si conclude entro `limiteMs` aborta il `controller` e rifiuta con
 * l'errore che `creaErrore` costruisce. Lo `userSignal` vince sempre e subito.
 *
 * ⛔ Nessun timer nuovo «per far quadrare una corsa»: questo È il timer del failsafe, uno solo, e
 *   viene CANCELLATO da ogni via d'uscita (`pulisci`). Il listener sullo stop è `{once:true}` e si
 *   toglie comunque: un ascoltatore lasciato su un segnale che vive quanto la sessione è una
 *   perdita che cresce a ogni giro.
 * ⭐ `programmaTimer`/`annullaTimer` sono iniettabili perché una prova non deve aspettare mezz'ora
 *   per provare la mezz'ora.
 *
 * @template T
 * @param {Promise<T>|T} promessa
 * @param {{limiteMs:number, controller:AbortController, userSignal?:AbortSignal|null,
 *          creaErrore?:(ms:number)=>Error, programmaTimer?:Function, annullaTimer?:Function}} opzioni
 * @returns {Promise<T>}
 */
export function sorvegliaInattivita(promessa, {
  limiteMs,
  controller,
  userSignal = null,
  creaErrore = (ms) => new SilenzioDelFornitoreError(ms),
  programmaTimer = setTimeout,
  annullaTimer = clearTimeout,
} = {}) {
  return new Promise((risolvi, rifiuta) => {
    let conclusa = false;
    let timer = null;
    const pulisci = () => {
      if (timer !== null) annullaTimer(timer);
      userSignal?.removeEventListener?.('abort', fermaUtente);
    };
    const chiudi = (azione, valore) => {
      if (conclusa) return;
      conclusa = true;
      pulisci();
      azione(valore);
    };
    function fermaUtente() {
      const motivo = userSignal.reason ?? new DOMException('Fermato dall’utente', 'AbortError');
      controller.abort(motivo);
      chiudi(rifiuta, motivo);
    }
    /*
     * ⛔⛔⛔ 16/09/2026 — IL GUINZAGLIO SULLA PROMESSA SI ATTACCA PER PRIMO, E SEMPRE.
     *
     * Stava in fondo, dopo un `return` anticipato: se lo Stop era GIÀ arrivato quando questa
     * funzione viene chiamata, si usciva subito e `lettore.read()` restava **senza un solo
     * gestore**. Quando poi il corpo veniva demolito, quella promessa rifiutava nel vuoto: un
     * `unhandledRejection` che esplode dopo, addosso a chi non c'entra.
     * ⛔ Misurato: il difetto è comparso solo quando il guardiano è stato DAVVERO agganciato —
     *   `PH-FALLBACK-20` («stop DOPO che la richiesta è partita») ha cominciato a segnalare
     *   «asynchronous activity after the test ended ... AbortError: This operation was aborted»
     *   pur restando verde come singola prova, e a fallire era il FILE. Finché il guardiano era
     *   inerte non si vedeva niente, perché non c'era nessuna lettura da orfanare.
     * ⭐ `chiudi` è idempotente: chi arriva primo decide, e chi arriva dopo è un no-op. Quindi
     *   attaccare prima non cambia nessun esito — cambia solo che nessuna rejection resta sola.
     */
    Promise.resolve(promessa).then((v) => chiudi(risolvi, v), (e) => chiudi(rifiuta, e));
    if (userSignal?.aborted) { fermaUtente(); return; }
    userSignal?.addEventListener?.('abort', fermaUtente, { once: true });
    /* ⛔ `limiteMs` a zero (o non numerico) = nessun failsafe: si aspetta, e basta. */
    if (Number.isFinite(limiteMs) && limiteMs > 0) {
      timer = programmaTimer(() => {
        const errore = creaErrore(limiteMs);
        controller.abort(errore);
        chiudi(rifiuta, errore);
      }, limiteMs);
      timer?.unref?.();
    }
  });
}

/**
 * Lo stesso guardiano, messo addosso al CORPO di una risposta già arrivata.
 *
 * ⛔ Il conteggio si azzera a ogni **byte**, non a ogni `data:` — quindi i commenti SSE
 *   (`: OPENROUTER PROCESSING`, i ping di llama-server) contano come VITA. Un failsafe che
 *   guardasse solo i pacchetti con contenuto scarterebbe muto proprio ciò che il fornitore manda
 *   apposta per dire «sono vivo», e ucciderebbe la connessione più sana che c'è.
 *
 * ⭐ Perché qui e non solo nel dispatcher: `bodyTimeout` di undici copre il trasporto HTTP, ma non
 *   il motore locale servito da un ponte, né gli SDK nativi, né l'agente ACP. Questo confine li
 *   vede tutti, perché parla di `Response`, e produce un errore NOSTRO e classificato invece di un
 *   `UND_ERR_BODY_TIMEOUT` che arriverebbe in chat come «terminated».
 *
 * @param {Response} risposta
 * @param {{limiteMs:number, userSignal?:AbortSignal|null, programmaTimer?:Function, annullaTimer?:Function}} opzioni
 * @returns {Response} la stessa risposta, col corpo sorvegliato (o intatta se non c'è corpo)
 */
export function sorvegliaCorpoDiGenerazione(risposta, {
  limiteMs,
  userSignal = null,
  programmaTimer = setTimeout,
  annullaTimer = clearTimeout,
} = {}) {
  /*
   * ⛔⛔⛔ 16/09/2026 — QUESTA GUARDIA È NATA DA UN DIFETTO CHE È VISSUTO INVISIBILE PER UN GIRO.
   *
   * L'aggancio scriveva `sorveglia(conCacheDichiarata(await fetch(...)))` e `conCacheDichiarata` è
   * `async`: qui arrivava una **Promise**, non una `Response`. Una Promise non ha `.body`, quindi
   * la riga sotto la restituiva **intatta** — e il failsafe risultava attaccato a niente su
   * deepseek, z.ai, openai e su tutto il percorso cloud, in streaming e non. Nessun errore, nessun
   * avviso: il chiamante riceveva esattamente ciò che aveva passato, e sembrava che funzionasse.
   * A fermare i silenzi era il `bodyTimeout` del dispatcher, 1,2× più tardi e con un altro nome.
   *
   * ⇒ Un contratto violato si DICE. È la stessa lezione di [[il-catch-giusto-nasconde-il-bug-sbagliato]]:
   *   chi degrada in silenzio deve dichiarare quale guasto copre e rilanciare gli errori di
   *   contratto. Qui «non ho un corpo da sorvegliare» è un caso legittimo (una 204, una risposta
   *   già materializzata); «mi hai dato una Promise» non lo è mai.
   */
  if (typeof risposta?.then === 'function') {
    throw new TypeError('sorvegliaCorpoDiGenerazione expects a resolved Response, not a Promise: without `await` failsafe attaches to nothing.');
  }
  if (!Number.isFinite(limiteMs) || limiteMs <= 0) return risposta;
  const corpo = risposta?.body;
  if (!corpo || typeof corpo.getReader !== 'function') return risposta;

  const lettore = corpo.getReader();
  const controller = new AbortController();
  const sorvegliato = new ReadableStream({
    async pull(uscita) {
      try {
        const { done, value } = await sorvegliaInattivita(lettore.read(), {
          limiteMs, controller, userSignal, programmaTimer, annullaTimer,
        });
        if (done) { uscita.close(); return; }
        uscita.enqueue(value);
      } catch (errore) {
        await lettore.cancel(errore).catch(() => {});
        uscita.error(userSignal?.aborted ? (userSignal.reason ?? errore) : errore);
      }
    },
    cancel(motivo) { return lettore.cancel(motivo); },
  });
  return new Response(sorvegliato, {
    status: risposta.status,
    statusText: risposta.statusText,
    headers: risposta.headers,
  });
}

/*
 * ⛔⛔ IL DISPATCHER — e perché NON è `setGlobalDispatcher`.
 *
 * Sotto `fetch` c'è undici, con `headersTimeout` e `bodyTimeout` a **300 s di serie**: se non li
 * si tocca, il tetto che si è appena tolto dal codice resta là sotto, tacito. È il caso di
 * openai/codex#23807 (stalli di esattamente 300 s) e del post di raphael.badia.cc
 * («Fixing Headers Timeout Error with Vercel AI SDK», letto 16/09/2026).
 *
 * La ricetta che circola è `setGlobalDispatcher(new Agent({...}))` dal pacchetto npm `undici`.
 * Qui NON si può e NON si deve:
 *
 *  · `undici` **non è una dipendenza dichiarata** di harness-ui (misurato: non compare in
 *    `package.json`; sul disco c'è solo come dipendenza transitiva di qualcun altro). Aggiungerla
 *    è una dipendenza nuova, e non serve.
 *  · È **globale**: cambierebbe i tetti di OGNI fetch dell'applicazione — ricerca web, hub dei
 *    modelli, proxy delle immagini, MCP. Quelle chiamate devono restare impazienti. Il punto 7
 *    parla della durata del RAGIONAMENTO, non della pazienza di tutto il prodotto.
 *  · Ed è **fragile in modo silenzioso**: misurato il 16/09/2026 su Node v24.18.0, il `fetch`
 *    globale legge `Symbol.for('undici.globalDispatcher.1')`; scrivere solo su `.2` non ha alcun
 *    effetto (prova: 5003 ms con un tetto da 1200 ms, cioè il tetto non ha morso). Una cura che
 *    arriva inerte e non protesta è peggio di nessuna cura.
 *
 * ⇒ Si costruisce un dispatcher **per richiesta**, dalla classe che Node stesso usa già — misurato
 *   funzionante: `fetch(url, { dispatcher })` con tetto 1200 ms su header a 5000 ms fallisce con
 *   `UND_ERR_HEADERS_TIMEOUT` in 1498 ms. Nessuna dipendenza nuova, nessun effetto fuori dalle
 *   chiamate ai fornitori.
 */

/**
 * VELOCITA V1.2 (riga 309 dell owner, 18/12/2026): quanto resta caldo un socket verso un fornitore fra un giro e
 * l altro. undici di serie lo chiude dopo 4 s; un utente vero ci mette di piu a leggere e rispondere, e ogni giro
 * ripagava DNS + TCP + TLS. Con un `Keep-Alive: timeout=N` del server vale il piu corto dei due (undici).
 */
export const KEEP_ALIVE_FORNITORI_MS = 60_000;

/** Costruito una volta sola per limite: un Agent tiene un pool di socket, non se ne fa uno a giro. */
const dispatcherPerLimite = new Map();

/**
 * Il dispatcher undici per le chiamate ai fornitori, con i tetti ALLINEATI al failsafe.
 *
 * ⛔ I tetti del trasporto stanno un po' SOPRA il failsafe (× `MARGINE`), mai sotto: così a
 *   scadere per primo è sempre la NOSTRA guardia, che produce un errore classificato e leggibile,
 *   e mai `UND_ERR_BODY_TIMEOUT`, che in chat arriverebbe come «terminated». Il trasporto è la
 *   rete di sicurezza della rete di sicurezza.
 * ⛔ `limiteMs` a 0 (failsafe spento) ⇒ tetti a 0, che per undici significa **disabilitato**
 *   (docs undici, `Client`/`Dispatcher`): chi spegne la guardia spegne anche i 300 s taciti,
 *   altrimenti spegnerebbe solo quella che si vede.
 *
 * @param {{limiteMs:number, dispatcherGlobale?:any}} opzioni
 * @returns {any|null} il dispatcher, o `null` se questo Node non permette di costruirlo (e allora
 *   restano i 300 s di serie: il chiamante non deve fingere che vada bene, deve dirlo)
 */
export function dispatcherDiGenerazione({ limiteMs, dispatcherGlobale = undefined } = {}) {
  const MARGINE = 1.2;
  const tetto = Number.isFinite(limiteMs) && limiteMs > 0 ? Math.round(limiteMs * MARGINE) : 0;
  if (dispatcherPerLimite.has(tetto)) return dispatcherPerLimite.get(tetto);
  /*
   * La classe arriva dal dispatcher che Node ha già costruito per sé: è lo stesso `Agent` del suo
   * undici interno, senza importarne una seconda copia. Se l'ambiente ha un proxy, quella classe è
   * un `EnvHttpProxyAgent` e accetta le stesse opzioni: si eredita la forma giusta invece di
   * imporne una.
   */
  /* 02/11/2026: Node carica undici solo quando serve, e fino ad allora questo simbolo non c'è (misurato su v24.18.0: nemmeno leggere `fetch`
     basta; `node:http` e `Headers` sì). `server.mjs` importa `node:http` e non lo vede; un processo senza quel modulo sì, e il banco del
     motore ci è caduto. Leggere `Headers` carica undici adesso, senza rete. */
  void globalThis.Headers;
  const attuale = dispatcherGlobale ?? globalThis[Symbol.for('undici.globalDispatcher.1')];
  const Costruttore = attuale?.constructor;
  if (typeof Costruttore !== 'function') return null; // mai ricordato: un null valido per sempre rimetterebbe i 300 s in silenzio
  let costruito = null;
  try {
    /* VELOCITA V1.2: il socket resta caldo fra un giro e l altro (vedi `KEEP_ALIVE_FORNITORI_MS`). */
    costruito = new Costruttore({ headersTimeout: tetto, bodyTimeout: tetto, keepAliveTimeout: KEEP_ALIVE_FORNITORI_MS, keepAliveMaxTimeout: 10 * KEEP_ALIVE_FORNITORI_MS });
    /* ⛔ Una prova che l'oggetto sia davvero un dispatcher: senza `dispatch` non lo è. */
    if (typeof costruito?.dispatch !== 'function') costruito = null;
  } catch {
    costruito = null;
  }
  if (costruito) dispatcherPerLimite.set(tetto, conRipresaDelSocketChiuso(costruito));
  return costruito;
}

/**
 * VELOCITA V1.2, il rischio del keep-alive lungo (riga 309 dell owner, 18/12/2026).
 *
 * Con 60 s il cliente tiene un socket che il fornitore puo aver gia deciso di chiudere: se la sua chiusura incrocia il POST
 * del giro, undici non ripete un POST e il giro cadeva con «other side closed» (prova rossa del 18/12, «fetch failed»),
 * dove prima, coi 4 s di serie, quel socket era gia buttato. Due difese:
 *  · un `Keep-Alive: timeout=N` del server vale gia piu del nostro: undici lo legge e lascia il socket prima
 *    (`keepAliveTimeoutThreshold` di serie, qui MAI passato, quindi mai annullato);
 *  · senza intestazione: UNA ripetizione immediata su un socket nuovo, solo se il socket e caduto (UND_ERR_SOCKET,
 *    ECONNRESET, EPIPE) PRIMA che del giro arrivasse qualcosa (testa o corpo) e solo se il corpo e stato mandato tutto,
 *    cosi si rimanda lo stesso byte per byte. E solo se quel socket aveva GIA servito un altra richiesta, come i browser
 *    (Chromium `HttpNetworkTransaction::ShouldResendRequest`): la corsa con la chiusura per inattivita esiste solo li. Su un
 *    socket appena aperto che cade dopo il POST il fornitore puo averlo gia preso: l esito e ignoto e non si paga due volte
 *    (20/12/2026). Il socket lo dice undici (`undici:client:sendHeaders`); se non lo dice, non si ripete.
 * ⛔ Mai una ripetizione dopo una risposta cominciata: il giro e partito e si pagherebbe due volte. Il confine visibile da
 *   fuori di undici e la testa completa: una testa spezzata a meta (server morto mentre scriveva la riga di stato) qui
 *   non si distingue, ed e il solo caso residuo.
 */
const CODICI_SOCKET_CHIUSO = new Set(['UND_ERR_SOCKET', 'ECONNRESET', 'EPIPE']);
/** I socket che hanno gia portato una richiesta, e il giro che undici sta scrivendo adesso: `onConnect` e `sendHeaders` sono nello stesso passo sincrono. */
const socketUsati = new WeakSet();
let giroInPartenza = null;
let socketOsservati = false;
function osservaISocket() {
  if (socketOsservati) return;
  socketOsservati = true;
  subscribe('undici:client:sendHeaders', ({ socket }) => {
    if (!socket) return;
    if (giroInPartenza) giroInPartenza.riusato = socketUsati.has(socket);
    giroInPartenza = null;
    socketUsati.add(socket);
  });
}
const RISPOSTA_COMINCIATA = new Set(['onHeaders', 'onResponseStart', 'onData', 'onResponseData', 'onUpgrade', 'onRequestUpgrade']);

/** Il corpo nella forma che si puo rimandare: `pronto()` da il corpo intero, o `undefined` se non e stato mandato tutto. */
function corpoRipetibile(corpo) {
  if (corpo == null || typeof corpo === 'string' || corpo instanceof Uint8Array) return { corpo, pronto: () => corpo };
  /* Il corpo di `fetch` e un generatore asincrono: se ne tiene copia mentre undici lo scrive. Uno stream si lascia com e. */
  if (typeof corpo?.[Symbol.asyncIterator] !== 'function' || typeof corpo?.pipe === 'function') return null;
  const pezzi = [];
  let finito = false;
  const copia = {
    async *[Symbol.asyncIterator]() {
      for await (const pezzo of corpo) { pezzi.push(typeof pezzo === 'string' ? Buffer.from(pezzo) : pezzo); yield pezzo; }
      finito = true;
    },
  };
  return { corpo: copia, pronto: () => (finito ? Buffer.concat(pezzi) : undefined) };
}

function conRipresaDelSocketChiuso(dispatcher) {
  osservaISocket();
  const originale = dispatcher.dispatch.bind(dispatcher);
  const invia = (opzioni, gestore, puoRipetere) => {
    const ripetibile = puoRipetere && gestore && typeof gestore === 'object' ? corpoRipetibile(opzioni?.body) : null;
    if (!ripetibile) return originale(opzioni, gestore);
    let cominciata = false;
    const partenza = { riusato: false };
    const ripeti = (errore) => {
      if (cominciata || !partenza.riusato || !CODICI_SOCKET_CHIUSO.has(errore?.code)) return false;
      const corpo = ripetibile.pronto();
      if (corpo === undefined) return false;
      /* Un giro dopo: il socket caduto esce dal pool prima che si scelga quello nuovo. */
      setImmediate(() => {
        try { invia({ ...opzioni, body: corpo }, gestore, false); } catch (e) {
          if (typeof gestore.onError === 'function') gestore.onError(e); else gestore.onResponseError?.(null, e);
        }
      });
      return true;
    };
    const avvolto = new Proxy(gestore, {
      get(bersaglio, nome) {
        const valore = Reflect.get(bersaglio, nome, bersaglio);
        if (typeof valore !== 'function') return valore;
        if (nome === 'onConnect' || nome === 'onRequestStart') {
          return (...argomenti) => {
            const esito = valore.apply(bersaglio, argomenti);
            partenza.riusato = false;
            giroInPartenza = partenza;
            queueMicrotask(() => { if (giroInPartenza === partenza) giroInPartenza = null; });
            return esito;
          };
        }
        if (RISPOSTA_COMINCIATA.has(nome)) return (...argomenti) => { cominciata = true; return valore.apply(bersaglio, argomenti); };
        if (nome === 'onError') return (errore) => (ripeti(errore) ? undefined : valore.call(bersaglio, errore));
        if (nome === 'onResponseError') return (controllo, errore) => (ripeti(errore) ? undefined : valore.call(bersaglio, controllo, errore));
        return valore.bind(bersaglio);
      },
    });
    return originale({ ...opzioni, body: ripetibile.corpo }, avvolto);
  };
  dispatcher.dispatch = (opzioni, gestore) => invia(opzioni, gestore, true);
  return dispatcher;
}
