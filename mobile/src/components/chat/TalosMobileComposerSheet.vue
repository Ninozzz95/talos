<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { X } from '@lucide/vue'
import { talosPrefersReducedMotion, talosScalarSpring, type TalosSpringHandle } from '@/composables/useTalosDrawerSpring'
import { talosDurataMs } from '@/composables/useTalosCalmMotion'
import { useTalosModalSurface } from '@/composables/useTalosModalSurface'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'

/**
 * F4-#26 — shared bottom-sheet shell for the composer drawers (Add to chat /
 * Model & reasoning / Improve prompt). Teleported to body: the composer
 * card's backdrop-blur creates a containing block that would trap a fixed
 * overlay inside the card. Modal semantics: initial focus, Escape, backdrop
 * tap to close.
 */
const props = defineProps<{
    title: string
    testid: string
    /**
     * Altezza fissa (85dvh) e corpo in colonna: il foglio non salta quando il contenuto cambia (le schede dei fornitori del foglio
     * «Modello e ragionamento», owner 27/10/2026) e chi lo monta può fissare un piede in fondo. Stili in linea: nessuna classe nuova
     * nel CSS d'avvio (tetto 240.000).
     */
    alto?: boolean
    /**
     * Riepilogo dei passi (bozzetto 08/12/2026, screen 4): the sheet shows a page INSIDE itself, and its corner is «←», not «✕».
     * Given, the arrow, Escape and Android's Back go back one page by calling it; dragging down still closes the whole sheet. A
     * function and not an event: only the sheet that has inner pages passes it, and the others have nothing to listen to.
     */
    indietro?: () => void
}>()

const emit = defineEmits<{ close: [] }>()

const closing = ref(false)
/** Il velo dietro al foglio: dissolve in ingresso (spec `veil`), sparisce con la chiusura. */
const entered = ref(false)
/**
 * U-14 (12/09, owner: «il mockup aveva lo slide nel drawer +»): il foglio SALE
 * con la molla del mockup — `settle(d, min(altezza, 550), 0, translateY, 440)`
 * (Talos_Calm_Finale_Interattivo.html r. 3583) — e non con una transizione di
 * 6 px. La durata segue il motore: il token `--talos-motion-calm-sheet` (440 di
 * serie) diventa il fattore di tempo della molla, come U-15 per la sidebar.
 *
 * ⛔ Mentre la molla dipinge, sulla sezione NON c'è `transition-transform`:
 * una transizione CSS sullo stesso `transform` interpolerebbe ogni fotogramma
 * scritto dalla molla e la farebbe arrancare (ricerca 12/09: hackernoon
 * «requestAnimationFrame, linear interpolation and CSS transitions»;
 * ktsn/css-spring-animation). La transizione torna solo per l'uscita.
 */
const SALITA_MASSIMA_PX = 550
const SALITA_SERIE_MS = 440
let molla: TalosSpringHandle | null = null
const root = ref<HTMLElement | null>(null)

// SF-7 / SF5-4: shared real modality — inert app root (ref-counted), Tab
// trap, opener focus restore.
const { trapTab } = useTalosModalSurface(root)

// Owner 2026-07-24: (1) close ANIMATES out — reuse the enter transform, then
// emit close so the parent unmounts; (2) the system Back gesture closes THIS
// drawer instead of exiting the app (overlay-back registry). Reduced-motion
// zeroes the delay honestly. `closing` drives a FULL slide-out (not the tiny
// 24px enter offset, which looked like it stalled then vanished).
function requestClose(): void {
    if (closing.value) return
    molla?.cancel()
    molla = null
    const d = root.value
    if (d) d.style.transform = ''
    closing.value = true
    entered.value = false
    const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => emit('close'), reduce ? 0 : USCITA_MS)
}
/** «←» on an inner page: back one page; otherwise close. */
function requestBack(): void {
    if (props.indietro) props.indietro()
    else requestClose()
}
useTalosOverlayBack(requestBack)

/** Il mockup esce in 210 ms (`sheet-exit`), non nei 300 di prima. */
const USCITA_MS = 210

