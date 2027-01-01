// @vitest-environment jsdom
/** Le sessioni Codice dell'attrezzo: i servizi dei bottoni, sul dispositivo o sul computer giusto, e un guasto detto come guasto. */
import { beforeEach, expect, it, vi } from 'vitest'

const { finti, segna, riga } = vi.hoisted(() => {
    const finti = { pronto: true, inLinea: true, sparita: false, dopoIlRifiuto: () => {}, rifiuto: null as object | null, chiamate: [] as unknown[][], avvisi: [] as object[] }
    const riga = (id: string) => ({ id, title: `T ${id}`, updated_at: '2026-12-30T09:00:00Z', stato: 'idle' })
    const segna = (nome: string) => async (...dati: unknown[]) => {
        if (finti.rifiuto) { finti.dopoIlRifiuto(); throw Object.assign(new Error('no'), finti.rifiuto) }
        finti.chiamate.push([nome, ...dati])
    }
    return { finti, segna, riga }
})
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Disponibile: async () => true, talosR4Pronto: async () => finti.pronto }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => 'cliente' }))
vi.mock('@/lib/harness/r4/elencoSessioniR4', () => ({
    leggiSessioniR4: async () => [riga('s0')], rinominaSessioneR4: segna('rinomina'), fissaSessioneR4: segna('fissa'), eliminaSessioneR4: segna('elimina'),
}))
vi.mock('@/lib/harness/r4/avvisiSessioniR4', () => ({ annunciaCambioSessioneR4: (avviso: object) => { finti.avvisi.push(avviso) } }))
vi.mock('@/composables/useBozzaCodiceR4', () => ({ dimenticaBozzaCodice: () => {} }))
vi.mock('@/lib/remoto/computerRemoti', () => ({
    useComputerRemoti: () => ({
        elenco: { value: [{ pcId: 'pc1', nome: 'Studio' }] },
        aggiorna: async () => {},
        riepilogo: async () => finti.inLinea ? { inLinea: true, righe: finti.sparita ? [] : [riga('s1')] } : { inLinea: false, code: 'CONNECT_FAILED' },
        rinominaSessione: segna('pc.rinomina'), fissaSessione: segna('pc.fissa'), eliminaSessione: segna('pc.elimina'),
    }),
}))

import { talosFontiCodice as codice } from '@/lib/tools/azioniTalos/codice'

beforeEach(async () => {
    Object.assign(finti, { pronto: true, inLinea: true, sparita: false, dopoIlRifiuto: () => {}, rifiuto: null, chiamate: [], avvisi: [] })
    await codice.elenco()
})

it('elenca il dispositivo e i computer, col nome del computer', async () => {
    const [qui, pc] = await codice.elenco()
    expect(qui).toMatchObject({ luogo: null, righe: [{ id: 's0' }] })
    expect(pc).toMatchObject({ luogo: expect.stringContaining('Studio'), righe: [{ id: 'pc1/s1' }] })
})

it('⛔ ogni comando va al posto suo, con l’id che quel posto conosce', async () => {
    await codice.elimina('s0')
    await codice.elimina('pc1/s1')
    await codice.rinomina('pc1/s1', 'Nuovo')
    expect(finti.chiamate).toEqual([['elimina', 'cliente', 's0'], ['pc.elimina', 'pc1', 's1'], ['pc.rinomina', 'pc1', 's1', 'Nuovo']])
    expect(finti.avvisi).toEqual([{ id: 's0', eliminata: true }, { id: 's1', eliminata: true }, { id: 's1', nome: 'Nuovo' }])
})

it('⛔ computer spento, computer mai collegato e motore fermo: un guasto, mai un elenco vuoto', async () => {
    Object.assign(finti, { inLinea: false, pronto: false })
    const posti = await codice.elenco()
    expect(posti.every((posto) => 'guasto' in posto && posto.guasto.length > 5)).toBe(true)
    expect(await codice.posto('pc9/s1')).toMatchObject({ guasto: expect.stringContaining('pc9') })
    await expect(codice.elimina('s0')).rejects.toThrow('did not start')
    expect(finti.chiamate).toEqual([])
})

it('⛔ il computer che rifiuta: errore vero, nessun avviso di sessione eliminata; una cartella non permessa dice dove chiederla', async () => {
    finti.rifiuto = { code: 'CONNECT_FAILED' }
    await expect(codice.elimina('pc1/s1')).rejects.toThrow('CONNECT_FAILED')
    finti.rifiuto = { code: 'CONSENT_REQUIRED', params: { cartellaId: 'a'.repeat(16), nome: 'x' } }
    await expect(codice.elimina('pc1/s1')).rejects.toThrow(/Open code|CONSENT_REQUIRED/u)
    expect(finti.avvisi).toEqual([])
})

it('⛔ un guasto non resta in memoria: tornato il computer, l’elenco c’è', async () => {
    finti.inLinea = false
    await codice.elenco()
    expect(await codice.posto('pc1/s1')).toHaveProperty('guasto')
    finti.inLinea = true
    expect(await codice.posto('pc1/s1')).toHaveProperty('righe')
})

it('⛔ rete caduta a metà di un’eliminazione: si rilegge, e si dice com’è andata solo se si vede', async () => {
    finti.rifiuto = { code: 'CONNECT_FAILED' }
    finti.dopoIlRifiuto = () => { finti.sparita = true }
    expect(await codice.elimina('pc1/s1')).toBe('eliminata')
    expect(finti.avvisi).toEqual([{ id: 's1', eliminata: true }])
    finti.sparita = false
    finti.dopoIlRifiuto = () => { finti.inLinea = false }
    expect(await codice.elimina('pc1/s1')).toBe('non si sa')
    expect(finti.avvisi).toHaveLength(1)
})

it('⛔ dopo una scrittura l’elenco si rilegge: la sessione eliminata non resta in memoria', async () => {
    const prima = codice.posto('pc1/s1')
    expect(await codice.posto('pc1/s1')).toBe(await prima)
    await codice.fissa('pc1/s1', true)
    expect(await codice.posto('pc1/s1')).not.toBe(await prima)
})
