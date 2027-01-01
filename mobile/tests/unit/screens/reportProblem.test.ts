// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { useTalosLocalization } from '@/i18n'
import ReportSheet from '@/components/talos/settings/TalosMobileReportProblemSheet.vue'

const bridge = vi.hoisted(() => ({
    save: vi.fn(), open: vi.fn(), keys: vi.fn(), tooLong: false,
}))
vi.mock('@/services/appUpdates', () => ({ talosAggiornamenti: { installata: '1.8.0' } }))
vi.mock('@/services/secureKeyStore', () => ({ getProviderKey: vi.fn(), listProviderKeyIds: vi.fn() }))
vi.mock('@/lib/report/segnalazioneTelefono', async (importOriginal) => {
    const real = await importOriginal<typeof import('@/lib/report/segnalazioneTelefono')>()
    return {
        ...real,
        talosSegretiNotiDelTelefono: bridge.keys,
        talosApriSegnalazioneSuGitHub: bridge.open,
        talosSalvaSegnalazioneComeFile: bridge.save,
        talosPreparaSegnalazione(input: Parameters<typeof real.talosPreparaSegnalazione>[0]) {
            const report = real.talosPreparaSegnalazione(input)
            // Normally the core shortens the description first. Simulate only its fallback response.
            if (bridge.tooLong) return { ...report, stato: 'troppo-lunga', url: null, urlVuoto: 'https://example.invalid/title' }
            return report
        },
    }
})

enableAutoUnmount(afterEach)
beforeEach(async () => {
    await useTalosLocalization().setMode('en')
    bridge.keys.mockReset().mockResolvedValue([])
    bridge.open.mockReset().mockResolvedValue(true)
    bridge.save.mockReset().mockResolvedValue(undefined)
    bridge.tooLong = false
})

function sheet() {
    return mount(ReportSheet, {
        attachTo: document.body,
        global: { stubs: { TalosMobileComposerSheet: { template: '<div><slot/><slot name="piede"/></div>' } } },
    })
}
async function ready() {
    const page = sheet()
    await vi.dynamicImportSettled()
    await flushPromises()
    return page
}

