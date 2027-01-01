<script setup lang="ts">
/**
 * F5 station — Doctor: honest, offline device readiness report. Every row is
 * a REAL probe (no invented tiers): platform, storage engine + persistence
 * state, speech recognizer, biometrics, share bridge, network reachability.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { useTalosI18n } from '@/i18n'
import { TabsContent } from 'reka-ui'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import TalosThemedTabs from '@/components/talos/ui/TalosThemedTabs.vue'
import {
    Activity, ChevronDown, CircleAlert, CircleCheck, CircleX, ClipboardCopy, Cpu,
    Clock, Gauge, Layers, ShieldCheck, Timer, Trash2,
} from '@lucide/vue'
import { Capacitor } from '@capacitor/core'
import { talosLocalEngineDoctorRows } from '@/services/localEngineDoctor'
import { talosKernelDoctorRows } from '@/services/kernelDoctor'
import { useChatController } from '@/stores/chatController'
import { useSettingsStore } from '@/stores/settings'
import { talosDictationDiagnostics } from '@/services/dictationDiagnostica'
import { talosPersonalVoiceDiagnostics } from '@/services/personalVoiceDiagnostica'
import { talosDatabaseLockFailure, talosDatabaseLockState } from '@/services/databaseProtection'
import { talosDeviceIssues, talosWithTimeout, type TalosDeviceIssue } from '@/lib/talosDeviceLog'
import { biometricUnlockAvailable } from '@/services/appLock'
import { ultimaCopiaDaParte } from '@/persistence/giornaleSuDisco'
import { writeTalosClipboardText } from '@/services/clipboard'
import {
    splitTalosDoctorRows,
    talosDoctorFoldLabel,
    talosLockDoctorRow,
    talosStorageDoctorRow,
} from '@/lib/diagnostics/doctorSections'
import { talosRememberView, talosRememberedView } from '@/lib/navigation/rememberedView'
import { buildTalosDiagnosticsReport } from '@/lib/diagnostics/diagnosticsReport'
import type { TalosLocalModelParityReport } from '@/lib/models/localModelParityDiagnostics'

interface DoctorRow {
    id: string
    label: string
    value: string
    ok: boolean
}

const controller = useChatController()
const settings = useSettingsStore()
const { t, locale } = useTalosI18n()

/**
 * Owner 2026-07-26: technical codes belong to whoever is debugging, not to
 * whoever is using the app. Off is what ships; on adds the code that names the
 * step that failed, right beside the plain sentence.
 *
 * It lives in Doctor rather than Appearance because this is the diagnostics
 * station — someone looking for it is already here, and someone who is not will
 * never trip over it by accident.
 */
function toggleDiagnostics(on: boolean): void {
    void settings.setShell({ debug_diagnostics: on })
    // Turning it off discards what was measured: otherwise the report says
    // `timingsRecorded: false` beside a list of sends, which contradicts itself.
    if (!on) controller.clearTraces()
}

const rows = ref<DoctorRow[]>([])
const scanning = ref(true)
const issues = ref<readonly TalosDeviceIssue[]>([])

/**
 * Three FIXED segments, sections collapsed inside them, one verdict on top.
 *
 * Owner 2026-07-26: "non voglio che sia troppo affollata". The research settled
 * the shape: a tab row that scrolls hides the very thing someone came here to
 * find, and NN/g document that expanding the FIRST item by default makes people
 * think the screen is only about that. So what stays open is what is
 * actionable — the failures — and everything that passed folds into one row.
 */
const activeSection = ref<string>(talosRememberedView('doctor') ?? 'status')

function chooseSection(section: string): void {
    activeSection.value = section
    talosRememberView('doctor', section)
}
const showPassing = ref(false)
const copied = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null
const copyError = ref<string | null>(null)
const localParity = ref<TalosLocalModelParityReport | null>(null)
const localParityRunning = ref(false)
const localParityError = ref<string | null>(null)

const verdict = computed(() => {
    if (rows.value.length === 0) return { ok: true, message: '' }
    const problems = rows.value.filter((row) => !row.ok).length
    if (problems === 0) {
        return {
            ok: true,
            message: t(rows.value.length === 1 ? 'doctor.checksPassedOne' : 'doctor.checksPassedMany', {
                count: rows.value.length,
            }),
        }
    }
    return {
        ok: false,
        message: t(problems === 1 ? 'doctor.problemsFoundOne' : 'doctor.problemsFoundMany', {
            count: problems,
        }),
    }
})
const split = computed(() => splitTalosDoctorRows(rows.value))

/** L'etichetta della piega. La regola, col perché, sta su `talosDoctorFoldLabel`. */
const etichettaPiega = computed(() => talosDoctorFoldLabel({
    problems: split.value.problems.length,
    passing: split.value.passing.length,
    open: showPassing.value,
}))
const traces = computed(() => controller.traces())
const buildId = computed(() => rows.value.find((row) => row.id === 'build')?.value ?? t('doctor.unknown'))
const selectedLocalModel = computed(() => {
    const model = controller.selectedProviderModel.value
    return model?.provider === 'local' ? model : null
})
const localParityMessage = computed(() => {
    const report = localParity.value
    if (!report) return ''
    const total = report.summary.passed + report.summary.failed + report.summary.skipped
    const suffix = report.verdict === 'compatible'
        ? 'Compatible'
        : report.verdict === 'incompatible' ? 'Incompatible' : 'Incomplete'
    return t(`doctor.localParity${suffix}`, { passed: report.summary.passed, total })
})

