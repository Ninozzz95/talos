/**
 * ⛔ K3-A — gli eventi di sessione di r4 diventano i messaggi della chat (ledger `LEDGER-K3-CODICE-COME-LA-CHAT-2026-10-15.md`).
 *
 * Owner 15/10/2026: «Voglio che il codice sia allineato a come funziona l'interfaccia chat … una volta per tutte»; decisioni «Stessi
 * componenti della chat» e «Dentro K3, su r4». Il Codice mostra la sua conversazione con `TalosMobileMessageList` e le righe N13
 * (`sequenzaDelTurno.ts`): qui il flusso di r4 diventa quei messaggi.
 *
 * Il flusso (Nino1, 15/10, `harness-ui/src/agui-events.mjs` @ 8bfe38fa8) è nello stile di AG-UI ma non compatibile sul filo
 * con l'SDK ufficiale: nomi PascalCase, niente `ToolCallEnd` (chiude `ToolCallResult`), estensioni proprie. Quindi un adattatore
 * nostro, TOLLERANTE: un tipo sconosciuto o un campo storto lascia lo stato com'è, mai un'eccezione. Il client del desktop lancia, e
 * il 10/09 un `ToolCallOutput` sconosciuto gli ha fatto morire un giro.
 *
 * La storia arriva rigiocando lo stesso flusso, coi delta fusi; il dal vivo a grana di token. Le due vie devono dare gli STESSI
 * messaggi (prova R4EV-03): niente qui dipende da come sono spezzati i delta.
 */
import type { TalosMobileMessageAttachmentView, TalosMobileMessageView } from '@/components/chat/mobileChatTypes'
import {
    TALOS_METADATA_SEQUENZA,
    talosSequenzaDaSalvare,
    type TalosAttrezzoDelGiro,
    type TalosConfineDelGiro,
    type TalosEsitoAttrezzo,
    type TalosRisultatoAttrezzo,
    talosUscitaSalvataValida,
} from '@/lib/chat/sequenzaDelTurno'
import type { TalosAttesaDelPiano } from '@/lib/chatgpt/attesaLimite'
import { TALOS_METADATA_RISULTATO_DELEGA, vociRisultatoDelegaR4 } from './risultatiDelegaR4'
import { esitoDellaChiamataR4 } from './esitoAttrezzoR4'
import { argomentiPerLoSchermoR4 } from './maschereArgomentiR4'
import { oscuraPerStruttura } from '../../../../../harness-ui/src/forme-di-segreto.mjs'
import { istantaneaR4, type IstantaneaR4 } from './impostazioniDalVivoR4'
import { TALOS_METADATA_APPROVAZIONE, type VoceApprovazioneR4 } from './approvazioneChiave'
import { TALOS_METADATA_DOMANDA, type EsitoDomandaR4, type VoceDomandaR4 } from './domandaChiave'
import { TALOS_METADATA_FERMATO, type VoceFermatoR4 } from './fermatoChiave'
import { TALOS_METADATA_LETTO, type VoceLettoR4 } from './lettoChiave'
import { voceFiglieFermateR4 } from './fermaTuttoR4'
import { TALOS_METADATA_FIGLIE_FERMATE } from './figlieFermateChiave'
import { TALOS_METADATA_AGENTE_ESTERNO, type VoceAgenteEsternoR4 } from './agenteEsternoChiave'
import { voceAgenteEsternoR4 } from './agentiEsterniR4'
import { TALOS_METADATA_AVVISO_NUCLEO, type VoceAvvisoNucleoR4 } from './avvisiNucleoChiave'
import { siRiscriveR4, voceAvvisoNucleoR4 } from './avvisiNucleoR4'
import { TALOS_METADATA_SENZA_CARTA, type VoceSenzaCartaR4 } from './senzaCartaChiave'
import { voceSenzaCartaR4 } from './senzaCartaR4'
import { FRASI_SOLO_IMMAGINE_R4, bollaPerLaRigiocataR4 } from './allegatiR4'
import { TALOS_METADATA_PIANO, type PropostaPianoR4, type VocePianoR4 } from './pianoChiave'
import { leggiEventoPianoR4 } from './pianoEventoR4'
import { conLeCarteAperte, conIlPermessoAperto } from './carteAperteR4'
import { fineMutaR4, interpretaCompattazioneR4, type CompattazioneR4, type StatoRigaVivaR4 } from './compattazioneR4'
import { eventoPerLoSchermoR4 } from './confineDatiR4'
import { TALOS_METADATA_COMPATTAZIONE, TALOS_METADATA_COMPATTAZIONE_ANNULLATA, TALOS_METADATA_COMPATTAZIONE_FALLITA } from '@/lib/chat/compattazioneChiavi'

/**
 * ⛔ K3-C3a2: come dire alla persona un testo che r4 manda con la sua chiave (`testoDelServerR4` con la lingua dell'app). Senza,
 * resta la frase inglese del server: l'adattatore resta puro e non sa niente della lingua.
 */
export interface OpzioniEventiR4 {
    testoDelServer?: (chiave: string | null | undefined, params: unknown, riserva: string) => string
    /**
     * Un errore che r4 manda col solo `code` (senza `messageChiave`), detto nella lingua dell'app dal dizionario del telefono
     * (`fraseDelGiroR4`); un codice sconosciuto torna la riserva. Visto sul Pad il 21/10: LOCAL_ENGINE_BUSY in inglese.
     * Also for an event without a code (empty), and with the `classe` of the fault; `dettaglio` is the original text the sentence replaces.
     */
    testoDelCodice?: (codice: string, riserva: string, classe: string | null) => string | { frase: string; dettaglio: string | null }
    /** K3 piano: la sessione di questa conversazione; un `talos.plan` di un'altra sessione non è suo (`parsePlanEvent`). */
    sessioneId?: string | null
    /** Riga 19 (116 C): una frase del dizionario dell'app per chiave; senza, resta la riserva inglese del server. */
    testoDaChiave?: (chiave: string, riserva: string) => string
}

/** K3 piano: il modo e il permesso che r4 annuncia (`talos.impostazioni-sessione`); `dalVivo` falso se viene dalla storia rigiocata. */
export interface ImpostazioniSessioneR4 {
    modalitaOperativa: 'normale' | 'piano' | null
    permessi: string | null
    motivo: string | null
    dalVivo: boolean
    /** IMPOSTAZIONI-DAL-VIVO (r4 `f573cdc93`): la fotografia intera con la sua versione; assente da un PC più vecchio. */
    istantanea?: IstantaneaR4 | null
}

export interface EventoSseR4 {
    id: number | null
    dati: Record<string, unknown>
}

export interface GiroInCorsoR4 {
    testo: string
    ragionamento: string
    confini: TalosConfineDelGiro[]
    attivi: TalosAttrezzoDelGiro[]
}

/** Lo stato interno del giro aperto: non è interfaccia, la vista è `inCorso`. */
interface GiroInterno {
    runId: string
    at: string
    /** The model of the turn (`RunStarted.contesto.modello`), when the server says it. */
    modello?: string
    testo: string
    ragionamento: string
    messaggioId: string | null
    confini: { testo: number; ragionamento: number; chiamate: string[] }[]
    chiamate: Record<string, { name: string; argomenti: string; finita: boolean; esito?: TalosEsitoAttrezzo; risultato?: TalosRisultatoAttrezzo }>
    /** K3-RISDEL: un risultato è arrivato dentro il giro e la parte già scritta è un messaggio a sé. */
    diviso?: boolean
    /**
     * ⛔ ESC-01..03 (prova 6 del guardiano, 27/10/2026): le parti del giro già diventate messaggi (una carta, un risultato consegnato),
     * per id del messaggio. Un `ToolCallResult` la cui chiamata sta in una di loro aggiorna quella parte, come la mappa unica
     * `toolCallNomi` del desktop (`legacy/app.js:394`, `:23346`); si azzera col giro.
     */
    parti?: Record<string, GiroInterno>
}

