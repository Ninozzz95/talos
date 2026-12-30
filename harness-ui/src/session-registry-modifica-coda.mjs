// @ts-nocheck — come `session-registry-coda.mjs`, da cui riceve la forma delle voci e l'annuncio della coda
/*
 * Riga 316, N1d — MODIFICARE E RIORDINARE i messaggi in attesa.
 *   Chi apre una voce la trattiene: il giro non la legge (né fra i passi né alla fine), le altre passano. Il fermo sta solo in memoria, sulla
 *   voce (`item.modifica`), e scade da solo dopo 60 secondi se la finestra non lo rinnova: una finestra chiusa non blocca un messaggio.
 *   `revisione` dice a chi guarda se ciò che ha davanti è ancora la coda vera. Il segno dato da `apri` vale più della revisione: chi trattiene
 *   la voce la salva anche se intanto la coda è cambiata attorno. Un segno scaduto vale ancora finché la voce aspetta e nessun altro l'ha presa.
 */
import { randomUUID } from 'node:crypto';
import { bollaPerLaConsegna, FRASI_SOLO_IMMAGINE, TETTI_BOLLA } from './bolla-della-persona.mjs';
import { paginaBrowserValida } from './pagina-browser-ospite.mjs';

export const DURATA_DEL_FERMO_MS = 60_000;

/** Vero mentre una finestra tiene aperta questa voce: finché dura, il giro non la legge. */
export const eInModifica = (item) => Boolean(item?.modifica) && item.modifica.scade > Date.now();
/** Il posto della prima voce che si può consegnare, o -1. */
export const indiceDellaPrimaLibera = (voci) => voci.findIndex((item) => !eInModifica(item));
/** Riga 316: il posto del primo sì (permesso o piano) dato per questo giro, o -1. È l'unica voce che una coda in pausa lascia passare: i
 *  messaggi della persona non portano mai `giroVivo`. */
export const indiceDelSiDelGiro = (voci, giro) => (typeof giro === 'string' && giro !== '' ? voci.findIndex((item) => item?.giroVivo === giro) : -1);

/** La pagina del Browser riportata con la voce, come va sul disco: dati semplici, senza utente e password. `undefined` = la voce non la porta. */
export function paginaDaScrivere(item) {
  const pagina = item && typeof item === 'object' && item.autore === 'persona' && Object.hasOwn(item, 'paginaBrowser') ? paginaBrowserValida(item.paginaBrowser) : undefined;
  if (!pagina) return pagina;
  const url = new URL(pagina.url);
  if (!url.username && !url.password) return pagina;
  url.username = '';
  url.password = '';
  return { ...pagina, url: url.toString() };
}

/** Cresce a ogni cambio di ciò che si vede della coda. Dopo un riavvio riparte sopra l'ultima salvata e sopra l'orologio, così supera anche
 *  quelle date solo in memoria (un fermo non si scrive sul disco). */
export function revisioneDellaCoda(voce, visibile) {
  if (!voce) return 0;
  const vista = JSON.stringify(visibile);
  if (voce.codaVista !== vista) {
    voce.codaVista = vista;
    voce.codaRevisione = Math.max((Number.isSafeInteger(voce.codaRevisione) ? voce.codaRevisione : 0) + 1, Date.now());
  }
  return voce.codaRevisione;
}

/** Oltre il tetto della bolla la finestra ha solo l'inizio della frase: salvarla butterebbe il resto senza dirlo. */
const troppoLunga = (bolla) => (bolla?.testo.length ?? 0) >= TETTI_BOLLA.testo;

/** Il testo per il modello con la frase nuova della persona: ciò che segue la frase vecchia (elenco e contenuto degli allegati) resta
 *  com'è. `null` = non resterebbe niente da mandare. */
export function testoConLaFraseNuova({ testo, bolla, immagini }, frase, lingua = null) {
  let resto = '';
  if (bolla) {
    const detta = bolla.testo.trim();
    resto = detta ? testo.slice(testo.length - testo.trimStart().length + detta.length) : testo;
    if (FRASI_SOLO_IMMAGINE.includes(resto.trim())) resto = '';
  }
  if (frase.trim() === '' && resto.trim() === '') {
    if (!immagini.length) return null;
    return FRASI_SOLO_IMMAGINE.includes(testo.trim()) ? testo : FRASI_SOLO_IMMAGINE[lingua === 'it' ? 0 : 1];
  }
  return `${frase}${resto && !/^\s/u.test(resto) ? '\n\n' : ''}${resto}`;
}

