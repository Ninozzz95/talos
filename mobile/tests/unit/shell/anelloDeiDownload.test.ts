// @vitest-environment jsdom

/**
 * Bozzetto 0.1.52 approvato il 02/12/2026, modo «Proposta» (`dlIcon()`): il centro download a tendina non c'è più.
 * Al suo posto un pulsante con l'anello di avanzamento, fermo, rosso se il download si è fermato, che porta a
 * «In arrivo» in «I miei modelli».
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { reactive } from 'vue'

const push = vi.fn()
const setTab = vi.fn()
const transfers = reactive({ items: [] as Array<Record<string, unknown>>, active: false })

vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/stores/localModels', () => ({ talosSetBrowseTab: (tab: string) => setTab(tab) }))
vi.mock('@/stores/modelTransfers', () => ({
    talosModelTransfers: transfers,
    talosRetainModelTransferObserver: () => () => undefined,
}))

const { default: Trigger } = await import('@/components/shell/TalosMobileDownloadRing.vue')
const i18n = config.global.plugins[0] as unknown as {
    global: { locale: { value: string }, setLocaleMessage(locale: string, messages: typeof TALOS_IT_MESSAGES): void }
}

function item(phase: string, have: number, total: number) {
    return { id: 't1', phase, repo: 'unsloth/Qwen3.5-4B-GGUF', paths: ['a.gguf'], modelName: 'Qwen3.5 4B Q4_K_M', haveBytes: have, totalBytes: total, failure: phase === 'failed' ? 'net' : null, resumable: true }
}

describe('l\'anello dei download', () => {
    beforeEach(() => {
        push.mockReset(); setTab.mockReset()
        transfers.items = []
        i18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
        i18n.global.locale.value = 'it'
    })

    it('senza download non c\'è', () => {
        const w = mount(Trigger)
        expect(w.find('[data-testid="talos-download-center-trigger"]').exists()).toBe(false)
    })

    it('niente tendina: l\'anello si riempie e il tocco porta a «In arrivo» nei miei modelli', async () => {
        transfers.items = [item('running', 1, 4)]
        const w = mount(Trigger)
        const button = w.get('[data-testid="talos-download-center-trigger"]')
        expect(button.attributes('aria-haspopup')).toBeUndefined()
        expect(button.attributes('aria-label')).toContain('25%')
        expect(button.find('.animate-pulse').exists()).toBe(false)
        const arc = button.get('[data-testid="talos-download-ring-arc"]')
        const circ = 2 * Math.PI * 17
        expect(Number(arc.attributes('stroke-dashoffset'))).toBeCloseTo(circ * 0.75, 0)
        await button.trigger('click')
        await flushPromises()
        expect(setTab).toHaveBeenCalledWith('installed')
        expect(push).toHaveBeenCalledWith({ name: 'settings-models-local' })
        expect(document.body.querySelector('[data-testid="talos-download-center-content"]')).toBeNull()
    })

    it('un download fermo fa l\'anello rosso', () => {
        transfers.items = [item('failed', 1, 4)]
        const w = mount(Trigger)
        expect(w.get('[data-testid="talos-download-ring-arc"]').attributes('stroke')).toBe('var(--talos-danger-bar)')
    })
})
