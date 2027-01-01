// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Pad 09/12/2026, line 0.1.53 (photos foto-0153-linea/05, 08, 21). The Code the Pad opens is this bundle: `HarnessSessionScreen.vue`
 * mounts `public/harness-ui/app.js` and talks to the phone's own server on port 4174 (the APK on the Pad carried no r4, so
 * `apriCodiceSulTabletR4` fell back to the classic Code). Seen there, with the app in English:
 *  - the «Agents, hook e diagnostica» sheet with «Impostazioni Codice» and «NON ANCORA IMPLEMENTATO»;
 *  - the «Session tree» sheet with «SESSIONE», «DELEGHE · SOTTO-AGENTI ISOLATI» and «1 giro · live» on a stopped session;
 *  - a finished session whose stop control still read «Run stopped».
 * These tests mount that bundle as the Pad does and read what a person (and a screen reader) gets.
 */

function asset(name: string): string {
    return readFileSync(resolve(process.cwd(), 'public', 'harness-ui', name), 'utf8')
}

type Runtime = {
    handleRealEvent(evento: Record<string, unknown>, generation: number): void
    realSessionState: { generation: number }
    openSheet(type: string): void
}

class FakeEventSource {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSED = 2
    readyState = 0
    url: string
    onmessage: ((evento: MessageEvent) => void) | null = null
    onerror: ((evento: Event) => void) | null = null
    onopen: ((evento: Event) => void) | null = null
    constructor(url: string) { this.url = url }
    addEventListener(): void {}
    removeEventListener(): void {}
    close(): void { this.readyState = 2 }
}

function monta(lingua: 'it' | 'en'): void {
    const parsed = new DOMParser().parseFromString(asset('index.html'), 'text/html')
    parsed.querySelectorAll('script').forEach((script) => script.remove())
    document.body.replaceChildren(...Array.from(parsed.body.childNodes))
    document.querySelectorAll<HTMLDialogElement>('dialog').forEach((dialog) => {
        dialog.show ??= () => { dialog.setAttribute('open', '') }
        dialog.close ??= () => { dialog.removeAttribute('open') }
    })
    ;(window as unknown as { __talosHarnessRoot?: ParentNode }).__talosHarnessRoot = document
    ;(window as unknown as { __talosHarnessHost?: HTMLElement }).__talosHarnessHost = document.documentElement
    ;(window as unknown as { __talosHarnessLocale?: string }).__talosHarnessLocale = lingua
    window.eval(asset('app.js'))
}

function rt(): Runtime {
    const r = (window as unknown as { __talosHarnessUiRuntime?: Runtime }).__talosHarnessUiRuntime
    if (!r) throw new Error('runtime not mounted')
    return r
}

/** Every text and every accessible name under `radice`, whitespace folded. */
function scritte(radice: ParentNode): string[] {
    const trovate: string[] = []
    const scorri = document.createTreeWalker(radice as Node, NodeFilter.SHOW_TEXT)
    let nodo: Node | null
    while ((nodo = scorri.nextNode())) {
        const testo = (nodo.textContent ?? '').trim().replace(/\s+/g, ' ')
        if (testo && !(nodo.parentElement?.closest('script, style, svg'))) trovate.push(testo)
    }
    ;(radice as Element).querySelectorAll?.('[aria-label], [title], [placeholder]').forEach((el) => {
        for (const nome of ['aria-label', 'title', 'placeholder']) {
            const valore = el.getAttribute(nome)
            if (valore) trovate.push(valore.trim())
        }
    })
    return trovate
}

async function apri(tipo: string): Promise<{ titolo: string, testi: string[] }> {
    rt().openSheet(tipo)
    const pannello = document.querySelector('#sheetDialog') as HTMLElement
    /* the sheet fills itself after its reads: wait until it has a title and its text stays the same for six looks in a row (30 ms), at most 4 s */
    let prima = '', uguali = 0
    for (const fine = Date.now() + 4_000; Date.now() < fine && uguali < 6;) {
        await new Promise((ok) => setTimeout(ok, 5))
        const adesso = document.querySelector('#sheetTitle')?.textContent ? pannello.textContent ?? '' : ''
        uguali = adesso && adesso === prima ? uguali + 1 : 0
        prima = adesso
    }
    return { titolo: document.querySelector('#sheetTitle')?.textContent ?? '', testi: scritte(pannello) }
}

/** The Italian words the Pad showed inside the English Code (photos 05 and 08). */
const ITALIANO_VISTO = /hook e diagnostica|Impostazioni Codice|Non ancora implementato|non implementato|Aspetto, interazione|git e browser|Verifica…|^Sessione$|Deleghe|sotto-agenti|\bgir[oi]\b|contesto ignoto|da rivedere/i

