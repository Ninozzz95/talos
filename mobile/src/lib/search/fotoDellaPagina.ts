/*
 * Riga 160 (owner 18/11/2026 10:50, «Foto delle pagine web»), nella Chat del telefono, 10/12/2026.
 *
 * Il PC lo fa dalla 0.2.4 (`harness-ui/src/kernel/talosHarness.mjs`, ramo `naviga` e `guardaImmagineDalWeb`); il Codice del
 * telefono (r4) lo ha dal nucleo. La Chat rispondeva `TALOS_WEB_IMAGES_UNSUPPORTED`. Qui le STESSE regole, prese dalla stessa
 * fonte quando la fonte si può caricare in una WebView:
 *   - quali immagini: `immaginiDellaPagina` / `TESTA_ELENCO_IMMAGINI` (`kernel/immagini-della-pagina.mjs`, puro);
 *   - che cosa sono davvero e se vanno ridotte: `leggiIntestazioneImmagine` / `decidiImmagine` (`kernel/immagine-da-guardare.mjs`,
 *     puro), cioè i byte e non il tipo dichiarato, il tetto dei pixel (bombe di decompressione) e il lato di 1568 px;
 *   - le frasi al modello e la coda `[TALOS: …]`, uguali a quelle del PC (una prova le confronta col file del nucleo).
 * ⛔ La rete NO: il salto del PC usa `node:http` e `node:dns`, che in una WebView non esistono. Le foto passano dal lettore nativo
 *   da cui il PC stesso è stato copiato (`talosHarness.mjs`, «Porta DIRETTA della policy Android»): `TalosSafeWebClient.readBytes`,
 *   stessa camminata dei rinvii (ogni salto rivalidato, al massimo 5, mai da https a http), DNS controllato DENTRO la connessione
 *   (`TalosPublicDns`, niente rebinding), nessun proxy, nessun cookie (OkHttp senza CookieJar), solo `accept` e `user-agent`, corpo
 *   limitato mentre si legge. Qui, prima e dopo di lui: l'indirizzo scritto (`indirizzoNonPubblico`, la stessa regola), l'indirizzo
 *   finale, la scadenza di 15 s del PC e il tetto dei byte rimisurato.
 * ⛔ Il tetto per giro del PC: la STESSA foto al massimo `GUARDATE_MASSIME_PER_GIRO` volte (dal nucleo), contata per indirizzo
 *   normalizzato e solo quando è allegata; la mappa la tiene chi vive quanto un giro (`createTalosWebTools`, una per messaggio).
 * ⛔ Le chiavi della persona (forma B del PC): un indirizzo col VALORE esatto di una sua chiave non si scarica, mai per forma; il
 *   controllo è `indirizzoConUnaChiave` del modulo puro `kernel/chiavi-negli-indirizzi.mjs`, lo stesso del PC, non una copia.
 *   Chiavi illeggibili = foto chiusa, come sul PC.
 * ⛔ Differenze dichiarate: il lettore nativo tiene al massimo 512 KB per immagine (il PC 10 MB e poi riduce); `view_image { url }`
 *   non c'è nella Chat, quindi l'elenco non lo nomina.
 * Caricato con import dinamico da `naviga`: il primo pezzo dell'app è al limite (`verify-initial-chunk.mjs`, AVVIO-04).
 * Concorrenti: Hermes `tools/vision_tools.py:84-87,287-308` (scadenza e tetto in flusso), Codex `codex-rs/core/src/tools/handlers/
 *   view_image.rs:176-181` (byte che non sono un'immagine rifiutati), Gemini CLI `packages/core/src/tools/web-fetch.ts:43` (10 MB).
 */
