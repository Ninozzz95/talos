import { onScopeDispose, ref, type Ref } from 'vue'

interface ChatDaAprire {
    state: { persistenceError: string | null }
    /** Non solleva mai: scrive nello stato che cosa è andato storto, e a ogni chiamata ci riprova. */
    initialize(): Promise<unknown>
}

/**
 * La barra davanti a una migrazione che l'app non ha finito.
 *
 * ⛔ Lei non la riprende: è una seconda finestra sullo stesso database, e due
 * importazioni insieme si cancellano le righe. Dice che cosa fare e riprova da
 * sola, finché l'app non ha tolto il giornale di mezzo.
 *
 * ⛔ Si aspetta PRIMA del controllore delle chat: il suo avvio si dà per fatto
 * anche col database fermo, e gli allegati e i permessi non li rilegge più.
 */
export function talosAttesaDellaMigrazione(
    chat: ChatDaAprire,
    mostra: (frase: string | null) => void,
    frase: () => string,
    ogni = 3000,
): { inCorso: Ref<boolean>; finita(): Promise<void> } {
    const inCorso = ref(false)
    let chiusa = false
    onScopeDispose(() => { chiusa = true })

    async function finita(): Promise<void> {
        await chat.initialize()
        while (!chiusa && chat.state.persistenceError?.includes('TALOS_DB_MIGRATION_PENDING')) {
            inCorso.value = true
            mostra(frase())
            await new Promise((resolve) => setTimeout(resolve, ogni))
            if (!chiusa) await chat.initialize()
        }
        if (!inCorso.value) return
        inCorso.value = false
        mostra(null)
    }

    return { inCorso, finita }
}
