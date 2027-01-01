/**
 * «Segnala un problema» sul telefono (riga 86, lotto L7): lo STESSO nucleo del PC e della CLI.
 *
 * Il nucleo è `./segnalazione-comune.mjs`, copia generata di `harness-ui/src/segnalazione-comune.mjs`: qui non si ricompone niente,
 * si passano i campi e si mostra ciò che il nucleo restituisce. Forma dell owner del 17/12 (già sul PC):
 * - niente estratto della chat, in nessun punto;
 * - un avviso che la pagina sarà pubblica;
 * - l anteprima intera, identica al corpo dell indirizzo;
 * - TALOS non invia niente: la persona apre GitHub nel SUO browser (`system_browser`), dove è già entrata. La vista isolata non ha
 *   i suoi cookie e le mostrerebbe GitHub da disconnessa: per questo non si usa mai qui.
 *
 * Diagnostica del telefono: SOLO versione dell app e versione di Android. Mai marca né modello del dispositivo: dalla stringa
 * dell agente si prende la sola cifra dopo «Android», il resto (dove sta il modello) non si legge.
 *
 * Fonti (17/12/2026): Context7 `/ionic-team/capacitor-plugins`, share/README.md — `url` «can be http, https or file:// URL»,
 * `files` «Array of file:// URLs … Only supported on iOS and Android»: il .md scritto in Cache e passato come file:// è la via
 * documentata (la stessa di `deliverTalosSessionExport`). hermes-agent `hermes_cli/debug_summary.py:5` (rapporto pubblico da una
 * lista chiusa).
 */
import {
    indirizzoAmmesso,
    preparaSegnalazione,
    TIPI_DI_SEGNALAZIONE,
} from './segnalazione-comune.mjs'
import type { TalosMobileBrowserPresentation } from '@/lib/browser/browserContracts'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'
import { TALOS_SEARCH_SOURCES } from '@/lib/search/searchSources'

export type TalosTipoSegnalazione = 'bug' | 'wrong_answer' | 'idea'
export const TALOS_TIPI_SEGNALAZIONE = TIPI_DI_SEGNALAZIONE as readonly TalosTipoSegnalazione[]

export interface TalosDiagnosticaTelefono {
    versione: string | null
    sistema: { piattaforma?: 'android'; nome?: string }
}

export interface TalosSegnalazionePronta {
    stato: 'pronta' | 'troppo-lunga' | 'solo-file' | 'bloccata'
    anteprima: string | null
    url: string | null
    urlVuoto: string | null
    file: { nome: string; testo: string } | null
    bloccoIn: string[]
    avvisi: string[]
}

/**
 * Il tetto dell indirizzo sul telefono: chi apre i collegamenti (`normalizeTalosBrowserUrl`, `lib/browser/browserEvidence.ts`)
 * rifiuta oltre 2048 caratteri, il nucleo ne ammette 6000. Con 2000 una segnalazione lunga si accorcia nel nucleo invece di
 * mostrare «non aperta».
 */
export const TALOS_TETTO_INDIRIZZO_TELEFONO = 2000

/*
 * La versione arriva da `BuildConfig.VERSION_NAME` (Impostazioni › Aggiornamenti): sul pacchetto affiancato `ai.talos.dev` Gradle
 * aggiunge `-dev` (build.gradle, `versionNameSuffix '-dev'`), e la lista chiusa del nucleo accetta solo X.Y.Z: senza togliere il
 * suffisso la riga «Version» spariva (prova dal vivo sul Pad, 17/12). Ciò che non è una versione diventa `0.0.0`, lo stesso nome
 * che Gradle dà a una build senza versione: la riga non manca mai e nessun testo libero entra.
 */
const VERSIONE_APP = /^(\d{1,4}\.\d{1,4}\.\d{1,6})(?:-dev)?$/u
export const TALOS_VERSIONE_SENZA_NUMERO = '0.0.0'

export function talosVersioneApp(grezza: string | null | undefined): string {
    const m = typeof grezza === 'string' ? VERSIONE_APP.exec(grezza.trim()) : null
    return m ? m[1] : TALOS_VERSIONE_SENZA_NUMERO
}
/** Solo la cifra: `Android 15`, `Android 14.1`. Ciò che segue (`; <modello> Build/…`) non entra mai. */
const VERSIONE_ANDROID = /\bAndroid (\d{1,2}(?:\.\d{1,2})?)(?=[;)\s]|$)/u

export function talosVersioneAndroid(userAgent: string | null | undefined): string | null {
    const m = VERSIONE_ANDROID.exec(String(userAgent ?? ''))
    return m ? `Android ${m[1]}` : null
}

