// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import TalosCodiceR4Coda from '@/components/codice/TalosCodiceR4Coda.vue'
import { statoCodaR4 } from '@/lib/harness/r4/codaR4'
import { creaMessaggiDuranteIlLavoroR4 } from '@/lib/harness/r4/messaggiDuranteIlLavoroR4'
import { dopoLaBozzaR4, ricordaBozzaModificaR4, rilasciaModificheR4, vociConBozzaR4 } from '@/lib/harness/r4/modificaCodaR4'
import { __resetToastsForTests, useTalosMobileToasts } from '@/stores/toasts'

/**
 * Riga 316, N1f: «Modifica» sul posto. Il nucleo finto segue `session-registry-modifica-coda.mjs` del PC: presa col segno, scadenza a
 * 60 secondi, revisione che cresce a ogni cambio, motivi dei rifiuti; attraverso il ponte un rifiuto non porta la coda.
 */
type Voce = { id: string; testo: string; immagini?: number; bolla?: { testo: string; allegati?: unknown[] } }
type Corpo = { id: string; revisione: number; azione: string; segno?: string; testo?: string }
const no = (reason: string, stato = 409) => ({ stato, json: { ok: false, error: { code: 'CONFLICT', message: 'x', reason } } })
function nucleo(iniziali: Voce[]) {
    const n = {
        voci: iniziali, revisione: 4, presa: null as null | { id: string; segno: string; fino: number }, ora: 0, segni: 0,
        richieste: [] as Corpo[], attesa: null as null | Promise<void>, rispondi: null as null | ((c: Corpo) => { stato: number; json: unknown } | null | undefined),
        coda: () => ({ voci: structuredClone(n.voci), inPausa: false, revisione: n.revisione }),
        richiesta: async (_m: 'POST', _coda: string, corpo: Record<string, unknown>) => {
            const c = corpo as Corpo
            n.richieste.push(c)
            if (n.attesa) await n.attesa
            const scelta = n.rispondi?.(c)
            if (scelta !== undefined) return scelta
            const mia = c.segno !== undefined && n.presa?.segno === c.segno
            if (c.azione === 'annulla') { if (mia) n.presa = null; return { stato: 200, json: { ok: true, data: { coda: n.coda() } } } }
            const voce = n.voci.find((v) => v.id === c.id)
            if (!voce) return no('queue-message-gone', 404)
            if (!mia && n.presa && n.presa.fino > n.ora) return no('queue-message-edited-elsewhere')
            if (!mia && c.revisione !== n.revisione) return no('queue-changed')
            if (c.azione === 'salva') {
                if (voce.bolla) voce.bolla.testo = c.testo!
                else voce.testo = c.testo!
                n.presa = null
                n.revisione += 1
                return { stato: 200, json: { ok: true, data: { coda: n.coda() } } }
            }
            n.presa = { id: c.id, segno: mia ? c.segno! : `s${n.segni += 1}`, fino: n.ora + 60_000 }
            return { stato: 200, json: { ok: true, data: { coda: n.coda(), segno: n.presa.segno } } }
        },
    }
    return n
}
type Nucleo = ReturnType<typeof nucleo>

let w: VueWrapper
let compositore = ''
async function asciuga() { for (let i = 0; i < 4; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
async function monta(n: Nucleo, coda: unknown = n.coda(), sessioneId = 's1', altro: Record<string, unknown> = {}) {
    w = mount(TalosCodiceR4Coda, {
        attachTo: document.body, global: { stubs: { teleport: true } },
        props: { coda: statoCodaR4(coda), giroVivo: true, sessioneId, richiesta: n.richiesta, alCompositore: (t: string) => { compositore = dopoLaBozzaR4(compositore, t) }, ...altro },
    })
    await asciuga()
}
const annuncia = async (n: Nucleo) => { await w.setProps({ coda: statoCodaR4(n.coda()) }); await asciuga() }
async function modifica(id: string) {
    await w.get(`[data-testid="talos-queue-menu-${id}"]`).trigger('click')
    await asciuga()
    ;(document.body.querySelector(`[data-testid="talos-queue-edit-${id}"]`) as HTMLButtonElement).click()
    await asciuga()
}
const campo = (id = 'a') => w.find(`[data-testid="talos-queue-edit-field-${id}"]`)
const testoDelCampo = (id = 'a') => (campo(id).element as HTMLTextAreaElement).value
const premi = async (quale: 'save' | 'cancel', id = 'a') => { await w.get(`[data-testid="talos-queue-edit-${quale}-${id}"]`).trigger('click'); await asciuga() }
const errore = (id = 'a') => w.get(`[data-testid="talos-queue-edit-error-${id}"]`).text()
const azioni = (n: Nucleo) => n.richieste.map((r) => r.azione)
const avvisi = () => useTalosMobileToasts().items.value.map((x) => x.message)
const visibilita = async (v: 'hidden' | 'visible') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
    document.dispatchEvent(new Event('visibilitychange'))
    await asciuga()
}
const passano = async (n: Nucleo, ms: number) => { n.ora += ms; await vi.advanceTimersByTimeAsync(ms); await asciuga() }
const due = () => nucleo([{ id: 'a', testo: 'primo' }, { id: 'b', testo: 'secondo' }])

beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); compositore = '' })
afterEach(async () => {
    w?.unmount()
    await asciuga()
    expect(vi.getTimerCount(), 'nessun timer vivo a striscia smontata').toBe(0)
    vi.useRealTimers()
    Reflect.deleteProperty(document, 'visibilityState')
    for (const s of ['s1', 's2']) for (const id of vociConBozzaR4(s)) ricordaBozzaModificaR4(s, id, null)
    __resetToastsForTests()
    document.body.innerHTML = ''
})

