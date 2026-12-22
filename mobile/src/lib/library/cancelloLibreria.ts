import { talosLibraryDocsInScope } from '@/lib/chat/libraryPolicy'
import { isTalosLibraryFileShared } from '@/lib/vaultLibrary'
import type { TalosPremessaEsito } from '@/lib/tools/registry'

/*
 * ⛔⛔⛔ IL CANCELLO DELLA LIBRARY — quinta revisione privacy 0.1.54, owner 11/12 «Chiede con un tocco».
 *
 * Cinque revisioni rosse di fila, tutte per lo stesso motivo: il controllo stava dentro i singoli attrezzi, e ogni attrezzo
 * nuovo (immagini, sfondo, rinomina, cancella, esporta, invia) nasceva senza. Qui c'è UNA sola porta: ogni strada che usa una
 * voce della Library per il modello, per un attrezzo o per un fornitore passa da `risolviVoceLibreria` (o dai metodi di
 * `creaCancelloLibreria`, che la chiamano). Le letture dirette del deposito vivono solo come FONTI passate a questo modulo; la
 * prova-guardia (`tests/unit/tools/cancelloLibreriaGuardia.test.ts`) fallisce se un attrezzo o un accesso al deposito la salta.
 *
 * La regola, in ordine:
 * 1. Library negata (`deny`) ⇒ rifiuto SEMPRE, anche con un sì sulla scheda.
 * 2. Ambito della chat illeggibile ⇒ rifiuto (chiuso nel dubbio).
 * 3. File non disponibile ⇒ non trovato. File «non usare nelle chat» (`library_shared: false`) ⇒ rifiuto SEMPRE.
 * 4. Stessa chat, oppure scelto/allegato dalla persona per questo messaggio ⇒ sì.
 * 5. Un'altra chat ⇒ sì solo col «Sì, solo per questa richiesta» della scheda, legato alla richiesta e al file (`consentito`,
 *    messo dall'esecutore dopo il sì). Senza, rifiuto con la `scheda` da mostrare (la mostra l'esecutore, nel giro interattivo).
 *
 * I nomi dei file delle altre chat non escono mai da qui se non dentro la `scheda`, che resta sul telefono.
 */

export type TalosUsoVoceLibreria =
    | 'leggi'
    | 'origine'
    | 'trova'
    | 'rinomina'
    | 'cancella'
    | 'esporta'
    | 'invia'
    | 'immagine'
    | 'sfondo'
    | 'contesto'
    | 'codice'

export interface TalosVoceLibreriaGrezza {
    id: string
    display_name: string
    media_type?: string
    status: string
    metadata?: Record<string, unknown> | null
}

export interface TalosAmbitoLibreria {
    sessionId: string | null
    includedFileIds: readonly string[]
    /** Codice classico: non ha una chat, vede i file messi nella Library senza chat d'origine. */
    senzaChatDentro?: boolean
}

export type TalosAccessoLibreria = 'allow' | 'ask' | 'deny'

export interface TalosRichiestaVoceLibreria {
    uso: TalosUsoVoceLibreria
    /** L'id del file a cui la persona ha detto «Sì, solo per questa richiesta» per QUESTA chiamata (dall'esecutore). */
    consentito?: string
    /** id = solo l'id; esatto = id o nome intero; nome = id, nome intero, nome senza estensione, parola unica dentro la chat. */
    confronto?: 'id' | 'esatto' | 'nome'
    soloImmagini?: boolean
}

export interface TalosSchedaAltraChat {
    fileId: string
    fileName: string
}

export type TalosRifiutoVoceLibreria =
    | 'libreria_negata'
    | 'ambito_illeggibile'
    | 'non_trovata'
    | 'non_condivisa'
    | 'altra_chat'
    | 'ambigua'

export type TalosEsitoVoceLibreria<V extends TalosVoceLibreriaGrezza> =
    | { ok: true; voce: V; altraChat: boolean }
    | { ok: false; motivo: TalosRifiutoVoceLibreria; scheda: TalosSchedaAltraChat | null }

