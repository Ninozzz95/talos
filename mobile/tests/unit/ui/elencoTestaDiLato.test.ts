// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import TalosMobileElencoTesta from '@/components/talos/ui/TalosMobileElencoTesta.vue'
import { __resetTalosTabletLayoutForTests } from '@/composables/useTalosTabletLayout'
import { TALOS_BASSO_DI_LATO_LATO_CORTO_MASSIMO_PX, __resetTalosBassoDiLatoForTests } from '@/composables/useTalosBassoDiLato'
import { installaSchermo, ripristinaSchermo } from '../../helpers/talosSchermoFinto'
import { TALOS_SHEET_MENU_KEY, type TalosSheetMenuHost } from '@/lib/sheetMenu'
import { ref } from 'vue'

/**
 * UI-161 (Tester S3, owner decision 250 «A»): on a phone lying sideways (landscape screen, short side up to 480 CSS px: cure C1) the list header took ~320 of
 * 360-411 points and the list showed 0-1 rows. Sideways the header becomes two rows (title, search, options, «+»; tabs and count),
 * drops the subtitle, sticks under the sheet bar and slides away while scrolling down, coming back as soon as one scrolls up
 * (Material 3 `enterAlwaysScrollBehavior`). Portrait and tablet keep today's header untouched.
 */

const P = 'talos-prova'
const SORGENTE = readFileSync(resolve(__dirname, '../../../src/components/talos/ui/TalosMobileElencoTesta.vue'), 'utf8')
const SCHEDE = [
    { id: 'tutte', label: 'Tutte', count: 5 },
    { id: 'concluse', label: 'Concluse', count: 3 },
] as const

let wrapper: VueWrapper | null = null
let scorritore: HTMLElement | null = null
/**
 * `diLato`: a phone lying sideways (screen 800x360, landscape) or held upright (360x800, portrait); `'assente'`: a runtime with
 * neither `screen.orientation` nor `matchMedia`. The window matches the screen, so the tablet layout stays off (cure C1).
 */
function schermo(diLato: boolean | 'assente'): void {
    if (diLato === 'assente') {
        installaSchermo({ schermo: { larghezza: 800, altezza: 360 }, tipo: null })
        ;(window as unknown as { matchMedia: unknown }).matchMedia = undefined
    } else if (diLato) {
        installaSchermo({ schermo: { larghezza: 800, altezza: 360 }, tipo: 'landscape-primary' })
    } else {
        installaSchermo({ schermo: { larghezza: 360, altezza: 800 }, tipo: 'portrait-primary' })
    }
    __resetTalosTabletLayoutForTests()
    __resetTalosBassoDiLatoForTests()
}

/** A fake station sheet: what it lets a page take in, and what the page told it. */
interface FintoFoglio { host: TalosSheetMenuHost; ospitabile: ReturnType<typeof ref<boolean>>; chiesto: Map<symbol, boolean>; aperture: number }
function fintoFoglio(ospitabile = true): FintoFoglio {
    const f: FintoFoglio = {
        ospitabile: ref(ospitabile),
        chiesto: new Map(),
        aperture: 0,
        host: undefined as unknown as TalosSheetMenuHost,
    }
    f.host = {
        ospitabile: f.ospitabile as TalosSheetMenuHost['ospitabile'],
        ospita(id, dentro) { f.chiesto.set(id, dentro) },
        apriMenu() { f.aperture += 1 },
        etichetta: () => 'Apri il menu',
    }
    return f
}
const chiedeIlMenu = (f: FintoFoglio): boolean => [...f.chiesto.values()].some(Boolean)

function monta(diLato: boolean | 'assente', props: Record<string, unknown> = {}, foglio: FintoFoglio | null = null): VueWrapper {
    schermo(diLato)
    scorritore = document.createElement('div')
    scorritore.style.overflowY = 'auto'
    const ospite = document.createElement('div')
    scorritore.append(ospite)
    document.body.append(scorritore)
    const w: VueWrapper = mount(TalosMobileElencoTesta, {
        attachTo: ospite,
        global: foglio ? { provide: { [TALOS_SHEET_MENU_KEY as symbol]: foglio.host } } : {},
        props: {
            testIdPrefix: P,
            titolo: 'Codice',
            frase: 'Le tue sessioni di codice, qui e sui tuoi computer.',
            nuovaEtichetta: 'Nuova sessione Codice',
            cercaEtichetta: 'Cerca sessioni',
            opzioniEtichetta: 'Opzioni',
            schedeEtichetta: 'Filtra per stato',
            schede: SCHEDE,
            scheda: 'tutte',
            testo: '',
            conteggio: '5 sessioni',
            ...props,
        },
    })
    wrapper = w
    return w
}

