// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

/**
 * Row 19 (decision 116 C), on the REAL Code screen: while ChatGPT's sign-in is renewed mid-turn the dock shows the live row with
 * its seconds, like the PC; the turn's end takes it away; the quiet row the server stores stays in the list as one status line.
 */
const SESSIONE = '33333333-3333-4333-8333-333333333333'

const stato = vi.hoisted(() => ({
    richieste: [] as { metodo: string; percorso: string; corpo?: string }[],
    flusso: '' as string,
    ascolta: null as ((d: Record<string, unknown>) => void) | null,
}))
vi.mock('vue-router', async () => {
    const { reactive } = await import('vue')
    const rotta = reactive({ params: { id: '33333333-3333-4333-8333-333333333333' } as Record<string, string> })
    return { useRoute: () => rotta, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }
})
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: async () => ({ disponibile: true, acceso: true, porta: 4178, cartella: '/data/w' }) }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({
    talosClienteR4: (): TalosR4ClientePonte => ({
        richiesta: async (r) => {
            stato.richieste.push(r)
            if (r.metodo === 'GET' && r.percorso === '/api/v1/sessions') {
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: { items: [
                    { sessionId: '33333333-3333-4333-8333-333333333333', nome: 'Prima', permessi: 'Workspace write', permessiPerAttrezzo: {} },
                    { sessionId: '44444444-4444-4444-8444-444444444444', nome: 'Seconda', permessi: 'Workspace write', permessiPerAttrezzo: {} },
                ] } }) }
            }
            return { stato: 200, corpo: '{"ok":true,"data":{"ok":true}}' }
        },
        apriFlusso: async (f: { id: string }) => { stato.flusso = f.id },
        chiudiFlusso: async () => undefined,
        apriTerminale: async () => undefined,
        scriviTerminale: async () => undefined,
        ridimensionaTerminale: async () => undefined,
        chiudiTerminale: async () => undefined,
        addListener: async (evento: string, a: (d: Record<string, unknown>) => void) => {
            if (evento === 'r4Pezzo') stato.ascolta = a
            return { remove: async () => undefined }
        },
    }),
}))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({
        state: {
            chat_layout: { message_style: 'sections', bubble_scale: 'large' },
            shell: { debug_diagnostics: false, streaming_animation: 'fade', composer_shape: 'calm', composer_plus: 'dropdown' },
            voice: { dictation_language: 'auto' },
        },
    }),
}))

import CodiceR4Screen from '@/screens/CodiceR4Screen.vue'

async function asciuga() { for (let i = 0; i < 4; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
const sse = (...e: Record<string, unknown>[]) => stato.ascolta!({ id: stato.flusso, testo: e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') })
const RIGA = '[data-testid="talos-codice-r4-rinnovo-accesso"]'

describe('Code screen: the ChatGPT renewal trace (116)', () => {
    it('ACG-SCR-01 live row while renewing, gone at the end of the turn; the quiet row stays in the list', async () => {
        const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
        await asciuga()
        expect(stato.ascolta).not.toBeNull()
        sse({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: {} }, { type: 'RunStarted', runId: 'r1', threadId: SESSIONE, input: { consegna: 'Prova' } })
        await asciuga()
        expect(w.find(RIGA).exists()).toBe(false)
        sse({ type: 'CUSTOM', name: 'talos.provider-retry', value: { schema: 'talos.provider-retry.v1', canale: 'rinnovo-accesso', runId: 'r1', threadId: SESSIONE, requestId: 'q1', fase: 'invio', tentativo: 1, tentativiMassimi: 1, at: Date.now() } })
        await asciuga()
        expect(w.find(RIGA).exists()).toBe(true)
        sse({ type: 'CUSTOM', name: 'talos.accesso-chatgpt', value: { schema: 'talos.accesso-chatgpt.v1', threadId: SESSIONE, runId: 'r1', esito: 'rinnovato', allInvio: false, testo: 'ChatGPT sign-in renewed, continuing', at: new Date().toISOString() } },
            { type: 'RunFinished', runId: 'r1' })
        await asciuga()
        expect(w.find(RIGA).exists()).toBe(false)
        expect(w.text()).toContain('ChatGPT sign-in renewed, continuing')
        w.unmount()
    })

    /** Tablet, 31/12/2026: plan used up, and after 11 minutes Code still said only «taking longer than usual». The engine says when it resumes. */
    it('ACG-SCR-02 plan limit: the card says when it continues, Stop really stops, and it goes when the engine tries again', async () => {
        const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
        await asciuga()
        const quando = new Date(); quando.setSeconds(0, 0); quando.setMinutes(quando.getMinutes() + 42)
        const limite = (fase: string) => ({ type: 'CUSTOM', name: 'talos.provider-retry', value: { schema: 'talos.provider-retry.v1', runId: 'r1', threadId: SESSIONE, requestId: 'q1', giro: 1, fase, modello: 'gpt-5.5', tentativo: 2, tentativiMassimi: 6, httpStatus: 429, attesaMs: 42 * 60_000, retryAt: quando.getTime(), motivo: 'limite-del-piano' } })
        sse({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: {} }, { type: 'RunStarted', runId: 'r1', threadId: SESSIONE, input: { consegna: 'Prova' } }, limite('attesa'))
        await asciuga()
        const carta = w.get('[data-testid="talos-chatgpt-limit"]')
        expect(carta.text()).toContain(String(quando.getMinutes()).padStart(2, '0'))
        expect(carta.text()).toContain('attempt 1 of 5')
        await w.get('[data-testid="talos-chatgpt-limit-stop"]').trigger('click')
        await asciuga()
        expect(stato.richieste.some((r) => r.metodo === 'POST' && r.percorso === `/api/v1/sessions/${SESSIONE}/stop`)).toBe(true)
        sse(limite('invio'))
        await asciuga()
        expect(w.find('[data-testid="talos-chatgpt-limit"]').exists()).toBe(false)
        w.unmount()
    })

    /** Tablet, 31/12/2026: app closed with the approval card open. Nothing restarts on its own, but one tap asks again. */
    it('RIP-SCR-01 a request closed by the stop says it was not run, and one tap resumes the turn', async () => {
        const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
        await asciuga()
        sse({ type: 'RunStarted', runId: 'r1', threadId: SESSIONE, input: { consegna: 'Prova' } },
            { type: 'ApprovalRequested', runId: 'r1', requestId: 'a1', azione: { tipo: 'shell', comando: 'npm test' } },
            { type: 'ApprovalResolved', runId: 'r1', requestId: 'a1', approvato: false, motivo: 'fermato' },
            { type: 'RunError', runId: 'r1', message: 'stopped', code: 'FERMATO' },
            { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: {} })
        await asciuga()
        const riprese = () => stato.richieste.filter((r) => r.metodo === 'POST' && r.percorso === `/api/v1/sessions/${SESSIONE}/resume`)
        expect(w.text()).toContain('npm test')
        expect(w.get('[data-parte="non-eseguita"]').text()).toBe('This request was not run.')
        expect(riprese()).toHaveLength(0)
        await w.get('[data-parte="chiedi-di-nuovo"]').trigger('click')
        await asciuga()
        expect(riprese()).toHaveLength(1)
        w.unmount()
    })
})
