import { beforeAll, describe, expect, it } from 'vitest'
import { mascheraDeiSegretiPronta, talosToolActivityDetail } from '@/lib/tools/toolLabels'

// Giro 2: la maschera si carica pigra, fuori dal pacco d'avvio; queste prove guardano la riga dopo il caricamento.
beforeAll(() => mascheraDeiSegretiPronta())

/**
 * F5, telefono 0.1.51 (rapporto del revisore della 0.1.50, maschere della riga, 22/11/2026): la riga corta della chat del
 * telefono non r4 (`chatController.ts`, `TalosMobileRunDetailsSheet.vue`) prende il dettaglio da `talosToolActivityDetail`, che
 * mostrava la `query` in chiaro, segreto compreso. La riga del Codice r4 lo maschera già col modulo del PC (`eventiR4.ts`,
 * `oscuraPerStruttura`); qui la stessa maschera, PRIMA del taglio a 48 caratteri: un taglio fatto prima lascerebbe a metà la
 * forma della chiave, e la maschera non la riconoscerebbe più.
 * Le chiavi sono finte e costruite a pezzi, così nessun controllo dei segreti le scambia per vere.
 */
const CHIAVE = ['sk', 'ant', 'api03', 'FINTO0FINTO1FINTO2'].join('-')
const GITHUB = ['ghp', 'FINTO0FINTO1FINTO2FINTO3FINTO4FINTO5ab'].join('_')

describe('the short activity line never shows a secret (F5, phone 0.1.51)', () => {
    it('SEG-01: a search query that carries a key shows the mask, not the key', () => {
        const detail = talosToolActivityDetail('web_search', JSON.stringify({ query: `chiave ${CHIAVE}` }))
        expect(detail).not.toContain('FINTO0')
        expect(detail).toBe('chiave [redacted]')
    })

    it('SEG-02: the mask comes before the cut, so a key across the 48th character shows no piece of itself', () => {
        const query = `${'a'.repeat(40)} ${CHIAVE}`
        const detail = talosToolActivityDetail('web_search', JSON.stringify({ query }))
        expect(detail).not.toContain('sk-')
        expect(detail).not.toContain('ant-')
        expect(detail).toBe(`${`${'a'.repeat(40)} [redacted]`.slice(0, 48)}…`)
    })

    it('SEG-03: a file name to save that carries a token is masked too', () => {
        const detail = talosToolActivityDetail('library_export', JSON.stringify({ reference: `note ${GITHUB}.pdf` }))
        expect(detail).not.toContain('FINTO0')
        expect(detail).toContain('[redacted]')
    })

    it('SEG-04: a read whose id is not an address, and carries a key, is masked before the short cut', () => {
        const detail = talosToolActivityDetail('library_read', JSON.stringify({ id: `doc ${CHIAVE}` }))
        expect(detail).not.toContain('FINTO0')
        expect(detail).toBe('doc [redacted]')
    })

    it('SEG-05: an address with a user and password still shows only the site', () => {
        const detail = talosToolActivityDetail('web_read', JSON.stringify({ url: 'https://utente:Passw0rdFinta@www.esempio.it/x' }))
        expect(detail).toBe('esempio.it')
    })

    it('SEG-06, the reverse: an ordinary query stays word for word, and a long one is cut as before', () => {
        expect(talosToolActivityDetail('web_search', JSON.stringify({ query: 'fatturazione elettronica 2026' })))
            .toBe('fatturazione elettronica 2026')
        const lunga = 'come si compila la dichiarazione dei redditi precompilata nel 2026'
        expect(talosToolActivityDetail('web_search', JSON.stringify({ query: lunga }))).toBe(`${lunga.slice(0, 48)}…`)
    })
})
