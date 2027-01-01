/**
 * Riga 343: i permessi in attesa collegati alla tendina di Android. Lo carica `App.vue` alla prima richiesta in attesa, così non
 * pesa sull'avvio. Sul canale `attention` lo schermo bloccato dice solo che TALOS ha bisogno di te.
 */
import { Capacitor } from '@capacitor/core'
import { watch, type Ref } from 'vue'

import { talosT } from '@/i18n'
import { talosParoleDelPermesso } from '@/lib/notifications/testoNotifica'
import { talosCancelSystemNotification, talosPostSystemNotification } from '@/services/notificationBridge'
import { createTalosPermessiInNotifica, type TalosRigaInAttesa } from '@/services/permessiInNotifica'
import { talosDaIntitolare } from '@/stores/chat'

export interface TalosPermessiDellaChat {
    readonly pendingToolAuthorizations: Readonly<Ref<readonly TalosRigaInAttesa[]>>
    readonly chat: { readonly history: readonly { readonly id: string }[] }
}

const chiave = (id: string) => `permesso:${id}`
let avviato = false

export function avviaTalosPermessiInNotifica(chat: TalosPermessiDellaChat): void {
    if (avviato || Capacitor.getPlatform() !== 'android') return
    avviato = true
    const permessi = createTalosPermessiInNotifica({
        righe: () => chat.pendingToolAuthorizations.value,
        davanti: () => document.visibilityState === 'visible',
        async mostra(riga) {
            // La cronologia non mostra le chat temporanee: ciò che non c'è lì non si nomina da fuori.
            const temporanea = !chat.chat.history.some((voce) => voce.id === riga.session_id)
            await talosPostSystemNotification({
                key: chiave(riga.request_id),
                channel: 'attention',
                weight: 'demanding',
                surface: temporanea ? undefined : `chat:${riga.session_id}`,
                ...talosParoleDelPermesso({
                    azione: riga.title, temporanea,
                    chat: { id: riga.session_id, titolo: riga.session_title, daIntitolare: talosDaIntitolare(riga.session_title) },
                }, talosT),
                at: Date.now(),
            })
        },
        togli: (id) => talosCancelSystemNotification(chiave(id)),
    })
    document.addEventListener('visibilitychange', () => void permessi.aggiorna())
    watch(chat.pendingToolAuthorizations, () => void permessi.aggiorna(), { immediate: true })
}
