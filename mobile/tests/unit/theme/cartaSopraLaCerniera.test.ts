import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * Row 26 (foldables, posture): half-folded flat on a table (tabletop posture) the hinge runs across the middle of the window, and
 * Chrome on Android describes it with the Viewport Segments API: `(vertical-viewport-segments: 2)` and the top of the lower half
 * in `env(viewport-segment-top 0 1)` (https://developer.chrome.com/docs/web-platform/viewport-segments,
 * https://drafts.csswg.org/mediaqueries-5/#mf-viewport-segments). The three authorization cards grow upwards from the bottom with
 * a ceiling of 85dvh, so there they climbed over the hinge: title on the tilted half, buttons in the crease. In tabletop they stay
 * on the lower half (Material guidance for tabletop: controls on the lower half); the middle already scrolls. A runtime without the
 * API never matches the query: nothing moves. The layout itself is NOT VERIFIED on a device (no foldable at hand).
 */
const leggi = (percorso: string) => readFileSync(resolve(__dirname, '../../../src', percorso), 'utf8')

describe('authorization cards stay below the hinge of a half-folded foldable (row 26)', () => {
    it('CERNIERA-01 style.css caps .talos-carta-in-basso at the lower segment, outside any @layer so it beats max-h-[85dvh]', () => {
        const css = leggi('style.css')
        const m = /@media \(vertical-viewport-segments: 2\) \{\s*\.talos-carta-in-basso \{\s*max-height: ([^;]+);\s*\}\s*\}/u.exec(css)
        expect(m, 'the tabletop rule').not.toBeNull()
        expect(m![1]).toBe('calc(100dvh - env(viewport-segment-top 0 1, 0px) - max(1rem, env(safe-area-inset-bottom)) - 0.75rem)')
        const prima = css.slice(0, m!.index).replace(/\/\*[\s\S]*?\*\//gu, '')
        const profondita = (prima.match(/\{/gu) ?? []).length - (prima.match(/\}/gu) ?? []).length
        expect(profondita, 'at the top level, not inside an @layer or another block').toBe(0)
    })

    it('CERNIERA-02 the consent, recovery and plan cards carry the class', () => {
        for (const file of [
            'components/chat/TalosMobileToolConsentSheet.vue',
            'components/chat/TalosMobileToolAuthorizationRecoveryCard.vue',
            'components/chat/TalosMobilePlanSheet.vue',
        ]) {
            const radice = /<section[^>]*?class="([^"]*)"/u.exec(leggi(file))
            expect(radice?.[1].split(/\s+/u), file).toEqual(expect.arrayContaining(['fixed', 'max-h-[85dvh]', 'talos-carta-in-basso']))
        }
    })
})
