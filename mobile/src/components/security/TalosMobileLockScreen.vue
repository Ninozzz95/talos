<script setup lang="ts">
/**
 * F2-T6 — app lock screen. Full-screen gate over the workspace: unlocks ONLY
 * through a verified PIN or a real OS success: the fingerprint, or the device
 * unlock when the PIN cannot be asked for (no skip, no fake session).
 * Loaded as an async chunk by App.vue only when the lock is armed.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Capacitor } from '@capacitor/core'
import { Keyboard } from '@capacitor/keyboard'
import { useTalosI18n } from '@/i18n'
import { Fingerprint, Loader2, LockKeyhole } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
    appLockThrottleRemainingMs,
    requestBiometricUnlock,
    requestDeviceUnlock,
    talosAppLockPinState,
    talosDeviceHasScreenLock,
    verifyAppLockPin,
    type TalosAppLockPinState,
} from '@/services/appLock'
import { unlockTalosDatabase } from '@/services/databaseProtection'
import {
    armTalosBiometricUnlock,
    talosBiometricUnlockIsArmed,
    peekTalosDatabaseKey,
    talosDatabaseKeyIsProtected,
    unlockTalosDatabaseKeyWithBiometrics,
} from '@/services/databaseKey'
import { talosBiometricKeyWasCancelled } from '@/services/biometricKeyWrap'
import { talosLightImpact } from '@/services/haptics'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'

const props = defineProps<{
    biometricEnabled: boolean
    booting?: boolean
    /** What the gate read about the PIN; this screen reads it again by itself on «Retry» and for the fingerprint. */
    pinState?: TalosAppLockPinState
}>()

const emit = defineEmits<{
    unlocked: []
}>()

const { t } = useTalosI18n()
const pin = ref('')
const error = ref<string | null>(null)
const verifying = ref(false)
const biometricCancelled = ref(false)
const pinField = ref<HTMLInputElement | null>(null)
/** The PIN cannot be asked for: a sentence and «Retry» stand in for the form. Any other way in belongs here too. */
const problem = ref<'illeggibile' | 'perso' | null>(null)
/** Whether the device has a lock of its own. Asked only after a «Retry» that did not help; `null` offers nothing. */
const deviceLock = ref<boolean | null>(null)
const deviceRefused = ref(false)
/** The PIN was right and the data did not open. From the second time the PIN alone leads nowhere. */
const dataFailures = ref(0)

// Debt S3 — attempt throttling. The gate itself lives in the service (it is
// persisted, so killing the app does not reset it); the screen mirrors it so
// the user sees a countdown instead of a PIN that silently stops working.
// The database key is wrapped by the PIN, so a fingerprint cannot derive it —
// offering biometrics on its own unlocked the SCREEN over a locked database:
// the user saw their chats and the first send failed.
//
// Owner 2026-07-26 chose the real fix over that refusal: the key is wrapped a
// SECOND time by a hardware Keystore key that a live scan releases. So the
// fingerprint is offered when, and only when, that copy exists. `keyNeedsPin`
// now means "protected, and no biometric copy yet" — the first unlock after
// setting a PIN, and every unlock afterwards if the user declined biometrics.
const keyNeedsPin = ref(false)
const throttleMs = ref(0)
const throttled = computed(() => throttleMs.value > 0)
const throttleLabel = computed(() => {
    const seconds = Math.ceil(throttleMs.value / 1000)
    if (seconds >= 60) {
        const minutes = Math.ceil(seconds / 60)
        return minutes === 1
            ? t('lock.tooManyMinutesOne')
            : t('lock.tooManyMinutesMany', { count: minutes })
    }
    return seconds === 1
        ? t('lock.tooManySecondsOne')
        : t('lock.tooManySecondsMany', { count: seconds })
})

