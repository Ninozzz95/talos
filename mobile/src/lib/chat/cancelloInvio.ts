import type { AppendChatAttachmentInput } from '@/repositories/chatRepository'

export type TalosInvioInPartenza = {
    attachments: readonly AppendChatAttachmentInput[]
    modelProfileId: string | null
    /** «Riprendi»: gli allegati sono quelli già nella chat. */
    ripresa: boolean
    /** «Rinvia» e «Riprova»: gli allegati del messaggio vecchio non si leggono, e fra loro può esserci una foto. */
    illeggibili?: boolean
}

/** `false` = l'invio non parte e non si scrive niente. */
export type TalosPuoPartire = (invio: TalosInvioInPartenza) => Promise<boolean>

/**
 * L'unico punto da cui passano composer, barra, «Rinvia», «Riprova» e «Riprendi» prima che un messaggio parta: qui si decide se
 * una foto può uscire. Chi decide può far aspettare la persona, e intanto un secondo tocco non fa partire un altro invio.
 *
 * Senza niente da chiedere risponde `true` subito, non con una promessa: fra «è libero» e «sto mandando» non deve passare un altro.
 */
export function creaCancelloInvio(puoPartire: TalosPuoPartire | undefined, stato: { lastError: unknown }) {
    let inAttesa = false
    async function chiedi(chiede: TalosPuoPartire, invio: TalosInvioInPartenza): Promise<boolean> {
        if (inAttesa) return false
        inAttesa = true
        stato.lastError = null
        try {
            return await chiede(invio)
        } finally {
            inAttesa = false
        }
    }
    return (invio: TalosInvioInPartenza): true | Promise<boolean> =>
        puoPartire && (invio.attachments.length > 0 || invio.ripresa || invio.illeggibili) ? chiedi(puoPartire, invio) : true
}
