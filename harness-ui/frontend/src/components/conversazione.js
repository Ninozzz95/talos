import { t, tn, linguaCorrenteDiT } from './lingua.js';
/*
 * Conversazione — i blocchi della chat, come nel mockup.
 *
 * Quinto componente della Fase 2 (il modello per tutte le altre schermate).
 * Qui stanno le FABBRICHE dei blocchi che il monolite (`legacy/app.js`,
 * handleRealEvent e i suoi append*) monta nella conversazione a partire dagli
 * eventi veri dello stream: Turn, TurnSpine, Message (utente e TALOS),
 * ActivityBundle, ToolRow, ToolFailure, SystemNote, ApprovalCard, DiffView,
 * SignedReceipt, TouchedFiles, ArtifactCard e lo scheletro dell'attesa. Il
 * markup è quello del mockup, byte per byte; il cervello resta nel monolite.
 *
 * ⛔ Convenzione: gli elementi che il monolite continua a toccare dopo la
 * creazione (il testo che scorre, la riga di riassunto del bundle, il
 * dettaglio di un attrezzo, il piede dell'approvazione) portano ANCHE le
 * classi-gancio del monolite (`assistant-copy`, `sheet-actions`,
 * `run-activity-label`…) accanto a quelle `talos-*`: sono senza stile (il CSS
 * legacy non è caricato) e invisibili al cancello di parità, che confronta
 * solo `data-c` e `talos-*`. Così handleRealEvent non cambia.
 *
 * Ricerca 05/09/2026: separare il filo della conversazione (obiettivi e
 * risposte) dall'attività autonoma dell'agente, con gli attrezzi raggruppati
 * in un pannello richiudibile e stati aggiornabili nel tempo (AG-UI «Messages»,
 * docs.ag-ui.com/concepts/messages; una guida tecnica sullo streaming di
 * agenti; fuselabcreative.com «UI Design for AI Agents 2026»). È la forma
 * del mockup: testo di TALOS in chiaro, ActivityBundle per gli attrezzi,
 * SystemNote per gli eventi di ciclo, ApprovalCard per il consenso.
 */

import { scorrevoleConversazione } from '../bridge/conversazione-dom.js';
/*
 * ⛔ BC-60, 17/09 — il menu è QUELLO DEL PROGETTO, non un secondo menu scritto qui. `schede.js`
 *   lo espone da quando il Terminale e la Revisione lo condividono (BC-63, 17/09): stessa
 *   grammatica visiva, stessa tastiera, stessa chiusura. Un menu nuovo a una settimana di
 *   distanza sarebbe stato la terza implementazione di una cosa che il progetto ha già.
 */
import { apriMenuContestuale, creaMenuContestuale } from './schede.js';
import { pezziConIndirizzi } from './link-esterni.js';
import { fileDelCodice, scaricaFile, linguaSenzaVersione, eFormatoEseguibileComeTesto, estensioneDi } from './codice-esporta.js'; // 23/10/2026: il «⋯» del blocco di codice esporta il codice come file

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(documentObj, tag, className, testo) {
  const nodo = documentObj.createElement(tag);
  if (className) nodo.className = className;
  if (testo !== undefined && testo !== null) nodo.textContent = String(testo);
  return nodo;
}

function simbolo(documentObj, classe, nome) {
  const svg = documentObj.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', classe);
  const use = documentObj.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#${nome}`);
  svg.append(use);
  return svg;
}

