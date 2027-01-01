/**
 * ⭐ «Riepilogo dei passi» (owner 08/12/2026 13:06, riga 300; bozzetto `TELEFONO-RIEPILOGO-PASSI-0812.html`, approvato).
 *
 * The steps of a turn — tool calls, the reasoning between them, approved plans — no longer fill the chat: they collapse into ONE
 * pill under the reply, and a tap opens a sheet with the whole timeline. This module turns what the phone ALREADY receives (the
 * turn's `TalosVoceDelBlocco` list, i.e. `talos_sequenza` for a saved message and the live boundaries while it streams) into the
 * steps the pill and the sheet draw. Nothing new is stored and nothing is asked of the server.
 *
 * What is computed here because no event carries it:
 *   · the +N/−N of a file step: `scrivi` counts the lines it wrote; `file_edit` diffs `old_string` against `new_string` line by
 *     line after trimming the lines they share (Codex `tui/src/diff_render.rs:305-345` counts per file the same way). An overwrite
 *     by `scrivi` has no −N: the old content is not in the event.
 *   · the exit status of a command, read from the kernel's own header (`leggiEsitoComandoR4`).
 *   · the pill's sentence: the last step plus the other kinds of work, as Hermes `run-summary.ts:192` (`summarizeToolRun`) and the
 *     DeepSeek harness `ui-chat/src/client/chat/step-process.ts:23-44` compose a closed group's title.
 *
 * Arguments are masked with the PC's secret masks BEFORE anything is read from them (`oscuraPerStruttura`, the same masks of the
 * Code row, `eventiR4.ts`), and results go through `oscuraFormeDiSegreto`: the detail view shows more text than the row ever did.
 *
 * Loaded on demand with the turn timeline (`TalosMobileAttivitaDelTurno`): nothing here weighs on the app's start.
 */
import { talosRisultatoSenzaInvolucro, type TalosAttrezzoDelGiro, type TalosVoceDelBlocco } from '@/lib/chat/sequenzaDelTurno'
import { testoPerLoSchermoR4 } from '@/lib/harness/r4/confineDatiR4'
import { esitoNegatoR4, leggiEsitoComandoR4 } from '@/lib/harness/r4/esitoAttrezzoR4'
import { comandoPerLoSchermoR4 } from '@/lib/harness/r4/maschereArgomentiR4'
import { TALOS_METADATA_APPROVAZIONE, type VoceApprovazioneR4 } from '@/lib/harness/r4/approvazioneChiave'
import { TALOS_METADATA_PIANO, type VocePianoR4 } from '@/lib/harness/r4/pianoChiave'
import { testoProcessiR4 } from '@/lib/harness/r4/processiR4'
import { oscuraFormeDiSegreto, oscuraPerStruttura } from '../../../../harness-ui/src/forme-di-segreto.mjs'

export type TalosSpecieDelPasso = 'web' | 'file' | 'comando' | 'piano' | 'pensiero' | 'altro'
export type TalosFiltroDelRiepilogo = 'tutti' | 'web' | 'file' | 'comandi' | 'non-riusciti'

/** One line of a diff: the sign, the line number when it is known (a new file), the text. */
export interface TalosRigaDiff {
    segno: '+' | '-'
    numero: number | null
    testo: string
}

export interface TalosFileDelPasso {
    percorso: string
    creato: boolean
    aggiunte: number
    /** `null` = not known (a whole-file overwrite: the old content is not in the event). */
    tolte: number | null
    diff: TalosRigaDiff[]
}

export interface TalosComandoDelPasso {
    testo: string
    descrizione: string | null
    /** `undefined` = no result yet, or no kernel header; `null` = the kernel says there was no exit code. */
    uscita?: number | null
    output: string | null
}

export interface TalosPassoDelRiepilogo {
    chiave: string
    specie: TalosSpecieDelPasso
    /** The tool's wire name; `''` for reasoning and plans. */
    nome: string
    inCorso: boolean
    /** `errore` or `interrotta` (the PC's own split, `fallimentiDelGruppoR4`): the warning triangle and the «Non riusciti» filter. */
    nonRiuscito: boolean
    /** The person said no on the card (`esitoNegatoR4`, a `non-eseguita`): «denied by you», never «ran» nor «failed». */
    negato?: true
    /** Its permission card is still open under the turn (`talosApprovazioneInAttesa`): «waiting for your yes», never «ran». */
    inAttesa?: true
    esito?: TalosAttrezzoDelGiro['esito']
    /** The row's short detail as the row already had it (query, site, path): masked upstream. */
    dettaglio: string | null
    query?: string
    link?: { url: string | null; sito: string; resto: string | null }
    file?: TalosFileDelPasso
    comando?: TalosComandoDelPasso
    /** The masked arguments, for the «Richiesta» of a generic tool. */
    argomenti?: Record<string, unknown>
    /** The masked result text, for the «Risposta». */
    risultato?: string
    /** A chat tool that did not work: the executor's code, from which the sheet says the reason to the person (riga 300, D1). */
    codice?: string
    /** A search: its results, for the detail's rows that open each page (riga 300, D3). */
    risultati?: TalosRisultatoDellaRicerca[]
    /** Reasoning between two calls, or the text of an approved plan. */
    testo?: string
}

