<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useTalosI18n } from '@/i18n'
import { CircleAlert, CircleCheck, CircleDashed, ShieldCheck } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import {
    talosBackgroundExtraSteps,
    talosPermissionAction,
    talosPermissionStateTranslationKey,
    talosOnboardingPermissionRows,
    visibleTalosPermissionRows,
    type TalosPermissionRow,
    type TalosPermissionState,
} from '@/lib/permissions/permissionRows'
import {
    openTalosAppSettings,
    readTalosDeviceState,
    requestTalosMicrophone,
    requestTalosBatteryExemption,
    requestTalosNotifications,
    requestTalosRuntimePermission,
    type TalosDeviceState,
} from '@/services/devicePermissions'
import { useChatController } from '@/stores/chatController'
import { useSettingsStore } from '@/stores/settings'
import { useTalosMobileToasts } from '@/stores/toasts'
// static: it already lives in the initial chunk, and a dynamic import() there would keep its whole namespace (+1346 bytes)
import { talosOnlyModelFiles } from '@/lib/models/installedModels'
import type { TalosLocalBackendQualification } from '@/services/localEngine'

/**
 * What TALOS can ask this device for, why, and where it stands.
 *
 * NOT a copy of the Android permission page. Google's own settings guidance is
 * "avoid replicating preferences available at the device settings level", and
 * of twelve open-source apps surveyed not one ships a management clone — the OS
 * is always the final word, and a second set of switches pretending otherwise
 * is a lie waiting to happen. This screen explains and diagnoses: why each
 * permission exists, the boundary of what TALOS does with it, and a way out to
 * the setting that governs it once asking is no longer possible.
 */
const props = withDefaults(defineProps<{ onboarding?: boolean }>(), {
    onboarding: false,
})

const device = ref<TalosDeviceState>({
    microphone: 'prompt',
    notifications: 'prompt',
    notificationsRuntime: false,
    biometricHardware: false,
    accessibilityEnabled: false,
    // Falso finché non l'abbiamo chiesto al sistema: la riga dirà «da
    // sistemare» per un istante e poi la verità, che è meglio del contrario.
    batteryExempt: false,
    manufacturer: '',
    brand: '',
    // Vuota finché il sistema non risponde: una riga senza stato tace, e non
    // dice «non richiesto» a un permesso che magari c'è.
    runtime: {},
})
const { t } = useTalosI18n()
const busy = ref<string | null>(null)

const rows = computed(() => {
    const visible = visibleTalosPermissionRows({
        // Below Android 13 there is no notification permission to show at all.
        notifications: device.value.notificationsRuntime,
        biometricHardware: device.value.biometricHardware,
    })
    return props.onboarding ? talosOnboardingPermissionRows(visible) : visible
})

function stateOf(row: TalosPermissionRow): TalosPermissionState | null {
    if (row.id === 'microphone') return device.value.microphone
    if (row.id === 'notifications') return device.value.notifications
    if (row.id === 'accessibility') return device.value.accessibilityEnabled ? 'granted' : 'not-enabled'
    /*
     * ⭐⭐ LE QUATTRO RIGHE CHE NON DICEVANO SE ERANO CONCESSE — 2026-08-14.
     *
     * Contatti, Calendario, Conteggio della posta e Fotocamera comparivano con
     * un cerchio vuoto e nient'altro: né stato, né pulsante. È il difetto
     * peggiore che una pagina di permessi possa avere, perché la domanda per
     * cui una persona la apre è esattamente quella: «ce l'ha, o no?».
     *
     * ⛔ `?? null` e non `?? 'prompt'`: se il sistema non ha risposto, la riga
     * torna a TACERE. Dire «non richiesto» quando non lo sappiamo è inventare
     * un fatto, e su questa pagina un fatto inventato vale doppio.
     */
    const runtime = device.value.runtime[row.id]
    if (runtime !== undefined) return runtime
    /**
     * La riga che prima non aveva stato NE pulsante.
     *
     * Si diceva concessa all'installazione e non toglibile — tre affermazioni
     * false su tre — e quindi non mostrava niente su cui agire. E' l'esenzione
     * dal risparmio energetico: o c'e' o non c'e', e quando non c'e' si puo'
     * chiedere, quindi entra nella stessa macchina a stati delle altre.
     */
    if (row.id === 'background') return device.value.batteryExempt ? 'granted' : 'prompt'
    // Riga 285 p4: le due righe che si aprono a mano; senza risposta del telefono tacciono
    const aperta = row.id === 'notificationAccess' ? device.value.notificationAccess : row.id === 'bridge' ? device.value.bridgeConnected : null
    return typeof aperta === 'boolean' ? (aperta ? 'granted' : 'not-enabled') : null
}

