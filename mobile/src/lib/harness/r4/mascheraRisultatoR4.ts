/**
 * I segreti nel risultato di un attrezzo, coperti SOLO dove si mostrano: il modello, il disco e gli eventi tengono il testo vero.
 * Le forme dei segreti sono del nucleo (`forme-di-segreto.mjs`); qui si decide QUALE delle sue due maschere usare, si copre una
 * chiave PEM a cui manca la fine, e si taglia il testo senza lasciare un mezzo segreto sul bordo.
 */
import { oscuraFormeDiSegreto, oscuraFormeDiSegretoNellaProsa, SEGRETO_OSCURATO } from '../../../../../harness-ui/src/forme-di-segreto.mjs'
import nomiAttrezzi from './testi/nomi-attrezzi-r4.json'
import { percorsoDaCoprire } from './percorsoSegretoR4'

export type MascheraR4 = (testo: string) => string

/** Ciò che esce da un comando; `tool_call` avvolge un attrezzo che da qui non si vede. */
const ESCE_DA_UN_COMANDO: readonly string[] = ['shell', 'prova', 'process_output', 'workflow_output', 'tool_call']
/** Gli attrezzi che lavorano su un file e il campo col percorso. `library_read` prende un id: il nome del file non si conosce mai. */
const CAMPO_DEL_FILE = new Map<string, string | null>([
    ['leggi', 'percorso'], ['scrivi', 'percorso'], ['file_edit', 'percorso'], ['elenca', 'percorso'], ['cerca', 'dentro'], ['view_image', 'path'],
    ['library_export', 'reference'], ['library_read', null], ['remote_device_send_file', 'path'], ['file_changes_undo', 'include'],
])

function argomentiDi(grezzi: string): Record<string, unknown> | null {
    try {
        const letti: unknown = JSON.parse(grezzi)
        return letti !== null && typeof letti === 'object' && !Array.isArray(letti) ? letti as Record<string, unknown> : null
    } catch {
        return null
    }
}

const eDaCoprire = (valore: unknown) => typeof valore !== 'string' || valore.trim() === '' || percorsoDaCoprire(valore)

function vuoleLaPiena(nome: string, grezzi: string): boolean {
    if (ESCE_DA_UN_COMANDO.includes(nome) || !Object.hasOwn(nomiAttrezzi.mappa, nome)) return true
    const campo = CAMPO_DEL_FILE.get(nome)
    if (campo === undefined) return false
    const argomenti = argomentiDi(grezzi)
    if (campo === null || argomenti === null) return true
    const valore = argomenti[campo]
    if (nome === 'cerca' && argomenti.nome !== undefined && eDaCoprire(argomenti.nome)) return true
    /* una ricerca senza cartella e un'immagine dal web non hanno un file: è il caso normale, non un percorso perso */
    if (valore === undefined && (nome === 'cerca' || (nome === 'view_image' && typeof argomenti.url === 'string'))) return false
    return Array.isArray(valore) ? valore.length === 0 || valore.some(eDaCoprire) : eDaCoprire(valore)
}

/** PIENA per i comandi, i file segreti, il percorso che manca e l'attrezzo che non si conosce; per il resto quella della prosa. */
export function mascheraPerR4(nome: string, argomenti: string): MascheraR4 {
    const delNucleo: MascheraR4 = vuoleLaPiena(nome, argomenti) ? oscuraFormeDiSegreto : oscuraFormeDiSegretoNellaProsa
    return (testo) => delNucleo(copriPemAperti(testo))
}

/** Oltre questa distanza dall'inizio la riga END non si cerca: si seguono le righe del corpo. */
const CORPO_PEM_MASSIMO = 65_536
/** Dopo tante righe vuote di fila il corpo è finito. */
const RIGHE_VUOTE_MASSIME = 8
const APRE_PEM = /-----BEGIN (?:[A-Z0-9]{1,20} ){0,3}PRIVATE KEY(?: BLOCK)?-----/gu
const CHIUDE_PEM = /-----END (?:[A-Z0-9]{1,20} ){0,3}PRIVATE KEY(?: BLOCK)?-----/yu
/* Una riga: l'a capo (vero, o scritto `\n` in un JSON), ciò che uno strumento le mette davanti (rientro, segno di diff, file, numero) e
   il corpo. Ogni ripetizione ha un tetto e si parte sempre dal punto esatto (`y`): una riga lunghissima si legge una volta sola. */
