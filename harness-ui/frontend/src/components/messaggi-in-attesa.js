/*
 * I MESSAGGI IN ATTESA in fondo alla chat (riga 316, owner 24/12/2026, bozzetto
 * `bozzetto-messaggi-durante-il-lavoro-2026-12-24.html`). Ciò che si scrive mentre TALOS lavora si accoda subito, senza domande, e
 * resta a vista sotto la conversazione, nell'ordine in cui verrà letto, finché TALOS non lo legge.
 *
 * La coda la dice sempre il server (`talos.coda`); qui c'è solo il disegno, riga per riga e per `codaId`: una riga già a vista è lo
 * stesso nodo anche dopo un ridisegno, così il fuoco della tastiera non si perde. Il gruppo sta DOPO `#conversation`, mai dentro:
 * l'ultimo figlio della conversazione resta l'ultimo turno, ed è quello che guarda chi scorre e chi aggiunge.
 *
 * Il monolite passa le porte (`onInvia`, `onTogli`, `annuncia`, `modifica`): qui non si conosce nessun indirizzo del server. Modificare e
 * spostare stanno in `messaggi-in-attesa-modifica.js`.
 */
import { t } from './lingua.js';
import { descriviVoceDiCoda } from './coda-messaggi.js';
import { eRispostaTardiva, notaDellAttesa } from './carte-aperte-durante-il-lavoro.js';
import { creaModificaAttesa, el, icona } from './messaggi-in-attesa-modifica.js';
import { leggeAllaFine, quandoCambiaMomento } from './messaggi-durante-il-lavoro.js';
import { oraMessaggio } from './conversazione.js';
import { colonnaConversazione } from '../bridge/conversazione-dom.js';

const IN_ATTESA = 'in-attesa';
const MASSIMO_LETTE = 200; // quante consegne si ricordano: basta a coprire ogni risposta ancora in volo

/* ------------------------------------------------------------- il modello */

/** Gli invii che aspettano il LORO giro (`RunStarted`): le voci della coda no, quelle le legge il giro in corso. */
export function inviiSenzaCoda(invii) {
  return (invii ?? []).filter((x) => !x?.viaCoda);
}

/** La voce della coda che il server ha appena consegnato: per id; senza id (server vecchio) per testo, poi la più vecchia. */
export function indiceConsegnata(voci, { codaId = null, testo = null } = {}) {
  if (codaId) return voci.findIndex((v) => v.id === codaId);
  const perTesto = voci.findIndex((v) => v.testo === testo);
  return perTesto >= 0 ? perTesto : (voci.length ? 0 : -1);
}

/** Porta nell'elenco degli invii le voci della coda, nell'ordine del server. L'elenco resta LO STESSO array: chi lo tiene lo confronta. */
export function allineaInvii(invii, voci, nodoDi = () => null) {
  const altri = inviiSenzaCoda(invii);
  const inCoda = voci.map((v) => ({ id: v.id, nodo: nodoDi(v), consegna: v.testo, stato: IN_ATTESA, viaCoda: true }));
  invii.splice(0, invii.length, ...altri, ...inCoda);
  return invii;
}

/** Le voci che aspettano ancora, dalla prima che verrà letta. */
export const vociInAttesa = (invii) => (invii ?? []).filter((x) => (x.stato ?? IN_ATTESA) === IN_ATTESA);

/** Le parole della testata: quanti sono e quando partono. Se una carta aperta li trattiene (`carta`), la nota dice prima di rispondere. */
export function testataAttesa(quanti, inPausa, carta = null) {
  if (quanti === 0) return null;
  if (inPausa) return { titolo: t('attesa.header.paused'), nota: t(quanti === 1 ? 'attesa.header.pausedNoteOne' : 'attesa.header.pausedNoteMany') };
  const quando = leggeAllaFine() ? 'waitingEndNote' : 'waitingNote';
  return quanti === 1
    ? { titolo: t('attesa.header.waitingOne'), nota: notaDellAttesa(carta) ?? t(`attesa.header.${quando}One`) }
    : { titolo: t('attesa.header.waitingMany', { n: quanti }), nota: notaDellAttesa(carta) ?? t(`attesa.header.${quando}Many`) };
}

/* ------------------------------------------------------------- il disegno */

/** Un turno di TALOS con la sola testata: l'ha aperto l'attesa e nessuno ci ha scritto. */
function turnoVuoto(turno) {
  return turno?.dataset?.turno === 'talos' && !turno.querySelector(':scope > .talos-message > :not(.talos-message__head)');
}