/**
 * I passi che Android non sa fare da solo, mostrati solo finche' servono.
 *
 * Spariscono appena l'esenzione c'e': una lista di istruzioni sopra una cosa
 * gia' sistemata e' rumore, e insegna a scorrere oltre proprio la sezione che
 * un giorno tornera' a servire — su ColorOS l'impostazione si riazzera da sola.
 */
const backgroundSteps = computed(() => (device.value.batteryExempt
    ? []
    : talosBackgroundExtraSteps(device.value)))
function rowTitle(row: TalosPermissionRow): string {
    return t(`privacyPermissions.rows.${row.id}.title`)
}
function rowPurpose(row: TalosPermissionRow): string {
    return t(`privacyPermissions.rows.${row.id}.purpose`)
}

/**
 * ⭐⭐ COSA DICE UNA RIGA CHE NON HA UNO STATO DA LEGGERE — 2026-08-16.
 *
 * MISURATO sul Pad: «Dove ti trovi» e «File scelti da te» non dicevano niente,
 * né a schermo né nel nome accessibile. Le altre otto dicevano «Consentito», e
 * l'unica differenza era un cerchietto tratteggiato: l'ASSENZA di una parola
 * faceva il lavoro di una parola. È lo stesso difetto del 14 agosto, quando
 * quattro righe comparivano con un cerchio vuoto e nient'altro.
 *
 * Per la posizione la causa era nel nativo — il plugin non la raccontava, ed è
 * stata aggiunta. Ma restano righe che uno stato **non ce l'hanno per natura**:
 *
 *     kind 'none'    → non è un permesso. I file si concedono SCEGLIENDOLI nel
 *                      selettore di sistema; il blocco app, il controllo del
 *                      telefono e i modelli locali non chiedono niente a nessuno.
 *     kind 'install' → concesso all'installazione, non revocabile.
 *
 * ⛔ E resta il caso in cui lo stato è ignoto perché il sistema non ha ancora
 * risposto: lì si TACE, ed è voluto. Dire «non richiesto» quando non lo
 * sappiamo è inventare un fatto, e su questa pagina un fatto inventato vale
 * doppio. Per questo la funzione torna `null` invece di una frase generica.
 */
function etichettaSenzaStato(row: TalosPermissionRow): string | null {
    if (row.kind === 'install') return t('privacyPermissions.grantedAtInstall')
    if (row.kind === 'none') return t('privacyPermissions.nothingToGrant')
    return null
}

/** Ciò che una riga dice di sé: lo stato se c'è, altrimenti la sua natura. */
function etichettaDellaRiga(row: TalosPermissionRow): string | null {
    const stato = stateOf(row)
    return stato ? permissionLabel(stato) : etichettaSenzaStato(row)
}
function permissionLabel(state: TalosPermissionState): string {
    return t(`privacyPermissions.states.${talosPermissionStateTranslationKey(state)}`)
}

/**
 * Re-read on every return to the app.
 *
 * Android resets permissions for apps left unused for a few months, and the
 * user can revoke one in system settings at any moment. A remembered value
 * would confidently say "Allowed" for something taken away last week.
 */
async function refresh(): Promise<void> {
    device.value = await readTalosDeviceState()
}