import type { TalosMobileImageInputPart } from '@/lib/chat/attachmentContracts'
import { indirizzoNonPubblico } from '@/lib/search/webTools'
import { TESTA_ELENCO_IMMAGINI, immaginiDellaPagina, testoDellElenco } from '../../../../harness-ui/src/kernel/immagini-della-pagina.mjs'
import {
    BYTE_MASSIMI_IMMAGINE,
    GUARDATE_MASSIME_PER_GIRO,
    LATO_MASSIMO_IMMAGINE,
    decidiImmagine,
    leggiIntestazioneImmagine,
} from '../../../../harness-ui/src/kernel/immagine-da-guardare.mjs'
import { indirizzoConUnaChiave } from '../../../../harness-ui/src/kernel/chiavi-negli-indirizzi.mjs'
import { valoriDelleChiavi } from '@/lib/search/chiaviNegliIndirizzi'

/** La stessa foto al massimo tante volte per giro: il numero del nucleo, non una copia. */
export { GUARDATE_MASSIME_PER_GIRO }

/** `naviga { images: true }`: le prime tante dell'elenco (`IMMAGINI_ALLEGATE_DA_NAVIGA` del PC). */
export const IMMAGINI_ALLEGATE_DA_NAVIGA = 4
/** 15 s su tutta la catena di un'immagine (`TEMPO_MASSIMO_IMMAGINE_WEB_MS` del PC). */
export const TEMPO_MASSIMO_IMMAGINE_WEB_MS = 15_000
/** Il tetto del lettore nativo (`TalosSafeWebClient.MAX_IMAGE_BYTES`), rimisurato qui sui byte che arrivano. */
export const BYTE_MASSIMI_IMMAGINE_WEB_TELEFONO = 512 * 1024
/** La frase del PC quando il modello non vede o manca il lettore (`talosHarness.mjs`, `FRASE_NON_VEDE_IMMAGINI`). */
export const FRASE_NON_VEDE_IMMAGINI = 'Viewing images is not available here: the model in use cannot see images, or this harness has no image reader.'

/**
 * Revisione della cura della riga 160, F-D: i tentativi di scaricare una foto in un giro, qualunque contenuto torni. Il tetto per foto
 * conta per indirizzo e per impronta dei byte, e un server che cambia un byte in coda a ogni richiesta (con `?v=` diversi) lo scavalcava:
 * questo conta ogni richiesta che parte, riuscita o no, e non si restituisce. Tre volte le foto di un `naviga { images: true }`.
 */
export const TENTATIVI_MASSIMI_PER_GIRO = GUARDATE_MASSIME_PER_GIRO * IMMAGINI_ALLEGATE_DA_NAVIGA
const CHIAVE_DEI_TENTATIVI = 'tentativi|giro'
export const FRASE_TENTATIVI_FINITI = (volte: number) =>
    `TALOS already tried to download ${volte} images in this turn, the most it downloads in one turn. Nothing was downloaded. Use the images already in the conversation above.`

/** La frase del PC alla volta in più (`talosHarness.mjs`, `guardaImmagineDalWeb`). */
export const FRASE_GIA_GUARDATA = (volte: number) =>
    `This image was already viewed ${volte} times in this turn and is still in the conversation above. Do not view it again.`

/** Le frasi del PC per le chiavi (`talosHarness.mjs`, `guardaImmagineDalWeb`). */
const FRASE_CHIAVE_NELL_INDIRIZZO = 'BLOCKED. This image address contains one of your keys. TALOS never downloads such an address, in any permission mode: it would carry the key out of the conversation. Nothing was downloaded. Tell the person.'
const FRASE_CHIAVI_ILLEGGIBILI = 'BLOCKED. TALOS could not check this address against your keys, so it did not download it. Nothing was downloaded. Tell the person.'

const TESTA_SCRITTA_DALLA_PAGINA = 'Images on this page [text written by the page].'
const MESSI_NEL_TELEFONO = new Set(['image/png', 'image/jpeg', 'image/webp'])
const BASE64_MASSIMO = Math.ceil(BYTE_MASSIMI_IMMAGINE_WEB_TELEFONO / 3) * 4