describe('«Modifica» sul posto nella coda del Codice (riga 316, N1f)', () => {
    it('MOD-01 la presa viene prima dell\'editor, il testo si salva, il messaggio resta al suo posto e non esce dalla coda', async () => {
        const n = due()
        let libera = () => {}
        n.attesa = new Promise((r) => { libera = r })
        await monta(n)
        await modifica('a')
        expect(azioni(n)).toEqual(['apri'])
        expect(campo().exists()).toBe(false) // finché il PC non ha detto sì l'editor non si apre
        libera()
        n.attesa = null
        await asciuga()
        expect(testoDelCampo()).toBe('primo')
        expect(campo().attributes('aria-label')).toBe('Edit the message')
        expect(w.get('[data-testid="talos-queue-edit-holds-a"]').text()).toBe('TALOS waits until you save')
        await campo().setValue('primo riscritto')
        await premi('save')
        expect(n.richieste.at(-1)).toEqual({ id: 'a', revisione: 4, azione: 'salva', segno: 's1', testo: 'primo riscritto' })
        await annuncia(n)
        expect(campo().exists()).toBe(false)
        expect(n.voci.map((v) => [v.id, v.testo])).toEqual([['a', 'primo riscritto'], ['b', 'secondo']])
        expect(w.get('[data-testid="talos-queue-text-a"]').text()).toBe('primo riscritto')
        expect(w.emitted('togli')).toBeUndefined()
        expect(w.emitted('riporta')).toBeUndefined()
        expect([compositore, vi.getTimerCount(), vociConBozzaR4('s1')]).toEqual(['', 0, []])
    })

    it('MOD-02 il battito tiene la presa oltre il minuto, e finito l\'editor si ferma', async () => {
        const n = due()
        await monta(n)
        await modifica('a')
        for (let i = 0; i < 6; i++) await passano(n, 20_000)
        expect(azioni(n)).toEqual(['apri', ...Array(6).fill('rinnova')])
        expect(n.presa!.fino).toBeGreaterThan(n.ora)
        await premi('cancel')
        expect(azioni(n).at(-1)).toBe('annulla')
        expect(n.presa).toBeNull()
        const dopo = n.richieste.length
        await passano(n, 120_000)
        expect([n.richieste.length, vi.getTimerCount()]).toEqual([dopo, 0])
    })

    it.each<[string, () => Promise<unknown>]>([
        ['«Annulla»', () => premi('cancel')],
        ['Esc', async () => { await campo().trigger('keydown', { key: 'Escape' }); await asciuga() }],
        ['un\'altra voce', () => modifica('b')],
        ['un\'altra chat', async () => { await w.setProps({ sessioneId: 's2', coda: statoCodaR4({ voci: [{ id: 'z', testo: 'altra' }], revisione: 1 }) }); await asciuga() }],
        ['la striscia smontata', async () => { w.unmount(); await asciuga() }],
        ['il collegamento che si chiude', async () => { rilasciaModificheR4(); await asciuga() }],
        ['l\'app in secondo piano', () => visibilita('hidden')],
    ])('MOD-03 ogni chiusura lascia la presa, subito e una volta sola: %s', async (_nome, chiudi) => {
        const n = due()
        await monta(n)
        await modifica('a')
        expect(n.presa?.id).toBe('a')
        await chiudi()
        expect(n.richieste.filter((r) => r.azione === 'annulla')).toEqual([{ id: 'a', revisione: 4, azione: 'annulla', segno: 's1' }])
        expect(n.presa?.id).not.toBe('a')
    })

    it('MOD-04 una presa che arriva a chat cambiata si lascia, e l\'editor non si apre', async () => {
        const n = due()
        let libera = () => {}
        n.attesa = new Promise((r) => { libera = r })
        await monta(n)
        await modifica('a')
        w.unmount()
        libera()
        await asciuga()
        expect(azioni(n)).toEqual(['apri', 'annulla'])
        expect(n.presa).toBeNull()
    })

    it('MOD-05 in secondo piano niente timer e testo nell\'editor; al ritorno la presa si riprende; riscritto altrove ⇒ il primo «Salva» lo dice', async () => {
        const n = due()
        await monta(n)
        await modifica('a')
        await campo().setValue('mio')
        await visibilita('hidden')
        expect([vi.getTimerCount(), n.presa, testoDelCampo()]).toEqual([0, null, 'mio'])
        n.voci[0].testo = 'di un altro'
        n.revisione += 1
        await annuncia(n)
        await visibilita('visible')
        expect([vi.getTimerCount(), n.presa?.segno]).toEqual([1, 's2'])
        await premi('save')
        expect(errore()).toBe('The queue has changed · Check it and save again.')
        expect([testoDelCampo(), n.voci[0].testo]).toEqual(['mio', 'di un altro'])
        await premi('save')
        expect(n.voci[0].testo).toBe('mio')
    })

    it('MOD-06 rifiuto «già letto»: il testo nuovo va nel compositore, sotto la bozza che c\'è', async () => {
        const n = due()
        compositore = 'bozza mia'
        await monta(n)
        await modifica('a')
        await campo().setValue('riscritto')
        n.voci.shift()
        n.presa = null
        await premi('save') // la risposta arriva prima dell'annuncio della coda
        expect(compositore).toBe('bozza mia\nriscritto')
        await annuncia(n)
        expect(compositore).toBe('bozza mia\nriscritto') // una volta sola
        expect(avvisi()).toEqual(['The message is no longer waiting · Your new text is in the message box.'])
    })

    it('MOD-07 letto mentre lo si scrive, senza «Salva»: stesso posto per il testo; niente di scritto, solo l\'avviso', async () => {
        const n = due()
        await monta(n)
        await modifica('a')
        await campo().setValue('riscritto')
        n.voci.shift()
        await annuncia(n)
        expect([compositore, campo().exists(), vi.getTimerCount()]).toEqual(['riscritto', false, 0])
        await modifica('b')
        n.voci.shift()
        n.voci.push({ id: 'c', testo: 'terzo' })
        await annuncia(n)
        expect(compositore).toBe('riscritto')
        expect(avvisi().at(-1)).toBe('The message is no longer waiting')
    })

    it.each([
        ['queue-changed', 'The queue has changed · Check it and save again.'],
        ['queue-change-not-saved-to-disk', 'Message not edited · The change to the queue could not be saved to disk: the message stays as it was. Try again.'],
        ['queue-message-edited-elsewhere', 'Message not edited · This message is already open for editing in another window'],
        ['', 'Message not edited'],
    ])('MOD-08 rifiuto «%s»: l\'editor resta col testo, e il secondo «Salva» vale', async (motivo, frase) => {
        const n = due()
        await monta(n)
        await modifica('a')
        await campo().setValue('riscritto')
        let volte = 0
        n.rispondi = (c) => {
            if (c.azione !== 'salva' || (volte += 1) !== 1) return undefined
            if (motivo !== 'queue-change-not-saved-to-disk') n.presa = null // negli altri casi il segno non vale più, o il PC è ripartito
            return motivo ? no(motivo) : null
        }
        await premi('save')
        expect([errore(), testoDelCampo(), compositore]).toEqual([frase, 'riscritto', ''])
        await premi('save')
        expect([n.voci[0].testo, campo().exists()]).toEqual(['riscritto', false])
    })

    it('MOD-09 cambio chat con un testo non salvato: non si perde, e «Modifica» lo ritrova; «Annulla» invece lo butta', async () => {
        const n = due()
        await monta(n)
        await modifica('a')
        await campo().setValue('a metà')
        w.unmount()
        expect(avvisi()).toEqual(['Your text is kept: choose Edit again.'])
        await monta(n)
        await modifica('a')
        expect(testoDelCampo()).toBe('a metà')
        await premi('cancel')
        await modifica('a')
        expect(testoDelCampo()).toBe('primo')
    })

    it.each([
        ['queue-message-edited-elsewhere', 'Message not edited · This message is already open for editing in another window'],
        ['queue-message-too-long-to-edit', 'Message not edited · This message is too long to edit here: remove it and write it again'],
        ['queue-message-not-yours', 'Message not edited · You did not write this item: it cannot be edited or moved'],
        ['queue-message-gone', 'The message is no longer waiting'],
    ])('MOD-10 rifiuto all\'apertura «%s»: lo dice, senza editor e senza toccare la coda', async (motivo, frase) => {
        const n = due()
        n.rispondi = () => no(motivo)
        await monta(n)
        await modifica('a')
        expect([avvisi(), campo().exists(), vi.getTimerCount(), w.emitted('riporta')]).toEqual([[frase], false, 0, undefined])
    })

    it('MOD-11 una revisione vecchia si riprova con quella dell\'ultimo annuncio', async () => {
        const n = due()
        await monta(n)
        n.revisione = 9
        n.rispondi = (c) => { if (c.revisione === 4) void w.setProps({ coda: statoCodaR4(n.coda()) }); return undefined }
        await modifica('a')
        expect(n.richieste.map((r) => r.revisione)).toEqual([4, 9])
        expect(testoDelCampo()).toBe('primo')
    })

    it('MOD-12 PC vecchio, coda senza `revisione`: «Modifica» riporta nel compositore come prima, nessuna presa', async () => {
        const n = due()
        await monta(n, { voci: n.voci, inPausa: false })
        await modifica('a')
        expect(w.emitted('riporta')).toEqual([['a']])
        expect([n.richieste, campo().exists(), vi.getTimerCount(), avvisi()]).toEqual([[], false, 0, []])
    })

    it.each([
        ['il ponte non conosce l\'operazione', { stato: 403, json: { ok: false, error: { code: 'NOT_ALLOWED_REMOTELY', message: 'x' } } }],
        ['UNKNOWN_OPERATION', { stato: 403, json: { ok: false, error: { code: 'UNKNOWN_OPERATION', message: 'x' } } }],
        ['404 senza motivo', { stato: 404, json: { ok: false, error: { code: 'NOT_FOUND', message: 'x' } } }],
    ])('MOD-13 PC senza l\'operazione (%s): stesso ripiego', async (_nome, risposta) => {
        const n = due()
        n.rispondi = () => risposta
        await monta(n)
        await modifica('a')
        expect(w.emitted('riporta')).toEqual([['a']])
        expect([azioni(n), campo().exists(), vi.getTimerCount(), avvisi()]).toEqual([['apri'], false, 0, []])
    })

    it('MOD-14 con gli allegati si modifica la frase della persona, anche vuota, mai il testo dei file; gli allegati restano', async () => {
        const allegati = [{ nome: 'nota.txt' }]
        const n = nucleo([{ id: 'a', testo: 'Guarda\n\n<file>segreto</file>', bolla: { testo: 'Guarda', allegati } }, { id: 'b', testo: '<file>x</file>', bolla: { testo: '', allegati } }])
        await monta(n)
        expect(w.get('[data-testid="talos-queue-text-a"]').text()).toBe('Guarda')
        await modifica('a')
        expect(testoDelCampo()).toBe('Guarda')
        await campo().setValue('Guarda bene')
        await premi('save')
        expect(n.voci[0]).toEqual({ id: 'a', testo: 'Guarda\n\n<file>segreto</file>', bolla: { testo: 'Guarda bene', allegati } })
        await annuncia(n)
        expect(w.get('[data-testid="talos-queue-text-a"]').text()).toBe('Guarda bene')
        await modifica('b')
        expect(testoDelCampo('b')).toBe('')
    })

    it('MOD-15 le parole: «Send now» a giro vivo e quando TALOS legge, uno o più messaggi, col PC nuovo e col vecchio', async () => {
        const n = due()
        // N1f-P4: quando li legge lo dice la scelta del PC, non più la revisione della coda (le due scelte: `codiceR4MessaggiDurante`)
        const richiesta = async () => ({ stato: 200, corpo: '{"ok":true,"data":{"messageDuringRun":"subito"}}' })
        await monta(n, n.coda(), 's1', { durante: creaMessaggiDuranteIlLavoroR4(() => ({ richiesta }) as never) })
        const principale = () => w.get('[data-testid="talos-queue-primary-a"]')
        expect(principale().attributes('aria-label') ?? principale().text()).toBe('Send now')
        expect(w.text()).toContain('TALOS reads them as soon as the current step ends')
        n.voci.pop()
        await annuncia(n)
        expect(w.text()).toContain('TALOS reads it as soon as the current step ends')
        w.unmount()
        await monta(n, { voci: n.voci })
        expect(w.text()).toContain('TALOS reads it when the work is done')
        expect(w.text()).not.toContain('Steer now')
    })
})
