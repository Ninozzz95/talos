// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Pad, linea 0.1.53 (foto-0153-linea-r4 31-36): sul tablet «I miei modelli» sta dentro il foglio della stazione
 * (TalosMobileToolSheet, `z-[70]`), e il foglio dal basso della pagina («Annullare il download…?», «Elimina») va in
 * `body` col Teleport a `z-index:60`. Si apriva SOTTO la pagina: velo e pulsanti invisibili, l'annullo impossibile.
 * Lo stesso per l'avviso della pagina (`.lmp-toast`, 61).
 *
 * jsdom non disegna: si montano i componenti veri (la stazione e la pagina), si apre il foglio dell'annullo col suo
 * pulsante, si mette il foglio di stile vero nel documento e si confrontano i piani che il browser userebbe. Tutti e
 * tre stanno al livello di `body`, quindi i loro z-index si confrontano fra loro.
 * Il tetto: sotto al pulsante dei permessi da rivedere (App, `z-[94]`), al foglio del consenso (`z-[95]`) e al blocco
 * dell'app (`z-[120]`), che restano in cima.
 */
vi.mock('@/components/shell/TalosMobileNotificationBell.vue', () => ({
    __esModule: true,
    default: { name: 'TalosMobileNotificationBell', render: () => null },
}))
vi.mock('@/components/shell/TalosMobileDownloadRing.vue', () => ({
    __esModule: true,
    default: { name: 'TalosMobileDownloadRing', render: () => null },
}))

const GB = 1024 ** 3
const state = vi.hoisted(() => ({ value: null as never }))
vi.mock('@/stores/localModels', () => ({
    talosLocalModels: new Proxy({}, { get: (_, key) => (state.value as never)[key] }),
    talosSetBrowseFilters: vi.fn(),
    talosSetBrowseSearchOpen: vi.fn(),
    talosSetBrowseTab: vi.fn(),
    talosSetBrowseWeightBand: vi.fn(),
    talosSetLocalModelSort: vi.fn(),
    talosSearchLocalModels: vi.fn(async () => undefined),
    talosLoadMoreLocalModels: vi.fn(async () => undefined),
    talosOpenModelRepo: vi.fn(async () => undefined),
    talosCloseModelRepo: vi.fn(),
    talosExamineRepo: vi.fn(async () => undefined),
    talosExamineSet: vi.fn(async () => undefined),
    talosDownloadSet: vi.fn(async () => ({ ok: true })),
    talosRefreshDeviceCapacity: vi.fn(async () => undefined),
    talosRefreshLeftovers: vi.fn(async () => undefined),
    talosRefreshHuggingFaceToken: vi.fn(async () => undefined),
    talosLoadLocalCatalogue: vi.fn(async () => undefined),
    talosDescribeModelRepo: vi.fn(async () => null),
    talosSetLocalContext: vi.fn(),
    talosSetLocalKvCacheType: vi.fn(),
}))
const cancel = vi.hoisted(() => vi.fn(async () => ({ ok: true })))
vi.mock('@/stores/modelTransfers', () => ({
    talosPauseManagedModelTransfer: vi.fn(async () => ({ ok: true })),
    talosResumeManagedModelTransfer: vi.fn(async () => ({ ok: true })),
    talosCancelManagedModelTransfer: cancel,
    talosRetainModelTransferObserver: () => () => undefined,
}))
vi.mock('@/services/localEngine', () => ({
    talosLocalEngineStatus: vi.fn(async () => null),
    talosLocalInstalledModels: vi.fn(async () => ({ models: [], unreadable: [] })),
    talosLocalModelDelete: vi.fn(async () => undefined),
}))
vi.mock('@/stores/chatController', async () => {
    const { computed: c } = await import('vue')
    return { useChatController: () => ({ profiles: c(() => []), selectedProfile: c(() => null), selectModel: vi.fn() }) }
})

import TalosMobileToolSheet from '@/components/shell/TalosMobileToolSheet.vue'
import TalosMobileLocalModels from '@/components/talos/models/TalosMobileLocalModels.vue'

const css = readFileSync(resolve(__dirname, '../../../src/components/talos/models/localModelsPage.css'), 'utf8')
const montati: Array<{ unmount: () => void }> = []

