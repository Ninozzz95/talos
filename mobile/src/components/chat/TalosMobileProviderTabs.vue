<script setup lang="ts">
/**
 * ⭐ LE SCHEDE DEI FORNITORI del foglio «Modello e ragionamento» (owner 27/10/2026: «Bisogna anche organizzare più provider con
 * Tab pill a scorrimento»; mockup approvato, versioni 6 e 7). Pillole che scorrono in orizzontale, con l'aggancio; lo sfondo della
 * scheda attiva scivola fino a quella toccata (col movimento ridotto salta) e la pagina la porta in vista.
 *   · Pattern APG «Tabs» (W3C): `tablist`, `tab` con `aria-selected`, il suo `id` e `aria-controls` verso il pannello (che chi
 *     monta le schede dichiara `tabpanel`, nominato dalla scheda attiva), un solo punto di tabulazione, frecce sinistra/destra,
 *     Inizio/Fine; attivazione automatica, perché passare da un fornitore all'altro non costa niente.
 *   · Un puntino segna la scheda del modello scelto quando se ne guarda un'altra.
 *   · Gli stili stanno qui (scoped): il selettore è caricato a richiesta col foglio, quindi non pesano sull'avvio (tetto CSS 240.000).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ChevronFirst, ChevronRight, WandSparkles } from '@lucide/vue'
import TalosMobileProviderIcon from '@/components/models/TalosMobileProviderIcon.vue'

export interface TalosSchedaFornitore {
    /** Il fornitore (`chatgpt`, `local`, …) o `__rotte` per l'instradamento automatico. */
    readonly id: string
    readonly nome: string
    readonly quanti: number
}

const props = defineProps<{
    schede: readonly TalosSchedaFornitore[]
    attiva: string
    /** La scheda dove sta il modello (o la rotta) scelto. */
    delModello: string | null
    etichetta: string
    etichettaModelloQui: string
    /** L'id del pannello (`role="tabpanel"`) che le schede controllano. */
    pannello: string
}>()
const emit = defineEmits<{ scegli: [id: string] }>()
/** L'id di una scheda: chi monta il pannello lo usa per `aria-labelledby`. */
const talosIdScheda = (id: string) => `talos-provider-tab-${id}`

const striscia = ref<HTMLElement | null>(null)
const campione = ref<HTMLElement | null>(null)
const segno = ref({ x: 0, w: 0, pronto: false })
const pagina = ref(0)
const pagine = ref<readonly (readonly TalosSchedaFornitore[])[]>([props.schede])
const ultima = computed(() => pagina.value === pagine.value.length - 1)
// Durante la ricerca globale non c'è una selezione attiva. Resta un solo ingresso da tastiera.
const ingresso = computed(() => props.attiva || props.schede[0]?.id)

/** La scheda col suo id, senza selettori costruiti a mano (CSS.escape non c'è dappertutto). */
function schedaCon(id: string): HTMLElement | undefined {
    return Array.from(striscia.value?.querySelectorAll<HTMLElement>('[data-scheda]') ?? []).find((el) => el.dataset.scheda === id)
}

function movimento(): ScrollBehavior {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
}

/** La freccia sfoglia soltanto. Cambiare pagina non cambia fornitore o modello. */
function vaiA(indice: number, anima = true): void {
    const barra = striscia.value
    if (!barra) return
    pagina.value = indice
    barra.scrollTo({ left: barra.clientWidth * indice, behavior: anima ? movimento() : 'instant' })
}

function aggiornaPagina(): void {
    const barra = striscia.value
    if (!barra?.clientWidth) return
    pagina.value = Math.max(0, Math.min(pagine.value.length - 1, Math.round(barra.scrollLeft / barra.clientWidth)))
}

function evidenzia(anima: boolean): void {
    const el = schedaCon(props.attiva)
    if (!el) {
        segno.value.pronto = false
        return
    }
    segno.value = { x: el.offsetLeft, w: el.offsetWidth, pronto: el.offsetWidth > 0 }
    if (pagine.value.length === 1) {
        // D4: anche prima della misura iniziale, spostare il minimo indispensabile.
        el.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: movimento() })
        return
    }
    const indice = pagine.value.findIndex(gruppo => gruppo.some(s => s.id === props.attiva))
    // Dopo una rotazione il numero di pagina può restare uguale ma il bordo si è spostato.
    const barra = striscia.value
    if (barra && indice >= 0 && Math.abs(barra.scrollLeft - barra.clientWidth * indice) > 1) vaiA(indice, anima)
}

/** Il campione ha le stesse misure delle pillole, senza icone duplicate o controlli nascosti.
 * Se entrano tutte, restituiamo alle pillole anche lo spazio occupato dalla freccia. */