/** L'ora come la scrive il mockup nella meta di un messaggio («18:04»). */
export function oraMessaggio(quando = new Date()) {
  const data = quando instanceof Date ? quando : new Date(quando);
  if (Number.isNaN(data.getTime())) return '';
  return data.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

/* ------------------------------------------------------------------ Turn */

/**
 * Un turno: la colonna di sinistra (spine) con i numeri dei giri e i tick,
 * e il messaggio. `numeri` = [{ n, tick, tono }], tick 1-5 (larghezza), tono
 * null | 'info' | 'warning' | 'danger' | 'current'.
 */
export function creaTurno({ numeri = [] } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const turno = el(documentObj, 'div', 'talos-turn');
  turno.setAttribute('data-c', 'Turn');
  const spine = el(documentObj, 'div', 'talos-turn-spine');
  spine.setAttribute('data-c', 'TurnSpine');
  for (const voce of numeri) aggiungiGiroAllaSpine(spine, voce);
  turno.append(spine);
  return turno;
}

/** Aggiunge un giro (numero + tick) alla spine di un turno già montato. */
export function aggiungiGiroAllaSpine(spine, { n, tick = 1, tono = null } = {}) {
  if (!spine) return;
  const documentObj = spine.ownerDocument;
  spine.append(el(documentObj, 'span', 'talos-turn-spine__n', n));
  /*
   * ⭐ 06/9, owner: «che navighi un po' come una barra di cronologia della conversazione». Il tick non è più un
   * segno muto: è un bottone che porta al suo giro. Resta identico a vedersi (stessa classe, stessa misura),
   * quindi nessuna regressione nella parità col mockup; cambia solo che si può premere, anche da tastiera.
   */
  const segno = el(documentObj, 'button', `talos-turn-spine__tick${tono ? ` talos-turn-spine__tick--${tono}` : ''}`);
  segno.type = 'button';
  segno.dataset.tick = String(Math.min(5, Math.max(1, Math.trunc(tick) || 1)));
  segno.dataset.giro = String(n ?? '');
  segno.setAttribute('aria-label', t('chat.turn.goTo')); // il numero sta gia' accanto: l'etichetta resta uguale a quella del mockup
  segno.title = t('chat.turn.title', { n: n ?? '' }).trim();
  spine.append(segno);
}

/**
 * Collega la navigazione della spina: un clic su un tick porta al suo giro, e il tick del giro che si sta
 * guardando resta acceso mentre si scorre — la stessa cosa che fa una barra di cronologia della conversazione.
 * Idempotente: si può chiamare a ogni disegno.
 * @param {Element} conversazione la colonna dei messaggi (`#conversation`)
 * @returns {() => void} per staccare l'osservatore
 */
export function collegaNavigazioneSpina(conversazione, opzioni = {}) {
  if (!conversazione || conversazione.dataset.spinaCollegata === 'si') return () => {};
  conversazione.dataset.spinaCollegata = 'si';
  const documentObj = conversazione.ownerDocument;
  const finestra = documentObj.defaultView || globalThis;
  const scorrevole = scorrevoleConversazione(conversazione);
  let collegata = true;
  const gestisciClic = (evento) => {
    if (!collegata) return;
    const tick = evento.target.closest?.('.talos-turn-spine__tick');
    if (!tick) return;
    let turno = tick.closest('.talos-turn');
    if (!turno) return;
    /* 27/10/2026 — la domanda resta in cima mentre si legge la sua risposta (`domanda-appiccicata.js`): portando in cima la RISPOSTA,
       la sua domanda le si fermerebbe sopra e ne coprirebbe l'inizio. Si porta in cima la coppia domanda + risposta, come il salto
       della cronologia di Hermes (`timeline.tsx:209`, `node.closest('[data-slot="aui_turn-pair"]')`). */
    const domanda = turno.previousElementSibling;
    if (turno.dataset?.turno !== 'utente' && domanda?.classList?.contains('talos-turn') && domanda.dataset?.turno === 'utente') turno = domanda;
    const ridotto = finestra.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      || documentObj.body?.classList.contains('reduce-motion');
    const top = scorrevole.scrollTop + turno.getBoundingClientRect().top
      - scorrevole.getBoundingClientRect().top - (scorrevole.clientTop || 0);
    scorrevole.scrollTo({ top, behavior: ridotto ? 'instant' : 'smooth' });
  };
  conversazione.addEventListener('click', gestisciClic);
  const scollegaClic = () => {
    collegata = false;
    conversazione.removeEventListener('click', gestisciClic);
    delete conversazione.dataset.spinaCollegata;
  };
  if (typeof finestra.IntersectionObserver !== 'function') return scollegaClic;
  const osservatore = new finestra.IntersectionObserver((voci) => {
    if (!collegata) return; // delivery già catturate possono arrivare dopo disconnect
    for (const voce of voci) {
      const spina = voce.target.querySelector('.talos-turn-spine');
      if (!spina) continue;
      for (const t of spina.querySelectorAll('.talos-turn-spine__tick')) t.classList.toggle('talos-turn-spine__tick--visibile', voce.isIntersecting);
    }
  }, { root: scorrevole, threshold: 0.35 });
  /*
   * ⭐⭐ BUG-24, 06/10/2026 — D6 (dossier BUG-24, BP-5): registro ADDITIVO. La forma di ieri ri-osservava TUTTI i
   * `.talos-turn` a OGNI mutazione: durante il replay di una conversazione lunga è una scansione O(n) per evento →
   * O(n²) sull'apertura — il moltiplicatore quadratico del difetto (una mutazione per evento montato). La mutazione
   * dice QUALI nodi sono stati aggiunti: si osservano solo quelli (un nodo re-inserito torna in `addedNodes`, e
   * `observe` su un nodo già osservato non fa niente). La scansione intera resta quella d'aggancio, una volta sola.
   */
  const eTurno = (nodo) => nodo && nodo.nodeType === 1 && nodo.classList?.contains('talos-turn');
  const osservaTurno = (nodo) => { if (eTurno(nodo) && nodo.isConnected !== false) osservatore.observe(nodo); };
  for (const turno of conversazione.querySelectorAll('.talos-turn')) osservatore.observe(turno);
  /*
   * ⭐ BUG-24, 06/10/2026 — D4: l'osservatore di BACKFILL. Quando la PRIMA riga montata entra nella vista (rootMargin
   * negativo sopra, come da dossier), chiama `suCimaRaggiunta` — nel monolite prepone la pagina vecchia con prepend
   * ancorato (letture prima delle scritture, in `app.js:aggiungiPaginaPrecedenti`). Il bersaglio si riaggancia a ogni
   * lotto di mutazioni, O(1): la prima riga montata cambia solo a prepend o a smontaggio della finestra. Opzionale:
   * senza `suCimaRaggiunta` niente cambia rispetto a prima.
   */
  const suCimaRaggiunta = typeof opzioni?.suCimaRaggiunta === 'function' ? opzioni.suCimaRaggiunta : null;
  let osservatoreCima = null;
  let bersaglioCima = null;
  const riagganciaCima = () => {
    if (!collegata || !osservatoreCima) return;
    const primo = conversazione.querySelector('.talos-turn');
    if (primo === bersaglioCima) return;
    if (bersaglioCima) osservatoreCima.unobserve(bersaglioCima);
    bersaglioCima = primo;
    if (bersaglioCima) osservatoreCima.observe(bersaglioCima);
  };
  if (suCimaRaggiunta) {
    osservatoreCima = new finestra.IntersectionObserver((voci) => {
      if (!collegata) return;
      for (const voce of voci) { if (voce.isIntersecting) { suCimaRaggiunta(); break; } }
    }, { root: scorrevole, rootMargin: '-120px 0px 0px 0px', threshold: 0 });
    riagganciaCima();
  }
  const guarda = (mutazioniLotto) => {
    if (!collegata) return;
    for (const mutazione of mutazioniLotto || []) {
      for (const nodo of mutazione.removedNodes || []) { if (eTurno(nodo)) osservatore.unobserve(nodo); }
      for (const nodo of mutazione.addedNodes || []) osservaTurno(nodo);
    }
    riagganciaCima();
  };
  const mutazioni = new finestra.MutationObserver(guarda);
  mutazioni.observe(conversazione, { childList: true, subtree: true });
  return () => {
    if (!collegata) return;
    scollegaClic();
    osservatore.disconnect(); osservatoreCima?.disconnect(); mutazioni.disconnect();
  };
}

/** Cambia il tono dell'ULTIMO tick di una spine (es. «current» → null a giro finito, «danger» su errore). */
export function impostaTonoUltimoTick(spine, tono) {
  const ultimo = spine?.querySelector('.talos-turn-spine__tick:last-of-type');
  if (!ultimo) return;
  ultimo.className = `talos-turn-spine__tick${tono ? ` talos-turn-spine__tick--${tono}` : ''}`;
}

/* --------------------------------------------------------------- Message */

/**
 * Il messaggio della persona: testata «Tu · 18:04 · <meta>» e corpo.
 * `meta` è ciò che l'originale scriveva sotto la bolla (Task reale · id,
 * Follow-up, i permessi del giro): resta, dopo l'ora.
 */
export function creaMessaggioUtente({ testo = '', ora = '', meta = '', origine = null } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const messaggio = el(documentObj, 'div', 'talos-message talos-message--user');
  messaggio.setAttribute('data-c', 'Message');
  const testata = el(documentObj, 'div', 'talos-message__head');
  testata.append(el(documentObj, 'span', 'talos-message__who', t('chat.message.you')), el(documentObj, 'span', 'talos-message__meta', [ora, meta].filter(Boolean).join(' · ')));
  /* 18/10/2026 — «dal telefono “Pad di Nino”» nella testata (mockup v5 del controllo remoto, owner 17/10: nella testata, non sotto la
     bolla). Uno span suo, perché il RunStarted riscrive `.talos-message__meta` col permesso del giro. L'origine la mette solo il
     server (`origine-remota.mjs`). */
  if (origine?.tipo === 'telefono') {
    const dal = el(documentObj, 'span', 'talos-message__origine', t('remoto.origin.fromPhone', { name: origine.nome || t('remoto.confirm.unnamed') }));
    dal.dataset.origineTelefono = '';
    testata.append(dal);
  }
  const corpo = el(documentObj, 'div', 'talos-message__body message-bubble');
  /* 11/10/2026 (owner: link cliccabili, «blu per la bolla utente»): il testo della persona resta LETTERALE (niente Markdown), ma un
     indirizzo web che ha scritto diventa un link, con la stessa conferma di quelli delle risposte (`link-esterni.js`). `textContent`
     del paragrafo non cambia di un carattere: chi lo legge (modifica, copia, cronologia) trova ciò che c'era. */
  const p = el(documentObj, 'p', null);
  for (const pezzo of pezziConIndirizzi(testo)) {
    if (!pezzo.indirizzo) { p.append(documentObj.createTextNode(pezzo.testo)); continue; }
    const a = el(documentObj, 'a', 'talos-link-esterno', pezzo.testo);
    a.setAttribute('href', pezzo.indirizzo); a.setAttribute('data-link-esterno', pezzo.indirizzo); a.setAttribute('rel', 'noopener noreferrer');
    p.append(a);
  }
  corpo.append(p);
  messaggio.append(testata, corpo);
  return messaggio;
}

/**
 * Il messaggio di TALOS: testata (avatar, TALOS, «modello · ora») e uno spazio
 * in cui il monolite fa scorrere il testo (`.assistant-copy`, il suo gancio).
 * I paragrafi vanno direttamente nel messaggio, come nel mockup.
 */
export function creaMessaggioTalos({ modello = '', ora = '', paragrafi = [], working = false } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const messaggio = el(documentObj, 'div', 'talos-message');
  messaggio.setAttribute('data-c', 'Message');
  const testata = el(documentObj, 'div', 'talos-message__head');
  /* ⛔ 10/09, owner, con la foto della testata davanti: «puoi levare il logo da qui e mantenere solo
     la scritta TALOS». Il glifo era stato ingrandito e liberato dalla capsula poche ore prima, nello
     stesso giro: guardato a schermo, accanto a un nome in maiuscoletto, era rumore.
     ⭐ 24/09/2026, owner, ribaltando quella scelta con cognizione («non vedo più il logo di caricamento
     TALOS dopo che scrivi la risposta… l'orb con la linea che gira»): l'ORB del mobile — lo stesso di
     `creaAttesa`, `TalosMobileAssistantHeader.vue:7` — sta QUI, nella testata del messaggio, con
     `working` finché il giro è vivo e fermo dopo. La bolla d'attesa sparisce al primo token (2-7 s
     misurati, pochi ms con la cache calda): qui l'anello gira per tutta la risposta, come sul mobile. */
  const orb = el(documentObj, 'span', working ? 'talos-orb working' : 'talos-orb');
  orb.setAttribute('aria-hidden', 'true');
  orb.setAttribute('data-testid', 'talos-message-orb');
  const marchio = el(documentObj, 'span', 'talos-short-logo');
  marchio.append(el(documentObj, 'span', 'talos-short-logo-mark'));
  orb.append(marchio);
  testata.append(orb);
  testata.append(el(documentObj, 'span', 'talos-message__who talos-message__who--talos', 'TALOS'), el(documentObj, 'span', 'talos-message__meta', [modello, ora].filter(Boolean).join(' · ')));
  messaggio.append(testata);
  for (const testo of paragrafi) messaggio.append(el(documentObj, 'p', null, testo));
  return messaggio;
}

/**
 * ⛔ Decisione 14 dell'owner (08/10/2026 sera) — «via DeepInfra» nella testata della risposta: il fornitore a valle che
 *   OpenRouter dichiara in ogni risposta (Hermes lo scrive per ogni chiamata, `agent/turn_usage.py:194-204`). Un turno di TALOS
 *   può avere più giri e più fornitori: «via DeepInfra, Chutes», in ordine d'arrivo, senza doppioni. Un elemento SUO accanto a
 *   `.talos-message__meta`, che chi apre il messaggio riscrive (`ensureAssistantMessageElement`).
 * @returns {string[]} i fornitori del messaggio, dopo l'aggiunta
 */
export function segnaFornitoreAValle(messaggio, fornitore, opzioni = {}) {
  const testata = messaggio?.querySelector?.(':scope > .talos-message__head');
  if (!testata || typeof fornitore !== 'string' || !fornitore.trim()) return [];
  const documentObj = opzioni.document || messaggio.ownerDocument || globalThis.document;
  const nomi = messaggio.dataset.fornitoriAValle ? messaggio.dataset.fornitoriAValle.split('\n') : [];
  if (!nomi.includes(fornitore.trim())) nomi.push(fornitore.trim());
  messaggio.dataset.fornitoriAValle = nomi.join('\n');
  let via = testata.querySelector(':scope > .talos-message__via');
  if (!via) { via = el(documentObj, 'span', 'talos-message__via'); testata.append(via); }
  via.textContent = t('chat.message.via', { nomi: nomi.join(', ') });
  via.title = t('chat.message.viaTitle');
  return nomi;
}
/** I fornitori a valle scritti nella testata del messaggio (vuoto se nessuno). */
export function fornitoriAValleDi(messaggio) {
  return messaggio?.dataset?.fornitoriAValle ? messaggio.dataset.fornitoriAValle.split('\n') : [];
}

/** L'id del menu della risposta: UNO per tutta la conversazione, come il menu delle schede. */
const ID_MENU_RISPOSTA = 'menuRispostaMessaggio';

/*
 * ⭐ 17/09, D4 della revisione — LE FRASI NUOVE STANNO IN UNA TABELLA, non sparse inline.
 *
 * Il cancello `i18n-copertura` misura la copertura dell'inglese sulle TABELLE dichiarate
 * (`TESTI_TERMINALE`, `TESTI_BROWSER`, `NOMI_UMANI_ATTREZZI`…): una frase scritta a mano dentro una
 * funzione non è nemmeno misurabile, quindi «non tradotta» e «non vista dal cancello» hanno lo
 * stesso aspetto. Qui stanno tutte insieme, e il cancello le legge.
 */
export const TESTI_MESSAGGIO = Object.freeze({
  get azioniRisposta() { return t('chat.message.answerActions'); },
  get azioniTuo() { return t('chat.message.yourActions'); },
  get altreAzioni() { return t('chat.message.moreAnswerActions'); },
  get altreAzioniTuo() { return t('chat.message.moreYourActions'); },
  get altreAzioniGiroVivo() { return t('chat.message.moreAnswerActionsDeleteLater'); },
  get copiaRisposta() { return t('chat.message.copyAnswer'); },
  get copiaTuo() { return t('chat.message.copyYours'); },
  get ascolta() { return t('chat.message.listen'); },
  get riusa() { return t('chat.message.reuseInComposer'); },
  get chiediDiNuovo() { return t('chat.message.askAgain'); },
  get eliminaRisposta() { return t('chat.message.deleteAnswer'); },
  get confermaEliminaRisposta() { return t('chat.message.confirmDeleteAnswer'); },
  get eliminaMessaggio() { return t('chat.message.deleteMessage'); },
  get confermaEliminaMessaggio() { return t('chat.message.confirmDeleteMessage'); },
  get vediModifiche() { return t('chat.message.viewChanges'); },
  get unFileModificato() { return t('chat.files.changedOne', { n: 1 }); },
  get fileModificati() { return t('chat.files.changedMany'); },
  get invitoCartella() { return t('chat.intro.chooseFolder'); },
  get invitoRiga() { return t('chat.intro.chooseFolderHint'); },
  get invitoNotaSenzaModello() { return t('chat.intro.modelFromPill'); },
  get collegaModello() { return t('chat.intro.connectModel'); },
  /* ⛔ Decisione 14 (08/10/2026 sera): le frasi del fornitore a valle NON stanno qui — questa tabella la misura il cancello
     I18N-COPERTURA contro l'indice a FRASI di `EN`, che le chiavi nuove non hanno; sono chiavi `chat.message.*` lette con `t()`
     nel punto d'uso (la forma della corsia K4), e la loro parità italiano/inglese la tiene il dizionario. */
});

/**
 * ⭐⭐⭐ BC-60 (17/09/2026) — LE AZIONI SULLA RISPOSTA: DUE IN RIGA, IL RESTO NEL «⋯».
 *
 * Prima di oggi qui c'erano TRE icone affiancate — Copia, Ascolta, Chiedi di nuovo — e
 * nient'altro: nessun «⋯», nessun tasto destro, e soprattutto nessun Elimina. Tre regole
 * dell'owner violate in una riga sola: 10/09 «più di due azioni su un oggetto ⇒ un menu "⋯" più
 * il tasto destro»; 13/09 «riga e menu: intersezione vuota, unione completa — e una lista di
 * azioni si giudica da ciò che MANCA»; 11/09 CRUD completo su ogni entità che la persona vede.
 *
 * ⛔ La spartizione, e perché è questa: in riga restano le due azioni che si fanno senza pensarci
 *   e che non cambiano niente — copiare e ascoltare. Nel menu va ciò che costa (un altro giro col
 *   modello) e ciò che distrugge (Elimina). Nessuna azione sta in tutti e due i posti, e nessuna
 *   azione esiste fuori da questi due posti: intersezione vuota, unione completa.
 * ⛔ Il «⋯» NON è una terza azione: è il modo di raggiungere le altre. Se l'ascolto non c'è
 *   (sintesi vocale assente) la riga scende a un'azione sola, non ne promuove una dal menu —
 *   promuoverla romperebbe l'intersezione vuota a ogni macchina diversa.
 *
 * Ricerca 17/09/2026 (W3C APG «Menu Button Pattern»): il pulsante che apre un menu dichiara
 * `aria-haspopup="menu"` e tiene `aria-expanded` aggiornato; il menu si àncora al pulsante.
 *
 * @param {{ascolta?:boolean}} forma
 * @param {{document?:Document, finestra?:object, radiceMenu?:ParentNode, ospiteTastoDestro?:HTMLElement,
 *          vociMenu?:() => Array<{testo:string, fai:Function, conferma?:string, abilitato?:boolean}>}} opzioni
 */
export function creaAzioniMessaggio({ ascolta = true } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const finestra = opzioni.finestra || globalThis;
  const radiceMenu = opzioni.radiceMenu || documentObj.body;
  const vociMenu = typeof opzioni.vociMenu === 'function' ? opzioni.vociMenu : null;
  const gruppo = el(documentObj, 'div', 'talos-message__actions message-actions');
  gruppo.setAttribute('role', 'group');
  /* 17/09: lo stesso blocco serve la risposta E il messaggio della persona — il nome lo dice chi lo monta. */
  const etichettaGruppo = typeof opzioni.etichetta === 'string' && opzioni.etichetta.trim() ? opzioni.etichetta.trim() : TESTI_MESSAGGIO.azioniRisposta;
  gruppo.setAttribute('aria-label', etichettaGruppo);
  const bottone = (nome, titolo, icona) => {
    const b = el(documentObj, 'button', 'talos-button talos-button--ghost talos-icon-button talos-button--sm');
    b.type = 'button';
    b.title = titolo;
    b.setAttribute('aria-label', titolo); // 05/09: il solo `title` è un nome di ultima risorsa (W3C APG names-and-descriptions, ARIA14)
    b.dataset.messageAction = nome;
    b.append(simbolo(documentObj, 'i i--sm', icona));
    return b;
  };
  gruppo.append(bottone('copy', TESTI_MESSAGGIO.copiaRisposta, 'i-copy'));
  if (ascolta) {
    const b = bottone('listen', TESTI_MESSAGGIO.ascolta, 'i-volume');
    b.setAttribute('aria-pressed', 'false');
    b.classList.add('assistant-listen-btn');
    gruppo.append(b);
  }
  if (!vociMenu) return gruppo; // chi non dà voci non ha un menu: meglio niente «⋯» che un «⋯» vuoto

  /* 18/10: chi monta il blocco sul messaggio della persona dà il suo nome al «⋯» (prima diceva «… sulla risposta» anche lì) */
  const etichettaAltre = typeof opzioni.etichettaAltre === 'string' && opzioni.etichettaAltre.trim() ? opzioni.etichettaAltre.trim() : TESTI_MESSAGGIO.altreAzioni;
  const piu = bottone('piu', etichettaAltre, 'i-more');
  piu.setAttribute('aria-haspopup', 'menu');
  piu.setAttribute('aria-expanded', 'false');
  gruppo.append(piu);

  const menu = creaMenuContestuale(radiceMenu, { id: ID_MENU_RISPOSTA, etichetta: TESTI_MESSAGGIO.altreAzioni });
  function chiudi() {
    menu.hidden = true;
    menu.replaceChildren();
    /* ⛔ Il menu è uno solo per tutta la conversazione: si spegne `aria-expanded` su TUTTI i «⋯»,
       non sul nostro — altrimenti aprire il menu di una risposta lascerebbe l'altro che mente. */
    for (const altro of radiceMenu.querySelectorAll?.('[data-message-action="piu"][aria-expanded="true"]') || []) altro.setAttribute('aria-expanded', 'false');
  }
  /*
   * ⛔ La conferma VIAGGIA nell'argomento, non in una variabile del modulo. Prima era una
   *   variabile, e non funzionava: `apriMenuContestuale` chiama `chiudi()` PRIMA dell'azione, e
   *   `chiudi()` azzerava la variabile un istante prima che l'azione la scrivesse — il menu si
   *   riapriva sempre identico e la conferma non compariva mai. Misurato con la prova BC60-05
   *   rossa. Passandola come parametro, chi riapre dice esplicitamente in quale stato riaprire.
   * ⛔ La forma della conferma è quella che il progetto usa già per le azioni distruttive
   *   (`#settingsSvuotaLocali`, 02/09): il comando si riscrive e chiede di toccarlo di nuovo.
   *   Niente `confirm()` nativo — è un controllo di sistema, e qui non se ne disegnano.
   */
  function apri({ x, y, sorgente, conferma = null }) {
    chiudi();
    const voci = vociMenu().map((voce) => {
      const aiuto = typeof voce.aiuto === 'string' ? voce.aiuto : ''; // 24/10: la riga d'aiuto
      if (!voce.conferma) return [voce.testo, voce.fai, voce.abilitato !== false, aiuto];
      /* 24/10 sera (REV4-R6): anche una voce con la conferma in due tempi porta la sua riga — «Elimina la risposta» spenta in un ramo
         dice perché («Fa parte della conversazione da cui nasce questo ramo»); prima la riga si perdeva qui */
      if (conferma === voce.testo) return [voce.conferma, voce.fai, voce.abilitato !== false, aiuto];
      return [voce.testo, () => apri({ x, y, sorgente, conferma: voce.testo }), voce.abilitato !== false, aiuto];
    });
    apriMenuContestuale(menu, { voci, x, y, chiudi, finestra });
    if (sorgente) sorgente.setAttribute('aria-expanded', 'true');
    /* ⛔ DOPO: il fuoco che `apriMenuContestuale` dà alla prima voce può aver fatto scorrere la
       pagina, e la misura di un istante fa non vale più. Si rilegge il pulsante e ci si riallinea. */
    riallinea();
  }
  /*
   * ⛔⛔ 17/09, revisione — IL MENU SI ÀNCORA AL «⋯» ANCHE DAL TASTO DESTRO.
   *
   * Il giro precedente apriva al PUNTATORE come fa il Terminale, e il revisore l'ha misurato: in
   * quattro foto su quattro il menu copriva il testo della risposta o la scheda di approvazione
   * sotto. Un menu del terminale si apre dove punti perché lì il puntatore è la selezione; qui
   * l'oggetto è il MESSAGGIO, e il posto che non copre niente è sotto la sua riga di azioni —
   * che sta già sotto il testo. ⇒ Un solo punto d'ancoraggio per tutti e due i percorsi.
   */
  /*
   * ⛔⛔ 17/09, TROVATO IN UNA FOTO del giro di riparazione, non rileggendo: il menu del messaggio
   *   della persona compariva staccato dal suo pulsante, in mezzo alla colonna di destra.
   *   Due cause, tutte e due invisibili al codice:
   *    1. il rettangolo si misurava PRIMA di aprire, e l'apertura sposta il fuoco sulla prima voce:
   *       il browser scorre, e il menu resta dov'era la misura vecchia ⇒ si RIMISURA dopo;
   *    2. un pulsante nella metà destra dello schermo, con un menu largo 340 px, sfora: si allinea
   *       al bordo DESTRO del pulsante, come fa qualunque menu di overflow. Non si stringe il menu
   *       (è quello condiviso col Terminale e non è di questa corsia).
   */
  const ancora = () => {
    const misura = piu.getBoundingClientRect();
    return { x: misura.left, y: misura.bottom + 6, sorgente: piu };
  };
  /*
   * ⛔⛔⛔ F1 (17/09, dalle FOTO del coordinatore) — IL MENU NON ESCE DALLA CONVERSAZIONE.
   *
   * Qui c'era una regola che il commento dichiarava («si allinea a destra quando il pulsante sta
   * nella metà destra») e che nella foto non succedeva: il menu della persona galleggiava da
   * x≈975 a x≈1313, sopra l'Ispettore, coprendo «Worktree» e «Non salvate».
   * La causa è il CONTENITORE sbagliato: il confronto era con `innerWidth` (1440). Il «⋯» della
   * persona sta a 974, il menu è largo 340 ⇒ 1314 < 1432, quindi la condizione era falsa e il
   * menu cresceva verso destra, fuori dalla colonna. Una regola misurata sul contenitore sbagliato
   * è una regola che non c'è — e il commento la faceva sembrare presente.
   *
   * ⇒ Il bordo DESTRO del menu si allinea a quello del pulsante: il menu cresce SEMPRE verso
   *   sinistra, come qualunque menu di overflow. E il limite non è la finestra: è la COLONNA della
   *   conversazione, l'unico spazio che appartiene al messaggio.
   * ⛔ Se la colonna è più stretta del menu vince la colonna, non il pulsante: meglio un menu
   *   spostato che un menu sopra una superficie di un'altra parte della app.
   */
  function riallinea() {
    const misura = piu.getBoundingClientRect();
    const larghezza = menu.offsetWidth || 240;
    const altezza = menu.offsetHeight || 160;
    const colonna = piu.closest?.('.talos-conversation')?.getBoundingClientRect() ?? null;
    const sinistra = (colonna ? colonna.left : 0) + 8;
    const destra = (colonna ? colonna.right : (finestra.innerWidth ?? 0)) - 8;
    /* Cresce a sinistra dal bordo destro del pulsante, poi si lascia tagliare dalla colonna. */
    const x = Math.min(Math.max(misura.right - larghezza, sinistra), Math.max(sinistra, destra - larghezza));
    menu.style.left = `${x}px`;
    menu.style.top = `${Math.max(8, Math.min(misura.bottom + 6, (finestra.innerHeight ?? 0) - altezza - 8))}px`;
  }
  piu.addEventListener('click', (evento) => {
    evento.preventDefault();
    if (piu.getAttribute('aria-expanded') === 'true') { chiudi(); return; }
    apri(ancora());
  });
  const ospite = opzioni.ospiteTastoDestro;
  if (ospite) {
    ospite.addEventListener('contextmenu', (evento) => {
      evento.preventDefault();
      apri(ancora());
    });
  }
  /* Un clic fuori e Esc chiudono, registrati UNA VOLTA per radice: stessa disciplina del Terminale. */
  if (!radiceMenu.__talosMenuRispostaCollegato && typeof radiceMenu.addEventListener === 'function') {
    radiceMenu.__talosMenuRispostaCollegato = true;
    const spegniTutti = () => {
      for (const altro of radiceMenu.querySelectorAll('[data-message-action="piu"][aria-expanded="true"]')) altro.setAttribute('aria-expanded', 'false');
    };
    radiceMenu.addEventListener('pointerdown', (evento) => {
      const vivo = radiceMenu.querySelector?.(`#${ID_MENU_RISPOSTA}`);
      if (vivo && !vivo.hidden && !vivo.contains(evento.target) && !evento.target?.closest?.('[data-message-action="piu"]')) {
        vivo.hidden = true; vivo.replaceChildren();
        spegniTutti();
      }
    });
    radiceMenu.addEventListener('keydown', (evento) => {
      const vivo = radiceMenu.querySelector?.(`#${ID_MENU_RISPOSTA}`);
      if (evento.key === 'Escape' && vivo && !vivo.hidden) {
        /*
         * ⛔ 17/09, revisione — ESC RESTITUISCE IL FUOCO AL PULSANTE, e non è un dettaglio: il
         *   fuoco stava sulla voce del menu, il menu spariva, e chi naviga da tastiera restava
         *   senza posto. È scritto nel «Menu Button Pattern» del W3C APG che il commento sopra
         *   cita da ieri — citarlo e non applicarlo è peggio che non citarlo.
         */
        const aperto = radiceMenu.querySelector('[data-message-action="piu"][aria-expanded="true"]');
        vivo.hidden = true; vivo.replaceChildren();
        spegniTutti();
        aperto?.focus?.();
        evento.stopPropagation?.();
      }
    });
  }
  return gruppo;
}

/* ------------------------------------------------------------ FileScaricabile */

/*
 * ⛔⛔ PO-05, owner: «ogni file generato deve avere un collegamento diretto per scaricarlo con un
 * clic; nome, formato, dimensione e disponibilità REALI. Un link o una scheda SENZA FILE non soddisfa
 * il requisito.»
 *
 * Prima di oggi, dopo che il modello generava un documento, in chat si leggeva
 * `[binary docx file, 7714 bytes]`: vero, e inservibile — il file era nel workspace e per averlo
 * bisognava andarselo a prendere. Qui la riga diventa una scheda con il nome vero, il formato, la
 * dimensione, e un collegamento che scarica i byte veri dalla rotta `/sessions/:id/file`.
 *
 * ⛔ I numeri non si inventano: `byte` è la dimensione MISURATA dal server sul file scritto, non una
 *   stima e non la lunghezza del testo che si vede in chat. Se manca, la riga non la scrive.
 * ⛔ La scheda è un `<a download>`: è il browser a scaricare, non noi a ricostruire il file in
 *   pagina. Così vale anche per un `.docx` da 50 MB, che in memoria non ci starebbe.
 */

/** «7.714 byte» diventa «7,5 KB». Puro: nessuna unità inventata, e 0 resta 0. */
export function dimensioneLeggibile(byte) {
  /* ⛔ `Number(null)` è 0, e 0 è una dimensione LEGITTIMA (un file vuoto esiste): senza questo
     controllo un dato ASSENTE si sarebbe letto «0 byte», cioè un numero inventato. Zero si dice solo
     quando il server ha misurato zero. */
  if (typeof byte !== 'number') return '';
  const n = byte;
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} byte`;
  const unita = ['KB', 'MB', 'GB'];
  let valore = n / 1024;
  let i = 0;
  while (valore >= 1024 && i < unita.length - 1) { valore /= 1024; i += 1; }
  const cifre = valore.toFixed(valore < 10 ? 1 : 0);
  return `${linguaCorrenteDiT() === 'en' ? cifre : cifre.replace('.', ',')} ${unita[i]}`;
}

/** L'indirizzo da cui si scaricano i byte veri. Vuoto se manca ciò che serve: mai un link rotto. */
export function indirizzoScarico({ sessionId, percorso } = {}) {
  if (!sessionId || !percorso) return '';
  return `/api/v1/sessions/${encodeURIComponent(sessionId)}/file?percorso=${encodeURIComponent(percorso)}`;
}

/**
 * La scheda di un file pronto da scaricare.
 * `allegato` = { nome, formato, byte } (dal server), `percorso` = dove sta nel workspace.
 */
export function creaFileScaricabile({ allegato, percorso, sessionId } = {}, opzioni = {}) {
  const d = opzioni.document || globalThis.document;
  const nome = String(allegato?.nome || percorso || '').split(/[\\/]/).pop() || 'file';
  const formato = String(allegato?.formato || nome.split('.').pop() || '').toUpperCase();
  const indirizzo = opzioni.indirizzo ?? indirizzoScarico({ sessionId, percorso });

  const scheda = el(d, 'div', 'talos-file-scaricabile');
  scheda.dataset.c = 'FileScaricabile';
  const testo = el(d, 'div', 'talos-file-scaricabile__testo');
  testo.append(el(d, 'span', 'talos-file-scaricabile__nome', nome));
  /* ⛔ Formato e dimensione stanno su una riga sola e spenta: sono il contorno, il nome è la cosa. */
  const misura = [formato, dimensioneLeggibile(allegato?.byte)].filter(Boolean).join(' · ');
  if (misura) testo.append(el(d, 'span', 'talos-file-scaricabile__misura', misura));
  scheda.append(testo);

  if (indirizzo) {
    const link = el(d, 'a', 'talos-file-scaricabile__scarica', t('chat.file.download'));
    link.href = indirizzo;
    link.setAttribute('download', nome); // il nome resta quello vero anche se l'indirizzo non lo dice
    /* ⛔ Il nome sta già accanto: senza questo, uno screen reader annuncerebbe solo «Scarica», e in
       una chat con tre allegati i tre collegamenti sarebbero indistinguibili. */
    link.setAttribute('aria-label', t('chat.file.downloadNamed', { nome }));
    scheda.append(link);
  } else {
    /* ⛔ Nessun indirizzo = nessun bottone che finge. «Un link o una scheda senza file non soddisfa
       il requisito»: allora si dice che non è disponibile, invece di offrire un clic che fallisce. */
    scheda.append(el(d, 'span', 'talos-file-scaricabile__assente', t('chat.file.unavailable')));
  }
  return scheda;
}

/* --------------------------------------------------------------- CodeBlock */

/*
 * ⛔⛔⛔ 09/09/2026, owner con lo screenshot: «i blocchi di codice nella chat appaiono frammentati
 * in strisce come codice inline, separati dalla barra lingua/Copia».
 *
 * Misurato in Chromium 151 sul CSS spedito, prima della cura: `.code-block` aveva background
 * `rgba(0,0,0,0)`, `border none`, `border-radius 0px` — il contenitore non c'era proprio — e il
 * `<code>` dentro il `<pre>` risultava `display:inline` con `background rgb(43,44,48)`,
 * `padding 1px 5px`, `border-radius 5px`: gli stessi identici valori del codice inline dentro un
 * paragrafo. `code.getClientRects()` restituiva **5 rettangoli per 5 righe** — le strisce della foto.
 * Quelle due cause stanno nel CSS e sono curate lì; qui sta il markup, che misurando la stessa
 * pagina ha mostrato altri tre buchi:
 *
 *  1. il `<pre>` scorreva (`scrollWidth > clientWidth`) con `tabIndex` **-1**: chi usa la tastiera
 *     non poteva raggiungere la fine di una riga lunga. La regola axe `scrollable-region-focusable`
 *     (dequeuniversity.com, letta 09/09/2026) chiede il solo `tabindex="0"`; il nome lo diamo con
 *     `role="group"` e non con `role="region"`, che è un landmark e in una chat piena di blocchi
 *     riempirebbe di voci l'elenco dei punti di riferimento;
 *  2. durante lo streaming `renderizzaMarkdownIncrementale` tiene il fence aperto nella CODA, e la
 *     coda si distrugge e si ricostruisce a ogni frame: il blocco rinasce ogni volta e con lui se ne
 *     vanno la posizione di scorrimento e la selezione di chi stava leggendo. Da qui
 *     `aggiornaBloccoCodice`, che tocca lo stesso nodo invece di rifarlo;
 *  3. il testo grezzo non era tenuto da nessuna parte, quindi dopo un aggiornamento la copia avrebbe
 *     dato una versione vecchia. Ora vive in una WeakMap accanto al blocco.
 *
 * Ricerca 09/09/2026 (regola zero): streamdown.ai/docs/code-blocks — «copy buttons automatically
 * disabled during streaming», il blocco si disegna comunque «even without the closing backticks»,
 * scorrimento orizzontale per le righe lunghe e temi distinti per chiaro e scuro; css-tricks.com
 * «Styling Code In and Out of Blocks» — `pre code{display:block; background:none; padding:0}` e
 * l'idioma `:not(pre) > code` per separare inline e blocco; prismjs/prism `src/themes/dark.css`
 * (via ctx7) — un tema Prism fissa anche `white-space:pre`, `word-break:normal`, `word-wrap:normal`,
 * `tab-size:4`, `hyphens:none`, ⛔ ma i suoi selettori sono `pre[class*="language-"]` e qui la classe
 * `language-*` sta sul `<code>`, non sul `<pre>`: un tema di serie si applicherebbe a metà, e per un
 * linguaggio non riconosciuto (dove la classe non c'è per scelta) non si applicherebbe affatto.
 *
 * ⛔ Il linguaggio NON si indovina: si scrive quello che il fence dichiara, e l'evidenziazione si
 * accende solo se quella grammatica esiste davvero. ⛔ E finché il fence è aperto non si evidenzia:
 * sarebbe rifatta a ogni frame su un testo che cambia, con sfarfallio e costo, e la copia darebbe
 * codice a metà.
 */

/** Quello che il modello scrive dopo i backtick → il nome della grammatica Prism. */
export const ALIAS_LINGUAGGIO = Object.freeze({
  js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx', mjs: 'javascript', cjs: 'javascript',
  py: 'python', python3: 'python', sh: 'bash', shell: 'bash', zsh: 'bash', console: 'bash',
  html: 'markup', xml: 'markup', svg: 'markup', vue: 'markup', yml: 'yaml',
  'c++': 'cpp', 'c#': 'csharp', cs: 'csharp', golang: 'go', rs: 'rust', md: 'markdown',
});

/** Il nome scritto per le persone: «JavaScript», non «javascript» né la chiave interna di Prism. */
const NOMI_LINGUAGGIO = Object.freeze({
  js: 'JavaScript', jsx: 'JSX', ts: 'TypeScript', tsx: 'TSX', javascript: 'JavaScript', typescript: 'TypeScript',
  py: 'Python', python: 'Python', sh: 'Bash', bash: 'Bash', shell: 'Shell', json: 'JSON', yaml: 'YAML', yml: 'YAML',
  sql: 'SQL', html: 'HTML', xml: 'XML', css: 'CSS', rust: 'Rust', go: 'Go', java: 'Java', c: 'C', cpp: 'C++',
  'c++': 'C++', csharp: 'C#', 'c#': 'C#', markdown: 'Markdown', md: 'Markdown', vue: 'Vue', php: 'PHP',
  es6: 'JavaScript', es2015: 'JavaScript', ecmascript: 'JavaScript', // revisione 24/10: si salvano come .js, si chiamano JavaScript
  /* revisione a blocco 3 (24/10/2026, S4): i nomi delle estensioni che il salvataggio capisce già (`codice-esporta.js`), così una
     lingua versionata («lua5.4», «ruby3») o col suo alias («golang», «pwsh») si chiama come il file che diventa */
  lua: 'Lua', perl: 'Perl', pl: 'Perl', ruby: 'Ruby', rb: 'Ruby', rs: 'Rust', golang: 'Go', kotlin: 'Kotlin', kt: 'Kotlin',
  haskell: 'Haskell', hs: 'Haskell', elixir: 'Elixir', ex: 'Elixir', erlang: 'Erlang', erl: 'Erlang',
  powershell: 'PowerShell', pwsh: 'PowerShell', ps1: 'PowerShell', cs: 'C#',
});

/** La chiave della grammatica per Prism (`py` → `python`); stringa vuota se il fence non dichiara niente. */
export function chiaveLinguaggio(dichiarato) {
  const pulito = String(dichiarato || '').trim().toLowerCase();
  if (!pulito) return '';
  return (Object.hasOwn(ALIAS_LINGUAGGIO, pulito) && ALIAS_LINGUAGGIO[pulito]) || pulito;
}

/** Il nome da mostrare nell'intestazione: quello dichiarato dal modello, non quello interno di Prism. */
export function etichettaLinguaggio(dichiarato) {
  const pulito = String(dichiarato || '').trim();
  /* «text», «plain», «plaintext», «txt» non sono una lingua: come nessuna lingua, così l'etichetta è quella tradotta («testo») e
     il menu dice «Code · 2 lines», mai «text code» (visto sul Mobile, 24/10) */
  const minuscolo = pulito.toLowerCase();
  /* revisione 24/10 (riserva S4): un formato che si salva come .txt (`url`, `hta`…) si mostra come testo; «html5», «c99» col nome
     della lingua (HTML, C), come l'estensione che già li toglieva */
  if (!pulito || LINGUE_SEMPLICI.has(minuscolo) || eFormatoEseguibileComeTesto(minuscolo)) return '';
  /* revisione a blocco 3 (24/10/2026, S4): «python3», «c++17», «lua5.4» — l'estensione l'aveva già capita (.py, .cpp, .lua) e
     l'etichetta restava grezza; quando la lingua dichiarata non ha un nome, si usa quello della sua estensione */
  const daEstensione = estensioneDi(minuscolo);
  /* D-17 (31/10/2026): la lingua la scrive il modello, e un nome di Object («constructor») pescava una funzione dalla tabella */
  const nome = (chiave) => (Object.hasOwn(NOMI_LINGUAGGIO, chiave) ? NOMI_LINGUAGGIO[chiave] : undefined);
  return nome(minuscolo) || nome(linguaSenzaVersione(minuscolo)) || (daEstensione !== minuscolo && daEstensione !== 'txt' ? nome(daEstensione) : undefined) || pulito;
}
const LINGUE_SEMPLICI = new Set(['text', 'plain', 'plaintext', 'txt']);

/**
 * Le parti vive di un blocco, per poterlo aggiornare sul posto mentre arriva.
 * WeakMap e non `dataset`: il testo del codice può essere lungo migliaia di caratteri, e un attributo
 * HTML lo scriverebbe nel DOM una seconda volta.
 */
const PARTI_DEL_BLOCCO = new WeakMap();

/** L'evidenziatore di serie: Prism se la pagina ce l'ha, altrimenti niente colore — mai un errore. */
function evidenziaConPrism(testo, chiave) {
  const grammatica = chiave && globalThis.Prism?.languages?.[chiave];
  if (!grammatica) return null;
  try {
    // `highlightElement` passa da un hook globale e da `Prism.plugins`: qui basta la funzione pura.
    return globalThis.Prism.highlight(testo, grammatica, chiave);
  } catch {
    return null; // ⛔ una grammatica che lancia non deve mangiarsi il codice: si torna al testo nudo
  }
}

const copiaDiSerie = (testo) => globalThis.navigator?.clipboard?.writeText?.(testo) ?? Promise.resolve();

/*
 * ⭐ B1 (bugfixer, 09/10/2026 sera) — L'EVIDENZIAZIONE SI RINVIA FINCHÉ IL BLOCCO NON SI VEDE. Profilo CPU del ritorno su una chat
 *   di 300 giri con codice (banco «PESANTE», 4176): ~480 ms su ~1,8 s erano Prism + `innerHTML` di blocchi che la finestra della
 *   rigiocata stacca subito dopo (8 turni montati su 300). Hermes fa lo stesso: il blocco nasce in testo, l'evidenziazione arriva
 *   dopo e solo per ciò che è montato (`apps/desktop/src/components/chat/shiki-block.tsx:8-26, 128-160`).
 * ⇒ Con `opzioni.rinvia()` vero (la chat lo passa durante la rigiocata) un blocco chiuso si scrive in TESTO e resta «in attesa»
 *   (`data-evidenziazione`); `evidenziaInAttesa(radice)` lo colora quando è davvero in pagina: alla fine della rigiocata per i
 *   turni montati, al «Mostra precedenti» per quelli che tornano. Il testo e la copia non cambiano mai: cambia solo QUANDO si colora.
 */
function scriviCodice(parti, testo, chiuso) {
  const { pre, code, chiave, evidenzia } = parti;
  const rinvia = Boolean(chiuso && chiave && parti.rinvia?.());
  if (parti.blocco) {
    if (rinvia) parti.blocco.dataset.evidenziazione = 'in-attesa';
    else delete parti.blocco.dataset.evidenziazione;
  }
  const evidenziato = chiuso && chiave && !rinvia ? evidenzia(testo, chiave) : null;
  /*
   * ⭐ 22/10/2026 — il codice che cresce si ACCODA. A recinto aperto lo streaming chiama a ogni fotogramma con un testo che
   *   continua il precedente: riscrivere `textContent` rifaceva il nodo di testo intero (un recinto da 10.000 caratteri, ogni
   *   fotogramma) e il browser doveva ri-impaginare il `<pre>` da capo. `appendData` aggiunge solo la parte nuova (DOM Living
   *   Standard, «replace data» con offset uguale alla lunghezza): stesso testo, stesso nodo, selezione e scorrimento intatti.
   */
  const unicoTesto = code.childNodes?.length === 1 && code.firstChild?.nodeType === 3 ? code.firstChild : null;
  if ((evidenziato === null || evidenziato === undefined) && unicoTesto && typeof unicoTesto.appendData === 'function'
    && code.className === '' && testo.length > unicoTesto.data.length && testo.startsWith(unicoTesto.data)) {
    unicoTesto.appendData(testo.slice(unicoTesto.data.length));
    return; // accodare non sposta il `<pre>`: niente da rimettere (e leggere `scrollLeft` forzerebbe un layout a ogni fotogramma)
  }
  const scorrimento = pre.scrollLeft;
  if (evidenziato === null || evidenziato === undefined) {
    code.textContent = testo;
    // ⛔ Niente `language-*` se non stiamo evidenziando davvero: la classe è una dichiarazione, e
    // dichiarare un linguaggio che non abbiamo colorato è lo stesso genere di bugia dell'etichetta.
    code.className = '';
  } else {
    code.innerHTML = evidenziato;
    code.className = `language-${chiave}`;
  }
  // ⛔ Riscrivere il contenuto riporta il `<pre>` a sinistra: chi stava leggendo la coda di una riga
  // lunga la perderebbe a ogni frame dello streaming.
  pre.scrollLeft = scorrimento;
}

/** Il pulsante: durante lo streaming non si copia codice a metà (Streamdown, letto 09/09/2026). */
function aggiornaBottone(bottone, chiuso) {
  /* 22/10/2026: a recinto aperto lo streaming chiama a ogni fotogramma — si scrive solo se cambia (una scrittura uguale è
     comunque una mutazione e un'invalidazione degli stili) */
  if (bottone.disabled !== !chiuso) bottone.disabled = !chiuso;
  const testo = chiuso ? t('chat.common.copy') : t('chat.code.incoming');
  if (bottone.textContent !== testo) bottone.textContent = testo;
}

/*
 * ⭐ 23/10/2026 sera (owner, bozzetto approvato: `Downloads/handoff-talos-2026-09-27/mockup-blocchi-codice-2026-10-23/`) — «come fa
 *   ChatGPT e Claude»: sul codice lungo la barra (lingua, «Copia», «⋯») resta ferma in cima alla chat finché il blocco è a schermo
 *   (`position:sticky` in `index.css`, col blocco in `overflow:clip`), e il «⋯» esporta il codice come file (del linguaggio, Markdown,
 *   testo: `codice-esporta.js`), più «Comprimi» sopra le 40 righe. Un'azione visibile, il resto nel menu e nel tasto destro sulla barra
 *   (regola del 10/09: mai bottoni in fila), e il menu è quello del progetto (`schede.js`).
 * Ricerca del 23/10/2026 (`RICERCA-BLOCCHI-CODICE-2026-10-23.md`): fra dodici concorrenti letti nel codice, la barra ferma in CSS ce
 *   l'ha solo Open WebUI (`CodeBlock.svelte:447` overflow-clip, `:473` sticky); LibreChat e Roo la inseguono in JS; Hermes non ha barra.
 */
const RIGHE_PER_COMPRIMERE = 40;
const ID_MENU_CODICE = 'menuBloccoCodice';

function contaRighe(testo) {
  const s = String(testo ?? '');
  if (!s) return 0;
  return s.split('\n').length - (s.endsWith('\n') ? 1 : 0);
}

/** Il «⋯»: spento mentre il blocco arriva (come «Copia»), e il suo nome dice di quale codice si parla. */
function aggiornaAltro(parti) {
  const { altro } = parti;
  if (!altro) return;
  if (altro.disabled !== !parti.chiuso) altro.disabled = !parti.chiuso;
  const etichetta = etichettaLinguaggio(parti.linguaggio);
  const nome = etichetta ? t('chat.code.more', { language: etichetta }) : t('chat.code.morePlain');
  if (altro.getAttribute('aria-label') !== nome) altro.setAttribute('aria-label', nome);
}

/*
 * «A capo / Una riga» (owner 23/10/2026, «dopo», dal bozzetto dei blocchi di codice; Cline `forceWrap`): le righe lunghe vanno a capo
 *   dentro il blocco invece di scorrere di lato. Vale per QUEL blocco, finché resta a schermo: niente impostazione da ricordare. La copia e
 *   gli scaricamenti restano il testo grezzo (il ritorno a capo è solo del disegno, `white-space: pre-wrap`).
 */
function impostaACapo(parti, aCapo) {
  parti.aCapo = aCapo;
  parti.blocco.classList.toggle('code-block--a-capo', aCapo);
}

/** Compresso: le prime righe, una sfumatura, e «Mostra tutte le N righe» sotto (che lo riapre). */
function impostaCompresso(parti, compresso) {
  parti.compresso = compresso;
  parti.blocco.classList.toggle('code-block--compresso', compresso);
  if (!compresso) {
    parti.espandi?.remove?.();
    return;
  }
  if (!parti.espandi) {
    const riga = el(parti.documento, 'div', 'code-block-espandi');
    const pulsante = el(parti.documento, 'button', 'code-block-espandi__pulsante');
    pulsante.type = 'button';
    pulsante.addEventListener('click', () => { impostaCompresso(parti, false); parti.pre.focus?.({ preventScroll: true }); });
    riga.append(pulsante);
    parti.espandi = riga;
    parti.espandiPulsante = pulsante;
  }
  const righe = contaRighe(parti.testo);
  parti.espandiPulsante.textContent = tn('chat.code.showAllOne', 'chat.code.showAllMany', righe, { count: righe });
  parti.blocco.append(parti.espandi);
  /* chi comprime da metà blocco (la barra ferma in cima) resterebbe sopra il vuoto: il blocco torna in vista */
  parti.blocco.scrollIntoView?.({ block: 'nearest' });
}

/**
 * La ricerca nella chat (0.2.7, cura 3, N-3): il punto trovato dentro un blocco COMPRESSO stava sotto `overflow:hidden`, contato
 *   «1 di 1» e invisibile. Il blocco si riapre (come «Mostra tutte le N righe»), senza togliere il fuoco al campo della ricerca: il
 *   Trova di Chromium apre allo stesso modo ciò che nasconde il risultato (`hidden=until-found`, `<details>`). Dice se ha aperto.
 */
export function espandiBloccoCompressoDi(nodo) {
  const elemento = nodo?.nodeType === 1 ? nodo : nodo?.parentElement;
  const blocco = elemento?.closest?.('.code-block.code-block--compresso') ?? null;
  const parti = blocco ? PARTI_DEL_BLOCCO.get(blocco) : null;
  if (!parti?.compresso) return false;
  impostaCompresso(parti, false);
  return true;
}

/**
 * Le voci del «⋯» di un blocco (le stesse del tasto destro sulla barra): `[{ chiave, testo, fai }]`; vuoto mentre il blocco arriva.
 * `scarica(file)` e `ora()` li passa chi prova; di serie lo scaricamento del browser e l'ora di adesso.
 */
export function vociBloccoCodice(blocco, { scarica = null, ora = () => new Date() } = {}) {
  const parti = PARTI_DEL_BLOCCO.get(blocco);
  if (!parti || !parti.chiuso) return [];
  const consegna = scarica || ((file) => scaricaFile(parti.documento, file));
  const file = (formato) => fileDelCodice(formato, { testo: parti.testo, linguaggio: parti.linguaggio, info: parti.info, ora: ora() });
  /* l'estensione detta nella voce è quella del file che parte davvero (`sync.py` del modello, o quella della lingua) */
  const ext = /\.([^.]+)$/u.exec(file('sorgente').nome ?? '')?.[1] ?? 'txt';
  /* quando il file della lingua è già un .txt («Download as .txt») la voce sarebbe il doppione di «Download as text (.txt)»: resta
     solo quest'ultima (d'accordo col Mobile, 24/10) */
  /* revisione 24/10 (riserva S4): lo stesso per il .md — quando il file della lingua è già un .md (```markdown, ```text notes.md) la voce
     «Markdown (.md)» avrebbe lo STESSO nome e il contenuto chiuso in un recinto (il secondo scaricamento diventava «notes (1).md»).
     Resta il .md GREZZO: un testo che è già Markdown si salva com'è (LibreChat, `client/src/utils/downloadFile.ts`
     `getCodeBlockFilename`, clone del 23/10: ```markdown ⇒ `code.md` grezzo) */
  const estensione = ext.toLowerCase();
  const voci = [
    ...(estensione === 'txt' ? [] : [{ chiave: 'sorgente', testo: t('chat.code.downloadAs', { ext }), fai: () => consegna(file('sorgente')) }]),
    ...(estensione === 'md' ? [] : [{ chiave: 'md', testo: t('chat.code.downloadMarkdown'), fai: () => consegna(file('md')) }]),
    { chiave: 'txt', testo: t('chat.code.downloadText'), fai: () => consegna(file('txt')) },
  ];
  /* ⛔ revisione F4: dove il `<pre>` ha già un tetto suo (la conversazione figlia, `.talos-figlia__corpo pre{max-height:320px}`)
     «Comprimi» non cambierebbe niente e aggiungerebbe solo la sfumatura e «Mostra tutte» sotto un blocco uguale: non si offre */
  /* «A capo» solo quando cambierebbe qualcosa: una riga più larga del blocco, o il blocco che va già a capo (per tornare a «Una riga») */
  const lunghe = Boolean(parti.pre) && parti.pre.scrollWidth > parti.pre.clientWidth + 1;
  if (parti.aCapo || lunghe) {
    voci.push({ chiave: 'a-capo', testo: t(parti.aCapo ? 'chat.code.noWrap' : 'chat.code.wrap'), fai: () => impostaACapo(parti, !parti.aCapo) });
  }
  const finestra = parti.documento?.defaultView;
  const tetto = !parti.compresso && typeof finestra?.getComputedStyle === 'function' ? finestra.getComputedStyle(parti.pre).maxHeight : 'none';
  if (parti.compresso || (contaRighe(parti.testo) > RIGHE_PER_COMPRIMERE && (!tetto || tetto === 'none'))) {
    voci.push({ chiave: 'comprimi', testo: t(parti.compresso ? 'chat.code.expand' : 'chat.code.collapse'), fai: () => impostaCompresso(parti, !parti.compresso) });
  }
  return voci;
}