let countdown: ReturnType<typeof setInterval> | null = null
let alive = true
async function refreshThrottle(): Promise<void> {
    const remaining = await appLockThrottleRemainingMs().catch(() => 0)
    // SF: a biometric success can unmount this screen while the read is still
    // in flight — installing an interval afterwards holds the scope for the
    // whole lockout.
    if (!alive) return
    throttleMs.value = remaining
    if (!throttled.value || countdown !== null) return
    // SF: WebView timers are throttled in background, so a decrementing
    // counter drifts. Track the DEADLINE and recompute every tick.
    const deadline = Date.now() + remaining
    countdown = setInterval(() => {
        throttleMs.value = Math.max(0, deadline - Date.now())
        if (!throttled.value && countdown !== null) {
            clearInterval(countdown)
            countdown = null
        }
    }, 1000)
}
onBeforeUnmount(() => {
    alive = false
    if (countdown !== null) clearInterval(countdown)
})

// R1-3 — the lock was an overlay over a LIVE workspace (focusable behind it).
// Teleported to body + shared modality: #app goes inert, Tab is trapped.
const root = ref<HTMLElement | null>(null)
const { trapTab } = useTalosModalSurface(root)

function unlock(): void {
    void talosLightImpact()
    emit('unlocked')
}

function showPinState(state: TalosAppLockPinState): void {
    if (state === 'nessuno') return unlock()
    const next = state === 'presente' ? null : state
    if (next === problem.value) return
    problem.value = next
    if (!next) deviceLock.value = null
    void nextTick(promptForUnlock)
}
watch(() => props.pinState, (state) => { if (state && state !== 'nessuno') showPinState(state) }, { immediate: true })

async function retryPinState(): Promise<void> {
    if (verifying.value) return
    verifying.value = true
    deviceRefused.value = false
    const state = await talosAppLockPinState()
    const stillClosed = state === 'illeggibile' || state === 'perso'
    const lock = stillClosed ? await talosDeviceHasScreenLock() : null
    verifying.value = false
    if (!alive) return
    deviceLock.value = lock
    showPinState(state)
}

/** The device's own unlock stands in for a PIN that cannot be asked for, or that opens nothing, this once. A PIN that reads again comes first. */
async function unlockWithDevice(): Promise<void> {
    if (verifying.value) return
    verifying.value = true
    deviceRefused.value = false
    const state = await talosAppLockPinState()
    const askDevice = state === 'illeggibile' || state === 'perso' || (state === 'presente' && dataFailures.value > 1)
    if (alive) showPinState(state)
    const opened = askDevice && alive && await requestDeviceUnlock(t('lock.title'))
    verifying.value = false
    if (!askDevice || !alive) return
    if (opened) unlock()
    else deviceRefused.value = true
}

async function submitPin(): Promise<void> {
    if (verifying.value || !pin.value || throttled.value) return
    biometricCancelled.value = false
    verifying.value = true
    error.value = null
    try {
        if (await verifyAppLockPin(pin.value)) {
            // Debt S1: the PIN is the database key now. Unlocking the screen
            // without unwrapping it would show an empty workspace over data
            // that is still there — worse than staying locked.
            if (await unlockTalosDatabase(pin.value)) {
                // The PIN has just proven itself, which is the only moment we
                // are entitled to make a second door onto this key. Arming asks
                // for a scan, so it must not block the unlock: a refusal there
                // leaves the user with the PIN, exactly as before.
                if (props.biometricEnabled && !await talosBiometricUnlockIsArmed().catch(() => true)) {
                    const key = peekTalosDatabaseKey()
                    if (key) await armTalosBiometricUnlock(key).catch(() => {})
                }
                unlock()
            } else {
                error.value = t('lock.acceptedDataFailed')
                pin.value = ''
                dataFailures.value += 1
                if (dataFailures.value > 1) deviceLock.value = await talosDeviceHasScreenLock()
            }
        } else {
            error.value = t('lock.wrongPinRetry')
            pin.value = ''
            await refreshThrottle()
        }
    } catch {
        // The keystore did not answer: that says nothing about this PIN, which stays in the field and counts nothing.
        showPinState('illeggibile')
    } finally {
        verifying.value = false
    }
    if (error.value && !problem.value) void nextTick(openKeyboard)
}

