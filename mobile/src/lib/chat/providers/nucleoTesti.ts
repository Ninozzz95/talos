/**
 * What the chat says when a provider reached through the engine of the app refuses or fails. The engine speaks in codes and HTTP
 * statuses; codes it already has words for (`messaggioErroreModelloR4`) are not repeated here.
 */
const EN = {
    vecchio: 'This version of the app cannot use {provider} in chat yet. Update TALOS, or choose another model.',
    assente: '{provider} cannot be used in chat on this device. Choose another model.',
    spento: '{provider} could not be prepared on this device. Nothing was sent: try again.',
    chiave: '{provider} did not accept the key. Check it in Providers and access.',
    nonPermesso: 'The {provider} key was not accepted, or this model is not allowed with this key. Check the key, or choose another model.',
    chiaveManca: 'The {provider} key is missing. Add it in Providers and access.',
    portachiavi: 'The {provider} key could not be read from this device just now. This request was not sent: try again.',
    credito: 'The credit on your {provider} account has run out.',
    limite: '{provider} has reached its request limit. Try again shortly.',
    limiteSecondi: '{provider} has reached its request limit. Try again in {seconds} seconds.',
    modello: '{provider} does not have this model, or your key cannot use it. Choose another model.',
    contesto: 'The conversation is too long for this model.',
    troppoGrande: 'The message or an attachment is too large to be sent to {provider}. Shorten it, or attach a smaller file.',
    rimando: 'The {provider} address redirects elsewhere. Your key and the conversation were not sent there: check the address.',
    incerto: 'The connection dropped and the outcome is unknown: {provider} may have charged for this answer. It was not sent again.',
    troppi: 'Too many answers are being written at the same time. Wait for one to finish.',
    lunga: 'The answer is too long to be kept. Ask for a shorter one.',
    lungaIncerta: 'The answer is too long to be kept, and {provider} may have charged for it. Ask for a shorter one.',
    abbandonata: 'The answer was stopped because the app was no longer reading it.',
    abbandonataIncerta: 'The answer was stopped because the app was no longer reading it: {provider} may have charged for it.',
    rifiuto: 'The model declined to answer.',
    generico: '{provider} returned an error: {detail}',
}
const IT: typeof EN = {
    vecchio: 'Questa versione dell’app non può ancora usare {provider} nella chat. Aggiorna TALOS, oppure scegli un altro modello.',
    assente: '{provider} non si può usare nella chat su questo dispositivo. Scegli un altro modello.',
    spento: 'Non è stato possibile preparare {provider} su questo dispositivo. Non è stato inviato niente: riprova.',
    chiave: '{provider} non ha accettato la chiave. Controllala in Provider e accessi.',
    nonPermesso: '{provider}: la chiave non è accettata, oppure questo modello non è permesso con questa chiave. Controlla la chiave, o scegli un altro modello.',
    chiaveManca: 'Manca la chiave di {provider}. Aggiungila in Provider e accessi.',
    portachiavi: 'Non è stato possibile leggere la chiave di {provider} da questo dispositivo in questo momento. La richiesta non è partita: riprova.',
    credito: 'Il credito del tuo account {provider} è finito.',
    limite: '{provider} ha raggiunto il limite di richieste. Riprova fra poco.',
    limiteSecondi: '{provider} ha raggiunto il limite di richieste. Riprova fra {seconds} secondi.',
    modello: '{provider} non ha questo modello, oppure la tua chiave non può usarlo. Scegli un altro modello.',
    contesto: 'La conversazione è troppo lunga per questo modello.',
    troppoGrande: 'Il messaggio o un allegato è troppo grande per essere inviato a {provider}. Accorcialo, o allega un file più piccolo.',
    rimando: 'L’indirizzo di {provider} rimanda altrove. La chiave e la conversazione non sono state inviate lì: controlla l’indirizzo.',
    incerto: 'La connessione è caduta e l’esito non è noto: {provider} potrebbe aver addebitato questa risposta. Non è stata inviata di nuovo.',
    troppi: 'Ci sono troppe risposte in corso. Aspetta che una finisca.',
    lunga: 'La risposta è troppo lunga per essere conservata. Chiedine una più breve.',
    lungaIncerta: 'La risposta è troppo lunga per essere conservata, e {provider} potrebbe aver addebitato la richiesta. Chiedine una più breve.',
    abbandonata: 'La risposta è stata fermata perché l’app non la stava più leggendo.',
    abbandonataIncerta: 'La risposta è stata fermata perché l’app non la stava più leggendo: {provider} potrebbe aver addebitato la richiesta.',
    rifiuto: 'Il modello ha rifiutato di rispondere.',
    generico: '{provider} ha risposto con un errore: {detail}',
}

export type FraseNucleo = keyof typeof EN

export function fraseNucleo(frase: FraseNucleo, lingua: string, valori: Record<string, string> = {}): string {
    const tabella = lingua.toLowerCase().startsWith('it') ? IT : EN
    return tabella[frase].replace(/\{(\w+)\}/gu, (tutto, nome: string) => valori[nome] ?? tutto)
}

export interface ErroreDelNucleo {
    code: string
    message: string
    status?: number | null
    retryAfterMs?: number | null
    uncertain?: boolean
}

const PER_CODICE: Record<string, FraseNucleo> = {
    PROVIDER_KEY_MISSING: 'chiaveManca',
    PROVIDER_ADDRESS_REDIRECTS: 'rimando',
    CHAT_TURN_LIMIT: 'troppi',
    CHAT_TURN_TOO_LARGE: 'lunga',
    CHAT_TURN_ABANDONED: 'abbandonata',
    CHAT_TURN_GONE: 'incerto',
    CHAT_TURN_MODEL_INVALID: 'modello',
    // Not a full context: a summary would cost money and could not make the attachment smaller.
    PAYLOAD_LIMIT: 'troppoGrande',
    RUNTIME_NOT_AVAILABLE: 'vecchio',
}
// Some providers say «no credit» with a 429 or a 400: the words decide before the status.
const CREDITO = /insufficient[\s_-]*(?:balance|credit|quota|funds)|(?:credit|balance)[^.]{0,30}(?:exhausted|too low|depleted)|exceeded your current quota|arrearage/iu
const MODELLO = /model[^.]{0,80}(?:not found|not exist|does not exist|unknown|not supported)|(?:unknown|invalid|no such) model|model_not_found/iu

/** Which of our sentences tells this failure, or `null` when only the words of the provider do. */
export function qualeFrase(errore: ErroreDelNucleo, contestoPieno: boolean): FraseNucleo | null {
    // First of all: an answer that may have been paid says so, whatever stopped it.
    if (errore.uncertain) {
        if (errore.code === 'CHAT_TURN_TOO_LARGE') return 'lungaIncerta'
        return errore.code === 'CHAT_TURN_ABANDONED' ? 'abbandonataIncerta' : 'incerto'
    }
    if (Object.hasOwn(PER_CODICE, errore.code)) return PER_CODICE[errore.code]
    if (contestoPieno) return 'contesto'
    if (errore.status === 402 || CREDITO.test(errore.message)) return 'credito'
    if (errore.status === 401) return 'chiave'
    if (errore.status === 403) return 'nonPermesso'
    if (errore.status === 429) return errore.retryAfterMs && errore.retryAfterMs > 0 ? 'limiteSecondi' : 'limite'
    if (errore.status === 404 || MODELLO.test(errore.message)) return 'modello'
    return null
}