/** Five real generations can take minutes; this is never an automatic probe. */
/**
 * ⭐⭐⭐ QUALI MOTORI ENTRANO DAVVERO.
 *
 * ⛔ Non è il sondaggio della GPU e non lo sostituisce: quello chiede «è più
 * veloce?» e costa batteria e calore; questo chiede «entra?» e costa un
 * caricamento. Il 2026-09-10 il sondaggio rispondeva «già misurato su questo
 * telefono» mentre trenta strati su trenta giravano sulla CPU: due domande
 * diverse che sembravano una, e nessuna delle due rispondeva a questa.
 *
 * Il nativo che risponde esisteva da mesi, completo, e non lo chiamava nessuno.
 */
interface TalosSondaCaricamento {
    attempts: Array<{ library: string, loaded: boolean, registry?: string, deviceCount?: number }>
    error?: string
}

const backendLoad = ref<TalosSondaCaricamento | null>(null)
const backendLoadRunning = ref(false)
const backendLoadDone = ref(false)

/**
 * ⛔ Import PIGRO, come tutto ciò che questa schermata tocca del motore: il
 * grafo d'avvio ha 354 byte liberi su 623.000, e una schermata di diagnosi non
 * è ciò che si paga all'apertura dell'app.
 */
async function runBackendLoad(): Promise<void> {
    if (backendLoadRunning.value) return
    backendLoadRunning.value = true
    try {
        const { talosProbeBackendLoad } = await import('@/services/localEngine')
        backendLoad.value = await talosProbeBackendLoad()
        backendLoadDone.value = true
    } finally {
        backendLoadRunning.value = false
    }
}

/** Quanti sono entrati su quanti provati. `null` finché non si è chiesto. */
const backendLoadSummary = computed<{ entrati: number, provati: number } | null>(() => {
    const esito = backendLoad.value
    if (esito === null) return null
    return {
        entrati: esito.attempts.filter((tentativo) => tentativo.loaded).length,
        provati: esito.attempts.length,
    }
})

async function runLocalParity(): Promise<void> {
    const model = selectedLocalModel.value
    if (!model || localParityRunning.value) return
    localParityRunning.value = true
    localParity.value = null
    localParityError.value = null
    try {
        const { runTalosLocalModelParityDiagnostics } = await import(
            '@/services/localModelParityDiagnostics'
        )
        localParity.value = await runTalosLocalModelParityDiagnostics({ model })
    } catch (failure) {
        localParityError.value = failure instanceof Error && failure.message
            ? failure.message.slice(0, 120)
            : 'TALOS_LOCAL_PARITY_FAILED'
    } finally {
        localParityRunning.value = false
    }
}

/**
 * Always the WHOLE report, never just the open tab.
 *
 * A copy button that captures only the visible panel is exactly the
 * "content behind tabs gets missed" failure, promoted into a support pipeline.
 * The payload is built BEFORE the clipboard call and nothing is awaited in
 * between: on Android the web path needs the transient activation from the tap,
 * and an await can consume it. The native plugin, tried first, has no such
 * dependency.
 */
/**
 * ⭐ 8B-2 — il comando che misura i thread e RICORDA la scelta.
 *
 * Owner 2026-08-07: «metti il comando che misura 8b-2».
 *
 * Sta nel Doctor e non fra le impostazioni perché è una misura, non una
 * preferenza: produce numeri, e i numeri di questo dispositivo stanno qui.
 *
 * ⛔ Ed è un comando, non un avvio automatico: misurare **azzera la
 * conversazione in memoria** e costa qualche secondo per candidato. Chi lo
 * tocca sa cosa sta comprando; chi voleva solo scrivere un messaggio non deve
 * pagarlo a sua insaputa.
 */
const tuning = ref<{ running: boolean, summary: string | null, ok: boolean }>({
    running: false,
    summary: null,
    ok: false,
})

async function measureThreads(): Promise<void> {
    if (tuning.value.running) return
    tuning.value = { running: true, summary: null, ok: false }
    try {
        const [{ talosRunThreadTuning }, { talosLocalEngineStatus, talosLocalInstalledModels },
            { talosMeasureDevice }, { TALOS_APP_BUILD }] = await Promise.all([
            import('@/services/threadTuningRun'),
            import('@/services/localEngine'),
            import('@/services/deviceCapacity'),
            import('@/lib/appBuild'),
        ])
        const [stato, device, installati] = await Promise.all([
            talosLocalEngineStatus(),
            talosMeasureDevice(),
            talosLocalInstalledModels().catch(() => ({ models: [] })),
        ])
        /*
         * Serve un modello APERTO: la sonda misura questo modello su questo
         * dispositivo, e senza non c'è niente da misurare. Dirlo è meglio che
         * aprirne uno d'ufficio — sarebbero gigabyte caricati da un pulsante
         * che prometteva una misura.
         */
        const file = installati.models.find((candidate) => candidate.path === stato.loadedPath)
        if (!stato.loadedPath || !device?.cpuCores || !file) {
            tuning.value = {
                running: false,
                ok: false,
                summary: t('doctor.threadTuningNeedsModel'),
            }
            return
        }
        const esito = await talosRunThreadTuning({
            modelPath: file.path,
            modelBytes: file.bytes,
            modelModifiedAt: file.modifiedAt ?? 0,
            deviceModel: device.deviceModel,
            cpuCores: device.cpuCores,
            appBuild: TALOS_APP_BUILD,
        })
        tuning.value = { running: false, ok: esito.ok, summary: esito.summary }
        // La misura cambia le righe del motore: si rilegge, invece di lasciare
        // a schermo numeri che la misura ha appena smentito.
        await runScan()
    } catch (failure) {
        tuning.value = {
            running: false,
            ok: false,
            summary: failure instanceof Error ? failure.message : String(failure),
        }
    }
}

