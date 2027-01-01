<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, type Component } from 'vue'
import { Boxes, ChevronRight, HardDrive, KeyRound, Undo2 } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { useTalosSheetTitle } from '@/lib/sheetTitle'
import type { TalosMobileRouteName } from '@/lib/mobileRoutes'
import { useChatController } from '@/stores/chatController'
import { talosLocalInstalledModels } from '@/services/localEngine'
import { talosOnlyModelFiles } from '@/lib/models/installedModels'
import { talosOnLocalCatalogueChange } from '@/lib/models/localCatalogueSignal'
import { talosLocalModels, talosRefreshHuggingFaceToken } from '@/stores/localModels'
import TalosMobileDeviceCapacityCard from './TalosMobileDeviceCapacityCard.vue'
import './modelHub.css'

/**
 * ⛔ PIGRO, e non per abitudine: `Model Lab` si apre da Impostazioni, non
 * all'avvio, e il grafo d'avvio ha 354 byte liberi su 623.000. Un selettore che
 * legge i dispositivi del motore non è ciò che si paga aprendo l'app.
 */
const TalosMobileLocalBackendChoice = defineAsyncComponent(
    () => import('./TalosMobileLocalBackendChoice.vue'),
)

/**
 * ⭐⭐⭐ I DISPOSITIVI VERI, chiesti al motore — mai dedotti dal nome del chip.
 *
 * Il 2026-09-10 questa schermata diceva «backend: CPU» e non offriva nessuna
 * scelta: l'ordine dell'owner — «LA SCELTA RESTA ALL'UTENTE, CPU GPU O
 * HEXAGON» — non aveva una casa. Adesso ce l'ha, e ciò che mostra viene da
 * `nativeBackendInventory`: se un motore non è registrato su QUESTO telefono,
 * la sua riga resta e dice che qui non c'è, invece di sparire in silenzio.
 */
const engineState = ref<'pending' | 'unavailable' | 'idle' | 'unknown' | 'active'>('pending')
const engineMessage = computed(() => {
    switch (engineState.value) {
        case 'pending': return t('models.hub18Pending')
        case 'unavailable': return t('models.hub18Unavailable')
        case 'idle': return t('models.hub18Idle')
        case 'unknown': return t('models.hub18Unknown')
        case 'active': return null // The choice panel reports the measured device.
    }
})
const backendDevices = ref<Array<{ registry: string, name: string, canOffload: boolean }>>([])
const backendInUse = ref<'cpu' | 'gpu' | 'hexagon' | null>(null)
const backendInUseDevice = ref<string | null>(null)
/**
 * ⛔ Il formato dei pesi del modello SCELTO — non di quello aperto. La scheda
 * dice dove girera' il prossimo, e il prossimo e' quello scelto nel composer.
 */
const backendQuantisation = ref<string | null>(null)

/**
 * ⛔ PKLA Qualcomm 2.1 b (owner, 01/10/2026): lo stato dell'NPU rispetto alle
 * condizioni Qualcomm, dal nativo. Il foglio si apre dalla riga Hexagon.
 */
const TalosNpuTermsSheet = defineAsyncComponent(() => import('./TalosNpuTermsSheet.vue'))
const npuStato = ref<{ installed: boolean, accepted: boolean, acceptedAtMs: number | null } | null>(null)
const foglioNpu = ref(false)
const npuRitirato = ref(false)

async function leggiLaNpu(): Promise<void> {
    const { talosNpuState } = await import('@/services/localEngine')
    npuStato.value = await talosNpuState()
}

async function decisioneNpu(esito: 'accepted' | 'later'): Promise<void> {
    foglioNpu.value = false
    if (esito !== 'accepted') return
    npuRitirato.value = false
    // Il nativo ha appena caricato il modulo NPU: si rileggono i motori.
    await Promise.all([leggiLaNpu(), leggiIDispositivi()])
}

async function ritiraNpu(): Promise<void> {
    const { talosWithdrawNpuTerms } = await import('@/services/localEngine')
    npuRitirato.value = await talosWithdrawNpuTerms()
    await leggiLaNpu()
}

const npuAccettataIl = computed(() => {
    const ms = npuStato.value?.acceptedAtMs
    // Per esteso («1 ottobre 2026»): la data passa da un parametro di i18n, che
    // trasforma le «/» in entità HTML (visto sul Pad: «01&#x2F;10&#x2F;2026»).
    return ms
        ? new Date(ms).toLocaleDateString(String(locale.value ?? 'it'), { day: 'numeric', month: 'long', year: 'numeric' })
        : null
})

