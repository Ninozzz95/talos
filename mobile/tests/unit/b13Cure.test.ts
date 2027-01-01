import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { talosContrastRatio } from '@/lib/talosContrast'
import { TALOS_THEME_PRESETS, talosThemeModeVariantStyle } from '@/lib/talosThemes'

/** Review of PR 59 on the phone line: the ink of icons and links, measured in every theme. */
const regole = [
    { file: 'src/components/codice/TalosCodiceR4Terminale.vue', selettore: '.talos-codice-r4-terminale-simbolo', sfondo: '--talos-accent-soft' },
    { file: 'src/components/talos/settings/TalosMobileSettingsBrowserPanel.vue', selettore: '.browser-intro svg', sfondo: '--talos-accent-soft' },
    { file: 'src/components/talos/settings/TalosMobileSettingsBrowserPanel.vue', selettore: '.browser-choice svg', sfondo: '--talos-background' },
    // The scoped style of the terminal already wins on the screen: this keeps the shared rule in step with it.
    { file: 'src/components/codice/codiceR4.css', selettore: '.talos-codice-r4-terminale-ricollega', sfondo: '--talos-window-bg' },
]

describe('PR 59 · contrast', () => {
    it.each(regole)('$selettore in $file is readable in every theme, light and dark', ({ file, selettore, sfondo }) => {
        const corpi = [...readFileSync(file, 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
            .filter(([, nomi]) => nomi!.trim().split('\n').pop()!.trim() === selettore)
            .map(([, , corpo]) => /(?:^|[;\s])color:\s*var\((--talos-[a-z-]+)/u.exec(corpo!)?.[1])
            .filter((colore) => colore !== undefined)
        expect(corpi).toHaveLength(1)
        const sotto = TALOS_THEME_PRESETS.flatMap(({ id }) => (['light', 'dark'] as const).flatMap((modo) => {
            const stile = talosThemeModeVariantStyle(id, modo)
            const rapporto = talosContrastRatio(stile[corpi[0]!]!, stile[sfondo]!, stile)
            return rapporto !== null && rapporto >= 4.5 ? [] : [`${id} ${modo} ${rapporto?.toFixed(2)}`]
        }))
        expect(sotto).toEqual([])
    })
})