describe('B19-REPORT · public issue preview', () => {
    it('keeps the title limit visible, associates the warning and makes the full preview reachable', async () => {
        const page = await ready()
        const title = page.get('#talos-report-title')
        expect(title.attributes('maxlength')).toBe('120')
        expect(page.get('[data-testid="talos-report-open"]').attributes('disabled')).toBeDefined()
        await title.setValue('Demo')
        expect(page.get('#' + title.attributes('aria-describedby')).text()).toBe('4 / 120')
        const description = page.get('#talos-report-description')
        expect(page.get('#' + description.attributes('aria-describedby')).text()).toContain('public')
        const preview = page.get('[data-testid="talos-report-preview"]')
        expect(preview.attributes('tabindex')).toBe('0')
        expect(preview.text()).toContain('1.8.0')
        await page.get('[data-testid="talos-report-diagnostics"]').trigger('click')
        expect(preview.text()).not.toContain('1.8.0')
        await page.get('[data-testid="talos-report-save"]').trigger('click')
        expect(bridge.save).toHaveBeenCalledWith(expect.objectContaining({ testo: preview.element.textContent }))
        expect(bridge.open).not.toHaveBeenCalled()
    })

    it('shows the in-progress check and keeps both actions unavailable on error', async () => {
        bridge.keys.mockRejectedValue(new Error('unavailable'))
        const page = sheet()
        expect(page.get('[role="status"]').text()).toMatch(/checking/i)
        expect(page.find('[data-testid="talos-report-preview"]').exists()).toBe(false)
        await page.get('#talos-report-title').setValue('Test')
        await vi.dynamicImportSettled()
        await flushPromises()
        expect(page.get('[data-testid="talos-report-check-failed"]').text()).toContain('blocked')
        expect(page.find('[data-testid="talos-report-preview"]').exists()).toBe(false)
        for (const action of ['save', 'open']) {
            expect(page.get('[data-testid="talos-report-' + action + '"]').attributes('disabled')).toBeDefined()
        }
        expect(bridge.open).not.toHaveBeenCalled()
        expect(bridge.save).not.toHaveBeenCalled()
    })

    it('hides the preview and disables both actions for a blocked field', async () => {
        const dummy = 'synthetic-example-for-redaction'
        bridge.keys.mockResolvedValue([dummy])
        const page = await ready()
        await page.get('#talos-report-title').setValue('Demo')
        await page.get('#talos-report-description').setValue(dummy)
        expect(page.get('[data-testid="talos-report-blocked"]').text()).toContain('description')
        expect(page.find('[data-testid="talos-report-preview"]').exists()).toBe(false)
        expect(page.text()).not.toContain(dummy)
        expect(page.get('[data-testid="talos-report-open"]').attributes('disabled')).toBeDefined()
        expect(page.get('[data-testid="talos-report-save"]').attributes('disabled')).toBeDefined()
    })

    it('warns about a folder path in the text, keeps the text and lets the person go on', async () => {
        const page = await ready()
        await page.get('#talos-report-title').setValue('Demo')
        await page.get('#talos-report-description').setValue('It stops while reading a file')
        expect(page.find('[data-testid="talos-report-path-warning"]').exists()).toBe(false)
        await page.get('#talos-report-description').setValue('It stops on C:\\Users\\Maria\\notes.txt')
        expect(page.get('[data-testid="talos-report-path-warning"]').text()).toContain('may include your name')
        expect(page.get('[data-testid="talos-report-preview"]').text()).toContain('Maria')
        expect(page.get('[data-testid="talos-report-open"]').attributes('disabled')).toBeUndefined()
    })

    it('distinguishes the real shortened description from a title-only handoff', async () => {
        const page = await ready()
        await page.get('#talos-report-title').setValue('Demo')
        await page.get('#talos-report-description').setValue('Test '.repeat(900))
        expect(page.get('[data-testid="talos-report-shortened"]').text()).toContain('shortened')
        expect(page.find('[data-testid="talos-report-too-long"]').exists()).toBe(false)
        await page.get('[data-testid="talos-report-open"]').trigger('click')
        expect(bridge.save).not.toHaveBeenCalled()
        expect(bridge.open).toHaveBeenCalledOnce()
    })

    it.each(['save', 'open'] as const)('restores focus after %s disables the trigger, unless focus has moved', async action => {
        const page = await ready()
        const title = page.get('#talos-report-title')
        await title.setValue('Demo')
        const trigger = page.get('[data-testid="talos-report-' + action + '"]')
        const button = trigger.element as HTMLButtonElement
        button.focus()
        // Chromium blurs the focused button when it becomes disabled. Reproduce that in jsdom.
        bridge[action].mockImplementationOnce(async () => { button.blur(); return false })
        await trigger.trigger('click')
        await flushPromises()
        expect(document.activeElement).toBe(button)

        bridge[action].mockImplementationOnce(async () => { (title.element as HTMLInputElement).focus(); return false })
        await trigger.trigger('click')
        await flushPromises()
        expect(document.activeElement).toBe(title.element)
    })

    it.each(['en', 'it'] as const)('warns in %s that GitHub can open even after the file dialog fails', async locale => {
        await useTalosLocalization().setMode(locale)
        bridge.tooLong = true
        bridge.save.mockRejectedValue(new Error('dismissed'))
        bridge.open.mockResolvedValue(false)
        const page = await ready()
        await page.get('#talos-report-title').setValue('Demo')
        const warning = page.get('[data-testid="talos-report-too-long"]')
        expect(warning.text()).toMatch(locale === 'it' ? /Verifica che il file sia stato salvato/ : /Check that the file was saved/)
        expect(warning.text()).toMatch(locale === 'it' ? /anche se annulli/ : /even if you cancel/)
        expect(warning.text()).toMatch(locale === 'it' ? /solo titolo/ : /title only/)
        await page.get('[data-testid="talos-report-open"]').trigger('click')
        await flushPromises()
        expect(bridge.save).toHaveBeenCalledBefore(bridge.open)
        expect(bridge.open).toHaveBeenCalledWith('https://example.invalid/title')
        expect(page.get('[data-testid="talos-report-open-failed"]').exists()).toBe(true)
    })
})