async function scorri(a: number): Promise<void> {
    scorritore!.scrollTop = a
    scorritore!.dispatchEvent(new Event('scroll'))
    await nextTick()
}

afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    scorritore?.remove()
    scorritore = null
    ripristinaSchermo()
    __resetTalosTabletLayoutForTests()
    __resetTalosBassoDiLatoForTests()
})

describe('TalosMobileElencoTesta sideways on a phone (UI-161)', () => {
    it('ELENCO-LATO-01 sideways: no subtitle, search on the title row, count on the tabs row, one title and one «+»', () => {
        const w = monta(true)
        const testa = w.get(`[data-testid="${P}-testa"]`)
        expect(testa.attributes('data-di-lato')).toBe('true')
        expect(testa.classes()).toContain('talos-elenco-testa-di-lato')
        expect(w.find(`[data-testid="${P}-subtitle"]`).exists()).toBe(false)
        expect(w.findAll('h1')).toHaveLength(1)
        expect(w.findAll(`[data-testid="${P}-new"]`)).toHaveLength(1)

        const riga1 = w.get(`[data-testid="${P}-testa-riga1"]`)
        expect(riga1.find('h1').text()).toBe('Codice')
        expect(riga1.find(`[data-testid="${P}-search"]`).exists()).toBe(true)
        expect(riga1.find(`[data-testid="${P}-options"]`).exists()).toBe(true)
        expect(riga1.find(`[data-testid="${P}-new"]`).exists()).toBe(true)

        const riga2 = w.get(`[data-testid="${P}-testa-riga2"]`)
        expect(riga2.find(`[data-testid="${P}-filters"]`).exists()).toBe(true)
        expect(riga2.find(`[data-testid="${P}-count"]`).text()).toBe('5 sessioni')
    })

    it('ELENCO-LATO-01b sideways the count and what follows it («Dove») take at most half of the row and can shrink: the tabs keep the rest', () => {
        const w = monta(true)
        const coda = w.get(`[data-testid="${P}-count"]`).element.parentElement!
        expect([...coda.classList]).toEqual(expect.arrayContaining(['min-w-0', 'max-w-1/2']))
        // the count stays on one line: what shrinks is the name of the computer, which already ends with an ellipsis
        expect([...w.get(`[data-testid="${P}-count"]`).element.classList]).toEqual(expect.arrayContaining(['shrink-0', 'whitespace-nowrap']))
    })

    it('ELENCO-LATO-02 portrait: the wrapper has no box and the header is today\'s (subtitle, «+» beside the title)', () => {
        const w = monta(false)
        const testa = w.get(`[data-testid="${P}-testa"]`)
        expect(testa.classes()).toEqual(['contents'])
        expect(testa.attributes('data-di-lato')).toBe('false')
        expect(w.get(`[data-testid="${P}-subtitle"]`).text()).toContain('Le tue sessioni')
        expect(w.get('header').find(`[data-testid="${P}-new"]`).exists()).toBe(true)
        expect(w.find(`[data-testid="${P}-testa-riga1"]`).exists()).toBe(false)
    })

    it('ELENCO-LATO-03 a tablet lying sideways keeps today\'s header', () => {
        const w = monta(true, { tablet: true })
        expect(w.get(`[data-testid="${P}-testa"]`).attributes('data-di-lato')).toBe('false')
        expect(w.find(`[data-testid="${P}-subtitle"]`).exists()).toBe(true)
    })

    it('ELENCO-LATO-04 scrolling down hides it, scrolling up or reaching the top shows it, focus inside shows it', async () => {
        const w = monta(true)
        const testa = () => w.get(`[data-testid="${P}-testa"]`).attributes('data-nascosta')
        expect(testa()).toBe('false')
        await scorri(200)
        expect(testa()).toBe('true')
        await scorri(196)
        expect(testa(), 'a 4-point jitter is not a scroll up').toBe('true')
        await scorri(180)
        expect(testa()).toBe('false')
        await scorri(400)
        expect(testa()).toBe('true')
        w.get(`[data-testid="${P}-search"]`).element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
        await nextTick()
        expect(testa()).toBe('false')
        await scorri(600)
        expect(testa()).toBe('true')
        await scorri(0)
        expect(testa()).toBe('false')
    })

    it('ELENCO-LATO-04b portrait never hides the header while scrolling', async () => {
        const w = monta(false)
        await scorri(400)
        expect(w.get(`[data-testid="${P}-testa"]`).attributes('data-nascosta')).toBe('false')
    })

    it('ELENCO-LATO-03b the tablet side panel (Chats `embedded`) never takes the sideways form, even in a low window', () => {
        const w = monta(true, { incassata: true, nuovaCompatta: 'Nuova' })
        expect(w.get(`[data-testid="${P}-testa"]`).attributes('data-di-lato')).toBe('false')
        expect(w.find(`[data-testid="${P}-testa-riga1"]`).exists()).toBe(false)
        expect(w.find('h1').exists()).toBe(false)
        expect(w.get(`[data-testid="${P}-new"]`).text()).toBe('Nuova')
    })

    it('ELENCO-LATO-05 without screen.orientation (nor matchMedia) the header is today\'s', () => {
        const w = monta('assente')
        expect(w.get(`[data-testid="${P}-testa"]`).attributes('data-di-lato')).toBe('false')
        expect(w.find(`[data-testid="${P}-subtitle"]`).exists()).toBe(true)
    })

    it('ELENCO-LATO-06 the slide respects reduced motion and a hidden header takes no taps or focus', () => {
        expect(TALOS_BASSO_DI_LATO_LATO_CORTO_MASSIMO_PX).toBe(480)
        expect(SORGENTE).toMatch(/\.talos-elenco-testa-di-lato\[data-nascosta="true"\]\s*\{[^}]*visibility:\s*hidden/u)
        expect(SORGENTE).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.talos-elenco-testa-di-lato\s*\{\s*transition:\s*none/u)
    })
})

