<script setup lang="ts">
import { navigateRadioGroup } from '@/components/talos/ui/navigateRadioGroup'
import '@/components/talos/notes/notePresentation.css'
import { useTalosSheetTitle } from '@/lib/sheetTitle'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { LayoutGrid, List, Plus, Search, SlidersHorizontal } from '@lucide/vue'
import TalosMobileNoteTile from '@/components/talos/notes/TalosMobileNoteTile.vue'
import TalosMobileNoteRow from '@/components/talos/notes/TalosMobileNoteRow.vue'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import TalosMobileStationOptionsSheet from '@/components/talos/ui/TalosMobileStationOptionsSheet.vue'
import { useSettingsStore } from '@/stores/settings'
import { useChatController } from '@/stores/chatController'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import { talosNotify } from '@/stores/notificationCentre'
import { talosNoteChecklist, talosNoteDate, talosToggleNoteCheck } from '@/components/talos/notes/noteShape'
import { exportTalosNoteText } from '@/components/talos/notes/noteExport'
import type { TalosNoteActionId } from '@/components/talos/notes/noteActions'
import { talosSfasamento } from '@/composables/useTalosCalmMotion'
import { useTalosSlidingIndicator } from '@/composables/useTalosSlidingIndicator'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import type { TalosLocalNote } from '@/repositories/chatRepository'

const controller = useChatController()
const { t, tTesto, locale } = useTalosI18n()
const settings = useSettingsStore()
const router = useRouter()
const { isTablet } = useTalosTabletLayout()

/**
 * Lista o schede, e la scelta si RICORDA.
 *
 * Owner 2026-08-05: le note vanno viste «sia in lista che in card». Passa dalla
 * stessa preferenza della Libreria, con lo stesso nome e lo stesso predefinito,
 * perche' due idee di «vista» che si comportano quasi uguale sono il modo in cui
 * due schermate della stessa app iniziano a sembrare due app.
 *
 * Ricordata e non tenuta in un `ref`: il precedente e' documentato nel registro
 * delle viste — la Libreria «non sopravviveva a una riapertura», e nessuno se ne
 * accorgeva perche' riaprire e ritrovare il predefinito sembra normale.
 */
const viewMode = computed({
    get: () => settings.state.shell.notes_view,
    set: (value: 'grid' | 'list') => { void settings.setShell({ notes_view: value }) },
})

const entries = ref<TalosLocalNote[]>([])
const error = ref<string | null>(null)
const query = ref('')

type TalosNotesFilter = 'all' | 'pinned' | 'checklist'
type TalosNotesSort = 'recent' | 'title'

/**
 * ⛔ Filtro e ordinamento vivono nella pagina, non nelle preferenze.
 *
 * La densità si ricorda perché è un modo di vedere; questi due sono un modo di
 * CERCARE, e una ricerca lasciata accesa da ieri è il difetto opposto — si
 * riapre la stazione e metà delle note non c'è, senza che niente dica perché.
 * Il mockup li conserva perché è una demo che vive in un browser solo.
 *
 * 🔜 Debito dichiarato: se l'owner li vuole persistenti servono due chiavi in
 * `settings.shell`, che questo giro di lavoro non poteva toccare.
 */
const filter = ref<TalosNotesFilter>('all')
const sort = ref<TalosNotesSort>('recent')

function matchesFilter(note: TalosLocalNote, value: TalosNotesFilter): boolean {
    if (value === 'all') return true
    if (value === 'pinned') return note.pinned
    return talosNoteChecklist(note.content).length > 0
}

/**
 * I conteggi guardano TUTTE le note, non quelle già ristrette dalla ricerca.
 *
 * È la stessa scelta del mockup, e la ragione è che i numeri servono a decidere
 * se vale la pena cambiare filtro: un «In evidenza 0» calcolato dentro una
 * ricerca in corso direbbe che non ce ne sono, mentre ce ne sono — solo, non
 * per quella parola.
 */
const filters = computed(() => ([
    { id: 'all' as const, label: t('notes.filterAll') },
    { id: 'pinned' as const, label: t('notes.filterPinned') },
    { id: 'checklist' as const, label: t('notes.filterChecklist') },
].map((choice) => ({
    ...choice,
    count: entries.value.filter((note) => matchesFilter(note, choice.id)).length,
}))))

/**
 * Filtra su cio' che una persona ricorda — le parole che ha scritto lei — non
 * su un identificativo.
 */
