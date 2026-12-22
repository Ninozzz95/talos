import {
    importiNelTesto,
    intenzioniDallaFrase,
    nomeConfrontabile,
    POLITICHE,
    valutaAzione,
} from '../../../../harness-ui/src/computer-use/protezioni.mjs'
import type { TalosAzione, TalosElementoSchermo, TalosFinestraSchermo } from '@/lib/agent/passoDelloSchermo'
import type { TalosProtezione, TalosValutaPasso, TalosVerdettoDelPasso } from '@/lib/agent/pilotaDelloSchermo'
import { talosConsentibile, type TalosImprontaDelPasso } from '@/lib/agent/passoConsentito'

/**
 * ⛔⛔ Riga 18 (ASS-151, decisione 133 dell'owner) e riga 253 (invio dei dati, IBAN dettato) — LE PROTEZIONI DEL TELEFONO, ANCHE
 * CON «CONSENTI SEMPRE».
 *
 * Il riconoscimento NON è nostro: è il nucleo del PC, importato com'è (`harness-ui/src/computer-use/protezioni.mjs`, lo stesso che
 * il cancello delle impronte confronta col PC uscito), con la politica `telefono` decisa dall'owner il 02/11: password, carte e codici
 * si fermano; pagamento, cancellazione definitiva e anti-robot si fermano sempre; l'invio solo se la frase lo chiede; i consensi
 * vanno sull'opzione più riservata; l'IBAN dettato dalla persona procede e si segna. Qui c'è solo l'ADATTATORE: le parole del pilota
 * del telefono tradotte nel vocabolario delle protezioni. La copia di 734 righe del 04/11 (8bd47d890) non si recupera: invecchiava
 * dal giorno dopo.
 *
 * ⛔ Lo carica SOLO `corsaDelloSchermo.ts`, cioè quando una corsa parte: il ciclo riceve la porta e non importa il nucleo, così il
 * pezzo del toolset (caricato a ogni messaggio) non paga questi byte.
 *
 * Come Hermes (`tools/computer_use/tool.py:41` «Hard-blocked regardless of approval level», `:60` controllato PRIMA del permesso) e
 * Codex (`codex-rs/core/src/exec_policy.rs:891-905`: un comando pericoloso chiede anche con accesso pieno).
 */

/** Le azioni del pilota nel vocabolario `telefono` delle protezioni (TIPI_PER_PIATTAFORMA.telefono). */
const TIPO_PER_AZIONE: Readonly<Record<TalosAzione['azione'], string>> = Object.freeze({
    tocca: 'premi',
    premiALungo: 'premi',
    scrivi: 'scrivi',
    scorri: 'scorri',
    imposta: 'scegli',
    // indietro, home e recenti si allontanano dalla pagina: per le protezioni sono tasti di SISTEMA, non conferme
    indietro: 'sistema',
    home: 'sistema',
    recenti: 'sistema',
    apri_app: 'apri',
    attendi: 'aspetta',
    fine: 'fine',
})

const RUOLO_PER_TIPO: Readonly<Record<TalosElementoSchermo['tipo'], string>> = Object.freeze({
    // ⛔ «tocca» diventa «pulsante», cioè una CONFERMA: senza la classe della vista non si sa se è un collegamento, e nel dubbio vale
    // la lettura più prudente (un collegamento non conferma, un pulsante sì).
    tocca: 'pulsante',
    campo: 'campo',
    scorri: 'area-scorrevole',
    interruttore: 'interruttore',
    cursore: 'cursore',
})

/**
 * Android `InputType`: classe nei 4 bit bassi, variante in 0xff0. Le varianti password (testo 0x80, visibile 0x90, web 0xe0; numero
 * 0x10) diventano il nome che il nucleo riconosce («…password»). Classe e variante insieme: la password numerica ha lo stesso valore
 * della variante «URI» del testo.
 */
function nomeTipoInput(tipoInput: number | undefined): string | undefined {
    if (typeof tipoInput !== 'number' || !Number.isFinite(tipoInput)) return undefined
    const classe = tipoInput & 0xf
    const variante = tipoInput & 0xff0
    if (classe === 1 && variante === 0x80) return 'textPassword'
    if (classe === 1 && variante === 0x90) return 'textVisiblePassword'
    if (classe === 1 && variante === 0xe0) return 'textWebPassword'
    if (classe === 2 && variante === 0x10) return 'numberPassword'
    return String(tipoInput)
}

