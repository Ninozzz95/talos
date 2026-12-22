// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TALOS_MODELLO_NEMOTRON } from '@/lib/voice/modelloNemotron'
import { TALOS_MODELLO_PARAKEET } from '@/lib/voice/modelloParakeet'
import { creaMotoreLocale, motorePerQuestaDettatura, type TalosAsrLocalePonte } from '@/services/dictationLocale'
import {
    creaMotoreDalVivo,
    talosAccendiTestoDalVivo,
    talosImpostaTestoDalVivo,
    talosRimuoviModelloDalVivo,
    talosTestoDalVivoAcceso,
} from '@/services/dettaturaDalVivo'
import { talosCaricaNumeriDettati, useTalosMobileDictation } from '@/composables/useTalosMobileDictation'
import type { TalosDictationEngine, TalosDictationEvents } from '@/services/dictation'

/**
 * 029 (owner 18/12/2026 10:40) — «live text» on the phone. Parakeet stays the default; the switch is OFF by default; when it
 * is on, dictation runs on Nemotron 3.5 streaming through the sherpa-onnx OnlineRecognizer, Italian forced, partial text
 * live and final text at stop. The model is downloaded only when the switch is turned on, with the sha256 checked; on any
 * failure the switch goes back off and Parakeet keeps working. The Italian ITN applies to the final text of BOTH engines.
 */
type Ascoltatore = (d: Record<string, unknown>) => void

function ponteFinto(o: { sigilliVivo?: 'giusti' | 'sbagliati' | 'nessuno', installa?: 'ok' | 'impronta' } = {}) {
    const ascoltatori = new Map<string, Ascoltatore>()
    let sigilliVivo = o.sigilliVivo ?? 'nessuno'
    const sigilliDi = (quali: typeof sigilliVivo) => quali === 'nessuno'
        ? { file: {}, sigilli: {}, caricato: false }
        : {
            file: Object.fromEntries(TALOS_MODELLO_NEMOTRON.file.map((f) => [f.nome, f.byte])),
            sigilli: Object.fromEntries(TALOS_MODELLO_NEMOTRON.file.map((f) => [f.nome, quali === 'giusti' ? f.sha256 : 'f'.repeat(64)])),
            caricato: false,
        }
    const ponte = {
        stato: vi.fn(async () => ({
            file: Object.fromEntries(TALOS_MODELLO_PARAKEET.file.map((f) => [f.nome, f.byte])),
            sigilli: Object.fromEntries(TALOS_MODELLO_PARAKEET.file.map((f) => [f.nome, f.sha256])),
            caricato: false,
        })),
        ascolta: vi.fn(async () => ({ campionamento: 16000, vive: true })),
        anticipa: vi.fn(async () => {}),
        trascrivi: vi.fn(async () => ({ testo: 'Ci vediamo alle nove e mezza.', audioMs: 1000, decodificaMs: 100, picco: 0.5, tagliato: false })),
        annulla: vi.fn(async () => {}),
        scarica: vi.fn(async () => {}),
        rimuovi: vi.fn(async () => ({ tolti: 4 })),
        verifica: vi.fn(async () => ({ sigilli: {} })),
        statoDalVivo: vi.fn(async () => sigilliDi(sigilliVivo)),
        installaDalVivo: vi.fn(async () => {
            ascoltatori.get('talosAsrDalVivoScarico')?.({ fase: 'scarico', fatti: 237_635_881, totali: 475_271_763 })
            if (o.installa === 'impronta') throw Object.assign(new Error('TALOS_ASR_DAL_VIVO_IMPRONTA archive sha256 differs'), { code: 'TALOS_ASR_DAL_VIVO_IMPRONTA' })
            ascoltatori.get('talosAsrDalVivoScarico')?.({ fase: 'verifica' })
            sigilliVivo = 'giusti'
            return { file: sigilliDi('giusti').file }
        }),
        ascoltaDalVivo: vi.fn(async () => ({ campionamento: 16000 })),
        fermaDalVivo: vi.fn(async () => ({ testo: 'Ci vediamo alle nove e mezza.', audioMs: 1000, attesaMs: 90 })),
        rimuoviDalVivo: vi.fn(async () => { sigilliVivo = 'nessuno'; return { tolti: 4 } }),
        addListener: vi.fn(async (evento: string, f: Ascoltatore) => { ascoltatori.set(evento, f); return { remove: async () => { ascoltatori.delete(evento) } } }),
        removeAllListeners: vi.fn(async () => { ascoltatori.clear() }),
    }
    return { ponte: ponte as unknown as TalosAsrLocalePonte & typeof ponte, manda: (evento: string, d: Record<string, unknown>) => ascoltatori.get(evento)?.(d) }
}

