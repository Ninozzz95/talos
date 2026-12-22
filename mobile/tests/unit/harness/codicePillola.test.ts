// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises } from '@vue/test-utils'
import { createTalosI18n } from '@/i18n'
import { talosFiltriDelRiepilogo, talosPassiDelCodice, type TalosVoceDelCodice } from '@/lib/chat/riepilogoDeiPassi'
import { talosPillolaDelCodice } from '@/components/chat/TalosMobileRiepilogoPillola.vue'

/*
 * ⭐ Riga 300, seconda prova dal vivo sul Pad (08/12/2026, foto `foto-riga-300-pad-2/23, 24, 32, 45, 50`), sul PERCORSO VERO
 * della schermata Codice: `public/harness-ui/app.js` con gli eventi del giro del Pad e il ponte che `HarnessSessionScreen.vue`
 * pianta prima di eseguirlo (qui con la stessa `talosPillolaDelCodice` che il ponte usa).
 * - Pillola: la riga dei passi stava SOPRA la risposta, e nei messaggi dopo comparivano righe semplici «Ran a command». Come in
 *   chat e nel bozzetto: UNA pillola per giro, SOTTO la risposta.
 * - N2: la striscia diceva «8 steps» (i giri del modello) e il foglio «All 7»; la riga diceva «Read 3 files» per due letture e un
 *   elenco. Una fonte sola: il modello del foglio.
 * - D6: «[sandbox: shell-diretta-sul-telefono]» nella riga dei passi; «ANTEPRIMA» sul visore del file nell'app inglese.
 */