export interface ConversazioneR4 {
    messaggi: TalosMobileMessageView[]
    inCorso: GiroInCorsoR4 | null
    ultimaSequenza: number | null
    storiaFinita: boolean
    /** @internal il giro aperto */
    readonly giro: GiroInterno | null
    /** @internal K3-C Accoda: il `redirectId` di un «Indirizza ora» in volo (da `RunRedirectRequested` al suo esito) */
    readonly reindirizzo?: string
    /** K3 piano: l'ultimo `talos.impostazioni-sessione`. */
    impostazioni?: ImpostazioniSessioneR4
    /** K3 piano: il modello ha chiesto il Piano (`request_plan_mode`) e il giro che lo usa non è ancora partito: la fascia. */
    pianoRichiesto?: boolean
    /** K3 piano: l'ultima revisione arrivata DAL VIVO su una carta che c'era già (l'avviso «Piano aggiornato»); `sequenza` la distingue. */
    revisioneDalVivo?: { planId: string; revision: number; sequenza: number | null }
    /** D-MO-12: la riga viva del riassunto che il giro aspetta (inizio o ultimo passo); `null` quando non c'è. */
    rigaViva?: StatoRigaVivaR4 | null
    /** @internal un riassunto in sottofondo è in corso: i suoi passi non aprono la riga viva */
    readonly inSottofondo?: boolean
    /**
     * ⛔ Allegati apribili (owner 26/10; r4 7d1d3d7dd, revisione A-F1): la radice della sessione (`RunStarted.contesto.cartella`) e la
     * cartella di PARTENZA dove stanno i file della chat (`contesto.cartellaBase`, assente quando coincide). Arrivano col giro che
     * disegna la bolla, quindi un chip si prova «dentro» già al primo disegno.
     */
    cartelle?: { radice: string; base: string }
    /** Riga 19 (116 C): l'accesso a ChatGPT si rinnova a metà del giro aperto (solo dal vivo, mai nella storia); `dal` in ms. */
    rinnovoAccesso?: { requestId: string; dal: number } | null
    /** Il piano ChatGPT è finito e r4 aspetta: riprende da solo a `riprendeAlle` (ms assoluti, quindi vale anche dalla storia). */
    attesaDelPiano?: ({ requestId: string } & TalosAttesaDelPiano) | null
}

/** I campi degli argomenti che dicono «su che cosa» lavora un attrezzo: il dettaglio della riga. */
const CAMPI_DETTAGLIO = ['percorso', 'path', 'file', 'comando', 'command', 'query', 'url', 'pattern'] as const

const testo = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/**
 * `timestamp` di AG-UI (BaseEvent, facoltativo): millisecondi dall'epoca. In r4 su RunStarted, RunFinished e RunError, dal vivo
 * e nella storia rigiocata (Nino1, 15/10, `b4e6b1f76`). Un valore storto non è un'ora.
 */
function oraDa(v: unknown): string {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return ''
    const data = new Date(v)
    return Number.isNaN(data.getTime()) ? '' : data.toISOString()
}

/** Il flusso SSE: blocchi separati da una riga vuota; `data:` uniti, `id:` numerico, commenti saltati, JSON storto saltato. */
export function leggiFlussoSse(sorgente: string): EventoSseR4[] {
    const eventi: EventoSseR4[] = []
    for (const blocco of sorgente.split(/\r?\n\r?\n/u)) {
        let id: number | null = null
        const dati: string[] = []
        for (const riga of blocco.split(/\r?\n/u)) {
            if (riga.startsWith('data:')) dati.push(riga.slice(5).replace(/^ /u, ''))
            else if (riga.startsWith('id:')) {
                const n = Number(riga.slice(3).trim())
                id = Number.isFinite(n) ? n : null
            }
        }
        if (dati.length === 0) continue
        try {
            const valore: unknown = JSON.parse(dati.join('\n'))
            if (valore && typeof valore === 'object' && !Array.isArray(valore)) eventi.push({ id, dati: valore as Record<string, unknown> })
        } catch {
            // un blocco storto non è un evento
        }
    }
    return eventi
}

export function creaConversazioneR4(): ConversazioneR4 {
    return { messaggi: [], inCorso: null, ultimaSequenza: null, storiaFinita: false, giro: null }
}

function dettaglio(argomenti: string): string | null {
    try {
        const valore: unknown = oscuraPerStruttura(JSON.parse(argomenti)) // P5 0.1.50: la riga corta con le maschere del PC
        if (!valore || typeof valore !== 'object') return null
        for (const campo of CAMPI_DETTAGLIO) {
            const v = (valore as Record<string, unknown>)[campo]
            if (typeof v === 'string' && v.trim()) return v
        }
    } catch {
        // argomenti ancora a metà, o storti
    }
    return null
}

function attrezzo(giro: GiroInterno, id: string, conStato = false): TalosAttrezzoDelGiro {
    const chiamata = giro.chiamate[id]
    // ⛔ Cura 0.2.9 (Pad): riga e corpo aperto vanno a schermo, quindi con le maschere del nucleo (`maschereArgomentiR4.ts`), come la
    // carta del consenso sotto; `chiamata.argomenti` resta quello vero (il modello e l'attrezzo non passano di qui).
    const argomenti = argomentiPerLoSchermoR4(chiamata.argomenti)
    const base: TalosAttrezzoDelGiro = {
        name: chiamata.name, detail: dettaglio(argomenti), ...(chiamata.esito ? { esito: chiamata.esito } : {}),
        // T8: il corpo della riga (argomenti e risultato), come lo apre il PC; solo in memoria, il Codice si rifà dagli eventi di r4
        ...(argomenti.trim() ? { argomenti } : {}), ...(chiamata.risultato ? { risultato: chiamata.risultato } : {}),
    }
    // `finita` solo nella vista dal vivo: il salvato resta nella forma di prima (l'esito invece resta, ESITO-RIGA)
    return conStato && chiamata.finita ? { ...base, finita: true } : base
}

function confiniDi(giro: GiroInterno, conStato = false): TalosConfineDelGiro[] {
    return giro.confini.map((c) => ({ testo: c.testo, ragionamento: c.ragionamento, attrezzi: c.chiamate.map((id) => attrezzo(giro, id, conStato)) }))
}

function vistaInCorso(giro: GiroInterno | null): GiroInCorsoR4 | null {
    if (!giro) return null
    const ultimo = giro.confini.at(-1)
    const attivi = ultimo ? ultimo.chiamate.filter((id) => !giro.chiamate[id].finita).map((id) => attrezzo(giro, id)) : []
    // ⛔ owner 22/10/2026: ogni chiamata dice se è finita, così l'ultimo confine non tiene «in corso» quelle col risultato
    return { testo: giro.testo, ragionamento: giro.ragionamento, confini: confiniDi(giro, true), attivi }
}

function conGiro(c: ConversazioneR4, giro: GiroInterno | null, extra: Partial<ConversazioneR4> = {}): ConversazioneR4 {
    return { ...c, ...extra, giro, inCorso: vistaInCorso(giro) }
}

type EsitoDelGiro = {
    stato: 'persisted' | 'failed'
    detto?: string | null
    errore?: { code: string | null; message: string }
    /** L'ora di RunFinished (owner 22/10/2026: «Ha lavorato per X»); `''` se r4 non l'ha mandata. */
    finitoAlle?: string
}

function messaggioDelGiro(giro: GiroInterno, esito: EsitoDelGiro, id: string): TalosMobileMessageView {
    const contenuto = giro.testo || esito.detto || ''
    const metadata: Record<string, unknown> = { origine: 'r4' }
    const sequenza = talosSequenzaDaSalvare(confiniDi(giro), giro.testo, giro.ragionamento, contenuto, (t) => t)
    if (sequenza) metadata[TALOS_METADATA_SEQUENZA] = sequenza
    // quanto è durato il giro, solo con le due ore vere (mai stimato)
    const durata = giro.at && esito.finitoAlle ? Date.parse(esito.finitoAlle) - Date.parse(giro.at) : Number.NaN
    if (Number.isFinite(durata) && durata > 0) metadata.durataMs = durata
    if (esito.errore) metadata.errore = esito.errore
    return {
        id,
        role: 'assistant',
        content: contenuto,
        created_at: giro.at,
        state: esito.stato,
        model_profile_id: null,
        run_id: giro.runId,
        metadata,
        reasoning: giro.ragionamento || null,
    }
}

const haDetto = (giro: GiroInterno) => Boolean(giro.testo || giro.ragionamento || giro.confini.length)

/**
 * K3-AP1/AP2: una carta di r4 (approvazione, domanda) nella conversazione. Ciò che il giro ha già detto (con la riga dell'attrezzo)
 * diventa un messaggio, sotto viene la carta, il giro continua vuoto: come un risultato consegnato (K3-RISDEL).
 */
function conCartaNelGiro(c: ConversazioneR4, giro: GiroInterno | null, id: string, metadati: Record<string, unknown>): ConversazioneR4 {
    return conMessaggioNelGiro(c, giro, {
        id, role: 'system', content: '', created_at: giro?.at ?? '', state: 'persisted', model_profile_id: null, run_id: giro?.runId ?? null,
        metadata: { origine: 'r4', ...metadati }, reasoning: null,
    })
}

/**
 * Telefono 0.1.56: l'avviso di un cambio fatto senza carta (`talos.senza-carta`). Una riga per `idAvviso`: l'annullo aggiorna la sua,
 * dov'è; l'avviso di prima, rigiocato, non cancella l'annullo (`aggiornaRigaAvvisoSenzaCarta` del PC).
 */
