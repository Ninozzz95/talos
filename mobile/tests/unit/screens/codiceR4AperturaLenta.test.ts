// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

/**
 * ⛔ Owner 05/11/2026 23:29: «in remoto dal telefono al PC, se tocco una sessione molto lunga scorre tutta la conversazione: ci mette
 * diversi secondi, se non minuti, prima di arrivare in fondo».
 *
 * The path, measured: `/computer/:pcId/codice/:id` mounts `CodiceR4Screen.vue` with the remote bridge (`ponteRemotoR4.ts`) in place of
 * the phone's r4 client. The PC replays the WHOLE history on `/events`, then `talos.fine-rigiocata`; the relay delivers it in chunks
 * cut wherever they fall (`r4Pezzo`). Before the cure every chunk re-rendered the whole list and jumped to the bottom
 * (`watch(messaggi.length) → nextTick(inFondo)`): the history visibly scrolled by, chunk after chunk, until the last one arrived.
 *
 * The long chat is built from a REAL r4 recording (`r4-701c6c0d2-revisione-vivo.sse`, recorded on the Pad from r4 @ 701c6c0d2): its
 * follow-up turn repeated, with fresh ids per turn and the SSE `id:` renumbered, exactly as a session of N turns would replay.
 *
 * This file (adversarial review 06/11, `REVISIONE-API-SCORRIMENTO-REMOTO-2026-11-06.md`, D1 HIGH and D2 LOW) covers the SLOW opening:
 * a first byte later than 4 s (three failed reconnects are 0.5 + 1 + 2 s, `useConversazioneR4.ts:105`), a pause mid-history, a
 * history delivered over more than 4 s, a stream that never goes quiet, an error. Until `talos.fine-rigiocata` everything is history:
 * hidden, or (after a safety reveal) the last 40 following the tail, never smooth. The real remote delivers ONE event per `r4Pezzo`
 * (`ponteRemotoR4.ts:148`); the 64 KB chunks here are the coarser case, the one-event chunks are REV-03 and REV-08.
 */
const SESSIONE = '33333333-3333-4333-8333-333333333333'
const sse = readFileSync(resolve(__dirname, '..', '..', 'fixtures', 'r4', 'r4-701c6c0d2-revisione-vivo.sse'), 'utf8')
const blocchi = sse.split(/\n\n/u).filter((b) => b.includes('data:'))
const FINE = blocchi.find((b) => b.includes('talos.fine-rigiocata'))!
const inizioSeguito = blocchi.findIndex((b) => b.includes('"type":"RunStarted"') && b.includes('"seguito":true'))
const fineSeguito = blocchi.findIndex((b, i) => i > inizioSeguito && b.includes('"type":"RunFinished"'))
const GIRO = blocchi.slice(inizioSeguito, fineSeguito + 1).filter((b) => /^id: \d+$/mu.test(b))
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu

/** Turns [da, a) as the PC sends them: every turn's ids are its own, the SSE sequence grows by one per event. */
function giri(da: number, a: number): string[] {
    const fuori: string[] = []
    for (let g = da; g < a; g += 1) {
        const suffisso = g.toString(16).padStart(6, '0')
        GIRO.forEach((b, i) => {
            // r4 numbers every event (`_sequenza`, which the relay also writes as the SSE `id:`): renumbered both, as a real replay
            const n = g * GIRO.length + i + 1
            fuori.push(b.replace(/^id: \d+$/mu, `id: ${n}`).replace(/"_sequenza":\d+/u, `"_sequenza":${n}`).replace(UUID, (u) => `${u.slice(0, 30)}${suffisso}`))
        })
    }
    return fuori
}
/** A session of N turns reopened: the whole history, then the end-of-replay marker. */
function storia(n: number): string {
    return `${[...giri(0, n), FINE].join('\n\n')}\n\n`
}
/** Live turns after the history, as the stream keeps sending them. */
const dalVivo = (da: number, a: number): string => `${giri(da, a).join('\n\n')}\n\n`

const stato = vi.hoisted(() => ({
    params: { pcId: 'pc-uno', id: '33333333-3333-4333-8333-333333333333' } as Record<string, string>,
    flussi: [] as { id: string; percorso: string }[],
    ascoltatori: {} as Record<string, ((d: Record<string, unknown>) => void)[]>,
}))

