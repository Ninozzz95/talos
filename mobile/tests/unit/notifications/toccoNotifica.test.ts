// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createTalosToccoNotifica, talosToccoDellaApp, type TalosPortaDelTocco } from '@/lib/notifications/toccoNotifica'
import { talosRottaDellaChat } from '@/lib/notifications/rottaNotifica'

/**
 * Riga 343, revisione del 31/12/2026: il tocco su una notifica. L'app chiusa non ha ancora l'elenco delle chat, il PIN chiude
 * tutto finché non si sblocca, e una chat temporanea non si lascia senza chiedere.
 */
function scena(opzioni: { bloccata?: boolean, resta?: boolean, elencoPronto?: boolean } = {}) {
    const fatti: string[] = []
    const stato = { bloccata: opzioni.bloccata ?? false, resta: opzioni.resta ?? false, elencoPronto: opzioni.elencoPronto ?? false }
    let durantePronta = (): void => undefined
    let mentreSceglie = (): void => undefined
    const elenco = [
        { id: 'viaggio', title: 'Viaggio a Matera', metadata: {} },
        { id: 'sessione-codice', title: 'Sito della pizzeria', metadata: { codice: true } },
    ]
    const porta: TalosPortaDelTocco = {
        bloccata: () => stato.bloccata,
        pronta: async () => {
            fatti.push('pronta')
            await Promise.resolve()
            stato.elencoPronto = true
            durantePronta()
        },
        chat: () => stato.elencoPronto ? elenco : [],
        chiediUscita: (meta, prosegui, resta) => {
            fatti.push(`chiede ${meta.kind} ${meta.id} «${meta.title}»`)
            if (stato.resta) resta?.()
            else prosegui()
        },
        senzaTitolo: () => 'Nuova chat',
        scegli: async (id) => {
            fatti.push(`apre ${id}`)
            mentreSceglie()
        },
        entra: () => { fatti.push('entra') },
        vai: async (path) => { fatti.push(`va ${path}`) },
    }
    return {
        fatti, stato, tocco: createTalosToccoNotifica(porta),
        quandoPronta: (fn: () => void) => { durantePronta = fn },
        quandoSceglie: (fn: () => void) => { mentreSceglie = fn },
    }
}
const VIAGGIO = talosRottaDellaChat('viaggio')