function conLAvvisoSenzaCarta(c: ConversazioneR4, giro: GiroInterno | null, voce: VoceSenzaCartaR4): ConversazioneR4 {
    const id = `senza-carta:${voce.idAvviso}`
    const prima = c.messaggi.find((m) => m.id === id)?.metadata[TALOS_METADATA_SENZA_CARTA] as VoceSenzaCartaR4 | undefined
    if (!prima) return conCartaNelGiro(c, giro, id, { [TALOS_METADATA_SENZA_CARTA]: voce })
    if (prima.annullato && !voce.annullato) return c
    return { ...c, messaggi: c.messaggi.map((m) => (m.id === id ? { ...m, metadata: { ...m.metadata, [TALOS_METADATA_SENZA_CARTA]: voce } } : m)) }
}

/**
 * Righe 321 e 322: il compito passato a Claude o Antigravity sul computer. Una riga per compito: `fine` aggiorna quella aperta della
 * stessa figlia, dov'è; la rigiocata non ne aggiunge una seconda; una figlia ripresa dopo la fine è un compito nuovo.
 */
function conLAgenteEsterno(c: ConversazioneR4, giro: GiroInterno | null, voce: VoceAgenteEsternoR4, sequenza: number | null | undefined): ConversazioneR4 {
    const sue = c.messaggi.filter((m) => (m.metadata[TALOS_METADATA_AGENTE_ESTERNO] as VoceAgenteEsternoR4 | undefined)?.sessioneFiglia === voce.sessioneFiglia)
    const aperta = sue.find((m) => (m.metadata[TALOS_METADATA_AGENTE_ESTERNO] as VoceAgenteEsternoR4).fase === 'avvio')
    if (voce.fase === 'fine' && aperta) {
        return { ...c, messaggi: c.messaggi.map((m) => (m.id === aperta.id ? { ...m, metadata: { ...m.metadata, [TALOS_METADATA_AGENTE_ESTERNO]: voce } } : m)) }
    }
    if (voce.fase === 'fine' ? sue.length : aperta) return c
    const id = `agente-esterno:${voce.sessioneFiglia}:${sequenza ?? sue.length}`
    return c.messaggi.some((m) => m.id === id) ? c : conCartaNelGiro(c, giro, id, { [TALOS_METADATA_AGENTE_ESTERNO]: voce })
}

/** Telefono 0.1.57: un avviso del nucleo (`avvisiNucleoR4.ts`). Una riga per chiave: se torna, si riscrive dov'è o non cambia niente. */
function conLAvvisoDelNucleo(c: ConversazioneR4, giro: GiroInterno | null, voce: VoceAvvisoNucleoR4): ConversazioneR4 {
    const id = `avviso-nucleo:${voce.tipo}:${voce.chiave}`
    const prima = c.messaggi.find((m) => m.id === id)?.metadata[TALOS_METADATA_AVVISO_NUCLEO] as VoceAvvisoNucleoR4 | undefined
    if (!prima) return conCartaNelGiro(c, giro, id, { [TALOS_METADATA_AVVISO_NUCLEO]: voce })
    if (!siRiscriveR4(prima, voce)) return c
    return { ...c, messaggi: c.messaggi.map((m) => (m.id === id ? { ...m, metadata: { ...m.metadata, [TALOS_METADATA_AVVISO_NUCLEO]: voce } } : m)) }
}

/**
 * Il flusso si riapre con `?after=`: le righe che «aspettano» si tolgono, perché una salvata nel frattempo non lo direbbe più; il server
 * rimanda quelle che aspettano ancora (`togliNoteInAttesa` del PC). Le «salvate» restano.
 */
export function senzaRigheInAttesaR4(c: ConversazioneR4): ConversazioneR4 {
    const restano = c.messaggi.filter((m) => {
        const voce = m.metadata[TALOS_METADATA_AVVISO_NUCLEO] as VoceAvvisoNucleoR4 | undefined
        return voce?.tipo !== 'riga-in-attesa' || voce.salvata
    })
    return restano.length === c.messaggi.length ? c : { ...c, messaggi: restano }
}

/** Un messaggio dentro il giro: la parte già detta diventa un messaggio a sé, sotto viene lui, il giro continua vuoto (K3-RISDEL). */
function conMessaggioNelGiro(c: ConversazioneR4, giro: GiroInterno | null, messaggio: TalosMobileMessageView): ConversazioneR4 {
    if (!giro || !haDetto(giro)) return { ...c, messaggi: [...c.messaggi, messaggio] }
    const parte = messaggioDelGiro(giro, { stato: 'persisted' }, giro.messaggioId ?? `${giro.runId}:parte-${c.messaggi.length}`)
    return conGiro(c, { ...giro, testo: '', ragionamento: '', messaggioId: null, confini: [], chiamate: {}, diviso: true, parti: conLaParte(giro, parte.id) },
        { messaggi: [...c.messaggi, parte, messaggio] })
}

/**
 * ⛔ Pad 0.1.52 (foto-0152-r4): un messaggio della persona preso dalla coda DENTRO il giro (`QueuedMessageDelivered` senza `origine`,
 * `session-registry.mjs` `codaMessaggiFn`) non si vedeva: è la sua bolla, come la disegna il PC (`legacy/app.js:26748-26761`,
 * `appendUserFollowUp`), con la copia per lo schermo (`bolla`) e le immagini. Una per voce di coda: la rigiocata la rimanda uguale.
 */
function conLaConsegnaDellaPersona(c: ConversazioneR4, giro: GiroInterno | null, evento: Record<string, unknown>): ConversazioneR4 {
    const consegna = testo(evento.testo)
    if (consegna === null || evento.origine !== undefined) return c
    const runId = giro?.runId ?? 'fuori'
    const id = testo(evento.codaId) ? `coda:${evento.codaId as string}` : `${runId}:coda-${c.messaggi.length}`
    if (c.messaggi.some((m) => m.id === id)) return c
    const bolla = { ...bollaDellaPersona(runId, consegna, { immagini: evento.immagini, bolla: evento.bolla }, giro?.at ?? ''), id }
    const alle = oraDellaLettura(evento.timestamp)
    if (alle === null) return conMessaggioNelGiro(c, giro, bolla)
    // riga 316, N1f-P4: letti uno dopo l'altro hanno una riga sola, sull'ultimo (`messaggi-in-attesa.js`, `segnaLetto`)
    const precedente = c.messaggi.at(-1)
    const segno = giro && haDetto(giro) ? undefined : precedente?.metadata?.[TALOS_METADATA_LETTO] as VoceLettoR4 | undefined
    const voce: VoceLettoR4 = { alle, quante: (segno?.quante ?? 0) + 1, dalVivo: c.storiaFinita }
    const prima = segno ? { ...c, messaggi: [...c.messaggi.slice(0, -1), senzaSegnoDiLettura(precedente!)] } : c
    return conMessaggioNelGiro(prima, giro, { ...bolla, metadata: { ...bolla.metadata, [TALOS_METADATA_LETTO]: voce } })
}

/** L'ora che il nucleo scrive nella consegna, in millisecondi. Un PC di prima non la manda: niente riga, mai un'ora inventata. */
function oraDellaLettura(valore: unknown): string | null {
    if (typeof valore !== 'number' || !(valore > 0)) return null
    const ora = new Date(valore)
    return Number.isNaN(ora.getTime()) ? null : ora.toISOString()
}
function senzaSegnoDiLettura(m: TalosMobileMessageView): TalosMobileMessageView {
    const { [TALOS_METADATA_LETTO]: _segno, ...metadata } = m.metadata
    return { ...m, metadata }
}

/** ESC-01..03: la parte appena diventata messaggio resta raggiungibile dai risultati che arriveranno dopo (per id del messaggio). */
function conLaParte(giro: GiroInterno, id: string): Record<string, GiroInterno> {
    const { parti, ...parte } = giro
    return { ...(parti ?? {}), [id]: parte }
}

/** Il risultato di una chiamata: com'è andata (ESITO-RIGA, come la decide il PC) e il testo per il corpo della riga (T8). */
function conIlRisultato(chiamata: GiroInterno['chiamate'][string], evento: Record<string, unknown>): GiroInterno['chiamate'][string] {
    const esito = esitoDellaChiamataR4(chiamata.name, evento)
    const risultato: TalosRisultatoAttrezzo = {
        contenuto: typeof evento.content === 'string' ? evento.content : '',
        ...(typeof evento.stdout === 'string' && evento.stdout ? { stdout: evento.stdout } : {}),
        ...(typeof evento.stderr === 'string' && evento.stderr ? { stderr: evento.stderr } : {}),
    }
    // M8 (T6): l uscita lunga salvata dal nucleo arriva come campo tipato; solo nella forma nota (`talosUscitaSalvataValida`)
    const uscitaSalvata = talosUscitaSalvataValida(evento.uscitaSalvata)
    if (uscitaSalvata) risultato.uscitaSalvata = uscitaSalvata
    return { ...chiamata, finita: true, risultato, ...(esito ? { esito } : {}) }
}

