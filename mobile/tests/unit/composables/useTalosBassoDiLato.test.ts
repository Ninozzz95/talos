// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTalosBassoDiLato, __resetTalosBassoDiLatoForTests } from '@/composables/useTalosBassoDiLato'
import { apriCampo, installaSchermo, ridimensiona, ripristinaSchermo, ruota, type SchermoFinto } from '../../helpers/talosSchermoFinto'

/**
 * UI-161 cure C1 (Desktop review 05/11, decisions 250 and 253): «phone lying sideways» follows the SCREEN, not the window.
 * A media query on the window went wrong twice: (1) on a phone held upright the open keyboard makes the window landscape
 * and short, so the list header switched to its sideways form while typing; (2) `rem` grows with large system text, so a
 * tablet in landscape could match. The rule: `screen.orientation.type` starts with `landscape` AND the short side of the
 * screen, `min(screen.width, screen.height)`, is at most 480 CSS px (phones 360-411, tablets 600 and up). Live on the
 * `change` event of `screen.orientation`; a runtime without `screen.orientation` keeps today's header (false).
 *
 * Each device below also installs a `matchMedia` that answers like a real browser for its window, so a gate that still read
 * the window would be caught.
 */

function diLato(d: SchermoFinto): boolean {
    installaSchermo(d)
    __resetTalosBassoDiLatoForTests()
    return useTalosBassoDiLato().diLato.value
}

afterEach(() => {
    ripristinaSchermo()
    __resetTalosBassoDiLatoForTests()
})

