// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import TalosCodiceR4ComandiSheet from '@/components/codice/TalosCodiceR4ComandiSheet.vue'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

/*
 * Riga 285 p5 (Pad 09/12, foto 87-102), the app in Italian:
 * - «Tool Forge» stayed English in the sidebar and on its own page (the PC says «Officina strumenti»);
 * - Code's Commands said «Doctor» while the sidebar says «Diagnostica».
 */
const i18n = config.global.plugins[0] as unknown as {
    global: { locale: { value: string }, setLocaleMessage(locale: string, messages: typeof TALOS_IT_MESSAGES): void }
}
beforeEach(() => {
    i18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
    i18n.global.locale.value = 'it'
})
afterEach(() => {
    i18n.global.locale.value = 'en'
    document.body.innerHTML = ''
})

describe('riga 285 p5: the Italian app speaks Italian', () => {
    it('Commands call the doctor «Diagnostica», like the sidebar', async () => {
        const w = mount(TalosCodiceR4ComandiSheet, { attachTo: document.body, props: { conSessione: true, occupato: false } })
        await flushPromises()
        const voce = document.body.querySelector('[data-comando="doctor"]')!
        expect(voce.textContent).toContain(TALOS_IT_MESSAGES.navigation.doctor)
        expect(voce.textContent).not.toContain('Doctor')
        w.unmount()
    })

    it('Tool Forge has its Italian name in the sidebar and on its page', () => {
        expect(TALOS_IT_MESSAGES.navigation.toolForge).toBe('Officina strumenti')
        expect(TALOS_IT_MESSAGES.toolForge.title).toBe('Officina strumenti')
    })
})
