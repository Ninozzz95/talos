// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import TalosMobileAttivitaDelTurno from '@/components/chat/TalosMobileAttivitaDelTurno.vue'
import TalosMobileRunningToolRow from '@/components/chat/TalosMobileRunningToolRow.vue'
import { conversazioneDaEventi } from '@/lib/harness/r4/eventiR4'
import { corpoAttrezzoR4 } from '@/lib/harness/r4/corpoAttrezzoR4'
import { eventoAttrezzoR4, processiDagliEventiR4 } from '@/lib/harness/r4/processiR4'
import { trascrizioneMarkdownR4 } from '@/lib/harness/r4/trascrizioneR4'

/*
 * ⛔ Cura 0.2.9 (Pad, 18/12/2026, foto `1-carta-bearer-redacted-chiaro.png`): in una sessione del Codice la riga dell'attrezzo sopra la carta
 * del consenso diceva «Terminal command: curl -H "Authorization: Bearer x" https://example.invalid» in chiaro; la carta sotto diceva
 * `Bearer [redacted]`. Ogni superficie del telefono che mostra gli argomenti usa ora le maschere del nucleo, come la CLI
 * (`cli/test/tui/tool-row-arguments-round7/8.test.ts`). Il modello riceve sempre gli argomenti veri.
 */
const COMANDO_PAD = 'curl -H "Authorization: Bearer x" https://example.invalid'
const LEGGIBILE = 'npm test -- --run src/calcolatrice.test.ts && git status'

const eventiDi = (comando: string) => [
    { type: 'RunStarted', runId: 'g', input: { consegna: 'prova' } },
    { type: 'ToolCallStart', toolCallId: 'c1', toolCallName: 'shell' },
    { type: 'ToolCallArgs', toolCallId: 'c1', delta: JSON.stringify({ comando, descrizione: 'Chiama il servizio' }) },
]

async function rigaResa(comando: string) {
    const c = conversazioneDaEventi(eventiDi(comando))
    const attivi = c.inCorso!.attivi
    const w = mount(TalosMobileAttivitaDelTurno, { props: { attivi } })
    await flushPromises()
    const [etichetta] = w.findAllComponents(TalosMobileRunningToolRow).map((r) => r.props('label') as string)
    const testo = w.text()
    w.unmount()
    return { etichetta, testo, attrezzo: attivi[0] }
}

describe('la riga dell\'attrezzo del Codice copre i segreti come la carta', () => {
    it('RAS-01 il comando del Pad: la riga resa non mostra il valore, mostra [redacted]', async () => {
        const { etichetta, testo } = await rigaResa(COMANDO_PAD)
        expect(etichetta).not.toContain('Bearer x')
        expect(testo).not.toContain('Bearer x')
        expect(etichetta).toContain('Bearer [redacted]')
        expect(etichetta).toContain('https://example.invalid')
        expect(etichetta.startsWith('Terminal command: curl -H')).toBe(true)
    })

    it('RAS-02 il corpo aperto della riga (argomenti) non mostra il valore', async () => {
        const { attrezzo } = await rigaResa(COMANDO_PAD)
        const corpo = JSON.stringify(corpoAttrezzoR4({ nome: attrezzo.name, argomenti: attrezzo.argomenti ?? '' }, 'en'))
        expect(corpo).not.toContain('Bearer x')
        expect(corpo).toContain('[redacted]')
    })

    it('RAS-03 un comando senza segreto resta leggibile e identico, riga e argomenti', async () => {
        const { etichetta, attrezzo } = await rigaResa(LEGGIBILE)
        expect(etichetta).toBe(`Terminal command: ${LEGGIBILE}`)
        expect(attrezzo.argomenti).toBe(JSON.stringify({ comando: LEGGIBILE, descrizione: 'Chiama il servizio' }))
    })

    it('RAS-04 i Processi e la trascrizione non mostrano il valore; il comando leggibile resta', () => {
        for (const [comando, segreto] of [[COMANDO_PAD, true], [LEGGIBILE, false]] as const) {
            const voci = eventiDi(comando).map((e, i) => eventoAttrezzoR4(e, { ricevutoA: i, giro: 1 })).filter((v) => v !== null)
            const [p] = processiDagliEventiR4(voci as never)
            // la trascrizione scrive gli argomenti di un attrezzo quando arriva il suo risultato
            const md = trascrizioneMarkdownR4({ eventi: [...eventiDi(comando), { type: 'ToolCallResult', toolCallId: 'c1', content: 'ok' }] }, 'en')
            if (segreto) {
                expect(p.comando).not.toContain('Bearer x')
                expect(p.comando).toContain('Bearer [redacted]')
                expect(md).not.toContain('Bearer x')
                expect(md).toContain('Bearer [redacted]')
            } else {
                expect(p.comando).toBe(LEGGIBILE)
                expect(md).toContain(LEGGIBILE)
            }
        }
    })

    it('RAS-06 il modulo delle maschere da solo: il comando del Pad coperto, il leggibile identico byte per byte', async () => {
        const { argomentiPerLoSchermoR4, comandoPerLoSchermoR4 } = await import('@/lib/harness/r4/maschereArgomentiR4')
        const grezzi = JSON.stringify({ comando: COMANDO_PAD })
        expect(argomentiPerLoSchermoR4(grezzi)).not.toContain('Bearer x')
        expect(JSON.parse(argomentiPerLoSchermoR4(grezzi)).comando).toBe('curl -H "Authorization: Bearer [redacted]" https://example.invalid')
        expect(comandoPerLoSchermoR4(COMANDO_PAD)).toBe('curl -H "Authorization: Bearer [redacted]" https://example.invalid')
        const leggibili = JSON.stringify({ comando: LEGGIBILE, descrizione: 'x' })
        expect(argomentiPerLoSchermoR4(leggibili)).toBe(leggibili)
        expect(comandoPerLoSchermoR4(LEGGIBILE)).toBe(LEGGIBILE)
    })

    it('RAS-05 argomenti a metà mentre arrivano: il pezzo già arrivato non mostra il valore', () => {
        const c = conversazioneDaEventi([
            ...eventiDi('x').slice(0, 2),
            { type: 'ToolCallArgs', toolCallId: 'c1', delta: '{"comando":"curl -H \\"Authorization: Bearer sk-' + 'proj-0123456789abcdefABCDEF0123' },
        ])
        expect(c.inCorso!.attivi[0].argomenti ?? '').not.toContain('sk-' + 'proj-0123456789abcdefABCDEF0123')
    })
})
