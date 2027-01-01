/**
 * Who is using the engine inside the app, so that it can rest when nobody is (owner, 31/12/2026: battery). Small on purpose: it ships
 * in the first load. The decision to stop is in `riposoR4.ts`, loaded only once the engine is on. The engine of a paired PC never
 * passes from here.
 */
export interface RiposoInAttoR4 {
    /** Starts the engine again and waits for its port; it never throws (the call that follows says what is wrong). */
    riaccendi(): Promise<void>
    /** Somebody has already asked for the engine again (`talosR4Pronto`). */
    richiesto: boolean
}

export const usoR4 = {
    /** Grows at every use: a check that finds it changed gives up. */
    tocco: 0,
    /** When the last use began or ended (ms). */
    alle: 0,
    /** Uses that are not over: requests, a whole chat turn, the Code screen in view. */
    inCorso: 0,
    /** The stop in progress: every use waits for it. */
    spegnimento: null as Promise<void> | null,
    /** The engine was stopped by the rest, not by a failure: the next use starts it. */
    spento: null as RiposoInAttoR4 | null,
}

export function segnaUsoR4(): void {
    usoR4.tocco += 1
    usoR4.alle = Date.now()
}

/** The engine is needed until the returned function is called (once is enough, more do nothing). */
export function tieniR4(): () => void {
    segnaUsoR4()
    usoR4.inCorso += 1
    let lasciato = false
    return () => {
        if (lasciato) return
        lasciato = true
        usoR4.inCorso -= 1
        segnaUsoR4()
    }
}

/** The engine is needed for as long as this work lasts, also when it fails. */
export async function mentreUsaR4<T>(lavoro: () => Promise<T>): Promise<T> {
    const lascia = tieniR4()
    try {
        return await lavoro()
    } finally {
        lascia()
    }
}

/** The same, but only while the app is in view: behind, an idle screen does not keep the engine on. */
export function tieniInVistaR4(): () => void {
    let lascia: (() => void) | null = null
    const guarda = (): void => {
        if (document.visibilityState === 'visible') lascia ??= tieniR4()
        else { lascia?.(); lascia = null }
    }
    guarda()
    document.addEventListener('visibilitychange', guarda)
    return () => {
        document.removeEventListener('visibilitychange', guarda)
        lascia?.()
        lascia = null
    }
}

/**
 * One call to the engine. It counts as use for as long as it lasts, waits for a stop in progress and starts the engine again if it
 * was resting: whoever writes in that moment waits a little longer, and the call leaves once. `lettura`: a mere reading made while
 * the app is behind (the event stream of a screen that sees it drop) does not wake it; the screen reads again when it is back in view.
 */
export async function conR4<T>(lettura: boolean, chiama: () => Promise<T>): Promise<T> {
    const lascia = tieniR4()
    try {
        if (usoR4.spegnimento) await usoR4.spegnimento
        const riposo = usoR4.spento
        if (riposo) {
            if (lettura && !riposo.richiesto && document.visibilityState !== 'visible') throw new Error('TALOS_R4_SPENTO')
            await riposo.riaccendi()
        }
        return await chiama()
    } finally {
        lascia()
    }
}

/** The engine is on: from now on somebody watches whether it is still needed. */
export function sorvegliaR4(): void {
    if (usoR4.spento) usoR4.spento.richiesto = true
    void import('./riposoR4').then((modulo) => modulo.sorvegliaRiposoR4()).catch(() => undefined)
}
