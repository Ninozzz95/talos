<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { BadgeCheck, Check, ChevronDown, ShieldCheck, Smile, Trash2 } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import {
    talosForgetHuggingFaceToken,
    talosLocalModels,
    talosRefreshHuggingFaceToken,
    talosSetHuggingFaceToken,
} from '@/stores/localModels'

const { t } = useTalosI18n()
const draft = ref('')
const busy = ref(false)
const error = ref(false)
const expanded = ref(false)

async function refresh(): Promise<void> {
    error.value = false
    try {
        await talosRefreshHuggingFaceToken()
    } catch {
        error.value = true
    }
}

async function save(): Promise<void> {
    const value = draft.value.trim()
    if (!value || busy.value) return

    // Clear before the first await: a rejected write must not leave the secret
    // in reactive state, rendered HTML, screenshots, or a backend error.
    draft.value = ''
    busy.value = true
    error.value = false
    try {
        await talosSetHuggingFaceToken(value)
    } catch {
        error.value = true
    } finally {
        busy.value = false
    }
}

async function forget(): Promise<void> {
    if (busy.value) return
    busy.value = true
    error.value = false
    try {
        await talosForgetHuggingFaceToken()
    } catch {
        error.value = true
    } finally {
        busy.value = false
    }
}

onMounted(() => { void refresh() })
</script>

<template>
    <article data-testid="talos-hf-access-card" class="provider-card">
        <h3>
            <button
                id="talos-hf-access-heading"
                type="button"
                data-testid="talos-hf-access-toggle"
                :aria-expanded="expanded"
                aria-controls="talos-hf-access-panel"
                class="talos-pressable provider-toggle"
                @click="expanded = !expanded"
            >
                <span class="provider-mark"><Smile aria-hidden="true" /></span>
                <span data-testid="talos-hf-access-copy" class="provider-heading">
                    <strong>{{ t('models.huggingFaceAccessTitle') }}</strong>
                    <span data-testid="talos-hf-access-status" class="provider-hint provider-ready">
                        <BadgeCheck v-if="talosLocalModels.hasToken" aria-hidden="true" />
                        {{ talosLocalModels.hasToken ? t('models.huggingFaceAccessSaved') : t('models.huggingFaceAccessMissing') }}
                    </span>
                </span>
                <ChevronDown class="provider-chevron" aria-hidden="true" />
            </button>
        </h3>
        <div
            v-show="expanded"
            id="talos-hf-access-panel"
            data-testid="talos-hf-access-panel"
            role="region"
            aria-labelledby="talos-hf-access-heading"
            class="provider-body"
        >
            <p class="provider-hint">{{ t('models.huggingFaceAccessDescription') }}</p>
            <p class="provider-result">
                <ShieldCheck aria-hidden="true" />
                <span>{{ t('models.huggingFaceAccessSecurity') }}</span>
            </p>
            <form class="provider-key" @submit.prevent="save">
                <label class="provider-field">
                    <span>{{ t('models.huggingFaceAccessInput') }}</span>
                    <span class="provider-hint">{{ t('models.provider18Token') }}</span>
                    <input
                        v-model="draft"
                        data-testid="talos-hf-access-input"
                        type="password"
                        autocomplete="off"
                        autocapitalize="none"
                        spellcheck="false"
                        :disabled="busy"
                        :aria-label="t('models.huggingFaceAccessInput')"
                        :aria-describedby="error ? 'talos-hf-access-error' : 'talos-hf-access-hint'"
                        :placeholder="t('models.huggingFaceAccessPlaceholder')"
                    >
                </label>
                <div class="provider-actions">
                    <button
                        type="submit"
                        data-testid="talos-hf-access-save"
                        :disabled="busy || draft.trim() === ''"
                        class="talos-pressable provider-action provider-primary"
                    >
                        <Check aria-hidden="true" />
                        {{ busy ? t('models.huggingFaceAccessSaving') : t('models.huggingFaceAccessSave') }}
                    </button>
                    <button
                        v-if="talosLocalModels.hasToken"
                        type="button"
                        data-testid="talos-hf-access-forget"
                        :disabled="busy"
                        class="talos-pressable provider-action provider-remove"
                        @click="forget"
                    >
                        <Trash2 aria-hidden="true" /> {{ t('models.huggingFaceAccessForget') }}
                    </button>
                </div>
            </form>
            <p v-if="error" id="talos-hf-access-error" data-testid="talos-hf-access-error" role="alert" class="provider-result provider-error">
                {{ t('models.huggingFaceAccessError') }}
            </p>
            <p v-else id="talos-hf-access-hint" class="provider-hint">{{ t('models.huggingFaceAccessHint') }}</p>
        </div>
    </article>
</template>
