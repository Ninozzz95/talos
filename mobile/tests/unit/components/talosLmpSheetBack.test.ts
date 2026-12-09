// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosLmpSheet from '@/components/talos/models/TalosLmpSheet.vue'
import {
    handleTalosOverlayBack,
    talosOverlayBackActive,
    __resetTalosOverlayBackForTests,
} from '@/composables/useTalosOverlayBack'

/**
 * Pad 09/12/2026: in «I miei modelli», con il foglio ⋮ di un modello aperto, Indietro di Android chiudeva il foglio
 * E usciva da Modelli locali fino a Model Lab. Il foglio non si iscriveva al registro degli strati di Indietro, così
 * App.vue non lo vedeva e risaliva la cronologia: il foglio spariva solo perché spariva la pagina che lo teneva.
 * Lo stesso foglio serve la pagina del repository, quindi la regola vale per entrambi.
 */
beforeEach(() => {
    document.body.innerHTML = ''
    __resetTalosOverlayBackForTests()
})

describe('Indietro con il foglio dei modelli aperto', () => {
    it('chiude solo il foglio, invece di lasciare la pagina', () => {
        const wrapper = mount(TalosLmpSheet, { props: { label: 'Qwen3.5 2B' }, attachTo: document.body })
        expect(talosOverlayBackActive()).toBe(true)
        expect(handleTalosOverlayBack()).toBe(true)
        expect(wrapper.emitted('close')).toHaveLength(1)
        wrapper.unmount()
    })

    it('chiuso il foglio, Indietro torna alla pagina', () => {
        const wrapper = mount(TalosLmpSheet, { props: { label: 'x' }, attachTo: document.body })
        wrapper.unmount()
        expect(talosOverlayBackActive()).toBe(false)
        expect(handleTalosOverlayBack()).toBe(false)
    })
})
