// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import TalosCodiceR4Coda from '@/components/codice/TalosCodiceR4Coda.vue'
import TalosMobileCodaDelGiro from '@/components/chat/TalosMobileCodaDelGiro.vue'
import { statoCodaR4 } from '@/lib/harness/r4/codaR4'
import { creaPonteRemotoR4 } from '@/lib/remoto/ponteRemotoR4'
import { __resetToastsForTests, useTalosMobileToasts } from '@/stores/toasts'

/**
 * Riga 316, N1f-P3: «Sposta su» e «Sposta giù». Il nucleo finto segue `riordinaCoda` di `session-registry-modifica-coda.mjs`: vuole
 * tutti i messaggi della persona, una volta ciascuno; le altre voci restano al loro posto; la revisione cresce a ogni cambio.
 */
type Voce = { id: string; testo: string; origine?: string; childId?: string }
type Corpo = { revisione: number; ids: string[]; azione?: string; id?: string }
type Risposta = { stato: number; json: unknown } | null
const no = (reason: string, stato = 409): Risposta => ({ stato, json: { ok: false, error: { code: 'CONFLICT', message: 'x', reason } } })
function nucleo(voci: Voce[]) {
    const n = {
        voci, revisione: 4, richieste: [] as Array<[string, Corpo]>, attesa: null as null | Promise<void>,
        rispondi: null as null | (() => Risposta),
        coda: () => ({ voci: structuredClone(n.voci), inPausa: false, revisione: n.revisione }),
        richiesta: async (_m: 'POST', rotta: string, corpo: Record<string, unknown>): Promise<Risposta> => {
            const c = corpo as unknown as Corpo
            n.richieste.push([rotta, c])
            if (n.attesa) await n.attesa
            if (n.rispondi) return n.rispondi()
            if (rotta === '/queue/modifica') return { stato: 200, json: { ok: true, data: { coda: n.coda(), ...(c.azione === 'apri' ? { segno: 'x' } : {}) } } }
            if (c.revisione !== n.revisione) return no('queue-changed')
            const mie = n.voci.filter((v) => !v.origine)
            if (c.ids.some((id) => !n.voci.some((v) => v.id === id))) return no('queue-message-gone', 404)
            if (c.ids.some((id) => !mie.some((v) => v.id === id))) return no('queue-message-not-yours', 400)
            if (new Set(c.ids).size !== c.ids.length || c.ids.length !== mie.length) return no('queue-order-incomplete', 400)
            const ordinate = c.ids.map((id) => mie.find((v) => v.id === id)!)
            n.voci = n.voci.map((v) => (v.origine ? v : ordinate.shift()!))
            n.revisione += 1
            return { stato: 200, json: { ok: true, data: { coda: n.coda() } } }
        },
    }
    return n
}
type Nucleo = ReturnType<typeof nucleo>

let w: VueWrapper
async function asciuga() { for (let i = 0; i < 4; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
async function monta(n: Nucleo, { coda = n.coda() as unknown, aperta = true } = {}) {
    w = mount(TalosCodiceR4Coda, {
        attachTo: document.body, global: { stubs: { teleport: true } },
        props: { coda: statoCodaR4(coda), giroVivo: true, sessioneId: 's1', richiesta: n.richiesta, alCompositore: () => {} },
    })
    await asciuga()
    if (aperta) await w.get('[data-testid="talos-queue-toggle"]').trigger('click')
}
const annuncia = async (n: Nucleo) => { await w.setProps({ coda: statoCodaR4(n.coda()) }); await asciuga() }
const bottone = (verso: 'up' | 'down', id: string) => w.find(`[data-testid="talos-queue-${verso}-${id}"]`)
const spento = (verso: 'up' | 'down', id: string) => (bottone(verso, id).element as HTMLButtonElement).disabled
const premi = async (verso: 'up' | 'down', id: string) => { await w.get(`[data-testid="talos-queue-${verso}-${id}"]`).trigger('click'); await asciuga() }
const ordine = () => w.findAll('[data-testid^="talos-queue-item-"]').map((x) => x.attributes('data-testid')!.replace('talos-queue-item-', ''))
const bottoni = () => w.findAll('[data-testid^="talos-queue-up-"], [data-testid^="talos-queue-down-"]').length
const avvisi = () => useTalosMobileToasts().items.value.map((x) => x.message)
const detto = () => w.get('[data-testid="talos-queue-announce"]').text()
const fuoco = () => document.activeElement?.getAttribute('data-testid') ?? null
function tieniFerma(n: Nucleo) {
    let libera = () => {}
    n.attesa = new Promise((r) => { libera = r })
    return async () => { n.attesa = null; libera(); await asciuga() }
}
const tre = () => nucleo([{ id: 'a', testo: 'primo' }, { id: 'b', testo: 'secondo' }, { id: 'c', testo: 'terzo' }])
const conAgente = () => nucleo([{ id: 'a', testo: 'primo' }, { id: 'x', testo: 'per il modello', origine: 'nuova-origine' }, { id: 'b', testo: 'secondo' }])

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }) })
afterEach(async () => {
    __resetToastsForTests()
    w?.unmount()
    await asciuga()
    vi.advanceTimersByTime(1) // il `selectionchange` che jsdom rimanda a 0 ms dopo ogni `focus()`
    expect(vi.getTimerCount(), 'nessun timer vivo a striscia smontata').toBe(0)
    vi.useRealTimers()
    document.body.innerHTML = ''
})

