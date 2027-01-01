// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import { defineComponent, h, ref } from 'vue'
import { eRifiutoDelModello, offriAltroModello } from '@/lib/chat/altroModello'
import { useTalosLocalization } from '@/i18n'

/**
 * Row 39: «Choose another model» on the card of a refusal. The PC shows it on every form of the refusal (`errori.js`, family `rifiuto`):
 * an empty answer, an answer cut halfway, a request read as cybersecurity work. The events carry the shape r4 gives them
 * (`talosHarness.mjs`, `agent-service.mjs`).
 */
const SESSIONE = '33333333-3333-4333-8333-333333333333'
const stato = vi.hoisted(() => ({ ascoltatori: {} as Record<string, ((d: never) => void)[]>, flussi: [] as { id: string }[], richieste: [] as string[] }))

vi.mock('vue-router', async (originale) => ({
    ...(await originale<object>()),
    useRoute: () => ({ params: { id: SESSIONE }, query: {}, name: 'codice-r4', path: `/codice-r4/${SESSIONE}`, fullPath: `/codice-r4/${SESSIONE}` }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: async () => ({ disponibile: true, acceso: true, porta: 4178, cartella: '/data/w' }) }))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({
        state: {
            chat_layout: { message_style: 'sections', bubble_scale: 'large' },
            shell: { debug_diagnostics: false, streaming_animation: 'fade', composer_shape: 'calm', composer_plus: 'dropdown' },
            voice: { dictation_language: 'auto' },
        },
    }),
}))
vi.mock('@/composables/useTalosMobileDictation', async () => {
    const { ref } = await import('vue')
    return {
        useTalosMobileDictation: () => ({
            visible: ref(true), status: ref('idle'), level: ref(0), error: ref(''), errorCode: ref(null),
            toggle: vi.fn(), cancel: vi.fn(), finisci: vi.fn(), dimenticaErrore: vi.fn(),
        }),
    }
})
vi.mock('@/lib/harness/r4/clienteR4', () => ({
    talosClienteR4: (): TalosR4ClientePonte => ({
        richiesta: async (r) => {
            stato.richieste.push(`${r.metodo} ${r.percorso}`)
            const dati = r.metodo === 'GET' && r.percorso === '/api/v1/sessions'
                ? { items: [{ sessionId: SESSIONE, nome: 'Prova', permessi: 'Full access', permessiPerAttrezzo: {}, modello: 'deepseek:deepseek-v4-pro' }] }
                : {}
            return { stato: 200, corpo: JSON.stringify({ ok: true, data: dati }) }
        },
        apriFlusso: async (f) => { stato.flussi.push(f) },
        chiudiFlusso: async () => undefined,
        apriTerminale: async () => undefined,
        scriviTerminale: async () => undefined,
        ridimensionaTerminale: async () => undefined,
        chiudiTerminale: async () => undefined,
        addListener: async (evento, a) => { (stato.ascoltatori[evento] ??= []).push(a as never); return { remove: async () => undefined } },
    }),
}))

import CodiceR4Screen from '@/screens/CodiceR4Screen.vue'
import TalosMobileStatusMessage from '@/components/chat/TalosMobileStatusMessage.vue'

const PULSANTE = '[data-testid="talos-mobile-fault-pick-model"]'
const FOGLIO = '[data-testid="talos-mobile-composer-model-picker"]'
const SCHEDA = '[data-testid="talos-mobile-controlled-fault"]'
async function asciuga() { for (let i = 0; i < 5; i++) { await flushPromises(); await vi.dynamicImportSettled() } }

async function giroFallito(errore: Record<string, unknown>, inizio: Record<string, unknown> = {}) {
    const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
    await asciuga()
    const testo = [
        { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null },
        { type: 'RunStarted', runId: 'g1', input: { consegna: 'Leggi NOTA.md' }, timestamp: 1792045692189, _sequenza: 1, ...inizio },
        { type: 'RunError', timestamp: 1792045692406, _sequenza: 2, ...errore },
    ].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
    for (const a of stato.ascoltatori.r4Pezzo ?? []) (a as (d: unknown) => void)({ id: stato.flussi.at(-1)!.id, testo })
    await asciuga()
    await vi.waitFor(() => expect(w.find(SCHEDA).exists()).toBe(true))
    await asciuga()
    return w
}

const VUOTO = { code: 'PROVIDER_EMPTY_RESPONSE', classe: 'rifiuto-del-modello', messageChiave: 'server.providerOutcome.refused', message: 'The model refused to answer this conversation. Choose another model.' }
const A_META = { code: 'rifiuto-del-modello', classe: 'rifiuto-del-modello', message: 'The model stopped halfway.' }
const CYBER = { code: 'PROVIDER_EMPTY_RESPONSE', classe: 'rifiuto-del-modello', messageChiave: 'server.providerOutcome.refusedCyber', message: 'The model refused: it treats this as cybersecurity work.' }

afterEach(async () => {
    document.body.innerHTML = ''
    stato.ascoltatori = {}
    stato.flussi = []
    stato.richieste = []
    await useTalosLocalization().setMode('en')
})

