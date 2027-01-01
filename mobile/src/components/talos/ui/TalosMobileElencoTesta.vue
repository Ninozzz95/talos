<script setup lang="ts">
/**
 * ⛔ PEZZO VERO (metodo «plug and play», owner 29/10 sera): la TESTA di una sezione a elenco, una sola per tutte, nella grammatica delle
 * Chat. È il markup di `ChatsScreen.vue:794-946` portato fuori, classe per classe:
 *   · intestazione (`TalosMobilePageHeader`) con titolo, frase e, sul telefono, il «+» quadrato a destra del titolo;
 *   · la riga degli strumenti: ricerca, lo slot `strumenti` (es. Lista/Schede della Libreria), il pulsante «Opzioni» col numero dei filtri
 *     accesi e, sul tablet, «+ Nuova X» con l'etichetta;
 *   · le schede di stato (radiogroup, frecce, indicatore che scivola), coi numeri;
 *   · la riga del conteggio, con lo slot `conteggio-fine` (es. l'icona della selezione delle Chat).
 * Destinazione: `src/components/talos/ui/TalosMobileElencoTesta.vue` (SCHEDA-DI-CONSEGNA.md, voce 2). Prima la usano Codice, Libreria
 * e Computer; poi le Chat stesse, così il markup vive in un posto solo (Hermes: un'intestazione di pagina sola, `workspace-page-header.tsx`).
 */
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'
import { Menu, MessageSquarePlus, Plus, Search, SlidersHorizontal } from '@lucide/vue'
import { TALOS_SHEET_MENU_KEY } from '@/lib/sheetMenu'
import { Button } from '@/components/ui/button'
import './elencoSchede.css'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { useTalosBassoDiLato } from '@/composables/useTalosBassoDiLato'
import { useTalosSlidingIndicator } from '@/composables/useTalosSlidingIndicator'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'

export interface TalosElencoScheda { readonly id: string; readonly label: string; readonly count: number }

const props = withDefaults(defineProps<{
    /** Il prefisso dei `data-testid` (`talos-chats`, `talos-harness`, `talos-library`…): le prove esistenti restano valide. */
    testIdPrefix: string
    titolo: string
    frase: string
    /** Il nome dell'azione principale («Nuova sessione Codice», «Collega un computer»…); vuoto = nessuna azione */
    nuovaEtichetta?: string
    /** Il testo del pulsante sul tablet («Nuova sessione»); se manca, sul tablet vale `nuovaEtichetta` */
    nuovaBreve?: string
    cercaEtichetta: string
    opzioniEtichetta: string
    /** Quanti filtri del foglio «Opzioni» sono accesi: il numero sul pulsante (come le Chat) */
    opzioniAccese?: number
    opzioniAperte?: boolean
    schedeEtichetta: string
    schede: readonly TalosElencoScheda[]
    conteggio: string
    /** Telefono o tablet: lo passa la pagina (`useTalosTabletLayout`), così il pezzo resta puro e si prova senza finestra */
    tablet?: boolean
    /**
     * E4 (owner 29/10 notte, «Col nome, come sul tablet»): l'azione porta un nome da leggere (il PC dove nasce la sessione). Anche
     * sul telefono, allora, il pulsante col testo del tablet, al più su due righe (D-MOCK-9). Di serie no: il «+» quadrato.
     */
    nuovaConNome?: boolean
    /**
     * The tablet side panel (`TalosTabletSidebar.vue`, Chats `embedded`): no page header (the panel has its own), tighter gutters
     * and a compact «New». Classes taken one by one from `ChatsScreen.vue` before UI-161 moved the Chats onto this header.
     */
    incassata?: boolean
    /** The text of the panel's compact «New» («Nuova» / «New»). */
    nuovaCompatta?: string
}>(), { nuovaEtichetta: '', nuovaBreve: '', opzioniAccese: 0, opzioniAperte: false, tablet: false, nuovaConNome: false, incassata: false, nuovaCompatta: '' })

const testo = defineModel<string>('testo', { default: '' })
const scheda = defineModel<string>('scheda', { required: true })
const emit = defineEmits<{ nuova: []; opzioni: [] }>()

