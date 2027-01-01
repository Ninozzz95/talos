import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import type { TalosToolAuthorizationCheckpointV1 } from '@/lib/tools/toolAuthorizationCheckpoint'
import type { TalosToolAuthorizationDecision } from '@/lib/tools/toolAuthorizations'
import type { TalosChatRepository, TalosLocalToolActivity } from '@/repositories/chatRepository'

/**
 * L'app e la barra sono due WebView con lo stesso archivio e due coordinatori: dopo un permesso la risposta la continua UNA sola.
 * Il turno è una Web Lock col nome del punto di controllo: il browser la toglie da solo quando la pagina muore, e la passa a chi
 * aspetta. Un segno sul disco non basterebbe: dopo una morte resterebbe lì e il permesso concesso sarebbe bloccato per sempre.
 * Senza Web Locks (WebView prima della 69), e nelle chat temporanee (una sola schermata), non cambia niente.
 */
interface Aperta {
    activity: TalosLocalToolActivity
    checkpoint: TalosToolAuthorizationCheckpointV1
}

/** Il tocco della persona non può più valere: `started` = un «No» con l'attrezzo già partito; `denied` = un sì su un «No» già scritto. */
export type TalosAnsweredElsewhere = (come: 'started' | 'denied') => void

/** Quante continuazioni sono finite da sole (risposta, errore o Stop) senza chiudere il permesso: una morte non lo scrive. */
const finite = (aperta: Aperta | undefined): unknown => aperta?.activity.evidence.runs_ended ?? 0
/** Perché si chiede il turno: per ripartire se l'altra muore, perché la persona ha toccato «Riprova», o solo per sapere com'è finita. */
type Perche = 'riparti' | 'riprova' | 'aspetta'

