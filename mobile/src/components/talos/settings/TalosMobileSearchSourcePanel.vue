<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useId } from 'vue'
import { useTalosI18n } from '@/i18n'
import { Check, ExternalLink, Globe, ListFilter, Loader2, Search, Server, ShieldAlert, Trash2 } from '@lucide/vue'
import './settingsIntelligence.css'
import { useSettingsStore } from '@/stores/settings'
import { TALOS_SEARCH_SOURCES, type TalosSearchSourceId } from '@/lib/search/searchSources'
import { talosClassifyProviderEndpoint } from '@/lib/network/localEndpointPolicy'
import TalosThemedFilter from '@/components/talos/ui/TalosThemedFilter.vue'

/**
 * F1 — choosing where web search comes from.
 *
 * TALOS has no index of the web. Nobody does: an index is bought or licensed.
 * What TALOS adds is the part that matters — the pages are fetched and read on
 * this device, so only the QUERY leaves it.
 *
 * D3: until a source is chosen, the web tools are not offered to the model at
 * all. That is why this screen exists before the feature does anything, and why
 * it says so out loud rather than letting the model promise a search it cannot
 * run.
 *
 * The key never enters app state: it goes straight to the OS secure storage,
 * like every provider key, and this screen only ever learns whether one is set.
 */
const settings = useSettingsStore()
const { t } = useTalosI18n()

const selected = computed<TalosSearchSourceId | null>(() => settings.state.search.source)
const source = computed(() => TALOS_SEARCH_SOURCES.find((entry) => entry.id === selected.value) ?? null)

const keyDraft = ref('')
const endpointDraft = ref('')
const hasKey = ref(false)
const busy = ref(false)
const tavilyOpening = ref(false)
// Feedback stores a message id, never a secret or a native error.
const feedback = ref<string | null>(null)
const feedbackNode = shallowRef<HTMLElement | null>(null)
const feedbackId = useId()
const forgetHintId = useId()
const invalidAddress = computed(() => feedback.value?.startsWith('models.endpointRefused.') ?? false)
const ALERTS = ['search.keySaveFailed', 'search.keyStillSaved', 'search.removalUnverified', 'search.tavilyOpenFailed']
const warning = computed(() => invalidAddress.value || ALERTS.includes(feedback.value ?? ''))

function announceSourceOff(message: string): void {
    feedback.value = message
    // Turning off a source removes the focused action and its configuration.
    void nextTick(() => feedbackNode.value?.focus())
}

const TAVILY_PLATFORM_URL = 'https://app.tavily.com/'

const NOTE_KEYS: Record<TalosSearchSourceId, string> = {
    provider: 'search.providerNote',
    tavily: 'search.tavilyNote',
    brave: 'search.braveNote',
    searxng: 'search.searxngNote',
    custom: 'search.customNote',
    duckduckgo: 'search.duckduckgoNote',
}

async function refreshKeyState(): Promise<void> {
    if (!selected.value) { hasKey.value = false; return }
    const { hasProviderKey } = await import('@/services/secureKeyStore')
    hasKey.value = await hasProviderKey(`search.${selected.value}`).catch(() => false)
}

onMounted(() => {
    endpointDraft.value = settings.state.search.endpoint ?? ''
    void refreshKeyState()
})

function sourceLabel(entry: (typeof TALOS_SEARCH_SOURCES)[number]): string {
    if (entry.id === 'provider') return t('search.providerSource')
    if (entry.id === 'custom') return t('search.customSource')
    if (entry.id === 'searxng') return 'SearXNG'
    if (entry.id === 'duckduckgo') return 'DuckDuckGo'
    return entry.label
}

const sourceOptions = computed(() => TALOS_SEARCH_SOURCES.map((entry) => ({
    value: entry.id,
    label: sourceLabel(entry),
    testId: `talos-search-source-${entry.id}`,
})))

function sourceOptionClass(): string {
    return 'talos-pressable intel-choice'
}

/**
 * Narrowed by lookup rather than cast. Nothing chosen is a real state here —
 * it arrives as '' and simply matches no option, which is exactly what the
 * radiogroup should announce.
 */
function chooseSource(value: string): void {
    const found = TALOS_SEARCH_SOURCES.find((entry) => entry.id === value)
    if (found) void choose(found.id)
}

