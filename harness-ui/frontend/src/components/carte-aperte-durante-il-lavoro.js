/*
 * UNA CARTA APERTA MENTRE TALOS VA AVANTI (riga 316, lotto N1e, owner 24/12/2026). Chi scrive un messaggio con una domanda a schermo non
 * ferma più TALOS: il messaggio viene letto, la domanda resta al suo posto e si può ancora rispondere. Dal lotto E6b vale anche per un permesso,
 * che da quel momento ha solo il sì per una volta e il no.
 *
 * Il server lo dice in due modi, e qui si leggono tutti e due:
 *   · `QueuedMessageDelivered.carteAperte: [{ requestId, tipo }]`: le carte rimaste aperte dopo la lettura;
 *   · `talos.coda.aspettaLaCarta`: un messaggio è pronto, ma una carta lo trattiene (uso del computer, MCP, abbonamento).
 * Un server che non li manda lascia tutto com'era.
 *
 * Il segno sta sulla carta stessa (`data-resta-aperta`), non in un elenco a parte: un cambio di chat butta le carte e il segno se ne va con
 * loro, una ricarica rilegge la storia e lo rimette.
 */
import { bloccoDegliArgomenti } from './carta-dal-testo.js';
import { t } from './lingua.js';
import { testoDelCampo } from './testo-server.js';

/* ------------------------------------------------- la risposta in ritardo */

/** Le origini di una risposta in ritardo, con le parole della sua voce quando la coda è in pausa. */
const RISPOSTE_TARDIVE = Object.freeze({
  'risposta-domanda': 'attesa.queue.questionAnswer',
  'risposta-permesso': 'attesa.queue.permissionAnswer',
  'risposta-piano': 'attesa.queue.planChoice',
});

/** La risposta a una domanda, a un permesso o a un piano che TALOS non aspettava più: il testo è scritto PER IL MODELLO, la scelta si legge nella carta chiusa. */
export const eRispostaTardiva = (x) => typeof x?.origine === 'string' && Object.hasOwn(RISPOSTE_TARDIVE, x.origine);

/** Ciò che si legge di una risposta ferma in una coda in pausa: di che cosa è la risposta, mai il testo scritto per il modello. */
export const etichettaDellaRisposta = (voce) => t(RISPOSTE_TARDIVE[voce.origine]);

/* ------------------------------------------------------ la carta e la nota */

/** Le parole sotto la carta, per tipo. Un tipo che non è qui non si tocca. */
const NOTA_DELLA_CARTA = Object.freeze({ domanda: 'attesa.card.readNote', permesso: 'attesa.card.permissionNote', piano: 'attesa.card.planNote' });

const restaAperta = (carta) => carta?.dataset?.restaAperta !== undefined;
const carteDi = (carte) => [...(carte?.values?.() ?? [])];

/**
 * TALOS ha letto un messaggio e queste carte sono rimaste aperte: ognuna prende la sua nota, una volta sola.
 * @param {Array<{requestId:string, tipo:string}>|undefined} carteAperte
 * @param {Map<string, HTMLElement>} domande le domande a schermo, per `requestId`
 * @param {Map<string, HTMLElement>} [permessi] le carte dei permessi a schermo, per `requestId`
 * @param {Map<string, HTMLElement>} [piani] i piani da scegliere (`pianiDaScegliere`): tengono tutte e quattro le scelte
 * @returns {boolean} se è cambiato qualcosa
 */
export function segnaCarteAperte(carteAperte, domande, permessi, piani) {
  let cambiato = false;
  for (const { requestId, tipo } of (Array.isArray(carteAperte) ? carteAperte : []).filter(Boolean)) {
    const carta = (tipo === 'permesso' ? permessi : tipo === 'piano' ? piani : domande)?.get(requestId);
    if (!carta || restaAperta(carta) || !Object.hasOwn(NOTA_DELLA_CARTA, tipo)) continue;
    if (tipo === 'permesso' && !carta._scelte) continue; // una carta che non dice quali sono le sue scelte non si può ridurre: resta com'è
    carta.dataset.restaAperta = tipo;
    cambiato = true;
    if (tipo === 'permesso' && !lasciaSoloUnaVolta(carta, carta._scelte)) continue; // la nota promette un sì per una volta, e questa carta non ce l'ha
    const nota = carta.ownerDocument.createElement('p');
    nota.className = 'talos-question-card__nota';
    nota.textContent = t(NOTA_DELLA_CARTA[tipo]);
    const altra = notaAltroLavoro(carta);
    if (altra) altra.before(nota); else carta.append(nota); // «i file possono essere cambiati» resta l'ultima
  }
  return cambiato;
}