export interface TalosVoceImmagine {
    url: string
    alt: string
    larghezza: number | null
    altezza: number | null
}

/** Ciò che il lettore nativo rende (`readTalosSafeWebImage`). */
export interface TalosImmagineLetta {
    status: number
    url: string
    contentType: string
    base64: string
}

export type TalosLettoreImmagine = (url: string) => Promise<TalosImmagineLetta>

/** Riduce o converte (una GIF) nei tetti del PC; `null` se non ci riesce. */
export type TalosRiduttoreImmagine = (byte: Uint8Array, mime: string, limiti: { latoMax: number, byteMax: number }) => Promise<{
    base64: string
    mediaType: TalosMobileImageInputPart['mediaType']
    larghezza: number
    altezza: number
} | null>

export interface TalosOpzioniFoto {
    leggi?: TalosLettoreImmagine | null
    vedeImmagini: boolean
    /** Assente = quello della WebView; `null` = nessuno (le GIF si rifiutano, le grandi passano come il PC senza ridimensionatore). */
    riduci?: TalosRiduttoreImmagine | null
    segnale?: AbortSignal
    msMassimi?: number
    /**
     * Quante volte ogni foto è stata allegata in QUESTO giro (`web|<indirizzo>` e `byte|<impronta>`). Assente = un conto solo per questa
     * chiamata. Revisione avversaria della riga 160 (F6): il conto si PRENOTA prima della rete (e si restituisce se la foto non entra),
     * così le chiamate in parallelo non lo scavalcano; e si conta anche per impronta dei byte, così `?v=1`, `?v=2` non lo scavalcano.
     * Revisione della cura (F-D): `tentativi|giro` conta ogni richiesta partita nel giro, fino a `TENTATIVI_MASSIMI_PER_GIRO`.
     */
    guardateNelGiro?: Map<string, number>
    /**
     * I valori delle chiavi della persona (tutti i segreti del telefono). Obbligatorio (revisione F4): assente o che lancia, la foto si
     * chiude. Le prove senza chiavi passano `async () => []`.
     */
    valoriDelleChiavi: () => Promise<readonly (string | null | undefined)[]>
}

export type TalosEsitoFoto =
    | { ok: true, parte: TalosMobileImageInputPart, larghezza: number, altezza: number }
    | { ok: false, esito: string }

/** L'elenco del PC, dalla pagina com'è arrivata (HTML) e dal suo indirizzo finale. */
export function elencoDelleImmagini(html: string, url: string): TalosVoceImmagine[] {
    return immaginiDellaPagina(html, url) as TalosVoceImmagine[]
}

/** L'elenco per il modello: le righe del PC, la testa senza `view_image` (nella Chat non c'è). Vuoto se non ci sono immagini. */
export function testoDellElencoTelefono(voci: readonly TalosVoceImmagine[]): string {
    const testo = testoDellElenco(voci) as string
    if (!testo) return ''
    const [, ...righe] = testo.split('\n')
    return [`${TESTA_ELENCO_IMMAGINI} To get the first ${IMMAGINI_ALLEGATE_DA_NAVIGA} attached, call naviga again with images: true.`, ...righe].join('\n')
}

/** Come sul PC: la testa dell'elenco scritta DALLA PAGINA si disinnesca, così l'ultimo elenco del testo è sempre quello di TALOS. */
export function disinnescaTestaDellElenco(testo: string): string {
    return testo.split(TESTA_ELENCO_IMMAGINI).join(TESTA_SCRITTA_DALLA_PAGINA)
}

function base64InByte(base64: string): Uint8Array | null {
    try {
        const binario = atob(base64)
        const byte = new Uint8Array(binario.length)
        for (let i = 0; i < binario.length; i += 1) byte[i] = binario.charCodeAt(i)
        return byte
    } catch {
        return null
    }
}

