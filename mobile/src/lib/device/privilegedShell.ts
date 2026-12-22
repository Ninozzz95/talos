import { registerPlugin } from '@capacitor/core'
import { Capacitor } from '@capacitor/core'

/**
 * La strada privilegiata: si **agisce** con l'identità della shell, non ci si
 * fa **concedere** niente.
 *
 * ## La misura che decide tutto quello che c'è qui dentro
 *
 * Sul Pad dell'owner il 2026-08-08, OxygenOS 16.0.9.400. Il monitoraggio
 * permessi di Oppo blocca **una cosa sola** — che la shell conceda permessi ad
 * altre app — e non blocca che la shell faccia le cose:
 *
 * | comando | esito |
 * |---|---|
 * | `pm grant` · `appops set` | ⛔ SecurityException, uid 2000 |
 * | `cmd wifi set-wifi-enabled` | ✅ spento e riacceso davvero |
 * | `cmd bluetooth_manager disable`/`enable` | ✅ Success |
 * | `cmd notification set_dnd` | ✅ eseguito |
 * | `cmd notification allow_listener` | ✅ senza il viaggio nelle impostazioni |
 * | `settings put system`/`secure` | ✅ scritto e riletto |
 * | `dumpsys usagestats` · `cmd package list` | ✅ leggibili |
 *
 * ⇒ Quasi tutte le app che usano Shizuku se lo fanno **concedere** una volta e
 * poi lavorano da sole; su questi telefoni quella è l'unica strada chiusa. Noi
 * passiamo di qui **ogni volta**.
 *
 * ## ⛔ Il ripiego non è un dettaglio: è metà del contratto
 *
 * Shizuku non c'è sempre, e non sopravvive al riavvio. Ogni capacità qui dentro
 * ha una **seconda strada** senza privilegi — quasi sempre il pannello di
 * sistema che galleggia sopra l'app — e ogni risposta dice **quale delle due**
 * ha usato. «L'ho fatto io» e «te l'ho aperto» non sono la stessa cosa per chi
 * legge, e confonderle è il modo più rapido di far credere che una cosa sia
 * successa quando non è successa.
 */

/**
 * ⛔⛔ Il CATALOGO chiuso delle operazioni privilegiate (audit 11/12, riga 42).
 *
 * Prima `exec({ command })` mandava al nativo un argv grezzo, e il nativo ne controllava solo il primo programma: sotto
 * `cmd`, `settings`, `dumpsys` gli argomenti erano liberi. Adesso si nomina un'OPERAZIONE coi suoi pochi parametri, e
 * l'argv lo costruisce `TalosOperazioniPrivilegiate.kt`, che rifiuta tutto il resto. Questo elenco e quello Kotlin sono
 * gli stessi: lo prova `ponteOperazioniTipate.test.ts`.
 */
export const TALOS_OPERAZIONI_PRIVILEGIATE = [
    'wifi.set', 'bluetooth.set', 'airplane.set', 'powerSaving.set', 'dnd.set',
    'setting.read', 'setting.write', 'brightness.readPercent', 'brightness.setPercent',
    'state.read', 'apps.list', 'assistant.setRole', 'assistant.setVoiceInteraction', 'assistant.setAssistant',
] as const

/** Le impostazioni `system` che si leggono; si scrivono le stesse, ciascuna nei suoi limiti (vedi il nativo). */
export type TalosChiaveImpostazione = 'screen_brightness' | 'screen_brightness_mode' | 'screen_off_timeout' | 'accelerometer_rotation'

export type TalosOperazionePrivilegiata =
    | { readonly op: 'wifi.set' | 'bluetooth.set' | 'airplane.set' | 'powerSaving.set', readonly enabled: boolean }
    | { readonly op: 'dnd.set', readonly mode: 'off' | 'priority' | 'none' | 'alarms' }
    | { readonly op: 'setting.read', readonly key: TalosChiaveImpostazione }
    /** `value` è un intero in cifre: il nativo lo rilegge e lo controlla chiave per chiave. */
    | { readonly op: 'setting.write', readonly key: TalosChiaveImpostazione, readonly value: string }
    | { readonly op: 'brightness.readPercent' }
    /** `value` è la percentuale 0-100 come la scrive `String(p)`. */
    | { readonly op: 'brightness.setPercent', readonly value: string }
    | { readonly op: 'state.read', readonly service: 'display' | 'power' | 'battery' | 'usagestats' }
    | { readonly op: 'apps.list' }
    /** ⛔ Senza pacchetto: il ruolo assistente si dà solo a sé stessi, e il pacchetto lo sa il nativo. */
    | { readonly op: 'assistant.setRole' | 'assistant.setVoiceInteraction' | 'assistant.setAssistant' }