/** La carta si chiude: le note se ne vanno con la domanda. */
export function scordaCarta(carta) {
  if (restaAperta(carta)) delete carta.dataset.restaAperta;
  for (const nota of carta?.querySelectorAll?.('.talos-question-card__nota') ?? []) nota.remove();
}

/* ----------------------------- il permesso, e intanto TALOS ha lavorato */

/** La seconda nota. È lei a dire se la persona sa che i file possono essere cambiati: niente altro lo ricorda. */
const notaAltroLavoro = (carta) => carta?.querySelector?.('.talos-question-card__nota--altro') ?? null;

/** Mette la seconda nota su una carta ancora aperta, una volta sola; `annuncia` manca quando si rilegge la storia. */
function mettiAltroLavoro(carta, annuncia) {
  if (!carta?._scelte || notaAltroLavoro(carta) || carta.querySelector('.talos-approval__esito')) return;
  const nota = carta.ownerDocument.createElement('p');
  nota.className = 'talos-question-card__nota talos-question-card__nota--altro';
  nota.textContent = t('attesa.card.otherWorkNote');
  carta.append(nota);
  annuncia?.(nota.textContent);
}

/**
 * La seconda richiesta (S5): TALOS rifà una domanda di prima e dice perché, una volta sola e sopra le altre note. È solo una frase: non
 * porta il segno di `notaAltroLavoro`, quindi non fa dire «vista» al sì, e le scelte restano tutte.
 */
function mettiDiNuovo(carta, annuncia) {
  if (!carta || carta.querySelector('.talos-question-card__nota--di-nuovo') || carta.querySelector('.talos-approval__esito')) return;
  const nota = carta.ownerDocument.createElement('p');
  nota.className = 'talos-question-card__nota talos-question-card__nota--di-nuovo';
  nota.textContent = t('attesa.card.askedAgainNote');
  const prima = carta.querySelector('.talos-question-card__nota');
  if (prima) prima.before(nota); else carta.append(nota);
  annuncia?.(nota.textContent);
}

/**
 * `talos.permesso-aperto`: dopo questa richiesta TALOS ha fatto altro (`altroLavoro`), o la richiesta è rifatta (`richiestoDiNuovo`). Una
 * carta che non c'è, o già chiusa, non prende niente.
 * @param {{requestId?:string, altroLavoro?:boolean, richiestoDiNuovo?:boolean}|undefined} valore
 * @param {Map<string, HTMLElement>} permessi le carte dei permessi a schermo, per `requestId`
 * @param {(testo:string) => void} [annuncia] la regione viva; niente mentre si rilegge la storia
 */
export function segnaAltroLavoro(valore, permessi, annuncia) {
  if (valore?.richiestoDiNuovo === true) mettiDiNuovo(permessi?.get(valore.requestId), annuncia);
  if (valore?.altroLavoro === true) mettiAltroLavoro(permessi?.get(valore.requestId), annuncia);
}

const siConLaNota = new WeakSet(); // le carte il cui ultimo invio diceva già «ho visto la nota»

/**
 * Il server ha rifiutato il sì perché intanto i file possono essere cambiati: la nota lo dice, e il clic dopo la conferma.
 * @returns {boolean} se la nota basta; un rifiuto uguale a un sì che la nota l'aveva già vista si dice con l'avviso di sempre
 */
export function mondoCambiato(carta, errore, annuncia) {
  if (![errore?.problem?.reason, errore?.reason, errore?.code].includes('APPROVAL_WORLD_CHANGED')) return false;
  mettiAltroLavoro(carta, annuncia);
  return notaAltroLavoro(carta) !== null && !siConLaNota.has(carta);
}

/** I piani a schermo che si possono ancora scegliere, per `requestId`: un piano scelto, chiuso o sostituito non c'è più. */
export const pianiDaScegliere = (documento) => new Map(
  [...documento.querySelectorAll('#conversation [data-c="PlanArtifact"][data-approvabile]')].map((carta) => [carta.dataset.requestId, carta]),
);

