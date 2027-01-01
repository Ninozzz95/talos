<script setup lang="ts">
import { computed, defineAsyncComponent, defineComponent, h, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useTalosI18n } from '@/i18n'
import { useTalosMessageEntrance } from '@/composables/useTalosMessageEntrance'
import './talosCalmMessages.css'
import './talosRisposte.css'
import TalosMobileAssistantHeader from './TalosMobileAssistantHeader.vue'
import { BookMarked, CircleCheck, ChevronRight, Mic, ShieldQuestion } from '@lucide/vue'
import { talosShortModelLabel } from '@/lib/models/modelLabel'
import {
    TALOS_METADATA_AZIONI,
    TALOS_METADATA_AZIONE_NON_ESEGUITA,
    TALOS_METADATA_LIBRARY_CERCATA,
    TALOS_METADATA_CHIAMATA_TRONCATA,
    TALOS_METADATA_TRONCATA,
    talosHaAzioniDaMostrare,
} from '@/lib/tools/tracciaAzione'

import { TALOS_TOOL_LABEL_KEYS, talosDynamicToolFallbackLabel } from '@/lib/tools/toolLabels'
import type { TalosAzioneMessaggio, TalosMobileMessageView } from '@/components/chat/mobileChatTypes'
// Owner 26/10 (allegati apribili): il chip di un file della persona, PIGRO come la bolla-immagine (tetto del grafo d'avvio).
const TalosMobileMessageFileChip = defineAsyncComponent(() => import('./TalosMobileMessageFileChip.vue'))
// La chat vuota non ha azioni per messaggio: arrivano con il primo messaggio.
const TalosMobileMessageActions = defineAsyncComponent(() => import('./TalosMobileMessageActions.vue'))
const TalosMobileComposerSheet = defineAsyncComponent(() => import('./TalosMobileComposerSheet.vue'))
// CONT (25/09/2026): la riga «Si è fermata qui» e «Continua», a richiesta — una risposta tagliata è rara.
const TalosMobileFermataAlLimite = defineAsyncComponent(() => import('./TalosMobileFermataAlLimite.vue'))
// ⭐⭐ P4-quinquies: rara come la fermata al limite ⇒ a richiesta, fuori dal pezzo d'avvio.
const TalosMobileAzioneNonEseguita = defineAsyncComponent(() => import('./TalosMobileAzioneNonEseguita.vue'))
import {
    talosAggiornaMisureDeiMessaggi,
    talosMisureDelMessaggio,
} from '@/components/chat/useTalosLocalMetrics'
/*
 * La bolla-immagine arriva col primo messaggio che ne ha una, non all'avvio.
 *
 * Porta con se' il visore a schermo intero e il lettore di provenienza, e la
 * prima schermata di TALOS e' una chat nuova: nessuna immagine, nessun motivo
 * di averli gia' in memoria. Il grafo d'avvio e' a pochi byte dal tetto, e
 * questa e' esattamente la roba che ci va dietro.
 */
const TalosMobileMessageImage = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileMessageImage.vue'),
)
/*
 * ⛔ PIGRA per la stessa ragione della bolla-immagine, e con un numero:
 * statica costava **2.649 byte** al grafo d'avvio, che ha un tetto di 602.200.
 *
 * La prima schermata di TALOS e' una chat nuova: nessuna scheda, nessun motivo
 * di averla gia' in memoria. Arriva col primo messaggio che ne porta una.
 */
const TalosMobileSchedaAzione = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileSchedaAzione.vue'),
)
/*
 * ⭐ FASE 2 — la riga della velocità del motore locale, sotto le azioni.
 *
 * ⛔ PIGRA, e il commento che stava qui prima diceva il contrario: «un import
 * dinamico costerebbe più byte di quelli che risparmia». Era una deduzione, non
 * una misura, ed era sbagliata. Misurato il 2026-09-10 chiedendo a Rollup il
 * `renderedLength` per modulo (non alla sourcemap — vedi la nota in
 * `scripts/verify-initial-chunk.mjs`), il componente statico pesava **2.432
 * byte** nel grafo d'avvio, e con lui il resto della funzione portava il pezzo
 * a **623.424** contro un tetto di 622.500: `npm run build` rosso per 924 byte.
 *
 * La ragione per cui la deduzione sbagliava: il costo non è quello che il
 * componente ESEGUE (un `<p>` con tre stringhe), è il TESTO del componente —
 * il suo `<script setup>` compilato, il template reso funzione di render, e i
 * commenti che spiegano perché ogni pezzo esiste. È la stessa cosa già scritta
 * in testa a `lib/models/localWarmSelectedModel.ts`.
 *
 * E la pigrizia qui è vera pigrizia, non rinviata di un istante: la
 * documentazione di Vue (vuejs.org/guide/components/async.html, letta il
 * 2026-09-10) dice che il wrapper «only calls the loader function when it is
 * actually rendered on the page». Insieme al `v-if` sulle misure — che sotto è
 * stato stretto da «se il gruppo finisce» a «se ci sono misure» — il chunk
 * arriva alla PRIMA risposta di un motore locale che ha misurato qualcosa, e
 * mai in una chat a chiave.
 */
const TalosMobileLocalMetricsRow = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileLocalMetricsRow.vue'),
)
// a richiesta, con la riga minima sincrona se il caricamento fallisce (29/10, tetto d'avvio)
import TalosMobileStatusMessage from '@/components/chat/TalosMobileStatusMessagePigra.vue'
// Le ricevute dei permessi servono solo dopo un'approvazione: pigre come gli altri pezzi rari della lista (il pacchetto d'avvio
// ha un tetto, 668.000 byte, e la lista vi abita).
const TalosMobileEsitiPermesso = defineAsyncComponent(() => import('@/components/chat/TalosMobileEsitiPermesso.vue'))
import { TALOS_METADATA_COMPATTAZIONE, TALOS_METADATA_COMPATTAZIONE_ANNULLATA, TALOS_METADATA_COMPATTAZIONE_FALLITA } from '@/lib/chat/compattazioneChiavi'
import { TALOS_METADATA_RISULTATO_DELEGA } from '@/lib/harness/r4/risultatoDelegaChiave'
import { TALOS_METADATA_APPROVAZIONE } from '@/lib/harness/r4/approvazioneChiave'
import { TALOS_METADATA_FERMATO } from '@/lib/harness/r4/fermatoChiave'
import { TALOS_METADATA_FIGLIE_FERMATE } from '@/lib/harness/r4/figlieFermateChiave'
import { TALOS_METADATA_SENZA_CARTA } from '@/lib/harness/r4/senzaCartaChiave'
import { TALOS_METADATA_AGENTE_ESTERNO } from '@/lib/harness/r4/agenteEsternoChiave'
import { TALOS_METADATA_AVVISO_NUCLEO } from '@/lib/harness/r4/avvisiNucleoChiave'
import { TALOS_METADATA_DOMANDA } from '@/lib/harness/r4/domandaChiave'
import { TALOS_METADATA_PIANO } from '@/lib/harness/r4/pianoChiave'
import { TALOS_METADATA_LETTO, type VoceLettoR4 } from '@/lib/harness/r4/lettoChiave'
// solo nel Codice, sotto un messaggio letto a metà lavoro: porta i dizionari di r4, quindi pigro
const TalosCodiceR4Letto = defineAsyncComponent(() => import('@/components/codice/TalosCodiceR4Letto.vue'))
import TalosMobileReasoningBlock from '@/components/chat/TalosMobileReasoningBlock.vue'
// Le fonti web compaiono solo sui messaggi che ne citano: pigre come le ricevute dei permessi (20/10/2026: il pacchetto d'avvio era a
// 668.133 su 668.000 dopo le cure del controllo remoto; la barra le carica già così, `TalosBarraRoot.vue`).
const TalosMobileSourcesChip = defineAsyncComponent(() => import('@/components/chat/TalosMobileSourcesChip.vue'))
import { talosRelativeTime } from '@/lib/relativeTime'
import { talosChatTextSize } from '@/lib/talosChatLayout'
import type { TalosChatBubbleScale } from '@/lib/talosTypes'

