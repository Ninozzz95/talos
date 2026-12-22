import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Pad, 11/12 (verdict v3598): on a phone lying sideways, after scrolling the Chats list down and back up, every row's «⋮» was
 * drawn OVER the sticky two-row header and took the taps meant for its «+ New». The «⋮» sits in an `absolute` box with a
 * z-index; the sideways header is `position: sticky` with its own z-index, and both live in the same stacking context (the
 * sheet body scroller). With the same value the later element in the document wins, and every row comes after the header.
 *
 * Rule checked here, on the sources (jsdom computes no stacking): each row's «⋮» box stays strictly BELOW the header, and at
 * least 1, so it still paints over its own row's open button, which becomes a stacking context (z 0) while pressed
 * (`.talos-pressable:active { transform }`). The menu it opens is teleported to `body` at `z-[110]`, so it is not affected.
 */

const CHATS = readFileSync(resolve(__dirname, '../../../src/screens/ChatsScreen.vue'), 'utf8')
const TESTA = readFileSync(resolve(__dirname, '../../../src/components/talos/ui/TalosMobileElencoTesta.vue'), 'utf8')
const RIGA_AZIONI = readFileSync(resolve(__dirname, '../../../src/components/talos/ui/TalosRowActions.vue'), 'utf8')

/** The z-index of the sideways header, from its own CSS rule. */
function zDellaTesta(): number {
    const regola = /\.talos-elenco-testa-di-lato\s*\{([^}]*)\}/u.exec(TESTA)
    expect(regola, 'the sideways header rule must exist').not.toBeNull()
    const z = /z-index:\s*(\d+)\s*;/u.exec(regola![1]!)
    expect(z, 'the sideways header must declare its z-index').not.toBeNull()
    return Number(z![1])
}

/** For each `<TalosRowActions` in the Chats rows, the class list of the `<div>` that wraps it. */
function scatoleDeiPuntini(): string[] {
    const scatole: string[] = []
    const re = /<div\b[^>]*\bclass="([^"]*)"[^>]*>\s*<TalosRowActions\b/gu
    for (const m of CHATS.matchAll(re)) scatole.push(m[1]!)
    return scatole
}

/** Tailwind z class → number: `z-10` → 10, `z-[1]` → 1; none → null (z auto). */
function zDiClasse(classi: string): number | null {
    const m = /(?:^|\s)z-(?:\[(\d+)\]|(\d+))(?:\s|$)/u.exec(classi)
    if (!m) return null
    return Number(m[1] ?? m[2])
}

describe('Chats rows: the «⋮» stacks under the sideways header (Pad 11/12, v3598)', () => {
    it('CHATS-PUNTINI-01 both lists (active and archived) wrap their «⋮» in a positioned box', () => {
        const scatole = scatoleDeiPuntini()
        expect(scatole).toHaveLength(2)
        for (const classi of scatole) expect(classi).toMatch(/(?:^|\s)absolute(?:\s|$)/u)
    })

    it('CHATS-PUNTINI-02 each «⋮» box sits strictly below the header z-index, so the header and its «+ New» win the tap', () => {
        const testa = zDellaTesta()
        for (const classi of scatoleDeiPuntini()) {
            const z = zDiClasse(classi)
            expect(z, `«⋮» box "${classi}" needs an explicit z-index`).not.toBeNull()
            expect(z!, `«⋮» box "${classi}" must stack below the header (z ${testa})`).toBeLessThan(testa)
        }
    })

    it('CHATS-PUNTINI-03 each «⋮» box still stacks above its own row (z ≥ 1), and the menu it opens is teleported above everything', () => {
        for (const classi of scatoleDeiPuntini()) expect(zDiClasse(classi)!).toBeGreaterThanOrEqual(1)
        expect(RIGA_AZIONI).toMatch(/<Teleport\b/u)
        expect(RIGA_AZIONI).toMatch(/class="fixed inset-0 z-\[110\]"/u)
    })
})
