// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosMobileToolAuthorizationRecoveryCard
    from '@/components/chat/TalosMobileToolAuthorizationRecoveryCard.vue'

function mountCard(busy = false) {
    return mount(TalosMobileToolAuthorizationRecoveryCard, {
        props: {
            sessionTitle: 'Quarterly planning',
            tools: [{
                tool: 'document_create',
                actions: ['write'],
            }],
            recoveryCount: 1,
            busy,
        },
        global: { stubs: { Teleport: true } },
    })
}

describe('TalosMobileToolAuthorizationRecoveryCard', () => {
    it('TOOL-AUTH-25 explains uncertainty without becoming modal', () => {
        const wrapper = mountCard()
        const card = wrapper.get('[data-testid="talos-tool-recovery"]')

        expect(card.attributes('role')).toBe('dialog')
        expect(card.attributes('aria-modal')).toBeUndefined()
        expect(card.classes()).not.toContain('bg-black/50')
        expect(wrapper.text()).toContain('Quarterly planning')
        expect(wrapper.text()).toContain('Create a document')
        expect(wrapper.text()).toContain('Retrying may repeat an action')
        wrapper.unmount()
    })

    it('TOOL-AUTH-25 exposes explicit retry, cancel, and later outcomes', async () => {
        const wrapper = mountCard()

        await wrapper.get('[data-testid="talos-tool-recovery-retry"]').trigger('click')
        await wrapper.get('[data-testid="talos-tool-recovery-cancel"]').trigger('click')
        await wrapper.get('[data-testid="talos-tool-recovery-later"]').trigger('click')

        expect(wrapper.emitted('retry')).toHaveLength(1)
        expect(wrapper.emitted('cancel')).toHaveLength(1)
        expect(wrapper.emitted('later')).toHaveLength(1)
        wrapper.unmount()
    })

    /**
     * ⛔⭐ Una richiesta CADUTA non è una ripresa a metà.
     *
     * Sulla ripresa il pericolo è rifare un'azione già fatta — da lì l'avviso
     * sul duplicato e il pulsante «Riprova». Su una caduta non c'è niente da
     * riprendere e niente che possa essere già successo: nessuno strumento è
     * mai partito. «Riprova» sarebbe un pulsante che non può funzionare, e
     * l'avviso sul duplicato una paura inventata.
     */
    it('⛔ una richiesta CADUTA dice il motivo e non offre di riprovare', () => {
        const wrapper = mount(TalosMobileToolAuthorizationRecoveryCard, {
            props: {
                sessionTitle: 'Quarterly planning',
                tools: [],
                recoveryCount: 1,
                busy: false,
                error: 'TALOS_TOOL_AUTHORIZATION_CHECKPOINT_INVALID',
            },
            global: { stubs: { Teleport: true } },
        })

        expect(wrapper.find('[data-testid="talos-tool-recovery-retry"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="talos-tool-recovery-warning"]').exists()).toBe(false)
        expect(wrapper.get('[data-testid="talos-tool-recovery-reason"]').text())
            .toContain('TALOS_TOOL_AUTHORIZATION_CHECKPOINT_INVALID')
        expect(wrapper.text()).toContain('A permission request was dropped')
        // ⭐ Dice anche che il telefono NON è stato toccato: è la domanda vera
        // di chi legge «una richiesta è caduta».
        expect(wrapper.text()).toContain('nothing to undo')
        expect(wrapper.find('[data-testid="talos-tool-recovery-unknown-tools"]').exists()).toBe(true)

        // Resta un modo per chiuderla, ed è l'unico pulsante d'azione.
        void wrapper.get('[data-testid="talos-tool-recovery-cancel"]').trigger('click')
        wrapper.unmount()
    })

    it('B9-RECUPERO-01 collega la riprova al rischio di duplicati e la sospende durante il recupero', async () => {
        const wrapper = mountCard()
        const dialog = () => wrapper.get('[role="dialog"]')
        const rinvia = () => wrapper.get('[data-testid="talos-tool-recovery-later"]')
        const retry = wrapper.get('[data-testid="talos-tool-recovery-retry"]')
        const warning = wrapper.get('[data-testid="talos-tool-recovery-warning"]')
        expect(warning.attributes('id')).toBeTruthy()
        expect(retry.attributes('aria-describedby')).toBe(warning.attributes('id'))
        expect(rinvia().text()).toMatch(/\S/u)
        await wrapper.setProps({ busy: true })
        expect(dialog().attributes('aria-busy')).toBe('true')
        expect(rinvia().attributes('disabled')).toBeDefined()
        await dialog().trigger('keydown', { key: 'Escape' })
        expect(wrapper.emitted('later')).toBeUndefined()
        await wrapper.setProps({ busy: false })
        await dialog().trigger('keydown', { key: 'Escape' })
        expect(wrapper.emitted('later')).toEqual([[]])
        expect(wrapper.emitted('retry')).toBeUndefined()
        wrapper.unmount()
    })

    it('prevents duplicate recovery actions while one is running', () => {
        const wrapper = mountCard(true)

        expect(wrapper.get('[data-testid="talos-tool-recovery-retry"]').attributes('disabled'))
            .toBeDefined()
        expect(wrapper.get('[data-testid="talos-tool-recovery-cancel"]').attributes('disabled'))
            .toBeDefined()
        wrapper.unmount()
    })
})

/*
 * Row 23 (telefono di lato): a phone lying sideways is 360-411 points tall. The card grew upwards from the bottom with no
 * ceiling, so with a few tools and the reason its title and its close button left the screen. Like the consent sheet
 * (`TalosMobileToolConsentSheet.vue`, `max-h-[85dvh]` and a scrolling middle): the title row and the buttons stay, the
 * middle scrolls.
 */
describe('TalosMobileToolAuthorizationRecoveryCard fits a phone lying sideways (row 23)', () => {
    it('RECOVERY-LATO-01 a ceiling of 85dvh, title row and buttons fixed, the middle scrolls', () => {
        const w = mount(TalosMobileToolAuthorizationRecoveryCard, {
            props: {
                sessionTitle: 'Quarterly planning',
                tools: [
                    { tool: 'document_create', actions: ['write'] },
                    { tool: 'document_create', actions: ['read'] },
                    { tool: 'document_create', actions: ['delete'] },
                ],
                recoveryCount: 2,
                busy: false,
                error: 'timeout',
            },
            global: { stubs: { Teleport: true } },
        })
        const carta = w.get('[data-testid="talos-tool-recovery"]')
        expect(carta.classes()).toEqual(expect.arrayContaining(['flex', 'flex-col', 'max-h-[85dvh]']))
        const corpo = carta.get('[data-testid="talos-tool-recovery-corpo"]')
        expect(corpo.classes()).toEqual(expect.arrayContaining(['min-h-0', 'flex-1', 'overflow-y-auto']))
        expect(corpo.find('[data-testid="talos-tool-recovery-reason"]').exists()).toBe(true)
        expect(corpo.findAll('.rounded-xl.border')).toHaveLength(3)
        expect(corpo.find('#talos-tool-recovery-title').exists(), 'the title stays out of the scroll').toBe(false)
        expect(corpo.find('[data-testid="talos-tool-recovery-later"]').exists()).toBe(false)
        expect(corpo.find('[data-testid="talos-tool-recovery-cancel"]').exists(), 'the buttons stay out of the scroll').toBe(false)
        for (const figlio of Array.from(carta.element.children)) {
            if (figlio !== corpo.element) expect(figlio.classList.contains('shrink-0'), figlio.outerHTML.slice(0, 80)).toBe(true)
        }
    })
})
