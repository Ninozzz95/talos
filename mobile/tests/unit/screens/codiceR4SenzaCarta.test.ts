// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

/** Phone 0.1.56, on the REAL Code screen: the «changed without asking» row, its Undo through the PC's route, and the row it becomes. */
const SESSIONE = '33333333-3333-4333-8333-333333333333'
const ID = 'git-0a1b2c3d-1111-4222-8333-444455556666'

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
                    { sessionId: '33333333-3333-4333-8333-333333333333', nome: 'Prima', permessi: 'Full access', permessiPerAttrezzo: {} },
                ] } }) }
            }
            return { stato: 200, corpo: '{"ok":true,"data":{"ok":true,"disponibile":true}}' }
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
import { usoR4 } from '@/lib/harness/r4/usoR4'

async function asciuga() { for (let i = 0; i < 4; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
const sse = (...e: Record<string, unknown>[]) => stato.ascolta!({ id: stato.flusso, testo: e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('') })
const RIGA = '[data-testid="talos-codice-r4-senza-carta"]'

describe('Code screen: a change made without asking (0.1.56)', () => {
    it('SC-SCR-01 the row shows up mid-turn, Undo goes to this session through the PC route, the row says it is put back', async () => {
        const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
        await asciuga()
        // this screen in view keeps the engine of the phone on; out of it, it does not
        expect(usoR4.inCorso).toBe(1)
        sse({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: {} }, { type: 'RunStarted', runId: 'r1', threadId: SESSIONE, input: { consegna: 'Prova' } },
            { type: 'CUSTOM', name: 'talos.senza-carta', value: { idAvviso: ID, genere: 'git', file: ['.git/config'], annulla: ID, testo: 'x' } })
        await asciuga()
        expect(w.get(`${RIGA} [data-parte="cosa"]`).text()).toBe('Full access: git settings changed without asking')
        await w.get(`${RIGA} [data-parte="annulla"]`).trigger('click')
        await asciuga()
        expect(stato.richieste.filter((r) => r.percorso.includes('file-undo')).map((r) => [r.metodo, r.percorso, r.corpo])).toEqual([
            ['GET', `/api/v1/sessions/${SESSIONE}/file-undo/${ID}`, undefined],
            ['POST', `/api/v1/sessions/${SESSIONE}/file-undo/${ID}`, '{"include":[]}'],
        ])
        expect(w.get(`${RIGA} [data-parte="cosa"]`).text()).toBe('Git settings put back as they were')
        expect(w.find(`${RIGA} [data-parte="annulla"]`).exists()).toBe(false)
        w.unmount()
        expect(usoR4.inCorso).toBe(0)
    })
})