/** Focus alone moves the cursor: Android opens the keyboard only after a touch in the field, or when asked. */
function openKeyboard(): void {
    if (!alive || !pinField.value) return
    pinField.value.focus()
    if (Capacitor.isNativePlatform()) void Keyboard.show().catch(() => {})
}

async function tryBiometric(): Promise<void> {
    const state = await talosAppLockPinState()
    if (!alive) return
    if (state !== 'presente') return showPinState(state)
    const protectedKey = await talosDatabaseKeyIsProtected().catch(() => null)
    if (protectedKey === null) return showPinState('illeggibile')
    if (!protectedKey) {
        // No managed key: the screen is the only thing locked, so the OS prompt
        // alone is a truthful gate.
        if (await requestBiometricUnlock(t('lock.title'))) unlock()
        return
    }
    if (!await talosBiometricUnlockIsArmed().catch(() => false)) {
        keyNeedsPin.value = true
        error.value = t('lock.biometricNeedsPin')
        openKeyboard()
        return
    }
    try {
        // This does open the database: the Keystore releases the unwrapping key
        // only for a live scan, so success here is real access, not a screen
        // dismissal over data that is still sealed.
        await unlockTalosDatabaseKeyWithBiometrics()
        unlock()
    } catch (failure) {
        keyNeedsPin.value = true
        // A cancel is the user choosing the PIN, not a fault worth an alarm.
        biometricCancelled.value = talosBiometricKeyWasCancelled(failure)
        error.value = biometricCancelled.value ? null : t('lock.biometricUnavailable')
        openKeyboard()
    }
}

function promptForUnlock(): void {
    if (props.booting || !alive) return
    if (problem.value) {
        root.value?.querySelector('button')?.focus()
    } else if (props.biometricEnabled) {
        void tryBiometric()
    } else {
        // PIN-only unlock: focus straight into the field — no extra tap.
        openKeyboard()
    }
}

onMounted(() => {
    void refreshThrottle()
    void talosDatabaseKeyIsProtected()
        .then((value) => { keyNeedsPin.value = value })
        .catch(() => { keyNeedsPin.value = false })
    // The modal already owns focus and blocks the workspace. Only the native
    // keyboard or biometric prompt needs to wait for the logo to leave the DOM.
    if (props.booting) watch(() => props.booting, promptForUnlock, { once: true, flush: 'post' })
    else promptForUnlock()
})
</script>

