<script setup lang="ts">
import TalosThemedCheckbox from '@/components/talos/ui/TalosThemedCheckbox.vue'
import { computed, ref } from 'vue'
import { useTalosI18n } from '@/i18n'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import { Plus, Trash2, Wrench } from '@lucide/vue'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { TALOS_MOBILE_PROVIDERS, talosMobileProviderLabel } from '@/lib/mobileProviders'
import { useChatController } from '@/stores/chatController'

const controller = useChatController()
const { t } = useTalosI18n()
const provider = ref<TalosMobileProviderId>('openai')
const model = ref('')
const displayName = ref('')
const reasoning = ref(false)
const vision = ref(false)
const busy = ref(false)
const error = ref('')
const providerItems = TALOS_MOBILE_PROVIDERS
    .filter((item): item is typeof item & { id: TalosMobileProviderId } => item.id !== 'unknown' && item.configurable)
    .map((item) => ({ value: item.id, label: talosMobileProviderLabel(item.id, t) }))
const manualModels = computed(() => controller.modelLabPreferences.value.manual_models)

function stableManualId(providerId: TalosMobileProviderId, modelId: string): string {
    let hash = 2166136261
    for (const character of `${providerId}:${modelId}`) {
        hash ^= character.codePointAt(0) ?? 0
        hash = Math.imul(hash, 16777619)
    }
    return `manual-${providerId}-${(hash >>> 0).toString(36)}`
}

function reasoningParameter(providerId: TalosMobileProviderId): string {
    if (providerId === 'openai') return 'reasoning_effort'
    if (providerId === 'ollama') return 'think'
    if (providerId === 'anthropic' || providerId === 'gemini') return 'thinking'
    return 'reasoning'
}

async function save(): Promise<void> {
    const modelId = model.value.trim()
    const label = displayName.value.trim()
    error.value = ''
    if (!modelId) {
        error.value = t('models.enterModelId')
        return
    }
    if (!label) {
        error.value = t('models.enterDisplayName')
        return
    }
    busy.value = true
    try {
        await controller.saveManualModel({
            id: stableManualId(provider.value, modelId),
            provider: provider.value,
            model: modelId,
            display_name: label,
            input_modalities: vision.value ? ['text', 'image'] : ['text'],
            output_modalities: ['text'],
            supported_parameters: reasoning.value ? [reasoningParameter(provider.value)] : [],
        })
        model.value = ''
        displayName.value = ''
        reasoning.value = false
        vision.value = false
    } catch (cause) {
        error.value = talosTranslatableErrorMessage(cause, t)
            ?? (cause instanceof Error ? cause.message : t('models.manualSaveFailed'))
    } finally {
        busy.value = false
    }
}

async function remove(id: string): Promise<void> {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
        await controller.removeManualModel(id)
    } catch (cause) {
        error.value = talosTranslatableErrorMessage(cause, t)
            ?? (cause instanceof Error ? cause.message : t('models.manualRemoveFailed'))
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <section aria-labelledby="manual-model-title" class="provider-body">
        <header>
            <h3 id="manual-model-title" class="flex items-center gap-[var(--talos-space-inline)] font-semibold">
                <Wrench class="size-[calc(var(--talos-icon-size)*1.25)] shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                {{ t('models.manualRecovery') }}
            </h3>
            <p class="provider-hint">{{ t('models.manualRecoveryDetail') }}</p>
        </header>
        <p v-if="error" role="alert" class="provider-result provider-error">{{ error }}</p>
        <form class="provider-manual" @submit.prevent="save">
            <label class="provider-field">
                <span>{{ t('models.provider') }}</span>
                <TalosThemedSelect v-model="provider" :items="providerItems" :aria-label="t('models.manualProvider')" />
            </label>
            <label class="provider-field">
                <span>{{ t('models.modelId') }}</span>
                <input
                    v-model="model"
                    type="text"
                    maxlength="512"
                    autocapitalize="none"
                    autocomplete="off"
                    :aria-label="t('models.manualModelId')"
                    :placeholder="t('models.modelIdPlaceholder')"
                >
            </label>
            <label class="provider-field">
                <span>{{ t('models.displayName') }}</span>
                <input
                    v-model="displayName"
                    type="text"
                    maxlength="255"
                    :aria-label="t('models.manualDisplayName')"
                    :placeholder="t('models.modelLabelPlaceholder')"
                >
            </label>
            <label class="provider-capability">
                <TalosThemedCheckbox v-model="vision" :aria-label="t('models.declareImageInputSupport')" />
                {{ t('models.declareImageInput') }}
            </label>
            <label class="provider-capability">
                <TalosThemedCheckbox v-model="reasoning" :aria-label="t('models.declareReasoning')" />
                {{ t('models.declareReasoning') }}
            </label>
            <button type="submit" :aria-label="t('models.saveManual')" :disabled="busy" class="provider-action provider-primary">
                <Plus aria-hidden="true" /> {{ t('models.addManual') }}
            </button>
        </form>
        <ul v-if="manualModels.length" class="divide-y divide-[var(--talos-border)] border-y border-[var(--talos-border)]">
            <li v-for="entry in manualModels" :key="entry.id" class="flex min-w-0 items-center gap-[var(--talos-space-inline)] py-[var(--talos-space-inline)]">
                <div class="min-w-0 flex-1">
                    <div class="text-sm font-medium">{{ entry.display_name }}</div>
                    <div class="font-mono provider-hint">{{ talosMobileProviderLabel(entry.provider, t) }} / {{ entry.model }}</div>
                </div>
                <button type="button" :aria-label="t('models.removeManual', { name: entry.display_name })" :disabled="busy" class="provider-action provider-remove" @click="remove(entry.id)">
                    <Trash2 aria-hidden="true" />
                </button>
            </li>
        </ul>
    </section>
</template>
