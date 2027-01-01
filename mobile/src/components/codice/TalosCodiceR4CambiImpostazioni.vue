<script setup lang="ts">
/** The changes of an `app_settings` card, as on the PC (`creaBloccoCartaImpostazioni`): one box of warnings at most, then a row for each setting. */
import type { CartaImpostazioniR4 } from '@/lib/harness/r4/cartaImpostazioniR4'

defineProps<{ carta: CartaImpostazioniR4 }>()
</script>

<template>
    <div data-parte="impostazioni" class="mt-1.5 text-sm leading-5">
        <div
            v-if="carta.avviso"
            data-parte="avviso"
            :data-pericolo="carta.avviso.pericolo ? 'true' : undefined"
            :role="carta.avviso.pericolo ? 'alert' : undefined"
            class="mb-2 rounded-md border p-2 text-xs"
            :class="carta.avviso.pericolo ? 'border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] text-[var(--talos-danger)]' : 'border-[var(--talos-warning)] text-[var(--talos-text)]'"
        >
            <template v-for="gruppo in carta.avviso.gruppi" :key="gruppo.titolo">
                <p class="font-medium">{{ gruppo.titolo }}</p>
                <ul class="mb-1 list-disc pl-4">
                    <li v-for="voce in gruppo.voci" :key="voce" class="break-words">{{ voce }}</li>
                </ul>
            </template>
            <p v-if="carta.avviso.coda">{{ carta.avviso.coda }}</p>
        </div>
        <dl class="grid gap-1.5">
            <div v-for="(cambio, indice) in carta.cambi" :key="indice" :data-cambio="cambio.chiave">
                <dt class="break-words text-xs text-[var(--talos-muted)]">{{ cambio.nome }}<template v-if="cambio.ambito"> ({{ cambio.ambito }})</template></dt>
                <dd v-if="!cambio.senzaValori" class="break-words">{{ cambio.prima }} → <strong class="font-medium">{{ cambio.dopo }}</strong></dd>
                <dd v-for="nota in cambio.note" :key="nota" class="text-xs text-[var(--talos-muted)]">{{ nota }}</dd>
            </div>
        </dl>
    </div>
</template>
