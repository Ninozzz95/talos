// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import { TALOS_APPROVAZIONI_R4, ripresaDellaCartaR4 } from '@/lib/harness/r4/approvazioniPonte'
import { TALOS_METADATA_APPROVAZIONE } from '@/lib/harness/r4/approvazioneChiave'
import { TALOS_METADATA_SENZA_CARTA } from '@/lib/harness/r4/senzaCartaChiave'

/**
 * Tablet, 31/12/2026: the app was closed with an approval card open. The engine closes that request as stopped, and on reopening
 * the card was a dead line: no word on what happened, no way back. Nothing restarts on its own; one tap asks again.
 */
const FERMATA = { approvato: false, motivo: 'fermato' }

function monta(esito: Record<string, unknown>, ponte: Record<string, unknown> = {}, voce: Record<string, unknown> = {}) {
    const riprendi = vi.fn(async () => undefined)
    const w = mount(TalosCodiceR4Approvazione, {
        props: { voce: { requestId: 'q1', azione: { tipo: 'shell', comando: 'npm test' }, esito, ...voce } as never },
        global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { politica: () => ({ permessi: null, perAttrezzo: {} }), leggiPolitica: async () => {}, rispondi: vi.fn(), riprendibile: () => true, riprendi, ...ponte } } },
    })
    return { w, riprendi, pulsante: () => w.find('[data-parte="chiedi-di-nuovo"]') }
}

describe('a card closed by the stop can be asked again', () => {
    it('RC-01 it says the request was not run, and one tap asks again, once', async () => {
        const { w, riprendi, pulsante } = monta(FERMATA)
        expect(w.text()).toContain('npm test')
        expect(w.find('[data-parte="non-eseguita"]').exists()).toBe(true)
        expect(riprendi).not.toHaveBeenCalled()
        void pulsante().trigger('click')
        await pulsante().trigger('click')
        expect(riprendi).toHaveBeenCalledTimes(1)
    })

    it('RC-02 a No of the person, an approved request, a sub-agent card or a turn that moved on have no button', () => {
        expect(monta({ approvato: false }).pulsante().exists()).toBe(false)
        expect(monta({ approvato: true }).pulsante().exists()).toBe(false)
        expect(monta(FERMATA, {}, { figlia: { id: 'f1' } }).pulsante().exists()).toBe(false)
        expect(monta(FERMATA, { riprendibile: () => false }).pulsante().exists()).toBe(false)
        expect(monta(FERMATA, { riprendibile: undefined, riprendi: undefined }).pulsante().exists()).toBe(false)
    })

    it('RC-03 only the last request of the turn, with no message of the person after it, and only if the turn can resume', async () => {
        const carta = (requestId: string) => ({ role: 'assistant', metadata: { [TALOS_METADATA_APPROVAZIONE]: { requestId } } })
        const messaggi = ref<unknown[]>([{ role: 'user', metadata: {} }, carta('q1'), carta('q2'), { role: 'system', metadata: {} }])
        const riprendibile = ref(true)
        const riprendi = vi.fn(async () => undefined)
        const ponte = ripresaDellaCartaR4(() => ({ messaggi, riprendibile, riprendi }) as never)
        expect([ponte.riprendibile('q1'), ponte.riprendibile('q2')]).toEqual([false, true])
        riprendibile.value = false
        expect(ponte.riprendibile('q2')).toBe(false)
        riprendibile.value = true
        messaggi.value = [...messaggi.value, { role: 'user', metadata: {} }]
        expect(ponte.riprendibile('q2')).toBe(false)
        expect(ripresaDellaCartaR4(() => null).riprendibile('q2')).toBe(false)
        await ponte.riprendi()
        expect(riprendi).toHaveBeenCalledTimes(1)
    })

    it('RC-04 another turn, an answer or a tool that ran after the card: nothing to ask again', () => {
        const carta = { role: 'system', run_id: 'r1', metadata: { [TALOS_METADATA_APPROVAZIONE]: { requestId: 'q1' } } }
        const chiusura = (run_id: string | null) => ({ role: 'system', run_id, metadata: {} })
        const prova = (...dopo: unknown[]) => ripresaDellaCartaR4(() => ({
            messaggi: { value: [{ role: 'user', run_id: 'r1', metadata: {} }, { role: 'assistant', run_id: 'r1', metadata: {} }, carta, ...dopo] },
            riprendibile: { value: true }, riprendi: async () => undefined,
        }) as never).riprendibile('q1')
        // The app closed on the card: only the lines that close that same turn.
        expect([prova(), prova(chiusura('r1')), prova(chiusura('r1'), chiusura(null))]).toEqual([true, true, true])
        // The turn was resumed and the command ran.
        expect(prova(chiusura('r1'), { role: 'assistant', run_id: 'r2', metadata: {} }, chiusura('r2'))).toBe(false)
        // Resumed, and stopped before a word.
        expect(prova(chiusura('r1'), chiusura('r2'))).toBe(false)
        // Same turn, but a tool ran without a card, or the answer went on.
        expect(prova({ role: 'system', run_id: 'r1', metadata: { [TALOS_METADATA_SENZA_CARTA]: {} } })).toBe(false)
        expect(prova({ role: 'assistant', run_id: 'r1', metadata: {} }, chiusura('r1'))).toBe(false)
    })
})
