import type { TalosLocalMemory } from '@/repositories/chatRepository'

/**
 * F4 Memory station — retrieval + injection, DESKTOP-IDENTICAL block format
 * (control plane `TalosChatController::withMemoryContext` /
 * `memoryDisclosure`). Memories are ALWAYS untrusted disclosed context: the
 * boundary instruction travels with every injection, the persisted message
 * never changes, and the disclosure lists exactly what was injected.
 */
export const TALOS_MEMORY_RETRIEVAL_CAP = 20

export interface TalosUsedMemoryDisclosure {
    id: string
    title: string
    kind: string
    scope_type: string
    scope_id: string | null
    trust_level: 'untrusted'
}

export function selectTalosMemoriesForSession(
    memories: readonly TalosLocalMemory[],
    sessionId: string | null,
    cap: number = TALOS_MEMORY_RETRIEVAL_CAP,
): TalosLocalMemory[] {
    return memories
        .filter((memory) => memory.status === 'active')
        .filter((memory) => memory.scope_type !== 'session' || (sessionId !== null && memory.scope_id === sessionId))
        .slice(0, cap)
}

/**
 * ⭐ 0.1.54 (owner 10/12/2026, «il modello del telefono riceve ciò che riceve il PC»): il blocco delle memorie è quello del
 * PC, dallo STESSO file (`harness-ui/src/memorie-nel-prompt.mjs`, `bloccoDelleMemorie`): stessa testata che nomina
 * `memory_find`, stesso tetto di 3.500 caratteri, stesse memorie BLOCCATE quando contengono un'istruzione nascosta
 * (`minacce-nel-testo.mjs`). Eccezione LANE-01 nominata in `telemetryIdentity.drift.test.ts`.
 *
 * Resta del telefono solo l'involucro (`TALOS_MEMORY_CONTEXT:` … `USER_TASK:`), perché il telefono lo mette nel
 * messaggio della persona e `promptEnvelope.ts` lo toglie dallo schermo. Caricato a richiesta: fuori dal pezzo d'avvio.
 */
export async function buildTalosMemoryContextMessage(
    message: string,
    memories: readonly TalosLocalMemory[],
): Promise<string> {
    const { bloccoDelleMemorie } = await import('../../../../harness-ui/src/memorie-nel-prompt.mjs')
    const blocco = bloccoDelleMemorie(memories
        .filter((memory) => memory.content !== '')
        .map((memory) => ({ id: memory.id, titolo: memory.title, contenuto: memory.content })))
    if (!blocco) return message
    return `TALOS_MEMORY_CONTEXT:\n${blocco}\n\nUSER_TASK:\n${message}`
}

export function talosMemoryDisclosure(
    memories: readonly TalosLocalMemory[],
): TalosUsedMemoryDisclosure[] {
    return memories.map((memory) => ({
        id: memory.id,
        title: memory.title,
        kind: memory.kind,
        scope_type: memory.scope_type,
        scope_id: memory.scope_id,
        trust_level: 'untrusted',
    }))
}
