// @vitest-environment jsdom

import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import TalosMobileAttachmentTray from '@/components/chat/TalosMobileAttachmentTray.vue'
import TalosMobileCodaDelGiro from '@/components/chat/TalosMobileCodaDelGiro.vue'
import TalosMobileToolConsentSheet from '@/components/chat/TalosMobileToolConsentSheet.vue'
import type { TalosMobileAttachmentDraft } from '@/composables/useTalosMobileAttachments'

enableAutoUnmount(afterEach)
afterEach(() => { document.body.replaceChildren() })

describe('Chat B · scrittura e azioni in sospeso', () => {
    it('B4-01 il comando della coda mantiene il focus da tastiera e non lo ruba alla bozza al tocco', async () => {
        const view = mount(TalosMobileCodaDelGiro, {
            attachTo: document.body,
            props: {
                voci: [{ id: 'uno', testo: 'Scrivi la sintesi', creataAlle: '2026-12-19T13:00:00Z' }],
                inPausa: true, azione: 'invia-ora', altraChatInCorso: false, salvaModifica: vi.fn(),
            },
        })
        const toggle = () => view.get<HTMLButtonElement>('[data-testid="talos-queue-toggle"]')
        toggle().element.focus()
        for (const expanded of ['true', 'false']) {
            await toggle().trigger('click')
            await nextTick()
            expect(toggle().attributes('aria-expanded')).toBe(expanded)
            expect(document.activeElement === toggle().element).toBe(true)
        }
        const draft = document.body.appendChild(document.createElement('textarea'))
        draft.focus()
        await toggle().trigger('pointerdown')
        await toggle().trigger('click')
        await nextTick()
        expect(document.activeElement).toBe(draft)
        expect(view.emitted('riprendi')).toBeUndefined()
    })

    it('B4-02 mostra il progresso del file per nome solo quando sono noti i byte', async () => {
        const file: TalosMobileAttachmentDraft = {
            id: 'f', displayName: 'Relazione.pdf', source: 'picker', mediaType: 'application/pdf',
            sizeBytes: 4096, status: 'ingesting', vaultFileId: null, grantId: null, bindingId: null,
            permissions: ['model.read'], error: null, progress: { phase: 'sending', sent: 1024, total: 4096 },
        }
        const view = mount(TalosMobileAttachmentTray, { props: { items: [file], busy: true, error: null } })
        const bar = () => view.get<HTMLProgressElement>('progress').element
        expect(bar().getAttribute('aria-label')).toBe(file.displayName)
        expect(bar().position).toBe(0.25)
        await view.setProps({ items: [{ ...file, progress: { phase: 'paused', sent: 2048, total: 4096 } }] })
        expect(bar().position).toBe(0.5)
        expect(view.text()).toContain('Paused')
        for (const progress of [{ phase: 'waiting', sent: 0, total: 4096 }, { phase: 'sending', sent: 0, total: 0 }, null] as const) {
            await view.setProps({ items: [{ ...file, progress }] })
            expect(view.find('progress').exists()).toBe(false)
        }
    })

    it('B4-03 il consenso descrive azione e durata, anche nella variante limitata alle altre chat', async () => {
        const view = mount(TalosMobileToolConsentSheet, {
            props: {
                title: 'Leggi il documento', description: 'Legge il verbale.', actions: ['read'],
                input: { file: 'verbale.md' }, sessionTitle: 'Riunione', pendingCount: 1, allowPersistent: false,
            },
            global: { stubs: { Teleport: true } },
        })
        const descriptions = () => (view.get('[role="dialog"]').attributes('aria-describedby') ?? '')
            .split(' ').filter(Boolean).map(id => view.get('#' + id).text())
        expect(descriptions()).toEqual(['Legge il verbale.', expect.stringMatching(/\S/u)])
        expect(view.find('[data-testid="talos-tool-consent-always"]').exists()).toBe(false)
        await view.setProps({ altraChat: true, allowPersistent: true })
        expect(descriptions()).toEqual(['Legge il verbale.'])
        expect(view.find('[data-testid="talos-tool-consent-always"]').exists()).toBe(false)
        await view.get('[data-testid="talos-tool-consent-deny"]').trigger('click')
        expect(view.emitted('deny')).toEqual([[]])
        expect(view.emitted('allowTurn')).toBeUndefined()
        expect(view.emitted('alwaysAllow')).toBeUndefined()
    })
})
