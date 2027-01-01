import { describe, expect, it } from 'vitest'
import { talosCreateThinkSplitter, talosSplitFinalThink } from '@/lib/chat/thinkStream'

/**
 * ⛔ La sintassi interna di una chiamata non arriva MAI a schermo.
 *
 * VISTO sul Pad il 2026-08-08 con Qwen3-1.7B: dopo l'esecuzione del tool, nella
 * bolla comparivano cinque righe di `<tool_call> {...} </tool_call>`. Non è
 * ragionamento e non è una risposta: è il verso interno di una cosa già
 * successa, e viola la regola «mai un codice interno a schermo».
 */
describe('i blocchi <tool_call> si buttano', () => {
    it('TOOLCALL-01 spariscono dal testo finale, e non finiscono nel ragionamento', () => {
        const grezzo = 'Accendo.\n<tool_call> {"name": "device_torch", "arguments": {"on": true}} </tool_call>\nFatto.'
        const esito = talosSplitFinalThink(grezzo, null)
        expect(esito.text).not.toContain('tool_call')
        expect(esito.text).not.toContain('device_torch')
        expect(esito.reasoning).not.toContain('device_torch')
        expect(esito.text).toContain('Accendo.')
        expect(esito.text).toContain('Fatto.')
    })

    it('TOOLCALL-02 il ragionamento continua a funzionare, insieme alle chiamate', () => {
        const esito = talosSplitFinalThink(
            '<think>ci penso</think>Ecco.<tool_call>{"name":"x"}</tool_call> Finito.',
            null,
        )
        expect(esito.reasoning).toBe('ci penso')
        expect(esito.text).toBe('Ecco. Finito.')
    })

    it('TOOLCALL-03 il tag SPEZZATO fra due pezzi non passa a metà', () => {
        // Il caso che rende inutile un semplice replace: lo stream arriva a
        // pezzi arbitrari, e il marcatore cade fra due.
        const s = talosCreateThinkSplitter()
        let testo = ''
        for (const pezzo of ['Ecco <tool', '_call>{"name":"x"}</tool', '_call> fatto.']) {
            testo += s.push(pezzo).text
        }
        testo += s.flush().text
        expect(testo).toBe('Ecco  fatto.')
    })

    it('TOOLCALL-04 una chiamata TRONCATA non lascia mezza JSON a schermo', () => {
        const s = talosCreateThinkSplitter()
        let testo = s.push('Provo. <tool_call>{"name":"device_tor').text
        testo += s.flush().text
        expect(testo).toBe('Provo. ')
    })

    it('TOOLCALL-05 morde: senza il filtro, il testo grezzo conterrebbe il blocco', () => {
        // La prova che i casi sopra non sono veri per costruzione.
        const grezzo = 'A<tool_call>{"n":1}</tool_call>B'
        expect(grezzo).toContain('tool_call')
        expect(talosSplitFinalThink(grezzo, null).text).toBe('AB')
    })
})

// D-F1-2 (12/09): il blocco buttato si RACCOGLIE, perché sul cloud nessuno l'aveva eseguito.
describe('i blocchi <tool_call> buttati si raccolgono in `calls`', () => {
    it('TOOLCALL-06 il contenuto arriva intero anche se spezzato fra più pezzi, senza i tag', () => {
        const s = talosCreateThinkSplitter()
        const pezzi = ['Cerco. <tool_', 'call>library_search\n<arg_key>query</arg_key>\n<arg_val', 'ue>e-ink</arg_value>\n</tool_call> Fatto.']
        let testo = ''
        const calls: string[] = []
        for (const p of pezzi) { const f = s.push(p); testo += f.text; if (f.calls) calls.push(...f.calls) }
        const fine = s.flush(); testo += fine.text; if (fine.calls) calls.push(...fine.calls)
        expect(testo).toBe('Cerco.  Fatto.')
        expect(calls).toEqual(['library_search\n<arg_key>query</arg_key>\n<arg_value>e-ink</arg_value>\n'])
    })

    it('TOOLCALL-07 anche il risultato finale porta le chiamate; il catalogo <tools> no; il blocco troncato no', () => {
        const finale = talosSplitFinalThink('A<tool_call>{"name":"x"}</tool_call>B<tools>catalogo</tools>C', null)
        expect(finale.text).toBe('ABC')
        expect(finale.calls).toEqual(['{"name":"x"}'])
        const troncato = talosSplitFinalThink('A<tool_call>{"name":"x"', null)
        expect(troncato.calls).toBeUndefined()
        expect(talosSplitFinalThink('niente', null).calls).toBeUndefined()
    })
})

