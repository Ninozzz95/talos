<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { Library, MessagesSquare, ScanEye } from '@lucide/vue'
import './settingsIntelligence.css'
import { useTalosI18n } from '@/i18n'
import TalosThemedSelect, { type TalosThemedSelectItem } from '@/components/talos/ui/TalosThemedSelect.vue'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import TalosMobileSettingsStopAgenti from './TalosMobileSettingsStopAgenti.vue'
import type { PreferenzaStopR4 } from '@/lib/harness/r4/fermaTuttoR4'
import { useSettingsStore } from '@/stores/settings'
import { TALOS_TONE_PRESETS, isTalosToneId } from '@/lib/tone'
import {
    TALOS_LIBRARY_CONTEXT_MODES,
    TalosLibraryPolicyConflictError,
    type TalosLibraryContextMode,
} from '@/lib/chat/libraryPolicy'

const settings = useSettingsStore()
const { t } = useTalosI18n()
const visionHintId = useId()
const contextHintId = useId()
const autosaveHintId = useId()

// F3-T4 (owner #11): selectable assistant tone; the model may suggest a
// better fit via toast, but only the user switches it (here or from the toast).
const toneItems = computed(() => TALOS_TONE_PRESETS.map((preset) => ({
    value: preset.id,
    label: t(`aiDefaults.tones.${preset.id}`),
})))

function setTone(value: string): void {
    if (!isTalosToneId(value)) return
    void settings.setTone(value)
}

// «Ferma tutto» (owner 29/10/2026): che cosa fa lo Stop del Codice con sotto-agenti al lavoro, per dispositivo
function setStopConSottoAgenti(valore: PreferenzaStopR4): void {
    void settings.setShell({ stop_con_sotto_agenti: valore })
}

function setVision(enabled: boolean): void {
    void settings.setAiDefaults({ vision_enabled: enabled })
}

// Library behaviour lives in the shell prefs but belongs on this panel.
const pendingLibraryEnable = ref(false)
const libraryPolicySaving = ref(false)
const libraryPolicyError = ref<'libraryPolicyConflict' | 'libraryPolicySaveError' | null>(null)

function showLibraryError(error: unknown): void {
    libraryPolicyError.value = error instanceof TalosLibraryPolicyConflictError
        ? 'libraryPolicyConflict'
        : 'libraryPolicySaveError'
}

const libraryPolicy = computed(() => settings.state.shell.library_context_policy)
const libraryPolicyRevision = computed(() => libraryPolicy.value?.revision ?? 0)
const libraryEnabled = computed(
    () => libraryPolicy.value?.enabled ?? settings.state.shell.library_context_enabled,
)
const libraryMode = computed<TalosLibraryContextMode>(
    () => libraryPolicy.value?.mode ?? 'broad_compat_v1',
)
const libraryModeValue = computed(
    () => pendingLibraryEnable.value && !libraryEnabled.value ? '' : libraryMode.value,
)
const libraryPolicySource = computed(() => {
    if (pendingLibraryEnable.value && !libraryEnabled.value) return 'pending'
    return libraryPolicy.value ? 'global' : 'legacy'
})
const libraryModeItems = computed<TalosThemedSelectItem[]>(() => [
    { value: 'broad_compat_v1', label: t('aiDefaults.libraryModes.broad') },
    { value: 'smart_relevant_v1', label: t('aiDefaults.libraryModes.smart') },
    { value: 'ask_before_use_v1', label: t('aiDefaults.libraryModes.ask') },
    { value: 'agentic_on_demand_v1', label: t('aiDefaults.libraryModes.onDemand') },
])
const libraryModeBody = computed(() => {
    const key = libraryModeValue.value === 'smart_relevant_v1'
        ? 'smartBody'
        : libraryModeValue.value === 'ask_before_use_v1'
            ? 'askBody'
            : libraryModeValue.value === 'agentic_on_demand_v1'
                ? 'onDemandBody'
                : libraryModeValue.value === 'broad_compat_v1'
                    ? 'broadBody'
                    : 'chooseBody'
    return t(`aiDefaults.libraryModes.${key}`)
})

function isLibraryMode(value: string): value is TalosLibraryContextMode {
    return (TALOS_LIBRARY_CONTEXT_MODES as readonly string[]).includes(value)
}

async function setLibraryEnabled(enabled: boolean): Promise<void> {
    libraryPolicyError.value = null
    if (enabled) {
        if (!libraryEnabled.value) pendingLibraryEnable.value = true
        return
    }
    pendingLibraryEnable.value = false
    if (!libraryEnabled.value || libraryPolicySaving.value) return
    libraryPolicySaving.value = true
    try {
        await settings.setLibraryContextPolicy(
            { enabled: false },
            libraryPolicyRevision.value,
        )
    } catch (error) {
        showLibraryError(error)
    } finally {
        libraryPolicySaving.value = false
    }
}

