<script setup lang="ts">
import { useTalosSheetTitle } from '@/lib/sheetTitle'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { navigateRadioGroup } from '@/components/talos/ui/navigateRadioGroup'
import '@/components/talos/memory/memoryViews.css'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { LayoutGrid, List, Plus, Search, SlidersHorizontal, X } from '@lucide/vue'
import TalosMobileMemoryCard from '@/components/talos/memory/TalosMobileMemoryCard.vue'
import TalosMobileMemoryRow from '@/components/talos/memory/TalosMobileMemoryRow.vue'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import TalosMobileStationOptionsSheet from '@/components/talos/ui/TalosMobileStationOptionsSheet.vue'
import { useChatController } from '@/stores/chatController'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import { talosNotify } from '@/stores/notificationCentre'
import {
    TALOS_MEMORY_KINDS,
    talosMemoryDate,
    talosMemoryKindLabelKey,
    talosMemoryStateOf,
    talosMemoryIsActive,
    type TalosMemoryKindId,
} from '@/components/talos/memory/memoryShape'
import { exportTalosMemoryText } from '@/components/talos/memory/memoryExport'
import type { TalosMemoryActionId } from '@/components/talos/memory/memoryActions'
import { talosSfasamento } from '@/composables/useTalosCalmMotion'
import { useTalosSlidingIndicator } from '@/composables/useTalosSlidingIndicator'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import type { TalosLocalMemory } from '@/repositories/chatRepository'

const controller = useChatController()
const { t, tTesto, locale } = useTalosI18n()
const router = useRouter()
const { isTablet } = useTalosTabletLayout()

/**
 * ⛔ Lista o schede, e la scelta NON si ricorda ancora.
 *
 * Sulle Note passa dalle preferenze (`settings.shell.notes_view`), perché il
 * precedente è documentato: la Libreria «non sopravviveva a una riapertura», e
 * nessuno se ne accorgeva perché riaprire e ritrovare il predefinito sembra
 * normale.
 *
 * Qui resta un `ref` perché servirebbe una chiave nuova in `settings.shell`, e
 * questo giro di lavoro non ha il permesso di toccare quel file — un'altra
 * sessione ci lavora in parallelo. 🔜 **Debito dichiarato**: `memories_view`
 * accanto a `notes_view` e `library_view`, e queste sei righe diventano il
 * `computed` delle Note, identico.
 */
const viewMode = ref<'grid' | 'list'>('list')

const entries = ref<TalosLocalMemory[]>([])
const error = ref<string | null>(null)
const query = ref('')
const search = ref<HTMLInputElement | null>(null)

/** I quattro tipi, più «tutte» e più lo stato che non è un tipo (U-18). */
type TalosMemoryFilter = 'all' | TalosMemoryKindId | 'review'
type TalosMemorySort = 'recent' | 'title' | 'kind'

/**
 * ⛔ Filtro e ordinamento vivono nella pagina, non nelle preferenze.
 *
 * Sono un modo di CERCARE, e una ricerca lasciata accesa da ieri è il difetto
 * peggiore: si riapre la stazione e metà delle memorie non c'è, senza che
 * niente dica perché. Il mockup li conserva perché è una demo che vive in un
 * browser solo.
 */
const filter = ref<TalosMemoryFilter>('all')
const sort = ref<TalosMemorySort>('recent')

function matchesFilter(memory: TalosLocalMemory, value: TalosMemoryFilter): boolean {
    if (value === 'all') return true
    // Una voce rifiutata resta da rivedere anche se è attiva per le chat.
    // Una preferenza in quarantena compare anche nel filtro per tipo.
    if (value === 'review') return talosMemoryStateOf(memory) === 'review'
    return memory.kind === value
}

/**
 * I conteggi guardano TUTTE le memorie, non quelle già ristrette dalla ricerca.
 *
 * È la stessa scelta del mockup, e la ragione è che i numeri servono a decidere
 * se vale la pena cambiare filtro: un «Procedura 0» calcolato dentro una
 * ricerca in corso direbbe che non ce ne sono, mentre ce ne sono — solo, non
 * per quella parola.
 */