function asset(nome: string): string {
    const sostituto = nome === 'app.js' ? process.env.TALOS_PROVA_APP_JS : undefined
    return readFileSync(sostituto ?? resolve(process.cwd(), 'public', 'harness-ui', nome), 'utf8')
}
class FakeEventSource {
    readyState = 1
    onmessage: ((event: { data: string }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(readonly url: string) {}
    close(): void { this.readyState = 2 }
}
type Runtime = { handleRealEvent(evento: Record<string, unknown>, generation: number): void, realSessionState: { generation: number } }
type Traduci = (chiave: string, valori?: Record<string, string | number>) => string
const finestra = window as unknown as Record<string, unknown>

let t: Traduci
type Composer = { locale: { value: string }, t: Traduci }
let lingua = 'en'
beforeAll(async () => {
    const global = (await createTalosI18n()).global as unknown as Composer
    lingua = global.locale.value
    global.locale.value = 'en'
    t = (chiave, valori) => global.t(chiave, valori ?? {})
})
afterAll(async () => {
    ((await createTalosI18n()).global as unknown as Composer).locale.value = lingua
})

/** Il ponte di `HarnessSessionScreen.vue` (`ponteRiepilogo`), con la sua `frase`. */
function ponteVero() {
    return {
        apri: vi.fn(),
        aggiorna: vi.fn(),
        frase: vi.fn(async (voci: unknown) => talosPillolaDelCodice(voci as TalosVoceDelCodice[], t, 'en')),
    }
}

function montaAppJs(ponte: ReturnType<typeof ponteVero> | null): Runtime {
    const pagina = new DOMParser().parseFromString(asset('index.html'), 'text/html')
    pagina.querySelectorAll('script').forEach((script) => script.remove())
    document.body.replaceChildren(...Array.from(pagina.body.childNodes))
    document.querySelectorAll<HTMLDialogElement>('dialog').forEach((dialogo) => {
        dialogo.show ??= () => { dialogo.setAttribute('open', '') }
        dialogo.close ??= () => { dialogo.removeAttribute('open') }
    })
    finestra.__talosHarnessRoot = document
    finestra.__talosHarnessHost = document.documentElement
    finestra.__talosHarnessLocale = 'en'
    if (ponte) finestra.__talosHarnessRiepilogoPassi = ponte
    window.eval(asset('app.js'))
    return finestra.__talosHarnessUiRuntime as Runtime
}

const SEQ = Array.from({ length: 100 }, (_, indice) => String(indice + 1)).join('\n')
const OTTO = Array.from({ length: 8 }, (_, indice) => `Riga ${indice + 1}`).join('\n')
const OTTO_MODIFICATE = OTTO.replace('Riga 3', 'Riga 3 modificata')

function eventi(rt: Runtime) {
    const g = rt.realSessionState.generation
    const ev = (evento: Record<string, unknown>) => rt.handleRealEvent(evento, g)
    const attrezzo = (id: string, nome: string, argomenti: object, esito: string, extra: Record<string, unknown> = {}) => {
        ev({ type: 'ToolCallStart', toolCallId: id, toolCallName: nome })
        ev({ type: 'ToolCallArgs', toolCallId: id, delta: JSON.stringify(argomenti) })
        if (extra.delta) ev({ type: 'StateDelta', delta: extra.delta })
        ev({ type: 'ToolCallResult', toolCallId: id, content: esito, ...(extra.isError !== undefined ? { isError: extra.isError } : {}) })
    }
    const testo = (id: string, parole: string) => {
        ev({ type: 'TextMessageStart', messageId: id, role: 'assistant' })
        ev({ type: 'TextMessageContent', messageId: id, delta: parole })
        ev({ type: 'TextMessageEnd', messageId: id })
    }
    return { ev, attrezzo, testo }
}

/** Il giro del Pad (foto 23-24): elenca, un comando che non esiste, `seq 1 100`, crea prova2.txt, la legge, ne cambia una riga, la rilegge. */
function giroDelPad(rt: Runtime) {
    const { ev, attrezzo, testo } = eventi(rt)
    ev({ type: 'RunStarted', input: { consegna: 'Elenca i file, poi…' } })
    testo('m0', 'Procedo un passo alla volta.')
    attrezzo('c1', 'elenca', {}, 'prova.txt\nREADME.md')
    attrezzo('c2', 'shell', { comando: 'comandoinesistente456' }, 'exit 127 [sandbox: shell-diretta-sul-telefono]\n/bin/sh: comandoinesistente456: inaccessible or not found', { isError: true })
    attrezzo('c3', 'shell', { comando: 'seq 1 100' }, `exit 0 [sandbox: shell-diretta-sul-telefono]\n${SEQ}`, { isError: false })
    attrezzo('c4', 'scrivi', { percorso: 'prova2.txt', contenuto: OTTO }, 'written: prova2.txt', { delta: [{ op: 'add', path: '/file/prova2.txt', value: OTTO, previous: null }] })
    attrezzo('c5', 'leggi', { percorso: 'prova2.txt' }, OTTO)
    attrezzo('c6', 'scrivi', { percorso: 'prova2.txt', contenuto: OTTO_MODIFICATE }, 'written: prova2.txt', { delta: [{ op: 'replace', path: '/file/prova2.txt', value: OTTO_MODIFICATE, previous: OTTO }] })
    attrezzo('c7', 'leggi', { percorso: 'prova2.txt' }, OTTO_MODIFICATE)
    // i giri del modello: 7 con gli attrezzi, più quello della risposta
    ev({ type: 'StateDelta', delta: [{ path: '/usage', value: { prompt_tokens: 8000, completion_tokens: 700, giri: 8 } }] })
    testo('m1', 'Ecco i passaggi eseguiti.')
    ev({ type: 'RunFinished' })
}

beforeEach(() => { vi.stubGlobal('EventSource', FakeEventSource) })
afterEach(async () => {
    ;(finestra.__talosHarnessDestroy as (() => void) | undefined)?.()
    // app.js scrolls a new row into view 40 ms later: let that timer run before jsdom is torn down
    await new Promise((ok) => setTimeout(ok, 60))
    for (const nome of ['__talosHarnessRoot', '__talosHarnessHost', '__talosHarnessLocale', '__talosHarnessRiepilogoPassi', '__talosHarnessUiRuntime']) delete finestra[nome]
    document.body.replaceChildren()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

const conversazione = () => [...document.querySelector('#conversation')!.children] as HTMLElement[]
const pillole = () => [...document.querySelectorAll<HTMLElement>('#conversation .real-tool-group')]
const passiNellaStriscia = () => document.querySelector('[data-run-kpi="step"]')?.textContent?.replace(/\s+/g, ' ').trim()

describe('riga 300, seconda prova sul Pad — la pillola del Codice', () => {
    it('PILL-C-01 una pillola sola per giro, SOTTO la risposta, coi conti del foglio; la striscia dice gli stessi passi', async () => {
        const ponte = ponteVero()
        const rt = montaAppJs(ponte)
        giroDelPad(rt)
        await flushPromises()

        expect(pillole()).toHaveLength(1)
        const [pillola] = pillole()
        // sotto la risposta: dopo l'ultimo messaggio del giro
        const ordine = conversazione()
        expect(ordine.indexOf(pillola!)).toBeGreaterThan(ordine.findIndex((el) => el.textContent?.includes('Ecco i passaggi eseguiti.')))
        expect(pillola!.classList.contains('tool-group-pill')).toBe(true)

        // una fonte sola: le voci che il ponte riceve, contate dal modello del foglio
        const voci = ponte.frase.mock.calls.at(-1)![0] as TalosVoceDelCodice[]
        const passi = talosPassiDelCodice(voci)
        expect(passi).toHaveLength(7)
        expect(pillola!.querySelector('.tool-group-numero')!.textContent).toBe('7')
        expect(passiNellaStriscia()).toBe('7 steps')
        const attesa = talosPillolaDelCodice(voci, t, 'en')
        expect(pillola!.querySelector('.tool-note-summary-text')!.textContent).toBe(`${attesa.forte}${attesa.resto}`)
        // terza prova sul Pad: due letture, «Read 2 files», non una di loro
        expect(pillola!.querySelector('.tool-note-summary-text b')!.textContent).toBe('Read 2 files')
        // N2: mai «Read 3 files» per due letture e un elenco; D6: mai l'intestazione del sandbox
        expect(pillola!.textContent).not.toMatch(/Read 3 files|\[sandbox/u)
        expect(pillola!.dataset.vivo).toBe('false')
    })

    it('PILL-C-02 il messaggio dopo ha la SUA pillola sotto la sua risposta, non una riga semplice «Ran a command»', async () => {
        const ponte = ponteVero()
        const rt = montaAppJs(ponte)
        giroDelPad(rt)
        const { ev, attrezzo, testo } = eventi(rt)
        ev({ type: 'RunStarted', input: { consegna: 'Esegui sleep 8 e poi echo fatto', seguito: true } })
        attrezzo('d1', 'shell', { comando: 'sleep 8 && echo fatto' }, 'exit 0 [sandbox: shell-diretta-sul-telefono]\nfatto', { isError: false })
        testo('m2', 'I comandi sono stati eseguiti con successo.')
        ev({ type: 'RunFinished' })
        await flushPromises()

        expect(pillole()).toHaveLength(2)
        const seconda = pillole()[1]!
        expect(seconda.classList.contains('tool-group-pill')).toBe(true)
        expect(seconda.querySelector('.tool-group-numero')!.textContent).toBe('1')
        expect(seconda.querySelector('.tool-note-summary-text b')!.textContent).toBe('Ran a command')
        expect(conversazione().at(-1)).toBe(seconda)
        expect(passiNellaStriscia()).toBe('1 step')
    })

    it('PILL-C-03 mentre un passo è in corso la pillola è viva (bordo d’accento) e sta sotto il testo già scritto', async () => {
        const ponte = ponteVero()
        const rt = montaAppJs(ponte)
        const { ev, testo } = eventi(rt)
        ev({ type: 'RunStarted', input: { consegna: 'x' } })
        ev({ type: 'ToolCallStart', toolCallId: 'v1', toolCallName: 'shell' })
        testo('m9', 'Sto eseguendo il comando.')
        await flushPromises()
        expect(pillole()).toHaveLength(1)
        expect(conversazione().at(-1)).toBe(pillole()[0])
        expect(pillole()[0]!.dataset.vivo).toBe('true')
        expect(pillole()[0]!.querySelector('.tool-note-summary-text b')!.textContent).toBe('Running a command…')
        // fra un passo e l'altro il giro lavora ancora: la pillola resta viva (bozzetto: «mentre lavora»); a giro finito no
        ev({ type: 'ToolCallResult', toolCallId: 'v1', content: 'exit 0\nok', isError: false })
        await flushPromises()
        expect(pillole()[0]!.querySelector('.tool-note-summary-text b')!.textContent).toBe('Ran a command')
        expect(pillole()[0]!.dataset.vivo).toBe('true')
        ev({ type: 'RunFinished' })
        await flushPromises()
        expect(pillole()[0]!.dataset.vivo).toBe('false')
        // un giro interrotto con un passo che non finirà: la pillola non resta viva
        ev({ type: 'RunStarted', input: { consegna: 'y', seguito: true } })
        ev({ type: 'ToolCallStart', toolCallId: 'v2', toolCallName: 'shell' })
        ev({ type: 'RunError', message: 'stopped' })
        await flushPromises()
        expect(pillole()).toHaveLength(2)
        expect(pillole()[1]!.dataset.vivo).toBe('false')
    })

    it('PILL-C-04 (D6) fuori dall’app, la riga di sempre non porta l’intestazione «[sandbox: …]»', () => {
        const rt = montaAppJs(null)
        giroDelPad(rt)
        const riga = document.querySelector('#conversation .real-tool-group .tool-note-summary-text')!.textContent!
        expect(riga).toContain('exit 127')
        expect(riga).not.toContain('[sandbox')
    })

    it('PILL-C-05 (D6, foto 32) «Apri il file» dal foglio: il visore parla la lingua dell’app — «Preview», mai «ANTEPRIMA»', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, data: { items: [], voci: [], contenuto: OTTO_MODIFICATE } }))))
        const ponte = ponteVero()
        const rt = montaAppJs(ponte)
        giroDelPad(rt)
        await flushPromises()
        pillole()[0]!.querySelector<HTMLButtonElement>('.tool-group-summary')!.click()
        const azioni = ponte.apri.mock.calls[0]![1] as { apriFile: (percorso: string) => void }
        azioni.apriFile('prova2.txt')
        await flushPromises()
        expect(document.querySelector('#sheetDialog')?.hasAttribute('open')).toBe(true)
        expect(document.querySelector('#sheetEyebrow')?.textContent).toBe('Preview')
        expect(document.querySelector('#sheetDialog')!.textContent).not.toMatch(/Anteprima|Carico…/u)
    })
})

