// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { flushPromises } from '@vue/test-utils'
import { pulisciTimerDelBundle } from './timerDelBundle'

pulisciTimerDelBundle()

/*
 * ⛔ Riga 300, N1 (Pad 08/12/2026, foto 44-b, 45, 49, 50): nel Codice, a ogni uscita e rientro nella schermata, i messaggi successivi
 * (il messaggio, «Ran a command», la risposta) erano disegnati una volta in più: dopo 3 rientri, 4 copie. I dati erano giusti
 * (il foglio diceva «All 1», al riavvio la copia era una). Causa: `__talosHarnessDestroy` non chiudeva il flusso degli eventi
 * della sessione, e `ROOT()` legge `window.__talosHarnessRoot` a ogni chiamata — il runtime smontato continuava a ricevere gli
 * eventi e a disegnarli nella schermata NUOVA. Qui il percorso vero: `app.js` montato, sessione aperta, smontaggio, rimontaggio.
 */
function asset(nome: string): string {
    // una copia di app.js al posto della vera (la base, i mutanti): mai il file vero toccato
    const sostituto = nome === 'app.js' ? process.env.TALOS_PROVA_APP_JS : undefined
    return readFileSync(sostituto ?? resolve(process.cwd(), 'public', 'harness-ui', nome), 'utf8')
}
class FlussoFinto {
    readyState = 1
    onmessage: ((evento: { data: string }) => void) | null = null
    onerror: (() => void) | null = null
    constructor(readonly url: string) {}
    close(): void { this.readyState = 2 }
    manda(evento: Record<string, unknown>): void { if (this.readyState !== 2) this.onmessage?.({ data: JSON.stringify(evento) }) }
}
type Runtime = { startRealSession(task: { id: string }): Promise<void>, realSessionState: { id: string | null } }
const finestra = window as unknown as Record<string, unknown>

function monta(): Runtime {
    const pagina = new DOMParser().parseFromString(asset('index.html'), 'text/html')
    pagina.querySelectorAll('script').forEach((script) => script.remove())
    document.body.replaceChildren(...Array.from(pagina.body.childNodes))
    document.querySelectorAll<HTMLDialogElement>('dialog').forEach((dialogo) => {
        dialogo.show ??= () => { dialogo.setAttribute('open', '') }
        dialogo.close ??= () => { dialogo.removeAttribute('open') }
    })
    finestra.__talosHarnessRoot = document
    finestra.__talosHarnessHost = document.documentElement
    window.eval(asset('app.js'))
    return finestra.__talosHarnessUiRuntime as Runtime
}
/** Come `HarnessSessionScreen.vue` allo smontaggio (`teardown`). */
function smonta(): void {
    ;(finestra.__talosHarnessDestroy as (() => void) | undefined)?.()
    delete finestra.__talosHarnessRoot
    delete finestra.__talosHarnessHost
    document.body.replaceChildren()
}

afterEach(() => {
    smonta()
    delete finestra.__talosHarnessApriEventi
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

describe('riga 300 N1 — il Codice dopo un rientro nella schermata', () => {
    it('RIENTRO-01 il flusso del runtime smontato si chiude: dopo 3 rientri un messaggio nuovo è disegnato UNA volta', async () => {
        const flussi: FlussoFinto[] = []
        finestra.__talosHarnessApriEventi = (url: string) => { const flusso = new FlussoFinto(url); flussi.push(flusso); return flusso }
        vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const indirizzo = new URL(String(input instanceof Request ? input.url : input), 'http://localhost:3000')
            if ((init?.method ?? 'GET').toUpperCase() === 'POST' && indirizzo.pathname === '/api/v1/sessions') {
                return new Response(JSON.stringify({ ok: true, data: { sessionId: 'sess-n1' } }))
            }
            return new Response(JSON.stringify({ ok: true, data: { items: [], voci: [] } }))
        }))

        for (let ingresso = 0; ingresso < 4; ingresso += 1) {
            if (ingresso > 0) smonta()
            await monta().startRealSession({ id: 'storia-n1' })
            await flushPromises()
        }
        expect(flussi).toHaveLength(4)
        // i tre runtime smontati non ascoltano più
        expect(flussi.slice(0, 3).map((flusso) => flusso.readyState)).toEqual([2, 2, 2])

        // il server manda lo stesso evento a ogni flusso ancora aperto, come sul Pad
        const RISPOSTA = 'Il comando echo bis è stato eseguito.'
        for (const flusso of flussi) {
            flusso.manda({ type: 'TextMessageStart', messageId: 'm9', role: 'assistant', _sequenza: 90 })
            flusso.manda({ type: 'TextMessageContent', messageId: 'm9', delta: RISPOSTA, _sequenza: 91 })
            flusso.manda({ type: 'TextMessageEnd', messageId: 'm9', _sequenza: 92 })
        }
        await vi.waitFor(() => expect(document.querySelector('#conversation')?.textContent ?? '').toContain(RISPOSTA), { timeout: 4_000, interval: 5 })
        await new Promise((fatto) => setTimeout(fatto, 50)) // the time for a double to show itself
        const testo = document.querySelector('#conversation')?.textContent ?? ''
        expect(testo.split(RISPOSTA).length - 1).toBe(1)

        // un messaggio già in viaggio quando il runtime è stato smontato (consegnato dopo la chiusura) non tocca la schermata nuova
        const IN_VIAGGIO = 'Questo era già in viaggio.'
        flussi[0]!.onmessage?.({ data: JSON.stringify({ type: 'TextMessageStart', messageId: 'm10', role: 'assistant', _sequenza: 93 }) })
        flussi[0]!.onmessage?.({ data: JSON.stringify({ type: 'TextMessageContent', messageId: 'm10', delta: IN_VIAGGIO, _sequenza: 94 }) })
        await new Promise((fatto) => setTimeout(fatto, 50))
        expect(document.querySelector('#conversation')?.textContent ?? '').not.toContain(IN_VIAGGIO)
    })
})
