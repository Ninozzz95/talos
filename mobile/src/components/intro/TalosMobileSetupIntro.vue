<script setup lang="ts">
import { computed, defineAsyncComponent, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useTalosI18n } from '@/i18n'
import { talosErrorCode } from '@/i18n/uiErrors'
import {
    ArrowLeft, ArrowRight, Brain, Check, ChevronDown, CircleCheck, Cpu,
    Files, Hand, Info, MessagesSquare, Mic, ShieldAlert, ShieldCheck, Smartphone, Sparkles,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import TalosMobileSettingsLanguagePanel from '@/components/talos/settings/TalosMobileSettingsLanguagePanel.vue'
import { TALOS_SETUP_STEPS, talosSetupProgress, type TalosSetupStepId } from '@/lib/onboarding/setupProgress'
import { TALOS_AZIONI_GOVERNATE } from '@/lib/tools/toolControlCatalog'
import { talosBackgroundExtraSteps } from '@/lib/permissions/permissionRows'
import { readTalosDeviceState, requestTalosBatteryExemption } from '@/services/devicePermissions'
import { TALOS_INTRO_LANGUAGE_PAGE_ENABLED } from '@/lib/localizationPolicy'
import { TALOS_MOBILE_INTRO_KEY } from '@/lib/introInjection'
import { TALOS_DISPLAY_NAME_MEMORY_ID } from '@/services/profileMemory'
import { useTalosAccountStore } from '@/stores/account'
import { useChatController } from '@/stores/chatController'
import { useSettingsStore } from '@/stores/settings'
import TalosToolPermissionsBoard from '@/components/talos/permissions/TalosToolPermissionsBoard.vue'
import {
    TALOS_DEFAULT_TOOL_PERMISSIONS,
    type TalosToolPermissions,
} from '@/lib/tools/permissionTypes'
import type { TalosMobileIntroOutcome } from '@/stores/settings'

const props = withDefaults(defineProps<{ replay?: boolean }>(), {
    replay: false,
})
const emit = defineEmits<{ close: [outcome: TalosMobileIntroOutcome] }>()
const { t } = useTalosI18n()
const introState = inject(TALOS_MOBILE_INTRO_KEY, null)

const TalosMobileAppLockModal = defineAsyncComponent(
    () => import('@/components/talos/settings/TalosMobileAppLockModal.vue'),
)
const TalosMobileProviderRuntimePanel = defineAsyncComponent(
    () => import('@/components/talos/models/TalosMobileProviderRuntimePanel.vue'),
)
/*
 * ⛔ Pigro come il pannello dei provider, e per lo stesso motivo: interroga il
 * telefono sullo stato di dieci permessi, e quel lavoro non deve pesare
 * sull'avvio di chi non arriva mai all'ultimo passo. Il tetto del bundle
 * iniziale ha 2.115 byte liberi.
 */
const TalosMobileSettingsPrivacyPanel = defineAsyncComponent(
    () => import('@/components/talos/settings/TalosMobileSettingsPrivacyPanel.vue'),
)

const settings = useSettingsStore()
const account = useTalosAccountStore()
const controller = useChatController()
const root = ref<HTMLElement | null>(null)
const pinModalOpen = ref(false)
const protectionError = ref<string | null>(null)
const arming = ref(false)
const identitySaving = ref(false)
const identityError = ref<string | null>(null)
const identityMemorySynced = ref(false)
const nameDraft = ref(account.state.display_name)

const pinSet = computed(() => settings.state.security.app_lock_enabled === true)
const modelReady = computed(() => Object.values(controller.secrets).some(Boolean))
/**
 * Se il telefono ha smesso di sospendere TALOS.
 *
 * Riletto a ogni ritorno in primo piano, perche la scelta si fa in una
 * schermata di SISTEMA: l unico modo onesto di sapere com e andata e chiedere
 * di nuovo quando si torna. E su ColorOS l impostazione si riazzera da sola.
 */
const backgroundReady = ref(false)
async function readBackground(): Promise<void> {
    const state = await readTalosDeviceState()
    backgroundReady.value = state.batteryExempt
    maker.value = { manufacturer: state.manufacturer, brand: state.brand }
}
function onVisible(): void {
    if (document.visibilityState === 'visible') void readBackground()
}

/**
 * Se la persona ha DECISO cosa TALOS puo fare da solo.
 *
 * Non «e diverso dal predefinito»: il magazzino tiene l elenco delle azioni
 * scelte, separato dai valori. «Chiedimelo sempre» e una risposta legittima e
 * va registrata come tale, altrimenti chi sceglie la prudenza non finirebbe mai
 * questo passo.
 */
/*
 * ⛔ Sui poteri GOVERNATI, non sul vocabolario: una parola nuova che nessun
 * attrezzo dichiara non deve far tornare incompleto un passo gia fatto. Vedi
 * `TALOS_AZIONI_GOVERNATE`.
 */
const autonomyChosen = computed(() => TALOS_AZIONI_GOVERNATE
    .every((action) => settings.state.tools_chosen.includes(action)))

const progress = computed(() => talosSetupProgress({
    identitySet: identityMemorySynced.value,
    pinSet: pinSet.value,
    modelReady: modelReady.value,
    autonomyChosen: autonomyChosen.value,
    backgroundReady: backgroundReady.value,
}))

const decidingAutonomy = ref(false)
const autonomyFailed = ref(false)
/**
 * La scelta vive QUI finche' non si preme avanti.
 *
 * Owner 2026-08-06: i permessi dei tool si impostano «in one shot al primo
 * accesso». Salvare a ogni tocco significherebbe scrivere tre volte per una
 * decisione sola, e — peggio — registrare come SCELTO qualcosa che era solo un
 * passaggio del dito: la differenza fra una preferenza e un valore ereditato e'
 * l'unica cosa che permette all'app di aggiornare i suoi default senza
 * calpestare chi ha deciso davvero.
 */
const toolPermissions = ref<TalosToolPermissions>({ ...TALOS_DEFAULT_TOOL_PERMISSIONS })

/**
 * ⛔⛔⭐ QUALI AZIONI LA PERSONA HA DAVVERO TOCCATO — e perche' senza questo
 * insieme l'introduzione disarmava la difesa che le sta sotto.
 *
 * ## Il difetto, trovato leggendo il 2026-08-09
 *
 * Questo passo scriveva TUTTI E TRE i valori premendo «avanti», anche a
 * interruttori mai sfiorati. E `setToolPermissions` registra come SCELTA ogni
 * azione che riceve — giustamente: toccare un permesso e' sceglierlo.
 *
 * ⇒ Chiunque attraversasse l'introduzione, anche solo premendo avanti, usciva
 * con tutte e tre le azioni marcate «scelte». Da quel momento
 * `talosEffectiveToolPermissions` — la regola che dice «un valore che nessuno ha
 * scelto e' il default di OGGI, non quello del giorno dell'installazione» — non
 * poteva piu' raggiungerlo. Il meccanismo costruito apposta per non congelare i
 * default veniva disarmato dalla prima schermata che la persona vede.
 *
 * ⛔ Ed e' il difetto peggiore possibile qui, perche' congela il default del
 * giorno dell'installazione: chi ha l'app da piu' tempo resta sui valori piu'
 * larghi, e non lo sa. Owner, 2026-08-08, misurando la SUA installazione:
 * `tools: { read: allow, write: allow, outbound: allow }`.
 *
 * ## ⛔ E perche' NON si guarda se il valore e' CAMBIATO
 *
 * Ci ho provato, e il test l'ha bocciato in trenta secondi: chi tocca
 * «Chiedimelo sempre» quando gia' dice «chiedimelo» non produce nessuna
 * differenza — eppure ha deciso, e la prudenza e' una risposta legittima quanto
 * il permesso. Guardare il valore avrebbe tolto la scelta proprio a chi sceglie
 * la cautela.
 *
 * ⇒ Il discrimine e' il GESTO sulla scheda, non il valore che ne esce. La
 * scheda presenta i tre permessi come UNA decisione — «la pagina decide tutti i
 * permessi in un colpo» — quindi toccarla decide per tutti e tre, e non toccarla
 * non decide niente.
 */
const haDecisoAutonomia = ref(false)

// The preview follows the draft. Only the settings store can tell us what
// stayed enabled after the user came back from a later step.
const grantsAll = computed(() => haDecisoAutonomia.value
    && TALOS_AZIONI_GOVERNATE.every(action => toolPermissions.value[action] === 'allow'))
// The warning reserves space above Next. Keep the triggering control in
// the remaining viewport, including when the last individual radio changed.
watch(grantsAll, () => {
    const active = document.activeElement
    if (active instanceof HTMLElement && root.value?.contains(active) && active.closest('.setup-rules')) {
        active.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
}, { flush: 'post' })

const enabledExtras = computed(() => [
    settings.state.shell?.library_context_enabled,
    settings.state.agent_tools?.library_context_policy_update,
    settings.state.agent_tools?.device_screen_drive,
].filter(Boolean).length)
const consequence = computed(() => {
    if (grantsAll.value && enabledExtras.value < 3) return t('b20Intro.grant')
    const rules = haDecisoAutonomia.value ? t('b20Intro.rules') : t('b20Intro.untouched')
    if (enabledExtras.value === 3) return `${rules} ${t('b20Intro.active')}`
    if (enabledExtras.value && haDecisoAutonomia.value) return `${rules} ${t('b20Intro.partial')}`
    return rules
})

const index = ref(0)
/**
 * ⛔ LA LINGUA VIENE PRIMA DELLA STORIA, ed è giusto così.
 *
 * Owner 2026-08-16, correggendomi mentre stavo invertendo l'ordine: la storia
 * **va letta nella lingua giusta**. Metterla per prima significherebbe far
 * leggere a qualcuno otto paragrafi in una lingua che non ha scelto, e poi
 * chiedergli quale preferisce — cioè scusarsi dopo.
 *
 * ⇒ Prima si sceglie come parlarsi, poi si dice chi si è.
 */
const stage = ref<'language' | 'story' | 'setup'>(
    TALOS_INTRO_LANGUAGE_PAGE_ENABLED ? 'language' : 'story',
)
const step = computed(() => TALOS_SETUP_STEPS[index.value]!)
const onLastStep = computed(() => index.value === TALOS_SETUP_STEPS.length - 1)

// A new step reuses the scroll area. Return to its heading even when the
// previous step ended many screens below the top of the provider list.
watch(() => stage.value === 'setup' ? step.value.id : stage.value, () => {
    const title = root.value?.querySelector<HTMLElement>('#talos-setup-title')
    if (!title) return
    const section = title.closest('section')
    if (section) section.scrollTop = 0
    title.focus({ preventScroll: true })
}, { flush: 'post' })

/**
 * ⛔ TRE TRATTI NUOVI, e uno spostato dalla vecchia sezione del futuro — 2026-08-16.
 *
 * `comingShizuku` prometteva le azioni sul telefono «col ponte in casa, sempre
 * tipizzate, mostrate in anteprima»: **è uscito**, e da allora il ponte non
 * chiede nemmeno più il Debug wireless. Una promessa che si legge come futura
 * quando la funzione c'è già fa sembrare l'app più piccola di quello che è.
 *
 * ⇒ Diventa un tratto (`traitActs`), e con lui entrano le due cose che il
 * README racconta e la storia taceva: che «fatto» è uno **stato verificato**, e
 * che la parola di richiamo gira **qui**.
 */
const traits = computed(() => [
    { icon: Smartphone, title: t('onboarding.traitNoAccountTitle'), body: t('onboarding.traitNoAccountBody') },
    { icon: Cpu, title: t('onboarding.traitModelsTitle'), body: t('onboarding.traitModelsBody') },
    { icon: Hand, title: t('onboarding.traitActsTitle'), body: t('onboarding.traitActsBody') },
    { icon: CircleCheck, title: t('onboarding.traitVerifiedTitle'), body: t('onboarding.traitVerifiedBody') },
    { icon: Mic, title: t('onboarding.traitWakeTitle'), body: t('onboarding.traitWakeBody') },
    { icon: Brain, title: t('onboarding.traitMemoryTitle'), body: t('onboarding.traitMemoryBody') },
    { icon: MessagesSquare, title: t('onboarding.traitTwoModelsTitle'), body: t('onboarding.traitTwoModelsBody') },
    { icon: Files, title: t('onboarding.traitFilesTitle'), body: t('onboarding.traitFilesBody') },
])

function setupStepLabel(id: TalosSetupStepId): string {
    if (id === 'identity') return t('onboarding.identityStep')
    if (id === 'pin') return t('onboarding.pinStep')
    if (id === 'autonomy') return t('onboarding.autonomyStep')
    if (id === 'permissions') return t('onboarding.backgroundStep')
    return t('onboarding.modelStep')
}

const maker = ref<{ manufacturer: string, brand: string }>({ manufacturer: '', brand: '' })
const backgroundSteps = computed(() => (backgroundReady.value
    ? []
    : talosBackgroundExtraSteps(maker.value)))

const askingBackground = ref(false)
async function askBackground(): Promise<void> {
    if (askingBackground.value) return
    askingBackground.value = true
    try {
        await requestTalosBatteryExemption()
        // Non si risolve «concesso»: si e solo aperta una schermata di sistema.
        // La verita arriva al ritorno, quando si rilegge lo stato.
        await readBackground()
    } finally {
        askingBackground.value = false
    }
}

onMounted(async () => {
    introState?.setBack(hardwareBack)
    void readBackground()
    document.addEventListener('visibilitychange', onVisible)
    const savedName = account.state.display_name.trim()
    if (savedName) {
        try {
            const memories = await controller.memories.list()
            identityMemorySynced.value = memories.some(memory =>
                memory.id === TALOS_DISPLAY_NAME_MEMORY_ID
                && memory.status === 'active'
                && memory.content === savedName)
        } catch {
            // Missing storage evidence is not proof that the memory exists.
            identityMemorySynced.value = false
        }
    }
    nameDraft.value = account.state.display_name
    index.value = props.replay ? 0 : progress.value.startIndex
    root.value?.focus()
})
onBeforeUnmount(() => {
    introState?.setBack(null)
    document.removeEventListener('visibilitychange', onVisible)
})

function beginSetup(): void {
    stage.value = 'setup'
}

async function next(): Promise<void> {
    /*
     * La pagina dell'autonomia salva ANDANDO AVANTI, non con un tasto suo.
     *
     * Visto sul tablet il 2026-08-06: con un bottone dentro la pagina se ne
     * vedevano DUE, uno sopra l'altro, che facevano la stessa cosa — e il primo
     * salvava mentre il secondo no. Due comandi identici con esiti diversi è il
     * modo più rapido di far perdere una scelta senza dirlo a nessuno.
     */
    if (step.value.id === 'autonomy') {
        if (decidingAutonomy.value) return
        decidingAutonomy.value = true
        autonomyFailed.value = false
        try {
            /*
             * ⛔ Si scrive SOLO se la scheda e' stata toccata. Vedi
             * `haDecisoAutonomia`: scrivere passando oltre marcherebbe come
             * «scelto» un valore che nessuno ha guardato, e congelerebbe per
             * sempre il default del giorno dell'installazione.
             */
            if (haDecisoAutonomia.value) {
                // Gli STESSI tre valori che le Impostazioni leggono, non una copia.
                await settings.setToolPermissions({ ...toolPermissions.value })
                /*
                 * ⭐⭐⭐ «SEMPRE» ACCENDE ANCHE LA LIBRERIA — owner 2026-08-17.
                 *
                 * «se imposto sempre in decidi tutto in un colpo, lo switch
                 * "Consenti alle chat di usare la Libreria" in predefiniti AI
                 * deve essere abilitato».
                 *
                 * Il difetto che chiude: chi sceglie «sempre» ha appena detto,
                 * con un gesto solo, che TALOS può leggere, scrivere e uscire in
                 * rete — e poi trovava la sua Libreria staccata, per un
                 * interruttore in un'altra schermata che non aveva mai visto.
                 * Un consenso ampio seguito da una capacità spenta si legge come
                 * un guasto, non come una scelta.
                 *
                 * ⛔ SOLO su «sempre», e solo se tutti e tre. «chiedi» vuol dire
                 * «domandamelo di volta in volta», e attaccare la Libreria a
                 * ogni messaggio non è una domanda che si può fare di volta in
                 * volta: è ambientale. «nega» lascia spento ciò che è già
                 * spento, quindi non c'è niente da fare.
                 *
                 * ⛔ E NON si spegne mai da qui: questo è l'unico verso che
                 * l'owner ha chiesto, e spegnere una capacità che la persona
                 * potrebbe aver acceso apposta sarebbe una decisione mia.
                 */
                const tutteSempre = TALOS_AZIONI_GOVERNATE
                    .every((azione) => toolPermissions.value[azione] === 'allow')
                if (tutteSempre) {
                    await settings.setShell({ library_context_enabled: true })
                    // The one-shot grant also enables the two agent switches
                    // that are otherwise conservative by default: managing
                    // Library policy and driving another app for the user.
                    await settings.setAgentToolEnabled('library_context_policy_update', true)
                    await settings.setAgentToolEnabled('device_screen_drive', true)
                }
            }
        } catch {
            // Si resta qui, con le scelte ancora in vista: riscriverle da capo è innocuo.
            autonomyFailed.value = true
            return
        } finally {
            decidingAutonomy.value = false
        }
    }
    if (!onLastStep.value) index.value += 1
}

function back(): void {
    autonomyFailed.value = false
    if (index.value > 0) {
        index.value -= 1
        return
    }
    stage.value = 'story'
}

function hardwareBack(): void {
    if (pinModalOpen.value) {
        pinModalOpen.value = false
        return
    }
    if (stage.value === 'setup') {
        back()
        return
    }
    if (stage.value === 'story' && TALOS_INTRO_LANGUAGE_PAGE_ENABLED) {
        stage.value = 'language'
        return
    }
    emit('close', 'skipped')
}

async function saveIdentityAndContinue(): Promise<void> {
    if (identitySaving.value) return
    const requestedName = nameDraft.value.trim()
    if (!requestedName) {
        identityError.value = t('onboarding.identityRequired')
        return
    }

    identitySaving.value = true
    identityError.value = null
    try {
        await account.setDisplayName(requestedName)
    } catch {
        identityError.value = t('onboarding.identitySaveError')
        identitySaving.value = false
        return
    }

    try {
        await controller.memories.upsertDisplayName(account.state.display_name)
        identityMemorySynced.value = true
        nameDraft.value = account.state.display_name
        next()
    } catch {
        identityError.value = t('onboarding.identityMemoryError')
    } finally {
        identitySaving.value = false
    }
}

async function advance(): Promise<void> {
    if (step.value.id === 'identity') {
        await saveIdentityAndContinue()
        return
    }
    next()
}

/** With the chats closed a new PIN would wrap a key that is not theirs. */
function choosePin(): void {
    pinModalOpen.value = controller.chat.state.persistenceStatus === 'ready'
    protectionError.value = pinModalOpen.value ? null : t('lock.chatsClosed')
}

async function onPinArmed(pin?: string): Promise<void> {
    pinModalOpen.value = false
    if (!pin) return
    protectionError.value = null
    arming.value = true
    try {
        await (await import('@/services/armAppLock')).armTalosAppLock(pin)
    } catch (cause) {
        const detail = talosErrorCode(cause)
        protectionError.value = detail
            ? t('onboarding.pinArmError', { detail })
            : t('onboarding.pinArmUnknown')
        return
    } finally {
        arming.value = false
    }
    await (await import('@/services/schermoDelPin')).talosScreenProtectionWillComeFromPin(settings.state.security.screen_secure)
    await settings.setSecurity({ app_lock_enabled: true, screen_secure: true })
    next()
}

function onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !pinModalOpen.value) emit('close', 'skipped')
}
</script>

