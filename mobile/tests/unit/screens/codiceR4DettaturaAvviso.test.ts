// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import type { TalosDictationEngine, TalosDictationEvents } from '@/services/dictation'

/**
 * Collaudo 0.1.53, giro 285 (foto 33-47): nel Codice l'avviso «TALOS did not hear any speech» non spariva più. È rimasto
 * oltre 5 minuti, ha seguito il cambio di sessione e copriva le schede. L'errore della dettatura si azzerava solo con un
 * nuovo tocco del microfono.
 *
 * La schermata VERA del Codice con la dettatura VERA: finto solo il motore del riconoscimento, sotto di lei.
 */
const SESSIONE = '33333333-3333-4333-8333-333333333333'
const ALTRA = '44444444-4444-4444-8444-444444444444'

const stato = vi.hoisted(() => ({
    eventi: null as TalosDictationEvents | null,
    avvii: 0,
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
vi.mock('@/services/dictation', async (originale) => ({
    ...(await originale<typeof import('@/services/dictation')>()),
    talosDictationEngine: (): TalosDictationEngine => ({
        supported: async () => true,
        requestPermission: async () => true,
        start: async (eventi: TalosDictationEvents) => { stato.eventi = eventi; stato.avvii += 1 },
        stop: async () => undefined,
    }),
}))

import CodiceR4Screen from '@/screens/CodiceR4Screen.vue'

async function asciuga() { for (let i = 0; i < 4; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
async function schermata() {
    const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
    await asciuga()
    return w
}
type W = ReturnType<typeof mount>
const avviso = (w: W) => w.find('[data-testid="talos-dictation-error"]')

/** Microfono, il motore parte e finisce senza sentire niente: «TALOS did not hear any speech». */
async function silenzio(w: W) {
    await w.get('[data-testid="talos-composer-mic"]').trigger('click')
    await asciuga()
    stato.eventi!.onStart?.()
    stato.eventi!.onEnd()
    await asciuga()
    expect(avviso(w).exists()).toBe(true)
    expect(avviso(w).attributes('data-esito')).toBe('noSpeech')
}

afterEach(async () => {
    vi.useRealTimers()
    document.body.innerHTML = ''
    stato.eventi = null
    stato.avvii = 0
    stato.richieste = []
    const { useRoute } = await import('vue-router')
    useRoute().params.id = SESSIONE
})

describe('Codice: l\'avviso della dettatura non resta per sempre (collaudo 0.1.53, giro 285)', () => {
    it('CDA-01 sparisce da solo dopo un tempo ragionevole, e non prima', async () => {
        const w = await schermata()
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        await silenzio(w)
        await vi.advanceTimersByTimeAsync(5_000)
        expect(avviso(w).exists()).toBe(true)
        await vi.advanceTimersByTimeAsync(6_000)
        await asciuga()
        expect(avviso(w).exists()).toBe(false)
        w.unmount()
    })

    it('CDA-02 sparisce all\'invio', async () => {
        const w = await schermata()
        await silenzio(w)
        await w.get('[data-testid="talos-composer-prompt"]').setValue('Scritto a mano')
        const { default: TalosMobileComposer } = await import('@/components/chat/TalosMobileComposer.vue')
        w.findComponent(TalosMobileComposer).vm.$emit('send')
        await asciuga()
        expect(stato.richieste.some((r) => r.metodo === 'POST' && (r.corpo ?? '').includes('Scritto a mano'))).toBe(true)
        expect(avviso(w).exists()).toBe(false)
        w.unmount()
    })

    it('CDA-03 sparisce al cambio di sessione', async () => {
        const w = await schermata()
        await silenzio(w)
        const { useRoute } = await import('vue-router')
        useRoute().params.id = ALTRA
        await asciuga()
        expect(avviso(w).exists()).toBe(false)
        w.unmount()
    })

    it('CDA-05 tolto l’avviso, la dettatura torna a riposo: il tocco dopo prende la bozza scritta nel frattempo', async () => {
        const w = await schermata()
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        await silenzio(w)
        await vi.advanceTimersByTimeAsync(11_000)
        vi.useRealTimers()
        await asciuga()
        await w.get('[data-testid="talos-composer-prompt"]').setValue('Scritto prima')
        await w.get('[data-testid="talos-composer-mic"]').trigger('click')
        await asciuga()
        stato.eventi!.onPartial('poi detto')
        await asciuga()
        const { default: TalosMobileComposer } = await import('@/components/chat/TalosMobileComposer.vue')
        expect(w.getComponent(TalosMobileComposer).props('dictationTranscript')).toBe('poi detto')
        w.unmount()
    })

    it('CDA-04 sparisce al nuovo tocco del microfono, e il motore riparte', async () => {
        const w = await schermata()
        await silenzio(w)
        await w.get('[data-testid="talos-composer-mic"]').trigger('click')
        await asciuga()
        expect(avviso(w).exists()).toBe(false)
        expect(stato.avvii).toBe(2)
        w.unmount()
    })
})
