// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

/**
 * Bozzetto «Modelli locali e Hugging Face» 0.1.52, la carta della Chat (righe 936-960) — giudice v3091: «primo
 * caricamento del modello in Chat e apertura fallita in Chat, prova automatica che percorre la strada vera».
 *
 * La strada vera: la scelta del modello chiama `talosWarmSelectedLocalModel` (come fa `chatController.selectModel`),
 * quella scrive lo stato in `localWarmState`, la carta lo legge e chiede al motore a che punto è. Di finto c'è solo il
 * ponte nativo (`@/services/localEngine`), la misura del telefono e il router: tutto il resto è il codice che parte.
 */
const GB = 1024 ** 3
const MODELLO = '/data/user/0/ai.talos/files/models/unsloth/Qwen3.5-4B-GGUF/main/Qwen3.5-4B-Q4_K_M.gguf'

const motore = vi.hoisted(() => ({
    talosWarmLocalModel: vi.fn(),
    talosLocalModelLoadState: vi.fn(),
    talosCancelLocalModelLoad: vi.fn(),
    talosLocalInstalledModels: vi.fn(),
}))
vi.mock('@/services/localEngine', () => motore)

const misura = vi.hoisted(() => ({
    talosMeasureDevice: vi.fn(),
    talosCurrentThermalState: vi.fn(async () => 'none' as const),
}))
vi.mock('@/services/deviceCapacity', () => misura)

const router = vi.hoisted(() => ({ push: vi.fn(async () => undefined) }))
vi.mock('vue-router', () => ({ useRouter: () => router }))

const { default: TalosMobileLocalOpenCard } = await import('@/components/chat/TalosMobileLocalOpenCard.vue')
const { talosWarmSelectedLocalModel } = await import('@/lib/models/localWarmSelectedModel')
const { talosLocalWarmState, talosLocalWarmSurfaceShown, __resetTalosLocalWarmStateForTests } = await import('@/lib/models/localWarmState')
const { useTalosMobileToasts, __resetToastsForTests } = await import('@/stores/toasts')

/** Un telefono fresco: 3 GB liberi. Il modello da 2,5 GB ne chiede di più da aperto. */
const TELEFONO = {
    totalRamBytes: 8 * GB,
    availableRamBytes: 3 * GB,
    lowMemoryThresholdBytes: 300_000_000,
    freeStorageBytes: 60 * GB,
    abiSupported: true,
    thermal: 'none' as const,
    memoryBandwidthBytesPerSecond: 30_000_000_000,
    deviceModel: 'pad',
    androidSdk: 36,
    cpuCores: 8,
    cpuCapacities: [792, 792, 792, 792, 792, 792, 1024, 1024],
}

const i18n = config.global.plugins[0] as unknown as {
    global: { locale: { value: string }, setLocaleMessage(locale: string, messages: typeof TALOS_IT_MESSAGES): void }
}

/** L'apertura nativa resta aperta finché la prova non decide come finisce. */
function aperturaInSospeso() {
    let chiudi!: (esito: unknown) => void
    motore.talosWarmLocalModel.mockImplementationOnce(() => new Promise((r) => { chiudi = r }))
    return (esito: unknown) => chiudi(esito)
}

const montate: Array<{ unmount: () => void }> = []
function carta() {
    const w = mount(TalosMobileLocalOpenCard, { attachTo: document.body, props: { modelPath: MODELLO } })
    montate.push(w)
    return w
}

beforeEach(() => {
    i18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
    i18n.global.locale.value = 'it'
    __resetTalosLocalWarmStateForTests()
    __resetToastsForTests()
    router.push.mockClear()
    misura.talosMeasureDevice.mockReset().mockResolvedValue(TELEFONO)
    motore.talosWarmLocalModel.mockReset()
    motore.talosLocalModelLoadState.mockReset().mockResolvedValue({ fraction: null, preparingGpu: false })
    motore.talosCancelLocalModelLoad.mockReset().mockResolvedValue(true)
    motore.talosLocalInstalledModels.mockReset().mockResolvedValue({
        models: [{ path: MODELLO, name: 'Qwen3.5-4B-Q4_K_M.gguf', bytes: 2.5 * GB, modifiedAt: 1 }],
        unreadable: [],
    })
})