/** One result of a web search, read from the tool's own lines (`webTools.ts`: «1. title» then «   url: …»). */
export interface TalosRisultatoDellaRicerca {
    titolo: string
    url: string
    sito: string
}

/** An approved plan that follows the turn (`piano` card with an `approved` decision, Code on r4). */
export interface TalosPianoApprovato {
    testo: string | null
}

/** The decision of 08/12: a command's detail shows its LAST 40 lines, with «Mostra tutto». */
export const TALOS_RIGHE_USCITA_COMANDO = 40
/** The bozzetto: the first 5 lines of a diff under a file step, the rest in the detail. */
export const TALOS_RIGHE_ANTEPRIMA_DIFF = 5

const SPECIE_WEB = new Set(['web_search', 'web_read', 'naviga', 'research_start', 'research_read'])
const SPECIE_FILE = new Set(['scrivi', 'file_edit'])
const SPECIE_COMANDO = new Set(['shell', 'prova'])
const SPECIE_PIANO = new Set(['present_plan', 'request_plan_mode'])

const ALIAS_PERCORSO = ['percorso', 'path', 'file_path', 'filePath', 'file', 'filename'] as const
const ALIAS_CONTENUTO = ['contenuto', 'content', 'testo', 'text', 'body', 'file_text'] as const
const ALIAS_VECCHIO = ['old_string', 'old_str', 'oldString', 'vecchio'] as const
const ALIAS_NUOVO = ['new_string', 'new_str', 'newString', 'nuovo'] as const

function specieDi(nome: string): TalosSpecieDelPasso {
    if (SPECIE_WEB.has(nome)) return 'web'
    if (SPECIE_FILE.has(nome)) return 'file'
    if (SPECIE_COMANDO.has(nome)) return 'comando'
    if (SPECIE_PIANO.has(nome)) return 'piano'
    return 'altro'
}

function campo(argomenti: Record<string, unknown> | undefined, nomi: readonly string[]): string | undefined {
    if (!argomenti) return undefined
    for (const nome of nomi) {
        const valore = argomenti[nome]
        if (typeof valore === 'string') return valore
    }
    return undefined
}

/** The arguments, parsed and masked; `undefined` while they are still arriving (half a JSON) or when they are not an object. */
function argomentiMascherati(grezzi: unknown): Record<string, unknown> | undefined {
    if (typeof grezzi === 'string' ? !grezzi.trim() : !grezzi || typeof grezzi !== 'object') return undefined
    try {
        const valore = oscuraPerStruttura(typeof grezzi === 'string' ? JSON.parse(grezzi) : grezzi) as unknown
        return valore && typeof valore === 'object' && !Array.isArray(valore) ? valore as Record<string, unknown> : undefined
    } catch {
        return undefined
    }
}

/** A text's lines; the newline that closes the last line does not make an empty extra one. */
function righe(testo: string): string[] {
    if (testo === '') return []
    const tutte = testo.replace(/\r\n?/gu, '\n').split('\n')
    if (tutte.at(-1) === '') tutte.pop()
    return tutte
}

/**
 * The line diff of one replacement: the lines both sides share at the top and at the bottom are context, not change. This is what
 * the bozzetto shows («−50 - UART: serve un adattatore» / «+50 - UART: serve un adattatore USB»), without the line number: the
 * event does not say where in the file the text was.
 */
export function talosDiffDiUnaSostituzione(vecchio: string, nuovo: string): TalosRigaDiff[] {
    const prima = righe(vecchio)
    const dopo = righe(nuovo)
    let inizio = 0
    while (inizio < prima.length && inizio < dopo.length && prima[inizio] === dopo[inizio]) inizio += 1
    let fine = 0
    while (fine < prima.length - inizio && fine < dopo.length - inizio && prima[prima.length - 1 - fine] === dopo[dopo.length - 1 - fine]) fine += 1
    const tolte = prima.slice(inizio, prima.length - fine).map((testo) => ({ segno: '-' as const, numero: null, testo }))
    const aggiunte = dopo.slice(inizio, dopo.length - fine).map((testo) => ({ segno: '+' as const, numero: null, testo }))
    return [...tolte, ...aggiunte]
}

