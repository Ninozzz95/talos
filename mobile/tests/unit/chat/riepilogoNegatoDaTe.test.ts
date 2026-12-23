// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createTalosI18n } from '@/i18n'
import TalosMobileRiepilogoPassi from '@/components/chat/TalosMobileRiepilogoPassi.vue'
import { __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'
import {
    talosFraseDellaPillola, talosPassiDelCodice, talosPassiDelRiepilogo, talosTitoloDelPasso, type TalosVoceDelCodice,
} from '@/lib/chat/riepilogoDeiPassi'
import type { TalosAttrezzoDelGiro, TalosVoceDelBlocco } from '@/lib/chat/sequenzaDelTurno'

/*
 * Pad, 19/12/2026 (prova dei porti, 08:48): the person said NO to a command on the card and the turn's pill said «Ran a command 1»;
 * the steps sheet said «completed» on that step. The kernel's no (`TESTO_DEL_NO`, talosHarness.mjs:759) is read as `non-eseguita`
 * (`esitoAttrezzoR4.ts`), but the summary only knew `errore`/`interrotta`: a denied step was a command that ran. Now a denied step
 * says «Command: denied by you» (the Processes words, `processi.process.deniedByYou`) in the title, the pill and the sheet, the
 * Code page reads the no from the result text, and the pill never counts it as «ran».
 */
const NO = 'DECLINED. The person said no to this. Do not ask again for it, by a card or a question, unless the person brings it up. Go on without it, or say in one line what you can do instead. The command was not run.'
const t = (chiave: string, valori?: Record<string, string | number>) => `${chiave}${valori ? ` ${JSON.stringify(valori)}` : ''}`
const parola = (nome: string) => ({ shell: 'Command', leggi: 'Read file' } as Record<string, string>)[nome]

function attrezzo(name: string, comando: string, esito: TalosAttrezzoDelGiro['esito'] | undefined, contenuto: string): TalosVoceDelBlocco {
    return {
        tipo: 'attrezzo',
        riga: {
            inCorso: false,
            attrezzo: { name, detail: comando, ...(esito ? { esito } : {}), argomenti: { comando, percorso: comando }, risultato: { contenuto } },
        },
    } as unknown as TalosVoceDelBlocco
}
const negato = attrezzo('shell', 'git status --short', 'non-eseguita', NO)
const eseguito = (comando = 'echo ciao') => attrezzo('shell', comando, undefined, 'exit 0 [sandbox: shell]\nciao')
const voce = (esito: string | null, altro: Partial<TalosVoceDelCodice> = {}): TalosVoceDelCodice => ({
    nome: 'shell', bersaglio: 'git status --short', argomenti: '', esito, problema: false, file: null, ...altro,
})

describe('a step the person denied is never «ran a command»', () => {
    it('RND-01 chat: the title says «Command: denied by you», in English and in Italian, never «Ran a command»', () => {
        const [passo] = talosPassiDelRiepilogo([negato])
        expect(passo!.negato).toBe(true)
        expect(passo!.nonRiuscito).toBe(false)
        expect(talosTitoloDelPasso(passo!, t, 'Command', 'en')).toBe('Command: denied by you')
        expect(talosTitoloDelPasso(passo!, t, 'Comando', 'it')).toBe('Comando: negato da te')
        expect(talosTitoloDelPasso(passo!, t, undefined, 'en')).toBe('shell: denied by you')
        const [fatto] = talosPassiDelRiepilogo([eseguito()])
        expect(fatto!.negato).toBeUndefined()
        expect(talosTitoloDelPasso(fatto!, t, 'Command', 'en')).toBe('riepilogo.eseguitoComando')
    })

    it('RND-02 pill: the denied step is the bold title and is never counted among the commands that ran', () => {
        const solo = talosFraseDellaPillola(talosPassiDelRiepilogo([negato]), t, parola, 'en')
        expect(solo).toMatchObject({ forte: 'Command: denied by you', resto: '', falliti: 0 })
        // two ran, then the no: the bold is the no (not «Ran 2 commands»), the two that ran stay in the words
        const dopo = talosFraseDellaPillola(talosPassiDelRiepilogo([eseguito(), eseguito('ls'), negato]), t, parola, 'en')
        expect(dopo.forte).toBe('Command: denied by you')
        expect(dopo.resto).toContain('riepilogo.pillolaComandiMolti {"n":2}')
        // the no, then a read: the words never say a command ran
        const prima = talosFraseDellaPillola(talosPassiDelRiepilogo([negato, attrezzo('leggi', 'a.txt', undefined, 'testo')]), t, parola, 'en')
        expect(`${prima.forte}${prima.resto}`).not.toContain('pillolaComandi')
        // one ran and one denied: one command, not two
        const una = talosFraseDellaPillola(talosPassiDelRiepilogo([negato, eseguito()]), t, parola, 'en')
        expect(una.forte).toBe('riepilogo.eseguitoComando')
        expect(una.resto).toBe('')
    })

    it('RND-03 Code page: the no in the result text is `non-eseguita` and denied, even with the page’s problem flag', () => {
        for (const problema of [false, true]) {
            const [passo] = talosPassiDelCodice([voce(NO, { problema })])
            expect(passo!.esito, String(problema)).toBe('non-eseguita')
            expect(passo!.negato).toBe(true)
            expect(passo!.nonRiuscito).toBe(false)
            expect(talosTitoloDelPasso(passo!, t, 'Command', 'en')).toBe('Command: denied by you')
        }
        expect(talosFraseDellaPillola(talosPassiDelCodice([voce(NO, { problema: true })]), t, parola, 'en').falliti).toBe(0)
    })

    it('RND-04 a security refusal stays a failure; a test not run is not «denied by you»', () => {
        const [rifiuto] = talosPassiDelCodice([voce('REFUSED. The command is not allowed.', { problema: true })])
        expect(rifiuto!.esito).toBe('errore')
        expect(rifiuto!.negato).toBeUndefined()
        const [prova] = talosPassiDelRiepilogo([attrezzo('prova', 'npm test', 'non-eseguita', 'NOT RUN: no test suite')])
        expect(prova!.negato).toBeUndefined()
        // the no only counts at the head of the text
        const [citato] = talosPassiDelRiepilogo([attrezzo('shell', 'echo', 'non-eseguita', `exit 0\n${NO}`)])
        expect(citato!.negato).toBeUndefined()
        // a step still running is never denied
        const vivo = { ...negato, riga: { ...(negato as { riga: object }).riga, inCorso: true } } as TalosVoceDelBlocco
        expect(talosPassiDelRiepilogo([vivo])[0]!.negato).toBeUndefined()
    })
})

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
afterEach(() => {
    while (montate.length) montate.pop()!.unmount()
    __resetTalosOverlayBackForTests()
    document.body.replaceChildren()
})

describe('the steps sheet on a denied step', () => {
    it('RND-05 the open step says «denied by you», never «completed»; its row title says it too', async () => {
        const host = document.createElement('div')
        document.body.appendChild(host)
        const w = mount(TalosMobileRiepilogoPassi, { props: { passi: talosPassiDelCodice([voce(NO, { problema: true }), voce('exit 0\nok')]) }, attachTo: host })
        montate.push(w)
        await flushPromises()
        const righe = [...document.querySelectorAll('[data-testid="talos-riepilogo-passo"]')] as HTMLElement[]
        expect(righe[0]!.querySelector('.talos-riepilogo-passo__titolo')!.textContent).toContain('denied by you')
        expect(righe[0]!.querySelector('[data-testid="talos-riepilogo-avviso"]')).toBeNull()
        ;(righe[0]!.querySelector('button') as HTMLElement).click()
        await flushPromises()
        const stato = document.querySelector('[data-testid="talos-riepilogo-stato"]') as HTMLElement
        expect(stato.textContent).toBe('denied by you')
        expect(stato.dataset.tono).toBe('negato')
        ;(document.querySelector('[data-testid="talos-riepilogo-indietro"]') as HTMLElement | null)?.click()
        await flushPromises()
    })
})