const filters = computed(() => ([
    { id: 'all' as const, label: t('memory.filterAll') },
    ...TALOS_MEMORY_KINDS.map((kind) => ({ id: kind, label: t(talosMemoryKindLabelKey(kind)) })),
    { id: 'review' as const, label: t('memory.filterReview') },
].map((choice) => ({
    ...choice,
    count: entries.value.filter((memory) => matchesFilter(memory, choice.id)).length,
}))))

/**
 * Filtra su cio' che una persona ricorda — le parole che ha scritto lei — non
 * su un identificativo.
 */
const shown = computed(() => {
    const needle = query.value.trim().toLocaleLowerCase()
    const kept = entries.value.filter((memory) => (
        matchesFilter(memory, filter.value)
        && (needle.length === 0
            || (memory.title ?? '').toLocaleLowerCase().includes(needle)
            || (memory.content ?? '').toLocaleLowerCase().includes(needle))
    ))
    if (sort.value === 'title') {
        return [...kept].sort((left, right) => left.title.localeCompare(right.title, locale.value))
    }
    if (sort.value === 'kind') {
        // Dentro lo stesso tipo decide il titolo, non l'ordine di arrivo:
        // «raggruppate per tipo» senza un secondo criterio è un elenco che
        // cambia ordine da solo a ogni salvataggio.
        return [...kept].sort((left, right) => (
            String(left.kind).localeCompare(String(right.kind))
            || left.title.localeCompare(right.title, locale.value)
        ))
    }
    // `recent` è già l'ordine in cui il deposito le ha restituite
    // (`ORDER BY updated_at DESC`), quindi non si tocca.
    return kept
})

/**
 * ⛔ LO STATO VUOTO LAMPEGGIA, e direbbe una cosa falsa.
 *
 * Il difetto è documentato sulle Note (visto sul Pad il 12/09/2026): entrando
 * con tre righe salvate, il primo fotogramma mostrava «0», lo stato vuoto e il
 * pulsante per crearne una — e solo dopo arrivavano le righe.
 *
 * La causa non è il movimento, è una premessa sbagliata: `entries` parte da un
 * array vuoto, e `shown.length === 0` veniva letto come «non ce n'è nessuna».
 * Ma prima che `controller.memories.list()` abbia risposto la verità è **«non
 * lo so ancora»**, e sono tre stati, non due.
 *
 * ⇒ Finché la risposta non c'è, non si mostra né lo stato vuoto né il
 * conteggio. Dopo, i due stati vuoti di sempre — «non ce n'è» e «il filtro le
 * nasconde», che restano due frasi diverse.
 */
const caricato = ref(false)
const readFailed = ref(false)

const countLabel = computed(() => t('memory.count', { count: shown.value.length }))
/** Il filtro è l'unica assenza che si può annullare: la ricerca conta come filtro. */
const filtering = computed(() => query.value.trim().length > 0 || filter.value !== 'all')

function updatedAt(memory: TalosLocalMemory): string {
    return talosMemoryDate(memory.updated_at, locale.value)
}

function describeError(cause: unknown): string {
    return cause instanceof Error && cause.message ? cause.message : String(cause)
}

async function refresh(): Promise<void> {
    try {
        entries.value = await controller.memories.list()
        readFailed.value = false
        error.value = null
    } catch (cause) {
        readFailed.value = true
        error.value = describeError(cause)
    } finally {
        caricato.value = true
    }
}

onMounted(refresh)

/** Voce → pagina → dettaglio, sempre nello stesso verso. */
function open(memory: TalosLocalMemory): void {
    void router.push({ name: 'memory-item', params: { id: memory.id } })
}

/** La creazione è una PAGINA, non un modulo qui: vedi la nota nel modello. */
function startNew(): void {
    void router.push({ name: 'memory-new' })
}

function clearFilters(): void {
    query.value = ''
    filter.value = 'all'
}

async function toggleStatus(memory: TalosLocalMemory): Promise<void> {
    try {
        const attiva = talosMemoryIsActive(memory)
        await controller.memories.setStatus(memory.id, attiva ? 'disabled' : 'active')
        await refresh()
    } catch (cause) {
        error.value = describeError(cause)
    }
}

