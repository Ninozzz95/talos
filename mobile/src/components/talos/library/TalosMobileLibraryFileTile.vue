<script setup lang="ts">
/**
 * U-20 — UN FILE DELLA LIBRERIA COME SCHEDA, nella forma del mockup «Talos Calm
 * Finale».
 *
 * La scheda è `.library-card`: un riquadro d'anteprima in alto (`.library-art`,
 * tutta la larghezza) e sotto il nome con una riga di dettaglio. Prima era un
 * quadrato col nome scritto SOPRA il glifo e quattro pastiglie nere galleggianti
 * — il glifo, la spunta, il badge «Gen», la pastiglia del contesto e i tre
 * puntini, tutti sovrapposti a un'immagine. Il mockup separa le due cose, ed è
 * la ragione per cui funziona: **sopra si guarda, sotto si legge**.
 *
 * ## ⛔ Le regole dell'owner che questa forma non cambia
 *
 * - **La scheda APRE.** Tutto il blocco è un bottone solo; le azioni stanno nei
 *   tre puntini, mai affiancate (owner 10/09/2026: mai più di due azioni
 *   accanto a un oggetto, e oltre due si fa un menu).
 * - **Un menu ⋯ e basta**, fuori dal bottone che apre — un bottone dentro un
 *   bottone non è HTML valido e, su Android, è un bersaglio che a volte prende
 *   l'azione sbagliata.
 * - **Lo stato del contesto si scrive quando è un'eccezione** (owner 14/09/2026):
 *   «Escluso dal contesto» in coda alla riga di dettaglio, col suo `data-testid`;
 *   un file che entra nelle risposte come tutti gli altri non ha niente da dire,
 *   e una riga «Contesto: automatico» su ogni scheda era rumore ripetuto.
 * - **La selezione multipla** e l'anello di selezione restano dov'erano: sopra
 *   l'anteprima, perché è lì che il dito guarda quando sta scegliendo.
 *
 * ## ⛔ Perché il badge «Gen» è diventato una parola
 *
 * Era una pastiglia nera sull'angolo dell'immagine. Sopra un'anteprima vera —
 * la prima pagina di un PDF, una foto — ogni pastiglia nera copre proprio quello
 * che si è appena fatto il lavoro di mostrare. Ora è la prima voce della riga di
 * dettaglio, dove convive con l'estensione e la chat di provenienza: le stesse
 * parole della riga in elenco, così le due viste non raccontano cose diverse.
 */
import { computed, useId } from 'vue'
import { Check, FileWarning } from '@lucide/vue'
import { talosFormatBytes } from '@/lib/models/presentation'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import TalosMobileLibraryArt from '@/components/talos/library/TalosMobileLibraryArt.vue'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import { talosLibraryFilePresentation } from '@/lib/libraryFilePresentation'
import type { TalosThumbnailState } from '@/composables/useTalosLibraryThumbnails'
import type { TalosLocalVaultFile } from '@/repositories/chatRepository'

const props = withDefaults(defineProps<{
    file: TalosLocalVaultFile
    thumbnailUrl: string | null
    /** A che punto è l'anteprima: in caricamento, pronta, oppure non ce ne sarà una. */
    thumbnailState?: TalosThumbnailState
    /** Selection mode is on: the tile shows a checkbox instead of its menu. */
    selecting: boolean
    selected: boolean
    generated: boolean
    /** «Generato», già tradotto: il componente non conosce la lingua. */
    generatedLabel: string
    /** «Escluso dal contesto», solo per un file escluso; altrimenti niente. */
    excludedLabel?: string | null
    /** La chat da cui il file proviene, quando c'è e non è già un'intestazione. */
    originLabel?: string | null
    actionsLabel: string
    /** Whatever the actions menu accepts; this tile only forwards it. */
    actions: readonly TalosRowAction[]
    tapLabel: string
}>(), {
    thumbnailState: 'none',
    originLabel: null,
    excludedLabel: null,
})