/** ESC-01..03: un risultato per una chiamata di una parte già scritta ridisegna quel messaggio (stesso id, stesso posto, stessa ora). */
function conIlRisultatoInUnaParte(c: ConversazioneR4, giro: GiroInterno, id: string, evento: Record<string, unknown>): ConversazioneR4 {
    const voce = Object.entries(giro.parti ?? {}).find(([, parte]) => parte.chiamate[id])
    if (!voce) return c
    const [messaggioId, parte] = voce
    const prima = c.messaggi.find((m) => m.id === messaggioId)
    if (!prima) return c
    const aggiornata: GiroInterno = { ...parte, chiamate: { ...parte.chiamate, [id]: conIlRisultato(parte.chiamate[id]!, evento) } }
    const nuovo = { ...messaggioDelGiro(aggiornata, { stato: 'persisted' }, messaggioId), created_at: prima.created_at }
    return conGiro(c, { ...giro, parti: { ...giro.parti, [messaggioId]: aggiornata } },
        { messaggi: c.messaggi.map((m) => (m.id === messaggioId ? nuovo : m)) })
}

/*
 * ⭐ D-MO-12 (ledger `LEDGER-RIGA-VIVA-CODICE-2026-10-21.md`) — la compattazione di r4 come la disegna il desktop
 * (`legacy/app.js:23752-23810` @ f87c8f800, `applicaEventoCompattazioneLegacy`):
 *  · l'inizio del riassunto ATTESO apre la riga viva; quello in sottofondo no (owner 15/10: «solo il separatore»);
 *  · un passo AGGIORNA la riga aperta e non la crea: un passo effimero arrivato dopo la fine riaccenderebbe una riga che nessuno spegne;
 *  · la fine chiude la riga e lascia il separatore (anche quando il riassunto l'ha fatto TALOS senza il modello), la riga «non
 *    riassunta», o niente se il riassunto ha ceduto il motore al giro che parte (contratto §8);
 *  · l'annullamento lascia la sua riga, che spegne il separatore che nomina (la lista della chat lo fa già).
 * Il separatore entra nel giro come le carte (`conCartaNelGiro`): la parte già detta resta un messaggio a sé, prima di lui.
 */
function conLaCompattazione(c: ConversazioneR4, giro: GiroInterno | null, evento: CompattazioneR4, sequenza: number | null): ConversazioneR4 {
    if (evento.tipo === 'inizio') {
        if (evento.motivo === 'background') return { ...c, inSottofondo: true }
        // il riassunto in sottofondo può essere ancora in corso: il suo segno resta, la sua fine non chiuderà questa riga
        return { ...c, rigaViva: evento }
    }
    if (evento.tipo === 'progresso') {
        // ogni passo del riassunto in sottofondo porta `motivo:'background'` (`session-registry.mjs:5589`): basta quello per scartarlo
        if (evento.motivo === 'background' || !c.rigaViva) return c
        return { ...c, rigaViva: evento }
    }
    if (evento.tipo === 'annullata') {
        const id = `compattazione-annullata:${evento.at}`
        if (c.messaggi.some((m) => m.id === id)) return c
        return conCartaNelGiro(c, giro, id, { [TALOS_METADATA_COMPATTAZIONE_ANNULLATA]: { at: evento.at } })
    }
    /*
     * Revisione avversaria (2): la fine del riassunto in SOTTOFONDO (senza `giro`: «ceduta», o riuscita mentre la persona ha già
     * scritto) non chiude la riga del riassunto che il giro nuovo aspetta. Spegne solo il sottofondo.
     */
    const delSottofondo = evento.giro === undefined && c.inSottofondo === true && c.rigaViva != null && c.rigaViva.motivo !== 'manuale'
    const chiusa: ConversazioneR4 = delSottofondo ? { ...c, inSottofondo: false } : { ...c, rigaViva: null, inSottofondo: false }
    if (evento.compattato && evento.at) {
        const id = `compattazione:${evento.at}`
        if (chiusa.messaggi.some((m) => m.id === id)) return chiusa
        return conCartaNelGiro(chiusa, giro, id, {
            [TALOS_METADATA_COMPATTAZIONE]: {
                record: { at: evento.at, tokenPrima: evento.tokenPrima, tokenDopo: evento.tokenDopo },
                ...(evento.ripiego ? { ripiego: true, ragione: evento.ragione } : {}),
                annullabile: evento.annullabile,
            },
        })
    }
    // compattata senza `at`: è vera, ma senza identificativo non ha un separatore (né un annullo). Non si inventa.
    if (evento.compattato || fineMutaR4(evento)) return chiusa
    // revisione avversaria (6): la stessa fine rigiocata non raddoppia la riga (id dalla sequenza, o dal giro e dal motivo)
    const id = `compattazione-fallita:${sequenza ?? `g${evento.giro ?? '-'}:${evento.motivo ?? ''}:${evento.dettaglio ?? ''}`}`
    if (chiusa.messaggi.some((m) => m.id === id)) return chiusa
    return conCartaNelGiro(chiusa, giro, id, {
        [TALOS_METADATA_COMPATTAZIONE_FALLITA]: { motivo: evento.motivo, dettaglio: evento.dettaglio },
    })
}

/**
 * Revisione avversaria (1): la compattazione chiesta a mano (`POST …/compact`) non manda un `talos.compattazione {fase:'inizio'}`: r4
 * manda solo i passi `motivo:'manuale'` e, se riesce, la fine. Come il desktop (`compattaConversazioneLegacy`), la riga la apre chi
 * chiede, prima della POST, e la chiude al ritorno; chiudendo non si spegne una riga del giro che non è sua.
 */
export function conRigaVivaAMano(c: ConversazioneR4, aperta: boolean): ConversazioneR4 {
    if (aperta) return { ...c, rigaViva: { tipo: 'inizio', motivo: 'manuale' } }
    return c.rigaViva?.motivo === 'manuale' ? { ...c, rigaViva: null } : c
}

/** La fine del giro chiude una riga viva rimasta aperta (desktop: la barra si spegne a fine giro). */
const senzaRigaViva = (c: ConversazioneR4): ConversazioneR4 => (c.rigaViva || c.inSottofondo || c.rinnovoAccesso || c.attesaDelPiano
    ? { ...c, rigaViva: null, inSottofondo: false, rinnovoAccesso: null, attesaDelPiano: null } : c)

/*
 * Riga 19 dell'audit 0.1.53 (decisione 116 C), come il PC (`provider-retry.js` e `context-separator.js`):
 *   · `talos.provider-retry` sul canale `rinnovo-accesso` apre la riga viva «Rinnovo l'accesso a ChatGPT · N s»: solo dal vivo (l'evento
 *     non è durevole: dalla storia conterebbe secondi passati), solo per il giro aperto; la chiude il suo `fine` o la fine del giro;
 *   · `talos.accesso-chatgpt` (durevole) è la riga QUIETA: una sola riga di stato, nessun tasto, una per `at` (la rigiocata non la
 *     raddoppia). Un esito che questa versione non conosce non si dice, come il PC.
 */
