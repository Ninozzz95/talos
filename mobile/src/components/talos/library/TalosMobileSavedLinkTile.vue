<script setup lang="ts">
import { useId } from 'vue'
import { Link2 } from '@lucide/vue'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import TalosMobileLibraryArt from '@/components/talos/library/TalosMobileLibraryArt.vue'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import type { TalosSavedLinkRow } from '@/lib/vaultLibrary'

/**
 * Un link salvato, come scheda — U-20, nella forma del mockup «Talos Calm
 * Finale».
 *
 * Owner 2026-07-30: i link vivevano in un ramo tutto loro, quindi l'interruttore
 * griglia/elenco — che sta nel ramo dei file — non li raggiungeva, e scegliere
 * «griglia» guardando i link non faceva assolutamente niente.
 *
 * Resta un componente **diverso** dalla scheda di un file: una scheda di file
 * porta la selezione multipla e l'anello di selezione, che per un indirizzo non
 * hanno significato. Quello che condividono davvero — il raggruppamento per chat,
 * il **riquadro d'anteprima** e ora il **menu ⋯** — è condiviso
 * (`libraryGrouping.ts`, `TalosMobileLibraryArt.vue`, `TalosRowActions.vue`).
 *
 * ## ⛔ L'anteprima di un indirizzo sono la favicon e il titolo
 *
 * Per un file l'anteprima è il contenuto; per una pagina web è **di chi è** e
 * **di cosa parla**. La favicon viene catturata quando il link si salva e si
 * legge dal disco, quindi mostrarla non costa una richiesta — e quando manca il
 * mappamondo non è un fallimento, è un sito che non ne ha una.
 *
 * ## ⛔ Owner 14/09/2026: «apri fuori» entra nel menu ⋯
 *
 * La scheda apre **la copia che TALOS ha conservato** — leggibile anche senza
 * rete. La pagina vera nel browser della persona era un secondo bottone
 * nell'angolo, l'unica scheda della Libreria con un'azione fuori dal menu. Ora
 * il link ha lo stesso ⋯ di un file — Apri nel browser, Allega al messaggio,
 * Salva sul telefono, Elimina — e un'azione sta in un posto solo: riga e menu
 * non si ripetono.
 *
 * La riga di dettaglio dice il **dominio**, e la chat solo quando la Libreria è
 * raggruppata per chat (owner): niente data.
 */
withDefaults(defineProps<{
    row: TalosSavedLinkRow
    /** Captured at save time; absent means the Globe, which is not a failure. */
    faviconUrl?: string | null
    /** La chat di provenienza, solo col raggruppamento per chat acceso. */
    originLabel?: string | null
    actions: readonly TalosRowAction[]
    actionsLabel: string
}>(), { faviconUrl: null, originLabel: null })

const emit = defineEmits<{
    openCopy: []
    action: [action: string]
}>()

/** L'onda al tocco: `talos-wave-host` dà il posto, questo dà il punto. */
const onda = useTalosTouchWave()
const descriptionId = useId()
</script>

<template>
    <div
        :data-testid="`talos-library-link-tile-${row.fileId}`"
        data-talos-saved-link-tile
        role="listitem"
        class="relative flex min-w-0 flex-col self-stretch overflow-hidden rounded-[17px] border border-[var(--talos-border)] bg-[var(--talos-card)]"
    >
        <button
            type="button"
            class="talos-pressable talos-pressable-row talos-wave-host flex w-full min-w-0 flex-1 flex-col rounded-[inherit] text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--talos-ring)]"
            :aria-describedby="descriptionId"
            :aria-label="$t('library.openSavedCopyOf', { title: row.title })"
            @click="emit('openCopy')"
            @pointerdown="onda.onPointerDown"
        >
            <div class="link-art relative flex w-full shrink-0 items-center justify-center">
                <TalosMobileLibraryArt
                    class="link-source"
                    :link-title="row.title"
                    :favicon-url="faviconUrl"
                />
                <Link2
                    v-if="!faviconUrl"
                    aria-hidden="true"
                    class="absolute left-1/2 top-1/2 ml-1 mt-1 size-7 rounded-full p-[3px]"
                />
            </div>
            <span class="flex w-full min-w-0 flex-col gap-1 px-3 pb-[13px] pt-[11px] [overflow-wrap:anywhere] max-[370px]:p-2.5 min-[850px]:p-[15px]">
                <strong class="text-sm font-semibold leading-[1.3] tracking-[-0.016em] text-[var(--talos-text)]">
                    {{ row.title }}
                </strong>
                <small :id="descriptionId" class="text-xs leading-[1.35] text-[var(--talos-muted)]">
                    {{ row.host }}<template v-if="originLabel"> · {{ originLabel }}</template>
                </small>
            </span>
        </button>

        <div class="absolute right-0 top-0 z-[2] flex before:pointer-events-none before:absolute before:inset-2 before:rounded-full before:bg-[var(--talos-background)] before:opacity-90 before:shadow-sm [&_svg]:rotate-90">
            <TalosRowActions
                :label="actionsLabel"
                :test-id="`talos-library-link-actions-${row.fileId}`"
                :items="actions"
                @select="(action) => emit('action', action)"
            />
        </div>
    </div>
</template>

<style scoped>
.link-art {
    height: clamp(103px, 30.5vw, 154px);
    background-color: var(--art-tint, var(--talos-panel-soft));
    background-image: linear-gradient(148deg, #fff3, transparent 58%, #24180611);
}

.link-art {
    --art-tint: #dcd8f0;
    color: #504688;
}

.link-art > svg {
    background: var(--art-tint);
}

.link-source,
.link-source :deep(> div) {
    width: 100%;
    height: 100%;
    justify-content: center;
    align-items: center;
    border: 0;
    background: transparent;
    padding: 0;
}

.link-source :deep(svg),
.link-source :deep(img) {
    width: 56px;
    height: 56px;
    margin: 0;
    color: inherit;
    stroke-width: 1.2;
}

/* Il titolo completo è già nella didascalia. */
.link-source :deep(b) {
    display: none;
}
</style>
