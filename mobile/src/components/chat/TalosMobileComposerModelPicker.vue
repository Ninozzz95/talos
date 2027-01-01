<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useTalosI18n } from '@/i18n'
import { Check, ChevronDown, Cpu, Loader2, RefreshCw, Search, SearchX, WandSparkles, X } from '@lucide/vue'
import TalosMobileProviderIcon from '@/components/models/TalosMobileProviderIcon.vue'
import TalosMobileProviderTabs from '@/components/chat/TalosMobileProviderTabs.vue'
// D-0147-UI-2: pigra come la pastiglia del piano: chi non usa il piano non carica il suo servizio
const TalosMobileChatgptRigaPiano = defineAsyncComponent(() => import('@/components/chat/TalosMobileChatgptRigaPiano.vue'))
import {
    groupTalosModelsByProvider,
    talosModelGroupsOpenByDefault,
} from '@/lib/chat/modelPickerGrouping'
import type {
    TalosMobileModelProfileView,
    TalosMobileRoutingProfileView,
} from '@/components/chat/mobileChatTypes'
import { talosMobileModelProfileIsCallable, talosMobileProviderById } from '@/lib/mobileProviders'
import { nomeDelFornitoreR4 } from '@/lib/harness/r4/fornitoriR4'

const props = withDefaults(defineProps<{
    modelProfiles: TalosMobileModelProfileView[]
    routingProfiles?: TalosMobileRoutingProfileView[]
    selectedModelProfileId?: string | null
    selectedRoutingProfileId?: string | null
    loadingModels?: boolean
    loadingRoutes?: boolean
    refreshingModels?: boolean
    /**
     * Why the list may be short: one already-translated sentence per provider
     * that failed to answer.
     *
     * Without it this panel had one empty state for every reason — 'no models
     * available, add one in the Model Lab' — and said it just as loudly when
     * discovery had FAILED. On a tablet holding a two-gigabyte model in a
     * folder the app could not open, that sentence sent the search in the
     * wrong direction for three rounds. Advice given confidently for the
     * wrong situation is worse than no advice.
     */
    discoveryProblems?: ReadonlyArray<{ message: string, detail?: string | null }>
    /**
     * ⭐ 3/9 — avm-03, dal vivo (item 2): questo picker si monta due volte
     * nello stesso foglio "Model & reasoning" (TalosMobileModelEffortDrawer.vue
     * — il catalogo principale, e la lista dell'esecutore sotto "EXECUTOR
     * MODEL"), e la SUA header interna diceva sempre lo stesso "MODELS"
     * generico in entrambi i casi — la seconda comparsa non diceva di essere
     * la lista dell'esecutore. Pre-tradotta (non una chiave i18n) perché chi
     * la monta decide il testo esatto; `undefined` mantiene l'header di
     * sempre per il catalogo principale, zero cambio lì.
     */
    modelsSectionLabel?: string
    /**
     * ⛔ D-RM4-3 (Pad 20/10/2026): il Codice sulla sessione di un PC non offre il Laboratorio modelli, che è quello del TELEFONO
     * (i modelli li sceglie il PC). Vero di serie: la chat resta com'è.
     */
    showModelLab?: boolean
    /**
     * Pad 22/10/2026: the Code screen opens a local model (seconds) before it is chosen. The row being opened says so and, meanwhile,
     * a tap on any row is ignored: a second tap would open a second time.
     */
    openingModelProfileId?: string | null
    /**
     * ⛔ D-0147-UI-2 (owner 27/10/2026, mockup approvato): sul telefono lo stato del piano ChatGPT è la prima riga del gruppo
     * ChatGPT (`TalosMobileChatgptRigaPiano`), non più una pastiglia nel compositore. `null`: nessuna riga (tablet, desktop).
     */
    pianoChatgpt?: 'attivo' | 'limite' | null
    /**
     * Un solo scorrimento nel foglio. Il catalogo a schede ospita anche l'esecutore nei risultati.
     * Un elenco senza schede dentro al foglio lascia lo scorrimento al contenitore.
     */
    dentroAlFoglio?: boolean
    /**
     * ⭐ Owner 27/10/2026 (mockup del compositore approvato): «organizzare più provider con Tab pill a scorrimento». Nel foglio
     * «Modello e ragionamento» durante la ricerca nessuna scheda è attiva. Le pillole restano disponibili
     * con il conteggio completo. Fuori (la barra) restano i gruppi.
     */
    schede?: boolean
}>(), {
    routingProfiles: () => [],
    openingModelProfileId: null,
    pianoChatgpt: null,
    dentroAlFoglio: false,
    schede: false,
    selectedModelProfileId: null,
    selectedRoutingProfileId: null,
    loadingModels: false,
    loadingRoutes: false,
    refreshingModels: false,
    discoveryProblems: () => [],
    modelsSectionLabel: undefined,
    showModelLab: true,
})

const emit = defineEmits<{
    selectModelProfile: [profileId: string]
    selectModelRoutingProfile: [profileId: string]
    requestClose: []
    refreshModels: []
    openModelLab: []
}>()

const { t, locale } = useTalosI18n()
const idEsecutore = `talos-mobile-model-picker-models-${useId()}`
const idTitolo = computed(() => props.modelsSectionLabel ? idEsecutore : 'talos-mobile-model-picker-models')
const cardCompatte = computed(() => props.schede || props.dentroAlFoglio)
const catalogoNelFoglio = computed(() => props.schede && props.dentroAlFoglio)
const listbox = ref<HTMLElement | null>(null)
const visibleProfiles = computed(() => props.modelProfiles.filter((profile) => profile.show_in_composer))