async function leggiIDispositivi(): Promise<void> {
    try {
        const [{ talosLocalEngineStatus, talosLocalEngineBackendFacts },
            { talosLocalBackendInUse },
            { talosLocalBackendDevicesOf },
            { talosStoredLocalBackendPreference }] = await Promise.all([
            import('@/services/localEngine'),
            import('@/lib/models/localBackendChoice'),
            import('@/lib/models/localBackendPlan'),
            import('@/lib/models/localBackendPreferenceStore'),
        ])
        const [stato, fatti] = await Promise.all([
            talosLocalEngineStatus(),
            talosLocalEngineBackendFacts(),
        ])
        backendDevices.value = [...talosLocalBackendDevicesOf(stato.backends, fatti.offloadDevices)]
        /*
         * ⛔⛔ «In uso» NON si deduce qui, e la prima stesura lo faceva.
         *
         * Avevo scritto «se il motore non nomina un dispositivo e un modello è
         * aperto, allora è CPU». È una deduzione, ed è esattamente la forma di
         * difetto che questa giornata ha passato a togliere: a schermo usciva
         * «adesso gira su CPU · —», con un trattino al posto del dispositivo,
         * cioè una certezza costruita su un dato mancante.
         *
         * ⭐ Il risolutore vero esiste già — `talosLocalBackendInUse` — e
         * distingue TRE casi dove io ne vedevo due: combacia, è ripiegato su CPU
         * perché nessun acceleratore è registrato, oppure **non si sa**. Quel
         * terzo caso è quello che rende onesta la riga: `actual: null` ⇒ non si
         * mostra niente.
         */
        const preferita = await talosStoredLocalBackendPreference()
        const chiesto = preferita.mode === 'manual' && preferita.manual !== null
            ? preferita.manual
            : 'cpu'
        const inUso = talosLocalBackendInUse(chiesto, {
            backendDevice: fatti.backendDevice,
            gpuLayersEffective: fatti.gpuLayersEffective,
            offloadDevices: fatti.offloadDevices,
        })
        backendInUse.value = stato.loadedPath === null ? null : inUso.actual
        if (!stato.available) engineState.value = 'unavailable'
        else if (stato.loadedPath === null) engineState.value = 'idle'
        else engineState.value = inUso.actual === null ? 'unknown' : 'active'
        /*
         * ⛔⛔⛔ IL DISPOSITIVO E' UN NOME, NON UNA FAMIGLIA — visto a schermo l'11/09/2026.
         *
         * Questa riga faceva passare il nome del DISPOSITIVO (`HTP0`) dentro un
         * mappatore che si aspetta un REGISTRY (`HTP`). `HTP0` non combacia con
         * nessuno dei due nomi noti, e la funzione ha un ripiego onesto per il
         * suo scopo — «tutto il resto e', per chi guarda, la scheda grafica».
         *
         * Il risultato sullo schermo del Pad, sotto la scelta Hexagon:
         *
         *     adesso gira su Hexagon · GPU
         *
         * ⛔ Due motori diversi nella stessa frase, e proprio nella riga che e'
         * il nostro differenziatore contro PocketPal: loro mostrano cosa hai
         * scelto, noi mostriamo cosa sta girando davvero. Una riga che si
         * contraddice vale meno di una riga che non c'e'.
         *
         * ⛔ Finche' i motori spediti erano due, il ripiego a «GPU» era giusto
         * per caso: qualunque dispositivo di offload ERA la GPU. L'NPU non ha
         * introdotto il difetto — l'ha reso visibile.
         *
         * ⇒ Si stampa il nome vero, che e' esattamente cio' che il segnaposto
         * `{device}` promette: `HTP0`, `GPUOpenCL`. La famiglia la dice gia' la
         * prima meta' della frase.
         */
        backendInUseDevice.value = fatti.backendDevice === null || fatti.backendDevice === ''
            ? null
            : fatti.backendDevice

        /*
         * ⛔ Il formato decide se l'NPU ha senso su QUESTO modello, e va letto
         * dal file: misurato l'11/09, lo stesso Qwen3-4B legge a 1.126 t/s
         * sull'NPU in Q4_0 e a 55,7 in Q4_K_M. Il percorso e' quello del
         * modello scelto, non di quello aperto — la scheda parla del prossimo.
         */
        const scelto = controller.selectedProviderModel.value
        // ⛔ Per un modello locale l'''id E il percorso del GGUF: e la stessa
        // stringa che il ponte riceve quando lo apre, non una seconda verita'.
        if (scelto?.provider === 'local' && scelto.id) {
            const { talosLocalModelQuantisation } = await import('@/services/localEngine')
            backendQuantisation.value = await talosLocalModelQuantisation(scelto.id)
        }
    } catch {
        if (engineState.value === 'pending') engineState.value = 'unknown'
    }
}

const { t, locale } = useTalosI18n()
// Fase 4A: il titolo grande sta nella pagina e si ripiega nella barra scorrendo.
useTalosSheetTitle(() => t('models.labTitle'))
const controller = useChatController()
const installedCount = ref<number | null>(null)

