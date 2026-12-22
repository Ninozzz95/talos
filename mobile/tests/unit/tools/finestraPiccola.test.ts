import { describe, expect, it } from 'vitest'
import { createTalosReadTools } from '@/lib/tools/readTools'
import { talosAttrezziPerLaFinestra, talosEFinestraPiccola, TALOS_FINESTRA_PICCOLA_TOKEN } from '@/lib/tools/finestraPiccola'
import { talosToolsForLocalEngine } from '@/lib/tools/registry'

/*
 * ⭐ 10/12/2026 (revisione della 0.1.54, nota MEDIO 2): a una finestra piccola e ai modelli locali `library_find` e
 * `memory_find` vanno nella forma corta; ai modelli con una finestra normale il testo del PC resta INTERO.
 */
const vuote = { listLibraryEntries: async () => [], listMemories: async () => [] } as never
const attrezzi = createTalosReadTools(vuote).filter((t) => ['library_find', 'memory_find', 'time_now'].includes(t.name))
const peso = (lista: readonly { name: string }[]) => JSON.stringify(talosToolsForLocalEngine(lista as never)).length

describe('la finestra piccola', () => {
    it('8.192 token o meno è piccola; 0, nulla o oltre no', () => {
        expect(TALOS_FINESTRA_PICCOLA_TOKEN).toBe(8_192)
        expect(talosEFinestraPiccola(4_096)).toBe(true)
        expect(talosEFinestraPiccola(8_192)).toBe(true)
        expect(talosEFinestraPiccola(8_193)).toBe(false)
        expect(talosEFinestraPiccola(null)).toBe(false)
        expect(talosEFinestraPiccola(Infinity)).toBe(false)
    })

    it('a una finestra normale la STESSA lista: il testo del PC non si taglia ai modelli remoti', () => {
        expect(talosAttrezziPerLaFinestra(attrezzi, 16_384)).toBe(attrezzi)
        expect(talosAttrezziPerLaFinestra(attrezzi, Infinity)).toBe(attrezzi)
        expect(talosAttrezziPerLaFinestra(attrezzi, null)).toBe(attrezzi)
    })

    it('a 4.096 e al locale (0) le forme corte: stessi nomi, molto più leggere, gli altri identici', () => {
        for (const finestra of [4_096, 0]) {
            const corti = talosAttrezziPerLaFinestra(attrezzi, finestra)
            expect(corti.map((t) => t.name)).toEqual(attrezzi.map((t) => t.name))
            expect(corti.find((t) => t.name === 'time_now')).toBe(attrezzi.find((t) => t.name === 'time_now'))
            expect(corti.find((t) => t.name === 'library_find')!.description).not.toContain('browse_every_page')
            // oltre 2 kB in meno (misurato 2.252): RA6-01 a 4.096 ne chiedeva ~543 token
            expect(peso(attrezzi) - peso(corti)).toBeGreaterThan(2_000)
        }
    })

    it('lo schema corto è un sottoinsieme di quello vero: ciò che il modello manda passa la convalida dell\'esecutore', () => {
        const corti = talosAttrezziPerLaFinestra(attrezzi, 4_096)
        for (const nome of ['library_find', 'memory_find']) {
            const vero = attrezzi.find((t) => t.name === nome)!
            const corto = corti.find((t) => t.name === nome)!
            const argomenti = { query: 'piano', limit: 5, cursor: 'abc' }
            expect(corto.input.safeParse(argomenti).success).toBe(true)
            expect(vero.input.safeParse(argomenti).success).toBe(true)
            expect(corto.run).toBe(vero.run)
        }
    })
})
