/**
 * La carta che aspetta la persona si VEDE (giudice, 27/12/2026).
 *
 * ⛔ Il difetto: una carta di permesso arrivava in coda alla conversazione e la sua parte alta restava dietro la domanda ferma in cima
 *   (`domanda-appiccicata.js`): si decideva senza vedere che cosa si autorizza. Misurato alla riapertura, 1280x720: al 100% 118 px su
 *   309, al 150% 36 su 293 e nessun pulsante, al 200% niente, neppure scorrendo.
 * La regola, finché una carta aspetta e la persona segue il fondo:
 *   - se domanda ferma e carta ci stanno insieme, la carta si vede INTERA sotto la domanda;
 *   - se non ci stanno, la domanda del suo turno torna nel flusso (niente resta fermo sopra la carta);
 *   - se la carta è più alta della vista si parte dalla sua TESTA, e ai pulsanti si arriva scorrendo o col Tab, mai coperti
 *     (WCAG 2.2, SC 2.4.11 «Focus Not Obscured»).
 * Chi è salito a leggere non si muove (lo decide chi chiama: qui non si legge il seguito), e chi scende dalla testa ai pulsanti ci resta.
 * Risposta la carta, tutto torna com'era.
 *
 * Niente ascoltatori di `scroll` e niente ricerche nella conversazione a ogni evento: le carte si annotano quando entrano nella chat
 * (`annota`) e senza carte in attesa ogni funzione esce senza leggere il layout. Codex la mette nel riquadro in basso, fuori dalla storia
 * (`codex-rs/tui/src/bottom_pane/approval_overlay.rs`): qui la carta resta nel suo turno, col suo contesto.
 */

/** Il respiro fra la domanda ferma (o il bordo della vista) e la testa della carta, in px. */
const RESPIRO = 8;
/** Sotto questa differenza la vista è dove l'abbiamo messa noi (arrotondamenti dei fotogrammi e dello zoom). */
const TOLLERANZA = 4;
const PIEDE = '.talos-approval__foot';

const eCarta = (el) => Boolean(el?.classList?.contains('talos-approval') && !el.classList.contains('talos-question-card'));

/** Una carta di permesso o di fiducia col piede dei pulsanti ancora lì; quella lasciata aperta mentre il lavoro continua non aspetta. */
export function eCartaCheAspetta(el) {
  return eCarta(el) && el.dataset?.restaAperta === undefined && Boolean(el.querySelector?.(PIEDE));
}

/**
 * Dove va lo scorrevole perché la carta si veda. Aritmetica pura; il massimo dello scorrimento lo mette chi scrive.
 * @param {{ cima: number, altezza: number, fascia?: number, vista: number, respiro?: number }} misure `cima` nel contenuto dello
 *   scorrevole, `fascia` quanto copre la domanda ferma del suo turno (0 se non c'è), `vista` l'altezza visibile
 * @returns {{ sciogli: boolean, top: number }} `sciogli`: la domanda non può restare ferma
 */
export function postoDellaCarta({ cima, altezza, fascia = 0, vista, respiro = RESPIRO }) {
  const ferma = Math.max(0, fascia);
  const insieme = altezza + ferma <= vista;
  const sopra = insieme ? ferma : 0;
  const libero = vista - sopra - altezza;
  const aria = libero < 0 ? respiro : Math.min(respiro, libero);
  return { sciogli: ferma > 0 && !insieme, top: Math.max(0, Math.floor(cima - sopra - aria)) };
}

/**
 * L'elenco «N richieste in attesa» sopra il compositore si riduce a una riga quando, con lui INTERO, la carta non ci sta nella vista: la
 * stessa soglia per cui la carta parte dalla testa. Misurato il 28/12/2026 con due richieste, al 200%: elenco 150 px, vista 20. Si conta
 * sempre sull'elenco intero (`vista + adesso - intera`), o ridurlo farebbe posto e il posto lo riaprirebbe.
 */
export function elencoInUnaRiga({ altezza, vista, adesso, intera }) {
  return altezza > vista + adesso - intera;
}

/**
 * @param {{ domanda?: () => ({ fasciaPer: Function, sciogli: Function }|null), elenco?: () => ({ misura: Function, stringi: Function }|null),
 *   quandoCambia?: () => void }} opzioni `domanda`: la domanda appiccicata collegata alla colonna; `elenco`: la barra delle richieste in
 *   attesa (`barra-approvazioni.js`); `quandoCambia`: una carta ha smesso di aspettare (o ha ricominciato)
 */
