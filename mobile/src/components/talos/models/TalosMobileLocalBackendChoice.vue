<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Circle, CircleCheck } from '@lucide/vue'
import {
    TALOS_LOCAL_BACKEND_KINDS,
    TALOS_DEFAULT_LOCAL_BACKEND_PREFERENCE,
    talosLocalBackendOptions,
    type TalosLocalBackendKind,
    type TalosLocalBackendOption,
    type TalosLocalBackendPreference,
} from '@/lib/models/localBackendChoice'
import { useTalosI18n } from '@/i18n'

// Native inventory controls availability. A saved preference for the next
// model and the backend actually in use are independent facts.
const props = defineProps<{
    /** I dispositivi che il motore dichiara. Vuoto = non lo sappiamo ancora. */
    devices: ReadonlyArray<{ registry: string, name: string, canOffload: boolean }>
    /** Cosa sta girando ADESSO, dal nativo. `null` = nessun modello aperto. */
    inUse: TalosLocalBackendKind | null
    /** Il nome vero del dispositivo scelto dal motore, quando lo dice. */
    inUseDevice?: string | null
    /**
     * ⛔ Il formato dei pesi del modello scelto — `Q4_0`, `Q4_K_M`… Decide se
     * l'NPU ha senso: misurato l'11/09, lo stesso Qwen3-4B legge a 1.126 t/s
     * sull'NPU in Q4_0 e a **55,7** in Q4_K_M. Assente = non letto = NPU fuori.
     */
    quantisation?: string | null
    /**
     * ⛔ PKLA Qualcomm 2.1 b (owner, 01/10/2026): l'NPU nell'APK resta FUORI
     * dal motore finché le condizioni non sono accettate. Allora la riga non
     * dice «qui non c'è» (sarebbe falso): chiede di accettarle.
     */
    npu?: { installed: boolean, accepted: boolean } | null
}>()

const emit = defineEmits<{ openNpuTerms: [] }>()

/** L'NPU c'è ma aspetta l'accettazione delle condizioni Qualcomm. */
const npuBloccata = computed(() => props.npu?.installed === true && props.npu.accepted !== true)

const { t } = useTalosI18n()

const preferenza = ref<TalosLocalBackendPreference>(TALOS_DEFAULT_LOCAL_BACKEND_PREFERENCE)
const salvataggioFallito = ref(false)

// The initial read can finish after the first interaction. A late write must
// not roll back a newer selection or announce the wrong action as failed.
let scelta = 0
let confermata = TALOS_DEFAULT_LOCAL_BACKEND_PREFERENCE
let ultimaConferma = 0

onMounted(async () => {
    const { talosStoredLocalBackendPreference } = await import('@/lib/models/localBackendPreferenceStore')
    const salvata = await talosStoredLocalBackendPreference()
    if (!ultimaConferma) confermata = salvata
    if (!scelta || salvataggioFallito.value) preferenza.value = confermata
})

const opzioni = computed<readonly TalosLocalBackendOption[]>(
    () => talosLocalBackendOptions(props.devices, props.quantisation ?? null),
)

function opzioneDi(kind: TalosLocalBackendKind): TalosLocalBackendOption | undefined {
    return opzioni.value.find((opzione) => opzione.kind === kind)
}

/**
 * ⛔ Il motivo dell'indisponibilità, e i due casi NON si confondono.
 *
 * Hexagon assente perché non l'abbiamo ancora compilato, e Hexagon assente
 * perché questo chip non ce l'ha, dall'app si vedono uguali — è scritto nel
 * tipo stesso dell'opzione. ⇒ Si dice la cosa vera, che è **«qui non c'è»**,
 * senza inventare quale delle due.
 */
function motivoDi(kind: 'auto' | TalosLocalBackendKind): string | null {
    if (kind === 'auto') return t('models.hub18Auto')
    if (kind === 'hexagon' && npuBloccata.value) return t('localModels.backendNpuTerms')
    const opzione = opzioneDi(kind)
    if (opzione === undefined) return null
    if (opzione.available) {
        const nome = props.devices.find(
            (device) => opzione.registries.includes(device.registry),
        )?.name
        // ⛔ «CPU … CPU» (Pad, 14/09): il nome del dispositivo si tace quando ripete quello della riga.
        if (!nome || nome.trim().toLowerCase() === t(`localModels.backendName.${kind}`).trim().toLowerCase()) {
            if (kind === 'cpu') return t('models.hub18Cpu')
            return kind === 'gpu' ? t('models.hub18Gpu') : t('models.hub18Hexagon')
        }
        return nome
    }
    /*
     * ⛔⛔ DUE «NON DISPONIBILE» DIVERSI, e dirli uguali sarebbe una bugia.
     *
     * «Il telefono non ce l'ha» e «ce l'ha, ma su QUESTO modello andrebbe venti
     * volte piu' piano» portano la persona a due azioni opposte: nel primo caso
     * non c'e' niente da fare, nel secondo basta scaricare lo stesso modello in
     * Q4_0. Il primo ha `registries` vuoto, il secondo li ha pieni — il tipo
     * porta gia' la differenza, e qui si legge.
     */
    if (opzione.registries.length > 0) return t('localModels.backendWrongFormat')
    return t('localModels.backendUnavailable')
}

