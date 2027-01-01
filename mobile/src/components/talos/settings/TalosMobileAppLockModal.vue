<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useTalosI18n } from '@/i18n'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import { Fingerprint, ShieldCheck, X } from '@lucide/vue'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'
import { Button } from '@/components/ui/button'
import TalosMobilePinInput from '@/components/talos/settings/TalosMobilePinInput.vue'
import {
    biometricUnlockAvailable,
    clearAppLock,
    requestBiometricUnlock,
    assertAppLockPin,
    verifyAppLockPin,
    appLockThrottleRemainingMs,
} from '@/services/appLock'

/**
 * F5-#32 (owner) — the PIN journey is a dedicated FULLSCREEN modal, not an
 * inline form: `setup` walks 6-digit PIN → confirm (auto-arms on match);
 * `verify` gates disabling behind the current PIN (legacy 4-8 digits via the
 * explicit Confirm) or biometrics when enabled.
 */
const props = defineProps<{
    mode: 'setup' | 'verify'
    biometricEnabled?: boolean
}>()
const { t } = useTalosI18n()

const emit = defineEmits<{
    close: []
    /** setup: PIN chosen, nothing saved yet (the caller arms the lock with it) · verify: identity confirmed (caller disarms). */
    completed: [pin?: string]
}>()

const surfaceRoot = ref<HTMLElement | null>(null)
// SF5-4: the fullscreen PIN modal honors the same modality contract as the
// composer sheets — inert app root, Tab trap, opener focus restore.
const { trapTab } = useTalosModalSurface(surfaceRoot)

const stage = ref<'pin' | 'confirm'>('pin')
const pin = ref('')
const pinConfirm = ref('')
const verifyValue = ref('')
const error = ref<string | null>(null)
const biometricAvailable = ref(false)
const pinInput = ref<InstanceType<typeof TalosMobilePinInput> | null>(null)
const confirmInput = ref<InstanceType<typeof TalosMobilePinInput> | null>(null)
const verifyInput = ref<InstanceType<typeof TalosMobilePinInput> | null>(null)

onMounted(async () => {
    biometricAvailable.value = await biometricUnlockAvailable().catch(() => false)
})

function onSetupPinComplete(): void {
    error.value = null
    try {
        assertAppLockPin(pin.value)
    } catch (cause) {
        // Said here, before the same digits are asked for a second time.
        error.value = refusal(cause)
        pinInput.value?.clear()
        return
    }
    stage.value = 'confirm'
}

function refusal(cause: unknown): string {
    return talosTranslatableErrorMessage(cause, t)
        ?? (cause instanceof Error ? cause.message : t('lock.pinSaveFailed'))
}

async function onSetupConfirmComplete(): Promise<void> {
    if (pinConfirm.value !== pin.value) {
        error.value = t('lock.pinsMismatch')
        confirmInput.value?.clear()
        return
    }
    try {
        assertAppLockPin(pin.value)
        // Debt S1: the caller wraps the database key with the PIN and only then saves it: saved here, a protection
        // that fails would leave the new PIN over the old key. It is never persisted in the clear.
        emit('completed', pin.value)
    } catch (cause) {
        error.value = refusal(cause)
    }
}

async function onVerifySubmit(): Promise<void> {
    error.value = null
    try {
        if (await verifyAppLockPin(verifyValue.value)) {
            emit('completed')
            return
        }
    } catch {
        // The keystore did not answer: that says nothing about this PIN, which stays in the field and counts nothing.
        error.value = t('lock.pinUnreadable')
        return
    }
    // Debt S3: after three misses the CORRECT PIN is refused too — saying
    // "not recognized" there would be a lie by this codebase's own standard.
    const waiting = await appLockThrottleRemainingMs().catch(() => 0)
    error.value = waiting > 0
        ? t('lock.tooManySecondsShort', { count: Math.ceil(waiting / 1000) })
        : t('lock.pinNotRecognized')
    verifyInput.value?.clear()
}

async function verifyWithBiometrics(): Promise<void> {
    error.value = null
    if (await requestBiometricUnlock(t('lock.disableBiometricPrompt'))) {
        emit('completed')
        return
    }
    error.value = t('lock.biometricConfirmFailed')
}

defineExpose({ clearAppLock })
</script>

