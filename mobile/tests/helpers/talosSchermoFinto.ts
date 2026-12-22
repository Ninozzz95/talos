/**
 * UI-161 cure C1: a fake device for jsdom. The SCREEN (`screen.width/height` in CSS px and `screen.orientation`) is what the
 * device is; the WINDOW (`innerWidth/innerHeight`) shrinks with the keyboard; `matchMedia` answers like a real browser would
 * for that window, with `rem` scaled by the system text size. Restore with `ripristinaSchermo()` in `afterEach`.
 */

export interface SchermoFinto {
    /** Screen in CSS px, as the device is held now. */
    schermo: { larghezza: number; altezza: number }
    /** `screen.orientation.type`, or `null` for a runtime without `screen.orientation`. */
    tipo: string | null
    /** Window in CSS px (smaller than the screen when the keyboard is open). Defaults to the screen. */
    finestra?: { larghezza: number; altezza: number }
    /** System text size multiplier: `1rem` in a media query is `16 * testo` px. Defaults to 1. */
    testo?: number
    /** Extra answer of `matchMedia` for queries the window simulation does not know (e.g. the tablet layout). */
    altreQuery?: (query: string) => boolean
    /**
     * Row 26: the window is short because the soft keyboard is up. On Android the keyboard opens only for a focused field, so
     * `installaSchermo` focuses a text field before the gate reads anything. Without it a short window is a short window
     * (split screen, a pop-up window).
     */
    tastiera?: boolean
}

export interface OrientamentoFinto extends EventTarget {
    type: string
    angle: number
    /** How many `change` listeners are attached right now. */
    readonly ascoltatori: number
}

const matchMediaOriginale = typeof window !== 'undefined' ? window.matchMedia : undefined
const PROPRIETA_SCHERMO = ['width', 'height', 'availWidth', 'availHeight', 'orientation'] as const
let finestraOriginale: { larghezza: number; altezza: number } | null = null

/** Evaluates `(orientation: …)`, `(max-height: Nrem|Npx)` and `(min-width: …)`-style features against the fake window. */
function rispondeLaFinestra(query: string, finestra: { larghezza: number; altezza: number }, testo: number): boolean | null {
    const parti = [...query.matchAll(/\(\s*([a-z-]+)\s*:\s*([^)]+?)\s*\)/gu)]
    if (parti.length === 0) return null
    const px = (valore: string): number => {
        const m = /^([\d.]+)(rem|em|px)$/u.exec(valore)
        if (!m) throw new Error(`fake matchMedia does not understand «${valore}»`)
        return m[2] === 'px' ? Number(m[1]) : Number(m[1]) * 16 * testo
    }
    for (const [, nome, valore] of parti) {
        if (nome === 'orientation') {
            const orizzontale = finestra.larghezza > finestra.altezza
            if ((valore === 'landscape') !== orizzontale) return false
        } else if (nome === 'max-height') {
            if (finestra.altezza > px(valore)) return false
        } else if (nome === 'min-height') {
            if (finestra.altezza < px(valore)) return false
        } else if (nome === 'max-width') {
            if (finestra.larghezza > px(valore)) return false
        } else if (nome === 'min-width') {
            if (finestra.larghezza < px(valore)) return false
        } else {
            return null
        }
    }
    return true
}