const vMessageEntrance = useTalosMessageEntrance()

const props = defineProps<{
    messages: readonly TalosMobileMessageView[]
    sending: boolean
    modelLabels?: Record<string, string>
    // Desktop-parity message style (owner: assistant replies are full-width
    // sections by default; bubbles remain a Settings toggle).
    messageStyle?: 'sections' | 'bubbles'
    /** Owner 2026-07-25: real chat text size (was a dead preference). */
    textScale?: TalosChatBubbleScale
    /** Defect #4: true while pages above the window remain unloaded. */
    hasOlderMessages?: boolean
    loadingOlderMessages?: boolean
    /**
     * ⛔ Quali richieste di autorizzazione sono ANCORA in attesa, adesso.
     *
     * Serve perche' la riga «una richiesta e' in attesa» e' un messaggio
     * scritto nella trascrizione: una frase CONGELATA che descrive uno stato
     * VIVO. Appena la richiesta viene risolta, la frase resta li' a dire che si
     * sta aspettando — e chi la legge cerca una scheda che non c'e' piu'.
     *
     * Con questo elenco la riga puo' dire la verita' di adesso invece di quella
     * del momento in cui fu scritta.
     */
    pendingAuthorizationIds?: readonly string[]
    /**
     * ⛔ Vero solo se la persona ha acceso la diagnostica: da questo dipende
     * se la striscia di prova mostra anche la riga tecnica (`dumpsys`, i
     * millisecondi). Quelli sono la NOSTRA prova, non la sua lingua.
     */
    diagnostica?: boolean
    /** ⭐⭐ P4-ter passo 2 — questa chat sta riassumendo adesso: in fondo, la riga «Riassumo la conversazione…» con la barra. */
    compattazioneInCorso?: boolean
    /** Telefono 0.1.48 (giudice v1585): «Compatta ora» sta controllando se conviene: la stessa riga con «Controllo…». */
    compattazioneControllo?: boolean
    /** K3-B2: solo le azioni del messaggio che chi monta la lista sa fare; senza, tutte (la chat). */
    azioni?: readonly TalosAzioneMessaggio[]
    /**
     * ⛔ Owner 26/10 (allegati apribili): nel Codice, il percorso relativo alla cartella della sessione da aprire per il chip di un
     * file, o null se non sta dentro (`percorsoApribileR4` con la radice nota PRIMA del primo messaggio). Passata dalla schermata del
     * Codice, che si carica pigra: la regola non pesa sul pezzo d'avvio della chat. Senza, i chip con un percorso restano etichette.
     */
    apriPercorso?: (percorso: string) => string | null
    /**
     * D-0145-6(b): nella sessione di un PC, l'ora di r4 portata sull'orologio del dispositivo (`scartoOrologioPc.ts`), passata dalla
     * schermata del Codice come `apriPercorso` (il pezzo d'avvio della chat non la porta). Senza, l'ora com'è.
     */
    oraMostrata?: (iso: string) => string
    /** PONTE-03 (Pad, 27/10): vero nel Codice, che non genera con l'adattatore locale: la sua lista non lega né consuma le misure. */
    senzaMisureLocali?: boolean
}>()

const emit = defineEmits<{
    reuse: [messageId: string]
    resend: [messageId: string]
    retry: [messageId: string]
    saveToLibrary: [messageId: string]
    share: [messageId: string]
    details: [messageId: string]
    delete: [messageId: string]
    /** La riga dell'attesa e' essa stessa il modo di rispondere. */
    reviewAuthorization: []
    /** CONT (25/09/2026): «Continua» sotto la risposta fermata dal limite; l'id è quello della risposta. */
    continueAfterLimit: [messageId: string]
    /** ⭐⭐ P4-ter passo 2 — «Annulla» sul separatore: QUALE compattazione (il suo `at`). */
    undoCompaction: [at: string]
    /** Owner 26/10: il chip di un file del Codice toccato; il percorso è relativo alla cartella della sessione. */
    apriAllegato: [percorso: string]
}>()

/*
 * ⛔ DISS-04 (dal vivo, 28/10/2026; contratto owner 27/07 «fading again once it has arrived is the bug»): il messaggio di Talos che
 * arriva mentre (o subito dopo che) la risposta stava scorrendo a schermo PRENDE IL POSTO di quella: non rientra da opacità 0
 * (`useTalosMessageEntrance` lo salta, `data-dallo-streaming`). Un messaggio che compare senza streaming entra come prima.
 * L'ordine di `sending` falso e del messaggio nuovo può variare: lo streaming visto vale fino al primo cambio della lista dopo.
 */
const idsConosciuti = new Set<string>()
const natiDalloStreaming = new Set<string>()
let streamingVisto = false
watch(() => props.sending, (inviando) => { if (inviando) streamingVisto = true }, { immediate: true, flush: 'sync' })
// gli id, non l'array: la Chat aggiunge nello stesso array (dal vivo, vc339: il finale della Chat rientrava da 0)
watch(() => props.messages.map((m) => m.id), (_ids, prima) => {
    for (const m of props.messages) {
        if (idsConosciuti.has(m.id)) continue
        idsConosciuti.add(m.id)
        if (prima && streamingVisto && m.role === 'assistant') natiDalloStreaming.add(m.id)
    }
    if (prima && !props.sending) streamingVisto = false
}, { immediate: true, flush: 'sync' })

/**
 * L'identificativo del punto di ripresa che questo messaggio annunciava, se
 * questo messaggio annunciava un'attesa.
 */
function checkpointDi(message: TalosMobileMessageView): string | null {
    const id = message.metadata?.tool_authorization_pending_checkpoint_id
    return typeof id === 'string' && id.length > 0 ? id : null
}

/** Vero se quella richiesta e' ancora li' ad aspettare una risposta. */
function attesaViva(message: TalosMobileMessageView): boolean {
    const id = checkpointDi(message)
    return id !== null && (props.pendingAuthorizationIds ?? []).includes(id)
}

/**
 * ⛔ Quante richieste aspettano, per la frase del chip.
 *
 * Prima il numero viaggiava dentro il TESTO del messaggio, perche' la frase
 * gia' tradotta veniva incollata alla risposta del modello. Adesso il testo
 * resta la risposta e basta, quindi il numero deve arrivare dai metadati.
 *
 * ⛔ Il ripiego e' `1` e non `0`: il chip compare solo quando c'e' un'attesa
 * viva, quindi «zero richieste in attesa» sarebbe una frase falsa in un
 * riquadro che esiste proprio perche' una richiesta c'e'. Un metadato mancante
 * e' un'informazione persa, non un'attesa sparita.
 */
function quanteInAttesa(message: TalosMobileMessageView): number {
    const quante = message.metadata?.tool_authorization_pending_count
    return typeof quante === 'number' && Number.isFinite(quante) && quante > 0
        ? Math.round(quante)
        : 1
}

const { t } = useTalosI18n()

/*
 * ⭐ GESTITA-01 (owner 25/09/2026, «riga compatta»): una risposta sospesa su un permesso, VUOTA e già decisa, non è più
 * una bolla a sé con «La richiesta di autorizzazione è stata gestita.»: sparisce, e la risposta che la segue porta in cima
 * «Permesso concesso/negato: <strumento>», una riga per strumento (l'esito viene da `authorizationOutcome`, letto
 * dall'attività `tool.authorization`). Se il modello aveva scritto qualcosa la bolla resta e la riga prende il posto di
 * «gestita». Senza esito leggibile resta tutto com'era: nessun esito inventato.
 */
function sospesaVuotaRisolta(message: TalosMobileMessageView | undefined): boolean {
    return Boolean(message && message.role === 'assistant' && !message.content.trim() && checkpointDi(message)
        && !attesaViva(message) && message.authorizationOutcome?.length)
}
/*
 * ⭐⭐ P4-ter passo 2 (02/10/2026) — le righe di compattazione salvate nella storia (decisione owner «Una riga nella
 * storia»): quella col record diventa il separatore; quella «annullata» non si disegna e spegne il separatore che nomina.
 */