/**
 * Owner 2026-07-27: with a provider like OpenRouter the list became "una lista
 * infinita". Past a couple of dozen entries a flat list stops being a list and
 * becomes a scroll, and the model you want is never the one on screen.
 */
const modelQuery = ref('')
const campo = ref<HTMLInputElement | null>(null)
const risultati = ref<HTMLElement | null>(null)
const searching = computed(() => modelQuery.value.trim() !== '')
const catalogo = computed(() => groupTalosModelsByProvider(visibleProfiles.value, ''))
const modelGroups = computed(() => searching.value
    ? groupTalosModelsByProvider(visibleProfiles.value, modelQuery.value)
    : catalogo.value)

/**
 * Which groups are open. Seeded from the arrangement, then owned by the user.
 *
 * `null` means "not yet touched", so the defaults keep applying while the
 * search narrows — once a header is tapped, that choice stands.
 */
const openedGroups = ref<string[] | null>(null)
const openGroups = computed(() => openedGroups.value
    ?? talosModelGroupsOpenByDefault(
        modelGroups.value,
        props.selectedModelProfileId ?? null,
        searching.value,
    ))

function toggleGroup(provider: string): void {
    const current = openGroups.value
    openedGroups.value = current.includes(provider)
        ? current.filter((entry) => entry !== provider)
        : [...current, provider]
}

// ⭐ Le schede (vedi la prop `schede`): una per fornitore, più «Automatico» prima se ci sono rotte.
const ROTTE = '__rotte'
const schedeAttive = computed(() => props.schede && !searching.value)
const conRotte = computed(() => props.routingProfiles.length > 0 || props.loadingRoutes)
const elencoSchede = computed(() => [
    ...(conRotte.value ? [{ id: ROTTE, nome: t('chat.autoRouting'), quanti: props.routingProfiles.length }] : []),
    ...catalogo.value.map((g) => ({ id: g.provider, nome: groupLabel(g.provider), quanti: g.profiles.length })),
])
const schedaDelModello = computed<string | null>(() => {
    if (props.selectedRoutingProfileId && conRotte.value) return ROTTE
    return catalogo.value.find((g) => g.profiles.some((p) => p.id === props.selectedModelProfileId))?.provider ?? null
})
const schedaScelta = ref<string | null>(null)
const schedaAttiva = computed(() => {
    // Mentre la ricerca è globale non cambiano né la scheda visibile né lo scorrimento dei risultati.
    if (searching.value) return ''
    const ids = elencoSchede.value.map((s) => s.id)
    if (schedaScelta.value && ids.includes(schedaScelta.value)) return schedaScelta.value
    return schedaDelModello.value ?? ids[0] ?? ''
})
const gruppiVisibili = computed(() => (schedeAttive.value ? modelGroups.value.filter((g) => g.provider === schedaAttiva.value) : modelGroups.value))

function cambiaScheda(id: string): void {
    schedaScelta.value = id
    modelQuery.value = ''
}

function azzeraRicerca(): void {
    modelQuery.value = ''
    campo.value?.focus({ preventScroll: true })
}

function tastoRicerca(event: KeyboardEvent): void {
    if (event.isComposing) return
    if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (modelQuery.value) azzeraRicerca()
        else emit('requestClose')
    } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
        event.preventDefault()
        focusAt(0)
    }
}

/*
 * ⭐ SELETTORE-01 (owner 28/10/2026: «quando apro il selettore modelli non vedo selezionato e centrato il modello in uso»; regola
 * comune col desktop, che ha lo stesso difetto sul 4174). All'apertura la riga in uso viene portata AL CENTRO della sua lista. Si
 * muove SOLO la lista che scorre, mai il foglio o la pagina (nota del Desktop: `scrollIntoView` muove ogni antenato che scorre),
 * e senza animazione: è un posto in cui ci si trova, non un movimento da guardare. Hermes fa lo stesso con `block: 'nearest'`
 * (`model-catalog-menu.tsx:669`); qui al centro, per il colpo d'occhio.
 */
const radice = ref<HTMLElement | null>(null)
// Negli altri contesti si cerca la lista più vicina, senza mai spostare la pagina.
function listaCheScorre(el: HTMLElement): HTMLElement | null {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        const { overflowY } = getComputedStyle(p)
        if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight) return p
    }
    return null
}
onMounted(async () => {
    // Il secondo elenco è nello stesso scorrimento. All'apertura prevale il modello principale.
    if (props.dentroAlFoglio && props.modelsSectionLabel) return
    await nextTick()
    await new Promise<void>((ok) => requestAnimationFrame(() => ok()))
    if (!radice.value || !listbox.value || searching.value || schedaScelta.value) return
    // L'esecutore nello slot ha il suo listbox. Non centrarlo al posto del modello principale.
    const riga = listbox.value.querySelector<HTMLElement>('[data-talos-mobile-model-option][aria-selected="true"]')
    if (!riga) return
    const lista = catalogoNelFoglio.value ? risultati.value : listaCheScorre(riga)
    if (!lista) return
    const centra = (): void => {
        const r = riga.getBoundingClientRect()
        const l = lista.getBoundingClientRect()
        lista.scrollTop += (r.top + r.height / 2) - (l.top + l.height / 2)
    }
    centra()
    // SELETTORE-03 (misurato sul Pad, vc345): il foglio si apre CRESCENDO, la lista misura 277 px quando la si centra e 636 un attimo
    // dopo. Si ricentra a ogni cambio di misura per un secondo, finché la persona non tocca la lista: da lì la lista è sua.
    // SELETTORE-04 (vc346, telefono orizzontale): anche il CONTENUTO cambia, la riga pigra del piano ChatGPT spinge giù i modelli di
    // 57 px senza che la lista cambi misura; per questo si osserva anche il selettore.
    if (typeof ResizeObserver === 'undefined') return
    const contenuto = catalogoNelFoglio.value ? listbox.value : radice.value
    const osservatore = new ResizeObserver(centra)
    const tocchi = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const
    const tempo = setTimeout(() => smettiDiCentrare?.(), 1000)
    smettiDiCentrare = () => {
        osservatore.disconnect()
        clearTimeout(tempo)
        tocchi.forEach((tipo) => lista.removeEventListener(tipo, smetti))
        smettiDiCentrare = null
    }
    const smetti = (): void => smettiDiCentrare?.()
    tocchi.forEach((tipo) => lista.addEventListener(tipo, smetti, { passive: true }))
    osservatore.observe(lista)
    if (contenuto !== lista) osservatore.observe(contenuto)
})
let smettiDiCentrare: (() => void) | null = null
onBeforeUnmount(() => smettiDiCentrare?.())