/** L'indirizzo, se è http(s) e pubblico per come è scritto; senza frammento, come `validaUrlNaviga` del PC. */
function indirizzoDaChiedere(grezzo: string): { url: string } | { motivo: string } {
    let url: URL
    try { url = new URL(String(grezzo ?? '').trim()) } catch { return { motivo: 'TALOS_WEB_URL_BLOCKED:invalid' } }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return { motivo: 'TALOS_WEB_URL_BLOCKED:scheme' }
    const chiuso = indirizzoNonPubblico(url.toString())
    if (chiuso) return { motivo: `TALOS_WEB_URL_BLOCKED (${chiuso})` }
    url.hash = ''
    return { url: url.toString() }
}

/** Il lettore, con UNA scadenza e lo stop della persona. Lo stop e la scadenza lasciano la risposta: niente arriva dopo. */
function conScadenza<T>(lavoro: Promise<T>, ms: number, segnale?: AbortSignal): Promise<T> {
    return new Promise<T>((risolvi, rifiuta) => {
        let finito = false
        const chiudi = (fai: () => void) => {
            if (finito) return
            finito = true
            clearTimeout(orologio)
            segnale?.removeEventListener('abort', suStop)
            fai()
        }
        const suStop = () => chiudi(() => rifiuta(new Error('TALOS_WEB_STOPPED')))
        const orologio = setTimeout(() => chiudi(() => rifiuta(new Error('TALOS_WEB_TIMEOUT'))), ms)
        segnale?.addEventListener('abort', suStop, { once: true })
        lavoro.then((v) => chiudi(() => risolvi(v)), (e: unknown) => chiudi(() => rifiuta(e)))
    })
}

/**
 * L'indirizzo (com'è scritto e normalizzato) contiene il VALORE esatto di una chiave della persona? Allora la frase del PC, altrimenti
 * `null`. Il controllo è quello del nucleo; la raccolta dei valori è `valoriDelleChiavi` (`chiaviNegliIndirizzi.ts`), la stessa del
 * testo, di `web_search` e delle schede. Solo sì o no: mai quale chiave, mai dove.
 */
export async function rifiutaIndirizzoConChiave(url: string, chiavi: readonly (string | null | undefined)[] = [], normale?: string): Promise<string | null> {
    return indirizzoConUnaChiave(normale ? [url, normale] : [url], valoriDelleChiavi(chiavi)) ? FRASE_CHIAVE_NELL_INDIRIZZO : null
}

const messaggio = (errore: unknown) => (errore instanceof Error ? errore.message : String(errore))

/**
 * Un'immagine dal web, dall'indirizzo alla parte da guardare: `{ ok, parte }` o `{ ok: false, esito }` con la frase del PC.
 * Ogni rifiuto viene PRIMA di consegnare qualcosa al modello; niente si scrive sul telefono.
 */
