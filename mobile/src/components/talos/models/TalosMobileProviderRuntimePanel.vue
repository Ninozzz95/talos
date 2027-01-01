<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useTalosI18n } from '@/i18n'
import { TalosUiError, talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import { BadgeCheck, Check, ChevronDown, CircleAlert, LogIn, RefreshCw, RotateCcw, Trash2 } from '@lucide/vue'
import TalosMobileProviderIcon from '@/components/models/TalosMobileProviderIcon.vue'
import TalosMobileKeyRemoveSheet from '@/components/talos/models/TalosMobileKeyRemoveSheet.vue'
import TalosMobileProviderKeysR4 from '@/components/talos/models/TalosMobileProviderKeysR4.vue'
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'
import { FORNITORI_DEL_TELEFONO_R4 } from '@/lib/harness/r4/fornitoriR4'
import { useChatController } from '@/stores/chatController'
import './modelProviders.css'

// N15: «Continue with ChatGPT» sta nel pannello di OpenAI. A richiesta: chi non apre OpenAI non scarica niente dell'accesso.
const TalosMobileChatgptAccesso = defineAsyncComponent(() => import('@/components/talos/models/TalosMobileChatgptAccesso.vue'))
// Riga 85 (owner 11/11 17:27, punto 2): la memoria della finestra di un modello del Codice, scritta su r4. A richiesta, come sopra.
const TalosMobileMemoriaModelloR4 = defineAsyncComponent(() => import('@/components/talos/models/TalosMobileMemoriaModelloR4.vue'))

/*
 * ⛔ PANEL-N15-01 (Pad, 13/10/2026): l'intestazione di OpenAI diceva solo «Non configurato», che parla della chiave API, anche
 * col piano collegato. Come nel mockup approvato, la riga dice tutte e due le cose. Lo stato del piano si chiede al servizio
 * (caricato a richiesta) all'apertura e ogni volta che il riquadro del piano dice di essere cambiato; se non si riesce a
 * leggerlo la riga resta quella di prima, mai un «collegato» inventato.
 */
const pianoCollegato = ref<boolean | null>(null)
async function rileggiPiano(): Promise<void> {
    try { pianoCollegato.value = (await (await import('@/services/chatgptAccesso')).talosChatgpt().stato()).collegato } catch { pianoCollegato.value = null }
}
/**
 * PANEL-N15-02: collegato o scollegato il piano, la chat deve saperlo subito. Per il fornitore `chatgpt` «avere la chiave» è
 * avere l'account collegato: si rileggono le chiavi e poi l'elenco dei modelli dell'account. Solo su un cambiamento vero:
 * aprire questa scheda non fa una chiamata a OpenAI.
 */
async function pianoCambiato(): Promise<void> {
    await rileggiPiano()
    await controller.refreshSecrets().catch(() => {})
    await controller.refreshProvider('chatgpt').catch(() => null)
}

const controller = useChatController()
const { t } = useTalosI18n()
const providers = TALOS_MOBILE_PROVIDERS.filter(
    // Only providers with something to configure. local is in the list so
    // the runtime knows it exists, and has no settings row to draw.
    (provider): provider is typeof provider & { id: TalosMobileProviderId } => provider.id !== 'unknown' && provider.configurable,
)
const endpointProviders = new Set<TalosMobileProviderId>(['openai', 'deepseek', 'openrouter', 'ollama'])
const keyDrafts = reactive<Partial<Record<TalosMobileProviderId, string>>>({})
const endpointDrafts = reactive<Partial<Record<TalosMobileProviderId, string>>>({})
const timeoutDrafts = reactive<Partial<Record<TalosMobileProviderId, number>>>({})
const busyProvider = ref<TalosMobileProviderId | null>(null)
// The settings panel can also receive an OAuth result when its row is collapsed.
type Feedback = { message: string, error: boolean, field?: 'timeout' | 'endpoint', login?: boolean }
const feedback = reactive<Partial<Record<TalosMobileProviderId, Feedback>>>({})

function describeField(id: TalosMobileProviderId, field: Feedback['field']): string | undefined {
    return feedback[id]?.field === field ? `provider-${id}-result` : undefined
}

function clearFieldError(id: TalosMobileProviderId, field: Feedback['field']): void {
    if (feedback[id]?.field === field || !feedback[id]?.error) delete feedback[id]
}

// Settings publishes a draft optimistically and may roll back when storage fails.
const pendingTimeout = ref<TalosMobileProviderId | null>(null)
function savedTimeout(id: TalosMobileProviderId): string {
    if (pendingTimeout.value === id) return ''
    const seconds = controller.modelLabPreferences.value.provider_runtime[id]?.timeout_seconds
    return seconds === undefined ? '' : t('models.provider18Stored', { seconds })
}

// Owner 2026-07-24: each provider is a collapsible accordion, default
// COLLAPSED to declutter the long list. Accessible disclosure — button header,
// aria-expanded/controls, body display:none when collapsed (v-show → out of
// tab order + SR). The header shows status (model count / Key saved / Not
// configured) so state is legible without expanding; tap to configure.
const expanded = reactive<Partial<Record<string, boolean>>>({})
function isExpanded(id: string): boolean {
    return expanded[id] === true
}
function toggleProvider(id: string): void {
    expanded[id] = !isExpanded(id)
    // The ChatGPT plan is in its own card and, as approved, inside OpenAI: one sign-in at a time, never two on the same screen.
    if (id === 'openai') expanded.chatgpt = false
    if (id === 'chatgpt') expanded.openai = false
    dropKeyDrafts()
}
/** A pasted key never waits in a field the person has moved away from. */
function dropKeyDrafts(): void {
    for (const { id } of providers) keyDrafts[id] = ''
}
const removing = ref<{ id: TalosMobileProviderId, label: string } | null>(null)
async function removeKey(id: TalosMobileProviderId): Promise<void> {
    removing.value = null
    await run(id, () => controller.removeKey(id))
}

watch(() => controller.endpoints, (value) => {
    for (const provider of providers) {
        if (!endpointProviders.has(provider.id)) continue
        endpointDrafts[provider.id] = value[provider.id] ?? ''
    }
}, { immediate: true, deep: true })

watch(() => controller.modelLabPreferences.value.provider_runtime, (value) => {
    for (const provider of providers) {
        timeoutDrafts[provider.id] = value[provider.id]?.timeout_seconds ?? 60
    }
}, { immediate: true, deep: true })

function modelCountLabel(count: number): string {
    return count === 1 ? t('models.availableOne') : t('models.availableMany', { count })
}

function operationError(cause: unknown): string {
    // Unexpected backend errors may include a URL or credentials.
    return talosTranslatableErrorMessage(cause, t) ?? t('models.providerOperationFailed')
}

async function run(
    provider: TalosMobileProviderId,
    action: () => Promise<unknown>,
    failure?: (cause: unknown) => Feedback,
): Promise<void> {
    if (busyProvider.value) return
    busyProvider.value = provider
    delete feedback[provider]
    try {
        await action()
    } catch (cause) {
        feedback[provider] = failure?.(cause) ?? { message: operationError(cause), error: true }
    } finally {
        busyProvider.value = null
    }
}

/**
 * Chi si può far accedere senza incollare niente.
 *
 * ⛔ Uno solo, e non è una svista. TALOS è distribuita: chiunque abbia l'APK ha
 * ogni byte che contiene, quindi un `client_secret` dentro non sarebbe un
 * segreto. Anthropic, OpenAI, Gemini e DeepSeek offrono OAuth solo a client
 * «riservati», cioè con quel segreto custodito su un server che non abbiamo e
 * che local-first non vuole. OpenRouter pubblica un flusso PKCE per client
 * pubblici, che di segreti non ne chiede. Per gli altri quattro la chiave
 * incollata a mano resta l'unica strada onesta — e questa riga si tiene stretta
 * fino a quando uno di loro non cambia idea.
 */
const oauthProviders = new Set<TalosMobileProviderId>(['openrouter'])
const OAUTH_FAILURE_KEYS = {
    port: 'models.oauthPortFailed',
    browser: 'models.oauthBrowserFailed',
    cancelled: 'models.oauthCancelled',
    exchange: 'models.oauthExchangeFailed',
} as const

/**
 * Caricato al tocco, non all'avvio: chi non accede da OpenRouter non deve
 * pagare il codice che serve a farlo.
 */
async function loginWithOAuth(provider: TalosMobileProviderId): Promise<void> {
    // A failed browser login says nothing once a key is saved: the template hides `login` failures then.
    let login = true
    await run(provider, async () => {
        const { talosLoginWithOpenRouter } = await import('@/services/openRouterLogin')
        const result = await talosLoginWithOpenRouter()
        if (!result.ok) throw new TalosUiError('OPENROUTER_LOGIN', OAUTH_FAILURE_KEYS[result.reason])
        login = false
        // La stessa porta della chiave incollata: elenco modelli, stato
        // «chiave salvata» e messaggi d'errore restano una cosa sola.
        await controller.saveKey(provider, result.key)
    }, (cause) => ({ message: operationError(cause), error: true, login }))
}

/**
 * ⭐ Riprende un accesso OpenRouter rimasto a metà.
 *
 * ⛔ MISURATO sul Pad il 2026-08-10: Android ricrea l'attività mentre il
 * browser di sistema è davanti, la WebView riparte, e la promessa che
 * aspettava il codice muore col suo contesto. Il codice arrivava e non lo
 * ritirava nessuno: nessuna chiave, nessun errore, nessuna traccia. Adesso il
 * nativo lo conserva e questa riga lo va a prendere quando la schermata torna.
 *
 * ⛔ Silenzioso quando non c'è niente da riprendere — che è il caso normale.
 */
async function riprendiOpenRouter(): Promise<void> {
    const { talosRiprendiAccessoOpenRouter } = await import('@/services/openRouterLogin')
    const ripreso = await talosRiprendiAccessoOpenRouter().catch(() => null)
    if (!ripreso) return
    if (!ripreso.ok) {
        feedback.openrouter = { message: t(OAUTH_FAILURE_KEYS[ripreso.reason]), error: true, login: true }
        return
    }
    await run('openrouter', async () => { await controller.saveKey('openrouter', ripreso.key) })
}

/**
 * ⛔⛔ AL RISVEGLIO, non al montaggio — 2026-08-10, seconda correzione.
 *
 * La prima versione chiamava la ripresa in `onMounted`, e non serviva a niente:
 * tornando dal browser il pannello era GIA' montato, quindi non scattava. Il
 * codice era conservato nel nativo e nessuno lo chiedeva — stesso silenzio di
 * prima, causa diversa. Il momento giusto e' quando la pagina torna visibile.
 */
onMounted(() => {
    void riprendiOpenRouter()
    void rileggiPiano()
    document.addEventListener('visibilitychange', quandoTorna)
})
onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', quandoTorna)
    dropKeyDrafts()
})
function quandoTorna(): void {
    if (document.visibilityState === 'visible') void riprendiOpenRouter()
}

