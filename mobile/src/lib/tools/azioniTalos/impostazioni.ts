import type { TalosImpostazione, TalosImpostazioneId } from '@/lib/tools/azioniTalos/azioni'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import { clampMobileEffortFor, mobileEffortLadderFor, type TalosMobileEffortLevel } from '@/lib/mobileEffort'
import { nomeAgenteEsternoR4 } from '@/lib/harness/r4/agentiEsterniR4'
import { PREFERENZE_STOP_R4 } from '@/lib/harness/r4/fermaTuttoR4'
import { FORNITORI_DEL_CODICE_R4, modelloR4DelProfilo } from '@/lib/harness/r4/modelloR4'
import { talosT, useTalosLocalization } from '@/i18n'
import { TALOS_COMPOSER_PLUS_SURFACES, TALOS_COMPOSER_SHAPES } from '@/lib/composerStyle'
import { talosMobileModelRefusal, talosMobileProviderLabel } from '@/lib/mobileProviders'
import {
    TALOS_CHAT_BUBBLE_SCALE_OPTIONS,
    TALOS_CHAT_MESSAGE_STYLE_OPTIONS,
    TALOS_MOBILE_WINDOW_PRESENTATION_OPTIONS,
} from '@/lib/talosChatLayout'
import { TALOS_LINGUA_AUTOMATICA, parseTalosDictationLanguageMode } from '@/lib/dictationPolicy'
import { TALOS_TABLET_CHAT_SIDEBAR_MIN, TALOS_TABLET_SIDEBAR_MAX, TALOS_TABLET_SIDEBAR_MIN } from '@/lib/tabletLayout'
import { fraseDellaScheda } from '@/lib/tools/azioniTalos/scheda'
import { talosAggiornamenti, talosImpostaAggiornamenti, talosImpostaModoAggiornamenti, talosModoAggiornamenti, talosRileggiAggiornamenti } from '@/services/appUpdates'
import { useTalosSpeechService } from '@/services/speech'
import { TALOS_FONT_SCALES } from '@/lib/talosFontScale'
import { TALOS_THEME_IDS } from '@/lib/talosThemes'
import { TALOS_TONE_PRESETS } from '@/lib/tone'
import { TALOS_MOTION_QUALITY_LEVELS, TALOS_MOTION_RENDERER_MODES } from '@/motion-v6/contracts'
import { useSettingsStore, type SettingsStore } from '@/stores/settings'
import { useThemeStore } from '@/stores/theme'

/** Ciò che serve della chat: il modello e il ragionamento vivono nel suo controllore, non nelle impostazioni. */
export interface TalosSceltaDelModello {
    profili(): readonly TalosMobileModelProfileView[]
    modello(): string | null
    ragionamento(): TalosMobileEffortLevel
    scalini(): readonly TalosMobileEffortLevel[]
    esteso(): boolean
    estesoDisponibile(): boolean
    scegliModello(id: string): Promise<void>
    scegliRagionamento(livello: TalosMobileEffortLevel): Promise<void>
    scegliEsteso(acceso: boolean): Promise<void>
}

const ACCESO = ['on', 'off'] as const
const COME_LA_CHAT = 'same-as-chat'
const VOCE_DI_SERIE = 'default'

/** Una chiamata prepara i valori più volte (controllo, scheda, esecuzione): la risposta del dispositivo vale un minuto. */
function perUnMinuto<T>(chiedi: () => Promise<T>): () => Promise<T> {
    let ultima: { readonly quando: number, readonly esito: Promise<T> } | null = null
    return () => {
        if (!ultima || Math.abs(Date.now() - ultima.quando) > 60_000) ultima = { quando: Date.now(), esito: chiedi() }
        return ultima.esito
    }
}

const lingueDelDispositivo = perUnMinuto(async (): Promise<readonly string[]> => {
    try {
        return (await (await import('@/services/dictationCasa')).talosLingueDichiarate()).languages
    } catch {
        return []
    }
})

