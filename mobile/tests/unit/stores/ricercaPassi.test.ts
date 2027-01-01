// I due passi della ricerca approfondita, usciti da `chatController.ts` il 31/12/2026: raccogliere un ramo e scrivere il rapporto.
// Veri: raccolta, dossier, ricerca del fornitore. Finti: il trasporto, la Library, chi scrive il rapporto.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TalosResearchBranch, TalosResearchRun } from '@/lib/research/researchRun'
import type { PorteDelRapporto } from '@/stores/ricercaRapporto'

const spie = vi.hoisted(() => ({ scrivi: vi.fn(), cerca: vi.fn() }))
vi.mock('@/stores/ricercaRapporto', () => ({ scriviRapportoControllato: spie.scrivi }))
vi.mock('@/services/webSearchRuntime', () => ({ runTalosSearch: spie.cerca, readTalosPage: vi.fn() }))
vi.mock('@/services/secureKeyStore', () => ({ getProviderKey: async () => null }))

import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { createTalosResearchRuntime } from '@/services/researchRuntime'
import { raccogliUnRamo, scriviIlRapporto } from '@/stores/ricercaPassi'

const RAMO = { id: 'b1', question: 'ponte', estimate: { pages: 3 } } as unknown as TalosResearchBranch

function porte(risposta: unknown) {
    const testi: string[] = []
    const request = vi.fn(async () => risposta)
    const valore = {
        deps: {
            getKey: async () => 'chiave-finta', getEndpoint: async () => null, transport: { request }, translate: (chiave: string) => chiave,
            chatRepository: { getVaultFile: async (id: string) => ({ extracted_text: testi[Number(id)] }) },
            settings: { state: { search: { source: 'provider', endpoint: null }, research_models: { author: null, judge: null } } },
        },
        vaultService: { createGenerated: async ({ text }: { text: string }) => ({ file: { id: String(testi.push(text) - 1) } }) },
        modelChoice: async () => null, keys: async () => [], sessionId: () => null,
        composerProvider: () => 'openai', composerModel: () => ({ id: 'modello-finto' }),
    } as unknown as PorteDelRapporto
    return { valore, request, testi }
}

const corsa = (riferimento: string | null) => ({
    question: 'ponte', steps: [{ kind: 'branch', state: 'done', resultRef: riferimento }],
}) as unknown as TalosResearchRun

const senzaFonti = { status: 200, data: {
    id: 'resp_1', status: 'completed', usage: { input_tokens: 9, output_tokens: 1, total_tokens: 10 },
    output: [{ type: 'web_search_call', status: 'completed', action: { type: 'search', sources: [] } }],
} }

beforeEach(() => {
    spie.scrivi.mockReset().mockResolvedValue({ tokens: 7, fileId: 'rapporto-1' })
    spie.cerca.mockReset()
})

describe('PASSI — la ricerca del fornitore dentro la ricerca approfondita', () => {
    it('PASSI-01 senza fonti: i gettoni restano, il dossier dice perché, e da niente non si scrive un rapporto', async () => {
        const { valore, testi, request } = porte(senzaFonti)
        const esito = await raccogliUnRamo(valore, vi.fn(), RAMO)
        expect(request).toHaveBeenCalledTimes(1)
        expect(esito).toMatchObject({ spend: { searches: 1, pages: 0, tokens: 10 }, resultRef: '0' })
        expect(testi[0]).toContain('openai — TALOS_SEARCH_PROVIDER_NO_SOURCES: OpenAI searched the web but named no source.')
        await expect(scriviIlRapporto(valore, corsa(esito.resultRef))).rejects.toThrow('TALOS_RESEARCH_NO_DOSSIERS')
        expect(spie.scrivi).not.toHaveBeenCalled()
        expect(spie.cerca).not.toHaveBeenCalled()
    })

    it('PASSI-02 ogni altro guasto del fornitore resta un guasto, col suo codice', async () => {
        const { valore, testi } = porte({ status: 401, data: { error: { code: 'invalid_api_key' } } })
        await expect(raccogliUnRamo(valore, vi.fn(), RAMO)).rejects.toThrow('TALOS_SEARCH_PROVIDER_KEY')
        expect(testi).toEqual([])
        expect(spie.cerca).not.toHaveBeenCalled()
    })

    it('PASSI-03 con almeno una fonte il rapporto si scrive, dai passaggi salvati', async () => {
        const { valore } = porte({ status: 200, data: { ...senzaFonti.data, output: [
            { type: 'web_search_call', status: 'completed', action: { type: 'search', sources: [{ type: 'url', url: 'https://example.org/ponte' }] } },
            { type: 'message', content: [{ type: 'output_text', text: 'Il ponte è aperto.', annotations: [
                { type: 'url_citation', url: 'https://example.org/ponte', title: 'Ponte', start_index: 0, end_index: 18 },
            ] }] },
        ] } })
        const ramo = await raccogliUnRamo(valore, vi.fn(), RAMO)
        expect(await scriviIlRapporto(valore, corsa(ramo.resultRef))).toEqual({
            spend: { searches: 0, pages: 0, tokens: 7 }, resultRef: 'rapporto-1',
        })
        expect(spie.scrivi.mock.calls[0]![1]).toMatchObject({ question: 'ponte', fileName: 'ponte — rapporto.md' })
        expect(JSON.stringify(spie.scrivi.mock.calls[0]![1])).toContain('https://example.org/ponte')
    })

    it('PASSI-04 un dossier che non si riesce a leggere non passa per «nessuna fonte»: riaprire i rami li farebbe pagare due volte', async () => {
        const { valore } = porte(senzaFonti)
        valore.deps.chatRepository.getVaultFile = async () => { throw new Error('database is locked') }
        await expect(scriviIlRapporto(valore, corsa('0'))).rejects.toThrow('TALOS_RESEARCH_DOSSIER_UNREADABLE')
    })
})