/** «edited: x (3 occurrences replaced; …)»: with `replace_all` the same change happened that many times. */
function occorrenze(risultato: string | undefined): number {
    const trovato = /\((\d+) occurrences? replaced/u.exec(risultato ?? '')
    const n = trovato ? Number(trovato[1]) : 1
    return Number.isFinite(n) && n > 0 ? n : 1
}

function fileDelPasso(attrezzo: TalosAttrezzoDelGiro, argomenti: Record<string, unknown> | undefined, risultato: string | undefined): TalosFileDelPasso | undefined {
    const percorso = campo(argomenti, ALIAS_PERCORSO) ?? attrezzo.detail ?? ''
    // A refused or failed write changed nothing: +N −N there would describe a change that never happened.
    if (attrezzo.esito === 'errore' || attrezzo.esito === 'non-eseguita' || attrezzo.esito === 'doppione') {
        return percorso ? { percorso, creato: false, aggiunte: 0, tolte: 0, diff: [] } : undefined
    }
    if (attrezzo.name === 'scrivi') {
        const contenuto = campo(argomenti, ALIAS_CONTENUTO)
        if (contenuto === undefined) return percorso ? { percorso, creato: false, aggiunte: 0, tolte: null, diff: [] } : undefined
        const accoda = argomenti?.mode === 'append'
        // the kernel says when a write replaced a file that was there (`written: x (replaced an existing file of N bytes)`)
        const creato = !accoda && !/replaced an existing file/u.test(risultato ?? '')
        const scritte = righe(contenuto)
        return {
            percorso,
            creato,
            aggiunte: scritte.length,
            tolte: creato ? 0 : null,
            diff: scritte.map((testo, indice) => ({ segno: '+', numero: accoda ? null : indice + 1, testo })),
        }
    }
    const vecchio = campo(argomenti, ALIAS_VECCHIO)
    const nuovo = campo(argomenti, ALIAS_NUOVO)
    if (vecchio === undefined || nuovo === undefined) return percorso ? { percorso, creato: false, aggiunte: 0, tolte: null, diff: [] } : undefined
    const diff = talosDiffDiUnaSostituzione(vecchio, nuovo)
    const volte = occorrenze(risultato)
    return {
        percorso,
        creato: false,
        aggiunte: diff.filter((riga) => riga.segno === '+').length * volte,
        tolte: diff.filter((riga) => riga.segno === '-').length * volte,
        diff,
    }
}

function comandoDelPasso(attrezzo: TalosAttrezzoDelGiro, argomenti: Record<string, unknown> | undefined): TalosComandoDelPasso {
    const testo = campo(argomenti, ['comando', 'command', 'cmd']) ?? attrezzo.detail ?? ''
    const descrizione = campo(argomenti, ['descrizione', 'description'])?.trim() || null
    const risultato = attrezzo.risultato
    if (!risultato) return { testo, descrizione, output: null }
    const esito = leggiEsitoComandoR4(risultato.contenuto)
    const flussi = [risultato.stdout, risultato.stderr].filter((flusso): flusso is string => Boolean(flusso))
    const output = flussi.length ? flussi.join('\n') : esito.comando ? esito.output : risultato.contenuto
    return { testo, descrizione, ...(esito.comando ? { uscita: esito.uscita } : {}), output: oscuraFormeDiSegreto(output) }
}

/** A site and the rest of its address; a bare host (what the chat keeps) has no rest and no link to open. */
function linkDelPasso(attrezzo: TalosAttrezzoDelGiro, argomenti: Record<string, unknown> | undefined): TalosPassoDelRiepilogo['link'] {
    const url = campo(argomenti, ['url', 'indirizzo'])
    if (url) {
        try {
            const indirizzo = new URL(url)
            if (indirizzo.protocol === 'http:' || indirizzo.protocol === 'https:') {
                const resto = `${indirizzo.pathname}${indirizzo.search}`.replace(/^\/+|\/+$/gu, '')
                return { url: indirizzo.href, sito: indirizzo.hostname.replace(/^www\./u, ''), resto: resto ? decodeURIComponent(resto) : null }
            }
        } catch {
            // not an address: the row keeps its detail
        }
    }
    const sito = attrezzo.detail?.trim()
    return sito && attrezzo.name !== 'web_search' ? { url: null, sito, resto: null } : undefined
}

function passoDaAttrezzo(attrezzo: TalosAttrezzoDelGiro, inCorso: boolean, chiave: string, cartaAperta = false): TalosPassoDelRiepilogo {
    const specie = specieDi(attrezzo.name)
    const argomenti = argomentiMascherati(attrezzo.argomenti)
    // the chat's results carry the boundary written for the model (`talosRisultatoSenzaInvolucro`): the person reads what is inside
    const risultato = attrezzo.risultato ? oscuraFormeDiSegreto(talosRisultatoSenzaInvolucro(attrezzo.risultato.contenuto)) as string : undefined
    const passo: TalosPassoDelRiepilogo = {
        chiave,
        specie,
        nome: attrezzo.name,
        inCorso,
        nonRiuscito: !inCorso && (attrezzo.esito === 'errore' || attrezzo.esito === 'interrotta'),
        ...(attrezzo.esito ? { esito: attrezzo.esito } : {}),
        // the call the open card is about: saved without a result and without an outcome (`eventiR4.ts`, K3-AP1)
        ...(cartaAperta && !inCorso && !attrezzo.esito && !attrezzo.risultato ? { inAttesa: true as const } : {}),
        ...(!inCorso && attrezzo.esito === 'non-eseguita' && esitoNegatoR4(talosRisultatoSenzaInvolucro(attrezzo.risultato?.contenuto ?? '')) ? { negato: true as const } : {}),
        dettaglio: attrezzo.detail,
        ...(argomenti ? { argomenti } : {}),
        ...(risultato !== undefined ? { risultato } : {}),
        ...(attrezzo.codice ? { codice: attrezzo.codice } : {}),
    }
    if (specie === 'web') {
        const query = campo(argomenti, ['query', 'q']) ?? (attrezzo.name === 'web_search' ? attrezzo.detail ?? undefined : undefined)
        if (query) passo.query = query
        const link = linkDelPasso(attrezzo, argomenti)
        if (link) passo.link = link
        const risultati = attrezzo.name === 'web_search' && risultato ? talosRisultatiDellaRicerca(risultato) : []
        if (risultati.length) passo.risultati = risultati
    } else if (specie === 'file') {
        const file = fileDelPasso(attrezzo, argomenti, attrezzo.risultato?.contenuto)
        if (file) passo.file = file
    } else if (specie === 'comando') {
        passo.comando = comandoDelPasso(attrezzo, argomenti)
    }
    return passo
}

/**
 * The steps of the turn, in the order they happened: every call and every reasoning between two calls (the voices of the turn's
 * step blocks), then the plans approved right after it.
 */
export function talosPassiDelRiepilogo(
    voci: readonly TalosVoceDelBlocco[],
    piani: readonly TalosPianoApprovato[] = [],
    cartaAperta = false,
): TalosPassoDelRiepilogo[] {
    const passi: TalosPassoDelRiepilogo[] = []
    voci.forEach((voce, indice) => {
        const chiave = String(indice)
        if (voce.tipo === 'ragionamento') {
            const testo = voce.testo.trim()
            if (testo) passi.push({ chiave, specie: 'pensiero', nome: '', inCorso: false, nonRiuscito: false, dettaglio: null, testo })
            return
        }
        passi.push(passoDaAttrezzo(voce.riga.attrezzo, voce.riga.inCorso, chiave, cartaAperta))
    })
    piani.forEach((piano, indice) => {
        passi.push({
            chiave: `piano-${indice}`, specie: 'piano', nome: '', inCorso: false, nonRiuscito: false, dettaglio: null,
            ...(piano.testo ? { testo: piano.testo } : {}),
        })
    })
    return passi
}

/** The results of a `web_search`, in order: a numbered title followed by its `url:` line; anything else is not a result. */
export function talosRisultatiDellaRicerca(testo: string): TalosRisultatoDellaRicerca[] {
    const risultati: TalosRisultatoDellaRicerca[] = []
    const righe = testo.split('\n')
    righe.forEach((riga, indice) => {
        const titolo = /^\d+\. (.+)$/u.exec(riga)?.[1]
        const url = /^\s+url: (\S+)$/u.exec(righe[indice + 1] ?? '')?.[1]
        if (!titolo || !url) return
        try {
            const indirizzo = new URL(url)
            if (indirizzo.protocol !== 'http:' && indirizzo.protocol !== 'https:') return
            risultati.push({ titolo, url: indirizzo.href, sito: indirizzo.hostname.replace(/^www\./u, '') })
        } catch {
            // not an address: not a result to open
        }
    })
    return risultati
}

/**
 * ⭐ Riga 300 (Pad 08/12/2026, D2): one call of a Code session on this device (`public/harness-ui/app.js`, the group row's items),
 * as the page hands it over through `window.__talosHarnessRiepilogoPassi`. `esito` is the kernel's result text (`null` while the
 * call runs); `file` is the diff the page computed from the server's `StateDelta` (it knows the old content, the phone does not).
 */
export interface TalosVoceDelCodice {
    nome: string
    bersaglio: string | null
    argomenti: string
    esito: string | null
    /** M2 0.1.53: no result and none will come (the turn ended, or ran before the app was closed): interrupted, not running. */
    interrotta?: boolean
    problema: boolean
    file: { nuovo: boolean; aggiunte: number; rimozioni: number; righe: TalosRigaDiff[] } | null
}

/**
 * ⛔ Porto della cura 0.2.9 (giudice, 19/12/2026 notte): the page computes `bersaglio` from the RAW arguments (`app.js`,
 * `bersaglioAttrezzo`: a `shell` call's command cut at 60), and it became the step's `detail` unmasked: the sheet's row, the title
 * of an interrupted step and a command step without arguments (`comandoDelPasso`, the fallback on `attrezzo.detail`) showed its
 * secrets. It goes through the phone's command mask (`comandoPerLoSchermoR4`, like Processes and the queue strip); a one-line
 * detail drops the card's doubt line the mask puts in front of a command cut inside a quote, only when the mask added it.
 * Hermes masks the display copy of tool args (`agent/display.py:327`, `redact_tool_args_for_display`).
 */
function bersaglioPerLoSchermo(vero: string | null): string | null {
    if (!vero) return null
    const coperto = comandoPerLoSchermoR4(vero)
    const a = coperto.indexOf('\n')
    return a > 0 && coperto.startsWith('[') && !vero.startsWith(coperto.slice(0, a)) ? coperto.slice(a + 1) : coperto
}

/** The steps of a Code group: the same model as the chat and Code on r4, with the page's own diff where it has one. */
export function talosPassiDelCodice(voci: readonly TalosVoceDelCodice[]): TalosPassoDelRiepilogo[] {
    const blocco: TalosVoceDelBlocco[] = voci.map((voce) => ({
        tipo: 'attrezzo',
        riga: {
            inCorso: voce.esito === null && voce.interrotta !== true,
            attrezzo: {
                name: voce.nome,
                detail: bersaglioPerLoSchermo(voce.bersaglio),
                // the same word r4 gives a call its turn left without a result (`eventiR4.ts`, `esito: 'interrotta'`)
                // the person's no on the card is decided before the page's problem flag, as `esitoDellaChiamataR4` (a no is not a failure)
                ...(voce.esito === null && voce.interrotta === true ? { esito: 'interrotta' as const }
                    : voce.esito !== null && esitoNegatoR4(testoPerLoSchermoR4(voce.esito)) ? { esito: 'non-eseguita' as const }
                        : voce.problema ? { esito: 'errore' as const } : {}),
                ...(voce.argomenti ? { argomenti: voce.argomenti } : {}),
                // the kernel's data boundaries are words for the model (`confineDatiR4.ts`)
                ...(voce.esito !== null ? { risultato: { contenuto: testoPerLoSchermoR4(voce.esito) } } : {}),
            },
        },
    }))
    return talosPassiDelRiepilogo(blocco).map((passo, indice) => {
        const file = voci[indice]?.file
        if (!file || passo.specie !== 'file' || passo.nonRiuscito) return passo
        return {
            ...passo,
            file: {
                percorso: passo.file?.percorso || passo.dettaglio || '', // the masked bersaglio, never the page's raw one
                creato: file.nuovo,
                aggiunte: file.aggiunte,
                tolte: file.nuovo ? 0 : file.rimozioni,
                diff: file.righe.map((riga) => ({ segno: riga.segno === '-' ? '-' : '+', numero: typeof riga.numero === 'number' ? riga.numero : null, testo: String(riga.testo ?? '') })),
            },
        }
    })
}

/**
 * ⛔ Giudice 19/12/2026 11:20: a permission card still waiting for the person (`approvazione` with `esito: null`, `eventiR4.ts`)
 * among the r4 cards right under a reply. On `ApprovalRequested` the part already said becomes a saved message with the call's row
 * still without a result, and its pill read «Ran a command» while nothing had run.
 */
export function talosApprovazioneInAttesa(carte: readonly { metadata?: Record<string, unknown> }[]): boolean {
    return carte.some((carta) => {
        const voce = carta.metadata?.[TALOS_METADATA_APPROVAZIONE] as VoceApprovazioneR4 | undefined
        return Boolean(voce) && voce!.esito === null
    })
}

/** The approved plans among the r4 cards right under a reply (`piano` cards with an `approved` decision), in order. */
export function talosPianiApprovati(carte: readonly { metadata?: Record<string, unknown> }[]): TalosPianoApprovato[] {
    return carte.flatMap((carta) => {
        const voce = carta.metadata?.[TALOS_METADATA_PIANO] as VocePianoR4 | undefined
        return voce?.esito?.status === 'approved' ? [{ testo: typeof voce.proposta?.text === 'string' ? voce.proposta.text : null }] : []
    })
}

/** The filters at the top of the sheet: «Tutti» always, the others only when they would show something (bozzetto, screens 2-3). */
export function talosFiltriDelRiepilogo(passi: readonly TalosPassoDelRiepilogo[]): { filtro: TalosFiltroDelRiepilogo; quanti: number }[] {
    const conta = (prova: (passo: TalosPassoDelRiepilogo) => boolean) => passi.filter(prova).length
    const filtri: { filtro: TalosFiltroDelRiepilogo; quanti: number }[] = [
        { filtro: 'web', quanti: conta((passo) => passo.specie === 'web') },
        { filtro: 'file', quanti: conta((passo) => passo.specie === 'file') },
        { filtro: 'comandi', quanti: conta((passo) => passo.specie === 'comando') },
        { filtro: 'non-riusciti', quanti: conta((passo) => passo.nonRiuscito) },
    ]
    return [{ filtro: 'tutti', quanti: passi.length }, ...filtri.filter((voce) => voce.quanti > 0)]
}

export function talosPassoNelFiltro(passo: TalosPassoDelRiepilogo, filtro: TalosFiltroDelRiepilogo): boolean {
    switch (filtro) {
        case 'web': return passo.specie === 'web'
        case 'file': return passo.specie === 'file'
        case 'comandi': return passo.specie === 'comando'
        case 'non-riusciti': return passo.nonRiuscito
        default: return true
    }
}

/** The last `quante` lines of a command's output (decision of 08/12), and how many stayed above. */
export function talosUltimeRighe(testo: string, quante = TALOS_RIGHE_USCITA_COMANDO): { testo: string; nascoste: number } {
    const tutte = righe(testo)
    if (tutte.length <= quante) return { testo: tutte.join('\n'), nascoste: 0 }
    return { testo: tutte.slice(-quante).join('\n'), nascoste: tutte.length - quante }
}

/** The first `quante` lines of any other result (pi `tool-execution.ts:157`: a head preview, the rest on request). */
export function talosPrimeRighe(testo: string, quante = TALOS_RIGHE_USCITA_COMANDO): { testo: string; nascoste: number } {
    const tutte = righe(testo)
    if (tutte.length <= quante) return { testo: tutte.join('\n'), nascoste: 0 }
    return { testo: tutte.slice(0, quante).join('\n'), nascoste: tutte.length - quante }
}

// ---- the words ----

type Traduci = (chiave: string, valori?: Record<string, string | number>) => string

/*
 * 31/12/2026: the closed line says WHY a step failed («Search refused by the engine (202)»). Only the pop-up notice said it, and
 * that notice no longer covers the chat being read. The codes are ours, a closed set (`avvisoDiTool.ts` holds the long sentences);
 * a code not listed here keeps the plain «Failed: …», and the error's own text is never read.
 */
const RICERCA_NON_RIUSCITA: Readonly<Record<string, string>> = {
    TALOS_SEARCH_BLOCKED: 'riepilogo.ricercaRifiutata',
    TALOS_SEARCH_RATE_LIMITED: 'riepilogo.ricercaLimitata',
    TALOS_SEARCH_KEY_REJECTED: 'riepilogo.ricercaChiaveRifiutata',
    TALOS_SEARCH_FAILED: 'riepilogo.ricercaErrore',
}
const PERCHE_BREVE: Readonly<Record<string, string>> = {
    TALOS_WEB_REDIRECT_DOWNGRADE: 'riepilogo.percheNonProtetta',
    TALOS_WEB_ADDRESS_NOT_PUBLIC: 'riepilogo.percheIndirizzoVietato',
    TALOS_WEB_URL_BLOCKED: 'riepilogo.percheIndirizzoVietato',
    TALOS_WEB_ADDRESS_NOT_FOUND: 'riepilogo.percheSitoNonTrovato',
    TALOS_WEB_RESPONSE_TOO_LARGE: 'riepilogo.perchePaginaGrande',
    TALOS_WEB_TOO_MANY_REDIRECTS: 'riepilogo.percheRinvio',
    TALOS_WEB_REDIRECT_LOOP: 'riepilogo.percheRinvio',
    TALOS_WEB_REDIRECT_INVALID: 'riepilogo.percheRinvio',
    TALOS_WEB_BUSY: 'riepilogo.percheOccupato',
    TALOS_WEB_NOT_AN_IMAGE: 'riepilogo.percheTipoDiFile',
    TALOS_WEB_BYTES_UNSUPPORTED: 'riepilogo.percheTipoDiFile',
    TALOS_WEB_SEARCH_NOT_CONFIGURED: 'riepilogo.percheSenzaMotore',
    TALOS_WEB_OFFLINE: 'riepilogo.percheSenzaRete',
    TALOS_NETWORK_UNAVAILABLE: 'riepilogo.percheSenzaRete',
    TALOS_WEB_TIMEOUT: 'riepilogo.percheTempoScaduto',
}

/** `ricerca` is a whole title, with the HTTP status when the code carries it («TALOS_SEARCH_BLOCKED:202»); `perche` goes in brackets. */
function motivoBreve(codice: string | undefined, t: Traduci): { ricerca?: string; perche?: string } {
    const trovato = /^([A-Z0-9_]+)(?::(\d{3}))?$/u.exec(codice ?? '')
    if (!trovato) return {}
    const [, base = '', stato] = trovato
    const ricerca = RICERCA_NON_RIUSCITA[base]
    if (ricerca) return { ricerca: `${t(ricerca)}${stato ? ` (${stato})` : ''}` }
    const perche = PERCHE_BREVE[base]
    return perche ? { perche: t(perche) } : {}
}

/** «Letto github.com», «Cercato sul web», «Eseguendo un comando…»: the step's title, live or done. */
export function talosTitoloDelPasso(passo: TalosPassoDelRiepilogo, t: Traduci, parola?: string, lingua = 'en'): string {
    if (passo.specie === 'pensiero') return primaRiga(passo.testo ?? '')
    if (passo.specie === 'piano' && passo.nome === '') return t('riepilogo.pianoApprovato')
    const vivo = passo.inCorso
    const sito = passo.link?.sito
    /*
     * ⛔ M2 0.1.53 (Pad, 09/12/2026): a step its turn left without a result said «Running a command…» in a stopped session, then
     * «Ran a command». It neither runs nor ran: «Interrupted: sleep 25», like the sheet's «interrupted» (`statoInterrotto`).
     */
    if (passo.esito === 'interrotta' && passo.nonRiuscito) {
        const cosa = primaRiga(passo.comando?.testo ?? '') || sito || (passo.file?.percorso ? nomeDelFile(passo.file.percorso) : null) || parola || passo.nome
        return t('riepilogo.interrotto', { cosa })
    }
    /*
     * ⛔ Pad 19/12/2026 (porti, 08:48): a command the person denied on the card said «Ran a command». It never ran: the Processes
     * words, shaped as the chat row's `parolaDellEsitoR4` and the desktop's «{nome}: not allowed» (`legacy/app.js:26752`).
     */
    if (passo.negato) return `${parola ?? passo.nome}: ${testoProcessiR4('processi.process.deniedByYou', lingua)}`
    // giudice 19/12/2026: the card is still open, nothing ran yet (Codex says «Waiting for approval.», agents_overview_details.rs:214)
    if (passo.inAttesa) return `${parola ?? passo.nome}: ${t('riepilogo.inAttesaDelTuoSi')}`
    if (passo.nonRiuscito && passo.specie !== 'comando') {
        const { ricerca, perche } = motivoBreve(passo.codice, t)
        if (ricerca) return ricerca
        const cosa = sito ?? (passo.file?.percorso ? nomeDelFile(passo.file.percorso) : null) ?? parola ?? passo.nome
        return perche ? t('riepilogo.nonRiuscitoPerche', { cosa, perche }) : t('riepilogo.nonRiuscito', { cosa })
    }
    switch (passo.nome) {
        case 'web_search': return t(vivo ? 'riepilogo.cercandoWeb' : 'riepilogo.cercatoWeb')
        case 'web_read':
        case 'naviga':
        case 'research_read':
            return sito ? t(vivo ? 'riepilogo.leggendoPagina' : 'riepilogo.lettoPagina', { sito }) : t(vivo ? 'riepilogo.leggendoUnaPagina' : 'riepilogo.lettaUnaPagina')
        case 'leggi': return t(vivo ? 'riepilogo.leggendoFile' : 'riepilogo.lettoFile')
        case 'cerca': return t(vivo ? 'riepilogo.cercandoFile' : 'riepilogo.cercatoFile')
        case 'elenca': return t(vivo ? 'riepilogo.elencandoCartella' : 'riepilogo.elencataCartella')
        case 'scrivi': return t(vivo ? 'riepilogo.scrivendoFile' : passo.file?.creato ? 'riepilogo.creatoFile' : 'riepilogo.modificatoFile')
        case 'file_edit': return t(vivo ? 'riepilogo.modificandoFile' : 'riepilogo.modificatoFile')
        case 'shell': return t(vivo ? 'riepilogo.eseguendoComando' : 'riepilogo.eseguitoComando')
        case 'prova': return t(vivo ? 'riepilogo.eseguendoTest' : 'riepilogo.eseguitiTest')
        case 'present_plan': return t(vivo ? 'riepilogo.preparandoPiano' : 'riepilogo.propostoPiano')
        default: {
            const nome = parola ?? passo.nome
            return vivo ? `${nome}…` : nome
        }
    }
}

/** The muted line under the title: what the step worked on. The live «in corso · 4 s» is the component's (it has the clock). */
export function talosDettaglioDelPasso(passo: TalosPassoDelRiepilogo): string | null {
    if (passo.specie === 'pensiero' || passo.specie === 'piano' && passo.nome === '') return null
    // a failed step says why; a command already says it with its red exit status, and keeps what it was for
    if (passo.nonRiuscito && passo.risultato && passo.specie !== 'comando') return primaRiga(passo.risultato)
    if (passo.specie === 'web') return passo.query ?? passo.link?.resto ?? null
    if (passo.specie === 'file') return passo.file?.percorso || passo.dettaglio
    if (passo.specie === 'comando') return passo.comando?.descrizione ?? (passo.comando?.testo || passo.dettaglio)
    return passo.dettaglio
}

function primaRiga(testo: string): string {
    return testo.split('\n').map((riga) => riga.trim()).find(Boolean) ?? ''
}

function nomeDelFile(percorso: string): string {
    return percorso.split(/[\\/]/u).filter(Boolean).at(-1) ?? percorso
}

/** What the pill says: the bold part, the rest, the step its icon follows, and how many failed steps its warning shows (0 = none). */
export interface TalosFraseDellaPillola {
    forte: string
    resto: string
    passo: TalosPassoDelRiepilogo | null
    falliti: number
}

/**
 * The pill: the last step in bold and, once the turn is done, the other kinds of work after it («Cercato sul web e letto 5
 * pagine», bozzetto screen 1). While a step runs the pill says that step, in the present («Leggendo github.com…»).
 *
 * ⛔ Riga 300, third Pad round (08/12/2026, photos 12-13): the Code pill said «Read a file, changed 2 files and ran a command · 7»
 * while the sheet said 2 reads, 1 listing, «Files 2 · Commands 2 · Failed 1». Reads and listings had no clause, the failed command
 * was dropped, and nothing on the pill said a step had failed. The words now follow the sheet's own kinds: every kind of step has
 * its clause; a command that failed still ran (the sheet's «Commands 2»); a page or file that failed was not read or changed, so it
 * stays out of the words — and every failed step is counted by the warning (`falliti`), the sheet's «Failed N». When the last
 * step's kind has more steps, the bold part is that kind with its count («Read 2 files»), not one of them.
 */
export function talosFraseDellaPillola(passi: readonly TalosPassoDelRiepilogo[], t: Traduci, parola: (nome: string) => string | undefined, lingua = 'en'): TalosFraseDellaPillola {
    const azioni = passi.filter((passo) => passo.specie !== 'pensiero')
    const vivo = [...azioni].reverse().find((passo) => passo.inCorso)
    const ultimo = vivo ?? azioni.at(-1) ?? passi.at(-1) ?? null
    if (!ultimo) return { forte: '', resto: '', passo: null, falliti: 0 }
    const titolo = talosTitoloDelPasso(ultimo, t, parola(ultimo.nome), lingua)
    if (vivo) return { forte: titolo, resto: '', passo: ultimo, falliti: 0 }
    const nonRiusciti = azioni.filter((passo) => passo.nonRiuscito).length
    // the bold title already says «Failed: …» for its own step: the warning only for the others
    const titoloFallito = ultimo.nonRiuscito && (ultimo.specie !== 'comando' || ultimo.esito === 'interrotta')
    const falliti = titoloFallito && nonRiusciti === 1 ? 0 : nonRiusciti
    const conte = new Map<GruppoDellaPillola, number>()
    for (const passo of azioni) {
        const chiave = gruppoDellaPillola(passo)
        if (!chiave || !fattoDavvero(passo)) continue
        conte.set(chiave, (conte.get(chiave) ?? 0) + 1)
    }
    const gruppo = gruppoDellaPillola(ultimo)
    const nelGruppo = gruppo ? conte.get(gruppo) ?? 0 : 0
    // a denied last step keeps its own title («Command: denied by you»), and the commands that did run stay in the words
    const forte = gruppo && !titoloFallito && !ultimo.negato && !ultimo.inAttesa && nelGruppo > 1 ? maiuscola(fraseDelGruppo(gruppo, nelGruppo, t)) : titolo
    if (gruppo && !ultimo.negato && !ultimo.inAttesa) conte.delete(gruppo)
    const parti = ORDINE_DELLA_PILLOLA.filter((chiave) => conte.has(chiave)).map((chiave) => fraseDelGruppo(chiave, conte.get(chiave)!, t))
    if (!parti.length) return { forte, resto: '', passo: ultimo, falliti }
    const ultima = parti.pop()!
    // the joining word before the last clause: Italian writes «ed» before a vowel («ed eseguito»); English keeps «and» (same word in both keys)
    const congiunzione = t(VOCALE_INIZIALE.test(ultima) ? 'riepilogo.pillolaEVocale' : 'riepilogo.pillolaE')
    const resto = parti.length ? `, ${parti.join(', ')}${congiunzione}${ultima}` : `${congiunzione}${ultima}`
    return { forte, resto, passo: ultimo, falliti }
}

const ORDINE_DELLA_PILLOLA = ['ricerca', 'pagine', 'cercaFile', 'cartelle', 'letture', 'file', 'comandi'] as const
type GruppoDellaPillola = (typeof ORDINE_DELLA_PILLOLA)[number]
/** The clause of each kind: one key without a count (a search is a search), the others «Uno» / «Molti». */
const CHIAVE_DEL_GRUPPO: Record<GruppoDellaPillola, string> = {
    ricerca: 'riepilogo.pillolaRicerca',
    pagine: 'riepilogo.pillolaPagine',
    cercaFile: 'riepilogo.pillolaCercaFile',
    cartelle: 'riepilogo.pillolaCartelle',
    letture: 'riepilogo.pillolaLetture',
    file: 'riepilogo.pillolaFile',
    comandi: 'riepilogo.pillolaComandi',
}
/** A clause that starts with a vowel, accented ones included. */
const VOCALE_INIZIALE = /^[aeiouàèéìíòóùú]/iu

function fraseDelGruppo(gruppo: GruppoDellaPillola, n: number, t: Traduci): string {
    const chiave = CHIAVE_DEL_GRUPPO[gruppo]
    return gruppo === 'ricerca' || gruppo === 'cercaFile' ? t(chiave) : t(`${chiave}${n === 1 ? 'Uno' : 'Molti'}`, { n })
}

function maiuscola(testo: string): string {
    return testo ? `${testo.charAt(0).toLocaleUpperCase()}${testo.slice(1)}` : testo
}

/**
 * The words say what was done: a command that failed still ran (exit 127); a page or a file that failed was not read or changed;
 * a step the person denied was not done at all.
 */
function fattoDavvero(passo: TalosPassoDelRiepilogo): boolean {
    return !passo.negato && !passo.inAttesa && (!passo.nonRiuscito || passo.specie === 'comando')
}

function gruppoDellaPillola(passo: TalosPassoDelRiepilogo): GruppoDellaPillola | null {
    if (passo.nome === 'web_search') return 'ricerca'
    if (passo.specie === 'web') return 'pagine'
    if (passo.specie === 'file') return 'file'
    if (passo.specie === 'comando') return 'comandi'
    if (passo.nome === 'leggi') return 'letture'
    if (passo.nome === 'elenca') return 'cartelle'
    if (passo.nome === 'cerca') return 'cercaFile'
    return null
}

/** «4 s», «1 min 5 s»: the clock of a live step (bozzetto: «in corso · 4 s»). */
export function talosDurataDelPasso(secondi: number): string {
    const s = Math.max(0, Math.floor(secondi))
    if (s < 60) return `${s} s`
    const minuti = Math.floor(s / 60)
    const resto = s % 60
    return resto ? `${minuti} min ${resto} s` : `${minuti} min`
}