interface PontePrivilegiato {
    execute(options: TalosOperazionePrivilegiata & { probe: boolean }): Promise<{
        ok: boolean
        reason?: string
        op?: string
        exitCode?: number
        output?: string
        error?: string
    }>
}

const TalosPrivilegeBridge = registerPlugin<PontePrivilegiato>('TalosPrivilege')

/** Com'è andata, e soprattutto **per quale strada**. */
export interface TalosPrivilegedOutcome {
    done: boolean
    /** `shell` = l'abbiamo fatto noi. `panel` = abbiamo aperto la porta giusta. */
    via: 'shell' | 'panel' | 'none'
    output?: string
    reason?: string
}

/**
 * I motivi, scritti come **istruzioni** per il modello e non come diagnosi.
 *
 * Un modello che riceve «Shizuku non è in esecuzione» riprova; uno che riceve
 * «dillo alla persona e offri la pagina» fa la cosa utile. È la stessa lezione
 * dei tool del telefono, dove «no-vibrator» da solo faceva riprovare.
 */
const MOTIVO: Record<string, string> = {
    // ⛔ Le chiavi tengono il vecchio nome di proposito: le installazioni gia'
    // in giro rispondono ancora cosi', e una chiave che non trova casa diventa
    // un motivo vuoto — cioe' un modello che riprova all'infinito.
    'shizuku-not-running': 'The privileged bridge is not connected on this device right now. Tell the user, and offer to open the bridge page in TALOS so they can pair it with the six-digit code. Do not retry.',
    'shizuku-not-authorised': 'The bridge is packaged but has never been paired. Offer to open the bridge page so the user can pair it once with the six-digit code shown on their own screen. Do not retry.',
    'denied-by-system': 'The device manufacturer refused this even through the privileged bridge. Tell the user plainly; there is nothing to retry.',
    'program-not-allowed': 'That program is not on the allowed list. This is a bug in TALOS, not something the user can fix.',
    'operation-not-allowed': 'That privileged operation is not in TALOS\'s fixed list. This is a bug in TALOS, not something the user can fix. Do not retry.',
    'invalid-parameter': 'The privileged bridge refused a value outside what this operation accepts. Tell the user it did not happen; do not retry with a guess.',
    'bridge-foreign-only': 'The bridge is connected only to another device, not this one, so TALOS refused to act. Offer to open the bridge page to reconnect this device. Do not retry.',
    'bridge-not-connected': 'The bridge to this device is not connected right now. Offer to open the bridge page to reconnect it. Do not retry.',
    'invalid-package': 'This build of TALOS has a package name the bridge does not accept. This is a bug in TALOS, not something the user can fix. Do not retry.',
    'unsafe-argument': 'The privileged bridge refused a command with an unsafe character in it. This is a bug in TALOS, not something the user can fix. Do not retry.',
    'exec-unavailable': 'The privileged bridge cannot run commands on this build of Shizuku. Tell the user; do not retry.',
    'not-on-this-platform': 'There is no device to act on here.',
    // ⛔ Non puo' piu' capitare — nessuno chiede piu' niente a Shizuku — ma la
    // chiave resta: un'app vecchia sul telefono di qualcuno la risponde ancora,
    // e un motivo senza testo e' un modello che riprova.
    'shizuku-refused': 'The privileged bridge could not run this. Tell the user plainly and offer the system panel instead. Do not retry.',
    'solo-ponte': 'This device routes every privileged command through the in-house bridge. It needs to be paired once with a six-digit code. Offer to open the bridge page. Do not retry.',
    // ASS-145..147 (28/10): i rifiuti con l'unità vera e gli esiti riletti
    'value-out-of-range': 'The value is outside what this setting accepts. Correct it as the detail says and call once more; do not guess another unit.',
    'brightness-scale-unknown': 'This phone does not tell its brightness scale, so a percentage cannot be set safely. Tell the user and offer the display settings.',
    'power-saver-while-charging': 'Battery saver did not turn on: the phone is charging, and Android does not allow it while plugged in. Tell the user it can be turned on after unplugging.',
    'not-applied': 'The command ran, but reading the phone again shows nothing changed. Say it did NOT happen; do not report it as done and do not retry.',
}

