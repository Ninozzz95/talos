// Il rapporto della ricerca approfondita, uscito da `chatController.ts` il 27/12/2026: chi scrive, chi giudica, che cosa si salva.
// Veri: lettura della sintesi, scelta del giudice, verifica, documento. Finti: il fornitore, i file dei modelli locali, la Library.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PorteDelRapporto } from '@/stores/ricercaRapporto'

const spie = vi.hoisted(() => ({ complete: vi.fn(), installati: vi.fn() }))
vi.mock('@/lib/chat/providerRegistry', () => ({
    providerAdapterFor: (provider: string) => ({
        complete: (richiesta: unknown, chiavi: unknown) => spie.complete(provider, richiesta, chiavi),
    }),
}))
vi.mock('@/services/localEngine', () => ({ talosLocalInstalledModels: spie.installati }))

import { ricontrollaRapporto, scriviRapportoControllato } from '@/stores/ricercaRapporto'

const FONTE = {
    url: 'https://example.org/meteo', title: 'Meteo', publishedAt: null, obtained: 'page' as const,
    text: 'Oggi a Messina splende il sole per tutta la giornata.',
}
const INGRESSO = { question: 'Che tempo fa?', fileName: 'Che tempo fa? — rapporto.md', prompt: { prompt: 'le fonti', sources: [FONTE] } }
const SINTESI = 'SINTESI: sole\nA Messina c è il sole | 1 | "splende il sole"'

function porte(cambi: { autore?: string | null, giudice?: string | null, scelta?: PorteDelRapporto['modelChoice'] } = {}) {
    const salva = vi.fn(async (..._args: unknown[]) => ({ file: { id: 'file-1' } }))
    const catalogs = new Proxy({} as Record<string, unknown>, {
        get: (_t, nome) => nome === 'local'
            ? { configured: false, models: [{ id: '/m/piccolo.gguf', displayName: 'piccolo' }, { id: '/m/grande.gguf', displayName: 'grande' }] }
            : { configured: false, models: [] },
    })
    const lette: string[] = []
    const valore = {
        deps: {
            getKey: async (provider: string) => { lette.push(provider); return `chiave-finta-${provider}` },
            getEndpoint: async () => null,
            transport: {},
            chatRepository: { getVaultFile: vi.fn(async () => null) },
            settings: { state: { research_models: { author: cambi.autore ?? null, judge: cambi.giudice ?? null } } },
        },
        catalogs,
        vaultService: { createGenerated: salva },
        refreshProvider: vi.fn(async () => null),
        modelChoice: cambi.scelta ?? (async () => null),
        keys: async () => [],
        sessionId: () => 'chat-1',
        composerProvider: () => 'openrouter',
        composerModel: () => ({ id: 'autore', displayName: 'Autore' }),
    } as unknown as PorteDelRapporto
    return { valore, salva, lette }
}

beforeEach(() => {
    spie.installati.mockReset().mockResolvedValue({ models: [{ path: '/m/piccolo.gguf', bytes: 1 }, { path: '/m/grande.gguf', bytes: 9 }] })
    spie.complete.mockReset().mockImplementation(async (provider: string) => (
        provider === 'openrouter'
            ? { text: SINTESI, usage: { completion_tokens: 10 } }
            : { text: 'SI — lo dice', usage: { completion_tokens: 2 } }
    ))
})

describe('RAPPORTO — scrivere un rapporto controllato', () => {
    it('RAPPORTO-01 scrive il modello del compositore, giudica il più grande sul telefono, si salva col nome di chi ha scritto', async () => {
        const { valore, salva, lette } = porte()
        const esito = await scriviRapportoControllato(valore, INGRESSO)
        const chiamate = spie.complete.mock.calls
        expect(chiamate[0]![0]).toBe('openrouter')
        expect(chiamate.slice(1).length).toBeGreaterThan(0)
        for (const [provider, richiesta] of chiamate.slice(1)) {
            expect(provider).toBe('local')
            expect((richiesta as { model: { id: string } }).model.id).toBe('/m/grande.gguf')
        }
        expect(esito).toEqual({ fileId: 'file-1', tokens: 10 + 2 * (chiamate.length - 1), judge: 'local:grande', claims: 1 })
        expect(lette).toEqual(['openrouter', 'local'])
        expect(salva).toHaveBeenCalledTimes(1)
        expect(salva.mock.calls[0]![0]).toMatchObject({ name: INGRESSO.fileName, kind: 'document' })
        expect(salva.mock.calls[0]![1]).toEqual({ sessionId: 'chat-1', model: 'autore', provider: 'openrouter', toolName: 'deep_research' })
    })

    it('RAPPORTO-02 l’autore scelto che non c’è più ferma tutto prima di spendere', async () => {
        const { valore, salva } = porte({ autore: 'openrouter:sparito' })
        await expect(scriviRapportoControllato(valore, INGRESSO)).rejects.toThrow('TALOS_RESEARCH_AUTHOR_UNAVAILABLE')
        expect(spie.complete).not.toHaveBeenCalled()
        expect(salva).not.toHaveBeenCalled()
    })

    it('RAPPORTO-03 una risposta senza affermazioni si rifiuta con ciò che è arrivato', async () => {
        spie.complete.mockResolvedValue({ text: 'solo prosa', usage: {} })
        const { valore, salva } = porte()
        await expect(scriviRapportoControllato(valore, INGRESSO)).rejects.toThrow('TALOS_RESEARCH_NO_CLAIMS: solo prosa')
        expect(salva).not.toHaveBeenCalled()
    })

    it('RAPPORTO-04 un salvataggio fallito si dice, non si finge concluso', async () => {
        const { valore, salva } = porte()
        salva.mockRejectedValue(new Error('disco pieno'))
        await expect(scriviRapportoControllato(valore, INGRESSO)).rejects.toThrow('TALOS_RESEARCH_REPORT_NOT_SAVED: disco pieno')
    })
})

describe('RAPPORTO — ricontrollare', () => {
    it('RAPPORTO-05 ricerca sconosciuta o rapporto illeggibile: errore detto, niente salvato', async () => {
        const { valore, salva } = porte()
        await expect(ricontrollaRapporto(valore, undefined)).rejects.toThrow('TALOS_RESEARCH_RUN_UNKNOWN')
        const run = { id: 'r', question: 'q', steps: [{ kind: 'synthesise', state: 'done', resultRef: 'x' }] }
        await expect(ricontrollaRapporto(valore, run as never)).rejects.toThrow('TALOS_RESEARCH_NO_REPORT')
        expect(salva).not.toHaveBeenCalled()
    })
})
