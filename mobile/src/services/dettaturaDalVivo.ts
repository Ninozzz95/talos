/**
 * 029 (owner 18/12/2026 10:40) — «live text»: dictation on Nemotron 3.5 streaming through the sherpa-onnx OnlineRecognizer.
 *
 * The rules, all here:
 *   · the switch is OFF by default; Parakeet stays the engine of every dictation until the user turns it on;
 *   · turning it on downloads the model ONLY then, from the official sherpa-onnx release, with the archive sha256 and the
 *     sha256 of each extracted file checked; any failure says why, turns the switch back off, and Parakeet keeps working;
 *   · Italian is forced (with «auto» one sentence came out in Devanagari on the Pad);
 *   · the partial text is shown live as it is, the final text arrives at stop; the Italian ITN of the composable applies to
 *     that final text only, as for Parakeet;
 *   · the model can be removed from settings, and removing it turns the switch off.
 *
 * Loaded on demand, at the first dictation or in settings: nothing of this enters the startup bundle.
 */
import { TALOS_MODELLO_NEMOTRON } from '@/lib/voice/modelloNemotron'
import { codice, talosAsrLocalePonte, type TalosAsrLocalePonte, type TalosMotoreLocale } from '@/services/dictationLocale'
import type { TalosDictationEvents, TalosDictationStartOptions } from '@/services/dictation'

/** The switch, on this phone. Absent = OFF. */
const CHIAVE = 'talos.dettatura.testoDalVivo'
/** The final text on the Pad came 88 ms after stop (p50); the cap covers a first load of the model. */
const TETTO_FINALE_MS = 8_000
/** The loaded model costs ~788 MB (measured on the Pad): released shortly after the last dictation. */
const RILASCIO_DOPO_MS = 60_000
/** Same turn rules as Parakeet: 8 s to start talking, 1.2 s of silence after words closes the turn (owner 13/10/2026). */
const ATTESA_INIZIO_MS = 8_000
const SILENZIO_TURNO_MS = 1_200
const CRESCITA_PAVIMENTO = 1.002
const VOCE_MINIMA = 0.008

export function talosTestoDalVivoAcceso(): boolean {
    try { return globalThis.localStorage?.getItem(CHIAVE) === '1' } catch { return false }
}
export function talosImpostaTestoDalVivo(acceso: boolean): void {
    try {
        if (acceso) globalThis.localStorage?.setItem(CHIAVE, '1')
        else globalThis.localStorage?.removeItem(CHIAVE)
    } catch { /* no storage: the switch stays off */ }
}

const manca = (cosa: string): never => {
    throw Object.assign(new Error(`TALOS_ASR_DAL_VIVO_ASSENTE ${cosa}`), { code: 'TALOS_ASR_DAL_VIVO_ASSENTE' })
}

async function modelloVerificato(ponte: TalosAsrLocalePonte): Promise<boolean> {
    // Each file with its size AND the seal the native side writes only after the sha256 matched the pinned one.
    try {
        const { file, sigilli } = await (ponte.statoDalVivo ?? (() => manca('statoDalVivo')))()
        return TALOS_MODELLO_NEMOTRON.file.every((f) => file?.[f.nome] === f.byte && sigilli?.[f.nome] === f.sha256)
    } catch { return false }
}

export function creaMotoreDalVivo({ ponte, tettoFinaleMs = TETTO_FINALE_MS, rilascioDopoMs = RILASCIO_DOPO_MS, clock = Date.now }: {
    ponte: TalosAsrLocalePonte
    clock?: () => number
    tettoFinaleMs?: number
    rilascioDopoMs?: number
}): TalosMotoreLocale {
    type Sessione = { eventi: TalosDictationEvents, parziale: string }
    let sessione: Sessione | null = null
    let rilascio: ReturnType<typeof setTimeout> | undefined

    /** Closes THAT session once: the final text replaces the partial; on failure the last partial stays, and it is said. */
    async function chiudi(mia: Sessione): Promise<void> {
        if (sessione !== mia) return
        sessione = null
        let scadenza: ReturnType<typeof setTimeout> | undefined
        try {
            const esito = await Promise.race([
                (ponte.fermaDalVivo ?? (() => manca('fermaDalVivo')))(),
                new Promise<never>((_, rifiuta) => { scadenza = setTimeout(() => rifiuta(new Error('TALOS_ASR_FINALE_IN_RITARDO')), tettoFinaleMs) }),
            ])
            const testo = esito.testo.trim()
            if (testo) mia.eventi.onPartial(testo)
            else {
                mia.eventi.onPartial(mia.parziale)
                mia.eventi.onFallback?.('TALOS_ASR_FINALE_VUOTO')
            }
        } catch (guasto) {
            mia.eventi.onPartial(mia.parziale)
            mia.eventi.onFallback?.(codice(guasto))
            await ponte.annulla().catch(() => {})
        } finally {
            clearTimeout(scadenza)
            await ponte.removeAllListeners().catch(() => {})
            mia.eventi.onEnd()
            clearTimeout(rilascio)
            rilascio = setTimeout(() => { if (!sessione) void ponte.scarica().catch(() => {}) }, rilascioDopoMs)
        }
    }

    const disponibile = () => modelloVerificato(ponte)

    return {
        disponibile,
        attendeIlFinale: true,
        supported: disponibile,
        requestPermission: async () => true,

        async start(eventi: TalosDictationEvents, opzioni: TalosDictationStartOptions = {}): Promise<void> {
            clearTimeout(rilascio)
            const mia: Sessione = { eventi, parziale: '' }
            const apertaAlle = clock()
            let ultimaVoce = clock()
            let pavimento = Number.POSITIVE_INFINITY
            await ponte.removeAllListeners()
            // The OnlineRecognizer gives the whole hypothesis so far: it replaces the partial, it is never appended.
            await ponte.addListener('talosAsrDalVivo', (d) => {
                if (sessione !== mia || typeof d.text !== 'string') return
                mia.parziale = d.text.trim()
                eventi.onPartial(mia.parziale)
            })
            // «A turno» (the assistant bar): the same silence rule as Parakeet (N12-TURNO), on the level of each 100 ms block.
            await ponte.addListener('talosAsrLivello', (d) => {
                if (sessione !== mia || opzioni.endOnSilence !== true || typeof d.rms !== 'number') return
                pavimento = Math.min(pavimento * CRESCITA_PAVIMENTO, d.rms)
                if (d.rms > Math.max(pavimento * 3, VOCE_MINIMA)) { ultimaVoce = clock(); return }
                if (mia.parziale) {
                    if (clock() - ultimaVoce >= SILENZIO_TURNO_MS) void chiudi(mia)
                    return
                }
                if (clock() - apertaAlle < (opzioni.minimumMillis ?? ATTESA_INIZIO_MS)) return
                sessione = null
                void (async () => {
                    await ponte.annulla().catch(() => {})
                    await ponte.removeAllListeners().catch(() => {})
                    eventi.onError('noSpeech')
                })()
            })
            sessione = mia
            try {
                // ⛔ Italian, whatever the app asks: «auto» wrote Devanagari on the Pad (18/12/2026).
                await (ponte.ascoltaDalVivo ?? (() => manca('ascoltaDalVivo')))({ lingua: TALOS_MODELLO_NEMOTRON.lingua })
            } catch (guasto) {
                sessione = null
                await ponte.removeAllListeners().catch(() => {})
                throw guasto
            }
            eventi.onLanguage?.(TALOS_MODELLO_NEMOTRON.lingua)
            eventi.onStart?.()
        },

        async stop(): Promise<void> {
            if (sessione) await chiudi(sessione)
        },
    }
}