function ponteFinto(): TalosR4ClientePonte {
    return {
        richiesta: async (r) => {
            const ok = (d: unknown) => ({ stato: 200, corpo: JSON.stringify(d) })
            if (r.metodo === 'GET' && r.percorso === '/api/v1/sessions') {
                return ok({ ok: true, data: { items: [{ sessionId: SESSIONE, nome: 'Lunga', permessi: 'Full access', permessiPerAttrezzo: {}, modello: 'deepseek:deepseek-v4-pro' }] } })
            }
            return ok({ ok: true, data: {} })
        },
        apriFlusso: async (f) => { stato.flussi.push(f) },
        chiudiFlusso: async () => undefined,
        apriTerminale: async () => undefined,
        scriviTerminale: async () => undefined,
        ridimensionaTerminale: async () => undefined,
        chiudiTerminale: async () => undefined,
        addListener: async (evento, ascoltatore) => {
            ;(stato.ascoltatori[evento] ??= []).push(ascoltatore as (d: Record<string, unknown>) => void)
            return { remove: async () => undefined }
        },
    }
}

vi.mock('vue-router', async () => {
    const { reactive } = await import('vue')
    const rotta = reactive({ params: stato.params, query: {} })
    return { useRoute: () => rotta, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }
})
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: async () => ({ disponibile: true, acceso: true, porta: 4178, cartella: '/data/w' }) }))
vi.mock('@/services/secureKeyStore', () => ({ getProviderKey: async () => 'sk-telefono' }))
vi.mock('@/services/chatgptAccesso', () => ({ talosChatgpt: () => ({ accessoValido: async () => ({ accessToken: 'tok', scadeAlle: 1_900_000_000_000 }) }) }))
vi.mock('@/lib/chat/providers/localAdapter', () => ({ talosApriPerIlCodice: async () => ({ esito: 'aperto', nCtx: 32768 }) }))
vi.mock('@/services/localEngine', () => ({ talosMotoreOspite: async () => ({ pronto: true, socketPath: '/x', chiave: 'c'.repeat(64), modello: 'gemma.gguf', nCtx: 32768 }), talosLocalModelLoadState: async () => ({ fraction: null, preparingGpu: false }) }))
vi.mock('@/services/chatgptConsumi', () => ({ talosConsumiChatgpt: () => ({ registra: () => undefined }) }))
vi.mock('@/components/chat/TalosMobileChatgptPastiglia.vue', async () => {
    const { h } = await import('vue')
    return { __esModule: true, default: { render: () => h('span') } }
})
vi.mock('@/stores/chatController', async () => {
    const { ref, reactive } = await import('vue')
    const chat = {
        profiles: ref([]), discoveryProblems: ref([]), refreshingModels: ref(false),
        endpoints: reactive<Record<string, string | null>>({}), selectedModelId: ref<string | null>(null), effort: ref('medium'),
        refreshConfiguredProviders: async () => undefined,
    }
    return { useChatController: () => chat }
})
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => ponteFinto() }))
vi.mock('@/lib/remoto/pluginRemoto', () => ({ pluginRemoto: () => ({}) }))
vi.mock('@/lib/remoto/sessioneRemota', () => ({ apriPonteRemoto: async () => ({ ponte: ponteFinto(), chiudi: async () => undefined }) }))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({
        state: {
            chat_layout: { message_style: 'sections', bubble_scale: 'large' },
            shell: { debug_diagnostics: false, streaming_animation: 'fade', composer_shape: 'calm', composer_plus: 'dropdown', codice_model: null, codice_effort: null },
            voice: { dictation_language: 'auto' },
        },
        setShell: async () => undefined,
    }),
}))
vi.mock('@/composables/useTalosMobileDictation', async () => {
    const { ref } = await import('vue')
    return { useTalosMobileDictation: () => ({ visible: ref(true), status: ref('idle'), level: ref(0), error: ref(''), errorCode: ref(null), toggle: vi.fn(), cancel: vi.fn(), finisci: vi.fn(), dimenticaErrore: vi.fn() }) }
})

import CodiceR4Screen from '@/screens/CodiceR4Screen.vue'

async function asciuga() { for (let i = 0; i < 5; i++) { await flushPromises(); await vi.dynamicImportSettled() } }

const ALTEZZA_MESSAGGIO = 120
const ALTEZZA_VISTA = 800

