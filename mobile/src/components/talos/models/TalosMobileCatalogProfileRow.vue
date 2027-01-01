<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { Check, ChevronDown, Play } from '@lucide/vue'
import TalosMobileProviderIcon from '@/components/models/TalosMobileProviderIcon.vue'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import { useTalosI18n } from '@/i18n'
import { nomeAScermoDelFornitore } from '@/lib/harness/r4/fornitoriR4'
import { talosMobileModelRefusal } from '@/lib/mobileProviders'

const props = defineProps<{
    profile: TalosMobileModelProfileView
    selected: boolean
    busy: boolean
}>()

const emit = defineEmits<{
    select: [profileId: string]
    'toggle-visibility': [profileId: string, visible: boolean]
    probe: [profileId: string]
    'save-display-name': [profileId: string, displayName: string]
}>()

const { t, tTesto, locale } = useTalosI18n()
const hintId = useId()
const statusId = useId()
const refusalId = useId()
/** The controller refuses these without a word: here the button is off and the reason is written. */
const refusal = computed(() => talosMobileModelRefusal(props.profile))
/** Written only when the status above does not already say it. */
const refusalText = computed(() => refusal.value && t(refusal.value) !== statusLabel() ? t(refusal.value) : null)
const displayDraft = ref(props.profile.display_name)

watch(() => [props.profile.id, props.profile.display_name] as const, () => {
    displayDraft.value = props.profile.display_name
})

function capabilityList(key: string): string[] {
    const value = props.profile.capabilities?.[key]
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function contextLabel(): string | null {
    const value = props.profile.capabilities?.context_length
    return typeof value === 'number' && Number.isFinite(value)
        ? t('models.context', { value: value.toLocaleString(locale.value) })
        : null
}

function statusLabel(): string {
    if (props.busy) return t('models.hub18Busy')
    if (props.profile.status === 'degraded') return t('models.hub18Degraded')
    if (props.profile.status === 'healthy') return t('models.probePassed')
    if (props.profile.status === 'failed') return t('models.probeFailed')
    if (props.profile.status === 'disabled') return t('models.notChatCompatible')
    return t('models.notTested')
}

function modalityLabel(modality: string): string {
    const known: Record<string, string> = {
        text: 'chat.modalityText',
        image: 'chat.modalityImage',
        audio: 'chat.modalityAudio',
        video: 'chat.modalityVideo',
        file: 'chat.modalityFile',
    }
    return known[modality] ? t(known[modality]) : modality
}
</script>

<template>
    <article data-model-card :data-model-id="profile.id" class="model-catalog-profile">
        <header>
            <strong>
                <TalosMobileProviderIcon :provider="profile.provider" compatto aria-hidden="true" />
                <span>{{ nomeAScermoDelFornitore(profile.provider, t, locale) }}</span>
            </strong>
            <span :id="statusId" role="status" :data-result="busy ? 'busy' : profile.status">{{ statusLabel() }}</span>
        </header>
        <h2 data-testid="talos-model-catalog-name" class="talos-title">{{ profile.display_name }}</h2>
        <code data-testid="talos-model-catalog-id">{{ profile.model }}</code>

        <div class="model-catalog-actions">
            <button
                type="button"
                data-primary-model-action
                :aria-label="tTesto('models.useAsDefault', { name: profile.display_name })"
                :aria-pressed="selected"
                :aria-describedby="refusal ? (refusalText ? `${statusId} ${refusalId}` : statusId) : undefined"
                :disabled="refusal !== null || busy"
                class="talos-pressable model-hub-action"
                @click="emit('select', profile.id)"
            >
                <Check v-if="selected" aria-hidden="true" />
                <span>{{ selected ? t('models.default') : t('models.useModel') }}</span>
            </button>
            <label data-primary-model-action>
                <span>{{ t('models.hub18InChat') }}</span>
                <TalosThemedSwitch
                    :model-value="profile.show_in_composer"
                    :aria-label="tTesto('models.showInComposer', { name: profile.display_name })"
                    :disabled="profile.status === 'disabled' || busy"
                    test-id="talos-model-visibility-switch"
                    @update:model-value="emit('toggle-visibility', profile.id, $event)"
                />
            </label>
        </div>
        <p v-if="refusalText" :id="refusalId" data-testid="talos-model-refusal">{{ refusalText }}</p>

        <details>
            <summary :aria-label="t('models.catalogDetailsAndActions') + ' · ' + profile.display_name">
                <span>{{ t('models.catalogDetailsAndActions') }}</span>
                <ChevronDown aria-hidden="true" />
            </summary>
            <div class="model-catalog-details">
                <div>
                    <strong>{{ profile.capabilities?.provenance === 'declared' ? t('models.declaredCapabilities') : t('models.hub18Cap') }}</strong>
                    <ul>
                        <li v-if="profile.supports_thinking">{{ t('models.reasoning') }}</li>
                        <li v-for="modality in capabilityList('input_modalities')" :key="modality">
                            {{ t('models.modalityInput', { modality: modalityLabel(modality) }) }}
                        </li>
                    </ul>
                </div>
                <div>
                    <strong>{{ t('models.observedMetadata') }}</strong>
                    <p>{{ contextLabel() ?? t('models.hub18NoContext') }}</p>
                </div>
                <button
                    data-testid="talos-model-catalog-probe"
                    type="button"
                    class="talos-pressable model-hub-action"
                    :aria-label="tTesto('models.testCompletionFor', { name: profile.display_name })"
                    :disabled="profile.status === 'disabled' || busy"
                    @click="emit('probe', profile.id)"
                >
                    <Play aria-hidden="true" />
                    <span>{{ t('models.hub18Test') }}</span>
                </button>
                <label class="model-hub-field">
                    <span>{{ t('models.displayName') }}</span>
                    <input
                        v-model="displayDraft"
                        type="text"
                        autocomplete="off"
                        maxlength="255"
                        :aria-label="tTesto('models.displayNameFor', { name: profile.display_name })"
                        :aria-describedby="hintId"
                        :disabled="busy"
                        @keydown.enter.prevent="!$event.isComposing && emit('save-display-name', profile.id, displayDraft)"
                    />
                </label>
                <p :id="hintId">{{ t('models.hub18ClearName') }}</p>
                <button
                    data-testid="talos-model-catalog-save"
                    type="button"
                    class="talos-pressable model-hub-action"
                    :aria-label="tTesto('models.saveDisplayNameFor', { name: profile.display_name })"
                    :disabled="busy"
                    @click="emit('save-display-name', profile.id, displayDraft)"
                >
                    <Check aria-hidden="true" />
                    <span>{{ t('models.hub18SaveName') }}</span>
                </button>
            </div>
        </details>
    </article>
</template>
