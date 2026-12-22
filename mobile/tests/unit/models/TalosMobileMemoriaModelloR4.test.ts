// @vitest-environment jsdom

/**
 * Riga 85 (decisione dell'owner 11/11/2026 17:27, punto 2): «Memoria del modello» sul telefono, contro lo store VERO di r4
 * (`impostazioni-contesto.mjs` con `fonteOspite`, come sul telefono) dietro un ponte che fa la rotta `POST /api/v1/context-settings`.
 *   · MMR4-01 chiusa di serie e r4 NON si accende finché la persona non la apre;
 *   · MMR4-02 aperta: i modelli del foglio del Codice (i locali no), salva un numero coi separatori, la riga scritta compare, il cestino la toglie;
 *   · MMR4-03 un numero assurdo non parte e dice perché; r4 che rifiuta ⇒ «Non salvata», lo stato resta quello di r4;
 *   · MMR4-04 r4 che non parte ⇒ la riga «non disponibile», nessun campo;
 *   · MMR4-05 la riga «in uso» dice da dove viene la memoria (scritta da te, più grande del catalogo);
 *   · MMR4-06 senza r4 nell'APK (web) la carta non c'è. I gettoni del tema li prova `modelLabThemeTokenContract.test.ts` (SURFACES).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { computed } from 'vue'
import { existsSync, mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

/* ⛔ LANE-01: lo store VERO di r4 dal percorso composto, col `require` di Node (come `memoriaModelloR4.test.ts`); il pacchetto non lo legge */
const HARNESS_UI = join(resolve(__dirname, '..', '..', '..', '..'), 'harness-ui')
/* lo store arriva fino al nucleo, che vuole `eventsource-parser`: senza `npm ci` in harness-ui le prove che lo leggono (MMR4-02, -03, -05) si saltano, e lo dicono */
const senzaDipendenze = !existsSync(join(HARNESS_UI, 'node_modules', 'eventsource-parser'))
const richiedi = createRequire(import.meta.url)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const createImpostazioniContesto = (opzioni: Record<string, unknown>): any => richiedi(join(HARNESS_UI, 'src', 'impostazioni-contesto.mjs')).createImpostazioniContesto(opzioni)

const r4 = vi.hoisted(() => ({
    disponibile: true,
    pronto: true,
    accensioni: 0,
    rifiuta: false,
    store: null as any,
    richieste: [] as Array<{ metodo: string; percorso: string; corpo?: any }>,
    inUso: null as any,
}))
vi.mock('@/lib/harness/terminalePonte', () => ({
    talosR4Disponibile: async () => r4.disponibile,
    talosR4Pronto: async () => { r4.accensioni += 1; return r4.pronto ? { disponibile: true, acceso: true } : null },
}))
vi.mock('@/lib/harness/r4/clienteR4', () => ({
    talosClienteR4: () => ({
        async richiesta({ metodo, percorso, corpo }: { metodo: 'GET' | 'POST'; percorso: string; corpo?: string }) {
            const letto = corpo === undefined ? undefined : JSON.parse(corpo)
            r4.richieste.push({ metodo, percorso, ...(letto === undefined ? {} : { corpo: letto }) })
            if (percorso.startsWith('/api/v1/context-settings/model-window?model=')) {
                const modello = decodeURIComponent(percorso.split('=')[1])
                return { stato: 200, corpo: JSON.stringify({ data: r4.inUso ? { ...r4.inUso, modello } : { modello, finestra: null, fonte: null, letta: null } }) }
            }
            if (percorso !== '/api/v1/context-settings') return { stato: 404, corpo: '{"error":{"code":"NOT_FOUND"}}' }
            if (metodo === 'POST' && r4.rifiuta) return { stato: 500, corpo: '{"error":{"code":"INTERNAL_ERROR"}}' }
            try {
                return { stato: 200, corpo: JSON.stringify({ data: metodo === 'GET' ? await r4.store.leggi() : await r4.store.scrivi(letto) }) }
            } catch {
                return { stato: 400, corpo: '{"error":{"code":"QUERY_INVALID"}}' }
            }
        },
    }),
}))
vi.mock('@/services/secureKeyStore', () => ({ hasProviderKey: async (id: string) => id === 'groq' }))
const profilo = (provider: string, model: string, display_name: string) => ({ id: `${provider}:${model}`, provider, model, display_name })
vi.mock('@/stores/chatController', () => ({
    useChatController: () => ({ profiles: computed(() => [
        profilo('deepseek', 'deepseek-v4-flash', 'DeepSeek V4 Flash'),
        profilo('openrouter', 'qwen/qwen3-coder', 'Qwen3 Coder'),
        profilo('local', '/data/models/qwen3-4b-q4_k_m.gguf', 'Qwen3 4B'),
    ]) }),
}))

