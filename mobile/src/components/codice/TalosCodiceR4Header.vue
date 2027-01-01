<script setup lang="ts">
/**
 * ⛔ K3-C1 (ledger `LEDGER-K3-CODICE-COME-LA-CHAT-2026-10-15.md`). Owner 15/10/2026: l'header del Codice torna com'era
 * («← · titolo ⌄ · ⌘ · ▤ · •••»), sistemato per il telefono: «Tre in vista + Altro», con Riprendi, Compatta e Doctor nel menu.
 * La striscia «Fermato» no («ha poco senso»): Interrompi e Accoda stanno nel compositore.
 *
 * A fette, senza comandi finti: K3-C1 ←, il titolo e «•••» con Riprendi e Compatta; K3-C2 il ⌄ sul titolo (dettagli e albero)
 * e gli hook del progetto. ⌘ (comandi), ▤ (pannello) e Doctor arrivano con il loro comportamento.
 *
 * B12: la testata segue lo spazio effettivo del Codice. Sotto i 640 px Comandi è nel foglio, sopra anche in vista.
 *
 * Il foglio delle azioni è lo stesso di «Azioni messaggio» (`TalosMobileComposerSheet`): dialogo modale, fuoco intrappolato,
 * chiusura col gesto e col pulsante.
 */
import { defineAsyncComponent, ref } from 'vue'
import { ArrowLeft, ChevronDown, Download, EllipsisVertical, FoldVertical, Laptop, PanelRight, Play, Share2, Smartphone, SquareSlash, Stethoscope, Webhook } from '@lucide/vue'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import { talosSegnaleAggiornamento } from '@/lib/updates/segnaleAggiornamento'
import './codiceR4.css'

// il segnale dell'aggiornamento anche qui: il Codice copre l'intestazione dell'app (owner 22/10, 1)
const TalosMobileUpdateSignal = defineAsyncComponent(() => import('@/components/updates/TalosMobileUpdateSignal.vue'))

defineProps<{
    titolo: string
    /** B12: dispositivo e, quando disponibile, nome breve della cartella. */
    destinazione?: string
    /** Vero mentre un giro lavora: riprendere o compattare adesso non ha senso. */
    occupato: boolean
    /** Vero mentre una compattazione chiesta a mano lavora: Compatta non riparte (revisione avversaria 0.1.53). */
    compattando?: boolean
    /** K3-C3b-1: il pannello ▤ è aperto (foglio sul telefono, colonna sul tablet). */
    pannelloAperto?: boolean
    /** K3-C Esporta e Condividi: c'è una sessione su r4 da esportare (prima del primo messaggio no). */
    conSessione?: boolean
    /** ⛔ RA-11 (revisione avversariale R-M4, 21/10/2026): sulla sessione di un PC Esporta e Condividi si fanno dal PC; qui il perché. */
    soloDalPc?: string
    /** Riga 19 (decisioni 198-199): niente da riprendere, ▷ spento col perché nel titolo, come il PC. Assente = come prima. */
    nienteDaRiprendere?: boolean
}>()
const emit = defineEmits<{ indietro: [], riprendi: [], compatta: [], dettagli: [], hook: [], comandi: [], doctor: [], pannello: [], esporta: [], condividi: [] }>()

const azioniAperte = ref(false)
// K3-C2b: aperto dalla testata larga, il menu non ripete Comandi, Riprendi e Compatta, che lì sono già in vista
const menuIntero = ref(true)
function apriAzioni(intero: boolean): void {
    menuIntero.value = intero
    azioniAperte.value = true
}
function scegli(azione: 'comandi' | 'riprendi' | 'compatta' | 'hook' | 'doctor' | 'esporta' | 'condividi'): void {
    azioniAperte.value = false
    if (azione === 'comandi') emit('comandi')
    else if (azione === 'riprendi') emit('riprendi')
    else if (azione === 'compatta') emit('compatta')
    else if (azione === 'doctor') emit('doctor')
    else if (azione === 'esporta') emit('esporta')
    else if (azione === 'condividi') emit('condividi')
    else emit('hook')
}
</script>