const FRASI_ACCESSO_CHATGPT: Record<string, [string, string]> = {
    rinnovato: ['chat.chatgptAccess.renewed', 'chat.chatgptAccess.renewed'],
    ripreso: ['chat.chatgptAccess.resumed', 'chat.chatgptAccess.resumed'],
    rientrato: ['chat.chatgptAccess.signedInAgain', 'chat.chatgptAccess.signedInAgainSending'],
    raggiunto: ['chat.chatgptAccess.reachedAgain', 'chat.chatgptAccess.reachedAgainSending'],
}
function conLAccessoChatgpt(c: ConversazioneR4, giro: GiroInterno | null, valore: unknown, opzioni: OpzioniEventiR4): ConversazioneR4 {
    const v = (valore && typeof valore === 'object' ? valore : {}) as Record<string, unknown>
    const esito = testo(v.esito)
    const at = testo(v.at)
    const frasi = esito !== null && Object.hasOwn(FRASI_ACCESSO_CHATGPT, esito) ? FRASI_ACCESSO_CHATGPT[esito] : null
    if (v.schema !== 'talos.accesso-chatgpt.v1' || !frasi || !at) return c
    const id = `accesso-chatgpt:${at}`
    if (c.messaggi.some((m) => m.id === id)) return c
    const riserva = testo(v.testo) ?? ''
    const chiave = frasi[v.allInvio === true ? 1 : 0]
    const content = (opzioni.testoDaChiave ? opzioni.testoDaChiave(chiave, riserva) : riserva).trim()
    if (!content) return c
    return conMessaggioNelGiro(c, giro, {
        id, role: 'system', content, created_at: at, state: 'persisted', model_profile_id: null, run_id: giro?.runId ?? null,
        metadata: { origine: 'r4' }, reasoning: null,
    })
}
function conIlRinnovoAccesso(c: ConversazioneR4, giro: GiroInterno | null, valore: unknown): ConversazioneR4 {
    const v = (valore && typeof valore === 'object' ? valore : {}) as Record<string, unknown>
    const requestId = testo(v.requestId)
    if (v.schema !== 'talos.provider-retry.v1' || !requestId) return c
    if (v.fase === 'fine') return c.rinnovoAccesso?.requestId === requestId ? { ...c, rinnovoAccesso: null } : c
    const dal = v.at
    if (v.fase !== 'invio' || !c.storiaFinita || !giro || v.runId !== giro.runId || !Number.isSafeInteger(dal) || (dal as number) < 1) return c
    return { ...c, rinnovoAccesso: { requestId, dal: dal as number } }
}
/**
 * The other channel of `talos.provider-retry`: the ChatGPT plan ran out and the engine waits for it to come back (tablet, 31/12/2026:
 * 11 minutes of «taking longer than usual»). Attempts are counted as the PC does (`provider-retry.js`): the first call is not one.
 */
function conIlLimiteDelPiano(c: ConversazioneR4, giro: GiroInterno | null, valore: unknown): ConversazioneR4 {
    const v = (valore && typeof valore === 'object' ? valore : {}) as Record<string, unknown>
    const requestId = testo(v.requestId)
    if (v.schema !== 'talos.provider-retry.v1' || !requestId) return c
    if (v.fase !== 'attesa') return c.attesaDelPiano?.requestId === requestId ? { ...c, attesaDelPiano: null } : c
    if (v.motivo !== 'limite-del-piano' || v.httpStatus !== 429 || !giro || v.runId !== giro.runId) return c
    const [riprendeAlle, tentativo, massimi] = [v.retryAt, v.tentativo, v.tentativiMassimi] as number[]
    // Past 8.64e15 a number is not a date: writing its hour would throw inside the page.
    if (![riprendeAlle, tentativo, massimi].every((n) => Number.isSafeInteger(n) && n > 0) || riprendeAlle > 8.64e15) return c
    return { ...c, attesaDelPiano: { requestId, riprendeAlle, tentativo: Math.max(1, tentativo - 1), totale: Math.max(1, massimi - 1) } }
}
const SETTE_GIORNI_MS = 7 * 24 * 60 * 60_000
/** The wait on THIS device's clock (the time is the PC's). More than seven days away it is not a wait to announce: the turn shows as usual. */
export function attesaDelPianoQuiR4(attesa: ConversazioneR4['attesaDelPiano'], oraDelPc: (ms: number) => number = (ms) => ms): ConversazioneR4['attesaDelPiano'] | null {
    if (!attesa) return null
    const riprendeAlle = oraDelPc(attesa.riprendeAlle)
    return Math.abs(riprendeAlle - Date.now()) <= SETTE_GIORNI_MS ? { ...attesa, riprendeAlle } : null
}

/** L'esito che chiude una carta (`ApprovalResolved`, `UserQuestionResolved`); una richiesta ignota non cambia niente. */
function conEsitoDellaCarta(c: ConversazioneR4, id: string, chiave: string, esito: unknown): ConversazioneR4 {
    const indice = c.messaggi.findIndex((m) => m.id === id)
    if (indice < 0) return c
    const voce = c.messaggi[indice].metadata[chiave] as Record<string, unknown>
    const messaggi = c.messaggi.slice()
    messaggi[indice] = { ...messaggi[indice], metadata: { ...messaggi[indice].metadata, [chiave]: { ...voce, esito } } }
    return { ...c, messaggi }
}

/**
 * ⛔ K3 piano (`legacy/app.js:21110-21140` @ 701c6c0d2; decisione D4 del desktop): UNA carta per `planId`, nata sotto la riga di
 * `present_plan` come le altre carte, e aggiornata SUL POSTO da una revisione più alta (esito azzerato: la nuova revisione aspetta
 * la sua scelta). Una revisione uguale o più bassa non cambia niente (la rigiocata rimanda gli stessi eventi). La decisione scrive
 * l'esito solo sulla carta della stessa revisione e richiesta (`applicaDecisionePiano`). Dal vivo una revisione nuova accende
 * l'avviso «Piano aggiornato» (`mostraAvvisoPiano`); in rigiocata no, la storia si legge.
 */
function conIlPiano(c: ConversazioneR4, giro: GiroInterno | null, valore: unknown, sessioneId: string | null, sequenza: number | null): ConversazioneR4 {
    const fatto = leggiEventoPianoR4(valore, sessioneId)
    if (!fatto) return c
    const id = `piano:${fatto.planId}`
    const indice = c.messaggi.findIndex((m) => m.id === id)
    const voce = indice >= 0 ? c.messaggi[indice].metadata[TALOS_METADATA_PIANO] as VocePianoR4 : null
    if (fatto.status === 'proposed' || fatto.status === 'unavailable') {
        const proposta = fatto as PropostaPianoR4
        if (!voce) return conCartaNelGiro(c, giro, id, { [TALOS_METADATA_PIANO]: { proposta, esito: null } satisfies VocePianoR4 })
        if (voce.proposta.revision >= proposta.revision) return c
        const messaggi = c.messaggi.slice()
        messaggi[indice] = { ...messaggi[indice], metadata: { ...messaggi[indice].metadata, [TALOS_METADATA_PIANO]: { proposta, esito: null } satisfies VocePianoR4 } }
        return { ...c, messaggi, ...(c.storiaFinita ? { revisioneDalVivo: { planId: proposta.planId, revision: proposta.revision, sequenza } } : {}) }
    }
    if (!voce || voce.proposta.revision !== fatto.revision || (voce.proposta.requestId && voce.proposta.requestId !== fatto.requestId)) return c
    return conEsitoDellaCarta(c, id, TALOS_METADATA_PIANO, fatto)
}

/**
 * GIR-01/02: un giro che non ha avuto una fine (il PC riavviato a metà non la scrive, `session-registry.mjs:549,567-569`) resta nella
 * conversazione con quello che aveva detto; le chiamate rimaste senza risultato diventano «interrotte» (la testa del gruppo lo dice
 * col tono d'avviso, `fallimentiDelGruppoR4`). GIR-04 (Desktop): anche quelle delle parti già scritte (una carta a metà attrezzo,
 * poi il PC riavviato), ridisegnando quei messaggi al loro posto.
 */
function chiudiInterrotto(c: ConversazioneR4, giro: GiroInterno): ConversazioneR4 {
    const interrotte = (chiamate: GiroInterno['chiamate']) => Object.fromEntries(Object.entries(chiamate)
        .map(([id, ch]) => [id, ch.finita ? ch : { ...ch, finita: true, esito: 'interrotta' as const }]))
    const ridisegnati = new Map<string, TalosMobileMessageView>()
    for (const [messaggioId, parte] of Object.entries(giro.parti ?? {})) {
        if (Object.values(parte.chiamate).every((ch) => ch.finita)) continue
        const prima = c.messaggi.find((m) => m.id === messaggioId)
        if (!prima) continue
        ridisegnati.set(messaggioId, { ...messaggioDelGiro({ ...parte, chiamate: interrotte(parte.chiamate) }, { stato: 'persisted' }, messaggioId), created_at: prima.created_at })
    }
    const conLeParti = ridisegnati.size ? { ...c, messaggi: c.messaggi.map((m) => ridisegnati.get(m.id) ?? m) } : c
    return chiudi(conLeParti, { ...giro, chiamate: interrotte(giro.chiamate) }, { stato: 'persisted' })
}

/**
 * ⛔ Pad 0.1.52 (foto-0152-r4 15-21): il server dice la sessione interrotta da un riavvio (`interrotta` della sua riga) e la
 * rigiocata è finita col giro ancora aperto. Quel giro non avrà mai una fine (il processo è morto): si chiude adesso come interrotto,
 * come fa il PC (`legacy/app.js:29855`, `chiusaDalServer`) senza aspettare un `RunStarted` che forse non arriverà.
 */
export function chiudiGiroInterrottoR4(c: ConversazioneR4): ConversazioneR4 {
    return c.giro ? chiudiInterrotto(senzaRigaViva(c), c.giro) : c
}

