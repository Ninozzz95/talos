/**
 * Moves the focus from an open menu to the button that opened it.
 *
 * A menu that is about to disappear cannot receive the focus back after Cancel:
 * call this before opening a dialog, so the dialog captures the trigger as its
 * opener. One file can have many rows, hence the look-up by menu id.
 */
export function returnTalosFocusToMenuTrigger(): void {
    const menuId = document.activeElement?.closest('[role="menu"]')?.id
    if (!menuId) return
    const triggers = document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"][aria-expanded="true"]')
    Array.from(triggers).find(button => button.getAttribute('aria-controls') === menuId)?.focus()
}