function onVisible(): void {
    if (document.visibilityState === 'visible') void refresh()
}

async function act(row: TalosPermissionRow): Promise<void> {
    const state = stateOf(row)
    if (state === null) return
    busy.value = row.id
    try {
        if (row.id === 'accessibility') {
            const { talosApriImpostazioniDaScheda } = await import('@/lib/tools/schedaComandi')
            await talosApriImpostazioniDaScheda('android.settings.ACCESSIBILITY_SETTINGS')
            return
        }
        if (row.id === 'notificationAccess') {
            await (await import('@/lib/device/notificationsBridge')).TalosNotificationsBridge.openSettings()
            return
        }
        if (row.id === 'bridge') {
            await (await import('@/router')).router.push({ name: 'settings-privilege' })
            return
        }
        if (talosPermissionAction(state) === 'settings') {
            await openTalosAppSettings(row.id === 'notifications' ? 'notifications' : 'app')
            return
        }
        if (row.id === 'microphone') await requestTalosMicrophone()
        if (row.id === 'notifications') await requestTalosNotifications()
        if (row.id === 'background') await requestTalosBatteryExemption()
        /*
         * ⭐ Le quattro si CHIEDONO col dialogo di sistema — un tocco — invece
         * di mandare la persona a cercare un interruttore. Le Impostazioni
         * restano per quando il dialogo non può più comparire, e quel caso lo
         * decide `talosPermissionAction` qui sopra, non un'ipotesi.
         */
        if (device.value.runtime[row.id] !== undefined) {
            await requestTalosRuntimePermission(row.id)
        }
        await refresh()
    } finally {
        busy.value = null
    }
}

onMounted(() => {
    void refresh()
    document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))

/**
 * §1-bis: il comando manuale — «sempre», per chi ha detto no o ha cambiato
 * idea. Non è una riga di `TalosPermissionRow`: quel tipo descrive i
 * permessi Android, e questo è un consenso app-side su una risorsa che
 * TALOS possiede già (batteria, calore), con un suo proprio stato a tre.
 */
const controller = useChatController()
const settings = useSettingsStore()
const toasts = useTalosMobileToasts()
const contentPreferences = ['library_access', 'memory_write_access', 'image_attachment_consent'] as const
const contentChoices = computed(() => [
    { value: 'allow', label: t('agentTools.alwaysAllow') },
    { value: 'ask', label: t('privacyPermissions.askFirst') },
    { value: 'deny', label: t('agentTools.neverAllow') },
])
const contentSaving = ref(false)
const contentSaveError = ref(false)
async function setContentPreference(key: typeof contentPreferences[number], value: string): Promise<void> {
    if (contentSaving.value || !['allow', 'ask', 'deny'].includes(value)) return
    contentSaving.value = true
    contentSaveError.value = false
    try {
        await settings.setShell({ [key]: value as 'allow' | 'ask' | 'deny' })
    } catch {
        contentSaveError.value = true
    } finally {
        contentSaving.value = false
    }
}
// `?? 'unset'`: uno store finto in un test che non conosce ancora questo
// campo non deve far cadere l'intera pagina — la riga tace col suo stato di
// partenza vero, non con un errore.
const localEngineProbeConsent = computed(() => settings.state.local_engine_probe?.consent ?? 'unset')
const localEngineProbeRunning = ref(false)
const localEngineProbeResult = ref<TalosLocalBackendQualification | null>(null)
/**
 * ⭐ A3 (01/10/2026): la frase dell'esito è la stessa dell'avviso automatico
 * (`talosLocalEngineProbeMessage`), calcolata quando l'esito arriva. Prima qui
 * «Fatto. … vanno più veloci con …» compariva anche senza nessun motore
 * misurato (A3-REG-03).
 */
const localEngineProbeMessage = ref<string | null>(null)
/** Vero solo dopo un tentativo reale che non ha trovato NESSUN modello sul disco. */
const localEngineProbeNoModel = ref(false)

