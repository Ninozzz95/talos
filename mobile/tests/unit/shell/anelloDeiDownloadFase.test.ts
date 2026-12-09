// @vitest-environment jsdom

/**
 * Riga 283, voce m (stato 0153 del 08/12): il pulsante dei download nell'intestazione diceva «Sto scaricando» anche
 * quando il download era in pausa o fallito. La prova monta il percorso vero: la barra immersiva dell'app carica
 * l'anello pigro, l'anello legge lo store dei trasferimenti vero, e solo il ponte nativo è finto.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import type { TalosTransferPhase, TalosTransferStatus } from '@/services/modelTransfer'

const finto = (name: string) => ({ __esModule: true, default: { name, render: () => null } })
vi.mock('@/components/shell/TalosMobileNotificationBell.vue', () => finto('TalosMobileNotificationBell'))
vi.mock('@/components/updates/TalosMobileUpdateSignal.vue', () => finto('TalosMobileUpdateSignal'))
vi.mock('@/components/shell/TalosMobileChatOptionsMenu.vue', () => finto('TalosMobileChatOptionsMenu'))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const ponte = vi.hoisted(() => ({ phase: 'running' as string }))
vi.mock('@/services/modelTransfer', () => ({
    talosModelTransferStatus: async (): Promise<TalosTransferStatus> => {
        const phase = ponte.phase as Exclude<TalosTransferPhase, 'idle'>
        const row = {
            id: 't1', jobId: 1, createdAtMs: 1, phase, active: ['queued', 'running', 'pausing', 'verifying'].includes(phase), repo: 'unsloth/Qwen3.5-4B-GGUF',
            revision: 'main', paths: ['a.gguf'], modelName: 'Qwen3.5 4B', haveBytes: 1, totalBytes: 4,
            runner: 'USER_INITIATED_JOB' as const, networkBound: true, failure: phase === 'failed' ? 'net' : null, resumable: true,
        }
        return { ...row, items: [row], paths: [...row.paths], readFailure: null, completed: [] }
    },
    talosAcknowledgeArrivals: async () => undefined,
    talosCancelModelTransfer: async () => ({ ok: true }),
    talosPauseModelTransfer: async () => ({ ok: true }),
    talosResumeModelTransfer: async () => ({ ok: true }),
    talosStartModelTransfer: async () => ({ ok: true }),
}))

const { default: TalosMobileImmersiveChrome } = await import('@/components/shell/TalosMobileImmersiveChrome.vue')
const i18n = config.global.plugins[0] as unknown as {
    global: { locale: { value: string }, setLocaleMessage(locale: string, messages: unknown): void }
}

async function etichetta(phase: string, locale: 'it' | 'en'): Promise<string> {
    ponte.phase = phase
    i18n.global.locale.value = locale
    const w = mount(TalosMobileImmersiveChrome, { props: { activeTitle: 'Chat', busy: false, canGoIncognito: false } })
    // L'anello è pigro (`defineAsyncComponent`): la prima volta il modulo arriva dal disco, non in un giro solo.
    for (let i = 0; i < 100 && !w.find('[data-testid="talos-download-center-trigger"]').exists(); i += 1) {
        await flushPromises()
        await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const label = w.get('[data-testid="talos-download-center-trigger"]').attributes('aria-label') ?? ''
    w.unmount()
    return label
}

describe('riga 283 m: la parola del pulsante dei download segue lo stato vero', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
        i18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
        i18n.global.setLocaleMessage('en', TALOS_EN_MESSAGES)
    })
    afterEach(() => { vi.useRealTimers(); i18n.global.locale.value = 'it' })

    it('mentre scarica dice che sta scaricando', async () => {
        expect(await etichetta('running', 'it')).toBe('Sto scaricando: Qwen3.5 4B 25%')
        expect(await etichetta('running', 'en')).toBe('Downloading: Qwen3.5 4B 25%')
    })

    it('in pausa dice «In pausa», non «Sto scaricando»', async () => {
        expect(await etichetta('paused', 'it')).toBe('In pausa: Qwen3.5 4B 25%')
        expect(await etichetta('paused', 'en')).toBe('Paused: Qwen3.5 4B 25%')
    })

    it('fallito dice «Download interrotto», non «Sto scaricando»', async () => {
        expect(await etichetta('failed', 'it')).toBe('Download interrotto: Qwen3.5 4B 25%')
        expect(await etichetta('failed', 'en')).toBe('Download interrupted: Qwen3.5 4B 25%')
    })

    it('in coda, in pausa a metà e in verifica non dice «Sto scaricando»', async () => {
        for (const phase of ['waiting', 'queued', 'pausing', 'verifying']) {
            expect(await etichetta(phase, 'it')).not.toContain('Sto scaricando')
            expect(await etichetta(phase, 'en')).not.toContain('Downloading')
        }
    })
})