/**
 * ⛔ E quando il motivo NON è in elenco, si dice comunque QUAL È.
 *
 * Misurato il 2026-08-08: il ponte rispondeva `shizuku-refused` — un motivo
 * nuovo, aggiunto dal lato nativo e mai arrivato qui — e la frase generica lo
 * ingoiava. TALOS riferiva «il percorso privilegiato non è disponibile», che è
 * l'unica cosa che la persona già vedeva da sé.
 *
 * Un elenco di motivi è per forza incompleto: ne nascono di nuovi ogni volta che
 * il lato nativo impara a distinguere un caso. Il ripiego non deve nascondere
 * quelli che non conosce — deve passarli, così chi legge (la persona, o io
 * mentre indago) ha almeno il nome della cosa da cercare.
 */
export function talosPrivilegedReason(reason: string | undefined): string {
    const noto = MOTIVO[reason ?? '']
    if (noto) return noto
    const quale = reason ? ` The bridge said: "${reason}".` : ''
    return `The privileged bridge did not manage it.${quale} Tell the user rather than retrying.`
}

/**
 * Esegue un'operazione del catalogo con l'identità della shell.
 *
 * ⛔ Un'**operazione**, mai una riga e nemmeno un elenco di parole: gli argomenti li sceglie il modello, e `adb shell`
 * unisce le parole con spazi e le fa interpretare alla shell del telefono. L'argv lo costruisce il nativo.
 */
export async function talosExecutePrivileged(
    operazione: TalosOperazionePrivilegiata,
    /**
     * ⛔⭐ UNA DOMANDA NON DEVE AVERE EFFETTI.
     *
     * Con `probe: true` il ponte risponde con quello che sa e basta: se la
     * connessione e' caduta NON prova a riagganciarla.
     *
     * Misurato sul Pad il 2026-08-09 col campionatore di pile, a ogni avvio:
     * il riaggancio costa una scoperta mDNS da SEI secondi, e il guardiano
     * delle capacita' la pagava a ogni apertura dell'app solo per sapere se il
     * ponte c'era. Dieci secondi di lavoro per una domanda.
     *
     * Chi AGISCE lo lascia falso: li' il riaggancio e' giusto, perche' senza
     * non potrebbe fare la cosa che gli e' stata chiesta.
     */
    opzioni: { readonly probe?: boolean } = {},
): Promise<{
    ok: boolean
    output: string
    reason?: string
}> {
    if (!Capacitor.isNativePlatform()) {
        return { ok: false, output: '', reason: 'not-on-this-platform' }
    }
    try {
        const esito = await TalosPrivilegeBridge.execute({ ...operazione, probe: opzioni.probe === true })
        return { ok: esito.ok, output: esito.output ?? '', reason: esito.reason }
    }
    catch {
        return { ok: false, output: '', reason: 'exec-unavailable' }
    }
}

/** Se la strada privilegiata è aperta adesso — non se lo era prima. */
export async function talosPrivilegedReady(): Promise<boolean> {
    // Si chiede al ponte una cosa innocua e si guarda se risponde. ⛔ Non si
    // tiene un flag: Shizuku muore al riavvio e un flag ricorderebbe un mondo
    // che non c'è più.
    // ⛔ `probe`: e' una DOMANDA. Senza, il guardiano pagava sei secondi di
    // scoperta mDNS a ogni avvio per riagganciare un ponte che voleva solo
    // guardare. Vedi `talosExecutePrivileged`.
    const esito = await talosExecutePrivileged({ op: 'setting.read', key: 'screen_brightness' }, { probe: true })
    return esito.ok
}
