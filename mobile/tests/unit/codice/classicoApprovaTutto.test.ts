/**
 * «Approve all» in the review of the classic Code: under 360 px the shared sheet stretches every `.primary-btn` to the
 * full width, and in the heading, where the button sits beside the title, it left the screen (320 px, measured in Chromium).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const leggi = (percorso: string) => readFileSync(resolve(__dirname, '../../..', percorso), 'utf8').replaceAll('\r\n', '\n')

describe('review heading of the embedded classic', () => {
    it('keeps the button beside the title as wide as its text', () => {
        expect(leggi('src/components/codice/classicoIncorporato.css'))
            .toContain(':host(.talos-embedded) .view-heading > .primary-btn { width: auto; }')
    })
    it('still needs it: the shared sheet stretches the button on narrow screens', () => {
        expect(leggi('public/harness-ui/styles.css')).toMatch(/@media \(max-width: 360px\) \{[^@]*\.primary-btn \{\s*width: 100%;/)
    })
})