function chiudi(c: ConversazioneR4, giro: GiroInterno, esito: EsitoDelGiro): ConversazioneR4 {
    // ⛔ K3-RISDEL: dopo una divisione `detto` è l'ultimo testo già mostrato; un giro rimasto vuoto non ha niente da aggiungere
    if (giro.diviso && !haDetto(giro)) return conGiro(c, null)
    const messaggio = messaggioDelGiro(giro, giro.diviso ? { ...esito, detto: null } : esito, giro.messaggioId ?? `${giro.runId}:assistente`)
    return conGiro(c, null, { messaggi: [...c.messaggi, messaggio] })
}

/**
 * ⛔ K3-RISDEL: le righe dei risultati dei sotto-agenti, come `mostraRisultatoDelega` del desktop r4 (`legacy/app.js:11055` @ fc5):
 * una riga `system` per voce, una volta sola (`codaId`). Il riquadro lo disegna la lista, nella lingua di chi guarda.
 */
function conIRisultati(c: ConversazioneR4, fonte: unknown, daGiro: boolean, at: string): ConversazioneR4 {
    const voci = vociRisultatoDelegaR4(fonte, daGiro)
    if (voci.length === 0) return c
    const visti = new Set(c.messaggi.map((m) => m.id))
    const righe: TalosMobileMessageView[] = []
    for (const voce of voci) {
        const id = voce.codaId ? `delega:${voce.codaId}` : `delega:${c.giro?.runId ?? 'fuori'}:${c.messaggi.length + righe.length}`
        if (visti.has(id)) continue
        visti.add(id)
        righe.push({
            id, role: 'system', content: '', created_at: at, state: 'persisted', model_profile_id: null, run_id: c.giro?.runId ?? null,
            metadata: { origine: 'r4', [TALOS_METADATA_RISULTATO_DELEGA]: voce }, reasoning: null,
        })
    }
    return righe.length ? { ...c, messaggi: [...c.messaggi, ...righe] } : c
}

/** Il livello della scheda d'errore della chat (`talosMobileControlledFault`): la rete, il fornitore, o il resto. */
function livelloDelGuasto(classe: string | null, codice: string): 'network' | 'provider' | 'system' {
    if (classe === 'rete') return 'network'
    return codice.startsWith('PROVIDER_') ? 'provider' : 'system'
}

/**
 * Un fermo chiesto, non un guasto: le parole di `eFermoSuRichiesta` del desktop r4 (`frontend/src/components/errori.js` @ 2161afb32).
 * ⛔ Il codice `fermato` da solo non basta: r4 lo dà anche alla risposta muta del modello («generation stopped without an answer…»).
 */
const FERMO_SU_RICHIESTA = /stopped on request|interrotto su richiesta|operation was aborted|AbortError|aborted by user|fermato dall'utente/i
function fermoSuRichiesta(messaggio: string, codice: string | null): boolean {
    const intero = messaggio.trim()
    const parole = codice && intero.startsWith(codice) ? intero.slice(codice.length).trim() : intero
    return FERMO_SU_RICHIESTA.test(parole) || (codice === 'fermato' && parole === '')
}

/**
 * ⛔ K3-C Accoda (Pad 16/10): «Indirizza ora» chiude il giro vecchio con lo stesso `RunError` `fermato` dello Stop. Come il desktop
 * r4 (famiglia `reindirizzato`, `silenziosa`): nessuna riga, nessun «non riuscito»; ciò che il giro aveva detto resta, e il giro
 * nuovo parte da sé. Solo con un reindirizzamento in volo E un fermo vero: un guasto vero in quel momento resta rosso.
 */
function chiudiPerIlReindirizzo(c: ConversazioneR4, giro: GiroInterno): ConversazioneR4 {
    return giro.testo || giro.ragionamento || giro.confini.length ? chiudi(c, giro, { stato: 'persisted' }) : conGiro(c, null)
}

/**
 * ⛔ K3 Stop come il desktop (owner 16/10, ledger `LEDGER-K3-STOP-2026-10-16.md`): lo Stop chiesto dalla persona non è un guasto.
 * Il giro si chiude come al reindirizzamento (nessun «non riuscito»), e sotto viene una riga con la nota d'accento del desktop
 * (`fermato-da-te`, «Hai fermato il giro.»), che la lista disegna nella lingua di chi guarda.
 */
function fermatoDaTe(c: ConversazioneR4, giro: GiroInterno, tecnico: string): ConversazioneR4 {
    const chiusa = chiudiPerIlReindirizzo(c, giro)
    const voce: VoceFermatoR4 = { tecnico }
    const riga: TalosMobileMessageView = {
        id: `${giro.runId}:fermato`, role: 'system', content: '', created_at: giro.at, state: 'persisted', model_profile_id: null,
        run_id: giro.runId, metadata: { origine: 'r4', [TALOS_METADATA_FERMATO]: voce }, reasoning: null,
    }
    return { ...chiusa, messaggi: [...chiusa.messaggi, riga] }
}

/**
 * ⛔ K3-C3a2 (owner 15/10: «Riga di stato come la chat»). Sul Pad una copia finita in errore mostrava «non riuscito» e una bolla
 * VUOTA, col motivo nascosto in `metadata.errore`. Come la chat (`stores/chat.ts:2295`): la bolla resta solo se il giro ha detto
 * qualcosa, e il motivo è una riga `system` `failed` con `chat_error`, che `TalosMobileStatusMessage` mostra.
 */
function fallisci(c: ConversazioneR4, giro: GiroInterno, evento: Record<string, unknown>, opzioni: OpzioniEventiR4): ConversazioneR4 {
    const codice = testo(evento.code) || 'RUN_ERROR'
    const riserva = testo(evento.message) ?? ''
    const chiave = testo(evento.messageChiave)
    // riga 156: senza chiave decide chi legge codice, classe e testo (`fraseDelGiroR4`), anche per un evento senza codice
    const scritta = chiave
        ? opzioni.testoDelServer?.(chiave, evento.messageParams, riserva) ?? riserva
        : opzioni.testoDelCodice?.(testo(evento.code) ?? '', riserva, testo(evento.classe)) ?? riserva
    const { frase, dettaglio } = typeof scritta === 'string' ? { frase: scritta, dettaglio: null } : scritta
    // senza una frase resta il codice: la scheda della chat lo riconosce e dice la frase del suo livello
    const message = frase.trim() || codice
    const conBolla = giro.testo || giro.ragionamento || giro.confini.length
        ? chiudi(c, giro, { stato: 'failed', errore: { code: testo(evento.code), message: riserva } })
        : conGiro(c, null)
    const riga: TalosMobileMessageView = {
        id: `${giro.runId}:errore`,
        role: 'system',
        content: message,
        created_at: giro.at,
        state: 'failed',
        model_profile_id: null,
        run_id: giro.runId,
        // `modello_del_giro` stays out of `chat_error`: the card would write it as the provider of the fault
        metadata: { origine: 'r4', chat_error: { layer: livelloDelGuasto(testo(evento.classe), codice), code: codice, message, ...(dettaglio ? { dettaglio } : {}) }, ...(giro.modello ? { modello_del_giro: giro.modello } : {}) },
        reasoning: null,
    }
    return { ...conBolla, messaggi: [...conBolla.messaggi, riga] }
}

const ID_IMMAGINE_R4 = /^[a-f0-9]{64}$/u
/**
 * ⛔ K3-C Allegati A2 (owner 16/10): la bolla della persona come la disegna il desktop r4 (C09, `bollaPerLaRigiocata`): ciò che la persona
 * ha scritto (`input.bolla`, o il testo per il modello senza il blocco degli allegati), mai le righe per il modello; con sole immagini la
 * frase «Describe the attached image.» non si mostra. Le immagini (`input.immagini`) sono allegati della bolla, `r4:<id>`: l'anteprima la
 * legge il Codice da r4.
 */
