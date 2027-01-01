/** Keyboard navigation for the button-based view switchers and filters. */
export function navigateRadioGroup(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (!(event.currentTarget instanceof HTMLElement) || !(event.target instanceof HTMLButtonElement)) return

    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]:enabled'))
    const at = buttons.indexOf(event.target)
    if (at < 0) return

    let next: number
    switch (event.key) {
        case 'Home': next = 0; break
        case 'End': next = buttons.length - 1; break
        case 'ArrowLeft':
        case 'ArrowUp': next = (at + buttons.length - 1) % buttons.length; break
        case 'ArrowRight':
        case 'ArrowDown': next = (at + 1) % buttons.length; break
        default: return
    }

    event.preventDefault()
    buttons[next]?.focus()
    buttons[next]?.click()
}