async function setLibraryMode(value: string): Promise<void> {
    if (!isLibraryMode(value) || libraryPolicySaving.value) return
    libraryPolicyError.value = null
    libraryPolicySaving.value = true
    try {
        await settings.setLibraryContextPolicy({
            ...(pendingLibraryEnable.value && !libraryEnabled.value ? { enabled: true } : {}),
            mode: value,
        }, libraryPolicyRevision.value)
        pendingLibraryEnable.value = false
    } catch (error) {
        showLibraryError(error)
    } finally {
        libraryPolicySaving.value = false
    }
}

function setAutosave(enabled: boolean): void {
    void settings.setShell({ library_autosave_generated: enabled })
}
</script>

<template>
    <div class="settings-intelligence" data-testid="talos-settings-ai-defaults">
        <div class="intel-grid">
            <section class="intel-card" data-testid="talos-ai-tone">
                <h3 class="intel-title">
                    <MessagesSquare aria-hidden="true" />
                    <span>{{ t('aiDefaults.assistantTone') }}</span>
                </h3>
                <TalosThemedSelect
                    :model-value="settings.state.tone.preset"
                    :items="toneItems"
                    :aria-label="t('aiDefaults.assistantTone')"
                    @update:model-value="setTone"
                />
                <p class="intel-hint">
                    {{ t(`aiDefaults.toneHints.${settings.state.tone.preset}`) }}
                    {{ t('aiDefaults.toneSuggestionBody') }}
                </p>
            </section>

            <TalosMobileSettingsStopAgenti
                :model-value="settings.state.shell.stop_con_sotto_agenti"
                @update:model-value="setStopConSottoAgenti"
            />

            <section class="intel-card">
                <h3 class="intel-title">
                    <ScanEye aria-hidden="true" />
                    <span>{{ t('settingsCenter.tabs.models.label') }}</span>
                </h3>
                <div data-testid="talos-ai-vision">
                    <label class="intel-toggle">
                        <span>{{ t('aiDefaults.visionRouting') }}</span>
                        <TalosThemedSwitch
                            :aria-label="t('aiDefaults.visionRouting')"
                            :aria-describedby="visionHintId"
                            :model-value="settings.state.ai_defaults.vision_enabled"
                            @update:model-value="setVision"
                            @click.stop
                        />
                    </label>
                    <p :id="visionHintId" class="intel-hint">{{ t('aiDefaults.visionRoutingBody') }}</p>
                </div>
                <p class="intel-hint intel-divider">{{ t('aiDefaults.modelChoicesElsewhere') }}</p>
            </section>

            <section class="intel-card intel-library" data-testid="talos-ai-library">
                <h3 class="intel-title">
                    <Library aria-hidden="true" />
                    <span>{{ t('aiDefaults.libraryTitle') }}</span>
                </h3>
                <div>
                    <label class="intel-toggle">
                        <span>{{ t('aiDefaults.libraryContext') }}</span>
                        <TalosThemedSwitch
                            :aria-label="t('aiDefaults.libraryContext')"
                            :aria-describedby="contextHintId"
                            :model-value="libraryEnabled || pendingLibraryEnable"
                            :disabled="libraryPolicySaving"
                            @update:model-value="setLibraryEnabled"
                            @click.stop
                        />
                    </label>
                    <p :id="contextHintId" class="intel-hint">{{ t('aiDefaults.libraryContextBody') }}</p>
                </div>
                <section
                    v-if="libraryEnabled || pendingLibraryEnable"
                    data-testid="talos-library-mode-chooser"
                    :data-policy-source="libraryPolicySource"
                    class="intel-policy"
                >
                    <strong>{{ t(`aiDefaults.policyOrigin.${libraryPolicySource}`) }}</strong>
                    <TalosThemedSelect
                        data-testid="talos-library-mode"
                        :model-value="libraryModeValue"
                        :items="libraryModeItems"
                        :disabled="libraryPolicySaving"
                        :aria-label="t('aiDefaults.libraryMode')"
                        :placeholder="t('aiDefaults.libraryModes.choose')"
                        @update:model-value="setLibraryMode"
                    />
                    <p class="intel-hint">{{ libraryModeBody }}</p>
                    <p v-if="libraryPolicySaving" role="status">{{ t('aiDefaults.saving') }}</p>
                    <p v-if="libraryPolicyError" role="alert">{{ t(`aiDefaults.${libraryPolicyError}`) }}</p>
                </section>
                <div class="intel-divider" data-testid="talos-ai-autosave">
                    <label class="intel-toggle">
                        <span>{{ t('aiDefaults.autosaveGenerated') }}</span>
                        <TalosThemedSwitch
                            :aria-label="t('aiDefaults.autosaveGeneratedAria')"
                            :aria-describedby="autosaveHintId"
                            :model-value="settings.state.shell.library_autosave_generated"
                            @update:model-value="setAutosave"
                            @click.stop
                        />
                    </label>
                    <p :id="autosaveHintId" class="intel-hint">{{ t('aiDefaults.autosaveGeneratedBody') }}</p>
                </div>
            </section>
        </div>
    </div>
</template>