export interface TalosFontiCancelloLibreria<V extends TalosVoceLibreriaGrezza> {
    /** Tutte le voci del deposito (riepiloghi). Solo il cancello le filtra. */
    voci?(): Promise<readonly V[]>
    /** Una voce per id, col record completo: per rileggere subito prima dell'uso. */
    voce?(id: string): Promise<V | null>
    /** Assente = fuori da una chat (prove, schermate). Lancia = chiuso. */
    ambito?(): TalosAmbitoLibreria
    accesso(): TalosAccessoLibreria
}

const normalizza = (valore: string): string => valore.normalize('NFKC').trim().toLowerCase()
const senzaCoda = (nome: string): string => nome.replace(/\.[^.]+$/, '')

/** Il marchio dei ganci della scheda nati qui: la prova-guardia lo cerca su ogni attrezzo che usa la Library. */
export const TALOS_GANCIO_DEL_CANCELLO: unique symbol = Symbol.for('talos.cancello-libreria.gancio')

function origineDi(voce: TalosVoceLibreriaGrezza): string | null {
    const valore = (voce.metadata as { origin_session_id?: unknown } | null | undefined)?.origin_session_id
    return typeof valore === 'string' && valore !== '' ? valore : null
}

function dentroLAmbito(voce: TalosVoceLibreriaGrezza, ambito: TalosAmbitoLibreria | null, consentito?: string): boolean {
    if (!ambito) return true
    const originSessionId = origineDi(voce)
    if (ambito.senzaChatDentro && originSessionId === null) return true
    return talosLibraryDocsInScope([{ id: voce.id, originSessionId }], {
        sessionId: ambito.sessionId,
        includedFileIds: ambito.includedFileIds,
        consentiti: consentito ? [consentito] : [],
    }).docs.length === 1
}

function stessaChat(voce: TalosVoceLibreriaGrezza, ambito: TalosAmbitoLibreria | null): boolean {
    if (!ambito) return true
    const originSessionId = origineDi(voce)
    if (ambito.senzaChatDentro && originSessionId === null) return true
    return ambito.sessionId !== null && originSessionId === ambito.sessionId
}

function leggiAmbito(fonti: { ambito?: () => TalosAmbitoLibreria }): TalosAmbitoLibreria | null | 'rotto' {
    if (!fonti.ambito) return null
    try {
        return fonti.ambito()
    } catch {
        return 'rotto'
    }
}

/** La regola su UNA voce già individuata (passi 3-5). */
export function talosGiudicaVoceLibreria<V extends TalosVoceLibreriaGrezza>(
    voce: V,
    ambito: TalosAmbitoLibreria | null,
    richiesta: Pick<TalosRichiestaVoceLibreria, 'consentito'>,
): TalosEsitoVoceLibreria<V> {
    if (voce.status !== 'available') return { ok: false, motivo: 'non_trovata', scheda: null }
    if (!isTalosLibraryFileShared(voce.metadata)) return { ok: false, motivo: 'non_condivisa', scheda: null }
    if (dentroLAmbito(voce, ambito, richiesta.consentito)) {
        return { ok: true, voce, altraChat: !stessaChat(voce, ambito) }
    }
    return { ok: false, motivo: 'altra_chat', scheda: { fileId: voce.id, fileName: voce.display_name } }
}

/**
 * ⭐ LA funzione: risolve un riferimento (id o nome) a una voce della Library per un uso, oppure rifiuta.
 *
 * Il passo «parola parziale» vale solo dentro la chat: una parola non apre mai un file di un'altra chat.
 */