async function saveKey(provider: TalosMobileProviderId): Promise<void> {
    const key = keyDrafts[provider]?.trim() ?? ''
    if (!key) return
    await run(provider, async () => {
        // Emptied once the key is safe: a failed write keeps it for a retry, a failed model list does not.
        await controller.saveKey(provider, key, () => {
            if (keyDrafts[provider]?.trim() === key) keyDrafts[provider] = ''
        })
    })
}

const providerPanel = ref<HTMLElement | null>(null)
// A later click or keyboard navigation takes precedence over a delayed result.
let panelInteraction = 0
function trackInteraction(): void {
    panelInteraction++
    fermo = true
}

/*
 * Owner, 30/12/2026: «mancano tantissimi provider che nel PC ci sono, devono essere ovviamente condivisi». Un solo elenco, quello del
 * registro del computer: in alto chi è già configurato, poi l'ordine del registro. `chat` ha la scheda completa di chi la chat usa già.
 */
const schede = FORNITORI_DEL_TELEFONO_R4.map((fornitore) => ({
    id: fornitore.app,
    fornitore,
    chat: providers.filter((provider) => provider.id === fornitore.app),
}))
const chiaviDelCodice = reactive<Record<string, boolean>>({})
function configurato(id: string): boolean {
    if (id === 'chatgpt') return pianoCollegato.value === true
    if (id === 'local') return (controller.catalogs.local?.models.length ?? 0) > 0
    if (id === 'ollama') return Boolean(controller.endpoints.ollama)
    return chiaviDelCodice[id] === true || controller.secrets[id as TalosMobileProviderId] === true
}
const ordinate = computed(() => [...schede.filter((s) => configurato(s.id)), ...schede.filter((s) => !configurato(s.id))])
const righe = shallowRef(ordinate.value)
// Le chiavi si leggono dopo il primo disegno; dal primo tocco le schede restano dove sono, mai spostate sotto il dito.
let fermo = false
function ferma(): void {
    fermo = true
}
watch(ordinate, (nuove) => { if (!fermo) righe.value = nuove })

