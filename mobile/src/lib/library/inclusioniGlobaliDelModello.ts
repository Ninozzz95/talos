/**
 * ⛔⛔ Ottava revisione privacy 0.1.54, B3 — decisione dell'owner 11/12 10:31: «Toglierle all'aggiornamento».
 *
 * Nella 0.1.52 il MODELLO poteva mettere un file nella policy GLOBALE della Library (`library_context_policy_update`,
 * `include_files`, `scope: "global"`) con un sì generico. Dalla 0.1.54 non può più, ma quello che aveva scritto restava, e da lì
 * il file entrava in ogni chat senza la scheda «altra chat». Alla prima apertura della 0.1.54 si tolgono UNA volta dalla
 * policy globale le inclusioni messe dal modello. Le inclusioni scelte dalla persona nella Library restano.
 *
 * La provenienza si legge da due fatti:
 *  1. le ricevute: ogni `include_files` globale riuscito ha un'attività `tool.library_context_policy_update` con l'input
 *     (`payload.input.file_ids`) e la policy di prima (`evidence.before.included_file_ids`). Gli id dell'input che PRIMA non
 *     c'erano li ha aggiunti il modello. Un id che c'era già prima era della persona, e il modello non l'ha aggiunto.
 *  2. la Library: dalla schermata della Library la persona include solo file CARICATI (`ContextScreen.vue`, `origin: uploaded`).
 *     Un id di un file generato, o di un file che non c'è più, non può essere una scelta fatta lì.
 *
 * Nel dubbio si toglie (regola dell'owner): una ricevuta che non si legge intera toglie tutto quello che può aver aggiunto.
 * Si toglie solo dalla policy: il file resta nella Library, e la persona lo può rimettere.
 *
 * Telefono 0.1.55, i BASSI della revisione avversaria della cura 8:
 *  - R5: un id aggiunto dal modello, uscito e poi rimesso dalla persona RESTA, ma solo con una prova: una ricevuta dice che l'id
 *    era fuori a una revisione DOPO l'ultima volta che il modello può averlo rimesso (un suo `include_files` o un suo `undo`).
 *    Senza prova si toglie come prima. Le revisioni dello stesso ambito salgono di uno a ogni scrittura, anche della persona.
 *  - R2: `daRiescludere` = gli id che il modello ha incluso togliendoli dagli esclusi (`before.excluded_file_ids`). Chi scrive li
 *    rimette fra gli esclusi se oggi non sono né inclusi né esclusi.
 *  - R4: `ambito: 'chat'` applica la stessa regola alle ricevute della policy di UNA chat; senza `caricati` la regola 3 non vale.
 */

export const TALOS_ATTIVITA_POLICY_LIBRERIA = 'tool.library_context_policy_update'
const RICEVUTA = 'talos.library-context-policy-receipt/1'

export interface TalosAttivitaPerLaRipulitura {
    readonly operation: string
    readonly status: string
    readonly payload: Record<string, unknown>
    readonly evidence: Record<string, unknown>
}

export interface TalosRipulituraInclusioniGlobali {
    /** Gli id da togliere dalla policy globale, nell'ordine in cui ci sono. */
    readonly tolti: readonly string[]
    /** Quanti di questi vengono da una ricevuta leggibile del modello. */
    readonly dalModello: number
    /** Quanti si tolgono perché la provenienza non si sa (ricevuta incompleta). */
    readonly incerti: number
    /** Quanti si tolgono perché non sono un file caricato della Library (generato o sparito). */
    readonly nonDallaLibreria: number
    /** R2 (0.1.55): gli id che il modello ha incluso togliendoli dagli esclusi, inclusi oggi o no. */
    readonly daRiescludere: readonly string[]
}

const isRecord = (valore: unknown): valore is Record<string, unknown> =>
    typeof valore === 'object' && valore !== null && !Array.isArray(valore)

/** `null` = non si legge. Gli id passano dalla stessa pulizia dell'attrezzo (`trim`, vuoti fuori). */
function idLeggibili(valore: unknown): string[] | null {
    if (!Array.isArray(valore) || !valore.every((id) => typeof id === 'string')) return null
    return valore.map((id: string) => id.trim()).filter(Boolean)
}

/** La revisione di una ricevuta; illeggibile = Infinity (l'ultima possibile: nessuna prova dopo di lei). */
const revisione = (valore: unknown): number => (Number.isSafeInteger(valore) ? valore as number : Infinity)

/**
 * Quali id della policy globale `inclusi` togliere. Funzione pura: le attività sono quelle di TUTTE le chat, `caricati` gli id
 * dei file caricati che la Library ha adesso.
 */
