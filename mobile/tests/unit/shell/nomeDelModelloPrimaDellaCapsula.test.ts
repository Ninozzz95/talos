// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

/*
 * Giudice v2245 (19/11), giro piccolo della barra del telefono. Sotto la barra scorre la testa di ogni risposta: a sinistra
 * l'orb e «Talos», a destra «modello · ora». Prima finivano SOTTO la pillola del menu e la capsula, e accanto restava un pezzo
 * di nome tagliato a metà lettera («ge»). Ora la barra dice quanto spazio occupa (due variabili sulla radice) e la testa se lo
 * toglie dai lati. In B6 il nome lungo passa sotto l’autore, intero, nello spazio sicuro tra i comandi.
 * jsdom non impagina: qui si provano la misura, la struttura e le regole; la resa vera si guarda sul Pad.
 */
const finto = (name: string) => ({ __esModule: true, default: { name, render: () => null } })
vi.mock('@/components/shell/TalosMobileNotificationBell.vue', () => finto('TalosMobileNotificationBell'))
vi.mock('@/components/updates/TalosMobileUpdateSignal.vue', () => finto('TalosMobileUpdateSignal'))
vi.mock('@/components/shell/TalosMobileDownloadRing.vue', () => finto('TalosMobileDownloadRing'))
vi.mock('@/components/shell/TalosMobileChatOptionsMenu.vue', () => finto('TalosMobileChatOptionsMenu'))

import TalosMobileImmersiveChrome from '@/components/shell/TalosMobileImmersiveChrome.vue'
import TalosMobileMessageList from '@/components/chat/TalosMobileMessageList.vue'

const radice = () => document.documentElement.style
const css = readFileSync(resolve(__dirname, '..', '..', '..', 'src', 'components', 'chat', 'talosCalmMessages.css'), 'utf8')
// tutte le regole con quel selettore esatto, una dopo l'altra
const regola = (selettore: string) => css.split('\n').filter((r) => r.startsWith(`${selettore} {`)).join('\n')

/**
 * `riquadro` = dove sta la barra: sul telefono tutto lo schermo, sul tablet il riquadro della chat a destra del pannello.
 * `tastoDestra` = bordo destro del tasto di sinistra (pillola del menu sul telefono, «indietro» sul tablet).
 */
function geometria(tastoDestra: number, capsulaSinistra: number, larghezza: number, riquadroSinistra = 0) {
    Object.defineProperty(window, 'innerWidth', { value: larghezza, configurable: true })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const id = this.getAttribute('data-testid')
        const x = id === 'talos-shell-menu' || id === 'talos-chat-back' ? { left: riquadroSinistra + 12, right: tastoDestra }
            : id === 'talos-immersive-actions' ? { left: capsulaSinistra, right: larghezza - 12 }
                : id === 'talos-mobile-immersive-chrome' ? { left: riquadroSinistra, right: larghezza } : { left: 0, right: 0 }
        return { ...x, top: 40, bottom: 88, width: x.right - x.left, height: 48, x: x.left, y: 40, toJSON: () => x } as DOMRect
    })
}

const VARIABILI = ['--talos-barra-sinistra', '--talos-barra-destra', '--talos-barra-larghezza']
const pubblicate = () => VARIABILI.map((v) => radice().getPropertyValue(v))

afterEach(() => {
    vi.restoreAllMocks()
    for (const v of VARIABILI) radice().removeProperty(v)
})

