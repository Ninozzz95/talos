/**
 * Riga 316, P5 (contratto del lotto F): un permesso o un piano resta aperto mentre TALOS lavora. Qui le sole funzioni pure:
 *   · `talos.permesso-aperto {requestId, altroLavoro:true}`: dopo quella richiesta TALOS ha lavorato ancora, la carta porta una nota in più;
 *   · lo stesso evento con `richiestoDiNuovo:true` (S5): la carta rifatta dice che è una seconda richiesta, e non cambia altro;
 *   · `QueuedMessageDelivered.carteAperte [{requestId, tipo}]`: TALOS ha letto un messaggio. Un piano aspetta ancora la scelta; un permesso
 *     vale da qui per una volta sola;
 *   · `altroLavoroVisto`: il sì lo porta solo se la nota era a schermo; senza, il nucleo risponde `APPROVAL_WORLD_CHANGED`.
 * Quali carte prendono la nota lo decide solo il nucleo, mandando l'evento: qui non c'è nessun elenco di strumenti.
 * Un PC che non manda questi campi non cambia niente. La rigiocata rimanda gli stessi eventi: segnare due volte è come una.
 */
import type { TalosMobileMessageView } from '@/components/chat/mobileChatTypes'
import { TALOS_METADATA_APPROVAZIONE, type VoceApprovazioneR4 } from './approvazioneChiave'
import { TALOS_METADATA_PIANO, type VocePianoR4 } from './pianoChiave'

/** Il rifiuto del nucleo a un sì dato senza sapere del lavoro fatto dopo la richiesta: la carta resta aperta. */
export const CODICE_MONDO_CAMBIATO_R4 = 'APPROVAL_WORLD_CHANGED'

type Messaggi = readonly TalosMobileMessageView[]

/** Cambia la voce delle sole carte trovate; se non cambia niente torna `null`, così chi chiama tiene lo stato di prima. */
function conVoci<V>(messaggi: Messaggi, chiave: string, cambia: (voce: V) => V | null): TalosMobileMessageView[] | null {
    let cambiato = false
    const nuovi = messaggi.map((m) => {
        const voce = m.metadata?.[chiave] as V | undefined
        const nuova = voce ? cambia(voce) : null
        if (!nuova) return m
        cambiato = true
        return { ...m, metadata: { ...m.metadata, [chiave]: nuova } }
    })
    return cambiato ? nuovi : null
}

/** La carta del permesso con le sue note, una indipendente dall'altra. Una carta già chiusa, ignota o già segnata non cambia. */
export function conIlPermessoAperto<C extends { messaggi: TalosMobileMessageView[] }>(c: C, valore: unknown): C {
    const v = (valore && typeof valore === 'object' ? valore : {}) as { requestId?: unknown; altroLavoro?: unknown; richiestoDiNuovo?: unknown }
    if (typeof v.requestId !== 'string' || !v.requestId) return c
    const messaggi = conVoci<VoceApprovazioneR4>(c.messaggi, TALOS_METADATA_APPROVAZIONE, (voce) => {
        if (voce.requestId !== v.requestId || voce.esito) return null
        const altroLavoro = v.altroLavoro === true && !voce.altroLavoro
        const richiestoDiNuovo = v.richiestoDiNuovo === true && !voce.richiestoDiNuovo
        if (!altroLavoro && !richiestoDiNuovo) return null
        return { ...voce, ...(altroLavoro ? { altroLavoro } : {}), ...(richiestoDiNuovo ? { richiestoDiNuovo } : {}) }
    })
    return messaggi ? { ...c, messaggi } : c
}

/** I piani e i permessi rimasti aperti dopo la lettura di un messaggio. Una revisione nuova del piano rinasce senza il segno. */
export function conLeCarteAperte<C extends { messaggi: TalosMobileMessageView[] }>(c: C, carteAperte: unknown): C {
    const di = (tipo: string) => new Set((Array.isArray(carteAperte) ? carteAperte : [])
        .filter((x) => x?.tipo === tipo && typeof x.requestId === 'string' && x.requestId).map((x) => x.requestId as string))
    const piani = di('piano')
    const permessi = di('permesso')
    let messaggi: TalosMobileMessageView[] | null = null
    if (piani.size > 0) messaggi = conVoci<VocePianoR4>(c.messaggi, TALOS_METADATA_PIANO, (voce) => (
        voce.proposta.requestId && piani.has(voce.proposta.requestId) && !voce.esito && !voce.letto ? { ...voce, letto: true } : null))
    if (permessi.size > 0) messaggi = conVoci<VoceApprovazioneR4>(messaggi ?? c.messaggi, TALOS_METADATA_APPROVAZIONE, (voce) => (
        permessi.has(voce.requestId) && !voce.esito && !voce.superato ? { ...voce, superato: true } : null)) ?? messaggi
    return messaggi ? { ...c, messaggi } : c
}