describe('RIPRESA — nessun ramo ha trovato fonti', () => {
    const conFonti = { status: 200, data: { ...senzaFonti.data, output: [
        { type: 'web_search_call', status: 'completed', action: { type: 'search', sources: [{ type: 'url', url: 'https://example.org/ponte' }] } },
        { type: 'message', content: [{ type: 'output_text', text: 'Il ponte è aperto.', annotations: [
            { type: 'url_citation', url: 'https://example.org/ponte', title: 'Ponte', start_index: 0, end_index: 18 },
        ] }] },
    ] } }
    const SECONDO = { ...RAMO, id: 'b2', question: 'fiume' } as TalosResearchBranch

    function motore(risposte: unknown[], rami = [RAMO, SECONDO]) {
        const { valore, request } = porte(null)
        request.mockImplementation(async () => risposte.shift())
        let secondi = 0
        const runtime = createTalosResearchRuntime({
            repository: createMemoryChatRepository(),
            keeper: () => ({ engage() {}, describe() {}, release() {} }),
            now: () => new Date(Date.UTC(2026, 11, 31, 0, 0, secondi++)).toISOString(),
            perform: (ramo: TalosResearchBranch) => raccogliUnRamo(valore, vi.fn(), ramo),
            synthesise: (run: TalosResearchRun) => scriviIlRapporto(valore, run),
        } as never)
        const parti = () => runtime.start({ id: 'r', sessionId: 's', question: 'q', depth: 'quick', branches: rami } as never)
        return { runtime, request, parti }
    }

    it('RIPRESA-01 «Riprendi» cerca di nuovo, scrive il rapporto e tiene nel conto i gettoni già spesi', async () => {
        const { runtime, request, parti } = motore([senzaFonti, senzaFonti, conFonti, senzaFonti])
        const prima = await parti()
        expect(prima.steps.at(-1)).toMatchObject({ kind: 'synthesise', state: 'failed', error: 'TALOS_RESEARCH_NO_DOSSIERS' })
        expect(runtime.spent(prima)).toMatchObject({ searches: 2, tokens: 20 })

        const dopo = await runtime.resume('r')
        expect(request).toHaveBeenCalledTimes(4)
        expect(dopo.status).toBe('done')
        // 10 per ognuna delle quattro ricerche, 5 per il passaggio raccolto (18 caratteri), 7 per il rapporto.
        expect(runtime.spent(dopo)).toMatchObject({ searches: 4, tokens: 52 })
        // Dal giornale riletto, come dopo un riavvio: lo stesso conto.
        expect(runtime.spent((await runtime.all())[0]!)).toEqual(runtime.spent(dopo))
    })

    it('RIPRESA-02 una ripresa interrotta a metà non rifà il ramo già ritrovato', async () => {
        const rifiuto = { status: 401, data: { error: { code: 'invalid_api_key' } } }
        const { runtime, request, parti } = motore([senzaFonti, senzaFonti, conFonti, rifiuto, senzaFonti])
        await parti()
        const ferma = await runtime.resume('r')
        expect(ferma.steps.map((passo) => passo.state)).toEqual(['done', 'failed', 'pending'])
        const dopo = await runtime.resume('r')
        expect(request).toHaveBeenCalledTimes(5)
        expect(dopo.status).toBe('done')
    })

    it('RIPRESA-03 se cade solo la scrittura del rapporto i rami non si ripagano', async () => {
        const { runtime, request, parti } = motore([conFonti, conFonti])
        spie.scrivi.mockRejectedValueOnce(new Error('HTTP 503'))
        await parti()
        const dopo = await runtime.resume('r')
        expect(request).toHaveBeenCalledTimes(2)
        expect(dopo.status).toBe('done')
    })
})