afterEach(() => {
    while (montati.length) montati.pop()?.unmount()
    document.body.innerHTML = ''
    document.head.querySelectorAll('style[data-lmp-prova]').forEach((n) => n.remove())
})

function pianoDellaClasse(el: Element): number {
    const piano = [...el.classList].map((c) => /^z-\[(\d+)\]$/.exec(c)?.[1]).find(Boolean)
    expect(piano, `nessun z-[N] su ${el.className}`).toBeTruthy()
    return Number(piano)
}

async function stazioneConAnnullo() {
    const style = document.createElement('style')
    style.setAttribute('data-lmp-prova', '')
    style.textContent = css
    document.head.appendChild(style)
    state.value = reactive({
        query: '', sort: 'downloads', browseFilters: [], browseSearchOpen: false, browseTab: 'installed',
        installedFitsOnly: false, browseProvider: '', browseWeightBand: '', installedQuery: '',
        searching: false, results: [], searchFailure: null, nextCursor: null, loadingMore: false, moreFailure: null,
        repo: null, context: 4096, kvCacheType: 'auto', hasToken: false,
        device: { totalRamBytes: 8 * GB, availableRamBytes: 5 * GB, lowMemoryThresholdBytes: 0, freeStorageBytes: 60 * GB, abiSupported: true, thermal: 'none' },
        catalogue: { state: 'ready', ageDays: null, fromCache: false, refusal: null, recommended: [], rejected: [] },
        transfer: { items: [{
            id: 't1', phase: 'paused', active: true, repo: 'Qwen/Qwen3-ASR-1.7B-GGUF', revision: 'main',
            paths: ['qwen3-asr-1.7b.gguf'], modelName: 'qwen3-asr-1.7b.gguf', haveBytes: 0.17 * GB,
            totalBytes: 1.4 * GB, failure: null, resumable: true, networkBound: true,
        }] },
        leftovers: { items: [], totalBytes: 0 },
    }) as never
    const wrapper = mount(TalosMobileToolSheet, {
        attachTo: document.body,
        props: { title: 'Local models' },
        slots: { default: () => h(TalosMobileLocalModels) },
        global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
    montati.push(wrapper)
    await flushPromises()
    await wrapper.get('[data-testid="talos-lmp-dl-cancel"]').trigger('click')
    await flushPromises()
    return wrapper
}

describe('il foglio della pagina dei modelli sta sopra la stazione che la contiene (Pad 0.1.53)', () => {
    it('«Annullare il download?» si apre sopra il foglio della stazione e sotto ciò che resta in cima', async () => {
        const stazione = await stazioneConAnnullo()
        const foglio = document.body.querySelector('[data-testid="talos-lmp-sheet"]')
        expect(foglio).not.toBeNull()
        const velo = foglio!.parentElement!
        expect(velo.classList.contains('lmp-sheetwrap')).toBe(true)
        // Il velo è figlio di body: il suo z-index gareggia con quello del contenitore della stazione.
        expect(velo.parentElement).toBe(document.body)
        const pianoStazione = pianoDellaClasse(stazione.get('[data-testid="talos-mobile-tool-sheet"]').element.parentElement!)
        const pianoFoglio = Number(getComputedStyle(velo).zIndex)
        expect(pianoFoglio).toBeGreaterThan(pianoStazione)
        expect(pianoFoglio).toBeLessThan(94)
        ;(document.body.querySelector('[data-testid="talos-lmp-dl-confirm-cancel"]') as HTMLButtonElement).click()
        await flushPromises()
        expect(cancel).toHaveBeenCalledWith('t1')
    })

    it('l’avviso della pagina (.lmp-toast, per esempio «Eliminato») sta sopra la stazione e sopra il proprio foglio', async () => {
        await stazioneConAnnullo()
        const avviso = document.createElement('div')
        avviso.className = 'lmp-toast'
        document.body.appendChild(avviso)
        const velo = document.body.querySelector('.lmp-sheetwrap')!
        const pianoAvviso = Number(getComputedStyle(avviso).zIndex)
        expect(pianoAvviso).toBeGreaterThan(pianoDellaClasse(document.querySelector('[data-testid="talos-mobile-tool-sheet"]')!.parentElement!))
        expect(pianoAvviso).toBeGreaterThan(Number(getComputedStyle(velo).zIndex))
        expect(pianoAvviso).toBeLessThan(94)
    })
})
