<script setup lang="ts">
// Row 39: «Choose another model» on the card of a refusal, with the words of the PC. Loaded on demand like the button of the local network.
import { computed } from 'vue'
import { useTalosI18n } from '@/i18n'
import testi from '@/lib/harness/r4/testi/errori-rifiuto-r4.json'

defineProps<{ apri: () => void }>()
const { locale } = useTalosI18n()
const testo = computed(() => testi[locale.value === 'it' ? 'it' : 'en']['turno.rifiuto.scegli'])
</script>

<template>
    <button
        type="button"
        data-testid="talos-mobile-fault-pick-model"
        aria-haspopup="dialog"
        class="talos-pressable mt-3 flex min-h-touch min-w-touch items-center justify-center gap-2 rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] px-4 text-xs text-[var(--talos-text)]"
        @click="apri()"
    >
        {{ testo }}
    </button>
</template>
