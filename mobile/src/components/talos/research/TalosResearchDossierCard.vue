<script setup lang="ts">
/**
 * Dossier B15. La data e lo stato precedono il titolo e il riepilogo.
 * I conteggi e le prime due fonti restano leggibili anche a caratteri grandi.
 *
 * ## Cio' che il mockup NON poteva sapere
 *
 * ⛔ MB-1: una ricerca puo' essere finita e non avere un rapporto che si
 * rilegge. In quel caso il riquadro dell'estratto non mostra l'estratto — non
 * ce n'e' uno — ma dice CHE COSA E' SUCCESSO e CHE COSA FARE. E' lo stesso
 * posto, perche' e' li' che l'occhio va dopo il titolo, ed e' l'unica cosa che
 * quella scheda ha da dire.
 *
 * ## Chi apre, chi agisce
 *
 * Il corpo APRE (regola dell'owner: la scheda apre). Le fonti sono scorciatoie
 * verso la pagina della fonte. Tutto il resto sta nel menu ⋯ — uno solo per
 * riga, mai due azioni affiancate — che si apre anche col tasto destro.
 */
import { computed, ref, useId } from 'vue'
import { Check, ChevronRight, FileText, Folder, FolderCheck, Globe, Loader2, LockKeyhole, TriangleAlert } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import TalosResearchStatusPill from '@/components/talos/research/TalosResearchStatusPill.vue'
import {
    talosResearchBucketOneKey,
    talosResearchFootOf,
} from '@/components/talos/research/researchPresentation'
import {
    talosResearchCardVoice,
    talosResearchNeedsAttention,
    talosResearchSolidity,
    type TalosResearchCard,
} from '@/lib/research/researchCard'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'

const props = defineProps<{
    card: TalosResearchCard
    /** Gia' formattata: la scheda non sa che giorno e'. */
    dateLabel: string
    actions: readonly TalosRowAction[]
    selectionMode: boolean
    selected: boolean
    selectable: boolean
    busy: boolean
}>()

const emit = defineEmits<{ open: []; action: [string]; source: [number] }>()

const { t } = useTalosI18n()
const onda = useTalosTouchWave()

const voice = computed(() => talosResearchCardVoice(props.card))
const foot = computed(() => talosResearchFootOf(props.card))
/** Al SINGOLARE: sotto questa pastiglia c'e' una ricerca, non un filtro. */
const bucketLabel = computed(() => t(talosResearchBucketOneKey(props.card.bucket)))

/** Le prime due, come il mockup: una scheda che elenca dodici fonti e' un indice. */
const shownSources = computed(() => props.card.report?.sources.slice(0, 2) ?? [])

/**
 * Che cosa dire quando non c'e' un elenco di fonti da mostrare.
 *
 * ⛔ Le situazioni sono DUE e la scheda ne diceva una sola (Pad, 12/09/2026,
 * foto RC12): «ancora da raccogliere» e' vero solo se nessuna linea di ricerca
 * ha prodotto. Quando le fonti sono gia' sul disco e manca il rapporto che le
 * elenca, quella frase e' lo stato vuoto che dichiara «niente» mentre il dato
 * esiste — e la pagina del rapporto, nello stesso minuto, diceva «Fonti
 * raccolte» sulle stesse linee. La verita' la decide `sourcesGathered`, che la
 * legge dal giornale della corsa.
 */
const sourcesNote = computed<'gathered' | 'pending' | null>(() => {
    if (shownSources.value.length > 0) return null
    return props.card.sourcesGathered ? 'gathered' : 'pending'
})

const solidity = computed(() => {
    const value = talosResearchSolidity(props.card.standing)
    return value === null ? null : Math.round(value * 100)
})

/**
 * L'estratto: la prima affermazione del rapporto, o la prima linea del piano.
 *
 * «Dal rapporto» e «Dal piano» non sono etichette decorative: dicono se quello
 * che si sta leggendo e' un RISULTATO o un'INTENZIONE, e sono due cose che su
 * una scheda si confondono in un istante.
 */
const excerpt = computed(() => {
    const claim = props.card.report?.firstClaim
    if (claim) return { source: t('research.fromReport'), text: claim }
    if (props.card.firstBranch) return { source: t('research.fromPlan'), text: props.card.firstBranch }
    return { source: t('research.fromPlan'), text: t('research.planPending') }
})

/** Il tasto destro apre lo stesso menu dei tre puntini, senza esserne l'unica via. */
const statusId = useId()
const menuHost = ref<HTMLElement | null>(null)
function onContextMenu(event: Event): void {
    event.preventDefault()
    if (props.selectionMode) return
    menuHost.value?.querySelector('button')?.click()
}

function openSource(index: number): void {
    if (props.selectionMode) return
    emit('source', index)
}
</script>