async function copyReport(): Promise<void> {
    copyError.value = null
    const report = buildTalosDiagnosticsReport({
        buildId: buildId.value,
        platform: Capacitor.isNativePlatform() ? Capacitor.getPlatform() : 'web',
        rows: rows.value,
        issues: issues.value,
        traces: traces.value,
        diagnosticsEnabled: settings.state.shell.debug_diagnostics === true,
        localModelParity: localParity.value,
    })
    const payload = JSON.stringify(report, null, 2)
    // Android's clipboard has no size limit of its own, but it crosses Binder,
    // whose transaction buffer is ~1MB SHARED across the process — an oversized
    // clip is an uncaught crash, not a graceful failure. A properly bounded
    // report lands in single-digit KB, so this ceiling should never be met; if
    // it is, that is the bug worth knowing about.
    if (payload.length > 64_000) {
        copyError.value = t('doctor.reportTooLarge')
        return
    }
    try {
        await writeTalosClipboardText(payload)
        copied.value = true
        // No toast of our own: from Android 13 the system shows its own
        // clipboard confirmation, and Android's docs ask apps not to double it.
        if (copyTimer !== null) clearTimeout(copyTimer)
        copyTimer = setTimeout(() => { copied.value = false }, 2_000)
    } catch {
        copyError.value = t('doctor.clipboardFailed')
    }
}

function millis(value: number): string {
    return value >= 1_000 ? `${(value / 1_000).toFixed(1)}s` : `${Math.round(value)}ms`
}

