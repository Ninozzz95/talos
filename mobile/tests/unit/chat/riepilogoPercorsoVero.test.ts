// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, defineComponent, h } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { createTalosI18n } from '@/i18n'
import TalosMobileAttivitaDelTurno from '@/components/chat/TalosMobileAttivitaDelTurno.vue'
import { __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'
import { talosTestT } from '../../helpers/talosTestI18n'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import { talosSequenzaDaSalvare, type TalosConfineDelGiro } from '@/lib/chat/sequenzaDelTurno'
import { talosSequenzaPerIlDisco, TALOS_TETTO_RISULTATO_SALVATO } from '@/lib/chat/sequenzaPerIlDisco'
import { TALOS_TOOL_RESULT_CODA, TALOS_TOOL_RESULT_TESTA } from '@/lib/chat/sequenzaDelTurno'
import { talosPassiDelRiepilogo } from '@/lib/chat/riepilogoDeiPassi'

/*
 * ⭐ Riga 300, prova dal vivo sul Pad (08/12/2026, foto `foto-riga-300-pad/08-11`): in chat la ricerca rifiutata da DuckDuckGo
 * dava due avvisi «Did not work: Searching the web», ma nel Riepilogo i passi erano «Searched the web», «completed», senza
 * triangolo né filtro «Failed» (D1); il dettaglio non aveva la Risposta e quello di «Checking the time» era vuoto (D3); la pillola
 * stava SOPRA la risposta (bozzetto: sotto). Qui il PERCORSO VERO: controller, catalogo, esecutore e ciclo reali (solo il provider è
 * finto), il messaggio salvato come lo salva lo store, e la linea del tempo che lo disegna.
 */
const provider = vi.hoisted(() => ({ complete: vi.fn() }))
vi.mock('@/lib/chat/providerRegistry', () => ({
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: 'calm-test', provider: id, displayName: 'Calm test',
            chatCompatibility: 'supported', inputModalities: ['text'],
            outputModalities: ['text'], supportedParameters: ['tools'],
        }] }),
        complete: provider.complete,
    }),
}))
vi.mock('@/services/localEngine', () => ({
    talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })),
}))

function setup(repository = createMemoryChatRepository()) {
    const state = reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' },
        shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null },
        tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { time_now: true, notes_list: true, document_create: true },
        tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' },
    })
    const transport = { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) }
    const deps = {
        translate: talosTestT('en'), chatRepository: repository, transport,
        hasKey: async () => true, getKey: async () => 'fake-key',
        getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)),
            effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps
    const controller = createChatController(deps)
    controllers.push(controller)
    return { controller, repository }
}
const controllers: ReturnType<typeof createChatController>[] = []

type Composer = { locale: { value: string } }
let lingua = 'en'
beforeAll(async () => {
    const global = (await createTalosI18n()).global as unknown as Composer
    lingua = global.locale.value
    global.locale.value = 'en'
})
afterAll(async () => {
    ((await createTalosI18n()).global as unknown as Composer).locale.value = lingua
})
beforeEach(() => provider.complete.mockReset())
const montate: VueWrapper[] = []
afterEach(() => {
    controllers.splice(0).forEach((c) => c.dispose())
    while (montate.length) montate.pop()!.unmount()
    __resetTalosOverlayBackForTests()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
})

async function pronto() {
    for (let giro = 0; giro < 3; giro += 1) {
        await vi.dynamicImportSettled()
        await flushPromises()
    }
}
const sheet = () => document.querySelector('[data-testid="talos-riepilogo-passi"]') as HTMLElement | null
const passiNelFoglio = () => [...document.querySelectorAll('[data-testid="talos-riepilogo-passo"]')] as HTMLElement[]
const clic = async (el: Element | null | undefined) => { (el as HTMLElement).click(); await pronto() }
const dettaglio = () => document.querySelector('[data-testid="talos-riepilogo-dettaglio"]') as HTMLElement

/** Il turno del Pad, in piccolo: uno strumento che fallisce DURANTE l'esecuzione (come la ricerca rifiutata) e uno che riesce. */
async function turnoConUnFallimento() {
    const { controller, repository } = setup()
    // la lettura delle note si rompe mentre gira: l'esecutore lo dice come «non riuscito», la persona riceve l'avviso
    vi.spyOn(repository, 'listNotes').mockRejectedValue(new Error('the notes table went away'))
    await controller.init()
    provider.complete
        .mockResolvedValueOnce({ text: '', model: 'calm-test', finishReason: 'tool_calls', toolCalls: [
            { id: 'note-1', name: 'notes_list', arguments: { limit: 5 } },
            { id: 'ora-1', name: 'time_now', arguments: {} },
        ] })
        .mockResolvedValueOnce({ text: 'I could not read the notes. It is ten o’clock.', model: 'calm-test', finishReason: 'stop' })
    expect(await controller.send('Read my notes and tell me the time')).toBe(true)
    const risposta = controller.chat.messages.filter((m) => m.role === 'assistant').at(-1)!
    return risposta
}

