import { describe, expect, it, vi } from 'vitest'
import {
    createTalosMobileComposerDraftController as createDraftController,
    type TalosMobileComposerDraftOptions,
} from '@/composables/useTalosMobileComposerDraft'
import { talosTestT } from '../../helpers/talosTestI18n'

function createTalosMobileComposerDraftController(
    options: Omit<TalosMobileComposerDraftOptions, 'translate'>,
) {
    return createDraftController({ ...options, translate: talosTestT('en') })
}

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise
        reject = rejectPromise
    })
    return { promise, resolve, reject }
}

describe('createTalosMobileComposerDraftController', () => {
    it('restores independent drafts and flushes before switching scope', async () => {
        const drafts = new Map<string, string>([['chat-a', 'Draft A'], ['chat-b', 'Draft B']])
        const writes: Array<[string, string]> = []
        const controller = createTalosMobileComposerDraftController({
            load: async (scope) => drafts.get(scope) ?? '',
            save: async (scope, value) => {
                writes.push([scope, value])
                drafts.set(scope, value)
            },
        })

        await controller.activateScope('chat-a')
        expect(controller.prompt.value).toBe('Draft A')
        controller.updatePrompt('Changed A')
        await controller.activateScope('chat-b')

        expect(writes).toContainEqual(['chat-a', 'Changed A'])
        expect(controller.prompt.value).toBe('Draft B')
    })

    it('drops a superseded asynchronous read', async () => {
        const first = deferred<string>()
        const controller = createTalosMobileComposerDraftController({
            load: (scope) => scope === 'chat-a' ? first.promise : Promise.resolve('Draft B'),
            save: vi.fn().mockResolvedValue(undefined),
        })

        const loadingA = controller.activateScope('chat-a')
        const loadingB = controller.activateScope('chat-b')
        await loadingB
        first.resolve('Late A')
        await loadingA

        expect(controller.prompt.value).toBe('Draft B')
        expect(controller.scope.value).toBe('chat-b')
    })

    it('keeps the typed draft and reports a write failure', async () => {
        const controller = createTalosMobileComposerDraftController({
            load: vi.fn().mockResolvedValue(''),
            save: vi.fn().mockRejectedValue(new Error('disk full')),
        })
        await controller.activateScope('chat-a')
        controller.updatePrompt('Do not lose this')

        await controller.flush()

        expect(controller.prompt.value).toBe('Do not lose this')
        expect(controller.error.value).toContain('disk full')
    })
})

/** 31/12, live on the tablet (2 of 2): typing before a slow read replaced the draft kept in "New chat", for good. */
describe('a saved draft that is read late', () => {
    function disk(initial: Record<string, string>) {
        const drafts = new Map(Object.entries(initial))
        const gates: Array<ReturnType<typeof deferred<void>>> = []
        const store = (suffix = '') => ({
            load: async (scope: string) => {
                const gate = deferred<void>()
                if (!suffix) {
                    gates.push(gate)
                    await gate.promise
                }
                return drafts.get(scope + suffix) ?? ''
            },
            save: async (scope: string, value: string) => { drafts.set(scope + suffix, value) },
        })
        const open = () => createTalosMobileComposerDraftController({ ...store(), aside: store('.aside'), debounceMs: 0 })
        return { drafts, gates, open }
    }
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

    it('is never written over: what was typed stays in the field and the saved one can be taken back', async () => {
        const { drafts, gates, open } = disk({ new: 'Old draft' })
        const controller = open()
        const opening = controller.activateScope('new')
        controller.updatePrompt('Fresh words')
        await settle()
        expect(drafts.get('new')).toBe('Old draft')

        gates[0]!.resolve()
        await opening
        await settle()
        expect(controller.prompt.value).toBe('Fresh words')
        expect(controller.aside.value).toEqual(['Old draft'])
        expect(drafts.get('new')).toBe('Fresh words')

        // The app is closed and opened again: both are still there.
        const again = open()
        const reopening = again.activateScope('new')
        gates[1]!.resolve()
        await reopening
        expect(again.prompt.value).toBe('Fresh words')
        expect(again.aside.value).toEqual(['Old draft'])

        // Taking it back swaps the two: neither is lost, nothing is merged.
        await again.takeBack()
        expect(again.prompt.value).toBe('Old draft')
        expect(again.aside.value).toEqual(['Fresh words'])
        expect(drafts.get('new')).toBe('Old draft')
        await again.dropAside()
        expect(again.aside.value).toEqual([])
        expect(again.prompt.value).toBe('Old draft')
    })

    it('keeps both when the person leaves the chat before the read ends', async () => {
        const { drafts, gates, open } = disk({ new: 'Old draft', other: 'Other' })
        const controller = open()
        void controller.activateScope('new')
        controller.updatePrompt('Fresh words')
        const next = controller.activateScope('other')
        await settle()
        gates.forEach((gate) => gate.resolve())
        await settle()
        gates.forEach((gate) => gate.resolve())
        await next
        await settle()
        expect(controller.prompt.value).toBe('Other')
        expect(drafts.get('new')).toBe('Fresh words')
        expect(JSON.parse(drafts.get('new.aside')!)).toEqual(['Old draft'])
    })

    it('keeps both when the screen closes before the read ends', async () => {
        const { drafts, gates, open } = disk({ new: 'Old draft' })
        const controller = open()
        void controller.activateScope('new')
        controller.updatePrompt('Fresh words')
        const closing = controller.dispose()
        await settle()
        gates.forEach((gate) => gate.resolve())
        await closing
        expect(drafts.get('new')).toBe('Fresh words')
        expect(JSON.parse(drafts.get('new.aside')!)).toEqual(['Old draft'])
    })

    it('is not written over when the read fails, until a read works', async () => {
        const drafts = new Map([['new', 'Old draft']])
        let broken = true
        const controller = createTalosMobileComposerDraftController({
            load: async (scope) => {
                if (broken) throw new Error('disk busy')
                return drafts.get(scope) ?? ''
            },
            save: async (scope, value) => { drafts.set(scope, value) },
            aside: {
                load: async (scope) => drafts.get(`${scope}.aside`) ?? '',
                save: async (scope, value) => { drafts.set(`${scope}.aside`, value) },
            },
        })
        await controller.activateScope('new')
        controller.updatePrompt('Fresh words')
        expect(await controller.flush()).toBe(false)
        expect(drafts.get('new')).toBe('Old draft')

        broken = false
        expect(await controller.flush()).toBe(true)
        expect(drafts.get('new')).toBe('Fresh words')
        expect(controller.aside.value).toEqual(['Old draft'])
    })

    it('comes back in the field when nothing is left typed there', async () => {
        const { drafts, gates, open } = disk({ new: 'Old draft' })
        const controller = open()
        const opening = controller.activateScope('new')
        controller.updatePrompt('x')
        controller.updatePrompt('')
        gates[0]!.resolve()
        await opening
        expect(controller.prompt.value).toBe('Old draft')
        expect(controller.aside.value).toEqual([])
        expect(drafts.get('new')).toBe('Old draft')
    })
})