describe('il tocco su una notifica', () => {
    it('TOCCO-01 ad app chiusa aspetta l’elenco delle chat e poi apre QUELLA chat', async () => {
        const { fatti, tocco } = scena()
        await tocco.segui(VIAGGIO)
        expect(fatti).toEqual(['pronta', 'chiede open viaggio «Viaggio a Matera»', 'entra', 'apre viaggio', 'va /'])
    })

    it('TOCCO-02 col PIN non apre e non legge niente; allo sblocco segue la stessa rotta, una volta sola', async () => {
        const { fatti, stato, tocco } = scena({ bloccata: true })
        await tocco.segui(VIAGGIO)
        await tocco.sbloccata()
        expect(fatti).toEqual([])
        stato.bloccata = false
        await tocco.sbloccata()
        await tocco.sbloccata()
        expect(fatti).toEqual(['pronta', 'chiede open viaggio «Viaggio a Matera»', 'entra', 'apre viaggio', 'va /'])
    })

    it('TOCCO-03 se il blocco scatta mentre l’elenco si carica, la rotta aspetta lo sblocco', async () => {
        const { fatti, stato, tocco, quandoPronta } = scena()
        quandoPronta(() => { stato.bloccata = true })
        await tocco.segui(VIAGGIO)
        expect(fatti).toEqual(['pronta'])
        quandoPronta(() => undefined)
        stato.bloccata = false
        await tocco.sbloccata()
        expect(fatti.slice(1)).toEqual(['pronta', 'chiede open viaggio «Viaggio a Matera»', 'entra', 'apre viaggio', 'va /'])
    })

    it('TOCCO-04 chi resta nella chat temporanea resta dov’è: niente chat, niente pagina, niente ritorno dopo', async () => {
        const { fatti, tocco } = scena({ resta: true })
        await tocco.segui(VIAGGIO)
        await tocco.sbloccata()
        expect(fatti).toEqual(['pronta', 'chiede open viaggio «Viaggio a Matera»'])
    })

    it('TOCCO-05 una sessione del Codice o una chat cancellata non si aprono come chat', async () => {
        for (const id of ['sessione-codice', 'cancellata']) {
            const { fatti, tocco } = scena()
            await tocco.segui(talosRottaDellaChat(id))
            expect(fatti).toEqual(['pronta', 'entra', 'va /'])
        }
    })

    it('TOCCO-06 una pagina che non è una chat non aspetta l’elenco, ma aspetta il PIN', async () => {
        const { fatti, stato, tocco } = scena({ bloccata: true })
        await tocco.segui('/research/r1')
        expect(fatti).toEqual([])
        stato.bloccata = false
        await tocco.sbloccata()
        expect(fatti).toEqual(['entra', 'va /research/r1'])
    })

    it('TOCCO-07 di due tocchi vale l’ultimo, anche se il primo stava ancora caricando', async () => {
        const { fatti, tocco } = scena()
        const primo = tocco.segui(VIAGGIO)
        await tocco.segui('/research/r2')
        await primo
        expect(fatti).toEqual(['pronta', 'entra', 'va /research/r2'])
    })

    it('TOCCO-09 il blocco che arriva mentre la chat si apre non fa perdere la destinazione', async () => {
        const { fatti, stato, tocco, quandoSceglie } = scena()
        quandoSceglie(() => { stato.bloccata = true })
        await tocco.segui(VIAGGIO)
        expect(fatti).not.toContain('va /')
        quandoSceglie(() => undefined)
        stato.bloccata = false
        await tocco.sbloccata()
        expect(fatti.slice(-2)).toEqual(['apre viaggio', 'va /'])
    })

    it('TOCCO-08l’app collega le strade vere: caricamento, domanda della chat temporanea, chat apribili, sblocco', () => {
        const app = readFileSync(resolve(__dirname, '../../../src/App.vue'), 'utf8')
        const dal = app.indexOf('talosToccoDellaApp(chatController, requestExit, t, router')
        expect(dal).toBeGreaterThan(0)
        expect(app.slice(dal, dal + 220)).toContain('() => locked.value')
        const sblocco = app.slice(app.indexOf('async function onUnlocked'), app.indexOf('// Debt S2: FLAG_SECURE'))
        expect(sblocco.indexOf('sbloccata()')).toBeGreaterThan(sblocco.indexOf('retryPersistence()'))
    })

    it('TOCCO-09 un fornitore che non risponde non tiene fermo il tocco: basta l’archivio delle chat', async () => {
        const fatti: string[] = []
        const chat = { state: { persistenceStatus: 'ready' }, history: [{ id: 'viaggio', title: 'Viaggio a Matera' }], retryPersistence: async () => { fatti.push('riprova') } }
        const controllore = {
            init: () => new Promise<void>(() => { fatti.push('init') }),
            archivio: Promise.resolve(),
            chat,
            sessionLifecycle: { selectSession: async (id: string) => { fatti.push(`apre ${id}`) } },
        }
        const tocco = talosToccoDellaApp(controllore as never, (_meta, prosegui) => { prosegui() }, ((k: string) => k) as never,
            { push: async () => { fatti.push('va') } } as never, () => false, () => { fatti.push('entra') })
        void tocco.segui(VIAGGIO)
        await new Promise((fatto) => { setTimeout(fatto, 20) })
        expect(fatti).toEqual(['init', 'entra', 'apre viaggio', 'va'])
    })

    it('TOCCO-10 con la domanda aperta un secondo tocco non lascia a metà la risposta', async () => {
        const fatti: string[] = []
        let rispondi = (): void => undefined
        const tocco = createTalosToccoNotifica({
            bloccata: () => false, pronta: async () => undefined, chat: () => [{ id: 'viaggio', title: 'Viaggio a Matera' }],
            chiediUscita: (_meta, prosegui) => { fatti.push('chiede'); rispondi = prosegui },
            senzaTitolo: () => 'Nuova chat', scegli: async (id) => { fatti.push(`apre ${id}`) },
            entra: () => { fatti.push('entra') }, vai: async (path) => { fatti.push(`va ${path}`) },
        })
        const primo = tocco.segui(VIAGGIO)
        await new Promise((fatto) => { setTimeout(fatto, 5) })
        await tocco.segui(VIAGGIO)
        rispondi()
        await primo
        expect(fatti).toEqual(['chiede', 'entra', 'apre viaggio', 'va /'])
    })
})