async function exportMemory(memory: TalosLocalMemory): Promise<void> {
    try {
        const outcome = await exportTalosMemoryText(memory, t('memory.exportText'))
        // Condiviso o annullato, la persona ha appena visto il foglio di
        // Android: dirle una seconda volta cos'è successo sarebbe rumore. Il
        // ripiego invece va detto, perché è successo qualcosa di DIVERSO da
        // quello che il pulsante prometteva.
        if (outcome !== 'copied') return
        talosNotify({
            key: `memory:exported:${memory.id}`,
            channel: 'jobs',
            weight: 'notable',
            // N0, D-N0-8: il gesto è della persona ⇒ toast sì, campanella e tendina no
            origin: 'person',
            title: t('memory.exportCopied'),
            body: memory.title,
            at: Date.now(),
        })
    } catch {
        error.value = t('memory.exportFailed')
    }
}

const pendingDelete = ref<TalosLocalMemory | null>(null)
const deleting = ref(false)
const deleteError = ref<string | null>(null)

async function confirmDelete(): Promise<void> {
    const target = pendingDelete.value
    if (!target || deleting.value) return
    deleting.value = true
    deleteError.value = null
    try {
        await controller.memories.remove(target.id)
        pendingDelete.value = null
        await refresh()
    } catch (cause) {
        deleteError.value = describeError(cause)
    } finally {
        deleting.value = false
    }
}

/**
 * Una sola porta per tutte le azioni di una memoria, da qualunque densità arrivi.
 *
 * Scheda e riga emettono lo stesso identificativo: se ognuna sapesse cosa fare
 * da sé, prima o poi «Elimina» chiederebbe conferma da una parte e non
 * dall'altra.
 */
function runAction(memory: TalosLocalMemory, action: TalosMemoryActionId): void {
    switch (action) {
        case 'open': open(memory); break
        case 'edit': void router.push({ name: 'memory-edit', params: { id: memory.id } }); break
        case 'toggle': void toggleStatus(memory); break
        case 'export': void exportMemory(memory); break
        // ⛔ Mai senza conferma da un elenco: qui la memoria è un titolo e due
        // righe, e decidere di cancellarla è decidere su un testo che non si è
        // riletto. Nella pagina della memoria, dove c'è tutta, la conferma è in
        // linea; qui deve fermare.
        case 'delete': deleteError.value = null; pendingDelete.value = memory; break
    }
}

/* ═══ U-14 — il movimento del mockup, in questa stazione ═══════════════════
 *
 * Quattro cose, e nessuna è decorativa: ognuna risponde a una domanda che
 * senza movimento resta senza risposta.
 *
 *   1. il filo sotto la scelta attiva SCIVOLA  -> da dove sono arrivato
 *   2. le schede si riordinano invece di saltare (FLIP) -> dov'è finita quella
 *      che stavo guardando quando ho cambiato vista
 *   3. una memoria nuova ENTRA                 -> quale è comparsa adesso
 *   4. l'onda parte dal dito                   -> ti ho sentito
 *
 * Tutte e quattro passano dai token del motore e dalle sue categorie: nessuna
 * durata è scritta qui dentro. Inventario e numeri misurati in
 * `.claude/MOTION-MOCKUP-2026-09-11.md`.
 */

/**
 * I due gruppi con un filo sotto la voce attiva.
 *
 * Nel mockup entrambi sono nell'elenco dei gruppi con indicatore
 * (`.p-view-switch` e `.p-filter-strip`, `app.js:1901`), e questo conta: sono
 * due strisce vicine, e se una scivolasse e l'altra no si leggerebbero come
 * due grammatiche diverse nella stessa schermata.
 */
const gruppoVista = ref<HTMLElement | null>(null)
const gruppoFiltri = ref<HTMLElement | null>(null)
useTalosSlidingIndicator(gruppoVista, viewMode)
useTalosSlidingIndicator(gruppoFiltri, filter)

/** L'onda al tocco, condivisa da filtri e selettore di vista. */
const onda = useTalosTouchWave()

