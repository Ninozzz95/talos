// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createTalosI18n } from '@/i18n'
import TalosMobileAttivitaDelTurno from '@/components/chat/TalosMobileAttivitaDelTurno.vue'
import TalosMobileRiepilogoPillola from '@/components/chat/TalosMobileRiepilogoPillola.vue'
import TalosMobileSourcesChip from '@/components/chat/TalosMobileSourcesChip.vue'
import { __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'
import { createTalosWebTools } from '@/lib/search/webTools'
import { TALOS_DEFAULT_TOOL_PERMISSIONS, executeTalosTool } from '@/lib/tools/executor'
import { talosConGliEsiti, talosSequenzaDaSalvare, type TalosConfineDelGiro } from '@/lib/chat/sequenzaDelTurno'
import { talosSequenzaPerIlDisco } from '@/lib/chat/sequenzaPerIlDisco'
import { talosPassiDelRiepilogo } from '@/lib/chat/riepilogoDeiPassi'

/*
 * ⭐ Riga 300, seconda prova dal vivo sul Pad (08/12/2026), N3 in chat, sul percorso vero: la ricerca rifiutata da DuckDuckGo
 * (HTTP 202, `webSearchRuntime`), l'attrezzo `web_search` dall'esecutore vero, i confini come li lascia lo store
 * (`talosConGliEsiti`), il messaggio salvato su disco, la linea del tempo che lo disegna.
 * - foto 10: il sottotitolo del passo fallito ripeteva il titolo («Did not work: Searching the web.») invece della ricerca fatta;
 * - foto 12: il dettaglio diceva solo «Did not work», il motivo vero (HTTP 202) c'era;
 * - foto 17: l'etichetta «For a search or a page» era la nota del bozzetto, non un'etichetta;
 * - foto 14-b: la pillola, mentre il turno lavora, senza il bordo d'accento del bozzetto;
 * - «1 sources».
 */
const rete = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@capacitor/core', async (originale) => ({
    ...(await originale<typeof import('@capacitor/core')>()),
    CapacitorHttp: { request: rete.request },
}))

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
const montate: VueWrapper[] = []
afterEach(() => {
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
const passiNelFoglio = () => [...document.querySelectorAll('[data-testid="talos-riepilogo-passo"]')] as HTMLElement[]
const clic = async (el: Element | null | undefined) => { (el as HTMLElement).click(); await pronto() }
const dettaglio = () => document.querySelector('[data-testid="talos-riepilogo-dettaglio"]') as HTMLElement

/** La ricerca del Pad: DuckDuckGo risponde 202 con la pagina anti-bot; il messaggio salvato come lo salva lo store. */
async function ricercaRifiutata() {
    rete.request.mockResolvedValue({ status: 202, data: '<html><body>anomaly</body></html>' })
    const { runTalosSearch } = await import('@/services/webSearchRuntime')
    const [ricerca] = createTalosWebTools({
        search: (query: string, quanti: number) => runTalosSearch('duckduckgo', {}, query, quanti),
        read: vi.fn(), rememberSearch: vi.fn(), remember: vi.fn(), knownKeys: async () => [],
    } as unknown as Parameters<typeof createTalosWebTools>[0])
    const argomenti = { query: 'llama.cpp latest release' }
    const esito = await executeTalosTool(ricerca!, argomenti, {
        permissions: { ...TALOS_DEFAULT_TOOL_PERMISSIONS, write: 'allow', outbound: 'allow' },
        isToolEnabled: () => true,
        requestConsent: vi.fn(),
        audit: vi.fn(async () => {}),
        context: { sessionId: 'sessione-1' },
    })
    expect(esito.ok).toBe(false)
    const confini: TalosConfineDelGiro[] = [{ testo: 0, ragionamento: 0, attrezzi: [{ name: 'web_search', detail: 'llama.cpp latest release' }] }]
    talosConGliEsiti(confini, 0, [esito], [{ id: 'r1', name: 'web_search', arguments: JSON.stringify(argomenti) }] as never)
    const sequenza = talosSequenzaPerIlDisco(talosSequenzaDaSalvare(confini, '', '', 'I could not search.', (testo) => testo)!)
    return { esito, sequenza: JSON.parse(JSON.stringify(sequenza)) as unknown[] }
}

function monta(props: Record<string, unknown>) {
    const w = mount(defineComponent({ setup: () => () => h('div', [h(TalosMobileAttivitaDelTurno, { riepilogo: true, ...props })]) }), { attachTo: document.body })
    montate.push(w)
    return w
}

describe('riga 300, seconda prova sul Pad — N3 in chat', () => {
    it('N3-01 la ricerca rifiutata: il sottotitolo è la ricerca fatta; il dettaglio dice «Did not work» E il motivo vero, HTTP 202', async () => {
        const { esito, sequenza } = await ricercaRifiutata()
        expect(esito.code).toBe('TALOS_SEARCH_BLOCKED:202')
        const w = monta({ salvata: sequenza, testo: 'I could not search.' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        const [passo] = passiNelFoglio()
        expect(passo!.querySelector('.talos-riepilogo-passo__d')!.textContent).toBe('llama.cpp latest release')
        await clic(passo!.querySelector('button'))
        const risposta = dettaglio().querySelector('[data-testid="talos-riepilogo-risposta"]')!.textContent!
        expect(risposta).toMatch(/^Did not work: /u)
        expect(risposta).toContain('HTTP 202')
        // il testo dell'errore, scritto per il modello, resta fuori
        expect(risposta).not.toMatch(/TALOS_SEARCH_BLOCKED|DuckDuckGo refused/u)
    })

    it('N3-02 il dettaglio di una pagina letta non ha l’etichetta «For a search or a page» (era la nota del bozzetto)', async () => {
        const sequenza = [{ tipo: 'attrezzi', attrezzi: [{ name: 'web_read', detail: 'github.com', argomenti: JSON.stringify({ url: 'https://github.com/ggml-org/llama.cpp/releases' }), risultato: { contenuto: 'title: Releases' } }] }, { tipo: 'testo', testo: 'b13077.' }]
        const w = monta({ salvata: sequenza, testo: 'b13077.' })
        await pronto()
        await clic(w.get('[data-testid="talos-riepilogo-pillola"]').element)
        await clic(passiNelFoglio()[0]!.querySelector('button'))
        expect(dettaglio().querySelector('[data-testid="talos-riepilogo-pagina"]')).not.toBeNull()
        expect(dettaglio().textContent).not.toMatch(/For a search or a page/u)
    })

    it('N3-03 mentre il turno lavora la pillola è viva (bordo d’accento) anche fra un passo e l’altro; a turno salvato no', async () => {
        const confini: TalosConfineDelGiro[] = [{ testo: 0, ragionamento: 0, attrezzi: [{ name: 'tool_search', detail: null, finita: true }] }]
        const vivo = monta({ confini, testo: '', attivi: [], vivo: false })
        await pronto()
        expect(vivo.get('[data-testid="talos-riepilogo-pillola"]').attributes('data-vivo')).toBe('true')
        const salvato = monta({ salvata: [{ tipo: 'attrezzi', attrezzi: [{ name: 'tool_search', detail: null }] }, { tipo: 'testo', testo: 'ok' }], testo: 'ok' })
        await pronto()
        expect(salvato.get('[data-testid="talos-riepilogo-pillola"]').attributes('data-vivo')).toBe('false')
        // la pillola da sola, senza turno in corso, resta com'era
        const [passo] = talosPassiDelRiepilogo([{ tipo: 'attrezzo', riga: { inCorso: false, attrezzo: { name: 'time_now', detail: null } } }])
        const sola = mount(TalosMobileRiepilogoPillola, { props: { passi: [passo!] } })
        montate.push(sola)
        expect(sola.get('[data-testid="talos-riepilogo-pillola"]').attributes('data-vivo')).toBe('false')
    })

    it('N3-04 una fonte sola si dice al singolare: «One source for this answer», mai «1 sources»', async () => {
        const w = mount(TalosMobileSourcesChip, { props: { sources: [{ url: 'https://github.com/ggml-org/llama.cpp/releases', title: 'Releases', publishedAt: null }] } })
        montate.push(w)
        await pronto()
        expect(w.get('[data-testid="talos-sources-chip"]').attributes('aria-label')).toBe('One source for this answer')
        await w.setProps({ sources: [{ url: 'https://a.example/1', title: 'A', publishedAt: null }, { url: 'https://b.example/2', title: 'B', publishedAt: null }] })
        expect(w.get('[data-testid="talos-sources-chip"]').attributes('aria-label')).toBe('2 sources for this answer')
    })

    it('N3-05 terza prova: un passo fallito in mezzo si vede anche sulla pillola della chat (triangolo, «1 failed»), dalle voci del foglio', async () => {
        const passi = talosPassiDelRiepilogo([
            { tipo: 'attrezzo', riga: { inCorso: false, attrezzo: { name: 'web_read', detail: 'medium.com', esito: 'errore' } } },
            { tipo: 'attrezzo', riga: { inCorso: false, attrezzo: { name: 'web_search', detail: 'llama.cpp' } } },
        ])
        const w = mount(TalosMobileRiepilogoPillola, { props: { passi } })
        montate.push(w)
        await pronto()
        const segno = w.get('[data-testid="talos-riepilogo-falliti"]')
        expect(segno.text()).toBe('1 failed')
        expect(segno.find('svg').exists()).toBe(true)
        expect(w.get('[data-testid="talos-riepilogo-pillola"]').attributes('aria-label')).toBe('Searched the web · 2 steps · 1 failed')
        // senza falliti nessun segno
        const pulita = mount(TalosMobileRiepilogoPillola, { props: { passi: passi.slice(1) } })
        montate.push(pulita)
        expect(pulita.find('[data-testid="talos-riepilogo-falliti"]').exists()).toBe(false)
    })
})
