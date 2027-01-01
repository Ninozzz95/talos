// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

/**
 * Collaudo 0.1.53, giro 285 (foto 39, 44, 47): «Compatta» nel Codice diceva sempre «Nothing to compact yet», anche con 31,5k di
 * contesto: lo stesso avviso valeva per qualunque `compattato:false`. La CLI ha curato lo stesso difetto (cli/src/tui/app.ts,
 * `compactResultView`): «niente da compattare» solo quando il nucleo lo dice; ogni altro `false` col suo motivo vero.
 *
 * La schermata VERA del Codice; finta solo la risposta di r4 a `POST /compact`, coi motivi del nucleo
 * (session-registry.mjs `compatta`, talosHarness.mjs `compattaFuoriDalGiro`, kernelPerIlBanco.js `valutaRispostaDiRiassunto`).
 */
const SESSIONE = '33333333-3333-4333-8333-333333333333'
const ALTRA = '44444444-4444-4444-8444-444444444444'

const stato = vi.hoisted(() => ({
    compatta: '' as string,
    richieste: [] as { metodo: string; percorso: string; corpo?: string }[],
    pezzo: null as ((d: { id: string; testo: string }) => void) | null,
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
            if (r.metodo === 'POST' && r.percorso.endsWith('/compact')) return { stato: 200, corpo: stato.compatta }
            if (r.metodo === 'GET' && r.percorso === '/api/v1/sessions') {
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: { items: [
                    { sessionId: '33333333-3333-4333-8333-333333333333', nome: 'Prima', permessi: 'Workspace write', permessiPerAttrezzo: {} },
                    { sessionId: '44444444-4444-4444-8444-444444444444', nome: 'Seconda', permessi: 'Workspace write', permessiPerAttrezzo: {} },
                ] } }) }
            }
            return { stato: 200, corpo: '{"ok":true,"data":{"ok":true}}' }
        },
        // come il PC: aperto il flusso, la storia finisce, e solo allora un giro sa se ci sono foto da chiedere
        apriFlusso: async ({ id }) => { setTimeout(() => stato.pezzo?.({ id, testo: 'data: {"type":"CUSTOM","name":"talos.fine-rigiocata","value":{}}\n\n' })) },
        chiudiFlusso: async () => undefined,
        apriTerminale: async () => undefined,
        scriviTerminale: async () => undefined,
        ridimensionaTerminale: async () => undefined,
        chiudiTerminale: async () => undefined,
        addListener: async (evento: string, a: unknown) => {
            if (evento === 'r4Pezzo') stato.pezzo = a as typeof stato.pezzo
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
import TalosCodiceR4Header from '@/components/codice/TalosCodiceR4Header.vue'
import { useTalosMobileToasts } from '@/stores/toasts'

async function asciuga() { for (let i = 0; i < 4; i++) { await flushPromises(); await vi.dynamicImportSettled() } }

/** Compatta dalla testata con la risposta data di r4; torna l'avviso che la persona legge. */
async function compatta(dati: Record<string, unknown>): Promise<string | undefined> {
    stato.compatta = JSON.stringify({ ok: true, data: { ok: true, ...dati } })
    const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
    await asciuga()
    const prima = useTalosMobileToasts().items.value.length
    w.getComponent(TalosCodiceR4Header).vm.$emit('compatta')
    await asciuga()
    expect(stato.richieste.some((r) => r.metodo === 'POST' && r.percorso === `/api/v1/sessions/${SESSIONE}/compact`)).toBe(true)
    const avvisi = useTalosMobileToasts().items.value
    expect(avvisi.length).toBe(prima + 1)
    w.unmount()
    return avvisi.at(-1)?.message
}

afterEach(() => {
    document.body.innerHTML = ''
    stato.richieste = []
    stato.compatta = ''
})

describe('Codice: «Compatta» dice il motivo vero (collaudo 0.1.53, giro 285)', () => {
    it('CCM-01 compattata', async () => {
        expect(await compatta({ compattato: true, tokenPrima: 31500, tokenDopo: 4200 })).toBe('Context compacted.')
    })

    it('CCM-02 «niente da compattare» SOLO quando il nucleo lo dice', async () => {
        expect(await compatta({ compattato: false, motivo: 'niente-da-compattare' }))
            .toBe('Nothing to compact yet: there is no older part of the conversation to summarize.')
        expect(await compatta({ compattato: false, error: { code: 'CTX_NOTHING_TO_COMPACT' } }))
            .toBe('Nothing to compact yet: there is no older part of the conversation to summarize.')
    })

    it('CCM-03 un riassunto fallito non si veste da «niente da compattare»: troncato, vuoto, attrezzo, errore', async () => {
        expect(await compatta({ compattato: false, motivo: 'troncato' })).toBe('Conversation not summarized · the summary came out truncated')
        expect(await compatta({ compattato: false, motivo: 'vuoto' })).toBe('Conversation not summarized · the model answered with nothing')
        expect(await compatta({ compattato: false, motivo: 'attrezzo' }))
            .toBe('Conversation not summarized · the model answered with a tool instead of the summary')
        expect(await compatta({ compattato: false, motivo: 'errore' })).toBe('Conversation not summarized · the provider answered with an error')
    })

    it('CCM-04 i motivi del nucleo del PC (sessione remota): poco utile, al minimo, inefficace, rifiuto, esaurito, modello assente', async () => {
        expect(await compatta({ compattato: false, motivo: 'poco-utile' }))
            .toBe('Conversation not summarized · the older part is too small for a summary to make it noticeably shorter')
        expect(await compatta({ compattato: false, motivo: 'al-minimo' }))
            .toBe('Conversation not summarized · what is left is the part TALOS always keeps word for word, already as short as it goes')
        expect(await compatta({ compattato: false, motivo: 'inefficace' }))
            .toBe('Conversation not summarized · the summary would have made the conversation longer, so it was not used')
        expect(await compatta({ compattato: false, motivo: 'rifiuto' })).toBe('Conversation not summarized · the model refused to write the summary')
        expect(await compatta({ compattato: false, motivo: 'esaurito' }))
            .toBe('Conversation not summarized · the summary already failed three times in a row in this turn')
        expect(await compatta({ compattato: false, motivo: 'non-disponibile' }))
            .toBe('Conversation not summarized · the model for the summary is not available')
    })

    it('CCM-05 un `false` senza motivo dice che il nucleo non ha detto perché; uno che non conosciamo si riporta com\'è', async () => {
        expect(await compatta({ compattato: false })).toBe('Conversation not summarized · the engine did not say why')
        expect(await compatta({ compattato: false, motivo: 'non-riuscita' })).toBe('Conversation not summarized · the engine did not say why')
        expect(await compatta({ compattato: false, motivo: 'motivo-nuovo' })).toBe('Conversation not summarized · motivo-nuovo')
    })

    it('CCM-06 il motore del contesto: nessuno spazio liberato; un altro codice col suo messaggio', async () => {
        expect(await compatta({ compattato: false, error: { code: 'CTX_NO_REDUCTION' } }))
            .toBe('This compaction freed no space: the conversation stays as it was.')
        expect(await compatta({ compattato: false, error: { code: 'CTX_SUMMARY_HTTP', message: 'HTTP 502 from the provider' } }))
            .toBe('Conversation not summarized · HTTP 502 from the provider')
    })
})