/* le parti del blocco che ha il menu aperto: un secondo clic sullo stesso «⋯» lo chiude */
let bloccoColMenu = null;

/** Il menu del progetto (`schede.js`): dal «⋯» sotto il pulsante e allineato al suo bordo destro; dal tasto destro dove sta il puntatore. */
function apriMenuCodice(parti, { x = null, y = null } = {}) {
  const doc = parti.documento;
  const finestra = doc.defaultView ?? globalThis;
  const menu = creaMenuContestuale(doc.body, { id: ID_MENU_CODICE, etichetta: t('chat.code.menuLabel') });
  /* il nodo del menu è uno solo e nasce una volta: il nome si riscrive a ogni apertura, o dopo un cambio di lingua resta il vecchio (F9) */
  menu.setAttribute('aria-label', t('chat.code.menuLabel'));
  const chiudi = () => {
    menu.hidden = true;
    menu.replaceChildren();
    bloccoColMenu?.altro?.setAttribute('aria-expanded', 'false');
    bloccoColMenu = null;
  };
  if (!menu.dataset.chiusuraCodice) {
    menu.dataset.chiusuraCodice = '1';
    doc.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && !e.target?.closest?.('.code-block-more')) chiudi(); }, true);
    doc.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || menu.hidden) return;
      const da = bloccoColMenu?.altro;
      chiudi();
      da?.focus?.();
      e.stopPropagation();
    }, true);
    finestra.addEventListener?.('resize', () => { if (!menu.hidden) chiudi(); });
    /* il modello ARIA del menu (W3C APG, «Menu Button»): le frecce, Inizio e Fine muovono il fuoco fra le voci; Tab chiude e riparte
       dal «⋯», così il fuoco prosegue dalla barra e il menu non resta aperto dietro (revisione F8) */
    menu.addEventListener('keydown', (e) => {
      const voci = [...menu.querySelectorAll('[role=menuitem]:not([disabled])')];
      if (!voci.length) return;
      const qui = voci.indexOf(doc.activeElement);
      const vai = { ArrowDown: qui + 1, ArrowUp: qui - 1, Home: 0, End: voci.length - 1 }[e.key];
      if (vai !== undefined) {
        e.preventDefault();
        voci[(vai + voci.length) % voci.length].focus();
        return;
      }
      if (e.key === 'Tab') {
        const da = bloccoColMenu?.altro;
        chiudi();
        da?.focus?.();
      }
    });
  }
  if (!menu.hidden && bloccoColMenu === parti) { chiudi(); return; }
  if (!menu.hidden) chiudi();
  const voci = vociBloccoCodice(parti.blocco);
  if (!voci.length) return;
  const righe = contaRighe(parti.testo);
  const etichetta = etichettaLinguaggio(parti.linguaggio);
  const titolo = etichetta
    ? tn('chat.code.menuTitleOne', 'chat.code.menuTitleMany', righe, { language: etichetta, count: righe })
    : tn('chat.code.menuTitlePlainOne', 'chat.code.menuTitlePlainMany', righe, { count: righe });
  const prima = parti.altro.getBoundingClientRect();
  /* dopo una voce il fuoco torna dove ha senso, mai su BODY (revisione F6): dopo «Comprimi» su «Mostra tutte», altrimenti sul «⋯» */
  const eDopo = (v) => () => {
    v.fai();
    const dove = v.chiave === 'comprimi' && parti.compresso ? parti.espandiPulsante : parti.altro;
    dove?.focus?.({ preventScroll: true });
  };
  apriMenuContestuale(menu, { titolo, voci: voci.map((v) => [v.testo, eDopo(v), true]), x: x ?? prima.left, y: y ?? prima.bottom + 6, chiudi, finestra });
  /* «A capo» e «Comprimi» sono un'altra famiglia di azioni (come si VEDE il blocco, non cosa se ne fa): una riga la separa; e sotto, una
     nota dice che il tasto destro sulla barra apre lo stesso */
  const iComprimi = voci.findIndex((v) => v.chiave === 'a-capo' || v.chiave === 'comprimi');
  if (iComprimi > 0) {
    const separatore = el(doc, 'div', 'talos-context-menu__sep');
    separatore.setAttribute('role', 'separator');
    menu.querySelectorAll('[role=menuitem]')[iComprimi]?.before(separatore);
  }
  menu.append(el(doc, 'p', 'talos-context-menu__nota', t('chat.code.menuHint')));
  bloccoColMenu = parti;
  parti.altro.setAttribute('aria-expanded', 'true');
  /* ⛔ misurato DOPO l'apertura (il fuoco sulla prima voce può far scorrere la pagina: lezione del menu dei messaggi, 17/09), e
     contro i bordi: un blocco ferma in fondo alla finestra apre il menu sopra il «⋯» */
  const larghezza = menu.offsetWidth || 240;
  const altezza = menu.offsetHeight || 200;
  const r = parti.altro.getBoundingClientRect();
  const sinistra = x === null ? r.right - larghezza : x;
  const sopra = y === null ? r.bottom + 6 : y;
  menu.style.left = `${Math.round(Math.max(8, Math.min(sinistra, (finestra.innerWidth ?? 0) - larghezza - 8)))}px`;
  menu.style.top = `${Math.round(sopra + altezza > (finestra.innerHeight ?? Infinity) - 8 ? Math.max(8, (y === null ? r.top - 6 : y) - altezza) : sopra)}px`;
}

