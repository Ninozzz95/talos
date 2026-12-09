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
            fuori.push(b.replace(/^id: \d+$/mu, `id: ${g * GIRO.length + i + 1}`).replace(UUID, (u) => `${u.slice(0, 30)}${suffisso}`))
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

describe('opening a long remote session lands on the last message at once (owner 05/11/2026)', () => {
    it('APL-01 a 1000-turn replay: no message shown and no scroll while the history arrives, then ONE instant jump to the bottom, and a bounded render', async () => {
        // motion ON: jsdom has no matchMedia, which reads as «reduced» and would hide a smooth scroll at open
        movimentoRidotto(false)
        const { w, g } = await schermata()
        expect(stato.flussi.at(-1)?.percorso).toBe(`/api/v1/sessions/${SESSIONE}/events`)
        const testo = storia(1000)
        const prima = testo.slice(0, testo.lastIndexOf(FINE))
        const mostratiDuranteLaStoria: number[] = []
        const inizio = performance.now()
        await consegnaAPezzi(prima, 64 * 1024, () => { mostratiDuranteLaStoria.push(document.querySelectorAll('article').length) })
        const scrittureDuranteLaStoria = g.scritture.length
        for (const a of stato.ascoltatori.r4Pezzo ?? []) a({ id: stato.flussi.at(-1)!.id, testo: testo.slice(prima.length) })
        await asciuga()
        const ms = Math.round(performance.now() - inizio)
        const mostrati = document.querySelectorAll('article').length
        console.info(`[APL-01] pezzi=${mostratiDuranteLaStoria.length} articoliDuranteLaStoria=${mostratiDuranteLaStoria.join(',')} scrittureDuranteLaStoria=${scrittureDuranteLaStoria} scrittureTotali=${g.scritture.length} lisci=${g.lisci.length} articoliAllaFine=${mostrati} ms=${ms}`)
        // while the history is still arriving nothing scrolls by: no partial history on screen, no scroll at all
        expect(mostratiDuranteLaStoria.every((n) => n === 0)).toBe(true)
        expect(scrittureDuranteLaStoria).toBe(0)
        // then one jump, instant, to the very bottom
        expect(g.lisci).toEqual([])
        expect(g.scritture).toEqual([g.massimo()])
        expect(g.top).toBe(g.massimo())
        // and the render is bounded: the last page only, the older ones on the way up
        expect(mostrati).toBeGreaterThan(0)
        expect(mostrati).toBeLessThanOrEqual(40)
        expect(w.find('[data-testid="talos-older-messages"]').exists()).toBe(true)
        w.unmount()
    }, 120_000)

    it('APL-02 going up loads the page before ABOVE, and what is on screen does not move (distance from the bottom kept)', async () => {
        const { w, g } = await apriLaSessione(200)
        const primoDiPrima = document.querySelector('article')!
        g.dito(1200)
        await asciuga()
        expect(document.querySelectorAll('article').length).toBe(40)
        g.dito(100)
        const dalFondo = g.altezza() - g.top
        await asciuga()
        expect(document.querySelectorAll('article').length).toBe(80)
        expect(g.altezza() - g.top).toBe(dalFondo)
        expect(primoDiPrima.isConnected).toBe(true)
        expect(g.lisci).toEqual([])
        expect(w.find('[data-testid="talos-older-messages"]').exists()).toBe(true)
        w.unmount()
    }, 60_000)

    it('APL-03 a new message while at the bottom follows SMOOTHLY', async () => {
        movimentoRidotto(false)
        const { w, g } = await apriLaSessione(200)
        await consegnaAPezzi(dalVivo(200, 201), 1 << 20)
        expect(document.querySelectorAll('article').length).toBe(42)
        expect(g.lisci).toContain('scrollTo')
        expect(g.top).toBe(g.massimo())
        w.unmount()
    }, 60_000)

    it('APL-04 a new message while scrolled up does NOT pull the person down', async () => {
        movimentoRidotto(false)
        const { w, g } = await apriLaSessione(200)
        g.dito(2000)
        await asciuga()
        const scritture = g.scritture.length
        await consegnaAPezzi(dalVivo(200, 201), 1 << 20)
        expect(document.querySelectorAll('article').length).toBe(42)
        expect(g.lisci).toEqual([])
        expect(g.scritture.length).toBe(scritture)
        expect(g.top).toBe(2000)
        expect(w.find('[data-testid="talos-codice-r4-in-fondo"]').exists()).toBe(true)
        w.unmount()
    }, 60_000)

    it('APL-05 with reduced motion a new message at the bottom follows INSTANTLY', async () => {
        movimentoRidotto(true)
        const { w, g } = await apriLaSessione(200)
        await consegnaAPezzi(dalVivo(200, 201), 1 << 20)
        expect(g.lisci).toEqual([])
        expect(g.scritture.at(-1)).toBe(g.massimo())
        expect(g.top).toBe(g.massimo())
        w.unmount()
    }, 60_000)

    it('APL-06 an r4 that never says the replay is over does not leave the session hidden: after 4 s of quiet it shows, at the bottom', async () => {
        const { w, g } = await schermata()
        await consegnaAPezzi(`${giri(0, 50).join('\n\n')}\n\n`, 64 * 1024)
        expect(document.querySelectorAll('article').length).toBe(0)
        expect(w.find('[data-testid="talos-codice-r4-storia-in-arrivo"]').exists()).toBe(true)
        await new Promise((fatto) => setTimeout(fatto, 4300))
        await asciuga()
        expect(document.querySelectorAll('article').length).toBe(40)
        expect(g.scritture).toEqual([g.massimo()])
        w.unmount()
    }, 60_000)
})

/** The system setting: `talosPrefersReducedMotion` reads `matchMedia('(prefers-reduced-motion: reduce)')`. */
function movimentoRidotto(ridotto: boolean) {
    vi.stubGlobal('matchMedia', (media: string) => ({
        matches: ridotto, media, onchange: null,
        addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined,
        dispatchEvent: () => false,
    }))
}

/** A reopened session of N turns, history in relay-sized chunks, then the marker; the person lands at the bottom. */
async function apriLaSessione(n: number) {
    const s = await schermata()
    await consegnaAPezzi(storia(n), 64 * 1024)
    expect(s.g.top).toBe(s.g.massimo())
    expect(s.g.lisci).toEqual([])
    return s
}
