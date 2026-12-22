import { z } from 'zod'
import { defineTalosTool, type TalosToolDefinition } from '@/lib/tools/registry'
import {
    talosResearchCardOf,
    type TalosResearchBucket,
} from '@/lib/research/researchCard'
import type { TalosResearchRun } from '@/lib/research/researchRun'
import { newTalosMobileId } from '@/lib/mobileIds'
import { TALOS_RESEARCH_CONTROL_AZIONE_SBAGLIATA, talosEInternoDiResearchControl } from '@/lib/tools/chiamataDelModello'
import {
    TALOS_DESCRIZIONI_ELENCO,
    talosCursoriDiElenco,
    talosParoleDellaRicerca,
    talosPunteggioDiRicerca,
} from '@/lib/tools/elencoPaginato'

/**
 * «Che ricerche ho fatto?» — la domanda che la chat non sapeva rispondere.
 *
 * Owner 2026-08-03: «per concludere il blocco research dobbiamo fare la stessa
 * cosa che abbiamo fatto per la libreria … chiedendo alla chat quali sono le
 * mie ricerche. **Non dobbiamo inventarci nulla**, mi raccomando.»
 *
 * E infatti non si inventa: la forma e' quella di `library_list` — filtri
 * dichiarati, pagina piccola, un `next_page_token` opaco — perche' un modello
 * che ha imparato a sfogliare la Libreria deve poter sfogliare le ricerche
 * senza imparare una seconda grammatica.
 *
 * ## I due metodi che NON vanno confusi
 *
 * Owner, subito dopo: «mi raccomando **non mi schiamo i due metodi**. La
 * Libreria deve rispondere ai prompt riguardo alla libreria, e quelli della
 * ricerca… quelli della ricerca. Sembra una cosa scontata, ma non lo e'.»
 *
 * Non lo e' davvero, perche' **i rapporti di ricerca SONO file di Libreria**:
 * `library_list` li elenca, e li elenca come documenti. Quindi le descrizioni
 * qui sotto dicono per differenza quando usare l'uno e quando l'altro — e' la
 * sola cosa che impedisce al modello di rispondere «che ricerche ho fatto»
 * sfogliando la Libreria e trovando anche le ricette della spesa.
 */

export interface TalosResearchToolSources {
    /** Le esecuzioni, dalla stessa fonte che alimenta la stazione. */
    list(): Promise<readonly TalosResearchRun[]>
    /** Se una sta girando adesso: il giornale non lo sa, il registro si'. */
    isRunning(id: string): boolean
    /**
     * Avvia e torna SUBITO con l'id, come fa la stazione.
     *
     * ⛔ Non aspetta la fine, ed e' l'unica scelta possibile: una ricerca dura
     * minuti, e un tool che restituisce fra dieci minuti tiene occupato il giro
     * di conversazione per tutto quel tempo — la chat sembrerebbe bloccata e il
     * modello non potrebbe dire nemmeno «l'ho avviata».
     */
    start(input: { question: string, depth: 'quick' | 'deep' | 'exhaustive' }): Promise<{ id: string }>
    /** Il rapporto, gia' ridotto a testo. `null` se non c'e' o non si legge. */
    report(runId: string): Promise<string | null>
    /** L'etichetta mostrata nell'elenco. `null` rimette la domanda. */
    rename(runId: string, title: string | null): Promise<void>
    /** Ferma e tiene tutto: si riprende. */
    pause(runId: string): Promise<void>
    /** Riprende una ricerca messa in pausa. */
    resume(runId: string): Promise<void>
    /** Ferma per sempre. Cio' che e' stato raccolto resta leggibile. */
    cancel(runId: string): Promise<void>
    /** Elimina la ricerca e i dossier che ha scritto. */
    remove(runId: string): Promise<void>
}

const DEPTHS = ['quick', 'deep', 'exhaustive'] as const

/** L'assenza si dice per quello che e', o il modello riprova identico. */
function mancante(id: string) {
    return {
        ok: false as const,
        content: 'There is no research with that id. Call research_find to see the current ones.',
        evidence: { error_code: 'TALOS_RESEARCH_NOT_FOUND', id },
    }
}