const gruppoSchede = ref<HTMLElement | null>(null)
useTalosSlidingIndicator(gruppoSchede, toRef(() => scheda.value))
const onda = useTalosTouchWave()

/** Il gruppo è il riferimento degli offset. Muovere solo questa striscia lascia al suo posto l'elenco nel foglio. */
function schedaAttiva(): HTMLElement | null {
    return gruppoSchede.value?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? null
}

function mostraScheda(): void {
    const gruppo = gruppoSchede.value
    const voce = schedaAttiva()
    if (!gruppo || !voce || !gruppo.clientWidth) return
    const inizio = voce.offsetLeft
    const fine = inizio + voce.offsetWidth
    if (inizio < gruppo.scrollLeft) gruppo.scrollLeft = inizio
    else if (fine > gruppo.scrollLeft + gruppo.clientWidth) gruppo.scrollLeft = Math.min(inizio, fine - gruppo.clientWidth)
}

onMounted(mostraScheda)
watch(scheda, mostraScheda, { flush: 'post' })

/** Come in TalosThemedFilter, le frecce scelgono la vicina, Home e Fine le due estremità. */
function frecciaSchede(event: KeyboardEvent): void {
    const n = props.schede.length
    if (!n) return
    const passo = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (passo === 0 && event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    const indice = props.schede.findIndex((s) => s.id === scheda.value)
    const prossimo = event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : (indice + passo + n) % n
    scheda.value = props.schede[prossimo]!.id
    void nextTick(() => schedaAttiva()?.focus({ preventScroll: true }))
}

/*
 * UI-161 (Tester S3, owner decision 250 «A»): a phone lying sideways is 360-411 points tall and this header took ~320, so the list
 * showed 0-1 rows. Sideways (and never on a tablet) it becomes two rows: title, search, options and «+»; tabs and count. The subtitle
 * goes (the empty list still says the same), the header sticks under the sheet bar and slides away while scrolling down, coming back
 * as soon as one scrolls up (Material 3 `enterAlwaysScrollBehavior`; iOS keeps a compact bar in landscape). Portrait: the wrapper is
 * `contents`, so today's layout does not move by a pixel.
 */
const { diLato: bassoDiLato } = useTalosBassoDiLato()
const diLato = computed(() => bassoDiLato.value && !props.tablet && !props.incassata)
const testa = ref<HTMLElement | null>(null)
const nascosta = ref(false)
/** Points of scroll in one direction before the header reacts: a finger's jitter must not make it flicker. */
const SOGLIA = 8
let scorritore: HTMLElement | null = null
let ultimo = 0

/** The first ancestor that scrolls vertically (in the app, the station sheet body). */
function trovaScorritore(el: HTMLElement | null): HTMLElement | null {
    for (let nodo = el?.parentElement ?? null; nodo; nodo = nodo.parentElement) {
        const overflow = getComputedStyle(nodo).overflowY
        if (overflow === 'auto' || overflow === 'scroll') return nodo
    }
    return null
}

function suScorrimento(): void {
    if (!scorritore) return
    const y = scorritore.scrollTop
    if (y <= 0) {
        nascosta.value = false
        ultimo = 0
        return
    }
    const passo = y - ultimo
    if (passo >= SOGLIA) {
        if (y > (testa.value?.offsetHeight ?? 0)) nascosta.value = true
        ultimo = y
    } else if (passo <= -SOGLIA) {
        nascosta.value = false
        ultimo = y
    }
}

function stacca(): void {
    scorritore?.removeEventListener('scroll', suScorrimento)
    scorritore = null
}

function aggancia(): void {
    stacca()
    nascosta.value = false
    if (!diLato.value) return
    scorritore = trovaScorritore(testa.value)
    ultimo = scorritore?.scrollTop ?? 0
    scorritore?.addEventListener('scroll', suScorrimento, { passive: true })
}

onMounted(aggancia)
watch(diLato, aggancia, { flush: 'post' })
onBeforeUnmount(stacca)

/*
 * Decision 253 (owner 05/11/2026, option A): sideways inside a station sheet whose only control is the round menu, that round
 * button moves into row 1, before the title, and slides away with the header; the sheet then draws only the system bar band
 * (`lib/sheetMenu.ts`). Same button, same classes, same label as `TalosMobileToolSheet.vue`.
 */
const ospite = inject(TALOS_SHEET_MENU_KEY, null)
const menuDentro = computed(() => diLato.value && ospite?.ospitabile.value === true)
const idMenu = Symbol('elenco-testa-menu')
watch(menuDentro, (dentro) => ospite?.ospita(idMenu, dentro), { immediate: true })
onBeforeUnmount(() => ospite?.ospita(idMenu, false))
</script>

<template>
    <div
        ref="testa"
        :data-testid="`${testIdPrefix}-testa`"
        :data-di-lato="String(diLato)"
        :data-nascosta="String(nascosta)"
        :data-menu-dentro="String(menuDentro)"
        :class="diLato ? 'talos-elenco-testa-di-lato' : 'contents'"
        @focusin="nascosta = false"
    >
    <TalosMobilePageHeader
        v-if="!diLato && !incassata"
        class="px-[var(--talos-space-page)] pt-[var(--talos-space-section)]"
        :title="titolo"
        :subtitle="frase"
        :sheet-title="false"
        :subtitle-testid="`${testIdPrefix}-subtitle`"
    >
        <template #action>
            <Button
                v-if="nuovaEtichetta && !tablet && !nuovaConNome"
                type="button"
                :data-testid="`${testIdPrefix}-new`"
                :aria-label="nuovaEtichetta"
                class="talos-pressable talos-wave-host size-12 shrink-0 rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] p-0 text-[var(--talos-accent-text)] hover:bg-[var(--talos-accent-hover)]"
                @click="emit('nuova')"
                @pointerdown="onda.onPointerDown"
            >
                <Plus class="size-5" aria-hidden="true" />
            </Button>
        </template>
    </TalosMobilePageHeader>

    <div
        :data-testid="diLato ? `${testIdPrefix}-testa-riga1` : undefined"
        :class="diLato
            ? 'flex items-center gap-[var(--talos-space-inline)] px-[var(--talos-space-page)] pt-[var(--talos-space-inline)]'
            : incassata
                ? 'flex items-stretch gap-[var(--talos-space-inline)] px-4 pt-3'
                : 'mt-[var(--talos-space-section)] flex items-stretch gap-[var(--talos-space-inline)] px-[var(--talos-space-page)]'"
    >
        <button
            v-if="menuDentro && ospite"
            type="button"
            data-testid="talos-sheet-menu"
            :aria-label="ospite.etichetta()"
            class="talos-pressable pointer-events-auto inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-full border border-[var(--talos-border)]/60 bg-[var(--talos-card)]/85 text-[var(--talos-text)] backdrop-blur"
            @click="ospite.apriMenu()"
        >
            <Menu class="size-5" aria-hidden="true" />
        </button>
        <h1 v-if="diLato" class="mr-[var(--talos-space-inline)] shrink-0 text-xl font-semibold leading-[1.15] tracking-[-0.03em] text-[var(--talos-text)]">{{ titolo }}</h1>
        <div class="relative min-w-0 flex-1">
            <Search class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--talos-muted)]" aria-hidden="true" />
            <input
                v-model="testo"
                :data-testid="`${testIdPrefix}-search`"
                type="search"
                enterkeyhint="search"
                autocomplete="off"
                :aria-label="cercaEtichetta"
                :placeholder="cercaEtichetta"
                class="min-h-touch w-full rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] bg-[var(--talos-panel)] pl-9 pr-3 text-sm text-[var(--talos-text)] outline-none placeholder:text-[var(--talos-muted)] focus:border-[var(--talos-accent)] focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
            >
        </div>
        <slot name="strumenti" />
        <Button
            type="button"
            size="icon"
            variant="ghost"
            :data-testid="`${testIdPrefix}-options`"
            :aria-label="opzioniEtichetta"
            aria-haspopup="dialog"
            :aria-expanded="opzioniAperte"
            class="relative min-h-touch min-w-touch shrink-0 rounded-[var(--talos-radius-control)] border border-[var(--talos-border)]"
            @click="emit('opzioni')"
        >
            <SlidersHorizontal class="size-5" aria-hidden="true" />
            <span
                v-if="opzioniAccese > 0"
                :data-testid="`${testIdPrefix}-options-active`"
                aria-hidden="true"
                class="absolute -right-1.5 -top-1.5 grid min-h-[var(--talos-space-section)] min-w-[var(--talos-space-section)] place-items-center rounded-full bg-[var(--talos-accent)] px-[calc(var(--talos-space-inline)/2)] text-3xs font-semibold tabular-nums text-[var(--talos-accent-contrast)]"
            >{{ opzioniAccese }}</span>
        </Button>
        <!-- UI-161: sideways the square «+» closes the title row (one copy only: the page header is not drawn there) -->
        <Button
            v-if="diLato && nuovaEtichetta && !nuovaConNome"
            type="button"
            :data-testid="`${testIdPrefix}-new`"
            :aria-label="nuovaEtichetta"
            class="talos-pressable talos-wave-host size-12 shrink-0 rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] p-0 text-[var(--talos-accent-text)] hover:bg-[var(--talos-accent-hover)]"
            @click="emit('nuova')"
            @pointerdown="onda.onPointerDown"
        >
            <Plus class="size-5" aria-hidden="true" />
        </Button>
        <!-- E4: col nome da leggere anche sul telefono; al più metà riga e due righe (D-MOCK-9), così la ricerca resta usabile -->
        <Button
            v-if="nuovaEtichetta && !incassata && (tablet || nuovaConNome)"
            type="button"
            :data-testid="`${testIdPrefix}-new`"
            :aria-label="nuovaEtichetta"
            class="talos-pressable talos-wave-host min-h-touch shrink-0 gap-2 rounded-[var(--talos-radius-control)] bg-[var(--talos-accent)] px-5 text-sm font-medium text-[var(--talos-accent-text)] hover:bg-[var(--talos-accent-hover)]"
            :class="{ 'max-w-[45%]': nuovaConNome }"
            @click="emit('nuova')"
            @pointerdown="onda.onPointerDown"
        >
            <Plus class="size-5" aria-hidden="true" />
            <span :data-testid="`${testIdPrefix}-new-label`" :class="{ 'line-clamp-2 min-w-0 whitespace-normal text-left': nuovaConNome }">{{ nuovaBreve || nuovaEtichetta }}</span>
        </Button>
        <!-- The tablet side panel: a compact inline «New» keeps the narrow panel tidy (`ChatsScreen.vue`, F6) -->
        <Button
            v-if="nuovaEtichetta && incassata"
            type="button"
            :data-testid="`${testIdPrefix}-new`"
            :aria-label="nuovaEtichetta"
            class="talos-pressable min-h-touch gap-2 rounded-xl bg-[var(--talos-accent,var(--primary))] px-3 text-sm text-[var(--talos-accent-contrast,var(--primary-foreground))]"
            @click="emit('nuova')"
        >
            <MessageSquarePlus class="size-4" aria-hidden="true" />
            {{ nuovaCompatta }}
        </Button>
    </div>

    <div
        :data-testid="diLato ? `${testIdPrefix}-testa-riga2` : undefined"
        :class="diLato
            ? 'mx-[var(--talos-space-page)] mt-[var(--talos-space-inline)] flex items-center gap-[var(--talos-space-inline)] border-b border-[var(--talos-border)]'
            : 'contents'"
    >
    <div
        ref="gruppoSchede"
        role="radiogroup"
        :aria-label="schedeEtichetta"
        :data-testid="`${testIdPrefix}-filters`"
        :class="diLato
            ? 'talos-elenco-schede flex min-h-touch min-w-0 flex-1 items-center gap-[var(--talos-space-inline)] overflow-x-auto [scrollbar-width:none]'
            : [incassata ? 'mx-4' : 'mx-[var(--talos-space-page)]', 'talos-elenco-schede mt-[var(--talos-space-card)] flex min-h-touch items-center gap-[var(--talos-space-inline)] overflow-x-auto border-b border-[var(--talos-border)] [scrollbar-width:none]']"
        @keydown="frecciaSchede"
    >
        <button
            v-for="s in schede"
            :key="s.id"
            type="button"
            role="radio"
            :aria-checked="scheda === s.id"
            :tabindex="scheda === s.id ? 0 : -1"
            :data-testid="`${testIdPrefix}-filter-${s.id}`"
            :class="[
                'talos-pressable talos-wave-host relative inline-flex min-h-touch shrink-0 items-center gap-[var(--talos-space-inline)] whitespace-nowrap rounded-[var(--talos-radius-control)] px-[var(--talos-space-control)] text-xs',
                scheda === s.id ? 'text-[var(--talos-text)]' : 'text-[var(--talos-muted)]',
            ]"
            @click="scheda = s.id"
            @pointerdown="onda.onPointerDown"
        >
            <span>{{ s.label }}</span>
            <small class="text-2xs tabular-nums">{{ s.count }}</small>
            <span
                v-if="scheda === s.id"
                data-talos-indicator
                aria-hidden="true"
                class="talos-calm-indicator absolute bottom-0 left-[var(--talos-space-control)] right-[var(--talos-space-control)] h-[2px] rounded-full bg-[var(--talos-accent)]"
            />
        </button>
    </div>
    <div
        :class="diLato
            ? 'flex min-h-touch min-w-0 max-w-1/2 shrink-0 items-center text-xs text-[var(--talos-muted)]'
            : ['flex min-h-touch items-center text-xs text-[var(--talos-muted)]', incassata ? 'px-5' : 'px-[var(--talos-space-page)]']"
    >
        <span role="status" aria-live="polite" :data-testid="`${testIdPrefix}-count`" :class="{ 'shrink-0 whitespace-nowrap': diLato }">{{ conteggio }}</span>
        <slot name="conteggio-fine" />
    </div>
    </div>
    </div>
