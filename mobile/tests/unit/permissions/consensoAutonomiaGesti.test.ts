// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'

/**
 * B19-AUTONOMY — solo il bottone del sì concede l'autonomia. Esc, Indietro di
 * Android e «rifiuta» la annullano: chi esce senza scegliere non ha dato niente.
 */
const back = vi.hoisted(() => ({ close: null as null | (() => void), open: null as null | (() => boolean) }))
vi.mock('@/composables/useTalosOverlayBack', () => ({
    useTalosOverlayBack: (close: () => void, open: () => boolean) => { back.close = close; back.open = open },
}))

enableAutoUnmount(afterEach)
beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }) })
afterEach(() => { vi.useRealTimers() })

async function mountConsent() {
    const Consent = (await import('@/components/talos/permissions/TalosConsensoAutonomia.vue')).default
    return mount(Consent, { props: { aperta: true }, global: { stubs: { Teleport: true } } })
}

it('Esc annulla e non concede', async () => {
    const view = await mountConsent()
    await view.get('[data-testid="talos-consenso-autonomia"]').trigger('keydown', { key: 'Escape' })
    expect(view.emitted('annulla')).toHaveLength(1)
    expect(view.emitted('consenti')).toBeUndefined()
})

it('Indietro di Android annulla e non concede, solo a scheda aperta', async () => {
    const view = await mountConsent()
    expect(back.open?.()).toBe(true)
    back.close?.()
    expect(view.emitted('annulla')).toHaveLength(1)
    expect(view.emitted('consenti')).toBeUndefined()
    await view.setProps({ aperta: false })
    expect(back.open?.()).toBe(false)
})

it('ogni bottone fa solo la sua cosa, e un tocco fuori non concede', async () => {
    const view = await mountConsent()
    await view.get('.fondale').trigger('click')
    expect(view.emitted('consenti')).toBeUndefined()
    await view.get('[data-testid="talos-consenso-annulla"]').trigger('click')
    expect(view.emitted('consenti')).toBeUndefined()
    vi.advanceTimersByTime(1000)
    await view.get('[data-testid="talos-consenso-accetta"]').trigger('click')
    expect(view.emitted('consenti')).toHaveLength(1)
})

it('il secondo tocco di un doppio tocco non concede, neanche riaprendo; il no vale subito', async () => {
    const view = await mountConsent()
    const si = () => view.get('[data-testid="talos-consenso-accetta"]').trigger('click')
    await si()
    vi.advanceTimersByTime(300)
    await si()
    expect(view.emitted('consenti')).toBeUndefined()
    await view.get('[data-testid="talos-consenso-annulla"]').trigger('click')
    expect(view.emitted('annulla')).toHaveLength(1)
    vi.advanceTimersByTime(5000)
    await view.setProps({ aperta: false })
    await view.setProps({ aperta: true })
    await si()
    expect(view.emitted('consenti')).toBeUndefined()
    vi.advanceTimersByTime(400)
    await si()
    expect(view.emitted('consenti')).toHaveLength(1)
})
