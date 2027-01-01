/**
 * The phrase of the cards the PC draws by itself (a local model, a folder of a device, a file to send, Claude with a subscription, …):
 * the event has no phrase, only the data. Here each type becomes a key of `testi/carte-del-telefono.json` (`asks.*`) with its values.
 *
 * Only what the event says: a value that is missing or has the wrong shape gives the shorter phrase, never an invented name. Never a
 * technical id (`idCorto`, `cartellaId`) nor a whole path: a folder and a file are said by name.
 */
import { nomeDiRipiegoAttrezzoR4, nomeUmanoAttrezzoR4 } from './agentiR4'
import { nomeModelloUmanoR4 } from './modelloR4'

type Dati = Record<string, unknown>
/** The key without `server.asks.`, and its values. */
export interface FraseDaiDatiR4 { nome: string; valori: Dati }
/** One clean line of a value of the event, ready to be shown, or `''`. */
type Pulisci = (valore: unknown) => string

const oggetto = (v: unknown): Dati => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Dati : {})
const senzaCartelle = (v: unknown) => (typeof v === 'string' ? v.split(/[\\/]/u).filter(Boolean).pop() ?? '' : '')

/** `base` when the value is missing, `conNome` with it. */
function conIlNome(base: string, conNome: string, valori: Dati): FraseDaiDatiR4 {
    return Object.values(valori).every((v) => v !== '') ? { nome: conNome, valori } : { nome: base, valori: {} }
}

function modelloLocale(a: Dati, pulisci: Pulisci, lingua: string): FraseDaiDatiR4 {
    const modello = pulisci(nomeModelloUmanoR4(a.modello, lingua))
    const aperto = pulisci(nomeModelloUmanoR4(a.aperto, lingua))
    if (a.azione === 'free') return conIlNome('localModel', 'localModelFree', { modello })
    if (a.azione !== 'open') return { nome: 'localModel', valori: {} }
    // the PC may keep both open: the card says which one is open now, not that it closes
    return modello && aperto ? { nome: 'localModelOpenBeside', valori: { modello, aperto } } : conIlNome('localModel', 'localModelOpen', { modello })
}

function finestra(a: Dati, pulisci: Pulisci, lingua: string): FraseDaiDatiR4 {
    const modello = pulisci(nomeModelloUmanoR4(a.modello, lingua))
    return modello && Number.isSafeInteger(a.dopo) && Number(a.dopo) > 0
        ? { nome: 'localModelWindowNamed', valori: { modello, finestra: a.dopo } } : { nome: 'localModelWindow', valori: {} }
}

/** The files the undo touches, as the PC counts them: the ones put back, and the skipped ones the model asked to include. */
function annulla(a: Dati): FraseDaiDatiR4 {
    const salta = Array.isArray(a.salta) ? a.salta : []
    const inclusi = Array.isArray(a.inclusi) ? a.inclusi : []
    const n = Array.isArray(a.ripristina) ? a.ripristina.length + salta.filter((f) => inclusi.includes(oggetto(f).percorso)).length : 0
    return n > 0 ? { nome: 'undoFiles', valori: { n } } : { nome: 'undo', valori: {} }
}

/** Claude with a subscription: the PC sends the name of its tool and the arguments as JSON text. */
const DI_CLAUDE: Readonly<Record<string, readonly [nome: string, campo: string]>> = {
    Write: ['claudeWrite', 'file_path'], Edit: ['claudeEdit', 'file_path'], MultiEdit: ['claudeEdit', 'file_path'], NotebookEdit: ['claudeEdit', 'notebook_path'],
    Read: ['claudeRead', 'file_path'], Bash: ['claudeCommand', 'command'], PowerShell: ['claudeCommand', 'command'],
    Glob: ['claudeSearch', 'pattern'], Grep: ['claudeSearch', 'pattern'], WebSearch: ['claudeWebSearch', 'query'], WebFetch: ['claudeWebPage', 'url'],
}
function claude(a: Dati, pulisci: Pulisci): FraseDaiDatiR4 {
    const attrezzo = typeof a.nome === 'string' ? a.nome : ''
    if (Object.hasOwn(DI_CLAUDE, attrezzo)) {
        const [nome, campo] = DI_CLAUDE[attrezzo]
        let argomenti: Dati = {}
        try { argomenti = oggetto(JSON.parse(String(a.dettaglio))) } catch { /* not JSON: only the name of the tool */ }
        const grezzo = argomenti[campo]
        const cosa = typeof grezzo === 'string' ? pulisci(campo.endsWith('_path') ? senzaCartelle(grezzo) : grezzo) : ''
        if (cosa) return { nome, valori: { cosa } }
    }
    return conIlNome('claude', 'claudeTool', { cosa: pulisci(nomeDiRipiegoAttrezzoR4(attrezzo)) })
}

/** The phrase for the data of the event, or null for a type that has none here. */
export function fraseDaiDatiR4(a: Dati, lingua: string, pulisci: Pulisci): FraseDaiDatiR4 | null {
    const dispositivo = pulisci(oggetto(a.telefono).nome)
    const cartella = pulisci(senzaCartelle(oggetto(a.cartella).nome))
    /** Without the name of the folder the short phrase; without the name of the device the folder is still said. */
    const suUnaCartella = (nome: string) => (cartella && !dispositivo ? { nome: `${nome}Folder`, valori: { cartella } } : conIlNome(nome, `${nome}Named`, { cartella, dispositivo }))
    switch (a.tipo) {
        case 'workflow_run': return conIlNome('workflow', 'workflowNamed', { nome: pulisci(a.nome) })
        case 'local_model': return modelloLocale(a, pulisci, lingua)
        case 'local_model_window': return finestra(a, pulisci, lingua)
        case 'file_changes_undo': return annulla(a)
        case 'remote_phone_pair': return { nome: 'devicePair', valori: {} }
        case 'remote_phone_revoke': return conIlNome('deviceRevoke', 'deviceRevokeNamed', { dispositivo })
        case 'remote_phone_folder_allow': return suUnaCartella('folderAllow')
        case 'remote_phone_folder_revoke': return suUnaCartella('folderRevoke')
        case 'remote_phone_folder_unblock': return suUnaCartella('folderUnblock')
        case 'remote_control': return { nome: a.acceso === true ? 'remoteOn' : a.acceso === false ? 'remoteOff' : 'remote', valori: {} }
        case 'remote_device_send_file': {
            const file = pulisci(senzaCartelle(oggetto(a.file).nome))
            return file && !dispositivo ? { nome: 'sendFileName', valori: { file } } : conIlNome('sendFile', 'sendFileNamed', { file, dispositivo })
        }
        case 'abbonamento': return claude(a, pulisci)
        // a turn started by a creation: the PC sends an English phrase without a key
        case 'chiamata-dal-testo': return a.origine === 'creazione' ? conIlNome('creation', 'creationNamed', { cosa: pulisci(nomeUmanoAttrezzoR4(a.nome, lingua) || nomeDiRipiegoAttrezzoR4(a.nome)) }) : null
        default: return null
    }
}
