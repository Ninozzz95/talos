import { ref, watch } from 'vue'
import type { TalosAppLockPinState } from '@/services/appLock'

/**
 * Whether the PIN screen is up, for the cold start and for the return from the background.
 *
 * With the lock flag on the screen closes BEFORE the keystore answers: a read can take up to its time limit, and
 * that long the chats would be on show. Only a certain «no PIN» opens it again.
 */
export function useTalosPinGate(enabled: () => boolean) {
    const locked = ref(false)
    const pinState = ref<TalosAppLockPinState>('presente')
    /** Until the first answer nobody knows whether there is a PIN: the app stays covered. */
    const reading = ref(true)

    async function read(): Promise<TalosAppLockPinState> {
        pinState.value = await import('@/services/appLock')
            .then((module) => module.talosAppLockPinState())
            .catch(() => 'illeggibile' as const)
        return pinState.value
    }

    async function close(now = enabled()): Promise<void> {
        if (now && !locked.value) {
            pinState.value = 'presente'
            locked.value = true
        }
        const state = await read()
        if (state === 'nessuno') locked.value = false
        // Closed before the read: the right PIN may have opened it since.
        else if (!now) locked.value = true
        reading.value = false
    }

    // Closed only because the choices could not be read: once they are, with the lock off, it opens by itself.
    watch(enabled, async (on) => {
        if (!on && locked.value && await read() === 'nessuno') locked.value = false
    })

    return { locked, pinState, reading, close, needed: async () => enabled() || await read() !== 'nessuno' }
}