const A_CAPO = String.raw`(?:\r?\n|(?:\\{1,4}r)?\\{1,4}n)`
const DAVANTI = String.raw`[ \t>|+\-]{0,64}(?:[^\s:]{1,300}?[:\-](?=\d))?(?:\d{1,9}[ \t]{0,8}[:|│→\-\t ])?[ \t]{0,64}`
const FINE_RIGA = String.raw`[ \t]{0,8}(?=${A_CAPO}|["'\x60,]|$)`
const RIGA_DEL_CORPO = new RegExp(`${A_CAPO}${DAVANTI}(?:[A-Za-z0-9+/]{16,${CORPO_PEM_MASSIMO}}={0,2}|[A-Za-z0-9+/]{1,15}(?:={1,2}|(?=${A_CAPO}${DAVANTI}-----END|$))|(?:Proc-Type|DEK-Info|Version|Comment|Hash|Charset): {0,4}[^\\r\\n\\\\]{0,200})${FINE_RIGA}`, 'yu')
const RIGA_VUOTA = new RegExp(`${A_CAPO}${DAVANTI}(?=${A_CAPO})`, 'yu')

function fineDelPem(testo: string, daQui: number): number {
    const segno = testo.slice(daQui, daQui + CORPO_PEM_MASSIMO).indexOf('-----')
    if (segno !== -1) {
        CHIUDE_PEM.lastIndex = daQui + segno
        if (CHIUDE_PEM.test(testo)) return CHIUDE_PEM.lastIndex
    }
    let fine = daQui
    let vuote = 0
    for (let punto = daQui; vuote < RIGHE_VUOTE_MASSIME;) {
        RIGA_DEL_CORPO.lastIndex = RIGA_VUOTA.lastIndex = punto
        if (RIGA_DEL_CORPO.test(testo)) {
            fine = punto = RIGA_DEL_CORPO.lastIndex
            vuote = 0
        } else if (RIGA_VUOTA.test(testo)) {
            punto = RIGA_VUOTA.lastIndex
            vuote += 1
        } else break
    }
    return fine
}

/** Una chiave privata PEM senza la riga END (testo tagliato), o coi numeri di riga davanti: il nucleo la riconosce solo se è intera o pura. */
function copriPemAperti(testo: string): string {
    let uscita = ''
    let fatto = 0
    for (const trovato of testo.matchAll(APRE_PEM)) {
        if (trovato.index < fatto) continue
        const dopoIlTitolo = trovato.index + trovato[0].length
        const fine = fineDelPem(testo, dopoIlTitolo)
        if (fine === dopoIlTitolo) continue // solo il titolo, dentro un codice: decide il nucleo
        uscita += testo.slice(fatto, trovato.index) + SEGRETO_OSCURATO
        fatto = fine
    }
    return uscita + testo.slice(fatto)
}

/** Oltre le righe, un tetto in caratteri: una riga sola da 1 MB non deve fermare lo schermo. */
export const CARATTERI_ESITO_R4 = 120_000
/** Quanto testo dopo il taglio si legge per riconoscere un segreto che sta a cavallo. */
const MARGINE = 20_000

export type TestoMostratoR4 = { testo: string; righe: number; fermoAiCaratteri: boolean }

/** Le prime `quanteRighe` righe, coperte. `righe` conta quelle del testo vero. Si maschera solo ciò che si mostra più il margine. */
export function mostraCopertoR4(testo: string, quanteRighe: number, maschera: MascheraR4): TestoMostratoR4 {
    let righe = 1
    let taglio = testo.length
    for (let i = testo.indexOf('\n'); i !== -1; i = testo.indexOf('\n', i + 1)) {
        if (righe === quanteRighe) taglio = i
        righe += 1
    }
    const fermoAiCaratteri = taglio > CARATTERI_ESITO_R4
    if (fermoAiCaratteri) taglio = CARATTERI_ESITO_R4 - (/[\uD800-\uDBFF]/u.test(testo.charAt(CARATTERI_ESITO_R4 - 1)) ? 1 : 0)
    const conMargine = maschera(testo.slice(0, taglio + MARGINE))
    if (taglio === testo.length) return { testo: conMargine, righe, fermoAiCaratteri }
    const senza = maschera(testo.slice(0, taglio))
    return { testo: conMargine.startsWith(senza) ? senza : finoAlSegretoDelBordo(conMargine, senza), righe, fermoAiCaratteri }
}

/** Il taglio ha spezzato un segreto: si mostra la parte su cui le due letture concordano, poi il segno. */
function finoAlSegretoDelBordo(conMargine: string, senza: string): string {
    let uguali = 0
    while (uguali < senza.length && conMargine[uguali] === senza[uguali]) uguali += 1
    const segno = conMargine.lastIndexOf(SEGRETO_OSCURATO, uguali)
    if (segno !== -1 && segno + SEGRETO_OSCURATO.length >= uguali) uguali = segno
    return conMargine.slice(0, uguali) + SEGRETO_OSCURATO
}