function fallito(code: string, message: string, failure: unknown) {
    return {
        ok: false as const,
        content: message,
        evidence: {
            error_code: code,
            detail: failure instanceof Error ? failure.message : String(failure),
        },
    }
}

/** Il vocabolario della stazione, non uno nuovo: sono le stesse linguette. */
/** Gli stati del PC (`research_find`); `no_report` è la linguetta `unfinished` della stazione. */
const STATI = ['all', 'running', 'paused', 'done', 'no_report', 'cancelled', 'failed'] as const

function riga(card: {
    id: string
    question: string
    bucket: TalosResearchBucket
    startedAt: string
    done: number
    total: number
}, dettagli = false): string {
    const avanzamento = card.total > 0 ? ` ${card.done}/${card.total}` : ''
    // La parola del PC; sul telefono una ricerca senza rapporto si può anche riprendere.
    const stato = card.bucket === 'unfinished' ? 'no_report, can be resumed' : card.bucket
    const giorno = dettagli ? card.startedAt : card.startedAt.slice(0, 10)
    return `${card.question} — ${stato}${avanzamento} — ${giorno} — id ${card.id}`
}

export function createTalosResearchTools(
    sources: TalosResearchToolSources,
): TalosToolDefinition<never>[] {
    const cursori = talosCursoriDiElenco('research_find', newTalosMobileId)
    return [
        /*
         * ⭐ 0.1.54 (owner 10/12/2026): `research_list` → `research_find`, nome, descrizione e schema del PC
         * (`talosHarness.mjs`, `research_find`). Il freno delle pagine è quello del PC (`elencoPaginato.ts`).
         *
         * ⛔ Lo stato `no_report` del PC è la linguetta `unfinished` della stazione del telefono: una ricerca finita
         * senza rapporto. Sul telefono quelle si possono anche riprendere, e la riga lo dice.
         */
        defineTalosTool({
            name: 'research_find',
            title: 'Find deep researches',
            description: 'Find the deep researches run on this project, one line each with how it ended, the day it started and the id '
                + 'for research_read. Without query: most recently started first; with query: by words in title and question. Use '
                + 'it whenever the user asks about their researches. Do NOT use the Library for that: research reports are saved '
                + 'there too, mixed with every other document, and it cannot say whether a research finished, was paused or failed. '
                + 'The first page reports the total: do not keep paging unless the person explicitly asked for every entry.',
            action: 'read',
            input: z.object({
                query: z.string().optional().describe('Words to look for in titles and questions. Omit to list.'),
                status: z.enum(STATI).optional()
                    .describe('`running` and `paused` are the ones still worth acting on. Default all.'),
                since: z.string().optional().describe('Only runs started on or after this day (YYYY-MM-DD).'),
                until: z.string().optional().describe('Only runs started on or before this day (YYYY-MM-DD).'),
                sort: z.enum(['recent', 'title']).optional().describe('Order when listing (default recent).'),
                limit: z.number().int().min(1).max(100).optional().describe(TALOS_DESCRIZIONI_ELENCO.limit),
                cursor: z.string().min(1).max(128).optional().describe(TALOS_DESCRIZIONI_ELENCO.cursor),
                response_format: z.enum(['concise', 'detailed']).optional().describe(TALOS_DESCRIZIONI_ELENCO.response_format),
                browse_every_page: z.boolean().optional()
                    .describe('Set true only when the person explicitly asked to see or act on every research entry.'),
            }),
            async run(input) {
                const query = (input.query ?? '').trim()
                const status = input.status ?? 'all'
                const sort = input.sort ?? 'recent'
                const sfoglia = input.browse_every_page === true
                const firma = JSON.stringify([query, status, input.since ?? '', input.until ?? '', query ? 'match' : sort])
                const apertura = cursori.apri(input.cursor, firma, sfoglia)
                if (!apertura.permesso) {
                    return { ok: false, content: apertura.messaggio, evidence: { listed: [], returned: 0 } }
                }
                let runs: readonly TalosResearchRun[]
                try {
                    runs = await sources.list()
                } catch {
                    return {
                        ok: false,
                        content: 'The research journal could not be read on this device.',
                        evidence: { error_code: 'TALOS_RESEARCH_LIST_UNAVAILABLE' },
                    }
                }

                const cards = runs.map((run) => talosResearchCardOf(run, {
                    isRunning: sources.isRunning(run.id),
                    standing: null,
                }))
                const linguetta = status === 'no_report' ? 'unfinished' : status
                const filtrate = cards
                    .filter((card) => linguetta === 'all' || card.bucket === linguetta)
                    .filter((card) => !input.since || card.startedAt.slice(0, 10) >= input.since)
                    .filter((card) => !input.until || card.startedAt.slice(0, 10) <= input.until)
                const parole = talosParoleDellaRicerca(query)
                const ordinate = parole.length > 0
                    ? filtrate
                        .map((card) => ({ card, punti: talosPunteggioDiRicerca(parole, card.question, card.question) }))
                        .filter((voce) => voce.punti > 0)
                        .sort((a, b) => b.punti - a.punti || b.card.startedAt.localeCompare(a.card.startedAt))
                        .map((voce) => voce.card)
                    // Le piu' recenti per prime: «che ricerche ho fatto» quasi sempre vuol dire «le ultime».
                    : [...filtrate].sort(sort === 'title'
                        ? (a, b) => a.question.localeCompare(b.question)
                        : (a, b) => b.startedAt.localeCompare(a.startedAt))

                if (ordinate.length === 0) {
                    // «Nessuna» e «nessuna di quel tipo» sono frasi diverse, e dire la prima quando vale la seconda
                    // manda a rifare una ricerca che esiste gia'.
                    return {
                        ok: true,
                        content: cards.length === 0
                            ? 'No deep research has been run on this device yet.'
                            : `No research matches those filters, though ${cards.length === 1 ? '1 exists' : `${cards.length} exist`}: research_find without filters lists them.`,
                        evidence: { listed: [], returned: 0, total: cards.length },
                    }
                }
                const limit = input.limit ?? 20
                const pagina = ordinate.slice(apertura.offset, apertura.offset + limit)
                if (pagina.length === 0) {
                    return {
                        ok: true,
                        content: `No more researches. Total: ${ordinate.length}.`,
                        evidence: { listed: [], returned: 0, total: ordinate.length },
                    }
                }
                const fine = apertura.offset + pagina.length
                const restanti = ordinate.length - fine
                const gettone = restanti > 0 ? cursori.emetti(firma, fine, apertura.pagina) : null
                const dettagli = input.response_format === 'detailed'
                return {
                    ok: true,
                    content: [
                        parole.length > 0
                            ? `Researches: showing ${apertura.offset + 1}-${fine} of ${ordinate.length} matches, best matches first.`
                            : `Researches: showing ${apertura.offset + 1}-${fine} of ${ordinate.length}, ${sort === 'title' ? 'by title' : 'most recently started first'}.`,
                        ...pagina.map((card) => `- ${riga(card, dettagli)}`),
                        ...cursori.coda(apertura.pagina, restanti, gettone, sfoglia, 'status/since/until'),
                    ].join('\n'),
                    evidence: {
                        listed: pagina.map((card) => card.id),
                        returned: pagina.length,
                        total: ordinate.length,
                    },
                }
            },
        }) as TalosToolDefinition<never>,

        defineTalosTool({
            name: 'research_start',
            title: 'Start a deep research',
            /**
             * ⛔ La descrizione deve distinguerlo da `web_search`, ed e' la
             * riga che decide se questo tool serve o fa danni: una ricerca
             * approfondita costa minuti e chiamate a pagamento, e usarla per
             * «che tempo fa» sarebbe sprecare entrambi.
             */
            description: [
                // ⭐ 0.1.54: la frase del PC (`talosHarness.mjs`, `research_start`) parola per parola.
                'Start a deep research: TALOS searches the web, reads the sources and writes a report.',
                'It takes MINUTES and spends real search credit. Use it only when the user asks to investigate,',
                'compare or produce a documented answer — "research this", "dig into", "write me a report on".',
                'A question about research is not a request.',
                'For a single fact or a quick check, use web_search instead: it answers in seconds and costs',
                'almost nothing. This returns as soon as the research has started, not when it is finished — tell',
                'the user it is running and that they can ask about it later (research_find, research_read).',
            ].join(' '),
            action: 'write',
            /*
             * ⛔ Anche `outbound`, e non e' una formalita': avviare una ricerca
             * manda la DOMANDA a un motore di ricerca esterno. Chi ha messo i
             * permessi di rete su «chiedi» deve essere chiesto qui, non
             * scoprire dopo che la sua domanda e' uscita dal dispositivo.
             */
            requiredActions: ['outbound'],
            input: z.object({
                question: z.string().min(1).max(500)
                    .describe('What to investigate, as a question (1-500 characters). This is also the name the research will carry until renamed.'),
                depth: z.enum(DEPTHS).default('deep')
                    .describe('quick = a few searches, a short report; deep = the usual, several angles (default); exhaustive = many angles, cross-checked, much slower. Do not choose exhaustive unless the user asked for thoroughness.'),
            }),
            async run(input) {
                try {
                    const { id } = await sources.start({
                        question: input.question.trim(),
                        depth: input.depth,
                    })
                    return {
                        ok: true,
                        content: `Started the research «${input.question.trim()}» (id ${id}). `
                            + 'It runs in the background and keeps going even if the app is closed.',
                        evidence: { id, depth: input.depth },
                        /*
                         * ⛔ Il genere dice «avviata», non «fatta»: questa
                         * ricerca gira in sottofondo per minuti e la scheda la
                         * si guarda mentre sta ancora lavorando. Chiamarla
                         * «Ricerca» e basta suggerirebbe che ci sia già un
                         * rapporto da leggere, che è precisamente la cosa che
                         * non c'è ancora.
                         */
                        scheda: {
                            tipo: 'creato' as const,
                            titolo: input.question.trim(),
                            genere: 'Ricerca avviata',
                            dettaglio: input.depth,
                            dove: `/research/${id}`,
                        },
                    }
                } catch (failure) {
                    return fallito('TALOS_RESEARCH_START_FAILED', 'That research could not be started on this device.', failure)
                }
            },
        }) as TalosToolDefinition<never>,

        defineTalosTool({
            name: 'research_read',
            title: 'Read a research report',
            /*
             * La frase del PC, più UNA capacità che il PC non ha: sul telefono il rapporto porta le affermazioni con la
             * verifica di ciascuna (`researchCard`, giudice delle affermazioni). Senza, il modello non saprebbe di poterle citare.
             */
            description: 'Read the report a finished deep research wrote. Use this when the user asks what a research found — do not answer from the title alone, which says what was asked and not what was learnt. On this device the report also lists its claims and how each one was verified.',
            action: 'read',
            input: z.object({
                id: z.string().min(1).describe('The research id, from research_find.'),
            }),
            async run(input) {
                let testo: string | null
                try {
                    testo = await sources.report(input.id)
                } catch (failure) {
                    return fallito('TALOS_RESEARCH_READ_FAILED', 'That report could not be read on this device.', failure)
                }
                if (testo === null) {
                    /*
                     * Tre casi diversi che qui arrivano identici — non c'e', non
                     * ha finito, non si legge — e dirne uno solo manderebbe a
                     * rifare una ricerca che magari sta ancora girando. Quindi
                     * si dice cosa fare, non cosa e' successo.
                     */
                    return {
                        ok: false,
                        content: 'There is no readable report for that research: it may still be running, '
                            + 'or it may have stopped before writing one. Call research_find to see how it ended.',
                        evidence: { error_code: 'TALOS_RESEARCH_REPORT_UNAVAILABLE', id: input.id },
                    }
                }
                return { ok: true, content: testo, evidence: { id: input.id } }
            },
        }) as TalosToolDefinition<never>,

        defineTalosTool({
            name: 'research_rename',
            title: 'Rename a research',
            description: [
                'Change the label a research carries in the list.',
                'This changes the name only — it does not change what was investigated or re-run anything.',
            ].join(' '), // la frase del PC, parola per parola
            action: 'write',
            input: z.object({
                id: z.string().min(1).describe('The research id, from research_find.'),
                title: z.string().min(1).max(200).nullable()
                    .describe('The new label (1-200 characters). Send null to go back to showing the original question.'),
            }),
            async run(input) {
                try {
                    await sources.rename(input.id, input.title === null ? null : input.title.trim())
                    return {
                        ok: true,
                        content: input.title === null
                            ? 'That research shows its question again.'
                            : `Renamed that research to «${input.title.trim()}».`,
                        evidence: { id: input.id, title: input.title },
                    }
                } catch (failure) {
                    return failure instanceof Error && failure.message.includes('NOT_FOUND')
                        ? mancante(input.id)
                        : fallito('TALOS_RESEARCH_RENAME_FAILED', 'That research could not be renamed.', failure)
                }
            },
        }) as TalosToolDefinition<never>,

        defineTalosTool({
            name: 'research_pause',
            title: 'Pause a research',
            /**
             * ⛔ Separato da `research_cancel` e non un `mode` dentro un tool
             * solo: «mettila in pausa» e «annullala» sono due intenzioni che una
             * persona esprime in modo diverso, e un tool che chiede quale delle
             * due sceglierebbe male proprio quando conta — annullare non si
             * disfa. Stessa ragione per cui `tasks_complete` esiste accanto a
             * `tasks_update`.
             */
            description: [
                'Stop a running research, keeping everything it has collected so far. It can be resumed later with research_resume.',
                'Use this when the user wants it to stop for now. If they want it stopped for good, use research_cancel.',
            ].join(' '),
            action: 'write',
            input: z.object({
                id: z.string().min(1).describe('The research id, from research_find.'),
            }),
            async run(input) {
                try {
                    await sources.pause(input.id)
                    return {
                        ok: true,
                        content: 'That research is paused. Everything it collected is kept, and it can be resumed.',
                        evidence: { id: input.id },
                    }
                } catch (failure) {
                    return failure instanceof Error && failure.message.includes('NOT_FOUND')
                        ? mancante(input.id)
                        : fallito('TALOS_RESEARCH_PAUSE_FAILED', 'That research could not be paused.', failure)
                }
            },
        }) as TalosToolDefinition<never>,

        defineTalosTool({
            name: 'research_resume',
            title: 'Resume a research',
            description: [
                'Carry on a research that was paused or left unfinished, from where it stopped.',
                'The ones worth resuming show as paused or unfinished.',
                'It does not start over — what was already collected is not searched again.',
            ].join(' '),
            action: 'write',
            // Riprendere significa continuare a cercare: esce dal dispositivo
            // come l'avvio, e chiede lo stesso permesso.
            requiredActions: ['outbound'],
            input: z.object({
                id: z.string().min(1).describe('The research id, from research_find.'),
            }),
            async run(input) {
                try {
                    await sources.resume(input.id)
                    return {
                        ok: true,
                        content: 'That research is running again, from where it had stopped.',
                        evidence: { id: input.id },
                    }
                } catch (failure) {
                    return failure instanceof Error && failure.message.includes('NOT_FOUND')
                        ? mancante(input.id)
                        : fallito('TALOS_RESEARCH_RESUME_FAILED', 'That research could not be resumed.', failure)
                }
            },
        }) as TalosToolDefinition<never>,

        defineTalosTool({
            name: 'research_cancel',
            title: 'Stop a research for good',
            description: [
                'Stop a research for good. What it already collected stays readable; nothing more is searched or paid for.',
                'Prefer research_pause when the user only wants it to stop for now: a cancelled research cannot be resumed.',
            ].join(' '),
            action: 'write',
            input: z.object({
                id: z.string().min(1).describe('The research id, from research_find.'),
            }),
            async run(input) {
                try {
                    await sources.cancel(input.id)
                    return {
                        ok: true,
                        content: 'That research is stopped for good. What it collected is still readable.',
                        evidence: { id: input.id },
                    }
                } catch (failure) {
                    return failure instanceof Error && failure.message.includes('NOT_FOUND')
                        ? mancante(input.id)
                        : fallito('TALOS_RESEARCH_CANCEL_FAILED', 'That research could not be stopped.', failure)
                }
            },
        }) as TalosToolDefinition<never>,

        defineTalosTool({
            name: 'research_delete',
            title: 'Delete a research',
            description: [
                // La frase del PC (`talosHarness.mjs`, `research_delete`) parola per parola.
                'Delete a research and the report it wrote, permanently.',
                'Say which one you are about to delete before doing it.',
                'Prefer research_control with action "cancel" for one that is merely unwanted: a stopped research is still a record, a deleted one is gone along with its report.',
            ].join(' '),
            action: 'write',
            input: z.object({
                id: z.string().min(1).describe('The research id, from research_find.'),
            }),
            async run(input) {
                try {
                    await sources.remove(input.id)
                    return {
                        ok: true,
                        content: 'That research and its report have been deleted.',
                        evidence: { id: input.id },
                    }
                } catch (failure) {
                    return failure instanceof Error && failure.message.includes('NOT_FOUND')
                        // Gia' assente e' l'esito voluto, ottenuto da altri.
                        ? {
                            ok: true,
                            content: 'There was no research with that id — nothing to delete.',
                            evidence: { id: input.id, already_absent: true },
                        }
                        : fallito('TALOS_RESEARCH_DELETE_FAILED', 'That research could not be deleted.', failure)
                }
            },
        }) as TalosToolDefinition<never>,
    ]
}