/**
 * Il percorso da sondare: il modello locale scelto ADESSO se c'è, altrimenti
 * il primo che il telefono ha davvero sul disco — mai un percorso scritto a
 * mano, vedi `nothing-hardcoded-must-adapt`.
 *
 * «Il primo» è il primo che la chat offrirebbe (GGUF che sa parlare, come `localAdapter.ts`): sotto models/ ci sono anche
 * i file della dettatura (`tokens.txt`, `*.onnx`) e i proiettori, in un ordine che il disco non garantisce (09/12/2026).
 */
async function resolveLocalEngineProbePath(): Promise<string | null> {
    const active = controller.selectedProfile.value
    if (active?.provider === 'local') return active.model
    const { talosLocalInstalledModels } = await import('@/services/localEngine')
    const listing = await talosLocalInstalledModels()
    return talosOnlyModelFiles(listing.models).find((model) => model.conversational !== false)?.path ?? null
}

async function runLocalEngineProbeFromSettings(): Promise<void> {
    if (localEngineProbeRunning.value) return
    localEngineProbeRunning.value = true
    localEngineProbeResult.value = null
    localEngineProbeMessage.value = null
    try {
        const path = await resolveLocalEngineProbePath()
        if (!path) {
            localEngineProbeNoModel.value = true
            return
        }
        localEngineProbeNoModel.value = false
        const [
            { talosQualifyLocalBackend },
            { talosRunLocalEngineProbeAndEnsureGranted, talosLocalEngineProbeMessage },
        ] = await Promise.all([
            import('@/services/localEngine'),
            import('@/lib/localEngineProbeRun'),
        ])
        const esito = await talosRunLocalEngineProbeAndEnsureGranted(path, {
            qualify: talosQualifyLocalBackend,
            getConsent: () => localEngineProbeConsent.value,
            setConsent: (consent) => settings.setLocalEngineProbeConsent({ consent }),
        })
        localEngineProbeMessage.value = talosLocalEngineProbeMessage(esito, (key, params) => t(key, params))
        localEngineProbeResult.value = esito
    } catch {
        toasts.push({ message: t('rejectGeneric'), durationMs: 10000 })
    } finally {
        localEngineProbeRunning.value = false
    }
}
</script>