function sistemaFinto(): TalosDictationEngine {
    return { supported: vi.fn(async () => true), requestPermission: vi.fn(async () => true), start: vi.fn(async () => {}), stop: vi.fn(async () => {}) }
}
function eventi(): TalosDictationEvents & { testi: string[] } {
    const testi: string[] = []
    return { testi, onPartial: (t: string) => { testi.push(t) }, onEnd: vi.fn(), onError: vi.fn(), onFallback: vi.fn(), onLanguage: vi.fn(), onStart: vi.fn() }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => { localStorage.clear() })

describe('029 — the live text switch', () => {
    it('DALVIVO-01: the switch is OFF by default, and with it off dictation runs on Parakeet; the live model is never even consulted', async () => {
        expect(talosTestoDalVivoAcceso()).toBe(false)
        const { ponte } = ponteFinto({ sigilliVivo: 'giusti' })
        const vivo = creaMotoreDalVivo({ ponte })
        const motore = await motorePerQuestaDettatura(sistemaFinto(), creaMotoreLocale({ ponte }), { acceso: talosTestoDalVivoAcceso(), motore: vivo })
        await motore.start(eventi())
        expect(ponte.ascolta).toHaveBeenCalledTimes(1)
        expect(ponte.ascoltaDalVivo).not.toHaveBeenCalled()
        expect(ponte.statoDalVivo).not.toHaveBeenCalled()
    })

    it('DALVIVO-02: turning it on downloads the official archive with its sha256 and the four extracted files to check, then the switch is on', async () => {
        const { ponte } = ponteFinto()
        const fasi: unknown[] = []
        const esito = await talosAccendiTestoDalVivo((p) => fasi.push(p), ponte)
        expect(esito).toEqual({ ok: true })
        expect(ponte.installaDalVivo).toHaveBeenCalledTimes(1)
        expect(ponte.installaDalVivo.mock.calls[0]![0]).toEqual({
            indirizzo: TALOS_MODELLO_NEMOTRON.archivio.indirizzo,
            byte: 475_271_763,
            sha256: 'c6bf5e0df765f9d5b43bc9e0536d4b4b3e7d40bdf5ecf13e45f134c51c05ae3a',
            file: TALOS_MODELLO_NEMOTRON.file.map((f) => ({ nome: f.nome, byte: f.byte, sha256: f.sha256 })),
        })
        expect(fasi).toContainEqual({ fase: 'scarico', fatti: 237_635_881, totali: 475_271_763 })
        expect(fasi).toContainEqual({ fase: 'verifica' })
        expect(fasi.at(-1)).toEqual({ fase: 'pronto' })
        expect(talosTestoDalVivoAcceso()).toBe(true)
    })

    it('DALVIVO-02b: a model already on the phone and verified is not downloaded again', async () => {
        const { ponte } = ponteFinto({ sigilliVivo: 'giusti' })
        expect(await talosAccendiTestoDalVivo(undefined, ponte)).toEqual({ ok: true })
        expect(ponte.installaDalVivo).not.toHaveBeenCalled()
        expect(talosTestoDalVivoAcceso()).toBe(true)
    })

    it('DALVIVO-03: a wrong sha256 turns the switch back off, says why, and dictation keeps running on Parakeet', async () => {
        talosImpostaTestoDalVivo(true)
        const { ponte } = ponteFinto({ installa: 'impronta' })
        const esito = await talosAccendiTestoDalVivo(undefined, ponte)
        expect(esito).toEqual({ ok: false, motivo: 'TALOS_ASR_DAL_VIVO_IMPRONTA' })
        expect(talosTestoDalVivoAcceso()).toBe(false)
        const motore = await motorePerQuestaDettatura(sistemaFinto(), creaMotoreLocale({ ponte }), { acceso: talosTestoDalVivoAcceso(), motore: creaMotoreDalVivo({ ponte }) })
        await motore.start(eventi())
        expect(ponte.ascoltaDalVivo).not.toHaveBeenCalled()
        expect(ponte.ascolta).toHaveBeenCalledTimes(1)
    })

    it('DALVIVO-03b THE OTHER WAY: files whose seals do not match the pinned sha256 are never used, even with the switch on', async () => {
        const { ponte } = ponteFinto({ sigilliVivo: 'sbagliati' })
        const vivo = creaMotoreDalVivo({ ponte })
        expect(await vivo.disponibile()).toBe(false)
        const motore = await motorePerQuestaDettatura(sistemaFinto(), creaMotoreLocale({ ponte }), { acceso: true, motore: vivo })
        await motore.start(eventi())
        expect(ponte.ascoltaDalVivo).not.toHaveBeenCalled()
        expect(ponte.ascolta).toHaveBeenCalledTimes(1)
    })

    it('DALVIVO-03c: an install that ends without verified files says «not-verified» and leaves the switch off', async () => {
        const { ponte } = ponteFinto()
        ponte.installaDalVivo.mockImplementationOnce(async () => ({ file: {} }))
        expect(await talosAccendiTestoDalVivo(undefined, ponte)).toEqual({ ok: false, motivo: 'not-verified' })
        expect(talosTestoDalVivoAcceso()).toBe(false)
    })

    it('DALVIVO-07: removing the model frees it and turns the switch off', async () => {
        talosImpostaTestoDalVivo(true)
        const { ponte } = ponteFinto({ sigilliVivo: 'giusti' })
        expect(await talosRimuoviModelloDalVivo(ponte)).toBe(4)
        expect(ponte.rimuoviDalVivo).toHaveBeenCalledTimes(1)
        expect(talosTestoDalVivoAcceso()).toBe(false)
        expect(await creaMotoreDalVivo({ ponte }).disponibile()).toBe(false)
    })
})