export async function guardaImmagineDalWeb(urlDetto: string, opzioni: TalosOpzioniFoto): Promise<TalosEsitoFoto> {
    const { leggi, vedeImmagini } = opzioni
    if (!vedeImmagini || typeof leggi !== 'function') return { ok: false, esito: FRASE_NON_VEDE_IMMAGINI }
    const chiesto = indirizzoDaChiedere(urlDetto)
    if ('motivo' in chiesto) return { ok: false, esito: `blocked: ${chiesto.motivo}` }
    let chiavi: readonly (string | null | undefined)[]
    try {
        // F4: senza la funzione delle chiavi (un chiamante che l'ha dimenticata, fuori dai tipi) si chiude, non si apre.
        if (typeof opzioni.valoriDelleChiavi !== 'function') throw new Error('TALOS_KNOWN_KEYS_MISSING')
        chiavi = await opzioni.valoriDelleChiavi()
    } catch { return { ok: false, esito: FRASE_CHIAVI_ILLEGGIBILI } }
    const conChiave = await rifiutaIndirizzoConChiave(String(urlDetto ?? '').trim(), chiavi, chiesto.url)
    if (conChiave) return { ok: false, esito: conChiave }
    // Il tetto del giro, come sul PC: dopo l'indirizzo e la chiave, prima della rete, e PRENOTATO (F6) fino all'esito.
    const guardate = opzioni.guardateNelGiro ?? new Map<string, number>()
    const prenotate: string[] = []
    const prenota = (chiaveVista: string): number | null => {
        const volte = guardate.get(chiaveVista) ?? 0
        if (volte >= GUARDATE_MASSIME_PER_GIRO) return volte
        guardate.set(chiaveVista, volte + 1)
        prenotate.push(chiaveVista)
        return null
    }
    const giaPerIndirizzo = prenota(`web|${chiesto.url}`)
    if (giaPerIndirizzo !== null) return { ok: false, esito: FRASE_GIA_GUARDATA(giaPerIndirizzo) }
    let esito: TalosEsitoFoto | null = null
    try {
        esito = await guardaDopoLaPrenotazione(chiesto.url, { ...opzioni, guardateNelGiro: guardate }, prenota)
        return esito
    } finally {
        // il posto torna se la foto non entra, anche se qualcosa lanciasse dopo la prenotazione
        if (!esito?.ok) for (const chiaveVista of prenotate) guardate.set(chiaveVista, Math.max(0, (guardate.get(chiaveVista) ?? 1) - 1))
    }
}

/** FNV-1a a 32 bit sui byte, con la lunghezza: l'impronta del conto per giro (F6). Non è una prova d'identità, solo un contatore. */
function improntaDeiByte(byte: Uint8Array): string {
    let h = 0x811c9dc5
    for (let i = 0; i < byte.length; i += 1) h = Math.imul(h ^ byte[i]!, 0x01000193)
    return `${byte.length}:${(h >>> 0).toString(16)}`
}

