import { describe, expect, it, vi } from 'vitest'
import { createChatStore, type ChatCompletion, type ChatStoreOptions, type ChatTurn, type TalosRiassumiInput } from '@/stores/chat'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { TalosMobileProviderError } from '@/lib/chat/providerErrors'
import { stimaConPezziDelPc } from '@/lib/kernel/compattazione'
import { turniVersoNucleo } from '@/lib/chat/compattazioneChat'
import { talosTestT } from '../../helpers/talosTestI18n'

/**
 * R84V-04 (20/12/2026, giudice): il fornitore dice «contesto pieno» anche quando il conto del telefono sta sotto la finestra.
 * Lì il riassunto è NECESSARIO: il 30% minimo (owner 02/10) vale per quello chiesto dalla persona, qui basta che alleggerisca.
 * Se nemmeno così entra, a schermo va una frase con cosa fare, mai `context_length_exceeded`.
 */
type Riassumi = NonNullable<ChatStoreOptions['riassumiConversazione']>
const t = talosTestT('en')
const FRASE = t('chat.compaction.modelTooLong')
const pieno = () => new TalosMobileProviderError({ provider: 'gemini', operation: 'complete', message: 'context_length_exceeded', status: 413 })

async function caso({ n, fisso = 6_000, errori }: { n: number, fisso?: number, errori: Array<() => Error> }) {
    const veri = (turni: readonly ChatTurn[]) => fisso + turni.reduce((s, x) => s + Math.ceil(String(x.content ?? '').length / 4), 0)
    const stato = { acceso: false, invii: 0, pesi: [] as number[] }
    const complete: ChatCompletion = vi.fn(async (turni) => {
        if (stato.acceso) {
            stato.pesi.push(veri(turni))
            const errore = errori[stato.invii]
            stato.invii += 1
            if (errore) throw errore()
        }
        return { text: `risposta ${'r'.repeat(1_200)}`, finishReason: 'stop' as const }
    })
    const riassumi = vi.fn<Riassumi>(async (_: TalosRiassumiInput) => ({ ok: true as const, testo: 'S'.repeat(1_600) }))
    const repository = createMemoryChatRepository()
    const store = createChatStore(complete, {
        repository, translate: t, riassumiConversazione: riassumi,
        misuraRichiesta: async ({ turni }) => ({ token: veri(turni), misura: 'motore' as const, stima: fisso + stimaConPezziDelPc(turniVersoNucleo(turni)) }),
        finestraPerCompattazione: () => ({ finestraToken: 32_000, riservaUscita: 1_024, tettoToken: null, promptTokens: null }),
    })
    await store.initialize()
    for (let i = 0; i < n; i += 1) await store.send(`domanda ${i}`)
    stato.acceso = true
    await store.send('ancora una')
    const righe = await repository.listMessages(store.activeSession.value!.id)
    const errore = righe.filter((r) => r.state === 'failed').at(-1)?.metadata?.chat_error as { message?: string } | undefined
    return { store, riassumi, stato, errore, aSchermo: `${errore?.message ?? ''} ${store.state.lastError ?? ''}` }
}

describe('contesto pieno detto dal fornitore, col conto del telefono sotto la finestra', () => {
    it('CPF-01 un guadagno sotto il 30% basta: il riassunto parte e la richiesta riparte più leggera', async () => {
        const c = await caso({ n: 9, errori: [pieno] })
        expect(c.riassumi).toHaveBeenCalledTimes(1)
        expect(c.riassumi.mock.calls[0]![0].motivo).toBe('overflow')
        expect(c.stato.pesi).toHaveLength(2)
        expect(c.stato.pesi[1]!).toBeLessThan(c.stato.pesi[0]!)
        // La prova vale solo se il guadagno sta davvero sotto il 30%.
        expect(c.stato.pesi[1]!).toBeGreaterThan(c.stato.pesi[0]! * 0.7)
        expect(c.store.state.lastError).toBeNull()
    })

    it('CPF-02 rifiutata anche dopo il riassunto: un riassunto, un ritentativo e la frase chiara', async () => {
        const c = await caso({ n: 9, errori: [pieno, pieno] })
        expect(c.riassumi).toHaveBeenCalledTimes(1)
        expect(c.stato.invii).toBe(2)
        expect(c.errore?.message).toBe(FRASE)
        expect(c.aSchermo).not.toContain('context_length_exceeded')
    })

    it('CPF-03 niente da riassumere: nessuna chiamata e la frase chiara', async () => {
        const c = await caso({ n: 1, errori: [pieno] })
        expect(c.riassumi).not.toHaveBeenCalled()
        expect(c.stato.invii).toBe(1)
        expect(c.errore?.message).toBe(FRASE)
        expect(c.aSchermo).not.toContain('context_length_exceeded')
    })

    it('CPF-04 al contrario: un altro errore al ritentativo resta il suo, e un errore che non è «contesto pieno» non riassume', async () => {
        const guasto = () => new TalosMobileProviderError({ provider: 'gemini', operation: 'complete', message: 'The service is down.', status: 503 })
        const dopo = await caso({ n: 9, errori: [pieno, guasto] })
        expect(dopo.errore?.message).toContain('The service is down.')
        const subito = await caso({ n: 9, errori: [guasto] })
        expect(subito.riassumi).not.toHaveBeenCalled()
        expect(subito.errore?.message).toContain('The service is down.')
    })

    it('CPF-05 al contrario: «Compatta ora» tiene il 30% dell\'owner, stessa chat e nessuna chiamata', async () => {
        const c = await caso({ n: 9, errori: [] })
        const esito = await c.store.compattaOra(c.store.activeSession.value!.id)
        expect(esito).toMatchObject({ compattato: false, motivo: 'niente-da-guadagnare' })
        expect(c.riassumi).not.toHaveBeenCalled()
    })
})