/** Il motore nativo risponde dopo la prima lettura: si rilegge come fa il menu, al massimo dieci volte in tre secondi. */
const vociDelDispositivo = perUnMinuto(async () => {
    const parla = useTalosSpeechService()
    for (let letture = 1; parla.supported() && parla.voices().length === 0 && letture < 10; letture++) {
        await new Promise((fatto) => setTimeout(fatto, 300))
    }
})
const siNo = (valore: boolean) => valore ? 'on' : 'off'
type TalosModoAggiornamenti = ReturnType<typeof talosModoAggiornamenti>
const MODI_AGGIORNAMENTI: Readonly<Record<TalosModoAggiornamenti, string>> = { scarica: 'download', avvisa: 'notify', spento: 'off' }
const VISTE = ['grid', 'list'] as const

/** Un `it` nudo si rileggerebbe come «automatico»: si offre con la sua regione, come fa la schermata Voce. */
function conRegione(tag: string): string {
    try {
        const lingua = new Intl.Locale(tag)
        const regione = lingua.region ? undefined : lingua.maximize().region
        return regione ? `${tag}-${regione}` : tag
    } catch {
        return tag
    }
}

/** Il segno che `modelliDelPc.ts` mette ai modelli raggiunti attraverso il computer associato. */
const dalComputer = (profilo: TalosMobileModelProfileView) => profilo.id.startsWith('pc:')
/** Solo il motore di questo dispositivo: l'indirizzo di Ollama lo scrive la persona e può essere ovunque. */
const inCasa = (profilo: TalosMobileModelProfileView | undefined) => profilo?.provider === 'local' && !dalComputer(profilo)
/** Chi riceve i messaggi, non il gruppo del selettore: sotto «Agenti sul computer» stanno aziende diverse. */
// `computer` ed `esterno` li mette `modelliDelPc.ts`: non sono fornitori del dispositivo, quindi non stanno nel tipo.
const fornitore = (profilo: TalosMobileModelProfileView): string => profilo.provider
const destinatario = (profilo: TalosMobileModelProfileView) =>
    `${dalComputer(profilo) ? 'pc:' : ''}${fornitore(profilo)}${fornitore(profilo) === 'esterno' ? `:${profilo.model}` : ''}`
const stessoDestinatario = (da: TalosMobileModelProfileView | null | undefined, a: TalosMobileModelProfileView) => !!da && destinatario(da) === destinatario(a)
const nomeDelDestinatario = (profilo: TalosMobileModelProfileView) => {
    if (fornitore(profilo) === 'computer') return talosT('azioniTalos.ilTuoComputer')
    const nome = fornitore(profilo) === 'esterno' ? nomeAgenteEsternoR4(profilo.model) ?? profilo.display_name : talosMobileProviderLabel(profilo.provider, talosT)
    return dalComputer(profilo) ? fraseDellaScheda('attraversoIlComputer', { name: nome }) : nome
}

type Shell = SettingsStore['state']['shell']
type ChiaveBooleana = { [K in keyof Shell]: Shell[K] extends boolean ? K : never }[keyof Shell]

/**
 * Le preferenze innocue, una riga l'una. Chi scrive è SEMPRE la funzione dello store che usa la schermata.
 *
 * ⛔ Privacy, permessi, PIN, attrezzi, chiavi e tetti di spesa non stanno qui: `catalogo.ts` li segna «apre».
 */