describe('la barra del telefono dice quanto spazio prende', () => {
    it('sul telefono pubblica il bordo destro della pillola del menu e quanto occupa la capsula, con un margine', async () => {
        geometria(60, 254, 411)
        const w = mount(TalosMobileImmersiveChrome, { props: { activeTitle: 'Chat', busy: false, canGoIncognito: false } })
        await flushPromises()
        // telefono: gli stessi numeri del giro piccolo 1 (la barra copre tutto lo schermo, il riquadro parte da 0)
        expect(pubblicate()).toEqual(['68px', '161px', '411px'])
        w.unmount()
        expect(pubblicate()).toEqual(['', '', ''])
    })
    it('giudice v2261: sul tablet misura il tasto «indietro» e la pillola ⋯ dal bordo del riquadro della chat, non dello schermo', async () => {
        // pannello largo 400 a sinistra: «indietro» finisce a 452, la pillola ⋯ comincia a 1136, schermo 1200
        geometria(452, 1136, 1200, 400)
        const w = mount(TalosMobileImmersiveChrome, { props: { activeTitle: 'Chat', busy: false, canGoIncognito: false, hideMenu: true, hideAppActions: true, showBack: true } })
        await flushPromises()
        expect(pubblicate()).toEqual(['60px', '68px', '800px'])
        w.unmount()
        expect(pubblicate()).toEqual(['', '', ''])
    })
    it('al contrario: sul tablet senza chat aperta (niente «indietro») a sinistra non si toglie niente', async () => {
        geometria(452, 1136, 1200, 400)
        const w = mount(TalosMobileImmersiveChrome, { props: { activeTitle: 'Chat', busy: false, canGoIncognito: false, hideMenu: true, hideAppActions: true, showBack: false } })
        await flushPromises()
        expect(pubblicate()).toEqual(['0px', '68px', '800px'])
        w.unmount()
    })
})