describe('«Sposta su» e «Sposta giù» nella coda del Codice (riga 316, N1f-P3)', () => {
    it('SPO-01 «giù»: tutti i messaggi nell\'ordine nuovo, una richiesta; lo schermo cambia solo con la coda del PC; annuncio e fuoco', async () => {
        const n = tre()
        await monta(n)
        expect([bottone('up', 'b').attributes('aria-label'), bottone('down', 'b').attributes('aria-label')]).toEqual(['Move up', 'Move down'])
        await premi('down', 'a')
        expect(n.richieste).toEqual([['/queue/riordina', { revisione: 4, ids: ['b', 'a', 'c'] }]])
        expect(ordine()).toEqual(['a', 'b', 'c'])
        expect(spento('down', 'a'), 'spento finché la coda nuova non è arrivata').toBe(true)
        await annuncia(n)
        expect(ordine()).toEqual(['b', 'a', 'c'])
        expect([detto(), fuoco(), avvisi()]).toEqual(['Message moved: 2 of 3', 'talos-queue-down-a', []])
        await premi('down', 'a')
        expect(n.richieste.at(-1)).toEqual(['/queue/riordina', { revisione: 5, ids: ['b', 'c', 'a'] }])
        await annuncia(n)
        // «giù» si è spento: il fuoco va sull'altro
        expect([ordine(), detto(), spento('down', 'a'), fuoco()]).toEqual([['b', 'c', 'a'], 'Message moved: 3 of 3', true, 'talos-queue-up-a'])
    })

    it('SPO-02 «su» fino in cima, e gli estremi spenti', async () => {
        const n = tre()
        await monta(n)
        expect(['a', 'b', 'c'].map((id) => [spento('up', id), spento('down', id)])).toEqual([[true, false], [false, false], [false, true]])
        await premi('up', 'b')
        await annuncia(n)
        expect([n.richieste[0][1].ids, ordine(), detto(), fuoco()]).toEqual([['b', 'a', 'c'], ['b', 'a', 'c'], 'Message moved: 1 of 3', 'talos-queue-down-b'])
        await premi('up', 'b')
        expect(n.richieste).toHaveLength(1)
    })

    it('SPO-03 una voce che la persona non ha scritto non ha bottoni, non va nell\'elenco e resta al suo posto', async () => {
        const n = conAgente()
        await monta(n)
        expect([bottone('up', 'x').exists(), bottone('down', 'x').exists(), spento('up', 'a'), spento('down', 'b')]).toEqual([false, false, true, true])
        await premi('up', 'b')
        await annuncia(n)
        expect([n.richieste[0][1].ids, ordine(), detto()]).toEqual([['b', 'a'], ['b', 'x', 'a'], 'Message moved: 1 of 2'])
    })

    it('SPO-04 niente bottoni: una sola voce spostabile, il PC di prima, la striscia della Chat', async () => {
        const sola = nucleo([{ id: 'a', testo: 'primo' }, { id: 'x', testo: 'z', origine: 'delega', childId: 'f' }])
        await monta(sola)
        expect([ordine().length, bottoni()]).toEqual([2, 0])
        w.unmount()
        const n = tre()
        await monta(n, { coda: { voci: n.coda().voci, inPausa: false } })
        expect([ordine().length, bottoni()]).toEqual([3, 0])
        w.unmount()
        w = mount(TalosMobileCodaDelGiro, {
            attachTo: document.body, global: { stubs: { teleport: true } },
            props: { voci: n.voci.map((v) => ({ ...v, creataAlle: '2026-12-25T00:00:00.000Z' })), inPausa: false, azione: 'invia-ora', altraChatInCorso: false, salvaModifica: async () => ({ ok: true as const }) },
        })
        await w.get('[data-testid="talos-queue-toggle"]').trigger('click')
        expect([ordine().length, bottoni(), w.find('[data-testid="talos-queue-announce"]').exists()]).toEqual([3, 0, false])
    })

    it('SPO-05 mentre si modifica una voce, e già mentre l\'editor si apre, sono spenti; chiuso l\'editor tornano', async () => {
        const n = tre()
        await monta(n)
        const libera = tieniFerma(n)
        await w.get('[data-testid="talos-queue-menu-a"]').trigger('click')
        await asciuga()
        ;(document.body.querySelector('[data-testid="talos-queue-edit-a"]') as HTMLButtonElement).click()
        await asciuga()
        expect([spento('down', 'b'), spento('up', 'c')]).toEqual([true, true])
        await libera()
        expect(w.find('[data-testid="talos-queue-edit-field-a"]').exists()).toBe(true)
        expect([spento('down', 'b'), spento('up', 'c')]).toEqual([true, true])
        await w.get('[data-testid="talos-queue-edit-cancel-a"]').trigger('click')
        await asciuga()
        expect([spento('down', 'b'), spento('up', 'c')]).toEqual([false, false])
        expect(n.richieste.some(([r]) => r === '/queue/riordina')).toBe(false)
    })

    it('SPO-06 doppio tocco, anche su un\'altra voce: una richiesta sola', async () => {
        const n = tre()
        await monta(n)
        const libera = tieniFerma(n)
        // tre tocchi nello stesso istante, prima di ogni nuovo disegno
        for (const [v, id] of [['down', 'a'], ['down', 'a'], ['up', 'c']] as const) (bottone(v, id).element as HTMLButtonElement).click()
        await asciuga()
        expect(n.richieste).toHaveLength(1)
        expect(['a', 'b', 'c'].flatMap((id) => [spento('up', id), spento('down', id)])).toEqual(Array(6).fill(true))
        await libera()
        await annuncia(n)
        expect([n.richieste.length, ordine(), spento('up', 'c')]).toEqual([1, ['b', 'a', 'c'], false])
    })

    it.each<[string, Risposta, string]>([
        ['coda cambiata', no('queue-changed'), 'The queue has changed · You see the order as it is now.'],
        ['ordine incompleto', no('queue-order-incomplete', 400), 'The queue has changed · You see the order as it is now.'],
        ['messaggio sparito', no('queue-message-gone', 404), 'The message is no longer waiting'],
        ['voce non sua', no('queue-message-not-yours', 400), 'Message not moved · You did not write this item: it cannot be edited or moved'],
        ['disco', no('queue-change-not-saved-to-disk', 500), 'Message not moved · The change to the queue could not be saved to disk: the message stays as it was. Try again.'],
        ['un motivo sconosciuto', no('boh', 500), 'Message not moved'],
        ['operazione sconosciuta', { stato: 404, json: null }, 'Message not moved'],
        ['rete caduta', null, 'Message not moved'],
    ])('SPO-07 rifiuto detto, ordine com\'era, bottoni di nuovo accesi, fuoco al suo posto: %s', async (_nome, risposta, frase) => {
        const n = tre()
        n.rispondi = () => risposta
        await monta(n)
        await premi('down', 'a')
        expect([avvisi(), ordine(), detto(), n.richieste.length]).toEqual([[frase], ['a', 'b', 'c'], '', 1])
        expect([spento('down', 'a'), fuoco()]).toEqual([false, 'talos-queue-down-a'])
    })

    it('SPO-08 una coda nuova durante la richiesta si vede subito; il rifiuto lo dice e niente riparte da solo', async () => {
        const n = tre()
        await monta(n)
        const libera = tieniFerma(n)
        await premi('down', 'a')
        n.voci = [{ id: 'b', testo: 'secondo' }, { id: 'c', testo: 'terzo' }, { id: 'd', testo: 'nuovo' }]
        n.revisione = 9
        await annuncia(n)
        expect(ordine()).toEqual(['b', 'c', 'd'])
        await libera()
        expect([avvisi(), ordine(), n.richieste.length, spento('down', 'b')]).toEqual([['The queue has changed · You see the order as it is now.'], ['b', 'c', 'd'], 1, false])
    })

    it('SPO-09 la rete cade dopo che il PC ha spostato, e la coda lo mostra: niente avviso falso', async () => {
        const n = tre()
        await monta(n)
        const libera = tieniFerma(n)
        n.rispondi = () => null
        await premi('down', 'a')
        n.voci = [n.voci[1], n.voci[0], n.voci[2]]
        n.revisione = 5
        await annuncia(n)
        await libera()
        expect([avvisi(), detto(), fuoco()]).toEqual([[], 'Message moved: 2 of 3', 'talos-queue-down-a'])
    })

    it('SPO-10 la coda nuova non arriva: dopo l\'attesa i bottoni tornano, e lo schermo non inventa l\'ordine', async () => {
        const n = tre()
        await monta(n)
        await premi('down', 'a')
        expect(spento('down', 'a')).toBe(true)
        await vi.advanceTimersByTimeAsync(5_000)
        await asciuga()
        expect([spento('down', 'a'), ordine()]).toEqual([false, ['a', 'b', 'c']])
    })

    it('SPO-11 chi scrive altrove tiene il fuoco', async () => {
        const n = tre()
        await monta(n)
        const campo = document.body.appendChild(document.createElement('textarea'))
        campo.focus()
        await premi('down', 'a')
        await annuncia(n)
        expect(document.activeElement).toBe(campo)
    })

    it('SPO-12 cambio di chat durante la richiesta: la risposta non parla dell\'altra chat, i cui bottoni sono accesi', async () => {
        const n = tre()
        await monta(n)
        const libera = tieniFerma(n)
        n.rispondi = () => no('queue-changed')
        await premi('down', 'a')
        await w.setProps({ sessioneId: 's2', coda: statoCodaR4({ voci: [{ id: 'p', testo: 'p' }, { id: 'q', testo: 'q' }], revisione: 1 }) })
        await asciuga()
        expect(spento('down', 'p')).toBe(false)
        await libera()
        expect([avvisi(), fuoco()]).toEqual([[], null])
    })

    it('SPO-13 a striscia chiusa la prima voce ha i bottoni, e il tocco apre l\'elenco dove si vede l\'ordine', async () => {
        const n = tre()
        await monta(n, { aperta: false })
        expect([ordine(), spento('up', 'a'), spento('down', 'a')]).toEqual([['a'], true, false])
        await premi('down', 'a')
        await annuncia(n)
        expect([ordine(), fuoco()]).toEqual([['b', 'a', 'c'], 'talos-queue-down-a'])
    })

    it('SPO-14 col PC lontano passa dal ponte come `session.queue.reorder`', async () => {
        const n = tre()
        const chiamate: unknown[] = []
        const ponte = creaPonteRemotoR4({
            richiesta: async (op: string, args: Record<string, unknown>) => {
                chiamate.push([op, args])
                const r = await n.richiesta('POST', '/queue/riordina', args.corpo as Record<string, unknown>)
                return (r!.json as { data: unknown }).data
            },
            iscrivi: async () => ({ sub: 's', disiscrivi: async () => {} }),
            onChiuso: () => {},
        } as unknown as Parameters<typeof creaPonteRemotoR4>[0])
        await monta(n)
        await w.setProps({ richiesta: async (metodo: 'POST', coda: string, corpo: Record<string, unknown>) => {
            const r = await ponte.richiesta({ metodo, percorso: `/api/v1/sessions/s1${coda}`, corpo: JSON.stringify(corpo) })
            return { stato: r.stato, json: JSON.parse(r.corpo) }
        } })
        await premi('up', 'c')
        await annuncia(n)
        expect(chiamate).toEqual([['session.queue.reorder', { sessionId: 's1', corpo: { revisione: 4, ids: ['a', 'c', 'b'] } }]])
        expect([ordine(), avvisi()]).toEqual([['a', 'c', 'b'], []])
    })

    it('SPO-15 si esce dalla schermata mentre si aspetta la coda nuova: niente resta acceso, niente avvisi', async () => {
        const n = tre()
        await monta(n)
        await premi('down', 'a')
        expect(vi.getTimerCount(), 'l\'attesa della coda è viva').toBe(1)
        w.unmount()
        await asciuga()
        expect([vi.getTimerCount(), avvisi()]).toEqual([0, []])
    })
})
