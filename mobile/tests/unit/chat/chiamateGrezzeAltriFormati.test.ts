// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import TalosMobileAttivitaDelTurno from '@/components/chat/TalosMobileAttivitaDelTurno.vue'
import TalosMobileMessageList from '@/components/chat/TalosMobileMessageList.vue'
import TalosMobileMessageContent from '@/components/chat/TalosMobileMessageContent.vue'
import { talosSenzaProtocolloDeiTool } from '@/lib/chat/localToolCalls'
import { talosCreateThinkSplitter, talosSplitFinalThink } from '@/lib/chat/thinkStream'

/*
 * 28/12/2026: le altre grammatiche delle chiamate, prese dai template e dai parser di llama.cpp (2026-12-02):
 * qwen3-coder.cpp:153-169, Llama-3.1-8B-Instruct.jinja:76, Mistral-Nemo:57, Mistral-Small-3.2:89-94, gemma4.cpp:307-400.
 */
const LUNGA = '\nEcco la **risposta** vera, lunga, che nessuno deve cancellare.'
const FORMATI = {
    'qwen coder': '<function=file_write>\n<parameter=path>\na.txt\n</parameter>\n<parameter=text>\nuna { e "due\n\nrighe\n</parameter>\n</function>',
    'qwen coder senza apertura esterna': '<function=device_torch>\n<parameter=on>\ntrue\n</parameter>\n</function>\n</tool_call>',
    'qwen coder dentro tool_call': '<tool_call>\n<function=device_torch>\n<parameter=on>\ntrue\n</parameter>\n</function>\n</tool_call>',
    'function con json': '<function=device_torch>{"on": true, "nota": "a } b"}</function>',
    'llama call': '<|python_tag|>brave_search.call(query="meteo (Roma) \\"oggi\\"")',
    'llama json': '<|python_tag|>{"name": "device_torch", "parameters": {"on": true}}; {"name": "x", "parameters": {}}',
    'mistral elenco': '[TOOL_CALLS][{"name": "device_torch", "arguments": {"on": [1, "]"]}, "id": "abcdefghi"}]',
    'mistral args': '[TOOL_CALLS]device_torch[ARGS]{"on": true}',
    'mistral con id, due chiamate': '[TOOL_CALLS]a_b[CALL_ID]abcdefghi[ARGS]{"on": {"x": "}"}}[TOOL_CALLS]c[ARGS]{}',
} as const

function scorri(pezzi: readonly string[], fine = true) {
    const s = talosCreateThinkSplitter()
    const fette = pezzi.map((pezzo) => s.push(pezzo))
    if (fine) fette.push(s.flush())
    return {
        text: fette.map((f) => f.text).join(''),
        reasoning: fette.map((f) => f.reasoning).join(''),
        calls: fette.flatMap((f) => f.calls ?? []),
    }
}

describe.each(Object.entries(FORMATI))('chiamata grezza: %s', (nome, chiamata) => {
    it('ALTRI-01 sparisce, il testo prima e dopo resta, a ogni taglio e un carattere alla volta', () => {
        const intero = `Cerco. ${chiamata}${LUNGA}`
        const atteso = `Cerco. ${LUNGA}`
        for (let i = 0; i <= intero.length; i += 1) {
            expect(scorri([intero.slice(0, i), intero.slice(i)]).text, `taglio ${i}`).toBe(atteso)
        }
        expect(scorri([...intero]).text).toBe(atteso)
        expect(scorri([`Cerco. ${chiamata}`]).text).toBe('Cerco. ')
    })

    it('ALTRI-02 nessun mezzo pezzo lampeggia mentre arriva', () => {
        const s = talosCreateThinkSplitter()
        let visto = ''
        for (const c of `Cerco. ${chiamata}`) {
            visto += s.push(c).text
            expect('Cerco. '.startsWith(visto), JSON.stringify(visto)).toBe(true)
        }
    })

    it('ALTRI-03 non si aggiungono chiamate da eseguire', () => {
        expect(scorri([chiamata]).calls.length).toBe(nome.includes('dentro') ? 1 : 0)
    })

    it('ALTRI-04 citata fra apici rovesci o in un blocco di codice resta leggibile', () => {
        const riga = chiamata.replaceAll('\n', ' ')
        const testo = `Si scrive \`${riga}\` così:\n\`\`\`xml\n${chiamata}\n\`\`\`\nTutto qui.`
        expect(scorri([testo])).toEqual({ text: testo, reasoning: '', calls: [] })
        expect(scorri([...testo]).text).toBe(testo)
        expect(talosSenzaProtocolloDeiTool(testo)).toBe(testo)
    })
})

