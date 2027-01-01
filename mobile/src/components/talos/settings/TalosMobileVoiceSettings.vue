<script setup lang="ts">
import './settingsVoice.css'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useTalosI18n } from '@/i18n'
import { Check, Download, Mic, Pencil, Play, Plus, Trash2, User, Volume2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import { Capacitor } from '@capacitor/core'
import { useSettingsStore } from '@/stores/settings'
import { useTalosMobileToasts } from '@/stores/toasts'
import { useTalosSpeechService, type TalosSpeechVoice } from '@/services/speech'
import { TALOS_LINGUA_AUTOMATICA, parseTalosDictationLanguageMode } from '@/lib/dictationPolicy'
import { talosVoceDiSerie, talosVociOfferte, type TalosVoceDispositivo } from '@/lib/voice/sceltaVoce'
import {
    talosDeletePersonalVoiceProfile,
    talosPersonalVoiceProfiles,
    talosPersonalVoiceSpeechAdapter,
    talosPersonalVoiceStatus,
    talosRenamePersonalVoiceProfile,
} from '@/services/personalVoice'
import type { TalosPersonalVoiceProfileSummary } from '@/lib/voice/personalVoiceContracts'
import type { TalosVoiceModelInstallProgress } from '@/services/voiceModelInstall'

// ⛔ Pigro come il pannello dei provider nell'intro (stesso motivo): il
// motore ONNX di ai.talos.voice non deve pesare sul grafo d'avvio di chi
// non arruola mai una voce personale.
const TalosMobilePersonalVoiceEnrollment = defineAsyncComponent(
    () => import('@/components/talos/settings/voice/TalosMobilePersonalVoiceEnrollment.vue'),
)

/**
 * Owner 2026-07-24 — Voice (text-to-speech) settings: pick the device voice
 * ("model") and rate/pitch ("tone"), with a live preview. Local-first: the
 * device synthesizer, no backend. Honestly hidden when unsupported.
 */
const settings = useSettingsStore()
const toasts = useTalosMobileToasts()
const { t, tTesto, locale } = useTalosI18n()
const service = useTalosSpeechService()
const supported = service.supported()
const voices = ref<TalosSpeechVoice[]>([])

/*
 * ⛔ Si rilegge finché non arrivano: il motore nativo risponde su un altro
 * thread e la prima lettura può essere vuota. Un solo tentativo dopo 300 ms era
 * una scommessa — e quando perdeva, il pannello mostrava «nessuna voce» su un
 * telefono che ne ha 473.
 */
onMounted(() => {
    let tentativi = 0
    const leggi = () => {
        voices.value = service.voices()
        if (voices.value.length > 0 || ++tentativi >= 10) return
        window.setTimeout(leggi, 300)
    }
    leggi()
})

/** Mostra anche le lingue che non sono quella dell'interfaccia. */
const tutteLeLingue = ref(false)

/**
 * ⛔⛔ SENZA «Automatica», il menù deve mostrare LA VOCE CHE PARLA — DAVVERO.
 *
 * Owner 2026-08-11: «togli la voce predefinita». Tolta la riga, chi non ha mai
 * scelto si ritroverebbe un menù **vuoto** — e non perché manchi una voce, ma
 * perché la preferenza salvata è `null`.
 *
 * ⛔⛔ Owner 2026-08-22 (Rilievo 3): «parte di default una voce predefinita
 * che non è nella lista voci nel impostazioni». MISURATO nel codice, non
 * dedotto: qui si mostrava `voiceItems.value[0]`, calcolato con `rete:
 * navigator.onLine !== false` (online, la neurale batte la locale — regola 2
 * di `talosVociOrdinate`). `voceFissa()` in `useTalosSpeech.ts`, che è quella
 * che DAVVERO parla quando si preme play su un messaggio, chiama la STESSA
 * `talosVoceDaUsare` ma con `rete: false` fisso — deliberato dall'8/10, per
 * non cambiare timbro a metà lettura se la rete esita. Online, con voci
 * nominate sia locali che di rete, le due chiamate potevano disaccordarsi: il
 * menù mostrava una voce di rete come «la prima», e il pulsante play ne
 * usava un'altra, spesso fuori dall'elenco offerto (`talosVociOfferte` è
 * anch'essa calcolata con `rete` online-dipendente).
 *
 * ⇒ Un solo ripiego, calcolato con la STESSA preferenza di `voceFissa()`
 * (`voceDiRipiego` sotto): il menù ora mostra esattamente la voce che il
 * motore userebbe da solo, non una voce di rete che il pulsante play non
 * sceglierebbe mai.
 */
/**
 * ⛔⛔⛔ 22/8, owner: «non c'è modo di selezionare la voce appena registrata
 * nel selettore delle altre voci predefinite». MISURATO nel codice, non
 * dedotto: `engine`/`personal_profile_id` esistono già nello schema delle
 * preferenze (`stores/settings.ts`, additiva dalla Fase 4) e la CATENA
 * fino al motore nativo esiste già intera (`talosSpeakForReading` in
 * `useTalosSpeech.ts` la usa per leggere le risposte) — ma NESSUN punto
 * dell'interfaccia le scriveva mai. Una voce personale poteva essere
 * registrata, salvata, rinominata, eliminata: MAI scelta come quella che
 * legge davvero.
 *
 * Un solo selettore, non due: il valore sintetico `personal:<id>` distingue
 * un profilo personale da una voce del dispositivo nello STESSO menù —
 * scegliendolo scrive `engine:'personal'`, scegliere una voce del
 * dispositivo torna a `engine:'system'`. `personal_profile_id` non si
 * cancella mai tornando al sistema: è la stessa disciplina di
 * "il fallback non riscrive la scelta" già in `personalVoiceRouter.ts`.
 */
// ⛔⛔ MOSSO qui apposta, PRIMA di `selectedVoice`/`voiceItems`: entrambi lo
// leggono, e `watch(selectedVoice, ...)` più sotto valuta `selectedVoice`
// SUBITO durante `setup()` per fissare il valore di partenza (comportamento
// di Vue, non solo di questo file) - dichiararlo dopo produceva un vero
// `ReferenceError: Cannot access 'personalProfiles' before initialization`,
// misurato lanciando i test, non ipotizzato.
const personalProfiles = ref<TalosPersonalVoiceProfileSummary[]>([])
const PERSONAL_VOICE_PREFIX = 'personal:'
const selectedVoice = computed({
    get: () => {
        const profileId = settings.state.voice.personal_profile_id
        if (settings.state.voice.engine === 'personal' && profileId) {
            // ⛔ Onesto come il router (`personalVoiceRouter.ts`): un profilo
            // scelto che è sparito o è diventato incompatibile (build del
            // motore cambiata) non deve restare "selezionato" su un valore
            // che il menù non offre più — si scivola sulla stessa voce di
            // ripiego di sistema, non su un vuoto.
            const ancoraValido = personalProfiles.value.some((p) => p.id === profileId && p.compatible)
            if (ancoraValido) return `${PERSONAL_VOICE_PREFIX}${profileId}`
        }
        return voceInUso.value ?? voceDiRipiego.value ?? ''
    },
    set: (value: string) => {
        if (value.startsWith(PERSONAL_VOICE_PREFIX)) {
            void settings.setVoicePreferences({
                engine: 'personal',
                personal_profile_id: value.slice(PERSONAL_VOICE_PREFIX.length),
            })
        } else {
            void settings.setVoicePreferences({ engine: 'system', voice_uri: value || null })
        }
    },
})
const dictationLanguage = computed({
    get: () => settings.state.voice.dictation_language,
    set: (value: string) => {
        void settings.setVoicePreferences({
            dictation_language: parseTalosDictationLanguageMode(value),
        })
    },
})
/**
 * ⛔⛔ L'ELENCO NON LO SCRIVIAMO PIÙ NOI.
 *
 * Owner 2026-08-10: parlava italiano con la dettatura su inglese, e non è mai
 * stato sentito. Prima qui c'erano TRE righe fisse — «segui il dispositivo»,
 * «inglese», «italiano» — su un telefono che sa ascoltarne decine.
 *
 * Adesso la prima voce è **Automatica** ed è il default: sotto, il nativo
 * accende il rilevamento e il cambio lingua a metà frase. Le altre le dichiara
 * il dispositivo (`ACTION_GET_LANGUAGE_DETAILS`), col loro nome scritto nella
 * lingua stessa — `Intl.DisplayNames`, non una tabella nostra da tenere
 * aggiornata a mano.
 */
const languagesLoaded = ref(false)
const lingueDelDispositivo = ref<string[]>([])
void import('@/services/dictationCasa')
    .then(({ talosLingueDichiarate }) => talosLingueDichiarate())
    .then((esito) => { lingueDelDispositivo.value = esito.languages })
    .catch(() => { lingueDelDispositivo.value = [] })
    .finally(() => { languagesLoaded.value = true })

const nomeDellaLingua = (tag: string): string => {
    try {
        const nomi = new Intl.DisplayNames([tag], { type: 'language' })
        const nome = nomi.of(tag) ?? tag
        return nome.charAt(0).toLocaleUpperCase(tag) + nome.slice(1)
    } catch {
        // Un tag che l'ambiente non sa nominare resta se stesso: meglio
        // `sw-KE` di una riga vuota che non si può scegliere.
        return tag
    }
}

/**
 * ⛔ MISURATO sul Pad il 2026-08-10: `ACTION_GET_LANGUAGE_DETAILS` torna un
 * elenco VUOTO — la broadcast ordinata non riceve risposta e scatta la rete da
 * 1,5 s. Senza un ripiego il menù avrebbe una voce sola, «Automatica», e chi
 * volesse inchiodare una lingua non potrebbe. Le lingue di sistema sono un
 * fatto vero e disponibile: si usano quelle.
 */
const lingueOfferte = computed(() => [...new Set((
    lingueDelDispositivo.value.length
        ? lingueDelDispositivo.value
        : typeof navigator === 'undefined' ? [] : (navigator.languages ?? [])
).map(conRegione).filter((tag) => parseTalosDictationLanguageMode(tag) === tag))])

/**
 * A device can say plain `it`, but a saved `it` is the OLD menu and reads back as automatic (see `dictationPolicy`):
 * offered as it is, the choice would be lost in silence. So the menu offers it with its most likely region.
 */
function conRegione(tag: string): string {
    try {
        const locale = new Intl.Locale(tag)
        const region = locale.region ? undefined : locale.maximize().region
        return region ? `${tag}-${region}` : tag
    } catch {
        return tag
    }
}

const unlistedLanguage = computed(() => dictationLanguage.value !== TALOS_LINGUA_AUTOMATICA
    && !lingueOfferte.value.includes(dictationLanguage.value))
const dictationLanguageItems = computed(() => [
    { value: TALOS_LINGUA_AUTOMATICA, label: t('voice.dictationAuto') },
    ...lingueOfferte.value.map((tag) => ({ value: tag, label: nomeDellaLingua(tag) })),
    // ⛔ Una scelta salvata che il dispositivo non dichiara più (pacchetto
    // disinstallato) resterebbe invisibile nel menù, e il selettore mostrerebbe
    // il vuoto al posto di ciò che è davvero impostato.
    ...(unlistedLanguage.value
        ? [{ value: dictationLanguage.value, label: nomeDellaLingua(dictationLanguage.value) }]
        : []),
])
/**
 * ⛔⛔ LE VOCI DELLA TUA LINGUA, IN ORDINE — non 473 lingue mescolate.
 *
 * MISURATO sul Pad il 2026-08-10, appena il selettore ha smesso di essere
 * vuoto: offriva **474 righe**, e le prime erano `sfb (es-US)`,
 * `ur-PK-language`, `htm · rete (ja-JP)`. Un elenco così non è una scelta: è
 * un archivio. Chi cerca «una voce meno robotica» si arrende alla terza riga.
 *
 * ⇒ Prima quelle della lingua in cui TALOS sta parlando, ordinate dalla
 * migliore (`talosVociOrdinate`: mai la generica in testa, la neurale prima di
 * quella sul telefono). Le altre lingue restano raggiungibili con un
 * interruttore, perché chi è bilingue esiste — ma non le paga chi non lo è.
 */
const linguaInterfaccia = computed(() => document.documentElement.lang || navigator.language || 'it')
/**
 * Le voci del dispositivo nel formato che `sceltaVoce.ts` capisce — estratto
 * a parte perché sia `voiceItems` (l'elenco selezionabile, rete-consapevole)
 * sia `voceDiRipiego` (il default quando nessuno ha scelto, rete:false come
 * `voceFissa()`) devono partire dagli STESSI dati grezzi.
 */
const dispositivo = computed<TalosVoceDispositivo[]>(() => voices.value.map((v) => ({
    name: v.voiceURI,
    locale: v.lang,
    // Il servizio non porta questi campi: l'ordinamento userà i criteri che
    // restano — nominata contro generica, e la rete — che sono quelli che
    // distinguono davvero (sul Pad la qualità è 400 per tutte).
    quality: 400,
    latency: 200,
    network: / · rete$/.test(v.name),
    notInstalled: false,
})))
/**
 * ⛔⛔ LA VOCE CHE PARLA DAVVERO QUANDO NESSUNO HA SCELTO — Rilievo 3,
 * 2026-08-22. Stessa `preferenza` di `voceFissa()` in `useTalosSpeech.ts`
 * (`rete: false`, `scelta: null`): un solo posto decide «qual è la prima»,
 * non due calcoli che possono disaccordarsi. Vedi il commento su
 * `selectedVoice` per la storia del difetto.
 */
const voceDiRipiego = computed(() => (
    // ⛔ VOCE-SERIE (owner 13/10/2026): la voce di serie è la PRIMA delle offerte, la stessa regola di `voceFissa()`.
    // Prima si calcolava rifiutando la rete: cadeva sulla voce robotica sul telefono, fuori dalle due offerte.
    talosVoceDiSerie(dispositivo.value, {
        lingua: linguaInterfaccia.value,
        rete: navigator.onLine !== false,
        scelta: null,
    })?.name
))
/** La scelta salvata, se vale ancora (`talosVoceDiSerie`): una voce della stessa lingua che non è più offerta non vale. */
const voceInUso = computed(() => (
    talosVoceDiSerie(dispositivo.value, {
        lingua: linguaInterfaccia.value,
        rete: navigator.onLine !== false,
        scelta: settings.state.voice.voice_uri ?? null,
    })?.name
))
const voiceItems = computed(() => {
    /*
     * ⛔ DUE VOCI, e la regola sta in `talosVociOfferte` — qui si applica, non
     * si decide.
     *
     * Owner 2026-08-10: «vorrei solo le prime tre, le altre sono troppo
     * robotiche». Owner 2026-08-11: «togli la voce predefinita e mantieni solo
     * la prima e l'ultima voce (rete)». Delle tre in testa cade la mediana.
     *
     * ⛔ Il limite NON si applica a «tutte le lingue»: chi accende quello ha
     * chiesto esplicitamente l'archivio, e nascondergliene i due terzi sarebbe
     * rispondere a una domanda diversa da quella che ha fatto.
     */
    const miaLingua = talosVociOfferte(dispositivo.value, {
        lingua: linguaInterfaccia.value,
        rete: navigator.onLine !== false,
    })
    const restanti = tutteLeLingue.value
        ? dispositivo.value.filter((v) => !miaLingua.some((m) => m.name === v.name))
        : []
    const etichetta = (v: TalosVoceDispositivo) => {
        const originale = voices.value.find((o) => o.voiceURI === v.name)
        return `${originale?.name ?? v.name} (${v.locale})`
    }
    const elenco = [...miaLingua, ...restanti]
    /*
     * ⛔⛔ "Select an option" con una voce di ripiego valida - trovato il
     * 22/8, ispezionando lo schermo reale, non il codice a memoria.
     *
     * `voceDiRipiego` (sotto) è calcolata con `rete: false` FISSO — sempre
     * una voce LOCALE, deliberato dall'8/10 per non cambiare timbro a metà
     * lettura. Ma questo elenco usa `rete: navigator.onLine !== false` — con
     * rete online, `talosVociOrdinate` mette le voci NEURALI in testa
     * (regola 2), e `talosVociOfferte` tiene solo le prime/ultime di quella
     * classifica — quasi sempre TUTTE di rete quando la rete è accesa. La
     * voce locale scelta come ripiego finiva quindi FUORI da un elenco
     * fatto solo di voci di rete: `TalosThemedSelect` mostra onestamente il
     * placeholder quando il valore selezionato non è fra le sue `items`
     * (comportamento suo corretto, confermato contro Radix upstream) — il
     * difetto era qui, non lì. Stesso pattern già in uso sotto per
     * `dictationLanguageItems`, non un'invenzione nuova.
     *
     * ⛔ VOCE-SERIE (owner 13/10/2026: «appare una terza voce, tipo legacy,
     * troppo robotica… togliamola definitivamente»). Quella terza voce era
     * proprio la locale di ripiego aggiunta qui. Ora la voce in uso è sempre
     * una delle offerte (`talosVoceDiSerie`), quindi qui in fondo resta solo
     * una voce di un'ALTRA lingua scelta apposta da «tutte le lingue», che deve
     * restare visibile anche a interruttore spento.
     */
    const mancante = selectedVoice.value
        && !selectedVoice.value.startsWith(PERSONAL_VOICE_PREFIX)
        && !elenco.some((v) => v.name === selectedVoice.value)
        ? dispositivo.value.find((v) => v.name === selectedVoice.value)
        : undefined
    const vociDispositivo = [...elenco, ...(mancante ? [mancante] : [])].map((v) => ({ value: v.name, label: etichetta(v) }))

    /*
     * ⛔⛔ LE VOCI PERSONALI NEL MENÙ — non filtrate per lingua come quelle
     * del dispositivo: sono l'identità di UNA persona, non un catalogo. Chi
     * cambia la lingua dell'interfaccia non deve vedersi sparire la propria
     * voce dal selettore. Solo `compatible`: un profilo che il motore non
     * userebbe più (build cambiata) non va offerto come scelta — lo stesso
     * criterio che decide `ready` nel router (`personalVoiceRouter.ts`).
     * In testa, non in coda: è la voce che questa persona ha registrato
     * apposta, non "un'altra opzione fra 473".
     */
    const vociPersonali = personalProfiles.value
        .filter((p) => p.compatible)
        .map((p) => ({ value: `${PERSONAL_VOICE_PREFIX}${p.id}`, label: `${p.name} (${p.language})` }))

    return [...vociPersonali, ...vociDispositivo]
})
/**
 * ⭐⭐ SI SENTE SUBITO — owner 2026-08-10: «quando cambio un parametro della
 * voce, la voce si deve aggiornare automaticamente, in tempo reale».
 *
 * ⛔ E prima non poteva succedere per una ragione più grave della mancanza di
 * questa funzione: velocità e tonalità **non arrivavano al motore**. `speak`
 * riceveva solo `{ text }`, e nel plugin non comparivano né `setSpeechRate` né
 * `setPitch` — i due cursori erano inerti su Android. Prima si è aperta la
 * strada, poi si è messo l'ascolto.
 *
 * ⛔ Con un RITARDO, e non è pigrizia: un cursore trascinato emette una
 * cinquantina di eventi, e rifar partire la voce a ognuno significa cinquanta
 * frasi tagliate a metà. Si aspetta che la mano si fermi.
 */
const ATTESA_ANTEPRIMA_MS = 420
let attesa: number | null = null
function anteprimaFraPoco(): void {
    if (attesa !== null) window.clearTimeout(attesa)
    attesa = window.setTimeout(() => { attesa = null; preview() }, ATTESA_ANTEPRIMA_MS)
}
onBeforeUnmount(() => { if (attesa !== null) window.clearTimeout(attesa) })

const voiceNumber = computed(() => new Intl.NumberFormat(locale.value, {
    minimumFractionDigits: 1, maximumFractionDigits: 1,
}))
const rateLabel = computed(() => voiceNumber.value.format(settings.state.voice.rate) + '×')
const pitchLabel = computed(() => voiceNumber.value.format(settings.state.voice.pitch))

function setRate(event: Event): void {
    void settings.setVoicePreferences({ rate: Number((event.target as HTMLInputElement).value) })
    anteprimaFraPoco()
}
function setPitch(event: Event): void {
    void settings.setVoicePreferences({ pitch: Number((event.target as HTMLInputElement).value) })
    anteprimaFraPoco()
}
/**
 * ⛔⛔ 22/8, owner: «non c'è modo di avere un'anteprima» per la voce appena
 * codificata. Il pulsante «Anteprima voce» esisteva già, ma parlava SOLO
 * col motore di sistema (`service.speak`) — una voce personale selezionata
 * nel menù sopra non veniva mai letta qui. Stessa frase di
 * `voice.previewPhrase` usata anche dal pulsante di anteprima per-profilo
 * sotto e dall'anteprima dentro il wizard: una sola verità, non tre.
 */
const previewFailed = ref(false)
let previewSequence = 0

async function preview(): Promise<void> {
    const attempt = ++previewSequence
    previewFailed.value = false
    const scelta = selectedVoice.value
    if (scelta.startsWith(PERSONAL_VOICE_PREFIX)) {
        const profileId = scelta.slice(PERSONAL_VOICE_PREFIX.length)
        await talosPersonalVoiceSpeechAdapter(profileId, locale.value).speak(t('voice.previewPhrase'), {
            // Owner 12/09: stessa slider «Velocita'» delle voci sintetiche.
            rate: settings.state.voice.rate,
            pitch: settings.state.voice.personal_pitch,
            onerror: () => { toasts.push({ message: t('personalVoice.previewFailed') }) },
        })
        return
    }
    // ⛔ Rilievo 3, 2026-08-22: qui c'era `?? undefined` — un TERZO calcolo del
    // «default», che lasciava decidere al motore nativo la sua predefinita
    // (che può essere la generica, o una voce diversa sia dal menù sia da
    // quella che leggerebbe un messaggio). Stesso ripiego di `selectedVoice`.
    void service.speak(t('voice.previewPhrase'), {
        voiceURI: voceInUso.value ?? voceDiRipiego.value,
        rate: settings.state.voice.rate,
        pitch: settings.state.voice.pitch,
        onerror: () => { if (attempt === previewSequence) previewFailed.value = true },
    })
}

/*
 * Anche cambiando VOCE si sente subito: è la scelta che più di tutte si fa a
 * orecchio, e chiedere «scegli, poi tocca Anteprima» è un passo che nessuno fa
 * — si sceglie a caso e si tiene la prima.
 */
watch(selectedVoice, () => { anteprimaFraPoco() })

// --- Voce personale (Fase 4, blueprint §11.1) ---------------------------

const personalProfilesLoaded = ref(false)
const unavailableProfile = computed(() => personalProfilesLoaded.value && settings.state.voice.engine === 'personal'
    && !selectedVoice.value.startsWith(PERSONAL_VOICE_PREFIX))
const showEnrollment = ref(false)
const renamingProfileId = ref<string | null>(null)
const renameDraft = ref('')
const confirmingDeleteId = ref<string | null>(null)
/**
 * ⛔ Honestly hidden when unsupported - the same rule `supported` already
 * applies to the read-aloud section below, for the same reason: a device
 * without the arm64-v8a model files (`TalosVoiceModelManager.isPresent`)
 * must never offer "Create your voice" only to have every real call inside
 * the wizard fail one screen later.
 *
 * ⛔⛔ Trovato 23/8, testando sul Pad un pacchetto affiancato appena
 * installato: `supported` e `installed` sono DUE fatti diversi (il tipo
 * `TalosPocketModelEvidence` li tiene separati apposta) - un dispositivo
 * arm64 (`supported: true`) senza il modello Pocket scaricato ancora
 * (`installed: false`) leggeva SOLO `supported` qui, quindi "Crea la tua
 * voce" appariva comunque. La persona registrava le 12 frasi, superava la
 * verifica, e solo all'ULTIMO passo il nativo scopriva che il modello non
 * c'era - un messaggio Kotlin grezzo (`Missing(path=bos_before_voice.npy)`)
 * al posto del bottone "Installa" che avrebbe dovuto vedere per primo.
 * `personalVoiceModelInstalled` tiene il secondo fatto separato, e sotto la
 * sezione si sceglie in base a ENTRAMBI.
 */
const personalVoiceSupported = ref(false)
const personalVoiceModelInstalled = ref(false)

/**
 * ⭐⭐⭐ FASE 5, BLOCCO 3c — il bottone che scarica il motore, invece di
 * `adb push` a mano.
 *
 * ⛔ `import()` pigro apposta: `services/voiceModelInstall.ts` porta con sé
 * l'intero `stores/modelTransfers.ts` (poller, notifiche, toast) — un
 * grafo più pesante del semplice wrapper di `personalVoice.ts` già
 * importato sopra, e chi non tocca mai «Installa» non deve pagarne un
 * byte nel grafo di questo pannello.
 */
/** N12 — «Riconoscimento vocale sul dispositivo»: si carica a richiesta, e si mostra solo dove il motore locale c'è. */
const TalosMobileRiconoscimentoVocale = defineAsyncComponent(
    () => import('@/components/talos/settings/TalosMobileRiconoscimentoVocale.vue'),
)
/** 029 (owner 18/12/2026) — «Live text»: OFF by default, loaded on demand, shown where the local engine is. */
const TalosMobileTestoDalVivo = defineAsyncComponent(
    () => import('@/components/talos/settings/TalosMobileTestoDalVivo.vue'),
)
const riconoscimentoLocale = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('TalosAsrLocale')
const installProgress = ref<TalosVoiceModelInstallProgress | null>(null)
const installing = computed(() => {
    const phase = installProgress.value?.phase
    return phase !== undefined && phase !== 'done' && phase !== 'failed'
})
const installPercent = computed(() => {
    const progress = installProgress.value
    if (!progress || progress.phase !== 'downloading' || progress.totalBytes === 0) return 0
    return Math.round((progress.haveBytes / progress.totalBytes) * 100)
})

async function beginModelInstall(): Promise<void> {
    if (installing.value) return
    installProgress.value = { phase: 'starting' }
    try {
        const { talosInstallPersonalVoiceModel } = await import('@/services/voiceModelInstall')
        const result = await talosInstallPersonalVoiceModel((progress) => { installProgress.value = progress })
        if (result.ok) {
            personalVoiceModelInstalled.value = true
            installProgress.value = null
        } else {
            // ⛔ Non ci si fida che l'ultimo avviso di `onProgress` avesse già
            // scritto `{phase:'failed'}` prima che la promessa si risolvesse:
            // è vero per l'orchestratore reale, ma legarsi a un invariante
            // implicito di un altro modulo — invece di garantirlo qui — è
            // fragile, ed è esattamente il tipo di accoppiamento che un test
            // con un mock più semplice del vero avrebbe smascherato tardi,
            // sul dispositivo, invece che ora.
            installProgress.value = { phase: 'failed', reason: result.reason }
        }
    } catch (error) {
        // ⛔ Copre anche la piattaforma senza il plugin nativo (web): un
        // fallimento onesto, non un rifiuto di promessa che nessuno cattura.
        installProgress.value = { phase: 'failed', reason: error instanceof Error ? error.message : 'unavailable' }
    }
}

async function refreshPersonalProfiles(): Promise<void> {
    personalProfiles.value = await talosPersonalVoiceProfiles()
    personalProfilesLoaded.value = true
}
onMounted(() => {
    void talosPersonalVoiceStatus().then((status) => {
        personalVoiceSupported.value = status.supported
        personalVoiceModelInstalled.value = status.installed
    })
    void refreshPersonalProfiles()
})

/**
 * ⛔⛔ 22/8, owner: anteprima per-profilo, indipendente dalla selezione nel
 * menù sopra — ascoltare come suona una voce non deve costringere a
 * renderla quella attiva prima ancora di averla sentita. Riusa
 * `talosPersonalVoiceSpeechAdapter` (già esistente per `talosSpeakForReading`
 * in `useTalosSpeech.ts`): stesso canale di completamento nativo
 * (`talosNeuralVoiceDone`/`Error`), non un secondo giro di prenotazione
 * scritto a mano qui.
 */
const previewingProfileId = ref<string | null>(null)
async function previewPersonalProfile(profile: TalosPersonalVoiceProfileSummary): Promise<void> {
    if (previewingProfileId.value) return
    previewingProfileId.value = profile.id
    const fine = (): void => { if (previewingProfileId.value === profile.id) previewingProfileId.value = null }
    await talosPersonalVoiceSpeechAdapter(profile.id, locale.value).speak(t('voice.previewPhrase'), {
        rate: settings.state.voice.rate,
        pitch: settings.state.voice.personal_pitch,
        onend: fine,
        onerror: () => { fine(); toasts.push({ message: t('personalVoice.previewFailed') }) },
    })
}

function beginRename(profile: TalosPersonalVoiceProfileSummary): void {
    renamingProfileId.value = profile.id
    renameDraft.value = profile.name
}
async function confirmRename(): Promise<void> {
    const profileId = renamingProfileId.value
    const name = renameDraft.value.trim()
    if (!profileId || !name) { renamingProfileId.value = null; return }
    await talosRenamePersonalVoiceProfile(profileId, name)
    renamingProfileId.value = null
    await refreshPersonalProfiles()
}
async function confirmDelete(profileId: string): Promise<void> {
    await talosDeletePersonalVoiceProfile(profileId)
    confirmingDeleteId.value = null
    await refreshPersonalProfiles()
}
function onEnrollmentCommitted(): void {
    void refreshPersonalProfiles()
}
</script>

<template>
    <div data-testid="talos-voice-settings" class="voice-settings">
        <section data-testid="talos-dictation-language" class="voice-box">
            <header><Mic aria-hidden="true" /><h2>{{ t('voice.dictationTitle') }}</h2></header>
            <p>{{ t('voice.dictationHint') }}</p>
            <TalosThemedSelect
                v-model="dictationLanguage"
                :items="dictationLanguageItems"
                :aria-label="t('voice.dictationTitle')"
                content-class="voice-picker"
            />
            <p v-if="languagesLoaded && unlistedLanguage" data-testid="talos-dictation-unlisted" class="voice-status" role="status">
                {{ t('voice.savedLanguage') }}
            </p>
        </section>

        <section class="voice-box">
            <header>
                <Volume2 aria-hidden="true" />
                <h2>{{ t('voice.readAloudTitle') }}</h2>
                <span v-if="supported" class="voice-wave" aria-hidden="true">
                    <i v-for="(height, i) in [8, 14, 9, 23, 17, 29, 12, 22, 32, 14, 9, 17, 8]" :key="i" :style="{ height: height + 'px' }" />
                </span>
            </header>
            <div v-if="supported" data-testid="talos-tts-controls" class="voice-stack">
                <p>{{ t('voice.readHint') }}</p>
                <span class="voice-label">{{ t('voice.readAloudVoice') }}</span>
                <TalosThemedSelect
                    v-model="selectedVoice"
                    :items="voiceItems"
                    :aria-label="t('voice.readAloudVoice')"
                    content-class="voice-picker"
                />
                <p v-if="unavailableProfile" data-testid="talos-voice-fallback" class="voice-status" role="status">
                    {{ t(selectedVoice ? 'voice.systemFallback' : 'voice.profileUnavailable') }}
                </p>
                <label data-testid="talos-voice-all-languages" class="voice-toggle">
                    <span>{{ t('voice.allLanguages') }}</span>
                    <TalosThemedSwitch v-model="tutteLeLingue" test-id="talos-voice-all-switch" :aria-label="t('voice.allLanguages')" />
                </label>

                <div class="voice-sliders">
                    <label>
                        <span>{{ t('voice.rate') }}<b>{{ rateLabel }}</b></span>
                        <input type="range" min="0.5" max="2" step="0.1" :value="settings.state.voice.rate"
                            :aria-label="t('voice.rateAria')" :aria-valuetext="rateLabel" @input="setRate">
                    </label>
                    <label>
                        <span>{{ t('voice.pitch') }}<b>{{ pitchLabel }}</b></span>
                        <input type="range" min="0" max="2" step="0.1" :value="settings.state.voice.pitch"
                            :aria-label="t('voice.pitchAria')" :aria-valuetext="pitchLabel" @input="setPitch">
                    </label>
                </div>

                <Button type="button" variant="outline" data-testid="talos-voice-preview" class="talos-pressable voice-action" @click="preview">
                    <Play aria-hidden="true" /> {{ t('voice.preview') }}
                </Button>
                <p v-if="previewFailed" role="alert">{{ t('personalVoice.previewFailed') }}</p>
            </div>
            <p v-else data-testid="talos-voice-unavailable">{{ t('voice.unavailable') }}</p>
        </section>

        <!-- Keep the Android-only models behind the existing native plugin check. -->
        <TalosMobileRiconoscimentoVocale v-if="riconoscimentoLocale" />
        <TalosMobileTestoDalVivo v-if="riconoscimentoLocale" />

        <section v-if="personalVoiceSupported" class="voice-box"
            :data-testid="personalVoiceModelInstalled ? 'talos-personal-voice' : 'talos-personal-voice-install'">
            <header><User aria-hidden="true" /><h2>{{ t('personalVoice.title') }}</h2></header>
            <template v-if="personalVoiceModelInstalled">
                <p>{{ t('personalVoice.body') }}</p>
                <article v-for="profile in personalProfiles" :key="profile.id"
                    data-testid="talos-personal-voice-profile" class="voice-profile">
                    <div v-if="renamingProfileId === profile.id" class="voice-stack">
                        <label class="voice-name">
                            <span>{{ t('personalVoice.nameLabel') }}</span>
                            <input v-model="renameDraft" type="text" maxlength="60" @keydown.enter.prevent="confirmRename">
                        </label>
                        <div class="voice-pair">
                            <Button type="button" class="talos-pressable" @click="confirmRename">{{ t('common.continue') }}</Button>
                            <Button type="button" variant="outline" data-testid="talos-personal-voice-rename-cancel"
                                class="talos-pressable" @click="renamingProfileId = null">{{ t('personalVoice.cancel') }}</Button>
                        </div>
                    </div>
                    <template v-else>
                        <header>
                            <h3>{{ profile.name }}</h3>
                            <span v-if="!profile.compatible" class="voice-incompatible">{{ t('personalVoice.incompatible') }}</span>
                            <span v-else-if="selectedVoice === PERSONAL_VOICE_PREFIX + profile.id"
                                data-testid="talos-personal-voice-in-use" class="voice-status">
                                <Check aria-hidden="true" />{{ t('personalVoice.inUse') }}
                            </span>
                            <span v-else class="voice-status">{{ t('voice.available') }}</span>
                        </header>
                        <p v-if="!profile.compatible" class="voice-incompatible">{{ t('personalVoice.incompatibleBody') }}</p>
                        <div class="voice-tools">
                            <Button v-if="profile.compatible" type="button" variant="ghost"
                                data-testid="talos-personal-voice-preview" :disabled="previewingProfileId === profile.id"
                                :aria-label="t(previewingProfileId === profile.id ? 'personalVoice.previewing' : 'personalVoice.preview') + ' · ' + profile.name"
                                class="talos-pressable" @click="previewPersonalProfile(profile)">
                                <Play aria-hidden="true" />{{ previewingProfileId === profile.id ? t('personalVoice.previewing') : t('personalVoice.preview') }}
                            </Button>
                            <Button type="button" variant="ghost" data-testid="talos-personal-voice-rename"
                                :aria-label="t('personalVoice.rename') + ' · ' + profile.name"
                                class="talos-pressable" @click="beginRename(profile)">
                                <Pencil aria-hidden="true" />{{ t('personalVoice.rename') }}
                            </Button>
                            <Button type="button" variant="ghost" data-testid="talos-personal-voice-delete"
                                :aria-label="t('personalVoice.delete') + ' · ' + profile.name"
                                class="talos-pressable voice-remove" @click="confirmingDeleteId = profile.id">
                                <Trash2 aria-hidden="true" />{{ t('personalVoice.delete') }}
                            </Button>
                        </div>
                        <div v-if="confirmingDeleteId === profile.id" class="voice-confirm" data-testid="talos-personal-voice-confirm">
                            <strong>{{ tTesto('personalVoice.deleteConfirmTitle', { name: profile.name }) }}</strong>
                            <p>{{ t('personalVoice.deleteConfirmBody') }}</p>
                            <div class="voice-pair">
                                <Button type="button" variant="outline" class="talos-pressable" @click="confirmingDeleteId = null">
                                    {{ t('personalVoice.cancel') }}
                                </Button>
                                <Button type="button" variant="destructive" data-testid="talos-personal-voice-delete-confirm"
                                    class="talos-pressable" @click="confirmDelete(profile.id)">
                                    {{ t('personalVoice.deleteForever') }}
                                </Button>
                            </div>
                        </div>
                    </template>
                </article>
                <Button v-if="personalProfilesLoaded" type="button" variant="outline"
                    :data-testid="personalProfiles.length ? 'talos-personal-voice-add-another' : 'talos-personal-voice-create'"
                    class="talos-pressable voice-action" @click="showEnrollment = true">
                    <Plus aria-hidden="true" />{{ t(personalProfiles.length ? 'personalVoice.addAnother' : 'personalVoice.create') }}
                </Button>
            </template>
            <template v-else>
                <p>{{ t('personalVoice.installBody') }}</p>
                <Button type="button" data-testid="talos-personal-voice-install-start"
                    class="talos-pressable voice-action" :disabled="installing" @click="beginModelInstall">
                    <Download aria-hidden="true" />{{ installing ? t('personalVoice.installing') : t('personalVoice.install') }}
                </Button>
                <p v-if="installProgress?.phase === 'downloading'" data-testid="talos-personal-voice-install-progress" role="status">
                    {{ t('personalVoice.installProgress', { percent: installPercent }) }}
                </p>
                <p v-else-if="installProgress?.phase === 'activating'" role="status">{{ t('personalVoice.installActivating') }}</p>
                <p v-else-if="installProgress?.phase === 'failed'" data-testid="talos-personal-voice-install-error" role="alert">
                    {{ t('personalVoice.installFailed') }}
                </p>
                <progress v-if="installing" max="100" :aria-label="t('personalVoice.installing')"
                    :value="installProgress?.phase === 'downloading' && installProgress.totalBytes > 0 ? installPercent : undefined" />
            </template>
        </section>
        <TalosMobilePersonalVoiceEnrollment v-if="showEnrollment" :existing-profile-count="personalProfiles.length"
            @close="showEnrollment = false" @committed="onEnrollmentCommitted" />
    </div>
</template>
