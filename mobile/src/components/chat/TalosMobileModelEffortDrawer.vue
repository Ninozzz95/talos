<script setup lang="ts">
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import TalosMobileComposerModelPicker from '@/components/chat/TalosMobileComposerModelPicker.vue'
import TalosMobileEffortPicker from '@/components/chat/TalosMobileEffortPicker.vue'
import { Check, RefreshCw, SlidersHorizontal } from '@lucide/vue'
import { computed } from 'vue'
import type { FiloRagionamento } from '@/lib/chat/pillolaRagionamento'
import type { TalosMobileEffortLevel } from '@/lib/mobileEffort'
import type {
    TalosMobileModelProfileView,
    TalosMobileRoutingProfileView,
} from '@/components/chat/mobileChatTypes'

/**
 * F4-#26 — dedicated "Model & reasoning" bottom drawer: the model catalog and
 * the reasoning controls (effort + extended thinking) in one organized sheet,
 * the same pattern as the "+" Add-to-chat drawer. Reuses the proven picker
 * components — this surface only re-homes them.
 *
 * ⭐⭐⭐ 2/9 — sezione "esecutore" opzionale (picker Planner, FASE K, piano
 * §15.6): additiva, mai passata da ChatScreen.vue (`executorModelProfiles`
 * assente → `showExecutorModel` resta falso → zero cambio per la chat
 * regolare). Riusa lo STESSO `TalosMobileComposerModelPicker` del catalogo
 * principale — stessa UX di ricerca, un secondo elenco invece di un
 * controllo nuovo da imparare.
 *
 * ⭐ Owner 27-28/10/2026, mockup del compositore approvato (versioni 6 e 7): il foglio torna «Modello e ragionamento».
 *   · I fornitori sono SCHEDE a pillola (`schede` del selettore); l'elenco mostra la scheda attiva.
 *   · Il ragionamento è il PIEDE fisso in fondo (`TalosMobileEffortPicker`, una riga): si vede sempre insieme ai modelli. Così si
 *     risolve anche l'anomalia 4 di Marco che aveva portato al J3 (24/10: il ragionamento finiva sotto l'elenco, fuori dallo
 *     schermo). Livelli, «Auto» e nota A9 restano quelli del J3 (`statoPillolaRagionamento`); la pillola nel compositore non c'è più:
 *     il chip unico dice «modello livello». Divergenza voluta dall'owner dal desktop, che tiene la pillola (annotata dal Desktop).
 *   · Altezza fissa (`alto` del foglio): cambiando scheda il foglio non salta.
 */
const props = withDefaults(defineProps<{
    modelProfiles: TalosMobileModelProfileView[]
    routingProfiles: TalosMobileRoutingProfileView[]
    selectedModelProfileId: string | null
    selectedRoutingProfileId: string | null
    thinking: boolean
    /** Il livello scelto nel lessico del telefono; `null` = nessuna scelta («Auto»). */
    selectedEffort?: string | null
    /** La mappa del filo (A9) quando chi monta il foglio ce l'ha. */
    reasoningWire?: FiloRagionamento | null
    /** Vero nella Chat: il ragionamento esteso è un comando a sé e segue il livello; nel Codice il livello basta. */
    thinkingSeparate?: boolean
    loadingModels?: boolean
    loadingRoutes?: boolean
    refreshingModels?: boolean
    discoveryProblems?: ReadonlyArray<{ message: string, detail?: string | null }>
    showExecutorModel?: boolean
    executorModelProfiles?: TalosMobileModelProfileView[]
    selectedExecutorModelProfileId?: string | null
    /**
     * ⛔ D-RM4-3 (Pad 20/10/2026): il Laboratorio modelli è del TELEFONO; il Codice di un PC non lo offre. Vero se manca: un booleano
     * assente Vue lo legge `false`, e senza il valore di serie chi monta il foglio senza dirlo perderebbe il Laboratorio.
     */
    showModelLab?: boolean
    /** Il modello che il Codice sta aprendo (22/10/2026): lo dice la sua riga del selettore. */
    openingModelProfileId?: string | null
    /** D-0147-UI-2: lo stato del piano ChatGPT per la riga del selettore principale (sul telefono); mai per quello dell'esecutore. */
    pianoChatgpt?: 'attivo' | 'limite' | null
}>(), { showModelLab: true, openingModelProfileId: null, pianoChatgpt: null, selectedEffort: null, reasoningWire: null, thinkingSeparate: true })

const emit = defineEmits<{
    close: []
    selectModelProfile: [profileId: string]
    selectModelRoutingProfile: [routingProfileId: string]
    selectThinking: [enabled: boolean]
    selectEffort: [level: TalosMobileEffortLevel]
    refreshModels: []
    openModelLab: []
    selectExecutorModelProfile: [profileId: string | null]
}>()

