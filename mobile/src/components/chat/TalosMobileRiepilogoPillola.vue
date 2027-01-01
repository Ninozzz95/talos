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
            :data-errore="frase.passo?.nonRiuscito || undefined"
            :data-vivo="vivo ? 'true' : 'false'"
            :aria-label="etichettaDellaPillola(frase, passi.length, t)"
            aria-haspopup="dialog"
            :aria-expanded="aperto"
            @click="aperto = true"
        >
            <span class="talos-riepilogo-pillola__icona" aria-hidden="true">
                <TalosMobileIconaDelPasso v-if="frase.passo" :passo="frase.passo" />
            </span>
            <span class="talos-riepilogo-pillola__testo"><b>{{ frase.forte }}</b>{{ frase.resto }}</span>
            <span v-if="frase.falliti" class="talos-riepilogo-pillola__ko" data-testid="talos-riepilogo-falliti">
                <TriangleAlert class="talos-riepilogo-pillola__avviso" aria-hidden="true" />{{ scrittaDeiFalliti(frase.falliti, t) }}
            </span>
            <span class="talos-riepilogo-pillola__n" data-testid="talos-riepilogo-conteggio">{{ passi.length }}</span>
            <ChevronRight class="talos-riepilogo-pillola__freccia" aria-hidden="true" />
        </button>
        <!-- Only a live turn announces changes. A saved history stays quiet. -->
        <span v-if="vivo && !aperto" class="sr-only" role="status" aria-atomic="true">{{ frase.forte }}</span>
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
.talos-riepilogo-pillola-riga {
    min-width: 0;
    margin: 0.125rem 0 0.25rem;
}
.talos-riepilogo-pillola {
    display: grid;
    grid-template-columns: 1.2rem minmax(0, 1fr) max-content 1rem;
    align-items: center;
    gap: 0.22rem 0.52rem;
    width: fit-content;
    max-width: 100%;
    min-height: max(48px, var(--talos-touch-target, 44px));
    padding: 0.65rem 0.75rem;
    border: 1px solid color-mix(in srgb, var(--talos-text) 13%, transparent);
    border-radius: 1.1rem;
    background: color-mix(in srgb, var(--talos-text) 5%, transparent);
    color: color-mix(in srgb, var(--talos-text) 45%, var(--talos-muted));
    font-size: var(--text-sm);
    line-height: 1.36;
    text-align: left;
}
.talos-riepilogo-pillola:is(:hover, :active) {
    background: color-mix(in srgb, var(--talos-text) 8%, transparent);
}
.talos-riepilogo-pillola:focus-visible {
    outline: 2px solid var(--talos-text);
    outline-offset: -3px;
}
.talos-riepilogo-pillola__icona {
    position: relative;
    display: grid;
    place-items: center;
    align-self: start;
    height: 1.2rem;
    color: var(--talos-text);
}
.talos-riepilogo-pillola__icona :deep(svg) {
    width: 1rem;
    height: 1rem;
}
.talos-riepilogo-pillola__testo {
    min-width: 0;
    overflow-wrap: anywhere;
    text-wrap: pretty;
}
.talos-riepilogo-pillola__testo b {
    color: var(--talos-text);
    font-weight: 600;
}
.talos-riepilogo-pillola__ko {
    grid-area: 2 / 2;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 550;
    font-size: var(--text-xsm);
}
.talos-riepilogo-pillola__ko,
.talos-riepilogo-pillola[data-errore] .talos-riepilogo-pillola__icona {
    color: color-mix(in srgb, var(--talos-danger) 62%, var(--talos-text));
}
.talos-riepilogo-pillola__avviso {
    width: 0.875rem;
    height: 0.875rem;
    flex: none;
}
.talos-riepilogo-pillola__n {
    grid-column: 3;
    min-width: 1.48rem;
    padding: 0.16rem 0.34rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--talos-text) 8%, transparent);
    text-align: center;
    color: var(--talos-text);
    font-size: var(--text-xsm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}
.talos-riepilogo-pillola__freccia {
    grid-column: 4;
    width: 1rem;
    height: 1rem;
}
.talos-riepilogo-pillola__ko ~ :is(.talos-riepilogo-pillola__n, .talos-riepilogo-pillola__freccia) {
    grid-row: 1 / 3;
}
.talos-riepilogo-pillola[data-vivo='true'] {
    border-color: color-mix(in srgb, var(--talos-accent) 62%, var(--talos-border));
    background: color-mix(in srgb, var(--talos-accent) 7%, transparent);
}
.talos-riepilogo-pillola[data-vivo='true'] .talos-riepilogo-pillola__icona {
    color: color-mix(in srgb, var(--talos-accent) 36%, var(--talos-text));
}
.talos-riepilogo-pillola[data-vivo='true'] .talos-riepilogo-pillola__icona::after {
    content: "";
    position: absolute;
    inset: -0.2rem;
    border: 1.5px solid transparent;
    border-top-color: var(--talos-accent);
    border-right-color: var(--talos-accent);
    border-radius: 50%;
}
@media (prefers-reduced-motion: no-preference) {
    .talos-riepilogo-pillola {
        transition-property: background-color, border-color, transform;
        transition-duration: var(--talos-motion-calm-marker, 160ms);
    }
    .talos-riepilogo-pillola:active { transform: scale(0.986); }
    .talos-riepilogo-pillola[data-vivo='true'] .talos-riepilogo-pillola__icona::after {
        animation: giro 1.6s linear infinite;
        animation-play-state: var(--talos-motion-calm-orb-state, running);
    }
}
@keyframes giro { to { transform: rotate(1turn); } }
</style>