export async function risolviVoceLibreria<V extends TalosVoceLibreriaGrezza>(
    fonti: TalosFontiCancelloLibreria<V>,
    riferimento: string,
    richiesta: TalosRichiestaVoceLibreria,
): Promise<TalosEsitoVoceLibreria<V>> {
    if (fonti.accesso() === 'deny') return { ok: false, motivo: 'libreria_negata', scheda: null }
    const ambito = leggiAmbito(fonti)
    if (ambito === 'rotto') return { ok: false, motivo: 'ambito_illeggibile', scheda: null }
    const confronto = richiesta.confronto ?? 'id'
    const adatta = (voce: V) => !richiesta.soloImmagini || (voce.media_type ?? '').startsWith('image/')
    let voci: readonly V[]
    if (confronto === 'id' && fonti.voce) {
        const voce = await fonti.voce(riferimento)
        voci = voce ? [voce] : []
    } else if (fonti.voci) {
        voci = await fonti.voci()
    } else {
        voci = []
    }
    // La Library può essere negata mentre si leggeva: si ricontrolla dopo ogni attesa.
    if (fonti.accesso() === 'deny') return { ok: false, motivo: 'libreria_negata', scheda: null }
    const candidate = voci.filter(adatta)
    const perId = candidate.find((voce) => voce.id === riferimento)
    if (perId) return talosGiudicaVoceLibreria(perId, ambito, richiesta)
    if (confronto === 'id') return { ok: false, motivo: 'non_trovata', scheda: null }

    const usabili = candidate.filter((voce) => voce.status === 'available' && isTalosLibraryFileShared(voce.metadata))
    const dentro = usabili.filter((voce) => dentroLAmbito(voce, ambito, richiesta.consentito))
    const fuori = usabili.filter((voce) => !dentroLAmbito(voce, ambito, richiesta.consentito))
    const cercato = normalizza(riferimento)
    const passi: ((voce: V) => boolean)[] = [(voce) => normalizza(voce.display_name) === cercato]
    if (confronto === 'nome') passi.push((voce) => senzaCoda(normalizza(voce.display_name)) === senzaCoda(cercato))
    for (const passo of passi) {
        const qui = dentro.filter(passo)
        if (qui.length === 1) return talosGiudicaVoceLibreria(qui[0]!, ambito, richiesta)
        if (qui.length > 1) return { ok: false, motivo: 'ambigua', scheda: null }
        const altrove = fuori.filter(passo)
        // Due omonimi in altre chat: non si sceglie e non si dice niente.
        if (altrove.length === 1) return talosGiudicaVoceLibreria(altrove[0]!, ambito, richiesta)
        if (altrove.length > 1) return { ok: false, motivo: 'non_trovata', scheda: null }
    }
    if (confronto === 'nome' && cercato !== '') {
        const parziali = dentro.filter((voce) => {
            const nome = normalizza(voce.display_name)
            return nome.includes(cercato) || cercato.includes(nome)
        })
        if (parziali.length === 1) return talosGiudicaVoceLibreria(parziali[0]!, ambito, richiesta)
    }
    return { ok: false, motivo: 'non_trovata', scheda: null }
}

/**
 * Le voci che un uso può vedere (`dentro`) e quelle di altre chat che restano fuori (`altreChat`: di loro al modello arrivano
 * al massimo il numero e gli id). Library negata ⇒ `TALOS_LIBRARY_DISABLED`; ambito rotto ⇒ niente, nemmeno il numero.
 * `voci` permette di passare il record completo (col testo) invece dei riepiloghi della fonte.
 */
export async function elencaVociLibreria<W extends TalosVoceLibreriaGrezza>(
    fonti: TalosFontiCancelloLibreria<TalosVoceLibreriaGrezza>,
    richiesta: Pick<TalosRichiestaVoceLibreria, 'uso' | 'consentito' | 'soloImmagini'>,
    voci?: () => Promise<readonly W[]>,
): Promise<{ dentro: W[]; altreChat: W[] }> {
    if (fonti.accesso() === 'deny') throw new Error('TALOS_LIBRARY_DISABLED')
    const tutte = voci ? await voci() : ((fonti.voci ? await fonti.voci() : []) as readonly W[])
    if (fonti.accesso() === 'deny') throw new Error('TALOS_LIBRARY_DISABLED')
    const ambito = leggiAmbito(fonti)
    if (ambito === 'rotto') return { dentro: [], altreChat: [] }
    const dentro: W[] = []
    const altreChat: W[] = []
    for (const voce of tutte) {
        if (richiesta.soloImmagini && !(voce.media_type ?? '').startsWith('image/')) continue
        const esito = talosGiudicaVoceLibreria(voce, ambito, richiesta)
        if (esito.ok) dentro.push(voce)
        else if (esito.motivo === 'altra_chat') altreChat.push(voce)
    }
    return { dentro, altreChat }
}