export function creaModificaCoda(d) {
  const { sessioni, cartellaStore, rifiuto, rifiutoPerChiusura, eOrigineAsincrona, inFinestraDiChiusura, voceDiCoda, statoCodaDi, annunciaCoda } = d;

  const senzaSessione = () => rifiuto('NOT_FOUND', 'session-not-found', 'Session not found');
  const sparita = () => rifiuto('NOT_FOUND', 'queue-message-gone', 'This message is no longer in the queue');
  const nonTua = () => rifiuto('QUERY_INVALID', 'queue-message-not-yours', 'This item was not written by you: it cannot be edited or moved');
  const altrove = () => rifiuto('SESSION_NOT_READY', 'queue-message-edited-elsewhere', 'This message is already being edited in another window');
  const lunga = () => rifiuto('QUERY_INVALID', 'queue-message-too-long-to-edit', 'This message is too long to be edited here: remove it and write it again');
  const nonSalvata = () => rifiuto('SESSION_STORE_WRITE_FAILED', 'queue-change-not-saved-to-disk', 'The change to the queue could not be saved to disk: the message stays as it was. Try again.');
  /* la coda di adesso viaggia col rifiuto: la finestra si riallinea senza un'altra richiesta */
  const cambiata = (voce) => ({ ...rifiuto('SESSION_NOT_READY', 'queue-changed', 'The queue has changed in the meantime: check it and try again'), coda: statoCodaDi(voce) });

  const viva = (voce, item) => sessioni.get(voce.sessionId) === voce && voce.codaMessaggi.includes(item);

  function trattieni(voce, item, segno) {
    clearTimeout(item.modifica?.timer);
    const modifica = { segno, scade: Date.now() + DURATA_DEL_FERMO_MS };
    modifica.timer = setTimeout(() => {
      if (item.modifica !== modifica || modifica.salvando || !viva(voce, item)) return;
      modifica.scade = 0; // il timer e l'orologio possono non andare d'accordo di un soffio: da qui il fermo è finito e basta
      liberata(voce); // il segno resta: se la voce aspetta ancora, chi l'aveva aperta può riprenderla
    }, DURATA_DEL_FERMO_MS);
    modifica.timer.unref?.();
    item.modifica = modifica;
  }

  function lascia(item) {
    clearTimeout(item.modifica?.timer);
    delete item.modifica;
  }

  /** La voce è di nuovo di tutti: si dice, e se la sessione è ferma parte. */
  function liberata(voce) {
    voce.codaLiberata = true;
    annunciaCoda(voce, { persisti: false });
    ripartiDallaCoda(voce);
    void d.sveglia(voce); // N1e: finché una finestra la cambiava non scioglieva la domanda aperta; adesso sì
  }

  /** Una voce liberata a sessione ferma parte da sola. A giro vivo la legge il giro; se finisce prima di guardarla, si riprova da qui
   *  (`dopoIlGiro`). Mai dopo uno Stop o allo spegnimento. In pausa parte solo un sì del giro che sta per nascere, mai un messaggio. */
  function ripartiDallaCoda(voce) {
    if (!voce.codaLiberata) return;
    const indice = voce.codaInPausa ? indiceDelSiDelGiro(voce.codaMessaggi, voce.conclusa ? voce.idGiroRiservato : voce.idDelGiro) : indiceDellaPrimaLibera(voce.codaMessaggi);
    const prima = voceDiCoda(voce.codaMessaggi[indice]);
    if (d.chiuso() || sessioni.get(voce.sessionId) !== voce || !prima.testo || voce.interrotta) { voce.codaLiberata = false; return; }
    if (!voce.conclusa || inFinestraDiChiusura(voce)) return; // ci ripensa `dopoIlGiro`
    voce.codaLiberata = false;
    if (eOrigineAsincrona(prima.origine)) { d.programmaRisveglioDaFiglie(voce); return; }
    if (!prima.id || voce.controller?.signal.aborted) return;
    void d.inviaDallaCoda(voce.sessionId, prima.id).then((esito) => {
      if (!esito || !('erroreAvvio' in esito) || !voce.conclusa || voce.codaMessaggi.length === 0) return;
      voce.codaInPausa = true; // non è partita: resta a vista in pausa, e la manda la persona
      annunciaCoda(voce);
    });
  }

  /** Dopo l'assestamento di un giro, quando la strada di sempre (una correzione già presa) ha avuto la precedenza. Un giro finito male non fa
   *  partire niente da sé: la voce aspetta la persona, come quelle che nessuno ha toccato. */
  function dopoIlGiro(voce) {
    if (voce.ultimoTerminale !== 'RunFinished') voce.codaLiberata = false;
    if (voce.codaLiberata) setImmediate(() => ripartiDallaCoda(voce));
  }

  async function scritta(voce) {
    if (annunciaCoda(voce) === false) return false;
    return cartellaStore ? (await voce.scritturaCodaFiglie) !== false : true;
  }

  async function salva(voce, item, frase) {
    const { testo, bolla, immagini } = voceDiCoda(item);
    if (troppoLunga(bolla)) return lunga();
    const nuovo = typeof frase === 'string' ? testoConLaFraseNuova({ testo, bolla, immagini }, frase, voce.linguaDelMessaggio) : null;
    if (nuovo === null) return rifiuto('QUERY_INVALID', 'queue-message-empty', 'The queued message cannot be empty');
    const bollaPrima = item.bolla;
    const bollaNuova = bolla ? bollaPerLaConsegna({ ...bolla, testo: frase }, nuovo) : null;
    const { modifica } = item;
    /* finché il disco non risponde la voce resta trattenuta: il giro non legge un testo che potrebbe tornare indietro */
    modifica.salvando = true;
    modifica.scade = Infinity;
    item.testo = nuovo;
    if (bollaNuova) item.bolla = bollaNuova; else delete item.bolla;
    const atterrata = await scritta(voce);
    if (!voce.codaMessaggi.includes(item)) return sparita();
    if (!atterrata) {
      item.testo = testo;
      if (bollaPrima === undefined) delete item.bolla; else item.bolla = bollaPrima;
      trattieni(voce, item, modifica.segno); // la persona ha ancora il suo testo nella casella: può riprovare
      annunciaCoda(voce, { persisti: false });
      return nonSalvata();
    }
    lascia(item);
    liberata(voce);
    return { ok: true, coda: statoCodaDi(voce) };
  }

  /**
   * @param {{id:string, revisione:number, azione:'apri'|'rinnova'|'annulla'|'salva', testo?:string, segno?:string|null}} richiesta
   * @returns {Promise<{ok:true, coda:object, segno?:string}|{erroreAvvio:string, code:string, reason:string, coda?:object}>}
   */
  async function modificaCoda(sessionId, { id, revisione, azione, testo = undefined, segno = null } = {}) {
    const voce = sessioni.get(sessionId);
    if (!voce) return senzaSessione();
    if (d.chiuso()) return rifiutoPerChiusura();
    const item = voce.codaMessaggi.find((altra) => voceDiCoda(altra).id === id);
    if (!item) return sparita();
    const { origine, bolla } = voceDiCoda(item);
    if (origine !== null) return nonTua();
    if (item.modifica?.salvando) return cambiata(voce);
    const mia = typeof segno === 'string' && item.modifica?.segno === segno;
    if (!mia && eInModifica(item)) return altrove();
    if (azione === 'annulla') {
      if (mia) { lascia(item); liberata(voce); }
      return { ok: true, coda: statoCodaDi(voce) };
    }
    if (!mia && revisione !== statoCodaDi(voce).revisione) return cambiata(voce);
    if (azione === 'apri' && troppoLunga(bolla)) return lunga();
    const mioSegno = mia ? segno : randomUUID();
    trattieni(voce, item, mioSegno);
    if (azione === 'salva') return salva(voce, item, testo);
    annunciaCoda(voce, { persisti: false });
    return { ok: true, coda: statoCodaDi(voce), ...(azione === 'apri' || !mia ? { segno: mioSegno } : {}) };
  }

  /**
   * L'ordine nuovo dei messaggi della persona: tutti, una volta sola ciascuno (Codex, `state/src/runtime/queued_items.rs`). Risultati di
   * agenti, workflow e comandi restano al loro posto.
   */
  async function riordinaCoda(sessionId, { revisione, ids } = {}) {
    const voce = sessioni.get(sessionId);
    if (!voce) return senzaSessione();
    if (d.chiuso()) return rifiutoPerChiusura();
    if (revisione !== statoCodaDi(voce).revisione) return cambiata(voce);
    const prima = [...voce.codaMessaggi];
    const perId = new Map(prima.map((item) => [voceDiCoda(item).id, item]));
    const daOrdinare = (item) => { const { id, origine } = voceDiCoda(item); return id !== null && origine === null; };
    for (const id of ids) {
      if (!perId.has(id)) return sparita();
      if (!daOrdinare(perId.get(id))) return nonTua();
    }
    if (new Set(ids).size !== ids.length || ids.length !== prima.filter(daOrdinare).length) {
      return rifiuto('QUERY_INVALID', 'queue-order-incomplete', 'The new order must contain each of your waiting messages exactly once');
    }
    const ordinate = ids.map((id) => perId.get(id));
    voce.codaMessaggi.splice(0, prima.length, ...prima.map((item) => (daOrdinare(item) ? ordinate.shift() : item)));
    if (await scritta(voce)) return { ok: true, coda: statoCodaDi(voce) };
    const adesso = [...voce.codaMessaggi]; // nell'attesa del disco una voce può essere stata letta, o una nuova arrivata
    voce.codaMessaggi.splice(0, adesso.length, ...prima.filter((item) => adesso.includes(item)), ...adesso.filter((item) => !prima.includes(item)));
    annunciaCoda(voce, { persisti: false });
    return nonSalvata();
  }

  return { modificaCoda, riordinaCoda, dopoIlGiro, ripartiDallaCoda };
}