export function talosInclusioniGlobaliDaTogliere(input: {
    readonly inclusi: readonly string[]
    readonly attivita: readonly TalosAttivitaPerLaRipulitura[]
    /** Regola 3, solo per la policy globale: senza, non vale (nello scope chat la persona può scegliere file di altre chat). */
    readonly caricati?: ReadonlySet<string>
    readonly ambito?: 'global' | 'chat'
}): TalosRipulituraInclusioniGlobali {
    const ambitoVoluto = input.ambito ?? 'global'
    // id → l'ultima revisione a cui il modello l'ha aggiunto (Infinity = non si sa quando)
    const dalModello = new Map<string, number>()
    const incerti = new Set<string>()
    const daRiescludere = new Set<string>()
    // R5: le prove che un id era FUORI a una revisione, e l'ultimo `undo` del modello (può aver rimesso qualunque id)
    const uscite: { revisione: number, fuori: (id: string) => boolean }[] = []
    let ultimoUndo = -Infinity
    // N2: l'ultima esclusione del modello per id e l'ultimo «togli tutto» del modello
    const esclusiDalModello = new Map<string, number>()
    let ultimoClear = -Infinity
    let tuttiIncerti = false
    let primaIncerta = null as Set<string> | null
    for (const attivita of input.attivita) {
        if (attivita.operation !== TALOS_ATTIVITA_POLICY_LIBRERIA || attivita.status !== 'succeeded') continue
        const richiesta = isRecord(attivita.payload.input) ? attivita.payload.input : {}
        const ricevuta = attivita.evidence.contract === RICEVUTA ? attivita.evidence : null
        const ambito = ricevuta?.scope ?? richiesta.scope
        const azione = ricevuta?.action ?? richiesta.action
        if (ambito !== ambitoVoluto) continue
        const applicata = revisione(ricevuta ? ricevuta.applied_revision : attivita.evidence.applied_revision)
        if (azione === 'undo') {
            ultimoUndo = Math.max(ultimoUndo, applicata)
            continue
        }
        const prima = ricevuta && isRecord(ricevuta.before) ? idLeggibili(ricevuta.before.included_file_ids) : null
        if (prima && ricevuta && Number.isSafeInteger(ricevuta.previous_revision)) {
            const cerano = new Set(prima)
            uscite.push({ revisione: ricevuta.previous_revision as number, fuori: (id) => !cerano.has(id) })
        }
        const usciti = azione === 'exclude_files' ? idLeggibili(richiesta.file_ids) : null
        for (const id of usciti ?? []) esclusiDalModello.set(id, Math.max(esclusiDalModello.get(id) ?? -Infinity, applicata))
        if (azione === 'clear_overrides') ultimoClear = Math.max(ultimoClear, applicata)
        if (applicata !== Infinity && (usciti || azione === 'clear_overrides')) {
            const via = new Set(usciti ?? [])
            uscite.push({ revisione: applicata, fuori: (id) => azione === 'clear_overrides' || via.has(id) })
        }
        if (azione !== 'include_files') continue
        const chiesti = idLeggibili(richiesta.file_ids)
        if (chiesti && prima) {
            const cerano = new Set(prima)
            const esclusi = new Set(isRecord(ricevuta!.before) ? idLeggibili(ricevuta!.before.excluded_file_ids) ?? [] : [])
            for (const id of chiesti) {
                if (cerano.has(id)) continue
                dalModello.set(id, Math.max(dalModello.get(id) ?? -Infinity, applicata))
                if (esclusi.has(id)) daRiescludere.add(id)
            }
        } else if (chiesti) {
            // Senza la policy di prima non si sa quali c'erano già: si tolgono tutti quelli chiesti.
            for (const id of chiesti) incerti.add(id)
        } else if (prima) {
            // Senza l'input non si sa cosa ha aggiunto: tutto quello che non c'era prima di quella scrittura.
            const cerano = new Set(prima)
            primaIncerta = primaIncerta === null
                ? cerano
                : new Set([...primaIncerta].filter((id) => cerano.has(id)))
        } else {
            tuttiIncerti = true
        }
    }
    // R5: messo dal modello e non rimesso dalla persona = nessuna prova che fosse fuori dopo l'ultima mano del modello
    const delModello = (id: string): boolean => {
        const ultima = dalModello.get(id)
        if (ultima === undefined) return false
        const dopo = Math.max(ultima, ultimoUndo)
        return !uscite.some((uscita) => uscita.revisione > dopo && uscita.fuori(id))
    }
    /*
     * N2 (0.1.55): dopo l'ultima mano del modello su quell'id la persona ha scelto altro, quindi l'«Escludi» non torna: il modello
     * stesso l'aveva escluso dopo, oppure una ricevuta lo vede fuori dagli inclusi (le uscite delle azioni del modello dopo la sua
     * ultima mano non arrivano qui: l'esclusione È la mano, il «togli tutto» ferma prima). Nel dubbio (undo o «togli tutto» del
     * modello dopo, revisione illeggibile) torna come prima.
     */
    const sceltoDopo = (id: string): boolean => {
        const incluso = dalModello.get(id) ?? -Infinity
        const escluso = esclusiDalModello.get(id) ?? -Infinity
        const mano = Math.max(incluso, escluso)
        if (!Number.isFinite(mano) || Math.max(ultimoUndo, ultimoClear) > mano) return false
        return escluso > incluso || uscite.some((uscita) => uscita.revisione > mano && uscita.fuori(id))
    }
    const tolti: string[] = []
    let contaModello = 0
    let contaIncerti = 0
    let contaLibreria = 0
    for (const id of input.inclusi) {
        if (delModello(id)) contaModello += 1
        else if (tuttiIncerti || incerti.has(id) || (primaIncerta !== null && !primaIncerta.has(id))) contaIncerti += 1
        else if (input.caricati && !input.caricati.has(id)) contaLibreria += 1
        else continue
        tolti.push(id)
    }
    return Object.freeze({
        tolti: Object.freeze(tolti),
        dalModello: contaModello,
        incerti: contaIncerti,
        nonDallaLibreria: contaLibreria,
        daRiescludere: Object.freeze([...daRiescludere].filter((id) => !sceltoDopo(id))),
    })
}

