import { computed, reactive, readonly, type ComputedRef } from 'vue'
import { Preferences } from '@capacitor/preferences'
import { talosBridgeCall } from '@/lib/talosBridge'

/**
 * Owner 2026-07-24 (Claude-style Settings): a LOCAL account — a display name
 * and an avatar initial, persisted on device. No sign-in: the app is
 * local-first with no backend. The «Continue with Google/Apple · Soon» buttons
 * that only answered «not yet» were removed on 2026-12-02 (line 0.1.52);
 * `auth_provider` still parses 'google'/'apple' so a stored value stays readable.
 */
export type TalosAccountProvider = 'local' | 'google' | 'apple'

export interface TalosAccountState {
    display_name: string
    auth_provider: TalosAccountProvider
}

export interface TalosAccountStore {
    readonly state: Readonly<TalosAccountState>
    readonly initial: ComputedRef<string>
    hydrate(): Promise<void>
    setDisplayName(name: string): Promise<void>
}

const ACCOUNT_KEY = 'talos.mobile.account'

/**
 * The avatar initial for a display name — a whole leading grapheme (code POINT,
 * so an emoji/astral first char stays intact), uppercased; 'T' when empty.
 * Exported so the wizard's live preview shares the store's exact rule.
 */
export function talosAccountInitialFrom(name: string): string {
    const trimmed = name.trim()
    return trimmed ? [...trimmed][0]!.toUpperCase() : 'T'
}

function parseAccount(value: string | null): TalosAccountState {
    const base: TalosAccountState = { display_name: '', auth_provider: 'local' }
    if (!value) return base
    try {
        const record = JSON.parse(value) as Record<string, unknown>
        return {
            display_name: typeof record.display_name === 'string' ? record.display_name.slice(0, 60) : '',
            // Only 'local' is ever written today; the others stay readable.
            auth_provider: record.auth_provider === 'google' || record.auth_provider === 'apple' ? record.auth_provider : 'local',
        }
    } catch {
        return base
    }
}

let singleton: TalosAccountStore | null = null

export function useTalosAccountStore(): TalosAccountStore {
    if (singleton) return singleton
    const state = reactive<TalosAccountState>({ display_name: '', auth_provider: 'local' })

    // SF-critic m4: talosAccountInitialFrom splits by code POINT so an
    // emoji/astral first char yields a whole glyph, not a lone surrogate.
    const initial = computed(() => talosAccountInitialFrom(state.display_name))

    async function persist(): Promise<void> {
        await talosBridgeCall('TALOS_ACCOUNT_PERSIST', () => Preferences.set({
            key: ACCOUNT_KEY,
            value: JSON.stringify({ display_name: state.display_name, auth_provider: state.auth_provider }),
        }))
    }

    singleton = {
        state: readonly(state) as Readonly<TalosAccountState>,
        initial,
        async hydrate() {
            const { value } = await talosBridgeCall('TALOS_ACCOUNT_HYDRATE', () => Preferences.get({ key: ACCOUNT_KEY }))
            const parsed = parseAccount(value ?? null)
            state.display_name = parsed.display_name
            state.auth_provider = parsed.auth_provider
        },
        async setDisplayName(name) {
            state.display_name = name.trim().slice(0, 60)
            await persist()
        },
    }
    return singleton
}

export function __resetAccountStoreForTests(): void {
    singleton = null
}