async function saveRuntime(provider: TalosMobileProviderId): Promise<void> {
    if (busyProvider.value) return
    const interaction = panelInteraction
    const timeout = Number(timeoutDrafts[provider])
    const endpoint = endpointDrafts[provider]?.trim() ?? ''
    // These are two separate writes. Report the first only once its promise resolves.
    let timeoutSaved = false
    await run(provider, async () => {
        pendingTimeout.value = provider
        try {
            await controller.setProviderTimeout(provider, timeout)
            timeoutSaved = true
        } finally {
            pendingTimeout.value = null
        }
        if (!endpointProviders.has(provider)) {
            await controller.refreshProvider(provider)
        } else if (!endpoint) {
            if (provider === 'ollama') throw new TalosUiError('OLLAMA_ENDPOINT', 'models.ollamaEndpointRequired')
            await controller.removeEndpoint(provider)
            await controller.refreshProvider(provider)
        } else {
            await controller.saveEndpoint(provider, endpoint)
        }
        feedback[provider] = { message: t('models.provider18Saved'), error: false }
    }, (cause) => {
        if (!timeoutSaved) {
            const invalid = !Number.isInteger(timeout) || timeout < 5 || timeout > 300
            return {
                field: 'timeout',
                message: invalid ? t('models.providerTimeoutInvalid', { minimum: 5, maximum: 300 })
                    : talosTranslatableErrorMessage(cause, t) ?? t('models.provider18TimeoutFailed'),
                error: true,
            }
        }
        const rejected = cause instanceof TalosUiError && (
            cause.uiMessageKey === 'models.ollamaEndpointRequired' || cause.uiMessageKey.startsWith('models.endpointRefused.')
        )
        const parts = [t('models.provider18Partial', { seconds: timeout })]
        if (rejected) parts.push(t('models.provider18Refused'))
        parts.push(operationError(cause))
        return { message: parts.join(' '), error: true, field: rejected ? 'endpoint' : undefined }
    })
    await nextTick()
    if (panelInteraction === interaction && isExpanded(provider)) {
        providerPanel.value?.querySelector(`#provider-${provider}-result`)
            ?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
}

async function resetEndpoint(provider: TalosMobileProviderId): Promise<void> {
    await run(provider, async () => {
        await controller.removeEndpoint(provider)
        endpointDrafts[provider] = ''
        if (provider !== 'ollama') await controller.refreshProvider(provider)
    })
}
</script>

<template>
    <div
        ref="providerPanel"
        data-testid="settings-provider-keys"
        class="provider-stack"
        @click.capture="trackInteraction"
        @focusin="trackInteraction"
        @pointerdown.capture="ferma"
    >
        <h3 class="provider-title">{{ t('models.provider18Services') }}</h3>
        <template v-for="riga in righe" :key="riga.id">
        <TalosMobileProviderKeysR4
            v-if="!riga.chat.length"
            :fornitore="riga.fornitore"
            :aperta="isExpanded(riga.id)"
            @update:aperta="toggleProvider(riga.id)"
            @stato="chiaviDelCodice[riga.id] = $event"
        >
            <template #stato>
                <span v-if="riga.id === 'chatgpt'" class="provider-hint" :class="{ 'provider-ready': pianoCollegato }">
                    <BadgeCheck v-if="pianoCollegato" aria-hidden="true" /> {{ pianoCollegato ? t('chatgptPlan.connected') : t('chatgptPlan.notConnected') }}
                </span>
                <span v-else class="provider-hint">{{ riga.id === 'local' ? t('models.provider18OnPhone') : t('models.provider18OnComputer') }}</span>
            </template>
            <template #corpo>
                <template v-if="riga.id === 'chatgpt'">
                    <TalosMobileChatgptAccesso v-if="isExpanded(riga.id)" @cambiato="pianoCambiato" />
                </template>
                <p v-else class="provider-hint">{{ riga.id === 'local' ? t('models.provider18OnPhoneBody') : t('models.provider18OnComputerBody') }}</p>
            </template>
        </TalosMobileProviderKeysR4>
        <section
            v-for="provider in riga.chat"
            :key="provider.id"
            data-provider-runtime
            :data-provider="provider.id"
            :aria-labelledby="`provider-${provider.id}-title`"
            class="provider-card"
        >
            <button
                type="button"
                :aria-expanded="isExpanded(provider.id)"
                :aria-controls="`provider-${provider.id}-body`"
                class="talos-pressable provider-toggle"
                @click="toggleProvider(provider.id)"
            >
                <TalosMobileProviderIcon :provider="provider.id" aria-hidden="true" class="provider-mark" />
                <span class="provider-heading">
                    <strong :id="`provider-${provider.id}-title`">{{ provider.label }}</strong>
                    <span v-if="provider.id === 'openai' && pianoCollegato !== null" data-testid="talos-openai-access-line" class="provider-hint">
                        {{ t('chatgptPlan.accessLine', {
                            plan: pianoCollegato ? t('chatgptPlan.connected').toLowerCase() : t('chatgptPlan.notConnected').toLowerCase(),
                            key: controller.secrets.openai ? t('chatgptPlan.keySaved') : t('chatgptPlan.keyNone'),
                        }) }}
                    </span>
                    <span v-if="controller.secrets[provider.id]" data-testid="key-present" class="provider-hint provider-ready">
                        <BadgeCheck aria-hidden="true" /> {{ t('models.keySaved') }}
                    </span>
                    <!-- The plan and the catalog are independent. Avoid repeating "not configured" for a saved key. -->
                    <span
                        v-if="controller.catalogs[provider.id].status !== 'idle' || !(controller.secrets[provider.id] || (provider.id === 'openai' && pianoCollegato !== null))"
                        data-testid="talos-provider-catalog-line"
                        class="provider-hint"
                    >
                        <template v-if="controller.catalogs[provider.id].status === 'ready'">{{ modelCountLabel(controller.catalogs[provider.id].models.length) }}</template>
                        <template v-else-if="controller.catalogs[provider.id].status === 'empty'">{{ modelCountLabel(0) }}</template>
                        <template v-else-if="controller.catalogs[provider.id].status === 'loading'">{{ t('models.discovering') }}</template>
                        <template v-else-if="controller.catalogs[provider.id].status === 'error'">{{ t('models.discoveryFailed') }}</template>
                        <template v-else-if="provider.id === 'ollama' && controller.endpoints.ollama">{{ t('models.provider18Configured') }}</template>
                        <template v-else>{{ t('models.notConfigured') }}</template>
                    </span>
                </span>
                <ChevronDown class="provider-chevron" aria-hidden="true" />
            </button>
            <div v-show="isExpanded(provider.id)" :id="`provider-${provider.id}-body`" class="provider-body">
                <TalosMobileChatgptAccesso v-if="provider.id === 'openai' && isExpanded(provider.id)" @cambiato="pianoCambiato" />
                <template v-if="oauthProviders.has(provider.id)">
                    <button
                        type="button"
                        :data-testid="`talos-provider-oauth-${provider.id}`"
                        :disabled="busyProvider === provider.id"
                        class="provider-action"
                        @click="loginWithOAuth(provider.id)"
                    >
                        <LogIn aria-hidden="true" />
                        {{ t('models.signInWith', { provider: provider.label }) }}
                    </button>
                    <p class="provider-hint">{{ t('models.orPasteKey') }}</p>
                </template>
                <div v-if="provider.requiresSecret" class="provider-key">
                    <label class="provider-field">
                        <span>{{ t('models.apiKey', { provider: provider.label }) }}</span>
                        <span v-if="provider.id === 'openai'" class="provider-hint">{{ t('models.provider18Plan') }}</span>
                        <input
                            v-model="keyDrafts[provider.id]"
                            type="password"
                            autocomplete="new-password"
                            autocapitalize="none"
                            spellcheck="false"
                            :aria-label="t('models.apiKey', { provider: provider.label })"
                            :placeholder="controller.secrets[provider.id] ? t('models.replacementKey') : t('models.pasteApiKey')"
                        >
                    </label>
                    <div class="provider-actions">
                        <button
                            type="button"
                            :aria-label="t('models.saveKey', { provider: provider.label })"
                            :disabled="busyProvider === provider.id || !keyDrafts[provider.id]?.trim()"
                            class="provider-action provider-primary"
                            @click="saveKey(provider.id)"
                        >
                            <Check aria-hidden="true" /> {{ t('models.provider18Key') }}
                        </button>
                        <button
                            v-if="controller.secrets[provider.id]"
                            type="button"
                            :aria-label="t('models.removeKey', { provider: provider.label })"
                            :disabled="busyProvider === provider.id"
                            class="provider-action provider-remove"
                            @click="removing = { id: provider.id, label: provider.label }"
                        >
                            <Trash2 aria-hidden="true" /> {{ t('models.provider18Remove') }}
                        </button>
                    </div>
                </div>

                <div class="provider-options">
                    <label v-if="endpointProviders.has(provider.id)" class="provider-field">
                        <span>{{ provider.id === 'ollama' ? t('models.provider18Address') : t('models.provider18Custom') }}</span>
                        <input
                            v-model="endpointDrafts[provider.id]"
                            type="url"
                            inputmode="url"
                            autocapitalize="none"
                            autocomplete="url"
                            :aria-label="provider.id === 'ollama' ? 'Ollama endpoint' : t('models.providerCustomEndpoint', { provider: provider.label })"
                            :aria-invalid="feedback[provider.id]?.field === 'endpoint' || undefined"
                            :aria-describedby="describeField(provider.id, 'endpoint')"
                            :placeholder="provider.id === 'ollama' ? 'http://192.168.1.20:11434' : t('models.officialEndpoint')"
                            @input="clearFieldError(provider.id, 'endpoint')"
                        >
                    </label>
                    <div class="provider-field">
                        <div class="provider-timeout-heading">
                            <label :for="`provider-${provider.id}-timeout`">{{ t('models.timeout') }}</label>
                            <span
                                v-if="savedTimeout(provider.id)"
                                :data-testid="`talos-provider-timeout-stored-${provider.id}`"
                                class="provider-hint"
                            >{{ savedTimeout(provider.id) }}</span>
                        </div>
                        <div class="provider-timeout">
                            <input
                                :id="`provider-${provider.id}-timeout`"
                                v-model.number="timeoutDrafts[provider.id]"
                                type="range" min="5" max="300" step="5"
                                :aria-label="t('models.providerTimeout', { provider: provider.label })"
                                :aria-describedby="describeField(provider.id, 'timeout')"
                                @input="clearFieldError(provider.id, 'timeout')"
                            >
                            <input
                                v-model.number="timeoutDrafts[provider.id]"
                                type="number" inputmode="numeric" min="5" max="300" step="1"
                                :aria-label="t('models.providerTimeoutSeconds', { provider: provider.label })"
                                :aria-describedby="describeField(provider.id, 'timeout')"
                                @input="clearFieldError(provider.id, 'timeout')"
                            >
                            <span aria-hidden="true">s</span>
                        </div>
                        <p class="provider-hint">{{ t('models.provider18Range') }}</p>
                    </div>
                    <div class="provider-actions">
                        <button
                            type="button"
                            :data-testid="`talos-provider-save-${provider.id}`"
                            :aria-label="t('models.saveRuntimeOptions', { provider: provider.label })"
                            :disabled="busyProvider === provider.id"
                            class="provider-action provider-primary"
                            @click="saveRuntime(provider.id)"
                        >
                            <Check aria-hidden="true" /> {{ t('models.provider18Save') }}
                        </button>
                        <button
                            type="button"
                            :data-testid="`talos-provider-refresh-${provider.id}`"
                            :aria-label="t('models.refreshProvider', { provider: provider.label })"
                            :disabled="busyProvider === provider.id"
                            class="provider-action"
                            @click="run(provider.id, () => controller.refreshProvider(provider.id))"
                        >
                            <RefreshCw aria-hidden="true" /> {{ t('models.provider18Refresh') }}
                        </button>
                        <button
                            v-if="endpointProviders.has(provider.id) && controller.endpoints[provider.id]"
                            type="button"
                            :aria-label="t('models.resetProviderEndpoint', { provider: provider.label })"
                            :disabled="busyProvider === provider.id"
                            class="provider-action provider-link"
                            @click="resetEndpoint(provider.id)"
                        >
                            <RotateCcw aria-hidden="true" /> {{ t('models.resetEndpoint') }}
                        </button>
                    </div>
                </div>
                <p v-if="controller.catalogs[provider.id].error" role="status" class="provider-result provider-error">
                    {{ controller.catalogs[provider.id].error }}
                </p>
            </div>
            <p
                v-if="feedback[provider.id] && !(feedback[provider.id]?.login && controller.secrets[provider.id])"
                :id="`provider-${provider.id}-result`"
                :data-testid="`talos-provider-feedback-${provider.id}`"
                :role="feedback[provider.id]?.error ? 'alert' : 'status'"
                class="provider-result"
                :class="{ 'provider-error': feedback[provider.id]?.error }"
            >
                <component :is="feedback[provider.id]?.error ? CircleAlert : BadgeCheck" aria-hidden="true" />
                <span>{{ feedback[provider.id]?.message }}</span>
            </p>
        </section>
        </template>
        <TalosMobileMemoriaModelloR4 />
        <TalosMobileKeyRemoveSheet v-if="removing" :provider="removing.label" @close="removing = null" @confirm="removeKey(removing.id)" />
    </div>
</template>
