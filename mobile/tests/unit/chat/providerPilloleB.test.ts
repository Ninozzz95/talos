// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import TalosMobileProviderTabs from '@/components/chat/TalosMobileProviderTabs.vue'

enableAutoUnmount(afterEach)
afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

const schede = [
    { id: 'openai', nome: 'OpenAI', quanti: 2 },
    { id: 'anthropic', nome: 'Anthropic', quanti: 12 },
    { id: 'local', nome: 'FornitoreConNomeMoltoLungoSenzaSpazi', quanti: 1 },
]

function monta(attiva: string) {
    return mount(TalosMobileProviderTabs, {
        attachTo: document.body,
        props: {
            schede, attiva, pannello: 'modelli', delModello: 'anthropic',
            etichetta: 'Fornitori', etichettaModelloQui: 'Scelta attuale',
        },
    })
}

describe('B5 pillole dei fornitori', () => {
    it('PIL-01 durante la ricerca una sola scheda resta raggiungibile senza simulare una selezione', async () => {
        const w = monta('')
        expect(w.findAll('[role="tab"][aria-selected="true"]')).toHaveLength(0)
        expect(w.findAll('[role="tab"][tabindex="0"]')).toHaveLength(1)
        const prima = w.get('[data-scheda="openai"]')
        expect(prima.attributes('tabindex')).toBe('0')
        await prima.trigger('keydown', { key: 'End' })
        expect(w.emitted('scegli')).toEqual([['local']])
        expect(document.activeElement).toBe(w.get('[data-scheda="local"]').element)
        await w.setProps({ attiva: 'local' })
        expect(w.get('[role="tab"][tabindex="0"]').text()).toContain(schede[2]!.nome)
    })

    it('PIL-02 avanti e ritorno mostrano pagine intere senza cambiare modello, anche con movimento ridotto', async () => {
        // jsdom non calcola la geometria. Due pillole entrano nella striscia, la terza ha bisogno di una pagina.
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
            return this.getAttribute('role') === 'tablist' ? 224 : 272
        })
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
            return this.textContent?.includes(schede[2]!.nome) ? 370 : 106
        })
        vi.stubGlobal('matchMedia', () => ({ matches: true }))
        const scorrimento = vi.spyOn(Element.prototype, 'scrollTo')
        const w = monta('openai')
        await flushPromises()
        const avanti = w.get('[data-testid="talos-provider-page"]')
        expect(avanti.attributes('aria-label')).toMatch(/More providers|Altri fornitori/u)
        expect(w.findAll('[role="tab"]')).toHaveLength(3)
        expect(w.get('[data-scheda="local"]').text()).toContain(schede[2]!.nome)
        await avanti.trigger('click')
        expect(scorrimento).toHaveBeenLastCalledWith({ left: 224, behavior: 'instant' })
        expect(avanti.attributes('aria-label')).toContain('OpenAI')
        await avanti.trigger('click')
        expect(scorrimento).toHaveBeenLastCalledWith({ left: 0, behavior: 'instant' })
        expect(w.emitted('scegli')).toBeUndefined()
        expect(w.get('[aria-selected="true"]').attributes('data-scheda')).toBe('openai')
        await w.setProps({ schede: schede.slice(0, 2) })
        await flushPromises()
        expect(w.find('[data-testid="talos-provider-page"]').exists()).toBe(false)
    })

    it('PIL-03 al cambio di larghezza la stessa pagina attiva resta allineata al nuovo bordo', async () => {
        let spazio = 224
        let rimisura = () => {}
        vi.stubGlobal('ResizeObserver', class {
            constructor(callback: () => void) { rimisura = callback }
            observe() {}
            disconnect() {}
        })
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
            return this.getAttribute('role') === 'tablist' ? spazio : spazio + 52
        })
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(106)
        const scorrimento = vi.spyOn(Element.prototype, 'scrollTo')
        const w = monta('local')
        await flushPromises()
        expect(scorrimento).toHaveBeenLastCalledWith({ left: 224, behavior: 'instant' })
        w.get('[role="tablist"]').element.scrollLeft = 224
        spazio = 250
        rimisura()
        await flushPromises()
        expect(scorrimento).toHaveBeenLastCalledWith({ left: 250, behavior: 'instant' })
        expect(w.emitted('scegli')).toBeUndefined()
    })
})
