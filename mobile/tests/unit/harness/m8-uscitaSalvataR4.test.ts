import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { conversazioneDaEventi } from '@/lib/harness/r4/eventiR4'
import { esitoDellaChiamataR4, leggiEsitoComandoR4 } from '@/lib/harness/r4/esitoAttrezzoR4'
import { TALOS_METADATA_SEQUENZA, talosSequenzaDaMetadata, talosUscitaSalvataValida } from '@/lib/chat/sequenzaDelTurno'

/*
 * M8-24 (PC 0.2.8, condizione T6): l uscita lunga di un comando salvata dal nucleo in `uscite/<id>`. L avviso al modello va DOPO
 * `exit N [sandbox: …]` (C3), quindi r4 riconosce ancora il comando e dice il verde o il rosso giusto; il campo tipato
 * `uscitaSalvata` dell evento passa nella riga, dal vivo e nel salvato, solo nella sua forma.
 */
const percorso = 'C:\\Users\\x\\AppData\\Roaming\\TALOS\\sessions\\uscite\\s1\\shell-0123456789ab.txt'
const avviso = `[TALOS saved this output: 50,000 characters, 1,250 lines. Shown here: the first 40 and the last 60 lines. Full output: "${percorso}". Read the omitted middle with leggi, or search it with cerca; do not re-run the command to see it.]\n`
const corpo = Array.from({ length: 1250 }, (_, i) => `line ${String(i + 1).padStart(4, '0')} ${'x'.repeat(30)}`).join('\n')
const esito = (codice: number) => `exit ${codice} [sandbox: wsl2]\n${avviso}<<<TALOS_DATA id=0123456789ab from="shell">>>\n${corpo}\n<<<END_TALOS_DATA id=0123456789ab>>>`
const salvata = { percorso, caratteri: 50_000, righe: 1250 }

describe('M8-24 r4: verde/rosso giusto con l uscita salvata', () => {
    it('il comando si riconosce con l avviso dopo `exit N`: 0 verde, 1 rosso, 130 interrotto', () => {
        expect(esito(0).length).toBeGreaterThan(50_000)
        const letto = leggiEsitoComandoR4(esito(0))
        expect(letto).toMatchObject({ comando: true, riuscito: true, uscita: 0, livello: 'wsl2' })
        // l avviso resta nel testo: sul telefono non c è ancora la riga «Apri» (T1), e dice una cosa vera
        expect(letto.output.startsWith('[TALOS saved this output: ')).toBe(true)
        expect(esitoDellaChiamataR4('shell', { content: esito(0), uscitaSalvata: salvata })).toBeUndefined()
        expect(esitoDellaChiamataR4('shell', { content: esito(1), uscitaSalvata: salvata })).toBe('errore')
        expect(esitoDellaChiamataR4('shell', { content: esito(130), uscitaSalvata: salvata })).toBe('interrotta')
    })

    it('la forma dell avviso è quella del nucleo (prima riga dopo `exit N`)', () => {
        const nucleo = readFileSync(resolve(__dirname, '../../../../harness-ui/src/kernel/uscita-su-file.mjs'), 'utf8')
        expect(nucleo).toContain('[TALOS saved this output: ')
        expect(nucleo).toContain('Full output: "')
        const regola = /export const RE_USCITA_SALVATA = (\/.+\/u)\s*$/mu.exec(nucleo)?.[1]
        expect(regola).toBeDefined()
        expect(new RegExp(regola!.slice(1, -2), 'u').test(avviso)).toBe(true)
    })

    it('`uscitaSalvata` passa nella riga dal vivo e nel salvato; storta si lascia, il resto resta', () => {
        const eventi = [
            { type: 'RunStarted', runId: 'g', input: { consegna: 'x' } },
            { type: 'ToolCallStart', toolCallId: 'a', toolCallName: 'shell' },
            { type: 'ToolCallArgs', toolCallId: 'a', delta: '{"comando":"npm test"}' },
            { type: 'ToolCallResult', toolCallId: 'a', role: 'tool', content: esito(1), uscitaSalvata: { ...salvata, extra: 'no' } },
            { type: 'ToolCallStart', toolCallId: 'b', toolCallName: 'shell' },
            { type: 'ToolCallArgs', toolCallId: 'b', delta: '{"comando":"ls"}' },
            { type: 'ToolCallResult', toolCallId: 'b', role: 'tool', content: 'exit 0 [sandbox: wsl2]\nok', uscitaSalvata: { percorso: 42, caratteri: 1, righe: 1 } },
            { type: 'ToolCallStart', toolCallId: 'c', toolCallName: 'shell' },
            { type: 'ToolCallArgs', toolCallId: 'c', delta: '{"comando":"cat big"}' },
            { type: 'ToolCallResult', toolCallId: 'c', role: 'tool', content: 'exit 0 [sandbox: wsl2]\nx', uscitaSalvata: { motivo: 'troppo-grande', caratteri: 40_000_000, righe: 9 } },
        ]
        const vivo = conversazioneDaEventi(eventi).inCorso!.confini[0].attrezzi
        expect(vivo[0]).toMatchObject({ esito: 'errore', risultato: { uscitaSalvata: salvata } })
        expect(vivo[0]!.risultato!.uscitaSalvata).toEqual(salvata)
        expect(vivo[1]!.risultato).not.toHaveProperty('uscitaSalvata')
        expect(vivo[1]!.risultato!.contenuto).toBe('exit 0 [sandbox: wsl2]\nok')
        expect(vivo[2]!.risultato!.uscitaSalvata).toEqual({ motivo: 'troppo-grande', caratteri: 40_000_000, righe: 9 })
        const finito = conversazioneDaEventi([...eventi, { type: 'RunFinished', runId: 'g' }]).messaggi.find((m) => m.role === 'assistant')!
        const riletto = talosSequenzaDaMetadata(JSON.parse(JSON.stringify(finito.metadata[TALOS_METADATA_SEQUENZA])))!
        const attrezzi = riletto.find((s) => s.tipo === 'attrezzi')
        expect(attrezzi && attrezzi.tipo === 'attrezzi' && attrezzi.attrezzi.map((a) => a.risultato?.uscitaSalvata ?? null))
            .toEqual([salvata, null, { motivo: 'troppo-grande', caratteri: 40_000_000, righe: 9 }])
    })

    it('la forma nota e nient altro', () => {
        expect(talosUscitaSalvataValida(salvata)).toEqual(salvata)
        for (const storta of [null, 'x', [], {}, { percorso: '' }, { percorso, caratteri: -1, righe: 1 }, { percorso, caratteri: 1.5, righe: 1 },
            { percorso, caratteri: 1 }, { motivo: 'altro', caratteri: 1, righe: 1 }, { motivo: 'scrittura', percorso, caratteri: 1, righe: 1 },
            { percorso: 'a\0b', caratteri: 1, righe: 1 }, { percorso: 'x'.repeat(4097), caratteri: 1, righe: 1 }])
            expect(talosUscitaSalvataValida(storta), JSON.stringify(storta)).toBeUndefined()
        expect(talosUscitaSalvataValida({ motivo: 'chat-piena', caratteri: 0, righe: 0 })).toEqual({ motivo: 'chat-piena', caratteri: 0, righe: 0 })
    })
})
