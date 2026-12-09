// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import type { TalosPickedFile } from '@/services/nativeFilePicker'

/**
 * ⛔ Riga 70 (owner 11/11/2026 13:30 e 16:35): nella schermata del Codice la carta «Ti fidi di questa cartella?» c'è solo quando il PC
 * chiede (la riga della sessione dice `fiduciaDaChiedere`), il Sì parte per `/api/v1/folder-trust` con la conversazione, e la carta se ne
 * va quando il PC non chiede più. Il montaggio è quello di `codiceR4Allegati.test.ts`.
 */
const SESSIONE = '33333333-3333-4333-8333-333333333333'

const stato = vi.hoisted(() => ({
    richieste: [] as { metodo: string; percorso: string; corpo?: string }[],
    allegati: [] as Record<string, unknown>[],
    lette: [] as string[],
    rispostaFile: null as null | ((o: { uri: string; nome: string; testo: boolean }) => Promise<Record<string, unknown>>),
    file: [] as TalosPickedFile[],
    shell: { image_attachment_consent: 'allow' as 'allow' | 'ask' | 'deny' },
    permessi: 'On request',
    fiducia: {} as Record<string, unknown>,
}))
vi.mock('vue-router', async () => {
    const { reactive } = await import('vue')
    const rotta = reactive({ params: { id: '33333333-3333-4333-8333-333333333333' } })
    return { useRoute: () => rotta, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }
})
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: async () => ({ disponibile: true, acceso: true, porta: 4178, cartella: '/w' }) }))
vi.mock('@/services/secureKeyStore', () => ({ getProviderKey: async () => null }))
vi.mock('@/services/nativeCamera', () => ({ createTalosNativeCamera: () => ({ pickPhotos: async () => [], takePhoto: async () => [] }) }))
vi.mock('@/services/nativeFilePicker', () => ({ createNativeFilePicker: () => ({ pickFiles: async () => stato.file }) }))
vi.mock('@/stores/chatController', async () => {
    const { ref, reactive } = await import('vue')
    const chat = {
        profiles: ref<TalosMobileModelProfileView[]>([]), discoveryProblems: ref([]), refreshingModels: ref(false),
        endpoints: reactive<Record<string, string | null>>({}), selectedModelId: ref<string | null>(null), effort: ref('medium'),
    }
    return { useChatController: () => chat }
})
vi.mock('@/lib/harness/r4/clienteR4', () => ({
    talosClienteR4: (): TalosR4ClientePonte => ({
        richiesta: async (r) => {
            stato.richieste.push(r)
            const ok = (d: unknown) => ({ stato: 200, corpo: JSON.stringify(d) })
            if (r.metodo === 'GET' && r.percorso === '/api/v1/sessions') return ok({ ok: true, data: { items: [{ sessionId: SESSIONE, nome: 'Prova', permessi: stato.permessi, permessiPerAttrezzo: {}, modello: 'deepseek:deepseek-v4-pro', reasoning: null, ...stato.fiducia }] } })
            if (r.percorso === '/api/v1/folder-trust') { stato.permessi = 'Full access'; stato.fiducia = {}; return ok({ ok: true, data: { fidata: true, cambiate: [SESSIONE] } }) }
            return ok({ ok: true, data: {} })
        },
        allegaFile: async (o) => { stato.allegati.push(o); return stato.rispostaFile!(o) },
        immagineScelta: async ({ uri }) => { stato.lette.push(uri); return { tipo: 'image/png', base64: 'iVBORw==' } },
        immagine: async () => ({ stato: 404, tipo: '', base64: '' }),
        apriFlusso: async () => undefined,
        chiudiFlusso: async () => undefined,
        apriTerminale: async () => undefined,
        scriviTerminale: async () => undefined,
        ridimensionaTerminale: async () => undefined,
        chiudiTerminale: async () => undefined,
        addListener: async () => ({ remove: async () => undefined }),
    }),
}))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({
        state: {
            chat_layout: { message_style: 'sections', bubble_scale: 'large' },
            shell: { debug_diagnostics: false, streaming_animation: 'fade', composer_shape: 'calm', composer_plus: 'dropdown', codice_model: null, codice_effort: null, ...stato.shell },
            voice: { dictation_language: 'auto' },
        },
        setShell: async () => undefined,
    }),
}))
vi.mock('@/composables/useTalosMobileDictation', async () => {
    const { ref } = await import('vue')
    return { useTalosMobileDictation: () => ({ visible: ref(true), status: ref('idle'), level: ref(0), error: ref(''), errorCode: ref(null), toggle: vi.fn(), cancel: vi.fn(), finisci: vi.fn(), dimenticaErrore: vi.fn() }) }
})

import CodiceR4Screen from '@/screens/CodiceR4Screen.vue'

async function asciuga() { for (let i = 0; i < 8; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
const carta = () => document.querySelector('[data-testid="talos-codice-r4-fiducia"]')

afterEach(() => {
    document.body.innerHTML = ''
    stato.richieste = []
    stato.permessi = 'On request'
    stato.fiducia = {}
})

describe('riga 70: la carta della fiducia nella schermata del Codice', () => {
    it('FID-SCR-01 il PC chiede: la carta compare, il Sì va alla rotta con la conversazione, la carta se ne va', async () => {
        stato.fiducia = { fiduciaDaChiedere: true, pienoTrattenuto: true }
        const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
        await asciuga()
        expect(carta()).not.toBeNull()
        ;(carta()!.querySelector('[data-scelta="si"]') as HTMLButtonElement).click()
        await asciuga()
        const fiducia = stato.richieste.filter((r) => r.percorso === '/api/v1/folder-trust')
        expect(fiducia).toEqual([{ metodo: 'POST', percorso: '/api/v1/folder-trust', corpo: JSON.stringify({ sessionId: SESSIONE, fidata: true }) }])
        expect(carta()).toBeNull()
        w.unmount()
    })

    it('FID-SCR-02 il PC non chiede (una chat del telefono, o una cartella già fidata): nessuna carta', async () => {
        const w = mount(CodiceR4Screen, { attachTo: document.body, global: { stubs: { teleport: true } } })
        await asciuga()
        expect(carta()).toBeNull()
        expect(stato.richieste.some((r) => r.percorso === '/api/v1/folder-trust')).toBe(false)
        w.unmount()
    })
})