/**
 * La stessa regola su elementi già letti e già filtrati (disponibili, condivisi): per l'iniezione del contesto e per gli
 * elenchi del toolset. Senza ambito tutto dentro; ambito rotto ⇒ niente.
 */
export function talosDividiNelCancello<T extends { id: string; originSessionId: string | null }>(
    elementi: readonly T[],
    ambito: (() => TalosAmbitoLibreria) | undefined,
    consentito?: string,
): { dentro: T[]; fuori: T[] } {
    const letto = leggiAmbito({ ambito })
    if (letto === 'rotto') return { dentro: [], fuori: [] }
    const dentro: T[] = []
    const fuori: T[] = []
    for (const elemento of elementi) {
        const voce = { id: elemento.id, display_name: '', status: 'available', metadata: { origin_session_id: elemento.originSessionId } }
        if (dentroLAmbito(voce, letto, consentito)) dentro.push(elemento)
        else fuori.push(elemento)
    }
    return { dentro, fuori }
}

export interface TalosGancioDelCancello<Input> {
    (input: Input, contesto: { altraChatConsentita?: string }): Promise<TalosSchedaAltraChat | null>
    readonly [TALOS_GANCIO_DEL_CANCELLO]: TalosUsoVoceLibreria
}

/**
 * Il gancio `altraChat` di un attrezzo (vedi `executor.ts`): se un riferimento dell'input è un file di un'altra chat senza sì,
 * rende la scheda da mostrare. Ambito illeggibile = lancia, e l'esecutore chiude. Negata o «non usare» = nessuna scheda: il
 * rifiuto arriva da `run`, perché lì un sì non cambierebbe niente.
 */
export function talosGancioDelCancello<V extends TalosVoceLibreriaGrezza, Input>(
    fonti: TalosFontiCancelloLibreria<V>,
    richiesta: Omit<TalosRichiestaVoceLibreria, 'consentito'>,
    riferimenti: (input: Input) => readonly (string | null | undefined)[],
): TalosGancioDelCancello<Input> {
    const gancio = async (input: Input, contesto: { altraChatConsentita?: string }) => {
        for (const riferimento of riferimenti(input)) {
            if (typeof riferimento !== 'string' || riferimento.trim() === '') continue
            const esito = await risolviVoceLibreria(fonti, riferimento, { ...richiesta, consentito: contesto?.altraChatConsentita })
            if (!esito.ok && esito.motivo === 'ambito_illeggibile') throw new Error('TALOS_LIBRARY_SCOPE_UNAVAILABLE')
            if (!esito.ok && esito.motivo === 'altra_chat' && esito.scheda) return esito.scheda
        }
        return null
    }
    return Object.assign(gancio, { [TALOS_GANCIO_DEL_CANCELLO]: richiesta.uso }) as TalosGancioDelCancello<Input>
}

/**
 * ⛔⛔ Sesta revisione privacy 0.1.54 (P1): per un attrezzo che SCRIVE un riferimento che dura (la policy della Library), il sì
 * «per questa richiesta» non può bastare, perché l'effetto vale per la chat o per tutte le chat. Dal modello passano solo i file
 * di QUESTA chat; un file di un'altra chat si usa con `library_read`, dove la scheda chiede il sì. Il rifiuto arriva come
 * premessa assente, PRIMA di chiedere, e non nomina il file (al modello torna solo l'id che ha scritto lui). Ambito illeggibile
 * = lancia (premessa ignota, e l'attrezzo dichiara `reject`). I nomi dei file di questa chat vanno sulla scheda (`nomi`).
 */
