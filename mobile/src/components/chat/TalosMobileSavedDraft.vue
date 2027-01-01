<script setup lang="ts">
import { FileText, X } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'

/** The draft that was saved here before the person typed: one tap swaps it with the field, so neither text is lost. */
defineProps<{ text: string }>()
defineEmits<{ use: []; drop: [] }>()
const { t } = useTalosI18n()
</script>

<template>
    <div
        data-testid="talos-saved-draft"
        role="status"
        class="mb-2 flex w-full items-center gap-2 rounded-lg border border-[var(--talos-border)] bg-[var(--talos-surface)] pl-3 text-sm text-[var(--talos-text)]"
    >
        <FileText class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
        <p class="min-w-0 flex-1 truncate">
            <span class="text-[var(--talos-muted)]">{{ t('chat.savedDraft') }}</span> {{ text }}
        </p>
        <button
            type="button"
            data-testid="talos-saved-draft-use"
            class="talos-pressable min-h-touch shrink-0 px-2 font-medium text-[var(--talos-accent)]"
            @mousedown.prevent
            @click="$emit('use')"
        >{{ t('chat.savedDraftUse') }}</button>
        <button
            type="button"
            data-testid="talos-saved-draft-drop"
            class="talos-pressable inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center text-[var(--talos-muted)]"
            :aria-label="t('chat.savedDraftDrop')"
            @mousedown.prevent
            @click="$emit('drop')"
        ><X class="size-4" aria-hidden="true" /></button>
    </div>
</template>