<template>
    <div
        ref="root"
        data-testid="talos-intro-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="talos-setup-title"
        tabindex="-1"
        class="setup-guide fixed inset-0 z-[70] flex flex-col bg-[var(--talos-background)] text-[var(--talos-text)] outline-none"
        @keydown="onKeydown"
    >
        <header class="flex items-center justify-between gap-3 px-5">
            <p class="talos-orbitron-brand flex items-center gap-2 text-xs tracking-[0.22em]">
                <span class="talos-short-logo" aria-hidden="true"><span class="talos-short-logo-mark" /></span>
                TALOS
            </p>
            <button
                type="button"
                data-testid="talos-setup-skip"
                class="talos-pressable -mr-2 min-h-touch rounded-full px-3 text-sm text-[var(--talos-muted)]"
                @click="emit('close', 'skipped')"
            >{{ t('common.skipForNow') }}</button>
        </header>

        <template v-if="stage === 'language'">
            <section
                data-testid="talos-setup-language"
                class="flex min-h-0 flex-1 flex-col overflow-y-auto px-5"
            >
                <h1 id="talos-setup-title" tabindex="-1" class="talos-title text-3xl font-semibold leading-tight">
                    {{ t('language.firstRunTitle') }}
                </h1>
                <div class="mt-4">
                    <TalosMobileSettingsLanguagePanel />
                </div>
            </section>
            <footer class="flex items-center gap-2 px-5 pt-4">
                <Button
                    type="button"
                    data-testid="talos-language-continue"
                    class="talos-pressable min-h-12 flex-1 rounded-full bg-[var(--talos-accent)] text-sm font-medium text-[var(--talos-accent-contrast,var(--primary-foreground))]"
                    @click="stage = 'story'"
                >
                    {{ t('common.continue') }}
                    <ArrowRight class="size-5" aria-hidden="true" />
                </Button>
            </footer>
        </template>

        <template v-else-if="stage === 'story'">
            <section data-testid="talos-setup-story" class="flex min-h-0 flex-1 flex-col overflow-y-auto px-5">
                <p class="setup-tag"><Sparkles class="size-5" aria-hidden="true" />{{ t('b20Intro.welcome') }}</p>
                <h1 id="talos-setup-title" tabindex="-1" class="talos-title text-3xl font-semibold leading-[1.15]">
                    {{ t('onboarding.storyTitle') }}<br>
                    <span class="text-[var(--talos-muted)]">{{ t('onboarding.storySubtitle') }}</span>
                </h1>

                <!--
                    ⭐ OTTO TITOLI A COLPO D'OCCHIO, e si apre solo quello che
                    interessa. Owner 2026-08-16: «le sezioni nella prima pagina
                    falle collassabili, con la descrizione dentro il collapse
                    espandibile e il titolo come titolo del collapse».

                    Con otto tratti aperti la prima pagina era un muro di testo:
                    chi arriva qui non sa ancora cosa gli interessa, e un muro
                    si salta tutto invece di leggerne un pezzo.

                    ⛔ `<details>` NATIVO, non un accordion nostro: tastiera,
                    `aria-expanded` e la ricerca nel testo del browser
                    funzionano da soli. Un accordion fatto a mano è tre cose da
                    ricablare e tre modi di sbagliarle.
                -->
                <ul class="setup-traits">
                    <li v-for="trait in traits" :key="trait.title">
                        <details class="talos-intro-trait">
                            <summary
                                class="talos-pressable flex min-h-touch cursor-pointer list-none items-center gap-2 text-md font-medium leading-6 marker:content-none"
                            >
                                <component :is="trait.icon" class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                                <span class="flex-1">{{ trait.title }}</span>
                                <ChevronDown
                                    class="talos-intro-trait-chevron size-4 shrink-0 text-[var(--talos-muted)] transition-transform duration-200"
                                    aria-hidden="true"
                                />
                            </summary>
                            <p class="pb-1.5 pt-1 text-sm leading-6 text-[var(--talos-muted)]">{{ trait.body }}</p>
                        </details>
                    </li>
                </ul>

                <!-- Owner 2026-12-02 (riga 284, 0.1.52): la sezione «In arrivo» (Zethos, sincronizzazione) è tolta.
                     L'introduzione racconta ciò che c'è; una promessa torna quando è una funzione. -->
                <p class="setup-note">
                    <Info class="size-5" aria-hidden="true" />
                    {{ t('onboarding.pricing') }}
                </p>
            </section>

            <footer class="flex items-center gap-2 px-5 pt-4">
                <Button
                    v-if="TALOS_INTRO_LANGUAGE_PAGE_ENABLED"
                    type="button"
                    size="icon"
                    variant="outline"
                    data-mobile-icon-only="true"
                    :aria-label="t('common.back')"
                    class="talos-pressable min-h-12 min-w-12 rounded-full"
                    @click="stage = 'language'"
                >
                    <ArrowLeft class="size-4" aria-hidden="true" />
                </Button>
                <Button
                    type="button"
                    data-testid="talos-setup-begin"
                    class="talos-pressable min-h-12 flex-1 rounded-full bg-[var(--talos-accent)] text-sm font-medium text-[var(--talos-accent-contrast,var(--primary-foreground))]"
                    @click="beginSetup"
                >
                    {{ t('onboarding.begin') }}
                    <ArrowRight class="size-5" aria-hidden="true" />
                </Button>
            </footer>
        </template>

        <template v-else>
            <div class="setup-progress">
                <div class="setup-position" data-testid="talos-setup-position" role="status" aria-atomic="true">
                    <span>{{ setupStepLabel(step.id) }}</span>
                    <b>{{ index + 1 }} / {{ progress.steps.length }}</b>
                </div>
                <ol :aria-label="t('onboarding.setupSteps')">
                    <li
                        v-for="(item, position) in progress.steps"
                        :key="item.id"
                        data-testid="talos-setup-step"
                        :aria-current="position === index ? 'step' : undefined"
                        :aria-label="item.done ? t('b20Intro.complete', { step: setupStepLabel(item.id) }) : undefined"
                        :class="{ 'setup-done': item.done }"
                    >
                        <span class="sr-only">{{ setupStepLabel(item.id) }}</span>
                    </li>
                </ol>
            </div>

            <section class="flex min-h-0 flex-1 flex-col overflow-y-auto px-5">
                <template v-if="step.id === 'identity'">
                    <div data-testid="talos-setup-identity">
                        <h1 id="talos-setup-title" tabindex="-1" class="talos-title text-2xl font-semibold leading-tight">
                            {{ t('onboarding.identityTitle') }}
                        </h1>
                        <p class="mt-3 text-md leading-7 text-[var(--talos-muted)]">
                            {{ t('onboarding.identityBody') }}
                        </p>
                        <label for="talos-setup-name" class="mt-7 block text-sm font-medium">
                            {{ t('onboarding.identityLabel') }}
                        </label>
                        <input
                            id="talos-setup-name"
                            v-model="nameDraft"
                            data-testid="talos-setup-name"
                            type="text"
                            maxlength="60"
                            autocomplete="name"
                            enterkeyhint="next"
                            :readonly="identitySaving"
                            :aria-invalid="identityError && !nameDraft.trim() ? 'true' : undefined"
                            :aria-describedby="identityError ? 'talos-setup-identity-error' : undefined"
                            :placeholder="t('onboarding.identityPlaceholder')"
                            class="mt-2 min-h-12 w-full rounded-xl border border-[var(--talos-border)] bg-[var(--talos-input,var(--talos-background))] px-3 text-base text-[var(--talos-text)] outline-none focus:border-[var(--talos-accent)]"
                            @keydown.enter.prevent="advance"
                        >
                        <p
                            v-if="identityError"
                            role="alert"
                            id="talos-setup-identity-error"
                            data-testid="talos-setup-identity-error"
                            class="mt-3 text-sm leading-6 text-[var(--talos-danger)]"
                        >{{ identityError }}</p>
                    </div>
                </template>

                <template v-else-if="step.id === 'pin'">
                    <h1 id="talos-setup-title" tabindex="-1" class="talos-title text-2xl font-semibold leading-tight">
                        {{ t('onboarding.pinTitle') }}
                    </h1>
                    <p class="mt-3 text-md leading-7 text-[var(--talos-muted)]">
                        {{ t('onboarding.pinBody') }}
                    </p>
                    <p v-if="!pinSet" class="setup-note">
                        <ShieldAlert class="size-5" aria-hidden="true" />
                        {{ t('onboarding.pinConsequence') }}
                    </p>

                    <div
                        v-if="pinSet"
                        data-testid="talos-setup-pin-done"
                        class="mt-7 flex items-center gap-2 rounded-xl border border-[var(--talos-accent-border,var(--talos-border))] bg-[var(--talos-active,var(--talos-panel))] px-4 py-3 text-sm"
                    >
                        <Check class="size-5 text-[var(--talos-accent)]" aria-hidden="true" />
                        {{ t('onboarding.pinDone') }}
                    </div>
                    <button
                        v-else
                        type="button"
                        data-testid="talos-setup-pin"
                        :disabled="arming"
                        class="talos-pressable mt-7 flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--talos-border)] px-4 text-sm font-medium disabled:opacity-50"
                        @click="choosePin"
                    >
                        <ShieldCheck class="size-5 text-[var(--talos-accent)]" aria-hidden="true" />
                        {{ arming ? t('onboarding.pinArming') : t('onboarding.pinChoose') }}
                    </button>

                    <p
                        v-if="protectionError"
                        role="alert"
                        data-testid="talos-setup-pin-error"
                        class="mt-3 text-sm text-[var(--talos-danger)]"
                    >{{ protectionError }}</p>

                    <p class="mt-4 text-sm leading-6 text-[var(--talos-muted)]">
                        {{ t('onboarding.pinLater') }}
                    </p>
                </template>

                <template v-else-if="step.id === 'model'">
                    <h1 id="talos-setup-title" tabindex="-1" class="talos-title text-2xl font-semibold leading-tight">
                        {{ t('onboarding.modelTitle') }}
                    </h1>
                    <p class="mt-3 text-md leading-7 text-[var(--talos-muted)]">
                        {{ t('b20Intro.model') }}
                    </p>
                    <p class="mt-3 text-md leading-7 text-[var(--talos-muted)]">
                        {{ t('onboarding.modelBody') }}
                    </p>
                    <div class="mt-5" data-testid="talos-setup-model">
                        <TalosMobileProviderRuntimePanel />
                    </div>
                </template>

                <!--
                    Che cosa TALOS puo fare da solo.

                    Owner: «una pagina guidata per impostare i permessi dentro
                    l'app non solo di Android, quindi per quanto riguarda la
                    libreria la ricerca eccetera».

                    NON duplica le Impostazioni: scrive negli stessi tre valori
                    che il pannello Strumenti agente legge, e li dichiara
                    «scelti». Quel pannello resta la casa per la messa a punto
                    fine — qui c'e' UNA decisione che un nuovo arrivato puo
                    davvero prendere, con accanto la conseguenza. Duplicare i
                    tre menu a tendina qui sarebbe una seconda casa per la
                    stessa impostazione, che e' esattamente il difetto che
                    stiamo togliendo altrove.
                -->
                <template v-else-if="step.id === 'autonomy'">
                    <h1 id="talos-setup-title" tabindex="-1" class="talos-title text-2xl font-semibold leading-tight">
                        {{ t('b20Intro.question') }}
                    </h1>

                    <!--
                        Al posto dei due bottoni: la scheda coi tre poteri,
                        ciascuno coi suoi tre stati, e sotto ognuno l'elenco
                        vero degli strumenti che ci ricadono.

                        Prima si sceglieva «chiedimelo» oppure «lascialo fare»
                        per tutto insieme, senza sapere cosa fosse «tutto»: chi
                        premeva il secondo autorizzava anche l'uscita in rete
                        senza che gliel'avesse detto nessuno.
                    -->
                    <TalosToolPermissionsBoard
                        v-model="toolPermissions"
                        class="setup-rules"
                        :busy="decidingAutonomy"
                        @update:model-value="haDecisoAutonomia = true"
                    >
                        <template #consequence>
                            <p
                                v-if="!grantsAll"
                                id="talos-setup-consequence"
                                data-testid="talos-setup-consequence"
                                role="status"
                                aria-atomic="true"
                                class="setup-note"
                                :class="{ 'setup-important': enabledExtras }"
                            >
                                <component :is="enabledExtras ? ShieldAlert : Info" class="size-5" aria-hidden="true" />
                                {{ consequence }}
                            </p>
                        </template>
                    </TalosToolPermissionsBoard>

                    <p class="mt-4 text-sm leading-6 text-[var(--talos-muted)]">
                        {{ t('toolPermissions.changeLater') }}
                    </p>
                </template>

                <!--
                    L'ultima pagina, e l'unica che parla del telefono.

                    Owner 2026-08-03: «assicurarci che l'utente venga guidato per
                    whitelistare l'applicazione in modo che giri in BG. Senza
                    questa non possiamo andare avanti.»

                    Sta in fondo perche la ricerca sui permessi dice di chiedere
                    quando la persona ha capito a che serve, non all'avvio: qui
                    ha gia dato un nome allo spazio, un PIN e un modello, quindi
                    «le ricerche lunghe muoiono senza questa» vuol dire qualcosa.

                    E si puo saltare. Un onboarding che non lascia passare e un
                    onboarding che le persone disinstallano.
                -->
                <template v-else>
                    <h1 id="talos-setup-title" tabindex="-1" class="talos-title text-2xl font-semibold leading-tight">
                        {{ t('onboarding.backgroundTitle') }}
                    </h1>
                    <p class="mt-3 text-md leading-7 text-[var(--talos-muted)]">
                        {{ t('b20Intro.background') }}
                    </p>

                    <div
                        v-if="backgroundReady"
                        data-testid="talos-setup-background-done"
                        class="mt-7 flex items-center gap-2 rounded-xl border border-[var(--talos-accent-border,var(--talos-border))] bg-[var(--talos-active,var(--talos-panel))] px-4 py-3 text-sm"
                    >
                        <Check class="size-5 text-[var(--talos-accent)]" aria-hidden="true" />
                        {{ t('onboarding.backgroundDone') }}
                    </div>
                    <button
                        v-else
                        type="button"
                        data-testid="talos-setup-background"
                        :disabled="askingBackground"
                        class="talos-pressable mt-7 flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--talos-border)] px-4 text-sm font-medium disabled:opacity-50"
                        @click="askBackground()"
                    >
                        <ShieldCheck class="size-5 text-[var(--talos-accent)]" aria-hidden="true" />
                        {{ askingBackground ? t('b20Intro.waiting') : t('onboarding.backgroundAllow') }}
                    </button>

                    <!-- I passi che l'intent non copre, solo dove esistono
                         davvero e solo finche servono. -->
                    <template v-if="backgroundSteps.length">
                        <p class="mt-5 text-xs font-semibold uppercase tracking-wide text-[var(--talos-muted)]">
                            {{ t('b20Intro.optional') }} · {{ t('privacyPermissions.makerStepsTitle') }}
                        </p>
                        <ol data-testid="talos-setup-background-steps" class="mt-2 flex list-decimal flex-col gap-1.5 pl-5">
                            <li v-for="stepKey in backgroundSteps" :key="stepKey" class="text-sm leading-6 text-[var(--talos-muted)]">
                                {{ t(stepKey) }}
                            </li>
                        </ol>
                    </template>

                    <p class="mt-4 text-sm leading-6 text-[var(--talos-muted)]">
                        {{ t('onboarding.backgroundLater') }}
                    </p>

                    <!--
                        ⭐ E QUI CI SONO TUTTI GLI ALTRI — owner 2026-08-16:
                        «i permessi devono essere completi, assicurati che ci
                        siano anche quelli del controllo del dispositivo, e
                        skippabili».

                        Il passo si chiamava «Background» e ne chiedeva UNO. Gli
                        altri nove esistevano solo in Impostazioni, dove chi ha
                        appena installato l'app non sa di dover andare: la prima
                        volta che il microfono serviva, la richiesta arrivava a
                        freddo, in mezzo a un'altra cosa.

                        ⛔ Si RIUSA il pannello delle Impostazioni, non se ne
                        disegna un secondo. Le righe, i loro stati e i passi in
                        piu' dei produttori vivono in `permissionRows.ts` e
                        cambiano; due schermate che li disegnano per conto loro
                        divergono al primo cambio — ed e' la stessa regola che
                        questa modale si e' gia' data per l'autonomia.

                        Skippabile per costruzione: nessuna riga blocca
                        «Finisci», e ognuna si concede per conto suo.
                    -->
                    <div class="mt-8 border-t border-[var(--talos-border)] pt-6">
                        <h2 class="setup-tag">
                            <ShieldCheck class="size-5" aria-hidden="true" />
                            {{ t('b20Intro.access') }}
                        </h2>
                        <p class="mt-2 text-sm leading-6 text-[var(--talos-muted)]">
                            {{ t('onboarding.permissionsAllBody') }}
                        </p>
                        <div class="mt-4" data-testid="talos-setup-all-permissions">
                            <TalosMobileSettingsPrivacyPanel onboarding />
                        </div>
                    </div>
                </template>
            </section>

            <p
                v-if="step.id === 'autonomy' && grantsAll"
                id="talos-setup-consequence"
                data-testid="talos-setup-consequence"
                role="status"
                aria-atomic="true"
                class="setup-note setup-important setup-warning"
            >
                <ShieldAlert class="size-5" aria-hidden="true" />
                {{ consequence }}
            </p>
            <p
                v-if="step.id === 'autonomy' && autonomyFailed"
                role="alert"
                data-testid="talos-setup-autonomy-error"
                class="px-5 pt-3 text-sm text-[var(--talos-danger)]"
            >{{ t('b20Intro.saveFailed') }}</p>
            <footer class="flex items-center gap-2 px-5 pt-4">
                <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    data-testid="talos-setup-back"
                    data-mobile-icon-only="true"
                    :aria-label="t('common.back')"
                    class="talos-pressable min-h-12 min-w-12 rounded-full"
                    @click="back"
                >
                    <ArrowLeft class="size-4" aria-hidden="true" />
                </Button>
                <Button
                    v-if="!onLastStep"
                    type="button"
                    data-testid="talos-setup-next"
                    :disabled="identitySaving || arming || decidingAutonomy"
                    :aria-describedby="step.id === 'autonomy' ? 'talos-setup-consequence' : undefined"
                    :aria-busy="identitySaving || arming || decidingAutonomy"
                    class="talos-pressable min-h-12 flex-1 rounded-full bg-[var(--talos-accent)] text-sm font-medium text-[var(--talos-accent-contrast,var(--primary-foreground))]"
                    @click="advance"
                >
                    <template v-if="step.id === 'identity'">
                        {{ identitySaving ? t('onboarding.identitySaving') : t('onboarding.identitySave') }}
                    </template>
                    <!--
                        «Non ora» appartiene al PIN, e solo a lui.

                        Finche i passi erano tre, questo `v-else` copriva il solo
                        PIN e la frase era giusta: si sta saltando la protezione.
                        Con Modello, Autonomia e Background il ramo e' diventato
                        di tutti, e sulle pagine nuove diceva «Non ora» a chi non
                        stava saltando un bel niente — visto sul tablet il
                        2026-08-03, dove il PIN non c'e'.
                    -->
                    <template v-else-if="decidingAutonomy">{{ t('b20Intro.saving') }}</template>
                    <template v-else>
                        {{ step.id === 'pin' && !pinSet ? t('common.notNow') : t('common.next') }}
                    </template>
                    <ArrowRight class="size-5" aria-hidden="true" />
                </Button>
                <Button
                    v-else
                    type="button"
                    data-testid="talos-intro-cta"
                    class="talos-pressable min-h-12 flex-1 rounded-full bg-[var(--talos-accent)] text-sm font-medium text-[var(--talos-accent-contrast,var(--primary-foreground))]"
                    @click="emit('close', 'completed')"
                >
                    {{ t('onboarding.finish') }}
                    <Check class="size-5" aria-hidden="true" />
                </Button>
            </footer>
        </template>

        <TalosMobileAppLockModal
            v-if="pinModalOpen"
            mode="setup"
            @close="pinModalOpen = false"
            @completed="onPinArmed"
        />
    </div>