/**
 * Un blocco di codice della chat: UN contenitore, con la barra del linguaggio, «Copia» e «⋯» dentro, e il
 * codice sotto. `chiuso` è falso finché il fence non ha trovato i backtick di chiusura. `info` è la riga d'apertura
 * intera del recinto (```python sync.py): il nome del file da scaricare viene da lì, se il modello lo scrive.
 */
export function creaBloccoCodice({ testo = '', linguaggio = '', chiuso = true, info = '' } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const etichetta = etichettaLinguaggio(linguaggio);

  const blocco = el(documentObj, 'div', 'code-block');
  blocco.dataset.lingua = chiaveLinguaggio(linguaggio);

  const intestazione = el(documentObj, 'div', 'code-block-head');
  const nome = el(documentObj, 'span', 'code-block-lang', etichetta || t('chat.code.plainText'));
  const bottone = el(documentObj, 'button', 'code-block-copy');
  bottone.type = 'button';
  const altro = el(documentObj, 'button', 'code-block-more');
  altro.type = 'button';
  altro.setAttribute('aria-haspopup', 'menu');
  altro.setAttribute('aria-expanded', 'false');
  /* l'icona dello sprite (un documento senza SVG, nelle prove, la salta: il nome del pulsante sta in `aria-label`) */
  if (typeof documentObj.createElementNS === 'function') altro.append(simbolo(documentObj, 'i', 'i-more'));
  /* l'ombra della barra quando è ferma (`@container scroll-state(stuck: top)` in `index.css`): un figlio, perché la query stila i discendenti */
  const ombra = el(documentObj, 'span', 'code-block-head__ombra');
  ombra.setAttribute('aria-hidden', 'true');
  intestazione.append(nome, bottone, altro, ombra);

  const pre = el(documentObj, 'pre');
  pre.setAttribute('tabindex', '0');
  pre.setAttribute('role', 'group');
  pre.setAttribute('aria-label', [t('chat.code.block'), etichetta].filter(Boolean).join(' '));
  const code = el(documentObj, 'code');
  pre.append(code);

  const parti = {
    pre, code, bottone, nome, altro,
    chiave: chiaveLinguaggio(linguaggio),
    linguaggio: String(linguaggio ?? ''),
    info: String(info ?? ''),
    documento: documentObj,
    compresso: false,
    evidenzia: opzioni.evidenzia || evidenziaConPrism,
    copia: opzioni.copia || copiaDiSerie,
    testo: String(testo ?? ''),
    chiuso: Boolean(chiuso),
    blocco,
    rinvia: typeof opzioni.rinvia === 'function' ? opzioni.rinvia : null, // B1: vedi `scriviCodice`
  };
  PARTI_DEL_BLOCCO.set(blocco, parti);

  altro.addEventListener('click', () => { if (parti.chiuso) apriMenuCodice(parti); });
  /*
   * Il tasto destro sulla BARRA apre lo stesso menu del «⋯». Sul codice resta il tasto destro del messaggio (quello della risposta,
   *   che c'era già): l'app desktop non ha un menu di sistema sul testo, e toglierlo lascerebbe il gesto muto.
   * ⛔ Revisione del 23/10 (F1): l'evento NON deve salire al messaggio. Saliva, e si aprivano due menu insieme col fuoco su «Ask
   *   again» della risposta: un Invio faceva partire un giro nuovo. La barra è del blocco sempre, anche mentre arriva (lì non apre niente).
   */
  intestazione.addEventListener('contextmenu', (e) => {
    e.stopPropagation?.();
    e.preventDefault?.();
    if (!parti.chiuso) return;
    /* dal tasto menu o da Maiusc+F10 l'evento arriva sul pulsante a fuoco, con le SUE coordinate (non zero, revisione F7): sopra
       un pulsante della barra il menu si apre sotto il «⋯»; altrove nella barra, dove sta il puntatore */
    const suUnPulsante = e.target?.closest?.('.code-block-more, .code-block-copy');
    apriMenuCodice(parti, suUnPulsante ? {} : { x: e.clientX, y: e.clientY });
  });

  bottone.addEventListener('click', async () => {
    if (!parti.chiuso) return;
    // ⛔ Si copia il testo GREZZO tenuto qui, non `code.textContent`: dopo l'evidenziazione quello è
    // ricostruito da span, e un ritorno a capo o un tab persi lì renderebbero il codice non incollabile.
    await parti.copia(parti.testo);
    bottone.textContent = t('chat.common.copied');
    bottone.classList.add('is-fatto');
    const attesa = globalThis.setTimeout?.(() => { aggiornaBottone(bottone, true); bottone.classList.remove('is-fatto'); }, 1800);
    attesa?.unref?.(); // un timer che riporta un'etichetta non tiene vivo un processo (si vede nei test)
  });

  if (!parti.chiuso) blocco.classList.add('code-block-in-arrivo');
  aggiornaBottone(bottone, parti.chiuso);
  aggiornaAltro(parti);
  scriviCodice(parti, parti.testo, parti.chiuso);
  blocco.append(intestazione, pre);
  return blocco;
}