export function creaUnaContinuazione(deps: {
    repository: TalosChatRepository
    open: Map<string, Aperta>
    leggi(activity: TalosLocalToolActivity): Promise<TalosToolAuthorizationCheckpointV1 | null>
    adotta(activity: TalosLocalToolActivity): Promise<void>
    onReady(checkpoint: TalosToolAuthorizationCheckpointV1): Promise<void> | void
    onReadyFailed?: (checkpoint: TalosToolAuthorizationCheckpointV1, error: unknown) => void
    onElsewhere?: () => void
    onAnsweredElsewhere?: TalosAnsweredElsewhere
}) {
    const serrature = (checkpoint: TalosToolAuthorizationCheckpointV1): LockManager | undefined =>
        typeof navigator === 'undefined' || talosIsEphemeralSessionId(checkpoint.session_id) ? undefined : navigator.locks
    const daChiudere = (activity: TalosLocalToolActivity): boolean =>
        activity.operation === 'tool.authorization' && (activity.status === 'pending' || activity.status === 'recovery_required')

    /** I permessi che l'archivio non ha lasciato rileggere: restano buoni sul disco, e la persona li fa ripartire con «Riprova». */
    const illeggibili = new Set<string>()
    const ferma = (checkpoint: TalosToolAuthorizationCheckpointV1): boolean =>
        illeggibili.has(checkpoint.id) && checkpoint.requests.every((request) => request.decision !== 'pending')

    /** Un archivio occupato per un attimo non deve costare un permesso già dato: si ritenta due volte prima di arrendersi. */
    async function leggiRighe(mia: Aperta): Promise<TalosLocalToolActivity[]> {
        const { id, session_id: sessione } = mia.checkpoint
        for (const attesa of [100, 300, 0]) {
            try {
                const righe = await deps.repository.listSessionToolActivities(sessione)
                illeggibili.delete(id)
                return righe
            } catch (error) {
                if (attesa === 0) {
                    illeggibili.add(id)
                    throw error
                }
                await new Promise((passa) => setTimeout(passa, attesa))
            }
        }
        return []
    }

    /** Il permesso com'è adesso sul disco; `undefined` se nel frattempo un'altra schermata l'ha chiuso. */
    async function rileggi(mia: Aperta, attivita?: TalosLocalToolActivity[]): Promise<Aperta | undefined> {
        if (!serrature(mia.checkpoint)) return mia
        const righe = attivita ?? await leggiRighe(mia)
        const activity = righe.find((riga) => riga.id === mia.activity.id)
        if (!activity || !daChiudere(activity)) {
            deps.open.delete(mia.checkpoint.id)
            return undefined
        }
        const checkpoint = await deps.leggi(activity)
        if (!checkpoint) throw new Error('TALOS_TOOL_AUTHORIZATION_CHECKPOINT_INVALID')
        const adesso = { activity, checkpoint }
        deps.open.set(checkpoint.id, adesso)
        return adesso
    }

    /**
     * Rileggere il permesso e scriverci sopra è un gesto solo fra le schermate: così un «No» e l'attrezzo che sta per partire
     * passano uno alla volta. La presa è breve e diversa da quella della continuazione, che dura quanto la risposta.
     */
    async function daSolo<T>(mia: Aperta, fai: (adesso: Aperta | undefined) => Promise<T>): Promise<T> {
        const locks = serrature(mia.checkpoint)
        if (!locks) return fai(mia)
        return await locks.request(`talos-decision:${mia.checkpoint.id}`, async () => fai(await rileggi(mia))) as T
    }

    /** Che cosa è già stato risposto a questa domanda, anche a permesso chiuso; `undefined` se nessuno ha risposto. */
    async function risposta(mia: Aperta, adesso: Aperta | undefined, requestId: string): Promise<TalosToolAuthorizationDecision | undefined> {
        let checkpoint: TalosToolAuthorizationCheckpointV1 | null | undefined = adesso?.checkpoint
        if (!checkpoint) {
            const righe = await leggiRighe(mia)
            const chiusa = righe.find((riga) => riga.id === mia.activity.id && riga.status === 'succeeded')
            checkpoint = chiusa && await deps.leggi(chiusa)
        }
        return checkpoint?.requests.find((request) => request.id === requestId)?.decision
    }

    /** Col turno in mano: si riparte dal disco, e solo se chi c'era prima è morto e non se ha finito da sé o è stato fermato. */
    async function turno(mia: Aperta, perche: Perche): Promise<void> {
        const { id } = mia.checkpoint
        const attivita = await leggiRighe(mia)
        const adesso = await rileggi(mia, attivita)
        // Un attrezzo dall'esito incerto non si ripete mai da solo: solo se a chiederlo è stata la persona, da questa schermata.
        const certo = adesso?.checkpoint.phase !== 'running_tools' && adesso?.activity.status === 'pending' && perche !== 'aspetta'
        if (!adesso || finite(adesso) !== finite(mia) || !(certo || perche === 'riprova')) {
            // L'altra schermata può aver chiesto un permesso nuovo: qui si deve poter rispondere anche a quello.
            for (const riga of attivita) if (daChiudere(riga) && !deps.open.has(riga.id)) await deps.adotta(riga)
            deps.onElsewhere?.()
            return
        }
        try {
            await deps.onReady(adesso.checkpoint)
        } finally {
            const rimasta = deps.open.get(id)
            if (rimasta) {
                await daSolo(rimasta, async (ora) => {
                    if (!ora) return
                    const evidence = { ...ora.activity.evidence, runs_ended: Number(finite(ora)) + 1 }
                    deps.open.set(id, { ...ora, activity: { ...ora.activity, evidence } })
                    await deps.repository.updateToolActivity(ora.activity.id, { evidence })
                }).catch(() => undefined)
            }
        }
    }

    /** Il turno è di un'altra schermata: si torna subito (l'apertura non deve aspettarla) e si resta in fila. */
    async function continua(checkpoint: TalosToolAuthorizationCheckpointV1, perche: Perche = 'riparti'): Promise<void> {
        const locks = serrature(checkpoint)
        const mia = deps.open.get(checkpoint.id)
        if (!locks || !mia) return deps.onReady(checkpoint)
        const nome = `talos-continuation:${checkpoint.id}`
        const preso = await locks.request(nome, { ifAvailable: true }, async (presa) => {
            if (presa) await turno(mia, perche)
            return presa !== null
        })
        if (!preso) void locks.request(nome, () => turno(mia, perche)).catch((error: unknown) => deps.onReadyFailed?.(checkpoint, error))
    }

    return {
        rileggi,
        ferma,
        /** Da solo sulla domanda aperta qui: `mia` è la copia di questa schermata, `adesso` quella sul disco. */
        async domanda(requestId: string, fai: (mia: Aperta, adesso: Aperta | undefined) => Promise<void>): Promise<void> {
            const mia = [...deps.open.values()].find(({ checkpoint }) =>
                checkpoint.requests.some((request) => request.id === requestId && request.decision === 'pending'))
            if (mia) await daSolo(mia, (adesso) => fai(mia, adesso))
        },
        /** L'attrezzo sta per partire: valgono le decisioni sul disco. Se è già partito non c'è più niente da rileggere. */
        async parte<T>(id: string, fai: (adesso: Aperta) => Promise<T>): Promise<T> {
            const mia = deps.open.get(id)
            const conQuella = (adesso: Aperta | undefined): Promise<T> => {
                if (!adesso) throw new Error('TALOS_TOOL_AUTHORIZATION_CHECKPOINT_NOT_FOUND')
                return fai(adesso)
            }
            return mia?.checkpoint.phase === 'before_tools' ? daSolo(mia, conQuella) : conQuella(mia)
        },
        /**
         * La domanda aperta qui ha già una risposta scritta dall'altra schermata: si può ancora scrivere sopra? Solo prima che
         * l'attrezzo parta, e solo per un «No» (vince sempre) o per un «Sempre» che allarga un sì. Se no, si dice perché.
         */
        async giaRisposto(mia: Aperta, adesso: Aperta | undefined, requestId: string, decision: TalosToolAuthorizationDecision) {
            const prima = await risposta(mia, adesso, requestId)
            if (prima === 'pending') return { prima, scrivi: true }
            const scrivi = adesso?.checkpoint.phase === 'before_tools' && (decision === 'deny' || (decision === 'always_allow' && prima !== 'deny'))
            const opposta = prima !== undefined && !scrivi && (prima === 'deny') !== (decision === 'deny')
            if (opposta) deps.onAnsweredElsewhere?.(prima === 'deny' ? 'denied' : 'started')
            // Da qui non deve partire niente, ma la scheda se ne va da sola quando l'altra schermata ha finito.
            if (adesso && !scrivi && (opposta || adesso.checkpoint.phase === 'running_tools')) {
                void continua(adesso.checkpoint, 'aspetta').catch(() => undefined)
            }
            return { prima, scrivi }
        },
        continua,
        /** La persona lo chiede adesso: si riparte da com'è adesso, anche se l'altra schermata ha appena fallito. */
        async riprova(id: string): Promise<boolean> {
            const mia = deps.open.get(id)
            if (!mia || !(mia.checkpoint.phase === 'running_tools' || ferma(mia.checkpoint))) return false
            const adesso = await rileggi(mia)
            if (adesso) await continua(adesso.checkpoint, 'riprova')
            else deps.onElsewhere?.()
            return adesso !== undefined
        },
    }
}
