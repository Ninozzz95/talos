<script setup lang="ts">
import { ChevronRight, MessageCircle } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import type { TalosFileOriginCard } from '@/lib/files/originCard'

/**
 * Where a file came from, on the file itself.
 *
 * Owner decision P-07: «la scheda d'origine è una sezione sempre visibile nel
 * dettaglio del file». Always — including when the answer is "we do not know",
 * because a card that only appears with good news teaches people to read its
 * absence as nothing at all.
 *
 * What it says is decided in `originCard.ts` and tested without a DOM; this is
 * only how it looks. The prompt is deliberately not among the things it can
 * show: the record references it, and a reference is not for reading aloud.
 */
const props = defineProps<{
    card: TalosFileOriginCard
    /** Rendered over a photograph, so it needs its own contrast. */
    onDark?: boolean
    /** Absent when the chat is gone, or when the surface cannot navigate. */
    canOpenChat?: boolean
}>()

const emit = defineEmits<{ openChat: [sessionId: string] }>()

const { t } = useTalosI18n()
</script>

<template>
    <section
        data-testid="talos-file-origin-card"
        :data-origin-kind="props.card.kind"
        :aria-label="t('library.originTitle')"
        class="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-2 text-left [overflow-wrap:anywhere]"
        :class="props.onDark
            ? 'text-white'
            : 'border-b border-[var(--talos-border)] pb-4 text-[var(--talos-text)] md:rounded-2xl md:border md:bg-[var(--talos-panel)] md:p-4'"
    >
        <div class="min-w-0 flex-[1_1_10em]">
            <p data-testid="talos-file-origin-title" class="text-md font-semibold leading-snug">{{ props.card.title }}</p>
            <p
                v-for="(line, index) in props.card.lines"
                :key="index"
                class="mt-1 text-xsm leading-snug"
                :class="props.onDark ? 'text-white/75' : 'text-[var(--talos-muted)]'"
            >{{ line }}</p>
        </div>
        <button
            v-if="props.canOpenChat && props.card.originSessionId"
            type="button"
            data-testid="talos-file-origin-open-chat"
            class="talos-pressable flex min-h-12 min-w-0 flex-[1_1_11em] items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium leading-snug"
            :class="props.onDark ? 'bg-white/10 text-white' : 'bg-[var(--talos-background)] text-[var(--talos-text)]'"
            @click="emit('openChat', props.card.originSessionId)"
        >
            <MessageCircle class="size-5 shrink-0 text-[var(--photo-accent,var(--talos-accent))]" aria-hidden="true" />
            <span class="min-w-0 flex-1">{{ t('library.originOpenChat') }}</span>
            <ChevronRight class="size-5 shrink-0 text-[var(--photo-accent,var(--talos-accent))]" aria-hidden="true" />
        </button>
    </section>
</template>