async function scan(): Promise<void> {
    scanning.value = true
    const collected: DoctorRow[] = []
    const native = Capacitor.isNativePlatform()
    collected.push({
        id: 'platform',
        label: t('doctor.platform'),
        value: native ? t('doctor.nativePlatform', { platform: Capacitor.getPlatform() }) : t('doctor.webPreview'),
        ok: true,
    })

    const storage = talosStorageDoctorRow({
        native,
        status: controller.chat.state.persistenceStatus,
        error: controller.chat.state.persistenceError,
    })
    // I-09: only shown when the lock did NOT fully engage. A healthy lock is
    // already implied by the rest of the screen, and this row exists to be
    // noticed — carrying it permanently would teach people to skip it.
    const lock = talosLockDoctorRow(talosDatabaseLockState(), talosDatabaseLockFailure())
    if (!lock.ok) collected.push({ ...lock, label: t('doctor.lock'), value: t('doctor.lockRecoveryRequired') })
    const storageStatus = controller.chat.state.persistenceStatus
    const storageError = controller.chat.state.persistenceError
    const storageHint = storageStatus !== 'error'
        ? ''
        : /No available connection for database/i.test(storageError ?? '')
            ? t('doctor.storageConnectionClosed')
            : /TALOS_(?:CHAT_)?DB_KEY_LOCKED/i.test(storageError ?? '')
                ? t('doctor.storageUnlockRequired')
                : /TALOS_DB_MIGRATION_UNREADABLE/i.test(storageError ?? '')
                    ? t('doctor.storageMigrationUnreadable')
                    : t('doctor.storageRetry')
    collected.push({
        ...storage,
        label: t('doctor.storage'),
        value: t('doctor.storageValue', {
            engine: t(native ? 'doctor.storageNative' : 'doctor.storageWeb'),
            status: t(`doctor.storage${storageStatus.charAt(0).toUpperCase()}${storageStatus.slice(1)}`),
            hint: storageHint,
        }),
    })
    const daParte = native ? await ultimaCopiaDaParte().catch(() => null) : null
    if (daParte) {
        collected.push({
            id: 'storage-kept',
            label: t('doctor.storageKept'),
            value: t('doctor.storageKeptValue', {
                date: new Intl.DateTimeFormat(locale.value, { dateStyle: 'long' }).format(daParte),
            }),
            ok: true,
        })
    }

    const dictation = await talosWithTimeout(talosDictationDiagnostics(), 12000, 'TALOS_DOCTOR_SPEECH').catch(() => null)
    // Owner deep-debug: the build stamp is its OWN row — the single fact that
    // tells us which APK is running (a stale build was the whole "bug in R2").
    collected.push({
        id: 'build',
        label: t('doctor.build'),
        value: dictation?.buildId ?? t('doctor.unknown'),
        ok: true,
    })
    collected.push({
        id: 'speech',
        label: t('doctor.speech'),
        value: dictation
            ? t('doctor.speechValue', {
                plugin: t(dictation.pluginLoaded ? 'doctor.loaded' : 'doctor.missing'),
                recognizer: t(dictation.available === null
                    ? 'doctor.unknown'
                    : dictation.available ? 'doctor.available' : 'doctor.unavailable'),
                error: dictation.error
                    ? ` · ${dictation.error}`
                    : settings.state.shell.debug_diagnostics ? ` · ${dictation.trace}` : '',
            })
            : t('doctor.probeFailed'),
        ok: Boolean(dictation?.pluginLoaded && dictation.available !== false && !dictation.error),
    })

    // Owner 24/8, terza segnalazione: voce personale codificata, anteprima
    // e chat mute — e finora nessuna riga qui ne parlava, solo `speech`
    // (riconoscimento). Vedi services/personalVoiceDiagnostica.ts per il
    // perché di ogni campo, incluso il diario delle ultime richieste.
    const voice = await talosWithTimeout(talosPersonalVoiceDiagnostics(), 12000, 'TALOS_DOCTOR_VOICE').catch(() => null)
    collected.push({
        id: 'voice',
        label: t('doctor.voice'),
        value: voice
            ? t('doctor.voiceValue', {
                plugin: t(voice.registered ? 'doctor.loaded' : 'doctor.missing'),
                model: voice.modelState ?? t('doctor.unknown'),
                profiles: `${voice.compatibleProfileCount}/${voice.profileCount}`,
                diario: voice.diario.length > 0 ? ` · ${voice.diario.join(' | ')}` : '',
                error: voice.failure ? ` · ${voice.failure}` : settings.state.shell.debug_diagnostics ? ` · ${voice.trace}` : '',
            })
            : t('doctor.probeFailed'),
        // ok resta vero anche senza un profilo pronto: "nessuna voce ancora
        // arruolata" non è un guasto, lo stesso principio della riga
        // "engine-model" — il valore già dice cosa manca.
        ok: Boolean(voice?.registered),
    })

    const biometric = await talosWithTimeout(biometricUnlockAvailable(), 5000, 'TALOS_DOCTOR_BIOMETRIC').catch(() => false)
    collected.push({
        id: 'biometrics',
        label: t('doctor.biometrics'),
        value: biometric ? t('doctor.available') : t('doctor.unavailableDevice'),
        ok: true,
    })

    let shareOk = false
    try {
        const { Share } = await talosWithTimeout(import('@capacitor/share'), 5000, 'TALOS_DOCTOR_SHARE')
        shareOk = (await talosWithTimeout(Share.canShare(), 5000, 'TALOS_DOCTOR_SHARE')).value
    } catch { shareOk = false }
    collected.push({
        id: 'share',
        label: t('doctor.share'),
        value: shareOk ? t('doctor.available') : t('doctor.unavailableShare'),
        ok: true,
    })

    collected.push({
        id: 'network',
        label: t('doctor.network'),
        value: navigator.onLine ? t('doctor.online') : t('doctor.offlineLocal'),
        ok: true,
    })

    /**
     * ⭐ Il motore locale, con tutto ciò che si misura da stamattina.
     *
     * Owner 2026-08-06: «dobbiamo espandere il doctor con funzioni diagnostiche
     * avanzate, soprattutto per i modelli locali». La prova che serviva era
     * arrivata poche ore prima dal suo registro: 111 secondi prima della prima
     * parola e 195 millisecondi ai giri successivi dello stesso invio. Tutti i
     * numeri per spiegarlo esistevano già e non erano leggibili da nessuna
     * parte — e una misura che nessuno può leggere è una misura non presa.
     *
     * In fondo e non in cima: chi apre il Doctor per un problema di rete o di
     * archivio non deve attraversare dodici righe sul motore. Chi lo apre per il
     * motore, invece, sa già cosa sta cercando.
     */
    for (const row of await talosLocalEngineDoctorRows().catch(() => [])) {
        collected.push({ id: row.id, label: t(row.labelKey), value: row.value, ok: row.ok })
    }

    /*
     * ⛔ IL KERNEL DEL CODICE — l'unico pezzo che non era MAI girato su un
     * telefono, e il commit che l'ha collegato lo dichiara: «NON VERIFICATO SU
     * DISPOSITIVO».
     *
     * Non prova il kernel: prova il CONFINE. Tutto il resto è TypeScript puro su
     * una porta iniettata e ha i suoi dodici file di prova in Node; qui si guarda
     * se il filesystem vero si comporta come `discoCapacitor` presume — e la
     * ricerca dice che su Android quell'API ha difetti dichiarati (`readdir` che
     * torna solo cartelle, `capacitor-plugins#1940`).
     *
     * ⛔ Le etichette passano dal dizionario, come ogni riga vicina. La prima
     * versione le scriveva in italiano dentro la sonda, con la scusa che
     * «descrive fatti misurati, e ha senso solo per chi la legge adesso» — ma
     * la sonda è **permanente**, sta nella piega che ogni persona può aprire, e
     * `Copia diagnostica` la spedisce dentro un rapporto condivisibile. A chi
     * usa l'app in inglese sarebbero arrivate quattro righe in italiano.
     *
     * ⇒ I VALORI invece restano crudi di proposito: sono cifre, oppure le
     * parole del tipo del kernel — `completo`, `presente`, `assente` — che sono
     * il **dato**. Tradurle nasconderebbe quale ramo ha risposto.
     */
    for (const row of await talosKernelDoctorRows().catch(() => [])) {
        collected.push({ id: row.id, label: t(row.labelKey), value: row.value, ok: row.ok })
    }

    /*
     * ⛔ L'agente: la catena, il piano, e il conto che ha fatto nascere A8.
     *
     * Owner 2026-08-07, direttiva permanente: ogni cosa nuova si aggancia al
     * Doctor. Qui serve piu' che altrove, perche' le regole del piano e della
     * trifecta sono INVISIBILI quando funzionano — si notano solo quando
     * sbagliano, e a quel punto non c'e' modo di sapere perche'.
     *
     * I valori possono essere chiavi di traduzione (`doctor.agent.*`) oppure
     * numeri gia' pronti: `t()` su una stringa che non e' una chiave
     * restituisce la stringa, quindi la stessa riga serve entrambi i casi.
     */
    const { talosAgentPlanDoctorRows } = await import('@/services/agentPlanDoctor')
    const agente = await talosAgentPlanDoctorRows({
        sessionId: controller.chat.activeSession.value?.id ?? null,
        scope: settings.state.shell?.plan_scope ?? 'turn',
    }).catch(() => [])
    for (const row of agente) {
        collected.push({ id: row.id, label: t(row.labelKey), value: t(row.value), ok: row.ok })
    }

    rows.value = collected
    issues.value = talosDeviceIssues()
}

