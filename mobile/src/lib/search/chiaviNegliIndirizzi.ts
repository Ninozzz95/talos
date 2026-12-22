import { LUNGHEZZA_MINIMA_CHIAVE, indirizzoConUnaChiave } from '../../../../harness-ui/src/kernel/chiavi-negli-indirizzi.mjs'

/**
 * Riga 160, le chiavi della persona in ogni via del web della Chat del telefono che il modello può guidare: il testo di `naviga`, la
 * domanda di `web_search`, la ricerca approfondita (domande e letture, ri-verifica compresa) e le schede delle fonti. Le foto usano
 * la stessa raccolta (`fotoDellaPagina.ts`).
 *
 * ⛔ Il controllo è `indirizzoConUnaChiave` del modulo puro del nucleo (`kernel/chiavi-negli-indirizzi.mjs`), lo stesso del PC, mai una
 *   copia: il VALORE esatto di una chiave, in ogni pezzo dell'indirizzo e fino a tre passate di decodifica in percento. Mai per forma.
 *   Qui solo la raccolta dei valori (come `valoriDelleChiaviConosciute` del PC: testi puliti di almeno `LUNGHEZZA_MINIMA_CHIAVE`
 *   caratteri) e le forme da guardare. Solo sì o no: mai quale chiave, mai dove; i valori non si scrivono mai nel registro.
 * ⛔ Differenza dichiarata dal PC: un portachiavi che non risponde CHIUDE anche il testo e la ricerca (il PC li lascia passare con le
 *   chiavi del nucleo, perché lì la chiave del giro e quella della ricerca le ha già in memoria; qui vengono proprio dal portachiavi).
 * Caricato solo a richiesta (AVVIO-04): il primo pezzo dell'app è al limite.
 * Concorrenti: Hermes `tools/web_tools_extract.py:102` rifiuta gli indirizzi con una chiave (per forma, com'è e decodificato).
 */
export type TalosChiaviNote = readonly (string | null | undefined)[]

/** Le frasi del PC (`talosHarness.mjs`: `FRASE_CHIAVE_NEL_TESTO`, `FRASE_CHIAVE_NELLA_RICERCA`), parola per parola. */
export const FRASE_CHIAVE_NEL_TESTO = 'this address contains one of your keys. TALOS never opens such an address, in any permission mode: it would carry the key out of the conversation. Nothing was read. Tell the person.'
export const FRASE_CHIAVE_NELLA_RICERCA = 'this search contains one of your keys. TALOS does not send such a search to the search provider, in any permission mode: it would carry the key out of the conversation. Nothing was searched. Tell the person.'
/** La ricerca approfondita del PC (`research-orchestrator.mjs`): la fonte resta «irraggiungibile» con questo motivo. */
export const MOTIVO_CHIAVE_NELLA_FONTE = 'this address contains one of your keys: TALOS did not open it'
/** Portachiavi che non risponde: come la frase delle foto del PC, per il testo e per la ricerca. */
export const FRASE_CHIAVI_ILLEGGIBILI_TESTO = 'TALOS could not check this address against your keys, so it did not open it. Nothing was read. Tell the person.'
export const FRASE_CHIAVI_ILLEGGIBILI_RICERCA = 'TALOS could not check this search against your keys, so it did not send it. Nothing was searched. Tell the person.'

/** I valori da confrontare: testi puliti di almeno `LUNGHEZZA_MINIMA_CHIAVE` caratteri (sotto, un «true» bloccherebbe mezzo web). */
export function valoriDelleChiavi(chiavi: TalosChiaviNote): Set<string> {
    const valori = new Set<string>()
    for (const v of chiavi) if (typeof v === 'string' && v.trim().length >= LUNGHEZZA_MINIMA_CHIAVE) valori.add(v.trim())
    return valori
}

