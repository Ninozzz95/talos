import { afterEach, beforeEach } from 'vitest'

/*
 * The tests that mount `public/harness-ui/app.js` in jsdom (`window.eval`) leave the bundle's timers behind. One that fires after
 * Vitest has torn jsdom down throws «document is not defined», and Vitest exits with 1 although every test passed (public CI of
 * 12/12/2026 and PR 128-129). The 60 ms wait of 1109b5b75 covers the 40 ms scroll of a new row, not a toast (3.3 s) nor the run
 * clock (every second).
 *
 * Call it once, right after the imports: `afterEach` hooks run last-registered first, so this one closes the test, after the
 * bundle's own `__talosHarnessDestroy`. Timers armed inside node_modules stay with their owner: jsdom would wait forever for an
 * animation frame whose timer somebody else cleared.
 */
type Maniglia = ReturnType<typeof setTimeout>

// line 3 of the stack is the caller of setTimeout (0 the message, 1 daLibreria, 2 the wrapper below)
const daLibreria = (): boolean => /node_modules[\\/]/u.test((new Error().stack ?? '').split('\n')[3] ?? '')

export function pulisciTimerDelBundle(): void {
    const armati = new Set<Maniglia>()
    let veri: { timeout: typeof setTimeout, intervallo: typeof setInterval } | null = null

    beforeEach(() => {
        const timeout = globalThis.setTimeout
        const intervallo = globalThis.setInterval
        veri = { timeout, intervallo }
        globalThis.setTimeout = ((fatto: (...a: unknown[]) => void, ms?: number, ...resto: unknown[]) => {
            if (daLibreria()) return timeout(fatto, ms, ...resto)
            const id: Maniglia = timeout((...a: unknown[]) => { armati.delete(id); fatto(...a) }, ms, ...resto)
            armati.add(id)
            return id
        }) as typeof setTimeout
        globalThis.setInterval = ((fatto: (...a: unknown[]) => void, ms?: number, ...resto: unknown[]) => {
            const id = intervallo(fatto, ms, ...resto)
            if (!daLibreria()) armati.add(id)
            return id
        }) as typeof setInterval
    })

    afterEach(() => {
        for (const id of armati) clearTimeout(id) // in Node it clears intervals too
        armati.clear()
        if (!veri) return
        globalThis.setTimeout = veri.timeout
        globalThis.setInterval = veri.intervallo
        veri = null
    })
}
