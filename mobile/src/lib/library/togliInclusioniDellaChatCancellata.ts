import type { TalosLibraryContextPolicyPatch, TalosLibraryContextPolicyV1 } from '@/lib/chat/libraryPolicy'
import { talosTracciaFuori } from '@/lib/device/traccia'
import { talosInclusioniDellaChatCancellata, type TalosAttivitaPerLaRipulitura } from '@/lib/library/inclusioniGlobaliDelModello'

/**
 * ⛔⛔ Telefono 0.1.55, R3 (owner 11/12 11:41, «Toglierlo alla cancellazione»): le ricevute se ne vanno con la chat. Finché il passo
 * una tantum non è riuscito, PRIMA di cancellare si tolgono dalla policy globale le inclusioni messe dal modello da QUESTA chat
 * (`talosInclusioniDellaChatCancellata`). Dopo il passo non resta niente del modello (dalla 0.1.54 non ne aggiunge,
 * `cancelloLibreria.ts`): ciò che c'è è della persona e non si tocca. Solo con le impostazioni lette davvero: con i predefiniti si
 * scriverebbero quelli sopra le vere. Un errore sale a chi cancella, che si ferma: la chat e la sua prova restano. Il file non si
 * cancella mai. Nel registro solo numeri.
 *
 * Una sola strada per OGNI cancellazione di una riga di `talos_chat_sessions`: la Chat (`chatController.deleteSession`) e il Codice
 * (`codiceSessions.deleteCodiceSession`, che sta fuori dal controller apposta). Prima della 0.1.55 il Codice cancellava diretto dal
 * repository e le ricevute sparivano senza la ripulitura.
 */
export async function talosTogliInclusioniDellaChatCancellata(dipendenze: {
    readonly settings: {
        readonly state: { readonly shell?: { readonly library_context_policy?: TalosLibraryContextPolicyV1 | null } }
        setLibraryContextPolicy(patch: TalosLibraryContextPolicyPatch, expectedRevision: number): Promise<unknown>
        inclusioniGlobaliDelModelloTolte?(): boolean
    }
    readonly repository: {
        listSessions(): Promise<readonly { readonly id: string }[]>
        listSessionToolActivities(sessionId: string): Promise<readonly TalosAttivitaPerLaRipulitura[]>
    }
    /** Vero solo quando le impostazioni sono state lette davvero. */
    readonly impostazioniLette: boolean
}, sessionId: string): Promise<number> {
    const { settings, repository } = dipendenze
    const policy = settings.state.shell?.library_context_policy
    if (!dipendenze.impostazioniLette || !policy?.included_file_ids.length || settings.inclusioniGlobaliDelModelloTolte?.() !== false) return 0
    const altre = (await repository.listSessions()).filter((s) => s.id !== sessionId)
    const via = new Set(talosInclusioniDellaChatCancellata({
        inclusi: policy.included_file_ids,
        cancellata: await repository.listSessionToolActivities(sessionId),
        altre: (await Promise.all(altre.map((s) => repository.listSessionToolActivities(s.id)))).flat(),
    }))
    if (via.size === 0) return 0
    await settings.setLibraryContextPolicy({ included_file_ids: policy.included_file_ids.filter((id) => !via.has(id)) }, policy.revision)
    talosTracciaFuori(`libreria: chat cancellata, inclusioni globali del modello tolte=${via.size}`)
    return via.size
}