</template>

<style scoped>
.setup-guide {
    padding-block: max(4px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-bottom));
    padding-inline: env(safe-area-inset-left) env(safe-area-inset-right);
    overflow-wrap: anywhere;
}
.setup-guide > :is(header, section, footer, .setup-progress) {
    width: min(100%, 720px);
    margin-inline: auto;
    padding-inline: clamp(16px, 5vw, 20px);
}
.setup-guide > header { min-height: 60px; flex: none; }
.setup-guide > header .talos-short-logo { width: 26px; height: 26px; }
.setup-guide > section {
    overscroll-behavior: contain;
    padding-block: 8px 24px;
    scrollbar-gutter: stable;
}
.setup-guide > section > * { flex-shrink: 0; min-width: 0; }
.setup-guide > footer {
    flex: none;
    padding-top: 10px;
    border-top: 1px solid var(--talos-border);
    gap: 10px;
}
.setup-guide > footer :deep(button) {
    min-width: 0;
    height: auto;
    min-height: 52px;
    padding: 12px;
    border-radius: 16px;
    white-space: normal;
    line-height: 1.3;
    gap: 10px;
}
.setup-guide > footer :deep(button[data-mobile-icon-only]) { min-width: 52px; }
.setup-guide h1 {
    font-size: var(--text-3xl);
    letter-spacing: -.043em;
    line-height: 1.14;
    outline: none;
    text-wrap: balance;
}
.setup-guide h1 + p { line-height: 1.48; }
.setup-guide :deep([data-testid="talos-settings-language"] [role="radiogroup"]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    background: transparent;
    border: 0;
    border-radius: 0;
    overflow: visible;
}
.setup-guide :deep([data-testid="talos-language-choice"]) {
    background: var(--talos-panel);
    border: 1px solid var(--talos-border);
    border-radius: 17px;
}
.setup-guide :deep([data-testid="talos-language-choice"][aria-checked="true"]) {
    background: var(--talos-active);
    border-color: var(--talos-accent);
}
.setup-tag, .setup-position {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: var(--text-md);
    font-weight: 600;
    color: var(--talos-accent);
    margin-bottom: 12px;
}
.setup-traits {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    margin-block: 20px 8px;
}
.setup-traits li { border-top: 1px solid var(--talos-border); }
.setup-traits summary { padding-block: 14px; line-height: 1.36; }
.setup-traits p { padding: 0 0 16px 28px; line-height: 1.5; }
.setup-note {
    display: flex;
    align-items: flex-start;
    gap: 11px;
    padding: 14px;
    border-radius: 16px;
    background: var(--talos-panel);
    color: var(--talos-muted);
    font-size: var(--text-sm);
    line-height: 1.48;
}
.setup-note svg { flex: none; color: var(--talos-accent); }
.setup-important { background: var(--talos-active); color: var(--talos-text); }
.setup-warning {
    flex: none;
    width: min(calc(100% - 24px), 680px);
    max-height: 40dvh;
    overflow-y: auto;
    margin: 4px auto;
    padding: 10px 12px;
    gap: 8px;
    font-size: var(--text-xsm);
    line-height: 1.35;
}
.setup-rules :deep(button) { scroll-margin-block: 6px; }
.setup-guide h1 + p + .setup-note { margin-top: 16px; }
.setup-guide input { min-height: 52px; border-radius: 14px; }
.setup-guide input[aria-invalid="true"] { border-color: var(--talos-danger); }
.setup-guide :is([data-testid="talos-setup-pin"], [data-testid="talos-setup-background"]) {
    width: 100%;
    min-height: 52px;
    padding-block: 10px;
    background: var(--talos-panel);
    line-height: 1.35;
}
.setup-progress { padding-block: 4px 12px; }
.setup-position { justify-content: space-between; margin-bottom: 9px; }
.setup-position b {
    font-family: var(--talos-font-mono);
    color: var(--talos-muted);
    font-size: var(--text-xsm);
    font-weight: 500;
    white-space: nowrap;
}
.setup-progress ol { display: flex; gap: 5px; }
.setup-progress li {
    flex: 1;
    height: 4px;
    border-radius: 4px;
    background: var(--talos-border);
    transition: background-color 160ms ease;
}
.setup-progress li.setup-done { background: color-mix(in srgb, var(--talos-accent) 45%, transparent); }
.setup-progress li[aria-current] { background: var(--talos-accent); }
.setup-rules { margin-top: 18px; }
.setup-rules :deep(> div > p) {
    color: var(--talos-text);
    font-size: var(--text-md);
    font-weight: 600;
    letter-spacing: -.02em;
    text-transform: none;
}
.setup-rules :deep(> ul > li) {
    background: var(--talos-panel);
    border-radius: 18px;
    padding: 14px 14px 4px;
}
.setup-rules :deep([role="group"]), .setup-rules :deep([role="radiogroup"]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.37fr) minmax(0, .8fr);
    gap: 4px;
    background: color-mix(in srgb, var(--talos-text) 6%, transparent);
    border-radius: 15px;
    padding: 4px;
}
.setup-rules :deep(button) {
    padding: 6px 2px;
    border-radius: 12px;
    border: 0;
    font-size: var(--text-xsm);
    line-height: 1.25;
    color: var(--talos-text);
}
.setup-rules :deep(button:is([aria-checked="true"], [aria-pressed="true"])) {
    color: var(--talos-background);
    background: var(--talos-text);
    font-weight: 600;
}
.setup-guide :deep(:is(summary, button):focus-visible) {
    outline: 2px solid var(--talos-accent);
    outline-offset: 2px;
}
@media (min-width: 580px) {
    .setup-traits { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 24px; }
}
@media (max-width: 360px) {
    .setup-rules :deep([role="group"]), .setup-rules :deep([role="radiogroup"]) {
        grid-template-columns: minmax(0, 1fr);
    }
}
@media (max-height: 430px) {
    .setup-guide > header { min-height: 48px; }
    .setup-guide > footer { padding-top: 5px; }
    .setup-progress { padding-block: 0 4px; }
}
/*
 * ⛔ Il triangolino di sistema si toglie in DUE modi, non uno.
 *
 * `::marker` è lo standard e non basta: WebKit — cioè la WebView di Android,
 * cioè ogni telefono su cui gira TALOS — disegna il suo con
 * `::-webkit-details-marker`. Toglierne uno solo lascia il triangolo dove la
 * gente lo vede davvero, e non dove lo si prova.
 */
.talos-intro-trait > summary::marker { content: ""; }
.talos-intro-trait > summary::-webkit-details-marker { display: none; }

/* La freccia dice se è aperto, e resta ferma se il sistema chiede quiete. */
.talos-intro-trait[open] .talos-intro-trait-chevron { transform: rotate(180deg); }

@media (prefers-reduced-motion: reduce) {
    .talos-intro-trait-chevron, .setup-progress li, .setup-guide > footer :deep(button) { transition: none; }
}
</style>
