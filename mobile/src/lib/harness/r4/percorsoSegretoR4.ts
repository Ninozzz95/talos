/**
 * Un percorso è di un file segreto? La risposta del nucleo (`eUnFileSegreto`, `harness-ui/src/path-policy.mjs`) sul telefono: quel
 * modulo usa `node:fs` e nel WebView non si carica. L'ELENCO non è scritto qui: si estrae dal sorgente
 * (`testi-server-r4.mjs --area percorsi-segreti`); qui c'è solo la grammatica, e `percorsoSegretoR4.test.ts` la
 * confronta con quella vera. Le forme di Windows contano sempre: il telefono può guidare un PC.
 */
import dati from './testi/percorsi-segreti-r4.json'

const { elenco, esenzioniDiEsempio } = dati
const ACCOUNT_DI_SERVIZIO = new RegExp(dati.accountDiServizio.sorgente, dati.accountDiServizio.segni)
const FORMATI_DI_DATI = new RegExp(dati.formatiDiDati.sorgente, dati.formatiDiDati.segni)
const ESEMPIO_IN_MEZZO = new RegExp(`(?:${esenzioniDiEsempio.map((e) => e.replaceAll('.', '\\.')).join('|')})\\.([a-z0-9]+)$`, 'u')
/** Regola del giudice (20/12/2026), oltre all'elenco: queste parole nel nome del file. */
const PAROLE_DA_COPRIRE = ['secret', 'password', 'credentials'] as const

const finisceCon = (nome: string, code: readonly string[]) => code.some((c) => nome.endsWith(c))

function eNomeSegreto(nome: string): boolean {
    if (nome === '' || finisceCon(nome, elenco.esenzioni)) return false
    const formato = ESEMPIO_IN_MEZZO.exec(nome)?.[1]
    if (formato && FORMATI_DI_DATI.test(formato)) return false
    return nome === '.env' || nome.startsWith('.env.') || nome.endsWith('.env')
        || elenco.nomiFile.includes(nome)
        || elenco.prefissiNome.some((p) => nome.startsWith(p))
        || finisceCon(nome, elenco.estensioni)
        || ACCOUNT_DI_SERVIZIO.test(nome)
}

/** `\\?\`, `\\.\`, `\??\` di Windows: dietro, `C://` è un disco e non un indirizzo web. */
const SPAZIO_DEI_NOMI = /^(?:\/\/[?.]\/|\/\?\?\/)/u

function segmentiDi(percorso: string): string[] {
    const pulito = percorso.trim().replace(/^["'`]+|["'`]+$/gu, '').replaceAll('\\', '/').replace(/^([A-Za-z]):\/{2,}/u, '$1:/')
    if (pulito.includes('://') && !SPAZIO_DEI_NOMI.test(pulito)) return []
    return pulito.toLowerCase().split('/')
        .map((s, i) => (i === 0 ? s.replace(/^[a-z]:/u, '') : s).replace(/:.*$/u, ''))
        .filter((s) => s !== '' && s !== '.' && s !== '..')
}

export function ePercorsoSegretoDelNucleo(percorso: string): boolean {
    const segmenti = segmentiDi(percorso)
    const nome = segmenti.at(-1)
    if (nome === undefined) return false
    if (!finisceCon(nome, elenco.esenzioniOvunque) && segmenti.some((s) => elenco.cartelle.includes(s))) return true
    if (elenco.coppiePortachiavi.some(([a, b]) => segmenti.some((s, i) => s === a && segmenti[i + 1] === b))) return true
    if (Object.entries(elenco.fileInCartella).some(([cartella, nomi]) => segmenti.slice(0, -1).includes(cartella) && nomi.includes(nome))) return true
    return eNomeSegreto(nome) || elenco.comandiPortachiavi.includes(nome)
}

/** Il risultato che viene da questo file si copre con la maschera piena. */
export function percorsoDaCoprire(percorso: string): boolean {
    const nome = segmentiDi(percorso).at(-1) ?? ''
    return ePercorsoSegretoDelNucleo(percorso) || PAROLE_DA_COPRIRE.some((p) => nome.includes(p))
}