/**
 * B1 — colora i blocchi rimasti «in attesa» dentro `radice` (vedi `scriviCodice`). Chi la chiama sa che la radice è in pagina:
 * la colonna alla fine della rigiocata, la pagina che «Mostra precedenti» rimonta. Un blocco il cui `rinvia()` è ancora vero
 * resta in attesa: la rigiocata non è finita.
 * @returns {number} quanti blocchi ha colorato
 */
export function evidenziaInAttesa(radice) {
  if (!radice?.querySelectorAll) return 0;
  let colorati = 0;
  const blocchi = [...(radice.matches?.('.code-block[data-evidenziazione="in-attesa"]') ? [radice] : []), ...radice.querySelectorAll('.code-block[data-evidenziazione="in-attesa"]')];
  for (const blocco of blocchi) {
    if (blocco?.dataset?.evidenziazione !== 'in-attesa') continue; // un blocco già colorato non si ricolora
    const parti = PARTI_DEL_BLOCCO.get(blocco);
    if (!parti) { delete blocco.dataset.evidenziazione; continue; }
    scriviCodice(parti, parti.testo, parti.chiuso);
    if (blocco.dataset.evidenziazione !== 'in-attesa') colorati += 1;
  }
  return colorati;
}

/**
 * Il blocco cambia SUL POSTO mentre il modello scrive. Ritorna `false` quando non c'era niente da
 * fare: a fence aperto lo stream chiama a ogni frame, e toccare il DOM per niente cancella la
 * selezione di chi sta leggendo.
 */
export function aggiornaBloccoCodice(blocco, { testo, linguaggio, chiuso } = {}) {
  const parti = PARTI_DEL_BLOCCO.get(blocco);
  if (!parti) return false;
  const nuovoTesto = testo === undefined ? parti.testo : String(testo ?? '');
  const nuovoChiuso = chiuso === undefined ? parti.chiuso : Boolean(chiuso);
  const nuovaChiave = linguaggio === undefined ? parti.chiave : chiaveLinguaggio(linguaggio);
  if (nuovoTesto === parti.testo && nuovoChiuso === parti.chiuso && nuovaChiave === parti.chiave) return false;

  const altroDaRifare = nuovaChiave !== parti.chiave || nuovoChiuso !== parti.chiuso;
  if (nuovaChiave !== parti.chiave) {
    const etichetta = etichettaLinguaggio(linguaggio);
    parti.chiave = nuovaChiave;
    parti.linguaggio = String(linguaggio ?? '');
    parti.nome.textContent = etichetta || t('chat.code.plainText');
    parti.pre.setAttribute('aria-label', [t('chat.code.block'), etichetta].filter(Boolean).join(' '));
    blocco.dataset.lingua = nuovaChiave;
  }
  parti.testo = nuovoTesto;
  parti.chiuso = nuovoChiuso;
  blocco.classList.toggle('code-block-in-arrivo', !nuovoChiuso); // con la forza: nessuna scrittura se non cambia
  aggiornaBottone(parti.bottone, nuovoChiuso);
  if (altroDaRifare) aggiornaAltro(parti); // a ogni fotogramma dello streaming no: solo quando cambia lingua o il recinto si chiude
  scriviCodice(parti, nuovoTesto, nuovoChiuso);
  return true;
}

/* ---------------------------------------------------------- Activity/Tool */

/** Le icone dello sprite per ogni attrezzo del kernel (i nomi che riceve il modello NON cambiano: qui si sceglie solo il simbolo). */
export const ICONA_ATTREZZO = Object.freeze({
  leggi: 'i-eye', cerca: 'i-search', elenca: 'i-search', shell: 'i-terminal', prova: 'i-test-tube',
  // ⛔ BC-59 (17/09): `file_edit` scriveva sul disco e nella riga attività arrivava senza icona
  //    propria (ripiego `i-bolt`) e senza nome. Stessa icona di `scrivi`: è la stessa cosa al file.
  scrivi: 'i-code', file_edit: 'i-code', naviga: 'i-globe', web_search: 'i-globe', delega_sottotask: 'i-robot',
  memory_write: 'i-book-marked', artifact_create: 'i-doc', artifact_update: 'i-doc', document_create: 'i-doc', generate_image: 'i-image', view_image: 'i-eye',
  time_now: 'i-clock', research_start: 'i-telescope',
  remote_phones: 'i-phone', remote_phone_pair: 'i-phone', remote_phone_revoke: 'i-phone', // R5.12 (18/10/2026)
  remote_phone_folders: 'i-phone', remote_phone_folder_allow: 'i-phone', remote_phone_folder_revoke: 'i-phone', remote_phone_folder_unblock: 'i-phone', // R5.12 cartelle (23/10/2026)
  remote_device_send_file: 'i-phone', // R5.13 (24/10/2026): mandare un file a un dispositivo
  remote_control: 'i-phone', // R5.14 (24/10/2026)
});

export function iconaAttrezzo(nome) {
  return Object.hasOwn(ICONA_ATTREZZO, nome) ? ICONA_ATTREZZO[nome] : 'i-wrench'; // il nome lo decide il modello o un server MCP
}

/**
 * Il raggruppamento degli attrezzi di un giro. Ritorna gli elementi che il
 * monolite aggiorna: `contenitore` (le righe), `summaryText` (la frase in
 * testa), `misure` (tempo/token/diff a destra).
 */
export function creaAttivita({ riassunto = t('chat.activity.pending'), id, aperto = false, tempo = null, token = null } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const card = el(documentObj, 'div', 'talos-card talos-activity');
  card.setAttribute('data-c', 'ActivityBundle');
  const idCorpo = id || `attivita-${Math.random().toString(36).slice(2, 8)}`;
  const testa = el(documentObj, 'button', 'talos-activity__head');
  testa.type = 'button';
  testa.setAttribute('aria-expanded', String(Boolean(aperto)));
  testa.setAttribute('aria-controls', idCorpo);
  testa.append(simbolo(documentObj, 'i talos-activity__chev', 'i-chev'));
  const summaryText = el(documentObj, 'span', 'talos-grow tool-note-summary-text', riassunto);
  testa.append(summaryText);
  if (tempo) testa.append(el(documentObj, 'span', 'talos-mono talos-measure', tempo));
  if (token) testa.append(el(documentObj, 'span', 'talos-mono talos-measure--estimate', token));
  const contenitore = el(documentObj, 'div', 'talos-activity__body tool-batch-items');
  contenitore.id = idCorpo;
  contenitore.hidden = !aperto;
  // Il clic lo gestisce la regia del mockup (portata in app.js): ogni `[aria-expanded][aria-controls]` è un disclosure.
  card.append(testa, contenitore);
  return { card, testa, summaryText, contenitore };
}

/** Il badge «+18 −2» nella testa di un bundle che ha scritto qualcosa. */
export function impostaDiffAttivita(testa, aggiunte, rimozioni) {
  if (!testa) return;
  const documentObj = testa.ownerDocument;
  let piu = testa.querySelector('.talos-diff-num--plus');
  let meno = testa.querySelector('.talos-diff-num--minus');
  if (!piu) { piu = el(documentObj, 'span', 'talos-diff-num talos-diff-num--plus'); testa.append(piu); }
  if (!meno) { meno = el(documentObj, 'span', 'talos-diff-num talos-diff-num--minus'); testa.append(meno); }
  piu.textContent = `+${aggiunte}`;
  meno.textContent = `−${rimozioni}`;
}

/**
 * Una riga di attrezzo: icona, nome umano, dettaglio (percorso/comando) e il
 * pallino dell'esito. `esito` = 'running' | 'success' | 'error' | null.
 * Con `conDettaglio` la riga apre/chiude un corpo (`pre`) con argomenti ed
 * esito — il dettaglio espandibile dell'originale, nel linguaggio del mockup.
 */
