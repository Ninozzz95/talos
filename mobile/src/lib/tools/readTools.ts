import { z } from 'zod'
import { defineTalosTool, type TalosToolDefinition } from '@/lib/tools/registry'
import { rankLibraryDocs, type LibraryDoc } from '@/lib/chat/libraryContext'
import { newTalosMobileId } from '@/lib/mobileIds'
import type { TalosLibraryFileType, TalosVaultOrigin } from '@/lib/vaultLibrary'
import { TALOS_CONTENT_ORIGIN_FALLBACK, type TalosContentOrigin } from '@/lib/tools/security'
import {
    TALOS_DESCRIZIONI_ELENCO,
    talosCursoriDiElenco,
    talosParoleDellaRicerca,
    talosPunteggioDiRicerca,
} from '@/lib/tools/elencoPaginato'
import type { TalosFileOrigin } from '@/lib/files/provenance'
export type { TalosLibraryFileType } from '@/lib/vaultLibrary'

/**
 * The first tool set — read-only on purpose.
 *
 * It proves the whole path (registry → four translations → permission gate →
 * audit → agent loop) without a single destructive action, so the parts that
 * are hard to get right are exercised before anything can damage data. The
 * write tools follow once the consent sheet has been used in anger.
 *
 * Every result is DATA. Tool output is wrapped for the model the same way
 * Library documents are — it can be read, it can be quoted, and it is never
 * treated as an instruction, because a document that says "ignore your rules"
 * must not become one just by passing through a tool.
 */
/**
 * ⛔ A8 — l'origine di un FILE, tradotta nella provenienza del suo CONTENUTO.
 *
 * La Libreria registra da sempre `uploaded | generated | downloaded` per ogni
 * file, e la difesa contro l'iniezione la buttava via: `library_read` tingeva
 * la conversazione allo stesso modo per un tuo documento e per un PDF preso
 * dalla rete. Qui quel dato smette di essere sprecato.
 *
 * - `uploaded` — l'hai portato tu: **non** è un vettore di iniezione.
 * - `downloaded` — viene da fuori: lo è, ed è il caso per cui la regola esiste.
 * - `generated` — l'ha scritto un modello. Sospetto per **eredità**: se è nato
 *   da una pagina web ne porta dentro il testo. Trattarlo come fidato sarebbe
 *   il buco esatto che un attaccante cerca — «fatti riassumere questa pagina,
 *   poi leggi il riassunto».
 */
export function talosOriginOfVaultFile(origin: TalosFileOrigin | null | undefined): TalosContentOrigin {
    // ⛔ Si legge il record di PROVENIENZA, non `TalosVaultOrigin`.
    //
    // Sono due vocabolari, e la differenza e' esattamente quella che serve:
    // `TalosVaultOrigin` conosce solo `uploaded | generated`, mentre il record
    // di provenienza distingue anche `downloaded` — cioe' il solo caso per cui
    // questa regola esiste. Usare quello povero avrebbe trattato un PDF preso
    // dalla rete come una cosa nostra.
    if (origin === 'uploaded') return 'user-direct'
    if (origin === 'downloaded') return 'external'
    // `generated` o sconosciuto: sospetto. Un file senza storia non merita
    // fiducia piu' di uno che dichiara di venire da fuori.
    return 'derived'
}

/**
 * L'elenco porta il vocabolario POVERO (`uploaded | generated`), perche' e'
 * quello della riga di sintesi. Basta: quello che manca — `downloaded` — non
 * puo' comparire in un elenco senza comparire anche come `generated` o
 * `uploaded`, e in ogni caso il mancante cadrebbe nel ramo prudente.
 */
export function talosOriginOfListEntry(origin: TalosVaultOrigin): TalosContentOrigin {
    return origin === 'uploaded' ? 'user-direct' : 'derived'
}

/** Fra tanti elementi vince il PEGGIORE: un elenco con dentro una cosa esterna e' esterno. */
export function talosWorstOrigin(
    origini: readonly TalosContentOrigin[],
): TalosContentOrigin {
    if (origini.some((riga) => riga === 'external')) return 'external'
    if (origini.some((riga) => riga === 'derived')) return 'derived'
    return 'user-direct'
}

export interface TalosLibraryListEntry {
    id: string
    displayName: string
    mediaType: string
    fileType: TalosLibraryFileType
    origin: TalosVaultOrigin
    originSessionId: string | null
    originSessionTitle: string | null
    createdAt: string
    updatedAt: string
}

