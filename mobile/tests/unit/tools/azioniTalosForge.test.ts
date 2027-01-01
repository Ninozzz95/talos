// @vitest-environment jsdom
/** Secondo blocco, la Forge: spegnere, togliere, tornare indietro. Accendere e installare resta alla persona. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const finti = vi.hoisted(() => ({ voci: [] as { manifest: { id: string, title: string, version: number }, enabled: boolean, installedAt: string, previousVersions: { version: number }[] }[], chiamate: [] as string[] }))
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }))
vi.mock('@/lib/tools/dynamic/forgeRegistryRepository', () => ({
    listForgeTools: async () => finti.voci,
    getForgeTool: async (id: string) => finti.voci.find((voce) => voce.manifest.id === id) ?? null,
    listForgeAudit: async () => [],
    setForgeToolEnabled: async (id: string, acceso: boolean) => {
        finti.chiamate.push(`${id} ${acceso ? 'on' : 'off'}`)
        finti.voci[0]!.enabled = acceso
    },
    removeForgeTool: async (id: string) => {
        finti.chiamate.push(`togli ${id}`)
        finti.voci = finti.voci.filter((voce) => voce.manifest.id !== id)
    },
    rollbackForgeTool: async (id: string) => {
        finti.chiamate.push(`indietro ${id}`)
        const voce = finti.voci[0]!
        voce.manifest = { ...voce.manifest, version: voce.previousVersions.pop()!.version }
        voce.enabled = false
    },
}))

import { __resetTalosI18nForTests } from '@/i18n'
import { banco, inItaliano } from './azioniTalosBanco'

const { carta, fai, scrive, chiedeSempre } = banco()
const METEO = { target: 'meteo' }

beforeAll(inItaliano)
afterAll(() => { __resetTalosI18nForTests() })
beforeEach(() => {
    finti.chiamate = []
    finti.voci = [{ manifest: { id: 'meteo', title: 'Meteo', version: 3 }, enabled: true, installedAt: '2026-12-30', previousVersions: [{ version: 1 }, { version: 2 }] }]
})

it('spegnere un attrezzo si può chiedere; accenderlo apre la Forge', async () => {
    expect(scrive('forge.disable')).toBe(true)
    expect(await carta('forge.disable', METEO)).toBe('Spegne l’attrezzo «Meteo» della Forge.')
    expect((await fai('forge.disable', METEO)).ok).toBe(true)
    expect(finti.chiamate).toEqual(['meteo off'])
    expect(await fai('forge.disable', METEO)).toMatchObject({ ok: true, senzaEffetto: true })
    expect((await fai('forge.enable', METEO)).ok).toBe(false)
    expect(finti.chiamate).toEqual(['meteo off'])
})

it('⛔ togliere un attrezzo chiede ogni volta, col nome', async () => {
    expect(await chiedeSempre('forge.remove')).toBe(true)
    expect(await carta('forge.remove', METEO)).toBe('Toglie l’attrezzo «Meteo» dalla Forge, con tutte le sue versioni. Non si può annullare.')
    expect((await fai('forge.remove', METEO)).ok).toBe(true)
    expect(finti.voci).toEqual([])
    expect((await fai('forge.remove', METEO)).ok).toBe(false)
})

it('⛔ tornare indietro chiede ogni volta, con le due versioni, e l’attrezzo resta spento', async () => {
    expect(await chiedeSempre('forge.rollback')).toBe(true)
    expect(await carta('forge.rollback', METEO)).toBe('Riporta l’attrezzo «Meteo» dalla versione 3 alla 2. Resta spento finché non lo riaccendi nella Forge.')
    expect((await fai('forge.rollback', METEO)).content).toContain('version 2')
    finti.voci[0]!.previousVersions = []
    expect(await carta('forge.rollback', METEO)).toBeNull()
    expect((await fai('forge.rollback', METEO)).ok).toBe(false)
})

it.each(['forge.remove', 'forge.rollback'])('⛔ %s: se l’attrezzo cambia dopo la carta non si tocca niente', async (name) => {
    await carta(name, METEO)
    finti.voci[0]!.manifest = { id: 'meteo', title: 'Meteo', version: 4 }
    const esito = await fai(name, METEO)
    expect(esito).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    expect(finti.chiamate).toEqual([])
})
