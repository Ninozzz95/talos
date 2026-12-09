// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'

/*
 * ⭐⭐⭐ N13 (owner 02/10/2026, con la foto dal Pad) — mentre la risposta arriva, la riga «Ricerca sul web…» stava SOPRA il
 * «Ragionamento». Deve stare SOTTO il ragionamento del suo giro, o sotto il testo scritto tra una chiamata e l'altra.
 */
const mock = vi.hoisted(() => ({
    state: null as unknown as Record<string, unknown>,
    toolActivity: { value: [] as Array<{ name: string; detail: string | null }> },
}))
vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({
        chat: { state: mock.state, activeSession: { value: { id: 's1', title: 'A' } } },
        toolActivity: mock.toolActivity,
    }),
}))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({ state: { shell: { streaming_animation: 'typewriter' } } }),
}))

import TalosMobileStreamingReply from '@/components/chat/TalosMobileStreamingReply.vue'

function monta(stato: Record<string, unknown>, attivi: Array<{ name: string; detail: string | null }>) {
    mock.state = reactive({ sending: true, streamingText: null, streamingReasoning: null, streamingConfini: null, streamingSessionId: 's1', ...stato })
    mock.toolActivity = reactive({ value: attivi })
    return mount(TalosMobileStreamingReply)
}

/** Ragionamento (R), righe degli attrezzi (A), la pillola del riepilogo (P), nell'ordine del documento. */
function ordine(w: ReturnType<typeof monta>): string[] {
    // 22/10/2026 (owner: «ragionamento dentro il gruppo»): le righe a vista una per una, non i contenitori
    // ⭐ 08/12/2026 (riepilogo dei passi): i passi del turno sono UNA pillola; righe e ragionamenti fra i passi stanno nel pannello
    return [...w.element.querySelectorAll('[data-testid="talos-reasoning-block"], [data-voce="attrezzo"], [data-testid="talos-riepilogo-pillola"]')].map((nodo) =>
        nodo.matches('[data-voce="attrezzo"]') ? 'A' : nodo.matches('[data-testid="talos-riepilogo-pillola"]') ? 'P' : 'R')
}

/** I titoli dei passi nel pannello del riepilogo, dopo il tocco sulla pillola. */
async function passiDelFoglio(w: ReturnType<typeof monta>): Promise<string[]> {
    await w.get('[data-testid="talos-riepilogo-pillola"]').trigger('click')
    await vi.dynamicImportSettled()
    await flushPromises()
    return [...document.querySelectorAll('[data-testid="talos-riepilogo-passo"] .talos-riepilogo-passo__titolo')].map((titolo) => titolo.textContent ?? '')
}

describe('N13 — l’ordine mentre la risposta arriva', () => {
    it('SEQ-LIVE-01 la riga dell’attrezzo sta SOTTO il ragionamento del suo giro, ed è «in corso»', async () => {
        const attivi = [{ name: 'web_search', detail: 'meteo Messina' }]
        const w = monta({
            streamingReasoning: 'Cerco il meteo.',
            streamingConfini: [{ testo: 0, ragionamento: 'Cerco il meteo.'.length, attrezzi: attivi }],
        }, attivi)
        await vi.waitFor(() => expect(w.find('[data-segmento="attrezzi"]').exists()).toBe(true))
        await vi.dynamicImportSettled()
        await flushPromises()
        // il ragionamento che apre il giro sta nel pannello, prima del passo; la pillola è viva e dice il passo in corso
        expect(ordine(w)).toEqual(['P'])
        expect(w.get('[data-testid="talos-tool-activity"] [data-testid="talos-riepilogo-pillola"]').attributes('data-vivo')).toBe('true')
        expect(w.get('[data-testid="talos-tool-activity"]').text()).toContain('Searching the web…')
        expect(w.text()).not.toContain('web_search')
        expect(await passiDelFoglio(w)).toEqual(['Cerco il meteo.', 'Searching the web…'])
        w.unmount()
    })

    it('SEQ-LIVE-02 col ragionamento del giro dopo, la riga resta in mezzo e non è più «in corso»', async () => {
        const attivi = [{ name: 'web_search', detail: 'meteo Messina' }]
        const w = monta({
            streamingReasoning: 'Cerco il meteo.La pagina dice pioggia.',
            streamingConfini: [{ testo: 0, ragionamento: 'Cerco il meteo.'.length, attrezzi: attivi }],
        }, attivi)
        await vi.waitFor(() => expect(w.find('[data-segmento="attrezzi"]').exists()).toBe(true))
        await flushPromises()
        await vi.dynamicImportSettled()
        await flushPromises()
        expect(ordine(w)).toEqual(['P', 'R'])
        // Il ragionamento vivo è solo quello del giro nuovo: il primo sta nel pannello del riepilogo, non si ripete.
        const blocchi = w.findAll('[data-testid="talos-reasoning-block"]')
        expect(blocchi).toHaveLength(1)
        expect(blocchi[0]!.text()).not.toContain('Cerco il meteo.')
        expect(w.find('[data-testid="talos-tool-activity"]').exists()).toBe(false)
        expect(w.find('[data-testid="talos-tool-trail"]').exists()).toBe(true)
    })

    // ⛔ SEQ-REG-PAD-01 (Pad, 11/10/2026): il modello locale ha chiesto un attrezzo senza nome e la riga «in corso» era vuota.
    it('SEQ-LIVE-03 un attrezzo senza nome non disegna una riga vuota, né nei giri né fra quelli in corso', async () => {
        const w = monta({
            streamingReasoning: 'Cerco.',
            streamingConfini: [{ testo: 0, ragionamento: 'Cerco.'.length, attrezzi: [{ name: '', detail: null }] }],
        }, [{ name: '', detail: null }])
        await vi.waitFor(() => expect(w.find('[data-testid="talos-reasoning-block"]').exists()).toBe(true))
        await flushPromises()
        expect(w.find('[data-segmento="attrezzi"]').exists()).toBe(false)

        const w2 = monta({}, [{ name: ' ', detail: null }, { name: 'web_search', detail: 'meteo Messina' }])
        await vi.waitFor(() => expect(w2.find('[data-segmento="attrezzi"]').exists()).toBe(true))
        await vi.dynamicImportSettled()
        await flushPromises()
        // un passo solo nella pillola: quello senza nome non conta
        expect(w2.get('[data-testid="talos-riepilogo-conteggio"]').text()).toBe('1')
        expect(w2.get('[data-segmento="attrezzi"]').text()).toContain('Searching the web…')
    })
})
