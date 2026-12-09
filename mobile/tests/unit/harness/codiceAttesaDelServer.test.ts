// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * ⛔ Q4 of the phone 0.1.53, measured on the Pad (09/12/2026, foto-0153-coda 11, 16, 18-19): after a force-close the Code server of
 * this device (port 4174) opens its port 3.71 s after it starts and answers 200 at 3.8 s, because it restores every session from
 * disk before it listens (`talos-harness-ui/harness-ui/server.mjs`). The page mounts at once (HarnessSessionScreen.vue does not
 * wait for the server to reopen an existing session) and gave up after 3 tries, about 3 s: «No history found» and «Demo UI · not
 * connected», with the history there at 5 s. The page now waits for the server, with «Fetching the history…» on screen.
 * The real page (`public/harness-ui/app.js`, `styles.css`), a fake clock, and a server that is down until 3.8 s.
 */
function asset(nome: string): string {
    const sostituto = nome === 'app.js' ? process.env.TALOS_PROVA_APP_JS : undefined
    return readFileSync(sostituto ?? resolve(process.cwd(), 'public', 'harness-ui', nome), 'utf8')
}
class FakeEventSource {
    static instances: FakeEventSource[] = []
    readyState = 1
    onmessage: ((event: { data: string }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(readonly url: string) { FakeEventSource.instances.push(this) }
    close(): void { this.readyState = 2 }
}
type Runtime = { selectSession(sessione: { id: string, title: string }): boolean, realSessionState: { id: string | null } }
const finestra = window as unknown as Record<string, unknown>
const ID = '4d1136ce-0153-4e6e-944d-bd083bce2q4a'

function monta(): Runtime {
    const pagina = new DOMParser().parseFromString(asset('index.html'), 'text/html')
    pagina.querySelectorAll('script').forEach((script) => script.remove())
    document.body.replaceChildren(...Array.from(pagina.body.childNodes))
    const stile = document.createElement('style')
    stile.textContent = asset('styles.css')
    document.head.replaceChildren(stile)
    document.querySelectorAll<HTMLDialogElement>('dialog').forEach((dialogo) => {
        dialogo.show ??= () => { dialogo.setAttribute('open', '') }
        dialogo.close ??= () => { dialogo.removeAttribute('open') }
    })
    finestra.__talosHarnessRoot = document
    finestra.__talosHarnessHost = document.documentElement
    finestra.__talosHarnessLocale = 'en'
    window.eval(asset('app.js'))
    return finestra.__talosHarnessUiRuntime as Runtime
}

/** The 4174 server: refused until `prontoA` ms after the test starts (the Pad: 3800), then the session list with this session. */
function serverCheParte(prontoA: number) {
    const inizio = Date.now()
    const chiamate: number[] = []
    vi.spyOn(window, 'fetch').mockImplementation(async (input) => {
        const percorso = String(input).split('?')[0]
        chiamate.push(Date.now() - inizio)
        if (Date.now() - inizio < prontoA) throw new TypeError('Failed to fetch')
        const corpo = percorso === '/api/v1/sessions'
            ? { items: [{ sessionId: ID, taskId: 'libero:0', nome: 'Esegui il commando sleep 25 poi echo fine', forkDa: null, conclusa: false, interrotta: true, ultimoEsito: null, avviataAlle: '2026-12-09T00:43:00.000Z' }] }
            : { items: [] }
        return new Response(JSON.stringify({ ok: true, data: corpo }), { status: 200 })
    })
    return chiamate
}

const hero = () => document.querySelector('#conversation .conversation-hero .hero-subtitle')?.textContent ?? ''
const badgeVisibili = () => [...document.querySelectorAll<HTMLElement>('.demo-surface-badge')]
    .filter((badge) => !badge.hidden && getComputedStyle(badge).display !== 'none')

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    FakeEventSource.instances = []
    vi.stubGlobal('EventSource', FakeEventSource)
    document.documentElement.classList.add('talos-embedded')
})
afterEach(() => {
    ;(finestra.__talosHarnessDestroy as (() => void) | undefined)?.()
    for (const nome of ['__talosHarnessRoot', '__talosHarnessHost', '__talosHarnessLocale', '__talosHarnessUiRuntime']) delete finestra[nome]
    document.documentElement.classList.remove('talos-embedded')
    delete document.documentElement.dataset.codiceInAttesa
    document.body.replaceChildren()
    document.head.replaceChildren()
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

describe('Q4 0.1.53 — reopening a session while the Code server of this device is still starting', () => {
    it('ATTESA-01 a server that answers at 3.8 s (the Pad): the page keeps «Fetching the history…», then shows the session', async () => {
        const chiamate = serverCheParte(3800)
        const rt = monta()
        rt.selectSession({ id: ID, title: 'Esegui il commando sleep 25 poi echo fine' })

        await vi.advanceTimersByTimeAsync(3500)
        expect(hero(), 'still waiting at 3.5 s, never «No history found»').toBe('Fetching the history…')
        expect(rt.realSessionState.id).toBeNull()

        await vi.advanceTimersByTimeAsync(1000)
        expect(rt.realSessionState.id).toBe(ID)
        expect(FakeEventSource.instances.at(-1)?.url).toContain(`/api/v1/sessions/${ID}/events`)
        expect(chiamate.length).toBeGreaterThan(3)
    })

    it('ATTESA-02 while the page waits for the server, no «Demo UI · not connected» is visible', async () => {
        serverCheParte(3800)
        const rt = monta()
        expect(badgeVisibili().length, 'premise: the page draws its demo badges before it knows the server').toBeGreaterThan(0)
        rt.selectSession({ id: ID, title: 'Esegui il commando sleep 25 poi echo fine' })
        await vi.advanceTimersByTimeAsync(2000)

        expect(badgeVisibili().map((badge) => badge.closest<HTMLElement>('[data-demo-surface]')?.dataset.demoSurface)).toEqual([])
    })

    it('ATTESA-03 AL CONTRARIO a server that never answers: after the wait the page says so, and the badges come back', async () => {
        const chiamate = serverCheParte(Number.POSITIVE_INFINITY)
        const rt = monta()
        rt.selectSession({ id: ID, title: 'Esegui il commando sleep 25 poi echo fine' })

        await vi.advanceTimersByTimeAsync(10_000)
        expect(hero()).toBe('Fetching the history…')
        await vi.advanceTimersByTimeAsync(6_000)
        expect(hero()).toContain('No history found')
        expect(rt.realSessionState.id).toBeNull()
        expect(document.documentElement.dataset.codiceInAttesa).toBeUndefined()
        expect(badgeVisibili().length).toBeGreaterThan(0)
        expect(Math.max(...chiamate)).toBeLessThanOrEqual(15_000)
    })
})
