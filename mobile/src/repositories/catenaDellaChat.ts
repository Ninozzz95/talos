import type { TalosToolChainState } from '@/lib/tools/security'
import type { TalosSqlConnection } from '@/persistence/sqliteTypes'
import type { CreateToolActivityInput, TalosChatRepository, TalosLocalToolActivity } from '@/repositories/chatRepository'

/**
 * Che cosa è entrato in una conversazione, ricavato dalle righe degli esiti che la chat salva già (`talos_chat_tool_activities`):
 * ogni riga dice che cosa ha portato dentro il SUO strumento, e la catena è la loro somma. Nessun archivio in più: le righe si
 * aggiungono e basta, due pagine non possono coprirsi a vicenda, seguono la chat quando cambia id e spariscono con lei.
 * Le righe scritte prima di questa etichetta non dicono niente, e valgono per quello che valevano: dopo un riavvio, niente.
 */
const PRIVATI = 'chain_private'
const NON_FIDATI = 'chain_untrusted'
/** La riga di una richiesta di permesso (`toolAuthorizationCheckpoint.ts`): non è un esito. */
const RICHIESTA = 'tool.authorization'

/** Si scrive per ULTIMA nella riga: le prove di uno strumento non possono togliere l'etichetta. */
export function etichettaDellaCatena(portato: TalosToolChainState | undefined): Record<string, true> {
    return {
        ...(portato?.privateDataSeen ? { [PRIVATI]: true as const } : {}),
        ...(portato?.untrustedSeen ? { [NON_FIDATI]: true as const } : {}),
    }
}

/** L'altra pagina può tenere il database per un attimo: due altri tentativi, poi è un guasto vero. */
const ATTESE_MS = [200, 500] as const
const GIA_SCRITTA = /TALOS_TOOL_ACTIVITY_EXISTS|UNIQUE constraint failed: talos_chat_tool_activities\.id/u

/**
 * Salva l'esito di uno strumento riprovando la STESSA riga, con lo stesso id: lo strumento non si ripete e la riga resta una sola.
 * Se un nuovo tentativo la trova già, il primo era arrivato e si era persa solo la risposta. Una scadenza non si riprova: ha già
 * tenuto fermo il modello per tutto il suo tempo.
 */
export async function salvaEsito(
    repository: Pick<TalosChatRepository, 'appendToolActivity'>,
    riga: CreateToolActivityInput,
): Promise<void> {
    for (let giro = 0; ; giro += 1) {
        try {
            await repository.appendToolActivity(riga)
            return
        } catch (errore) {
            const motivo = errore instanceof Error ? errore.message : String(errore)
            if (giro > 0 && GIA_SCRITTA.test(motivo)) return
            const attesa = ATTESE_MS[giro]
            if (attesa === undefined || motivo.endsWith('_TIMEOUT')) throw errore
            await new Promise((resolve) => { setTimeout(resolve, attesa) })
        }
    }
}

/**
 * Il conto lo fa il database: le righe di una chat lunga pesano, e questa domanda si fa a ogni strumento.
 * Contano solo gli esiti riusciti: una richiesta di permesso o uno strumento fallito non hanno portato dentro niente.
 */
export async function leggiCatena(database: TalosSqlConnection, sessionId: string): Promise<TalosToolChainState> {
    const [riga] = await database.query(
        `SELECT MAX(instr(evidence_json, '"${PRIVATI}":true') > 0) AS privati,
                MAX(instr(evidence_json, '"${NON_FIDATI}":true') > 0) AS non_fidati
         FROM talos_chat_tool_activities WHERE session_id = ? AND status = 'succeeded' AND operation <> '${RICHIESTA}'`,
        [sessionId],
    )
    if (!riga) throw new Error('TALOS_CHAIN_UNREADABLE')
    return { privateDataSeen: Number(riga.privati) === 1, untrustedSeen: Number(riga.non_fidati) === 1 }
}

export function catenaDalleRighe(righe: readonly TalosLocalToolActivity[]): TalosToolChainState {
    const esiti = righe.filter((riga) => riga.status === 'succeeded' && riga.operation !== RICHIESTA)
    return {
        privateDataSeen: esiti.some((riga) => riga.evidence[PRIVATI] === true),
        untrustedSeen: esiti.some((riga) => riga.evidence[NON_FIDATI] === true),
    }
}
