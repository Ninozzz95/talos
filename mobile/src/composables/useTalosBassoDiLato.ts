import { ref, type Ref } from 'vue'

/**
 * UI-161 (owner decisions 250 and 253, row 23): a phone lying sideways is only 360-411 points tall, and the list header alone
 * took ~320, so the list showed 0-1 rows. This gate says "phone lying sideways" so the list header can switch to its two-row form.
 *
 * It follows the SCREEN, not the window (cure C1 of 05/11): a `(orientation: landscape) and (max-height: 30rem)` media query follows
 * the window, so on a phone held upright the open keyboard made it "landscape and short", and `rem` grows with large system text,
 * so a tablet in landscape could match. Here: `screen.orientation.type` starts with `landscape` AND the short side of the screen is
 * at most 480 CSS px (phones 360-411, tablets 600 and up; screen CSS px change neither with the keyboard nor with the text size).
 * Rotation flips it live through `screen.orientation` `change`; a runtime without `screen.orientation` keeps today's header.
 * Module-scoped singleton, like `useTalosTabletLayout`: repeated calls must not stack listeners.
 *
 * Row 26 (follow-up A and A2, idea of f6671390f/a7983934a, never merged): a foldable that unfolds or folds changes the screen with
 * NO orientation event, so the window `resize` recomputes too. Split screen and pop-up windows shrink only the WINDOW (the screen
 * stays the whole display), and an upright phone in the top half (~411x440) had the same 0-1 rows: a window at most 480 CSS px
 * tall (`innerHeight`, px, so system text size does not move it) is low as well. The keyboard is the one thing that shrinks the
 * window and must change nothing: on Android it opens only for a focused typing field, so while one has focus the window is not
 * read again; when it lets go, the window is read at once if it is at least as tall as before the keyboard, otherwise at the next
 * `resize` (the keyboard closing), so tapping away while the keyboard slides down never flashes the low header.
 */
export const TALOS_BASSO_DI_LATO_LATO_CORTO_MASSIMO_PX = 480

export interface TalosBassoDiLato {
    diLato: Ref<boolean>
}

let singleton: TalosBassoDiLato | null = null
let staccaAscoltatori: (() => void) | null = null

const INPUT_SENZA_TASTIERA = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'])

/** The focused element (through open shadow roots) takes the soft keyboard: text input, textarea, contenteditable, or a frame we cannot see into. */
export function talosFuocoConTastiera(doc: Document): boolean {
    let el: Element | null = doc.activeElement
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
    if (!el) return false
    const tag = el.tagName
    if (tag === 'TEXTAREA' || tag === 'IFRAME') return true
    if (tag === 'INPUT') return !INPUT_SENZA_TASTIERA.has((el as HTMLInputElement).type)
    return el.closest('[contenteditable]:not([contenteditable="false"])') !== null
}

export function useTalosBassoDiLato(): TalosBassoDiLato {
    if (singleton) return singleton
    const diLato = ref(false)
    const finestra = typeof window !== 'undefined' ? window : undefined
    const schermo = finestra?.screen
    const orientamento = schermo?.orientation
    if (finestra && schermo && orientamento && typeof orientamento.type === 'string') {
        const doc = finestra.document
        let finestraBassa = false
        /** `innerHeight` before the keyboard could open; `null` while no typing field has focus. */
        let altezzaPrimaDellaTastiera: number | null = null
        let attesa: ReturnType<typeof setTimeout> | undefined
        const sync = (): void => {
            if (altezzaPrimaDellaTastiera === null && !talosFuocoConTastiera(doc)) {
                finestraBassa = finestra.innerHeight > 0 && finestra.innerHeight <= TALOS_BASSO_DI_LATO_LATO_CORTO_MASSIMO_PX
            }
            const latoCorto = Math.min(schermo.width, schermo.height)
            diLato.value = finestraBassa
                || (orientamento.type.startsWith('landscape') && latoCorto <= TALOS_BASSO_DI_LATO_LATO_CORTO_MASSIMO_PX)
        }
        const suFuoco = (): void => {
            if (altezzaPrimaDellaTastiera === null && talosFuocoConTastiera(doc)) altezzaPrimaDellaTastiera = finestra.innerHeight
        }
        const suSfuocato = (): void => {
            clearTimeout(attesa)
            // focusout comes before the next focusin: look once focus has settled.
            attesa = setTimeout(() => {
                if (talosFuocoConTastiera(doc)) return
                const prima = altezzaPrimaDellaTastiera
                altezzaPrimaDellaTastiera = null
                if (prima === null || finestra.innerHeight >= prima) sync()
            }, 0)
        }
        // Opened with a typing field already focused: the window is not read until it lets go (today's header meanwhile).
        sync()
        orientamento.addEventListener?.('change', sync)
        finestra.addEventListener('resize', sync)
        finestra.addEventListener('focusin', suFuoco)
        finestra.addEventListener('focusout', suSfuocato)
        staccaAscoltatori = () => {
            clearTimeout(attesa)
            orientamento.removeEventListener?.('change', sync)
            finestra.removeEventListener('resize', sync)
            finestra.removeEventListener('focusin', suFuoco)
            finestra.removeEventListener('focusout', suSfuocato)
        }
    }
    singleton = { diLato }
    return singleton
}

/** Test-only: remove every listener and drop the singleton so each test installs its own device. */
export function __resetTalosBassoDiLatoForTests(): void {
    staccaAscoltatori?.()
    staccaAscoltatori = null
    singleton = null
}
