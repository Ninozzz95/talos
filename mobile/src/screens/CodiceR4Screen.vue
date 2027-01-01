<script setup lang="ts">
/**
 * ⛔ K3-B2 (ledger `LEDGER-K3-CODICE-COME-LA-CHAT-2026-10-15.md`, punto 6). Owner 15/10: «Voglio che il codice sia allineato a
 * come funziona l'interfaccia chat, le risposte e la formattazione della sezione chat … una volta per tutte»; decisioni «Stessi
 * componenti della chat» e «Dentro K3, su r4».
 *
 * Il Codice sul motore nuovo (r4), solo nella build di sviluppo che ha r4 («Affiancato»: il Codice di oggi resta su /harness).
 * Niente pezzi propri per la conversazione: la lista della chat (`TalosMobileMessageList`, con la sua colonna, il suo markdown e
 * le righe N13), la coda in streaming della chat (con la sorgente di r4 iniettata) e il compositore della chat.
 *
 * Fuori da K3-B2, per K3-C: approvazioni, scelta del modello, terminale, pannello di contesto, stato del giro, allegati.
 * K3-TERM (16/10): la vista Terminale e «Chat · Terminale» (ledger `LEDGER-K3-TERMINALE-2026-10-16.md`).
 */
import { computed, defineAsyncComponent, effectScope, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import TalosMobileScreen from '@/components/shell/TalosMobileScreen.vue'
import TalosMobileMessageList from '@/components/chat/TalosMobileMessageList.vue'
import { percorsoApribileR4 } from '@/lib/harness/r4/allegatoApribileR4'
import TalosMobileComposer from '@/components/chat/TalosMobileComposer.vue'
import TalosCodiceR4Header from '@/components/codice/TalosCodiceR4Header.vue'
import TalosCodiceR4AlberoSheet from '@/components/codice/TalosCodiceR4AlberoSheet.vue'
import TalosCodiceR4HookSheet from '@/components/codice/TalosCodiceR4HookSheet.vue'
import TalosCodiceR4DoctorSheet from '@/components/codice/TalosCodiceR4DoctorSheet.vue'
import TalosCodiceR4ComandiSheet, { type ComandoCodiceR4 } from '@/components/codice/TalosCodiceR4ComandiSheet.vue'
import TalosCodiceR4RinominaSheet from '@/components/codice/TalosCodiceR4RinominaSheet.vue'
import TalosCodiceR4ModoSheet from '@/components/codice/TalosCodiceR4ModoSheet.vue'
import TalosCodiceR4Pannello from '@/components/codice/TalosCodiceR4Pannello.vue'
import TalosCodiceR4Consumo from '@/components/codice/TalosCodiceR4Consumo.vue'
import type { StatoConsumoR4 } from '@/lib/harness/r4/consumoR4'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import TalosCodiceR4Terminale from '@/components/codice/TalosCodiceR4Terminale.vue'
import TalosCodiceR4Viste, { chiaveIdViste, type VistaCodiceR4 } from '@/components/codice/TalosCodiceR4Viste.vue'
import TalosCodiceR4Revisione from '@/components/codice/TalosCodiceR4Revisione.vue'
import TalosCodiceR4ApriRevisione from '@/components/codice/TalosCodiceR4ApriRevisione.vue'
import TalosCodiceR4Collegamento from '@/components/codice/TalosCodiceR4Collegamento.vue'
import TalosCodiceR4RigaViva from '@/components/codice/TalosCodiceR4RigaViva.vue'
import { numeroSchedaRevisioneR4, riassuntoReviewR4 } from '@/lib/harness/r4/revisioneR4'
import { testoCompattaOraR4 } from '@/lib/harness/r4/compattazioneR4'
// K3-C Accoda: la striscia della coda, caricata a richiesta come nella chat (la coda esiste solo quando qualcuno ha accodato)
const TalosCodiceR4Coda = defineAsyncComponent(() => import('@/components/codice/TalosCodiceR4Coda.vue'))
/* riga 70 (owner 11/11 13:30 e 16:35): «Ti fidi di questa cartella?» per una chat del PC trattenuta; a richiesta, solo quando il PC chiede */
const TalosCodiceR4Fiducia = defineAsyncComponent(() => import('@/components/codice/TalosCodiceR4Fiducia.vue'))
const TalosMobileChatgptPastiglia = defineAsyncComponent(() => import('@/components/chat/TalosMobileChatgptPastiglia.vue')) // la stessa pastiglia della chat, a richiesta
const TalosMobileChatgptLimite = defineAsyncComponent(() => import('@/components/chat/TalosMobileChatgptLimite.vue'))
// K3-C Esporta: lo stesso foglio di esportazione della chat, caricato a richiesta
const TalosMobileSessionExportSheet = defineAsyncComponent(() => import('@/components/chat/TalosMobileSessionExportSheet.vue'))
// Allegati apribili (owner 26/10): il foglio di un file della sessione del PC, solo quando la persona tocca il chip
const TalosMobileAttachmentPreviewSheet = defineAsyncComponent(() => import('@/components/chat/TalosMobileAttachmentPreviewSheet.vue'))
// «Ferma tutto» (owner 29/10/2026): il foglio delle due scelte, solo quando lo Stop lo apre
const TalosCodiceR4FermaTuttoSheet = defineAsyncComponent(() => import('@/components/codice/TalosCodiceR4FermaTuttoSheet.vue'))
import { LARGHEZZA_VISTE_IN_TESTATA, testoTerminaleR4 } from '@/lib/harness/r4/terminaleR4'
import { testoFileR4 } from '@/lib/harness/r4/alberoR4'
import { dopoLaBozzaR4, rilasciaModificheR4, vociConBozzaR4 } from '@/lib/harness/r4/modificaCodaR4'
import { creaMessaggiDuranteIlLavoroR4 } from '@/lib/harness/r4/messaggiDuranteIlLavoroR4'
import TalosCodiceR4LettoAnnuncio from '@/components/codice/TalosCodiceR4LettoAnnuncio.vue'
import { conMenzioneR4 } from '@/lib/harness/r4/allegatiR4'
import { creaMemoriaPannelloR4 } from '@/lib/harness/r4/memoriaPannelloR4'
import { chipDelPermessoR4, riassuntoSenzaChiedereR4, tonoPermessoR4 } from '@/lib/harness/r4/permessiR4'
import { testoPianoR4 } from '@/lib/harness/r4/pianoR4'
import { Keyboard } from '@capacitor/keyboard'
import { ArrowDown, ClipboardList, LockKeyhole, ShieldCheck, SquareTerminal, X } from '@lucide/vue'
import TalosRigaInCorso from '@/components/chat/TalosRigaInCorso.vue'
import { useTalosSogliaSecondi } from '@/composables/useTalosSogliaSecondi'
import { useAgentiViviR4 } from '@/composables/useAgentiViviR4'
import { decidiStopR4, preferenzaDopoLaSceltaR4, pulsanteStopR4, testoFermaTuttoR4, type SceltaStopR4 } from '@/lib/harness/r4/fermaTuttoR4'
import { useComputerRemoti } from '@/lib/remoto/computerRemoti'
import { nomeECodice } from '@/lib/remoto/ricordiDelPc'
import type { PluginListenerHandle } from '@capacitor/core'
import type { TalosAzioneMessaggio, TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { TALOS_SORGENTE_STREAMING, type TalosSorgenteStreaming } from '@/lib/chat/sorgenteStreaming'
import { TALOS_CLASSE_COLONNA_CHAT } from '@/lib/chat/colonnaChat'
import { shareTalosMessageMarkdown } from '@/lib/chat/messageShare'
import { talosMessaggioMostrato } from '@/lib/chat/testoMostrato'
import { offriAltroModello } from '@/lib/chat/altroModello'
import { talosClienteR4, type TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'
import { apriPonteRemoto } from '@/lib/remoto/sessioneRemota'
import { nativoFileRemoti } from '@/services/nativeFileRemoti'
import { PERCORSO_OFFERTE_FILE, idValidoDelPc } from '@/lib/remoto/ponteRemotoR4'
import { tieniInVistaR4 } from '@/lib/harness/r4/usoR4'
import { fraseDelConsenso } from '@/lib/remoto/consensoDelPc'
import { fraseErroreRemoto } from '@/lib/remoto/frasiRemoto'
import { ponteDifferito } from '@/lib/remoto/ponteDifferito'
import type { ScaricaDalPc } from '@/composables/useFileDelPcSulDispositivo'
import { leggiModelliDelPc, type ModelliDelPc } from '@/lib/remoto/modelliDelPc'
import { pluginRemoto } from '@/lib/remoto/pluginRemoto'
import { talosPrefersReducedMotion } from '@/composables/useTalosDrawerSpring'
import { carteAperteR4, creaSegnaleVista } from '@/lib/remoto/cartaVista'
import { TALOS_APPROVAZIONI_R4, ripresaDellaCartaR4 } from '@/lib/harness/r4/approvazioniPonte'
import { annulloSenzaCartaR4 } from '@/lib/harness/r4/senzaCartaR4'
import { talosR4Pronto } from '@/lib/harness/terminalePonte'
import { ROTTA_RIPIEGO_R4 } from '@/lib/harness/r4/sceltaCodiceR4'
import { ricordaSessioneAperta } from '@/lib/harness/r4/ultimaSessioneAperta'
import { resolveTalosDictationLanguageTag, talosRilevamentoAcceso } from '@/lib/dictationPolicy'
import { useConversazioneR4, type ErroreR4 } from '@/composables/useConversazioneR4'
import { avvisoImpostazioneRifiutataR4 } from '@/lib/harness/r4/avvisoImpostazioneR4'
import { createTalosChatLiveEdge } from '@/composables/useTalosChatLiveEdge'
import { useTalosTabletLayout } from '@/composables/useTalosTabletLayout'
import { talosTabletStationParent } from '@/lib/tabletLayout'
import { talosCambiSessioniR4 } from '@/lib/harness/r4/avvisiSessioniR4'
import { talosDictationFallbackKey, useTalosMobileDictation } from '@/composables/useTalosMobileDictation'
import { useTalosSpeech } from '@/composables/useTalosSpeech'
import { useSettingsStore } from '@/stores/settings'
import { useChatController } from '@/stores/chatController'
import { getProviderKey, hasProviderKey } from '@/services/secureKeyStore'
import { leggiLaChiave } from '@/lib/chat/providers/letturaChiave'
import { fornitoreDelTelefonoR4, fornitoriConChiaveR4, nomeAScermoDelFornitore, profiliDelNucleoR4 } from '@/lib/harness/r4/fornitoriR4'
import { clampMobileEffortFor } from '@/lib/mobileEffort'
import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import {
    FONTE_LOCALE_OSPITE_R4, FORNITORI_DEL_CODICE_R4, MINIMO_ACCESSO_CHATGPT_R4_MS, fornitoreDelModelloR4, livelloDelRagionamentoR4, livelloSceltoR4, messaggioErroreModelloR4,
    modelloR4DelProfilo, nomeLocaleValidoR4, profiloDelModelloR4, ragionamentoR4, sincronizzaFornitoreR4, spingiAccessoChatgptR4, spingiAccessoLocaleR4,
} from '@/lib/harness/r4/modelloR4'
import { TALOS_CODICE_MIN_CONTEXT_TOKENS } from '@/lib/models/localContextPolicy'
import { useTalosMobileToasts } from '@/stores/toasts'
import type { TalosSorgenteEsportazione } from '@/lib/chat/sorgenteEsportazione'
import type { FormatoEsportazioneR4 } from '@/lib/harness/r4/trascrizioneR4'
import { Button } from '@/components/ui/button'
import { useAllegatiR4 } from '@/composables/useAllegatiR4'
import { useTalosCarteVive, useTalosEntrataPannello } from '@/composables/talosMovimenti'
import { useTalosPannelloLaterale } from '@/composables/useTalosPannelloLaterale'
import { clienteConFotoR4, FERMO_PER_LA_SCELTA, sorvegliaSceltaFotoR4 } from '@/lib/harness/r4/fotoDellaStoriaR4'
import { useBozzaCodiceR4 } from '@/composables/useBozzaCodiceR4'
import { TALOS_BYTE_IMMAGINE } from '@/lib/chat/byteImmagine'
import { bollaDaInviareR4, testoPerIlModelloR4 } from '@/lib/harness/r4/allegatiR4'
import { TALOS_MOBILE_PROVIDERS } from '@/lib/mobileProviders'
import { talosSegnaleAggiornamento } from '@/lib/updates/segnaleAggiornamento'
import { annotaOraDelPc, dimenticaScartoDelPc, oraSulDispositivo, scartoDelPc } from '@/lib/remoto/scartoOrologioPc'
// la domanda sul consenso è quella della chat (`App.vue`), caricata solo quando serve
const TalosMobileImageConsent = defineAsyncComponent(() => import('@/components/chat/TalosMobileImageConsent.vue'))

const { t, tTesto, locale } = useTalosI18n()
const route = useRoute()
/**
 * ⛔ R-M4 (controllo remoto, 20/10/2026): la stessa schermata sulla sessione di un PC accoppiato (`/computer/:pcId/codice/:id?`), col
 * ponte remoto (`lib/remoto/ponteRemotoR4.ts`) al posto del client del r4 del telefono. In remoto non si spinge MAI al PC una chiave,
 * l'accesso ChatGPT o il motore locale del telefono (`codiceR4Remoto.test.ts` REM-02): le guardie stanno nelle tre `sincronizza*`.
 */
const pcRemoto = typeof route.params.pcId === 'string' && route.params.pcId ? route.params.pcId : null
/** R-M4 (owner 20/10/2026 «fra le cartelle ammesse»): la cartella del PC, per id, di una sessione nuova scelta dal dettaglio del computer. */
let cartellaRemota = pcRemoto && idValidoDelPc(route.query?.cartella) ? route.query.cartella as string : null
let ponteRemoto: TalosR4ClientePonte | null = null
let chiudiPonteRemoto: (() => Promise<void>) | null = null
let segnaVistaRemota: ((sessionId: string) => Promise<void>) | null = null
const clienteR4 = (): TalosR4ClientePonte => ponteRemoto ?? talosClienteR4()
const durante = creaMessaggiDuranteIlLavoroR4(clienteR4) // riga 316: «Messaggi mentre TALOS lavora»
/**
 * ⛔ RA-11 (revisione avversariale R-M4, 21/10/2026; regola «no fake feature», deciso: «Solo dal computer»): in remoto ciò che il PC
 * rifiuta al telefono (allegati, esporta, condividi, albero dei file, fidare un hook, azioni sui processi) si vede spento col
 * perché, invece di offrirlo e fallire. Vuoto in locale: i componenti restano come prima.
 */
const soloDalPc = computed(() => (pcRemoto ? t('computer.onlyFromPc') : ''))
/**
 * R5.13 F3 (Desktop 25/10): un PC senza scambio di file (`file.offers` sconosciuta, o il canale che la rifiuta) spegne il «+» col
 * perché in parole, mai un «+» acceso che non porta da nessuna parte. Un PC che non risponde ora non spegne nulla: l'invio va in pausa.
 */
const scambioFileAssente = ref(false)
const CODICI_SENZA_SCAMBIO = new Set(['UNKNOWN_OPERATION', 'REMOTE_UNAVAILABLE', 'NOT_ALLOWED_REMOTELY'])
async function verificaScambioFile(ponte: TalosR4ClientePonte): Promise<void> {
    try {
        const r = await ponte.richiesta({ metodo: 'GET', percorso: PERCORSO_OFFERTE_FILE })
        const codice = (JSON.parse(r.corpo) as { error?: { code?: unknown } } | null)?.error?.code
        scambioFileAssente.value = r.stato >= 400 && typeof codice === 'string' && CODICI_SENZA_SCAMBIO.has(codice)
    } catch { /* il canale caduto non dice nulla del PC */ }
}
/** La rotta di una sessione: quella del Codice, o quella del PC in remoto. */
const rottaDellaSessione = (id?: string | null) => (pcRemoto
    ? { name: 'computer-codice' as const, params: { pcId: pcRemoto, ...(id ? { id } : {}) } }
    : { name: 'codice-r4' as const, ...(id ? { params: { id } } : {}) })
const router = useRouter()
const tabletLayout = useTalosTabletLayout()
/**
 * La ← fa quello che fa Indietro di sistema (`stationParent` di App.vue): sul telefono l'elenco delle sessioni (ELENCO-R4, 18/10);
 * sul tablet l'elenco sta nella colonna e `/harness` riaprirebbe l'ultima sessione (TAB-INDIETRO-01), quindi si esce verso la chat.
 */
function indietro(): void {
    // RA-10 (21/10/2026) mandava al computer perché «harness» era l'elenco del solo telefono. D-MOCK-4 (24/10, mockup del 23/10):
    // la lista del Codice ha anche le sessioni del PC e ricorda il filtro «Dove» (`doveDelCodice.ts`), quindi anche in remoto si torna lì
    void router.push(talosTabletStationParent(tabletLayout.isTablet.value, { name: 'harness' }) ?? { name: 'chat' })
}
/**
 * REV-ELENCO-09 (review avversariale v0.1.42): sul tablet la colonna rinomina o elimina la sessione aperta qui. Rinominata, il titolo
 * cambia; eliminata, si apre la bozza invece di restare su una conversazione che non esiste più.
 */
watch(() => talosCambiSessioniR4.value.n, () => {
    const cambio = talosCambiSessioniR4.value
    const conv = conversazione.value
    if (!conv || !cambio.id || cambio.id !== conv.sessioneId.value) return
    if (cambio.eliminata) void router.replace(rottaDellaSessione())
    else if (cambio.nome) {
        conv.titolo.value = cambio.nome
        // la colonna l'ha appena rinominata: la sessione c'è, quindi un avviso «non trovata» rimasto da prima se ne va (prova CLI 27/10)
        void conv.ritrovata()
    }
})
const settings = useSettingsStore()
const toasts = useTalosMobileToasts()

/** Solo ciò che r4 regge oggi: niente modifica, riprova, libreria, invia di nuovo, dettagli, elimina. */
const AZIONI_DEL_CODICE_R4: readonly TalosAzioneMessaggio[] = ['riutilizza', 'condividi']

const fase = ref<'avvio' | 'pronta' | 'assente'>('avvio')
/**
 * ⛔ R2 delle righe in corso (owner 27/10/2026 «quella scritta avvio del codice non ti sembra estremamente brutta?», «nulla deve fare
 * sembrare la ui bloccata»; bozzetto approvato il 28/10, scena 1; `codiceR4Remoto.test.ts` COLL-01..07): aprendo una sessione del PC,
 * testata vera subito, «Mi collego a <PC>» coi secondi dall'apertura, «tentativo N» dal secondo; se il PC non risponde una carta sul
 * posto con Riprova e Torna al computer, mai più il ritorno da soli al dettaglio con un avviso volante.
 */
const collegamento = ref<{ stato: 'in-corso' | 'fallito', tentativo: number, dal: number, perche: string }>({ stato: 'in-corso', tentativo: 1, dal: Date.now(), perche: '' })
// il nome come lo dice la scheda del PC; senza elenco ancora letto, «Computer · bd74» (creare il negozio non chiama il plugin), e
// il nome vero appena l'elenco arriva (revisione del Desktop, 28/10: COLL-08)
const computerRemoti = pcRemoto ? useComputerRemoti() : null
const nomeDelPc = computed(() => (pcRemoto
    ? nomeECodice(computerRemoti?.elenco.value.find((pc) => pc.pcId === pcRemoto) ?? { pcId: pcRemoto, nome: null }, t('computer.unnamed'))
    : ''))
let collegaAlPc: (() => Promise<void>) | null = null
function riprovaIlCollegamento(): void {
    collegamento.value = { stato: 'in-corso', tentativo: collegamento.value.tentativo + 1, dal: Date.now(), perche: '' }
    void collegaAlPc?.()
}
function tornaAlComputer(): void {
    if (pcRemoto) void router.replace({ name: 'computer-item', params: { pcId: pcRemoto } })
}
const conversazione = shallowRef<ReturnType<typeof useConversazioneR4> | null>(null)
let scope = effectScope()
let cartellaDiLavoro = ''
/**
 * ⛔ Owner 26/10 (allegati apribili): la cartella contro cui un chip assoluto si prova «dentro», nota prima del primo messaggio. Sul
 * PC resta null: il percorso assoluto del PC non arriva mai al dispositivo, si aprono i relativi (`allegati/<nome>`).
 */
const radiceAllegati = ref<string | null>(null)
/** La rotta remota contiene un identificativo opaco. Il solo nome sempre disponibile è quello del PC. */
const destinazione = computed(() => {
    if (pcRemoto) return nomeDelPc.value
    const radice = conversazione.value?.cartelle?.value?.radice ?? radiceAllegati.value
    const cartella = radice?.split(/[\\/]/u).filter(Boolean).pop()
    return [t('agentTools.groups.device'), cartella].filter(Boolean).join(' / ')
})
/**
 * ⛔ D-0145-6(b): le ore di una sessione del PC sull'orologio del dispositivo. Una funzione NUOVA a ogni scarto nuovo: la lista dei
 * messaggi la tiene nel `v-memo`, così le righe già disegnate si ridicono quando lo scarto arriva.
 */
const oraMostrata = computed(() => {
    const scarto = scartoDelPc(pcRemoto)
    return scarto ? (iso: string) => oraSulDispositivo(iso, scarto) : undefined
})
/**
 * ⛔ Sul PC le rotte dell'albero sono rifiutate dal ponte (`soloDalPc`: la scheda File dice «si sfogliano dal computer»), quindi il
 * chip non passa di lì: si apre col foglio dell'anteprima, che legge dal PC in sola lettura (`ponte.anteprimaFile`: `file.list` +
 * `file.read`, revisione del Desktop 26/10, provato sul Pad con ordini-dal-pad-2.csv).
 */
const percorsoDaAprire = (percorso: string): string | null => {
    // sul PC: solo i relativi (il PC non manda mai il suo percorso assoluto); il file si trova poi per nome fra gli allegati
    if (pcRemoto) return percorsoApribileR4(percorso, null)
    // in locale la radice e la base arrivano col giro (r4 7d1d3d7dd); prima di un giro vale la cartella di lavoro
    const cartelle = conversazione.value?.cartelle.value ?? null
    return percorsoApribileR4(percorso, cartelle?.radice ?? radiceAllegati.value, cartelle?.base ?? null)
}
/**
 * ⛔ Allegati apribili, sessione del PC (revisione del Desktop 26/10): il ponte remoto non dà l'albero, ma `file.list` + `file.read`
 * leggono l'allegato in sola lettura (`ponte.anteprimaFile`); il foglio è quello della chat. In locale: la scheda File, come la Review.
 */
const allegatoDalPc = shallowRef<{ nome: string; percorso: string } | null>(null)
function apriAllegatoDellaPersona(percorso: string): void {
    if (!pcRemoto) { apriFileDallaRevisione(percorso); return }
    const nome = percorso.split('/').pop() ?? percorso
    allegatoDalPc.value = { nome, percorso }
}
function caricaAllegatoDalPc(nome: string) {
    return () => {
        const sessionId = conversazione.value?.sessioneId.value
        const anteprima = ponteRemoto?.anteprimaFile
        if (!sessionId || !anteprima) return Promise.resolve({ esito: 'non-mostrabile' as const })
        return anteprima({ sessionId, nome })
    }
}
/** ⛔ Owner 30/12 («Sì, salva e condividi»): il file intero sul dispositivo; solo nell'app, dove si può tenere. */
function scaricaAllegatoDalPc(nome: string): ScaricaDalPc | undefined {
    const scarica = nativoFileRemoti() ? ponteRemoto?.scaricaFile : undefined
    return scarica && ((o) => scarica({ sessionId: conversazione.value?.sessioneId.value ?? '', nome, ...o }))
}
/** Riga 319, 1b: il testo resta sul disco finché il PC non dà la ricevuta. */
const bozza = useBozzaCodiceR4(t, pcRemoto)
const prompt = bozza.prompt
/** K3-C2/K3-C3a: i fogli dell'header. */
const foglio = ref<'albero' | 'hook' | 'comandi' | 'rinomina' | 'doctor' | 'esporta' | 'modo' | 'ferma-tutto' | null>(null)
/**
 * K3-C3b-1 (owner 15/10: «Foglio sul telefono, colonna sul tablet»): ▤ apre il pannello, foglio o colonna a destra della conversazione.
 * ⛔ K3-PAN840 (owner 15/10 sera: «Foglio se il Codice è stretto»): si decide dallo spazio VERO del Codice, non dalla finestra. Sul Pad
 * in verticale la finestra ha 914 px ma il Codice 654 (la barra laterale): con la colonna il campo del compositore scendeva a 109 px.
 * Colonna da 840 px (Android, window size classes «expanded» e canonical layouts: il pannello di supporto accanto solo lì), foglio
 * sotto. La riga si misura con un ResizeObserver: rotazione, barra laterale aperta o chiusa.
 */
const pannelloAperto = ref(false)
const LARGHEZZA_COLONNA_PANNELLO = 840
const riga = ref<HTMLDivElement | null>(null)
const largo = ref(false)
/**
 * K3-TERM T4 (owner 16/10, «Come il Codice vecchio»): con il Codice largo «Chat · Terminale» sono schede nella testata, con il Codice
 * stretto (fino a 780 px, `.mobile-nav` del Codice vecchio) una barra in basso sotto il compositore. Stessa misura della riga.
 */
const visteInTestata = ref(false)
const idViste = useId()
provide(chiaveIdViste, idViste)
const misuraLaRiga = () => {
    const larghezza = riga.value?.getBoundingClientRect().width ?? 0
    largo.value = larghezza >= LARGHEZZA_COLONNA_PANNELLO
    const inTestata = larghezza > LARGHEZZA_VISTE_IN_TESTATA
    if (visteInTestata.value === inTestata) return
    const id = `${idViste}-vista-${vista.value}`
    const avevaFuoco = document.activeElement?.id === id
    visteInTestata.value = inTestata
    if (avevaFuoco) void nextTick(() => document.getElementById(id)?.focus({ preventScroll: true }))
}
/** K3-TERM T3: la vista. Il Terminale si monta la prima volta che lo si apre e poi resta vivo (la shell non si stacca cambiando vista). */
const vista = ref<VistaCodiceR4>('chat')
const terminaleMontato = ref(false)
function scegliVista(v: VistaCodiceR4): void {
    vista.value = v
    if (v === 'terminale') terminaleMontato.value = true
}
/** Con la tastiera aperta la barra delle viste si nasconde: resta lo spazio per il terminale e la sua barra dei tasti. */
const tastieraAperta = ref(false)
const ascoltiTastiera: PluginListenerHandle[] = []
let montata = true
async function ascoltaTastiera(): Promise<void> {
    const registrazioni = [
        () => Keyboard.addListener('keyboardWillShow', () => { tastieraAperta.value = true }),
        () => Keyboard.addListener('keyboardWillHide', () => { tastieraAperta.value = false }),
    ]
    for (const registra of registrazioni) {
        try {
            const h = await registra()
            if (montata) ascoltiTastiera.push(h)
            else await h.remove()
        } catch { /* nel browser non c'è: la barra resta */ }
    }
}
let osservatoreRiga: ResizeObserver | null = null
watch(riga, (el) => {
    osservatoreRiga?.disconnect()
    osservatoreRiga = null
    if (!el) return
    if (typeof ResizeObserver === 'function') {
        osservatoreRiga = new ResizeObserver(misuraLaRiga)
        osservatoreRiga.observe(el)
    }
    misuraLaRiga()
}, { flush: 'post' })
/** A ogni giro finito il pannello rilegge politica di compattazione e riuso della cache. */
const giriFiniti = computed(() => conversazione.value?.pannello.value.giri.filter((g) => !g.tu && !g.inCorso).length ?? 0)

/*
 * ⛔ «Ferma tutto» e «Stop anche a chat ferma» (owner 29/10/2026; scheda `mockup/ferma-tutto/pezzi/SCHEDA-DI-CONSEGNA.md`, voci 1, 3, 5, 7;
 * contratto `CONTRATTO-FERMA-TUTTE-2026-10-29.md` §3 e §6). Gli agenti vivi della conversazione (il numero del contratto, tutto
 * l'albero), anche col pannello chiuso: `useAgentiViviR4`, con le sorgenti del pannello. Lo Stop passa da `decidiStopR4`:
 *   · senza agenti vivi: immediato, come oggi (`{}`);
 *   · chat al lavoro con agenti e «chiedi»: il foglio delle due scelte (il numero è quello del tocco, come nel mockup);
 *   · con la scelta ricordata: parte da sola (`figlie: 'tutte' | 'nessuna'`);
 *   · a chat FERMA con agenti: lo Stop resta al posto dell'Invio a campo vuoto e li ferma subito (`figlie: 'tutte'`), senza foglio.
 * Dopo uno Stop gli agenti si rileggono. Il Codice di oggi su `/harness` non passa di qui (G5).
 */
const agentiVivi = useAgentiViviR4({
    radice: () => conversazione.value?.sessioneId.value ?? null,
    inDiretta: () => conversazione.value?.pannello.value.agentiInDiretta ?? [],
    caricaSessioni: () => conversazione.value?.sessioni() ?? Promise.resolve(null),
    caricaFigli: () => conversazione.value?.figli() ?? Promise.resolve(null),
    giriFiniti,
})
/*
 * 029 «TALOS misura il proprio consumo» (owner 16/12/2026): la riga sopra la casella e la scheda «Consumo» del pannello leggono la
 * rotta `/consumo` della sessione aperta, al cambio di sessione e a ogni giro finito. Solo l'ultima lettura conta.
 */
const consumo = ref<StatoConsumoR4>({ stato: 'caricamento' })
let letturaConsumo = 0
async function caricaConsumo(): Promise<void> {
    const conv = conversazione.value
    const mia = ++letturaConsumo
    if (!conv?.sessioneId.value) { consumo.value = { stato: 'nuova' }; return }
    const stato = await conv.consumoSessione()
    if (mia === letturaConsumo) consumo.value = stato
}
watch(() => [conversazione.value?.sessioneId.value ?? null, giriFiniti.value] as const, () => { void caricaConsumo() }, { immediate: true })
/** Un tocco sulla riga apre il pannello sulla scheda «Consumo»: lo stesso foglio sul telefono, la stessa colonna sul tablet. */
function apriConsumo(): void {
    memoriaPannello.value.scheda.value = 'consumo'
    pannelloAperto.value = true
}
const quanteNelFoglio = ref(0)
const pulsanteStop = computed(() => pulsanteStopR4({
    suR4: true, chatAlLavoro: sending.value, alLavoro: agentiVivi.quanti.value, conTesto: prompt.value.trim() !== '',
}))
/** La riga viva sopra il compositore: chat ferma, agenti al lavoro (anche dopo «Ferma solo la chat»). I secondi solo dopo 2 s (UI-110). */
const rigaAgenti = computed(() => fase.value === 'pronta' && !sending.value && agentiVivi.quanti.value > 0)
const sogliaRigaAgenti = useTalosSogliaSecondi({ attivo: () => rigaAgenti.value })
async function fermaConLaScelta(scelta: SceltaStopR4 | null): Promise<void> {
    const conv = conversazione.value
    if (!conv) return
    await (scelta ? conv.ferma(scelta) : conv.ferma())
    if (scelta === 'tutte') void agentiVivi.rileggi()
}
function suStop(): void {
    const d = decidiStopR4({
        suR4: true, alLavoro: agentiVivi.quanti.value, preferenza: settings.state.shell.stop_con_sotto_agenti, chatAlLavoro: sending.value,
    })
    if (d.tipo === 'immediato') void fermaConLaScelta(null)
    else if (d.tipo === 'chiedi') { quanteNelFoglio.value = d.quante; foglio.value = 'ferma-tutto' }
    else if (d.tipo === 'invia') void fermaConLaScelta(d.scelta)
    else if (d.tipo === 'agenti') void fermaConLaScelta('tutte')
}
/** Una scelta nel foglio la manda subito; con «Ricorda la scelta» diventa la preferenza del dispositivo (le Impostazioni la cambiano). */
function scegliFermaTutto(scelta: SceltaStopR4, ricorda: boolean): void {
    foglio.value = null
    const attuale = settings.state.shell.stop_con_sotto_agenti
    const dopo = preferenzaDopoLaSceltaR4(attuale, scelta, ricorda)
    if (dopo !== attuale) void settings.setShell({ stop_con_sotto_agenti: dopo })
    void fermaConLaScelta(scelta)
}
/** «Ferma» nella scheda Agenti (owner 29/10 notte): lo Stop di UNA figlia; dopo, anche la schermata rilegge i suoi agenti. */
async function fermaFiglia(id: string): Promise<{ ok: true } | { ok: false; messaggio: string | null }> {
    const conv = conversazione.value
    if (!conv) return { ok: false, messaggio: null }
    const esito = await conv.fermaFiglia(id)
    void agentiVivi.rileggi()
    return esito
}
const composer = ref<InstanceType<typeof TalosMobileComposer> | null>(null)
offriAltroModello(() => composer.value?.openModelPicker(), () => conversazione.value?.modello.value ?? null)
const scorrimento = ref<HTMLDivElement | null>(null)
const dock = ref<HTMLDivElement | null>(null)

/** I codici del piano con una frase del telefono (`models.chatgptErrors`, EN+IT): gli stessi della chat, più quelli del custode. */
const FRASI_DEL_PIANO: ReadonlySet<string> = new Set([
    'CHATGPT_LIMITE_DEL_PIANO', 'CHATGPT_PIANO_NON_AMMESSO', 'CHATGPT_RICHIESTA_NON_AMMESSA', 'CHATGPT_ACCESSO_NON_VALIDO', 'CHATGPT_PIANO_NON_ABILITATO',
    'CHATGPT_SERVIZIO_NON_DISPONIBILE', 'CHATGPT_ERRORE', 'CHATGPT_NON_COLLEGATO', 'CHATGPT_ACCESSO_SCADUTO', 'CHATGPT_RINNOVO_FALLITO', 'CHATGPT_RETE',
])
const messaggi = computed(() => conversazione.value?.messaggi.value ?? [])
const sending = computed(() => conversazione.value?.sorgente.sending.value ?? false)
// riga 19 (decisioni 198-199): ▷ Riprendi spento quando non c'è niente da riprendere; a giro in corso lo spegne già `occupato`
const nienteDaRiprendere = computed(() => !sending.value && conversazione.value?.riprendibile?.value === false)
const rinnovoAccesso = computed(() => conversazione.value?.rinnovoAccesso?.value ?? null) // riga 19 (116 C): la riga viva coi secondi, come il PC
// l'aggiornamento automatico non sale e non riavvia sopra un giro che lavora (owner 22/10, 1 e «Riavvia ora»)
watch(sending, (lavora) => { talosSegnaleAggiornamento.codiceAlLavoro = lavora }, { immediate: true })
onBeforeUnmount(() => { talosSegnaleAggiornamento.codiceAlLavoro = false; rilasciaModificheR4() })
const errore = computed(() => conversazione.value?.errore.value ?? null)
// K3-C Scelta del modello: i rifiuti legati al modello (la chiave che manca, il nome, il livello) con le parole del desktop
// ⛔ CHATGPT NEL CODICE: i codici del piano che il telefono dice già (la chat, «Modelli, sotto OpenAI») con le parole della chat;
// gli altri (quelli di r4: custode, rotte) col dizionario del desktop
/** I guasti del canale verso il PC (`sessioneRemota.ts`, il nativo) che il ponte differito riporta nella busta. */
// REMOTE_STORE_BUSY (revisione del blocco 10, F-R1): il PC è occupato, la frase del controllo remoto e non quella inglese del server
const CODICI_DEL_CANALE = new Set(['CONNECT_FAILED', 'NOT_PAIRED', 'REVOKED', 'DISCONNECTED', 'REMOTE_STORE_BUSY'])
const testoErrore = computed(() => (errore.value ? fraseDellErrore(errore.value) : ''))
/** La frase di un rifiuto, la stessa per la riga della conversazione e per l'avviso di un'impostazione rifiutata. */
function fraseDellErrore(e: ErroreR4): string {
    // ⛔ D-RM4-8 (revisione avversariale R-M4, 21/10/2026): in remoto la chiave che manca è quella del COMPUTER, e si collega dal PC
    // («dalle impostazioni dei fornitori» sul telefono si leggeva come le impostazioni del telefono); in locale la frase del desktop
    const { code, reason, params } = e
    // D-MOCK-11: il consenso della cartella, con le parole del dispositivo (`computer.consent.*`)
    const fraseConsenso = pcRemoto ? fraseDelConsenso(e) : null
    if (fraseConsenso) return t(fraseConsenso)
    // D-MOCK-16: il canale verso il PC non si è aperto (ponte differito): la frase del controllo remoto, non quella di r4
    if (pcRemoto && CODICI_DEL_CANALE.has(code)) return t(fraseErroreRemoto(code) ?? 'computer.errors.unreachable')
    // PROVIDER_KEY_MISSING (r4 1c547775e, senza il nome del fornitore): la stessa frase del PC, decisione del Desktop 27/10
    if (pcRemoto && code === 'PROVIDER_KEY_MISSING') return t('computer.keyMissingOnPc')
    if (pcRemoto && code === 'CONFIG_INVALID' && (reason === 'provider-key-missing' || reason === 'provider-key-missing-named')) {
        return typeof params?.provider === 'string' && params.provider ? tTesto('computer.keyMissingOnPcNamed', { provider: params.provider }) : t('computer.keyMissingOnPc')
    }
    // ⛔ RA-08: le frasi del piano del TELEFONO («Modelli, sotto OpenAI») non valgono per il PC, che ha le sue (il dizionario del desktop)
    return !pcRemoto && FRASI_DEL_PIANO.has(code) ? t(`models.chatgptErrors.${code}`) : messaggioErroreModelloR4(e, locale.value)
}

/**
 * IMPOSTAZIONE-RIFIUTATA (Pad, 27/10/2026; mockup approvato dal Desktop): il modello o il ragionamento rifiutati dal PC finivano
 * nella riga della conversazione DIETRO il foglio aperto. Come il PC (`sincronizzaImpostazioniSessione`): un avviso sopra tutto (la
 * regione degli avvisi sta sopra i fogli), «Preferenza non salvata» col motivo; il valore resta quello di prima (cambia solo quando il PC
 * accetta). Il foglio resta aperto (owner 27/07: scegliere non lo chiude). Per il consenso l'avviso porta «Chiedi al computer».
 */
function avvisaImpostazioneRifiutata(e: ErroreR4): void {
    const consenso = pcRemoto && e.code === 'CONSENT_REQUIRED'
    toasts.push({
        message: avvisoImpostazioneRifiutataR4(fraseDellErrore(e), locale.value),
        ...(consenso ? { action: { label: t('computer.consent.ask'), run: () => {
            // la carta «Conferma sul computer» nasce nella conversazione: col foglio dei modelli aperto restava dietro (Pad, 27/10, vc313)
            void composer.value?.closeModelPicker()
            void conversazione.value?.chiediConsenso()
        } } } : { durationMs: 8000 }),
    })
}

/*
 * ⛔ D-MOCK-11 (dal vivo, 24/10/2026; contratto R5.12, parte 1, punti 2-3), solo sul PC: «Conferma sul computer» mentre la persona
 * risponde sul PC; dopo `CONSENT_REQUIRED` «Chiedi al PC», e su «Consenti» la bozza del compositore parte; dopo «Il PC non ha
 * risposto» «Riprova» (una sessione nuova si rimanda intera: il PC aveva buttato il messaggio con la richiesta).
 */
const attesaConsenso = computed(() => (pcRemoto ? conversazione.value?.attesaConsenso.value ?? null : null))
/**
 * GFR-12: il guardiano del flusso si è arreso; la riga d'errore offre «Riconnetti» (non per una sessione interrotta sul PC, BST-03).
 * Altre azioni azzerano `errore` (compatta, riprendi, consenso): la riga resta, con la frase del PC, finché il collegamento è perso. */
const riconnettibile = computed(() => conversazione.value?.riconnettibile.value === true)
const testoRigaErrore = computed(() => testoErrore.value
    || (riconnettibile.value ? fraseDellErrore({ code: 'OPERATION_FAILED', reason: 'timeout', message: 'The computer did not answer in time.' }) : ''))
const azioneConsenso = computed<'chiedi' | 'riprova' | null>(() => {
    if (!pcRemoto || !errore.value) return null
    if (errore.value.code === 'CONSENT_REQUIRED' && conversazione.value?.consensoDaChiedere.value) return 'chiedi'
    return errore.value.code === 'CONSENT_EXPIRED' ? 'riprova' : null
})
/**
 * ⛔ D-F3-1 (dal Pad, 25/10; Desktop: «il tocco esplicito, come l'invio»): un file fermato dal consenso del PC alza la stessa riga.
 * Il consenso nato da un allegato non manda il messaggio: su «Consentita» ripartono solo i file fermati.
 */
let consensoDaAllegato = false
function consensoPerUnAllegato(guasto: { code: string; message: string; reason?: string; params?: Record<string, unknown> }): void {
    const conv = conversazione.value
    if (!pcRemoto || !conv?.sessioneId.value) return
    consensoDaAllegato = true
    conv.errore.value = guasto
}
async function chiediAlPc(): Promise<void> {
    const conv = conversazione.value
    if (!conv) return
    if (!conv.sessioneId.value) { await invia(); return } // sessione nuova: il PC chiede di nuovo all'avvio
    const soloAllegati = consensoDaAllegato
    const esito = await conv.chiediConsenso()
    // dal Pad (25/10): «Il PC non ha risposto» e «Riprova» restano del consenso nato dall'allegato; si chiude solo con un sì o un no
    if (esito === 'consentita' || esito === 'negata') consensoDaAllegato = false
    if (esito !== 'consentita') return
    await allegati.riprovaDopoConsenso()
    if (!soloAllegati && (prompt.value.trim() || allegati.pronte().voci.length)) await invia()
}

/*
 * ⛔ K3 piano (ledger `LEDGER-K3-PIANO-2026-10-17.md`; owner 17/10 «Nel piede del compositore»): la pillola del permesso accanto al
 * modello dice ciò che passa senza chiedere (`riassuntoSenzaChiedere`, `chat-foot.js:134` del desktop r4 @ 701c6c0d2), in Piano «Piano:
 * solo lettura», e apre il foglio del modo e del permesso. Senza sessione il permesso è quello che r4 darà alla prima richiesta,
 * `Workspace write` (`session-registry.mjs:7203`), finché la persona non ne sceglie un altro dal foglio.
 */
const PERMESSO_DI_SERIE_R4 = 'Workspace write'
const modalita = computed(() => conversazione.value?.modalita.value ?? 'normale')
const permessoVisto = computed(() => conversazione.value?.politica.value.permessi ?? (conversazione.value?.sessioneId.value ? null : PERMESSO_DI_SERIE_R4))
const riassuntoPermesso = computed(() => riassuntoSenzaChiedereR4(permessoVisto.value, conversazione.value?.politica.value.perAttrezzo ?? {}, { modalitaOperativa: modalita.value }, locale.value))
const tonoPermesso = computed(() => tonoPermessoR4(permessoVisto.value))
/* J3 (24/10/2026; owner, confermata dal Desktop): nella pillola il NOME BREVE del livello (desktop `chipDelPermesso` @ c6d1cbff2); la
   frase di C1 («Senza chiedere: …») apre il suggerimento. Il foglio del modo tiene il riassunto intero (`riassuntoPermesso`). */
const chipPermesso = computed(() => chipDelPermessoR4(permessoVisto.value, conversazione.value?.politica.value.perAttrezzo ?? {}, { modalitaOperativa: modalita.value }, locale.value))
const nomePillolaPermesso = computed(() => [chipPermesso.value.testo, ...chipPermesso.value.suggerimento.split('\n')].join('. '))
const scegliModo = (m: 'normale' | 'piano') => conversazione.value?.impostaModo(m) ?? Promise.resolve({ ok: false as const, messaggio: '' })
const scegliPermesso = (p: string) => conversazione.value?.impostaPermesso(p) ?? Promise.resolve({ ok: false as const, messaggio: '' })
// K3 Coordinazione: lo stato della catena e l'interruttore (fermo senza sessione e in un agente delegato)
const coordinazione = computed(() => ({ ...(conversazione.value?.coordinazione.value ?? { accesa: false, delega: false, conosciuta: true }), sessione: Boolean(conversazione.value?.sessioneId.value) }))
const scegliCoordinazione = (accesa: boolean) => conversazione.value?.impostaCoordinazione(accesa) ?? Promise.resolve({ ok: false as const, messaggio: '' })
/** La fascia «Piano attivo dal prossimo giro» (`PlanModeReadyNotice`): il modello ha chiesto il Piano, il giro che lo usa non è partito. */
const pianoRichiesto = computed(() => conversazione.value?.pianoRichiesto.value === true && modalita.value === 'piano')
/*
 * ⭐ D-MO-12 (ledger `LEDGER-RIGA-VIVA-CODICE-2026-10-21.md`): la riga viva del riassunto che il giro aspetta, sopra il compositore
 * (decisione dell'owner 21/10). Salta e Ferma solo per il riassunto dentro un giro: quello chiesto a mano non ha un giro da fermare.
 */
const rigaViva = computed(() => conversazione.value?.rigaViva.value ?? null)
// revisione avversaria (1): «a mano» lo sa chi l'ha chiesta (il controllore), non il motivo dell'ultimo passo
const rigaVivaConAzioni = computed(() => conversazione.value?.rigaVivaAMano.value !== true)
const saltando = ref(false)
async function saltaRiassunto(): Promise<void> {
    if (saltando.value) return
    saltando.value = true
    const esito = await conversazione.value?.saltaRiassunto()
    // saltato: la riga si chiude da sé alla fine del riassunto; altrimenti il pulsante torna e la persona sa perché
    if (esito?.saltato !== true) {
        saltando.value = false
        toasts.push({ message: t(esito ? 'chat.compaction.live.nothingToSkip' : 'chat.compaction.live.skipFailed'), durationMs: 4000 })
    }
}
// revisione avversaria (7): un riassunto NUOVO riaccende Salta anche se fine e inizio sono arrivati nello stesso pezzo del flusso
watch(rigaViva, (riga, prima) => { if (!riga || (riga.tipo === 'inizio' && riga !== prima)) saltando.value = false })
// revisione avversaria (5): un annullo solo per separatore anche a tocchi ravvicinati; il rifiuto lo dice la riga d'errore, una volta
const annulliInVolo = new Set<string>()
async function annullaCompattazione(at: string): Promise<void> {
    if (annulliInVolo.has(at)) return
    annulliInVolo.add(at)
    try {
        await conversazione.value?.annullaCompattazione(at)
    } finally {
        annulliInVolo.delete(at)
    }
}
/**
 * L'avviso «Il piano è stato aggiornato (revisione n)» (`mostraAvvisoPiano`, `legacy/app.js:23787`): la carta del piano resta dov'è e
 * si aggiorna; dal vivo, se è fuori vista, questa riga porta lì. Si spegne quando la carta è in vista per almeno il 60 %: l'osservatore
 * si aggancia al primo scorrimento (un controllo subito cadrebbe prima del disegno del testo che arriva).
 */
const avvisoPiano = ref<{ planId: string; revision: number } | null>(null)
let osservatorePiano: IntersectionObserver | null = null
const cartaDelPiano = (planId: string) => scorrimento.value?.querySelector<HTMLElement>(`[data-piano-id=${JSON.stringify(planId)}]`) ?? null
function chiudiAvvisoPiano(): void {
    osservatorePiano?.disconnect()
    osservatorePiano = null
    avvisoPiano.value = null
}
function osservaCartaDelPiano(): void {
    osservatorePiano?.disconnect()
    osservatorePiano = null
    const avviso = avvisoPiano.value
    const contenitore = scorrimento.value
    if (!avviso || !contenitore || typeof IntersectionObserver !== 'function') return
    const osservatore = new IntersectionObserver((voci) => { if (voci.some((v) => v.intersectionRatio >= 0.6)) chiudiAvvisoPiano() }, { root: contenitore, threshold: [0.6] })
    osservatorePiano = osservatore
    contenitore.addEventListener('scroll', () => {
        const carta = cartaDelPiano(avviso.planId)
        if (osservatorePiano === osservatore && carta) osservatore.observe(carta)
    }, { once: true, passive: true })
}
function vaiAlPiano(): void {
    const carta = avvisoPiano.value ? cartaDelPiano(avvisoPiano.value.planId) : null
    chiudiAvvisoPiano()
    if (!carta) return
    bordoVivo.followLive.value = false // la persona naviga: il bordo vivo non la riporta giù
    carta.scrollIntoView({ block: 'center', behavior: 'auto' })
    carta.focus({ preventScroll: true })
}
watch(() => conversazione.value?.revisioneDalVivo.value ?? null, (r) => {
    if (!r) return
    avvisoPiano.value = { planId: r.planId, revision: r.revision }
    void nextTick(osservaCartaDelPiano)
})
onBeforeUnmount(chiudiAvvisoPiano)
// ⛔ RA-05 (revisione avversaria 21/10/2026): uscendo mentre il canale si apre, `chiudiPonteRemoto` non c'era ancora: il canale (e poi
// la sessione col suo flusso) restavano accesi fino alla chiusura dell'app. Ora si segna l'uscita e chi apre dopo chiude subito.
let smontata = false
onBeforeUnmount(() => { smontata = true; void chiudiPonteRemoto?.() })
// The engine of the phone does not rest while this screen is in view; the session of a PC has nothing to do with it.
if (!pcRemoto) onBeforeUnmount(tieniInVistaR4())

/*
 * ⛔ R-M5a, `device.seen` (contratto col Desktop del 21/10/2026, `cartaVista.ts`): solo nel Codice di un PC. Una carta aperta sullo
 * schermo, con l'app visibile, si conferma al PC (che allora non sveglia per lei) e la sua notifica, se c'era, si toglie dalla tendina.
 */
const segnaleVista = pcRemoto ? creaSegnaleVista({
    invia: async (sessionId, carte) => {
        // D-RM5-4: prima il telefono (la notifica se ne va e la carta si ricorda vista), poi il PC (che può non rispondere)
        await pluginRemoto()?.svegliaVista?.({ pcId: pcRemoto, sessionId, carte }).catch(() => undefined)
        // revisione R-M5a bis (12): canale non ancora aperto = conferma non fatta (il segnale la ritenta)
        if (!segnaVistaRemota) throw Object.assign(new Error('DISCONNECTED'), { code: 'DISCONNECTED' })
        await segnaVistaRemota(sessionId)
    },
    visibile: () => document.visibilityState === 'visible',
}) : null
if (segnaleVista) {
    // revisione R-M5a bis (8): la chiave del watch in JSON (un requestId può contenere qualunque carattere)
    watch(() => [conversazione.value?.sessioneId.value ?? null, JSON.stringify(carteAperteR4(messaggi.value))] as const, ([id, carte]) => {
        segnaleVista.aggiorna(id, JSON.parse(carte) as string[])
    })
    const allaVisibilita = () => { if (document.visibilityState === 'visible') segnaleVista.tornataVisibile(); else segnaleVista.nascosta() }
    document.addEventListener('visibilitychange', allaVisibilita)
    onBeforeUnmount(() => document.removeEventListener('visibilitychange', allaVisibilita))
}

/** La coda in streaming della chat legge il giro di r4 (vedi `sorgenteStreaming.ts`). */
const sorgente: TalosSorgenteStreaming = {
    sending,
    testo: computed(() => conversazione.value?.sorgente.testo.value ?? ''),
    ragionamento: computed(() => conversazione.value?.sorgente.ragionamento.value ?? ''),
    confini: computed(() => conversazione.value?.sorgente.confini.value ?? []),
    attivi: computed(() => conversazione.value?.sorgente.attivi.value ?? []),
    inPausa: computed(() => conversazione.value?.sorgente.inPausa?.value === true),
    // R4: l'attesa della prima parola; «aspetto il computer» solo quando a lavorare è il PC
    attesa: computed(() => {
        const a = conversazione.value?.sorgente.attesa?.value ?? null
        return a ? { ...a, chi: pcRemoto ? 'computer' as const : null } : null
    }),
}
provide(TALOS_SORGENTE_STREAMING, sorgente)
/** R3 (bozzetto approvato il 28/10, scena 9): la linea caduta a metà giro, coi secondi dalla caduta; poi «Ricollegato» per 2 s. */
const ricollegamento = computed(() => conversazione.value?.ricollegamento.value ?? null)
const ricollegato = computed(() => conversazione.value?.ricollegato.value === true)
/** K3-AP1: la carta d'approvazione nella conversazione risponde a r4 da qui (politica della sessione e `POST /approve`). */
provide(TALOS_APPROVAZIONI_R4, {
    ...ripresaDellaCartaR4(() => conversazione.value),
    politica: () => conversazione.value?.politica.value ?? { permessi: null, perAttrezzo: {} },
    leggiPolitica: async () => { await conversazione.value?.leggiPolitica() },
    pcRemoto: () => pcRemoto !== null,
    rispondi: async (requestId, scelta, tipo, figlia, altroLavoroVisto) => (conversazione.value
        ? conversazione.value.rispondiApprovazione(requestId, scelta, tipo, figlia, altroLavoroVisto) : { ok: false, sempreNonSalvato: false }),
    // K3-AP2: la carta delle domande di TALOS
    rispondiDomanda: async (corpo, figlia) => (conversazione.value
        ? conversazione.value.rispondiDomanda(corpo, figlia) : { ok: false, stato: null, codice: null, messaggio: 'no session' }),
    /* K3 piano: la scelta sulla carta del piano. ⛔ Pad 17/10 (CPI-08): partita la scelta si torna in fondo, come un messaggio mandato
       dal compositore (SCR4-19): il campo della correzione apre la tastiera, la pagina scorre e il bordo vivo si staccava, così la
       revisione arrivava con la carta mezza sotto il compositore. */
    decidiPiano: async (corpo) => {
        if (!conversazione.value) return { ok: false, errore: null }
        const esito = await conversazione.value.decidiPiano(corpo)
        if (esito.ok) tornaInFondo()
        return esito
    },
    sessioneId: () => conversazione.value?.sessioneId.value ?? null,
    giroInCorso: () => (conversazione.value?.storiaFinita.value ? conversazione.value.inCorso.value !== null : null),
    // K3-AP3: il nome dell'agente sulla carta di una sotto-sessione la apre (dichiarata più sotto: si chiama solo al tocco)
    apriFiglia: (id) => apriDelega(id),
    annulloSenzaCarta: (idAnnulla) => {
        const id = conversazione.value?.sessioneId.value
        return id ? annulloSenzaCartaR4(clienteR4(), id, idAnnulla) : null
    },
})

const idDallaRotta = (): string | null => (typeof route.params.id === 'string' && route.params.id ? route.params.id : null)

/** Pad 16/10: la memoria del pannello ▤ (scheda, cartelle aperte, file scelti), una per sessione: la rotazione non la perde. */
const memoriaPannello = shallowRef(creaMemoriaPannelloR4())
/**
 * Il profilo che si sta aprendo per il Codice (Pad 22/10/2026: secondi senza un segno, la persona ritoccava). Lo dice la riga del
 * selettore; intanto né un'altra scelta né un invio partono (revisione avversaria 22/10, rilievo 5: l'invio aprirebbe il modello di
 * prima in gara). Appartiene alla sua sessione (rilievo 6): `aperturaCorrente` dice di quale scelta è il segno, e cambiare sessione lo
 * toglie.
 */
const modelloInApertura = ref<string | null>(null)
let aperturaCorrente = 0
/** Apre la conversazione di `id` (o una nuova). Quella di prima si chiude col suo scope: flusso chiuso, ascoltatori tolti. */
async function apriSessione(id: string | null): Promise<void> {
    aperturaCorrente += 1
    modelloInApertura.value = null
    rilasciaModificheR4(); scope.stop()
    scope = effectScope()
    bozza.apri(id)
    dettatura.dimenticaErrore() // l'avviso della dettatura era della sessione di prima (collaudo 0.1.53, giro 285)
    memoriaPannello.value = creaMemoriaPannelloR4()
    allegati.svuota()
    preparaLaFinestra(id !== null)
    conversazione.value = scope.run(() => useConversazioneR4({
        cliente: pcRemoto ? clienteR4() : clienteConFotoR4(clienteR4(), async (sessione) => sessione === conversazione.value?.sessioneId.value ? allegati.fermoDellaStoria() : null),
        cartella: cartellaDiLavoro, sessioneId: id, cartellaId: id ? null : cartellaRemota,
        // K3-C Scelta del modello (owner 16/10 «alla scelta e a ogni invio»): la chiave dell'app in r4 prima di ogni giro
        primaDiInviare: (modello) => sincronizzaFornitore(fornitoreDelModelloR4(modello), modello),
        // ⛔ CHATGPT NEL CODICE: r4 dice che il token del piano va rinnovato ⇒ il custode della chat rinnova (forzato) e si rispinge
        rinnovaAccesso: (_modello, forza = true) => sincronizzaChatgpt(forza),
        // IMPOSTAZIONE-RIFIUTATA: il modello o il ragionamento rifiutati dal PC, in un avviso sopra tutto (mai dietro il foglio)
        suImpostazioneRifiutata: avvisaImpostazioneRifiutata,
        // ⛔ D-0145-6(b): l'orologio del PC può essere sfasato; le sue ore dal vivo lo misurano, la riapertura lo rimisura
        ...(pcRemoto ? { suOraDalVivo: (ms: number) => annotaOraDelPc(pcRemoto, ms), suApertura: () => dimenticaScartoDelPc(pcRemoto) } : {}),
        // R4: l'ora del giro del PC sull'orologio del dispositivo, per i secondi dell'attesa della prima parola
        ...(pcRemoto ? { oraDelPc: (ms: number) => ms + scartoDelPc(pcRemoto) } : {}),
        // ⛔ e i suoi giri nel conto del piano, come la chat (`chatController` N15): una riga per richiesta, i token sulla prima
        suConsumo: ({ richieste, token }) => {
            // ⛔ RA-08 (revisione avversariale R-M4): i giri di una sessione del PC non sono del piano del TELEFONO
            if (pcRemoto || fornitoreDelModelloR4(conversazione.value?.modello.value) !== 'chatgpt') return
            void contoDelPiano().then((conto) => {
                for (let i = 0; i < Math.max(1, richieste); i += 1) conto.registra(i === 0 ? token : null)
            }).catch(() => undefined)
        },
    })) ?? null
    if (!id) await sceltaPerLaSessioneNuova()
    await conversazione.value?.apri()
}

onMounted(async () => {
    void ascoltaTastiera()
    if (!pcRemoto) void fornitoriConChiaveR4((id) => hasProviderKey(id), FORNITORI_DELLA_CHAT).then((c) => { fornitoriNuoviConChiave.value = c })
    if (pcRemoto) {
        // R-M4: una sessione che il PC ha già, o una nuova in una cartella scelta (Q2, owner 20/10). Mockup remoto del 23/10, tavola 3:
        // la cartella si sceglie dalla lista del Codice filtrata su quel PC («Nuova sessione su …»), non più dal dettaglio del computer
        if (!idDallaRotta() && !cartellaRemota) {
            toasts.push({ message: t('computer.newSessionOnPc'), durationMs: 6000 })
            void router.replace({ name: 'harness', query: { dove: pcRemoto } })
            return
        }
        // il canale di lavoro verso il PC
        const plugin = pluginRemoto()
        const apri = () => (plugin
            ? apriPonteRemoto(plugin, pcRemoto, {
                soloDalPc: () => t('computer.onlyFromPc'),
                // R5.13 F3: i file e le immagini verso il PC; un'immagine scelta come file la legge il client nativo del telefono
                file: { nativo: nativoFileRemoti, immagineScelta: (o) => talosClienteR4().immagineScelta!(o) },
            })
            : Promise.reject(Object.assign(new Error('NOT_PAIRED'), { code: 'NOT_PAIRED' })))
        const quandoAperto = (aperto: Awaited<ReturnType<typeof apriPonteRemoto>>) => {
            chiudiPonteRemoto = aperto.chiudi
            segnaVistaRemota = aperto.segnaVista
            void verificaScambioFile(aperto.ponte)
            // ⛔ D-RM5-3 (dal Pad, 21/10/2026): una richiesta risolta altrove resta nella tendina finché il PC non sveglia di nuovo;
            // aprendo il Codice del PC il telefono rilegge cosa aspetta davvero e toglie le notifiche che non valgono più
            void plugin?.svegliaRiallinea?.({ pcId: pcRemoto }).catch(() => undefined)
            // i modelli del PC per il foglio, senza fermare l'apertura della sessione
            void leggiModelliDelPc(aperto.ponte, { nessunFornitore: t('computer.noProviders'), modelliIlleggibili: t('computer.modelsUnreadable') }).then((m) => { modelliDelPc.value = m })
        }
        if (!idDallaRotta()) {
            const apertura = apri()
            /*
             * ⛔ D-MOCK-16 (dal vivo, foto 202-206): una sessione NUOVA non aspetta più la prima apertura del canale (fino a 2 × 30 s nel
             * nativo) per mostrare il compositore, e non torna mai muta alla scheda del PC. Il ponte differito inoltra al ponte vero
             * appena aperto: il primo invio fa `session.start` (contratto R5.12, parte 1, punto 2); se il canale non si apre, la riga
             * d'errore del compositore dice perché.
             */
            ponteRemoto = ponteDifferito(apertura.then((aperto) => aperto.ponte))
            void apertura.then(async (aperto) => {
                if (smontata) { await aperto.chiudi(); return }
                quandoAperto(aperto)
            }, () => undefined)
            fase.value = 'pronta'
            await apriSessione(null)
            return
        }
        // una sessione che il PC ha già: senza canale non c'è niente da mostrare; R2: si resta qui, col perché e Riprova
        collegaAlPc = async () => {
            const tentativo = collegamento.value.tentativo
            try {
                const aperto = await apri()
                if (smontata) { await aperto.chiudi(); return }
                ponteRemoto = aperto.ponte
                quandoAperto(aperto)
            } catch (guasto) {
                if (smontata || tentativo !== collegamento.value.tentativo) return
                const code = typeof (guasto as { code?: unknown })?.code === 'string' ? (guasto as { code: string }).code : 'CONNECT_FAILED'
                // il PC spento o lontano ha la spiegazione del bozzetto; un altro perché (revocato, non accoppiato, occupato) si dice com'è
                const lontano = code === 'CONNECT_FAILED' || code === 'DISCONNECTED'
                collegamento.value = { ...collegamento.value, stato: 'fallito', perche: lontano ? '' : t(fraseErroreRemoto(code) ?? 'computer.errors.generic') }
                return
            }
            fase.value = 'pronta'
            await apriSessione(idDallaRotta())
        }
        await collegaAlPc()
        return
    }
    const stato = await talosR4Pronto()
    if (!stato) {
        fase.value = 'assente'
        // K4-E (owner 17/10 «il vecchio come ripiego»): si torna al Codice vecchio dicendolo, con `ripiego=1` perché la voce «Codice»
        // non rimandi di nuovo qui. Nel web e nelle build senza r4 la voce «Codice» non arriva nemmeno qui.
        toasts.push({ message: t('harness.r4Fallback'), durationMs: 6000 })
        void router.replace(ROTTA_RIPIEGO_R4)
        return
    }
    cartellaDiLavoro = stato.cartella
    radiceAllegati.value = pcRemoto ? null : (stato.cartella || null)
    fase.value = 'pronta'
    await apriSessione(idDallaRotta())
})

/** Riga 22: l'ultima delega aperta dall'albero o dal pannello; una sotto-sessione non è «l'ultima sessione aperta» da riaprire. */
let delegaAperta: string | null = null
// La sessione appena creata entra nell'indirizzo: ricaricando si riapre la stessa conversazione.
watch(() => conversazione.value?.sessioneId.value ?? null, (id) => {
    if (id) bozza.nata(id)
    if (id && route.params.id !== id) void router.replace(rottaDellaSessione(id))
    // ⛔ Riga 22 (241, COD-257): ogni sessione che si apre o nasce qui, col suo posto, anche cambiandola dalla colonna del tablet (la
    // schermata resta la stessa e `onMounted` non torna); la riapertura dell'app la riapre (`sceltaCodiceR4.ts`)
    if (id && id !== delegaAperta) void ricordaSessioneAperta({ id, dove: pcRemoto ?? 'qui' })
})

// K3-C2: una delega aperta dall'albero cambia la sessione nella rotta; la schermata la segue.
watch(() => route.params.id, () => {
    const id = idDallaRotta()
    if (fase.value !== 'pronta' || id === (conversazione.value?.sessioneId.value ?? null)) return
    // ⛔ D-F3-3 (dal Pad, 25/10): da una sessione del PC a «Nuova sessione su …» la cartella arriva insieme nella rotta
    if (!id && pcRemoto) cartellaRemota = idValidoDelPc(route.query?.cartella) ? route.query.cartella as string : null
    foglio.value = null
    void apriSessione(id)
})

/*
 * ⛔ D-F3-4 (dal Pad, 25/10/2026): un'altra cartella scelta dal foglio «Nuova sessione su …» cambia solo `?cartella=`, e la chiave della
 * vista (`chiaveDellaVista`) tiene la stessa schermata: la cartella letta all'avvio restava quella vecchia (l'invio ripartiva verso di
 * lei, col suo errore). Finché la sessione non è partita, la schermata segue la cartella della rotta e riapre la sessione nuova.
 */
watch(() => route.query?.cartella, (c) => {
    if (!pcRemoto || idDallaRotta() || fase.value !== 'pronta' || !idValidoDelPc(c) || c === cartellaRemota) return
    cartellaRemota = c
    foglio.value = null
    void apriSessione(null)
})

function apriDelega(id: string): void {
    delegaAperta = id
    foglio.value = null
    void router.push(rottaDellaSessione(id))
}
/** K3-C3b-2b: dalla scheda Agenti. Sul telefono il foglio del pannello si chiude (sul tablet la colonna resta). */
/**
 * K3-C Allegati A1 (owner 16/10), «Allega alla chat» come il desktop (`allegaFileAllaChat`, `legacy/app.js:20218`): ogni file entra nel
 * campo come `@percorso `, il fuoco va al campo e l'avviso lo dice. Sul telefono il foglio ▤ si chiude (il campo è sotto); sul tablet la
 * colonna resta. Dal Terminale si torna alla chat, dove sta il campo.
 */
function allegaAllaChat(percorsi: string[]): void {
    if (!percorsi.length) return
    prompt.value = percorsi.reduce((testo, percorso) => conMenzioneR4(testo, percorso), prompt.value)
    if (!largo.value) pannelloAperto.value = false
    if (vista.value !== 'chat') scegliVista('chat')
    toasts.push({ message: `${testoFileR4('app.files.attachedToChat', locale.value)} · ${percorsi.join(', ')}`, durationMs: 5000 })
    void nextTick(() => composer.value?.focusPrompt(true))
}
/**
 * K3 Revisione: «Apri il file» della Review apre il pannello ▤ sulla scheda File con l'anteprima di quel file (lo stesso visualizzatore
 * dell'albero, come `apriFileAlbero` del desktop).
 */
function apriFileDallaRevisione(percorso: string): void {
    memoriaPannello.value.scheda.value = 'file'
    memoriaPannello.value.file.daAprire.value = percorso
    pannelloAperto.value = true
}
/** K3 Revisione: il numero sulla scheda «Review» (i file scritti); niente mentre la storia si carica, come la testata del desktop. */
const fileRevisione = computed(() => (conversazione.value
    ? numeroSchedaRevisioneR4(conversazione.value.pannello.value.file, conversazione.value.storiaFinita.value) : null))
const sintesiRevisione = computed(() => (fileRevisione.value && conversazione.value
    ? riassuntoReviewR4(conversazione.value.pannello.value.file, locale.value) : ''))
async function apriRevisione(): Promise<void> {
    scegliVista('revisione')
    await nextTick()
    const punto = tastieraAperta.value && !visteInTestata.value ? 'pannello' : 'vista'
    document.getElementById(`${idViste}-${punto}-revisione`)?.focus({ preventScroll: true })
}
function apriDelegaDalPannello(id: string): void {
    if (!largo.value) pannelloAperto.value = false
    apriDelega(id)
}
/** Lo stesso pannello ▤ nel foglio (telefono) e nella colonna (Codice largo). */
const datiDelPannello = computed(() => {
    const c = conversazione.value
    return c && {
        pannello: c.pannello.value, consumo: consumo.value, giriFiniti: giriFiniti.value, sessioneId: c.sessioneId.value,
        caricaPolitica: c.politicaCompattazione, caricaCache: c.cacheSessione, caricaRisorse: c.risorseProcessi,
        caricaSessioni: c.sessioni, caricaFigli: c.figli, caricaAlbero: c.albero, cercaFile: c.cercaFile, apriFile: c.apriFile,
        azioneFile: c.azioneFile, azioneProcesso: c.azioneProcesso, soloDalPc: soloDalPc.value, memoria: memoriaPannello.value,
        fermaFiglia,
    }
})
// I movimenti del resto dell'app (owner 30/12): pannello di lato, viste, carte sopra il compositore.
const { entra: entraPannelloLaterale, esce: escePannelloLaterale } = useTalosPannelloLaterale(pannelloAperto, riga)
useTalosEntrataPannello(() => document.getElementById(`${idViste}-pannello-${vista.value}`), vista)
const { entra: cartaEntra, esce: cartaEsce } = useTalosCarteVive([conversazione, () => conversazione.value?.sessioneId.value],
    () => conversazione.value !== null && (!conversazione.value.sessioneId.value || conversazione.value.storiaFinita.value))

/** K3-C3a: un comando della tavolozza. */
async function eseguiComando(comando: ComandoCodiceR4): Promise<void> {
    foglio.value = null
    const c = conversazione.value
    switch (comando) {
        // in remoto la cartella di una sessione nuova si sceglie dalla lista del Codice filtrata su quel PC (Q2; tavola 3 del 23/10)
        case 'nuova': void router.push(pcRemoto ? { name: 'harness', query: { dove: pcRemoto } } : rottaDellaSessione()); break
        case 'rinomina': foglio.value = 'rinomina'; break
        case 'duplica': {
            const id = await c?.duplica()
            if (id) void router.push(rottaDellaSessione(id))
            break
        }
        case 'riprendi': void c?.riprendi(); break
        case 'compatta': void compattaIlContesto(); break
        case 'albero': foglio.value = 'albero'; break
        case 'hook': foglio.value = 'hook'; break
        case 'doctor': foglio.value = 'doctor'; break
        case 'esporta': foglio.value = 'esporta'; break
        case 'condividi': void condividiSessione(); break
    }
}

/*
 * ⛔ K3-C Esporta e Condividi (ledger `LEDGER-K3-ESPORTA-CONDIVIDI-2026-10-17.md`; owner 17/10): «Esporta» apre il foglio della chat
 * coi due formati del desktop r4 (la trascrizione Markdown di `costruisciTrascrizioneMarkdown` e il JSON grezzo di `/export`), con
 * le sue tre consegne (copia, foglio di Android, Libreria). «Condividi» manda la trascrizione Markdown con un tocco.
 */
async function artefattoDellaSessione(formato: FormatoEsportazioneR4) {
    const esito = await conversazione.value?.esporta()
    if (!esito) throw new Error(t('harness.r4Unavailable'))
    if (!esito.ok) throw Object.assign(new Error(fraseDellErrore(esito.errore)), { errore: esito.errore })
    const { artefattoEsportazioneR4 } = await import('@/lib/harness/r4/trascrizioneR4')
    return artefattoEsportazioneR4(esito.dati, formato, locale.value, { remoto: pcRemoto !== null })
}
const sorgenteEsportazione = computed<TalosSorgenteEsportazione>(() => ({
    intestazione: t('harness.r4ExportTitle'),
    titolo: conversazione.value?.titolo.value || t('harness.r4Title'),
    dettaglio: t('harness.r4ExportIntro'),
    formati: [
        { format: 'markdown', label: t('export.markdownLabel'), action: t('export.markdownAction'), detail: t('harness.r4ExportMarkdownDetail') },
        { format: 'json', label: t('harness.r4ExportJsonLabel'), action: t('harness.r4ExportJsonAction'), detail: t('harness.r4ExportJsonDetail') },
    ],
    genera: (formato) => artefattoDellaSessione(formato === 'json' ? 'json' : 'markdown'),
}))
async function condividiSessione(): Promise<void> {
    const conv = conversazione.value
    if (!conv) return
    conv.errore.value = null
    let artefatto
    try {
        artefatto = await artefattoDellaSessione('markdown')
    } catch (guasto) {
        const errore = (guasto as { errore?: { code: string; message: string } }).errore
        conv.errore.value = errore ?? { code: 'TALOS_R4_ESPORTA', message: guasto instanceof Error ? guasto.message : String(guasto) }
        return
    }
    try {
        const { deliverTalosSessionExport } = await import('@/services/sessionExportDelivery')
        await deliverTalosSessionExport({ fileName: artefatto.fileName, content: artefatto.content, contentType: artefatto.contentType })
    } catch (guasto) {
        const messaggio = guasto instanceof Error ? guasto.message : String(guasto)
        // chi chiude il foglio di Android senza scegliere non ha sbagliato niente
        if (!/cancel/iu.test(messaggio)) conv.errore.value = { code: 'TALOS_R4_CONDIVIDI', message: messaggio }
    }
}

async function salvaNome(nome: string): Promise<void> {
    if (await conversazione.value?.rinomina(nome)) foglio.value = null
}


/*
 * La dettatura, filo per filo come la chat e il Codice di oggi (`HarnessSessionScreen.vue:252-292`): il dettato si compone
 * sulla bozza presa all'avvio, la lingua viene dalle impostazioni della voce, chi parla tace prima di ascoltare.
 */
const bozzaPrimaDelDettato = ref('')
const dettatura = useTalosMobileDictation({
    motoreLocale: true,
    base: () => prompt.value,
    onTranscript: (testo) => { prompt.value = testo },
    language: () => resolveTalosDictationLanguageTag(settings.state.voice.dictation_language),
    autoLanguage: () => talosRilevamentoAcceso(settings.state.voice.dictation_language),
    zittisci: () => useTalosSpeech().stop('il Codice apre il microfono'),
    errorMessage: (code) => t(`chat.dictationErrors.${code}`),
    onFallback: (code) => toasts.push({ message: t(talosDictationFallbackKey(code)), durationMs: 6000 }),
})
/** Solo il pezzo NUOVO, come in chat: la bozza è nascosta dalla barra mentre si parla. */
const trascrizioneViva = computed(() => {
    const ora = prompt.value
    const prima = bozzaPrimaDelDettato.value
    return ora.startsWith(prima) ? ora.slice(prima.length).trim() : ora.trim()
})
async function alternaDettatura(): Promise<void> {
    if (dettatura.status.value === 'idle') bozzaPrimaDelDettato.value = prompt.value
    await dettatura.toggle()
}
function buttaDettatura(): void {
    dettatura.cancel()
    prompt.value = bozzaPrimaDelDettato.value
}
/*
 * Collaudo 0.1.53, giro 285 (foto 33-47): «TALOS did not hear any speech» restava oltre 5 minuti, seguiva il cambio di
 * sessione e copriva le schede; si toglieva solo toccando di nuovo il microfono. Ora l'esito di una dettatura finita se ne
 * va anche dopo 10 secondi (il tempo dell'avviso della barra), all'invio e quando cambia la sessione.
 * codiceR4DettaturaAvviso.test.ts
 */
const AVVISO_DETTATURA_MS = 10_000
let svegliaAvvisoDettatura: ReturnType<typeof setTimeout> | undefined
watch(() => dettatura.error.value, (errore) => {
    clearTimeout(svegliaAvvisoDettatura)
    if (errore) svegliaAvvisoDettatura = setTimeout(() => dettatura.dimenticaErrore(), AVVISO_DETTATURA_MS)
})
onBeforeUnmount(() => clearTimeout(svegliaAvvisoDettatura))
async function inviaDettatura(): Promise<void> {
    await dettatura.finisci()
    await nextTick()
    await invia()
}

/*
 * ⛔ K3-C Allegati A2/A3 (ledger `LEDGER-K3-ALLEGATI-2026-10-16.md`; owner 16/10): le immagini della galleria e della fotocamera e i
 * file dal telefono, nel vassoio della chat. Le immagini vanno in r4 (`immagini: [{id}]`), i file li scrive il nativo in `allegati/`
 * (la riga per il modello, col testo se è un file di testo); la bolla quando ciò che la persona vede è diverso dal testo per il
 * modello. Il consenso delle immagini è quello della chat, col nome del fornitore del modello del Codice.
 */
const allegati = useAllegatiR4({
    cliente: clienteR4,
    fotocamera: async () => (await import('@/services/nativeCamera')).createTalosNativeCamera(),
    selettoreFile: async () => (await import('@/services/nativeFilePicker')).createNativeFilePicker(),
    // Dal disco, come la chat: un «mai» detto nella barra vale anche qui.
    consenso: async () => {
        try { await settings.rileggi?.() } catch { return 'unreadable' }
        return settings.state.shell.image_attachment_consent ?? 'ask'
    },
    ricordaSempre: async () => { await settings.setShell({ image_attachment_consent: 'allow' }).catch(() => undefined) },
    fornitore: () => {
        const id = fornitoreDelModelloR4(conversazione.value?.modello.value)
        // riga 281: anche un fornitore del registro di r4 (Groq…) ha il suo nome nella domanda del consenso
        const conosciuto = id !== null && (TALOS_MOBILE_PROVIDERS.some((p) => p.id === id) || fornitoreDelTelefonoR4(id) !== null)
        return { id, inCambio: modelloInApertura.value !== null, indirizzo: (chat.endpoints as Record<string, string | null | undefined>)[id ?? ''], nome: conosciuto ? nomeAScermoDelFornitore(id, t, locale.value) : t('chat.imageConsentProviderUnknown') }
    },
    lingua: () => locale.value,
    t: (chiave) => t(chiave),
    // R5.13 F3: col PC, il file va alla conversazione aperta; in una non ancora partita si ferma con la frase della finestra
    ...(pcRemoto ? { sessione: () => conversazione.value?.sessioneId.value ?? null, suConsenso: consensoPerUnAllegato }
        : { storia: () => conversazione.value }),
})
if (!pcRemoto) sorvegliaSceltaFotoR4(() => settings.state.shell.image_attachment_consent)
provide(TALOS_BYTE_IMMAGINE, allegati.lettore)

/** Il messaggio con gli allegati pronti: il testo per il modello (inglese) e, se diverso da ciò che si vede, la bolla. */
function messaggioConAllegati(scritto: string) {
    const { voci, immagini: perR4 } = allegati.pronte()
    if (!voci.length) return { testo: scritto, extra: {} }
    const testo = testoPerIlModelloR4(scritto, voci)
    return { testo, extra: { immagini: perR4, bolla: bollaDaInviareR4(scritto, testo, voci) } }
}

/** Ciò su cui la persona ha toccato Invia: se cambia durante l'attesa il messaggio non parte e la bozza resta. */
const segniDellInvio = () => [conversazione.value, modelloInApertura.value, prompt.value]
async function invia(): Promise<void> {
    if (modelloInApertura.value) return // il modello scelto si sta ancora aprendo (rilievo 5)
    consensoDaAllegato = false // un consenso chiesto da qui in poi nasce dall'invio
    const conv = conversazione.value
    const scritto = prompt.value
    if (!conv || (!scritto.trim() && !allegati.pronte().voci.length) || !(await allegati.puoPartire(segniDellInvio))) return
    const { testo, extra } = messaggioConAllegati(scritto)
    dettatura.dimenticaErrore()
    const partito = bozza.manda(scritto, () => conv.invia(testo, extra))
    tornaInFondo()
    if (await partito) allegati.svuota()
}

/*
 * ⛔ K3-C Scelta del modello (ledger `LEDGER-K3-MODELLO-2026-10-16.md`; owner 16/10): la stessa pastiglia e lo stesso foglio della
 * chat, coi profili che la chat ha già caricato (letti, mai cambiati: la chat aperta resta la sua). Il modello e il livello li dice
 * r4: la pastiglia cambia solo dopo che `/settings` li ha accettati (come il desktop, `legacy/app.js:7600`, e Hermes).
 *   · ⛔ il motore dentro l'app (owner 18/10, ledger `LEDGER-CODICE-MOTORE-LOCALE-2026-10-18.md`): il modello si apre con la finestra del
 *     Codice (minimo 24k) e l'endpoint sul socket privato va in r4, alla scelta e prima di ogni giro (`sincronizzaLocale`);
 *   · ⛔ il piano ChatGPT (owner 18/10, ledger `LEDGER-CHATGPT-NEL-CODICE-2026-10-18.md`): come nella chat, con l'accesso della chat.
 *     Un solo custode, l'app: il token (valido almeno 10 minuti) va in r4 con la sua scadenza, alla scelta e prima di ogni giro;
 *   · la chiave è una sola, quella dell'app: passa in r4 alla scelta e prima di ogni invio; se l'app non l'ha, in r4 si toglie;
 *   · il livello resta se il modello nuovo lo regge, altrimenti il più vicino (`clampMobileEffortFor`, lo stesso della chat);
 *   · una sessione nuova parte dall'ultima scelta del Codice (`codice_model`, owner 23/09), la prima volta da quella della chat.
 */
const chat = useChatController()
/**
 * ⛔ R-M4c, Q1 (owner 20/10/2026 «Quelli del PC»): in remoto il foglio ha i modelli che il PC sa usare (`modelliDelPc.ts`), letti
 * all'apertura del ponte, mai i profili del telefono; la scelta manda al PC il SUO id e il PC la conferma nella sessione.
 */
const modelliDelPc = shallowRef<ModelliDelPc>({ profili: [], problemi: [] })
/**
 * ⛔ Riga 281 (owner v3058): i fornitori del registro di r4 che la chat non ha (Groq, Mistral, xAI…) entrano nel foglio coi modelli
 * di riserva del registro, quando l'app ha la loro chiave (letto all'apertura: le chiavi si mettono nelle impostazioni, un'altra schermata).
 */
const FORNITORI_DELLA_CHAT: ReadonlySet<string> = new Set(TALOS_MOBILE_PROVIDERS.map((p) => p.id))
const fornitoriNuoviConChiave = shallowRef<ReadonlySet<string>>(new Set())
const profiliDelCodice = computed(() => {
    if (pcRemoto) return modelliDelPc.value.profili
    // 31/12/2026: con la chiave la chat ha i modelli veri anche di questi (`nucleoNellaChat.ts`): le riserve solo a chi ancora non li ha
    const dellaChat = chat.profiles.value.filter((p) => FORNITORI_DEL_CODICE_R4.has(p.provider))
    const giaNellaChat = new Set<string>([...FORNITORI_DELLA_CHAT, ...dellaChat.map((p) => p.provider)])
    return [...dellaChat, ...profiliDelNucleoR4({ conChiave: fornitoriNuoviConChiave.value, giaNellaChat })]
})
const profiloScelto = computed(() => (pcRemoto
    ? (profiliDelCodice.value.find((p) => p.model === conversazione.value?.modello.value) ?? profiloDelModelloR4(conversazione.value?.modello.value, [], { dispositivo: false }))
    : profiloDelModelloR4(conversazione.value?.modello.value, profiliDelCodice.value)))
const profiliNelFoglio = computed<TalosMobileModelProfileView[]>(() => (profiloScelto.value && !profiliDelCodice.value.includes(profiloScelto.value)
    ? [profiloScelto.value, ...profiliDelCodice.value] : profiliDelCodice.value))
const livelloScelto = computed(() => livelloDelRagionamentoR4(conversazione.value?.ragionamento.value))
/**
 * J3 (24/10/2026): per la pillola del ragionamento una sessione SENZA `reasoning` non è «off» ma nessuna scelta (`null`, «Auto»): r4 non
 * manda niente e decide il fornitore. «Ragionamento esteso» del foglio del modello (solo per i modelli senza pillola: il motore locale,
 * che il livello non lo riceve) è lo stesso comando: spento ⇒ `none`; acceso (J3-bis, Desktop) ⇒ l'ultimo livello scelto, o Auto
 * (`reasoning: null`) se non ce n'è uno — mai un `high` forzato.
 */
const livelloDellaSessione = computed(() => livelloSceltoR4(conversazione.value?.ragionamento.value))
const ultimoLivelloAcceso = ref<string | null>(null)
watch(livelloDellaSessione, (livello) => { if (livello && livello !== 'off') ultimoLivelloAcceso.value = livello }, { immediate: true })
async function riaccendiRagionamento(): Promise<void> {
    if (ultimoLivelloAcceso.value) return scegliLivello(ultimoLivelloAcceso.value)
    await conversazione.value?.impostaRagionamento(null)
}
/** Il conto del piano, caricato una volta a richiesta (come la chat): i consumi di un giro arrivano a raffica. */
let contoCaricato: Promise<ReturnType<typeof import('@/services/chatgptConsumi')['talosConsumiChatgpt']>> | null = null
const contoDelPiano = () => (contoCaricato ??= import('@/services/chatgptConsumi').then((m) => m.talosConsumiChatgpt()))
/** Il modello della sessione è del piano ChatGPT: la pastiglia lo dice, come nella chat (`pianoChatgptInUso`). */
// ⛔ RA-08 (revisione avversariale R-M4, 21/10/2026): in remoto il piano è quello del PC, non l'account e il consumo del telefono
const pianoInUso = computed(() => !pcRemoto && fornitoreDelModelloR4(conversazione.value?.modello.value) === 'chatgpt')
/** ⛔ D-0147-UI-2 (owner 27/10/2026): come la chat, la pastiglia solo sul tablet; sul telefono il piano lo dice il compositore. */
const pastigliaDelPiano = computed(() => pianoInUso.value && tabletLayout.isTablet.value)
const pianoNelCompositore = computed<'attivo' | null>(() => (pianoInUso.value && !tabletLayout.isTablet.value ? 'attivo' : null))
const problemiDeiModelli = computed(() => (pcRemoto ? modelliDelPc.value.problemi : chat.discoveryProblems.value))
/**
 * ⛔ D-RM4-3 (Pad 20/10/2026, anche in locale): «Aggiorna» e «Laboratorio modelli» del foglio non facevano niente, la schermata non
 * li ascoltava. In locale come la chat (`ChatScreen`: `refreshConfiguredProviders`, `settings-models`; legge «Codice identico alla
 * chat»). In remoto «Aggiorna» rilegge i modelli DEL PC sul ponte aperto, con la sua rotella (quella del telefono non c'entra), e
 * il Laboratorio, che è del telefono, non si offre (`showModelLab`). Test CMR-01…03.
 */
const rileggendoIlPc = ref(false)
const rotellaDeiModelli = computed(() => (pcRemoto ? rileggendoIlPc.value : chat.refreshingModels.value))
async function aggiornaModelli(): Promise<void> {
    if (!pcRemoto) return chat.refreshConfiguredProviders()
    const ponte = ponteRemoto
    if (!ponte || rileggendoIlPc.value) return
    rileggendoIlPc.value = true
    try {
        modelliDelPc.value = await leggiModelliDelPc(ponte, { nessunFornitore: t('computer.noProviders'), modelliIlleggibili: t('computer.modelsUnreadable') })
    } finally {
        rileggendoIlPc.value = false
    }
}

async function sincronizzaFornitore(fornitore: string | null, modello: string | null): Promise<void> {
    if (pcRemoto) return // ⛔ R-M4: il PC usa le sue chiavi; quelle del telefono non partono
    if (fornitore === FONTE_LOCALE_OSPITE_R4) return sincronizzaLocale(modello)
    if (!fornitore || !FORNITORI_DEL_CODICE_R4.has(fornitore)) return
    if (fornitore === 'chatgpt') return sincronizzaChatgpt(false)
    // letta alla consegna, non prima; un portachiavi che non risponde non vale «nessuna chiave»: quella del motore resta
    const chiave = () => leggiLaChiave(fornitore as TalosMobileProviderId, 'complete', () => getProviderKey(fornitore))
    const indirizzo = (chat.endpoints as Record<string, string | null | undefined>)[fornitore] ?? null
    await sincronizzaFornitoreR4(talosClienteR4(), fornitore, { chiave, indirizzo })
}
/**
 * Il token del piano dal custode della chat (lo stesso servizio, caricato a richiesta come fa la chat) a r4. La chat scollegata, o
 * col piano non abilitato: r4 dimentica quello che aveva, poi il rifiuto va nella riga. Un guasto passeggero (rete, rinnovo) non
 * toglie niente: il token di prima, se c'è, scade da sé.
 */
async function sincronizzaChatgpt(forzaRinnovo: boolean): Promise<void> {
    if (pcRemoto) return // ⛔ R-M4: l'accesso ChatGPT del telefono non va al PC
    const { talosChatgpt } = await import('@/services/chatgptAccesso')
    let accesso: { accessToken: string; scadeAlle: number }
    try {
        accesso = await talosChatgpt().accessoValido({ almenoMs: MINIMO_ACCESSO_CHATGPT_R4_MS, ...(forzaRinnovo ? { forzaRinnovo } : {}) })
    } catch (guasto) {
        const code = (guasto as { code?: unknown })?.code
        if (code === 'CHATGPT_NON_COLLEGATO' || code === 'CHATGPT_PIANO_NON_ABILITATO' || code === 'CHATGPT_ACCESSO_SCADUTO') {
            await spingiAccessoChatgptR4(talosClienteR4(), null).catch(() => undefined)
        }
        throw guasto
    }
    await spingiAccessoChatgptR4(talosClienteR4(), accesso)
}
/**
 * ⛔ CODICE COL MOTORE LOCALE: il modello della chat aperto con la finestra del Codice (`talosApriPerIlCodice`: 32k ridotto al tetto,
 * minimo 24k), poi l'endpoint dell'app (`talosMotoreOspite`) spinto a r4 con la finestra VERA. Un modello che non regge il Codice
 * resta nel foglio come nella chat, e la riga dice perché; un endpoint che non c'è più (modello chiuso) r4 lo dimentica.
 * Caricati a richiesta: il motore locale non entra nel pacchetto d'avvio.
 */
async function sincronizzaLocale(modello: string | null): Promise<void> {
    if (pcRemoto) return // ⛔ R-M4: il motore locale del telefono non si offre al PC
    const nome = modello?.slice(FONTE_LOCALE_OSPITE_R4.length + 1) ?? ''
    const profilo = profiliDelCodice.value.find((p) => p.provider === 'local' && modelloR4DelProfilo(p)?.toLowerCase() === modello?.toLowerCase())
    const rifiuto = (code: string, message: string) => Object.assign(new Error(message), { code })
    const k = (n: number) => `${Math.floor(n / 1024)}k`
    if (!nomeLocaleValidoR4(nome)) throw rifiuto('TALOS_LOCALE_NOME', t('harness.r4LocalName', { nome }))
    const nonPronto = async () => {
        await spingiAccessoLocaleR4(talosClienteR4(), null).catch(() => undefined)
        return rifiuto('LOCAL_RUNTIME_NOT_READY', 'No local model is open in the app.')
    }
    if (!profilo) throw await nonPronto()
    const { talosApriPerIlCodice } = await import('@/lib/chat/providers/localAdapter')
    const apertura = await talosApriPerIlCodice(profilo.model)
    if (apertura.esito === 'troppo-piccolo') {
        throw rifiuto('TALOS_LOCALE_FINESTRA', t('harness.r4LocalContext', { minimo: k(TALOS_CODICE_MIN_CONTEXT_TOKENS), massimo: k(apertura.massimo ?? 0) }))
    }
    if (apertura.esito === 'senza-attrezzi') throw rifiuto('TALOS_LOCALE_SENZA_ATTREZZI', t('harness.r4LocalNoTools'))
    const { talosMotoreOspite } = await import('@/services/localEngine')
    const ospite = await talosMotoreOspite()
    if (!ospite.pronto) throw await nonPronto()
    await spingiAccessoLocaleR4(talosClienteR4(), { socketPath: ospite.socketPath, chiave: ospite.chiave, modello: ospite.modello, nCtx: ospite.nCtx, capacita: { tools: true } })
}
function rifiutoNellaRiga(guasto: unknown): void {
    const code = typeof (guasto as { code?: unknown })?.code === 'string' ? (guasto as { code: string }).code : 'TALOS_R4_FORNITORE'
    if (conversazione.value) conversazione.value.errore.value = { code, message: guasto instanceof Error ? guasto.message : String(guasto) }
}

/** La sessione nuova: l'ultima scelta del Codice se r4 la può usare, altrimenti quella della chat; senza nessuna, decide r4. */
async function sceltaPerLaSessioneNuova(): Promise<void> {
    const conv = conversazione.value
    // ⛔ R-M4: in remoto i profili sono quelli del TELEFONO; il modello di una sessione nuova del PC lo decide il PC (Q1, elenco del PC)
    if (pcRemoto || !conv || conv.sessioneId.value || conv.modello.value) return
    const profili = profiliDelCodice.value
    const profilo = profili.find((p) => p.id === settings.state.shell.codice_model) ?? profili.find((p) => p.id === chat.selectedModelId.value)
    const modello = profilo ? modelloR4DelProfilo(profilo) : null
    if (!profilo || !modello) return
    const livello = clampMobileEffortFor(profilo, settings.state.shell.codice_effort ?? chat.effort.value)
    await conv.impostaModello(modello, ragionamentoR4(livello))
}
// i profili della chat arrivano dopo l'avvio: la sessione nuova sceglie appena ci sono
watch(() => profiliDelCodice.value.length, () => { void sceltaPerLaSessioneNuova() })

async function scegliModello(id: string): Promise<void> {
    if (modelloInApertura.value) return
    const conv = conversazione.value
    const profilo = profiliNelFoglio.value.find((p) => p.id === id)
    // in remoto ogni profilo del foglio porta già l'id di r4 del PC (`pc:<modello>`, o quello della sessione)
    const modello = !profilo ? null : pcRemoto ? profilo.model
        : (modelloR4DelProfilo(profilo) ?? (profilo.id === `r4:${profilo.model}` ? profilo.model : null))
    if (!conv || !profilo || !modello) return
    // ⛔ Owner 27/10/2026 («come Codex, ma mai più caro», deciso nel server: `reasoningAlCambioDiModello` @ r4 6a4fc5e2b): sul PC si
    // manda SOLO il modello e il livello lo adatta il PC (torna con la fotografia). Il kernel dentro l'app è a un pin che non ha ancora
    // la regola: lì il livello resta quello di prima, regolato sul modello come la chat.
    const livello = pcRemoto ? null : profilo.effort_levels.length ? clampMobileEffortFor(profilo, livelloScelto.value) : livelloScelto.value
    const mia = ++aperturaCorrente
    modelloInApertura.value = profilo.id
    try {
        try {
            await sincronizzaFornitore(fornitoreDelModelloR4(modello), modello)
        } catch (guasto) {
            rifiutoNellaRiga(guasto)
            return
        }
        if (!(await conv.impostaModello(modello, livello === null ? null : ragionamentoR4(livello)))) return
    } finally {
        if (aperturaCorrente === mia) modelloInApertura.value = null
    }
    // la sessione è cambiata durante l'apertura: la scelta era della conversazione di prima e non diventa l'ultima del Codice
    if (conversazione.value !== conv) return
    // ⛔ RA-07 (revisione avversariale R-M4, 21/10/2026): la sessione del PC tiene il suo modello; l'ultima scelta del Codice del TELEFONO
    // (`codice_model`/`codice_effort`) non diventa un `pc:…`
    if (pcRemoto) return
    void settings.setShell({ codice_model: profilo.id, codice_effort: livello }).catch(() => undefined)
}
async function scegliLivello(livello: string): Promise<void> {
    const conv = conversazione.value
    if (!conv || !(await conv.impostaRagionamento(ragionamentoR4(livello)))) return
    if (pcRemoto) return // ⛔ RA-07: come sopra, il livello resta del PC
    void settings.setShell({ codice_effort: livello }).catch(() => undefined)
}

/**
 * K3-C Accoda: a giro vivo il testo va nella coda di r4 (`POST /queue`), come «Accoda» della chat (`ChatScreen` `onQueue`): il
 * campo si svuota subito; se r4 rifiuta, il testo torna nel campo e il motivo sta nella riga d'errore.
 */
const puoAccodare = computed(() => Boolean(conversazione.value?.sessioneId.value) && sending.value && !modelloInApertura.value)
async function accoda(scritto: string): Promise<void> {
    const conv = conversazione.value
    if (!conv || (!scritto.trim() && !allegati.pronte().voci.length)) return
    if (!(await allegati.puoPartire(segniDellInvio))) return
    const { testo, extra } = messaggioConAllegati(scritto)
    dettatura.dimenticaErrore()
    const accodato = bozza.manda(scritto, () => conv.accoda(testo, extra))
    tornaInFondo()
    if (await accodato) { allegati.svuota(); return }
    await nextTick()
    composer.value?.focusPrompt(true)
}
/** «Modifica» col PC di prima (owner 16/10, come Hermes `beginQueuedEdit`): una bozza già scritta non si perde, il riportato va davanti. */
async function riportaDallaCoda(id: string): Promise<void> {
    const testo = await conversazione.value?.riportaDallaCoda(id)
    if (testo) await nelCompositore(prompt.value.trim() ? `${testo}\n\n${prompt.value}` : testo)
}
async function nelCompositore(testo: string): Promise<void> {
    prompt.value = testo
    await nextTick()
    composer.value?.focusPrompt(true)
}

/**
 * K3-C1, «Compatta il contesto» dal menu dell'header: com'è andata lo dice un avviso; un rifiuto di r4 va nella riga d'errore.
 * ⛔ Decisione 153 dell'owner (04/11/2026 16:28; 16:35 «Parte subito anche lì»): «Compatta ora» parte al primo tocco, nessuna
 * finestra di conferma (supera R-M4-C1 del 20/10 e la PAR-036). Vale anche in locale: il Codice è identico alla chat.
 */
async function compattaIlContesto(): Promise<void> {
    const esito = await conversazione.value?.compatta()
    if (!esito) return
    // Collaudo 0.1.53, giro 285: il motivo vero del nucleo, non «niente da compattare» per ogni `false` (compattazioneR4.ts)
    toasts.push({ message: testoCompattaOraR4(esito, t), durationMs: esito.compattato ? 4000 : 6000 })
}

function riutilizza(messageId: string): void {
    const messaggio = messaggi.value.find((m) => m.id === messageId)
    if (!messaggio || messaggio.role !== 'user') return
    prompt.value = messaggio.content
    void nextTick(() => composer.value?.focusPrompt())
}

function condividi(messageId: string): void {
    const messaggio = messaggi.value.find((m) => m.id === messageId)
    if (!messaggio || messaggio.content.trim() === '') return
    void shareTalosMessageMarkdown(talosMessaggioMostrato(messaggio), t('chat.shareMessageTitle')).catch(() => undefined)
}

// Come la chat: chi è in fondo resta in fondo mentre la risposta cresce; chi è salito a rileggere non viene tirato giù.
// ⛔ K3-SCR (misurato sul Pad il 15/10): il markdown si compone DOPO lo scorrimento (1330 → 2442 px) e l'ancoraggio del browser
// lasciava la sessione a metà. Lo stesso bordo vivo della chat (si stacca solo il dito che sale) e un osservatore sul contenuto.
const bordoVivo = createTalosChatLiveEdge()
// ⛔ D-VIS-1 (Pad, vc153, 23/10, nella chat; parità): la fine del tocco si ascolta sul DOCUMENTO, contando le dita rimaste.
// Un `touchend` che non risale fino allo scorrimento lasciava il bordo vivo fermo per tutto il giro (`ChatScreen.vue`).
function fineDelTocco(evento: Event): void {
    // Un `Event` qualunque col nome del tocco (sintetico, di prova) non ha `touches`: vale «nessun dito rimasto».
    bordoVivo.touchEnd('touches' in evento ? (evento as TouchEvent).touches.length : 0)
}
document.addEventListener('touchend', fineDelTocco, { capture: true, passive: true })
document.addEventListener('touchcancel', fineDelTocco, { capture: true, passive: true })
/*
 * ⛔ Owner 05/11/2026 («in remoto, se tocco una sessione molto lunga scorre tutta la conversazione … secondi, se non minuti»).
 * Misurato su una storia di 1000 giri dal flusso r4 vero (`codiceR4AperturaLunga.test.ts`): il PC rigioca TUTTA la storia e il ponte
 * la consegna a pezzi; ogni pezzo rifaceva l'intera lista (61 → 2000 messaggi su 33 pezzi) e la portava in fondo, 33 salti a vista.
 * Come le app di Claude e ChatGPT: mentre la storia arriva non si mostra niente; detta la fine (`talos.fine-rigiocata`) si mostra
 * l'ULTIMA pagina con UN salto istantaneo in fondo; le pagine prima arrivano salendo, tenendo ferma la distanza dal fondo.
 * Fonti (lette il 2026-11-05): https://mui.com/x/react-chat/behavior/scrolling/ (in fondo solo chi è già vicino, i precedenti in
 * cima), https://tanstack.com/blog/tanstack-virtual-chat (ancorare al fondo, i precedenti senza spostare ciò che si legge),
 * https://neoito.com/?p=9288 (scrollHeight − scrollTop salvato e rimesso dopo l'aggiunta).
 */
const PAGINA_CODICE_R4 = 40
// come la chat (`ChatScreen.vue`, OLDER_PAGE_TRIGGER_PX): un margine fisso, non «uno schermo», che su una storia corta resta sempre vero
const SOGLIA_PAGINA_PRECEDENTE_PX = 320
// un r4 che non dicesse mai la fine della storia non deve lasciare la conversazione nascosta: dopo questa quiete si mostra lo stesso.
// ⛔ Revisione 06/11 (D1): la quiete conta dal PRIMO evento, non dall'apertura: tre riconnessioni (0,5 + 1 + 2 s) superavano i 4 s
// senza un evento, e il resto della storia scorreva poi a vista, morbido. Hermes fa lo stesso con un tetto dall'apertura
// (`web/src/lib/pty-resume-loading.ts:7`, 30 s, «a wedged resume cannot leave the wait notice up forever»): ce l'ha anche questo.
const QUIETE_FINE_STORIA_MS = 4000
const TETTO_STORIA_MS = 30_000
const storiaInArrivo = ref(false)
// Riaperta e senza ancora `talos.fine-rigiocata`: tutto ciò che arriva è STORIA, anche dopo una rivelazione di sicurezza.
const rigiocataInCorso = ref(false)
// `SEGUI_LA_CODA`: la finestra sono le ultime 40 e segue la storia che cresce (`inizioMostrato` la riporta a len−40)
const SEGUI_LA_CODA = Number.POSITIVE_INFINITY
const inizioFinestra = ref(0)
const inizioMostrato = computed(() => Math.min(inizioFinestra.value, Math.max(0, messaggi.value.length - PAGINA_CODICE_R4)))
const messaggiMostrati = computed(() => {
    if (storiaInArrivo.value) return []
    return inizioMostrato.value === 0 ? messaggi.value : messaggi.value.slice(inizioMostrato.value)
})
const ciSonoPrecedenti = computed(() => !storiaInArrivo.value && inizioMostrato.value > 0)
let quieteStoria: ReturnType<typeof setTimeout> | null = null
let tettoStoria: ReturnType<typeof setTimeout> | null = null
let caricandoPrecedenti = false
// Quanti messaggi c'erano quando la conversazione si è mostrata: solo quelli arrivati DOPO sono «nuovi» e scorrono morbidi.
// ⛔ Misurato (APL-01 col movimento acceso): l'ultimo pezzo porta insieme messaggi e fine della storia, e l'osservatore della
// lunghezza girava subito dopo l'apertura chiedendo uno scorrimento morbido proprio all'apertura.
let lunghezzaAllApertura = 0
function nuoviDalVivo(prima: number, adesso: number): boolean {
    return adesso > prima && prima >= lunghezzaAllApertura
}
function fermaQuiete(): void {
    if (quieteStoria !== null) clearTimeout(quieteStoria)
    if (tettoStoria !== null) clearTimeout(tettoStoria)
    quieteStoria = tettoStoria = null
}
function riarmaQuiete(): void {
    if (quieteStoria !== null) clearTimeout(quieteStoria)
    quieteStoria = storiaInArrivo.value ? setTimeout(mostraLaStoria, QUIETE_FINE_STORIA_MS) : null
}
/** Una sessione che il PC (o r4 sul telefono) ha già: la storia si aspetta intera. Una nuova parte subito dal vivo. */
function preparaLaFinestra(riapertura: boolean): void {
    fermaQuiete()
    inizioFinestra.value = 0
    storiaInArrivo.value = riapertura
    rigiocataInCorso.value = riapertura
    lunghezzaAllApertura = riapertura ? Number.POSITIVE_INFINITY : 0
    if (riapertura) tettoStoria = setTimeout(mostraLaStoria, TETTO_STORIA_MS)
}
/** Rivela la conversazione: in fondo, con un salto solo. Prima del marcatore la finestra resta sulle ultime 40 e le segue. */
function mostraLaStoria(): void {
    fermaQuiete()
    if (!storiaInArrivo.value) return
    inizioFinestra.value = SEGUI_LA_CODA
    storiaInArrivo.value = false
    bordoVivo.rejoin()
    // un salto solo, istantaneo: niente animazione all'apertura
    void nextTick(() => scorriInFondo('auto'))
}
/** Il marcatore: da qui in poi è dal vivo. La finestra si ferma dov'è e cresce coi messaggi nuovi, che scorrono morbidi. */
function fineDellaStoria(): void {
    mostraLaStoria()
    if (!rigiocataInCorso.value) return
    rigiocataInCorso.value = false
    lunghezzaAllApertura = messaggi.value.length
    if (inizioFinestra.value === SEGUI_LA_CODA) inizioFinestra.value = inizioMostrato.value
}
watch(() => [conversazione.value?.storiaFinita.value === true, conversazione.value?.errore.value != null] as const, ([finita, errore]) => {
    if (finita) fineDellaStoria()
    else if (errore) mostraLaStoria()
})
// il primo evento arma la quiete, ogni evento la riarma (`null` = la conversazione appena cambiata, nessun evento ancora)
watch(() => conversazione.value?.ultimaSequenza.value, (sequenza) => { if (sequenza != null && storiaInArrivo.value) riarmaQuiete() })
onBeforeUnmount(fermaQuiete)
/** Salendo: la pagina prima si aggiunge sopra e la distanza dal fondo resta quella di prima, così ciò che si legge non si sposta. */
async function mostraPrecedenti(): Promise<void> {
    const el = scorrimento.value
    if (!el || caricandoPrecedenti || !ciSonoPrecedenti.value) return
    caricandoPrecedenti = true
    const ancora = el.scrollHeight - el.scrollTop
    inizioFinestra.value = Math.max(0, inizioMostrato.value - PAGINA_CODICE_R4)
    await nextTick()
    const dopo = scorrimento.value
    if (dopo) dopo.scrollTop = dopo.scrollHeight - ancora
    caricandoPrecedenti = false
}
function suScorrimento(): void {
    const el = scorrimento.value
    if (!el) return
    bordoVivo.onScroll({ scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight })
    // chi sale a rileggere mentre la storia arriva ancora: la finestra smette di seguire la coda, ciò che legge non si sposta
    if (inizioFinestra.value === SEGUI_LA_CODA && !bordoVivo.canAutoScroll()) inizioFinestra.value = inizioMostrato.value
    if (el.scrollTop < SOGLIA_PAGINA_PRECEDENTE_PX && ciSonoPrecedenti.value) void mostraPrecedenti()
}
/**
 * Giro 3 della carta (Pad 12/12, 3 su 3): con la tastiera aperta «in fondo» era la riga di stato sotto la carta, e Nega e Consenti una
 * volta uscivano dall'alto (53-101 px, testata fino a 88). Finché una carta aspetta, il fondo si ferma dove i suoi pulsanti restano in
 * vista: come Codex, che mette l'approvazione al posto del compositore (`bottom_pane/mod.rs:2167-2199`), e Hermes, che col «↓» va alla
 * carta e non al fondo vero (`scroll-to-bottom-button.tsx:52-55`, `:110-116`). Carta risolta: i pulsanti spariscono e torna il fondo.
 */
const RESPIRO_SOPRA_I_PULSANTI_PX = 12
function cimaDeiPulsantiInAttesa(el: HTMLElement): number | null {
    const tutti = el.querySelectorAll<HTMLElement>('[data-testid="talos-approvazione"] [data-parte="pulsanti"]')
    const ultimi = tutti[tutti.length - 1]
    if (!ultimi) return null
    return Math.max(0, Math.floor(ultimi.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - RESPIRO_SOPRA_I_PULSANTI_PX))
}
function scorriInFondo(comportamento: ScrollBehavior): void {
    const el = scorrimento.value
    if (!el) return
    const cima = cimaDeiPulsantiInAttesa(el)
    if (cima !== null && cima < el.scrollHeight - el.clientHeight) {
        // istantaneo: un salto morbido all'insù manderebbe eventi intermedi che il bordo vivo prenderebbe per il dito che sale
        bordoVivo.markAutoScroll(cima)
        el.scrollTop = cima
        return
    }
    bordoVivo.markAutoScroll(Math.max(0, el.scrollHeight - el.clientHeight))
    if (comportamento === 'smooth' && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    else el.scrollTop = el.scrollHeight
}
function inFondo(comportamento: ScrollBehavior = 'auto'): void {
    const el = scorrimento.value
    // mentre la storia arriva non si scorre: sarebbe la conversazione che passa a vista, pezzo dopo pezzo
    if (!el || storiaInArrivo.value) return
    // ⛔ Pad 17/10 (CPI-09): staccati, il contenuto che cresce senza scorrimento (una carta aggiornata sul posto) non mandava eventi,
    // e la pillola «torna in fondo» restava spenta a 380 px dal fondo. Si ricalcola con le misure di adesso.
    if (!bordoVivo.canAutoScroll()) { suScorrimento(); return }
    scorriInFondo(comportamento)
}
/**
 * ⛔ Owner 17/10 («quando invio una domanda la risposta passa sotto il composer … come fa la chat»; SCR4-19, misurato sul Pad: chi
 * era salito a rileggere e mandava una domanda restava fermo per tutto il giro). Come la chat (`rejoinLiveEdge`, «sending your own
 * message always snaps to the bottom»): il proprio messaggio riaggancia il bordo vivo e torna in fondo, e la pillola fa lo stesso.
 */
function tornaInFondo(): void {
    bordoVivo.rejoin()
    inFondo()
}
// Owner 05/11/2026: lo scorrimento morbido resta solo per un messaggio NUOVO a chat aperta, e solo per chi è già in fondo (`inFondo`
// guarda il bordo vivo); col movimento ridotto tutto è istantaneo. Il testo che cresce dentro una risposta segue istantaneo, come prima.
watch(() => messaggi.value.length, (adesso, prima) => {
    const nuovo = nuoviDalVivo(prima, adesso) && !talosPrefersReducedMotion()
    void nextTick(() => inFondo(nuovo ? 'smooth' : 'auto'))
})
watch([() => sorgente.testo.value.length, () => sorgente.ragionamento.value.length], () => {
    void nextTick(() => inFondo())
})
let osservatoreContenuto: ResizeObserver | null = null
watch([scorrimento, () => messaggiMostrati.value.length], ([el]) => {
    osservatoreContenuto?.disconnect()
    osservatoreContenuto = null
    const contenuto = el?.firstElementChild
    if (!el || !contenuto || typeof ResizeObserver !== 'function') return
    osservatoreContenuto = new ResizeObserver(() => inFondo())
    osservatoreContenuto.observe(contenuto)
    // anche lo scorrimento: la colonna ▤ che si apre restringe la conversazione e la allunga
    osservatoreContenuto.observe(el)
}, { flush: 'post' })

// Lo spazio sotto la conversazione è l'altezza vera del compositore (barra di navigazione compresa), come nel Codice di oggi.
let osservatore: ResizeObserver | null = null
function misuraIlCompositore(): void {
    const el = dock.value
    if (!el) return
    const rettangolo = el.getBoundingClientRect()
    const spazio = rettangolo.height > 0 ? Math.max(0, Math.ceil(window.innerHeight - rettangolo.top)) : 0
    // K3-TERM T4: sotto la conversazione c'è il compositore, non la barra delle viste (che sta fuori dallo scorrimento)
    const fondo = scorrimento.value?.getBoundingClientRect().bottom ?? 0
    const sopra = rettangolo.height > 0 && fondo > 0 ? Math.max(0, Math.ceil(fondo - rettangolo.top)) : spazio
    scorrimento.value?.style.setProperty('--talos-codice-r4-spazio', `${sopra + 12}px`)
    if (spazio > 0) document.documentElement.style.setProperty('--talos-code-composer-height', `${spazio}px`)
    // ⛔ SCR4-16 (Pad 16/10): un dock più basso (la striscia della coda che sparisce, la tastiera che si chiude) accorcia lo spazio e
    // il browser abbassa lo scorrimento da sé: senza tornare in fondo qui, come la chat (`heightObserver`), il bordo vivo lo
    // prendeva per il dito che sale e si staccava. Chi era salito a rileggere resta dov'è: `inFondo` guarda il bordo vivo.
    inFondo()
}
watch(dock, (el) => {
    osservatore?.disconnect()
    osservatore = null
    if (!el) return
    if (typeof ResizeObserver === 'function') {
        osservatore = new ResizeObserver(misuraIlCompositore)
        osservatore.observe(el)
    }
    misuraIlCompositore()
}, { flush: 'post' })

onBeforeUnmount(() => {
    montata = false
    document.removeEventListener('touchend', fineDelTocco, { capture: true })
    document.removeEventListener('touchcancel', fineDelTocco, { capture: true })
    for (const h of ascoltiTastiera.splice(0)) void h.remove()
    osservatoreRiga?.disconnect()
    osservatore?.disconnect()
    osservatoreContenuto?.disconnect()
    document.documentElement.style.removeProperty('--talos-code-composer-height')
    scope.stop()
})
</script>

<template>
    <TalosMobileScreen
        :title="t('harness.r4Title')"
        data-testid="talos-codice-r4-screen"
        class="bg-[var(--talos-window-bg)]"
        :data-sessione="conversazione?.sessioneId.value ?? ''"
        tablet-edge-to-edge
        edge-to-edge
        embedded
    >
        <TalosCodiceR4Collegamento
            v-if="fase === 'avvio' && pcRemoto"
            :nome-del-pc="nomeDelPc"
            :collegamento="collegamento"
            @indietro="indietro"
            @riprova="riprovaIlCollegamento"
            @computer="tornaAlComputer"
        />
        <p v-else-if="fase === 'avvio'" data-testid="talos-codice-r4-avvio" role="status" :class="TALOS_CLASSE_COLONNA_CHAT" class="pb-4 pt-[max(1rem,env(safe-area-inset-top))] text-sm text-[var(--talos-muted)]">
            {{ t('harness.r4Starting') }}
        </p>
        <p v-else-if="fase === 'assente'" data-testid="talos-codice-r4-assente" role="status" :class="TALOS_CLASSE_COLONNA_CHAT" class="pb-4 pt-[max(1rem,env(safe-area-inset-top))] text-sm text-[var(--talos-muted)]">
            {{ t('harness.r4Unavailable') }}
        </p>
        <div v-else class="flex h-full flex-col">
            <TalosCodiceR4Header
                :titolo="conversazione?.titolo.value || t('harness.r4Title')"
                :destinazione="destinazione"
                :occupato="sending"
                :compattando="conversazione?.rigaVivaAMano.value === true"
                :niente-da-riprendere="nienteDaRiprendere"
                @indietro="indietro"
                @riprendi="void conversazione?.riprendi()"
                @compatta="void compattaIlContesto()"
                @dettagli="foglio = 'albero'"
                @hook="foglio = 'hook'"
                @doctor="foglio = 'doctor'"
                @esporta="foglio = 'esporta'"
                @condividi="void condividiSessione()"
                :con-sessione="!!conversazione?.sessioneId.value"
                :solo-dal-pc="soloDalPc"
                @comandi="foglio = 'comandi'"
                :pannello-aperto="pannelloAperto"
                @pannello="pannelloAperto = !pannelloAperto"
            >
                <template #viste>
                    <TalosCodiceR4Viste v-if="visteInTestata" :vista="vista" forma="schede" :file-revisione="fileRevisione" @scegli="scegliVista" />
                </template>
            </TalosCodiceR4Header>
            <TalosCodiceR4ComandiSheet
                v-if="foglio === 'comandi'"
                :con-sessione="!!conversazione?.sessioneId.value"
                :occupato="sending"
                :solo-dal-pc="soloDalPc"
                :niente-da-riprendere="nienteDaRiprendere"
                @comando="(c) => void eseguiComando(c)"
                @close="foglio = null"
            />
            <TalosCodiceR4RinominaSheet
                v-if="foglio === 'rinomina' && conversazione"
                :titolo="conversazione.titolo.value"
                @salva="(n) => void salvaNome(n)"
                @close="foglio = null"
            />
            <TalosCodiceR4AlberoSheet
                v-if="foglio === 'albero' && conversazione"
                :titolo="conversazione.titolo.value || t('harness.r4Title')"
                :carica="conversazione.figli"
                @apri="apriDelega"
                @close="foglio = null"
            />
            <TalosCodiceR4HookSheet
                v-if="foglio === 'hook' && conversazione"
                :carica="conversazione.hook"
                :fida="conversazione.fidaHook"
                :solo-dal-pc="soloDalPc"
                @close="foglio = null"
            />
            <TalosMobileSessionExportSheet
                v-if="foglio === 'esporta' && conversazione"
                :sorgente="sorgenteEsportazione"
                @close="foglio = null"
            />
            <TalosCodiceR4ModoSheet
                v-if="foglio === 'modo' && conversazione"
                :modalita="modalita" :scegli-modo="scegliModo"
                :permesso="permessoVisto" :scegli-permesso="scegliPermesso"
                :riassunto="riassuntoPermesso"
                :giro-in-corso="sending" :durante="durante"
                :coordinazione="coordinazione" :scegli-coordinazione="scegliCoordinazione"
                @close="foglio = null"
            />
            <TalosCodiceR4DoctorSheet
                v-if="foglio === 'doctor' && conversazione"
                :carica="conversazione.doctor"
                @close="foglio = null"
            />
            <TalosCodiceR4FermaTuttoSheet
                v-if="foglio === 'ferma-tutto' && conversazione"
                :quante="quanteNelFoglio"
                @scegli="scegliFermaTutto"
                @close="foglio = null"
            />
            <TalosMobileComposerSheet
                v-if="pannelloAperto && !largo && conversazione"
                :title="t('harness.r4Panel')"
                testid="talos-codice-r4-pannello-foglio"
                @close="pannelloAperto = false"
            >
                <TalosCodiceR4Pannello v-if="datiDelPannello" v-bind="datiDelPannello" @riprova-consumo="caricaConsumo" @apri-delega="apriDelegaDalPannello" @allega="allegaAllaChat" />
            </TalosMobileComposerSheet>
            <div ref="riga" data-testid="talos-codice-r4-riga" class="flex min-h-0 flex-1">
            <div data-talos-segue-il-centro class="relative min-h-0 min-w-0 flex-1">
            <TalosCodiceR4LettoAnnuncio :messaggi="messaggi" />
            <div
                v-show="vista === 'chat'"
                :id="`${idViste}-pannello-chat`"
                :aria-labelledby="`${idViste}-vista-chat`"
                role="tabpanel"
                class="relative h-full"
            >
            <!-- K3-AP3 (Pad, 16/10): `relative` fa dello scorrimento il blocco contenitore dei testi `sr-only` (assoluti) dei messaggi:
                 senza, sfuggivano al suo taglio e allungavano la cornice nascosta fino a 5.023 px, e un focus() la faceva scorrere. -->
            <div
                ref="scorrimento"
                tabindex="0"
                data-testid="talos-codice-r4-scorrimento"
                class="talos-codice-r4-scorrimento relative h-full touch-pan-y overflow-y-auto overscroll-contain"
                @scroll.passive="suScorrimento"
                @touchstart.passive="bordoVivo.touchStart()"
            >
                <!-- ancora in collegamento (nessun messaggio, nessun errore): «caricamento», mai il suggerimento di una chat nuova -->
                <div
                    v-if="storiaInArrivo || (rigiocataInCorso && !messaggi.length && !errore)"
                    data-testid="talos-codice-r4-storia-in-arrivo"
                    role="status"
                    :class="TALOS_CLASSE_COLONNA_CHAT"
                    class="flex h-full flex-col items-center justify-center text-center"
                >
                    <p class="text-xs leading-5 text-[var(--talos-muted)]">{{ t('common.loading') }}</p>
                </div>
                <div v-else-if="messaggi.length">
                    <TalosMobileMessageList
                        :messages="messaggiMostrati"
                        :has-older-messages="ciSonoPrecedenti"
                        :sending="sending"
                        :message-style="settings.state.chat_layout.message_style"
                        :text-scale="settings.state.chat_layout.bubble_scale"
                        :diagnostica="settings.state.shell?.debug_diagnostics === true"
                        :azioni="AZIONI_DEL_CODICE_R4"
                        :apri-percorso="percorsoDaAprire"
                        :ora-mostrata="oraMostrata"
                        senza-misure-locali
                        @reuse="riutilizza"
                        @share="condividi"
                        @undo-compaction="annullaCompattazione"
                        @apri-allegato="apriAllegatoDellaPersona"
                    />
                    <div v-if="sintesiRevisione" :class="TALOS_CLASSE_COLONNA_CHAT">
                        <TalosCodiceR4ApriRevisione :sintesi="sintesiRevisione" :aria-controls="`${idViste}-pannello-revisione`" @apri="apriRevisione" />
                    </div>
                </div>
                <div
                    v-else
                    data-testid="talos-codice-r4-vuoto"
                    :class="TALOS_CLASSE_COLONNA_CHAT"
                    class="flex h-full flex-col items-center justify-center text-center"
                >
                    <h2 v-if="pcRemoto && !conversazione?.sessioneId.value" class="mb-2 text-base font-semibold [overflow-wrap:anywhere]">{{ tTesto('harness.newSessionOn', { name: nomeDelPc }) }}</h2>
                    <p class="max-w-[28rem] text-xs leading-5 text-[var(--talos-muted)]">{{ t('harness.draftHint') }}</p>
                </div>
            </div>
            <!-- Il respiro e la larghezza del compositore della chat (`.talos-docked-composer` in style.css), a filo del fondo.
                 ⛔ Owner 15/10: nessuna fascia dietro il compositore, «la chat si deve vedere passare dietro la banda». -->
            <div ref="dock" data-testid="talos-codice-r4-dock" class="talos-codice-r4-dock">
                <div class="talos-docked-composer">
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><div v-if="ricollegamento" data-testid="talos-codice-r4-ricollegamento" class="mb-2 px-1">
                        <TalosRigaInCorso
                            segno="linea"
                            tono="avviso"
                            :testo="t('harness.r4ConnectionRetrying')"
                            :dettaglio="t('computer.attempt', { n: ricollegamento.tentativo })"
                            :inizio="ricollegamento.dal"
                        />
                    </div>
                    <p v-else-if="ricollegato" role="status" data-testid="talos-codice-r4-ricollegato" class="mb-2 px-1 text-sm text-[var(--talos-success)]">
                        {{ t('harness.r4Reconnected') }}
                    </p></Transition>
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><div v-if="rinnovoAccesso" data-testid="talos-codice-r4-rinnovo-accesso" class="mb-2 px-1">
                        <TalosRigaInCorso segno="linea" :testo="t('chat.chatgptAccess.renewingTitle')" :inizio="rinnovoAccesso.dal" /></div></Transition>
                    <TalosMobileChatgptLimite v-if="conversazione?.attesaDelPiano?.value" :attesa="conversazione.attesaDelPiano.value" @ferma="suStop" />
                    <!-- «Ferma tutto» (owner 29/10): la chat è ferma e sotto lavorano degli agenti; i secondi solo dopo 2 s (UI-110) -->
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><div v-if="rigaAgenti" data-testid="talos-codice-r4-agenti-continuano" class="mb-2 px-1">
                        <TalosRigaInCorso
                            :key="sogliaRigaAgenti.chiave.value"
                            segno="puntino"
                            :testo="testoFermaTuttoR4('riga.continuano', locale, agentiVivi.quanti.value)"
                            :inizio="sogliaRigaAgenti.inizio.value"
                        />
                    </div></Transition>
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><div
                        v-if="testoRigaErrore"
                        role="alert"
                        data-testid="talos-codice-r4-errore"
                        :data-codice="errore?.code ?? 'OPERATION_FAILED'"
                        class="mb-2 rounded-md border border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] p-3 text-sm text-[var(--talos-danger)]"
                    >
                        {{ testoRigaErrore }}
                        <div v-if="azioneConsenso" class="mt-2 flex justify-end">
                            <Button type="button" variant="outline" data-testid="talos-codice-r4-consenso-chiedi" class="talos-pressable min-h-touch" @click="chiediAlPc()">
                                {{ azioneConsenso === 'chiedi' ? t('computer.consent.ask') : t('computer.retry') }}
                            </Button>
                        </div>
                        <Button v-if="errore?.code === FERMO_PER_LA_SCELTA" type="button" variant="outline" data-testid="talos-codice-r4-apri-privacy" class="talos-pressable ml-auto mt-2 flex min-h-touch" @click="void router.push({ name: 'settings', query: { tab: 'privacy' } })">{{ t('shell.openSettings') }}</Button>
                        <!-- GFR-12 (Desktop 27/10): il guardiano si è arreso; si riprende da dove il dispositivo era rimasto -->
                        <div v-if="riconnettibile" class="mt-2 flex justify-end">
                            <Button type="button" variant="outline" data-testid="talos-codice-r4-riconnetti" class="talos-pressable min-h-touch" @click="void conversazione?.riconnetti()">
                                {{ t('harness.r4ConnectionLostAction') }}
                            </Button>
                        </div>
                    </div></Transition>
                    <!-- D-MOCK-11: la persona risponde sul PC; «Annulla» smette di aspettare qui -->
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><div
                        v-if="attesaConsenso"
                        role="status"
                        data-testid="talos-codice-r4-consenso"
                        class="r4-consenso mb-2 rounded-xl border border-[var(--talos-border)] bg-[var(--talos-surface-2)] p-3 text-sm text-[var(--talos-text)]"
                    >
                        <p class="flex items-center gap-2 font-medium"><LockKeyhole class="size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" /> {{ t('computer.consent.waitingTitle') }}</p>
                        <bdi>{{ nomeDelPc }}</bdi>
                        <p class="mt-1 text-xs leading-5 text-[var(--talos-muted)]">{{ t('computer.consent.waitingBody') }}</p>
                        <div class="mt-2 flex justify-end">
                            <Button type="button" variant="outline" data-testid="talos-codice-r4-consenso-annulla" class="min-h-touch" @click="conversazione?.annullaConsenso()">{{ t('common.cancel') }}</Button>
                        </div>
                    </div></Transition>
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><div
                        v-if="dettatura.error.value"
                        :role="dettatura.errorCode.value === 'noSpeech' ? 'status' : 'alert'"
                        data-testid="talos-dictation-error"
                        :data-esito="dettatura.errorCode.value ?? ''"
                        class="mb-2 rounded-md border p-3 text-sm"
                        :class="dettatura.errorCode.value === 'noSpeech'
                            ? 'border-[var(--talos-border)] bg-[var(--talos-surface-2)] text-[var(--talos-muted)]'
                            : 'border-[var(--talos-danger-border)] bg-[var(--talos-danger-soft)] text-[var(--talos-danger)]'"
                    >
                        {{ dettatura.error.value }}
                    </div></Transition>
                    <!-- SCR4-19: la pillola «torna in fondo» della chat (F5-#28), quando si è saliti a rileggere -->
                    <Transition
                        enter-active-class="transition duration-150 ease-out"
                        enter-from-class="opacity-0 translate-y-2"
                        enter-to-class="opacity-100 translate-y-0"
                        leave-active-class="transition duration-100 ease-in"
                        leave-to-class="opacity-0 translate-y-2"
                    >
                        <button
                            v-if="bordoVivo.showPill.value"
                            type="button"
                            data-testid="talos-codice-r4-in-fondo"
                            :aria-label="t('chat.backToLatest')"
                            class="talos-pressable absolute -top-14 left-1/2 z-10 flex min-h-touch min-w-touch -translate-x-1/2 items-center justify-center gap-1.5 rounded-full border border-[var(--talos-border)] bg-[var(--talos-card)]/95 px-3 text-sm text-[var(--talos-text)] shadow-[0_4px_16px_rgba(0,0,0,0.14)] backdrop-blur"
                            @click="tornaInFondo"
                        >
                            <ArrowDown class="size-4" aria-hidden="true" />
                        </button>
                    </Transition>
                    <!-- D-MO-12: la riga viva del riassunto atteso, sopra il compositore (decisione dell'owner 21/10). La regione di stato
                         è SEMPRE montata (revisione avversaria 8): un lettore di schermo annuncia i cambi dentro una regione che c'era già -->
                    <span class="sr-only" role="status" data-testid="talos-codice-r4-riga-viva-annuncio">{{ rigaViva ? t('chat.compaction.live.summarizing') : '' }}</span>
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><TalosCodiceR4RigaViva
                        v-if="rigaViva"
                        :stato="rigaViva"
                        :azioni="rigaVivaConAzioni"
                        :saltando="saltando"
                        @salta="saltaRiassunto"
                        @ferma="suStop"
                    /></Transition>
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><TalosCodiceR4Fiducia
                        v-if="conversazione?.fiducia.value.daChiedere"
                        :solo-qui="conversazione.fiducia.value.soloQui"
                        :rispondi="(fidata: boolean) => conversazione!.rispondiFiducia(fidata)"
                    /></Transition>
                    <!-- K3 piano: la fascia del Piano chiesto dal modello (`index.template.html:623`) -->
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><div v-if="pianoRichiesto" data-testid="talos-codice-r4-fascia-piano" class="talos-codice-r4-fascia">
                        <ClipboardList class="mt-0.5 size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                        <div class="min-w-0">
                            <p role="status" class="text-sm font-medium leading-5">{{ testoPianoR4('app.plan.activeNextTurn', locale) }}</p>
                            <p class="text-xs leading-5 text-[var(--talos-muted)]">{{ testoPianoR4('modello.chat.theNextMessageWill', locale) }}</p>
                        </div>
                    </div></Transition>
                    <!-- K3 piano: l'avviso della revisione nuova (`index.template.html:628`), con «Vai al piano» e la chiusura -->
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><div
                        v-if="avvisoPiano"
                        data-testid="talos-codice-r4-avviso-piano"
                        role="group"
                        :aria-label="testoPianoR4('modello.chat.planUpdated', locale)"
                        class="talos-codice-r4-fascia talos-codice-r4-fascia--avviso"
                    >
                        <ClipboardList class="size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                        <p data-parte="testo" role="status" class="min-w-0 flex-1 text-sm leading-5">{{ testoPianoR4('app.plan.updated', locale, { n: avvisoPiano.revision }) }}</p>
                        <Button type="button" variant="secondary" data-azione="vai" class="min-h-touch shrink-0" @click="vaiAlPiano">{{ testoPianoR4('modello.chat.goToThePlan', locale) }}</Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            data-azione="chiudi"
                            class="min-h-touch min-w-touch shrink-0"
                            :aria-label="testoPianoR4('modello.chat.dismiss', locale)"
                            @click="chiudiAvvisoPiano"
                        ><X class="size-4" aria-hidden="true" /></Button>
                    </div></Transition>
                    <Transition :css="false" @enter="cartaEntra" @leave="cartaEsce"><TalosCodiceR4Coda
                        v-if="conversazione && (conversazione.coda.value.voci.length > 0 || vociConBozzaR4(conversazione.sessioneId.value).length > 0)"
                        :coda="conversazione.coda.value" :pausa-per-chiusura="conversazione.codaPausaPerChiusura.value"
                        :richiesta="conversazione.rottaFile" :al-compositore="(testo) => void nelCompositore(dopoLaBozzaR4(prompt, testo))"
                        :giro-vivo="sending" :sessione-id="conversazione.sessioneId.value" :durante="durante"
                        @invia="(id) => void conversazione?.inviaDallaCoda(id)"
                        @togli="(id) => void conversazione?.togliDallaCoda(id)"
                        @riporta="(id) => void riportaDallaCoda(id)"
                    /></Transition>
                    <TalosCodiceR4Consumo
                        v-if="conversazione?.sessioneId.value"
                        forma="riga"
                        :stato="consumo"
                        @tocca="(cosa) => (cosa === 'apri' ? apriConsumo() : void caricaConsumo())"
                    />
                    <TalosMobileComposer
                        ref="composer"
                        :prompt="prompt"
                        :model-profiles="profiliNelFoglio"
                        :selected-model-profile-id="profiloScelto?.id ?? null"
                        :opening-model-profile-id="modelloInApertura"
                        :piano-chatgpt="pianoNelCompositore"
                        :discovery-problems="problemiDeiModelli"
                        :refreshing-models="rotellaDeiModelli"
                        :show-model-lab="!pcRemoto"
                        :selected-effort="livelloDellaSessione"
                        :thinking="livelloDellaSessione !== 'off'"
                        :thinking-separate="false"
                        :docked="true"
                        :can-send="fase === 'pronta' && !sending && !modelloInApertura"
                        :sending="sending"
                        :can-queue="puoAccodare"
                        :attachments="allegati.vassoio"
                        :attachments-available="!scambioFileAssente"
                        :attachment-disabled-reason="scambioFileAssente ? t('computer.noFileExchange') : ''"
                        :attachment-busy="allegati.occupato.value"
                        :attachment-error="allegati.errore.value"
                        :context-disabled-reason="t('harness.r4LibraryLater')"
                        :dictation-supported="dettatura.visible.value"
                        :dictation-listening="dettatura.status.value === 'listening'"
                        :dictation-starting="dettatura.status.value === 'starting'"
                        :dictation-level="dettatura.level.value"
                        :dictation-transcript="trascrizioneViva"
                        :permesso-a-riposo="permessoVisto === 'Full access' || modalita === 'piano'"
                        :agenti-da-fermare="pulsanteStop?.tipo === 'agenti' ? pulsanteStop.quante : 0"
                        @update:prompt="prompt = $event"
                        @send="void invia()"
                        @queue="(testo) => void accoda(testo)"
                        @select-model-profile="(id) => void scegliModello(id)"
                        @select-effort="(livello) => void scegliLivello(livello)"
                        @select-thinking="(acceso) => void (acceso ? riaccendiRagionamento() : scegliLivello('off'))"
                        @stop="suStop"
                        @toggle-dictation="void alternaDettatura()"
                        @discard-dictation="buttaDettatura()"
                        @send-dictation="void inviaDettatura()"
                        @attach="void allegati.scegli('file')"
                        @pick-photos="void allegati.scegli('galleria')"
                        @take-photo="void allegati.scegli('fotocamera')"
                        @remove-attachment="allegati.togli"
                        @dismiss-attachment-error="allegati.errore.value = null"
                        @refresh-models="void aggiornaModelli()"
                        @open-model-lab="void router.push({ name: 'settings-models' })"
                    >
                        <!-- ⛔ CHATGPT NEL CODICE: la pastiglia del piano come nella chat (`ChatScreen` N15), subito dopo il modello -->
                        <TalosMobileChatgptPastiglia v-if="pastigliaDelPiano" />
                        <!-- K3 piano, poi owner 27/10/2026 (mockup approvato): il permesso è uno SCUDO in alto a destra del compositore,
                             sempre da aperto e a riposo solo con «Accesso pieno» o in Piano. Il nome breve resta nel nome accessibile. -->
                        <template #permesso>
                        <button
                            type="button"
                            data-testid="talos-codice-r4-permesso"
                            :data-tono="tonoPermesso ?? undefined"
                            :data-modo="modalita"
                            :aria-label="nomePillolaPermesso"
                            :title="chipPermesso.suggerimento"
                            aria-haspopup="dialog"
                            :aria-expanded="foglio === 'modo'"
                            class="talos-pressable talos-codice-r4-permesso inline-flex min-h-touch min-w-touch items-center justify-center rounded-full"
                            @pointerdown.prevent
                            @click="foglio = 'modo'"
                        >
                            <ClipboardList v-if="modalita === 'piano'" class="talos-codice-r4-permesso__icona size-5 shrink-0" aria-hidden="true" />
                            <ShieldCheck v-else class="talos-codice-r4-permesso__icona size-5 shrink-0" aria-hidden="true" />
                            <span class="sr-only">{{ chipPermesso.testo }}</span>
                        </button>
                        </template>
                    </TalosMobileComposer>
                </div>
            </div>
            </div>
            <div
                v-show="vista === 'terminale'"
                :id="`${idViste}-pannello-terminale`"
                :aria-labelledby="`${idViste}-vista-terminale`"
                role="tabpanel"
                class="absolute inset-0"
                tabindex="0"
            >
            <!-- Il terminale del PC non passa dal telefono (non è nell'elenco del PC, R-M4) -->
            <template v-if="terminaleMontato && !pcRemoto">
                <TalosCodiceR4Terminale
                    v-if="conversazione?.sessioneId.value"
                    v-show="vista === 'terminale'"
                    :key="conversazione.sessioneId.value"
                    :sessione-id="conversazione.sessioneId.value"
                    :cliente="clienteR4()"
                    class="absolute inset-0"
                />
                <p
                    v-else
                    v-show="vista === 'terminale'"
                    data-testid="talos-codice-r4-terminale-senza-sessione"
                    role="status"
                    :class="TALOS_CLASSE_COLONNA_CHAT"
                    class="py-4 text-sm text-[var(--talos-muted)]"
                >{{ testoTerminaleR4('processi.terminal.newTabNoSession', locale) }}</p>
            </template>
            <!-- ⛔ D-RM4-4 (Pad 20/10/2026, schermata vuota): in remoto la scheda resta, come sul PC, e dice dove si usa il terminale; centrato come la Review vuota -->
            <div
                v-if="pcRemoto && vista === 'terminale'"
                data-testid="talos-codice-r4-terminale-solo-dal-pc"
                role="status"
                class="absolute inset-0 flex flex-col items-center gap-2 overflow-y-auto px-4 py-6 text-center"
            >
                <SquareTerminal class="mt-auto size-6 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
                <strong class="max-w-full [overflow-wrap:anywhere]">{{ nomeDelPc }}</strong>
                <p class="mb-auto max-w-[42ch] text-sm leading-5 text-[var(--talos-muted)]">{{ t('computer.terminalOnlyFromPc') }}</p>
            </div>
            </div>
            <div
                v-show="vista === 'revisione'"
                :id="`${idViste}-pannello-revisione`"
                :aria-labelledby="`${idViste}-vista-revisione`"
                role="tabpanel"
                class="absolute inset-0"
                tabindex="0"
            >
            <TalosCodiceR4Revisione
                v-if="conversazione"
                v-show="vista === 'revisione'"
                :file="conversazione.pannello.value.file"
                :ultimo-file="conversazione.pannello.value.ultimoFile"
                :puo-aprire="Boolean(conversazione.sessioneId.value)"
                class="absolute inset-0"
                @apri="apriFileDallaRevisione"
            />
            </div>
            </div>
            <Transition :css="false" @enter="entraPannelloLaterale" @leave="escePannelloLaterale">
            <aside
                v-if="pannelloAperto && largo && datiDelPannello"
                data-testid="talos-codice-r4-colonna"
                data-talos-pannello-laterale
                class="talos-codice-r4-colonna"
                :aria-label="t('harness.r4Panel')"
            >
                <TalosCodiceR4Pannello v-bind="datiDelPannello" @riprova-consumo="caricaConsumo" @apri-delega="apriDelegaDalPannello" @allega="allegaAllaChat" />
            </aside>
            </Transition>
            </div>
            <TalosCodiceR4Viste v-if="!visteInTestata" v-show="!tastieraAperta" :vista="vista" forma="barra" :file-revisione="fileRevisione" @scegli="scegliVista" />
            <TalosMobileImageConsent
                v-if="allegati.domanda.value"
                :count="allegati.domanda.value.count"
                :provider="allegati.domanda.value.provider"
                :remote="Boolean(pcRemoto)"
                @answer="void allegati.rispondi($event)"
            />
            <TalosMobileAttachmentPreviewSheet
                v-if="allegatoDalPc"
                :key="allegatoDalPc.percorso"
                :attachment="{
                    id: `r4file:pc:${allegatoDalPc.percorso}`, vault_file_id: '', grant_id: '', display_name: allegatoDalPc.nome,
                    media_type: 'text/plain', size_bytes: 0, permissions: ['model.read'], grant_status: 'active',
                }"
                :carica="caricaAllegatoDalPc(allegatoDalPc.nome)"
                :scarica="scaricaAllegatoDalPc(allegatoDalPc.nome)"
                @close="allegatoDalPc = null"
            />
        </div>
    </TalosMobileScreen>
</template>

<style scoped>
.r4-consenso button {
    height: auto;
    padding-block: 0.5rem;
    white-space: normal;
}
.r4-consenso {
    max-height: clamp(6rem, 35dvh, 15rem);
    overflow-wrap: anywhere;
    overflow-y: auto;
    overscroll-behavior: contain;
}
.r4-consenso > bdi {
    display: block;
    margin-block: 0.25rem;
    font-weight: 600;
}
.talos-codice-r4-scorrimento:focus-visible,
[role="tabpanel"]:focus-visible {
    outline: 2px solid var(--talos-ring);
    outline-offset: -2px;
}

.talos-codice-r4-scorrimento {
    padding-bottom: var(--talos-codice-r4-spazio, 180px);
    scroll-padding-bottom: var(--talos-codice-r4-spazio, 180px);
    /* ⛔ Giudice, giro 285 (foto 106, Codice in verticale): la barra della CHAT resta montata sotto la stazione e pubblica i suoi
       lati sulla radice; qui sopra la conversazione c'è la testata del Codice, mai quei tasti: la testa della risposta sta sul
       margine del testo (talosCalmMessages.css). */
    --talos-barra-sinistra: 0px;
    --talos-barra-destra: 0px;
    --talos-barra-fondo: 0px;
}

/* Dentro il foglio della stazione, a filo del suo fondo; respiro e larghezza sono quelli della chat (style.css). */
.talos-codice-r4-dock {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 40;
    /* fuori dal compositore il tocco va alla conversazione che passa dietro */
    pointer-events: none;
}

/* ⛔ SCR4-08 (owner 15/10): niente fascia, era di un altro colore e tagliava di netto la conversazione. Il contenitore è
   trasparente; la sfumatura leggera è quella della chat (`.talos-docked-composer`, style.css), partendo dal foglio della
   stazione su cui stiamo. */
.talos-codice-r4-dock {
    background: transparent;
    --talos-sfumatura-compositore: var(--talos-window-bg);
}

.talos-codice-r4-dock .talos-docked-composer > * {
    pointer-events: auto;
}
</style>
