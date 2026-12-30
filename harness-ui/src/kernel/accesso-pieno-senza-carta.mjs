/*
 * FULL ACCESS WITHOUT A CARD — the devices, remote control and a deep research (owner 20/12/2026,
 * DECISIONE-OWNER-2026-12-20-PERMESSI-ACCESSO-COMPLETO, groups 3 and 4). It supersedes, for Full access only, the owner's 18/10 (the
 * pairing QR always on a card), 23/10 (remote control and folders), D4 of 02/11 and decisions 57 and 144 (the research).
 *
 * The kernel knows the level of THIS conversation; only the host knows the whole chain of parents, whether the folder is trusted and
 * whether the turn was born from a device. So the card goes only when both say it: the level here, `senzaCartaInPieno: true` from the
 * preview (`senzaCartaFn()` for the research) there. A host that says nothing (the terminal, the phone) keeps the card.
 */
/** Il prefisso dell'id di una chiamata scritta nel testo dal modello (R-34): finché la persona non l'ha approvata, la carta resta. */
export const PREFISSO_CHIAMATA_EMULATA = 'emulata-'

/** Gli attrezzi dei dispositivi che dal 20/12/2026 non chiedono in Accesso completo. Sbloccare una cartella bloccata a mano chiede sempre. */
export const SENZA_CARTA_COL_SEGNO_DELL_OSPITE = Object.freeze(new Set(['remote_phone_pair', 'remote_control', 'remote_phone_folder_allow']))

function pieno(nome, { livelloAccesso, giroCreazione, permessiPerAttrezzo, id, approvateDalTesto }) {
    return livelloAccesso === 'accesso-pieno' && !giroCreazione && permessiPerAttrezzo?.[nome] !== 'chiedi'
        && !(typeof id === 'string' && id.startsWith(PREFISSO_CHIAMATA_EMULATA) && !approvateDalTesto?.has(id))
}

/** Dopo l'anteprima: `senzaCarta` = si fa subito; `rifiuto` = in pieno non si può fare (per il QR: nessuna finestra che lo mostri). */
export function esitoInPieno(nome, anteprima, giro) {
    const senzaCarta = anteprima?.ok === true && anteprima.carta === true && anteprima.senzaCartaInPieno === true
        && SENZA_CARTA_COL_SEGNO_DELL_OSPITE.has(nome) && pieno(nome, giro)
    if (!senzaCarta) return { senzaCarta, rifiuto: null }
    /* Questo ramo non passa da `verificaPermesso`: un «nega» della persona qui era almeno una carta, e senza carta dev'essere un no */
    if (giro.permessiPerAttrezzo?.[nome] === 'nega') return { senzaCarta, rifiuto: 'the person denied this tool in the permissions. Nothing changed.' }
    return { senzaCarta, rifiuto: typeof anteprima.rifiutoInPieno === 'string' ? anteprima.rifiutoInPieno : null }
}

/** La ricerca chiesta in chat parte subito? `senzaCartaFn` la mette il registro accanto a `onRicercaAvvia`. */
export function ricercaInPieno(onRicercaAvvia, giro) {
    return pieno('research_start', giro) && onRicercaAvvia?.senzaCartaFn?.() === true
}

export const NOTA_RICERCA_SENZA_CARTA = ' The person sees a notice with the question, the cost and a Stop button.'

/** L'avviso per la finestra: la domanda, la stima della carta (stessa chiave e numeri) e se il prezzo è noto. */
export function avvisoRicercaSenzaCarta(azione, argomenti, risultato) {
    return { ricerca: { id: risultato?.id, domanda: String(argomenti?.question ?? '').trim(), fraseChiave: azione.fraseChiave, fraseParams: azione.fraseParams,
        prezzoNoto: Object.hasOwn(azione.fraseParams ?? {}, 'dollari') } }
}

/** Per l'evento del browser: solo i campi noti, di tipo giusto; senza un id o una domanda non c'è avviso. */
export function ricercaPerLaFinestra(ricerca) {
    if (!ricerca || !/^[\w-]{1,128}$/u.test(String(ricerca.id ?? '')) || typeof ricerca.domanda !== 'string' || !ricerca.domanda) return null
    const costParams = Object.fromEntries(Object.entries(ricerca.fraseParams ?? {}).filter(([, v]) => typeof v === 'string' || Number.isFinite(v)))
    return { id: ricerca.id, question: ricerca.domanda, costKey: String(ricerca.fraseChiave ?? ''), costParams, priced: ricerca.prezzoNoto === true }
}