// A new search is a new question: the user's collapse choices were about the
// previous set of results and should not survive it.
watch(modelQuery, () => { openedGroups.value = null })
watch([modelQuery, schedaAttiva], () => {
    if (!props.schede || !risultati.value) return
    smettiDiCentrare?.()
    risultati.value.scrollTop = 0
}, { flush: 'post' })

function capabilityValue(profile: TalosMobileModelProfileView, key: string): unknown {
    return profile.capabilities?.[key]
}

/**
 * ⛔ «unknown» NON è un'informazione: è un campo che non abbiamo.
 *
 * Owner 2026-09-11 dal Pad: nel selettore, sotto ogni modello LOCALE, la riga
 * diceva «unknown - testo». Quell'«unknown» è il valore letterale di
 * `chat_compatibility`, che `localAdapter.ts` scrive così per costruzione
 * (riga ~2090: `chatCompatibility: 'unknown' as const`) — un GGUF sul telefono
 * non viene interrogato su quali API di chat supporti, quindi non lo sappiamo
 * e non possiamo saperlo senza aprirlo.
 *
 * Il difetto era il ramo finale: `typeof value === 'string' ? value : …`
 * stampava la stringa GREZZA, e siccome «unknown» È una stringa non arrivava
 * mai alla traduzione — a schermo finiva la parola inglese del protocollo.
 *
 * ⇒ Un campo mancante si OMETTE, non si riempie con un segnaposto: «unknown
 * and missing metadata should be treated the same for display purposes», e i
 * campi senza valore si lasciano vuoti invece di scriverci «unknown»/«N/D»
 * (prassi metadati W3C, letta 12/09/2026). Vale anche per un valore che non
 * riconosciamo: un'etichetta che non sappiamo tradurre è gergo di protocollo,
 * non una parola per chi legge.
 *
 * `null` = questa riga non ha niente da dire su questo punto.
 */
function compatibilityLabel(profile: TalosMobileModelProfileView): string | null {
    const value = capabilityValue(profile, 'chat_compatibility')
    if (value === 'supported') return t('chat.compatibilitySupported')
    if (value === 'unsupported') return t('chat.compatibilityUnsupported')
    return null
}

function contextLabel(profile: TalosMobileModelProfileView): string | null {
    const value = capabilityValue(profile, 'context_length')
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
    const formatted = value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
    return t('chat.contextValue', { value: formatted })
}

function modalityLabel(profile: TalosMobileModelProfileView): string | null {
    const value = capabilityValue(profile, 'input_modalities')
    if (!Array.isArray(value)) return null
    const modalities = value.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    const localized = modalities.map((modality) => {
        const key = `chat.modality${modality.charAt(0).toUpperCase()}${modality.slice(1)}`
        return t(key)
    })
    return localized.length ? localized.join(' + ') : null
}

/**
 * La terza riga di un modello: solo i pezzi che esistono davvero.
 *
 * ⛔ Si compone qui e non nel template perché i separatori erano attaccati ai
 * pezzi che SEGUONO (` - {{ contextLabel }}`): con il primo pezzo assente la
 * riga sarebbe cominciata con un trattino, e con tutti e tre assenti sarebbe
 * rimasto uno `<span>` vuoto che occupa comunque una riga di altezza sotto ogni
 * modello. Un separatore è una relazione fra due cose: senza le due cose non
 * esiste.
 *
 * `null` = niente da dire, e allora la riga non si disegna affatto.
 */
/**
 * The second line: the provider's model id — except for a LOCAL model, whose
 * "id" is the file path on the device (`/storage/emulated/0/…/x.gguf`, seen on
 * the Pad 12/09/2026). A path is not information for the person: the name is
 * already on the first line, so the second says where it lives.
 */
function modelLine(profile: TalosMobileModelProfileView): string {
    if (profile.provider !== 'local') return profile.model
    // `r4:…` = il modello della sessione del Codice che l'app non elenca più (`profiloDelModelloR4`): il file non c'è (22/10/2026)
    return profile.id.startsWith('r4:') ? t('chat.localModelMissingLine') : t('chat.localModelLine')
}

function detailLabel(profile: TalosMobileModelProfileView): string | null {
    const parts = [compatibilityLabel(profile), contextLabel(profile), modalityLabel(profile)]
        .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    // Lo stesso separatore della riga sopra (`modello - stato`): due righe
    // adiacenti che elencano cose dello stesso oggetto si leggono come una sola
    // se le si punteggia allo stesso modo.
    return parts.length ? parts.join(' - ') : null
}

/**
 * A status we cannot say in words is omitted, like the compatibility above:
 * on the Pad (12/09/2026) every local model read «untested» — the protocol's
 * word, never translated. `null` = nothing to say.
 */