<template>
    <section data-testid="talos-settings-privacy" class="flex flex-col gap-3">
        <p class="flex items-start gap-2 text-xs leading-5 text-[var(--talos-muted)]">
            <ShieldCheck class="mt-0.5 size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
            {{ t('privacyPermissions.intro') }}
        </p>

        <section v-if="!onboarding" data-testid="privacy-content-preferences" class="rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel)] p-3">
            <h3 class="text-sm font-semibold">{{ t('privacyPermissions.contentTitle') }}</h3>
            <label v-for="key in contentPreferences" :key="key" class="mt-3 block">
                <span class="block text-xs font-medium">{{ t(`privacyPermissions.content.${key}.label`) }}</span>
                <TalosThemedSelect
                    :data-testid="`privacy-${key}`"
                    class="mt-2"
                    :model-value="settings.state.shell?.[key] ?? 'ask'"
                    :items="contentChoices"
                    :aria-label="t(`privacyPermissions.content.${key}.label`)"
                    :disabled="contentSaving"
                    @update:model-value="setContentPreference(key, $event)"
                />
                <span class="mt-1 block text-xs leading-5 text-[var(--talos-muted)]">{{ t(`privacyPermissions.content.${key}.body`) }}</span>
            </label>
            <p v-if="contentSaveError" data-testid="privacy-content-save-error" role="alert" class="mt-2 text-xs text-[var(--talos-danger)]">{{ t('privacyPermissions.contentSaveFailed') }}</p>
            <RouterLink :to="{ name: 'settings-privilege' }" data-testid="privacy-phone-control" class="talos-pressable mt-3 flex min-h-touch items-center text-sm text-[var(--talos-accent)]">{{ t('privilege.pageTitle') }}</RouterLink>
        </section>

        <div
            v-for="row in rows"
            :key="row.id"
            :data-permission-row="row.id"
            class="rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel)]/70 p-3"
            role="group"
            :aria-label="etichettaDellaRiga(row) ? `${rowTitle(row)}, ${etichettaDellaRiga(row)}` : rowTitle(row)"
        >
            <div class="flex items-center gap-2">
                <CircleCheck
                    v-if="stateOf(row) === 'granted' || row.kind === 'install'"
                    class="size-4 shrink-0 text-[var(--talos-success,#3f9d6b)]"
                    aria-hidden="true"
                />
                <CircleAlert
                    v-else-if="stateOf(row) === 'denied'"
                    class="size-4 shrink-0 text-[var(--talos-danger,#dc5b5b)]"
                    aria-hidden="true"
                />
                <CircleDashed v-else class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
                <span class="text-sm font-semibold text-[var(--talos-text)]">{{ rowTitle(row) }}</span>
                <!-- The state is TEXT, not colour alone: a badge nobody can read
                     is not a state, and a screen reader gets it from the group's
                     own label. -->
                <span
                    v-if="etichettaDellaRiga(row)"
                    class="ml-auto text-2xs uppercase tracking-wide text-[var(--talos-muted)]"
                    :aria-live="stateOf(row) ? 'polite' : undefined"
                >{{ etichettaDellaRiga(row) }}</span>
            </div>

            <p class="mt-1.5 text-xs leading-5 text-[var(--talos-muted)]">{{ rowPurpose(row) }}</p>

            <!-- Past a permanent denial the system dialog never opens again, so
                 the only honest button is the one that goes to the setting — with
                 the steps, because no API can deep-link a single toggle. -->
            <template v-if="stateOf(row) === 'denied'">
                <p class="mt-2 text-2xs leading-4 text-[var(--talos-muted)]">
                    {{ t('privacyPermissions.allowSteps', { permission: rowTitle(row) }) }}
                </p>
                <Button
                    type="button"
                    variant="outline"
                    data-testid="talos-permission-settings"
                    class="mt-2 min-h-touch w-full rounded-xl text-sm"
                    :disabled="busy === row.id"
                    @click="act(row)"
                >{{ t('privacyPermissions.openSystemSettings') }}</Button>
            </template>
            <Button
                v-else-if="stateOf(row) === 'not-enabled'"
                type="button"
                variant="outline"
                :data-testid="row.id === 'accessibility' ? 'talos-permission-accessibility-settings' : 'talos-permission-open'"
                class="mt-2 min-h-touch w-full rounded-xl text-sm"
                :disabled="busy === row.id"
                @click="act(row)"
            >{{ t(row.id === 'accessibility' ? 'privacyPermissions.openAccessibilitySettings' : row.id === 'bridge' ? 'privacyPermissions.openDeviceControl' : 'privacyPermissions.openSystemSettings') }}</Button>
            <Button
                v-else-if="stateOf(row) && talosPermissionAction(stateOf(row)!) === 'request'"
                type="button"
                variant="outline"
                data-testid="talos-permission-allow"
                class="mt-2 min-h-touch w-full rounded-xl text-sm"
                :disabled="busy === row.id"
                @click="act(row)"
            >{{ t('privacyPermissions.allow') }}</Button>

            <!--
                I passi che Android non sa fare da solo.

                Solo sotto la riga del background, solo finché serve, e solo per
                i produttori di cui abbiamo una fonte. Istruzioni e non
                scorciatoie: i nomi dei componenti OEM cambiano fra una versione
                e l'altra, e un collegamento profondo che atterra sulla
                schermata sbagliata è peggio di una frase che dice dove andare.
            -->
            <template v-if="row.id === 'background' && backgroundSteps.length">
                <p class="mt-2 text-2xs font-semibold uppercase tracking-wide text-[var(--talos-muted)]">
                    {{ t('privacyPermissions.makerStepsTitle') }}
                </p>
                <ol data-testid="talos-permission-maker-steps" class="mt-1 flex list-decimal flex-col gap-1 pl-4">
                    <li v-for="stepKey in backgroundSteps" :key="stepKey" class="text-2xs leading-4 text-[var(--talos-muted)]">
                        {{ t(stepKey) }}
                    </li>
                </ol>
            </template>
        </div>

        <!--
            §1-bis: il sondaggio GPU della 0.1.17.

            NON è una riga della macchina a stati sopra — niente scheda
            android, un suo consenso a tre. Stessa lingua visiva delle altre
            righe apposta: chi guarda questa pagina deve leggerla come «una
            in più», non come un elemento estraneo infilato in fondo.
        -->
        <div
            data-permission-row="local-engine-probe"
            class="rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel)]/70 p-3"
            role="group"
            :aria-label="`${t('privacyPermissions.localEngineProbe.title')}, ${t(`privacyPermissions.localEngineProbe.states.${localEngineProbeConsent}`)}`"
        >
            <div class="flex items-center gap-2">
                <CircleCheck
                    v-if="localEngineProbeConsent === 'granted'"
                    class="size-4 shrink-0 text-[var(--talos-success,#3f9d6b)]"
                    aria-hidden="true"
                />
                <CircleDashed v-else class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
                <span class="text-sm font-semibold text-[var(--talos-text)]">{{ t('privacyPermissions.localEngineProbe.title') }}</span>
                <span
                    class="ml-auto text-2xs uppercase tracking-wide text-[var(--talos-muted)]"
                    aria-live="polite"
                >{{ t(`privacyPermissions.localEngineProbe.states.${localEngineProbeConsent}`) }}</span>
            </div>

            <p class="mt-1.5 text-xs leading-5 text-[var(--talos-muted)]">{{ t('privacyPermissions.localEngineProbe.purpose') }}</p>
            <!-- §1-bis: «non mostrare più» non è un no mascherato, e lo dice
                 QUI — non nel badge di stato, che a larghezza telefono andava
                 a capo sopra il titolo (misurato sul Pad il 21/8). -->
            <p
                v-if="localEngineProbeConsent === 'declined'"
                class="mt-1 text-xs leading-5 text-[var(--talos-muted)]"
            >{{ t('privacyPermissions.localEngineProbe.declinedNote') }}</p>

            <!-- L'esito dell'ULTIMA corsa in questa sessione — mai «fatto» e
                 basta, vedi §1-bis: «la scheda deve mostrare stato e comando». -->
            <p
                v-if="localEngineProbeNoModel"
                data-testid="talos-local-engine-probe-no-model"
                class="mt-2 text-2xs leading-4 text-[var(--talos-muted)]"
            >{{ t('privacyPermissions.localEngineProbe.noModel') }}</p>
            <template v-else-if="localEngineProbeResult && localEngineProbeMessage">
                <p
                    data-testid="talos-local-engine-probe-result"
                    class="mt-2 text-2xs leading-4 text-[var(--talos-muted)]"
                >{{ localEngineProbeMessage }}</p>
                <p
                    v-if="localEngineProbeResult.ran
                        && (localEngineProbeResult.probedCpu || localEngineProbeResult.probedGpu
                            || localEngineProbeResult.probedNpu)
                        && (localEngineProbeResult.cpuInconclusive
                            || localEngineProbeResult.gpuInconclusive
                            || localEngineProbeResult.npuInconclusive)"
                    class="mt-1 text-2xs leading-4 text-[var(--talos-muted)]"
                >{{ t('privacyPermissions.localEngineProbe.resultInconclusive') }}</p>
            </template>

            <Button
                type="button"
                variant="outline"
                data-testid="talos-local-engine-probe-run"
                class="mt-2 min-h-touch w-full rounded-xl text-sm"
                :disabled="localEngineProbeRunning"
                @click="runLocalEngineProbeFromSettings"
            >{{ localEngineProbeRunning
                ? t('privacyPermissions.localEngineProbe.running')
                : t('privacyPermissions.localEngineProbe.runNow') }}</Button>
        </div>
    </section>
</template>
