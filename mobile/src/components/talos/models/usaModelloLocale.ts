import type { TalosMobileModelProfileView } from '@/components/chat/mobileChatTypes'
import { talosMobileModelRefusal } from '@/lib/mobileProviders'

/**
 * «Use in chat» on a downloaded model names that model: a hidden one is shown again first, because `selectModel` refuses it in
 * silence and the chat would open on another model. Returns the message key of what stopped it, or null when it is in use.
 */
export async function talosUseLocalModel(
    chat: { setModelVisibility(id: string, visible: boolean): Promise<unknown>, selectModel(id: string): Promise<unknown> },
    profile: TalosMobileModelProfileView,
): Promise<string | null> {
    const refusal = talosMobileModelRefusal({ ...profile, show_in_composer: true })
    if (refusal) return refusal
    try {
        if (profile.show_in_composer === false) await chat.setModelVisibility(profile.id, true)
        await chat.selectModel(profile.id)
        return null
    } catch {
        return 'models.operationFailed'
    }
}