describe('la testa della risposta si toglie lo spazio della barra', () => {
    it('«Talos» e il nome stanno fra la pillola e la capsula: i due lati della testa usano le variabili della barra', () => {
        const testa = regola('.assistant-header')
        expect(testa).toMatch(/padding-inline:[^;]*var\(--talos-barra-sinistra, 0px\)[^;]*var\(--talos-barra-destra, 0px\)/u)
        // senza barra le variabili mancano e il margine è zero: niente cambia
        expect(testa).toContain('max(0px,')
        // giudice v2261: la colonna si centra nel riquadro della barra (sul tablet non è lo schermo: c'è il pannello)
        expect(testa).toMatch(/--talos-bordo-colonna: calc\(max\(0px, \(var\(--talos-barra-larghezza, 100vw\) - 820px\) \/ 2\) \+ \.75rem\)/u)
    })
    it('giudice, giro 285: il rientro vale solo mentre la testa sta sotto i tasti, a riposo è sul margine del testo', async () => {
        const testa = regola('.assistant-header')
        // i due lati moltiplicati per l'interruttore (0 a riposo, 1 sotto la barra), che segue lo scorrimento oltre il fondo dei tasti
        expect(testa).toMatch(/padding-inline: calc\(var\(--talos-sotto-la-barra\) \* max\(0px,[^;]*calc\(var\(--talos-sotto-la-barra\) \* max\(0px,/u)
        expect(testa).toMatch(/animation-timeline: view\(block var\(--talos-barra-fondo, 0px\) 0px\); animation-range: exit 0% exit 100%;/u)
        // senza linee del tempo l'animazione da 1 ms resta a 1: il rientro di prima, mai una testa sotto i tasti
        expect(testa).toMatch(/animation: talos-testa-sotto-la-barra 1ms linear forwards;/u)
        expect(css).toContain("@property --talos-sotto-la-barra { syntax: '<number>'; inherits: false; initial-value: 0; }")
        expect(css).toContain('@keyframes talos-testa-sotto-la-barra { from, to { --talos-sotto-la-barra: 1; } }')
        // la barra pubblica il fondo dei tasti dal bordo alto del suo riquadro: tasti da 40 a 88, riquadro da 40 → 48 px
        geometria(60, 254, 411)
        const w = mount(TalosMobileImmersiveChrome, { props: { activeTitle: 'Chat', busy: false, canGoIncognito: false } })
        await flushPromises()
        expect(radice().getPropertyValue('--talos-barra-fondo')).toBe('48px')
        w.unmount()
        expect(radice().getPropertyValue('--talos-barra-fondo')).toBe('')
    })
    it('al contrario: nel Codice (foto 106) la barra della chat montata sotto non rientra la testa', () => {
        const codice = readFileSync(resolve(__dirname, '..', '..', '..', 'src', 'screens', 'CodiceR4Screen.vue'), 'utf8')
        const scorrimento = codice.slice(codice.indexOf('.talos-codice-r4-scorrimento {'))
        const blocco = scorrimento.slice(0, scorrimento.indexOf('}'))
        for (const v of ['--talos-barra-sinistra', '--talos-barra-destra', '--talos-barra-fondo']) expect(blocco).toContain(`${v}: 0px;`)
    })
    it('B6 lascia il nome su più righe senza ellissi né tagli verticali', () => {
        expect(regola('.talos-meta-riga')).not.toMatch(/max-height:|overflow: hidden/u)
        expect(regola('.talos-meta-nome')).not.toContain('ellipsis')
        expect(regola('.talos-meta-modello')).toContain('overflow-wrap: anywhere')
    })
    it('B6 conserva il nome storico del modello separato dall’ora', async () => {
        const w = mount(TalosMobileMessageList, {
            props: {
                messages: [{ id: 'a1', role: 'assistant', content: 'OK', state: 'persisted', created_at: new Date().toISOString(), model_profile_id: 'locale:gemma', run_id: null, metadata: {} }],
                sending: false,
                modelLabels: { 'locale:gemma': 'gemma-4-E2B-it-Q5_K_M' },
            },
        })
        await vi.dynamicImportSettled()
        await flushPromises()
        const riga = w.get('[data-testid="talos-message-meta"] .talos-meta-riga')
        expect(riga.get('.talos-meta-modello .talos-meta-nome').text()).toBe('gemma-4-E2B-it-Q5_K_M')
        expect(riga.get('.talos-meta-modello').text()).not.toMatch(/ago|now/u)
        expect(riga.get('.talos-meta-tempo').text()).toMatch(/^(just now|\d+[mhd] ago)$/u)
        expect(w.get('.talos-autore').text()).toBe('Talos')
        w.unmount()
    })
    it('B6 in Codice senza ora evita separatori vuoti, mantiene lo stato e protegge le cartelle locali', async () => {
        const base = { role: 'assistant' as const, content: 'OK', created_at: '', run_id: null, metadata: {} }
        const w = mount(TalosMobileMessageList, {
            props: {
                messages: [
                    { ...base, id: 'm1', model_profile_id: 'remoto', state: 'persisted' },
                    { ...base, id: 'm2', model_profile_id: '/cartella/privata/modello.gguf', state: 'failed' },
                    { ...base, id: 'm3', model_profile_id: null, state: 'persisted' },
                ],
                modelLabels: { remoto: 'Qwen3 Coder 480B A35B Instruct' },
                sending: false,
            },
        })
        await vi.dynamicImportSettled()
        const righe = w.findAll('.talos-meta-riga')
        expect(righe[0]!.text()).toBe('Qwen3 Coder 480B A35B Instruct')
        expect(righe[1]!.get('.talos-meta-tempo').text()).toBe('failed')
        expect(righe[1]!.get('.talos-meta-nome').text()).toBe('modello')
        expect(righe[2]!.text()).toBe('')
        expect(w.text()).not.toContain('/cartella/')
        w.unmount()
    })
    it('al contrario: un nome corto resta intero e senza modello non c\'è il pezzo del nome', async () => {
        const messaggio = (id: string, model: string | null) => ({ id, role: 'assistant' as const, content: 'OK', state: 'persisted' as const, created_at: new Date().toISOString(), model_profile_id: model, run_id: null, metadata: {} })
        const w = mount(TalosMobileMessageList, {
            props: { messages: [messaggio('a1', 'x:gpt'), messaggio('a2', null)], sending: false, modelLabels: { 'x:gpt': 'GPT' } },
        })
        await vi.dynamicImportSettled()
        await flushPromises()
        const meta = w.findAll('[data-testid="talos-message-meta"]')
        expect(meta[0].get('.talos-meta-nome').text()).toBe('GPT')
        expect(meta[1].find('.talos-meta-modello').exists()).toBe(false)
        w.unmount()
    })
})
