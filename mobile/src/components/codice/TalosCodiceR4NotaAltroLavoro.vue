<script setup lang="ts">
/**
 * Riga 316, P5: la nota sopra i pulsanti di un permesso, se dopo la richiesta TALOS ha lavorato ancora. La regione viva c'è già prima del
 * suo testo: la nota che arriva a carta aperta si sente, quella già nella storia si legge soltanto.
 * S5: sopra, la frase della seconda richiesta. Una regione per frase: `status` rilegge tutto il suo testo quando cambia.
 */
import { useTalosI18n } from '@/i18n'
import { parolaDellaCodaR4 } from '@/lib/harness/r4/codaR4'

defineProps<{ accesa: boolean; diNuovo: boolean }>()
const { locale } = useTalosI18n()
</script>

<template>
    <div role="status" aria-live="polite">
        <p v-if="diNuovo" data-parte="richiesto-di-nuovo" class="mt-1.5 text-xs leading-5 text-[var(--talos-text)]">{{ parolaDellaCodaR4('approval.askedAgain', locale) }}</p>
    </div>
    <div role="status" aria-live="polite">
        <p v-if="accesa" data-parte="altro-lavoro" class="mt-1.5 text-xs leading-5 text-[var(--talos-text)]">{{ parolaDellaCodaR4('approval.otherWork', locale) }}</p>
    </div>
</template>