/**
 * Le voci già consegnate: la risposta di una rotta, arrivata in ritardo, non le fa tornare. La coda annunciata dal flusso sì: arriva in
 * fila con le consegne, quindi una voce letta che è ancora lì è tornata davvero in attesa (il server è ripartito prima di salvare la
 * consegna), e il suo «Letto» non è più vero.
 * @param {()=>Iterable<HTMLElement>} righeLetto le righe «Letto» della conversazione
 */
function creaLette(righeLetto) {
  const ids = new Set();
  return {
    has: (id) => ids.has(id),
    add(id) {
      ids.add(id);
      if (ids.size > MASSIMO_LETTE) ids.delete(ids.values().next().value); // la più vecchia
    },
    /** Dimentica le voci che sono ancora in coda e toglie il loro «Letto». Dice se ce n'era almeno una. */
    tornate(voci) {
      const tornate = voci.map((v) => v.id).filter((id) => ids.delete(id));
      for (const riga of tornate.length ? [...righeLetto()] : []) if (tornate.includes(riga.dataset.codaId)) riga.remove();
      return tornate.length > 0;
    },
  };
}

/**
 * @param {object} opzioni
 * @param {Document} [opzioni.documento]
 * @param {()=>Element|null} [opzioni.colonna] la conversazione: il gruppo si mette subito dopo
 * @param {()=>Array} [opzioni.invii] `inviiInAttesa` della sessione a schermo
 * @param {(voce:object)=>unknown} opzioni.onInvia «Invia ora»
 * @param {(voce:object)=>unknown} opzioni.onTogli «Togli»
 * @param {(testo:string)=>void} [opzioni.annuncia] la regione viva dell'app
 * @param {()=>void} [opzioni.fuocoDiRiserva] dove va il fuoco quando il gruppo sparisce
 * @param {object|null} [opzioni.modifica] le porte di «Modifica» e dello spostamento (`creaModificaAttesa`); senza, non si vedono
 * @param {()=>void} [opzioni.alCambioMomento] la persona ha cambiato quando TALOS legge: le parole fuori dal gruppo (il segnaposto)
 */
