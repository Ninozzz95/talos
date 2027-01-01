// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useTalosRadioGroupKeys } from '@/composables/useTalosRadioGroupKeys'

function setup(count = 3) {
    const group = document.createElement('div')
    const chosen = vi.fn()
    const buttons = Array.from({ length: count }, (_, index) => {
        const button = document.createElement('button')
        button.setAttribute('role', 'radio')
        button.addEventListener('click', () => chosen(index))
        group.append(button)
        return button
    })
    document.body.append(group)
    group.addEventListener('keydown', useTalosRadioGroupKeys(ref(group)))
    function press(from: HTMLElement, key: string) {
        from.focus()
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        from.dispatchEvent(event)
        return event
    }
    return { group, buttons, chosen, press }
}

afterEach(() => { document.body.replaceChildren() })

describe('useTalosRadioGroupKeys', () => {
    it.each([
        ['ArrowRight', 0, 1], ['ArrowDown', 1, 2], ['ArrowLeft', 2, 1], ['ArrowUp', 1, 0],
        ['ArrowRight', 2, 0], ['ArrowDown', 2, 0], ['ArrowLeft', 0, 2], ['ArrowUp', 0, 2],
        ['Home', 2, 0], ['End', 0, 2],
    ])('KEYS-01 %s from option %i focuses and chooses option %i once', (key, from, to) => {
        const { buttons, chosen, press } = setup()
        const event = press(buttons[from]!, key)
        expect(event.defaultPrevented).toBe(true)
        expect(document.activeElement).toBe(buttons[to])
        expect(chosen.mock.calls).toEqual([[to]])
    })

    it('KEYS-02 does not choose again the option that already has the focus', () => {
        const { buttons, chosen, press } = setup()
        expect(press(buttons[0]!, 'Home').defaultPrevented).toBe(true)
        expect(chosen).not.toHaveBeenCalled()
    })

    it.each(['Tab', 'Enter', ' ', 'a'])('KEYS-03 leaves the key "%s" to the browser', (key) => {
        const { buttons, chosen, press } = setup()
        expect(press(buttons[0]!, key).defaultPrevented).toBe(false)
        expect(document.activeElement).toBe(buttons[0])
        expect(chosen).not.toHaveBeenCalled()
    })

    it('KEYS-04 ignores keys pressed on something that is not an option', () => {
        const { group, chosen, press } = setup()
        const other = document.createElement('button')
        group.append(other)
        expect(press(other, 'ArrowRight').defaultPrevented).toBe(false)
        expect(document.activeElement).toBe(other)
        expect(chosen).not.toHaveBeenCalled()
    })
})