function bollaDellaPersona(runId: string, consegna: string, input: Record<string, unknown> | undefined, at: string): TalosMobileMessageView {
    const immagini = (Array.isArray(input?.immagini) ? input.immagini : []).flatMap((v): TalosMobileMessageAttachmentView[] => {
        const i = v as { id?: unknown; nome?: unknown; mimeType?: unknown; byte?: unknown } | null
        if (!i || typeof i.id !== 'string' || !ID_IMMAGINE_R4.test(i.id)) return []
        return [{
            id: i.id, vault_file_id: `r4:${i.id}`, grant_id: '', display_name: typeof i.nome === 'string' ? i.nome : i.id,
            media_type: typeof i.mimeType === 'string' ? i.mimeType : 'image/png', size_bytes: typeof i.byte === 'number' ? i.byte : 0,
            permissions: ['model.read'], grant_status: 'active',
        }]
    })
    const rigiocata = bollaPerLaRigiocataR4({ bolla: input?.bolla, consegna })
    const content = rigiocata ? rigiocata.testo : (immagini.length && FRASI_SOLO_IMMAGINE_R4.includes(consegna) ? '' : consegna)
    // K3-C Allegati A3: i file della bolla (conservata o ricostruita) come chip, dopo le immagini
    const file = (rigiocata?.allegati ?? []).flatMap((v, i): TalosMobileMessageAttachmentView[] => {
        const a = v as { tipo?: unknown; nome?: unknown; percorso?: unknown; caratteri?: unknown } | null
        if (!a || a.tipo === 'immagine') return []
        const percorso = typeof a.percorso === 'string' && a.percorso ? a.percorso : undefined
        const nome = typeof a.nome === 'string' && a.nome ? a.nome : percorso?.split(/[\\/]/u).pop()
        if (!nome) return []
        return [{
            id: `r4file:${i}:${percorso ?? nome}`, vault_file_id: '', grant_id: '', display_name: nome, media_type: 'application/octet-stream',
            size_bytes: 0, permissions: ['model.read'], grant_status: 'active',
            ...(percorso ? { percorso } : {}), ...(Number.isSafeInteger(a.caratteri) && (a.caratteri as number) >= 0 ? { caratteri: a.caratteri as number } : {}),
        }]
    })
    const allegati = [...immagini, ...file]
    return {
        id: `${runId}:utente`, role: 'user', content, created_at: at, state: 'persisted', model_profile_id: null, run_id: runId,
        metadata: { origine: 'r4' }, reasoning: null, ...(allegati.length ? { attachments: allegati } : {}),
    }
}