export function creaRigaAttrezzo({ attrezzo = '', nome = '', dettaglio = '', esito = null, conDettaglio = false, id } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const riga = el(documentObj, 'div', 'talos-tool-row');
  riga.setAttribute('data-c', 'ToolRow');
  const icona = el(documentObj, 'span', 'talos-tool-row__icon');
  icona.append(simbolo(documentObj, 'i', iconaAttrezzo(attrezzo)));
  const summaryText = el(documentObj, 'span', 'talos-tool-row__name tool-note-summary-text', nome);
  const dettaglioEl = el(documentObj, 'span', 'talos-tool-row__detail', dettaglio);
  const pallino = el(documentObj, 'span', 'talos-dot');
  riga.append(icona, summaryText, dettaglioEl, pallino);
  impostaEsitoRiga(riga, esito);
  let corpo = null;
  if (conDettaglio) {
    const idCorpo = id || `riga-${Math.random().toString(36).slice(2, 8)}`;
    riga.setAttribute('role', 'button');
    riga.tabIndex = 0;
    riga.setAttribute('aria-expanded', 'false');
    riga.setAttribute('aria-controls', idCorpo);
    corpo = el(documentObj, 'pre', 'talos-tool-row__body tool-note-detail');
    corpo.id = idCorpo;
    // Il clic lo gestisce la regia del mockup (disclosure generico); da tastiera, Invio e Spazio fanno lo stesso.
    riga.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      const era = riga.getAttribute('aria-expanded') === 'true';
      riga.setAttribute('aria-expanded', String(!era));
      corpo.hidden = era;
    });
  }
  return { riga, summaryText, dettaglio: dettaglioEl, corpo };
}

/** Il pallino della riga: in corso (live), riuscito (success), fallito (danger); null = nessun tono. */
export function impostaEsitoRiga(riga, esito) {
  const pallino = riga?.querySelector('.talos-dot');
  if (!pallino) return;
  /* 26/09: `interrupted` — il giro si è fermato prima dell'esito; tono d'attenzione, non d'errore (difetto 2). */
  /* owner 03/10/2026: `not-run` — una prova non eseguita; tono d'attenzione come `interrupted`, mai d'errore. */
  const tono = esito === 'running' ? 'live' : esito === 'success' ? 'success' : esito === 'error' ? 'danger' : esito === 'interrupted' || esito === 'not-run' ? 'warning' : null;
  pallino.className = `talos-dot${tono ? ` talos-dot--${tono}` : ''}`;
  /* 27/09, decisione owner 47: `corretta` — il modello riformula una domanda respinta per la forma; pallino neutro, riga attenuata. */
  /* revisione del 03/11 pomeriggio, D1: `declined` — la persona ha detto no sulla carta («Non consentito»); pallino neutro, riga attenuata */
  riga.dataset.toolState = esito === 'running' ? 'running' : esito === 'error' ? 'error' : esito === 'success' ? 'complete' : esito === 'interrupted' ? 'interrupted' : esito === 'not-run' ? 'not-run' : esito === 'corretta' ? 'corrected' : esito === 'duplicate' ? 'duplicate' : esito === 'declined' ? 'declined' : ''; // 12/10/2026: copia identica saltata, pallino neutro
  if (!riga.dataset.toolState) delete riga.dataset.toolState;
}

/** Il fallimento di un attrezzo, spiegato: titolo, testo, azioni e codice. */
export function creaFallimentoAttrezzo({ titolo = '', testo = '', codice = '', azioni = [] } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const box = el(documentObj, 'div', 'talos-tool-failure');
  box.setAttribute('data-c', 'ToolFailure');
  box.append(el(documentObj, 'div', 'talos-tool-failure__title', titolo));
  if (testo) box.append(el(documentObj, 'p', null, testo));
  const riga = el(documentObj, 'div', 'talos-tool-failure__actions');
  for (const [i, azione] of azioni.entries()) {
    const b = el(documentObj, 'button', `talos-button ${i === 0 ? 'talos-button--secondary' : 'talos-button--ghost'} talos-button--sm`, azione.etichetta);
    b.type = 'button';
    if (typeof azione.onClick === 'function') b.addEventListener('click', azione.onClick);
    riga.append(b);
  }
  if (codice) riga.append(el(documentObj, 'span', 'talos-code', codice));
  box.append(riga);
  return box;
}

/* -------------------------------------------------------------- SystemNote */

/** Una nota di sistema: badge (Nota / Errore), titolo e testo. */
export function creaNotaSistema({ tipo = 'info', badge = t('chat.note.badge'), titolo = '', testo = '' } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const nota = el(documentObj, 'div', 'talos-system-note');
  nota.setAttribute('data-c', 'SystemNote');
  nota.append(el(documentObj, 'span', `talos-badge talos-badge--${tipo} talos-badge--sm`, badge));
  const corpo = el(documentObj, 'div');
  if (titolo) corpo.append(el(documentObj, 'div', 'talos-system-note__title', titolo));
  corpo.append(el(documentObj, 'p', 'assistant-copy', testo));
  nota.append(corpo);
  return nota;
}

/*
 * ⛔ 06/9 — la nota di sistema con dentro un errore SPIEGATO. Prima l'errore del giro arrivava a
 * schermo come lo mandava il server: `[internal-error] HTTP 400 dopo 4 tentativi: {"error":{…}}`.
 * Qui la nota prende tre pezzi — cosa è successo, perché, cosa puoi fare — e tiene il testo tecnico
 * in un dettaglio richiudibile, chiuso: serve per una segnalazione, non per essere letto ogni volta.
 * La spiegazione la costruisce `components/errori.js`; questo componente la mostra e basta.
 */
export function creaNotaErrore({ badge = t('chat.note.errorBadge'), titolo = t('chat.note.errorTitle'), spiegazione = null, tono = 'danger' } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const nota = el(documentObj, 'div');
  nota.className = `talos-system-note talos-system-note--${tono === 'danger' ? 'errore' : 'nota'}`;
  nota.setAttribute('data-c', 'SystemNote');
  nota.setAttribute('data-tone', tono);
  // 06/9 (T05-D2): un giro fermato da te non e' un guasto — stessa forma, tono diverso
  nota.append(el(documentObj, 'span', `talos-badge talos-badge--${tono} talos-badge--sm`, badge));
  const corpo = el(documentObj, 'div');
  if (titolo) corpo.append(el(documentObj, 'div', 'talos-system-note__title', titolo));
  /* Revisione UX della candidata, 04/11/2026, riga 39 (foto 85): dopo uno Stop la carta diceva tre volte la stessa cosa («Fermato»,
     «TALOS · fermato», «Hai fermato il giro.»). Il titolo della famiglia «fermato» è ora la frase stessa: quando la frase ripete il titolo
     non si scrive una seconda volta, e sotto restano cosa resta fatto e cosa fare (NN/g, «Error-message guidelines»: dire con precisione
     cosa è successo, poi il rimedio). Un guasto vero ha un titolo generico e la frase resta. */
  const cosa = spiegazione?.cosa || '';
  const senzaPunto = (s) => String(s ?? '').trim().replace(/[.!…]+$/u, '');
  // decisione 116 C (Desktop 15:07): la scheda nata dall'attrezzo non ha una frase — nessun paragrafo vuoto
  const ripeteIlTitolo = Boolean(titolo && cosa && senzaPunto(cosa) === senzaPunto(titolo));
  if ((cosa || spiegazione?.senzaFrase !== true) && !ripeteIlTitolo) corpo.append(el(documentObj, 'p', 'assistant-copy', cosa));
  if (spiegazione?.perche) corpo.append(el(documentObj, 'p', 'talos-system-note__perche', spiegazione.perche));
  if (Array.isArray(spiegazione?.rimedi) && spiegazione.rimedi.length) {
    const lista = el(documentObj, 'ul', 'talos-system-note__rimedi');
    for (const r of spiegazione.rimedi) lista.append(el(documentObj, 'li', '', r));
    corpo.append(lista);
  }
  /*
   * ⛔ 17/09 — UNA nota può portare una PORTA, non solo dei consigli da leggere. Nata per la
   *   chiave che manca: «apri Impostazioni → Laboratorio modelli → Fornitori e accessi» è una
   *   istruzione corretta e lunga, e il rimedio vero è un clic. Restano parole anche i rimedi,
   *   perché non ogni guasto ha una porta — ma quando c'è, si apre.
   * ⛔ Al massimo due, e mai due che aprono la stessa cosa: è la regola dei menu, applicata qui.
   */
  const azioni = Array.isArray(opzioni.azioni) ? opzioni.azioni.slice(0, 2) : [];
  if (azioni.length > 0) {
    const riga = el(documentObj, 'div', 'talos-cluster talos-system-note__azioni');
    /* decisione owner 166: una voce può chiedere la forma secondaria anche da sola («Riprendi da dove ti eri fermato», bozzetto 43 A) */
    for (const [i, [testoAzione, fai, forma]] of azioni.entries()) {
      const b = el(documentObj, 'button', `talos-button talos-button--${i === 0 && forma?.secondaria !== true ? 'primary' : 'secondary'} talos-button--sm`, testoAzione);
      b.type = 'button';
      b.dataset.notaAzione = String(i);
      if (typeof fai === 'function') b.addEventListener('click', fai);
      riga.append(b);
    }
    corpo.append(riga);
  }
  /* decisione 116 C: la scheda «Accedi e riprendi» non porta il testo del server (il grezzo resta nella spiegazione, per una segnalazione) */
  if (spiegazione?.tecnico && spiegazione.senzaTestoDelServer !== true) {
    const dettaglio = documentObj.createElement('details');
    dettaglio.className = 'talos-system-note__tecnico';
    const riassunto = documentObj.createElement('summary');
    riassunto.textContent = t('chat.note.serverText');
    dettaglio.append(riassunto, el(documentObj, 'pre', 'talos-system-note__grezzo', spiegazione.tecnico));
    corpo.append(dettaglio);
  }
  nota.append(corpo);
  return nota;
}

/* ---------------------------------------------------------- Approval/Diff */

/** Le righe di un diff: [{ tipo: 'add'|'del'|'ctx', testo }]. */
export function creaDiff(righe = [], opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const diff = el(documentObj, 'div', 'talos-diff');
  diff.setAttribute('data-c', 'DiffView');
  for (const r of righe) diff.append(el(documentObj, 'div', `talos-diff__line talos-diff__line--${r.tipo || 'ctx'}`, r.testo));
  return diff;
}

/**
 * La scheda di approvazione: cosa chiede (badge), il bersaglio, il perché, il
 * diff se c'è, e le tre risposte (una volta · per questa sessione · nega).
 * `pulsanti` riceve i tre handler; `piede` porta la classe-gancio
 * `sheet-actions` che ApprovalResolved rimuove; `perche` porta `assistant-copy`.
 */
/*
 * ⛔ 06/9, owner davanti allo schermo: «i comandi devono essere formattati bene in codice, così è
 * troppo brutto» — un `node --input-type=module -e '…'` finiva come paragrafo giustificato dentro la
 * frase «Vuole eseguire il comando: …», illeggibile proprio nel momento in cui va letto: prima di dire
 * sì. Ora la carta ha tre pezzi distinti: la frase (cosa vuole fare), il `codice` (cosa esattamente,
 * in monospazio, con il suo fondo e lo scorrimento), il `motivo` (perché lo sta chiedendo).
 * E l'esito non si appiccica più in coda alla frase: ha una riga sua.
 */
export function creaApprovazione({ badge = t('chat.approval.requestsToWrite'), bersaglio = '', aggiunte = null, rimozioni = null, perche = '', codice = '', motivo = '', diff = null, nota = t('chat.approval.expiresAtSessionEnd'), onUnaVolta, onSessione, onNega } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const scheda = el(documentObj, 'div', 'talos-approval');
  scheda.setAttribute('data-c', 'ApprovalCard');
  const testa = el(documentObj, 'div', 'talos-approval__head');
  const etichetta = el(documentObj, 'span', 'talos-badge talos-badge--accent');
  etichetta.append(simbolo(documentObj, 'i i--sm', 'i-shield-question'), documentObj.createTextNode(badge));
  testa.append(etichetta, el(documentObj, 'span', 'talos-mono talos-measure talos-grow talos-truncate', bersaglio));
  if (Number.isFinite(aggiunte)) testa.append(el(documentObj, 'span', 'talos-diff-num talos-diff-num--plus', `+${aggiunte}`));
  if (Number.isFinite(rimozioni)) testa.append(el(documentObj, 'span', 'talos-diff-num talos-diff-num--minus', `−${rimozioni}`));
  scheda.append(testa);
  const perchéEl = el(documentObj, 'p', 'talos-approval__why assistant-copy', perche);
  scheda.append(perchéEl);
  let codiceEl = null;
  if (codice) {
    codiceEl = el(documentObj, 'pre', 'talos-approval__codice', String(codice));
    codiceEl.tabIndex = 0; // si scorre anche da tastiera: un comando lungo non si legge col solo mouse
    codiceEl.setAttribute('aria-label', t('chat.approval.exactCommand'));
    scheda.append(codiceEl);
  }
  let motivoEl = null;
  if (motivo) {
    motivoEl = el(documentObj, 'p', 'talos-approval__motivo', motivo);
    scheda.append(motivoEl);
  }
  if (Array.isArray(diff) && diff.length > 0) scheda.append(creaDiff(diff, opzioni));
  const piede = el(documentObj, 'div', 'talos-approval__foot sheet-actions');
  const bottone = (classi, testo, onClick) => {
    const b = el(documentObj, 'button', classi, testo);
    b.type = 'button';
    if (typeof onClick === 'function') b.addEventListener('click', onClick);
    return b;
  };
  const unaVolta = bottone('talos-button talos-button--primary talos-button--md', t('chat.approval.allowOnce'), onUnaVolta);
  const sessione = bottone('talos-button talos-button--secondary', t('chat.approval.forThisSession'), onSessione);
  /* Decisione 92 dell'owner (03/11/2026): dire di no è la scelta sicura, il rosso la faceva sembrare pericolosa — grigio */
  const nega = bottone('talos-button talos-button--ghost', t('chat.approval.deny'), onNega);
  piede.append(unaVolta, sessione, nega, el(documentObj, 'span', 'talos-grow'), el(documentObj, 'span', 'talos-approval__foot-note', nota));
  scheda.append(piede);
  return { scheda, perche: perchéEl, codice: codiceEl, motivo: motivoEl, piede, pulsanti: { unaVolta, sessione, nega } };
}

/**
 * L'esito di una richiesta di approvazione: toglie i pulsanti e mette una riga sua, col tono giusto.
 * Prima l'esito veniva concatenato in coda alla frase del perché — si leggeva come parte del comando.
 */
