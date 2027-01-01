import type { Ref } from 'vue'

/**
 * Arrow keys, Home and End inside a `role="radiogroup"` whose buttons are drawn
 * by hand: they move the focus AND choose, wrapping at both ends, like
 * `TalosThemedFilter` does for its own options. Bind the result to `@keydown`
 * on the element that carries the ref.
 */
export function useTalosRadioGroupKeys(group: Ref<HTMLElement | null>): (event: KeyboardEvent) => void {
    return (event) => {
        const buttons = group.value?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
        if (!buttons?.length) return
        const index = Array.from(buttons).indexOf(event.target as HTMLButtonElement)
        if (index < 0) return
        let next: number
        switch (event.key) {
            case 'ArrowLeft':
            case 'ArrowUp': next = (index + buttons.length - 1) % buttons.length; break
            case 'ArrowRight':
            case 'ArrowDown': next = (index + 1) % buttons.length; break
            case 'Home': next = 0; break
            case 'End': next = buttons.length - 1; break
            default: return
        }
        event.preventDefault()
        if (next !== index) {
            buttons[next]?.focus()
            buttons[next]?.click()
        }
    }
}