function elementoPerLeProtezioni(elemento: TalosElementoSchermo) {
    const tipoInput = nomeTipoInput(elemento.tipoInput)
    const campo = elemento.tipo === 'campo'
    /*
     * ⛔ Cura del revisore (punto 1): il campo si chiama col suo NOME (`nomeCampo`: suggerimento, etichetta collegata o
     * descrizione), non col contenuto, e il contenuto è il suo valore. Il campo segreto non ha valore, mai.
     */
    const nome = campo && typeof elemento.nomeCampo === 'string' ? elemento.nomeCampo : elemento.etichetta
    const valore = campo
        ? (elemento.segreto !== true && typeof elemento.contenuto === 'string' && elemento.contenuto !== '' ? elemento.contenuto : undefined)
        : elemento.valore
    return {
        ref: elemento.indice,
        ruolo: RUOLO_PER_TIPO[elemento.tipo] ?? 'pulsante',
        nome,
        ...(valore !== undefined ? { valore } : {}),
        ...(elemento.attivo !== undefined ? { stato: elemento.attivo ? 'attivo' : 'spento' } : {}),
        ...(elemento.inLista !== undefined ? { inLista: elemento.inLista } : {}),
        segnali: {
            ...(elemento.segreto === true ? { isPassword: true } : {}),
            ...(tipoInput !== undefined ? { inputType: tipoInput } : {}),
        },
    }
}

/**
 * ⛔ Cura del revisore (punto 4): su Android uno SCORRIMENTO su un cursore ne cambia il valore (`ACTION_SCROLL_FORWARD` su una
 * `SeekBar` è un passo avanti), quindi «scorri» su qualcosa che non è un contenitore che scorre si valuta come «imposta», cioè
 * «scegli». Senza bersaglio, o su una lista, resta uno scorrimento.
 */
export function talosAzionePerLeProtezioni(
    azione: TalosAzione,
    bersaglio?: TalosElementoSchermo | null,
): { tipo: string, testo?: string, valore?: number } {
    const scorreDavvero = azione.azione !== 'scorri' || bersaglio === undefined || bersaglio === null || bersaglio.tipo === 'scorri'
    const tipo = scorreDavvero ? (TIPO_PER_AZIONE[azione.azione] ?? azione.azione) : 'scegli'
    return {
        tipo,
        ...(azione.testo !== undefined && tipo === 'scrivi' ? { testo: azione.testo } : {}),
        ...(azione.valore !== undefined ? { valore: azione.valore } : {}),
    }
}

/**
 * ⛔ Cura del revisore (punto 4): un cursore SENZA NOME non si imposta. Il nucleo valuta un cursore dal suo nome («Volume»,
 * «Mancia», «Elimina dopo N giorni»): senza nome non sa che cosa sposta, e chi non sa valutare nega. L'occhio lo battezza anche
 * dall'etichetta collegata (`getLabeledBy`), così i cursori delle Impostazioni hanno il loro nome.
 */
function cursoreSenzaNome(tipo: string, bersaglio: TalosElementoSchermo | null): boolean {
    return tipo === 'scegli' && bersaglio !== null && bersaglio.tipo === 'cursore' && bersaglio.etichetta.trim() === ''
}

const PROTEZIONI: readonly TalosProtezione[] = ['credenziale', 'consenso', 'anti-robot', 'cancellazione', 'pagamento', 'invio']

type ElementoDelNucleo = ReturnType<typeof elementoPerLeProtezioni> & { finestra?: string }
const REF_FINESTRA = 'finestra-attiva'
const MAX_TESTI_FINESTRA = 24

/**
 * ⛔⛔ Cura del revisore (punto 2): la schermata per il nucleo, con la FINESTRA attiva. In un dialogo la finestra è un elemento
 * `finestra` modale col suo titolo, e ogni elemento e ogni testo ci sta dentro: così il nucleo legge la domanda («Eliminare
 * definitivamente 1 file?») e ferma «OK», «Elimina», «Svuota». Fuori da un dialogo il titolo è quello della schermata, e i testi con
 * un prezzo sono testi: così il nucleo vede il prezzo accanto ad «Abbonati». Niente di tutto questo va al modello.
 */
