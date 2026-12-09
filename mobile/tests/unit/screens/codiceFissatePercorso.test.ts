// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

/**
 * ⛔ Riga 17 del registro dell'owner (UI-146, decisione 132, variante A): «Telefono: chat fissate come sul PC», sul PERCORSO VERO.
 * Qui non si finge né il lettore dell'elenco né la scrittura della stella: la pagina del Codice (`HarnessScreen.vue`) legge e scrive
 * con `leggiSessioniR4` / `fissaSessioneR4` veri, e di finto c'è solo il ponte nativo verso r4 (`talosClienteR4().richiesta`), che
 * risponde come il server del PC: `GET /api/v1/sessions` con `fissata` in OGNI voce (`session-registry.mjs`, «fissata: voce.fissata
 * === true»), `POST /api/v1/sessions/:id/pin {fissata}` che la cambia (`sessionRegistry.fissa`) e la busta `{ ok, data }`.
 */
const server = vi.hoisted(() => ({
    voci: [] as Array<Record<string, unknown>>,
    /** `null` = server vecchio, che non conosce il campo: le voci escono senza `fissata` e la rotta `/pin` non c'è. */
    conFissate: true as boolean,
    richieste: [] as Array<{ metodo: string, percorso: string, corpo?: string }>,
}))
vi.mock('@/lib/harness/r4/clienteR4', () => ({
    talosClienteR4: () => ({
        richiesta: async (o: { metodo: string, percorso: string, corpo?: string }) => {
            server.richieste.push({ metodo: o.metodo, percorso: o.percorso, ...(o.corpo !== undefined ? { corpo: o.corpo } : {}) })
            if (o.metodo === 'GET' && o.percorso === '/api/v1/sessions') {
                const items = server.voci.map((v) => (server.conFissate ? { ...v, fissata: v.fissata === true } : (({ fissata: _f, ...resto }) => resto)(v)))
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: { items } }) }
            }
            const pin = /^\/api\/v1\/sessions\/([^/]+)\/pin$/u.exec(o.percorso)
            if (o.metodo === 'POST' && pin && server.conFissate) {
                const id = decodeURIComponent(pin[1]!)
                const voce = server.voci.find((v) => v.sessionId === id)
                if (!voce) return { stato: 404, corpo: JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: 'Session not found' } }) }
                const fissata = (JSON.parse(o.corpo ?? '{}') as { fissata?: unknown }).fissata
                if (typeof fissata !== 'boolean') return { stato: 400, corpo: JSON.stringify({ ok: false, error: { code: 'QUERY_INVALID', message: 'Invalid body' } }) }
                voce.fissata = fissata
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: { ok: true, fissata } }) }
            }
            return { stato: 404, corpo: JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: 'Resource not found' } }) }
        },
    }),
}))
vi.mock('@/lib/harness/terminalePonte', async (originale) => ({
    ...(await originale<typeof import('@/lib/harness/terminalePonte')>()),
    talosR4Disponibile: async () => true,
    talosR4Pronto: async () => ({ disponibile: true, acceso: true, cartella: '/lavoro' }),
}))
vi.mock('vue-router', () => ({
    useRoute: () => ({ name: 'harness', params: {}, query: {} }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@/lib/harness/harnessUiSessionStatus', () => ({ fetchTalosHarnessSessionsStatus: vi.fn(async () => new Map()) }))
vi.mock('@/lib/remoto/computerRemoti', async (originale) => {
    const { ref } = await import('vue')
    const remoti = { elenco: ref([]), aggiorna: vi.fn(async () => {}), riepilogo: vi.fn(async () => ({ inLinea: false, code: 'UNREACHABLE' })) }
    return { ...(await originale<typeof import('@/lib/remoto/computerRemoti')>()), useComputerRemoti: () => remoti }
})

import HarnessScreen from '@/screens/HarnessScreen.vue'
import { talosCambiSessioniR4 } from '@/lib/harness/r4/avvisiSessioniR4'
import { doveDelCodice } from '@/lib/remoto/doveDelCodice'

const ADESSO = Date.now()
const alle = (minutiFa: number) => new Date(ADESSO - minutiFa * 60_000).toISOString()
/** Una voce come la scrive `session-registry.mjs` per `GET /api/v1/sessions` (i campi che il telefono legge). */
const voce = (sessionId: string, nome: string, minutiFa: number, fissata = false) => ({
    sessionId, nome, avviataAlle: alle(minutiFa), ultimaRispostaAlle: alle(minutiFa), conclusa: true, interrotta: false, ultimoEsito: 'successo', fissata,
})

beforeEach(() => {
    talosCambiSessioniR4.value = { n: 0, id: null, nome: null, eliminata: false }
    doveDelCodice.value = null
    server.voci = [voce('s-nuova', 'Nuova', 1), voce('s-media', 'Media', 5), voce('s-vecchia', 'Vecchia', 9)]
    server.conFissate = true
    server.richieste = []
    document.body.innerHTML = ''
})

async function monta() {
    const w = mount(HarnessScreen, { attachTo: document.body })
    await flushPromises()
    await flushPromises()
    return w
}
const fasce = (w: Awaited<ReturnType<typeof monta>>) => w.findAll('[data-testid="talos-harness-fascia"]').map((f) => f.text())
const ids = (w: Awaited<ReturnType<typeof monta>>) => w.findAll('[data-testid="talos-harness-row"]').map((r) => r.attributes('data-harness-session-id'))
const voceMenu = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="talos-harness-action-${id}"]`)
async function scegli(w: Awaited<ReturnType<typeof monta>>, sessionId: string, azione: string) {
    await w.get(`[data-testid="talos-harness-actions-${sessionId}"]`).trigger('click')
    await flushPromises()
    const elemento = voceMenu(azione)
    expect(elemento, `voce «${azione}» nel menu di ${sessionId}`).not.toBeNull()
    elemento!.click()
    await flushPromises()
    await flushPromises()
}

describe('Riga 17 — le fissate del Codice sul percorso vero (ponte nativo finto, tutto il resto vero)', () => {
    it('FISS-PERC-01 «Pin to top» scrive sul server, l’elenco si rilegge e la sessione sta sotto «Pinned», sopra «Today»', async () => {
        const w = await monta()
        expect(ids(w)).toEqual(['s-nuova', 's-media', 's-vecchia'])
        expect(fasce(w)).not.toContain('Pinned')
        await scegli(w, 's-vecchia', 'pin')
        expect(server.richieste).toContainEqual({ metodo: 'POST', percorso: '/api/v1/sessions/s-vecchia/pin', corpo: JSON.stringify({ fissata: true }) })
        expect(server.voci.find((v) => v.sessionId === 's-vecchia')?.fissata).toBe(true)
        expect(fasce(w)[0]).toBe('Pinned')
        expect(fasce(w)[1]).toBe('Today')
        expect(ids(w)).toEqual(['s-vecchia', 's-nuova', 's-media'])
    })

    it('FISS-PERC-02 due fissate restano nell’ordine dell’elenco (come `fissatePrima` del PC); «Unpin» la rimette fra le altre', async () => {
        server.voci = [voce('s-nuova', 'Nuova', 1, true), voce('s-media', 'Media', 5), voce('s-vecchia', 'Vecchia', 9, true)]
        const w = await monta()
        expect(fasce(w)[0]).toBe('Pinned')
        expect(ids(w)).toEqual(['s-nuova', 's-vecchia', 's-media'])
        await w.get('[data-testid="talos-harness-actions-s-nuova"]').trigger('click')
        await flushPromises()
        expect(voceMenu('pin')?.textContent).toContain('Unpin')
        voceMenu('pin')!.click()
        await flushPromises()
        await flushPromises()
        expect(server.richieste.at(-2)).toEqual({ metodo: 'POST', percorso: '/api/v1/sessions/s-nuova/pin', corpo: JSON.stringify({ fissata: false }) })
        expect(ids(w)).toEqual(['s-vecchia', 's-nuova', 's-media'])
    })

    it('FISS-PERC-03 server vecchio (nessun `fissata`): niente voce nel menu, niente «Pinned», nessuna scrittura', async () => {
        server.conFissate = false
        const w = await monta()
        await w.get('[data-testid="talos-harness-actions-s-media"]').trigger('click')
        await flushPromises()
        expect(voceMenu('pin')).toBeNull()
        expect(voceMenu('rename')).not.toBeNull()
        expect(fasce(w)).not.toContain('Pinned')
        expect(server.richieste.some((r) => r.percorso.endsWith('/pin'))).toBe(false)
    })
})