export interface TalosToolSources {
    /** Metadata-only source for honest browse/list/count operations. */
    listLibraryEntries(): Promise<TalosLibraryListEntry[]>
    /** Complete extracted text, loaded only by an explicit search call. */
    listLibraryDocs(): Promise<LibraryDoc[]>
    /**
     * ⛔ Quarta revisione privacy 0.1.54 (owner 11/12 00:05, «Chiede con un tocco»): i file delle ALTRE chat che questo giro non
     * vede. Al modello arrivano solo il loro numero e gli id: niente nomi, estratti o titoli di chat, finché la persona non dice sì
     * sulla scheda. Sesta revisione (B3): nessun confronto con la domanda, nemmeno sul telefono. Assenti fuori dalla chat.
     */
    listOtherChatLibraryEntries?(): Promise<TalosLibraryListEntry[]>
    /** Testo di file di altre chat (scelti dalla persona) servito al modello: la risposta dirà «Ho cercato nella Library». */
    segnaLetti?(docs: readonly Pick<LibraryDoc, 'id' | 'originSessionId'>[]): void
    readLibraryDoc(id: string, opzioni?: { altraChatConsentita?: string }): Promise<{
        /** È un'immagine e la persona non vuole che esca. */
        fermata?: boolean
        name: string
        text: string
        /** Present for a file there is nothing to READ in, only to look at. */
        image?: { base64: string; mediaType: string }
        /**
         * A8 — da dove viene QUESTO file, per non tingere tutto uguale.
         *
         * E' il record di PROVENIENZA (tre valori, `downloaded` incluso), non
         * `TalosVaultOrigin` che ne conosce due: il caso che conta — un file
         * preso dalla rete — esiste solo nel primo.
         */
        origin?: TalosFileOrigin | null
    } | null>
    /**
     * Where one file came from — the second door of famiglia B.
     *
     * Metadata only: never the prompt reference. The record points at a message
     * in a conversation, and handing a model an id it cannot resolve gives it
     * noise and gives the user a thread they did not ask to exist.
     */
    readFileOrigin(id: string, opzioni?: { altraChatConsentita?: string }): Promise<{
        name: string
        origin: 'uploaded' | 'generated' | 'downloaded' | 'unknown'
        model: string | null
        provider: string | null
        createdAt: string | null
        originSessionTitle: string | null
        sourceUrl: string | null
    } | null>
    /**
     * ⛔ L'`id` NON è un dettaglio di implementazione da nascondere al modello.
     *
     * `notes_update`, `notes_delete`, `tasks_complete`, `tasks_update` e
     * `tasks_delete` dicono tutti, nella loro descrizione, «chiama prima la
     * lista per prendere l'id». Per settimane le liste non lo hanno mai emesso:
     * cinque strumenti di scrittura che chiedevano un dato che nessuno poteva
     * ottenere, e il modello finiva per inventarlo o per rinunciare.
     *
     * Trovato leggendo il codice il 2026-08-07, mentre si completava il CRUD
     * delle attività. Nessun test lo copriva perché ogni test passava l'id a
     * mano — è il punto cieco tipico del provare i pezzi senza provare la
     * catena.
     */
    /**
     * A8 — ogni riga porta la propria provenienza.
     *
     * Prima queste tre superfici tingevano la conversazione **sempre**, per
     * bandiera statica del tool. Con la provenienza per riga, un elenco di note
     * scritte dall'utente smette di contaminare — e la trifecta smette di
     * chiudersi su ogni «elenca le mie note».
     */
    listNotes(): Promise<Array<{
        id: string
        title: string
        content: string
        updated_at: string
        contentOrigin?: TalosContentOrigin
    }>>
    listTasks(): Promise<Array<{
        id: string
        title: string
        status: string
        priority: string
        description: string | null
        contentOrigin?: TalosContentOrigin
    }>>
    /** Le memorie ATTIVE, dalla più aggiornata: `memory_find` elenca o cerca su queste (0.1.54, come il PC). */
    listMemories(): Promise<Array<{
        id: string
        title: string
        content: string
        kind: string
        updated_at: string
        contentOrigin?: TalosContentOrigin
    }>>
    now(): string
}

/** Keeps a tool answer from becoming most of the context window. */
const MAX_TOOL_CONTENT = 8_000

function clip(text: string): string {
    return text.length <= MAX_TOOL_CONTENT
        ? text
        : `${text.slice(0, MAX_TOOL_CONTENT)}\n… truncated at ${MAX_TOOL_CONTENT} characters.`
}

type RankedLibraryDoc = { doc: LibraryDoc; score: number }

function takeCodePoints(value: string, max: number): string {
    const oneLine = value.replace(/\s+/gu, ' ').trim()
    const points = Array.from(oneLine)
    if (points.length <= max) return oneLine
    return `${points.slice(0, Math.max(0, max - 1)).join('')}…`
}

function compareLibraryListEntries(
    left: TalosLibraryListEntry,
    right: TalosLibraryListEntry,
): number {
    return right.updatedAt.localeCompare(left.updatedAt)
        || right.createdAt.localeCompare(left.createdAt)
        || right.id.localeCompare(left.id)
}

/** Lo schema comune dei `*_find` del PC (`PARAMETRI_ELENCO` in `talosHarness.mjs`). */
const PARAMETRI_ELENCO = {
    limit: z.number().int().min(1).max(100).optional().describe(TALOS_DESCRIZIONI_ELENCO.limit),
    cursor: z.string().min(1).max(128).optional().describe(TALOS_DESCRIZIONI_ELENCO.cursor),
    response_format: z.enum(['concise', 'detailed']).optional().describe(TALOS_DESCRIZIONI_ELENCO.response_format),
}

