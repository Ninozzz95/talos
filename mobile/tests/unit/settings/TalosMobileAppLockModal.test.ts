// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TalosMobileAppLockModal from '@/components/talos/settings/TalosMobileAppLockModal.vue'

const verify = vi.hoisted(() => vi.fn(async (_pin: string) => false))
const setup = vi.hoisted(() => vi.fn(async (_pin: string) => undefined))
vi.mock('@/services/appLock', async (original) => ({
    ...await original<typeof import('@/services/appLock')>(), verifyAppLockPin: verify, setupAppLockPin: setup,
}))

enableAutoUnmount(afterEach)

const inSheet = <T extends HTMLElement>(id: string) => document.querySelector<T>(`[data-testid="${id}"]`)!
async function type(id: string, value: string) {
    inSheet<HTMLInputElement>(id).value = value
    inSheet(id).dispatchEvent(new Event('input'))
    await flushPromises()
}

describe('TalosMobileAppLockModal and a keystore that does not answer', () => {
    it('verify: a sentence without the raw error, the PIN stays typed and the button works again', async () => {
        verify.mockRejectedValueOnce(new Error('osError: AEADBadTagException')).mockResolvedValueOnce(true)
        const wrapper = mount(TalosMobileAppLockModal, { props: { mode: 'verify' }, attachTo: document.body })
        await type('talos-applock-verify', '481902')
        inSheet('talos-applock-verify-submit').click()
        await flushPromises()
        const sheet = inSheet('talos-applock-modal')
        expect(sheet.textContent).toContain('This device cannot read the saved PIN')
        expect(sheet.textContent).not.toMatch(/osError|AEAD/)
        expect(wrapper.emitted('completed')).toBeUndefined()
        inSheet('talos-applock-verify-submit').click()
        await flushPromises()
        expect(verify).toHaveBeenLastCalledWith('481902')
        expect(wrapper.emitted('completed')).toHaveLength(1)
    })

    it('setup: the PIN is handed over before anything is saved', async () => {
        const wrapper = mount(TalosMobileAppLockModal, { props: { mode: 'setup' }, attachTo: document.body })
        await type('talos-applock-pin', '481902')
        await type('talos-applock-pin-confirm', '481902')
        expect(wrapper.emitted('completed')).toEqual([['481902']])
        expect(setup).not.toHaveBeenCalled()
    })

    it('setup: a weak PIN is refused as soon as it is typed, before the confirmation', async () => {
        const wrapper = mount(TalosMobileAppLockModal, { props: { mode: 'setup' }, attachTo: document.body })
        await type('talos-applock-pin', '123456')
        expect(inSheet('talos-applock-modal').textContent).toContain('Choose a less predictable PIN.')
        expect(inSheet('talos-applock-pin-confirm')).toBeNull()
        expect(inSheet<HTMLInputElement>('talos-applock-pin').value).toBe('')
        await type('talos-applock-pin', '481902')
        expect(inSheet('talos-applock-modal').textContent).not.toContain('Choose a less predictable PIN.')
        await type('talos-applock-pin-confirm', '481902')
        expect(wrapper.emitted('completed')).toEqual([['481902']])
    })
})

/*
 * On a short screen (568x320) the PIN sheet was taller than the window and did
 * not scroll: centring with justify-center pushes the top out of reach. jsdom
 * has no layout, so this pins the structure that makes it scroll.
 */
describe('TalosMobileAppLockModal on short screens', () => {
    for (const mode of ['setup', 'verify'] as const) {
        it(`scrolls its content and keeps the close button outside (${mode})`, () => {
            mount(TalosMobileAppLockModal, { props: { mode }, attachTo: document.body })
            const sheet = document.querySelector<HTMLElement>('[data-testid="talos-applock-modal"]')!
            const scroller = sheet.querySelector<HTMLElement>('.overflow-y-auto')
            expect(scroller, 'the content must scroll').not.toBeNull()
            expect(scroller!.classList).toContain('min-h-0')
            expect(scroller!.classList).toContain('flex-1')
            expect(scroller!.classList, 'justify-center cuts the top').not.toContain('justify-center')

            const inner = scroller!.firstElementChild as HTMLElement
            expect(inner.classList, 'centred only when it fits').toContain('my-auto')
            expect(inner.firstElementChild!.classList, 'the shield is never squeezed').toContain('shrink-0')
            expect(inner.querySelector('h2')).not.toBeNull()
            expect(inner.querySelector('input')).not.toBeNull()

            const header = sheet.querySelector('header')!
            expect(scroller!.contains(header)).toBe(false)
            expect(header.classList, 'the close button keeps its height').toContain('shrink-0')
            expect(header.querySelector('button')).not.toBeNull()
        })
    }
})

/*
 * An 8-digit PIN is 408 px of fixed boxes: wider than a 390 px phone. The boxes
 * keep their size when they fit and share the row when they do not; the field
 * over them stays 48 px high without making the row taller (44 + 2 + 2).
 */
describe('TalosMobileAppLockModal with an 8-digit PIN', () => {
    it('lets the boxes shrink to the sheet and keeps the field 48 px high', () => {
        mount(TalosMobileAppLockModal, { props: { mode: 'setup' }, attachTo: document.body })
        const field = document.querySelector<HTMLInputElement>('[data-testid="talos-applock-modal"] input')!
        const wrapper = field.parentElement!
        expect(wrapper.classList, 'never wider than the sheet').toContain('max-w-full')
        const boxes = [...wrapper.querySelectorAll<HTMLElement>('[aria-hidden="true"] > span')]
        expect(boxes.length).toBeGreaterThan(0)
        for (const box of boxes) {
            expect(box.classList, 'the size when there is room').toContain('size-11')
            expect(box.classList, 'may shrink when there is not').toContain('min-w-0')
        }
        expect(field.classList).toContain('h-touch')
        expect(field.classList).toContain('-top-0.5')
        expect(field.classList).toContain('w-full')
    })
})