export function installaSchermo(d: SchermoFinto): OrientamentoFinto | null {
    const testo = d.testo ?? 1
    if (!finestraOriginale) finestraOriginale = { larghezza: window.innerWidth, altezza: window.innerHeight }
    Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => (d.finestra ?? d.schermo).larghezza })
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => (d.finestra ?? d.schermo).altezza })
    const scr = window.screen as unknown as Record<string, unknown>
    Object.defineProperty(scr, 'width', { configurable: true, get: () => d.schermo.larghezza })
    Object.defineProperty(scr, 'height', { configurable: true, get: () => d.schermo.altezza })
    Object.defineProperty(scr, 'availWidth', { configurable: true, get: () => d.schermo.larghezza })
    Object.defineProperty(scr, 'availHeight', { configurable: true, get: () => d.schermo.altezza })

    let orientamento: OrientamentoFinto | null = null
    if (d.tipo !== null) {
        const bersaglio = new EventTarget()
        let conta = 0
        const aggiungi = bersaglio.addEventListener.bind(bersaglio)
        const togli = bersaglio.removeEventListener.bind(bersaglio)
        // `Object.assign` would copy the getter's value once: the count must stay live.
        Object.defineProperty(bersaglio, 'ascoltatori', { configurable: true, get: () => conta })
        orientamento = Object.assign(bersaglio, {
            type: d.tipo,
            angle: d.tipo.startsWith('landscape') ? 90 : 0,
        }) as unknown as OrientamentoFinto
        orientamento.addEventListener = ((tipo: string, fn: EventListenerOrEventListenerObject | null, opz?: unknown) => {
            if (tipo === 'change' && fn) conta += 1
            aggiungi(tipo, fn, opz as AddEventListenerOptions)
        }) as EventTarget['addEventListener']
        orientamento.removeEventListener = ((tipo: string, fn: EventListenerOrEventListenerObject | null, opz?: unknown) => {
            if (tipo === 'change' && fn) conta -= 1
            togli(tipo, fn, opz as EventListenerOptions)
        }) as EventTarget['removeEventListener']
    }
    Object.defineProperty(scr, 'orientation', { configurable: true, get: () => orientamento ?? undefined })
    if (d.tastiera) apriCampo()

    ;(window as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({
        matches: rispondeLaFinestra(query, d.finestra ?? d.schermo, testo) ?? d.altreQuery?.(query) ?? false,
        media: query,
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent: () => false,
    })
    return orientamento
}

/** Rotates the fake device: swaps the screen sides, sets the new type and fires `change` on `screen.orientation`. */
export function ruota(orientamento: OrientamentoFinto, d: SchermoFinto, tipo: string): void {
    const { larghezza, altezza } = d.schermo
    d.schermo = { larghezza: altezza, altezza: larghezza }
    if (d.finestra) d.finestra = { larghezza: d.finestra.altezza, altezza: d.finestra.larghezza }
    orientamento.type = tipo
    orientamento.angle = tipo.startsWith('landscape') ? 90 : 0
    orientamento.dispatchEvent(new Event('change'))
}

/**
 * Row 26: the window changes with NO orientation event (a foldable that unfolds or folds, split screen, a pop-up window
 * dragged, the keyboard). Applies the changes to the fake device and fires `resize` on `window`, nothing else.
 */
export function ridimensiona(d: SchermoFinto, cambi: Partial<Pick<SchermoFinto, 'schermo' | 'finestra'>>): void {
    if (cambi.schermo) d.schermo = cambi.schermo
    if (cambi.finestra) d.finestra = cambi.finestra
    window.dispatchEvent(new Event('resize'))
}

let campiAperti: HTMLElement[] = []

/** Focuses a fresh field (a text `<input>` by default) and returns it; `ripristinaSchermo` removes it. */
export function apriCampo(crea: () => HTMLElement = () => document.createElement('input')): HTMLElement {
    const campo = crea()
    document.body.appendChild(campo)
    campo.focus()
    campiAperti.push(campo)
    return campo
}

export function ripristinaSchermo(): void {
    for (const campo of campiAperti) campo.remove()
    campiAperti = []
    const scr = window.screen as unknown as Record<string, unknown>
    for (const nome of PROPRIETA_SCHERMO) delete scr[nome]
    if (finestraOriginale) {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: finestraOriginale.larghezza })
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: finestraOriginale.altezza })
        finestraOriginale = null
    }
    ;(window as unknown as { matchMedia: unknown }).matchMedia = matchMediaOriginale
}