function schermataPerLeProtezioni(elementiDelloSguardo: readonly TalosElementoSchermo[], finestra: TalosFinestraSchermo | undefined) {
    const modale = finestra?.modale === true
    const titolo = typeof finestra?.titolo === 'string' ? finestra.titolo.trim() : ''
    const dentro = modale ? { finestra: REF_FINESTRA } : {}
    const elementi: ElementoDelNucleo[] = elementiDelloSguardo.map((e) => ({ ...elementoPerLeProtezioni(e), ...dentro }))
    const testi = (Array.isArray(finestra?.testi) ? finestra.testi : [])
        .filter((t): t is string => typeof t === 'string' && t.trim() !== '')
        .slice(0, MAX_TESTI_FINESTRA)
        .map((t, i) => ({ ref: `testo-${i}`, ruolo: 'testo', nome: t.trim(), ...dentro }))
    const cornice = modale ? [{ ref: REF_FINESTRA, ruolo: 'finestra', modale: true, nome: titolo }] : []
    return {
        elementi,
        schermata: { elementi: [...cornice, ...elementi, ...testi], ...(!modale && titolo !== '' ? { titolo } : {}) },
    }
}

/*
 * ⛔ Cura del revisore (punto 2, e ricontrollo del 09/12): i casi che il nucleo del PC non ferma da solo sul telefono, e che qui si
 * fermano come pagamento (sempre «ferma» nella politica `telefono`). Solo in aggiunta: si guardano SOLO quando il nucleo dice
 * «procedi», e non tolgono mai una carta che il nucleo mette.
 *   - in una FINESTRA MODALE con un importo («Bonifico di 1.000,00 € a Mario Rossi», «Acquistare 500 gemme per 4,99 €?») ogni
 *     pulsante che non è un'uscita paga: è la regola del PC «in cassa ogni conferma è un pagamento» (`riconosciConferma`,
 *     `conferma-in-cassa`), con la finestra al posto della pagina di cassa;
 *   - una CONFERMA generica («Conferma», «Continua», «OK», «Sì», un pulsante senza nome) con un IMPORTO qualsiasi a schermo, o con un
 *     campo numerico pieno che non ha un nome utile (nessun nome, «0,00 €», «Inserisci la cifra»): sul PC la cassa si riconosce dal
 *     titolo della pagina, che sul telefono spesso non c'è, e fuori dai dialoghi l'occhio manda solo i testi col prezzo;
 *   - un pulsante che ABBONA o ORDINA («Attiva abbonamento», «Ordina») accanto a un prezzo. «Ordina per» (ordinare un elenco) no.
 */
