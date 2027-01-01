// @vitest-environment jsdom
/** Secondo blocco, gli scaricamenti: annullarne uno e togliere i pezzi rimasti. Importare un modello resta alla persona. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const finti = vi.hoisted(() => ({
    voci: [] as { id: string, modelName: string, paths: string[], haveBytes: number, totalBytes: number, phase: string }[],
    pezzi: [] as { path: string, bytes: number }[],
    fermo: '',
    chiamate: [] as string[],
}))
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }))
vi.mock('@/stores/modelTransfers', () => ({
    talosModelTransfers: { get items() { return finti.voci } },
    talosRefreshModelTransfer: async () => {},
    talosCancelManagedModelTransfer: async (id: string) => {
        finti.chiamate.push(`annulla ${id}`)
        return finti.fermo ? { ok: false, reason: finti.fermo } : { ok: true }
    },
}))
vi.mock('@/services/modelTransfer', () => ({
    talosModelTransferLeftovers: async () => ({ items: [...finti.pezzi], totalBytes: finti.pezzi.reduce((somma, { bytes }) => somma + bytes, 0) }),
    talosDiscardModelTransfer: async (path: string) => {
        finti.chiamate.push(`togli ${path}`)
        if (finti.fermo) return false
        finti.pezzi = finti.pezzi.filter((pezzo) => pezzo.path !== path)
        return true
    },
}))

import { __resetTalosI18nForTests } from '@/i18n'
import { banco, inItaliano } from './azioniTalosBanco'

const { carta, fai, chiedeSempre } = banco()
const QWEN = { target: 'q1' }

beforeAll(inItaliano)
afterAll(() => { __resetTalosI18nForTests() })
beforeEach(() => {
    Object.assign(finti, {
        voci: [{ id: 'q1', modelName: 'Qwen 4B', paths: ['qwen.gguf'], haveBytes: 1.2e9, totalBytes: 3e9, phase: 'downloading' }],
        pezzi: [{ path: 'uno.gguf.part', bytes: 4e8 }, { path: 'due.gguf.part', bytes: 1e8 }], fermo: '', chiamate: [],
    })
})

it('⛔ annullare uno scaricamento chiede ogni volta e dice quanto si perde', async () => {
    expect(await chiedeSempre('download.cancel')).toBe(true)
    expect(await carta('download.cancel', QWEN)).toBe('Annulla lo scaricamento di «Qwen 4B» e butta ciò che è già arrivato: 1.2 GB. Non si può annullare.')
    expect(await fai('download.cancel', QWEN)).toMatchObject({ ok: true })
    expect(finti.chiamate).toEqual(['annulla q1'])
    expect((await fai('download.cancel', { target: 'altro' })).ok).toBe(false)
    finti.fermo = 'native error'
    expect(await fai('download.cancel', QWEN)).toMatchObject({ ok: false, content: expect.stringContaining('native error') })
})

it('⛔ se sotto quell’id adesso c’è un altro modello non si annulla niente', async () => {
    await carta('download.cancel', QWEN)
    finti.voci[0]!.modelName = 'Gemma 12B'
    expect(await fai('download.cancel', QWEN)).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    expect(finti.chiamate).toEqual([])
})

it('⛔ togliere i pezzi rimasti chiede ogni volta, con quanti e quanto spazio', async () => {
    expect((await fai('download.leftovers')).content).toContain('uno.gguf.part')
    expect(await chiedeSempre('download.clean')).toBe(true)
    expect(await carta('download.clean')).toBe('Elimina i pezzi rimasti degli scaricamenti interrotti: 2, in tutto 500 MB. Non si può annullare.')
    expect(await fai('download.clean')).toMatchObject({ ok: true })
    expect(finti.pezzi).toEqual([])
    expect((await fai('download.clean')).ok).toBe(false)
})

it('⛔ pezzi diversi da quelli della carta: non si tocca niente; pezzi che restano: non si dice fatto', async () => {
    await carta('download.clean')
    finti.pezzi.push({ path: 'tre.gguf.part', bytes: 1 })
    expect(await fai('download.clean')).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    expect(finti.chiamate).toEqual([])
    finti.fermo = 'occupato'
    expect(await fai('download.clean')).toMatchObject({ ok: false, content: expect.stringContaining('3 are still there') })
})