export function talosImpostazioniDelTelefono(scelta: TalosSceltaDelModello): Record<TalosImpostazioneId, TalosImpostazione> {
    const settings = useSettingsStore()
    const theme = useThemeStore()
    const lingua = useTalosLocalization()
    const shell = () => settings.state.shell
    const layout = () => settings.state.chat_layout
    const moto = () => settings.state.motion_v6

    const interruttore = (chiave: ChiaveBooleana): TalosImpostazione => ({
        leggi: () => siNo(shell()[chiave] === true),
        valori: () => ACCESO,
        scrivi: (valore) => settings.setShell({ [chiave]: valore === 'on' }),
    })
    const scelte = (chiave: keyof Shell, valori: readonly string[]): TalosImpostazione => ({
        leggi: () => String(shell()[chiave]),
        valori: () => valori,
        scrivi: (valore) => settings.setShell({ [chiave]: valore }),
    })
    const disposizione = (chiave: 'bubble_scale' | 'message_style' | 'mobile_window_presentation', valori: readonly string[]): TalosImpostazione => ({
        leggi: () => String(layout()[chiave]),
        valori: () => valori,
        scrivi: (valore) => settings.setChatLayout({ [chiave]: valore }),
    })
    const numeroMoto = (chiave: 'speed' | 'intensity', min: number, max: number): TalosImpostazione => ({
        leggi: () => String(moto()[chiave]),
        valori: () => ({ min, max, intero: true }),
        scrivi: (valore) => settings.setMotionPreferences({ [chiave]: Math.round(Number(valore)) }),
    })
    const numeroVoce = (chiave: 'rate' | 'pitch', min: number, max: number): TalosImpostazione => ({
        leggi: () => String(settings.state.voice[chiave]),
        valori: () => ({ min, max }),
        scrivi: (valore) => settings.setVoicePreferences({ [chiave]: Number(valore) }),
    })

    const larghezza = (chiave: 'tablet_sidebar_width' | 'tablet_chat_sidebar_width', min: number): TalosImpostazione => ({
        leggi: () => String(shell()[chiave]),
        valori: () => ({ min, max: TALOS_TABLET_SIDEBAR_MAX, intero: true }),
        scrivi: (valore) => settings.setShell({ [chiave]: Math.round(Number(valore)) }),
    })
    // Come il menu della schermata Voce: le lingue che il dispositivo dichiara; se non ne dichiara, quelle di sistema.
    let dichiarate: readonly string[] = []
    const lingueDellaDettatura = () => [...new Set([
        TALOS_LINGUA_AUTOMATICA, settings.state.voice.dictation_language,
        ...(dichiarate.length ? dichiarate : [...(typeof navigator === 'undefined' ? [] : navigator.languages ?? []), 'it', 'en']).map(conRegione),
    ].filter((tag) => parseTalosDictationLanguageMode(tag) === tag))]

    /** Il modello di adesso e quello chiesto. */
    const passaggio = (valore: string) => [scelta.modello(), valore].map((id) => scelta.profili().find((profilo) => profilo.id === id))

    // Il Codice del dispositivo parte da qui per le sessioni NUOVE; vuoto = quello della chat.
    const modelliDelCodice = () => scelta.profili().filter((profilo) =>
        FORNITORI_DEL_CODICE_R4.has(profilo.provider) && modelloR4DelProfilo(profilo) !== null && !talosMobileModelRefusal(profilo))
    const profiloDelCodice = () => scelta.profili().find((profilo) => profilo.id === (shell().codice_model ?? scelta.modello())) ?? null
    const sceltoPerIlCodice = (valore: string) => passaggio(valore === COME_LA_CHAT ? scelta.modello() ?? '' : valore)[1]

    return {
        'set.theme': { leggi: () => theme.state.theme, valori: () => TALOS_THEME_IDS, scrivi: (valore) => theme.setTheme(valore as never) },
        'set.mode': { leggi: () => theme.state.mode, valori: () => ['system', 'light', 'dark'], scrivi: (valore) => theme.setMode(valore as never) },
        'set.language': {
            leggi: () => lingua.state.mode,
            valori: () => ['system', 'it', 'en'],
            async scrivi(valore) {
                await lingua.setMode(valore as never)
                if (lingua.state.error) throw new Error(lingua.state.error)
            },
        },
        'set.model': {
            leggi: () => scelta.modello(),
            // Solo quelli che il selettore lascia toccare: un modello nascosto o senza chiave si sistema a mano.
            valori: () => scelta.profili().filter((profilo) => profilo.show_in_composer && !talosMobileModelRefusal(profilo)).map((profilo) => profilo.id),
            scrivi: (valore) => scelta.scegliModello(valore),
            frase(valore) {
                const [da, a] = passaggio(valore)
                if (!a) return null
                const chiave = inCasa(a) ? 'modelloTorna'
                    : stessoDestinatario(da, a) ? 'modelloCambia'
                        : inCasa(da) ? 'modelloEsce' : 'modelloFornitore'
                // Il Codice senza una scelta sua segue la chat, se quel modello lo sa usare. Le sessioni già aperte tengono il loro.
                const ancheCodice = (shell().codice_model ?? a.id) === a.id && modelliDelCodice().some((profilo) => profilo.id === a.id)
                return `${fraseDellaScheda(chiave, { from: da?.display_name ?? '-', to: a.display_name, provider: nomeDelDestinatario(a) })} ${
                    fraseDellaScheda(ancheCodice ? 'modelloAncheCodice' : 'modelloNonCodice')}`
            },
            // ⛔ I messaggi già scritti cambiano destinatario: nessun permesso dato prima copre un destinatario nuovo.
            confermaSempre(valore) {
                const [da, a] = passaggio(valore)
                return !!a && !stessoDestinatario(da, a)
            },
        },
        'set.reasoning': { leggi: () => scelta.ragionamento(), valori: () => scelta.scalini(), scrivi: (valore) => scelta.scegliRagionamento(valore as TalosMobileEffortLevel) },
        'set.extended_thinking': {
            leggi: () => siNo(scelta.esteso()),
            valori: () => scelta.estesoDisponibile() ? ACCESO : ['off'],
            scrivi: (valore) => scelta.scegliEsteso(valore === 'on'),
        },
        'set.tone': { leggi: () => settings.state.tone.preset, valori: () => TALOS_TONE_PRESETS.map((voce) => voce.id), scrivi: (valore) => settings.setTone(valore as never) },
        'set.text_size': disposizione('bubble_scale', TALOS_CHAT_BUBBLE_SCALE_OPTIONS.map((voce) => voce.value)),
        'set.interface_size': scelte('ui_font_scale', TALOS_FONT_SCALES),
        'set.answer_animation': scelte('streaming_animation', ['typewriter', 'fade']),
        'set.show_reasoning': interruttore('show_reasoning'),
        'set.message_style': disposizione('message_style', TALOS_CHAT_MESSAGE_STYLE_OPTIONS.map((voce) => voce.value)),
        'set.windows': disposizione('mobile_window_presentation', TALOS_MOBILE_WINDOW_PRESENTATION_OPTIONS.map((voce) => voce.value)),
        'set.composer_shape': scelte('composer_shape', TALOS_COMPOSER_SHAPES),
        'set.composer_plus': scelte('composer_plus', TALOS_COMPOSER_PLUS_SURFACES),
        'set.immersive_header': interruttore('immersive_header'),
        'set.icon_follows_theme': interruttore('launcher_icon_follows_theme'),
        'set.library_view': scelte('library_view', VISTE),
        'set.library_sort': scelte('library_sort', ['recent', 'oldest', 'name']),
        'set.library_by_chat': interruttore('library_group_by_chat'),
        'set.research_view': scelte('research_view', VISTE),
        'set.notes_view': scelte('notes_view', VISTE),
        'set.models_sort': scelte('models_sort', ['recent', 'name', 'size']),
        'set.background_motion': {
            leggi: () => siNo(moto().background_enabled && moto().mode !== 'off'),
            valori: () => ACCESO,
            // Come il pannello Aspetto: acceso con il modo «off» non si vedrebbe niente.
            scrivi: (valore) => settings.setMotionPreferences({
                background_enabled: valore === 'on',
                ...(valore === 'on' && moto().mode === 'off' ? { mode: 'simple' as const } : {}),
            }),
        },
        'set.interface_motion': { leggi: () => siNo(moto().interface_enabled), valori: () => ACCESO, scrivi: (valore) => settings.setMotionPreferences({ interface_enabled: valore === 'on' }) },
        'set.motion_mode': { leggi: () => moto().mode, valori: () => TALOS_MOTION_RENDERER_MODES, scrivi: (valore) => settings.setMotionPreferences({ mode: valore as never }) },
        'set.motion_quality': { leggi: () => moto().quality, valori: () => TALOS_MOTION_QUALITY_LEVELS, scrivi: (valore) => settings.setMotionPreferences({ quality: valore as never }) },
        'set.motion_speed': numeroMoto('speed', 25, 200),
        'set.motion_intensity': numeroMoto('intensity', 0, 100),
        'set.voice_speed': numeroVoce('rate', 0.5, 2),
        'set.voice_pitch': numeroVoce('pitch', 0, 2),
        'set.dictation_language': {
            prepara: async () => { dichiarate = await lingueDelDispositivo() },
            leggi: () => settings.state.voice.dictation_language,
            valori: lingueDellaDettatura,
            scrivi: (valore) => settings.setVoicePreferences({ dictation_language: parseTalosDictationLanguageMode(valore) }),
        },
        // Come il menu della schermata Voce: scegliere una voce del dispositivo fa parlare il motore del dispositivo.
        'set.voice': {
            prepara: vociDelDispositivo,
            leggi: () => settings.state.voice.engine === 'system' ? settings.state.voice.voice_uri ?? VOCE_DI_SERIE : null,
            valori: () => [VOCE_DI_SERIE, ...useTalosSpeechService().voices().map((voce) => voce.voiceURI)],
            scrivi: (valore) => settings.setVoicePreferences({ engine: 'system', voice_uri: valore === VOCE_DI_SERIE ? null : valore }),
        },
        'set.sidebar_width': larghezza('tablet_sidebar_width', TALOS_TABLET_SIDEBAR_MIN),
        'set.chat_sidebar_width': larghezza('tablet_chat_sidebar_width', TALOS_TABLET_CHAT_SIDEBAR_MIN),
        'set.code_model': {
            leggi: () => shell().codice_model ?? COME_LA_CHAT,
            valori: () => [COME_LA_CHAT, ...modelliDelCodice().map((profilo) => profilo.id)],
            // Come il foglio del Codice: col modello si porta dietro uno sforzo che quel modello regge.
            scrivi: (valore) => settings.setShell(valore === COME_LA_CHAT
                ? { codice_model: null, codice_effort: null }
                : { codice_model: valore, codice_effort: clampMobileEffortFor(modelliDelCodice().find((profilo) => profilo.id === valore), shell().codice_effort ?? scelta.ragionamento()) }),
            // I messaggi e i file delle sessioni nuove vanno a chi fa girare quel modello: la carta dice a chi.
            frase(valore) {
                const a = sceltoPerIlCodice(valore)
                if (!a) return null
                return fraseDellaScheda(inCasa(a) ? 'modelloCodiceQui' : valore === COME_LA_CHAT ? 'modelloCodiceChat' : 'modelloCodice', {
                    to: a.display_name, provider: nomeDelDestinatario(a),
                })
            },
            // Come il modello della chat: chi riceve cambia, quindi si chiede anche col permesso già dato.
            confermaSempre(valore) {
                const a = sceltoPerIlCodice(valore)
                return !!a && !stessoDestinatario(profiloDelCodice(), a)
            },
        },
        'set.code_effort': {
            leggi: () => shell().codice_effort,
            valori: () => mobileEffortLadderFor(profiloDelCodice()),
            scrivi: (valore) => settings.setShell({ codice_effort: valore }),
        },
        'set.code_stop': scelte('stop_con_sotto_agenti', PREFERENZE_STOP_R4),
        'set.code_sidebar_folded': interruttore('tablet_harness_sidebar_collapsed'),
        // Queste le tiene Android: si rileggono da lì, e dopo aver scritto si rilegge.
        'set.updates_mode': {
            prepara: talosRileggiAggiornamenti,
            leggi: () => MODI_AGGIORNAMENTI[talosModoAggiornamenti()],
            valori: () => Object.values(MODI_AGGIORNAMENTI),
            scrivi: (valore) => talosImpostaModoAggiornamenti((Object.keys(MODI_AGGIORNAMENTI) as TalosModoAggiornamenti[]).find((modo) => MODI_AGGIORNAMENTI[modo] === valore)!),
            // «off» toglie gli aggiornamenti, anche quelli di sicurezza; «download» li scarica da sé, e può consumare la rete.
            // «notify» avvisa e basta: non toglie e non spende, quindi segue l'accesso scelto dalla persona.
            confermaSempre: (valore) => valore !== 'notify',
        },
        'set.updates_wifi_only': {
            prepara: talosRileggiAggiornamenti,
            leggi: () => siNo(talosAggiornamenti.soloWifi),
            valori: () => ACCESO,
            scrivi: (valore) => talosImpostaAggiornamenti({ soloWifi: valore === 'on' }),
            // «off» lascia scaricare anche con la rete a consumo, e può costare; «on» toglie solo una spesa.
            confermaSempre: (valore) => valore === 'off',
        },
        'set.updates_notices': {
            prepara: talosRileggiAggiornamenti,
            leggi: () => siNo(talosAggiornamenti.avvisami),
            valori: () => ACCESO,
            scrivi: (valore) => talosImpostaAggiornamenti({ avvisami: valore === 'on' }),
        },
    }
}