interface TalosCompattazioneVista {
    at: string, tokenPrima: number | null, tokenDopo: number | null
    /** D-MO-12 (Codice su r4): il riassunto senza il modello e perché; `annullabile:false` per quella a mano. */
    ripiego: boolean, ragione: string | null, annullabile: boolean
    /** Telefono 0.1.48: ciò che si è accorciato per stare nella finestra del modello (`chatCompattazione.ts`). */
    accorciati: { esiti?: unknown, scambi?: unknown } | null
}
function compattazioneDi(message: TalosMobileMessageView): TalosCompattazioneVista | null {
    if (message.role !== 'system') return null
    const voce = message.metadata?.[TALOS_METADATA_COMPATTAZIONE] as { record?: { at?: unknown, tokenPrima?: unknown, tokenDopo?: unknown }, ripiego?: unknown, ragione?: unknown, annullabile?: unknown, accorciati?: unknown } | undefined
    const record = voce?.record
    if (!record || typeof record.at !== 'string') return null
    const numero = (valore: unknown) => (typeof valore === 'number' && Number.isFinite(valore) ? valore : null)
    return {
        at: record.at, tokenPrima: numero(record.tokenPrima), tokenDopo: numero(record.tokenDopo),
        ripiego: voce?.ripiego === true, ragione: typeof voce?.ragione === 'string' ? voce.ragione : null, annullabile: voce?.annullabile !== false,
        accorciati: voce?.accorciati && typeof voce.accorciati === 'object' ? voce.accorciati as { esiti?: unknown, scambi?: unknown } : null,
    }
}
/** D-MO-12: la compattazione di r4 non riuscita («Conversazione non riassunta · <motivo>»). */
function compattazioneFallitaDi(message: TalosMobileMessageView): { motivo: string | null, dettaglio: string | null } | null {
    if (message.role !== 'system') return null
    const voce = message.metadata?.[TALOS_METADATA_COMPATTAZIONE_FALLITA] as { motivo?: unknown, dettaglio?: unknown } | undefined
    if (!voce) return null
    return { motivo: typeof voce.motivo === 'string' ? voce.motivo : null, dettaglio: typeof voce.dettaglio === 'string' ? voce.dettaglio : null }
}
function annullamentoDi(message: TalosMobileMessageView): string | null {
    if (message.role !== 'system') return null
    const at = (message.metadata?.[TALOS_METADATA_COMPATTAZIONE_ANNULLATA] as { at?: unknown } | undefined)?.at
    return typeof at === 'string' && at ? at : null
}
/** K3-RISDEL, K3-AP1 e K3 piano: le righe che solo il Codice su r4 produce (risultato di un sotto-agente, carte d'approvazione, domande, piano; «Ferma tutto», 29/10: gli agenti fermati). */
const delCodiceR4 = (m: TalosMobileMessageView) => m.role === 'system' && Boolean(m.metadata?.[TALOS_METADATA_RISULTATO_DELEGA] || m.metadata?.[TALOS_METADATA_APPROVAZIONE] || m.metadata?.[TALOS_METADATA_DOMANDA] || m.metadata?.[TALOS_METADATA_FERMATO] || m.metadata?.[TALOS_METADATA_PIANO] || m.metadata?.[TALOS_METADATA_FIGLIE_FERMATE] || m.metadata?.[TALOS_METADATA_SENZA_CARTA] || m.metadata?.[TALOS_METADATA_AGENTE_ESTERNO] || m.metadata?.[TALOS_METADATA_AVVISO_NUCLEO])
const TalosCodiceR4RigaDiSistema = defineAsyncComponent(() => import('@/components/codice/TalosCodiceR4RigaDiSistema.vue'))
// ⛔ Nel `v-memo` di ogni riga: il separatore cambia per una riga che arriva DOPO di lui.
const compattazioniAnnullate = computed(() => new Set(props.messages.map(annullamentoDi).filter((at): at is string => at !== null)))
const TalosMobileCompactionRow = defineAsyncComponent(() => import('@/components/chat/TalosMobileCompactionRow.vue'))
const TalosMobileCompactionProgress = defineAsyncComponent(() => import('@/components/chat/TalosMobileCompactionProgress.vue'))

/*
 * ⛔ Owner 20/10/2026 (righe perse dopo le approvazioni, Pad): con TRE permessi nello stesso turno i messaggi salvati sono quattro
 * — la pausa del primo giro, due riprese che si fermano di nuovo, la ripresa che risponde —, e ognuno porta solo i giri che ha
 * eseguito lui. Le bolle sospese vuote e decise si nascondono, ma la risposta ereditava solo dalla precedente DIRETTA e mai le sue
 * righe: sparivano le righe dei primi due giri e due ricevute su tre. Ora eredita la CATENA intera, ricevute, ragionamento e righe,
 * nell'ordine; i messaggi sul disco restano quelli di prima (come i gruppi di risposta di Hermes, `response-group.tsx:45`: si
 * unisce il contenitore, non le righe salvate).
 *
 * E durante una ripresa (`sending`) l'ultima sospesa la assorbe la risposta in volo: una bolla sola, non due.
 */
function assorbitaDallaSeguente(index: number): boolean {
    if (!sospesaVuotaRisolta(props.messages[index])) return false
    const seguente = props.messages[index + 1]
    return seguente ? seguente.role === 'assistant' : Boolean(props.sending)
}
/** Le bolle sospese nascoste che questa risposta assorbe, dalla più vecchia. */
function catenaAssorbita(index: number): TalosMobileMessageView[] {
    const catena: TalosMobileMessageView[] = []
    for (let indice = index - 1; indice >= 0 && assorbitaDallaSeguente(indice); indice -= 1) catena.unshift(props.messages[indice]!)
    return catena
}
/** Per il `v-memo`: la riga va ridisegnata se la sua catena cambia, anche oltre la precedente diretta. */
function firmaCatena(index: number): string {
    return catenaAssorbita(index).map((anello) => `${anello.id}:${anello.authorizationOutcome?.length ?? 0}`).join('|')
}
function esitiDellaCatena(catena: readonly TalosMobileMessageView[]): { tool: string, concesso: boolean }[] {
    return catena.flatMap((anello) => anello.authorizationOutcome ?? [])
}
function esitiDaMostrare(message: TalosMobileMessageView, index: number): readonly { tool: string, concesso: boolean }[] {
    const propri = checkpointDi(message) && !attesaViva(message) && !assorbitaDallaSeguente(index) ? message.authorizationOutcome ?? [] : []
    return [...esitiDellaCatena(catenaAssorbita(index)), ...propri]
}
/** I pezzi della linea del tempo di un anello: la sua sequenza salvata, o il solo ragionamento se non ne ha. */
function pezziDellAnello(anello: TalosMobileMessageView): unknown[] {
    if (haSequenza(anello)) return anello.metadata.talos_sequenza as unknown[]
    const ragionamento = anello.reasoning?.trim()
    return ragionamento ? [{ tipo: 'ragionamento', testo: ragionamento }] : []
}
/**
 * La linea del tempo da disegnare (N13), o `null` se nessuno — né la risposta né la catena che assorbe — ha giri di attrezzi:
 * allora il messaggio si mostra come sempre. Il formato è quello del metadata: la convalida resta a `TalosMobileAttivitaDelTurno`.
 */
function sequenzaDaMostrare(message: TalosMobileMessageView, index: number): unknown[] | null {
    const catena = catenaAssorbita(index)
    if (!haSequenza(message) && !catena.some(haSequenza)) return null
    const pezzi = catena.flatMap(pezziDellAnello)
    if (haSequenza(message)) return [...pezzi, ...(message.metadata.talos_sequenza as unknown[])]
    const ragionamento = message.reasoning?.trim()
    if (ragionamento) pezzi.push({ tipo: 'ragionamento', testo: ragionamento })
    if (message.content.trim()) pezzi.push({ tipo: 'testo', testo: message.content })
    return pezzi
}
/*
 * GESTITA-RAG-01 (owner 25/09/2026, «spostarlo nella risposta»): la bolla sospesa nascosta non porta via il suo
 * «Ragionamento»: la risposta che la assorbe mostra un solo blocco, prima i passi sospesi e poi il proprio.
 */