const profilo = computed(() => props.modelProfiles.find((p) => p.id === props.selectedModelProfileId) ?? null)
const supportsThinking = computed(() => profilo.value?.thinking_toggle ?? profilo.value?.supports_thinking ?? false)
</script>

<template>
    <TalosMobileComposerSheet :title="$t('chat.modelAndReasoning')" testid="talos-model-drawer" alto @close="emit('close')">
        <template #header-end>
            <button
                type="button"
                class="talos-pressable talos-model-action"
                :aria-label="$t('chat.refreshModelCatalog')"
                :title="$t('chat.refreshModelCatalog')"
                :disabled="refreshingModels"
                @click="emit('refreshModels')"
            >
                <RefreshCw
                    class="size-4"
                    :class="{ 'animate-spin text-[var(--talos-accent)]': refreshingModels }"
                    aria-hidden="true"
                />
            </button>
            <button
                v-if="showModelLab"
                type="button"
                class="talos-pressable talos-model-action"
                :aria-label="$t('chat.openModelLab')"
                :title="$t('chat.openModelLab')"
                @click="emit('openModelLab')"
            >
                <SlidersHorizontal class="size-4.5" aria-hidden="true" />
            </button>
        </template>

        <TalosMobileComposerModelPicker
            dentro-al-foglio
            schede
            :model-profiles="modelProfiles"
            :show-model-lab="showModelLab"
            :routing-profiles="routingProfiles"
            :selected-model-profile-id="selectedModelProfileId"
            :opening-model-profile-id="openingModelProfileId"
            :piano-chatgpt="pianoChatgpt"
            :selected-routing-profile-id="selectedRoutingProfileId"
            :loading-models="loadingModels"
            :loading-routes="loadingRoutes"
            :refreshing-models="refreshingModels"
            :discovery-problems="discoveryProblems"
            @select-model-profile="emit('selectModelProfile', $event)"
            @select-model-routing-profile="emit('selectModelRoutingProfile', $event)"
            @request-close="emit('close')"
            @refresh-models="emit('refreshModels')"
            @open-model-lab="emit('openModelLab')"
        >
            <template v-if="showExecutorModel" #esecutore>
                <div data-testid="talos-executor-model-section" class="mt-3 border-t border-[var(--talos-border)] pt-3">
                    <p class="px-1 pb-2 text-xs font-medium uppercase tracking-wide text-[var(--talos-muted)]">
                        {{ $t('chat.executorModel') }}
                    </p>
                    <p class="px-1 pb-2 text-xs text-[var(--talos-muted)]">
                        {{ $t('chat.executorModelHint') }}
                    </p>
                    <button
                        type="button"
                        data-testid="talos-executor-model-automatic"
                        class="talos-pressable mb-2 flex min-h-touch w-full items-center justify-between rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel)] px-3 text-sm text-[var(--talos-text)]"
                        :aria-pressed="selectedExecutorModelProfileId === null"
                        @click="emit('selectExecutorModelProfile', null)"
                    >
                        <span>{{ $t('chat.executorModelAutomatic') }}</span>
                        <Check v-if="selectedExecutorModelProfileId === null" class="size-4 text-[var(--talos-accent)]" aria-hidden="true" />
                    </button>
                    <TalosMobileComposerModelPicker
                        dentro-al-foglio
                        :model-profiles="executorModelProfiles ?? []"
                        :selected-model-profile-id="selectedExecutorModelProfileId"
                        :loading-models="loadingModels"
                        :refreshing-models="refreshingModels"
                        :models-section-label="$t('chat.executorModelListLabel')"
                        @select-model-profile="emit('selectExecutorModelProfile', $event)"
                        @request-close="emit('close')"
                        @refresh-models="emit('refreshModels')"
                    />
                </div>
            </template>
        </TalosMobileComposerModelPicker>

        <!-- IL PIEDE: il ragionamento, una fascia fissa del foglio FUORI dalla parte che scorre (owner 28/10/2026: da sticky dentro il
             corpo, sul telefono la lista passava sotto di lui), sempre visibile insieme ai modelli -->
        <template #piede>
            <div data-testid="talos-model-sheet-foot" class="talos-model-sheet-foot">
                <TalosMobileEffortPicker
                    :profile="profilo"
                    :selected-effort="selectedEffort"
                    :wire="reasoningWire"
                    :thinking="thinking"
                    :supports-thinking="supportsThinking"
                    :thinking-separate="thinkingSeparate"
                    @select-effort="emit('selectEffort', $event)"
                    @select-thinking="emit('selectThinking', $event)"
                />
            </div>
        </template>
    </TalosMobileComposerSheet>
