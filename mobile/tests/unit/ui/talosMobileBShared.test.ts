// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import TalosRowActions from '@/components/talos/ui/TalosRowActions.vue'
import TalosThemedSegmentedSlider from '@/components/talos/ui/TalosThemedSegmentedSlider.vue'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import TalosThemedFilter from '@/components/talos/ui/TalosThemedFilter.vue'

enableAutoUnmount(afterEach)

const nomeLungo = 'RendicontoSenzaSpazi'.repeat(6) + '.pdf'

describe('B2 controlli e pannelli condivisi', () => {
    it('B2-01 collega la conferma al testo visibile e non lascia riferimenti senza descrizione', async () => {
        const wrapper = mount(TalosMobileConfirmDialog, {
            props: { title: nomeLungo, description: 'Questa operazione è definitiva.' },
            slots: { footer: '<button>Annulla</button><button>Elimina</button>' },
        })
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
        const riferimento = (name: string) => document.getElementById(dialog.getAttribute(name) ?? '')
        expect(riferimento('aria-labelledby')).toBe(dialog.querySelector('h2'))
        expect(riferimento('aria-describedby')).toBe(dialog.querySelector('p'))
        expect(dialog.classList).toContain('overflow-y-auto')
        expect(dialog.querySelector('button')!.parentElement!.classList).toContain('flex-wrap')
        await wrapper.setProps({ description: '' })
        expect(dialog.hasAttribute('aria-describedby')).toBe(false)
    })

    it('B2-02 conserva il titolo lungo del foglio con l’azione a destra e isola lo scorrimento', () => {
        mount(TalosMobileComposerSheet, {
            props: { title: nomeLungo, testid: 'opzioni' },
            slots: { 'header-end': '<button>Azzera</button>' },
        })
        const foglio = document.querySelector('[data-testid="opzioni"]')!
        expect(foglio.getAttribute('aria-label')).toBe(nomeLungo)
        expect(foglio.querySelector('h2')!.classList).toContain('line-clamp-2')
        expect(foglio.querySelector('[data-talos-sheet-body]')!.classList).toContain('overscroll-y-contain')
    })

    it('B2-03 tiene il fuoco dentro la riga spuntata anche nel menu che scorre', async () => {
        const wrapper = mount(TalosRowActions, {
            props: { label: 'Menu', items: [{ id: 'keep', label: nomeLungo, checked: true }] },
            attachTo: document.body,
        })
        await wrapper.get('button').trigger('click')
        await flushPromises()
        const voce = document.querySelector('[role="menuitemcheckbox"]')!
        expect(voce.getAttribute('aria-checked')).toBe('true')
        expect(voce.classList).toContain('focus-visible:ring-inset')
        expect(voce.querySelector('span')!.classList).toContain('wrap-anywhere')
    })

    it('B2-04 rende toccabili la scelta vuota e le opzioni del vero selettore Reka', async () => {
        const wrapper = mount(TalosThemedSelect, {
            props: { ariaLabel: 'Documento', modelValue: 'a', noneLabel: 'Nessuno', items: [{ value: 'a', label: nomeLungo }] },
            attachTo: document.body,
        })
        await wrapper.get('[role="combobox"]').trigger('keydown', { key: 'Enter' })
        await flushPromises()
        const opzioni = document.querySelectorAll('[role="option"]')
        expect(opzioni).toHaveLength(2)
        for (const voce of opzioni) {
            expect(voce.classList).toContain('min-h-touch')
            expect(voce.classList).toContain('wrap-anywhere')
        }
        expect(opzioni[1]!.getAttribute('data-state')).toBe('checked')
        expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it('B2-05 il filtro mantiene lo stile della pagina, il fuoco visibile e la scelta controllata', async () => {
        const wrapper = mount(TalosThemedFilter, {
            props: {
                groupLabel: 'Mostra', modelValue: 'a', options: [{ value: 'a', label: 'Tutti' }, { value: 'b', label: 'Note' }],
                optionClass: (selected: boolean) => selected ? 'scelto' : 'libero',
            },
            attachTo: document.body,
        })
        const [prima, altra] = wrapper.findAll('[role="radio"]')
        await prima!.trigger('keydown', { key: 'ArrowRight' })
        expect(document.activeElement).toBe(altra!.element)
        expect(altra!.classes()).toContain('focus-visible:ring-inset')
        expect(prima!.classes()).toContain('scelto')
        expect(wrapper.emitted('update:modelValue')).toEqual([['b']])
    })

    it('B2-06 la presa verticale dello slider non copre le tacche vicine sul telefono da 320 px', () => {
        // Chromium touch, pannello Modello, quattro tacche. Con una presa quadrata da
        // 48 px, cinque tocchi su dodici cadevano sul pollice anziché sulla pista.
        // jsdom non fa hit testing degli pseudo-elementi: qui fissiamo i limiti CSS.
        const source = readFileSync(resolve(__dirname, '../../../src/components/talos/ui/TalosThemedSegmentedSlider.vue'), 'utf8')
        const root = source.split('.talos-segmented-slider__root {')[1]!.split('}')[0]!
        const grip = source.split('.talos-segmented-slider__thumb::before {')[1]!.split('}')[0]!
        expect(grip).not.toContain('width: var(--talos-touch-target)')
        expect(grip).toContain('inset-inline: 0;')
        expect(grip).toContain('height: var(--talos-touch-target);')
        expect(root).toContain('margin-inline: 1rem;')
    })

    it('B2-07 da cinque a sette livelli il tocco va alla pista Reka anche accanto al pollice', async () => {
        const options = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].map(value => ({ value, label: value }))
        const slider = mount(TalosThemedSegmentedSlider, {
            props: { modelValue: 'high', options, ariaLabel: 'Livello' },
        })
        expect(slider.classes()).toContain('talos-segmented-slider--dense')
        await flushPromises()
        expect(slider.get('[role="slider"]').attributes('aria-valuenow')).toBe('4')
        await slider.setProps({ options: options.slice(0, 6) })
        expect(slider.classes()).toContain('talos-segmented-slider--dense')
        await slider.setProps({ options: options.slice(0, 5) })
        expect(slider.classes()).toContain('talos-segmented-slider--dense')
        await slider.setProps({ options: options.slice(0, 4) })
        expect(slider.classes()).not.toContain('talos-segmented-slider--dense')
        expect(slider.emitted('update:modelValue')).toBeUndefined()
    })
})