<template>
    <header
        data-testid="talos-codice-r4-header"
        class="r4-testata flex shrink-0 items-center gap-1 px-2 pt-[env(safe-area-inset-top)]"
    >
        <button
            type="button"
            data-testid="talos-codice-r4-indietro"
            data-talos-segue-la-barra
            class="talos-pressable inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-text)]"
            :aria-label="$t('harness.r4Back')"
            @click="emit('indietro')"
        >
            <ArrowLeft class="size-5" aria-hidden="true" />
        </button>
        <!-- K3-C2: il titolo apre «Albero della sessione» (⌄), come `sessionTitleButton` del Codice di oggi. -->
        <h1 class="min-w-0 flex-1">
            <button
                type="button"
                data-testid="talos-codice-r4-dettagli"
                class="talos-pressable flex min-h-touch w-full items-center gap-1 rounded-lg px-1 text-left text-[var(--talos-text)]"
                aria-haspopup="dialog"
                :aria-label="[`${$t('harness.r4Details')}: ${titolo}`, destinazione].filter(Boolean).join(' · ')"
                :title="[titolo, destinazione].filter(Boolean).join(' · ')"
                @click="emit('dettagli')"
            >
                <span data-talos-segue-la-barra class="flex min-w-0 flex-col">
                    <span data-testid="talos-codice-r4-titolo" class="talos-title truncate text-sm font-semibold">{{ titolo }}</span>
                    <span v-if="destinazione" class="r4-destinazione">
                        <component :is="soloDalPc ? Laptop : Smartphone" class="size-3.5 shrink-0" aria-hidden="true" />
                        <bdi class="truncate">{{ destinazione }}</bdi>
                    </span>
                </span>
                <ChevronDown data-talos-segue-la-barra class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
            </button>
        </h1>
        <!-- K3-TERM T4 (owner 16/10): col Codice largo «Chat · Terminale» stanno qui, come nel Codice vecchio. -->
        <slot name="viste" />
        <!-- Nella versione ampia Riprendi e Compatta sono anche nella testata. -->
        <button
            type="button"
            data-testid="talos-codice-r4-riprendi-in-vista"
            class="talos-pressable r4-ampia min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-text)] disabled:opacity-50"
            :aria-label="$t('harness.r4Resume')"
            :title="nienteDaRiprendere ? $t('harness.r4ResumeNothing') : $t('harness.r4Resume')"
            :disabled="occupato || nienteDaRiprendere"
            @click="emit('riprendi')"
        >
            <Play class="size-5" aria-hidden="true" />
        </button>
        <button
            type="button"
            data-testid="talos-codice-r4-compatta-in-vista"
            class="talos-pressable r4-ampia min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-text)] disabled:opacity-50"
            :aria-label="$t('harness.r4Compact')"
            :title="$t('harness.r4Compact')"
            :disabled="occupato || compattando"
            @click="emit('compatta')"
        >
            <FoldVertical class="size-5" aria-hidden="true" />
        </button>
        <TalosMobileUpdateSignal v-if="talosSegnaleAggiornamento.visibile" />
        <!-- B12: con poco spazio i comandi restano nel foglio, lasciando leggibile la destinazione. -->
        <button
            type="button"
            data-testid="talos-codice-r4-comandi"
            class="talos-pressable r4-ampia min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-text)]"
            aria-haspopup="dialog"
            :aria-label="$t('harness.r4Commands')"
            :title="$t('harness.r4Commands')"
            @click="emit('comandi')"
        >
            <SquareSlash class="size-5" aria-hidden="true" />
        </button>
        <button
            type="button"
            data-testid="talos-codice-r4-pannello"
            class="talos-pressable inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-text)]"
            :aria-expanded="pannelloAperto === true"
            :aria-label="$t('harness.r4Panel')"
            :title="$t('harness.r4Panel')"
            @click="emit('pannello')"
        >
            <PanelRight class="size-5" aria-hidden="true" />
        </button>
        <button
            type="button"
            data-testid="talos-codice-r4-altro-in-vista"
            class="talos-pressable r4-ampia min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-text)]"
            aria-haspopup="dialog"
            :aria-expanded="azioniAperte"
            :aria-label="$t('harness.r4More')"
            :title="$t('harness.r4More')"
            @click="apriAzioni(false)"
        >
            <EllipsisVertical class="size-5" aria-hidden="true" />
        </button>
        <button
            type="button"
            data-testid="talos-codice-r4-altro"
            class="talos-pressable r4-stretta inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full text-[var(--talos-text)]"
            aria-haspopup="dialog"
            :aria-expanded="azioniAperte"
            :aria-label="$t('harness.r4More')"
            :title="$t('harness.r4More')"
            @click="apriAzioni(true)"
        >
            <EllipsisVertical class="size-5" aria-hidden="true" />
        </button>
        <TalosMobileComposerSheet
            v-if="azioniAperte"
            :title="$t('harness.r4More')"
            testid="talos-codice-r4-azioni"
            @close="azioniAperte = false"
        >
            <ul class="talos-codice-r4-elenco" role="list">
                <li v-if="menuIntero">
                    <button
                        type="button"
                        data-testid="talos-codice-r4-comandi-menu"
                        class="talos-codice-r4-azione"
                        aria-haspopup="dialog"
                        @click="scegli('comandi')"
                    >
                        <SquareSlash class="talos-codice-r4-azione-icona" aria-hidden="true" />
                        <span>{{ $t('harness.r4Commands') }}</span>
                    </button>
                </li>
                <li v-if="menuIntero">
                    <button
                        type="button"
                        data-testid="talos-codice-r4-riprendi"
                        class="talos-codice-r4-azione"
                        :title="nienteDaRiprendere ? $t('harness.r4ResumeNothing') : undefined"
                        :disabled="occupato || nienteDaRiprendere"
                        @click="scegli('riprendi')"
                    >
                        <Play class="talos-codice-r4-azione-icona" aria-hidden="true" />
                        <span>{{ $t('harness.r4Resume') }}</span>
                    </button>
                </li>
                <li v-if="menuIntero">
                    <button
                        type="button"
                        data-testid="talos-codice-r4-compatta"
                        class="talos-codice-r4-azione"
                        :disabled="occupato || compattando"
                        @click="scegli('compatta')"
                    >
                        <FoldVertical class="talos-codice-r4-azione-icona" aria-hidden="true" />
                        <span>{{ $t('harness.r4Compact') }}</span>
                    </button>
                </li>
                <li>
                    <button
                        type="button"
                        data-testid="talos-codice-r4-doctor"
                        class="talos-codice-r4-azione"
                        @click="scegli('doctor')"
                    >
                        <Stethoscope class="talos-codice-r4-azione-icona" aria-hidden="true" />
                        <span>{{ $t('harness.r4Doctor') }}</span>
                    </button>
                </li>
                <li>
                    <button
                        type="button"
                        data-testid="talos-codice-r4-hook"
                        class="talos-codice-r4-azione"
                        @click="scegli('hook')"
                    >
                        <Webhook class="talos-codice-r4-azione-icona" aria-hidden="true" />
                        <span>{{ $t('harness.r4Hooks') }}</span>
                    </button>
                </li>
                <!-- K3-C Esporta e Condividi (owner 17/10): leggono soltanto, quindi anche mentre il giro lavora; serve una sessione -->
                <li>
                    <button
                        type="button"
                        data-testid="talos-codice-r4-esporta"
                        class="talos-codice-r4-azione"
                        :disabled="!conSessione || Boolean(soloDalPc)"
                        @click="scegli('esporta')"
                    >
                        <Download class="talos-codice-r4-azione-icona" aria-hidden="true" />
                        <span v-if="soloDalPc" class="talos-codice-r4-azione-testo">
                            <span>{{ $t('harness.r4CmdExport') }}</span>
                            <small>{{ soloDalPc }}</small>
                        </span>
                        <span v-else>{{ $t('harness.r4CmdExport') }}</span>
                    </button>
                </li>
                <li>
                    <button
                        type="button"
                        data-testid="talos-codice-r4-condividi"
                        class="talos-codice-r4-azione"
                        :disabled="!conSessione || Boolean(soloDalPc)"
                        @click="scegli('condividi')"
                    >
                        <Share2 class="talos-codice-r4-azione-icona" aria-hidden="true" />
                        <span class="talos-codice-r4-azione-testo">
                            <span>{{ $t('harness.r4CmdShare') }}</span>
                            <small>{{ soloDalPc || $t('harness.r4CmdShareHint') }}</small>
                        </span>
                    </button>
                </li>
            </ul>
        </TalosMobileComposerSheet>
    </header>
</template>

<style scoped>
.r4-testata {
    container: r4-testata / inline-size;
    border-bottom: 1px solid var(--talos-border);
    padding-bottom: 0.25rem;
}
.r4-testata button:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: -2px; }
.r4-destinazione {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    font-weight: 400;
    font-size: var(--text-xs);
    line-height: 1.4;
    color: var(--talos-muted);
}
.r4-ampia { display: none; }
/* La colonna del tablet restringe la testata anche con una finestra larga. 640 px meno i due margini interni. */
@container r4-testata (min-width: 624px) {
    .r4-ampia { display: inline-flex; }
    .r4-stretta { display: none; }
}
</style>