/** L'indirizzo (com'è scritto, normalizzato e nelle altre forme date) porta il valore di una chiave? Come `indirizzoDelTestoConUnaChiave` del PC. */
export function indirizzoConUnaChiaveDellaPersona(url: string, chiavi: TalosChiaviNote, ...altreForme: string[]): boolean {
    const forme = [String(url ?? ''), ...altreForme]
    try { forme.push(new URL(forme[0]!).href) } catch { /* illeggibile: chi chiama lo rifiuta dopo */ }
    return indirizzoConUnaChiave(forme, valoriDelleChiavi(chiavi))
}

/**
 * La domanda di una ricerca porta il valore di una chiave? Come `ricercaConUnaChiave` del PC, più una forma: la domanda senza spazi,
 * perché una chiave non ne ha e spezzarla con gli spazi la porterebbe fuori lo stesso (il motore li ignora). Gli altri separatori
 * (virgole, trattini, spazi a larghezza zero) li toglie il nucleo, che confronta anche le finestre della chiave in `[a-z0-9]`
 * (revisione avversaria della riga 160, F7, chiusa con F1).
 */
export function ricercaConUnaChiave(query: string, chiavi: TalosChiaviNote): boolean {
    const domanda = String(query ?? '')
    return indirizzoConUnaChiave([domanda, domanda.replace(/\s+/gu, '')], valoriDelleChiavi(chiavi))
}

/**
 * Le chiavi che la Chat conosce in un giro: quella del modello del giro (può venire da fuori dal portachiavi, come il token ChatGPT
 * rinnovato) e TUTTI i segreti del telefono (revisione avversaria della riga 160, F2): ogni `talos.provider.key.*` (gli altri fornitori,
 * ogni fonte di ricerca, attiva o no), i token ChatGPT compreso quello di rinnovo, la chiave del database. `tutti` è il portachiavi
 * (`everyStoredSecretValue`); se lancia, l'errore sale e chi chiama chiude. Più del PC (`[chiave, ricercaWeb?.apiKey]`): la persona
 * può incollare nella conversazione la chiave di un altro fornitore.
 */
export async function chiaviDellaChat(
    chiaveDelModello: string | null | undefined,
    tutti: () => Promise<readonly (string | null | undefined)[]>,
): Promise<TalosChiaviNote> {
    return [chiaveDelModello, ...await tutti()]
}

type PortiDellaRicerca<C, L> = {
    readonly search: (query: string, maxResults: number) => Promise<C>
    readonly read: (url: string) => Promise<L>
}

/**
 * Le porte della ricerca approfondita (raccolta e ri-verifica) con le chiavi davanti, prima della rete: una domanda con una chiave non
 * parte (`FRASE_CHIAVE_NELLA_RICERCA`), una fonte con una chiave resta irraggiungibile (`MOTIVO_CHIAVE_NELLA_FONTE`, come il PC).
 * Le chiavi si leggono una volta; un portachiavi che non risponde chiude ogni domanda e ogni lettura.
 */
export function portiDellaRicercaConLeChiavi<C, L>(porti: PortiDellaRicerca<C, L>, chiavi: () => Promise<TalosChiaviNote>): PortiDellaRicerca<C, L> {
    let lette: Promise<TalosChiaviNote> | null = null
    const leggi = () => (lette ??= chiavi())
    return {
        async search(query, maxResults) {
            let note: TalosChiaviNote
            try { note = await leggi() } catch { throw new Error(FRASE_CHIAVI_ILLEGGIBILI_RICERCA) }
            if (ricercaConUnaChiave(query, note)) throw new Error(FRASE_CHIAVE_NELLA_RICERCA)
            return porti.search(query, maxResults)
        },
        async read(url) {
            let note: TalosChiaviNote
            try { note = await leggi() } catch { throw new Error(FRASE_CHIAVI_ILLEGGIBILI_TESTO) }
            if (indirizzoConUnaChiaveDellaPersona(url, note)) throw new Error(MOTIVO_CHIAVE_NELLA_FONTE)
            return porti.read(url)
        },
    }
}