<template>
    <Teleport to="body">
    <div
        ref="root"
        data-testid="talos-lock-screen"
        role="dialog"
        aria-modal="true"
        :aria-label="$t('lock.lockedLabel')"
        tabindex="-1"
        class="lock-screen pointer-events-auto fixed inset-0 z-[120] bg-[var(--talos-background)]"
        @keydown="trapTab"
    >
        <div class="grid size-16 place-items-center rounded-full bg-[var(--talos-active)]">
            <LockKeyhole class="size-8 text-[var(--talos-accent,var(--primary))]" aria-hidden="true" />
        </div>
        <div class="text-center">
            <h1 class="text-xl font-semibold text-[var(--talos-text,var(--foreground))]">
                {{ $t('lock.title') }}
            </h1>
            <p v-if="!problem" id="talos-lock-purpose" class="mt-1 text-sm text-[var(--talos-muted,var(--muted-foreground))]">{{ $t('lock.enterToContinue') }}</p>
        </div>

        <div v-if="problem" class="flex w-full max-w-[280px] flex-col gap-3">
            <p id="talos-lock-feedback" role="alert" class="text-center text-sm text-[var(--talos-danger)]">
                {{ problem === 'perso' ? $t('lock.pinLost') : $t('lock.pinUnreadable') }}
            </p>
            <Button
                type="button"
                :aria-busy="verifying"
                data-testid="talos-lock-retry"
                :disabled="booting || verifying"
                class="talos-pressable h-auto whitespace-normal min-h-12 rounded-full bg-[var(--talos-accent,var(--primary))] text-sm font-medium text-[var(--talos-accent-contrast,var(--primary-foreground))]"
                @click="retryPinState"
            >
                <span v-if="verifying" role="status" class="inline-flex items-center gap-2">
                    <Loader2 class="size-4 animate-spin" aria-hidden="true" />
                    {{ t('b20Accesso.checking') }}
                </span>
                <span v-else>{{ $t('common.retry') }}</span>
            </Button>
        </div>
        <form v-else class="flex w-full max-w-[280px] flex-col gap-3" @submit.prevent="submitPin">
            <input
                ref="pinField"
                v-model="pin"
                data-testid="talos-lock-pin"
                :disabled="booting"
                type="password"
                inputmode="numeric"
                maxlength="12"
                pattern="[0-9]*"
                enterkeyhint="done"
                autocomplete="off"
                :aria-label="$t('lock.pin')"
                :aria-invalid="error === t('lock.wrongPinRetry') || undefined"
                :aria-describedby="throttled || error || biometricCancelled ? 'talos-lock-purpose talos-lock-feedback' : 'talos-lock-purpose'"
                class="min-h-12 rounded-xl border border-[var(--talos-border,var(--border))] bg-[var(--talos-panel,var(--card))] px-4 text-center text-lg tracking-[0.5em] text-[var(--talos-text,var(--foreground))] outline-none focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
            >
            <p v-if="throttled" id="talos-lock-feedback" role="status" data-testid="talos-lock-throttle" class="text-center text-sm text-[var(--talos-danger)]">{{ throttleLabel }}</p>
            <p v-else-if="error" id="talos-lock-feedback" role="alert" class="text-center text-sm text-[var(--talos-danger)]">{{ error }}</p>
            <p v-else-if="biometricCancelled" id="talos-lock-feedback" role="status" class="text-center text-sm text-[var(--talos-muted)]">
                {{ t('b20Accesso.cancelled') }}
            </p>
            <Button
                type="submit"
                :aria-busy="verifying"
                data-testid="talos-lock-submit"
                :disabled="booting || verifying || !pin || throttled"
                @mousedown.prevent
                @click.prevent="submitPin"
                class="talos-pressable h-auto whitespace-normal min-h-12 rounded-full bg-[var(--talos-accent,var(--primary))] text-sm font-medium text-[var(--talos-accent-contrast,var(--primary-foreground))]"
            >
                <span v-if="verifying" role="status" class="inline-flex items-center gap-2">
                    <Loader2 class="size-4 animate-spin" aria-hidden="true" />
                    {{ t('b20Accesso.checking') }}
                </span>
                <span v-else>{{ $t('lock.unlock') }}</span>
            </Button>
        </form>

        <Button
            v-if="biometricEnabled && !keyNeedsPin && !problem"
            type="button"
            variant="ghost"
            data-testid="talos-lock-biometric"
            :disabled="booting"
            class="talos-pressable h-auto whitespace-normal min-h-touch gap-2 text-sm text-[var(--talos-muted,var(--muted-foreground))]"
            @click="tryBiometric"
        >
            <Fingerprint class="size-4" aria-hidden="true" />
            {{ $t('lock.useBiometrics') }}
        </Button>
        <p v-if="deviceRefused || deviceLock === false" role="status" data-testid="talos-lock-device-note" class="text-center text-sm text-[var(--talos-muted)]">
            {{ deviceLock === false ? $t('lock.deviceUnlockMissing') : $t('lock.deviceUnlockRefused') }}
        </p>
        <Button
            v-if="deviceLock"
            type="button"
            variant="ghost"
            data-testid="talos-lock-device"
            :disabled="booting || verifying"
            class="talos-pressable h-auto whitespace-normal min-h-touch gap-2 text-sm text-[var(--talos-muted,var(--muted-foreground))]"
            @click="unlockWithDevice"
        >
            <LockKeyhole class="size-4" aria-hidden="true" />
            {{ $t('lock.deviceUnlock') }}
        </Button>
    </div>
    </Teleport>
</template>

<style scoped>
.lock-screen {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: safe center;
    gap: 16px;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: max(20px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right))
             max(20px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left));
    overflow-wrap: anywhere;
}
.lock-screen > * { flex: none; max-width: min(100%, 360px); }
</style>