export interface TalosPolicyDiChatDaRiscrivere {
    readonly id: string
    readonly revisione: number
    readonly included_file_ids: readonly string[]
    readonly excluded_file_ids: readonly string[]
    readonly tolti: number
    readonly riesclusi: number
}

/**
 * ⛔⛔ Telefono 0.1.55, R4 (e R1, R2 per lo scope chat) della revisione avversaria della cura 8. Nella 0.1.52 il modello poteva
 * includere nella policy di UNA chat un file di un'ALTRA chat; dalla 0.1.54 il cancello non lo lascia più, ma l'inclusione
 * restava, e da lì il file entrava in quella chat senza la scheda. Per ogni chat con una policy: si tolgono gli id messi dal
 * modello (regola 1, sulle ricevute di QUELLA chat) che non sono file di quella chat (origine diversa, ignota o file sparito:
 * per il cancello è «altra chat»); l'«Escludi» della persona tolto dal modello torna; la revisione sale SEMPRE di uno, così
 * nessuna ricevuta di prima vale più per «undo». Le scelte della persona restano. Funzione pura: chi chiama scrive.
 */
export function talosPolicyDelleChatDaRipulire(input: {
    readonly chat: readonly {
        readonly id: string
        readonly policy: { readonly revision: number, readonly included_file_ids: readonly string[], readonly excluded_file_ids: readonly string[] } | null
        readonly attivita: readonly TalosAttivitaPerLaRipulitura[]
    }[]
    readonly file: readonly { readonly id: string, readonly metadata: unknown }[]
}): TalosPolicyDiChatDaRiscrivere[] {
    const origini = new Map(input.file.map((file) => {
        const origine = isRecord(file.metadata) ? file.metadata.origin_session_id : null
        return [file.id, typeof origine === 'string' && origine !== '' ? origine : null] as const
    }))
    return input.chat.flatMap(({ id, policy, attivita }) => {
        if (!policy) return []
        const altraChat = (fileId: string): boolean => origini.get(fileId) !== id
        const calcolo = talosInclusioniGlobaliDaTogliere({ ambito: 'chat', inclusi: policy.included_file_ids, attivita })
        const via = new Set(calcolo.tolti.filter(altraChat))
        const restano = policy.included_file_ids.filter((fileId) => !via.has(fileId))
        const presenti = new Set([...restano, ...policy.excluded_file_ids])
        const tornano = calcolo.daRiescludere.filter((fileId) => altraChat(fileId) && !presenti.has(fileId))
        return [{
            id,
            revisione: policy.revision,
            included_file_ids: restano,
            excluded_file_ids: [...policy.excluded_file_ids, ...tornano],
            tolti: via.size,
            riesclusi: tornano.length,
        }]
    })
}

/**
 * ⛔⛔ Telefono 0.1.55, R3 (decisione dell'owner 11/12 11:41, «Toglierlo alla cancellazione»): quando si cancella una chat, le sue
 * ricevute spariscono con lei. Prima, si tolgono dalla policy GLOBALE gli id che il modello ha aggiunto da quella chat: quelli che
 * la regola toglie con TUTTE le ricevute e non toglie con quelle delle chat che restano. Una ricevuta di un'altra chat li tiene
 * (si decide quando si cancella quella); le prove R5 di ogni chat contano ancora (N3). Senza `caricati`: la regola 3 non vale qui.
 */
export function talosInclusioniDellaChatCancellata(input: {
    readonly inclusi: readonly string[]
    readonly cancellata: readonly TalosAttivitaPerLaRipulitura[]
    readonly altre: readonly TalosAttivitaPerLaRipulitura[]
}): string[] {
    const restano = new Set(talosInclusioniGlobaliDaTogliere({ inclusi: input.inclusi, attivita: input.altre }).tolti)
    return talosInclusioniGlobaliDaTogliere({ inclusi: input.inclusi, attivita: [...input.cancellata, ...input.altre] })
        .tolti.filter((id) => !restano.has(id))
}
