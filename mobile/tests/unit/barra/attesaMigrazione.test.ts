import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { talosAttesaDellaMigrazione } from '@/lib/barra/attesaMigrazione'

const FERMO = 'Local storage is unavailable: TALOS_DB_MIGRATION_PENDING: your data is safe'

/** The store of the chats: `initialize` never throws, it writes what went wrong in its state. */
function scena(esiti: (string | null)[]) {
    const state = { persistenceError: null as string | null }
    const initialize = vi.fn(async () => { state.persistenceError = esiti.length > 1 ? esiti.shift()! : esiti[0]! })
    const mostrate: (string | null)[] = []
    const ambito = effectScope()
    const attesa = ambito.run(() => talosAttesaDellaMigrazione({ state, initialize }, (frase) => { mostrate.push(frase) }, () => 'apri TALOS'))!
    return { attesa, initialize, mostrate, ambito }
}

describe('the bar while the app still has a migration to finish', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    it('says what to do, retries by itself, and goes on when the journal is gone', async () => {
        const s = scena([FERMO, FERMO, null])
        let finita = false
        const avvio = s.attesa.finita().then(() => { finita = true })

        await vi.advanceTimersByTimeAsync(0)
        expect(s.mostrate).toEqual(['apri TALOS'])
        expect(s.attesa.inCorso.value).toBe(true)
        expect(finita).toBe(false)

        await vi.advanceTimersByTimeAsync(10_000)
        await avvio
        expect(s.initialize).toHaveBeenCalledTimes(3)
        expect(s.mostrate.at(-1)).toBeNull()
        expect(s.attesa.inCorso.value).toBe(false)
    })

    it.each([['no problem', null], ['another problem', 'disk full']])('with %s it neither waits nor speaks', async (_caso, esito) => {
        const s = scena([esito])
        await s.attesa.finita()
        expect(s.initialize).toHaveBeenCalledTimes(1)
        expect(s.mostrate).toEqual([])
    })

    it('stops asking when the bar is closed', async () => {
        const s = scena([FERMO])
        void s.attesa.finita()
        await vi.advanceTimersByTimeAsync(0)
        s.ambito.stop()
        await vi.advanceTimersByTimeAsync(60_000)
        expect(s.initialize).toHaveBeenCalledTimes(1)
    })

    it('the phrase names TALOS in both languages', () => {
        expect(TALOS_EN_MESSAGES.barra.migrationPending).toMatch(/^Open TALOS/)
        expect(TALOS_IT_MESSAGES.barra.migrationPending).toMatch(/^Apri TALOS/)
    })
})