/**
 * L'entrata di una memoria, come attributi da applicare alla riga o alla scheda.
 *
 * Torna un oggetto vuoto oltre il tetto: senza l'attributo d'intento
 * l'elemento non ha nessuna animazione addosso, che è esattamente ciò che
 * serve dalla diciassettesima riga in poi.
 *
 * ⛔ Il ritardo è un `calc()` sul token del motore, non un numero: quando
 * l'utente spegne «Movimento interfaccia» il token va a `0ms` e il `calc()` si
 * annulla da sé.
 */
function entrata(indice: number): Record<string, unknown> {
    const stile = talosSfasamento(indice)
    if (!stile) return {}
    return { 'data-talos-motion-intent': 'message-insert', style: stile }
}
// Owner 2026-09-14: scorrendo, il titolo si ripiega nella barra del foglio.
/**
 * Fase 6 (owner 14/09/2026): l'ordinamento in un foglio dal basso
 * (`TalosMobileStationOptionsSheet`), come nella Libreria. Il `<select>` nativo
 * lo disegnava Android, fuori dalla palette.
 */
const optionsOpen = ref(false)
const sortOptions = computed<Array<{ value: TalosMemorySort; label: string }>>(() => [
    { value: 'recent', label: t('memory.sortRecent') },
    { value: 'title', label: t('memory.sortTitle') },
    { value: 'kind', label: t('memory.sortKind') },
])
useTalosSheetTitle(() => t('navigation.memory'))

</script>