export function creaVistaDellaCarta({ domanda = () => null, elenco = () => null, quandoCambia = () => {} } = {}) {
  const inAttesa = new Map(); // carta che aspetta → è già stata nel documento
  let posata = null; // { carta, top }: l'ultima scrittura nostra
  let sciolta = false;
  let osservatore = null;

  function annota(el) {
    if (!eCarta(el)) return;
    if (eCartaCheAspetta(el) && !inAttesa.has(el)) inAttesa.set(el, el.isConnected);
    const Osservatore = el.ownerDocument?.defaultView?.MutationObserver;
    if (!Osservatore) return;
    osservatore ??= new Osservatore((lotto) => {
      let cambiata = false;
      for (const carta of new Set(lotto.map((m) => m.target.closest?.('.talos-approval')))) {
        const ora = eCartaCheAspetta(carta);
        if (ora === inAttesa.has(carta)) continue;
        if (ora) inAttesa.set(carta, carta.isConnected); else inAttesa.delete(carta);
        cambiata = true;
      }
      if (cambiata) quandoCambia();
    });
    osservatore.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-resta-aperta'] });
  }

  /** Le carte di una colonna rimessa com'era (chat pronta): non ripassano da `annota`, si cercano una volta. */
  function riscopri(colonna) {
    for (const carta of colonna?.querySelectorAll?.('.talos-approval') ?? []) if (eCartaCheAspetta(carta)) annota(carta);
  }

  /** La prima carta che aspetta, in ordine di documento, o null. Quelle uscite dal documento (chat cambiata) si lasciano andare. */
  function prima(colonna) {
    let trovata = null;
    for (const [carta, eraDentro] of inAttesa) {
      if (!carta.isConnected) { if (eraDentro) inAttesa.delete(carta); continue; }
      inAttesa.set(carta, true);
      if (!colonna?.contains(carta) || !eCartaCheAspetta(carta)) continue;
      if (!trovata || (carta.compareDocumentPosition(trovata) & 4)) trovata = carta; // 4: DOCUMENT_POSITION_FOLLOWING
    }
    return trovata;
  }

  /** La domanda ferma o nel flusso, secondo la carta che aspetta; vale anche per chi è salito a leggere (non scorre niente). */
  function sistema(colonna, scorrevole) {
    const carta = scorrevole ? prima(colonna) : null;
    if (!carta) {
      posata = null;
      if (sciolta) { sciolta = false; domanda()?.sciogli(null); }
      elenco()?.stringi(false);
      return null;
    }
    const righe = elenco()?.misura();
    if (righe) elenco().stringi(elencoInUnaRiga({ altezza: carta.getBoundingClientRect().height, vista: scorrevole.clientHeight, ...righe }));
    const { turno = null, fascia = 0 } = domanda()?.fasciaPer(carta) ?? {};
    const rCarta = carta.getBoundingClientRect();
    const vista = scorrevole.clientHeight;
    const cima = scorrevole.scrollTop + rCarta.top - scorrevole.getBoundingClientRect().top;
    const { sciogli, top } = postoDellaCarta({ cima, altezza: rCarta.height, fascia, vista });
    if (sciogli || sciolta) { sciolta = sciogli; domanda()?.sciogli(sciogli ? turno : null); }
    return { carta, top: Math.min(top, Math.max(0, scorrevole.scrollHeight - vista)) };
  }

  /**
   * Porta lo scorrevole alla carta che aspetta. La prima volta (o con `daCapo`, a una riapertura) anche salendo; poi, se la vista non è
   * più dove l'avevamo messa, la persona l'ha mossa e non si scrive.
   * @returns {null | { top: number, scritto: boolean }} null: nessuna carta aspetta, vale la regola di sempre
   */
  function porta(colonna, scorrevole, { daCapo = false } = {}) {
    const posto = sistema(colonna, scorrevole);
    if (!posto) return null;
    if (!daCapo && posata?.carta === posto.carta) {
      /* se il contenuto si è accorciato è il browser a riportare la vista al massimo: non è la persona */
      const attesa = Math.min(posata.top, Math.max(0, scorrevole.scrollHeight - scorrevole.clientHeight));
      if (Math.abs(scorrevole.scrollTop - attesa) > TOLLERANZA) return { top: scorrevole.scrollTop, scritto: false };
    }
    scorrevole.scrollTop = posto.top;
    posata = { carta: posto.carta, top: scorrevole.scrollTop };
    return { top: posata.top, scritto: true };
  }

  /** «Vedi» dell'elenco: la carta al centro, come sempre; se non ci sta tutta, dalla testa. */
  function mostra(carta, scorrevole) {
    carta?.scrollIntoView({ block: carta.offsetHeight > (scorrevole?.clientHeight ?? Infinity) ? 'start' : 'center' });
  }

  return { annota, riscopri, prima, sistema, porta, mostra };
}