function statusLabel(status: string): string | null {
    if (status === 'enabled') return t('chat.statusEnabled')
    if (status === 'disabled') return t('chat.statusDisabled')
    if (status === 'untested') return t('chat.statusUntested')
    return null
}

/**
 * Second line of a model row: where it lives, then its status — only the parts that exist.
 * ⛔ «untested» is the connection test of a cloud provider: a model on the device never gets one, so on the Pad (22/10/2026)
 * every local model read «not tried yet» even after hours of use. For a local model there is nothing to say.
 */
function secondLine(profile: TalosMobileModelProfileView): string {
    // un modello del dispositivo si APRE; uno in rete si cambia soltanto (revisione avversaria 22/10, rilievo 13)
    if (profile.id === props.openingModelProfileId) return t(profile.provider === 'local' ? 'chat.modelOpening' : 'chat.modelSwitching')
    // ⛔ D-0145-4 (Desktop 25/10, sessione del PC): un modello del PC (`pc:`, `modelliDelPc.ts`) non ha uno stato vero (il telefono non
    // lo prova: «mai provato» anche dopo dieci giri) e il suo id è del PC («chatgpt:gpt-6-luna»), non una parola: il nome e il gruppo
    // bastano, la seconda riga non c'è; un agente sul computer che non si può scegliere dice perché (righe 321 e 322)
    if (profile.id.startsWith('pc:')) return profile.unavailable_key ? t(profile.unavailable_key) : ''
    // ⛔ D-0145-4b: lo stesso per un modello in rete del Codice che l'app non elenca più (`r4:`, `profiloDelModelloR4`): nessuno l'ha
    // provato dal telefono e `model` è l'id di r4; il locale `r4:` dice invece che il file non c'è (`modelLine`)
    if (profile.id.startsWith('r4:') && profile.provider !== 'local') return ''
    const stato = profile.provider === 'local' && profile.status === 'untested' ? null : statusLabel(profile.status)
    return [modelLine(profile), stato].filter((part): part is string => !!part).join(' - ')
}

/**
 * The heading of a provider group (Pad 22/10/2026: it was the raw id, «LOCAL» even in Italian): the device in the person's language,
 * a provider by its own name; an id the app does not know stays as it is.
 */
const openingLiveText = computed(() => {
    const profilo = props.modelProfiles.find((p) => p.id === props.openingModelProfileId)
    return profilo ? secondLine(profilo) : ''
})

/** Durante il cambio il testo di stato non sostituisce l'ID pubblico. Mai esporre percorsi locali o ID di sessione. */
function idDuranteCambio(profile: TalosMobileModelProfileView): string {
    if (!cardCompatte.value || profile.id !== props.openingModelProfileId) return ''
    if (profile.provider === 'local' || profile.id.startsWith('pc:') || profile.id.startsWith('r4:')) return ''
    return profile.model
}

function groupLabel(provider: string): string {
    if (provider === 'local') return t('chat.localModelLine')
    // anomalia 3 di Marco (24/10/2026): i modelli del PC, «Sul computer» accanto a «Sul dispositivo», non l'id grezzo
    if (provider === 'computer') return t('chat.computerModelLine')
    if (provider === 'esterno') return t('chat.computerAgentsLine')
    const conosciuto = talosMobileProviderById(provider)
    // riga 281 (owner v3058): un fornitore del registro di r4 (Groq, Z.AI porta Anthropic…) col suo nome nella lingua dell'app
    return conosciuto.id === provider ? conosciuto.label : (nomeDelFornitoreR4(provider, locale.value) ?? provider)
}

function routingIsSelectable(profile: TalosMobileRoutingProfileView): boolean {
    return profile.status === 'enabled' && profile.lane_count > 0
}

function chooseModelProfile(profile: TalosMobileModelProfileView): void {
    if (props.openingModelProfileId) return
    if (!talosMobileModelProfileIsCallable(profile)) return
    // Alla chiusura del filtro segui il modello confermato dal compositore.
    if (props.schede && searching.value) schedaScelta.value = null
    emit('selectModelProfile', profile.id)
}

function chooseRoutingProfile(profile: TalosMobileRoutingProfileView): void {
    if (!routingIsSelectable(profile)) return
    if (props.schede && searching.value) schedaScelta.value = null
    emit('selectModelRoutingProfile', profile.id)
}

function enabledOptions(): HTMLButtonElement[] {
    if (!listbox.value) return []
    const options = Array.from(listbox.value.querySelectorAll<HTMLButtonElement>(
        '[data-talos-mobile-model-option]:not(:disabled)',
    ))
    if (!props.schede) return options
    return options.filter(option => {
        if (option.getAttribute('aria-disabled') === 'true') return false
        const provider = option.closest<HTMLElement>('[data-model-group]')?.dataset.modelGroup
        return !searching.value || !provider || openGroups.value.includes(provider)
    })
}

function focusAt(index: number): void {
    const options = enabledOptions()
    if (!options.length) {
        if (props.schede) listbox.value?.querySelector<HTMLButtonElement>('[data-model-group] > button, [data-talos-model-reset]')?.focus()
        return
    }
    options[(index + options.length) % options.length]?.focus()
}

function moveFocus(target: EventTarget | null, delta: number): void {
    const options = enabledOptions()
    if (!options.length) return
    const current = target instanceof HTMLElement ? options.indexOf(target as HTMLButtonElement) : -1
    focusAt(current + delta)
}

function onListKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
        event.preventDefault()
        moveFocus(event.target, 1)
        return
    }
    if (event.key === 'ArrowUp') {
        event.preventDefault()
        moveFocus(event.target, -1)
        return
    }
    if (event.key === 'Home') {
        event.preventDefault()
        focusAt(0)
        return
    }
    if (event.key === 'End') {
        event.preventDefault()
        focusAt(-1)
        return
    }
    if (event.key === 'Escape') {
        event.preventDefault()
        emit('requestClose')
    }
}
</script>

<template>
    <div
        ref="radice"
        class="talos-mobile-model-picker"
        :class="{ 'picker-schede': schede }"
        data-testid="talos-mobile-composer-model-picker"
    >
        <!--
            ⛔ `max-h` sì, `min-h` NO.

            Il tetto serve: con 413 modelli di OpenRouter aperti la lista deve
            smettere di crescere e cominciare a scorrere.

            Il pavimento no, e costava un buco. Con `min-h-[40dvh]` su uno
            schermo da 2400 px la lista occupava 960 px anche quando conteneva
            tre righe da 400: 560 px di nero fra l'ultimo provider e la riga
            «Refresh · Model Lab», cioè un quarto dello schermo. Owner
            2026-08-15, guardando la vista: «c'è tanto spazio tra openrouter e
            zona refresh/model lab».

            ⇒ Un pannello si adatta a quello che contiene. Il vuoto non era
            respiro: era un pavimento pensato per la lista aperta, applicato
            anche quando è chiusa.
        -->
        <TalosMobileProviderTabs
            v-if="schede && elencoSchede.length"
            :schede="elencoSchede"
            :attiva="schedaAttiva"
            :del-modello="schedaDelModello"
            :etichetta="$t('chat.providerTabs')"
            :etichetta-modello-qui="$t('chat.chosenModelIsHere')"
            pannello="talos-provider-tabpanel"
            @scegli="cambiaScheda"
        />
        <div v-if="schede" data-talos-model-find>
            <Search :size="17" aria-hidden="true" />
            <input
                ref="campo"
                v-model="modelQuery"
                type="search"
                inputmode="search"
                enterkeyhint="search"
                autocomplete="off"
                data-testid="talos-model-search"
                :aria-label="$t('chat.searchModels')"
                :placeholder="$t('chat.searchModels')"
                @keydown="tastoRicerca"
            >
            <button v-if="modelQuery" type="button" :aria-label="$t('chats.reset')" @click="azzeraRicerca">
                <X :size="17" aria-hidden="true" />
            </button>
        </div>
        <!-- APG Tabs (revisione del Desktop, 28/10): con le schede l'elenco è il pannello della scheda attiva -->
        <div
            ref="risultati"
            :data-talos-model-results="schede ? '' : undefined"
            :id="schede ? 'talos-provider-tabpanel' : undefined"
            :role="schedeAttive && schedaAttiva ? 'tabpanel' : undefined"
            :aria-labelledby="schedeAttive && schedaAttiva ? `talos-provider-tab-${schedaAttiva}` : undefined"
            @pointerdown="catalogoNelFoglio && $event.stopPropagation()"
        >
        <div
            ref="listbox"
            role="listbox"
            :aria-label="$t('chat.modelForConversation')"
            :class="[
                schede ? 'space-y-2' : 'space-y-3 pr-1',
                !schede && !dentroAlFoglio && 'max-h-[70dvh] overflow-y-auto overscroll-contain',
            ]"
            @keydown="onListKeydown"
        >
            <section
                v-if="(routingProfiles.length || loadingRoutes) && (!schedeAttive || schedaAttiva === '__rotte')"
                role="group"
                aria-labelledby="talos-mobile-model-picker-auto"
                class="space-y-1"
            >
                <header
                    id="talos-mobile-model-picker-auto"
                    class="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase text-[var(--talos-muted,var(--muted-foreground))]"
                >
                    <WandSparkles class="size-3.5 text-[var(--talos-accent,var(--primary))]" aria-hidden="true" />
                    {{ $t('chat.autoRouting') }}
                    <span class="ml-1 min-w-0 wrap-anywhere text-3xs font-normal normal-case">
                        {{ $t('chat.autoRoutingDetail') }}
                    </span>
                </header>
                <p
                    v-if="loadingRoutes"
                    role="status"
                    class="px-2 py-2 text-xs text-[var(--talos-muted,var(--muted-foreground))]"
                >
                    {{ $t('chat.loadingRoutes') }}
                </p>
                <button
                    v-for="profile in routingProfiles"
                    :key="profile.id"
                    type="button"
                    role="option"
                    data-talos-mobile-model-option
                    data-testid="talos-mobile-model-route-option"
                    :data-routing-profile-id="profile.id"
                    :aria-selected="profile.id === selectedRoutingProfileId"
                    :disabled="!routingIsSelectable(profile)"
                    :class="{ 'scheda-modello': cardCompatte }"
                    class="talos-mobile-model-option flex min-h-touch w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--talos-ring,var(--ring))] disabled:cursor-not-allowed disabled:opacity-50"
                    :data-selected="profile.id === selectedRoutingProfileId ? 'true' : 'false'"
                    @click="chooseRoutingProfile(profile)"
                >
                    <WandSparkles class="size-5 shrink-0 text-[var(--talos-accent,var(--primary))]" aria-hidden="true" />
                    <span class="flex min-w-0 flex-1 flex-col">
                        <span class="font-medium text-[var(--talos-text,var(--foreground))]" :class="cardCompatte ? 'nome-modello' : 'truncate'">{{ profile.name }}</span>
                        <span class="text-2xs text-[var(--talos-muted,var(--muted-foreground))]" :class="cardCompatte ? 'wrap-anywhere' : 'truncate'">
                            {{ $t('chat.routeLaneStatus', { count: profile.lane_count, status: statusLabel(profile.status) ?? profile.status }) }}
                        </span>
                    </span>
                    <span v-if="cardCompatte" data-talos-model-check aria-hidden="true">
                        <Check v-if="profile.id === selectedRoutingProfileId" :size="13" :stroke-width="2.7" />
                    </span>
                    <Check
                        v-else-if="profile.id === selectedRoutingProfileId"
                        class="size-4 shrink-0 text-[var(--talos-accent,var(--primary))]"
                        aria-hidden="true"
                    />
                </button>
            </section>

            <section
                v-if="!schedeAttive || schedaAttiva !== '__rotte'"
                role="group"
                :aria-labelledby="idTitolo"
                class="space-y-1"
            >
                <header
                    :id="idTitolo"
                    class="px-1 text-xs font-semibold uppercase text-[var(--talos-muted,var(--muted-foreground))]"
                    :class="{ 'sr-only': schede }"
                >
                    {{ modelsSectionLabel || $t('chat.models') }}
                </header>
                <p
                    v-if="loadingModels"
                    role="status"
                    class="px-2 py-2 text-xs text-[var(--talos-muted,var(--muted-foreground))]"
                >
                    {{ $t('chat.loadingProfiles') }}
                </p>
                <template v-else>
                    <!-- A failure is reported as a failure, also next to models that did arrive: a provider whose list
                         failed must not just vanish (owner, 31/12/2026). The generic hint is only right when discovery
                         actually succeeded and found nothing. -->
                    <div
                        v-for="problem in discoveryProblems"
                        :key="problem.message"
                        role="alert"
                        data-testid="talos-model-discovery-problem"
                        class="px-2 py-2 text-xs leading-5 text-[var(--talos-danger,var(--destructive))]"
                    >
                        <p>{{ problem.message }}</p>
                        <!-- The evidence, on its own line and in monospace. It
                             is kept out of the sentence because interpolated
                             parameters are HTML-escaped, and a path through that
                             escaping reads `&#x2F;storage&#x2F;…` — which is
                             what a user was actually shown before this. Rendered
                             as text, never as markup. -->
                        <p
                            v-if="problem.detail"
                            data-testid="talos-model-discovery-detail"
                            class="mt-1 break-all font-mono text-2xs text-[var(--talos-muted,var(--muted-foreground))]"
                        >
                            {{ problem.detail }}
                        </p>
                    </div>
                    <button
                        v-if="discoveryProblems.length"
                        type="button"
                        data-testid="talos-model-discovery-retry"
                        :disabled="refreshingModels"
                        class="mx-2 inline-flex min-h-touch items-center gap-2 rounded-md text-xs font-medium text-[var(--talos-text,var(--foreground))]"
                        @click="emit('refreshModels')"
                    >
                        <RefreshCw :class="['size-4', refreshingModels ? 'animate-spin' : '']" aria-hidden="true" />
                        {{ $t('common.retry') }}
                    </button>
                    <p
                        v-else-if="!visibleProfiles.length"
                        class="px-2 py-2 text-xs leading-5 text-[var(--talos-muted,var(--muted-foreground))]"
                    >
                        {{ $t('chat.noComposerModels') }}
                    </p>
                </template>
                <label v-if="!schede && visibleProfiles.length > 6" class="relative mb-1 block px-1">
                    <Search class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--talos-muted,var(--muted-foreground))]" aria-hidden="true" />
                    <input
                        v-model="modelQuery"
                        type="search"
                        inputmode="search"
                        data-testid="talos-model-search"
                        :aria-label="$t('chat.searchModels')"
                        :placeholder="$t('chat.searchModels')"
                        class="min-h-touch w-full rounded-lg border border-[var(--talos-border)] bg-[var(--talos-panel)] pl-8 pr-2 text-sm text-[var(--talos-text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
                    >
                </label>

                <div v-if="searching && !modelGroups.length" class="px-2 py-2 text-xs text-[var(--talos-muted,var(--muted-foreground))]"
                    :class="{ 'nessun-modello': schede }">
                    <SearchX v-if="schede" :size="23" aria-hidden="true" />
                    <p role="status" class="wrap-anywhere">{{ $t('chat.noModelMatches', { query: modelQuery.trim() }) }}</p>
                    <button v-if="schede" type="button" data-talos-model-reset @click="azzeraRicerca">{{ $t('chats.clearFilters') }}</button>
                </div>

                <!-- rilievo 12: le righe ignorano i tocchi mentre un modello si apre; chi usa il lettore di schermo sente perché -->
                <p data-testid="talos-mobile-model-opening-live" class="sr-only" aria-live="polite">{{ openingLiveText }}</p>
                <div v-for="group in gruppiVisibili" :key="group.provider" :data-model-group="group.provider">
                    <button
                        v-if="!schedeAttive"
                        type="button"
                        :data-testid="`talos-model-group-${group.provider}`"
                        :aria-expanded="openGroups.includes(group.provider)"
                        class="talos-pressable flex min-h-touch w-full items-center gap-2 rounded-md px-2 text-left"
                        @click="toggleGroup(group.provider)"
                    >
                        <TalosMobileProviderIcon :provider="group.provider" class="size-5" />
                        <span class="min-w-0 wrap-anywhere text-xs font-semibold uppercase tracking-wide text-[var(--talos-muted,var(--muted-foreground))]">
                            {{ groupLabel(group.provider) }}
                        </span>
                        <span class="text-2xs text-[var(--talos-muted,var(--muted-foreground))]">{{ group.profiles.length }}</span>
                        <ChevronDown
                            class="ml-auto size-4 transition-transform"
                            :class="openGroups.includes(group.provider) ? '' : '-rotate-90'"
                            aria-hidden="true"
                        />
                    </button>
                    <div v-show="schedeAttive || openGroups.includes(group.provider)" :class="cardCompatte ? 'gruppo-schede' : 'space-y-1 pl-1'">
                <TalosMobileChatgptRigaPiano v-if="group.provider === 'chatgpt' && pianoChatgpt" :al-limite="pianoChatgpt === 'limite'" />
                <!-- righe 321 e 322: qui si scelgono soltanto, l'interruttore è sul computer -->
                <p v-if="group.provider === 'esterno'" data-testid="talos-model-agents-hint" class="col-span-full px-2 pb-1 text-2xs text-[var(--talos-muted,var(--muted-foreground))]">{{ t('chat.computerAgentsHint') }}</p>
                <button
                    v-for="profile in group.profiles"
                    :key="profile.id"
                    type="button"
                    role="option"
                    data-talos-mobile-model-option
                    data-testid="talos-mobile-model-option"
                    :data-model-profile-id="profile.id"
                    :aria-selected="profile.id === selectedModelProfileId"
                    :aria-busy="profile.id === openingModelProfileId ? 'true' : undefined"
                    :aria-disabled="openingModelProfileId && profile.id !== openingModelProfileId ? 'true' : undefined"
                    :disabled="!talosMobileModelProfileIsCallable(profile)"
                    :class="{ 'scheda-modello': cardCompatte }"
                    class="talos-mobile-model-option flex min-h-touch w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--talos-ring,var(--ring))] disabled:cursor-not-allowed disabled:opacity-50"
                    :data-selected="profile.id === selectedModelProfileId ? 'true' : 'false'"
                    @click="chooseModelProfile(profile)"
                >
                    <TalosMobileProviderIcon :provider="profile.provider" class="size-8" />
                    <span class="flex min-w-0 flex-1 flex-col">
                        <span class="font-medium text-[var(--talos-text,var(--foreground))]" :class="cardCompatte ? 'nome-modello' : 'truncate'">{{ profile.display_name }}</span>
                        <span v-if="idDuranteCambio(profile)" class="id-modello font-mono">{{ profile.model }}</span>
                        <span v-if="secondLine(profile)" class="font-mono text-2xs text-[var(--talos-muted,var(--muted-foreground))]" :class="cardCompatte ? 'id-modello' : 'truncate'">
                            {{ secondLine(profile) }}
                        </span>
                        <span
                            v-if="detailLabel(profile)"
                            data-testid="talos-mobile-model-option-detail"
                            class="text-2xs text-[var(--talos-muted,var(--muted-foreground))]"
                            :class="cardCompatte ? 'wrap-anywhere' : 'truncate'"
                        >{{ detailLabel(profile) }}</span>
                    </span>
                    <Loader2
                        v-if="profile.id === openingModelProfileId"
                        data-testid="talos-mobile-model-option-opening"
                        class="size-4 shrink-0 text-[var(--talos-accent,var(--primary))] animate-spin"
                        aria-hidden="true"
                    />
                    <span v-else-if="cardCompatte" data-talos-model-check aria-hidden="true">
                        <Check v-if="profile.id === selectedModelProfileId" :size="13" :stroke-width="2.7" />
                    </span>
                    <Check
                        v-else-if="profile.id === selectedModelProfileId"
                        class="size-4 shrink-0 text-[var(--talos-accent,var(--primary))]"
                        aria-hidden="true"
                    />
                </button>
                    </div>
                </div>
            </section>
        </div>
        <slot name="esecutore" />
        </div>
        <footer v-if="!dentroAlFoglio" class="mt-2 flex items-center justify-between gap-2 border-t border-[var(--talos-border,var(--border))] pt-2">
            <button
                type="button"
                :aria-label="$t('chat.refreshModelCatalog')"
                :disabled="refreshingModels"
                class="inline-flex min-h-touch items-center gap-2 rounded-md px-2.5 text-xs font-medium text-[var(--talos-muted,var(--muted-foreground))] outline-none hover:bg-[var(--talos-active,var(--accent))] hover:text-[var(--talos-text,var(--foreground))] focus-visible:ring-2 focus-visible:ring-[var(--talos-ring,var(--ring))] disabled:opacity-50"
                @click="emit('refreshModels')"
            >
                <RefreshCw :class="['size-4', refreshingModels ? 'animate-spin' : '']" aria-hidden="true" />
                {{ $t('chat.refresh') }}
            </button>
            <button
                v-if="showModelLab"
                type="button"
                :aria-label="$t('chat.openModelLab')"
                class="inline-flex min-h-touch items-center gap-2 rounded-md px-2.5 text-xs font-medium text-[var(--talos-text,var(--foreground))] outline-none hover:bg-[var(--talos-active,var(--accent))] focus-visible:ring-2 focus-visible:ring-[var(--talos-ring,var(--ring))]"
                @click="emit('openModelLab')"
            >
                <Cpu class="size-4 text-[var(--talos-accent,var(--primary))]" aria-hidden="true" />
                {{ $t('navigation.modelLab') }}
            </button>
        </footer>
    </div>
