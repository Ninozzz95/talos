// @vitest-environment jsdom
/** La domanda «lasciare la chat temporanea?» si carica quando serve: compare davvero, e se non si carica non blocca la persona. */
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useUscitaDellaShell } from '@/composables/useUscitaDellaShell'
import { createTalosI18n } from '@/i18n'
import { talosEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { useTalosMobileToasts } from '@/stores/toasts'

const finestra = () => document.querySelector('[data-testid="talos-temporary-exit"]')
const smonta: Array<() => void> = []
afterEach(() => {
    while (smonta.length) smonta.pop()!()
    vi.doUnmock('@/components/shell/TalosTemporaryExitDialog.vue')
    vi.resetModules()
})

async function shell() {
    const apri = vi.fn()
    let uscita!: ReturnType<typeof useUscitaDellaShell>
    const App = defineComponent({
        setup() {
            uscita = useUscitaDellaShell({
                chat: { activeSession: ref({ id: talosEphemeralSessionId('a') }), messages: [{}], history: [{ id: 'altra', title: 'Rinnovo' }] } as never,
                t: ((chiave: string) => chiave) as never,
                bloccata: () => false, rotta: () => '/', apri,
            })
            return () => uscita.pending.value && h(uscita.DialogoUscita, { exit: uscita.pending.value, onStay: uscita.stay, onLeave: uscita.leave })
        },
    })
    const errori = vi.fn()
    const pagina = mount(App, { attachTo: document.body, global: { plugins: [await createTalosI18n()], config: { errorHandler: errori } } })
    smonta.push(() => pagina.unmount())
    return { uscita, apri, errori }
}

it('⛔ la finestra arriva a richiesta con le sue parole, mai una chiave nuda, e la conferma apre la chat scelta', async () => {
    const { uscita, apri } = await shell()
    expect(finestra()).toBeNull()
    uscita.sidebarSelect('altra')
    await vi.waitFor(() => expect(finestra()).not.toBeNull())
    expect(finestra()!.textContent).toContain('Rinnovo')
    expect(finestra()!.textContent).not.toMatch(/chat\.\w/u)
    expect(apri).not.toHaveBeenCalled()
    document.querySelector<HTMLButtonElement>('[data-testid="talos-leave-incognito-confirm"]')!.click()
    await nextTick()
    expect(apri).toHaveBeenCalledWith('altra')
    expect(finestra()).toBeNull()
})

it('⛔ se la finestra non si carica la domanda si ritira: niente è aperto, e si può chiedere di nuovo', async () => {
    vi.doMock('@/components/shell/TalosTemporaryExitDialog.vue', () => { throw new Error('pezzo mancante') })
    const { uscita, apri } = await shell()
    uscita.sidebarSelect('altra')
    expect(uscita.pending.value).not.toBeNull()
    await vi.waitFor(() => expect(uscita.pending.value).toBeNull())
    await flushPromises()
    expect(apri).not.toHaveBeenCalled()
    // La persona ha toccato e non è successo niente: lo legge, invece di indovinarlo.
    expect(useTalosMobileToasts().items.value.map((avviso) => avviso.message)).toEqual(['chat.exitNotOpened'])
    uscita.sidebarSelect('altra')
    expect(uscita.pending.value).not.toBeNull()
})