describe('029 — the live engine', () => {
    it('DALVIVO-04: Italian is forced, whatever the app asks; partials arrive live, the final text at stop', async () => {
        const { ponte, manda } = ponteFinto({ sigilliVivo: 'giusti' })
        const vivo = creaMotoreDalVivo({ ponte })
        const motore = await motorePerQuestaDettatura(sistemaFinto(), creaMotoreLocale({ ponte }), { acceso: true, motore: vivo })
        const e = eventi()
        await motore.start(e, { language: 'en-US', autoLanguage: true, allowedLanguages: ['en-US', 'it-IT'] })
        expect(ponte.ascolta).not.toHaveBeenCalled()
        expect(ponte.ascoltaDalVivo).toHaveBeenCalledWith(expect.objectContaining({ lingua: 'it' }))
        expect(e.onLanguage).toHaveBeenCalledWith('it')
        manda('talosAsrDalVivo', { text: 'ci vediamo' })
        manda('talosAsrDalVivo', { text: 'ci vediamo alle nove' })
        expect(e.testi).toEqual(['ci vediamo', 'ci vediamo alle nove'])
        expect(motore.attendeIlFinale).toBe(true)
        await motore.stop()
        expect(ponte.fermaDalVivo).toHaveBeenCalledTimes(1)
        expect(e.testi.at(-1)).toBe('Ci vediamo alle nove e mezza.')
        expect(e.onEnd).toHaveBeenCalledTimes(1)
    })

    it('DALVIVO-04b: a final that fails or comes back empty keeps the last live text and says so', async () => {
        const { ponte, manda } = ponteFinto({ sigilliVivo: 'giusti' })
        ponte.fermaDalVivo.mockRejectedValueOnce(Object.assign(new Error('TALOS_ASR_DAL_VIVO_FERMO'), { code: 'TALOS_ASR_DAL_VIVO_FERMO' }))
        const vivo = creaMotoreDalVivo({ ponte })
        const e = eventi()
        await vivo.start(e)
        manda('talosAsrDalVivo', { text: 'ci vediamo domani' })
        await vivo.stop()
        expect(e.testi.at(-1)).toBe('ci vediamo domani')
        expect(e.onFallback).toHaveBeenCalledWith('TALOS_ASR_DAL_VIVO_FERMO')
        expect(e.onEnd).toHaveBeenCalledTimes(1)
    })

    it('DALVIVO-04c: if the live engine does not start, the same press goes to Parakeet', async () => {
        const { ponte } = ponteFinto({ sigilliVivo: 'giusti' })
        ponte.ascoltaDalVivo.mockRejectedValueOnce(Object.assign(new Error('TALOS_ASR_DAL_VIVO_NON_PARTE'), { code: 'TALOS_ASR_DAL_VIVO_NON_PARTE' }))
        const e = eventi()
        const motore = await motorePerQuestaDettatura(sistemaFinto(), creaMotoreLocale({ ponte }), { acceso: true, motore: creaMotoreDalVivo({ ponte }) })
        await motore.start(e)
        expect(ponte.ascolta).toHaveBeenCalledTimes(1)
        expect(e.onFallback).toHaveBeenCalledWith('TALOS_ASR_DAL_VIVO_NON_PARTE')
    })
})