export function talosSoloQuestaChat<V extends TalosVoceLibreriaGrezza, Input>(
    fonti: TalosFontiCancelloLibreria<V>,
    richiesta: Omit<TalosRichiestaVoceLibreria, 'consentito'>,
    riferimenti: (input: Input) => readonly (string | null | undefined)[],
    vietato?: (input: Input) => string | null,
) {
    const giudica = async (input: Input) => {
        const nomi: string[] = []
        // Settima revisione (S1): certe forme sono vietate dal modello per OGNI file, anche di questa chat (vedi `vietato`).
        const no = vietato?.(input)
        if (no) return { esito: { stato: 'assente', perche: no, copertura: 'completa' } as TalosPremessaEsito, nomi }
        for (const riferimento of riferimenti(input)) {
            if (typeof riferimento !== 'string' || riferimento.trim() === '') continue
            const esito = await risolviVoceLibreria(fonti, riferimento, richiesta)
            if (!esito.ok && esito.motivo === 'ambito_illeggibile') throw new Error('TALOS_LIBRARY_SCOPE_UNAVAILABLE')
            if (esito.ok && !esito.altraChat) { nomi.push(esito.voce.display_name); continue }
            const id = `"${riferimento.slice(0, 128)}"`
            const perche = !esito.ok && esito.motivo === 'libreria_negata'
                ? 'the Library is turned off for the assistant'
                : esito.ok || esito.motivo === 'altra_chat'
                    ? `file ${id} is not from this chat: a Library policy set by the assistant can include only this chat's files. `
                        + 'To use it for this request, call library_read with its id; the person is asked first'
                    : `file ${id} is not in this chat's Library`
            return { esito: { stato: 'assente', perche, copertura: 'completa' } as TalosPremessaEsito, nomi }
        }
        return { esito: { stato: 'presente' } as TalosPremessaEsito, nomi }
    }
    const premessa = async (input: Input) => (await giudica(input)).esito
    return {
        premessa: Object.assign(premessa, { [TALOS_GANCIO_DEL_CANCELLO]: richiesta.uso }),
        nomi: async (input: Input) => (await giudica(input)).nomi,
    }
}

/**
 * ⛔ L'elenco degli attrezzi che usano una voce della Library, con l'uso e i campi dell'input che la nominano. Il toolset mette a
 * ognuno il gancio del cancello; la prova-guardia confronta questo elenco con TUTTI gli attrezzi registrati.
 */
export const TALOS_CONSUMATORI_DELLA_LIBRERIA: Readonly<Record<string, {
    uso: TalosUsoVoceLibreria
    confronto: NonNullable<TalosRichiestaVoceLibreria['confronto']>
    soloImmagini?: boolean
    /** Sesta revisione (P1): nessuna scheda, solo i file di questa chat (vedi `talosSoloQuestaChat`). */
    soloQuestaChat?: boolean
    /** Settima revisione (S1): un input che il modello non può mai usare, qualunque sia il file. Il motivo va al modello. */
    vietato?: (input: Record<string, unknown>) => string | null
    riferimenti: (input: Record<string, unknown>) => readonly unknown[]
}>> = Object.freeze({
    library_read: { uso: 'leggi', confronto: 'id', riferimenti: (input) => [input.id] },
    library_file_origin: { uso: 'origine', confronto: 'id', riferimenti: (input) => [input.id] },
    library_rename: { uso: 'rinomina', confronto: 'id', riferimenti: (input) => [input.id] },
    library_delete: { uso: 'cancella', confronto: 'id', riferimenti: (input) => [input.id] },
    library_export: { uso: 'esporta', confronto: 'esatto', riferimenti: (input) => [input.reference] },
    invia_file: { uso: 'invia', confronto: 'nome', riferimenti: (input) => (input.dal_telefono ? [] : [input.file]) },
    generate_image: { uso: 'immagine', confronto: 'nome', soloImmagini: true, riferimenti: (input) => [input.from_image, input.mask] },
    device_wallpaper: { uso: 'sfondo', confronto: 'nome', soloImmagini: true, riferimenti: (input) => [input.image] },
    library_context_policy_update: {
        uso: 'contesto', confronto: 'id', soloQuestaChat: true,
        riferimenti: (input) => (input.action === 'include_files' && Array.isArray(input.file_ids) ? input.file_ids : []),
        /*
         * ⛔⛔ Settima revisione privacy 0.1.54 (S1): un file incluso nella policy GLOBALE entra in OGNI chat, nel contesto
         * automatico e in library_read, senza la scheda «altra chat». Un sì dato in una chat non può valere per tutte: dal
         * modello, include_files globale è vietato per ogni file, anche di questa chat. La persona lo fa dalla Library.
         */
        vietato: (input) => (input.action === 'include_files' && input.scope === 'global'
            ? 'a device-wide Library policy set by the assistant cannot include files; the person can include it from the Library '
                + 'screen. For this chat only, use scope "chat"'
            : null),
    },
})