</template>

<style scoped>
input[type="search"],
button[aria-haspopup="dialog"] {
    border-radius: var(--talos-radius-card);
    background-color: var(--talos-panel);
}
/* Empty field only: Chromium keeps room for the clear button even while it is invisible, and in the 232px column that cut
   «Search sessions» to «Search sessi». The phrase gets that room, and the end padding, back; typing restores both. */
input[type="search"]:placeholder-shown {
    padding-right: 0.25rem;
}
input[type="search"]:placeholder-shown::-webkit-search-cancel-button {
    display: none;
}
button[aria-haspopup="dialog"][aria-expanded="true"] {
    border-color: var(--talos-accent);
    background-color: var(--talos-active);
}

[role="status"] {
    font-variant-numeric: tabular-nums;
    font-weight: 500;
}

/*
 * UI-161: sideways the header sticks under the sheet bar (4rem: the `min-h-16` controls row of `TalosMobileToolSheet.vue`) and slides
 * up behind it. `visibility` moves with it: visible while sliding away, visible at once when coming back, and once hidden the header
 * takes no taps and no focus. Reduced motion: no slide, it simply disappears and reappears.
 * ⛔ A sticky offset counts from the scroller's PADDING edge, and the sheet body already pads `3.25rem + env(safe-area-inset-top)`
 * under the bar: only the 0.75rem left goes here. With `calc(4rem + env(...))` it stuck 64 px below its place, over the first row.
 * The margin equals the offset: without it the header already sat 12 px down at rest, over the first band title of the list.
 */
.talos-elenco-testa-di-lato {
    position: sticky;
    top: 0.75rem;
    margin-top: 0.75rem;
    z-index: 10;
    background: var(--talos-window-bg, var(--talos-background));
    transition: transform 320ms var(--talos-motion-calm-ease), visibility 320ms;
}
.talos-elenco-testa-di-lato[data-nascosta="true"] {
    transform: translateY(calc(-100% - 4rem - env(safe-area-inset-top, 0px)));
    visibility: hidden;
}
/* Decision 253: with the round menu inside, the sheet keeps only the system bar band (its body pads it), so the header sits right under it. */
.talos-elenco-testa-di-lato[data-menu-dentro="true"] {
    top: 0;
    margin-top: 0;
}
.talos-elenco-testa-di-lato[data-menu-dentro="true"][data-nascosta="true"] {
    transform: translateY(calc(-100% - env(safe-area-inset-top, 0px)));
}
@media (prefers-reduced-motion: reduce) {
    .talos-elenco-testa-di-lato { transition: none; }
}
</style>