afterEach(() => {
    while (montate.length) montate.pop()?.unmount()
    i18n.global.locale.value = 'en'
    document.body.innerHTML = ''
})

describe('la carta dell’apertura del modello locale nella Chat (bozzetto 0.1.52, giudice v3091)', () => {
    it('primo caricamento: dice quanto legge dal disco, poi il numero vero quando si muove; «Annulla» lo ferma e lo dice', async () => {
        const finisci = aperturaInSospeso()
        const w = carta()
        expect(talosLocalWarmSurfaceShown()).toBe(true)
        // nessuna apertura in corso: la carta non c'è
        expect(w.find('[data-testid="talos-local-open-card"]').exists()).toBe(false)

        void talosWarmSelectedLocalModel(MODELLO)
        await vi.waitFor(() => expect(w.find('[data-testid="talos-local-open-card"]').exists()).toBe(true))
        const card = () => w.get('[data-testid="talos-local-open-card"]')
        expect(card().attributes('role')).toBe('status')
        expect(card().text()).toContain('Sto aprendo il modello sul dispositivo…')
        // il peso del file arriva di lato, e la carta lo scrive
        await vi.waitFor(() => expect(card().text()).toMatch(/La prima volta legge 2[.,]5 GB dal disco/u))
        // finché il numero non si muove, la barra non ne inventa uno
        expect(w.find('[role="progressbar"]').exists()).toBe(false)
        expect(card().text()).not.toContain('%')

        // il motore comincia a dire a che punto è: la barra diventa vera, la frase della prima volta lascia il posto
        motore.talosLocalModelLoadState.mockResolvedValue({ fraction: 0.42, preparingGpu: true })
        await vi.waitFor(() => expect(card().text()).toContain('Apro il modello: 42%'), { timeout: 3_000 })
        expect(w.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('42')
        expect(card().text()).toContain('Preparo la GPU per la prima volta…')
        expect(card().text()).not.toContain('La prima volta legge')
        // un numero che torna indietro non fa tornare indietro la barra; e al 100% non arriva finché non è aperto
        motore.talosLocalModelLoadState.mockResolvedValue({ fraction: 1, preparingGpu: false })
        await vi.waitFor(() => expect(card().text()).toContain('Apro il modello: 99%'), { timeout: 3_000 })

        // la carta in vista: nessun avviso a comparsa con la stessa notizia
        expect(useTalosMobileToasts().items.value).toHaveLength(0)

        await w.get('[data-testid="talos-local-open-cancel"]').trigger('click')
        expect(w.get('[data-testid="talos-local-open-cancel"]').text()).toBe('Mi fermo…')
        expect(w.get('[data-testid="talos-local-open-cancel"]').attributes('disabled')).toBeDefined()
        await vi.waitFor(() => expect(motore.talosCancelLocalModelLoad).toHaveBeenCalledTimes(1))
        // il nativo, fermato, risponde «non aperto»: per chi l'ha chiesto non è un guasto
        finisci({ opened: false, why: 'failed' })
        await vi.waitFor(() => expect(w.find('[data-testid="talos-local-open-cancelled"]').exists()).toBe(true))
        expect(talosLocalWarmState().value.phase).toBe('cancelled')
        expect(w.text()).toContain('Apertura annullata. Il modello resta sul dispositivo.')
        expect(w.find('[data-testid="talos-local-open-failed"]').exists()).toBe(false)
        expect(useTalosMobileToasts().items.value).toHaveLength(0)
    })

    it('apertura riuscita: «Pronto», senza token al secondo inventati (eccezione 7)', async () => {
        const finisci = aperturaInSospeso()
        const w = carta()
        void talosWarmSelectedLocalModel(MODELLO)
        await vi.waitFor(() => expect(w.find('[data-testid="talos-local-open-card"]').exists()).toBe(true))
        finisci({ opened: true, ms: 9_000, withoutMeasuredProfiles: false })
        await vi.waitFor(() => expect(w.find('[data-testid="talos-local-open-ready"]').exists()).toBe(true))
        expect(w.get('[data-testid="talos-local-open-ready"]').text()).toBe('Pronto')
        expect(w.find('[data-testid="talos-local-open-card"]').exists()).toBe(false)
    })

    it('apertura fallita: la memoria che c’era e quella che serviva, «Riprova» riapre davvero, «Versione più piccola» porta alle versioni', async () => {
        const finisci = aperturaInSospeso()
        const w = carta()
        void talosWarmSelectedLocalModel(MODELLO)
        await vi.waitFor(() => expect(w.find('[data-testid="talos-local-open-card"]').exists()).toBe(true))
        finisci({ opened: false, why: 'failed' })
        await vi.waitFor(() => expect(w.find('[data-testid="talos-local-open-failed"]').exists()).toBe(true))
        const errore = w.get('[data-testid="talos-local-open-failed"]')
        expect(errore.attributes('role')).toBe('alert')
        expect(errore.text()).toContain('Il modello non si è aperto')
        const stato = talosLocalWarmState().value
        expect(stato.phase).toBe('failed')
        expect(stato.freeBytes).toBeGreaterThan(0)
        expect(stato.needBytes).toBeGreaterThan(stato.freeBytes!)
        expect(w.get('[data-testid="talos-local-open-why"]').text()).toMatch(/^All’apertura c’erano \d+([.,]\d+)? GB di memoria libera; ne servono \d+([.,]\d+)? GB\./u)
        // la carta è a schermo: niente avviso a comparsa che ripete il guasto
        expect(useTalosMobileToasts().items.value).toHaveLength(0)

        motore.talosWarmLocalModel.mockResolvedValueOnce({ opened: true, ms: 4_000, withoutMeasuredProfiles: false })
        await w.get('[data-testid="talos-local-open-retry"]').trigger('click')
        await vi.waitFor(() => expect(motore.talosWarmLocalModel).toHaveBeenCalledTimes(2))
        expect(motore.talosWarmLocalModel).toHaveBeenLastCalledWith(MODELLO)
        await vi.waitFor(() => expect(w.find('[data-testid="talos-local-open-ready"]').exists()).toBe(true))

        // di nuovo giù, e questa volta «Versione più piccola»
        motore.talosWarmLocalModel.mockResolvedValueOnce({ opened: false, why: 'failed' })
        void talosWarmSelectedLocalModel(MODELLO)
        await vi.waitFor(() => expect(w.find('[data-testid="talos-local-open-failed"]').exists()).toBe(true))
        await w.get('[data-testid="talos-local-open-smaller"]').trigger('click')
        await flushPromises()
        expect(router.push).toHaveBeenCalledWith({
            name: 'settings-models-local-repo',
            params: { owner: 'unsloth', repo: 'Qwen3.5-4B-GGUF' },
            query: { revision: 'main' },
        })
    })

    it('senza il peso del file non scrive numeri; e la carta di un altro modello resta muta', async () => {
        // il telefono è misurato (senza misura l'apertura anticipata non parte proprio), ma il peso del file no
        motore.talosLocalInstalledModels.mockRejectedValue(new Error('nativo assente'))
        motore.talosWarmLocalModel.mockResolvedValueOnce({ opened: false, why: 'failed' })
        const altra = mount(TalosMobileLocalOpenCard, { attachTo: document.body, props: { modelPath: '/altro.gguf' } })
        montate.push(altra)
        const w = carta()
        await talosWarmSelectedLocalModel(MODELLO)
        await flushPromises()
        expect(w.get('[data-testid="talos-local-open-why"]').text()).toBe('Chiudi le app in sottofondo e riprova, oppure usa una versione più piccola.')
        expect(altra.html()).not.toContain('talos-local-open')
    })

    it('smontata, la carta lascia parlare di nuovo gli avvisi a comparsa', () => {
        const w = carta()
        expect(talosLocalWarmSurfaceShown()).toBe(true)
        w.unmount()
        montate.pop()
        expect(talosLocalWarmSurfaceShown()).toBe(false)
    })
})