const shown = computed(() => {
    const needle = query.value.trim().toLocaleLowerCase()
    const kept = entries.value.filter((note) => (
        matchesFilter(note, filter.value)
        && (needle.length === 0
            || note.title.toLocaleLowerCase().includes(needle)
            || note.content.toLocaleLowerCase().includes(needle))
    ))
    // Le note in evidenza restano in cima in ENTRAMBI gli ordinamenti: il pin
    // è una decisione, e un ordinamento non revoca una decisione. Dentro i due
    // gruppi decide l'ordinamento scelto; `recent` è già l'ordine in cui il
    // deposito le ha restituite, quindi non si tocca.
    if (sort.value === 'title') {
        return [...kept].sort((left, right) => (
            Number(right.pinned) - Number(left.pinned)
            || left.title.localeCompare(right.title, locale.value)
        ))
    }
    return kept
})

/**
 * ⛔ LO STATO VUOTO LAMPEGGIAVA, e diceva una cosa falsa.
 *
 * Visto sul Pad il 12/09/2026: entrando in Note con TRE note salvate, il primo
 * fotogramma mostrava «0 appunti», «Un posto per la prossima idea» e il
 * pulsante per crearne una — e solo dopo arrivavano le note.
 *
 * La causa non e' il movimento, e' una premessa sbagliata: `entries` parte da
 * un array vuoto, e `shown.length === 0` veniva letto come «non ce n'e'
 * nessuna». Ma prima che `controller.notes.list()` abbia risposto la verita' e'
 * **«non lo so ancora»**, e sono tre stati, non due. Uno schermo che afferma
 * «non ce ne sono» mentre ce ne sono tre non e' un difetto estetico: e' una
 * risposta sbagliata a una domanda che la persona ha appena fatto.
 *
 * ⇒ Finche' la risposta non c'e', non si mostra ne' lo stato vuoto ne' il
 * conteggio. Dopo, i due stati vuoti di sempre — «non ce n'e'» e «il filtro le
 * nasconde», che restano due frasi diverse.
 *
 * ⛔ E NON si mette uno scheletro animato al suo posto: la lista locale
 * risponde in pochi millisecondi, e un'animazione di caricamento che appare e
 * sparisce in un fotogramma e' lo stesso lampo con un vestito diverso.
 */
const caricato = ref(false)

const countLabel = computed(() => shown.value.length === 1 ? t('notes.oneNote') : t('notes.count', { count: shown.value.length }))
const readFailed = ref(false)
const search = ref<HTMLInputElement | null>(null)
/** Il filtro è l'unica assenza che si può annullare: la ricerca conta come filtro. */
const filtering = computed(() => query.value.trim().length > 0 || filter.value !== 'all')

function updatedAt(note: TalosLocalNote): string {
    return talosNoteDate(note.updated_at, locale.value)
}

function describeError(cause: unknown): string {
    return cause instanceof Error && cause.message ? cause.message : String(cause)
}

async function refresh(): Promise<void> {
    try {
        entries.value = await controller.notes.list()
        error.value = null
        readFailed.value = false
    } catch (cause) {
        readFailed.value = true
        error.value = describeError(cause)
    } finally {
        // Nel `finally` e non nel ramo felice: anche una lista che FALLISCE e'
        // una risposta. Lasciando `caricato` a falso dopo un errore, la pagina
        // resterebbe muta per sempre — con l'errore scritto sopra e sotto il
        // vuoto, che e' il solo posto dove la via d'uscita e' scritta.
        caricato.value = true
    }
}

onMounted(refresh)

/** Voce → pagina → dettaglio, sempre nello stesso verso. */
function open(note: TalosLocalNote): void {
    void router.push({ name: 'note-item', params: { id: note.id } })
}

/** La creazione è una PAGINA, non un modulo qui: vedi la nota nel modello. */
function startNew(): void {
    void router.push({ name: 'note-new' })
}

function clearFilters(): void {
    query.value = ''
    filter.value = 'all'
    search.value?.focus()
}

async function togglePin(note: TalosLocalNote): Promise<void> {
    try {
        await controller.notes.update({ id: note.id, pinned: !note.pinned })
        await refresh()
    } catch (cause) {
        error.value = describeError(cause)
    }
}

