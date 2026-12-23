// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createTalosI18n } from '@/i18n'
import TalosMobileAttivitaDelTurno from '@/components/chat/TalosMobileAttivitaDelTurno.vue'
import { __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'
import {
    talosApprovazioneInAttesa, talosFraseDellaPillola, talosPassiDelRiepilogo, talosTitoloDelPasso,
} from '@/lib/chat/riepilogoDeiPassi'
import type { TalosVoceDelBlocco } from '@/lib/chat/sequenzaDelTurno'

/*
 * Giudice 19/12/2026 11:20: while the permission card waited for the person's yes, the turn's pill already said «Ran a command».
 * On `ApprovalRequested` the part already said (with the call's row, still without a result) becomes a saved message and the card
 * comes under it (`eventiR4.ts`, K3-AP1): the saved row is not «in progress», so it read as done. Nothing ran: the step now says
 * «Command: waiting for your yes» / «Comando: in attesa del tuo sì» in the pill and the sheet, until the card is answered.
 */
const t = (chiave: string, valori?: Record<string, string | number>) => `${chiave}${valori ? ` ${JSON.stringify(valori)}` : ''}`
const parola = (nome: string) => ({ shell: 'Command', leggi: 'Read file' } as Record<string, string>)[nome]
const riga = (name: string, detail: string, risultato?: string): TalosVoceDelBlocco => ({
    tipo: 'attrezzo',
    riga: { inCorso: false, attrezzo: { name, detail, argomenti: { comando: detail }, ...(risultato !== undefined ? { risultato: { contenuto: risultato } } : {}) } },
} as unknown as TalosVoceDelBlocco)
const inAttesa = { metadata: { approvazione: { requestId: 'r1', azione: { tipo: 'shell', comando: 'git status' }, esito: null } } }
const decisa = { metadata: { approvazione: { requestId: 'r1', azione: { tipo: 'shell', comando: 'git status' }, esito: { approvato: true, ambito: null, motivo: null } } } }

describe('a step whose card waits for the yes is never «ran a command»', () => {
    it('RIA-01 only a card still unanswered counts; a decided card, a plan or nothing do not', () => {
        expect(talosApprovazioneInAttesa([inAttesa])).toBe(true)
        expect(talosApprovazioneInAttesa([decisa])).toBe(false)
        expect(talosApprovazioneInAttesa([{ metadata: { piano: { esito: null } } }])).toBe(false)
        expect(talosApprovazioneInAttesa([{}])).toBe(false)
        expect(talosApprovazioneInAttesa([])).toBe(false)
    })

    it('RIA-02 the step without a result waits; the one that already ran keeps its words', () => {
        const passi = talosPassiDelRiepilogo([riga('shell', 'ls', 'exit 0\na'), riga('shell', 'git status')], [], true)
        expect(passi[0]!.inAttesa).toBeUndefined()
        expect(passi[1]!.inAttesa).toBe(true)
        expect(passi[1]!.nonRiuscito).toBe(false)
        expect(talosTitoloDelPasso(passi[1]!, t, 'Command', 'en')).toBe('Command: riepilogo.inAttesaDelTuoSi')
        expect(talosTitoloDelPasso(passi[1]!, t, undefined, 'en')).toBe('shell: riepilogo.inAttesaDelTuoSi')
        expect(talosTitoloDelPasso(passi[0]!, t, 'Command', 'en')).toBe('riepilogo.eseguitoComando')
        // no card waiting: the same row is a plain step, as before
        expect(talosPassiDelRiepilogo([riga('shell', 'git status')])[0]!.inAttesa).toBeUndefined()
        // a step still live is never «waiting»
        const vivo = { tipo: 'attrezzo', riga: { inCorso: true, attrezzo: { name: 'shell', detail: 'x' } } } as unknown as TalosVoceDelBlocco
        expect(talosPassiDelRiepilogo([vivo], [], true)[0]!.inAttesa).toBeUndefined()
    })

    it('RIA-03 the pill: the waiting step is the bold title and is never counted among the commands that ran', () => {
        const solo = talosFraseDellaPillola(talosPassiDelRiepilogo([riga('shell', 'git status')], [], true), t, parola, 'en')
        expect(solo).toMatchObject({ forte: 'Command: riepilogo.inAttesaDelTuoSi', resto: '', falliti: 0 })
        const dopo = talosFraseDellaPillola(talosPassiDelRiepilogo([riga('shell', 'ls', 'exit 0'), riga('shell', 'pwd', 'exit 0'), riga('shell', 'git status')], [], true), t, parola, 'en')
        expect(dopo.forte).toBe('Command: riepilogo.inAttesaDelTuoSi')
        expect(dopo.resto).toContain('riepilogo.pillolaComandiMolti {"n":2}')
        const uno = talosFraseDellaPillola(talosPassiDelRiepilogo([riga('shell', 'ls', 'exit 0'), riga('shell', 'git status')], [], true), t, parola, 'en')
        expect(uno.resto).toContain('riepilogo.pillolaComandiUno')
        expect(uno.resto).not.toContain('pillolaComandiMolti')
    })
})

type Composer = { mergeLocaleMessage(locale: string, messages: object): void, locale: { value: string } }
let lingua = 'en'
beforeAll(async () => {
    const global = (await createTalosI18n()).global as unknown as Composer
    const { TALOS_IT_MESSAGES } = await import('@/i18n/locales/it')
    global.mergeLocaleMessage('it', TALOS_IT_MESSAGES)
    lingua = global.locale.value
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
async function pronto() {
    await vi.dynamicImportSettled()
    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()
}
const SALVATA = [{ tipo: 'attrezzi', attrezzi: [{ name: 'shell', detail: 'git status', argomenti: JSON.stringify({ comando: 'git status' }) }] }]
async function monta(carte: object[], locale: 'en' | 'it') {
    ((await createTalosI18n()).global as unknown as Composer).locale.value = locale
    const w = mount(defineComponent({ setup: () => () => h('div', [h(TalosMobileAttivitaDelTurno, { riepilogo: true, salvata: SALVATA, testo: '', carte })]) }), { attachTo: document.body })
    montate.push(w)
    await pronto()
    return w
}

describe('the real path: the saved part with the card under it', () => {
    it('RIA-04 the pill and the sheet say «waiting for your yes» in English and «in attesa del tuo sì» in Italian', async () => {
        const w = await monta([inAttesa], 'en')
        const pillola = w.get('[data-testid="talos-riepilogo-pillola"]')
        expect(pillola.text()).toContain('waiting for your yes')
        expect(pillola.text()).not.toContain('Ran a command')
        ;(pillola.element as HTMLElement).click()
        await pronto()
        ;(document.querySelector('[data-testid="talos-riepilogo-passo"] button') as HTMLElement).click()
        await pronto()
        const stato = document.querySelector('[data-testid="talos-riepilogo-stato"]') as HTMLElement
        expect(stato.textContent).toBe('waiting for your yes')
        expect(stato.dataset.tono).toBe('attesa')
        while (montate.length) montate.pop()!.unmount()
        __resetTalosOverlayBackForTests()
        document.body.replaceChildren()
        const it_ = await monta([inAttesa], 'it')
        expect(it_.get('[data-testid="talos-riepilogo-pillola"]').text()).toContain('in attesa del tuo sì')
    })

    it('RIA-05 THE OTHER WAY: once the card is answered, the step no longer waits', async () => {
        const w = await monta([decisa], 'en')
        expect(w.get('[data-testid="talos-riepilogo-pillola"]').text()).not.toContain('waiting for your yes')
    })
})
