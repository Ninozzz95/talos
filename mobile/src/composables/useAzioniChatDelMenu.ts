import type { TalosTranslate } from '@/i18n/contracts'
import { talosLightImpact } from '@/services/haptics'
import type { ChatController } from '@/stores/chatController'

/**
 * Le azioni del menu che cambiano la chat aperta: nuova, normale, temporanea, scelta dall'elenco. Tutte finiscono
 * allo stesso modo: la chat si mostra (`mostraChat`) e, da una stazione, ci si torna.
 */
export interface FontiAzioniChatDelMenu {
    readonly controllo: Pick<ChatController, 'chat' | 'sessionLifecycle' | 'deleteSession'>
    readonly t: TalosTranslate
    /** L'esecutore di `App.vue`: una per volta, errori in un avviso. */
    azione(etichetta: string, azione: () => Promise<void>): void
    chiudiMenu(): void
    mostraChat(): void
    inStazione(): boolean
    vaiAllaChat(): Promise<unknown>
}

export function useAzioniChatDelMenu(fonti: FontiAzioniChatDelMenu) {
    const { controllo: chatController, t, azione: lifecycleAction, chiudiMenu, mostraChat, inStazione, vaiAllaChat } = fonti

    function sidebarNewChat(): void {
        chiudiMenu()
        lifecycleAction(t('chat.newChat'), async () => {
            await chatController.sessionLifecycle.newSession()
            mostraChat()
            // New Chat always LANDS in the chat — never leaves you on a station.
            if (inStazione()) await vaiAllaChat()
        })
    }

    /**
     * Owner 2026-07-31: the button you press must change into its opposite. Leaving
     * incognito opens an ORDINARY chat rather than converting the one you are in —
     * the same single rule in both directions, so there is never a question about
     * what happened to what you already wrote.
     */
    /**
     * Both directions of the switch, and the fate of the chat left behind decided
     * by ONE rule (see modeSwitch.ts) rather than by which button was pressed.
     */
    async function switchChatMode(ephemeral: boolean): Promise<void> {
        const { talosSwitchChatMode } = await import('@/lib/chat/modeSwitch')
        await talosSwitchChatMode(chatController, ephemeral, mostraChat)
        if (inStazione()) await vaiAllaChat()
    }

    function sidebarNormalMode(): void {
        chiudiMenu()
        lifecycleAction(t('chat.normalMode'), () => switchChatMode(false))
    }

    /**
     * F-14. The same act as New chat with one thing taken away, so it lives beside
     * it rather than in a settings screen you have to remember to switch back.
     */
    function sidebarTemporaryChat(): void {
        chiudiMenu()
        lifecycleAction(t('chat.temporaryChat'), () => switchChatMode(true))
    }

    function sidebarSelect(sessionId: string): void {
        chiudiMenu()
        void talosLightImpact()
        lifecycleAction(t('chat.openNamed', { title: '' }).trim(), async () => {
            await chatController.sessionLifecycle.selectSession(sessionId)
            mostraChat()
            // Scegliere una chat recente LANDS in the chat, come sidebarNewChat:
            // chi la tocca dalla Libreria o da un'altra stazione vuole leggerla,
            // non restare dov'era con una chat diversa selezionata sotto.
            if (inStazione()) await vaiAllaChat()
        })
    }

    return { sidebarNewChat, sidebarNormalMode, sidebarTemporaryChat, sidebarSelect }
}
