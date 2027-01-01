// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import Panel from '@/components/talos/settings/TalosMobileSettingsUpdatesPanel.vue'
import Sheet from '@/components/updates/TalosMobileUpdateSheet.vue'
import Signal from '@/components/updates/TalosMobileUpdateSignal.vue'
import { talosApplicaStatoAggiornamenti as apply, talosAzzeraAggiornamentiPerTest } from '@/services/appUpdates'
import { talosSegnaleAggiornamento as signal } from '@/lib/updates/segnaleAggiornamento'

const actions = vi.hoisted(() => ({
    install: vi.fn(async () => null),
    schedule: vi.fn(async () => undefined),
    mode: vi.fn(async () => undefined),
    check: vi.fn(async (): Promise<'irraggiungibile' | 'aggiornata' | null> => 'irraggiungibile'),
}))
vi.mock('@/services/appUpdates', async (original) => ({
    ...(await original<typeof import('@/services/appUpdates')>()),
    talosRiavviaOra: actions.install,
    talosAlProssimoAvvio: actions.schedule,
    talosImpostaModoAggiornamenti: actions.mode,
    talosControllaOra: actions.check,
}))

enableAutoUnmount(afterEach)
afterEach(() => {
    talosAzzeraAggiornamentiPerTest()
    Object.assign(signal, { visibile: false, aperto: false, nuova: false, fallita: false })
    vi.clearAllMocks()
})
const ready = { fase: 'PRONTA' as const, versione: '1.2.3', installata: '1.2.2' }
function sheet(chatAlLavoro = false) {
    return mount(Sheet, { props: { chatAlLavoro }, global: { stubs: { teleport: true } } })
}
describe('B20 · aggiornamenti', () => {
    it('27 · il pulsante apre i dettagli e mostra la versione pronta anche senza data', async () => {
        apply(ready)
        const panel = mount(Panel)
        const open = panel.get('[data-testid="talos-updates-install"]')
        expect(open.text()).toBe('View update')
        expect(panel.get('[data-testid="talos-updates-last-check"]').text()).toContain(ready.versione)
        await open.trigger('click')
        expect(signal.aperto).toBe(true)
        expect(actions.install).not.toHaveBeenCalled()
        expect(actions.check).not.toHaveBeenCalled()
    })
    it('27 · un controllo fallito non dichiara TALOS aggiornata', async () => {
        apply({ ultimoControllo: Date.now() })
        const panel = mount(Panel)
        await panel.get('[data-testid="talos-updates-check"]').trigger('click')
        await flushPromises()
        expect(panel.get('[data-testid="talos-updates-check-result"]').text()).toContain('GitHub')
        expect(panel.text()).not.toContain('up to date')
    })
    it('27 · dopo la riapertura un controllo fallito conserva la data senza dichiarare successo', async () => {
        apply({ ultimoControllo: Date.now() })
        const panel = mount(Panel)
        await panel.get('[data-testid="talos-updates-check"]').trigger('click')
        await flushPromises()
        expect(panel.text()).toContain('GitHub')
        expect(panel.text().match(/Last check just now/g)).toHaveLength(1)
        panel.unmount()
        const reopened = mount(Panel)
        // Riaperta, sappiamo solo QUANDO: né «aggiornato» né «non disponibile» (revisione della 138, R1).
        expect(reopened.get('[data-testid="talos-updates-last-check"]').text()).toBe('Last check just now')
        expect(reopened.text().match(/Last check just now/g)).toHaveLength(1)
        expect(reopened.text()).not.toContain('up to date')
    })
    it('27 · una risposta nulla del bridge sostituisce un successo precedente e conserva la data una sola volta', async () => {
        apply({ ultimoControllo: Date.now() })
        actions.check.mockResolvedValueOnce('aggiornata').mockResolvedValueOnce(null)
        const panel = mount(Panel)
        const button = panel.get('[data-testid="talos-updates-check"]')
        await button.trigger('click')
        await flushPromises()
        expect(panel.text().match(/TALOS is up to date/g)).toHaveLength(1)
        await button.trigger('click')
        await flushPromises()
        expect(panel.get('[data-testid="talos-updates-last-check"]').text()).toBe('Check result unavailable.')
        expect(panel.text()).not.toContain('up to date')
        expect(panel.text().match(/Last check just now/g)).toHaveLength(1)
    })
    it('27 · distingue il primo avvio da un controllo senza esito né data', async () => {
        actions.check.mockResolvedValueOnce(null)
        const panel = mount(Panel)
        expect(panel.text()).toContain('Not checked yet.')
        await panel.get('[data-testid="talos-updates-check"]').trigger('click')
        await flushPromises()
        expect(panel.get('[data-testid="talos-updates-last-check"]').text()).toBe('Check result unavailable.')
        expect(panel.text()).not.toContain('Last check')
    })
    it('27 · una versione pronta dal nativo supera il precedente errore di rete', async () => {
        const panel = mount(Panel)
        await panel.get('[data-testid="talos-updates-check"]').trigger('click')
        await flushPromises()
        expect(panel.text()).toContain('GitHub')
        apply(ready)
        await nextTick()
        expect(panel.text()).not.toContain('GitHub')
        expect(panel.get('[data-testid="talos-updates-last-check"]').text()).toContain(ready.versione)
    })
    it('28 · descrizioni e frecce seguono le scelte, Solo Wi-Fi spiega quando si attiva', async () => {
        apply({ automatici: true, scaricaDaSola: false })
        const panel = mount(Panel, { attachTo: document.body })
        const radio = panel.get('[data-mode="avvisa"]')
        expect(radio.attributes('aria-label')).toBe('Only tell me')
        expect(panel.get('#' + radio.attributes('aria-describedby')).text()).toContain('download')
        await radio.trigger('keydown', { key: 'ArrowDown' })
        expect(actions.mode).toHaveBeenCalledWith('spento')
        expect(document.activeElement).toBe(panel.get('[data-mode="spento"]').element)
        expect(radio.attributes('aria-checked')).toBe('true')
        await panel.get('[data-testid="talos-updates-advanced"]').trigger('click')
        const wifi = panel.get('[data-testid="talos-updates-wifi"]')
        expect(wifi.attributes('disabled')).toBeDefined()
        expect(panel.get('#' + wifi.attributes('aria-describedby')).text()).toContain('Download and tell me')
    })
    it('29 · il segnale annuncia un dialogo e resta nascosto quando questo è aperto', async () => {
        Object.assign(signal, { visibile: true, nuova: true })
        const button = mount(Signal)
        expect(button.get('button').attributes('aria-haspopup')).toBe('dialog')
        await button.get('button').trigger('click')
        expect(button.find('button').exists()).toBe(false)
    })
    it('30 · avanzamento accessibile e non annunciato a ogni byte, solo con dimensioni valide', async () => {
        apply({ fase: 'IN_SCARICAMENTO', versione: '1.2.3', scaricati: 43, dimensione: 100 })
        const panel = mount(Panel)
        const offer = sheet()
        for (const w of [panel, offer]) {
            const bar = w.get('progress')
            expect(bar.attributes('aria-label')).toContain('1.2.3')
            expect((bar.element as HTMLProgressElement).position).toBeCloseTo(.43)
            expect(bar.element.closest('[role="status"]')).toBeNull()
            expect(w.text()).toContain('43%')
        }
        apply({ dimensione: 0 })
        await nextTick()
        expect(offer.find('progress').exists()).toBe(false)
        expect(panel.find('progress').exists()).toBe(false)
        expect(offer.get('[data-testid="talos-update-download"]').attributes('disabled')).toBeDefined()
    })
    it('31 · prima della scelta spiega la ripresa automatica, senza permesso non invia nulla', async () => {
        apply({ ...ready, permessoConcesso: false })
        const offer = sheet()
        await offer.get('[data-testid="talos-update-restart"]').trigger('click')
        const button = offer.get('[data-testid="talos-update-open-permission"]')
        const note = offer.get('#' + button.attributes('aria-describedby'))
        expect(note.text()).toContain('automatically')
        expect(note.element.compareDocumentPosition(button.element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        apply({ permessoConcesso: false })
        await nextTick()
        expect(actions.install).not.toHaveBeenCalled()
        apply({ permessoConcesso: true })
        await flushPromises()
        expect(actions.install).toHaveBeenCalledTimes(1)
        expect(offer.text()).not.toContain('Updated to')
    })
    it('31 · la conferma di interruzione precede versione e azioni', async () => {
        apply({ ...ready, permessoConcesso: true })
        const offer = sheet(true)
        await offer.get('[data-testid="talos-update-restart"]').trigger('click')
        const warning = offer.get('[data-testid="talos-update-busy"]')
        expect(warning.element.compareDocumentPosition(offer.get('[data-testid="talos-update-version"]').element)
            & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(offer.get('[data-testid="talos-update-restart"]').attributes('aria-describedby')).toBe(warning.attributes('id'))
        expect(actions.install).not.toHaveBeenCalled()
    })
    it('31 · porta il focus sull’avviso anche con note lunghe, poi sulle istruzioni', async () => {
        apply({ ...ready, permessoConcesso: false })
        const offer = mount(Sheet, { attachTo: document.body, props: { chatAlLavoro: true }, global: { stubs: { teleport: true } } })
        const restart = offer.get('[data-testid="talos-update-restart"]')
        await restart.trigger('click')
        expect(document.activeElement).toBe(offer.get('#talos-update-interruption').element)
        await restart.trigger('click')
        expect(document.activeElement).toBe(offer.get('#talos-update-resume').element)
        expect(actions.install).not.toHaveBeenCalled()
    })
    it('32 · rinvio esplicito, riepilogo persistente solo sullo stato restituito', async () => {
        apply(ready)
        const offer = sheet()
        const exit = offer.get('[data-testid="talos-update-next-launch"]')
        expect(exit.text()).toBe('Install on exit')
        expect(offer.get('#' + exit.attributes('aria-describedby')).text()).toContain('no active tasks')
        await exit.trigger('click')
        await flushPromises()
        expect(actions.schedule).toHaveBeenCalledTimes(1)
        expect(actions.install).not.toHaveBeenCalled()
        expect(offer.emitted('close')).toHaveLength(1)
        apply({ allUscita: true })
        await nextTick()
        const panel = mount(Panel)
        expect(panel.text()).toContain('no active tasks')
        expect(offer.get('[data-testid="talos-update-next-launch-set"]').text()).toContain('no active tasks')
        expect(offer.find('[data-testid="talos-update-next-launch"]').exists()).toBe(false)
    })
    it('32 · tiene installazione ed esito distinti anche dopo un controllo recente', async () => {
        apply({ ...ready, fase: 'IN_INSTALLAZIONE', ultimoControllo: Date.now() })
        const panel = mount(Panel)
        const offer = sheet()
        expect(panel.get('[data-testid="talos-updates-last-check"]').text()).toContain('Installing')
        expect(panel.text()).not.toContain('up to date')
        expect(offer.text()).not.toContain('Updated to')
        apply({ fase: 'AGGIORNATA', appenaAggiornata: '1.2.3', installata: '1.2.3' })
        await nextTick()
        expect(offer.get('[role="status"]').text()).toContain('Updated to 1.2.3')
    })
})