/**
 * Decision 253 (owner, 05/11 17:45, option A of the 251 mockup): sideways, the sheet's own 64-point row held only the round menu.
 * The round menu moves into the header's first row, before the title, and slides away with it (Material 3 `enterAlwaysScrollBehavior`
 * collapses the navigation icon with the bar). The sheet then draws neither that row nor its scroll bar.
 */
describe('TalosMobileElencoTesta takes in the sheet menu sideways (decision 253)', () => {
    it('ELENCO-LATO-07 sideways in a sheet that allows it: the round menu sits in row 1 before the title and asks the sheet', () => {
        const foglio = fintoFoglio()
        const w = monta(true, {}, foglio)
        const riga1 = w.get(`[data-testid="${P}-testa-riga1"]`)
        const tondo = riga1.get('[data-testid="talos-sheet-menu"]')
        expect(tondo.attributes('aria-label')).toBe('Apri il menu')
        expect(tondo.classes()).toEqual(expect.arrayContaining(['rounded-full', 'min-h-touch', 'min-w-touch']))
        const figli = Array.from(riga1.element.children)
        expect(figli.indexOf(tondo.element)).toBeLessThan(figli.indexOf(riga1.get('h1').element))
        expect(w.get(`[data-testid="${P}-testa"]`).attributes('data-menu-dentro')).toBe('true')
        expect(chiedeIlMenu(foglio)).toBe(true)
    })

    it('ELENCO-LATO-08 tapping the round menu opens the sheet menu', async () => {
        const foglio = fintoFoglio()
        const w = monta(true, {}, foglio)
        await w.get('[data-testid="talos-sheet-menu"]').trigger('click')
        expect(foglio.aperture).toBe(1)
    })

    it('ELENCO-LATO-09 no round menu in portrait, on a tablet, in the tablet panel, outside a sheet or when the sheet shows a back arrow', async () => {
        for (const [diLato, props] of [[false, {}], [true, { tablet: true }], [true, { incassata: true }]] as const) {
            const foglio = fintoFoglio()
            const w = monta(diLato, props, foglio)
            expect(w.find('[data-testid="talos-sheet-menu"]').exists(), JSON.stringify({ diLato, props })).toBe(false)
            expect(chiedeIlMenu(foglio)).toBe(false)
            w.unmount(); wrapper = null; scorritore?.remove()
        }
        const fuori = monta(true)
        expect(fuori.find('[data-testid="talos-sheet-menu"]').exists()).toBe(false)
        expect(fuori.get(`[data-testid="${P}-testa"]`).attributes('data-menu-dentro')).toBe('false')
        fuori.unmount(); wrapper = null; scorritore?.remove()

        const conFreccia = fintoFoglio(false)
        const w = monta(true, {}, conFreccia)
        expect(w.find('[data-testid="talos-sheet-menu"]').exists()).toBe(false)
        expect(chiedeIlMenu(conFreccia)).toBe(false)
        conFreccia.ospitabile.value = true
        await nextTick()
        expect(w.find('[data-testid="talos-sheet-menu"]').exists()).toBe(true)
        expect(chiedeIlMenu(conFreccia)).toBe(true)
    })

    it('ELENCO-LATO-10 leaving the page gives the menu back to the sheet', async () => {
        const foglio = fintoFoglio()
        const w = monta(true, {}, foglio)
        expect(chiedeIlMenu(foglio)).toBe(true)
        w.unmount(); wrapper = null
        expect(chiedeIlMenu(foglio)).toBe(false)
    })

    it('ELENCO-LATO-11 with the menu inside, the header sticks at the top under the system bar band and slides by its own height', () => {
        // The sheet body already pads the system bar band (`padding-top: env(safe-area-inset-top)`), and a sticky offset counts
        // from the scroller's padding edge: the header sticks at 0, or the band would be counted twice.
        expect(SORGENTE).toMatch(/\.talos-elenco-testa-di-lato\[data-menu-dentro="true"\]\s*\{[^}]*top:\s*0;/u)
        expect(SORGENTE).toMatch(/\.talos-elenco-testa-di-lato\[data-menu-dentro="true"\]\[data-nascosta="true"\]\s*\{[^}]*transform:\s*translateY\(calc\(-100% - env\(safe-area-inset-top, 0px\)\)\)/u)
    })

    it('ELENCO-LATO-12 under the sheet bar the sticky offset adds only what the body padding does not already clear', () => {
        // Measured in Chromium (e2e, 11/12): with `top: calc(4rem + env(...))` the header stuck at scroller + 52 px padding + 64 px,
        // 64 px below its own place, and at rest it covered the first chat row. Bar 4rem minus body padding 3.25rem = 0.75rem.
        expect(SORGENTE).toMatch(/\.talos-elenco-testa-di-lato\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0\.75rem;/u)
        expect(SORGENTE).not.toMatch(/\.talos-elenco-testa-di-lato\s*\{[^}]*top:\s*calc\(4rem/u)
        // Sliding away still clears the whole bar above the padding edge: its own height, the bar and the system band.
        expect(SORGENTE).toMatch(/\.talos-elenco-testa-di-lato\[data-nascosta="true"\]\s*\{[^}]*translateY\(calc\(-100% - 4rem - env\(safe-area-inset-top, 0px\)\)\)/u)
    })

    it('ELENCO-LATO-13 at rest the header already sits where it sticks, so it never covers the first band title («Yesterday»)', () => {
        // Measured in Chromium at 844x390 (28/12): sticky pushed the header 12 px down at rest, over a list laid out without those 12 px.
        const regola = (selettore: string) => SORGENTE.split(`\n${selettore} {`)[1]?.split('}')[0] ?? ''
        const valore = (testo: string, nome: string) => testo.match(new RegExp(`(?:^|\\s)${nome}: ([^;]+);`, 'u'))?.[1]
        for (const selettore of ['.talos-elenco-testa-di-lato', '.talos-elenco-testa-di-lato[data-menu-dentro="true"]']) {
            const top = valore(regola(selettore), 'top')
            expect(top).toBeDefined()
            expect(valore(regola(selettore), 'margin-top')).toBe(top)
        }
    })
})
