import { defineAsyncComponent } from 'vue'
import type { TalosTranslate } from '@/i18n/contracts'
import { provideTalosTemporaryExit } from '@/composables/useTalosTemporaryExit'
import type { ChatController } from '@/stores/chatController'
import { talosDaIntitolare } from '@/stores/chat'
import { useTalosMobileToasts } from '@/stores/toasts'

/** La domanda «lasciare la chat temporanea?» legata alla shell di `App.vue`: una sola, anche per la scelta dal menu. */
export function useUscitaDellaShell(fonti: {
    readonly chat: Pick<ChatController['chat'], 'activeSession' | 'messages' | 'history'>
    readonly t: TalosTranslate
    bloccata(): boolean
    rotta(): string
    /** Apre davvero la chat scelta: parte solo dopo la risposta. */
    apri(id: string): void
}) {
    const uscita = provideTalosTemporaryExit({
        activeId: () => fonti.chat.activeSession.value?.id ?? null,
        hasMessages: () => fonti.chat.messages.length > 0,
        blocked: fonti.bloccata,
        route: fonti.rotta,
    })

    function sidebarSelect(id: string): void {
        const title = fonti.chat.history.find(session => session.id === id)?.title
        uscita.requestExit({
            kind: 'open', id,
            title: title && !talosDaIntitolare(title) ? title : fonti.t('chat.newChat'),
        }, () => fonti.apri(id))
    }

    // Fuori dal pezzo d'avvio come gli altri pannelli rari. Se non si carica la domanda si ritira: rimasta aperta senza finestra,
    // bloccherebbe ogni altra uscita dalla chat temporanea.
    const DialogoUscita = defineAsyncComponent({
        loader: () => import('@/components/shell/TalosTemporaryExitDialog.vue'),
        onError: (_errore, _riprova, abbandona) => {
            uscita.stay()
            useTalosMobileToasts().push({ message: fonti.t('chat.exitNotOpened'), durationMs: 6000 })
            abbandona()
        },
    })

    return { ...uscita, sidebarSelect, DialogoUscita }
}