onMounted(() => {
    requestAnimationFrame(() => { entered.value = true })
    const d = root.value
    if (!d) return
    const da = Math.min(d.offsetHeight || SALITA_MASSIMA_PX, SALITA_MASSIMA_PX)
    const durata = talosDurataMs(d, '--talos-motion-calm-sheet', SALITA_SERIE_MS)
    molla = talosScalarSpring(
        da,
        0,
        (y) => { d.style.transform = y === 0 ? '' : `translateY(${y}px)` },
        () => { molla = null; d.style.transform = '' },
        { reduced: talosPrefersReducedMotion(), timeScale: Math.max(0.25, durata / SALITA_SERIE_MS) },
    )
})
/**
 * ⛔ Owner 2026-09-13, dal Pad: «i drawer, TUTTI i drawer, devono reagire al
 * tocco. Se io trascino il drawer, anche il drawer si deve trascinare».
 *
 * Prima di oggi nei fogli non c'era UN SOLO gestore di puntatore: le frecce da
 * tastiera sì (tablist secondo l'APG), il dito no. Il foglio si apriva e si
 * chiudeva a scatto e basta.
 *
 * Sta QUI e non negli otto fogli che lo importano: una presa sola, un
 * comportamento solo. E si aggancia all'INTESTAZIONE, non a tutta la
 * superficie, perché il contenuto scorre: prendere il gesto ovunque
 * significherebbe chiudere il foglio mentre la persona legge.
 *
 * Al rilascio decide la distanza, non la velocità del dito: oltre la soglia
 * chiude con l'uscita che c'era già, sotto torna al suo posto con la STESSA
 * molla dell'entrata, così il movimento è uno e non due.
 */
const CHIUSURA_SOGLIA_PX = 96
const trascinamento = ref(0)
let presa: { y: number; id: number } | null = null

/**
 * I controlli interattivi devono possedere il proprio click. Catturare il
 * puntatore sulla section durante un pointerdown nato su un bottone ritargetta
 * il pointerup/click alla section in browser reali: il controllo prende il
 * focus ma non riceve l'attivazione. Il gesto verticale del foglio resta
 * disponibile sulle aree non interattive, mentre i gesture handler specifici
 * dei controlli (per esempio lo swipe orizzontale del drawer +) continuano a
 * ricevere la sequenza completa.
 * ⛔ SHEET-SLIDER-01 (Pad, 27/10/2026, dito vero): anche gli slider (`role="slider"`, il pollice di reka-ui) hanno il loro
 * trascinamento; senza, il foglio catturava il dito e lo slider si illuminava senza scorrere.
 */
function bersaglioInterattivo(target: EventTarget | null): boolean {
    return target instanceof Element && Boolean(target.closest(
        'button, a, input, textarea, select, [role="button"], [role="tab"], [role="switch"], [role="slider"], [contenteditable="true"]',
    ))
}

