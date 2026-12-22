// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import TalosMobileTestoDalVivo from '@/components/talos/settings/TalosMobileTestoDalVivo.vue'
import { TALOS_EN_MESSAGES as en } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES as it_ } from '@/i18n/locales/it'

enableAutoUnmount(afterEach)

/**
 * 029 (owner 18/12/2026 10:40) — the «Live text» switch in the voice settings. OFF by default; turning it on downloads the
 * model with its sha256 checked; any failure says why in plain words and the switch goes back off; the model can be removed.
 */
function servizio(o: { acceso?: boolean, pronto?: boolean } = {}) {
    let acceso = o.acceso ?? false
    let pronto = o.pronto ?? false
    let avanza: (p: unknown) => void = () => {}
    let chiudi: (v: unknown) => void = () => {}
    return {
        avanza: (p: unknown) => avanza(p),
        chiudi: (esito: { ok: boolean, motivo?: string }) => { if (esito.ok) { pronto = true; acceso = true } else acceso = false; chiudi(esito) },
        acceso: vi.fn(() => acceso),
        pronto: vi.fn(async () => pronto),
        accendi: vi.fn((onProgress: (p: unknown) => void) => { avanza = onProgress; return new Promise<any>((ok) => { chiudi = ok }) }),
        spegni: vi.fn(() => { acceso = false }),
        rimuovi: vi.fn(async () => { pronto = false; acceso = false; return 4 }),
    }
}
const t = (w: ReturnType<typeof mount>, id: string) => w.find(`[data-testid="${id}"]`)
const interruttore = (w: ReturnType<typeof mount>) => w.get('[data-testid="talos-live-text-switch"]')
/** Giudice 19/12/2026: with the model missing the switch asks first; the yes on the card starts the download. */
async function accendiConIlSi(w: ReturnType<typeof mount>) {
    await interruttore(w).trigger('click')
    await flushPromises()
    await w.get('[data-testid="talos-live-text-download-yes"]').trigger('click')
}