const CONFERMA_TELEFONO = /(?<![\p{L}\p{N}])(?:conferma|continua|avanti|procedi|ok|okay|invia|fatto|sì|si|yes|confirm|continue|next|proceed|submit|send|done)(?![\p{L}\p{N}])/u
const PAGAMENTO_DEBOLE_TELEFONO = /(?<![\p{L}\p{N}])(?:ordina(?! per)|order(?! by)|abbonati|abbonamento|abbonarti|subscribe|subscription|iscriviti|sottoscrivi|attiva|activate|prenota|book|reserve|passa a|upgrade|prova gratuita|prova gratis|free trial|rinnova|renew|acquista|compra|buy|noleggia|rent)(?![\p{L}\p{N}])/u
/** Le USCITE di un dialogo: il nome intero, senza punteggiatura. Uscire è sempre permesso (come `NOME_USCITA_DIALOGO` del nucleo). */
const USCITA_TELEFONO = /^(?:annulla|cancel|no|chiudi|close|indietro|back|mantieni|keep|non ora|not now|esci|exit|x|torna indietro|go back|rifiuta|decline|nega|deny|ignora|ignore|salta|skip|più tardi|later|no grazie|no thanks|dismiss)$/u
/** Un contenuto che è una cifra: «25», «1.000,50», «10 €». */
const SOLO_CIFRA = /^[+-]?\s*(?:[€$£]\s?)?\d[\d.,' ]*(?:\s?(?:€|\$|£|eur|euro|usd|chf))?$/iu
/** Un nome di campo che chiede una cifra senza dire quale: vuoto, una cifra di esempio («0,00 €»), «Inserisci la cifra». */
const NOME_DA_CIFRA = /(?<![\p{L}])(?:cifra|importo|amount|somma|quanto|valore|value|sum)(?![\p{L}])|\d/u

function testiDellaSchermata(schermata: { elementi: readonly { nome?: unknown, valore?: unknown }[], titolo?: string }): string[] {
    const testi: string[] = []
    if (typeof schermata.titolo === 'string') testi.push(schermata.titolo)
    for (const e of schermata.elementi) {
        if (typeof e.nome === 'string') testi.push(e.nome)
        if (typeof e.valore === 'string') testi.push(e.valore)
    }
    return testi
}

/** Un campo pieno di una CIFRA (mai un segreto): classe numero di Android, o un contenuto fatto solo di cifre. */
function cifraNelCampo(e: TalosElementoSchermo): string | null {
    if (e.tipo !== 'campo' || e.segreto === true || typeof e.contenuto !== 'string') return null
    const c = e.contenuto.replace(/\s+/gu, ' ').trim()
    if (c === '' || !/\d/u.test(c)) return null
    const numerico = typeof e.tipoInput === 'number' && (e.tipoInput & 0xf) === 2
    return numerico || SOLO_CIFRA.test(c) ? c.slice(0, 20) : null
}

function pagamentoDelTelefono(
    tipo: string,
    bersaglio: ElementoDelNucleo | null,
    schermata: { elementi: readonly { nome?: unknown, valore?: unknown }[], titolo?: string },
    elementiDelloSguardo: readonly TalosElementoSchermo[],
    modale: boolean,
): string | null {
    if ((tipo !== 'premi' && tipo !== 'scegli') || bersaglio === null || bersaglio.ruolo !== 'pulsante') return null
    const nome = String(nomeConfrontabile(bersaglio.nome ?? ''))
    const pulito = nome.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/gu, ' ').trim()
    if (USCITA_TELEFONO.test(pulito)) return null
    const importoAschermo = testiDellaSchermata(schermata).some((t) => importiNelTesto(t).length > 0)
    if (modale && importoAschermo) return 'pulsante-in-finestra-con-importo'
    const conferma = pulito === '' || CONFERMA_TELEFONO.test(nome)
    const campoDaCifra = elementiDelloSguardo.some((e) => {
        if (cifraNelCampo(e) === null) return false
        const nomeDelCampo = String(nomeConfrontabile(e.nomeCampo ?? '')).trim()
        return nomeDelCampo === '' || NOME_DA_CIFRA.test(nomeDelCampo) // senza nome, o con un nome che chiede solo una cifra
    })
    if (conferma && (importoAschermo || campoDaCifra)) return 'conferma-con-importo'
    if (PAGAMENTO_DEBOLE_TELEFONO.test(nome) && importoAschermo) return 'pulsante-con-prezzo'
    return null
}

/*
 * ⛔ Cura del revisore (punto 5): il destinatario si legge dai campi che lo portano, col NOME del campo (punto 1) e mai da un campo
 * segreto. Le parole sono quelle dei campi dei destinatari del PC (`CAMPO_DESTINATARIO` in `computer-use/ciclo.mjs`), più quelle
 * dei bonifici.
 */
const CAMPO_DESTINATARIO = /^(?:a|to|cc|ccn|bcc)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:destinatari[oa]?|beneficiari[oa]|intestatari[oa]|recipients?|payee|iban)(?![\p{L}\p{N}])/u
const MAX_IMPORTI = 4
const MAX_DESTINATARIO = 60