/**
 * The switch and the issue log now live inside the scanned area, so a scan that
 * never settles would take them with it. `finally`, always: a probe that throws
 * must cost its own row, not the whole station.
 */
async function runScan(): Promise<void> {
    try {
        await scan()
    }
    /*
     * ⛔⛔ IL `catch` MANCAVA, e il commento qui sopra prometteva già che ci
     * fosse: «una sonda che lancia deve costare la sua riga, non tutta la
     * stazione». `try/finally` senza `catch` NON ferma il lancio — spegne la
     * rotellina e rilancia.
     *
     * Conseguenza misurata: `scan()` cade a metà, `rows` non viene mai
     * assegnato, e la Diagnostica resta **vuota e muta**. La stazione il cui
     * mestiere è dirti cosa non va diventa l'unica che non lo dice.
     *
     * Trovato il 2026-08-10 dalle rejection della suite (compito #57): sei da
     * questo file, tutte `Cannot read properties of undefined (reading
     * 'value')` dentro `scan`, tutte cadute nel vuoto perché nessuno aspettava
     * la promessa di `onMounted`.
     *
     * ⇒ Il guasto diventa una RIGA, con il suo motivo dentro. Le righe già
     * raccolte restano: mezza diagnosi con un guasto dichiarato è più utile di
     * una schermata bianca.
     */
    catch (guasto: unknown) {
        const motivo = guasto instanceof Error && guasto.message ? guasto.message : String(guasto)
        rows.value = [
            ...rows.value,
            {
                id: 'doctor-scan-failed',
                label: t('doctor.scanFailedLabel'),
                value: motivo.slice(0, 160),
                ok: false,
            },
        ]
    }
    finally {
        scanning.value = false
    }
}

onMounted(runScan)
onBeforeUnmount(() => { if (copyTimer !== null) clearTimeout(copyTimer) })
</script>