describe('useTalosBassoDiLato follows the screen, not the window (UI-161 C1)', () => {
    it('BDL-01 a phone held upright with the keyboard open (window 360x300) stays false', () => {
        expect(diLato({ schermo: { larghezza: 360, altezza: 800 }, tipo: 'portrait-primary', finestra: { larghezza: 360, altezza: 300 }, tastiera: true })).toBe(false)
        expect(diLato({ schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary', finestra: { larghezza: 411, altezza: 380 }, testo: 1.3, tastiera: true })).toBe(false)
    })

    it('BDL-02 a phone lying sideways (screen 800x360, landscape-primary) is true, keyboard, large text and unswapped sides included', () => {
        expect(diLato({ schermo: { larghezza: 800, altezza: 360 }, tipo: 'landscape-primary' })).toBe(true)
        expect(diLato({ schermo: { larghezza: 914, altezza: 411 }, tipo: 'landscape-secondary', finestra: { larghezza: 914, altezza: 180 }, testo: 1.3, tastiera: true })).toBe(true)
        // A WebView that keeps reporting the screen in its natural (portrait) sides: the short side is still 360.
        expect(diLato({ schermo: { larghezza: 360, altezza: 800 }, tipo: 'landscape-primary', finestra: { larghezza: 800, altezza: 360 } })).toBe(true)
    })

    it('BDL-03 a tablet lying sideways (screen 1280x800) is false, with text 1.3x, the largest text 2x, the keyboard open or unswapped sides', () => {
        expect(diLato({ schermo: { larghezza: 1280, altezza: 800 }, tipo: 'landscape-primary', finestra: { larghezza: 1280, altezza: 752 }, testo: 1.3 })).toBe(false)
        expect(diLato({ schermo: { larghezza: 1280, altezza: 800 }, tipo: 'landscape-primary', finestra: { larghezza: 1280, altezza: 752 }, testo: 2 })).toBe(false)
        expect(diLato({ schermo: { larghezza: 1280, altezza: 800 }, tipo: 'landscape-primary', finestra: { larghezza: 1280, altezza: 420 }, testo: 1.3, tastiera: true })).toBe(false)
        // The same tablet in a WebView that keeps its natural sides (800x1280): the short side is still 800.
        expect(diLato({ schermo: { larghezza: 800, altezza: 1280 }, tipo: 'landscape-primary', finestra: { larghezza: 1280, altezza: 752 } })).toBe(false)
    })

    it('BDL-03b the threshold is the short side at most 480 CSS px: 480 is a phone, 481 is not', () => {
        expect(diLato({ schermo: { larghezza: 960, altezza: 480 }, tipo: 'landscape-primary' })).toBe(true)
        expect(diLato({ schermo: { larghezza: 962, altezza: 481 }, tipo: 'landscape-primary' })).toBe(false)
    })

    it('BDL-04 rotating the phone flips it live through the `change` event, with one listener however many callers', () => {
        const d: SchermoFinto = { schermo: { larghezza: 360, altezza: 800 }, tipo: 'portrait-primary' }
        const orientamento = installaSchermo(d)!
        __resetTalosBassoDiLatoForTests()
        const { diLato: stato } = useTalosBassoDiLato()
        expect(useTalosBassoDiLato().diLato).toBe(stato)
        expect(orientamento.ascoltatori).toBe(1)
        expect(stato.value).toBe(false)
        ruota(orientamento, d, 'landscape-primary')
        expect(stato.value).toBe(true)
        ruota(orientamento, d, 'portrait-primary')
        expect(stato.value).toBe(false)
        ruota(orientamento, d, 'landscape-secondary')
        expect(stato.value).toBe(true)
    })

    it('BDL-05 without `screen.orientation` it is false, even in a landscape and short window', () => {
        expect(diLato({ schermo: { larghezza: 800, altezza: 360 }, tipo: null })).toBe(false)
    })
})

/**
 * Row 26 («Seguito A e A2», review 05/11 LOW-1, ported from f6671390f and a7983934a on `agente/mobile-seguito-a`, never merged):
 * - a foldable that unfolds or folds changes the screen with NO orientation event (the type can stay `landscape-primary`), so
 *   the gate also recomputes on the window `resize`;
 * - split screen (and a pop-up window) shrinks only the WINDOW: the screen most likely stays the whole display, so a phone held
 *   upright in the top half (window ~411x440) kept the tall header that leaves 0-1 rows. A window at most 480 CSS px tall is
 *   «low» too, read in px from `innerHeight` (system text size does not move it);
 * - the soft keyboard is the one thing that shrinks the window and must change nothing. On Android it opens only for a focused
 *   field, so while a typing field has focus the window is not read again; when the field lets go, the window is read at once
 *   if it is at least as tall as before the keyboard, otherwise at the next `resize` (the keyboard closing).
 */
function avvia(d: SchermoFinto): { stato: { value: boolean }; orientamento: ReturnType<typeof installaSchermo> } {
    const orientamento = installaSchermo(d)
    __resetTalosBassoDiLatoForTests()
    return { stato: useTalosBassoDiLato().diLato, orientamento }
}

const dopoIlFuoco = () => new Promise<void>((fatto) => setTimeout(fatto, 0))

describe('useTalosBassoDiLato follows folds, split screen and the keyboard (row 26)', () => {
    it('BDL-06 a foldable held sideways: cover screen low, unfolded not, folded again low, with NO orientation event', () => {
        // Galaxy Z Fold cover screen ~882x344 CSS px; unfolded inner screen ~823x707; the type stays landscape-primary.
        const d: SchermoFinto = { schermo: { larghezza: 882, altezza: 344 }, tipo: 'landscape-primary' }
        const { stato, orientamento } = avvia(d)
        expect(stato.value).toBe(true)
        ridimensiona(d, { schermo: { larghezza: 823, altezza: 707 } })
        expect(stato.value).toBe(false)
        ridimensiona(d, { schermo: { larghezza: 882, altezza: 344 } })
        expect(stato.value).toBe(true)
        expect(orientamento!.type).toBe('landscape-primary')
    })

    it('BDL-06b a foldable held upright unfolds into a landscape inner screen: still not low (short side 707)', () => {
        const d: SchermoFinto = { schermo: { larghezza: 344, altezza: 882 }, tipo: 'portrait-primary' }
        const { stato, orientamento } = avvia(d)
        expect(stato.value).toBe(false)
        orientamento!.type = 'landscape-primary'
        ridimensiona(d, { schermo: { larghezza: 823, altezza: 707 } })
        expect(stato.value).toBe(false)
    })

    it('BDL-07 split screen: an upright phone in the top half (window 411x440) is low, back to full screen it is not', () => {
        const d: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary' }
        const { stato } = avvia(d)
        expect(stato.value).toBe(false)
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 440 } })
        expect(stato.value).toBe(true)
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 480 } })
        expect(stato.value).toBe(true)
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 481 } })
        expect(stato.value).toBe(false)
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 914 } })
        expect(stato.value).toBe(false)
    })

    it('BDL-07b split screen on a tablet lying sideways (window 1280x390) is low; two thirds (1280x520) is not; opening the app already split is low', () => {
        const d: SchermoFinto = { schermo: { larghezza: 1280, altezza: 800 }, tipo: 'landscape-primary', finestra: { larghezza: 1280, altezza: 520 } }
        const { stato } = avvia(d)
        expect(stato.value).toBe(false)
        ridimensiona(d, { finestra: { larghezza: 1280, altezza: 390 } })
        expect(stato.value).toBe(true)
        expect(avvia({ schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary', finestra: { larghezza: 411, altezza: 430 } }).stato.value).toBe(true)
    })

    it('BDL-08 the keyboard changes nothing: upright phone and sideways tablet, checked after every event', async () => {
        for (const [schermo, tipo, piena, conTastiera] of [
            [{ larghezza: 411, altezza: 914 }, 'portrait-primary', { larghezza: 411, altezza: 914 }, { larghezza: 411, altezza: 380 }],
            [{ larghezza: 1280, altezza: 800 }, 'landscape-primary', { larghezza: 1280, altezza: 800 }, { larghezza: 1280, altezza: 420 }],
        ] as const) {
            const d: SchermoFinto = { schermo, tipo, finestra: piena }
            const { stato } = avvia(d)
            const campo = apriCampo()
            ridimensiona(d, { finestra: conTastiera })
            expect(stato.value).toBe(false)
            // Tapping elsewhere: the field lets go while the keyboard is still closing (window still short).
            campo.blur()
            ridimensiona(d, { finestra: conTastiera })
            expect(stato.value, 'a resize between the blur and the check').toBe(false)
            await dopoIlFuoco()
            expect(stato.value).toBe(false)
            ridimensiona(d, { finestra: piena })
            expect(stato.value).toBe(false)
            ripristinaSchermo()
        }
    })

    it('BDL-08b a textarea, a contenteditable, a field inside an open shadow root and a frame count as typing; a checkbox does not', async () => {
        const conTastiera = [
            () => document.createElement('textarea'),
            () => { const e = document.createElement('div'); e.setAttribute('contenteditable', 'true'); e.tabIndex = 0; return e },
            () => { const ospite = document.createElement('div'); ospite.tabIndex = -1; return ospite },
            () => document.createElement('iframe'),
        ]
        for (const [i, crea] of conTastiera.entries()) {
            const d: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary' }
            const { stato } = avvia(d)
            const campo = apriCampo(crea)
            if (i === 2) {
                const radice = campo.attachShadow({ mode: 'open' })
                const dentro = document.createElement('input')
                radice.appendChild(dentro)
                dentro.focus()
                expect(document.activeElement).toBe(campo)
            }
            ridimensiona(d, { finestra: { larghezza: 411, altezza: 380 } })
            expect(stato.value, `case ${i}`).toBe(false)
            ripristinaSchermo()
        }
        const d: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary' }
        const { stato } = avvia(d)
        apriCampo(() => Object.assign(document.createElement('input'), { type: 'checkbox' }))
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 440 } })
        expect(stato.value).toBe(true)
        ripristinaSchermo()
        const d2: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary' }
        const { stato: stato2 } = avvia(d2)
        apriCampo(() => { const e = document.createElement('div'); e.setAttribute('contenteditable', 'false'); e.tabIndex = 0; return e })
        ridimensiona(d2, { finestra: { larghezza: 411, altezza: 440 } })
        expect(stato2.value, 'contenteditable="false" takes no keyboard').toBe(true)
    })

    it('BDL-09 resized while typing: low in split screen stays low with the keyboard, and full screen is read once the field lets go', async () => {
        const d: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary', finestra: { larghezza: 411, altezza: 440 } }
        const { stato } = avvia(d)
        expect(stato.value).toBe(true)
        const campo = apriCampo()
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 200 } })
        expect(stato.value).toBe(true)
        // The divider dragged to full screen with the keyboard still up: no flip while typing.
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 560 } })
        expect(stato.value).toBe(true)
        // Back gesture: the keyboard closes (resize while the field still has focus), then the app lets the field go.
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 914 } })
        expect(stato.value).toBe(true)
        campo.blur()
        expect(stato.value).toBe(true)
        await dopoIlFuoco()
        expect(stato.value).toBe(false)
    })

    it('BDL-09b moving from one field to another keeps the keyboard height out, and the first window read waits for the field to let go', async () => {
        const d: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary' }
        const { stato } = avvia(d)
        apriCampo()
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 380 } })
        const secondo = apriCampo(() => document.createElement('textarea'))
        await dopoIlFuoco()
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 380 } })
        expect(stato.value).toBe(false)
        secondo.blur()
        await dopoIlFuoco()
        expect(stato.value).toBe(false)
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 914 } })
        expect(stato.value).toBe(false)
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 440 } })
        expect(stato.value).toBe(true)
    })

    it('BDL-09c opened already split with a field focused: today\'s header until the field lets go, then low', async () => {
        const d: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary', finestra: { larghezza: 411, altezza: 440 }, tastiera: true }
        const { stato } = avvia(d)
        expect(stato.value).toBe(false)
        ;(document.activeElement as HTMLElement).blur()
        await dopoIlFuoco()
        expect(stato.value).toBe(true)
    })

    it('BDL-07c a window not laid out yet (0x0) is not low', () => {
        expect(avvia({ schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary', finestra: { larghezza: 0, altezza: 0 } }).stato.value).toBe(false)
    })

    it('BDL-10 one set of listeners however many callers, none left after the reset (pending check included)', async () => {
        const piu = vi.spyOn(window, 'addEventListener')
        const meno = vi.spyOn(window, 'removeEventListener')
        try {
            const d: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: 'portrait-primary', finestra: { larghezza: 411, altezza: 440 } }
            const { stato, orientamento } = avvia(d)
            expect(stato.value).toBe(true)
            useTalosBassoDiLato()
            useTalosBassoDiLato()
            const messi = piu.mock.calls.map((c) => c[0]).sort()
            expect(messi).toEqual(['focusin', 'focusout', 'resize'])
            expect(orientamento!.ascoltatori).toBe(1)
            const campo = apriCampo()
            campo.blur()
            __resetTalosBassoDiLatoForTests()
            expect(meno.mock.calls.map((c) => c[0]).sort()).toEqual(['focusin', 'focusout', 'resize'])
            for (const [i, c] of piu.mock.calls.entries()) expect(meno.mock.calls.find((m) => m[0] === c[0])?.[1]).toBe(c[1] ?? i)
            expect(orientamento!.ascoltatori).toBe(0)
            // Detached: neither the resize nor the pending check (which would read 914 and flip it) may touch it.
            ridimensiona(d, { finestra: { larghezza: 411, altezza: 914 } })
            await dopoIlFuoco()
            expect(stato.value).toBe(true)
        } finally {
            piu.mockRestore()
            meno.mockRestore()
        }
    })

    it('BDL-11 without screen.orientation a split-screen window changes nothing either (today\'s header)', () => {
        const d: SchermoFinto = { schermo: { larghezza: 411, altezza: 914 }, tipo: null, finestra: { larghezza: 411, altezza: 440 } }
        const { stato } = avvia(d)
        expect(stato.value).toBe(false)
        ridimensiona(d, { finestra: { larghezza: 411, altezza: 300 } })
        expect(stato.value).toBe(false)
    })
})