/** TALOS è fermo finché la persona non risponde: almeno una carta (domanda, permesso o piano) che nessun messaggio ha superato. */
export const aspettaUnaDomanda = (carte) => carteDi(carte).some((carta) => !restaAperta(carta));

/** TALOS è andato avanti e una carta è ancora lì, in una qualunque delle mappe. */
export const restaUnaCartaAperta = (...mappe) => mappe.some((carte) => carteDi(carte).some(restaAperta));

/* ---------------------------------------------- il permesso in ritardo */

/**
 * Un permesso superato vale una volta, solo per quell'azione: restano il sì per una volta e il no. Le scelte più larghe si tolgono, i campi
 * tornano a quello che TALOS aveva chiesto e non si toccano più. Chi monta la carta dice quali sono (`_scelte`):
 *   · `larghe`: i pulsanti che dicono altro («per questa sessione», «⋯», «Modifica»); · `si`, `nega`: i due che restano;
 *   · `campo`, `domanda`: il testo modificabile e com'era; · `nota`: la nota del piede, se quella di prima parlava delle scelte tolte;
 *   · `siLargo`: il sì di questa carta valeva per più azioni o per la sessione, e da qui vale una volta: lo dicono il pulsante e il piede;
 *   · `azione`, `gruppo`: ciò che si chiede. Di più chiamate TALOS ha rimandato solo quella che ha aperto la carta (`azione.toolCallId`): la
 *     carta diventa la sua. Se nell'elenco non c'è, non si sa a che cosa si direbbe di sì: resta il no.
 * @returns {boolean} se la carta ha ancora un sì
 */
function lasciaSoloUnaVolta(carta, { larghe = [], si, nega, campo = null, domanda = '', nota = null, siLargo = false, azione = null, gruppo = null }) {
  const chiamata = gruppo?.chiamate.find((c) => c.toolCallId === azione?.toolCallId);
  const senzaSiSingolo = Boolean(gruppo) && !chiamata;
  const tolti = [...larghe, senzaSiSingolo ? si : null, chiamata ? carta.querySelector('.talos-approval__mostra-tutto') : null].filter(Boolean);
  const colFuoco = tolti.includes(carta.ownerDocument.activeElement);
  for (const pulsante of tolti) { pulsante._chiudiMenu?.(); pulsante.remove(); }
  if (colFuoco) nega.focus();
  if (chiamata) lasciaSolaLaChiamata(carta, chiamata, nega);
  if (siLargo) si.textContent = t('chat.approval.allowOnce');
  diSoloDiQuestaRichiesta(carta, azione);
  if (campo) {
    campo.value = domanda;
    campo.readOnly = true;
    if (!nega.disabled) si.disabled = !domanda.trim(); // col no spento una risposta è già partita: i pulsanti li riaccende lei, se torna indietro
  }
  if (carta.querySelector('[data-remoto-scelta]')) { // la scelta del ponte, sulla carta che accende il telefono: quella con cui la carta è nata
    carta.querySelector('[data-remoto-scelta="n0"]')?.click();
    for (const scelta of carta.querySelectorAll('[data-remoto-scelta], [data-remoto-url]')) scelta.disabled = true;
  }
  const piede = carta.querySelector('.talos-approval__foot-note');
  const testoDelPiede = senzaSiSingolo ? '' : nota; // «per tutta la sessione» accanto al solo no non dice più niente
  if (piede && testoDelPiede !== null) piede.textContent = testoDelPiede;
  return !senzaSiSingolo;
}

/** Da più chiamate a una: via il conto e l'elenco, restano le righe di quella sola, com'è una carta che chiede una cosa sola. */
function lasciaSolaLaChiamata(carta, chiamata, nega) {
  const elenco = carta.querySelector('.talos-approval__gruppo');
  const righe = bloccoDegliArgomenti(carta.ownerDocument, { argomenti: chiamata.argomenti }, { tutti: true, etichetta: 'chat.approval.toolArguments' });
  const righeDiPrima = carta.querySelector('[data-argomenti-dal-testo]');
  if (righe) { if (righeDiPrima) righeDiPrima.replaceWith(righe); else elenco?.before(righe); }
  elenco?.remove();
  carta.querySelector('.talos-approval__conteggio')?.remove();
  delete carta.dataset.gruppoChiamate;
  nega.textContent = t('chat.approval.deny');
}