/** jsdom has no layout: every rendered message is 120 px, the viewport 800. Every scroll write and every smooth scroll is recorded. */
function geometria(el: HTMLElement) {
    let top = 0
    const scritture: number[] = []
    const lisci: string[] = []
    const altezza = () => el.querySelectorAll('article').length * ALTEZZA_MESSAGGIO
    const massimo = () => Math.max(0, altezza() - ALTEZZA_VISTA)
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: altezza })
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => ALTEZZA_VISTA })
    Object.defineProperty(el, 'scrollTop', {
        configurable: true,
        get: () => top,
        // like a browser, a written scrollTop sends its `scroll` event after the write
        set: (v: number) => { top = Math.min(massimo(), Math.max(0, v)); scritture.push(top); queueMicrotask(() => el.dispatchEvent(new Event('scroll'))) },
    })
    el.scrollTo = ((opzioni: ScrollToOptions | number, y?: number) => {
        const o = typeof opzioni === 'number' ? { top: y ?? 0 } : opzioni
        if (o.behavior === 'smooth') lisci.push('scrollTo')
        if (typeof o.top === 'number') { top = Math.min(massimo(), Math.max(0, o.top)); scritture.push(top); queueMicrotask(() => el.dispatchEvent(new Event('scroll'))) }
    }) as typeof el.scrollTo
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element, o?: boolean | ScrollIntoViewOptions) {
        if (typeof o === 'object' && o.behavior === 'smooth') lisci.push('scrollIntoView')
    })
    return {
        scritture, lisci, altezza, massimo, scrollIntoView,
        get top() { return top },
        /** The person's finger: a scroll the app did not write, then the `scroll` event the browser would send. */
        dito(v: number) { top = Math.min(massimo(), Math.max(0, v)); el.dispatchEvent(new Event('scroll')) },
    }
}

/** The relay cuts the stream wherever it happens: fixed-size chunks, each one a separate `r4Pezzo`, with Vue settling in between. */
async function consegnaAPezzi(testo: string, grandezza: number, dopoOgniPezzo: () => void = () => undefined) {
    const id = stato.flussi.at(-1)!.id
    for (let da = 0; da < testo.length; da += grandezza) {
        for (const a of stato.ascoltatori.r4Pezzo ?? []) a({ id, testo: testo.slice(da, da + grandezza) })
        await asciuga()
        dopoOgniPezzo()
    }
}

/** The real remote: ONE event per `r4Pezzo` (`ponteRemotoR4.ts:148`). */
async function perEvento(eventi: string[]) {
    const id = stato.flussi.at(-1)!.id
    for (const b of eventi) {
        for (const a of stato.ascoltatori.r4Pezzo ?? []) a({ id, testo: `${b}\n\n` })
        await flushPromises()
    }
    await asciuga()
}

async function schermata() {
    const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
    await asciuga()
    const el = w.get('[data-testid="talos-codice-r4-scorrimento"]').element as HTMLElement
    return { w, el, g: geometria(el) }
}

afterEach(() => {
    document.body.innerHTML = ''
    stato.flussi = []
    stato.ascoltatori = {}
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

/** The system setting: `talosPrefersReducedMotion` reads `matchMedia('(prefers-reduced-motion: reduce)')`. */
function movimentoRidotto(ridotto: boolean) {
    vi.stubGlobal('matchMedia', (media: string) => ({
        matches: ridotto, media, onchange: null,
        addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined,
        dispatchEvent: () => false,
    }))
}

import { useRoute } from 'vue-router'
const SESSIONE_B = '44444444-4444-4444-8444-444444444444'
const cambiaSessione = async (id: string) => { (useRoute().params as Record<string, string>).id = id; await asciuga() }
const articoli = () => document.querySelectorAll('article').length
const attesa = (ms: number) => new Promise((fatto) => setTimeout(fatto, ms))

/** Like a browser: scrollTop is clamped to the content, and a write that does not change it sends no `scroll` event. */
function geometriaVera(el: HTMLElement) {
    let top = 0
    const altezza = () => el.querySelectorAll('article').length * ALTEZZA_MESSAGGIO
    const massimo = () => Math.max(0, altezza() - ALTEZZA_VISTA)
    const vero = () => Math.min(massimo(), top)
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: altezza })
    Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => ALTEZZA_VISTA })
    Object.defineProperty(el, 'scrollTop', {
        configurable: true, get: vero,
        set: (v: number) => { const prima = vero(); top = Math.min(massimo(), Math.max(0, v)); if (vero() !== prima) queueMicrotask(() => el.dispatchEvent(new Event('scroll'))) },
    })
    el.scrollTo = ((o: ScrollToOptions) => { if (typeof o.top === 'number') el.scrollTop = o.top }) as typeof el.scrollTo
    return { massimo, get top() { return vero() }, dito(v: number) { top = Math.min(massimo(), Math.max(0, v)); el.dispatchEvent(new Event('scroll')) } }
}

