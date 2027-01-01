/**
 * Telefono 0.1.56 (owner 20/12/2026, «Permessi in accesso completo»): in Accesso pieno il kernel cambia i ganci e la configurazione di
 * git, l'elenco di fiducia e i file dell'uso del computer senza carta, e lo dice con `CUSTOM talos.senza-carta`. Le regole sono quelle
 * del PC (`harness-ui/frontend/src/components/avviso-senza-carta.js`), le parole le sue (`testi/senza-carta-r4.json`, dal generatore).
 * Il comando e il testo arrivano già coperti dal kernel (`git-senza-carta.mjs`): qui non si aggiunge niente.
 */
import senzaCarta from './testi/senza-carta-r4.json'
import separatore from './testi/chat-separatore-r4.json'
import nota from './testi/chat-nota-r4.json'
import type { TalosR4ClientePonte } from './clienteR4'
import type { VoceSenzaCartaR4 } from './senzaCartaChiave'

export const EVENTO_SENZA_CARTA_R4 = 'talos.senza-carta'
/** La forma che la rotta accetta (`SCHEMA_ANNULLA_GIT`, `git-senza-carta.mjs`): entra in un percorso, qualunque altra non passa. */
const ID_ANNULLA = /^git-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u

const eGenere = (v: unknown): v is VoceSenzaCartaR4['genere'] => v === 'git' || v === 'computer-use' || v === 'fiducia'

/** L'evento diventa la voce della riga; `null` se non è suo o se è storto. */
export function voceSenzaCartaR4(evento: Record<string, unknown>): VoceSenzaCartaR4 | null {
    if (evento.name !== EVENTO_SENZA_CARTA_R4) return null
    const v = evento.value as Record<string, unknown> | null | undefined
    if (!v || typeof v !== 'object' || typeof v.idAvviso !== 'string' || !v.idAvviso || !eGenere(v.genere)) return null
    const annullato = v.annullato === true
    return {
        idAvviso: v.idAvviso, genere: v.genere, annullato,
        file: (Array.isArray(v.file) ? v.file : []).filter((x): x is string => typeof x === 'string' && x !== ''),
        comando: typeof v.comando === 'string' ? v.comando : '',
        annulla: !annullato && v.genere === 'git' && typeof v.annulla === 'string' && ID_ANNULLA.test(v.annulla) ? v.annulla : null,
        testo: typeof v.testo === 'string' ? v.testo : '',
    }
}

type Tabella = { it: Record<string, string>; en: Record<string, string> }
/** Il valore entra con una funzione: un comando con `$&` o `$1` resta com'è. */
export const testoDi = (t: Tabella, chiave: string, lingua: string, valori: Record<string, string> = {}) =>
    (t[/^it(?:-|$)/iu.test(lingua) ? 'it' : 'en'][chiave] ?? t.en[chiave] ?? chiave).replace(/\{(\w+)\}/gu, (_, k: string) => valori[k] ?? `{${k}}`)

export interface TestiSenzaCartaR4 { riga: string; dettagli: string; apri: string; tecnico: string; annulla: string }

/** Le parole della riga (`testiAvvisoSenzaCarta` del PC). */
export function testiSenzaCartaR4(v: VoceSenzaCartaR4, lingua: string): TestiSenzaCartaR4 {
    const di = (chiave: string, valori?: Record<string, string>) => testoDi(senzaCarta, chiave, lingua, valori)
    const comuni = {
        apri: testoDi(separatore, 'context.separator.details', lingua), tecnico: testoDi(nota, 'note.serverText', lingua), annulla: di('undo.button'),
    }
    const file = v.file.join(', ')
    if (v.genere === 'fiducia') return { ...comuni, riga: di('row.trust'), dettagli: di('details.trust', { nomi: file }) }
    const git = v.genere === 'git'
    const frasi: string[] = []
    if (!v.annullato) frasi.push(di(git ? 'details.git' : 'details.computerUse'))
    if (file) frasi.push(di(v.annullato ? 'details.filesBack' : 'details.files', { file }))
    if (git && !v.annullato && !v.annulla) frasi.push(di('details.noUndo'))
    if (v.comando) frasi.push(di('details.command', { comando: v.comando }))
    return { ...comuni, riga: di(v.annullato ? 'row.undone' : git ? 'row.git' : 'row.computerUse'), dettagli: frasi.join(' ') }
}

export type EsitoAnnulloR4 = 'annullato' | 'copia-assente' | 'cambiato-dopo' | 'non-riuscito'

/** Perché l'annullo non è riuscito, con le parole del PC. */
export function fraseAnnulloR4(esito: Exclude<EsitoAnnulloR4, 'annullato'>, lingua: string): string {
    const chiave = esito === 'copia-assente' ? 'undo.gone' : esito === 'cambiato-dopo' ? 'undo.changedLater' : 'undo.failed'
    return testoDi(senzaCarta, chiave, lingua)
}

export interface AnnulloSenzaCartaR4 {
    disponibile: () => Promise<boolean>
    annulla: () => Promise<EsitoAnnulloR4>
}

/** La rotta del PC, `…/sessions/<id>/file-undo/<git-uuid>`: GET dice se la copia c'è ancora, POST la rimette. Non lancia mai. */
export function annulloSenzaCartaR4(cliente: TalosR4ClientePonte, sessioneId: string, idAnnulla: string): AnnulloSenzaCartaR4 {
    const percorso = `/api/v1/sessions/${encodeURIComponent(sessioneId)}/file-undo/${idAnnulla}`
    const chiedi = async (opzioni: { metodo: 'GET' } | { metodo: 'POST'; corpo: string }): Promise<Record<string, unknown> | null> => {
        try {
            const risposta = await cliente.richiesta({ percorso, ...opzioni })
            const dati = (JSON.parse(risposta.corpo) as { data?: unknown } | null)?.data
            return dati && typeof dati === 'object' ? dati as Record<string, unknown> : null
        } catch {
            return null
        }
    }
    return {
        disponibile: async () => (await chiedi({ metodo: 'GET' }))?.disponibile === true,
        annulla: async () => {
            const r = await chiedi({ metodo: 'POST', corpo: JSON.stringify({ include: [] }) })
            if (r?.ok === true) return 'annullato'
            return r?.perche === 'copia-assente' || r?.perche === 'cambiato-dopo' ? r.perche : 'non-riuscito'
        },
    }
}
