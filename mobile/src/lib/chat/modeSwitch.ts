import { flushTalosEditedDraft, restoreTalosEditedDraft } from '@/composables/useTalosMobileComposerDraft'
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { composerAsideScope } from '@/repositories/chatRepository'
import type { ChatController } from '@/stores/chatController'

/**
 * Which chat a mode switch throws away.
 *
 * Switching between incognito and normal OPENS a new chat rather than
 * converting the one you are in: which side a chat is written to is decided by
 * its id, and an id cannot change under a session that already exists. So every
 * press leaves a chat behind, and something has to decide its fate.
 *
 * That decision existed three times over — sidebar, chat screen, and the way
 * back out of incognito — with three different guards. One of them checked
 * nothing and merely asserted, in a comment, that the chat being left was
 * always empty. It is not: the chat menu offers incognito from ANY chat, so
 * that copy was one tap away from deleting a conversation the user had not
 * finished reading.
 *
 * The rule, once:
 *
 *   · an incognito chat is discarded even full — «sparisce quando esci» is the
 *     promise it was opened on, and keeping it would break exactly that;
 *   · an empty chat is discarded, or every press would leave a blank one in the
 *     history (owner 2026-07-31: "tante chat nuove quanto premo il pulsante");
 *   · anything else is KEPT. Pressing a mode switch is not asking to delete
 *     what you wrote.
 */
export function talosChatDiscardedByModeSwitch(input: {
    /** The chat that was on screen when the switch was pressed. */
    leaving: string | null
    /** The chat now on screen. Equal to `leaving` when the switch failed. */
    arrived: string | null
    leavingWasEmpty: boolean
}): string | null {
    const { leaving, arrived, leavingWasEmpty } = input
    if (!leaving) return null
    // The new chat was never created. Discarding now would delete what the user
    // is looking at because an earlier step failed.
    if (leaving === arrived) return null
    if (talosIsEphemeralSessionId(leaving)) return leaving
    return leavingWasEmpty ? leaving : null
}

/**
 * Passa a una chat temporanea, o torna a una normale. Il menu e la schermata della chat fanno lo stesso gesto: qui è scritto una
 * volta. Si carica al bisogno, fuori dal pezzo d'avvio (tetto di 671.000 byte). `arrivata` scatta appena la chat nuova esiste.
 */
export async function talosSwitchChatMode(
    controllo: Pick<ChatController, 'chat' | 'sessionLifecycle' | 'deleteSession'>,
    ephemeral: boolean,
    arrivata?: () => void,
): Promise<void> {
    const { chat } = controllo
    const leaving = chat.activeSession.value?.id ?? null
    // Read BEFORE the switch: afterwards this array belongs to the new chat.
    const leavingWasEmpty = chat.messages.length === 0
    // The scope of the field before a chat exists is `new` (ChatScreen).
    const scope = leaving ?? 'new'
    // What was typed in a temporary chat stays there and goes with it: the question on the way out said so («you will lose the draft»).
    const temporanea = talosIsEphemeralSessionId(scope)
    let salvata = true
    if (leavingWasEmpty && !temporanea) salvata = await flushTalosEditedDraft(scope).then(() => true, () => false)
    await controllo.sessionLifecycle.newSession(ephemeral ? { ephemeral: true } : undefined)
    arrivata?.()
    const arrived = chat.activeSession.value?.id ?? null
    const discarded = talosChatDiscardedByModeSwitch({ leaving, arrived, leavingWasEmpty })
    let libera = temporanea
    if (leavingWasEmpty && !temporanea && arrived && arrived !== scope) {
        libera = await portaLaBozza(chat, scope, arrived) && salvata && (!discarded || !await restaAltro(chat, discarded))
    }
    // Deleted AFTER the new chat exists, so there is never a moment with none, and never while it holds the only copy of something.
    if (discarded && libera) await controllo.deleteSession(discarded).catch(() => undefined)
}

/** Files on the tray and drafts set aside are not carried: an empty chat that has any stays, with them inside. Unreadable: it stays. */
async function restaAltro(chat: ChatController['chat'], scope: string): Promise<boolean> {
    try {
        if ((await chat.loadComposerAttachments(scope)).length) return true
        const daParte = await chat.loadComposerDraft(composerAsideScope(scope))
        return daParte !== '' && daParte !== '[]'
    } catch { return true }
}

/**
 * The unsent text follows the person into the chat that replaces the empty one (tablet, 31/12/2026: a draft typed in a new chat, then
 * «Temporary chat», and it was gone without a question). Both sides are read again AFTER the new chat exists, until nothing moves:
 * the person may keep typing in either. `false` if it could not be made safe there: the old chat then keeps its copy.
 */
async function portaLaBozza(chat: ChatController['chat'], da: string, a: string): Promise<boolean> {
    let portata = ''
    let unita = ''
    try {
        for (let giro = 0; giro < 8; giro += 1) {
            await flushTalosEditedDraft(da)
            await flushTalosEditedDraft(a)
            const vecchia = await chat.loadComposerDraft(da)
            const nuova = await chat.loadComposerDraft(a)
            if (!vecchia) return true
            if (vecchia === portata && nuova === unita) {
                restoreTalosEditedDraft(a, unita)
                if (da === 'new') await chat.saveComposerDraft('', da)
                return true
            }
            // `unita` always starts with the text carried so far: when only the old chat moved, that part changes and the rest stays.
            unita = nuova === unita ? vecchia + unita.slice(portata.length) : nuova.startsWith(vecchia) ? nuova : `${vecchia}\n${nuova}`
            portata = vecchia
            await chat.saveComposerDraft(unita, a)
        }
    } catch { /* kept where it was */ }
    return false
}
