<script lang="ts">
import { talosParolaAttrezzo } from '@/lib/chat/parolaAttrezzo'
import { talosToolActivityLabel } from '@/lib/tools/toolLabels'
import { talosFraseDellaPillola, talosPassiDelCodice, type TalosFraseDellaPillola, type TalosSpecieDelPasso, type TalosVoceDelCodice } from '@/lib/chat/riepilogoDeiPassi'

type Traduci = (chiave: string, valori?: Record<string, string | number>) => string

/** «1 failed», «2 failed»: the warning on the pill, the sheet's «Failed N» (riga 300, third Pad round). */
function scrittaDeiFalliti(falliti: number, t: Traduci): string {
    return t(falliti === 1 ? 'riepilogo.pillolaFallitiUno' : 'riepilogo.pillolaFallitiMolti', { n: falliti })
}

/** The whole pill for a screen reader: the sentence, the count, the failed steps. Chat and Code say it the same way. */
function etichettaDellaPillola(frase: TalosFraseDellaPillola, passi: number, t: Traduci): string {
    const parti = [`${frase.forte}${frase.resto}`, t(passi === 1 ? 'riepilogo.passiUno' : 'riepilogo.passiMolti', { n: passi })]
    if (frase.falliti) parti.push(scrittaDeiFalliti(frase.falliti, t))
    return parti.join(' · ')
}

/** A tool's word, with the same fallbacks as its row had (an unknown tool by its name, never hidden). */
function parolaDelPasso(t: Traduci, lingua: string): (nome: string) => string | undefined {
    return (nome) => (nome ? talosToolActivityLabel({ name: nome, detail: null }, talosParolaAttrezzo(nome, t, lingua)) : undefined)
}

/** What the Code page draws in its steps pill: this pill's words and counts, as plain data across the bridge. */
export interface TalosPillolaDelCodice {
    forte: string
    resto: string
    /** How many steps: the same number as the sheet's «All N» and the run strip's «N steps». */
    passi: number
    vivo: boolean
    specie: TalosSpecieDelPasso | null
    /** The failed steps the warning shows (0 = no warning), and its words: from the same steps as the sheet's «Failed N». */
    falliti: number
    scrittaFalliti: string
    /** The whole pill for a screen reader, with the count and the failed steps. */
    etichetta: string
}

/**
 * ⛔ Riga 300 (Pad 08/12/2026, N2 and the Code pill; photos 23, 24, 45, 50): the Code page counted its own way («Read 3 files» for
 * two reads and a folder listing; «8 steps» in the strip against «All 7» in the sheet) and drew its steps as a plain row above the
 * reply. Now its pill is this pill: the same model (`talosPassiDelCodice`), the same sentence and the same tool words — one source
 * for the words and the counts. It lives here, with the pill, so the bridge loads this pill's chunk and no new one (669.000 ceiling).
 */
export function talosPillolaDelCodice(voci: readonly TalosVoceDelCodice[], t: Traduci, lingua: string): TalosPillolaDelCodice {
    const passi = talosPassiDelCodice(voci)
    const frase = talosFraseDellaPillola(passi, t, parolaDelPasso(t, lingua), lingua)
    return {
        forte: frase.forte,
        resto: frase.resto,
        passi: passi.length,
        vivo: passi.some((passo) => passo.inCorso),
        specie: frase.passo?.specie ?? null,
        falliti: frase.falliti,
        scrittaFalliti: frase.falliti ? scrittaDeiFalliti(frase.falliti, t) : '',
        etichetta: etichettaDellaPillola(frase, passi.length, t),
    }
}
</script>

<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import { ChevronRight, TriangleAlert } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import type { TalosPassoDelRiepilogo } from '@/lib/chat/riepilogoDeiPassi'
import TalosMobileIconaDelPasso from '@/components/chat/TalosMobileIconaDelPasso.vue'

/**
 * ⭐ «Riepilogo dei passi», screen 1 of the approved bozzetto (owner 08/12/2026, riga 300): the steps of the turn as ONE pill under
 * the reply — the last step in bold, the other kinds of work after it, and how many steps there are. While the agent works the pill
 * is live (accent border) and its text follows the step that is running. A tap opens the sheet (`TalosMobileRiepilogoPassi`).
 *
 * The live line is Hermes' idea (`run-ticker.tsx:14`, one line ticking over in place instead of rows growing down the page), the
 * sentence is `summarizeToolRun` (`run-summary.ts:192`). «Simple at first glance, advanced on request»: the sheet loads on the tap.
 */
const props = defineProps<{
    passi: readonly TalosPassoDelRiepilogo[]
    /** Code: the session-relative path of a file to open, or `null` when it is not inside the session's folder. */
    apriPercorso?: (percorso: string) => string | null
    /**
     * Riga 300 N3 (Pad 08/12, foto 14-b): the turn is still being written. The bozzetto's pill is live (accent border) «while the
     * agent works», not only while a tool runs: between two calls, or while the reply streams, it stays live.
     */
    lavora?: boolean
}>()
const emit = defineEmits<{ apriFile: [percorso: string] }>()