import TalosMobileMemoriaModelloR4 from '@/components/talos/models/TalosMobileMemoriaModelloR4.vue'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'

beforeEach(() => {
    Object.assign(r4, { disponibile: true, pronto: true, accensioni: 0, rifiuta: false, richieste: [], inUso: null })
    r4.store = senzaDipendenze ? null : createImpostazioniContesto({ file: join(mkdtempSync(join(tmpdir(), 'mmr4-')), 'context', 'impostazioni-contesto.json'), fonteOspite: true, avvisa: () => {} })
})

async function aperta() {
    const wrapper = mount(TalosMobileMemoriaModelloR4)
    await flushPromises()
    await wrapper.get('button[aria-controls="talos-model-memory-r4-body"]').trigger('click')
    // lo store vero scrive e legge su disco: flushPromises non basta, si aspetta la risposta di r4 a schermo
    await vi.waitFor(() => expect(wrapper.find('[data-testid="talos-model-memory-r4-value"], [data-testid="talos-model-memory-r4-unavailable"]').exists()).toBe(true))
    await flushPromises()
    return wrapper
}

describe('TalosMobileMemoriaModelloR4 (riga 85)', () => {
    it('MMR4-01 chiusa di serie, e r4 non si accende finché non si apre', async () => {
        const wrapper = mount(TalosMobileMemoriaModelloR4)
        await flushPromises()
        expect(wrapper.get('[data-testid="talos-model-memory-r4"]').text()).toContain('Model memory')
        expect(wrapper.get('button[aria-controls="talos-model-memory-r4-body"]').attributes('aria-expanded')).toBe('false')
        expect(r4.accensioni).toBe(0)
        expect(r4.richieste).toEqual([])
    })

    it.skipIf(senzaDipendenze)('MMR4-02 i modelli del Codice senza i locali; salva, la riga compare, il cestino la toglie', async () => {
        const wrapper = await aperta()
        expect(r4.accensioni).toBe(1)
        const voci = wrapper.getComponent(TalosThemedSelect).props('items').map((v: { value: string }) => v.value)
        expect(voci).toContain('deepseek:deepseek-v4-flash')
        expect(voci).toContain('qwen/qwen3-coder')
        expect(voci.some((v: string) => v.startsWith('locale-ospite:'))).toBe(false)
        expect(voci.some((v: string) => v.startsWith('groq:'))).toBe(true) // fornitore solo del Codice, con la chiave
        expect(wrapper.text()).toContain('No model has a written memory')

        await wrapper.getComponent(TalosThemedSelect).vm.$emit('update:modelValue', 'deepseek:deepseek-v4-flash')
        await wrapper.get('[data-testid="talos-model-memory-r4-value"]').setValue('1,000,000')
        await wrapper.get('[data-testid="talos-model-memory-r4-save"]').trigger('click')
        await vi.waitFor(() => expect(wrapper.find('[data-model="deepseek:deepseek-v4-flash"]').exists()).toBe(true))
        await flushPromises()
        expect(r4.richieste.filter((r) => r.metodo === 'POST')).toEqual([
            { metodo: 'POST', percorso: '/api/v1/context-settings', corpo: { finestreDeiModelli: { 'deepseek:deepseek-v4-flash': 1_000_000 } } },
        ])
        expect(await r4.store.leggi()).toMatchObject({ finestreDeiModelli: { 'deepseek:deepseek-v4-flash': 1_000_000 } })
        expect(wrapper.get('[data-testid="talos-model-memory-r4-status"]').text()).toBe('Saved.')
        const riga = wrapper.get('[data-model="deepseek:deepseek-v4-flash"]')
        expect(riga.text()).toBe('DeepSeek · DeepSeek V4 Flash: memory of 1,000,000 tokens')
        expect((wrapper.get('[data-testid="talos-model-memory-r4-value"]').element as HTMLInputElement).value).toBe('1,000,000')

        await riga.get('button[aria-label="Remove · DeepSeek · DeepSeek V4 Flash"]').trigger('click')
        await vi.waitFor(() => expect(wrapper.find('[data-model="deepseek:deepseek-v4-flash"]').exists()).toBe(false))
        await flushPromises()
        expect((await r4.store.leggi()).finestreDeiModelli ?? {}).toEqual({})
        expect(wrapper.find('[data-model="deepseek:deepseek-v4-flash"]').exists()).toBe(false)
    })

    it.skipIf(senzaDipendenze)('MMR4-03 un numero assurdo non parte; r4 che rifiuta lascia lo stato di r4', async () => {
        const wrapper = await aperta()
        await wrapper.get('[data-testid="talos-model-memory-r4-value"]').setValue('12')
        await wrapper.get('[data-testid="talos-model-memory-r4-save"]').trigger('click')
        await flushPromises()
        expect(r4.richieste.some((r) => r.metodo === 'POST')).toBe(false)
        expect(wrapper.get('[data-testid="talos-model-memory-r4-status"]').attributes('role')).toBe('alert')
        expect(wrapper.get('[data-testid="talos-model-memory-r4-status"]').text()).toBe('Write a whole number of tokens between 4,096 and 10,000,000.')

        r4.rifiuta = true
        await wrapper.get('[data-testid="talos-model-memory-r4-value"]').setValue('200000')
        await wrapper.get('[data-testid="talos-model-memory-r4-save"]').trigger('click')
        await vi.waitFor(() => expect(wrapper.get('[data-testid="talos-model-memory-r4-status"]').text()).toBe('Not saved: try again.'))
        await flushPromises()
        expect(wrapper.get('[data-testid="talos-model-memory-r4-status"]').text()).toBe('Not saved: try again.')
        expect(wrapper.findAll('[data-model-memory-r4-written]')).toHaveLength(0)
    })

    it('MMR4-04 r4 che non parte: la riga «non disponibile», nessun campo', async () => {
        r4.pronto = false
        const wrapper = await aperta()
        expect(wrapper.get('[data-testid="talos-model-memory-r4-unavailable"]').text()).toBe('This setting is not available in this instance.')
        expect(wrapper.find('[data-testid="talos-model-memory-r4-value"]').exists()).toBe(false)
    })

    it.skipIf(senzaDipendenze)('MMR4-05 la riga «in uso» e il segnaposto dicono la memoria di adesso e da dove viene', async () => {
        r4.inUso = { finestra: 300_000, fonte: 'persona', letta: { finestra: 200_000, fonte: 'catalogo' } }
        const wrapper = await aperta()
        expect(wrapper.get('[data-testid="talos-model-memory-r4-in-use"]').text()).toBe('TALOS now uses 300,000 tokens, written by you: larger than the catalog (200,000).')
        expect(wrapper.get('[data-testid="talos-model-memory-r4-value"]').attributes('placeholder')).toBe('300,000')
    })

    it('MMR4-06 senza r4 nell\'APK la carta non c\'è', async () => {
        r4.disponibile = false
        const wrapper = mount(TalosMobileMemoriaModelloR4)
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-model-memory-r4"]').exists()).toBe(false)
    })
})