export function segnaEsitoApprovazione(scheda, { approvato = false, altrove = false, scaduta = false, ambito = null, motivo = null } = {}, opzioni = {}) {
  if (!scheda) return null;
  const documentObj = opzioni.document || scheda.ownerDocument || globalThis.document;
  scheda.querySelector('.talos-approval__foot')?.remove();
  scheda.querySelector('.sheet-actions')?.remove();
  const esistente = scheda.querySelector('.talos-approval__esito');
  if (esistente) esistente.remove();
  /* F4-03 (01/10/2026): il sì che vale per la cartella fino a fine sessione, e il no chiuso dal server perché nessuno poteva
     rispondere (automazioni, passi dei Workflow) — si dicono per quello che sono, non come un «Negato» qualunque. */
  /* Automazioni a due porte (08/10/2026): sulla carta di un'automazione il no è «Annullata», e «Modifica» non è un no — la
     persona ha corretto la bozza e l'ha salvata lei (`modificata-dalla-persona`, dal server). */
  /* 0.1.25 (review del bugfixer, 09/10): anche la carta dei fornitori esclusi ha «Annulla», e l'esito dice la stessa parola */
  const cartaAutomazione = Boolean(scheda.dataset?.cartaAutomazione || scheda.dataset?.cartaFornitori);
  const modificata = !approvato && motivo === 'modificata-dalla-persona';
  /* COD-205 (Mobile 30/10/2026): la carta chiusa da uno Stop non è un «Negato» e non viene «da un'altra finestra» */
  const fermata = !approvato && motivo === 'fermato';
  const esito = approvato
    ? (ambito === 'cartella' ? t('chat.approval.allowedInFolder') : ambito === 'strumento' ? t('chat.approval.allowedForTool') : ambito === 'risposta' ? t('chat.approval.group.allowedAll') : t('chat.common.approved'))
    : modificata ? t('chat.approval.editedByYou')
      : fermata ? t('chat.approval.stopped') : scaduta && !motivo ? t('errori.APPROVAL_NOT_PENDING.title') // riga 316: superata da un messaggio e mai scelta, non è un no della persona
        /* compiti lunghi, A e B (owner 13/11/2026 04:35): il no a tutte le chiamate della carta, e il no allo strumento fino al prossimo messaggio */
        : !motivo && ambito === 'strumento' ? t('chat.approval.noToToolOutcome')
          : !motivo && ambito === 'risposta' ? t('chat.approval.group.deniedAll')
            : (motivo === 'nessuna-interfaccia' ? t('chat.approval.deniedNoOneCanAnswer') : cartaAutomazione ? t('chat.approval.cancelled') : t('chat.approval.youSaidNo'));
  /* Decisione 89 dell'owner (03/11/2026): il no della persona non è un guasto — «Hai detto di no», neutro come la riga del passo
     («non consentito»), anche da un'altra finestra; «Modificata da te» è una sua scelta, neutra anche lei (come il telefono).
     Il no chiuso dal server e lo Stop restano col loro tono.
     Decisione 96 (03/11/2026): anche l'«Annullata» di un'automazione o dei fornitori è un no della persona — stessa parola, grigia;
     il rosso resta ai guasti veri (il no del server, anche su queste carte). */
  const noDellaPersona = !approvato && !motivo;
  const tono = approvato ? 'si' : (modificata || noDellaPersona) ? 'neutro' : 'no';
  const riga = el(documentObj, 'p', `talos-approval__esito talos-approval__esito--${tono}`, t('chat.approval.outcomeWithOrigin', { esito, altrove: altrove && motivo !== 'nessuna-interfaccia' && !fermata ? t('chat.common.fromAnotherWindow') : '' }));
  riga.setAttribute('role', 'status');
  scheda.append(riga);
  /* C2-R7 (owner 08/10/2026 sera, «vince il "Nega"»): «Per questa sessione» davanti a un «nega» messo DOPO la nascita della carta
     ha consentito solo questa richiesta, e il server non ha scritto il «sempre» (`nonUniti`). La carta lo dice sotto l'esito; il
     nome umano dell'attrezzo lo mette chi ha ricevuto la risposta (`data-sempre-non-salvato`). */
  const attrezzoNonSalvato = approvato ? scheda.dataset?.sempreNonSalvato : '';
  if (attrezzoNonSalvato && !scheda.querySelector('.talos-approval__sempre-non-salvato')) {
    scheda.append(el(documentObj, 'p', 'talos-approval__motivo talos-approval__sempre-non-salvato', t('chat.approval.alwaysNotSaved', { attrezzo: attrezzoNonSalvato })));
  }
  return riga;
}

/** La ricevuta firmata di una scrittura. */
export function creaRicevuta({ testo = '', hash = '' } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const ricevuta = el(documentObj, 'div', 'talos-receipt');
  ricevuta.setAttribute('data-c', 'SignedReceipt');
  ricevuta.append(el(documentObj, 'span', 'talos-badge talos-badge--success talos-badge--sm', t('chat.receipt.signed')), el(documentObj, 'span', 'talos-receipt__text', testo), el(documentObj, 'span', 'talos-receipt__hash', hash));
  return ricevuta;
}

/** I file toccati in un giro: [{ percorso, aggiunte, rimozioni, onApri, onDiff }]. */
/*
 * ⭐⭐⭐ BC-75 (17/09/2026, owner con una foto di Claude Code) — A FINE GIRO, I FILE DI QUEL GIRO.
 *
 * «Come fa Claude Code a fine turno bisogna riportare lista file modificati in quel turno con link
 * a review in quella scheda file.»
 *
 * ⛔ Il componente c'era già e NON LO CHIAMAVA NESSUNO (grep del 17/09: zero chiamanti in
 *   `legacy/app.js`) — la forma vista il 20/08, «una funzione coi test e nessun chiamante». Qui si
 *   CABLA, e si cambia solo ciò che la scheda dell'owner chiede:
 *   · la riga diventa UN bersaglio solo, cliccabile, invece di due bottoni «Apri»/«Differenza»
 *     che portavano tutti e due nella Revisione: due porte per la stessa cosa nella stessa riga;
 *   · in testa «Visualizza le modifiche», che apre la Revisione sul primo file;
 *   · ⛔ niente «Annulla», che pure c'è nella foto: un annullamento VERO del giro non esiste, e un
 *     bottone che non fa niente non si disegna.
 * ⛔ Il nome è quello che si legge, il percorso intero sta nel `title`: la regola di BC-63 — la
 *   cartella madre si aggiunge SOLO quando due file si chiamano uguale — la applica chi chiama,
 *   che è l'unico a sapere quali sono gli altri file del giro.
 */
export function creaFileToccati(file = [], opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const card = el(documentObj, 'div', 'talos-card talos-touched');
  card.setAttribute('data-c', 'TouchedFiles');
  const testa = el(documentObj, 'div', 'talos-touched__head');
  const quanti = tn('chat.files.changedOne', 'chat.files.changedMany', file.length);
  testa.append(el(documentObj, 'span', 'talos-touched__titolo', quanti), el(documentObj, 'span', 'talos-grow'));
  if (typeof opzioni.onVediTutto === 'function') {
    const vedi = el(documentObj, 'button', 'talos-button talos-button--ghost talos-button--sm', TESTI_MESSAGGIO.vediModifiche);
    vedi.type = 'button';
    vedi.dataset.touchedAction = 'vedi-tutto';
    vedi.addEventListener('click', opzioni.onVediTutto);
    testa.append(vedi);
  }
  card.append(testa);
  for (const f of file) card.append(rigaFileToccato(f, opzioni));
  return card;
}

/**
 * Una riga: nome, `+N −M`, e la riga INTERA apre la Revisione su quel file.
 * @param {{percorso:string, etichetta?:string, aggiunte?:number, rimozioni?:number, onApri?:Function}} voce
 */
export function rigaFileToccato({ percorso = '', etichetta = '', aggiunte = 0, rimozioni = 0, onApri } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const riga = el(documentObj, 'button', 'talos-touched__row');
  riga.type = 'button';
  riga.dataset.percorso = percorso;
  riga.title = percorso; // il percorso INTERO si legge qui, sempre: la riga mostra il nome
  riga.append(
    el(documentObj, 'span', 'talos-touched__name talos-truncate', etichetta || percorso),
    el(documentObj, 'span', 'talos-diff-num talos-diff-num--plus', `+${aggiunte}`),
    el(documentObj, 'span', 'talos-diff-num talos-diff-num--minus', `−${rimozioni}`),
    simbolo(documentObj, 'i i--sm talos-touched__freccia', 'i-chevron-right'),
  );
  if (typeof onApri === 'function') riga.addEventListener('click', onApri);
  return riga;
}

/* ---------------------------------------------------------------- Artifact */

/**
 * La carta di un artefatto creato dal modello (0.2.1-ART D3, bozzetto approvato dall'owner il 09/11/2026 19:55): l'icona, il titolo
 * UNA volta, una riga sotto (che cos'è, la versione, «aperta a lato») e «⋯». In chat non c'è più un'anteprima: la carta si apre a
 * lato. Sotto la carta, nascosti finché servono, la nota delle carte vecchie e l'errore con «Riprova». Qui c'è solo la forma: i
 * gesti, il menu e le richieste stanno in `artifact-card.js`.
 */
export function creaArtefatto({ titolo = t('chat.artifact.badge'), sotto = t('chat.artifact.kindPage') } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  const card = el(documentObj, 'div', 'talos-artifact talos-artifact--sola');
  card.setAttribute('data-c', 'ArtifactCard');
  const box = el(documentObj, 'div', 'talos-artifact__box');
  const carta = el(documentObj, 'button', 'talos-artifact__carta');
  carta.type = 'button';
  carta.setAttribute('aria-expanded', 'false');
  const icona = el(documentObj, 'span', 'talos-artifact__icona');
  icona.append(simbolo(documentObj, 'i', 'i-layout'));
  const testo = el(documentObj, 'span', 'talos-artifact__testo');
  const nome = el(documentObj, 'span', 'talos-artifact__title talos-truncate', titolo);
  const riga = el(documentObj, 'span', 'talos-artifact__sotto talos-truncate');
  testo.append(nome, riga);
  carta.append(icona, testo);
  const piu = el(documentObj, 'button', 'talos-icon-button talos-artifact__piu');
  piu.type = 'button';
  piu.setAttribute('aria-haspopup', 'menu');
  piu.setAttribute('aria-expanded', 'false');
  piu.setAttribute('aria-label', t('chat.artifact.moreActions'));
  piu.append(simbolo(documentObj, 'i', 'i-more'));
  box.append(carta, piu);
  const nota = el(documentObj, 'div', 'talos-artifact__nota');
  nota.hidden = true;
  const errore = el(documentObj, 'div', 'talos-artifact__errore');
  errore.setAttribute('role', 'status');
  errore.hidden = true;
  const frase = el(documentObj, 'span', 'talos-artifact__errore-testo');
  const erroreForte = el(documentObj, 'strong');
  const erroreDettaglio = el(documentObj, 'span');
  const riprova = el(documentObj, 'button', 'talos-artifact__riprova', t('chat.common.retry'));
  riprova.type = 'button';
  frase.append(erroreForte, ' ', erroreDettaglio, ' ', riprova);
  errore.append(simbolo(documentObj, 'i i--sm', 'i-alert'), frase);
  card.append(box, nota, errore);
  /** La riga sotto il titolo: i pezzi (testo o nodi) uniti dal punto a mezza altezza del bozzetto; `ruota` mette il cerchio che gira. */
  function scriviSotto(parti, { ruota = false } = {}) {
    riga.replaceChildren();
    if (ruota) riga.append(simbolo(documentObj, 'i i--sm', 'i-loader'));
    parti.filter(Boolean).forEach((parte, i) => { if (i > 0) riga.append(' · '); riga.append(parte); });
  }
  scriviSotto([sotto]);
  return { card, box, carta, piu, titolo: nome, nota, errore, erroreForte, erroreDettaglio, riprova, scriviSotto };
}

/* ------------------------------------------------------------------ Attesa */

/**
 * ⭐⭐⭐ IL MOTORE DEL SEGNAVIA — misura sul browser di chi guarda, e prende il comando se serve.
 *
 * ⛔⛔ Owner, 10/09, cinque volte: «non si muove», e ogni volta le mie misure dicevano di sì. Il
 *   punto è che le mie misure erano fatte in un Chromium headless mio, non nel suo Chrome: SMIL
 *   gira in tutte le condizioni che so riprodurre (due temi × tre modi di «riduci animazioni»:
 *   12 valori distinti su 12, sei volte su sei), quindi ciò che lo ferma da lui è qualcosa che io
 *   non riesco a mettere sul banco. ⇒ Si smette di indovinare la causa e si sposta la MISURA dove
 *   sta il problema: questa funzione guarda se il disegno si è mosso davvero, sul browser vero.
 *
 * Come funziona, e perché in quest'ordine:
 *   1. lascia lavorare SMIL — è il motore più economico, non costa un frame di JavaScript;
 *   2. dopo `ATTESA_VERIFICA_MS` legge `stroke-dashoffset`: se è cambiato, si spegne e non fa altro;
 *   3. se NON è cambiato, disegna lui con `requestAnimationFrame` — che «syncs animations with the
 *      browser's repaint cycle» (Paul Irish, «requestAnimationFrame for smart animating», letto il
 *      10/09/2026), mentre `setInterval` «isn't ideal … the browser can't really optimize it»;
 *   4. e se nemmeno rAF avanza (un caso che questo progetto ha già misurato: Chrome pilotato via CDP
 *      in background strozza rAF a ~1/s), passa a `setInterval`, che in quel caso continua.
 *
 * ⛔ `data-motore` sull'SVG dice QUALE via è viva: `smil`, `js`, `js-intervallo`. Non è un residuo
 *   di debug: è l'unico modo che ho di sapere cosa succede su una macchina che non è la mia — si
 *   legge da una foto o da una riga di console, senza chiedere niente a chi guarda.
 * ⛔ Si autospegne quando l'SVG esce dal documento (`isConnected`): la bolla d'attesa viene rimossa
 *   al primo token, e un timer che sopravvive al suo elemento è una perdita che nessuno vede.
 *
 * @param {SVGSVGElement} svg il segnavia già montato
 * @param {object} [deps] finestre e tempi iniettabili, per provarlo senza aspettare davvero
 * @returns {() => void} la funzione che ferma il motore
 */
export const ATTESA_VERIFICA_MS = 420;
/* ⛔ Fra le due letture: abbastanza perché un ciclo da 1,6 s abbia mosso il disegno in modo
   misurabile, abbastanza poco perché un segnavia fermo non resti fermo più di mezzo secondo. */
export const INTERVALLO_CONFRONTO_MS = 140;
const CICLO_MS = 1600;
const FASI_NODI = [0, 0.36 / 1.6, 0.73 / 1.6];
/*
 * ⭐⭐⭐ D-10R, 10/09/2026 — IL NODO NON SI LIMITA AD ACCENDERSI: CRESCE.
 *
 * ⛔ La misura che ha chiuso il debito non era sul DOM, era sui PIXEL. Fotografando il rettangolo
 *   del segnavia venti volte a 80 ms, in tema Calm scuro e con `--disable-gpu` (la condizione del
 *   Chrome dell'owner), cambiavano **11,6 pixel per fotogramma su 864 (1,3%)**, e fra i due istanti
 *   più diversi dell'intero ciclo **42 pixel (4,9%)**. Non era fermo: era troppo poco per leggersi
 *   come movimento. Cinque tentativi in una sera avevano tutti misurato quanti valori DISTINTI
 *   assumeva `stroke-dashoffset` — un attributo che cambia non è un pixel che cambia.
 *
 * ⛔ Cinque varianti provate sullo stesso banco, stessa misura, prima di scegliere:
 *     A com'è oggi ......................................... 11,6/fotogramma · salto massimo  42 (4,9%)
 *     F il nodo cresce (SMIL anche su `r`, 4→7) ............ 25,8 ............ salto massimo 132 (15,3%)
 *     G F + tratto 2,5→3,5 e traccia più accesa ............ 25,2 ............ salto massimo 105
 *     H G + nodi color accento ............................. 17,0 ............ salto massimo  69
 *     I H + linea che si disegna invece di scorrere ........ 13,4 ............ salto massimo  73
 *   ⇒ Vince **F**, e le due varianti "più forti" all'occhio (tratto grosso, colore d'accento) fanno
 *   PEGGIO: l'accento (#c08b3c) contro il fondo Calm scuro sta a 5,49:1, il grigio `currentColor`
 *   di serie a **6,09:1** — cambiare colore avrebbe abbassato il contrasto credendo di alzarlo.
 *   ⛔ Nessuna variante ingrandisce il segnavia: l'owner l'ha bocciato due volte («ancora troppo
 *   grande»), e la misura gli dà ragione — raddoppiando la scala la PERCENTUALE di pixel che
 *   cambiano resta 1,8%.
 */
const RAGGIO_SPENTO = 4;
const RAGGIO_ACCESO = 7;