function iniziaTrascinamento(e: PointerEvent): void {
    if (closing.value || e.button !== 0 || bersaglioInterattivo(e.target)) return
    const corpo = (e.target as HTMLElement | null)?.closest?.('[data-talos-sheet-body]') as HTMLElement | null
    if (corpo && corpo.scrollTop > 0) return
    molla?.cancel()
    molla = null
    presa = { y: e.clientY, id: e.pointerId }
    ;(e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
}

function muoviTrascinamento(e: PointerEvent): void {
    if (!presa || e.pointerId !== presa.id) return
    // Solo verso il basso: tirare verso l'alto un foglio già in alto non vuol dire niente.
    trascinamento.value = Math.max(0, e.clientY - presa.y)
    const d = root.value
    if (d) d.style.transform = trascinamento.value === 0 ? '' : `translateY(${trascinamento.value}px)`
}

function finisciTrascinamento(e: PointerEvent): void {
    if (!presa || e.pointerId !== presa.id) return
    const percorso = trascinamento.value
    presa = null
    trascinamento.value = 0
    const d = root.value
    if (percorso >= CHIUSURA_SOGLIA_PX) { requestClose(); return }
    if (!d) return
    const durata = talosDurataMs(d, '--talos-motion-calm-sheet', SALITA_SERIE_MS)
    molla = talosScalarSpring(
        percorso,
        0,
        (y) => { d.style.transform = y === 0 ? '' : `translateY(${y}px)` },
        () => { molla = null; d.style.transform = '' },
        { reduced: talosPrefersReducedMotion(), timeScale: Math.max(0.25, durata / SALITA_SERIE_MS) },
    )
}

onBeforeUnmount(() => { molla?.cancel(); molla = null })
</script>

<template>
    <Teleport to="body">
    <div class="pointer-events-auto fixed inset-0 z-[75] flex flex-col justify-end">
        <div
            class="absolute inset-0 bg-black/30 backdrop-blur-[2px] transition-opacity duration-250"
            :class="entered && !closing ? 'opacity-100' : 'opacity-0'"
            aria-hidden="true"
            @click="requestClose"
        />
        <section
            ref="root"
            role="dialog"
            aria-modal="true"
            :style="alto ? { height: '85dvh' } : undefined"
            :aria-label="title"
            tabindex="-1"
            :data-testid="testid"
            class="relative z-10 flex max-h-[85dvh] touch-none flex-col overflow-hidden rounded-t-[calc(2*var(--talos-radius-card))] border-t border-[var(--talos-border)] bg-[var(--talos-window-bg)] pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 text-[var(--talos-text)] outline-none md:mx-auto md:w-[clamp(480px,50vw,600px)] md:border-x"
            :class="closing ? 'translate-y-full transition-transform duration-[210ms] ease-in-out' : ''"
            @keydown.escape="requestBack"
            @keydown="trapTab"
            @pointerdown="iniziaTrascinamento"
            @pointermove="muoviTrascinamento"
            @pointerup="finisciTrascinamento"
            @pointercancel="finisciTrascinamento"
        >
            <header
                class="flex shrink-0 cursor-grab select-none items-center gap-2 px-3 py-2 active:cursor-grabbing"
                data-testid="talos-sheet-grab"
            >
                <span
                    class="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-[var(--talos-muted)]"
                    aria-hidden="true"
                />
                <!-- ⛔ SHEET-CENTRO-01 (25/09/2026): due lati GEMELLI (stessa flessione) ai fianchi del titolo, così il
                     titolo resta al centro anche quando a destra c'è qualcosa più largo della ✕ (l'«Azzera» dei filtri). -->
                <div data-lato-intestazione="inizio" class="flex min-w-touch flex-1 basis-0 items-center [&>button]:max-w-full [&>button]:wrap-anywhere justify-start">
                    <button
                        type="button"
                        :aria-label="indietro ? $t('common.back') : $t('common.close')"
                        :data-testid="indietro ? 'talos-sheet-indietro' : undefined"
                        class="talos-pressable flex min-h-touch min-w-touch items-center justify-center rounded-full text-[var(--talos-muted)] hover:bg-[var(--talos-active)] focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
                        @click="requestBack"
                    >
                        <!-- The «←» comes from the sheet that has inner pages (slot `indietro`): an icon imported here becomes a shared
                             chunk listed by every sheet's import in the start bundle (08/12/2026, +20 references over 669.000). -->
                        <slot v-if="indietro" name="indietro" />
                        <X v-else class="size-5" aria-hidden="true" />
                    </button>
                </div>
                <h2
                    class="line-clamp-2 min-w-0 shrink wrap-anywhere text-center text-base font-semibold leading-tight tracking-tight"
                    :class="{ 'max-w-[40%]': $slots['header-end'] }"
                >{{ title }}</h2>
                <!-- A3-84 (25/09/2026): chi vuole un'azione accanto al titolo (l'«Azzera» dei filtri) la mette qui. -->
                <div data-lato-intestazione="fine" class="flex min-w-touch flex-1 basis-0 items-center [&>button]:max-w-full [&>button]:wrap-anywhere justify-end">
                    <slot name="header-end" />
                </div>
            </header>

            <!-- ⛔ `pb-3`: il mockup «Talos Calm Finale» dà il respiro DENTRO la parte che scorre
                 (`.sheet-body{overflow:auto;padding:12px}`). Senza, misurato sul Pad il 14/09, l'ultima
                 voce finiva a filo dell'area della barra dei gesti (16 px) senza un pixel di aria. -->
            <div
                data-talos-sheet-body
                class="min-h-0 flex-1 touch-pan-y space-y-3 overflow-y-auto overscroll-y-contain px-4 pb-3 pt-1"
                :style="alto ? { display: 'flex', flexDirection: 'column' } : undefined"
            >
                <slot />
            </div>
            <!-- ⛔ Owner 28/10/2026, foto dal telefono: un piede attaccato in fondo DENTRO la parte che scorre (sticky) lasciava passare la
                 lista sotto di sé. Chi ha un piede lo mette qui: una fascia del foglio, fuori dallo scorrimento (FOGLIO-03). -->
            <div v-if="$slots.piede" data-talos-sheet-foot class="shrink-0">
                <slot name="piede" />
            </div>
        </section>
    </div>
    </Teleport>
</template>