export type TalosDalVivoProgress =
    | { fase: 'avvio' }
    | { fase: 'scarico', fatti: number, totali: number }
    | { fase: 'estrazione' }
    | { fase: 'verifica' }
    | { fase: 'pronto' }
    | { fase: 'fallito', motivo: string }

/**
 * Turns «live text» on: downloads and verifies the model if it is not already on the phone and verified, then turns the
 * switch on. On ANY failure the switch goes (or stays) off, and the reason is given; Parakeet is untouched.
 */
export async function talosAccendiTestoDalVivo(
    onProgress?: (p: TalosDalVivoProgress) => void,
    ponte: TalosAsrLocalePonte = talosAsrLocalePonte(),
): Promise<{ ok: true } | { ok: false, motivo: string }> {
    const fallito = (motivo: string) => {
        talosImpostaTestoDalVivo(false)
        onProgress?.({ fase: 'fallito', motivo })
        return { ok: false as const, motivo }
    }
    if (await modelloVerificato(ponte)) {
        talosImpostaTestoDalVivo(true)
        onProgress?.({ fase: 'pronto' })
        return { ok: true }
    }
    onProgress?.({ fase: 'avvio' })
    let ascolto: { remove(): Promise<void> } | null = null
    try {
        ascolto = await ponte.addListener('talosAsrDalVivoScarico', (d) => {
            if (d.fase === 'scarico' && typeof d.fatti === 'number' && typeof d.totali === 'number') onProgress?.({ fase: 'scarico', fatti: d.fatti, totali: d.totali })
            else if (d.fase === 'estrazione' || d.fase === 'verifica') onProgress?.({ fase: d.fase })
        })
        const a = TALOS_MODELLO_NEMOTRON.archivio
        await (ponte.installaDalVivo ?? (() => manca('installaDalVivo')))({
            indirizzo: a.indirizzo,
            byte: a.byte,
            sha256: a.sha256,
            file: TALOS_MODELLO_NEMOTRON.file.map((f) => ({ nome: f.nome, byte: f.byte, sha256: f.sha256 })),
        })
    } catch (guasto) {
        return fallito(codice(guasto))
    } finally {
        await ascolto?.remove().catch(() => {})
    }
    // The native side said «done»: the switch turns on only if the seals say the same.
    if (!(await modelloVerificato(ponte))) return fallito('not-verified')
    talosImpostaTestoDalVivo(true)
    onProgress?.({ fase: 'pronto' })
    return { ok: true }
}

/** Turns «live text» off without touching the model. */
export function talosSpegniTestoDalVivo(): void { talosImpostaTestoDalVivo(false) }

/** Removes the live model from the phone; the switch goes off with it. Returns how many files were removed. */
export async function talosRimuoviModelloDalVivo(ponte: TalosAsrLocalePonte = talosAsrLocalePonte()): Promise<number> {
    talosImpostaTestoDalVivo(false)
    const { tolti } = await (ponte.rimuoviDalVivo ?? (() => manca('rimuoviDalVivo')))()
    return tolti
}

/** Is the live model on this phone and verified (for settings). */
export async function talosModelloDalVivoPronto(ponte: TalosAsrLocalePonte = talosAsrLocalePonte()): Promise<boolean> {
    return modelloVerificato(ponte)
}

let motore: TalosMotoreLocale | null = null
/** The one live engine of the app (the model release counts dictations: they all go through here). */
export function talosMotoreDalVivo(): TalosMotoreLocale {
    motore ??= creaMotoreDalVivo({ ponte: talosAsrLocalePonte() })
    return motore
}