const emit = defineEmits<{
    tap: []
    action: [action: string, checked?: boolean]
}>()

/**
 * ⛔ L'onda parte DAL DITO, e per saperlo le serve il punto toccato.
 *
 * La classe `talos-wave-host` da sola non basta: dà al bottone le tre
 * proprietà senza cui il cerchio si posiziona rispetto alla pagina o esce dal
 * bordo arrotondato, ma il cerchio lo crea `onPointerDown`, perché la sua
 * POSIZIONE è una cosa che il CSS non sa. Classe senza handler vuol dire una
 * scheda che sembra rispondere al tocco nel codice e non risponde a schermo.
 */
const onda = useTalosTouchWave()
const descriptionId = useId()

/** L'estensione che si legge sotto la scheda: `HTML`, `MD`, `CSV` — come nel mockup. */
const presentation = computed(() => talosLibraryFilePresentation(
    props.file.display_name,
    props.file.media_type,
))

/**
 * La riga di dettaglio, come nel mockup: `HTML · Presentazione del progetto`.
 *
 * ⛔ Si compone qui e non nel template perché i pezzi sono facoltativi, e una
 * catena di `v-if` con dei `·` sparsi in mezzo produce prima o poi una riga che
 * comincia o finisce con un punto separatore — il difetto che si vede solo
 * quando manca il pezzo di mezzo, cioè quasi mai in prova.
 */
interface PezzoDiDettaglio { text: string; accent: boolean; testId?: string }

const dettaglio = computed<PezzoDiDettaglio[]>(() => {
    const pezzi: PezzoDiDettaglio[] = []
    /*
     * ⛔ «Generato» è un oggetto con un flag, non la stringa sentinella
     * `'generated'` da riconoscere più avanti nel template. Una sentinella
     * dentro una lista di testo libero è una collisione che aspetta: basta una
     * chat chiamata così, e la sua riga uscirebbe colorata d'accento e
     * tradotta. Qui il colore è un dato, non un indovinello sul contenuto.
     */
    if (props.generated) pezzi.push({ text: props.generatedLabel, accent: true })
    pezzi.push({ text: presentation.value.extension, accent: false })
    pezzi.push({ text: talosFormatBytes(props.file.size_bytes), accent: false })
    if (props.originLabel) pezzi.push({ text: props.originLabel, accent: false })
    if (props.excludedLabel) {
        pezzi.push({
            text: props.excludedLabel,
            accent: false,
            testId: `talos-library-context-state-${props.file.id}`,
        })
    }
    return pezzi
})
</script>