const savingChecks = ref(new Set<string>())
async function toggleCheck(note: TalosLocalNote, index: number): Promise<void> {
    if (savingChecks.value.has(note.id)) return
    const content = talosToggleNoteCheck(note.content, index)
    if (content === note.content) return
    savingChecks.value.add(note.id)
    try {
        const saved = await controller.notes.update({ id: note.id, content })
        entries.value = entries.value.map((entry) => entry.id === saved.id ? saved : entry)
        error.value = null
    } catch {
        error.value = t('notes.checkSaveFailed')
    } finally {
        savingChecks.value.delete(note.id)
    }
}

async function exportNote(note: TalosLocalNote): Promise<void> {
    try {
        const outcome = await exportTalosNoteText(note, t('notes.exportText'))
        // Condiviso o annullato, la persona ha appena visto il foglio di
        // Android: dirle una seconda volta cos'è successo sarebbe rumore. Il
        // ripiego invece va detto, perché è successo qualcosa di DIVERSO da
        // quello che il pulsante prometteva.
        if (outcome !== 'copied') return
        talosNotify({
            key: `note:exported:${note.id}`,
            channel: 'jobs',
            weight: 'notable',
            // N0, D-N0-8: il gesto è della persona ⇒ toast sì, campanella e tendina no
            origin: 'person',
            title: t('notes.exportCopied'),
            body: note.title,
            at: Date.now(),
        })
    } catch {
        error.value = t('notes.exportFailed')
    }
}

const pendingDelete = ref<TalosLocalNote | null>(null)
const deleting = ref(false)
const deleteError = ref<string | null>(null)

async function confirmDelete(): Promise<void> {
    const target = pendingDelete.value
    if (!target || deleting.value) return
    deleting.value = true
    deleteError.value = null
    try {
        await controller.notes.remove(target.id)
        pendingDelete.value = null
        await refresh()
    } catch (cause) {
        deleteError.value = describeError(cause)
    } finally {
        deleting.value = false
    }
}

/**
 * Una sola porta per tutte le azioni di una nota, da qualunque densità arrivi.
 *
 * Scheda e riga emettono lo stesso identificativo: se ognuna sapesse cosa fare
 * da sé, prima o poi «Elimina» chiederebbe conferma da una parte e non
 * dall'altra.
 */
function runAction(note: TalosLocalNote, action: TalosNoteActionId): void {
    switch (action) {
        case 'open': open(note); break
        case 'edit': void router.push({ name: 'note-edit', params: { id: note.id } }); break
        case 'pin': void togglePin(note); break
        case 'export': void exportNote(note); break
        // ⛔ Mai senza conferma da un elenco: qui la nota è un titolo e due
        // righe, e decidere di cancellarla è decidere su un testo che non si è
        // riletto. Nella pagina della nota, dove c'è tutta, la conferma è in
        // linea; qui deve fermare.
        case 'delete': deleteError.value = null; pendingDelete.value = note; break
    }
}

