// @vitest-environment jsdom

/**
 * CODA 128 — la ricerca approfondita dice il vero.
 *
 * Tre frasi viste sul Pad il 28/12/2026 (app di prova 0.1.56), tutte e tre false o illeggibili:
 *  1. «questo provider non pubblica un prezzo leggibile», detta SEMPRE, senza aver guardato niente;
 *  2. «TALOS_SEARCH_BLOCKED: DuckDuckGo refused the request…», il testo della macchina;
 *  3. «il rapporto è parziale», detta quando nessun rapporto esiste.
 *
 * Si monta la pagina vera: il testo a schermo è l'unica cosa che la persona vede.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import type { TalosResearchRun, TalosResearchStep } from '@/lib/research/researchRun'

const stato = vi.hoisted(() => ({
    controller: null as unknown,
    listino: null as string | null,
    request: vi.fn(),
}))
vi.mock('@/stores/chatController', () => ({ useChatController: () => stato.controller }))
vi.mock('vue-router', () => ({
    useRoute: () => ({ params: { id: 'run-1' } }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: vi.fn(async ({ key }: { key: string }) => ({ value: key === 'talos.openrouter.pricelist.v1' ? stato.listino : null })),
        set: vi.fn(async () => undefined),
        remove: vi.fn(async () => undefined),
        keys: vi.fn(async () => ({ keys: [] })),
    },
}))
// Nessuna richiesta di rete nuova: se la pagina ne facesse una, passerebbe di qui.
vi.mock('@/lib/chat/httpTransport', () => ({ talosMobileHttpTransport: { request: stato.request } }))

import { __resetSettingsStoreForTests, useSettingsStore } from '@/stores/settings'
import ResearchNewScreen from '@/screens/ResearchNewScreen.vue'
import ResearchReportScreen from '@/screens/ResearchReportScreen.vue'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

const BLOCCATA = 'TALOS_SEARCH_BLOCKED: DuckDuckGo refused the request (HTTP 202). Try again later or choose another source.'

function passo(over: Partial<TalosResearchStep>): TalosResearchStep {
    return {
        id: 'b1:search',
        branchId: 'b1',
        kind: 'search',
        state: 'done',
        attempts: 1,
        startedAt: '2026-12-28T10:00:00.000Z',
        finishedAt: '2026-12-28T10:01:00.000Z',
        spend: { searches: 0, pages: 0, tokens: 0 },
        resultRef: null,
        error: null,
        ...over,
    }
}

const fallito = (ramo: string, error: string) => passo({ id: `${ramo}:search`, branchId: ramo, state: 'failed', error })
const SINTESI = passo({ id: 'synthesis', branchId: 'synthesis', kind: 'synthesise', resultRef: 'file-report' })

function corsa(steps: TalosResearchStep[], status: TalosResearchRun['status'] = 'failed'): TalosResearchRun {
    return {
        id: 'run-1',
        sessionId: 'chat-1',
        question: 'chi ha vinto?',
        depth: 'quick',
        engine: 'device',
        status,
        plan: ['b1', 'b2'].map((id) => ({ id, question: id, estimate: { searches: 1, pages: 3, minutes: 1, tokens: 100 } })),
        steps,
        startedAt: '2026-12-28T10:00:00.000Z',
        updatedAt: '2026-12-28T10:05:00.000Z',
    }
}

const RAPPORTO = [
    '# chi ha vinto?', '', 'Ha vinto Norris.', '', '```talos-research-report',
    JSON.stringify({
        version: 1,
        question: 'chi ha vinto?',
        summary: 'Ha vinto Norris.',
        judge: null,
        claims: [{
            text: 'Norris ha vinto.',
            sourceIndex: 1,
            passage: '',
            checks: { resolved: 'snippet', quotePresent: false, quoteSpan: null, claimSupported: 'unchecked', supportReason: '', judge: null, judgedAt: null },
        }],
        sources: [{ url: 'https://rainews.it/x', title: 'Il resoconto', publishedAt: null, obtained: 'page' }],
    }),
    '```', '',
].join('\n')

function controllore(over: { run?: TalosResearchRun, documento?: string | null, inCorso?: boolean, provider?: string, modello?: string, resume?: () => Promise<void> } = {}) {
    const run = over.run ?? corsa([])
    return {
        catalogs: {
            openrouter: { configured: true, status: 'idle', error: null, errorDetail: null, models: [{ id: 'casa/gratis:free', provider: 'openrouter', displayName: 'Gratis' }] },
            local: { configured: true, status: 'idle', error: null, errorDetail: null, models: [{ id: '/storage/qwen.gguf', provider: 'local', displayName: 'qwen' }] },
        },
        selectedProfile: ref(over.provider ? { provider: over.provider } : null),
        selectedProviderModel: ref(over.modello ? { id: over.modello } : null),
        research: {
            registry: {
                watch: vi.fn(() => () => {}),
                isRunning: vi.fn(() => over.inCorso ?? false),
                running: vi.fn(() => []),
                latest: vi.fn(() => null),
                open: vi.fn(() => () => {}),
                close: vi.fn(),
            },
            list: vi.fn().mockResolvedValue([run]),
            unfinished: vi.fn().mockResolvedValue([]),
            start: vi.fn(),
            resume: vi.fn(over.resume ?? (async () => undefined)),
            report: vi.fn().mockResolvedValue(null),
            reportDocument: vi.fn().mockResolvedValue(over.documento ?? null),
            recheckHistory: vi.fn().mockResolvedValue([]),
            openChat: vi.fn(),
        },
    }
}

const respiro = async () => { for (let giro = 0; giro < 4; giro += 1) await new Promise((fatto) => { setTimeout(fatto, 0) }) }

beforeEach(() => {
    __resetSettingsStoreForTests()
    stato.request.mockReset()
    // Un milione di token: 1 dollaro in lettura, 10 in scrittura.
    stato.listino = JSON.stringify({
        attemptedAt: 1,
        fetchedAt: 1,
        date: '2026-12-27',
        prices: [
            ['deepseek/deepseek-v4-flash', { prompt: 0.000001, completion: 0.00001, cacheRead: null }],
            ['casa/gratis:free', { prompt: 0, completion: 0, cacheRead: null }],
        ],
    })
})
afterEach(() => { document.body.innerHTML = '' })

async function costo(): Promise<string> {
    const pagina = mount(ResearchNewScreen)
    await pagina.get('[data-testid="talos-research-question"]').setValue('quale tablet conviene')
    await pagina.get('[data-testid="talos-research-propose"]').trigger('click')
    await respiro()
    return pagina.get('[data-testid="talos-research-cost"]').text()
}

describe('CODA 128.1 — il costo dice solo ciò che si sa', () => {
    it('usa il listino già salvato dalla chat per il modello del compositore, e lo nomina', async () => {
        stato.controller = controllore({ provider: 'deepseek', modello: 'deepseek-v4-flash' })
        const testo = await costo()
        expect(testo).toMatch(/\$\d/)
        expect(testo).toContain('OpenRouter')
        expect(testo).toContain('27')
        expect(stato.request).not.toHaveBeenCalled()
    })

    it('il modello scelto per scrivere vince sul compositore, anche con i due punti nel nome', async () => {
        await useSettingsStore().setResearchModels({ author: 'openrouter:casa/gratis:free' })
        stato.controller = controllore({ provider: 'deepseek', modello: 'deepseek-v4-flash' })
        expect(await costo()).toMatch(/\$0(\.0+)?\b(?!\.\d*[1-9])/)
    })

    it.each([
        ['un modello che il listino non ha', 'deepseek', 'mai-visto'],
        ['un fornitore fuori dal listino', 'ollama', 'llama3'],
        ['nessun modello scelto', undefined, undefined],
    ])('%s: non conosciamo il prezzo, e non si dà la colpa al fornitore', async (_caso, provider, modello) => {
        stato.controller = controllore({ provider, modello })
        const testo = await costo()
        expect(testo).toBe('We do not know the price of this model.')
        expect(testo).not.toContain('publishes')
    })

    it('senza un listino salvato non lo scarica: dice che non lo conosce', async () => {
        stato.listino = null
        stato.controller = controllore({ provider: 'deepseek', modello: 'deepseek-v4-flash' })
        expect(await costo()).toBe('We do not know the price of this model.')
        expect(stato.request).not.toHaveBeenCalled()
    })

    it('un modello sul dispositivo non ha un prezzo sconosciuto: scrivere non costa', async () => {
        stato.controller = controllore({ provider: 'local', modello: '/storage/qwen.gguf' })
        expect(await costo()).toContain('runs on this device')
    })

    it('in italiano, come l’ha chiesta chi l’ha vista', () => {
        expect(TALOS_IT_MESSAGES.research.costUnknown).toBe('Non conosciamo il prezzo di questo modello.')
    })
})

async function pagina(over: Parameters<typeof controllore>[0]) {
    stato.controller = controllore(over)
    const montata = mount(ResearchReportScreen)
    await respiro()
    return montata
}
const motivi = (montata: Awaited<ReturnType<typeof pagina>>) =>
    montata.findAll('[data-testid="talos-research-step-error"]').map((riga) => riga.text())

describe('CODA 128.2 — il codice della macchina non va a schermo', () => {
    const perche = TALOS_EN_MESSAGES.toolActivity.perche

    it('la ricerca rifiutata parla come la chat, con lo stato HTTP, in tutta la pagina', async () => {
        const montata = await pagina({ run: corsa([fallito('b1', BLOCCATA)]) })
        expect(motivi(montata)).toEqual([perche.searchBlocked.replace('{status}', '202')])
        // Anche nel registro «Come è stato costruito», che è la seconda strada dello stesso errore.
        expect(montata.text()).not.toContain('TALOS_')
        expect(montata.text()).not.toContain('refused the request (HTTP 202). Try again later or choose another source')
    })

    it.each([
        ['TALOS_SEARCH_RATE_LIMITED: too many (HTTP 429)', perche.searchRateLimited],
        ['TALOS_SEARCH_KEY_REJECTED: no', perche.searchKeyRejected],
        ['TALOS_SEARCH_FAILED: the source answered 503', perche.searchFailed.replace('{status}', '503')],
        ['TALOS_WEB_REDIRECT_LOOP', perche.webTooManyRedirects],
    ])('%s', async (errore, frase) => {
        expect(motivi(await pagina({ run: corsa([fallito('b1', errore)]) }))).toEqual([frase])
    })

    it('senza rete lo dice, invece di TALOS_NETWORK_UNAVAILABLE', async () => {
        const [motivo] = motivi(await pagina({ run: corsa([fallito('b1', 'TALOS_NETWORK_UNAVAILABLE')]) }))
        expect(motivo).toContain('could not reach the web')
        expect(motivo).not.toContain('TALOS_')
    })

    it('due rifiuti con testi diversi ma la stessa frase si dicono una volta sola', async () => {
        const run = corsa([fallito('b1', BLOCCATA), fallito('b2', 'TALOS_SEARCH_BLOCKED: other words (HTTP 202)')])
        expect(motivi(await pagina({ run }))).toHaveLength(1)
    })

    it('un codice nostro senza frase diventa una frase, e il codice resta come indizio', async () => {
        const [motivo] = motivi(await pagina({ run: corsa([fallito('b1', 'TALOS_RESEARCH_MAI_VISTO')]) }))
        expect(motivo).toMatch(/^[A-Z][a-z]+ .+TALOS_RESEARCH_MAI_VISTO/)
    })

    it('il guasto del modello che scrive NON diventa il guasto di un sito', async () => {
        const errore = 'Unable to resolve host "api.deepseek.com": timeout'
        expect(motivi(await pagina({ run: corsa([passo({ ...SINTESI, state: 'failed', resultRef: null, error: errore })]) }))).toEqual([errore])
    })
})

describe('CODA 128.3 — «parziale» solo se un rapporto c’è', () => {
    const riquadro = (montata: Awaited<ReturnType<typeof pagina>>) =>
        montata.get('[data-testid="talos-research-failed-steps"] p').text()

    it('un ramo fallito su due, col rapporto: è parziale', async () => {
        const run = corsa([fallito('b1', BLOCCATA), passo({ id: 'b2:search', branchId: 'b2' }), SINTESI], 'done')
        expect(riquadro(await pagina({ run, documento: RAPPORTO }))).toBe('One line of enquiry failed: the report is partial.')
    })

    it('un ramo fallito su due, senza rapporto: non c’è nessun rapporto', async () => {
        const run = corsa([fallito('b1', BLOCCATA), passo({ id: 'b2:search', branchId: 'b2' })])
        expect(riquadro(await pagina({ run }))).toBe('One line of enquiry failed: there is no report.')
    })

    it('tutti falliti: non c’è nessun rapporto, al plurale', async () => {
        const run = corsa([fallito('b1', BLOCCATA), fallito('b2', BLOCCATA)])
        expect(riquadro(await pagina({ run }))).toBe('2 lines of enquiry failed: there is no report.')
    })

    it.each([
        ['mentre lavora ancora', { inCorso: true }, [] as TalosResearchStep[]],
        ['quando il rapporto c’è ma non si rilegge', { documento: 'rotto' }, [SINTESI]],
    ])('%s non promette né nega un rapporto', async (_caso, over, altri) => {
        const run = corsa([fallito('b1', BLOCCATA), ...altri], 'inCorso' in over ? 'collecting' : 'failed')
        expect(riquadro(await pagina({ run, ...over }))).toBe('One line of enquiry failed.')
    })

    it('se è fallita solo la scrittura, non si dà la colpa a una linea di indagine', async () => {
        const run = corsa([passo({}), passo({ ...SINTESI, state: 'failed', resultRef: null, error: 'TALOS_RESEARCH_NO_DOSSIERS' })])
        expect(riquadro(await pagina({ run }))).toBe('The report could not be written.')
    })
})

/* Pad 28/12/2026: ogni filone del piano stava in un campo di una riga sola, e la domanda si leggeva a metà. */
describe('CODA 128.4 — un filone del piano si legge intero e resta modificabile', () => {
    const DOMANDA = 'quale tablet conviene per leggere manuali tecnici lunghi e prendere appunti a mano durante le riunioni'

    async function filone() {
        stato.controller = controllore()
        const pagina = mount(ResearchNewScreen, { attachTo: document.body })
        await pagina.get('[data-testid="talos-research-question"]').setValue(DOMANDA)
        await pagina.get('[data-testid="talos-research-propose"]').trigger('click')
        await respiro()
        return pagina.get<HTMLTextAreaElement>('[data-testid="talos-research-plan"] textarea')
    }

    it('il campo va a capo e cresce col testo', async () => {
        const campo = await filone()
        expect(campo.element.tagName).toBe('TEXTAREA')
        expect(campo.attributes('rows')).toBe('1')
        expect(campo.classes()).toContain('field-sizing-content')
    })

    it('Invio conferma come prima e non spezza la domanda; un testo incollato su più righe torna una frase', async () => {
        const campo = await filone()
        campo.element.focus()
        campo.element.value = 'quale tablet\n  dura di più'
        const invio = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true })
        campo.element.dispatchEvent(invio)
        expect(invio.defaultPrevented).toBe(true)
        expect(document.activeElement).not.toBe(campo.element)
        await campo.trigger('change')
        expect(campo.element.value).toBe('quale tablet dura di più')
    })
})