describe('«Choose another model» on the card of a refusal', () => {
    it.each([['an empty answer', VUOTO], ['an answer cut halfway', A_META], ['cybersecurity work', CYBER]])('CAM-01 %s: the button is on the card and opens the model sheet, and nothing is sent', async (_nome, errore) => {
        const w = await giroFallito(errore)
        const pulsante = w.get(SCHEDA).get(PULSANTE)
        expect(pulsante.text()).toBe('Choose another model')
        expect(pulsante.classes()).toContain('min-h-touch')
        expect(w.find(FOGLIO).exists()).toBe(false)
        const prima = stato.richieste.filter((r) => r.startsWith('POST')).length
        await pulsante.trigger('click')
        await asciuga()
        expect(w.find(FOGLIO).exists()).toBe(true)
        expect(stato.richieste.filter((r) => r.startsWith('POST'))).toHaveLength(prima)
        w.unmount()
    })

    it.each([
        ['a silent model', { code: 'PROVIDER_EMPTY_RESPONSE', message: 'The model answered with neither text nor tools.' }],
        ['a broken network', { code: 'PROVIDER_OUTCOME_UNKNOWN', classe: 'rete', message: 'The provider response was interrupted.' }],
    ])('CAM-02 %s is not a refusal: no button', async (_nome, errore) => {
        const w = await giroFallito(errore)
        expect(w.find(PULSANTE).exists()).toBe(false)
        w.unmount()
    })

    it('CAM-03 in Italian the button and the recognition follow the words of the phone', async () => {
        await useTalosLocalization().setMode('it')
        const w = await giroFallito(VUOTO)
        expect(w.get('[data-testid="talos-mobile-fault-message"]').text()).toContain('Il modello ha rifiutato di rispondere')
        expect(w.get(PULSANTE).text()).toBe('Scegli un altro modello')
        w.unmount()
        expect(eRifiutoDelModello('PROVIDER_EMPTY_RESPONSE', 'Il modello ha rifiutato: lo considera lavoro di sicurezza informatica.')).toBe(true)
        expect(eRifiutoDelModello(null, null)).toBe(false)
    })

    const manda = async (...eventi: Record<string, unknown>[]) => {
        const testo = eventi.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
        for (const a of stato.ascoltatori.r4Pezzo ?? []) (a as (d: unknown) => void)({ id: stato.flussi.at(-1)!.id, testo })
        await asciuga()
    }

    it('CAM-05 a new turn takes the button away from the old refusal, and only the last refusal has it', async () => {
        const w = await giroFallito(VUOTO)
        expect(w.findAll(PULSANTE)).toHaveLength(1)
        // a resumed turn draws no bubble of the person: the button goes away all the same, at once
        await manda({ type: 'RunStarted', runId: 'g2', input: { consegna: 'Leggi NOTA.md' }, timestamp: 1792045693000, _sequenza: 3 })
        expect(w.findAll(SCHEDA)).toHaveLength(1)
        expect(w.find(PULSANTE).exists()).toBe(false)
        await manda({ type: 'RunError', timestamp: 1792045693400, _sequenza: 4, ...VUOTO })
        await vi.waitFor(() => expect(w.findAll(SCHEDA)).toHaveLength(2))
        await asciuga()
        expect(w.findAll(PULSANTE)).toHaveLength(1)
        expect(w.findAll(SCHEDA)[1].find(PULSANTE).exists()).toBe(true)
        w.unmount()
    })

    it('CAM-06 with another model already chosen the button is gone; with the one that refused it stays', async () => {
        const contesto = (modello: string) => ({ contesto: { modello } })
        const altro = await giroFallito(VUOTO, contesto('openrouter:vendor/old-model'))
        expect(altro.find(PULSANTE).exists()).toBe(false)
        altro.unmount()
        const stesso = await giroFallito(VUOTO, contesto('deepseek:deepseek-v4-pro'))
        expect(stesso.find(PULSANTE).exists()).toBe(true)
        stesso.unmount()
    })

    it('CAM-07 the change of model takes the button away, also when the turn did not say its model', async () => {
        const scheda = (metadata: Record<string, unknown>) => ({
            id: 'e', role: 'system', content: '', created_at: '', state: 'failed', model_profile_id: null, run_id: null, reasoning: null,
            metadata: { chat_error: { layer: 'provider', code: VUOTO.code, message: VUOTO.message }, ...metadata },
        })
        for (const metadata of [{}, { modello_del_giro: 'a:one' }]) {
            const modello = ref<string | null>('a:one')
            const w = mount(defineComponent({
                setup() {
                    offriAltroModello(() => undefined, () => modello.value)
                    return () => h(TalosMobileStatusMessage, { message: scheda(metadata) as never })
                },
            }))
            await asciuga()
            await vi.waitFor(() => expect(w.find(PULSANTE).exists()).toBe(true))
            modello.value = 'b:two'
            await asciuga()
            expect(w.find(PULSANTE).exists()).toBe(false)
            w.unmount()
        }
    })

    it('CAM-04 where no screen offers the model sheet the card stays without the button', async () => {
        const w = mount(TalosMobileStatusMessage, {
            props: { message: { id: 'e', role: 'system', content: '', created_at: '', state: 'failed', model_profile_id: null, run_id: null, reasoning: null, metadata: { chat_error: { layer: 'provider', code: VUOTO.code, message: VUOTO.message } } } as never },
        })
        await asciuga()
        expect(w.find(SCHEDA).exists()).toBe(true)
        expect(w.find(PULSANTE).exists()).toBe(false)
    })
})