describe('riga 300, terza prova sul Pad — la pillola del Codice dice i passi del foglio', () => {
    /*
     * Foto `foto-riga-300-pad-3/12, 13`: lo stesso giro (elenco, comando inesistente exit 127, seq 1 100, crea, legge, cambia,
     * rilegge). La pillola diceva «Read a file, changed 2 files and ran a command · 7», senza segno del fallito; il foglio:
     * «Files 2 · Commands 2 · Failed 1», 2 letture, 1 elenco. Testo e segno dalle STESSE voci, con la classificazione del foglio.
     */
    it('PILL-C-06 tutti i tipi di passo coi conti del foglio (il comando fallito contato) e il triangolo «1 failed»', async () => {
        const ponte = ponteVero()
        const rt = montaAppJs(ponte)
        giroDelPad(rt)
        await flushPromises()

        const [pillola] = pillole()
        const testo = pillola!.querySelector('.tool-note-summary-text')!.textContent
        expect(testo).toBe('Read 2 files, listed a folder, changed 2 files and ran 2 commands')
        expect(pillola!.querySelector('.tool-note-summary-text b')!.textContent).toBe('Read 2 files')
        const fallito = pillola!.querySelector<HTMLElement>('.tool-group-fallito')
        expect(fallito).not.toBeNull()
        expect(fallito!.hidden).toBe(false)
        expect(fallito!.textContent).toBe('1 failed')
        expect(fallito!.querySelector('svg use')!.getAttribute('href')).toBe('#i-warning')
        expect(pillola!.querySelector('.tool-group-summary')!.getAttribute('aria-label')).toBe('Read 2 files, listed a folder, changed 2 files and ran 2 commands · 7 steps · 1 failed')

        // gli stessi conti dei filtri del foglio, dalle stesse voci
        const filtri = Object.fromEntries(talosFiltriDelRiepilogo(talosPassiDelCodice(ponte.frase.mock.calls.at(-1)![0] as TalosVoceDelCodice[])).map((voce) => [voce.filtro, voce.quanti]))
        expect(filtri).toEqual({ tutti: 7, file: 2, comandi: 2, 'non-riusciti': 1 })
        expect(testo).toContain(`changed ${filtri.file} files`)
        expect(testo).toContain(`ran ${filtri.comandi} commands`)
    })

    it('PILL-C-07 un giro senza falliti non ha il triangolo; il messaggio dopo ha la sua pillola pulita', async () => {
        const ponte = ponteVero()
        const rt = montaAppJs(ponte)
        giroDelPad(rt)
        const { ev, attrezzo, testo } = eventi(rt)
        ev({ type: 'RunStarted', input: { consegna: 'Esegui sleep 8 e poi echo fatto', seguito: true } })
        attrezzo('d1', 'shell', { comando: 'sleep 8 && echo fatto' }, 'exit 0\nfatto', { isError: false })
        testo('m2', 'Fatto.')
        ev({ type: 'RunFinished' })
        await flushPromises()
        const seconda = pillole()[1]!
        expect(seconda.querySelector<HTMLElement>('.tool-group-fallito')!.hidden).toBe(true)
        expect(seconda.querySelector('.tool-group-summary')!.getAttribute('aria-label')).toBe('Ran a command · 1 step')
    })
})