/** Le chiamate che aprono una cartella di rete → la voce che dice che cosa fanno (le stesse del nucleo, `COSA_VUOLE`). */
const COSA_VUOLE = Object.freeze({ leggi: 'read', scrivi: 'write', file_edit: 'edit', elenca: 'list', cerca: 'search' });

/** La cartella di rete della sessione chiede «per tutta la sessione»: superata, la domanda è quella di sempre per un percorso di rete solo. */
function diSoloDiQuestaRichiesta(carta, azione) {
  const rete = azione?.percorsoDiRete;
  const prima = rete?.ambito === 'sessione' ? testoDelCampo(rete, 'frase') : null;
  const perche = carta.querySelector('.talos-approval__why');
  if (!prima || !rete.ospite || !perche || !Object.hasOwn(COSA_VUOLE, azione.tipo)) return;
  const adesso = azione.tipo === 'elenca' ? t('server.approval.network.listFolder', { ospite: rete.ospite })
    : t('server.approval.network.open', { cosa: t(`server.approval.network.action.${COSA_VUOLE[azione.tipo]}`), ospite: rete.ospite });
  perche.textContent = perche.textContent.split(prima.trim()).join(adesso);
}

/** I campi della carta si possono ancora toccare? Non più, dopo che TALOS è andato avanti. */
export const cartaSuperata = (carta) => restaAperta(carta);

/**
 * Ciò che parte per il server: da una carta superata mai un sì più largo di una volta, mai una richiesta modificata. Un sì dato con la
 * seconda nota a schermo dice che la persona l'ha vista; un no non lo dice mai.
 */
export function corpoDellaRisposta(carta, corpo) {
  const visto = Boolean(corpo.approvato) && notaAltroLavoro(carta) !== null;
  if (visto) siConLaNota.add(carta); else siConLaNota.delete(carta);
  const conferma = visto ? { altroLavoroVisto: true } : {};
  if (!restaAperta(carta)) return { ...corpo, ...conferma };
  const { ambito, domandaModificata, automazioneModificata, ...resto } = corpo;
  return { ...resto, ...(ambito === 'volta' ? { ambito } : {}), ...conferma };
}

/** La carta è decaduta da sé (Stop, cambio di cartella o di permessi): nessuno ha risposto, nemmeno da un'altra finestra. */
export const cartaDecaduta = (carta, evento) => restaAperta(carta) && evento?.tardiva !== true;

/* --------------------------------------------- chi trattiene il messaggio */

const NOTA_DELL_ATTESA = Object.freeze({
  'uso-del-computer': 'attesa.header.answerFirst',
  mcp: 'attesa.header.answerFirst',
  abbonamento: 'attesa.header.permissionFirst',
  permesso: 'attesa.header.permissionStep',
});

/** @returns {string|null} la carta che trattiene il messaggio, se è una di quelle che si conoscono */
export const cartaCheTiene = (valore) => (typeof valore === 'string' && Object.hasOwn(NOTA_DELL_ATTESA, valore) ? valore : null);

/** La nota della testata per quella carta; `null` se la testata resta quella di sempre. */
export const notaDellAttesa = (carta) => (cartaCheTiene(carta) ? t(NOTA_DELL_ATTESA[carta]) : null);

/* ----------------------------------------------------- perché no, a parole */

const PAROLE_DEL_RIFIUTO = Object.freeze({
  'queue-message-edited-elsewhere': 'attesa.refusal.editedElsewhere',
  'queue-message-too-long-to-edit': 'attesa.refusal.tooLong',
  'queue-message-not-yours': 'attesa.refusal.notYours',
  'queue-message-in-edit': 'attesa.refusal.inEdit',
  'queue-change-not-saved-to-disk': 'attesa.refusal.notSaved',
});

/**
 * Perché il server ha detto di no su un messaggio in attesa. Si sceglie dal codice; il testo del nucleo non arriva mai a schermo.
 * @param {{code?:string, reason?:string, problem?:{reason?:string}}|null|undefined} errore
 * @returns {string|undefined} niente per un codice sconosciuto: chi avvisa mostra solo il suo titolo
 */
export function motivoDelRifiuto(errore) {
  const codice = [errore?.problem?.reason, errore?.reason, errore?.code].find((c) => typeof c === 'string' && Object.hasOwn(PAROLE_DEL_RIFIUTO, c));
  return codice ? t(PAROLE_DEL_RIFIUTO[codice]) : undefined;
}