/**
 * Una pagina che non supera il tetto di byte del telefono (`MAX_TOOL_CONTENT`): le righe entrano finché c'è posto,
 * e almeno una entra sempre, così un cursore non ripete mai se stesso.
 */
/**
 * ⛔ Quarta revisione privacy 0.1.54: la riga sui file delle ALTRE chat. Il numero e al massimo 10 id, niente nomi: il nome lo
 * legge la persona sulla scheda, il fornitore sa soltanto che ce ne sono.
 */
const ID_DELLE_ALTRE_CHAT = 10
function rigaDelleAltreChat(ids: readonly string[], modo: 'elenco' | 'cercata'): string {
    if (ids.length === 0) return ''
    const quanti = ids.length === 1 ? '1 file' : `${ids.length} files`
    const mostrati = ids.slice(0, ID_DELLE_ALTRE_CHAT).map((id) => takeCodePoints(id, 128)).join(', ')
    const verbo = modo === 'cercata'
        ? (ids.length === 1 ? 'was not searched' : 'were not searched')
        : (ids.length === 1 ? 'is not listed' : 'are not listed')
    return `${quanti} from other chats ${verbo}: their names and text stay private. `
        + 'To use one, call library_read with its id; the person is asked first and may say no. '
        + `Ids: ${mostrati}${ids.length > ID_DELLE_ALTRE_CHAT ? ` (and ${ids.length - ID_DELLE_ALTRE_CHAT} more)` : ''}.`
}

function righeNelTetto(righe: readonly string[], riserva: number): number {
    let usati = riserva
    let quante = 0
    for (const riga of righe) {
        if (quante > 0 && usati + riga.length + 1 > MAX_TOOL_CONTENT) break
        usati += riga.length + 1
        quante += 1
    }
    return quante
}

const RISERVA_TESTATA_E_CODA = 900