async function choose(id: TalosSearchSourceId): Promise<void> {
    await settings.setSearchPreferences({ source: id })
    feedback.value = null
    keyDraft.value = ''
    await refreshKeyState()
}

async function saveKey(): Promise<void> {
    if (!selected.value || keyDraft.value.trim() === '' || busy.value) return
    busy.value = true
    feedback.value = null
    try {
        const { setProviderKey } = await import('@/services/secureKeyStore')
        await setProviderKey(`search.${selected.value}`, keyDraft.value)
        keyDraft.value = ''
        await refreshKeyState()
        feedback.value = 'search.keySaved'
    } catch {
        feedback.value = 'search.keySaveFailed'
    } finally {
        busy.value = false
    }
}

async function openTavilyPlatform(): Promise<void> {
    if (tavilyOpening.value) return
    tavilyOpening.value = true
    feedback.value = null
    try {
        const { openTalosLinkOnce } = await import('@/services/inAppBrowserService')
        const opened = await openTalosLinkOnce(TAVILY_PLATFORM_URL, 'system_browser')
        if (!opened) feedback.value = 'search.tavilyOpenFailed'
    } catch {
        feedback.value = 'search.tavilyOpenFailed'
    } finally {
        tavilyOpening.value = false
    }
}

/**
 * ⛔ 0.1.56 (11/12/2026): the same classifier the search runs at every request (`searchSources.personalEndpoint`), now also
 * here, with the sentence the provider endpoints use (`chatController.saveEndpoint`). Before, an address the search would
 * refuse was saved and confirmed, and failed only at the first search.
 */
async function saveEndpoint(): Promise<void> {
    const typed = endpointDraft.value.trim()
    if (typed) {
        const verdict = talosClassifyProviderEndpoint(typed)
        if (!verdict.allowed) {
            const key = verdict.reason.replace(/_(.)/g, (_, letter: string) => letter.toUpperCase())
            feedback.value = `models.endpointRefused.${key}`
            return
        }
    }
    await settings.setSearchPreferences({ endpoint: typed || null })
    feedback.value = typed ? 'search.addressSaved' : 'search.addressCleared'
}

/**
 * ⛔⛔ SPEGNERE NON È DIMENTICARE — e questo pulsante faceva tutt'e due.
 *
 * ## Come si è scoperto, il 2026-08-12
 *
 * Provando l'avviso «manca un motore di ricerca» **anche al verso contrario**:
 * tolto il motore, riletta la schermata degli strumenti, e poi rimesso Tavily.
 * Prima diceva «Chiave API · **una chiave è già salvata**»; dopo il giro diceva
 * «**Serve ancora una chiave**». Il giro non era neutro: aveva cancellato la
 * chiave dell'owner dal deposito sicuro.
 *
 * La riga che lo faceva era qui dentro, sotto un pulsante che si chiama
 * «Disattiva ricerca web»:
 *
 *     await clearProviderKey(`search.${selected.value}`)
 *
 * ## Perché è un difetto e non una scelta
 *
 * I due gesti hanno **costi di ritorno diversi di ordini di grandezza**.
 * Spegnere si annulla con un tocco. Una chiave cancellata non torna: si va sul
 * sito del servizio, se ne genera un'altra, e la si riscrive a mano su un
 * telefono. Metterli dietro allo stesso pulsante, col nome del più innocuo dei
 * due, è la definizione di un comando che mente sul proprio effetto — la stessa
 * famiglia dell'interruttore acceso su una capacità che non esiste.
 *
 * ⇒ Restano due, e ognuno dice cosa fa. `securityCatalog` distingue già
 * `reversible` da `irreversible` per gli strumenti del modello: la stessa
 * distinzione vale per i comandi che diamo alla persona.
 */
async function clearSource(): Promise<void> {
    // ⛔ La chiave RESTA, e anche l'indirizzo dell'istanza: sono configurazione,
    // non lo stato acceso/spento. Riscegliendo la fonte si riparte com'era.
    await settings.setSearchPreferences({ source: null })
    announceSourceOff('search.sourceOff')
}

