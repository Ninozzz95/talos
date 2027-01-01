/**
 * Che cosa è già passato in ogni conversazione.
 *
 * ## Perché non vive nel tool
 *
 * Perché non è uno stato del tool: è uno stato del **discorso**. Una pagina web
 * letta dieci messaggi fa conta ancora, e deve continuare a contare — se la
 * provenienza si perde per strada, il sistema considera pulito un dato che non
 * lo è, ed è il modo in cui una difesa contro l'iniezione indiretta smette di
 * funzionare senza che nessuno se ne accorga.
 *
 * ## Dove sta davvero
 *
 * Nelle righe degli esiti della chat (`catenaDellaChat.ts`), che l'app e la
 * barra leggono dallo stesso database: la chat continuata nell'altra pagina, o
 * dopo un riavvio, ha ancora davanti il testo della pagina web, e quindi deve
 * avere ancora il segno. La mappa qui sotto è solo ciò che QUESTA pagina ha
 * visto: può aggiungere un segno (una riga non salvata), mai toglierlo.
 */

import { talosWithTimeout } from '@/lib/talosDeviceLog'
import { TALOS_EMPTY_CHAIN, talosOriginForWrite, type TalosContentOrigin, type TalosToolChainState } from '@/lib/tools/security'
import type { TalosChatRepository } from '@/repositories/chatRepository'

/** Una lettura appesa terrebbe fermo lo strumento per sempre: oltre questo tempo vale come illeggibile. */
const LETTURA_MS = 4_000

/** Chiave nulla = tool eseguiti fuori da una sessione: hanno una catena loro. */
const catene = new Map<string, TalosToolChainState>()

const FUORI_SESSIONE = '\u0000senza-sessione'

function chiave(sessionId: string | null): string {
    return sessionId ?? FUORI_SESSIONE
}

function somma(una: TalosToolChainState, altra: TalosToolChainState): TalosToolChainState {
    return {
        privateDataSeen: una.privateDataSeen || altra.privateDataSeen,
        untrustedSeen: una.untrustedSeen || altra.untrustedSeen,
    }
}

/** Si rilegge a ogni decisione: l'altra pagina può aver letto una pagina web un attimo fa. */
export async function talosChainFor(
    sessionId: string | null,
    repository: Pick<TalosChatRepository, 'readSessionChain'>,
): Promise<TalosToolChainState> {
    const qui = () => catene.get(chiave(sessionId)) ?? TALOS_EMPTY_CHAIN
    if (sessionId === null || (qui().privateDataSeen && qui().untrustedSeen)) return qui()
    try {
        const salvata = await talosWithTimeout(repository.readSessionChain(sessionId), LETTURA_MS, 'TALOS_CHAIN_READ')
        return somma(salvata, qui())
    } catch {
        // Non si sa che cosa è entrato: si decide come se fosse entrato tutto, e non lo si ricorda.
        return { privateDataSeen: true, untrustedSeen: true, unreadable: true }
    }
}

/**
 * L'origine di ciò che si salva per sempre (nota, attività, memoria). La risposta prudente di un disco muto va bene per una
 * decisione, non per un'etichetta che resta: si rilegge una volta, poi vale solo ciò che questa pagina sa di certo.
 */
export async function talosWriteOriginFor(
    sessionId: string | null,
    repository: Pick<TalosChatRepository, 'readSessionChain'>,
): Promise<TalosContentOrigin> {
    let catena = await talosChainFor(sessionId, repository)
    if (catena.unreadable) catena = await talosChainFor(sessionId, repository)
    return talosOriginForWrite(catena.unreadable ? catene.get(chiave(sessionId)) ?? TALOS_EMPTY_CHAIN : catena)
}

export function talosSetChain(sessionId: string | null, next: TalosToolChainState): void {
    catene.set(chiave(sessionId), somma(next, catene.get(chiave(sessionId)) ?? TALOS_EMPTY_CHAIN))
}

/** Solo per le prove. */
export function talosResetChains(): void {
    catene.clear()
}