function ragionamentoDaMostrare(message: TalosMobileMessageView, index: number): string {
    // ⭐ N13: con una sequenza il ragionamento (anche quello della catena) sta al suo posto, giro per giro, dentro la linea del tempo.
    if (sequenzaDaMostrare(message, index)) return ''
    const ereditati = catenaAssorbita(index).map((anello) => anello.reasoning?.trim() ?? '')
    return [...ereditati, message.reasoning?.trim() ?? ''].filter(Boolean).join('\n\n')
}
/**
 * La risposta in volo che continua dopo «Consenti» assorbe l'ultima sospesa e la sua catena: le ricevute e le righe di prima le
 * disegna lei, sopra quelle che stanno arrivando (`TalosMobileStreamingReply`).
 */
const ereditataDalVolo = computed(() => {
    const ultimo = props.messages.length - 1
    if (ultimo < 0 || !props.sending || !assorbitaDallaSeguente(ultimo)) return null
    const catena = [...catenaAssorbita(ultimo), props.messages[ultimo]!]
    return { esiti: esitiDellaCatena(catena), sequenza: catena.flatMap(pezziDellAnello) }
})
/** ⭐ N13 (owner 02/10, decisioni del 09/10): il messaggio porta la sequenza ordinata di ragionamento, attrezzi e testo. */
function haSequenza(message: TalosMobileMessageView): boolean {
    return message.role === 'assistant' && Array.isArray(message.metadata?.talos_sequenza)
}
const TalosMobileAttivitaDelTurno = defineAsyncComponent(() => import('@/components/chat/TalosMobileAttivitaDelTurno.vue'))

/**
 * ⭐ Riepilogo dei passi (bozzetto 08/12/2026, screen 3): «piani approvati» are steps of the turn. On r4 the plan card is born right
 * under the reply that called `present_plan` (`conCartaNelGiro`): the cards between this reply and the next message that is not a
 * card go to its timeline, which picks the approved plans (`talosPianiApprovati`, in the lazy chunk: this list is in the start
 * bundle, 08/12/2026 669.554 over 669.000). In the row's `v-memo` too: a plan approved AFTER the reply was drawn redraws it.
 */
function carteDopo(index: number): TalosMobileMessageView[] {
    let fine = index + 1
    while (props.messages[fine]?.role === 'system') fine += 1
    return props.messages.slice(index + 1, fine)
}

/**
 * ⭐⭐⭐ FASE 2 — quando compare una risposta, si ritirano le misure del
 * motore che l'ha prodotta.
 *
 * ⛔ Si guarda «lunghezza + id dell'ultimo» e non l'array: il negozio fa
 * `messages.push(view)` sullo STESSO array, quindi il riferimento non cambia
 * mai e un `watch` sull'array non scatterebbe una volta sola. È il genere di
 * difetto che avrebbe passato build, typecheck e lettura, e si sarebbe visto
 * solo come una riga che non compare mai.
 *
 * `immediate`: il primo giro serve a OSSERVARE gli id già a schermo, non ad
 * assegnare — aprire una chat piena non deve regalare una misura all'ultimo
 * messaggio di ieri (la guardia vera è dentro il composabile).
 */
watch(
    () => `${props.messages.length}:${props.messages[props.messages.length - 1]?.id ?? ''}`,
    () => !props.senzaMisureLocali && talosAggiornaMisureDeiMessaggi(props.messages),
    { immediate: true },
)

/** Le misure di questa risposta, se sono state prese. Quasi sempre `null`. */
function misureDi(messaggio: TalosMobileMessageView) {
    return props.senzaMisureLocali ? null : talosMisureDelMessaggio(messaggio.id)
}




/**
 * ⛔ I nomi INTERNI non si mostrano mai: `device_torch` non dice niente a
 * nessuno. Si passa dal catalogo delle etichette, lo stesso che usa la riga
 * dell'attivita' — due nomi per la stessa cosa e' un difetto gia' aperto (#41).
 */
function azioniFatte(metadata: unknown): string[] {
    const righe = (metadata as Record<string, unknown> | null)?.[TALOS_METADATA_AZIONI]
    if (!Array.isArray(righe)) return []
    return righe.map((riga) => {
        const nome = (riga as { tool?: string })?.tool ?? ''
        const chiave = TALOS_TOOL_LABEL_KEYS[nome]
        return chiave ? t(chiave) : (talosDynamicToolFallbackLabel(nome) ?? nome)
    })
}
/**
 * ⛔ La risposta si è fermata perché ha esaurito la lunghezza — rilievo #16b.
 *
 * Solo `true` conta: una chiave assente vuol dire «finita normalmente», e un
 * avviso su ogni risposta insegnerebbe a dubitare anche di quelle intere.
 */
/** ⭐⭐ P4-quinquies: solo `true` conta, come per la fermata al limite. */
function azioneNonEseguita(metadata: unknown): boolean {
    return (metadata as Record<string, unknown> | null)?.[TALOS_METADATA_AZIONE_NON_ESEGUITA] === true
}
function siEFermataAlLimite(metadata: unknown): boolean {
    return (metadata as Record<string, unknown> | null)?.[TALOS_METADATA_TRONCATA] === true
}
/** ⛔⛔ D-LOC-1: la fermata è caduta dentro una chiamata, e il ciclo l'ha chiusa senza eseguirla. Solo `true` conta. */
function chiamataTroncata(metadata: unknown): boolean {
    return (metadata as Record<string, unknown> | null)?.[TALOS_METADATA_CHIAMATA_TRONCATA] === true
}

const PlainMessage = defineComponent({
    props: { content: { type: String, required: true } },
    setup(plainProps) {
        return () => h('p', { class: 'whitespace-pre-wrap break-words [overflow-wrap:anywhere]' }, plainProps.content)
    },
})
const TalosMobileMessageContent = defineAsyncComponent({
    loader: () => import('@/components/chat/TalosMobileMessageContent.vue'),
    delay: 0,
    loadingComponent: PlainMessage,
})
const TalosMobileBrowserActivity = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileBrowserActivity.vue'),
)
// The streaming subtree owns the UAX #29 tables used by smooth reveal. Keep it
// isolated from the initial app chunk while preserving its direct store
// subscription and the message-list render boundary.
const TalosMobileStreamingReply = defineAsyncComponent(
    () => import('@/components/chat/TalosMobileStreamingReply.vue'),
)
const copyStatus = ref('')
const TalosMobileMessageFile = defineAsyncComponent(() => import('./TalosMobileMessageFile.vue'))
const TalosMobileMessageEdit = defineAsyncComponent(() => import('./TalosMobileMessageEdit.vue'))
const editTarget = ref<{ messageId: string; lastMessageId: string; hasLater: boolean } | null>(null)
/**
 * Owner 24/10/2026 «Come Happy» (`MarkdownView.tsx:38-63`): col dito il testo dei messaggi non si seleziona da sé (la selezione di
 * Android arrivava insieme alle azioni, foto 97); «Seleziona testo» lo apre qui, intero, dove si seleziona liberamente.
 */
const testoDaSelezionare = ref<string | null>(null)
// Owner 24/10/2026 «Testo reso, pulito» (revisione del blocco 3, S4): il foglio mostra il testo come appare, non il Markdown. Il
// parser arriva con un import dinamico come `TalosMobileMessageContent`, che a quel punto l'ha già caricato.
async function apriSelezione(message: TalosMobileMessageView): Promise<void> {
    const [{ testoResoDelMarkdown }, { talosMessaggioMostrato }] = await Promise.all([import('@/lib/chat/testoReso'), import('@/lib/chat/testoMostrato')])
    testoDaSelezionare.value = testoResoDelMarkdown(talosMessaggioMostrato(message))
}
function editMessage(message: TalosMobileMessageView): void {
    if (props.sending) return
    const last = props.messages.at(-1)
    if (last) editTarget.value = { messageId: message.id, lastMessageId: last.id, hasLater: last.id !== message.id }
}

