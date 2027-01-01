<script setup lang="ts">
/**
 * Riga 316, N1f-P4: «Letto da TALOS alle {ora}», sotto il messaggio che TALOS ha letto a metà lavoro, con le parole della pagina del PC.
 * Un componente a sé perché la lista tiene ferme le righe che non cambiano (`v-memo`): la lingua qui si aggiorna lo stesso.
 */
import { computed } from 'vue'
import { Check } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { parolaDellaCodaR4 } from '@/lib/harness/r4/codaR4'
import type { VoceLettoR4 } from '@/lib/harness/r4/lettoChiave'

const props = defineProps<{
    voce: VoceLettoR4
    /** Col PC: l'ora del PC sull'orologio di questo dispositivo. */
    oraMostrata?: (iso: string) => string
}>()
const { locale } = useTalosI18n()
const frase = computed(() => {
    const quando = new Date(props.oraMostrata?.(props.voce.alle) || props.voce.alle)
    // 24 ore in tutte e due le lingue, come la pagina
    const ora = quando.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
    return parolaDellaCodaR4('queue.read.at', locale.value).replace('{ora}', ora)
})
</script>

<template>
    <p data-testid="talos-letto" class="mt-1 inline-flex items-center gap-1 px-1 text-2xs text-[var(--talos-muted)]"><Check class="size-3.5" aria-hidden="true" />{{ frase }}</p>
</template>