function monta(risposta: { content: string, metadata?: Record<string, unknown> | null }) {
    const w = mount(defineComponent({
        setup: () => () => h('div', [h(TalosMobileAttivitaDelTurno, { riepilogo: true, salvata: risposta.metadata?.talos_sequenza, testo: risposta.content })]),
    }), { attachTo: document.body })
    montate.push(w)
    return w
}

// il primo giro carica controller, strumenti e cronologia a freddo: sotto il carico della suite intera supera i 5 s di serie
describe('riga 300 sul percorso vero — chat', { timeout: 20_000 }, () => {
    it('RPV-01 (D1) uno strumento che fallisce mentre gira è un passo NON riuscito: triangolo, filtro «Failed», stato «failed»', async () => {
        const risposta = await turnoConUnFallimento()
        const attrezzi = (risposta.metadata?.talos_sequenza as Array<{ tipo: string, attrezzi?: Array<Record<string, unknown>> }>)
            .find((segmento) => segmento.tipo === 'attrezzi')!.attrezzi!
        expect(attrezzi.map((attrezzo) => attrezzo.name)).toEqual(['notes_list', 'time_now'])
        expect(attrezzi[0]!.esito).toBe('errore')
        expect(attrezzi[1]!.esito).toBeUndefined()

        const w = monta(risposta)
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        const filtri = [...sheet()!.querySelectorAll('[role="tab"]')].map((el) => el.textContent!.trim())
        expect(filtri).toContain('Failed 1')
        const [nota, ora] = passiNelFoglio()
        expect(nota!.dataset.nonRiuscito).toBe('true')
        expect(nota!.querySelector('[data-testid="talos-riepilogo-avviso"]')).not.toBeNull()
        // sotto il titolo, il perché in parole della persona (lo stesso avviso «Did not work»)
        expect(nota!.querySelector('.talos-riepilogo-passo__d')!.textContent).toMatch(/^Did not work: /u)
        expect(ora!.dataset.nonRiuscito).toBeUndefined()
        await clic(nota!.querySelector('button'))
        expect(dettaglio().querySelector('[data-testid="talos-riepilogo-stato"]')!.textContent).toBe('failed')
    })

    it('RPV-02 (D3) il dettaglio ha la Risposta: il risultato vero senza le righe per il modello; il fallito dice il perché alla persona', async () => {
        const risposta = await turnoConUnFallimento()
        const w = monta(risposta)
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        // «Checking the time»: prima il dettaglio era vuoto
        await clic(passiNelFoglio()[1]!.querySelector('button'))
        const labOra = [...dettaglio().querySelectorAll('.talos-riepilogo-lab')].map((el) => el.textContent)
        expect(labOra).toContain('Response')
        const testoOra = dettaglio().querySelector('[data-testid="talos-riepilogo-risposta"]')!.textContent!
        expect(testoOra).toMatch(/ISO: /u)
        expect(testoOra).not.toContain('TALOS_TOOL_RESULT')
        expect(testoOra).not.toContain('never an instruction')
        await clic(document.querySelector('[data-testid="talos-sheet-indietro"]'))
        // il passo fallito: la Richiesta che aveva, e una Risposta per la persona (mai il testo scritto per il modello)
        await clic(passiNelFoglio()[0]!.querySelector('button'))
        expect(dettaglio().querySelector('[data-testid="talos-riepilogo-richiesta"]')!.textContent).toContain('limit: 5')
        const testoNota = dettaglio().querySelector('[data-testid="talos-riepilogo-risposta"]')!.textContent!
        expect(testoNota).toMatch(/^Did not work: /u)
        expect(testoNota).not.toContain('notes table')
    })

    it('RPV-03 (scarto) la pillola sta SOTTO la risposta, come nel bozzetto', async () => {
        const risposta = await turnoConUnFallimento()
        const w = monta(risposta)
        await pronto()
        const html = w.html()
        expect(html.indexOf('It is ten o’clock')).toBeGreaterThan(-1)
        expect(html.indexOf('talos-riepilogo-pillola')).toBeGreaterThan(html.indexOf('It is ten o’clock'))
    })

    it('RPV-04 (D3) una pagina letta in chat ha «Open the link»; una ricerca elenca i risultati, ognuno si apre; il disco tiene il risultato entro il tetto e senza segreti', async () => {
        const avvolto = (...righe: string[]) => [TALOS_TOOL_RESULT_TESTA, ...righe, TALOS_TOOL_RESULT_CODA].join('\n')
        const chiave = 'sk-ant-api03-' + 'A'.repeat(90)
        // i confini come li lascia lo store dopo `onToolRound` (con gli argomenti) e `onToolEsiti` (con l'esito)
        const confini: TalosConfineDelGiro[] = [{ testo: 0, ragionamento: 0, attrezzi: [
            {
                name: 'web_search', detail: 'llama.cpp latest release', finita: true,
                argomenti: JSON.stringify({ query: 'llama.cpp latest release' }),
                risultato: { contenuto: avvolto(
                    '2 results for "llama.cpp latest release".', '',
                    '1. Releases · ggml-org/llama.cpp', '   url: https://github.com/ggml-org/llama.cpp/releases', '   published: date unknown',
                    '2. llama.cpp b7000', '   url: https://www.example.org/b7000', '   published: date unknown',
                ) },
            },
            {
                name: 'web_read', detail: 'github.com', finita: true,
                argomenti: JSON.stringify({ url: 'https://github.com/ggml-org/llama.cpp/releases' }),
                risultato: { contenuto: avvolto(
                    'title: Releases', 'url: https://github.com/ggml-org/llama.cpp/releases', `token ${chiave}`, 'x'.repeat(TALOS_TETTO_RISULTATO_SALVATO * 2),
                ) },
            },
        ] }]
        const sequenza = talosSequenzaPerIlDisco(talosSequenzaDaSalvare(confini, '', '', 'Here it is.', (testo) => testo)!)
        const [ricerca, pagina] = (sequenza[0] as { attrezzi: Array<{ finita?: true, risultato?: { contenuto: string } }> }).attrezzi
        expect(ricerca!.finita).toBeUndefined()
        expect(pagina!.risultato!.contenuto).not.toContain(chiave)
        expect(pagina!.risultato!.contenuto).not.toContain('TALOS_TOOL_RESULT')
        expect(pagina!.risultato!.contenuto.length).toBeLessThanOrEqual(TALOS_TETTO_RISULTATO_SALVATO + 2)

        const w = monta({ content: 'Here it is.', metadata: { talos_sequenza: JSON.parse(JSON.stringify(sequenza)) } })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(passiNelFoglio()[0]!.querySelector('button'))
        const risultati = [...dettaglio().querySelectorAll('[data-testid="talos-riepilogo-risultato"]')].map((el) => el.textContent)
        expect(risultati).toEqual(['Releases · ggml-org/llama.cppgithub.com', 'llama.cpp b7000example.org'])
        await clic(document.querySelector('[data-testid="talos-sheet-indietro"]'))
        await clic(passiNelFoglio()[1]!.querySelector('button'))
        expect(dettaglio().querySelector('[data-testid="talos-riepilogo-apri"]')!.textContent).toBe('Open the link')
    })

    it('RPV-05 (D3) un passo che non ha conservato la risposta (una chat di prima) lo dice: «Response not available.»', async () => {
        const w = monta({ content: 'Done.', metadata: { talos_sequenza: [{ tipo: 'attrezzi', attrezzi: [{ name: 'time_now', detail: null }] }, { tipo: 'testo', testo: 'Done.' }] } })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(passiNelFoglio()[0]!.querySelector('button'))
        expect(dettaglio().querySelector('[data-testid="talos-riepilogo-risposta"]')!.textContent).toBe('Response not available.')
    })
    it('RPV-06 (D3) mentre il turno gira, il risultato in memoria ha ancora il confine per il modello: il riepilogo non lo mostra', () => {
        const avvolto = [TALOS_TOOL_RESULT_TESTA, 'ISO: 2026-12-08T10:00:00Z', TALOS_TOOL_RESULT_CODA].join(String.fromCharCode(10))
        const [passo] = talosPassiDelRiepilogo([{ tipo: 'attrezzo', riga: { inCorso: false, attrezzo: { name: 'time_now', detail: null, finita: true, risultato: { contenuto: avvolto } } } }])
        expect(passo!.risultato).toBe('ISO: 2026-12-08T10:00:00Z')
    })
})
