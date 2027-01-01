import { describe, expect, it } from 'vitest'
import { TALOS_EN_RIPRENDI } from '@/i18n/locales/riprendi.en'
import { TALOS_IT_RIPRENDI } from '@/i18n/locales/riprendi.it'
import { talosSorgenteDellaLingua } from '../../helpers/talosSorgentiLocali'

/*
 * Visto sul Pad il 22/10/2026 (giro dei 5 modelli × 3 varianti): la scheda di un repository di Hugging Face spiegava l'analisi
 * «come fa talosExamineRepo() nello store». Il nome di una funzione del codice e la parola «store» non dicono niente alla
 * persona: regola dell'owner «semplice a primo sguardo». Nessuna stringa dei cataloghi nomina una funzione del codice.
 */
const NOME_DI_FUNZIONE = /\b[A-Za-z_][A-Za-z0-9_]*\(\)/

function vociCon(lingua: 'en' | 'it', regola: RegExp): string[] {
    const sorgente = talosSorgenteDellaLingua(lingua)
    // apici E virgolette doppie (22/10/2026: le voci fra virgolette doppie sfuggivano)
    const voce = /^\s*([A-Za-z0-9_]+):\s*(['"])((?:(?!\2)[^\\]|\\.)*)\2/gm
    const trovate: string[] = []
    for (let m = voce.exec(sorgente); m; m = voce.exec(sorgente)) if (regola.test(m[3])) trovate.push(`${m[1]}: ${m[3]}`)
    return trovate
}

describe('cataloghi senza nomi del codice', () => {
    it('I18N-CODE-01 nessuna stringa inglese o italiana nomina una funzione del codice', () => {
        expect(vociCon('en', NOME_DI_FUNZIONE)).toEqual([])
        expect(vociCon('it', NOME_DI_FUNZIONE)).toEqual([])
        // AL CONTRARIO: il controllo vede davvero un nome di funzione, e non scambia le parentesi di una frase per codice
        expect(NOME_DI_FUNZIONE.test('come fa talosExamineRepo() nello store')).toBe(true)
        expect(NOME_DI_FUNZIONE.test('Quantizzazioni (3)')).toBe(false)
    })

    it('I18N-CODE-02 il controllo legge anche i testi in un file loro, voce per voce', () => {
        const viste = { en: vociCon('en', /./), it: vociCon('it', /./) }
        for (const [chiave, testo] of Object.entries(TALOS_EN_RIPRENDI.resumeHome)) expect(viste.en).toContain(`${chiave}: ${testo}`)
        for (const [chiave, testo] of Object.entries(TALOS_IT_RIPRENDI.resumeHome)) expect(viste.it).toContain(`${chiave}: ${testo}`)
    })
})