const scelto = computed<'auto' | TalosLocalBackendKind>(
    () => (preferenza.value.mode === 'manual' && preferenza.value.manual !== null
        ? preferenza.value.manual
        : 'auto'),
)

async function scegli(valore: 'auto' | TalosLocalBackendKind): Promise<void> {
    // ⛔ Prima le condizioni: scegliere l'NPU senza averle accettate aprirebbe
    // un motore che il nativo rifiuta (`TALOS_NPU_TERMS_REQUIRED`).
    if (valore === 'hexagon' && npuBloccata.value) {
        emit('openNpuTerms')
        return
    }
    const richiesta = ++scelta
    salvataggioFallito.value = false
    const nuova: TalosLocalBackendPreference = valore === 'auto'
        // ⛔ `manual` NON si azzera tornando ad automatico: spegnere non è
        // dimenticare. Chi torna alla scelta manuale ritrova la sua.
        ? { mode: 'auto', manual: preferenza.value.manual }
        : { mode: 'manual', manual: valore }
    preferenza.value = nuova
    const { talosSetLocalBackendPreference } = await import('@/lib/models/localBackendPreferenceStore')
    const salvata = await talosSetLocalBackendPreference(nuova)
    if (salvata && richiesta > ultimaConferma) {
        ultimaConferma = richiesta
        confermata = nuova
    }
    if (richiesta === scelta && !salvata) {
        preferenza.value = confermata
        salvataggioFallito.value = true
    }
}

/** Automatico più i tre motori, nell'ordine in cui la persona li incontra. */
const righe = computed<Array<{ valore: 'auto' | TalosLocalBackendKind, disponibile: boolean }>>(() => [
    { valore: 'auto', disponibile: true },
    ...TALOS_LOCAL_BACKEND_KINDS.map((kind) => ({
        valore: kind,
        disponibile: opzioneDi(kind)?.available === true || (kind === 'hexagon' && npuBloccata.value),
    })),
])

const ingresso = computed(() => righe.value.find(riga => riga.valore === scelto.value && riga.disponibile)?.valore ?? 'auto')

function sposta(event: KeyboardEvent): void {
    const group = event.currentTarget as HTMLElement
    const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]:enabled'))
    const index = buttons.indexOf(event.target as HTMLButtonElement)
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return
    let next: number
    switch (event.key) {
        case 'ArrowRight':
        case 'ArrowDown': next = (index + 1) % buttons.length; break
        case 'ArrowLeft':
        case 'ArrowUp': next = (index + buttons.length - 1) % buttons.length; break
        case 'Home': next = 0; break
        case 'End': next = buttons.length - 1; break
        default: return
    }
    event.preventDefault()
    if (next === index) return
    buttons[next].focus()
    buttons[next].click()
}
</script>

<template>
    <div data-testid="talos-backend-choice" class="model-engine-choice">
        <p v-if="inUse !== null" data-testid="talos-backend-in-use" role="status">
            {{ inUseDevice
                ? t('localModels.backendInUseOn', {
                    backend: t(`localModels.backendName.${inUse}`),
                    device: inUseDevice,
                })
                : t('localModels.backendInUse', { backend: t(`localModels.backendName.${inUse}`) }) }}
        </p>
        <h3>{{ t('models.hub18Next') }}</h3>
        <div
            role="radiogroup"
            :aria-label="t('localModels.backendChoiceTitle')"
            @keydown="sposta"
        >
            <button
                v-for="riga in righe"
                :key="riga.valore"
                type="button"
                role="radio"
                :aria-checked="scelto === riga.valore"
                :tabindex="ingresso === riga.valore ? 0 : -1"
                :disabled="!riga.disponibile"
                :data-testid="`talos-backend-choice-${riga.valore}`"
                class="talos-pressable"
                @click="scegli(riga.valore)"
            >
                <span>
                    <strong>{{ t(`localModels.backendName.${riga.valore}`) }}</strong>
                    <small>{{ motivoDi(riga.valore) }}</small>
                </span>
                <CircleCheck v-if="scelto === riga.valore && riga.disponibile" aria-hidden="true" />
                <Circle v-else aria-hidden="true" />
            </button>
        </div>
        <p v-if="salvataggioFallito" role="alert">{{ t('localModels.backendSaveFailed') }}</p>
        <p>{{ t('localModels.backendChoiceBody') }}</p>
    </div>
</template>