// R1-5 — the in-flight reply lives in TalosMobileStreamingReply, which alone
// subscribes to streamingText: a token burst no longer re-diffs this list.

// R2-11 — ONE row-action grammar (competitor pattern: long-press a message
// for its actions, the same gesture as the chat rows). The hold clicks the
// SAME overflow trigger — no second menu implementation. Trade-off accepted
// per competitor behavior: in-message long-press text selection gives way to
// the actions menu (Copy lives there; code blocks keep their own Copy).
const MESSAGE_HOLD_MS = 500
const MESSAGE_HOLD_SLOP_PX = 10
let messageHoldTimer: ReturnType<typeof setTimeout> | null = null
let messageHoldOrigin: { x: number; y: number } | null = null
let suppressNextMessageClick = false

function clearMessageHold(): void {
    if (messageHoldTimer !== null) clearTimeout(messageHoldTimer)
    messageHoldTimer = null
    messageHoldOrigin = null
}

/** Il dito o il mouse dell'ultimo gesto: il menu di sistema si ferma solo dopo un dito (col mouse resta quello del browser). */
let ultimoPuntatore = ''
function onMessageContextMenu(event: MouseEvent): void {
    if (ultimoPuntatore === 'touch') event.preventDefault()
}

function onMessagePointerDown(event: PointerEvent): void {
    ultimoPuntatore = event.pointerType
    clearMessageHold()
    // Il dito può fermarsi prima dello scorrimento orizzontale o della selezione del codice.
    if (event.target instanceof Element && event.target.closest('button, a, summary, input, textarea, pre, .talos-message-table-scroll')) return
    messageHoldOrigin = { x: event.clientX, y: event.clientY }
    const article = event.currentTarget as HTMLElement
    messageHoldTimer = setTimeout(() => {
        // Order matters: open the menu FIRST (reka opens on click, proven by
        // TalosMobileMessageActions.test.ts), THEN arm suppression. If we set
        // the flag first, our own programmatic click bubbles through the
        // article's @click.capture guard and gets preventDefault()'d before
        // it reaches reka (root cause of the R2-11 dead menu). Suppression is
        // only for the finger's trailing real click after the hold.
        article.querySelector<HTMLButtonElement>('[data-message-overflow-trigger]')?.click()
        suppressNextMessageClick = true
        clearMessageHold()
    }, MESSAGE_HOLD_MS)
}

function onMessagePointerMove(event: PointerEvent): void {
    if (!messageHoldOrigin) return
    if (Math.abs(event.clientX - messageHoldOrigin.x) > MESSAGE_HOLD_SLOP_PX
        || Math.abs(event.clientY - messageHoldOrigin.y) > MESSAGE_HOLD_SLOP_PX) clearMessageHold()
}

function onMessageClickCapture(event: MouseEvent): void {
    // The click that ends the long-press is part of the gesture.
    if (suppressNextMessageClick) {
        suppressNextMessageClick = false
        event.preventDefault()
        event.stopPropagation()
    }
}

// Meta timestamps age honestly: a shared `now` ticks every 30s so "just now"
// does not persist forever on an idle thread.
const now = ref(new Date())
let nowTicker: ReturnType<typeof setInterval> | null = null
onMounted(() => {
    nowTicker = setInterval(() => { now.value = new Date() }, 30_000)
})
onBeforeUnmount(() => {
    clearMessageHold()
    if (nowTicker) clearInterval(nowTicker)
})

// F2-T2 calm thread: consecutive same-sender messages group together —
// Il gruppo resta identificabile; ogni messaggio conserva meta, azioni e metriche.
function isGrouped(index: number): boolean {
    const current = props.messages[index]
    const previous = props.messages[index - 1]
    // GESTITA-01: la bolla sospesa assorbita da questa risposta è nascosta: la risposta ha la sua intestazione.
    if (previous && assorbitaDallaSeguente(index - 1)) return false
    return Boolean(previous && current.role !== 'system' && previous.role === current.role)
}



function modelLabel(message: TalosMobileMessageView): string {
    // Attribution is assistant-only: a human never answers "with" a model.
    if (message.role !== 'assistant') return ''
    const id = message.model_profile_id
    if (!id) return ''
    /*
     * Owner 2026-08-06: «spunta tutto il percorso del modello e non solo il
     * nome, stampando una riga enorme sotto la risposta».
     *
     * Il ripiego sull'identificativo esiste per i casi in cui il profilo non
     * c'è — un modello cancellato dopo aver risposto, una chat riaperta prima
     * che il catalogo sia pronto — ed è lì che serve di più: sta dicendo con
     * cosa è stata scritta una risposta che qualcuno rilegge mesi dopo. Deve
     * restare leggibile.
     */
    return props.modelLabels?.[id] ?? talosShortModelLabel(id)
}

// R1-5 — precomputed once per messages change (was findIndex+slice+some PER
// assistant row inside the render: O(n²) each pass).
const hasPreviousUserById = computed(() => {
    const map = new Map<string, boolean>()
    let seenUser = false
    for (const message of props.messages) {
        map.set(message.id, seenUser)
        if (message.role === 'user') seenUser = true
    }
    return map
})

function hasPreviousUser(messageId: string): boolean {
    if (hasPreviousUserById.value.get(messageId) === true) return true
    // Defect #4: the window is paged. An assistant message that OPENS the
    // loaded page usually has its prompt on the page above, so hiding Retry
    // there would make the action blink in and out as you scroll.
    return props.hasOlderMessages === true && props.messages[0]?.id === messageId
}

function hasMemoryDisclosure(message: TalosMobileMessageView): boolean {
    return message.role !== 'system'
        && Array.isArray(message.metadata.used_memories)
        && message.metadata.used_memories.length > 0
}

// Owner 2026-07-29: memory provenance remains per-turn, but repeated pills are
// thread noise. Cache one chronological winner for the materialized window;
// prepending an older page deterministically moves, never duplicates, it.
const firstMemoryDisclosureMessageId = computed(
    () => props.messages.find(hasMemoryDisclosure)?.id ?? null,
)

async function copyMessage(message: TalosMobileMessageView): Promise<void> {
    try {
        // Pigro: gli appunti servono al tocco su «Copia», non alla prima schermata (pezzo d'avvio, 0.1.54).
        const [{ writeTalosClipboardText }, { talosMessaggioMostrato }] = await Promise.all([import('@/services/clipboard'), import('@/lib/chat/testoMostrato')])
        await writeTalosClipboardText(talosMessaggioMostrato(message))
        copyStatus.value = t('chat.messageCopied')
    } catch {
        copyStatus.value = t('chat.messageCopyFailed')
    }
}

/**
 * Immagini nel visore; file utente in chip e file assistente in schede ricche.
 *
 * Split here rather than branched inside one loop so the two have different
 * markup entirely — a thumbnail is not a chip with a different icon.
 */
function imageAttachments(message: TalosMobileMessageView) {
    return (message.attachments ?? []).filter((entry) => entry.media_type.startsWith('image/'))
}

function fileAttachments(message: TalosMobileMessageView) {
    return (message.attachments ?? []).filter((entry) => !entry.media_type.startsWith('image/'))
}


function relativeTime(iso: string): string {
    return talosRelativeTime(props.oraMostrata ? props.oraMostrata(iso) : iso, now.value, {
        justNow: t('chat.justNow'),
        minutesAgo: count => t('chat.minutesAgo', { count }),
        hoursAgo: count => t('chat.hoursAgo', { count }),
        daysAgo: count => t('chat.daysAgo', { count }),
    })
}

function messageStateLabel(state: string): string {
    if (state === 'pending') return t('chat.statePending')
    if (state === 'failed') return t('chat.stateFailed')
    if (state === 'cancelled') return t('chat.stateCancelled')
    return state
}

