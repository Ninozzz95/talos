<script setup lang="ts">
/**
 * Righe 321 e 322 (owner 30/12/2026): «TALOS ha passato il compito a Claude, in cloud», dall'evento durevole `talos.agente-esterno`.
 * Nessun disegno nuovo: è il riquadro di `TalosCodiceR4FiglieFermate.vue` (stesse classi, stesse righe «cosa» e «perché»,
 * `role="status"`), con il segno degli agenti del pannello ▤. La figlia si apre e si ferma da lì, come le altre.
 */
import { computed } from 'vue'
import { Bot } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import type { VoceAgenteEsternoR4 } from '@/lib/harness/r4/agenteEsternoChiave'
import { righeAgenteEsternoR4 } from '@/lib/harness/r4/agentiEsterniR4'

const props = defineProps<{ voce: VoceAgenteEsternoR4 }>()
const { locale } = useTalosI18n()
const righe = computed(() => righeAgenteEsternoR4(props.voce, locale.value))
</script>

<template>
    <section
        data-testid="talos-codice-r4-agente-esterno"
        :data-fase="voce.fase"
        role="status"
        class="w-full min-w-0 max-w-[72ch] rounded-md border border-[var(--talos-border)] bg-[var(--talos-panel)] px-3 py-2.5 text-[var(--talos-text)]"
    >
        <p data-parte="cosa" class="flex min-w-0 items-center gap-1.5 text-sm font-medium leading-5">
            <Bot class="size-3.5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
            <span class="min-w-0">{{ righe.cosa }}</span>
        </p>
        <p data-parte="perche" class="mt-1 text-sm leading-5 text-[var(--talos-muted)] [overflow-wrap:anywhere]">{{ righe.stato }}</p>
    </section>
</template>
