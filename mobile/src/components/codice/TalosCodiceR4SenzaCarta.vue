<script setup lang="ts">
/**
 * Telefono 0.1.56: la riga della chat dopo un cambio fatto senza carta (`senzaCartaR4.ts`), come `avviso-senza-carta.js` del PC.
 * Nessun disegno nuovo: il riquadro è quello di `TalosCodiceR4FiglieFermate`, i dettagli richiusi quelli di `TalosCodiceR4Fermato`.
 * «Annulla» si vede solo se il server dice che la copia c'è ancora; senza risposta, niente pulsante.
 */
import { computed, inject, ref, watch } from 'vue'
import { ChevronRight, ShieldAlert } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useTalosI18n } from '@/i18n'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import type { VoceSenzaCartaR4 } from '@/lib/harness/r4/senzaCartaChiave'
import { fraseAnnulloR4, testiSenzaCartaR4, type AnnulloSenzaCartaR4, type EsitoAnnulloR4 } from '@/lib/harness/r4/senzaCartaR4'

const props = defineProps<{ voce: VoceSenzaCartaR4 }>()
const { locale } = useTalosI18n()
const ponte = inject(TALOS_APPROVAZIONI_R4, null)

/** Il sì del server, prima che l'evento dell'annullo arrivi nella chat. */
const appenaAnnullato = ref(false)
const voce = computed<VoceSenzaCartaR4>(() => (appenaAnnullato.value && !props.voce.annullato
    ? { ...props.voce, annullato: true, annulla: null, comando: '', testo: '' } : props.voce))
const testi = computed(() => testiSenzaCartaR4(voce.value, locale.value))

const annullo = ref<AnnulloSenzaCartaR4 | null>(null)
const inCorso = ref(false)
const rifiuto = ref<Exclude<EsitoAnnulloR4, 'annullato'> | null>(null)
const esito = computed(() => (rifiuto.value && !voce.value.annullato ? fraseAnnulloR4(rifiuto.value, locale.value) : ''))

watch(() => voce.value.annulla, async (id, _prima, onCleanup) => {
    let vale = true
    onCleanup(() => { vale = false })
    annullo.value = null
    const candidato = id ? ponte?.annulloSenzaCarta?.(id) ?? null : null
    if (candidato && await candidato.disponibile() && vale) annullo.value = candidato
}, { immediate: true })

async function annulla() {
    if (!annullo.value || inCorso.value) return
    inCorso.value = true
    rifiuto.value = null
    const risposta = await annullo.value.annulla()
    inCorso.value = false
    if (risposta === 'annullato') { appenaAnnullato.value = true; return }
    rifiuto.value = risposta
    if (risposta === 'copia-assente') annullo.value = null
}
</script>

<template>
    <section
        data-testid="talos-codice-r4-senza-carta"
        :data-genere="voce.genere"
        :data-annullato="voce.annullato ? 'si' : undefined"
        role="group"
        :aria-label="testi.riga"
        class="w-full min-w-0 max-w-[72ch] rounded-md border border-[var(--talos-border)] bg-[var(--talos-panel)] px-3 py-2.5 text-[var(--talos-text)]"
    >
        <p data-parte="cosa" class="flex min-w-0 items-center gap-1.5 text-sm font-medium leading-5">
            <ShieldAlert class="size-3.5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
            <span class="min-w-0">{{ testi.riga }}</span>
        </p>
        <details v-if="testi.dettagli" data-parte="dettagli" class="talos-codice-r4-senza-carta__piega mt-1">
            <summary class="min-h-touch gap-1 text-xs text-[var(--talos-muted)]">
                <ChevronRight class="talos-codice-r4-senza-carta__freccia size-3.5 shrink-0" aria-hidden="true" />{{ testi.apri }}
            </summary>
            <p data-parte="perche" class="pb-1 text-sm leading-5 text-[var(--talos-muted)] [overflow-wrap:anywhere]">{{ testi.dettagli }}</p>
            <details v-if="voce.testo" class="talos-codice-r4-senza-carta__piega">
                <summary class="min-h-touch gap-1 text-xs text-[var(--talos-muted)]">
                    <ChevronRight class="talos-codice-r4-senza-carta__freccia size-3.5 shrink-0" aria-hidden="true" />{{ testi.tecnico }}
                </summary>
                <pre data-parte="tecnico" class="whitespace-pre-wrap break-words pb-1 font-mono text-2xs leading-4 text-[var(--talos-muted)] [overflow-wrap:anywhere]">{{ voce.testo }}</pre>
            </details>
        </details>
        <p data-parte="esito" role="status" class="text-sm leading-5 [overflow-wrap:anywhere]">{{ esito }}</p>
        <Button
            v-if="annullo && !voce.annullato"
            type="button"
            variant="ghost"
            data-parte="annulla"
            class="min-h-touch"
            :disabled="inCorso"
            :aria-label="`${testi.annulla}. ${testi.riga}`"
            @click="annulla"
        >{{ testi.annulla }}</Button>
    </section>
</template>

<style scoped>
/* I dettagli richiusi, come il «Testo del server» di `TalosCodiceR4Fermato`; la freccia gira solo per la piega aperta, non per quella dentro. */
.talos-codice-r4-senza-carta__piega > summary { display: flex; align-items: center; cursor: pointer; list-style: none; }
.talos-codice-r4-senza-carta__piega > summary::-webkit-details-marker { display: none; }
.talos-codice-r4-senza-carta__piega > summary:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: 1px; border-radius: 0.25rem; }
.talos-codice-r4-senza-carta__piega[open] > summary > .talos-codice-r4-senza-carta__freccia { transform: rotate(90deg); }
</style>
