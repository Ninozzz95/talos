// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { usePendingCrossChatCount } from '@/components/chat/usePendingCrossChatCount'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import Plan from '@/components/chat/TalosMobilePlanSheet.vue'
import Consent from '@/components/chat/TalosMobileToolConsentSheet.vue'
import Recovery from '@/components/chat/TalosMobileToolAuthorizationRecoveryCard.vue'
import { talosBuildPlan } from '@/lib/tools/plan'
import { useTalosLocalization } from '@/i18n'

enableAutoUnmount(afterEach)
const global = { stubs: { Teleport: true } }
const sessionTitle = 'Orione'
const details = {
    title: 'Preventivo', description: 'Leggi il documento', input: { file: 'private-id' },
    actions: ['read'] as const, sessionTitle, pendingCount: 6, allowPersistent: false,
}

it('B19-QUEUE conta le richieste di altre chat anche dietro una richiesta ordinaria', () => {
    const file = { altra_chat: { file_id: 'f1' } }
    const pending = ref([{}, file])
    const count = usePendingCrossChatCount(pending)
    expect(count.value).toBe(1)
    pending.value.push({ altra_chat: { file_id: 'f2' } })
    expect(count.value).toBe(2)
    pending.value.shift()
    expect(count.value).toBe(2)
    pending.value = [{}]
    expect(count.value).toBe(0)
})

it('B19-QUEUE la barra e l’app avvisano contando solo i file di altre chat', () => {
    // La barra ha il suo foglio del permesso: senza lo stesso conto, la X
    // negherebbe richieste di altre chat senza averlo detto.
    const source = (path: string) => readFileSync(join(process.cwd(), 'src', path), 'utf-8')
    expect(source('components/barra/TalosBarraRoot.vue'))
        .toContain(':cross-chat-count="controller.pendingToolAuthorizations.value.filter((r) => r.altra_chat).length"')
    expect(source('App.vue').split(':cross-chat-count="pendingCrossChatCount"')).toHaveLength(3)
})

describe.each(['it', 'en'] as const)('B19 · %s', locale => {
    const italia = locale === 'it'
    const language = () => useTalosLocalization().setMode(locale)

    it('B19-PLAN spiega l’annullamento prima della chiusura e conserva il segnale later', async () => {
        await language()
        const view = mount(Plan, { props: { plan: talosBuildPlan('p1', []), sessionTitle }, global })
        const close = view.get('[data-testid="talos-plan-later"]')
        expect(close.attributes('aria-label')).toBe(italia ? 'Annulla il piano' : 'Cancel plan')
        expect(view.text()).toContain(italia ? 'annulla tutto il piano' : 'cancels the entire plan')
        await close.trigger('click')
        expect(view.emitted('later')).toHaveLength(1)
        expect(view.emitted('approve')).toBeUndefined()
    })

    it('B19-SINGLE rinvia senza negare la richiesta ordinaria', async () => {
        await language()
        const view = mount(Consent, { props: details, global })
        const close = view.get('[data-testid="talos-tool-consent-later"]')
        expect(close.attributes('aria-label')).toBe(italia ? 'Decidi più tardi' : 'Decide later')
        expect(view.find('[data-testid="cross-chat-consequence"]').exists()).toBe(false)
        await close.trigger('click')
        expect(view.emitted('later')).toHaveLength(1)
        expect(view.emitted('deny')).toBeUndefined()
    })

    it('B19-CROSS distingue la coda dei file dalle altre richieste, senza mostrare gli argomenti', async () => {
        await language()
        const view = mount(Consent, { props: { ...details, altraChat: true, crossChatCount: 1 }, global })
        const close = view.get('[data-testid="talos-tool-consent-later"]')
        expect(close.attributes('aria-label')).toBe(italia
            ? 'Chiudi e rifiuta la richiesta per il file di un’altra chat'
            : 'Close and deny the file request from another chat')
        const note = view.get('[data-testid="cross-chat-consequence"]')
        expect(close.attributes('aria-describedby')).toBe(note.attributes('id'))
        expect(note.text()).toContain(italia ? 'questa richiesta' : 'this request')
        await view.setProps({ crossChatCount: 3 })
        expect(view.get('[data-testid="talos-tool-consent-later"]').attributes('aria-label')).toBe(italia
            ? 'Chiudi e rifiuta le richieste per file di altre chat'
            : 'Close and deny file requests from other chats')
        expect(view.get('[data-testid="cross-chat-consequence"]').text()).toContain(italia ? 'le 3 richieste' : 'all 3 pending requests')
        expect(view.get('[data-testid="cross-chat-consequence"]').text()).not.toContain('6')
        expect(view.text()).not.toContain('private-id')
        await view.get('[role="dialog"]').trigger('keydown', { key: 'Escape' })
        expect(view.emitted('later')).toHaveLength(1)
        expect(view.emitted('deny')).toBeUndefined()
        expect(view.emitted('alwaysAllow')).toBeUndefined()
    })

    it('B19-MIXED avvisa anche quando il rinvio coinvolge altri file in coda', async () => {
        await language()
        const view = mount(Consent, { props: { ...details, crossChatCount: 2 }, global })
        expect(view.get('[data-testid="talos-tool-consent-later"]').attributes('aria-label'))
            .toBe(italia ? 'Decidi più tardi' : 'Decide later')
        expect(view.get('[data-testid="cross-chat-consequence"]').text()).toContain('2')
        await view.setProps({ crossChatCount: 0 })
        expect(view.find('[data-testid="cross-chat-consequence"]').exists()).toBe(false)
    })

    it('B19-RECOVERY una richiesta decaduta non permette il nuovo tentativo', async () => {
        await language()
        const view = mount(Recovery, { props: { sessionTitle, tools: [], recoveryCount: 1,
            busy: false, error: 'expired', crossChatCount: 2 }, global })
        expect(view.find('[data-testid="talos-tool-recovery-retry"]').exists()).toBe(false)
        expect(view.get('[data-testid="cross-chat-consequence"]').text()).toContain('2')
        await view.get('[data-testid="talos-tool-recovery-later"]').trigger('click')
        expect(view.emitted('later')).toHaveLength(1)
        expect(view.emitted('retry')).toBeUndefined()
    })
})