/**
 * ⭐ 0.1.54 — `research_control`, come lo vede il MODELLO (nome, descrizione e schema del PC, `talosHarness.mjs`).
 *
 * ⛔ Non si esegue mai da sé: all'ingresso del dispatch `talosChiamataDalModello` (`chiamataDelModello.ts`) lo traduce in
 * `research_pause` / `research_resume` / `research_cancel`. Così interruttori, permessi (riprendere esce dal telefono,
 * fermare no), consensi salvati ed etichette restano azione per azione, come sul PC («permesso, hook, ricevuta firmata,
 * catena di sicurezza e Piano restano quelli di sempre, azione per azione»).
 */
const RESEARCH_CONTROL = defineTalosTool({
    name: 'research_control',
    title: 'Pause, resume or stop a research',
    description: 'Pause, resume or cancel one deep research. pause: it stops for now and keeps everything it collected; it can be '
        + 'resumed later. resume: a paused research carries on from where it stopped (the ones worth resuming show as paused). '
        + 'cancel: it stops for good; what it collected stays readable, nothing more is searched or paid for, and it cannot be '
        + 'resumed, so prefer pause when the user only wants it to stop for now.',
    action: 'write',
    input: z.object({
        id: z.string().min(1).describe('The research id, from research_find.'),
        action: z.enum(['pause', 'resume', 'cancel']),
    }),
    async run() {
        return { ok: false, content: TALOS_RESEARCH_CONTROL_AZIONE_SBAGLIATA }
    },
}) as TalosToolDefinition<never>

/**
 * Gli strumenti come li vede il modello: i tre interni di `research_control` diventano UNO, al posto del primo che
 * compare, e solo se almeno uno è offerto (un'azione spenta dalla persona resta spenta: la sua chiamata tradotta
 * trova il cancello di sempre). Tutto il resto, e l'ordine, restano.
 */
export function talosStrumentiPerIlModello<T extends { name: string }>(offerti: readonly T[]): T[] {
    const esposti: T[] = []
    let messo = false
    for (const tool of offerti) {
        if (!talosEInternoDiResearchControl(tool.name)) {
            esposti.push(tool)
        } else if (!messo) {
            esposti.push(RESEARCH_CONTROL as unknown as T)
            messo = true
        }
    }
    return esposti
}