<template>
    <article
        role="listitem"
        data-testid="talos-research-card"
        :data-research-id="props.card.id"
        :data-bucket="props.card.bucket"
        class="talos-calm-marker relative isolate flex min-w-0 flex-col rounded-[22px] border text-left [overflow-wrap:anywhere]"
        :class="[
            props.busy ? 'opacity-60' : '',
            props.selected ? 'border-[var(--talos-accent)] bg-[var(--talos-accent-soft)]' : 'border-[var(--talos-border)] bg-[var(--talos-panel)]',
        ]"
        @contextmenu="onContextMenu"
    >
        <button
            type="button"
            data-testid="talos-research-open"
            class="talos-pressable talos-wave-host flex min-w-0 flex-1 flex-col items-stretch gap-3 rounded-[22px] px-4 pb-3 text-left max-[365px]:px-3 focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
            :disabled="props.busy || (props.selectionMode && !props.selectable)"
            :aria-label="props.card.question"
            :aria-describedby="statusId"
            :aria-pressed="props.selectionMode && props.selectable ? props.selected : undefined"
            @click="emit('open')"
            @pointerdown="onda.onPointerDown"
        >
            <span
                data-testid="talos-research-card-tab"
                class="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 pt-2 text-xs"
                :class="props.selectionMode ? '' : 'pr-10'"
            >
                <span
                    v-if="props.selectionMode && props.selectable"
                    data-testid="talos-research-card-tick"
                    class="flex size-5 shrink-0 items-center justify-center rounded-md border-2"
                    :class="props.selected
                        ? 'border-[var(--talos-accent)] bg-[var(--talos-accent)] text-[var(--talos-accent-text)]'
                        : 'border-[var(--talos-muted)]'"
                    aria-hidden="true"
                >
                    <Check v-if="props.selected" class="size-3.5" />
                </span>
                <LockKeyhole v-else-if="props.selectionMode" class="size-4 shrink-0" :aria-label="t('research.runningNotSelectable')" />
                <TalosResearchStatusPill
                    :id="statusId"
                    class="dossier-status"
                    :bucket="props.card.bucket"
                    :label="bucketLabel"
                    :test-id="`talos-research-card-status-${props.card.id}`"
                />
                <span class="ml-auto tabular-nums text-[var(--talos-muted)]">{{ props.dateLabel }}</span>
            </span>
            <span class="flex min-w-0 items-center gap-2">
                <span class="min-w-0 flex-1">
                    <strong class="block text-2xl leading-[1.16] font-semibold tracking-[-.035em] text-[var(--talos-text)]">
                        <bdi>{{ props.card.question }}</bdi>
                    </strong>
                    <span v-if="props.card.renamed" data-testid="talos-research-card-question" class="mt-1.5 block text-sm leading-normal text-[var(--talos-muted)]">
                        <bdi>{{ props.card.originalQuestion }}</bdi>
                    </span>
                </span>
                <TriangleAlert
                    v-if="talosResearchNeedsAttention(props.card)"
                    data-testid="talos-research-attention"
                    class="size-4 shrink-0 text-[var(--talos-warning)]"
                    :aria-label="t('research.needsAttention')"
                />
                <svg v-if="props.card.bucket === 'done'" class="w-[28%] max-w-[112px] shrink-0 text-[var(--talos-accent)] max-[365px]:hidden" aria-hidden="true" viewBox="0 0 120 90" fill="none">
                    <circle cx="74" cy="27" r="15" fill="currentColor"/>
                    <path d="M1 78L115 37V84H1Z" fill="currentColor" opacity=".12"/>
                    <path d="M3 83H119M3 59L106 18M3 78L119 34M104 88V17M6 48L89 15M28 34V81M52 25V55" stroke="currentColor" stroke-width=".7" opacity=".43"/>
                    <path fill-rule="evenodd" d="M13 83V30L62 11V83ZM25 83V55C25 36 51 24 51 49V83Z" fill="currentColor" opacity=".55"/>
                    <path fill="currentColor" opacity=".12" d="M62 11L87 27V83H62Z"/>
                    <path d="M62 83V11L13 30V83M15 83H109M50 83V48C50 26 25 36 25 55V83M95 69V50M100 67V48M105 65V46M110 63V44" stroke="currentColor" stroke-width="1.25"/>
                </svg>
            </span>
            <!-- ⛔ MB-1 — lo stesso riquadro, due contenuti diversi.
                 Quando la ricerca e' finita senza un rapporto che si rilegge,
                 qui non c'e' niente da citare: c'e' da dire cosa e' successo e
                 cosa si puo' fare. -->
            <span
                v-if="voice.kind === 'incomplete'"
                data-testid="talos-research-card-incomplete"
                :data-completion="props.card.bucket"
                class="flex flex-col gap-1 border-l-2 border-[var(--talos-danger-border)] pl-3"
            >
                <span class="text-xs leading-[1.6] text-[var(--talos-text)]">
                    {{ t(`research.completion.${props.card.bucket}.what`) }}
                </span>
                <!-- L'invito compare solo se la ricerca si puo' davvero
                     riprendere. Un «Riprendi» accanto a una che il motore non
                     riapre sarebbe un pulsante che mente. -->
                <span
                    v-if="props.actions.some((action) => action.id === 'resume')"
                    data-testid="talos-research-card-todo"
                    class="text-xs font-medium leading-[1.6] text-[var(--talos-warning)]"
                >
                    {{ t(`research.completion.${props.card.bucket}.do`) }}
                </span>
            </span>
            <span
                v-else
                data-testid="talos-research-card-excerpt"
                class="flex flex-col gap-1 border-l-2 border-[var(--talos-accent)] pl-3"
            >
                <span class="text-sm font-semibold text-[var(--talos-text)]">{{ excerpt.source }}</span>
                <span class="text-sm leading-normal text-[var(--talos-text)]">{{ excerpt.text }}</span>
            </span>

            <!-- Il BILANCIO, che e' il differenziatore: quanto regge, non
                 quante pagine sono state aperte. -->
            <span
                v-if="voice.kind === 'pausing'"
                data-testid="talos-research-card-pausing"
                class="text-sm tabular-nums text-[var(--talos-warning)]"
            >
                {{ t('research.pausing', { done: props.card.done, total: props.card.total }) }}
            </span>
            <span
                v-else-if="voice.kind === 'running'"
                data-testid="talos-research-card-progress"
                class="text-sm tabular-nums text-[var(--talos-accent)]"
            >
                {{ t('research.cardRunning', { done: props.card.done, total: props.card.total }) }}
            </span>
            <span
                v-else-if="voice.kind === 'standing' && props.card.standing"
                data-testid="talos-research-card-standing"
                class="mt-auto flex flex-wrap items-center gap-3 rounded-[14px] bg-[var(--talos-panel-soft)] p-3 text-xs leading-normal tabular-nums text-[var(--talos-muted)]"
            >
                <span class="border-r border-[var(--talos-border)] pr-3 text-center">
                    <strong class="block text-xl leading-tight font-semibold tracking-tight text-[var(--talos-text)]">{{ solidity }}%</strong>
                    {{ t('research.solidity') }}
                </span>
                <span class="min-w-[7rem] flex-1">{{ t('research.cardStanding', {
                    supported: props.card.standing.supported,
                    partial: props.card.standing.partial,
                    contested: props.card.standing.contested ?? 0,
                    unsupported: props.card.standing.unsupported,
                    unchecked: props.card.standing.unchecked,
                }) }}</span>
            </span>
        </button>

        <!-- Le prime fonti, raggiungibili da qui. Quando non ce ne sono lo si
             dice: una scheda che tace sulle fonti si legge come una ricerca
             senza fonti, ed e' un'altra cosa. -->
        <div class="flex flex-col px-4 pb-2 max-[365px]:px-3">
            <span class="flex min-w-0 flex-wrap items-center gap-x-2 border-t border-[var(--talos-border)] pt-3 pb-1 text-xs text-[var(--talos-muted)]">
                <template v-if="foot.sources">
                    <span>{{ t(foot.sources.key, { count: foot.sources.count }) }}</span>
                    <span aria-hidden="true">·</span>
                </template>
                <span>{{ t(foot.second.key, { count: foot.second.count }) }}</span>
                <span v-if="props.busy" class="inline-flex items-center gap-1 text-[var(--talos-accent)]">
                    <Loader2 class="size-3 animate-spin text-[var(--talos-accent)]" aria-hidden="true" />
                    {{ t('research.working') }}
                </span>
            </span>
            <button
                v-for="(source, index) in shownSources"
                :key="`${source.title}-${index}`"
                type="button"
                :data-testid="`talos-research-card-source-${index}`"
                :aria-label="t('research.openSource', { title: source.title })"
                :disabled="props.selectionMode"
                class="talos-pressable flex min-h-touch items-center gap-2.5 rounded-xl py-1 text-left text-sm text-[var(--talos-text)]"
                @click.stop="openSource(index)"
            >
                <component :is="source.web ? Globe : FileText" class="size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                <bdi class="min-w-0 flex-1">{{ source.title }}</bdi>
                <ChevronRight class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
            </button>
            <!-- ⛔ Senza elenco ci sono DUE situazioni, e la scheda ne diceva una
                 sola. Vedi `talosResearchSourcesGathered`: le fonti possono
                 essere gia' sul disco anche quando nessun rapporto le elenca. -->
            <span
                v-if="sourcesNote === 'gathered'"
                data-testid="talos-research-card-sources-gathered"
                class="flex min-h-touch items-center gap-2.5 text-xs text-[var(--talos-muted)]"
            >
                <FolderCheck class="size-4 shrink-0" aria-hidden="true" />
                {{ t('research.sourcesGathered') }}
            </span>
            <span
                v-else-if="sourcesNote === 'pending'"
                data-testid="talos-research-card-sources-pending"
                class="flex min-h-touch items-center gap-2.5 text-xs text-[var(--talos-muted)]"
            >
                <Folder class="size-4 shrink-0" aria-hidden="true" />
                {{ t('research.sourcesPending') }}
            </span>
        </div>

        <span v-if="!props.selectionMode" ref="menuHost" class="absolute top-1 right-1 [&_svg]:rotate-90">
            <TalosRowActions
                :label="t('research.actionsFor', { title: props.card.question })"
                :items="props.actions"
                :test-id="`talos-research-menu-${props.card.id}`"
                @select="(id) => emit('action', id)"
            />
        </span>
    </article>
</template>