// Le sessioni rilette dal Codice possono essere prive dell’ora.
function tempoRisposta(message: TalosMobileMessageView): string {
    const ora = relativeTime(message.created_at)
    if (message.state === 'persisted') return ora
    return [ora, messageStateLabel(message.state)].filter(Boolean).join(' · ')
}
</script>

<template>
    <div
        class="talos-calm-thread mx-auto flex min-w-0 w-full max-w-[820px] flex-col [overflow-x:clip] px-3 py-4"
        data-testid="talos-mobile-message-list"
        :data-text-scale="props.textScale ?? 'balanced'"
        :style="{ fontSize: talosChatTextSize(props.textScale) }"
    >
        <!-- Defect #4 (SF): paging had no visible state at all — no spinner and
             no affordance, so on a thread whose first page did not overflow
             there was no way to reach the older messages, and no sign the app
             was working when it was. -->
        <div
            v-if="props.hasOlderMessages"
            data-testid="talos-older-messages"
            class="mb-2 flex items-center justify-center gap-2 text-2xs text-[var(--talos-muted)]"
        >
            <span v-if="props.loadingOlderMessages" class="talos-typing-pulse" aria-hidden="true"></span>
            <span>{{ props.loadingOlderMessages ? $t('chat.loadingEarlier') : $t('chat.scrollEarlier') }}</span>
        </div>

        <article
            v-for="(message, index) in messages"
            :key="message.id"
            v-message-entrance="message.state"
            v-memo="[message, messages[index - 1]?.role, messages[index - 1]?.authorizationOutcome, messages[index - 1]?.reasoning, firmaCatena(index), ...carteDopo(index), messages[index + 1]?.role, sending, modelLabels, messageStyle, textScale, hasOlderMessages, pendingAuthorizationIds, diagnostica, firstMemoryDisclosureMessageId, now, compattazioniAnnullate.size, azioni, oraMostrata]"
            :data-message-id="message.id"
            :data-message-kind="message.role"
            :data-state="message.state"
            :data-dallo-streaming="natiDalloStreaming.has(message.id) ? 'true' : undefined"
            :data-grouped="isGrouped(index) ? 'true' : undefined"
            class="chat-message talos-chat-message flex min-w-0 max-w-full flex-col"
            :class="[message.role === 'user' ? 'user-message items-end' : 'assistant-message items-start', assorbitaDallaSeguente(index) || annullamentoDi(message) ? 'hidden' : '']"
            @pointerdown="message.role !== 'system' && onMessagePointerDown($event)"
            @pointermove="onMessagePointerMove($event)"
            @pointerup="clearMessageHold()"
            @pointercancel="clearMessageHold()"
            @click.capture="onMessageClickCapture($event)"
            @contextmenu="onMessageContextMenu($event)"
        >
            <TalosMobileCompactionRow
                v-if="compattazioneDi(message)"
                :token-prima="compattazioneDi(message)!.tokenPrima"
                :token-dopo="compattazioneDi(message)!.tokenDopo"
                :annullata="compattazioniAnnullate.has(compattazioneDi(message)!.at)"
                :ripiego="compattazioneDi(message)!.ripiego"
                :ragione="compattazioneDi(message)!.ragione"
                :annullabile="compattazioneDi(message)!.annullabile"
                :accorciati="compattazioneDi(message)!.accorciati"
                @annulla="emit('undoCompaction', compattazioneDi(message)!.at)"
            />
            <TalosMobileCompactionRow
                v-else-if="compattazioneFallitaDi(message)"
                :token-prima="null"
                :token-dopo="null"
                :annullata="false"
                stato="non-riuscita"
                :motivo="compattazioneFallitaDi(message)!.motivo"
                :dettaglio="compattazioneFallitaDi(message)!.dettaglio"
            />
            <template v-else-if="annullamentoDi(message)" />
            <TalosCodiceR4RigaDiSistema v-else-if="delCodiceR4(message)" :message="message" />
            <TalosMobileStatusMessage v-else-if="message.role === 'system'" :message="message" />
            <template v-else>
                <TalosMobileAssistantHeader v-if="message.role === 'assistant'">
                    <span class="talos-meta-riga">
                        <span class="talos-meta-tempo">{{ tempoRisposta(message) }}</span>
                        <span v-if="modelLabel(message)" class="talos-meta-modello">
                            <bdi class="talos-meta-nome">{{ modelLabel(message) }}</bdi>
                        </span>
                    </span>
                </TalosMobileAssistantHeader>
                <TalosMobileReasoningBlock
                    v-if="message.role === 'assistant' && ragionamentoDaMostrare(message, index)"
                    :reasoning="ragionamentoDaMostrare(message, index)"
                />
                <div
                    class="talos-message-bubble min-w-0 [overflow:clip]"
                    data-testid="talos-message-surface"
                    :class="message.role === 'user' ? 'user-bubble' : ['assistant-text', { 'assistant-bubble': props.messageStyle === 'bubbles' }]"
                    :data-message-kind="message.role"
                >
                    <!--
                        ⛔ L'attesa si disegna da cio' che e' VERO ADESSO.

                        ## Il difetto, riprodotto sul Pad il 2026-08-08

                        In chat c'era «una richiesta di autorizzazione e' in
                        attesa» e sullo schermo non c'era ne' la scheda ne' il
                        pulsante per richiamarla. Il turno non si chiudeva e lo
                        strumento non partiva.

                        La causa non era una condizione sbagliata: era che
                        quella frase e' un MESSAGGIO, scritto una volta e mai
                        piu' toccato, mentre la scheda e il pulsante vivono
                        sullo stato corrente. Risolta la richiesta, la frase
                        resta — e manda a cercare qualcosa che non esiste.

                        ## Le due meta' della cura

                        Se l'attesa e' viva, la riga e' un BOTTONE: e' la porta,
                        non l'annuncio di una porta altrove. Se non lo e' piu',
                        la riga parla al passato e nessuno la insegue.
                    -->
                    <!-- ⛔ SEGNALINO, NON COMANDO — owner 2026-08-10, seconda
                         passata: «l'icona prima del testo è solo un segnalino
                         per far capire che la chat ha parlato ad alta voce su
                         richiesta… non deve apparire se non si chiede».

                         La prima versione l'aveva fatto diventare un pulsante,
                         e il comando era sparito da sotto: due errori in uno.
                         Il comando sta accanto a «copia», sempre; questo dice
                         soltanto «questa risposta l'hai fatta leggere».

                         ⛔ Icona DIVERSA da quella del comando, e non e' un
                         vezzo: due disegni uguali per una cosa che si preme e
                         una che si guarda insegnano a premere quella sbagliata.

                         ⛔ ALLINEAMENTO PER LINEA DI BASE, misurato sul Pad.

                         Col `mt-1` fisso, e poi anche con `h-[1lh]` e
                         `items-start`, i due rettangoli erano: icona `top 359`,
                         prima riga del testo `top 371` — DODICI pixel di
                         scarto, e non era il margine del paragrafo (`mt: 0`).
                         Un allineamento per BORDO deve indovinare da dove
                         comincia il blocco accanto, e ci sono sempre dodici
                         pixel che non gli hai detto.

                         `items-baseline` non indovina: mette la base
                         dell'icona sulla base della prima riga, che e' la
                         stessa linea su cui poggiano le lettere. Il mezzo
                         `em` di scarto e' il compenso ottico — una `x` poggia
                         sulla base, un cerchio la attraversa.
                    -->
                    <!-- ⛔ ACCANTO, NON SOPRA — owner 2026-08-10, terza passata,
                         con lo SCHERMO in mano: «icona deve essere ACCANTO al
                         testo non sopra». La versione prima metteva il segnalino
                         come fratello del contenuto dentro una colonna, e un
                         contenuto di blocco lo spinge su una riga tutta sua.
                         Il DOM diceva «c'e'» ed era vero; lo screenshot diceva
                         DOVE, ed era sbagliato. Serve la RIGA: icona nella
                         colonnina a sinistra, testo che le sta a fianco.
                         `items-start` la tiene sulla PRIMA riga anche quando la
                         risposta e' lunga. -->
                    <div class="flex min-w-0 max-w-full items-baseline gap-1.5">