<template>
    <div class="memory-station" data-testid="talos-memory-screen">
        <div class="memory-brand" aria-hidden="true">
            <span class="talos-short-logo"><span class="talos-short-logo-mark" /></span>
            TALOS
        </div>
        <TalosMobilePageHeader :title="t('navigation.memory')">
            <template #action>
                <Button
                    v-if="!isTablet"
                    type="button"
                    data-testid="talos-memory-new"
                    :aria-label="t('memory.newMemory')"
                    class="memory-create talos-pressable talos-wave-host"
                    @click="startNew"
                    @pointerdown="onda.onPointerDown"
                >
                    <Plus aria-hidden="true" />
                </Button>
            </template>
        </TalosMobilePageHeader>

        <div class="memory-tools">
            <div class="memory-search">
                <Search class="size-4 shrink-0" aria-hidden="true" />
                <input
                    ref="search"
                    v-model="query"
                    type="search"
                    inputmode="search"
                    data-testid="talos-memory-search"
                    :placeholder="t('common.search')"
                    :aria-label="t('memory.searchPlaceholder')"
                >
                <button
                    v-if="query"
                    type="button"
                    :aria-label="t('memory.clearSearch')"
                    data-testid="talos-memory-clear-search"
                    @click="query = ''; search?.focus()"
                >
                    <X class="size-4" aria-hidden="true" />
                </button>
            </div>

            <div
                ref="gruppoVista"
                role="radiogroup"
                :aria-label="t('memory.viewLabel')"
                class="memory-density"
                @keydown="navigateRadioGroup"
            >
                <button
                    v-for="mode in ([['list', t('memory.viewList'), List], ['grid', t('memory.viewGrid'), LayoutGrid]] as const)"
                    :key="mode[0]"
                    type="button"
                    role="radio"
                    :aria-checked="viewMode === mode[0]"
                    :aria-label="mode[1]"
                    :tabindex="viewMode === mode[0] ? 0 : -1"
                    :data-testid="`talos-memory-view-${mode[0]}`"
                    class="talos-pressable talos-wave-host"
                    @click="viewMode = mode[0]"
                    @pointerdown="onda.onPointerDown"
                >
                    <component :is="mode[2]" class="size-5" aria-hidden="true" />
                    <span v-if="viewMode === mode[0]" class="memory-selection talos-calm-indicator" data-talos-indicator aria-hidden="true" />
                </button>
            </div>
            <Button
                type="button"
                variant="ghost"
                data-testid="talos-memory-options"
                :aria-label="t('memory.options')"
                aria-haspopup="dialog"
                :aria-expanded="optionsOpen"
                class="memory-options"
                :class="{ 'memory-sorted': sort !== 'recent' }"
                @click="optionsOpen = true"
            >
                <SlidersHorizontal aria-hidden="true" />
            </Button>
            <Button
                v-if="isTablet"
                type="button"
                data-testid="talos-memory-new"
                :aria-label="t('memory.newMemory')"
                class="memory-create talos-pressable talos-wave-host"
                @click="startNew"
                @pointerdown="onda.onPointerDown"
            >
                <Plus aria-hidden="true" />
                <span>{{ t('memory.newMemory') }}</span>
            </Button>
        </div>
        <div
            ref="gruppoFiltri"
            role="radiogroup"
            :aria-label="t('memory.filterLabel')"
            data-testid="talos-memory-filters"
            class="memory-filters"
            @keydown="navigateRadioGroup"
        >
            <button
                v-for="choice in filters"
                :key="choice.id"
                type="button"
                role="radio"
                :aria-checked="filter === choice.id"
                :tabindex="filter === choice.id ? 0 : -1"
                :data-testid="`talos-memory-filter-${choice.id}`"
                class="talos-pressable talos-wave-host"
                @click="filter = choice.id"
                @pointerdown="onda.onPointerDown"
            >
                <span>{{ choice.label }}</span>
                <small v-if="caricato && !readFailed">{{ choice.count }}</small>
                <span v-if="filter === choice.id" class="memory-underline talos-calm-indicator" data-talos-indicator aria-hidden="true" />
            </button>
        </div>
        <div class="memory-counts">
            <span role="status" aria-live="polite" data-testid="talos-memory-count">{{ caricato && !readFailed ? countLabel : '' }}</span>
            <span v-if="shown.length">{{ sortOptions.find(option => option.value === sort)?.label }}</span>
        </div>

        <TalosMobileStationOptionsSheet
            v-if="optionsOpen"
            :title="t('memory.options')"
            test-id-prefix="talos-memory"
            :sort-label="t('memory.sortLabel')"
            :sort-options="sortOptions"
            :sort="sort"
            @update:sort="(value: string) => sort = value as TalosMemorySort"
            @close="optionsOpen = false"
        />

        <p v-if="error" role="alert" data-testid="talos-memory-error" class="memory-error">
            {{ error }}
        </p>

        <p v-if="!caricato" role="status" class="memory-loading">{{ t('common.loading') }}</p>

        <!-- Due assenze diverse, due frasi diverse: «non ce ne sono» e «il
             filtro le nasconde» sono due stati differenti, e solo il secondo si
             può annullare. -->
        <div
            v-else-if="!readFailed && shown.length === 0"
            :data-testid="filtering ? 'talos-memory-no-matches' : 'talos-memory-empty'"
            role="status"
            class="flex flex-1 flex-col items-center justify-center gap-[var(--talos-space-inline)] py-[calc(var(--talos-space-page)*2)] text-center"
        >
            <!-- Il disegno del mockup per la Memoria (`pEmptyArt`,
                 `app.js:160`): un libro chiuso con una spunta accanto. U-14: SI
                 TRACCIA, una volta sola — uno spazio bianco fermo si legge come
                 un guasto, un tratto che si disegna dice «qui non c'è ancora
                 niente». -->
            <Search v-if="filtering" aria-hidden="true" class="size-9 text-[var(--talos-muted)]" />
            <svg
                v-else
                class="talos-calm-line-art mb-[var(--talos-space-section)] h-[132px] w-[140px] text-[var(--talos-border-strong)]"
                viewBox="0 0 150 140"
                aria-hidden="true"
            >
                <g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                    <path data-talos-draw d="M37 39h76v69H37Z" />
                    <path data-talos-draw d="M45 31h60M53 23h44" />
                    <path data-talos-draw class="stroke-[var(--talos-accent-border)]" d="M58 63h34M58 76h25" />
                    <circle data-talos-draw cx="104" cy="105" r="17" />
                    <path data-talos-draw class="stroke-[var(--talos-accent-border)]" d="m97 104 5 5 9-10" />
                </g>
            </svg>
            <h2 class="max-w-[27ch] text-xl font-medium leading-[1.5] tracking-[-0.02em] text-[var(--talos-text)]">
                {{ filtering ? t('memory.noMatches') : t('memory.empty') }}
            </h2>
            <p class="max-w-[38ch] text-sm leading-[1.7] text-[var(--talos-muted)]">
                {{ filtering ? t('memory.noMatchesBody') : t('memory.emptyBody') }}
            </p>
            <!-- Uno stato vuoto è un invito ad agire: la via d'uscita è quella
                 che RIPARA la situazione in cui si è — togliere il filtro se è
                 il filtro a nascondere, scrivere la prima memoria se non ce ne
                 sono. -->
            <Button
                type="button"
                :data-testid="filtering ? 'talos-memory-clear-filters' : 'talos-memory-empty-new'"
                class="memory-create talos-pressable mt-4"
                @click="filtering ? clearFilters() : startNew()"
            >
                {{ filtering ? t('memory.clearFilters') : t('memory.newMemory') }}
            </Button>
        </div>

        <!-- A schede: le colonne le decide la LARGHEZZA MINIMA LEGGIBILE, non
             un numero (owner 2026-08-06, dopo due correzioni sul tablet).
             U-14 — LE SCHEDE SI RIORDINANO, NON SALTANO: in Vue il FLIP è il
             mestiere della classe `move` di `<TransitionGroup>` (documentazione
             letta il 12/09/2026, https://vuejs.org/guide/built-ins/transition-group
             — si dichiara la transizione, la geometria la calcola lui, e chi
             ESCE va fuori dal flusso o i conti di chi resta sbagliano). -->
        <TransitionGroup
            v-else-if="shown.length && viewMode === 'grid'"
            tag="div"
            role="list"
            data-testid="talos-memory-grid"
            class="memory-grid"
            move-class="talos-calm-move"
            leave-active-class="talos-calm-leave-active"
            leave-to-class="talos-calm-leave-to"
        >
            <TalosMobileMemoryCard
                v-for="(memory, indice) in shown"
                :key="memory.id"
                v-bind="entrata(indice)"
                :memory="memory"
                @open="open(memory)"
                @action="(id) => runAction(memory, id)"
            />
        </TransitionGroup>

        <TransitionGroup
            v-else-if="shown.length"
            tag="div"
            role="list"
            data-testid="talos-memory-list"
            class="memory-list"
            move-class="talos-calm-move"
            leave-active-class="talos-calm-leave-active"
            leave-to-class="talos-calm-leave-to"
        >
            <TalosMobileMemoryRow
                v-for="(memory, indice) in shown"
                :key="memory.id"
                v-bind="entrata(indice)"
                :memory="memory"
                :updated-label="updatedAt(memory)"
                @open="open(memory)"
                @action="(id) => runAction(memory, id)"
            />
        </TransitionGroup>

        <!-- R1-1: la `Dialog` di reka non si disegnava sulla WebView dell'owner
             (prove F5.2) — «Elimina» sembrava un tocco a vuoto. Questa è la
             superficie provata sul dispositivo. -->
        <TalosMobileConfirmDialog
            v-if="pendingDelete"
            :title="t('memory.deleteTitle')"
            :description="tTesto('memory.deleteDescription', { title: pendingDelete.title })"
            @close="deleting ? undefined : pendingDelete = null"
        >
            <p v-if="deleteError" role="alert" class="memory-error">{{ deleteError }}</p>
            <template #footer>
                <Button type="button" variant="outline" :disabled="deleting" class="h-auto min-h-12 whitespace-normal" @click="pendingDelete = null">
                    {{ t('common.cancel') }}
                </Button>
                <Button
                    type="button"
                    data-testid="talos-memory-delete-confirm"
                    :disabled="deleting"
                    class="h-auto min-h-12 whitespace-normal border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] text-[var(--talos-danger)]"
                    @click="confirmDelete"
                >
                    {{ t('common.delete') }}
                </Button>
            </template>
        </TalosMobileConfirmDialog>
    </div>
</template>