export function animaSegnavia(svg, { window: finestra = globalThis, adesso = () => (finestra.performance?.now?.() ?? Date.now()) } = {}) {
  const sweep = svg?.querySelector?.('.talos-line-loader-sweep');
  if (!sweep) return () => {};
  const nodi = [...(svg.querySelectorAll?.('.talos-line-loader-node') ?? [])];
  let fermato = false;
  let handle = null;
  let intervallo = null;
  const ferma = () => {
    fermato = true;
    if (handle != null) finestra.cancelAnimationFrame?.(handle);
    if (intervallo != null) finestra.clearInterval?.(intervallo);
    handle = null; intervallo = null;
  };

  /* Il disegno, un istante alla volta: la stessa geometria dell'SMIL, scritta a mano. */
  const inizio = adesso();
  const disegna = () => {
    if (fermato || !svg.isConnected) return ferma();
    const t = ((adesso() - inizio) % CICLO_MS) / CICLO_MS;
    sweep.setAttribute('stroke-dashoffset', String(88 - 176 * t));
    nodi.forEach((nodo, i) => {
      const f = (t - FASI_NODI[i] + 1) % 1;
      /* Il profilo del mobile: spento fino al 12%, pieno dal 22% all'82%, poi si spegne. */
      const acceso = f < 0.12 ? 0 : f < 0.22 ? (f - 0.12) / 0.1 : f < 0.82 ? 1 : Math.max(0, 1 - (f - 0.82) / 0.18);
      nodo.setAttribute('fill-opacity', acceso.toFixed(3));
      /* ⛔ Anche il RAGGIO, con lo stesso profilo: è la metà del movimento (vedi RAGGIO_ACCESO).
         Se il ripiego disegnasse solo l'opacità, accendersi dal JavaScript varrebbe meno che da
         SMIL — e un ripiego che vale meno dell'originale è un ripiego che mente. */
      nodo.setAttribute('r', (RAGGIO_SPENTO + (RAGGIO_ACCESO - RAGGIO_SPENTO) * acceso).toFixed(2));
    });
  };

  let frameVisti = 0;
  const giro = () => {
    if (fermato || !svg.isConnected) return ferma();
    frameVisti += 1;
    disegna();
    handle = finestra.requestAnimationFrame?.(giro) ?? null;
    if (handle == null) { svg.setAttribute('data-motore', 'js-intervallo'); intervallo = finestra.setInterval?.(disegna, 60) ?? null; }
  };

  svg.setAttribute('data-motore', 'smil');
  /*
   * ⛔⛔⛔ LE DUE LETTURE VANNO FATTE ENTRAMBE A ELEMENTO INSERITO, e la prima versione di questa
   *   funzione sbagliava proprio qui: leggeva `primo` SUBITO, cioè mentre l'SVG è ancora fuori dal
   *   documento (`animaSegnavia` gira dentro `creaAttesa`, prima che `nellaChat` lo appenda), e
   *   `getComputedStyle` su un elemento non connesso torna stringa vuota. Confronto: `''` contro
   *   `'88px'` — sempre diversi ⇒ «SMIL lavora» sempre ⇒ **il ripiego non partiva mai**, nemmeno con
   *   SMIL tolto di mezzo. Trovato dalla prova AL CONTRARIO dal vivo
   *   (`scratchpad/prove/segnavia-quanto-dura/ripiego.mjs`): con gli `<animate>` rimossi, `sweep`
   *   dava 1 solo valore distinto su 30 campioni e `data-motore` restava `smil`. Un ripiego che non
   *   si accende è peggio di nessun ripiego: fa credere che ci sia una rete.
   * ⇒ Due letture, tutte e due dopo l'attesa, separate da un intervallo breve.
   */
  finestra.setTimeout?.(() => {
    if (fermato || !svg.isConnected) return;
    const primo = finestra.getComputedStyle?.(sweep)?.strokeDashoffset ?? null;
    finestra.setTimeout?.(() => decidi(primo), INTERVALLO_CONFRONTO_MS);
  }, ATTESA_VERIFICA_MS);

  function decidi(primo) {
    if (fermato || !svg.isConnected) return;
    const ora = finestra.getComputedStyle?.(sweep)?.strokeDashoffset ?? null;
    if (primo !== null && ora !== null && primo !== ora) return; // ⭐ SMIL lavora: nessun secondo motore
    /* ⛔ SMIL è fermo su questa macchina: si toglie di mezzo (altrimenti litiga con noi sull'attributo). */
    try { svg.pauseAnimations?.(); } catch { /* niente SMIL qui: meglio così */ }
    svg.setAttribute('data-motore', 'js');
    giro();
    /* ⛔ E se nemmeno rAF avanza — misurato in questo progetto su Chrome pilotato in background —
       dopo mezzo secondo si passa all'intervallo, che lì continua a scattare. */
    finestra.setTimeout?.(() => {
      if (fermato || !svg.isConnected || frameVisti > 4) return;
      if (handle != null) finestra.cancelAnimationFrame?.(handle);
      handle = null;
      svg.setAttribute('data-motore', 'js-intervallo');
      intervallo = finestra.setInterval?.(disegna, 60) ?? null;
    }, 500);
  }

  return ferma;
}

/**
 * L'attesa della risposta: lo scheletro del mockup (tre barre) preceduto dalla
 * riga animata del marchio — la STESSA immagine del mobile (owner 02/9:
 * TalosLineLoader, viewBox 96×16, tre nodi che si riempiono) — con l'etichetta
 * che il monolite aggiorna (`run-activity-label`) e i secondi trascorsi.
 */
export function creaAttesa({ etichetta = t('chat.wait.thinking') } = {}, opzioni = {}) {
  const documentObj = opzioni.document || globalThis.document;
  /*
   * ⛔⛔⛔ 10/09 — TROVATO DALLA PROVA AL VERSO CONTRARIO, e c'era da prima di oggi. Con
   *   `prefers-reduced-motion: reduce` il segnavia fermo mostrava `fill-opacity [0, 1, 1]`: il PRIMO
   *   nodo spento e gli altri due accesi. Causa: si costruivano gli `<animate>`, si scrivevano a mano
   *   i valori «fermi» sugli attributi e poi si chiamava `pauseAnimations()`. Ma appena l'SVG entra
   *   nel documento SMIL parte, e a t=0 solo l'animazione con `begin="0s"` è già cominciata: quella
   *   sovrascrive l'attributo del primo nodo col suo valore iniziale (spento), mentre le altre due,
   *   non ancora avviate, lasciano in piedi il valore scritto da noi. Tre pallini di cui uno solo
   *   spento non sono uno stato: sembrano un errore di disegno.
   * ⇒ Quando si chiede meno movimento gli `<animate>` NON SI CREANO. Niente da mettere in pausa,
   *   niente che possa sovrascrivere: il disegno fermo è quello che vogliamo, e basta.
   *   (SMIL non guarda `prefers-reduced-motion` da sé — CSS-Tricks «A Guide to SVG Animations (SMIL)»
   *   ed elijahmanor.com «prefers-reduced-motion», letti il 10/09/2026: «SMIL animations are not
   *   affected by prefers-reduced-motion … you will need to use JavaScript». Questa è quella
   *   JavaScript, presa nel punto in cui costa meno: prima di crearle.)
   */
  let menoMovimento = false;
  try {
    menoMovimento = Boolean(opzioni.window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      ?? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch { menoMovimento = false; /* niente matchMedia (prove, ambienti senza finestra): resta il movimento */ }
  const blocco = el(documentObj, 'div', 'talos-stack talos-waiting');
  blocco.setAttribute('role', 'status');
  blocco.setAttribute('aria-live', 'polite');
  blocco.setAttribute('aria-atomic', 'true');
  const riga = el(documentObj, 'div', 'talos-waiting__row');
  /*
   * ⭐ 12/09, owner: «il mobile ha introdotto un nuovo logo animato di caricamento… mettilo al posto
   *   del segnavia con i pallini e la linea». È l'ORB della testata dei messaggi Calm del mobile
   *   (`mobile/src/components/chat/TalosMobileAssistantHeader.vue` + `talosCalmMessages.css`,
   *   commit 4ccbed1f del 12/09 sul ramo `lane/voce-personale`): un cerchio col marchio corto dentro
   *   e, mentre lavora (`.working`), un anello che ruota in 1,5 s. Stessa struttura e stesse classi
   *   del mobile; il CSS sta in `segnavia-mobile.css`. Il segnavia a tre nodi (10/09) resta nel CSS e
   *   in `animaSegnavia` per chi lo usa ancora, ma la bolla d'attesa non lo monta più.
   */
  /* ⛔ 24/09/2026, dall'owner con la FOTO del 4174 davanti: l'orb qui E l'orb nella testata del messaggio (`creaMessaggioTalos`,
     decisione dello stesso giorno) davano DUE anelli che giravano uno sopra l'altro — e la mia foto «durante» a 5 s lo
     mostrava già, guardata e non vista. L'orb vive in UN posto solo, la testata: qui resta la riga onesta, cosa sta facendo
     e da quanto. */
  const label = el(documentObj, 'span', 'talos-waiting__label run-activity-label', etichetta);
  const elapsed = el(documentObj, 'span', 'talos-mono talos-muted run-activity-elapsed', '0s');
  elapsed.setAttribute('aria-hidden', 'true');
  riga.append(label, elapsed);
  /*
   * ⛔ 06/9, owner: «skeleton loader non ci deve essere». Le tre barre grigie promettevano una forma
   * (tre righe di testo) che la risposta vera non ha, e con «riduci le animazioni» acceso non luccicavano
   * nemmeno: erano tre rettangoli fermi. Resta la riga onesta: segnavia, cosa sta facendo, da quanto.
   */
  blocco.append(riga);
  /*
   * ⛔⛔⛔ 11/09 — QUESTA RIGA HA BLOCCATO IL 4174 DELL'OWNER. Diceva
   *   `fermaMotore: () => fermaMotore()` e chiamava una variabile che era sparita insieme al
   *   motore JS del segnavia, tolto poche ore prima: ogni bolla d'attesa lanciava
   *   «fermaMotore is not defined», e da lì la pagina smetteva di rispondere — l'owner non
   *   riusciva più nemmeno a cambiare sessione.
   * ⛔ Il build passava e 620 test erano verdi: nessuno dei due guarda cosa succede a RUNTIME
   *   quando la funzione viene chiamata davvero. La prova che l'ha trovato è stata aprire la
   *   pagina e leggere gli errori della console — la cosa che non avevo fatto prima di consegnare.
   * ⇒ Resta nel contratto (chi la chiama non deve cambiare), e non fa niente: il segnavia oggi si
   *   muove col CSS del mobile, e non c'è nessun motore da fermare.
   */
  return { blocco, label, elapsed, fermaMotore: () => {} };
}

/* ------------------------------------------------------- PO-11: il diff in chat */

/**
 * ⭐⭐⭐ PO-11 — il diff del file modificato, sotto la riga della scrittura.
 *
 * Owner, 09/09: «quando un file viene modificato non c'è il diff direttamente nella chat: bisogna
 * farlo come Claude e il resto dei competitor». Prima, aprendo quella riga, si leggeva il testo
 * grezzo dell'argomento dell'attrezzo — `percorso: … / contenuto: … / Esito: written: …`.
 *
 * ⛔ Il calcolo NON è qui e non è nuovo: `calcolaDiffRighe` (LCS) esiste da prima e alimenta la
 *   Review; `raggruppaInHunk` (10/09) lo taglia nei pezzi che si leggono. Questa funzione fa solo la
 *   resa, e riusa `.talos-diff` così com'è — stesso fondo, stessi colori, stesso scorrimento della
 *   carta di approvazione. Nessun colore nuovo per una funzione nuova.
 *
 * @param {ReturnType<import('./diff-hunk.js').raggruppaInHunk>} gruppi
 * @param {{percorso?: string, apertoSeSotto?: number, document?: Document}} [opzioni]
 */
export function creaDiffInChat(gruppi, { percorso = '', apertoSeSotto = 40, document: doc } = {}) {
  const documentObj = doc || globalThis.document;
  if (!gruppi || !Array.isArray(gruppi.pezzi) || gruppi.pezzi.length === 0) return null;

  const blocco = el(documentObj, 'div', 'talos-diff-chat');
  blocco.setAttribute('data-c', 'DiffInChat');

  const righeTotali = gruppi.pezzi.reduce((n, p) => n + p.righe.length, 0);
  /*
   * ⛔ Aperto o chiuso lo decide la LUNGHEZZA, non un default: un diff di tre righe chiuso costringe
   *   a un clic per niente, uno di trecento aperto sommerge la conversazione. La soglia è dichiarata
   *   e passabile, non nascosta in un `if`.
   */
  const dettaglio = el(documentObj, 'details', '');
  if (righeTotali <= apertoSeSotto) dettaglio.open = true;

  const riassunto = el(documentObj, 'summary', '');
  const quanti = gruppi.pezzi.length;
  /* LINGUA-7 (08/10/2026): il plurale lo sceglie il numero (`tn`, Intl.PluralRules): «1 righe» / «1 lines» erano a schermo a ogni
     scrittura di una riga. Con più punti del file le righe sono almeno due, quindi lì il plurale è sempre giusto. */
  riassunto.textContent = quanti === 1
    ? tn('chat.diff.titleOne', 'chat.diff.titleMany', righeTotali, { percorso: percorso ? t('chat.diff.inFile', { percorso }) : '' })
    : t('chat.diff.titleWithLocations', { percorso: percorso ? t('chat.diff.inFile', { percorso }) : '', punti: quanti, n: righeTotali });
  dettaglio.append(riassunto);

  for (const pezzo of gruppi.pezzi) {
    const testa = el(documentObj, 'div', 'talos-diff-chat__pezzo');
    /* A parole: chi legge vuole sapere a quale riga del file si trova. */
    const dove = pezzo.daRiga === null
      ? t('chat.diff.removedLines')
      : (pezzo.daRiga === pezzo.aRiga ? t('chat.diff.line', { n: pezzo.daRiga }) : t('chat.diff.lines', { da: pezzo.daRiga, a: pezzo.aRiga }));
    testa.append(el(documentObj, 'span', 'talos-diff-chat__righe', dove));
    dettaglio.append(testa);

    const corpo = el(documentObj, 'div', 'talos-diff');
    corpo.setAttribute('data-c', 'DiffView');
    for (const r of pezzo.righe) {
      const riga = el(documentObj, 'div');
      riga.className = `talos-diff__line talos-diff__line--${r.tipo}`;
      /* Il numero e il segno non si selezionano: copiando il diff si porta via il codice, non le colonne. */
      riga.append(el(documentObj, 'span', 'talos-diff-chat__num', r.numero === null ? '' : String(r.numero)));
      riga.append(el(documentObj, 'span', 'talos-diff-chat__segno', r.tipo === 'add' ? '+' : r.tipo === 'del' ? '−' : ' '));
      riga.append(documentObj.createTextNode(r.testo));
      corpo.append(riga);
    }
    dettaglio.append(corpo);
  }

  /* ⛔ Il taglio si dichiara coi numeri: un taglio silenzioso fa credere che il file sia cambiato meno. */
  if (gruppi.tagliato) {
    const resto = el(documentObj, 'div', 'talos-diff-chat__resto');
    // LINGUA-7: due numeri, due plurali — quanti punti (la frase intera cambia: «Un altro punto … è») e quante righe
    resto.textContent = tn('chat.diff.hiddenLocationsOne', 'chat.diff.hiddenLocationsMany', gruppi.pezziNascosti, {
      punti: gruppi.pezziNascosti, righe: tn('chat.diff.lineCountOne', 'chat.diff.lineCountMany', gruppi.righeNascoste),
      aggiunte: gruppi.aggiunte, rimozioni: gruppi.rimozioni,
    });
    dettaglio.append(resto);
  }

  blocco.append(dettaglio);
  return blocco;
}