const configuredProviders = computed(() => (
    Object.values(controller.secrets).filter(Boolean).length
    + (talosLocalModels.hasToken ? 1 : 0)
))
const profileCount = computed(() => controller.profiles.value.length)
const destinations = computed<Array<{
    route: TalosMobileRouteName
    icon: Component
    label: string
    description: string
    status: string
}>>(() => [
    {
        route: 'settings-models-providers',
        icon: KeyRound,
        label: t('models.providerAccessTitle'),
        description: t('models.providerAccessDescription'),
        status: configuredProviders.value === 1
            ? t('models.providerAccessStatusOne')
            : t('models.providerAccessStatus', { configured: configuredProviders.value }),
    },
    {
        route: 'settings-models-catalog',
        icon: Boxes,
        label: t('models.catalogTitle'),
        description: t('models.catalogDescription'),
        status: !controller.profiliCaricati.value ? t('models.hub18Pending')
            : profileCount.value === 1 ? t('models.hub18Profile') : t('models.hub18Profiles', { count: profileCount.value }),
    },
    {
        route: 'settings-models-local',
        icon: HardDrive,
        label: t('models.localTitle'),
        description: t('models.localDescription'),
        status: installedCount.value === null
            ? t('models.hub18Pending')
            : installedCount.value === 1
                ? t('localModelsPage.modelsOne')
                : t('localModelsPage.modelsMany', { n: installedCount.value }),
    },
])

async function contaModelliLocali(): Promise<void> {
    try {
        // the number «My models» shows once opened, with its words: the dictation files under models/ are not models (09/12/2026)
        installedCount.value = talosOnlyModelFiles((await talosLocalInstalledModels()).models).length
    } catch {
        installedCount.value = null
    }
}

/**
 * ⭐ Il conteggio si aggiorna quando il disco cambia, non solo all'ingresso.
 *
 * Owner 2026-08-06: «il modello appena scaricato non viene aggiornato né la
 * lista modelli sul dispositivo locale in Model Hub». Questa riga leggeva una
 * volta al montaggio, quindi un download finito mentre l'Hub era aperto
 * lasciava scritto un numero vecchio — e un numero vecchio è peggio di nessun
 * numero, perché sembra una risposta.
 */
const smettiAscoltareCatalogo = talosOnLocalCatalogueChange(() => { void contaModelliLocali() })
onUnmounted(() => { smettiAscoltareCatalogo() })

onMounted(async () => {
    await Promise.all([
        controller.init().catch(() => undefined),
        talosRefreshHuggingFaceToken().catch(() => undefined),
        contaModelliLocali(),
        leggiIDispositivi(),
        leggiLaNpu().catch(() => undefined),
    ])
})
</script>

<template>
    <div data-testid="talos-model-lab-hub" class="model-hub">
        <TalosMobilePageHeader :title="t('models.labTitle')" />
        <nav :aria-label="t('models.labDestinations')" class="model-hub-links">
            <RouterLink
                v-for="destination in destinations"
                :key="destination.route"
                :to="{ name: destination.route }"
                data-testid="talos-model-lab-destination"
                class="talos-pressable model-hub-card"
            >
                <span class="model-hub-mark">
                    <component :is="destination.icon" aria-hidden="true" />
                </span>
                <span class="model-hub-caption">
                    <strong>{{ destination.label }}</strong>
                    <span>{{ destination.description }}</span>
                    <span data-testid="talos-model-lab-count">{{ destination.status }}</span>
                </span>
                <ChevronRight aria-hidden="true" />
            </RouterLink>
        </nav>

        <TalosMobileDeviceCapacityCard />

        <section class="model-engine">
            <h2 class="talos-title">{{ t('models.hub18Engine') }}</h2>
            <p v-if="engineMessage" data-testid="talos-backend-state" role="status">{{ engineMessage }}</p>
            <TalosMobileLocalBackendChoice
                v-if="engineState !== 'unavailable'"
                :devices="backendDevices"
                :in-use="backendInUse"
                :in-use-device="backendInUseDevice"
                :quantisation="backendQuantisation"
                :npu="npuStato"
                @open-npu-terms="foglioNpu = true"
            />
            <div v-if="npuStato?.accepted || npuRitirato" data-testid="talos-npu-terms-status">
                <p v-if="npuStato?.accepted && npuAccettataIl">{{ t('localModels.npuTermsAcceptedOn', { date: npuAccettataIl }) }}</p>
                <button
                    v-if="npuStato?.accepted"
                    type="button"
                    data-testid="talos-npu-terms-withdraw"
                    class="talos-pressable model-hub-action"
                    @click="ritiraNpu"
                >
                    <Undo2 aria-hidden="true" />{{ t('localModels.npuTermsWithdraw') }}
                </button>
                <p v-if="npuRitirato" role="status">{{ t('localModels.npuTermsWithdrawn') }}</p>
            </div>
            <TalosNpuTermsSheet v-if="foglioNpu" @decide="decisioneNpu" />
        </section>
    </div>
</template>