/*
 * ⛔ M2 0.1.53 (Pad, 09/12/2026, foto-0153-coda 16): in a session stopped by a force-close the steps pill still said «Running a
 * command… 1». A step its turn left without a result is interrupted: it neither runs nor ran.
 */
describe('M2 0.1.53 — a step its turn left without a result reads interrupted, not running', () => {
    const sleep = (stato: Partial<TalosVoceDelCodice> = {}): TalosVoceDelCodice => ({
        nome: 'shell', bersaglio: null, argomenti: '{"comando":"sleep 25"}', esito: null, problema: false, file: null, ...stato,
    })

    it('PILL-M2-01 the pill says «Interrupted: sleep 25», is not live, and has no «failed» warning of its own', () => {
        const pillola = talosPillolaDelCodice([sleep({ interrotta: true })], t, 'en')
        expect(pillola.forte).toBe('Interrupted: sleep 25')
        expect(pillola.vivo).toBe(false)
        expect(pillola.falliti).toBe(0)
        expect(talosPassiDelCodice([sleep({ interrotta: true })])[0]).toMatchObject({ inCorso: false, nonRiuscito: true, esito: 'interrotta' })
    })

    it('PILL-M2-02 AL CONTRARIO a step still running (no mark) stays «Running a command…», live', () => {
        const pillola = talosPillolaDelCodice([sleep()], t, 'en')
        expect(pillola.forte).toBe('Running a command…')
        expect(pillola.vivo).toBe(true)
    })

    it('PILL-M2-03 AL CONTRARIO a result that arrives wins over the mark: the step ran', () => {
        const pillola = talosPillolaDelCodice([sleep({ interrotta: true, esito: 'exit 0\nfine' })], t, 'en')
        expect(pillola.forte).toBe('Ran a command')
    })

    it('PILL-M2-04 on the page: a turn that ends (here stopped) with a step still open leaves the pill interrupted, never «Running»', async () => {
        const ponte = ponteVero()
        const rt = montaAppJs(ponte)
        const { ev } = eventi(rt)
        ev({ type: 'RunStarted', input: { consegna: 'Esegui il comando sleep 25 poi echo fine' } })
        ev({ type: 'ToolCallStart', toolCallId: 'c1', toolCallName: 'shell' })
        ev({ type: 'ToolCallArgs', toolCallId: 'c1', delta: JSON.stringify({ comando: 'sleep 25' }) })
        await flushPromises()
        expect(pillole()[0]!.querySelector('.tool-note-summary-text')!.textContent).toBe('Running a command…')

        ev({ type: 'RunError', message: 'stopped', code: 'stopped' })
        await flushPromises()
        const pillola = pillole()[0]!
        expect(pillola.querySelector('.tool-note-summary-text')!.textContent).toBe('Interrupted: sleep 25')
        expect(pillola.dataset.vivo).toBe('false')
    })
})