<template>
    <div
        role="listitem"
        :data-vault-file-id="file.id"
        class="talos-calm-marker relative flex min-w-0 flex-col self-stretch overflow-hidden rounded-[17px] border text-left"
        :class="selected
            ? 'border-[var(--talos-accent)] bg-[var(--talos-accent-soft)]'
            : 'border-[var(--talos-border)] bg-[var(--talos-card)]'"
    >
        <!-- La scheda APRE: un bottone solo, e prende tutto ciò che si guarda e
             si legge. L'onda parte dal dito, come su ogni riga dell'app. -->
        <button
            type="button"
            class="talos-pressable talos-pressable-row talos-wave-host flex w-full min-w-0 flex-1 flex-col rounded-[inherit] text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--talos-ring)]"
            :aria-describedby="descriptionId"
            :aria-label="tapLabel"
            :aria-pressed="selecting ? selected : undefined"
            @click="emit('tap')"
            @pointerdown="onda.onPointerDown"
        >
            <TalosMobileLibraryArt
                class="file-art w-full shrink-0"
                :data-format="presentation.extension"
                :file="file"
                :thumbnail-url="thumbnailUrl"
                :state="thumbnailState"
                :preview-text="file.extracted_text"
                :alt="''"
            />
            <span class="flex w-full min-w-0 flex-col gap-1 px-3 pb-[13px] pt-[11px] [overflow-wrap:anywhere] max-[370px]:p-2.5 min-[850px]:p-[15px]">
                <strong class="text-sm font-semibold leading-[1.3] tracking-[-0.016em] text-[var(--talos-text)]">
                    {{ file.display_name }}
                </strong>
                <small :id="descriptionId" class="text-xs leading-[1.35] text-[var(--talos-muted)]">
                    <template v-for="(pezzo, indice) in dettaglio" :key="indice">
                        <span v-if="indice > 0" aria-hidden="true"> · </span><span
                            :data-testid="pezzo.testId"
                            :class="pezzo.accent ? 'library-generated font-medium text-[var(--talos-accent)]' : ''"
                        >{{ pezzo.text }}</span>
                    </template>
                    <span
                        v-if="file.status === 'failed'"
                        data-testid="talos-library-file-missing"
                        class="mt-1 flex items-center gap-1 text-[var(--talos-danger)]"
                    >
                        <FileWarning class="size-4 shrink-0" aria-hidden="true" />
                        {{ $t('library.fileMissing') }}
                    </span>
                </small>
            </span>
        </button>

        <!-- Il menu ha un bersaglio proprio, separato dal bottone che apre. -->
        <div v-if="!selecting" class="absolute right-0 top-0 z-[2] flex before:pointer-events-none before:absolute before:inset-2 before:rounded-full before:bg-[var(--talos-background)] before:opacity-90 before:shadow-sm [&_svg]:rotate-90">
            <TalosRowActions
                :label="actionsLabel"
                :test-id="`talos-library-actions-${file.id}`"
                :items="actions"
                @select="(action, checked) => emit('action', action, checked)"
            />
        </div>

        <!-- La spunta della selezione, sopra l'anteprima: è lì che guarda chi
             sta scegliendo. `talos-calm-marker` le dà la stessa durata di ogni
             altro segno che cambia forma nell'app. -->
        <span
            v-if="selecting"
            aria-hidden="true"
            class="talos-calm-marker pointer-events-none absolute right-[11px] top-[11px] flex size-[25px] items-center justify-center rounded-full border-2"
            :class="selected
                ? 'border-[var(--talos-text)] bg-[var(--talos-text)] text-[var(--talos-background)]'
                : 'border-[var(--talos-muted)] bg-[var(--talos-background)]'"
        >
            <Check v-if="selected" class="size-4" aria-hidden="true" />
        </span>
        <span
            v-if="selected"
            class="pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-inset ring-[var(--talos-accent)]"
            aria-hidden="true"
        />
    </div>
</template>

<style scoped>
/* Preserve the theme accent without losing small text on pale surfaces. */
.library-generated { color: color-mix(in srgb, var(--talos-accent) 39%, var(--talos-text)); }
.file-art {
    height: clamp(103px, 30.5vw, 154px);
    background-color: var(--art-tint, var(--talos-panel-soft));
    background-image: linear-gradient(148deg, #fff3, transparent 58%, #24180611);
}

.file-art[data-format="PDF"] { --art-tint: #efd7c4; --art-ink: #9e3f26; }
.file-art:is([data-format="MD"], [data-format="MARKDOWN"]) { --art-tint: #cbd9ed; --art-ink: #314e85; }
.file-art:is([data-format="HTML"], [data-format="HTM"]) { --art-tint: #c5dcd5; --art-ink: #145851; }
.file-art[data-format="TXT"] { --art-tint: #eae2ca; --art-ink: #7b511d; }

.file-art :deep([data-talos-library-icon-kind]),
.file-art :deep([data-talos-library-extension]) {
    color: var(--art-ink, var(--talos-accent));
}

.file-art[data-talos-art="typographic"] :deep(> div) {
    overflow: hidden;
    box-shadow: 0 3px 8px #31231326;
    transform: rotate(-5deg);
}

.file-art[data-talos-art="image"] {
    padding: 0;
    background-image: none;
}
</style>