function misura(): void {
    const barra = striscia.value
    const misuraNomi = campione.value
    if (!barra || !misuraNomi) return
    const spazio = barra.clientWidth
    const gap = parseFloat(getComputedStyle(misuraNomi).columnGap) || 0
    const larghezze = Array.from(misuraNomi.children, el => (el as HTMLElement).offsetWidth)
    const totale = larghezze.reduce((somma, w) => somma + w, 0) + gap * Math.max(0, larghezze.length - 1)
    const gruppi: TalosSchedaFornitore[][] = [[]]
    if (spazio && totale > (barra.parentElement?.clientWidth || spazio)) {
        let utilizzato = 0
        props.schede.forEach((scheda, i) => {
            const w = larghezze[i] ?? 0
            if (utilizzato && utilizzato + gap + w > spazio) {
                gruppi.push([])
                utilizzato = 0
            }
            gruppi[gruppi.length - 1]!.push(scheda)
            utilizzato += (utilizzato ? gap : 0) + w
        })
        pagine.value = gruppi
    } else {
        pagine.value = [props.schede]
    }
    pagina.value = Math.min(pagina.value, pagine.value.length - 1)
    void nextTick(() => evidenzia(false))
}

let osservatore: ResizeObserver | undefined
onMounted(() => {
    misura()
    if (typeof ResizeObserver === 'undefined' || !striscia.value || !campione.value) return
    osservatore = new ResizeObserver(misura)
    osservatore.observe(striscia.value)
    osservatore.observe(campione.value)
})
onBeforeUnmount(() => osservatore?.disconnect())
watch(() => props.schede, misura, { flush: 'post', deep: true })
watch(() => props.attiva, () => evidenzia(true), { flush: 'post' })

function sposta(e: KeyboardEvent, id: string): void {
    const i = props.schede.findIndex(s => s.id === id)
    const ultimo = props.schede.length - 1
    const dove = e.key === 'ArrowRight' ? Math.min(ultimo, i + 1)
        : e.key === 'ArrowLeft' ? Math.max(0, i - 1)
            : e.key === 'Home' ? 0
                : e.key === 'End' ? ultimo
                    : -1
    if (dove < 0 || i < 0) return
    e.preventDefault()
    if (dove === i) return
    const scelta = props.schede[dove]!.id
    emit('scegli', scelta)
    void nextTick(() => schedaCon(scelta)?.focus({ preventScroll: true }))
}
</script>

<template>
    <div class="talos-provider-pager">
        <div ref="campione" class="talos-provider-tabs__campione" aria-hidden="true">
            <span v-for="scheda in schede" :key="scheda.id" class="talos-provider-tabs__scheda">
                <i class="talos-provider-tabs__icona" />
                <span>{{ scheda.nome }}</span>
                <span class="talos-provider-tabs__quanti">{{ scheda.quanti }}</span>
            </span>
        </div>
        <div
            ref="striscia"
            class="talos-provider-tabs"
            :class="{ 'is-paginata': pagine.length > 1 }"
            role="tablist"
            :aria-label="etichetta"
            data-testid="talos-provider-tabs"
            @scroll.passive="aggiornaPagina"
        >
            <span
                class="talos-provider-tabs__segno"
                :class="{ 'is-pronto': segno.pronto }"
                :style="{ transform: `translateX(${segno.x}px)`, width: `${segno.w}px` }"
                aria-hidden="true"
            />
            <div v-for="(gruppo, paginaId) in pagine" :key="paginaId" class="talos-provider-tabs__pagina" role="presentation">
                <button
                    v-for="scheda in gruppo"
                    :key="scheda.id"
                    type="button"
                    role="tab"
                    class="talos-pressable talos-provider-tabs__scheda"
                    :class="{ 'is-attiva': scheda.id === attiva }"
                    :aria-selected="scheda.id === attiva"
                    :tabindex="scheda.id === ingresso ? 0 : -1"
                    :data-scheda="scheda.id"
                    :id="talosIdScheda(scheda.id)"
                    :aria-controls="pannello"
                    @click="emit('scegli', scheda.id)"
                    @keydown="sposta($event, scheda.id)"
                >
                    <WandSparkles v-if="scheda.id === '__rotte'" class="talos-provider-tabs__bacchetta" aria-hidden="true" />
                    <TalosMobileProviderIcon v-else :provider="scheda.id" class="talos-provider-tabs__icona" aria-hidden="true" />
                    <span class="talos-provider-tabs__nome">{{ scheda.nome }}</span>
                    <span class="talos-provider-tabs__quanti">{{ scheda.quanti }}</span>
                    <span
                        v-if="scheda.id === delModello && scheda.id !== attiva"
                        data-testid="talos-provider-tab-chosen"
                        class="talos-provider-tabs__scelto"
                        role="img"
                        :aria-label="etichettaModelloQui"
                    />
                </button>
            </div>
        </div>
        <button
            v-if="pagine.length > 1"
            type="button"
            class="talos-pressable talos-provider-tabs__avanti"
            data-testid="talos-provider-page"
            :aria-label="ultima ? $t('navigation.backToNamed', { name: schede[0]?.nome ?? etichetta }) : $t('models.moreProvidersTitle')"
            @click="vaiA(ultima ? 0 : pagina + 1)"
        >
            <ChevronFirst v-if="ultima" :size="19" aria-hidden="true" />
            <ChevronRight v-else :size="19" aria-hidden="true" />
        </button>
    </div>