const TalosMobileRiepilogoPassi = defineAsyncComponent(() => import('@/components/chat/TalosMobileRiepilogoPassi.vue'))
// ⛔ Pad 09/12/2026 (foto-0153-linea-r4b/05): «Interrupted: sleep 20 &amp;&amp; echo done». `t` escapes its values and the
// template escapes them again; every word of the pill is drawn as text (or an attribute), so the pill takes `tTesto`.
const { tTesto: t, locale } = useTalosI18n()

const frase = computed(() => talosFraseDellaPillola(props.passi, t, parolaDelPasso(t, locale.value), locale.value))
const vivo = computed(() => Boolean(props.lavora) || props.passi.some((passo) => passo.inCorso))
const aperto = ref(false)

/**
 * When each running step was first seen: the sheet's «in corso · 4 s». The pill lives as long as the turn streams, the sheet only
 * while it is open — an elapsed time measured from the sheet's opening would be a lie.
 */
const inizi = reactive<Record<string, number>>({})
watch(() => props.passi.filter((passo) => passo.inCorso).map((passo) => passo.chiave), (chiavi) => {
    for (const chiave of chiavi) if (inizi[chiave] === undefined) inizi[chiave] = Date.now()
}, { immediate: true })

function apriFile(percorso: string): void {
    aperto.value = false
    emit('apriFile', percorso)
}
</script>

<template>
    <div class="talos-riepilogo-pillola-riga" data-testid="talos-riepilogo-pillola-riga">
        <button
            type="button"
            class="talos-riepilogo-pillola talos-pressable"
            data-testid="talos-riepilogo-pillola"
            :data-vivo="vivo ? 'true' : 'false'"
            :aria-label="etichettaDellaPillola(frase, passi.length, t)"
            aria-haspopup="dialog"
            @click="aperto = true"
        >
            <span class="talos-riepilogo-pillola__icona" :class="vivo ? 'talos-trace-live' : ''" aria-hidden="true">
                <TalosMobileIconaDelPasso v-if="frase.passo" :passo="frase.passo" />
            </span>
            <span class="talos-riepilogo-pillola__testo"><b>{{ frase.forte }}</b>{{ frase.resto }}</span>
            <span v-if="frase.falliti" class="talos-riepilogo-pillola__ko" data-testid="talos-riepilogo-falliti">
                <TriangleAlert class="talos-riepilogo-pillola__avviso" aria-hidden="true" />{{ scrittaDeiFalliti(frase.falliti, t) }}
            </span>
            <span class="talos-riepilogo-pillola__n" data-testid="talos-riepilogo-conteggio">{{ passi.length }}</span>
            <ChevronRight class="talos-riepilogo-pillola__freccia" aria-hidden="true" />
        </button>
        <TalosMobileRiepilogoPassi
            v-if="aperto"
            :passi="passi"
            :inizi="inizi"
            :apri-percorso="apriPercorso"
            @close="aperto = false"
            @apri-file="apriFile"
        />
    </div>
</template>

<style scoped>
/* The bozzetto's `.passi`, in the theme's tokens. The button is 44 px tall for the finger; the pill drawn inside it is the
   bozzetto's 32. Scoped here, not in the start CSS: the pill loads with the turn timeline. */
.talos-riepilogo-pillola-riga {
    margin: 0.125rem 0 0.375rem;
}
.talos-riepilogo-pillola {
    position: relative;
    display: inline-flex;
    max-width: 100%;
    min-height: var(--talos-touch-target, 2.75rem);
    align-items: center;
    gap: 0.5rem;
    padding: 0 0.625rem;
    border: 0;
    background: none;
    color: var(--talos-muted);
    font-size: var(--text-xsm);
    line-height: 1.25;
    text-align: left;
    isolation: isolate;
}
.talos-riepilogo-pillola::before {
    content: "";
    position: absolute;
    inset: 0.375rem 0;
    z-index: -1;
    border: 1px solid var(--talos-border);
    border-radius: 999px;
    transition: border-color 150ms ease;
}
.talos-riepilogo-pillola[data-vivo='true']::before {
    border-color: var(--talos-accent);
}
.talos-riepilogo-pillola__icona {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
}
.talos-riepilogo-pillola__testo {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.talos-riepilogo-pillola__testo b {
    color: var(--talos-text);
    font-weight: 500;
}
/* Riga 300, third Pad round: a failed step shows on the pill too, with the sheet's triangle and colour. */
.talos-riepilogo-pillola__ko {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 0.25rem;
    color: var(--talos-warning);
    font-size: var(--text-xs);
}
.talos-riepilogo-pillola__avviso {
    width: 0.875rem;
    height: 0.875rem;
}
.talos-riepilogo-pillola__n {
    flex: none;
    border-radius: 999px;
    background: var(--talos-card, var(--talos-panel));
    padding: 0 0.4375rem;
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
}
.talos-riepilogo-pillola__freccia {
    width: 0.875rem;
    height: 0.875rem;
    flex: none;
    opacity: 0.7;
}
</style>
