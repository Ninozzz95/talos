/*
 * L'INVIO DURANTE UN GIRO: la DECISIONE, staccata dal DOM, in funzioni PURE.
 *
 * Riga 316 (owner 24/12/2026): il bivio «indirizza o accoda» e il pulsante «Reindirizza» non ci sono più. A giro vivo ciò che si
 * scrive si accoda, subito e senza domande, anche con una domanda, un piano o un permesso aperti; TALOS lo legge al primo punto
 * sicuro. Chi ha fretta usa «Invia ora» sulla riga in attesa (`components/messaggi-in-attesa.js`).
 *
 * ⛔ L'invariante che questo file difende dal 13/09: NESSUN ingresso di `decidiInvio` produce un reindirizzamento.
 */

/** Le tre uscite possibili dell'Invio. Fra queste NON c'è «indirizza», ed è il punto. */
export const AZIONE_COMANDO = 'comando';
export const AZIONE_ACCODA = 'accoda';
export const AZIONE_INVIA = 'invia';

/**
 * Che cosa deve fare l'Invio, dato ciò che c'è nel campo e se un giro sta girando. Con Ctrl/⌘ è lo stesso.
 * ⛔ `!` non si accoda: un comando gira sulla macchina, subito (D-10D).
 */
export function decidiInvio({ testo = '', giroAttivo = false } = {}) {
  const pulito = String(testo ?? '');
  if (pulito.startsWith('!')) return AZIONE_COMANDO;
  return pulito && giroAttivo ? AZIONE_ACCODA : AZIONE_INVIA;
}

/*
 * ───────────────────────── PO-21 — la freccia in su ─────────────────────────
 *
 * La cronologia col tasto ↑ esisteva già, ma era dei soli COMANDI `!`: `ricordaComandoDiretto`
 * salvava il comando SENZA il suo `!` e `scorriCronologiaComandi` glielo rimetteva rileggendolo.
 *
 * ⛔⛔ Ed è lì la trappola che l'estensione ai messaggi normali avrebbe fatto scattare: rimettere
 *   `!` davanti a OGNI voce ripescata avrebbe trasformato un messaggio normale in un comando di
 *   shell al primo ↑. Un difetto che non esisteva finché la lista conteneva solo comandi, e che
 *   sarebbe nato nel momento esatto in cui ci fosse entrato un messaggio.
 * ⇒ Le voci si salvano VERBATIM, esattamente come sono state scritte — `!` compreso quando c'era —
 *   e si ripescano senza toccarle. Chiave nuova (v2) perché le voci v1 hanno l'altra forma: si
 *   migrano rimettendo il `!` che a loro spettava, invece di essere buttate o fraintese.
 *
 * ⛔ TRE SCELTE NON SONO MIE e le lascio all'owner, prendendo ogni volta la via conservativa:
 *   · UNA lista sola, non due: ↑ è un gesto solo, e due liste vorrebbero un secondo gesto che
 *     nessuno ha chiesto.
 *   · GLOBALE, come oggi: per-sessione è un cambiamento di comportamento, non un'estensione.
 *   · TETTO invariato a 50: il numero che c'era, non uno nuovo scelto da me.
 */
export const CHIAVE_CRONOLOGIA_V1 = 'talos.harness.desktop.comandi.v1';
export const CHIAVE_CRONOLOGIA_V2 = 'talos.harness.desktop.composer.v2';
export const TETTO_CRONOLOGIA = 50;

const usabile = (v) => typeof v === 'string' && v.trim().length > 0;

/**
 * La cronologia del campo di scrittura. `leggi`/`scrivi` sono iniettati: in produzione sono
 * `localStorage`, che in una finestra privata LANCIA invece di restituire vuoto — e una
 * cronologia assente non deve mai impedire di mandare un messaggio.
 */
export function creaCronologiaComposer({ leggi, scrivi, tetto = TETTO_CRONOLOGIA } = {}) {
  let voci = null;
  let indice = -1;

  function carica() {
    if (voci) return voci;
    voci = [];
    try {
      const v2 = JSON.parse(leggi(CHIAVE_CRONOLOGIA_V2) || '[]');
      if (Array.isArray(v2) && v2.length) voci = v2.filter(usabile);
      else {
        const v1 = JSON.parse(leggi(CHIAVE_CRONOLOGIA_V1) || '[]');
        /* ⛔ le voci v1 erano comandi salvati SENZA il loro `!`: si rimette, o al primo ↑ un
           comando tornerebbe su travestito da messaggio. */
        if (Array.isArray(v1)) voci = v1.filter(usabile).map((c) => `!${c}`);
      }
    } catch { voci = []; }
    return voci;
  }

  /** Ricorda il testo COSÌ COM'È STATO SCRITTO. Vale per ogni via: invio, coda, indirizzo, comando. */
  function ricorda(testo) {
    const pulito = String(testo ?? '').trim();
    if (!pulito) return;
    const lista = carica();
    if (lista[0] !== pulito) lista.unshift(pulito);
    voci = lista.slice(0, tetto);
    indice = -1;
    try { scrivi(CHIAVE_CRONOLOGIA_V2, JSON.stringify(voci)); } catch { /* niente cronologia, il messaggio parte lo stesso */ }
  }

  /**
   * ↑/↓ scorrono la cronologia. `direzione` = -1 (più indietro) o +1 (più avanti).
   *
   * ⛔ Solo a campo VUOTO, o mentre si sta già scorrendo: in una textarea le frecce muovono il
   *   cursore fra le righe, ed è ciò che si aspetta chi sta scrivendo un messaggio lungo.
   * @returns {string|null} il testo da mettere nel campo, o `null` se il tasto NON va consumato.
   */
  function scorri(direzione, { campoVuoto = false } = {}) {
    const inScorrimento = indice >= 0;
    if (!campoVuoto && !inScorrimento) return null;
    const lista = carica();
    if (!lista.length) return null;
    const prossimo = indice + (direzione < 0 ? 1 : -1);
    if (prossimo < -1 || prossimo >= lista.length) return null;
    indice = prossimo;
    /* Tornati oltre il più recente si torna al foglio bianco, non all'ultimo messaggio ripetuto. */
    return prossimo === -1 ? '' : lista[prossimo];
  }

  /*
   * ⛔ 13/09, review — QUI c'erano anche `azzeraScorrimento` e `staScorrendo`, e non li chiamava
   *   NESSUNO: né il monolite né la prova. Erano invisibili anche ai cancelli, perché
   *   `cancello.mjs` e `statico.mjs` leggono una lista fissa (`src/legacy/app.js` + `src/components`
   *   + `src/bridge`) e questo file nuovo non vi compare. ⇒ tolti: un'uscita che nessuno apre non è
   *   un'API, è codice morto che nessuna misura può vedere morire.
   */
  return {
    ricorda,
    scorri,
    voci: () => [...carica()],
  };
}
