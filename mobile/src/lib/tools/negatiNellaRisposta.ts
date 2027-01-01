import type { TalosToolAuthorizationCheckpointV1 } from '@/lib/tools/toolAuthorizationCheckpoint'
import {
    TALOS_EMPTY_TOOL_AUTHORIZATIONS,
    type TalosToolAuthorizationGrantsV1,
    type TalosToolAuthorizationRequestV1,
} from '@/lib/tools/toolAuthorizations'
import type { TalosChatRepository } from '@/repositories/chatRepository'

/**
 * Dopo un «No» su un attrezzo, fino a fine risposta quell'attrezzo si richiede ogni volta, anche se ha un «Sempre»: le due schermate
 * (app e barra) possono averli detti insieme. Si legge dall'archivio, non dalla memoria: la risposta può continuarla l'altra
 * schermata, o riprendere dopo una morte. Vale per quel messaggio (`sendId`): dal messaggio dopo il «Sempre» torna a valere.
 *
 * `null` = l'archivio non si legge: allora nessuna concessione vale, e si chiede.
 */
export async function talosNegatiNellaRisposta(
    repository: TalosChatRepository,
    checkpoint: TalosToolAuthorizationCheckpointV1,
): Promise<ReadonlySet<string> | null> {
    const righe = await repository.listSessionToolActivities(checkpoint.session_id).catch(() => null)
    if (!righe) return null
    const altre = righe
        .filter((riga) => riga.operation === 'tool.authorization' && riga.id !== checkpoint.id)
        .map((riga) => riga.payload.checkpoint as Partial<TalosToolAuthorizationCheckpointV1> | undefined)
        .filter((altra) => altra?.send_identity?.sendId === checkpoint.send_identity.sendId)
        .flatMap((altra) => altra?.requests ?? [])
    const decise = [...altre, ...checkpoint.requests]
    const ultima = (tool: string, decision: TalosToolAuthorizationRequestV1['decision']): string => decise
        .filter((richiesta) => richiesta.tool === tool && richiesta.decision === decision)
        .reduce((dopo, { decided_at: quando }) => (quando && quando > dopo ? quando : dopo), '')
    // Un «Sempre» detto dopo il «No» è l'ultima parola della persona: vale subito.
    return new Set(decise
        .filter(({ tool, decision }) => decision === 'deny' && ultima(tool, 'deny') >= ultima(tool, 'always_allow'))
        .map(({ tool }) => tool))
}

/** Le concessioni «Sempre» buone per questa chiamata. Un «Sempre» detto proprio a questa chiamata resta valido. */
export function talosConcessioniDopoUnNo(
    grants: TalosToolAuthorizationGrantsV1,
    negati: ReadonlySet<string> | null,
    richiesta: TalosToolAuthorizationRequestV1 | undefined,
): TalosToolAuthorizationGrantsV1 {
    if (richiesta?.decision === 'always_allow' || negati?.size === 0) return grants
    if (!negati) return TALOS_EMPTY_TOOL_AUTHORIZATIONS
    return { ...grants, grants: Object.fromEntries(Object.entries(grants.grants).filter(([tool]) => !negati.has(tool))) }
}