describe('Code on the Pad, line 0.1.53: English means English, a stopped session is not live', () => {
    beforeEach(() => {
        document.body.className = ''
        vi.stubGlobal('EventSource', FakeEventSource)
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, data: { items: [], voci: [] } }), { status: 200 })))
    })
    afterEach(async () => {
        ;(window as unknown as { __talosHarnessDestroy?: () => void }).__talosHarnessDestroy?.()
        // app.js scrolls a new row into view 40 ms later: let that timer run before jsdom is torn down
        await new Promise((ok) => setTimeout(ok, 60))
        document.body.replaceChildren()
        delete (window as unknown as { __talosHarnessLocale?: string }).__talosHarnessLocale
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    it('PAD-MIN-01 in English the control sheet has no Italian: title, Code settings, not-implemented label and names', async () => {
        monta('en')
        const { titolo, testi } = await apri('control')
        expect(titolo).toBe('Agents, hooks and diagnostics')
        expect(testi).toContain('Code settings')
        expect(testi).toContain('Not implemented yet')
        expect(testi).toContain('Agents, not implemented')
        expect(testi.filter((testo) => ITALIANO_VISTO.test(testo))).toEqual([])
    })

    it('PAD-MIN-02 in English the session tree has no Italian: section labels and the turn count', async () => {
        monta('en')
        const generazione = rt().realSessionState.generation
        rt().handleRealEvent({ type: 'StateDelta', delta: [{ op: 'replace', path: '/usage', value: { prompt_tokens: 2000, completion_tokens: 500, giri: 1 } }] }, generazione)
        const { testi } = await apri('sessionTree')
        expect(testi).toContain('Session')
        expect(testi).toContain('Delegations · isolated sub-agents')
        expect(testi.join(' / ')).toContain('Main · 2.5k token · 1 turn')
        expect(testi.filter((testo) => ITALIANO_VISTO.test(testo))).toEqual([])
    })

    it('PAD-MIN-03 in Italian the same sheets stay Italian', async () => {
        monta('it')
        const controllo = await apri('control')
        expect(controllo.titolo).toBe('Agenti, hook e diagnostica')
        expect(controllo.testi).toEqual(expect.arrayContaining(['Impostazioni del Codice', 'Non ancora implementato', 'Agenti, non implementato']))
        const generazione = rt().realSessionState.generation
        rt().handleRealEvent({ type: 'StateDelta', delta: [{ op: 'replace', path: '/usage', value: { prompt_tokens: 2000, completion_tokens: 500, giri: 2 } }] }, generazione)
        const albero = await apri('sessionTree')
        expect(albero.testi).toEqual(expect.arrayContaining(['Sessione', 'Deleghe · sotto-agenti isolati']))
        expect(albero.testi.join(' / ')).toContain('2 giri')
    })

    it('PAD-MIN-04 the session tree says «live» only while a turn runs, never on a stopped session', async () => {
        monta('en')
        const generazione = rt().realSessionState.generation
        rt().handleRealEvent({ type: 'StateDelta', delta: [{ op: 'replace', path: '/usage', value: { prompt_tokens: 2000, completion_tokens: 500, giri: 1 } }] }, generazione)
        const ferma = await apri('sessionTree')
        expect(ferma.testi.join(' / ')).not.toMatch(/\blive\b/)
        rt().handleRealEvent({ type: 'RunStarted', threadId: 't', runId: 'r1', input: { consegna: 'Run echo ok' } }, generazione)
        rt().handleRealEvent({ type: 'StateDelta', delta: [{ op: 'replace', path: '/usage', value: { prompt_tokens: 2000, completion_tokens: 500, giri: 1 } }] }, generazione)
        expect(document.querySelector('[data-usage-summary]')?.textContent).toMatch(/· live$/)
        rt().handleRealEvent({ type: 'RunFinished', threadId: 't', runId: 'r1' }, generazione)
        expect(document.querySelector('[data-usage-summary]')?.textContent).not.toMatch(/\blive\b/)
    })

    it('PAD-MIN-05 a finished session never reads «Run stopped»: the stop control keeps its action name and is off', () => {
        monta('en')
        const generazione = rt().realSessionState.generation
        rt().handleRealEvent({ type: 'RunStarted', threadId: 't', runId: 'r1', input: { consegna: 'Run echo ok' } }, generazione)
        rt().handleRealEvent({ type: 'RunFinished', threadId: 't', runId: 'r1' }, generazione)
        const stop = document.querySelector<HTMLButtonElement>('.stop-run')!
        expect(stop.disabled).toBe(true)
        expect(scritte(document.body)).not.toContain('Run stopped')
        expect(stop.getAttribute('aria-label')).toBe('Stop the run')
    })
})
