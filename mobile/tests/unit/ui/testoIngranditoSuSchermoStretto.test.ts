/**
 * Text size 1.3 on a 320 px phone (measured in Chromium): the suggestion chip broke «presentazio/ne» in the middle of a word,
 * and the resting composer hid the second line of its own placeholder («Scrivi a»). At normal size nothing changes.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const leggi = (percorso: string) => readFileSync(resolve(__dirname, '../../../src', percorso), 'utf8').replaceAll('\r\n', '\n')
const regola = (css: string, selettore: string) => {
    const da = css.indexOf(`${selettore} {`)
    expect(da, selettore).toBeGreaterThan(-1)
    return css.slice(da, css.indexOf('}', da))
}

describe('large text on a narrow phone', () => {
    it('breaks the suggestion chips between words: a column is never narrower than its longest word', () => {
        const css = leggi('screens/chatScreen.css')
        expect(regola(css, '.chat-home .talos-prompt-chips')).toContain('repeat(2, minmax(min-content, 1fr))')
        expect(regola(css, '.chat-home .talos-prompt-chip')).toContain('overflow-wrap: break-word;')
    })
    it('lets the resting composer grow with its placeholder when the text is larger', () => {
        const css = leggi('style.css')
        const sostegno = css.slice(css.indexOf('@supports (field-sizing: content)'))
        const campo = regola(sostegno, '.talos-calm-composer.is-compact .talos-calm-prompt:placeholder-shown')
        expect(campo).toContain('field-sizing: content;')
        expect(campo).toContain('height: auto;')
    })
})