</template>

<style scoped>
.talos-mobile-model-option {
    border-color: var(--talos-border, var(--border));
    background: var(--talos-panel, var(--card));
    color: var(--talos-text, var(--foreground));
}

/* SELETTORE-02 (owner 28/10): la riga in uso si vede a colpo d'occhio — fondo accento tenue e bordo d'accento; il testo resta del
   suo colore (mai accento su accento tenue: cura D3 dei modelli locali) */
.talos-mobile-model-option[data-selected="true"] {
    background: var(--talos-accent-soft, var(--accent));
    border-color: var(--talos-accent, var(--ring));
    box-shadow: inset 0 0 0 1px var(--talos-accent, var(--ring));
}
/* ⛔ Owner 28/10/2026 (foto: una riga col fondo acceso e la spunta su un'altra): sui touch `:hover` resta sull'ultima riga toccata. */
@media (hover: hover) and (pointer: fine) {
    .talos-mobile-model-option:not(:disabled, [data-selected="true"]):hover { background: var(--talos-active, var(--accent)); }
}

/* La ricerca e i fornitori restano fuori dall'unica area scorrevole del catalogo. */
.picker-schede {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
}
.talos-mobile-model-picker {
    --inchiostro: var(--talos-picker-ink, var(--talos-accent));
    --tenue: color-mix(in srgb, var(--talos-text) 70%, var(--talos-background));
}
[data-talos-model-find] {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.5625rem;
    min-height: 2.75rem;
    margin-bottom: 0.375rem;
    padding-inline-start: 0.8125rem;
    border: 1px solid transparent;
    border-radius: 0.8125rem;
    color: var(--tenue);
    background: color-mix(in srgb, var(--talos-text) 5%, var(--talos-background));
}
[data-talos-model-find]:focus-within {
    border-color: var(--inchiostro);
    box-shadow: 0 0 0 2px var(--talos-accent-soft);
}
[data-talos-model-find] input {
    flex: 1;
    min-width: 0;
    min-height: 2.625rem;
    outline: none;
    font-size: max(16px, var(--text-base));
    color: var(--talos-text);
    background: transparent;
}
[data-talos-model-find] input::-webkit-search-cancel-button { appearance: none; }
[data-talos-model-find] input::placeholder { color: var(--tenue); font-size: var(--text-sm); }
[data-talos-model-find] button {
    display: grid;
    place-items: center;
    width: 2.75rem;
    min-height: 2.625rem;
    border-radius: inherit;
}
[data-talos-model-results] {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    scroll-padding-block: 0.3125rem;
    scrollbar-width: none;
    padding: 1px 0 0.625rem;
}
[data-talos-model-results]::-webkit-scrollbar { display: none; }
.nessun-modello {
    display: grid;
    justify-items: center;
    gap: 0.375rem;
    text-align: center;
    font-size: var(--text-sm);
}
[data-talos-model-reset] {
    min-height: var(--talos-touch-target);
    color: var(--inchiostro);
    font-weight: 600;
}
.gruppo-schede {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.3125rem;
}
.talos-mobile-model-option.scheda-modello {
    min-height: 3.375rem;
    gap: 0.625rem;
    padding: 0.4375rem 0.6875rem;
    border: 1px solid color-mix(in srgb, var(--talos-text) 15%, var(--talos-background));
    background: var(--talos-card);
    border-radius: 0.9375rem;
    line-height: 1.23;
}
.scheda-modello > .flex { gap: 0.125rem; }
.scheda-modello[data-selected="true"] {
    background: color-mix(in srgb, var(--talos-accent) 9%, var(--talos-background));
    border-color: var(--talos-picker-line, var(--talos-accent));
    box-shadow: inset 0 0 0 0.45px var(--inchiostro);
}
.scheda-modello:focus-visible, [data-talos-model-find] button:focus-visible, [data-talos-model-reset]:focus-visible {
    outline: 2px solid var(--inchiostro);
    outline-offset: -3px;
}
.nome-modello, .id-modello {
    overflow-wrap: anywhere;
    hyphens: none;
    white-space: normal;
    letter-spacing: -0.023em;
}
.nome-modello {
    font-weight: 600;
    font-size: calc(0.96875rem * var(--talos-ui-scale, 1));
    line-height: 1.18;
    text-wrap: pretty;
}
.id-modello {
    font-size: calc(0.71875rem * var(--talos-ui-scale, 1));
    line-height: 1.34;
    color: var(--tenue);
}
.scheda-modello .talos-mobile-provider-icon[data-tone] {
    width: 1.8125rem;
    height: 1.8125rem;
    border-radius: 50%;
    background: white;
    border-color: rgb(0 0 0 / 7%);
    color: #353736;
}
.scheda-modello :deep(.talos-mobile-provider-icon img) {
    width: 1.1875rem;
    height: 1.1875rem;
    padding: 0;
}
[data-talos-model-check], .scheda-modello [data-testid="talos-mobile-model-option-opening"] {
    display: grid;
    flex: none;
    place-items: center;
    width: 1.1875rem;
    height: 1.1875rem;
    border-radius: 50%;
}
[data-selected="true"] > [data-talos-model-check] {
    color: var(--talos-background);
    background: var(--inchiostro);
}
@media (max-width: 350px) {
    .talos-mobile-model-option.scheda-modello { min-height: 3.25rem; padding-inline: 0.5rem; gap: 0.5rem; }
    .nome-modello { font-size: calc(0.9375rem * var(--talos-ui-scale, 1)); }
    .id-modello { font-size: var(--text-2xs); }
    .scheda-modello .talos-mobile-provider-icon[data-tone] { width: 1.5625rem; height: 1.5625rem; }
    .scheda-modello :deep(.talos-mobile-provider-icon img) { width: 1rem; height: 1rem; }
}
@media (prefers-reduced-motion: no-preference) {
    .scheda-modello {
        transition: background-color var(--talos-motion-duration-control, 170ms) ease, border-color var(--talos-motion-duration-control, 155ms) ease;
    }
    [data-selected="true"] > [data-talos-model-check] {
        animation: segna-scelta var(--talos-motion-duration-control, 175ms) cubic-bezier(.16,.76,.35,1);
    }
    @keyframes segna-scelta { from { transform: scale(0.76); opacity: 0.2; } }
}
</style>