describe('il segno mai chiuso e il testo che somiglia', () => {
    it('ALTRI-05 una chiamata troncata si butta', () => {
        for (const mezza of [
            '<function=file_write>\n<parameter=path>\na.t', '<function=file_wr', '<function',
            '<|python_tag|>{"name": "devi', '<|python_tag|>brave_search.call(query="me', '<|python',
            '[TOOL_CALLS][{"name": "devi', '[TOOL_CALLS]device_torch[ARGS]{"o', '[TOOL_CALLS]device_to',
        ]) {
            expect(scorri([`Provo. ${mezza}`]).text, mezza).toBe('Provo. ')
        }
    })

    it('ALTRI-06 un segno senza una chiamata dietro è testo e resta tutto', () => {
        for (const testo of [
            'Llama usa <|python_tag|> per gli strumenti, e poi continua.',
            'Mistral scrive [TOOL_CALLS] e subito dopo la lista.',
            'Il tag <function=nome> apre, e questo è il resto della risposta.',
            'In C++ std::function<int(int)> e [un link](https://esempio.it) e a[TO] < b.',
            'Il segno <tool_call> apre la chiamata, e questo è il resto della risposta.',
            'Il segno <tools> apre il catalogo, e questo è il resto della risposta.',
        ]) {
            expect(scorri([testo]).text).toBe(testo)
            expect(scorri([...testo]).text).toBe(testo)
        }
    })

    it('ALTRI-07 una chiamata intera ma mai chiusa non si porta via la risposta che segue', () => {
        for (const aperta of [
            '<tool_call>{"name":"x","arguments":{"a":"}"}}',
            '<tool_call>\n<function=x>\n<parameter=a>\n1\n</parameter>\n</function>',
            '<tool_call>x\n<arg_key>a</arg_key>\n<arg_value>1</arg_value>',
            '<|tool_call_start|>[x(a="]")]',
            '<|tool_call>call:x{a:<|"|>un "apice e }<|"|>}',
            '<function=x>\n<parameter=a>\n1\n</parameter>',
        ]) {
            const esito = scorri([`Prima.${aperta}${LUNGA}`])
            expect(esito.text, aperta).toBe(`Prima.${LUNGA}`)
            expect(esito.calls).toEqual([])
        }
        // Il JSON rotto: una riga vuota non può stare dentro il JSON, quindi da lì in poi è risposta.
        expect(scorri([`<tool_call>{"name":"x","arguments":{"a":1}\n${LUNGA}`]).text).toContain('risposta')
    })
})

describe('il canale del ragionamento di Gemma', () => {
    it('ALTRI-08 va nel ragionamento e non nella risposta, a ogni taglio', () => {
        const intero = '<|channel>thought\nci penso<channel|>Ecco.<|channel>thought\n<channel|>'
        for (let i = 0; i <= intero.length; i += 1) {
            const esito = scorri([intero.slice(0, i), intero.slice(i)])
            expect(esito.text, `taglio ${i}`).toBe('Ecco.')
            expect(esito.reasoning.trim()).toBe('ci penso')
        }
        expect(scorri(['Ecco.<channel|>']).text).toBe('Ecco.')
        expect(scorri(['Ecco.<|channel>tho']).text).toBe('Ecco.')
    })

    it('ALTRI-09 finisce anche quando parte la chiamata; mai chiuso, resta nel ragionamento', () => {
        const conChiamata = scorri(['<|channel>thought\nci penso<|tool_call>call:x{}<tool_call|>Fatto.'])
        expect(conChiamata.text).toBe('Fatto.')
        expect(conChiamata.reasoning.trim()).toBe('ci penso')
        expect(scorri(['<|channel>thought\nci penso ancora']).reasoning.trim()).toBe('ci penso ancora')
    })

    it('ALTRI-10 i segni spiegati fra apici rovesci si leggono, anche <think>', () => {
        const testo = 'Gemma usa `<|channel>thought` e `<channel|>`, Qwen `<think>`.\n~~~\n<think>\n~~~\n1. ```\n   <channel|>\n   ```\nFine.'
        expect(scorri([testo])).toEqual({ text: testo, reasoning: '', calls: [] })
        expect(scorri([...testo]).text).toBe(testo)
        // Il codice chiuso non copre quello che viene dopo.
        expect(scorri(['Uso `a` e ``b`c``.\n```\nx\n```\n<tool_call>{"name":"x"}</tool_call>Fine.']).text)
            .toBe('Uso `a` e ``b`c``.\n```\nx\n```\nFine.')
    })
})