/** La diagnostica a lista chiusa del telefono: due voci, nessun altro campo. */
export function talosDiagnosticaTelefono(ingresso: { versioneApp?: string | null; userAgent?: string | null }): TalosDiagnosticaTelefono {
    const versione = talosVersioneApp(ingresso.versioneApp)
    const android = talosVersioneAndroid(ingresso.userAgent)
    return { versione, sistema: android ? { piattaforma: 'android', nome: android } : {} }
}

export function talosPreparaSegnalazione(ingresso: {
    tipo: TalosTipoSegnalazione
    titolo: string
    descrizione: string
    diagnostica: TalosDiagnosticaTelefono | null
    segretiNoti: readonly string[]
    adesso?: Date
}): TalosSegnalazionePronta {
    const esito = preparaSegnalazione({
        prodotto: 'mobile',
        tipo: ingresso.tipo,
        titolo: ingresso.titolo,
        descrizione: ingresso.descrizione,
        diagnostica: ingresso.diagnostica,
        percorsi: true, // the core only says it (`avvisi`): the person's own text is never rewritten
        segretiNoti: [...ingresso.segretiNoti],
        tetto: TALOS_TETTO_INDIRIZZO_TELEFONO,
        adesso: ingresso.adesso,
    })
    return {
        stato: esito.stato,
        anteprima: esito.anteprima,
        url: esito.url,
        urlVuoto: esito.urlVuoto,
        file: esito.file,
        bloccoIn: esito.bloccoIn,
        avvisi: esito.avvisi,
    }
}

export type TalosApriLink = (url: string, presentation: TalosMobileBrowserPresentation) => Promise<boolean>

/**
 * «Apri su GitHub»: il browser di sistema, mai la vista isolata. Prima il ricontrollo dell ospite (`indirizzoAmmesso`: https,
 * github.com, il repo, un modello dell elenco): un indirizzo che non passa non si apre.
 */
export async function talosApriSegnalazioneSuGitHub(url: string, apri?: TalosApriLink): Promise<boolean> {
    if (!indirizzoAmmesso(url)) return false
    const apriLink = apri ?? (await import('@/services/inAppBrowserService')).openTalosLinkOnce
    return apriLink(url, 'system_browser')
}

export type TalosConsegnaFile = (artefatto: { fileName: string; content: string; contentType: string }) => Promise<'shared' | 'downloaded'>

/** «Salva come file»: il .md al foglio di condivisione di Android, per la stessa porta dell esportazione di una conversazione. */
export async function talosSalvaSegnalazioneComeFile(
    file: { nome: string; testo: string },
    consegna?: TalosConsegnaFile,
): Promise<'shared' | 'downloaded'> {
    const consegnaFile = consegna ?? (await import('@/services/sessionExportDelivery')).deliverTalosSessionExport
    return consegnaFile({ fileName: file.nome, content: file.testo, contentType: 'text/markdown' })
}

/**
 * Ogni voce che il portachiavi del telefono può tenere (`secureKeyStore`, prefisso `talos.provider.key.`): i fornitori dei modelli,
 * il gettone di Hugging Face (`stores/localModels.ts`) e le chiavi delle fonti di ricerca, che il pannello delle fonti salva come
 * `search.<id>` (`TalosMobileSearchSourcePanel.vue`). Una fonte senza chiave legge solo un vuoto.
 */
export function talosChiaviDelPortachiavi(): string[] {
    const voci = [
        ...TALOS_MOBILE_PROVIDERS.map((p) => p.id),
        'huggingface',
        ...TALOS_SEARCH_SOURCES.map((s) => `search.${s.id}`),
    ]
    return [...new Set(voci)]
}

/**
 * Le chiavi salvate sul telefono: se una compare nel titolo o nella descrizione, la segnalazione si blocca. Chiusa sul guasto:
 * una lettura che fallisce fa fallire tutto, mai una lista più corta; il foglio allora tiene ferme le due azioni.
 * I valori non si stampano e non si registrano: servono solo al confronto.
 */
export async function talosSegretiNotiDelTelefono(
    leggi: (voce: string) => Promise<string | null>,
    voci: readonly string[] = talosChiaviDelPortachiavi(),
    elenca?: () => Promise<readonly string[]>,
): Promise<string[]> {
    // Giro 3: anche le voci che il portachiavi tiene davvero (una chiave ripristinata da un backup sotto un id ignoto).
    // Un elenco che fallisce o non è una lista fa fallire tutto, come una lettura.
    let tutte: readonly string[] = voci
    if (elenca) {
        const elencate = await elenca()
        if (!Array.isArray(elencate)) throw new Error('TALOS_KEYSTORE_KEYS_UNAVAILABLE')
        tutte = [...new Set([...voci, ...elencate])]
    }
    const valori = await Promise.all(tutte.map((v) => leggi(v)))
    return valori.filter((v): v is string => typeof v === 'string' && v.length > 0)
}