describe('029 — the Italian ITN on both engines, final text only', () => {
    async function detta(quale: 'parakeet' | 'nemotron') {
        const { ponte, manda } = ponteFinto({ sigilliVivo: 'giusti' })
        const motore = await motorePerQuestaDettatura(sistemaFinto(), creaMotoreLocale({ ponte }), { acceso: quale === 'nemotron', motore: creaMotoreDalVivo({ ponte }) })
        let campo = ''
        const scritti: string[] = []
        // Parakeet gets the language from the app; Nemotron from its forced Italian
        const dettatura = useTalosMobileDictation({
            base: () => campo, onTranscript: (t) => { campo = t; scritti.push(t) }, engine: motore, native: true,
            ...(quale === 'parakeet' ? { language: () => 'it-IT' } : {}),
        })
        await flush()
        await dettatura.toggle()
        await flush()
        manda(quale === 'nemotron' ? 'talosAsrDalVivo' : 'talosAsrViva', { text: 'nel duemilaventisei alle nove e mezza' })
        const parziale = scritti.at(-1)
        await dettatura.toggle()
        await talosCaricaNumeriDettati() // 029: the number reader loads on demand; the final waits for it
        await flush()
        return { parziale, finale: scritti.at(-1) }
    }

    it('DALVIVO-05: Parakeet — the partial stays in words, the final gets the digits', async () => {
        const { parziale, finale } = await detta('parakeet')
        expect(parziale).toBe('nel duemilaventisei alle nove e mezza')
        expect(finale).toBe('Ci vediamo alle 9:30.')
    })

    it('DALVIVO-06: Nemotron — the partial stays in words, the final gets the digits', async () => {
        const { parziale, finale } = await detta('nemotron')
        expect(parziale).toBe('nel duemilaventisei alle nove e mezza')
        expect(finale).toBe('Ci vediamo alle 9:30.')
    })
})
