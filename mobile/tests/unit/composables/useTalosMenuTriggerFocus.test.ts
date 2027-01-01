// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { returnTalosFocusToMenuTrigger } from '@/composables/useTalosMenuTriggerFocus'

function trigger(id: string, menuId: string, expanded = true) {
    const button = document.createElement('button')
    button.id = id
    button.setAttribute('aria-haspopup', 'menu')
    button.setAttribute('aria-expanded', String(expanded))
    button.setAttribute('aria-controls', menuId)
    document.body.append(button)
    return button
}

function menuItem(menuId: string) {
    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    menu.id = menuId
    const item = document.createElement('button')
    menu.append(item)
    document.body.append(menu)
    return item
}

afterEach(() => { document.body.replaceChildren() })

describe('returnTalosFocusToMenuTrigger', () => {
    it('MENU-01 focuses the open trigger of this menu, not another one', () => {
        trigger('other-menu', 'menu-b')
        trigger('closed-row', 'menu-a', false)
        const opener = trigger('opener', 'menu-a')
        menuItem('menu-a').focus()
        returnTalosFocusToMenuTrigger()
        expect(document.activeElement).toBe(opener)
    })

    it('MENU-02 leaves the focus alone when no menu holds it', () => {
        trigger('opener', 'menu-a')
        menuItem('menu-a')
        const elsewhere = document.createElement('button')
        document.body.append(elsewhere)
        elsewhere.focus()
        returnTalosFocusToMenuTrigger()
        expect(document.activeElement).toBe(elsewhere)
    })
})