/* ═══ U-14 — il movimento del mockup, in questa stazione ═══════════════════
 *
 * Quattro cose, e nessuna e' decorativa: ognuna risponde a una domanda che
 * senza movimento resta senza risposta.
 *
 *   1. il filo sotto la scelta attiva SCIVOLA  -> da dove sono arrivato
 *   2. le schede si riordinano invece di saltare (FLIP) -> dov'e' finita quella
 *      che stavo guardando quando ho cambiato vista
 *   3. una nota nuova ENTRA                    -> quale e' comparsa adesso
 *   4. l'onda parte dal dito                   -> ti ho sentito
 *
 * Tutte e quattro passano dai token del motore e dalle sue categorie: nessuna
 * durata e' scritta qui dentro. Inventario e numeri misurati in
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
 * L'entrata di una nota, come attributi da applicare alla riga o alla scheda.
 *
 * Torna un oggetto vuoto oltre il tetto: senza l'attributo d'intento
 * l'elemento non ha nessuna animazione addosso, che e' esattamente cio' che
 * serve dalla diciassettesima nota in poi.
 *
 * ⛔ Il ritardo e' un `calc()` sul token del motore, non un numero: quando
 * l'utente spegne «Movimento interfaccia» il token va a `0ms` e il `calc()` si
 * annulla da se'. Un numero scritto qui resterebbe li' anche a movimento
 * spento, e la lista comparirebbe a scaglioni senza animarsi — il peggiore dei
 * due mondi.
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
const sortOptions = computed<Array<{ value: TalosNotesSort; label: string }>>(() => [
    { value: 'recent', label: t('notes.sortRecent') },
    { value: 'title', label: t('notes.sortTitle') },
])
useTalosSheetTitle(() => t('navigation.notes'))

</script>

<template>
    <div class="notes-view note-station" data-testid="talos-notes-screen">
        <TalosMobilePageHeader class="note-list-head" :title="t('navigation.notes')">
            <template #action>
                <Button
                    v-if="!isTablet"
                    type="button"
                    data-testid="talos-notes-new"
                    :aria-label="t('notes.add')"
                    class="note-button note-primary note-add talos-pressable talos-wave-host"
                    @click="startNew"
                    @pointerdown="onda.onPointerDown"
                >
                    <Plus class="size-6" aria-hidden="true" />
                </Button>
            </template>
        </TalosMobilePageHeader>
        <div class="note-tools">
            <label>
                <Search class="size-4 shrink-0" aria-hidden="true" />
                <input
                    ref="search"
                    v-model="query"
                    type="search"
                    inputmode="search"
                    data-testid="talos-notes-search"
                    :placeholder="t('common.search')"
                    :aria-label="t('notes.searchPlaceholder')"
                >
            </label>
            <div
                ref="gruppoVista"
                role="radiogroup"
                :aria-label="t('notes.viewLabel')"
                class="note-views"
                @keydown="navigateRadioGroup"
            >
                <button
                    v-for="mode in ([['list', t('notes.viewList'), List], ['grid', t('notes.viewGrid'), LayoutGrid]] as const)"
                    :key="mode[0]"
                    type="button"
                    role="radio"
                    :aria-checked="viewMode === mode[0]"
                    :aria-label="mode[1]"
                    :tabindex="viewMode === mode[0] ? 0 : -1"
                    :data-testid="`talos-notes-view-${mode[0]}`"
                    class="talos-pressable talos-wave-host"
                    @click="viewMode = mode[0]"
                    @pointerdown="onda.onPointerDown"
                >
                    <component :is="mode[2]" class="size-5" aria-hidden="true" />
                    <span v-if="isTablet">{{ mode[1] }}</span>
                    <span v-if="viewMode === mode[0]" data-talos-indicator aria-hidden="true" class="talos-calm-indicator note-view-mark" />
                </button>
            </div>
            <Button
                type="button"
                size="icon"
                variant="ghost"
                data-testid="talos-notes-options"
                :aria-label="t('notes.options')"
                aria-haspopup="dialog"
                :aria-expanded="optionsOpen"
                class="note-button note-options"
                @click="optionsOpen = true"
            >
                <SlidersHorizontal class="size-5" aria-hidden="true" />
            </Button>
            <Button
                v-if="isTablet"
                type="button"
                data-testid="talos-notes-new"
                class="note-button note-primary talos-pressable talos-wave-host"
                @click="startNew"
                @pointerdown="onda.onPointerDown"
            >
                <Plus class="size-5" aria-hidden="true" />
                {{ t('notes.add') }}
            </Button>
        </div>
        <div
            ref="gruppoFiltri"
            role="radiogroup"
            :aria-label="t('notes.filterLabel')"
            data-testid="talos-notes-filters"
            class="note-filters"
            @keydown="navigateRadioGroup"
        >
            <button
                v-for="choice in filters"
                :key="choice.id"
                type="button"
                role="radio"
                :aria-checked="filter === choice.id"
                :tabindex="filter === choice.id ? 0 : -1"
                :data-testid="`talos-notes-filter-${choice.id}`"
                class="talos-pressable talos-wave-host"
                @click="filter = choice.id"
                @pointerdown="onda.onPointerDown"
            >
                <span>{{ choice.label }}</span>
                <small v-if="caricato && !readFailed">{{ choice.count }}</small>
                <span
                    v-if="filter === choice.id"
                    data-talos-indicator
                    aria-hidden="true"
                    class="talos-calm-indicator note-filter-mark"
                />
            </button>
        </div>
        <div class="note-count note-caption">
            <span role="status" data-testid="talos-notes-count">{{ caricato && !readFailed ? countLabel : '' }}</span>
            <span v-if="caricato && !readFailed">{{ sort === 'recent' ? t('notes.sortRecent') : t('notes.sortTitle') }}</span>
        </div>
        <TalosMobileStationOptionsSheet
            v-if="optionsOpen"
            :title="t('notes.options')"
            test-id-prefix="talos-notes"
            :sort-label="t('notes.sortLabel')"
            :sort-options="sortOptions"
            :sort="sort"
            @update:sort="(value: string) => sort = value as TalosNotesSort"
            @close="optionsOpen = false"
        />
        <p v-if="error" role="alert" data-testid="talos-notes-error" class="note-error">{{ error }}</p>
        <p v-if="!caricato" role="status" class="note-blank">{{ t('common.loading') }}</p>
        <div v-else-if="readFailed" class="note-blank">
            <Button data-testid="talos-notes-retry" class="note-button" variant="outline" @click="refresh">
                {{ t('common.retry') }}
            </Button>
        </div>
        <div
            v-else-if="shown.length === 0"
            :data-testid="filtering ? 'talos-notes-no-matches' : 'talos-notes-empty'"
            role="status"
            class="note-blank"
        >
            <Search v-if="filtering" class="size-9" aria-hidden="true" />
            <svg v-else class="talos-calm-line-art size-16" viewBox="0 0 150 140" aria-hidden="true">
                <g fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                    <path data-talos-draw d="M47 20h61v77l-19 20H47Z" />
                    <path data-talos-draw d="M89 117V97h19M60 45h33M60 59h28M60 73h18" />
                    <path data-talos-draw d="M36 33h-8v76h49" />
                </g>
            </svg>
            <h2>{{ filtering ? t('notes.noMatches') : t('notes.empty') }}</h2>
            <p>{{ filtering ? t('notes.noMatchesBody') : t('notes.emptyBody') }}</p>
            <Button
                type="button"
                :data-testid="filtering ? 'talos-notes-clear-filters' : 'talos-notes-empty-new'"
                :variant="filtering ? 'outline' : 'default'"
                :class="['note-button talos-pressable', { 'note-primary': !filtering }]"
                @click="filtering ? clearFilters() : startNew()"
            >
                {{ filtering ? t('notes.clearFilters') : t('notes.add') }}
            </Button>
        </div>
        <TransitionGroup
            v-else-if="caricato && viewMode === 'grid'"
            tag="div"
            role="list"
            data-testid="talos-notes-grid"
            class="note-grid"
            move-class="talos-calm-move"
            leave-active-class="talos-calm-leave-active"
            leave-to-class="talos-calm-leave-to"
        >
            <TalosMobileNoteTile
                v-for="(note, indice) in shown"
                :key="note.id"
                v-bind="entrata(indice)"
                :note="note"
                :saving-check="savingChecks.has(note.id)"
                @toggle-check="(index) => toggleCheck(note, index)"
                :updated-label="updatedAt(note)"
                @open="open(note)"
                @action="(id) => runAction(note, id)"
            />
        </TransitionGroup>

        <TransitionGroup
            v-else-if="caricato"
            tag="div"
            data-testid="talos-notes-list"
            class="note-list"
            move-class="talos-calm-move"
            leave-active-class="talos-calm-leave-active"
            leave-to-class="talos-calm-leave-to"
        >
            <TalosMobileNoteRow
                v-for="(note, indice) in shown"
                :key="note.id"
                v-bind="entrata(indice)"
                :note="note"
                :updated-label="updatedAt(note)"
                @open="open(note)"
                @action="(id) => runAction(note, id)"
            />
        </TransitionGroup>

        <TalosMobileConfirmDialog
            v-if="pendingDelete"
            :title="t('notes.deleteTitle')"
            :description="tTesto('notes.deleteDescription', { title: pendingDelete.title })"
            @close="deleting ? undefined : pendingDelete = null"
        >
            <p v-if="deleteError" role="alert" class="note-error">{{ deleteError }}</p>
            <template #footer>
                <Button type="button" variant="outline" :disabled="deleting" class="note-button" @click="pendingDelete = null">
                    {{ t('common.cancel') }}
                </Button>
                <Button
                    type="button"
                    data-testid="talos-notes-delete-confirm"
                    :aria-label="tTesto('notes.deleteNamed', { title: pendingDelete.title })"
                    :disabled="deleting"
                    class="note-button note-remove"
                    @click="confirmDelete"
                >
                    {{ t('common.delete') }}
                </Button>
            </template>
        </TalosMobileConfirmDialog>
    </div>
</template>
