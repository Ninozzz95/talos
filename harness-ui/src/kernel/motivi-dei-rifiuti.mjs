/*
 * The two «why this path is refused» sentences of `talosLavora` (moved out of `talosHarness.mjs` unchanged, so the size ratchet holds).
 * Both give the sentence WITHOUT the «REFUSED.» in front: the gate puts it after its own, the five tools use it after theirs.
 * Everything the closures read from the turn is passed in, read again at every call as before.
 */
import { bloccataDa, comandoNominaUnaBloccata, rifiutoMaiScrivibile, MAI_SCRIVIBILE_DAL_MODELLO } from '../path-policy.mjs'
import { vistaLinux } from './percorsi-casa-linux.mjs'

/*
 * EV-1, punto 13: la frase del rifiuto «mai scrivibile», o null. `bersaglio` è il percorso (scrivi, file_edit) o il comando (shell);
 *   le letture danno sempre null. Un elenco che non si sa leggere è un rifiuto (chiuso a guasto).
 */
export function motivoMaiScrivibileDi(tipo, bersaglio, { maiScrivibili, cartella }) {
    if (!Array.isArray(maiScrivibili) || maiScrivibili.length === 0 || typeof bersaglio !== 'string') return null
    let esito
    try { esito = rifiutoMaiScrivibile({ tipo, percorso: bersaglio, comando: bersaglio, cartella, maiScrivibili }) }
    catch { esito = { codice: MAI_SCRIVIBILE_DAL_MODELLO, radice: String(maiScrivibili[0]), irrisolvibile: true } }
    if (!esito) return null
    return `${tipo === 'shell' ? 'this command names' : `"${bersaglio}" is inside`} ${esito.radice}, TALOS's own record of the Creations: `
        + `the model can never write there, in any access level (${MAI_SCRIVIBILE_DAL_MODELLO}). `
        + 'Do not try another way; a Creation changes only through the creations tool.'
}

/** The never-writable refusal first, then the folders blocked for the device that sent this turn (read once per turn by `bloccatiDelGiro`). */
export async function motivoBloccatoDi(tipo, percorso, { motivoMaiScrivibile, bloccatiDelGiro, cartella, inCasaLinux, bloccataVistaDaLinux }) {
    const maiScrivibile = motivoMaiScrivibile(tipo, percorso)
    if (maiScrivibile) return maiScrivibile
    const bloccati = await bloccatiDelGiro()
    if (!bloccati) return null
    if (bloccati === 'illeggibile') {
        return 'the folders blocked for the device that sent this turn cannot be read (REMOTE_CONSENTS_UNREADABLE), so no file is touched in this turn. '
            + 'Do not try another way; tell the person, who can check the remote devices on the computer.'
    }
    const esito = tipo === 'shell'
        ? comandoNominaUnaBloccata(percorso, { cartella, bloccati })
        : (bloccataDa(percorso, { cartella, bloccati }) ?? (inCasaLinux() ? await bloccataVistaDaLinux(percorso, bloccati) : null))
    if (!esito) return null
    if (esito.irrisolvibile) {
        return `where "${percorso}" really leads cannot be worked out, and this turn has folders blocked for its device: it is not opened. `
            + 'Use a plain path inside the workspace.'
    }
    return `"${percorso}" is inside a folder the person blocked for the device that sent this turn (${esito.radice}). `
        + 'Do not try another way; if it is needed, ask the person to unblock it on the computer, in that device\'s remote folders.'
        + (tipo === 'shell' ? ' Note: a command that reaches the folder without naming it is not stopped by this check, so do not try that either.' : '')
}

/* ⛔⛔⛔ Owner 27/10/2026 — CARTELLE BLOCCATE (vedi `percorsiBloccatiFn`): l'elenco del giro, `null` se non ce n'è, 'illeggibile' se non si legge */
export async function bloccatiDelGiroDi(percorsiBloccatiFn) {
    if (typeof percorsiBloccatiFn !== 'function') return null
    try {
        const elenco = await percorsiBloccatiFn()
        return Array.isArray(elenco) && elenco.some((p) => typeof p === 'string' && p !== '') ? elenco : null
    }
    catch { return 'illeggibile' }
}

/*
 * ⛔ Revisione del blocco 11, A-R1 (27/10/2026, trovato provando la cura): nella casa Linux un collegamento creato da WSL (`ln -s`)
 *   è un punto di rianalisi che Windows non segue, e il percorso vero di `bloccataDa` (lato Windows) lo vedeva come un file
 *   qualunque: `leggi collegamento.txt`, `elenca cartellacoll` e `file_edit cartellacoll/segreto.txt` leggevano e cambiavano il
 *   segreto. Il percorso vero lo dice allora Linux (operazione `bloccata` del servente), con le radici nella vista Linux. Chiuso a
 *   guasto: una casa che non risponde vale «non si sa dove porta».
 */
export async function bloccataVistaDaLinuxDi(percorso, bloccati, { casaDelGiro, chiamaCasa }) {
    const linux = vistaLinux(String(percorso ?? ''), casaDelGiro)
    if (linux === null) return null // un altro computer: da Linux non ci si arriva, e il lato Windows ha già deciso
    const coppie = bloccati.map((b) => [vistaLinux(b, casaDelGiro), b]).filter(([l]) => typeof l === 'string' && l.startsWith('/'))
    if (coppie.length === 0) return null
    try {
        const esito = await chiamaCasa('bloccata', { radice: casaDelGiro.radice, percorso: linux, bloccati: coppie.map(([l]) => l) })
        if (!esito) return null
        return { ...esito, radice: coppie.find(([l]) => l === esito.radice)?.[1] ?? esito.radice }
    }
    catch { return { radice: coppie[0][1], irrisolvibile: true } }
}