/**
 * L'altro gesto, quello che non si annulla, col suo nome e il suo pulsante.
 *
 * ⛔ E spegne ANCHE la fonte, perché senza chiave quella fonte non può
 * rispondere. Non è il difetto di sopra al contrario: lì l'effetto in più era
 * *estraneo* al nome del comando; qui è la sua conseguenza diretta, e viene
 * detta nella stessa frase. La ragione è misurata nel codice: il cancello del
 * toolset guarda **solo** la fonte —
 *
 *     const source = sendRuntime.search.source
 *     if (!source) return null
 *
 * — e la chiave la legge dopo, al momento della chiamata. Lasciare la fonte
 * scelta senza chiave significherebbe offrire al modello uno strumento che
 * fallisce quando lo usa, mentre questa schermata scrive «la ricerca web resta
 * disattivata»: di nuovo due mondi che da fuori sembrano uno.
 */
async function forgetKey(): Promise<void> {
    if (!selected.value || busy.value) return
    busy.value = true
    // Taken before the source goes: with no source, refreshKeyState() has no key to read again.
    const id = `search.${selected.value}`
    try {
        const { clearProviderKey, hasProviderKey } = await import('@/services/secureKeyStore')
        await clearProviderKey(id).catch(() => {})
        await settings.setSearchPreferences({ source: null })
        await refreshKeyState()
        // Clearing can fail silently, so only the store says how it ended: gone, still there, or not readable.
        const stillSaved = await hasProviderKey(id).catch(() => null)
        announceSourceOff(stillSaved === null ? 'search.removalUnverified'
            : stillSaved ? 'search.keyStillSaved' : 'search.keyForgotten')
    } finally {
        busy.value = false
    }
}

/**
 * What the model will actually be offered, said plainly.
 *
 * The last three lines are a repair. This used to end at «ready», which
 * announced that the model could search the web — while the action policy
 * refused to send anything off the device and the tool was never offered at
 * all. The user configured a key, read a confirmation, asked for a search, and
 * got a polite refusal that named neither the permission nor where to change
 * it. A readiness message that does not consult the gate it depends on is not a
 * status: it is a guess printed in the same font as a fact.
 */
const readiness = computed(() => {
    if (!source.value) return 'none'
    if (source.value.needsKey && !hasKey.value) return 'key'
    if (source.value.needsEndpoint && !settings.state.search.endpoint) return 'url'
    return settings.effectiveToolPermissions().outbound
})

const readinessKeys = {
    none: 'search.noSource',
    key: 'search.keyNeeded',
    url: 'search.addressNeeded',
    deny: 'search.blockedByPermission',
    ask: 'search.readyWillAsk',
    allow: 'search.ready',
} as const
</script>