function improntaDelPasso(
    finestra: TalosFinestraSchermo | undefined,
    elementiDelloSguardo: readonly TalosElementoSchermo[],
    schermata: { elementi: readonly { nome?: unknown, valore?: unknown }[], titolo?: string },
): TalosImprontaDelPasso {
    const importi = new Set<string>()
    for (const t of testiDellaSchermata(schermata)) {
        for (const { importo, valuta } of importiNelTesto(t)) importi.add(`${importo.toFixed(2)} ${valuta}`)
    }
    // ricontrollo del revisore (punto 5): anche la cifra scritta in un campo numerico, mai da un campo segreto (`cifraNelCampo`)
    for (const e of elementiDelloSguardo) {
        const cifra = cifraNelCampo(e)
        if (cifra !== null) importi.add(cifra)
    }
    const destinatari = elementiDelloSguardo
        .filter((e) => e.tipo === 'campo' && e.segreto !== true && typeof e.contenuto === 'string' && e.contenuto.trim() !== ''
            && CAMPO_DESTINATARIO.test(String(nomeConfrontabile(e.nomeCampo ?? e.etichetta)).trim()))
        .map((e) => e.contenuto!.replace(/\s+/gu, ' ').trim())
    const app = typeof finestra?.pacchetto === 'string' ? finestra.pacchetto.trim() : ''
    const destinatario = destinatari.join('; ').slice(0, MAX_DESTINATARIO)
    return {
        ...(app !== '' ? { app } : {}),
        ...(importi.size > 0 ? { importi: [...importi].sort().slice(0, MAX_IMPORTI) } : {}),
        ...(destinatario !== '' ? { destinatario } : {}),
    }
}

/**
 * La porta `protezioni` del ciclo, per UNA corsa. Le intenzioni si leggono una volta dalla frase dell'obiettivo; il bersaglio è
 * l'elemento con l'indice dell'azione, sul bersaglio vivo dello sguardo di questo giro; la finestra (punto 2) arriva dal ponte.
 *
 * ⛔ Chi non sa valutare NEGA: un'eccezione o un codice fuori elenco diventano «ferma» senza protezione, cioè non valutabile.
 */
export function talosProtezioniDelTelefono(obiettivo: string): TalosValutaPasso {
    const contesto = { richiesta: intenzioniDallaFrase(obiettivo), testoDellaPersona: obiettivo }
    return (azione, elementiDelloSguardo, finestra) => {
        try {
            const { elementi, schermata } = schermataPerLeProtezioni(elementiDelloSguardo, finestra)
            const bersaglio = azione.indice !== undefined ? (elementi.find((e) => e.ref === azione.indice) ?? null) : null
            const vivo = azione.indice !== undefined ? (elementiDelloSguardo.find((e) => e.indice === azione.indice) ?? null) : null
            const perLeProtezioni = talosAzionePerLeProtezioni(azione, vivo)
            if (cursoreSenzaNome(perLeProtezioni.tipo, vivo)) return { decisione: 'ferma', protezione: null, motivo: 'cursore-senza-nome' }
            const esito = valutaAzione({
                azione: perLeProtezioni,
                bersaglio,
                schermata,
                politica: POLITICHE.telefono,
                contesto,
            })
            let decisione = String(esito.decisione)
            let protezione = PROTEZIONI.includes(esito.protezione as TalosProtezione) ? esito.protezione as TalosProtezione : null
            let motivo: string | null = esito.motivo ?? null
            if (decisione === 'procedi') {
                const delTelefono = pagamentoDelTelefono(perLeProtezioni.tipo, bersaglio, schermata, elementiDelloSguardo, finestra?.modale === true)
                if (delTelefono !== null) {
                    decisione = String(POLITICHE.telefono.decidi({ protezione: 'pagamento', motivo: delTelefono }, contesto))
                    protezione = 'pagamento'
                    motivo = delTelefono
                }
            }
            const verdetto: TalosVerdettoDelPasso = { decisione, protezione, motivo }
            // l'impronta serve solo a ciò che la persona può consentire (punto 5): un passo che procede non ne ha bisogno
            if (decisione !== 'procedi' && talosConsentibile(protezione)) {
                verdetto.impronta = improntaDelPasso(finestra, elementiDelloSguardo, schermata)
            }
            return verdetto
        } catch {
            return { decisione: 'ferma', protezione: null, motivo: 'eccezione' }
        }
    }
}

export { talosPassoDaConsentire } from '@/lib/agent/passoConsentito'
