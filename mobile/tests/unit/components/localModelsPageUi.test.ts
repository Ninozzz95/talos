// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { config, flushPromises, mount } from '@vue/test-utils'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

/**
 * Bozzetto «Modelli locali e Hugging Face» 0.1.52 (approvato 02/12/2026), modo «Proposta».
 *
 * Quello che la pagina mette davanti agli occhi: le due schede, la versione che TALOS sceglie, ciò che non entra in
 * fondo col perché, i fogli dal basso al posto dei menu. Lo store è già provato altrove; qui si prova la pagina.
 */
const GB = 1024 ** 3
const store = vi.hoisted(() => ({
    state: null as never,
    search: vi.fn(async () => undefined),
    open: vi.fn(async () => undefined),
    close: vi.fn(),
    download: vi.fn(async () => ({ ok: true as const })),
    describe: vi.fn(async () => null as unknown),
    setContext: vi.fn(),
    setKv: vi.fn(),
}))

vi.mock('@/stores/localModels', () => ({
    talosLocalModels: new Proxy({}, { get: (_, key) => (store.state as never)[key] }),
    talosSetBrowseFilters: (filters: readonly string[]) => { (store.state as never as { browseFilters: string[] }).browseFilters = [...filters] },
    talosSetBrowseSearchOpen: vi.fn(),
    talosSetBrowseTab: (tab: string) => { (store.state as never as { browseTab: string }).browseTab = tab },
    talosSetBrowseWeightBand: (band: string) => { (store.state as never as { browseWeightBand: string }).browseWeightBand = band },
    talosSetLocalModelSort: (sort: string) => { (store.state as never as { sort: string }).sort = sort },
    talosSearchLocalModels: store.search,
    talosLoadMoreLocalModels: vi.fn(async () => undefined),
    talosOpenModelRepo: store.open,
    talosCloseModelRepo: store.close,
    talosExamineRepo: vi.fn(async () => undefined),
    talosExamineSet: vi.fn(async () => undefined),
    talosDownloadSet: store.download,
    talosRefreshDeviceCapacity: vi.fn(async () => undefined),
    talosRefreshLeftovers: vi.fn(async () => undefined),
    talosRefreshHuggingFaceToken: vi.fn(async () => undefined),
    talosLoadLocalCatalogue: vi.fn(async () => undefined),
    talosDescribeModelRepo: store.describe,
    talosSetLocalContext: store.setContext,
    talosSetLocalKvCacheType: store.setKv,
}))

const transfers = vi.hoisted(() => ({
    pause: vi.fn(async () => ({ ok: true })),
    resume: vi.fn(async () => ({ ok: true })),
    cancel: vi.fn(async () => ({ ok: true })),
}))
vi.mock('@/stores/modelTransfers', () => ({
    talosPauseManagedModelTransfer: transfers.pause,
    talosResumeManagedModelTransfer: transfers.resume,
    talosCancelManagedModelTransfer: transfers.cancel,
    talosRetainModelTransferObserver: () => () => undefined,
}))

const engine = vi.hoisted(() => ({
    installed: [] as { path: string, name: string, bytes: number, modifiedAt: number }[],
    list: vi.fn(),
    remove: vi.fn(async () => undefined),
}))
vi.mock('@/services/localEngine', () => ({
    talosLocalEngineStatus: vi.fn(async () => null),
    talosLocalInstalledModels: engine.list,
    talosLocalModelDelete: engine.remove,
}))

const chat = vi.hoisted(() => ({ selectModel: vi.fn(async () => undefined), setModelVisibility: vi.fn(async () => undefined), selectedId: '' as string, profiles: [] as unknown[] }))
vi.mock('@/stores/chatController', async () => {
    const { computed: c } = await import('vue')
    return {
        useChatController: () => ({
            profiles: c(() => chat.profiles),
            selectedProfile: c(() => (chat.profiles as { id: string }[]).find((p) => p.id === chat.selectedId) ?? null),
            selectModel: chat.selectModel,
            setModelVisibility: chat.setModelVisibility,
            // what the Models hub reads too: its «Local models» tile is checked against this page
            secrets: {},
            profiliCaricati: c(() => true),
            init: vi.fn(async () => undefined),
            selectedProviderModel: c(() => null),
        }),
    }
})

const showChat = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useIngressoRiprendi', () => ({ useMostraLaChat: () => showChat }))

import TalosMobileLocalModels from '@/components/talos/models/TalosMobileLocalModels.vue'
import TalosMobileModelLabHub from '@/components/talos/models/TalosMobileModelLabHub.vue'
import TalosMobileLocalRepoDetail from '@/components/talos/models/TalosMobileLocalRepoDetail.vue'
import TalosModelFitBar from '@/components/talos/models/TalosModelFitBar.vue'
import TalosMobileLocalModelRow from '@/components/talos/models/TalosMobileLocalModelRow.vue'
import { __resetSettingsStoreForTests, useSettingsStore } from '@/stores/settings'
import { handleTalosOverlayBack, talosOverlayBackActive } from '@/composables/useTalosOverlayBack'

const ROOT = '/storage/emulated/0/Android/data/ai.talos.dev/files/models'
const Q2B = `${ROOT}/unsloth/Qwen3.5-2B-GGUF/main/Qwen3.5-2B-Q4_K_M.gguf`
const G1B = `${ROOT}/google/gemma-3-1b-it-qat-q4_0-gguf/main/gemma-3-1b-it-q4_0.gguf`

function device(over: Record<string, unknown> = {}) {
    return {
        totalRamBytes: 8 * GB, availableRamBytes: 5 * GB, lowMemoryThresholdBytes: 300_000_000,
        freeStorageBytes: 60 * GB, abiSupported: true, thermal: 'none',
        memoryBandwidthBytesPerSecond: 60_000_000_000, deviceModel: 'Pixel 9', androidSdk: 36, ...over,
    }
}

function hfModel(id: string, gb: number | null, over: Record<string, unknown> = {}) {
    return {
        id, revision: 'abc', downloads: 530_000, downloadsAllTime: null, likes: 10, gated: false,
        updatedAt: null, task: 'text-generation', gguf: null, siblings: [], hasChatTemplate: true,
        browseVariant: gb === null ? null : {
            quantisation: 'Q4_K_M', paths: ['x-Q4_K_M.gguf'], fileBytes: gb * GB, workingBytes: gb * GB * 1.25,
            sha256: null, source: 'siblings', estimated: false,
        },
        ...over,
    }
}

function set(label: string, gb: number, over: Record<string, unknown> = {}) {
    return {
        label, quantisation: label, paths: [`m-${label}.gguf`], sizes: [gb * GB], totalBytes: gb * GB,
        sha256: ['a'.repeat(64)], incomplete: false, expectedShards: 1, foundShards: 1, security: 'safe',
        examination: { state: 'unread' }, ...over,
    }
}

