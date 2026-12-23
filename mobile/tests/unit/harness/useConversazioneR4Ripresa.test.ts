// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { attesaDiSerie, useConversazioneR4 } from '@/composables/useConversazioneR4'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

/**
 * Riga 309, VELOCITÀ V1 (18/12/2026): il flusso r4 del telefono riprende come quello del PC. La prima riapertura dopo una caduta
 * parte subito (0 ms invece di 500), le cadute di fila riposano come prima, e la rete che torna (`online`) o l'app di nuovo in
 * vista (`visibilitychange`) riaprono SUBITO un flusso che sta riposando.
 */

type Ascoltatore = (dati: Record<string, unknown>) => void

function clienteFinto() {
    const ascoltatori: Record<string, Ascoltatore[]> = {}
    const flussi: { id: string; percorso: string }[] = []
    const ponte: TalosR4ClientePonte = {
        richiesta: async () => ({ stato: 200, corpo: '{"ok":true,"data":{}}' }),
        apriFlusso: async (f) => { flussi.push(f) },
        chiudiFlusso: async () => undefined,
        addListener: async (evento, ascoltatore) => {
            ;(ascoltatori[evento] ??= []).push(ascoltatore)
            return { remove: async () => { ascoltatori[evento] = (ascoltatori[evento] ?? []).filter((a) => a !== ascoltatore) } }
        },
    }
    const emetti = (evento: string, dati: Record<string, unknown>) => { for (const a of [...(ascoltatori[evento] ?? [])]) a(dati) }
    return { ponte, flussi, errore: (motivo: string) => emetti('r4Errore', { id: flussi.at(-1)!.id, motivo }) }
}

let scope = effectScope()
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }) })
afterEach(() => { scope.stop(); scope = effectScope(); vi.useRealTimers() })
const monta = (opzioni: Parameters<typeof useConversazioneR4>[0]) => scope.run(() => useConversazioneR4(opzioni))!

describe('RIPRESA-R4 — il flusso r4 del telefono riprende subito', () => {
    it('RIPRESA-R4-01 la prima riapertura parte a 0 ms, la seconda di fila riposa 500 ms come prima', async () => {
        expect([1, 2, 3, 4, 5, 6, 9].map(attesaDiSerie)).toEqual([0, 500, 1000, 2000, 4000, 5000, 5000])
        const c = clienteFinto()
        const conv = monta({ cliente: c.ponte, cartella: '/w', sessioneId: 's1' })
        await conv.apri()
        expect(c.flussi).toHaveLength(1)
        c.errore('SocketException')
        await vi.advanceTimersByTimeAsync(0)
        expect(c.flussi).toHaveLength(2)
        c.errore('SocketException')
        await vi.advanceTimersByTimeAsync(499)
        expect(c.flussi).toHaveLength(2)
        await vi.advanceTimersByTimeAsync(1)
        expect(c.flussi).toHaveLength(3)
    })

    it('RIPRESA-R4-02 online e l\'app di nuovo in vista riaprono subito un flusso che riposa', async () => {
        const c = clienteFinto()
        const conv = monta({ cliente: c.ponte, cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 60_000 })
        await conv.apri()
        c.errore('SocketException')
        await vi.advanceTimersByTimeAsync(10)
        expect(c.flussi).toHaveLength(1)
        window.dispatchEvent(new Event('online'))
        await vi.advanceTimersByTimeAsync(0)
        expect(c.flussi).toHaveLength(2)
        expect(c.flussi[1].percorso).toBe('/api/v1/sessions/s1/events')
        c.errore('SocketException')
        await vi.advanceTimersByTimeAsync(10)
        expect(c.flussi).toHaveLength(2)
        document.dispatchEvent(new Event('visibilitychange'))
        await vi.advanceTimersByTimeAsync(0)
        expect(c.flussi).toHaveLength(3)
        // un flusso aperto non si tocca: niente doppioni
        window.dispatchEvent(new Event('online'))
        await vi.advanceTimersByTimeAsync(0)
        expect(c.flussi).toHaveLength(3)
    })

    it('RIPRESA-R4-03 dopo la chiusura online non riapre niente', async () => {
        const c = clienteFinto()
        const conv = monta({ cliente: c.ponte, cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 60_000 })
        await conv.apri()
        c.errore('SocketException')
        await conv.chiudi()
        window.dispatchEvent(new Event('online'))
        await vi.advanceTimersByTimeAsync(0)
        expect(c.flussi).toHaveLength(1)
    })
})
