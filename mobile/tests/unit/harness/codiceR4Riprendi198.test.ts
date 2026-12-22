import { afterEach, describe, expect, it } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

/**
 * Row 19 of the 0.1.53 audit (decisions 198-199, «▶ Resume only when needed»): before, the ▶ of Code was off only while busy; after a
 * finished answer it sent `/resume` to a server that refuses it. Now, as on the PC: the session row of the list says it at open, the
 * LIVE events fold it with the same table (the replay does not: the row already counted it), and the click does nothing when off.
 */
type Ascoltatore = (dati: Record<string, unknown>) => void
interface Richiesta { metodo: string; percorso: string; corpo?: string }

function clienteFinto(riga: () => Record<string, unknown> | null) {
    const ascoltatori: Record<string, Ascoltatore[]> = {}
    const flussi: { id: string; percorso: string }[] = []
    const richieste: Richiesta[] = []
    const ponte: TalosR4ClientePonte = {
        richiesta: async (r) => {
            richieste.push(r)
            if (r.metodo === 'GET' && r.percorso === '/api/v1/sessions') {
                const campi = riga()
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: { items: campi ? [{ sessionId: 's1', nome: 'Una sessione', ...campi }] : [] } }) }
            }
            return { stato: 200, corpo: '{"ok":true,"data":{}}' }
        },
        apriFlusso: async (f) => { flussi.push(f) },
        chiudiFlusso: async () => undefined,
        addListener: async (evento, ascoltatore) => {
            ;(ascoltatori[evento] ??= []).push(ascoltatore)
            return { remove: async () => { ascoltatori[evento] = (ascoltatori[evento] ?? []).filter((a) => a !== ascoltatore) } }
        },
    }
    const emetti = (evento: string, dati: Record<string, unknown>) => { for (const a of [...(ascoltatori[evento] ?? [])]) a(dati) }
    return {
        ponte, flussi, richieste,
        pezzo: (...eventi: Record<string, unknown>[]) => emetti('r4Pezzo', { id: flussi.at(-1)!.id, testo: eventi.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') }),
        cade: () => emetti('r4Errore', { id: flussi.at(-1)!.id, motivo: 'SocketException' }),
        riprese: () => richieste.filter((r) => r.metodo === 'POST' && r.percorso.endsWith('/resume')),
    }
}

const FINE_RIGIOCATA = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null }
const aspetta = async () => {
    for (let i = 0; i < 5; i++) {
        await new Promise((fatto) => setTimeout(fatto, 0))
        await nextTick()
    }
}
let scope = effectScope()
afterEach(() => { scope.stop(); scope = effectScope() })
const monta = (c: ReturnType<typeof clienteFinto>) => scope.run(() => useConversazioneR4({ cliente: c.ponte, cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 0 }))!

describe('▶ Resume only when there is something to resume (198-199)', () => {
    it('RIP-01 a finished answer: the row says nothing, the ▶ is off and a tap sends nothing', async () => {
        const c = clienteFinto(() => ({ conclusa: true, daRiprendere: null }))
        const conv = monta(c)
        await conv.apri()
        await aspetta()
        expect(conv.riprendibile.value).toBe(false)
        await conv.riprendi()
        expect(c.riprese()).toEqual([])
    })

    it('RIP-02 a stopped turn: on; the resume goes, and after it the ▶ is off until the turn says otherwise', async () => {
        const c = clienteFinto(() => ({ conclusa: true, daRiprendere: 'fermata' }))
        const conv = monta(c)
        await conv.apri()
        await aspetta()
        expect(conv.riprendibile.value).toBe(true)
        await conv.riprendi()
        expect(c.riprese()).toEqual([{ metodo: 'POST', percorso: '/api/v1/sessions/s1/resume', corpo: '{}' }])
        expect(conv.riprendibile.value).toBe(false)
    })

    it('RIP-03 live events fold it (Stop on, new turn off while it runs, good end off); the replay does not', async () => {
        const c = clienteFinto(() => ({ conclusa: true, daRiprendere: 'fermata' }))
        const conv = monta(c)
        await conv.apri()
        await aspetta()
        // the replay: an older turn that ended well; the row already counted it
        c.pezzo({ type: 'RunStarted', runId: 'r0', _sequenza: 1 }, { type: 'RunFinished', runId: 'r0', _sequenza: 2 }, FINE_RIGIOCATA)
        expect(conv.riprendibile.value).toBe(true)
        c.pezzo({ type: 'RunStarted', runId: 'r1', _sequenza: 3 })
        expect(conv.riprendibile.value).toBe(false)
        c.pezzo({ type: 'RunError', runId: 'r1', code: 'fermato', message: 'Stopped', _sequenza: 4 })
        expect(conv.riprendibile.value).toBe(true)
        c.pezzo({ type: 'RunStarted', runId: 'r2', _sequenza: 5 }, { type: 'RunFinished', runId: 'r2', _sequenza: 6 })
        expect(conv.riprendibile.value).toBe(false)
    })

    it('RIP-04 a reopened stream (?after=) brings only new events: they fold', async () => {
        const c = clienteFinto(() => ({ conclusa: true, daRiprendere: null }))
        const conv = monta(c)
        await conv.apri()
        await aspetta()
        c.pezzo({ type: 'RunStarted', runId: 'r0', _sequenza: 1 }, { type: 'RunFinished', runId: 'r0', _sequenza: 2 }, FINE_RIGIOCATA)
        expect(conv.riprendibile.value).toBe(false)
        c.cade()
        await aspetta()
        expect(c.flussi.at(-1)!.percorso).toBe('/api/v1/sessions/s1/events?after=2')
        c.pezzo({ type: 'RunStarted', runId: 'r1', _sequenza: 3 }, { type: 'RunError', runId: 'r1', code: 'PROVIDER_ERROR', message: 'x', _sequenza: 4 }, FINE_RIGIOCATA)
        expect(conv.riprendibile.value).toBe(true)
    })

    it('RIP-05 the session gone from the list: off; an older PC without the field: as before, on', async () => {
        const via = clienteFinto(() => null)
        const sparita = monta(via)
        await sparita.apri()
        await aspetta()
        expect(sparita.riprendibile.value).toBe(false)
        await sparita.riprendi()
        expect(via.riprese()).toEqual([])
        const vecchio = clienteFinto(() => ({ conclusa: true }))
        const conv = monta(vecchio)
        await conv.apri()
        await aspetta()
        expect(conv.riprendibile.value).toBe(true)
    })
})