/** Il cancello legato alle sue fonti: ciò che il toolset e il Codice classico usano. */
export function creaCancelloLibreria<V extends TalosVoceLibreriaGrezza>(fonti: TalosFontiCancelloLibreria<V>) {
    return {
        risolvi: (riferimento: string, richiesta: TalosRichiestaVoceLibreria) => risolviVoceLibreria(fonti, riferimento, richiesta),
        elenca: <W extends TalosVoceLibreriaGrezza = V>(
            richiesta: Pick<TalosRichiestaVoceLibreria, 'uso' | 'consentito' | 'soloImmagini'>,
            voci?: () => Promise<readonly W[]>,
        ) => elencaVociLibreria<W>(fonti as TalosFontiCancelloLibreria<TalosVoceLibreriaGrezza>, richiesta, voci),
        dividi: <T extends { id: string; originSessionId: string | null }>(elementi: readonly T[], consentito?: string) =>
            talosDividiNelCancello(elementi, fonti.ambito ? () => fonti.ambito!() : undefined, consentito),
        gancio: <Input>(
            richiesta: Omit<TalosRichiestaVoceLibreria, 'consentito'>,
            riferimenti: (input: Input) => readonly (string | null | undefined)[],
        ) => talosGancioDelCancello<V, Input>(fonti, richiesta, riferimenti),
        /** Il gancio di un attrezzo dell'elenco `TALOS_CONSUMATORI_DELLA_LIBRERIA`, o null se l'attrezzo non usa la Library. */
        gancioPer(nome: string) {
            const voce = TALOS_CONSUMATORI_DELLA_LIBRERIA[nome]
            if (!voce || voce.soloQuestaChat) return null
            return talosGancioDelCancello<V, Record<string, unknown>>(
                fonti,
                { uso: voce.uso, confronto: voce.confronto, soloImmagini: voce.soloImmagini },
                (input) => voce.riferimenti(input ?? {}).map((valore) => (typeof valore === 'string' ? valore : null)),
            )
        },
        /** Sesta revisione (P1): premessa e nomi per la scheda di un attrezzo `soloQuestaChat`, o null. */
        soloQuestaChatPer(nome: string) {
            const voce = TALOS_CONSUMATORI_DELLA_LIBRERIA[nome]
            if (!voce?.soloQuestaChat) return null
            return talosSoloQuestaChat<V, Record<string, unknown>>(
                fonti,
                { uso: voce.uso, confronto: voce.confronto },
                (input) => voce.riferimenti(input ?? {}).map((valore) => (typeof valore === 'string' ? valore : null)),
                (input) => voce.vietato?.(input ?? {}) ?? null,
            )
        },
        accessoNegato: () => fonti.accesso() === 'deny',
    }
}

export type TalosCancelloLibreria<V extends TalosVoceLibreriaGrezza> = ReturnType<typeof creaCancelloLibreria<V>>
