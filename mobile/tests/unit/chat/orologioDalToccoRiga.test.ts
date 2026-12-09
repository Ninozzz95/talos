// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import TalosMobileLocalMetricsRow from '@/components/chat/TalosMobileLocalMetricsRow.vue'
import type { TalosLocalGenerationMetrics } from '@/lib/chat/providers/localTrace'
import { useSettingsStore, __resetSettingsStoreForTests } from '@/stores/settings'

/**
 * ⭐⭐ 0.1.52, riga 282, cura 6 — il numero «dal tocco» arriva sullo schermo.
 *
 * Stessa regola degli altri tempi della riga: di serie si vede solo «token al
 * secondo»; i tempi compaiono con «Mostra dettagli tecnici». Il numero dal tocco
 * va PRIMO, perché è quello vissuto (apertura del modello compresa).
 */
vi.mock('@capacitor/preferences', () => {
    const memoria = new Map<string, string>()
    return {
        Preferences: {
            get: vi.fn(async ({ key }: { key: string }) => ({ value: memoria.get(key) ?? null })),
            set: vi.fn(async ({ key, value }: { key: string, value: string }) => { memoria.set(key, value) }),
        },
    }
})
vi.mock('@capacitor/core', () => ({ Capacitor: { Plugins: {} } }))

const MISURA: TalosLocalGenerationMetrics = {
    traceId: 't1',
    finishedAt: 1_757_500_000_000,
    firstVisibleMs: 24_200,
    fromTouchMs: 76_000,
    tokensPerSecond: 9.69,
    msPerToken: 103.2,
    producedTokens: 42,
    promptTokens: 120,
    prefillMs: 300,
    engineFirstTokenMs: 24_000,
}

const monta = (misure: TalosLocalGenerationMetrics) =>
    mount(TalosMobileLocalMetricsRow, { props: { misure }, global: { mocks: {} } })

describe('cura 6 — la riga dice il tempo dal tocco', () => {
    beforeEach(() => { __resetSettingsStoreForTests() })

    it('TOCCO-RIGA-01 con i dettagli accesi: «76.0 s from your tap to the first word», PRIMA del tempo al primo token', async () => {
        await useSettingsStore().setShell({ debug_diagnostics: true })
        const testo = monta(MISURA).text()
        expect(testo).toContain('76.0 s from your tap to the first word')
        expect(testo.indexOf('from your tap')).toBeLessThan(testo.indexOf('to first token'))
        expect(testo).toContain('24.2 s to first token')
    })

    it('TOCCO-RIGA-02 AL CONTRARIO: di serie (dettagli spenti) non compare', () => {
        expect(monta(MISURA).text()).not.toContain('from your tap')
    })

    it('TOCCO-RIGA-03 AL CONTRARIO: null o assente (misure salvate prima della 0.1.52) — nessun pezzo, nessuno zero', async () => {
        await useSettingsStore().setShell({ debug_diagnostics: true })
        expect(monta({ ...MISURA, fromTouchMs: null }).text()).not.toContain('from your tap')
        const { fromTouchMs: _tolto, ...vecchia } = MISURA
        expect(monta(vecchia).text()).not.toContain('from your tap')
    })

    it('TOCCO-RIGA-04 sopravvive al ricaricamento, e un valore di forma sbagliata scarta la misura', async () => {
        window.localStorage.clear()
        vi.resetModules()
        const trace = await import('@/lib/chat/providers/localTrace')
        const legame = await import('@/components/chat/useTalosLocalMetrics')
        legame.talosAggiornaMisureDeiMessaggi([])
        legame.talosAggiornaMisureDeiMessaggi([{ id: 'u1', role: 'user' }] as never)
        trace.talosRegistraMisuraLocale({ ...MISURA, finishedAt: Date.now() })
        legame.talosAggiornaMisureDeiMessaggi([{ id: 'u1', role: 'user' }, { id: 'a1', role: 'assistant' }] as never)
        vi.resetModules()
        const dopo = await import('@/components/chat/useTalosLocalMetrics')
        expect(dopo.talosMisureDelMessaggio('a1')?.fromTouchMs).toBe(76_000)

        window.localStorage.setItem('talos.misure-locali.v1', JSON.stringify({
            a1: { ...MISURA, fromTouchMs: 'lento' },
        }))
        vi.resetModules()
        const rotta = await import('@/components/chat/useTalosLocalMetrics')
        expect(rotta.talosMisureDelMessaggio('a1')).toBeNull()
    })
})