<template>
    <div class="doctor flex min-h-full flex-col gap-3.5 px-[var(--talos-space-page)] pb-[max(var(--talos-space-page),env(safe-area-inset-bottom))] pt-[var(--talos-space-section)]" data-testid="talos-doctor-screen">
        <TalosMobilePageHeader :title="t('navigation.doctor')" />

        <div v-if="scanning" role="status" class="summary">
            <span class="icon"><Activity aria-hidden="true" class="animate-pulse" /></span>
            <h2>{{ t('doctor.scanning') }}</h2>
        </div>

        <div
            v-else-if="verdict.message"
            data-testid="talos-doctor-verdict"
            role="status"
            class="summary"
            :class="{ attention: !verdict.ok }"
        >
            <span class="icon">
                <CircleCheck v-if="verdict.ok" aria-hidden="true" />
                <CircleAlert v-else aria-hidden="true" />
            </span>
            <div>
                <span class="note">{{ t('doctor.intro') }}</span>
                <h2>{{ verdict.message }}</h2>
            </div>
        </div>

        <TalosThemedTabs
            v-if="!scanning"
            class="flex min-w-0 flex-col gap-3"
            surface="doctor"
            :model-value="activeSection"
            :aria-label="t('doctor.diagnosticsSections')"
            @update:model-value="chooseSection"
        >
            <!-- STATUS -->
            <TabsContent value="status" class="talos-motion-tab-panel flex flex-col gap-3 outline-none">
                <ul v-if="split.problems.length" class="flex flex-col gap-3">
                    <li
                        v-for="row in split.problems"
                        :key="row.id"
                        data-testid="talos-doctor-row"
                        :data-doctor-id="row.id"
                        class="card details attention"
                    >
                        <span class="icon">
                            <Activity v-if="row.id === 'doctor-scan-failed'" aria-hidden="true" />
                            <CircleX v-else aria-hidden="true" />
                        </span>
                        <div>
                            <h3>{{ row.label }}</h3>
                            <p class="note">{{ row.value }}</p>
                        </div>
                    </li>
                </ul>

                <div v-if="split.passing.length" class="card passing">
                    <h3>
                        <button
                            type="button"
                            data-testid="talos-doctor-passing-toggle"
                            :aria-expanded="showPassing"
                            aria-controls="talos-doctor-passing"
                            class="talos-pressable flex min-h-touch w-full items-center gap-2.5 py-1 text-left text-md"
                            @click="showPassing = !showPassing"
                        >
                            <CircleCheck class="size-5 shrink-0 text-[var(--talos-success)]" aria-hidden="true" />
                            {{ t(etichettaPiega.key, { count: etichettaPiega.count ?? 0 }) }}
                            <ChevronDown class="ml-auto size-5 shrink-0 motion-safe:transition-transform" :class="{ 'rotate-180': showPassing }" aria-hidden="true" />
                        </button>
                    </h3>
                    <ul v-show="showPassing" id="talos-doctor-passing" class="divide-y divide-[var(--talos-border)] border-t border-[var(--talos-border)]">
                        <li
                            v-for="row in split.passing"
                            :key="row.id"
                            data-testid="talos-doctor-row"
                            :data-doctor-id="row.id"
                            class="py-2.5"
                        >
                            <span>{{ row.label }}</span>
                            <p class="note">{{ row.value }}</p>
                        </li>
                    </ul>
                </div>

            </TabsContent>

            <!-- DATA -->
            <TabsContent value="data" class="talos-motion-tab-panel flex flex-col gap-3 outline-none">
                <section
                    v-if="!settings.state.shell.debug_diagnostics || !traces.length"
                    :data-testid="settings.state.shell.debug_diagnostics ? 'talos-doctor-no-sends' : 'talos-doctor-timings-off'"
                    class="card empty"
                >
                    <span class="icon"><Timer aria-hidden="true" /></span>
                    <h3>{{ t(settings.state.shell.debug_diagnostics ? 'doctor.noSendsTitle' : 'doctor.timingsOffTitle') }}</h3>
                    <p class="note">{{ t(settings.state.shell.debug_diagnostics ? 'doctor.noSends' : 'doctor.timingsOff') }}</p>
                </section>
                <template v-else>
                    <div
                        v-for="(trace, index) in traces"
                        :key="index"
                        data-testid="talos-doctor-trace"
                        class="card"
                    >
                        <div class="details">
                            <span class="icon"><Timer aria-hidden="true" /></span>
                            <div>
                                <h3>{{ millis(trace.clockSuspect && trace.wallDurationMs !== null ? trace.wallDurationMs : trace.durationMs) }}</h3>
                                <p class="note">{{ trace.provider }} · {{ trace.model }}</p>
                                <p v-if="trace.outcome !== 'ok'" class="text-xsm text-[var(--talos-danger)]">{{ trace.outcome }}</p>
                            </div>
                        </div>
                        <!-- The device slept, or the clock was corrected: this
                             duration is not a measurement. Saying so beats a
                             confident wrong number. -->
                        <p v-if="trace.clockSuspect" class="note rounded-xl bg-[var(--talos-active)] p-3">
                            {{ t('doctor.clocksDisagree') }}
                        </p>
                        <ul class="flex flex-col gap-3">
                            <li v-for="(round, roundIndex) in trace.rounds" :key="roundIndex" class="rounded-xl bg-[var(--talos-active)] p-3">
                                <div class="flex flex-col gap-1 text-xsm">
                                    <strong class="text-md">{{ t('doctor.round', { count: roundIndex + 1, duration: millis(round.durationMs) }) }}</strong>
                                    <span v-if="round.timeToFirstChunkMs !== null" class="text-[var(--talos-muted)]">
                                        {{ t('doctor.firstWord', { duration: millis(round.timeToFirstChunkMs) }) }}
                                    </span>
                                </div>
                                <div v-if="round.tools.length" class="mt-1 flex flex-col gap-0.5">
                                    <div v-for="(tool, toolIndex) in round.tools" :key="toolIndex" class="note">
                                        <span class="font-mono">
                                            {{ tool.ok ? '+' : 'x' }} {{ tool.name }} · {{ millis(tool.durationMs) }}<template v-if="tool.errorCode"> · {{ tool.errorCode }}</template>
                                        </span>
                                        <p v-if="tool.waitedForConsentMs" data-testid="talos-doctor-wait" class="my-1 flex items-center gap-2 text-[var(--talos-link)]">
                                            <Clock class="size-4 shrink-0" aria-hidden="true" />
                                            {{ t('doctor.waitingForYou', { duration: millis(tool.waitedForConsentMs) }) }}
                                        </p>
                                    </div>
                                    <!-- The diagnosis the owner is after: "one
                                         after another" means his provider asked
                                         for one tool per turn, so the
                                         concurrency has nothing to work with. -->
                                    <span class="text-xsm" :class="round.parallel ? 'text-[var(--talos-success,#3f9d6b)]' : 'text-[var(--talos-muted)]'">
                                        {{ t(round.tools.length === 1 ? 'doctor.callCountOne' : 'doctor.callCountMany', { count: round.tools.length }) }}<template v-if="round.tools.length > 1">, {{ t(round.parallel ? 'doctor.runTogether' : 'doctor.oneAfterAnother') }}</template>
                                    </span>
                                </div>
                            </li>
                        </ul>
                    </div>
                    <button
                        type="button"
                        class="talos-pressable action"
                        @click="controller.clearTraces()"
                    >
                        <Trash2 class="size-4 shrink-0" aria-hidden="true" />
                        {{ t('doctor.clearTimings') }}
                    </button>
                </template>
            </TabsContent>

            <!-- ADVANCED -->
            <TabsContent value="advanced" class="talos-motion-tab-panel flex flex-col gap-3 outline-none">
                <div class="card">
                    <div class="flex items-center justify-between gap-3">
                        <h3>{{ t('doctor.showTechnicalDetail') }}</h3>
                        <TalosThemedSwitch
                            data-testid="talos-debug-diagnostics"
                            :aria-label="t('doctor.showTechnicalDetailAria')"
                            aria-describedby="talos-doctor-timing-warning"
                            :model-value="settings.state.shell.debug_diagnostics"
                            @update:model-value="toggleDiagnostics"
                            @click.stop
                        />
                    </div>
                    <p id="talos-doctor-timing-warning" class="note">{{ t('doctor.technicalDetailBody') }}</p>
                </div>

                <div class="probes" :class="{ paired: selectedLocalModel }">
                    <section class="card" data-testid="talos-doctor-backend-load">
                        <div class="details items-center">
                            <span class="icon"><Layers aria-hidden="true" /></span>
                            <h3>{{ t('doctor.backendLoadTitle') }}</h3>
                        </div>
                        <p class="note">{{ t('doctor.backendLoadBody') }}</p>
                        <button
                            type="button"
                            data-testid="talos-doctor-backend-load-run"
                            :disabled="backendLoadRunning"
                            class="talos-pressable action"
                            @click="runBackendLoad"
                        >
                            {{ t(backendLoadRunning ? 'doctor.backendLoadRunning' : 'doctor.backendLoadRun') }}
                        </button>
                        <p
                            v-if="backendLoadDone"
                            data-testid="talos-doctor-backend-load-result"
                            role="status"
                            class="mt-2 text-xsm leading-normal text-[var(--talos-text)]"
                        >
                            {{ backendLoadSummary === null
                                ? t('doctor.backendLoadNone')
                                : t('doctor.backendLoadResult', {
                                    entrati: String(backendLoadSummary.entrati),
                                    provati: String(backendLoadSummary.provati),
                                }) }}
                        </p>
                        <!--
                            ⛔ L'elenco per nome, non solo il conteggio: «due su nove»
                            non dice QUALE manca, ed è esattamente la domanda per cui
                            questa sonda esiste.
                        -->
                        <ul v-if="backendLoad" class="results">
                            <li v-for="tentativo in backendLoad.attempts" :key="tentativo.library">
                                <span class="font-mono">{{ tentativo.library }}</span>
                                <strong :class="tentativo.loaded ? 'text-[var(--talos-success)]' : 'text-[var(--talos-danger)]'">
                                    {{ t(tentativo.loaded ? 'doctor.loaded' : 'doctor.notLoaded') }}
                                    <template v-if="tentativo.deviceCount !== undefined"> · {{ tentativo.deviceCount }}</template>
                                </strong>
                            </li>
                        </ul>
                    </section>

                    <section v-if="selectedLocalModel" class="card" data-testid="talos-doctor-local-parity">
                        <div class="details">
                            <span class="icon"><Cpu aria-hidden="true" /></span>
                            <div>
                                <h3>{{ t('doctor.localParityTitle') }}</h3>
                                <p class="note">{{ selectedLocalModel.displayName }}</p>
                            </div>
                        </div>
                        <p class="note">{{ t('doctor.localParityBody') }}</p>
                        <button
                            type="button"
                            data-testid="talos-doctor-local-parity-run"
                            :disabled="localParityRunning"
                            class="talos-pressable action"
                            @click="runLocalParity"
                        >
                            {{ t(localParityRunning ? 'doctor.localParityRunning' : 'doctor.localParityRun') }}
                        </button>

                        <div
                            v-if="localParity"
                            data-testid="talos-doctor-local-parity-result"
                            role="status"
                            class="mt-3 border-t border-[var(--talos-border)] pt-2"
                        >
                            <p
                                class="flex items-center gap-2 text-xs font-semibold"
                                :class="localParity.verdict === 'compatible'
                                    ? 'text-[var(--talos-success)]'
                                    : localParity.verdict === 'incompatible'
                                        ? 'text-[var(--talos-danger)]'
                                        : 'text-[var(--talos-muted)]'"
                            >
                                <CircleCheck v-if="localParity.verdict === 'compatible'" class="size-4" aria-hidden="true" />
                                <CircleX v-else class="size-4" aria-hidden="true" />
                                {{ localParityMessage }}
                            </p>
                            <p
                                data-testid="talos-doctor-local-parity-transport"
                                class="mt-1 text-xsm text-[var(--talos-muted)]"
                            >
                                {{ t('doctor.localParityTransportLabel') }}:
                                {{ t(`doctor.localParityTransport.${localParity.toolTransport}`) }}
                            </p>
                            <!--
                                ⛔⛔ SE LE RICHIESTE DI QUESTO MODELLO SI POSSONO TENERE.
                                Misurato sul Pad l'11/09/2026: alla domanda «Come ti
                                chiami», Llama-3.2-3B ha scaricato sei documenti della
                                Libreria e ha chiesto di aprire una pagina web. Il log
                                della stessa generazione diceva `grammatica: no`: per
                                quel modello llama.cpp non produce nessuna grammatica,
                                e niente tiene a freno cio' che chiede.

                                ⛔ Fino a stasera questa differenza non si vedeva da
                                nessuna parte: `supportsToolCalls` dice «si» per
                                questo modello e per gemma-4 allo stesso modo. Una
                                riga sola, accanto a quella del trasporto, perche' e'
                                la stessa domanda — COME parla questo modello agli
                                attrezzi — e non merita un riquadro suo.
                            -->
                            <p
                                data-testid="talos-doctor-local-parity-grammar"
                                class="mt-1 text-xsm leading-normal"
                                :class="localParity.templateCapabilities?.grammarForTools
                                    ? 'text-[var(--talos-muted)]'
                                    : 'text-[var(--talos-danger)]'"
                            >
                                {{ localParity.templateCapabilities?.grammarForTools
                                    ? t('doctor.localParityGrammarHeld')
                                    : t('doctor.localParityGrammarLoose') }}
                            </p>
                            <!--
                                ⭐⭐⭐ E SE IL SUO RAGIONAMENTO SI PUO' SPEGNERE.
                                ⛔ Non «questo modello ragiona» — quello e' gia'
                                detto altrove, e per LFM2 llama.cpp lo dichiara vero
                                senza guardare il file. Questa riga dice se
                                l'interruttore ESISTE su questo template, e vale
                                quanto una misura: sul Pad, LFM2.5 spende ~130 token
                                di ragionamento prima di ogni risposta, cioe' 7,6
                                secondi in cui la persona non legge niente.
                            -->
                            <p
                                data-testid="talos-doctor-local-parity-thinking"
                                class="mt-1 text-xsm leading-normal text-[var(--talos-muted)]"
                            >
                                {{ localParity.templateCapabilities?.thinkingCanBeDisabled
                                    ? t('doctor.localParityThinkingOptional')
                                    : t('doctor.localParityThinkingAlways') }}
                            </p>
                            <ul class="results mt-2">
                                <li v-for="entry in localParity.checks" :key="entry.id">
                                    <span>{{ t(`doctor.localParityChecks.${entry.id}`) }}</span>
                                    <strong :class="{ 'text-[var(--talos-danger)]': entry.status === 'fail' }">
                                        {{ t(entry.status === 'pass' ? 'doctor.checkPassed' : entry.status === 'fail' ? 'doctor.checkFailed' : 'doctor.checkSkipped') }}
                                        <template v-if="entry.status !== 'skipped'"> · {{ millis(entry.durationMs) }}</template>
                                    </strong>
                                </li>
                            </ul>
                        </div>
                        <p v-if="localParityError" role="alert" class="mt-2 text-xsm text-[var(--talos-danger)]">
                            {{ t('doctor.localParityError', { code: localParityError }) }}
                        </p>
                    </section>

                </div>

                <!-- F5.1: recent device issues (fenced timeouts, swallowed native
                     errors) — the evidence channel for device-only failures. -->
                <section v-if="issues.length" class="card">
                    <h3>{{ t('doctor.recentIssues') }}</h3>
                    <ul class="flex flex-col gap-1">
                        <li
                            v-for="(issue, index) in issues"
                            :key="index"
                            data-testid="talos-doctor-issue"
                            class="border-t border-[var(--talos-border)] pt-2 text-xsm"
                        >
                            <!-- The repeat count is the difference between "it
                                 happened" and "it is happening thirty times a
                                 minute", and that is usually the diagnosis. -->
                            <strong>{{ issue.tag }}</strong> · {{ issue.at.slice(11, 19) }}<template v-if="issue.count > 1"> · ×{{ issue.count }}</template>
                            <p class="note">{{ issue.detail }}</p>
                        </li>
                    </ul>
                </section>

                <p class="px-1 font-mono text-xsm text-[var(--talos-muted)]">{{ t('doctor.buildLabel', { build: buildId }) }}</p>
            </TabsContent>
        </TalosThemedTabs>

        <footer class="utilities">
            <section class="card">
                <div class="details">
                    <span class="icon"><ShieldCheck aria-hidden="true" /></span>
                    <div>
                        <h3>{{ t('doctor.fullReport') }}</h3>
                        <p id="talos-doctor-privacy" class="note">{{ t('doctor.reportPrivacy') }}</p>
                    </div>
                </div>
                <button
                    type="button"
                    data-testid="talos-doctor-copy"
                    class="talos-pressable action primary"
                    aria-describedby="talos-doctor-privacy"
                    @click="copyReport"
                >
                    <CircleCheck v-if="copied && !copyError" class="size-4 shrink-0" aria-hidden="true" />
                    <ClipboardCopy v-else class="size-4 shrink-0" aria-hidden="true" />
                    {{ copied && !copyError ? t('common.copied') : t('doctor.copyDiagnostics') }}
                </button>
                <p aria-live="polite" class="sr-only">{{ copied && !copyError ? t('doctor.diagnosticsCopied') : '' }}</p>
                <p v-if="copyError" role="alert" class="text-xsm text-[var(--talos-danger)]">{{ copyError }}</p>
            </section>
            <section class="card">
                <div class="details">
                    <span class="icon"><Gauge aria-hidden="true" /></span>
                    <div>
                        <h3>{{ t('doctor.performance') }}</h3>
                        <p id="talos-doctor-measurement" class="note">{{ t('doctor.threadTuningHint') }}</p>
                    </div>
                </div>
                <button
                    type="button"
                    data-testid="talos-doctor-tune-threads"
                    :disabled="tuning.running"
                    class="talos-pressable action"
                    aria-describedby="talos-doctor-measurement"
                    @click="measureThreads"
                >
                    {{ tuning.running ? t('doctor.threadTuningRunning') : t('doctor.threadTuning') }}
                </button>
                <p
                    v-if="tuning.summary"
                    data-testid="talos-doctor-tune-threads-result"
                    role="status"
                    class="text-xsm"
                    :class="{ 'text-[var(--talos-danger)]': !tuning.ok }"
                >{{ tuning.summary }}</p>
            </section>
        </footer>
    </div>
</template>

<style scoped src="./doctorViews.css"></style>
