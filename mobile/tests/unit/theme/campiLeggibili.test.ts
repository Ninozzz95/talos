import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Seen on the Pad on 27/12 (light "calm" theme): the model search and the provider key fields were dark
 * grey with dark text. `--talos-input` is mixed from the LINE color of the theme, so it is a border tone:
 * as a field background it is unreadable wherever a light theme has dark lines.
 */
const SRC = join(__dirname, '../../../src')

function sorgenti(cartella: string): string[] {
    return readdirSync(cartella, { withFileTypes: true }).flatMap((voce) => {
        const percorso = join(cartella, voce.name)
        if (voce.isDirectory()) return sorgenti(percorso)
        // Sheets: only the model screens, the first ones to style their fields outside the template (PR 96).
        return /\.vue$|[\\/]models[\\/][^\\/]+\.css$/u.test(percorso) ? [percorso] : []
    })
}

describe('i campi di testo restano leggibili in ogni tema', () => {
    const file = sorgenti(SRC)

    it('CAMPI-01 nessun campo usa il colore delle linee come sfondo', () => {
        // Since PR 96 the model fields are styled in a sheet: the same mistake can sit there too.
        const colpevoli = file.filter((percorso) => /bg-\[var\(--talos-input\)\]|background(?:-color)?:\s*var\(--talos-input\b/u.test(readFileSync(percorso, 'utf8')))
        expect(colpevoli.map((percorso) => percorso.slice(SRC.length + 1).replaceAll('\\', '/'))).toEqual([])
    })

    it('CAMPI-02 al contrario: la ricerca guarda davvero le schermate, e i campi hanno lo sfondo della pagina', () => {
        expect(file.length).toBeGreaterThan(100)
        const catalogo = file.find((percorso) => percorso.endsWith('TalosMobileModelCatalog.vue'))
        expect(readFileSync(catalogo ?? '', 'utf8')).toMatch(/class="model-hub-field"[\s\S]*?type="search"/u)
        const foglio = file.find((percorso) => percorso.endsWith('modelHub.css'))
        expect(readFileSync(foglio ?? '', 'utf8')).toMatch(/\.model-hub-field :is\(input[^{]*\{\s*background: var\(--talos-background\)/u)
    })
})
