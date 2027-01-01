// La ragione di un passo fallito, in parole. Dal 31/12/2026 la ricerca approfondita può passare dal piano ChatGPT, che ha codici suoi.
import { describe, expect, it } from 'vitest'
import { talosResearchReason } from '@/lib/research/researchReason'
import { talosTestT } from '../../helpers/talosTestI18n'

describe('talosResearchReason — anche i codici del piano ChatGPT', () => {
    it.each(['en', 'it'] as const)('un codice CHATGPT_ diventa una frase (%s)', (lingua) => {
        const frase = talosResearchReason('CHATGPT_ACCESSO_NON_VALIDO: The ChatGPT connection is not available.', talosTestT(lingua))
        expect(frase).toContain('ChatGPT')
        expect(frase).not.toContain('CHATGPT_')
    })

    it('nessuna fonte ha la sua frase, col rimedio', () => {
        expect(talosResearchReason('TALOS_RESEARCH_NO_DOSSIERS', talosTestT('it'))).toBe('Nessuna fonte trovata. Riprova o cambia motore di ricerca.')
        expect(talosResearchReason('TALOS_RESEARCH_NO_DOSSIERS', talosTestT('en'))).toBe('No sources found. Try again or change the search engine.')
    })

    it('ciò che non è un nostro codice resta com’è: è l’unico indizio', () => {
        for (const crudo of ['chatgpt is busy', 'Unable to resolve host', 'HTTP 503 CHATGPT_X']) {
            expect(talosResearchReason(crudo, talosTestT('it'))).toBe(crudo)
        }
    })
})