<!-- ⭐⭐ IL MICROFONO STA SUL MESSAGGIO DETTATO, non sulla risposta letta.

                         Owner 2026-08-11: «quando premo il pulsante sound
                         spunta l'icona microfono accanto al testo. Questo non
                         deve succedere». Aveva ragione, e la riga di prima era:

                             message.role === 'assistant'
                             && parla.lette.value.has(message.id)

                         cioè il microfono marcava «TALOS ha LETTO questo» — il
                         momento esatto in cui TALOS parla e nessuno sta
                         ascoltando al microfono. Il simbolo giusto sulla cosa
                         sbagliata.

                         ⛔ E mentre TALOS legge non ci va NIENTE al suo posto:
                         il pulsante dell'audio diventa già «Interrompi», e un
                         secondo segno per lo stesso stato è rumore. -->

                        <span
                            v-if="message.role === 'user' && message.metadata?.dictated === true"
                            data-testid="talos-message-dictated"
                            class="inline-flex shrink-0 translate-y-[0.15em] items-center text-current opacity-70"
                            :title="$t('chat.dictated')"
                            :aria-label="$t('chat.dictated')"
                        >
                            <Mic class="size-4" aria-hidden="true" />
                        </span>
                        <!--
                            ⭐⭐⭐ LA RISPOSTA SI LEGGE SEMPRE, E L'AVVISO E' UN CHIP.

                            ## Il difetto, fotografato dall'owner il 2026-08-17

                            «bisogna levare questo avviso che spunta, dovrebbe
                            spuntare nella chat ma invece si vede questa orribile
                            enorme sezione: e' una cosa che dice la chat ma viene
                            stampata in questo chip».

                            Erano DUE difetti sovrapposti, e il secondo peggiore:

                            1. `chatController` incollava la stringa dell'avviso
                               DENTRO il testo del messaggio (`join('\n\n')`), e
                               questo riquadro mostrava `message.content` — cioe'
                               la prosa del modello PIU' l'avviso, tutto dentro
                               un bottone.
                            2. ⛔ E il bottone stava al posto di
                               `TalosMobileMessageContent`, con un `v-else`.
                               Quindi la risposta del modello non veniva
                               nemmeno renderizzata: niente markdown, niente
                               elenchi, niente grassetti — testo crudo dentro un
                               riquadro bordato. Chi legge non vede un avviso:
                               vede la sua risposta rovinata.

                            ⇒ Le due cose sono due cose. Il messaggio si disegna
                            come qualunque altro, e l'avviso e' un chip SOTTO —
                            piccolo, con la sua frase, toccabile.

                            ⛔ La ricerca sui pattern di chat del 2026 dice la
                            stessa cosa: gli stati pendenti sono elementi
                            separati, mai testo inline, e la carta passa da
                            «pending» a «risolto» senza toccare il messaggio.
                        -->
                        <div class="min-w-0 flex-1">
                            <TalosMobileEsitiPermesso :esiti="esitiDaMostrare(message, index)" />
                            <TalosMobileAttivitaDelTurno
                                v-if="sequenzaDaMostrare(message, index)"
                                :salvata="sequenzaDaMostrare(message, index)"
                                :testo="message.content"
                                :durata-ms="typeof message.metadata?.durataMs === 'number' ? message.metadata.durataMs : undefined"
                                riepilogo
                                :carte="carteDopo(index)"
                                :apri-percorso="apriPercorso"
                                @apri-file="emit('apriAllegato', $event)"
                            />
                            <TalosMobileMessageContent v-else :content="message.content" :ruolo="message.metadata?.cards ? 'passi' : message.role" line-breaks />
                            <button
                                v-if="attesaViva(message)"
                                type="button"
                                data-testid="talos-authorization-pending-open"
                                class="talos-pressable mt-2 flex min-h-touch w-full items-center gap-2 rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel-soft)] px-3 py-2.5 text-left text-sm font-medium text-[var(--talos-text)]"
                                @click="emit('reviewAuthorization')"
                            >
                                <ShieldQuestion class="size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                                <!--
                                    ⛔ Due frasi, non una col numero dentro: con due
                                    richieste la riga diceva «2 richiesta di
                                    autorizzazione … è in attesa». In italiano nome
                                    e verbo si accordano, e un {count} davanti a una
                                    frase singolare sbaglia sempre tranne che a uno.
                                    È lo stesso difetto di «1 contese», chiuso poche
                                    ore prima in un altro punto.

                                    Due chiavi e non il pipe di vue-i18n: quello
                                    vuole `$tc`, che qui non si usa da nessuna parte
                                    — ed è la forma già scelta per
                                    `doctor.callCountOne`/`callCountMany`.

                                    ⛔ Il binario singolare/plurale è GIUSTO per le
                                    due lingue che spediamo: in CLDR italiano e
                                    inglese hanno due categorie, `one` e `other`.
                                    Si romperebbe su arabo (sei) o russo (tre): chi
                                    aggiunge una di quelle lingue deve passare a
                                    `Intl.PluralRules`, non aggiungere una terza
                                    chiave qui.
                                -->
                                <span class="min-w-0 flex-1 wrap-anywhere">{{ quanteInAttesa(message) === 1
                                    ? $t('chat.toolAuthorizationPendingOne')
                                    : $t('chat.toolAuthorizationPendingMany', { count: quanteInAttesa(message) }) }}</span>
                                <ChevronRight class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
                            </button>
                            <p
                                v-else-if="checkpointDi(message) && !message.authorizationOutcome?.length"
                                data-testid="talos-authorization-pending-done"
                                class="mt-2 text-xs leading-5 text-[var(--talos-muted)]"
                            >{{ $t('chat.toolAuthorizationSettled') }}</p>
                        </div>
                    </div>
                    <!-- Owner 2026-07-26: the "Sources" pill, under the answer
                         and never above it — you read the claim, then check what
                         it rests on. -->
                    <TalosMobileSourcesChip
                        v-if="Array.isArray(message.metadata.sources) && message.metadata.sources.length"
                        :sources="message.metadata.sources as never"
                    />
                    <!-- ⛔⛔ COSA E' STATO FATTO, scritto da TALOS.
                         MISURATO 2026-08-10: col motore locale la torcia si
                         spegne davvero e la chat scrive «the tool_results do
                         not contain what the user asked for». La frase resta
                         quella del modello; questa riga dice cosa e' successo. -->
                    <div
                        v-if="talosHaAzioniDaMostrare(message.metadata)"
                        data-testid="talos-actions-done"
                        class="mt-1.5 inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-md border border-current/25 bg-black/5 px-2 py-1 text-2xs leading-4"
                    >
                        <CircleCheck class="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{{ $t('chat.actionsDone') }}</span>
                        <span class="opacity-80">{{ azioniFatte(message.metadata).join(' · ') }}</span>
                    </div>
                    <!-- ⭐⭐ P4-quinquies: «nessuno strumento è partito» — vedi TalosMobileAzioneNonEseguita.vue. -->
                    <TalosMobileAzioneNonEseguita v-if="azioneNonEseguita(message.metadata)" />
                    <!-- ⛔⛔ SI È FERMATA A METÀ (rilievo #16b) e «Continua» (CONT, 25/09): vedi TalosMobileFermataAlLimite.vue. -->
                    <TalosMobileFermataAlLimite
                        v-if="siEFermataAlLimite(message.metadata)"
                        :mostra-continua="index === messages.length - 1 && !sending"
                        :azione="chiamataTroncata(message.metadata)"
                        @continua="emit('continueAfterLimit', message.id)"
                    />
                    <!-- ⭐⭐⭐ LE SCHEDE: lo stato con cui si può ancora
                         parlare, non l'esito. Owner 2026-08-13, dopo il testa a
                         testa con Gemini: loro dopo «accendi la torcia»
                         lasciano l'interruttore dentro la chat, noi dicevamo
                         «fatto» e chiudevamo il discorso. -->
                    <TalosMobileSchedaAzione
                        v-if="message.metadata?.cards"
                        :metadata="message.metadata"
                        :diagnostica="diagnostica"
                    />


                    <!-- Owner 2026-07-25 Library: injected-doc disclosure stays
                         in metadata and is not repeated as visual chrome. -->
                    <div
                        v-if="message.attachments?.length"
                        class="mt-2 flex max-w-full flex-wrap gap-1.5"
                        role="list"
                        :aria-label="$t('chat.attachedFiles')"
                    >
                        <!-- An image is SHOWN. Owner 2026-07-27: a photo
                             rendered as a chip with its filename is the one
                             thing a photo is not. -->
                        <TalosMobileMessageImage
                            v-for="attachment in imageAttachments(message)"
                            :key="attachment.id"
                            :file-id="attachment.vault_file_id ?? attachment.id"
                            :name="attachment.display_name"
                            role="listitem"
                            :data-message-attachment-id="attachment.id"
                        />
                        <!-- Owner 26/10: un file che si sa dove sta è un pulsante (si apre al tocco); gli altri restano etichette -->
                        <TalosMobileMessageFileChip
                            v-for="attachment in fileAttachments(message).filter(() => message.role !== 'assistant')"
                            :key="attachment.id"
                            :attachment="attachment"
                            :apri-percorso="apriPercorso"
                            @apri-allegato="emit('apriAllegato', $event)"
                        />
                    </div>
                    <TalosMobileBrowserActivity
                        v-if="message.browserActivities?.length"
                        :activities="message.browserActivities"
                    />
                </div>
                <!-- ⛔ B2 (terza revisione privacy 0.1.54): documenti di altre chat entrati dopo il consenso ⇒ il passo sulla risposta. -->
                <p v-if="message.role === 'assistant' && message.metadata?.[TALOS_METADATA_LIBRARY_CERCATA] === true" data-testid="talos-library-searched"
                    class="mt-1 inline-flex items-center gap-1 text-2xs text-[var(--talos-muted)]" role="status"
                ><BookMarked class="size-3.5" aria-hidden="true" />{{ $t('chat.librarySearched') }}</p>
                <p v-if="message.role === 'assistant' && message.metadata.interrupted === true"
                    data-testid="talos-message-interrupted" class="mt-2 text-xs text-[var(--talos-muted)]" role="status"
                >{{ $t('chat.messageInterrupted') }}</p>
                <div v-if="message.role === 'assistant' && fileAttachments(message).length" role="list" :aria-label="$t('chat.attachedFiles')" class="mt-2 w-full max-w-[72ch] space-y-2">
                    <TalosMobileMessageFile v-for="attachment in fileAttachments(message)" :key="attachment.id"
                        :attachment="attachment" :data-message-attachment-id="attachment.id" />
                </div>
                <TalosCodiceR4Letto v-if="message.metadata?.[TALOS_METADATA_LETTO]" :voce="(message.metadata[TALOS_METADATA_LETTO] as VoceLettoR4)" :ora-mostrata="oraMostrata" />
                <div v-if="message.role !== 'assistant' || message.id === firstMemoryDisclosureMessageId" data-testid="talos-message-meta" class="talos-message-meta mt-1 flex max-w-[92%] flex-wrap items-center justify-end gap-1.5 px-1 text-2xs text-[var(--talos-muted)]">
                    <template v-if="message.role !== 'assistant'">
                        <!-- K3-B2 (Pad, 15/10): senza ora (storia rigiocata di r4) solo chi parla, mai «Tu ·» col punto appeso. -->
                        <span>{{ message.role === 'user' ? $t('chat.you') : 'Talos' }}<template v-if="relativeTime(message.created_at)"> · {{ relativeTime(message.created_at) }}</template></span>
                        <span v-if="message.state !== 'persisted'"> · {{ messageStateLabel(message.state) }}</span>
                        <!-- ⭐⭐ owner 10/12 21:40: Library di altre chat entrata su richiesta ⇒ il passo si vede. -->
                        <span v-if="message.metadata?.[TALOS_METADATA_LIBRARY_CERCATA] === true" data-testid="talos-library-searched"
                            class="inline-flex items-center gap-1"><BookMarked class="size-3.5" aria-hidden="true" />{{ $t('chat.librarySearched') }}</span>
                    </template>
                    <div
                        v-if="message.id === firstMemoryDisclosureMessageId"
                        data-testid="talos-used-memories"
                        class="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md border border-current/25 bg-black/5 px-2 py-1 text-2xs leading-4"
                        :title="(message.metadata.used_memories as Array<{ title?: string }>).map((entry) => entry?.title ?? '').join(' · ')"
                    >
                        <BookMarked class="size-3.5 shrink-0" aria-hidden="true" />
                        {{ (message.metadata.used_memories as unknown[]).length === 1
                            ? $t('chat.memoryUsedOne')
                            : $t('chat.memoryUsedMany', { count: (message.metadata.used_memories as unknown[]).length }) }}
                    </div>
                </div>

                <TalosMobileMessageActions
                    :message="message"
                    :busy="sending"
                    :can-retry="message.role === 'assistant' && hasPreviousUser(message.id)"
                    :azioni="azioni"
                    @select-text="apriSelezione"
                    @copy="copyMessage"
                    @edit="editMessage"
                    @reuse="emit('reuse', $event.id)"
                    @resend="emit('resend', $event.id)"
                    @retry="emit('retry', $event.id)"
                    @save-to-library="emit('saveToLibrary', $event.id)"
                    @share="emit('share', $event.id)"
                    @details="emit('details', $event.id)"
                    @delete="emit('delete', $event.id)"
                />
                <!--
                    ⛔ SOTTO le azioni, come nello screenshot di PocketPal che
                    l'owner ha portato il 2026-09-10: prima ciò che si preme,
                    poi il dato che si legge. Sopra le icone diventerebbe la
                    prima cosa che l'occhio incontra dopo la risposta, e non è
                    quello che conta di più in quel punto.
                -->

                <TalosMobileLocalMetricsRow
                    v-if="misureDi(message) !== null"
                    :misure="misureDi(message)"
                />
            </template>
        </article>

        <!-- R1-5: the streaming tail subscribes to the store on its own — a
             token burst re-renders only that subtree, never this list. -->
        <TalosMobileStreamingReply :ereditata="ereditataDalVolo" />
        <TalosMobileCompactionProgress v-if="compattazioneInCorso || compattazioneControllo" :fase="compattazioneInCorso ? 'riassunto' : 'controllo'" />
        <TalosMobileMessageEdit v-if="editTarget" v-bind="editTarget" @close="editTarget = null" />
        <TalosMobileComposerSheet
            v-if="testoDaSelezionare !== null"
            :title="$t('chat.selectTextTitle')"
            testid="talos-message-select-sheet"
            @close="testoDaSelezionare = null"
        >
            <p
                data-testid="talos-message-select-sheet-text"
                class="select-text whitespace-pre-wrap break-words px-1 pb-[var(--talos-space-section)] text-[length:var(--text-md)] leading-[1.7] text-[var(--talos-text)]"
            >{{ testoDaSelezionare }}</p>
            <button
                type="button"
                data-testid="talos-message-select-sheet-close"
                class="talos-pressable min-h-touch w-full rounded-[var(--talos-radius-control)] border border-[var(--talos-border)] text-sm text-[var(--talos-text)]"
                @click="testoDaSelezionare = null"
            >{{ $t('common.close') }}</button>
        </TalosMobileComposerSheet>
        <span data-testid="talos-mobile-message-action-status" class="sr-only" role="status" aria-live="polite">{{ copyStatus }}</span>
    </div>
</template>

<style>
/* Owner 24/10/2026 «Come Happy»: col dito la selezione del testo sta in «Seleziona testo», non sul messaggio (due menu, foto 97). */
@media (pointer: coarse) {
    .talos-chat-message { -webkit-user-select: none; user-select: none; }
}
</style>
