import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'

/**
 * ⛔⛔ Decisioni 207 e 211 dell'owner (04/11/2026 21:04 e 21:23, `desktop/REGISTRO-DECISIONI-OWNER.md`): «Sì, un nome solo ovunque».
 * In italiano «composer», «compositore» e «barra di scrittura» diventano tutti «casella di scrittura»; l'inglese non si tocca.
 * Riga 19 del registro dell'owner, recupero di ac04e22f7. Si guardano solo i TESTI che l'owner vede, non chiavi né commenti.
 */
const VECCHI = /compositor[ei]|barra di scrittura|\bcomposer\b/i

function testi(valore: unknown, percorso: string, fuori: Array<[string, string]>): Array<[string, string]> {
    if (typeof valore === 'string') fuori.push([percorso, valore])
    else if (valore && typeof valore === 'object') for (const [k, v] of Object.entries(valore)) testi(v, `${percorso}.${k}`, fuori)
    return fuori
}

describe('⛔ decisione 207: «casella di scrittura», un nome solo', () => {
    it('CDS-01 nessun testo italiano dell\'app dice «compositore», «barra di scrittura» o «composer»', () => {
        const vecchi = testi(TALOS_IT_MESSAGES, 'it', []).filter(([, t]) => VECCHI.test(t))
        expect(vecchi).toEqual([])
    })

    it('CDS-02 nemmeno i testi italiani copiati dal computer per il Codice', () => {
        const cartella = join(__dirname, '../../../src/lib/harness/r4/testi')
        const vecchi: Array<[string, string]> = []
        for (const nome of readdirSync(cartella).filter((n) => n.endsWith('.json'))) {
            const dati = JSON.parse(readFileSync(join(cartella, nome), 'utf8')) as Record<string, unknown>
            if (dati.it) testi(dati.it, nome, vecchi)
        }
        expect(vecchi.filter(([, t]) => VECCHI.test(t))).toEqual([])
    })

    it('CDS-03 i nomi nuovi, con l\'articolo giusto', () => {
        expect(TALOS_IT_MESSAGES.appearance.composerShape).toBe('Forma della casella di scrittura')
        expect(TALOS_IT_MESSAGES.chat.draftSaveFailed).toBe('TALOS non ha potuto salvare questa bozza. Il testo resta nella casella di scrittura. {detail}')
    })

    it('CDS-04 al contrario: l\'inglese non si tocca (la 207 cambia solo l\'italiano)', () => {
        expect(TALOS_EN_MESSAGES.appearance.composerShape).toBe('Writing bar shape')
    })
})
