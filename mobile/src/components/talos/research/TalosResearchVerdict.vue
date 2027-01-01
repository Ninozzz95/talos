<script setup lang="ts">
import { Ban, CircleCheck, CircleHelp, CircleMinus, TriangleAlert } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import type { TalosResearchSupport } from '@/lib/research/researchVerification'

defineProps<{ support: TalosResearchSupport }>()
const { t } = useTalosI18n()
const icons = { yes: CircleCheck, partial: CircleMinus, no: Ban, contested: TriangleAlert, unchecked: CircleHelp }
</script>

<template>
    <span
        class="verdict inline-flex max-w-full items-center gap-1.5 self-start text-sm font-semibold leading-snug"
        :data-support="support"
    >
        <component :is="icons[support]" class="size-[1.1em] shrink-0" aria-hidden="true" />
        <span class="min-w-0 first-letter:uppercase">{{ t(`research.support.${support}`) }}</span>
    </span>
</template>

<style scoped>
.verdict { --signal: var(--talos-accent); color: var(--talos-text); }
.verdict[data-support="contested"], .verdict[data-support="no"] { --signal: var(--talos-danger); }
.verdict[data-support="partial"] { --signal: var(--talos-warning); }
.verdict[data-support="unchecked"] { --signal: var(--talos-muted); }
.verdict svg { color: color-mix(in srgb, var(--signal) 50%, var(--talos-text)); }
</style>