describe('029 — the «Live text» switch in the settings', () => {
    it('DALVIVO-UI-01: OFF by default, with the cost and the trade-off said plainly; nothing is downloaded by just opening', async () => {
        const s = servizio()
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
        expect(interruttore(w).attributes('aria-label')).toBe('Live text')
        expect(w.text()).toContain('475 MB')
        expect(w.text()).toContain('battery')
        expect(s.accendi).not.toHaveBeenCalled()
        expect(t(w, 'talos-live-text-remove').exists()).toBe(false)
    })

    it('DALVIVO-UI-02: turning it on downloads with the real progress, then the switch is on', async () => {
        const s = servizio()
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        await accendiConIlSi(w)
        expect(s.accendi).toHaveBeenCalledTimes(1)
        expect(interruttore(w).attributes('disabled')).toBeDefined()
        s.avanza({ fase: 'scarico', fatti: 237_635_882, totali: 475_271_763 })
        await flushPromises()
        expect(t(w, 'talos-live-text-progress').text()).toBe('Downloading: 50%')
        s.avanza({ fase: 'verifica' })
        await flushPromises()
        expect(t(w, 'talos-live-text-progress').text()).toBe('Checking the files…')
        s.chiudi({ ok: true })
        await flushPromises()
        expect(interruttore(w).attributes('aria-checked')).toBe('true')
        expect(t(w, 'talos-live-text-error').exists()).toBe(false)
    })

    it('DALVIVO-UI-03 THE OTHER WAY: a wrong sha256 shows a clear message and the switch goes back off', async () => {
        const s = servizio()
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        await accendiConIlSi(w)
        s.chiudi({ ok: false, motivo: 'TALOS_ASR_DAL_VIVO_IMPRONTA' })
        await flushPromises()
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
        expect(t(w, 'talos-live-text-error').text()).toBe('The downloaded model did not match the official one, so it was deleted. Dictation keeps using the default model.')
        expect(t(w, 'talos-live-text-error').attributes('role')).toBe('alert')
    })

    it('DALVIVO-UI-03b: any other failure also says so, with the switch off', async () => {
        const s = servizio()
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        await accendiConIlSi(w)
        s.chiudi({ ok: false, motivo: 'TALOS_ASR_DAL_VIVO_RETE' })
        await flushPromises()
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
        expect(t(w, 'talos-live-text-error').text()).toBe('The download did not complete (TALOS_ASR_DAL_VIVO_RETE). Dictation keeps using the default model.')
    })

    it('DALVIVO-UI-03c (giudice 12:12, b): no room on the phone says so in words, with the size, and no code on screen', async () => {
        const s = servizio()
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        await accendiConIlSi(w)
        s.chiudi({ ok: false, motivo: 'TALOS_ASR_DAL_VIVO_SPAZIO' })
        await flushPromises()
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
        const testo = t(w, 'talos-live-text-error').text()
        expect(testo).toMatch(/^There is not enough free space on this device: live text needs about [\d,]+ MB\. Free some space and try again\./u)
        expect(testo).not.toContain('TALOS_')
        expect((it_ as any).liveText.noSpace).toMatch(/^Non c’è abbastanza spazio libero su questo dispositivo/u)
    })

    it('DALVIVO-UI-04: turning it off keeps the model; removing it asks first, then frees it and the switch is off', async () => {
        const s = servizio({ acceso: true, pronto: true })
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        expect(interruttore(w).attributes('aria-checked')).toBe('true')
        await interruttore(w).trigger('click')
        await flushPromises()
        expect(s.spegni).toHaveBeenCalledTimes(1)
        expect(s.rimuovi).not.toHaveBeenCalled()
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
        await t(w, 'talos-live-text-remove').trigger('click')
        expect(s.rimuovi).not.toHaveBeenCalled()
        await t(w, 'talos-live-text-remove-yes').trigger('click')
        await flushPromises()
        expect(s.rimuovi).toHaveBeenCalledTimes(1)
        expect(t(w, 'talos-live-text-remove').exists()).toBe(false)
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
    })

    /*
     * Giudice 19/12/2026 11:20 (ROSSO): turning the switch on over a missing model started the ~475 MB download at once, without
     * asking. The removal asked, the download did not. Now the switch asks first, with the size, in the same grammar as the removal
     * card; without a yes nothing is downloaded, the switch stays off and dictation stays on the default model.
     */
    it('DALVIVO-UI-06: with the model missing, turning it on asks first with the size; «not now» downloads nothing and stays off', async () => {
        const s = servizio()
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        await interruttore(w).trigger('click')
        await flushPromises()
        expect(s.accendi).not.toHaveBeenCalled()
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
        const carta = t(w, 'talos-live-text-download-confirm')
        expect(carta.exists()).toBe(true)
        expect(carta.text()).toContain('475 MB')
        expect(t(w, 'talos-live-text-download-yes').text()).toBe('Download 475 MB')
        expect(t(w, 'talos-live-text-download-no').text()).toBe('Not now')
        await t(w, 'talos-live-text-download-no').trigger('click')
        await flushPromises()
        expect(s.accendi).not.toHaveBeenCalled()
        expect(t(w, 'talos-live-text-download-confirm').exists()).toBe(false)
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
        expect(t(w, 'talos-live-text-progress').exists()).toBe(false)
    })

    it('DALVIVO-UI-07: the yes on the card starts the download; the card goes away while it runs', async () => {
        const s = servizio()
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        await interruttore(w).trigger('click')
        await flushPromises()
        await t(w, 'talos-live-text-download-yes').trigger('click')
        await flushPromises()
        expect(s.accendi).toHaveBeenCalledTimes(1)
        expect(t(w, 'talos-live-text-download-confirm').exists()).toBe(false)
        s.chiudi({ ok: true })
        await flushPromises()
        expect(interruttore(w).attributes('aria-checked')).toBe('true')
    })

    it('DALVIVO-UI-10: if checking for the model fails, it still asks first and downloads nothing on its own', async () => {
        const s = servizio()
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        s.pronto.mockImplementationOnce(async () => { throw new Error('check failed') })
        await interruttore(w).trigger('click')
        await flushPromises()
        expect(s.accendi).not.toHaveBeenCalled()
        expect(t(w, 'talos-live-text-download-confirm').exists()).toBe(true)
        expect(interruttore(w).attributes('aria-checked')).toBe('false')
    })

    it('DALVIVO-UI-08 THE OTHER WAY: with the model already on the phone, turning it on asks nothing', async () => {
        const s = servizio({ acceso: false, pronto: true })
        const w = mount(TalosMobileTestoDalVivo, { props: { servizio: s } })
        await flushPromises()
        await interruttore(w).trigger('click')
        await flushPromises()
        expect(t(w, 'talos-live-text-download-confirm').exists()).toBe(false)
        expect(s.accendi).toHaveBeenCalledTimes(1)
        s.chiudi({ ok: true })
        await flushPromises()
        expect(interruttore(w).attributes('aria-checked')).toBe('true')
    })

    it('DALVIVO-UI-09: the card speaks Italian too, with the same size', () => {
        expect((it_ as any).liveText.downloadYes).toBe('Scarica {size} MB')
        expect((it_ as any).liveText.downloadNo).toBe('Non adesso')
        expect((en as any).liveText.downloadBody).toContain('{size} MB')
        expect((it_ as any).liveText.downloadBody).toContain('{size} MB')
    })

    it('DALVIVO-UI-05: every new English text has its Italian, keys without dashes', () => {
        const chiavi = Object.keys((en as any).liveText)
        expect(chiavi.length).toBeGreaterThan(5)
        expect(Object.keys((it_ as any).liveText).sort()).toEqual([...chiavi].sort())
        expect(chiavi.every((k) => !k.includes('-'))).toBe(true)
        expect((it_ as any).liveText.title).toBe('Testo dal vivo')
    })
})