export function creaMessaggiInAttesa({ documento = globalThis.document, colonna = () => colonnaConversazione(documento), invii = () => [], onInvia, onTogli, annuncia = () => {}, fuocoDiRiserva = () => {}, modifica = null, alCambioMomento = () => {}, timer } = {}) {
  let sezione = null;
  let testa = null;
  let elenco = null;
  let aSchermo = null; // { quanti, inPausa, carta }: ciò che dice la testata, per riscriverla se cambia la scelta
  quandoCambiaMomento(() => { if (aSchermo) scriviTestata(); alCambioMomento(); });
  const righe = new Map(); // chiave della voce → { nodo, voce, … }
  const occupate = new Set(); // le voci con una richiesta in volo: un secondo clic non ne manda un'altra
  const lette = creaLette(() => colonna()?.querySelectorAll('.talos-letto') ?? []);
  const inPartenza = new Set(); // «Invia ora» a giro fermo: la bolla c'è già, la riga non la ripete
  let ultimaLetta = null; // { nodo, quante }: la fila di messaggi letti insieme
  const ritocco = creaModificaAttesa({ documento, righe, porte: modifica, annuncia, fuocoDiRiserva, timer });

  const chiaveDi = (voce, indice) => voce.id ?? `senza-id:${indice}:${voce.testo}`;
  const nodoDi = (voce) => [...righe.values()].find((r) => r.voce === voce)?.nodo ?? null;

  function azione(riga, tipo, porta) {
    const { voce } = riga;
    const chiave = `${voce.id ?? voce.testo}`;
    if (occupate.has(chiave)) return;
    occupate.add(chiave);
    riga.ultimaAzione = tipo;
    Promise.resolve().then(() => porta?.(riga.voce)).catch(() => {}).finally(() => occupate.delete(chiave));
  }

  function creaRiga(voce) {
    const nodo = el(documento, 'li', 'talos-attesa__riga');
    if (voce.id) nodo.dataset.id = voce.id;
    const azioni = el(documento, 'div', 'talos-attesa__azioni');
    const togli = el(documento, 'button', 'talos-attesa__icona talos-attesa__togli');
    togli.type = 'button';
    togli.dataset.attesaAzione = 'togli';
    togli.append(icona(documento, 'trash'));
    const invia = el(documento, 'button', 'talos-attesa__ora');
    invia.type = 'button';
    invia.dataset.attesaAzione = 'invia';
    const etichettaInvia = el(documento, 'span');
    invia.append(icona(documento, 'arrow-up'), etichettaInvia);
    const bolla = el(documento, 'div', 'talos-attesa__bolla');
    const testo = el(documento, 'span', 'talos-attesa__testo');
    const allegati = el(documento, 'span', 'talos-attesa__allegati');
    bolla.append(testo, allegati);
    nodo.append(azioni, bolla);
    const riga = { nodo, voce, azioni, bolla, togli, invia, etichettaInvia, testo, allegati };
    azioni.append(...ritocco.pulsanti(riga), togli, invia);
    togli.addEventListener('click', () => azione(riga, 'togli', onTogli));
    invia.addEventListener('click', () => azione(riga, 'invia', onInvia));
    return riga;
  }

  function scriviRiga(riga, voce, { sessioneId, ultima }) {
    riga.voce = voce;
    const parole = descriviVoceDiCoda(voce, { sessioneId });
    if (riga.testo.textContent !== parole.testo) riga.testo.textContent = parole.testo;
    riga.testo.hidden = parole.testo === '';
    const conta = parole.immagini > 0 ? [t(parole.immagini === 1 ? 'attesa.images.one' : 'attesa.images.many', { n: parole.immagini })] : [];
    riga.allegati.textContent = [...parole.allegati, ...conta].join(' · ');
    riga.allegati.hidden = riga.allegati.textContent === '';
    riga.togli.title = t('attesa.action.remove');
    riga.togli.setAttribute('aria-label', t('attesa.action.remove'));
    riga.etichettaInvia.textContent = t('attesa.action.sendNow');
    /* Senza id (server vecchio) la rotta toglie solo l'ultima voce, e «Invia ora» non ha chi mandare. La risposta a una carta non si toglie. */
    riga.togli.hidden = eRispostaTardiva(voce) || (!voce.id && !ultima);
    riga.invia.hidden = !voce.id;
    ritocco.scrivi(riga, voce);
  }

  function assicuraSezione() {
    const conversazione = colonna();
    if (!conversazione) return false;
    if (!sezione) {
      sezione = el(documento, 'section', 'talos-attesa');
      sezione.dataset.c = 'WaitingMessages';
      testa = el(documento, 'p', 'talos-attesa__testa');
      elenco = el(documento, 'ul', 'talos-attesa__elenco');
      elenco.setAttribute('role', 'list'); // senza pallini alcuni lettori di schermo smettono di dirla lista
      sezione.append(testa, elenco);
    }
    if (conversazione.nextElementSibling !== sezione) conversazione.after(sezione);
    return true;
  }

  /** Il fuoco stava su una riga che se ne va: passa alla stessa azione della riga che ne prende il posto, o al compositore. */
  function rimettiFuoco(posto, tipo) {
    const vive = [...righe.values()];
    const riga = vive[Math.min(posto, vive.length - 1)];
    ritocco.metteFuoco(riga?.[tipo], tipo === 'su' || tipo === 'giu' ? riga?.modifica : null);
  }

  function scriviTestata() {
    const parole = testataAttesa(aSchermo.quanti, aSchermo.inPausa, aSchermo.carta);
    testa.replaceChildren(el(documento, 'b', null, parole.titolo), el(documento, 'span', null, parole.nota));
  }

  /**
   * @param {{voci:Array, inPausa:boolean, revisione?:number|null, aspettaLaCarta?:string|null}} stato già passato da `normalizzaStatoCoda`
   */
  function disegna({ voci = [], inPausa = false, revisione = null, aspettaLaCarta = null } = {}, { sessioneId = null } = {}) {
    for (const id of [...inPartenza]) if (!voci.some((v) => v.id === id)) inPartenza.delete(id); // il server l'ha già tolta
    const aVista = voci.filter((v) => !v.id || !(inPartenza.has(v.id) || lette.has(v.id)));
    ritocco.stato({ sessioneId, revisione, aVista, nascoste: [...inPartenza] });
    const parole = testataAttesa(aVista.length, inPausa);
    if (!parole && !sezione) { allineaInvii(invii(), []); return; }
    if (!assicuraSezione()) return;
    const attivo = documento.activeElement ?? null;
    const primaDelRidisegno = [...righe.values()];
    const posto = primaDelRidisegno.findIndex((r) => attivo && r.nodo.contains(attivo));
    const cursore = posto >= 0 ? [attivo.selectionStart, attivo.selectionEnd] : [];

    const chiavi = new Map(aVista.map((voce, indice) => [chiaveDi(voce, indice), voce]));
    for (const [chiave, riga] of [...righe]) if (!chiavi.has(chiave)) { riga.nodo.remove(); righe.delete(chiave); }
    const ordinate = [...chiavi].map(([chiave, voce], indice) => {
      const riga = righe.get(chiave) ?? creaRiga(voce);
      scriviRiga(riga, voce, { sessioneId, ultima: indice === chiavi.size - 1 });
      return [chiave, riga];
    });
    righe.clear();
    ordinate.forEach(([chiave, riga], indice) => {
      righe.set(chiave, riga);
      if (elenco.children[indice] !== riga.nodo) elenco.insertBefore(riga.nodo, elenco.children[indice] ?? null);
    });
    allineaInvii(invii(), aVista, nodoDi);

    sezione.hidden = !parole;
    aSchermo = parole && { quanti: aVista.length, inPausa, carta: aspettaLaCarta };
    if (parole) {
      scriviTestata();
      elenco.setAttribute('aria-label', t('attesa.list.label'));
      if (inPausa) sezione.dataset.pausa = ''; else delete sezione.dataset.pausa;
    }
    if (posto >= 0) {
      const riga = primaDelRidisegno[posto];
      if (![...righe.values()].includes(riga)) rimettiFuoco(posto, attivo.dataset?.attesaAzione);
      else if (attivo.hidden) ritocco.metteFuoco(riga.modifica, riga.togli); // le frecce spariscono quando resta una voce sola
      else if (documento.activeElement !== attivo) { // spostare un nodo gli toglie il fuoco, e a un campo il cursore
        attivo.focus();
        if (Number.isInteger(cursore[0])) attivo.setSelectionRange?.(...cursore);
      }
    }
    ritocco.disegnato();
  }

  /**
   * TALOS ha letto un messaggio della persona: `nodo` è il suo turno, appena aggiunto in fondo. Se subito prima c'è un altro messaggio
   * letto, è la stessa fila: una testata sola, e una sola riga «Letto», sull'ultimo. In mezzo può restare il turno di TALOS aperto
   * dall'attesa e mai riempito: se ne va, non è una risposta.
   * ⛔ Senza un'ora vera (una rigiocata il cui evento non la porta) la riga non si scrive: mai un'ora inventata.
   */
  function segnaLetto(nodo, { evento = {}, dalVivo = true } = {}) {
    if (!nodo) return;
    let prima = nodo.previousElementSibling ?? null;
    if (ultimaLetta && turnoVuoto(prima) && prima.previousElementSibling === ultimaLetta.nodo) { prima.remove(); prima = ultimaLetta.nodo; }
    const seguito = Boolean(ultimaLetta && ultimaLetta.nodo === prima);
    const quante = seguito ? ultimaLetta.quante + 1 : 1;
    const ora = dalVivo ? oraMessaggio() : (Number.isFinite(evento.timestamp) ? oraMessaggio(new Date(evento.timestamp)) : '');
    if (seguito) {
      ultimaLetta.nodo.querySelector('.talos-letto')?.remove();
      nodo.classList.add('talos-letto-seguito');
    }
    ultimaLetta = { nodo, quante };
    if (dalVivo) nodo.classList.add('talos-letto-ora');
    if (ora) {
      const riga = el(documento, 'span', 'talos-letto');
      if (evento.codaId) riga.dataset.codaId = evento.codaId; // per toglierla se la voce torna in coda
      riga.append(icona(documento, 'check'), el(documento, 'span', null, t('attesa.read.at', { ora })));
      const corpo = nodo.querySelector('.talos-message__body');
      if (corpo) corpo.after(riga); else nodo.append(riga);
    }
    if (dalVivo) annuncia(quante === 1 ? t('attesa.announce.readOne') : t('attesa.announce.readMany', { n: quante }));
  }

  return {
    disegna,
    segnaLetto,
    /** La voce consegnata esce subito dalle voci, senza aspettare l'annuncio che segue. Ritorna le voci che restano. */
    consegna(voci, evento) {
      if (evento?.codaId) lette.add(evento.codaId);
      if (eRispostaTardiva(evento) && !evento.codaId) return voci; // senza id non deve portarsene via un'altra
      const indice = indiceConsegnata(voci, evento ?? {});
      return indice < 0 ? voci : voci.filter((_, i) => i !== indice);
    },
    /** La coda annunciata dal flusso degli eventi. ⛔ Mai con la risposta di una rotta: può essere partita prima della consegna. */
    ancoraInCoda(voci) { if (lette.tornate(voci)) ultimaLetta = null; },
    /** «Invia ora» a giro fermo: la bolla è già in chat; se l'invio non parte la riga torna. */
    parte(id, sta = true) { if (sta) inPartenza.add(id); else inPartenza.delete(id); },
    mostra() { if (sezione && !sezione.hidden) sezione.scrollIntoView?.({ block: 'nearest' }); },
    /** Il prossimo che TALOS leggerà, e tutti quelli che aspettano (contratto per Evolution). */
    primaInAttesa: () => vociInAttesa(invii())[0] ?? null,
    nodiInAttesa: () => vociInAttesa(invii()).map((x) => x.nodo).filter(Boolean),
  };
}