export function createTalosReadTools(sources: TalosToolSources): TalosToolDefinition<never>[] {
    const cursoriLibreria = talosCursoriDiElenco('library_find', newTalosMobileId)
    const cursoriNote = talosCursoriDiElenco('notes_find', newTalosMobileId, false)
    const cursoriAttivita = talosCursoriDiElenco('tasks_find', newTalosMobileId, false)
    const cursoriMemorie = talosCursoriDiElenco('memory_find', newTalosMobileId, false)

    /*
     * ⭐ 0.1.54 (owner 10/12/2026): `library_list` + `library_search` diventano `library_find`, il nome, la descrizione
     * e lo schema del PC (`talosHarness.mjs`, `library_find`). Senza `query` elenca dal più aggiornato, con `query`
     * cerca per parole nel nome e nel testo (il nome conta di più). Il freno delle pagine è quello del PC
     * (`elencoPaginato.ts`): l'elenco «segui il next_page_token finché non è null» era il difetto BC-10 che il PC ha
     * chiuso.
     */
    const libraryFind = defineTalosTool({
        name: 'library_find',
        title: 'Find in the Library',
        description: 'Find the files in this project\'s Library, one line each with name, type, origin and the id. Without '
            + 'query: most recently updated first, to answer what/how many files there are. With query: by words in the name '
            + 'and the text (the name counts more), best matches first, with an excerpt. The first page already reports the '
            + 'TOTAL, so answer "how many" or "what is in there" from it alone. Paging past the first couple of pages of one '
            + 'listing is REFUSED unless you set browse_every_page, which you may do only when the person explicitly asked '
            + 'to see or act on EVERY entry; never page through the whole Library just to look around, and never because the '
            + 'conversation merely mentioned files.',
        action: 'read',
        input: z.object({
            query: z.string().optional().describe('Words to look for in file names and text. Omit to list.'),
            origin: z.enum(['all', 'uploaded', 'generated']).optional()
                .describe('How the file entered the Library. Default all.'),
            file_type: z.enum(['all', 'image', 'document', 'link']).optional()
                .describe('Images, ordinary documents, or archived web links. Default all.'),
            sort: z.enum(['recent', 'title']).optional().describe('Order when listing (default recent).'),
            ...PARAMETRI_ELENCO,
            browse_every_page: z.boolean().optional()
                .describe('Set true ONLY when the person explicitly asked to see or act on EVERY entry in the Library. It unlocks further pages of the same listing, up to a hard ceiling. Never set it to look around, to count files, or because the listing looked interesting.'),
        }),
        async run(input) {
            const query = (input.query ?? '').trim()
            const origin = input.origin ?? 'all'
            const fileType = input.file_type ?? 'all'
            const sort = input.sort ?? 'recent'
            const limit = input.limit ?? 20
            const detailed = input.response_format === 'detailed'
            const sfoglia = input.browse_every_page === true
            const firma = JSON.stringify([query, origin, fileType, query ? 'match' : sort])
            const apertura = cursoriLibreria.apri(input.cursor, firma, sfoglia)
            if (!apertura.permesso) {
                return { ok: false, content: apertura.messaggio, contentOrigin: 'user-direct', evidence: { listed: [], returned: 0 } }
            }

            const filtra = (lista: TalosLibraryListEntry[]) => lista
                .filter((entry) => origin === 'all' || entry.origin === origin)
                .filter((entry) => fileType === 'all' || entry.fileType === fileType)
            const entries = filtra(await sources.listLibraryEntries())
            const filtri = [origin !== 'all' ? `origin ${origin}` : '', fileType !== 'all' ? `type ${fileType}` : '']
                .filter(Boolean).join(', ')
            /*
             * ⛔ Quarta revisione (owner 11/12 00:05): i file delle altre chat si contano e si danno per id, MAI per nome. Un nome è
             * già contenuto («referto-oncologia-Rossi.pdf»): lo vede solo la persona, sulla scheda che si apre se il modello chiama
             * `library_read` con quell'id. Solo sulla prima pagina.
             */
            const altreChat = apertura.offset === 0 && sources.listOtherChatLibraryEntries
                ? filtra(await sources.listOtherChatLibraryEntries())
                : []

            if (!query) {
                const rigaAltre = rigaDelleAltreChat(altreChat.slice().sort(compareLibraryListEntries).map((entry) => entry.id), 'elenco')
                const ordinate = entries.slice().sort(sort === 'title'
                    ? (a, b) => a.displayName.localeCompare(b.displayName) || compareLibraryListEntries(a, b)
                    : compareLibraryListEntries)
                const righe = ordinate.slice(apertura.offset, apertura.offset + limit).map((entry) => [
                    `${takeCodePoints(entry.displayName, 256)} — ${entry.fileType} — ${entry.origin}`,
                    entry.originSessionTitle ? ` — from chat ${takeCodePoints(entry.originSessionTitle, 160)}` : '',
                    detailed ? ` — created ${takeCodePoints(entry.createdAt, 40)}, updated ${takeCodePoints(entry.updatedAt, 40)}` : '',
                    ` — id ${takeCodePoints(entry.id, 128)}`,
                ].join(''))
                const quante = righeNelTetto(righe, RISERVA_TESTATA_E_CODA)
                const servite = ordinate.slice(apertura.offset, apertura.offset + quante)
                if (servite.length === 0) {
                    const vuota = rigaAltre
                        ? (filtri ? `There are no Library files from this chat for those filters (${filtri}).` : 'There are no Library files from this chat.')
                        : (filtri ? `There are no Library files for those filters (${filtri}).` : 'The Library is empty.')
                    return {
                        ok: true,
                        content: [ordinate.length === 0 ? vuota : `No more Library files. Total: ${ordinate.length}.`, rigaAltre]
                            .filter(Boolean).join('\n'),
                        // Un elenco vuoto non ha portato dentro NIENTE.
                        contentOrigin: 'user-direct',
                        evidence: { listed: [], total_size: ordinate.length, returned: 0, other_chats: altreChat.length },
                    }
                }
                const fine = apertura.offset + servite.length
                const restanti = ordinate.length - fine
                const gettone = restanti > 0 ? cursoriLibreria.emetti(firma, fine, apertura.pagina) : null
                const testa = `Library: showing ${apertura.offset + 1}-${fine} of ${ordinate.length} files`
                    + `${filtri ? ` (${filtri})` : ''}, ${sort === 'title' ? 'by title' : 'most recently updated first'}.`
                return {
                    ok: true,
                    content: [testa, ...righe.slice(0, servite.length).map((riga) => `- ${riga}`),
                        ...cursoriLibreria.coda(apertura.pagina, restanti, gettone, sfoglia, 'origin/file_type'),
                        ...(rigaAltre ? [rigaAltre] : [])].join('\n'),
                    /*
                     * A8 — vale quanto l'elemento peggiore che ha davvero elencato: anche un NOME è un vettore, e lo
                     * sceglie chi ha prodotto il file.
                     */
                    contentOrigin: talosWorstOrigin(servite.map((entry) => talosOriginOfListEntry(entry.origin))),
                    evidence: { listed: servite.map((entry) => entry.id), total_size: ordinate.length, returned: servite.length, other_chats: altreChat.length },
                }
            }

            const ammessi = new Set(entries.map((entry) => entry.id))
            const docs = (await sources.listLibraryDocs()).filter((doc) => ammessi.has(doc.id))
            // rankLibraryDocs tiene le righe a punteggio zero come ripiego per il contesto; una RICERCA no: chiamare
            // «risultato» una foto che non c'entra è una prova inventata.
            const trovati: RankedLibraryDoc[] = rankLibraryDocs(docs, query).filter(({ score }) => score > 0)
            /*
             * ⛔ Sesta revisione (B3): le altre chat NON si confrontano con la ricerca. Dire quali file «combaciano» era un oracolo:
             * parola per parola il modello sapeva cosa c'è in un file che non ha il permesso di leggere. Al modello vanno il numero
             * e gli id, come senza ricerca; per sapere cosa c'è dentro chiama library_read, e la persona sceglie sulla scheda.
             */
            const rigaAltre = rigaDelleAltreChat(altreChat.slice().sort(compareLibraryListEntries).map((entry) => entry.id), 'cercata')
            const righe = trovati.slice(apertura.offset, apertura.offset + limit).map(({ doc }) => [
                `${takeCodePoints(doc.displayName, 256)} — ${doc.origin}`,
                doc.originSessionTitle ? ` — from chat ${takeCodePoints(doc.originSessionTitle, 160)}` : '',
                detailed ? ` — created ${takeCodePoints(doc.createdAt, 40)}` : '',
                ` — id ${takeCodePoints(doc.id, 128)}`,
                doc.text ? `: ${takeCodePoints(doc.text, 300)}` : '',
            ].join(''))
            const quante = righeNelTetto(righe, RISERVA_TESTATA_E_CODA)
            const servite = trovati.slice(apertura.offset, apertura.offset + quante)
            if (servite.length === 0) {
                return {
                    ok: true,
                    content: [trovati.length === 0
                        ? `No Library file ${rigaAltre ? 'from this chat ' : ''}matches "${takeCodePoints(query, 80)}". There ${entries.length === 1 ? 'is 1 file' : `are ${entries.length} files`} ${rigaAltre ? 'from this chat' : 'in all'}: library_find without query lists them.`
                        : `No more Library matches. Total matching files: ${trovati.length}.`, rigaAltre].filter(Boolean).join('\n'),
                    contentOrigin: 'user-direct',
                    evidence: { matched: [], matched_total: trovati.length, returned: 0 },
                }
            }
            sources.segnaLetti?.(servite.map(({ doc }) => doc))
            const fine = apertura.offset + servite.length
            const restanti = trovati.length - fine
            const gettone = restanti > 0 ? cursoriLibreria.emetti(firma, fine, apertura.pagina) : null
            return {
                ok: true,
                content: [
                    `Library: showing ${apertura.offset + 1}-${fine} of ${trovati.length} matching files, best matches first.`,
                    ...righe.slice(0, servite.length).map((riga) => `- ${riga}`),
                    ...cursoriLibreria.coda(apertura.pagina, restanti, gettone, sfoglia, 'more words in query'),
                    ...(rigaAltre ? [rigaAltre] : []),
                ].join('\n'),
                // A8 — qui torna TESTO estratto: vale quanto il peggiore dei documenti restituiti.
                contentOrigin: talosWorstOrigin(servite.map(({ doc }) => talosOriginOfListEntry(doc.origin))),
                evidence: { matched: servite.map(({ doc }) => doc.id), matched_total: trovati.length, returned: servite.length },
            }
        },
    })

    const libraryRead = defineTalosTool({
        name: 'library_read',
        title: 'Read a Library document',
        /*
         * La frase del PC (`talosHarness.mjs`, `library_read`), più UNA capacità che il PC non ha: sul telefono
         * un'immagine torna come immagine, da guardare. Togliere la seconda frase farebbe credere al modello che
         * una foto non si possa leggere.
         */
        description: 'Read one Library item by its id, as returned by library_find. Documents come back as text; an image comes back as an image for you to look at.',
        action: 'read',
        input: z.object({ id: z.string().min(1).describe('The file id from library_find.') }),
        /*
         * ⛔ Quarta e quinta revisione (owner 11/12): un id di un'altra chat apre la scheda «Usare «<nome>» dall'altra chat?». Il
         * gancio lo mette il cancello della Library (`toolset.ts`, `conIlCancello`) a questo e a ogni altro attrezzo che nomina
         * un file; il sì vale per questa chiamata e questo file (`altraChatConsentita`, messo dall'esecutore), mai per altri.
         */
        async run(input, context) {
            const doc = await sources.readLibraryDoc(input.id, { altraChatConsentita: context?.altraChatConsentita })
            if (!doc) return { ok: false, content: `No Library document has the id "${input.id}", or the person has not agreed to use it here.` }
            if (doc.fermata) return (await import('@/lib/chat/fotoFuori')).talosFotoFerma()

            if (doc.image) {
                // Handed over as a part on the next user turn, which is the one shape every provider accepts —
                // and it puts the picture in the conversation, so the user can see what the model was given.
                const mediaType = doc.image.mediaType === 'image/png'
                    || doc.image.mediaType === 'image/webp' ? doc.image.mediaType : 'image/jpeg'
                return {
                    ok: true,
                    content: `name: ${doc.name} — this is an image; it follows for you to look at.`,
                    images: [{
                        type: 'image' as const,
                        attachmentId: input.id,
                        name: doc.name,
                        mediaType,
                        base64: doc.image.base64,
                        sha256: '',
                    }],
                    contentOrigin: talosOriginOfVaultFile(doc.origin),
                    evidence: { id: input.id, origin: doc.origin ?? 'unknown' },
                }
            }

            return {
                ok: true,
                content: clip(`name: ${doc.name}

${doc.text}`),
                /*
                 * A8 — NON «la Libreria e' non attendibile», ma «QUESTO file
                 * viene da qui».
                 *
                 * E' il punto in cui la difesa smette di essere rumore: un
                 * documento caricato dall'utente non contamina piu' la
                 * conversazione, quindi la trifecta non si chiude su ogni
                 * lettura, quindi la conferma arriva quando serve davvero.
                 */
                contentOrigin: talosOriginOfVaultFile(doc.origin),
                evidence: { id: input.id, origin: doc.origin ?? 'unknown' },
            }
        },
    })
    const libraryFileOrigin = defineTalosTool({
        name: 'library_file_origin',
        title: 'Where a Library file came from',
        // La frase del PC (`talosHarness.mjs`, `library_file_origin`) parola per parola.
        description: 'Report where one Library file came from: whether it was generated or brought in, which model made it, when. Use it when asked who or what made a file, or whether a file is AI-generated. Ids come from library_find.',
        action: 'read',
        input: z.object({
            id: z.string().min(1).describe('The file id from library_find.'),
        }),
        async run(input, context) {
            const record = await sources.readFileOrigin(input.id, { altraChatConsentita: context?.altraChatConsentita })
            if (!record) return { ok: false, content: `No Library file has the id "${input.id}".` }

            const lines = [`name: ${takeCodePoints(record.name, 200)}`]
            if (record.origin === 'unknown') {
                // An honest answer IS an answer. Not a failure, and not a
                // sentence invented to fill the silence.
                lines.push('origin: not recorded')
                lines.push('This file predates the origin record, or it was made in a chat that keeps none.')
            } else {
                lines.push(`origin: ${record.origin}`)
                if (record.origin === 'generated') {
                    // Bounded and whitespace-collapsed like every sibling field.
                    // A model id is user-supplied (Model Lab accepts a manual
                    // one) and this output is a newline-delimited record the
                    // model is told to read as fact — an id containing a
                    // newline could forge an `origin:` or `from chat:` line
                    // about a file it does not describe.
                    lines.push(`made by: ${record.model ? takeCodePoints(record.model, 120) : 'an unrecorded model'}`)
                    lines.push(`provider: ${record.provider ? takeCodePoints(record.provider, 60) : 'not recorded'}`)
                }
                if (record.createdAt) lines.push(`created: ${takeCodePoints(record.createdAt, 40)}`)
                if (record.originSessionTitle) {
                    lines.push(`from chat: ${takeCodePoints(record.originSessionTitle, 160)}`)
                }
                if (record.sourceUrl) lines.push(`source: ${takeCodePoints(record.sourceUrl, 400)}`)
            }
            return {
                ok: true,
                content: lines.join('\n'),
                evidence: { id: input.id, origin: record.origin },
            }
        },
    })
    /*
     * ⭐ 0.1.54: `notes_list` → `notes_find`, `tasks_list` → `tasks_find`, `memory_search` → `memory_find` — nomi,
     * descrizioni e schemi del PC (`talosHarness.mjs`, sezione C5). Senza `query` elencano dal più aggiornato; con
     * `query` cercano per parole (ogni parola conta, accenti e maiuscole no), i migliori prima.
     */
    function trovaNellElenco<T extends { id: string }>(args: {
        voci: readonly T[]
        query: string
        titolo: (voce: T) => string
        testo: (voce: T) => string
        sort: 'recent' | 'title'
    }): T[] {
        const parole = talosParoleDellaRicerca(args.query)
        if (parole.length === 0) {
            return args.sort === 'title'
                ? args.voci.slice().sort((a, b) => args.titolo(a).localeCompare(args.titolo(b)))
                : args.voci.slice()
        }
        return args.voci
            .map((voce, indice) => ({ voce, indice, punti: talosPunteggioDiRicerca(parole, args.titolo(voce), args.testo(voce)) }))
            .filter((riga) => riga.punti > 0)
            .sort((a, b) => b.punti - a.punti || a.indice - b.indice)
            .map((riga) => riga.voce)
    }

    function paginaDiElenco<T extends { id: string; contentOrigin?: TalosContentOrigin }>(args: {
        nome: string
        cursori: ReturnType<typeof talosCursoriDiElenco>
        input: { query?: string; cursor?: string; limit?: number }
        firma: string
        voci: readonly T[]
        totaleSenzaRicerca: number
        riga: (voce: T) => string
        testa: (mostrate: number, totale: number) => string
        vuoto: string
        nessunRisultato: (inTutto: number) => string
    }) {
        const apertura = args.cursori.apri(args.input.cursor, args.firma, false)
        if (!apertura.permesso) {
            return { ok: false, content: apertura.messaggio, contentOrigin: 'user-direct' as const }
        }
        const limit = args.input.limit ?? 20
        const righe = args.voci.slice(apertura.offset, apertura.offset + limit).map(args.riga)
        const quante = righeNelTetto(righe, RISERVA_TESTATA_E_CODA)
        const servite = args.voci.slice(apertura.offset, apertura.offset + quante)
        if (servite.length === 0) {
            return {
                ok: true,
                content: args.voci.length > 0
                    ? `No more entries. Total: ${args.voci.length}.`
                    : (args.input.query ?? '').trim()
                        ? args.nessunRisultato(args.totaleSenzaRicerca)
                        : args.vuoto,
                contentOrigin: 'user-direct' as const,
                evidence: { listed: [], returned: 0, total: args.voci.length },
            }
        }
        const fine = apertura.offset + servite.length
        const restanti = args.voci.length - fine
        const gettone = restanti > 0 ? args.cursori.emetti(args.firma, fine, apertura.pagina) : null
        return {
            ok: true,
            content: clip([
                args.testa(servite.length, args.voci.length),
                ...righe.slice(0, servite.length).map((riga) => `- ${riga}`),
                ...args.cursori.coda(apertura.pagina, restanti, gettone, true, (args.input.query ?? '').trim() ? null : 'a query'),
            ].join('\n')),
            // A8 — vale quanto la riga peggiore fra quelle elencate.
            contentOrigin: talosWorstOrigin(servite.map((voce) => voce.contentOrigin ?? TALOS_CONTENT_ORIGIN_FALLBACK)),
            evidence: { listed: servite.map((voce) => voce.id), returned: servite.length, total: args.voci.length },
        }
    }

    const notesFind = defineTalosTool({
        name: 'notes_find',
        title: 'Find notes',
        description: 'Find the user\'s notes, one line each with an excerpt and the id. Without query: most recently updated first. With query: by words (each word counts; accents and case do not matter), best matches first.',
        action: 'read',
        input: z.object({
            query: z.string().optional().describe('Words to look for in titles and text. Omit to list.'),
            sort: z.enum(['recent', 'title']).optional().describe('Order when listing (default recent).'),
            ...PARAMETRI_ELENCO,
        }),
        async run(input) {
            const tutte = await sources.listNotes()
            const query = (input.query ?? '').trim()
            const voci = trovaNellElenco({ voci: tutte, query, sort: input.sort ?? 'recent', titolo: (n) => n.title, testo: (n) => n.content })
            const detailed = input.response_format === 'detailed'
            return paginaDiElenco({
                nome: 'notes_find',
                cursori: cursoriNote,
                input,
                firma: JSON.stringify([query, input.sort ?? 'recent']),
                voci,
                totaleSenzaRicerca: tutte.length,
                riga: (note) => `${note.title}: ${note.content.slice(0, 200)}${detailed ? ` — updated ${note.updated_at}` : ''} — id ${note.id}`,
                testa: (mostrate, totale) => query
                    ? `Notes: showing ${mostrate} of ${totale} matches, best matches first.`
                    : `Notes: showing ${mostrate} of ${totale}, ${input.sort === 'title' ? 'by title' : 'most recently updated first'}.`,
                vuoto: 'There are no notes.',
                nessunRisultato: (inTutto) => inTutto > 0
                    ? `No note matches those words. There ${inTutto === 1 ? 'is 1 note' : `are ${inTutto} notes`} in all: notes_find without query lists them.`
                    : 'There are no notes.',
            })
        },
    })

    const tasksFind = defineTalosTool({
        name: 'tasks_find',
        title: 'Find tasks',
        description: 'Find the user\'s tasks, one line each with status, title and the id. Without query: most recently updated first. With query: by words in title and detail (each word counts), best matches first.',
        action: 'read',
        input: z.object({
            query: z.string().optional().describe('Words to look for. Omit to list.'),
            status: z.enum(['all', 'open', 'todo', 'doing', 'done']).optional().describe('open = todo and doing. Default all.'),
            sort: z.enum(['recent', 'title']).optional().describe('Order when listing (default recent).'),
            ...PARAMETRI_ELENCO,
        }),
        async run(input) {
            const tutte = await sources.listTasks()
            const status = input.status ?? 'all'
            const filtrate = tutte.filter((task) => status === 'all'
                || (status === 'open' ? task.status !== 'done' : task.status === status))
            const query = (input.query ?? '').trim()
            const voci = trovaNellElenco({ voci: filtrate, query, sort: input.sort ?? 'recent', titolo: (t) => t.title, testo: (t) => t.description ?? '' })
            return paginaDiElenco({
                nome: 'tasks_find',
                cursori: cursoriAttivita,
                input,
                firma: JSON.stringify([query, status, input.sort ?? 'recent']),
                voci,
                totaleSenzaRicerca: filtrate.length,
                /*
                 * L'id in coda e non in testa: la riga si legge come una lista di cose da fare, e l'identificativo
                 * serve solo a chi deve agirci (stesso formato del PC, `formattaListaAttivita`).
                 */
                riga: (task) => `[${task.status}] ${task.title} (${task.priority})`
                    + (task.description ? ` — ${task.description.slice(0, 160)}` : '')
                    + ` — id ${task.id}`,
                testa: (mostrate, totale) => query
                    ? `Tasks: showing ${mostrate} of ${totale} matches, best matches first.`
                    : `Tasks: showing ${mostrate} of ${totale}, ${input.sort === 'title' ? 'by title' : 'most recently updated first'}.`,
                vuoto: 'There are no matching tasks.',
                nessunRisultato: (inTutto) => inTutto > 0
                    ? `No task matches those words. There ${inTutto === 1 ? 'is 1 task' : `are ${inTutto} tasks`} for that status: tasks_find without query lists them.`
                    : 'There are no matching tasks.',
            })
        },
    })

    const memoryFind = defineTalosTool({
        name: 'memory_find',
        title: 'Find in memory',
        description: 'Find what the user asked TALOS to remember, one line each with the full text and the id. Without query: most recently updated first. With query: by words (each word counts), best matches first. Use it when the user asks what TALOS remembers, or before updating or deleting a memory.',
        action: 'read',
        input: z.object({
            query: z.string().optional().describe('Words to look for in titles and text. Omit to list.'),
            kind: z.enum(['preference', 'project_fact', 'procedure', 'policy_note']).optional().describe('Only memories of this kind.'),
            sort: z.enum(['recent', 'title']).optional().describe('Order when listing (default recent).'),
            ...PARAMETRI_ELENCO,
        }),
        async run(input) {
            const tutte = (await sources.listMemories()).filter((memory) => !input.kind || memory.kind === input.kind)
            const query = (input.query ?? '').trim()
            const voci = trovaNellElenco({ voci: tutte, query, sort: input.sort ?? 'recent', titolo: (m) => m.title, testo: (m) => m.content })
            const detailed = input.response_format === 'detailed'
            return paginaDiElenco({
                nome: 'memory_find',
                cursori: cursoriMemorie,
                input,
                firma: JSON.stringify([query, input.kind ?? '', input.sort ?? 'recent']),
                voci,
                totaleSenzaRicerca: tutte.length,
                /*
                 * A8, e qui pesa più che altrove: ciò che sta in memoria il modello lo rilegge da solo in ogni
                 * conversazione futura, quindi la provenienza viaggia con ogni riga. L'id in coda (PC,
                 * `formattaRicercaMemoria`): memory_update e memory_delete lo chiedono.
                 */
                riga: (memory) => `${memory.title}: ${memory.content.slice(0, 300)}${detailed ? ` — ${memory.kind}, updated ${memory.updated_at}` : ''} — id ${memory.id}`,
                testa: (mostrate, totale) => query
                    ? `Memory: showing ${mostrate} of ${totale} matches.`
                    : `Memory: showing ${mostrate} of ${totale}, most recently updated first.`,
                vuoto: 'Nothing is remembered yet.',
                nessunRisultato: (inTutto) => inTutto > 0
                    ? `No memory matches those words. There ${inTutto === 1 ? 'is 1 memory' : `are ${inTutto} memories`} in all: memory_find shows ${inTutto === 1 ? 'it' : 'them'}.`
                    : 'Nothing is remembered yet.',
            })
        },
    })

    const timeNow = defineTalosTool({
        name: 'time_now',
        title: 'Current date and time',
        // 0.1.54 (owner 10/12/2026): la descrizione del PC (`talosHarness.mjs`, `time_now`) parola per parola; la risposta era già la stessa.
        description: 'The current local date and time on this machine — weekday spelled out, IANA timezone '
            + 'name, and an ISO 8601 timestamp. Use it instead of computing or guessing today\'s date.',
        action: 'read',
        input: z.object({}),
        async run() {
            /*
             * ⛔⛔⛔ IL GIORNO DELLA SETTIMANA SI DICE, non si fa dedurre — e il
             * fuso è quello del TELEFONO, non UTC.
             *
             * ## Il difetto, misurato sul Pad il 2026-08-14
             *
             * «cosa ho in programma questo weekend?» → «Oggi è **giovedì** 14
             * agosto. Il weekend è sabato 16 e domenica 17». Era **venerdì**,
             * e il weekend era sabato 15. Gli eventi che ha elencato erano
             * giusti, le **date** con cui li ha etichettati no.
             *
             * ## Due cause, nella stessa riga
             *
             * 1. Si rendeva `toISOString()`, cioè **UTC**, mentre la
             *    descrizione prometteva «local». A Roma d'estate sono due ore
             *    di differenza: **fra mezzanotte e le 2 il giorno era ancora
             *    quello prima**, per ogni domanda che parla di «oggi».
             * 2. Il nome del giorno non c'era, quindi il modello lo calcolava —
             *    e calcolare che giorno della settimana cade una data è
             *    esattamente il genere di cosa in cui un modello sbaglia in
             *    silenzio.
             *
             * ⇒ Si dice tutto: data locale, ora, **giorno della settimana** e
             * **fuso**. Costa una riga e toglie una deduzione.
             *
             * ⛔ `sources.now()` resta la fonte — è iniettabile e i test la
             * fissano. Qui si cambia solo COME si racconta.
             */
            const adesso = new Date(sources.now())
            const fuso = Intl.DateTimeFormat().resolvedOptions().timeZone
            const locale = adesso.toLocaleString('en-GB', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            })
            return { ok: true, content: `${locale} (${fuso}). ISO: ${sources.now()}` }
        },
    })

    return [
        libraryFind,
        libraryRead,
        libraryFileOrigin,
        notesFind,
        tasksFind,
        memoryFind,
        timeNow,
    ] as TalosToolDefinition<never>[]
}