/** Un evento in più. Puro: torna uno stato nuovo; un evento sconosciuto o storto torna lo stato com'era (a parte la sequenza). */
export function applicaEventoR4(c: ConversazioneR4, evento: Record<string, unknown>, opzioni: OpzioniEventiR4 = {}): ConversazioneR4 {
    if (!evento || typeof evento !== 'object') return c
    // CDF-01..04: il confine dei dati (e l'avviso per il modello) si toglie all'arrivo dell'evento, come il desktop (`app.js:22391`)
    evento = eventoPerLoSchermoR4(evento)
    const sequenza = typeof evento._sequenza === 'number' ? evento._sequenza : null
    if (sequenza !== null && (c.ultimaSequenza === null || sequenza > c.ultimaSequenza)) c = { ...c, ultimaSequenza: sequenza }
    const giro = c.giro
    switch (evento.type) {
        case 'RunStarted': {
            // ⛔ GIR-01/02 (prova 8 del guardiano): un giro ancora aperto non ha avuto una fine (PC riavviato a metà): si chiude come
            // interrotto, con le sue righe, invece di sparire sotto il giro nuovo
            if (giro) c = chiudiInterrotto(senzaRigaViva(c), giro)
            const runId = testo(evento.runId) ?? `giro-${c.messaggi.length}`
            const input = evento.input as Record<string, unknown> | undefined
            const consegna = testo(input?.consegna)
            // l'ora del giro: il suo `timestamp`; se manca (sessioni salvate prima), la prima richiesta al modello (sotto)
            const at = oraDa(evento.timestamp)
            /* ⛔ K3-C3a2: la bolla della persona solo per ciò che ha scritto, come il desktop r4 (`app.js:21290` @ 99ffa3d38): il
               primo giro, poi i seguiti (`input.seguito`). Una ripresa rimanda la stessa consegna senza `seguito`; un giro con
               `input.origine` (delega, workflow, sfondo, obiettivo) non l'ha scritto la persona. */
            const giaUnaBolla = c.messaggi.some((m) => m.role === 'user')
            const dellaPersona = consegna !== null && input?.origine === undefined && (!giaUnaBolla || input?.seguito === true)
            // a turn starts: the errors before it are over, and their buttons go away (`chiudiCartaRifiuto` of the desktop)
            const prima = c.messaggi.map((m) => (m.metadata?.chat_error && !m.metadata.superato ? { ...m, metadata: { ...m.metadata, superato: true } } : m))
            const messaggi = !dellaPersona ? prima : [...prima, bollaDellaPersona(runId, consegna as string, input, at)]
            // K3 piano: il giro che usa il Piano chiesto dal modello è partito, la fascia «Piano attivo dal prossimo giro» si spegne
            const contesto = evento.contesto as Record<string, unknown> | undefined
            const radice = testo(contesto?.cartella)
            // un giro senza contesto (sessioni salvate prima) lascia quelle già note: `conGiro` copia lo stato
            const cartelle = radice ? { radice, base: testo(contesto?.cartellaBase) ?? radice } : null
            const modello = testo(contesto?.modello)
            const aperto = conGiro(c, { runId, at, testo: '', ragionamento: '', messaggioId: null, confini: [], chiamate: {}, ...(modello ? { modello } : {}) },
                { messaggi, pianoRichiesto: false, ...(cartelle ? { cartelle } : {}) })
            return conIRisultati(aperto, input, true, at)
        }
        case 'QueuedMessageDelivered': {
            // K3-RISDEL: un risultato consegnato DENTRO il giro. Ciò che il giro ha già detto diventa un messaggio, il giro continua vuoto.
            const letti = conLeCarteAperte(c, evento.carteAperte)
            if (vociRisultatoDelegaR4(evento, false).length === 0) return conLaConsegnaDellaPersona(letti, giro, evento)
            if (!giro || !haDetto(giro)) return conIRisultati(letti, evento, false, giro?.at ?? '')
            const parte = messaggioDelGiro(giro, { stato: 'persisted' }, giro.messaggioId ?? `${giro.runId}:parte-${c.messaggi.length}`)
            const riaperto = conGiro(letti, { ...giro, testo: '', ragionamento: '', messaggioId: null, confini: [], chiamate: {}, diviso: true, parti: conLaParte(giro, parte.id) },
                { messaggi: [...letti.messaggi, parte] })
            return conIRisultati(riaperto, evento, false, giro.at)
        }
        case 'ApprovalRequested': {
            /* ⛔ K3-AP1 (owner 16/10 «Carta nella conversazione»): r4 è fermo ad aspettare. Come un risultato consegnato (K3-RISDEL):
               ciò che il giro ha già detto (con la riga dell'attrezzo) diventa un messaggio, sotto viene la carta, il giro continua
               vuoto. Una carta per richiesta: la rigiocata rimanda lo stesso evento. */
            const requestId = testo(evento.requestId)
            const azione = evento.azione && typeof evento.azione === 'object' && !Array.isArray(evento.azione) ? evento.azione as Record<string, unknown> : null
            const id = `approvazione:${requestId}`
            if (!requestId || !azione || c.messaggi.some((m) => m.id === id)) return c
            return conCartaNelGiro(c, giro, id, { [TALOS_METADATA_APPROVAZIONE]: { requestId, azione, esito: null } satisfies VoceApprovazioneR4 })
        }
        case 'ApprovalResolved': {
            const esito = { approvato: evento.approvato === true, ambito: testo(evento.ambito), motivo: testo(evento.motivo) }
            return conEsitoDellaCarta(c, `approvazione:${testo(evento.requestId)}`, TALOS_METADATA_APPROVAZIONE, esito)
        }
        case 'UserQuestionRequested': {
            /* ⛔ K3-AP2 (owner 16/10: «Carta nella conversazione», una alla volta): r4 aspetta la risposta della persona
               (`ask_user_question`). Come l'approvazione: la parte già detta, sotto la carta, il giro continua vuoto; una per richiesta.
               La forma la valida r4 (`validaDomandeUtente`); qui si scarta solo ciò che non si può disegnare. */
            const requestId = testo(evento.requestId)
            const domande = Array.isArray(evento.questions) ? evento.questions : []
            const id = `domanda:${requestId}`
            const disegnabili = domande.length > 0 && domande.every((d) => d && typeof d === 'object' && typeof (d as Record<string, unknown>).question === 'string')
            if (!requestId || !disegnabili || c.messaggi.some((m) => m.id === id)) return c
            const origine = evento.origine && typeof evento.origine === 'object' && !Array.isArray(evento.origine) ? evento.origine as VoceDomandaR4['origine'] : null
            return conCartaNelGiro(c, giro, id, {
                [TALOS_METADATA_DOMANDA]: { requestId, questions: domande as VoceDomandaR4['questions'], at: testo(evento.at), origine, esito: null } satisfies VoceDomandaR4,
            })
        }
        case 'UserQuestionResolved': {
            const status = testo(evento.status)
            if (!status) return c
            const esito: EsitoDomandaR4 = { status }
            if (evento.answers && typeof evento.answers === 'object' && !Array.isArray(evento.answers)) esito.answers = evento.answers as EsitoDomandaR4['answers']
            if (Array.isArray(evento.skipped)) esito.skipped = evento.skipped.filter((s): s is string => typeof s === 'string')
            for (const campo of ['at', 'da', 'motivo', 'rispostoDa'] as const) { const v = testo(evento[campo]); if (v) esito[campo] = v }
            return conEsitoDellaCarta(c, `domanda:${testo(evento.requestId)}`, TALOS_METADATA_DOMANDA, esito)
        }
        case 'CUSTOM': {
            if (evento.name === 'talos.fine-rigiocata') return { ...c, storiaFinita: true }
            if (evento.name === 'talos.permesso-aperto') return conIlPermessoAperto(c, evento.value)
            if (evento.name === 'talos.plan') return conIlPiano(c, giro, evento.value, opzioni.sessioneId ?? null, sequenza)
            if (evento.name === 'talos.accesso-chatgpt') return conLAccessoChatgpt(c, giro, evento.value, opzioni)
            if (evento.name === 'talos.provider-retry') {
                return ((evento.value as { canale?: unknown } | null | undefined)?.canale === 'rinnovo-accesso' ? conIlRinnovoAccesso : conIlLimiteDelPiano)(c, giro, evento.value)
            }
            /* ⛔ «Ferma tutto» (owner 29/10/2026, contratto §1, §5 e §6): lo Stop (o il modello) ha fermato N agenti. L'evento è durevole:
               la stessa riga anche alla rigiocata, nel giro come le note del PC (`nellaChat`); una per evento (l'id dalla sequenza). */
            const figlieFermate = voceFiglieFermateR4(evento)
            if (figlieFermate) {
                const id = `figlie-fermate:${sequenza ?? figlieFermate.ids.join(',')}`
                if (c.messaggi.some((m) => m.id === id)) return c
                return conCartaNelGiro(c, giro, id, { [TALOS_METADATA_FIGLIE_FERMATE]: figlieFermate })
            }
            const senzaCarta = voceSenzaCartaR4(evento)
            if (senzaCarta) return conLAvvisoSenzaCarta(c, giro, senzaCarta)
            const agenteEsterno = voceAgenteEsternoR4(evento)
            if (agenteEsterno) return conLAgenteEsterno(c, giro, agenteEsterno, sequenza)
            const avvisoDelNucleo = voceAvvisoNucleoR4(evento)
            if (avvisoDelNucleo) return conLAvvisoDelNucleo(c, giro, avvisoDelNucleo)
            const compattazione = interpretaCompattazioneR4(evento.name, evento.value)
            if (compattazione) return conLaCompattazione(c, giro, compattazione, sequenza)
            if (evento.name === 'talos.impostazioni-sessione') {
                /* K3 piano (`legacy/app.js:21141`, `registraCambioPianoRichiesto`): il modo e il permesso dopo il sì al piano
                   (`piano-approvato`) o quando il modello chiede il Piano (`piano-richiesto-dal-modello`, a fine giro). */
                const v = (evento.value && typeof evento.value === 'object' ? evento.value : {}) as Record<string, unknown>
                const modalitaOperativa = v.modalitaOperativa === 'normale' || v.modalitaOperativa === 'piano' ? v.modalitaOperativa : null
                const istantanea = istantaneaR4(v.istantanea)
                if (!modalitaOperativa && typeof v.permessi !== 'string' && !istantanea) return c
                const motivo = testo(v.motivo)
                return {
                    ...c,
                    impostazioni: { modalitaOperativa, permessi: testo(v.permessi), motivo, dalVivo: c.storiaFinita, istantanea },
                    pianoRichiesto: modalitaOperativa === 'piano' && motivo === 'piano-richiesto-dal-modello',
                }
            }
            const at = testo((evento.value as Record<string, unknown> | undefined)?.at)
            if (evento.name === 'talos.contesto-richiesta' && giro && !giro.at && at) {
                // l'ora del giro: la prima richiesta al modello. Anche il messaggio dell'utente la prende.
                const messaggi = c.messaggi.map((m) => (m.id === `${giro.runId}:utente` && !m.created_at ? { ...m, created_at: at } : m))
                return conGiro(c, { ...giro, at }, { messaggi })
            }
            return c
        }
        case 'TextMessageStart': {
            const id = testo(evento.messageId)
            return giro && id && !giro.messaggioId ? conGiro(c, { ...giro, messaggioId: id }) : c
        }
        case 'TextMessageContent': {
            const grezzo = testo(evento.delta)
            // un avviso di r4 (es. `server.runtime.notice.noTools`) arriva come pezzo di testo con la sua chiave: si dice nella lingua
            // dell'app (visto sul Pad il 21/10 in inglese con l'app in italiano)
            const chiave = testo(evento.deltaChiave)
            const delta = grezzo && chiave ? opzioni.testoDelServer?.(chiave, evento.deltaParams, grezzo) ?? grezzo : grezzo
            return giro && delta ? conGiro(c, { ...giro, testo: giro.testo + delta }) : c
        }
        case 'ReasoningMessageContent': {
            const delta = testo(evento.delta)
            return giro && delta ? conGiro(c, { ...giro, ragionamento: giro.ragionamento + delta }) : c
        }
        case 'ToolCallStart': {
            const id = testo(evento.toolCallId)
            const name = testo(evento.toolCallName)
            if (!giro || !id || !name || giro.chiamate[id]) return c
            const ultimo = giro.confini.at(-1)
            const stessoPunto = ultimo && ultimo.testo === giro.testo.length && ultimo.ragionamento === giro.ragionamento.length
            const confini = stessoPunto
                ? [...giro.confini.slice(0, -1), { ...ultimo, chiamate: [...ultimo.chiamate, id] }]
                : [...giro.confini, { testo: giro.testo.length, ragionamento: giro.ragionamento.length, chiamate: [id] }]
            return conGiro(c, { ...giro, confini, chiamate: { ...giro.chiamate, [id]: { name, argomenti: '', finita: false } } })
        }
        case 'ToolCallArgs': {
            const id = testo(evento.toolCallId)
            const delta = testo(evento.delta)
            if (!giro || !id || delta === null || !giro.chiamate[id]) return c
            const chiamata = giro.chiamate[id]
            return conGiro(c, { ...giro, chiamate: { ...giro.chiamate, [id]: { ...chiamata, argomenti: chiamata.argomenti + delta } } })
        }
        case 'ToolCallResult': {
            const id = testo(evento.toolCallId)
            if (!giro || !id) return c
            // ESC-01..03: la chiamata può stare in una parte già scritta (prima di una carta o di un risultato consegnato)
            if (!giro.chiamate[id]) return conIlRisultatoInUnaParte(c, giro, id, evento)
            return conGiro(c, { ...giro, chiamate: { ...giro.chiamate, [id]: conIlRisultato(giro.chiamate[id], evento) } })
        }
        case 'RunFinished': {
            c = senzaRigaViva(c)
            if (!giro) return c
            const risultato = evento.result as Record<string, unknown> | undefined
            // senza l'ora d'inizio, quella della fine è meglio di niente per la risposta
            return chiudi(c, giro.at ? giro : { ...giro, at: oraDa(evento.timestamp) },
                { stato: 'persisted', detto: testo(risultato?.detto), ...(giro.at ? { finitoAlle: oraDa(evento.timestamp) } : {}) })
        }
        case 'RunError': {
            c = senzaRigaViva(c)
            if (!giro) return c
            const aperto = giro.at ? giro : { ...giro, at: oraDa(evento.timestamp) }
            const fermo = fermoSuRichiesta(testo(evento.message) ?? '', testo(evento.code))
            if (c.reindirizzo && fermo) return chiudiPerIlReindirizzo(c, aperto)
            if (fermo) return fermatoDaTe(c, aperto, (testo(evento.message) ?? '').trim())
            return fallisci(c, aperto, evento, opzioni)
        }
        // K3-C Accoda: «Indirizza ora» in volo finché r4 non dice com'è andato (applicato, annullato, fallito)
        case 'RunRedirectRequested': {
            const id = testo(evento.redirectId)
            return id ? { ...c, reindirizzo: id } : c
        }
        case 'RunRedirectApplied':
        case 'RunRedirectCancelled':
        case 'RunRedirectFailed':
            return c.reindirizzo ? { ...c, reindirizzo: undefined } : c
        default:
            return c
    }
}

export function conversazioneDaEventi(eventi: Iterable<Record<string, unknown>>, opzioni: OpzioniEventiR4 = {}): ConversazioneR4 {
    let c = creaConversazioneR4()
    for (const evento of eventi) c = applicaEventoR4(c, evento, opzioni)
    return c
}
