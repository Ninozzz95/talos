<script setup lang="ts">
/**
 * Telefono 0.1.57: la riga di cinque avvisi del nucleo (`avvisiNucleoR4.ts`), una sola per tutti. Nessun disegno nuovo: il riquadro e
 * le parti richiuse sono quelli di `TalosCodiceR4SenzaCarta`.
 */
import { computed, inject } from 'vue'
import { ChevronRight, Info, ShieldAlert } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import type { VoceAvvisoNucleoR4 } from '@/lib/harness/r4/avvisiNucleoChiave'
import { testiAvvisoNucleoR4 } from '@/lib/harness/r4/avvisiNucleoR4'

const props = defineProps<{ voce: VoceAvvisoNucleoR4 }>()
const { locale } = useTalosI18n()
const ponte = inject(TALOS_APPROVAZIONI_R4, null)
const testi = computed(() => testiAvvisoNucleoR4(props.voce, locale.value, { remoto: ponte?.pcRemoto?.() === true }))
</script>

<template>
    <section
        data-testid="talos-codice-r4-avviso-nucleo"
        :data-tipo="voce.tipo"
        role="group"
        :aria-label="testi.titolo ?? testi.riga"
        class="w-full min-w-0 max-w-[72ch] rounded-md border border-[var(--talos-border)] bg-[var(--talos-panel)] px-3 py-2.5 text-[var(--talos-text)]"
    >
        <p :data-parte="testi.titolo ? 'titolo' : 'cosa'" class="flex min-w-0 items-start gap-1.5 text-sm font-medium leading-5">
            <component :is="testi.attenzione ? ShieldAlert : Info" class="mt-[3px] size-3.5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
            <span class="min-w-0 [overflow-wrap:anywhere]">{{ testi.titolo ?? testi.riga }}</span>
        </p>
        <p v-if="testi.titolo" data-parte="cosa" class="mt-1 text-sm leading-5 [overflow-wrap:anywhere]">{{ testi.riga }}</p>
        <p v-if="testi.spiegazione" data-parte="spiegazione" class="mt-1 text-sm leading-5 text-[var(--talos-muted)] [overflow-wrap:anywhere]">{{ testi.spiegazione }}</p>
        <details v-if="testi.dettagli" data-parte="dettagli" class="talos-codice-r4-avviso-nucleo__piega mt-1">
            <summary class="min-h-touch gap-1 text-xs text-[var(--talos-muted)]">
                <ChevronRight class="talos-codice-r4-avviso-nucleo__freccia size-3.5 shrink-0" aria-hidden="true" />{{ testi.dettagli.apri }}
            </summary>
            <p data-parte="perche" class="pb-1 text-sm leading-5 text-[var(--talos-muted)] [overflow-wrap:anywhere]">{{ testi.dettagli.testo }}</p>
        </details>
        <details v-if="testi.tecnico" data-parte="piega-tecnica" class="talos-codice-r4-avviso-nucleo__piega">
            <summary class="min-h-touch gap-1 text-xs text-[var(--talos-muted)]">
                <ChevronRight class="talos-codice-r4-avviso-nucleo__freccia size-3.5 shrink-0" aria-hidden="true" />{{ testi.tecnico.apri }}
            </summary>
            <pre data-parte="tecnico" class="whitespace-pre-wrap break-words pb-1 font-mono text-2xs leading-4 text-[var(--talos-muted)] [overflow-wrap:anywhere]">{{ testi.tecnico.testo }}</pre>
        </details>
    </section>
</template>

<style scoped>
.talos-codice-r4-avviso-nucleo__piega > summary { display: flex; align-items: center; cursor: pointer; list-style: none; }
.talos-codice-r4-avviso-nucleo__piega > summary::-webkit-details-marker { display: none; }
.talos-codice-r4-avviso-nucleo__piega > summary:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: 1px; border-radius: 0.25rem; }
.talos-codice-r4-avviso-nucleo__piega[open] > summary > .talos-codice-r4-avviso-nucleo__freccia { transform: rotate(90deg); }
</style>
