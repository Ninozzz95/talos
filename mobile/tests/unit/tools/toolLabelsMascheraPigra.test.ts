import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * Telefono 0.1.51, giro 2 (controllore del 30/11/2026, rilievo ALTO): `toolLabels.ts` importava in modo statico la maschera dei
 * segreti del PC (`harness-ui/src/forme-di-segreto.mjs`), e la strada main.ts → App.vue → chatController.ts → toolLabels.ts la
 * metteva nel pacco d'avvio: 677.462 byte su un tetto di 669.000, `npm run build` fermo, niente APK. Ora la maschera si carica
 * pigra. Queste prove dicono le due cose che contano:
 * - PIG-01: finché la maschera non è caricata, la riga corta non ha dettaglio, mai uno grezzo (un segreto non passa mai);
 * - PIG-02: nessun import statico della maschera in `toolLabels.ts`, che sta nel pacco d'avvio.
 * Il peso vero lo misura il cancello (`scripts/verify-initial-chunk.mjs` dopo `vite build`).
 */
const CHIAVE = ['sk', 'ant', 'api03', 'FINTO0FINTO1FINTO2'].join('-')
const MOBILE = resolve(__dirname, '../../..')

afterEach(() => {
    vi.doUnmock('../../../../harness-ui/src/forme-di-segreto.mjs')
    vi.resetModules()
})

describe('the secret masks of the short line load lazily (phone 0.1.51, giro 2)', () => {
    it('PIG-01: while the masks are still loading the short line shows no detail, never a raw one', async () => {
        vi.resetModules()
        // Una maschera che non arriva mai: il caricamento resta a metà per tutta la prova.
        vi.doMock('../../../../harness-ui/src/forme-di-segreto.mjs', () => new Promise(() => {}))
        const { talosToolActivityDetail } = await import('@/lib/tools/toolLabels')
        expect(talosToolActivityDetail('web_search', JSON.stringify({ query: `chiave ${CHIAVE}` }))).toBeNull()
        expect(talosToolActivityDetail('library_read', JSON.stringify({ id: `doc ${CHIAVE}` }))).toBeNull()
        // Anche una query qualunque: la riga resta senza dettaglio, non a metà.
        expect(talosToolActivityDetail('web_search', JSON.stringify({ query: 'fatturazione elettronica' }))).toBeNull()
    })

    it('PIG-01, the reverse: once the masks have loaded the detail comes back, masked', async () => {
        const { mascheraDeiSegretiPronta, talosToolActivityDetail } = await import('@/lib/tools/toolLabels')
        await mascheraDeiSegretiPronta()
        expect(talosToolActivityDetail('web_search', JSON.stringify({ query: `chiave ${CHIAVE}` }))).toBe('chiave [redacted]')
    })

    it('PIG-02: the start-chunk module of the short line never imports the masks statically', () => {
        const sorgente = readFileSync(resolve(MOBILE, 'src/lib/tools/toolLabels.ts'), 'utf8')
        expect(sorgente).not.toMatch(/^\s*import\s[^;]*from\s+['"][^'"]*forme-di-segreto\.mjs['"]/m)
        expect(sorgente).toMatch(/import\(\s*['"][^'"]*forme-di-segreto\.mjs['"]\s*\)/)
    })
})