async function guardaDopoLaPrenotazione(
    url: string,
    opzioni: TalosOpzioniFoto,
    prenota: (chiaveVista: string) => number | null,
): Promise<TalosEsitoFoto> {
    const { leggi, segnale } = opzioni as TalosOpzioniFoto & { leggi: TalosLettoreImmagine }
    // Lo stop già dato: il lettore non parte nemmeno, il posto prenotato torna (il tetto si dice prima dello stop, come prima).
    if (segnale?.aborted) return { ok: false, esito: 'blocked: TALOS_WEB_STOPPED' }
    // F-D: ogni richiesta che parte conta, e non si restituisce (sincrono fino a `leggi`: le chiamate in parallelo non lo scavalcano)
    const guardate = opzioni.guardateNelGiro!
    const tentativi = guardate.get(CHIAVE_DEI_TENTATIVI) ?? 0
    if (tentativi >= TENTATIVI_MASSIMI_PER_GIRO) return { ok: false, esito: FRASE_TENTATIVI_FINITI(tentativi) }
    guardate.set(CHIAVE_DEI_TENTATIVI, tentativi + 1)
    let letta: TalosImmagineLetta
    try {
        letta = await conScadenza(leggi(url), opzioni.msMassimi ?? TEMPO_MASSIMO_IMMAGINE_WEB_MS, segnale)
    } catch (errore) {
        return { ok: false, esito: `blocked: ${messaggio(errore)}` }
    }
    if (letta?.status !== 200) return { ok: false, esito: `blocked: TALOS_WEB_IMAGE_HTTP ${letta?.status}` }
    // Il lettore rivalida già ogni salto; se mai rendesse un indirizzo finale non pubblico, qui non passa lo stesso.
    const finale = indirizzoDaChiedere(letta.url)
    if ('motivo' in finale) return { ok: false, esito: `blocked: ${finale.motivo}` }
    if (typeof letta.base64 !== 'string' || letta.base64.length > BASE64_MASSIMO + 4) {
        return { ok: false, esito: 'blocked: TALOS_WEB_RESPONSE_TOO_LARGE' }
    }
    const byte = base64InByte(letta.base64)
    if (byte && byte.length > BYTE_MASSIMI_IMMAGINE_WEB_TELEFONO) return { ok: false, esito: 'blocked: TALOS_WEB_RESPONSE_TOO_LARGE' }
    // F6: la stessa foto da un altro indirizzo (`?v=1`) conta come la stessa foto.
    const giaPerByte = byte ? prenota(`byte|${improntaDeiByte(byte)}`) : null
    if (giaPerByte !== null) return { ok: false, esito: FRASE_GIA_GUARDATA(giaPerByte) }

    /* il tipo VERO dai primi byte, e i pixel dall'intestazione prima di decodificare (`immagine-da-guardare.mjs`) */
    const intestazione = byte ? leggiIntestazioneImmagine(byte) : null
    const riduci = opzioni.riduci === undefined ? riduciNellaWebView : opzioni.riduci
    const decisione = decidiImmagine({ byte, intestazione, sappiamoRidimensionare: typeof riduci === 'function' }) as {
        esito: 'usa' | 'ridimensiona' | 'rifiuta'
        motivo?: string
    }
    if (!intestazione || decisione.esito === 'rifiuta') {
        if (!intestazione || decisione.motivo === 'not-an-image') {
            return { ok: false, esito: 'The address returned data that is not a PNG, JPEG, WebP or GIF image (TALOS reads the bytes, not the declared type). Nothing was attached.' }
        }
        if (decisione.motivo === 'too-many-pixels') {
            return { ok: false, esito: `The image is ${intestazione.larghezza}×${intestazione.altezza} pixels, more than TALOS opens safely (about 89 megapixels). Nothing was attached.` }
        }
        return { ok: false, esito: 'The image is too large to attach. Nothing was attached.' }
    }

    let { mime, larghezza, altezza } = intestazione as { mime: string, larghezza: number, altezza: number }
    let base64 = letta.base64
    if (decisione.esito === 'ridimensiona' || !MESSI_NEL_TELEFONO.has(mime)) {
        if (typeof riduci !== 'function') return { ok: false, esito: 'The image is a GIF, and this device cannot convert it. Nothing was attached.' }
        let ridotta: Awaited<ReturnType<TalosRiduttoreImmagine>> = null
        try { ridotta = await riduci(byte as Uint8Array, mime, { latoMax: LATO_MASSIMO_IMMAGINE, byteMax: BYTE_MASSIMI_IMMAGINE }) } catch { ridotta = null }
        // ⛔ Ciò che esce dal riduttore si ricontrolla come ciò che entra: tipo dai byte, tipo ammesso, tetto.
        const byteRidotti = ridotta && typeof ridotta.base64 === 'string' && ridotta.base64.length <= Math.ceil(BYTE_MASSIMI_IMMAGINE / 3) * 4 + 4
            ? base64InByte(ridotta.base64) : null
        const riletta = byteRidotti ? leggiIntestazioneImmagine(byteRidotti) : null
        if (!ridotta || !riletta || riletta.mime !== ridotta.mediaType || !MESSI_NEL_TELEFONO.has(riletta.mime)) {
            return { ok: false, esito: 'The image could not be opened or reduced to fit the conversation. Nothing was attached.' }
        }
        ;({ mime, larghezza, altezza } = riletta)
        base64 = ridotta.base64
    }
    return {
        ok: true,
        larghezza,
        altezza,
        parte: {
            type: 'image',
            attachmentId: `web-image:${url.slice(0, 200)}`,
            name: 'web image',
            mediaType: mime as TalosMobileImageInputPart['mediaType'],
            base64,
            sha256: '',
        },
    }
}