</template>

<style scoped>
.talos-provider-pager {
    --inchiostro: var(--talos-picker-ink, var(--talos-ring, var(--talos-text)));
    position: relative; display: flex; flex: none; align-items: center; gap: 0.25rem;
    min-width: 0; overflow: clip; container-type: inline-size;
}
.talos-provider-tabs {
    position: relative; display: flex; flex: 1; min-width: 0;
    overflow: auto hidden; overscroll-behavior-x: contain; scrollbar-width: none; touch-action: pan-x;
    scroll-padding-inline: 2rem;
}
.talos-provider-tabs.is-paginata { scroll-snap-type: x mandatory; scroll-padding-inline: 0; }
.talos-provider-tabs::-webkit-scrollbar { display: none; }
.talos-provider-tabs__pagina, .talos-provider-tabs__campione { display: flex; gap: 0.375rem; }
.talos-provider-tabs__pagina { flex: 0 0 100%; min-width: 0; scroll-snap-align: start; }
.talos-provider-tabs__campione {
    position: absolute; visibility: hidden; width: max-content; height: 0; overflow: hidden; pointer-events: none;
}
.talos-provider-tabs__scheda {
    position: relative; display: inline-flex; flex: 1 0 auto; align-items: center; justify-content: center;
    min-width: 0; max-width: 100%; min-height: var(--talos-touch-target);
    gap: 0.375rem; padding: 0.1875rem 0.6875rem 0.1875rem 0.5rem;
    font-size: var(--text-sm); font-weight: 550; line-height: 1.15; letter-spacing: -0.02em;
    border-radius: 1.5rem; border: 1px solid var(--talos-border); color: var(--talos-muted);
}
.talos-provider-tabs__campione .talos-provider-tabs__scheda { flex: none; max-width: none; }
.talos-provider-tabs__nome { min-width: 0; overflow-wrap: anywhere; }
.talos-provider-tabs__scheda.is-attiva { color: var(--talos-text); border-color: transparent; }
.talos-provider-tabs__scheda:focus-visible, .talos-provider-tabs__avanti:focus-visible {
    outline: 2px solid var(--inchiostro); outline-offset: -3px;
}
.talos-provider-tabs__icona, .talos-provider-tabs__bacchetta {
    width: 1.5rem; height: 1.5rem; flex: none; color: var(--inchiostro);
}
.talos-provider-tabs__scheda .talos-provider-tabs__icona {
    background: white; border: 1px solid rgb(0 0 0 / 7%); border-radius: 50%; color: #353736;
}
.talos-provider-tabs__icona :deep(img) { width: 1.125rem; height: 1.125rem; padding: 0; object-fit: contain; }
.talos-provider-tabs__quanti { flex: none; font-size: var(--text-xs); font-weight: 500; letter-spacing: 0; font-variant-numeric: tabular-nums; }
.is-attiva .talos-provider-tabs__quanti { color: var(--inchiostro); font-weight: 650; }
.talos-provider-tabs__scelto {
    position: absolute; top: 0.25rem; right: 0.375rem; width: 0.375rem; height: 0.375rem; border-radius: 50%;
    background: var(--inchiostro);
}
.talos-provider-tabs__segno {
    position: absolute; inset: 0 auto 0 0; border-radius: 1.5rem; opacity: 0; pointer-events: none;
    background: color-mix(in srgb, var(--talos-accent) 11%, var(--talos-window-bg, var(--talos-panel)));
    border: 1px solid var(--talos-picker-line, var(--talos-ring));
    transition: transform 220ms cubic-bezier(.2,.8,.2,1), width 200ms ease, opacity 140ms ease;
}
.talos-provider-tabs__segno.is-pronto { opacity: 1; }
.talos-provider-tabs__avanti {
    position: relative; flex: none; display: grid; place-items: center; color: var(--talos-text);
    width: var(--talos-touch-target); height: var(--talos-touch-target); border-radius: 50%;
}
.talos-provider-tabs__avanti::before {
    content: ''; position: absolute; inset: 0.375rem; border-radius: inherit;
    background: color-mix(in srgb, var(--talos-text) 6%, transparent);
}
@container (max-width: 21rem) {
    .talos-provider-tabs__scheda { gap: 0.3125rem; padding-inline: 0.4375rem; font-size: var(--text-xsm); }
    .talos-provider-tabs__quanti { font-size: var(--text-2xs); }
}
@media (prefers-reduced-motion: reduce) { .talos-provider-tabs__segno { transition: none; } }
</style>