<template>
    <section class="settings-intelligence" data-testid="talos-search-source">
        <div class="intel-grid">
            <div
                class="intel-readiness"
                data-testid="talos-search-readiness"
                :data-ready="readiness"
                :role="feedback ? undefined : 'status'"
            >
                <component :is="readiness === 'deny' ? ShieldAlert : source ? Search : Globe" aria-hidden="true" />
                <span>
                    <small>{{ source ? sourceLabel(source) : t('search.webSearch') }}</small>
                    <strong>{{ t(readinessKeys[readiness]) }}</strong>
                </span>
            </div>

            <div
                v-if="!source && feedback"
                ref="feedbackNode"
                data-testid="talos-search-feedback"
                class="intel-feedback"
                :role="warning ? 'alert' : 'status'"
                tabindex="-1"
            >
                <strong v-if="feedback !== 'search.sourceOff'">{{ t('search.sourceOffTitle') }}</strong>
                <span>{{ t(feedback) }}</span>
            </div>

            <section class="intel-card">
                <h3 class="intel-title">
                    <ListFilter aria-hidden="true" />
                    <span>{{ t('search.source') }}</span>
                </h3>
                <p class="intel-hint">{{ t('search.description') }}</p>
                <TalosThemedFilter
                    group-class="intel-sources"
                    :model-value="selected ?? ''"
                    :options="sourceOptions"
                    :group-label="t('search.title')"
                    :option-class="sourceOptionClass"
                    @update:model-value="chooseSource"
                >
                    <template #option="{ option, selected: isChosen }">
                        <span>
                            <strong>{{ option.label }}</strong>
                            <small>{{ t(NOTE_KEYS[option.value as TalosSearchSourceId]) }}</small>
                        </span>
                        <span class="intel-mark" aria-hidden="true"><Check v-if="isChosen" /></span>
                    </template>
                </TalosThemedFilter>
            </section>

            <div class="intel-details">
                <section v-if="source" class="intel-card" data-testid="talos-search-config">
                    <h3 class="intel-title">
                        <component :is="source.needsEndpoint ? Server : Globe" aria-hidden="true" />
                        <span>{{ sourceLabel(source) }}</span>
                    </h3>
                    <template v-if="source.needsKey">
                        <label class="intel-field">
                            <span class="intel-key">
                                <strong>{{ t('search.apiKey') }}</strong>
                                <span v-if="hasKey" data-testid="talos-search-key-set">{{ t('search.keyAlreadySaved') }}</span>
                                <span v-else>{{ t('search.keyMissing') }}</span>
                            </span>
                            <input
                                v-model="keyDraft"
                                type="password"
                                inputmode="text"
                                autocomplete="off"
                                spellcheck="false"
                                data-testid="talos-search-key"
                                :placeholder="hasKey ? t('search.replaceKey') : t('search.pasteKey')"
                                :aria-describedby="feedback === 'search.keySaveFailed' ? feedbackId : undefined"
                            >
                        </label>
                        <button
                            v-if="selected === 'tavily'"
                            type="button"
                            data-testid="talos-tavily-api-key-link"
                            class="talos-pressable intel-action intel-link"
                            :disabled="tavilyOpening"
                            @click="openTavilyPlatform"
                        >
                            <Loader2 v-if="tavilyOpening" class="animate-spin text-[var(--talos-accent)]" aria-hidden="true" />
                            <ExternalLink v-else aria-hidden="true" />
                            <span>{{ t('search.tavilyKeyLink') }}</span>
                        </button>
                        <p v-if="hasKey && keyDraft.trim()" class="intel-hint">{{ t('search.replaceHint') }}</p>
                        <button
                            type="button"
                            class="talos-pressable intel-action intel-primary"
                            data-testid="talos-search-save-key"
                            :disabled="busy || !keyDraft.trim()"
                            @click="saveKey"
                        >
                            <Loader2 v-if="busy" class="animate-spin" aria-hidden="true" />
                            {{ t('search.saveKey') }}
                        </button>
                    </template>

                    <label v-if="source.needsEndpoint" class="intel-field">
                        <strong>{{ t('search.instanceAddress') }}</strong>
                        <input
                            v-model="endpointDraft"
                            type="url"
                            inputmode="url"
                            autocomplete="off"
                            spellcheck="false"
                            data-testid="talos-search-endpoint"
                            :placeholder="t('search.endpointPlaceholder')"
                            :aria-invalid="invalidAddress"
                            :aria-describedby="invalidAddress ? feedbackId : undefined"
                            @blur="saveEndpoint"
                            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                        >
                        <span class="intel-hint">{{ t('search.addressHint') }}</span>
                    </label>

                    <p
                        v-if="feedback"
                        :id="feedbackId"
                        class="intel-feedback"
                        data-testid="talos-search-feedback"
                        :role="warning && feedback !== 'search.tavilyOpenFailed' ? 'alert' : 'status'"
                        :aria-live="warning ? 'assertive' : 'polite'"
                    >{{ t(feedback) }}</p>

                    <div class="intel-divider intel-remove">
                        <button type="button" class="talos-pressable intel-action" data-testid="talos-search-clear" @click="clearSource">
                            {{ t('search.turnOff') }}
                        </button>
                        <p v-if="hasKey" class="intel-hint">{{ t('search.keepKey') }}</p>
                        <p v-else-if="source.needsEndpoint" class="intel-hint">{{ t('search.keepAddress') }}</p>
                        <p v-else-if="source.needsKey" class="intel-hint">{{ t('search.canReselect') }}</p>
                        <template v-if="hasKey">
                            <button
                                type="button"
                                class="talos-pressable intel-action intel-forget"
                                data-testid="talos-search-forget-key"
                                :aria-describedby="forgetHintId"
                                :disabled="busy"
                                @click="forgetKey"
                            >
                                <Trash2 aria-hidden="true" />
                                <span>{{ t('search.forgetKey') }}</span>
                            </button>
                            <p :id="forgetHintId" class="intel-hint">{{ t('search.forgetHint') }}</p>
                        </template>
                    </div>
                </section>
                <slot />
            </div>
        </div>
    </section>
</template>