/** `naviga { images: true }`: le prime 4 dell'elenco, una dopo l'altra, con la coda `[TALOS: …]` del PC. */
export async function allegaFotoDellaPagina(
    elenco: readonly TalosVoceImmagine[],
    opzioni: TalosOpzioniFoto,
): Promise<{ immagini: TalosMobileImageInputPart[], coda: string }> {
    if (!opzioni.vedeImmagini || typeof opzioni.leggi !== 'function') {
        return { immagini: [], coda: `[TALOS: no images attached. ${FRASE_NON_VEDE_IMMAGINI}]` }
    }
    if (!elenco.length) return { immagini: [], coda: '[TALOS: this page has no content images to attach.]' }
    const allegate: Array<{ numero: number, parte: TalosMobileImageInputPart }> = []
    const mancate: string[] = []
    const nelGiro = { ...opzioni, guardateNelGiro: opzioni.guardateNelGiro ?? new Map<string, number>() }
    for (const [i, voce] of elenco.slice(0, IMMAGINI_ALLEGATE_DA_NAVIGA).entries()) {
        const r = await guardaImmagineDalWeb(voce.url, nelGiro)
        if (r.ok) allegate.push({ numero: i + 1, parte: r.parte })
        else mancate.push(`image ${i + 1}: ${r.esito}`)
    }
    const dette = allegate.length
        ? `images ${allegate.map((a) => a.numero).join(', ')} of the list are attached below, in that order.`
        : 'no images attached.'
    return {
        immagini: allegate.map((a) => a.parte),
        coda: `[TALOS: ${dette}${mancate.length ? ` Not attached: ${mancate.join(' ')}` : ''}]`,
    }
}

/**
 * Il riduttore della WebView: la riduzione nel decoder (`createImageBitmap` con `resizeWidth`/`resizeHeight`, come
 * `talosThumbnailStore.ts`), poi WebP o PNG su una tela. Decodificare e ridisegnare vuol dire anche che passa solo un'immagine VERA.
 * Fuori da un browser (le prove in Node) non c'è: `null`, e la foto si rifiuta invece di passare non ridotta.
 */
export const riduciNellaWebView: TalosRiduttoreImmagine = async (byte, mime, { latoMax, byteMax }) => {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null
    const intestazione = leggiIntestazioneImmagine(byte)
    if (!intestazione) return null
    const scala = Math.min(1, latoMax / Math.max(intestazione.larghezza, intestazione.altezza))
    const larghezza = Math.max(1, Math.round(intestazione.larghezza * scala))
    const altezza = Math.max(1, Math.round(intestazione.altezza * scala))
    let bitmap: ImageBitmap
    try {
        bitmap = await createImageBitmap(new Blob([new Uint8Array(byte).buffer as ArrayBuffer], { type: mime }), {
            resizeWidth: larghezza, resizeHeight: altezza, resizeQuality: 'high', imageOrientation: 'from-image',
        })
    } catch {
        return null
    }
    try {
        const tela = document.createElement('canvas')
        tela.width = bitmap.width
        tela.height = bitmap.height
        const pennello = tela.getContext('2d')
        if (!pennello) return null
        pennello.drawImage(bitmap, 0, 0)
        const blob = await new Promise<Blob | null>((risolvi) => tela.toBlob(risolvi, 'image/webp', 0.85))
        if (!blob || blob.size > byteMax) return null
        // `toBlob` ripiega su PNG in silenzio: il tipo si rilegge, e chi chiama lo ricontrolla dai byte.
        const mediaType = blob.type === 'image/webp' ? 'image/webp' : 'image/png'
        const binario = new Uint8Array(await blob.arrayBuffer())
        let testo = ''
        for (let i = 0; i < binario.length; i += 0x8000) testo += String.fromCharCode(...binario.subarray(i, i + 0x8000))
        return { base64: btoa(testo), mediaType, larghezza: bitmap.width, altezza: bitmap.height }
    } catch {
        return null
    } finally {
        bitmap.close()
    }
}
