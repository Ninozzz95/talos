// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createTalosI18n } from '@/i18n'
import TalosMobileRiepilogoPassi from '@/components/chat/TalosMobileRiepilogoPassi.vue'
import { __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'
import { talosPassiDelCodice, type TalosVoceDelCodice } from '@/lib/chat/riepilogoDeiPassi'

/*
 * ⭐ Riga 300, prova dal vivo sul Pad (08/12/2026, foto `foto-riga-300-pad/22-26`): in Codice › Dove: Qui il tocco sulla riga dei
 * passi apriva ancora il vecchio riquadro centrale «7 AZIONI» di `app.js` (D2), l'uscita di `seq 1 100` partiva dall'inizio senza
 * «Mostra tutto» (D4), il riquadro saliva sotto la barra di stato (D5) e parlava italiano nell'app inglese (D6).
 * Qui il PERCORSO VERO di quella schermata: `public/harness-ui/app.js` con gli eventi del giro del Pad, il ponte che
 * `HarnessSessionScreen.vue` pianta prima di eseguirlo, e il foglio del riepilogo con quello che il ponte riceve.
 */
function asset(name: string): string {
    return readFileSync(resolve(process.cwd(), 'public', 'harness-ui', name), 'utf8')
}
class FakeEventSource {
    url: string
    readyState = 1
    onmessage: ((event: { data: string }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(url: string) { this.url = url }
    close(): void { this.readyState = 2 }
}
type Runtime = { handleRealEvent(evento: Record<string, unknown>, generation: number): void, realSessionState: { generation: number } }
type Ponte = { apri: ReturnType<typeof vi.fn>, aggiorna: ReturnType<typeof vi.fn> }
const finestra = window as unknown as Record<string, unknown>

function montaAppJs(locale: 'en' | 'it', ponte: Ponte | null) {
    const parsed = new DOMParser().parseFromString(asset('index.html'), 'text/html')
    parsed.querySelectorAll('script').forEach((script) => script.remove())
    document.body.replaceChildren(...Array.from(parsed.body.childNodes))
    document.querySelectorAll<HTMLDialogElement>('dialog').forEach((dialog) => {
        dialog.show ??= () => { dialog.setAttribute('open', '') }
        dialog.close ??= () => { dialog.removeAttribute('open') }
    })
    finestra.__talosHarnessRoot = document
    finestra.__talosHarnessHost = document.documentElement
    finestra.__talosHarnessLocale = locale
    if (ponte) finestra.__talosHarnessRiepilogoPassi = ponte
    window.eval(asset('app.js'))
    return finestra.__talosHarnessUiRuntime as Runtime
}

const SEQ = Array.from({ length: 100 }, (_, indice) => String(indice + 1)).join('\n')
const OTTO = Array.from({ length: 8 }, (_, indice) => `Riga ${indice + 1} di testo`).join('\n')
const OTTO_MODIFICATE = OTTO.replace('Riga 2 di testo', 'Riga 2 - modificata')

/** Il giro del Pad (foto 22): elenca, un comando che non esiste, `seq 1 100`, crea prova.txt con 8 righe, ne modifica una. */
function giroDelPad(rt: Runtime) {
    const g = rt.realSessionState.generation
    const ev = (evento: Record<string, unknown>) => rt.handleRealEvent(evento, g)
    const attrezzo = (id: string, nome: string, argomenti: object, esito: string, extra: Record<string, unknown> = {}) => {
        ev({ type: 'ToolCallStart', toolCallId: id, toolCallName: nome })
        ev({ type: 'ToolCallArgs', toolCallId: id, delta: JSON.stringify(argomenti) })
        if (extra.delta) ev({ type: 'StateDelta', delta: extra.delta })
        ev({ type: 'ToolCallResult', toolCallId: id, content: esito, ...(extra.isError !== undefined ? { isError: extra.isError } : {}) })
    }
    attrezzo('c1', 'elenca', {}, 'prova.txt\nREADME.md')
    attrezzo('c2', 'shell', { comando: 'comandoinesistente123' }, 'exit 127 [sandbox: shell-diretta-sul-telefono]\n/bin/sh: comandoinesistente123: inaccessible or not found', { isError: true })
    attrezzo('c3', 'shell', { comando: 'seq 1 100' }, `exit 0 [sandbox: shell-diretta-sul-telefono]\n${SEQ}`, { isError: false })
    attrezzo('c4', 'scrivi', { percorso: 'prova.txt', contenuto: OTTO }, 'written: prova.txt', { delta: [{ op: 'add', path: '/file/prova.txt', value: OTTO, previous: null }] })
    attrezzo('c5', 'leggi', { percorso: 'prova.txt' }, OTTO)
    attrezzo('c6', 'scrivi', { percorso: 'prova.txt', contenuto: OTTO_MODIFICATE }, 'written: prova.txt', { delta: [{ op: 'replace', path: '/file/prova.txt', value: OTTO_MODIFICATE, previous: OTTO }] })
}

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
beforeEach(() => { vi.stubGlobal('EventSource', FakeEventSource) })
afterEach(async () => {
    while (montate.length) montate.pop()!.unmount()
    ;(finestra.__talosHarnessDestroy as (() => void) | undefined)?.()
    // app.js scrolls a new row into view 40 ms later: let that timer run before jsdom is torn down
    await new Promise((ok) => setTimeout(ok, 60))
    for (const nome of ['__talosHarnessRoot', '__talosHarnessHost', '__talosHarnessLocale', '__talosHarnessRiepilogoPassi', '__talosHarnessUiRuntime']) delete finestra[nome]
    __resetTalosOverlayBackForTests()
    document.body.replaceChildren()
    vi.unstubAllGlobals()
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

/** Il tocco sulla riga dei passi del Codice; restituisce le voci che il ponte ha ricevuto. */
function toccaLaRiga(): { ponte: Ponte, voci: TalosVoceDelCodice[] } {
    const ponte: Ponte = { apri: vi.fn(), aggiorna: vi.fn() }
    const rt = montaAppJs('en', ponte)
    giroDelPad(rt)
    document.querySelector<HTMLButtonElement>('.tool-group-summary')!.click()
    return { ponte, voci: (ponte.apri.mock.calls[0]?.[0] ?? []) as TalosVoceDelCodice[] }
}

async function montaIlFoglio(voci: TalosVoceDelCodice[]) {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const w = mount(TalosMobileRiepilogoPassi, { props: { passi: talosPassiDelCodice(voci) }, attachTo: host })
    montate.push(w)
    await pronto()
    return w
}

describe('riga 300 sul percorso vero — Codice › Dove: Qui', () => {
    it('RPC-01 (D2) il tocco sulla riga dei passi apre il foglio del riepilogo dal ponte, non il vecchio riquadro «N azioni»', () => {
        const { ponte, voci } = toccaLaRiga()
        expect(ponte.apri).toHaveBeenCalledTimes(1)
        expect(document.querySelector('#sheetDialog')?.hasAttribute('open')).toBe(false)
        expect(document.querySelectorAll('.tool-group-sheet-row')).toHaveLength(0)
        expect(voci.map((voce) => voce.nome)).toEqual(['elenca', 'shell', 'shell', 'scrivi', 'leggi', 'scrivi'])
    })

    it('RPC-02 (D2) il foglio del Codice: filtri File/Comandi, +8 e +1 −1 con l’anteprima del diff, l’uscita rossa con ⚠', async () => {
        const { voci } = toccaLaRiga()
        await montaIlFoglio(voci)
        const filtri = [...document.querySelector('[data-testid="talos-riepilogo-passi"]')!.querySelectorAll('[role="tab"]')].map((el) => el.textContent!.trim())
        expect(filtri).toEqual(['All 6', 'Files 2', 'Commands 2', 'Failed 1'])
        const [, fallito, seq, creato, , modificato] = passiNelFoglio()
        expect(fallito!.querySelector('[data-testid="talos-riepilogo-uscita"]')!.textContent).toBe('exit 127')
        expect((fallito!.querySelector('[data-testid="talos-riepilogo-uscita"]') as HTMLElement).dataset.riuscita).toBe('false')
        expect(fallito!.querySelector('[data-testid="talos-riepilogo-avviso"]')).not.toBeNull()
        expect(seq!.querySelector('[data-testid="talos-riepilogo-uscita"]')!.textContent).toBe('exit 0')
        expect(creato!.querySelector('.talos-riepilogo-passo__titolo')!.textContent).toBe('Created a file')
        expect(creato!.querySelector('[data-testid="talos-riepilogo-aggiunte"]')!.textContent).toBe('+8')
        expect(creato!.querySelectorAll('[data-testid="talos-riepilogo-anteprima"] .talos-riepilogo-diff__riga')).toHaveLength(5)
        expect(modificato!.querySelector('.talos-riepilogo-passo__titolo')!.textContent).toBe('Changed a file')
        expect(modificato!.querySelector('[data-testid="talos-riepilogo-aggiunte"]')!.textContent).toBe('+1')
        expect(modificato!.querySelector('[data-testid="talos-riepilogo-tolte"]')!.textContent).toBe('−1')
        const anteprima = modificato!.querySelector('[data-testid="talos-riepilogo-anteprima"]')!.textContent!
        expect(anteprima).toContain('−2Riga 2 di testo')
        expect(anteprima).toContain('+2Riga 2 - modificata')
    })

    it('RPC-03 (D4) l’uscita lunga di un comando mostra le ULTIME 40 righe e «Show all»', async () => {
        const { voci } = toccaLaRiga()
        await montaIlFoglio(voci)
        await clic(passiNelFoglio()[2]!.querySelector('button'))
        const risposta = () => document.querySelector('[data-testid="talos-riepilogo-risposta"]')!.textContent!
        expect(risposta().split('\n')).toHaveLength(40)
        expect(risposta().startsWith('61\n')).toBe(true)
        expect(risposta().endsWith('100')).toBe(true)
        await clic(document.querySelector('[data-testid="talos-riepilogo-mostra-tutto"]'))
        expect(risposta().split('\n')).toHaveLength(100)
    })

    it('RPC-04 (D5) il foglio è quello condiviso dell’app, che resta sotto la barra di stato (85dvh dal basso)', async () => {
        const { voci } = toccaLaRiga()
        await montaIlFoglio(voci)
        const foglio = document.querySelector('[data-testid="talos-riepilogo-passi"]') as HTMLElement
        expect(foglio.className).toContain('max-h-[85dvh]')
        expect(foglio.style.height).toBe('85dvh')
    })

    it('RPC-05 (D6) nell’app inglese il riepilogo del Codice non ha parole italiane', async () => {
        const { voci } = toccaLaRiga()
        await montaIlFoglio(voci)
        const testo = document.querySelector('[data-testid="talos-riepilogo-passi"]')!.textContent!
        for (const parola of ['AZIONI', 'azioni', 'Esito', 'COMANDO', 'file del progetto', 'nel progetto']) expect(testo).not.toContain(parola)
        await clic(passiNelFoglio()[0]!.querySelector('button'))
        expect(document.querySelector('[data-testid="talos-riepilogo-dettaglio"]')!.textContent).not.toContain('file del progetto')
    })

    it('RPC-06 (D6) fuori dall’app (nessun ponte) il vecchio riquadro resta, ma con le parole della lingua dell’app', () => {
        const rt = montaAppJs('en', null)
        giroDelPad(rt)
        document.querySelector<HTMLButtonElement>('.tool-group-summary')!.click()
        expect(document.querySelector('#sheetEyebrow')!.textContent).toBe('6 actions')
        const riga = document.querySelectorAll<HTMLButtonElement>('.tool-group-sheet-row')[1]!
        riga.click()
        expect(riga.nextElementSibling!.textContent).toContain('Result:')
        expect(riga.nextElementSibling!.textContent).not.toContain('Esito')
        expect(document.querySelectorAll('.tool-group-sheet-target')[0]!.textContent).toBe('the project files')
    })

    it('RPC-07 (D4) oltre i 4000 caratteri della riga di app.js il riepilogo ha la CODA vera; mentre è aperto i passi nuovi arrivano con «aggiorna»', async () => {
        const ponte: Ponte = { apri: vi.fn(), aggiorna: vi.fn() }
        const rt = montaAppJs('en', ponte)
        const g = rt.realSessionState.generation
        const lunga = Array.from({ length: 3000 }, (_, indice) => String(indice + 1)).join('\n')
        rt.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'l1', toolCallName: 'shell' }, g)
        rt.handleRealEvent({ type: 'ToolCallArgs', toolCallId: 'l1', delta: JSON.stringify({ comando: 'seq 1 3000' }) }, g)
        rt.handleRealEvent({ type: 'ToolCallResult', toolCallId: 'l1', content: `exit 0 [sandbox: shell-diretta-sul-telefono]\n${lunga}`, isError: false }, g)
        document.querySelector<HTMLButtonElement>('.tool-group-summary')!.click()
        const voci = ponte.apri.mock.calls[0]![0] as TalosVoceDelCodice[]
        await montaIlFoglio(voci)
        await clic(passiNelFoglio()[0]!.querySelector('button'))
        const risposta = document.querySelector('[data-testid="talos-riepilogo-risposta"]')!.textContent!
        expect(risposta.split('\n')).toHaveLength(40)
        expect(risposta.endsWith('\n3000')).toBe(true)

        // un passo nuovo nello stesso gruppo, a foglio aperto: il ponte lo riceve
        expect(ponte.aggiorna).not.toHaveBeenCalled()
        rt.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'l2', toolCallName: 'leggi' }, g)
        const ultime = ponte.aggiorna.mock.calls.at(-1)?.[0] as TalosVoceDelCodice[] | undefined
        expect(ultime?.map((voce) => voce.nome)).toEqual(['shell', 'leggi'])
        expect(ultime?.[1]?.esito).toBeNull()
    })
    it('RPC-08 (D2) il passo porta il suo bersaglio di partenza, non il verdetto che la riga di app.js scrive al suo posto', () => {
        const ponte: Ponte = { apri: vi.fn(), aggiorna: vi.fn() }
        const rt = montaAppJs('en', ponte)
        const g = rt.realSessionState.generation
        rt.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'p1', toolCallName: 'prova' }, g)
        rt.handleRealEvent({ type: 'ToolCallArgs', toolCallId: 'p1', delta: '{}' }, g)
        rt.handleRealEvent({ type: 'ToolCallResult', toolCallId: 'p1', content: ['exit 0', 'ℹ pass 12', 'ℹ fail 0'].join(String.fromCharCode(10)) }, g)
        document.querySelector<HTMLButtonElement>('.tool-group-summary')!.click()
        const [voce] = ponte.apri.mock.calls[0]![0] as TalosVoceDelCodice[]
        expect(voce!.bersaglio).toBe('the project tests')
    })
})