</template>

<style>
/* Il foglio condiviso è teletrasportato nel body. Le regole di impaginazione sono
   limitate a questo dialogo, inclusi i due lati normalmente simmetrici del titolo. */
[data-testid="talos-model-drawer"] {
    --talos-picker-ink: color-mix(in srgb, var(--talos-accent) 39%, var(--talos-text));
    --talos-picker-line: color-mix(in srgb, var(--talos-accent) 51%, var(--talos-text));
    --talos-picker-gutter: clamp(0.625rem, 3.5vw, 0.875rem);
    padding-block: 0.625rem max(0.1875rem, env(safe-area-inset-bottom));
    font-family: "Instrument Sans", var(--talos-font-ui);
    background: var(--talos-background);
    border-start-start-radius: 1.375rem;
    border-start-end-radius: 1.375rem;
}
[data-testid="talos-model-drawer"] > [data-talos-sheet-body] {
    overflow: clip;
    padding: 0 var(--talos-picker-gutter);
    touch-action: auto;
}
[data-testid="talos-model-drawer"] > header {
    gap: 0.125rem;
    padding: 0 0.375rem 0.1875rem;
}
[data-testid="talos-model-drawer"] [data-lato-intestazione] {
    flex: none;
    min-width: 0;
}
[data-testid="talos-model-drawer"] > header h2 {
    display: block;
    flex: 1;
    max-width: none;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.15;
    text-align: start;
    letter-spacing: -0.035em;
    font-size: calc(clamp(0.94rem, 4.5vw, 1.0625rem) * var(--talos-ui-scale, 1));
}
[data-testid="talos-model-drawer"] .talos-provider-pager { margin-bottom: 0.25rem; }
[data-testid="talos-model-drawer"] [data-lato-intestazione] > button {
    display: grid;
    place-items: center;
    min-inline-size: 2.75rem;
    min-block-size: 2.75rem;
    color: var(--talos-muted);
    border-radius: 50%;
}
@media (max-height: 590px) {
    [data-testid="talos-model-drawer"] {
        height: 100dvh !important; /* il foglio alto dichiara 85dvh in linea */
        max-height: calc(100dvh - env(safe-area-inset-top));
        padding-top: 0.5rem;
    }
}
/* In orizzontale si recupera una riga senza togliere la ricerca né le azioni. */
@media (min-width: 560px) and (max-height: 440px) {
    [data-testid="talos-model-drawer"] {
        width: min(100%, 56rem);
        border-radius: 0;
    }
    [data-testid="talos-model-drawer"] > header { padding-inline-end: 45%; }
    [data-testid="talos-model-drawer"] [data-talos-model-find] {
        position: absolute;
        top: 0.5rem;
        inset-inline-end: var(--talos-picker-gutter);
        width: 42%;
    }
}
/* Telefono orizzontale con tastiera aperta. Su 148 px di altezza rimane una scheda intera. */
@media (min-width: 560px) and (max-height: 225px) {
    [data-testid="talos-model-drawer"] {
        --talos-touch-target: 2.75rem;
        padding-block: 0 env(safe-area-inset-bottom);
    }
    [data-testid="talos-model-drawer"] .scheda-modello {
        min-height: 3rem;
        padding-block: 0.25rem;
    }
    [data-testid="talos-model-drawer"] .talos-effort-foot__riga { min-height: 2.75rem; }
    [data-testid="talos-model-drawer"] > header {
        min-height: 2.75rem;
        justify-content: space-between;
        padding: 0;
    }
    [data-testid="talos-model-drawer"] > header :is(h2, span[aria-hidden]) { display: none; }
    [data-testid="talos-model-drawer"] .talos-provider-pager {
        position: absolute;
        inset: 0 calc(38% + 6rem) auto 3rem;
        margin: 0;
    }
    [data-testid="talos-model-drawer"] [data-talos-model-find] {
        top: 0;
        inset-inline-end: 5.75rem;
        width: 38%;
    }
}
</style>

<style scoped>
.talos-model-action:disabled { opacity: 0.55; }
.talos-model-action:focus-visible { outline: 2px solid var(--talos-picker-ink); outline-offset: -3px; }
@media (hover: hover) and (pointer: fine) {
    .talos-model-action:enabled:hover { background: var(--talos-active); }
}
.talos-model-sheet-foot:not(:empty) {
    padding: 0.0625rem var(--talos-picker-gutter) 0;
    border-top: 1px solid var(--talos-border);
}
</style>
