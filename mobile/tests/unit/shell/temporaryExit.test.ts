// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { mount } from '@vue/test-utils'
import { createTalosI18n } from '@/i18n'
import { handleTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { provideTalosTemporaryExit, useTalosTemporaryDraft, useTalosTemporaryExit } from '@/composables/useTalosTemporaryExit'
import TalosTemporaryExitDialog from '@/components/shell/TalosTemporaryExitDialog.vue'

const cleanup: Array<() => void> = []
afterEach(() => {
    while (cleanup.length) cleanup.pop()!()
    document.body.replaceChildren()
})

async function fixture() {
    const source = reactive({ id: 'tmp-a', messages: false, draft: false, locked: false, path: '/', composer: true })
    const run = vi.fn()
    let guard!: ReturnType<typeof provideTalosTemporaryExit>
    const target = { kind: 'open' as const, id: 'other', title: 'Rinnovo <QA>' }
    const Origin = defineComponent({
        setup() {
            useTalosTemporaryDraft(() => source.draft)
            const request = useTalosTemporaryExit()
            return () => h('button', { id: 'origin', onClick: () => request(target, run) }, 'Apri')
        },
    })
    const wrapper = mount(defineComponent({
        setup() {
            guard = provideTalosTemporaryExit({
                activeId: () => source.id, hasMessages: () => source.messages,
                blocked: () => source.locked, route: () => source.path,
            })
            return () => [
                source.composer && h(Origin),
                guard.pending.value && h(TalosTemporaryExitDialog, {
                    exit: guard.pending.value, onStay: guard.stay, onLeave: guard.leave,
                }),
            ]
        },
    }), { attachTo: document.body, global: { plugins: [await createTalosI18n()] } })
    cleanup.push(() => wrapper.unmount())
    const button = wrapper.get<HTMLButtonElement>('#origin')
    const press = async () => {
        button.element.focus()
        await button.trigger('click')
        await nextTick()
    }
    return { source, guard, run, press, button }
}

const surface = () => document.querySelector<HTMLDialogElement>('[data-testid="talos-temporary-exit"]')
const stay = () => surface()!.querySelector<HTMLButtonElement>('[data-testid="talos-temporary-stay"]')!
const leave = () => surface()!.querySelector<HTMLButtonElement>('[data-testid="talos-leave-incognito-confirm"]')!

describe('Uscita da una chat temporanea', () => {
    it.each([[true, false], [false, true], [true, true]])('messaggi %s, bozza %s, conferma una sola volta', async (messages, draft) => {
        const { source, guard, run, press } = await fixture()
        Object.assign(source, { messages, draft })
        await press()
        expect(run).not.toHaveBeenCalled()
        expect(document.activeElement).toBe(stay())
        expect(surface()?.textContent).toContain('Rinnovo <QA>')
        expect(guard.pending.value).toMatchObject({ messages, draft })
        const unexpected = vi.fn()
        guard.requestExit({ kind: 'new' }, unexpected)
        leave().click()
        guard.leave()
        await nextTick()
        expect(run).toHaveBeenCalledTimes(1)
        expect(unexpected).not.toHaveBeenCalled()
        expect(surface()).toBeNull()
    })

    it('mantiene la bozza, ripristina il focus e rilascia Indietro', async () => {
        const { source, run, press, button } = await fixture()
        source.draft = true
        for (const action of ['stay', 'escape', 'back', 'cancel']) {
            await press()
            expect(surface()?.getAttribute('aria-modal')).toBe('true')
            stay().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab', shiftKey: true }))
            expect(document.activeElement).toBe(leave())
            if (action === 'stay') stay().click()
            if (action === 'escape') leave().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
            if (action === 'back') expect(handleTalosOverlayBack()).toBe(true)
            if (action === 'cancel') surface()!.dispatchEvent(new Event('cancel', { cancelable: true }))
            await nextTick()
            expect(document.activeElement).toBe(button.element)
            expect(surface()).toBeNull()
            expect(source.draft).toBe(true)
            expect(run).not.toHaveBeenCalled()
            expect(handleTalosOverlayBack()).toBe(false)
        }
    })

    it.each(['id', 'path', 'locked'] as const)('invalida la destinazione se cambia %s', async key => {
        const { source, run, press, guard } = await fixture()
        source.messages = true
        await press()
        if (key === 'locked') source.locked = true
        else source[key] = 'tmp-b'
        guard.leave()
        await nextTick()
        expect(run).not.toHaveBeenCalled()
        expect(surface()).toBeNull()
    })

    it('⛔ il testo scritto conta anche quando la chat non è a schermo, e solo per la sua chat', async () => {
        const { source, run, guard } = await fixture()
        source.draft = true
        source.composer = false
        await nextTick()
        guard.requestExit({ kind: 'new' }, run)
        await nextTick()
        expect(run).not.toHaveBeenCalled()
        expect(guard.pending.value).toMatchObject({ messages: false, draft: true })
        guard.stay()
        source.id = 'tmp-b'
        guard.requestExit({ kind: 'new' }, run)
        expect(run).toHaveBeenCalledTimes(1)
    })

    it('non interrompe chat vuota, stessa sessione o chat ordinaria', async () => {
        const { source, run, press, guard } = await fixture()
        await press()
        source.draft = true
        guard.requestExit({ kind: 'open', id: source.id, title: 'Attiva' }, run)
        source.id = 'normal'
        await press()
        expect(run).toHaveBeenCalledTimes(3)
        expect(surface()).toBeNull()
    })
})