describe('reviewer 06/11 — the cure under a slow link, a session switch and the resize observer', () => {
    afterEach(() => { (useRoute().params as Record<string, string>).id = SESSIONE })

    it('REV-01 slow first byte (> 4 s before the first chunk): the history must not stream by on screen', async () => {
        movimentoRidotto(false)
        const { w, g } = await schermata()
        await attesa(4300)
        await asciuga()
        // still connecting: an honest loading state, never the empty-draft hint of a new chat on an existing session
        expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(true)
        expect(w.find('[data-testid="talos-codice-r4-vuoto"]').exists()).toBe(false)
        const durante: number[] = []
        const testo = storia(200)
        await consegnaAPezzi(testo.slice(0, testo.lastIndexOf(FINE)), 64 * 1024, () => { durante.push(articoli()) })
        await consegnaAPezzi(testo.slice(testo.lastIndexOf(FINE)), 1 << 20)
        console.info(`[REV-01] articoliDurante=${durante.join(',')} fine=${articoli()} scritture=${g.scritture.length} lisci=${g.lisci.length}`)
        expect(durante.every((n) => n === 0)).toBe(true)
        expect(g.lisci).toEqual([])
        expect(articoli()).toBeLessThanOrEqual(40)
        w.unmount()
    }, 60_000)

    it('REV-02 slow link (a > 4 s gap mid-history): the rest of the history must not stream by smoothly', async () => {
        movimentoRidotto(false)
        const { w, g } = await schermata()
        await consegnaAPezzi(`${giri(0, 100).join('\n\n')}\n\n`, 64 * 1024)
        await attesa(4300)
        await asciuga()
        const svelati = articoli()
        const durante: number[] = []
        await consegnaAPezzi(`${[...giri(100, 200)].join('\n\n')}\n\n`, 64 * 1024, () => { durante.push(articoli()) })
        await consegnaAPezzi(`${FINE}\n\n`, 1 << 20)
        console.info(`[REV-02] svelati=${svelati} articoliDopo=${durante.join(',')} fine=${articoli()} scritture=${g.scritture.length} lisci=${g.lisci.length}`)
        expect(svelati).toBe(40)
        // the window follows the tail: 40, plus the bubble of a turn a chunk cut in half
        expect(durante.every((n) => n === 40 || n === 41)).toBe(true)
        expect(g.lisci).toEqual([])
        expect(articoli()).toBeLessThanOrEqual(40)
        expect(g.top).toBe(g.massimo())
        // only a message born AFTER the marker is live: it alone scrolls smoothly
        await consegnaAPezzi(dalVivo(200, 201), 1 << 20)
        expect(g.lisci.length).toBeGreaterThan(0)
        expect(articoli()).toBe(42)
        w.unmount()
    }, 60_000)

    it('REV-03 (M10) two sessions in a row: scrolled up in A, a short B opens with no back-to-bottom pill', async () => {
        const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
        await asciuga()
        const el = w.get('[data-testid="talos-codice-r4-scorrimento"]').element as HTMLElement
        const g = geometriaVera(el)
        await consegnaAPezzi(storia(200), 64 * 1024)
        expect(g.top).toBe(g.massimo())
        g.dito(2000)
        await asciuga()
        expect(w.find('[data-testid="talos-codice-r4-in-fondo"]').exists()).toBe(true)
        await cambiaSessione(SESSIONE_B)
        expect(stato.flussi.at(-1)?.percorso).toBe(`/api/v1/sessions/${SESSIONE_B}/events`)
        // the relay cuts wherever: here the marker arrives in its own chunk, after B's messages
        await consegnaAPezzi(`${giri(0, 2).join('\n\n')}\n\n`, 1 << 20)
        await consegnaAPezzi(`${FINE}\n\n`, 1 << 20)
        expect(articoli()).toBe(4)
        expect(w.find('[data-testid="talos-codice-r4-in-fondo"]').exists()).toBe(false)
        w.unmount()
    }, 60_000)

    it('REV-04 switch A→B during A replay, B shorter, then B empty, then back to A: no leak, each lands at the bottom', async () => {
        const { w, g } = await schermata()
        await consegnaAPezzi(`${giri(0, 100).join('\n\n')}\n\n`, 64 * 1024)
        await cambiaSessione(SESSIONE_B)
        await consegnaAPezzi(storia(10), 64 * 1024)
        expect(articoli()).toBe(20)
        expect(w.find('[data-testid="talos-older-messages"]').exists()).toBe(false)
        expect(g.top).toBe(g.massimo())
        await cambiaSessione('55555555-5555-4555-8555-555555555555')
        await consegnaAPezzi(`${FINE}\n\n`, 1 << 20)
        expect(articoli()).toBe(0)
        expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(false)
        await cambiaSessione(SESSIONE)
        expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(true)
        await consegnaAPezzi(storia(200), 64 * 1024)
        expect(articoli()).toBe(40)
        expect(g.top).toBe(g.massimo())
        w.unmount()
    }, 60_000)

    it('REV-05 after the reveal the resize observer watches the LIST, not the detached loading placeholder', async () => {
        const osservati: Element[] = []
        vi.stubGlobal('ResizeObserver', class { constructor(_cb: unknown) {} observe(t: Element) { osservati.push(t) } disconnect() { osservati.length = 0 } unobserve() {} })
        const { w, el } = await schermata()
        await consegnaAPezzi(storia(200), 64 * 1024)
        const primo = el.firstElementChild
        console.info(`[REV-05] osservati=${osservati.map((o) => (o as HTMLElement).dataset?.testid ?? o.tagName).join(',')} primoConnesso=${primo?.isConnected} primoOsservato=${osservati.includes(primo!)}`)
        expect(osservati).toContain(primo)
        w.unmount()
    }, 60_000)

    it('REV-06 three failed connects (0.5 + 1 + 2 s, `useConversazioneR4.ts:105`) before the first event: loading, then the history at once', async () => {
        movimentoRidotto(false)
        const { w, g } = await schermata()
        for (const pausa of [600, 1100, 2100]) {
            const id = stato.flussi.at(-1)!.id
            for (const a of stato.ascoltatori.r4Errore ?? []) a({ id, motivo: 'DISCONNECTED' })
            await attesa(pausa)
            await asciuga()
        }
        expect(stato.flussi).toHaveLength(4)
        await attesa(500)
        await asciuga()
        // 4.3 s since the opening and not one event yet: still the loading state
        expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(true)
        expect(w.find('[data-testid="talos-codice-r4-vuoto"]').exists()).toBe(false)
        const durante: number[] = []
        await consegnaAPezzi(storia(200), 64 * 1024, () => { durante.push(articoli()) })
        expect(durante.slice(0, -1).every((n) => n === 0)).toBe(true)
        expect(articoli()).toBe(40)
        expect(g.lisci).toEqual([])
        expect(g.top).toBe(g.massimo())
        w.unmount()
    }, 60_000)

    it('REV-07 (D2, X8) an error reveals at once: NOT_FOUND does not wait for 4 s of quiet', async () => {
        const { w } = await schermata()
        await consegnaAPezzi(`${giri(0, 30).join('\n\n')}\n\n`, 64 * 1024)
        expect(articoli()).toBe(0)
        const id = stato.flussi.at(-1)!.id
        for (const a of stato.ascoltatori.r4Errore ?? []) a({ id, motivo: 'HTTP 404' })
        await asciuga()
        expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(false)
        expect(w.get('[data-testid="talos-codice-r4-errore"]').attributes('data-codice')).toBe('NOT_FOUND')
        expect(articoli()).toBe(40)
        w.unmount()
        // and before any event: the error is said, nothing stays hidden
        const altra = await schermata()
        const id2 = stato.flussi.at(-1)!.id
        for (const a of stato.ascoltatori.r4Errore ?? []) a({ id: id2, motivo: 'HTTP 404' })
        await asciuga()
        expect(altra.w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(false)
        expect(altra.w.get('[data-testid="talos-codice-r4-errore"]').attributes('data-codice')).toBe('NOT_FOUND')
        altra.w.unmount()
    }, 60_000)

    it('REV-08 (X5) a history delivered over 6 s, ONE event per r4Pezzo like the remote, never 4 s quiet: hidden until the marker', async () => {
        movimentoRidotto(false)
        const { w, g } = await schermata()
        const durante: number[] = []
        for (let k = 0; k < 5; k += 1) {
            await perEvento(giri(k * 10, k * 10 + 10))
            durante.push(articoli())
            await attesa(1200)
        }
        await perEvento([FINE])
        expect(durante).toEqual([0, 0, 0, 0, 0])
        expect(articoli()).toBe(40)
        expect(g.lisci).toEqual([])
        expect(g.top).toBe(g.massimo())
        w.unmount()
    }, 60_000)

    it('REV-09 a stream never 4 s quiet that never says the end: shown at the 30 s cap, the last 40 following the tail, never smooth', async () => {
        movimentoRidotto(false)
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        try {
            const { w, g } = await schermata()
            const durante: number[] = []
            for (let k = 0; k < 16; k += 1) {
                await consegnaAPezzi(`${giri(k * 10, k * 10 + 10).join('\n\n')}\n\n`, 1 << 20)
                durante.push(articoli())
                await vi.advanceTimersByTimeAsync(2000)
                await asciuga()
            }
            console.info(`[REV-09] durante=${durante.join(',')} fine=${articoli()} lisci=${g.lisci.length}`)
            expect(durante.slice(0, 15).every((n) => n === 0)).toBe(true)
            expect(durante[15]).toBe(40)
            expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(false)
            expect(g.lisci).toEqual([])
            expect(g.top).toBe(g.massimo())
            await consegnaAPezzi(`${FINE}\n\n`, 1 << 20)
            expect(articoli()).toBe(40)
            expect(g.lisci).toEqual([])
            await consegnaAPezzi(dalVivo(160, 161), 1 << 20)
            expect(g.lisci.length).toBeGreaterThan(0)
            w.unmount()
        } finally {
            vi.useRealTimers()
        }
    }, 60_000)

    it('REV-10 after a safety reveal, who scrolls up keeps what they read: the rest of the history only appends below', async () => {
        const { w, g } = await schermata()
        await consegnaAPezzi(`${giri(0, 100).join('\n\n')}\n\n`, 64 * 1024)
        await attesa(4300)
        await asciuga()
        expect(articoli()).toBe(40)
        g.dito(2000)
        await asciuga()
        const primo = document.querySelector('article')!
        await consegnaAPezzi(`${giri(100, 120).join('\n\n')}\n\n`, 64 * 1024)
        expect(primo.isConnected).toBe(true)
        expect(articoli()).toBe(80)
        expect(g.top).toBe(2000)
        await consegnaAPezzi(`${FINE}\n\n`, 1 << 20)
        expect(primo.isConnected).toBe(true)
        expect(g.top).toBe(2000)
        w.unmount()
    }, 60_000)

    it('REV-11 the 30 s cap with not one event (the PC never answers): still the loading state, never the empty-draft hint', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        try {
            const { w } = await schermata()
            await vi.advanceTimersByTimeAsync(31_000)
            await asciuga()
            expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(true)
            expect(w.find('[data-testid="talos-codice-r4-vuoto"]').exists()).toBe(false)
            // the history, when it finally comes, still lands at once on its last 40
            await consegnaAPezzi(storia(100), 64 * 1024)
            expect(articoli()).toBe(40)
            w.unmount()
        } finally {
            vi.useRealTimers()
        }
    }, 60_000)

    it('REV-12 the 30 s cap belongs to ONE opening: A left after 20 s does not reveal B 10 s into its history', async () => {
        movimentoRidotto(false)
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        try {
            const { w, g } = await schermata()
            await vi.advanceTimersByTimeAsync(20_000)
            await asciuga()
            await cambiaSessione(SESSIONE_B)
            const durante: number[] = []
            for (let k = 0; k < 8; k += 1) {
                await consegnaAPezzi(`${giri(k * 10, k * 10 + 10).join('\n\n')}\n\n`, 1 << 20)
                durante.push(articoli())
                await vi.advanceTimersByTimeAsync(2000)
                await asciuga()
            }
            // 36 s since A opened, 16 s since B did: B is still its own replay, hidden
            expect(durante).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
            expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(true)
            await consegnaAPezzi(`${FINE}\n\n`, 1 << 20)
            expect(articoli()).toBe(40)
            expect(g.lisci).toEqual([])
            w.unmount()
        } finally {
            vi.useRealTimers()
        }
    }, 60_000)
})
