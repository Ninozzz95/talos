import { describe, expect, it } from 'vitest'
import { talosStrumentiPerIlModello } from '@/lib/tools/researchTools'
import {
    TALOS_RESEARCH_CONTROL_AZIONE_SBAGLIATA,
    talosChiamataDalModello,
    talosChiamataPerIlTelefono,
    talosFraseNomeDiPrima,
} from '@/lib/tools/chiamataDelModello'
import {
    talosConsensiDiPrima,
    talosInterruttoriDiPrima,
    talosNomeAttuale,
} from '@/lib/tools/nomiDelPc'
import {
    isTalosAgentToolEnabled,
    parseTalosAgentToolEnabled,
    TALOS_AGENT_TOOL_IDS,
} from '@/lib/tools/toolControls'
import { parseTalosToolAuthorizationGrants } from '@/lib/tools/toolAuthorizations'
import { talosToolActivityLabel } from '@/lib/tools/toolLabels'

/*
 * 0.1.54 (owner 10/12/2026 12:36): la chat del telefono offre gli attrezzi coi nomi del PC. Ciò che la persona ha
 * SALVATO coi nomi di prima — interruttori, consensi «sempre», conversazioni — deve continuare a valere.
 */
describe('nomi del PC: i nomi di prima continuano a valere', () => {
    it('il catalogo degli interruttori ha i nomi del PC e non quelli di prima', () => {
        for (const nuovo of ['library_find', 'notes_find', 'tasks_find', 'memory_find', 'research_find', 'naviga']) {
            expect(TALOS_AGENT_TOOL_IDS).toContain(nuovo)
        }
        for (const vecchio of ['library_list', 'library_search', 'notes_list', 'tasks_list', 'memory_search', 'research_list', 'web_read']) {
            expect(TALOS_AGENT_TOOL_IDS).not.toContain(vecchio)
        }
        // Le tre azioni restano interruttori propri, come sul PC (`research_control:pause` …).
        for (const interno of ['research_pause', 'research_resume', 'research_cancel']) {
            expect(TALOS_AGENT_TOOL_IDS).toContain(interno)
        }
    })

    it('impostazioni salvate coi nomi di prima: uno spento spegne il nome nuovo', () => {
        const salvate = { library_list: true, library_search: false, web_read: false, memory_search: false, notes_list: true }
        const lette = parseTalosAgentToolEnabled(salvate)
        expect(lette.library_find).toBe(false)
        expect(lette.naviga).toBe(false)
        expect(lette.memory_find).toBe(false)
        expect(lette.notes_find).toBe(true)
        expect(isTalosAgentToolEnabled('naviga', lette)).toBe(false)
    })

    it('una scelta già fatta sul nome nuovo vince su quella di prima', () => {
        expect(talosInterruttoriDiPrima({ web_read: false, naviga: true })).toEqual({ naviga: true })
        expect(parseTalosAgentToolEnabled({ web_read: false, naviga: true }).naviga).toBe(true)
    })

    it('consensi «sempre» salvati coi nomi di prima passano al nome nuovo', () => {
        const grant = (tool: string, actions: string[]) => ({
            schema_version: 1, tool, actions, scope: 'device', granted_at: '2026-12-01T10:00:00.000Z',
        })
        const letti = parseTalosToolAuthorizationGrants({
            schema_version: 1,
            revision: 4,
            grants: { web_read: grant('web_read', ['outbound', 'write']), research_resume: grant('research_resume', ['outbound']) },
        })
        expect(letti.grants.naviga?.tool).toBe('naviga')
        expect(letti.grants.naviga?.actions).toEqual(['outbound', 'write'])
        expect(letti.grants.web_read).toBeUndefined()
        // Il nome interno per azione resta se stesso.
        expect(letti.grants.research_resume?.actions).toEqual(['outbound'])
    })

    it('due nomi di prima che diventano uno: resta solo ciò che entrambi concedevano', () => {
        const g = (tool: string, actions: string[]) => ({ schema_version: 1, tool, actions, scope: 'device', granted_at: 'x' })
        const fuori = talosConsensiDiPrima({ library_list: g('library_list', ['read', 'write']), library_search: g('library_search', ['read']) })
        expect(fuori).toEqual({ library_find: { ...g('library_find', ['read']) } })
    })

    it('il modello che chiama un nome di prima riceve la frase del PC e niente gira', () => {
        expect(talosFraseNomeDiPrima('library_search')).toBe(
            'library_search was replaced by library_find. Call library_find with arguments like {"query": "words to find"}. Nothing was done.',
        )
        expect(talosFraseNomeDiPrima('research_pause')).toBe(
            'research_pause was replaced by research_control. Call research_control with arguments like {"id": "…", "action": "pause"}. Nothing was done.',
        )
        expect(talosFraseNomeDiPrima('web_read')).toContain('replaced by naviga')
        expect(talosFraseNomeDiPrima('library_find')).toBeNull()
    })

    it('research_control diventa l\'attrezzo interno della sua azione, col solo id', () => {
        const chiamata = { id: 'c1', name: 'research_control', arguments: '{"id":"r-7","action":"resume"}' }
        expect(talosChiamataPerIlTelefono(chiamata)).toEqual({ id: 'c1', name: 'research_resume', arguments: '{"id":"r-7"}' })
        const sbagliata = { id: 'c2', name: 'research_control', arguments: '{"id":"r-7","action":"toString"}' }
        expect(talosChiamataPerIlTelefono(sbagliata)).toBe(sbagliata)
        const altra = { id: 'c3', name: 'notes_find', arguments: '{}' }
        expect(talosChiamataPerIlTelefono(altra)).toBe(altra)
    })

    it('all\'ingresso del giro: nome di prima → frase; research_control → azione interna; azione sbagliata → frase; il resto passa', () => {
        expect(talosChiamataDalModello({ id: 'a', name: 'research_list', arguments: '{}' }))
            .toEqual({ frase: talosFraseNomeDiPrima('research_list') })
        expect(talosChiamataDalModello({ id: 'b', name: 'research_cancel', arguments: '{"id":"r"}' }))
            .toEqual({ frase: talosFraseNomeDiPrima('research_cancel') })
        expect(talosChiamataDalModello({ id: 'c', name: 'research_control', arguments: '{"id":"r","action":"pause"}' }))
            .toEqual({ chiamata: { id: 'c', name: 'research_pause', arguments: '{"id":"r"}' } })
        expect(talosChiamataDalModello({ id: 'd', name: 'research_control', arguments: '{"id":"r","action":"stop"}' }))
            .toEqual({ frase: TALOS_RESEARCH_CONTROL_AZIONE_SBAGLIATA })
        const passa = { id: 'e', name: 'naviga', arguments: '{"url":"https://example.com"}' }
        expect(talosChiamataDalModello(passa)).toEqual({ chiamata: passa })
    })

    it('il modello vede un solo research_control, al posto della prima delle tre azioni', () => {
        const nomi = (lista: Array<{ name: string }>) => talosStrumentiPerIlModello(lista).map((t) => t.name)
        expect(nomi([{ name: 'research_find' }, { name: 'research_pause' }, { name: 'research_read' }, { name: 'research_cancel' }]))
            .toEqual(['research_find', 'research_control', 'research_read'])
        expect(nomi([{ name: 'research_find' }, { name: 'notes_find' }])).toEqual(['research_find', 'notes_find'])
    })

    it('una conversazione salvata coi nomi di prima si legge ancora con le etichette di oggi', () => {
        expect(talosNomeAttuale('library_search')).toBe('library_find')
        expect(talosNomeAttuale('research_cancel')).toBe('research_cancel')
        const etichetta = (name: string) => talosToolActivityLabel({ name, detail: null })
        expect(etichetta('web_read')).toBe(etichetta('naviga'))
        expect(etichetta('memory_search')).toBe(etichetta('memory_find'))
        expect(etichetta('naviga')).not.toBe('naviga')
    })
})
