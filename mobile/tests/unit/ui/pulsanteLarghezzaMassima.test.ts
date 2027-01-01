/**
 * LARGO-01 (28/12/2026): la regola senza strato sui Button vendorizzati fissava `max-width: 100%` e batteva ogni `max-w-*` di chi lo usa.
 * «Nuova sessione su <PC>» ignorava il suo 45% e con un nome lungo usciva dallo schermo (358 px su 390, misurato in Chromium).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const css = readFileSync(resolve(__dirname, '../../../src/style.css'), 'utf8').replaceAll('\r\n', '\n')
const selettore = ':where([data-slot="button"].h-8, [data-slot="button"].h-9[data-size="lg"])'

describe('LARGO la larghezza massima dei pulsanti', () => {
    it('LARGO-01 il 100% di serie sta in @layer base: un max-w-* del chiamante vince', () => {
        const regole = css.split(selettore).slice(1).map((pezzo) => pezzo.slice(0, pezzo.indexOf('}')))
        const conMassimo = regole.filter((regola) => regola.includes('max-width'))
        expect(conMassimo).toHaveLength(1)
        expect(css).toContain(`@layer base {\n    ${selettore} { max-width: 100%; }\n}`)
    })
})