function baseState(over: Record<string, unknown> = {}) {
    return reactive({
        query: '', sort: 'downloads', browseFilters: [], browseSearchOpen: false, browseTab: 'installed',
        installedFitsOnly: false, browseProvider: '', browseWeightBand: '', installedQuery: '',
        searching: false, results: [], searchFailure: null, nextCursor: null, loadingMore: false, moreFailure: null,
        repo: null, device: device(), context: 4096, kvCacheType: 'auto', hasToken: false,
        catalogue: { state: 'ready', ageDays: null, fromCache: false, refusal: null, recommended: [], rejected: [] },
        transfer: { items: [] },
        leftovers: { items: [], totalBytes: 0 },
        ...over,
    })
}

const montati: Array<{ unmount: () => void }> = []
// Le parole del bozzetto sono in italiano: si prova nella lingua in cui sono state approvate.
const i18n = config.global.plugins[0] as unknown as {
    global: { locale: { value: string }, setLocaleMessage(locale: string, messages: typeof TALOS_IT_MESSAGES): void }
}
const RouterLink = { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' }

beforeEach(() => {
    i18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
    i18n.global.locale.value = 'it'
    engine.installed = []
    engine.list.mockReset().mockImplementation(async () => ({ models: engine.installed, unreadable: [] }))
    engine.remove.mockClear()
    store.search.mockClear()
    store.download.mockClear().mockResolvedValue({ ok: true })
    store.describe.mockReset().mockResolvedValue(null)
    store.open.mockClear()
    transfers.pause.mockClear(); transfers.resume.mockClear(); transfers.cancel.mockClear()
    chat.selectModel.mockClear()
    chat.setModelVisibility.mockClear()
    showChat.mockClear()
    chat.profiles = []
    chat.selectedId = ''
    store.state = baseState() as never
})

afterEach(() => {
    i18n.global.locale.value = 'en'
    while (montati.length) montati.pop()?.unmount()
    document.body.innerHTML = ''
})

async function page() {
    const wrapper = mount(TalosMobileLocalModels, { attachTo: document.body, global: { stubs: { RouterLink } } })
    await flushPromises()
    montati.push(wrapper)
    return wrapper
}

/** The text of the «Local models» tile in the Models hub, the door to this page. */
async function hubLocalTile() {
    const hub = mount(TalosMobileModelLabHub, {
        attachTo: document.body,
        global: { stubs: { RouterLink, TalosMobileDeviceCapacityCard: true, TalosMobileLocalBackendChoice: true } },
    })
    montati.push(hub)
    await flushPromises()
    return hub.findAll('[data-testid="talos-model-lab-destination"]')
        .find((link) => link.attributes('data-to')?.includes('settings-models-local'))!.text()
}

async function repoPage(view?: 'card' | 'settings') {
    const wrapper = mount(TalosMobileLocalRepoDetail, {
        attachTo: document.body,
        props: { repoId: 'unsloth/Qwen3.5-4B-GGUF', revision: 'main', ...(view ? { view } : {}) },
        global: { stubs: { RouterLink } },
    })
    await flushPromises()
    montati.push(wrapper)
    return wrapper
}

function withRepo(sets: unknown[], over: Record<string, unknown> = {}) {
    store.state = baseState({
        repo: { id: 'unsloth/Qwen3.5-4B-GGUF', revision: 'main', sets, loading: false, failure: null, ...over },
    }) as never
}

const sheet = () => document.body.querySelector('[data-testid="talos-lmp-sheet"]')

describe('la barra «entra in memoria»', () => {
    it('il colore viene dal verdetto; spenta (grigia) per ciò che non entra in fondo', () => {
        const ok = mount(TalosModelFitBar, { props: { tone: 'ok', ratio: 0.5, label: 'Entra' } })
        expect(ok.get('[data-testid="talos-model-fit-track"] i').attributes('style')).toContain('var(--talos-success-bar)')
        expect(ok.get('.lmp-fitl').attributes('style')).toContain('var(--talos-success)')
        const spenta = mount(TalosModelFitBar, { props: { tone: 'over', ratio: 1.4, label: 'Non entra', muted: true } })
        expect(spenta.get('[data-testid="talos-model-fit-track"] i').attributes('style')).toContain('var(--talos-border-strong)')
        expect(spenta.get('.lmp-fitl').attributes('style')).toContain('var(--talos-muted)')
    })

    it('oltre il disponibile segna dove finisce la memoria; senza misura niente barra', () => {
        const oltre = mount(TalosModelFitBar, { props: { tone: 'over', ratio: 1.6, label: 'x' } })
        expect(oltre.get('[data-testid="talos-model-fit-mark"]').attributes('style')).toContain('left: 62.5%')
        const ignota = mount(TalosModelFitBar, { props: { tone: 'unknown', ratio: null, label: 'x' } })
        expect(ignota.find('[data-testid="talos-model-fit-track"]').exists()).toBe(false)
    })
})

describe('la riga del Hub', () => {
    it('nome leggibile, editore e download, la barra con versione e taglia', () => {
        const row = mount(TalosMobileLocalModelRow, {
            props: { model: hfModel('unsloth/Qwen3.5-2B-GGUF', 1.3), device: device() },
            global: { stubs: { RouterLink } },
        })
        expect(row.get('.lmp-rn').text()).toBe('Qwen3.5 2B')
        expect(row.get('.lmp-rs').text()).toMatch(/^unsloth · .+ download$/)
        expect(row.get('.lmp-fitl').text()).toMatch(/^Q4_K_M · 1[.,]3 GB · /)
        expect(row.get('a').attributes('data-to')).toContain('"repo":"Qwen3.5-2B-GGUF"')
    })

    it('chi non entra va in grigio col perché', () => {
        const row = mount(TalosMobileLocalModelRow, {
            props: { model: hfModel('unsloth/Qwen3.5-27B-GGUF', 16), device: device(), out: true },
            global: { stubs: { RouterLink } },
        })
        expect(row.get('a').classes()).toContain('lmp-out')
        expect(row.get('[data-testid="talos-lmp-why"]').text()).toMatch(/Q4_K_M/)
    })

    it('⛔ 0.1.54: una taglia stimata si legge «~604 MB»; coi byte veri del Hub niente «~» (610 MB come la pagina)', () => {
        const qwen = (sizeBytes: number | null) => mount(TalosMobileLocalModelRow, {
            props: {
                model: hfModel('Qwen/Qwen3-0.6B-GGUF', null, {
                    gguf: { parameters: 596_049_920 }, siblings: [{ path: 'Qwen3-0.6B-Q8_0.gguf', sizeBytes, sha256: null }],
                }),
                device: device(),
            },
            global: { stubs: { RouterLink } },
        })
        expect(qwen(null).get('.lmp-fitl').text()).toMatch(/^Q8_0 · ~604 MB · /)
        expect(qwen(639_446_688).get('.lmp-fitl').text()).toMatch(/^Q8_0 · 610 MB · /)
        // La Q4 della ricerca porta il suo «estimated».
        const stimata = mount(TalosMobileLocalModelRow, {
            props: { model: hfModel('unsloth/Qwen3.5-2B-GGUF', 1.3, { browseVariant: { ...hfModel('a/b', 1.3).browseVariant!, estimated: true } }), device: device() },
            global: { stubs: { RouterLink } },
        })
        expect(stimata.get('.lmp-fitl').text()).toMatch(/^Q4_K_M · ~1[.,]3 GB · /)
    })
})

describe('I miei modelli', () => {
    it('telefono vuoto: memoria e spazio liberi, e le due strade', async () => {
        const w = await page()
        expect(w.get('[data-testid="talos-lmp-dev"]').text()).toMatch(/RAM libera.*Spazio libero/s)
        expect(w.get('[data-testid="talos-lmp-empty"]').text()).toContain('Ancora nessun modello su questo dispositivo')
        await w.get('[data-testid="talos-lmp-find"]').trigger('click')
        expect((store.state as { browseTab: string }).browseTab).toBe('hub')
    })

    it('il modello in uso in alto, «Usa in chat» sugli altri sceglie il profilo di quel file', async () => {
        engine.installed = [
            // Come nel bozzetto: Qwen scaricato «ieri», Gemma il 12 novembre; il più recente sta in alto.
            { path: Q2B, name: 'Qwen3.5-2B-Q4_K_M.gguf', bytes: 1.3 * GB, modifiedAt: 2 },
            { path: G1B, name: 'gemma-3-1b-it-q4_0.gguf', bytes: 0.72 * GB, modifiedAt: 1 },
        ]
        chat.profiles = [
            { id: 'local:q2b', provider: 'local', model: Q2B, display_name: 'Qwen' },
            { id: 'local:g1b', provider: 'local', model: G1B, display_name: 'Gemma' },
        ]
        chat.selectedId = 'local:q2b'
        const w = await page()
        expect(w.get('[data-testid="talos-lmp-inuse"]').text()).toContain('Qwen3.5 2B')
        const rows = w.findAll('[data-testid="talos-lmp-mine-row"]')
        expect(rows).toHaveLength(2)
        expect(rows[0]!.find('[data-testid="talos-lmp-use"]').exists()).toBe(false)
        await rows[1]!.get('[data-testid="talos-lmp-use"]').trigger('click')
        expect(chat.selectModel).toHaveBeenCalledWith('local:g1b')
    })

    it('⋮ apre il foglio delle azioni; Elimina chiede conferma e dice lo spazio', async () => {
        engine.installed = [{ path: Q2B, name: 'Qwen3.5-2B-Q4_K_M.gguf', bytes: 1.3 * GB, modifiedAt: 1 }]
        const w = await page()
        await w.get('[data-testid="talos-lmp-actions"]').trigger('click')
        await flushPromises()
        expect(sheet()?.getAttribute('role')).toBe('dialog')
        ;(sheet()!.querySelector('[data-testid="talos-lmp-act-delete"]') as HTMLElement).click()
        await flushPromises()
        expect(sheet()!.textContent).toContain('Eliminare «Qwen3.5 2B»?')
        ;(sheet()!.querySelector('[data-testid="talos-models-delete-confirm"]') as HTMLElement).click()
        await flushPromises()
        expect(engine.remove).toHaveBeenCalledWith(Q2B)
    })

    it('⛔ (Pad 09/12/2026) Indietro di Android col foglio ⋮ aperto chiude solo il foglio, la pagina resta', async () => {
        engine.installed = [{ path: Q2B, name: 'Qwen3.5-2B-Q4_K_M.gguf', bytes: 1.3 * GB, modifiedAt: 1 }]
        const w = await page()
        await w.get('[data-testid="talos-lmp-actions"]').trigger('click')
        await flushPromises()
        expect(sheet()).not.toBeNull()
        expect(talosOverlayBackActive()).toBe(true)
        expect(handleTalosOverlayBack()).toBe(true)
        await flushPromises()
        expect(sheet()).toBeNull()
        expect(w.find('[data-testid="talos-lmp-mine-row"]').exists()).toBe(true)
        // Col foglio chiuso Indietro non è più suo: tocca alla pagina.
        expect(talosOverlayBackActive()).toBe(false)
    })

    it('Rinomina scrive il nome scelto, il file resta com’è', async () => {
        engine.installed = [{ path: Q2B, name: 'Qwen3.5-2B-Q4_K_M.gguf', bytes: 1.3 * GB, modifiedAt: 1 }]
        const settings = useSettingsStore()
        const setShell = vi.spyOn(settings, 'setShell').mockResolvedValue(undefined as never)
        const w = await page()
        await w.get('[data-testid="talos-lmp-actions"]').trigger('click')
        await flushPromises()
        ;(sheet()!.querySelector('[data-testid="talos-lmp-act-rename"]') as HTMLElement).click()
        await flushPromises()
        const field = sheet()!.querySelector('[data-testid="talos-models-rename-field"]') as HTMLInputElement
        field.value = 'Il mio Qwen'
        field.dispatchEvent(new Event('input'))
        ;(sheet()!.querySelector('[data-testid="talos-models-rename-save"]') as HTMLElement).click()
        await flushPromises()
        expect(setShell).toHaveBeenCalledWith({ local_model_aliases: expect.objectContaining({ [Q2B]: 'Il mio Qwen' }) })
    })

    it('l’ordine salvato è quello che si ritrova alla riapertura; di serie il più recente in alto (lista 0.1.53, voce h)', async () => {
        const mid = { path: `${ROOT}/imported/mid.gguf`, name: 'mid.gguf', bytes: 2 * GB, modifiedAt: 2 }
        const zeta = { path: `${ROOT}/imported/zeta.gguf`, name: 'zeta.gguf', bytes: 3 * GB, modifiedAt: 1 }
        const alpha = { path: `${ROOT}/imported/alpha.gguf`, name: 'alpha.gguf', bytes: 1 * GB, modifiedAt: 3 }
        engine.installed = [mid, zeta, alpha]
        const order = (w: Awaited<ReturnType<typeof page>>) => w.findAll('[data-testid="talos-lmp-mine-row"]').map((r) => r.attributes('data-model-path'))
        expect(order(await page())).toEqual([alpha.path, mid.path, zeta.path])
        // Salvata, poi l'app si riapre: un negozio nuovo che rilegge ciò che è stato scritto.
        __resetSettingsStoreForTests()
        await useSettingsStore().hydrate()
        await useSettingsStore().setShell({ models_sort: 'size' })
        __resetSettingsStoreForTests()
        await useSettingsStore().hydrate()
        try {
            expect(useSettingsStore().state.shell.models_sort).toBe('size')
            expect(order(await page())).toEqual([zeta.path, mid.path, alpha.path])
        } finally {
            await useSettingsStore().setShell({ models_sort: 'recent' })
            __resetSettingsStoreForTests()
        }
    })

    it('il download in corso sta in cima con la sua pausa, senza l’etichetta «In arrivo» (giudice v3091, punto 1)', async () => {
        engine.installed = [{ path: G1B, name: 'gemma-3-1b-it-q4_0.gguf', bytes: 0.72 * GB, modifiedAt: 1 }]
        store.state = baseState({
            transfer: { items: [{
                id: 't1', phase: 'running', active: true, repo: 'unsloth/Qwen3.5-4B-GGUF', revision: 'main',
                paths: ['Qwen3.5-4B-Q4_K_M.gguf'], modelName: 'Qwen3.5-4B-Q4_K_M.gguf', haveBytes: 1 * GB,
                totalBytes: 2 * GB, failure: null, resumable: true, networkBound: true,
            }] },
        }) as never
        const w = await page()
        const incoming = w.get('[data-testid="talos-lmp-incoming"]')
        expect(incoming.find('h3').exists()).toBe(false)
        expect(incoming.text()).not.toContain('In arrivo')
        expect(incoming.text()).toContain('Qwen3.5 4B · Q4_K_M')
        await incoming.get('[data-testid="talos-lmp-dl-pause"]').trigger('click')
        expect(transfers.pause).toHaveBeenCalledWith('t1')
    })

    it('⛔ (Pad 09/12/2026, foto-0153-linea-r4b/13) i file della dettatura non sono modelli: «tokens.txt» 92 KB non è una riga né si conta, e resta dov’è', async () => {
        const ASR = `${ROOT}/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/2bda32ec70b097a55adaa07d9a7173915b43cc78`
        engine.installed = [
            { path: Q2B, name: 'Qwen3.5-2B-Q4_K_M.gguf', bytes: 1.3 * GB, modifiedAt: 1 },
            { path: `${ASR}/encoder.int8.onnx`, name: 'encoder.int8.onnx', bytes: 652_184_281, modifiedAt: 2 },
            { path: `${ASR}/decoder.int8.onnx`, name: 'decoder.int8.onnx', bytes: 11_845_275, modifiedAt: 2 },
            { path: `${ASR}/joiner.int8.onnx`, name: 'joiner.int8.onnx', bytes: 6_355_277, modifiedAt: 2 },
            { path: `${ASR}/tokens.txt`, name: 'tokens.txt', bytes: 93_939, modifiedAt: 3 },
        ]
        const w = await page()
        const rows = w.findAll('[data-testid="talos-lmp-mine-row"]')
        expect(rows.map((r) => r.attributes('data-model-path'))).toEqual([Q2B])
        expect(w.text()).not.toContain('tokens.txt')
        expect(w.text()).not.toContain('.onnx')
        expect(w.get('.lmp-sec small').text()).toBe(TALOS_IT_MESSAGES.localModelsPage.modelsOne)
        expect(engine.remove).not.toHaveBeenCalled()
    })

    it('⛔ (09/12/2026) il riquadro «Modelli locali» del centro Modelli dice lo stesso numero di questa pagina, senza la dettatura', async () => {
        const ASR = `${ROOT}/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/main`
        const MMPROJ = `${ROOT}/unsloth/gemma-3-4b-it-GGUF/main/mmproj-F16.gguf`
        engine.installed = [
            { path: `${ASR}/tokens.txt`, name: 'tokens.txt', bytes: 93_939, modifiedAt: 3 },
            { path: `${ASR}/encoder.int8.onnx`, name: 'encoder.int8.onnx', bytes: 652_184_281, modifiedAt: 2 },
            { path: `${ASR}/decoder.int8.onnx`, name: 'decoder.int8.onnx', bytes: 11_845_275, modifiedAt: 2 },
            { path: `${ASR}/joiner.int8.onnx`, name: 'joiner.int8.onnx', bytes: 6_355_277, modifiedAt: 2 },
            { path: MMPROJ, name: 'mmproj-F16.gguf', bytes: 851_000_000, modifiedAt: 4, conversational: false } as never,
            { path: Q2B, name: 'Qwen3.5-2B-Q4_K_M.gguf', bytes: 1.3 * GB, modifiedAt: 1 },
        ]
        const shown = (await page()).get('.lmp-sec small').text()
        const tile = await hubLocalTile()
        // the page counts every GGUF it lists, the projector included: «2 modelli», and the tile must say the same
        expect(shown).toBe(TALOS_IT_MESSAGES.localModelsPage.modelsMany.replace('{n}', '2'))
        expect(tile).toContain(shown)
        expect(tile).not.toMatch(/file/)
    })

    it('e col solo Qwen accanto alla dettatura, riquadro e pagina dicono entrambi «1 modello»', async () => {
        const ASR = `${ROOT}/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/main`
        engine.installed = [
            { path: `${ASR}/tokens.txt`, name: 'tokens.txt', bytes: 93_939, modifiedAt: 3 },
            { path: Q2B, name: 'Qwen3.5-2B-Q4_K_M.gguf', bytes: 1.3 * GB, modifiedAt: 1 },
        ]
        const shown = (await page()).get('.lmp-sec small').text()
        expect(shown).toBe(TALOS_IT_MESSAGES.localModelsPage.modelsOne)
        expect(await hubLocalTile()).toContain(shown)
    })

    it('AL CONTRARIO solo file della dettatura: la pagina è vuota con le sue due strade, non una lista di file', async () => {
        const ASR = `${ROOT}/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/main`
        engine.installed = [{ path: `${ASR}/tokens.txt`, name: 'tokens.txt', bytes: 93_939, modifiedAt: 3 }]
        const w = await page()
        expect(w.findAll('[data-testid="talos-lmp-mine-row"]')).toHaveLength(0)
        expect(w.find('[data-testid="talos-lmp-empty"]').exists()).toBe(true)
    })

    it('i download abbandonati si liberano dalla riga sotto la lista', async () => {
        engine.installed = [{ path: G1B, name: 'gemma-3-1b-it-q4_0.gguf', bytes: 0.72 * GB, modifiedAt: 1 }]
        store.state = baseState({ leftovers: { items: [{ path: '/x.part', bytes: 800_000_000 }], totalBytes: 800_000_000 } }) as never
        const w = await page()
        expect(w.get('[data-testid="talos-models-leftovers"]').text()).toContain('Download abbandonati occupano')
        expect(w.find('[data-testid="talos-models-reclaim"]').exists()).toBe(true)
    })

    // ⛔ Telefono 0.1.54: annullato un download, «Download abbandonati occupano 138 MB» restava col numero di prima finché
    // non si riapriva la pagina. Annullare cancella i pezzi scaricati (TalosTransferSession.cancel → discardRequest).
    it('⛔ dopo un annullo la riga dei download abbandonati dice lo spazio di adesso, senza riaprire la pagina', async () => {
        const { talosRefreshLeftovers } = await import('@/stores/localModels')
        const MB138 = 138 * 1024 ** 2
        engine.installed = [{ path: G1B, name: 'gemma-3-1b-it-q4_0.gguf', bytes: 0.72 * GB, modifiedAt: 1 }]
        const disco = { leftovers: { items: [{ path: '/q.gguf.part', bytes: MB138 }], totalBytes: MB138 } }
        vi.mocked(talosRefreshLeftovers).mockImplementation(async () => {
            (store.state as { leftovers: unknown }).leftovers = disco.leftovers
        })
        store.state = baseState({ transfer: { items: [{
            id: 't9', phase: 'paused', active: false, repo: 'unsloth/Qwen3.5-4B-GGUF', revision: 'main',
            paths: ['m-Q4_K_M.gguf'], modelName: 'm-Q4_K_M.gguf', haveBytes: MB138, totalBytes: 2.5 * GB,
            failure: null, resumable: true, networkBound: true,
        }] } }) as never
        transfers.cancel.mockImplementationOnce(async (id?: string) => {
            disco.leftovers = { items: [], totalBytes: 0 }
            const s = store.state as { transfer: { items: { id: string }[] } }
            s.transfer.items = s.transfer.items.filter((item) => item.id !== id)
            return { ok: true }
        })
        try {
            const w = await page()
            expect(w.get('[data-testid="talos-models-leftovers"]').text()).toContain('138')
            await w.get('[data-testid="talos-lmp-dl-cancel"]').trigger('click')
            await flushPromises()
            ;(sheet()!.querySelector('[data-testid="talos-lmp-dl-confirm-cancel"]') as HTMLElement).click()
            await flushPromises()
            expect(transfers.cancel).toHaveBeenCalledWith('t9')
            expect(w.find('[data-testid="talos-models-leftovers"]').exists()).toBe(false)
        } finally {
            vi.mocked(talosRefreshLeftovers).mockReset().mockImplementation(async () => undefined)
        }
    })
})

describe('Hugging Face', () => {
    async function hub(over: Record<string, unknown> = {}) {
        store.state = baseState({ browseTab: 'hub', ...over }) as never
        return page()
    }

    it('ricerca sempre aperta, tre filtri, due tendine; né autore né Q4', async () => {
        const w = await hub()
        expect(w.find('[data-testid="talos-models-query"]').exists()).toBe(true)
        expect(w.findAll('.lmp-fchip').map((c) => c.text())).toEqual(['Chat', 'Codice', 'Licenza aperta'])
        expect(w.findAll('.lmp-selrow select')).toHaveLength(2)
        expect(w.find('[data-testid="talos-models-provider-filter"]').exists()).toBe(false)
        expect(w.find('[data-testid="talos-models-filter-q4"]').exists()).toBe(false)
    })

    it('mentre cerca: la frase e quattro righe vuote', async () => {
        const w = await hub({ searching: true })
        expect(w.text()).toContain('Sto cercando su Hugging Face…')
        expect(w.findAll('.lmp-skel')).toHaveLength(4)
        // giudice v3091, punto 2: la riga del bozzetto, non la carta d'attesa della Chat
        const riga = w.get('[data-testid="talos-models-searching"]')
        expect(riga.element.tagName).toBe('P')
        expect(riga.classes()).toContain('lmp-hint')
        expect(riga.attributes('role')).toBe('status')
    })

    it('rete giù: lo dice e offre di riprovare', async () => {
        const w = await hub({ searchFailure: 'network' })
        expect(w.get('[data-testid="talos-lmp-net-error"]').text()).toContain('Hugging Face non risponde')
        await w.get('[data-testid="talos-lmp-net-retry"]').trigger('click')
        expect(store.search).toHaveBeenCalled()
    })

    it('consigliati sopra, ciò che non entra in fondo col perché, poi la fine della lista', async () => {
        const w = await hub({ results: [hfModel('unsloth/Qwen3.5-27B-GGUF', 16), hfModel('unsloth/Qwen3.5-2B-GGUF', 1.3)] })
        expect(w.get('[data-testid="talos-lmp-sec-fit"]').text()).toContain('Consigliati per questo dispositivo')
        expect(w.get('[data-testid="talos-lmp-sec-out"]').text()).toContain('Non entrano in questo dispositivo')
        const fit = w.findAll('[data-testid="talos-lmp-list-fit"] [data-testid="talos-models-result"]')
        expect(fit.map((r) => r.attributes('data-model-repo'))).toEqual(['unsloth/Qwen3.5-2B-GGUF'])
        expect(w.get('[data-testid="talos-models-end-of-list"]').text()).toContain('Questi sono tutti i modelli')
    })

    it('⛔ (Pad 09/12/2026) fra i consigliati solo chi ha una versione che entra: senza versione misurata va in fondo, col suo perché', async () => {
        const w = await hub({
            results: [
                // Come sul Pad: un 27B e un «Flash Next» senza una Q4 riconosciuta (browseVariant null).
                hfModel('unsloth/Qwen3.8-27B-GGUF', null),
                hfModel('someone/Flash-Next-GGUF', null),
                hfModel('unsloth/Qwen3.5-2B-GGUF', 1.3),
            ],
        })
        const fit = w.findAll('[data-testid="talos-lmp-list-fit"] [data-testid="talos-models-result"]')
        expect(fit.map((r) => r.attributes('data-model-repo'))).toEqual(['unsloth/Qwen3.5-2B-GGUF'])
        const out = w.findAll('[data-testid="talos-lmp-list-out"] [data-testid="talos-models-result"]')
        // Il 27B ha una misura (dal nome) e non entra. Flash Next non ne ha nessuna: fuori dai consigliati, ma non
        // lo si chiama «non entra» (revisore 09/12).
        expect(out.map((r) => r.attributes('data-model-repo'))).toEqual(['unsloth/Qwen3.8-27B-GGUF'])
        const unsized = w.findAll('[data-testid="talos-lmp-list-unsized"] [data-testid="talos-models-result"]')
        expect(unsized.map((r) => r.attributes('data-model-repo'))).toEqual(['someone/Flash-Next-GGUF'])
        expect(unsized[0]!.get('[data-testid="talos-lmp-why"]').text()).toBe(TALOS_IT_MESSAGES.localModelsPage.unsizedWhy)
        // Il perché non inventa «0 B» per una versione che non c'è.
        const why = out[0]!.get('[data-testid="talos-lmp-why"]').text()
        expect(why).not.toMatch(/\(\)|\b0 B\b/)
        expect(why).toBe(TALOS_IT_MESSAGES.localModelsPage.notFitNoVersion)
    })

    it('⛔ (revisore 09/12) Qwen3-0.6B con la sola Q8_0 da 640 MB sta fra i consigliati, con la versione che la pagina sceglie', async () => {
        const w = await hub({
            results: [hfModel('Qwen/Qwen3-0.6B-GGUF', null, {
                siblings: [{ path: 'Qwen3-0.6B-Q8_0.gguf', sizeBytes: 639_446_688, sha256: null }],
            })],
        })
        const fit = w.findAll('[data-testid="talos-lmp-list-fit"] [data-testid="talos-models-result"]')
        expect(fit.map((r) => r.attributes('data-model-repo'))).toEqual(['Qwen/Qwen3-0.6B-GGUF'])
        expect(fit[0]!.text()).toContain('Q8_0')
        expect(w.find('[data-testid="talos-lmp-list-out"]').exists()).toBe(false)
    })

    it('⛔ (revisore 09/12) il chip «sul dispositivo» resta anche in fondo, fra ciò che non entra', async () => {
        engine.installed = [{ path: `${ROOT}/unsloth/Qwen3.5-27B-GGUF/main/Qwen3.5-27B-Q4_K_M.gguf`, name: 'Qwen3.5-27B-Q4_K_M.gguf', bytes: 16 * GB, modifiedAt: 1 }]
        const w = await hub({ results: [hfModel('unsloth/Qwen3.5-27B-GGUF', 16)] })
        const out = w.findAll('[data-testid="talos-lmp-list-out"] [data-testid="talos-models-result"]')
        expect(out).toHaveLength(1)
        expect(out[0]!.text()).toContain(TALOS_IT_MESSAGES.localModelsPage.mine)
    })

    it('⛔ (Pad 09/12/2026) nella ricerca libera il 35B resta, ma in fondo e marcato «non entra»', async () => {
        const w = await hub({
            query: 'qwen',
            results: [hfModel('unsloth/Qwen3.6-35B-A3B-GGUF', null), hfModel('unsloth/Qwen3.5-2B-GGUF', 1.3)],
        })
        const fit = w.findAll('[data-testid="talos-lmp-list-fit"] [data-testid="talos-models-result"]')
        expect(fit.map((r) => r.attributes('data-model-repo'))).toEqual(['unsloth/Qwen3.5-2B-GGUF'])
        const out = w.findAll('[data-testid="talos-lmp-list-out"] [data-testid="talos-models-result"]')
        expect(out.map((r) => r.attributes('data-model-repo'))).toEqual(['unsloth/Qwen3.6-35B-A3B-GGUF'])
        expect(out[0]!.classes()).toContain('lmp-out')
    })

    it('una riga salvata da una versione vecchia (senza browseVariant) si giudica dal nome, come il filtro «ci sta»', async () => {
        const legacy = (id: string) => {
            const { browseVariant: _ignored, ...rest } = hfModel(id, null)
            return rest
        }
        const w = await hub({ results: [legacy('x/Qwen3-35B-GGUF'), legacy('x/Qwen3-1B-GGUF')] })
        const fit = w.findAll('[data-testid="talos-lmp-list-fit"] [data-testid="talos-models-result"]')
        expect(fit.map((r) => r.attributes('data-model-repo'))).toEqual(['x/Qwen3-1B-GGUF'])
        const out = w.findAll('[data-testid="talos-lmp-list-out"] [data-testid="talos-models-result"]')
        expect(out.map((r) => r.attributes('data-model-repo'))).toEqual(['x/Qwen3-35B-GGUF'])
    })

    it('lo scorrimento infinito guarda il contenitore che scorre davvero, non la finestra', async () => {
        const radici: unknown[] = []
        class Osservatore {
            constructor(_cb: unknown, opzioni: { root: unknown }) { radici.push(opzioni.root) }
            observe() { return undefined }
            disconnect() { return undefined }
        }
        vi.stubGlobal('IntersectionObserver', Osservatore)
        const scatola = document.createElement('div')
        scatola.style.overflowY = 'auto'
        Object.defineProperty(scatola, 'scrollHeight', { value: 2000 })
        Object.defineProperty(scatola, 'clientHeight', { value: 600 })
        document.body.appendChild(scatola)
        store.state = baseState({ browseTab: 'hub', results: [hfModel('unsloth/Qwen3.5-2B-GGUF', 1.3)], nextCursor: 'n2' }) as never
        try {
            const w = mount(TalosMobileLocalModels, { attachTo: scatola, global: { stubs: { RouterLink } } })
            montati.push(w)
            await flushPromises()
            expect(radici.length).toBeGreaterThan(0)
            expect(radici.at(-1)).toBe(scatola)
        } finally {
            vi.unstubAllGlobals()
        }
    })

    it('nessun risultato per la ricerca: il suggerimento delle famiglie', async () => {
        const w = await hub({ query: 'zzz', results: [] })
        expect(w.get('[data-testid="talos-lmp-no-results"]').text()).toContain('Nessun modello GGUF per «zzz».')
    })

    it('i filtri svuotano la lista: «Togli i filtri» li spegne', async () => {
        const w = await hub({ browseFilters: ['code'], results: [hfModel('unsloth/Qwen3.5-2B-GGUF', 1.3, { task: 'text-generation' })] })
        await w.get('[data-testid="talos-models-filter-reset"]').trigger('click')
        expect((store.state as { browseFilters: string[] }).browseFilters).toEqual([])
    })
})

describe('la pagina del repository', () => {
    it('in testa nome, repository e fatti; poi la versione scelta per questo telefono', async () => {
        withRepo([set('Q8_0', 4.3), set('Q4_K_M', 2.5), set('F16', 7.5)])
        const w = await repoPage()
        expect(w.get('.lmp-head h1').text()).toBe('Qwen3.5 4B')
        expect(w.get('.lmp-head .lmp-repo').text()).toBe('unsloth/Qwen3.5-4B-GGUF')
        const pick = w.get('[data-testid="talos-lmp-pick"]')
        expect(pick.text()).toContain('La versione per questo dispositivo')
        expect(pick.get('.lmp-q').text()).toContain('Q4_K_M')
        expect(pick.text()).toContain('consigliata')
        expect(w.get('[data-testid="talos-lmp-download"]').text()).toMatch(/^Scarica Q4_K_M · 2[.,]5 GB$/)
    })

    it('«Altre versioni» apre il gruppo di scelte; chi non entra è spento e dice perché', async () => {
        withRepo([set('Q8_0', 3.5), set('Q4_K_M', 2.5), set('F16', 7.5)])
        const w = await repoPage()
        await w.get('[data-testid="talos-lmp-other"]').trigger('click')
        const radios = w.findAll('[role="radiogroup"] [role="radio"]')
        expect(radios.map((r) => r.get('.lmp-rn').text())).toEqual(['Q4_K_M', 'Q8_0', 'F16'])
        expect(radios[2]!.attributes('aria-disabled')).toBe('true')
        expect(radios[2]!.text()).toContain('Non entra')
        // una versione spenta non si sceglie: il pulsante resta sulla consigliata
        await radios[2]!.trigger('click')
        expect(w.get('[data-testid="talos-lmp-download"]').text()).toContain('Q4_K_M')
        await radios[1]!.trigger('click')
        expect(w.get('[data-testid="talos-lmp-download"]').text()).toContain('Q8_0')
        await w.get('[data-testid="talos-lmp-download"]').trigger('click')
        expect(store.download).toHaveBeenCalledWith('m-Q8_0.gguf', 'Q8_0')
    })

    it('nessuna versione entra: lo dice al posto del pulsante', async () => {
        withRepo([set('Q4_K_M', 9), set('Q8_0', 14)])
        const w = await repoPage()
        expect(w.get('[data-testid="talos-lmp-pick"]').text()).toContain('Nessuna versione entra in questo dispositivo')
        expect(w.find('[data-testid="talos-lmp-download"]').exists()).toBe(false)
        expect(w.get('[data-testid="talos-lmp-pick"]').text()).not.toContain('Non misurat')
    })

    it.each([
        ['the device was never read', null],
        ['the device does not say how much RAM is free', device({ availableRamBytes: null })],
    ])('0.1.56 memory not measured (%s): the page says so, it never claims that nothing fits', async (_name, unread) => {
        withRepo([set('Q4_K_M', 2.5), set('Q8_0', 3.5)])
        ;(store.state as unknown as { device: unknown }).device = unread
        const w = await repoPage()
        const pick = w.get('[data-testid="talos-lmp-pick"]')
        expect(pick.text()).toContain('Non misurato')
        expect(pick.text()).toContain('La RAM disponibile non è stata misurata')
        expect(pick.text()).not.toContain('Nessuna versione entra')
        expect(pick.text()).not.toContain('Non entra')
        expect(pick.find('[data-fit-tone="over"]').exists()).toBe(false)
        await w.get('[data-testid="talos-lmp-other"]').trigger('click')
        const rows = w.findAll('ul.lmp-vers [data-testid="talos-model-fit"]')
        expect(rows.map((r) => r.text())).toEqual(['Non misurato', 'Non misurato'])
    })

    it('il repository non risponde: frase e Riprova', async () => {
        withRepo([], { failure: 'network' })
        const w = await repoPage()
        expect(w.get('[data-testid="talos-lmp-repo-error"]').text()).toContain('Non riesco a leggere questo repository')
        await w.get('[data-testid="talos-lmp-repo-retry"]').trigger('click')
        expect(store.open).toHaveBeenCalledTimes(2)
    })

    it('il download dentro la scheda: fase, barra, pausa e annulla con conferma', async () => {
        withRepo([set('Q4_K_M', 2.5)])
        ;(store.state as { transfer: unknown }).transfer = { items: [{
            id: 't9', phase: 'running', active: true, repo: 'unsloth/Qwen3.5-4B-GGUF', revision: 'main',
            paths: ['m-Q4_K_M.gguf'], modelName: 'm-Q4_K_M.gguf', haveBytes: 1 * GB, totalBytes: 2.5 * GB,
            failure: null, resumable: true, networkBound: true,
        }] }
        const w = await repoPage()
        expect(w.get('[data-testid="talos-lmp-pick"]').text()).toContain('Sto scaricando')
        expect(w.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('40')
        await w.get('[data-testid="talos-lmp-dl-cancel"]').trigger('click')
        await flushPromises()
        ;(sheet()!.querySelector('[data-testid="talos-lmp-dl-confirm-cancel"]') as HTMLElement).click()
        await flushPromises()
        expect(transfers.cancel).toHaveBeenCalledWith('t9')
    })

    it('le due righe sotto portano a impostazioni e scheda; ⋮ apre il foglio del repository', async () => {
        withRepo([set('Q4_K_M', 2.5)])
        const w = await repoPage()
        expect(w.get('[data-testid="talos-lmp-nav-settings"]').attributes('data-to')).toContain('"view":"settings"')
        expect(w.get('[data-testid="talos-lmp-nav-card"]').attributes('data-to')).toContain('"view":"card"')
        // giudice v3091, punto 5: il ⋮ non sta dentro la testa col nome; con la PR 96 e un pulsante a sé nella riga d'identità
        expect(w.find('.lmp-head [data-testid="talos-lmp-repo-menu"]').exists()).toBe(false)
        expect(w.find('.lmp-identity > [data-testid="talos-lmp-repo-menu"]').exists()).toBe(true)
        await w.get('[data-testid="talos-lmp-repo-menu"]').trigger('click')
        await flushPromises()
        expect(sheet()!.textContent).toContain('Apri su Hugging Face')
        expect(sheet()!.textContent).toContain('Copia il link')
    })

    it('la scheda del modello: i fatti in cima, poi il README intero dell’autore senza immagini (giudice v3091, punto 9)', async () => {
        withRepo([set('Q4_K_M', 2.5)])
        store.describe.mockResolvedValue({
            id: 'unsloth/Qwen3.5-4B-GGUF', license: 'apache-2.0', languages: ['en', 'it'],
            gguf: { parameters: 4_000_000_000, contextLength: 32768, architecture: 'qwen3' },
            readme: [
                '---', 'license: apache-2.0', '---',
                '[![badge](https://img.shields.io/badge/x-y-blue)](https://example.com)',
                '<img src="https://cdn-uploads.huggingface.co/production/logo.png" alt="logo">',
                '# Qwen3.5 4B', '', 'A small model for phones.', '',
                '![grafico](https://example.com/bench.png)', '',
                '## Benchmarks', '', '| Test | Score |', '|---|---|', '| MMLU | 71 |', '',
                '```bash', 'llama-cli -m qwen.gguf -p "Ciao"', '```',
            ].join('\n'),
        })
        const w = await repoPage('card')
        expect(w.get('.lmp-head h1').text()).toBe('Qwen3.5 4B')
        expect(w.get('.lmp-kv').text()).toContain('apache-2.0')
        expect(w.text()).toContain('Le immagini e i badge del README non si caricano')
        const scheda = w.get('[data-testid="talos-lmp-card"]')
        // la strada dei messaggi si carica a richiesta: si aspetta che arrivi
        await vi.waitFor(() => expect(scheda.text()).toContain('A small model for phones.'), { timeout: 10_000 })
        expect(scheda.text()).toContain('Benchmarks')
        expect(scheda.text()).toContain('MMLU')
        expect(scheda.text()).toContain('llama-cli -m qwen.gguf')
        expect(scheda.text()).not.toContain('license: apache-2.0')
        expect(scheda.find('img').exists()).toBe(false)
        expect(scheda.text()).not.toContain('bench.png')
        // nemmeno il segnaposto «immagine non caricata» col suo testo: l'immagine se ne va del tutto
        expect(scheda.find('.talos-external-image-omitted').exists()).toBe(false)
        expect(scheda.text()).not.toContain('grafico')
        // le frasi scritte da noi al posto del README non ci sono più
        expect(scheda.text()).not.toContain('In TALOS non serve nessun comando')
        expect(w.get('[data-testid="talos-lmp-card-hf"]').attributes('href')).toBe('https://huggingface.co/unsloth/Qwen3.5-4B-GGUF')
    })

    // ⛔ revisione avversaria 0.1.53: la pagina prendeva il primo file del repository, e se il primo era il proiettore
    // diceva «F16», «Usa nella chat» non c'era ed Elimina cancellava il proiettore lasciando il modello.
    const R4B = `${ROOT}/unsloth/Qwen3.5-4B-GGUF/main`
    const PROJ = { path: `${R4B}/mmproj-F16.gguf`, name: 'mmproj-F16.gguf', bytes: 0.67 * GB, modifiedAt: 3, conversational: false }
    const Q4 = { path: `${R4B}/Qwen3.5-4B-Q4_K_M.gguf`, name: 'Qwen3.5-4B-Q4_K_M.gguf', bytes: 2.5 * GB, modifiedAt: 2 }
    const Q8 = { path: `${R4B}/Qwen3.5-4B-Q8_0.gguf`, name: 'Qwen3.5-4B-Q8_0.gguf', bytes: 4.3 * GB, modifiedAt: 1 }

    it('⛔ col proiettore arrivato PRIMA del modello: la pagina mostra il modello, lo usa in chat, Elimina toglie il modello e poi il proiettore rimasto senza modello', async () => {
        withRepo([set('Q4_K_M', 2.5)])
        engine.installed = [PROJ as never, Q4]
        chat.profiles = [{ id: 'local:q4', provider: 'local', model: Q4.path, display_name: 'Qwen' }]
        const w = await repoPage()
        const pick = w.get('[data-testid="talos-lmp-pick"]')
        expect(pick.text()).toContain('Su questo dispositivo · Q4_K_M')
        expect(pick.text()).not.toContain('F16')
        await w.get('[data-testid="talos-lmp-use"]').trigger('click')
        expect(chat.selectModel).toHaveBeenCalledWith('local:q4')
        await w.get('[data-testid="talos-lmp-delete"]').trigger('click')
        await flushPromises()
        // libera il modello E il proiettore che senza modello non serve a niente (PocketPal: cleanupOrphanedProjection)
        expect(sheet()!.textContent).toMatch(/Totale\s*3[.,]2 GB/)
        ;(sheet()!.querySelector('[data-testid="talos-models-delete-confirm"]') as HTMLElement).click()
        await flushPromises()
        expect(engine.remove.mock.calls).toEqual([[Q4.path], [PROJ.path]])
    })

    it('⛔ due versioni sul telefono: si vede quella in uso, l’altra è nominata; Elimina lascia il proiettore che serve ancora', async () => {
        withRepo([set('Q4_K_M', 2.5)])
        engine.installed = [PROJ as never, Q4, Q8]
        chat.profiles = [
            { id: 'local:q4', provider: 'local', model: Q4.path, display_name: 'Qwen' },
            { id: 'local:q8', provider: 'local', model: Q8.path, display_name: 'Qwen' },
        ]
        chat.selectedId = 'local:q8'
        let w = await repoPage()
        const pick = w.get('[data-testid="talos-lmp-pick"]')
        expect(pick.text()).toContain('In uso · Q8_0')
        expect(w.get('[data-testid="talos-lmp-on-phone-more"]').text()).toContain('Anche su questo dispositivo: Q4_K_M')
        w.unmount(); montati.pop()
        chat.selectedId = ''
        w = await repoPage()
        expect(w.get('[data-testid="talos-lmp-pick"]').text()).toContain('Su questo dispositivo · Q4_K_M')
        await w.get('[data-testid="talos-lmp-delete"]').trigger('click')
        await flushPromises()
        expect(sheet()!.textContent).toMatch(/Totale\s*2[.,]5 GB/)
        ;(sheet()!.querySelector('[data-testid="talos-models-delete-confirm"]') as HTMLElement).click()
        await flushPromises()
        expect(engine.remove.mock.calls).toEqual([[Q4.path]])
    })

    it('a saved context outside the list still leaves the first choice reachable with Tab', async () => {
        withRepo([set('Q4_K_M', 2.5)])
        ;(store.state as never as { context: number }).context = 6144
        const w = await repoPage('settings')
        const ctx = w.findAll('.lmp-ctxgrid [role="radio"]')
        expect(ctx.map((c) => c.attributes('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1'])
        expect(ctx.map((c) => c.attributes('aria-checked'))).toEqual(['false', 'false', 'false', 'false', 'false'])
    })

    // `selectModel` refuses a hidden model in silence, and the page opened the chat on another one.
    it.each(['repo', 'local'])('choosing a hidden model from the %s page shows it again before using it', async (where) => {
        withRepo([set('Q4_K_M', 2.5)])
        engine.installed = [Q4]
        chat.profiles = [{ id: 'local:q4', provider: 'local', model: Q4.path, display_name: 'Qwen', status: 'ready', show_in_composer: false }]
        const w = where === 'repo' ? await repoPage() : await page()
        await w.get('[data-testid="talos-lmp-use"]').trigger('click')
        await flushPromises()
        expect(chat.setModelVisibility.mock.calls).toEqual([['local:q4', true]])
        expect(chat.selectModel).toHaveBeenCalledWith('local:q4')
        expect(chat.setModelVisibility.mock.invocationCallOrder[0]).toBeLessThan(chat.selectModel.mock.invocationCallOrder[0]!)
        expect(showChat).toHaveBeenCalledTimes(where === 'repo' ? 1 : 0)
    })

    it.each(['repo', 'local'])('a failed model chosen from the %s page keeps the chat closed and says why', async (where) => {
        withRepo([set('Q4_K_M', 2.5)])
        engine.installed = [Q4]
        chat.profiles = [{ id: 'local:q4', provider: 'local', model: Q4.path, display_name: 'Qwen', status: 'failed', show_in_composer: false }]
        const w = where === 'repo' ? await repoPage() : await page()
        await w.get('[data-testid="talos-lmp-use"]').trigger('click')
        await flushPromises()
        expect(showChat).not.toHaveBeenCalled()
        expect(chat.selectModel).not.toHaveBeenCalled()
        expect(chat.setModelVisibility).not.toHaveBeenCalled()
        expect(document.body.textContent).toContain(TALOS_IT_MESSAGES.models.probeFailed)
    })

    it('le impostazioni: contesto e cache, che valgono per tutti', async () => {
        withRepo([set('Q4_K_M', 2.5)])
        const w = await repoPage('settings')
        expect(w.get('.lmp-head h1').text()).toBe('Qwen3.5 4B')
        const ctx = w.findAll('.lmp-ctxgrid [role="radio"]')
        expect(ctx.map((c) => c.get('b').text())).toEqual(['2K', '4K', '8K', '16K', '32K'])
        await ctx[2]!.trigger('click')
        expect(store.setContext).toHaveBeenCalledWith(8192)
        const kv = w.findAll('[data-testid="talos-lmp-kv"] [role="radio"]')
        await kv[2]!.trigger('click')
        expect(store.setKv).toHaveBeenCalledWith('q8_0')
        expect(w.text()).toContain('Contesto e cache valgono per tutti i modelli sul dispositivo.')
    })
})

describe('0.2.11 the repository of the model TALOS holds open', () => {
    const PATH = `${ROOT}/unsloth/Qwen3.5-4B-GGUF/main/m-Q4_K_M.gguf`
    const shape = { weightBytes: 3 * GB, layers: 32, kvHeads: 8, headDim: 128, trainedContext: 32_768, kvBytesPerElement: 2 }
    const tight = { device: device({ availableRamBytes: 2 * GB }) }

    it('its versions are judged on the memory that comes back when it is closed', async () => {
        withRepo([set('Q4_K_M', 3), set('Q8_0', 30)])
        Object.assign(store.state as never as object, tight, { openModel: { path: PATH, shape, contextTokens: 4096 } })
        const w = await repoPage()
        expect(w.find('[data-fit-tone="ok"], [data-fit-tone="tight"]').exists()).toBe(true)
        expect(w.text()).not.toContain('Nessuna versione')
    })

    it('without a model open the same phone still refuses them', async () => {
        withRepo([set('Q4_K_M', 3), set('Q8_0', 30)])
        Object.assign(store.state as never as object, tight)
        const w = await repoPage()
        expect(w.find('[data-fit-tone="ok"], [data-fit-tone="tight"]').exists()).toBe(false)
    })

    it('the open version is never refused, even when the engine did not say how big it is', async () => {
        withRepo([set('Q4_K_M', 3), set('Q8_0', 30)])
        engine.installed = [{ path: PATH, name: 'm-Q4_K_M.gguf', bytes: 3 * GB, modifiedAt: 1 }]
        Object.assign(store.state as never as object, tight, { openModel: { path: PATH, shape: null, contextTokens: null } })
        const w = await repoPage()
        expect(w.find('[data-fit-tone="tight"]').exists()).toBe(true)
    })
})