describe('le chat già salvate col testo grezzo', () => {
    const mostra = (content: string, ruolo?: string) => mount(TalosMobileMessageContent, { props: { content, ruolo } })

    it('ALTRI-11 la risposta salvata si legge senza le chiamate', () => {
        for (const chiamata of [...Object.values(FORMATI), '<|tool_call>call:x{a:1}<tool_call|>']) {
            const testo = mostra(`Prima.\n\n${chiamata}\n\nDopo.`, 'assistant').get('[data-testid="talos-mobile-message-content"]').text()
            expect(testo.replace(/\s+/g, ' '), chiamata).toBe('Prima. Dopo.')
        }
    })

    it('ALTRI-12 il ragionamento salvato nel testo va nel suo blocco, non sparisce', () => {
        const w = mostra('<|channel>thought\nci penso<channel|>Ecco.', 'assistant')
        expect(w.get('[data-testid="talos-mobile-message-content"]').text()).toBe('Ecco.')
        expect(w.get('[data-testid="talos-reasoning-block"]').text()).toContain('ci penso')
    })

    it('ALTRI-13 quello che scrive la persona non si tocca mai', () => {
        const scritto = '[TOOL_CALLS]device_torch[ARGS]{"on": true}'
        expect(mostra(scritto).text()).toContain(scritto)
        expect(mostra(scritto, 'user').text()).toContain(scritto)
    })

    it('ALTRI-15 un messaggio fatto solo di una chiamata lo dice; in arrivo, dopo gli strumenti o con altro testo no', async () => {
        const FRASE = 'The model asked for a tool that does not exist here'
        const inLista = async (extra: Record<string, unknown>) => {
            const w = mount(TalosMobileMessageList, { props: { sending: false, messages: [{
                id: 'm1', role: 'assistant', createdAt: '2026-12-28T10:00:00.000Z', status: 'complete', metadata: {}, ...extra,
            }] as never }, global: { stubs: { teleport: true } } })
            for (let i = 0; i < 2; i += 1) { await vi.dynamicImportSettled(); await flushPromises() }
            return w.text()
        }
        const attrezzi = { tipo: 'attrezzi', attrezzi: [{ name: 'device_torch', detail: null }] }
        for (const content of Object.values(FORMATI)) {
            expect(await inLista({ content }), content).toContain(FRASE)
            expect(mostra(content).text(), content).not.toContain(FRASE)
        }
        const content = FORMATI['mistral args']
        expect(await inLista({ content: `Ecco. ${content}` })).not.toContain(FRASE)
        expect(await inLista({ content: `<think>Ci penso.</think>${content}` })).not.toContain(FRASE)
        expect(await inLista({ content: '' })).not.toContain(FRASE)
        expect(await inLista({ content, metadata: { talos_sequenza: [attrezzi, { tipo: 'testo', testo: content }] } })).not.toContain(FRASE)
        expect(await inLista({ content, metadata: { cards: [] } })).not.toContain(FRASE)
    })

    it('RECINTO-06 nei passi il blocco della chiamata partita non si mostra, quello solo citato sì', async () => {
        const recinto = '```xml\n<tool_call>{"name":"device_torch","arguments":{}}</tool_call>\n```'
        const passi = async (testo: string, name: string) => {
            const w = mount(TalosMobileAttivitaDelTurno, { props: {
                confini: [{ testo: testo.length, ragionamento: 0, attrezzi: [{ name, detail: null }] }], testo, ragionamento: '',
            } as never })
            await flushPromises()
            return w.findAll('[data-segmento="testo"]').map((s) => s.text()).join('')
        }
        expect(await passi(recinto, 'device_torch')).toBe('')
        // Il motore locale trattiene il JSON mentre arriva: resta il guscio.
        expect(await passi('```xml\n<tool_call>\n</tool_call>\n```', 'device_torch')).toBe('')
        expect(await passi(recinto, 'library_list')).toContain('device_torch')
        expect(await passi(`Guarda:\n${recinto}`, 'device_torch')).toContain('Guarda:')
    })
})