/*
 * Pad, 28/12/2026, gemma-4-E2B-it: dopo lo Stop restava scritto in chat
 * `<|tool_call>call:tool_search{query:<|"|>Impostazioni Bluetooth<|"|>}<tool_call|>`, con la riga dello strumento sotto.
 */
describe('la chiamata di Gemma 4 non arriva a schermo', () => {
    const CHIAMATA = '<|tool_call>call:tool_search{query:<|"|>Impostazioni Bluetooth<|"|>}<tool_call|>'
    /** Il testo mostrato, pezzo per pezzo; senza `fine` è uno Stop che interrompe lo stream. */
    const scorri = (pezzi: readonly string[], fine = true): string[] => {
        const s = talosCreateThinkSplitter()
        const visti = pezzi.map((pezzo) => s.push(pezzo).text)
        return fine ? [...visti, s.flush().text] : visti
    }

    it('GEMMA-01 il blocco sparisce, il testo prima e dopo resta intero', () => {
        expect(talosSplitFinalThink(`Cerco. ${CHIAMATA} Fatto.`, null)).toEqual({ text: 'Cerco.  Fatto.', reasoning: '' })
        expect(talosSplitFinalThink(`A${CHIAMATA}B${CHIAMATA}C`, null).text).toBe('ABC')
    })

    it('GEMMA-02 spezzato in ogni punto, e un carattere alla volta, non passa neanche a pezzi', () => {
        const intero = `Cerco. ${CHIAMATA} Fatto.`
        for (let i = 0; i <= intero.length; i += 1) {
            expect(scorri([intero.slice(0, i), intero.slice(i)]).join(''), `taglio ${i}`).toBe('Cerco.  Fatto.')
        }
        expect(scorri([...intero]).join('')).toBe('Cerco.  Fatto.')
    })

    it('GEMMA-03 lo Stop in ogni punto della chiamata lascia solo il testo di prima', () => {
        // `<` e `<|` da soli restano testo a fine risposta: sono anche segni normali.
        for (let i = 3; i <= CHIAMATA.length; i += 1) {
            expect(scorri(['Cerco. ', ...CHIAMATA.slice(0, i)]).join(''), `fine a ${i}`).toBe('Cerco. ')
        }
        for (let i = 1; i <= CHIAMATA.length; i += 1) {
            expect(scorri(['Cerco. ', ...CHIAMATA.slice(0, i)], false).join(''), `interrotto a ${i}`).toBe('Cerco. ')
        }
        expect(scorri(['x <|']).join('')).toBe('x <|')
    })

    it('GEMMA-04 chi spiega i segni si legge: fra apici rovesci e in un blocco di codice', () => {
        const spiegazione = 'Gemma apre con `<|tool_call>` e chiude con `<tool_call|>`.\n```\n<|tool_call>\n<tool_call|>\n```\nTutto qui.'
        expect(talosSplitFinalThink(spiegazione, null).text).toBe(spiegazione)
        expect(scorri([...spiegazione]).join('')).toBe(spiegazione)
    })

    it('GEMMA-05 il blocco non entra fra le chiamate raccolte: il riconoscimento resta del parser nativo', () => {
        expect(talosSplitFinalThink(CHIAMATA, null).calls).toBeUndefined()
        expect(talosSplitFinalThink(`${CHIAMATA}<tool_call>{"name":"x"}</tool_call>`, null).calls).toEqual(['{"name":"x"}'])
    })
})