<template>
    <Teleport to="body">
    <div
        ref="surfaceRoot"
        data-testid="talos-applock-modal"
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        aria-labelledby="talos-pin-title"
        aria-describedby="talos-pin-description"
        class="fixed inset-0 z-[85] flex flex-col bg-[var(--talos-window-bg,var(--talos-background))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-[var(--talos-text)] outline-none"
        @keydown.escape="emit('close')"
        @keydown="trapTab"
    >
        <header class="flex shrink-0 items-center px-3">
            <button
                type="button"
                :aria-label="t('common.cancel')"
                class="talos-pressable flex min-h-touch min-w-touch items-center justify-center rounded-full text-[var(--talos-muted)]"
                @click="emit('close')"
            >
                <X class="size-5" aria-hidden="true" />
            </button>
        </header>

        <!-- my-auto centres the content where it fits; on short screens it scrolls from the top instead of being cut. -->
        <div class="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-4">
        <div class="pin-content my-auto flex flex-col items-center gap-4 py-4">
            <span class="flex size-14 shrink-0 items-center justify-center rounded-full bg-[var(--talos-active)]">
                <ShieldCheck class="size-7 text-[var(--talos-accent)]" aria-hidden="true" />
            </span>

            <template v-if="mode === 'setup'">
                <template v-if="stage === 'pin'">
                    <div class="text-center">
                        <h2 id="talos-pin-title" aria-live="polite" class="text-lg font-semibold">{{ t('lock.chooseSixDigit') }}</h2>
                        <p id="talos-pin-description" class="mt-1 text-sm text-[var(--talos-muted)]">{{ t('lock.neverLeaves') }}</p>
                    </div>
                    <TalosMobilePinInput
                        ref="pinInput"
                        v-model="pin"
                        :label="t('lock.newPin')"
                        testid="talos-applock-pin"
                        autofocus
                        @complete="onSetupPinComplete"
                    />
                </template>
                <template v-else>
                    <div class="text-center">
                        <h2 id="talos-pin-title" aria-live="polite" class="text-lg font-semibold">{{ t('lock.confirmTitle') }}</h2>
                        <p id="talos-pin-description" class="mt-1 text-sm text-[var(--talos-muted)]">{{ t('lock.repeatDigits') }}</p>
                    </div>
                    <TalosMobilePinInput
                        ref="confirmInput"
                        v-model="pinConfirm"
                        :label="t('lock.confirmPin')"
                        testid="talos-applock-pin-confirm"
                        autofocus
                        @complete="onSetupConfirmComplete"
                    />
                </template>
            </template>

            <template v-else>
                <div class="text-center">
                    <h2 id="talos-pin-title" aria-live="polite" class="text-lg font-semibold">{{ t('b20Accesso.remove') }}</h2>
                    <p id="talos-pin-description" class="mt-1 text-sm text-[var(--talos-muted)]">{{ t('lock.enterPin') }}</p>
                </div>
                <TalosMobilePinInput
                    ref="verifyInput"
                    v-model="verifyValue"
                    :length="8"
                    :label="t('lock.currentPin')"
                    testid="talos-applock-verify"
                    autofocus
                />
                <Button
                    type="button"
                    data-testid="talos-applock-verify-submit"
                    :disabled="verifyValue.length < 4"
                    class="talos-pressable h-auto min-h-touch w-full max-w-xs whitespace-normal rounded-full bg-[var(--talos-accent,var(--primary))] text-sm text-[var(--talos-accent-contrast,var(--primary-foreground))] disabled:opacity-50"
                    @click="onVerifySubmit"
                >
                    {{ t('lock.confirm') }}
                </Button>
                <Button
                    v-if="props.biometricEnabled && biometricAvailable"
                    type="button"
                    variant="outline"
                    data-testid="talos-applock-verify-biometric"
                    class="talos-pressable h-auto min-h-touch w-full max-w-xs whitespace-normal gap-2"
                    @click="verifyWithBiometrics"
                >
                    <Fingerprint class="size-4" aria-hidden="true" />
                    {{ t('lock.useBiometrics') }}
                </Button>
            </template>

            <p v-if="error" role="alert" class="text-center text-xs text-[var(--talos-danger,#dc5b5b)]">{{ error }}</p>
        </div>
        </div>
    </div>
    </Teleport>
</template>

<style scoped>
.pin-content {
    padding-right: env(safe-area-inset-right);
    padding-left: env(safe-area-inset-left);
    overflow-wrap: anywhere;
}
.pin-content > * { flex: none; max-width: min(100%, 360px); }
.pin-content :deep([aria-hidden="true"].flex) { gap: clamp(4px, 1.5vw, 8px); }
</style>
