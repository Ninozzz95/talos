import { describe, expect, it } from 'vitest'
import { talosConIlQuandoDelPc, talosIstruzioniDelPc } from '@/lib/chat/istruzioniDelPc'
import { ISTRUZIONI_DI_LAVORO, RIGHE_DEL_CODICE } from '../../../../harness-ui/src/kernel/istruzioni-di-lavoro.mjs'
import { conScegliere, DESCRIZIONI_COL_QUANDO, SCEGLIERE_GLI_ATTREZZI } from '../../../../harness-ui/src/kernel/strumenti-da-soli.mjs'

/*
 * Telefono 0.1.54 (owner 10/12/2026): il prompt della Chat porta i testi del PC dalla STESSA fonte. Queste prove fissano le due
 * metà del patto: il telefono toglie solo ciò che non ha, e il PC (valori di serie) riceve i byte di prima.
 */
describe('istruzioni del PC nella Chat del telefono', () => {
    it('IPC-01 porta «Finish the job», «How to work» e «Choosing tools» del PC, riga per riga', async () => {
        const testo = await talosIstruzioniDelPc()
        for (const riga of ISTRUZIONI_DI_LAVORO.split('\n')) {
            if (RIGHE_DEL_CODICE.includes(riga)) continue
            expect(testo, riga).toContain(riga)
        }
        expect(testo).toContain('Choosing tools')
        expect(testo).toContain('Use web_search, then naviga, for anything current')
    })

    it('IPC-02 toglie solo ciò che il telefono non ha: righe del codice e tool_search; le foto di naviga ora restano (riga 160)', async () => {
        const testo = await talosIstruzioniDelPc()
        for (const riga of RIGHE_DEL_CODICE) expect(testo).not.toContain(riga)
        expect(testo).not.toContain('tool_search')
        expect(testo).toContain('When pictures help (the steps of a repair, a place, a product), find real ones (naviga with images) or draw them with generate_image')
    })

    it('IPC-03 il PC, coi valori di serie, riceve i byte di prima', () => {
        expect(conScegliere(ISTRUZIONI_DI_LAVORO, true)).toBe(`${ISTRUZIONI_DI_LAVORO}\n\n${SCEGLIERE_GLI_ATTREZZI}`)
        expect(conScegliere(ISTRUZIONI_DI_LAVORO, true, true, true)).toBe(conScegliere(ISTRUZIONI_DI_LAVORO, true))
        expect(conScegliere(ISTRUZIONI_DI_LAVORO, false, false, false)).toBe(ISTRUZIONI_DI_LAVORO)
        expect(SCEGLIERE_GLI_ATTREZZI).toContain('find real ones (naviga with images) or draw them with generate_image')
    })

    it('IPC-04 le descrizioni «col quando» del PC, naviga compresa con la frase sulle foto (riga 160)', async () => {
        const [primaWeb, dopoWeb] = DESCRIZIONI_COL_QUANDO.web_search
        const [primaNaviga, dopoNaviga] = DESCRIZIONI_COL_QUANDO.naviga
        const altro = { name: 'time_now', description: 'Current time.' }
        const [web, naviga, tempo] = await talosConIlQuandoDelPc([
            { name: 'web_search', description: `Searches the web. ${primaWeb} Follow up with "naviga".` },
            { name: 'naviga', description: `Reads a page. ${primaNaviga}` },
            altro,
        ])
        expect(web!.description).toBe(`Searches the web. ${dopoWeb} Follow up with "naviga".`)
        expect(naviga!.description).toBe(`Reads a page. ${dopoNaviga}`)
        expect(naviga!.description).toMatch(/Set images to true/)
        expect(tempo).toBe(altro)
    })
})
